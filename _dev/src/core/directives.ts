/* ============================================================
 * 足球总监模拟器 v4.0 · 玩法拓展模块（directives.ts）
 * 1) 赛段备战指令 & 焦点战赌局（0 AP · 每赛段前 4 选 1，将球场赛果焊死进权力账本）
 * 2) 关键节点 2 问新闻发布会（0 AP 可选快节奏博弈，发言接入球迷回旋镖与长期记忆）
 * ============================================================ */

type DirectiveId = "bonus" | "youth_push" | "derby_bet" | "rotate_safe";

interface DirectiveSpec {
  id: DirectiveId;
  name: string;
  short: string;
  costM: number;
  proTag: string;
  conTag: string;
  tip: string;
}

interface DirectiveResult {
  round: number;
  id: DirectiveId;
  name: string;
  tone: "good" | "warn" | "bad" | "info";
  summary: string;
  marquee?: {
    round: number;
    opp: string;
    score: string;
    result: "W" | "D" | "L";
  };
}

interface PressOption {
  id: string;
  style: "blame" | "shield" | "spin" | "card";
  label: string;
  pills: { text: string; tone: "good" | "bad" | "amber" | "royal" }[];
  cardId?: string;
  apply: {
    trust?: number;
    relation?: number;
    power?: number;
    locker?: number;
    fans?: number;
    heat?: number;
    seat?: HearingSeatId;
    seatDelta?: number;
    grantCard?: string;
    fanQuote: string;
    mediaLine?: string;
    fanTag: string;
    outcome: string;
  };
}

interface PressQuestion {
  id: string;
  reporter: string;
  prompt: string;
  options: PressOption[];
}

interface PressConferenceState {
  id: string;
  season: number;
  round: number;
  title: string;
  reasonTag: string;
  active: boolean;
  step: number;
  questions: PressQuestion[];
  log: { q: string; choice: string; outcome: string }[];
}

interface MarqueeBeat {
  minute: number;
  tag: string;
  text: string;
  tone: "good" | "bad" | "warn" | "info";
  scoreFor: number;
  scoreAgainst: number;
}

type MarqueeInterveneId = "blame_coach" | "bonus_push" | "pr_shield";

interface MarqueeTickerState {
  id: string;
  season: number;
  round: number;
  matchRound: number;
  isHome: boolean;
  opponentName: string;
  finalFor: number;
  finalAgainst: number;
  result: "W" | "D" | "L";
  label: string;
  heroName: string;
  beats: MarqueeBeat[];
  stage: number; // 0..3 (0=15', 1=45' halftime, 2=72', 3=89' full time)
  intervened: MarqueeInterveneId | null;
  interveneNote: string | null;
  dismissed: boolean;
}

interface CausalEcho {
  id: string;
  season: number;
  round: number;
  originSeason: number;
  originRound: number;
  originLabel: string;
  outcomeTitle: string;
  impactText: string;
  tone: "good" | "bad" | "warn" | "info";
}

interface HighlightMoment {
  id: string;
  kind: "signing" | "impeach" | "profit" | "milestone";
  season: number;
  round: number;
  kicker: string;
  headline: string;
  subline: string;
  metrics: string[];
  quote: string;
  fanQuote: string;
  tone: "emerald" | "rose" | "amber" | "navy";
}

interface V40State {
  season: number;
  directive: { id: DirectiveId; forRound: number } | null;
  lastDirectiveResult: DirectiveResult | null;
  press: PressConferenceState | null;
  pressRounds: number[];
  askedPressTopics: string[];
  askedPressPlayers: string[];
  lastPressResult?: {
    round: number;
    title: string;
    summary: string;
    mode: "answered" | "dismissed";
  };
  factionStances: Record<string, "director" | "neutral" | "coach">;
  factionActRound: number;
  marqueeTicker: MarqueeTickerState | null;
  causalEchoes: CausalEcho[];
  highlights: HighlightMoment[];
  ftueDismissed: boolean;
}

const DIRECTIVES_CATALOG: DirectiveSpec[] = [
  {
    id: "bonus",
    name: "赢球重奖",
    short: "重奖冲分",
    costM: 1.5,
    proTag: "战力+2.5 · 更衣室+3",
    conTag: "€1.5M · 胜率<50%财务不满",
    tip: "开出 €1.5M 赛段赢球奖激血性；若赛段胜率低于一半，财务股东会质疑挥霍。",
  },
  {
    id: "youth_push",
    name: "强制推新",
    short: "力推新星",
    costM: 0,
    proTag: "U22/新援成长+1 · 看台+3",
    conTag: "战力-1.5 · 关系-3",
    tip: "指令教练组给年轻球员或本季新援更多机会，打破雪藏并讨好美资/会员老板与看台。",
  },
  {
    id: "derby_bet",
    name: "死磕焦点战",
    short: "焦点豪赌",
    costM: 0,
    proTag: "赢:信任+5+舆论把柄",
    conTag: "输:主帅权+6·看台降",
    tip: "高调押注本赛段头号强强对话：赢球通吃信任、看台与舆论定调权；输球反被主帅借题发难。",
  },
  {
    id: "rotate_safe",
    name: "轮换保健康",
    short: "稳健轮换",
    costM: 0,
    proTag: "体能损减半 · 伤病-65%",
    conTag: "无额外战力加成",
    tip: "压缩负荷保护核心健康，最适合圣诞魔鬼赛程或双线密集期稳盘。",
  },
];

function freshV40State(season: number): V40State {
  return {
    season,
    directive: null,
    lastDirectiveResult: null,
    press: null,
    pressRounds: [],
    askedPressTopics: [],
    askedPressPlayers: [],
    factionStances: {
      主帅嫡系: "coach",
      青训实干派: "neutral",
      高薪大牌派: "neutral",
    },
    factionActRound: 0,
    marqueeTicker: null,
    causalEchoes: [],
    highlights: [],
    ftueDismissed: false,
  };
}

