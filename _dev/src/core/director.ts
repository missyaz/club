interface SeniorQuery {
  position?: string;
  league?: string;
  tactic?: string;
  minAge?: number;
  maxAge?: number;
  fee?: number;
  wage?: number;
  willingOnly?: boolean;
  contractYearOnly?: boolean;
}

function ensureDirector(s) {
  s.career.director ??= { clubs: {}, points: 0, skills: {}, history: [] };
  s.career.director.agents ??= [0, 0, 0];
  s.director ??= {
    version: 3,
    started: 0,
    relations: {},
    trips: [],
    reports: [],
    watched: [],
    inspected: [],
    fog: true,
    captain: s.squad.find((p) => p.profile?.captain)?.player_id,
  };
  // 老档首次计票前也要有看台基线，避免空值进入上座率与现金计算。
  s.director.fans ??= 60;
  // 这些统计按本任本季累计，不回推没有逐场记录的旧档。
  s.director.seasonLineupKeys ??= [];
  s.director.seasonFormations ??= [];
  s.director.tacticalDivergence ??= 0;
  // v2 的改选事件只在个人档案上留痕，升级后同步到阵容和反制入口。
  if (s.director.version === 2) {
    const captain =
      s.squad.find((p) => p.profile?.captain) ||
      findPlayer(s, s.director.captain);
    if (captain) assignCaptain(s, captain);
    s.director.version = 3;
  }
}

// 只保留已出具的评估和仍在生效的谈判限制，不复制候选球员库与整份市场。
function archiveTransferDesk(s) {
  const d = s.director;
  const window = currentWindowKey(s);
  const limits = {};
  for (const [id, state] of Object.entries<any>(s.market)) {
    if (state.signed || state.gone) continue;
    const target = getTargetDef(s, id);
    if (
      state.blacklistWindow === window ||
      (target &&
        (state.clubPatience < target.club_patience ||
          state.agentPatience < target.agent_patience))
    )
      limits[id] = state;
  }
  const inquiries = Object.fromEntries(
    Object.entries<any>(d.inquiries ?? {}).filter(
      ([, x]) => x.window === window,
    ),
  );
  return {
    estimates: d.estimates,
    inspected: d.inspected,
    limits,
    window,
    inquiries,
  };
}

function restoreTransferDesk(s, data, sameYear: boolean) {
  if (!data) return;
  const d = s.director;
  d.estimates = data.estimates;
  d.inspected = data.inspected;
  if (!sameYear || currentWindowKey(s) !== data.window) return;
  d.inquiries = data.inquiries;
  Object.assign(s.market, data.limits);
}

// 只保存会跨季发生变化的队属和财务，不递归复制总监履历、战报或整份世界。
function archiveClub(s) {
  const {
    relations,
    ban,
    cap,
    pendingBuyouts,
    captain,
    transferred,
    budgets,
    impeachUsedSeason,
    crisisHearingSeason,
    probationSeason,
    delegation,
    rival,
    v35,
    v40,
    philosophy,
    seasonPlan,
    wageAnchor,
    windowListedSales,
    staleListings,
  } = s.director;
  const { former, youth, level, hall, contracts } = s.world;
  return copy({
    season: s.season,
    left: s.career.seasons,
    relations,
    ban,
    cap,
    pendingBuyouts,
    captain,
    transferred,
    budgets,
    impeachUsedSeason,
    crisisHearingSeason,
    probationSeason,
    delegation,
    rival,
    v35,
    v40,
    philosophy,
    seasonPlan,
    wageAnchor,
    windowListedSales,
    staleListings,
    former,
    youth,
    level,
    hall,
    contracts,
    squad: s.squad,
    loanedPlayers: s.loanedPlayers,
    pendingBosman: s.pendingBosman,
    coach: s.coach,
    staff: s.staff,
    leversUsed: s.leversUsed,
    cash: s.cash,
    ffpMargin: s.ffpMargin,
    wageCap: s.wageCap,
    // 季中离任只保留已发生的账款，不能虚构终审拨款。
    budgetNext: s.audit?.budgetNext,
    wageCapNext: s.audit?.wageCapNext ?? s.wageCap,
    ownerArchetype: s.ownerArchetype,
    seasonAtExit: worldSeason(s),
    rosterYear: worldSeason(s),
    youthYear: worldSeason(s),
    // 赞助和青训属于俱乐部当季，辞职不重置已领首款、已处理候选及巡回状态。
    tour: s.director.tour,
    seasonDesk: {
      sponsor: s.sponsor,
      youthProspect: s.youthProspect,
      batch: s.world.batch,
      intake: s.director.intake,
      ledger: s.ledger,
      stats: s.seasonStats,
      cupRun: s.cupRun,
      theme: s.world.theme,
      fanMood: s.fanMood,
    },
    transferDeskArchive: archiveTransferDesk(s),
    // 返聘不可重抽刚经历的剧情，只带回仍在 36 回合冷却内的指纹。
    storyHistory: Object.fromEntries(
      Object.entries<number>(s.world.history).filter(
        ([, last]) => absTurn(s) - last < 36,
      ),
    ),
    receivables: s.receivables,
    payables: s.payables,
    usedSourceUids: s.usedSourceUids,
    newgenSeed: s.newgenSeed,
    newgenSeq: s.newgenSeq,
    newgenNames: s.newgenNames,
    scoutSeq: s.scoutSeq,
    youthSeq: s.youthSeq,
    betSeq: s.betSeq,
  });
}

