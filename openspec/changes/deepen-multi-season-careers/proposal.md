## Why

多赛季存档会反复遇到相同的危机和选项，球员的成长经历也很难影响后续剧情。让俱乐部记住每次选择，使同一名青训球员从入队到离队、重逢乃至退役都能改变玩家的决策。

## What Changes

- 将固定离线事件从 31 个扩到 100 个。可配置内容以 SQL 维护，构建时从 SQLite 装入单文件，复杂判定仍由引擎负责。
- 将 AI 历史记忆按存档保存在本地 Markdown 文件，提供目录同步和手动导入导出，按相关性读取摘要。

- P0 建立跨季履历、人物关系和承诺账本。按真实经历组合事件，跨季去重，让球员原型、背景、隐藏性格和培养投入共同决定成长。
- P1 推出赛季主线、世界环境、分支剧情和离队追踪。将每季单名青训新人改为有名额与预算约束的招新、培养及外租。
- P2 提供离线、混合、深度三档剧情模式，支持 AI 结合历史写作和自由谈判。所有结果由本地规则结算。增加传奇球员与俱乐部名人堂。
- 分阶段迁移旧档，保留单 HTML 离线玩法。通过固定种子长期模拟衡量重复、人才供给、剧情和经济变化。

## Capabilities

### New Capabilities

- `fixed-event-library` 管理固定事件内容配额、SQL 数据来源和构建验收。
- `local-ai-memory` 管理每个存档独立的 Markdown 历史文件和同步状态。

- `career-memory` 记录经历、关系、承诺、离队生涯及名人堂。
- `event-direction` 组合事件、跨季去重、安排主线与分支。
- `player-development` 生成差异化球员、球探评估及动态成长。
- `youth-pathways` 管理招新、培养资源、外租和回归。
- `ai-storytelling` 控制剧情模式、记忆选择、受限行为与自由谈判。
- `career-balance` 验证多赛季可重复性与平衡。

### Modified Capabilities

当前 openspec/specs 为空，以上均为新增规格。

## Impact

涉及 _dev/engine.ts、events.ts、newgen.ts、ai.ts、ui.ts、types.d.ts、数据配置、样式、构建顺序及 test-engine.ts。存档需要版本迁移。延用现有可选的 OpenAI 兼容接口，无需新增后端。此次仅提交规划文档，不修改运行时代码或生成物。
