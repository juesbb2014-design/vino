// 反恐大战 · 揭晓（M0-tasks B4）
// 1.5s 动画：双方布局卡背翻开、装备图标展示。
// 直接读引擎状态（round.sides[].fighters）渲染，UI 不另存数据。

import { WEAPONS, UTILITIES } from '../config/weapons.js';

function faceHTML(f) {
  const weapon = WEAPONS[f.weapon] ? WEAPONS[f.weapon].name : '默认手枪';
  const utils = (f.utils || []).map((u) => (UTILITIES[u] ? UTILITIES[u].name : u));
  return `
    <div class="card ${f.side === 'T' ? 't-side' : 'ct-side'} backed" data-idx="${f.idx}">
      <div class="c-badges">${f.planter ? '<span class="badge planter">🎒带包</span>' : ''}</div>
      <div class="c-name">${f.name}</div>
      <div class="c-rating">${f.rating.toFixed(2)}<small> Rating</small></div>
      <div class="c-gear">${weapon}${utils.length ? '·' + utils.join('·') : ''}</div>
      <div class="c-order">#${f.order + 1}</div>
    </div>`;
}

export function renderReveal(match) {
  const stage = document.querySelector('#stage');
  const actions = document.querySelector('#actions');
  const round = match.state.round;
  actions.innerHTML = '';

  const sideBlock = (side) => {
    const fighters = round.sides[side].fighters;
    const by = (r) => fighters.filter((f) => f.region === r).sort((x, y) => x.order - y.order);
    const zone = (r) => `
      <div class="zone ${r === 'A' ? 'zone-a' : 'zone-b'}">
        <div class="zone-title">${r} 区 <span class="sub">${by(r).length} 人</span></div>
        <div class="slots">${by(r).map((f) => `<div class="slot filled">${faceHTML(f)}</div>`).join('') || '<div class="slot">无人</div>'}</div>
      </div>`;
    return `
      <div class="setup-top" style="margin-top:6px">
        <span><b class="faction-${side === 'T' ? 't' : 'ct'}">${side === 'T' ? 'T · 进攻方' : 'CT · 防守方'}</b>${side === round.attackerSide ? '' : ''}</span>
        <span style="color:var(--dim)">${fighters.filter((f) => f.planter).length ? '带包：' + fighters.find((f) => f.planter).name : ''}</span>
      </div>
      <div class="reveal-side">${zone('A')}${zone('B')}</div>`;
  };

  stage.innerHTML = `
    <div class="reveal-wrap">
      <div class="setup-top">
        <span>回合 ${round.no} · 揭晓</span>
        <span style="color:var(--dim)">双方布局 / 出战顺序 / 装备公开</span>
      </div>
      ${sideBlock('T')}
      ${sideBlock('CT')}
    </div>`;

  // 卡背翻开：先短暂展示背面，随后翻转（CSS 过渡）
  const cards = stage.querySelectorAll('.card.backed');
  setTimeout(() => {
    cards.forEach((c, i) => {
      setTimeout(() => {
        c.classList.add('reveal-flip');
        c.classList.remove('backed');
      }, i * 40);
    });
  }, 150);
}
