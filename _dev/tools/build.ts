/* ============================================================
 * 构建脚本：将 clubs_database.json 与 _dev/* 打包为零依赖单文件 index.html
 * 运行：node _dev/tools/build.ts
 * ============================================================ */
const fs: typeof import("node:fs") = require("node:fs");
const path: typeof import("node:path") = require("node:path");
const ts: typeof import("typescript") = require("typescript");

const ROOT = path.resolve(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const clubsRaw = JSON.parse(read("clubs_database.json").trim());
// 共用离线名单和联赛配置，网页与小程序从同一份底库打包。
require("./divisions.ts")(clubsRaw, JSON.parse(read("data/second-tiers.json")));

// 常规构建使用离线索引，不依赖原始 SQLite 文件。
const nations = JSON.parse(read("data/international.json"));
for (const player of [
  ...clubsRaw.clubs.flatMap((c) => c.core_squad),
  ...clubsRaw.transfer_market_pool,
]) {
  const record = nations[player.source_uid];
  if (record) [player.nation, player.renown] = record;
}
const modIndex = process.argv.indexOf("--mod");
if (modIndex >= 0)
  require("./roster-mod.ts")(
    clubsRaw,
    JSON.parse(fs.readFileSync(process.argv[modIndex + 1], "utf8")),
  );

// 注入离线中文译名表（data/names-zh.json），并保留英文原名索引供双语检索
const namesZhPath = path.join(ROOT, "data/names-zh.json");
const enNames: Record<string, string> = {};
if (fs.existsSync(namesZhPath)) {
  const namesZh: Record<string, string> = JSON.parse(
    fs.readFileSync(namesZhPath, "utf8"),
  );
  const localizeObj = (obj: any) => {
    if (!obj || obj.source_uid == null || !obj.name) return;
    const key = String(obj.source_uid);
    const zh = namesZh[key];
    if (!zh || zh === obj.name) return;
    if (/[A-Za-z]/.test(obj.name) && !enNames[key]) enNames[key] = obj.name;
    obj.name = zh;
  };
  for (const c of clubsRaw.clubs || []) {
    (c.core_squad || []).forEach(localizeObj);
    (c.youth_candidates || []).forEach(localizeObj);
    localizeObj(c.current_coach);
    for (const st of Object.values<any>(c.staff || {})) localizeObj(st);
  }
  (clubsRaw.transfer_market_pool || []).forEach(localizeObj);
  (clubsRaw.free_agent_coaches || []).forEach(localizeObj);
  for (const arr of Object.values<any[]>(clubsRaw.prospect_pool || {})) {
    (arr || []).forEach(localizeObj);
  }
  (clubsRaw.veteran_free_agents || []).forEach(localizeObj);
  for (const arr of Object.values<any[]>(clubsRaw.staff_pool || {})) {
    (arr || []).forEach(localizeObj);
  }
}
const enNamesJson = JSON.stringify(enNames);
const posProfPath = path.join(ROOT, "data/positions.json");
const posProfJson = fs.existsSync(posProfPath)
  ? fs.readFileSync(posProfPath, "utf8").trim()
  : "null";

// 将球员数组压缩为紧凑元组（显著减小单文件 index.html 体积，运行时零损耗还原）。
function packClubsDb(db: any) {
  const posDict: string[] = [];
  const roleDict: string[] = [];
  const tacticDict: string[] = [];
  const traitDict: string[] = [];
  const clubNameDict: string[] = [];
  const intern = (arr: string[], v: string | null | undefined) => {
    if (v == null || v === "") return -1;
    let idx = arr.indexOf(v);
    if (idx < 0) {
      idx = arr.length;
      arr.push(v);
    }
    return idx;
  };
  const packPlayer = (p: any, isVeteran = false) => {
    let tMask = 0;
    for (const tg of p.tactic_tags || []) {
      const bit = intern(tacticDict, tg);
      if (bit >= 0) tMask |= 1 << bit;
    }
    const trIds = (p.traits || []).map((tr: string) => intern(traitDict, tr));
    const tuple: any[] = [
      p.source_uid,
      intern(clubNameDict, p.source_club_name),
      p.name,
      intern(posDict, p.position),
      p.age,
      p.ability,
      p.potential,
      p.market_value_m,
      p.wage_k,
      p.contract_years,
      intern(roleDict, p.role_promise),
      tMask,
      trIds,
    ];
    if (isVeteran) tuple.push(p.offer_wage_k ?? 30);
    else if (p.nation) tuple.push(p.nation, p.renown);
    return tuple;
  };

  return {
    __packed: 1,
    dict: {
      pos: posDict,
      role: roleDict,
      tactic: tacticDict,
      trait: traitDict,
      club: clubNameDict,
    },
    schema_version: db.schema_version,
    game_title: db.game_title,
    notes: db.notes,
    leagues: db.leagues,
    featured_giant_club_ids: db.featured_giant_club_ids,
    clubs: (db.clubs || []).map((c: any) => ({
      ...c,
      core_squad: (c.core_squad || []).map((p: any) => packPlayer(p, false)),
      youth_candidates: (c.youth_candidates || []).map((p: any) =>
        packPlayer(p, false),
      ),
    })),
    transfer_market_pool: db.transfer_market_pool || [],
    free_agent_coaches: db.free_agent_coaches || [],
    prospect_pool: Object.fromEntries(
      Object.entries(db.prospect_pool || {}).map(
        ([region, arr]: [string, any]) => [
          region,
          (arr || []).map((p: any) => packPlayer(p, false)),
        ],
      ),
    ),
    veteran_free_agents: (db.veteran_free_agents || []).map((p: any) =>
      packPlayer(p, true),
    ),
    staff_pool: db.staff_pool || {},
  };
}

const clubsJson = JSON.stringify(packClubsDb(clubsRaw));

// 读取俱乐部小图雪碧图与索引表（可选，缺失时自动回退文字队徽）
const spritePngPath = path.join(ROOT, "_dev/static/club-logos-sprite.png");
const spriteMapPath = path.join(ROOT, "_dev/static/club-logos-map.json");
let logoSpriteCss = "";
let logoSpriteMapJson = "null";
if (fs.existsSync(spritePngPath) && fs.existsSync(spriteMapPath)) {
  const b64 = fs.readFileSync(spritePngPath).toString("base64");
  logoSpriteCss = `:root { --club-logo-sprite: url("data:image/png;base64,${b64}"); }\n`;
  logoSpriteMapJson = fs.readFileSync(spriteMapPath, "utf8").trim();
  JSON.parse(logoSpriteMapJson);
}

const css =
  logoSpriteCss +
  ["styles", "network", "senior", "office", "broadcast"]
    .map((name) => read("_dev/src/ui/" + name + ".css"))
    .join("\n");
const dataJs = read("_dev/src/core/data-base.ts")
  .replace("/*__CLUBS_DB__*/ null", () => clubsJson)
  .replace("/*__LOGO_SPRITE__*/ null", () => logoSpriteMapJson)
  .replace("/*__EN_NAMES__*/ null", () => enNamesJson)
  .replace("/*__POS_PROF__*/ null", () => posProfJson);
const newgenJs = read("_dev/src/world/newgen.ts");
const directory = require("./catalog.ts")();
require("./validate-events.ts").validateEvents(directory);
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
  "prestige",
  "match",
  "match-model",
  "broadcast",
  "rotation",
  "club-cycle",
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
  "progression",
  "network",
  "governance",
  "window",
  "contracts",
  "midseason",
  "tour",
  "performance",
  "director",
  "career-modes",
  "promotion",
  "league-rules",
  "universe",
  "domestic",
  "world-market",
  "jobs",
  "desk",
  "operations",
  "player-career",
  "bidding",
  "availability",
  "heritage",
  "leverage",
  "rival-ai",
  "hearing",
  "proposals",
  "intrigue-v35",
  "directives",
  "recruitment",
  "diagnostics",
  "match-shape",
  "match-trajectory",
  "forward",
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
    "editor",
    "growth",
    "price",
    "personality",
  ]);
  // 只读查询对应运行时函数，提案权限按业务触发器单独校验。
  const tools = new Set([
    "get_active_stories",
    "get_promises",
    "get_relationship",
    "get_squad",
    "search_conversations",
    "search_people",
    "get_contract",
    "get_player",
    "get_finance",
    "get_club_state",
    "search_memory",
  ]);
  const proposals = {
    round: ["create_event", "request_meeting"],
    story: ["create_event"],
    growth: ["trigger_development"],
    personality: ["trigger_development"],
    news: ["publish_news"],
  };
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
    meta.proposals ??= [];
    if (
      meta.name !== entry.name ||
      skills[meta.name] ||
      !meta.description ||
      !["modes", "triggers", "tools", "proposals", "context"].every((k) =>
        Array.isArray(meta[k]),
      ) ||
      !meta.modes.length ||
      !meta.triggers.length ||
      meta.modes.some((m) => !["mixed", "deep"].includes(m)) ||
      meta.tools.some((t) => !tools.has(t)) ||
      meta.triggers.some((t) => !triggers.has(t)) ||
      meta.triggers.some((t) => {
        const allowed = proposals[t] || [];
        return (
          meta.proposals.length !== allowed.length ||
          allowed.some((name) => !meta.proposals.includes(name))
        );
      })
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
const aiJs = ["harness", "simulation", "advisors", "editorial", "ai"]
  .map((n) => read("_dev/src/ai/" + n + ".ts"))
  .join("\n")
  .replace("/*__SKILLS__*/ null", () => JSON.stringify(packSkills()));
const uiJs = [
  "storage/journal",
  "ui/career-ui",
  "ui/opening",
  "ui/ui",
  "ui/ui-views",
  "ui/pitch-renderer",
  "ui/broadcast",
  "ui/office",
  "ui/senior",
  "ui/ui-tabs",
  "ui/ui-modals",
]
  .map((name) => read("_dev/src/" + name + ".ts"))
  .join("\n");

// 安全转义 </script> 防止内联脚本截断
// 浏览器只接收编译后的 JavaScript；TypeScript 类型在打包时移除。
const safeScript = (src: string, removeComments = false): string =>
  ts
    .transpileModule(src, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        removeComments,
      },
    })
    .outputText.replace(/<\/script>/gi, "<\\/script>");

