// 连续的整档回放，同时检查原队离任时点、当期权限和后续账务。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const source = require("node:fs").readFileSync("index.html", "utf8");
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];
const env = vm.createContext({ console });
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = {jobDesk,currentRoster,snapshot,decodeBundle,worldClub,worldDealBlock,commitWorldDeal,worldReputation,manageRival,reviewPrestige,openWorldYear,domesticSide,startFacility,facilityLevel,worldRandom,checkFailures,finishGameOver,vacancyInfo,INTERVIEW_PLANS,boardForLeague,ownerArchetypeId,settleWorldOffseason,beginOperations,",
  ),
  env,
);
const E = env.FD_ENGINE;
const rnd = (seed) => {
  let x = seed;
  E.setRng(() => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296);
};
const loadState = (s) => E.decodeBundle(E.snapshot(s));
const fresh = () => E.newGame("eng_man_red");
const cov = E.CLUBS_DB.clubs.find((c) => c.display_name === "考文垂").club_id;
function apply(s, id, correct = true) {
  const owner = E.vacancyInfo(s, id).owner;
  const choices = E.jobInterview(id).answers;
  const i = choices.indexOf(E.INTERVIEW_PLANS[owner]);
  assert(i >= 0);
  assert(E.applyVacancy(s, id).ok);
  const answer = E.applyVacancy(s, id, correct ? i : (i + 1) % choices.length);
  assert(answer.ok, answer.message);
  return s.career.sim.applications[id];
}
function hire(s, id) {
  assert.equal(apply(s, id).result, "offered", id);
  const next = E.respondVacancy(loadState(s), id, true);
  assert(next.ok, next.message);
  const joined = loadState(next.state);
  assert.equal(joined.clubId, id);
  assert.equal(joined.world.id, s.world.id);
  assert(!joined.career.sim.unemployed);
  assert.equal(Object.keys(joined.career.sim.applications).length, 0);
  return joined;
}
function playTo(s, rd, seed = 1) {
  while (!s.gameOver && s.round < rd) {
    if (!s.coach) E.hireInterim(s);
    for (const e of [...s.inboxEvents]) {
      if (s.gameOver) break;
      const chosen = e.options.findIndex(
        (_, i) => E.resolveEvent(s, e.uid, (seed + i) % e.options.length).ok,
      );
      assert(chosen >= 0, e.eventId);
    }
    if (s.gameOver) break;
    if (!s.coach) E.hireInterim(s);
    if (s.round === 2 && !s.director.tour) {
      E.selectTour(s, 0);
      E.settleTour(s, false);
    }
    const step = E.advanceRound(s);
    assert(step.ok, step.message);
  }
  assert.equal(s.round, rd, s.gameOver?.title);
  return s;
}
function waitFor(s, year, round) {
  const target = (year - 1) * 12 + round;
  while (E.worldTurn(s) < target) assert(E.advanceUnemployed(s).ok);
  assert.equal(E.worldTurn(s), target);
  return loadState(s);
}
rnd(5);
{
  const s = fresh();
  const a = "esp_mad_white",
    b = E.CLUBS_DB.clubs.find((c) => c.league === "德乙").club_id;
  const buyer = E.worldClub(s, b);
  const seller = E.worldClub(s, a);
  const p = E.worldRoster(s, a)[0];
  const key = E.worldPersonKey(p);
  const deal = {
    id: "bid",
    from: a,
    to: b,
    player: p,
    key,
    fee: 22,
    down: 12,
    years: 3,
    wage: 20,
    role: "常规主力",
    installmentYears: 3,
  };
  s.round = 3;
  buyer.cash = 11;
  buyer.wageCap = 100000;
  assert.match(E.worldDealBlock(s, deal), /首付款/);
  buyer.cash = 12;
  buyer.ban = "1-summer";
  assert.match(E.worldDealBlock(s, deal), /注册/);
  delete buyer.ban;
  assert.equal(E.worldDealBlock(s, deal), "");
  const first = seller.cash;
  E.commitWorldDeal(s, deal);
  E.commitWorldDeal(s, deal);
  assert.equal(buyer.cash, 0);
  assert.equal(seller.cash, Math.round((first + 12) * 10) / 10);
  assert.equal(E.worldMember(s, key).ownerId, b);
  assert(!E.worldRoster(s, a).some((q) => E.worldPersonKey(q) === key));
  assert.equal(seller.need, p.position);
  assert.deepEqual(
    Array.from(buyer.dues, (r: { amount: number }) => r.amount),
    [-5, -5],
  );
  assert.deepEqual(
    Array.from(seller.dues, (r: { amount: number }) => r.amount),
    [5, 5],
  );
  // 到期先用本季拨款和工资净额，再扣本期 €5M。读档重入不能重复付款。
  const reference = E.newGame(b);
  reference.squad = E.worldRoster(s, b);
  reference.cash = buyer.cash;
  reference.wageCap = buyer.wageCap;
  const pay = E.annualWageSettlement(reference, {
    budgetNext: E.CLUBS_DB.clubs.find((c) => c.club_id === b).finance.transfer_budget_m,
  });
  const cashAfter = Math.round((pay.cashAfter - 5) * 10) / 10;
  E.openWorldYear(s);
  assert.equal(buyer.cash, cashAfter);
  assert.equal(buyer.dues.length, 1);
  assert.equal(buyer.dues[0].year, 3);
  E.settleWorldOffseason(s);
  assert.equal(buyer.cash, cashAfter);
  assert.equal(buyer.dues.length, 1);
}
{
  const s = fresh();
  const c = E.CLUBS_DB.clubs.find((c) => c.league === "西乙");
  const id = c.club_id;
  const club = E.worldClub(s, id);
  const original = JSON.stringify(c.current_coach);
  const old = club.coach.coach_id;
  club.need = "中场";
  club.cash = 2;
  E.manageRival(s, id, 20);
  assert.equal(club.coach.coach_id, old);
  const kid = club.arrivals.at(-1);
  assert.equal(kid.academyClub, id);
  club.cash = 8;
  E.manageRival(s, id, 20);
  assert.notEqual(club.coach.coach_id, old);
  assert.equal(club.cash, 5);
  const initial = kid.ability;
  E.openWorldYear(s);
  assert.equal(JSON.stringify(c.current_coach), original);
  assert.equal(kid.ability, initial + 1);
  // 让同位置主力离队后，补入的青训使用同一身份出现在真实赛果中。
  for (const p of c.core_squad.filter((p) => p.position !== "门将").slice(3))
    s.career.sim.owners[E.worldPersonKey(p)] = "external";
  E.installDomesticYear(s);
  s.round = 5;
  E.startDomesticRound(s);
  const game = E.domesticFixtureAt(s, "西乙", 1, id);
  const side = game.homeId === id ? game.left : game.right;
  assert(side.lineup.includes(E.worldPersonKey(kid)));
  const before = JSON.stringify(s.career.sim);
  const gamePage = (club) =>
    E.directorDesk(s, "league:西乙:" + club + ":games:1")
      .map((entry) => entry.label)
      .slice(2);
  assert.deepEqual(gamePage(game.homeId), gamePage(game.awayId));
  assert(gamePage(id).join(" ").includes(kid.name));
  assert.equal(JSON.stringify(s.career.sim), before);
  const rep = s.career.reputation;
  const a = "esp_mad_white";
  const low = E.worldClub(s, a);
  const high = E.worldClub(s, id);
  low.reputation = 8101;
  low.ffpMargin = -10;
  high.reputation = 6990;
  for (let year = 2; year <= 5; year++) {
    s.career.sim.year = year;
    E.reviewPrestige(s, id, 1, 20);
    E.reviewPrestige(s, a, 20, 20);
  }
  const latest = E.worldReputation(s, id);
  E.reviewPrestige(s, id, 1, 20);
  assert.equal(latest, E.worldReputation(s, id));
  assert.equal(high.marks.length, 3);
  assert(high.reputation >= 7000 && low.reputation < 8100);
  assert.equal(E.vacancyInfo(s, id).min, 60);
  assert.equal(s.career.reputation, rep);
}
{
  rnd(21);
  let s = fresh();
  const points = s.career.director.points;
  s.trust = 0;
  E.checkFailures(s);
  assert(s.career.sim.unemployed);
  assert.equal(s.career.sim.terms.length, 1);
  assert(!E.leaveOffice(s).ok);
  assert(!s.audit);
  assert(!E.resolveEvent(s, s.inboxEvents[0]?.uid, 0).ok);
  assert(!E.advanceRound(s).ok);
  const ids = E.vacanciesNow(s).filter((id) => E.vacancyInfo(s, id).min <= 60);
  assert.equal(apply(s, ids[0], false).result, "rejected");
  s = loadState(s);
  assert.match(s.career.sim.applications[ids[0]].reason, /建队方向/);
  assert(!E.applyVacancy(s, ids[0]).ok);
  assert.equal(apply(s, ids[1]).result, "offered");
  assert.equal(apply(s, ids[2]).result, "offered");
  assert(E.respondVacancy(s, ids[1], false).ok);
  assert.equal(s.career.sim.applications[ids[2]].result, "offered");
  s = waitFor(s, 1, 4);
  assert(!E.respondVacancy(s, ids[2], true).ok);
  s = waitFor(s, 2, 1);
  assert.equal(s.career.director.points, points);
  assert.equal(s.career.seasons, 0);
  assert.equal(s.history.length, 0);
  const m = fresh();
  E.finishGameOver(m, "marginalized", "主帅架空", "离任");
  assert(m.career.sim.unemployed);
  const f = fresh();
  f.trust = 1;
  f.round = 12;
  for (const row of Object.values<any>(f.table)) row.pts = 50;
  f.table.player.pts = 0;
  E.runAudit(f);
  assert.equal(f.gameOver.type, "audit_fired");
  const awarded = f.career.director.points;
  assert(awarded > 0);
  assert.equal(loadState(f).history.length, 1);
  assert(!E.acceptEliteOffer(f).ok);
  const waiting = waitFor(f, 2, 1);
  assert.equal(waiting.career.director.points, awarded);
}
// 贯穿回放。只施加两年大额工资负担来触发收购，不改赛果和收购投票。
{
  // 固定赛程覆盖附加赛升级、收购表决和再任职，保留实际积分和投票结果。
  // 固定可同时覆盖考文垂升级、离任后收购获批和返聘的赛季。
  rnd(61);
  let s = E.newGame(cov);
  const identity = s.world.id;
  s = loadState(playTo(s, 11));
  const p = s.squad[0];
  const key = E.worldPersonKey(p);
  p.contract_years = 5;
  const before = s.cash;
  assert(E.startFacility(s, "stadium").ok);
  assert.equal(s.cash, Math.round((before - 10) * 10) / 10);
  s = loadState(playTo(loadState(s), 12));
  assert(!s.gameOver);
  assert.equal(s.audit.promotion.nextLeague, "英超");
  assert.equal(
    s.audit.leagueReward.amount ?? s.audit.leagueReward.bonus,
    15,
    JSON.stringify(s.audit.leagueReward),
  );
  const points = s.career.director.points;
  const old = s.ownerArchetype;
  s.world.history["first-season-story"] = 11;
  s.squad[0].wage_k = 10000;
  s.payables.push(
    ...[2, 3, 4].map((dueSeason) => ({
      dueSeason,
      amount: 2,
      ffpAmount: 0,
      label: "考文垂分期" + dueSeason,
    })),
  );
  assert(E.leaveOffice(s).ok);
  s = waitFor(loadState(s), 2, 1);
  assert.equal(E.facilityLevel(s, "stadium", cov), 1);
  const prior = s.career.director.clubs[cov];
  assert.equal(prior.payables.length, 2);
  assert.equal(E.domesticLeague(s, cov), "英超");
  const abroad = E.vacanciesNow(s).find(
    (id) => E.vacancyInfo(s, id).league === "德乙",
  );
  s = hire(s, abroad);
  assert.equal(s.league, "德乙");
  assert.equal(s.schedule.length, 34);
  assert(!s.payables.some((line) => line.label.includes("考文垂")));
  s = loadState(playTo(s, 6));
  assert(E.leaveOffice(s).ok);
  assert.equal(s.career.sim.terms.at(-1).until, 18);
  assert.equal(s.career.director.points, points);
  s = waitFor(loadState(s), 2, 12);
  assert.equal(s.career.sim.domestic.groups.英超.table[cov].p, 38);
  s = waitFor(s, 3, 1);
  const club = s.career.sim.clubs[cov];
  const bid = club.operations.bids.at(-1);
  assert.match(bid.decision, /批准/);
  assert.notEqual(old, bid.owner);
  const cash = club.cash;
  const league = E.domesticLeague(s, cov);
  s = hire(s, cov);
  assert.equal(s.league, league);
  assert.equal(s.world.id, identity);
  assert.equal(s.career.sim.terms.length, 3);
  assert.equal(s.ownerArchetype, bid.owner);
  assert.equal(s.world.history["first-season-story"], 11);
  assert.equal(s.cash, cash);
  assert.equal(E.facilityLevel(s, "stadium"), 1);
  assert.equal(s.payables.length, 1);
  assert.equal(s.payables[0].dueSeason, 4);
  assert.equal(s.director.ban, "3-summer");
  assert.equal(E.worldMember(s, key).clubId, cov);
  assert.equal(s.career.director.points, points);
  assert.equal(loadState(s).cash, cash);
}
// 发生二转时原东家已由后台执掌，解约金和应收不能归给任职中的另一家球队。
{
  const s = fresh();
  s.round = 3;
  const old = s.clubId;
  const first = s.squad[1];
  const key = E.worldPersonKey(first);
  const clubs = E.CLUBS_DB.clubs.filter((c) => c.league === "德乙").slice(0, 2);
  const [a, b] = clubs.map((c) => c.club_id);
  const buyer = E.worldClub(s, a);
  buyer.cash = 80;
  buyer.wageCap = 100000;
  s.listing = {
    playerId: first.player_id,
    offers: [
      {
        id: "resell",
        total: 10,
        immediate: 10,
        buyer: clubs[0].display_name,
        label: "保留分成",
        futureSellOn: true,
        resaleShare: 0.3,
      },
    ],
  };
  const sold = E.acceptListing(s, "resell");
  assert(sold.ok, sold.message);
  assert(E.leaveOffice(s).ok);
  const inactive = loadState(s);
  const original = E.worldClub(inactive, old);
  const former = inactive.career.director.clubs[old].former.find(
    (p) => E.worldPersonKey(p) === key,
  );
  assert(former.resale);
  const before = original.cash;
  const deal = {
    key,
    from: a,
    to: b,
    id: "resale",
    fee: 20,
    down: 20,
    wage: 1,
    years: 2,
    role: "常规主力",
  };
  const balance = E.worldClub(inactive, a).cash;
  E.commitWorldDeal(inactive, deal);
  E.commitWorldDeal(inactive, deal);
  assert.equal(original.cash, Math.round((before + 6) * 10) / 10);
  assert.equal(
    E.worldClub(inactive, a).cash,
    Math.round((balance + 14) * 10) / 10,
  );
  assert.equal(E.worldMember(inactive, key).clubId, b);
  assert(!former.resale);
  const underCap = E.worldClub(inactive, a);
  underCap.cap = "1-summer";
  // 同窗刚卖给 b 的同一球员禁止同窗连线买回；但 club a 本窗卖人盈余 €20M 可用于同窗签下 b 队另一名球员。
  assert.match(
    E.worldDealBlock(inactive, {
      ...deal,
      from: b,
      to: a,
      id: "rejoin-same-window",
      fee: 10,
      down: 10,
    }),
    /同窗禁止连线转会/,
  );
  const other = E.worldRoster(inactive, b).find(
    (p) => E.worldPersonKey(p) !== key && !p.incoming && !p.retired,
  );
  assert.equal(
    E.worldDealBlock(inactive, {
      ...deal,
      key: E.worldPersonKey(other),
      from: b,
      to: a,
      id: "cap-spend-other",
      fee: 10,
      down: 10,
    }),
    "",
  );
  // 推进至冬窗（新转会窗）后，原球员方允许再次转会回 a 队且不产生重复档案。
  inactive.round = 8;
  assert.equal(
    E.worldDealBlock(inactive, {
      ...deal,
      from: b,
      to: a,
      id: "rejoin",
      fee: 10,
      down: 10,
    }),
    "",
  );
  E.commitWorldDeal(inactive, {
    ...deal,
    from: b,
    to: a,
    id: "rejoin",
    fee: 10,
    down: 10,
  });
  assert.equal(
    E.worldRoster(inactive, a).filter((p) => E.worldPersonKey(p) === key)
      .length,
    1,
  );
}
// 同季两次离任、返聘和读档都不能产生第二笔赞助首款或复活已签的候选。
rnd(73);
{
  let s = E.newGame(cov);
  assert(E.chooseSponsor(s, "safe").ok);
  assert(E.academyAction(s, "keep", 0).ok);
  const ids = JSON.stringify(E.academyList(s));
  const cash = s.cash;
  const margin = s.ffpMargin;
  for (const round of [2, 3]) {
    assert(E.leaveOffice(s).ok);
    s = waitFor(s, 1, round);
    // 托管期间应准时发售，无需等到返聘后打开经营页。
    assert.equal(s.career.sim.clubs[cov].operations.ticketPolicy.seasonLocked, true);
    s = hire(s, cov);
    assert.equal(s.sponsor?.id, "safe");
    assert.equal(E.chooseSponsor(s, "safe").ok, false);
    const advance = E.clubOperations(s).ticketPolicy.seasonTotalCash;
    // 夏窗托管队也会主动补强。扣除实际成交后只应多出一份季票款。
    const spending = (s.career.sim.moves ?? []).reduce((sum, move) =>
      sum + (move.to === cov ? move.fee : move.from === cov ? -move.fee : 0), 0);
    assert.equal(s.cash, Math.round((cash + advance - spending) * 10) / 10);
    assert.equal(s.ffpMargin, Math.round((margin - spending) * 10) / 10);
    assert.equal(JSON.stringify(E.academyList(s)), ids);
    assert.equal(
      s.ledger.filter((e) => JSON.stringify(e).includes("赞助首款")).length,
      1,
    );
  }
}

