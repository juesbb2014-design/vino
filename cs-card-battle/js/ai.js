// 反恐大战 · AI 决策模块（GDD §11 / M0-scope §5）
// 三档参数化框架：M0 只实现简单档；普通/困难档的参数已按 GDD §11 预置，M1 接入
// 全部决策消耗共享 match rng（deterministic，可回放）。

import { WEAPONS, UTILITIES } from './config/weapons.js';

// 三档参数（GDD §11）
export const DIFFICULTIES = {
  easy: {
    label: '简单',
    buyNoise: 0.05,          // 购买档位 5% 噪声（降一档）
    utilization: 0.30,       // 历史利用度 p
    split: [                 // 分兵分布：A-B 人数
      { a: 3, b: 2, w: 0.45 },
      { a: 2, b: 3, w: 0.35 },
      { a: 4, b: 1, w: 0.12 },
      { a: 1, b: 4, w: 0.08 },
    ],
    planterMajority: 0.65,   // 带包 65% 多数区 / 35% 少数区
    orderRule: 'rating_desc',
  },
  normal: {
    label: '普通',
    buyNoise: 0.05,
    utilization: 0.50,
    split: [
      { a: 3, b: 2, w: 0.45 },
      { a: 2, b: 3, w: 0.35 },
      { a: 4, b: 1, w: 0.12 },
      { a: 1, b: 4, w: 0.08 },
    ],
    planterMajority: 0.65,
    orderRule: 'rating_desc',
  },
  hard: {
    label: '困难',
    buyNoise: 0.05,
    utilization: 0.70,
    split: [
      { a: 3, b: 2, w: 0.45 },
      { a: 2, b: 3, w: 0.35 },
      { a: 4, b: 1, w: 0.12 },
      { a: 1, b: 4, w: 0.08 },
    ],
    planterMajority: 0.65,
    orderRule: 'rating_desc', // M1：困难追加 FIRST_DUEL 技能者放首位
  },
};

const BUY_UTILS = ['flash', 'he', 'smoke', 'molotov'];

export function createAI(level = 'easy') {
  const cfg = DIFFICULTIES[level] || DIFFICULTIES.easy;

  // 抛硬币选边：随机
  function chooseSide(ctx) {
    return ctx.rng.roll(0.5) ? 'T' : 'CT';
  }

  // 历史利用：守「对手最常攻的区」/ 攻「对手最空虚的区」（GDD §11）
  function historyTarget(ctx) {
    const { state } = ctx;
    const opp = ctx.opponentKey;
    const hist = state.history;
    if (!hist.length) return null;
    const defending = ctx.side !== ctx.round.attackerSide;
    // 我防守时研究对手的进攻历史；我进攻时研究对手的防守历史
    const wantOppSide = defending ? 'T' : 'CT';
    const tot = { A: 0, B: 0 };
    for (const h of hist) {
      const sideOfOpp = h.TPlayer === opp ? 'T' : 'CT';
      if (sideOfOpp !== wantOppSide) continue;
      tot.A += h[sideOfOpp].A;
      tot.B += h[sideOfOpp].B;
    }
    if (tot.A === 0 && tot.B === 0) return null;
    if (tot.A === tot.B) return null;
    const oppMajority = tot.A > tot.B ? 'A' : 'B';
    return defending ? oppMajority : oppMajority === 'A' ? 'B' : 'A';
  }

  // 购买分档（GDD §7.3 决策树 🔒 + §11 AI 参数 ⚙️）：按每名选手自己的钱包
  // 满配 ≥$4000（步枪/狙 + 2 道具）/ 强起 $2000-4000 / ECO <$2000，附 5% 噪声
  // 说明：§11 写「≥$4500 满配」为 ⚙️ 占位值；按 §7.3 锁定档位「$4000+ 满配」校准，
  //       使「手枪局全 ECO → R2 应满配」成立（胜方 $800+$3250+击杀 ≥ $4050）。
  function decideBuys(ctx) {
    const rng = ctx.rng;
    const side = ctx.side;
    const fighters = ctx.round.sides[side].fighters;

    const buys = {};
    for (const f of fighters) {
      const b = { weapon: null, utils: [] };
      let bal = f.money;
      let tier = bal >= 4000 ? 'full' : bal >= 2000 ? 'force' : 'eco';
      if (rng.roll(cfg.buyNoise)) tier = tier === 'full' ? 'force' : 'eco';
      if (tier === 'full') {
        const sideRifle = side === 'T' ? 'ak47' : 'm4a1';
        const weapon = bal >= 5350 && rng.roll(0.25) ? 'awp' : sideRifle;
        if (bal >= WEAPONS[weapon].price) {
          b.weapon = weapon;
          bal -= WEAPONS[weapon].price;
        }
        for (const uid of rng.shuffle(BUY_UTILS)) {
          if (b.utils.length >= 2) break;
          if (bal >= UTILITIES[uid].price) {
            b.utils.push(uid);
            bal -= UTILITIES[uid].price;
          }
        }
      } else if (tier === 'force') {
        let weapon = bal >= 1500 && rng.roll(0.5) ? 'mp7' : 'deagle';
        if (bal < WEAPONS[weapon].price) weapon = bal >= 300 ? 'p250' : null;
        if (weapon) {
          b.weapon = weapon;
          bal -= WEAPONS[weapon].price;
        }
        const cap = weapon === 'deagle' ? 2 : 1; // 沙鹰+2道具 或 MP7+1道具
        for (const uid of rng.shuffle(BUY_UTILS)) {
          if (b.utils.length >= cap) break;
          if (bal >= UTILITIES[uid].price) {
            b.utils.push(uid);
            bal -= UTILITIES[uid].price;
          }
        }
      } else {
        if (bal >= 300 && rng.roll(0.5)) {
          b.weapon = 'p250';
          bal -= WEAPONS.p250.price;
        }
      }
      buys[f.idx] = b;
    }
    return buys;
  }

  // 完整暗阶段决策（购买 + 分兵 + 带包 + 排序）
  function decideSetup(ctx) {
    const rng = ctx.rng;
    const side = ctx.side;
    const fighters = ctx.round.sides[side].fighters;
    const buys = decideBuys(ctx);

    // 分兵
    const draw = rng.weighted(cfg.split.map((s) => ({ item: s, w: s.w })));
    let a = draw.a;
    let b = draw.b;
    let majority = a > b ? 'A' : 'B';
    if (rng.roll(cfg.utilization)) {
      const target = historyTarget(ctx);
      if (target && target !== majority) {
        [a, b] = [b, a];
        majority = target;
      }
    }

    // 分配与排序：Rating 降序（镜像卡组下实际差异小，逻辑先行）
    const idxs = rng.shuffle(fighters.map((f) => f.idx));
    const orderBy = (list) => [...list].sort((x, y) => fighters[y].rating - fighters[x].rating || x - y);
    const regions = { A: orderBy(idxs.slice(0, a)), B: orderBy(idxs.slice(a)) };

    // 带包：65% 多数区 / 35% 少数区（仅进攻方）
    let planter = null;
    if (side === ctx.round.attackerSide) {
      const target = rng.roll(cfg.planterMajority) ? majority : majority === 'A' ? 'B' : 'A';
      planter = regions[target][0];
    }

    return { buys, regions, planter };
  }

  return { level, chooseSide, decideSetup };
}
