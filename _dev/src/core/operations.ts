// 工程和经营合同归俱乐部所有，绝对回合保证换队、跨季不会重置工期。
const facilityRules = {
  stadium: { title: "球场", costs: [10, 16, 25], turns: 2, step: 5000 },
  training: { title: "训练基地", costs: [10, 15, 22], turns: 2, step: 5 },
  medical: { title: "医疗中心", costs: [8, 13, 20], turns: 2, step: 1 },
  scout: { title: "球探网络", costs: [5, 10, 16], turns: 2, step: 1 },
};
type FacilityId = keyof typeof facilityRules;
const ticketOptions = [
  { label: "优惠", rate: 0.8, fans: 1 },
  { label: "标准", rate: 1, fans: 0 },
  { label: "高价", rate: 1.2, fans: -1 },
];
const regionalMarkets = [
  { name: "亚洲", tour: 3, cost: 3 },
  { name: "美洲", tour: 2, cost: 3 },
];
type PlanGoal = "保级" | "青训两人" | "前十" | "财政合规" | "争冠" | "升级";
interface ClubPlan {
  start: number;
  goals: PlanGoal[];
  bonus: number;
  status: "接受" | "还价" | "拒绝" | "签订";
  reviews: string[];
  adjustment?: string;
  youth?: { year: number; people: string[] };
}
interface ClubOperations {
  building?: Partial<Record<FacilityId, number>>;
  completions?: Partial<Record<FacilityId, number[]>>;
  stadiumDebutPending?: number;
  maintPaidSeason?: number;
  ticket?: number;
  ticketYear?: number;
  ticketPolicy?: TicketPolicy;
  lastTicketPrices?: TicketPrices;
  deferredSeasonTicket?: number;
  seasonHomeRemaining?: number;
  ticketLedger?: MatchdayTicketLedger[];
  pendingFanFeedback?: { delta: number; label: string; reason: string };
  campaigns?: {
    year: number;
    fee: number;
    revenue?: number;
    detail?: string;
    influence: number;
  }[];
  draft?: ClubPlan;
  plans?: ClubPlan[];
  planBonus?: { year: number; amount: number };
  wageOverYear?: number;
  deficit?: number;
  payrollYear?: number;
  owner?: string;
  bids?: {
    year: number;
    buyer: string;
    owner: string;
    cash: number;
    goal: PlanGoal;
    votes: number;
    decision?: string;
    reviewFrom?: number;
  }[];
}

function clubOperations(s, id = s.clubId): ClubOperations {
  return (worldClub(s, id).operations ??= {});
}

function operationsActive(s, id: string) {
  return id === s.clubId && !footballWorld(s).unemployed;
}

// 展示和每名球员的计算都只读等级，不能为未投资的后台球队建工程档案。
function facilityLevel(s, key: FacilityId, id = s.clubId): number {
  return (
    footballWorld(s).clubs[id]?.operations?.completions?.[key]?.length ?? 0
  );
}
function getScoutBonus(s) {
  return facilityLevel(s, "scout") * facilityRules.scout.step;
}
function medicalLevel(s) {
  return facilityLevel(s, "medical") * facilityRules.medical.step;
}
function trainingBonus(s) {
  return (facilityLevel(s, "training") * facilityRules.training.step) / 100;
}
function facilityEffect(key: FacilityId, level: number) {
  const value = level * facilityRules[key].step;
  if (key === "stadium") return 20000 + value + " 座";
  if (key === "training") return "正成长 +" + value + "%";
  if (key === "medical") {
    // 零级没有加成，避免把基准风险显示成负零。
    if (value === 0) return "康复速度和伤病复发风险不变";
    return `康复速度 +${value * 20}%，伤病复发风险降低 ${value * 5} 个百分点`;
  }
  return "新报告误差 −" + value + "（最低 1）";
}
function operationDate(turn: number) {
  return `S${Math.ceil(turn / 12)} T${((turn - 1) % 12) + 1}`;
}
function operationsBlock(s, cost = 0) {
  if (s.audit || s.gameOver || footballWorld(s).unemployed)
    return "当前不能签订经营合同";
  const missing = round1(cost - usableCash(s));
  return missing > 0 ? `可用预算还差 €${missing}M` : "";
}
function facilityCost(s, key: FacilityId): number | null {
  const rule = facilityRules[key];
  const base = rule.costs[facilityLevel(s, key)];
  if (base == null) return null;
  if (typeof hasPerk === "function" && hasPerk(s, "fin_builder")) {
    return round1(base * 0.85);
  }
  return base;
}
function startFacility(s, key: FacilityId) {
  const op = clubOperations(s);
  const rule = facilityRules[key];
  const cost = facilityCost(s, key);
  if (op.building?.[key]) return { ok: false, message: rule.title + "施工中" };
  if (cost == null) return { ok: false, message: rule.title + "已满级" };
  const reason = operationsBlock(s, cost);
  if (reason) return { ok: false, message: reason };
  const due = worldTurn(s) + rule.turns;
  (op.building ??= {})[key] = due;
  s.cash = round1(s.cash - cost);
  recordLedger(s, "施工·" + rule.title, -cost);
  remember(s, rule.title + "开工 · 目标 Lv." + (facilityLevel(s, key) + 1) +
    " · €" + cost + "M · 预计 " + operationDate(due) + " 投用", null, "建设");
  return {
    ok: true,
    message: rule.title + "已开工，投用 " + operationDate(due),
  };
}

function beginOperations(s) {
  const sim = footballWorld(s);
  beginHeritage(s);
  updateArchivedSponsors(s);
  for (const id in sim.clubs) {
    const op: ClubOperations = sim.clubs[id].operations;
    if (!op) continue;
    if (!s.scenario && op.ticketYear && !operationsActive(s, id)) {
      if (s.round === 1 && worldLeague(s, id)) prepareTicketSeason(s, id);
    }
    // 离任后仍待表决的提案交由原队自行处理，不再依赖旧页面上的按钮。
    const bid = op.bids?.at(-1);
    if (bid && !bid.decision && !operationsActive(s, id)) {
      settleTakeover(s, bid.votes > 0, id);
    }
    for (const key of Object.keys(op.building ?? {}) as FacilityId[]) {
      const due = op.building[key];
      if (due > worldTurn(s)) continue;
      ((op.completions ??= {})[key] ??= []).push(due);
      delete op.building[key];
      if (key === "stadium") op.stadiumDebutPending = worldSeason(s);
      if (operationsActive(s, id)) {
        const level = facilityLevel(s, key);
        remember(s, facilityRules[key].title + "竣工 · Lv." + level + " · " +
          facilityEffect(key, level), null, "建设", undefined, true);
        addNews(
          s,
          "finance",
          "工程投用",
          key === "stadium"
            ? "球场扩建竣工 · 新看台揭幕在即"
            : facilityRules[key].title + "竣工",
          key === "stadium"
            ? `${facilityEffect(key, facilityLevel(s, key))}；下场主场将迎来新看台揭幕战（上座与看台氛围加成）！`
            : facilityEffect(key, facilityLevel(s, key)),
          "good",
        );
      }
    }
    for (const market of op.campaigns ?? []) {
      if (market.year === worldSeason(s)) continue;
      market.year = worldSeason(s);
      market.fee = 0;
      delete market.revenue;
      delete market.detail;
    }
    // 离任后的原队也在新季按实际联赛调整未到期的条款。
    if (s.round === 1 && op.plans && !operationsActive(s, id)) {
      const league = worldLeague(s, id);
      if (league) adjustClubPlan(s, op, league);
    }
  }
  if (sim.unemployed) return;
  if (!s.scenario && !sim.migrated) {
    prepareTicketSeason(s, s.clubId);
    if (s.round === 2) issueSeasonTickets(s);
  }
  recordCoachTerm(s, s.clubId, s.coach);
  const op = clubOperations(s);
  const pending = op.bids?.at(-1);
  if (
    s.round === 1 &&
    pending &&
    !pending.decision &&
    pending.year + 1 === worldSeason(s)
  ) {
    recordClubNews(s, "经营",
      "board",
      "收购提案",
      pending.buyer + "申请收购",
      `拟注资 €${pending.cash}M，请到经营页表态。`,
      "warn",
    );
  }
  if (op.owner) {
    s.ownerArchetype = op.owner;
    s.board.owner_style = ownerArchetype(s).name;
  }
  if (!s.audit && !s.scenario) mergeClubPlan(s);
}

