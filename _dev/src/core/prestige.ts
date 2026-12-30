/* ============================================================
 * 足球总监模拟器 · 声望分层与生态匹配引擎（v2.4）
 * 1) 俱乐部有效吸引力 effectiveClubRep(s) & 分级标签
 * 2) 球员有效名气 effectivePlayerRenown(p) & 语义名气标签
 * 3) 加盟意愿与拒签评估 transferWillingness(s, p, opts?)
 * 4) 经纪人精准推荐筛选 pickAgentRecommendation(s, agencyIdx)
 * 5) AI 俱乐部声望分层买家匹配 matchBuyerClubs(s, player, opts?)
 * ============================================================ */

function effectiveClubRep(s) {
  const base = Number(clubDef(s)?.reputation) || 6500;
  let compMod = 0;
  const inEuroTopFlight = [
    "英超",
    "西甲",
    "德甲",
    "法甲",
    "意甲",
    "葡超",
    "荷甲",
  ].includes(String(s.league || ""));
  if (s.cupRun && !s.cupRun.eliminated && inEuroTopFlight) {
    if (s.cupRun.isUCL || /欧冠/.test(String(s.cupRun.name || ""))) {
      compMod = 280;
    } else if (
      (s.board && s.board.target_max_rank <= 7) ||
      Number(s.cupRun.stageIdx || 0) > 0
    ) {
      compMod = 120;
    }
  } else if (
    s.rank &&
    Array.isArray(s.leagueTeams) &&
    s.leagueTeams.length &&
    s.rank > safeLeagueRank(s.leagueTeams.length)
  ) {
    compMod = -200;
  }
  const dirRep = Number(s.career?.reputation ?? 60);
  const dirMod = clamp(Math.round((dirRep - 60) * 12), -250, 350);
  const titles = Math.min(2, Number(s.career?.titles || 0));
  const achieveMod = titles * 150;
  return clamp(Math.round(base + compMod + dirMod + achieveMod), 3000, 9500);
}

function clubRepTier(rep: number) {
  if (rep >= 8100) return { code: "T1", label: "顶级豪门", tagCls: "amber" };
  if (rep >= 7000) return { code: "T2", label: "欧战劲旅", tagCls: "royal" };
  if (rep >= 6000) return { code: "T3", label: "主流中游", tagCls: "emerald" };
  return { code: "T4", label: "次级/洲际", tagCls: "" };
}

function effectivePlayerRenown(p) {
  if (p && typeof p.renown === "number" && p.renown > 0) {
    return clamp(Math.round(p.renown), 500, 9800);
  }
  const ab = Number(p?.true_ability ?? p?.ability ?? 65);
  const pa = Number(p?.potential ?? ab);
  return clamp(
    Math.round((ab - 40) * 145 + Math.max(0, pa - ab) * 28),
    1800,
    8800,
  );
}

function playerRenownMeta(p) {
  const value = effectivePlayerRenown(p);
  if (value >= 8200)
    return { tier: "S", label: "世界超巨", tagCls: "amber", value };
  if (value >= 7000)
    return { tier: "A", label: "洲际球星", tagCls: "violet", value };
  if (value >= 6000)
    return { tier: "B", label: "欧战主力", tagCls: "royal", value };
  if (value >= 4500)
    return { tier: "C", label: "主流骨干", tagCls: "emerald", value };
  return { tier: "D", label: "新星/轮换", tagCls: "", value };
}

// 世界超巨（S，声望 ≥ 8200）、洲际球星（A，声望 ≥ 7000）与欧战主力（B，声望 ≥ 6000）不开放外租引进
function isLoanBlockedStar(p) {
  return !!p && effectivePlayerRenown(p) >= 6000;
}

function canLoanInTarget(t) {
  return (
    !!t &&
    !t.isFreeAgent &&
    !isReleaseClauseTarget(t) &&
    !isLoanBlockedStar(t)
  );
}

function agentComfortBand(s) {
  const clubRep = effectiveClubRep(s);
  return {
    clubRep,
    minRenown: Math.max(2000, clubRep - 2400),
    maxRenown: Math.min(9800, clubRep + 550),
  };
}

