/* ============================================================
 * 构建脚本：将 clubs_database.json 与 _dev/* 打包为零依赖单文件 index.html
 * 运行：node _dev/build.ts
 * ============================================================ */
const fs: typeof import("node:fs") = require("node:fs");
const path: typeof import("node:path") = require("node:path");
const ts: typeof import("typescript") = require("typescript");

const ROOT = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const clubsJson = read("clubs_database.json").trim();
JSON.parse(clubsJson); // 校验 JSON 合法性

const css = read("_dev/styles.css");
const dataJs = read("_dev/data-base.ts").replace(
  "/*__CLUBS_DB__*/ null",
  clubsJson,
);
const newgenJs = read("_dev/newgen.ts");
const directory = require("./catalog.ts")();
const eventsJs = [
  "world",
  "academy",
  "director",
  "events-classic-a",
  "events-classic-b",
  "events",
]
  .map((name) => read("_dev/" + name + ".ts"))
  .join("\n")
  .replace("/*__EVENT_DB__*/ null", () => JSON.stringify(directory));
const engineJs = [
  "economy",
  "match",
  "loan",
  "scouting",
  "actions",
  "season",
  "transfer",
  "staff",
  "archetypes",
  "competitions",
  "espionage",
  "atmosphere",
  "engine",
]
  .map((name) => read("_dev/" + name + ".ts"))
  .join("\n");
const aiJs = read("_dev/ai.ts");
const uiJs = [
  "journal",
  "career-ui",
  "ui",
  "ui-views",
  "ui-tabs",
  "ui-modals",
]
  .map((name) => read("_dev/" + name + ".ts"))
  .join("\n");

// 安全转义 </script> 防止内联脚本截断
// 浏览器只接收编译后的 JavaScript；TypeScript 类型在打包时移除。
const safeScript = (src: string): string =>
  ts
    .transpileModule(src, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        removeComments: false,
      },
    })
    .outputText.replace(/<\/script>/gi, "<\\/script>");

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="theme-color" content="#2d4c41" />
  <title>足球总监模拟器 · FM27 暖砂森绿护眼版</title>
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

const outPath = path.join(ROOT, "index.html");
fs.writeFileSync(outPath, html, "utf8");
console.log(
  `[build] Generated ${outPath} (${(Buffer.byteLength(html, "utf8") / 1024).toFixed(1)} KB)`,
);
