/* ============================================================
 * 足球总监模拟器 · 制服组任免、主帅反制与换帅（自 engine.ts 拆出）
 * ============================================================ */
/* ---------- 制服组、反夺权、换帅、死保、主动重签赞助 ---------- */
function upgradeStaff(s, key) {
  const meta = STAFF_META[key];
  if (!meta || s.gameOver) return { ok: false, message: "无法升级。" };
  const item = s.staff[key],
    lv = item.level;
  if (lv >= 3) return { ok: false, message: `${meta.label} 已满级。` };
  const cost = STAFF_UPGRADE_COST[lv + 1];
  if (usableCash(s) + 0.001 < cost)
    return { ok: false, message: `可用现金不足 €${cost}M。` };
  s.cash = round1(s.cash - cost);
  item.level = lv + 1;
  recordLedger(s, `升级${meta.label}`, -cost);
  recordClubNews(s, "管理",
    "finance",
    "制服组升级",
    `${meta.label} 晋升至 ${lv + 1} 星`,
    `投入 €${cost}M 扩充 ${item.name} 团队，解锁高阶能力。`,
    "good",
  );
  return {
    ok: true,
    message: `${meta.label} 升级至 Lv.${lv + 1}（现金 −€${cost}M）。`,
  };
}

function coachMarket(s): CoachCandidate[] {
  const extra = s && Array.isArray(s.newgenCoaches) ? s.newgenCoaches : [];
  // 已在别队任职的主帅不进入自由市场。本人已锁定的意向仍可在解雇后正式聘用。
  const unavailable = s?.career?.sim ? occupiedCoaches(s) : new Set<string>();
  const locked = s?.director?.backup;
  const allReal = CLUBS_DB.free_agent_coaches.filter(
    (c) => !unavailable.has(c.coach_id) || c.coach_id === locked,
  );
  if (allReal.length <= 4) return allReal.concat(extra);
  const curUid =
    s && s.coach && s.coach.source_uid != null
      ? String(s.coach.source_uid)
      : "";
  const pool = allReal.filter(
    (c) => !curUid || String(c.source_uid) !== curUid,
  );
  const club = s && s.clubId ? CLUB_BY_ID[s.clubId] : null;
  const rep = club ? worldReputation(s, club.club_id) : 7000;
  const season = (s && s.season) || 1;
  const seed = (s && s.newgenSeed) || 1;
  const rand = NEWGEN.stream(
    `coach-pool|${seed}|${(s && s.clubId) || ""}|${season}`,
  );
  const sorted = pool
    .slice()
    .sort((a, b) => (b.ability || 0) - (a.ability || 0));
  const topPool = sorted.slice(0, Math.min(12, sorted.length));
  const midPool = sorted.slice(
    Math.min(8, sorted.length),
    Math.min(24, sorted.length),
  );
  const valuePool = sorted.slice(Math.max(0, sorted.length - 12));
  const buckets =
    rep >= 7800
      ? [topPool, topPool, midPool, valuePool]
      : rep >= 6300
        ? [topPool, midPool, midPool, valuePool]
        : [midPool, valuePool, valuePool, sorted];
  const picked: CoachCandidate[] = [];
  const used = new Set<string>();
  const pickFrom = (arr: CoachCandidate[]) => {
    const avail = arr.filter((c) => !used.has(c.coach_id));
    if (!avail.length) return;
    const chosen = avail[Math.floor(rand() * avail.length)];
    used.add(chosen.coach_id);
    picked.push(chosen);
  };
  for (const b of buckets) pickFrom(b);
  while (picked.length < 4 && picked.length < pool.length) pickFrom(pool);
  const result = picked.concat(extra);
  if (locked && !result.some((c) => c.coach_id === locked)) {
    const intention = COACH_BY_ID[locked] ?? s.director.intention;
    if (intention) result.unshift(intention);
  }
  return result;
}

// 同季聘任会清空该岗位市场。被挖走后仅补发空缺岗位，不改变其他部门的候选。
function refreshScoutVacancy(s) {
  if (s.staffMarket.some((candidate) => candidate.role === "chief_scout"))
    return;
  const replacements = NEWGEN.makeStaffMarket(s).filter(
    (candidate) => candidate.role === "chief_scout",
  );
  s.staffMarket.push(...replacements);
}

