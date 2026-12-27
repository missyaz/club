/* ============================================================
 * 足球总监模拟器 v2.0 · 切片 2：欧战奖金树 / 截止日多线情报板 / 免签
 * - 全部挂在既有 12 回合节奏内，非阻塞、确定性随机、不污染事件去重口径
 * ============================================================ */
const CUP_STAGES = [
  { round: 6, label: "小组赛", rivalBoost: -12 },
  { round: 7, label: "小组出线", rivalBoost: -8 },
  { round: 9, label: "16强", rivalBoost: -5 },
  { round: 9, label: "8强", rivalBoost: 1 },
  { round: 10, label: "半决赛", rivalBoost: 6 },
  { round: 11, label: "决赛", rivalBoost: 10 },
];

const CUP_RIVALS = [
  "巴塞红蓝",
  "慕尼黑星",
  "北伦敦枪手",
  "都灵斑马",
  "马德里床单",
  "默西河红军",
  "里斯本雄鹰",
  "阿姆斯特丹",
  "贝加莫女神",
  "萨克森红牛",
];

function ensureCompetitions(s) {
  if (!s) return;
  if (!Array.isArray(s.pendingBosman)) s.pendingBosman = [];
  if (!Array.isArray(s.bosmanTargets)) s.bosmanTargets = [];
  if (
    !s.deadlineBoard ||
    s.deadlineBoard.season !== s.season ||
    s.deadlineBoard.round !== s.round
  ) {
    if (![4, 8].includes(s.round)) s.deadlineBoard = null;
  }
  if (!s.cupRun || s.cupRun.season !== s.season) initCupRun(s);
}

function initCupRun(s) {
  const prevClubSeason = (s.history || [])
    .slice()
    .reverse()
    .find((h) => h && h.club === s.clubName);
  const prevRank = prevClubSeason ? prevClubSeason.finalRank : null;
  const isUCL =
    prevRank != null
      ? prevRank <= 4
      : (s.board && s.board.target_max_rank <= 4) || false;
  const prizes = isUCL ? [10, 12, 14, 16, 18, 20] : [10, 10, 11, 12, 13, 15];
  s.cupRun = {
    season: s.season || 1,
    name: isUCL ? "欧冠" : "欧联",
    isUCL,
    stageIdx: 0,
    eliminated: false,
    won: false,
    earnedM: 0,
    nodes: CUP_STAGES.map((st, idx) => ({
      round: st.round,
      label: st.label,
      prizeM: prizes[idx],
      status: "pending", // pending | won | lost
      opponent: null,
      score: null,
    })),
  };
}

function tickCupRound(s) {
  ensureCompetitions(s);
  const cup = s.cupRun;
  if (!cup || cup.eliminated || cup.won) return null;
  const idx = cup.nodes.findIndex(
    (n) => n.round === s.round && n.status === "pending",
  );
  if (idx < 0) return null;
  const node = cup.nodes[idx];
  const st = CUP_STAGES[idx];
  const r = seasonRandom(s, "cup-" + s.round + (idx === 3 ? "-qf" : ""));
  const oppName = CUP_RIVALS[Math.floor(r() * CUP_RIVALS.length)];
  const baseTarget = cup.isUCL ? 152 : 140;
  const oppPower = baseTarget + st.rivalBoost + (r() - 0.5) * 8;
  const pPower = teamPower(s) + (r() - 0.5) * 10 + 1.5;
  const diff = pPower - oppPower;
  const gf = cupGoals(r, clamp(1.3 + diff * 0.045, 0.35, 3.6));
  const ga = cupGoals(r, clamp(1.2 - diff * 0.045, 0.25, 3.4));
  let won = gf > ga;
  let score = `${gf}-${ga}`;
  if (gf === ga) {
    won = diff >= 0 ? r() < 0.58 : r() < 0.42;
    score += won ? "（点胜）" : "（点负）";
  }
  node.opponent = oppName;
  node.score = score;
  // 两场 T9 欧战使用不同场次键，点球大战只决定晋级，不计球员进球。
  Object.assign(node, recordFixture(s, "cup-" + idx, gf), {
    gf,
    ga,
    result: won ? "W" : "L",
  });
  node.status = won ? "won" : "lost";
  recordCupHistory(s, idx, node);
  cup.stageIdx = idx + 1;
  if (s.round >= 10) buildVipBoxReport(s, s.lastWindow);

  if (won) {
    const prize = node.prizeM;
    s.cash = round1(s.cash + prize);
    s.ffpMargin = round1(s.ffpMargin + round1(prize * 0.7));
    cup.earnedM = round1((cup.earnedM || 0) + prize);
    recordLedger(s, `${cup.name}${node.label}奖金`, prize);
    if (idx === cup.nodes.length - 1) {
      cup.won = true;
      s.trust = clamp(s.trust + 4, 0, 100);
      shiftFanMood(s, 1, `夺得${cup.name}冠军`);
      const badge = `${cup.name}冠军`;
      if (
        s.career &&
        Array.isArray(s.career.achievements) &&
        !s.career.achievements.includes(badge)
      )
        s.career.achievements.push(badge);
      if (s.career && Array.isArray(s.career.milestones))
        s.career.milestones.push({
          season: s.season,
          club: s.clubName,
          type: "cup",
          text: `S${s.season} ${s.clubName} ${badge}`,
        });
      addNews(
        s,
        "match",
        `${cup.name}夺冠`,
        `绝杀 ${oppName}（${score}），捧起${cup.name}奖杯！`,
        `决赛赢球与转播奖金 +€${prize}M（FFP +€${round1(prize * 0.7)}M），老板信任 +4！`,
        "good",
      );
    } else {
      if (idx >= 2) shiftFanMood(s, 1, `${cup.name}闯入下一轮`);
      addNews(
        s,
        "match",
        `${cup.name}晋级`,
        `${node.label}力克 ${oppName}（${score}）`,
        `晋级奖金实时到账 +€${prize}M（FFP +€${round1(prize * 0.7)}M），本季杯赛累计进账 €${cup.earnedM}M！`,
        "good",
      );
    }
  } else {
    cup.eliminated = true;
    addNews(
      s,
      "match",
      `${cup.name}出局`,
      `${node.label}惜败 ${oppName}（${score}）`,
      `止步${cup.name}${node.label}，本季杯赛累计带回 €${cup.earnedM}M 奖金。`,
      "warn",
    );
  }
  return node;
}

