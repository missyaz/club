/* ============================================================
 * 足球总监模拟器 · 赛季审计、下赛季结算与跳槽邀约（自 engine.ts 拆出）
 * ============================================================ */
/* ---------- 赛季审计与下赛季 ---------- */
function calcMarketValue(p) {
  return NEWGEN.marketValue(
    p.age, p.ability ?? p.true_ability, prospectPotentialBasis(p),
    p.position, p.contract_years, p.honorPct,
  );
}

// S-03：跳槽邀约按声望档位分层——声望越高，可选择的高声望俱乐部越多（动态覆盖全库 172 队）。
const ELITE_OFFER_TIERS = [
  {
    key: "elite",
    label: "高声望豪门",
    minRep: 8100,
    maxRep: 99999,
    fallback: ["esp_mad_white", "fra_par_crown"],
  },
  {
    key: "balanced",
    label: "均衡劲旅",
    minRep: 7000,
    maxRep: 8099,
    fallback: ["ita_mil_inter", "ger_dor_yellow"],
  },
  {
    key: "rebuild",
    label: "重建挑战队",
    minRep: 0,
    maxRep: 6999,
    fallback: ["eng_man_red", "eng_south_gulls"],
  },
];

function eliteOffersFor(s, divisions = s.career.director.england) {
  if (s.scenario) return [];
  const rep = Number(s.career.reputation) || 0;
  const tiers =
    rep >= 85
      ? ELITE_OFFER_TIERS
      : rep >= 75
        ? ELITE_OFFER_TIERS.slice(1)
        : ELITE_OFFER_TIERS.slice(2);
  // 低声望只开放重建队，每次仍提供三份不同工作。
  while (tiers.length < 3) tiers.push(ELITE_OFFER_TIERS[2]);
  const offers = [];
  const usedIds = new Set([s.clubId]);
  const r = seasonRandom(s, "elite-offers");
  for (const tier of tiers) {
    let candidates = CLUBS_DB.clubs
      .filter((c) => {
        if (usedIds.has(c.club_id) || !domesticLeague(s, c.club_id, true))
          return false;
        const cr = worldReputation(s, c.club_id);
        return cr >= tier.minRep && cr <= tier.maxRep;
      })
      .sort(
        (a, b) =>
          worldReputation(s, b.club_id) - worldReputation(s, a.club_id) ||
          b.finance.transfer_budget_m - a.finance.transfer_budget_m ||
          a.club_id.localeCompare(b.club_id),
      );
    if (!candidates.length) {
      candidates = tier.fallback
        .filter(
          (id) =>
            !usedIds.has(id) && CLUB_BY_ID[id] && domesticLeague(s, id, true),
        )
        .map((id) => CLUB_BY_ID[id]);
    }
    if (!candidates.length) continue;
    // 在该档位前几名高声望队中按赛季种子确定性挑 1 支，兼具多样性与可复现性。
    const topSlice = candidates.slice(0, Math.min(8, candidates.length));
    const c = topSlice[Math.floor(r() * topSlice.length)] || candidates[0];
    usedIds.add(c.club_id);
    // 邀约展示下赛季实际参加的联赛及对应考核目标。
    const league = domesticLeague(s, c.club_id, true);
    const board = boardForLeague(c, league, divisions);
    const record = footballWorld(s).clubs[c.club_id];
    offers.push({
      clubId: c.club_id,
      name: c.display_name,
      league,
      tier: tier.key,
      tierLabel: tier.label,
      budget: record?.cash ?? c.finance.transfer_budget_m,
      wageCap: record?.wageCap ?? c.finance.wage_cap_k,
      goal: board.goal_label,
      target: board.target_max_rank,
      difficulty: c.difficulty,
      ownerStyle: record?.owner
        ? OWNER_ARCHETYPES[record.owner].name
        : c.board.owner_style,
      ffp: record?.ffpMargin ?? c.finance.ffp_margin_m,
    });
  }
  return offers;
}

