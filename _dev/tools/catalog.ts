// 构建期验证旧回调签名，玩家端不执行 SQL。
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
const path = require("node:path");
const ids = [
  "kickback",
  "poach",
  "medical_fail",
  "press_blame",
  "board_warning",
  "mole",
  "contract_year",
  "strike",
  "veteran_decline",
  "data_vs_eye",
  "painkiller",
  "youth_poached",
  "sponsor_collapse",
  "ffp_raid",
  "derby_scandal",
  "training_clash",
  "pundit_roast",
  "saudi_whisper",
  "ticket_protest",
  "fifa_virus",
  "facility_complaint",
  "overseas_tour",
  "assistant_poached",
  "cup_bonus_bet",
  "veteran_free_pitch",
  "jersey_viral",
  "trial_gem",
  "flag_injury_bomb",
  "flag_unhappy_star",
  "flag_media_leak_backfire",
  "flag_kickback_audit",
];
const slots = [
  ["{askFee}", "{coachName}", "{fairFee}", "{scoutName}", "{targetName}"],
  ["{bumpWage}", "{rivalClub}", "{targetName}"],
  ["{medicalName}", "{targetName}"],
  ["{coachName}", "{rank}", "{rivalClub}"],
  ["{clubName}", "{coachName}", "{goalLabel}", "{rank}"],
  ["{clubName}", "{rivalClub}"],
  ["{askWage}", "{curWage}", "{playerName}"],
  ["{clubName}", "{playerName}", "{role}"],
  ["{age}", "{playerName}", "{wage}"],
  [
    "{coachName}",
    "{scoutName}",
    "{veteranAge}",
    "{veteranFee}",
    "{veteranPosition}",
    "{veteran}",
    "{wonderAge}",
    "{wonderFee}",
    "{wonderPotential}",
    "{wonderkid}",
  ],
  ["{coachName}", "{medicalName}", "{playerName}"],
  [
    "{kidName}",
    "{kidPos}",
    "{kidPot}",
    "{rivalClub}",
    "{sellFee}",
    "{youthName}",
  ],
  ["{clubName}", "{lostTail}", "{sponsorName}"],
  ["{clubName}", "{margin}"],
  ["{playerName}", "{rivalClub}", "{sponsorName}"],
  ["{coachName}", "{playerName}", "{secondPlayerName}"],
  ["{clubName}", "{coachName}", "{rivalClub}"],
  ["{clubName}", "{playerName}"],
  ["{clubName}", "{rivalClub}"],
  ["{coachName}", "{playerName}"],
  ["{clubName}", "{goalLabel}", "{newSigningName}"],
  ["{coachName}"],
  ["{coachName}", "{rivalClub}"],
  ["{goalLabel}", "{playerName}"],
  [
    "{ability}",
    "{age}",
    "{clubName}",
    "{name}",
    "{offer_wage_k}",
    "{position}",
  ],
  ["{cfoName}", "{newSigningName}"],
  [
    "{ability}",
    "{age}",
    "{name}",
    "{position}",
    "{potential}",
    "{scoutName}",
    "{source}",
    "{wage_k}",
  ],
  ["{medicalName}", "{playerName}"],
  ["{bid}", "{playerName}", "{reason}", "{rivalClub}"],
  ["{coachName}", "{reason}"],
  ["{clubName}", "{fee}", "{signingName}"],
];
module.exports = function catalog(
  root = path.resolve(__dirname, "../../data/events"),
) {
  const db = new DatabaseSync(":memory:");
  try {
    for (const file of fs
      .readdirSync(root)
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      const source = fs.readFileSync(path.join(root, file), "utf8");
      for (const statement of file.startsWith("00")
        ? [source]
        : source.split(/;\s*\n/)) {
        if (!statement.trim()) continue;
        try {
          db.exec(statement);
        } catch (e) {
          throw Error(file + " " + statement.slice(0, 90) + " " + e.message);
        }
      }
    }
    const list = db.prepare("SELECT * FROM event ORDER BY no").all();
    if (!list.length) throw Error("事件目录不能为空");
    const legacySpecs = Object.fromEntries(
      ids.map((id, idx) => [id, { id, slots: slots[idx] }]),
    );
    return list.map((row, i) => {
      const n = row.no;
      const check = (ok, msg) => {
        if (!ok) throw Error(row.id + " #" + n + " " + msg);
      };
      check(n === i + 1, "事件编号不连续");
      const isLegacy = row.handler === "legacy";
      const legacy = legacySpecs[row.id];
      check(isLegacy === !!legacy, "事件处理器与旧回调表不匹配");
      // 仅打包实际声明的条件，旧事件不附加默认过滤器。
      const audience = db.prepare("SELECT * FROM event_audience WHERE no=?").get(n);
      if (audience) {
        for (const key of ["club_tags", "league_tags", "archetype_tags"]) {
          if (audience[key]) row[key] = audience[key].split(",");
        }
        if (audience.subject) row.subject = audience.subject;
      }
      row.rounds = JSON.parse(row.rounds);
      check(
        Array.isArray(row.rounds) && row.rounds.some((x) => x >= 2 && x <= 11),
        "无活动回合",
      );
      row.texts = db
        .prepare("SELECT body FROM event_text WHERE no=? ORDER BY variant")
        .all(n)
        .map((t) => t.body);
      check(row.texts.length > 0 && !!row.texts[0], "缺少正文");
      const found: string[] = [
        ...new Set<string>(row.texts.join("").match(/\{[^}]*\}/g) || []),
      ].sort();
      check(
        !/[{}]/.test(row.texts.join("").replace(/\{[a-zA-Z0-9_]+\}/g, "")),
        "存在未闭合或非法模板参数",
      );
      if (isLegacy)
        check(
          JSON.stringify(found) === JSON.stringify(legacy.slots),
          "旧事件模板参数不匹配",
        );
      else
        check(
          row.subject === "market"
            ? found.length === 1 && found[0] === "{target}"
            : found.every((k) => k === "{player}") &&
              found.length <= 1 &&
              (row.handler !== "club" || found.length === 0),
          "模板参数不合法",
        );
      row.options = db
        .prepare("SELECT * FROM event_option WHERE no=? ORDER BY idx")
        .all(n);
      check(
        isLegacy
          ? row.options.length >= 2 && row.options.length <= 3
          : row.options.length >= 2,
        "选项数量不合法",
      );
      row.options.forEach((o, j) => {
        check(j === o.idx, "选项顺序错误");
        o.effects = db
          .prepare(
            "SELECT stat,delta FROM event_effect WHERE no=? AND idx=? ORDER BY stat",
          )
          .all(n, j);
        o.edge = db
          .prepare("SELECT * FROM event_edge WHERE no=? AND idx=?")
          .get(n, j);
        if (!isLegacy) check(o.label && o.effects.length, "选项缺少动作");
      });
      if (row.handler === "follow")
        check(
          db.prepare("SELECT no FROM event_edge WHERE target=?").get(n),
          "后续事件不可达",
        );
      return row;
    });
  } finally {
    db.close();
  }
};