function cupGoals(r, lambda) {
  const L = Math.exp(-lambda);
  let k = 0,
    p = 1;
  do {
    k++;
    p *= r();
  } while (p > L && k < 12);
  return Math.min(k - 1, 6);
}

/* ---------- T04 / T08 6 小时多线截止日情报板 ---------- */
// 情报板与普通谈判共用一组买家。旧档已有竞价或总监已退出时，浏览不能重抽或代替出价。
function openDeadlineAuctions(s) {
  const board = s.deadlineBoard;
  if (!board || board.round !== s.round || !board.hoursLeft) return;
  for (const line of board.lines) {
    if (line.status !== "open" || line.buyout || !line.target) continue;
    const t = getTargetDef(s, line.target.player_id);
    if (t && !activeAuction(s, marketPerson(t)) && isTargetAvailable(s, t.player_id))
      openAuction(s, t, { forceRivals: line.kind === "hijack" });
  }
}

// 普通谈判也可能先行成交。同一人物的其他战线立即失效，不能再花时间加价或体检。
function closeDeadlineOffers(s, key: string, lostToRival?: string) {
  for (const line of s.deadlineBoard?.lines ?? []) {
    if (line.status !== "open" || !line.target) continue;
    const t = getTargetDef(s, line.target.player_id) ?? line.target;
    if (marketPerson(t) !== key) continue;
    line.status = lostToRival ? "lost" : "expired";
    line.outcome = lostToRival ?? t.name + " 已加盟本队";
  }
}

// 只提交当前战线的全额报价，不继承谈判桌上的分期、互换或附加条款。
function deadlineTerms(line, target) {
  const p = line.target;
  return {
    mode: "buy",
    targetId: p.player_id,
    fixedFee: line.fee,
    installmentYears: 0,
    years: line.buyout ? 1 : 3,
    wage: p.wage_k,
    role: line.buyout
      ? "常规主力"
      : target.desired_role ?? (p.ability >= 82 ? "常规主力" : "轮换奇兵"),
  };
}

// 两端展示与确认成交使用同一份待遇，改租后只展示租期义务。
function deadlineSummary(s, line) {
  if (!line.target) return "";
  const target = getTargetDef(s, line.target.player_id) ?? line.target;
  const terms = deadlineTerms(line, target);
  const wages = contractWages(s, terms.wage);
  const rivals = line.buyout ? "" : auctionSummary(s, target, true);
  return [
    "周薪 €" + terms.wage + "K · " + terms.role + " · " + terms.years + " 年",
    wages.block || wages.detail,
    rivals && "竞争报价 · " + rivals,
  ].filter(Boolean).join("。");
}

