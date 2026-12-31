// 在交付脚本内回放同一份世界、竞价和个人职业记录，不新增生产 API。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const page = require("node:fs").readFileSync("index.html", "utf8");
const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({ console });
const internal = [
  "approachPlayer",
  "competingBids",
  "openAuction",
  "marketPerson",
  "worldClub",
  "worldDealBlock",
  "commitWorldDeal",
  "marketDeal",
  "holdRivalBid",
  "marketBlock",
  "freezeEstimate",
  "scoutEstimate",
  "careerGoal",
  "careerPreference",
  "fulfillPlayerGoal",
  "playerCareerRound",
  "requestDeparture",
  "resolvePlayerRequest",
  "wageWave",
  "denyRaise",
  "postponeRetirement",
  "retireDuePlayers",
  "hireGraduate",
  "induct",
  "worldSeason",
  "worldTurn",
  "transferDesk",
  "worldMember",
  "worldPersonKey",
  "worldRoster",
  "worldClubList",
  "refuseBid",
  "isPlayerOut",
  "archiveClub",
  "currentSeller",
  "removePlayer",
  "generateBosmanTargets",
];
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = {" + internal.join(",") + ",",
  ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);

function fresh() {
  const s = E.newGame("eng_man_red");
  s.round = 3;
  s.cash = 500;
  s.staff.medical.level = 1;
  s.coach.power = 0;
  return s;
}
function entries(s, page) {
  const rows = [];
  E.transferDesk(s, page, (label, run, page) =>
    rows.push({ label, run, page }),
  );
  return rows;
}
function target(s) {
  const club = E.worldClubList(s).find((x) => x.name === "曼彻斯特城");
  const roster = E.worldRoster(s, club.clubId);
  const player = roster.find(
    (p) =>
      p.market_value_m >= 5 &&
      p.market_value_m <= 45 &&
      p.wage_k < 160 &&
      roster.filter((t) => t.position === p.position).length > 1,
  );
  const key = E.worldPersonKey(player);
  const result = E.approachPlayer(s, club.clubId, key);
  assert.ok(result.ok, result.message);
  const id = decodeURIComponent(result.page.split(":")[2]);
  const t = E.getTargetDef(s, id);
  assert.equal(E.marketPerson(t), key);
  return t;
}

// 未精查双向估值，误差和区间严格受限。换球探、投建网络和读档均不能改写旧报告。
{
  const s = fresh();
  const sides = new Set();
  for (const grade of [1, 2, 3]) {
    s.staff.chief_scout.level = grade;
    const max = [0, 11, 7, 3][grade];
    for (let i = 0; i < 90; i++) {
      const r = E.scoutEstimate(s, {
        player_id: "sample_" + i,
        ability: 60,
        potential: 98,
      });
      for (const x of [r.ca, r.pa]) {
        const [lo, hi] = x.range.split("–").map(Number);
        assert.ok(Math.abs(x.predicted - x.actual) <= max);
        assert.ok(lo <= x.actual && x.actual <= hi && lo >= 1 && hi <= 99);
        assert.ok(lo <= x.predicted && x.predicted <= hi);
      }
      sides.add(Math.sign(r.ca.predicted - 60));
    }
  }
  assert.ok(sides.has(-1) && sides.has(1));
  const t = target(s);
  const first = JSON.stringify(E.scoutView(s, t));
  s.staff.chief_scout.level = 1;
  E.worldClub(s, s.clubId).operations = { completions: { scout: [1, 2, 3] } };
  const [lo, hi] = E.scoutEstimate(s, t).ca.range.split("–").map(Number);
  assert.equal(hi - lo, 8);
  const loaded = JSON.parse(JSON.stringify(s));
  assert.equal(JSON.stringify(E.scoutView(loaded, t)), first);
  const reportPage = "trade:review:" + encodeURIComponent(t.player_id);
  assert.ok(
    !entries(loaded, reportPage).some((r) => r.label.includes("当时实际")),
  );
  const ap = loaded.ap;
  assert.ok(E.inspectTarget(loaded, t.player_id).ok);
  assert.ok(!E.inspectTarget(loaded, t.player_id).ok);
  assert.equal(loaded.ap, ap - 1);
  assert.ok(
    entries(loaded, reportPage).some((r) => r.label.includes("当时实际")),
  );
  s.director.fog = false;
  assert.equal(E.scoutView(s, t).ability, String(t.true_ability));
}

