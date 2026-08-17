# 反恐大战 · CS2 主题卡牌对战（M0 可玩原型）

> 5 人阵容 · 暗布阵 · 拟真 CS 经济 · 连锁概率对枪。玩家 vs 简单电脑。
> 规则真源：`docs/GDD.md`；M0 范围与验收：`docs/M0-scope.md`；验收记录：`docs/M0-acceptance.md`

## 运行

- **玩游戏**：浏览器直接打开 `index.html`（纯前端、无构建、无后端，`file://` 可运行；移动端触控/桌面鼠标均支持）。
- **跑测试**（需 Node ≥ 18）：

```
node tests/l0.test.js        # L0 单元 12/12（含 GDD §14.2 十条）
node tests/selfplay.js 50    # 自对弈 50 局统计
node tests/replay.js 10      # 同 seed 回放一致性
node tests/integration.js 40 # 人类流程契约级联调
node tests/scenarios.js      # 手工回归单剧本化 5/5
node js/config/validate.js   # 配置 vs GDD 核对表
```

- 浏览器控制台：`runL0()` 跑 L0 测试；`__state()` 查看当前对局引擎状态。

## 结构

```
index.html            主菜单 + 对局界面
css/style.css         样式（CT 蓝 vs T 红，移动端优先）
js/
  main.js             状态总线 / 阶段驱动（UI 只读引擎状态）
  ai.js               三档参数化 AI（M0 实现简单档）
  engine/             无头引擎（Node/浏览器双端可跑）
    rng.js            确定性随机（mulberry32+splitmix32）
    duel.js           单场对枪公式 + modifiers() 修正器管道挂点
    round.js          区内连锁 / 包转移 / 四分支 / 最终对决
    economy.js        收入矩阵 / 败者奖金 / 装备存续（按选手钱包）
    match.js          比赛状态机（半场/加时/无头 playMatch）
    log.js            事件流 schema + 回放比对
  config/             constants / weapons / maps / cards + validate
  ui/                 hud / setup / reveal / duelanims / settle / guide
tests/                l0 / selfplay / replay / integration / scenarios
docs/                 GDD / M0-scope / M0-tasks / M0-acceptance / 试玩清单
```

## M0 已知发现（摘要）

- 镜像卡组下 T 侧回合胜率 ≈37%（锁定规则结构性特征，详见 `docs/M0-selfplay-report.md`），M1 全卡池技能/机制再平衡。
- 按 GDD §7.1「每人每回合」实现为选手独立钱包；AI 满配阈值按 §7.3 锁定档位校准 $4000（§11 的 $4500 为 ⚙️ 占位值）。
