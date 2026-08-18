// C4 手工回归单（M0-scope §6.4 五场景）· 剧本化自动化版
// 通过 createMatch 的 duelFn 注入确定性对枪剧本，使每个场景 100% 可复现。
// 人工试玩部分（体感/手感）见 docs/M0-playtest-checklist.md（C5）。
// 运行：node tests/scenarios.js

import { createMatch } from '../js/engine/match.js';
import { createAI } from '../js/ai.js';
import { WEAPONS, UTILITIES } from '../js/config/weapons.js';

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log(`✓ ${name}`);
  } catch (e) {
    failures++;
    console.log(`✗ ${name} —— ${String((e && e.message) || e)}`);
  }
}
function eq(actual, expected, msg) {
  if (actual !== expected) throw new Error(`${msg}: 实际 ${actual}，期望 ${expected}`);
}
function ok(cond, msg) {
  if (!cond) throw new Error(msg);
}

// 剧本化对决：按队列出结果（'a'=攻方胜，'b'=守方胜），耗尽即报错
function scriptedDuel(queue) {
  return (a, b, ctx, rng) => {
    const w = queue.shift();
    if (!w) throw new Error('剧本耗尽：实际对决次数多于预期');
    const detail = (f) => ({
      side: f.side, cardId: f.cardId, idx: f.idx, rating: f.rating,
      weapon: f.weapon, utils: [...(f.utils || [])], chain: f.chain || 0,
      O: 1, base: 1, modifiers: [],
    });
    return { winner: w, p: 0.5, a: detail(a), b: detail(b) };
  };
}

// 固定 3-2 布阵 + 无购买的 provider（带包给进攻方）
function fixedProvider(customBuys = null) {
  return {
    chooseSide: () => 'T',
    decideSetup: (ctx) => {
      const side = ctx.side;
      return {
        buys: customBuys ? customBuys(ctx) : {},
        regions: { A: [0, 1, 2], B: [3, 4] },
        planter: side === 'T' ? 0 : null,
      };
    },
  };
}

// 驱动一场对局（human:true 走玩家契约路径）
function drive(m, providerA, providerB, onRound) {
  m.start();
  if (m.state.phase === 'SIDE_CHOICE') m.completeSideChoice('T');
  m.startRound();
  let guard = 0;
  while (m.state.phase !== 'MATCH_END') {
    if (++guard > 200) throw new Error('死循环保护');
    if (m.state.phase === 'SETUP') {
      m.submitSetup('A', providerA.decideSetup(m.providerCtx('A')));
      m.submitSetup('B', providerB.decideSetup(m.providerCtx('B')));
      if (onRound) onRound(m);
      m.continueFlow();
    } else if (m.state.phase === 'SIDE_CHOICE') {
      m.completeSideChoice('T');
      m.startRound();
    } else if (m.state.phase === 'RESOLVED') {
      m.continueFlow();
    } else {
      throw new Error(`意外阶段 ${m.state.phase}`);
    }
  }
  return m;
}

// ══ 场景 1：手枪局全 ECO（不买）→ R2 应满配 ══════════════════
check('C4-1 手枪局全ECO → R2 应满配', () => {
  const m = createMatch({ seed: 501, mapId: 'mirage', human: true, ai: null, duelFn: scriptedDuel(['a', 'a', 'a', 'a', 'a']) });
  m.start();
  if (m.state.phase === 'SIDE_CHOICE') m.completeSideChoice('T');
  m.startRound();
  m.submitSetup('A', fixedProvider().decideSetup(m.providerCtx('A'))); // 不买
  m.submitSetup('B', fixedProvider().decideSetup(m.providerCtx('B')));
  const winner = m.state.round.result.winnerSide;
  ok(winner === 'T', 'R1 胜者应为 T');
  m.continueFlow();
  // R2 回合开始：胜方每人 $800+$3250+击杀 ≥ $4050 ≥ 满配线 $4000
  for (const f of m.state.sides[winner].fighters) {
    ok(f.money >= 4000, `胜方选手 ${f.name} 余额 ${f.money} 未达满配线 $4000`);
  }
  const avg = m.state.sides[winner].fighters.reduce((s, f) => s + f.money, 0) / 5;
  console.log(`   → R2 胜方人均 $${avg.toFixed(0)}（满配线 $4000，可出步枪+2道具）`);
});