interface TicketPrices {
  seasonQuotaPct: number;
  seasonPricePerGame: number;
  regularPrice: number;
  marqueePrice: number;
  cupPrice: number;
  nextOverridePrice?: number | null;
}
interface TicketPolicy extends TicketPrices {
  seasonLocked?: boolean;
  seasonSold?: number;
  seasonTotalCash?: number;
  unavailablePct: number;
  awayQuotaPct: number;
  memberSharePct: number;
  memberDiscount: number;
  resaleFeeRate: number;
  operatingCostRate: number;
  lastFloatTurn?: number;
  lastFloatSummary?: string;
  floatedPrices?: string;
}

interface MatchdayContext {
  compType: "league" | CupKind;
  compName: string;
  round: number;
  opponentId: string;
  clubId?: string;
  venue: MatchVenue;
}

interface MatchdayTicketLedger extends MatchdayContext {
  season: number;
  price: number;
  capacity: number;
  sellable: number;
  attendance: number;
  seasonUsed: number;
  seasonRecognized: number;
  memberRevenue: number;
  regularRevenue: number;
  resaleRevenue: number;
  directCost: number;
  netGate: number;
  ownerShare: number;
  recognizedIncome: number;
  cashReceived: number;
}

// 预设只改可编辑项目，季票发售后所有入口沿用已售价格和配额。
function ticketPreset(index: number, policy?: TicketPolicy): TicketPrices {
  const rate = ticketOptions[index].rate;
  return {
    seasonQuotaPct: policy?.seasonLocked ? policy.seasonQuotaPct : 0.55,
    seasonPricePerGame: policy?.seasonLocked ? policy.seasonPricePerGame : Math.round(20 * rate),
    regularPrice: Math.floor(28 * rate),
    marqueePrice: Math.round(42 * rate),
    cupPrice: Math.round(35 * rate),
    nextOverridePrice: null,
  };
}

function currentTicketPreset(op: ClubOperations) {
  const policy = op.ticketPolicy;
  if (!policy) return op.ticket ?? 1;
  const prices = JSON.stringify(ticketPrices(policy));
  return ticketOptions.findIndex((_, i) => JSON.stringify(ticketPreset(i, policy)) === prices);
}

function ticketLabel(op: ClubOperations) {
  return ticketOptions[currentTicketPreset(op)]?.label ?? "自定义";
}

function defaultTicketPolicy(option = 1): TicketPolicy {
  return {
    ...ticketPreset(option),
    unavailablePct: 0.08, awayQuotaPct: 0.05, memberSharePct: 0.35,
    memberDiscount: 0.85, resaleFeeRate: 0.2, operatingCostRate: 0.12,
  };
}

function ticketCapacity(s, id: string, policy: TicketPolicy) {
  const capacity = 20000 + facilityLevel(s, "stadium", id) * facilityRules.stadium.step;
  return { capacity, sellable: Math.floor(capacity * (1 - policy.unavailablePct)) };
}

// 只有在 T01 建立的本季计划可以自动发售，旧档中途加载不补发任何现金。
function prepareTicketSeason(s, id: string) {
  const op = clubOperations(s, id);
  const year = worldSeason(s);
  if (op.ticketYear === year) return op.ticketPolicy;
  const old = op.ticketPolicy;
  const policy = old ?? defaultTicketPolicy(op.ticket);
  if (old) {
    op.lastTicketPrices = ticketPrices(old);
    policy.nextOverridePrice = null;
    delete policy.lastFloatSummary;
    delete policy.floatedPrices;
  }
  op.ticketYear = year;
  op.ticketPolicy = policy;
  policy.seasonLocked = s.round > 1;
  policy.seasonSold = policy.seasonTotalCash = 0;
  op.seasonHomeRemaining = op.deferredSeasonTicket = 0;
  delete op.pendingFanFeedback;
  return policy;
}

function ticketPrices(p: TicketPrices): TicketPrices {
  const { seasonQuotaPct, seasonPricePerGame, regularPrice, marqueePrice, cupPrice, nextOverridePrice } = p;
  return { seasonQuotaPct, seasonPricePerGame, regularPrice, marqueePrice, cupPrice, nextOverridePrice };
}

function seasonTicketOffer(s, id: string, policy: TicketPolicy) {
  const { sellable } = ticketCapacity(s, id, policy);
  const fans = gateFanSupport(s, id);
  const demand = clamp(0.85 + (fans - 60) / 200 - (policy.seasonPricePerGame - 20) * 0.018, 0.15, 1);
  const sold = Math.round(sellable * policy.seasonQuotaPct * demand);
  const homes = operationsActive(s, id)
    ? s.schedule.filter((games) => games.some(([home]) => home === "player")).length
    : footballWorld(s).domestic.groups[worldLeague(s, id)].members.length - 1;
  return { sold, homes, cash: round1(sold * policy.seasonPricePerGame * homes / 1e6) };
}

function issueSeasonTickets(s, id = s.clubId) {
  const op = clubOperations(s, id);
  const policy = op.ticketPolicy;
  const onSale = s.round === 2 || (s.round === 1 && !operationsActive(s, id));
  if (!onSale || op.ticketYear !== worldSeason(s) || policy.seasonLocked) return;
  const { sold, homes, cash } = seasonTicketOffer(s, id, policy);
  policy.seasonLocked = true;
  policy.seasonSold = sold;
  policy.seasonTotalCash = op.deferredSeasonTicket = cash;
  op.seasonHomeRemaining = homes;
  const account = operationsActive(s, id) ? s : worldClub(s, id);
  account.cash = round1(account.cash + cash);
  // 预收只增加现金，比赛结束时才确认 FFP。
  if (account === s) {
    recordLedger(s, "季票预收款（递延）", cash);
    remember(s, "季票发售 · 配额 " + Math.round(policy.seasonQuotaPct * 100) +
      "% · 售出 " + sold + " 张 · 每场 €" + policy.seasonPricePerGame +
      " · 预收递延 €" + cash + "M，分 " + homes + " 场确认", null, "经营");
  }
}