function generateDeadlineBoard(s) {
  if (![4, 8].includes(s.round) || s.gameOver) {
    s.deadlineBoard = null;
    return null;
  }
  if (
    s.deadlineBoard &&
    s.deadlineBoard.season === s.season &&
    s.deadlineBoard.round === s.round
  )
    return s.deadlineBoard;
  const r = seasonRandom(s, "deadline-" + s.round);
  const availAll = allMarketTargets(s).filter((t) =>
    isTargetAvailable(s, t.player_id),
  );
  const availWilling = availAll.filter((t) => transferWillingness(s, t).allowed);
  const availBuy = availWilling.filter(
    (t) =>
      t.marketCategory !== "loan" && !isWindowTransferred(s, marketPerson(t)),
  );
  const avail = availBuy.length
    ? availBuy
    : availWilling.length
      ? availWilling
      : availAll;
  const focus = avail.length
    ? avail[Math.floor(r() * avail.length)]
    : NEWGEN.makeScoutProspect(s, "eredivisie");
  const focusFee = round1(
    Math.max(
      8,
      (focus.asking_fee_m
        ? effectiveAskingFee(s, focus)
        : focus.fair_value_m || 20) + 6,
    ),
  );
  const hijackRivals = pickBuyerClubs(s, focus, r, 2, {
    excludeNames: [focus.source_club_name],
    minBudget: Math.max(8, focusFee * 0.6),
  });
  const hijackRivalNames =
    hijackRivals.map((c) => c.display_name).join("/") || "联赛竞争对手";
  const hijackTitle = hijackRivals.some((c) => (c.reputation || 0) >= 8100)
    ? "豪门截胡预警"
    : hijackRivals.some((c) => (c.reputation || 0) >= 7000)
      ? "欧战劲旅截胡"
      : "同级对手截胡";

  const blindRaw = NEWGEN.makeScoutProspect(
    s,
    r() < 0.5 ? "south_america" : "primeira",
  );
  const blindFair = round1(Math.max(8, Number(blindRaw.market_value_m) || 16));
  const blindFee = round1(blindFair * 0.5);
  const clubRepNow = effectiveClubRep(s);
  const blindCap = clubRepNow >= 8000 ? 88 : clubRepNow >= 6800 ? 82 : 76;
  const blindAbility = clamp(blindRaw.ability + 6, 66, blindCap);
  const blindPotential = Math.max(
    blindAbility,
    clamp(blindRaw.potential + 4, 74, Math.min(94, blindCap + 8)),
  );

  const saleCands = s.squad
    .filter(
      (p) =>
        !p.incoming &&
        !s.saleBlocked[p.player_id] &&
        !isSameWindowTransferred(s, p),
    )
    .sort((a, b) => b.market_value_m - a.market_value_m);
  const sellTarget =
    saleCands[Math.min(1, saleCands.length - 1)] || saleCands[0];
  let sellOffer = 0;
  let sellBidderName = "海外劲旅";
  let sellBidTitle = "压哨重金求购主力";
  let sellPremiumPct = 28;
  if (sellTarget) {
    const sellRenown = effectivePlayerRenown(sellTarget);
    const sellAb = Number(sellTarget.ability || 70);
    const matchedBuyer = pickBuyerClubs(s, sellTarget, r, 1, {
      minBudget: Math.max(8, sellTarget.market_value_m),
    })[0];
    if (sellTarget.age >= 29 && sellRenown >= 6800 && r() < 0.45) {
      sellBidderName = "沙特豪门";
      sellBidTitle = "沙特豪门压哨砸主力";
      sellPremiumPct = 40;
    } else if (sellRenown >= 7200 || sellAb >= 82) {
      sellBidderName = matchedBuyer?.display_name || "欧洲豪门";
      sellBidTitle = "豪门压哨砸主力";
      sellPremiumPct = 40;
    } else {
      sellBidderName = matchedBuyer?.display_name || "联赛竞争对手";
      sellBidTitle = "压哨重金求购主力";
      sellPremiumPct = 28;
    }
    sellOffer = round1(
      Math.max(10, sellTarget.market_value_m * (1 + sellPremiumPct / 100)),
    );
  }

  const lines: any[] = [
    {
      id: "hijack",
      kind: "hijack",
      hours: 2,
      title: hijackTitle,
      rivalClubs: hijackRivals.map((c) => c.display_name),
      desc: `${focus.name}（${focus.position} · ${focus.age}岁）遭 ${hijackRivalNames} 抬价抢人，将比较转会费和个人待遇。`,
      fee: focusFee,
      target: {
        player_id: focus.player_id,
        source_uid: focus.source_uid ?? null,
        source_club_name: focus.source_club_name,
        nation: focus.nation,
        renown: focus.renown,
        name: focus.name,
        position: focus.position,
        ...(focus.pos_prof ? { pos_prof: { ...focus.pos_prof } } : {}),
        age: focus.age,
        ability: focus.true_ability ?? focus.ability,
        potential: focus.potential,
        market_value_m: focus.fair_value_m ?? focus.market_value_m ?? blindFair,
        wage_k: focus.desired_wage_k ?? focus.wage_k ?? 60,
        tactic_tags: (focus.tactic_tags || ["高位逼抢"]).slice(),
        traits: (focus.traits || []).slice(),
        is_newgen: !!focus.is_newgen,
        potential_range: focus.potential_range || null,
      },
      acceptLabel: `提交报价 €${focusFee}M`,
      declineLabel: "果断止损",
      status: "open",
      outcome: "",
    },
    {
      id: "blindbox",
      kind: "blindbox",
      hours: 2,
      title: "半价盲盒大牌",
      desc: `海外豪门急甩 ${blindRaw.name}（${blindRaw.position} · ${blindRaw.age}岁），估值 €${blindFair}M 现价仅 €${blindFee}M，但无暇深度体检。`,
      fee: blindFee,
      riskInjury: r() < 0.35,
      target: {
        player_id: `dl_${s.season}_${s.round}_bb`,
        source_uid: null,
        name: blindRaw.name,
        position: blindRaw.position,
        ...(blindRaw.pos_prof ? { pos_prof: { ...blindRaw.pos_prof } } : {}),
        age: blindRaw.age,
        ability: blindAbility,
        potential: blindPotential,
        market_value_m: blindFair,
        wage_k: round1(Math.max(40, (blindRaw.wage_k || 40) * 1.15)),
        tactic_tags: (blindRaw.tactic_tags || ["传控渗透"]).slice(),
        traits: (blindRaw.traits || []).slice(),
        is_newgen: true,
        potential_range: blindRaw.potential_range || null,
      },
      acceptLabel: `压哨抄底 €${blindFee}M`,
      declineLabel: "规避风险",
      status: "open",
      outcome: "",
    },
  ];
  if (sellTarget && s.squad.length > 5) {
    lines.push({
      id: "bid",
      kind: "bid",
      hours: 2,
      title: sellBidTitle,
      buyerName: sellBidderName,
      desc: `${sellBidderName} 压哨报价 €${sellOffer}M（溢价 ${sellPremiumPct}%）全款收购 ${sellTarget.name}（现估值 €${sellTarget.market_value_m}M）。`,
      fee: sellOffer,
      playerId: sellTarget.player_id,
      playerName: sellTarget.name,
      acceptLabel: `套现血赚 +€${sellOffer}M`,
      declineLabel: "硬气留人",
      status: "open",
      outcome: "",
    });
  }
  s.deadlineBoard = {
    season: s.season,
    round: s.round,
    hoursLeft: 6,
    lines,
  };
  openDeadlineAuctions(s);
  return s.deadlineBoard;
}

