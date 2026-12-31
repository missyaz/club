// 从交付物跑完整赛季，核对世界比赛、积分、升降与任职，不为每支球队各模拟一遍。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const context = vm.createContext({ console });
vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], context);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);
const db = E.CLUBS_DB;
const pairs = db.notes.domestic;
const active = (league: string) =>
  db.clubs.find((c) => c.league === league).club_id;
const load = (s) => E.ensureStateV11(JSON.parse(JSON.stringify(s)));

assert.equal(db.clubs.length, 300);
assert.equal(new Set(db.clubs.map((c) => c.club_id)).size, 300);
assert.equal(db.leagues.length, 16);
assert.equal(pairs.length, 8);
for (const pair of pairs) {
  for (const league of [pair.top, pair.lower]) {
    const count = league === "英冠" ? 24 : pair.size;
    const s = E.newGame(active(league));
    assert.equal(s.leagueTeams.length, count);
    assert.equal(s.schedule.length, 2 * (count - 1));
    assert.ok(E.leagueRule(league).summary);
    assert.ok(s.coach && s.squad.length >= 11 && s.cash > 0);
    const games = new Set();
    for (const round of s.schedule) {
      assert.equal(new Set(round.flat()).size, count);
      for (const [h, a] of round) games.add(h + "/" + a);
    }
    assert.equal(games.size, count * (count - 1));
  }
}

// 旧赛制下已经结算的欧战保留记录，但不能给次级球队继续派发新欧战。
{
  const s = E.newGame(active("西乙"));
  delete s.career.sim.competitions;
  delete s.domesticCupRun;
  s.cupRun = {
    season: 1,
    name: "欧联",
    earnedM: 10,
    stageIdx: 1,
    nodes: [{ round: 6, status: "won" }, { round: 7, status: "pending" }],
  };
  s.round = 7;
  const loaded = load(s);
  assert.ok(!loaded.cupRun.qualified && loaded.cupRun.eliminated);
  assert.equal(loaded.cupRun.nodes.length, 1);
  assert.equal(loaded.cupRun.earnedM, 10);
  assert.equal(loaded.cash, s.cash);
}

function play(s, turn: number) {
  s.round = turn;
  s.trust = 100;
  E.beginRound(s);
  assert.equal(s.gameOver, null);
}

function matchSide(side, goals: number) {
  const appeared = [...side.lineup, ...side.substitutes];
  assert.equal(new Set(appeared).size, appeared.length);
  assert.equal(side.scorers.length, goals);
  for (const { goal, assist } of side.scorers) {
    assert.ok(appeared.includes(goal));
    if (assist) assert.ok(assist !== goal && appeared.includes(assist));
  }
}