function ticketPriceError(s, draft: TicketPrices) {
  if (s.audit || s.gameOver || footballWorld(s).unemployed) return "当前无法调整票价";
  const policy = prepareTicketSeason(s, s.clubId);
  if (policy.seasonLocked && (draft.seasonPricePerGame !== policy.seasonPricePerGame ||
      draft.seasonQuotaPct !== policy.seasonQuotaPct)) return "季票已锁定";
  if (!(draft.seasonQuotaPct >= 0.4 && draft.seasonQuotaPct <= 0.7) ||
      !Number.isInteger(draft.seasonPricePerGame) || draft.seasonPricePerGame < 12 ||
      draft.seasonPricePerGame > 50) return "季票配额 40%–70%，折算单价 €12–50";
  const prices = [draft.regularPrice, draft.marqueePrice, draft.cupPrice];
  if (draft.nextOverridePrice != null) prices.push(draft.nextOverridePrice);
  if (prices.some((n) => !Number.isInteger(n) || n < 10 || n > 80)) return "单场票必须为 €10–80 的整数";
  return "";
}

function gateFanSupport(s, id) {
  if (operationsActive(s, id)) return fanSupport(s);
  const club = footballWorld(s).clubs[id];
  return clamp((club?.fans ?? 60) + (club?.form?.heat ?? 0), 0, 100);
}

function ticketSentiment(s, draft: TicketPrices) {
  const op = clubOperations(s);
  const base = op.lastTicketPrices ?? ticketPreset(1);
  const ratio = Math.max(draft.regularPrice / base.regularPrice, draft.marqueePrice / base.marqueePrice,
    draft.cupPrice / base.cupPrice, (draft.nextOverridePrice ?? 0) / base.regularPrice,
    op.ticketPolicy.seasonLocked ? 0 : draft.seasonPricePerGame / base.seasonPricePerGame);
  const hot = s.streak.unbeaten >= 3 || !!op.stadiumDebutPending;
  const sold = worldTurn(s) - s.director.lastBelovedSale <= 1;
  const tolerance = 1.1 + (fanSupport(s) - 60) / 500 + (hot ? 0.1 : 0)
    - s.streak.lossStreak * 0.04 - (sold ? 0.08 : 0);
  const delta = ratio > Math.max(1, tolerance) ? -1 : ratio < 0.95 ? 1 : 0;
  const reason = delta < 0 ? "死忠组织对涨幅不满，可能影响上座与氛围。"
    : delta > 0 ? "球迷欢迎亲民定价，家庭看台询票踊跃。"
    : hot ? "看台热度较高，焦点战小幅提价仍有支持。" : "看台反响平稳，球迷希望保持当前定价。";
  return { delta, reason, ratio, sold };
}

function ticketMemoryLine(draft: TicketPrices) {
  return "联赛 €" + draft.regularPrice + "，焦点战 €" + draft.marqueePrice +
    "，杯赛 €" + draft.cupPrice + (draft.nextOverridePrice == null ? "" : "，下一场 €" + draft.nextOverridePrice);
}

function floatTicketPrices(s, draft: TicketPrices) {
  const error = ticketPriceError(s, draft);
  if (error) return { ok: false, message: error };
  const policy = clubOperations(s).ticketPolicy;
  if (policy.lastFloatTurn === worldTurn(s)) return { ok: false, message: "本回合已试探过票价" };
  const { reason } = ticketSentiment(s, draft);
  policy.lastFloatTurn = worldTurn(s);
  policy.floatedPrices = JSON.stringify(ticketPrices(draft));
  remember(s, "票价放风 · " + ticketMemoryLine(draft) + " · " + reason, null, "经营");
  policy.lastFloatSummary = reason;
  return { ok: true, message: policy.lastFloatSummary };
}

function applyTicketPrices(s, draft: TicketPrices) {
  const error = ticketPriceError(s, draft);
  if (error) return { ok: false, message: error };
  const op = clubOperations(s);
  const policy = op.ticketPolicy;
  const prices = ticketPrices(draft);
  if (JSON.stringify(prices) !== JSON.stringify(ticketPrices(policy))) {
    const { delta, reason, ratio } = ticketSentiment(s, draft);
    const surprise = ratio > 1.2 && policy.floatedPrices !== JSON.stringify(prices);
    op.pendingFanFeedback = {
      delta: delta - (surprise ? 2 : 0),
      label: surprise ? "突袭涨价" : "票价反馈",
      reason: surprise ? "事先没有沟通，大幅涨价引发看台抗议。" : reason,
    };
    remember(s, "确认票价 · " + ticketMemoryLine(prices), null, "经营");
    Object.assign(policy, prices);
  }
  return { ok: true, message: "票价已生效，主场赛后公布球迷反应" };
}

function selectTicket(s, option: number) {
  const policy = prepareTicketSeason(s, s.clubId);
  const result = applyTicketPrices(s, ticketPreset(option, policy));
  if (result.ok) clubOperations(s).ticket = option;
  return result;
}

// 预览与结算共享同一份试算。金额单位为百万欧元，分项保留原精度至实际入账。
function estimateGate(
  s,
  ctx: MatchdayContext,
  policy: TicketPolicy,
  sampleReputation?: number,
): MatchdayTicketLedger {
  const id = ctx.clubId ?? s.clubId;
  const home = ctx.venue === "away" ? ctx.opponentId : id;
  const away = ctx.venue === "away" ? id : ctx.opponentId;
  const active = operationsActive(s, home);
  const op: ClubOperations = footballWorld(s).clubs[home]?.operations ?? {};
  const neutral = ctx.venue === "neutral";
  const league = ctx.compType === "league";
  const draw = sampleReputation ?? (CLUB_BY_ID[away] ? worldReputation(s, away) : 3000);
  const marquee = draw >= 8000;
  const price = neutral ? 0 : policy.nextOverridePrice ??
    (!league ? policy.cupPrice : marquee ? policy.marqueePrice : policy.regularPrice);
  const { capacity, sellable } = neutral ? { capacity: 0, sellable: 0 } : ticketCapacity(s, home, policy);
  const advance = !policy.seasonLocked && league && active && ctx.round === 0
    ? seasonTicketOffer(s, id, policy) : null;
  const seasonUsed = league ? Math.min(sellable, advance?.sold ?? policy.seasonSold ?? 0) : 0;
  const remaining = advance?.homes ?? op.seasonHomeRemaining ?? 0;
  const deferred = advance?.cash ?? op.deferredSeasonTicket ?? 0;
  const seasonRecognized = !league ? 0 : remaining <= 1 ? deferred : round1(deferred / remaining);
  const fans = gateFanSupport(s, home);
  const form = active ? clamp(s.streak.unbeaten - s.streak.lossStreak, -3, 3) : 0;
  const reference = league ? marquee ? 42 : 28 : 35;
  const demand = (0.38 + fans / 220 + draw / 28000 + form * 0.025 + (reference - price) * 0.014)
    * (op.stadiumDebutPending ? 1.15 : 1);
  const open = sellable - seasonUsed;
  const sold = Math.round(open * clamp(demand, 0.12, 1));
  // 客队配额在普通票内，不参与会员折扣或欧战分账。
  const visitors = Math.min(sold, Math.floor(sellable * policy.awayQuotaPct));
  const members = Math.floor((sold - visitors) * policy.memberSharePct);
  const resaleSeats = Math.floor(seasonUsed * clamp(0.18 - fans / 1000, 0.05, 0.2));
  const unit = price / 1e6 * (active && hasPerk(s, "fin_gate") ? 1.1 : 1);
  const memberRevenue = members * unit * policy.memberDiscount;
  const regularRevenue = (sold - members) * unit;
  const resaleRevenue = resaleSeats * unit * policy.resaleFeeRate;
  const grossOpen = memberRevenue + regularRevenue + resaleRevenue;
  const directCost = round1((grossOpen + seasonRecognized) * policy.operatingCostRate);
  const netGate = round1(grossOpen + seasonRecognized - directCost);
  const ownerShare = neutral ? 0 : ctx.compType === "domestic_cup" ? 0.45 : 1;
  // 季票已按毛额预收。本场从同一笔扣完成本的净票房中剔除预收部分，避免分开取整产生差额。
  const cashReceived = round1((netGate - seasonRecognized) * ownerShare);
  return {
    ...ctx, season: worldSeason(s), price, capacity, sellable, attendance: seasonUsed + sold,
    seasonUsed, seasonRecognized, memberRevenue, regularRevenue, resaleRevenue,
    directCost, netGate, ownerShare, recognizedIncome: round1(netGate * ownerShare),
    cashReceived,
  };
}