function resolveDeadlineLine(s, lineId, accept) {
  if (![4, 8].includes(s.round) || !s.deadlineBoard || s.gameOver)
    return { ok: false, message: "当前不在截止日情报板窗口。" };
  const board = s.deadlineBoard;
  const line = board.lines.find((l) => l.id === lineId);
  if (!line || line.status !== "open")
    return { ok: false, message: "该战线已处理。" };
  if (board.paused || board.hoursLeft <= 0)
    return { ok: false, message: "暂停或已关窗" };
  if (accept && line.target) {
    // 战线生成后也可能出现预签、外租或外交变化。先查实时状态，再决定是否发传真。
    const target = line.target;
    const source = getTargetDef(s, target.player_id) || target;
    if (rivalRefuses(s, source))
      return { ok: false, message: "双方关系破裂，对方拒绝交易" };
    if (
      targetReserved(s, target) ||
      (s.market[target.player_id] && !isTargetAvailable(s, target.player_id))
    )
      return { ok: false, message: "目标已不可签" };
    const why = dealRestriction(s, line.fee);
    if (why) return { ok: false, message: why };
    // 发传真前按全部必须支付的周薪预检，包括改租触发的顶薪补差。
    const wages = contractWages(s, target.wage_k);
    if (wages.block) return { ok: false, message: wages.block };
    if (wageRoom(s) < wages.change)
      return { ok: false, message: "周薪空间不足" + (wages.detail ? "，" + wages.detail : "") };
  }
  if (
    accept &&
    board.hoursLeft <= 1 &&
    !line.priority &&
    seasonRandom(s, "fax-" + s.round + lineId)() < 0.35
  ) {
    line.status = "expired";
    line.outcome = "传真超时";
    elapsedDeadline(s, 60000);
    return { ok: false, message: line.outcome };
  }
  // 最后一小时允许冒险传真，失败时耗尽余下时间。
  if (accept && board.hoursLeft > 1 && board.hoursLeft < line.hours)
    return { ok: false, message: "剩余倒计时不足，窗口即将关闭。" };

  if (!accept) {
    line.status = "declined";
    if (line.kind === "bid") {
      const star = findPlayer(s, line.playerId);
      if (star && star.age <= 22 && star.potential >= 82)
        addDelayedFlag(s, "wonderkid_head_turned", 5, 0.7, {
          pid: star.player_id,
        });
      s.trust = clamp(s.trust + 1, 0, 100);
      if (s.coach) s.coach.relation = clamp(s.coach.relation + 2, 0, 100);
      line.outcome = `拒绝高价留住 ${line.playerName}（信任 +1 · 关系 +2）`;
    } else line.outcome = `冷静止损，保留预算`;
    return { ok: true, message: line.outcome };
  }

  if (line.kind === "hijack" || line.kind === "blindbox") {
    if (powerStage(s) >= 3)
      return { ok: false, message: "主帅全面夺权中，无法压哨引援。" };
    if (s.squad.length >= 30)
      return { ok: false, message: "一线队已满 30 人。" };
    if (usableCash(s) + 0.001 < line.fee)
      return { ok: false, message: `可用预算不足 €${line.fee}M。` };
    const t = line.target;
    const pid = t.player_id;
    const listed = getTargetDef(s, pid);
    const marketSource = listed ?? t;
    if (!line.buyout && isWindowTransferred(s, marketPerson(marketSource))) {
      return {
        ok: false,
        message: "该球员本转会窗已完成永久转会，同窗禁止连线转会。",
      };
    }
    const terms = deadlineTerms(line, marketSource);
    // 盲盒没有挂牌卖方，租借也不按永久转会竞价。挂牌引援和替代人选必须先取得双方同意。
    let deal: WorldDeal | null = null;
    if (listed && !line.buyout) {
      const ask = auctionAskingFee(s, listed);
      if (line.fee < ask)
        return { ok: false, message: "低于卖方要价 €" + ask + "M，请重新报价" };
      openAuction(s, listed, { forceRivals: line.kind === "hijack" });
      const purchase = preparePurchase(s, listed, terms, line.fee, line.fee, null);
      if (purchase.block) return { ok: false, message: purchase.block };
      deal = purchase.deal;
    }
    s.cash = round1(s.cash - line.fee);
    s.ffpMargin = round1(s.ffpMargin - line.fee);
    s.seasonStats.bought = round1((s.seasonStats.bought || 0) + line.fee);
    recordLedger(s, `截止日签约·${t.name}`, -line.fee);
    const p: any = {
      player_id: pid,
      source_uid: t.source_uid,
      nation: t.nation,
      renown: t.renown,
      source_club_name: t.source_club_name || null,
      name: t.name,
      position: t.position,
      ...(t.pos_prof ? { pos_prof: { ...t.pos_prof } } : {}),
      age: t.age,
      ability: t.ability,
      potential: t.potential,
      market_value_m: t.market_value_m,
      wage_k: terms.wage,
      contract_years: terms.years,
      role_promise: terms.role,
      tactic_tags: t.tactic_tags.slice(),
      traits: t.traits.slice(),
      origin: "transfer",
      signedSeason: s.season,
      signedWindow: currentWindowKey(s),
      sellOnPercent: 0,
      releaseClause: false,
      bonusClause: false,
      bonusAmount: 0,
      hiddenInjury: !!line.riskInjury,
      injuryRevealed: false,
      injuredRounds: 0,
      sourceId: pid,
      is_newgen: !!t.is_newgen,
      potential_range: t.potential_range || null,
    };
    if (s.market[t.player_id]) s.market[t.player_id].signed = true;
    markSourceUidUsed(s, t.source_uid);
    s.career.director.deadline = (s.career.director.deadline || 0) + 1;
    p.cost = line.fee;
    if (line.buyout)
      p.incoming = {
        mode: "option",
        price: line.buyout,
        season: s.season,
        exercise: false,
      };
    attachMember(s, p, marketSource);
    s.squad.push(p);
    joinClub(s, p, "截止日压哨签约");
    line.status = "accepted";
    if (p.incoming) completeMarketArrival(s, p, marketSource, line.fee);
    else completePurchase(s, deal, p, line.fee);
    closeTargetNegotiation(s, marketSource);
    s.lastSigning = { name: p.name, fee: line.fee, pid: p.player_id };
    if (line.riskInjury)
      addDelayedFlag(s, "injury_bomb", 2, 0.72, {
        pid: p.player_id,
        playerName: p.name,
      });
    const ownerNote = ownerSigningHook(s, p, terms.years);
    recordFanRoast(s, p, line.fee);
    elapsedDeadline(s, line.hours * 60000);
    line.outcome = `压哨签下 ${p.name}（−€${line.fee}M）${line.riskInjury ? "，体检仓促似有隐患" : ""}${ownerNote ? " · " + ownerNote : ""}`;
    addNews(
      s,
      "transfer",
      "截止日快讯",
      line.title + " · 官宣",
      line.outcome,
      "good",
    );
    syncDominion(s);
    checkFailures(s);
    return { ok: true, message: line.outcome };
  }

  // 出售核心后保留两小时寻找替代人选。
  const p = findPlayer(s, line.playerId);
  if (!p || s.squad.length <= 4)
    return { ok: false, message: "该球员已不在阵中或人数不足。" };
  if (isSameWindowTransferred(s, p))
    return {
      ok: false,
      message: "本转会窗刚加盟的新援不可同窗二次永久转出，可先安排外租。",
    };
  if (powerStage(s) >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT))
    return { ok: false, message: "权力瓜分阶段：禁止出售主帅嫡系。" };
  p.destination = line.buyerName || "压哨豪门";
  removePlayer(s, p.player_id);
  const sellOnPct = Number(p.sellOnPercent) || 0;
  const clawback = sellOnPct > 0 ? round1((line.fee * sellOnPct) / 100) : 0;
  const netCash = round1(line.fee - clawback);
  recordSigningSale(s, p, netCash);
  outsideTransfer(s, p, "sale", line.fee);
  s.cash = round1(s.cash + netCash);
  s.ffpMargin = round1(s.ffpMargin + netCash);
  s.seasonStats.sold = round1((s.seasonStats.sold || 0) + line.fee);
  recordLedger(s, `截止日出售·${p.name}`, line.fee);
  if (clawback > 0) recordLedger(s, "原东家二转分成", -clawback);
  s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
  if (isBelovedPlayer(p)) shiftFanMood(s, -1, `压哨出售 ${p.name}`);
  const ownerNote = ownerSaleHook(s, p, netCash);
  line.status = "accepted";
  s.career.director.deadline = (s.career.director.deadline || 0) + 1;
  elapsedDeadline(s, line.hours * 60000);
  registerPendingBuyouts(s);
  const backup = availableTargets(s).find((t) => t.position === p.position);
  if (backup && board.hoursLeft > 0) {
    board.lines.push({
      id: "replacement",
      kind: "hijack",
      hours: 1,
      title: "紧急替代 · 限时 2 小时",
      expiresAt: Math.max(0, board.hoursLeft - 2),
      status: "open",
      desc: backup.name + " · " + backup.position,
      fee: effectiveAskingFee(s, backup),
      target: {
        ...backup,
        ability: backup.true_ability,
        wage_k: backup.desired_wage_k,
      },
      acceptLabel: "签入 €" + effectiveAskingFee(s, backup) + "M",
      declineLabel: "放弃",
    });
    openDeadlineAuctions(s);
  }
  line.outcome = `压哨套现 ${p.name}（+€${netCash}M，氛围 −3）${ownerNote ? " · " + ownerNote : ""}`;
  addNews(
    s,
    "transfer",
    "截止日快讯",
    line.title + " · 成交",
    line.outcome,
    "warn",
  );
  syncDominion(s);
  checkFailures(s);
  return { ok: true, message: line.outcome };
}

