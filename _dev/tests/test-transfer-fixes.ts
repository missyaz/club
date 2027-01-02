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
  // 本组只回放计时和医疗，给出足以胜过竞争者的周薪，保持单次编辑的耗时不变。
  assert(E.setNegotiationField(s, "wage", E.demandedWage(s, neg) * 2).ok);
}
function warnings(s) {
  return s.delayedFlags.filter((f) => f.flagId === "injury_bomb");
}

// 同一球员、金额和个人待遇，普通签约与情报板必须得到同一买家。
function schickBoard() {
  E.setRng(() => 0.35);
  const s = E.newGame("eng_man_red");
  s.round = 4;
  s.newgenSeed = 1;
  s.career.sim.seed = 1;
  const line = E.generateDeadlineBoard(s).lines[0];
  assert(line && line.target && line.target.name && line.fee > 0);
  return s;
}
{
  const normal = schickBoard();
  const line = normal.deadlineBoard.lines[0];
  const id = line.target.player_id;
  const key = "real_" + line.target.source_uid;
  const direct = structuredClone(normal);
  const displayed = E.deadlineSummary(normal, line);
  // 竞价对手摘要需稳定且非空，与普通谈判入口保持一致。
  assert.match(displayed, /周薪 €/);
  assert(E.startNegotiation(normal, id).ok);
  assert.equal(E.deadlineSummary(normal, line), displayed);
  const pending = structuredClone(normal);
  const before = finances(normal);
  Object.assign(normal.negotiation, {
    fixedFee: line.fee,
    wage: line.target.wage_k,
    years: 3,
    role: E.getTargetDef(normal, id).desired_role,
  });
  const ordinary = E.finalizeSigning(normal);
  const owner = E.worldMember(normal, key).ownerId;
  assert.equal(line.status, ordinary.ok ? "expired" : "lost");
  assert(!E.deadlineAction(normal, line.id, "raise").ok);
  if (!ordinary.ok) assert.equal(finances(normal), before);
  // 直接出价、谈判中、旧档无记录和退出后重报，都要比较同一批竞争者并得到一致结果。
  const legacy = structuredClone(direct);
  delete legacy.career.sim.auctions;
  const exited = structuredClone(pending);
  assert(E.cancelNegotiation(exited).ok);
  assert.equal(E.deadlineSummary(exited, exited.deadlineBoard.lines[0]), displayed);
  assert(exited.career.sim.auctions[key].exited);
  for (const s of [direct, pending, legacy, exited]) {
    const result = E.resolveDeadlineLine(s, line.id, true);
    assert.equal(result.ok, ordinary.ok);
    if (!ordinary.ok) {
      assert.equal(result.message, ordinary.message);
      assert.equal(E.worldMember(s, key).ownerId, owner);
      assert.equal(finances(s), before);
      assert(!s.negotiation);
      assert.equal(s.market[id].gone, true);
    }
    assert.equal(s.career.sim.auctions[key].closed, true);
    assert.equal(s.deadlineBoard.lines[0].status, ordinary.ok ? "accepted" : "lost");
    const after = JSON.stringify(s);
    assert(!E.resolveDeadlineLine(s, line.id, true).ok);
    assert.equal(JSON.stringify(s), after);
  }
}
{
  // 截止日投标不能沿用另一名球员的报价上限，也不能取消那份谈判。
  const s = schickBoard();
  assert(E.startNegotiation(s, "mkt_01").ok);
  const open = JSON.stringify(s.negotiation);
  // 动态情报板不再绑定固定的竞争球队，与相同条件下没有挂起谈判的成交结果比对。
  const control = structuredClone(s);
  control.negotiation = null;
  const expected = E.resolveDeadlineLine(control, "hijack", true);
  const result = E.resolveDeadlineLine(s, "hijack", true);
  assert.equal(result.ok, expected.ok);
  assert.equal(result.message, expected.message);
  assert.equal(finances(s), finances(control));
  assert.equal(JSON.stringify(s.negotiation), open);
}
{
  // 发传真时两家对手都已耗尽预算。只让仍符合资格的买家入账，不能重复成交。
  const s = schickBoard();
  const line = s.deadlineBoard.lines[0];
  const id = line.target.player_id;
  const key = "real_" + line.target.source_uid;
  assert(E.startNegotiation(s, id).ok);
  const bids = Object.values<any>(s.career.sim.auctions[key].bids);
  assert.equal(bids.length, 2);
  for (const bid of bids) s.career.sim.clubs[bid.to].cash = 0;
  const cash = s.cash;
  assert(E.resolveDeadlineLine(s, line.id, true).ok);
  assert.equal(s.cash, Math.round((cash - line.fee) * 10) / 10);
  assert.equal(E.worldMember(s, key).ownerId, s.clubId);
  assert(!s.negotiation);
  assert.equal(s.deadlineBoard.hoursLeft, 4);
  assert(!E.resolveDeadlineLine(s, line.id, true).ok);
  assert.equal(s.ledger.filter((r) => r.label.includes(line.target.name)).length, 1);
}
{
  const s = schickBoard();
  const line = s.deadlineBoard.lines[0];
  line.fee = 1;
  const before = finances(s);
  assert.match(E.resolveDeadlineLine(s, line.id, true).message, /卖方/);
  assert.equal(line.status, "open");
  assert.equal(finances(s), before);
}
{
  // 卖出前锋后，限时替代与原战线指向同一人。选哪条都只能产生一笔交易。
  const s = schickBoard();
  const [focus, , sale] = s.deadlineBoard.lines;
  // 截胡目标已从全库动态抽取，显式构造同位置、同一人、同窗双报价。
  sale.playerId = s.squad.find((p) => p.position === focus.target.position).player_id;
  assert(E.resolveDeadlineLine(s, sale.id, true).ok);
  const replacement = s.deadlineBoard.lines.find((l) => l.id === "replacement");
  assert.equal(replacement.target.position, focus.target.position);
  replacement.target = focus.target;
  replacement.fee = focus.fee;
  const key = E.personKey(focus.target);
  const bid = Object.values<any>(s.career.sim.auctions[key].bids)[0];
  const rival = E.CLUBS_DB.clubs.find((club) => club.club_id === bid.to);
  bid.fee = focus.fee * 4;
  bid.down = bid.fee;
  s.career.sim.clubs[bid.to].cash = bid.fee * 2;
  assert(E.deadlineSummary(s, replacement).includes(rival.display_name));
  const before = finances(s);
  const lost = E.resolveDeadlineLine(s, replacement.id, true);
  assert(lost.message.includes(rival.display_name));
  assert.equal(E.worldMember(s, key).ownerId, bid.to);
  assert.equal(focus.status, "lost");
  assert.equal(replacement.status, "lost");
  assert(!E.resolveDeadlineLine(s, focus.id, true).ok);
  assert.equal(finances(s), before);
}
console.log("截止日与普通谈判同价竞标、卖方底价与买方资格复核通过");

// 报价发出后发生预签。普通、快捷和压哨路径均不得再买同一来源。
{
  const s = setup();
  const line = s.deadlineBoard.lines[0];
  const id = line.target.player_id;
  const free = s.bosmanTargets[0];
  // 先确认旧卖方无权办理预签，再让两个入口指向同一人和真实合同归属。
  free.source_uid = line.target.source_uid;
  // 预签复用同一份动态球探报告，否则预占 UID 会先于合同归属检查拦截。
  free.player_id = id;
  free.contractClub = s.clubId;
  const beforeReservation = finances(s);
  assert.match(E.signBosmanTarget(s, free.id).message, /原俱乐部已不持有合同/);
  assert.equal(finances(s), beforeReservation);
  free.contractClub = E.worldMember(s, "real_" + free.source_uid).ownerId;
  free.name = line.target.name;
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
E.getTargetDef(medical, "mkt_07").renown = 5500;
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
