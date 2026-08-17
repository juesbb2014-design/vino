// 反恐大战 · 经济引擎（GDD §7）
// 金钱模型：每名选手独立钱包（GDD §7.1「收入矩阵（每人每回合）」；
// M0-scope §6.4「手枪局全 ECO → R2 应满配」= 每人 $800+$3250+击杀 ≥ $4050 → 全员满配）。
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

// 每名选手的回合收入（GDD §7.1）
// result: { attackerSide, winnerSide, winType, plantHappened, kills: {T,CT} }
//  - 进攻方胜一律 $3500（§4.3 分支1：守方全灭且包被攻方持有 → 爆炸胜利）；下包另 +$300/人
//  - 防守方胜 $3250；进攻方若已下包仍有 $300 补偿（拆包情形）
//  - 击杀奖励：本人击杀 × $300
//  - 败者：按本回合开赛前连败数取败者奖金
export function fighterIncome(fighter, result, lossStreakBefore) {
  const attacker = result.attackerSide;
  const defender = attacker === 'T' ? 'CT' : 'T';
  const attackerWon = result.winnerSide === attacker;
  const flow = [];
  let amount = 0;

  if (fighter.side === (attackerWon ? attacker : defender)) {
    const base = attackerWon ? EXPLOSION_INCOME : WIN_INCOME;
    amount += base;
    flow.push({ label: attackerWon ? '爆炸胜利/全灭' : '胜利奖励', amount: base });
  } else {
    const lb = lossBonus(lossStreakBefore);
    amount += lb;
    flow.push({ label: `败者奖金(L${lossStreakBefore + 1})`, amount: lb });
  }

  if (fighter.kills > 0) {
    amount += fighter.kills * KILL_REWARD;
    flow.push({ label: `击杀 ×${fighter.kills}`, amount: fighter.kills * KILL_REWARD });
  }
  if (fighter.side === attacker && result.plantHappened) {
    amount += PLANT_REWARD;
    flow.push({ label: result.winnerSide === attacker ? '下包奖励' : '下包补偿', amount: PLANT_REWARD });
  }

  return { amount, flow };
}

// 应用收入：每名选手 +收入（$16000 封顶）；连败计数（胜方清零 / 败方 +1）
// sides: { T: { lossStreak, fighters }, CT: { lossStreak, fighters } }（fighter.money 为钱包）
export function applyRoundIncome(sides, result) {
  const winner = result.winnerSide;
  const loser = winner === 'T' ? 'CT' : 'T';
  const flow = { T: [], CT: [] };
  for (const side of ['T', 'CT']) {
    const streakBefore = side === loser ? sides[side].lossStreak : 0;
    for (const f of sides[side].fighters) {
      const inc = fighterIncome(f, result, streakBefore);
      f.money = Math.min(f.money + inc.amount, MONEY_CAP);
      flow[side].push({ idx: f.idx, cardId: f.cardId, ...inc });
    }
  }
  sides[winner].lossStreak = 0;
  sides[loser].lossStreak += 1;
  return { flow };
}

// 经济重置（半场 $800 / 加时循环 $10000）：全员钱包与连败计数一并清零
export function resetEconomy(sides, amount) {
  for (const side of ['T', 'CT']) {
    for (const f of sides[side].fighters) f.money = amount;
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

// 阵营钱包总和（HUD「我方余额 / 敌方余额」显示用）
export function sideMoney(sideObj) {
  return sideObj.fighters.reduce((s, f) => s + f.money, 0);
}
