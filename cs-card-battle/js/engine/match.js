// 反恐大战 · 比赛引擎（GDD §4 / §5 状态机）
// - 抛硬币定边 → 上下半场各 6 回合 → 先 7 分胜 → 6-6 加时（2+2、先 3 分、循环 $10000、选边轮换）
// - 无头化核心：同一实例同时服务 UI（玩家侧注入输入）与自对弈（AI 注入决策）
// - 确定性随机：所有 roll 走共享 rng(seed)，AI 决策与对枪共用同一序列 → 回放可复现

import { createRng } from './rng.js';
import { DEFAULT_CARDS } from '../config/cards.js';
import { WEAPONS, UTILITIES, defaultPistolFor, weaponUsableBy } from '../config/weapons.js';
import {
  ROUNDS_PER_HALF, WIN_SCORE, OT_ROUNDS_PER_HALF, OT_WIN_SCORE,
  HALF_RESET_MONEY, OT_RESET_MONEY, REGIONS,
} from '../config/constants.js';
import { resolveRound } from './round.js';
import { duel } from './duel.js';
import { applyRoundIncome, resetEconomy, prepareRoundFighters, sideMoney } from './economy.js';

const otherOf = (pk) => (pk === 'A' ? 'B' : 'A');
const otherSide = (s) => (s === 'T' ? 'CT' : 'T');

