/* ============================================================
 * 足球总监模拟器 v3.1 · 主帅反制 AI、双向黑料、破绽窗口与警觉度（rival-ai.ts）
 * - 路线 A 规则对抗大脑（4 种主帅政治人格 × 5 种主动反制动作）
 * - 预留外部决策插槽 decideCoachMove(s, externalMove?)，支持未来平滑切换路线 B（LLM 接管）
 * - 对称黑料（coachDirt）：主帅暗中收集总监失误，供听证会当庭反咬与上门勒索
 * - 警觉度（Heat）：暗查惊动主帅后将触发洗白毁证或先发制人反扑
 * ============================================================ */

type CoachPersonaId =
  | "media_hawk"
  | "locker_godfather"
  | "board_favorite"
  | "mercenary";

type HearingSeatId = "owner" | "finance" | "fans" | "locker" | "elder";
type TrapDomain = "media" | "finance" | "locker" | "wash";

interface CoachIntentClue {
  domain: TrapDomain;
  clue: string;
  plannedMove: CoachMoveResult["move"];
  forRound: number;
  isFeint?: boolean;
  trueDomain?: TrapDomain;
}

interface ArmedCounterTrap {
  domain: TrapDomain;
  label: string;
  setRound: number;
}

const TRAP_DOMAINS: Record<
  TrapDomain,
  {
    id: TrapDomain;
    name: string;
    short: string;
    counterLabel: string;
    rewardCode: string;
    clueText: string;
  }
> = {
  media: {
    id: "media",
    name: "舆论布控",
    short: "防媒体",
    counterLabel: "截杀媒体发难",
    rewardCode: "dirt_press_wave",
    clueText: "频繁接触跟队记者与看台意见领袖",
  },
  finance: {
    id: "finance",
    name: "账本设局",
    short: "防查账",
    counterLabel: "反套查账与拉票",
    rewardCode: "dirt_kickback",
    clueText: "暗中调阅本季引援报表并走动高层",
  },
  locker: {
    id: "locker",
    name: "更衣室盯防",
    short: "防使绊",
    counterLabel: "拦截更衣室串联",
    rewardCode: "favor_locker_owe",
    clueText: "闭门约谈多名核心并调整训练分组",
  },
  wash: {
    id: "wash",
    name: "反毁证拦截",
    short: "防洗白",
    counterLabel: "人赃并获抓毁证",
    rewardCode: "dirt_coach_affair",
    clueText: "警觉升温，疑似转移证据或酝酿摊牌",
  },
};

interface CoachDirtCard {
  id: string;
  code:
    | "c_flop"
    | "c_finance"
    | "c_backstab"
    | "c_broken_promise"
    | "c_youth_betray";
  title: string;
  summary: string;
  clueLabel: string; // 去明牌未侦查时仅显示模糊方向
  seatTarget: HearingSeatId;
  revealed: boolean;
  createdTurn: number;
  strength: 1 | 2 | 3;
}

interface CoachMoveResult {
  move:
    | "collect_dirt"
    | "sabotage_signing"
    | "wash_dirt"
    | "lobby_seat"
    | "blackmail_door"
    | "preempt_media"
    | "quiet";
  round: number;
  season: number;
  coachName: string;
  persona: CoachPersonaId;
  target?: string;
  seat?: HearingSeatId;
  headline: string;
  detail: string;
  tone: "info" | "warn" | "danger";
}

interface RivalState {
  season: number;
  coachId: string;
  seq: number;
  heat: number; // 0–100 主帅警觉度
  dirt: CoachDirtCard[]; // 主帅攥在手里的「总监黑料」（上限 4 张，季末/换帅清零）
  seatBias: Partial<Record<HearingSeatId, number>>; // 5 席票仓偏移（−2 倒向主帅 ～ +2 倒向总监）
  lobbyCounts?: Partial<Record<HearingSeatId, number>>; // 本季总监对各席位游说次数（每席限 2 次）
  blackmailUsedSeason: number;
  lastPreemptTurn?: number;
  lastMove: CoachMoveResult | null;
  sabotagedPid?: string;
  nextIntent?: CoachIntentClue | null;
  armedTrap?: ArmedCounterTrap | null;
  trapIntercepts?: number;
  lastTrapDomain?: TrapDomain;
  frozenUntilTurn?: number;
  truceUntilTurn?: number;
  truceUsedSeason?: number;
  truceCountSeason?: number;
}

const COACH_DIRT_CAP = 4;

const COACH_PERSONAS: Record<
  CoachPersonaId,
  {
    id: CoachPersonaId;
    name: string;
    tagCls: string;
    style: string;
    weakness: string;
  }
> = {
  media_hawk: {
    id: "media_hawk",
    name: "舆论枭雄",
    tagCls: "rose",
    style: "善借发布会炮轰引援、煽动看台与抢占舆论高地",
    weakness: "公关定调与私联证据可令其舆论破防",
  },
  locker_godfather: {
    id: "locker_godfather",
    name: "更衣室教父",
    tagCls: "violet",
    style: "精于拉拢队长与主力、刻意冷落总监硬塞的新援",
    weakness: "稳住队长与更衣室誓言即可拆散其联盟",
  },
  board_favorite: {
    id: "board_favorite",
    name: "高层红人",
    tagCls: "amber",
    style: "惯于越级向主席打小报告，专抓财务与水货把柄",
    weakness: "回扣资金链实锤或高星财务报告最能反杀",
  },
  mercenary: {
    id: "mercenary",
    name: "功利佣兵",
    tagCls: "royal",
    style: "赢球时索权扩编，察觉风向不对抢先洗白证据并留后路",
    weakness: "私联下家照可将其当场钉死在失职柱上",
  },
};

function coachPersonaOf(coach): (typeof COACH_PERSONAS)[CoachPersonaId] {
  if (!coach) return COACH_PERSONAS.mercenary;
  const hint = String(coach.archetype_hint || "") + String(coach.name || "");
  if (
    /关系|老油条|红人|权谋|名流|主席/.test(hint) ||
    ((coach.initial_power || coach.power || 0) >= 48 && (coach.ambition || 0) < 82)
  )
    return COACH_PERSONAS.board_favorite;
  if ((coach.ambition || 0) >= 82 || /狂人|铁腕|高压|媒体/.test(hint))
    return COACH_PERSONAS.media_hawk;
  if ((coach.ability || 0) >= 80 || /教父|更衣室|功勋|稳健/.test(hint))
    return COACH_PERSONAS.locker_godfather;
  return COACH_PERSONAS.mercenary;
}

function freshRivalState(s): RivalState {
  return {
    season: s?.season || 1,
    coachId: s?.coach?.coach_id || "",
    seq: 0,
    heat: 0,
    dirt: [],
    seatBias: {},
    blackmailUsedSeason: 0,
    lastMove: null,
  };
}

function ensureRival(s): RivalState {
  ensureDirector(s);
  let r: RivalState = s.director.rival;
  const curCoachId = s.coach?.coach_id || "";
  if (!r || typeof r !== "object" || !Array.isArray(r.dirt)) {
    r = s.director.rival = freshRivalState(s);
  }
  // 跨季、主帅解雇离任或换帅时清空上任主帅的暗牌、拉票偏移与警觉度，同时保留同季勒索冷却。
  if (
    r.season !== s.season ||
    (!curCoachId && r.coachId) ||
    (curCoachId && r.coachId && r.coachId !== curCoachId)
  ) {
    const keepBlackmail = r.season === s.season ? r.blackmailUsedSeason : 0;
    r = s.director.rival = {
      ...freshRivalState(s),
      blackmailUsedSeason: keepBlackmail,
    };
  } else if (!r.coachId && curCoachId) {
    r.coachId = curCoachId;
  }
  if (!r.seatBias || typeof r.seatBias !== "object") r.seatBias = {};
  return r;
}