function runAudit(s) {
  if (s.audit || s.gameOver) return;
  normalizeCareer(s.career);
  settleOperations(s);
  const c = clubDef(s),
    target = s.board.target_max_rank;
  const trustBefore = s.trust;
  let trustDelta = 0;
  const notes = [];
  // 用结算前的联赛战报复盘，防止夏窗换人后重算旧赛季。
  const review = seasonPowerSummary(s);
  if (review) notes.push(review);
  let ffpPenalty = 0;

  if (s.career.director.skills.finance) s.ffpMargin = round1(s.ffpMargin + 3);
  // 先算已发生的超帽罚金，再按最终赤字处罚并重排名次。
  const wgInfo = wageOverInfo(s);
  const wgOver = wgInfo.tier > 0;
  if (wgOver) {
    const finExtra =
      typeof perkCounterPressure === "function"
        ? perkCounterPressure(s).auditExtraPenalty
        : 0;
    trustDelta -= wgInfo.trustPenalty + finExtra;
    notes.push(
      `周薪超出薪资帽（€${wgInfo.total}K / €${wgInfo.cap}K，超 ${(wgInfo.ratio * 100).toFixed(1)}%）：信任 −${wgInfo.trustPenalty + finExtra}${finExtra ? `（含资本流审查 −${finExtra}）` : ""}${wgInfo.ffpPenaltyM > 0 ? `、FFP −€${wgInfo.ffpPenaltyM}M` : ""}${wgInfo.tier === 3 ? "、下季引援预算 ×0.8" : ""}`,
    );
    if (wgInfo.ffpPenaltyM > 0) {
      s.ffpMargin = round1(s.ffpMargin - wgInfo.ffpPenaltyM);
      recordLedger(s, "超帽 FFP 罚金", -wgInfo.ffpPenaltyM);
    }
  }
  // 审查先预留夺冠合同奖金，以扣分后的最终名次决定实际支付和保级买断。
  const titleReserve =
    playerRank(s) === 1 ? s.squad.filter((p) => p.terms?.title).length * 6 : 0;
  const assessedMargin = round1(s.ffpMargin - titleReserve);
  const nextWindow = s.season + 1 + "-summer";
  if (assessedMargin <= -10 || s.pointsDeducted >= 6) {
    ffpPenalty =
      s.pointsDeducted ||
      Math.min(10, 6 + Math.floor((-assessedMargin - 10) / 5));
    if (!s.pointsDeducted) applyPointsDeduction(s, ffpPenalty);
    s.director.ban = nextWindow;
    trustDelta -= 6;
    notes.push("重度违规，扣 " + ffpPenalty + " 分，下个夏窗禁止注册");
    remember(s, "FFP 余量 €" + assessedMargin + "M · " + notes.at(-1), null, "财政");
  } else if (assessedMargin < 0) {
    const fine = round1(-assessedMargin * 0.2);
    s.director.cap = nextWindow;
    s.cash = round1(s.cash - fine);
    recordLedger(s, "FFP 罚款", -fine);
    notes.push("轻度违规，罚款 €" + fine + "M，下个夏窗净投入上限 €0M");
    remember(s, "FFP 余量 €" + assessedMargin + "M · " + notes.at(-1), null, "财政");
  }
  // 先完成财务扣分，再按最终名次结算升降级；读档和留任复用本次结果。
  const promotion = resolveDomesticSeason(s);
  const finalRank = playerRank(s);
  // 已签合同不受之后夺冠或换帅影响，旧档沿用原来的前四条款。
  if (s.sponsor?.id === "balanced" && finalRank <= (s.sponsor.targetRank ?? 4))
    tourRevenue(s, finalRank === 1 ? 18 : 8, "赞助成绩对赌");
  settlePersonalTerms(s, finalRank);
  closeIncoming(s, finalRank);
  s.rank = finalRank;
  const met = finalRank <= target;
  if (met) {
    const extra = finalRank === 1 ? 10 : finalRank < target ? 4 : 0;
    const theme = typeof currentSeasonTheme === "function" ? currentSeasonTheme(s) : null;
    const austerityBonus = theme?.id === "austerity" ? 4 : 0;
    trustDelta += 12 + extra + austerityBonus;
    notes.push(
      `达成目标「${s.board.goal_label}」（第 ${finalRank} 名）：信任 +${12 + extra + austerityBonus}${austerityBonus ? "（含紧缩年达标奖 +4）" : ""}`,
    );
    if (theme?.id === "election_year" && s.career) {
      s.career.reputation = clamp((s.career.reputation || 60) + 4, 0, 100);
      notes.push("换届年达标：董事会盛赞，个人声望额外 +4");
    }
  } else {
    const d = Math.min(38, 8 + (finalRank - target) * 2);
    trustDelta -= d;
    notes.push(
      `未达目标「${s.board.goal_label}」（第 ${finalRank} 名）：信任 −${d}`,
    );
  }

  const ownerAudit = ownerAuditHook(s, { finalRank, met });
  if (ownerAudit.trustDelta) trustDelta += ownerAudit.trustDelta;
  for (const n of ownerAudit.notes) notes.push(n);

  const prize = met ? (finalRank === 1 ? 32 : finalRank <= 4 ? 22 : 14) : 6;
  s.cash = round1(s.cash + prize);
  notes.push(`联赛分红奖金：现金 +€${prize}M`);
  recordLedger(s, "联赛分红奖金", prize);

  let bonusPaid = 0;
  if (finalRank <= 4) {
    for (const p of s.squad)
      if (p.bonusClause && p.bonusAmount) {
        bonusPaid += p.bonusAmount;
        p.bonusClause = false;
        p.bonusAmount = 0;
      }
    if (bonusPaid > 0) {
      s.cash = round1(s.cash - bonusPaid);
      recordLedger(s, "转会浮动奖金兑现", -bonusPaid);
      notes.push(`进前四浮动奖金兑现：现金 −€${bonusPaid}M`);
    }
  }
  let incentivePaid = 0;
  if (met || finalRank <= 4) {
    for (const p of s.squad) {
      const inc = Number(p.terms?.incentiveBonusM) || 0;
      if (inc > 0) incentivePaid = round1(incentivePaid + inc);
    }
    if (incentivePaid > 0) {
      s.cash = round1(s.cash - incentivePaid);
      s.ffpMargin = round1(s.ffpMargin - incentivePaid);
      recordLedger(s, "球员绩效激励奖金", -incentivePaid);
      notes.push(`绩效激励合同达标兑现：现金/FFP −€${incentivePaid}M`);
    }
  }

  const philEval =
    typeof evaluatePhilosophySeason === "function"
      ? evaluatePhilosophySeason(s)
      : null;
  if (philEval && s.director?.seasonPlan?.confirmed && philEval.honored) {
    trustDelta += 2;
    notes.push(`践行「${philEval.philosophy.name}」俱乐部哲学：董事会信任额外 +2`);
  }

  const newTrust = clamp(s.trust + trustDelta, 0, 100);
  s.trust = newTrust;
  const missBy = finalRank - target;
  const fired =
    newTrust <= 0 || (!met && newTrust < 26) || (missBy >= 8 && newTrust < 40);

  let budgetNext = c.finance.transfer_budget_m;
  if (met) budgetNext *= finalRank === 1 ? 1.25 : 1.1;
  else budgetNext *= newTrust < 40 ? 0.65 : 0.8;
  if (wgInfo.tier === 3) budgetNext *= 0.8;
  budgetNext = round1(budgetNext);

  let grade = "D";
  if (met && finalRank === 1) grade = "S";
  else if (met && newTrust >= 65) grade = "A";
  else if (met) grade = "B";
  else if (newTrust >= 45) grade = "C";

  const repBefore =
    typeof s.career.reputation === "number" ? s.career.reputation : 60;
  let repDelta = met
    ? finalRank === 1
      ? 22
      : finalRank < target
        ? 16
        : 11
    : -Math.min(18, 5 + Math.max(0, missBy) * 2);
  repDelta += ffpPenalty > 0 ? -6 : 2;
  if (wgOver) repDelta -= 2;
  const repAfter = clamp(repBefore + repDelta, 0, 100);
  s.career.reputation = repAfter;
  const netSpend = round1(
    (s.seasonStats.sold || 0) - (s.seasonStats.bought || 0),
  );

  let coachVerdict = "留任";
  if (s.coach) {
    if (!met && (newTrust < 28 || missBy >= 6)) {
      coachVerdict = "董事会解雇";
      // 先记录离任人和终审依据，清空教练席之后无法再从当前主帅获取姓名。
      remember(s, "董事会解雇主帅 " + s.coach.name + " · 联赛第 " + finalRank +
        " 名，目标前 " + target + " 名，董事会信任 " + newTrust, null, "教练");
      s.coach = null;
      recordCoachTerm(s, s.clubId, null);
      closeCoachAgreements(s);
      s.bet = null;
    } else if (!met && missBy >= 3) coachVerdict = "留任察看";
  } else coachVerdict = "空缺";

  const offerUnlocked =
    (met &&
      newTrust >= 68 &&
      (finalRank <= Math.max(2, target) || finalRank === 1)) ||
    (met && repAfter >= 75);
  const highlightSigning = s.lastSigning
    ? `转会窗签下的 ${s.lastSigning.name} 成为关键拼图，`
    : "";
  const boardComment = fired
    ? `最终仅列第 ${finalRank} 名且信任跌至 ${newTrust}，董事会认为本赛季竞技与经营均未达底线，决定即时终止你的总监任期。`
    : met
      ? `顶住赛季起伏锁定第 ${finalRank} 名顺利完成「${s.board.goal_label}」，${highlightSigning}${ffpPenalty > 0 ? "虽有 FFP 扣分隐忧，但" : "FFP 账本健康稳健，"}董事会批准你留任并批复下季基础预算 €${budgetNext}M！`
      : `最终位列第 ${finalRank} 名略逊于「${s.board.goal_label}」，但董事会认可你在更衣室与账本上的止损努力，决定再给一个赛季并批复 €${budgetNext}M 预算。`;

  const wageCapNext = wageCapForNextSeason(s, { met, finalRank, ffpPenalty });
  const gradeOfScore = (val: number) =>
    val >= 88 ? "S" : val >= 74 ? "A" : val >= 58 ? "B" : val >= 42 ? "C" : "D";
  const sportingScore = clamp(
    Math.round(
      (met ? 76 + (finalRank === 1 ? 22 : Math.max(0, (target - finalRank) * 4)) : Math.max(18, 60 - missBy * 7)) +
        (s.cupRun?.won ? 12 : s.cupRun?.stageIdx >= 3 ? 6 : 0),
    ),
    10,
    100,
  );
  const financeScore = clamp(
    Math.round(
      (s.ffpMargin >= 15 ? 88 : s.ffpMargin >= 0 ? 74 : Math.max(15, 55 + s.ffpMargin * 2)) -
        wgInfo.tier * 14 -
        (typeof leversUsedCount === "function" ? leversUsedCount(s) : 0) * 8 +
        (netSpend > 0 ? Math.min(10, Math.round(netSpend / 5)) : 0),
    ),
    10,
    100,
  );
  const promotedYouthCnt = s.squad.filter((p) => p.origin === "youth").length;
  const u23Cnt = s.squad.filter((p) => (p.age || 25) <= 23).length;
  const youthSalesM = round1(
    Math.max(
      (s.ledger || [])
        .filter((item) => item.season === s.season && item.amount > 0 && /青训/.test(String(item.label || "")))
        .reduce((sum, item) => sum + Number(item.amount || 0), 0),
      (s.world?.former || [])
        .filter((p) => p.origin === "youth" && Number(p.soldFee) > 0)
        .reduce((sum, p) => sum + Number(p.soldFee || 0), 0),
    ),
  );
  const youthScore = clamp(
    Math.round(
      36 +
        (s.world?.level || 1) * 7 +
        promotedYouthCnt * 12 +
        Math.min(18, u23Cnt * 3) +
        Math.min(20, Math.round(youthSalesM * 1.2)),
    ),
    15,
    100,
  );
  const fanMoodScore = fanSupport(s);
  const fansScore = clamp(
    Math.round(fanMoodScore * 0.65 + (s.director?.fans ?? 60) * 0.35),
    10,
    100,
  );
  const boardScore = clamp(
    Math.round(newTrust * 0.78 + (philEval ? philEval.score * 0.22 : 15)),
    10,
    100,
  );
  const scorecard = {
    overallScore: Math.round(
      (sportingScore + financeScore + youthScore + boardScore + fansScore) / 5,
    ),
    philosophy: philEval
      ? {
          id: philEval.philosophy.id,
          name: philEval.philosophy.name,
          honored: philEval.honored,
          score: philEval.score,
          summary: philEval.summary,
        }
      : null,
    dimensions: [
      {
        key: "sporting",
        label: "竞技成绩",
        score: sportingScore,
        grade: gradeOfScore(sportingScore),
        note: `联赛第 ${finalRank} 名（目标前 ${target}）${s.cupRun?.won ? ` · ${s.cupRun.name}夺冠` : ""}`,
      },
      {
        key: "finance",
        label: "财务健康",
        score: financeScore,
        grade: gradeOfScore(financeScore),
        note: `FFP ${s.ffpMargin >= 0 ? "+" : ""}€${round1(s.ffpMargin)}M · ${wgInfo.label}`,
      },
      {
        key: "youth",
        label: "青训产出",
        score: youthScore,
        grade: gradeOfScore(youthScore),
        note: `一线队青训 ${promotedYouthCnt} 人 · U23 共 ${u23Cnt} 人 · 青训变现 €${youthSalesM}M`,
      },
      {
        key: "board",
        label: "董事会信任",
        score: boardScore,
        grade: gradeOfScore(boardScore),
        note: `信任 ${Math.round(newTrust)}${philEval ? ` · 哲学「${philEval.philosophy.name}」${philEval.honored ? "达标" : "待加强"}` : ""}`,
      },
      {
        key: "fans",
        label: "球迷满意度",
        score: fansScore,
        grade: gradeOfScore(fansScore),
        note: `看台「${fanMoodMeta(s).label}」 · 支持度 ${Math.round(s.director?.fans ?? 60)}`,
      },
    ],
  };

  s.audit = {
    season: s.season,
    promotion,
    finalRank,
    target,
    met,
    missBy,
    trustBefore,
    trustDelta,
    newTrust: s.trust,
    wageOver: wgOver,
    wagePenaltyTier: wgInfo.tier,
    wageOverRatio: round1(wgInfo.ratio * 100),
    wageOverAnnualM: wgInfo.overAnnual,
    wageCapNext,
    ffpPenalty,
    ffpLimited: s.director.cap === nextWindow,
    prize,
    bonusPaid,
    notes,
    grade,
    coachVerdict,
    budgetNext,
    netSpend,
    repBefore,
    repDelta,
    reputation: repAfter,
    boardComment,
    scorecard,
  };
  reviewOperations(s);
  budgetNext = s.audit.budgetNext;
  const previousBest =
    s.career.bestRank == null ? null : Number(s.career.bestRank);
  s.career.seasons = (s.career.seasons || 0) + 1;
  if (finalRank === 1) s.career.titles = (s.career.titles || 0) + 1;
  s.career.bestRank =
    s.career.bestRank == null
      ? finalRank
      : Math.min(s.career.bestRank, finalRank);
  if (!s.career.clubs.includes(s.clubName)) s.career.clubs.push(s.clubName);
  if (finalRank === 1) {
    shiftFanMood(s, 1, "加冕联赛冠军");
    s.career.milestones.push({
      season: s.season,
      club: s.clubName,
      type: "title",
      text: `S${s.season} ${s.clubName} 联赛冠军`,
    });
    if (!s.career.achievements.includes("联赛冠军"))
      s.career.achievements.push("联赛冠军");
  }
  // 德甲看台分成计入本季夺冠带来的球迷反应。
  s.audit.leagueReward = settleLeagueReward(s, promotion, notes);
  // 先结清赞助、合同奖金及联赛分红，再封存财政声望并按新声望发出邀请。
  reviewFootballWorld(s);
  s.audit.eliteOffers = offerUnlocked ? eliteOffersFor(s, promotion?.next) : [];
  // 邀请发出时才记录相应空缺；单纯预览候选不能改变任何球队的人事。
  if (s.audit.eliteOffers.length) {
    advanceDirectorPosts(s);
    for (const offer of s.audit.eliteOffers) {
      const post = footballWorld(s).directorPosts[offer.clubId];
      openDirectorPost(post, worldTurn(s), "赛季换届邀请", worldTurn(s) + 3);
      offer.batch = post.batch;
    }
  }
  s.audit.eliteOffer = s.audit.eliteOffers[0] ?? null;
  if (previousBest == null || finalRank < previousBest) {
    s.career.milestones.push({
      season: s.season,
      club: s.clubName,
      type: "best-rank",
      text: `S${s.season} ${s.clubName} 历史最佳第 ${finalRank} 名`,
    });
  }
  if (repAfter >= 75 && !s.career.achievements.includes("声望达到 75"))
    s.career.achievements.push("声望达到 75");

  const reviews = tenureSigningReviews(s);
  s.career.director.history.push({
    club: s.clubName,
    league: s.league,
    nextLeague: promotion?.nextLeague,
    promotion: promotion?.summary,
    season: s.season,
    finalRank,
    netSpend,
    champion: finalRank === 1,
    cup: [s.cupRun, s.domesticCupRun].filter((run) => run?.won).map((run) => run.name).join("、"),
    cupSummary: [s.cupRun, s.domesticCupRun].filter(Boolean).map((run) =>
      run.qualified === false ? run.name :
        `${run.name}${run.won ? "夺冠" : run.eliminated ? "出局" : "在战"}（+€${run.earnedM}M）`,
    ).join(" · "),
    moment: s.vipBoxReport?.matchLabel,
    reviews,
    best: reviews[0],
    worst: reviews.at(-1),
    fan:
      s.fanFeed?.find((x) => x.season === s.season && x.kind === "boomerang") ||
      s.fanFeed?.find((x) => x.season === s.season),
  });
  s.director.exits = [];
  s.audit.poster = buildPosterLines(s);
  s.career.director.history.at(-1).poster = s.audit.poster;
  const scenarioResult = evaluateScenarioAudit(s, {
    finalRank,
    met,
    fired,
    netSpend,
  });
  if (scenarioResult)
    notes.push(`${scenarioResult.title}：${scenarioResult.summary}`);
  finishDirectorYear(s);
  finishHeritage(s);
  if (!fired) settleCareerGoal(s);

  addNews(
    s,
    "board",
    "赛季审计",
    `S${s.season} 结算：第 ${finalRank} 名 · 评级 ${grade}`,
    notes.join("；") + `。最终信任 ${newTrust}。`,
    fired ? "danger" : met ? "good" : "warn",
  );
  if (fired)
    finishGameOver(
      s,
      "audit_fired",
      "赛季审计未通过 · 惨遭解雇",
      `目标「${s.board.goal_label}」最终第 ${finalRank} 名，信任 ${newTrust}，董事会解除你的职务。`,
    );
}

