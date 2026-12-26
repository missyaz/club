// 在实际 H5 包内开放少数内部结算函数，仅用于重放多入口冲突。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const context = vm.createContext({ console });
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  source.replace(
    "const Engine = {",
    "const Engine = { personKey,arrivePendingBosman,closeIncoming,registerPendingBuyouts,finalizeSigning,signTargetDirect,",
  ),
  context,
);
const E = context.FD_ENGINE;
function setup(round = 8) {
  E.setRng(() => 0.35);
  const s = E.newGame("eng_man_red");
  s.round = round;
  s.cash = 900;
  s.wageCap = 20000;
  s.staff.medical.level = 3;
  E.beginRound(s);
  return s;
}
function finances(s) {
  return JSON.stringify([
    s.cash,
    s.ffpMargin,
    s.payables,
    s.seasonStats,
    s.ledger,
    s.squad.map((p) => p.player_id),
  ]);
}
function contract(s, id) {
  assert(E.startNegotiation(s, id).ok);
  const neg = s.negotiation;
  assert(E.setNegotiationField(s, "fixedFee", neg.lockedAskFee).ok);
  assert(E.submitClubOffer(s).ok);
  assert(E.setNegotiationField(s, "wage", E.demandedWage(s, neg) + 1).ok);
}
function warnings(s) {
  return s.delayedFlags.filter((f) => f.flagId === "injury_bomb");
}

// 报价发出后发生预签。普通、快捷和压哨路径均不得再买同一来源。
{
  const s = setup();
  const line = s.deadlineBoard.lines[0];
  const id = line.target.player_id;
  const free = s.bosmanTargets[0];
  free.source_uid = line.target.source_uid;
  contract(s, id);
  const swap = E.negotiationView(s).swapCandidates[0];
  E.setNegotiationField(s, "swapPlayerId", swap.player_id);
  E.setNegotiationField(s, "installmentYears", 3);
  assert(E.signBosmanTarget(s, free.id).ok);
  const before = finances(s);
  assert(!E.finalizeSigning(s).ok);
  assert.equal(E.signTargetDirect(s, id, { fee: 3 }), null);
  assert(!E.resolveDeadlineLine(s, line.id, true).ok);
  E.cancelNegotiation(s);
  assert(!E.startNegotiation(s, id).ok);
  assert.equal(finances(s), before);
  s.season++;
  s.round = 1;
  s.pendingBosman.push({ ...free, id: "legacy-duplicate", arrivalSeason: 2 });
  assert.equal(E.arrivePendingBosman(s).length, 1);
  assert.equal(E.arrivePendingBosman(s).length, 0);
  const arrived = s.squad.filter((p) => p.source_uid === free.source_uid);
  assert.equal(arrived.length, 1);
  assert.equal(E.personKey(arrived[0]), "real_" + free.source_uid);
}
{
  const s = setup();
  const line = s.deadlineBoard.lines[0];
  const club = line.target.source_club_name;
  const before = finances(s);
  s.director.relations[club] = -40;
  assert(!E.resolveDeadlineLine(s, line.id, true).ok);
  s.director.relations[club] = 0;
  s.loanedPlayers.push({ ...line.target, player_id: "out-on-loan" });
  assert(!E.resolveDeadlineLine(s, line.id, true).ok);
  assert.equal(finances(s), before);
}
console.log("预签、租借、压哨、世仇与互换分期失败不记账通过");

