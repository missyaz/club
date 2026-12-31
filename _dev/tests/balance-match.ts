// 直接调用离线包的正式抽样与世界时钟。只报分布，不用目标胜率决定是否通过。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const engine = vm.runInThisContext(
  script.replace("const Engine = {", "const Engine = { expectedGoals, domesticTable,") +
    "\nFD_ENGINE;",
);

const sampleSize = 30000;
const rounded = (value: number) => Number(value.toFixed(3));
const distribution = [];
for (let gap = -30; gap <= 30; gap += 5) {
  const random = engine.NEWGEN.stream("match-distribution/" + gap);
  const [home, away] = engine.expectedGoals(gap);
  let wins = 0;
  let draws = 0;
  let goals = 0;
  for (let i = 0; i < sampleSize; i++) {
    const { hg, ag } = engine.simulateScore(gap, random);
    wins += Number(hg > ag);
    draws += Number(hg === ag);
    goals += hg + ag;
  }
  distribution.push({
    gap,
    homeXg: rounded(home),
    awayXg: rounded(away),
    winPct: rounded(100 * wins / sampleSize),
    drawPct: rounded(100 * draws / sampleSize),
    lossPct: rounded(100 * (sampleSize - wins - draws) / sampleSize),
    goals: rounded(goals / sampleSize),
  });
}
console.table(distribution);

// 可选的十季观察使用待业旁观，五大联赛全部交给 AI。前四和中游按开档声望固定分组。
if (process.argv.includes("--seasons")) {
  engine.setRng(engine.NEWGEN.stream("ten-seasons/5"));
  const s = engine.newGame("eng_man_red");
  assert(engine.leaveOffice(s).ok);
  const groups = ["英超", "西甲", "德甲", "意甲", "法甲"].map(league => {
    const ids = engine.CLUBS_DB.clubs.filter(c => c.league === league)
      .sort((a, b) => b.reputation - a.reputation)
      .map(c => c.club_id);
    const middle = Math.floor(ids.length / 2);
    return {
      league,
      top: new Set(ids.slice(0, 4)),
      middle: new Set(ids.slice(middle - 2, middle + 2)),
      previous: new Set(ids),
    };
  });
  const seasons = [];
  const champions = new Map<string, number>();
  while (seasons.length < 10) {
    assert(engine.advanceUnemployed(s).ok);
    if (s.round !== 12) continue;
    const top = [];
    const middle = [];
    const promoted = [];
    let titles = 0;
    let goals = 0;
    let played = 0;
    let peak = 0;
    for (const group of groups) {
      const rows = engine.domesticTable(s, group.league);
      const champion = rows[0].clubId;
      champions.set(champion, (champions.get(champion) ?? 0) + 1);
      titles += Number(group.top.has(champion));
      peak = Math.max(peak, rows[0].pts);
      for (const row of rows) {
        if (group.top.has(row.clubId)) top.push(row);
        if (group.middle.has(row.clubId)) middle.push(row);
        if (!group.previous.has(row.clubId)) promoted.push(row);
        goals += row.gf;
        played += row.p;
      }
      group.previous = new Set(rows.map(row => row.clubId));
    }
    // 只有当季仍在顶级联赛的队伍参与场均积分统计。升班马按与上季名单的差集认定。
    const ppg = rows => rows.length
      ? rounded(rows.reduce((sum, r) => sum + r.pts, 0) / rows.reduce((sum, r) => sum + r.p, 0))
      : null;
    seasons.push({
      year: s.season,
      titles,
      peak,
      goals: rounded(2 * goals / played),
      top: ppg(top),
      middle: ppg(middle),
      promoted: ppg(promoted),
    });
  }
  console.table(seasons);
  console.log("不同冠军数", champions.size, "单队最多夺冠次数", Math.max(...champions.values()));
}
