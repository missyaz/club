/* ============================================================
 * 足球总监模拟器 v3.5 · 三线权谋深化（intrigue-v35.ts）
 * 1) 多边对手轮换：超级经纪人寡头（掌门人/打包交易/同门施压）+ S2+ 董事会空降体育顾问
 * 2) 转会军令状豪赌：即战力单季赌约 / 跨季增值赌约（高价售出提前赢、点石成金光环、跨季持久水货核弹黑料）
 * 3) 媒体情报战与烟雾弹：放风抬价坑死敌、媒体逼宫压价、御用线人记者每回合密报与黑料破译
 * ============================================================ */

const TRANSFER_BET_SEASON_CAP = 2;
const INFORMANT_SEASON_FEE = 2;
const AGENT_ULTIMATUM_PAY_FEE = 3;

const SUPER_AGENT_META = [
  {
    index: 0,
    agency: "北岸体育",
    boss: "若热·门多萨",
    tagCls: "royal",
    style: "欧陆巨星与名帅打包通道，重人情回报",
  },
  {
    index: 1,
    agency: "绿茵联合",
    boss: "米诺·瓦伦蒂",
    tagCls: "rose",
    style: "擅借合同年煽动同门核心联手逼宫",
  },
  {
    index: 2,
    agency: "环球经纪",
    boss: "皮尼·科斯塔",
    tagCls: "amber",
    style: "专攻豪门暗门截胡与高额搭售佣金",
  },
];

interface BoardEnvoyState {
  id: string;
  name: string;
  roleTitle: string;
  clout: number; // 0-100，越高越能架空总监并在听证会偏转主席席
  active: boolean;
  createdRound: number;
  lastTickTurn: number;
  biasedSeat?: HearingSeatId;
  resolved?: "ousted_ally" | "ousted_dirt" | "ousted_audit" | "expired";
  headline: string;
}

interface AgentUltimatum {
  id: string;
  agencyIndex: number;
  agencyName: string;
  boss: string;
  playerNames: string[];
  createdTurn: number;
  active: boolean;
  summary: string;
}

interface TransferBet {
  id: string;
  playerId: string;
  personKey: string;
  playerName: string;
  position: string;
  mode: "impact" | "growth";
  createdSeason: number;
  createdRound: number;
  deadlineSeason: number;
  costBasis: number;
  targetGames?: number;
  targetContrib?: number;
  targetValue?: number;
  targetAbility?: number;
  earlySaleTarget?: number;
  goalLabel: string;
  status: "active" | "won" | "lost" | "void";
  settledSeason?: number;
  outcome?: string;
}

interface PersistentFlopDirt {
  id: string;
  playerName: string;
  summary: string;
  createdSeason: number;
  untilSeason: number;
}

interface InformantReport {
  id: string;
  season: number;
  round: number;
  kind: "dirt_reveal" | "envoy_warn" | "market_gem" | "rival_warn";
  title: string;
  text: string;
}

interface TappedDiscountEntry {
  rate: number;
  windowKey: string;
  bonusRep: number;
  source: "tap_up" | "agent_bundle";
  preHostile?: boolean;
}

interface V35State {
  seq: number;
  envoy: BoardEnvoyState | null;
  envoyTriggeredSeason: number;
  agentUltimatum: AgentUltimatum | null;
  agentUltimatumSeason: number;
  agentBundlesUsed: Record<string, number[]>;
  agentSnubs: number[];
  bets: TransferBet[];
  goldenEyeUntilSeason: number;
  persistentFlops: PersistentFlopDirt[];
  informantSeason: number;
  informantName: string;
  informantLastTurn: number;
  informantReports: InformantReport[];
  tappedDiscounts: Record<string, TappedDiscountEntry>;
  fakeBidWindowKey: string;
  fakeBidCount: number;
  tapUpWindowKey: string;
  tapUpCount: number;
}

function freshV35State(): V35State {
  return {
    seq: 0,
    envoy: null,
    envoyTriggeredSeason: 0,
    agentUltimatum: null,
    agentUltimatumSeason: 0,
    agentBundlesUsed: {},
    agentSnubs: [0, 0, 0],
    bets: [],
    goldenEyeUntilSeason: 0,
    persistentFlops: [],
    informantSeason: 0,
    informantName: "法布里齐奥·莫雷蒂",
    informantLastTurn: 0,
    informantReports: [],
    tappedDiscounts: {},
    fakeBidWindowKey: "",
    fakeBidCount: 0,
    tapUpWindowKey: "",
    tapUpCount: 0,
  };
}

function ensureV35(s): V35State {
  ensureDirector(s);
  let v: V35State = s.director.v35;
  if (!v || typeof v !== "object") {
    v = s.director.v35 = freshV35State();
  }
  if (!Array.isArray(v.agentSnubs) || v.agentSnubs.length < agencies.length) {
    v.agentSnubs = agencies.map((_, i) => Number(v.agentSnubs?.[i]) || 0);
  }
  if (!v.agentBundlesUsed || typeof v.agentBundlesUsed !== "object")
    v.agentBundlesUsed = {};
  if (!Array.isArray(v.bets)) v.bets = [];
  if (!Array.isArray(v.persistentFlops)) v.persistentFlops = [];
  if (!Array.isArray(v.informantReports)) v.informantReports = [];
  if (!v.tappedDiscounts || typeof v.tappedDiscounts !== "object")
    v.tappedDiscounts = {};
  if (!v.informantName) v.informantName = "法布里齐奥·莫雷蒂";
  return v;
}

function hasGoldenEye(s): boolean {
  const v = s?.director?.v35;
  return !!(v && (v.goldenEyeUntilSeason || 0) >= (s.season || 1));
}

function hasActiveInformant(s): boolean {
  const v = s?.director?.v35;
  return !!(v && v.informantSeason === s.season);
}

function tappedDiscountEntry(s, t): TappedDiscountEntry | null {
  if (!s || !t) return null;
  const v = s.director?.v35;
  const entry = v?.tappedDiscounts?.[t.player_id];
  if (!entry || entry.windowKey !== currentWindowKey(s)) return null;
  return entry;
}

function tappedDiscountFor(s, t): number {
  const entry = tappedDiscountEntry(s, t);
  if (!entry) return 0;
  return clamp(Number(entry.rate) || 0, 0, 0.3);
}

function tappedWillingnessBonus(s, t): number {
  const entry = tappedDiscountEntry(s, t);
  if (!entry) return 0;
  return Math.max(0, Number(entry.bonusRep) || 0);
}

/* ============================================================
 * 一、多边对手轮换（主帅 → 超级经纪人寡头 → 董事会空降顾问）
 * ============================================================ */

function agencySquadInfluence(s) {
  const v = ensureV35(s);
  const favors = s.career?.director?.agents || [0, 0, 0];
  return SUPER_AGENT_META.map((meta) => {
    const mine = (s.squad || []).filter((p) => agencyOf(p) === meta.index);
    const stars = mine
      .slice()
      .sort((a, b) => (b.ability || 0) - (a.ability || 0))
      .slice(0, 3)
      .map((p) => p.name);
    const contractYears = mine
      .filter((p) => (p.contract_years || 0) <= 1)
      .map((p) => p.name);
    const favor = Number(favors[meta.index]) || 0;
    const snubs = Number(v.agentSnubs[meta.index]) || 0;
    const highRisk =
      mine.length >= 2 && (favor === 0 || snubs > 0 || contractYears.length > 0);
    return {
      ...meta,
      favor,
      snubs,
      squadCount: mine.length,
      starNames: stars,
      contractYearNames: contractYears,
      highRisk,
    };
  });
}