function ensureV40(s): V40State {
  ensureDirector(s);
  let v: V40State = s.director.v40;
  if (!v || typeof v !== "object") {
    v = s.director.v40 = freshV40State(s.season || 1);
  }
  if (v.season !== s.season) {
    const keepFtue = !!v.ftueDismissed || (s.season || 1) > 1;
    const prevHighlights = Array.isArray(v.highlights) ? v.highlights.slice(0, 6) : [];
    const prevEchoes = Array.isArray(v.causalEchoes) ? v.causalEchoes.slice(0, 6) : [];
    v = s.director.v40 = freshV40State(s.season || 1);
    v.ftueDismissed = keepFtue;
    v.highlights = prevHighlights;
    v.causalEchoes = prevEchoes;
  }
  if (!Array.isArray(v.pressRounds)) v.pressRounds = [];
  v.askedPressTopics ??= [];
  v.askedPressPlayers ??= [];
  if (!Array.isArray(v.causalEchoes)) v.causalEchoes = [];
  if (!Array.isArray(v.highlights)) v.highlights = [];
  if (v.marqueeTicker === undefined) v.marqueeTicker = null;
  if (v.ftueDismissed === undefined) v.ftueDismissed = (s.season || 1) > 1;
  if (!v.factionStances || typeof v.factionStances !== "object") {
    v.factionStances = {
      主帅嫡系: "coach",
      青训实干派: "neutral",
      高薪大牌派: "neutral",
    };
  }
  return v;
}

function resetV40ForNewSeason(s) {
  ensureDirector(s);
  const old = s.director.v40;
  const fresh = freshV40State(s.season || 1);
  fresh.ftueDismissed = true;
  if (old && Array.isArray(old.highlights)) {
    fresh.highlights = old.highlights.slice(0, 8);
  }
  if (old && Array.isArray(old.causalEchoes)) {
    fresh.causalEchoes = old.causalEchoes.slice(0, 6);
  }
  s.director.v40 = fresh;
}

/* ============================================================
 * 一、赛段备战指令（0 AP · T04/T05/T06/T08/T09/T10 可选）
 * ============================================================ */

function nextMatchDirectiveRound(s): number | null {
  if (!s || s.gameOver || s.round >= 11 || footballWorld(s)?.unemployed)
    return null;
  const nextRd = s.round + 1;
  const nextInfo = ROUND_INFO[nextRd];
  if (nextInfo && nextInfo.matches) return nextRd;
  return null;
}

function activeDirectiveForNext(s): DirectiveSpec | null {
  const forRound = nextMatchDirectiveRound(s);
  if (!forRound) return null;
  const v = ensureV40(s);
  if (!v.directive || v.directive.forRound !== forRound) return null;
  return DIRECTIVES_CATALOG.find((d) => d.id === v.directive.id) || null;
}

function selectMatchDirective(s, id: DirectiveId | null) {
  const forRound = nextMatchDirectiveRound(s);
  if (!forRound)
    return { ok: false, message: "下回合无联赛赛程，无需下达赛段指令。" };
  const v = ensureV40(s);
  if (!id) {
    v.directive = null;
    return { ok: true, message: "已取消下赛段备战指令（按常规备战）。" };
  }
  const spec = DIRECTIVES_CATALOG.find((d) => d.id === id);
  if (!spec) return { ok: false, message: "未知赛段指令。" };
  if (spec.costM > 0 && usableCash(s) + 0.001 < spec.costM) {
    return {
      ok: false,
      message: `可用资金不足 €${spec.costM}M，无法下达「${spec.name}」。`,
    };
  }
  v.directive = { id: spec.id, forRound };
  return {
    ok: true,
    directive: spec,
    message: `已为 T${String(forRound).padStart(2, "0")} 赛段定调「${spec.name}」（推进时生效 · 0 AP）。`,
  };
}

// 在 simulateWindow 计算战力与体能前调用，返回当次赛段修正参数。
function consumeDirectiveModifiers(s): {
  spec: DirectiveSpec | null;
  powerDelta: number;
  fatigueMult: number;
  injuryMult: number;
} {
  const v = ensureV40(s);
  if (!v.directive || v.directive.forRound !== s.round) {
    return { spec: null, powerDelta: 0, fatigueMult: 1, injuryMult: 1 };
  }
  const spec =
    DIRECTIVES_CATALOG.find((d) => d.id === v.directive.id) || null;
  v.directive = null;
  if (!spec) {
    return { spec: null, powerDelta: 0, fatigueMult: 1, injuryMult: 1 };
  }
  if (spec.id === "bonus") {
    if (usableCash(s) + 0.001 >= spec.costM) {
      s.cash = round1(s.cash - spec.costM);
      recordLedger(s, "赛段赢球重奖", -spec.costM);
      s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
      return { spec, powerDelta: 2.5, fatigueMult: 1, injuryMult: 1 };
    }
    return { spec: null, powerDelta: 0, fatigueMult: 1, injuryMult: 1 };
  }
  if (spec.id === "youth_push") {
    if (s.coach) s.coach.relation = clamp(s.coach.relation - 3, 0, 100);
    return { spec, powerDelta: -1.5, fatigueMult: 1, injuryMult: 1 };
  }
  if (spec.id === "rotate_safe") {
    return { spec, powerDelta: 0, fatigueMult: 0.5, injuryMult: 0.35 };
  }
  // derby_bet：战力不直接修改，赛后按焦点战高风险结算
  return { spec, powerDelta: 0.4, fatigueMult: 1, injuryMult: 1 };
}