function restoreClubObligations(s) {
  const prior = s.career.director.clubs[s.clubId];
  if (!prior) return;
  delete s.career.director.clubs[s.clubId];
  const elapsed =
    prior.seasonAtExit && s.career.sim
      ? s.career.sim.year - prior.seasonAtExit - 1
      : s.career.seasons - prior.left;
  s.director.relations = prior.relations;
  if (!prior.squad) {
    // 旧档只保存应付及关系。离任期间到期的款项已归属往季，不再扣新赛季预算。
    s.payables = prior.payables
      .filter((p) => p.dueSeason > prior.season + elapsed)
      .map((p) => ({ ...p, dueSeason: p.dueSeason - prior.season - elapsed }));
    settleClubAccounts(s);
    return;
  }

  // 直接接任旧档也只补离任后已结束的赛季，同季返聘保留外租和培养进度。
  advancePriorYouth(
    s,
    s.clubId,
    prior,
    (prior.seasonAtExit ?? prior.left) + elapsed + 1,
  );
  const {
    left,
    seasonAtExit,
    rosterYear,
    youthYear,
    tour,
    seasonDesk,
    transferDeskArchive,
    storyHistory,
    paidThrough,
    currentLedger,
    relations,
    ban,
    cap,
    pendingBuyouts,
    captain,
    transferred,
    budgets,
    impeachUsedSeason,
    crisisHearingSeason,
    probationSeason,
    delegation,
    rival,
    v35,
    v40,
    philosophy,
    seasonPlan,
    wageAnchor,
    windowListedSales,
    staleListings,
    former,
    youth,
    level,
    hall,
    contracts,
    budgetNext,
    wageCapNext,
    ...club
  } = prior;
  Object.assign(s, club);
  if (storyHistory) s.world.history = storyHistory;
  restoreTransferDesk(s, transferDeskArchive, elapsed === -1);
  Object.assign(s.director, {
    ban,
    cap,
    pendingBuyouts,
    captain,
    transferred,
    budgets,
    ...(impeachUsedSeason != null ? { impeachUsedSeason } : {}),
    ...(crisisHearingSeason != null ? { crisisHearingSeason } : {}),
    ...(probationSeason != null ? { probationSeason } : {}),
    ...(delegation ? { delegation } : {}),
    ...(rival ? { rival } : {}),
    ...(v35 ? { v35 } : {}),
    ...(v40 ? { v40 } : {}),
    ...(philosophy ? { philosophy } : {}),
    ...(seasonPlan ? { seasonPlan } : {}),
    ...(wageAnchor ? { wageAnchor } : {}),
    ...(windowListedSales ? { windowListedSales } : {}),
    ...(staleListings ? { staleListings } : {}),
  });
  Object.assign(s.world, { former, youth, level, hall, contracts });
  const joiningRound = s.round;
  // 旧档队内季序可能与世界季序不同。已在读档时补过的年份不能在接任时重算。
  const accountedYears = rosterYear
    ? rosterYear - (seasonAtExit ?? prior.season)
    : 0;
  // 逐季还原原队账本，已付尾款只影响到期季的现金和合规余额。
  for (let gap = 0; gap <= elapsed; gap++) {
    const finance = clubDef(s).finance;
    // 后台已经支付的年份只推进人员，不重复领拨款和扣工资。
    if (paidThrough === undefined || s.season >= paidThrough) {
      const settlement = annualWageSettlement(s, {
        budgetNext: gap === 0 ? budgetNext : finance.transfer_budget_m,
      });
      s.cash = settlement.cashAfter;
      s.ffpMargin = round1(
        finance.ffp_margin_m * 0.85 +
          Math.max(0, s.ffpMargin) * 0.3 -
          settlement.shortfall,
      );
      s.wageCap = wageCapNext;
    }
    const needsAging = gap >= accountedYears;
    if (needsAging) tickLoans(s);
    s.season++;
    if (needsAging) ageBackgroundSquad(s.squad);
    // 返聘只补离队后的旧将年龄，超龄前的青年队年份已按季结算。
    for (const p of s.world.former) {
      if (!p.retired && (p.departed == null || p.departed < s.season - 1)) {
        p.age++;
        if (p.age >= 36) p.retired = true;
      }
    }
    if (s.coach && --s.coach.contract_years <= 0) s.coach = null;
    s.ledger = [];
    s.seasonStats = freshSeasonStats();
    settleClubAccounts(s);
    arrivePendingBosman(s);
    // 离任期间已度过整个受罚窗口，冬窗可正常完成积压的注册。
    if (gap < elapsed) {
      s.round = 8;
      arrivePendingBosman(s);
      registerPendingBuyouts(s);
      s.round = 1;
    }
  }
  s.round = joiningRound;
  if (s.season === paidThrough) s.ledger.unshift(...currentLedger);
  if (s.director.ban !== currentWindowKey(s)) delete s.director.ban;
  if (s.director.cap !== currentWindowKey(s)) delete s.director.cap;
  const resume = elapsed === -1 && seasonDesk;
  if (resume) {
    s.sponsor = seasonDesk.sponsor;
    s.youthProspect = seasonDesk.youthProspect;
    s.world.batch = seasonDesk.batch;
    s.world.theme = seasonDesk.theme;
    s.director.intake = seasonDesk.intake;
    s.director.tour = tour;
    s.ledger = seasonDesk.ledger;
    s.seasonStats = seasonDesk.stats;
    s.cupRun = seasonDesk.cupRun;
    s.fanMood = seasonDesk.fanMood;
  } else if (elapsed >= 0) s.sponsor = null;
  s.news = s.news.filter((item) => item.season === s.season);
  s.world.facts = s.world.facts.filter((f) => !f.text.includes(" · 在册 · "));
  for (const p of s.squad) remember(s, "在册 · " + p.position, p);
  NEWGEN.refreshMarkets(s);
  return !!resume;
}

