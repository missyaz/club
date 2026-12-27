## 1. 核心模块与状态初始化

- [x] 1.1 新增 `_dev/src/core/intrigue-v35.ts`，实现幂等状态容器 `ensureV35(s)` 与跨季迁移/重置钩子 `rolloverV35ForNewSeason(s)`
- [x] 1.2 在 `_dev/tools/build.ts`、`_dev/src/core/director.ts` 与 `_dev/src/core/engine.ts` 注册并导出 v3.5 全部核心函数，接入 `ensureStateV11`、`archiveClub`/`restoreClubObligations`、`beginRound`、`nextSeason`

## 2. 多边对手轮换与超级经纪人阵营

- [x] 2.1 实现 3 家超级经纪人掌门人画像、队内势力盘点 `agencySquadInfluence(s)`、王牌打包搭售交易 `offerAgentPackage(s, idx)` / `acceptAgentPackage(s, idx)` 与同门联合施压 `tickSuperAgentPressure(s)` / `resolveAgentUltimatum(s, mode)`
- [x] 2.2 实现 `activeAdversary(s)` 三幕式阶段对手判定、S2+ 董事会空降体育顾问 `tickBoardEnvoy(s)`，以及「联帅抗顾问」`apRallyCoachVsEnvoy(s)` 和「黑料/数据掀翻顾问」`apExposeBoardEnvoy(s, mode)`
- [x] 2.3 在 `_dev/src/core/hearing.ts` 中接入空降顾问与「点石成金」光环对 5 席初始票仓的影响

## 3. 转会军令状豪赌

- [x] 3.1 实现 `canPlaceTransferBet(s, playerId)` 与 `placeTransferBet(s, playerId, mode)`（支持即战力单季与增值跨季两类赌约，立即解除主帅雪藏并提振信任）
- [x] 3.2 在卖人/互换成交点（`_dev/src/core/midseason.ts`）接入 `settleTransferBetOnSale(s, player, saleFee)`，并在季末审计前/跨季（`_dev/src/core/engine.ts`、`_dev/src/core/season.ts`）接入 `settleSeasonTransferBets(s)` 与持久水货黑料跨季注入

## 4. 媒体情报战与烟雾弹

- [x] 4.1 实现放风抬价坑死敌 `apFakeBidRival(s, targetId?)`（真实扣除联赛直接竞争对手资金与 FFP，附带被戳穿反噬风险）
- [x] 4.2 实现媒体逼宫压价 `apMediaTapUp(s, targetId)` 并接入 `effectiveAskingFee(s, t)`、`rivalRefuses(s, t)` 与 `transferWillingness(s, t)`（15%–20% 专属折扣 + 卖方关系 −22 + 违规私联风险）
- [x] 4.3 实现御用线人记者 `hireInformant(s)`（€2M/季，0 AP）及每回合 `tickInformantIntel(s)`（自动破译主帅加密黑料、截胡预警与市场高潜目标验货）

## 5. 双端 UI 接入、测试与独立代码审查

- [x] 5.1 在 `_dev/src/ui/senior.ts`、`_dev/src/ui/ui-views.ts`、`_dev/src/ui/ui-tabs.ts`、`_dev/src/ui/ui.ts` 与 `_dev/src/core/desk.ts` 接入双端完整操作卡片（不嵌套 `<details>`，通过七档视口 `edge-layout.ts`）
- [x] 5.2 新增 `_dev/tests/test-v35.ts` 覆盖全部三大系统与审查边界条件，注册到 `package.json`，运行全量 40 组测试与 `edge-layout.ts` 回归
- [x] 5.3 调用只读双轴代码审查子智能体执行规范与规格审查，并完成全部发现项修复