function ticketForecast(s, id: string, awayId: string, option?: number) {
  const op = footballWorld(s).clubs[id]?.operations;
  const p = op?.ticketPolicy ?? defaultTicketPolicy(op?.ticket);
  const bill = estimateGate(s, {
    compType: "league", compName: s.league, round: 0, clubId: id, opponentId: awayId, venue: "home",
  }, option == null ? p : { ...p, ...ticketPreset(option, p) });
  return { ...bill, revenue: bill.recognizedIncome };
}

function revealTicketFeedback(s, op: ClubOperations, bill: MatchdayTicketLedger) {
  if (op.stadiumDebutPending) {
    delete op.stadiumDebutPending;
    adjustFanSupport(s, 4, "新看台揭幕");
    recordClubNews(s, "建设", "finance", "新看台揭幕战", "新看台迎客 " + bill.attendance + " 人",
      "球场扩建完成，球迷支持度 +4。", "good");
  }
  const feedback = op.pendingFanFeedback;
  if (!feedback) return;
  const { delta, label, reason } = feedback;
  delete op.pendingFanFeedback;
  adjustFanSupport(s, delta, reason);
  recordClubNews(s, "球迷", "finance", label, "赛后看台反馈", reason + " 支持度 " + (delta > 0 ? "+" : "") + delta,
    delta < 0 ? "warn" : delta > 0 ? "good" : "info");
  pushFanComment(s, "@主场看台", reason, "roast", label);
}

// 同一俱乐部、赛季、赛事、轮次只入账一次。国内杯赛双方使用同一张主场试算单。
function settleMatchdayGate(s, ctx: MatchdayContext, hostBill?: MatchdayTicketLedger) {
  const id = ctx.clubId ?? s.clubId;
  const home = ctx.venue === "home";
  if (ctx.venue === "away" && ctx.compType !== "domestic_cup") return;
  const year = worldSeason(s);
  const club = CLUB_BY_ID[id] ? worldClub(s, id) : null;
  if (!club) return;
  const active = operationsActive(s, id);
  const op: ClubOperations = club.operations;
  const old = op?.ticketLedger?.find((x) => x.season === year && x.compType === ctx.compType && x.round === ctx.round);
  if (old) return old;
  const league = ctx.compType === "league";
  const book = league ? ((club.gates ??= {})[year] ??= { league: ctx.compName, slips: "" }) : null;
  if (book && (book.rows?.some(([rd]) => rd === ctx.round) ||
      book.slips && ticketEntries(s, book).some((e) => e.rd === ctx.round))) return;
  const host = ctx.venue === "away" ? ctx.opponentId : id;
  const hostOp = footballWorld(s).clubs[host]?.operations;
  const policy = hostOp?.ticketPolicy ?? defaultTicketPolicy(hostOp?.ticket);
  const bill = hostBill ? { ...hostBill, ...ctx } : estimateGate(s, ctx, policy);
  if (league && op?.seasonHomeRemaining) {
    op.deferredSeasonTicket = round1(op.deferredSeasonTicket - bill.seasonRecognized);
    op.seasonHomeRemaining--;
  }
  const account = active ? s : club;
  account.cash = round1(account.cash + bill.cashReceived);
  account.ffpMargin = round1(account.ffpMargin + bill.recognizedIncome);
  if (book) {
    // 后台数千场联赛只保存查阅所需的数值列，兼容既有跨季票夹，避免窄字符溢出。
    (book.rows ??= []).push([ctx.round, ctx.opponentId, bill.price, bill.attendance, bill.cashReceived]);
  }
  if (active || s.career.director.clubs[id]) {
    const tracked = clubOperations(s, id);
    (tracked.ticketLedger ??= []).push(bill);
    if (active) {
      const venue = ctx.venue === "neutral" ? "中立场" : home ? "主场" : "客场";
      const label = `${ctx.compName}第${ctx.round}轮${venue}门票确认 €${bill.recognizedIncome}M` +
        `（季票分摊 €${bill.seasonRecognized}M，本场现金净额 €${bill.cashReceived}M）`;
      recordLedger(s, label, bill.cashReceived);
      if (home) revealTicketFeedback(s, tracked, bill);
    }
  }
  if (home) policy.nextOverridePrice = null;
  return bill;
}

function settleCupTickets(s, cup: CupBracket, game: CupFixture) {
  const common = { compName: cup.name, compType: cup.kind, round: game.stage + 1 };
  const bill = settleMatchdayGate(s, {
    ...common, clubId: game.homeId, opponentId: game.awayId, venue: game.neutral ? "neutral" : "home",
  });
  if (game.neutral || cup.kind === "domestic_cup") {
    settleMatchdayGate(s, {
      ...common, clubId: game.awayId, opponentId: game.homeId, venue: game.neutral ? "neutral" : "away",
    }, bill);
  }
}

function recordGate(s, league: string, rd: number, homeId: string, awayId: string) {
  return settleMatchdayGate(s, {
    compType: "league", compName: league, round: rd,
    clubId: homeId, opponentId: awayId, venue: "home",
  });
}