function clearRivalOnCoachExit(s) {
  const cur = s.director?.rival;
  const keepBlackmail = cur?.season === s.season ? cur.blackmailUsedSeason : 0;
  s.director.rival = {
    ...freshRivalState(s),
    coachId: "",
    blackmailUsedSeason: keepBlackmail,
  };
}

function resetRivalForNewSeason(s) {
  ensureDirector(s);
  s.director.rival = freshRivalState(s);
}

function addCoachHeat(s, delta: number) {
  if (!s.coach) return 0;
  const r = ensureRival(s);
  // 队内存在未抓获的内鬼时，主帅警觉度增长加剧（但不向 UI 明牌解释原因）。
  const moleBoost =
    delta > 0 && s.espionage?.moleRole && !s.espionage?.caughtRole ? 1.5 : 1;
  // 宫斗权谋流天赋的对称戒心：对手越提防“老狐狸”，警觉升温越快。
  const perkMult =
    delta > 0 && typeof perkCounterPressure === "function"
      ? perkCounterPressure(s).heatMult
      : 1;
  r.heat = clamp(Math.round(r.heat + delta * moleBoost * perkMult), 0, 100);
  return r.heat;
}

function grantCoachDirt(
  s,
  code: CoachDirtCard["code"],
  opts: {
    title: string;
    summary: string;
    clueLabel: string;
    seatTarget: HearingSeatId;
    strength?: 1 | 2 | 3;
    revealed?: boolean;
    unique?: boolean;
  },
): CoachDirtCard | null {
  if (!s.coach) return null;
  const r = ensureRival(s);
  const dup = opts.unique
    ? r.dirt.find((d) => d.title === opts.title)
    : r.dirt.find((d) => d.code === code);
  if (dup) {
    dup.strength = Math.min(
      3,
      Math.max(dup.strength + 1, opts.strength || 2),
    ) as 1 | 2 | 3;
    dup.summary = opts.summary;
    if (opts.revealed) dup.revealed = true;
    return dup;
  }
  if (r.dirt.length >= COACH_DIRT_CAP) {
    r.dirt.sort((a, b) => a.strength - b.strength || a.createdTurn - b.createdTurn);
    r.dirt.shift();
  }
  r.seq = (r.seq || 0) + 1;
  const card: CoachDirtCard = {
    id: `cdirt_s${s.season}_${r.seq}`,
    code,
    title: opts.title,
    summary: opts.summary,
    clueLabel: opts.clueLabel,
    seatTarget: opts.seatTarget,
    revealed: !!opts.revealed,
    createdTurn: absTurn(s),
    strength: opts.strength || 2,
  };
  r.dirt.push(card);
  return card;
}

/* ---------- 破绽窗口扫描：暗查取证绑定真实局势，告别凭空刷卡 ---------- */
function investigationOpenings(s): Record<
  InvestigateScope,
  { open: boolean; bonus: number; reason: string; chance: number }
> {
  const scoutLv = clamp(s.staff?.chief_scout?.level || 1, 1, 3);
  const cfoLv = clamp(s.staff?.cfo?.level || 1, 1, 3);
  const prLv = clamp(s.staff?.pr?.level || 1, 1, 3);

  const hasCoachProp = !!(s.director?.proposals?.items || []).some(
    (p) => p.slot === "coach_pick" && p.status === "open",
  );
  const kickOpen =
    !!s.coach &&
    (hasCoachProp ||
      (s.coach.power || 0) >= 50 ||
      isWindowOpen(s) ||
      s.inboxEvents?.some((e) => e.no === 1));
  const kickChance = kickOpen
    ? clamp(
        0.56 +
          scoutLv * 0.1 +
          (cfoLv - 1) * 0.06 +
          ((s.coach?.kickback_risk || 0) >= 0.15 ? 0.14 : 0),
        0.55,
        0.94,
      )
    : clamp(0.18 + scoutLv * 0.07, 0.18, 0.42);

  const affairOpen =
    !!s.coach &&
    ((s.coach.power || 0) >= 50 ||
      (s.coach.ambition || 0) >= 75 ||
      (s.streak?.unbeaten || 0) >= 3 ||
      s.round >= 6);
  const affairChance = affairOpen
    ? clamp(0.54 + prLv * 0.12, 0.54, 0.92)
    : clamp(0.18 + prLv * 0.07, 0.18, 0.42);

  const agentOpen =
    isWindowOpen(s) ||
    !!s.director?.favorTarget ||
    listLeverage(s).some((c) => c.kind === "debt" && c.target === "agent");
  const agentChance = agentOpen
    ? clamp(0.56 + prLv * 0.11, 0.56, 0.92)
    : clamp(0.2 + prLv * 0.07, 0.2, 0.42);

  const pressOpen =
    fanSupport(s) >= 80 ||
    (s.streak?.unbeaten || 0) >= 2 ||
    (!!s.rank && s.rank <= s.board?.target_max_rank);
  const pressChance = pressOpen
    ? clamp(0.6 + prLv * 0.12, 0.6, 0.95)
    : clamp(0.28 + prLv * 0.08, 0.28, 0.52);

  return {
    coach_kickback: {
      open: kickOpen,
      bonus: kickOpen ? 0.34 : 0,
      reason: kickOpen
        ? "发现破绽：窗口报价或主帅扩权流向可深挖"
        : "暂无明显引援破绽，贸然强查命中低且易惊动主帅",
      chance: kickChance,
    },
    coach_affair: {
      open: affairOpen,
      bonus: affairOpen ? 0.3 : 0,
      reason: affairOpen
        ? "发现动向：主帅势头正盛或野心外露，可盯梢外联"
        : "主帅近期低调，贸然盯梢易打草惊蛇",
      chance: affairChance,
    },
    agent_bluff: {
      open: agentOpen,
      bonus: agentOpen ? 0.31 : 0,
      reason: agentOpen
        ? "窗口活跃：经纪人放风或追债，正是拆穿良机"
        : "休窗期经纪市场平静，核查收益较低",
      chance: agentChance,
    },
    press_wave: {
      open: pressOpen,
      bonus: pressOpen ? 0.26 : 0,
      reason: pressOpen
        ? "顺风局势：战绩或看台占优，极易抢下媒体定调权"
        : "逆风舆论：造势难度偏高，但仍可尝试稳盘",
      chance: pressChance,
    },
  };
}

/* ---------- 侦查主帅底牌 & 公关灭火销毁自身黑料 ---------- */
function apScoutCoachDirt(s) {
  if (!s.coach) return { ok: false, message: "当前帅位空缺。" };
  const r = ensureRival(s);
  if (s.apUsesThisRound?.scout_coach_dirt)
    return { ok: false, message: "本回合已侦查过主帅底牌。" };
  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;
  s.apUsesThisRound.scout_coach_dirt = true;

  const hidden = r.dirt.filter((d) => !d.revealed);
  if (!hidden.length) {
    addCoachHeat(s, 8);
    return {
      ok: true,
      revealedCount: 0,
      message: r.dirt.length
        ? "主帅手里的黑料已全部摸清，无需重复侦查（警觉度微升）。"
        : `目前 ${s.coach.name} 手里尚未攒下针对你的实锤黑料。`,
    };
  }
  const revealNum = (s.staff?.pr?.level || 1) >= 2 ? 2 : 1;
  const targets = hidden.slice(0, revealNum);
  for (const d of targets) d.revealed = true;
  addCoachHeat(s, 12);
  const names = targets.map((d) => `【${d.title}】`).join("、");
  const msg = `摸清底牌！发现 ${s.coach.name} 暗中攥着 ${names}，可花 €2M 公关灭火抢先销毁！`;
  addNews(s, "board", "底牌情报", `侦破 ${s.coach.name} 手牌`, msg, "warn");
  return { ok: true, revealedCount: targets.length, message: msg };
}