export function createMatch({ seed, mapId, human = true, ai = null, duelFn = null }) {
  const rng = createRng(seed);
  const HUMAN_KEY = 'A';

  const state = {
    seed, mapId, human, ai,
    phase: 'IDLE',
    tossWinner: null,
    startChooser: null,
    pendingChoice: null,
    players: {
      A: { key: 'A', isHuman: human, fighters: null },
      B: { key: 'B', isHuman: false, fighters: null },
    },
    factions: null,          // { T: playerKey, CT: playerKey } 当前半场/加时前两回合
    half: null,              // 'FIRST' | 'SECOND' | 'OT'
    otLoop: 0,
    otScore: null,
    roundInHalf: 0,
    roundNo: 0,
    // 比分按「队伍」（玩家 A / 电脑 B）累计：换边后比分跟随队伍，不随阵营（GDD §4.1 先 7 分者胜）
    score: { A: 0, B: 0 },
    // 每名选手独立钱包（GDD §7.1「每人每回合」）；连败计数按阵营
    sides: { T: { lossStreak: 0, fighters: null }, CT: { lossStreak: 0, fighters: null } },
    history: [],
    round: null,
    prevRound: null,
    pendingIncome: null,
    events: [],
    result: null,
  };

  function log(ev) {
    const stamped = { roundNo: state.roundNo, ...ev };
    state.events.push(stamped);
    return stamped;
  }

  function factionOf(playerKey) {
    for (const [side, pk] of Object.entries(state.factions || {})) {
      if (pk === playerKey) return side;
    }
    return null;
  }

  function applyFactions(choice, chooser) {
    state.factions = { [choice]: chooser, [otherSide(choice)]: otherOf(chooser) };
    for (const side of ['T', 'CT']) {
      const fighters = state.players[state.factions[side]].fighters;
      state.sides[side].fighters = fighters;
      for (const f of fighters) f.side = side;
    }
  }

  function providerCtx(playerKey) {
    return {
      state, round: state.round, rng, mapId,
      playerKey,
      side: factionOf(playerKey),
      opponentKey: otherOf(playerKey),
    };
  }

  function makeFighters() {
    return DEFAULT_CARDS.map((c, idx) => ({
      idx, cardId: c.id, name: c.name, rating: c.rating,
      side: null, money: HALF_RESET_MONEY,
      weapon: null, utils: [], region: null, order: null, planter: false,
      alive: true, chain: 0, kills: 0, deaths: 0, planted: false,
      buys: { weapon: null, utils: [] },
      // 全场累计战绩（跨回合，不随回合重置；供回合结算「累计 K/D」与终局总战绩使用）
      matchKills: 0, matchDeaths: 0, matchPlants: 0,
    }));
  }

  // ── 开赛：抛硬币 ──────────────────────────────────────────────
  function start() {
    state.players.A.fighters = makeFighters();
    state.players.B.fighters = makeFighters();
    state.tossWinner = rng.roll(0.5) ? 'A' : 'B';
    log({ type: 'MATCH_START', seed, mapId, human, lineups: {
      A: state.players.A.fighters.map((f) => f.cardId),
      B: state.players.B.fighters.map((f) => f.cardId),
    } });
    log({ type: 'COIN_TOSS', winner: state.tossWinner });
    if (human && state.tossWinner === HUMAN_KEY) {
      state.pendingChoice = { chooser: HUMAN_KEY, context: 'START' };
      state.phase = 'SIDE_CHOICE';
    } else {
      autoChoose(state.tossWinner, 'START');
      state.phase = 'READY';
    }
  }

  function autoChoose(chooser, context) {
    const provider = chooser === HUMAN_KEY ? null : state.ai;
    const choice = provider && provider.chooseSide
      ? provider.chooseSide(providerCtx(chooser))
      : (rng.roll(0.5) ? 'T' : 'CT');
    if (context === 'START') {
      state.startChooser = chooser;
      state.half = 'FIRST';
    }
    applyFactions(choice, chooser);
    log({ type: 'SIDE_CHOICE', chooser, context, faction: choice });
  }

  // 人类侧选边（开赛或加时）
  function completeSideChoice(faction) {
    if (!state.pendingChoice) throw new Error('当前无待定选边');
    const { chooser, context } = state.pendingChoice;
    state.pendingChoice = null;
    if (context === 'START') {
      state.startChooser = chooser;
      state.half = 'FIRST';
    }
    applyFactions(faction, chooser);
    log({ type: 'SIDE_CHOICE', chooser, context, faction });
    state.phase = 'READY';
  }

  // ── 回合开始：收入结算 ① → 装备存续 → 进入暗阶段 ──────────────
  function startRound() {
    if (state.phase === 'SETUP') {
      // continueFlow 内部已自动开始下一回合；调用方（UI）不得重复 startRound，
      // 否则回合号/roundInHalf 会双倍推进（历史上导致「第 4 回合就换边」的 bug）。
      throw new Error('回合已开始（startRound 重复调用）');
    }
    if (state.phase === 'MATCH_END') return;
    state.roundNo += 1;
    state.roundInHalf += 1;

    // 收入结算（新半场/新循环首回合跳过：已按规则重置）
    if (state.roundInHalf > 1 && state.pendingIncome) {
      const { flow } = applyRoundIncome(state.sides, state.pendingIncome);
      log({
        type: 'INCOME',
        flow,
        moneyAfter: { T: sideMoney(state.sides.T), CT: sideMoney(state.sides.CT) },
        lossStreakAfter: { T: state.sides.T.lossStreak, CT: state.sides.CT.lossStreak },
      });
      state.pendingIncome = null;
    }

    // 装备存续：阵亡销毁 → 默认手枪；存活保枪；道具一次性
    for (const pk of ['A', 'B']) {
      const fighters = state.players[pk].fighters;
      const carry = state.roundInHalf === 1
        ? null
        : fighters.map((f) => ({ alive: f.alive, weapon: f.weapon }));
      prepareRoundFighters(carry, fighters, factionOf(pk));
    }

    const round = {
      no: state.roundNo,
      half: state.half,
      roundInHalf: state.roundInHalf,
      attackerSide: 'T',
      money: { T: sideMoney(state.sides.T), CT: sideMoney(state.sides.CT) },
      sides: {
        T: { playerKey: state.factions.T, fighters: state.sides.T.fighters, submitted: false },
        CT: { playerKey: state.factions.CT, fighters: state.sides.CT.fighters, submitted: false },
      },
      setups: { A: null, B: null },
      result: null,
      timeout: null,
    };
    state.round = round;
    state.phase = 'SETUP';
    log({
      type: 'ROUND_START',
      half: round.half,
      roundInHalf: round.roundInHalf,
      attackerSide: round.attackerSide,
      money: { T: round.money.T, CT: round.money.CT },
      lossStreak: { T: state.sides.T.lossStreak, CT: state.sides.CT.lossStreak },
      factions: { ...state.factions },
    });
  }

  // ── 暗阶段：购买与布阵 ────────────────────────────────────────
  function assertSetupPhase(playerKey) {
    if (state.phase !== 'SETUP') throw new Error('当前不在暗阶段');
    if (state.round.sides[factionOf(playerKey)].submitted) throw new Error('该侧已确认布阵');
  }

  // 玩家侧实时购买（UI 调用）：1 武器 + ≤2 道具；扣款即时生效。
  // 「发装备」：先扣本人钱包，不足部分依次从队友钱包补足（idx 升序），团队总额不足才报错。
  function teamDeduct(playerKey, buyerIdx, amount) {
    const fighters = state.players[playerKey].fighters;
    let rest = amount;
    const order = [fighters[buyerIdx], ...fighters.filter((f) => f.idx !== buyerIdx)];
    for (const f of order) {
      const take = Math.min(f.money, rest);
      f.money -= take;
      rest -= take;
      if (rest <= 0) break;
    }
    if (rest > 0) throw new Error('团队余额不足');
  }

  function teamTotal(playerKey) {
    return state.players[playerKey].fighters.reduce((s, f) => s + f.money, 0);
  }

  function applyPurchase(playerKey, cardIdx, purchase = {}) {
    assertSetupPhase(playerKey);
    const fighter = state.players[playerKey].fighters[cardIdx];
    if (!fighter) throw new Error('无效卡牌');
    const faction = factionOf(playerKey);

    if (purchase.weapon != null) {
      if (fighter.buys.weapon) throw new Error('本回合已购买武器（每人限 1 把）');
      if (!WEAPONS[purchase.weapon]) throw new Error(`未知武器 ${purchase.weapon}`);
      if (!weaponUsableBy(purchase.weapon, faction)) throw new Error('该武器不在本阵营可用');
      if (teamTotal(playerKey) < WEAPONS[purchase.weapon].price) throw new Error('团队余额不足');
      teamDeduct(playerKey, cardIdx, WEAPONS[purchase.weapon].price);
      fighter.weapon = purchase.weapon;
      fighter.buys.weapon = purchase.weapon;
    }

    for (const uid of purchase.utils || []) {
      if (!UTILITIES[uid]) throw new Error(`未知道具 ${uid}`);
      if (fighter.utils.length >= 2) throw new Error('道具上限 2 件');
      if (teamTotal(playerKey) < UTILITIES[uid].price) throw new Error('团队余额不足');
      teamDeduct(playerKey, cardIdx, UTILITIES[uid].price);
      fighter.utils.push(uid);
      fighter.buys.utils.push(uid);
    }
  }

  function applyLayout(playerKey, layout, { strict = false } = {}) {
    const fighters = state.players[playerKey].fighters;
    const seen = new Set();
    for (const region of REGIONS) {
      for (const order in layout.regions[region] || []) {
        const idx = layout.regions[region][order];
        if (seen.has(idx)) throw new Error('同一选手不能出现在两个位置');
        seen.add(idx);
        const f = fighters[idx];
        if (!f) throw new Error(`无效卡牌下标 ${idx}`);
        f.region = region;
        f.order = Number(order);
      }
    }
    if (strict && seen.size !== fighters.length) throw new Error('必须将全部 5 名选手分配到 A/B 区');
    for (const f of fighters) f.planter = f.idx === layout.planter;
  }

  function validatePlanter(playerKey) {
    const faction = factionOf(playerKey);
    const fighters = state.players[playerKey].fighters;
    const assigned = fighters.filter((f) => f.region);
    if (assigned.length !== fighters.length) throw new Error('必须将全部 5 名选手分配到 A/B 区');
    if (state.round.attackerSide !== faction) return; // 防守方无需带包人
    const planter = fighters.find((f) => f.planter);
    if (!planter || !planter.region) throw new Error('进攻方必须指定已布阵的带包人');
  }

  // 提交布阵：AI 一次提交（含购买）；玩家侧购买已实时扣款，仅提交布局
  function submitSetup(playerKey, setup = {}) {
    assertSetupPhase(playerKey);
    if (setup.buys) {
      for (const [idxStr, buy] of Object.entries(setup.buys)) {
        applyPurchase(playerKey, Number(idxStr), buy);
      }
    }
    if (setup.regions) {
      applyLayout(playerKey, { regions: setup.regions, planter: setup.planter ?? null }, { strict: true });
      validatePlanter(playerKey);
    } else {
      // 玩家侧：以当前实时布局为准，校验完整性
      validatePlanter(playerKey);
    }
    state.round.sides[factionOf(playerKey)].submitted = true;
    // 布局快照：供超时兜底「沿用上回合布阵」（fighter 对象跨回合复用，会被重置，必须快照）
    const sideFighters = state.round.sides[factionOf(playerKey)].fighters;
    const layoutSnapshot = { A: [], B: [] };
    for (const f of sideFighters) {
      if (f.region) layoutSnapshot[f.region].push(f.idx);
    }
    for (const r of REGIONS) layoutSnapshot[r].sort((x, y) => sideFighters[x].order - sideFighters[y].order);
    const planterSnapshot = sideFighters.find((f) => f.planter)?.idx ?? null;
    state.round.setups[playerKey] = {
      buys: setup.buys ?? null,
      regions: setup.regions ?? null,
      planter: setup.planter ?? null,
      layout: { regions: layoutSnapshot, planter: planterSnapshot },
    };
    log({
      type: 'SETUP',
      playerKey,
      side: factionOf(playerKey),
      buys: state.round.sides[factionOf(playerKey)].fighters.map((f) => ({ ...f.buys })),
      layout: state.round.sides[factionOf(playerKey)].fighters.map((f) => ({
        idx: f.idx, region: f.region, order: f.order, planter: f.planter, weapon: f.weapon, utils: [...f.utils],
      })),
      moneyAfter: sideMoney(state.sides[factionOf(playerKey)]),
    });
    if (state.round.sides.T.submitted && state.round.sides.CT.submitted) {
      resolveNow();
    }
  }

  // AI 侧提交（简单档由 ai.js 决定，核心只负责调用）
  function submitAISetup(playerKey) {
    const setup = state.ai.decideSetup(providerCtx(playerKey));
    submitSetup(playerKey, setup);
  }

  // 超时兜底：沿用上回合布阵（无上回合则随机 3-2 + Rating 降序），不购买
  function fallbackSetup(playerKey) {
    if (state.phase !== 'SETUP' || state.round.sides[factionOf(playerKey)].submitted) return;
    state.round.timeout = playerKey;
    const fighters = state.players[playerKey].fighters;
    let layout;
    const prevSetup = state.prevRound ? state.prevRound.setups[playerKey] : null;
    if (prevSetup && prevSetup.layout && prevSetup.layout.regions
        && (prevSetup.layout.regions.A.length || prevSetup.layout.regions.B.length)) {
      // 沿用上回合布局快照（选手下标为玩家自有卡牌，与阵营无关）
      layout = {
        regions: {
          A: [...prevSetup.layout.regions.A],
          B: [...prevSetup.layout.regions.B],
        },
        planter: prevSetup.layout.planter,
      };
      if (layout.planter == null && state.round.attackerSide === factionOf(playerKey)) {
        layout.planter = layout.regions.A.length ? layout.regions.A[0] : layout.regions.B[0];
      }
    } else {
      const order = rng.shuffle([0, 1, 2, 3, 4]);
      const aCount = rng.roll(0.5) ? 3 : 2;
      const ratingDesc = (list) => [...list].sort((x, y) => fighters[y].rating - fighters[x].rating || x - y);
      layout = { regions: { A: ratingDesc(order.slice(0, aCount)), B: ratingDesc(order.slice(aCount)) }, planter: null };
      if (state.round.attackerSide === factionOf(playerKey)) {
        layout.planter = layout.regions.A.length ? layout.regions.A[0] : layout.regions.B[0];
      }
    }
    submitSetup(playerKey, { regions: layout.regions, planter: layout.planter });
  }

  // ── 对枪与结算 ────────────────────────────────────────────────
  function resolveNow() {
    // duelFn 注入仅用于确定性剧本测试（GDD §14.3 L1）；默认走真实 duel
    const result = resolveRound(state.round, { mapId }, rng, duelFn || duel);
    state.round.result = result;
    state.pendingIncome = result;
    // 全场累计战绩（每回合结算时累加，供回合结算「累计 K/D」与终局总战绩）
    for (const side of ['T', 'CT']) {
      for (const f of state.round.sides[side].fighters) {
        f.matchKills += f.kills;
        f.matchDeaths += f.deaths;
        if (f.planted) f.matchPlants += 1;
      }
    }
    for (const ev of result.events) {
      log({ type: ev.type, ...ev });
    }
    log({
      type: 'ROUND_END',
      winnerSide: result.winnerSide,
      winType: result.winType,
      plantHappened: result.plantHappened,
      kills: result.kills,
      score: { ...state.score },
    });
    state.phase = 'RESOLVED';
  }

  function recordHistory() {
    const counts = (side) => {
      const acc = { A: 0, B: 0 };
      for (const f of state.round.sides[side].fighters) if (f.region) acc[f.region] += 1;
      return acc;
    };
    state.history.push({
      roundNo: state.round.no,
      T: counts('T'), CT: counts('CT'),
      TPlayer: state.round.sides.T.playerKey,
      CTPlayer: state.round.sides.CT.playerKey,
    });
  }

  function endMatch() {
    let winnerPlayer;
    if (state.half === 'OT') winnerPlayer = state.otScore.A >= OT_WIN_SCORE ? 'A' : 'B';
    else winnerPlayer = state.score.A >= WIN_SCORE ? 'A' : 'B';
    const winnerFaction = state.factions[winnerPlayer];
    state.result = {
      winnerFaction,
      winnerPlayer,
      humanWon: state.players[winnerPlayer].isHuman,
      score: { ...state.score },
      rounds: state.roundNo,
    };
    state.phase = 'MATCH_END';
    log({ type: 'MATCH_END', ...state.result });
  }

  function swapFactions() {
    const tmp = state.factions.T;
    state.factions.T = state.factions.CT;
    state.factions.CT = tmp;
    for (const side of ['T', 'CT']) {
      const fighters = state.players[state.factions[side]].fighters;
      state.sides[side].fighters = fighters;
      for (const f of fighters) f.side = side;
    }
    log({ type: 'HALF_SWITCH', half: state.half, factions: { ...state.factions } });
  }

  // 回合结束推进：比分 / 半场 / 加时 / 终局（GDD §5 ROUND_END）
  function continueFlow() {
    if (state.phase !== 'RESOLVED') throw new Error(`非法推进：当前 ${state.phase}`);
    const res = state.round.result;
    const winnerPlayer = state.factions[res.winnerSide];
    state.score[winnerPlayer] += 1;
    if (state.half === 'OT') state.otScore[winnerPlayer] += 1;
    recordHistory();
    state.prevRound = state.round;
    state.round = null;

    if (state.half === 'FIRST') {
      if (state.score.A >= WIN_SCORE || state.score.B >= WIN_SCORE) { endMatch(); return; }
      if (state.roundInHalf >= ROUNDS_PER_HALF) {
        state.half = 'SECOND';
        state.roundInHalf = 0;
        swapFactions();
        resetEconomy(state.sides, HALF_RESET_MONEY);
        log({ type: 'HALF_RESET', money: { T: sideMoney(state.sides.T), CT: sideMoney(state.sides.CT) } });
        startRound();
        return;
      }
      startRound();
      return;
    }

    if (state.half === 'SECOND') {
      if (state.score.A >= WIN_SCORE || state.score.B >= WIN_SCORE) { endMatch(); return; }
      if (state.roundInHalf >= ROUNDS_PER_HALF) {
        if (state.score.A === 6 && state.score.B === 6) {
          state.half = 'OT';
          state.roundInHalf = 0;
          if (!startOvertimeLoop(1)) return; // 需要人类选边 → 停在此处
          startRound();
          return;
        }
        endMatch();
        return;
      }
      startRound();
      return;
    }

    // half === 'OT'
    if (state.otScore.A >= OT_WIN_SCORE || state.otScore.B >= OT_WIN_SCORE) { endMatch(); return; }
    if (state.roundInHalf >= OT_ROUNDS_PER_HALF * 2) {
      // 2-2 平 → 新循环（此时必为 2-2，否则已分出胜负）
      state.roundInHalf = 0;
      if (!startOvertimeLoop(state.otLoop + 1)) return;
      startRound();
      return;
    }
    if (state.roundInHalf === OT_ROUNDS_PER_HALF) {
      swapFactions(); // 加时 2-2 换边：经济不重置
    }
    startRound();
  }

  function startOvertimeLoop(loop) {
    state.otLoop = loop;
    state.otScore = { A: 0, B: 0 };
    resetEconomy(state.sides, OT_RESET_MONEY);
    log({ type: 'OVERTIME_START', loop, money: { T: sideMoney(state.sides.T), CT: sideMoney(state.sides.CT) } });
    const chooser = loop % 2 === 1 ? otherOf(state.startChooser) : state.startChooser;
    if (human && chooser === HUMAN_KEY) {
      state.pendingChoice = { chooser, context: 'OT' };
      state.phase = 'SIDE_CHOICE';
      return false;
    }
    autoChoose(chooser, 'OT');
    return true;
  }

  return {
    state,
    start,
    completeSideChoice,
    startRound,
    applyPurchase,
    updateLayout: (playerKey, layout) => {
      assertSetupPhase(playerKey);
      applyLayout(playerKey, layout); // 交互阶段允许未满编，提交时再校验
    },
    submitSetup,
    submitAISetup,
    fallbackSetup,
    continueFlow,
    factionOf,
    providerCtx,
    humanKey: HUMAN_KEY,
  };
}

