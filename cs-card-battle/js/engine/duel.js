// 反恐大战 · 单场对枪结算（GDD §6.1 · M0-scope §4）
// O_X = 10^(1.303 × Rating_X) × 武器赔率_X × 疲劳_X × 修正_X
// P(X胜) = clamp( O_X / (O_X + O_Y), 10%, 90% )
// 疲劳 = 0.92^(本回合连续对枪场次−1)，最多 3 层
// 修正_X = 技能 × 羁绊 × 地图 × 道具（M0：仅地图平面加成 + 道具），乘区上限 ×2.0

import {
  RATING_COEF, CLAMP_MIN, CLAMP_MAX, FATIGUE_BASE, FATIGUE_MAX_LAYERS, MOD_CAP,
} from '../config/constants.js';
import { WEAPONS, UTILITIES } from '../config/weapons.js';
import { MAPS } from '../config/maps.js';

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// 修正器管道（GDD 附录 B）：modifiers(player, opponent, duelContext) → product
// 分层累乘「技能 × 羁绊 × 地图 × 道具」，统一在引擎单点 clamp。
// M0 挂点：地图平面加成 + 道具（仅该选手本回合首次对枪生效）。
// M1 在此填入技能（WEAPON_BONUS/CLUTCH/…）、羁绊、地图特色机制。
export function modifiers(fighter, opponent, ctx) {
  let product = 1;
  const detail = [];

  // 地图平面加成（M0 三图：Mirage 0 / Inferno CT+4% / Anubis T+5%）
  const map = MAPS[ctx.mapId];
  const mapBonus = map ? (map.bonus[fighter.side] || 0) : 0;
  if (mapBonus !== 0) {
    product *= 1 + mapBonus;
    detail.push({ layer: 'MAP', id: ctx.mapId, p: mapBonus });
  }

  // 道具：一次性、仅本回合首场对枪生效（fighter.chain === 0）
  if (fighter.chain === 0 && fighter.utils && fighter.utils.length) {
    for (const uid of fighter.utils) {
      const u = UTILITIES[uid];
      if (!u) continue;
      product *= 1 + u.bonus;
      detail.push({ layer: 'UTILITY', id: uid, p: u.bonus });
    }
  }

  const capped = Math.min(product, MOD_CAP);
  return { product: capped, capped: capped !== product, detail };
}

// 计算单方赔率及各项分量（供日志回放）
export function oddsOf(fighter, opponent, ctx) {
  const weapon = WEAPONS[fighter.weapon] || WEAPONS.glock;
  const rating = Math.pow(10, RATING_COEF * fighter.rating);
  const fatigue = Math.pow(FATIGUE_BASE, Math.min(fighter.chain || 0, FATIGUE_MAX_LAYERS));
  const mod = modifiers(fighter, opponent, ctx);
  const base = rating * weapon.odds * fatigue;
  return { rating, weaponOdds: weapon.odds, fatigue, base, mod, O: base * mod.product };
}

// 纯函数：返回 P(a 胜)，不消耗随机数（测试与日志用）
export function duelProb(a, b, ctx) {
  const oa = oddsOf(a, b, ctx);
  const ob = oddsOf(b, a, ctx);
  const p = clamp(oa.O / (oa.O + ob.O), CLAMP_MIN, CLAMP_MAX);
  return { p, a: oa, b: ob };
}

// 单场对枪：消耗一次 rng.roll(p)，返回 { winner: 'a'|'b', p, a, b }
export function duel(a, b, ctx, rng) {
  const { p, a: oa, b: ob } = duelProb(a, b, ctx);
  const aWins = rng.roll(p);
  return {
    winner: aWins ? 'a' : 'b',
    p,
    a: {
      side: a.side, cardId: a.cardId, idx: a.idx, rating: a.rating,
      weapon: a.weapon, utils: [...(a.utils || [])], chain: a.chain || 0,
      O: oa.O, base: oa.base, ratingOdds: oa.rating, weaponOdds: oa.weaponOdds,
      fatigue: oa.fatigue, modifiers: oa.mod.detail, capped: oa.mod.capped,
    },
    b: {
      side: b.side, cardId: b.cardId, idx: b.idx, rating: b.rating,
      weapon: b.weapon, utils: [...(b.utils || [])], chain: b.chain || 0,
      O: ob.O, base: ob.base, ratingOdds: ob.rating, weaponOdds: ob.weaponOdds,
      fatigue: ob.fatigue, modifiers: ob.mod.detail, capped: ob.mod.capped,
    },
  };
}
