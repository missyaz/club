# 足球总监模拟器（FM27）· 深度重构与体验升级任务书（Codex 执行版）

> **用途**：供 Codex 按批次自主实施，随后由审查方核对 `git diff`、构建结果与自动化测试。  
> **生成日期**：2027-01-02  
> **项目根目录**：`D:\club`

---

## 0. 执行原则与红线（必读）

### 0.1 硬性前置（动手前先核对）
- 实施任何 Batch 前，先基于当前 HEAD 执行一次 `npm run build`，记录真实 `main / data / season / total` 分包体积及 `index.html` 体积；若与下述基线偏差超过 `50 KB`，先以实测值更新基线后再继续。
- 实施前确认 `git status`，保留当前工作区已有的第一轮修复（见第 1.1 节），不要误回退。

### 0.2 本次「完成定义」（明确范围边界）
- **本次 4 批完成定义** = 交易与荣誉收口（Batch 1）+ 12 套阵型延迟决策链 / 8 维总监体检卡 / 胜率校准 / 荣耀影响系统（Batch 2）+ 300 条事件与俱乐部画像加权（Batch 3）+ 正向状态机 FM 2D 比赛推演引擎（Batch 4）。
- **明确另立专题、不在本次验收内**：
  1. **经营主线深度重构**（三柱营收、球票销售链条、设施 ROI 重做、赛季四段式重排、自动托管转手动策略）
  2. **权谋降噪重写**（`leverage.ts` / `hearing.ts` / `rival-ai.ts` / `progression.ts` 及「纯权谋事件占比 ≤15%」指标）
  3. **存档存储改动**（`_dev/src/storage/journal.ts`，已确认无故障）

### 0.3 核心原则与红线

1. **核心角色定位：「体育总监」，不是「主教练」**
   - 玩家不直接排首发、不每场手动切换阵型、不喊临场战术板。
   - 玩家通过 **选帅、建队、合同/工资结构、医疗与设施投资、更衣室政治、青训造血、外部保障、赛季规划** 间接且有延迟地影响战斗力与胜率。
2. **拒绝「数值膨胀式」平衡**
   - 不靠给事件或按钮随意加 `+5 战力` 让玩家轻松夺冠；所有胜率提升必须有**真实因果、可解释构成与取舍代价**。
3. **坚持无硬上限的现实市场规律**
   - 球员身价、解约金、转会报价遵循现实足球市场曲线，**不设置生硬的封顶上限**（如 `€180M` 硬上限）。
4. **存档模块暂不改动**
   - 已核实 `http://IP/club` 存档无实际故障，**不要改动 `_dev/src/storage/journal.ts`**。
5. **严守构建与双端兼容**
   - 每次改动后必须通过：`npm run build`（含 `tsc -p tsconfig.json && tsc -p tsconfig.tools.json` + 单文件 `index.html` + 微信小游戏分包 `wechat-dist/`）。
   - **微信小游戏分包红线**：`main / data / season` 每个分包上限 `4096 KB`（`3584 KB` 告警）。当前基线：`main=0.4 KB | data=1667.6 KB | season=1724.0 KB | total=3392.1 KB`。注意 `_dev/src/ui/pitch-renderer.ts` 和 `_dev/src/core/*` 会同时打进微信包：**不得依赖 `window` / `document` 强存在，Canvas API（如 `setLineDash`）需做存在性判断**。
   - **Shell 环境提示**：当前 Windows 环境使用 PowerShell 5.1；常规测试脚本直接用 `node _dev/tests/test-xxx.ts`（Node >= 24 原生支持 TS 执行）。
6. **分批提交 / 禁止一次大改全部**
   - 严格按 **Batch 1 → Batch 2 → Batch 3 → Batch 4** 执行。每完成一个 Batch，先跑通构建与对应测试并输出变更摘要，等待审查确认后再进入下一批。
7. **禁止伪造或弱化测试**
   - 若因有意设计变更（如无硬上限新估值、动态截胡池、12 套阵型、事件扩库）导致旧测试里**写死旧数值/旧人名**的断言失效，必须在变更摘要中明确列出并解释原因；不得跳过、删除或掏空核心不变量校验。

---

## 1. 当前代码基线与已知状态

### 1.1 工作区已有改动（上一轮已完成，请在此基础上继续，不要回退）
- `_dev/src/ui/styles.css` & `_dev/src/ui/office.css`：修复 `.slider-row label` 竖排撑高；为 `.office-content > *`、`.workspace > *`、`.standings-card` 添加 `flex-shrink: 0` 与触控滚动修复（求职中心/联赛积分榜可滑动）。
- `_dev/src/ui/ui-modals.ts`：薪酬结构长说明移出 `<label>`；解约金按钮直接显示 `€XXM` 金额（取代 `跳板 1.2×`）；谈判打开时显示「谈判中已自动暂停」提示；补充 `type="button"`。
- `_dev/src/ui/ui.ts`：`neg-deal-tab` 不再静默吞错；`goto-tab` 支持 `club + hr` 并清空 `App.modal`/`App.desk`；截止日倒计时在打开谈判/弹窗时自动暂停，后台读秒降为 1/4 速；`青训` 红点纳入 `youthDiscoveries`。
- `_dev/src/ui/ui-views.ts` & `_dev/src/core/scouting.ts`：青训淘金在 `youthExploreCard` 中持久展示「考察在途」和「已带回人选」卡片（`s.director.youthDiscoveries`，最多 8 条），支持直接谈判/去市场。
- `_dev/src/core/director.ts`：一线队球探单次报告人数由 `3 → 6`，优先过滤 T2/T3 可谈卖家，按预算分层推荐（2 性价比 + 2 即战力 + 1 U23 新星 + 补齐）。
- `_dev/src/core/competitions.ts`：截止日截胡目标改为从全库真实阵容按声望/实力/预算动态抽取并调用 `publishTarget`，维护 `recentDeadlinePids`（16 人去重）。
- `_dev/src/core/transfer.ts`：`dealTab` 切换绕过 `deadlineBlocked`；情绪条与底线对齐；`startListing` 报价买家过滤球员意愿。
- `_dev/src/core/data-base.ts` & `_dev/src/world/newgen.ts`：重校了基础身价曲线（**当前仍带有 `Math.min(180, ...)` 硬上限，Batch 1 需按新规范移除并补全位置/合同年限因子**）。
- `_dev/src/core/engine.ts` & `_dev/src/events/director.ts`：略微降低普通模式 0 事件概率并加大新事件权重。
- `_dev/src/core/directives.ts`：微调赛段指令回报（注意：Batch 2 应回到总监视角真实维度）。
- `_dev/src/ui/pitch-renderer.ts`：已升级为多脚传递 + 动态逼抢 + 门将追踪的 Canvas2D 版本（但底层 `broadcast.ts` 仍是「先定比分再撒事件」，Batch 4 将彻底重构为正向状态机）。

### 1.2 现有测试中 2 处已知的旧期望差异（需在对应批次收口）
1. `_dev/tests/test-transfer-fixes.ts`：第 112 行仍保留对旧 8 人静态市场池硬编码样本「斯图加特 / 帕特里克·希克」的断言。
2. `_dev/tests/test-wechat.ts`：第 665 行整季自动盲选机器人检查 `audit.met` 受事件密度与新球探池随机轨迹影响。

### 1.3 计划 ↔ 现有代码对账表（已逐文件核实）

