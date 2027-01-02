/* ============================================================
 * 足球总监模拟器 v1.1 · 2. ENGINE（纯 JS 状态机，零 DOM 依赖）
 * - 条件权重导演系统（每回合动态 0–2 个随机事件 + 冷却防重）
 * - 每回合 2 点 AP 总监主动行动（定向挖宝 / 主动约谈 / 媒体操作 / 董事会汇报）
 * - 延迟伏笔链（delayedFlags 蝴蝶效应）
 * - FM 两阶段转会/续约博弈（模糊底价反馈 + 动态可调话术 + 体检/溢价风险）
 * ============================================================ */
let rng = Math.random;
function setRng(fn: () => number) {
  rng = typeof fn === "function" ? fn : Math.random;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
function round5(v: number): number {
  return Math.round(v / 5) * 5;
}
function randf(a: number, b: number): number {
  return a + rng() * (b - a);
}
function randi(a: number, b: number): number {
  return Math.floor(rng() * (b - a + 1)) + a;
}
function pickOne<T>(arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}
function copy<T>(o: T): T {
  return JSON.parse(JSON.stringify(o));
}

function absTurn(s) {
  return ((s.season || 1) - 1) * 12 + (s.round || 1);
}
function clubDef(s) {
  return CLUB_BY_ID[s.clubId];
}
function coachDef(id) {
  return COACH_BY_ID[id];
}
function allMarketTargets(s) {
  return ((s && s.dynamicTargets) || []).concat(CLUBS_DB.transfer_market_pool);
}
function getTargetDef(s, id) {
  if (TARGET_BY_ID[id]) return TARGET_BY_ID[id];
  return s && Array.isArray(s.dynamicTargets)
    ? s.dynamicTargets.find((t) => t.player_id === id) || null
    : null;
}
function findPlayer(s, pid) {
  return s.squad.find((p) => p.player_id === pid) || null;
}
function findTeam(s, id) {
  return s.leagueTeams.find((t) => t.id === id) || null;
}
function hasTrait(p, trait) {
  return !!p && Array.isArray(p.traits) && p.traits.includes(trait);
}
function hasContractYear(p) {
  return (
    !!p &&
    (p.contract_years <= 1 ||
      hasTrait(p, "合同年") ||
      (p.traits || []).some((t) => t.includes("合同年")))
  );
}
function isWindowOpen(s) {
  return !s.gameOver && [3, 4, 8].includes(s.round) && !deadlineBlocked(s);
}
function currentWindowKey(s) {
  return `${s.season}-${s.round <= 4 ? "summer" : "winter"}`;
}
function powerStage(s) {
  const p = s.coach ? s.coach.power : 0;
  return p >= 90 ? 3 : p >= 70 ? 2 : p >= 50 ? 1 : 0;
}
function stageMeta(s) {
  return STAGE_META[powerStage(s)];
}
function lockedBudget(s) {
  return powerStage(s) >= 2 ? round1(Math.max(0, s.cash) * 0.5) : 0;
}
function usableCash(s) {
  return round1(s.cash - lockedBudget(s));
}
// 预览、签约和续约共享档位表。解约金以新合同的剩余年限估价。
const releaseTerms = {
  stepping_stone: { multiple: 1.2, floor: 10, discount: 12, label: "较低档" },
  standard: { multiple: 1.25, floor: 10, discount: 8, label: "标准档" },
  ucl: { multiple: 1.35, floor: 12, discount: 6, label: "仅欧冠队" },
  high: { multiple: 1.65, floor: 14, discount: 4, label: "高额保护" },
};

function releaseAmount(value: number, tier: string) {
  const { multiple, floor } = releaseTerms[tier];
  return round1(Math.max(value * multiple, floor));
}

function setContractRelease(p, neg) {
  p.releaseClause = !!neg.releaseClause;
  delete p.releaseClauseUclOnly;
  if (!p.releaseClause) {
    delete p.releasePrice;
    return;
  }
  const tier = neg.releaseClauseTier || "standard";
  p.releasePrice = releaseAmount(p.market_value_m, tier);
  if (tier === "ucl") p.releaseClauseUclOnly = true;
}

function ensureReleasePrice(p) {
  if (!p || !p.releaseClause) return p && p.releasePrice;
  if (!(p.releasePrice > 0))
    p.releasePrice = releaseAmount(calcMarketValue(p), "standard");
  return p.releasePrice;
}

// S-03：总监级档案跨俱乐部保留；旧存档与手工构造的 career 都补齐字段。
function normalizeCareer(c) {
  if (!c || typeof c !== "object") c = {};
  if (typeof c.seasons !== "number") c.seasons = 0;
  if (typeof c.titles !== "number") c.titles = 0;
  if (c.bestRank === undefined) c.bestRank = null;
  if (!Array.isArray(c.clubs)) c.clubs = [];
  if (typeof c.reputation !== "number") c.reputation = 60;
  if (!Array.isArray(c.milestones)) c.milestones = [];
  if (!Array.isArray(c.formerNotable)) c.formerNotable = [];
  if (!Array.isArray(c.achievements)) c.achievements = [];
  return c;
}

/* ---------- 旧存档无缝升级：按 source_uid 将遗留英文人名同步刷新为中文 ---------- */
function localizeSavedNames(s) {
  const needsZh = (name: any) =>
    typeof name === "string" && /[A-Za-z]/.test(name) && !/[\u4e00-\u9fff]/.test(name);
  const syncObj = (obj: any) => {
    if (!obj || obj.source_uid == null || !needsZh(obj.name)) return;
    const zh = zhNameForUid(obj.source_uid);
    if (zh) obj.name = zh;
  };
  const syncKeyName = (obj: any, keyStr: any) => {
    if (!obj || !needsZh(obj.name) || typeof keyStr !== "string") return;
    const m = /^u:(\d+)$/.exec(keyStr) || /^(?:real|free)_(\d+)$/.exec(keyStr);
    if (!m) return;
    const zh = zhNameForUid(m[1]);
    if (zh) obj.name = zh;
  };
  (s.squad || []).forEach(syncObj);
  (s.loanedPlayers || []).forEach(syncObj);
  (s.dynamicTargets || []).forEach(syncObj);
  (s.world?.youth || []).forEach(syncObj);
  (s.world?.former || []).forEach(syncObj);
  syncObj(s.coach);
  (s.newgenCoaches || []).forEach(syncObj);
  if (s.staff && typeof s.staff === "object") {
    for (const st of Object.values(s.staff)) syncObj(st);
  }
  (s.staffMarket || []).forEach(syncObj);
  syncObj(s.youthProspect);
  (s.director?.intake || []).forEach(syncObj);
  syncObj(s.director?.intention);
  if (s.director?.estimates && typeof s.director.estimates === "object") {
    for (const est of Object.values<any>(s.director.estimates)) {
      syncKeyName(est, est?.key || est?.id);
    }
  }
  const sim = s.career?.sim;
  if (sim?.clubs && typeof sim.clubs === "object") {
    for (const c of Object.values<any>(sim.clubs)) {
      syncObj(c?.coach);
      (c?.arrivals || []).forEach(syncObj);
    }
  }
  if (sim?.heritage?.clubs && typeof sim.heritage.clubs === "object") {
    for (const hc of Object.values<any>(sim.heritage.clubs)) {
      if (hc?.people) {
        for (const [pk, person] of Object.entries<any>(hc.people)) {
          syncKeyName(person, pk);
        }
      }
      for (const ct of hc?.coaches || []) {
        if (ct?.id && needsZh(ct.name)) {
          const zh = zhNameForUid(ct.id);
          if (zh) ct.name = zh;
        }
      }
    }
  }
  if (Array.isArray(s.world?.promises)) {
    const byPid = new Map<string, any>(
      [...(s.squad || []), ...(s.loanedPlayers || [])].map((p: any) => [
        p.player_id,
        p,
      ]),
    );
    for (const q of s.world.promises) {
      if (!needsZh(q?.name)) continue;
      if (q.pid && byPid.has(q.pid)) q.name = byPid.get(q.pid).name;
      else if (q.coach_id && s.coach?.coach_id === q.coach_id)
        q.name = s.coach.name;
    }
  }
  if (s.deadlineBoard?.lines) {
    for (const line of s.deadlineBoard.lines) syncObj(line?.target);
  }
}

/* ---------- 旧存档无缝升级 v1.1 / v1.3 字段 ---------- */
function ensureStateV11(s) {
  if (!s) return s;
  if (typeof s.ap !== "number") s.ap = 2;
  if (typeof s.maxAp !== "number") s.maxAp = 2;
  if (!Array.isArray(s.delayedFlags)) s.delayedFlags = [];
  if (!s.eventCooldowns || typeof s.eventCooldowns !== "object")
    s.eventCooldowns = {};
  if (!Array.isArray(s.dynamicTargets)) s.dynamicTargets = [];
  if (!Array.isArray(s.pendingScoutTrips)) s.pendingScoutTrips = [];
  if (!Array.isArray(s.usedSourceUids)) s.usedSourceUids = [];
  if (!Array.isArray(s.loanedPlayers)) s.loanedPlayers = [];
  if (!Array.isArray(s.ledger)) s.ledger = [];
  if (!["calm", "normal", "drama"].includes(s.eventIntensity))
    s.eventIntensity = "normal";
  if (!s.mediaBuffs || typeof s.mediaBuffs !== "object")
    s.mediaBuffs = { saleBoost: 0, buyDiscount: 0 };
  if (!s.playerRenewalDiscount || typeof s.playerRenewalDiscount !== "object")
    s.playerRenewalDiscount = {};
  if (!s.boardReportHalf || typeof s.boardReportHalf !== "object")
    s.boardReportHalf = {};
  if (!s.apUsesThisRound || typeof s.apUsesThisRound !== "object")
    s.apUsesThisRound = {};
  if (typeof s.lastRoundEventCount !== "number")
    s.lastRoundEventCount = (s.inboxEvents || []).length;
  if (!s.career || typeof s.career !== "object")
    s.career = {
      seasons: 0,
      titles: 0,
      bestRank: null,
      clubs: [],
      reputation: 60,
    };
  normalizeCareer(s.career);
  ensureDirector(s);
  ensureDelegation(s);
  ensureLeverage(s);
  ensureRival(s);
  ensureV35(s);
  s.ownerArchetype = ownerArchetypeId(s);
  if (typeof s.ownerOutOfTargetStreak !== "number")
    s.ownerOutOfTargetStreak = 0;
  ensureEspionage(s);
  ensureAtmosphere(s);
  ensurePayables(s);
  for (const p of s.squad || []) {
    if (typeof p.injuredRounds !== "number") p.injuredRounds = 0;
    if (p.releaseClause) ensureReleasePrice(p);
  }
  if (typeof NEWGEN !== "undefined") NEWGEN.ensureState(s);
  ensureWorld(s);
  if (typeof s.world.archivedFactCount !== "number")
    s.world.archivedFactCount = 0;
  if (typeof s.world.archivedUpToSeq !== "number") s.world.archivedUpToSeq = 0;
  mergeLegacyEventCooldowns(s);
  ensureLeaguePowers(s);
  const firstMigration = !s.career.sim;
  initFootballWorld(s, true);
  migrateLoanPlayers(s);
  restoreNegotiationAuction(s);
  if (firstMigration && !s.scenario && !footballWorld(s).migrated)
    installDomesticYear(s);
  ensureCompetitions(s);
  localizeSavedNames(s);
  return s;
}

function setEventIntensity(s, mode) {
  if (!s) return { ok: false, message: "无存档。" };
  if (!["calm", "normal", "drama"].includes(mode))
    return { ok: false, message: "无效烈度档位。" };
  s.eventIntensity = mode;
  const meta = (typeof EVENT_INTENSITIES !== "undefined" &&
    EVENT_INTENSITIES.find((x) => x.id === mode)) || { label: mode };
  return { ok: true, message: `事件烈度已切换为「${meta.label}」` };
}

function stableUnitHash(str) {
  let h = 2166136261 >>> 0;
  const text = String(str || "");
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function reservePriceRange(s, t, lockedAsk) {
  if (!t)
    return {
      lo: 1,
      hi: 2,
      fairLo: 1,
      fairHi: 2,
      scaleMin: 0,
      scaleMax: 10,
      isOverpriced: false,
      scoutLv: 1,
    };
  const ask = lockedAsk != null ? lockedAsk : effectiveAskingFee(s, t);
  const scoutLv = clamp(
    (s && s.staff && s.staff.chief_scout && s.staff.chief_scout.level) || 1,
    1,
    3,
  );
  const bias = stableUnitHash(`${t.player_id}|${(s && s.season) || 1}`);
  const isOverpriced =
    scoutLv >= 2 &&
    !!t.is_kickback_trap &&
    t.fair_value_m > 0 &&
    ask >= t.fair_value_m * 1.2;
  const sp = scoutLv >= 3 ? 0.05 : scoutLv === 2 ? 0.11 : 0.19;
  const lo = round1(Math.max(1, ask * (1 - sp * (0.65 + bias * 0.7))));
  const hi = round1(Math.max(lo + 1, ask * (1 + sp * (1.35 - bias * 0.7))));
  const fsp = scoutLv >= 3 ? 0.06 : 0.12;
  const fairBase = t.fair_value_m || ask;
  const fairLo = round1(Math.max(1, fairBase * (1 - fsp)));
  const fairHi = round1(Math.max(fairLo + 1, fairBase * (1 + fsp * 0.7)));
  const scaleMin = Math.max(0, Math.floor(Math.min(lo, fairLo, ask) * 0.55));
  const scaleMax = Math.max(scaleMin + 10, Math.ceil(Math.max(hi, ask) * 1.28));
  return { lo, hi, fairLo, fairHi, scaleMin, scaleMax, isOverpriced, scoutLv };
}

/* ---------- 延迟伏笔链工具 ---------- */
function addDelayedFlag(s, flagId, delayTurns, probability, payload) {
  ensureStateV11(s);
  const existing = s.delayedFlags.find(
    (f) =>
      f.flagId === flagId &&
      (!payload ||
        !payload.pid ||
        (f.payload && f.payload.pid === payload.pid)),
  );
  if (existing) {
    existing.probability = Math.min(
      0.95,
      Math.max(existing.probability, probability),
    );
    return existing;
  }
  const flag = {
    flagId,
    originSeason: s.season || 1,
    originRound: s.round || 1,
    originLabel:
      (payload && payload.originLabel) ||
      (typeof FLAG_CAUSAL_TITLES !== "undefined" && FLAG_CAUSAL_TITLES[flagId]) ||
      "早前埋下的经营伏笔",
    triggerAfterTurn: absTurn(s) + Math.max(1, delayTurns || 2),
    probability: clamp(
      probability || 0.7,
      flagId === "injury_bomb" ? 0.03 : 0.1,
      0.95,
    ),
    payload: payload || {},
  };
  s.delayedFlags.push(flag);
  return flag;
}

/* ---------- 主帅钦点目标 & 有效要价（含冬窗抄底与媒体施压折让） ---------- */
function coachPinnedTargetId(s) {
  if (!s || !s.coach || powerStage(s) < 1) return null;
  const wk = currentWindowKey(s);
  const cached = s.director?.proposals;
  if (cached && cached.windowKey === wk && Array.isArray(cached.items)) {
    const prop = cached.items.find((x) => x.slot === "coach_pick");
    if (prop?.targetId) {
      if (s.market[prop.targetId]?.signed) return prop.targetId;
      if (prop.status === "rejected") return null;
      if (isTargetAvailable(s, prop.targetId)) return prop.targetId;
    }
  }
  const weakPos =
    typeof coachWishes === "function" ? coachWishes(s)?.weakPos || "" : "";
  const allFit = allMarketTargets(s).filter(
    (t) =>
      isTargetAvailable(s, t.player_id) &&
      fitsSystem(t, s.coach.tactic),
  );
  const willingFit = allFit.filter((t) => transferWillingness(s, t).allowed);
  const pool = willingFit.length ? willingFit : allFit;
  if (!pool.length) return null;
  const seed = `${s.clubId}|${wk}|${s.coach.coach_id || s.coach.name}`;
  const score = (t) =>
    Number(t.true_ability ?? t.ability ?? 65) +
    (weakPos && t.position === weakPos ? 16 : 0) +
    stableUnitHash(`${seed}|${t.player_id}`) * 14;
  const sorted = pool.slice().sort((a, b) => score(b) - score(a));
  return sorted[0] ? sorted[0].player_id : null;
}

function isReleaseClauseTarget(t) {
  return !!(t && (t.releaseClauseLocked || t.player_id === "mkt_05"));
}
function isWinterClearanceTarget(t) {
  return !!(t && (t.winterClearance || t.player_id === "mkt_04"));
}
function contractAskingFactor(s, p, sellerId?: string) {
  let factor = 1;
  const years = Number(p?.contract_years);
  // 合同年和次年折价已计入身价，卖方只对锁定年轻人的长约额外加价。
  if (years === 0) return 0;
  if (years >= 4 && Number(p?.age || 25) <= 24) factor *= 1.22;
  if (sellerId && CLUB_BY_ID[sellerId]) {
    const club = worldClub(s, sellerId);
    const marks = club?.marks || [];
    const lastMark = marks[marks.length - 1];
    const relegated =
      lastMark &&
      lastMark.rank &&
      openingDivisions[worldLeague(s, sellerId)] &&
      lastMark.rank > safeLeagueRank(openingDivisions[worldLeague(s, sellerId)].length);
    if ((club && club.cash < 5) || relegated) factor *= 0.85;
  }
  return round1(factor * 100) / 100;
}
function contractPricingLabel(s, t) {
  if (!t) return "";
  const tags: string[] = [];
  if (isReleaseClauseTarget(t)) tags.push("违约金一口价");
  if (s && s.round === 8 && isWinterClearanceTarget(t)) tags.push("冬窗清仓 65 折");
  const years = Number(t.contract_years);
  if (years === 1) tags.push("合同年折价");
  else if (years >= 4 && Number(t.age || 25) <= 24) tags.push("长约年轻核心溢价");
  if (t.marketReason) tags.push(t.marketReason);
  const sellerId = currentSeller(s, t);
  if (sellerId && CLUB_BY_ID[sellerId] && worldClub(s, sellerId).cash < 5)
    tags.push("卖方财政急售");
  return tags.join(" · ");
}

/* ---------- 卖方资产保护分层（T1 非卖核心 / T2 常规主力 / T3 可淘金窗口） ---------- */
function sellerProtectionTier(s, t) {
  if (!t || t.isFreeAgent) {
    return {
      tier: "T3" as const,
      label: "T3 · 自由身/可淘金",
      tagCls: "emerald",
      mult: 1,
      maxPatience: 3,
      allowLoan: false,
      allowInstallments: true,
      reason: "自由身免转会费窗口",
    };
  }
  const isCatalogMarket = String(t.player_id || "").startsWith("mkt_");
  const yearsLeft = Number(t.contract_years ?? 3);
  const ab = Number(t.true_ability ?? t.ability ?? 70);
  const pot = Number(t.potential ?? ab);
  const age = Number(t.age ?? 25);
  const isBargainReason = /合同年|清仓|挂牌|冗余|失宠|租/.test(
    String(t.marketReason || ""),
  );
  if (
    yearsLeft <= 1 ||
    isWinterClearanceTarget(t) ||
    isBargainReason ||
    t.isTransferListed ||
    t.marketCategory === "listed" ||
    t.marketCategory === "loan"
  ) {
    return {
      tier: "T3" as const,
      label: t.marketCategory === "loan" ? "T3 · 可租/淘金" : "T3 · 可淘金窗口",
      tagCls: "emerald",
      // 合同年折价已计入身价，冬窗清仓由 effectiveAskingFee 处理。
      mult: 1,
      maxPatience: 3,
      allowLoan: true,
      allowInstallments: !isReleaseClauseTarget(t),
      reason:
        t.marketCategory === "loan"
          ? "卖方开放外租练级，租借与买断条款友好"
          : yearsLeft <= 1
            ? "进入合同年，卖方急于止损变现"
            : "卖方有放人意愿，具备淘金空间",
    };
  }
  const sameWinMoved =
    typeof isWindowTransferred === "function" &&
    typeof marketPerson === "function" &&
    isWindowTransferred(s, marketPerson(t));
  if (sameWinMoved) {
    return {
      tier: "T2" as const,
      label: "T2 · 同窗仅纯租",
      tagCls: "royal",
      mult: 1,
      maxPatience: 3,
      allowLoan: !isLoanBlockedStar(t),
      allowInstallments: false,
      reason: "本转会窗已完成永久转会，同窗仅允许非超巨纯租借",
    };
  }
  const sellerId = typeof currentSeller === "function" ? currentSeller(s, t) : null;
  if (!isCatalogMarket && sellerId && CLUB_BY_ID[sellerId]) {
    const roster = worldRoster(s, sellerId).filter((x) => !x.retired);
    const sorted = roster.slice().sort((a, b) => (b.ability || 60) - (a.ability || 60));
    const top3Cut = sorted[Math.min(2, Math.max(0, sorted.length - 1))]?.ability ?? 80;
    const avgAb = sorted.length
      ? sorted.reduce((sum, x) => sum + (x.ability || 65), 0) / sorted.length
      : 68;
    const isTopCore = ab >= top3Cut && yearsLeft >= 2 && age < 32;
    const isCrownYouth = age <= 21 && pot >= 84 && yearsLeft >= 2;
    const recentlySigned =
      t.signedSeason != null && s && s.season - Number(t.signedSeason) <= 1 && age < 32;
    if (isTopCore || isCrownYouth || recentlySigned) {
      return {
        tier: "T1" as const,
        label: "T1 · 非卖核心",
        tagCls: "rose",
        mult: isReleaseClauseTarget(t) ? 1 : 1.65,
        maxPatience: 2,
        allowLoan: false,
        allowInstallments: false,
        reason: isCrownYouth
          ? "母队重点非卖青训，拒绝分期与外租"
          : "母队前 3 核心且长约在身，需高溢价强挖且不支持分期/租借",
      };
    }
    if (ab < avgAb - 3) {
      return {
        tier: "T3" as const,
        label: "T3 · 边缘可淘金",
        tagCls: "emerald",
        mult: 1,
        maxPatience: 3,
        allowLoan: true,
        allowInstallments: !isReleaseClauseTarget(t),
        reason: "在原队属边缘轮换，转会与租借门槛更友好",
      };
    }
  }
  return {
    tier: "T2" as const,
    label: "T2 · 常规主力",
    tagCls: "royal",
    mult: 1,
    maxPatience: 3,
    allowLoan: !isLoanBlockedStar(t),
    allowInstallments: !isReleaseClauseTarget(t),
    reason: "常规主力/轮换资产，可正常拉锯谈分期、二转或互换",
  };
}

function effectiveAskingFee(s, t) {
  if (!t) return 0;
  if (t.isFreeAgent || t.contract_years === 0) return 0;
  let fee = t.asking_fee_m;
  const sTier = sellerProtectionTier(s, t);
  if (sTier.mult !== 1) fee = round1(fee * sTier.mult);
  const tapEntry =
    typeof tappedDiscountEntry === "function" ? tappedDiscountEntry(s, t) : null;
  const tapDisc = tapEntry ? clamp(Number(tapEntry.rate) || 0, 0, 0.3) : 0;
  const relation = s?.director?.relations[t.source_club_name] || 0;
  if (relation <= -20 && (!tapEntry || tapEntry.preHostile))
    fee = round1(fee * 1.3);
  if (relation >= 20 && t.age <= 21) fee = round1(fee * 0.9);
  if (s && s.round === 8 && isWinterClearanceTarget(t)) fee = round1(fee * 0.65);
  if (tapDisc > 0) fee = round1(fee * (1 - tapDisc));
  if (s && s.mediaBuffs && s.mediaBuffs.buyDiscount > 0)
    fee = round1(fee * (1 - s.mediaBuffs.buyDiscount));
  return Math.max(1, fee);
}

/* ---------- 阵容评分：严格按策划案公式（排除雪藏与伤缺球员） ---------- */
function coachRejectsPlayer(s, p) {
  if (!s.coach) return false;
  if (
    s.director?.rival?.sabotagedPid === p.player_id &&
    (s.coach.relation || 0) < 68
  )
    return true;
  return s.coach.relation < 30 && p.origin && p.origin !== "squad";
}
function isPlayerOut(s, p, comp?: DisciplineBucket) {
  return (
    coachRejectsPlayer(s, p) ||
    !!p.careerStrike ||
    medicallyOut(p) ||
    isSuspended(s, p, comp ?? s?.matchComp ?? "league")
  );
}
function effectiveSquad(s) {
  const all = s.squad;
  const usable = all.filter((p) => !isPlayerOut(s, p));
  return usable.length ? usable : all;
}
function squadBase(s) {
  const arr = effectiveSquad(s)
    .map((p) => p.ability)
    .sort((a, b) => b - a)
    .slice(0, 6);
  if (!arr.length) return 0;
  return round1(arr.reduce((a, b) => a + b, 0) / arr.length);
}
function tacticFit(s) {
  if (!s.coach) return 0.5;
  if (!s.squad.length) return 0;
  let total = 0,
    fitW = 0;
  for (const p of s.squad) {
    const w = p.ability * (p.age <= 23 ? 1.15 : 1);
    total += w;
    if (fitsSystem(p, s.coach.tactic) && !isPlayerOut(s, p)) fitW += w;
  }
  return total > 0 ? fitW / total : 0;
}

function coachWishes(s) {
  if (!s.coach)
    return { fitPct: 0, weakPos: "门将", mismatched: [], recommended: [] };
  const fitPct = Math.round(tacticFit(s) * 100);
  const mismatched = s.squad.filter(
    (p) => !p.tactic_tags.includes(s.coach.tactic),
  );
  const sel = selectBestXI(s);
  const oopSlot = sel.slots.find((sl) => !sl.exact || !sl.playerId);
  const havePos = new Set(s.squad.map((p) => p.position));
  const missingPos = POSITIONS.find((pos) => !havePos.has(pos));
  const lowest = sel.xi.length
    ? sel.xi.slice().sort((a, b) => a.ability - b.ability)[0]
    : s.squad.slice().sort((a, b) => a.ability - b.ability)[0];
  const weakPos =
    (oopSlot && oopSlot.scoutPos) ||
    missingPos ||
    (lowest ? lowest.position : "中场");
  const recommended = allMarketTargets(s)
    .filter(
      (t) =>
        isTargetAvailable(s, t.player_id) &&
        t.tactic_tags.includes(s.coach.tactic),
    )
    .slice(0, 3);
  return { fitPct, weakPos, mismatched, recommended };
}

/* ---------- 事件选人器 ---------- */
function byAbilityDesc(a, b) {
  return b.ability - a.ability || (a.player_id < b.player_id ? -1 : 1);
}
function pickContractStar(s) {
  const cands = s.squad
    .filter(
      (p) =>
        hasContractYear(p) || (p.traits || []).some((t) => t.includes("续约")),
    )
    .sort(byAbilityDesc);
  return cands[0] || null;
}
function pickStrikePlayer(s) {
  const rejected = s.squad
    .filter((p) => coachRejectsPlayer(s, p))
    .sort(byAbilityDesc);
  if (rejected.length) return rejected[0];
  const keys = [
    "易闹情绪",
    "合同年逼宫风险",
    "续约博弈",
    "偶发纪律问题",
    "高薪包袱",
  ];
  const cands = s.squad
    .filter((p) =>
      (p.traits || []).some((t) => keys.some((k) => t.includes(k))),
    )
    .sort(byAbilityDesc);
  return cands[0] || null;
}
function pickVeteran(s) {
  const cands = s.squad
    .filter((p) => p.age >= 32)
    .sort((a, b) => b.age - a.age || byAbilityDesc(a, b));
  return cands[0] || null;
}
function pickKeyMid(s) {
  const cands = s.squad
    .filter((p) => /中场|后腰/.test(p.position))
    .sort(byAbilityDesc);
  return cands[0] || s.squad.slice().sort(byAbilityDesc)[0] || null;
}
function pickBestStar(s) {
  return s.squad.slice().sort(byAbilityDesc)[0] || null;
}

/* ---------- 指标快照与差值 ---------- */
function metrics(s) {
  if (!s) return {};
  return {
    trust: round1(s.trust),
    relation: s.coach ? round1(s.coach.relation) : null,
    power: s.coach ? round1(s.coach.power) : null,
    locker: round1(s.lockerRoom),
    cash: round1(s.cash),
    usable: round1(usableCash(s)),
    ffp: round1(s.ffpMargin),
    base: round1(squadBase(s)),
    fit: round1(tacticFit(s) * 100),
    rating: round1(teamPower(s)),
    wage: round1(totalWage(s)),
    rank: s.rank || null,
    stage: powerStage(s),
  };
}
function diffMetrics(before, after) {
  const out = [];
  if (!before || !after) return out;
  for (const k of [
    "cash",
    "ffp",
    "trust",
    "relation",
    "power",
    "locker",
    "fit",
    "rating",
    "wage",
  ]) {
    if (before[k] == null || after[k] == null) continue;
    const d = round1(after[k] - before[k]);
    if (Math.abs(d) >= 0.05)
      out.push({ key: k, delta: d, from: before[k], to: after[k] });
  }
  if (before.rank != null && after.rank != null && before.rank !== after.rank) {
    out.push({
      key: "rank",
      delta: before.rank - after.rank,
      from: before.rank,
      to: after.rank,
    });
  }
  if (
    before.stage != null &&
    after.stage != null &&
    before.stage !== after.stage
  ) {
    out.push({
      key: "stage",
      delta: after.stage - before.stage,
      from: before.stage,
      to: after.stage,
    });
  }
  return out;
}

// 只在本地业务已完成的节点调用。普通新闻、传闻和模型点评不能反写为事实。
function recordClubNews(s, category: string, kind, tag, title, text, tone) {
  addNews(s, kind, tag, title, text, tone);
  // 离任球队也会结清旧账，其后台账套没有当前总监的记忆库。
  if (!s.world) return;
  const milestone = category === "教练" || tag === "收购决定";
  remember(s, [tag, title, text].join(" · "), null, category, undefined, milestone);
}

/* ---------- 新闻日志 ---------- */
function addNews(s, kind, tag, title, text, tone) {
  s.newsSeq = (s.newsSeq || 0) + 1;
  s.news.push({
    id: s.newsSeq,
    season: s.season,
    round: s.round,
    kind: kind || "info",
    tag: tag || "俱乐部",
    title,
    text,
    tone: tone || "neutral",
  });
  if (s.news.length > 260) s.news.splice(0, s.news.length - 260);
}

/* ---------- 新游戏（T1 默认携带现有未到期赞助，不卡推进！） ---------- */
function freshSeasonStats() {
  return { bought: 0, sold: 0 };
}
function newGame(
  clubId: string,
  career?: {
    seasons: number;
    titles: number;
    bestRank: number;
    clubs: string[];
    reputation?: number;
    milestones?: any[];
    formerNotable?: any[];
    achievements?: string[];
  },
  history?: any[],
  opening?:
    CareerOptions | { mode: "scenario"; story: (typeof SCENARIOS)[number] },
) {
  const c = CLUB_BY_ID[clubId];
  if (!c) throw new Error("未知俱乐部: " + clubId);
  const squad = c.core_squad.map((p) => ({
    ...copy(p),
    origin: "squad",
    signedSeason: 0,
    sellOnPercent: 0,
    releaseClause: false,
    bonusClause: false,
    bonusAmount: 0,
    hiddenInjury: false,
    injuryRevealed: false,
    injuredRounds: 0,
    fitness: 100,
    sharpness: 100,
  }));
  const coreWages = c.core_squad.reduce((a, p) => a + p.wage_k, 0);
  const car = normalizeCareer(
    career
      ? copy(career)
      : { seasons: 0, titles: 0, bestRank: null, clubs: [], reputation: 60 },
  );
  if (!car.clubs.includes(c.display_name)) car.clubs.push(c.display_name);
  const dealM = c.finance.sponsor_deal_m;
  const defaultSponsor = {
    id: "existing",
    name: `${c.display_name}原胸前赞助（存续期）`,
    amount: dealM,
    upfront: round1(dealM * 0.55),
    tailAmount: round1(dealM * 0.45),
    risk: 0,
    collapseAt: null,
    collapsed: false,
    tailPaid: false,
    isExisting: true,
    yearsLeft: 1,
    signedSeason: 1,
  };
  const s: any = {
    v: 6,
    clubId: c.club_id,
    clubName: c.display_name,
    league: c.league,
    difficulty: c.difficulty,
    archetype: c.archetype_hint,
    ownerArchetype: ownerArchetypeId(c.club_id),
    ownerOutOfTargetStreak: 0,
    ownerInterventionSeason: null,
    scenario: null,
    scenarioProgress: null,
    scenarioResult: null,
    cupRun: null,
    deadlineBoard: null,
    bosmanSeason: 0,
    bosmanTargets: [],
    pendingBosman: [],
    season: car.sim?.year ?? 1,
    round: car.sim?.turn ?? 1,
    ap: 2,
    maxAp: 2,
    trust: c.board.initial_trust,
    lockerRoom: c.locker_room_stability,
    cash: c.finance.transfer_budget_m,
    wageBase: Math.max(0, round1(c.finance.current_wage_k - coreWages)),
    wageCap: c.finance.wage_cap_k,
    ffpMargin: c.finance.ffp_margin_m,
    board: copy(c.board),
    coach: copy(c.current_coach),
    squad,
    staff: copy(c.staff),
    sponsor: defaultSponsor,
    market: initMarketState(),
    dynamicTargets: [],
    pendingScoutTrips: [],
    usedSourceUids: [],
    scoutSeq: 0,
    loanedPlayers: [],
    ledger: [],
    eventIntensity: "normal",
    negotiation: null,
    negotiations: [],
    listing: null,
    listings: [],
    windowKey: null,
    inboxEvents: [],
    news: [],
    newsSeq: 0,
    eventSeq: 0,
    eventCooldowns: {},
    delayedFlags: [],
    lastRoundEventCount: 0,
    mediaBuffs: { saleBoost: 0, buyDiscount: 0 },
    playerRenewalDiscount: {},
    boardReportHalf: {},
    apUsesThisRound: {},
    lastSigning: null,
    lastOpponent: null,
    seasonStats: freshSeasonStats(),
    history: history ? copy(history) : [],
    lastWindow: null,
    rank: null,
    streak: { lossStreak: 0, unbeaten: 0 },
    roundResults: null,
    simMods: { boost: 0, penalty: 0 },
    counterUses: {},
    domino: { active: false, ticks: 0, sinceRound: null },
    bet: null,
    pledge: null,
    backedCoach: null,
    coachExtendedThisSeason: false,
    youthProspect: null,
    youthSeq: 0,
    betSeq: 0,
    receivables: [],
    payables: [],
    leversUsed: {},
    fanMood: "neutral",
    saleBlocked: {},
    pointsDeducted: 0,
    audit: null,
    gameOver: null,
    career: car,
    chatLog: [],
    aiBonusUsedRound: null,
  };
  // 仅为新生成的教练冻结偏好，返聘恢复的旧教练沿用原档。
  freezeCoachFormations(s.coach);
  buildLeague(s);
  NEWGEN.initNewGame(s);
  ensureWorld(s, true);
  // 返聘时先恢复队属及合同，再生成青训和首轮事件。
  ensureDirector(s);
  const returning = !!car.director.clubs[clubId];
  const resumedSeason = restoreClubObligations(s);
  initFootballWorld(s);
  // 在首次招新、董事会发信前确定开局规则，避免沿用普通档目标。
  if (opening?.mode === "scenario") {
    // 杯赛仍按原俱乐部情况初始化，剧本只覆盖董事会考核。
    initCupRun(s);
    setupScenario(s, opening.story);
  } else {
    setupCareerMode(s, opening);
  }
  if (career && car.sim) {
    assumeWorldClub(s, returning);
    restoreLeagueStats(s);
  }
  if (!s.scenario) {
    installDomesticYear(s);
    if (career) {
      s.board.owner_style = ownerArchetype(s).name;
      if (!resumedSeason) initCupRun(s);
      startTenureAccounts(s);
    }
  }
  // 即使本届候选已全部处理，返聘也不能再生成一届。
  if (!resumedSeason) recruitBatch(s);
  // 中途接任时该回合的比赛已经完成，不能再踢一次。
  if (s.round === 1) beginRound(s);
  else {
    s.ap = s.maxAp;
    ensureStateV11(s);
    s.director.started = absTurn(s);
    beginOperations(s);
    if ([4, 8].includes(s.round)) generateDeadlineBoard(s);
    addNews(
      s,
      "board",
      "接任",
      seasonDirectiveTitle(s),
      "本季沿用现有排名和阵容。",
      "info",
    );
  }
  return s;
}

function pushTurnRecap(s, text: string) {
  if (!s || !text) return;
  ensureDirector(s);
  const rec = s.director.turnRecap;
  const targetRound = s.round;
  if (!rec || rec.round !== targetRound) {
    s.director.turnRecap = { round: targetRound, items: [text] };
  } else if (!rec.items.includes(text)) {
    rec.items.push(text);
  }
}

/* ---------- 夺权与危机检测 ---------- */
function syncDominion(s) {
  const stage = powerStage(s);
  if (stage === 3) {
    if (!s.domino || !s.domino.active) {
      s.domino = { active: true, ticks: 0, sinceRound: s.round };
      if (s.coach)
        addNews(
          s,
          "coach",
          "夺权危机",
          `${s.coach.name} 全面夺权！`,
          `话语权达到 ${Math.round(s.coach.power)}，自主买人权被冻结；3 回合内必须压回 90 以下！`,
          "danger",
        );
    }
  } else if (s.domino && s.domino.active) {
    s.domino = { active: false, ticks: 0, sinceRound: null };
    addNews(
      s,
      "coach",
      "权力回收",
      "全面夺权警报解除",
      `主帅话语权回落至 ${Math.round(s.coach ? s.coach.power : 0)}，你重新夺回转会话语权。`,
      "good",
    );
  }
}
function emergencySackUnlocked(s) {
  return (
    s.round >= 5 &&
    s.round <= 10 &&
    !!s.rank &&
    s.rank >= s.board.sack_trigger_rank &&
    !!s.coach &&
    !s.gameOver
  );
}
function nextMatchRound(s) {
  for (let r = s.round + 1; r <= 11; r++)
    if (ROUND_INFO[r] && ROUND_INFO[r].matches) return r;
  return null;
}
function ensureWindow(s) {
  if (!isWindowOpen(s)) return;
  const key = currentWindowKey(s);
  if (s.windowKey === key) return;
  s.windowKey = key;
  for (const t of allMarketTargets(s)) {
    const m = s.market[t.player_id];
    if (!m || m.signed || m.gone) continue;
    m.clubPatience = t.club_patience;
    m.agentPatience = t.agent_patience;
    m.blacklistWindow = null;
  }
  s.saleBlocked = {};
  addNews(
    s,
    "transfer",
    "转会窗",
    s.round === 8 ? "冬季转会窗开启" : "夏季转会窗开启",
    s.round === 8
      ? "仅此一轮的冬窗：抄底半年合同目标、签下球探挖宝新星或卖人平 FFP。"
      : "夏窗交易通道开放，可进行 FM 式买人、挂牌出售与核心续约。",
    "info",
  );
}

/* ---------- 条件权重导演系统：每回合动态触发 0–2 个随机事件 + 伏笔引爆 ---------- */
function calcTension(s) {
  let score = 0;
  if (s.streak.lossStreak >= 2) score += 26;
  if (s.streak.lossStreak >= 3) score += 16;
  if (s.ffpMargin <= 12) score += 22;
  if (s.ffpMargin < 0) score += 18;
  if (s.coach && s.coach.power >= 60) score += 22;
  if (s.coach && s.coach.power >= 75) score += 15;
  if (s.lockerRoom < 65) score += 18;
  if (s.lockerRoom < 45) score += 15;
  if (s.rank && s.rank > s.board.target_max_rank + 2) score += 20;
  const cyCount = s.squad.filter((p) => hasContractYear(p)).length;
  if (cyCount >= 2) score += 10;
  return clamp(score, 0, 100);
}

function pushEventInstance(s, ev, out, isFlag) {
  noteStory(s, ev, out.args || {});
  s.eventSeq = (s.eventSeq || 0) + 1;
  s.inboxEvents.push({
    uid: (isFlag ? "flev" : "ev") + s.season + "_" + s.eventSeq,
    eventId: ev.id,
    no: ev.no,
    tag: ev.tag,
    isFlag: !!isFlag,
    title: out.title || ev.title,
    text: out.text,
    args: out.args || {},
    options: ev.options.map((o) => ({
      label:
        typeof o.label === "function" ? o.label(s, out.args || {}) : o.label,
      hint:
        typeof o.hint === "function" ? o.hint(s, out.args || {}) : o.hint || "",
    })),
  });
}

// S-02：旧档的 eventCooldowns 只做一次兼容读取，合并到 world.history 后不再双写。
function mergeLegacyEventCooldowns(s) {
  const legacy = s.eventCooldowns;
  if (!legacy || typeof legacy !== "object") return;
  const keys = Object.keys(legacy);
  if (!keys.length) return;
  const h = s.world.history;
  for (const id of keys) {
    const until = Number(legacy[id]);
    const ev = EVENTS_DATA.find((e) => e.id === id);
    if (!ev || !Number.isFinite(until) || until <= 0) continue;
    const last = until - clamp(ev.cooldown || 9, 6, 12);
    const prev = Number(h[id]);
    h[id] = Math.max(Number.isFinite(prev) ? prev : -Infinity, last);
  }
  s.eventCooldowns = {};
}

function spawnEvents(s) {
  ensureStateV11(s);
  const quietLastRound = s.lastRoundEventCount === 0;
  s.lastRoundEventCount = 0;
  if (s.round < 2 || s.round > 11) return;

  deliverRecruitmentConflict(s);
  const cur = absTurn(s);
  let spawned = s.inboxEvents.filter(
    (e) => e.eventId === "__business__" || e.eventId === "__route__",
  ).length;

  // 必发危机优先，深度模式的原创事件单独占一个位置。
  const tension = calcTension(s);
  const isCalm =
    tension < 26 &&
    s.lockerRoom >= 68 &&
    s.ffpMargin > 12 &&
    (!s.rank || s.rank <= s.board.target_max_rank + 1);
  const roll = rng();
  const intensity = s.eventIntensity || "normal";
  let targetCount = 1;
  if (intensity === "calm") {
    if (isCalm) targetCount = roll < 0.45 ? 0 : roll < 0.88 ? 1 : 2;
    else if (tension < 55) targetCount = roll < 0.25 ? 0 : roll < 0.82 ? 1 : 2;
    else targetCount = roll < 0.12 ? 0 : roll < 0.68 ? 1 : 2;
    if (quietLastRound && !targetCount && roll >= 0.12) targetCount = 1;
  } else if (intensity === "drama") {
    targetCount = tension >= 55 ? (roll < 0.4 ? 2 : 3) : (roll < 0.3 ? 1 : 2);
  } else {
    // 降低空转回合概率，提高随机事件密度与趣味性
    if (isCalm) {
      targetCount = roll < 0.05 ? 0 : roll < 0.58 ? 1 : 2;
    } else if (tension < 55) {
      targetCount = roll < 0.06 ? 0 : roll < 0.55 ? 1 : 2;
    } else {
      targetCount = roll < 0.25 ? 1 : 2;
    }
  }

  // 必发危机事件（赞助暴雷 / 严重 FFP 突袭）无视 0 事件平静骰
  const eligible = [];
  const profile = clubEventProfile(s);
  for (const ev of EVENTS_DATA) {
    if (ev.category === "flag") continue;
    if (!ev.rounds.includes(s.round)) continue;
    // 财政危机按赛季登记一次。剧情冷却只限制发卡，不得跳过经营后果。
    const financial = ev.no === 13 || ev.no === 14;
    if (
      financial
        ? s.world.crisisSeason?.[ev.id] === s.season
        : !eligibleStory(s, ev)
    )
      continue;
    const factor = eventProfileFactor(profile, ev);
    if (!factor || !ev.when(s)) continue;
    const w = Math.max(1, typeof ev.weight === "function" ? ev.weight(s) : 10);
    eligible.push({
      ev,
      financial,
      w: w * factor,
      group: eventPool(ev),
      prio: ev.priority || 0,
    });
  }

  const mustFire = eligible
    .filter((x) => x.prio >= 15)
    .sort((a, b) => b.prio - a.prio);
  for (const item of mustFire) {
    const { financial } = item;
    if (financial) (s.world.crisisSeason ??= {})[item.ev.id] = s.season;
    const cooling = !eligibleStory(s, item.ev);
    if (spawned >= 2 || cooling) {
      // 已满额或处于去重窗口时，必要财务处置仍需落账。
      const before = s.cash;
      const crisis = item.ev.build(s);
      const result = item.ev.options.at(-1).resolve(s, crisis.args);
      // 赞助暴雷的紧急注资会提升主帅权力，本轮即触发夺权预警。
      if (item.ev.no === 13) syncDominion(s);
      if (s.cash !== before)
        recordLedger(s, item.ev.title, round1(s.cash - before));
      const reason = cooling ? "剧情冷却" : "待办已满";
      remember(
        s,
        item.ev.title + " · " + reason + " · " + result.text,
        null,
        "财政",
      );
      addNews(s, "finance", item.ev.tag, item.ev.title, result.text, "warn");
      if (!financial) noteStory(s, item.ev, crisis.args || {});
      continue;
    }
    const out = item.ev.build(s);
    if (!out) continue;
    pushEventInstance(s, item.ev, out, false);
    spawned++;
  }

  // 危机优先分配卡位，到期分支保留独立冷却。
  spawned += dueStories(s, 2 - spawned);

  // 1) 优先检定延迟伏笔链（蝴蝶效应）
  const remainFlags = [];
  for (const fl of s.delayedFlags) {
    if (cur < fl.triggerAfterTurn) {
      remainFlags.push(fl);
      continue;
    }
    // 旧伤和罢训只针对原球员。离队后不能把后果转嫁给新核心。
    if (
      ["injury_bomb", "unhappy_star"].includes(fl.flagId) &&
      fl.payload?.pid &&
      !findPlayer(s, fl.payload.pid)
    )
      continue;
    if (resolveDirectorFlag(s, fl)) continue;
    if (spawned >= 2) {
      remainFlags.push(fl);
      continue;
    }
    if (rng() < fl.probability) {
      const evDef = EVENTS_DATA.find((e) => e.id === "flag_" + fl.flagId);
      if (evDef) {
        const out = evDef.build(s, fl.payload || {});
        if (out && out.text && eligibleStory(s, evDef, out.args?.pid)) {
          pushEventInstance(s, evDef, out, true);
          if (typeof recordCausalEcho === "function") {
            recordCausalEcho(s, {
              originSeason: fl.originSeason || s.season,
              originRound: fl.originRound || Math.max(1, s.round - 2),
              originLabel: fl.originLabel || FLAG_CAUSAL_TITLES[fl.flagId] || "早前埋下的伏笔",
              outcomeTitle: (out as any).title || evDef.title || "蝴蝶效应引爆",
              impactText: String(out.text || "").slice(0, 60),
              tone: evDef.tag === "利好" ? "good" : "warn",
            });
          }
          spawned++;
          continue; // 消耗该伏笔
        }
      }
    }
    // 若未引爆但只过 1 回合，保留 1 回合再检定一次，超时则自然消散
    if (cur <= fl.triggerAfterTurn + 1) remainFlags.push(fl);
  }
  s.delayedFlags = remainFlags;
  if (s.world.candidate) {
    const extra = s.world.candidateDeep;
    if (extra || spawned < targetCount) {
      const attached = attachEvent(s, s.world.candidate);
      logAiDispatch(s, "原创事件", attached ? "accepted" : "rejected",
        attached ? s.world.candidate.title : "人物、动作或剧情冷却已变化");
      if (attached) {
        spawned++;
        if (extra) targetCount++;
      }
    }
    delete s.world.candidate;
    delete s.world.candidateDeep;
  }
  // 3) 条件加权无放回随机抽取至 targetCount
  const pool = eligible.filter(
    (x) =>
      x.prio < 15 &&
      (!seriousRound(s) || ![18, 19, 21, 22, 24, 25, 26, 27].includes(x.ev.no)),
  );
  // 池大小以该回合真正满足条件的候选为准，按主题分别统计。
  const sizes = { common: 0, club: 0, league: 0, owner: 0 };
  for (const item of pool) sizes[item.group]++;
  while (spawned < targetCount && pool.length > 0) {
    // 第一张卡落地后立刻重算同类权重，避免本轮第二张沿用旧的标签记录。
    const weights = pool.map(x => x.w * storyWeight(s, x.ev, sizes[x.group]));
    const sumW = weights.reduce((acc, w) => acc + w, 0);
    let r = rng() * sumW;
    let pickIdx = 0;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        pickIdx = i;
        break;
      }
    }
    const chosen = pool.splice(pickIdx, 1)[0];
    const out = chosen.ev.build(s);
    if (!out) continue;
    // 防止同回合两张事件卡指向同一名球员引发冲突
    const pid = out.args && out.args.pid;
    if (
      !eligibleStory(s, chosen.ev, pid) ||
      (chosen.ev.no === 12 && s.inboxEvents.some((e) => e.no === 14))
    )
      continue;
    pushEventInstance(s, chosen.ev, out, false);
    spawned++;
  }

  s.lastRoundEventCount = spawned;
}