// 老档保留三字符票据的解码路径。新票据使用数值列，不再限制票价或容量。
function ticketEntries(s, book) {
  const entries = [];
  for (let i = 0; i < book.slips.length; i += 3) {
    const cost = book.slips.charCodeAt(i) - 256;
    const gate = book.slips.charCodeAt(i + 2) - 256;
    entries.push({
      rd: Math.floor(cost / 100),
      price: cost % 100,
      attendance: book.slips.charCodeAt(i + 1) - 256,
      awayId: footballWorld(s).ticketIds[Math.floor(gate / 20)],
      revenue: (gate % 20) / 10,
    });
  }
  for (const [rd, awayId, price, attendance, revenue] of book.rows ?? [])
    entries.push({ rd, awayId, price, attendance, revenue });
  return entries;
}
function facilityInsights(s) {
  const op = s.scenario ? null : clubOperations(s);
  const u24Count = (s.squad || []).filter((p) => (p.age || 25) <= 24).length;
  const injuredCount = (s.squad || []).filter((p) => (p.injuredRounds || 0) > 0).length;
  const squadValueM = round1(
    (s.squad || []).reduce((sum, p) => sum + (Number(p.market_value_m) || 0), 0),
  );
  const sampleAway =
    (s.leagueTeams || []).find((t) => t.clubId && t.clubId !== s.clubId)?.clubId ||
    s.clubId;
  const tk = ticketForecast(s, s.clubId, sampleAway);
  const occPct = Math.round((tk.attendance / Math.max(1, tk.capacity)) * 100);

  return (Object.keys(facilityRules) as FacilityId[]).map((key) => {
    const rule = facilityRules[key];
    const level = facilityLevel(s, key);
    const cost = facilityCost(s, key);
    const due = op?.building?.[key] ?? null;
    const maintenanceM = round1(level * 0.5);
    let bottleneck: string | null = null;
    let roiHint = "";

    if (key === "stadium") {
      if (occPct >= 92 && level < 3) {
        bottleneck = `上座率触顶（${occPct}%），扩建可显著拉升比赛日年营收`;
      }
      roiHint =
        level < 3
          ? `满载时预计每季多收 €2.5–4.5M（约 3–4 季回本，维护 +€0.5M/季）`
          : "已达最高容量，兼享新看台品牌溢价";
    } else if (key === "training") {
      if (u24Count >= 7 && level < 3) {
        bottleneck = `队内 ${u24Count} 名 U24 球员，升级训练基地成长 ROI 极高`;
      }
      roiHint = `全队正成长 +${level * 5}%${level < 3 ? ` → 升级后 +${(level + 1) * 5}%` : ""}，并延缓老将下滑`;
    } else if (key === "medical") {
      if ((injuredCount >= 2 || squadValueM >= 350) && level < 3) {
        bottleneck = `当前伤员 ${injuredCount} 人 / 阵容市值 €${squadValueM}M，建议升级护航出勤`;
      }
      roiHint = `加快康复并降低复发风险，保护核心身价与关键战出勤`;
    } else {
      if (level < 2) {
        bottleneck = "球探等级偏低，能力/潜力评估区间较宽，易错判高潜或合同年捡漏";
      }
      roiHint = `新报告误差 −${level}${level < 3 ? ` → 升级后 −${level + 1}` : ""}，提升低买高卖命中率`;
    }

    return {
      key,
      title: rule.title,
      level,
      maxLevel: 3,
      cost,
      due,
      maintenanceM,
      effect: facilityEffect(key, level),
      nextEffect: level < 3 ? facilityEffect(key, level + 1) : null,
      bottleneck,
      roiHint,
      occupancyPct: key === "stadium" ? occPct : null,
    };
  });
}

function nextHomeFixture(s) {
  for (let rd = 1; rd <= s.schedule.length; rd++) {
    const fixture = domesticFixtureAt(s, s.league, rd, s.clubId);
    if (fixture) {
      if (fixture.homeId === s.clubId && fixture.hg == null)
        return { rd, awayId: fixture.awayId };
    } else if (rd > s.table.player.p) {
      const game = s.schedule[rd - 1].find(([home]) => home === "player");
      if (game) return { rd, awayId: findTeam(s, game[1]).clubId };
    }
  }
}

// 市场沿用巡回球星门槛。签约、传闻和未登场名单不计作本队商业贡献。
function marketForecast(s, index: number, id = s.clubId) {
  const market = regionalMarkets[index];
  const influence = clubOperations(s, id).campaigns?.[index]?.influence ?? 0;
  // 巡回属于原俱乐部。只取该队本季记录，不能引用现任球队或上一季的行程。
  const prior = s.career.director.clubs[id];
  const route = operationsActive(s, id)
    ? s.director.tour
    : prior?.seasonAtExit === worldSeason(s)
      ? prior.tour
      : undefined;
  const tour = route?.index === market.tour;
  const stars = new Map<string, string>();
  for (const p of worldRoster(s, id)) {
    if (!simulatedInternational(p)) continue;
    const n = p.nation;
    const local =
      index === 0
        ? n >= 49 && n <= 90
        : (n >= 91 && n <= 125) || (n >= 187 && n <= 196);
    if (!local) continue;
    const key = worldPersonKey(p);
    if (playedForClub(s, id, key)) {
      stars.set(key, p.name);
    }
  }
  const gain = 5 + (tour ? 3 : 0) + stars.size * 2;
  const revenue = round1(
    2 + influence * 0.08 + (tour ? 2 : 0) + stars.size * 1.5,
  );
  const detail = `推广 +5 · ${tour ? "匹配巡回 +3" : "无匹配巡回"} · 球星${stars.size ? " " + [...stars.values()].join("、") + " +" + stars.size * 2 : "暂无"}`;
  return { gain, revenue, detail };
}
function investMarket(s, index: number) {
  const market = regionalMarkets[index];
  const op = clubOperations(s);
  const reason = operationsBlock(s, market.cost);
  if (reason) return { ok: false, message: reason };
  op.campaigns ??= regionalMarkets.map(() => ({
    year: worldSeason(s),
    fee: 0,
    influence: 0,
  }));
  const campaign = op.campaigns[index];
  if (campaign.fee) return { ok: false, message: "本季已推广" };
  campaign.fee = market.cost;
  tourRevenue(s, -market.cost, market.name + "推广费");
  remember(s, market.name + "市场推广 · 支出 €" + market.cost + "M", null, "经营");
  return { ok: true, message: market.name + "市场推广已启动" };
}
function settleOperations(s) {
  const clubs = footballWorld(s).clubs;
  for (const id in clubs) {
    const op: ClubOperations = clubs[id].operations;
    if (!op) continue;
    // 任职与后台俱乐部按同一标准缴纳每级 €0.5M 的年维护费。
    if (
      !s.scenario &&
      op.maintPaidSeason !== worldSeason(s)
    ) {
      const maint = facilityMaintenanceCost(s, id);
      if (maint > 0) {
        op.maintPaidSeason = worldSeason(s);
        const account = operationsActive(s, id) ? s : clubs[id];
        account.cash = round1(account.cash - maint);
        account.ffpMargin = round1(account.ffpMargin - maint);
        if (account === s) {
          recordLedger(s, "设施年度维护费", -maint);
          remember(s, "设施年度维护费 · 现金与 FFP 各扣 €" + maint + "M", null, "财政");
        }
      }
    }
    if (!op.campaigns) continue;
    op.campaigns.forEach((campaign, index) => {
      if (
        campaign.year !== worldSeason(s) ||
        !campaign.fee ||
        campaign.revenue != null
      )
        return;
      const { gain, revenue, detail } = marketForecast(s, index, id);
      campaign.revenue = revenue;
      campaign.detail = detail;
      campaign.influence = Math.min(100, campaign.influence + gain);
      if (operationsActive(s, id)) {
        tourRevenue(s, revenue, regionalMarkets[index].name + "市场商业收入");
      } else {
        clubs[id].cash = round1(clubs[id].cash + revenue);
        clubs[id].ffpMargin = round1(clubs[id].ffpMargin + revenue);
      }
    });
  }
}