// 留任和返聘共用同一套应收、应付及旧账 FFP 口径。
function settleClubAccounts(s) {
  const due = s.receivables.filter((r) => r.dueSeason <= s.season);
  s.receivables = s.receivables.filter((r) => r.dueSeason > s.season);
  ensurePayables(s);
  const duePayables = s.payables.filter((p) => p.dueSeason <= s.season);
  s.payables = s.payables.filter((p) => p.dueSeason > s.season);
  for (const r of due) {
    s.cash = round1(s.cash + r.amount);
    if (receivableNeedsFfp(r)) s.ffpMargin = round1(s.ffpMargin + r.amount);
    recordLedger(s, `尾款/二转·${r.playerName}`, r.amount);
    recordClubNews(s, "财政",
      "finance",
      "尾款/二转",
      `入账 €${r.amount}M（${r.playerName}）`,
      `${r.buyer} 结清分期/二转分成！`,
      "good",
    );
  }
  for (const pay of duePayables) {
    const afterCash = round1(s.cash - pay.amount);
    if (afterCash < 0) {
      s.ffpMargin = round1(s.ffpMargin + afterCash);
      s.cash = 0;
    } else {
      s.cash = afterCash;
    }
    if (pay.ffpAmount > 0) s.ffpMargin = round1(s.ffpMargin - pay.ffpAmount);
    recordLedger(s, pay.label, -pay.amount);
    recordClubNews(s, "财政",
      "finance",
      "分期/杠杆扣款",
      `扣除 €${pay.amount}M（${pay.label}）`,
      pay.ffpAmount > 0
        ? `现金 −€${pay.amount}M，FFP −€${pay.ffpAmount}M。`
        : `转会分期现金兑付 −€${pay.amount}M（FFP 已于签约当季计入，不重复扣减）。`,
      "warn",
    );
  }
}