/* ---------- 动态注入自定义 AI 事件 ---------- */
function injectCustomEvent(s, spec) {
  if (!s || s.gameOver || s.round === 12)
    return { ok: false, message: "当前阶段无法注入突发事件。" };
  if (
    !spec ||
    !spec.title ||
    !spec.text ||
    !Array.isArray(spec.options) ||
    spec.options.length < 2
  ) {
    return { ok: false, message: "事件格式不完整。" };
  }
  s.eventSeq = (s.eventSeq || 0) + 1;
  const sanitized = {
    uid: "aiev" + s.eventSeq,
    eventId: "__custom__",
    no: 99,
    tag: String(spec.tag || "AI 突发").slice(0, 8),
    title: String(spec.title).slice(0, 32),
    text: String(spec.text).slice(0, 260),
    isAI: true,
    args: {},
    options: spec.options.slice(0, 3).map((o) => ({
      label: String(o.label || "执行方案").slice(0, 36),
      hint: String(o.hint || "").slice(0, 72),
      outcome: String(o.outcome || "决定已落实。").slice(0, 160),
      tone: ["good", "warn", "bad", "neutral"].includes(o.tone)
        ? o.tone
        : "neutral",
      effects: {
        trust: clamp(Number(o.effects && o.effects.trust) || 0, -15, 15),
        relation: clamp(Number(o.effects && o.effects.relation) || 0, -15, 15),
        power: clamp(Number(o.effects && o.effects.power) || 0, -15, 15),
        locker: clamp(Number(o.effects && o.effects.locker) || 0, -15, 15),
        cash: clamp(round1(Number(o.effects && o.effects.cash) || 0), -20, 20),
        ffp: clamp(round1(Number(o.effects && o.effects.ffp) || 0), -15, 15),
        boost: clamp(Number(o.effects && o.effects.boost) || 0, -5, 5),
      },
    })),
  };
  s.inboxEvents.unshift(sanitized);
  s.aiBonusUsedRound = s.round;
  return {
    ok: true,
    uid: sanitized.uid,
    message: `突发事件「${sanitized.title}」已送达收件箱！`,
  };
}