// 同季排名目标只有一份，排名奖惩沿用终审。其余里程碑按合约只调整下一季预算。
function planChoices(s): PlanGoal[] {
  const choices: PlanGoal[] = ["保级", "青训两人", "前十", "财政合规", "争冠"];
  if (isSecondTier(s.league)) choices.push("升级");
  return choices;
}
function planRank(league: string, count: number, goal: PlanGoal) {
  switch (goal) {
    case "保级":
      return safeLeagueRank(count);
    case "前十":
      return 10;
    case "争冠":
      return 1;
    case "升级":
      return league === "英冠" ? 6 : count - safeLeagueRank(count);
  }
}
function currentPlan(s, op: ClubOperations) {
  const plan = op.plans?.at(-1);
  if (plan && worldSeason(s) < plan.start + plan.goals.length) return plan;
}
function adjustClubPlan(s, op: ClubOperations, league: string) {
  const plan = currentPlan(s, op);
  if (!plan) return;
  const at = worldSeason(s) - plan.start;
  if (plan.reviews[at]) return;
  const acquisition = op.bids?.at(-1);
  // 新老板和提前升级只涉及尚未执行的条款，已封存的考核维持原文。
  if (acquisition?.reviewFrom === worldSeason(s) && at > 0) {
    plan.goals[at] = acquisition.goal;
    plan.adjustment = `新老板提出本季${acquisition.goal}，T1 可重新协商剩余条款`;
  }
  if (!isSecondTier(league) && plan.goals.slice(at).includes("升级")) {
    plan.goals = plan.goals.map((goal, i) =>
      i >= at && goal === "升级" ? "保级" : goal,
    );
    plan.adjustment = "已升入顶级联赛，未到期的升级目标改为保级，T1 可重新协商";
  }
  return plan;
}

// 共用当前级别与已签条款。非排名类计划保留赛季原有的名次目标。
function planRankTarget(league: string, count: number, goal: PlanGoal) {
  const rank = planRank(league, count, goal);
  if (rank)
    return {
      target_max_rank: rank,
      goal_label: `${league}${goal}（前${rank}）`,
    };
}
function currentClubBoard(s, id: string, league: string) {
  const board = boardForLeague(
    CLUB_BY_ID[id],
    league,
    s.career.director.england,
  );
  const op = footballWorld(s).clubs[id]?.operations;
  const plan = op && currentPlan(s, op);
  if (!plan) return board;
  const goal = plan.goals[worldSeason(s) - plan.start];
  const count =
    footballWorld(s).domestic?.groups[league]?.members.length ??
    s.leagueTeams.length;
  return { ...board, ...planRankTarget(league, count, goal) };
}
function mergeClubPlan(s) {
  const plan = adjustClubPlan(s, clubOperations(s), s.league);
  if (!plan) return;
  const at = worldSeason(s) - plan.start;
  const goal = plan.goals[at];
  Object.assign(s.board, planRankTarget(s.league, s.leagueTeams.length, goal));
  s.board.plan = `多年计划第${at + 1}年 · ${goal}`;
  for (const news of s.news) {
    if (news.season !== s.season || news.kind !== "board") continue;
    if (news.title.startsWith("S" + s.season + " 赛季定调"))
      news.title = seasonDirectiveTitle(s);
    if (news.tag === "升降级") {
      news.text = `本季参加${s.league}，共 ${s.schedule.length} 轮。董事会目标为${s.board.goal_label}。`;
    }
  }
}
function canPlan(s) {
  if (s.scenario || s.round !== 1 || operationsBlock(s)) return false;
  const plan = currentPlan(s, clubOperations(s));
  return !plan || (plan.adjustment && plan.start < worldSeason(s));
}
function submitClubPlan(s, proposals: PlanGoal[]) {
  if (!canPlan(s)) return { ok: false, message: "季初才能谈判" };
  const op = clubOperations(s);
  const prior = currentPlan(s, op);
  const years = prior && prior.start + prior.goals.length - worldSeason(s);
  if (
    (prior ? years !== proposals.length : ![3, 5].includes(proposals.length)) ||
    proposals.some((g) => !planChoices(s).includes(g))
  ) {
    return { ok: false, message: "请选择本级联赛适用的逐年目标" };
  }
  const goals = [...proposals];
  const bid = op.bids?.at(-1);
  const takeover = bid?.reviewFrom === worldSeason(s);
  // 连年回避竞技指标会被否决。缺少足够进取的远期目标时，董事会先给出还价。
  const soft = goals.every((g) => g === "财政合规" || g === "保级");
  let status: ClubPlan["status"] = "接受";
  if (soft && goals.length > 1) status = "拒绝";
  else if (takeover && goals[0] !== bid.goal) {
    goals[0] = bid.goal;
    status = "还价";
  } else if (
    goals.length > 1 &&
    !goals.includes("争冠") &&
    !goals.includes("升级")
  ) {
    status = "还价";
  }
  op.draft = {
    start: worldSeason(s),
    goals,
    status,
    reviews: [],
    bonus: status === "还价" ? 3 : 5,
  };
  return {
    ok: status !== "拒绝",
    message:
      `董事会${status}` +
      (status === "拒绝" ? "，请增加竞技或青训目标" : "，请核对后签订"),
    page: "ops:plan",
  };
}
function signClubPlan(s) {
  const op = clubOperations(s);
  const draft = op.draft;
  if (
    !canPlan(s) ||
    draft?.start !== worldSeason(s) ||
    draft.status === "拒绝"
  ) {
    return { ok: false, message: "暂无可签约的董事会方案" };
  }
  const prior = currentPlan(s, op);
  if (prior) prior.goals.length = worldSeason(s) - prior.start;
  draft.status = "签订";
  (op.plans ??= []).push(draft);
  delete op.draft;
  mergeClubPlan(s);
  recordClubNews(s, "经营",
    "board",
    "长期计划",
    s.board.plan,
    `本季排名目标${s.board.goal_label}。履约后下季追加 €${draft.bonus}M。`,
    "good",
  );
  return { ok: true, message: "计划生效 · " + s.board.plan };
}
// 换队后事实日志随新任期更新，只保留原队本季提拔过的人员身份。
function rememberPlanYouth(s, id: string, promoted?: string) {
  const op = footballWorld(s).clubs[id]?.operations;
  const plan = op && currentPlan(s, op);
  const year = worldSeason(s);
  if (!plan) return;
  const at = year - plan.start;
  if (plan.reviews[at] || plan.goals[at] !== "青训两人") return;
  const people = new Set<string>(
    plan.youth?.year === year ? plan.youth.people : [],
  );
  if (promoted) {
    people.add(promoted);
  } else {
    for (const fact of s.world.facts) {
      if (fact.season === s.season && fact.event === "academy-promotion")
        people.add(fact.person);
    }
  }
  plan.youth = { year, people: [...people] };
}

