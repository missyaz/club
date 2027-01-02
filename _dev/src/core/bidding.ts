// 名单、球探和挂牌谈判共用同一世界身份。旧档中的市场编号仍用于保存报价。
function marketPerson(t) {
  return (
    t.worldKey || (t.source_uid != null ? "real_" + t.source_uid : t.player_id)
  );
}

function currentSeller(s, t) {
  const key = marketPerson(t);
  return t.sourceClub || t.contractClub || worldBirthClub.get(key);
}

function marketBlock(s, t): string {
  const from = currentSeller(s, t);
  if (!from) return "";
  const member = worldMember(s, marketPerson(t));
  if (!member || member.ownerId !== from)
    return "原俱乐部已不持有合同，请从当前名单重新询价";
  if (member.ownerId === s.clubId) return "已是本队球员";
  if (member.block) return member.block;
  if (!t.sourceClub) return "";
  const verdict = s.director.inquiries?.[member.key];
  if (verdict?.window === currentWindowKey(s) && verdict.owner === from)
    return verdict.block;
  const depth = worldRoster(s, from).filter(
    (x) => x.position === member.player.position && !x.injuredRounds,
  );
  return depth.length < 2 ? "对方没有同位置替补，本窗拒谈" : "";
}

// 报告只保存候选的当前字段，名单查询本身不会占用名额或产生新球员。
function seniorTarget(s, p, id: string, extra?: any) {
  const key = worldPersonKey(p);
  const playerId = "senior_" + encodeURIComponent(key) + "_" + id;
  const premium = p.role_promise === "绝对核心" ? 1.25 : 1;
  const contractMult = contractAskingFactor(s, p, id);
  const value = calcMarketValue(p);
  const asking = contractMult === 0 ? 0 : round1(Math.max(1, value * premium * contractMult));
  return {
    player_id: playerId,
    worldKey: key,
    source_uid: p.source_uid,
    source_club_name: CLUB_BY_ID[id].display_name,
    sourceClub: id,
    name: p.name,
    position: p.position,
    ...(p.pos_prof ? { pos_prof: { ...p.pos_prof } } : {}),
    age: p.age,
    contract_years: p.contract_years ?? 2,
    ...(p.signedSeason != null ? { signedSeason: p.signedSeason } : {}),
    ...(p.signedWindow != null ? { signedWindow: p.signedWindow } : {}),
    nation: p.nation,
    renown: p.renown,
    true_ability: p.ability,
    potential: p.potential,
    traits: (p.traits || []).slice(),
    tactic_tags: (p.tactic_tags || []).slice(),
    hidden_injury_risk: !!p.hiddenInjury || (p.traits || []).includes("伤病隐患"),
    honorPct: p.honorPct,
    fair_value_m: value,
    market_value_m: value,
    asking_fee_m: asking,
    desired_wage_k: p.wage_k,
    desired_role: p.role_promise,
    club_patience: 3,
    agent_patience: 3,
    ...(extra || {}),
  };
}

function publishTarget(s, t) {
  const id = t.player_id;
  if (!getTargetDef(s, id)) {
    t.scouted_ability_range = scoutView(s, t).ability;
    s.dynamicTargets.push(t);
    markSourceUidUsed(s, t.source_uid);
    s.market[id] ??= {
      clubPatience: 3,
      agentPatience: 3,
      blacklistWindow: null,
      signed: false,
      gone: false,
    };
  }
  freezeEstimate(s, t);
  return id;
}

function approachPlayer(s, id: string, key: string) {
  const member = worldMember(s, key);
  if (!member || member.clubId !== id || id === s.clubId)
    return { ok: false, message: "归属已变更，请重查当前名单" };
  const p = member.player;
  const t =
    allMarketTargets(s).find(
      (x) => marketPerson(x) === key && currentSeller(s, x) === id,
    ) || seniorTarget(s, p, id);
  if (member.block || !isWindowOpen(s))
    return { ok: false, message: member.block || "转会窗开放后可以询价" };
  if (targetReserved(s, t) || rivalRefuses(s, t))
    return { ok: false, message: "已锁定加盟或对方拒绝交易" };
  const transferredThisWindow = isWindowTransferred(s, key);
  if (transferredThisWindow && !canLoanInTarget(t)) {
    return {
      ok: false,
      message: "该球员本转会窗已完成永久转会，同窗禁止连线转会。",
    };
  }
  // 非卖品按球队实际可用替补判断，拒谈结果记到合同归属方和当期窗口。
  const block = marketBlock(s, t);
  (s.director.inquiries ??= {})[key] = {
    window: currentWindowKey(s),
    owner: id,
    block,
  };
  if (block) return { ok: false, message: block };
  const targetId = publishTarget(s, t);
  if (!isTargetAvailable(s, targetId))
    return { ok: false, message: "此球员目前不可谈" };
  const ask = effectiveAskingFee(s, t);
  return {
    ok: true,
    message: transferredThisWindow
      ? "该球员本转会窗刚完成转会，同窗禁止二次永久转会，仅可商谈纯租借"
      : "对方愿意洽谈，参考要价 €" + ask + "M",
    page: "trade:target:" + encodeURIComponent(targetId),
  };
}

function marketDeal(s, p, from, to, fee, down, wage, years, role): WorldDeal {
  const key = worldPersonKey(p);
  return {
    id: [worldSeason(s), currentWindowKey(s), key, from, to].join("/"),
    key,
    from,
    to,
    fee,
    down,
    wage,
    years,
    role,
    player: p,
  };
}

function activeAuction(s, key: string) {
  const auction = footballWorld(s).auctions?.[key];
  return auction?.window === currentWindowKey(s) &&
    auction.year === worldSeason(s) &&
    auction.buyer === s.clubId
    ? auction
    : null;
}

// 后台经营者与手动报价共用资格复核。已在竞价的目标先收集报价，再决定去向。
function holdRivalBid(s, deal) {
  const auction = activeAuction(s, deal.key);
  if (
    !auction ||
    auction.closed ||
    auction.from !== deal.from ||
    auction.exited ||
    deal.to === s.clubId
  )
    return false;
  if (!worldDealBlock(s, deal)) {
    const { player, ...terms } = deal;
    auction.bids[deal.to] = terms;
  }
  return true;
}

// 截止日也会发起竞价，不能读取另一名球员谈判锁定的要价。
function auctionAskingFee(s, t) {
  const neg = s.negotiation;
  if (neg?.mode === "buy" && neg.targetId === t.player_id)
    return neg.lockedAskFee ?? effectiveAskingFee(s, t);
  return effectiveAskingFee(s, t);
}

