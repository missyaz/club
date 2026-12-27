// 在实际 H5 脚本中从两个入口报价，并从同一个存档重放成交、拒绝、重谈和薪资预检。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({ console });
const internals = [
  "marketPerson",
  "activeAuction",
  "competingBids",
  "followBidPressure",
  "transferDesk",
  "renderNegotiationModal",
  "worldClub",
  "marketDeal",
  "worldDealBlock",
  "commitWorldDeal",
  "contractWages",
  "signTargetDirect",
  "pushEventInstance",
  "closeIncoming",
];
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = {" + internals.join(",") + ",",
  ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);
function fresh(club = "eng_man_red") {
  const s = E.newGame(club);
  s.round = 3;
  s.coach.power = 0;
  s.cash = 500;
  s.staff.medical.level = 1;
  return s;
}
function desk(s, page, keyword) {
  const rows = [];
  E.transferDesk(s, page, (label, run) => rows.push({ label, run }));
  return rows.find((row) => row.label.includes(keyword));
}
function terms(s, id) {
  return E.competingBids(s, E.getTargetDef(s, id)).map((b) => [
    b.to,
    b.fee,
    b.wage,
    b.role,
  ]);
}
function books(s) {
  return JSON.stringify([
    s.cash,
    s.ffpMargin,
    s.ap,
    s.seasonStats,
    s.payables,
    s.ledger,
    s.squad.map((p) => [p.player_id, p.wage_k, p.contract_years, p.matchPay]),
  ]);
}
const snapshot = fresh();
const ids = Object.keys(snapshot.market);
assert.equal(ids.length, 8);
let contestedId = "";
let cleanId = "";
for (const id of ids) {
  const normal = structuredClone(snapshot);
  const office = structuredClone(snapshot);
  assert.ok(E.startNegotiation(normal, id).ok);
  assert.ok(desk(office, "trade:target:" + id, "加入竞价").run().ok);
  const offers = terms(normal, id);
  assert.ok(offers.length === 0 || offers.length === 2);
  assert.deepEqual(offers, terms(office, id));
  if (offers.length === 2) {
    contestedId = contestedId || id;
    assert.match(E.renderNegotiationModal(normal), /竞争报价/);
  } else {
    cleanId = cleanId || id;
    assert.doesNotMatch(E.renderNegotiationModal(normal), /竞争报价/);
  }
  assert.ok(E.cancelNegotiation(normal).ok);
  assert.equal(terms(normal, id).length, 0);
  assert.ok(E.startNegotiation(normal, id).ok);
  assert.deepEqual(offers, terms(normal, id));
}
assert.ok(cleanId, "并非每个目标都会遭他队抢购，应存在无竞争报价的纯单挑谈判");

// 30% 抢购概率分布验证：大样本下被他队竞价比例应稳定落在 30% 附近（绝非 100% 必抢）
{
  let hit = 0;
  let total = 0;
  for (let seed = 1; seed <= 50; seed++) {
    const sample = fresh();
    sample.career.sim.seed = seed;
    for (const tid of ids) {
      assert.ok(E.startNegotiation(sample, tid).ok);
      total++;
      if (terms(sample, tid).length > 0) hit++;
      E.cancelNegotiation(sample);
    }
  }
  const ratio = hit / total;
  assert.ok(
    ratio >= 0.22 && ratio <= 0.38,
    `他队抢购触发率应接近 30%，实测 ${(ratio * 100).toFixed(1)}% (${hit}/${total})`,
  );
}

// 旧档普通入口已经进入个人条款，读档补齐竞争。对手成交不扣玩家任何钱。
{
  const s = fresh();
  let id = contestedId;
  if (!id) {
    for (let seed = 1; seed <= 50 && !id; seed++) {
      const probe = fresh();
      probe.career.sim.seed = seed;
      E.startNegotiation(probe, "mkt_02");
      if (terms(probe, "mkt_02").length === 2) {
        s.career.sim.seed = seed;
        id = "mkt_02";
      }
    }
  }
  assert.ok(id, "应能构造命中 30% 竞价的目标");
  const key = E.marketPerson(E.getTargetDef(s, id));
  E.startNegotiation(s, id);
  E.setNegotiationField(s, "fixedFee", s.negotiation.lockedAskFee);
  assert.ok(E.submitClubOffer(s).ok);
  const auction = E.activeAuction(s, key);
  delete auction.opened;
  auction.bids = {};
  E.ensureStateV11(s);
  assert.equal(terms(s, id).length, 2);
  const rival = E.competingBids(s, E.getTargetDef(s, id))[0];
  rival.wage = 300;
  const buyer = E.worldClub(s, rival.to);
  buyer.wageCap = 10000;
  E.setNegotiationField(s, "wage", E.demandedWage(s, s.negotiation));
  const before = books(s);
  for (const state of [s, JSON.parse(JSON.stringify(s))]) {
    E.ensureStateV11(state);
    const result = E.submitContractOffer(state);
    assert.ok(!result.ok && result.message.includes("未扣款"));
    assert.equal(E.worldMember(state, key).ownerId, rival.to);
    assert.equal(books(state), before);
    assert.ok(!E.startNegotiation(state, id).ok);
  }
}

