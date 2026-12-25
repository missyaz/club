/* ============================================================
 * 构建脚本：将 clubs_database.json 与 _dev/* 打包为零依赖单文件 index.html
 * 运行：node _dev/tools/build.ts
 * ============================================================ */
const fs: typeof import("node:fs") = require("node:fs");
const path: typeof import("node:path") = require("node:path");
const ts: typeof import("typescript") = require("typescript");

const ROOT = path.resolve(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const clubsJson = read("clubs_database.json").trim();
JSON.parse(clubsJson); // 校验 JSON 合法性

const css = read("_dev/src/ui/styles.css");
const dataJs = read("_dev/src/core/data-base.ts").replace(
  "/*__CLUBS_DB__*/ null",
  clubsJson,
);
const newgenJs = read("_dev/src/world/newgen.ts");
const directory = require("./catalog.ts")();
// 按运行时依赖顺序拼接，避免目录顺序影响全局脚本初始化。
const eventsJs = [
  "world/world",
  "world/academy",
  "events/director",
  "events/events-classic-a",
  "events/events-classic-b",
  "events/events",
]
  .map((name) => read("_dev/src/" + name + ".ts"))
  .join("\n")
  .replace("/*__EVENT_DB__*/ null", () => JSON.stringify(directory));
// 按模块依赖拼接玩法逻辑，最后初始化引擎导出。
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
  .map((name) => read("_dev/src/core/" + name + ".ts"))
  .join("\n");
// 构建时只接受声明式技能，禁止由技能包注册可执行代码。
function packSkills() {
  const base = "_dev/skills/";
  const triggers = new Set([
    "round",
    "story",
    "reaction",
    "chat",
    "terms",
    "arrival",
    "news",
    "advice",
    "audit",
    "compact",
    "growth",
    "price",
    "personality",
  ]);
  const tools = new Set([
    "get_active_stories",
    "get_promises",
    "get_relationship",
    "create_event",
    "request_meeting",
    "get_squad",
    "search_conversations",
    "get_contract",
    "get_player",
    "publish_news",
    "get_finance",
    "trigger_development",
    "get_club_state",
    "search_memory",
  ]);
  const skills = Object.create(null);
  const routes = Object.create(null);
  for (const entry of fs.readdirSync(path.join(ROOT, base), {
    withFileTypes: true,
  })) {
    if (!entry.isDirectory()) continue;
    const dir = base + entry.name + "/";
    const file = dir + "SKILL.md";
    const raw = read(file).replace(/\r/g, "");
    const parts = raw.split("---\n");
    const meta: any = {};
    if (parts.length !== 3 || parts[0]) throw Error(file + " 无效文档头");
    for (const line of parts[1].trim().split("\n")) {
      const [key, ...rest] = line.split(":");
      const value = rest.join(":").trim();
      meta[key] =
        value.startsWith("[") && value.endsWith("]")
          ? value
              .slice(1, -1)
              .split(",")
              .map((v) => v.trim())
              .filter(Boolean)
          : value;
    }
    if (
      meta.name !== entry.name ||
      skills[meta.name] ||
      !meta.description ||
      !["modes", "triggers", "tools", "context"].every((k) =>
        Array.isArray(meta[k]),
      ) ||
      !meta.modes.length ||
      !meta.triggers.length ||
      meta.modes.some((m) => !["mixed", "deep"].includes(m)) ||
      meta.tools.some((t) => !tools.has(t)) ||
      meta.triggers.some((t) => !triggers.has(t))
    )
      throw Error(file + " 元数据或权限错误");
    const refs = Array.from(parts[2].matchAll(/references\/[\w-]+\.md/g), (m) =>
      read(dir + m[0]),
    );
    for (const trigger of meta.triggers) {
      if (routes[trigger]) throw Error(file + " 重复触发器 " + trigger);
      routes[trigger] = meta.name;
    }
    skills[meta.name] = { ...meta, body: parts[2], refs };
  }
  for (const name of [
    "game-director",
    "story-generator",
    "character-agent",
    "office-chat",
    "negotiation",
    "wonderkid-story",
    "media-news",
    "club-advisor",
    "season-review",
    "memory-manager",
    "player-development",
    "market-valuation",
    "personality-evolution",
  ])
    if (!skills[name]) throw Error(base + name + " 缺失");
  return { global: read(base + "AGENTS.md"), skills, routes };
}
const aiJs = ["harness", "simulation", "ai"]
  .map((n) => read("_dev/src/ai/" + n + ".ts"))
  .join("\n")
  .replace("/*__SKILLS__*/ null", () => JSON.stringify(packSkills()));
const uiJs = [
  "storage/journal",
  "ui/career-ui",
  "ui/ui",
  "ui/ui-views",
  "ui/ui-tabs",
  "ui/ui-modals",
]
  .map((name) => read("_dev/src/" + name + ".ts"))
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
