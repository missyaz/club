/* ============================================================
 * 构建脚本：将 clubs_database.json 与 _dev/* 打包为零依赖单文件 index.html
 * 运行：node _dev/build.js
 * ============================================================ */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const clubsJson = read('clubs_database.json').trim();
JSON.parse(clubsJson); // 校验 JSON 合法性

const css = read('_dev/styles.css');
const dataJs = read('_dev/data-base.js').replace('/*__CLUBS_DB__*/ null', clubsJson);
const newgenJs = read('_dev/newgen.js');
const eventsJs = read('_dev/events.js');
const engineJs = read('_dev/engine.js');
const aiJs = read('_dev/ai.js');
const uiJs = read('_dev/ui.js');

// 安全转义 </script> 防止内联脚本截断
const safeScript = src => src.replace(/<\/script>/gi, '<\\/script>');

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="theme-color" content="#070b0d" />
  <title>足球总监模拟器 · AI 权谋经营小游戏</title>
  <style>
${css}
  </style>
</head>
<body>
  <div id="app-shell">
    <div id="phone-frame" class="phone-frame"></div>
  </div>
  <script>
(function () {
  'use strict';

  // === 1. DATA ===
${safeScript(dataJs)}

  // === 1.2 NEWGEN ===
${safeScript(newgenJs)}

  // === 1.5 EVENTS ===
${safeScript(eventsJs)}

  // === 2. ENGINE ===
${safeScript(engineJs)}

  // === 3. AI LAYER ===
${safeScript(aiJs)}

  // === 4. UI & 5. STORAGE ===
${safeScript(uiJs)}
})();
  </script>
</body>
</html>
`;

const outPath = path.join(ROOT, 'index.html');
fs.writeFileSync(outPath, html, 'utf8');
console.log(`[build] Generated ${outPath} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