{
  const s = E.newGame(active("西乙"));
  for (const turn of [5, 6, 7, 9, 10, 11]) {
    play(s, turn);
    for (const row of s.lastWindow.results) {
      const f = E.domesticFixtureAt(s, s.league, row.round, s.clubId);
      assert.equal(row.home, f.homeId === s.clubId);
      assert.equal(row.gf, row.home ? f.hg : f.ag);
      assert.equal(row.ga, row.home ? f.ag : f.hg);
      assert.deepEqual(row.lineup, row.home ? f.left.lineup : f.right.lineup);
    }
  }
  // 两场跨档、跨国且主客互换，16 强仍须同国回避，所有决赛在中立场地。
  const cups = E.worldCompetitions(s);
  assert.equal(s.cupRun.qualified, false);
  assert.equal(new Set([...cups.ucl.teams, ...cups.uel.teams]).size, 40);
  for (const cup of [cups.ucl, cups.uel]) {
    assert.equal(cup.teams.length, cup.kind === "ucl" ? 24 : 16);
    assert.equal(cup.pots.length, 4);
    for (const pot of cup.pots) assert.equal(pot.length, cup.teams.length / 4);
    for (const id of cup.teams) {
      const games = cup.rounds.slice(0, 2).flat().filter((g) => [g.homeId, g.awayId].includes(id));
      assert.equal(games.length, 2);
      assert.equal(games.filter((g) => g.homeId === id).length, 1);
      assert.equal(new Set(games.flatMap((g) => [g.homeId, g.awayId])).size, 3);
    }
    for (const g of cup.rounds.slice(0, 3).flat()) {
      assert.notEqual(E.domesticLeague(s, g.homeId), E.domesticLeague(s, g.awayId));
      if (g.stage < 2) assert.ok(!cup.pots.some((p) => p.includes(g.homeId) && p.includes(g.awayId)));
      else assert.notEqual(cup.qualified.indexOf(g.homeId) < 8, cup.qualified.indexOf(g.awayId) < 8);
    }
  }
  for (const { top, lower } of pairs) {
    const cup = cups.domesticCups[top];
    assert.equal(cup.rounds[0].length, cup.teams.length - 32);
    assert.equal(cup.rounds[1].length, 16);
    assert.ok(cup.rounds[0].every((g) => ![g.homeId, g.awayId].includes(cup.teams[0])));
    for (const g of cup.rounds.slice(0, 3).flat()) {
      if (E.domesticLeague(s, g.awayId) === lower)
        assert.equal(E.domesticLeague(s, g.homeId), lower);
    }
  }
  for (const cup of [cups.ucl, cups.uel, ...Object.values<any>(cups.domesticCups)]) {
    assert.ok(cup.rounds[5][0].neutral && cup.champion);
    assert.equal(s.career.sim.heritage.champions[1][cup.name], cup.champion);
  }
  // 用逐场赛果独立重算双方的积分与得失球，逐一与 16 张积分表比对。
  const seen = new Set();
  for (const league of db.leagues) {
    const rows = E.domesticTable(s, league);
    const rounds = 2 * (rows.length - 1);
    for (const team of rows) {
      let gf = 0;
      let ga = 0;
      let pts = 0;
      for (let rd = 1; rd <= rounds; rd++) {
        const f = E.domesticFixtureAt(s, league, rd, team.clubId);
        const home = team.clubId === f.homeId;
        const us = home ? f.hg : f.ag;
        const them = home ? f.ag : f.hg;
        gf += us;
        ga += them;
        pts += us > them ? 3 : us === them ? 1 : 0;
        if (!home) continue;
        assert.deepEqual(E.domesticFixtureAt(s, league, rd, f.awayId), f);
        matchSide(f.left, f.hg);
        matchSide(f.right, f.ag);
        seen.add(f.id);
      }
      assert.deepEqual(
        [team.p, team.pts, team.gf, team.ga],
        [rounds, pts, gf, ga],
      );
    }
  }
  const expected = db.leagues.reduce((sum, league) => {
    const count = E.domesticTable(s, league).length;
    return sum + count * (count - 1);
  }, 0);
  assert.equal(seen.size, expected);
  const loaded = load(s);
  const before = JSON.stringify(E.footballWorld(loaded));
  E.startDomesticRound(loaded);
  assert.equal(JSON.stringify(E.footballWorld(loaded)), before);
  const firstChina = E.domesticTable(loaded, "中甲")[0].clubId;
  const cashBefore = E.footballWorld(loaded).clubs[firstChina].cash;
  loaded.round = 12;
  E.runAudit(loaded);
  const sim = E.footballWorld(loaded);
  E.resolveDomesticSeason(loaded);
  assert.equal(
    sim.clubs[firstChina].cash,
    Math.round((cashBefore + 2) * 10) / 10,
  );
  for (const { top, lower, size } of pairs) {
    const first = E.domesticTable(loaded, top);
    const second = E.domesticTable(loaded, lower);
    assert.equal(sim.heritage.champions[1][top], first[0].clubId);
    assert.equal(sim.heritage.champions[1][lower], second[0].clubId);
    const count = size === 20 ? 3 : 2;
    const up = second.filter(
      (t) => E.domesticLeague(loaded, t.clubId, true) === top,
    );
    const down = first.filter(
      (t) => E.domesticLeague(loaded, t.clubId, true) === lower,
    );
    assert.equal(up.length, count);
    assert.deepEqual(down, first.slice(-count));
    if (lower === "英冠") {
      assert.deepEqual(up.slice(0, 2), second.slice(0, 2));
      assert.ok(up[2].rank <= 6);
    } else assert.deepEqual(up, second.slice(0, count));
  }
}