function settleDirectiveAfterWindow(s, spec: DirectiveSpec | null, win: any) {
  if (!spec || !win || !Array.isArray(win.results) || !win.results.length)
    return null;
  const v = ensureV40(s);
  const total = win.results.length;
  const winRate = win.w / total;
  let res: DirectiveResult | null = null;

  if (spec.id === "bonus") {
    if (winRate >= 0.6) {
      s.trust = clamp(s.trust + 2, 0, 100);
      res = {
        round: s.round,
        id: spec.id,
        name: spec.name,
        tone: "good",
        summary: `重赏之下必有勇夫！本赛段 ${win.w}胜${win.d}平${win.l}负，董事会称赞激励到位（信任 +2）。`,
      };
    } else if (winRate < 0.5) {
      const rv = ensureRival(s);
      rv.seatBias.finance = clamp((rv.seatBias.finance || 0) - 1, -2, 2);
      res = {
        round: s.round,
        id: spec.id,
        name: spec.name,
        tone: "bad",
        summary: `€${spec.costM}M 赢球奖打了水漂（仅 ${win.w} 胜），财务股东席位对你的预算纪律产生不满！`,
      };
    } else {
      res = {
        round: s.round,
        id: spec.id,
        name: spec.name,
        tone: "info",
        summary: `赢球奖激发了拼劲，本赛段拿到 ${win.pts} 分平稳过关。`,
      };
    }
  } else if (spec.id === "youth_push") {
    const prospects = (s.squad || [])
      .filter(
        (p) =>
          !p.injuredRounds &&
          (p.age <= 22 ||
            (p.signedSeason === s.season && p.origin === "transfer")) &&
          (p.ability || 0) < (p.potential || p.ability || 0),
      )
      .sort((a, b) => (b.potential || 0) - (a.potential || 0))
      .slice(0, 2);
    const grownNames: string[] = [];
    for (const p of prospects) {
      p.ability = Math.min(p.potential || 99, (p.ability || 65) + 1);
      p.market_value_m = calcMarketValue(p);
      grownNames.push(p.name);
    }
    const rv = ensureRival(s);
    let freed = "";
    if (rv.sabotagedPid) {
      const sp = findPlayer(s, rv.sabotagedPid);
      delete rv.sabotagedPid;
      if (sp) freed = `，并顺势打破了对 ${sp.name} 的雪藏`;
    }
    const arch = ownerArchetypeId(s);
    if (arch === "smart_us" || arch === "member_club") {
      s.trust = clamp(s.trust + 2, 0, 100);
    }
    s.director.fans = clamp((s.director.fans ?? 60) + 3, 0, 100);
    res = {
      round: s.round,
      id: spec.id,
      name: spec.name,
      tone: "good",
      summary: `${grownNames.length ? `${grownNames.join("、")} 获得实战锤炼能力 +1` : "年轻梯队获得宝贵出场"}，看台好感 +3${freed}！`,
    };
  } else if (spec.id === "derby_bet") {
    // 选出本赛段最强对手或宿敌作为焦点战
    const teamsByPower = new Map<string, number>(
      (s.leagueTeams || []).map((t) => [t.name, Number(t.power || 70)]),
    );
    const marquee = win.results
      .slice()
      .sort(
        (a, b) =>
          (teamsByPower.get(b.opponent) || 70) -
          (teamsByPower.get(a.opponent) || 70),
      )[0];
    const mqInfo = {
      round: marquee.round,
      opp: marquee.oppShort || marquee.opponent,
      score: `${marquee.gf}-${marquee.ga}`,
      result: marquee.result as "W" | "D" | "L",
    };
    if (marquee.result === "W") {
      s.trust = clamp(s.trust + 5, 0, 100);
      shiftFanMood(s, 1, `焦点战力克 ${mqInfo.opp}`);
      grantLeverage(s, "dirt_press_wave", {
        summary: `赛前高调押注焦点战并在第 ${marquee.round} 轮 ${mqInfo.score} 斩落 ${mqInfo.opp}，彻底主导足坛舆论！`,
        silent: true,
      });
      res = {
        round: s.round,
        id: spec.id,
        name: spec.name,
        tone: "good",
        summary: `豪赌大胜！焦点战 ${mqInfo.score} 斩落 ${mqInfo.opp}：信任 +5、看台升档、白赚【舆论定调权】筹码！`,
        marquee: mqInfo,
      };
    } else if (marquee.result === "L") {
      if (s.coach) s.coach.power = clamp(s.coach.power + 6, 0, 100);
      s.director.fans = clamp((s.director.fans ?? 60) - 4, 0, 100);
      res = {
        round: s.round,
        id: spec.id,
        name: spec.name,
        tone: "bad",
        summary: `焦点战翻车（${mqInfo.score} 负于 ${mqInfo.opp}）！主帅趁机把赛前高调施压当作把柄，话语权 +6，看台 −4！`,
        marquee: mqInfo,
      };
    } else {
      s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
      res = {
        round: s.round,
        id: spec.id,
        name: spec.name,
        tone: "info",
        summary: `焦点战 ${mqInfo.score} 战平 ${mqInfo.opp}，全队顶住压力，更衣室稳定 +2。`,
        marquee: mqInfo,
      };
    }
  } else {
    res = {
      round: s.round,
      id: spec.id,
      name: spec.name,
      tone: "good",
      summary: `科学轮换大幅压低了负荷与拉伤风险，主力框架平稳度过本赛段。`,
    };
  }

  v.lastDirectiveResult = res;
  addNews(s, "team", "备战指令", `${spec.name} 结算`, res.summary, res.tone);
  return res;
}

/* ============================================================
 * 二、关键节点 2 问新闻发布会（0 AP 可选快节奏舆论博弈）
 * ============================================================ */