// 离任后由原队收取尾款。重复读档与同轮恢复都不能重复入账。
{
  let s = E.newGame(cov);
  assert(E.chooseSponsor(s, "safe").ok);
  const tail = s.sponsor.tailAmount;
  assert(E.leaveOffice(s).ok);
  s = waitFor(s, 1, 9);
  const club = E.worldClub(s, cov);
  const paid = club.cash;
  const desk = s.career.director.clubs[cov].seasonDesk;
  assert.equal(desk.sponsor.tailPaid, true);
  const payments = desk.ledger.filter((e) => e.label === "胸前赞助尾款到账");
  assert.equal(payments.length, 1);
  assert.equal(payments[0].amount, tail);
  E.beginOperations(s);
  assert.equal(club.cash, paid);
}

// 原队的短合同在换季时处理。返聘日不允许从已参赛的阵容里再移走任何人。
{
  const id = E.CLUBS_DB.clubs.find(
    (c) => c.display_name === "伯明翰城",
  ).club_id;
  let s = E.newGame(id);
  // 同窗可能卖掉个别主力，跟踪不同位置的短约，逐个核对仍在本队的合同。
  const short = s.squad.slice(0, 3);
  const keys = short.map(E.worldPersonKey);
  for (const player of short) player.contract_years = 1;
  s.career.reputation = 100;
  assert(E.leaveOffice(s).ok);
  s = waitFor(s, 2, 2);
  const before = E.worldRoster(s, id);
  const names = (players) =>
    Array.from(players, (p: any) => [
      E.worldPersonKey(p),
      p.age,
      p.contract_years,
    ]);
  const after = hire(s, id);
  assert.deepEqual(names(after.squad), names(before));
  const retained = before.filter(p => keys.includes(E.worldPersonKey(p)));
  assert(retained.length > 0);
  for (const player of retained) assert.equal(player.contract_years, 1);
  for (const key of keys) {
    if (!retained.some(p => E.worldPersonKey(p) === key)) {
      assert.notEqual(s.career.sim.owners[key], id);
    }
  }
}

