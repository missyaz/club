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

## 目录结构

| 路径 | 说明 |
| --- | --- |
| `index.html` | 可直接运行的完整游戏（构建产物） |
| `clubs_database.json` | 俱乐部、球员、主帅与制服组数据 |
| `events_database.json` | 事件参考数据 |
| `_dev/data-base.js` | 数据加载与本地开局名池 |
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