// 无头模式：AI vs AI 全程跑完（M0-tasks A6 / A7 / A8 共用）
export function playMatch(seed, mapId, aiA, aiB, opts = {}) {
  const human = opts.human ?? false;
  const m = createMatch({ seed, mapId, human, ai: null, duelFn: opts.duelFn || null });
  const providers = { A: aiA, B: aiB };
  m.start();
  if (m.state.phase === 'SIDE_CHOICE') {
    const { chooser } = m.state.pendingChoice;
    m.completeSideChoice(providers[chooser].chooseSide(m.providerCtx(chooser)));
  }
  m.startRound();
  let guard = 0;
  while (m.state.phase !== 'MATCH_END') {
    if (++guard > 500) throw new Error('死循环保护：超过 500 步未结束');
    if (m.state.phase === 'SETUP') {
      for (const pk of ['A', 'B']) {
        m.submitSetup(pk, providers[pk].decideSetup(m.providerCtx(pk)));
      }
      m.continueFlow();
    } else if (m.state.phase === 'SIDE_CHOICE') {
      const { chooser } = m.state.pendingChoice;
      m.completeSideChoice(providers[chooser].chooseSide(m.providerCtx(chooser)));
      m.startRound();
    } else if (m.state.phase === 'RESOLVED') {
      m.continueFlow();
    } else {
      throw new Error(`意外阶段 ${m.state.phase}`);
    }
  }
  return { state: m.state, events: m.state.events, result: m.state.result };
}