// 直接复用打包的 FM 一线队名单，避免在存档中复制全库。
const seniorIndex = CLUBS_DB.clubs.flatMap((c) =>
  c.core_squad.map((player) => ({ player, club: c.club_id })),
);
const seniorOptions = {
  position: [...new Set(seniorIndex.map((x) => x.player.position))],
  league: LEAGUES.slice(),
  tactic: [...new Set(TACTICS.map(tacticalFamily))],
};

// 每份报告冻结评估当日真值和估值。读档和换球探都不会改变原始判断。
function scoutEstimate(s, t) {
  const id = t.player_id ?? t.id;
  const level = s.staff.chief_scout.level;
  const network = getScoutBonus(s);
  const width = Math.max(1, [11, 11, 7, 3][level] - network);
  const estimate = (actual: number, kind: string) => {
    const roll = stableUnitHash(s.newgenSeed + "|" + id + "|" + kind);
    const offset = s.director.fog
      ? Math.floor(roll * (2 * width + 1)) - width
      : 0;
    const predicted = clamp(actual + offset, 1, 99);
    const lo = clamp(
      Math.floor((actual + predicted - width) / 2),
      1,
      99 - width,
    );
    return { actual, predicted, range: lo + "–" + (lo + width) };
  };
  return {
    id,
    name: t.name,
    key: marketPerson(t),
    turn: worldTurn(s),
    level,
    network,
    ca: estimate(t.true_ability ?? t.ability, "能力"),
    pa: estimate(t.potential, "潜力"),
  };
}

function freezeEstimate(s, t) {
  const reports = (s.director.estimates ??= {});
  const id = t.player_id ?? t.id;
  return (reports[id] ??= scoutEstimate(s, t));
}

