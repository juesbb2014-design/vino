// 反恐大战 · 地图配置（GDD §10 · M0 三图，仅平面加成）
// bonus: 按阵营的平面加成（乘入对枪公式修正项）
// M1 将补充 mechanic（特色机制），由 modifiers() 管道消费。

export const MAPS = {
  mirage:  { id: 'mirage',  name: 'Mirage',  bonus: { T: 0,    CT: 0 } },
  inferno: { id: 'inferno', name: 'Inferno', bonus: { T: 0,    CT: 0.04 } },
  anubis:  { id: 'anubis',  name: 'Anubis',  bonus: { T: 0.05, CT: 0 } },
};

export const MAP_IDS = Object.keys(MAPS);
