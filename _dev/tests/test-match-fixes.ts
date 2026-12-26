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

// 固定种子依次通过点球、同一轮的两场淘汰赛和决赛。
const cup = setup();
const starters = E.selectBestXI(cup).xi;
const player = starters[0];
const years = player.contract_years;
player.terms = { games: true, extend: true, available: 0 };
player.stats = { season: 1, games: 24, goals: 0, assists: 0 };
const startCash = cup.cash;
let goals = 0;
for (const round of [6, 7, 9, 9, 10, 11]) {
  cup.round = round;
  // 欧战生死战应覆盖同轮联赛中的关注场次。
  cup.lastWindow = {
    round,
    results: [{ round: 32, vipStage: "争冠关键战", gf: 7, ga: 0, result: "W" }],
  };
  const node = E.tickCupRound(cup);
  assert.equal(node.lineup.length, 11);
  assert.equal(node.scorers.length, node.gf);
  for (const { goal, assist } of node.scorers) {
    assert.ok(node.lineup.includes(goal) && node.lineup.includes(assist));
    assert.notEqual(goal, assist);
  }
  goals += node.gf;
  assert.equal(player.contract_years, years + 1);
  assert.equal(cup.cash, startCash + cup.cupRun.earnedM - 4);
  if (round >= 10) {
    const report = cup.vipBoxReport;
    assert.equal(report.stageLabel, cup.cupRun.name + node.label);
    assert.ok(report.matchLabel.includes(node.opponent));
    assert.equal(report.result, node.result);
    assert.equal(report.moments.length, 3);
  }
}
assert.equal(player.terms.available, 6);
assert.equal(player.stats.games, 30);
assert.equal(
  cup.squad.reduce((v, p) => v + (p.stats?.goals || 0), 0),
  goals,
);
assert.equal(
  cup.squad.reduce((v, p) => v + (p.stats?.assists || 0), 0),
  goals,
);
const loaded = JSON.parse(JSON.stringify(cup));
assert.equal(E.tickCupRound(loaded), null);
assert.deepEqual(
  loaded.vipBoxReport,
  JSON.parse(JSON.stringify(cup.vipBoxReport)),
);
assert.equal(loaded.cash, cup.cash);
assert.equal(E.findPlayer(loaded, player.player_id).stats.games, 30);

// 同一名租将，只有参加欧战的分支会达到 15 场买断线。
for (const injured of [false, true]) {
  const s = setup();
  s.round = 3;
  s.cash = 500;
  s.wageCap = 10000;
  assert.ok(E.startNegotiation(s, "mkt_02").ok);
  assert.ok(E.signIncoming(s, "games").ok);
  const loan = s.squad.find((p) => p.incoming);
  loan.ability = 99;
  loan.stats = { season: 1, games: 14, goals: 0, assists: 0 };
  loan.injuredRounds = Number(injured);
  s.round = 6;
  const node = E.tickCupRound(s);
  assert.equal(node.lineup.includes(loan.player_id), !injured);
  assert.equal(loan.stats.games, injured ? 14 : 15);
  s.round = 12;
  s.table.player.pts = 200;
  E.runAudit(s);
  assert.equal(s.squad.includes(loan), !injured);
  assert.equal(
    s.payables.filter((p) => p.source === "buyout").length,
    injured ? 0 : 1,
  );
}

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