function hireStaffCandidate(s, candidateId) {
  if (!s || s.gameOver) return { ok: false, message: "本局已结束。" };
  const market = Array.isArray(s.staffMarket) ? s.staffMarket : [];
  const cand = market.find((c) => c.id === candidateId);
  if (!cand) return { ok: false, message: "该候选人已不在本期人才市场。" };
  const meta = STAFF_META[cand.role];
  if (!meta || !s.staff[cand.role])
    return { ok: false, message: "未知的制服组岗位。" };
  if (usableCash(s) + 0.001 < cand.signing_fee_m)
    return { ok: false, message: `可用现金不足 €${cand.signing_fee_m}M。` };
  const oldName = s.staff[cand.role].name;
  s.cash = round1(s.cash - cand.signing_fee_m);
  recordLedger(s, `聘任${meta.label}·${cand.name}`, -cand.signing_fee_m);
  s.staff[cand.role] = {
    source_uid: cand.source_uid || cand.id,
    name: cand.name,
    level: cand.level,
    trait: cand.trait,
    is_newgen: !!cand.is_newgen,
  };
  onStaffReplacedEspionage(s, cand.role);
  s.staffMarket = market.filter((c) => c.role !== cand.role);
  recordClubNews(s, "管理",
    "finance",
    "制服组换血",
    `${meta.label}：${cand.name} 上任`,
    `接替 ${oldName}，Lv.${cand.level} · ${cand.trait}。签约投入 €${cand.signing_fee_m}M，本赛季本岗位不再接受其他市场人选。`,
    "good",
  );
  return {
    ok: true,
    message: `${cand.name} 出任${meta.label}（Lv.${cand.level}，签约费 −€${cand.signing_fee_m}M）。`,
  };
}

function counterAvailability(s, kind) {
  if (s.gameOver) return { ok: false, reason: "本局已结束" };
  if (!s.coach) return { ok: false, reason: "帅位空缺" };
  if (s.counterUses[kind]) return { ok: false, reason: "本回合已用过" };
  if (kind === "media") {
    if (usableCash(s) + 0.001 < 5)
      return { ok: false, reason: "可用现金不足 €5M" };
    const ch = [0, 0.38, 0.62, 0.84][s.staff.pr.level];
    return {
      ok: true,
      chance: ch,
      label: `花 €5M 向名记喂料 · 公关 Lv.${s.staff.pr.level}`,
    };
  }
  if (kind === "report") {
    const lv = Math.max(s.staff.chief_scout.level, s.staff.cfo.level);
    const ch = Math.min(0.92, 0.34 + 0.18 * lv);
    return {
      ok: true,
      chance: ch,
      label: `球探/财务数据制衡 · 最高 Lv.${lv}`,
    };
  }
  if (kind === "bet") {
    const restriction = dealRestriction(s, 12);
    if (restriction) return { ok: false, reason: restriction };
    if (powerStage(s) < 1)
      return { ok: false, reason: "话语权 ≥ 50 时解锁对赌" };
    if (s.bet && s.bet.active) return { ok: false, reason: "对赌协议生效中" };
    if (s.squad.length >= 30)
      return { ok: false, reason: "一线队核心池已满 30 人" };
    const betCost = typeof hasPerk === "function" && hasPerk(s, "fin_clause_cut") ? 8.4 : 12;
    if (usableCash(s) + 0.001 < betCost)
      return { ok: false, reason: `可用现金不足 €${betCost}M` };
    if (!availableVeteranFreeAgents(s).length)
      return { ok: false, reason: "真实自由身老将池已用完" };
    return {
      ok: true,
      chance: null,
      label: `€${betCost}M 签嫡系 + 战绩对赌：下赛段未达标则免费解雇主帅`,
    };
  }
  if (kind === "fire") {
    const fireCost = round1(
      (s.coach.release_clause_m || 0) *
        (typeof hasPerk === "function" && hasPerk(s, "fin_clause_cut") ? 0.7 : 1),
    );
    if (s.cash + 0.001 < fireCost)
      return {
        ok: false,
        reason: `总现金不足违约金 €${fireCost}M`,
      };
    return {
      ok: true,
      chance: null,
      label: `支付违约金 €${fireCost}M，立即解雇清空话语权`,
    };
  }
  return { ok: false, reason: "未知操作" };
}