function transferWillingness(
  s,
  p,
  opts?: { pureLoan?: boolean },
) {
  const clubRep = effectiveClubRep(s);
  const renown = effectivePlayerRenown(p);
  const meta = playerRenownMeta(p);
  const age = Number(p?.age || 24);
  const veteranBonus = age >= 32 ? (age - 31) * 250 : 0;
  const agentFavor =
    p && s.career?.director?.agents
      ? Number(s.career.director.agents[agencyOf(p)] || 0)
      : 0;
  const agentBonus = agentFavor >= 2 ? 350 : 0;
  const tapBonus =
    typeof tappedWillingnessBonus === "function"
      ? tappedWillingnessBonus(s, p)
      : 0;
  const sellerAllowsLoan =
    typeof sellerProtectionTier === "function"
      ? sellerProtectionTier(s, p).allowLoan
      : true;
  const loanEligibleYouth =
    age <= 23 &&
    !isReleaseClauseTarget(p) &&
    !isLoanBlockedStar(p) &&
    sellerAllowsLoan;
  const loanBonus = opts?.pureLoan && loanEligibleYouth ? 600 : 0;

  // 合同保护期（转会规格 §4.2.4）：本窗或上窗刚签 ≥3 年长约且未挂牌/非同窗纯租的球员默认拒绝二次谈判。
  const isSameWin =
    typeof isWindowTransferred === "function" &&
    typeof marketPerson === "function" &&
    isWindowTransferred(s, marketPerson(p));
  const curSeason = s.season || 1;
  const prevWinKey =
    (s.round || 1) <= 4 ? `${curSeason - 1}-winter` : `${curSeason}-summer`;
  const signedRecentLongDeal =
    Number(p.contract_years || 3) >= 3 &&
    ((p.signedSeason != null && Number(p.signedSeason) >= curSeason) ||
      (p.signedWindow != null && p.signedWindow === prevWinKey));
  if (
    !p.isFreeAgent &&
    !isSameWin &&
    signedRecentLongDeal &&
    !p.isTransferListed &&
    p.marketCategory !== "listed" &&
    p.marketCategory !== "loan"
  ) {
    return {
      tier: "refuse",
      allowed: false,
      loanOnly: false,
      clubRep,
      renown,
      rawGap: 0,
      effGap: 9999,
      veteranBonus,
      agentBonus,
      loanBonus,
      wageMult: 1,
      preferCore: false,
      label: "新签长约保护期",
      tagCls: "rose",
      reason: `${p.name} 近期刚签下长期合同，处于合同保护期，暂拒绝二次谈判。`,
    };
  }

  // 俱乐部层级声望落差（转会规格 §4.2.1）：目标现效力俱乐部声望高出本队 >1500 时原则拒永久加盟（U23 可纯租）；600–1500 进入高薪/核心/跳板观望带。
  const isFreeOrBosman =
    !!p.isFreeAgent ||
    String(p.id || "").startsWith("bos_") ||
    p.signingBonusM != null;
  const sellerId =
    !isFreeOrBosman && typeof currentSeller === "function"
      ? currentSeller(s, p)
      : null;
  const sellerClubDef = sellerId ? CLUB_BY_ID[sellerId] : null;
  const sellerRep = sellerClubDef
    ? Number(worldReputation(s, sellerId) || sellerClubDef.reputation || 0)
    : 0;
  const rawSellerGap = sellerRep > 0 ? sellerRep - clubRep : 0;
  const contractYrDiscount = Number(p.contract_years ?? 3) <= 1 ? 700 : 0;
  const listedDiscount =
    p.isTransferListed ||
    p.marketCategory === "listed" ||
    String(p.player_id || "").startsWith("mkt_")
      ? 600
      : 0;
  const effSellerGap =
    rawSellerGap -
    veteranBonus -
    agentBonus -
    tapBonus -
    contractYrDiscount -
    listedDiscount -
    loanBonus;

  if (sellerClubDef && effSellerGap > 1500) {
    const canCrossTierLoan =
      loanEligibleYouth &&
      rawSellerGap - veteranBonus - agentBonus - tapBonus - 600 <= 3600;
    if (opts?.pureLoan && canCrossTierLoan) {
      return {
        tier: "willing",
        allowed: true,
        loanOnly: false,
        clubRep,
        renown,
        rawGap: rawSellerGap,
        effGap: effSellerGap,
        veteranBonus,
        agentBonus,
        loanBonus,
        wageMult: 1,
        preferCore: false,
        label: "接受纯租借练级",
        tagCls: "emerald",
        reason: `U23 跨级纯租借豁免：${p.name} 愿意以纯租借方式前来积累一线队出场。`,
      };
    }
    const sellerLoanOnly = !opts?.pureLoan && canCrossTierLoan;
    return {
      tier: sellerLoanOnly ? "loan_only" : "refuse",
      allowed: false,
      loanOnly: sellerLoanOnly,
      clubRep,
      renown,
      rawGap: rawSellerGap,
      effGap: effSellerGap,
      veteranBonus,
      agentBonus,
      loanBonus,
      wageMult: 1,
      preferCore: false,
      label: sellerLoanOnly ? "跨级仅接受纯租借" : "俱乐部声望落差·婉拒",
      tagCls: sellerLoanOnly ? "violet" : "rose",
      reason: sellerLoanOnly
        ? `${p.name} 现效力 ${sellerClubDef.display_name}（平台声望落差过大，高出本队逾 1500），暂不考虑永久降级转会，但接受纯租借练级。`
        : `${p.name} 现效力 ${sellerClubDef.display_name}（平台声望落差过大，高出本队逾 1500），原则上拒绝永久加盟（可待其进入合同年或提升本队声望后再谈）。`,
    };
  }

  const rawGap = renown - clubRep;
  const effGap = rawGap - veteranBonus - agentBonus - tapBonus - loanBonus;
  const pureLoanGap = loanEligibleYouth
    ? rawGap - veteranBonus - agentBonus - tapBonus - 600
    : effGap;

  if (effGap > 900) {
    const loanOnly =
      !opts?.pureLoan && loanEligibleYouth && pureLoanGap <= 900;
    return {
      tier: loanOnly ? "loan_only" : "refuse",
      allowed: false,
      loanOnly,
      clubRep,
      renown,
      rawGap,
      effGap,
      veteranBonus,
      agentBonus,
      loanBonus,
      wageMult: 1,
      preferCore: false,
      label: loanOnly ? "仅接受纯租借" : "声望落差·婉拒",
      tagCls: loanOnly ? "violet" : "rose",
      reason: loanOnly
        ? `${p.name}（${meta.label}）暂不愿永久加盟本队，但愿意以纯租借方式前来练级。`
        : `${p.name}（${meta.label}）认为本队当前声望与竞技平台落差过大，明确拒绝加盟。`,
    };
  }
  if (effGap > 350 || (sellerClubDef && effSellerGap > 600)) {
    const renownMult =
      effGap > 350 ? 1.15 + clamp((effGap - 350) / 550, 0, 1) * 0.1 : 1.15;
    const clubMult =
      sellerClubDef && effSellerGap > 600
        ? 1.15 + clamp((effSellerGap - 600) / 900, 0, 1) * 0.15
        : 1.15;
    const wageMult = Math.round(Math.max(renownMult, clubMult) * 100) / 100;
    return {
      tier: "caution",
      allowed: true,
      loanOnly: false,
      clubRep,
      renown,
      rawGap: Math.max(rawGap, rawSellerGap),
      effGap: Math.max(effGap, effSellerGap),
      veteranBonus,
      agentBonus,
      loanBonus,
      wageMult,
      preferCore: true,
      label: "需高薪/核心说服",
      tagCls: "amber",
      reason:
        sellerClubDef && effSellerGap > 600
          ? `现东家 ${sellerClubDef.display_name} 声望高于本队（落差 600–1500），需提供 +${Math.round((wageMult - 1) * 100)}% 周薪、核心定位或跳板解约金说服加盟。`
          : "对方认为本队平台略低于预期，索薪上浮且更看重绝对核心地位或解约金跳板条款。",
    };
  }
  let reason = "声望匹配，愿意加盟";
  if (loanBonus > 0 && rawGap > 350) reason = "U23 纯租借练级豁免，愿意接受租借";
  else if (veteranBonus > 0 && rawGap > 350)
    reason = `高龄老将豁免（+${veteranBonus}），愿意接受高薪合同加盟`;
  else if (tapBonus > 0 && rawGap > 350)
    reason = `媒体逼宫/经纪打包斡旋生效（+${tapBonus}），愿意听取报价`;
  else if (agentBonus > 0 && rawGap > 350)
    reason = "超级经纪人强力斡旋生效（+350），愿意听取报价";
  return {
    tier: "willing",
    allowed: true,
    loanOnly: false,
    clubRep,
    renown,
    rawGap,
    effGap,
    veteranBonus,
    agentBonus,
    loanBonus,
    wageMult: 1,
    preferCore: false,
    label: "愿意加盟",
    tagCls: "emerald",
    reason,
  };
}