function ageSquad(s) {
  const leaving = [];
  for (const p of s.squad) {
    // 一队外租回归的球员已在 careerEnd→tickLoans 完成本季成长与老化，
    // 这里跳过仍在本季初入队的标记，避免一年被老化两次。
    if (p._loanReturned) {
      delete p._loanReturned;
      p.market_value_m = calcMarketValue(p);
      continue;
    }
    p.age += 1;
    p.contract_years = (p.contract_years || 1) - 1;
    // 伤情跨季继续。成长已按全季有效参与度统一结算。
    p.market_value_m = calcMarketValue(p);
  }
  for (const p of s.squad.slice()) {
    if (p.contract_years <= 0 && s.squad.length > 4) {
      leaving.push(p);
      removePlayer(s, p.player_id);
      if (!p.retired && p.age <= 39) {
        const freePool = (s.director.worldFreeAgents ??= []);
        if (!freePool.some((x) => x.source_uid === p.source_uid && x.name === p.name)) {
          freePool.unshift({
            ...copy(p),
            contract_years: 0,
            offer_wage_k: round1(Math.max(5, p.wage_k * 0.85)),
          });
          if (freePool.length > 40) freePool.pop();
        }
      }
    } else if (p.contract_years <= 0) {
      p.contract_years = 1;
      p.market_value_m = calcMarketValue(p);
    }
  }
  return leaving;
}