function revealEstimate(s, p) {
  for (const report of Object.values<any>(s.director.estimates ?? {})) {
    if (report.key === worldPersonKey(p) || report.id === p.player_id)
      report.revealed = true;
  }
}

// 对外展示即出具初评，和精查、换球探、切换迷雾及签约后复盘共用同一份快照。
function scoutView(s, t) {
  return scoutPreview(s, t, freezeEstimate(s, t));
}

// 全库筛选和内部估价只试算。没有真正展示的数千名候选不应写入存档。
function scoutPreview(s, t, report = null) {
  const d = s.director;
  const id = t.player_id ?? t.id;
  const estimate = report ?? d.estimates?.[id] ?? scoutEstimate(s, t);
  const known = !d.fog || d.inspected.includes(id) || !!estimate.revealed;
  const concern =
    t.hidden_injury_risk || t.traits.some((x) => /伤|玻璃/.test(x));
  return {
    known,
    ability: known ? String(t.true_ability ?? t.ability) : estimate.ca.range,
    potential: known ? String(t.potential) : estimate.pa.range,
    note: known
      ? concern
        ? "建议复查负荷记录"
        : t.traits.join(" · ")
      : "估计能力 " +
        estimate.ca.predicted +
        "，潜力 " +
        estimate.pa.predicted +
        " · 待精查",
  };
}

function inspectTarget(s, id: string) {
  const free = s.bosmanTargets.find((target) => target.id === id);
  const t = free || getTargetDef(s, id);
  if (
    !t ||
    (free
      ? free.signed || free.lost || s.round !== 8
      : !isTargetAvailable(s, id)) ||
    scoutPreview(s, t).known
  )
    return { ok: false, message: "当前无需考察" };
  const paid = consumeAp(s, 1, 0);
  if (!paid.ok) return paid;
  freezeEstimate(s, t).revealed = true;
  s.director.inspected.push(id);
  return { ok: true, message: t.name + " 的详细报告已解锁" };
}

// 预览与真正派遣共用年龄边界。所有错误在扣除 AP 和登记任务之前返回。
function seniorQueryError(q: SeniorQuery) {
  for (const age of [q.minAge, q.maxAge]) {
    if (age != null && (!Number.isInteger(age) || age < 15 || age > 45))
      return "年龄请填 15–45 岁的整数";
  }
  if (q.minAge > q.maxAge) return "最小年龄不能大于最大年龄";
  for (const limit of [q.fee, q.wage]) {
    if (limit != null && (!Number.isFinite(limit) || limit < 0))
      return "报价和周薪上限不能小于 0";
  }
  return "";
}

function seniorSearch(s, q: SeniorQuery) {
  const error = seniorQueryError(q);
  if (error) return { ok: false, message: error };
  const paid = consumeAp(s, 1, 0);
  if (!paid.ok) return paid;
  s.director.trips.push({ q: copy(q), due: absTurn(s) + 1 });
  return { ok: true, message: "已派遣一线队球探，下回合提交报告" };
}