/* ---------- 回合开始 ---------- */
function seasonDirectiveTitle(s) {
  return (
    `S${s.season} 赛季定调：${s.board.goal_label} · ${ownerDirective(s)}` +
    (s.board.plan ? " · " + s.board.plan : "")
  );
}

function beginRound(s) {
  ensureStateV11(s);
  // 防止加载同一回合重复发款、发卡和恢复 AP。
  if (s.director.started === absTurn(s)) return;
  s.director.started = absTurn(s);
  footballWorld(s).turn = s.round;
  advanceDirectorPosts(s);
  beginOperations(s);
  planFootballRound(s);
  if (!s.scenario && !footballWorld(s).migrated)
    worldOnce(s, "market", () => autonomousMarket(s));
  deliverSeniorReports(s);
  s.ap = s.maxAp;
  s.counterUses = {};
  s.apUsesThisRound = {};
  runAutoDelegation(s);
  resolveScoutTrips(s);
  careerRound(s);
  playerCareerRound(s);

  if (s.round === 12) {
    addNews(
      s,
      "board",
      "赛季末评估",
      "赛季末五维评估与财报复盘开启",
      "董事会正在从竞技成绩、财务健康、青训产出、信任与球迷满意度全面复盘本季表现。",
      "info",
    );
    if (!s.gameOver) settleSeasonTransferBets(s);
    runAudit(s);
    if (shouldTriggerAnnualInquiry(s)) {
      initAnnualHearing(s);
    } else if (!s.gameOver) {
      resetSeasonLeverage(s);
    }
    return;
  }

  if (s.round === 9 && s.director.tour?.star) tourRevenue(s, 2, "海外球衣收入");
  if (ROUND_INFO[s.round].matches && s.world.specialist?.until >= absTurn(s)) s.simMods.boost += 1;
  continueMatchDay(s);
}

