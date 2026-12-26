/* ============================================================
 * 足球总监模拟器 · 转会池、球探考察与青训候选工具（自 engine.ts 拆出）
 * ============================================================ */
/* ---------- 转会市场、定向球探目标与青训 ---------- */
function initMarketState() {
  const m = {};
  for (const t of CLUBS_DB.transfer_market_pool) {
    m[t.player_id] = {
      clubPatience: t.club_patience,
      agentPatience: t.agent_patience,
      blacklistWindow: null,
      signed: false,
      gone: false,
    };
  }
  return m;
}
// 同一真实球员在市场、免签、租借和旧档中的 player_id 可能不同。
function alreadyRegistered(s, target) {
  const uid = sourceUidOf(target);
  const same = (p) =>
    p.player_id === (target.player_id ?? target.id) ||
    (uid !== null && sourceUidOf(p) === uid);
  return (
    s.squad.some(same) ||
    s.loanedPlayers.some(same) ||
    !!s.director.pendingBuyouts?.some(({ player }) => same(player))
  );
}

// 预签锁随俱乐部保存，转任后也不能从后台买走已承诺下季加盟的球员。
function bosmanReserved(s, key: string) {
  const matches = (p) => marketPerson(p) === key;
  if (s.pendingBosman.some(matches)) return true;
  return Object.values<any>(s.career.director.clubs).some((club) =>
    club.pendingBosman?.some(matches),
  );
}

function targetReserved(s, target) {
  if (alreadyRegistered(s, target)) return true;
  const uid = sourceUidOf(target);
  if (!uid) return false;
  if (bosmanReserved(s, marketPerson(target))) return true;
  // 原有报告的 UID 记录不妨碍球员转队后从当前持有人重新询价。
  if (
    target.sourceClub &&
    worldMember(s, marketPerson(target))?.ownerId === target.sourceClub
  )
    return false;
  // 球探发现时会预占 UID。允许通过这份报告本身成交，禁止另一个入口复制。
  return (
    isSourceUidUsed(s, uid) &&
    !s.dynamicTargets.some(
      (p) => p.player_id === target.player_id && sourceUidOf(p) === uid,
    )
  );
}

function rivalRefuses(s, target) {
  return s.director.relations[target.source_club_name] <= -40;
}

function isTargetAvailable(s, id) {
  const m = s.market[id];
  if (!m || m.signed || m.gone) return false;
  if (m.blacklistWindow && m.blacklistWindow === currentWindowKey(s))
    return false;
  const target = getTargetDef(s, id);
  return (
    !!target &&
    !targetReserved(s, target) &&
    !rivalRefuses(s, target) &&
    !marketBlock(s, target)
  );
}
function availableTargets(s) {
  if (!isWindowOpen(s)) return [];
  return allMarketTargets(s).filter((t) => isTargetAvailable(s, t.player_id));
}
function bestAvailableTarget(s) {
  return (
    availableTargets(s)
      .slice()
      .sort((a, b) => b.true_ability - a.true_ability)[0] || null
  );
}
function getSellablePlayers(s, ignoreWindow) {
  if ((!ignoreWindow && !isWindowOpen(s)) || s.squad.length <= 4) return [];
  const stage = powerStage(s);
  return s.squad.filter(
    (p) =>
      !p.incoming &&
      !s.saleBlocked[p.player_id] &&
      !(stage >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT)),
  );
}

