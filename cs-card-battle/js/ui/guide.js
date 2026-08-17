// 反恐大战 · 弱交互引导（M0-tasks B7 / M0-scope §9）
// 仅玩家侧、仅首局第 1 回合暗阶段出现（内存记忆）；3 步浮动气泡，
// 每步在玩家完成对应操作时自动进入下一步；任意时刻可「跳过」；不冻结 20s 倒计时。

const STEPS = [
  { anchor: '.hand .card', fallback: '.hand', text: '点击任意一张卡，购买武器或道具（道具只对首次对枪生效，性价比很高）' },
  { anchor: '.zones .zone', fallback: '#stage', text: '把卡拖到 A 区或 B 区的槽位。从左到右 = 出战顺序，先上场的先打！' },
  { anchor: '#btn-confirm', fallback: '#actions', text: '点「确认布阵」开始对枪。双方都确认会提前结束倒计时。' },
];

export function createGuide(opts = {}) {
  const { onDone } = opts;
  let step = 0;
  let el = null;
  let done = false;

  function finish() {
    if (done) return;
    done = true;
    dismiss();
    if (onDone) onDone();
  }

  function dismiss() {
    if (el) { el.remove(); el = null; }
  }

  function show() {
    dismiss();
    if (step >= STEPS.length) { finish(); return; }
    const s = STEPS[step];
    el = document.createElement('div');
    el.className = 'guide-bubble';
    el.innerHTML = `
      <span class="g-step">引导 ${step + 1}/${STEPS.length}</span>
      ${s.text}
      <div class="g-skip" id="g-skip">跳过引导</div>`;
    document.body.appendChild(el);
    el.querySelector('#g-skip').addEventListener('click', finish);
    position(s);
  }

  function position(s) {
    const anchor = document.querySelector(s.anchor) || document.querySelector(s.fallback);
    const rect = (anchor || document.querySelector('#stage')).getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let x = rect.left + rect.width / 2 - w / 2;
    x = Math.max(8, Math.min(x, window.innerWidth - w - 8));
    let y;
    let arrowClass;
    if (rect.bottom + h + 20 < window.innerHeight) {
      y = rect.bottom + 12;
      arrowClass = 'arrow-top';
    } else {
      y = rect.top - h - 12;
      arrowClass = 'arrow-bottom';
    }
    el.style.left = `${x}px`;
    el.style.top = `${Math.max(8, y)}px`;
    el.classList.add(arrowClass);
  }

  window.addEventListener('resize', () => {
    if (el && step < STEPS.length) position(STEPS[step]);
  });

  function advance() {
    if (done) return;
    step += 1;
    if (step >= STEPS.length) finish();
    else show();
  }

  show();

  return {
    // 由 setup 模块在对应操作完成时调用；只有当前步骤匹配才推进
    onBuy: () => { if (step === 0) advance(); },
    onDrag: () => { if (step === 1) advance(); },
    onConfirm: () => { if (step === 2) advance(); },
    dismiss: finish,
  };
}