function apCleanseOwnDirt(s, dirtId?: string) {
  if (!s.coach) return { ok: false, message: "当前帅位空缺。" };
  const r = ensureRival(s);
  if (!r.dirt.length)
    return { ok: false, message: "主帅手里暂无针对你的黑料，无需公关灭火。" };
  const target = dirtId
    ? r.dirt.find((d) => d.id === dirtId)
    : r.dirt.find((d) => d.revealed) || r.dirt[0];
  if (!target) return { ok: false, message: "未找到对应黑料。" };
  const pay = consumeAp(s, 1, 2);
  if (!pay.ok) return pay;
  recordLedger(s, "公关灭火洗白黑料", -2);

  const idx = r.dirt.indexOf(target);
  if (idx >= 0) r.dirt.splice(idx, 1);
  // 若销毁的是跨季水货核弹黑料，同步从 persistentFlops 中移除，避免下回合复活。
  const pf = s.director?.v35?.persistentFlops;
  if (Array.isArray(pf) && pf.length) {
    s.director.v35.persistentFlops = pf.filter(
      (f) => `世纪水货·${f.playerName}` !== target.title,
    );
  }
  r.heat = clamp(r.heat - 10, 0, 100);
  const titleShown = target.revealed ? `【${target.title}】` : `一份「${target.clueLabel}」黑料`;
  const msg = `公关团队连夜补账辟谣，抢在摊牌前彻底销毁了 ${s.coach.name} 手里的 ${titleShown}（−1 AP，−€2M）！`;
  addNews(s, "board", "公关灭火", "成功销毁对手手里的黑料", msg, "good");
  return { ok: true, message: msg };
}

/* ---------- 路线 A 规则策略大脑 + 路线 B 外部决策插槽 ---------- */
function candidateDirectorFlaw(s): {
  code: CoachDirtCard["code"];
  title: string;
  summary: string;
  clueLabel: string;
  seatTarget: HearingSeatId;
  strength: 1 | 2 | 3;
} | null {
  const r = ensureRival(s);
  const has = (code: string) => r.dirt.some((d) => d.code === code);

  // 1. 买到负 ROI 水货新援
  const flop = (s.squad || []).find(
    (p) =>
      p.signedSeason === s.season &&
      p.origin === "transfer" &&
      (p.cost || 0) >= 10 &&
      (p.market_value_m || 0) < (p.cost || 0) * 0.92,
  );
  if (flop && !has("c_flop")) {
    return {
      code: "c_flop",
      title: `水货引援实锤·${flop.name}`,
      summary: `${s.coach.name} 整理了你高价签下 ${flop.name} 后表现低迷与贬值的完整数据报告。`,
      clueLabel: "引援质量线",
      seatTarget: "finance",
      strength: 3,
    };
  }

  // 2. 财政透支（FFP 负值 / 杠杆 / 超工资帽）
  const wg = wageOverInfo(s);
  if (
    ((s.ffpMargin || 0) < 0 || wg.tier > 0 || (s.leversUsed || []).length > 0) &&
    !has("c_finance")
  ) {
    return {
      code: "c_finance",
      title: "财务透支罪证",
      summary: `${s.coach.name} 汇总了俱乐部 FFP 紧张/超帽或财政杠杆账目，准备在董事会质疑你的财政纪律。`,
      clueLabel: "财务账本线",
      seatTarget: "finance",
      strength: 2,
    };
  }

  // 3. 背后插刀（高警觉度或密谈备胎）
  if ((r.heat >= 30 || s.director?.backup) && !has("c_backstab")) {
    return {
      code: "c_backstab",
      title: "背后插刀铁证",
      summary: `${s.coach.name} 收集到你在任内暗中查账或接洽备胎主帅的流言线索，定性你破坏将帅互信。`,
      clueLabel: "人事暗战线",
      seatTarget: "owner",
      strength: 3,
    };
  }

  // 4. 违约血债或更衣室不满
  if (
    (listLeverage(s).some((c) => c.kind === "debt") || (s.lockerRoom || 70) < 58) &&
    !has("c_broken_promise")
  ) {
    return {
      code: "c_broken_promise",
      title: "背信弃义证据",
      summary: `${s.coach.name} 联合不满球员整理了你的未兑现承诺与更衣室怨言。`,
      clueLabel: "更衣室派系线",
      seatTarget: "locker",
      strength: 2,
    };
  }

  // 5. 看台/青训争议
  if ((fanSupport(s) < 25 || (s.rank && s.rank > s.board.target_max_rank + 2)) && !has("c_youth_betray")) {
    return {
      code: "c_youth_betray",
      title: "看台倒戈民意书",
      summary: `${s.coach.name} 借看台不满与糟糕排位收集舆论剪报，把锅全部扣向总监引援政策。`,
      clueLabel: "看台舆论线",
      seatTarget: "fans",
      strength: 2,
    };
  }

  // 兜底：若总监暂未露大破绽但主帅话语权高，仍可捏造常规建队争议
  if ((s.coach.power || 0) >= 60 && !has("c_flop")) {
    return {
      code: "c_flop",
      title: "阵容失衡备忘录",
      summary: `${s.coach.name} 撰写长文批评现有阵容结构难以支撑其战术蓝图。`,
      clueLabel: "战术建队线",
      seatTarget: "elder",
      strength: 1,
    };
  }
  return null;
}