function buildPressConference(
  s,
  reasonTag: string,
  title: string,
): PressConferenceState {
  const coachName = s.coach?.name || "主教练";
  const rank = s.rank || playerRank(s) || 10;
  const target = s.board?.target_max_rank || 4;
  const v = ensureV40(s);
  const winter = s.round >= 9;
  const worstSign = s.squad
    .filter((p) => p.signedSeason === s.season && p.origin === "transfer" &&
      (!winter || p.signedWindow === s.season + "-winter") &&
      p.cost - p.market_value_m >= 3 && !v.askedPressPlayers.includes(personKey(p)))
    .sort(
      (a, b) =>
        (a.market_value_m - (a.cost || 0)) - (b.market_value_m - (b.cost || 0)),
    )[0];
  const prLv = s.staff?.pr?.level || 1;
  const dirtCard = listLeverage(s).find((c) => c.kind === "dirt");

  // 一场锁定两个不同主题。冬窗只追问冬窗引援，未选中的人不占去重名额。
  function pickTopic(pool: [string, string][]) {
    const [key, prompt] = pool.find(([id]) => id && !v.askedPressTopics.includes(id));
    v.askedPressTopics.push(key);
    return prompt;
  }
  const bigWin = s.lastWindow?.round === s.round && s.lastWindow.season === s.season
    ? s.lastWindow.results.find((g) => g.gf - g.ga >= 3) : null;
  const opening = pickTopic([
    [worstSign ? "sign:" + personKey(worstSign) : "", `${worstSign?.name} 的身价已低于签约成本，教练组和你该如何分担选人责任？`],
    [s.streak?.lossStreak >= 2 ? "loss" : "", `球队遭遇连败，目前第 ${rank} 名，你和${coachName}对调整方案有分歧吗？`],
    [bigWin ? "bigWin" : "", `球队以 ${bigWin?.gf} 比 ${bigWin?.ga} 大胜${bigWin?.opponent}，你怎么看主帅的用人和阵容磨合？`],
    [winter ? "sprint" : "", `冬窗结束，目前排名第 ${rank}。冲刺前 ${target} 名，教练组手里的阵容够用吗？`],
    ["control", `目前排在第 ${rank} 名，建队和用人该由你还是${coachName}拍板？`],
    ["squad", "球员的出场机会该如何分配，你会干预主帅的轮换吗？"],
    ["locker", "如何让更衣室相信你和主帅仍然目标一致？"],
  ]);
  if (worstSign) v.askedPressPlayers.push(personKey(worstSign));

  const q1: PressQuestion = {
    id: "q1",
    reporter: "《欧洲足球报》首席记者",
    prompt: opening,
    options: [
      {
        id: "q1_blame",
        style: "blame",
        label: "暗指教练组没用好现有阵容",
        pills: [
          { text: "信任+3", tone: "good" },
          { text: "主帅权-5", tone: "good" },
          { text: "关系-10", tone: "bad" },
          { text: "警觉+12", tone: "amber" },
        ],
        apply: {
          trust: 3,
          power: -5,
          relation: -10,
          heat: 12,
          fanQuote: `总监在发布会上直接点草 ${coachName} 的排兵布阵，火药味拉满！`,
          fanTag: "将帅暗战",
          outcome: `你公开将球踢给教练组：稳住了老板信任（+3）并削弱主帅话语权（−5），但 ${coachName} 关系骤降且警觉拉升！`,
        },
      },
      {
        id: "q1_shield",
        style: "shield",
        label: "公开力挺主帅、主动揽下全部压力",
        pills: [
          { text: "获【主帅投名状】", tone: "good" },
          { text: "关系+8", tone: "good" },
          { text: "信任-3", tone: "bad" },
        ],
        apply: {
          trust: -3,
          relation: 8,
          grantCard: "favor_coach_owe",
          fanQuote: `总监居然替 ${coachName} 挡了所有子弹，看这波是不是能换来更衣室团结。`,
          fanTag: "体面护帅",
          outcome: `你独自接下炮火替 ${coachName} 解围：关系 +8 并赚下【主帅投名状】人情牌，代价是老板微词（信任 −3）。`,
        },
      },
      {
        id: "q1_spin",
        style: "spin",
        label: prLv >= 2 ? "高星公关控场：用长期数据转移焦点" : "打太极强调俱乐部团结",
        pills:
          prLv >= 2
            ? [
                { text: "看台席+1", tone: "good" },
                { text: "球迷+3", tone: "good" },
              ]
            : [{ text: "更衣室+2", tone: "royal" }],
        apply:
          prLv >= 2
            ? {
                fans: 3,
                seat: "fans",
                seatDelta: 1,
                fanQuote: "公关稿写得滴水不漏，看台情绪瞬间被安抚住了。",
                fanTag: "公关控盘",
                outcome: "高星公关精准控场，不仅化解质疑，还拉拢了「看台球迷代表」席位！",
              }
            : {
                locker: 2,
                fanQuote: "总监全程官方套话滴水不漏，记者啥也没套出来。",
                fanTag: "太极大师",
                outcome: "你用滴水不漏的官话稳住了场面（更衣室 +2）。",
              },
      },
    ],
  };

  if (dirtCard) {
    q1.options.push({
      id: "q1_card",
      style: "card",
      cardId: dirtCard.id,
      label: `【亮牌带节奏】借「${dirtCard.title}」反客为主`,
      pills: [
        { text: "消耗把柄", tone: "amber" },
        { text: "主帅权-14", tone: "good" },
        { text: "看台+1", tone: "good" },
        { text: "信任+4", tone: "good" },
      ],
      apply: {
        trust: 4,
        power: -14,
        seat: "fans",
        seatDelta: 1,
        fans: 4,
        fanQuote: `爆了！总监在发布会甩出猛料，全网风向 180 度大反转！`,
        fanTag: "全场高能",
        outcome: `你顺势抛出【${dirtCard.title}】的风声，现场记者瞬间调转枪口：信任 +4、主帅话语权 −14、看台席转向支持！`,
      },
    });
  }

  const ffpTight = (s.ffpMargin || 0) < 10;
  // 赛后问题直接取本轮已结束的比赛，不允许文案改写比分或对手。
  const recentCup = [s.cupRun, s.domesticCupRun]
    .flatMap((run) => run?.nodes ?? [])
    .reverse()
    .find((game) => game.round === s.round && game.result);
  const opponentStory = s.director.worldBrief?.items.find((item) =>
    item.tag === "对手情报" && /新帅|连败|伤缺|连胜/.test(item.detail));
  const q2: PressQuestion = {
    id: "q2",
    reporter: "当地跟队名记",
    prompt: pickTopic([
      [opponentStory ? "rival:" + opponentStory.id : "",
        `下个对手${opponentStory?.title}的近况是「${opponentStory?.detail}」。俱乐部会如何应对？`],
      [fanSupport(s) < 45 ? "protest" : "", "看台上嘘声越来越响，你准备如何回应球迷的不满？"],
      [ffpTight ? "ffp" : "", `FFP 余量仅 €${round1(s.ffpMargin)}M，下阶段是否被迫清洗核心平衡账目？`],
      [recentCup ? "cup" : "", `本轮${recentCup?.label}对阵${recentCup?.opponent}，比分是 ${recentCup?.score}。这场比赛会改变俱乐部的投入计划吗？`],
      [winter ? "finish" : "", "冲刺阶段，董事会和看台对投入的期待不同，你会怎么取舍？"],
      ["youth", "接下来是继续引援冲名次，还是严控财政扶持青训？"],
      ["wages", "你会打破薪资结构留下骨干，还是为长期经营留出余地？"],
      ["fans", "面对看台对成绩的期待，你准备向球迷作出怎样的承诺？"],
    ]),
    options: [
      {
        id: "q2_fans",
        style: "spin",
        label: "向看台承诺绝不摆烂、全力捍卫荣誉",
        pills: [
          { text: "球迷+5", tone: "good" },
          { text: "更衣室+3", tone: "good" },
          { text: "财务略紧", tone: "amber" },
        ],
        apply: {
          fans: 5,
          locker: 3,
          fanQuote: "这话我爱听！总监起码还把我们北看台放在眼里！",
          fanTag: "看台沸腾",
          outcome: "你的强硬宣言点燃看台热情（球迷好感 +5，更衣室 +3）！",
        },
      },
      {
        id: "q2_board",
        style: "shield",
        label: "强调现代俱乐部财政健康第一、理性运营",
        pills: [
          { text: "财务席+1", tone: "good" },
          { text: "信任+3", tone: "good" },
          { text: "球迷-2", tone: "bad" },
        ],
        apply: {
          trust: 3,
          fans: -2,
          seat: "finance",
          seatDelta: 1,
          fanQuote: "又开始念财报经了，能不能多花钱买个能进球的前锋？",
          fanTag: "精打细算",
          outcome: "理性表态赢得资本方赞赏：信任 +3，拉拢「财务股东代表」席位（球迷微不满 −2）。",
        },
      },
      {
        id: "q2_wave",
        style: "blame",
        label: "画大饼造势：宣称已锁定下一批重磅计划",
        pills: [
          { text: "获【舆论定调权】", tone: "good" },
          { text: "声望+1", tone: "royal" },
        ],
        apply: {
          grantCard: "dirt_press_wave",
          fanQuote: "总监又放重磅烟雾弹了，坐等下个窗口验货，别回头打脸！",
          fanTag: "重磅预热",
          outcome: "你成功吊起全欧媒体胃口，顺手攒下【看台与媒体定调权】筹码（声望 +1）！",
        },
      },
    ],
  };

  return {
    id: `press_s${s.season}_r${s.round}`,
    season: s.season,
    round: s.round,
    title,
    reasonTag,
    active: true,
    step: 0,
    questions: [q1, q2],
    log: [],
  };
}