function doCounter(s, kind) {
  const av = counterAvailability(s, kind);
  if (!av.ok) return { ok: false, message: av.reason };
  if (kind === "fire") return fireCoach(s);
  if (kind === "media") {
    s.counterUses.media = true;
    s.cash = round1(s.cash - 5);
    recordLedger(s, "媒体放风反制主帅", -5);
    if (rng() < av.chance) {
      const drop = 11 + 4 * s.staff.pr.level;
      s.coach.power = clamp(s.coach.power - drop, 0, 100);
      s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
      s.trust = clamp(s.trust + 2, 0, 100);
      recordClubNews(s, "管理",
        "coach",
        "舆论反制",
        "媒体放风奏效！",
        `名记连发长文质疑战术僵化，${s.coach.name} 话语权 −${drop}。`,
        "good",
      );
      syncDominion(s);
      return {
        ok: true,
        message: `舆论战大捷！主帅话语权 −${drop}（现金 −€5M）。`,
      };
    }
    s.coach.power = clamp(s.coach.power + 4, 0, 100);
    s.lockerRoom = clamp(s.lockerRoom - 8, 0, 100);
    s.trust = clamp(s.trust - 3, 0, 100);
    if (s.staff.pr.level <= 2)
      addDelayedFlag(s, "media_leak_backfire", 2, 0.72, {
        reason: "低星公关放风反制主帅",
      });
    recordClubNews(s, "管理",
      "coach",
      "反噬",
      "媒体放风遭反咬",
      "公关粗糙被识破，更衣室 −8，且留下信源泄露隐患。",
      "bad",
    );
    syncDominion(s);
    return { ok: false, message: "放风被反咬！更衣室 −8、话语权 +4。" };
  }
  if (kind === "report") {
    s.counterUses.report = true;
    const lv = Math.max(s.staff.chief_scout.level, s.staff.cfo.level);
    if (rng() < av.chance) {
      const drop = 9 + 4 * lv;
      s.coach.power = clamp(s.coach.power - drop, 0, 100);
      s.coach.relation = clamp(s.coach.relation - 10, 0, 100);
      s.trust = clamp(s.trust + 4, 0, 100);
      recordClubNews(s, "管理",
        "coach",
        "制服组制衡",
        "专业报告打动董事会",
        `球探与财务联合数据报告生效：话语权 −${drop}，信任 +4。`,
        "good",
      );
      syncDominion(s);
      return { ok: true, message: `制衡成功！主帅话语权 −${drop}，信任 +4。` };
    }
    s.coach.power = clamp(s.coach.power + 3, 0, 100);
    s.trust = clamp(s.trust - 4, 0, 100);
    syncDominion(s);
    return { ok: false, message: "报告被主帅反驳，老板信任 −4。" };
  }
  if (kind === "bet") {
    const candidates = availableVeteranFreeAgents(s);
    if (!candidates.length)
      return { ok: false, message: "真实自由身老将池已用完。" };
    s.counterUses.bet = true;
    s.cash = round1(s.cash - 12);
    s.ffpMargin = round1(s.ffpMargin - 12);
    s.seasonStats.bought = round1(s.seasonStats.bought + 12);
    recordLedger(s, "战绩对赌签入嫡系", -12);
    const src = pickOne(candidates);
    s.betSeq = (s.betSeq || 0) + 1;
    const p = makeRealPlayer(s, src, {
      player_id: "bet_" + s.season + "_" + s.betSeq,
      wage_k: src.offer_wage_k,
      contract_years: 1,
      role_promise: "轮换奇兵",
      extraTraits: [COACH_TRUSTEE_TRAIT],
    });
    s.squad.push(p);
    joinClub(s, p, "主帅引援");
    completePurchase(s, null, p, 12);
    markSourceUidUsed(s, src.source_uid);
    s.coach.relation = clamp(s.coach.relation + 8, 0, 100);
    s.bet = { active: true, createdRound: s.round };
    recordClubNews(s, "管理",
      "coach",
      "捧杀对赌",
      "战绩对赌协议生效",
      `批准 €12M 签下主帅嫡系 ${src.name}（${src.position}，${src.age}岁，一年合同），下赛段未达标即可免费解雇主帅！`,
      "warn",
    );
    syncDominion(s);
    return {
      ok: true,
      message: "捧杀陷阱布下！下赛段战绩翻车即可零违约金换帅。",
    };
  }
  return { ok: false, message: "未知操作。" };
}