function decideCoachMove(
  s,
  externalOverride?: Partial<CoachMoveResult> | null,
): CoachMoveResult {
  const coach = s.coach;
  const persona = coachPersonaOf(coach);
  if (!coach || s.round < 3 || s.round >= 12 || s.gameOver || footballWorld(s)?.unemployed) {
    return {
      move: "quiet",
      round: s.round,
      season: s.season,
      coachName: coach?.name || "",
      persona: persona.id,
      headline: "教练组按常规备战",
      detail: "暂无明显政治异动。",
      tone: "info",
    };
  }

  if (externalOverride && externalOverride.move) {
    return {
      move: externalOverride.move,
      round: s.round,
      season: s.season,
      coachName: coach.name,
      persona: persona.id,
      target: externalOverride.target,
      seat: externalOverride.seat,
      headline: externalOverride.headline || `${coach.name} 发起反制行动`,
      detail: externalOverride.detail || "主帅正在暗中布局反制总监。",
      tone: externalOverride.tone || "warn",
    };
  }

  const r = ensureRival(s);
  const playerCoachDirt = listLeverage(s).filter(
    (c) => c.kind === "dirt" && c.target === "coach" && absTurn(s) - c.createdTurn >= 1,
  );
  const hasMole = !!(s.espionage?.moleRole && !s.espionage?.caughtRole);

  // 优先级 1：手握 >=2 张总监黑料且在 T05–T10，触发上门敲门勒索！
  if (
    r.dirt.length >= 2 &&
    s.round >= 5 &&
    s.round <= 10 &&
    !(absTurn(s) - s.world.history.blackmail_door < 24) &&
    r.blackmailUsedSeason !== s.season &&
    s.inboxEvents.length < 2
  ) {
    return {
      move: "blackmail_door",
      round: s.round,
      season: s.season,
      coachName: coach.name,
      persona: persona.id,
      headline: `${coach.name} 带着你的黑料敲响了办公室大门！`,
      detail: "主帅摊牌索要权力与预算妥协，否则将在媒体与董事会上公开你的把柄。",
      tone: "danger",
    };
  }

  // 优先级 2：高警觉度或内鬼通风报信时，洗白销毁总监捂在手里的把柄牌！
  if (playerCoachDirt.length > 0 && (r.heat >= 45 || (hasMole && rng() < 0.45))) {
    const victim = playerCoachDirt[0];
    return {
      move: "wash_dirt",
      round: s.round,
      season: s.season,
      coachName: coach.name,
      persona: persona.id,
      target: victim.id,
      headline: `${coach.name} 嗅到风声，抢先洗白关键证据！`,
      detail: `你捂在手里的【${victim.title}】遭到对手公关与毁证反制。`,
      tone: "danger",
    };
  }

  // 优先级 3：主帅主动反向搜集总监黑料（双向筹码的核心来源）
  const flaw = candidateDirectorFlaw(s);
  const collectBias =
    persona.id === "board_favorite" ? 0.65 : persona.id === "mercenary" ? 0.55 : 0.42;
  if (flaw && r.dirt.length < COACH_DIRT_CAP && (r.heat >= 25 || (coach.power || 0) >= 50 || rng() < collectBias)) {
    return {
      move: "collect_dirt",
      round: s.round,
      season: s.season,
      coachName: coach.name,
      persona: persona.id,
      target: flaw.code,
      seat: flaw.seatTarget,
      headline: `${coach.name} 正在暗中整理你的「${flaw.clueLabel}」材料`,
      detail: "主帅似乎攒下了一张针对你的暗牌，可花 1 AP 侦查底牌摸清虚实或提前公关灭火。",
      tone: "warn",
    };
  }

  // 优先级 4：更衣室教父故意冷落/使绊总监强买的新援
  const freshSigning = (s.squad || []).find(
    (p) =>
      p.signedSeason === s.season &&
      p.origin === "transfer" &&
      !hasTrait(p, COACH_TRUSTEE_TRAIT) &&
      p.age <= 24,
  );
  if (
    freshSigning &&
    (persona.id === "locker_godfather" || (coach.relation || 60) < 52) &&
    s.round >= 5
  ) {
    return {
      move: "sabotage_signing",
      round: s.round,
      season: s.season,
      coachName: coach.name,
      persona: persona.id,
      target: freshSigning.player_id,
      headline: `${coach.name} 刻意冷落你引进的新星 ${freshSigning.name}`,
      detail: `训练场传出消息：主帅在硬仗中将 ${freshSigning.name} 摁在板凳或安排客串，并暗示“阵容不是按我要求拼的”。`,
      tone: "warn",
    };
  }

  // 优先级 5：舆论枭雄仅在警觉上升或连败动荡时才先发制人开炮，且每 3 回合冷却防止无脑叠怒
  if (
    persona.id === "media_hawk" &&
    (r.heat >= 35 || (s.streak?.lossStreak || 0) >= 2) &&
    absTurn(s) - (r.lastPreemptTurn || -99) >= 3
  ) {
    return {
      move: "preempt_media",
      round: s.round,
      season: s.season,
      coachName: coach.name,
      persona: persona.id,
      seat: "fans",
      headline: `舆论枭雄 ${coach.name} 抢先在发布会发难！`,
      detail: "主帅借采访暗讽管理层支援不足，抢走看台舆论并试探老板耐心。",
      tone: "warn",
    };
  }

  const prefSeat: HearingSeatId =
    persona.id === "board_favorite"
      ? "owner"
      : persona.id === "locker_godfather"
        ? "locker"
        : persona.id === "media_hawk"
          ? "fans"
          : "elder";
  const seatLabelMap: Record<HearingSeatId, string> = {
    owner: "俱乐部主席",
    finance: "财务股东代表",
    fans: "球迷看台代表",
    locker: "更衣室队长团",
    elder: "体育元老委员",
  };
  if ((coach.power || 0) >= 48 || s.round >= 8) {
    return {
      move: "lobby_seat",
      round: s.round,
      season: s.season,
      coachName: coach.name,
      persona: persona.id,
      seat: prefSeat,
      headline: `${coach.name} 暗中游说「${seatLabelMap[prefSeat]}」`,
      detail: `主帅本周频繁接触${seatLabelMap[prefSeat]}，试图在未来董事会摊牌时撬走关键一票。`,
      tone: "info",
    };
  }

  return {
    move: "quiet",
    round: s.round,
    season: s.season,
    coachName: coach.name,
    persona: persona.id,
    headline: `${coach.name} 暂未公开动作`,
    detail: "表面专注带队训练，但仍在观察你在转会与财政上的每一步。",
    tone: "info",
  };
}

function executeCoachMove(s, move: CoachMoveResult) {
  const r = ensureRival(s);
  r.lastMove = move;
  if (!s.coach || move.move === "quiet") return move;

  if (move.move === "collect_dirt") {
    const flaw = candidateDirectorFlaw(s);
    if (flaw) grantCoachDirt(s, flaw.code, flaw);
    addNews(s, "coach", "对手落子", move.headline, move.detail, "warn");
  } else if (move.move === "wash_dirt") {
    const lev = ensureLeverage(s);
    const idx = lev.cards.findIndex((c) => c.id === move.target);
    if (idx >= 0) {
      const card = lev.cards[idx];
      if (card.strength > 1) {
        card.strength = (card.strength - 1) as 1 | 2 | 3;
        move.detail = `${s.coach.name} 抢先销毁外围证人，你捂在手里的【${card.title}】被削弱至 ${card.strength}★！（建议抓住窗口尽快亮牌）`;
      } else {
        lev.cards.splice(idx, 1);
        move.detail = `${s.coach.name} 彻底洗白转移了线索，你捂太久的【${card.title}】已失效销毁！`;
      }
      r.heat = clamp(r.heat - 20, 0, 100);
      addNews(s, "coach", "毁证反制", move.headline, move.detail, "danger");
    }
  } else if (move.move === "sabotage_signing") {
    const p = findPlayer(s, move.target);
    if (p) {
      remember(s, s.coach.name + " 刻意冷落新援，更衣室氛围受损", p, "阵容");
      r.sabotagedPid = p.player_id;
      s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
      grantCoachDirt(s, "c_flop", {
        title: `新援磨合失灵·${p.name}`,
        summary: `${s.coach.name} 刻意冷落你签下的 ${p.name}，正准备把水货帽子扣回总监头上。`,
        clueLabel: "引援质量线",
        seatTarget: "finance",
        strength: 2,
      });
      addNews(s, "coach", "用人使绊", move.headline, move.detail, "warn");
    }
  } else if (move.move === "lobby_seat" && move.seat) {
    r.seatBias[move.seat] = clamp((r.seatBias[move.seat] || 0) - 1, -2, 2);
    addNews(s, "coach", "暗中拉票", move.headline, move.detail, "info");
  } else if (move.move === "preempt_media") {
    r.lastPreemptTurn = absTurn(s);
    s.trust = clamp(s.trust - 3, 0, 100);
    s.coach.power = clamp(s.coach.power + 4, 0, 100);
    r.seatBias.fans = clamp((r.seatBias.fans || 0) - 1, -2, 2);
    r.heat = clamp(r.heat - 15, 0, 100);
    addNews(s, "coach", "先发制人", move.headline, move.detail, "danger");
  } else if (move.move === "blackmail_door") {
    // 更换主帅只清个人状态，保留俱乐部上一次遭遇勒索的时间。
    s.world.history.blackmail_door = absTurn(s);
    r.blackmailUsedSeason = s.season;
    s.eventSeq = (s.eventSeq || 0) + 1;
    const sampleDirt = r.dirt[0];
    s.inboxEvents.unshift({
      uid: `bm_${s.season}_${s.eventSeq}`,
      eventId: "__custom__",
      no: 98,
      tag: "主帅摊牌",
      title: `${s.coach.name} 携黑料上门勒索！`,
      text: `${s.coach.name} 关上办公室门冷笑：“总监，我手里攥着你 ${r.dirt.length} 份要命材料（含「${sampleDirt?.clueLabel || "管理失误"}」）。要么把转会话语权让给我并公开背书我的路线，要么明天董事会和头条见！”`,
      isAI: false,
      isBlackmail: true,
      args: {},
      options: [
        {
          label: "隐忍妥协，让渡话语权换回黑料",
          hint: "主帅话语权 +6 · 关系 +6 · 销毁对手 1 张你的黑料",
          outcome: `你签下妥协条件让出部分话语权，${s.coach.name} 得意地交出一份你的黑料文件离去。`,
          tone: "warn",
          effects: { power: 6, relation: 6 },
        },
        {
          label: "当场掀桌：绝不受胁迫！",
          hint: "主帅关系 −18 · 话语权 +6 · 守住预算与底线",
          outcome: `你一把推开文件拒绝妥协，${s.coach.name} 摔门而去，双方彻底撕破脸！`,
          tone: "bad",
          effects: { relation: -18, power: 6, locker: -4 },
        },
      ],
    });
    addNews(s, "coach", "上门勒索", move.headline, move.detail, "danger");
  }
  return move;
}