/* ---------- T08 免签暗战 ---------- */
function generateBosmanTargets(s) {
  if (s.round !== 8 || s.gameOver) return [];
  if (s.bosmanSeason === s.season && s.bosmanTargets.length)
    return s.bosmanTargets;
  const r = seasonRandom(s, "bosman");
  // 免签也以当季生效的合同为准，不让底库中已经转会或决定挂靴的人重新出现，并优先产出本队声望可触及目标。
  const rawPool = [];
  for (const { club_id: id } of CLUBS_DB.clubs) {
    if (id === s.clubId) continue;
    for (const p of worldRoster(s, id)) {
      if (p.contract_years !== 1 || p.incoming || p.retirement || p.age >= 40) continue;
      if (p.source_uid == null || isSourceUidUsed(s, p.source_uid)) continue;
      if (s.director.transferred?.includes(sourceUidOf(p))) continue;
      if (s.squad.some((x) => sourceUidOf(x) === sourceUidOf(p))) continue;
      rawPool.push({ player: p, club: id });
    }
  }
  const willingPool = rawPool.filter(({ player: p }) =>
    transferWillingness(s, p).allowed,
  );
  const pool = (willingPool.length >= 3 ? willingPool : rawPool).slice();
  const clubRep = effectiveClubRep(s);
  const list = [];
  for (let i = 0; i < 3 && pool.length; i++) {
    const { player: raw, club } = pool.splice(Math.floor(r() * pool.length), 1)[0];
    const age = raw.age;
    const ability = raw.ability;
    const potential = raw.potential;
    const wageK = raw.wage_k;
    const signingBonusM = round1(
      Math.max(1, 3 + Math.floor((ability - 75) * 0.7)) *
        (s.career.director.skills.finance ? 0.85 : 1),
    );
    const probe = { ...raw, age };
    const rivalObj = pickBuyerClubs(s, probe, r, 1, {
      excludeIds: [club],
      excludeNames: [raw.source_club_name],
    })[0];
    const rivalClub = rivalObj ? rivalObj.display_name : "海外劲旅";
    const rivalClubRep = rivalObj
      ? Number(rivalObj.reputation) || clubRep
      : effectivePlayerRenown(probe);
    const rivalFactor = round1(
      clamp(1.0 + (rivalClubRep - clubRep) / 4000 + (r() - 0.35) * 0.25, 0.88, 1.45),
    );
    list.push({
      id: `bos_${s.season}_${i + 1}`,
      source_uid: raw.source_uid,
      contractClub: club,
      nation: raw.nation,
      renown: raw.renown,
      rival: rivalFactor,
      rivalClub,
      rivalClubRep,
      name: raw.name,
      position: raw.position,
      ...(raw.pos_prof ? { pos_prof: { ...raw.pos_prof } } : {}),
      age,
      ability,
      potential,
      market_value_m: round1(Math.max(12, (ability - 60) * 1.9)),
      wage_k: wageK,
      signingBonusM,
      tactic_tags: (raw.tactic_tags || ["高位逼抢"]).slice(),
      traits: (raw.traits || []).slice(),
      signed: false,
    });
  }
  s.bosmanSeason = s.season;
  s.bosmanTargets = list;
  return list;
}