// 一个报价失效后不参与竞争。玩家满足最终条件，卖方只收到首付，旧估计与后续成长分列。
{
  const s = fresh();
  const t = target(s);
  const id = t.player_id;
  const key = E.marketPerson(t);
  E.openAuction(s, t, { forceRivals: true });
  assert.ok(E.startNegotiation(s, id).ok);
  const bids = E.competingBids(s, t);
  assert.equal(bids.length, 2);
  E.worldClub(s, bids[0].to).cash = 0;
  assert.equal(E.competingBids(s, t).length, 1);
  const seller = E.worldClub(s, t.sourceClub);
  const start = seller.cash;
  const mine = s.cash;
  const fee = Math.ceil(s.negotiation.lockedAskFee * 1.25);
  E.setNegotiationField(s, "fixedFee", fee);
  assert.ok(E.submitClubOffer(s).ok);
  E.setNegotiationField(s, "wage", t.desired_wage_k * 2 + 20);
  const result = E.submitContractOffer(s);
  assert.ok(result.ok, result.message);
  const arrived = E.worldMember(s, key);
  assert.equal(arrived.clubId, s.clubId);
  assert.ok(
    !E.worldRoster(s, t.sourceClub).some((p) => E.worldPersonKey(p) === key),
  );
  assert.equal(seller.cash, Math.round((start + fee) * 10) / 10);
  assert.ok(s.cash <= mine - fee);
  const cash = s.cash;
  assert.ok(!E.submitContractOffer(s).ok);
  assert.equal(s.cash, cash);
  arrived.player.ability += 2;
  const rows = entries(s, "trade:review:" + encodeURIComponent(id));
  assert.ok(rows.some((x) => x.label.includes("后续能力变化 +2")));
}

// 被截胡后禁止重复提交，切换入口也不能向旧主买人。
{
  const s = fresh();
  const t = target(s);
  const key = E.marketPerson(t);
  const start = s.cash;
  E.openAuction(s, t, { forceRivals: true });
  assert.ok(E.startNegotiation(s, t.player_id).ok);
  const bids = E.competingBids(s, t);
  const best = bids[0];
  best.wage = Math.round(t.desired_wage_k * 2.5);
  best.fee = best.down = Math.ceil(t.asking_fee_m * 1.5);
  const club = E.worldClub(s, best.to);
  club.cash = 300;
  club.wageCap = 10000;
  assert.ok(E.holdRivalBid(s, best));
  s.negotiation.fixedFee = s.negotiation.lockedAskFee;
  assert.ok(E.submitClubOffer(s).ok);
  s.negotiation.wage = E.demandedWage(s, s.negotiation);
  const loaded = JSON.parse(JSON.stringify(s));
  for (const state of [s, loaded]) {
    assert.ok(!E.submitContractOffer(state).ok);
    assert.equal(state.cash, start);
    assert.equal(E.worldMember(state, key).ownerId, best.to);
    assert.equal(E.worldClub(state, best.to).cash, 300 - best.down);
    assert.ok(!E.approachPlayer(state, t.sourceClub, key).ok);
    assert.ok(!E.startNegotiation(state, t.player_id).ok);
  }
}

// 申请与具体报价分开。拒绝后可以重谈，罢训不会清除其他伤病。
{
  const s = fresh();
  const p = s.squad[0];
  p.profile.ambition = 20;
  p.profile.loyalty = 1;
  p.stats = { season: s.season, games: 0, available: 0 };
  E.playerCareerRound(s);
  assert.ok(!p.exitRequest);
  p.stats.available = 8;
  E.playerCareerRound(s);
  assert.match(p.exitRequest.reasons.games, /可出场 8 场/);
  E.requestDeparture(s, p, "pay", "要求加薪");
  assert.equal(Object.keys(p.exitRequest.reasons).length, 2);
  E.resolvePlayerRequest(s, p, "reject");
  s.round++;
  E.playerCareerRound(s);
  const mood = s.lockerRoom;
  E.playerCareerRound(s);
  assert.equal(s.lockerRoom, mood);
  s.round++;
  E.playerCareerRound(s);
  assert.ok(p.careerStrike && E.isPlayerOut(s, p));
  p.injuredRounds = 1;
  E.resolvePlayerRequest(s, p, "talk");
  assert.ok(!p.careerStrike && E.isPlayerOut(s, p));
  p.injuredRounds = 0;
  p.stats.games++;
  s.round++;
  E.playerCareerRound(s);
  assert.ok(!p.exitRequest);
}
{
  const s = fresh();
  const p = s.squad[0];
  assert.ok(E.startListing(s, p.player_id).ok);
  const offer = s.listing.offers[0];
  assert.ok(E.refuseBid(s, offer.id).ok);
  // 拒绝报价后的跟踪项不挂红点，罢训后仍能在第四回合和解。
  const calm = JSON.parse(JSON.stringify(s));
  const tracked = calm.squad[0];
  assert.equal(E.isPendingPlayerRequest(tracked), false);
  calm.lockerRoom = 85;
  for (let i = 0; i < 4; i++) {
    calm.round++;
    E.playerCareerRound(calm);
  }
  assert.ok(!tracked.exitRequest && !tracked.careerStrike);
  assert.equal(tracked.exitTruce, calm.round + 4);
  assert.equal(p.exitRequest.bid.buyer, offer.buyer);
  assert.ok(E.startListing(s, p.player_id).ok);
  assert.ok(E.acceptListing(s, "cash").ok);
  assert.ok(!p.exitRequest);
  s.round++;
  E.playerCareerRound(s);
  assert.ok(!p.careerStrike);
}

