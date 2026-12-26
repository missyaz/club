interface SeniorQuery {
  position?: string;
  league?: string;
  tactic?: string;
  minAge?: number;
  maxAge?: number;
  fee?: number;
  wage?: number;
  willingOnly?: boolean;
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
  // v2 的改选事件只在个人档案上留痕，升级后同步到阵容和反制入口。
  if (s.director.version === 2) {
    const captain =
      s.squad.find((p) => p.profile?.captain) ||
      findPlayer(s, s.director.captain);
    if (captain) assignCaptain(s, captain);
    s.director.version = 3;
  }
}

// 只保存会跨季发生变化的队属和财务，不递归复制总监履历、战报或整份世界。
function archiveClub(s) {
  const { relations, ban, cap, pendingBuyouts, captain, transferred, budgets } =
    s.director;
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
    budgetNext: s.audit.budgetNext,
    wageCapNext: s.audit.wageCapNext,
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
  const elapsed = s.career.seasons - prior.left;
  s.director.relations = prior.relations;
  if (!prior.squad) {
    // 旧档只保存应付及关系。离任期间到期的款项已归属往季，不再扣新赛季预算。
    s.payables = prior.payables
      .filter((p) => p.dueSeason > prior.season + elapsed)
      .map((p) => ({ ...p, dueSeason: p.dueSeason - prior.season - elapsed }));
    settleClubAccounts(s);
    return;
  }

  const {
    left,
    relations,
    ban,
    cap,
    pendingBuyouts,
    captain,
    transferred,
    budgets,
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
  Object.assign(s.director, {
    ban,
    cap,
    pendingBuyouts,
    captain,
    transferred,
    budgets,
  });
  Object.assign(s.world, { former, youth, level, hall, contracts });
  // 逐季还原原队账本，已付尾款只影响到期季的现金和合规余额。
  for (let gap = 0; gap <= elapsed; gap++) {
    const finance = clubDef(s).finance;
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
    tickLoans(s);
    s.season++;
    ageSquad(s);
    for (const p of [...s.world.former, ...s.world.youth]) {
      if (
        !p.retired &&
        p.departed !== s.season &&
        p.departed !== s.season - 1
      ) {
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
  if (s.director.ban !== currentWindowKey(s)) delete s.director.ban;
  if (s.director.cap !== currentWindowKey(s)) delete s.director.cap;
  s.sponsor = null;
  s.news = s.news.filter((item) => item.season === s.season);
  s.world.facts = s.world.facts.filter((f) => !f.text.includes(" · 在册 · "));
  for (const p of s.squad) remember(s, "在册 · " + p.position, p);
  NEWGEN.refreshMarkets(s);
  initCupRun(s);
}

// 直接复用打包的 FM 一线队名单，避免在存档中复制全库。
const seniorIndex = CLUBS_DB.clubs.flatMap((c) =>
  c.core_squad.map((player) => ({ player, club: c.club_id })),
);
const seniorOptions = {
  position: [...new Set(seniorIndex.map((x) => x.player.position))],
  league: [...new Set(CLUBS_DB.clubs.map((c) => c.league))],
  tactic: [...new Set(TACTICS.map(tacticalFamily))],
};

function scoutView(s, t) {
  const known =
    !s.director.fog || s.director.inspected.includes(t.player_id ?? t.id);
  const error = [11, 11, 7, 3][s.staff.chief_scout.level];
  const estimate = (v: number) => {
    if (known) return String(v);
    const step = error + 1;
    const lo = Math.floor((v - 1) / step) * step + 1;
    return lo + "–" + Math.min(99, lo + error);
  };
  const concern =
    t.hidden_injury_risk || t.traits.some((x) => /伤|玻璃/.test(x));
  return {
    known,
    ability: estimate(t.true_ability ?? t.ability),
    potential: estimate(t.potential),
    note: known
      ? concern
        ? "建议复查负荷记录"
        : t.traits.join(" · ")
      : "待实地考察",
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
    scoutView(s, t).known
  )
    return { ok: false, message: "当前无需考察" };
  const paid = consumeAp(s, 1, 0);
  if (!paid.ok) return paid;
  s.director.inspected.push(id);
  return { ok: true, message: t.name + " 的详细报告已解锁" };
}

function seniorSearch(s, q: SeniorQuery) {
  if (
    q.minAge > q.maxAge ||
    Object.values(q).some(
      (v) => typeof v === "number" && (!Number.isFinite(v) || v < 0),
    )
  )
    return { ok: false, message: "请检查年龄范围及预算" };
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
      allMarketTargets(s).map((t) => [sourceUidOf(t), t] as const),
    );
    const excluded = new Set(
      [
        ...s.squad,
        ...s.loanedPlayers,
        ...s.world.former,
        ...(s.pendingBosman || []),
        ...d.reports.flatMap((r) => r.ids.map((id) => getTargetDef(s, id))),
      ]
        .filter(Boolean)
        .map(sourceUidOf),
    );
    // 按交付时的联赛分组筛选，英冠以下的候补队不进入当前九个联赛的考察名单。
    const eligibleClubs = new Set(
      CLUBS_DB.clubs.filter((c) => {
        if (c.club_id === s.clubId) return false;
        const league = englishLeagueFor(s.career.director.england, c);
        return league && (!q.league || q.league === league);
      }).map((c) => c.club_id),
    );
    const pool = [];
    const filterWilling = q.willingOnly !== false;
    const clubRep = effectiveClubRep(s);
    const oopPositions = new Set(
      selectBestXI(s)
        .slots.filter((sl) => !sl.exact || !sl.playerId)
        .map((sl) => sl.scoutPos || sl.label),
    );
    let skippedRefuse = 0;
    for (const { player: p, club } of seniorIndex) {
      const uid = sourceUidOf(p);
      if (
        !uid ||
        !eligibleClubs.has(club) ||
        excluded.has(uid) ||
        d.transferred?.includes(uid)
      )
        continue;
      const known: any = existing.get(uid);
      if (
        known ? !isTargetAvailable(s, known.player_id) : isSourceUidUsed(s, uid)
      )
        continue;
      const age = p.age + s.season - 1;
      if (
        age > 40 ||
        age < q.minAge ||
        age > q.maxAge ||
        (q.position && q.position !== p.position) ||
        (q.tactic && !fitsSystem(p, q.tactic))
      )
        continue;
      const t = known || {
        ...p,
        age,
        player_id: "senior_" + uid,
        true_ability: p.ability,
        fair_value_m: p.market_value_m,
        asking_fee_m: p.market_value_m,
        desired_wage_k: p.wage_k,
        desired_role: p.role_promise,
        club_patience: 3,
        agent_patience: 3,
        sourceClub: club,
      };
      if (
        effectiveAskingFee(s, t) > q.fee ||
        marketWage(s, t.desired_wage_k) > q.wage
      )
        continue;
      const will = transferWillingness(s, t);
      if (filterWilling && !will.allowed && !will.loanOnly) {
        skippedRefuse++;
        continue;
      }
      const report = scoutView(s, t);
      const fit = fitsSystem(t, s.coach?.tactic);
      const priority = t.age <= 21 && d.relations[t.source_club_name] >= 20;
      const gapBonus = oopPositions.has(t.position) ? 80 : 0;
      const renownFit = Math.max(
        0,
        60 - Math.round(Math.abs(effectivePlayerRenown(t) - clubRep) / 40),
      );
      pool.push({
        t,
        score:
          (priority ? 200 : 0) +
          (fit ? 100 : 0) +
          gapBonus +
          renownFit +
          parseInt(report.ability),
        known,
      });
      excluded.add(uid);
    }
    // 只注册最终入选的目标，挂牌球员复用原有耐心与交易状态。
    pool.sort(
      (a, b) => b.score - a.score || a.t.player_id.localeCompare(b.t.player_id),
    );
    const ids = pool.slice(0, 3).map(({ t, known }) => {
      if (!known) {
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
      }
      return t.player_id;
    });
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
