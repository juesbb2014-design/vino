// L0 单元测试库（GDD §14.2 子集 · M0-scope §6.1 十条 + 附加检查）
// 浏览器 Console 入口：window.runL0()；Node 入口：tests/l0.test.js
import { duelProb, oddsOf } from '../js/engine/duel.js';

export function runL0() {
  const results = [];
  const t = (name, fn) => {
    try {
      fn();
      results.push({ name, pass: true });
      console.log(`✓ ${name}`);
    } catch (e) {
      results.push({ name, pass: false, error: String((e && e.message) || e) });
      console.log(`✗ ${name} —— ${String((e && e.message) || e)}`);
    }
  };
  const approx = (actual, expected, tol, msg) => {
    if (Math.abs(actual - expected) > tol) {
      throw new Error(`${msg}: 实际 ${actual}，期望 ${expected}±${tol}`);
    }
  };
  const eq = (actual, expected, msg) => {
    if (actual !== expected) throw new Error(`${msg}: 实际 ${actual}，期望 ${expected}`);
  };

  // 测试用 fighter 构造器
  const fighter = (over = {}) => ({
    side: 'T', cardId: 'x', idx: 0, rating: 1.0, weapon: 'glock', utils: [], chain: 0, ...over,
  });
  const ctx = (mapId = 'mirage') => ({ mapId });

  // L0-1 同 Rating 同装备 → 50.0%
  t('L0-1 同Rating同装备=50.0%', () => {
    const { p } = duelProb(fighter({ side: 'T' }), fighter({ side: 'CT' }), ctx());
    approx(p, 0.5, 1e-9, '同Rating同装备');
  });

  // L0-2 ΔR=+0.2 → ≈64.5%
  t('L0-2 ΔR=+0.2→≈64.5%', () => {
    const { p } = duelProb(fighter({ side: 'T', rating: 1.0 }), fighter({ side: 'CT', rating: 0.8 }), ctx());
    approx(p, 0.645, 0.005, 'ΔR=0.2');
  });

  // L0-3 clamp [10%, 90%] 生效
  t('L0-3 clamp[10%,90%]生效', () => {
    const hi = duelProb(fighter({ side: 'T', rating: 2.0, weapon: 'awp' }), fighter({ side: 'CT', rating: 0.5 }), ctx()).p;
    approx(hi, 0.9, 1e-9, 'clamp 上限');
    const lo = duelProb(fighter({ side: 'T', rating: 0.5 }), fighter({ side: 'CT', rating: 2.0, weapon: 'awp' }), ctx()).p;
    approx(lo, 0.1, 1e-9, 'clamp 下限');
  });

  // L0-4 步枪 vs 默认手枪 → 85.0%
  t('L0-4 步枪vs默认手枪=85.0%', () => {
    const { p } = duelProb(fighter({ side: 'T', weapon: 'ak47' }), fighter({ side: 'CT', weapon: 'usp' }), ctx());
    approx(p, 0.85, 0.001, '步枪vs手枪');
  });

  // L0-5 AWP vs 步枪 → 58.5%
  t('L0-5 AWPvs步枪=58.5%', () => {
    const { p } = duelProb(fighter({ side: 'T', weapon: 'awp' }), fighter({ side: 'CT', weapon: 'm4a1' }), ctx());
    approx(p, 0.585, 0.002, 'AWPvs步枪');
  });

  // L0-6 疲劳第二场精确 −8%（0.92）
  t('L0-6 疲劳0.92精确-8%', () => {
    const o0 = oddsOf(fighter({ side: 'T' }), null, ctx());
    const o1 = oddsOf(fighter({ side: 'T', chain: 1 }), null, ctx());
    const o3 = oddsOf(fighter({ side: 'T', chain: 3 }), null, ctx());
    approx(o1.fatigue / o0.fatigue, 0.92, 1e-9, '第二场疲劳系数=0.92');
    approx(o3.fatigue, Math.pow(0.92, 3), 1e-9, '第三层封顶 0.92^3');
    const p1 = duelProb(fighter({ side: 'T', chain: 1 }), fighter({ side: 'CT' }), ctx()).p;
    approx(p1, 0.92 / 1.92, 1e-9, '第二场胜率=0.92/1.92');
  });

  // L0-10 地图平面加成：Anubis 攻方 ×1.05 / Inferno 守方 ×1.04
  t('L0-10 地图平面加成生效', () => {
    const anubis = duelProb(fighter({ side: 'T' }), fighter({ side: 'CT' }), ctx('anubis')).p;
    approx(anubis, 1.05 / 2.05, 1e-9, 'Anubis T×1.05');
    const inferno = duelProb(fighter({ side: 'T' }), fighter({ side: 'CT' }), ctx('inferno')).p;
    approx(inferno, 1 / 2.04, 1e-9, 'Inferno CT×1.04');
    const mirage = duelProb(fighter({ side: 'T' }), fighter({ side: 'CT' }), ctx('mirage')).p;
    approx(mirage, 0.5, 1e-9, 'Mirage ×1.00');
  });

  return results;
}
