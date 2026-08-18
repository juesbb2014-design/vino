// A1 验收：配置值与 GDD §8、§9.1、§13 逐项核对表
// 运行：node config/validate.js
import { WEAPONS, UTILITIES, vsDefaultPistolPct } from './weapons.js';
import { MAPS } from './maps.js';
import { DEFAULT_CARDS } from './cards.js';
import * as C from './constants.js';

let failures = 0;
function check(name, actual, expected, note = '') {
  const ok = actual === expected;
  if (!ok) failures++;
  console.log(`${ok ? '✓' : '✗'} ${name}: ${JSON.stringify(actual)} ${ok ? '' : '（期望 ' + JSON.stringify(expected) + '）'} ${note}`);
}
function close(name, actual, expected, tol = 0.005) {
  const ok = Math.abs(actual - expected) <= tol;
  if (!ok) failures++;
  console.log(`${ok ? '✓' : '✗'} ${name}: ${actual.toFixed(4)}（期望 ${expected}±${tol}）`);
}

console.log('== 常量（GDD §13）==');
check('Rating→赔率系数', C.RATING_COEF, 1.303);
check('胜率 clamp 下限', C.CLAMP_MIN, 0.10);
check('胜率 clamp 上限', C.CLAMP_MAX, 0.90);
check('修正乘区上限', C.MOD_CAP, 2.0);
check('疲劳系数', C.FATIGUE_BASE, 0.92);
check('疲劳层数上限', C.FATIGUE_MAX_LAYERS, 3);
check('半场回合数', C.ROUNDS_PER_HALF, 6);
check('总分线', C.WIN_SCORE, 7);
check('加时循环', C.OT_ROUNDS_PER_HALF, 2);
check('加时线', C.OT_WIN_SCORE, 3);
check('胜者收入', C.WIN_INCOME, 3250);
check('爆炸胜利收入', C.EXPLOSION_INCOME, 3500);
check('击杀奖励', C.KILL_REWARD, 300);
check('下包奖励', C.PLANT_REWARD, 300);
check('败者奖金基数', C.LOSS_BONUS_BASE, 1400);
check('连败递增', C.LOSS_BONUS_STEP, 500);
check('败者奖金封顶', C.LOSS_BONUS_CAP, 3400);
check('金钱上限', C.MONEY_CAP, 16000);
check('半场重置', C.HALF_RESET_MONEY, 800);
check('加时经济', C.OT_RESET_MONEY, 10000);
check('暗阶段时限（产品决策：不限时）', C.SETUP_TIME_LIMIT_MS, Infinity);

console.log('== 武器（GDD §8.1）==');
const wpn = [
  ['glock', 0, 1.00, 'T'], ['usp', 0, 1.00, 'CT'], ['p250', 300, 1.25, 'both'],
  ['duals', 400, 1.30, 'both'], ['deagle', 700, 1.63, 'both'], ['mp7', 1500, 2.13, 'both'],
  ['scout', 1700, 2.57, 'both'], ['ak47', 2700, 5.67, 'T'], ['m4a1', 2900, 5.67, 'CT'],
  ['awp', 4750, 8.00, 'both'],
];
for (const [id, price, odds, side] of wpn) {
  check(`${id} 价格`, WEAPONS[id].price, price);
  check(`${id} 赔率`, WEAPONS[id].odds, odds);
  check(`${id} 阵营`, WEAPONS[id].side, side);
}
console.log('== 武器交叉胜率（GDD §8.1 交叉参考）==');
close('步枪 vs 默认手枪 85.0%', vsDefaultPistolPct('ak47') / 100, 0.850);
close('AWP vs 步枪 58.5%', WEAPONS.awp.odds / (WEAPONS.awp.odds + WEAPONS.ak47.odds), 0.585);
close('步枪 vs 沙鹰 78%', WEAPONS.ak47.odds / (WEAPONS.ak47.odds + WEAPONS.deagle.odds), 0.78);
close('步枪 vs MP7 73%', WEAPONS.ak47.odds / (WEAPONS.ak47.odds + WEAPONS.mp7.odds), 0.73);
close('鸟狙 vs 步枪 31%', WEAPONS.scout.odds / (WEAPONS.scout.odds + WEAPONS.ak47.odds), 0.31);

console.log('== 道具（GDD §8.2）==');
check('闪光 $200 +6%', `${UTILITIES.flash.price}/${UTILITIES.flash.bonus}`, '200/0.06');
check('手雷 $300 +4%', `${UTILITIES.he.price}/${UTILITIES.he.bonus}`, '300/0.04');
check('烟雾 $300 +5%', `${UTILITIES.smoke.price}/${UTILITIES.smoke.bonus}`, '300/0.05');
check('燃烧 $500 +6%', `${UTILITIES.molotov.price}/${UTILITIES.molotov.bonus}`, '500/0.06');

console.log('== 地图（M0：Mirage 0 / Inferno CT+4% / Anubis T+5%）==');
check('Mirage T', MAPS.mirage.bonus.T, 0);
check('Mirage CT', MAPS.mirage.bonus.CT, 0);
check('Inferno T', MAPS.inferno.bonus.T, 0);
check('Inferno CT', MAPS.inferno.bonus.CT, 0.04);
check('Anubis T', MAPS.anubis.bonus.T, 0.05);
check('Anubis CT', MAPS.anubis.bonus.CT, 0);

console.log('== 默认卡（GDD §9.1）==');
const cards = [
  ['trainee_rifler', '青训·步枪手', 0.98], ['trainee_entry', '青训·突破手', 0.97],
  ['trainee_awper', '青训·狙击手', 0.95], ['trainee_lurker', '青训·自由人', 0.94],
  ['trainee_igl', '青训·指挥', 1.02],
];
if (DEFAULT_CARDS.length !== 5) { failures++; console.log('✗ 默认卡数量', DEFAULT_CARDS.length); }
for (const [id, name, rating] of cards) {
  const c = DEFAULT_CARDS.find((x) => x.id === id);
  if (!c) { failures++; console.log(`✗ 缺少卡 ${id}`); continue; }
  check(`${name} 名`, c.name, name);
  check(`${name} Rating`, c.rating, rating);
}

console.log(failures === 0 ? '\n全部一致 ✓（A1 验收通过）' : `\n${failures} 项不一致 ✗`);
process.exitCode = failures === 0 ? 0 : 1;