function activeAdversary(s): {
  kind: "board_envoy" | "super_agent" | "coach";
  stageLabel: string;
  title: string;
  subtitle: string;
  badgeCls: string;
} {
  const v = ensureV35(s);
  if (v.envoy?.active) {
    return {
      kind: "board_envoy",
      stageLabel: "第三幕 · 资本空降夺权",
      title: `${v.envoy.name}（${v.envoy.roleTitle}）`,
      subtitle: `影响力 ${v.envoy.clout}/100 · 试图架空总监并在听证会偏转主席席，建议「联帅抗顾问」或「黑料/数据掀翻」。`,
      badgeCls: "rose",
    };
  }
  const inf = agencySquadInfluence(s);
  const topAgent = inf
    .slice()
    .sort((a, b) => b.squadCount - a.squadCount || b.snubs - a.snubs)[0];
  const coachStable =
    !s.coach || ((s.coach.relation || 0) >= 60 && (s.coach.power || 0) < 58);
  if (
    v.agentUltimatum?.active ||
    (s.season >= 2 && coachStable && topAgent && topAgent.squadCount >= 2)
  ) {
    const ag = v.agentUltimatum?.active
      ? inf[v.agentUltimatum.agencyIndex] || topAgent
      : topAgent;
    return {
      kind: "super_agent",
      stageLabel: "第二幕 · 超级经纪人寡头",
      title: `${ag.boss}（${ag.agency}）`,
      subtitle: v.agentUltimatum?.active
        ? `已借旗下 ${v.agentUltimatum.playerNames.join("、")} 发起联手施压，亟需拍板破局！`
        : `掌控你一线队 ${ag.squadCount} 名球员（${ag.starNames.join("、")}），可通过王牌打包交易合作或攒黑料防逼宫。`,
      badgeCls: v.agentUltimatum?.active ? "rose" : "amber",
    };
  }
  const pMeta = s.coach ? coachPersonaOf(s.coach) : null;
  return {
    kind: "coach",
    stageLabel: "第一幕 · 将帅权力暗战",
    title: s.coach ? `${s.coach.name}（${pMeta?.name || "主帅"}）` : "帅位空缺期",
    subtitle: s.coach
      ? `话语权 ${Math.round(s.coach.power || 0)} · 关系 ${Math.round(s.coach.relation || 0)} · 防范对手搜集黑料并争取 5 席票仓。`
      : "当前暂无主帅对抗，抓紧物色适配体系的新帅人选。",
    badgeCls: (s.coach?.power || 0) >= 60 ? "rose" : "royal",
  };
}

function offerAgentPackage(s, agencyIndex: number) {
  const meta = SUPER_AGENT_META[agencyIndex];
  if (!meta) return { ok: false, message: "未知经纪公司。" };
  if (!isWindowOpen(s) || s.gameOver || footballWorld(s)?.unemployed) {
    return { ok: false, message: "仅转会窗开放期间可商议王牌打包交易。" };
  }
  const v = ensureV35(s);
  const wk = currentWindowKey(s);
  if ((v.agentBundlesUsed[wk] || []).includes(agencyIndex)) {
    return { ok: false, message: `本转会窗已与 ${meta.boss} 达成过打包协议。` };
  }
  const pool = allMarketTargets(s).filter((t) => {
    if (t.isFreeAgent) return false;
    if (agencyOf(t) !== agencyIndex) return false;
    const m = s.market?.[t.player_id];
    if (m && (m.signed || m.gone)) return false;
    return isTargetAvailable(s, t.player_id);
  });
  if (!pool.length) {
    return { ok: false, message: `${meta.agency} 本窗暂无可打包的王牌目标。` };
  }
  const star = pool
    .slice()
    .sort(
      (a, b) =>
        (b.true_ability || b.ability || 0) - (a.true_ability || a.ability || 0),
    )[0];
  const baseAsk = effectiveAskingFee(s, star);
  const discountAsk = Math.max(1, round1(baseAsk * 0.75));
  const deadwoodWage = Math.max(
    45,
    Math.min(140, Math.round((s.wageCap || 600) * 0.055)),
  );
  const deadwoodAbility = clamp(Math.round(squadBase(s) - 7), 65, 76);
  const deadwoodNames = [
    ["卡洛斯·门德斯", "迭戈·佩雷拉"],
    ["马可·贝卢奇", "卢卡·西蒙尼"],
    ["尤里·科瓦奇", "伊万·佩特罗夫"],
  ];
  const dwName =
    deadwoodNames[agencyIndex][(s.season + s.round) % 2] +
    (s.season > 1 ? `·S${s.season}` : "");
  return {
    ok: true,
    agencyIndex,
    agencyName: meta.agency,
    boss: meta.boss,
    starId: star.player_id,
    starName: star.name,
    starPos: star.position,
    starAge: star.age,
    baseAsk,
    discountAsk,
    deadwood: {
      name: dwName,
      position: star.position === "门将" ? "中场" : "后卫",
      age: 31,
      ability: deadwoodAbility,
      wage_k: deadwoodWage,
      contract_years: 2,
    },
  };
}

function acceptAgentPackage(s, agencyIndex: number) {
  const offer = offerAgentPackage(s, agencyIndex);
  if (!offer.ok) return offer;
  if (powerStage(s) >= 3) {
    return { ok: false, message: "主帅全面夺权期间禁止开展引援打包交易。" };
  }
  if (deadlineBlocked(s)) {
    return { ok: false, message: "截止日已暂停或结束，无法开展打包交易。" };
  }
  const banBlk =
    typeof dealRestriction === "function" ? dealRestriction(s, 0) : "";
  if (banBlk) return { ok: false, message: `无法接收打包交易：${banBlk}` };
  if (allActiveNegotiations(s).some((x) => x.key === "buy:" + offer.starId)) {
    return {
      ok: false,
      message: `已在与 ${offer.starName} 谈判中，请先结束当前谈判再商议打包。`,
    };
  }
  if ((s.squad?.length || 0) >= 29) {
    return { ok: false, message: "一线队名额已接近上限，无法同时吞下搭售球员与王牌目标。" };
  }
  const wageBlk =
    typeof ligaWageBlock === "function"
      ? ligaWageBlock(s, offer.deadwood.wage_k)
      : "";
  if (wageBlk) return { ok: false, message: `无法接收搭售球员：${wageBlk}` };

  const star = getTargetDef(s, offer.starId);
  if (!star) return { ok: false, message: "王牌目标当前不可谈判。" };

  const v = ensureV35(s);
  const wk = currentWindowKey(s);
  const prevDiscount = v.tappedDiscounts[offer.starId];
  const preHostile =
    (s.director?.relations?.[star.source_club_name] || 0) <= -20;

  // 先预挂 75 折与斡旋并尝试开启谈判，谈判开启失败则回滚，绝不残留搭售水货。
  v.tappedDiscounts[offer.starId] = {
    rate: 0.25,
    windowKey: wk,
    bonusRep: 500,
    source: "agent_bundle",
    preHostile,
  };
  const negRes = startNegotiation(s, star.player_id);
  if (!negRes?.ok) {
    if (prevDiscount) v.tappedDiscounts[offer.starId] = prevDiscount;
    else delete v.tappedDiscounts[offer.starId];
    return {
      ok: false,
      message: negRes?.message || `无法开启 ${offer.starName} 的打包谈判。`,
    };
  }

  (v.agentBundlesUsed[wk] ??= []).push(agencyIndex);
  v.seq = (v.seq || 0) + 1;

  // 谈判成功开启后再正式吞下高薪搭售老将并增加经纪好感
  const dwPid = `ag_dw_s${s.season}_${v.seq}`;
  const dwPlayer: any = {
    player_id: dwPid,
    source_uid: `agdw_${s.season}_${v.seq}`,
    source_club_name: offer.agencyName,
    name: offer.deadwood.name,
    position: offer.deadwood.position,
    age: offer.deadwood.age,
    ability: offer.deadwood.ability,
    potential: offer.deadwood.ability,
    market_value_m: 3.5,
    wage_k: offer.deadwood.wage_k,
    contract_years: offer.deadwood.contract_years,
    role_promise: "轮换主力",
    tactic_tags: s.coach ? [s.coach.tactic] : ["均衡控制"],
    traits: ["高薪包袱"],
    origin: "agent_bundle",
    signedSeason: s.season,
    signedWindow: currentWindowKey(s),
    cost: 0,
    sellOnPercent: 0,
    releaseClause: false,
    bonusClause: false,
    bonusAmount: 0,
    hiddenInjury: false,
    injuryRevealed: false,
    injuredRounds: 0,
  };
  s.squad.push(dwPlayer);
  markWindowTransferred(s, worldPersonKey(dwPlayer));

  freezeEstimate(s, star).revealed = true;
  if (!s.director.inspected.includes(star.player_id))
    s.director.inspected.push(star.player_id);
  s.career.director.agents ??= [0, 0, 0];
  s.career.director.agents[agencyIndex] =
    (Number(s.career.director.agents[agencyIndex]) || 0) + 1;

  const discountedAsk = effectiveAskingFee(s, star);
  const msg = `与 ${offer.boss} 达成打包协议：已签入搭售老将 ${dwPlayer.name}（周薪 €${dwPlayer.wage_k}K），${offer.starName} 享本窗 75 折（€${discountedAsk}M）并已开放直通谈判！`;
  addNews(s, "transfer", "经纪人打包", `${offer.agencyName} 暗门打包`, msg, "warn");
  syncDominion(s);
  return {
    ok: true,
    opened: "negotiation",
    deadwoodId: dwPid,
    starId: offer.starId,
    message: msg,
  };
}