const id = "mkt_02";
const key = E.marketPerson(E.getTargetDef(snapshot, id));
function rejected(ratio: number, will = "观望") {
  const s = fresh();
  s.market[id].clubPatience = 1;
  assert.ok(E.startNegotiation(s, id).ok);
  s.negotiation.pricing.will = will;
  E.setNegotiationField(s, "fixedFee", s.negotiation.lockedAskFee * ratio);
  assert.ok(!E.submitClubOffer(s).ok);
  assert.equal(s.negotiation.field, "club_failed");
  return s;
}
// 按原价判断答复，卖方同意重启只恢复一次机会，必须重新出价、谈妥工资才能成交。
{
  const s = rejected(0.95);
  const owner = E.worldMember(s, key).ownerId;
  const before = books(s);
  assert.match(E.renderNegotiationModal(s), /data-act="neg-pressure"/);
  const out = structuredClone(s);
  E.cancelNegotiation(out);
  assert.ok(!E.startNegotiation(out, id).ok);
  const answer = desk(out, "trade:home", "跟进经纪人施压").run();
  assert.ok(answer.ok && answer.page === "trade:target:" + id);
  assert.ok(E.startNegotiation(out, id).ok);
  assert.equal(books(out), before);
  assert.match(E.followBidPressure(s, id).message, /同意重启/);
  assert.equal(s.negotiation.field, "club");
  assert.equal(s.negotiation.clubPatience, 1);
  assert.equal(E.worldMember(s, key).ownerId, owner);
  assert.equal(books(s), before);
  const loaded = JSON.parse(JSON.stringify(s));
  assert.ok(!E.followBidPressure(loaded, id).ok);
  assert.equal(loaded.negotiation.clubPatience, 1);
  E.setNegotiationField(s, "fixedFee", s.negotiation.lockedAskFee);
  assert.ok(E.submitClubOffer(s).ok);
  E.setNegotiationField(s, "wage", 220);
  assert.ok(E.submitContractOffer(s).ok);
  assert.equal(E.worldMember(s, key).ownerId, s.clubId);
  assert.ok(!E.followBidPressure(s, id).ok);
}
{
  const s = rejected(0.5);
  const before = books(s);
  E.setNegotiationField(s, "fixedFee", s.negotiation.lockedAskFee);
  assert.match(E.followBidPressure(s, id).message, /维持拒绝/);
  assert.equal(books(s), before);
  E.cancelNegotiation(s);
  assert.ok(!E.startNegotiation(s, id).ok);
  const no = rejected(0.95, "拒绝");
  assert.ok(!E.followBidPressure(no, id).ok);
  assert.doesNotMatch(E.renderNegotiationModal(no), /neg-pressure/);
  const late = rejected(0.95);
  late.round = 8;
  assert.ok(!E.followBidPressure(late, id).ok);
}
{
  const s = rejected(0.95);
  const member = E.worldMember(s, key);
  const buyer = E.worldClubList(s).find((c) => c.name === "曼彻斯特城");
  const deal = E.marketDeal(
    s,
    member.player,
    member.clubId,
    buyer.clubId,
    1,
    1,
    1,
    3,
    "常规主力",
  );
  assert.equal(E.worldDealBlock(s, deal), "");
  E.commitWorldDeal(s, deal);
  const before = books(s);
  assert.ok(!E.followBidPressure(s, id).ok);
  assert.equal(E.worldMember(s, key).ownerId, buyer.clubId);
  assert.equal(books(s), before);
}

