// 在最终离线包的闭包中运行，与网页和微信共用同一套经营逻辑。
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const source = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(
    "const Engine = {",
    "const Engine = { beginOperations, clubOperations, startFacility, facilityLevel, trainingBonus, develop, medicalLevel, getScoutBonus, selectTicket, ticketForecast, recordGate, investMarket, marketForecast, settleOperations, submitClubPlan, signClubPlan, reviewOperations, finishOperations, decideTakeover, operationsDesk, recordDomesticFixture, worldPersonKey,",
  );
const context: any = { console };
vm.runInNewContext(source, context);
const E = context.FD_ENGINE;
E.setRng(E.NEWGEN.stream("club-tests"));
const fresh = () => E.newGame("eng_man_red");
function turn(s, year: number, round: number) {
  s.career.sim.year = s.season = year;
  s.career.sim.turn = s.round = round;
}

// 现金边界、重复确认及跨季待业后的绝对投用日期。
{
  const s = fresh();
  turn(s, 1, 11);
  s.cash = 9;
  const margin = s.ffpMargin;
  assert.match(E.startFacility(s, "stadium").message, /还差 €1M/);
  assert.equal(s.cash, 9);
  s.cash = 10;
  assert(E.startFacility(s, "stadium").ok);
  assert(!E.startFacility(s, "stadium").ok);
  const works = s.world.facts.filter(f => f.kind === "建设" && f.text.includes("球场开工"));
  assert.equal(works.length, 1);
  assert.equal(works[0].turn, 11);
  assert(works[0].text.includes("€10M"));
  assert.equal(s.cash, 0);
  assert.equal(s.ffpMargin, margin);
  assert.equal(s.ledger.filter((x) => x.label === "施工·球场").length, 1);
  s.cash = 500;
  for (const key of ["training", "medical", "scout"])
    assert(E.startFacility(s, key).ok);
  turn(s, 1, 12);
  s.career.sim.unemployed = true;
  E.beginOperations(s);
  assert.equal(E.trainingBonus(s), 0);
  assert.equal(E.getScoutBonus(s), 0);
  assert.equal(E.medicalLevel(s), 0);
  const next = JSON.parse(JSON.stringify(s));
  turn(next, 2, 1);
  E.beginOperations(next);
  next.career.sim.unemployed = false;
  E.beginOperations(next);
  assert.equal(E.trainingBonus(next), 0.05);
  assert.equal(E.getScoutBonus(next), 1);
  assert.equal(E.medicalLevel(next), 1);
  assert.equal(next.world.level, s.world.level);
  assert.equal(E.facilityLevel(next, "stadium", "eng_south_gulls"), 0);
  assert.equal(
    E.ticketForecast(next, next.clubId, "eng_south_gulls", 1).capacity,
    25000,
  );
  assert.equal(next.cash, s.cash);
  // 年度维护费随账本入档，重复执行同一季的结算不得再扣或重复记忆。
  const paid = JSON.parse(JSON.stringify(next));
  E.settleOperations(paid);
  E.settleOperations(paid);
  assert.equal(paid.world.facts.filter(f => f.kind === "财政" && f.text.includes("设施年度维护费")).length, 1);
  // 对照相同球员、教练和种子，检查小数成长也按投用后倍率计入。
  const control = JSON.parse(JSON.stringify(next));
  delete E.clubOperations(control).completions.training;
  function growth(game) {
    const p = game.squad[0];
    p.age = 19;
    p.ability = 55;
    p.potential = 90;
    p.profile.units = 4;
    p.profile.fraction = 0;
    E.develop(game, p, false);
    return p.ability - 55 + p.profile.fraction;
  }
  const base = growth(control);
  assert(base > 0);
  assert(Math.abs(growth(next) - base * 1.05) < 1e-6);
  for (const round of [3, 5]) {
    assert(E.startFacility(next, "stadium").ok);
    turn(next, 2, round);
    E.beginOperations(next);
  }
  assert(!E.startFacility(next, "stadium").ok);
}
{
  const s = fresh();
  const away = "eng_south_gulls";
  s.director.fans = 1;
  const attendance = [0, 1, 2].map(
    (n) => E.ticketForecast(s, s.clubId, away, n).attendance,
  );
  assert(attendance[0] > attendance[1] && attendance[1] > attendance[2]);
  E.selectTicket(s, 2);
  E.selectTicket(s, 1);
  assert.equal(s.director.fans, 1);
  s.director.fans = 100;
  const cash = s.cash;
  const margin = s.ffpMargin;
  E.recordGate(s, s.league, 1, s.clubId, away);
  E.recordGate(s, s.league, 2, away, s.clubId);
  const loaded = JSON.parse(JSON.stringify(s));
  E.selectTicket(loaded, 2);
  E.recordGate(loaded, s.league, 1, s.clubId, away);
  const bill = E.clubOperations(loaded).ticketLedger[0];
  assert.equal(E.clubOperations(loaded).ticketLedger.length, 1);
  assert.equal(loaded.cash, cash + bill.cashReceived);
  assert.equal(loaded.ffpMargin, margin + bill.recognizedIncome);
  assert.equal(loaded.director.fans, 100);
  E.recordGate(loaded, s.league, 3, s.clubId, away);
  assert.equal(loaded.director.fans, 99);
  E.selectTicket(loaded, 0);
  E.recordGate(loaded, s.league, 4, s.clubId, away);
  assert.equal(loaded.director.fans, 100);
}
// 季票先收现金，每个联赛主场只摊一次。中立决赛只出票据，不产生主场收入。
{
  const s = fresh();
  const op = E.clubOperations(s);
  // 满级看台和最高票价必须能原样持久化。
  op.completions = { stadium: [1, 1, 1] };
  const cash = s.cash;
  const margin = s.ffpMargin;
  // 高季票配额使漏扣的成本超过账本的取整阈值。
  const draft = { ...op.ticketPolicy, regularPrice: 80, seasonQuotaPct: 0.7 };
  assert.ok(E.floatTicketPrices(s, draft).ok);
  assert.ok(!E.floatTicketPrices(s, draft).ok);
  assert.ok(E.applyTicketPrices(s, draft).ok);
  turn(s, 1, 2);
  E.beginOperations(s);
  E.beginOperations(s);
  const advance = op.ticketPolicy.seasonTotalCash;
  const sales = s.world.facts.filter(f => f.kind === "经营" && f.text.includes("季票发售"));
  assert.equal(sales.length, 1);
  assert(sales[0].text.includes("预收递延 €" + advance + "M"));
  assert(s.world.facts.some(f => f.kind === "经营" && f.text.includes("票价放风")));
  assert(s.world.facts.some(f => f.kind === "经营" && f.text.includes("确认票价")));
  assert.equal(s.cash, cash + advance);
  assert.equal(s.ffpMargin, margin);
  assert.equal(E.financialStatementSummary(s).revenue.matchday, 0);
  assert.ok(!E.applyTicketPrices(s, { ...draft, seasonPricePerGame: 30 }).ok);
  const count = op.seasonHomeRemaining;
  assert.equal(count, 19);
  const money = (value: number) => Math.round(value * 10) / 10;
  for (let rd = 1; rd <= count; rd++) {
    const before = s.cash;
    const b = E.recordGate(s, s.league, rd, s.clubId, "eng_south_gulls");
    assert.equal(b.capacity, 35000);
    assert.equal(b.sellable, 32200);
    assert.equal(b.price, 80);
    // 预售季票不再收款，但本场运营成本必须从现金中全额扣除。
    const grossOpen = b.memberRevenue + b.regularRevenue + b.resaleRevenue;
    assert.equal(b.directCost, money((grossOpen + b.seasonRecognized) * 0.12));
    assert.equal(b.cashReceived, money(grossOpen - b.directCost));
    assert.equal(money(b.cashReceived + b.seasonRecognized), b.recognizedIncome);
    assert.equal(s.cash, money(before + b.cashReceived));
    assert.equal(op.seasonHomeRemaining, count - rd);
  }
  assert.equal(op.deferredSeasonTicket, 0);
  assert.equal(money(s.cash - cash), money(s.ffpMargin - margin));
  assert.equal(money(s.cash - cash), E.financialStatementSummary(s).revenue.matchday);
  const saved = E.clubOperations(JSON.parse(JSON.stringify(s))).ticketLedger[0];
  assert.equal(saved.price, 80);
  assert.equal(saved.capacity, 35000);
  assert.equal(E.financialStatementSummary(s).revenue.matchdayBreakdown.seasonRecognized, advance);
  for (const venue of ["home", "away", "neutral"]) {
    const b = E.settleMatchdayGate(s, {
      compType: "domestic_cup", compName: "足总杯", round: op.ticketLedger.length,
      opponentId: "eng_south_gulls", venue,
    });
    assert.equal(b.ownerShare, venue === "neutral" ? 0 : 0.45);
    assert.equal(b.recognizedIncome, Math.round(b.netGate * b.ownerShare * 10) / 10);
    assert.equal(b.cashReceived, b.recognizedIncome);
    if (venue === "neutral") assert.equal(b.cashReceived, 0);
  }
}

