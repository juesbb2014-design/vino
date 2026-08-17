// 反恐大战 · 确定性随机数模块（GDD §14.7 / M0-tasks A2）
// mulberry32 + splitmix32 初始散列 + 预热：seed 可复现、小种子分布质量好；
// 引擎与 AI 决策一律走此模块，禁止 Math.random()。

export function createRng(seed) {
  // splitmix32：把任意 seed 散列到优质初始状态（mulberry32 直接用小种子会陷入弱序列）
  let a = seed >>> 0;
  a = (a + 0x9e3779b9) | 0;
  let t = a ^ (a >>> 16);
  t = Math.imul(t, 0x21f0aaad);
  t = t ^ (t >>> 15);
  t = Math.imul(t, 0x735a2d97);
  t = t ^ (t >>> 15);
  let s = t >>> 0;

  function step() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // 预热 32 次（确定性不受影响）
  for (let i = 0; i < 32; i++) step();

  // [0, 1) 均匀
  function next() {
    return step();
  }

  // 概率事件：真随机 < p
  function roll(p) {
    return next() < p;
  }

  // 均匀取一
  function pick(arr) {
    return arr[Math.floor(next() * arr.length)];
  }

  // 洗牌（返回新数组）
  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // [min, max] 整数
  function int(min, max) {
    return min + Math.floor(next() * (max - min + 1));
  }

  // 加权取一：pairs = [{ item, w }, ...]
  function weighted(pairs) {
    let total = 0;
    for (const p of pairs) total += p.w;
    let r = next() * total;
    for (const p of pairs) {
      r -= p.w;
      if (r < 0) return p.item;
    }
    return pairs[pairs.length - 1].item;
  }

  return {
    seed,
    next,
    roll,
    pick,
    shuffle,
    int,
    weighted,
    getState: () => s,
  };
}