function registerDynamicSeniorTarget(s, p, clubId: string) {
  const uid = sourceUidOf(p);
  const age = Math.min(40, (Number(p.age) || 24) + Math.max(0, (s.season || 1) - 1));
  const t: any = {
    ...copy(p),
    age,
    player_id: "senior_" + uid,
    true_ability: p.ability,
    fair_value_m: p.market_value_m,
    asking_fee_m: p.market_value_m,
    desired_wage_k: p.wage_k,
    desired_role: p.role_promise || "常规主力",
    club_patience: 3,
    agent_patience: 3,
    sourceClub: clubId,
  };
  t.scouted_ability_range = scoutView(s, t).ability;
  s.dynamicTargets.push(t);
  markSourceUidUsed(s, t.source_uid);
  s.market[t.player_id] = {
    clubPatience: 3,
    agentPatience: 3,
    blacklistWindow: null,
    signed: false,
    gone: false,
  };
  return t;
}

// 经纪人精准推荐（v2.4）：强制战术契合 + 名气落入俱乐部舒适带（U21 高潜妖人豁免下限），优先补阵型缺口。
function pickAgentRecommendation(s, agencyIdx: number) {
  const { clubRep, minRenown, maxRenown } = agentComfortBand(s);
  const targetTactic = s.coach ? s.coach.tactic : bestFitTactic(s);
  const sel = selectBestXI(s);
  const byId = new Map<string, any>((s.squad || []).map((p) => [p.player_id, p]));
  const oopPositions = new Set(
    sel.slots
      .filter((sl) => !sl.exact || !sl.playerId)
      .map((sl) => sl.scoutPos || sl.label),
  );
  const agingPositions = new Set(
    sel.slots
      .map((sl) => (sl.playerId ? byId.get(sl.playerId) : null))
      .filter((p) => p && p.age >= 32)
      .map((p) => p.position),
  );

  const matchesCriteria = (p, strictLow: boolean) => {
    if (!fitsSystem(p, targetTactic)) return false;
    const renown = effectivePlayerRenown(p);
    if (renown > maxRenown) return false;
    if (!strictLow) return true;
    const isWonderkid =
      Number(p.age) <= 21 && Number(p.potential ?? p.ability ?? 0) >= 82;
    return isWonderkid || renown >= minRenown;
  };

  const rankScore = (p) => {
    const gapBonus = oopPositions.has(p.position)
      ? 300
      : agingPositions.has(p.position)
        ? 120
        : 0;
    const renown = effectivePlayerRenown(p);
    const renownFit = Math.max(
      0,
      100 - Math.round(Math.abs(renown - clubRep) / 25),
    );
    const ab = Number(p.true_ability ?? p.ability ?? 65);
    return gapBonus + renownFit + ab;
  };

  const findInMarket = (strictLow: boolean) => {
    const cands = availableTargets(s).filter(
      (t) =>
        agencyOf(t) === agencyIdx &&
        matchesCriteria(t, strictLow) &&
        transferWillingness(s, t).allowed,
    );
    if (!cands.length) return null;
    // 若截止日情报板已有旗下公开战线且满足战术与名气舒适带，优先解锁该急单情报
    const urgent = s.deadlineBoard?.lines?.find(
      (l) => l.status === "open" && l.target && agencyOf(l.target) === agencyIdx,
    );
    if (urgent?.target) {
      const hit = cands.find((t) => t.player_id === urgent.target.player_id);
      if (hit) return hit;
    }
    cands.sort(
      (a, b) =>
        rankScore(b) - rankScore(a) ||
        a.player_id.localeCompare(b.player_id),
    );
    return cands[0];
  };

  const findInSeniorPool = (strictLow: boolean) => {
    const d = s.director || {};
    const excluded = new Set(
      [
        ...(s.squad || []),
        ...(s.loanedPlayers || []),
        ...(s.world?.former || []),
        ...(s.pendingBosman || []),
        ...allMarketTargets(s),
      ]
        .filter(Boolean)
        .map(worldPersonKey),
    );
    const cands: { player: any; club: string; score: number }[] = [];
    for (const { clubId } of worldClubList(s)) {
      if (clubId === s.clubId) continue;
      for (const p of worldRoster(s, clubId)) {
        if (p.incoming || p.retired || p.age > 36) continue;
        const key = worldPersonKey(p);
        const uid = sourceUidOf(p);
        if (
          excluded.has(key) ||
          (uid && (isSourceUidUsed(s, uid) || d.transferred?.includes(uid)))
        )
          continue;
        if (agencyOf(p) !== agencyIdx) continue;
        if (rivalRefuses(s, p)) continue;
        if (!matchesCriteria(p, strictLow)) continue;
        if (!transferWillingness(s, p).allowed) continue;
        cands.push({ player: p, club: clubId, score: rankScore(p) });
      }
    }
    if (!cands.length) return null;
    cands.sort(
      (a, b) =>
        b.score - a.score ||
        String(a.player.source_uid ?? a.player.name).localeCompare(
          String(b.player.source_uid ?? b.player.name),
        ),
    );
    const best = cands[0];
    const target = seniorTarget(s, best.player, best.club);
    const id = publishTarget(s, target);
    return getTargetDef(s, id) || target;
  };

  return (
    findInMarket(true) ||
    findInSeniorPool(true) ||
    findInMarket(false) ||
    findInSeniorPool(false) ||
    null
  );
}

