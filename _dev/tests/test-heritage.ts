// 在最终离线包的闭包中运行，与网页和微信共用同一套经营逻辑。
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const source = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(
    "const Engine = {",
    "const Engine = { recordDomesticFixture, recordCoachTerm, recordClubTransfer, recordLeagueChampion, historyLeaders, readRecords, heritage, historyDesk, finishHeritage, beginOperations, collectCandidates, historyEleven, scoreAwardPool, recordCupHistory, getScoutBonus, worldPersonKey, recordGate, ticketEntries, leaveOffice, advanceUnemployed,",
  );
const context: any = { console };
vm.runInNewContext(source, context);
const E = context.FD_ENGINE;
E.setRng(E.NEWGEN.stream("club-tests"));
const fresh = () => E.newGame("eng_man_red");
function turn(s, year: number, round: number) {
  s.career.sim.year = s.season = year;
  s.career.sim.turn = s.round = round;
}

const rival = "eng_south_gulls";
function player(key: string, position = "前锋", age = 17) {
  return {
    player_id: key,
    name: "同名小将",
    position,
    age,
    is_newgen: true,
    academyClub: "eng_man_red",
  };
}
function side(players: any[], scorers: any[] = []) {
  return { players, lineup: players.map(E.worldPersonKey), scorers };
}
function lines(s, page: string) {
  const labels: string[] = [];
  E.historyDesk(s, page, (line) => labels.push(line));
  assert(labels.length > 0);
  assert(!labels.some((line) => line.includes("undefined")));
  return labels.join(" ");
}
function fixture(s, rd: number, left, right = side([])) {
  return E.recordDomesticFixture(
    s,
    s.league,
    rd,
    s.clubId,
    rival,
    left.scorers.length,
    right.scorers.length,
    left,
    right,
  );
}