// 同一赛段允许多轮联赛、国内杯赛与两次欧战。挂起时不提前恢复、发新闻或生成下一轮事件。
function continueMatchDay(s) {
  const day = s.matchDay;
  const info = ROUND_INFO[s.round];
  if (info.matches && !day?.leagueDone) {
    simulateWindow(s);
    if (s.liveMatch) return;
    if (!s.scenario) startDomesticRound(s);
    recordParticipation(s);
    if (day) day.leagueDone = true;
  }
  if (!s.gameOver && s.round >= 5) {
    const stages = s.round === 9 ? 2 : 1;
    for (let i = day?.cupPass ?? 0; i < stages; i++) {
      tickCupRound(s);
      if (s.liveMatch) return;
      if (day) day.cupPass = i + 1;
    }
    if (s.round === 9) youthDay(s);
  }
  if (info.matches) {
    finishWindowHealth(s);
    if (!s.scenario) recoverWorldPlayers(s);
  }
  reviewMidseasonCoaches(s);
  if ([1, 3, 4, 8].includes(s.round)) registerPendingBuyouts(s);
  if (!s.gameOver && [3, 4, 8].includes(s.round)) {
    refreshWindowMarket(s);
    generateIncomingOffers(s);
  }
  if (s.round === 8) arrivePendingBosman(s);
  if (!s.gameOver && [4, 8].includes(s.round)) generateDeadlineBoard(s);
  if (!s.gameOver && s.round === 8) generateBosmanTargets(s);
  if (!s.gameOver) tickEspionageRound(s);
  if (!s.gameOver) networkRound(s);
  if (!s.gameOver) tickV35Round(s);

  if (s.round === 1) {
    // 原有赞助只允许在 T09 尾款结算前更换一次。
    const sponsorNotice = s.sponsor
      ? `胸前赞助继续生效，尾款 €${s.sponsor.tailAmount}M 将在 T09 结算。可在 T09 前到「经营 → 商业」更换一次赞助商。`
      : "胸前赞助已到期，请到「经营 → 商业」签署新赛季赞助合同。";
    addNews(
      s,
      "board",
      "董事会",
      seasonDirectiveTitle(s),
      `老板风格「${s.board.owner_style}」。${sponsorNotice}`,
      "info",
    );
    if (s.youthProspect) {
      addNews(
        s,
        "youth",
        "青训营",
        `青训新星 ${s.youthProspect.name} 冒头`,
        `${s.youthProspect.position}，${s.youthProspect.age}岁，${s.youthProspect.potential_range ? "潜力评估" : "潜力"} ${prospectPotentialText(s.youthProspect)}，可在「青训 → 青训营」安排留队或提拔。`,
        "good",
      );
    }
  }
  if (s.round === 2 && s.coach) {
    const w = coachWishes(s);
    addNews(
      s,
      "coach",
      "战术参考",
      `${s.coach.name} 提交备战清单`,
      `主打「${s.coach.tactic}」，当前契合度 ${w.fitPct}%，建议补强「${w.weakPos}」。无需打卡确认，可自由使用 AP 或推进至夏窗。`,
      "info",
    );
  }
  if ([3, 4, 8].includes(s.round)) ensureWindow(s);

  if (s.round === 7) {
    if (s.staff.medical.level === 1 && rng() < 0.55) {
      s.simMods.penalty = (s.simMods.penalty || 0) + 3;
      s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
      addNews(
        s,
        "medical",
        "魔鬼赛程",
        "圣诞密集赛程爆发拉伤潮",
        `${s.staff.medical.name}（Lv.1）恢复方案滞后，下阶段战力 −3！`,
        "bad",
      );
    } else if (s.staff.medical.level >= 3) {
      s.simMods.boost = (s.simMods.boost || 0) + 2;
      addNews(
        s,
        "medical",
        "魔鬼赛程",
        "顶级医疗组护航圣诞赛程",
        `${s.staff.medical.name}（Lv.3）精准轮换负荷，全队零伤病，战力 +2！`,
        "good",
      );
    }
    if (s.staff.cfo.level >= 2 && s.ffpMargin <= 12) {
      addNews(
        s,
        "finance",
        "FFP 预警",
        "财务主管提前发出 FFP 预警",
        `当前 FFP 余量仅 €${round1(s.ffpMargin)}M，建议冬窗套现或用董事会汇报争取容忍度！`,
        "warn",
      );
    }
  }

  // T9 赞助尾款结算（若未暴雷）
  const tail = paySponsorTail(s, s.sponsor, s);
  if (tail > 0) {
    recordClubNews(s, "财政",
      "finance",
      "赞助尾款",
      `胸前赞助尾款 €${tail}M 顺利到账`,
      `${s.sponsor.name} 如约结清下半程尾款，现金 +€${tail}M。`,
      "good",
    );
  }

  // 主帅长期雪藏新援可能埋下 unhappy_star 伏笔
  if (s.coach && s.coach.relation < 30 && s.round >= 5) {
    const benched = s.squad.find(
      (p) => coachRejectsPlayer(s, p) && p.role_promise === "绝对核心",
    );
    if (benched)
      addDelayedFlag(s, "unhappy_star", 2, 0.72, {
        pid: benched.player_id,
        playerName: benched.name,
        reason: "违背绝对核心定位承诺遭长期雪藏",
      });
  }

  if (s.round === 1 && s.director.probationSeason === s.season) {
    grantLeverage(s, "debt_owed", {
      title: "戴罪立功军令状",
      summary: `上季听证会惊险留任，本季须完成「${s.board.goal_label}」，否则终审面临重罚。`,
      target: "owner",
    });
  }
  checkAutoSettleDebts(s);
  syncDominion(s);
  spawnEvents(s);
  ownerBeginRoundHook(s);
  tickFactionPolitics(s);
  tickRivalCoachRound(s);
  if (s.round === 2) planNextCoachIntent(s);
  buildWorldBriefing(s);
  maybeTriggerPressConference(s);
  checkFailures(s);
  checkCrisisHearing(s);
}