// 虚拟时钟只对有效编辑收费，体检通过后成交，不足一小时则退场。
{
  const s = setup(4);
  contract(s, "mkt_02");
  assert.equal(s.deadlineBoard.hoursLeft, 5);
  E.setNegotiationField(s, "wage", s.negotiation.wage);
  assert.equal(s.deadlineBoard.hoursLeft, 5);
  assert(E.transferClauses(s, "extend").ok);
  assert.equal(s.deadlineBoard.hoursLeft, 4.5);
  const last = JSON.parse(JSON.stringify(s));
  last.deadlineBoard.hoursLeft = 0.8;
  const before = finances(last);
  assert(!E.submitContractOffer(last).ok);
  assert.equal(last.deadlineBoard.hoursLeft, 0);
  assert.equal(last.negotiation, null);
  assert.equal(finances(last), before);
  assert(E.submitContractOffer(s).ok);
  assert.equal(s.deadlineBoard.hoursLeft, 3.5);
}
{
  const s = setup(4);
  const results = [
    ["loan", "raise"],
    ["raise", "loan"],
  ].map((actions) => {
    const state = JSON.parse(JSON.stringify(s));
    const line = state.deadlineBoard.lines.find((l) => l.id === "blindbox");
    for (const action of [...actions, "check"]) {
      assert(E.deadlineAction(state, line.id, action).ok);
      assert(!E.deadlineAction(state, line.id, action).ok);
    }
    assert.equal(state.deadlineBoard.hoursLeft, 4);
    assert.equal(
      line.buyout,
      Math.round((s.deadlineBoard.lines[1].fee + 2) * 10) / 10,
    );
    assert.equal(line.fee, Math.round(line.buyout) / 10);
    return [line.fee, line.buyout, line.acceptLabel];
  });
  assert.deepEqual(results[0], results[1]);
}
console.log("普通谈判、体检超时、重复操作与先加价或先改租通过");

// 同一个红灯分支分别压价、强签、改租后放弃及改租后买断。
const medical = setup(4);
contract(medical, "mkt_07");
assert(E.submitContractOffer(medical).ok);
assert.equal(medical.negotiation.field, "medical");
const copyMedical = () => JSON.parse(JSON.stringify(medical));
{
  const discount = copyMedical();
  assert(E.acceptMedicalDiscount(discount).ok);
  assert.equal(warnings(discount).length, 0);
  assert.equal(discount.deadlineBoard.hoursLeft, 3.5);
  const force = copyMedical();
  assert(E.forceMedical(force).ok);
  assert.equal(warnings(force).length, 1);
  const rent = copyMedical();
  assert(E.signIncoming(rent, "option").ok);
  rent.round = 12;
  E.closeIncoming(rent, 1);
  assert.equal(warnings(rent).length, 0);
}
for (const [mode, penalty] of [
  ["required", "ban"],
  ["games", "cap"],
  ["option", "ban"],
  ["safe", "cap"],
]) {
  const s = copyMedical();
  assert(E.signIncoming(s, mode).ok);
  const p = s.squad.find((p) => p.incoming);
  const price = p.incoming.price;
  p.incoming.exercise = true;
  p.stats = { season: 1, games: 15 };
  s.round = 12;
  s.director[penalty] = "2-summer";
  E.closeIncoming(s, 1);
  assert(!s.squad.includes(p));
  assert.equal(s.payables.length, 0);
  assert.equal(s.director.pendingBuyouts.length, 1);
  s.season = 2;
  s.round = 3;
  s.seasonStats.bought = 0;
  s.seasonStats.sold = 0;
  E.registerPendingBuyouts(s);
  assert(!s.squad.includes(p));
  const cash = s.cash;
  const ffp = s.ffpMargin;
  if (penalty === "ban") s.round = 8;
  else s.seasonStats.sold = price;
  E.registerPendingBuyouts(s);
  E.registerPendingBuyouts(s);
  assert.equal(s.squad.filter((x) => x.player_id === p.player_id).length, 1);
  assert.equal(s.cash, Math.round((cash - price) * 10) / 10);
  assert.equal(s.ffpMargin, Math.round((ffp - price) * 10) / 10);
  assert.equal(s.director.pendingBuyouts.length, 0);
  assert.equal(warnings(s).length, 1);
}
console.log("体检分支互斥和四种受限买断延迟注册、只扣一次通过");
{
  const s = setup(3);
  const p = E.getSellablePlayers(s, false).find(
    (p) => !s.inboxEvents.some((e) => e.args?.pid === p.player_id),
  );
  const clubId = "eng_south_gulls";
  delete s.director.budgets;
  s.director.domino = {
    clubId,
    buyer: "临时买家",
    fund: 999,
    position: p.position,
    round: s.round,
  };
  assert(E.startListing(s, p.player_id).ok);
  const offer = s.listing.offers.find((o) => o.id === "domino");
  assert(!s.listing.offers.some((o) => o.desc.includes("意愿 70%")));
  assert(E.acceptListing(s, offer.id).ok);
  assert.equal(
    s.director.budgets[clubId],
    Math.round((999 - offer.total) * 10) / 10,
  );
}
console.log("缺少买家预算表的旧档可按当轮补位资金完成出售");
