# 足球总监模拟器

一款纯原生 HTML、CSS、JavaScript 实现的竖屏足球总监经营模拟器：评估并任免主帅、谈判转会与合同、管理制服组、招商拉赞助，同时应对董事会、更衣室与主帅夺权的多重压力。

## 立即开玩

直接用浏览器打开 [`index.html`](index.html) 即可，无需安装依赖或启动服务。

- 游戏进度保存在浏览器 `localStorage` 中。
- 默认使用完整的离线规则引擎；AI 接入为可选能力，API Key 只保存在当前浏览器。

## 开发

项目没有第三方构建依赖，只需要 Node.js。

```powershell
# 修改 _dev/ 下的源码或 clubs_database.json 后重建单文件
node _dev/build.js

# 运行离线回归测试
node _dev/test-engine.js
```

`_dev/build.js` 会把 `clubs_database.json` 和 `_dev/` 中的源码内联到根目录的 `index.html`，所以发布时只需要这个单文件。

### 用真实数据库重建球队资料

将 `players.json`、`fmsave-staff.json` 放在项目根目录后执行：

```powershell
node _dev/import-real-data.js
node _dev/build.js
node _dev/test-engine.js
```

导入脚本会读取两份原始数据库（球员库逐行流式解析），从真实记录重建六支球队的完整一线队名单、主帅、五位制服组成员、八个转会市场目标、四区共 64 名球探候选、378 名本队青训候选、11 名自由身老将和四位自由身教练，再写回 `clubs_database.json`。球员资料按 UID 回查原始记录：能力、潜力由原始 1–200 能力值折半映射到游戏的 1–99，周薪按千欧元/周显示，各队薪资上限按「真实周薪合计 + 原玩法薪资空间」校准，保留原有经营难度。市场要价、谈判条款与事件文案中的数值随导入数据同步生成；球探、试训和自荐老将只会一次占用一位真实候选人，池子用尽后不再生成新球员或随机拼装姓名与能力（拒绝或未签约的候选人会回到池中）。两份原始库体积较大，仅作为本地导入来源，不纳入版本库。

## 目录结构

| 路径 | 说明 |
| --- | --- |
| `index.html` | 可直接运行的完整游戏（构建产物） |
| `clubs_database.json` | 俱乐部、球员、主帅与制服组数据 |
| `_dev/import-real-data.js` | 从两份原始数据库生成 `clubs_database.json` 的流式导入脚本 |
| `events_database.json` | 事件参考数据 |
| `_dev/data-base.js` | 数据库访问辅助、球探区域与事件元数据 |
| `_dev/events.js` | 足坛事件与决策结算 |
| `_dev/engine.js` | 不依赖 DOM 的赛季、经营与谈判引擎 |
| `_dev/ai.js` | 可选的 LLM 接入与离线 AI 智囊 |
| `_dev/ui.js` | 界面渲染与本地存档 |
| `_dev/styles.css` | 界面样式 |
| `_dev/build.js` | 单文件构建脚本 |
| `_dev/test-engine.js` | 离线回归测试 |
| `code_artifact.md` | 游戏策划案 |
| `v1_1.md` | v1.1 升级重构需求 |
| `deepseek.md` | 初始开发提示词存档 |
