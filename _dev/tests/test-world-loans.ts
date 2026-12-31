// 从交付物核对租期、世界效力队与历史馆，列队和出场要使用相同人物键。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const context = vm.createContext({ console });
vm.runInContext(
  html
    .match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace(
      "const Engine = {",
      "const Engine = {snapshot,decodeBundle,startDomesticRound,registerArchivedBuyouts,",
    ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);
const reload = (s) => E.decodeBundle(E.snapshot(s));
const parent = "eng_man_red";

function opening() {
  const s = E.newGame(parent);
  s.round = 3;
  s.cash = 500;
  s.wageCap = 10000;
  return s;
}

function checkClub(s, id, key, expected) {
  const players = E.worldRoster(s, id).filter(
    (p) => E.worldPersonKey(p) === key,
  );
  assert.equal(players.length, expected, id + " · " + key);
}

// 强力球员跨联赛外租、同轮回放、读档和召回。按实际接收队赛历统计场次。
{
  let s = opening();
  const p = s.squad.find((p) => p.age <= 23 && p.position !== "门将");
  const key = E.worldPersonKey(p);
  const host = E.CLUBS_DB.clubs.find(
    (c) => c.league === "英冠" && c.reputation < 7000,
  );
  s.director.relations[host.display_name] = 20;
  p.ability = 99;
  assert.ok(E.loanOutPlayer(s, p.player_id).ok);
  const id = host.club_id;
  checkClub(s, parent, key, 0);
  checkClub(s, id, key, 1);
  assert.equal(E.worldMember(s, key).ownerId, parent);
  assert.match(E.worldMember(s, key).block, /租借/);
  s = reload(s);
  s.round = 5;
  E.beginRound(s);
  const group = s.career.sim.domestic.groups[host.league];
  const loan = s.loanedPlayers[0].loan;
  assert.ok(group.played > 0);
  assert.equal(loan.fixtures, group.played);
  assert.equal(loan.matches, group.played);
  assert.equal(loan.appearances, group.played);
  const history = s.career.sim.heritage.clubs;
  assert.equal(history[id].people[key].season[0], group.played);
  assert.equal(history[parent].people[key], undefined);
  E.startDomesticRound(s);
  assert.equal(loan.appearances, group.played);
  assert.ok(E.recallLoanPlayer(s, p.player_id).ok);
  checkClub(s, id, key, 0);
  checkClub(s, parent, key, 1);
  assert.equal(E.worldMember(s, key).block, "");
}

// 清点旧档里持续到第五年的过期租借，反复进档不再结算。
{
  const s = opening();
  const wm = E.refreshWindowMarket(s);
  const lid = wm.loanIds.find((id) =>
    E.transferWillingness(s, E.getTargetDef(s, id)).allowed,
  );
  assert.ok(lid);
  assert.ok(E.startNegotiation(s, lid).ok);
  assert.ok(E.signIncoming(s, "simple").ok);
  const p = s.squad.find((q) => q.incoming);
  const key = E.worldPersonKey(p);
  const owner = p.incoming.ownerId;
  assert.ok(E.leaveOffice(s).ok);
  delete s.career.sim.loanIndexVersion;
  s.career.sim.year = 5;
  E.ensureStateV11(s);
  E.ensureStateV11(s);
  checkClub(s, parent, key, 0);
  checkClub(s, owner, key, 1);
  assert.equal(E.worldMember(s, key).block, "");
}

// 伤停中的青训即使有优先出场承诺也不会虚构出场，母队离任后照常归队。
{
  let s = opening();
  const host = E.CLUBS_DB.clubs.find((c) => c.league === "德乙");
  s.director.relations[host.display_name] = 20;
  assert.ok(E.academyAction(s, "keep", 0).ok);
  const p = s.world.youth[0];
  const key = E.worldPersonKey(p);
  p.injuredRounds = 2;
  p.ability = 99;
  assert.ok(E.academyAction(s, "loan", 0).ok);
  const id = p.loan.clubId;
  checkClub(s, id, key, 1);
  assert.ok(E.leaveOffice(s).ok);
  s = reload(s);
  while (s.round < 5) assert.ok(E.advanceUnemployed(s).ok);
  const archived = s.career.director.clubs[parent].youth[0];
  assert.ok(archived.loan.fixtures > 0);
  assert.equal(archived.loan.appearances, 0);
  assert.equal(s.career.sim.heritage.clubs[id].people[key], undefined);
  while (s.round < 12) assert.ok(E.advanceUnemployed(s).ok);
  assert.ok(archived.loan.appearances > 0);
  assert.equal(
    archived.loan.appearances,
    s.career.sim.heritage.clubs[id].people[key].season[0],
  );
  assert.ok(E.advanceUnemployed(s).ok);
  assert.equal(archived.loan, undefined);
  checkClub(s, id, key, 0);
}

// 租入非超巨/欧战主力目标后辞职，按租入队出场、买断意向和实际限制决定次季归属。
for (const mode of ["simple", "required", "games", "option"]) {
  let s = opening();
  // 固定财政空间，排除后台主动补强触发的夏窗净投入限制。禁令分支在下方单独施加。
  s.ffpMargin = 500;
  const wm = E.refreshWindowMarket(s);
  const lid = wm.loanIds.find((id) =>
    E.transferWillingness(s, E.getTargetDef(s, id)).allowed,
  );
  assert.ok(lid);
  assert.ok(E.startNegotiation(s, lid).ok);
  assert.ok(E.signIncoming(s, mode).ok);
  const p = s.squad.find((q) => q.incoming);
  const key = E.worldPersonKey(p);
  const owner = p.incoming.ownerId;
  const price = p.incoming.price;
  p.ability = 99;
  if (mode === "option") p.incoming.exercise = true;
  assert.ok(E.leaveOffice(s).ok);
  s = reload(s);
  while (E.worldTurn(s) < 12) assert.ok(E.advanceUnemployed(s).ok);
  const club = s.career.sim.clubs[parent];
  if (mode === "option") club.ban = "2-summer";
  if (mode === "games")
    assert.ok(s.career.sim.heritage.clubs[parent].people[key].season[0] >= 15);
  assert.ok(E.advanceUnemployed(s).ok);
  const bought = mode !== "simple";
  if (mode === "option") {
    const cash = club.cash;
    s.round = 3;
    E.registerArchivedBuyouts(s);
    checkClub(s, parent, key, 0);
    assert.equal(club.cash, cash);
    s.round = 8;
    E.registerArchivedBuyouts(s);
    E.registerArchivedBuyouts(s);
    assert.equal(club.cash, Math.round((cash - price) * 10) / 10);
  }
  checkClub(s, parent, key, Number(bought));
  checkClub(s, owner, key, Number(!bought));
  const member = E.worldMember(s, key);
  assert.equal(member.ownerId, bought ? parent : owner);
  assert.ok(!member.player.incoming);
  assert.ok(!member.block);
  const moves = s.career.sim.moves ?? [];
  assert.equal(
    moves.filter((m) => m.name === p.name && m.to === parent).length,
    Number(bought),
  );
}

// 总监转任接收队，原队的外租合同随人出现。季末归还不在接收队留下复本。
{
  const s = opening();
  const p = s.squad.find((q) => q.age < 24 && q.position !== "门将");
  const key = E.worldPersonKey(p);
  p.ability = 99;
  assert.ok(E.loanOutPlayer(s, p.player_id).ok);
  const host = p.loan.clubId;
  assert.ok(E.leaveOffice(s).ok);
  s.career.sim.unemployed = false;
  const team = reload(E.newGame(host, s.career, s.history));
  checkClub(team, host, key, 1);
  assert.equal(E.worldMember(team, key).ownerId, parent);
  team.round = 5;
  E.beginRound(team);
  const borrowed = team.career.director.clubs[parent].loanedPlayers[0];
  assert.ok(borrowed.loan.matches > 0);
  assert.equal(
    borrowed.loan.matches,
    team.career.sim.heritage.clubs[host].people[key].season[0],
  );
  team.round = 12;
  team.trust = 100;
  team.table.player.pts = 220;
  E.runAudit(team);
  assert.ok(E.nextSeason(team).ok);
  checkClub(team, host, key, 0);
  checkClub(team, parent, key, 1);
  assert.equal(E.worldMember(team, key).player.age, p.age + 1);
}
console.log("世界租借、历史归属及离任后到期结算通过");