function extendCoach(s) {
  if (!s.coach || s.coach.isInterim || s.gameOver)
    return { ok: false, message: "当前无正式主帅可续约。" };
  if (s.coachExtendedThisSeason)
    return { ok: false, message: "本赛季已续约过主帅。" };
  if (usableCash(s) + 0.001 < 3)
    return { ok: false, message: "可用现金不足 €3M 续约签字费。" };
  s.cash = round1(s.cash - 3);
  recordLedger(s, `主帅续约·${s.coach.name}`, -3);
  s.coach.contract_years = (s.coach.contract_years || 1) + 2;
  s.coach.relation = clamp(s.coach.relation + 12, 0, 100);
  s.coach.power = clamp(s.coach.power - 4, 0, 100);
  s.coachExtendedThisSeason = true;
  recordClubNews(s, "教练",
    "coach",
    "主帅续约",
    `与 ${s.coach.name} 提前续约 2 年`,
    "投入 €3M 明确分工条款：主帅关系 +12，话语权 −4。",
    "good",
  );
  syncDominion(s);
  return {
    ok: true,
    message: `已与 ${s.coach.name} 续约 2 年（关系 +12，话语权 −4）。`,
  };
}

function backCoach(s) {
  if (!emergencySackUnlocked(s))
    return { ok: false, message: "未触发帅位危机。" };
  if (s.backedCoach)
    return { ok: false, message: "已表态死保主帅，正在考察期。" };
  const due = nextMatchRound(s);
  if (!due) return { ok: false, message: "收官阶段无法设考察期。" };
  s.coach.relation = clamp(s.coach.relation + 25, 0, 100);
  s.coach.power = clamp(s.coach.power + 6, 0, 100);
  s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
  s.backedCoach = { dueRound: due, startRank: s.rank };
  grantLeverage(s, "favor_coach_owe", {
    actorId: s.coach.coach_id,
    summary: `你在帅位危机中顶住压力死保 ${s.coach.name}，主帅欠你一份投名状。`,
  });
  recordClubNews(s, "管理",
    "coach",
    "死保主帅",
    `公开力保 ${s.coach.name}！`,
    `省下违约金且主帅关系 +25，但若下一赛段仍无起色，老板怒火将烧向你！`,
    "warn",
  );
  syncDominion(s);
  return {
    ok: true,
    message: `已公开力保 ${s.coach.name}（关系 +25）！下赛段必须止跌。`,
  };
}

function fireCoach(s) {
  if (!s.coach || s.gameOver || s.audit)
    return { ok: false, message: "当前无法解雇主帅。" };
  const cost = round1(
    (s.coach.release_clause_m || 0) *
      (typeof hasPerk === "function" && hasPerk(s, "fin_clause_cut") ? 0.7 : 1),
  );
  if (s.cash + 0.001 < cost)
    return { ok: false, message: `总现金不足违约金 €${cost}M。` };
  const nm = s.coach.name;
  if (s.coach.power >= 50 || s.coach.ability >= 80) {
    addDelayedFlag(s, "ex_coach_revenge", 3 + randi(0, 2), 0.8, { coach: nm });
    // 新东家必须在本联赛，只有客场实际相遇才播报。
    const peers = s.leagueTeams.filter((t) => !t.isPlayer);
    const next =
      peers[Math.floor(seasonRandom(s, "coach-" + nm)() * peers.length)];
    s.director.formerCoach = { name: nm, club: next.name };
  }
  if (typeof registerNemesis === "function") {
    registerNemesis(s, {
      kind: "coach",
      name: nm,
      reason: s.coach.power >= 50 ? "遭夺权解雇" : "中途被炒下课",
      heat: s.coach.power >= 60 ? 2 : 1,
    });
  }
  s.director.priorSystem = tacticalFamily(s.coach.tactic);
  s.cash = round1(s.cash - cost);
  s.coach = null;
  recordCoachTerm(s, s.clubId, null);
  closeCoachAgreements(s);
  s.bet = null;
  s.backedCoach = null;
  s.counterUses = {};
  s.negotiation = null;
  s.negotiations = [];
  if (cost > 0) recordLedger(s, `解雇主帅违约金·${nm}`, -cost);
  s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
  s.domino = { active: false, ticks: 0, sinceRound: null };
  recordClubNews(s, "教练",
    "coach",
    "中途换帅",
    `${nm} 黯然下课（违约金 €${cost}M）`,
    "话语权危机清空，请立即任命新帅或启用临时主帅。",
    "warn",
  );
  return { ok: true, message: `已解雇 ${nm}（−€${cost}M），请立即选帅。` };
}
function fireCoachToInterim(s) {
  const r = fireCoach(s);
  if (!r.ok) return r;
  setInterimCoach(s);
  recordClubNews(s, "教练",
    "coach",
    "临时接管",
    "助教团免费出任临时主帅过渡至夏窗",
    "话语权归零，省下名帅年薪，可从容等到夏窗再聘大牌。",
    "warn",
  );
  return { ok: true, message: "已解雇原主帅并由助教团免费临时过渡！" };
}
function appointPreseasonCoach(s, id: string) {
  const pick = coachMarket(s)
    .slice(0, 3)
    .find((c) => c.coach_id === id);
  if (
    s.round !== 2 ||
    s.director.tour ||
    !pick ||
    s.director.hired === s.season
  )
    return { ok: false, message: "当前不能更换季前人选" };
  const total = round1(
    (s.coach?.release_clause_m || 0) + pick.asking_wage_m_year,
  );
  if (usableCash(s) < total)
    return { ok: false, message: "违约金及首年工资共需 €" + total + "M" };
  if (s.coach) {
    const result = fireCoach(s);
    if (!result.ok) return result;
  }
  s.director.hired = s.season;
  return hireCoach(s, id);
}

