// 验证 v3 3 轮制董事会闭门听证会：主动弹劾主帅（成功免职 vs 失败信任大跌反噬）、每季限 1 次、年度终审与季末清零。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const env = vm.createContext({ console });
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(script, env);
const E = env.FD_ENGINE;

function fresh() {
  E.setRng(() => 0.35);
  return E.newGame("eng_man_red");
}

// 1. 主动申请召开紧急董事会弹劾主帅：带双把柄亮牌成功 → 零违约金免职 + 信任 +8
{
  const s = fresh();
  s.round = 6;
  s.ap = 2;
  s.trust = 62;
  s.rank = 9;
  s.cash = 50;
  s.coach.release_clause_m = 18;
  const coachName = s.coach.name;

  E.grantLeverage(s, "dirt_kickback", { silent: true });
  E.grantLeverage(s, "dirt_mole_tape", { silent: true });

  const start = E.startImpeachHearing(s);
  assert.ok(start.ok);
  assert.equal(s.ap, 1);
  assert.ok(E.activeHearing(s));

  // 每轮优先选亮牌反杀，否则选最高加分项
  let finalRes;
  for (let i = 0; i < 3; i++) {
    const opts = E.hearingOptionsForCurrentRound(s);
    const pick =
      opts.find((o) => o.cardId) ||
      opts.slice().sort((a, b) => b.delta - a.delta)[0];
    finalRes = E.submitHearingChoice(s, pick.id);
    assert.ok(finalRes.ok);
  }
  assert.equal(finalRes.finished, true);
  assert.equal(finalRes.outcome.tier, "impeach_win");
  assert.equal(s.coach, null, `主帅 ${coachName} 应被当场免职`);
  assert.equal(s.cash, 50, "弹劾成功必须零违约金");
  assert.ok(s.trust >= 70, "弹劾成功信任应 +8");
  assert.equal(E.activeHearing(s), null);

  // 每季限主动申请 1 次守卫（就算再聘新帅，本季也不能第二次发起）
  E.hireInterim(s);
  const again = E.canStartImpeachHearing(s);
  assert.equal(again.ok, false);
  const apBefore = s.ap;
  assert.equal(E.startImpeachHearing(s).ok, false);
  assert.equal(s.ap, apBefore);
}

// 2. 主动弹劾主帅失败：未干掉主帅 → 大幅降低董事会信任 (−20)、话语权 +20、关系 −35
{
  const s = fresh();
  s.round = 6;
  s.ap = 2;
  s.trust = 45;
  s.rank = 4; // 成绩达标却无把柄硬弹劾
  s.coach.power = 65;
  s.coach.relation = 60;
  s.lockerRoom = 55;
  // 加一张未偿血债拖低初始天平
  E.grantLeverage(s, "debt_owed", { silent: true });

  const start = E.startImpeachHearing(s);
  assert.ok(start.ok);
  const trustBefore = s.trust;
  const powerBefore = s.coach.power;
  const relBefore = s.coach.relation;

  let finalRes;
  for (let i = 0; i < 3; i++) {
    const opts = E.hearingOptionsForCurrentRound(s);
    // 选加分最低的常规选项模拟底气不足
    const pick = opts
      .filter((o) => !o.cardId)
      .sort((a, b) => a.delta - b.delta)[0];
    finalRes = E.submitHearingChoice(s, pick.id);
    assert.ok(finalRes.ok);
  }
  assert.equal(finalRes.finished, true);
  assert.equal(finalRes.outcome.tier, "impeach_fail");
  assert.ok(s.coach !== null, "弹劾失败主帅必须留任");
  assert.equal(s.trust, trustBefore - 20, "弹劾失败董事会信任必须 −20");
  assert.equal(s.coach.power, Math.min(100, powerBefore + 20), "主帅话语权必须 +20");
  assert.equal(s.coach.relation, Math.max(0, relBefore - 35), "主帅关系必须 −35");
}

// 3. T12 年度听证会：完胜 ≥80 获免费免职主帅权限并自动清零本季筹码
{
  const s = fresh();
  s.table.player.pts = 95;
  s.trust = 75;
  s.round = 12;
  E.grantLeverage(s, "dirt_kickback", { silent: true });
  E.grantLeverage(s, "favor_owner_owe", { silent: true });
  E.runAudit(s);
  const h = E.initAnnualHearing(s);
  assert.ok(h && h.active && h.mode === "annual");

  let finalRes;
  for (let i = 0; i < 3; i++) {
    const opts = E.hearingOptionsForCurrentRound(s);
    const pick =
      opts.find((o) => o.cardId) ||
      opts.slice().sort((a, b) => b.delta - a.delta)[0];
    finalRes = E.submitHearingChoice(s, pick.id);
    assert.ok(finalRes.ok);
  }
  assert.equal(finalRes.outcome.tier, "mandate");
  assert.equal(finalRes.outcome.canSackCoachFree, true);
  // 年度听证会结束后，本季筹码手牌必须立即清零
  assert.equal(E.listLeverage(s).length, 0);

  const cashBefore = s.cash;
  const sack = E.hearingSackCoachFree(s);
  assert.ok(sack.ok);
  assert.equal(s.coach, null);
  assert.equal(s.cash, cashBefore);
}

// 4. 主动弹劾期间严格禁止 advanceRound 跳过；被动 crisis 听证会缺席推进按落败自动结算
{
  const s = fresh();
  s.round = 6;
  s.ap = 2;
  assert.ok(E.startImpeachHearing(s).ok);
  const blockImpeach = E.advanceRound(s);
  assert.equal(blockImpeach.ok, false);
  assert.match(blockImpeach.message, /听证会/);

  const s2 = fresh();
  s2.round = 7;
  s2.coach.power = 88;
  s2.coach.relation = 40;
  const trustBefore = s2.trust;
  const h = E.checkCrisisHearing(s2);
  assert.ok(h && h.active && h.mode === "crisis");
  // 若自动化/玩家拒不出庭硬推进，按缺席质询判定落败（信任 −12）且不死锁
  s2.inboxEvents = [];
  const adv = E.advanceRound(s2);
  assert.ok(adv.ok);
  assert.equal(E.activeHearing(s2), null);
  assert.ok(s2.trust <= trustBefore - 12);
}

// 5. 同季辞职返聘必须保留 impeachUsedSeason，防刷二次弹劾
{
  const s = fresh();
  s.round = 6;
  s.ap = 2;
  assert.ok(E.startImpeachHearing(s).ok);
  assert.equal(s.director.impeachUsedSeason, s.season);
  // 完成听证会后验证离职再返聘仍受限制
  for (let i = 0; i < 3; i++) {
    const opt = E.hearingOptionsForCurrentRound(s)[0];
    E.submitHearingChoice(s, opt.id);
  }
  assert.equal(E.canStartImpeachHearing(s).ok, false);
}

console.log("[test-hearing] ALL PASSED");
