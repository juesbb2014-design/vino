// C1 集成联调（引擎侧）：用与 main.js 完全相同的引擎 API 调用序列，
// 模拟「人类玩家 vs 简单 AI」完整对局（含购买/布阵/确认/超时兜底/加时选边）。
// UI 模块与无头自对弈共用同一 createMatch 核心 —— 本测试即该契约的验证。
// 运行：node tests/integration.js [N=40]

import { createMatch } from '../js/engine/match.js';
import { createAI } from '../js/ai.js';
import { createRng } from '../js/engine/rng.js';
import { MAP_IDS } from '../js/config/maps.js';
import { WEAPONS, UTILITIES } from '../js/config/weapons.js';

const N = Number(process.argv[2] || 40);
const HUMAN = 'A';

// 模拟 UI 侧玩家的行为：随机买 1 武器 + ≤2 道具，随机 3-2 布阵 + 带包
function humanDecide(match, uiRng) {
  const hf = match.factionOf(HUMAN);
  const round = match.state.round;
  const fighters = round.sides[hf].fighters;
  const isAttacker = hf === round.attackerSide;

  for (const f of fighters) {
    const buy = { weapon: null, utils: [] };
    let bal = f.money;
    const rifle = hf === 'T' ? 'ak47' : 'm4a1';
    if (bal >= WEAPONS.awp.price && uiRng.roll(0.2) && !f.buys.weapon) { buy.weapon = 'awp'; bal -= WEAPONS.awp.price; }
    else if (bal >= WEAPONS[rifle].price && uiRng.roll(0.6) && !f.buys.weapon) { buy.weapon = rifle; bal -= WEAPONS[rifle].price; }
    else if (bal >= WEAPONS.deagle.price && uiRng.roll(0.4) && !f.buys.weapon) { buy.weapon = 'deagle'; bal -= WEAPONS.deagle.price; }
    const utils = uiRng.shuffle(['flash', 'he', 'smoke', 'molotov']);
    for (const uid of utils) {
      if (buy.utils.length >= 2) break;
      if (bal >= UTILITIES[uid].price && uiRng.roll(0.5)) {
        buy.utils.push(uid);
        bal -= UTILITIES[uid].price;
      }
    }
    if (buy.weapon || buy.utils.length) match.applyPurchase(HUMAN, f.idx, buy);
  }

  const idxs = uiRng.shuffle(fighters.map((f) => f.idx));
  const aCount = uiRng.roll(0.5) ? 3 : 2;
  const regions = { A: idxs.slice(0, aCount), B: idxs.slice(aCount) };
  let planter = null;
  if (isAttacker) planter = regions.A.length ? regions.A[0] : regions.B[0];
  match.updateLayout(HUMAN, { regions, planter });
}

function runOne(seed, timeoutMode) {
  const uiRng = createRng(seed * 7919 + 13);
  const mapId = createRng(seed + 777).pick(MAP_IDS);
  const match = createMatch({ seed, mapId, human: true, ai: createAI('easy') });
  match.start();

  // 抛硬币选边
  if (match.state.phase === 'SIDE_CHOICE') {
    match.completeSideChoice(uiRng.roll(0.5) ? 'T' : 'CT');
  }
  match.startRound();

  let guard = 0;
  while (match.state.phase !== 'MATCH_END') {
    if (++guard > 500) throw new Error(`死循环 seed=${seed}`);
    if (match.state.phase === 'SETUP') {
      match.submitAISetup('B');
      if (match.state.phase !== 'SETUP') { match.continueFlow(); continue; }
      if (!timeoutMode || uiRng.roll(0.5)) {
        // 常规路径：购买 + 布阵 + 确认
        humanDecide(match, uiRng);
        match.submitSetup(HUMAN);
      } else {
        // 超时路径：沿用上回合布阵（首回合随机 3-2）
        match.fallbackSetup(HUMAN);
      }
      if (match.state.phase !== 'RESOLVED') throw new Error(`双方提交后未进入 RESOLVED seed=${seed}`);
      match.continueFlow();
    } else if (match.state.phase === 'SIDE_CHOICE') {
      // 加时选边（人类轮换选边权）
      match.completeSideChoice(uiRng.roll(0.5) ? 'T' : 'CT');
      match.startRound();
    } else if (match.state.phase === 'RESOLVED') {
      match.continueFlow();
    } else {
      throw new Error(`意外阶段 ${match.state.phase} seed=${seed}`);
    }
  }
  const r = match.state.result;
  if (!r.winnerPlayer) throw new Error(`无胜者 seed=${seed}`);
  // 累计战绩一致性：全场 matchKills 总和 == 各回合 ROUND_END 击杀总和；
  // matchDeaths 总和 == matchKills 总和（每次击杀对应一次阵亡）
  const roundKills = match.state.events
    .filter((e) => e.type === 'ROUND_END')
    .reduce((s, e) => s + e.kills.T + e.kills.CT, 0);
  let mk = 0;
  let md = 0;
  let mp = 0;
  for (const pk of ['A', 'B']) {
    for (const f of match.state.players[pk].fighters) {
      mk += f.matchKills;
      md += f.matchDeaths;
      mp += f.matchPlants;
    }
  }
  if (mk !== roundKills) throw new Error(`累计击杀不一致 seed=${seed}: ${mk} vs ${roundKills}`);
  if (md !== roundKills) throw new Error(`累计阵亡不一致 seed=${seed}: ${md} vs ${roundKills}`);
  if (mk > r.rounds * 10) throw new Error(`累计击杀超上限 seed=${seed}`);
  if (mp > r.rounds) throw new Error(`累计下包超上限 seed=${seed}`);
  return r;
}

let otSeen = 0;
let timeouts = 0;
for (let i = 1; i <= N; i++) {
  const timeoutMode = i % 2 === 0; // 一半对局走超时兜底路径
  if (timeoutMode) timeouts++;
  const r = runOne(i, timeoutMode);
  if (r.rounds > 12) otSeen++;
  if (i % 10 === 0) console.log(`✓ ${i}/${N}（seed=${i} ${r.score.A}-${r.score.B}，${r.rounds} 回合）`);
}
console.log(`\nC1 集成联调：${N} 局全部完成 ✓（超时兜底路径 ${timeouts} 局，加时 ${otSeen} 局均完赛）`);