function evaluatePostMatch(s) {
  if (s.bet && s.bet.active) {
    s.bet = null;
    if (s.coach) {
      if (s.rank <= s.board.target_max_rank) {
        s.coach.power = clamp(s.coach.power + 12, 0, 100);
        s.trust = clamp(s.trust - 5, 0, 100);
        addNews(
          s,
          "coach",
          "对赌反噬",
          "主帅赢下战绩对赌！",
          `球队杀回第 ${s.rank} 名，主帅借势话语权 +12，信任 −5。`,
          "danger",
        );
      } else {
        const nm = s.coach.name;
        setInterimCoach(s);
        addNews(
          s,
          "coach",
          "对赌成功",
          `对赌条款生效：${nm} 免费下课！`,
          "未达目标区，主帅无偿解约，话语权清零！",
          "good",
        );
      }
    }
  }
  if (s.pledge && s.round >= s.pledge.dueRound) {
    const pledge = s.pledge;
    s.pledge = null;
    if (s.rank > pledge.target) {
      s.trust = clamp(s.trust - 20, 0, 100);
      addNews(
        s,
        "board",
        "军令状",
        "军令状落空：老板震怒！",
        `当前第 ${s.rank} 名未达第 ${pledge.target} 承诺，信任 −20。`,
        "danger",
      );
    } else {
      s.trust = clamp(s.trust + 6, 0, 100);
      addNews(
        s,
        "board",
        "军令状",
        "军令状兑现！",
        `球队重返第 ${s.rank} 名，完美履约，信任 +6！`,
        "good",
      );
    }
  }
  if (s.backedCoach && s.round >= s.backedCoach.dueRound) {
    const bk = s.backedCoach;
    s.backedCoach = null;
    if (s.rank <= s.board.target_max_rank || s.rank <= bk.startRank - 3) {
      s.trust = clamp(s.trust + 6, 0, 100);
      addNews(
        s,
        "board",
        "力保见效",
        "死保主帅赌对了！",
        `球队反弹至第 ${s.rank} 名，老板赞赏你的定力（信任 +6）。`,
        "good",
      );
    } else {
      s.trust = clamp(s.trust - 18, 0, 100);
      addNews(
        s,
        "board",
        "问责转向",
        "死保主帅失败：怒火烧向总监！",
        `球队仍停留在第 ${s.rank} 名，董事会信任 −18！`,
        "danger",
      );
    }
  }
  checkGrudgeMatch(s);
  // 模拟经营降噪：宿敌炮轰降频为高怨恨（Lv.2+）或在 T04/T10 低频足坛彩蛋，避免每季频繁打断节奏。
  const highHeatNem = ensureNemeses(s).some(
    (n) => n.season < s.season && n.settledSeason !== s.season && n.heat >= 2,
  );
  if (highHeatNem || s.round === 10) checkNemesisRound(s);
}

