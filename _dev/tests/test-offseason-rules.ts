// 从离线成品回放四条跨任期规则，读档时拆开原本共享的对象引用。
const assert = require("node:assert/strict");
const html = require("node:fs").readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context: any = { console };
require("node:vm").runInNewContext(
  script.replace(
    "const Engine = {",
    "const Engine = {investMarket,marketForecast,settleOperations,submitClubPlan,signClubPlan,vacancyInfo,INTERVIEW_PLANS," +
      "reviewFootballWorld,heritage,bestDirector,boardForLeague,initialEnglishDivisions,worldClub,snapshot,decodeBundle,",
  ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(E.NEWGEN.stream("offseason-rules"));
const load = (s) => E.decodeBundle(E.snapshot(s));
const hull = E.CLUBS_DB.clubs.find((c) => c.display_name === "赫尔城");
const fresh = () => E.newGame("eng_man_red");

function sign(s, goals: string[]) {
  assert(E.submitClubPlan(s, goals).ok);
  assert(E.signClubPlan(s).ok);
}

function resign(s) {
  assert(E.leaveOffice(s).ok);
  return load(s);
}

function finishWaitingYear(s) {
  s.round = 11;
  assert(E.advanceUnemployed(s).ok);
  assert.equal(s.round, 12);
}

// 巡回与推广都属于原队。离任后即使没有本人执教，也要按原预览只入账一次。
{
  let s = fresh();
  s.round = 2;
  assert(E.selectTour(s, 3).ok);
  assert(E.settleTour(s, false).ok);
  assert(E.investMarket(s, 0).ok);
  assert(E.investMarket(s, 1).ok);
  const expected = E.marketForecast(s, 0);
  assert.equal(expected.revenue, 4);
  assert.equal(expected.gain, 8);
  s = resign(s);
  const club = E.worldClub(s, s.clubId);
  const before = { cash: club.cash, margin: club.ffpMargin };
  s.round = 12;
  E.settleOperations(s);
  const [asia, america] = club.operations.campaigns;
  assert.equal(asia.revenue, expected.revenue);
  assert.equal(asia.influence, expected.gain);
  assert.match(asia.detail, /匹配巡回 \+3/);
  assert.equal(america.revenue, 2);
  assert.equal(america.influence, 5);
  s = load(s);
  E.settleOperations(s);
  const loaded = E.worldClub(s, s.clubId);
  assert.equal(loaded.cash, before.cash + 6);
  assert.equal(loaded.ffpMargin, before.margin + 6);
  assert(E.advanceUnemployed(s).ok);
  assert.equal(E.marketForecast(s, 0).gain, 5, "上一季巡回不能继续加成");
}

// 原队从英冠升级，次季仍由后台接管。冻结首年结果、次年改为保级并按实际名次考核。
{
  let s = E.newGame(hull.club_id);
  sign(s, ["升级", "升级", "财政合规"]);
  s.table.player.pts = 120;
  s = resign(s);
  finishWaitingYear(s);
  s = load(s);
  const id = hull.club_id;
  const former = E.worldClub(s, id);
  const contract = former.operations.plans[0];
  const first = contract.reviews[0];
  assert.match(first, /升级.*已升级.*达标.*€5M/);
  assert.equal(contract.reviews.length, 1);
  assert.equal(s.audit, null);
  E.reviewFootballWorld(s);
  assert.equal(contract.reviews[0], first);
  // 对照取消拨款的独立副本，核实真实余额多出 €5M，不仅是考核文字变化。
  const control = load(s);
  delete E.worldClub(control, id).operations.planBonus;
  assert(E.advanceUnemployed(control).ok);
  assert(E.advanceUnemployed(s).ok);
  assert.equal(
    former.cash,
    Math.round((E.worldClub(control, id).cash + 5) * 10) / 10,
  );
  assert.equal(E.domesticLeague(s, id), "英超");
  assert.equal(contract.goals[1], "保级");
  assert.equal(contract.reviews[0], first);
  const paid = s.career.director.clubs[id].currentLedger.filter(
    (entry) => entry.label === "多年计划达标拨款",
  );
  assert.equal(paid.length, 1);
  assert.equal(paid[0].amount, 5);

  const group = s.career.sim.domestic.groups.英超;
  const rivals = group.members.filter((other) => other !== id);
  rivals.forEach((other, i) => {
    group.table[other].pts = i < 16 ? 60 : 5;
  });
  group.table[id].pts = 35;
  finishWaitingYear(s);
  assert.match(contract.reviews[1], /保级.*第 17 名.*达标/);
  assert.equal(contract.reviews[0], first);
  assert(E.advanceUnemployed(s).ok);
  former.wageCap = 1;
  former.ffpMargin = 50;
  finishWaitingYear(s);
  assert.match(contract.reviews[2], /财政合规.*未达标.*不追加预算/);
  assert.equal(contract.reviews.length, 3);
}

// 同一世界中更换雇主。原队的东亚巡回和保级合约不能被新东家的行程或名次替换。
{
  let s = fresh();
  const former = s.clubId;
  sign(s, ["保级", "青训两人", "前十"]);
  s.round = 2;
  s.table.player.pts = 110;
  assert(E.selectTour(s, 3).ok);
  assert(E.settleTour(s, false).ok);
  assert(E.investMarket(s, 0).ok);
  s = resign(s);
  s.career.reputation = 100;
  const id = E.vacanciesNow(s).find(
    (other) => E.domesticLeague(s, other) === "西甲",
  );
  const owner = E.vacancyInfo(s, id).owner;
  const answer = E.jobInterview(id).answers.indexOf(E.INTERVIEW_PLANS[owner]);
  assert(E.applyVacancy(s, id).ok);
  assert(E.applyVacancy(s, id, answer).ok);
  const accepted = E.respondVacancy(s, id, true);
  assert(accepted.ok, accepted.message);
  s = load(accepted.state);
  assert.equal(s.clubId, id);
  assert(E.selectTour(s, 2).ok);
  assert(E.settleTour(s, false).ok);
  assert.equal(E.marketForecast(s, 0).gain, 5);
  s.round = 12;
  E.runAudit(s);
  const op = E.worldClub(s, former).operations;
  assert.equal(op.campaigns[0].revenue, 4);
  assert.equal(op.campaigns[0].influence, 8);
  assert.match(op.plans[0].reviews[0], /保级.*第 1 名.*达标/);
  assert(!s.audit.notes.some((note) => note.includes("多年计划")));
}

// 同一人提拔两次不能凑满两人，辞职前的实绩不能随新总监消失。
for (const second of ["A", "B"]) {
  let s = fresh();
  sign(s, ["青训两人", "保级", "争冠"]);
  // 限定本季其他提拔已经结束，避免后台总监又补入第三人。
  E.worldClub(s, s.clubId).intakeYear = 1;
  for (const person of ["A", second]) {
    s.world.facts.push({
      id: ++s.world.seq,
      season: 1,
      turn: 1,
      kind: "俱乐部",
      text: "青训提拔",
      event: "academy-promotion",
      person,
    });
  }
  s = resign(s);
  finishWaitingYear(s);
  const note = E.worldClub(s, s.clubId).operations.plans[0].reviews[0];
  assert.match(
    note,
    second === "A" ? /提拔 1\/2 人.*未达标/ : /提拔 2\/2 人.*达标/,
  );
}

// 夺冠合同在终审扣 €6M。真正的财政结果和已触发的处罚都必须反映到当年声望。
{
  const s = fresh();
  s.round = 12;
  s.table.player.pts = 120;
  s.ffpMargin = 2;
  s.wageCap = 10000;
  s.sponsor = null;
  s.squad[0].terms = { title: true, available: 0 };
  E.runAudit(s);
  assert.equal(s.audit.finalRank, 1);
  assert.equal(s.ffpMargin, -4);
  assert(s.audit.ffpLimited);
  const club = E.worldClub(s, s.clubId);
  assert.equal(club.marks[0].fiscal, -70);
  const saved = load(s);
  E.runAudit(saved);
  E.reviewFootballWorld(saved);
  assert.equal(E.worldClub(saved, s.clubId).reputation, club.reputation);
  assert.equal(E.worldClub(saved, s.clubId).marks.length, 1);
}

// 单独保留一位候选人的比赛贡献，核对升班马第 17/18 名的达标分界。
{
  const s = fresh();
  const id = hull.club_id;
  const divisions = E.initialEnglishDivisions();
  s.career.director.england = divisions;
  const down = divisions.英超[0];
  divisions.英超[0] = id;
  divisions.英冠[divisions.英冠.indexOf(id)] = down;
  divisions.promoted = [id];
  divisions.relegated = [down];
  assert.equal(hull.board.target_max_rank, 6);
  assert.equal(E.boardForLeague(hull, "英超", divisions).target_max_rank, 17);
  const h = E.heritage(s);
  h.directors = { [id]: { games: 38, points: 38, net: 0 } };
  const year = { league: "英超", rank: 17 };
  h.clubs[id] = { people: {}, seasons: { [h.year]: year } };
  E.worldClub(s, id).ffpMargin = 10;
  const winner = E.bestDirector(s, h);
  assert.equal(winner.key, id);
  assert.equal(winner.score, 22);
  assert.match(winner.reason, /达标 \+12/);
  year.rank = 18;
  assert.equal(E.bestDirector(s, h).score, 10);
}

console.log("跨季规则通过 · 离任巡回、原队计划、财政声望与最佳总监当季目标");
