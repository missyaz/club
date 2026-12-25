/* ============================================================
 * 足球总监模拟器 · 经济、薪资帽与赞助模块（自 engine.ts 拆出）
 * ============================================================ */
function totalWage(s) {
  return round1(
    s.wageBase +
      youthWages(s) +
      s.squad.reduce((a, p) => a + (p.wage_k || 0), 0) +
      (s.loanedPlayers || []).reduce(
        (a, p) => a + (p.wage_k || 0) * (p.loan?.share ?? 0.5),
        0,
      ),
  );
}
function wageRoom(s) {
  return round1(s.wageCap - totalWage(s));
}

/* ---------- 薪资帽软上限与年度工资结算（E-01 / E-04） ---------- */
function wageOverInfo(s, projectedTotal?) {
  const cap = round1(Number(s.wageCap) || 0);
  const total = round1(
    projectedTotal != null ? Number(projectedTotal) || 0 : totalWage(s),
  );
  const over = round1(Math.max(0, total - cap));
  const ratio = cap > 0 ? over / cap : over > 0 ? 1 : 0;
  let tier = 0;
  if (over > 0) tier = ratio <= 0.05 ? 1 : ratio <= 0.15 ? 2 : 3;
  const overAnnual = round1(over * 0.052);
  const trustPenalty = tier === 0 ? 0 : tier === 1 ? 4 : tier === 2 ? 10 : 16;
  const ffpPenaltyM = tier === 2 ? overAnnual : 0;
  const budgetFactor = tier === 3 ? 0.8 : 1;
  const label =
    tier === 0
      ? "薪资帽内"
      : tier === 1
        ? "超帽 0–5%：季末信任 −4"
        : tier === 2
          ? `超帽 5–15%：季末信任 −10、FFP −€${overAnnual}M`
          : "超帽 >15%：季末信任 −16、下季引援预算 ×0.8";
  return {
    total,
    cap,
    over,
    ratio,
    tier,
    overAnnual,
    trustPenalty,
    ffpPenaltyM,
    budgetFactor,
    label,
  };
}

function wageCapForNextSeason(s, audit) {
  const base = clubDef(s).finance.wage_cap_k;
  const cur = Number(s.wageCap) || base;
  let next =
    cur * (audit && audit.met ? (audit.finalRank === 1 ? 1.08 : 1.04) : 0.97);
  if (
    (!audit || !audit.met) &&
    ((typeof s.ffpMargin === "number" && s.ffpMargin < 0) ||
      (audit && audit.ffpPenalty > 0))
  )
    next *= 0.96;
  return round1(clamp(next, base * 0.85, base * 1.6));
}

function annualWageSettlement(s, audit) {
  const annualWageM = round1(totalWage(s) * 0.052);
  const wageBudgetM = round1((Number(s.wageCap) || 0) * 0.052);
  // 节余最多返还薪资预算的 15%，避免清空阵容变成每年白领巨额奖金。
  const maxSavings = round1(wageBudgetM * 0.15);
  const wageNetDelta = round1(Math.min(maxSavings, wageBudgetM - annualWageM));
  const budgetNext = round1(Number(audit && audit.budgetNext) || 0);
  const netInjection = round1(budgetNext + wageNetDelta);
  const cashBefore = round1(Number(s.cash) || 0);
  const preLevy = round1(cashBefore + netInjection);
  const shortfall = preLevy < 0 ? round1(-preLevy) : 0;
  const threshold = round1(clubDef(s).finance.transfer_budget_m * 3);
  const levy = round1(Math.max(0, Math.max(0, preLevy) - threshold) * 0.2);
  const cashAfter = round1(Math.max(0, preLevy) - levy);
  return {
    annualWageM,
    wageBudgetM,
    wageNetDelta,
    budgetNext,
    netInjection,
    cashBefore,
    preLevy,
    shortfall,
    levy,
    cashAfter,
    threshold,
  };
}

