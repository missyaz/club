## Why

现有 12 回合生涯能完成交易和赛季审计，但巡回、引援、内部权斗与长期履历之间缺少可追踪的因果关系。按 docs/v2.md 和 docs/产品原型.html 的十屏流程补齐缺口，让玩家看到决策在后续回合和赛季产生的代价。

## What Changes

- P0 新增一线队球探，保留青少年探索，建立定向情报、隐性后果、季前巡回与战力、租借合同和更衣室权斗。调整新交易的分期 FFP 口径，保留已入账旧合同。
- P1 接入多线截止日、博斯曼竞价、卖人拒签、分级财政处罚、青训日、ROI、包厢演出及备胎泄密。
- P2 接入跨队外交、经纪人、国际大赛、总监专精、剧本、履历分享与小游戏交付。

## Capabilities

### New Capabilities

- `director-intelligence` — 现役一线队搜寻、青少年探索、单人精查、五岗谍战、三层媒体与隐性后果。
- `season-performance` — 选帅巡回、赛程战力、欧战、包厢和国际大赛。
- `transfer-contracts` — 买卖、租借、财务条款、截止日与免签。
- `club-governance` — 老板、派系、主帅权斗、赞助和财政监管。
- `football-network` — 外交、交易链、挖角、经纪人与旧将。
- `director-progression` — 剧本、引援评价、专精、履历和分享。
- `offline-distribution` — 本地 FM 数据、存档迁移、MOD 与双端交付。

### Modified Capabilities

- `event-direction` — 危机先于伏笔分配卡位，危机期禁发轻松日常。
- `youth-pathways` — 保留设施批次和培养容量，加入 T9 年度三人揭晓及外租召回代价。

## Impact

涉及 _dev/src 下 core、events、world、ui、ai 可见事实和 storage，data/events、数据导入与构建工具、双端适配和回归测试。保留单文件 H5、可选 AI 和旧存档，所有新规则可离线结算。