const RIVAL_BID_CHANCE = 0.3;

// 高性价比 T3 香饽饽判定（转会规格 §4.3）：T3 层级且能力 ≥ 本队首发均值，或 ≤22 岁高潜（潜 ≥ 80）触发更高概率 AI 竞价。
function isHotBargainTarget(s, t): boolean {
  if (!t || t.isFreeAgent) return false;
  const sTier =
    typeof sellerProtectionTier === "function"
      ? sellerProtectionTier(s, t)
      : null;
  if (!sTier || sTier.tier !== "T3") return false;
  const ab = Number(t.true_ability ?? t.ability ?? 65);
  const pot = Number(t.potential ?? ab);
  const age = Number(t.age ?? 25);
  if (age <= 22 && pot >= 80) return true;
  const xi =
    typeof selectBestXI === "function" ? selectBestXI(s).xi : (s.squad || []).slice(0, 11);
  const xiAvg = xi.length
    ? xi.reduce((sum, p) => sum + (Number(p.ability) || 68), 0) / xi.length
    : 72;
  return ab >= xiAvg;
}

function openAuction(s, t, opts?: { forceRivals?: boolean }) {
  const from = currentSeller(s, t);
  if (!from) return;
  const key = marketPerson(t);
  const prior = activeAuction(s, key);
  // 从普通谈判、自由竞价或旧报价重进均复用同一组竞争者。旧档曾漏生成的空竞价只补一次。
  if (
    prior &&
    !prior.closed &&
    prior.from === from &&
    (prior.opened || Object.keys(prior.bids).length)
  ) {
    prior.exited = false;
    prior.opened = true;
    return;
  }
  const auctions = (footballWorld(s).auctions ??= {});
  const auction = (auctions[key] = {
    from,
    buyer: s.clubId,
    year: worldSeason(s),
    window: currentWindowKey(s),
    bids: {},
    opened: true,
    targetId: t.player_id,
    exited: false,
    closed: false,
  });
  // 普通买人 30% 触发抢购；高性价比 T3 香饽饽提升至 72%，防止无限慢慢磨价。
  const rivalChance = isHotBargainTarget(s, t) ? 0.72 : RIVAL_BID_CHANCE;
  if (
    !opts?.forceRivals &&
    worldRandom(s, "auction-gate-" + key)() >= rivalChance
  ) {
    return;
  }
  // 按世界身份、本档种子和声望/需求分层生成跟价者，避免草根被顶级豪门抢或超巨被弱旅抢。
  const p = worldMember(s, key).player;
  const random = worldRandom(s, "auction-" + key);
  const base = Math.max(t.asking_fee_m, auctionAskingFee(s, t));
  const rawClubs = worldClubList(s).filter(
    (c) => c.clubId !== from && c.clubId !== s.clubId,
  );
  let clubs = rawClubs;
  for (const tol of [0, 600, 1400]) {
    const matched = rawClubs.filter((c) => {
      const def = CLUB_BY_ID[c.clubId];
      return def && clubMatchesPlayerPrestige(def, p, tol);
    });
    if (matched.length >= 2) {
      clubs = matched;
      break;
    }
  }
  const start = Math.floor(random() * Math.max(1, clubs.length));
  for (
    let i = 0;
    i < clubs.length && Object.keys(auction.bids).length < 2;
    i++
  ) {
    const c = clubs[(start + i) % clubs.length];
    const fee = round1(base * (1 + random() * 0.12));
    const wage = round1(t.desired_wage_k * (1 + random() * 0.15));
    const bid = marketDeal(
      s,
      p,
      from,
      c.clubId,
      fee,
      fee,
      wage,
      3,
      t.desired_role,
    );
    holdRivalBid(s, bid);
  }
  // 若声望匹配池中无人预算达标，则回退至全库兜底寻找有资金能力的竞争者。
  if (Object.keys(auction.bids).length < 2 && clubs !== rawClubs) {
    const fallbackStart = Math.floor(random() * Math.max(1, rawClubs.length));
    for (
      let i = 0;
      i < rawClubs.length && Object.keys(auction.bids).length < 2;
      i++
    ) {
      const c = rawClubs[(fallbackStart + i) % rawClubs.length];
      if (auction.bids[c.clubId]) continue;
      const fee = round1(base * (1 + random() * 0.12));
      const wage = round1(t.desired_wage_k * (1 + random() * 0.15));
      const bid = marketDeal(
        s,
        p,
        from,
        c.clubId,
        fee,
        fee,
        wage,
        3,
        t.desired_role,
      );
      holdRivalBid(s, bid);
    }
  }
}

// 旧存档可能在个人条款或体检阶段才恢复，不能等到再提交转会费才显示竞争。
function restoreNegotiationAuction(s) {
  const neg = s.negotiation;
  if (
    neg?.mode !== "buy" ||
    !["club", "contract", "medical"].includes(neg.field)
  )
    return;
  const t = getTargetDef(s, neg.targetId);
  if (!t || !isTargetAvailable(s, neg.targetId)) return;
  const auction = activeAuction(s, marketPerson(t));
  if (!auction?.opened) openAuction(s, t);
}

function competingBids(s, t, preview = false): any[] {
  const auction = activeAuction(s, marketPerson(t));
  // 退出普通谈判后仍可从情报板查看对手，查看本身不会替玩家重返竞价。
  if (!auction || auction.closed || (auction.exited && !preview)) return [];
  return Object.values<WorldDeal>(auction.bids).filter(
    (bid) => !worldDealBlock(s, bid),
  );
}

// 单次施压绑定原始买卖双方、球员和窗口，同窗退出再谈也不能刷新机会。
function pendingBidPressure(s, t) {
  const auction = activeAuction(s, marketPerson(t));
  if (!auction || auction.closed || auction.from !== currentSeller(s, t))
    return;
  const offer = auction.refusal;
  if (offer && !offer.answer && offer.targetId === t.player_id) return offer;
}