/* 真实球员池：每个数据库 UID 在同一存档内只可使用一次。 */
function sourceUidOf(p) {
  return p && p.source_uid != null ? String(p.source_uid) : null;
}
function ensureUsedSourceUids(s) {
  if (!Array.isArray(s.usedSourceUids)) s.usedSourceUids = [];
  return s.usedSourceUids;
}
function isSourceUidUsed(s, uid) {
  return uid != null && ensureUsedSourceUids(s).includes(String(uid));
}
function markSourceUidUsed(s, uid) {
  if (uid == null) return;
  const used = ensureUsedSourceUids(s);
  if (!used.includes(String(uid))) used.push(String(uid));
}
function releaseSourceUidUsed(s, uid) {
  if (uid == null) return;
  s.usedSourceUids = ensureUsedSourceUids(s).filter((id) => id !== String(uid));
}
function availableScoutProspects(s, regionId) {
  const pool =
    CLUBS_DB.prospect_pool && Array.isArray(CLUBS_DB.prospect_pool[regionId])
      ? CLUBS_DB.prospect_pool[regionId]
      : [];
  const squadUids = new Set((s.squad || []).map(sourceUidOf).filter(Boolean));
  return pool.filter(
    (p) =>
      !isSourceUidUsed(s, p.source_uid) && !squadUids.has(String(p.source_uid)),
  );
}
/* 按球探实际结算顺序模拟待处理考察：只有奇数序号且本区真实池非空才会消耗真实候选。 */
function pendingRealScoutReservations(s) {
  const reservations = {};
  const poolLeft = {};
  const hasNewgen = typeof NEWGEN !== "undefined";
  let seq = s.scoutSeq || 0;
  for (const tr of s.pendingScoutTrips || []) {
    if (!Object.prototype.hasOwnProperty.call(poolLeft, tr.regionId)) {
      poolLeft[tr.regionId] = availableScoutProspects(s, tr.regionId).length;
    }
    const left = poolLeft[tr.regionId];
    const useNewgen = hasNewgen && (left <= 0 || seq % 2 === 0);
    if (!useNewgen) {
      if (left <= 0) continue;
      reservations[tr.regionId] = (reservations[tr.regionId] || 0) + 1;
      poolLeft[tr.regionId] = left - 1;
    }
    seq += 1;
  }
  return reservations;
}
function scoutRegionRemaining(s, regionId) {
  const reserved = pendingRealScoutReservations(s)[regionId] || 0;
  return Math.max(0, availableScoutProspects(s, regionId).length - reserved);
}
function availableYouthProspects(s) {
  const club = clubDef(s);
  const pool =
    club && Array.isArray(club.youth_candidates) ? club.youth_candidates : [];
  const squadUids = new Set((s.squad || []).map(sourceUidOf).filter(Boolean));
  return pool.filter(
    (p) =>
      !isSourceUidUsed(s, p.source_uid) && !squadUids.has(String(p.source_uid)),
  );
}
function availableVeteranFreeAgents(s) {
  const pool = Array.isArray(CLUBS_DB.veteran_free_agents)
    ? CLUBS_DB.veteran_free_agents
    : [];
  const squadUids = new Set((s.squad || []).map(sourceUidOf).filter(Boolean));
  return pool.filter(
    (p) =>
      !isSourceUidUsed(s, p.source_uid) &&
      !squadUids.has(String(p.source_uid)) &&
      !contractWages(s, p.offer_wage_k).block,
  );
}
function makeRealPlayer(s, src: PlayerSource, opt: PlayerOptions) {
  opt = opt || {};
  const extraTraits = Array.isArray(opt.extraTraits) ? opt.extraTraits : [];
  const traits = Array.from(new Set((src.traits || []).concat(extraTraits)));
  const p: RealPlayer = {
    player_id: opt.player_id || "real_" + src.source_uid,
    source_uid: src.source_uid,
    source_club_name: src.source_club_name || null,
    nation: src.nation,
    renown: src.renown,
    name: src.name,
    position: src.position,
    age: src.age,
    ability: src.ability,
    potential: src.potential,
    market_value_m: src.market_value_m,
    wage_k: round1(opt.wage_k == null ? src.wage_k : opt.wage_k),
    contract_years:
      opt.contract_years == null ? src.contract_years || 1 : opt.contract_years,
    role_promise: opt.role_promise || src.role_promise || "轮换奇兵",
    tactic_tags: (src.tactic_tags || []).slice(),
    traits,
    origin: opt.origin || "transfer",
    signedSeason: s.season,
    sellOnPercent: 0,
    releaseClause: false,
    bonusClause: false,
    bonusAmount: 0,
    hiddenInjury: (src.traits || []).includes("伤病隐患"),
    injuryRevealed: false,
    injuredRounds: 0,
    sourceId: opt.player_id || "real_" + src.source_uid,
  };
  if (opt.isProspect) p.isProspect = true;
  return p;
}

