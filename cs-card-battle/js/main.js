// 反恐大战 · M0 前端入口（M0-tasks B1 骨架）
// 状态总线：UI 只读引擎状态（match.state），全部状态变更走引擎方法。
// 阶段驱动：SIDE_CHOICE → SETUP(不限时，双方确认即开打) → RESOLVED(揭晓→对枪→结算) → 下一回合 / 半场 / 加时 / 终局
// 本文件为 B1 骨架：菜单/随机图/抛硬币/选边 + 演示桩（B2-B7 逐项替换为正式 UI 模块）

import { createMatch } from './engine/match.js';
import { createAI } from './ai.js';
import { MAPS, MAP_IDS } from './config/maps.js';
import { createRng } from './engine/rng.js';
import { sideMoney } from './engine/economy.js';
import { renderHUD, renderHistoryPanel } from './ui/hud.js';
import { renderSetup } from './ui/setup.js';
import { renderReveal } from './ui/reveal.js';
import { renderDuelAnims } from './ui/duelanims.js';
import { renderSettle } from './ui/settle.js';
import { createGuide } from './ui/guide.js';

const $ = (sel) => document.querySelector(sel);
const screenMenu = $('#screen-menu');
const screenGame = $('#screen-game');
const stageEl = $('#stage');
const feedEl = $('#feed');
const overlayEl = $('#overlay');

let match = null;
let ai = null;
let guideDone = false;
let guide = null; // B7 引导模块实例

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), 2200);
}

function newSeed() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return a[0];
  }
  return (Math.random() * 0xffffffff) >>> 0;
}

function showOverlay(html) {
  overlayEl.innerHTML = html;
  overlayEl.classList.remove('hidden');
}
function hideOverlay() {
  overlayEl.classList.add('hidden');
  overlayEl.innerHTML = '';
}

function humanFaction() { return match.factionOf('A'); }

// ══ 演示桩（B3-B7 替换）════════════════════════════════════
function renderHUDNow() {
  renderHUD(match.state, {
    humanFaction: humanFaction(),
    openHistory: renderHistoryPanel,
  });
}

function setupStub() {
  renderSetup(match, {
    onConfirm: humanConfirm,
    onChange: renderHUDNow,
    hooks: {
      onBuy: () => guide && guide.onBuy(),
      onDrag: () => guide && guide.onDrag(),
      onConfirm: () => guide && guide.onConfirm(),
    },
  });
}

function revealStub() {
  renderReveal(match);
}

function gunfightStub() {
  renderDuelAnims(match, { onDone: onGunfightDone });
}

function settleStub() {
  renderSettle(match, { onContinue: onSettleContinue });
}

// ══ 回合循环 ══════════════════════════════════════════════
function startNewGame() {
  const seed = newSeed();
  const rng = createRng(seed);
  const mapId = rng.pick(MAP_IDS);
  ai = createAI('easy');
  match = createMatch({ seed, mapId, human: true, ai });
  match.start();
  screenMenu.classList.add('hidden');
  screenGame.classList.remove('hidden');
  feedEl.innerHTML = '';

  const map = MAPS[mapId];
  if (match.state.phase === 'SIDE_CHOICE') {
    showOverlay(`
      <div class="overlay-card">
        <h2>本局地图</h2>
        <div class="big-map ${map.bonus.T > 0 ? 't-map' : map.bonus.CT > 0 ? 'ct-map' : 'even-map'}">${map.name}</div>
        <p>抛硬币：<b>你赢了</b>，选择上半场阵营</p>
        <div class="choice-row">
          <button class="btn btn-t" data-choice="T">进攻方 T</button>
          <button class="btn btn-ct" data-choice="CT">防守方 CT</button>
        </div>
      </div>`);
    overlayEl.querySelectorAll('[data-choice]').forEach((b) => {
      b.addEventListener('click', () => {
        match.completeSideChoice(b.dataset.choice);
        hideOverlay();
        beginRound();
      });
    });
  } else {
    showOverlay(`
      <div class="overlay-card">
        <h2>本局地图</h2>
        <div class="big-map ${map.bonus.T > 0 ? 't-map' : map.bonus.CT > 0 ? 'ct-map' : 'even-map'}">${map.name}</div>
        <p>抛硬币：<b>电脑赢了</b>，电脑选择 <b>${match.state.factions.A === 'T' ? 'CT 防守方' : 'T 进攻方'}</b>（你为 ${match.state.factions.A === 'T' ? 'T 进攻方' : 'CT 防守方'}）</p>
        <button class="btn btn-primary">开始回合</button>
      </div>`);
    overlayEl.querySelector('.btn').addEventListener('click', () => {
      hideOverlay();
      beginRound();
    });
  }
  renderHUDNow();
}