function signBosmanTarget(
  s,
  targetId,
  offer?: { bonus: number; wage: number; role: string },
) {
  if (s.round !== 8 || s.gameOver || deadlineBlocked(s))
    return { ok: false, message: "免签仅在 T08 冬窗开放。" };
  if (powerStage(s) >= 3)
    return { ok: false, message: "主帅全面夺权中，无法接触免签球星。" };
  const t = (s.bosmanTargets || []).find((x) => x.id === targetId);
  if (!t || t.signed || t.lost || targetReserved(s, t))
    return { ok: false, message: "该免签目标已不可用" };
  const will = transferWillingness(s, t);
  if (!will.allowed) return { ok: false, message: will.reason };
  const blocked = dealRestriction(s, 0) || marketBlock(s, t);
  if (blocked) return { ok: false, message: blocked };
  const bonus = offer?.bonus ?? t.signingBonusM;
  const wage = offer?.wage ?? t.wage_k;
  if (!(bonus >= 0 && wage > 0) || usableCash(s) < bonus)
    return { ok: false, message: "请核对签字费和周薪" };
  // 西甲预签按整批未报到的承诺工资计入，超帽前不消耗行动点和签字费。
  if (DOMESTIC_PAIR[s.league]?.top === "西甲") {
    const reserved = s.pendingBosman.reduce((sum, b) => sum + b.wage_k, 0);
    // 最高薪条款只算一次，按已承诺到队球员的最高周薪预留差额。
    const peak = Math.max(wage, ...s.pendingBosman.map((b) => b.wage_k));
    const restriction = ligaWageBlock(s, reserved + wage + contractWages(s, peak).extra);
    if (restriction) return { ok: false, message: restriction };
  }
  if (s.ap < 1) return { ok: false, message: "本回合 AP 不足（需 1 AP）。" };
  s.ap -= 1;
  if (
    offer &&
    (bonus / Math.max(1, t.signingBonusM) + wage / Math.max(1, t.wage_k)) / 2 +
      (offer.role === "绝对核心" ? 0.2 : 0) <
      t.rival
  ) {
    t.lost = true;
    return { ok: true, message: "球员选择了竞争对手，未支付签字费" };
  }
  t.signingBonusM = bonus;
  t.wage_k = wage;
  t.role = offer?.role;
  markSourceUidUsed(s, t.source_uid);
  s.cash = round1(s.cash - t.signingBonusM);
  s.ffpMargin = round1(s.ffpMargin - t.signingBonusM);
  recordLedger(s, `免签签字费·${t.name}`, -t.signingBonusM);
  t.signed = true;
  s.career.director.free = (s.career.director.free || 0) + 1;
  if (!Array.isArray(s.pendingBosman)) s.pendingBosman = [];
  s.pendingBosman.push({ ...copy(t), arrivalSeason: s.season + 1 });
  addNews(
    s,
    "transfer",
    "免签",
    `提前锁定 ${t.name} 下季免签加盟！`,
    `支付签字费 €${t.signingBonusM}M（零转会费），${t.age}岁 ${t.position}（能力 ${t.ability}）将于第 ${s.season + 1} 季报道。`,
    "good",
  );
  return {
    ok: true,
    message: `已锁定 ${t.name}（签字费 −€${t.signingBonusM}M，第 ${s.season + 1} 季免转会费加盟）！`,
  };
}