// 分期和主帅任期均以实际签约为准。球队从同一场比赛取出场和进球，不追认传闻或同名。
{
  const s = fresh();
  const h = E.heritage(s);
  const club = h.clubs[s.clubId];
  const a = player("former");
  const b = player("twin");
  const junior = player("youth");
  const unknown = player("unknown", "中场", undefined);
  delete unknown.age;
  const start = club.coaches.length;
  E.recordCoachTerm(s, s.clubId, s.coach);
  turn(s, 1, 3);
  E.recordCoachTerm(s, s.clubId, null);
  E.recordCoachTerm(s, s.clubId, { name: "继任者", coach_id: "new" });
  assert.equal(club.coaches.length, start + 1);
  assert.equal(club.coaches[0].until, 3);
  E.recordClubTransfer(s, a, s.clubId, rival, 40);
  E.recordClubTransfer(s, b, "", s.clubId, 10);
  assert.equal(s.director.tacticalDivergence, 0, "不能用残缺的历史转会记录判定战术分歧");
  E.recordClubTransfer(s, junior, s.clubId, "", 18);
  assert.equal(club.sales[1].fee, 40);
  assert.equal(h.clubs[rival].buys[1].fee, 40);
  assert.equal(club.buys[1].fee, 10);
  const first = side(
    [a, junior, unknown],
    [
      { goal: a.player_id, assist: junior.player_id },
      { goal: junior.player_id, assist: a.player_id },
      { goal: unknown.player_id, assist: a.player_id },
    ],
  );
  fixture(s, 1, first);
  fixture(s, 1, first);
  assert.equal(club.people.former.total[0], 1);
  assert.equal(club.people.former.total[2], 2);
  assert.equal(club.people.unknown.total[1], 1);
  assert(!club.people.twin);
  const youngest = E.historyLeaders(club)[3];
  assert.equal(youngest[0], 17);
  assert.equal(youngest[1].length, 2);
  a.age++;
  const noGoal = side([a, b], [{ goal: b.player_id }]);
  assert.equal(fixture(s, 2, side([junior]), noGoal).length, 0);
  const brace = side([a, b], [{ goal: a.player_id }, { goal: a.player_id }]);
  const revenge = fixture(s, 3, side([junior]), brace);
  assert.equal(revenge.length, 1);
  assert(revenge[0].includes("2 球"));
  fixture(s, 3, side([junior]), brace);
  assert.equal(h.revenge.length, 1);
  assert.equal(s.news.filter((n) => n.tag === "旧将反戈").length, 1);
  assert.equal(s.fanFeed.filter((n) => n.tag === "旧将反戈").length, 1);
  assert.equal(h.clubs[rival].people.former.total[1], 2);
  assert.equal(club.people.former.total[1], 1);
  const merged = E.collectCandidates(h).find((p) => p.key === "former");
  assert.equal(merged.goals, 3);
  assert.equal(merged.games, 3);
  // 新闻被清空后，反戈仍可从球员和双方队史查询。
  s.news = [];
  const loaded = JSON.parse(JSON.stringify(s));
  assert.match(lines(loaded, "history:revenge:" + rival), /打进 2 球/);
  assert.match(lines(loaded, "history:terms:" + s.clubId), /€40M/);
  const book = loaded.career.sim.clubs[s.clubId].gates[1];
  const receipts = E.ticketEntries(loaded, book);
  assert.equal(receipts.length, 3);
  assert.equal(receipts[0].awayId, rival);
  assert.equal(receipts[0].price, 28);
  assert.equal(receipts[0].revenue, E.clubOperations(loaded).ticketLedger[0].cashReceived);
}
{
  const s = fresh();
  const h = E.heritage(s);
  const p = player("under", "中场", 20);
  const senior = player("over", "前锋", 21);
  const team = [
    "门将",
    "中卫",
    "中卫",
    "边后卫",
    "边后卫",
    "中场",
    "中场",
    "边锋",
    "前锋",
  ].map((pos, index) => player("veteran_" + index, pos, 28));
  fixture(s, 1, side([...team, p, senior], [{ goal: p.player_id }]));
  p.age = 21;
  p.position = "边锋";
  fixture(
    s,
    2,
    side([], []),
    side(
      [p, senior],
      [
        { goal: p.player_id },
        { goal: senior.player_id },
        { goal: senior.player_id },
        { goal: senior.player_id },
        { goal: senior.player_id },
      ],
    ),
  );
  // 总监离任后由新总监获得旧主的冠军及达标分。
  s.career.sim.unemployed = true;
  h.clubs[s.clubId].seasons[1].rank = 1;
  E.recordLeagueChampion(s, s.league, s.clubId);
  E.finishHeritage(s);
  const awards = h.awards[1];
  assert.equal(awards.youth.key, p.player_id);
  assert.equal(awards.gold.key, senior.player_id);
  assert.equal(awards.eleven.length, 11);
  const chosen = awards.eleven.filter((entry) => entry.key);
  assert.equal(new Set(chosen.map((entry) => entry.key)).size, 11);
  assert.equal(chosen.filter((entry) => entry.role === 0).length, 1);
  if (awards.director.key === "player")
    assert(awards.director.reason.includes("奖杯 +0"));
  const frozen = JSON.stringify(awards);
  p.name = "改名";
  E.recordLeagueChampion(s, s.league, rival);
  E.finishHeritage(s);
  assert.equal(JSON.stringify(h.awards[1]), frozen);
  assert.equal(h.champions[1][s.league], s.clubId);
  const loaded = JSON.parse(JSON.stringify(s));
  const records = E.readRecords(
    E.heritage(loaded),
    1,
    h.clubs[s.clubId].seasons[1].leaders,
  );
  assert.equal(records[0][1].length, 11);
  assert.equal(records[0][1][0][1], 101);
  for (const page of [
    "history",
    "history:awards",
    "history:league",
    "history:league:英超",
    "history:club:" + s.clubId,
    "history:titles",
    "history:terms",
    "history:records",
    "history:xi",
    "history:revenge",
    "history:dynasty",
  ]) {
    lines(loaded, page);
  }
  const thin = E.historyEleven(
    E.scoreAwardPool([
      {
        key: "solo",
        name: "多面手",
        games: 1,
        goals: 0,
        assists: 0,
        team: 0,
        clean: 0,
        positions: 15,
      },
    ]),
  );
  assert.equal(thin.filter((entry) => entry.key).length, 1);
}
// 连续三季三人各满十场。首次基准、追平及次级联赛冠军均不延长对应的连胜记录。
{
  const s = fresh();
  const h = E.heritage(s);
  const club = h.clubs[s.clubId];
  const initial = JSON.stringify(s.career.achievements);
  const academy = ["a", "b", "c"].map((key) => player(key));
  for (let year = 1; year <= 5; year++) {
    turn(s, year, 1);
    E.beginOperations(s);
    const players = year === 5 ? [academy[0]] : academy;
    for (let rd = 1; rd <= 10; rd++) {
      const events = rd <= Math.min(year, 4) ? [{ goal: "a" }] : [];
      fixture(s, rd, side(players, events));
    }
    turn(s, year, 12);
    E.recordLeagueChampion(s, s.league, year === 5 ? rival : s.clubId);
    E.finishHeritage(s);
    E.finishHeritage(s);
    const [titles, youth, records] = club.streaks;
    if (year === 1) assert.equal(records.count, 0);
    if (year === 3) {
      assert.equal(titles.first, 3);
      assert.equal(youth.first, 3);
      assert.equal(records.first, undefined);
    }
    if (year === 4) assert.equal(records.first, 4);
    if (year === 5) {
      assert.equal(titles.count, 0);
      assert.equal(youth.count, 0);
      assert.equal(records.count, 0);
      assert.equal(titles.first, 3);
      assert.equal(records.first, 4);
    }
  }
  assert.equal(JSON.stringify(s.career.achievements), initial);
  assert.equal(club.people.a.total[0], 50);
  assert.equal(club.people.a.total[3], 17);
  assert.equal(club.people.a.total[7], 101);
  const second = fresh();
  second.league = "英冠";
  fixture(second, 1, side(academy));
  E.recordLeagueChampion(second, "英冠", second.clubId);
  E.finishHeritage(second);
  assert.equal(E.heritage(second).clubs[second.clubId].streaks[0].count, 0);
}
console.log("历史测试通过 · 真实事件、队史并列、反戈、年度评奖、跨季王朝");
