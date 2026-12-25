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
    if (list.length !== 100)
      throw Error("事件目录必须含 100 项，实际 " + list.length);
    return list.map((row, i) => {
      const n = row.no;
      const check = (ok, msg) => {
        if (!ok) throw Error(row.id + " #" + n + " " + msg);
      };
      check(
        n === i + 1 && row.id === (ids[i] || "story_" + n),
        "事件编号或处理器不匹配",
      );
      check(n <= 31 === (row.handler === "legacy"), "处理器不匹配");
      row.rounds = JSON.parse(row.rounds);
      check(
        row.rounds.some((x) => x >= 2 && x <= 11),
        "无活动回合",
      );
      row.texts = db
        .prepare("SELECT body FROM event_text WHERE no=? ORDER BY variant")
        .all(n)
        .map((t) => t.body);
      const found = [
        ...new Set(row.texts.join("").match(/\{[^}]*\}/g) || []),
      ].sort();
      if (n <= 31)
        check(
          JSON.stringify(found) === JSON.stringify(slots[i]),
          "模板参数不匹配",
        );
      else
        check(
          row.texts[0] &&
            found.every((k) => k === "{player}") &&
            (row.handler === "club" || [85, 89, 93, 94, 95, 96].includes(n)
              ? found.length === 0
              : found.length === 1),
          "缺少正文或模板参数错误",
        );
      row.options = db
        .prepare("SELECT * FROM event_option WHERE no=? ORDER BY idx")
        .all(n);
      check(
        row.options.length === (n <= 21 || [29, 31].includes(n) ? 3 : 2),
        "选项缺失",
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
        if (n > 31) check(o.label && o.effects.length, "选项缺少动作");
      });
      if (n > 84)
        check(
          row.handler === "follow" &&
            db
              .prepare(
                "SELECT no FROM event_edge WHERE target=? AND no BETWEEN 32 AND 84",
              )
              .get(n),
          "后续不可达",
        );
      return row;
    });
  } finally {
    db.close();
  }
};
