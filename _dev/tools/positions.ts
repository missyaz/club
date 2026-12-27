const path = require("node:path") as typeof import("node:path");
const fs = require("node:fs") as typeof import("node:fs");
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");

const ROOT = path.resolve(__dirname, "../..");
const clubsRaw = JSON.parse(
  fs.readFileSync(path.join(ROOT, "clubs_database.json"), "utf8"),
);
const secondTiers = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/second-tiers.json"), "utf8"),
);

// 7 大游戏位置下标：与 POSITIONS 顺序严格一致。
// 0:门将, 1:中卫, 2:边后卫, 3:后腰, 4:中场, 5:边锋, 6:前锋
const POS_INDEX: Record<string, number> = {
  门将: 0,
  中卫: 1,
  边后卫: 2,
  后腰: 3,
  中场: 4,
  边锋: 5,
  前锋: 6,
};

const uidPrimary = new Map<number, string>();
const register = (uid: any, pos: string) => {
  const n = Number(uid);
  if (!Number.isFinite(n) || n <= 0) return;
  if (!uidPrimary.has(n)) uidPrimary.set(n, pos || "中场");
};

for (const c of clubsRaw.clubs || []) {
  for (const p of c.core_squad || []) register(p.source_uid, p.position);
  for (const p of c.youth_candidates || []) register(p.source_uid, p.position);
}
for (const p of clubsRaw.transfer_market_pool || []) {
  register(p.source_uid, p.position);
}
for (const arr of Object.values<any[]>(clubsRaw.prospect_pool || {})) {
  for (const p of arr || []) register(p.source_uid, p.position);
}
for (const p of clubsRaw.veteran_free_agents || []) {
  register(p.source_uid, p.position);
}
for (const c of secondTiers || []) {
  for (const t of c[4] || []) register(t[0], t[2]);
}

const db = new DatabaseSync(path.join(ROOT, "data/fmsave.sqlite"), {
  readOnly: true,
});
const lookup = db.prepare(`
  SELECT
    positions_gk, positions_sw, positions_dc,
    positions_dl, positions_dr, positions_wbl, positions_wbr,
    positions_dm, positions_mc, positions_amc,
    positions_ml, positions_mr, positions_aml, positions_amr,
    positions_stc
  FROM players WHERE uid = ?
`);

// 仅存储熟练度 >= 10 的副位置（格式：[posIdx, prof, ...]），主位置运行时固定为 20。
const out: Record<string, number[]> = {};
let matched = 0;
let withSecondary = 0;

for (const [uid, primaryPos] of [...uidPrimary.entries()].sort(
  (a, b) => a[0] - b[0],
)) {
  const r = lookup.get(uid) as any;
  if (!r) continue;
  matched++;
  const primaryIdx = POS_INDEX[primaryPos] ?? -1;
  const vals = [
    Number(r.positions_gk) || 0,
    Math.max(Number(r.positions_dc) || 0, Number(r.positions_sw) || 0),
    Math.max(
      Number(r.positions_dl) || 0,
      Number(r.positions_dr) || 0,
      Number(r.positions_wbl) || 0,
      Number(r.positions_wbr) || 0,
    ),
    Number(r.positions_dm) || 0,
    Math.max(Number(r.positions_mc) || 0, Number(r.positions_amc) || 0),
    Math.max(
      Number(r.positions_ml) || 0,
      Number(r.positions_mr) || 0,
      Number(r.positions_aml) || 0,
      Number(r.positions_amr) || 0,
    ),
    Number(r.positions_stc) || 0,
  ];
  const pairs: number[] = [];
  for (let i = 0; i < vals.length; i++) {
    if (i === primaryIdx) continue;
    // 门将不与外场位置互相客串（防御原始数据异常值）
    if (primaryIdx === 0 || i === 0) continue;
    const v = Math.min(20, Math.round(vals[i]));
    if (v >= 10) pairs.push(i, v);
  }
  if (pairs.length) {
    out[String(uid)] = pairs;
    withSecondary++;
  }
}
db.close();

const outPath = path.join(ROOT, "data/positions.json");
fs.writeFileSync(outPath, JSON.stringify(out));
console.log(
  `positions.json written: ${matched}/${uidPrimary.size} matched, ${withSecondary} players with secondary proficiencies (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`,
);
