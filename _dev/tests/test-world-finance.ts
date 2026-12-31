// 离线包直接回放跨季账务，观察真实世界中的现金、FFP 与接任时的待收待付。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const context = vm.createContext({ console });
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = {auditDomesticRivals,worldClub,openWorldYear,settleFormerEmployers,settleWorldOffseason,snapshot,decodeBundle,",
  ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);
const load = (s) => E.decodeBundle(E.snapshot(s));
const fresh = () => E.newGame("eng_man_red");
const bayern = "club_914";
const round = (x: number) => Math.round(x * 10) / 10;
const definition = (id: string) =>
  E.CLUBS_DB.clubs.find((c) => c.club_id === id);

// 用同一球队玩家界面的工资算法作对照，不复写现金回流或工资节余计算。
function expected(s, id: string) {
  const c = definition(id);
  const club = E.worldClub(s, id);
  const reference = E.newGame(id);
  reference.cash = club.cash;
  reference.wageCap = club.wageCap;
  reference.squad = E.worldRoster(s, id);
  const pay = E.annualWageSettlement(reference, {
    budgetNext: c.finance.transfer_budget_m,
  });
  const ffp = round(
    c.finance.ffp_margin_m * 0.85 +
      Math.max(0, club.ffpMargin) * 0.3 -
      pay.shortfall,
  );
  return { pay, ffp };
}

function assume(s, id: string) {
  const data = load(s);
  data.career.sim.unemployed = false;
  return E.newGame(id, data.career, data.history);
}

// 普通队与季中离任队均使用同一份原始阵容。旧队未拿到终审拨款，也照常获得基础预算。
for (const former of [false, true]) {
  let s = former ? E.newGame(bayern) : fresh();
  if (former) {
    s.round = 6;
    assert.ok(E.leaveOffice(s).ok);
    assert.equal(s.career.director.clubs[bayern].budgetNext, undefined);
  }
  const club = E.worldClub(s, bayern);
  club.cash = 1;
  club.wageCap = 1;
  const { pay, ffp } = expected(s, bayern);
  assert.equal(pay.shortfall, 105.5);
  E.settleFormerEmployers(s);
  assert.equal(club.cash, pay.cashAfter);
  assert.equal(club.ffpMargin, ffp);
  assert.equal(club.payroll.shortfall, 105.5);
  assert.equal(club.operations.deficit, 1);
  // 换季中间点读档后，工资、拨款和缺口都不能二次结算。
  s = load(s);
  E.openWorldYear(s);
  const after = E.worldClub(s, bayern);
  assert.equal(after.cash, 0);
  assert.equal(after.ffpMargin, ffp);
  assert.equal(after.operations.deficit, 1);
  const next = assume(s, bayern);
  assert.equal(next.cash, after.cash);
  assert.equal(next.ffpMargin, after.ffpMargin);
  assert.equal(
    next.ledger.filter((r) => r.label === "年度工资净额结算").length,
    1,
  );
  // 连续两年转负才满足收购候选条件。注资仅改变现金。
  const nextPay = expected(s, bayern);
  E.openWorldYear(s);
  const bid = after.operations.bids.at(-1);
  assert.equal(bid.year, 2);
  assert.equal(after.ffpMargin, nextPay.ffp);
  assert.equal(after.cash, bid.decision.includes("批准") ? bid.cash : 0);
}

// 后台队已在 T01 收季票款。以相同现金核对工资结算，绝不改底库或重复发放。
{
  const s = fresh();
  const id = "esp_mad_white";
  const base = definition(id);
  const original = JSON.stringify(base);
  const manager = E.worldClub(s, s.clubId);
  const cash = manager.cash;
  const ref = E.newGame(id);
  assert(s.career.sim.clubs[id].operations.ticketPolicy.seasonLocked);
  ref.cash = s.career.sim.clubs[id].cash;
  const pay = E.annualWageSettlement(ref, {
    budgetNext: base.finance.transfer_budget_m,
  });
  E.openWorldYear(s);
  const club = E.worldClub(s, id);
  assert.equal(club.cash, pay.cashAfter);
  assert.equal(club.payroll.wageNetDelta, pay.wageNetDelta);
  assert.equal(club.squad, undefined);
  assert.equal(JSON.stringify(base), original);
  assert.equal(manager.cash, cash);
  assert.equal(manager.payroll, undefined);
}

