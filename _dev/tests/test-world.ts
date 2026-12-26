// 在交付的单文件上操作，比较整档恢复和持续运行，不访问玩家的存档目录。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const source = require("node:fs").readFileSync("index.html", "utf8");
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];
const env = vm.createContext({ console });
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = {snapshot,decodeBundle,worldRandom,worldOnce,worldClub,worldLeague,vacancyInfo,INTERVIEW_PLANS,",
  ),
  env,
);
const E = env.FD_ENGINE;
E.setRng(() => 0.35);
const s = E.newGame("eng_man_red");
const reload = (state) => E.decodeBundle(E.snapshot(state));
const legacy = JSON.parse(JSON.stringify(s));
delete legacy.career.sim;
legacy.round = 7;
legacy.season = 2;
const before = JSON.stringify(legacy);
const migrated = E.decodeBundle(legacy);
assert.equal(JSON.stringify(legacy), before);
assert.equal(E.worldTurn(migrated), 19);
assert.equal(E.worldSeason(migrated), 2);
assert.equal(migrated.career.sim.migrated, 2);
assert.deepEqual(reload(migrated).table, migrated.table);

// 同名球员不共用身份，查询不能改变世界和下一次抽取。
const first = E.worldPersonKey(s.squad[0]);
assert.notEqual(
  first,
  E.worldPersonKey({ ...s.squad[1], name: s.squad[0].name }),
);
const same = JSON.stringify(s.career.sim);
const n = E.worldRandom(s, "draw")();
E.worldClubList(s);
E.worldRoster(s, "esp_mad_white");
assert.equal(JSON.stringify(s.career.sim), same);
assert.equal(E.worldRandom(s, "draw")(), n);
let issued = 0;
E.worldOnce(s, "test", () => issued++);
E.worldOnce(reload(s), "test", () => issued++);
assert.equal(issued, 1);