function noteRefusedBid(s, t, neg, value: number) {
  const key = marketPerson(t);
  const auction = activeAuction(s, key);
  if (!auction || auction.closed || auction.refusal?.answer || value <= 0)
    return;
  const member = worldMember(s, key);
  if (member?.ownerId !== auction.from || member.block) return;

  // 球员明确拒绝个人合同不触发施压。观望时综合考虑生涯目标、球队声望和待遇。
  const goal = careerGoal(s, member.player, auction.from);
  const interested =
    neg.pricing?.will !== "拒绝" &&
    (neg.pricing?.will === "愿意" ||
      (!goal.done && goal.kind === "dream" && goal.club === s.clubId) ||
      (worldReputation(s, s.clubId) > worldReputation(s, auction.from) &&
        neg.wage >= member.player.wage_k));
  if (!interested) return;
  auction.refusal = {
    targetId: t.player_id,
    turn: worldTurn(s),
    fee: neg.fixedFee,
    value,
    ask: neg.lockedAskFee ?? effectiveAskingFee(s, t),
  };
  neg.lastQuote +=
    " " + t.name + " 有意加盟，经纪人正向原队施压，要求重启谈判。";
}

function followBidPressure(s, targetId: string) {
  const t = getTargetDef(s, targetId);
  const offer = t && pendingBidPressure(s, t);
  const m = s.market[targetId];
  if (!offer || !isWindowOpen(s) || !m || m.gone || m.signed)
    return { ok: false, message: "原报价已失效" };
  const neg = s.negotiation;
  if (
    s.listing ||
    (neg &&
      (neg.targetId !== targetId ||
        !["club", "club_failed"].includes(neg.field)))
  )
    return { ok: false, message: "请先结束其他谈判" };
  // 即使有经纪人介入，也不得越过归属变更、预签、世仇或注册禁令。
  const block = dealRestriction(s, 0) || marketBlock(s, t);
  if (
    block ||
    targetReserved(s, t) ||
    rivalRefuses(s, t) ||
    powerStage(s) >= 3 ||
    s.audit
  )
    return { ok: false, message: block || "当前交易资格不允许重谈" };
  // 仍按原报价的折算价值和原要价比较，事后改滑杆不改变卖方答复。
  const reopen = gapFeedback(offer.value, offer.ask).tier !== "far";
  const response = reopen
    ? "同意重启，转会费折算须达到 €" + offer.ask + "M，需重新提交报价"
    : "维持拒绝，原报价与要价相差太大";
  const message =
    t.name +
    " 的经纪人施压后，原队对固定 €" +
    offer.fee +
    "M、折算 €" +
    offer.value +
    "M 的报价" +
    response +
    "。";
  offer.answer = message;
  s.director.agentReply = { name: t.name, status: reopen ? "施压后同意重谈" : "施压后仍维持拒绝" };
  if (reopen) {
    // 只恢复一次正式出价的机会，不将之前被拒的条款视作已经成交。
    m.clubPatience = Math.min(3, m.clubPatience + 1);
    m.blacklistWindow = null;
    if (neg) {
      neg.field = "club";
      neg.clubPatience = m.clubPatience;
      neg.lastGapTier = null;
    }
  }
  if (neg) neg.lastQuote = message;
  addNews(
    s,
    "transfer",
    "经纪人施压",
    t.name + (reopen ? " · 可重谈" : " · 维持拒绝"),
    message,
    reopen ? "good" : "warn",
  );
  return {
    ok: true,
    message,
    page:
      reopen && !neg
        ? "trade:target:" + encodeURIComponent(targetId)
        : undefined,
  };
}

function auctionSummary(s, t, preview = false) {
  return competingBids(s, t, preview)
    .map(
      (b) =>
        CLUB_BY_ID[b.to].display_name +
        " €" +
        b.fee +
        "M / 周薪 €" +
        b.wage +
        "K · " +
        b.role,
    )
    .join("，");
}

// 球员已有去向时，同一人的其他谈判（含挂起队列）一并结束。续约和另一名球员的谈判仍保留。
function closeTargetNegotiation(s, target) {
  const key = marketPerson(target);
  const neg = s.negotiation;
  if (neg?.mode === "buy") {
    const current = getTargetDef(s, neg.targetId);
    if (current && marketPerson(current) === key) s.negotiation = null;
  }
  if (Array.isArray(s.negotiations)) {
    s.negotiations = s.negotiations.filter((item) => {
      if (item?.mode !== "buy") return true;
      const cur = getTargetDef(s, item.targetId);
      return !(cur && marketPerson(cur) === key);
    });
  }
}

// 先对比卖方收到的有效金额，再按球员的薪资、定位和个人志向决定最终去向。
function preparePurchase(s, t, neg, fee, down, swap, allowLastCall = false) {
  const from = currentSeller(s, t);
  if (!from) return { deal: null, block: "", lastCall: null };
  const reason = marketBlock(s, t);
  if (reason) return { deal: null, block: reason, lastCall: null };
  const member = worldMember(s, marketPerson(t));
  const p = member.player;
  const deal = marketDeal(
    s,
    p,
    from,
    s.clubId,
    fee,
    down,
    neg.wage,
    neg.years,
    neg.role,
  );
  deal.installmentYears = neg.installmentYears;
  if (swap) {
    // 互换时对手也要满足禁注册、人员数量和交换后的周薪限制。
    deal.swapKey = worldPersonKey(swap);
    const outgoing = marketDeal(
      s,
      swap,
      s.clubId,
      from,
      0,
      0,
      swap.wage_k,
      swap.contract_years,
      swap.role_promise,
    );
    outgoing.swapKey = deal.key;
    const stop = worldDealBlock(s, outgoing);
    if (stop) return { deal: null, block: "互换无法成交 · " + stop, lastCall: null };
  }
  const block = worldDealBlock(s, deal);
  if (block) return { deal: null, block, lastCall: null };
  const rivals = competingBids(s, t);
  if (rivals.length) {
    const goal = careerGoal(s, p, from);
    const score = (bid) => {
      const role = 1 - ROLES.indexOf(bid.role) * 0.05;
      const feeScore = bid === deal ? clubOfferValue(s, neg) : bid.fee;
      const terms = bid.wage * role * careerPreference(s, goal, bid.to);
      return (
        feeScore / Math.max(1, t.asking_fee_m) +
        terms / Math.max(1, t.desired_wage_k)
      );
    };
    const best = rivals.sort(
      (a, b) => score(b) - score(a) || a.to.localeCompare(b.to),
    )[0];
    const bestScore = score(best);
    const dealScore = score(deal);
    if (bestScore > dealScore) {
      // 接近的竞价战给玩家一次 FM 式「最后加价反截胡（Last Call）」机会；悬殊差距仍直接被截胡。
      if (allowLastCall && !neg.lastCallUsed && bestScore <= dealScore * 1.18) {
        const gapRatio = bestScore / Math.max(0.1, dealScore) - 1;
        const neededWage = round1(
          Math.max(
            neg.wage * (1 + Math.max(0.08, gapRatio * 1.2)),
            best.wage * 1.04,
          ),
        );
        return {
          deal: null,
          block: "",
          lastCall: {
            rivalId: best.to,
            rivalName: CLUB_BY_ID[best.to].display_name,
            rivalFee: best.fee,
            rivalWage: best.wage,
            rivalRole: best.role,
            neededWage,
            neededBonus: 2,
          },
        };
      }
      commitWorldDeal(s, { ...best, player: p });
      s.director.lastHijack = { turn: worldTurn(s), id: best.to, player: t.name };
      activeAuction(s, member.key).closed = true;
      s.market[t.player_id].gone = true;
      closeTargetNegotiation(s, t);
      const message =
        CLUB_BY_ID[best.to].display_name +
        " 以更合适的费用和个人待遇签下 " +
        t.name +
        "，本队未扣款";
      recordClubNews(s, "转会",
        "transfer",
        "遭遇截胡",
        t.name + " 选择其他球队",
        message,
        "warn",
      );
      closeDeadlineOffers(s, member.key, message);
      return { deal: null, block: message, lastCall: null };
    }
  }
  return { deal, block: "", lastCall: null };
}