// 东亚巡回的既有收入和球衣款独立于市场推广。
{
  const s = fresh();
  const p = s.squad[0];
  Object.assign(p, { nation: 61, ability: 80, renown: 5500 });
  s.director.tour = { index: 3, star: p.name, done: true };
  const empty = { lineup: [], players: [], scorers: [] };
  const side = { lineup: [E.worldPersonKey(p)], players: [p], scorers: [] };
  const prior = E.marketForecast(s, 0).revenue;
  E.recordDomesticFixture(
    s,
    s.league,
    2,
    "eng_south_gulls",
    s.clubId,
    1,
    0,
    empty,
    side,
  );
  assert.equal(E.marketForecast(s, 0).revenue, prior + 1.5);
  assert(!E.marketForecast(s, 1).detail.includes(p.name));
  const cash = s.cash;
  const margin = s.ffpMargin;
  assert(E.investMarket(s, 0).ok);
  assert(s.world.facts.some(f => f.kind === "经营" && f.text.includes("市场推广")));
  assert(!E.investMarket(s, 0).ok);
  assert(E.investMarket(s, 1).ok);
  turn(s, 1, 12);
  E.settleOperations(s);
  const loaded = JSON.parse(JSON.stringify(s));
  E.settleOperations(loaded);
  const markets = E.clubOperations(loaded).campaigns;
  const income = markets[0].revenue + markets[1].revenue;
  assert.equal(loaded.cash, cash - 6 + income);
  assert.equal(loaded.ffpMargin, margin - 6 + income);
  assert.equal(markets[0].influence, 10);
  assert.equal(markets[1].influence, 5);
  turn(loaded, 2, 1);
  E.beginOperations(loaded);
  assert.equal(markets[0].fee, 0);
  assert.equal(markets[0].revenue, undefined);
  assert.equal(markets[0].influence, 10);
}
{
  const s = fresh();
  assert(!E.submitClubPlan(s, ["保级", "保级", "财政合规"]).ok);
  assert(!E.signClubPlan(s).ok);
  assert(E.submitClubPlan(s, ["保级", "青训两人", "前十"]).ok);
  assert.equal(E.clubOperations(s).draft.status, "还价");
  assert(E.signClubPlan(s).ok);
  assert(!E.signClubPlan(s).ok);
  assert.match(s.board.goal_label, /前17/);
  const title = s.news.find((n) => n.title.startsWith("S1 赛季定调")).title;
  assert(title.includes(s.board.goal_label));
  turn(s, 1, 12);
  s.audit = {
    finalRank: 16,
    met: true,
    notes: [],
    budgetNext: 40,
    boardComment: "€40M",
  };
  E.reviewOperations(s);
  E.reviewOperations(s);
  assert.equal(s.audit.budgetNext, 43);
  assert.equal(s.audit.notes.length, 1);
  assert.equal(s.audit.boardComment, "€43M");
  const plan = E.clubOperations(s).plans[0];
  const first = plan.reviews[0];
  plan.goals[2] = "升级";
  turn(s, 2, 1);
  s.audit = null;
  E.beginOperations(s);
  assert.equal(plan.goals[2], "保级");
  assert.equal(plan.reviews[0], first);
  const other = fresh();
  assert(
    E.submitClubPlan(other, ["保级", "青训两人", "前十", "财政合规", "争冠"])
      .ok,
  );
  assert.equal(E.clubOperations(other).draft.status, "接受");
  assert(E.signClubPlan(other).ok);
}
{
  const s = fresh();
  s.payables.push({ amount: 30, dueSeason: 4 });
  const original = s.ownerArchetype;
  const cash = s.cash;
  const ffp = s.ffpMargin;
  for (const [year, amount] of [
    [1, 10],
    [2, 0],
    [3, 1],
  ]) {
    turn(s, year, 12);
    E.finishOperations(s, amount);
    E.finishOperations(s, amount);
    assert.equal(E.clubOperations(s).bids, undefined);
  }
  turn(s, 4, 12);
  E.finishOperations(s, 1);
  const alternative = JSON.parse(JSON.stringify(s));
  assert(E.decideTakeover(alternative, false).ok);
  assert.equal(alternative.ownerArchetype, original);
  assert.equal(alternative.cash, cash);
  assert(E.decideTakeover(s, true).ok);
  const bid = E.clubOperations(s).bids[0];
  assert.notEqual(s.ownerArchetype, original);
  assert.equal(s.cash, cash + bid.cash);
  assert.equal(s.ffpMargin, ffp);
  assert.equal(s.payables.at(-1).amount, 30);
  const loaded = JSON.parse(JSON.stringify(s));
  assert(!E.decideTakeover(loaded, true).ok);
  assert.equal(
    loaded.ledger.filter((r) => r.label.includes("收购注资")).length,
    1,
  );
  for (const page of [
    "ops",
    "ops:ticket",
    "ops:market",
    "ops:build",
    "ops:plan",
    "ops:bid",
  ]) {
    const labels = [];
    E.operationsDesk(loaded, page, (label) => labels.push(label));
    assert(
      labels.length && labels.every((line) => !line.includes("undefined")),
    );
  }
}
// 同一回合可同时记录财务动作与球迷跨档，竣工只能在投用时记一次。
{
  const s = fresh();
  turn(s, 1, 1);
  s.cash = 200;
  s.director.fans = 60;
  s.staff.pr.level = 1;
  assert(E.chooseSponsor(s, "safe").ok);
  assert(E.upgradeStaff(s, "pr").ok);
  assert(E.startFacility(s, "stadium").ok);
  turn(s, 1, 3);
  E.beginOperations(s);
  E.beginOperations(s);
  const rows = s.world.facts;
  assert(rows.some(f => f.kind === "财政" && f.text.includes("签署胸前赞助")));
  assert(rows.some(f => f.kind === "球迷" && f.text.includes("签约赞助商") &&
    f.text.includes("观望挑剔 → 高涨支持")));
  assert(rows.some(f => f.kind === "管理" && f.text.includes("制服组升级")));
  const done = rows.filter(f => f.kind === "建设" && f.text.includes("球场竣工"));
  assert.equal(done.length, 1);
  assert(done[0].milestone && done[0].turn === 3 && done[0].text.includes("25000 座"));
}
console.log("经营测试通过 · 工程、票房、地区推广、长期计划及收购");