s.round = 12;
s.table.player.pts = 170;
s.trust = 98;
E.runAudit(s);
s.audit.eliteOffers = [{ clubId: "esp_mad_white" }];
const next = E.acceptEliteOffer(s).state;
assert.equal(E.worldSeason(next), 2);
assert.equal(next.world.id, s.world.id);
assert.equal(reload(next).world.id, s.world.id);
assert.equal(next.career.sim.terms[0].until, 12);
assert.equal(next.career.sim.terms[1].from, 13);
// 连续十次真实审计及换季，核对未执教球队的退役、合同、年龄与新季赛果。
{
  const state = E.newGame("eng_man_red");
  const milan = "club_1099";
  const initial = E.CLUBS_DB.clubs.find((c) => c.club_id === milan).core_squad;
  const veteran = initial.find((p) => p.name.includes("Modri"));
  const key = E.worldPersonKey(veteran);
  assert.equal(veteran.age, 40);
  assert.equal(veteran.ability, 79);
  assert.equal(veteran.contract_years, 1);
  assert.equal(E.worldMember(state, key).player.retirement.year, 1);
  const original = JSON.stringify(initial);
  // 固定曼联在职，观察从未接任过的 AC 米兰。完成首段联赛以留下真实队史。
  state.round = 5;
  E.beginRound(state);
  const firstYear = state.career.sim.heritage.clubs[milan].people[key]?.season[0] ?? 0;
  assert(firstYear > 0);
  const elder = initial.find((p) => p.age >= 31 && p.age <= 34);
  const elderKey = E.worldPersonKey(elder);
  for (let year = 1; year <= 10; year++) {
    state.round = 12;
    state.trust = 100;
    state.table.player.pts = 200;
    E.runAudit(state);
    assert(E.nextSeason(state).ok);
    assert.equal(E.worldSeason(state), year + 1);
    if (year === 1) {
      const aged = E.worldMember(state, elderKey).player;
      assert.equal(aged.age, elder.age + 1);
      assert(aged.ability < elder.ability);
      assert.equal(aged.contract_years, Math.max(1, elder.contract_years - 1));
      assert.equal(E.worldMember(state, key), null);
      assert.equal(state.career.sim.owners[key], "retired");
    }
  }
  const last = reload(state);
  last.round = 5;
  E.beginRound(last);
  assert(!E.worldRoster(last, milan).some((p) => E.worldPersonKey(p) === key));
  assert.equal(E.worldMember(last, key), null);
  const career = last.career.sim.heritage.clubs[milan].people[key];
  assert.equal(career?.total[0] ?? 0, firstYear);
  const group = last.career.sim.domestic.groups[E.worldLeague(last, milan)];
  assert(group.played > 0);
  assert(!group.lineups.some((line) => line.includes(key)));
  // 这组固定赛果下，退役潮过后各队仍能排出首发，同一人只占一个效力队名额。
  const players = new Set();
  for (const club of E.CLUBS_DB.clubs) {
    if (club.club_id === last.clubId) continue;
    const roster = E.worldRoster(last, club.club_id);
    assert(roster.length >= 11 && roster.length <= 30, club.club_id);
    assert(roster.some((p) => p.position === "门将"), club.club_id);
    for (const p of roster) {
      const playerId = E.worldPersonKey(p);
      assert(!players.has(playerId), playerId);
      players.add(playerId);
    }
  }
  assert.equal(JSON.stringify(initial), original);
  assert.equal(E.worldMember(E.newGame("eng_man_red"), key).player.age, 40);
}
// 老版本的原队名单停留在离任日。沿用真实待业赛历和返聘岗位，仅还原遗留的人员数据。
{
  const milan = "club_1099";
  const s = E.newGame(milan);
  s.round = 3;
  s.career.reputation = 100;
  const veteran = s.squad.find((p) => p.name.includes("Modri"));
  const keeper = s.squad.find((p) => p.name.includes("Maignan"));
  const retiredKey = E.worldPersonKey(veteran);
  const keeperKey = E.worldPersonKey(keeper);
  assert(E.leaveOffice(s).ok);
  const original = JSON.stringify(s.career.director.clubs[milan].squad);
  while (E.worldTurn(s) < 13) assert(E.advanceUnemployed(s).ok);
  assert(E.vacanciesNow(s).includes(milan));
  const fields = (p) => [p.age, p.ability, p.contract_years, p.market_value_m];
  const expected = fields(E.worldMember(s, keeperKey).player);
  assert.notEqual(expected[3], keeper.market_value_m);
  const archive = s.career.director.clubs[milan];
  archive.squad = JSON.parse(original);
  archive.former = [];
  delete archive.rosterYear;
  s.career.sim.owners[retiredKey] = milan;

  // 已换队者在旧名单上的过期合同不能导致当前东家失去球员。
  const destination = "eng_man_red";
  const moved = E.worldRoster(s, destination)[0];
  const movedKey = E.worldPersonKey(moved);
  s.career.sim.owners[movedKey] = destination;
  archive.squad.push({
    ...moved,
    retirement: { year: 1, untilContractEnd: true },
    contract_years: 1,
  });
  // 同一旧快照迟至第五季才加载。实际外租合同由租约管理，不能被母队旧副本重复老化。
  const legacy = JSON.parse(JSON.stringify(s));
  legacy.season = 5;
  legacy.career.sim.year = 5;
  const old = legacy.career.director.clubs[milan];
  const young = old.squad.find((p) => p.age <= 23);
  const key = E.worldPersonKey(young);
  const activeLoan = {
    ...young,
    loan: {
      clubId: destination,
      club: "曼联",
      share: 0.5,
      results: [],
      appearances: 0,
    },
  };
  old.loanedPlayers.push(activeLoan);
  legacy.career.sim.owners[key] = destination;
  legacy.career.sim.clubs[destination].loans = { [key]: milan };
  const delayed = E.decodeBundle(legacy);
  const team = delayed.career.director.clubs[milan];
  assert.equal(team.rosterYear, 5);
  assert.equal(E.worldMember(delayed, retiredKey), null);
  const elder = E.worldMember(delayed, keeperKey).player;
  assert.equal(elder.age, keeper.age + 4);
  assert.equal(elder.contract_years, 1);
  assert.equal(elder.market_value_m, E.calcMarketValue(elder));
  assert(!team.squad.some((p) => E.worldPersonKey(p) === key));
  const hosted = E.worldMember(delayed, key);
  assert.equal(hosted.clubId, destination);
  assert.equal(hosted.ownerId, milan);
  assert.equal(hosted.player.contract_years, 1);
  assert.deepEqual(fields(team.loanedPlayers[0]), fields(young));

  const loaded = reload(s);
  assert.equal(E.worldMember(loaded, retiredKey), null);
  assert.equal(E.worldMember(loaded, movedKey).clubId, destination);
  assert.deepEqual(fields(E.worldMember(loaded, keeperKey).player), expected);
  const again = reload(loaded);
  const prior = again.career.director.clubs[milan];
  assert.equal(prior.rosterYear, 2);
  assert.equal(
    prior.former.filter((p) => E.worldPersonKey(p) === retiredKey).length,
    1,
  );
  assert.deepEqual(fields(E.worldMember(again, keeperKey).player), expected);

  const owner = E.vacancyInfo(again, milan).owner;
  const answer = E.jobInterview(milan).answers.indexOf(E.INTERVIEW_PLANS[owner]);
  assert(E.applyVacancy(again, milan).ok);
  assert(E.applyVacancy(again, milan, answer).ok);
  const accepted = E.respondVacancy(reload(again), milan, true);
  assert(accepted.ok, accepted.message);
  const returned = reload(accepted.state);
  assert.equal(E.worldMember(returned, retiredKey), null);
  assert.deepEqual(fields(E.worldMember(returned, keeperKey).player), expected);
  assert.equal(E.worldMember(returned, movedKey).clubId, destination);
}
// 旧主每年结算已签约青年队。首季外租结束、年龄上限和返聘均以同一份合同为准。
{
  const id = "eng_man_red";
  const s = E.newGame(id);
  s.round = 3;
  s.wageCap = 10000;
  s.career.reputation = 100;
  assert(E.academyAction(s, "keep", 0).ok);
  assert(E.academyAction(s, "keep", 0).ok);
  const [kid, borrower] = s.world.youth;
  Object.assign(kid, { age: 18, ability: 45, potential: 80 });
  Object.assign(kid.profile, { curve: 6, pro: 18, discipline: 18, limit: 85 });
  Object.assign(borrower, { age: 23, ability: 93, potential: 99 });
  assert(E.academyAction(s, "loan", 1).ok);
  const host = borrower.loan.clubId;
  const key = E.worldPersonKey(kid);
  const loanKey = E.worldPersonKey(borrower);
  const original = JSON.stringify(kid);
  const findFormer = (club, target) =>
    club.former.filter((p) => E.worldPersonKey(p) === target);
  const rehire = (state) => {
    const owner = E.vacancyInfo(state, id).owner;
    const answer = E.jobInterview(id).answers.indexOf(E.INTERVIEW_PLANS[owner]);
    assert(E.applyVacancy(state, id).ok);
    assert(E.applyVacancy(state, id, answer).ok);
    const accepted = E.respondVacancy(reload(state), id, true);
    assert(accepted.ok, accepted.message);
    return reload(accepted.state);
  };
  assert(E.leaveOffice(s).ok);
  const prior = s.career.director.clubs[id];
  const loaned = prior.youth[1];
  // 同季返聘和重复检查赛程都不能提前归还或重复累计同一赛段。
  while (s.round < 5) assert(E.advanceUnemployed(s).ok);
  const units = loaned.profile.units;
  E.startDomesticRound(s);
  assert.equal(loaned.profile.units, units);
  const resumed = rehire(reload(s)).world.youth[1];
  assert.equal(resumed.age, 23);
  assert.equal(resumed.loan.clubId, host);
  assert.equal(resumed.profile.units, units);
  while (s.round < 12) assert(E.advanceUnemployed(s).ok);
  assert(loaned.loan.appearances > 0);
  const stages = loaned.loan.results.filter((result) => result === "出场");
  assert.equal(loaned.profile.units, stages.length);
  assert(loaned.profile.form > 0);
  const benchmark = JSON.parse(JSON.stringify(loaned));
  E.develop(s, benchmark, false);
  assert(E.advanceUnemployed(s).ok);
  assert.equal(prior.youth.length, 1);
  assert.equal(loaned.age, 24);
  assert.equal(loaned.loan, undefined);
  assert.equal(s.career.sim.owners[loanKey], undefined);
  assert.equal(loaned.ability, benchmark.ability);
  assert.equal(loaned.profile.fraction, benchmark.profile.fraction);
  assert.equal(findFormer(prior, loanKey).length, 1);
  assert(!E.worldRoster(s, host).some((p) => E.worldPersonKey(p) === loanKey));

  // 正在培养的球员返聘当日不能再长一岁，也不能重复发放本季成长。
  const first = prior.youth[0];
  assert.equal(first.age, 19);
  assert(first.ability + first.profile.fraction > 45);
  assert.equal(first.profile.last, 1);
  const team = rehire(reload(s));
  const returned = team.world.youth[0];
  assert.equal(E.worldPersonKey(returned), key);
  assert.equal(returned.age, first.age);
  assert.equal(returned.ability, first.ability);
  assert.equal(returned.profile.fraction, first.profile.fraction);

  // 旧版已返聘且仅补过年龄的档案，不能让超龄者再进入提拔流程。
  const oldReturn = reload(team);
  oldReturn.world.youth[0].age = 26;
  const cleaned = reload(reload(oldReturn));
  assert.equal(cleaned.world.youth.length, 0);
  assert.equal(findFormer(cleaned.world, key).length, 1);
  assert(!E.academyAction(cleaned, "promote", 0).ok);

  // 第六季初仍为 23 岁，第六季结束才超龄。持续待业至第九季不重复离队。
  while (E.worldTurn(s) < 61) assert(E.advanceUnemployed(s).ok);
  assert.equal(prior.youth[0].age, 23);
  assert.equal(first.profile.last, 5);
  assert(first.ability > returned.ability);
  while (E.worldTurn(s) < 97) assert(E.advanceUnemployed(s).ok);
  assert.equal(prior.youth.length, 0);
  assert.equal(findFormer(prior, key).length, 1);
  assert.equal(first.departed, 6);
  assert.equal(first.profile.last, 6);

  // 已推进一队、尚未推进青年队的旧档，模拟原有招聘仍在有效期内。
  assert.equal(prior.rosterYear, 9);
  delete prior.youthYear;
  prior.youth = [JSON.parse(original)];
  prior.former = prior.former.filter((p) => E.worldPersonKey(p) !== key);
  delete s.career.sim.directorPosts;
  s.career.sim.applications[id] = { result: "interview", until: 99 };
  const loaded = reload(reload(s));
  const migrated = loaded.career.director.clubs[id];
  assert.equal(migrated.youthYear, 9);
  assert.equal(migrated.youth.length, 0);
  const ex = findFormer(migrated, key);
  assert.equal(ex.length, 1);
  assert.equal(ex[0].departed, 6);
  assert(ex[0].ability > 45);
  const back = rehire(loaded);
  assert.equal(back.world.youth.length, 0);
  assert(!E.academyAction(back, "promote", 0).ok);
  const past = findFormer(back.world, key);
  assert.equal(past.length, 1);
  assert.equal(past[0].age, 26);
  assert.equal(past[0].ability, ex[0].ability);
}
console.log("世界时钟、旧档迁移、人员身份、任期与整档恢复通过");
