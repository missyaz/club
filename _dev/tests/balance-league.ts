// 单独度量英超赛果。常规生涯回放包含解雇与跳槽，不能作为完整联赛的分母。
const assert = require("node:assert/strict");
const html = require("node:fs").readFileSync("index.html", "utf8");
require("node:vm").runInThisContext(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
const engine = globalThis["FD_ENGINE"];
const seasons = Number(process.argv[2] ?? 500);
// 可改为西汉姆联（club_735），让争冠队同时由电脑管理，比较玩家身份带来的差异。
const clubId = process.argv[3] ?? "club_679";
assert(Number.isInteger(seasons) && seasons > 0);
const totals = new Map<string, { titles: number; points: number; games: number }>();
let championPoints = 0;
let championLosses = 0;
for (let seed = 1; seed <= seasons; seed++) {
  engine.setRng(engine.NEWGEN.stream("P5-" + seed));
  const s = engine.newGame(clubId);
  assert.equal(s.clubId, clubId);
  // 跳过手动引援和人事决策，防止中途被解雇截断弱赛季。
  for (let round = 2; round <= 11; round++) {
    s.round = round;
    s.trust = 100;
    engine.beginRound(s);
  }
  const table = engine.standings(s);
  assert.equal(table.length, 20);
  championPoints += table[0].pts;
  championLosses += table[0].l;
  for (const row of table) {
    assert.equal(row.p, 38);
    const total = totals.get(row.name) ?? { titles: 0, points: 0, games: 0 };
    if (row.rank === 1) total.titles++;
    total.points += row.pts;
    total.games += row.p;
    totals.set(row.name, total);
  }
}
console.log({
  clubId,
  seasons,
  championPoints: championPoints / seasons,
  championPPG: championPoints / (38 * seasons),
  championLosses: championLosses / seasons,
});
console.table([...totals].map(([name, team]) => ({
  name,
  titles: team.titles,
  titlePct: 100 * team.titles / seasons,
  ppg: (team.points / team.games).toFixed(3),
})).sort((a, b) => b.titles - a.titles));