function nextSeason(s) {
  if (s.gameOver) return { ok: false, message: "本局已结束。" };
  if (s.scenarioResult)
    return { ok: false, message: "剧本已结束，请返回大厅重开或体验其他剧本。" };
  if (s.round !== 12 || !s.audit)
    return { ok: false, message: "尚未完成 T12 赛季审计。" };
  const audit = s.audit,
    c = clubDef(s);
  // 兼容已抵达终审、尚未写入升降级结果的旧存档。
  const promotion = audit.promotion ?? resolveDomesticSeason(s);
  // E-01：先以赛季结束时的阵容工资/薪资帽/现金结清年度工资，再进入阵容老化与重置。
  const settlement = annualWageSettlement(s, audit);
  finishOperations(s, settlement.shortfall);
  const nextWageCap =
    typeof audit.wageCapNext === "number"
      ? audit.wageCapNext
      : wageCapForNextSeason(s, audit);
  s.history.push({
    season: s.season,
    league: s.league,
    nextLeague: promotion?.nextLeague,
    promotion: promotion?.summary,
    club: s.clubName,
    finalRank: audit.finalRank,
    met: audit.met,
    trust: audit.newTrust,
    grade: audit.grade,
    champion: audit.finalRank === 1,
  });
  const plan = evaluation(s);
  s.world.growthPlan = Object.fromEntries(plan.players);
  retireDuePlayers(s);
  const returnedLoans = careerEnd(s) || [];
  (s.world.evaluations ??= {})[s.season] = s.world.growthPlan;
  delete s.world.growthPlan;
  s.season += 1;
  openWorldYear(s);
  // 阵容组合只统计本季正式比赛，首场变阵重新提示。
  s.director.seasonLineupKeys = [];
  s.director.seasonFormations = [];
  delete s.director.lastFormation;
  delete s.director.tour;
  delete s.director.intake;
  s.director.hearing = null;
  s.director.proposals = null;
  resetSeasonLeverage(s);
  resetRivalForNewSeason(s);
  rolloverV35ForNewSeason(s);
  resetV40ForNewSeason(s);
  // 新季大势可能引发球迷跨档，必须在首回合记账，避免出现未来的 T12 记录。
  s.round = 1;
  if (typeof rollSeasonTheme === "function") rollSeasonTheme(s);
  if (s.director) s.director.seasonPlan = null;
  s.cash = settlement.cashAfter;
  s.ffpMargin = round1(
    c.finance.ffp_margin_m * 0.85 +
      Math.max(0, s.ffpMargin) * 0.3 -
      settlement.shortfall,
  );
  s.trust = clamp(s.trust + 4, 0, 100);
  s.lockerRoom = offseasonLocker(s.lockerRoom, audit.finalRank, audit.met);

  s.news = [];
  s.newsSeq = 0;
  s.inboxEvents = [];
  s.eventSeq = 0;
  s.audit = null;
  s.pointsDeducted = 0;
  s.lastWindow = null;
  s.lastSigning = null;
  s.bet = null;
  s.pledge = null;
  s.backedCoach = null;
  s.boardReportHalf = {};
  s.coachExtendedThisSeason = false;
  s.simMods = { boost: 0, penalty: 0 };
  s.counterUses = {};
  s.negotiation = null;
  s.negotiations = [];
  s.listing = null;
  s.listings = [];
  s.saleBlocked = {};
  s.windowKey = null;
  s.sponsor = null; // 下赛季胸前赞助到期，需要重新招商
  s.aiBonusUsedRound = null;
  s.domino = { active: false, ticks: 0, sinceRound: null };
  s.streak = { lossStreak: 0, unbeaten: 0 };
  s.roundResults = null;
  s.rank = null;
  s.seasonStats = freshSeasonStats();
  s.ledger = [];

  const leaving = ageSquad(s);

  if (s.coach) {
    s.coach.contract_years = (s.coach.contract_years || 1) - 1;
    s.coach.power = clamp(s.coach.power - 8, 0, 100);
    if (s.coach.contract_years <= 0) {
      const nm = s.coach.name;
      s.coach = null;
      recordCoachTerm(s, s.clubId, null);
      closeCoachAgreements(s);
      s.bet = null;
      recordClubNews(s, "教练",
        "coach",
        "主帅离任",
        `${nm} 合同到期离任`,
        "教练席空缺，请物色新任主帅。",
        "warn",
      );
    }
  }
  s.wageCap = nextWageCap;
  s.board = copy(c.board);
  applyScenarioBoard(s);
  if (promotion) {
    s.career.director.england = promotion.next;
  }
  if (s.scenario) {
    evolveLeaguePowers(s);
    buildLeague(s);
  } else installDomesticYear(s);
  // 联赛模板只决定排名考核，自定义老板在本俱乐部任期内保持不变。
  if (s.career.path?.mode === "custom" && s.career.path.clubId === s.clubId)
    s.board.owner_style = ownerArchetype(s).name;
  if (promotion && s.league !== s.history.at(-1).league) {
    addNews(
      s,
      "board",
      "升降级",
      promotion.summary,
      `本季参加${s.league}，共 ${s.schedule.length} 轮。董事会目标为${s.board.goal_label}。`,
      s.league === "英超" ? "good" : "warn",
    );
  }
  initCupRun(s);
  remember(s, "本季欧战资格 · " + s.cupRun.name, null, "比赛");
  s.deadlineBoard = null;
  s.bosmanTargets = [];
  s.vipBoxReport = null;
  // 跨季仅保留最具记忆点的「回旋镖」经典热评，避免上季赛段吐槽继续冒充新季动态。
  if (Array.isArray(s.fanFeed))
    s.fanFeed = s.fanFeed.filter((f) => f.kind === "boomerang").slice(0, 2);
  const bosmanArrived = arrivePendingBosman(s);
  NEWGEN.refreshMarkets(s);
  for (const t of allMarketTargets(s)) {
    const m = s.market[t.player_id];
    if (!m || m.signed || m.gone) continue;
    // 一线队报告保留履历，到龄目标停止接受报价。
    if (t.sourceClub && ++t.age > 40) {
      m.gone = true;
      continue;
    }
    m.clubPatience = t.club_patience;
    m.agentPatience = t.agent_patience;
    m.blacklistWindow = null;
  }
  startTheme(s);
  recruitBatch(s);
  addNews(
    s,
    "board",
    "新赛季",
    `第 ${s.season} 赛季启幕 · 新预算 €${audit.budgetNext}M`,
    `留任开启新征程！${bosmanArrived.length ? "免签报到：" + bosmanArrived.join("、") + "。" : ""}${returnedLoans.length ? "外租回归：" + returnedLoans.join("、") + "。" : ""}${leaving.length ? "合同到期离队：" + leaving.map((p) => p.name).join("、") + "。" : "核心框架保持完整。"}`,
    "good",
  );
  recordLedger(s, `S${s.season} 董事会初始预算`, audit.budgetNext);
  recordLedger(s, "年度工资净额结算", settlement.wageNetDelta);
  if (settlement.levy > 0) recordLedger(s, "超额现金回流", -settlement.levy);
  recordClubNews(s, "财政",
    "finance",
    "年度工资结算",
    `工资净额 ${settlement.wageNetDelta >= 0 ? "+" : "−"}€${Math.abs(settlement.wageNetDelta)}M · 净拨款 €${settlement.netInjection}M`,
    `薪资帽营收额度 €${settlement.wageBudgetM}M − 年薪 €${settlement.annualWageM}M = ${settlement.wageNetDelta >= 0 ? "+" : "−"}€${Math.abs(settlement.wageNetDelta)}M${settlement.wageBudgetM - settlement.annualWageM > settlement.wageNetDelta + 0.05 ? "（节余返还上限 15%）" : ""}。${settlement.levy > 0 ? `超过 €${settlement.threshold}M 的沉淀现金按 20% 回流 €${settlement.levy}M。` : ""}${settlement.shortfall > 0 ? `现金缺口 €${settlement.shortfall}M 已记入下季 FFP 扣减。` : ""}`,
    settlement.shortfall > 0 || settlement.wageNetDelta < 0 ? "warn" : "good",
  );
  settleClubAccounts(s);
  beginRound(s);
  return {
    ok: true,
    message: `第 ${s.season} 赛季开启，新预算 €${audit.budgetNext}M 到账（工资结算净拨款 €${settlement.netInjection}M）！`,
  };
}