// 复现皇马：姆巴佩续约 €700K，贝林厄姆按条款同步到 €700K，合计超帽 €99.8K。
{
  const s = fresh("esp_mad_white");
  const mbappe = s.squad.find((p) => p.name.includes("姆巴佩"));
  const jude = s.squad.find((p) => p.name.includes("贝林厄姆"));
  jude.matchPay = true;
  assert.ok(E.startRenewal(s, mbappe.player_id).ok);
  E.setNegotiationField(s, "wage", 700);
  E.setNegotiationField(s, "commission", 1);
  const preview = E.negotiationView(s);
  assert.equal(preview.wageProjection.over, 99.8);
  assert.match(E.renderNegotiationModal(s), /最高薪匹配.*贝林厄姆.*356\.4/);
  const before = books(s);
  assert.match(
    E.submitContractOffer(s).message,
    /西甲工资限制.*99\.8K.*贝林厄姆/,
  );
  assert.equal(books(s), before);
  assert.equal(jude.matchPay, true);
  // 仅在精确到 €0.1K 后刚好能容纳两份合同的情况下放行。
  s.wageCap = preview.wageProjection.total;
  assert.ok(E.submitContractOffer(s).ok);
  assert.equal(E.wageRoom(s), 0);
  assert.equal(jude.wage_k, 700);
  assert.equal(jude.matchPay, undefined);
  assert.equal(mbappe.wage_k, 700);
  assert.equal(s.cash, 499);
}

// 同一笔引援有多名条款人；换出者离队不再计入。高薪直签不能绕过工资限制。
{
  const s = fresh("esp_mad_white");
  const [one, two] = [...s.squad].sort((a, b) => a.wage_k - b.wage_k);
  one.matchPay = two.matchPay = true;
  const high = Math.max(...s.squad.map((p) => p.wage_k));
  const plan = E.contractWages(s, 300);
  assert.equal(
    plan.extra,
    Math.round((high * 2 - one.wage_k - two.wage_k) * 10) / 10,
  );
  const swap = E.contractWages(s, 300, null, one);
  assert.equal(swap.extra, Math.round((high - two.wage_k) * 10) / 10);
  const before = books(s);
  assert.equal(E.signTargetDirect(s, id, { fee: 20, wage: 300 }), null);
  const former = {
    player_id: "former_fixture",
    wage_k: 300,
    resale: { offer: 20, price: 15, share: 0.2 },
  };
  s.world.former.push(former);
  assert.match(E.settleFormer(s, former.player_id, true).message, /最高薪匹配/);
  assert.equal(former.resale.offer, 20);
  assert.equal(books(s), before);
}
// 韦斯卡老将经第 38 号事件拿到最高薪匹配。原报价含互换，改租后老将继续留队。
const huesca = "club_4212293";
{
  const s = fresh(huesca);
  // v2.4 功勋总监光环（声望90+两冠）用于隔离测试西乙工资帽与最高薪匹配，不绕过声望评估。
  s.career.reputation = 90;
  s.career.titles = 2;
  const veteran = [...s.squad].sort((a, b) => b.wage_k - a.wage_k)[0];
  const promise = E.EVENTS_DATA[37];
  const args = promise.build(s, { pid: veteran.player_id });
  E.pushEventInstance(s, promise, args, false);
  assert.ok(E.resolveEvent(s, s.inboxEvents[0].uid, 0).ok);
  assert.equal(veteran.wage_k, 7.6);
  assert.equal(veteran.matchPay, true);
  assert.ok(E.startNegotiation(s, "mkt_01").ok);
  assert.ok(E.setNegotiationField(s, "swapPlayerId", veteran.player_id).ok);
  const target = E.getTargetDef(s, "mkt_01");
  const origMkt01Renown = target.renown;
  target.renown = 5500; // 仅隔离测试西乙工资帽与最高薪匹配，规避 B 级欧战主力禁租拦截
  const key = E.marketPerson(target);
  const owner = E.worldClub(s, E.worldMember(s, key).ownerId);
  const ownerCash = owner.cash;
  s.wageCap = 139.7;
  assert.equal(E.wageRoom(s), 74.2);
  const loan = E.loanTerms(s);
  assert.equal(loan.wage, 73.2);
  assert.equal(loan.wages.extra, 65.6);
  assert.equal(loan.wages.change, 138.8);
  assert.match(loan.wages.block, /西乙工资限制.*64\.6K.*最高薪匹配.*西尔瓦/);
  const modal = E.renderNegotiationModal(s);
  assert.match(modal, /全队周薪增加 €138\.8K.*64\.6K.*65\.6K/);
  assert.match(modal, /data-mode="simple" disabled/);
  const before = JSON.stringify(s);
  for (const mode of Object.keys(E.incomingModes)) {
    const result = E.signIncoming(s, mode);
    assert.ok(!result.ok);
    assert.equal(result.message, loan.wages.block);
    assert.equal(JSON.stringify(s), before);
  }
  // 恰好达帽时仅支付租借费。条款一次结清、队员仍在，原转会竞价关闭。
  s.wageCap = 204.3;
  assert.equal(E.loanTerms(s).wages.block, "");
  assert.doesNotMatch(
    E.renderNegotiationModal(s),
    /data-mode="simple" disabled/,
  );
  assert.ok(E.signIncoming(s, "required").ok);
  assert.equal(E.wageRoom(s), 0);
  assert.equal(veteran.wage_k, loan.wage);
  assert.ok(s.squad.includes(veteran));
  assert.equal(veteran.matchPay, undefined);
  assert.ok(!s.world.queue.some((q) => q.target === 87));
  assert.ok(E.activeAuction(s, key).closed);
  assert.equal(E.competingBids(s, target).length, 0);
  assert.equal(s.cash, 500 - loan.fee);
  assert.equal(owner.cash, ownerCash + loan.fee);
  assert.equal(s.seasonStats.bought, loan.fee);
  assert.equal(s.ledger.length, 1);
  const paid = books(s);
  assert.ok(!E.signIncoming(s, "required").ok);
  assert.equal(books(s), paid);
  // 重载后同薪买断，只生成一次次季应付，不重复匹配或再次收取当期租借费。
  const loaded = JSON.parse(JSON.stringify(s));
  E.ensureStateV11(loaded);
  loaded.round = 12;
  E.closeIncoming(loaded, 1);
  E.closeIncoming(loaded, 1);
  assert.equal(E.wageRoom(loaded), 0);
  assert.equal(loaded.cash, s.cash);
  assert.equal(loaded.payables.length, 1);
  assert.equal(loaded.payables[0].amount, loan.price);
  target.renown = origMkt01Renown;
}

