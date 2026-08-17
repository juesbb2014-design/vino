// L0 单元测试 Node 入口（M0-tasks C2）
// 运行：node tests/l0.test.js
import { runL0 } from './l0.js';

const results = runL0();
const failed = results.filter((r) => !r.pass);
console.log(`\nL0: ${results.length - failed.length}/${results.length} 通过`);
if (failed.length) {
  console.log('失败用例：', failed.map((f) => f.name).join(' / '));
  process.exit(1);
}
