## Context

当前项目使用单文件 IIFE 拼接架构（`_dev/tools/build.ts`），所有核心引擎模块共享同一运行时作用域并通过 `Engine`（`globalThis.FD_ENGINE`）统一导出给 Web H5 UI（`_dev/src/ui/*`）与微信小游戏端（`_dev/src/wechat.ts`）。所有既有回归测试直接调用 `FD_ENGINE` 验证状态机、经济账务、事件与跨季迁移。

本次 v3 权谋重构需要做到：
1. **零破坏旧档与既有回归测试**：新增状态统一挂载在 `s.director` 之下（`leverage`、`hearing`、`proposals`、`delegation`），旧档读取时通过 `ensureStateV11(s)` 幂等补齐；T12 `runAudit(s)` 仍可被既有自动化/测试直接执行，同时在交互侧或显式开启时提供 3 轮董事会听证会完整结算闭环。
2. **双端一致与离线完整可玩**：Web H5、微信小游戏、离线模式与可选 AI 模式共享同一套筹码、听证会、提案与托管引擎函数。

## Goals / Non-Goals

**Goals:**
- 建立单季筹码手牌系统（`_dev/src/core/leverage.ts`）：上限 6 张、涵盖 6 类把柄牌与 5 类人情/血债牌，T12 结束进入下季时全额清零。
- 建立 3 轮制董事会闭门听证会（`_dev/src/core/hearing.ts`）：覆盖 T12 常规终审、季中危机被动质询，以及总监每季限 1 次主动申请召开紧急董事会弹劾主帅（成功零违约金免职 + 信任 +8；失败信任 −20、话语权 +20、关系 −35）。
- 建立窗口期 5 槽位政治化转会提案桌（`_dev/src/core/proposals.ts`）：夏窗（T03–T04）与冬窗（T08）自动生成 5 份带明确政治立场与派系后果的卷宗提案。
- 建立常规杂务默认自动托管（`s.director.delegation`）：大名单注册、设施升级、票价管理与常规伤病默认托管，支持随时切回手动。
- 升级事件亮牌破局（至少 25 个高频冲突事件动态挂载金色【亮牌破局】选项）、AI 上下文注入、4 Tab 工作台与首页短剧本优先展示。

**Non-Goals:**
- 不推翻现有 300 队数据库、FM 双阶段谈判核心算法、OPFS 三文件存储或 13 个 AI Skill 结构。
- 不删除原有全库球探搜索、设施建造、手动大名单或 16 联赛战报，而是通过“默认托管 + 次级入口折叠”降噪。

## Decisions

1. **筹码账本挂载位置与季末清零**
   - 存在 `s.director.leverage = { cards: LeverageCard[], seq: number, season: number }`。
   - 当持有手牌已满 6 张且新产出筹码时，允许自动替换强度更低的非债务旧牌，或在 UI 中提供手动丢弃非债务牌（`debt_owed` 不可主动丢弃）。
   - T12 终审完成（或 `nextSeason(s)` 跨季初始化时）全额清空 `s.director.leverage.cards`，确保每季独立高密度博弈；跨季正式承诺继续由 `s.world.promises` 管理。

2. **董事会听证会状态机与 `runAudit` 兼容策略**
   - 存在 `s.director.hearing`（`HearingSession | null`），包含 `mode: "annual" | "crisis" | "impeach"`、`roundIndex`（0..2）、`verdict`（0..100）、`charges`（3 项基于真实存档事实生成的指控）、`resolved`、`outcome`。
   - **关键兼容性设计**：既有测试直接调用 `advanceRound(s)` 到 T12 并立即读取 `s.audit`（例如 `test-engine.ts`、`test-career.ts`、`test-career-modes.ts`）。为保证 34 套既有回归测试零破坏：
     - `beginRound(s)` 进入 T12 时仍正常产出 `s.audit` 财务与排名基线，同时创建待进行的 `s.director.hearing`（`mode: "annual"`，状态 `pending`），在 UI 层 T12 终审页优先进入 3 轮听证会交互；听证会 3 轮答辩完成后根据最终天平分实时修正 `s.audit` 的判决（如大权独揽可免违约金清洗现帅/加成信任，戴罪立功签军令状，失守触发罢免）。
     - 季中被动危机（主帅话语权 ≥85 或连败危机）与**总监主动申请弹劾主帅（`startImpeachHearing(s)`）**独立于 T12，直接开启 `s.director.hearing` 并实时落地奖惩（弹劾成功零违约金解雇主帅 + 信任 +8；失败信任 −20、话语权 +20、关系 −35）。

3. **政治化转会提案桌（5 槽位）**
   - 存在 `s.director.proposals`（按当前窗口键 `windowKey` 缓存，读档不重抽）。
   - 5 个槽位：`coach_pick`（主帅钦点）、`scout_gem`（球探遗珠）、`owner_wish`（老板点名）、`agent_bundle`（经纪人搭售）、`squad_cleanse`（队内清洗/逼宫）。
   - 每个槽位支持【推进谈判/挂牌】、【暗查底细（主帅/经纪人提案，1 AP）产出把柄牌】或【表态拒绝】（直接触发对应势力关系或筹码后果，而非静默忽略）。

4. **默认自动托管开关**
   - `s.director.delegation = { roster: true, operations: true, medical: true }`（默认全开）。
   - 开启时：窗口期或新赛季自动维持系统最优报名表（不弹窗打扰）、常规小伤自动按标准康复执行、日常设施/票价由 CFO 稳健维持（不弹提醒）；仅在遇到冲突红线（超外援、超工资帽、生死战打封闭事件）时介入。
   - 在设置页与总监办公室提供即时切换按钮，切回手动后原界面与操作 100% 恢复。

5. **事件动态挂载金色【亮牌破局】选项**
   - 不修改 `data/events/*.sql` 的 100 条固定事件校验约束（`catalog.ts` 硬编码校验保持完全兼容）。
   - 在事件实例生成（`pushEventInstance`）或选项渲染/结算（`resolveEvent`）阶段，根据事件 `no` / `category` / `tag` 自动匹配玩家当前手牌中的有效把柄/人情牌，动态附加金色【亮牌破局】选项；选择时消耗该筹码牌并直接反转局势，写入 `s.world.facts`。

## Risks / Trade-offs

- **风险 1：既有 34 套测试依赖旧状态机推进节奏** → 通过保持 `beginRound(s)` T12 基线产出 `s.audit`、并将听证会作为叠层状态机，确保旧测试无侵入通过；同时新增 3 套专项测试覆盖所有新机制。
- **风险 2：单文件与微信小游戏包体限制（主包 ≤4MB，总包 ≤30MB）** → 3 个新核心模块均为纯逻辑 TS，预计总增幅 <60 KB，对包体几乎无影响。
- **风险 3：UI 重整可能影响现有 Edge 响应式布局测试（`edge-layout.ts`）与 `test-h5-actions.ts`** → 保留核心 DOM 钩子与窄屏 `minmax(0,1fr)` 约束，并在改动后直接跑全部测试与构建校验。
