// 反恐大战 · 核心常量（GDD §13 数值总表 · M0 子集）
// 唯一真源：数值改动以 GDD 为准，此处仅做映射。调参不改代码（GDD 附录 B）。

// 对枪公式（GDD §6.1）
export const RATING_COEF = 1.303;        // Rating → 赔率系数 10^(1.303 × Rating)
export const CLAMP_MIN = 0.10;           // 胜率 clamp 下限
export const CLAMP_MAX = 0.90;           // 胜率 clamp 上限
export const MOD_CAP = 2.0;              // 修正乘区上限（技能×羁绊×地图×道具，单方）
export const FATIGUE_BASE = 0.92;        // 疲劳系数
export const FATIGUE_MAX_LAYERS = 3;     // 疲劳层数上限（−22%）

// 赛制（GDD §4）
export const ROUNDS_PER_HALF = 6;        // 每半场回合数
export const WIN_SCORE = 7;              // 常规赛先 7 分胜
export const OT_ROUNDS_PER_HALF = 2;     // 加时循环 2+2
export const OT_WIN_SCORE = 3;           // 加时先 3 分胜

// 经济（GDD §7）
export const WIN_INCOME = 3250;          // 胜者收入
export const EXPLOSION_INCOME = 3500;    // 爆炸胜利收入
export const KILL_REWARD = 300;          // 击杀奖励（每人每击杀）
export const PLANT_REWARD = 300;         // 下包奖励（攻方全员，无论输赢）
export const LOSS_BONUS_BASE = 1400;     // 败者奖金基数
export const LOSS_BONUS_STEP = 500;      // 连败递增
export const LOSS_BONUS_CAP = 3400;      // 败者奖金封顶
export const MONEY_CAP = 16000;          // 金钱上限
export const HALF_RESET_MONEY = 800;     // 半场重置（手枪局）
export const OT_RESET_MONEY = 10000;     // 加时循环重置

// 阶段
// 暗阶段时限：产品决策改为「不限时」（原 GDD §5/§13 为 20 秒；Infinity = 不限时）。
// 超时兜底逻辑（沿用上回合布阵）仍保留在 engine/match.js 的 fallbackSetup，供未来恢复限时或调试使用。
export const SETUP_TIME_LIMIT_MS = Infinity;

export const REGIONS = ['A', 'B'];       // 两个包区
export const FACTION_NAMES = { T: '进攻方', CT: '防守方' };