// 300 队全库快速检索（不扣 AP，不写入初评 estimates，可直接一键询价）
interface WorldPlayerQuery {
  keyword?: string;
  position?: string;
  league?: string;
  minAge?: number;
  maxAge?: number;
  minAbility?: number;
  maxFee?: number;
  maxWageK?: number;
  affordableOnly?: boolean;
  willingOnly?: boolean;
  fitOnly?: boolean;
  contractYearOnly?: boolean;
  excludeUntouchable?: boolean;
  loanOnly?: boolean;
  origin?: "" | "homegrown" | "foreign";
  sortBy?: "default" | "ability_desc" | "fee_asc" | "wage_asc" | "age_asc" | "contract_asc";
  limit?: number;
}

// 过滤和排序共用公开区间中点，不能用排序反推迷雾中的真实能力。
function visibleAbility(s, p): number {
  if (!s.director.fog) return p.true_ability ?? p.ability;
  const bounds = scoutPreview(s, p).ability.split("–").map(Number);
  return (bounds[0] + bounds.at(-1)) / 2;
}

function searchWorldPlayers(s, q: WorldPlayerQuery = {}) {
  const kw = String(q.keyword || "")
    .trim()
    .toLowerCase();
  const pos = String(q.position || "").trim();
  const lg = String(q.league || "").trim();
  const maxAge = Number(q.maxAge) || 0;
  const limit = clamp(Math.floor(Number(q.limit) || 40), 1, 100);
  const budget = q.affordableOnly ? usableCash(s) : Infinity;
  const results: {
    clubId: string;
    clubName: string;
    league: string;
    key: string;
    player: any;
    ability: number;
    askEst: number;
    willing: any;
    windowTransferred: boolean;
  }[] = [];
  for (const { clubId, name: clubName, league } of worldClubList(s)) {
    if (clubId === s.clubId) continue;
    if (lg && league !== lg) continue;
    const clubHit = kw && clubName.toLowerCase().includes(kw);
    for (const p of worldRoster(s, clubId)) {
      if (p.incoming || p.retired) continue;
      if (pos && pos !== "all") {
        const hit =
          p.position === pos ||
          (pos === "前锋" && (p.position === "前锋" || p.position === "边锋")) ||
          (pos === "中场" && (p.position === "中场" || p.position === "后腰")) ||
          (pos === "后卫" && (p.position === "中卫" || p.position === "边后卫"));
        if (!hit) continue;
      }
      if (q.minAge && p.age < q.minAge) continue;
      if (q.maxWageK && p.wage_k > q.maxWageK) continue;
      if (q.origin && (registrationOriginTag(s, p).label === "外援") !== (q.origin === "foreign")) continue;
      if (maxAge > 0 && p.age > maxAge) continue;
      if (q.contractYearOnly && p.contract_years !== 1) continue;
      // 迷雾下只用公开的战术标签，避免通过筛选推断隐藏特质。
      if (q.fitOnly && (!s.coach || !fitsSystem(
        s.director.fog ? { ...p, traits: [] } : p, s.coach.tactic,
      ))) continue;
      if (
        kw &&
        !clubHit &&
        !matchesPersonKeyword(p, kw) &&
        !String(p.position || "")
          .toLowerCase()
          .includes(kw)
      )
        continue;
      const mult =
        (p.role_promise === "绝对核心" ? 1.25 : 1) *
        contractAskingFactor(s, p, clubId);
      const askEst = mult === 0 ? 0 : round1(Math.max(1, calcMarketValue(p) * mult));
      if (askEst > budget || (q.maxFee && askEst > q.maxFee)) continue;
      const target = { ...p, sourceClub: clubId };
      if (q.excludeUntouchable || q.loanOnly) {
        const tier = sellerProtectionTier(s, target);
        if (q.excludeUntouchable && tier.tier === "T1") continue;
        if (q.loanOnly && (!tier.allowLoan || !canLoanInTarget(p))) continue;
      }
      const willing = transferWillingness(s, target);
      if (q.willingOnly && !willing.allowed) continue;
      if (q.loanOnly && !willing.allowed && !willing.loanOnly) continue;
      const ability = visibleAbility(s, p);
      if (q.minAbility && ability < q.minAbility) continue;
      const pKey = worldPersonKey(p);
      results.push({
        clubId, clubName, league, key: pKey, player: p,
        ability, askEst, willing,
        windowTransferred: isWindowTransferred(s, pKey),
      });
    }
  }
  results.sort((a, b) => {
    switch (q.sortBy) {
      case "ability_desc": return b.ability - a.ability;
      case "fee_asc": return a.askEst - b.askEst;
      case "wage_asc": return a.player.wage_k - b.player.wage_k;
      case "age_asc": return a.player.age - b.player.age;
      case "contract_asc": return a.player.contract_years - b.player.contract_years;
    }
    const wa = a.willing.allowed ? 2 : a.willing.loanOnly ? 1 : 0;
    const wb = b.willing.allowed ? 2 : b.willing.loanOnly ? 1 : 0;
    if (wb !== wa) return wb - wa;
    return b.ability - a.ability;
  });
  // 保留已有数组调用方，同时给分页视图提供命中总数。
  const hits = results.slice(0, limit);
  return Object.assign(hits.slice(), { hits, total: results.length });
}

