// 反恐大战 · 对枪演出（M0-tasks B5）
// 逐场显示预估胜率 → 结果动画；右侧 kill feed 滚动；「跳过」直达结算；批量模式 0.8–1.2s/场。
// kill feed 与击杀归属直接来自引擎 duel 事件（不另算数据）。

import { WEAPONS, UTILITIES } from '../config/weapons.js';

function weaponName(id) {
  return WEAPONS[id] ? WEAPONS[id].name : '默认手枪';
}

function duelCardHTML(d, extraClass = '') {
  const utils = (d.utils || []).map((u) => (UTILITIES[u] ? UTILITIES[u].name : u));
  return `
    <div class="card ${d.side === 'T' ? 't-side' : 'ct-side'} ${extraClass}">
      <div class="c-name">${d.cardId}</div>
      <div class="c-rating">${(d.rating || 0).toFixed(2)}<small> Rating</small></div>
      <div class="c-gear">${weaponName(d.weapon)}${utils.length ? '·' + utils.join('·') : ''}</div>
      ${d.chain ? `<div class="c-gear" style="color:var(--red)">疲劳 ×${Math.pow(0.92, Math.min(d.chain, 3)).toFixed(3)}</div>` : ''}
    </div>`;
}

function feedItemHTML(ev) {
  const winName = ev.winnerSide === ev.detail.a.side ? ev.detail.a.cardId : ev.detail.b.cardId;
  const loseName = ev.winnerSide === ev.detail.a.side ? ev.detail.b.cardId : ev.detail.a.cardId;
  const winWeapon = weaponName(ev.winnerSide === ev.detail.a.side ? ev.detail.a.weapon : ev.detail.b.weapon);
  const region = ev.stage === 'FINALE' ? '最终对决' : `${ev.region} 区`;
  return `<div class="feed-item"><span class="who ${ev.winnerSide === 'T' ? 't' : 'ct'}">${winName}</span> [${winWeapon}] ☠ ${loseName}<br><span style="color:var(--dim)">${region}</span></div>`;
}

export function renderDuelAnims(match, opts = {}) {
  const { onDone } = opts;
  const result = match.state.round.result;
  const duels = result.events.filter((e) => e.type === 'DUEL');
  const bombEvents = result.events.filter((e) => e.type === 'BOMB');
  const stage = document.querySelector('#stage');
  const actions = document.querySelector('#actions');
  const feed = document.querySelector('#feed');
  feed.innerHTML = '';

  let timers = [];
  let finished = false;
  const later = (fn, ms) => {
    const t = setTimeout(fn, ms);
    timers.push(t);
    return t;
  };
  const clearAll = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };

  actions.innerHTML = '<button class="btn" id="btn-skip">跳过 ⏭</button>';
  document.querySelector('#btn-skip').addEventListener('click', () => {
    if (finished) return;
    finished = true;
    clearAll();
    // 剩余对枪一次性计入 kill feed
    for (const ev of duels.slice(currentIdx)) feed.insertAdjacentHTML('beforeend', feedItemHTML(ev));
    for (const ev of bombEvents) feed.insertAdjacentHTML('beforeend', bombFeedHTML(ev));
    onDone();
  });

  function bombFeedHTML(ev) {
    if (ev.event === 'PLANT') return `<div class="feed-item bomb">💣 下包成功 · ${ev.by}</div>`;
    if (ev.event === 'LOST') return `<div class="feed-item bomb">💣 雷包丢失！</div>`;
    return '';
  }

  let currentIdx = 0;

  function showDuel(ev) {
    const a = ev.detail.a;
    const b = ev.detail.b;
    const aWon = ev.winnerSide === a.side;
    const winner = aWon ? a : b;
    const pct = Math.round((aWon ? ev.p : 1 - ev.p) * 100);
    const regionLabel = ev.stage === 'FINALE' ? '包区 · 最终对决' : `${ev.region} 区连锁`;

    stage.innerHTML = `
      <div class="duel-stage">
        <div class="duel-region">${regionLabel}</div>
        <div class="duel-vs">
          <div class="card-wrap">${duelCardHTML(a)}</div>
          <div class="duel-pct">${pct}%<small>${winner.cardId} 胜率</small></div>
          <div class="card-wrap">${duelCardHTML(b)}</div>
        </div>
        <div class="duel-result" id="duel-result">对枪中…</div>
      </div>`;

    const dur = 800 + Math.random() * 400; // 批量模式 0.8–1.2s/场
    later(() => {
      stage.querySelectorAll('.duel-vs .card').forEach((el) => {
        const isWin = el.textContent.includes(winner.cardId);
        if (isWin) el.classList.add('vs-pulse');
        else el.classList.add('dead');
      });
      const resEl = stage.querySelector('#duel-result');
      resEl.textContent = `☠ ${winner.cardId} 击杀 ${aWon ? b.cardId : a.cardId}`;
      resEl.classList.add('win');
      feed.insertAdjacentHTML('beforeend', feedItemHTML(ev));
      currentIdx++;
      const next = duels[currentIdx];
      if (next) showDuel(next);
      else finish();
    }, dur);
  }

  function finish() {
    if (finished) return;
    finished = true;
    for (const ev of bombEvents) feed.insertAdjacentHTML('beforeend', bombFeedHTML(ev));
    onDone();
  }

  if (duels.length) showDuel(duels[0]);
  else finish();
}