function checkFailures(s) {
  if (s.gameOver) return;
  if (s.trust <= 0)
    finishGameOver(
      s,
      "fired",
      "老板信任归零 · 惨遭解雇",
      `董事会已对你失去全部耐心，你在 ${s.clubName} 的任期戛然而止。`,
    );
}
function finishGameOver(s, type, title, text) {
  if (s.gameOver) return;
  s.gameOver = {
    type,
    title,
    text,
    season: s.season,
    round: s.round,
    clubName: s.clubName,
    league: s.league,
    rank: s.rank,
    finalRank: s.audit ? s.audit.finalRank : s.rank,
    trust: round1(s.trust),
  };
  if (typeof recordHighlightMoment === "function") {
    recordHighlightMoment(s, {
      kind: "milestone",
      kicker: "欧洲足球报 · 凌晨官宣特刊",
      headline: `突发！${s.clubName} 官宣解雇体育总监`,
      subline: `${title} ｜ 最终信任 ${Math.round(s.trust)}`,
      metrics: [
        `离任原因：${title}`,
        `离任排名：第 ${s.rank} 名`,
        `董事会信任：${Math.round(s.trust)}/100`,
        `生涯声望：${Math.round(s.career?.reputation || 60)}`,
      ],
      quote: String(text || "董事会决定立即终止合作。").slice(0, 96),
      fanQuote: `凌晨三点俱乐部发官宣！总监连夜打包工位，球迷论坛已经炸锅了！`,
      tone: "rose",
    });
  }
  if (s.scenario && !s.scenarioResult)
    s.scenarioResult = {
      won: false,
      title: "剧本失败 · 提前离任",
      summary: text,
    };
  addNews(s, "board", "结局", title, text, "danger");
  if (!s.scenario) leaveOffice(s, title);
}
function setInterimCoach(s) {
  const tactic = bestFitTactic(s);
  const formation = bestFitFormation(s, tactic);
  s.coach = {
    coach_id: "interim_" + s.season + "_" + s.round,
    name: "临时主帅 · 助教团",
    archetype_hint: "免费内部过渡方案：话语权极低，适合撑到夏窗再聘大牌。",
    tactic,
    formation,
    ability: 72,
    ambition: 20,
    power: 6,
    relation: 68,
    kickback_risk: 0,
    contract_years: 1,
    release_clause_m: 0,
    isInterim: true,
    hiredSeason: s.season,
  };
  freezeCoachFormations(s.coach);
  recordCoachTerm(s, s.clubId, s.coach);
  // 对赌下课直接换帅，也要终止原主帅的未结协议。
  closeCoachAgreements(s);
  s.bet = null;
  s.backedCoach = null;
  s.domino = { active: false, ticks: 0, sinceRound: null };
  s.counterUses = {};
}

/* ---------- 推进回合（T1 有存续赞助不锁死、T2 有现任主帅不锁死） ---------- */
function advanceRound(s, mode: ViewingMode = "skip", stopAtHalf = true) {
  if (s?.liveMatch) return { ok: false, message: "请先完成当前比赛。" };
  ensureStateV11(s);
  if (!s) return { ok: false, message: "没有进行中的存档。" };
  if (s.gameOver) return { ok: false, message: "本局已结束。" };
  if (s.round >= 12)
    return { ok: false, message: "T12 赛季审计已完成，请点击进入下赛季。" };
  const midHearing = activeHearing(s);
  if (midHearing && midHearing.mode === "impeach")
    return {
      ok: false,
      message: "请先完成进行中的紧急董事会弹劾听证会，再推进回合。",
    };
  // 若被忽略直接推进被动 crisis 听证会，按“缺席质询”自动判定落败，避免阻塞自动化回放。
  if (midHearing && midHearing.mode === "crisis") {
    midHearing.verdict = Math.min(midHearing.verdict, midHearing.threshold - 10);
    finishHearing(s, midHearing);
    if (s.gameOver) return { ok: true, message: s.gameOver.title };
  }
  if (s.inboxEvents.length > 0)
    return {
      ok: false,
      message: `还有 ${s.inboxEvents.length} 条待办决策未拍板。`,
    };
  if (s.negotiation || s.listing)
    return { ok: false, message: "请先结束当前转会或合同谈判。" };
  if (s.round === 2 && !s.director.tour?.done)
    return { ok: false, message: "请先决定季前巡回并处理突发事件" };
  if (s.round === 1 && !s.sponsor)
    return {
      ok: false,
      message: "原赞助合同已到期，请先签署新赛季胸前赞助商。",
    };
  if (!s.coach && s.round !== 1)
    return { ok: false, message: "帅位空缺：请先签约主帅或启用临时主帅。" };

  if (s.round === 4 || s.round === 8) {
    settleIgnoredProposals(s);
    if (s.gameOver) return { ok: true, message: s.gameOver.title };
    settleRecruitmentWindow(s);
    if (Array.isArray(s.negotiations)) {
      s.negotiations = s.negotiations.filter((n) => n?.mode !== "buy");
    }
    s.listings = [];
  }
  if ((s.round === 4 || s.round === 8) && powerStage(s) >= 1 && s.coach) {
    const pinned = coachPinnedTargetId(s);
    if (pinned && s.market[pinned] && !s.market[pinned].signed) {
      s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
      const t = getTargetDef(s, pinned);
      addNews(
        s,
        "coach",
        "窗口不满",
        `${s.coach.name} 对未签钦点目标不满`,
        `转会窗关闭，未买下他点名的 ${t ? t.name : "目标"}，主帅关系 −6。`,
        "warn",
      );
    }
  }

  const prevTrust = Math.round(s.trust || 0);
  const prevPower = s.coach ? Math.round(s.coach.power || 0) : 0;
  const recapPending: string[] = [];

  if (powerStage(s) === 1 && s.coach) {
    s.trust = clamp(s.trust - 5, 0, 100);
    recapPending.push(
      `主帅 ${s.coach.name} 话语权 ${Math.round(s.coach.power)}（1.媒体施压阶段），回合结束暗扣老板信任 −5（前往「权力中心」压制或弹劾）`,
    );
    addNews(
      s,
      "coach",
      "媒体施压",
      "主帅舆论施压：老板信任 −5",
      `${s.coach.name} 话语权处于 50–69，持续放话施压，每回合信任 −5。`,
      "warn",
    );
    checkFailures(s);
    if (s.gameOver) return { ok: true, message: "老板信任归零，你被解雇了。" };
  }

  if (s.domino && s.domino.active && powerStage(s) === 3 && !s.gameOver) {
    s.domino.ticks = (s.domino.ticks || 0) + 1;
    if (s.domino.ticks >= 3) {
      finishGameOver(
        s,
        "marginalized",
        "全面架空 · 边缘化辞退",
        `${s.coach.name} 全面夺权持续 3 回合未被反制，你被边缘化辞退。`,
      );
      return { ok: true, message: s.gameOver.title };
    }
  }

  s.round += 1;
  s.director.turnRecap = { round: s.round, items: recapPending };
  if (mode !== "skip") {
    s.matchDay = { mode, stopAtHalf, prevTrust, prevPower, speed: 1 };
  }
  beginRound(s);
  if (s.liveMatch) return { ok: true };
  delete s.matchDay;
  return finishRoundAdvance(s, prevTrust, prevPower);
}

