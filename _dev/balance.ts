// 使用同一套决策策略重放旧版与新版，避免在生产逻辑中插入统计分支。
const fs = require("node:fs");
const assert = require("node:assert/strict");
const baseline = process.argv.includes("--baseline");
const html = baseline
  ? require("node:child_process").execFileSync(
      "git",
      ["show", "460a581:index.html"],
      { encoding: "utf8", maxBuffer: 32000000 },
    )
  : fs.readFileSync("index.html", "utf8");
const script = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(
    "while (spawned < targetCount",
    "s.quota = Math.max(0,targetCount-spawned); while (spawned < targetCount",
  )
  .replace("const Engine = {", "const Engine = {totalWage,");
require("node:vm").runInThisContext(script);
const E = globalThis["FD_ENGINE"];
const clubs = [
  "eng_man_red",
  "eng_south_gulls",
  "esp_mad_white",
  "ita_mil_inter",
  "ger_dor_yellow",
  "fra_par_crown",
];
const rows = [];
function replay(seed) {
  let x = seed;
  E.setRng(() => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296);
  const club = clubs[seed % clubs.length];
  const s = E.newGame(club);
  const seen = new Map();
  const people = new Map();
  const fingerprints = new Map();
  const logs = [];
  for (let year = 1; year <= 10; year++) {
    const row = {
      seed,
      club,
      year,
      normal: 0,
      repeat: 0,
      miss: 0,
      quota: 0,
      actions: [],
      signed: 0,
      intake: [],
      growth: [],
    };
    logs.push(row);
    if (s.world) {
      s.world.level = (seed % 5) + 1;
      const list = E.academyList(s);
      for (const p of list) row.intake.push(p.potential);
      const a = E.academyAction(s, "keep", 0);
      if (a.ok) {
        row.signed++;
        E.academyAction(
          s,
          ["focus", "loan", "promote"][Math.floor(seed / 6) % 3],
          s.world.youth.length - 1,
        );
      }
    } else if (s.youthProspect) row.intake.push(s.youthProspect.potential);
    if (!s.sponsor) E.chooseSponsor(s, "safe");
    while (!s.gameOver && s.round < 12) {
      if (!s.coach) E.hireInterim(s);
      const turn = E.absTurn(s);
      if (s.round === 1) s.quota = 0;
      if (s.world) {
        assert(s.inboxEvents.length <= 2);
        for (const card of s.inboxEvents) {
          const cause = card.no === 7 && s.lockerRoom < 50 ? "不和" : "固定";
          const key = card.eventId + cause;
          assert(
            !(turn - fingerprints.get(key) < 36),
            "重复剧情 " + seed + " " + key,
          );
          fingerprints.set(key, turn);
        }
      }
      const ordinary = s.inboxEvents.filter(
        (e) => !e.isFlag && ![13, 14].includes(e.no),
      );
      row.quota += s.quota || 0;
      row.miss += Math.max(0, (s.quota || 0) - ordinary.length);
      for (const e of ordinary) {
        row.normal++;
        if (turn - seen.get(e.eventId) < 36) row.repeat++;
        seen.set(e.eventId, turn);
        if (s.world && e.args.pid) {
          const key = e.eventId + "@" + e.args.pid;
          assert(!(turn - people.get(key) < 24), "人物重复 " + seed);
          people.set(key, turn);
        }
      }
      for (const e of [...s.inboxEvents]) {
        if (s.gameOver) break;
        const chosen = e.options.findIndex(
          (_, i) => E.resolveEvent(s, e.uid, (seed + i) % e.options.length).ok,
        );
        if (chosen < 0) {
          if (!baseline) throw Error(seed + " " + e.eventId);
          row["stop"] = "旧版无可用选项 " + e.eventId;
          return logs;
        }
        row.actions.push([s.round, e.no, (seed + chosen) % e.options.length]);
        assert(!E.resolveEvent(s, e.uid, 0).ok);
      }
      if (s.gameOver) break;
      if (!s.coach) E.hireInterim(s);
      const r = E.advanceRound(s);
      assert(r.ok, seed + " " + r.message);
    }
    Object.assign(row, {
      cash: s.cash,
      ffp: s.ffpMargin,
      wages: E.totalWage(s),
      value: s.squad.reduce((n, p) => n + p.market_value_m, 0),
      stars: s.squad.filter((p) => p.ability >= 90).length,
      size: s.squad.length,
      stop: s.gameOver?.title,
    });
    if (s.world) {
      Object.assign(row, {
        started:
          s.world.started -
          logs.slice(0, -1).reduce((n, r) => n + r.started, 0),
        closed:
          s.world.closed - logs.slice(0, -1).reduce((n, r) => n + r.closed, 0),
      });
      assert(!s.world.queue.some((q) => q.until < E.absTurn(s)));
    }
    if (s.gameOver || year === 10) break;
    const prev = new Map(s.squad.map((p) => [p.player_id, p.ability]));
    assert(E.nextSeason(s).ok);
    for (const p of s.squad) {
      if (prev.has(p.player_id))
        row.growth.push(p.ability - Number(prev.get(p.player_id)));
      if (p.profile) assert(p.ability <= p.profile.limit);
    }
  }
  return logs;
}
const count = Number(process.env.CAREERS || 1000);
for (let seed = 1; seed <= count; seed++) {
  const logs = replay(seed);
  if (seed <= 3) assert.deepEqual(logs, replay(seed));
  rows.push(...logs);
}
const report = [];
for (let y = 0; y <= 10; y++) {
  const sample = y ? rows.filter((r) => r.year === y) : rows;
  const sum = (k) => sample.reduce((a, r) => a + (r[k] ?? 0), 0);
  const stats = (v) =>
    [0.5, 0.9].map(
      (p) => v.sort((a, b) => a - b)[Math.floor(v.length * p)] ?? null,
    );
  const pa = sample.flatMap((r) => r.intake);
  report.push({
    season: y || "总计",
    samples: sample.length,
    repeat: sum("repeat") / sum("normal"),
    missing: sum("miss") / sum("quota"),
    cards: sum("normal"),
    quota: sum("quota"),
    bands: [55, 70, 80, 85, 90, 95].map(
      (lo, i) =>
        pa.filter((n) => n >= lo && n < [70, 80, 85, 90, 95, 100][i]).length,
    ),
    signed: sum("signed") / pa.length,
    stars: sum("stars") / sum("size"),
    growth: stats(sample.flatMap((r) => r.growth)),
    loss: sample.filter((r) => r.ffp < 0).length / sample.length,
    started: sum("started"),
    closed: sum("closed"),
    ...Object.fromEntries(
      ["cash", "wages", "value", "ffp"].map((k) => [
        k,
        stats(sample.map((r) => r[k])),
      ]),
    ),
    stopped: sample.filter((r) => r.stop).length,
  });
}
const stops = {};
for (const r of rows) if (r.stop) stops[r.stop] = (stops[r.stop] || 0) + 1;
report[0].reasons = stops;
const name = baseline ? "baseline" : "career";
fs.writeFileSync(name + ".log", JSON.stringify(rows));
fs.writeFileSync(name + "-balance.json", JSON.stringify(report, null, 2));
console.log(report[0]);
// 用两边都已到达的同种子同赛季配对，防止生存期差异扭曲比较。
if (!baseline && fs.existsSync("baseline.log")) {
  const old = JSON.parse(fs.readFileSync("baseline.log", "utf8"));
  const key = (r) => r.seed + "-" + r.club + "-" + r.year;
  const prior = new Map(old.map((r) => [key(r), r]));
  const current = rows.filter((r) => prior.has(key(r)));
  function measures(list) {
    const sum = (k) => list.reduce((n, r) => n + r[k], 0);
    return {
      samples: list.length,
      repeat: sum("repeat") / sum("normal"),
      missing: sum("miss") / sum("quota"),
    };
  }
  const before = measures(current.map((r) => prior.get(key(r))));
  const after = measures(current);
  console.log({ before, after });
  assert(after.repeat <= before.repeat * 0.7);
  assert(after.missing <= before.missing + 0.05);
  fs.writeFileSync(
    "matched-balance.json",
    JSON.stringify({ before, after }, null, 2),
  );
}