function maybeTriggerPressConference(s): PressConferenceState | null {
  if (!s || s.gameOver || s.round < 5 || s.round >= 12 || footballWorld(s)?.unemployed)
    return null;
  const v = ensureV40(s);
  // 上回合未答的发布会不堆积也不阻塞，自动关闭
  if (v.press && v.press.round < s.round) v.press = null;
  if (v.press?.active) return v.press;
  if (v.pressRounds.length >= 3) return null;
  const lastRd = v.pressRounds.at(-1) || 0;
  if (s.round - lastRd < 2) return null;

  let reasonTag = "";
  let title = "";
  if (s.round === 5) {
    reasonTag = "夏窗大考";
    title = "关窗首战后 · 媒体质询发布会";
  } else if ((s.streak?.lossStreak || 0) >= 2) {
    reasonTag = "连败危机";
    title = "连败风波 · 危机公关发布会";
  } else if (s.director?.v35?.envoy?.active) {
    reasonTag = "高层暗流";
    title = "顾问进驻传闻 · 媒体围堵发布会";
  } else if (s.coach && (s.coach.power || 0) >= 62) {
    reasonTag = "将帅博弈";
    title = "权力暗战 · 赛后焦点发布会";
  } else if (s.round === 9) {
    reasonTag = "冬窗冲刺";
    title = "下半程誓师 · 总监专题发布会";
  }
  if (!reasonTag) return null;

  v.pressRounds.push(s.round);
  v.press = buildPressConference(s, reasonTag, title);
  return v.press;
}

function answerPressConference(s, optionId: string) {
  const v = ensureV40(s);
  const pc = v.press;
  if (!pc || !pc.active)
    return { ok: false, message: "当前没有进行中的新闻发布会。" };
  const q = pc.questions[pc.step];
  if (!q) {
    pc.active = false;
    return { ok: false, message: "发布会已结束。" };
  }
  const opt = q.options.find((o) => o.id === optionId);
  if (!opt) return { ok: false, message: "无效回应选项。" };

  if (opt.cardId) {
    const consumed = consumeLeverage(s, opt.cardId);
    if (!consumed) return { ok: false, message: "对应筹码牌已不可用。" };
  }

  const ef = opt.apply;
  const hasSpinPerk = typeof hasPerk === "function" && hasPerk(s, "press_spin");
  const scalePos = (n?: number) => {
    if (!n) return 0;
    if (!hasSpinPerk) return n;
    return n > 0 ? Math.ceil(n * 1.35) : Math.trunc(n * 0.5);
  };
  if (ef.trust) s.trust = clamp(s.trust + scalePos(ef.trust), 0, 100);
  if (ef.locker) s.lockerRoom = clamp(s.lockerRoom + scalePos(ef.locker), 0, 100);
  if (ef.fans) s.director.fans = clamp((s.director.fans ?? 60) + scalePos(ef.fans), 0, 100);
  if (s.coach) {
    if (ef.relation)
      s.coach.relation = clamp(s.coach.relation + scalePos(ef.relation), 0, 100);
    if (ef.power) s.coach.power = clamp(s.coach.power + ef.power, 0, 100);
  }
  if (ef.heat && typeof addCoachHeat === "function") addCoachHeat(s, ef.heat);
  if (ef.seat && ef.seatDelta) {
    const rv = ensureRival(s);
    rv.seatBias[ef.seat] = clamp(
      (rv.seatBias[ef.seat] || 0) + ef.seatDelta,
      -2,
      2,
    );
  }
  if (ef.grantCard) {
    grantLeverage(s, ef.grantCard, {
      summary: `在「${pc.title}」的公开表态中收获政治筹码。`,
      silent: true,
    });
  }
  if (opt.id === "q2_wave" && s.career) {
    s.career.reputation = clamp((s.career.reputation || 60) + 1, 0, 100);
  }
  // 只发表玩家实际选中的回应，未选分支不能进入新闻。
  if (ef.mediaLine) addNews(s, "event", "发布会点评", opt.label, ef.mediaLine, "info");
  if (typeof pushFanComment === "function") {
    pushFanComment(
      s,
      "@新闻发布厅热评",
      ef.fanQuote,
      opt.style === "card" ? "boomerang" : "roast",
      ef.fanTag,
    );
  }
  if (typeof remember === "function") {
    remember(s, `发布会表态「${opt.label}」：${ef.outcome}`, null, "决策");
  }

  pc.log.push({ q: q.prompt, choice: opt.label, outcome: ef.outcome });
  pc.step += 1;
  if (pc.step >= pc.questions.length) {
    finishPress(v, pc, "answered");
    addNews(
      s,
      "board",
      "新闻发布会",
      `${pc.title} 结束`,
      pc.log.map((x) => `「${x.choice}」`).join(" → "),
      "info",
    );
  }
  syncDominion(s);
  checkFailures(s);
  return {
    ok: true,
    finished: !pc.active,
    message: ef.outcome,
  };
}