function acceptEliteOffer(s, clubId?: string) {
  if (!s || !s.audit || !holdsDirectorPost(s))
    return { ok: false, message: "暂无豪门邀约。" };
  const offers = Array.isArray(s.audit.eliteOffers)
    ? s.audit.eliteOffers
    : s.audit.eliteOffer
      ? [s.audit.eliteOffer]
      : [];
  if (!offers.length) return { ok: false, message: "暂无豪门邀约。" };
  const chosen = clubId
    ? offers.find((o) => o && o.clubId === clubId)
    : offers[0];
  if (!chosen) return { ok: false, message: "该俱乐部未向你发出邀约。" };
  const dest = chosen.clubId;
  if (!CLUB_BY_ID[dest]) return { ok: false, message: "邀约俱乐部不存在。" };
  const vacancy = footballWorld(s).directorPosts?.[dest];
  if (
    chosen.batch != null &&
    (vacancy?.batch !== chosen.batch ||
      vacancy.holder ||
      vacancy.closes < worldTurn(s))
  ) {
    return { ok: false, message: "邀约已失效，该职位不再空缺。" };
  }
  const career = normalizeCareer(copy(s.career));
  // 旧版已发出聘书时没有升降级名单，不补抽赛果把邀约球队移出可玩联赛。
  const promotion = s.audit.promotion;
  if (promotion) career.director.england = copy(promotion.next);

  // 跳槽发生在赛季审计后、nextSeason 之前：把刚结束的赛季补进历季履历。
  const history = copy(s.history || []);
  const last = history[history.length - 1];
  if (!last || last.season !== s.season || last.club !== s.clubName) {
    history.push({
      season: s.season,
      league: s.league,
      nextLeague: promotion?.nextLeague,
      promotion: promotion?.summary,
      club: s.clubName,
      finalRank: s.audit.finalRank,
      met: s.audit.met,
      trust: s.audit.newTrust,
      grade: s.audit.grade,
      champion: s.audit.finalRank === 1,
    });
  }

  // 精选老部下：只留少量快照，跟随总监档案，不携带旧俱乐部整队数据。
  const already = new Set(
    (career.formerNotable || []).map((x) =>
      x && typeof x === "object" ? x.id || x.name : String(x),
    ),
  );
  const picks = [...(s.squad || [])]
    .filter((p) => {
      const key = personKey(p);
      return !already.has(key) && !already.has(p.name);
    })
    .sort(
      (a, b) =>
        (Number(b.ability) || 0) - (Number(a.ability) || 0) ||
        (Number(b.profile?.played) || 0) - (Number(a.profile?.played) || 0) ||
        String(a.player_id).localeCompare(String(b.player_id)),
    )
    .slice(0, 3)
    .map((p) => ({
      id: personKey(p),
      name: p.name,
      position: p.position,
      age: p.age,
      ability: p.ability,
      potential: p.potential,
      played: p.profile?.played || 0,
      bond: p.profile?.bond || 0,
      clubId: s.clubId,
      club: s.clubName,
      league: s.league,
      season: s.season,
    }));
  career.formerNotable = [...(career.formerNotable || []), ...picks].slice(-30);

  // 俱乐部资产和债务留在原队，仅履历与专精随总监转移。
  career.director.clubs[s.clubId] = archiveClub(s);
  // 新任期推进共享年历，原俱乐部仍按自身赛季记录账务。
  const outgoing = { ...s, career };
  advanceDirectorPosts(outgoing);
  const posts = career.sim.directorPosts;
  openDirectorPost(posts[s.clubId], worldTurn(s), "跳槽", worldTurn(s) + 3);
  // 老档的单份邀约没有批次，确认转任时补记目标俱乐部的交接。
  if (chosen.batch == null) {
    openDirectorPost(posts[dest], worldTurn(s), "赛季换届邀请", worldTurn(s) + 3);
  }
  syncWorldClub(outgoing);
  closeTenure(outgoing, "跳槽");
  career.sim.unemployed = true;
  openWorldYear(outgoing);
  career.sim.unemployed = false;
  const from = (career.sim.year - 1) * 12 + 1;
  appointDirector(posts[dest], dest, from, true);
  career.sim.terms.push({ clubId: dest, from });
  const next = newGame(dest, career, history);
  inheritWorldJournal(s, next);
  replacedDirectorSessions.add(footballWorld(s));
  // 只留 1-2 条与履历/旧部有关的总监记忆摘要；旧 world.facts 绝不整包迁移。
  if (picks.length)
    remember(
      next,
      "旧部 · " + picks.map((p) => `${p.name}（${p.position}）`).join("、"),
      null,
      "生涯",
    );
  remember(
    next,
    `履历 · 声望 ${next.career.reputation} · 执掌过 ${next.career.clubs.join("、")}`,
    null,
    "生涯",
  );
  return {
    ok: true,
    message: `你接受了 ${CLUB_BY_ID[dest].display_name} 的高薪邀约！`,
    state: next,
  };
}
