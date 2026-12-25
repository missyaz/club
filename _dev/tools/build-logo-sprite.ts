/* ============================================================
 * 工具脚本：从 FM27 小尺寸队徽目录生成雪碧图 + 索引表
 * 输出：
 *   _dev/static/club-logos-sprite.png
 *   _dev/static/club-logos-map.json
 * 运行：node _dev/tools/build-logo-sprite.ts
 * ============================================================ */
const fs = require("node:fs") as typeof import("node:fs");
const path = require("node:path") as typeof import("node:path");
const { execFileSync } =
  require("node:child_process") as typeof import("node:child_process");

const ROOT = path.resolve(__dirname, "../..");
const OUT_DIR = path.join(ROOT, "_dev", "static");
const SPRITE_PATH = path.join(OUT_DIR, "club-logos-sprite.png");
const MAP_PATH = path.join(OUT_DIR, "club-logos-map.json");

const CLUBS_SOURCE =
  process.env.FM_CLUBS_JSON || "C:/Users/admin/Desktop/clubs.json";
const LOGO_BASE =
  process.env.FM_LOGO_BASE ||
  "D:/Sports Interactive/Football Manager 27/graphics/logos/clubs";

const TARGET_LEAGUES = [
  "英超",
  "西甲",
  "意甲",
  "德甲",
  "法甲",
  "英冠",
  "中超",
  "葡超",
  "荷甲",
];

// 经人工/视觉核验的 FM27 队徽 UID 映射表（club.uid -> 队徽文件编号）
const LOGO_UID_OVERRIDES: Record<number, number> = {
  // 五大联赛（15 支）
  1734: 1736, // 皇家马德里
  1686: 1687, // 马德里竞技
  1730: 1733, // 皇家贝蒂斯
  1754: 1759, // 塞维利亚
  3800057: 3800256, // 萨索洛
  880294: 880295, // 海登海姆
  90091214: 91013388, // 莱比锡RB
  906: 907, // 多特蒙德
  914: 915, // 拜仁慕尼黑
  1773: 1775, // 瓦伦西亚
  649: 650, // 埃弗顿
  882: 884, // 雷恩
  814087: 814089, // 赫罗纳
  917: 918, // 美因茨
  1155: 1156, // 帕尔马
  // 荷甲（3 支）
  990: 991, // AZ阿尔克马尔
  1035: 1036, // 海伦芬
  1006: 1007, // 格罗宁根
  // 葡超（2 支）
  729487: 729500, // 阿罗卡
  2000030595: 2000030636, // 艾斯特拉阿马多拉
  // 中超（10 支）
  413: 414, // 上海申花
  405: 406, // 北京国安
  116385: 116403, // 山东泰山
  23441933: 23447397, // 成都蓉城
  131223: 131229, // 浙江队
  2000319413: 2000319417, // 云南玉昆
  131133: 131135, // 长春亚泰
  23486441: 23487243, // 武汉三镇
  410: 412, // 青岛海牛
  23199159: 23199255, // 梅州客家
};

function resolveLogoFile(uid: number): string | null {
  const logoId = LOGO_UID_OVERRIDES[uid] || uid;
  const candidates = [
    path.join(LOGO_BASE, "small", "@2x", `club_small_${logoId}.png`),
    path.join(LOGO_BASE, "small", `club_small_${logoId}.png`),
    path.join(LOGO_BASE, "normal", `club_${logoId}.png`),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function main() {
  const clubs: { uid: number; short_name: string; league_name: string }[] =
    JSON.parse(fs.readFileSync(CLUBS_SOURCE, "utf8"));
  const selected = clubs
    .filter((c) => TARGET_LEAGUES.includes(c.league_name))
    .sort((a, b) => a.uid - b.uid);

  const entries: { uid: number; file: string }[] = [];
  const missing: string[] = [];
  for (const c of selected) {
    const file = resolveLogoFile(c.uid);
    if (file) entries.push({ uid: c.uid, file });
    else missing.push(`${c.league_name}:${c.uid}:${c.short_name}`);
  }

  const tileW = 50;
  const tileH = 36;
  const cols = 14;
  const rows = Math.ceil(entries.length / cols);

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const manifestTmp = path.join(OUT_DIR, ".sprite-manifest.json");
  const psTmp = path.join(OUT_DIR, ".build-sprite.ps1");
  fs.writeFileSync(manifestTmp, JSON.stringify(entries), "utf8");

  const psScript = `
param([string]$Manifest, [string]$OutPng, [int]$TileW, [int]$TileH, [int]$Cols, [int]$Rows)
Add-Type -AssemblyName System.Drawing
$items = Get-Content -Raw -Encoding UTF8 $Manifest | ConvertFrom-Json
$bmp = New-Object System.Drawing.Bitmap ($Cols * $TileW), ($Rows * $TileH), ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.Clear([System.Drawing.Color]::Transparent)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
for ($i = 0; $i -lt $items.Count; $i++) {
  $col = $i % $Cols
  $row = [math]::Floor($i / $Cols)
  $cx = $col * $TileW
  $cy = $row * $TileH
  $img = [System.Drawing.Image]::FromFile($items[$i].file)
  $scale = [math]::Min(($TileW - 2) / $img.Width, ($TileH - 2) / $img.Height)
  $dw = [int][math]::Round($img.Width * $scale)
  $dh = [int][math]::Round($img.Height * $scale)
  $dx = $cx + [int][math]::Floor(($TileW - $dw) / 2)
  $dy = $cy + [int][math]::Floor(($TileH - $dh) / 2)
  $g.DrawImage($img, $dx, $dy, $dw, $dh)
  $img.Dispose()
}
$g.Dispose()
$bmp.Save($OutPng, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
`;
  fs.writeFileSync(psTmp, psScript, "utf8");

  try {
    execFileSync(
      "powershell",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        psTmp,
        "-Manifest",
        manifestTmp,
        "-OutPng",
        SPRITE_PATH,
        "-TileW",
        String(tileW),
        "-TileH",
        String(tileH),
        "-Cols",
        String(cols),
        "-Rows",
        String(rows),
      ],
      { stdio: "inherit" },
    );
  } finally {
    fs.rmSync(manifestTmp, { force: true });
    fs.rmSync(psTmp, { force: true });
  }

  const index: Record<string, number> = {};
  entries.forEach((e, i) => {
    index[String(e.uid)] = i;
  });
  const mapObj = {
    tileW,
    tileH,
    cols,
    rows,
    count: entries.length,
    index,
  };
  fs.writeFileSync(MAP_PATH, JSON.stringify(mapObj) + "\n", "utf8");

  const kb = (fs.statSync(SPRITE_PATH).size / 1024).toFixed(1);
  console.log(
    `[logo-sprite] Generated ${SPRITE_PATH} (${cols * tileW}x${rows * tileH}, ${kb} KB, ${entries.length}/${selected.length} clubs)`,
  );
  if (missing.length) {
    console.warn(`[logo-sprite] Missing (${missing.length}):`, missing);
  }
}

main();
