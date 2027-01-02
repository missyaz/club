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

// 后台可提供终审时冻结的周薪，避免先还租将再按新阵容倒算上季支出。
function annualWageSettlement(s, audit, weeklyWage = totalWage(s)) {
  const annualWageM = round1(weeklyWage * 0.052);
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
        q.kind !== "recruit_fit" &&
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
// 赞助按俱乐部合同记账，离任期间到期也只能支付一次。
function paySponsorTail(account, sponsor, ledger) {
  if (
    ledger.round !== 9 ||
    !sponsor ||
    sponsor.collapsed ||
    sponsor.tailPaid ||
    sponsor.collapseAt === 9
  )
    return 0;
  sponsor.tailPaid = true;
  const tail = round1(sponsor.tailAmount || 0);
  if (tail <= 0) return 0;
  account.cash = round1(account.cash + tail);
  account.ffpMargin = round1(account.ffpMargin + round1(tail * 0.5));
  recordLedger(ledger, "胸前赞助尾款到账", tail);
  return tail;
}

function updateArchivedSponsors(s) {
  if (s.round < 7 || s.round > 9) return;
  for (const [id, prior] of Object.entries<any>(s.career.director.clubs)) {
    const desk = prior.seasonDesk;
    const sponsor = desk?.sponsor;
    if (!sponsor || sponsor.collapsed || sponsor.tailPaid) continue;
    if (sponsor.collapseAt && sponsor.collapseAt <= s.round) {
      sponsor.collapsed = true;
      sponsor.tailAmount = 0;
      continue;
    }
    paySponsorTail(worldClub(s, id), sponsor, {
      season: prior.season,
      round: s.round,
      ledger: desk.ledger,
    });
  }
}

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
function sponsorTargetRank(s) {
  // 以签约时的荣誉确定对赌门槛，赛季中升降声望不追改合同。
  return clubHonorProfile(s).attraction >= 120 ? 3 : 4;
}
function sponsorDealTotal(s, tier) {
  const c = clubDef(s);
  const exposure = clubHonorProfile(s);
  const premium = (exposure.elite ? 0.01 : 0) + exposure.attraction / 3000;
  return round1(
    c.finance.sponsor_deal_m *
      (s.world && s.world.theme === "财政寒冬" ? 0.85 : 1) *
      tier.mult *
      (1 + 0.06 * (s.staff.cfo.level - 1)) *
      sponsorBrandBonus(s) * (1 + premium) *
      (s && fanSupport(s) >= 80 ? 1.05 : 1),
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
    ...(tier.id === "balanced" ? { targetRank: sponsorTargetRank(s) } : {}),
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
  if (tier.id === "safe")
    adjustFanSupport(s, 8, "签约赞助商 · " + tier.name);
  if (tier.id === "risky") shiftFanMood(s, -1, "签约争议品牌");
  recordClubNews(s, "财政",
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

/* ---------- 绝境财政杠杆与待付分期（v2.2） ---------- */
const FINANCIAL_LEVERS = [
  {
    id: "naming_rights",
    name: "出售球场冠名权",
    cash: 25,
    ffp: 18,
    limitLabel: "每档限 1 次",
    costText: "看台 −1 档 · 信任 −3",
  },
  {
    id: "tv_rights",
    name: "质押未来 2 季转播分成",
    cash: 30,
    ffp: 20,
    limitLabel: "还清前不可重复",
    costText: "下 2 季各付 €16M（FFP −€10M，含 €2M 利息）· 看台 −1 档",
  },
  {
    id: "sell_academy_asset",
    name: "变卖青训/训练基地资产",
    cash: 18,
    ffp: 16,
    limitLabel: "每档限 1 次",
    costText: "青训评级 −1（最低 Lv.1）· 看台 −1 档",
  },
];

function ensurePayables(s) {
  if (!s) return;
  if (!Array.isArray(s.payables)) s.payables = [];
  if (!s.leversUsed || typeof s.leversUsed !== "object") s.leversUsed = {};
}

function leverStatus(s, leverId) {
  ensurePayables(s);
  if (leverId === "naming_rights")
    return { used: !!s.leversUsed.naming_rights, reason: "本档已出售冠名权" };
  if (leverId === "sell_academy_asset")
    return {
      used: !!s.leversUsed.sell_academy_asset,
      reason: "本档已变卖青训资产",
    };
  if (leverId === "tv_rights") {
    const active = s.payables.some((p) => p.source === "tv_rights");
    return { used: active, reason: "尚有转播质押待偿还" };
  }
  return { used: true, reason: "未知杠杆" };
}

function useFinancialLever(s, leverId) {
  if (!s || s.gameOver || s.audit)
    return { ok: false, message: "当前无法激活财政杠杆。" };
  ensurePayables(s);
  const lever = FINANCIAL_LEVERS.find((x) => x.id === leverId);
  if (!lever) return { ok: false, message: "未知财政杠杆。" };
  const st = leverStatus(s, leverId);
  if (st.used) return { ok: false, message: st.reason + "。" };

  s.cash = round1(s.cash + lever.cash);
  s.ffpMargin = round1(s.ffpMargin + lever.ffp);
  recordLedger(s, `财政杠杆·${lever.name}`, lever.cash);
  let extraNote = "";
  if (s.director.lastLever && absTurn(s) - s.director.lastLever <= 3)
    addDelayedFlag(s, "tax_audit", 2, 0.8, {});
  s.director.lastLever = absTurn(s);
  if (leverId === "naming_rights") {
    adjustFanSupport(s, -18, "出售球场冠名权");
    s.leversUsed.naming_rights = true;
    s.trust = clamp(s.trust - 3, 0, 100);
    extraNote = "信任 −3";
  } else if (leverId === "tv_rights") {
    s.payables.push(
      {
        dueSeason: s.season + 1,
        amount: 16,
        ffpAmount: 10,
        source: "tv_rights",
        label: "转播质押偿付 (1/2)",
      },
      {
        dueSeason: s.season + 2,
        amount: 16,
        ffpAmount: 10,
        source: "tv_rights",
        label: "转播质押偿付 (2/2)",
      },
    );
    extraNote = "下 2 季每年须付 €16M（FFP −€10M）";
  } else if (leverId === "sell_academy_asset") {
    s.leversUsed.sell_academy_asset = true;
    const prevLv = (s.world && s.world.level) || 1;
    const nextLv = Math.max(1, prevLv - 1);
    if (s.world) s.world.level = nextLv;
    extraNote =
      nextLv < prevLv
        ? `青训评级 Lv.${prevLv} → Lv.${nextLv}`
        : "青训评级已处最低 Lv.1";
  }
  shiftFanMood(s, -1, `激活「${lever.name}」`);
  recordClubNews(s, "财政",
    "finance",
    "财政杠杆",
    `启动杠杆：${lever.name}`,
    `现金 +€${lever.cash}M，FFP +€${lever.ffp}M；代价：${extraNote}，看台风向下调。`,
    "warn",
  );
  syncDominion(s);
  checkFailures(s);
  return {
    ok: true,
    message: `已启动「${lever.name}」：现金 +€${lever.cash}M，FFP +€${lever.ffp}M（${extraNote}）。`,
  };
}

/* ---------- 模拟经营：三柱营收拆分、维护费与季末现金流预测 ---------- */
function leversUsedCount(s): number {
  if (!s) return 0;
  const staticCount = Object.values(s.leversUsed || {}).filter(Boolean).length;
  const hasTvRights = Array.isArray(s.payables)
    ? s.payables.some((p) => p?.source === "tv_rights")
    : false;
  return staticCount + (hasTvRights ? 1 : 0);
}

function facilityMaintenanceCost(s, id = s?.clubId): number {
  if (!s || typeof facilityLevel !== "function") return 0;
  const totalLv =
    facilityLevel(s, "stadium", id) +
    facilityLevel(s, "training", id) +
    facilityLevel(s, "medical", id) +
    facilityLevel(s, "scout", id);
  return round1(totalLv * 0.5);
}

function financialStatementSummary(s) {
  const curSeason = s.season || 1;
  const entries = (s.ledger || []).filter((x) => (x.season || 1) === curSeason);
  const op: ClubOperations = footballWorld(s).clubs[s.clubId]?.operations;
  const bills = op?.ticketLedger?.filter((x) => x.season === worldSeason(s)) ?? [];
  const sum = (value: (bill: MatchdayTicketLedger) => number) =>
    round1(bills.reduce((total, bill) => total + value(bill), 0));
  let matchday = sum((bill) => bill.recognizedIncome);
  const matchdayBreakdown = {
    seasonRecognized: sum((b) => b.seasonRecognized),
    openTicketCash: sum((b) => b.cashReceived),
    resale: sum((b) => b.resaleRevenue * b.ownerShare),
    cupShare: sum((b) => b.compType === "domestic_cup" ? b.recognizedIncome : 0),
    directCost: sum((b) => b.directCost * b.ownerShare),
  };
  let commercial = 0;
  let prize = 0;
  let transferIn = 0;
  let leverIn = 0;
  let transferOut = 0;
  let opsCost = 0;
  let maintenancePaid = 0;

  for (const e of entries) {
    const amt = Number(e.amount) || 0;
    const lbl = String(e.label || "");
    // 现金流水不重复计入收入。混合旧档只补记旧式票房，保留升级前已完成的比赛。
    if (/季票预收款|门票确认/.test(lbl)) continue;
    if (amt > 0) {
      if (/杠杆/.test(lbl)) leverIn += amt;
      else if (/票房|主场/.test(lbl)) {
        if (!op?.ticketLedger || /主场票房/.test(lbl)) matchday += amt;
      }
      else if (/赞助|商业|市场|球衣|巡回/.test(lbl)) commercial += amt;
      else if (/奖金|分红|杯赛|升级|联赛/.test(lbl)) prize += amt;
      else transferIn += amt;
    } else if (amt < 0) {
      const abs = -amt;
      if (/维护费/.test(lbl)) maintenancePaid += abs;
      else if (/签入|转会|分期|买断|解约|遣散|违约金/.test(lbl)) transferOut += abs;
      else opsCost += abs;
    }
  }

  const weeklyWage = totalWage(s);
  const annualWageM = round1(weeklyWage * 0.052);
  const wageBudgetM = round1((Number(s.wageCap) || 0) * 0.052);
  const maxSavings = round1(wageBudgetM * 0.15);
  const wageNetDelta = round1(Math.min(maxSavings, wageBudgetM - annualWageM));
  const annualMaintenanceM = facilityMaintenanceCost(s);
  // 只读路径不调用 clubOperations 避免在未初始化球队上隐式创建空对象。
  const maintPaidSeason =
    footballWorld(s)?.clubs?.[s.clubId]?.operations?.maintPaidSeason;
  const unpaidMaintM =
    !s.scenario && maintPaidSeason !== worldSeason(s) ? annualMaintenanceM : 0;
  const sponsorTail =
    s.sponsor && !s.sponsor.tailPaid && !s.sponsor.collapsed
      ? round1(Number(s.sponsor.tailAmount) || 0)
      : 0;
  const nextReceivable = round1(
    (s.receivables || [])
      .filter((r) => r.dueSeason === curSeason + 1)
      .reduce((sum, r) => sum + (Number(r.amount) || 0), 0),
  );
  const nextPayable = round1(
    (s.payables || [])
      .filter((p) => p.dueSeason === curSeason + 1)
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0),
  );
  const projectedCash = round1(
    usableCash(s) +
      wageNetDelta +
      sponsorTail +
      nextReceivable -
      nextPayable -
      unpaidMaintM,
  );
  const projectedFfp = round1(
    (Number(s.ffpMargin) || 0) +
      round1(sponsorTail * 0.5) -
      unpaidMaintM -
      (wageOverInfo(s).ffpPenaltyM || 0),
  );
  const wagePct = Math.round((weeklyWage / Math.max(1, s.wageCap || 1)) * 100);
  const warnings: string[] = [];
  if (wagePct > 100) warnings.push(`周薪已超帽（${wagePct}%），季末将扣信任与 FFP`);
  else if (wagePct >= 92) warnings.push(`周薪帽占用 ${wagePct}%，续约/引援空间紧张`);
  if (projectedFfp < 0) warnings.push(`季末预计 FFP 缺口 €${Math.abs(projectedFfp)}M`);
  if (projectedCash < 0) warnings.push(`季末预计现金流缺口 €${Math.abs(projectedCash)}M`);
  if (nextPayable >= 15) warnings.push(`下季待付分期/杠杆合计 €${nextPayable}M`);

  return {
    deferred: { seasonTicket: op?.deferredSeasonTicket ?? 0 },
    revenue: {
      matchdayBreakdown,
      matchday: round1(matchday),
      commercial: round1(commercial),
      prize: round1(prize),
      transfer: round1(transferIn),
      lever: round1(leverIn),
      total: round1(matchday + commercial + prize + transferIn),
    },
    expense: {
      wagesAnnual: annualWageM,
      maintenance: round1(Math.max(maintenancePaid, annualMaintenanceM)),
      transfer: round1(transferOut),
      operations: round1(opsCost),
      total: round1(
        annualWageM +
          Math.max(maintenancePaid, annualMaintenanceM) +
          transferOut +
          opsCost,
      ),
    },
    forecast: {
      usableCash: usableCash(s),
      projectedCash,
      projectedFfp,
      wageNetDelta,
      sponsorTail,
      nextReceivable,
      nextPayable,
      annualMaintenanceM,
      wagePct,
    },
    warnings,
  };
}