function approachBosmanFromTarget(s, targetId: string) {
  if (s.round !== 8 || s.gameOver || deadlineBlocked(s))
    return { ok: false, message: "免签预签仅在 T08 冬窗开放。" };
  const t = getTargetDef(s, targetId);
  if (!t) return { ok: false, message: "目标不存在。" };
  const member = worldMember(s, marketPerson(t));
  const p = member?.player;
  const years = p?.contract_years ?? t.contract_years;
  if (years !== 1)
    return { ok: false, message: "仅合同剩 1 年的球员可在冬窗免签预签。" };
  if (member?.ownerId === s.clubId || targetReserved(s, t))
    return { ok: false, message: "该球员已不可预签。" };
  const will = transferWillingness(s, t);
  if (!will.allowed) return { ok: false, message: will.reason };
  ensureCompetitions(s);
  const existing = s.bosmanTargets.find(
    (b) =>
      (b.source_uid != null && b.source_uid === t.source_uid) ||
      b.id === "bos_target_" + t.player_id,
  );
  if (existing) {
    return {
      ok: true,
      id: existing.id,
      message: `${t.name} 已在免签暗战名单中，可直接报价抢签。`,
    };
  }
  const clubRep = effectiveClubRep(s);
  const r = seasonRandom(s, "bosman-add-" + t.player_id);
  const ability = Number(t.true_ability ?? t.ability ?? 72);
  const signingBonusM = round1(
    Math.max(1, 2.5 + Math.floor(Math.max(0, ability - 72) * 0.6)) *
      (s.career.director.skills.finance ? 0.85 : 1),
  );
  const sellerId = currentSeller(s, t);
  const rivalObj = pickBuyerClubs(s, t, r, 1, {
    excludeIds: sellerId ? [sellerId] : [],
    excludeNames: [t.source_club_name],
  })[0];
  const rivalClub = rivalObj ? rivalObj.display_name : "海外劲旅";
  const rivalClubRep = rivalObj
    ? Number(rivalObj.reputation) || clubRep
    : effectivePlayerRenown(t);
  const rivalFactor = round1(
    clamp(1.0 + (rivalClubRep - clubRep) / 4000 + (r() - 0.35) * 0.25, 0.88, 1.4),
  );
  const entry = {
    id: "bos_target_" + t.player_id,
    source_uid: t.source_uid,
    contractClub: sellerId,
    nation: t.nation,
    renown: t.renown,
    rival: rivalFactor,
    rivalClub,
    rivalClubRep,
    name: t.name,
    position: t.position,
    ...(t.pos_prof ? { pos_prof: { ...t.pos_prof } } : {}),
    age: t.age,
    ability,
    potential: t.potential,
    market_value_m: t.fair_value_m ?? t.market_value_m ?? 10,
    wage_k: marketWage(s, t.desired_wage_k ?? t.wage_k ?? 30),
    signingBonusM,
    tactic_tags: (t.tactic_tags || ["高位逼抢"]).slice(),
    traits: (t.traits || []).slice(),
    signed: false,
  };
  s.bosmanTargets.unshift(entry);
  return {
    ok: true,
    id: entry.id,
    message: `已将合同年球员 ${t.name} 加入 T08 免签暗战名单！`,
  };
}