// 同一笔调薪只传播一轮。既有顶薪匹配与可谈诉求分开，禁谈不绕过。
{
  const s = fresh();
  const [signer, match, one, two] = s.squad;
  for (const p of [match, one, two]) {
    p.wage_k = 25;
    p.ability = signer.ability;
    p.role_promise = signer.role_promise;
  }
  match.matchPay = true;
  signer.wage_k = 400;
  E.wageWave(s, signer, 200);
  assert.equal(match.wage_k, 400);
  assert.ok(one.payClaim && two.payClaim);
  one.renewAfter = E.worldTurn(s) + 1;
  assert.ok(!E.startRenewal(s, one.player_id).ok);
  E.denyRaise(s, two);
  assert.ok(two.exitRequest.reasons.pay);
  E.wageWave(s, signer, 200);
  assert.ok(!two.payClaim);
  assert.equal(match.wage_k, 400);
}

// 目标只在加盟时达成。挂靴释放工资，教练采用同一身份，聘用只付一次首年薪酬。
{
  const s = fresh();
  const p = s.squad[0];
  const a = p.profile;
  delete a.goal;
  a.loyalty = 20;
  assert.equal(E.careerGoal(s, p).kind, "stay");
  a.loyalty = 1;
  a.ambition = 20;
  a.goal = E.careerGoal(s, p);
  assert.equal(a.goal.kind, "dream");
  assert.ok(E.careerPreference(s, a.goal, a.goal.club) > 1);
  E.fulfillPlayerGoal(s, p, s.clubId);
  assert.ok(!a.goal.done);
  E.fulfillPlayerGoal(s, p, a.goal.club);
  assert.equal(a.goal.done, E.worldTurn(s));
  p.playerAssistant = true;
  p.retirement = { year: E.worldSeason(s) };
  assert.ok(E.postponeRetirement(s, p).ok);
  s.audit = { finalRank: 3 };
  E.retireDuePlayers(s);
  assert.ok(!p.retired);
  s.career.sim.year++;
  const wage = E.totalWage(s);
  p.profile.played = 3;
  E.retireDuePlayers(s);
  assert.ok(p.retired && !s.squad.includes(p));
  assert.equal(E.totalWage(s), Math.round((wage - p.wage_k) * 10) / 10);
  assert.ok(E.induct(s, s.world.former.indexOf(p)));
  s.audit = null;
  assert.ok(!E.hireGraduate(s, p).ok);
  s.coach = null;
  assert.ok(E.hireGraduate(s, p).ok);
  assert.equal(s.coach.worldKey, E.worldPersonKey(p));
  const paid = s.cash;
  assert.ok(!E.hireGraduate(s, p).ok);
  assert.equal(s.cash, paid);
}
// 买卖双方的分期金额、到期季与历史固定总价保持一致，尾差只进最后一期。
for (const years of [2, 3]) {
  const s = fresh();
  const t = E.getTargetDef(s, "mkt_02");
  const sellerId = E.currentSeller(s, t);
  const seller = E.worldClub(s, sellerId);
  const before = seller.cash;
  assert.ok(E.startNegotiation(s, t.player_id).ok);
  const fee = 45.2;
  E.setNegotiationField(s, "fixedFee", fee);
  E.setNegotiationField(s, "installmentYears", years);
  assert.ok(E.submitClubOffer(s).ok);
  s.negotiation.wage = E.demandedWage(s, s.negotiation);
  const result = E.submitContractOffer(s);
  assert.ok(result.ok, result.message);
  const dues = seller.dues;
  assert.equal(dues.length, years - 1);
  const bills = s.payables.filter((q) => q.source === "installment");
  const split = years === 2 ? [20.3] : [13.6, 13.5];
  for (const [i, amount] of split.entries()) {
    assert.equal(bills[i].amount, amount);
    assert.equal(dues[i].amount, amount);
    assert.equal(dues[i].year, bills[i].dueSeason);
  }
  const total = dues.reduce((sum, d) => sum + d.amount, seller.cash - before);
  assert.equal(Math.round(total * 10) / 10, fee);
  const h = s.career.sim.heritage;
  assert.equal(h.clubs[s.clubId].buys[1].fee, fee);
  assert.equal(h.clubs[sellerId].sales[1].fee, fee);
  assert.equal(h.directors.player.net, -fee);
}

