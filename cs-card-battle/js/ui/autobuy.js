// 反恐大战 · 自动购买规划器（v0.1.3 · 玩家便捷功能）
// 纯函数：给定 5 名选手（各自钱包 + 已有装备），输出按「团队资金范围内对枪胜率最优」的购买方案。
// 策略：
//   1. 团队资金池 = 各选手钱包之和（发装备：资金可跨选手使用，由引擎 applyPurchase 落实扣款）；
//   2. 武器阶段：按 Rating 降序，每人买「买得起且赔率高于现有（含上回合保枪）的最高赔率武器」；
//   3. 道具阶段：同序补满 ≤2 件（加成高且便宜优先：闪光 6% > 燃烧 6% > 烟雾 5% > 手雷 4%）。
// 返回 actions 数组（按资金消耗顺序排列），UI 依次调用 match.applyPurchase 即可无超支风险。

import { WEAPONS, UTILITIES, weaponUsableBy } from '../config/weapons.js';

// 赔率降序（同赔率仅阵营不同，按阵营过滤后自然只剩一把）
const WEAPON_PRIORITY = ['awp', 'ak47', 'm4a1', 'scout', 'mp7', 'deagle', 'duals', 'p250'];
// 加成降序、同加成价格升序
const UTIL_PRIORITY = ['flash', 'molotov', 'smoke', 'he'];

export function planAutoBuy(fighters, side) {
  const order = [...fighters].sort((a, b) => b.rating - a.rating || a.idx - b.idx);
  let pool = fighters.reduce((s, f) => s + f.money, 0);
  const actions = []; // { idx, weapon, utils } 按资金消耗顺序

  // 武器阶段
  for (const f of order) {
    if (f.buys && f.buys.weapon) continue; // 本回合已购过（自动购买不覆盖手动购买）
    const currentOdds = (f.weapon && WEAPONS[f.weapon]) ? WEAPONS[f.weapon].odds : 1.0;
    let best = null;
    for (const id of WEAPON_PRIORITY) {
      const w = WEAPONS[id];
      if (!w || !weaponUsableBy(id, side)) continue;
      if (w.price > pool) continue;
      if (w.odds <= currentOdds) continue; // 不比现有（含保枪）更强则不换
      best = id;
      break;
    }
    if (best) {
      pool -= WEAPONS[best].price;
      actions.push({ idx: f.idx, weapon: best, utils: [] });
    }
  }

  // 道具阶段：补满至 2 件
  for (const f of order) {
    const owned = (f.utils || []).length;
    const cap = Math.max(0, 2 - owned);
    const utils = [];
    for (const id of UTIL_PRIORITY) {
      if (utils.length >= cap) break;
      const u = UTILITIES[id];
      if (pool >= u.price) {
        pool -= u.price;
        utils.push(id);
      }
    }
    if (utils.length) {
      const existing = actions.find((a) => a.idx === f.idx);
      if (existing) existing.utils = utils;
      else actions.push({ idx: f.idx, weapon: null, utils });
    }
  }

  return actions;
}