| 核对项 | 代码现状（已核实） | 本计划处理策略 |
|---|---|---|
| **荣誉体系** (`_dev/src/core/heritage.ts:589`) | `finishHeritage` 当前仅产出 **4 项**：`gold`（金球）、`youth`（金童）、`eleven`（4-3-3 最佳阵）、`director`（最佳总监）；外加俱乐部级 `h.champions` 与 `dynastyRules`（三连冠/青训/破纪录）。**无**金靴、助攻王、金手套、世界足球先生、各联赛单项奖、双冠王/三冠王及总监专项奖 | `gold / youth / eleven / director / champions / dynastyRules` **全部复用**；Batch 1C 列出的其余奖项均为**真正增量新增**，非重复建设 |
| **估值调用点** (`calcMarketValue` / `NEWGEN.marketValue`) | 共 12 个文件调用：`season.ts:5`（转发至 `NEWGEN.marketValue`）、`transfer.ts:288`（`swapFitInfo` **直接读 `p.market_value_m`**）、`transfer.ts:1460/1700`（解约金）、`engine.ts:91`（`ensureReleasePrice`）、`world.ts:233/511`、`network.ts:183`、`directives.ts:373`、`loan.ts:473`、`universe.ts:162/298`、`academy.ts:569`、`season.ts:576/582`、`scouting.ts:217`、`intrigue-v35.ts:1060` | `data-base.ts` 与 `NEWGEN.marketValue` 保持**同一公式同源**（`position`、`contract_years` 设为可选参数兼容旧调用）；互换折抵、解约金、续约均自动走新估值，不出现双口径 |
| **财政杠杆与身价关系** | 当前重构实际是**大幅压低虚高身价**（如库巴西 €272M、乌奈·西蒙 €235M 回到现实区间），仅极罕见 97–99 划时代超巨无封顶突破 €200M | 现有财政杠杆（球场冠名 +€25M 等）**无需通胀放大**，反而在现实估值下更有分量；但 Batch 2B 体检卡必须显式诊断**杠杆债务与未来现金流风险** |
| **新生代 `newgen.ts` 与青训防套利** | `season.ts:calcMarketValue(p)` 直接调用 `NEWGEN.marketValue(p.age, p.ability, prospectPotentialBasis(p))`，真实与随机新生代已完全同源 | 明确边界：普通/中等潜力青训（如 17 岁 50–54 能力 / PA ≤ 82）靠 `baseVal` 与 `pot > 74` 渐进项维持低价（≤ €4M），仅 `PA >= 89+` 超级天才触发陡升溢价，确保满足 `test-engine.ts:890–910` 防套利断言 |
| **荣耀修正 vs 现有战力模型** (`match-model.ts`) | 现有 `leaguePressure` 已有 `targeted`（卫冕 `0.018–0.025`）与 `resilience`（抗压） | Batch 2D 必须**整合复用**现有 `targeted` / `resilience`，禁止重复扣两次卫冕惩罚 |
| **微信小游戏 UI 复用** (`_dev/src/wechat.ts`) | 已有 `office/league`（联赛与世界）、`office/history`（历史馆）、`积分`（联赛积分榜），办公桌共用 `heritage.ts` 的 `historyDesk` | Batch 1C/1D 优先扩展 `historyDesk`（并复用于 H5 与微信办公桌），**不新增挤占微信主导航的顶层 Tab**；H5 端在「更多 → 联赛积分榜」旁增「球员榜」子 Tab，点击球员行在 H5 复用 `open-player-sheet`，微信端复用办公桌球员详情页 |
| **HistoryStats 累计口径** (`_dev/src/core/heritage.ts:24-31`) | 已核实 `HistoryPerson` **同时存有 `total: HistoryStats`（跨季队史累计）和 `season: HistoryStats`（单季）**，含 `games / goals / assists / youngest / clean / positions / leagueGames` | Batch 1D「本赛季 / 历史累计」**直接复用 `season` 与 `total`**，无需另补跨季累计存储 |
| **事件画像标签现状** | 已有 `ownerArchetypeId`（`archetypes.ts:54`）与 `effectiveClubRep`（`prestige.ts:10`）；**尚无**统一的声望档位标签、阵容年龄结构标签与联赛生态标签 | Batch 3 需在 `_dev/src/events/director.ts` 新增纯函数 `clubEventProfile(s)`（不落盘、不改存档结构），输出 `{ league, repTier, archetype, ageProfile, rankZone }` |
| **`sharpness` 字段存在性** (`match-model.ts:47`, `club-cycle.ts:92`) | **已存在**：球员对象已有 `p.sharpness`（默认 `100`），且已接入 `matchFitness(p)` | Batch 2D「荣誉饱和」直接调节现有 `p.sharpness` 恢复速度（`×0.85`），无需新建字段 |
| **升班马判定数据源** (`domestic.ts:118`) | **`s.board?.isPromoted` 不存在**；真实数据源为 **`s.world.leaguePromoted?.[s.league]`**（按 `clubId` 映射）或对比 `h.clubs[clubId].seasons[year - 1]?.league` 是否为次级联赛 | `clubEventProfile(s)` 与 Batch 1C 黑马判定统一读取 `s.world.leaguePromoted` 与历史联赛记录，**禁止读取不存在的 `s.board?.isPromoted`** |
| **替补出场/进球统计** (`heritage.ts:349`) | 结算节点含 `node.substitutes`，但 **`HistoryStats` 未单独存储替补出场数与替补进球数** | Batch 1C 的「最佳替补/超级奇兵」**明确不做**并在交付报告说明，禁止另造假数据或扩张 `HistoryStats` 元组 |
| **平衡报告基线** (`_dev/reports/`) | 已有 `baseline-balance.json`、`matched-balance.json`、`world-balance.json`、`career-balance.json`、`harness-*.json` 及 `strategies/*.json`；脚本在 `_dev/tests/{balance,balance-league,balance-match,balance-strategies,world-balance}.ts` | Batch 1B/2C/4 改动后除单测外，**必须跑并对比 `balance-match.ts` 与至少一组 `balance.ts` / `balance-strategies.ts` 报告**，确认现金、FFP、交易和联赛排名未失衡 |

---

## 2. 必读参考资料与代码入口索引