// 玩家卡在升级线；积分榜上一支后台球队遭遇相同的赤字处罚，升级资格顺延一名。
for (const { top, lower, size, bonus } of pairs.slice(1)) {
  const s = E.newGame(active(lower));
  const up = size === 20 ? 3 : 2;
  s.round = 12;
  s.trust = 100;
  s.leagueTeams.slice(1).forEach((t, i) => {
    s.table[t.id].pts = 90 - i * 2;
  });
  s.table.player.pts = 91 - up * 2;
  const rival = s.leagueTeams[up].clubId;
  const club = db.clubs.find((c) => c.club_id === rival);
  E.footballWorld(s).clubs[rival] = {
    cash: 10,
    wageCap: club.finance.wage_cap_k,
    ffpMargin: -10,
    arrivals: [],
    reputation: club.reputation,
    coach: club.current_coach,
  };
  assert.equal(E.standings(s).find((r) => r.isPlayer).rank, up + 1);
  E.runAudit(s);
  assert.equal(s.audit.finalRank, up);
  assert.equal(s.audit.leagueReward.bonus, bonus);
  assert.equal(s.audit.promotion.nextLeague, top);
  assert.equal(E.domesticLeague(s, rival, true), lower);
  const next = load(s);
  assert.ok(E.nextSeason(next).ok);
  assert.equal(next.league, top);
  assert.equal(next.board.target_max_rank, size - up);
  assert.equal(next.table.player.p, 0);
  assert.equal(next.history.at(-1).league, lower);
  const all = [top, lower].flatMap((league) =>
    E.domesticTable(next, league).map((r) => r.clubId),
  );
  assert.equal(new Set(all).size, size * 2);
}

// 被扣分的玩家从第 17 滑落，降级不重建球队。最低级别末段不继续降。
{
  const s = E.newGame(active("西甲"));
  s.round = 12;
  s.trust = 100;
  s.ffpMargin = -10;
  s.leagueTeams.slice(1).forEach((t, i) => {
    s.table[t.id].pts = 115 - i * 5;
  });
  s.table.player.pts = 38;
  E.runAudit(s);
  assert.equal(s.audit.finalRank, 18);
  assert.equal(s.audit.promotion.nextLeague, "西乙");
  assert.ok(E.nextSeason(s).ok);
  assert.equal(s.board.target_max_rank, 3);
  s.round = 12;
  s.trust = 100;
  s.leagueTeams.slice(1).forEach((t) => {
    s.table[t.id].pts = 5;
  });
  E.runAudit(s);
  assert.equal(s.audit.finalRank, 20);
  assert.equal(s.audit.promotion.nextLeague, "西乙");
}

// 跨国季中接任，不重新开赛。接手前仍能查阅该队当时的首发和进球。
{
  const s = E.newGame(active("西乙"));
  play(s, 5);
  const old = s.clubId;
  assert.ok(E.leaveOffice(s).ok);
  assert.ok(E.advanceUnemployed(s).ok);
  const id = E.vacanciesNow(s).find((c) => E.domesticLeague(s, c) === "德乙");
  const prior = E.domesticTable(s, "德乙").find((c) => c.clubId === id);
  const game = E.domesticFixtureAt(s, "德乙", 13, id);
  const nextGame = E.domesticFixtureAt(s, "德乙", 14, id);
  assert.equal(nextGame.hg, undefined);
  E.footballWorld(s).applications[id] = {
    result: "offered",
    until: E.worldTurn(s),
  };
  const hired = E.respondVacancy(s, id, true).state;
  assert.equal(hired.table.player.p, 13);
  assert.equal(hired.table.player.pts, prior.pts);
  assert.equal(hired.rank, prior.rank);
  assert.deepEqual(E.domesticFixtureAt(hired, "德乙", 13, id), game);
  play(hired, 7);
  assert.equal(hired.table.player.p, 18);
  assert.equal(E.domesticFixtureAt(hired, "德乙", 14, id).id, nextGame.id);
  assert.equal(
    E.domesticTable(hired, "西乙").find((c) => c.clubId === old).p,
    20,
  );
}
// 老东家已降级，待业读档仍保留离任时英超赛程。重新受聘才切换至当季英冠。
{
  const id = db.clubs.find((c) => c.display_name === "伯恩利").club_id;
  const s = E.newGame(id);
  const oldSchedule = JSON.stringify(s.schedule);
  assert.ok(E.leaveOffice(s).ok);
  while (s.round < 11) assert.ok(E.advanceUnemployed(s).ok);
  E.footballWorld(s).domestic.groups.英超.table[id].pts = 0;
  assert.ok(E.advanceUnemployed(s).ok);
  assert.ok(E.advanceUnemployed(s).ok);
  const waiting = load(s);
  assert.equal(JSON.stringify(waiting.schedule), oldSchedule);
  assert.equal(E.domesticLeague(waiting, id), "英冠");
  assert.ok(E.vacanciesNow(waiting).includes(id));
  E.footballWorld(waiting).applications[id] = {
    result: "offered",
    until: E.worldTurn(waiting),
  };
  const back = E.respondVacancy(waiting, id, true).state;
  assert.equal(back.league, "英冠");
  assert.equal(back.schedule.length, 46);
  assert.equal(back.board.target_max_rank, 6);
  assert.equal(back.table.player.p, 0);
}
console.log("300 队赛程、逐场首发进球、两级升降、财务扣分和季中接任通过");
