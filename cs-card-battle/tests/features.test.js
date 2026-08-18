// v0.1.3 特性测试：发装备（跨选手资金购买）+ 自动购买规划器
// 运行：node tests/features.test.js

import { createMatch } from '../js/engine/match.js';
import { planAutoBuy } from '../js/ui/autobuy.js';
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

const mkFighter = (idx, rating, money, extra = {}) => ({
  idx, rating, money, weapon: null, utils: [], buys: { weapon: null, utils: [] }, ...extra,
});

// ══ 发装备：本人资金不足自动动用队友资金 ══════════════════════
check('发装备：本人不足自动用队友资金', () => {
  const m = createMatch({ seed: 9001, mapId: 'mirage', human: true, ai: null });
  m.start();
  if (m.state.phase === 'SIDE_CHOICE') m.completeSideChoice('T');
  m.startRound();
  const fs = m.state.players.A.fighters;
  for (const f of fs) f.money = 0;
  fs[1].money = 3000;
  fs[3].money = 1000;

  m.applyPurchase('A', 0, { weapon: 'deagle', utils: ['flash'] }); // $700 + $200
  eq(fs[0].weapon, 'deagle', 'A0 拿到沙鹰');
  eq(fs[0].utils.join(','), 'flash', 'A0 拿到闪光');
  eq(fs[0].money, 0, 'A0 本人钱包扣空');
  eq(fs[1].money, 3000 - 900, '队友 A1 补足 900');
  eq(fs[3].money, 1000, 'A3 未被动用');

  // 团队总额不足（3100 < 4750）→ 报错且不扣款
  let threw = false;
  try { m.applyPurchase('A', 2, { weapon: 'awp' }); } catch { threw = true; }
  ok(threw, '团队余额不足应报错');
  eq(fs[1].money, 2100, '失败购买不扣款');
  ok(fs[2].weapon === 'glock' || fs[2].weapon === 'usp', '失败购买不改装备（仍为默认手枪）');
});

// ══ 自动购买规划器 ═══════════════════════════════════════════
check('自动购买：满配局按 Rating 优先级分配（不超支、T 无 M4A1）', () => {
  const fighters = [
    mkFighter(0, 1.02, 8000), mkFighter(1, 0.98, 5000), mkFighter(2, 0.97, 4000),
    mkFighter(3, 0.95, 4000), mkFighter(4, 0.94, 4000),
  ];
  const actions = planAutoBuy(fighters, 'T');
  const a0 = actions.find((a) => a.idx === 0);
  eq(a0.weapon, 'awp', 'Rating 最高者得 AWP');
  const pool = fighters.reduce((s, f) => s + f.money, 0);
  let spend = 0;
  for (const a of actions) {
    if (a.weapon) spend += WEAPONS[a.weapon].price;
    for (const u of a.utils) spend += UTILITIES[u].price;
  }
  ok(spend <= pool, `总花费 $${spend} ≤ 资金池 $${pool}`);
  ok(!actions.some((a) => a.weapon === 'm4a1'), 'T 侧不会买 M4A1');
  for (const a of actions) ok(a.utils.length <= 2, '每人道具 ≤2 件');
});

check('自动购买：小资金池（$800）→ 仅最高 Rating 得沙鹰', () => {
  const fighters = [
    mkFighter(0, 0.98, 160), mkFighter(1, 1.02, 160), mkFighter(2, 0.97, 160),
    mkFighter(3, 0.95, 160), mkFighter(4, 0.94, 160),
  ];
  const actions = planAutoBuy(fighters, 'T');
  eq(actions.filter((a) => a.weapon).length, 1, '只有一人买到武器');
  eq(actions[0].idx, 1, 'Rating 最高者先买');
  eq(actions[0].weapon, 'deagle', '买得起且赔率最高 = 沙鹰');
});

check('自动购买：保枪不降级 + 已购不覆盖', () => {
  const keeper = mkFighter(0, 1.1, 100, { weapon: 'awp' });
  const others = [1, 2, 3, 4].map((i) => mkFighter(i, 0.9, 0));
  const actions = planAutoBuy([keeper, ...others], 'CT');
  eq(actions.filter((a) => a.idx === 0 && a.weapon).length, 0, '保枪 AWP 不降级');
  const bought = mkFighter(0, 1.1, 9999, { buys: { weapon: 'ak47', utils: [] } });
  const actions2 = planAutoBuy([bought, ...others], 'CT');
  eq(actions2.filter((a) => a.idx === 0 && a.weapon).length, 0, '本回合已购不覆盖');
});

check('自动购买接入引擎：按方案顺序扣款守恒', () => {
  const m = createMatch({ seed: 9002, mapId: 'mirage', human: true, ai: null });
  m.start();
  if (m.state.phase === 'SIDE_CHOICE') m.completeSideChoice('T');
  m.startRound();
  const fs = m.state.players.A.fighters;
  const hf = m.factionOf('A');
  const before = fs.reduce((s, f) => s + f.money, 0);
  const actions = planAutoBuy(fs, hf);
  let spend = 0;
  for (const a of actions) {
    if (a.weapon) spend += WEAPONS[a.weapon].price;
    for (const u of a.utils) spend += UTILITIES[u].price;
    m.applyPurchase('A', a.idx, { weapon: a.weapon, utils: a.utils });
  }
  const after = fs.reduce((s, f) => s + f.money, 0);
  eq(after, before - spend, '团队资金扣款守恒');
  ok(spend <= before, '方案不超支');
  for (const f of fs) {
    if (f.weapon) ok(f.weapon === 'glock' || f.weapon === 'usp' || ['both', hf].includes(WEAPONS[f.weapon].side), `${f.name} 武器阵营合法`);
  }
  console.log(`   → 团队 $${before} 方案花费 $${spend}（${hf === 'T' ? 'T' : 'CT'} 侧）`);
});

console.log(failures === 0 ? '\n特性测试 5/5 通过 ✓' : `\n特性测试未通过：${failures}/5`);
process.exitCode = failures === 0 ? 0 : 1;