/* 定向球探：从真实球员库的对应区域挑选一名未发掘过的球员。 */
function createScoutedWonderkid(s, regionId, forceNewgen = false) {
  const reg = SCOUT_REGIONS.find((r) => r.id === regionId) || SCOUT_REGIONS[0];
  const pool = availableScoutProspects(s, regionId);
  const useNewgen =
    typeof NEWGEN !== "undefined" &&
    (forceNewgen || !pool.length || (s.scoutSeq || 0) % 2 === 0);
  if (!useNewgen && !pool.length) return null;
  if (useNewgen) NEWGEN.ensureState(s);
  const src = useNewgen ? NEWGEN.makeScoutProspect(s, regionId) : pickOne(pool);
  s.scoutSeq = (s.scoutSeq || 0) + 1;
  const pid = useNewgen ? src.player_id : `dyn_${s.season}_${s.scoutSeq}`;
  const trueAb = src.ability;
  const fair = round1(Math.max(0.3, Number(src.market_value_m) || 0));
  const ask = round1(Math.max(2, fair * (reg.askMultiplier || 1.05)));
  const target = {
    player_id: pid,
    source_uid: src.source_uid,
    source_club_name: src.source_club_name || null,
    name: src.name,
    position: src.position,
    age: src.age,
    scouted_ability_range: "",
    true_ability: trueAb,
    potential: src.potential,
    asking_fee_m: ask,
    fair_value_m: fair,
    market_value_m: fair,
    desired_wage_k: src.wage_k,
    desired_role: src.role_promise || (src.age <= 22 ? "未来之星" : "轮换奇兵"),
    club_patience: reg.id === "primeira" ? 2 : 3,
    agent_patience: 3,
    tactic_tags: (src.tactic_tags || []).slice(),
    hidden_injury_risk: (src.traits || []).includes("伤病隐患"),
    scoutRegion: reg.name,
    traits: (src.traits || []).slice(),
    potential_range: src.potential_range || null,
    is_newgen: !!src.is_newgen,
    note: useNewgen
      ? `${reg.name}球探从当地青训网络新发掘的${src.age}岁${src.position}（${src.source_club_name || "青训网络"}）`
      : `${reg.name}球探从真实球员库发掘的${src.age}岁${src.position}（${src.source_club_name || "自由球员"}）`,
  };
  freezeEstimate(s, target);
  target.scouted_ability_range = scoutView(s, target).ability;
  markSourceUidUsed(s, src.source_uid);
  s.dynamicTargets.unshift(target);
  s.market[pid] = {
    clubPatience: target.club_patience,
    agentPatience: target.agent_patience,
    blacklistWindow: null,
    signed: false,
    gone: false,
  };
  return target;
}

function resolveScoutTrips(s) {
  if (!s.pendingScoutTrips || !s.pendingScoutTrips.length) return;
  const cur = absTurn(s);
  const ready = s.pendingScoutTrips.filter((tr) => tr.readyTurn <= cur);
  s.pendingScoutTrips = s.pendingScoutTrips.filter((tr) => tr.readyTurn > cur);
  for (const tr of ready) {
    const gem = createScoutedWonderkid(s, tr.regionId);
    if (gem) {
      profileOf(s, gem);
      remember(s, "球探发现 · " + tr.regionName, gem);
    }
    if (!gem) {
      addNews(
        s,
        "transfer",
        "球探挖宝报告",
        `${tr.regionName || "目标大区"}候选已全部发掘`,
        "真实球员池中已没有可发掘的新目标，本次考察未能带回新球员。",
        "warn",
      );
      continue;
    }
    addNews(
      s,
      "transfer",
      "球探挖宝报告",
      `球探在「${gem.scoutRegion}」发掘新目标：${gem.name}！`,
      `${gem.age}岁 ${gem.position}，评估能力 ${gem.scouted_ability_range}，标价 €${gem.asking_fee_m}M，已上架「转会市场」顶部可供谈判！`,
      "good",
    );
  }
}