// 进入当前回合的暗阶段 UI：AI 秒提交 + 渲染玩家布阵界面 + 首局引导
// （回合由 match.startRound 开始后调用；continueFlow 内部已自动开始下一回合，勿重复 startRound）
function enterSetupPhase() {
  match.submitAISetup('B');
  if (match.state.phase === 'SETUP') {
    setupStub();
    maybeStartGuide();
  } else {
    onRoundResolved(); // 防御性兜底
  }
}

function beginRound() {
  if (match.state.phase === 'MATCH_END') return;
  if (match.state.phase !== 'SETUP') match.startRound(); // 仅当回合尚未开始（如选边后）
  renderHUDNow();
  enterSetupPhase();
}

// 首局首回合 3 步引导（本会话内存记忆；刷新后重来）
function maybeStartGuide() {
  if (guideDone || match.state.roundNo !== 1) return;
  guide = createGuide({
    onDone: () => {
      guideDone = true;
      guide = null;
    },
  });
}

// 玩家确认布阵（setup 模块回调）；准备阶段不限时，玩家确认后双方都齐即开打
function humanConfirm() {
  try {
    match.submitSetup('A');
  } catch (err) {
    toast(err.message);
    setupStub(); // 恢复交互状态
    return;
  }
  onRoundResolved();
}

function onRoundResolved() {
  if (guide) { guide.dismiss(); guide = null; guideDone = true; }
  renderHUDNow();
  revealStub();
  setTimeout(() => gunfightStub(), 1500); // REVEAL 1.5s
}

function onGunfightDone() {
  settleStub();
}

function onSettleContinue() {
  const before = match.state.half;
  match.continueFlow();
  renderHUDNow();

  if (match.state.phase === 'MATCH_END') {
    const r = match.state.result;
    const map = MAPS[match.state.mapId];
    showOverlay(`
      <div class="overlay-card">
        <h2>${r.humanWon ? '🏆 胜利！' : '💀 失败'}</h2>
        <p>最终比分 <b>你 ${r.score.A} : ${r.score.B} 电脑</b>（${r.rounds} 回合 · ${map.name}）</p>
        <button class="btn btn-primary btn-lg" id="btn-rematch">再来一局</button>
      </div>`);
    $('#btn-rematch').addEventListener('click', () => {
      hideOverlay();
      screenGame.classList.add('hidden');
      screenMenu.classList.remove('hidden');
      match = null;
    });
    return;
  }
  if (match.state.phase === 'SIDE_CHOICE') {
    showOverlay(`
      <div class="overlay-card">
        <h2>进入加时</h2>
        <p>经济重置 <b>$10000</b> · 每循环 2+2 回合 · 先 3 分胜</p>
        <p>本轮选边权归你，选择阵营：</p>
        <div class="choice-row">
          <button class="btn btn-t" data-choice="T">进攻方 T</button>
          <button class="btn btn-ct" data-choice="CT">防守方 CT</button>
        </div>
      </div>`);
    overlayEl.querySelectorAll('[data-choice]').forEach((b) => {
      b.addEventListener('click', () => {
        match.completeSideChoice(b.dataset.choice);
        hideOverlay();
        beginRound();
      });
    });
    return;
  }
  if (match.state.half !== before) {
    const map = MAPS[match.state.mapId];
    showOverlay(`
      <div class="overlay-card">
        <h2>${match.state.half === 'SECOND' ? '半场换边' : '进入加时'}</h2>
        <p>${match.state.half === 'SECOND' ? '经济重置 <b>$800</b>（下半场手枪局）' : '经济重置 <b>$10000</b> · 先 3 分胜'}</p>
        <p>你现在是 <b>${humanFaction() === 'T' ? 'T · 进攻方' : 'CT · 防守方'}</b>（地图：${map.name}）</p>
        <button class="btn btn-primary">继续</button>
      </div>`);
    overlayEl.querySelector('.btn').addEventListener('click', () => {
      hideOverlay();
      beginRound();
    });
    return;
  }
  beginRound();
}

// ── 启动 ────────────────────────────────────────────────
$('#btn-start').addEventListener('click', startNewGame);
window.__VERSION = 'v0.1-不限时';
console.log(`%c反恐大战 M0 ${window.__VERSION}`, 'color:#ffc94d;font-weight:bold', '— 准备阶段不限时，无倒计时');

// 浏览器 Console 测试入口（C2）
window.runL0 = async () => {
  const m = await import('../tests/l0.js');
  const results = m.runL0();
  return { passed: results.filter((r) => r.pass).length, total: results.length, results };
};
window.__state = () => match && match.state;
