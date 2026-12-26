# offline-distribution Specification

## Purpose

规定 H5 与微信小游戏的离线交付条件、数据导入规则和包体限制，保证旧存档能保留原有交易与待决事项。

## Requirements

### Requirement: 离线双端
系统 SHALL 从本地 FM 数据预处理俱乐部、球员、教练、职员与一线队球探索引，支持自定义数据 MOD。保留 H5 单文件与全离线规则，微信小游戏主包 ≤4MB、总包 ≤30MB。

#### Scenario: 断网运行
- **WHEN** 完成本地资源准备后断网
- **THEN** 两端均可开局、派遣球探、交易、完成 12 回合、保存恢复与导出头版，不依赖 AI 请求

#### Scenario: 自定义数据
- **WHEN** 导入含重复来源 ID 或不存在俱乐部的 MOD
- **THEN** 指出冲突记录并保留原库，合法数据可用于新生涯

### Requirement: 旧档兼容
系统 SHALL 保留原始 UID、余额、分期口径、待决事件、承诺、冷却、历史和 AI 模式，未记录的过往比赛不得伪造。

#### Scenario: 旧账到期
- **WHEN** 读取已全额计入 FFP 的旧分期并两次恢复同一结算节点
- **THEN** 只扣一次现金，不再扣 FFP，不补发已过巡回或青训奖励