// 体检发现旧伤后改租，重新核对原定互换队员的匹配条款。失败不能扣掉半小时。
{
  const s = fresh(huesca);
  s.career.reputation = 90;
  s.career.titles = 2;
  s.round = 4;
  s.staff.medical.level = 3;
  E.beginRound(s);
  const retained = s.squad[0];
  retained.matchPay = true;
  const t07 = E.getTargetDef(s, "mkt_07");
  const origMkt07Renown = t07.renown;
  t07.renown = 5500;
  assert.ok(E.startNegotiation(s, "mkt_07").ok);
  const neg = s.negotiation;
  assert.ok(E.setNegotiationField(s, "swapPlayerId", retained.player_id).ok);
  assert.ok(E.setNegotiationField(s, "fixedFee", neg.lockedAskFee).ok);
  assert.ok(E.submitClubOffer(s).ok);
  const wage = E.demandedWage(s, neg);
  assert.ok(E.setNegotiationField(s, "wage", wage).ok);
  // 空间足够原报价和租将本人的周薪，但不足以一起兑现匹配。
  s.wageCap = E.totalWage(s) + Math.max(neg.wage, E.loanTerms(s).wage) + 1;
  assert.ok(E.submitContractOffer(s).ok);
  assert.equal(neg.field, "medical");
  const before = JSON.stringify(s);
  assert.match(E.signIncoming(s, "option").message, /西乙工资限制.*最高薪匹配/);
  assert.equal(JSON.stringify(s), before);
  t07.renown = origMkt07Renown;
}

// 截止日盲盒改租不走永久购买竞价，仍须预留两份匹配差额。差 €0.1K 不应消耗时间。
{
  const s = fresh(huesca);
  s.career.reputation = 90;
  s.career.titles = 2;
  s.round = 4;
  E.beginRound(s);
  const line = s.deadlineBoard.lines.find((l) => l.id === "blindbox");
  assert.ok(E.deadlineAction(s, line.id, "loan").ok);
  const [one, two] = s.squad;
  one.matchPay = two.matchPay = true;
  const wage = line.target.wage_k;
  const total = E.totalWage(s) + wage * 3 - one.wage_k - two.wage_k;
  const cap = Math.round(total * 10) / 10;
  s.wageCap = cap - 0.1;
  const before = books(s);
  const hours = s.deadlineBoard.hoursLeft;
  const result = E.resolveDeadlineLine(s, line.id, true);
  assert.ok(!result.ok);
  assert.match(result.message, /西乙工资限制.*0\.1K.*最高薪匹配/);
  assert.equal(books(s), before);
  assert.equal(s.deadlineBoard.hoursLeft, hours);
  assert.equal(line.status, "open");
  s.wageCap = cap;
  assert.ok(E.resolveDeadlineLine(s, line.id, true).ok);
  assert.equal(E.wageRoom(s), 0);
  for (const p of [one, two]) {
    assert.equal(p.wage_k, wage);
    assert.equal(p.matchPay, undefined);
  }
  const paid = books(s);
  assert.ok(!E.resolveDeadlineLine(s, line.id, true).ok);
  assert.equal(books(s), paid);
}
console.log("挂牌竞价、施压重谈、改租和续约的最高薪条款及工资帽回放通过");