function tickSuperAgentPressure(s) {
  const v = ensureV35(s);
  if (s.gameOver || footballWorld(s)?.unemployed || s.scenario) return null;

  // 若上轮收到的经纪人施压未处理，本轮自动结算冷处理代价（不阻断 advanceRound）
  if (v.agentUltimatum?.active && v.agentUltimatum.createdTurn < absTurn(s)) {
    const old = v.agentUltimatum;
    old.active = false;
    s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
    v.agentSnubs[old.agencyIndex] = (v.agentSnubs[old.agencyIndex] || 0) + 1;
    addNews(
      s,
      "board",
      "经纪人反噬",
      `${old.boss} 不满冷处理`,
      `你搁置了 ${old.agencyName} 的诉求，其旗下 ${old.playerNames.join("、")} 在更衣室散播不满（更衣室 −4）。`,
      "warn",
    );
  }

  if (
    v.agentUltimatum?.active ||
    v.agentUltimatumSeason === s.season ||
    ![4, 8, 10].includes(s.round)
  ) {
    return null;
  }

  const hasAgentDebt = listLeverage(s).some(
    (c) => c.kind === "debt" && c.target === "agent",
  );
  const candidates = agencySquadInfluence(s).filter(
    (a) =>
      a.squadCount >= 2 &&
      ((s.season >= 2 && a.favor === 0) || a.snubs > 0 || hasAgentDebt),
  );
  if (!candidates.length) return null;
  const pick = candidates.sort(
    (a, b) => b.snubs - a.snubs || b.squadCount - a.squadCount,
  )[0];
  const r = seasonRandom(s, `agent-ult-${s.round}-${pick.index}`)();
  if (pick.snubs === 0 && !hasAgentDebt && r >= 0.65) return null;

  v.seq = (v.seq || 0) + 1;
  v.agentUltimatumSeason = s.season;
  v.agentUltimatum = {
    id: `ault_s${s.season}_${v.seq}`,
    agencyIndex: pick.index,
    agencyName: pick.agency,
    boss: pick.boss,
    playerNames: pick.starNames,
    createdTurn: absTurn(s),
    active: true,
    summary: `${pick.boss}（${pick.agency}）挟旗下 ${pick.starNames.join("、")} 共 ${pick.squadCount} 名球员联手施压，要求立刻兑现安抚佣金或给说法！`,
  };
  addNews(
    s,
    "board",
    "超级经纪人逼宫",
    `${pick.boss} 发动同门施压`,
    v.agentUltimatum.summary,
    "warn",
  );
  return v.agentUltimatum;
}

function resolveAgentUltimatum(s, mode: "pay" | "dirt" | "defy") {
  const v = ensureV35(s);
  const ult = v.agentUltimatum;
  if (!ult || !ult.active)
    return { ok: false, message: "当前没有待处理的超级经纪人施压。" };

  if (mode === "pay") {
    if (usableCash(s) < AGENT_ULTIMATUM_PAY_FEE) {
      return {
        ok: false,
        message: `可用资金不足 €${AGENT_ULTIMATUM_PAY_FEE}M，无法支付安抚佣金。`,
      };
    }
    s.cash = round1(s.cash - AGENT_ULTIMATUM_PAY_FEE);
    recordLedger(s, `安抚经纪人·${ult.boss}`, -AGENT_ULTIMATUM_PAY_FEE);
    s.career.director.agents ??= [0, 0, 0];
    s.career.director.agents[ult.agencyIndex] =
      (Number(s.career.director.agents[ult.agencyIndex]) || 0) + 1;
    s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
    ult.active = false;
    const msg = `支付 €${AGENT_ULTIMATUM_PAY_FEE}M 安抚佣金平息风波：${ult.agencyName} 好感 +1，更衣室 +2。`;
    addNews(s, "board", "危机化解", `安抚 ${ult.boss}`, msg, "info");
    return { ok: true, message: msg };
  }

  if (mode === "dirt") {
    const cards = listLeverage(s);
    const card =
      cards.find((c) => c.code === "dirt_fake_bid") ||
      cards.find((c) => c.kind === "dirt");
    if (!card) {
      return { ok: false, message: "手牌中没有可用的【把柄】筹码进行反杀。" };
    }
    consumeLeverage(s, card.id);
    s.career.reputation = clamp((s.career.reputation || 60) + 2, 0, 100);
    s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
    ult.active = false;
    const msg = `你亮出【${card.title}】当场戳破 ${ult.boss} 的施压戏码！0 成本逼退经纪人，声望 +2，更衣室 +3。`;
    addNews(s, "board", "亮牌反杀", `击退 ${ult.boss}`, msg, "good");
    return { ok: true, message: msg };
  }

  // defy
  s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
  s.career.director.agents ??= [0, 0, 0];
  s.career.director.agents[ult.agencyIndex] = 0;
  v.agentSnubs[ult.agencyIndex] = (v.agentSnubs[ult.agencyIndex] || 0) + 1;
  ult.active = false;
  const msg = `你强硬拒绝了 ${ult.boss} 的要挟：守住俱乐部底线，但 ${ult.agencyName} 好感清零，更衣室 −5。`;
  addNews(s, "board", "强硬回绝", `硬刚 ${ult.boss}`, msg, "warn");
  checkFailures(s);
  return { ok: true, message: msg };
}

