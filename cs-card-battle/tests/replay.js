// 回放校验（M0-tasks A8 验收）：同 seed 重放，逐事件比对一致
// 运行：node tests/replay.js [N=10]
import { playMatch } from '../js/engine/match.js';
import { createAI } from '../js/ai.js';
import { MAP_IDS } from '../js/config/maps.js';
import { createRng } from '../js/engine/rng.js';
import { compareReplays, validateLog } from '../js/engine/log.js';

const N = Number(process.argv[2] || 10);
let ok = 0;

for (let i = 1; i <= N; i++) {
  const mapId = createRng(i + 55555).pick(MAP_IDS);
  const r1 = playMatch(i, mapId, createAI('easy'), createAI('easy'));
  const r2 = playMatch(i, mapId, createAI('easy'), createAI('easy'));

  try {
    validateLog(r1.events);
    const cmp = compareReplays(r1.events, r2.events);
    if (!cmp.identical) {
      console.log(`✗ seed=${i} ${mapId}：${cmp.diff}`);
    } else {
      ok++;
      console.log(`✓ seed=${i} ${mapId}：${r1.events.length} 个事件完全一致（${r1.result.score.T}-${r1.result.score.CT}）`);
    }
  } catch (e) {
    console.log(`✗ seed=${i} ${mapId}：schema 校验失败 —— ${e.message}`);
  }
}

console.log(`\n回放一致性: ${ok}/${N}`);
process.exitCode = ok === N ? 0 : 1;