function moveDomainOf(move: CoachMoveResult): TrapDomain | null {
  if (!move || move.move === "quiet") return null;
  if (move.move === "preempt_media") return "media";
  if (move.move === "wash_dirt" || move.move === "blackmail_door") return "wash";
  if (move.move === "sabotage_signing") return "locker";
  if (move.move === "collect_dirt") {
    if (move.seat === "fans") return "media";
    if (move.seat === "locker") return "locker";
    return "finance";
  }
  if (move.move === "lobby_seat") {
    if (move.seat === "fans") return "media";
    if (move.seat === "locker" || move.seat === "elder") return "locker";
    return "finance";
  }
  return "finance";
}

function isHighConflictCoach(s): boolean {
  if (!s || !s.coach) return false;
  const r = ensureRival(s);
  const isHard = s.difficulty === "困难";
  const highPower = (s.coach.power || 0) >= 50;
  const highHeat = (r.heat || 0) >= 35;
  const badRel = (s.coach.relation ?? 65) < 50;
  const lowTrust = (s.trust ?? 60) < 45;
  const hasDirt =
    (r.dirt?.length || 0) > 0 ||
    (typeof listLeverage === "function" &&
      listLeverage(s).some((c) => c.kind === "dirt" && c.target === "coach"));
  return isHard || highPower || highHeat || badRel || lowTrust || hasDirt;
}

function planNextCoachIntent(s): CoachIntentClue | null {
  if (!s.coach || s.gameOver || s.round < 2 || s.round >= 11 || footballWorld(s)?.unemployed)
    return null;
  const r = ensureRival(s);
  const curTurn = absTurn(s);
  if ((r.truceUntilTurn || 0) > curTurn || (r.frozenUntilTurn || 0) > curTurn) {
    r.nextIntent = null;
    return null;
  }
  // 模拟经营降噪：关系平稳且未进入高冲突阈值时，主帅专注带队，不常驻弹出阴谋征兆。
  if (!isHighConflictCoach(s)) {
    r.nextIntent = null;
    return null;
  }
  const persona = coachPersonaOf(s.coach);
  const playerCoachDirt = listLeverage(s).filter(
    (c) => c.kind === "dirt" && c.target === "coach",
  );
  let domain: TrapDomain = "finance";
  let plannedMove: CoachMoveResult["move"] = "collect_dirt";

  if (r.dirt.length >= 2 && s.round >= 4 && s.round <= 9 &&
      !(absTurn(s) - s.world.history.blackmail_door < 24) && r.blackmailUsedSeason !== s.season) {
    domain = "wash";
    plannedMove = "blackmail_door";
  } else if (playerCoachDirt.length > 0 && r.heat >= 40) {
    domain = "wash";
    plannedMove = "wash_dirt";
  } else if (persona.id === "media_hawk") {
    domain = "media";
    plannedMove = r.heat >= 30 || (s.streak?.lossStreak || 0) >= 2 ? "preempt_media" : "lobby_seat";
  } else if (persona.id === "locker_godfather") {
    domain = "locker";
    plannedMove = s.round >= 4 ? "sabotage_signing" : "lobby_seat";
  } else if (persona.id === "board_favorite") {
    domain = "finance";
    plannedMove = "collect_dirt";
  } else {
    domain = r.heat >= 30 ? "wash" : "finance";
    plannedMove = r.heat >= 30 ? "wash_dirt" : "collect_dirt";
  }

  // 心理战适应性：高警觉或已被截杀后，主帅有概率释放假征兆（烟雾弹）诱使玩家布错防。
  const intercepts = r.trapIntercepts || 0;
  const allDomains: TrapDomain[] = ["media", "finance", "locker", "wash"];
  let shownDomain: TrapDomain = domain;
  let trueDomain: TrapDomain | undefined;
  let isFeint = false;
  if (r.heat >= 55 || intercepts >= 1) {
    const feintChance = clamp(
      0.32 + (intercepts >= 2 ? 0.16 : intercepts * 0.08) + (r.heat >= 70 ? 0.08 : 0),
      0.3,
      0.56,
    );
    if (rng() < feintChance) {
      const decoys = allDomains.filter((d) => d !== domain);
      shownDomain = decoys[Math.floor(rng() * decoys.length)] || decoys[0];
      trueDomain = domain;
      isFeint = true;
    } else if (r.lastTrapDomain && domain === r.lastTrapDomain) {
      // 未放假消息时也会主动换招避开上次被拦截的领域。
      const alts = allDomains.filter((d) => d !== r.lastTrapDomain);
      domain = alts[Math.floor(rng() * alts.length)] || alts[0];
      shownDomain = domain;
    }
  }

  r.nextIntent = {
    domain: shownDomain,
    clue: TRAP_DOMAINS[shownDomain].clueText,
    plannedMove,
    forRound: s.round + 1,
    ...(isFeint ? { isFeint: true, trueDomain } : {}),
  };
  return r.nextIntent;
}

function apSetCounterTrap(s, domain: TrapDomain) {
  if (!s.coach) return { ok: false, message: "当前帅位空缺，无需布置反制陷阱。" };
  if (s.gameOver || s.round >= 11)
    return { ok: false, message: "当前阶段无法布置反制陷阱。" };
  const meta = TRAP_DOMAINS[domain];
  if (!meta) return { ok: false, message: "未知布控方向。" };
  const r = ensureRival(s);
  if (r.armedTrap && r.armedTrap.setRound === s.round) {
    return { ok: false, message: `本回合已布置「${r.armedTrap.label}」，等待下回合收网。` };
  }
  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;
  r.armedTrap = { domain, label: meta.name, setRound: s.round };
  const msg = `已部署【${meta.name}】（−1 AP）：若 ${s.coach.name} 下回合在该方向落子，将当场拦截并缴获重磅筹码！`;
  addNews(s, "board", "设伏布控", `布控 · ${meta.name}`, msg, "info");
  return { ok: true, trap: r.armedTrap, message: msg };
}

function canPactTruce(s): { ok: boolean; reason: string } {
  if (!s.coach || s.gameOver || s.round >= 12)
    return { ok: false, reason: "当前阶段无法签订闭门密约。" };
  const r = ensureRival(s);
  const maxTruces = typeof hasPerk === "function" && hasPerk(s, "press_pact") ? 2 : 1;
  const usedCount = r.truceUsedSeason === s.season ? (r.truceCountSeason || 1) : 0;
  if (usedCount >= maxTruces)
    return { ok: false, reason: maxTruces > 1 ? "本季 2 次闭门密约已用完。" : "本季已签过闭门密约。" };
  const myDirt = listLeverage(s).find(
    (c) => c.kind === "dirt" && ["coach", "media"].includes(c.target),
  );
  if (!myDirt) return { ok: false, reason: "需持有至少 1 张主帅/媒体把柄牌作为交易筹码。" };
  if (!r.dirt.length) return { ok: false, reason: "主帅当前未持有你的黑料，无需双向毁证。" };
  return { ok: true, reason: "" };
}