function spawnBoardEnvoy(s, force = false): BoardEnvoyState | null {
  const v = ensureV35(s);
  if (s.gameOver || footballWorld(s)?.unemployed) return null;
  if (v.envoy?.active) return v.envoy;
  if (!force) {
    if (s.scenario || s.season < 2 || s.round < 3 || s.round > 9) return null;
    if (v.envoyTriggeredSeason === s.season) return null;
    if (!s.coach || (s.coach.relation || 0) < 60 || (s.coach.power || 0) >= 65)
      return null;
    const r = seasonRandom(s, `board-envoy-${s.round}`)();
    if (r >= 0.55) return null;
  }

  const arch = ownerArchetypeId(s);
  const profiles: Record<string, { name: string; roleTitle: string }> = {
    oil_tycoon: { name: "哈立德·本·拉希德", roleTitle: "王室特别体育顾问" },
    smart_us: { name: "亚历山大·卡特", roleTitle: "资方风控审计特派员" },
    member_club: { name: "埃米利奥·莫雷诺", roleTitle: "理事会竞技监督专员" },
    impatient_family: { name: "洛伦佐·孔蒂", roleTitle: "家族少东家特派顾问" },
  };
  const prof = profiles[arch] || profiles.smart_us;
  v.seq = (v.seq || 0) + 1;
  v.envoyTriggeredSeason = s.season;
  v.envoy = {
    id: `envoy_s${s.season}_${v.seq}`,
    name: prof.name,
    roleTitle: prof.roleTitle,
    clout: 45,
    active: true,
    createdRound: s.round,
    lastTickTurn: absTurn(s),
    headline: `董事会空降${prof.roleTitle} ${prof.name} 进驻办公楼，企图分走你的转会主导权！`,
  };
  addNews(
    s,
    "board",
    "高层空降",
    `${prof.roleTitle}空降架空`,
    `${v.envoy.headline} 若听证会前未能将其压制或驱逐，主席席票仓将被其拉偏！`,
    "warn",
  );
  return v.envoy;
}

function clearEnvoySeatBias(s, env: BoardEnvoyState) {
  if (!env.biasedSeat) return;
  const rv = ensureRival(s);
  rv.seatBias[env.biasedSeat] = clamp(
    (rv.seatBias[env.biasedSeat] || 0) + 1,
    -2,
    2,
  );
  delete env.biasedSeat;
}

function tickBoardEnvoy(s) {
  const v = ensureV35(s);
  if (s.gameOver || footballWorld(s)?.unemployed) return null;
  if (v.envoy?.active) {
    if (v.envoy.lastTickTurn < absTurn(s)) {
      v.envoy.lastTickTurn = absTurn(s);
      v.envoy.clout = clamp(v.envoy.clout + 6, 0, 100);
      // 顾问在任期间每回合温和侵蚀董事会支持（−2 信任），直到被逼退或掀翻。
      s.trust = clamp((s.trust || 50) - 2, 0, 100);
      pushTurnRecap(
        s,
        `董事会空降顾问 ${v.envoy.name} 持续架空：老板信任 −2（影响力 ${v.envoy.clout}/100）`,
      );
      if (v.envoy.clout >= 60 && !v.envoy.biasedSeat) {
        const rv = ensureRival(s);
        const seat: HearingSeatId = s.ffpMargin < 10 ? "finance" : "owner";
        rv.seatBias[seat] = clamp((rv.seatBias[seat] || 0) - 1, -2, 2);
        v.envoy.biasedSeat = seat;
        addNews(
          s,
          "board",
          "顾问夺权",
          `${v.envoy.name} 在董事会私下告状`,
          `空降顾问影响力涨至 ${v.envoy.clout}，持续侵蚀信任（−2）并已拉偏「${SEAT_META[seat].name}」席位！建议尽快联帅抗衡或亮牌掀翻。`,
          "warn",
        );
      }
      checkFailures(s);
    }
    return v.envoy;
  }
  return spawnBoardEnvoy(s, false);
}

function apRallyCoachVsEnvoy(s) {
  const v = ensureV35(s);
  const env = v.envoy;
  if (!env || !env.active)
    return { ok: false, message: "当前没有在任的董事会空降顾问。" };
  if (!s.coach)
    return { ok: false, message: "当前帅位空缺，无法与主帅结盟抗衡顾问。" };
  if ((s.coach.relation || 0) < 60) {
    return {
      ok: false,
      message: `${s.coach.name} 与你关系仅 ${Math.round(s.coach.relation || 0)}（需 ≥ 60），不愿替你联手对抗空降顾问。`,
    };
  }
  const apRes = consumeAp(s, 1, 0);
  if (!apRes.ok) return apRes;

  const bonus =
    (s.coach.relation || 0) >= 75 || (s.coach.ability || 0) >= 80 ? 10 : 0;
  const drop = 25 + bonus;
  env.clout = clamp(env.clout - drop, 0, 100);
  s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
  const rv = ensureRival(s);
  rv.seatBias.elder = clamp((rv.seatBias.elder || 0) + 1, -2, 2);

  if (env.clout <= 0) {
    env.active = false;
    env.resolved = "ousted_ally";
    clearEnvoySeatBias(s, env);
    s.trust = clamp(s.trust + 6, 0, 100);
    s.career.reputation = clamp((s.career.reputation || 60) + 3, 0, 100);
    const msg = `你联合 ${s.coach.name} 在媒体与元老面前一致对外，彻底逼退空降顾问 ${env.name}！信任 +6，声望 +3，体育元老席转向支持。`;
    addNews(s, "board", "联帅胜出", `逼退空降顾问 ${env.name}`, msg, "good");
    return { ok: true, ousted: true, message: msg };
  }
  const msg = `${s.coach.name} 公开力挺你的建队路线，${env.name} 影响力重挫 −${drop}（剩余 ${env.clout}），体育元老席向你倾斜！`;
  addNews(s, "board", "将帅联手", `联帅反制 ${env.name}`, msg, "good");
  return { ok: true, ousted: false, message: msg };
}

function apExposeBoardEnvoy(s, mode: "dirt" | "audit") {
  const v = ensureV35(s);
  const env = v.envoy;
  if (!env || !env.active)
    return { ok: false, message: "当前没有在任的董事会空降顾问。" };

  if (mode === "dirt") {
    const card = listLeverage(s).find((c) => c.kind === "dirt");
    if (!card)
      return { ok: false, message: "当前手牌中没有【把柄】筹码可用来掀翻顾问。" };
    consumeLeverage(s, card.id);
    env.clout = 0;
    env.active = false;
    env.resolved = "ousted_dirt";
    clearEnvoySeatBias(s, env);
    s.trust = clamp(s.trust + 8, 0, 100);
    s.career.reputation = clamp((s.career.reputation || 60) + 3, 0, 100);
    const rv = ensureRival(s);
    rv.seatBias.owner = clamp((rv.seatBias.owner || 0) + 1, -2, 2);
    const msg = `你甩出【${card.title}】揭露 ${env.name} 的幕后利益输送，主席勃然大怒将其当场扫地出门！信任 +8，声望 +3。`;
    addNews(s, "board", "亮牌驱逐", `掀翻空降顾问 ${env.name}`, msg, "good");
    return { ok: true, ousted: true, message: msg };
  }

  // audit mode: 1 AP + Lv.2+ CFO or Chief Scout -> 立即驱逐顾问并清除其席位偏转
  const cfoLv = s.staff?.cfo?.level || 1;
  const scoutLv = s.staff?.chief_scout?.level || 1;
  if (cfoLv < 2 && scoutLv < 2) {
    return {
      ok: false,
      message: "需要 Lv.2 以上财务主管或首席球探出具权威数据报告才能弹劾空降顾问。",
    };
  }
  const apRes = consumeAp(s, 1, 0);
  if (!apRes.ok) return apRes;

  env.clout = 0;
  env.active = false;
  env.resolved = "ousted_audit";
  clearEnvoySeatBias(s, env);
  s.trust = clamp(s.trust + 5, 0, 100);
  s.career.reputation = clamp((s.career.reputation || 60) + 2, 0, 100);
  const msg = `高星制服组拿出的专业审计报告直接拆穿 ${env.name} 的外行方案，董事会当场宣布召回顾问！信任 +5，声望 +2。`;
  addNews(s, "board", "数据驱逐", `审计逼退 ${env.name}`, msg, "good");
  return { ok: true, ousted: true, message: msg };
}

/* ============================================================
 * 二、转会军令状豪赌（即战力单季 / 增值跨季 × 跨季持久核弹黑料）
 * ============================================================ */