// 外部事件可能只说明一方。仅为有证据的俱乐部记成交，不能给猜测的队伍收付款。
function outsideTransfer(s, p, side: "sale" | "buy", fee: number) {
  const buying = side === "buy";
  const key = worldPersonKey(p);
  if (!buying) settleWorldShare(s, key, s.clubId, "external", fee);
  footballWorld(s).owners[key] = buying ? s.clubId : "external";
  markWindowTransferred(s, key);
  recordClubTransfer(s, p, buying ? "" : s.clubId, buying ? s.clubId : "", fee);
}

// 旧将回购沿用最新有效的合同持有人。外部买家没有世界名单时，才使用原队保存的人物记录。
function formerBuyBlock(s, p, fee: number) {
  const key = worldPersonKey(p);
  const member = worldMember(s, key);
  const owner = footballWorld(s).owners[key];
  // “retired”是退役标记，不能视作名单未登记的外部买家。
  if (
    owner === "retired" ||
    member?.block ||
    member?.ownerId === s.clubId ||
    bosmanReserved(s, key) ||
    (!member && (p.retired || (owner !== s.clubId && CLUB_BY_ID[owner])))
  )
    return "球员当前不能回购";
  if (isWindowTransferred(s, key))
    return "该球员本转会窗已完成转会，不可同窗连线回购";
  const wage = member?.player.wage_k ?? p.wage_k;
  const block = dealRestriction(s, fee) || contractWages(s, wage).block;
  if (block) return block;
  if (s.squad.length >= 30 || wageRoom(s) < wage)
    return "无法满足回购名额或周薪条件";
  return "";
}

// 优先回购和剧情回购签同样的三年合同，薪资与定位以现东家的有效资料为准。
function repurchaseFormer(s, p, fee: number, reason: string) {
  const member = worldMember(s, worldPersonKey(p));
  if (member) {
    inheritPlayerHistory(s, p, member);
    const current = member.player;
    p.wage_k = current.wage_k;
    p.role_promise = current.role_promise;
    p.traits = copy(current.traits);
    p.tactic_tags = copy(current.tactic_tags);
    p.market_value_m = current.market_value_m;
    p.source_club_name = CLUB_BY_ID[member.clubId].display_name;
  }
  // 旧队的合同条款、离队标记和本季出场口径不属于这份新合同。
  for (const field of [
    "departed",
    "destination",
    "departureDeal",
    "isProspect",
    "loan",
    "retired",
    "stats",
    "terms",
    "releasePrice",
    "matchPay",
    "buyback",
    "autoRenew",
  ])
    delete p[field];
  Object.assign(p, {
    signedSeason: s.season,
    signedWindow: currentWindowKey(s),
    origin: "transfer",
    cost: fee,
    contract_years: 3,
    sellOnPercent: 0,
    bonusClause: false,
    bonusAmount: 0,
    releaseClause: false,
  });
  s.squad.push(p);
  joinClub(s, p, reason);
  const deal =
    member &&
    marketDeal(
      s,
      p,
      member.ownerId,
      s.clubId,
      fee,
      fee,
      p.wage_k,
      p.contract_years,
      p.role_promise,
    );
  completePurchase(s, deal, p, fee);
}

function completePurchase(s, deal, p, fee: number) {
  if (deal) {
    const auction = activeAuction(s, deal.key);
    if (auction) auction.closed = true;
    commitWorldDeal(s, deal);
  } else {
    outsideTransfer(s, p, "buy", fee);
    fulfillPlayerGoal(s, p, s.clubId);
  }
  closeDeadlineOffers(s, worldPersonKey(p));
  wageWave(s, p, 0);
  revealEstimate(s, p);
}

function listingDeal(s, p, o) {
  const club = CLUBS_DB.clubs.find((c) => c.display_name === o.buyer);
  if (!club) return null;
  const effectiveWage =
    o.wageSubsidyPct > 0
      ? round1(Math.max(2, p.wage_k * (1 - o.wageSubsidyPct / 100)))
      : p.wage_k;
  return marketDeal(
    s,
    p,
    s.clubId,
    club.club_id,
    o.total,
    o.immediate,
    effectiveWage,
    3,
    p.role_promise,
  );
}

// 报价被俱乐部拒绝时，只有球员确实想去、买方也能履约，才会产生放人矛盾。
function bidAppeal(s, p, listing, offer) {
  const accepted = listing.acceptedByPlayer === offer.id;
  if (
    !accepted &&
    (listing.refusal?.offer === offer.id || listing.pricing?.will === "拒绝")
  )
    return "";
  // 与正式议价共用“差距较大”的口径，不能拿远低于身价的试探报价制造罢训。
  if (
    offer.total <= 0 ||
    gapFeedback(offer.total, listing.value ?? p.market_value_m).tier === "far"
  )
    return "";
  const deal = listingDeal(s, p, offer);
  if (deal && worldDealBlock(s, deal)) return "";
  if (accepted || listing.pricing?.will === "愿意") return "已表达加盟意愿";
  if (p.exitRequest || p.profile?.request === "request_transfer")
    return "已申请离队";
  const goal = p.profile?.goal ?? careerGoal(s, p);
  if (!goal.done && goal.kind === "stay" && goal.club === s.clubId) return "";
  if (!deal) return "";
  if (!goal.done && goal.kind === "dream" && goal.club === deal.to)
    return "希望加盟梦想球队";
  if (
    worldReputation(s, deal.to) > worldReputation(s, s.clubId) &&
    (goal.kind === "title" || p.profile.ambition > p.profile.loyalty)
  )
    return "希望到更高水平球队争冠";
  return "";
}

function refuseBid(s, id) {
  const listing = s.listing;
  const offer = listing?.offers.find((o) => o.id === id);
  if (!offer || !isWindowOpen(s)) return { ok: false, message: "报价已到期" };
  const p = findPlayer(s, listing.playerId);
  if (!p) return { ok: false, message: "球员已不在队" };
  const interest = bidAppeal(s, p, listing, offer);
  if (Array.isArray(s.director?.incomingOffers)) {
    const dropUids = new Set<string>();
    if (listing.fromIncomingUid) dropUids.add(listing.fromIncomingUid);
    for (const o of listing.offers || []) {
      if (o.id && String(o.id).startsWith("incoming_")) {
        dropUids.add(String(o.id).slice("incoming_".length));
      }
    }
    if (dropUids.size) {
      s.director.incomingOffers = s.director.incomingOffers.filter(
        (item) => !dropUids.has(item.uid),
      );
    }
  }
  s.listing = null;
  if (!interest)
    return { ok: true, message: "已拒绝报价，" + p.name + " 未要求重谈" };
  const request = requestDeparture(
    s,
    p,
    "offer",
    interest + "，俱乐部拒绝" + offer.buyer + "的 €" + offer.total + "M 报价",
  );
  if (request) noteRejectedOffer(s, request, offer);
  return {
    ok: true,
    message: request
      ? p.name + " " + interest + "，要求与" + offer.buyer + "重谈"
      : "已拒绝报价，双方仍在和解期",
  };
}