function hireCoach(s, coachId, graduate?: CoachCandidate) {
  if (s.coach || s.gameOver)
    return { ok: false, message: "请先解雇现任主帅。" };
  // 退役球员转教练时使用原人物档案，同样支付首年年薪。
  const def =
    graduate ||
    COACH_BY_ID[coachId] ||
    (s.director.backup === coachId && s.director.intention) ||
    (s.newgenCoaches || []).find((c) => c.coach_id === coachId);
  if (!def) return { ok: false, message: "未知主帅。" };
  const cost = round1(def.asking_wage_m_year || 0);
  if (s.cash + 0.001 < cost)
    return { ok: false, message: `总现金不足首年年薪 €${cost}M。` };
  s.cash = round1(s.cash - cost);
  if (cost > 0) recordLedger(s, `聘任主帅·${def.name}`, -cost);
  if (
    s.director.priorSystem &&
    s.director.priorSystem !== tacticalFamily(def.tactic)
  )
    s.director.adapt = 4;
  s.coach = {
    ...copy(def),
    formation: coachFormationCode(def),
    power: def.initial_power,
    relation: s.director.backup === coachId ? 77 : 62,
    contract_years: 2,
    isInterim: false,
    hiredSeason: s.season,
  };
  freezeCoachFormations(s.coach);
  // 任期从实际签约的回合开始，同一回合换帅也要保留两段履历。
  breakLosingStreak(s, s.clubId, true);
  recordCoachTerm(s, s.clubId, s.coach);
  delete s.director.backup;
  delete s.director.intention;
  if (s.round >= 5) {
    s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
  }
  s.bet = null;
  s.backedCoach = null;
  s.counterUses = {};
  s.domino = { active: false, ticks: 0, sinceRound: null };
  recordClubNews(s, "教练",
    "coach",
    "新帅上任",
    `${def.name} 执掌教鞭！`,
    `战术「${def.tactic}」· 擅长阵型 ${coachFormationCode(def)}，执教力 ${def.ability}，初始话语权 ${def.initial_power}。`,
    "good",
  );
  syncDominion(s);
  return { ok: true, message: `${def.name} 正式上任（年薪 −€${cost}M）！` };
}
function hireInterim(s) {
  if (s.coach || s.gameOver)
    return { ok: false, message: "当前无需临时主帅。" };
  setInterimCoach(s);
  recordClubNews(s, "教练",
    "coach",
    "临时接管",
    "助教团免费出任临时主帅",
    "低成本过渡，话语权仅 6。",
    "warn",
  );
  return { ok: true, message: "已启用免费临时主帅过渡。" };
}