function arrivePendingBosman(s) {
  if (s.gameOver || !Array.isArray(s.pendingBosman) || !s.pendingBosman.length)
    return [];
  const arrived = [];
  const remain = [];
  for (const b of s.pendingBosman) {
    // 旧档可能在预签后已从另一入口买入同一人，报到不能再造一份球员。
    if (alreadyRegistered(s, b)) continue;
    if (b.arrivalSeason > s.season || s.director.ban === currentWindowKey(s)) {
      remain.push(b);
      continue;
    }
    // 下季可能降帽，合同保留到下一次可注册的窗口，不重复收签字费。
    const restriction = contractWages(s, b.wage_k).block;
    if (restriction) {
      addNews(
        s,
        "transfer",
        "待注册",
        b.name + " 暂缓报到",
        restriction,
        "warn",
      );
      remain.push(b);
      continue;
    }
    if (s.squad.length >= 30) {
      b.arrivalSeason = s.season + 1;
      remain.push(b);
      continue;
    }
    const p: any = {
      player_id: b.id,
      source_uid: b.source_uid ?? null,
      nation: b.nation,
      renown: b.renown,
      cost: b.signingBonusM,
      source_club_name: "免签",
      name: b.name,
      position: b.position,
      ...(b.pos_prof ? { pos_prof: { ...b.pos_prof } } : {}),
      age: b.age,
      ability: b.ability,
      potential: b.potential,
      market_value_m: b.market_value_m,
      wage_k: b.wage_k,
      contract_years: 3,
      role_promise: b.role || (b.ability >= 82 ? "常规主力" : "轮换奇兵"),
      tactic_tags: b.tactic_tags.slice(),
      traits: (b.traits || []).slice(),
      origin: "transfer",
      signedSeason: s.season,
      signedWindow: currentWindowKey(s),
      sellOnPercent: 0,
      releaseClause: false,
      bonusClause: false,
      bonusAmount: 0,
      hiddenInjury: false,
      injuryRevealed: false,
      injuredRounds: 0,
      sourceId: b.id,
      is_newgen: b.source_uid == null,
    };
    s.squad.push(p);
    attachMember(s, p, b);
    joinClub(s, p, "免签报到");
    completeMarketArrival(s, p, b, 0);
    markWindowTransferred(s, worldPersonKey(p));
    arrived.push(p.name);
  }
  s.pendingBosman = remain;
  return arrived;
}