// 标签页图标随单文件一起交付，离线打开和静态服务都无需另取 favicon.ico。
const pitchIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="6" fill="#2d4c41"/>
  <g fill="none" stroke="#fcfaf6" stroke-width="2">
    <path d="M4 6h24v20H4z M16 6v20"/>
    <circle cx="16" cy="16" r="5"/>
  </g>
</svg>`;

const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="theme-color" content="#2d4c41" />
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(pitchIcon)}" />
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
// 微信小游戏分包策略：
// 1. data 分包承载全量底库 JSON（~1.7 MB），与逻辑解耦；
// 2. season 分包只含核心引擎 + 事件 + 离线模拟/校验 + wechat.ts（AI 技能文档置空），剔除 H5 DOM UI 并移除注释；
// 3. 每个分包与主包均严格执行 <= 4 MiB 构建门禁（>= 3.5 MiB 输出告警）。
const gameDir = path.join(ROOT, "wechat-dist");
fs.mkdirSync(path.join(gameDir, "data"), { recursive: true });
fs.mkdirSync(path.join(gameDir, "season"), { recursive: true });

const wechatDataBaseJs = read("_dev/src/core/data-base.ts")
  .replace("/*__CLUBS_DB__*/ null", "(globalThis.__FD_WECHAT_DATA__?.clubs ?? null)")
  .replace("/*__LOGO_SPRITE__*/ null", "null")
  .replace("/*__EN_NAMES__*/ null", "(globalThis.__FD_WECHAT_DATA__?.enNames ?? null)")
  .replace("/*__POS_PROF__*/ null", "(globalThis.__FD_WECHAT_DATA__?.posProf ?? null)");

const wechatAiJs = ["harness", "simulation", "advisors", "editorial", "ai"]
  .map((n) => read("_dev/src/ai/" + n + ".ts"))
  .join("\n")
  .replace("/*__SKILLS__*/ null", '({global:"",skills:{},routes:{}})');
const wechatJournalJs = read("_dev/src/storage/journal.ts");
const wechatEntryJs = [
  read("_dev/src/ui/pitch-renderer.ts"),
  read("_dev/src/wechat.ts"),
].join("\n");

const wechatPlayJs = `(function () {
  'use strict';
${safeScript(wechatDataBaseJs, true)}
${safeScript(newgenJs, true)}
${safeScript(eventsJs, true)}
${safeScript(engineJs, true)}
${safeScript(wechatAiJs, true)}
${safeScript(wechatJournalJs, true)}
${safeScript(wechatEntryJs, true)}
})();\n`;

const wechatDataBundleJs = `(typeof globalThis !== "undefined" ? globalThis : this).__FD_WECHAT_DATA__ = {clubs:${clubsJson},enNames:${enNamesJson},posProf:${posProfJson}};\n`;

const bundles: Record<string, string> = {
  "game.js":
    'wx.loadSubpackage({name:"data",success(){require("./data/clubs.js");wx.loadSubpackage({name:"season",success(){require("./season/play.js")},fail(e){wx.showToast({title:e.errMsg,icon:"none"})}})},fail(e){wx.showToast({title:e.errMsg,icon:"none"})}});',
  "game.json": JSON.stringify({
    deviceOrientation: "portrait",
    subpackages: [
      { name: "data", root: "data/" },
      { name: "season", root: "season/" },
    ],
  }),
  "project.config.json": JSON.stringify({
    compileType: "game",
    appid: "touristappid",
    projectname: "director",
  }),
  "data/clubs.js": wechatDataBundleJs,
  "season/play.js": wechatPlayJs,
};
const SUBPKG_LIMIT = 4 * 1024 * 1024;
const SUBPKG_WARN = Math.floor(3.5 * 1024 * 1024);
const bucketBytes: Record<string, number> = { main: 0, data: 0, season: 0 };
let totalBytes = 0;
for (const [file, body] of Object.entries(bundles)) {
  const bytes = Buffer.byteLength(body, "utf8");
  totalBytes += bytes;
  const bucket = file.startsWith("data/")
    ? "data"
    : file.startsWith("season/")
      ? "season"
      : "main";
  bucketBytes[bucket] += bytes;
  fs.writeFileSync(path.join(gameDir, file), body, "utf8");
}
for (const [bucket, bytes] of Object.entries(bucketBytes)) {
  if (bytes > SUBPKG_LIMIT) {
    throw Error(
      `微信分包 [${bucket}] 超出 4 MiB 上限：${(bytes / 1024).toFixed(1)} KB > 4096 KB`,
    );
  }
  if (bytes >= SUBPKG_WARN) {
    console.warn(
      `[build][warn] 微信分包 [${bucket}] 接近 4 MiB 红线：${(bytes / 1024).toFixed(1)} KB`,
    );
  }
}
if (totalBytes > 30 * 1024 ** 2) throw Error("微信总包超出 30 MiB 上限");
console.log(
  `微信包体积（KB） main=${(bucketBytes.main / 1024).toFixed(1)} | data=${(bucketBytes.data / 1024).toFixed(1)} | season=${(bucketBytes.season / 1024).toFixed(1)} | total=${(totalBytes / 1024).toFixed(1)}`,
);
console.log(
  `[build] Generated ${outPath} (${(Buffer.byteLength(html, "utf8") / 1024).toFixed(1)} KB)`,
);