function pactTruceWithCoach(s) {
  const chk = canPactTruce(s);
  if (!chk.ok) return { ok: false, message: chk.reason };
  const r = ensureRival(s);
  const myDirt = listLeverage(s).find(
    (c) => c.kind === "dirt" && ["coach", "media"].includes(c.target),
  );
  if (!myDirt) return { ok: false, message: "缺少交易筹码。" };

  consumeLeverage(s, myDirt.id);
  const removedCoachDirt = r.dirt.shift();
  const pf = s.director?.v35?.persistentFlops;
  if (removedCoachDirt && Array.isArray(pf) && pf.length) {
    s.director.v35.persistentFlops = pf.filter(
      (f) => `世纪水货·${f.playerName}` !== removedCoachDirt.title,
    );
  }
  r.heat = 0;
  r.truceCountSeason = r.truceUsedSeason === s.season ? (r.truceCountSeason || 1) + 1 : 1;
  r.truceUsedSeason = s.season;
  r.truceUntilTurn = absTurn(s) + 2;
  r.nextIntent = null;
  r.armedTrap = null;
  delete r.sabotagedPid;
  const pactBonus = typeof hasPerk === "function" && hasPerk(s, "press_pact") ? 8 : 0;
  s.coach.relation = clamp(s.coach.relation + 15 + pactBonus, 0, 100);
  s.coach.power = clamp(s.coach.power - 6, 0, 100);
  s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
  const msg = `闭门密约达成！你与 ${s.coach.name} 各自销毁【${myDirt.title}】与【${removedCoachDirt?.title || "黑料"}】，警觉清零、关系 +15、休战 2 回合合力冲战绩！`;
  addNews(s, "coach", "闭门密约", "将帅双向毁证休战", msg, "good");
  if (typeof remember === "function") remember(s, msg, null, "决策");
  syncDominion(s);
  return { ok: true, message: msg };
}

function tickRivalCoachRound(s, externalOverride?: Partial<CoachMoveResult> | null) {
  if (!s.coach || s.gameOver || s.round < 3 || s.round >= 12 || footballWorld(s)?.unemployed)
    return null;
  const r = ensureRival(s);
  const curTurn = absTurn(s);

  // 未被测试强制指定动作时，检查休战与禁言状态
  if (!externalOverride) {
    if ((r.truceUntilTurn || 0) >= curTurn) {
      r.armedTrap = null;
      r.lastMove = {
        move: "quiet",
        round: s.round,
        season: s.season,
        coachName: s.coach.name,
        persona: coachPersonaOf(s.coach).id,
        headline: "密约休战期 · 暂息干戈",
        detail: `${s.coach.name} 遵守闭门密约，本回合专注带队未发动政治反制。`,
        tone: "info",
      };
      if ((r.truceUntilTurn || 0) === curTurn) planNextCoachIntent(s);
      return r.lastMove;
    }
    if ((r.frozenUntilTurn || 0) >= curTurn) {
      r.armedTrap = null;
      r.lastMove = {
        move: "quiet",
        round: s.round,
        season: s.season,
        coachName: s.coach.name,
        persona: coachPersonaOf(s.coach).id,
        headline: "把柄震慑生效 · 主帅按兵不动",
        detail: `受你亮牌敲打威慑，${s.coach.name} 本回合被迫收手不敢轻举妄动。`,
        tone: "info",
      };
      if ((r.frozenUntilTurn || 0) === curTurn) planNextCoachIntent(s);
      return r.lastMove;
    }
  }

  // 模拟经营降噪：未触发高冲突阈值且玩家未布设陷阱时，主帅默认专注竞技训练，不每回合强塞权谋反制。
  if (!externalOverride && !r.armedTrap && !isHighConflictCoach(s)) {
    r.lastMove = {
      move: "quiet",
      round: s.round,
      season: s.season,
      coachName: s.coach.name,
      persona: coachPersonaOf(s.coach).id,
      headline: "教练组专注备战",
      detail: `${s.coach.name} 与管理层关系平稳，本回合专注于技战术演练与更衣室带队。`,
      tone: "info",
    };
    r.nextIntent = null;
    return r.lastMove;
  }

  const move = decideCoachMove(s, externalOverride);
  const trap = r.armedTrap;
  r.armedTrap = null;

  // 设伏反制结算：支持识破烟雾弹假动作；被假征兆骗空则警觉反升。
  const domain = moveDomainOf(move);
  const intentThisRound = r.nextIntent?.forRound === s.round ? r.nextIntent : null;
  const isFeintHit = !!(
    trap &&
    intentThisRound?.isFeint &&
    intentThisRound.trueDomain &&
    trap.domain === intentThisRound.trueDomain
  );
  const isFeintBaited = !!(
    trap &&
    intentThisRound?.isFeint &&
    intentThisRound.trueDomain &&
    trap.domain === intentThisRound.domain &&
    trap.domain !== intentThisRound.trueDomain
  );
  const normalHit = !!(
    trap &&
    !intentThisRound?.isFeint &&
    domain &&
    (trap.domain === domain ||
      (intentThisRound && intentThisRound.domain === trap.domain))
  );
  if (trap && (isFeintHit || normalHit)) {
    const tMeta = TRAP_DOMAINS[trap.domain];
    const extraDrop =
      (typeof hasPerk === "function" && hasPerk(s, "press_mole") ? 4 : 0) +
      (isFeintHit ? 4 : 0);
    s.coach.power = clamp(s.coach.power - (10 + extraDrop), 0, 100);
    r.heat = clamp(r.heat - 8, 0, 100);
    r.trapIntercepts = (r.trapIntercepts || 0) + 1;
    r.lastTrapDomain = trap.domain;
    let burnedNote = "";
    if (typeof hasPerk === "function" && hasPerk(s, "press_burn_dirt") && r.dirt.length > 0) {
      const burned = r.dirt.shift();
      burnedNote = `；天赋【窃密反噬】顺手撕毁了对手攥着的「${burned?.title || "黑料"}」`;
    }
    const grant = grantLeverage(s, tMeta.rewardCode, {
      actorId: s.coach.coach_id,
      strength: 3,
      summary: `凭借「${tMeta.name}」精准预判并截断 ${s.coach.name} 的「${move.headline}」，人赃并获！`,
      silent: true,
    });
    const intercepted: CoachMoveResult = {
      move: "quiet",
      round: s.round,
      season: s.season,
      coachName: s.coach.name,
      persona: move.persona,
      headline: `设伏大捷！${tMeta.name}精准截断主帅阴招`,
      detail: `你提前布控识破 ${s.coach.name} 动向，行动被当场打断：主帅话语权 −${10 + extraDrop}，缴获 3★【${grant.card?.title || "重磅把柄"}】${burnedNote}！`,
      tone: "info",
    };
    r.lastMove = intercepted;
    addNews(s, "coach", "设伏反杀", intercepted.headline, intercepted.detail, "good");
    pushTurnRecap(s, `设伏命中！截断 ${s.coach.name} 行动，话语权 −${10 + extraDrop} 并缴获筹码`);
    if (typeof recordCausalEcho === "function") {
      recordCausalEcho(s, {
        originSeason: s.season,
        originRound: trap.setRound,
        originLabel: `提前部署【${tMeta.name}】设伏`,
        outcomeTitle: `精准截杀 ${s.coach.name} 阴招`,
        impactText: `主帅权 −${10 + extraDrop} · 缴获 3★【${grant.card?.title || "把柄"}】`,
        tone: "good",
      });
    }
    if (typeof recordHighlightMoment === "function") {
      recordHighlightMoment(s, {
        kind: "impeach",
        kicker: "欧洲足球报 · 权谋号外",
        headline: `请君入瓮！总监设伏截杀 ${s.coach.name}`,
        subline: `${tMeta.name}当场收网 ｜ 缴获 3★【${grant.card?.title || "把柄"}】`,
        metrics: [
          `主帅话语权：直降至 ${Math.round(s.coach.power)}`,
          `截获把柄：3★ ${grant.card?.title || "实锤"}`,
          `当前支持席位：${hearingVotesFor(previewBoardSeats(s))}/5 票`,
          `对手警觉度：${r.heat}/100`,
        ],
        quote: intercepted.detail,
        fanQuote: `主帅刚想搞小动作就被总监逮个正着，这波权谋段位差了三个档次！`,
        tone: "rose",
      });
    }
    syncDominion(s);
    planNextCoachIntent(s);
    return intercepted;
  }

  const executed = executeCoachMove(s, move);
  if (trap && isFeintBaited) {
    r.heat = clamp(r.heat + 8, 0, 100);
    const baitMsg = `虚晃一枪！${s.coach.name} 故意放出假征兆骗你把防线押在「${trap.label}」，趁机避开布控反手出招（警觉 +8）！`;
    addNews(s, "coach", "心理博弈", `中计：${s.coach.name} 烟雾弹得手`, baitMsg, "warn");
    pushTurnRecap(s, `设伏中计！${s.coach.name} 释放假征兆避开「${trap.label}」（警觉 +8）`);
    if (typeof recordCausalEcho === "function") {
      recordCausalEcho(s, {
        originSeason: s.season,
        originRound: trap.setRound,
        originLabel: `轻信征兆布控【${trap.label}】`,
        outcomeTitle: `${s.coach.name} 假动作虚晃成功`,
        impactText: `防线扑空 · 主帅警觉 +8`,
        tone: "warn",
      });
    }
  } else if (trap && move.move !== "quiet") {
    r.heat = clamp(r.heat - 5, 0, 100);
    pushTurnRecap(s, `「${trap.label}」未撞上对手主攻方向（警觉略降 −5）`);
  }
  planNextCoachIntent(s);
  return executed;
}