// 在职与后台球队按同一套规则封存里程碑。后台没有玩家审计，不能借用新东家的成绩。
function reviewOperations(
  s,
  id = s.clubId,
  standing?: { league: string; rank: number },
) {
  const op: ClubOperations = footballWorld(s).clubs[id]?.operations;
  if (!op || s.scenario) return;
  const plan = currentPlan(s, op);
  if (!plan) return;
  const at = worldSeason(s) - plan.start;
  if (plan.reviews[at]) return;
  const goal = plan.goals[at];
  const audit = standing ? null : s.audit;
  const rank = standing ? standing.rank : audit.finalRank;
  let met = standing
    ? rank <= currentClubBoard(s, id, standing.league).target_max_rank
    : audit.met;
  let evidence = `第 ${rank} 名`;
  if (goal === "青训两人") {
    if (!standing) rememberPlanYouth(s, id);
    const count =
      plan.youth?.year === worldSeason(s) ? plan.youth.people.length : 0;
    met = count >= 2;
    evidence = `提拔 ${count}/2 人`;
    delete plan.youth;
  } else if (goal === "财政合规") {
    met = standing
      ? worldClub(s, id).ffpMargin >= 0 && op.wageOverYear !== worldSeason(s)
      : !audit.ffpPenalty && !audit.ffpLimited && !audit.wageOver;
    evidence = met ? "无超帽及 FFP 处罚" : "超帽或 FFP 违规";
  } else if (goal === "升级") {
    const next = standing
      ? domesticLeague(s, id, true)
      : audit.promotion?.nextLeague;
    met = !!next && !isSecondTier(next);
    evidence += met ? "，已升级" : "，未升级";
  }
  const outcome = met ? `下季追加 €${plan.bonus}M` : "不追加预算";
  const note = `${goal} · ${evidence} · ${met ? "达标" : "未达标"}，${outcome}`;
  plan.reviews[at] = note;
  delete plan.adjustment;
  if (standing) {
    if (met) op.planBonus = { year: worldSeason(s), amount: plan.bonus };
    return;
  }
  if (met) {
    const prior = audit.budgetNext;
    audit.budgetNext = round1(prior + plan.bonus);
    audit.boardComment = audit.boardComment.replace(
      `€${prior}M`,
      `€${audit.budgetNext}M`,
    );
  }
  audit.notes.push("多年计划 · " + note);
}

// 工资结算已把现金截到零，必须依据结算前的实际缺口，不能依据期末余额推断。
function finishOperations(s, shortfall: number, id = s.clubId) {
  if (!CLUB_BY_ID[id]) return;
  const club = worldClub(s, id);
  if (!club.operations && shortfall <= 0) return;
  const op = clubOperations(s, id);
  const year = worldSeason(s);
  if (op.payrollYear === year) return;
  op.deficit =
    shortfall > 0 ? (op.payrollYear === year - 1 ? op.deficit + 1 : 1) : 0;
  op.payrollYear = year;
  if (op.deficit < 2 || (op.bids?.length && !op.bids.at(-1).decision)) return;
  const active = operationsActive(s, id);
  const random = worldRandom(s, "acquisition-" + id);
  const options = Object.keys(OWNER_ARCHETYPES).filter(
    (type) => type !== (op.owner ?? ownerArchetypeId(active ? s : id)),
  );
  const owner = options[Math.floor(random() * options.length)];
  const names = ["海港联合投资", "新桥体育集团", "蓝山控股", "恒星资本"];
  const buyer = names[Math.floor(random() * names.length)];
  const cash = 20 + 5 * Math.floor(random() * 9);
  const goal: PlanGoal =
    owner === "member_club"
      ? "青训两人"
      : owner === "smart_us"
        ? "财政合规"
        : "前十";
  const votes = Math.floor(random() * 3);
  (op.bids ??= []).push({ year, buyer, cash, goal, owner, votes });
  if (active) {
    recordClubNews(s, "经营",
      "board",
      "收购提案",
      buyer + "申请收购",
      `拟注资 €${cash}M，请到经营页表态。`,
      "warn",
    );
  } else {
    settleTakeover(s, votes > 0, id);
  }
}
// 表态必须属于展示该提案时的任期。同一俱乐部离任后再受聘，也不能重用上份授权。
function decideTakeover(
  s,
  support: boolean,
  term = footballWorld(s).terms.at(-1),
  offer = footballWorld(s).clubs[s.clubId]?.operations?.bids?.at(-1),
) {
  if (!holdsDirectorPost(s, term)) {
    return { ok: false, message: "原任期已结束，不能参与表决" };
  }
  if (offer !== footballWorld(s).clubs[s.clubId]?.operations?.bids?.at(-1)) {
    return { ok: false, message: "提案已变更，请重新查看" };
  }
  return settleTakeover(s, support, s.clubId);
}

function settleTakeover(s, support: boolean, id: string) {
  const op = clubOperations(s, id);
  const bid = op.bids?.at(-1);
  if (!bid || bid.decision) return { ok: false, message: "暂无待表决收购" };
  const approved = bid.votes + (support ? 3 : 0) >= 3;
  bid.decision =
    (support ? "总监支持" : "总监反对") +
    (approved ? " · 董事会批准交割" : " · 董事会否决");
  if (approved) {
    // 若总监在次年才表态，交割当季已经发布的指标也不能追溯更改。
    bid.reviewFrom = worldSeason(s) + 1;
    op.owner = bid.owner;
    op.deficit = 0;
    const club = worldClub(s, id);
    club.owner = bid.owner;
    if (operationsActive(s, id)) {
      s.ownerArchetype = bid.owner;
      s.board.owner_style = ownerArchetype(s).name;
      s.cash = round1(s.cash + bid.cash);
      recordLedger(s, "收购注资·" + bid.buyer, bid.cash);
    } else {
      club.cash = round1(club.cash + bid.cash);
      const prior = s.career.director.clubs[id];
      if (prior) {
        (prior.currentLedger ??= []).push({
          season: worldSeason(s) + 1,
          round: 1,
          label: "收购注资·" + bid.buyer,
          amount: bid.cash,
        });
      }
    }
  }
  if (operationsActive(s, id)) {
    recordClubNews(s, "经营",
      "board",
      "收购决定",
      bid.buyer,
      bid.decision,
      approved ? "good" : "neutral",
    );
  }
  return { ok: true, message: bid.decision };
}