function activeTransferBets(s): TransferBet[] {
  return ensureV35(s).bets.filter((b) => b.status === "active");
}

function canPlaceTransferBet(
  s,
  playerId: string,
): { ok: boolean; reason: string } {
  if (!s || s.gameOver || s.audit || footballWorld(s)?.unemployed) {
    return { ok: false, reason: "当前阶段不可立转会军令状。" };
  }
  if ((s.round || 1) > 8) {
    return { ok: false, reason: "仅在赛季前中期（T08 及之前）可为新援立下军令状。" };
  }
  const v = ensureV35(s);
  const seasonPlaced = v.bets.filter((b) => b.createdSeason === s.season).length;
  if (seasonPlaced >= TRANSFER_BET_SEASON_CAP) {
    return {
      ok: false,
      reason: `每季最多立 ${TRANSFER_BET_SEASON_CAP} 份转会军令状。`,
    };
  }
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, reason: "未在一线队中找到该球员。" };
  if (p.signedSeason !== s.season || p.origin !== "transfer") {
    return { ok: false, reason: "仅可为本赛季转会签入的新援押注立军令状。" };
  }
  const pk = worldPersonKey(p);
  if (
    v.bets.some(
      (b) => b.playerId === p.player_id || (pk && b.personKey === pk),
    )
  ) {
    return { ok: false, reason: `${p.name} 已立下军令状，不可重复押注。` };
  }
  return { ok: true, reason: "" };
}

function placeTransferBet(
  s,
  playerId: string,
  mode: "impact" | "growth",
) {
  const chk = canPlaceTransferBet(s, playerId);
  if (!chk.ok) return { ok: false, message: chk.reason };
  const p = findPlayer(s, playerId);
  const v = ensureV35(s);
  v.seq = (v.seq || 0) + 1;

  const costBasis = Math.max(2, round1(p.cost || p.market_value_m || 5));
  const isWinter = s.round >= 8;
  const isDef = p.position === "门将" || p.position === "后卫";
  const isMid = p.position === "中场";

  let bet: TransferBet;
  if (mode === "impact") {
    const targetGames = isWinter ? 4 : 8;
    const targetContrib = isMid ? (isWinter ? 3 : 5) : isWinter ? 4 : 8;
    bet = {
      id: `tbet_s${s.season}_${v.seq}`,
      playerId: p.player_id,
      personKey: worldPersonKey(p),
      playerName: p.name,
      position: p.position,
      mode: "impact",
      createdSeason: s.season,
      createdRound: s.round,
      deadlineSeason: s.season,
      costBasis,
      targetGames: isDef || isMid ? targetGames : undefined,
      targetContrib: isDef ? undefined : targetContrib,
      goalLabel: isDef
        ? `本季出场 ≥ ${targetGames} 场且球队达标/前 6`
        : isMid
          ? `本季进球+助攻 ≥ ${targetContrib}（或出场 ≥ ${targetGames} 场且球队达标/前 6）`
          : `本季进球 + 助攻 ≥ ${targetContrib}`,
      status: "active",
    };
  } else {
    const targetValue = round1(costBasis * 1.35);
    const targetAbility = Math.min(96, (p.ability || 75) + 4);
    const earlySaleTarget = round1(costBasis * 1.4);
    bet = {
      id: `tbet_s${s.season}_${v.seq}`,
      playerId: p.player_id,
      personKey: worldPersonKey(p),
      playerName: p.name,
      position: p.position,
      mode: "growth",
      createdSeason: s.season,
      createdRound: s.round,
      deadlineSeason: s.season + 1,
      costBasis,
      targetValue,
      targetAbility,
      earlySaleTarget,
      goalLabel: `2 季内身价 ≥ €${targetValue}M 或能力 ≥ ${targetAbility}（≥ €${earlySaleTarget}M 售出提前兑现）`,
      status: "active",
    };
  }

  v.bets.push(bet);
  s.trust = clamp(s.trust + 3, 0, 100);
  // 军令状背书立即解除主帅雪藏
  let unbenched = false;
  if (s.director?.rival?.sabotagedPid === p.player_id) {
    delete s.director.rival.sabotagedPid;
    unbenched = true;
  }
  const msg = `你为新援 ${p.name} 立下【${mode === "impact" ? "即战力铁血军令状" : "点石成金增值军令状"}】：${bet.goalLabel}！老板信任 +3${unbenched ? "，并强制解除主帅雪藏" : ""}。`;
  addNews(s, "board", "转会军令状", `押注 ${p.name} 立军令状`, msg, "info");
  return { ok: true, bet, message: msg };
}

function applyTransferBetWin(s, bet: TransferBet, reason: string) {
  const v = ensureV35(s);
  bet.status = "won";
  bet.settledSeason = s.season;
  bet.outcome = reason;
  v.goldenEyeUntilSeason = Math.max(v.goldenEyeUntilSeason || 0, s.season + 1);
  s.trust = clamp(s.trust + 8, 0, 100);
  s.career.reputation = clamp((s.career.reputation || 60) + 4, 0, 100);
  if (s.coach) s.coach.power = clamp(s.coach.power - 8, 0, 100);
  grantLeverage(s, "favor_owner_owe", {
    title: `点石成金·${bet.playerName}免死牌`,
    summary: `押注 ${bet.playerName} 军令状大胜（${reason}），赢得主席高度赞许与跨季「点石成金」光环！`,
    actorId: bet.playerId,
  });
  if (typeof pushFanComment === "function") {
    pushFanComment(
      s,
      "@球探眼光吹",
      `当初嘲讽总监签 ${bet.playerName} 的人呢？${reason}，年度最佳神操作！`,
      "boomerang",
      "点石成金",
    );
  }
  addNews(
    s,
    "board",
    "军令状兑现",
    `点石成金！${bet.playerName} 豪赌大胜`,
    `${reason}：获得跨季「点石成金」光环（听证会主席/财务席大幅倾向你）+ 免死牌 + 信任 +8 + 声望 +4！`,
    "good",
  );
}

function applyTransferBetLoss(s, bet: TransferBet, reason: string) {
  const v = ensureV35(s);
  bet.status = "lost";
  bet.settledSeason = s.season;
  bet.outcome = reason;
  s.trust = clamp(s.trust - 8, 0, 100);
  s.career.reputation = clamp((s.career.reputation || 60) - 3, 0, 100);
  const flop: PersistentFlopDirt = {
    id: `pflop_${bet.id}`,
    playerName: bet.playerName,
    summary: `你亲手立下军令状力保的 ${bet.playerName} 彻底翻车（${reason}），成为跨季挥之不去的「世纪水货」核弹把柄！`,
    createdSeason: s.season,
    untilSeason: s.season + 1,
  };
  if (!v.persistentFlops.some((f) => f.id === flop.id)) {
    v.persistentFlops.push(flop);
  }
  if (s.coach && typeof grantCoachDirt === "function") {
    grantCoachDirt(s, "c_flop", {
      title: `世纪水货·${bet.playerName}`,
      summary: flop.summary,
      clueLabel: "军令状水货核弹",
      seatTarget: "owner",
      strength: 3,
      revealed: true,
      unique: true,
    });
  }
  if (typeof pushFanComment === "function") {
    pushFanComment(
      s,
      "@看台毒舌",
      `立军令状吹上天的 ${bet.playerName} 直接翻车（${reason}），这笔水货账算谁的？`,
      "dunk",
      "军令状翻车",
    );
  }
  addNews(
    s,
    "board",
    "军令状翻车",
    `世纪水货！${bet.playerName} 豪赌失败`,
    `${reason}：信任 −8、声望 −3，并生成跨季不消的 3★「世纪水货」核弹黑料（本季与下季听证会均会被对手用来反咬）！`,
    "bad",
  );
  checkFailures(s);
}