function generateYouthProspect(s) {
  if (typeof NEWGEN !== "undefined") NEWGEN.ensureState(s);
  s.youthSeq = (s.youthSeq || 0) + 1;
  const pool = availableYouthProspects(s);
  if (typeof NEWGEN !== "undefined" && (!pool.length || s.youthSeq % 2 === 0)) {
    return NEWGEN.makeYouthProspect(s);
  }
  if (!pool.length) return null;
  const src = pickOne(pool);
  const p = makeRealPlayer(s, src, {
    player_id: "youth_" + s.season + "_" + s.youthSeq,
    origin: "youth",
    isProspect: true,
    contract_years: 1,
    role_promise: "未来之星",
    extraTraits: ["自家青训", "青训新星"],
  });
  markSourceUidUsed(s, src.source_uid);
  return p;
}
function prospectPotentialText(p) {
  if (!p) return "";
  return p.potential_range
    ? `${p.potential_range.lo}–${p.potential_range.hi}`
    : `${p.potential}`;
}
/* 公开的潜力口径：随机人使用球探评估区间中值，真实人仍使用库内潜力。 */
function prospectPotentialBasis(p) {
  if (!p) return 0;
  return p.potential_range
    ? (p.potential_range.lo + p.potential_range.hi) / 2
    : p.potential;
}
function prospectSaleValue(p) {
  if (!p) return 0;
  return round1(Math.max(10, prospectPotentialBasis(p) * 0.25));
}
function promoteYouthProspect(s, years, doubleWage) {
  if (!s.youthProspect) return null;
  const p = s.youthProspect;
  p.contract_years = years || 5;
  if (doubleWage) p.wage_k = round1(p.wage_k * 2);
  delete p.isProspect;
  p.origin = "youth";
  p.signedSeason = s.season;
  p.injuredRounds = 0;
  s.squad.push(p);
  joinClub(s, p, "青训提拔", true);
  s.youthProspect = s.world.batch.shift() || null;
  return p;
}
function sellYouthProspect(s, fee) {
  if (!s.youthProspect) return 0;
  const p = s.youthProspect;
  s.youthProspect = s.world.batch.shift() || null;
  p.departureDeal = true;
  depart(s, p, "青训出售");
  const f = round1(fee == null ? prospectSaleValue(p) : fee);
  s.cash = round1(s.cash + f);
  s.ffpMargin = round1(s.ffpMargin + f);
  s.seasonStats.sold = round1((s.seasonStats.sold || 0) + f);
  recordLedger(s, `青训套现 ${p.name}`, f);
  recordLeagueSale(s, p, f);
  outsideTransfer(s, p, "sale", f);
  return f;
}
function removePlayer(s, pid, eventFee?: number) {
  const i = s.squad.findIndex((p) => p.player_id === pid);
  if (i >= 0) {
    const p = s.squad.splice(i, 1)[0];
    clearDepartureRequest(p);
    if (s.director.captain === pid) {
      if (p.destination) addDelayedFlag(s, "captain_mutiny", 2, 0.9, { pid });
      delete s.director.captain;
    }
    p.departureDeal = true;
    // 事件出售没有买家名，直接保存成交金额，避免在球员履历里误写成合同结束。
    if (eventFee > 0) {
      depart(s, p, `出售 €${eventFee}M`);
      recordSigningSale(s, p, eventFee);
      outsideTransfer(s, p, "sale", eventFee);
    } else {
      depart(s, p, p.destination ? "转会至 " + p.destination : "合同结束");
    }
    return p;
  }
  return null;
}
function addSquadPlayerFromTarget(s, targetId, opt) {
  const t = getTargetDef(s, targetId),
    m = s.market[targetId];
  if (!isTargetAvailable(s, targetId)) return null;
  const p = {
    player_id: t.player_id,
    source_uid: t.source_uid == null ? null : t.source_uid,
    source_club_name: t.source_club_name || null,
    nation: t.nation,
    renown: t.renown,
    name: t.name,
    position: t.position,
    age: t.age,
    ability: t.true_ability,
    potential: t.potential,
    market_value_m: t.market_value_m ?? t.fair_value_m,
    wage_k: opt.wage,
    contract_years: opt.years,
    role_promise: opt.role,
    tactic_tags: t.tactic_tags.slice(),
    traits: (t.traits || []).slice(),
    origin: "transfer",
    cost: opt.fee ?? t.asking_fee_m,
    incoming: undefined as
      | {
          mode: string;
          price: number;
          season: number;
          exercise: boolean;
          medicalWarning?: boolean;
        }
      | undefined,
    releasePrice: undefined as number | undefined,
    signedSeason: s.season,
    sellOnPercent: opt.sellOn || 0,
    releaseClause: !!opt.releaseClause,
    bonusClause: !!(opt.bonus || (opt.bonusAmount && opt.bonusAmount > 0)),
    bonusAmount:
      opt.bonusAmount != null ? round1(opt.bonusAmount) : opt.bonus ? 8 : 0,
    hiddenInjury: !!(t.hidden_injury_risk || opt.hiddenInjury),
    injuryRevealed: false,
    injuredRounds: 0,
    sourceId: t.player_id,
    potential_range: t.potential_range || null,
    is_newgen: !!t.is_newgen,
  };
  if (t.is_kickback_trap && !p.traits.includes(COACH_TRUSTEE_TRAIT))
    p.traits.push(COACH_TRUSTEE_TRAIT);
  if (p.hiddenInjury && !p.traits.includes("玻璃体质"))
    p.traits.push("玻璃体质");
  if (p.releaseClause) ensureReleasePrice(p);
  attachMember(s, p, t);
  s.squad.push(p);
  joinClub(s, p, "转会签约");
  // D-01：matchPay 老将的既有 story_87 线程会由 readyThread 自动读取
  // 新援 signedSeason/周薪（此处写入 origin / signedSeason）并在满足时触发。
  markSourceUidUsed(s, t.source_uid);
  if (s.director.favorTarget === targetId) delete s.director.favor;
  m.signed = true;
  m.clubPatience = 0;
  m.agentPatience = 0;
  s.lastSigning = {
    name: p.name,
    fee: round1(opt.fee || t.asking_fee_m),
    pid: p.player_id,
  };
  return p;
}
function signTargetDirect(s, targetId, opt) {
  const t = getTargetDef(s, targetId),
    m = s.market[targetId];
  if (!t || !m || m.signed || m.gone) return null;
  const fee = round1(opt.fee);
  if (
    dealRestriction(s, fee) ||
    contractWages(s, opt.wage).block ||
    usableCash(s) + 0.001 < fee
  )
    return null;
  const pinnedId = coachPinnedTargetId(s);
  const p = addSquadPlayerFromTarget(s, targetId, { ...opt, fee });
  if (!p) return null;
  completeMarketArrival(s, p, t, fee);
  s.cash = round1(s.cash - fee);
  s.ffpMargin = round1(s.ffpMargin - fee);
  s.seasonStats.bought = round1((s.seasonStats.bought || 0) + fee);
  recordLedger(s, `签入 ${t.name}`, -fee);
  if (!opt.skipRelation && s.coach) {
    if (targetId === pinnedId) {
      s.coach.relation = clamp(s.coach.relation + 10, 0, 100);
      s.coach.power = clamp(s.coach.power + 6, 0, 100);
    } else if (p.tactic_tags.includes(s.coach.tactic))
      s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
    else {
      s.coach.relation = clamp(s.coach.relation - 5, 0, 100);
      s.coach.power = clamp(s.coach.power + 3, 0, 100);
    }
  }
  syncDominion(s);
  return p;
}
