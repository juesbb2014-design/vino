// 反恐大战 · 回合结算与 MVP（M0-tasks B6）
// 胜负 banner / kill feed 汇总 / 各选手战绩（X杀Y死）/ 金钱流水 / MVP=击杀×2+下包×1
// 直接读引擎状态渲染；金钱流水为「预计收入」（引擎在下一回合 ROUND_START 应用）。

import { WEAPONS, UTILITIES } from '../config/weapons.js';
import { fighterIncome } from '../engine/economy.js';

const WIN_TYPE_TEXT = {
  ELIM_DEFENDERS: '防守方全灭 · 爆炸胜利',
  BOMB_LOST: '雷包丢失',
  EXPLOSION: '下包引爆',
  DEFUSE: '拆包成功',
};

function gearName(f) {
  return WEAPONS[f.weapon] ? WEAPONS[f.weapon].name : '默认手枪';
}

export function renderSettle(match, opts = {}) {
  const { onContinue } = opts;
  const state = match.state;
  const round = state.round;
  const res = round.result;
  const hf = match.factionOf('A');
  const humanWon = res.winnerSide === hf;
  const stage = document.querySelector('#stage');
  const actions = document.querySelector('#actions');

  // MVP = 击杀×2 + 下包×1（GDD §5）
  let mvp = null;
  let mvpScore = -1;
  for (const side of ['T', 'CT']) {
    for (const f of round.sides[side].fighters) {
      const s = f.kills * 2 + (f.planted ? 1 : 0);
      if (s > mvpScore) { mvpScore = s; mvp = f; }
    }
  }

  const sideTable = (side) => {
    const fighters = round.sides[side].fighters;
    return `
      <table class="stats-table">
        <thead><tr><th>${side === 'T' ? 'T · 进攻方' : 'CT · 防守方'}</th><th>装备</th><th>战绩</th></tr></thead>
        <tbody>
          ${fighters.map((f) => `
            <tr class="${f.alive ? '' : 'dead'}">
              <td>${f.name}${f.planter ? ' 🎒' : ''}</td>
              <td style="font-size:11px">${gearName(f)}${f.utils.length ? '+' + f.utils.map((u) => (UTILITIES[u] ? UTILITIES[u].name : u)).join('+') : ''}</td>
              <td class="kd">${f.kills} 杀 ${f.deaths} 死</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  };

  // 金钱流水（预计收入，引擎在下一回合开始应用）
  const flowHTML = (side) => {
    const fighters = round.sides[side].fighters;
    const lost = res.winnerSide !== side;
    const streak = state.sides[side].lossStreak;
    return `
      <div class="fl-side">${side === 'T' ? 'T' : 'CT'} 侧预计收入</div>
      ${fighters.map((f) => {
        const inc = fighterIncome(f, res, lost ? streak : 0);
        return `<div class="fl-item"><span>${f.name}（$${f.money}）</span><span class="fl-amt">+$${inc.amount}</span></div>`;
      }).join('')}`;
  };

  const lastOfHalf = round.roundInHalf === 6 && round.half !== 'OT';
  const lastOfOTLoop = round.half === 'OT' && round.roundInHalf === 4;

  stage.innerHTML = `
    <div class="settle-wrap">
      <div class="settle-banner ${humanWon ? 'win' : 'lose'}">
        ${humanWon ? '回合胜利' : '回合失败'}
        <span class="win-type">${WIN_TYPE_TEXT[res.winType]} · ${res.winnerSide === 'T' ? 'T' : 'CT'} 胜</span>
      </div>
      ${mvp ? `
        <div class="mvp-card">
          <div class="mvp-title">★ MVP ★</div>
          <div class="mvp-name">${mvp.name}</div>
          <div style="color:var(--dim);font-size:11px">${mvp.kills} 杀${mvp.planted ? ' · 下包' : ''} · 评分 ${mvpScore}（击杀×2+下包×1）</div>
        </div>` : ''}
      ${sideTable('T')}
      ${sideTable('CT')}
      <div class="flow-list">
        ${flowHTML('T')}
        ${flowHTML('CT')}
        ${lastOfHalf ? '<div style="margin-top:6px;color:var(--gold)">半场结束：双方经济将重置为 $800</div>' : ''}
        ${lastOfOTLoop ? '<div style="margin-top:6px;color:var(--gold)">加时循环结束：双方经济将重置为 $10000</div>' : ''}
      </div>
    </div>`;

  actions.innerHTML = '<button class="btn btn-primary btn-lg" id="btn-next">下一回合 →</button>';
  document.querySelector('#btn-next').addEventListener('click', () => {
    if (onContinue) onContinue();
  });
}