// 取消报名后即使换成后台执教，夏窗公布的名单也必须约束冬窗前的每一场。
{
  let s = fresh();
  const id = s.clubId;
  const star = s.squad.find((p) => p.name.includes("布鲁诺·费尔南德斯"));
  const key = E.worldPersonKey(star);
  const registered = E.currentRoster(s).map(E.worldPersonKey);
  assert(registered.includes(key));
  assert(
    E.submitRoster(
      s,
      registered.filter((k) => k !== key),
    ).ok,
  );
  assert(E.leaveOffice(s).ok);
  s = waitFor(s, 1, 7);
  const group = s.career.sim.domestic.groups.英超;
  assert(group.played > 0);
  assert(!E.domesticSide(s, "英超", id).lineup.includes(key));
  const people = s.career.sim.heritage.clubs[id].people;
  assert(!people[key]);

  // 模拟该轮有职位的原队，核对接任前已踢完的联赛场次也能在球员卡中看到。
  const career = structuredClone(s.career);
  career.sim.unemployed = false;
  career.sim.turn = s.round;
  career.sim.terms.push({ clubId: id, from: E.worldTurn(s) });
  const back = loadState(E.newGame(id, career, s.history));
  const regular = back.squad.find(
    (p) => people[E.worldPersonKey(p)]?.season[0],
  );
  const actual = people[E.worldPersonKey(regular)].season;
  assert.equal(regular.stats.games, actual[0]);
  assert.equal(regular.stats.goals, actual[1]);
  assert.equal(regular.stats.assists, actual[2]);
  assert(!E.currentRoster(back).map(E.worldPersonKey).includes(key));

  const banned = loadState(s);
  E.worldClub(banned, id).ban = "1-winter";
  assert(E.advanceUnemployed(banned).ok);
  assert(!E.domesticSide(banned, "英超", id).lineup.includes(key));
  assert(E.advanceUnemployed(s).ok);
  assert(E.domesticSide(s, "英超", id).lineup.includes(key));
}