// 旧档可能直到 T12 才为普通球队建立账本。终审后提拔的新人不能倒算一整年工资。
{
  const s = fresh();
  const id = "esp_mad_white";
  const sim = s.career.sim;
  // 模拟启动时没有建立后台账本的旧档。
  delete sim.clubs[id];
  assert.equal(sim.clubs[id], undefined);
  const reference = E.newGame(id);
  const expected = E.annualWageSettlement(reference, {
    budgetNext: definition(id).finance.transfer_budget_m,
  });
  s.round = 12;
  s.trust = 100;
  s.table.player.pts = 200;
  E.runAudit(s);
  assert(E.worldRoster(s, id).length > reference.squad.length);
  assert(E.nextSeason(s).ok);
  assert.equal(sim.clubs[id].payroll.wageNetDelta, expected.wageNetDelta);
}

// 真实 T12 的严重超帽按八折拨款。本季终审结束后的引援不会重写刚冻结的年薪。
{
  const s = fresh();
  const club = E.worldClub(s, bayern);
  club.cash = 1;
  club.wageCap = 1;
  const reference = E.newGame(bayern);
  reference.wageCap = club.wageCap;
  reference.cash = club.cash;
  const budgetNext = round(definition(bayern).finance.transfer_budget_m * 0.8);
  const expected = E.annualWageSettlement(reference, { budgetNext });
  s.round = 12;
  E.auditDomesticRivals(s, s.career.sim.domestic.groups.德甲);
  const first = definition(bayern).core_squad[0];
  s.career.sim.owners[E.worldPersonKey(first)] = "external";
  E.openWorldYear(s);
  assert.equal(club.payroll.budgetNext, budgetNext);
  assert.equal(club.payroll.shortfall, expected.shortfall);
  assert.equal(club.payrollBasis, undefined);
}

// 已审计后离职的预算使用正式批复。个人与后台账款合并计算，不再另发一次基础拨款。
{
  const s = fresh();
  s.round = 12;
  s.trust = 100;
  s.table.player.pts = 220;
  E.runAudit(s);
  const budget = s.audit.budgetNext;
  const { cashAfter } = E.annualWageSettlement(s, s.audit);
  s.payables.push({ label: "原队待付", amount: 7, dueSeason: 2, ffpAmount: 0 });
  assert.ok(E.leaveOffice(s).ok);
  const club = E.worldClub(s, s.clubId);
  club.dues = [{ year: 2, amount: 4 }];
  E.openWorldYear(s);
  assert.equal(club.payroll.budgetNext, budget);
  assert.equal(club.cash, round(cashAfter - 7 + 4));
  const team = assume(s, s.clubId);
  assert.equal(team.cash, club.cash);
  assert.equal(team.ledger.filter((r) => r.label === "原队待付").length, 1);
}

// 统一由到期账先收后付。已计 FFP 的合同不重扣，现金不足的部分只转入下季 FFP 一次。
{
  const s = fresh();
  const id = "club_920";
  const club = E.worldClub(s, id);
  club.dues = [
    { year: 2, amount: -80 },
    { year: 2, amount: 5 },
    { year: 3, amount: -3 },
    { year: 3, amount: 6 },
  ];
  const { pay, ffp } = expected(s, id);
  assert.ok(pay.cashAfter < 75);
  E.openWorldYear(s);
  assert.equal(club.cash, 0);
  assert.equal(club.ffpMargin, round(ffp + pay.cashAfter - 75));
  assert.equal(club.payroll.shortfall, 0, "分期不足不冒充工资缺口");
  E.settleWorldOffseason(s);
  assert.equal(club.dues.length, 2);
  const next = assume(s, id);
  assert.equal(next.cash, club.cash);
  assert.equal(next.ffpMargin, club.ffpMargin);
  assert.deepEqual(
    Array.from(
      next.payables,
      (p: { dueSeason: number; amount: number; ffpAmount: number }) => [
        p.dueSeason,
        p.amount,
        p.ffpAmount,
      ],
    ),
    [[3, 3, 0]],
  );
  assert.deepEqual(
    Array.from(
      next.receivables,
      (r: { dueSeason: number; amount: number; ffpCounted: boolean }) => [
        r.dueSeason,
        r.amount,
        r.ffpCounted,
      ],
    ),
    [[3, 6, true]],
  );
  assert.equal(next.ledger.filter((r) => r.amount === -80).length, 1);
}

console.log("普通球队和旧主统一结薪、缺口收购、分期与接任账务通过");