function deliverSeniorReports(s) {
  const d = s.director;
  while (d.trips.length && d.trips[0].due <= absTurn(s)) {
    const { q } = d.trips.shift();
    const existing = new Map(
      allMarketTargets(s).map((t) => [marketPerson(t), t] as const),
    );
    const excluded = new Set(
      [...s.squad, ...s.loanedPlayers, ...s.pendingBosman].map(worldPersonKey),
    );
    const priorReports = new Set(d.reports.flatMap((r) => r.ids));
    const pool = [];
    const filterWilling = q.willingOnly !== false;
    const clubRep = effectiveClubRep(s);
    const oopPositions = new Set(
      selectBestXI(s)
        .slots.filter((sl) => !sl.exact || !sl.playerId)
        .map((sl) => sl.scoutPos || sl.label),
    );
    let skippedRefuse = 0;
    // 按交付日的合同与联赛筛选，不能把已转队的人再次报告为原队球员。
    for (const { clubId, league } of worldClubList(s)) {
      if (clubId === s.clubId || (q.league && q.league !== league)) continue;
      for (const p of worldRoster(s, clubId)) {
        const key = worldPersonKey(p);
        if (
          excluded.has(key) ||
          p.incoming ||
          p.retired ||
          p.age > 40 ||
          p.age < q.minAge ||
          p.age > q.maxAge ||
          (q.contractYearOnly && p.contract_years !== 1) ||
          (q.position && q.position !== p.position) ||
          (q.tactic && !fitsSystem(p, q.tactic))
        )
          continue;
        const known: any = existing.get(key);
        const same = known && currentSeller(s, known) === clubId;
        const t = same ? known : seniorTarget(s, p, clubId);
        if (
          priorReports.has(t.player_id) ||
          (same && !isTargetAvailable(s, t.player_id)) ||
          (!same && targetReserved(s, t)) ||
          effectiveAskingFee(s, t) > q.fee ||
          marketWage(s, t.desired_wage_k) > q.wage
        )
          continue;
        const will = transferWillingness(s, t);
        if (filterWilling && !will.allowed && !will.loanOnly) {
          skippedRefuse++;
          continue;
        }
        const fit = fitsSystem(t, s.coach?.tactic);
        const priority = t.age <= 21 && d.relations[t.source_club_name] >= 20;
        const gapBonus = oopPositions.has(t.position) ? 30 : 0;
        const renownFit = Math.max(
          0,
          25 - Math.round(Math.abs(effectivePlayerRenown(t) - clubRep) / 100),
        );
        const sTier = sellerProtectionTier(s, t);
        const sellableBonus = sTier.tier === "T3" ? 45 : sTier.tier === "T2" ? 20 : -35;
        const score =
          (priority ? 400 : 0) +
          (fit ? 200 : 0) +
          gapBonus +
          renownFit +
          sellableBonus +
          parseInt(scoutPreview(s, t).ability);
        pool.push({ t, score });
        excluded.add(key);
      }
    }
    pool.sort(
      (a, b) => b.score - a.score || a.t.player_id.localeCompare(b.t.player_id),
    );
    // 扩大至最多 6 人并按预算与定位分层推荐，避免每次只探出 3 名买不起的超巨
    const budget = Math.max(8, usableCash(s));
    const picked: any[] = [];
    const pickedIds = new Set<string>();
    const clubCounts = new Map<string, number>();
    const tryPick = (item: any, maxPerClub = 2) => {
      if (!item || picked.length >= 6 || pickedIds.has(item.t.player_id)) return false;
      const cname = item.t.source_club_name || "";
      if (cname && (clubCounts.get(cname) || 0) >= maxPerClub) return false;
      picked.push(item);
      pickedIds.add(item.t.player_id);
      if (cname) clubCounts.set(cname, (clubCounts.get(cname) || 0) + 1);
      return true;
    };
    const openPool = pool.filter((x) => sellerProtectionTier(s, x.t).tier !== "T1");
    const usePool = openPool.length >= 3 ? openPool : pool;
    const affordable = usePool.filter((x) => effectiveAskingFee(s, x.t) <= budget * 0.8);
    const prospects = usePool.filter(
      (x) => (x.t.age || 25) <= 23 && effectiveAskingFee(s, x.t) <= budget * 1.15,
    );
    const primeFits = usePool.filter(
      (x) =>
        effectiveAskingFee(s, x.t) > budget * 0.45 &&
        effectiveAskingFee(s, x.t) <= budget * 1.2,
    );
    // 2 名预算内高性价比 + 2 名即战力 + 1 名潜力新星 + 其余按综合分补满 6 人
    for (const item of affordable) {
      if (picked.length >= 2) break;
      tryPick(item, 1);
    }
    for (const item of primeFits) {
      if (picked.length >= 4) break;
      tryPick(item, 1);
    }
    for (const item of prospects) {
      if (picked.length >= 5) break;
      tryPick(item, 1);
    }
    for (const item of pool) {
      if (picked.length >= 6) break;
      tryPick(item, 2);
    }
    const ids = picked.map(({ t }) => publishTarget(s, t));
    d.reports.unshift({ q, ids, skippedRefuse, turn: absTurn(s) });
    const skipNote = skippedRefuse
      ? `（已自动略过 ${skippedRefuse} 名声望落差过大球星）`
      : "";
    addNews(
      s,
      "transfer",
      "一线队球探",
      "考察结束",
      ids.length
        ? `推荐 ${ids.length} 人，请查看球探报告${skipNote}`
        : `暂无匹配，请调整条件${skipNote}`,
      "info",
    );
  }
}
