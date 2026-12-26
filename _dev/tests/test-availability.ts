// 用联赛实际选人与比赛统计入口验证资格，报名表只是同一份数据的预览。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const source = require("node:fs").readFileSync("index.html", "utf8");
const env = vm.createContext({ console });
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = {snapshot,decodeBundle,spawnEvents,registrationPreview,proposedRoster,injuryPlan,recoverPlayer,medicallyOut,finishWindowHealth,ageSquad,lockRegistration,worldClub,worldDealBlock,commitWorldDeal,recoverWorldPlayers,",
  ),
  env,
);
const E = env.FD_ENGINE;
const save = (s) => E.decodeBundle(E.snapshot(s));
E.setRng(() => 0.33);
const fresh = () => E.newGame("eng_man_red");
const rules = {
  size: 25,
  local: 8,
  academy: 4,
  foreign: 25,
  starters: 11,
  nation: 139,
};
const id = "eng_man_red";
const row = Array.from({ length: 23 }, (_, i) => ({
  nation: i < 6 ? 139 : 150,
  academyClub: i < 3 ? id : "",
}));
const totals = E.rosterTotals(row, id, rules);
assert.deepEqual(
  [totals.locals, totals.youths, totals.slots, totals.reserved, totals.block],
  [6, 3, 23, 2, ""],
);
assert.match(
  E.rosterTotals([...row, { nation: 150 }], id, rules).block,
  /超额 1/,
);
for (const club of E.CLUBS_DB.clubs) {
  const picks = E.proposedRoster(club.core_squad, club.club_id, club.league);
  assert(
    !E.rosterTotals(picks, club.club_id, E.squadRules(club.league)).block,
    club.display_name,
  );
  assert(picks.length >= 11, club.display_name);
}
{
  const club = E.CLUBS_DB.clubs.find((c) => c.league === "中超");
  let s = E.newGame(club.club_id);
  const priority = E.selectBestXI(s).xi;
  s.squad.forEach((p) => {
    p.nation = 55;
  });
  priority.slice(0, 7).forEach((p) => {
    p.nation = 150;
    p.ability = 99;
  });
  const submitted = E.proposedRoster(s.squad, s.clubId, s.league).filter(
    (p) => p !== priority[0],
  );
  const names = submitted.map(E.worldPersonKey);
  assert(E.submitRoster(s, names).ok);
  const keys = () => E.currentRoster(s).map(E.worldPersonKey);
  const before = keys();
  assert(!E.submitRoster(s, [...names, names[0]]).ok);
  assert.deepEqual(keys(), before);
  const lineup = E.selectBestXI(s);
  assert.equal(lineup.xi.filter((p) => p.nation === 150).length, 5);
  assert.equal(lineup.bench.filter((p) => p.nation === 150).length, 1);
  assert(![...lineup.xi, ...lineup.bench].includes(priority[0]));
  const out = priority[0];
  const injured = lineup.xi.at(-1);
  injured.injuredRounds = 2;
  E.recordFixture(s, 1, 3);
  assert.equal(out.stats?.available ?? 0, 0);
  assert.equal(injured.stats?.available ?? 0, 0);
  assert.equal(lineup.xi[0].stats.available, 1);
  s.round = 5;
  E.lockRegistration(s);
  s = save(s);
  assert.match(E.submitRoster(s, names.slice(1)).message, /冬窗/);
  assert.deepEqual(keys(), before);
  s.round = 8;
  s.director.ban = "1-winter";
  assert.match(E.submitRoster(s, names.slice(1)).message, /禁注册/);
  delete s.director.ban;
  assert(E.submitRoster(s, names.slice(1)).ok);
  s.league = "中甲";
  E.lockRegistration(s);
  assert.equal(s.director.registration.league, "中甲");
  assert.equal(E.squadRules(s.league).starters, 3);
}
{
  let s = fresh();
  const p = s.squad[0];
  p.injuredRounds = 3;
  const rest = E.injuryPlan(s, p, "rest");
  const surgery = E.injuryPlan(s, p, "surgery");
  const rehab = E.injuryPlan(s, p, "rehab");
  assert(surgery.risk < rest.risk && surgery.estimate > rest.estimate);
  assert(rehab.estimate < rest.estimate);
  assert(!E.chooseTreatment(s, p.player_id, "early").ok);
  s.cash = 0;
  assert(!E.chooseTreatment(s, p.player_id, "surgery").ok);
  assert.equal(s.cash, 0);
  s.cash = 100;
  assert(E.chooseTreatment(s, p.player_id, "surgery").ok);
  assert(!E.chooseTreatment(s, p.player_id, "rehab").ok);
  assert.equal(s.cash, 96);
  assert.equal(p.injuredRounds, 4);
  s.round = 11;
  E.recoverPlayer(s, p);
  assert.equal(p.injuredRounds, 3);
  s = save(s);
  const back = s.squad[0];
  E.recoverPlayer(s, back);
  assert.equal(back.injuredRounds, 3);
  assert.equal(s.cash, 96);
  back.contract_years = 4;
  E.ageSquad(s);
  assert.equal(back.injuredRounds, 3);
  s.season = s.career.sim.year = 2;
  for (s.round = 5; s.round <= 7; s.round++) E.recoverPlayer(s, back);
  assert(!E.medicallyOut(back));
  assert.equal(
    s.delayedFlags.filter((f) => f.payload?.pid === back.player_id).length,
    1,
  );
}
{
  const s = fresh();
  s.round = 11;
  const p = E.selectBestXI(s).xi[0];
  p.injuredRounds = 1;
  s.staff.medical.level = 0;
  assert(!E.chooseTreatment(s, p.player_id, "early").ok);
  s.staff.medical.level = 2;
  const info = E.injuryPlan(s, p, "early");
  assert(info.risk > E.injuryPlan(s, p, "rest").risk);
  assert(E.chooseTreatment(s, p.player_id, "early").ok);
  assert(E.selectBestXI(s).xi.includes(p));
  assert(!E.chooseTreatment(s, p.player_id, "early").ok);
  E.recoverPlayer(s, p);
  const flags = s.delayedFlags.filter((f) => f.payload?.pid === p.player_id);
  assert.equal(flags.length, 1);
  assert.equal(flags[0].triggerAfterTurn, 13);
  assert.equal(flags[0].flagId, "injury_bomb");
  // T11 的伏笔跨过终审后在次季可发卡阶段触发，事件治疗与办公室不可双扣。
  s.season = s.career.sim.year = 2;
  s.round = s.career.sim.turn = 2;
  s.inboxEvents = [];
  E.setRng(() => 0.02);
  E.spawnEvents(s);
  const card = s.inboxEvents.find((e) => e.eventId === "flag_injury_bomb");
  assert.equal(card.args.pid, p.player_id);
  const cash = s.cash;
  assert(E.resolveEvent(s, card.uid, 0).ok);
  assert.equal(p.injuredRounds, 2);
  assert(!E.chooseTreatment(s, p.player_id, "surgery").ok);
  const reload = save(s);
  assert(!E.resolveEvent(reload, card.uid, 0).ok);
  assert.equal(reload.cash, Math.round((cash - 4) * 10) / 10);
  assert(!reload.delayedFlags.some((f) => f.payload?.pid === p.player_id));
  E.setRng(() => 0.33);
}
{
  const s = fresh();
  s.round = 3;
  const p = s.squad[0];
  p.injuredRounds = 4;
  assert(E.chooseTreatment(s, p.player_id, "rehab").ok);
  const key = E.worldPersonKey(p);
  const to = "esp_mad_white";
  const deal = {
    id: "medical",
    from: s.clubId,
    to,
    player: p,
    key,
    fee: 1,
    down: 1,
    wage: 1,
    years: 2,
    role: "轮换奇兵",
  };
  E.commitWorldDeal(s, deal);
  s.squad.shift();
  const next = save(s);
  const patient = E.worldMember(next, key).player;
  assert.equal(patient.treatment.plan, "rehab");
  assert.equal(patient.injuredRounds, 3);
  next.round = 5;
  E.recoverWorldPlayers(next);
  E.recoverWorldPlayers(next);
  assert.equal(patient.injuredRounds, 2);
  assert.equal(E.worldMember(next, key).clubId, to);
}
console.log("报名保留名额、16 联赛、外援、锁窗、手术、提前复出和带伤转会通过");