// ══ 场景 2：连败 3 场 → 强起赢一局 → 观察败者奖金流水 ══════════
check('C4-2 连败3场强起翻盘 + 败者奖金流水', () => {
  // R1-3 防守方全胜（T 连败 3 场），R4 攻方翻盘；每回合固定 5 场对枪
  const queue = [
    ...['b', 'b', 'b', 'b', 'b'], // R1 T 负
    ...['b', 'b', 'b', 'b', 'b'], // R2 T 负
    ...['b', 'b', 'b', 'b', 'b'], // R3 T 负
    ...['a', 'a', 'a', 'a', 'a'], // R4 T 胜（强起）
  ];
  const m = createMatch({ seed: 502, mapId: 'mirage', human: true, ai: null, duelFn: scriptedDuel(queue) });
  const lossBonuses = [1400, 1900, 2400];
  const tBuyR4 = (ctx) => {
    const side = 'T';
    if (ctx.side !== 'T' || ctx.round.roundInHalf !== 4) return {};
    const buys = {};
    for (const f of ctx.round.sides[side].fighters) {
      if (f.money >= WEAPONS.deagle.price + UTILITIES.flash.price) {
        buys[f.idx] = { weapon: 'deagle', utils: ['flash'] };
      }
    }
    return buys;
  };
  m.start();
  if (m.state.phase === 'SIDE_CHOICE') m.completeSideChoice('T');
  m.startRound();
  let guard = 0;
  while (m.state.phase !== 'MATCH_END') {
    if (++guard > 100) throw new Error('死循环');
    if (m.state.phase === 'SETUP') {
      const rn = m.state.round.no;
      m.submitSetup('A', fixedProvider(tBuyR4).decideSetup(m.providerCtx('A')));
      m.submitSetup('B', fixedProvider(tBuyR4).decideSetup(m.providerCtx('B')));
      const res = m.state.round.result;
      if (rn <= 3) {
        eq(res.winnerSide, 'CT', `R${rn} 胜者`);
      } else if (rn === 4) {
        eq(res.winnerSide, 'T', 'R4 胜者（强起翻盘）');
        // 强起：T 侧武器应为沙鹰/MP7（非步枪）
        const weapons = m.state.round.sides.T.fighters.map((f) => f.weapon);
        ok(weapons.some((w) => w === 'deagle' || w === 'mp7'), `R4 T 侧应有强起武器，实际 ${JSON.stringify(weapons)}`);
        // 败者奖金流水：R2/R3/R4 开始时 T 侧收入 = L1/L2/L3（0 击杀，无其他来源）
        const incomes = m.state.events.filter((e) => e.type === 'INCOME');
        eq(incomes.length, 3, 'R4 前应有 3 次收入事件（R2/R3/R4）');
        for (let i = 0; i < 3; i++) {
          eq(incomes[i].roundNo, i + 2, `收入事件回合号 R${i + 2}`);
          eq(incomes[i].flow.T[0].amount, lossBonuses[i], `R${i + 2} 败者奖金 L${i + 1}`);
        }
        console.log('   → 败者奖金流水：L1 $1400 → L2 $1900 → L3 $2400 ✓');
      }
      m.continueFlow();
      // 连败计数在下一回合 ROUND_START 收入结算时更新
      if (rn <= 3) {
        eq(m.state.sides.T.lossStreak, rn, `R${rn} 后 T 连败计数`);
      }
      if (rn === 4) {
        eq(m.state.sides.T.lossStreak, 0, 'R4 胜后 T 连败清零');
        eq(m.state.sides.CT.lossStreak, 1, 'CT 落败连败计数为 1（对手经济回落到败者奖金起点）');
        break; // 场景观察点已到，不跑完整局
      }
    } else if (m.state.phase === 'SIDE_CHOICE') {
      m.completeSideChoice('T');
      m.startRound();
    } else if (m.state.phase === 'RESOLVED') {
      m.continueFlow();
    } else {
      throw new Error('意外阶段');
    }
  }
});

// ══ 场景 3：1v3 残局翻盘（剧本强制发生）══════════════════════
check('C4-3 1v3 残局翻盘', () => {
  // B 区 T 全灭（4 负），包区 T0 一穿三 → 最终对决再胜 2 人 → 爆炸胜利
  const queue = ['b', 'b', 'b', 'b', 'a', 'a', 'a', 'a', 'a'];
  const m = createMatch({ seed: 503, mapId: 'mirage', human: true, ai: null, duelFn: scriptedDuel(queue) });
  const custom = (ctx) => {
    if (ctx.side !== 'T') return { buys: {}, regions: { A: [0, 1, 2], B: [3, 4] }, planter: null };
    return { buys: {}, regions: { A: [0], B: [1, 2, 3, 4] }, planter: 0 }; // T 包区仅 1 人（1v3）
  };
  m.start();
  if (m.state.phase === 'SIDE_CHOICE') m.completeSideChoice('T');
  m.startRound();
  m.submitSetup('A', m.factionOf('A') === 'T' ? custom(m.providerCtx('A')) : fixedProvider().decideSetup(m.providerCtx('A')));
  m.submitSetup('B', m.factionOf('B') === 'T' ? custom(m.providerCtx('B')) : fixedProvider().decideSetup(m.providerCtx('B')));
  const res = m.state.round.result;
  eq(res.winnerSide, 'T', '胜者');
  eq(res.winType, 'EXPLOSION', '爆炸胜利');
  const t0 = m.state.round.sides.T.fighters[0];
  eq(t0.kills, 5, 'T0 五杀 ACE（1v3 包区 + 2 人最终对决）');
  eq(res.plantHappened, true, '已下包');
  console.log(`   → T0 包区 1v3 后疲劳链 ${t0.chain} 场连胜，最终对决再胜 2 人`);
});