function finishRoundAdvance(s, prevTrust: number, prevPower: number) {
  const afterTrust = Math.round(s.trust || 0);
  const afterPower = s.coach ? Math.round(s.coach.power || 0) : 0;
  if (afterTrust < prevTrust && !s.director.turnRecap.items.length) {
    pushTurnRecap(s, `本回合交接后老板信任变动 ${afterTrust - prevTrust}（${prevTrust} → ${afterTrust}）`);
  }
  if (s.coach && afterPower > prevPower + 2 && !s.director.turnRecap.items.some((x) => x.includes("话语权"))) {
    pushTurnRecap(s, `${s.coach.name} 话语权上升 +${afterPower - prevPower}（当前 ${afterPower}）`);
  }
  return {
    ok: true,
    message: s.gameOver
      ? s.gameOver.title
      : `进入 ${ROUND_INFO[s.round].code} · ${roundInfoFor(s).title}`,
  };
}

/* ---------- 决策卡结算 ---------- */
function resolveEvent(s, uid, optionIndex) {
  if (s.career.sim?.unemployed)
    return { ok: false, message: "已离职，不能处理原队待办" };
  const i = s.inboxEvents.findIndex((e) => e.uid === uid);
  if (i < 0) return { ok: false, message: "该待办已处理。" };
  const inst = s.inboxEvents[i];
  if (inst.eventId === "academy_trial")
    return resolveTrial(s, inst, i, optionIndex);
  if (inst.eventId === "__route__")
    return resolveRecruitmentConflict(s, inst, i, optionIndex);
  if (inst.eventId === "__business__")
    return resolveBusiness(s, inst, i, optionIndex);
  if (inst.eventId === "__director__")
    return resolveProposal(s, inst, i, optionIndex);
  // 模型提议也按本地事件定义结算。

  if (inst.eventId === "__custom__") {
    const opt = inst.options[optionIndex];
    if (!opt) return { ok: false, message: "无效选项。" };
    const ef = opt.effects || {};
    if (ef.cash < 0 && usableCash(s) + 0.001 < Math.abs(ef.cash))
      return { ok: false, message: `可用现金不足 €${Math.abs(ef.cash)}M。` };
    if (ef.cash) {
      s.cash = round1(s.cash + ef.cash);
      recordLedger(s, inst.title, ef.cash);
    }
    if (ef.ffp) s.ffpMargin = round1(s.ffpMargin + ef.ffp);
    if (ef.trust) s.trust = clamp(s.trust + ef.trust, 0, 100);
    if (ef.locker) s.lockerRoom = clamp(s.lockerRoom + ef.locker, 0, 100);
    if (s.coach) {
      if (ef.relation)
        s.coach.relation = clamp(s.coach.relation + ef.relation, 0, 100);
      if (ef.power) s.coach.power = clamp(s.coach.power + ef.power, 0, 100);
    }
    if (ef.boost > 0) s.simMods.boost = (s.simMods.boost || 0) + ef.boost;
    else if (ef.boost < 0)
      s.simMods.penalty = (s.simMods.penalty || 0) + Math.abs(ef.boost);
    if (inst.isOwner && optionIndex === 0) {
      grantLeverage(s, "favor_owner_owe", {
        summary: `你顺从处理了「${inst.title}」，主席欠你一次政治庇护。`,
      });
    }
    if (opt.isCoachAlly && s.coach) {
      const rv = ensureRival(s);
      rv.dirt.shift();
      delete rv.sabotagedPid;
      rv.heat = clamp(rv.heat - 25, 0, 100);
      grantLeverage(s, "favor_coach_owe", {
        actorId: s.coach.coach_id,
        summary: `你联手 ${s.coach.name} 共同顶回主席越级干预，达成将帅临时同盟。`,
        silent: true,
      });
    }
    if (inst.isBlackmail && optionIndex === 0) {
      const rv = ensureRival(s);
      rv.dirt.shift();
    }
    recordChoice(s, inst, optionIndex, opt.outcome);
    s.inboxEvents.splice(i, 1);
    addNews(
      s,
      "event",
      inst.tag,
      inst.title,
      opt.outcome,
      opt.tone || "neutral",
    );
    syncDominion(s);
    checkFailures(s);
    return { ok: true, message: opt.outcome };
  }

  const ev = EVENTS_DATA.find((e) => e.id === inst.eventId);
  if (!ev) {
    s.inboxEvents.splice(i, 1);
    return { ok: false, message: "未知事件。" };
  }
  const opt = ev.options[optionIndex];
  if (!opt) return { ok: false, message: "无效选项。" };
  if (opt.can && !opt.can(s, inst.args || {}))
    return { ok: false, message: "当前预算或阵容条件不满足。" };

  let result;
  const cashBefore = s.cash;
  try {
    result = opt.resolve(s, inst.args || {});
  } catch (e) {
    return { ok: false, message: "结算异常：" + e.message };
  }
  if (!result) result = { text: "决策已执行。", tone: "neutral" };
  // 同时记录剧情选择与现金变化，保留生涯历史和财务流水。
  // 财政危机实际决策和自动处置都要留下可复盘的财务结果。
  if (ev.no === 13 || ev.no === 14) {
    remember(s, inst.title + " · " + result.text + " · 现金变动 €" +
      round1(s.cash - cashBefore) + "M，FFP 余量 €" + s.ffpMargin + "M", null, "财政");
  }
  recordChoice(s, inst, optionIndex, result.text);
  if (Math.abs(s.cash - cashBefore) >= 0.05)
    recordLedger(s, inst.title, round1(s.cash - cashBefore));
  s.inboxEvents.splice(i, 1);
  addNews(
    s,
    "event",
    inst.tag,
    inst.title,
    result.text,
    result.tone || "neutral",
  );
  syncDominion(s);
  checkFailures(s);
  return { ok: true, message: result.text };
}

function promoteProspect(s) {
  const p = s.youthProspect;
  if (!p) return { ok: false, message: "本赛季青训新星已处理。" };
  const idx = academyList(s).indexOf(p);
  const out = academyAction(s, "first", idx < 0 ? 0 : idx);
  if (!out.ok) return out;
  if (s.world?.legacy === true) out.message = "旧存档兼容 · " + out.message;
  addNews(
    s,
    "youth",
    "破格提拔",
    `青训新星 ${p.name} 升入一线队`,
    `${p.age}岁 ${p.position}，能力 ${p.ability}/${p.potential_range ? "潜力评估" : "潜力"} ${prospectPotentialText(p)}，周薪仅 €${p.wage_k}K！`,
    "good",
  );
  return out;
}
function sellProspect(s) {
  const p = s.youthProspect;
  if (!p) return { ok: false, message: "本赛季青训新星已处理。" };
  const idx = academyList(s).indexOf(p);
  const out = academyAction(s, "drop", idx < 0 ? 0 : idx);
  if (!out.ok) return out;
  if (s.world?.legacy === true) out.message = "旧存档兼容 · " + out.message;
  addNews(
    s,
    "youth",
    "青训放弃",
    `${p.name} 未留队`,
    "已转入 former 名册，不产生现金或 FFP 收入。",
    "warn",
  );
  return out;
}

/* ---------- 对外 API ---------- */
// 此时阵型、位置、报名规则均已初始化，网页和小游戏共用这份开局战力。
for (const c of CLUBS_DB.clubs) {
  CLUB_START_POWER[c.club_id] = openingMatchPower(c);
}

