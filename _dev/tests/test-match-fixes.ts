const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const context = vm.createContext({ console });
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  script.replace("const Engine = {", "const Engine = {pushEventInstance,"),
  context,
);
const E = context.FD_ENGINE;
function setup() {
  E.setRng(() => 0.3);
  const s = E.newGame("eng_man_red");
  s.newgenSeed = 1;
  return s;
}

// 固定种子验证两项杯赛的出场、分账和单轮双赛。
const cup = setup();
// 这组赛程在执行加时和逐球决胜后可打满欧战六场，覆盖半决赛和决赛的多线结算。
cup.career.sim.seed = 333;
const starters = E.selectBestXI(cup).xi;
const player = starters[0];
const years = player.contract_years;
player.terms = { games: true, extend: true, available: 0 };
player.stats = { season: 1, games: 24, goals: 0, assists: 0 };
const startCash = cup.cash;
let goals = 0;
for (const round of [6, 7, 8, 9, 9, 10, 11]) {
  cup.round = round;
  // 欧战生死战应覆盖同轮联赛中的关注场次。
  cup.lastWindow = {
    round,
    results: [{ round: 32, vipStage: "争冠关键战", gf: 7, ga: 0, result: "W" }],
  };
  const node = E.tickCupRound(cup);
  if (round === 8 && !node) continue;
  assert.equal(node.lineup.length, 11);
  assert.equal(node.scorers.length, node.gf);
  for (const { goal, assist } of node.scorers) {
    const appeared = [...node.lineup, ...node.substitutes];
    assert.ok(appeared.includes(goal));
    if (assist) assert.ok(appeared.includes(assist));
    assert.notEqual(goal, assist);
  }
  goals += node.gf;
  const local = round === 8 ? null : cup.domesticCupRun.nodes.find((n) => n.round === round && n.result);
  if (local) goals += local.gf;
  assert.equal(player.contract_years, years + 1);
  const receipts = E.clubOperations(cup).ticketLedger.reduce((sum, b) => sum + b.cashReceived, 0);
  assert.equal(cup.cash, Math.round((startCash + cup.cupRun.earnedM +
    cup.domesticCupRun.earnedM + receipts - 4) * 10) / 10);
  if (round >= 10) {
    const report = cup.vipBoxReport;
    assert.equal(report.stageLabel, cup.cupRun.name + node.label);
    assert.ok(report.matchLabel.includes(node.opponent));
    assert.equal(report.result, node.result);
    assert.equal(report.moments.length, 3);
  }
}
const cupGames = 6 + cup.domesticCupRun.nodes.filter((n) => n.result).length;
assert.equal(player.terms.available, cupGames);
assert.equal(player.stats.games, 24 + cupGames);
assert.equal(
  cup.squad.reduce((v, p) => v + (p.stats?.goals || 0), 0),
  goals,
);
// 点球和门框补射没有最后一传。逐人核对两项杯赛的实际助攻者，不为每粒进球补造助攻。
const cupAssists = [...cup.cupRun.nodes, ...cup.domesticCupRun.nodes]
  .flatMap(n => n.scorers || [])
  .filter(e => !!e.assist);
assert(cupAssists.length > 0 && cupAssists.length < goals);
for (const p of cup.squad) {
  assert.equal(
    p.stats?.assists || 0,
    cupAssists.filter(e => e.assist === p.player_id).length,
  );
}
assert.equal(
  cup.squad.reduce((v, p) => v + (p.stats?.assists || 0), 0),
  cupAssists.length,
);
const loaded = JSON.parse(JSON.stringify(cup));
assert.equal(E.tickCupRound(loaded), null);
assert.deepEqual(
  loaded.vipBoxReport,
  JSON.parse(JSON.stringify(cup.vipBoxReport)),
);
assert.equal(loaded.cash, cup.cash);
assert.equal(E.findPlayer(loaded, player.player_id).stats.games, 24 + cupGames);

// 同一名租将，只有参加欧战的分支会达到 15 场买断线。
for (const injured of [false, true]) {
  const s = setup();
  s.round = 3;
  s.cash = 500;
  s.wageCap = 10000;
  const wm = E.refreshWindowMarket(s);
  const loanId = wm.loanIds.find((id) =>
    E.transferWillingness(s, E.getTargetDef(s, id)).allowed,
  );
  assert.ok(loanId);
  assert.ok(E.startNegotiation(s, loanId).ok);
  assert.ok(E.signIncoming(s, "games").ok);
  const loan = s.squad.find((p) => p.incoming);
  loan.ability = 99;
  loan.stats = { season: 1, games: 14, goals: 0, assists: 0 };
  loan.injuredRounds = Number(injured);
  s.round = 6;
  const node = E.tickCupRound(s);
  assert.equal(node.lineup.includes(loan.player_id), !injured);
  assert.equal(loan.stats.games, injured ? 14 : 16);
  s.round = 12;
  s.table.player.pts = 200;
  E.runAudit(s);
  assert.equal(s.squad.includes(loan), !injured);
  assert.equal(
    s.payables.filter((p) => p.source === "buyout").length,
    injured ? 0 : 1,
  );
}