// ══ 场景 4：AWP 阵亡 → 下回合回默认手枪 ══════════════════════
check('C4-4 AWP阵亡 → 下回合默认手枪', () => {
  const m = createMatch({ seed: 504, mapId: 'mirage', human: true, ai: null, duelFn: scriptedDuel(['b', 'b', 'b', 'b', 'b', 'a', 'a', 'a', 'a', 'a']) });
  m.start();
  if (m.state.phase === 'SIDE_CHOICE') m.completeSideChoice('T');
  m.startRound();
  const tPlayer = m.state.factions.T;
  const t0 = m.state.players[tPlayer].fighters[0];
  t0.money = WEAPONS.awp.price;
  m.applyPurchase(tPlayer, 0, { weapon: 'awp' });
  eq(t0.weapon, 'awp', 'R1 已购 AWP');
  m.submitSetup('A', fixedProvider().decideSetup(m.providerCtx('A')));
  m.submitSetup('B', fixedProvider().decideSetup(m.providerCtx('B')));
  eq(m.state.round.result.winnerSide, 'CT', 'R1 防守方胜');
  ok(!t0.alive, 'T0 阵亡（装备销毁）');
  m.continueFlow();
  eq(t0.weapon, 'glock', 'R2 T0 回到默认手枪（Glock）');
  console.log('   → AWP 销毁 → R2 默认手枪 ✓');
});

// ══ 场景 5：半场重置 $800 / 加时循环 $10000 ══════════════════
check('C4-5 半场重置$800 / 加时循环$10000', () => {
  // 按队伍计分：上半场攻方全胜（某队 +6）→ 半场换边；下半场攻方全胜（另一队 +6）→ 6-6 进加时；
  // 加时循环 1：攻方 2 连胜 → 换边后守方胜（+3）→ 加时线 3 分结束。
  const queue = [];
  for (let i = 0; i < 6; i++) queue.push(...['a', 'a', 'a', 'a', 'a']);   // 上半场 T（队 X）横扫
  for (let i = 0; i < 6; i++) queue.push(...['a', 'a', 'a', 'a', 'a']);   // 下半场换边后新 T（队 Y）横扫 → 6-6
  queue.push(...['a', 'a', 'a', 'a', 'a']);                                // 加时 R1：T 胜
  queue.push(...['a', 'a', 'a', 'a', 'a']);                                // 加时 R2：T 胜
  queue.push(...['b', 'b', 'b', 'b', 'b']);                                // 加时 R3（换边）：守方（原 T 队）胜 → 3 分
  const m = createMatch({ seed: 505, mapId: 'mirage', human: true, ai: null, duelFn: scriptedDuel(queue) });
  let sawReset = false;
  let sawOT = false;
  m.start();
  if (m.state.phase === 'SIDE_CHOICE') m.completeSideChoice('T');
  m.startRound();
  let guard = 0;
  while (m.state.phase !== 'MATCH_END') {
    if (++guard > 200) throw new Error('死循环');
    if (m.state.phase === 'SETUP') {
      const half = m.state.half;
      const rih = m.state.roundInHalf;
      if (half === 'SECOND' && rih === 1) {
        sawReset = true;
        for (const side of ['T', 'CT']) {
          for (const f of m.state.sides[side].fighters) eq(f.money, 800, `下半场 R1 ${side} 钱包重置`);
        }
        console.log('   → 半场换边：双方 $800 ✓');
      }
      if (half === 'OT' && rih === 1) {
        sawOT = true;
        for (const side of ['T', 'CT']) {
          for (const f of m.state.sides[side].fighters) eq(f.money, 10000, `加时循环 R1 ${side} 钱包重置`);
        }
        console.log('   → 加时循环：双方 $10000 ✓');
      }
      m.submitSetup('A', fixedProvider().decideSetup(m.providerCtx('A')));
      m.submitSetup('B', fixedProvider().decideSetup(m.providerCtx('B')));
      m.continueFlow();
    } else if (m.state.phase === 'SIDE_CHOICE') {
      m.completeSideChoice('T');
      m.startRound();
    } else if (m.state.phase === 'RESOLVED') {
      m.continueFlow();
    } else {
      throw new Error('意外阶段');
    }
  }
  ok(sawReset, '应观察到半场重置');
  ok(sawOT, '应观察到加时循环');
  // 按队伍计分：胜队 6+3=9，负队 6
  eq(Math.max(m.state.result.score.A, m.state.result.score.B), 9, '胜队总分 9（6+3）');
  eq(Math.min(m.state.result.score.A, m.state.result.score.B), 6, '负队总分 6');
  eq(m.state.result.rounds, 15, '总回合数 12+3');
});

console.log(failures === 0 ? '\nC4 手工回归单（剧本化）5/5 通过 ✓' : `\nC4 未通过：${failures}/5`);
process.exitCode = failures === 0 ? 0 : 1;
