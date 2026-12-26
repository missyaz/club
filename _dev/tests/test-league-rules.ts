// 从交付的网页加载引擎，验证两端共用的规则、进度、账本与跨赛季状态。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const sandbox = vm.createContext({ console });
vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], sandbox);
const E = sandbox.FD_ENGINE;
E.setRng(() => 0.35);

function openLeague(league: string) {
  const club = E.CLUBS_DB.clubs.find((c) => c.league === league);
  return E.newGame(club.club_id);
}

function audit(s, bonus: number) {
  s.round = 12;
  s.trust = 90;
  s.table.player.pts = 120;
  E.runAudit(s);
  assert.equal(s.audit.leagueReward.bonus, bonus, s.league);
  const label = s.league + E.leagueRule(s.league).title;
  const lines = s.ledger.filter((row) => row.label === label);
  assert.equal(lines.length, bonus ? 1 : 0);
  if (bonus) assert.equal(lines[0].amount, bonus);
  const cash = s.cash;
  E.runAudit(s);
  assert.equal(s.cash, cash);
  assert.equal(E.leagueProgress(s), s.audit.leagueReward.message);
}

// 设置已谈妥的现金报价，仍通过实际的出售、二转分成及赛季统计入口。
function sell(s, p, amount: number) {
  s.round = 3;
  assert.ok(E.startListing(s, p.player_id).ok);
  const cash = s.listing.offers.find((o) => o.kind === "cash");
  cash.total = amount;
  cash.immediate = amount;
  assert.ok(E.acceptListing(s, "cash").ok);
}

// 英超高工资与转播分成。英冠冲超奖金仅在升入英超的当季发放。
{
  const s = openLeague("英超");
  const other = openLeague("英冠");
  const deal = {
    mode: "buy",
    targetId: "mkt_01",
    role: E.getTargetDef(s, "mkt_01").desired_role,
    years: 3,
  };
  assert.ok(E.demandedWage(s, deal) > E.demandedWage(other, deal));
  audit(s, 8);
  audit(other, 15);
  assert.ok(E.nextSeason(other).ok);
  assert.equal(other.league, "英超");
  assert.match(E.leagueProgress(other), /预计 €4M/);
}

// 西甲超帽不能加薪、引援或提前签约，等于工资帽允许成交。
{
  const s = openLeague("西甲");
  const p = s.squad[0];
  const old = p.wage_k;
  s.wageCap = E.totalWage(s);
  assert.ok(E.startRenewal(s, p.player_id).ok);
  const offer = E.demandedWage(s, s.negotiation) + 5;
  s.negotiation.wage = offer;
  assert.match(E.submitContractOffer(s).message, /西甲工资限制/);
  assert.equal(p.wage_k, old);
  s.wageCap = Math.round((s.wageCap + offer - old) * 10) / 10;
  assert.ok(E.submitContractOffer(s).ok);
  assert.equal(E.wageRoom(s), 0);
  s.round = 4;
  s.cash = 500;
  s.staff.medical.level = 1;
  E.generateDeadlineBoard(s);
  assert.ok(E.startNegotiation(s, "mkt_01").ok);
  s.negotiation.fixedFee = s.negotiation.lockedAskFee;
  assert.ok(E.submitClubOffer(s).ok);
  s.negotiation.wage = E.demandedWage(s, s.negotiation);
  const before = s.deadlineBoard.hoursLeft;
  assert.match(E.submitContractOffer(s).message, /西甲工资限制/);
  assert.equal(s.deadlineBoard.hoursLeft, before);
  assert.equal(s.cash, 500);
  E.cancelNegotiation(s);
  s.round = 8;
  const free = E.generateBosmanTargets(s)[0];
  const ap = s.ap;
  assert.match(E.signBosmanTarget(s, free.id).message, /西甲工资限制/);
  assert.equal(s.ap, ap);
  assert.equal(s.cash, 500);
  audit(s, 3);
}

// 核对所有中超球队。旧球员没有国籍时仍能用来源编号排出完整首发。
for (const club of E.CLUBS_DB.clubs.filter((c) => c.league === "中超")) {
  const s = E.newGame(club.club_id);
  for (const p of s.squad) delete p.nation;
  const xi = E.selectBestXI(s).xi;
  assert.equal(xi.length, 11);
  assert.ok(xi.filter((p) => !E.isCslDomestic(p)).length <= 5);
}
{
  const s = openLeague("中超");
  for (const p of s.squad) {
    p.age = 22;
    if (!E.isCslDomestic(p)) p.ability = 99;
  }
  const xi = E.selectBestXI(s).xi;
  assert.equal(xi.filter((p) => !E.isCslDomestic(p)).length, 5);
  E.recordFixture(s, "cup-0", 1);
  assert.equal(s.seasonStats.leagueStarts, undefined);
  E.recordFixture(s, 1, 1);
  assert.equal(s.seasonStats.leagueStarts, 6);
  E.recordFixture(s, 2, 1);
  audit(s, 2);
  assert.ok(E.nextSeason(s).ok);
  assert.match(E.leagueProgress(s), /首发 0\/10 人次/);
}

// 逐场统计与实际成交相互独立，出售后此前出场仍然有效。
{
  const s = openLeague("法甲");
  for (const p of s.squad) p.age = 22;
  E.recordFixture(s, 1, 0);
  E.recordFixture(s, 2, 0);
  sell(s, s.squad[0], 5);
  audit(s, 4);
}
{
  const s = openLeague("德甲");
  assert.ok(E.promoteProspect(s).ok);
  s.fanMood = "fervent";
  audit(s, 4);
}
{
  const s = openLeague("意甲");
  for (const p of s.squad) p.tactic_tags = [s.coach.tactic];
  const p = E.selectBestXI(s).xi[0];
  p.incoming = { mode: "simple", season: s.season };
  for (let i = 1; i <= 10; i++) E.recordFixture(s, i, 0);
  audit(s, 4);
  assert.ok(!s.squad.includes(p));
}
{
  const s = openLeague("葡超");
  const p = s.squad[0];
  Object.assign(p, { cost: 8, sellOnPercent: 20, origin: "transfer" });
  sell(s, p, 15);
  assert.equal(s.seasonStats.leagueProfit, 4);
  audit(s, 4);
}
{
  const s = openLeague("荷甲");
  for (const p of s.squad) p.age = 20;
  E.recordFixture(s, 1, 0);
  const player = s.youthProspect;
  assert.ok(E.promoteProspect(s).ok);
  sell(s, player, 3);
  audit(s, 4);
}
// 新增两级沿用本国签约/报名约束，中甲收紧至 3 名首发外援。
{
  const s = openLeague("西乙");
  const p = s.squad[0];
  s.wageCap = E.totalWage(s);
  assert.ok(E.startRenewal(s, p.player_id).ok);
  s.negotiation.wage = E.demandedWage(s, s.negotiation) + 5;
  assert.match(E.submitContractOffer(s).message, /西乙工资限制/);
  const china = openLeague("中甲");
  const xi = E.selectBestXI(china).xi;
  assert.ok(xi.filter((p) => !E.isCslDomestic(p)).length <= 3);
  assert.match(E.leagueRule("中甲").summary, /最多 3 名外援/);
}
console.log("联赛首发、薪资限制、人才输出与分红结算通过");
