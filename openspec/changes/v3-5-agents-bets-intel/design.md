## Context

`v3.0.0` 构建了「把柄/人情/血债筹码 + 主帅反制 AI + 5 席听证会 + 5 槽位政治提案桌」的足坛权谋内核，但主要冲突高度集中在「总监 vs 主帅」单线对抗；S2+ 将帅和解后易失焦，且引援眼光与媒体信息战未闭环进权力账本。本设计通过新增单一高内聚模块 `_dev/src/core/intrigue-v35.ts` 统筹三大新机制，复用现有 `agencies`、`director.relations`、`worldClub`、`leverage.ts`、`rival-ai.ts`、`hearing.ts` 与 `effectiveAskingFee`。

## Goals / Non-Goals

**Goals:**
- 新增单一核心状态容器 `s.director.v35`（通过 `ensureV35(s)` 幂等初始化，100% 兼容旧存档）。
- 实现三线权力对手轮换视图（主帅 / 超级经纪人 / 董事会空降顾问），提供真实操作与听证会联动。
- 实现转会军令状（即战力单季 / 增值跨季与提前高价售出兑现），赢赌产出跨季「点石成金」光环与免死牌，输赌写入跨季持久「世纪水货」核弹黑料。
- 实现媒体情报战三板斧（放风抬价坑死敌、媒体逼宫压价、御用线人记者每回合密报与黑料破译）。
- 保证 39 组既有回归测试零回归，新增 `_dev/tests/test-v35.ts` 覆盖全部核心边界。

**Non-Goals:**
- 不实现 3 大总监长期流派天赋树（留待 v4.0）。
- 不接入 LLM 自由辩论听证会（路线 B 保持解耦插槽）。
- 不新增第三方运行时依赖，不改变现有单文件 `index.html` 与微信分包构建架构。

## Decisions

1. **单一核心模块 `_dev/src/core/intrigue-v35.ts` + 最小化接线**：
   - 将多边对手轮换、转会军令状、媒体情报战三块逻辑收敛在同一模块中，由 `build.ts` 挂载在 `proposals` 之后、`engine` 之前，并通过 `Engine` 导出供 H5 / 微信 / 测试复用。相比拆分 3 个文件，共享状态初始化与听证会联动更直接，改动面最小。
2. **存档状态与跨季生命周期**：
   - `s.director.v35` 挂载所有 v3.5 状态，包含：
     - `envoy`: 董事会空降顾问状态（每季重置，S2+ 将帅稳定时自然触发）；
     - `agentUltimatum`: 超级经纪人同门联合施压状态（非阻断，次轮未处理才扣更衣室/士气）；
     - `agentBundlesUsed`: 本窗已用打包交易记录；
     - `agentSnubs`: 对各经纪公司冷落/拒绝次数（跨季保留）；
     - `bets`: 活跃与已结算的转会军令状（跨季保留未到期 `growth` 赌约）；
     - `goldenEyeUntilSeason`: 「点石成金」光环有效期（跨季保留）；
     - `persistentFlops`: 跨季不消的「世纪水货」核弹黑料队列（跨季保留，下季开季或换帅后立即转化为 3★ `c_flop` 黑料）；
     - `informantSeason` / `informantReports`: 本季线人记者状态与最近密报；
     - `tappedDiscounts`: 媒体逼宫压价折扣表（`{ [targetId]: { rate, windowKey } }`，接入 `effectiveAskingFee` 与 `transferWillingness`）；
     - `fakeBidWindowKey` / `fakeBidCount` / `tapUpWindowKey` / `tapUpCount`: 窗口次数限制。
3. **非阻断与向后兼容原则**：
   - 所有新增的被动事件（经纪人施压、空降顾问、线人密报）均不阻断 `advanceRound`，且 `boardEnvoy` 与 `agentUltimatum` 仅在 S2+ 或玩家显式触发负面条件时生效，确保既有单季自动测试（`test-engine.ts` / `test-wechat.ts` 等）行为 100% 稳定。
4. **UI 布局约束**：
   - 严守 `edge-layout.ts` 的扁平折叠规范（不嵌套 `<details>`）：
     - 「情报与媒体暗战」与「超级经纪人掌门人/打包交易」挂载在收件箱常驻区与人脉/转会市场界面；
     - 紧急状态（经纪人同门施压、空降董事会顾问、线人最新密报）置顶在收件箱今日桌案；
     - 转会军令状入口直接挂在「一线队名单」本季新援卡片上（及收件箱活跃赌约状态条），零额外跳转。

## Risks / Trade-offs

- **风险：放风抬价若不限制次数可把所有竞争对手现金掏空** → 每转会窗硬上限 2 次，每次消耗 1 AP，单次消耗竞争对手 €6M–€15M 且保留底线不扣至负数，同时第 2 次或低星公关有戳穿反噬风险。
- **风险：媒体逼宫压价过于无脑** → 每次固定消耗 1 AP 且立即与卖方俱乐部关系 −22（直接跌入世仇加价 30% 或拒谈），并带 15%–35% 违规私联黑料风险。
- **风险：转会军令状在售出球员时遗漏结算** → 在 `completeSale` / 卖人成交钩子以及 T12 `runAudit` / `nextSeason` 两处同步结算军令状，既支持高价套现提前赢赌，也防止贱卖逃避输赌惩罚。