// 模拟经营卖人端需求评分（0–100）：位置缺口 × 层级能力匹配 × 年龄策略 × 周薪性价比 × 梦想/卫星加成。
function evaluateBuyerDemand(s, clubId: string, p, effWage: number, fromHuman = true) {
  const sim = footballWorld(s);
  const clubState = sim.clubs[clubId];
  const def = CLUB_BY_ID[clubId];
  if (!def) return { score: 0, eligible: false, veto: "未知俱乐部" };
  const cap = clubState?.wageCap ?? def.finance.wage_cap_k;
  const squad = worldRoster(s, clubId);
  const active = squad.filter((x) => !x.retired);
  const sortedByAb = active.slice().sort((a, b) => (b.ability || 60) - (a.ability || 60));
  const xi = sortedByAb.slice(0, 11);
  const avgXiAb = xi.length
    ? xi.reduce((sum, x) => sum + (x.ability || 65), 0) / xi.length
    : 68;
  const avgXiWage = xi.length
    ? Math.max(8, xi.reduce((sum, x) => sum + (x.wage_k || 15), 0) / xi.length)
    : 25;
  const top3MinAb = sortedByAb[Math.min(2, Math.max(0, sortedByAb.length - 1))]?.ability ?? avgXiAb + 3;

  const ab = Number(p.ability || 65);
  const pot = Number(p.potential || ab);
  const age = Number(p.age || 25);
  const diff = ab - avgXiAb;

  // 能力远低于买方首发均值（>10）直接剔除
  if (diff < -10) return { score: 0, eligible: false, veto: "能力低于买方标准" };

  // 周薪性价比防甩卖阀（顶级超巨级即战力不误杀）
  const wageRatio = effWage / avgXiWage;
  const capShare = effWage / Math.max(1, cap);
  if (wageRatio > 1.4 && ab < top3MinAb) {
    return { score: 0, eligible: false, veto: "周薪超出买方薪资结构" };
  }
  if (capShare > 0.12 && age >= 29 && !(ab >= top3MinAb && ab >= 82)) {
    return { score: 0, eligible: false, veto: "高龄高薪占帽过高" };
  }

  let score = 45;
  // 1. 位置缺口
  const samePos = active
    .filter((x) => x.position === p.position)
    .sort((a, b) => (b.ability || 60) - (a.ability || 60));
  const secondBest = samePos[1]?.ability ?? 0;
  const clearlyBetterCnt = samePos.filter((x) => (x.ability || 60) >= ab + 3).length;
  if (samePos.length < 2 || ab >= secondBest + 2) score += 30;
  else if (clearlyBetterCnt >= 2) score -= 40;

  // 2. 层级与能力匹配
  if (diff >= -6 && diff <= 8) score += 20;
  else if (diff > 12) score -= 12;

  // 3. 年龄与建队策略
  if (age <= 23 && pot > ab + 6) score += 20;
  else if (age >= 30 && ab <= avgXiAb + 1) score -= 30;

  // 4. 梦想/旧主或卫星队加成（仅玩家俱乐部对外卖人时计入玩家外交互动关系）
  const goal = p.profile?.goal;
  const rel = fromHuman ? s.director?.relations?.[def.display_name] || 0 : 0;
  if ((goal?.kind === "dream" && goal.club === clubId && !goal.done) || rel >= 20) {
    score += 15;
  }

  score = clamp(Math.round(score), 0, 100);
  return { score, eligible: score >= 40, veto: score < 40 ? "综合需求不足" : "" };
}

function diagnoseNoOfferReasons(s, p, wageSubsidyPct = 0): string[] {
  const reasons: string[] = [];
  const effWage =
    wageSubsidyPct > 0
      ? round1(Math.max(2, p.wage_k * (1 - wageSubsidyPct / 100)))
      : p.wage_k;
  const fairWage = Math.max(15, (p.ability - 52) * 3.2);
  if (effWage > fairWage * 1.35 || effWage >= 140) {
    reasons.push("周薪超出同级买家承受上限（建议贴薪 25%–50% 重试）");
  }
  if ((p.age || 25) >= 30) {
    reasons.push("30+ 高龄导致买方对折旧和转售价值持观望态度");
  }
  if ((p.ability || 65) < 72 && effWage >= 60) {
    reasons.push("能力与当前薪资性价比倒挂，同位置需求饱和");
  }
  if (!reasons.length) {
    reasons.push("当前窗口目标买家预算与位置需求暂未匹配（可尝试清仓降价、先租后卖或协商遣散）");
  }
  return reasons;
}

// 先按可用首付、周薪帽与真实需求匹配分（demandScore >= 40）筛选买方，再在接受报价时复查。
function listingBuyers(s, p, down, wageSubsidyPct = 0) {
  const sim = footballWorld(s);
  const goal = p.profile?.goal;
  const effWage =
    wageSubsidyPct > 0
      ? round1(Math.max(2, p.wage_k * (1 - wageSubsidyPct / 100)))
      : p.wage_k;
  const windowKey = worldSeason(s) + (s.round <= 4 ? "-summer" : "-winter");
  const scored: { name: string; score: number; isDream: boolean }[] = [];
  for (const c of worldClubList(s)) {
    const id = c.clubId;
    if (id === s.clubId || c.name === s.director.domino?.buyer) continue;
    const clubState = sim.clubs[id];
    const prior = s.career.director.clubs[id];
    if (clubState?.ban === windowKey || prior?.ban === windowKey) continue;
    const funds =
      clubState?.cash ?? CLUB_BY_ID[id].finance.transfer_budget_m;
    if (funds < down) continue;
    const proceeds =
      clubState?.transferWindow === windowKey ? clubState.transferSurplus : 0;
    if (
      (clubState?.cap === windowKey || prior?.cap === windowKey) &&
      down > proceeds
    )
      continue;
    const cap = clubState?.wageCap ?? CLUB_BY_ID[id].finance.wage_cap_k;
    const squad = worldRoster(s, id);
    if (
      squad.length >= 30 ||
      round1(backgroundWage(s, id, squad) + effWage) > cap
    )
      continue;
    const dem = evaluateBuyerDemand(s, id, p, effWage);
    if (!dem.eligible) continue;
    const isDream = !!(goal?.kind === "dream" && goal.club === id && !goal.done);
    scored.push({ name: c.name, score: dem.score, isDream });
  }
  scored.sort(
    (a, b) => Number(b.isDream) - Number(a.isDream) || b.score - a.score,
  );
  return scored.map((x) => x.name);
}