function finishPress(v: V40State, pc: PressConferenceState, mode: "answered" | "dismissed") {
  pc.active = false;
  v.lastPressResult = {
    round: pc.round,
    title: pc.title,
    mode,
    summary: pc.log.map((entry) => entry.outcome).join(" ") || "未产生额外影响",
  };
}

function dismissPressConference(s) {
  const v = ensureV40(s);
  if (v.press?.active) finishPress(v, v.press, "dismissed");
  return { ok: true, message: "已委派公关官代为应对本场发布会。" };
}

/* ============================================================
 * 三、焦点战 VIP 看台微播报 & 半场 0 AP 场边微干预（P0-1）
 * ============================================================ */

const MARQUEE_INTERVENTIONS: {
  id: MarqueeInterveneId;
  label: string;
  costTag: string;
  effectTag: string;
  tip: string;
}[] = [
  {
    id: "blame_coach",
    label: "短信主席甩锅战术",
    costTag: "0 AP",
    effectTag: "信任+3 · 主帅权−4",
    tip: "趁半场局势向主席暗讽临场调度保守，保住自己信任度并压低主帅话语权（关系−5）。",
  },
  {
    id: "bonus_push",
    label: "更衣室加码赢球奖",
    costTag: "€1M · 0 AP",
    effectTag: "更衣室+5 · 赢球声望+",
    tip: "半场托领队宣布赢球翻倍奖，瞬间拉满更衣室士气；若最终取胜额外收获信任与声望。",
  },
  {
    id: "pr_shield",
    label: "公关通稿护盘定调",
    costTag: "0 AP",
    effectTag: "关系+4 · 舆论护盾",
    tip: "授意公关部提前释放「重建期力挺教练组」通稿，安抚主帅并缓冲赛后看台质疑。",
  },
];

function buildMarqueeTicker(
  s,
  win: any,
  directiveSpec?: DirectiveSpec | null,
): MarqueeTickerState | null {
  if (!win || !Array.isArray(win.results) || !win.results.length) return null;
  const v = ensureV40(s);
  const scored = win.results.map((r: any, idx: number) => {
    const oppTeam = (s.leagueTeams || []).find(
      (t: any) => t.name === r.opp || t.id === r.oppId,
    );
    const oppRank = oppTeam ? (s.table?.[oppTeam.id]?.rank || 10) : 10;
    const isTop = oppRank <= 4;
    const isRival = !!(s.director?.relations?.[r.opp] <= -20);
    const margin = Math.abs((r.gf || 0) - (r.ga || 0));
    const drama =
      (directiveSpec?.id === "derby_bet" ? 30 : 0) +
      (isRival ? 24 : 0) +
      (isTop ? 16 : 0) +
      (s.round >= 9 ? 10 : 0) +
      (r.gf + r.ga >= 4 ? 12 : 0) +
      (margin === 1 ? 8 : 0) +
      idx;
    const label = isRival
      ? "死敌德比"
      : directiveSpec?.id === "derby_bet"
        ? "豪赌焦点战"
        : isTop
          ? "争冠/欧战 6 分战"
          : s.round >= 10
            ? "冲刺生死战"
            : "赛段焦点对决";
    return { r, drama, label };
  });
  scored.sort((a, b) => b.drama - a.drama);
  const pick = scored[0];
  if (!pick) return null;
  const r = pick.r;
  const gf = Number(r.gf || 0);
  const ga = Number(r.ga || 0);
  const isHome = r.home !== false;
  const hero =
    (typeof pickBestStar === "function" && pickBestStar(s)?.name) ||
    s.squad?.[0]?.name ||
    "球队核心";
  const coachName = s.coach?.name || "代理主帅";

  // 按最终比分严格递推 4 个时间节点的比分，保证终场与真实模拟赛果 100% 一致
  const q1F = gf >= 2 ? 1 : 0;
  const q1A = ga >= 2 ? 1 : 0;
  const htF = Math.min(gf, Math.ceil(gf * 0.5));
  const htA = Math.min(ga, Math.ceil(ga * 0.5));
  const m72F = Math.min(gf, Math.max(htF, gf - (r.res === "W" && gf > htF ? 1 : 0)));
  const m72A = Math.min(ga, Math.max(htA, ga - (r.res === "L" && ga > htA ? 1 : 0)));

  const beats: MarqueeBeat[] = [
    {
      minute: 15,
      tag: "开局试探",
      scoreFor: q1F,
      scoreAgainst: q1A,
      tone: q1F > q1A ? "good" : q1A > q1F ? "bad" : "info",
      text:
        q1F > q1A
          ? `${hero} 禁区前沿抢点得手！VIP 包厢爆发掌声，${s.clubName} 抢占先机。`
          : q1A > q1F
            ? `${r.opp} 闪电反击得手，主席在包厢皱眉看向场边的 ${coachName}。`
            : `双方中场绞杀激烈，${hero} 两次威胁直塞擦柱而出，火药味拉满。`,
    },
    {
      minute: 45,
      tag: "半场风云",
      scoreFor: htF,
      scoreAgainst: htA,
      tone: htF > htA ? "good" : htA > htF ? "bad" : "warn",
      text:
        htF > htA
          ? `半场哨响，${s.clubName} ${htF}–${htA} 领先！看台高唱队歌，此刻正是总监运筹帷幄的窗口。`
          : htA > htF
            ? `半场 ${htF}–${htA} 落后，北看台响起零星嘘声，手机屏幕亮起主席的追问短信…`
            : `半场 ${htF}–${htA} 僵持不下，主帅与对手教练在场边针锋相对，胜负悬于下半场。`,
    },
    {
      minute: 72,
      tag: "换人博弈",
      scoreFor: m72F,
      scoreAgainst: m72A,
      tone: m72F > m72A ? "good" : m72A > m72F ? "bad" : "warn",
      text:
        m72F > htF
          ? `${coachName} 调兵遣将立竿见影！${hero} 策动攻势破门，比分改写为 ${m72F}–${m72A}！`
          : m72A > htA
            ? `体能下滑露出破绽，${r.opp} 抓住定位球改写比分至 ${m72F}–${m72A}，包厢气氛骤冷。`
            : `第 72 分钟双方连续换人赌命，全场进入窒息攻防节奏。`,
    },
    {
      minute: 89,
      tag: r.res === "W" ? "终场绝杀/定音" : r.res === "D" ? "终场握手" : "终场饮恨",
      scoreFor: gf,
      scoreAgainst: ga,
      tone: r.res === "W" ? "good" : r.res === "D" ? "info" : "bad",
      text:
        r.res === "W"
          ? `终场哨响！${s.clubName} ${gf}–${ga} 力克 ${r.opp}！${gf > m72F ? `${hero} 尾声锁定胜局，` : ""}看台彻底沸腾！`
          : r.res === "D"
            ? `终场 ${gf}–${ga} 激战成和，双方各取 1 分，赛后舆论迅速发酵。`
            : `终场 ${gf}–${ga} 不敌 ${r.opp}，客队球迷喧宾夺主，更衣室通道一片死寂。`,
    },
  ];

  const ticker: MarqueeTickerState = {
    id: `mq_${s.season}_${s.round}_${r.round || win.to}`,
    season: s.season || 1,
    round: s.round,
    matchRound: r.round || win.to,
    isHome,
    opponentName: r.opp,
    finalFor: gf,
    finalAgainst: ga,
    result: r.res,
    label: pick.label,
    heroName: hero,
    beats,
    stage: 1, // 默认展开到 45' 半场窗口，既能立刻互动又不阻塞操作
    intervened: null,
    interveneNote: null,
    dismissed: false,
  };
  v.marqueeTicker = ticker;
  return ticker;
}

