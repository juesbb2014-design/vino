// 反恐大战 · 日志与回放（GDD §14.7 / M0-tasks A8）
// 事件流 schema：Game{seed,阵容,地图,比分} → Round{边,经济,购买,布阵,带包} → Duel{双方,各修正项,计算P,结果}
// 所有对局固定随机种子，日志可回放：同 seed 重放逐事件比对一致。

// 事件类型清单（match.js 产出）
export const EVENT_TYPES = [
  'MATCH_START', 'COIN_TOSS', 'SIDE_CHOICE', 'ROUND_START', 'INCOME', 'SETUP',
  'DUEL', 'BOMB', 'ROUND_END', 'HALF_SWITCH', 'HALF_RESET', 'OVERTIME_START', 'MATCH_END',
];

// DUEL 事件必须包含的「各修正项 + 计算P + 结果」字段（GDD §14.7 Duel schema）
export function validateDuelEvent(ev) {
  for (const who of ['a', 'b']) {
    const d = ev.detail && ev.detail[who];
    if (!d) throw new Error(`DUEL 事件缺 detail.${who}`);
    for (const key of ['side', 'cardId', 'rating', 'weapon', 'chain', 'O', 'base', 'modifiers']) {
      if (!(key in d)) throw new Error(`DUEL.${who} 缺字段 ${key}`);
    }
  }
  if (typeof ev.p !== 'number') throw new Error('DUEL 缺计算P');
  if (ev.winnerSide !== 'T' && ev.winnerSide !== 'CT') throw new Error(`DUEL 非法胜方 ${ev.winnerSide}`);
}

// 校验整条事件流
export function validateLog(events) {
  const seenMatchEnd = events.some((e) => e.type === 'MATCH_END');
  if (!seenMatchEnd) throw new Error('事件流缺少 MATCH_END');
  let roundStart = null;
  for (const ev of events) {
    if (!EVENT_TYPES.includes(ev.type)) throw new Error(`未知事件类型 ${ev.type}`);
    if (ev.type === 'DUEL') validateDuelEvent(ev);
    if (ev.type === 'ROUND_START') roundStart = ev;
    if (ev.type === 'ROUND_END' && !roundStart) throw new Error('ROUND_END 前无 ROUND_START');
  }
  return true;
}

// 序列化（JSON 安全）
export function serialize(events) {
  return JSON.parse(JSON.stringify(events));
}

// 重放比对：逐事件深比较，返回首个差异位置
export function compareReplays(eventsA, eventsB) {
  const a = serialize(eventsA);
  const b = serialize(eventsB);
  if (a.length !== b.length) {
    return { identical: false, diff: `事件数不一致：${a.length} vs ${b.length}`, index: -1 };
  }
  for (let i = 0; i < a.length; i++) {
    if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) {
      return {
        identical: false,
        index: i,
        diff: `第 ${i + 1} 个事件不一致：\nA: ${JSON.stringify(a[i]).slice(0, 400)}\nB: ${JSON.stringify(b[i]).slice(0, 400)}`,
      };
    }
  }
  return { identical: true, diff: null, index: -1 };
}