// 没有明确下家的事件只能记卖方，压哨转会以扣除分成之前的约定总价为准。
{
  const s = fresh();
  const p = s.squad[0];
  E.removePlayer(s, p.player_id, 36);
  const h = s.career.sim.heritage;
  assert.equal(h.clubs[s.clubId].sales[1].other, "");
  assert.equal(h.clubs[s.clubId].sales[1].fee, 36);
  assert.equal(h.directors.player.net, 36);
  assert.equal(E.worldMember(s, E.worldPersonKey(p)), null);
}
{
  const s = fresh();
  s.round = 4;
  E.generateDeadlineBoard(s);
  const sale = s.deadlineBoard.lines.find((line) => line.kind === "bid");
  const p = s.squad.find((q) => q.player_id === sale.playerId);
  p.sellOnPercent = 30;
  assert.ok(E.resolveDeadlineLine(s, sale.id, true).ok);
  assert.equal(s.career.sim.heritage.clubs[s.clubId].sales[1].fee, sale.fee);
  assert.ok(!E.resolveDeadlineLine(s, sale.id, true).ok);
  assert.equal(s.career.sim.heritage.directors.player.net, sale.fee);
}

// 禁令和离任均在费用与 AP 支出前生效。旧页面留存的操作也不能越权。
{
  const s = fresh();
  s.round = 8;
  E.generateBosmanTargets(s);
  const free = s.bosmanTargets[0];
  s.director.ban = "1-winter";
  const before = [s.ap, s.cash, s.pendingBosman.length];
  assert.ok(!E.signBosmanTarget(s, free.id).ok);
  assert.deepEqual([s.ap, s.cash, s.pendingBosman.length], before);
  delete s.director.ban;
  assert.ok(E.signBosmanTarget(s, free.id).ok);
  const member = E.worldMember(s, E.marketPerson(free));
  const other = E.worldClubList(s).find(
    (c) => c.clubId !== member.clubId && c.clubId !== s.clubId,
  );
  const deal = E.marketDeal(
    s,
    member.player,
    member.clubId,
    other.clubId,
    1,
    1,
    1,
    3,
    "轮换奇兵",
  );
  assert.match(E.worldDealBlock(s, deal), /预签/);
}
{
  const s = fresh();
  const t = target(s);
  const listed = entries(s, "trade:target:" + encodeURIComponent(t.player_id));
  const start = listed.find((item) => item.label.startsWith("加入竞价"));
  assert.ok(E.leaveOffice(s).ok);
  const before = [s.cash, s.ap, s.squad.length];
  assert.ok(!start.run().ok);
  assert.ok(!E.startNegotiation(s, t.player_id).ok);
  assert.ok(!E.startListing(s, s.squad[0].player_id).ok);
  assert.deepEqual([s.cash, s.ap, s.squad.length], before);
}

// 返聘保留已出具的报告。当窗禁谈到下年度失效，未保存整份动态市场。
{
  const s = fresh();
  const t = target(s);
  const key = E.marketPerson(t);
  assert.ok(E.startNegotiation(s, t.player_id).ok);
  E.setNegotiationField(s, "fixedFee", 0);
  E.submitClubOffer(s);
  E.submitClubOffer(s);
  const prior = E.archiveClub(s);
  assert.ok(!prior.market && !prior.dynamicTargets);
  s.career.director.clubs[s.clubId] = prior;
  s.career.sim.turn = 4;
  const resume = () =>
    E.newGame(s.clubId, JSON.parse(JSON.stringify(s.career)), s.history);
  const current = resume();
  assert.ok(!E.approachPlayer(current, t.sourceClub, key).ok);
  s.career.sim.year++;
  s.career.sim.turn = 3;
  const next = resume();
  assert.ok(E.approachPlayer(next, t.sourceClub, key).ok);
  assert.equal(
    JSON.stringify(next.director.estimates[t.player_id]),
    JSON.stringify(s.director.estimates[t.player_id]),
  );
}
console.log("竞价、归属、双向估计、申请与施压、工资和退役转教练通过");