function settleTransferBetOnSale(s, p, saleFee: number) {
  const v = ensureV35(s);
  const pk = worldPersonKey(p);
  const bet = v.bets.find(
    (b) =>
      b.status === "active" &&
      (b.playerId === p.player_id || (pk && b.personKey === pk)),
  );
  if (!bet) return null;

  if (bet.mode === "growth" && bet.earlySaleTarget && saleFee >= bet.earlySaleTarget) {
    applyTransferBetWin(
      s,
      bet,
      `以 €${round1(saleFee)}M 高价套现（成本 €${bet.costBasis}M），提前兑现增值军令状`,
    );
    return bet;
  }
  if (saleFee < bet.costBasis * 0.75) {
    applyTransferBetLoss(
      s,
      bet,
      `仅以 €${round1(saleFee)}M 亏本贱卖（成本 €${bet.costBasis}M）`,
    );
    return bet;
  }
  if (bet.mode === "impact") {
    const st = p.stats?.season === s.season ? p.stats : { games: 0, goals: 0, assists: 0 };
    const contrib = (st.goals || 0) + (st.assists || 0);
    if (
      (bet.targetContrib && contrib >= bet.targetContrib) ||
      (bet.targetGames && (st.games || 0) >= bet.targetGames)
    ) {
      applyTransferBetWin(s, bet, `离队前已完成竞技指标并回收 €${round1(saleFee)}M`);
      return bet;
    }
  }
  if (bet.mode === "growth" || saleFee >= bet.costBasis * 1.15) {
    bet.status = "void";
    bet.settledSeason = s.season;
    bet.outcome = `以 €${round1(saleFee)}M 平价/微利离队，原军令状自动结清。`;
    return bet;
  }
  applyTransferBetLoss(
    s,
    bet,
    `未达赌约即以 €${round1(saleFee)}M 离队（未达预期目标）`,
  );
  return bet;
}

function settleSeasonTransferBets(s) {
  const v = ensureV35(s);
  const settled: TransferBet[] = [];
  const finalRank = s.audit?.finalRank || s.rank || playerRank(s) || 10;
  const metGoal =
    s.audit?.met != null
      ? !!s.audit.met
      : finalRank <= (s.board?.target_max_rank || 6);

  for (const bet of v.bets) {
    if (bet.status !== "active") continue;
    const p = [...(s.squad || []), ...(s.loanedPlayers || [])].find(
      (x) =>
        x.player_id === bet.playerId ||
        (bet.personKey && worldPersonKey(x) === bet.personKey),
    );
    if (!p) {
      if (s.season >= bet.deadlineSeason) {
        applyTransferBetLoss(s, bet, "球员已离队且未完成赌约");
        settled.push(bet);
      }
      continue;
    }

    if (bet.mode === "impact") {
      const st =
        p.stats?.season === s.season
          ? p.stats
          : { games: 0, goals: 0, assists: 0 };
      const games = st.games || 0;
      const contrib = (st.goals || 0) + (st.assists || 0);
      const okGames = !!bet.targetGames && games >= bet.targetGames && (metGoal || finalRank <= 6);
      const okContrib = !!bet.targetContrib && contrib >= bet.targetContrib;
      const ok = okGames || okContrib;
      if (ok) {
        applyTransferBetWin(
          s,
          bet,
          okContrib
            ? `交出 ${st.goals || 0} 球 ${st.assists || 0} 助（合计 ${contrib}）`
            : `出场 ${games} 场助力球队位列第 ${finalRank} 名`,
        );
      } else {
        applyTransferBetLoss(
          s,
          bet,
          bet.targetContrib && !bet.targetGames
            ? `仅贡献 ${contrib} 球助（目标 ≥ ${bet.targetContrib}）`
            : `仅出场 ${games} 场 · ${contrib} 球助（联赛第 ${finalRank} 名未达标）`,
        );
      }
      settled.push(bet);
    } else {
      // growth bet: check early win first, else fail only at deadlineSeason
      const val = p.market_value_m || calcMarketValue(p);
      const ab = p.ability || 0;
      if (
        (bet.targetValue && val >= bet.targetValue) ||
        (bet.targetAbility && ab >= bet.targetAbility)
      ) {
        applyTransferBetWin(
          s,
          bet,
          `身价涨至 €${round1(val)}M · 能力 ${ab}（成本 €${bet.costBasis}M）`,
        );
        settled.push(bet);
      } else if (s.season >= bet.deadlineSeason) {
        applyTransferBetLoss(
          s,
          bet,
          `两季届满身价 €${round1(val)}M / 能力 ${ab}，未达增值目标`,
        );
        settled.push(bet);
      }
    }
  }
  return settled;
}

function injectPersistentFlops(s) {
  const v = ensureV35(s);
  v.persistentFlops = v.persistentFlops.filter(
    (f) => f.untilSeason >= s.season,
  );
  if (!s.coach || !v.persistentFlops.length || typeof grantCoachDirt !== "function")
    return;
  const rv = ensureRival(s);
  for (const flop of v.persistentFlops) {
    if (rv.dirt.some((d) => d.title === `世纪水货·${flop.playerName}`))
      continue;
    grantCoachDirt(s, "c_flop", {
      title: `世纪水货·${flop.playerName}`,
      summary: flop.summary,
      clueLabel: "跨季水货核弹",
      seatTarget: "owner",
      strength: 3,
      revealed: true,
      unique: true,
    });
  }
}

/* ============================================================
 * 三、媒体情报战与烟雾弹（放风抬价 / 媒体逼宫 / 线人记者）
 * ============================================================ */