// 统一 AI 买家俱乐部声望匹配（v2.4）：豪门不抢草根，弱旅不抢超巨，≤21岁 PA≥84 顶级妖人放宽下限。
function clubMatchesPlayerPrestige(club, player, tolerance = 0) {
  const cRep = Number(club?.reputation) || 6000;
  const renown = effectivePlayerRenown(player);
  const age = Number(player?.age || 24);
  const pa = Number(player?.potential ?? player?.true_ability ?? player?.ability ?? 65);
  const minR =
    (age <= 21 && pa >= 84 ? cRep - 3000 : cRep - 1800) - tolerance;
  const maxR = (age >= 32 ? cRep + 1100 : cRep + 500) + tolerance;
  return renown >= minR && renown <= maxR;
}

function matchBuyerClubs(
  s,
  player,
  opts?: {
    excludeIds?: string[];
    excludeNames?: string[];
    minBudget?: number;
    minCount?: number;
  },
) {
  const excludeIds = new Set<string>([
    s.clubId,
    ...(opts?.excludeIds || []),
  ]);
  const excludeNames = new Set<string>(
    (opts?.excludeNames || []).filter(Boolean),
  );
  const budgets = s.director?.budgets || {};
  const simClubs =
    typeof footballWorld === "function" ? footballWorld(s)?.clubs || {} : {};
  const minBudget = Number(opts?.minBudget || 0);
  const minCount = Math.max(1, Number(opts?.minCount || 1));
  const pool = CLUBS_DB.clubs.filter(
    (c) =>
      !excludeIds.has(c.club_id) &&
      !excludeNames.has(c.display_name) &&
      (minBudget <= 0 ||
        (simClubs[c.club_id]?.cash ??
          budgets[c.club_id] ??
          c.finance.transfer_budget_m) >= minBudget),
  );
  if (!pool.length) return [];

  for (const tol of [0, 600, 1400]) {
    const hit = pool.filter((c) => clubMatchesPlayerPrestige(c, player, tol));
    if (hit.length >= minCount) return hit;
  }
  // 极端兜底：按与球员名气最接近的俱乐部排序返回
  const renown = effectivePlayerRenown(player);
  return pool
    .slice()
    .sort(
      (a, b) =>
        Math.abs((Number(a.reputation) || 6000) - renown) -
        Math.abs((Number(b.reputation) || 6000) - renown),
    )
    .slice(0, Math.max(minCount, 6));
}

function pickBuyerClubs(
  s,
  player,
  r: () => number,
  count: number,
  opts?: {
    excludeIds?: string[];
    excludeNames?: string[];
    minBudget?: number;
  },
) {
  const matched = matchBuyerClubs(s, player, {
    ...opts,
    minCount: count,
  }).slice();
  const picked = [];
  while (picked.length < count && matched.length) {
    const idx = Math.floor(r() * matched.length);
    picked.push(matched.splice(idx, 1)[0]);
  }
  return picked;
}
