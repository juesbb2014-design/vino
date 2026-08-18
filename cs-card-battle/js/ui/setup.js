// 反恐大战 · 暗阶段交互（M0-tasks B3 / M0-scope §3）
// 卡牌横排（手牌）→ 点卡开购买面板（1 武器 + ≤2 道具、扣款、赔率提示）
// → 拖卡到 A/B 区槽位（槽位顺序 = 出战顺序，支持触控 Pointer 事件）
// → 进攻方「带包」标记 → 「确认布阵」双方确认即开打（准备阶段不限时）
// UI 只读引擎状态：所有变更走 match.applyPurchase / match.updateLayout。

import { WEAPONS, UTILITIES, vsDefaultPistolPct, weaponUsableBy } from '../config/weapons.js';
import { planAutoBuy } from './autobuy.js';

const weaponOrder = ['p250', 'duals', 'deagle', 'mp7', 'scout', 'ak47', 'm4a1', 'awp'];

function cardHTML(f, { inSlot = false, planterMode = false } = {}) {
  const weapon = WEAPONS[f.weapon] ? WEAPONS[f.weapon].name : '默认手枪';
  const utils = (f.utils || []).map((u) => (UTILITIES[u] ? UTILITIES[u].name : u));
  const gear = f.utils && f.utils.length ? `·${utils.join('·')}` : '';
  return `
    <div class="card ${f.side === 'T' ? 't-side' : 'ct-side'}" data-idx="${f.idx}" data-zone="${inSlot ? f.region : ''}">
      <div class="c-badges">
        ${f.planter ? '<span class="badge planter">🎒带包</span>' : ''}
      </div>
      <div class="c-name">${f.name}</div>
      <div class="c-rating">${f.rating.toFixed(2)}<small> Rating</small></div>
      <div class="c-gear">${weapon}${gear}</div>
      <div class="c-money">$${f.money}</div>
      ${inSlot ? `<div class="c-order">#${f.order + 1}</div>` : ''}
    </div>`;
}

export function renderSetup(match, opts = {}) {
  const { onConfirm, onChange, hooks = {} } = opts;
  const state = match.state;
  const HUMAN = 'A';
  const hf = match.factionOf(HUMAN);
  const fighters = state.round.sides[hf].fighters;
  const isAttacker = hf === state.round.attackerSide;
  const stage = document.querySelector('#stage');
  const actions = document.querySelector('#actions');

  let planterMode = false;

  const layoutOf = () => {
    const layout = { A: [], B: [] };
    for (const f of fighters) {
      if (!f.region) continue;
      layout[f.region].push(f.idx);
    }
    for (const r of ['A', 'B']) layout[r].sort((x, y) => fighters[x].order - fighters[y].order);
    return layout;
  };
  const planterOf = () => {
    const p = fighters.find((f) => f.planter);
    return p ? p.idx : null;
  };
  const allPlaced = () => fighters.every((f) => f.region);
  const canConfirm = () => allPlaced() && (!isAttacker || planterOf() != null);

  function render() {
    const layout = layoutOf();
    const hand = fighters.filter((f) => !f.region);
    const slotHTML = (zone, list) => Array.from({ length: 5 }, (_, k) => {
      const f = list[k] != null ? fighters[list[k]] : null;
      return f
        ? `<div class="slot filled" data-zone="${zone}" data-slot="${k}"><span class="slot-no">${k + 1}</span>${cardHTML(f, { inSlot: true, planterMode })}</div>`
        : `<div class="slot" data-zone="${zone}" data-slot="${k}"><span class="slot-no">${k + 1}</span>空位</div>`;
    }).join('');

    stage.innerHTML = `
      <div class="setup-wrap">
        <div class="setup-top">
          <span>我方：<b class="faction-${hf === 'T' ? 't' : 'ct'}">${hf === 'T' ? 'T · 进攻方' : 'CT · 防守方'}</b></span>
          <span>余额合计 <b style="color:var(--green)">$${fighters.reduce((s, f) => s + f.money, 0)}</b></span>
        </div>
        <div>
          <div class="hand-label">手牌（点卡购买，拖卡布阵）</div>
          <div class="hand" data-drop="hand">
            ${hand.length ? hand.map((f) => cardHTML(f)).join('') : '<span style="color:var(--dim);font-size:12px">全部已布阵</span>'}
          </div>
        </div>
        <div class="zones">
          <div class="zone zone-a" data-zone="A">
            <div class="zone-title">A 区 <span class="sub">从左到右 = 出战顺序</span></div>
            <div class="slots">${slotHTML('A', layout.A)}</div>
          </div>
          <div class="zone zone-b" data-zone="B">
            <div class="zone-title">B 区 <span class="sub">从左到右 = 出战顺序</span></div>
            <div class="slots">${slotHTML('B', layout.B)}</div>
          </div>
        </div>
        <div class="enemy-row">
          <span class="e-label">敌方布阵<br>（暗阶段不可见）</span>
          ${[0, 1, 2, 3, 4].map(() => '<div class="card card-back backed" style="cursor:default"><div class="face"></div></div>').join('')}
        </div>
      </div>`;

    actions.innerHTML = `
      ${isAttacker ? `<button class="btn ${planterMode ? 'btn-primary' : ''}" id="btn-planter">🎒带包</button>` : ''}
      <button class="btn" id="btn-autobuy" title="按团队资金为每人配置对枪胜率最高的装备，可再手动调整">⚡自动购买</button>
      <button class="btn" id="btn-auto">自动布阵 3-2</button>
      <button class="btn btn-primary" id="btn-confirm" ${canConfirm() ? '' : 'disabled'}>确认布阵</button>`;

    stage.querySelectorAll('.card[data-idx]').forEach((el) => wireCard(el));
    wireActions();
  }

  function wireActions() {
    const btnPlanter = document.querySelector('#btn-planter');
    if (btnPlanter) {
      btnPlanter.addEventListener('click', () => {
        planterMode = !planterMode;
        btnPlanter.classList.toggle('btn-primary', planterMode);
        stage.querySelectorAll('.card').forEach((el) => el.classList.toggle('planter-target', planterMode));
      });
    }
    const btnAutobuy = document.querySelector('#btn-autobuy');
    if (btnAutobuy) {
      btnAutobuy.addEventListener('click', () => {
        // 自动购买：规划器按团队资金出方案（Rating 降序先买高赔率武器再补道具），
        // 引擎按方案顺序扣款（本人不足自动用队友资金）；完成后仍可逐卡手动调整
        const actions = planAutoBuy(fighters, hf);
        let bought = false;
        try {
          for (const a of actions) {
            match.applyPurchase(HUMAN, a.idx, { weapon: a.weapon, utils: a.utils });
            bought = true;
          }
        } catch (err) {
          const t = document.querySelector('#toast');
          t.textContent = err.message;
          t.classList.remove('hidden');
          setTimeout(() => t.classList.add('hidden'), 2200);
        }
        if (bought && hooks.onBuy) hooks.onBuy();
        render();
        if (onChange) onChange();
      });
    }
    const btnAuto = document.querySelector('#btn-auto');
    if (btnAuto) {
      btnAuto.addEventListener('click', () => {
        // 客户端便利布阵：3-2 随机 + Rating 降序（UI 行为，非引擎/AI 决策）
        const aCount = Math.random() < 0.5 ? 3 : 2;
        const order = [...fighters].sort((a, b) => b.rating - a.rating || a.idx - b.idx).map((f) => f.idx);
        const layout = { A: order.slice(0, aCount), B: order.slice(aCount) };
        let planter = planterOf();
        if (isAttacker && planter == null) planter = layout.A.length ? layout.A[0] : layout.B[0];
        match.updateLayout(HUMAN, { regions: layout, planter });
        render();
        if (onChange) onChange();
      });
    }
    const btnConfirm = document.querySelector('#btn-confirm');
    if (btnConfirm) {
      btnConfirm.addEventListener('click', () => {
        if (!canConfirm()) return;
        if (hooks.onConfirm) hooks.onConfirm();
        if (onConfirm) onConfirm();
      });
    }
  }

  // ── 拖拽与点按（Pointer 事件，触控可用）──────────────────
  function wireCard(el) {
    const idx = Number(el.dataset.idx);
    let gesture = null;

    el.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      gesture = { idx, startX: e.clientX, startY: e.clientY, moved: false, ghost: null };
      const onMove = (ev) => {
        if (!gesture) return;
        const d = Math.hypot(ev.clientX - gesture.startX, ev.clientY - gesture.startY);
        if (!gesture.moved && d > 8) {
          gesture.moved = true;
          const ghost = el.cloneNode(true);
          ghost.classList.add('drag-ghost');
          ghost.style.width = `${el.offsetWidth}px`;
          document.body.appendChild(ghost);
          gesture.ghost = ghost;
          el.style.opacity = '0.35';
          ev.preventDefault();
        }
        if (gesture.moved && gesture.ghost) {
          gesture.ghost.style.left = `${ev.clientX - gesture.ghost.offsetWidth / 2}px`;
          gesture.ghost.style.top = `${ev.clientY - gesture.ghost.offsetHeight / 2}px`;
          highlightDrop(ev.clientX, ev.clientY);
        }
      };
      const onUp = (ev) => {
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        el.removeEventListener('pointercancel', onCancel);
        if (!gesture) return;
        if (gesture.moved) {
          dropAt(ev.clientX, ev.clientY, idx);
        } else {
          onTapCard(idx, el);
        }
        cleanup();
      };
      const onCancel = () => {
        el.removeEventListener('pointermove', onMove);
        el.removeEventListener('pointerup', onUp);
        cleanup();
      };
      el.addEventListener('pointermove', onMove);
      el.addEventListener('pointerup', onUp);
      el.addEventListener('pointercancel', onCancel);
      try { el.setPointerCapture(e.pointerId); } catch { /* 忽略 */ }
    });
  }

  function cleanup() {
    document.querySelectorAll('.drag-ghost').forEach((g) => g.remove());
    stage.querySelectorAll('.slot.drop-over, .zone.hover').forEach((z) => z.classList.remove('drop-over', 'hover'));
    stage.querySelectorAll('.card').forEach((c) => { c.style.opacity = ''; });
  }

  function highlightDrop(x, y) {
    stage.querySelectorAll('.slot.drop-over, .zone.hover').forEach((z) => z.classList.remove('drop-over', 'hover'));
    const target = document.elementFromPoint(x, y);
    const slot = target && target.closest('.slot');
    const zone = target && target.closest('.zone');
    if (slot) slot.classList.add('drop-over');
    else if (zone) zone.classList.add('hover');
  }

  function dropAt(x, y, idx) {
    const target = document.elementFromPoint(x, y);
    const slot = target && target.closest('.slot');
    const zone = target && target.closest('.zone');
    const handEl = target && target.closest('.hand');

    const layout = layoutOf();
    // 从当前位置移除
    for (const r of ['A', 'B']) {
      const i = layout[r].indexOf(idx);
      if (i >= 0) layout[r].splice(i, 1);
    }
    let placed = false;
    if (slot) {
      const z = slot.dataset.zone;
      const k = Math.min(Number(slot.dataset.slot), layout[z].length);
      layout[z].splice(k, 0, idx);
      placed = true;
    } else if (zone) {
      layout[zone.dataset.zone].push(idx);
      placed = true;
    } else if (handEl) {
      // 放回手牌：保持移除状态
      placed = false;
    } else {
      return; // 无效目标：保持原状（重渲染恢复）
    }
    match.updateLayout(HUMAN, { regions: layout, planter: planterOf() });
    if (placed && hooks.onDrag) hooks.onDrag();
    render();
    if (onChange) onChange();
  }

  function onTapCard(idx, el) {
    const f = fighters[idx];
    if (planterMode) {
      if (!f.region) return;
      match.updateLayout(HUMAN, { regions: layoutOf(), planter: idx });
      planterMode = false;
      render();
      if (onChange) onChange();
      return;
    }
    openBuyPanel(f);
  }

  // ── 购买面板 ────────────────────────────────────────────
  function openBuyPanel(f) {
    const usable = weaponOrder.filter((id) => weaponUsableBy(id, hf));
    const ownedUtils = f.utils.length;
    const teamPool = fighters.reduce((s, x) => s + x.money, 0);
    let selWeapon = null; // null = 保留当前
    const selUtils = [];

    const sheetHTML = `
      <div class="sheet-mask" id="buy-mask">
        <div class="sheet">
          <h3>${f.name} · 购买</h3>
          <div class="sheet-money">本卡余额 $${f.money} · 团队可用 $${teamPool}（不足时自动使用队友资金）<br>当前装备：${WEAPONS[f.weapon] ? WEAPONS[f.weapon].name : '默认手枪'}</div>
          <div class="buy-group">
            <h4>武器（本回合限购 1 把${f.buys.weapon ? ' · 已购买' : ''}）</h4>
            <div class="buy-grid" id="buy-weapons">
              <button class="buy-item ${selWeapon == null ? 'sel' : ''}" data-w="">保留当前</button>
              ${usable.map((id) => {
                const w = WEAPONS[id];
                const afford = teamPool >= w.price && !f.buys.weapon;
                return `<button class="buy-item ${afford ? '' : 'disable'}" data-w="${id}" ${afford ? '' : 'disabled'}>
                  <div class="bi-name">${w.name}</div>
                  <div class="bi-price">$${w.price}</div>
                  <div class="bi-odds">赔率 ${w.odds.toFixed(2)} · vs手枪 ${vsDefaultPistolPct(id)}%</div>
                </button>`;
              }).join('')}
            </div>
          </div>
          <div class="buy-group">
            <h4>道具（一次性 · 首场对枪生效 · 已带 ${ownedUtils}/2）</h4>
            <div class="buy-grid" id="buy-utils">
              ${Object.values(UTILITIES).map((u) => {
                const canAdd = ownedUtils + selUtils.length < 2;
                const afford = teamPool >= u.price && canAdd;
                return `<button class="buy-item" data-u="${u.id}" ${afford ? '' : 'disabled'}>
                  <div class="bi-name">${u.name}</div>
                  <div class="bi-price">$${u.price}</div>
                  <div class="bi-odds">首枪 +${Math.round(u.bonus * 100)}%</div>
                </button>`;
              }).join('')}
            </div>
          </div>
          <div class="sheet-actions">
            <button class="btn" id="buy-cancel">取消</button>
            <button class="btn btn-primary" id="buy-ok">确认购买</button>
          </div>
        </div>
      </div>`;
    document.body.insertAdjacentHTML('beforeend', sheetHTML);
    const mask = document.querySelector('#buy-mask');

    mask.querySelector('#buy-weapons').addEventListener('click', (e) => {
      const b = e.target.closest('.buy-item');
      if (!b || b.disabled) return;
      selWeapon = b.dataset.w === '' ? null : b.dataset.w;
      mask.querySelectorAll('#buy-weapons .buy-item').forEach((x) => x.classList.toggle('sel', x === b));
    });
    mask.querySelector('#buy-utils').addEventListener('click', (e) => {
      const b = e.target.closest('.buy-item');
      if (!b || b.disabled) return;
      const uid = b.dataset.u;
      const i = selUtils.indexOf(uid);
      if (i >= 0) selUtils.splice(i, 1);
      else selUtils.push(uid);
      b.classList.toggle('sel');
      // 重新核算可点状态
      mask.querySelectorAll('#buy-utils .buy-item').forEach((x) => {
        const xid = x.dataset.u;
        const wouldAdd = !selUtils.includes(xid);
        const over = ownedUtils + selUtils.length + (wouldAdd ? 1 : 0) > 2;
        const afford = teamPool >= UTILITIES[xid].price;
        x.disabled = (wouldAdd && over) || !afford;
      });
    });
    mask.querySelector('#buy-cancel').addEventListener('click', () => mask.remove());
    mask.querySelector('#buy-ok').addEventListener('click', () => {
      try {
        match.applyPurchase(HUMAN, f.idx, { weapon: selWeapon, utils: selUtils });
        if ((selWeapon || selUtils.length) && hooks.onBuy) hooks.onBuy();
        mask.remove();
        render();
        if (onChange) onChange();
      } catch (err) {
        const toast = document.querySelector('#toast');
        toast.textContent = err.message;
        toast.classList.remove('hidden');
        setTimeout(() => toast.classList.add('hidden'), 2200);
      }
    });
    mask.addEventListener('pointerdown', (e) => {
      if (e.target === mask) mask.remove();
    });
  }

  render();
}