/* ---------- 断点 B：主帅「用人使绊（sabotage_signing）」3 选 1 专属破局 ---------- */
function sabotagedPlayer(s) {
  const pid = s.director?.rival?.sabotagedPid;
  if (!pid || !s.coach || (s.coach.relation || 0) >= 68) return null;
  return findPlayer(s, pid) || null;
}

function resolveSabotage(
  s,
  mode: "card" | "board" | "media",
  cardId?: string,
) {
  const rv = ensureRival(s);
  const p = sabotagedPlayer(s);
  if (!p) return { ok: false, message: "当前没有遭主帅刻意雪藏的新援。" };

  if (mode === "card") {
    const cards = ensureLeverage(s).cards;
    const pick = cardId
      ? cards.find(
          (c) =>
            c.id === cardId &&
            (c.code === "favor_coach_owe" || c.code === "favor_locker_owe"),
        )
      : cards.find(
          (c) => c.code === "favor_coach_owe" || c.code === "favor_locker_owe",
        );
    if (!pick)
      return {
        ok: false,
        message: "需要持有【主帅投名状】或【更衣室誓言】方可无损强制解禁。",
      };
    consumeLeverage(s, pick.id);
    delete rv.sabotagedPid;
    s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
    const msg = `你动用【${pick.title}】迫使 ${s.coach.name} 撤销针对 ${p.name} 的雪藏，新援重回首发竞争（更衣室 +4）！`;
    addNews(s, "coach", "破局解禁", `亮牌解禁 ${p.name}`, msg, "good");
    return { ok: true, message: msg };
  }

  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;

  if (mode === "board") {
    delete rv.sabotagedPid;
    s.trust = clamp(s.trust - 4, 0, 100);
    s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
    const msg = `你请动主席直接下达用人指示，${s.coach.name} 被迫解禁 ${p.name}（老板信任 −4，主帅关系 −8）。`;
    addNews(s, "board", "主席施压", `强令解禁 ${p.name}`, msg, "warn");
    syncDominion(s);
    checkFailures(s);
    return { ok: true, message: msg };
  }

  // media：公关反咬主帅浪费俱乐部引援资产，顺手销毁主帅手里那张 c_flop 水货黑料！
  delete rv.sabotagedPid;
  s.coach.power = clamp(s.coach.power - 6, 0, 100);
  s.coach.relation = clamp(s.coach.relation - 10, 0, 100);
  const flopIdx = rv.dirt.findIndex((d) => d.code === "c_flop");
  let clearedText = "";
  if (flopIdx >= 0) {
    const [removed] = rv.dirt.splice(flopIdx, 1);
    clearedText = `，并当众拆穿销毁了主帅准备好的【${removed.title}】`;
  }
  const msg = `公关团队放风披露“主帅刻意冷落高价新援 ${p.name} 浪费俱乐部资产”，${s.coach.name} 被迫让步解禁（话语权 −6，关系 −10${clearedText}）！`;
  addNews(s, "coach", "舆论反咬", `公关解禁 ${p.name}`, msg, "good");
  syncDominion(s);
  return { ok: true, message: msg };
}

/* ---------- 三方合纵 ①：总监主动游说 5 席董事会票仓（与主帅抢票） ---------- */
const SEAT_LOBBY_META: Record<
  HearingSeatId,
  { name: string; action: string; desc: string }
> = {
  owner: {
    name: "俱乐部主席",
    action: "闭门战略汇报",
    desc: "向主席汇报建队进展，拉拢主席席（+1 偏向，信任 +1）",
  },
  finance: {
    name: "财务股东代表",
    action: "账本合规吹风",
    desc: "展示薪资管控与转会增值，拉拢财务席（+1 偏向）",
  },
  fans: {
    name: "看台球迷代表",
    action: "球迷代表座谈",
    desc: "倾听北看台诉求、承诺青训与战意，拉拢看台席（+1 偏向，球迷 +2）",
  },
  locker: {
    name: "更衣室队长团",
    action: "私宴老队长",
    desc: "稳住队长与更衣室核心，拉拢队长席（+1 偏向，氛围 +2）",
  },
  elder: {
    name: "体育元老委员",
    action: "拜访俱乐部元老",
    desc: "共话现代总监制传统，拉拢体育元老席（+1 偏向）",
  },
};

function apLobbySeat(s, seatId: HearingSeatId) {
  if (!SEAT_LOBBY_META[seatId]) return { ok: false, message: "未知董事会席位。" };
  if (s.gameOver || s.round >= 12)
    return { ok: false, message: "当前阶段无法进行庭前游说。" };
  if (s.apUsesThisRound?.lobby_seat)
    return { ok: false, message: "本回合已游说 1 个董事会席位，下回合可继续抢票。" };
  const rv = ensureRival(s);
  rv.lobbyCounts ??= {};
  if ((rv.lobbyCounts[seatId] || 0) >= 2)
    return {
      ok: false,
      message: `本赛季对「${SEAT_LOBBY_META[seatId].name}」游说次数已达上限（2 次）。`,
    };
  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;

  s.apUsesThisRound.lobby_seat = true;
  rv.lobbyCounts[seatId] = (rv.lobbyCounts[seatId] || 0) + 1;
  rv.seatBias[seatId] = clamp((rv.seatBias[seatId] || 0) + 1, -2, 2);
  if (seatId === "owner") s.trust = clamp(s.trust + 1, 0, 100);
  else if (seatId === "locker") s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
  else if (seatId === "fans")
    adjustFanSupport(s, 2, "游说球迷代表");

  const meta = SEAT_LOBBY_META[seatId];
  const msg = `「${meta.action}」奏效！成功拉拢【${meta.name}】倒向总监阵营（当前席位偏移 ${rv.seatBias[seatId] >= 0 ? "+" : ""}${rv.seatBias[seatId]}，−1 AP）。`;
  recordClubNews(s, "管理", "board", "庭前拉票", `游说 ${meta.name}`, msg, "good");
  return { ok: true, seatId, bias: rv.seatBias[seatId], message: msg };
}