function attachMember(s, p, t) {
  const from = currentSeller(s, t);
  if (!from) return;
  const member = worldMember(s, marketPerson(t));
  if (member?.clubId === from) inheritPlayerHistory(s, p, member);
}

// 从现东家复制随人变化的资料，不覆盖谈判刚确定的工资、年限、角色和附加条款。
function inheritPlayerHistory(s, p, member) {
  const original = member.player;
  p.worldKey = member.key;
  p.profile = original.profile
    ? copy(original.profile)
    : profileOf(s, { ...original });
  p.profile.goal ??= careerGoal(s, p, member.clubId);
  p.age = original.age;
  p.ability = original.ability;
  p.potential = original.potential;
  p.injuredRounds = original.injuredRounds ?? 0;
  // 离队期间可能已完成康复，旧队留存的治疗单不能再次生效。
  for (const field of [
    "retirement",
    "treatment",
    "lastRecovery",
    "academyClub",
    "pos_prof",
  ]) {
    if (original[field] == null) delete p[field];
    else p[field] = copy(original[field]);
  }
}

function completeMarketArrival(s, p, target, fee) {
  const from = currentSeller(s, target);
  if (p.incoming) {
    // 普通改租、体检改租和截止日租入都结束原购买竞价，母队仍保留合同。
    p.origin = "租入";
    if (from) {
      const key = worldPersonKey(p);
      const auction = activeAuction(s, key);
      if (auction) auction.closed = true;
      // 接手母队时会剔除外租球员，期满归还仍需沿用原工资与剩余合同。
      const source = worldMember(s, key).player;
      p.incoming.contract = {
        player_id: source.player_id,
        contract_years: source.contract_years,
        wage_k: source.wage_k,
        role_promise: source.role_promise,
        origin: source.origin,
      };
      p.incoming.ownerId = from;
      const info = footballWorld(s).heritage?.clubs[s.clubId]?.people[key];
      if (info?.year === worldSeason(s)) p.incoming.previousGames = info.season[0];
      footballWorld(s).owners[key] = s.clubId;
      const owner = worldClub(s, from);
      owner.cash = round1(owner.cash + fee);
      owner.ffpMargin = round1(owner.ffpMargin + fee);
    }
    closeDeadlineOffers(s, marketPerson(target));
    // 到队当天已有周薪，立即履行匹配条款。以后同薪买断不重复调薪或扣租借费。
    wageWave(s, p, 0);
    revealEstimate(s, p);
    return;
  }
  const deal =
    from &&
    marketDeal(
      s,
      p,
      from,
      s.clubId,
      fee,
      fee,
      p.wage_k,
      p.contract_years,
      p.role_promise,
    );
  completePurchase(s, deal, p, fee);
}

function noteBuyout(s, p, price) {
  const owner = p.incoming.ownerId;
  if (!owner) {
    outsideTransfer(s, p, "buy", price);
    return;
  }
  const deal = marketDeal(
    s,
    p,
    owner,
    s.clubId,
    price,
    0,
    p.wage_k,
    4,
    p.role_promise,
  );
  // 普通买断从下季账本支付，待注册买断在实际到队时立即支付。
  if (s.season > p.incoming.season) deal.down = price;
  commitWorldDeal(s, deal);
}

