// 反恐大战 · 对枪演出（M0-tasks B5 · v0.1.4 对决面板版）
// 双方 5 名选手同屏常驻展示（上 T / 下 CT，按区内出战顺序排列）；
// 互相对决的两张卡做金光闪烁动画，被击败的选手卡片置灰并保持到回合结束；
// 击杀数实时累计在卡片角标；中间 banner 显示区名 / 对阵 / 预估胜率 / 结果；
// 右侧 kill feed 滚动；「跳过」直达结算；批量模式 0.8–1.2s/场。
// 全部信息来自引擎 duel 事件（UI 不另算数据）。

import { WEAPONS } from '../config/weapons.js';

function gearShort(weaponId) {
  return WEAPONS[weaponId] ? WEAPONS[weaponId].name : '默认手枪';
}

function feedItemHTML(ev) {
  const a = ev.detail.a;
  const b = ev.detail.b;
  const aWon = ev.winnerSide === a.side;
  const win = aWon ? a : b;
  const lose = aWon ? b : a;
  const region = ev.stage === 'FINALE' ? '最终对决' : `${ev.region} 区`;
  return `<div class="feed-item"><span class="who ${ev.winnerSide === 'T' ? 't' : 'ct'}">${win.cardId}</span> [${gearShort(win.weapon)}] ☠ ${lose.cardId}<br><span style="color:var(--dim)">${region}</span></div>`;
}

function bombFeedHTML(ev) {
  if (ev.event === 'PLANT') return `<div class="feed-item bomb">💣 下包成功 · ${ev.by}</div>`;
  if (ev.event === 'LOST') return `<div class="feed-item bomb">💣 雷包丢失！</div>`;
  return '';
}

export function renderDuelAnims(match, opts = {}) {
  const { onDone } = opts;
  const round = match.state.round;
  const result = round.result;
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

  const kills = {}; // `${side}:${idx}` → 累计击杀数

  function miniCardHTML(f) {
    const utils = (f.utils || []).length ? `+${f.utils.length}道具` : '';
    return `
      <div class="mini-card ${f.side === 'T' ? 't-side' : 'ct-side'}" data-side="${f.side}" data-idx="${f.idx}">
        <div class="mc-region">${f.region}区</div>
        <div class="mc-name">${f.name}${f.planter ? '🎒' : ''}</div>
        <div class="mc-gear">${gearShort(f.weapon)}${utils}</div>
        <div class="mc-kills" data-kills="0">0</div>
      </div>`;
  }

  // 常驻面板：双方 5 人同屏（区内出战顺序：A 区在前）
  function buildBoard() {
    const rowOf = (side) => {
      const fighters = round.sides[side].fighters;
      const ordered = [...fighters].sort((a, b) => {
        const ra = a.region === 'A' ? 0 : 1;
        const rb = b.region === 'A' ? 0 : 1;
        return ra - rb || a.order - b.order;
      });
      const label = side === 'T' ? 'T · 进攻方' : 'CT · 防守方';
      return `
        <div class="duel-row-label ${side === 'T' ? 'st' : 'sct'}">${label}</div>
        <div class="duel-row" data-row="${side}">${ordered.map(miniCardHTML).join('')}</div>`;
    };
    stage.innerHTML = `
      <div class="duel-stage">
        <div class="duel-banner" id="duel-banner">对枪开始…</div>
        ${rowOf('T')}
        ${rowOf('CT')}
      </div>`;
  }

  function elOf(side, idx) {
    return stage.querySelector(`.mini-card[data-side="${side}"][data-idx="${idx}"]`);
  }

  // 应用一场对决的终态：击杀累计、阵亡置灰（跳过时批量调用）
  function applyResult(ev, { quiet = false } = {}) {
    const a = ev.detail.a;
    const b = ev.detail.b;
    const aWon = ev.winnerSide === a.side;
    const winner = aWon ? a : b;
    const loser = aWon ? b : a;
    const key = `${winner.side}:${winner.idx}`;
    kills[key] = (kills[key] || 0) + 1;
    const elW = elOf(winner.side, winner.idx);
    const elL = elOf(loser.side, loser.idx);
    if (elW) {
      elW.querySelector('.mc-kills').textContent = kills[key];
      if (!quiet) elW.classList.add('winner-flash');
    }
    if (elL) elL.classList.add('dead');
  }

  let currentIdx = 0;

  function showDuel(ev) {
    const a = ev.detail.a;
    const b = ev.detail.b;
    const aWon = ev.winnerSide === a.side;
    const winner = aWon ? a : b;
    const loser = aWon ? b : a;
    const pct = Math.round((aWon ? ev.p : 1 - ev.p) * 100);
    const regionLabel = ev.stage === 'FINALE' ? '包区 · 最终对决' : `${ev.region} 区`;
    const banner = document.querySelector('#duel-banner');
    banner.innerHTML = `<span class="db-region">${regionLabel}</span>${a.cardId} ⚔ ${b.cardId} · 预估 <b style="color:var(--gold)">${winner.cardId} ${pct}%</b>`;

    const elA = elOf(a.side, a.idx);
    const elB = elOf(b.side, b.idx);
    if (elA) elA.classList.add('dueling');
    if (elB) elB.classList.add('dueling');

    const dur = 800 + Math.random() * 400; // 批量模式 0.8–1.2s/场
    later(() => {
      if (elA) elA.classList.remove('dueling');
      if (elB) elB.classList.remove('dueling');
      applyResult(ev);
      banner.innerHTML = `<span class="db-region">${regionLabel}</span><b>☠ ${winner.cardId} 击杀 ${loser.cardId}</b>`;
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

  actions.innerHTML = '<button class="btn" id="btn-skip">跳过 ⏭</button>';
  document.querySelector('#btn-skip').addEventListener('click', () => {
    if (finished) return;
    finished = true;
    clearAll();
    // 剩余对枪批量结算：击杀累计 + 阵亡置灰 + kill feed
    for (const ev of duels.slice(currentIdx)) {
      applyResult(ev, { quiet: true });
      feed.insertAdjacentHTML('beforeend', feedItemHTML(ev));
    }
    for (const ev of bombEvents) feed.insertAdjacentHTML('beforeend', bombFeedHTML(ev));
    onDone();
  });

  buildBoard();
  if (duels.length) showDuel(duels[0]);
  else finish();
}