function previewBoardSeats(s): HearingSeat[] {
  if (typeof initBoardSeats === "function") return initBoardSeats(s, "annual");
  return [];
}

/* ---------- 断点 C：旧主复仇德比（grudgeClub 跨队恩怨闭环） ---------- */
function checkGrudgeMatch(s) {
  const grudge = s.career?.director?.grudgeClub;
  if (
    !grudge ||
    grudge.clubId === s.clubId ||
    grudge.settledSeason === s.season ||
    !s.lastWindow ||
    s.lastWindow.round !== s.round
  ) {
    return null;
  }
  const clubDefGrudge = CLUB_BY_ID[grudge.clubId];
  const shortName =
    CLUB_STYLE[grudge.clubId]?.short ||
    clubDefGrudge?.display_name ||
    grudge.clubName;
  const hit = (s.lastWindow.results || []).find(
    (r) =>
      r.opponent === grudge.clubName ||
      r.oppShort === shortName ||
      (r.homeId && r.homeId === grudge.clubId) ||
      (r.awayId && r.awayId === grudge.clubId),
  );
  if (!hit) return null;

  grudge.settledSeason = s.season;
  if (hit.result === "W") {
    s.career.reputation = clamp((s.career.reputation || 60) + 5, 0, 100);
    s.trust = clamp(s.trust + 4, 0, 100);
    if (typeof shiftFanMood === "function")
      shiftFanMood(s, 1, `复仇老东家 ${grudge.clubName}`);
    const text = `复仇德比大捷！你带领 ${s.clubName} ${hit.gf}–${hit.ga} 力克曾罢免你的旧主 ${grudge.clubName}，赛后《欧洲足球报》头版盛赞完美打脸（声望 +5，信任 +4）！`;
    addNews(s, "board", "旧主复仇", `复仇 ${grudge.clubName} 成功！`, text, "good");
    if (Array.isArray(s.career.milestones)) {
      s.career.milestones.push({
        season: s.season,
        club: s.clubName,
        type: "revenge",
        text: `S${s.season} 率 ${s.clubName} 复仇击败旧主 ${grudge.clubName}`,
      });
    }
    if (typeof pushFanComment === "function") {
      pushFanComment(
        s,
        "@北看台老球迷",
        `当初 ${grudge.clubName} 董事会把总监扫地出门，今天被人家带新东家亲手教做人！`,
        "boomerang",
        "复仇打脸",
      );
    }
    return { result: "W", text };
  }
  if (hit.result === "L") {
    s.trust = clamp(s.trust - 2, 0, 100);
    const text = `复仇德比受挫：${s.clubName} ${hit.gf}–${hit.ga} 负于旧主 ${grudge.clubName}，对手球迷看台嘲讽旧帅旧事（信任 −2）。`;
    addNews(s, "board", "旧主恩怨", `不敌旧主 ${grudge.clubName}`, text, "warn");
    return { result: "L", text };
  }
  const text = `复仇德比握手言和（${hit.gf}–${hit.ga} 战平旧主 ${grudge.clubName}），恩怨留待下次交锋再算！`;
  addNews(s, "board", "旧主恩怨", `战平旧主 ${grudge.clubName}`, text, "info");
  return { result: "D", text };
}

/* ---------- 跨季宿敌网（Nemesis）：旧帅 / 贱卖旧将 / 决裂经纪人跨季回旋镖 ---------- */
interface NemesisEntry {
  id: string;
  kind: "coach" | "player" | "agent";
  name: string;
  reason: string;
  originClubId: string;
  originClubName: string;
  season: number;
  heat: 1 | 2 | 3;
  settledSeason?: number;
}

const NEMESIS_CAP = 6;

function ensureNemeses(s): NemesisEntry[] {
  const d = s?.career?.director;
  if (!d) return [];
  if (!Array.isArray(d.nemeses)) d.nemeses = [];
  return d.nemeses;
}

function registerNemesis(
  s,
  entry: {
    kind: NemesisEntry["kind"];
    name: string;
    reason: string;
    heat?: 1 | 2 | 3;
  },
): NemesisEntry | null {
  if (!entry?.name || !s?.career?.director) return null;
  const list = ensureNemeses(s);
  const dup = list.find((n) => n.kind === entry.kind && n.name === entry.name);
  if (dup) {
    dup.heat = Math.min(3, dup.heat + 1) as 1 | 2 | 3;
    dup.reason = entry.reason;
    dup.season = s.season;
    dup.originClubId = s.clubId;
    dup.originClubName = s.clubName;
    delete dup.settledSeason;
    return dup;
  }
  const item: NemesisEntry = {
    id: `nem_${entry.kind}_s${s.season}_${list.length + 1}`,
    kind: entry.kind,
    name: entry.name,
    reason: entry.reason,
    originClubId: s.clubId,
    originClubName: s.clubName,
    season: s.season,
    heat: entry.heat || 1,
  };
  list.push(item);
  if (list.length > NEMESIS_CAP) {
    list.sort((a, b) => a.heat - b.heat || a.season - b.season);
    list.shift();
  }
  return item;
}

function listNemeses(s): NemesisEntry[] {
  return [...ensureNemeses(s)].sort(
    (a, b) => b.heat - a.heat || b.season - a.season,
  );
}

function checkNemesisRound(s) {
  if (s.gameOver || s.round < 3 || s.round > 11 || footballWorld(s)?.unemployed)
    return null;
  const list = ensureNemeses(s);
  const candidate = list.find(
    (n) => n.season < s.season && n.settledSeason !== s.season,
  );
  if (!candidate) return null;
  // 按确定性节奏分散触发，避免同回合多条宿敌轰炸。
  if (s.round !== 4 && s.round !== 7 && s.round !== 10) return null;
  candidate.settledSeason = s.season;

  let title = "";
  let text = "";
  if (candidate.kind === "coach") {
    title = `宿敌旧帅隔空炮轰：${candidate.name}`;
    text = `曾在 ${candidate.originClubName} 与你决裂的主帅 ${candidate.name}（${candidate.reason}）公开质疑你的用人与更衣室掌控，看板信任小幅承压（信任 −${candidate.heat >= 2 ? 2 : 1}）。`;
    s.trust = clamp(s.trust - (candidate.heat >= 2 ? 2 : 1), 0, 100);
  } else if (candidate.kind === "player") {
    title = `旧将隔空开炮：${candidate.name}`;
    text = `当年被你送走的 ${candidate.name}（${candidate.reason}）在采访中暗讽老东家目光短浅，引发北看台议论（更衣室 −2）。`;
    s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
  } else {
    title = `宿敌经纪人放风阻击：${candidate.name}`;
    text = `曾与你结怨的经纪人 ${candidate.name}（${candidate.reason}）向媒体散布对你不利的谈判风声，对手警觉度略有上升。`;
    addCoachHeat(s, 6);
  }
  addNews(s, "board", "跨季宿敌", title, text, "warn");
  if (typeof pushFanComment === "function") {
    pushFanComment(
      s,
      "@足坛观察者",
      `恩怨真是轮回：当年 S${candidate.season} 的「${candidate.name} · ${candidate.reason}」，这赛季又被翻出来了。`,
      "boomerang",
      "宿敌回响",
    );
  }
  if (typeof recordCausalEcho === "function") {
    recordCausalEcho(s, {
      originSeason: candidate.season,
      originRound: 1,
      originLabel: `S${candidate.season} ${candidate.originClubName} · ${candidate.reason}`,
      outcomeTitle: title,
      impactText: `跨季宿敌回旋镖（怨恨 Lv.${candidate.heat}）`,
      tone: "warn",
    });
  }
  return { nemesis: candidate, title, text };
}