function advanceMarqueeBeat(s, targetStage?: number) {
  const v = ensureV40(s);
  const mq = v.marqueeTicker;
  if (!mq) return { ok: false, message: "当前没有焦点战播报。" };
  mq.stage =
    typeof targetStage === "number"
      ? clamp(targetStage, 0, mq.beats.length - 1)
      : clamp(mq.stage + 1, 0, mq.beats.length - 1);
  return { ok: true, stage: mq.stage };
}

function interveneMarqueeMatch(s, kind: MarqueeInterveneId) {
  const v = ensureV40(s);
  const mq = v.marqueeTicker;
  if (!mq || mq.dismissed)
    return { ok: false, message: "当前没有进行中的焦点战包厢窗口。" };
  if (mq.intervened)
    return { ok: false, message: "本场焦点战已完成半场干预。" };
  mq.intervened = kind;
  mq.stage = mq.beats.length - 1; // 干预后直推终场结算反馈

  let note = "";
  if (kind === "blame_coach") {
    const losing = mq.result !== "W";
    s.trust = clamp(s.trust + (losing ? 3 : 1), 0, 100);
    if (s.coach) {
      s.coach.power = clamp(s.coach.power - (losing ? 4 : 2), 0, 100);
      s.coach.relation = clamp(s.coach.relation - (losing ? 5 : 3), 0, 100);
    }
    note = losing
      ? `半场短信精准甩锅：老板信任 +3，${s.coach?.name || "主帅"} 话语权 −4、关系 −5。`
      : `终场赢球让半场吐槽略显尴尬：信任 +1，主帅话语权 −2、关系 −3。`;
  } else if (kind === "bonus_push") {
    const canPay = usableCash(s) >= 1;
    if (canPay) {
      s.cash = round1(s.cash - 1);
      recordLedger(s, "焦点战半场加码赢球奖", -1);
      s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
      if (mq.result === "W") {
        s.trust = clamp(s.trust + 2, 0, 100);
        if (s.career) s.career.reputation = clamp((s.career.reputation || 60) + 1, 0, 100);
        note = `€1M 悬赏点燃下半场！赢球兑现：更衣室 +5、信任 +2、声望 +1。`;
      } else {
        note = `€1M 悬赏稳住军心：更衣室 +5（遗憾未能拿下三分）。`;
      }
    } else {
      s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
      note = `现金不足 €1M，改为更衣室口头喊话打气：更衣室 +2。`;
    }
  } else {
    if (s.coach) s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
    if ((s.staff?.pr?.level || 1) >= 2) {
      s.trust = clamp(s.trust + 2, 0, 100);
      note = `公关部迅速定调护盘：主帅关系 +4、信任 +2，成功稳住看台舆论。`;
    } else {
      s.director.fans = clamp((s.director.fans ?? 60) + 4, 0, 100);
      note = `公关通稿提前护盘：主帅关系 +4、看台好感 +4。`;
    }
  }
  mq.interveneNote = note;
  if (typeof remember === "function") {
    remember(s, `焦点战（${mq.opponentName}）半场干预：${note}`, null, "决策");
  }
  syncDominion(s);
  checkFailures(s);
  return { ok: true, message: note };
}

function dismissMarqueeTicker(s) {
  const v = ensureV40(s);
  if (v.marqueeTicker) v.marqueeTicker.dismissed = true;
  return { ok: true };
}

/* ============================================================
 * 四、因果链「前因 → 后果」回溯铭牌（P0-2）
 * ============================================================ */

