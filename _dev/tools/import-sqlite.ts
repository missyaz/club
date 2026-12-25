const fs = require("node:fs") as typeof import("node:fs");
const path = require("node:path") as typeof import("node:path");
const { createInterface } =
  require("node:readline") as typeof import("node:readline");
const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
type Database = import("node:sqlite").DatabaseSync;
type Row = Record<string, string | number | boolean | object | null>;

const root = path.resolve(__dirname, "../..");
const output = path.join(root, "data", "fmsave.sqlite");
const staging = output + ".building";
const sources = { players: "players.json", staff: "fmsave-staff.json" };
type Table = keyof typeof sources;

// 两个导出文件均为每行一条记录的 JSON 数组，流式读取避免整文件驻留内存。
async function* records(table: Table): AsyncGenerator<Row> {
  const input = fs.createReadStream(path.join(root, sources[table]));
  const lines = createInterface({ input, crlfDelay: Infinity });
  for await (const line of lines) {
    const text = line.trim();
    if (!text || text === "[" || text === "]") continue;
    yield JSON.parse(text.replace(/,$/, ""));
  }
}

function column(key: string) {
  return key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_$/, "");
}

function encode(value: Row[string]) {
  if (value === null) return null;
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "boolean") return Number(value);
  return value;
}

// 根据实际导出字段定义严格类型，多值 ID 和位掩码可能是整数或字符串。
function sqlType(table: Table, key: string) {
  if (key === "uid") return "INTEGER PRIMARY KEY";
  if (table === "staff") {
    if (["name", "employment", "jobs", "clubs"].includes(key)) return "TEXT";
    return key.endsWith("_20") && !key.includes("_raw_") ? "REAL" : "INTEGER";
  }
  if (
    [
      "second_nation_ids",
      "home_grown_nation_ids",
      "home_grown_club_uids",
      "club_short_name",
      "traits_code",
      "trait_bits",
      "contract_chain_club_uids",
      "contract_chain_club_uids_with_terms",
    ].includes(key)
  )
    return "ANY";
  if (
    /(^|_)(name|names|date|start|end|positions|bonuses)$/.test(key) ||
    [
      "contract_chain_club_names_with_terms",
      "transfer_value_state",
      "traits",
      "contract_end_source",
      "contract_squad_status",
      "contract_kind",
      "contract_clauses",
      "contract_chain",
      "suspensions",
      "morale",
    ].includes(key)
  )
    return "TEXT";
  return "INTEGER";
}

async function loadTable(db: Database, table: Table) {
  let keys: string[];
  let insert: import("node:sqlite").StatementSync;
  let count = 0;
  db.exec("BEGIN");
  for await (const row of records(table)) {
    if (!count) {
      keys = Object.keys(row);
      const names = keys.map(column);
      const fields = names.map((name) => name + " " + sqlType(table, name));
      if (table === "staff") fields.push("club_uid INTEGER");
      fields.push("FOREIGN KEY(club_uid) REFERENCES clubs(uid)");
      db.exec(`CREATE TABLE ${table} (${fields.join(",")}) STRICT`);
      insert = db.prepare(
        `INSERT INTO ${table} (${names.join(",")}) VALUES (${keys.map(() => "?").join(",")})`,
      );
    }
    insert.run(...keys.map((key) => encode(row[key])));
    count++;
    // 分批提交，所有操作均在临时库内完成。
    if (count % 5000 === 0) db.exec("COMMIT; BEGIN");
  }
  db.exec("COMMIT");
  console.log(table, count, "条已写入");
}

function linkClubs(db: Database) {
  // 同一 UID 若对应多套俱乐部信息，主键冲突会中止导入。
  db.exec(`
    INSERT INTO clubs
    SELECT DISTINCT club_uid, club_name, club_short_name, club_nation_id,
      club_fa_nation_id, club_reputation, club_last_league_position
    FROM players WHERE club_uid IS NOT NULL;

    CREATE INDEX clubs_name ON clubs(name);
    CREATE INDEX clubs_reputation ON clubs(reputation);
    CREATE INDEX players_club ON players(club_uid);
    CREATE INDEX players_age ON players(age);
    CREATE INDEX players_ca ON players(ability_current);
    CREATE INDEX players_pa ON players(ability_potential);
    CREATE INDEX players_position ON players(natural_positions);

    -- 仅关联唯一全名，保留职员原始 Clubs 字段。
    UPDATE staff SET club_uid = matches.uid
    FROM (SELECT name, min(uid) AS uid FROM clubs
          WHERE name <> '' GROUP BY name HAVING count(*) = 1) AS matches
    WHERE staff.clubs = matches.name;
    CREATE INDEX staff_club ON staff(club_uid);
    CREATE INDEX staff_jobs ON staff(jobs);
  `);
}

async function verify(db: Database, table: Table) {
  // 按主键回读，逐字段核对，包含空值、小数和嵌套 JSON。
  const find = db.prepare(`SELECT * FROM ${table} WHERE uid = ?`);
  const names = new Map<string, string>();
  let count = 0;
  for await (const row of records(table)) {
    const uid = Number(row.uid ?? row.UID);
    const stored = find.get(uid);
    if (!count) {
      for (const key of Object.keys(row)) names.set(key, column(key));
    }
    if (!stored || Object.keys(row).length !== names.size) {
      throw new Error(`${table} 记录或字段缺失 UID=${uid}`);
    }
    for (const key in row) {
      if (stored[names.get(key)] !== encode(row[key])) {
        throw new Error(`${table} UID=${uid} 字段不一致 ${key}`);
      }
    }
    count++;
  }
  if (db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n !== count) {
    throw new Error(table + " 记录数不一致");
  }
  console.log(table, count, "条", names.size, "列比对通过");
}

async function main() {
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.closeSync(fs.openSync(staging, "wx"));
  try {
    const db = new DatabaseSync(staging);
    try {
      // 先载入球员再提取俱乐部，建好关联后统一检查外键。
      db.exec(`
        PRAGMA foreign_keys = OFF;
        CREATE TABLE clubs (
          uid INTEGER PRIMARY KEY, name TEXT, short_name ANY, nation_id INTEGER,
          fa_nation_id INTEGER, reputation INTEGER, last_league_position INTEGER
        ) STRICT;
      `);
      await loadTable(db, "players");
      await loadTable(db, "staff");
      linkClubs(db);
    } finally {
      db.close();
    }

    const check = new DatabaseSync(staging, { readOnly: true });
    try {
      await verify(check, "players");
      await verify(check, "staff");
      if (
        check.prepare("PRAGMA integrity_check").get().integrity_check !==
          "ok" ||
        check.prepare("PRAGMA foreign_key_check").get()
      ) {
        throw new Error("SQLite 完整性或外键检查失败");
      }
      const stats = check
        .prepare(
          `
        SELECT (SELECT count(*) FROM clubs) AS clubs,
          (SELECT count(DISTINCT club_uid) FROM players) AS source_clubs,
          count(club_uid) AS linked_staff, count(*) - count(club_uid) AS unlinked_staff
        FROM staff
      `,
        )
        .get();
      if (stats.clubs !== stats.source_clubs)
        throw new Error("俱乐部数量不一致");
      console.log("完整性与外键检查通过", stats);
    } finally {
      check.close();
    }
    // 只发布已通过完整性检查的数据库。
    fs.renameSync(staging, output);
  } finally {
    fs.rmSync(staging, { force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