function apFakeBidRival(s, targetId?: string) {
  if (!isWindowOpen(s) || s.gameOver || footballWorld(s)?.unemployed) {
    return { ok: false, message: "仅转会窗开放期间可发动放风抬价。" };
  }
  const v = ensureV35(s);
  const wk = currentWindowKey(s);
  if (v.fakeBidWindowKey !== wk) {
    v.fakeBidWindowKey = wk;
    v.fakeBidCount = 0;
  }
  if (v.fakeBidCount >= 2) {
    return { ok: false, message: "本转会窗已发动过 2 次放风抬价，媒体已起疑。" };
  }
  if ((s.ap || 0) < 1) {
    return { ok: false, message: "行动精力（AP）不足。" };
  }

  // 选择联赛内有钱的直接竞争对手
  const sameLeagueRivals = CLUBS_DB.clubs
    .filter((c) => c.club_id !== s.clubId && worldLeague(s, c.club_id) === s.league)
    .map((c) => ({ club: c, wc: worldClub(s, c.club_id) }))
    .filter((x) => (x.wc?.cash ?? x.club.finance.transfer_budget_m) >= 6)
    .sort((a, b) => (b.wc?.cash ?? 0) - (a.wc?.cash ?? 0));
  const fallbackRivals = sameLeagueRivals.length
    ? sameLeagueRivals
    : CLUBS_DB.clubs
        .filter((c) => c.club_id !== s.clubId && worldLeague(s, c.club_id))
        .map((c) => ({ club: c, wc: worldClub(s, c.club_id) }))
        .filter((x) => (x.wc?.cash ?? 0) >= 6)
        .sort((a, b) => (b.wc?.cash ?? 0) - (a.wc?.cash ?? 0));
  if (!fallbackRivals.length) {
    return { ok: false, message: "联赛竞争对手现金均已见底，暂无可诱导抬价的冤大头。" };
  }

  const apRes = consumeAp(s, 1, 0);
  if (!apRes.ok) return apRes;

  v.fakeBidCount += 1;
  const pickIdx = (v.fakeBidCount - 1) % Math.min(3, fallbackRivals.length);
  const { club: rivalClub, wc } = fallbackRivals[pickIdx];
  const target = targetId ? getTargetDef(s, targetId) : null;
  const baseFee = target ? effectiveAskingFee(s, target) : 30;
  const curCash = Number(wc.cash ?? rivalClub.finance.transfer_budget_m) || 0;
  const drain = round1(
    Math.min(
      curCash,
      clamp(Math.round(baseFee * 0.28 + 3), 6, 15),
    ),
  );
  wc.cash = round1(Math.max(0, curCash - drain));
  wc.ffpMargin = round1((wc.ffpMargin ?? rivalClub.finance.ffp_margin_m) - drain);
  if (s.director?.budgets && s.director.budgets[rivalClub.club_id] != null) {
    s.director.budgets[rivalClub.club_id] = wc.cash;
  }

  // 戳穿风险：第 2 次或低星公关风险更高，有线人减半
  const prLv = s.staff?.pr?.level || 1;
  let exposeRisk = (v.fakeBidCount >= 2 ? 0.35 : 0.15) + (prLv === 1 ? 0.15 : 0);
  if (hasActiveInformant(s)) exposeRisk *= 0.5;
  const rng = seasonRandom(
    s,
    `fake-bid-${wk}-${v.fakeBidCount}-${targetId || "auto"}`,
  )();
  const exposed = rng < exposeRisk;
  let extra = "";
  if (exposed) {
    s.career.reputation = clamp((s.career.reputation || 60) - 1, 0, 100);
    if (target?.source_club_name) {
      const curRel = s.director.relations[target.source_club_name] || 0;
      s.director.relations[target.source_club_name] = clamp(curRel - 10, -100, 100);
    }
    if (s.coach) addCoachHeat(s, 8);
    extra = "（⚠ 烟雾弹被部分媒体识破，声望 −1" + (target?.source_club_name ? `，${target.source_club_name} 关系 −10` : "") + "）";
  }

  const label = target ? `围绕 ${target.name} ` : "";
  const msg = `${label}放出假报价烟雾弹，诱导竞争对手 ${rivalClub.display_name} 恐慌加价，白白消耗其 €${drain}M 预算与 FFP！${extra}`;
  addNews(
    s,
    "transfer",
    "烟雾弹抬价",
    `坑惨 ${rivalClub.display_name} −€${drain}M`,
    msg,
    exposed ? "warn" : "good",
  );
  return {
    ok: true,
    rivalId: rivalClub.club_id,
    rivalName: rivalClub.display_name,
    drain,
    exposed,
    message: msg,
  };
}

function apMediaTapUp(s, targetId: string) {
  if (!isWindowOpen(s) || s.gameOver || footballWorld(s)?.unemployed) {
    return { ok: false, message: "仅转会窗开放期间可发动媒体逼宫压价。" };
  }
  const t = getTargetDef(s, targetId);
  if (!t || t.isFreeAgent) {
    return { ok: false, message: "该目标不适用于媒体逼宫压价。" };
  }
  if (!isTargetAvailable(s, targetId)) {
    return { ok: false, message: "该目标当前不可谈判或已被拉黑/锁单。" };
  }
  if (allActiveNegotiations(s).some((x) => x.key === "buy:" + targetId)) {
    return { ok: false, message: `已在与 ${t.name} 谈判中，不可中途变更媒体压价。` };
  }
  const v = ensureV35(s);
  const wk = currentWindowKey(s);
  if (v.tapUpWindowKey !== wk) {
    v.tapUpWindowKey = wk;
    v.tapUpCount = 0;
  }
  if (v.tapUpCount >= 2) {
    return { ok: false, message: "本转会窗已发动过 2 次媒体逼宫，联盟已盯上你的风声。" };
  }
  if (v.tappedDiscounts[targetId]?.windowKey === wk) {
    return { ok: false, message: `本窗已对 ${t.name} 发动过媒体造势/压价。` };
  }

  const apRes = consumeAp(s, 1, 0);
  if (!apRes.ok) return apRes;

  v.tapUpCount += 1;
  const informantOn = hasActiveInformant(s);
  const rate = informantOn ? 0.2 : 0.15;
  const beforeAsk = effectiveAskingFee(s, t);
  const preHostile =
    (s.director?.relations?.[t.source_club_name] || 0) <= -20;
  v.tappedDiscounts[targetId] = {
    rate,
    windowKey: wk,
    bonusRep: 400,
    source: "tap_up",
    preHostile,
  };
  const afterAsk = effectiveAskingFee(s, t);

  // 硬核外交代价：立刻与卖方俱乐部关系 -22
  let sellerNote = "";
  if (t.source_club_name) {
    const curRel = s.director.relations[t.source_club_name] || 0;
    const nextRel = clamp(curRel - 22, -100, 100);
    s.director.relations[t.source_club_name] = nextRel;
    sellerNote = `与 ${t.source_club_name} 关系骤降至 ${nextRel}`;
  }

  // 合规私联风险：15%-35%（有线人×0.7）
  const prLv = s.staff?.pr?.level || 1;
  let risk = prLv >= 3 ? 0.15 : prLv === 2 ? 0.25 : 0.35;
  if (informantOn) risk *= 0.7;
  const rng = seasonRandom(s, `tap-up-${wk}-${targetId}`)();
  const caught = rng < risk;
  let caughtNote = "";
  if (caught) {
    if (s.coach && typeof grantCoachDirt === "function") {
      grantCoachDirt(s, "c_backstab", {
        title: `违规私联·${t.name}`,
        summary: `你给记者喂料煽动 ${t.name} 罢训逼宫的聊天记录遭截获，被主帅攥在手里准备听证会发难！`,
        clueLabel: "违规私联媒体线",
        seatTarget: "elder",
        strength: 2,
      });
      addCoachHeat(s, 10);
      caughtNote = "；⚠ 违规私联留痕，被主帅暗中抓走 1 份黑料！";
    } else {
      grantLeverage(s, "debt_owed", {
        title: `违规私联调查·${t.name}`,
        summary: `向媒体喂料逼宫 ${t.name} 引发联盟合规问询，将在听证会拖累评分。`,
        target: "owner",
      });
      caughtNote = "；⚠ 引发联盟违规私联问询（背上 1 张血债）！";
    }
  }

  const msg = `媒体疯狂造势「${t.name} 一心来投」：要价下调 ${Math.round(rate * 100)}%（€${beforeAsk}M → €${afterAsk}M）并放宽加盟门槛；代价是${sellerNote || "卖方震怒"}${caughtNote}`;
  addNews(
    s,
    "transfer",
    "媒体逼宫",
    `造势压价 ${t.name}（−${Math.round(rate * 100)}%）`,
    msg,
    caught ? "warn" : "good",
  );
  return {
    ok: true,
    beforeAsk,
    afterAsk,
    rate,
    caught,
    message: msg,
  };
}

function hireInformant(s) {
  if (!s || s.gameOver || s.audit || footballWorld(s)?.unemployed) {
    return { ok: false, message: "当前状态无法聘请转会线人。" };
  }
  const v = ensureV35(s);
  if (v.informantSeason === s.season) {
    return { ok: false, message: `本赛季已聘请线人记者 ${v.informantName}。` };
  }
  if (usableCash(s) < INFORMANT_SEASON_FEE) {
    return {
      ok: false,
      message: `可用资金不足 €${INFORMANT_SEASON_FEE}M，无法打点线人记者。`,
    };
  }
  const names = [
    "法布里齐奥·莫雷蒂",
    "大卫·奥恩斯坦因",
    "吉安卢卡·马尔科",
    "马里奥·科尔特斯",
  ];
  v.informantName = names[(s.season + (s.clubId?.length || 0)) % names.length];
  s.cash = round1(s.cash - INFORMANT_SEASON_FEE);
  recordLedger(s, `御用线人记者·${v.informantName}`, -INFORMANT_SEASON_FEE);
  v.informantSeason = s.season;
  const rep = tickInformantIntel(s, true);
  const msg = `已斥资 €${INFORMANT_SEASON_FEE}M 买通名记线人 ${v.informantName}（本季生效）：每回合自动送密报、破译主帅加密黑料并降低烟雾弹被抓风险！${rep ? ` 首条情报：${rep.title}` : ""}`;
  addNews(s, "board", "御用线人", `签约名记 ${v.informantName}`, msg, "good");
  return { ok: true, report: rep, message: msg };
}

