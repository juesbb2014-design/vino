// 反恐大战 · 回合结算 / 终局总战绩（M0-tasks B6 + v0.1.2）
// 回合结算：胜负 banner / 各选手本回合战绩（X杀Y死）+ 全场累计（累计 X杀Y死）/ 金钱流水 / 当回合 MVP
// 终局：总战绩结算画面（比分 + 双方全场累计 K/D + 全场 MVP）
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

function mvpScoreOf(f) {
  return f.kills * 2 + (f.planted ? 1 : 0);
}
function matchMvpScoreOf(f) {
  return f.matchKills * 2 + f.matchPlants;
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

  // 当回合 MVP = 击杀×2 + 下包×1（GDD §5）
  let mvp = null;
  let mvpScore = -1;
  for (const side of ['T', 'CT']) {
    for (const f of round.sides[side].fighters) {
      const s = mvpScoreOf(f);
      if (s > mvpScore) { mvpScore = s; mvp = f; }
    }
  }

  const sideTable = (side) => {
    const fighters = round.sides[side].fighters;
    return `
      <table class="stats-table">
        <thead><tr><th>${side === 'T' ? 'T · 进攻方' : 'CT · 防守方'}</th><th>装备</th><th>本回合</th><th>累计</th></tr></thead>
        <tbody>
          ${fighters.map((f) => `
            <tr class="${f.alive ? '' : 'dead'}">
              <td>${f.name}${f.planter ? ' 🎒' : ''}</td>
              <td style="font-size:11px">${gearName(f)}${f.utils.length ? '+' + f.utils.map((u) => (UTILITIES[u] ? UTILITIES[u].name : u)).join('+') : ''}</td>
              <td class="kd">${f.kills} 杀 ${f.deaths} 死</td>
              <td class="kd" style="color:var(--gold)">${f.matchKills} 杀 ${f.matchDeaths} 死</td>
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
          <div class="mvp-title">★ 本回合 MVP ★</div>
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

// 终局总战绩结算画面（填入 #overlay）
export function renderMatchEnd(match, opts = {}) {
  const { onRematch } = opts;
  const state = match.state;
  const r = state.result;
  const overlay = document.querySelector('#overlay');

  // 全场 MVP = 累计击杀×2 + 累计下包×1（GDD §5 口径跨回合累计）
  let mvp = null;
  let mvpScore = -1;
  for (const pk of ['A', 'B']) {
    for (const f of state.players[pk].fighters) {
      const s = matchMvpScoreOf(f);
      if (s > mvpScore) { mvpScore = s; mvp = f; }
    }
  }

  const sideBlock = (pk, label) => {
    const fighters = state.players[pk].fighters;
    const totalK = fighters.reduce((s, f) => s + f.matchKills, 0);
    const totalD = fighters.reduce((s, f) => s + f.matchDeaths, 0);
    return `
      <div class="fl-side" style="font-size:13px">${label}（全场合计 ${totalK} 杀 ${totalD} 死）</div>
      <table class="stats-table">
        <thead><tr><th>选手</th><th>累计战绩</th><th>下包</th></tr></thead>
        <tbody>
          ${fighters.map((f) => `
            <tr>
              <td>${f.name}</td>
              <td class="kd">${f.matchKills} 杀 ${f.matchDeaths} 死</td>
              <td>${f.matchPlants || '—'}</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  };

  overlay.innerHTML = `
    <div class="overlay-card" style="max-width:460px;max-height:90vh;overflow-y:auto">
      <h2>${r.humanWon ? '🏆 胜利！' : '💀 失败'}</h2>
      <p>最终比分 <b>你 ${r.score.A} : ${r.score.B} 电脑</b>（${r.rounds} 回合）</p>
      <div class="mvp-card" style="margin:10px 0">
        <div class="mvp-title">★ 全场 MVP ★</div>
        <div class="mvp-name">${mvp ? mvp.name : '—'}</div>
        <div style="color:var(--dim);font-size:11px">${mvp ? `${mvp.matchKills} 杀${mvp.matchPlants ? ' · 下包 ' + mvp.matchPlants : ''} · 评分 ${mvpScore}` : ''}（累计击杀×2+下包×1）</div>
      </div>
      ${sideBlock('A', '我方（你）')}
      <div style="height:8px"></div>
      ${sideBlock('B', '电脑')}
      <button class="btn btn-primary btn-lg" id="btn-rematch">再来一局</button>
    </div>`;
  overlay.classList.remove('hidden');
  overlay.querySelector('#btn-rematch').addEventListener('click', () => {
    overlay.classList.add('hidden');
    overlay.innerHTML = '';
    if (onRematch) onRematch();
  });
}