### 2.1 仓库内设计文档（先扫读相关部分）
| 文档 | 用途 |
|---|---|
| [转会与合同系统设计规格.md](file:///d:/club/docs/转会与合同系统设计规格.md) | 声望落差、卖方保护 T1/T2/T3、薪资梯度锚定、薪酬 3 档、租借/分期规则 |
| [模块五-比赛模型与平衡回放.md](file:///d:/club/docs/模块五-比赛模型与平衡回放.md) | 现有战力模型、泊松进球期望、平衡回归指标与设计边界 |
| [核心玩法重构方案-模拟经营版.md](file:///d:/club/docs/核心玩法重构方案-模拟经营版.md) | 赛季四段式、俱乐部哲学、总体模拟经营目标 |
| [体验优化与系统升级方案-2026-12-31.md](file:///d:/club/docs/体验优化与系统升级方案-2026-12-31.md) | UI 5-Tab 架构、半屏抽屉、近期交互约定 |
| `README.md` | 构建、测试与脚本总览 |

### 2.2 外部/领域参考思路（已对齐产品决策）
- **体育总监与阵型边界**（用户确认的 DeepSeek 调研结论）：
  - 主教练是阵型的直接决定者（玩家不能每场下拉改阵型）。
  - 体育总监通过「**选帅锚定偏好 + 建队提供人员支撑 + 路线冲突触发事件**」构成间接、有延迟的决策链。
  - 现实中一支球队单季阵型种类通常在 `2–4` 种（首选 + 备选池），但实际排出的不同首发 11 人组合极多（取决于深度与健康度，如 PSG 43 场 39 套、尤文 38 场 38 套）。
- **现实转会市场估值参考（Transfermarkt 口径）**：
  - 重点参考：能力指数级分布（**无硬上限**）、位置稀缺溢价（前锋/边锋 > 中场 > 后卫 > 门将）、合同剩余年限折价（合同年 ≈ 5–6 折）、黄金年龄（23–27）与 17–21 岁高潜妖人溢价、英超市场溢价、大伤/清仓折价。
- **FM 2D 比赛演播参考**：
  - 正向时间/回合状态机（球权方 → 球场区域 → 战术决策 → 对抗判定 → 事件产出 → 单源驱动解说/统计/比分/画面）。

### 2.3 核心源码文件地图
| 领域 | 文件路径 | 说明 |
|---|---|---|
| 谈判与转会 | `_dev/src/core/transfer.ts` | `demandedWage`, `negotiationMood`, `submitContractOffer`, `setNegotiationField`, `startListing`, `acceptListing` |
| 估值曲线 | `_dev/src/core/data-base.ts`, `_dev/src/world/newgen.ts`, `_dev/src/core/season.ts` | `realisticDbMarketValue`, `NEWGEN.marketValue`, `calcMarketValue` |
| 荣誉与历史馆 | `_dev/src/core/heritage.ts`, `_dev/src/ui/office.ts` | `HistoryStats`, `scoreAwardPool`, `awards`, 年度颁奖 UI |
| 阵型与排阵 | `_dev/src/core/match.ts` | `FORMATIONS_MAP`, `TACTIC_DEFAULT_FORMATION`, `TACTIC_FORMATION_POOL`, `positionProficiency`, `selectBestXI` |
| 比赛战力与比分 | `_dev/src/core/match-model.ts` | `computeSidePower`, `expectedGoals`, `simulateScore`, `incidentRates`, `playFixture`, `MATCH_GOAL_MEAN`, `MATCH_GOAL_BETA` |
| 选帅与员工 | `_dev/src/core/staff.ts` | 教练生成/展示、战术与阵型预览、换帅/续约 |
| 球探与青训 | `_dev/src/core/director.ts`, `_dev/src/core/scouting.ts`, `_dev/src/core/actions.ts` | `deliverSeniorReports`, `resolveScoutTrips`, `youthDiscoveries` |
| 截止日与竞价 | `_dev/src/core/competitions.ts`, `_dev/src/core/bidding.ts`, `_dev/src/core/window.ts` | `generateDeadlineBoard`, `openAuction`, `elapsedDeadline` |
| 事件数据与调度 | `data/events/00-schema.sql`, `01-classic.sql`, `02-stories.sql`, `_dev/src/events/director.ts`, `events-classic-a.ts`, `events-classic-b.ts`, `events.ts`, `_dev/src/core/engine.ts` | `eventDirectory`（由 `build.ts` 注入 `/*__EVENT_DB__*/`）、`spawnEvents`, `eligibleStory`, `storyWeight` |
| 比赛时间线与动画 | `_dev/src/core/broadcast.ts`, `_dev/src/ui/broadcast.ts`, `_dev/src/ui/pitch-renderer.ts`, `_dev/src/ui/broadcast.css` | `createMatchTimeline`, `branchTimeline`, `pitchRenderer` |
| UI 视图 | `_dev/src/ui/ui.ts`, `ui-views.ts`, `ui-tabs.ts`, `ui-modals.ts`, `senior.ts`, `styles.css`, `office.css` | 5-Tab UI、弹窗、竞争力面板 |
| 微信入口 | `_dev/src/wechat.ts` | 小游戏界面（共用 `pitch-renderer.ts` 和 `core/*`） |

---

## 3. 分批详细需求与验收标准

---

### Batch 1：谈判弹性成交 + 无硬上限现实身价 + 金靴/助攻王/金手套荣誉

#### 1A. 谈判软成交带与统一扣耐心规则
- **修改文件**：`_dev/src/core/transfer.ts`（并同步确认 `_dev/src/ui/ui-modals.ts` 文案一致）
- **精确规则**（记 `ratio = neg.wage / demandedWage(s, neg)`）：
  - `ratio >= 1.00`：直接通过，不扣耐心。
  - `0.95 <= ratio < 1.00`（**软成交带**）：
    - 满足以下**任意一项**即直接成交（体现现实谈判灵活度）：
      1. 签字费/经纪人佣金 `>= max(0.2, min(1.5, demandedWage(s, neg) * 0.015))`（相对周薪比例：如周薪 `€100K` 需 `≥ €1.5M`，低级别周薪 `€15K` 仅需 `≥ €0.2M`，避免绝对值 `€1.0M` 在低级别变天价）
      2. 承诺定位为 `绝对核心` 或 `常规主力`（且不低于球员期望定位）
      3. 已开启解约金条款（`releaseClause === true`）
      4. 买方球队声望显著高于球员原东家或当前声望（`effectiveClubRep(s) - sellerRep >= 600` 或续约队内忠诚/冠军情怀）
    - 若均不满足：**不直接摔门、不扣耐心**（每轮谈判限 1 次宽限，用 `neg.softGraceUsed` 标记；若仍不改条件二次硬提交则扣 1 点耐心），明确提示还差 `€XK/周` 及满足哪个条件可直接落袋。
  - `0.88 <= ratio < 0.95`：拒绝，**扣 1 点耐心**，生成贴近底线的经纪人还价草案（还价建议接近 `100%–102%` 底线，避免虚高）。
  - `ratio < 0.88`：诚意不足，**同样只扣 1 点耐心**（不要重扣 2 点），明确提示差距较大。
- **情绪条对齐**：`negotiationMood` 的颜色与文案严格对应上述 4 档（`>=100%` 必过绿、`95–99.9%` 接近可谈青、`88–94.9%` 需拉锯琥珀、`<88%` 诚意不足玫瑰红）。
- **现实情怀/荣誉折扣（与 Batch 2D 统一叠加规则）**：
  - **计算顺序**：① 基础周薪 → ② **先算荣誉溢价**（金球/金靴/世界足球先生/金童等 `+6% ~ +15%`）→ ③ **再算情怀/连冠折让**（自家青训续约/连冠球队/高凝聚力 `−3% ~ −6%`）。
  - **净效果硬封顶**：`(荣誉溢价 + 情怀折让)` 合并后的净修正 **严格限制在 `[-10%, +10%]`**，彻底杜绝「刚拿金球反而更便宜」或「溢价叠加爆炸」。
  - **UI 透明展示**：球员详情与谈判弹窗中明示拆解：`基础周薪 €XK + 荣誉溢价 €YK − 情怀折让 €ZK = 最终期望 €WK`。

#### 1B. 移除硬上限，构建现实多因子估值模型
- **修改文件**：`_dev/src/core/data-base.ts`, `_dev/src/world/newgen.ts`, `_dev/src/core/season.ts`（确保 `calcMarketValue` 与数据库解包使用同一套逻辑）
- **前置约束**：Batch 3 新增事件（尤其战术分歧、荣誉纠纷、老将饱和等）**必须直接引用 Batch 2 已落地且经测试确认的真实字段**，严禁假设尚未实现的数据结构。
- **要求**：
  - **彻底移除 `Math.min(180, ...)` 硬上限**！如果游戏中诞生了 20 岁 95/99 的划时代妖人或巅峰连冠金球先生，估值可以自然突破 €200M+。
  - 统一实现多因子公式（建议抽象可复用规则，注意 `data-base.ts` 加载顺序先于 `newgen.ts`）：
    1. **能力指数曲线（无封顶）**：参考锚点（25–27 岁、合同 ≥3 年、中场基准）：
       - Ab `70` ≈ €6–12M
       - Ab `75` ≈ €15–22M
       - Ab `80` ≈ €30–40M
       - Ab `85` ≈ €55–70M
       - Ab `90` ≈ €95–120M
       - Ab `94–96` ≈ €140–190M
       - Ab `97–99` 自然延伸至 €200M+
    2. **位置稀缺系数**：
       - `前锋` / `边锋`：`×1.12`
       - `中场`：`×1.05`
       - `后腰` / `中卫` / `边后卫`：`×0.95`
       - `门将`：`×0.78`
    3. **合同剩余年限折价（明确区分 `market_value_m` 与 `transferFee` 两个概念）**：
       - `>= 3` 年：`×1.00`
       - `2` 年：`×0.88`
       - `1` 年（合同年）：`×0.58`
       - `0` 年（自由身）：**`calcMarketValue(p)` / `market_value_m` 保留市场参考价**（按能力/年龄/位置计算的基准参考值，用于球员榜单、资产统计、自由身估值参考），而 **`transferFee`（转会费 / 要价 `asking_fee_m`）严格为 `0`**；传递 `contract_years` 可选参数，旧调用不传时按 `>=3` 年即 `×1.0` 兼容。
    4. **年龄与潜力曲线**：
       - 17–21 岁高潜兑现期享合理溢价，但普通/中等潜力青训保持低价（**必须继续满足 `test-engine.ts` 第 890–910 行的青训防套利断言**！）。
       - 23–27 岁黄金期 `×1.00–1.05`；28–30 岁逐步回落；31–32 岁明显折价；33+ 大幅折价。
    5. **额外现实修正**（可选传入上下文）：近期金球/金靴/金童荣誉溢价（`+8% ~ +15%`）、重伤/长期挂牌折价、英超市场轻微溢价。

#### 1C. 补全现实足坛完整荣誉体系（个人 + 联赛 + 团队 + 总监）
- **修改文件**：`_dev/src/core/heritage.ts`, `_dev/src/ui/office.ts`（以及 `season.ts` / `prestige.ts` 如有声望/估值联动；若涉及杯赛记录，同步检查 `competitions.ts`）
- **现状**：`heritage.ts` 的 `HistoryStats` **已经记录了** `games`（下标 0）、`goals`（下标 1）、`assists`（下标 2）、`youngest`（下标 3）、`clean`（下标 8）、`positions`（下标 9）、`leagueGames`（下标 10）；`h.awards[year]` 已有 `gold`（金球奖）、`youth`（金童奖）、`director`（最佳总监）和年度最佳阵容。
- **要求补全以下现实荣誉**（统一归入 `h.awards[year]` 及俱乐部/个人荣誉档案，兼顾轻量化存储、兼容旧存档缺少新字段时不报错）：
  1. **世界级个人年度荣誉**：
     - **金球奖** `gold`（已有）
     - **金球奖前三（领奖台）** `goldPodium`（冠军/亚军/季军，提升赛季末悬念与故事感）
     - **世界足球先生（年度最佳球员）** `worldBest`（偏联赛+欧战硬表现与团队荣誉权重，与金球奖适度区分）
     - **金童奖** `youth`（已有，U21 年度最佳新星）
     - **欧洲金靴奖** `europeanGoldenBoot`（跨联赛进球折算，参考五大联赛权重高于低级别联赛）
     - **雅辛奖 / 年度最佳门将（金手套）** `goldenGlove`（按零封数 + 丢球控制 + 出场门槛评选）
     - **年度助攻王（组织核心奖）** `playmaker`（单季助攻最高）
     - **年度最佳新人（U23 突破奖）** `breakthrough`（覆盖 21–23 岁爆发新星，补齐金童之外的成长期）
     - **最佳老将 / 常青树奖** `veteran`（32+ 岁高出场与高贡献球员）
     - **年度最佳主教练** `coachOfYear`（由战绩超预期、夺冠与战术表现评选）
     - **年度最佳总监** `director`（已有）
     - **年度最佳 4-3-3 阵容** `eleven`（已有，后续 Batch 2 可按最佳阵容位置真实动态展示）
     - **最佳替补 / 超级奇兵**：**本次不做**（已核实 `heritage.ts` 的 `HistoryStats` 未单独存储替补出场与替补进球，按真实性原则跳过，并在交付报告中显式说明）。
  2. **各联赛专属荣誉**（每座联赛独立结算 `byLeague[league]`）：
     - **联赛射手王（金靴）** `goldenBoot`
     - **联赛助攻王** `assistKing`
     - **联赛金手套（零封王）** `cleanSheetKing`
     - **联赛 MVP（最佳球员）** `leagueMvp`
     - **联赛最佳年轻球员** `leagueYoung`
     - **联赛最佳主帅** `leagueCoach`
  3. **俱乐部团队荣誉与里程碑（历史馆陈列柜）**：
     - **联赛冠军**（已有 `h.champions`）
     - **国内杯赛冠军**（与 `domesticCup` 结算打通）
     - **欧冠 / 洲际冠军**（与欧战杯赛结算打通）
     - **三冠王 / 双冠王**（同赛季达成自动点亮稀有成就徽章）
     - **不败冠军 / 百分夺冠 / 联赛连冠（三连冠/五连冠）**（自动里程碑标记）
     - **黑马奇迹奖 / 升级冠军**（低级别升级或排名远超赛季初预期时颁发）
  4. **体育总监个人荣誉（跨队生涯继承）**：
     - **年度最佳总监**（已有）
     - **点石成金 / 最佳引援操作**（当季新援表现或转会增值最高）
     - **年度最佳卖人 / 理财大师**（低买高卖净利润王）
     - **青训摇篮奖**（本季自家青训出场/提拔/套现综合最高）
     - **忠魂 / 传奇总监勋章**（同一俱乐部执教达 3/5 季且战绩达标）
  5. **UI 与数值联动要求**：
     - 在 `总监办公室 → 历史馆 → 年度颁奖` 分区清晰展示：**世界个人大奖（含金球前三）**、**各联赛榜单（支持按联赛切换）**、**总监与球队荣誉**、**年度最佳阵容**，移动端窄屏不撑爆、无滚动锁死。
     - **数据真实性红线**：所有奖项优先从真实累计的比赛统计评选，**不得凭空伪造假数据**；若某个维度当前赛季暂无记录（如旧档），显示「暂无评选记录」。
     - **现实联动**：获世界级大奖/联赛金靴/MVP 的球员下季声望与市场身价获得小幅合理溢价（`+6% ~ +15%`，与 1B 估值模型衔接，注意避免重复叠加）；获奖后写入俱乐部/个人记忆，供媒体、谈判、董事会年度复盘引用。

#### 1D. 球员数据榜单（像联赛积分榜一样的排行榜 UI）
- **修改文件**：`_dev/src/core/heritage.ts`, `_dev/src/ui/office.ts`, `_dev/src/ui/ui-tabs.ts`（在「更多 → 联赛积分榜」旁边或顶部子 Tab 增加「球员榜」入口，以及「总监办公室 → 历史馆 / 联赛」中同步提供入口）
- **数据源**：直接读取 `heritage.ts` 中已有的真实 `HistoryStats`（`games` 出场、`goals` 进球、`assists` 助攻、`clean` 零封、`leagueGames` 联赛出场），**不得凭空伪造假数据**；若旧档缺少某赛季数据，显示空状态说明。
- **榜单类型（支持 Tab 一键切换，复用 `.standings-table` 样式与 `flex-shrink: 0` 可滑动容器）**：
  1. **射手榜**（进球 ↓，同分看场均进球 / 出场少者优先）
  2. **助攻榜**（助攻 ↓）
  3. **制造进球榜（G+A）**（进球 + 助攻 ↓）
  4. **零封榜（门将）**（零封 ↓，仅展示门将）
  5. **出场榜 / 常青榜**（出场 ↓，附进球/助攻/零封概览）
- **筛选与交互**：
  - 支持 **按范围切换**：「本联赛 / 全部联赛」+「本赛季 / 历史累计（队史或全球）」。
  - 表格列紧凑适配手机端（`# | 球员 | 球队 | 场 | 球/助/零封 | 场均`），支持 **点击球员行查看球员详情/档案**，本队球员高亮底色（复用 `.standings-table tr.me` 语义）。
  - 明确限制默认展示前 20–30 名（可展开更多），避免长列表拖慢渲染或撑大微信包体；同时确认 `.standings-card` 在手机端可顺畅上下滑动不锁死。

#### Batch 1 验收标准
- `npm run build` 零错误。
- 新增/更新测试覆盖：
  - 谈判 `>=100%`、`95–99.9%`（满足条件直签 vs 一次宽限不扣耐心）、`88–94.9%`（扣 1）、`<88%`（扣 1）全分支；以及「先荣誉溢价、再情怀折让、净修正封顶 `[-10%, +10%]`」与 UI 拆解展示。
  - 无硬上限估值测试：Ab 97–99 超越 €180M；同能力前锋 > 门将；合同年明显折价；普通青训低价、超级妖人高价。
  - 年度颁奖正确产出完整荣誉体系（金球前三、世界足球先生、欧洲金靴、雅辛奖/金手套、助攻王、U23 突破奖、最佳老将、最佳主帅、各联赛奖项、团队里程碑与总监荣誉），兼容旧档不报错，且所有奖项均源自真实比赛统计无假数据。
  - 球员数据榜单（射手/助攻/制造进球/零封/出场）排序准确、按联赛/赛季切换正确、本队球员高亮、与年度金靴/助攻王/金手套第一名完全一致。
- **已核实的调用点与一致性**：`swapFitInfo`（`transfer.ts:288`）、解约金（`transfer.ts:1460/1700`、`engine.ts:91`）、`loan.ts:473`、`academy.ts:569`、`universe.ts:162/298`、`world.ts:233/511`、`network.ts:183` 必须全部通过同一套 `market_value_m` / `calcMarketValue` 口径。若 `calcMarketValue` 新增可选参数 `(p)` 读取 `position` 与 `contract_years`，需确保旧调用和新生代同样受益且无 NaN。
- **财政杠杆核对**：因为新公式是**压低虚高身价**而非普遍通胀，现有杠杆收益（如球场冠名 +€25M）保持不变即可，不必同步通胀，避免造成无谓的财务失衡。
- 回归测试通过：`test-engine.ts`、`test-career.ts`、`test-transfer-fm.ts`、`test-bid-rules.ts`、`test-prestige.ts`、`test-market-continuity.ts`，并抽跑 `balance.ts` 对比现金/FFP/交易量指标与 `_dev/reports/baseline-balance.json` 的变化趋势。

---

### Batch 2：12 套阵型延迟决策链 + 总监 8 维竞争力体检卡 + 胜率曲线校准

#### 2A. 扩充至 12 套阵型 & 「选帅 → 建队 → 路线冲突」决策链
- **修改文件**：`_dev/src/core/match.ts`, `_dev/src/core/staff.ts`, `_dev/src/core/engine.ts`, `_dev/src/ui/ui-modals.ts`, `_dev/src/ui/ui-tabs.ts`（如需）
- **扩充阵型库（7 → 12 套，严格使用 `match.ts` 现有 `SLOT_BASE` 键：`GK/CB/FB/WB/DM/CM/AM/W/WM/ST`）**：
  - 保留现有 7 套：`4-3-3`、`4-2-3-1`、`4-1-4-1`、`4-4-2`、`3-5-2`、`3-4-3`、`5-3-2`
  - **新增 5 套完整定义**：
    | 阵型 | `slots`（11 人） | `rows`（前→后） | 所属 `TACTIC_FORMATION_POOL` |
    |---|---|---|---|
    | `4-2-2-2` | `[GK, CB, CB, FB, FB, DM, DM, AM, AM, ST, ST]` | `l-2(9,10) / l-2(7,8) / l-2(5,6) / l-4(3,1,2,4) / l-1(0)` | `高位逼抢`, `快速防反` |
    | `4-3-1-2` | `[GK, CB, CB, FB, FB, DM, CM, CM, AM, ST, ST]` | `l-2(9,10) / l-1(8) / l-3(6,5,7) / l-4(3,1,2,4) / l-1(0)` | `传控渗透`, `快速防反` |
    | `4-3-2-1` | `[GK, CB, CB, FB, FB, DM, CM, CM, AM, AM, ST]` | `l-1(10) / l-2(8,9) / l-3(6,5,7) / l-4(3,1,2,4) / l-1(0)` | `传控渗透`, `高位逼抢` |
    | `3-4-1-2` | `[GK, CB, CB, CB, WB, WB, DM, CM, AM, ST, ST]` | `l-2(9,10) / l-1(8) / l-4(4,6,7,5) / l-3(1,2,3) / l-1(0)` | `三中卫翼卫`, `传控渗透` |
    | `5-4-1` | `[GK, CB, CB, CB, WB, WB, WM, DM, CM, WM, ST]` | `l-1(10) / l-4(6,7,8,9) / l-5(4,1,2,3,5) / l-1(0)` | `快速防反`, `三中卫翼卫` |
  - **少一人（红牌）压缩规则**：优先保留 `GK` 与至少 3 名后卫，按以下明确顺序移出 1 个前场/边路槽位（绝不补回第 11 人）：先移出 `AM`（若有 2 名取右侧）→ 否则移出 `W / WM` → 否则移出第 2 名 `ST` → 否则移出第 3 名 `CM`。**压缩后保留原阵型结构并标记该槽位为空槽**（`player = null`），其余在场球员按现有 `rows` 微幅向中路收拢保持防线紧凑（`selectBestXI` 与 Batch 4 2D 渲染共用同一空槽标记，不强行跳换到另一套阵型）。
  - **2A 阶段画布与锚点职责**：Batch 2A 中新增 5 套阵型的**阵容战术板/阵型网格 UI** 直接由 `rows` 渲染并验收不重叠；`pitch-renderer.ts` 在 2A 阶段先复用 `rows` 行列自动计算简化 2D 锚点，完整战术动态跑位与动作锚点统一在 **Batch 4** 升级。
  - **旧存档主帅偏好池策略**：旧存档主教练的 `formation` 保持不变，且**其既有 `formationPool`（若已冻结）保持不变**，新 5 套阵型仅对新生成的教练/新开档默认开放进入 `TACTIC_FORMATION_POOL`，避免旧存档教练战术突然漂移。
  - **主帅自动切换备选阵型阈值**：当首选阵型在 `selectBestXI` 中出现空缺（`< 11` 人）或位置客串惩罚 `<= -4.5` 且偏好池内某备选阵型惩罚至少减轻 `2.0` 分时，主帅自动切至该备选阵型并记录简报提示。
- **主帅决定阵型，总监间接影响**：
  - 玩家**不增加**「每场手动切阵型」下拉菜单。
  - **选帅弹窗/卡片展示「等级 + 匹配度区间 + 2–3 个主要缺口位置」**（例如：`班底契合：中（约 70%–80%）· 缺中卫/翼卫`），既保留决策信息量，又避免精确百分比导致玩家唯匹配度选帅忽略能力/性格/薪资；**精确匹配度 `%` 与精确客串折损分仅在 2B 体检卡中展示**。
  - 统计并展示 **本赛季已使用不同首发 11 人组合数** 与 **使用过的阵型种类数**（贴合现实数据感）。
- **「战术路线分歧」冲突机制**：
  - 当总监在最近 1–2 个转会窗的引援明显偏向与主帅阵型冲突的位置/风格（例如：主帅打三中卫而总监连续高价买纯边后卫且不补中卫；或买进大量不适配 `coach.tactic` 的主力），累积 `tacticalDivergence` 分歧值。
  - 达到阈值后触发专属**「战术分歧」事件**（提供：沟通妥协让主帅微调阵型 / 承诺下窗按主帅要求补齐 / 强硬施压但关系与更衣室震荡 / 解雇换帅）。

#### 2B. 体育总监视角「争冠竞争力体检卡」（8 大可观测维度）
- **核心思路**：不凭空乱加分，把**总监真正能掌控的 8 个维度**透明化、可诊断、可直达操作：
  1. **阵容硬实力与结构**（`xiBase` + `benchBonus` + `posPenalty` 客串/空缺 + 黄金年龄段占比）
  2. **战术体系匹配度**（`fit` + 主帅阵型×班底匹配度）
  3. **主帅权威与协同**（主帅能力 + 关系/话语权 + 换帅磨合期）
  4. **医疗、体能与负荷**（医疗等级 + `wear` 体能损耗 + 伤病人数）
  5. **合同安全与薪资公平**（合同年核心数 + 薪资帽占率 + 锚定风险）
  6. **更衣室生态与领袖**（`locker` + 承诺兑现率 + 队长/派系风险）
  7. **俱乐部设施、财政杠杆与外部保障**（训练基地 + 看台/主场 `venue` + FFP 安全边际 + **财政杠杆使用程度与未来现金流/偿债压力**）
  8. **位置冗余、互换储备与梯队输血**（中轴线 GK/CB/DM 是否单点依赖 + **可用于互换折抵的边缘/溢价资产** + U21/外租储备）
- **UI 要求**（适配手机端暖砂森绿风格，放在总览或阵容页折叠/入口卡）：
  - 直接给出 **「当前拉分短板 Top 3」**（精确到损失多少战力/风险分），每一项配一个一键跳转按钮（去市场补人 / 升级医疗 / 去续约 / 去安抚 / 去治理换帅）。
  - 可在赛前/阵容页查看**「本场/当前球队战力构成明细」**，让总监每次引援、续约、升设施、安抚更衣室都能立刻看到对应条目变化。

#### 2C. 胜率曲线校准（解决「强 +10 战力依然感觉纯靠掷骰」）
- **修改文件**：`_dev/src/core/match-model.ts`（并同步检查并更新 `_dev/tests/test-sim-overhaul.ts` 中写死旧 `0.032` 的断言）
- **当前实测基线**（`MATCH_GOAL_MEAN = 1.32, MATCH_GOAL_BETA = 0.032`）：
  - `gap = +5` → 胜率 `47.1%` / 平 `25.3%` / 负 `27.6%`
  - `gap = +10` → 胜率 `57.6%` / 平 `22.8%` / 负 `19.6%`
  - `gap = +15` → 胜率 `67.7%` / 平 `19.2%` / 负 `13.1%`
- **建议调整**：
  - 将 `MATCH_GOAL_BETA` 由 `0.032` 微调至 **`0.040 ~ 0.042`**（运行 `node _dev/tests/balance-match.ts` 实测校准）：
    - 目标参考：`gap = +5` 胜率约 `~51–53%`；`gap = +10` 胜率约 `~64–67%`；`gap = +15` 胜率约 `~76–79%`；`gap = 0` 仍保持 `~37% / 26% / 37%`；爆冷仍真实存在但不至于强队无端常年翻车。
  - **与连冠概率约束联动**：调整 `BETA` 后必须同步跑 10 季回归；若顶级豪门连冠概率超标（`> 85%`），优先通过**欧战消耗、密集赛程轮换、卫冕被针对与财务/薪资压力**补偿平衡，而非简单回调 `BETA`。
  - **同时复核 `directives.ts`**：保持真实取舍，不做过度数值膨胀。

#### 2D. 荣耀影响系统（「荣耀账本 → 士气 / 声望 / 压力」正负双向修正）
- **核心原则**：荣耀**不直接给球员永久加能力值**，而是作为一套**有正有负、有延迟、有代价**的心理与外部环境修正系统，衔接 Batch 1C 的完整荣誉账本。
- **修改文件**：`_dev/src/core/heritage.ts`, `_dev/src/core/match-model.ts`, `_dev/src/core/prestige.ts`, `_dev/src/core/transfer.ts`（并同步在 2B 竞争力体检卡中透明展示）
- **避免与现有逻辑重复叠加**：`match-model.ts` 的 `leaguePressure` 已有 `targeted`（卫冕冠军被针对 `0.018–0.025`）和 `resilience`（抗压）。本项应**整合复用并扩展**，不要重复扣两次卫冕惩罚！
- **三层落地结构**：
  1. **荣耀账本**（复用 `heritage.ts`）：
     - 俱乐部荣誉：联赛冠军、国内杯赛、欧冠/洲际、连冠次数、连续欧战资格、经营里程碑。
     - 个人荣誉：球员生涯持有的金球/世界足球先生/金靴/金手套/金童/最佳阵容标记（紧凑数组或位掩码，控制存档体积）。
  2. **士气与心理修正（分场景生效，给出参考默认常数与可调区间）**：
     - **冠军经验 / 赢家文化（正向）**：统计首发及核心中曾获顶级联赛/欧冠冠军或金球/金靴的球员数 `nChamp`：
       - 默认：`nChamp >= 3` 触发（`+0.04` 抗压缓冲，每多 1 人 `+0.015`，封顶 `+0.10`）；仅在**关键战/决赛/德比/逆风球**影响 `resilience`（降低负向动量折损）与 `composure`（提升点球/绝杀稳定性）。
     - **荣誉饱和（负向）**：`age >= 30` 且个人顶级冠军数 `>= 2` 且高薪（队内前 5）的功勋老将标记为「荣誉饱和倾向」：
       - 默认：锐利度 `sharpness` 恢复速度 `×0.85`、连胜期动力微降（单人最多 `−0.01` 折算进 `motivation` 团队项，总负向封顶 `−0.03`）；通过轮换、续约激励或换代可化解。
     - **卫冕与期望压力（负向）**：卫冕冠军/高声望豪门在联赛被所有对手针对（**直接整合进现有 `targeted`**，不再重复扣分），且董事会与看台容忍度收紧——连败/低谷更快触发信任危机。
     - **个人荣誉纠纷（事件联动）**：多名巨星竞争金球/核心地位/点球权时，可触发更衣室摩擦事件（衔接 Batch 3）。
  3. **声望与市场环境修正**：
     - **正向**：俱乐部声望与荣誉抬升引援意愿（`transferWillingness`）、青训吸引力与赞助报价上限。
     - **负向代价**：俱乐部声望与荣誉抬升引援意愿，但高荣誉球员续约工资要求上升（**严格遵循 Batch 1A 叠加规则：先算荣誉溢价、再算情怀折让，净修正封顶 `[-10%, +10%]`**）、更容易被其他豪门盯上挖角、赞助对赌目标同步抬高、成功体系更容易被对手针对研究。
- **可观测性**：在 2B「争冠竞争力体检卡」与球员详情卡中直接标明荣耀带来的正向标签（如 `赢家心态 · 关键战更稳`）和负向风险标签（如 `卫冕被针对` / `荣誉饱和倾向`）。

#### Batch 2 验收标准
- `npm run build` 零错误。
- 新增 5 套阵型在 `selectBestXI`、位置熟练度、选帅预览与 UI 阵型画布均能正常渲染不重叠。
- 竞争力体检卡数据与 `computeSidePower` 实际值严格一致，无虚假加分。
- 荣耀影响系统正负双向生效（冠军经验提升关键战/点球稳定性、荣誉饱和老将动力下降、卫冕被针对与现有 `targeted` 不重复扣分、高荣誉核心续约/挖角压力上升）。
- 跑通 `balance-match.ts` 并附调整前后的胜平负分布对比表；抽跑 `balance-strategies.ts` 确认主动经营策略仍稳定优于消极策略；通过 `test-sim-overhaul.ts`、`test-match-fixes.ts`、`test-club-fixes.ts`、`test-promotion.ts`。

---

### Batch 3：事件库从 100 条扩展至 300 条 + 俱乐部画像差异化

#### 3.1 现状与问题
- `data/events/01-classic.sql` + `02-stories.sql` 当前共 **100 条**（31 经典 + 69 剧情/后续），**0 条**绑定俱乐部/联赛/老板原型。
- 同一支球队在 1–2 个赛季内就会把高权重通用事件刷循环；不同球队体验高度雷同。

#### 3.2 Schema 与打包约束
- 严格遵循 `data/events/00-schema.sql`（若需新增 `club_tags` / `league_tags` / `archetype_tags` 等过滤字段，必须保持向后兼容、同步更新 `build.ts` 与 `_dev/src/events/director.ts` 的校验与读取逻辑）。
- 注意 `event_effect` 的 CHECK 约束：`stat IN ('现金','财务','关系','战力','信任','氛围')` 且 `abs(delta)<=15`（`战力` `<=5`）——**尽量用「状态/短期 buff/财务/关系/氛围/真实球员伤病或成长」产生有来源的反馈，少用永久硬加战力**！
- **微信分包体积预警**：新增 200 条事件文本务必精炼紧凑（**预估新增 `~200–380 KB`**），构建后确认 `season/play.js` 仍低于 `3584 KB` 告警线（当前 `1724 KB`，余量充足）；另注：**事件层文案触及联赛经营/PSR 等话题不等于重构经营主线系统**，后者仍按 0.2/5.4 节另立专题。

#### 3.3 新增 200 条事件的内容包规划
拆分为清晰的新 SQL 文件（如 `data/events/03-league-club.sql`、`04-director-life.sql`、`05-tactics-positive.sql`），或按模块合理组织：
1. **通用足球经营与更衣室（+60 条）**：训练突破/碰撞、更衣室小团体、老将传帮带、国家队征召与 FIFA 病毒、冬歇集训方案、场地草皮天气、替补索要时间、门将位置竞争等。
2. **俱乐部处境专属（+45 条）**：
   - 争冠/豪门（卫冕被针对、欧战双线、巨星商业活动、金球公关）
   - 欧战中游/黑马（核心被豪门挖角、赞助商升级、阵容深度考验）
   - 保级/下游（保级悬赏、客场死磕、主力解约金防挖）
   - 升班马（顶级联赛节奏阵痛、球场设施达标改造）
3. **联赛生态专属（+35 条）**：英超（PSR/圣诞魔鬼赛程/天价转播）、西甲（违约金/主席大选/舆论战）、德甲（50+1/会员大会/青训造血）、意甲（免签老将/税收优惠/旧将情怀）、法甲（妖人超市/卫星合作）、中超（外援政策/资金监管/本土化要求）。
4. **老板原型与董事会政治（+25 条）**：石油豪门加码标王、美资数据派干预引援、会员制选票压力、紧缩派砍预算、空降顾问与董事会站队。
5. **人物关系、经纪人与青训（+20 条）**：经纪人绑架转会、核心互争队长袖标、旧将情怀回归、年轻新星膨胀/夜店风波、球探挖宝后续、青训跳级爆发。
6. **战术分歧、荣誉纠纷与真实正向事件（+15 条）**：与 Batch 2A 联动的「阵型/建队路线分歧」事件组、与 Batch 2D 联动的金球/金靴竞争纠纷与老将荣誉饱和事件、运动科学恢复突破、对手内讧窗口、当地商界追加激励、球迷自发助威潮。

#### 3.4 调度去重、`clubEventProfile(s)` 分档阈值与多样化算法
- **修改文件**：`_dev/src/events/director.ts`, `_dev/src/core/engine.ts`
- **`clubEventProfile(s)` 明确分档阈值**（纯函数、不落盘）：
  - `league`：直接使用 `s.league`；
  - `repTier`（基于 `effectiveClubRep(s)`）：`>= 8100` → `giant`（豪门），`7000–8099` → `euro`（欧战劲旅），`6000–6999` → `mid`（中游），`< 6000` → `relegation`（保级/低级别）；若是升班马（读取 `Boolean(s.world?.leaguePromoted?.[s.league]?.[s.clubId])` 或确认上季来自次级联赛，**不读不存在的 `s.board?.isPromoted`**）另标 `promoted: true`；
  - `archetype`：直接复用 `ownerArchetypeId(s)`；
  - `ageProfile`（一线队主力前 16 人平均年龄）：`< 24.5` → `young`（年轻化），`24.5–27.5` → `balanced`（均衡），`> 27.5` → `aging`（老化）；
  - `rankZone`（当前排名 `s.rank` 或上季排名）：`<= 2` → `title`（争冠），`3–6` → `europe`（欧战），`7–14` → `mid`（中游），`>= 15` → `relegation`（保级）。
- **前置约束**：Batch 3 新增事件（尤其战术分歧、荣誉纠纷、老将饱和等）**必须直接引用 Batch 2 已落地且经测试确认的真实字段**，严禁假设尚未实现的数据结构。
- **要求**：
  - 引入**俱乐部画像匹配加权**：符合当前联赛、俱乐部声望档位（豪门/中游/保级/升班马）、老板原型、阵容年龄结构的事件权重显著上升（`×1.8 ~ ×3.0`），不符的硬过滤或极低权。
  - 引入**动态跨季衰减 + 保底权重（严禁小池子变空）**：
    - 同一生涯内已触发过的事件，按 `poolSize`（该画像下当前可触发池大小）动态衰减：`factor = max(floor, baseDecay ** count)`；
    - **保底权重**：通用池（`> 30` 条）保底 `×0.05`；小池子（如老板原型/联赛专属 `≤ 30` 条）第 1 次后 `×0.35`、第 2 次及以后保底 `×0.20`，**绝不归零**，确保第 3 季及以后事件密度不塌陷。
  - 所有引用外部/市场目标的事件尽量动态绑定真实球员或市场池，**消除硬编码 `mkt_01` 兜底依赖**。

#### Batch 3 验收标准
- 总事件数达到 **300 条**（通过自动化脚本校验：无重复 ID/no、无缺选项/缺文案、无非法占位符、每个事件至少 2 个可执行选项）。
- 写一段多样性模拟验证：用 3 支不同球队（如曼城 / 布莱顿 / 中超球队）各跑 3 个赛季，输出「总触发去重事件数」「单队重复率」「跨队重合率」与「俱乐部特色事件占比」，量化验收目标：
  - **单队重复率**比扩库前基线下降 `>= 30%`；
  - **跨队重合率**比扩库前基线下降 `>= 25%`；
  - **符合本队画像的专属事件触发占比** `>= 30%`；
  - **第 3 季事件密度** `>= 第 1 季 80%`。
- `npm run build` 通过且微信 `season` 分包 `< 3584 KB` 告警线。

---

### Batch 4：正向状态机 FM 2D 比赛推演引擎

#### 4.1 要解决的本质问题
当前 `_dev/src/core/broadcast.ts` 是**倒推式模板**：先由 `simulateScore()` 一次性骰出最终比分，再把进球/红牌/射门随机撒到 1–90 分钟，`pitch-renderer.ts` 只做每分钟的视觉示意动画。

#### 4.2 目标架构：正向推演引擎（Forward Match Simulation）
1. **单源数据流**：
   `双方实时属性 & 阵型 & 战术` → **逐回合状态机推演（Forward Engine）** → `MatchTimeline（含真实传球/推进/抢断/犯规/射门/扑救/进球/换人序列）` → 同时驱动：
   - 实时文字解说
   - 实时技术统计（控球、射门、射正、xG、角球/犯规、黄红牌、扑救）
   - 最终比分与球员个人数据（进球、助攻、零封、评分）
   - **2D 球场每一帧的真实球员跑位与球体轨迹**
2. **必须接入的真实维度**：
   - **12 套阵型真实锚点**：`4-3-3`、`3-5-2`、`5-4-1`、`4-2-3-1`、`4-3-1-2` 等在 2D 球场上有清晰可辨的站位与宽度差异。
   - **战术风格参数化**：
     - `高位逼抢`：前场抢断率↑、压上高度↑、防线身后反击风险↑、体能消耗↑
     - `传控渗透`：控球推进连续传球↑、中路直塞渗透↑、节奏较慢
     - `边路传中`：边路突破与传中次数↑、角球/头球抢点占比↑
     - `快速防反`：阵型回收深度↑、断球后长传直塞打身后频率↑
     - `三中卫翼卫`：边路覆盖宽度大、翼卫插上助攻频率↑
   - **球员个体对抗**：
     - 后场出球受「后卫/后腰能力 vs 对手前锋逼抢」影响（真会失误被断打单刀！）
     - 边路突破受「边锋 vs 边后卫」能力与实时体能影响
     - 射门结果受「射手能力 + 锋利度 + 体能 + 角度/距门距离 + 门将扑救能力」决定
     - 70′ 后体能下降导致回追慢、战术犯规染黄、拉伤概率真实上升
   - **实时临场态势**：
     - 领先方 75′ 后适度收缩保护比分；落后方压上强攻（既可能绝平绝杀，也可能被打空门反击）。
     - 少一人（红牌）后真实少一个槽位并自动压缩阵型。
     - **中场决策真实生效**：总监中场选择（重奖/保护/公关）或换人后，**从第 46 分钟起以更新后的状态与人员正向续推下半场**！
3. **确定性、性能与回放**：
   - 全程使用 `NEWGEN.stream(seed)` 确定性伪随机，**绝不调用 `Math.random()`**。
   - 90 分钟完整推演在内存中耗时 `< 5ms`，支持快速跳过、1×/2×/4× 倍速、暂停、存档恢复、历史回放。
   - **统计口径与状态机边界定义（严格无歧义）**：
     - `射门 (shots)` = `进球 (goal)` + `扑救 (save)` + `偏出/高出 (miss/shot)` + `击中门框 (post)` + `被封堵 (blocked)`；**越位吹停 (`offside`) 不计入射门**；
     - `射正 (target)` = `进球 (goal)` + `对方门将扑救 (save)`（判定规则：**只要门将触球并改变了射门轨迹即计 `save`**——含扑出底线判角球、托出横梁、脱手后被后卫解围；**若门将未触球、后卫直接封堵则计 `blocked` 而非 `save`**）；
     - **不计入射正**：偏出/高出（`miss` / `shot`）、击中门框弹出（`post`，但计入 `shots`）、后卫封堵（`blocked`，但计入 `shots`）、越位吹停（`offside`）；
     - **折射与乌龙/补射**：射门被后卫封堵后**折射入网**计为 `goal`（+`target` +`shots`，取消原 `blocked`）；击中门框后补射进球时，**立柱那脚计 `shots`（不计 `target`），补射计独立新射门回合**；点球被扑计 `save` + 对方 `target` + `shots`；
     - **红牌/换人/伤停补时**：红牌立即减少 1 个场上槽位并触发阵型压缩；换人与伤退仅能替换仍在场且未吃红牌的球员；上下半场各计算真实伤停补时（上半场 `1–3′`、下半场 `2–6′`，随红牌/伤退/进球/换人微增）。
     - 同步确保 **射正 === 进球 + 对方扑救** 等统计恒等式在所有边界情况下成立！
4. **2D 画面细节升级（`_dev/src/ui/pitch-renderer.ts`）**：
   - 直接读取推演产出的每个动作节点（起始球员、目标球员、动作类型 `pass/cross/through/dribble/tackle/interception/foul/shot/save/goal/clearance`、区域坐标），不再在渲染层瞎编无关联的随机传球！
   - 保持 FM2D 俯视清爽质感：虚线战术传球轨迹、弧线高空阴影、逼抢合围、门将扑救轨迹、红黄牌哨声圈、进球网窝高亮与庆祝靠拢。
   - **严格兼容微信小游戏离屏画布**（检测 `ctx.setLineDash` 等方法存在性，不直呼 `window`）。

#### Batch 4 验收标准
- `npm run build` 通过（含微信包体积达标）。
- 统计校准测试：运行 1,000+ 场模拟，验证场均总进球落在现实区间（`2.4 ~ 3.0` 球）、红牌/黄牌/扑救/点球频率合理、战力差与胜率单调正相关、弱队仍具爆冷概率、无异常超大比分失控。
- 恒等式校验：`射正 === 进球 + 对方扑救`、所有进球/助攻/红黄牌/扑救球员在该分钟必须在场、红牌后不得补回第 11 人。
- 回归测试通过：`test-match-fixes.ts`、`test-sim-overhaul.ts`、`test-wechat.ts`（含离屏画布渲染）、`balance-match.ts`。

---

## 4. 每批完成后的交付与监督检查清单

Codex 每完成一个 Batch，请在回复中附上以下 5 项，方便审查方快速验收：

1. **修改文件列表**与核心改动摘要（逐条对应本计划子项）。
2. **关键公式/数据结构变化**（如新估值系数、新阵型表、新事件分布）。
3. **构建输出**：`npm run build` 结论 + 微信各分包体积（`main / data / season / total`）+ `index.html` 体积。
4. **测试执行结果**：列出跑过的所有测试脚本及通过/失败明细；若有任何旧断言修改，逐条说明原因。
5. **待确认事项或潜在风险**（如性能、旧存档兼容性、移动端排版）。

---

## 5. 逐文件对账补遗、接口兼容契约与评审标准（实施硬约束）

### 5.1 `broadcast.ts` / `match-model.ts` / `catalog.ts` 精确调用点（已核实）
| 符号 | 精确调用点 | Batch 4 兼容要求 |
|---|---|---|
| `createMatchTimeline` | 仅 `_dev/src/core/match-model.ts:322` | 保留函数名与返回值 `MatchTimeline` 结构；为旧存档内已冻结的旧版 `timeline`（无动作节点序列 `steps/frames` 字段时）在 `pitch-renderer.ts` **保留兼容回退绘制路径**（以旧版事件驱动），确保旧档回放不报错 |
| `branchTimeline` | `_dev/src/core/match-model.ts:330`、`_dev/src/core/broadcast.ts:531` | 保留签名；中场决策后从第 46 分钟正向续推下半场，不修改上半场已播出事件 |
| `simulateScore` | `_dev/src/core/match-model.ts:314`、导出于 `_dev/src/core/engine.ts:1974` | **保留兼容导出**给 `test-sim-overhaul.ts`、快速跳过与背景联赛模拟（可作为快速引擎或由统一正向内核驱动） |
| 事件 SQL 加载器 | `_dev/tools/catalog.ts`（`build.ts:174` 调用 `require("./catalog.ts")()`） | 若新增 `club_tags` / `league_tags` / `archetype_tags` 可选字段，必须同步更新 `data/events/00-schema.sql` 与 `_dev/tools/catalog.ts` |
| 俱乐部画像现有函数 | `ownerArchetypeId`（`archetypes.ts:54`）、`ownerArchetype`（`archetypes.ts:69`）、`effectiveClubRep`（`prestige.ts:10`） | Batch 3 画像加权**直接复用这些现有函数**，不要另造平行定义 |

### 5.2 旧存档新增字段与迁移清单（不改 `journal.ts`）
所有新增状态均为**可选字段 + 读取时默认值兜底**，存入现有 `s` / `s.career` / `s.world` / `s.director` 序列化结构中（`journal.ts` 零改动）：
- `h.awards[year]`（`_dev/src/core/heritage.ts`）：保留原有 `count / gold / youth / eleven / director`；新增可选字段 `goldPodium / worldBest / europeanGoldenBoot / goldenGlove / playmaker / breakthrough / veteran / coachOfYear / byLeague / milestones / directorAwards`。其中 `byLeague[league]` 结构固定为：`{ goldenBoot, assistKing, cleanSheetKing, leagueMvp, leagueYoung, leagueCoach }`（均为可选奖项对象，旧档缺失时 UI 显示「暂无评选记录」）。
- `h.clubs[clubId].milestones`：可选数组（双冠王/三冠王/不败/百分/连冠），旧档默认为 `[]`。
- `s.career.director.personalHonors`：跨队继承的总监荣誉累计数组（最佳引援/最佳卖人/青训摇篮/传奇勋章），旧档默认为 `[]`。
- `s.director.youthDiscoveries`：青训淘金带回列表（已实装，最多 8 条），旧档默认为 `[]`。
- `s.director.recentDeadlinePids`：截止日截胡去重（已实装，最多 16 条），旧档默认为 `[]`。
- `s.director.tacticalDivergence`：总监建队 vs 主帅阵型分歧值（默认 `0`），旧档安全跳过。
- `s.director.seasonLineupKeys` & `s.director.seasonFormations`：本季去重首发组合键与阵型集合（默认 `[]`）。
- `s.negotiation.softGraceUsed`：软成交带一次宽限标记（默认 `false`）。
- **旧存档主教练阵型兼容**：已有存档 `coach.formation` **以及旧教练既有 `formationPool` 均保持不变**，新 5 套阵型仅对新生成教练/新开档默认进入 `TACTIC_FORMATION_POOL`，不改变旧教练原有偏好。
- **旧事件 100 条兼容**：未标注 `club_tags / league_tags / archetype_tags` 的旧事件默认视为「全俱乐部通用（权重 ×1.0）」，绝不因缺标签被硬过滤。

### 5.3 奖项评选单一计算源与边界细则
- **唯一计算源**：`_dev/src/core/heritage.ts` 的 `computeSeasonAwards(s, h)`（内部复用 `scoreAwardPool`）作为**唯一权威输出**；历史馆、1D 球员榜单、球员详情、谈判荣誉溢价与评选理由**全部只读该同一份输出**，严禁在其他文件各自另写一套评选逻辑。
| 奖项 | 客观判定口径（全部读取 `heritage.ts` 真实统计） |
|---|---|
| **金球奖 `gold` / 前三 `goldPodium`** | 参考权重：**个人数据表现 `50%` + 团队荣誉权重 `35%` + 球员能力基础 `15%`**（复用并微调现有 `scoreAwardPool`），输出评选理由 |
| **世界足球先生 `worldBest`** | 参考权重：**联赛效率 `45%` + 欧战/杯赛表现 `40%` + 团队冠军加成 `15%`**（与金球适度区分，更偏向硬数据效率），并附 1 句评选理由 |
| **欧洲金靴 `europeanGoldenBoot`** | 跨联赛进球折算：五大联赛（英超/西甲/德甲/意甲/法甲）`×2.0`，次级/其他联赛 `×1.5` |
| **联赛金靴 `goldenBoot` / 助攻王 `assistKing`** | 同联赛单季进球/助攻最高；同分看场均效率（出场少者优先） |
| **金手套 `goldenGlove` / `cleanSheetKing`** | 仅门将位置；最低出场门槛为 `>= max(3, Math.floor(联赛已赛轮次 * 0.4))`（防止 1 场零封蹭奖）；按零封数 ↓，同分看零封率 |
| **金童奖 `youth`** | 开季冻结年龄 `h.ages[key] < 21`（沿用现有规则） |
| **U23 突破奖 `breakthrough`** | 开季年龄 `21–23` 岁且本季综合表现最高 |
| **最佳老将 `veteran`** | 当季年龄 `>= 32` 岁且出场达标者中综合表现最高 |
| **年度最佳主帅 `coachOfYear` / `leagueCoach`** | 排名相对赛季初董事会预期超额幅度和夺冠权重 |
| **双冠王 / 三冠王 / 不败 / 百分 / 黑马** | 仅根据已结算的联赛/杯赛/欧战真实记录点亮；黑马定义为实际排名比**赛季初董事会目标排名（`s.board.target_max_rank` 或对应联赛预期名次）**高出 `>= 5` 名，或升班马首季保级且进入上半区（数据源明确已有） |

### 5.4 范围边界说明（明确不在本次 4 批内）
- **`leverage.ts` / `hearing.ts` / `rival-ai.ts` / `progression.ts` 权谋降噪与重写**、**经营主线深度重构（三柱营收/球票/设施ROI重做/四段式重排）**、**自动托管默认策略调整**，以及 **`journal.ts` 存档改动**：**本次 4 批不触碰**，「纯权谋事件占比 ≤15%」亦不在本次验收范围内；如后续单开专题再做字段级设计。
- **承诺账本（复用既有 `s.world.promises`）**：已核实 `world.ts:158-190` 使用 `{ id, name, coach_id, status: "进行中"|"兑现"|"违约"|"客观失效", settlement }` 结构。本次：
  - Batch 1A 的「定位承诺」继续使用既有 `p.role_promise` 与现有出场/承诺逻辑，不另起第二套账本；
  - Batch 2A 的「承诺下窗按主帅要求补齐」复用 `s.world.promises`（无需改动 `journal.ts`），在其既有对象 `{ id, name, coach_id, status, settlement }` 上**新增可选字段** `kind?: "recruit_fit"` 与 `targetTurn?: number`（旧档缺失时按普通既有承诺处理）。写入 `status: "进行中"`、`targetTurn: 当前转会窗 + 4`，在下一转会窗关闭时检查兑现（兑现：关系 `+6`、信任 `+2`；违约：标记 `"违约"`、关系 `−10` 并提升 `tacticalDivergence`；主帅离任自动标 `"客观失效"`）。
- **AI 俱乐部买方预算联动**：Batch 1B 移除硬上限后，须抽跑 `_dev/tests/world-balance.ts` 与 `balance.ts` 确认极高估值球员（`€200M+`）不会导致市场完全冻结（仅超巨自然只有石油/顶级豪门接盘，符合现实）。

### 5.5 事件校验脚本落点与动态绑定兜底
- **新建校验脚本**：`_dev/tools/validate-events.ts`，由 `npm run build` 或独立验收命令执行，检查全部 300 条事件：无重复 `id`/`no`、至少 2 个选项、无未替换占位符、合法 `stat` 与 `delta` 边界。
- **动态绑定失败兜底**：任何引用球员/市场目标的事件，若动态挑选失败则**跳过本次抽取并重抽下一条候选**（严禁报错或硬塞无关人物 `mkt_01`）。

### 5.6 跨模块一致性、可解释性、性能与窄屏 UI 验收
- **跨模块一致性**：
  1. `年度金靴 === 射手榜第 1`，`助攻王 === 助攻榜第 1`，`金手套 === 零封榜第 1`（同源函数产出）。
  2. `calcMarketValue` / `NEWGEN.marketValue` / `data-base.ts` 三处公式保持严格一致；`swapFitInfo`、解约金、续约、挂牌、AI 估价统一读取同一市值源。
  3. 2B 体检卡 8 维分值与 `computeSidePower` 实际输出严格对齐。
- **可解释性**：
  - 赛季末总结简要说明「本季影响战绩/排名的前 2–3 个核心维度」。
  - 金球 / 世界足球先生 / 最佳主帅 / 最佳总监等主观奖项展示简短评选理由（如 `联赛冠军 + 24球9助`）。
- **性能与窄屏预算**：
  - Batch 4：90 分钟逻辑推演 `< 5ms`；渲染帧按设备 `requestAnimationFrame` 控频，微信低端机支持「快速跳过/减少动态效果」兜底。
  - 所有新增榜单/历史馆/体检卡容器必须复用 `flex-shrink: 0` + 可纵向滚动规则，在 `375px` 窄屏下无文字竖排、无裁切锁死、不挤爆微信主导航。
- **10 季长期平衡回归指标**（在 Batch 2C / Batch 4 完成后运行 `balance.ts` / `balance-strategies.ts` / `world-balance.ts` 对比输出，禁止覆盖 `_dev/reports/` 原基线）：
  1. 主动经营策略 10 季平均排名/积分/净资产稳定优于消极策略；
  2. **顶级豪门连冠概率**（口径：**同一支球队连续 ≥ 2 季夺得联赛冠军的赛季占比**）：目标处于合理范围 **`15% ~ 55%`**（避免垄断 `> 85%` 或彻底无秩序 `< 10%`）；
  3. 升班马首季保级率合理（约 `30% ~ 65%`）；
  4. 联赛破产/重大债务危机俱乐部占比受控（约 `5% ~ 20%`）；
  5. 设施投资回本周期（ROI）约 `2.5 ~ 4.5` 季，青训体系每 `2` 季至少产出 `1` 名可轮换/有溢价新星；
  6. 第 3 季事件触发密度不低于第 1 季的 `80%`（验证动态保底衰减有效）。
- **基线与报告对比策略**：
  - **禁止直接覆盖旧基线 JSON**（`_dev/reports/baseline-balance.json`、`matched-balance.json`、`world-balance.json`）。如需留存新数据，写入 `_dev/reports/preview/` 或在交付报告中输出前后对比表。
- **新增测试文件命名约定**：
  - Batch 1：`_dev/tests/test-batch1-neg-val-awards.ts`
  - Batch 2：`_dev/tests/test-batch2-formations-director.ts`
  - Batch 3：`_dev/tests/test-batch3-events-300.ts` + `_dev/tools/validate-events.ts`
  - Batch 4：`_dev/tests/test-batch4-forward-match.ts`

---

## 6. 给 Codex 的完整实施流程提示词（推荐先对账再按批做）

### 启动提示词 A（建议第一步：只读确认当前 HEAD 基线）
> 请阅读 `docs/codex-plan.md`，先**不要改代码**：在当前 HEAD 上运行 `npm run build` 记录真实分包体积与 `index.html` 体积，再运行现有测试脚本确认当前通过基线，并核对第 1.3 节与第 5.1 节的对账表是否有新差异。输出简短基线确认后即可按 **Batch 1** 开始实施。

### 启动提示词 B（直接开始 Batch 1）
> 请完整阅读 `docs/codex-plan.md`，严格遵守第 0 节红线（不改 `_dev/src/storage/journal.ts`、保留微信小游戏兼容与分包上限、不动第 5.4 节范围外模块、不覆盖 `_dev/reports/` 原有基线 JSON）。  
> 本次**只实施 Batch 1**（1A 谈判弹性成交与统一扣耐心、1B 无硬上限现实多因子估值、1C 完整现实足坛荣誉体系、1D 球员数据榜单）。  
> 完成后创建 `_dev/tests/test-batch1-neg-val-awards.ts`，运行 `npm run build` 及 Batch 1 验收标准中的全部测试，并按第 4 节清单输出完整交付报告，等待我审查确认后再继续 Batch 2。

### 启动提示词 C（Batch 2 / 3 / 4 通用模板）
> 我已审查确认 Batch `<N-1>` 通过。请严格遵守 `docs/codex-plan.md` 第 0 节红线与第 5 节兼容契约，本次**只实施 Batch `<N>`**（对照第 3 节对应子项与第 5.6 节验收标准）。完成后创建对应的新测试文件（`test-batch<N>-*.ts`），跑通 `npm run build` 及全部要求的测试/平衡脚本，按第 4 节清单输出交付报告并等待审查确认。