// 双端复用页面与动作。谈判中的逐年选择编码在页名内，预览不修改正式条款。
function operationsDesk(s, page: string, add: DeskAdd) {
  if (footballWorld(s).unemployed) {
    add("待业期间，工程和已签合同由原俱乐部继续执行。");
    return;
  }
  const op = clubOperations(s);
  const [, section, arg] = page.split(":");
  const year = worldSeason(s);
  const bid = op.bids?.at(-1);
  if (section === "build") {
    add(`可用预算 €${usableCash(s)}M · 开工仅扣现金`);
    for (const key of Object.keys(facilityRules) as FacilityId[]) {
      const level = facilityLevel(s, key);
      const rule = facilityRules[key];
      const due = op.building?.[key];
      const completed = op.completions?.[key]?.at(-1);
      add(
        `${rule.title} Lv.${level} · ${facilityEffect(key, level)}${completed ? " · 投用 " + operationDate(completed) : ""}`,
      );
      if (level === rule.costs.length) {
        add("已满级");
        continue;
      }
      const effect = facilityEffect(key, level + 1);
      if (due) {
        add(`施工中 · ${operationDate(due)} 投用 · ${effect}`);
        continue;
      }
      const cost = rule.costs[level];
      add(
        `€${cost}M · ${rule.turns} 回合 · ${operationDate(worldTurn(s) + rule.turns)} 投用后${effect}`,
      );
      const reason = operationsBlock(s, cost);
      if (reason) add(reason);
      else add("确认开工 · " + rule.title, () => startFacility(s, key));
    }
  } else if (section === "ticket") {
    const policy = prepareTicketSeason(s, s.clubId);
    add(`季票 · 配额 ${Math.round(policy.seasonQuotaPct * 100)}% · €${policy.seasonPricePerGame}/场`);
    add(`预收 €${policy.seasonTotalCash}M · 递延 €${op.deferredSeasonTicket}M · 剩余 ${op.seasonHomeRemaining} 个主场`);
    add(`联赛 €${policy.regularPrice} · 焦点 €${policy.marqueePrice} · 杯赛 €${policy.cupPrice}`);
    const game = nextHomeFixture(s);
    if (game && !operationsBlock(s)) {
      add(
        `第 ${game.rd} 轮主场 · 对阵${englishClub(game.awayId)?.display_name ?? "联赛对手"}`,
      );
      ticketOptions.forEach((option, index) => {
        const { price, capacity, attendance, revenue } = ticketForecast(
          s,
          s.clubId,
          game.awayId,
          index,
        );
        add(
          `€${price} · 上座 ${attendance}/${capacity}（${Math.round((attendance / capacity) * 100)}%）· 预计 €${revenue}M`,
        );
        if (!s.audit && !s.gameOver && policy.lastFloatTurn !== worldTurn(s)) {
          const draft = ticketPreset(index, policy);
          add("试探" + option.label + "票价 · 0 AP", () => floatTicketPrices(s, draft));
        }
        if (currentTicketPreset(op) === index) add("当前 · " + option.label);
        else add("改为" + option.label + "票价", () => selectTicket(s, index));
      });
    } else add("本季没有待赛联赛主场。");
    const books = worldClub(s, s.clubId).gates;
    const season = Number(arg) || year;
    add("S" + season + " · 主场实收");
    const book = books?.[season];
    if (book) {
      for (const { rd, awayId, price, attendance, revenue } of ticketEntries(
        s,
        book,
      )) {
        add(
          `${book.league}第${rd}轮 对${englishClub(awayId).display_name} · ${attendance}人 · 散票 €${price} · 实收 €${revenue}M`,
        );
      }
    } else add("暂无票据");
    for (const bill of op.ticketLedger ?? []) {
      if (bill.season !== season) continue;
      const venue = bill.venue === "neutral" ? "中立场" : bill.venue === "away" ? "客场" : "主场";
      add(`${bill.compName}第${bill.round}轮 · ${venue}对${historyName(bill.opponentId)} · 季票 €${bill.seasonRecognized}M · 归属 ${bill.ownerShare * 100}% · 到账 €${bill.cashReceived}M · 确认 €${bill.recognizedIncome}M`);
    }
    if (season > 1) add("上一季票据", null, "ops:ticket:" + (season - 1));
    if (season < year) add("下一季票据", null, "ops:ticket:" + (season + 1));
  } else if (section === "market") {
    add("当地球星需能力 ≥75、声望 ≥5000、本季为本队登场且结算时在队。");
    regionalMarkets.forEach((market, index) => {
      const campaign = op.campaigns?.[index];
      add(
        `${market.name} · 影响力 ${campaign?.influence ?? 0}/100 · 当季投入 €${campaign?.fee ?? 0}M`,
      );
      if (campaign?.revenue != null) {
        add(`已入账 €${campaign.revenue}M · ${campaign.detail}`);
        return;
      }
      const preview = marketForecast(s, index);
      add(`T12 预计 €${preview.revenue}M · ${preview.detail}`);
      if (campaign?.fee) add("推广中");
      else {
        const reason = operationsBlock(s, market.cost);
        if (reason) add(reason);
        else
          add(`确认推广${market.name} · €${market.cost}M`, () =>
            investMarket(s, index),
          );
      }
    });
  } else if (section === "bid") {
    const term = footballWorld(s).terms.at(-1);
    add(
      `连续工资缺口 ${op.deficit ?? 0}/2 季 · 老板 ${ownerArchetype(s).name}`,
    );
    for (const offer of op.bids ?? []) {
      add(
        `S${offer.year} · ${offer.buyer} · ${OWNER_ARCHETYPES[offer.owner].name} · 注资 €${offer.cash}M · 未来目标 ${offer.goal}`,
      );
      if (offer.decision) add(offer.decision);
      else {
        add("注资只增加现金，既有应付款和处罚继续执行。");
        add("支持收购", () => decideTakeover(s, true, term, offer));
        add("反对收购", () => decideTakeover(s, false, term, offer));
      }
    }
    if (!bid) add("暂无收购提案");
  } else if (section === "plan" || section === "propose") {
    if (s.scenario) {
      add("短剧本按通关条件独立结算。");
      return;
    }
    const prior = currentPlan(s, op);
    if (section === "propose" && canPlan(s)) {
      const choices = planChoices(s);
      const selected = arg.split("").map(Number);
      add("逐年选择里程碑 · 提议每年达标后下季预算 +€5M");
      selected.forEach((code, i) => {
        const next = [...selected];
        next[i] = (code + 1) % choices.length;
        add(
          `S${year + i} · ${choices[code]} · 点击更换`,
          null,
          "ops:propose:" + next.join(""),
        );
      });
      add("提交董事会", () =>
        submitClubPlan(
          s,
          selected.map((n) => choices[n]),
        ),
      );
      return;
    }
    for (const plan of op.plans ?? []) {
      add(`S${plan.start} 签约 · 达标下季 +€${plan.bonus}M`);
      if (plan.adjustment) add(plan.adjustment);
      plan.goals.forEach((goal, i) =>
        add(`S${plan.start + i} · ${plan.reviews[i] ?? goal}`),
      );
    }
    if (!prior) add("未签多年计划，按单季考核。");
    if (!canPlan(s)) return;
    if (op.draft?.start === year) {
      const draft = op.draft;
      add("董事会" + draft.status + " · " + draft.goals.join(" → "));
      if (draft.status !== "拒绝") {
        add(
          `达标下季预算 +€${draft.bonus}M，未达标不追加。排名只按董事会指标评一次。`,
        );
        add("双方确认签订", () => signClubPlan(s));
      }
    }
    if (prior) {
      const rest = prior.goals.slice(year - prior.start);
      add(
        "重谈剩余计划",
        null,
        "ops:propose:" + rest.map((g) => planChoices(s).indexOf(g)).join(""),
      );
    } else {
      add("提出三年计划", null, "ops:propose:012");
      add("提出五年计划", null, "ops:propose:01234");
    }
  } else {
    add(`${s.clubName} · 可用预算 €${usableCash(s)}M · FFP €${s.ffpMargin}M`);
    add("设施工程", null, "ops:build");
    add("主场定价与票房", null, "ops:ticket");
    add("海外市场", null, "ops:market");
    if (!s.scenario) add("董事会多年计划", null, "ops:plan");
    add(
      bid && !bid.decision ? "收购提案 · 待表决" : "收购历史",
      null,
      "ops:bid",
    );
  }
}
