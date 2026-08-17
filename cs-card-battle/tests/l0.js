// L0 单元测试库（GDD §14.2 子集 · M0-scope §6.1 十条 + 附加检查）
// 浏览器 Console 入口：window.runL0()；Node 入口：tests/l0.test.js
import { duelProb, oddsOf } from '../js/engine/duel.js';
import { resolveRegion, resolveRound } from '../js/engine/round.js';
import { createRng } from '../js/engine/rng.js';
import { lossBonus, applyRoundIncome } from '../js/engine/economy.js';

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

  // ── 回合级构造器（L0-7/8 用）────────────────────────────────────────
  const makeRound = ({ attackerSide = 'T', attk, deff, planterIdx }) => {
    const defenderSide = attackerSide === 'T' ? 'CT' : 'T';
    const mk = (side, spec) => spec.map((r) => ({
      idx: r.idx, cardId: `${side}${r.idx}`, name: `${side}${r.idx}`, rating: 1.0, side,
      weapon: side === 'T' ? 'glock' : 'usp', utils: [],
      region: r.region, order: r.order,
      planter: side === attackerSide && r.idx === planterIdx,
      alive: true, chain: 0, kills: 0, deaths: 0, planted: false,
    }));
    return {
      attackerSide,
      sides: {
        [attackerSide]: { fighters: mk(attackerSide, attk) },
        [defenderSide]: { fighters: mk(defenderSide, deff) },
      },
    };
  };
  // 剧本化对决：按数组顺序出结果（'a'=攻方胜，'b'=守方胜），耗尽即报错
  const scriptedDuel = (script) => (a, b, c, rng) => {
    const w = script.shift();
    if (w === undefined) throw new Error('剧本耗尽：对决次数多于预期');
    return {
      winner: w, p: 0.5,
      a: { side: a.side, cardId: a.cardId, O: 1, modifiers: [] },
      b: { side: b.side, cardId: b.cardId, O: 1, modifiers: [] },
    };
  };

  // L0-7 包转移：带包人阵亡 → 下一位继承；同区无人 → 守方立即胜
  t('L0-7 包转移顺序正确', () => {
    // 7a：t0（带包）先阵亡 → 包转给 t1；t1 反杀 → 下包、守方全灭 → 进攻方胜
    const r7a = makeRound({
      attackerSide: 'T', planterIdx: 0,
      attk: [{ idx: 0, region: 'A', order: 0 }, { idx: 1, region: 'A', order: 1 }, { idx: 2, region: 'B', order: 0 }],
      deff: [{ idx: 0, region: 'A', order: 0 }],
    });
    const res7a = resolveRound(r7a, { mapId: 'mirage' }, createRng(1), scriptedDuel(['b', 'a']));
    eq(res7a.winnerSide, 'T', '7a 胜者');
    eq(res7a.winType, 'ELIM_DEFENDERS', '7a 类型');
    eq(res7a.plantHappened, true, '7a 已下包');
    eq(res7a.plantedBy, 1, '7a 包转移给 t1');
    const plantEv = res7a.events.find((e) => e.type === 'BOMB' && e.event === 'PLANT');
    eq(plantEv.by, 'T1', '7a 下包人= t1');
    eq(r7a.sides.T.fighters[0].deaths, 1, '7a t0 阵亡');

    // 7b：同区攻方全灭 → 包被回收，守方立即胜（B 区攻方 t2 未接战也判负）
    const r7b = makeRound({
      attackerSide: 'T', planterIdx: 0,
      attk: [{ idx: 0, region: 'A', order: 0 }, { idx: 1, region: 'A', order: 1 }, { idx: 2, region: 'B', order: 0 }],
      deff: [{ idx: 0, region: 'A', order: 0 }],
    });
    const res7b = resolveRound(r7b, { mapId: 'mirage' }, createRng(1), scriptedDuel(['b', 'b']));
    eq(res7b.winnerSide, 'CT', '7b 胜者');
    eq(res7b.winType, 'BOMB_LOST', '7b 类型');
    eq(res7b.plantHappened, false, '7b 未下包');
  });

  // L0-8 回合胜负四分支无矛盾（GDD §4.3）
  t('L0-8 胜负四分支无矛盾', () => {
    // 分支1：防守方全灭 → 进攻方胜（爆炸胜利）
    const r1 = makeRound({
      attackerSide: 'T', planterIdx: 0,
      attk: [{ idx: 0, region: 'A', order: 0 }, { idx: 1, region: 'A', order: 1 }, { idx: 2, region: 'B', order: 0 }, { idx: 3, region: 'B', order: 1 }, { idx: 4, region: 'B', order: 2 }],
      deff: [{ idx: 0, region: 'A', order: 0 }, { idx: 1, region: 'B', order: 0 }],
    });
    const s1 = resolveRound(r1, { mapId: 'mirage' }, createRng(1), scriptedDuel(['a', 'a']));
    eq(s1.winnerSide, 'T', '分支1 胜者');
    eq(s1.winType, 'ELIM_DEFENDERS', '分支1 类型');
    eq(s1.plantHappened, true, '分支1 下包');

    // 分支2：进攻方全灭 → 防守方胜（收入 $3250，见 economy）
    const r2 = makeRound({
      attackerSide: 'T', planterIdx: 0,
      attk: [{ idx: 0, region: 'A', order: 0 }, { idx: 1, region: 'A', order: 1 }, { idx: 2, region: 'B', order: 0 }],
      deff: [{ idx: 0, region: 'A', order: 0 }, { idx: 1, region: 'A', order: 1 }, { idx: 2, region: 'B', order: 0 }],
    });
    const s2 = resolveRound(r2, { mapId: 'mirage' }, createRng(1), scriptedDuel(['b', 'b', 'b']));
    eq(s2.winnerSide, 'CT', '分支2 胜者');
    eq(s2.winType, 'BOMB_LOST', '分支2 类型（全灭→包丢失即判负）');

    // 分支3：双方幸存且包在攻方手中 → 包区最终对决：攻胜=爆炸
    const r3 = makeRound({
      attackerSide: 'T', planterIdx: 0,
      attk: [{ idx: 0, region: 'A', order: 0 }, { idx: 2, region: 'B', order: 0 }],
      deff: [{ idx: 0, region: 'A', order: 0 }, { idx: 1, region: 'A', order: 1 }, { idx: 2, region: 'B', order: 0 }],
    });
    const s3 = resolveRound(r3, { mapId: 'mirage' }, createRng(1), scriptedDuel(['b', 'a', 'a', 'a']));
    eq(s3.winnerSide, 'T', '分支3攻 胜者');
    eq(s3.winType, 'EXPLOSION', '分支3攻 爆炸');
    // 分支3b：守胜=拆包
    const r3b = makeRound({
      attackerSide: 'T', planterIdx: 0,
      attk: [{ idx: 0, region: 'A', order: 0 }, { idx: 2, region: 'B', order: 0 }],
      deff: [{ idx: 0, region: 'A', order: 0 }, { idx: 1, region: 'A', order: 1 }, { idx: 2, region: 'B', order: 0 }],
    });
    const s3b = resolveRound(r3b, { mapId: 'mirage' }, createRng(1), scriptedDuel(['b', 'a', 'a', 'b']));
    eq(s3b.winnerSide, 'CT', '分支3守 胜者');
    eq(s3b.winType, 'DEFUSE', '分支3守 拆包');

    // 分支4：双方幸存且包已丢失 → 进攻方立即判负
    // （B 区 t3 幸存、A 区 c0 幸存，但 A 区攻方全灭 → 包被回收）
    const r4 = makeRound({
      attackerSide: 'T', planterIdx: 0,
      attk: [{ idx: 0, region: 'A', order: 0 }, { idx: 1, region: 'A', order: 1 }, { idx: 2, region: 'B', order: 0 }, { idx: 3, region: 'B', order: 1 }],
      deff: [{ idx: 0, region: 'A', order: 0 }, { idx: 2, region: 'B', order: 0 }],
    });
    const s4 = resolveRound(r4, { mapId: 'mirage' }, createRng(1), scriptedDuel(['b', 'a', 'b', 'b']));
    eq(s4.winnerSide, 'CT', '分支4 胜者');
    eq(s4.winType, 'BOMB_LOST', '分支4 类型');
    eq(r4.sides.T.fighters[3].alive, true, '分支4 攻方幸存者 t3');

    const winTypes = [s1, s2, s3, s3b, s4].map((x) => x.winType);
    eq(new Set(winTypes).size, 4, '四分支类型互异（ELIM_DEFENDERS/BOMB_LOST/EXPLOSION/DEFUSE）');
    eq(new Set([s1, s2, s3, s3b, s4].map((x) => x.winnerSide)).size, 2, '胜者归属无矛盾');
  });

  // L0-9 连败奖金封顶 $3400；余额上限 $16000
  t('L0-9 连败封顶3400/上限16000', () => {
    const mkSides = () => ({
      T: { lossStreak: 0, fighters: [0, 1, 2, 3, 4].map((i) => ({ idx: i, cardId: `t${i}`, side: 'T', money: 0, kills: 0 })) },
      CT: { lossStreak: 0, fighters: [0, 1, 2, 3, 4].map((i) => ({ idx: i, cardId: `c${i}`, side: 'CT', money: 0, kills: 0 })) },
    });
    const sides = mkSides();
    const cum = [1400, 3300, 5700, 8600, 12000, 15400]; // 累计败者奖金
    for (let i = 0; i < 6; i++) {
      const result = { attackerSide: 'T', winnerSide: 'T', winType: 'ELIM_DEFENDERS', plantHappened: false, kills: { T: 0, CT: 0 } };
      applyRoundIncome(sides, result);
      eq(sides.CT.fighters[0].money, cum[i], `连败第${i + 1}场累计奖金（奖金 ${i === 0 ? 1400 : i === 1 ? 1900 : i === 2 ? 2400 : i === 3 ? 2900 : 3400}）`);
    }
    // 余额上限：大量收入后 money ≤ 16000
    for (const f of sides.T.fighters) { f.money = 16000; f.kills = 5; }
    const result = { attackerSide: 'T', winnerSide: 'T', winType: 'EXPLOSION', plantHappened: true, kills: { T: 25, CT: 10 } };
    applyRoundIncome(sides, result);
    eq(sides.T.fighters[0].money, 16000, '$16000 封顶');
    eq(sides.T.lossStreak, 0, '胜方连败清零');
    eq(sides.CT.lossStreak, 7, '败方连败累计');
  });

  // A5 附加验收：20 回合流水（连败 5 场后奖金恒 $3400、余额恒 ≤$16000）
  t('A5-附加 20回合流水', () => {
    const sides = {
      T: { lossStreak: 0, fighters: [0, 1, 2, 3, 4].map((i) => ({ idx: i, cardId: `t${i}`, side: 'T', money: 800, kills: 0 })) },
      CT: { lossStreak: 0, fighters: [0, 1, 2, 3, 4].map((i) => ({ idx: i, cardId: `c${i}`, side: 'CT', money: 800, kills: 0 })) },
    };
    for (let i = 0; i < 20; i++) {
      const result = { attackerSide: 'T', winnerSide: 'T', winType: 'EXPLOSION', plantHappened: true, kills: { T: 3, CT: 1 } };
      const before = sides.CT.fighters[0].money;
      applyRoundIncome(sides, result);
      if (i >= 4) eq(sides.CT.fighters[0].money, Math.min(before + 3400, 16000), `第${i + 1}回合败者奖金封顶（含 $16000 上限）`);
      for (const f of [...sides.T.fighters, ...sides.CT.fighters]) {
        if (f.money > 16000) throw new Error(`第${i + 1}回合余额超上限`);
        if (f.money < 0) throw new Error('余额为负');
      }
      // 每回合重置击杀（模拟新回合）
      for (const f of [...sides.T.fighters, ...sides.CT.fighters]) f.kills = 0;
    }
  });

  // A4 附加验收：1v3 大神翻盘率（GDD §6.2 示例；M0-tasks A4）
  t('A4-附加 1v3 大神翻盘率≈公式值', () => {
    const big = fighter({ side: 'T', rating: 1.35 });
    const N = 10000;
    let wins = 0;
    for (let seed = 1; seed <= N; seed++) {
      const a = { ...big, alive: true, chain: 0, kills: 0, deaths: 0 };
      const ds = [0, 1, 2].map((i) => ({ ...fighter({ side: 'CT', rating: 1.0, idx: i }), alive: true, chain: 0, kills: 0, deaths: 0 }));
      const br = resolveRegion([a], ds, { mapId: 'mirage', region: 'A', stage: 'REGION', isBombRegion: false }, createRng(seed));
      if (br.attkAlive.length > 0) wins++;
    }
    // 公式推导：p1=O/(O+1), O=10^(1.303×0.35)=2.858；p2=O×0.92/(O×0.92+1)；p3=O×0.92²/(…)
    const O = Math.pow(10, 1.303 * 0.35);
    const expected = (O / (O + 1)) * (O * 0.92 / (O * 0.92 + 1)) * (O * 0.92 * 0.92 / (O * 0.92 * 0.92 + 1));
    const rate = wins / N;
    approx(rate, expected, 0.03, '1v3 翻盘率');
    // 注：GDD §6.2 行文「1v3 约 32%」与锁定公式（1.303/0.92）推导值 ≈38% 不一致；
    // 按 GDD 冲突裁决（GDD 公式 > 行文示例 > M0-tasks 验收带），以锁定公式为准。
  });

  return results;
}