// 联赛安全线是赛事规则而非董事会考核，赛季末的租入买断和解约金必须落在同一侧。
E.setRng(() => 0.35);
const safetyLines = {
  英超: 17,
  西甲: 17,
  意甲: 17,
  德甲: 16,
  法甲: 16,
  葡超: 16,
  荷甲: 16,
  中超: 14,
  英冠: 21,
  西乙: 17,
  意乙: 17,
  德乙: 16,
  法乙: 16,
  葡甲: 16,
  荷乙: 16,
  中甲: 14,
};
function auditAtRank(league, rank, deduct = false) {
  const club = E.CLUBS_DB.clubs.find((c) => c.league === league);
  const s = E.newGame(club.club_id);
  s.round = 3;
  const wm = E.refreshWindowMarket(s);
  let targetId = wm.loanIds.find(
    (id) =>
      E.canLoanInTarget(E.getTargetDef(s, id)) &&
      E.transferWillingness(s, E.getTargetDef(s, id)).allowed,
  );
  if (!targetId) {
    s.round = 2;
    assert.ok(E.seniorSearch(s, { league }).ok);
    s.round = 3;
    E.beginRound(s);
    targetId = s.director.reports[0]?.ids.find(
      (id) =>
        E.canLoanInTarget(E.getTargetDef(s, id)) &&
        E.transferWillingness(s, E.getTargetDef(s, id)).allowed,
    );
    assert.ok(targetId, league + " 应检索到有意加盟且可租借的目标");
  }
  s.cash = 500;
  s.wageCap = 10000;
  s.trust = 100;
  s.ffpMargin = 100;
  assert.ok(E.startNegotiation(s, targetId).ok);
  assert.ok(E.signIncoming(s, "safe").ok);
  const loan = s.squad.find((p) => p.incoming);
  const player = s.squad[0];
  player.relegation = true;
  player.contract_years = 4;
  const price = Math.round(E.calcMarketValue(player) * 0.6 * 10) / 10;
  s.round = 12;
  // 相邻名次相差 4 分，玩家在两队中间，扣分前名次可精确指定。
  const others = s.leagueTeams.filter((t) => !t.isPlayer);
  others.forEach((t, i) => {
    s.table[t.id].pts = 100 - 4 * i;
  });
  s.table.player.pts = 106 - 4 * rank;
  if (deduct) s.ffpMargin = -10;
  E.runAudit(s);
  const bought = s.payables.some((p) => p.source === "buyout");
  const finalRank = s.audit.finalRank;
  const kept = s.squad.includes(loan);
  const rolled = E.nextSeason(s);
  assert.ok(rolled.ok, rolled.message);
  return {
    finalRank,
    bought,
    kept,
    price,
    actual: player.releasePrice,
    clause: player.releaseClause,
  };
}

for (const [league, line] of Object.entries(safetyLines)) {
  const ranks = league === "英冠" ? [18, line, line + 1] : [line, line + 1];
  for (const rank of ranks) {
    const result = auditAtRank(league, rank);
    const safe = rank <= line;
    const label = league + "第" + rank + "名";
    assert.equal(result.finalRank, rank, label);
    assert.equal(result.bought, safe, label);
    assert.equal(result.kept, safe, label);
    assert.equal(result.clause, !safe, label);
    assert.equal(result.actual, safe ? undefined : result.price, label);
  }
}

// 德甲第 16 名本可保级，FFP 扣分跌入降级区后应归还租将并触发六折解约。
const penalized = auditAtRank("德甲", 16, true);
assert.ok(penalized.finalRank > 16);
assert.equal(penalized.bought, false);
assert.equal(penalized.kept, false);
assert.equal(penalized.clause, true);
assert.equal(penalized.actual, penalized.price);

const windowState = setup();
const absent = E.selectBestXI(windowState).xi[0];
absent.injuredRounds = 1;
windowState.round = 6;
E.beginRound(windowState);
const windowResults = windowState.director.leagueReports[0].results;
for (const game of [...windowResults, windowState.cupRun.nodes[0]])
  assert.ok(!game.lineup.includes(absent.player_id));
assert.equal(absent.injuredRounds, 0);

// 名单任命和改选事件必须切换同一条袖标，读档也只保留一位队长。
const team = setup();
const previous = team.squad[0];
assert.ok(E.appointCaptain(team, previous.player_id).ok);
team.round = 2;
const next = team.squad.find(
  (p) => E.faction(team, p) !== E.faction(team, previous),
);
const election = E.EVENTS_DATA.find((e) => e.no === 42);
const args = election.build(team, { pid: next.player_id });
E.pushEventInstance(team, election, args, false);
assert.ok(E.resolveEvent(team, team.inboxEvents.at(-1).uid, 0).ok);
assert.equal(team.director.captain, next.player_id);
assert.equal(team.squad.filter((p) => p.profile.captain).length, 1);
assert.equal(next.profile.captain, true);
assert.ok(!E.appointCaptain(team, previous.player_id).ok);
assert.equal(team.world.facts.filter(f => f.kind === "管理" && f.text.includes("获任队长") &&
  f.text.includes(previous.name)).length, 1);
assert.ok(team.delayedFlags.some((f) => f.flagId === "captain_mutiny"));
team.director.version = 2;
team.director.captain = previous.player_id;
E.ensureStateV11(team);
assert.equal(team.director.captain, next.player_id);

// 同一随机序列只开放日常卡 22，比较无收网、当轮收网、上轮已锁定三种状态。
for (const mode of ["normal", "trap", "pending"]) {
  const s = setup();
  s.round = 2;
  s.coach.power = 1;
  s.espionage.moleRole = "cfo";
  s.espionage.leakActive = true;
  s.espionage.suspects = ["cfo", "pr"];
  if (mode === "trap") assert.ok(E.launchCanaryTrap(s).ok);
  if (mode === "pending") s.espionage.caughtRole = "cfo";
  for (const event of E.EVENTS_DATA)
    if (event.no !== 22) s.world.history[event.id] = 2;
  E.setRng(() => 0.95);
  s.round = 3;
  E.beginRound(s);
  assert.equal(s.espionage.caughtRole === "cfo", mode !== "normal");
  assert.equal(
    s.inboxEvents.some((card) => card.no === 22),
    mode === "normal",
  );
}
console.log("欧战逐场统计、买断与续约、VIP 选场、队长改选及收网优先级通过");
