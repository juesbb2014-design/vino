// 反恐大战 · 装备配置（GDD §8 · 拟真档）
// side: 'both' | 'T' | 'CT'（阵营专属）
// odds: 战斗强度赔率（vs 默认手枪 1.00）

export const WEAPONS = {
  glock:  { id: 'glock',  name: 'Glock-18', price: 0,    odds: 1.00, side: 'T',    kind: 'pistol' },
  usp:    { id: 'usp',    name: 'USP-S',    price: 0,    odds: 1.00, side: 'CT',   kind: 'pistol' },
  p250:   { id: 'p250',   name: 'P250',     price: 300,  odds: 1.25, side: 'both', kind: 'pistol' },
  duals:  { id: 'duals',  name: '双枪',     price: 400,  odds: 1.30, side: 'both', kind: 'pistol' },
  deagle: { id: 'deagle', name: '沙鹰',     price: 700,  odds: 1.63, side: 'both', kind: 'pistol' },
  mp7:    { id: 'mp7',    name: 'MP7',      price: 1500, odds: 2.13, side: 'both', kind: 'smg' },
  scout:  { id: 'scout',  name: '鸟狙',     price: 1700, odds: 2.57, side: 'both', kind: 'sniper' },
  ak47:   { id: 'ak47',   name: 'AK-47',    price: 2700, odds: 5.67, side: 'T',    kind: 'rifle' },
  m4a1:   { id: 'm4a1',   name: 'M4A1-S',   price: 2900, odds: 5.67, side: 'CT',   kind: 'rifle' },
  awp:    { id: 'awp',    name: 'AWP',      price: 4750, odds: 8.00, side: 'both', kind: 'sniper' },
};

export const UTILITIES = {
  flash:   { id: 'flash',   name: '闪光', price: 200, bonus: 0.06 },
  he:      { id: 'he',      name: '手雷', price: 300, bonus: 0.04 },
  smoke:   { id: 'smoke',   name: '烟雾', price: 300, bonus: 0.05 },
  molotov: { id: 'molotov', name: '燃烧', price: 500, bonus: 0.06 },
};

// 阵营默认手枪（免费）
export function defaultPistolFor(side) {
  return side === 'T' ? 'glock' : 'usp';
}

// 「武器赔率 → 对默认手枪胜率」提示（GDD §8.1 / M0-scope §3）
export function vsDefaultPistolPct(weaponId) {
  const w = WEAPONS[weaponId];
  if (!w) return 50;
  return Math.round((w.odds / (w.odds + 1.0)) * 1000) / 10;
}

export function weaponUsableBy(weaponId, side) {
  const w = WEAPONS[weaponId];
  return !!w && (w.side === 'both' || w.side === side);
}