function receivableNeedsFfp(r) {
  return (
    r &&
    (r.ffpCounted === false ||
      (r.ffpCounted == null && String(r.buyer || "").includes("二转")))
  );
}
function recordLedger(s, label, amount) {
  if (!s) return;
  const amt = round1(Number(amount) || 0);
  if (Math.abs(amt) < 0.05) return;
  if (!Array.isArray(s.ledger)) s.ledger = [];
  if (amount < 0 && label.startsWith("签入 ")) {
    for (const q of s.world?.promises || []) {
      if (
        q.coach_id &&
        q.coach_id === s.coach?.coach_id &&
        q.status === "进行中" &&
        q.season + 1 === s.season
      )
        q.spent = round1(q.spent - amount);
    }
  }
  s.ledger.push({
    season: s.season || 1,
    round: s.round || 1,
    label: String(label || "财政变动"),
    amount: amt,
  });
  if (s.ledger.length > 60) s.ledger.splice(0, s.ledger.length - 60);
}

/* ---------- 胸前赞助签约（支持到期签约、暴雷重签或任意财报页主动更换） ---------- */
function canChangeSponsor(s) {
  if (!s || s.gameOver || s.round >= 9) return false;
  if (!s.sponsor || s.sponsor.collapsed) return true;
  return !!s.sponsor.isExisting; // 原有默认合同允许玩家主动升级更换一次
}
function sponsorBrandBonus(s) {
  return s &&
    s.world &&
    s.world.contracts &&
    s.world.contracts.exclusiveBrand === s.season - 1
    ? 1.05
    : 1;
}
function sponsorDealTotal(s, tier) {
  const c = clubDef(s);
  return round1(
    c.finance.sponsor_deal_m *
      (s.world && s.world.theme === "财政寒冬" ? 0.85 : 1) *
      tier.mult *
      (1 + 0.06 * (s.staff.cfo.level - 1)) *
      sponsorBrandBonus(s),
  );
}
function chooseSponsor(s, tierId) {
  if (!canChangeSponsor(s))
    return {
      ok: false,
      message: "本赛季已签下新胸前赞助，或已过 T09 尾款结算点。",
    };
  const tier = SPONSOR_TIERS.find((t) => t.id === tierId);
  if (!tier) return { ok: false, message: "未知赞助方案。" };
  const brandBonus = sponsorBrandBonus(s);
  const totalAmount = sponsorDealTotal(s, tier);
  const brandNote = brandBonus > 1 ? "（含上季品牌排他条款 +5%）" : "";
  const upfront = round1(totalAmount * 0.55);
  const tailAmount = round1(totalAmount - upfront);
  const collapseAt =
    tier.risk > 0 && rng() < tier.risk ? [7, 8, 9][randi(0, 2)] : null;
  const replacingExisting = !!(s.sponsor && s.sponsor.isExisting);
  // 替换默认既有合同时，只入账新签升级差额（保底 +€6M 签字费），避免刷钱漏洞
  const cashGain = replacingExisting
    ? round1(Math.max(6, upfront - s.sponsor.upfront + 8))
    : upfront;
  s.sponsor = {
    id: tier.id,
    name: tier.name,
    amount: totalAmount,
    upfront,
    tailAmount,
    risk: tier.risk,
    collapseAt,
    collapsed: false,
    tailPaid: false,
    isExisting: false,
    signedSeason: s.season,
  };
  s.cash = round1(s.cash + cashGain);
  s.ffpMargin = round1(s.ffpMargin + round1(cashGain * 0.55));
  // 排他条款只兑现到下一次签约报价，用后清除。
  if (brandBonus > 1) delete s.world.contracts.exclusiveBrand;
  recordLedger(s, `胸前赞助首款·${tier.name.split("·")[0].trim()}`, cashGain);
  addNews(
    s,
    "finance",
    "商业招商",
    `签署胸前赞助：${tier.name}`,
    `合同总额 €${totalAmount}M${brandNote}：${replacingExisting ? `升级首付差额入账 €${cashGain}M` : `首付入账 €${cashGain}M`}，T09 尾款 €${tailAmount}M。`,
    tier.tone === "danger" ? "warn" : "good",
  );
  return {
    ok: true,
    message: `赞助签约完成！现金 +€${cashGain}M，T09 待收尾款 €${tailAmount}M。`,
  };
}