// 退休日期届满的老将不因跳槽继续占用原队名额或出现在询价入口。
{
  const s = fresh();
  const p = s.squad.find((p) => p.name.includes("希顿"));
  p.age = 40;
  p.contract_years = 1;
  p.retirement = { year: 1, untilContractEnd: true };
  const key = E.worldPersonKey(p);
  s.round = 12;
  s.audit = { finalRank: 1, eliteOffers: [{ clubId: "esp_mad_white" }] };
  const dest = loadState(E.acceptEliteOffer(s).state);
  assert.equal(E.worldMember(dest, key), null);
  const prior = dest.career.director.clubs[s.clubId];
  assert(prior.former.some((q) => E.worldPersonKey(q) === key && q.retired));
  assert(!prior.squad.some((q) => E.worldPersonKey(q) === key));
}

// 季中离任冻结本人的实际签约表现，返聘后不重复记为新任期的交易。
{
  let s = E.newGame(cov);
  const p = s.squad[0];
  Object.assign(p, {
    origin: "transfer",
    signedSeason: 1,
    cost: 66.8,
    stats: { season: 1, games: 16, goals: 7, assists: 2 },
  });
  s.seasonStats.bought = p.cost;
  assert(E.leaveOffice(s).ok);
  p.stats.goals++;
  s = hire(waitFor(s, 1, 2), cov);
  const first = s.career.sim.terms[0];
  assert.equal(first.reviews.length, 1);
  assert.equal(first.reviews[0].cost, 66.8);
  assert.equal(first.reviews[0].games, 16);
  assert.equal(first.reviews[0].goals, 7);
  assert.equal(first.reviews[0].assists, 2);
  const lines = [];
  E.jobDesk(s, "jobs:terms", (line) => lines.push(line));
  assert.match(lines.join(" "), /16 场.*7 球.*2 助/);
  assert(E.leaveOffice(s).ok);
  assert.equal(s.career.sim.terms.at(-1).signings, 0);
  assert.equal(s.career.sim.terms.at(-1).reviews.length, 0);
}
console.log(
  "后台交易、主帅和青训、动态声望、解雇求职及考文垂升超后跨国返聘通过",
);