// 名单和复盘都只读。导航携带稳定身份，球员换队后旧按钮不会向旧主报价。
function transferDesk(s, page: string, emit: DeskAdd) {
  // 离职时关闭之前已渲染的操作，不影响仅用于浏览的导航。
  const add: DeskAdd = (label, run, destination) => {
    if (!run) return emit(label, null, destination);
    emit(label, () =>
      s.gameOver || footballWorld(s).unemployed
        ? { ok: false, message: "离任后不能操作原球队" }
        : run(),
    );
  };
  const [, section, encoded] = page.split(":");
  const id = decodeURIComponent(encoded || "");
  const toPlayer = (p) =>
    "trade:player:" + encodeURIComponent(worldPersonKey(p));
  if (section !== "home") add("返回转会与球员生涯", null, "trade:home");
  if (s.gameOver || footballWorld(s).unemployed) {
    add("当前尚未执掌球队");
    return;
  }
  if (section === "home") {
    const active = s.squad.filter(isPendingPlayerRequest);
    add("待处理 · " + active.length + " 人");
    for (const p of active) {
      const status =
        p.exitRequest?.status || (p.payClaim ? "要求加薪" : "计划退役");
      add(p.name + " · " + status, null, toPlayer(p));
    }
    for (const p of s.squad.filter(trackingPlayerRequest)) {
      add(p.name + " · " + (p.exitRequest?.status ?? "已沟通退役"), null, toPlayer(p));
    }
    // 离开谈判室后仍可从办公室查看当前窗口的原报价答复。
    if (isWindowOpen(s)) {
      for (const t of allMarketTargets(s)) {
        const offer = pendingBidPressure(s, t);
        if (!offer) continue;
        add(t.name + " · 跟进经纪人施压 · 原报价 €" + offer.fee + "M",
          () => followBidPressure(s, t.player_id));
      }
    }
    add("对手名单与主动询价", null, "trade:leagues");
    add("挂牌目标与自由竞价", null, "trade:offers");
    add("全队职业目标", null, "trade:squad");
    add("退役球员与教练聘用", null, "trade:coaches");
    add("球探估计与复盘", null, "trade:reports");
    return;
  }
  if (section === "leagues") {
    for (const league of LEAGUES) add(league, null, "trade:league:" + league);
    return;
  }
  if (section === "league") {
    add("选择其他联赛", null, "trade:leagues");
    for (const club of worldClubList(s)) {
      if (club.clubId !== s.clubId && club.league === id)
        add(club.name, null, "trade:club:" + club.clubId);
    }
    return;
  }
  if (section === "club") {
    add(CLUB_BY_ID[id].display_name + " · 选择球员询价");
    add("返回联赛", null, "trade:league:" + worldLeague(s, id));
    for (const p of worldRoster(s, id)) {
      const label = p.name + " · " + p.position + " · " + p.age + "岁";
      add(label, () => approachPlayer(s, id, worldPersonKey(p)));
    }
    return;
  }
  if (section === "offers") {
    if (!isWindowOpen(s)) add("夏窗 T3、T4 和冬窗 T8 开放");
    for (const t of availableTargets(s)) {
      add(
        t.name + " · €" + effectiveAskingFee(s, t) + "M",
        null,
        "trade:target:" + encodeURIComponent(t.player_id),
      );
    }
    return;
  }
  if (section === "target") {
    const t = getTargetDef(s, id);
    if (!t || !isTargetAvailable(s, id)) {
      add((t && marketBlock(s, t)) || "目标当前不可谈");
      return;
    }
    const view = scoutView(s, t);
    add(t.name + " · " + t.position + " · " + t.age + " 岁");
    add("能力 " + view.ability + " · 潜力 " + view.potential);
    if (view.note) add(view.note);
    add(
      "参考价 €" +
        effectiveAskingFee(s, t) +
        "M · 预期周薪 €" +
        marketWage(s, t.desired_wage_k) +
        "K",
    );
    if (!view.known) add("定向精查 · 1 AP", () => inspectTarget(s, id));
    add("加入竞价 · 自主报价或退出", () => {
      const seller = currentSeller(s, t);
      if (seller) {
        const result = approachPlayer(s, seller, marketPerson(t));
        if (!result.ok) return result;
      }
      return startNegotiation(s, id);
    });
    return;
  }
  if (section === "squad") {
    for (const p of s.squad) {
      const goal = p.profile?.goal;
      add(
        p.name + " · " + (p.incoming ? "租入" : goal?.text || "尚未表态"),
        null,
        toPlayer(p),
      );
    }
    return;
  }
  if (section === "player") {
    const p = s.squad.find((x) => worldPersonKey(x) === id);
    if (!p) {
      add("球员已离队");
      return;
    }
    add("全队职业目标", null, "trade:squad");
    add(
      p.name +
        " · " +
        p.age +
        "岁 · " +
        p.role_promise +
        " · €" +
        p.wage_k +
        "K/周",
    );
    const goal = p.profile?.goal;
    if (goal) add(goal.text + (goal.done ? " · 已达成" : ""));
    if (p.retirement) {
      add("预计第 " + p.retirement.year + " 季末退役");
      if (!p.retirement.asked)
        add("尝试挽留一季", () => postponeRetirement(s, p));
    }
    const request = p.exitRequest;
    if (request) {
      add(request.status + " · " + Object.values(request.reasons).join("，") + playerRequestHint(s, request));
      if (request.status !== "同意挂牌") {
        add("同意放人", () => resolvePlayerRequest(s, p, "allow"));
        if (!request.rejected && !request.promise)
          add("拒绝离队 · 可能引发施压", () =>
            resolvePlayerRequest(s, p, "reject"),
          );
        if (!request.promise)
          add("留队协商 · 三回合内出场一次", () =>
            resolvePlayerRequest(s, p, "talk"),
          );
      }
      if (isWindowOpen(s))
        add("重新与买家谈判", () => startListing(s, p.player_id));
      else add("转会窗开放后可以挂牌");
    }
    if (p.matchPay) add("合同约定 · 最高薪匹配");
    if (p.payClaim) {
      add(
        "参照" + p.payClaim.name + "的周薪 €" + p.payClaim.wage + "K 要求加薪",
      );
      add("当前周薪空间 €" + wageRoom(s) + "K");
      const block =
        renewalBlock(s, p) || contractWages(s, p.payClaim.wage, p).block;
      if (block) add(block);
      else add("协商新合同", () => startRenewal(s, p.player_id));
      add("拒绝加薪 · 可能申请离队", () => denyRaise(s, p));
    }
    return;
  }
  if (section === "coaches") {
    const alumni = s.world.former.filter(
      (p) => p.retired && p.retirement?.coach,
    );
    if (!alumni.length) add("暂无愿意执教的退役球员");
    for (const p of alumni) {
      const coach = graduateCoach(s, p);
      add(p.name + " · " + coach.tactic + " · 执教能力 " + coach.ability);
      if (p.retirement.hired) add("曾获聘本队主帅，球员履历已保留");
      else
        add("聘为主帅 · 年薪 €" + coach.asking_wage_m_year + "M", () =>
          hireGraduate(s, p),
        );
    }
    return;
  }
  if (section === "reports") {
    const reports = Object.values<any>(s.director.estimates ?? {}).reverse();
    if (!reports.length) add("先派遣球探或向对手询价");
    for (const r of reports) {
      add(
        r.name +
          " · 第 " +
          r.turn +
          " 回合 · " +
          (r.revealed ? "可复盘" : "初评"),
        null,
        "trade:review:" + encodeURIComponent(r.id),
      );
    }
    return;
  }
  const report = s.director.estimates?.[id];
  if (section !== "review" || !report) return;
  add("返回球探报告", null, "trade:reports");
  add(
    report.name +
      " · 球探 " +
      report.level +
      " 星 · 网络 " +
      report.network +
      " 级",
  );
  const visible = report.revealed || !s.director.fog;
  for (const [label, entry] of [
    ["能力", report.ca],
    ["潜力", report.pa],
  ]) {
    add(label + "初估 " + entry.predicted + "（" + entry.range + "）");
    if (visible) {
      const error = entry.predicted - entry.actual;
      const text =
        error === 0
          ? "判断准确"
          : (error > 0 ? "高估 " : "低估 ") + Math.abs(error);
      add("当时实际 " + entry.actual + " · " + text);
    }
  }
  const p = s.squad.find((x) => worldPersonKey(x) === report.key);
  if (visible && p) {
    const change = p.ability - report.ca.actual;
    const games = p.stats?.season === s.season ? p.stats.games : 0;
    add(
      "后续能力变化 " +
        (change > 0 ? "+" : "") +
        change +
        " · 本季出场 " +
        games +
        " 次",
    );
  }
  const t = getTargetDef(s, id);
  if (t && isTargetAvailable(s, id))
    add("查看目标", null, "trade:target:" + encodeURIComponent(id));
  else if (!p) {
    const current = worldMember(s, report.key);
    if (current && current.clubId !== s.clubId)
      add("重新询价 · " + CLUB_BY_ID[current.clubId].display_name, () =>
        approachPlayer(s, current.clubId, report.key),
      );
    else add("当前不可谈");
  }
}
