// 反恐大战 · 经济引擎（GDD §7）
// 收入矩阵、败者奖金（连败计数/封顶）、击杀/下包奖励、金钱上限 $16000、
// 半场重置 $800、加时循环 $10000、装备存续（阵亡销毁 / 存活保枪 / 道具一次性）。

import {
  WIN_INCOME, EXPLOSION_INCOME, KILL_REWARD, PLANT_REWARD,
  LOSS_BONUS_BASE, LOSS_BONUS_STEP, LOSS_BONUS_CAP, MONEY_CAP,
} from '../config/constants.js';
import { defaultPistolFor } from '../config/weapons.js';

// 败者奖金：$1400 + $500×连败数（以本回合开赛前连败计），封顶 $3400
export function lossBonus(streakBefore) {
  return Math.min(LOSS_BONUS_BASE + LOSS_BONUS_STEP * streakBefore, LOSS_BONUS_CAP);
}

// 回合收入矩阵（每人每回合，GDD §7.1）
// result: { attackerSide, winnerSide, winType, plantHappened, kills: {T,CT} }
// 说明：
//  - 进攻方胜（全灭/爆炸）一律 $3500（§4.3 分支1：守方全灭且包被攻方持有 → 爆炸胜利）；
//    若已下包再加 $300/人（§7.1 下包奖励，无论输赢）。
//  - 防守方胜（全灭/包丢失/拆包）$3250；进攻方若已下包仍有 $300 补偿（拆包情形）。
//  - 双方各得 击杀×$300（全队击杀总数 × 每人）。
//  - 败者按本回合开赛前连败数取败者奖金。
export function roundIncome(sides, result) {
  const attacker = result.attackerSide;
  const defender = attacker === 'T' ? 'CT' : 'T';
  const attackerWon = result.winnerSide === attacker;
  const income = { T: 0, CT: 0 };
  const flow = { T: [], CT: [] };

  if (attackerWon) {
    income[attacker] = EXPLOSION_INCOME + result.kills[attacker] * KILL_REWARD;
    flow[attacker].push({ label: '爆炸胜利/全灭', amount: EXPLOSION_INCOME });
    if (result.plantHappened) {
      income[attacker] += PLANT_REWARD;
      flow[attacker].push({ label: '下包奖励', amount: PLANT_REWARD });
    }
    if (result.kills[attacker] > 0) {
      flow[attacker].push({ label: `击杀 ×${result.kills[attacker]}`, amount: result.kills[attacker] * KILL_REWARD });
    }
    const lb = lossBonus(sides[defender].lossStreak);
    income[defender] = lb + result.kills[defender] * KILL_REWARD;
    flow[defender].push({ label: `败者奖金(L${sides[defender].lossStreak + 1})`, amount: lb });
    if (result.kills[defender] > 0) {
      flow[defender].push({ label: `击杀 ×${result.kills[defender]}`, amount: result.kills[defender] * KILL_REWARD });
    }
  } else {
    income[defender] = WIN_INCOME + result.kills[defender] * KILL_REWARD;
    flow[defender].push({ label: '胜利奖励', amount: WIN_INCOME });
    if (result.kills[defender] > 0) {
      flow[defender].push({ label: `击杀 ×${result.kills[defender]}`, amount: result.kills[defender] * KILL_REWARD });
    }
    const lb = lossBonus(sides[attacker].lossStreak);
    income[attacker] = lb + result.kills[attacker] * KILL_REWARD;
    flow[attacker].push({ label: `败者奖金(L${sides[attacker].lossStreak + 1})`, amount: lb });
    if (result.plantHappened) {
      income[attacker] += PLANT_REWARD;
      flow[attacker].push({ label: '下包补偿', amount: PLANT_REWARD });
    }
    if (result.kills[attacker] > 0) {
      flow[attacker].push({ label: `击杀 ×${result.kills[attacker]}`, amount: result.kills[attacker] * KILL_REWARD });
    }
  }

  return { income, flow };
}

// 应用收入：+收入、$16000 封顶、连败计数（胜方清零 / 败方 +1）
// sides: { T: { money, lossStreak }, CT: {...} }
export function applyRoundIncome(sides, result) {
  const { income, flow } = roundIncome(sides, result);
  for (const side of ['T', 'CT']) {
    sides[side].money = Math.min(sides[side].money + income[side], MONEY_CAP);
  }
  const loser = result.winnerSide === 'T' ? 'CT' : 'T';
  sides[result.winnerSide].lossStreak = 0;
  sides[loser].lossStreak += 1;
  return { income, flow };
}

// 经济重置（半场 $800 / 加时循环 $10000）：金钱与连败计数一并清零
export function resetEconomy(sides, amount) {
  for (const side of ['T', 'CT']) {
    sides[side].money = amount;
    sides[side].lossStreak = 0;
  }
}

// 装备存续（GDD §7.2）：回合开始时按上回合存活状态结算
// 阵亡 → 默认手枪（装备全掉）；存活 → 保枪（武器保留）；道具一次性、不跨回合。
export function prepareRoundFighters(prevFighters, fighters, side) {
  for (const f of fighters) {
    const prev = prevFighters ? prevFighters[f.idx] : null;
    const carried = prev && prev.alive;
    f.weapon = carried && prev.weapon ? prev.weapon : defaultPistolFor(side);
    f.utils = [];
    f.region = null;
    f.order = null;
    f.planter = false;
    f.alive = true;
    f.chain = 0;
    f.kills = 0;
    f.deaths = 0;
    f.planted = false;
    f.buys = { weapon: null, utils: [] };
  }
}
