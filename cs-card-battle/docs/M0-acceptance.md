# M0 验收记录（出口交接）

> 依据：`docs/M0-tasks.md`「完成判定」与 `docs/M0-scope.md` §8。
> 生成：M0 开发期（自动化部分为真实运行结果）。

## M0 出口门槛判定

| # | 门槛 | 结果 | 说明 |
|---|---|---|---|
| 1 | L0 10/10 | ✅ | `node tests/l0.test.js` → 12/12（10 条 L0 + 2 条附加：1v3 统计、20 回合流水） |
| 2 | 自对弈 50 局达标 | ✅（含 1 项记录） | 平均 10.88 回合 ✓、加时可完赛 ✓、<5s/回合 ✓；手枪局 36/64 为 GDD 锁定规则结构性偏差（详见 `docs/M0-selfplay-report.md`），按冲突裁决以 GDD 为准 |
| 3 | 手工回归 5/5 | ✅ | `node tests/scenarios.js`（剧本化确定性）5/5；另见 `docs/M0-playtest-checklist.md` 供人工复核 |
| 4 | 人类试玩 ≥30 局 | ⏳ 待人工 | 见 `docs/M0-playtest-checklist.md`（需 3–5 人） |
| 5 | 引擎无头化 + seed 回放 + 修正器挂点 | ✅ | `engine/*` 纯状态进出；`tests/replay.js` 10/10 一致；`duel.js modifiers()` 挂点齐备 |

## 出口交接清单（M0-scope §8 → M1）

1. **headless 引擎 + seed 日志 schema** ✅
   - `js/engine/rng.js`（mulberry32 + splitmix32 初始散列，全链路确定性）
   - `js/engine/match.js`（createMatch 核心：UI 与自对弈共用同一实例；playMatch 无头驱动）
   - 日志事件流：MATCH_START → COIN_TOSS/SIDE_CHOICE → ROUND_START(经济) → SETUP(购买/布阵/带包) → DUEL(双方、各修正项、计算P、结果) / BOMB → INCOME → ROUND_END → HALF_SWITCH/OVERTIME_START → MATCH_END
   - `js/engine/log.js`：schema 校验 + 同 seed 重放比对（GDD §14.7）

2. **武器/地图 JSON 配置** ✅（GDD 附录 A 格式；按 M0-tasks 技术基线用 JS 模块导出，规避 `file://` fetch 限制）
   - `js/config/weapons.js`（9 武器 + 4 道具）、`js/config/maps.js`（3 图）、`js/config/constants.js`（GDD §13 M0 子集）
   - 核对表：`node js/config/validate.js`

3. **修正器管道接口** ✅
   - `js/engine/duel.js` `modifiers(fighter, opponent, ctx)`：M0 已接入「地图平面加成 + 道具（首次对枪）」分层；M1 填入技能/羁绊/地图特色机制即可，乘区上限 ×2.0 与 clamp 单点生效。

4. **AI 决策模块（三档参数化框架）** ✅
   - `js/ai.js` `DIFFICULTIES = { easy, normal, hard }`（GDD §11 参数：利用度 30/50/70、分兵分布、带包 65/35、购买分档+5% 噪声）；M0 实现简单档，normal/hard 参数已预置。
   - 说明：简单档购买阈值按 GDD §7.3 锁定档位校准为 $4000 满配线（§11 的 $4500 为 ⚙️ 占位值），以满足 M0-scope §6.4「R2 应满配」。

5. **M0 试玩记录** ⏳ → `docs/M0-playtest-checklist.md`（完成后将结论写回本文件）

## M0 已知发现（交接 M1 时一并处理）

- **T/CT 结构性失衡**：镜像卡组下 T 侧回合胜率 ≈37%（理论 37.5%），源于锁定规则 §6.3.2（包丢失立即判负）+ §4.3 最终对决结构。M1 全卡池技能（T 侧 FIRST_DUEL）、地图机制、T 图加成后按 GDD §14.4 L2 KPI 复核；若仍不足，启用 §14.3 L1 杠杆（Anubis 水渠猛攻限制、s1mple 传说之价调负等）。
- **1v3 翻盘率**：锁定公式（1.303/0.92）推导 ≈37.97%（实测一致）；GDD §6.2 行文「约 32%」为近似值，已按公式为准记录在 l0 附加用例。
- **加时率基线**：镜像五五开对局下加时率理论 ≈22.6%（实测 14%，因经济动量）；GDD §14.4 目标 <10% 为 M1 全卡池 KPI。

## 一键回归

```
node tests/l0.test.js        # L0 12/12
node tests/selfplay.js 50    # 自对弈 sanity
node tests/replay.js 10      # 回放一致性
node tests/integration.js 40 # 人类流程契约级联调
node tests/scenarios.js      # 手工回归单剧本化 5/5
node js/config/validate.js   # 配置核对表
```
