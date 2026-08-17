// 反恐大战 · 对局 HUD（M0-tasks B2）
// 比分 / 回合数 / 阶段指示 / 双方金钱（敌方可见）/ 倒计时 / A-B 分布历史板入口
// 直接读引擎状态渲染（UI 不另存数据）。

import { MAPS } from '../config/maps.js';
import { sideMoney } from '../engine/economy.js';

const PHASE_LABEL = {
  SIDE_CHOICE: '选边中',
  SETUP: '暗阶段 · 购买+布阵',
  RESOLVED: '对枪结算',
  MATCH_END: '终局',
};

export function renderHUD(state, opts = {}) {
  const hud = document.querySelector('#hud');
  if (!hud) return;
  const hf = opts.humanFaction || (state.factions ? state.factions.A : 'T');
  const ef = hf === 'T' ? 'CT' : 'T';
  const halfLabel = state.half === 'FIRST' ? '上半场' : state.half === 'SECOND' ? '下半场' : `加时·循环${state.otLoop}`;
  const maxRounds = state.half === 'OT' ? 4 : 6;
  const timerLeft = opts.timerLeft;
  const timerText = state.phase === 'SETUP' && timerLeft != null
    ? `<div class="hud-timer ${timerLeft < 5000 ? 'warn' : ''}">${Math.ceil(timerLeft / 1000)}s</div>`
    : '';
  const map = MAPS[state.mapId];

  hud.innerHTML = `
    <div class="hud-score">
      <span class="sct">CT ${state.score.CT}</span>
      <span class="sep">:</span>
      <span class="st">${state.score.T} T</span>
    </div>
    <div class="hud-mid">
      <b>${halfLabel}</b> R${state.roundInHalf || 1}/${maxRounds} · ${map.name}<br>
      <span>${PHASE_LABEL[state.phase] || ''}</span>
    </div>
    <div class="hud-money">
      <span class="mine">我方 $${sideMoney(state.sides[hf])}</span>
      <span class="theirs">敌方 $${sideMoney(state.sides[ef])}</span>
    </div>
    ${timerText}
    <button class="btn btn-sm btn-ghost" id="btn-history" title="A/B 分布历史板">📋</button>
  `;

  const btn = hud.querySelector('#btn-history');
  if (btn) {
    btn.addEventListener('click', () => {
      if (opts.openHistory) opts.openHistory(state.history);
    });
  }
}

// 历史板（A/B 分布历史双方可见；当前回合不在其中——history 只含已结束回合）
export function renderHistoryPanel(history) {
  const overlay = document.querySelector('#overlay');
  if (!overlay) return;
  const rows = history.map((h) => `
    <tr>
      <td>R${h.roundNo}</td>
      <td class="st">${h.T.A}-${h.T.B}</td>
      <td class="sct">${h.CT.A}-${h.CT.B}</td>
    </tr>`).join('');
  overlay.innerHTML = `
    <div class="overlay-card">
      <h2>A/B 分布历史板</h2>
      <p>双方过去回合的兵力分布（T = 进攻方，CT = 防守方）</p>
      <table class="hist-table">
        <thead><tr><th>回合</th><th>T（A-B）</th><th>CT（A-B）</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="3" style="color:var(--dim)">暂无历史回合</td></tr>'}</tbody>
      </table>
      <button class="btn btn-primary" id="btn-close-hist">关闭</button>
    </div>`;
  overlay.classList.remove('hidden');
  overlay.querySelector('#btn-close-hist').addEventListener('click', () => {
    overlay.classList.add('hidden');
    overlay.innerHTML = '';
  });
}