const Engine = {
  computeSidePower,
  directorDiagnostics,
  teamHonorEffects,
  playerHonorEffects,
  sponsorTargetRank,
  shootoutChance,
  simulateScore,
  fanBand,
  fanSupport,
  matchFitness,
  rotationReport,
  setSportingPriority,
  footballWorld,
  worldSeason,
  worldTurn,
  worldRoster,
  worldPersonKey,
  worldClubList,
  worldMember,
  directorDesk,
  refuseBid,
  getScoutBonus,
  submitRoster,
  currentRoster,
  chooseTreatment,
  squadRules,
  rosterTotals,
  leaveOffice,
  advanceUnemployed,
  vacanciesNow,
  applyVacancy,
  respondVacancy,
  domesticLeague,
  startDomesticRound,
  resolveDomesticSeason,
  installDomesticYear,
  domesticTable,
  domesticFixtureAt,
  CAREER_MODES,
  startCareer,
  careerEligibility,
  careerBrief,
  jobVacancies,
  jobInterview,
  interviewResult,
  leagueRule,
  leagueProgress,
  isCslDomestic,
  roundInfoFor,
  specialties,
  chooseSpecialty,
  directorBadges,
  agencies,
  agencyOf,
  callAgent,
  settleFormer,
  handlePoach,
  youthChoice,
  signingReview,
  contactBackup,
  elapsedDeadline,
  deadlineAction,
  negotiateExit,
  faction,
  FACTION_NAMES,
  factionOverview,
  apCourtFaction,
  apSplitTrustee,
  tickFactionPolitics,
  appointCaptain,
  challengeRoute,
  counterRoute,
  appointPreseasonCoach,
  recordFixture,
  seniorSearch,
  scoutView,
  scoutPreview,
  inspectTarget,
  seniorOptions,
  tacticalFamily,
  fitsSystem,
  tours,
  tourStories,
  tourPrice,
  selectTour,
  settleTour,
  incomingModes,
  incomingTiers,
  loanTerms,
  signIncoming,
  transferClauses,
  forceMedical,
  isReleaseClauseTarget,
  isWinterClearanceTarget,
  contractAskingFactor,
  contractPricingLabel,
  installmentOfferFactor,
  swapFitInfo,
  inquireTarget,
  startFreeAgentNegotiation,
  acceptCounterOffer,
  resolveLastCall,
  TRANSFER_STATUS_META,
  getTransferStatus,
  setTransferStatus,
  startSellCounter,
  setSellCounterField,
  submitSellCounter,
  acceptSellCounter,
  cancelSellCounter,
  triggerBiddingWar,
  terminationQuote,
  terminatePlayerContract,
  sellOnCashoutValue,
  cashoutSellOnClause,
  generateIncomingOffers,
  openIncomingOffer,
  declineIncomingOffer,
  getLoanOutOffers,
  isYoungLoanCandidate,
  refreshWindowMarket,
  ensureWindowMarket,
  availableFreeAgents,
  ensureFreeAgentTarget,
  registrationOriginTag,
  compareWithSquad,
  searchWorldPlayers,
  zhNameForUid,
  enNameForUid,
  matchesPersonKeyword,
  approachBosmanFromTarget,
  approachPlayer,
  followBidPressure,
  pendingBidPressure,
  resolvePlayerRequest,
  denyRaise,
  postponeRetirement,
  academyList,
  academyAction,
  induct,
  pledgeCareer,
  settlePromises,
  talentBand,
  curveIndex,
  profileOf,
  develop,
  OWNER_ARCHETYPES,
  SCENARIOS,
  ownerArchetype,
  ownerArchetypeId,
  startScenario,
  scenarioDef,
  evaluateScenarioAudit,
  resolveDeadlineLine,
  deadlineSummary,
  signBosmanTarget,
  tickCupRound,
  generateDeadlineBoard,
  generateBosmanTargets,
  loyaltyImpression,
  launchCanaryTrap,
  resolveCaughtMole,
  tickEspionageRound,
  ensureEspionage,
  ensureAtmosphere,
  fanMoodMeta,
  shiftFanMood,
  FINANCIAL_LEVERS,
  ensurePayables,
  leverStatus,
  useFinancialLever,
  buyDownPayment,
  swapPlayerValue,
  swapCandidates,
  recordFanRoast,
  tickBoomerangComments,
  buildVipBoxReport,
  buildPosterLines,
  exportNewspaperPoster,
  CLUBS_DB,
  FEATURED_GIANT_IDS,
  clubLogoSlot,
  matchWindowFor,
  EVENTS_DATA,
  clubEventProfile,
  SCOUT_REGIONS,
  newGame,
  ensureStateV11,
  absTurn,
  stepBroadcast,
  chooseInterval,
  closeBroadcast,
  matchSnapshot,
  pitchPlayers,
  advanceRound,
  nextSeason,
  acceptEliteOffer,
  resolveEvent,
  injectCustomEvent,
  canChangeSponsor,
  chooseSponsor,
  addDelayedFlag,
  calcTension,
  setEventIntensity,
  reservePriceRange,
  recordLedger,
  apScoutRegion,
  apTalkCoach,
  apTalkPlayer,
  apMediaOp,
  apBoardReport,
  metrics,
  diffMetrics,
  usableCash,
  lockedBudget,
  powerStage,
  stageMeta,
  emergencySackUnlocked,
  nextMatchRound,
  coachPinnedTargetId,
  effectiveAskingFee,
  coachWishes,
  allMarketTargets,
  getTargetDef,
  negotiationView,
  installmentSurchargeMult,
  suspendNegotiation,
  resumeNegotiation,
  abandonParkedNegotiation,
  allActiveNegotiations,
  resumeListing,
  allActiveListings,
  startNegotiation,
  startRenewal,
  setNegotiationField,
  submitClubOffer,
  submitContractOffer,
  acceptMedicalDiscount,
  abortMedical,
  cancelNegotiation,
  demandedWage,
  clubOfferValue,
  gapFeedback,
  startListing,
  raiseListing,
  acceptListing,
  cancelListing,
  canLoanOut,
  loanOutPlayer,
  recallLoanPlayer,
  counterAvailability,
  doCounter,
  upgradeStaff,
  fireCoach,
  fireCoachToInterim,
  hireCoach,
  hireInterim,
  extendCoach,
  backCoach,
  coachMarket,
  hireStaffCandidate,
  NEWGEN: typeof NEWGEN !== "undefined" ? NEWGEN : null,
  prospectSaleValue,
  prospectPotentialText,
  prospectPotentialBasis,
  promoteProspect,
  sellProspect,
  standings,
  squadBase,
  tacticFit,
  teamPower,
  powerBreakdown,
  selectBestXI,
  positionProficiency,
  positionProficiencyTier,
  effectiveAbilityAt,
  secondaryProficiencies,
  coachFormationCode,
  formationSpec,
  formationAnchors,
  formationVacancy,
  coachLineupPreview,
  lineupSeasonTotals,
  chooseCoachAlternative,
  FORMATIONS_MAP,
  effectiveClubRep,
  clubRepTier,
  effectivePlayerRenown,
  playerRenownMeta,
  isLoanBlockedStar,
  canLoanInTarget,
  agentComfortBand,
  transferWillingness,
  pickAgentRecommendation,
  clubMatchesPlayerPrestige,
  matchBuyerClubs,
  leaguePowerSeed,
  ensureLeaguePowers,
  evolveLeaguePowers,
  totalWage,
  wageRoom,
  wageOverInfo,
  wageCapForNextSeason,
  annualWageSettlement,
  ensureReleasePrice,
  sponsorDealTotal,
  isWindowOpen,
  currentWindowKey,
  getSellablePlayers,
  availableTargets,
  isTargetAvailable,
  bestAvailableTarget,
  hasContractYear,
  findPlayer,
  playerRank,
  effectiveSquad,
  contractBase,
  setRng,
  calcMarketValue,
  generateYouthProspect,
  addNews,
  availableScoutProspects,
  scoutRegionRemaining,
  availableYouthProspects,
  availableVeteranFreeAgents,
  makeRealPlayer,
  finishGameOver,
  syncDominion,
  checkFailures,
  runAudit,
  beginRound,
  buildLeague,
  coachRejectsPlayer,
  isPlayerOut,
  isSuspended,
  playerBanMatches,
  playerYellowCount,
  playerDisciplineSummary,
  LEVERAGE_CAP,
  LEVERAGE_CATALOG,
  INVESTIGATE_META,
  ensureDelegation,
  setDelegation,
  ensureLeverage,
  resetSeasonLeverage,
  listLeverage,
  grantLeverage,
  discardLeverage,
  consumeLeverage,
  settleDebt,
  canUseLeverageOnDeadline,
  counterDebtWithDirt,
  apInvestigate,
  apLeverageCoach,
  playFavorForSeat,
  playLeverageOnDeadline,
  leverageOptionForEvent,
  resolveEventWithLeverage,
  COACH_PERSONAS,
  COACH_DIRT_CAP,
  TRAP_DOMAINS,
  coachPersonaOf,
  ensureRival,
  resetRivalForNewSeason,
  addCoachHeat,
  grantCoachDirt,
  investigationOpenings,
  apScoutCoachDirt,
  apCleanseOwnDirt,
  planNextCoachIntent,
  apSetCounterTrap,
  canPactTruce,
  pactTruceWithCoach,
  decideCoachMove,
  executeCoachMove,
  tickRivalCoachRound,
  sabotagedPlayer,
  resolveSabotage,
  SEAT_LOBBY_META,
  apLobbySeat,
  previewBoardSeats,
  checkGrudgeMatch,
  SEAT_META,
  hearingVotesFor,
  activeHearing,
  canStartImpeachHearing,
  startImpeachHearing,
  initAnnualHearing,
  checkCrisisHearing,
  hearingOptionsForCurrentRound,
  submitHearingChoice,
  hearingSackCoachFree,
  ensurePoliticalProposals,
  actOnProposal,
  settleIgnoredProposals,
  TRANSFER_BET_SEASON_CAP,
  INFORMANT_SEASON_FEE,
  AGENT_ULTIMATUM_PAY_FEE,
  SUPER_AGENT_META,
  ensureV35,
  hasGoldenEye,
  hasActiveInformant,
  tappedDiscountFor,
  tappedWillingnessBonus,
  agencySquadInfluence,
  activeAdversary,
  offerAgentPackage,
  acceptAgentPackage,
  tickSuperAgentPressure,
  resolveAgentUltimatum,
  spawnBoardEnvoy,
  tickBoardEnvoy,
  apRallyCoachVsEnvoy,
  apExposeBoardEnvoy,
  activeTransferBets,
  canPlaceTransferBet,
  placeTransferBet,
  settleTransferBetOnSale,
  settleSeasonTransferBets,
  injectPersistentFlops,
  apFakeBidRival,
  apMediaTapUp,
  hireInformant,
  tickInformantIntel,
  tickV35Round,
  rolloverV35ForNewSeason,
  DIRECTIVES_CATALOG,
  ensureV40,
  resetV40ForNewSeason,
  nextMatchDirectiveRound,
  activeDirectiveForNext,
  selectMatchDirective,
  maybeTriggerPressConference,
  answerPressConference,
  dismissPressConference,
  recordCausalEcho,
  roundCausalEchoes,
  recordHighlightMoment,
  listHighlightMoments,
  exportHighlightPoster,
  ftueStatus,
  dismissFtue,
  ROUND_INFO,
  SEASON_STAGES,
  CLUB_PHILOSOPHIES,
  clubPhilosophyDef,
  ensureClubPhilosophy,
  setClubPhilosophy,
  evaluateCoachPhilosophyFit,
  ensureSeasonPlan,
  confirmSeasonPlan,
  philosophySigningFeedback,
  evaluatePhilosophySeason,
  shouldTriggerAnnualInquiry,
  isHighConflictCoach,
  DIRECTOR_PERK_BRANCHES,
  DIRECTOR_PERKS,
  ensurePerkState,
  hasPerk,
  perkTreeOverview,
  unlockDirectorPerk,
  SEASON_THEMES,
  perkCounterPressure,
  currentSeasonTheme,
  rollSeasonTheme,
  ensureNemeses,
  registerNemesis,
  listNemeses,
  checkNemesisRound,
  evaluateBuyerDemand,
  diagnoseNoOfferReasons,
  isHotBargainTarget,
  sellerProtectionTier,
  wageStructureAnchorInfo,
  checkSellPlayerConsent,
  severanceCost,
  PAY_STRUCTURE_TIERS,
  negotiationMood,
  applyNegPreset,
  facilityRules,
  worldCompetitions,
  isPendingPlayerRequest,
  issueSeasonTickets,
  applyTicketPrices,
  floatTicketPrices,
  prepareTicketSeason,
  settleMatchdayGate,
  ticketOptions,
  regionalMarkets,
  clubOperations,
  facilityLevel,
  facilityCost,
  facilityEffect,
  facilityMaintenanceCost,
  financialStatementSummary,
  facilityInsights,
  youthRoiReport,
  clubIdentityTags,
  clubMilestonesProgress,
  operationDate,
  operationsBlock,
  startFacility,
  selectTicket,
  investMarket,
  marketForecast,
  currentPlan,
  canPlan,
  planChoices,
  submitClubPlan,
  signClubPlan,
  proposedRoster,
  draftRegistration,
  medicallyOut,
  worldWindowKey,
  isWindowTransferred,
  isSameWindowTransferred,
};
if (typeof globalThis !== "undefined") {
  globalThis.FD_ENGINE = Engine;
}
