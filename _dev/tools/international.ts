const path = require("node:path");
const fs = require("node:fs");
const ROOT = path.resolve(__dirname, "../..");
const clubsRaw = require("../../clubs_database.json");
const nations = {};
// 按来源 UID 补齐国籍与声望，供模拟征召使用。
const nationDb = new (require("node:sqlite").DatabaseSync)(
  path.join(ROOT, "data/fmsave.sqlite"),
  { readOnly: true },
);
const nationLookup = nationDb.prepare(
  "SELECT nation_id,reputation_world FROM players WHERE uid=?",
);
for (const player of [
  ...clubsRaw.clubs.flatMap((c) => c.core_squad),
  ...clubsRaw.transfer_market_pool,
]) {
  const row = nationLookup.get(player.source_uid);
  if (row) {
    nations[player.source_uid] = [row.nation_id, row.reputation_world];
  }
}
nationDb.close();
fs.writeFileSync(
  path.join(ROOT, "data/international.json"),
  JSON.stringify(nations),
);