function tickInformantIntel(s, force = false): InformantReport | null {
  const v = ensureV35(s);
  if (!hasActiveInformant(s) || s.gameOver || s.round >= 12) return null;
  if (!force && v.informantLastTurn === absTurn(s)) return null;
  v.informantLastTurn = absTurn(s);
  v.seq = (v.seq || 0) + 1;

  let rep: InformantReport | null = null;
  const rv = s.coach ? ensureRival(s) : null;
  const hiddenDirt = rv?.dirt?.find((d) => !d.revealed);

  // 优先级 1：自动破译主帅未侦查加密黑料（直接省去 1 AP 侦查）
  if (hiddenDirt) {
    hiddenDirt.revealed = true;
    rep = {
      id: `inf_s${s.season}_${v.seq}`,
      season: s.season,
      round: s.round,
      kind: "dirt_reveal",
      title: `破译主帅暗牌：${hiddenDirt.title}`,
      text: `${v.informantName} 密报：${s.coach.name} 正秘密准备在听证会上用【${hiddenDirt.title}】猛砸「${SEAT_META[hiddenDirt.seatTarget]?.name || "董事会"}」，已为你解锁全部细节！`,
    };
  }
  // 优先级 2：空降顾问动向预警
  else if (v.envoy?.active) {
    rep = {
      id: `inf_s${s.season}_${v.seq}`,
      season: s.season,
      round: s.round,
      kind: "envoy_warn",
      title: `空降顾问 ${v.envoy.name} 动向预警`,
      text: `${v.informantName} 密报：${v.envoy.name}（影响力 ${v.envoy.clout}）正频繁出入主席办公室，若拖到影响力 ≥ 60 将拉偏董事席位，建议尽快联帅或用把柄驱逐！`,
    };
  }
  // 优先级 3：转会窗期间优先预警真实截胡/竞价线，其次免费验货高潜漏网目标
  else if (isWindowOpen(s)) {
    const hijackLine = s.deadlineBoard?.lines?.find(
      (l) => l.status === "open" && (l.kind === "hijack" || l.kind === "bid"),
    );
    const activeAuction = allActiveNegotiations(s).find(
      (x) => x.neg?.auction?.rivalName,
    );
    const uninspected = allMarketTargets(s)
      .filter((t) => {
        if (t.isFreeAgent) return false;
        const m = s.market?.[t.player_id];
        if (m && (m.signed || m.gone)) return false;
        return !s.director.inspected?.includes(t.player_id);
      })
      .sort(
        (a, b) =>
          (b.potential || b.true_ability || 0) - (a.potential || a.true_ability || 0),
      )[0];
    const richRival = CLUBS_DB.clubs
      .filter((c) => c.club_id !== s.clubId && worldLeague(s, c.club_id) === s.league)
      .map((c) => ({ c, cash: worldClub(s, c.club_id)?.cash ?? 0 }))
      .sort((a, b) => b.cash - a.cash)[0];
    if (hijackLine) {
      rep = {
        id: `inf_s${s.season}_${v.seq}`,
        season: s.season,
        round: s.round,
        kind: "market_gem",
        title: `截胡线预警：${hijackLine.title}`,
        text: `${v.informantName} 紧急电报：截止日情报板出现「${hijackLine.title}」，建议提前备好筹码或先放风抬价消耗竞争对手预算！`,
      };
    } else if (activeAuction) {
      rep = {
        id: `inf_s${s.season}_${v.seq}`,
        season: s.season,
        round: s.round,
        kind: "market_gem",
        title: `竞价截胡预警：${activeAuction.name}`,
        text: `${v.informantName} 密报：${activeAuction.neg.auction.rivalName} 正加紧与卖方接触准备截胡 ${activeAuction.name}，建议尽快敲定或放风抬价牵制对手！`,
      };
    } else if (uninspected) {
      freezeEstimate(s, uninspected).revealed = true;
      if (!s.director.inspected.includes(uninspected.player_id))
        s.director.inspected.push(uninspected.player_id);
      rep = {
        id: `inf_s${s.season}_${v.seq}`,
        season: s.season,
        round: s.round,
        kind: "market_gem",
        title: `免费验货：${uninspected.name}（能力 ${uninspected.true_ability || uninspected.ability}）`,
        text: `${v.informantName} 提前拿到球探内参：${uninspected.name}（${uninspected.age}岁 ${uninspected.position}，要价 €${effectiveAskingFee(s, uninspected)}M）报告已解锁${richRival ? `；同时 ${richRival.c.display_name} 手握 €${round1(richRival.cash)}M 伺机截胡，可考虑放风抬价耗其预算` : ""}。`,
      };
    }
  }

  // 优先级 4：常规暗战风险预警
  if (!rep) {
    const highRiskAg = agencySquadInfluence(s).find((a) => a.highRisk);
    rep = {
      id: `inf_s${s.season}_${v.seq}`,
      season: s.season,
      round: s.round,
      kind: "rival_warn",
      title: highRiskAg
        ? `警惕 ${highRiskAg.boss} 队内串连`
        : s.coach && (rv?.heat || 0) >= 35
          ? `${s.coach.name} 警觉度攀升（${rv.heat}/100）`
          : "更衣室与高层风向平稳",
      text: highRiskAg
        ? `${v.informantName} 提醒：${highRiskAg.agency} 在你队里握有 ${highRiskAg.squadCount} 名球员（${highRiskAg.starNames.join("、")}），近期若不维系关系恐遭逼宫。`
        : s.coach && (rv?.heat || 0) >= 35
          ? `${v.informantName} 提醒：${s.coach.name} 已察觉你的暗中调查，近期极可能抢先发难或洗白证据，建议先稳票仓。`
          : `${v.informantName} 巡查高层与媒体圈后确认：本轮暂无针对你的秘密密谋，可安心推进引援与游说。`,
    };
  }

  v.informantReports.unshift(rep);
  if (v.informantReports.length > 4) v.informantReports.length = 4;
  addNews(s, "board", "内部密件", `线人密报 · ${rep.title}`, rep.text, "info");
  return rep;
}

/* ============================================================
 * 四、回合推进与跨季钩子
 * ============================================================ */

function tickV35Round(s) {
  if (!s || s.gameOver || footballWorld(s)?.unemployed) return;
  ensureV35(s);
  injectPersistentFlops(s);
  tickBoardEnvoy(s);
  tickSuperAgentPressure(s);
  tickInformantIntel(s, false);
}

function rolloverV35ForNewSeason(s) {
  const v = ensureV35(s);
  v.envoy = null;
  v.envoyTriggeredSeason = 0;
  v.agentUltimatum = null;
  v.agentUltimatumSeason = 0;
  v.agentBundlesUsed = {};
  v.tappedDiscounts = {};
  v.fakeBidWindowKey = "";
  v.fakeBidCount = 0;
  v.tapUpWindowKey = "";
  v.tapUpCount = 0;
  v.informantReports = [];
  v.informantLastTurn = 0;
  // 保留跨季活跃的 growth 军令状、点石成金光环、经纪冷落记录与未过期的跨季水货核弹黑料
  v.persistentFlops = v.persistentFlops.filter(
    (f) => f.untilSeason >= s.season,
  );
  injectPersistentFlops(s);
}