const FLAG_CAUSAL_TITLES: Record<string, string> = {
  injury_bomb: "带伤强签 / 跳过医疗预警",
  unhappy_star: "球星出场落差 / 更衣室冷落",
  media_storm: "激进公关操作引发媒体反噬",
  agent_revenge: "转会谈判激怒超级经纪人",
  ffp_probe: "高杠杆透支触发财政监管审查",
  youth_breakout: "坚持青训提拔与赛场给机会",
  coach_backlash: "越权干预阵容埋下将帅暗雷",
  sponsor_boom: "连胜高调曝光引爆商业合作",
};

function recordCausalEcho(
  s,
  input: {
    originSeason?: number;
    originRound?: number;
    originLabel: string;
    outcomeTitle: string;
    impactText: string;
    tone?: "good" | "bad" | "warn" | "info";
  },
) {
  const v = ensureV40(s);
  const entry: CausalEcho = {
    id: `ce_${s.season}_${s.round}_${v.causalEchoes.length + 1}_${Math.round(absTurn(s))}`,
    season: s.season || 1,
    round: s.round || 1,
    originSeason: input.originSeason || s.season || 1,
    originRound: input.originRound || Math.max(1, (s.round || 1) - 1),
    originLabel: String(input.originLabel || "早先决策").slice(0, 44),
    outcomeTitle: String(input.outcomeTitle || "伏笔兑现").slice(0, 44),
    impactText: String(input.impactText || "").slice(0, 64),
    tone: input.tone || "info",
  };
  v.causalEchoes.unshift(entry);
  if (v.causalEchoes.length > 10) v.causalEchoes.length = 10;
  return entry;
}

function roundCausalEchoes(s): CausalEcho[] {
  const v = ensureV40(s);
  return v.causalEchoes.filter(
    (e) => e.season === (s.season || 1) && e.round === (s.round || 1),
  );
}

/* ============================================================
 * 五、名场面高光记录器（供 P1-4 一键出图海报）
 * ============================================================ */

function recordHighlightMoment(
  s,
  input: Omit<HighlightMoment, "id" | "season" | "round">,
) {
  const v = ensureV40(s);
  const item: HighlightMoment = {
    id: `hl_${input.kind}_${s.season}_${s.round}_${v.highlights.length + 1}`,
    season: s.season || 1,
    round: s.round || 1,
    ...input,
  };
  // 同类本季高光只保留最新最具戏剧性的一条在最前
  v.highlights = [
    item,
    ...v.highlights.filter(
      (x) => !(x.kind === input.kind && x.season === item.season),
    ),
  ].slice(0, 8);
  return item;
}

function listHighlightMoments(s): HighlightMoment[] {
  const v = ensureV40(s);
  const list = v.highlights.slice();
  // 若玩家尚无触发的高光，自动合成一张当前任期即时简报卡，确保画室永远可预览/出图
  if (!list.length) {
    list.push({
      id: `hl_live_${s.season}_${s.round}`,
      kind: "milestone",
      season: s.season || 1,
      round: s.round || 1,
      kicker: "欧洲足球报 · 任期速写",
      headline: `${s.clubName} 总监执政实录`,
      subline: `${s.league} 第 ${s.rank || "-"} 名 ｜ 董事会信任 ${Math.round(s.trust || 60)}`,
      metrics: [
        `可用预算：€${round1(usableCash(s))}M`,
        `董事会信任：${Math.round(s.trust || 60)}/100`,
        `更衣室稳定：${Math.round(s.lockerRoom || 60)}/100`,
        `总监声望：${Math.round(s.career?.reputation || 60)}`,
      ],
      quote: s.coach
        ? `与 ${s.coach.name} 博弈中（主帅话语权 ${Math.round(s.coach.power || 0)}），一切尽在掌控。`
        : "正在物色新任主帅，重建俱乐部秩序。",
      fanQuote: s.fanFeed?.[0]?.text || "新任体育总监走马上任，北看台拭目以待！",
      tone: "navy",
    });
  }
  return list;
}

/* ============================================================
 * 六、首局渐进引导状态机（FTUE 3 步交互追踪 · P0-3）
 * ============================================================ */

function ftueStatus(s) {
  const v = ensureV40(s);
  const active =
    !v.ftueDismissed &&
    (s.season || 1) === 1 &&
    (s.round || 1) <= 5 &&
    !s.scenario &&
    !s.gameOver &&
    !s.audit;
  const rv = ensureRival(s);
  const step1Done =
    s.ap < (s.maxAp || 2) ||
    (s.round || 1) >= 2 ||
    (s.career?.director?.perks?.length || 0) > 0;
  const step2Done =
    (s.director?.reports?.length || 0) > 0 ||
    !!s.negotiation ||
    (s.squad || []).some((p) => p.signedSeason === 1) ||
    Object.values(s.market || {}).some((m: any) => m?.signed) ||
    (s.round || 1) >= 4;
  const step3Done =
    !!v.directive ||
    !!v.lastDirectiveResult ||
    !!rv.armedTrap ||
    Object.values(rv.lobbyCounts || {}).some((n) => Number(n) > 0) ||
    Object.values(v.factionStances || {}).some((st) => st === "director") ||
    (s.career?.director?.perks?.length || 0) > 0;

  const steps = [
    {
      id: "step1",
      title: "1. 经营定调",
      desc: "查看预算与设施回报，或在「经营」选首枚经营流派天赋",
      done: step1Done,
      targetTab: "ops",
      targetSub: "plan",
    },
    {
      id: "step2",
      title: "2. 阵容补强",
      desc: "去「阵容」检查阵型缺口、看推荐目标或发起引援谈判",
      done: step2Done,
      targetTab: "transfer",
      targetSub: "market",
    },
    {
      id: "step3",
      title: "3. 造血备战",
      desc: "去「青训」派球探或培养新星，并在「总览」定赛段备战",
      done: step3Done,
      targetTab: "academy",
      targetSub: "camp",
    },
  ];
  const doneCount = steps.filter((x) => x.done).length;
  return {
    active: active && doneCount < steps.length,
    doneCount,
    total: steps.length,
    steps,
  };
}

function dismissFtue(s) {
  const v = ensureV40(s);
  v.ftueDismissed = true;
  return { ok: true, message: "已关闭新手引导，随时可在任意 Tab 自由决策。" };
}
