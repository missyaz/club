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

const LOGO_BASE =
  process.env.FM_LOGO_BASE ||
  "D:/Sports Interactive/Football Manager 27/graphics/logos/clubs";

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
  // 西乙（8 支）
  1711: 1714, // 格拉纳达
  1770: 1772, // 拉斯帕尔马斯
  4212293: 4212294, // 韦斯卡
  1748: 1749, // 萨拉戈萨
  4200565: 4200566, // 布尔戈斯
  4212180: 4212197, // 米兰德斯
  1701: 1704, // 科尔多瓦
  4212201: 4212207, // 埃尔达人（埃尔登斯）
  // 意乙（6 支）
  1148: 1149, // AC蒙扎
  1109: 1110, // SSC巴里
  1172: 1173, // 斯佩齐亚
  1137: 1138, // 尤维斯塔比亚
  700174: 700198, // 曼托瓦
  43018340: 43036943, // 恩特拉
  // 德乙（11 支）
  2246: 2247, // 柏林赫塔
  893: 899, // 纽伦堡
  923: 927, // 汉诺威
  909: 911, // 德累斯顿迪纳摩
  108996: 108997, // 达姆施塔特98
  903: 904, // 比勒费尔德
  2232: 2233, // 马格德堡
  2252: 2253, // SpVgg菲尔特
  121199: 121200, // SV埃弗斯堡
  2234: 2237, // 布伦瑞克
  934: 935, // SC普鲁士明斯特
  // 法乙（3 支）
  2088: 2090, // 波城FC
  85052676: 85052735, // FC昂纳西
  830: 831, // 亚眠SC
  // 中甲（12 支）
  2000328116: 2000328121, // 广东广州豹
  2000337849: 2000337864, // 辽宁铁人
  2000290077: 2000290298, // 陕西联合
  23318344: 23318347, // 苏州东吴
  23340435: 23340823, // 南通支云
  2000183927: 2000183928, // 石家庄功夫
  2000208928: 2000208932, // 重庆铜梁龙
  2000082639: 2000082648, // 无锡吴钩
  2000208914: 2000208927, // 广西恒宸
  2000525355: 2000525586, // 宁波职业俱乐部
  23491850: 23492352, // 延边龙鼎
  2000260499: 2000260967, // 深圳青年人
  // 葡甲（2 支）
  1491: 1493, // 莱里亚
  735843: 736258, // 马夫拉
  // 荷乙（4 支）
  993: 994, // 坎布尔
  836798: 850022, // 阿尔梅勒城FC
  997: 1000, // 格拉夫夏普
  1040: 1042, // TOP奥斯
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
  const db = JSON.parse(
    fs.readFileSync(path.join(ROOT, "clubs_database.json"), "utf8"),
  );
  require("./divisions.ts")(
    db,
    JSON.parse(
      fs.readFileSync(path.join(ROOT, "data", "second-tiers.json"), "utf8"),
    ),
  );
  const selected: { uid: number; short_name: string; league_name: string }[] = (
    db.clubs || []
  )
    .filter((c: any) => typeof c.source_uid === "number")
    .map((c: any) => ({
      uid: c.source_uid,
      short_name: c.display_name,
      league_name: c.league,
    }))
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
  const cols = 20;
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
