const specialties = {
  trade: "黑店操盘手",
  press: "舆论权谋家",
  finance: "金融杠杆大师",
};

interface DirectorPerkDef {
  id: string;
  branch: "trade" | "press" | "finance";
  tier: 1 | 2 | 3;
  name: string;
  short: string;
  desc: string;
}

const DIRECTOR_PERK_BRANCHES: {
  id: "trade" | "press" | "finance";
  name: string;
  color: string;
  tagline: string;
}[] = [
  { id: "trade", name: "青训与球探流", color: "emerald", tagline: "慧眼挖宝 · 青训造血与资产升值" },
  { id: "press", name: "治理与谈判流", color: "violet", tagline: "稳固更衣室 · 董事会与主帅博弈" },
  { id: "finance", name: "商业与资本流", color: "amber", tagline: "理性财务 · 基建与商业扩张" },
];

const DIRECTOR_PERKS: DirectorPerkDef[] = [
  // 黑店操盘流
  { id: "trade_hawk", branch: "trade", tier: 1, name: "鹰眼识伤", short: "验货看穿旧伤", desc: "谈判与球探报告自动预警隐藏旧伤，买人避雷。" },
  { id: "trade_youth_gold", branch: "trade", tier: 1, name: "青训溢价", short: "青训与二转+12%", desc: "出售青训新星及二转折现时额外多赚 12%。" },
  { id: "trade_bid_war", branch: "trade", tier: 2, name: "竞价推手", short: "卖人溢价+8%", desc: "挂牌出售时买家开价基准 +8%，更易触发竞价战。" },
  { id: "trade_deadline", branch: "trade", tier: 2, name: "压哨猎手", short: "截止日耗减半", desc: "截止日谈判时间消耗减半，免签/租借压价更稳。" },
  { id: "trade_midas", branch: "trade", tier: 3, name: "点石成金·宗师", short: "赚€15M奖信任", desc: "每笔卖出净赚 ≥€15M 自动 +4 董事会信任、+2 声望。" },
  { id: "trade_loan_net", branch: "trade", tier: 3, name: "卫星练级网", short: "外租成长额外+2", desc: "外租年轻球员季末额外成长 +2，买断议价更有底气。" },
  // 宫斗权谋流
  { id: "press_spin", branch: "press", tier: 1, name: "风向操盘", short: "发布会收益+35%", desc: "新闻发布会正面收益提升 35%，负面代价减半。" },
  { id: "press_mole", branch: "press", tier: 1, name: "暗线耳目", short: "设伏额外压权−4", desc: "设伏截杀主帅成功时额外削弱主帅话语权 −4。" },
  { id: "press_burn_dirt", branch: "press", tier: 2, name: "窃密反噬", short: "截杀顺手毁黑料", desc: "设伏命中主帅时，顺带销毁对手攥着的 1 份你的黑料。" },
  { id: "press_coalition", branch: "press", tier: 2, name: "合纵连横", short: "派系拉拢+20%", desc: "更衣室派系拉拢与分化成功率 +20%，多数派每轮额外 −1 主帅权。" },
  { id: "press_veto", branch: "press", tier: 3, name: "铁腕主席台", short: "听证会护盾+12", desc: "董事会听证会全场自带 +12 程序优势，反对票更难成势。" },
  { id: "press_pact", branch: "press", tier: 3, name: "一纸密约", short: "密约可用2次", desc: "闭门密约每季可用 2 次，签约额外恢复主帅关系 +8。" },
  // 华尔街资本流
  { id: "fin_installment", branch: "finance", tier: 1, name: "精算分期", short: "分期利息减半", desc: "2 年分期溢价降至 +4%、3 年分期降至 +8%，保住现款。" },
  { id: "fin_gate", branch: "finance", tier: 1, name: "商业变现", short: "票房赞助+10%", desc: "主场票房与商业赞助收入额外提升 10%。" },
  { id: "fin_ffp_magic", branch: "finance", tier: 2, name: "FFP 财技", short: "合规余量+€8M", desc: "赛季 FFP 合规核算额外享有 €8M 会计腾挪空间。" },
  { id: "fin_builder", branch: "finance", tier: 2, name: "基建提速", short: "基建费用−15%", desc: "球场/基地/医疗/球探设施工程造价立减 15%。" },
  { id: "fin_interest", branch: "finance", tier: 3, name: "资本生息", short: "结余每季生息", desc: "每赛段现金充裕（≥€25M）自动收获 €2.5M 理财收益。" },
  { id: "fin_clause_cut", branch: "finance", tier: 3, name: "铁血解约条款", short: "炒帅违约金−30%", desc: "违约金强炒与对赌陷阱成本直降 30%。" },
];

function ensurePerkState(s) {
  const d = s?.career?.director;
  if (!d) return { perks: [] as string[], perkPoints: 0 };
  if (!Array.isArray(d.perks)) d.perks = [];
  if (typeof d.perkPoints !== "number") d.perkPoints = 1; // 首季自带 1 点天赋，开局即可体验流派分化
  return d;
}

function hasPerk(s, perkId: string): boolean {
  const perks = s?.career?.director?.perks;
  return Array.isArray(perks) && perks.includes(perkId);
}

function perkTreeOverview(s) {
  const d = ensurePerkState(s);
  const owned = new Set<string>(d.perks);
  return {
    points: d.perkPoints,
    owned: [...owned],
    branches: DIRECTOR_PERK_BRANCHES.map((br) => {
      const tiers = ([1, 2, 3] as const).map((tier) => {
        const items = DIRECTOR_PERKS.filter(
          (p) => p.branch === br.id && p.tier === tier,
        );
        const tierOwned = items.find((p) => owned.has(p.id)) || null;
        const prevUnlocked =
          tier === 1 ||
          DIRECTOR_PERKS.some(
            (p) => p.branch === br.id && p.tier === tier - 1 && owned.has(p.id),
          );
        return {
          tier,
          ownedId: tierOwned?.id || null,
          items: items.map((p) => ({
            ...p,
            unlocked: owned.has(p.id),
            canUnlock:
              d.perkPoints > 0 &&
              !owned.has(p.id) &&
              !tierOwned &&
              prevUnlocked,
          })),
        };
      });
      return { ...br, tiers };
    }),
  };
}

function unlockDirectorPerk(s, perkId: string) {
  const d = ensurePerkState(s);
  const def = DIRECTOR_PERKS.find((p) => p.id === perkId);
  if (!def) return { ok: false, message: "未知流派天赋。" };
  if (d.perks.includes(perkId))
    return { ok: false, message: `已习得「${def.name}」。` };
  if (d.perkPoints <= 0)
    return { ok: false, message: "天赋点不足（每季终审额外 +1 点）。" };
  const sameTier = DIRECTOR_PERKS.find(
    (p) => p.branch === def.branch && p.tier === def.tier && d.perks.includes(p.id),
  );
  if (sameTier) {
    return {
      ok: false,
      message: `本路线第 ${def.tier} 层已选「${sameTier.name}」（每层 2 选 1 构筑流派）。`,
    };
  }
  if (def.tier > 1) {
    const hasPrev = DIRECTOR_PERKS.some(
      (p) =>
        p.branch === def.branch &&
        p.tier === def.tier - 1 &&
        d.perks.includes(p.id),
    );
    if (!hasPrev)
      return {
        ok: false,
        message: `需先解锁本路线第 ${def.tier - 1} 层天赋。`,
      };
  }
  d.perkPoints -= 1;
  d.perks.push(def.id);
  if (def.id === "fin_ffp_magic") {
    s.ffpMargin = round1((s.ffpMargin || 0) + 8);
  }
  if (typeof remember === "function") {
    remember(s, `习得总监天赋【${def.name}】：${def.desc}`, null, "专精");
  }
  return {
    ok: true,
    perk: def,
    message: `已习得流派天赋【${def.name}】（${def.short}）！`,
  };
}

function chooseSpecialty(s, key: string) {
  const d = s.career.director;
  if (
    !s.audit ||
    !Object.hasOwn(specialties, key) ||
    !d.points ||
    d.chosen === s.career.seasons
  )
    return { ok: false, message: "本次审计无法再分配" };
  d.points--;
  d.chosen = s.career.seasons;
  d.skills[key] = (d.skills[key] || 0) + 1;
  return { ok: true, message: "已选择 " + specialties[key] };
}

// 以同一份年度快照判定、展示和导出，跨队不重算往季成绩。
function directorBadges(s) {
  const d = s.career.director;
  const a = d.history.at(-1);
  const tests: [string, string, boolean][] = [
    ["清流掌舵人", "无杠杆且合规", !s.director.lastLever && s.ffpMargin >= 0],
    [
      "欧洲第一黑店",
      "三季盈利 €150M",
      d.history.length >= 3 &&
        d.history.slice(-3).reduce((v, h) => v + h.netSpend, 0) >= 150,
    ],
    ["截止日之王", "完成三笔压哨交易", d.deadline >= 3],
    ["钓鱼大师", "处置一名内鬼", s.career.achievements.includes("钓鱼大师")],
    ["免签教父", "签下三名免签球员", d.free >= 3],
    [
      "拆弹专家",
      "通关拆弹专家",
      s.scenario?.id === "defuse" && s.scenarioResult?.won,
    ],
    ["包厢锦鲤", "包厢见证胜利", !!d.vipWin],
    ["联赛冠军", "联赛第一", a?.champion],
    ["欧冠冠军", "赢得欧冠", a?.cup === "欧冠"],
    ["欧联冠军", "赢得欧联", a?.cup === "欧联"],
    ["双冠王", "联赛和欧战双冠", !!(a?.champion && a.cup)],
    ["声望达到 75", "总监声望达到 75", s.career.reputation >= 75],
    ["青训代表", "提拔一名青训", s.squad.some((p) => p.origin === "youth")],
    ["环球总监", "执掌三队", s.career.clubs.length >= 3],
    ["五年履历", "完成五季", d.history.length >= 5],
    ["十年功勋", "完成十季", d.history.length >= 10],
    ["精明引援", "单人收益 €25M", a?.best?.profit >= 25],
    [
      "保级奇迹",
      "通关保级挑战",
      s.scenario?.id === "miracle_survival" && s.scenarioResult?.won,
    ],
    [
      "杠杆求生",
      "通关杠杆挑战",
      s.scenario?.id === "leverage_survival" && s.scenarioResult?.won,
    ],
    ["人才济济", "设施升至五级", s.world.level === 5],
  ];
  return tests;
}
function finishDirectorYear(s) {
  s.career.director.points++;
  const d = ensurePerkState(s);
  d.perkPoints = (d.perkPoints || 0) + 1;
  for (const [name, , earned] of directorBadges(s))
    if (earned && !s.career.achievements.includes(name))
      s.career.achievements.push(name);
}

/* ---------- 流派对称戒心 & 每季随机大势词条（打破 S2+ 稳赢公式） ---------- */
interface SeasonThemeDef {
  id:
    | "austerity"
    | "youth_boom"
    | "election_year"
    | "inflation"
    | "injury_crisis"
    | "golden_window";
  name: string;
  badge: string;
  effectText: string;
  tone: "warn" | "good" | "info";
}

const SEASON_THEMES: SeasonThemeDef[] = [
  {
    id: "austerity",
    name: "财政紧缩周期",
    badge: "紧缩年",
    effectText: "联盟收紧财政监管（更衣室 −2、警觉 +8）；达标终审信任额外 +4",
    tone: "warn",
  },
  {
    id: "youth_boom",
    name: "青训爆发年",
    badge: "青训年",
    effectText: "年轻球员成长热潮（更衣室 +4、球迷 +2），青训路线更受看台欢迎",
    tone: "good",
  },
  {
    id: "election_year",
    name: "董事会换届年",
    badge: "换届年",
    effectText: "高层考核趋严（初始警觉 +15），但完成目标后总监声望额外 +4",
    tone: "warn",
  },
  {
    id: "inflation",
    name: "转会市场通胀年",
    badge: "通胀年",
    effectText: "市场溢价抬升（主帅引援诉求增强 +4、球迷关注度 +2）",
    tone: "info",
  },
  {
    id: "injury_crisis",
    name: "密集赛程年",
    badge: "疲劳年",
    effectText: "多线消耗加剧（季初更衣室 −5），板凳厚度与医疗中心价值大增",
    tone: "warn",
  },
  {
    id: "golden_window",
    name: "商业红利年",
    badge: "红利年",
    effectText: "转播与商业热度走高（球迷 +4、主帅话语权 +5），适合扩张品牌",
    tone: "good",
  },
];

function perkCounterPressure(s) {
  const owned: string[] = Array.isArray(s?.career?.director?.perks)
    ? s.career.director.perks
    : [];
  let pressCount = 0;
  let tradeCount = 0;
  let finCount = 0;
  for (const id of owned) {
    if (id.startsWith("press_")) pressCount++;
    else if (id.startsWith("trade_")) tradeCount++;
    else if (id.startsWith("fin_")) finCount++;
  }
  const heatMult = Number((1 + Math.min(0.45, pressCount * 0.15)).toFixed(2));
  const auditExtraPenalty = Math.min(2, finCount);
  const tradeCautionPct = Math.min(12, tradeCount * 4);
  const notes: string[] = [];
  if (pressCount > 0)
    notes.push(`权谋戒心：对手警觉增速 ×${heatMult}`);
  if (tradeCount > 0)
    notes.push(`黑店防备：卖方议价戒心 +${tradeCautionPct}%`);
  if (finCount > 0)
    notes.push(`资本审查：超帽/违规信任罚额 +${auditExtraPenalty}`);
  return {
    pressCount,
    tradeCount,
    finCount,
    heatMult,
    auditExtraPenalty,
    tradeCautionPct,
    notes,
  };
}

function currentSeasonTheme(s): SeasonThemeDef | null {
  const t = s?.director?.seasonTheme;
  if (!t || !t.id) return null;
  return SEASON_THEMES.find((x) => x.id === t.id) || null;
}

function rollSeasonTheme(s, forceId?: SeasonThemeDef["id"]): SeasonThemeDef {
  ensureDirector(s);
  const pick = forceId
    ? SEASON_THEMES.find((x) => x.id === forceId) || SEASON_THEMES[0]
    : SEASON_THEMES[
        Math.floor(seasonRandom(s, "season-theme")() * SEASON_THEMES.length)
      ];
  s.director.seasonTheme = { id: pick.id, season: s.season, name: pick.name };
  if (pick.id === "austerity") {
    s.lockerRoom = clamp((s.lockerRoom || 70) - 2, 0, 100);
    if (typeof ensureRival === "function" && s.coach) {
      const rv = ensureRival(s);
      rv.heat = clamp((rv.heat || 0) + 8, 0, 100);
    }
  } else if (pick.id === "youth_boom") {
    s.lockerRoom = clamp((s.lockerRoom || 70) + 4, 0, 100);
    s.director.fans = clamp((s.director.fans ?? 60) + 2, 0, 100);
  } else if (pick.id === "election_year") {
    if (typeof ensureRival === "function" && s.coach) {
      const rv = ensureRival(s);
      rv.heat = clamp((rv.heat || 0) + 15, 0, 100);
    }
  } else if (pick.id === "inflation") {
    if (s.coach) s.coach.power = clamp((s.coach.power || 0) + 4, 0, 100);
    s.director.fans = clamp((s.director.fans ?? 60) + 2, 0, 100);
  } else if (pick.id === "injury_crisis") {
    s.lockerRoom = clamp((s.lockerRoom || 70) - 5, 0, 100);
  } else if (pick.id === "golden_window") {
    s.director.fans = clamp((s.director.fans ?? 60) + 4, 0, 100);
    if (s.coach) s.coach.power = clamp((s.coach.power || 0) + 5, 0, 100);
  }
  if (typeof addNews === "function") {
    addNews(
      s,
      "board",
      "赛季大势",
      `S${s.season} 大势：${pick.name}`,
      pick.effectText,
      pick.tone === "warn" ? "warn" : "info",
    );
  }
  return pick;
}

/* ---------- 俱乐部足球哲学与赛季前规划（核心张力：主帅需求 vs 俱乐部哲学） ---------- */
type ClubPhilosophyId =
  | "youth_factory"
  | "possession_craft"
  | "press_intensity"
  | "sustainable_finance";

interface ClubPhilosophyDef {
  id: ClubPhilosophyId;
  name: string;
  badge: string;
  preferredTactics: string[];
  summary: string;
  signingRule: string;
  auditTarget: string;
}

const CLUB_PHILOSOPHIES: ClubPhilosophyDef[] = [
  {
    id: "youth_factory",
    name: "青训造血",
    badge: "青训派",
    preferredTactics: ["高位逼抢", "传控支配"],
    summary: "重用 U23 与青训梯队，追求低龄升值与自我造血。",
    signingRule: "偏好 ≤24 岁新星；高价签 30+ 老将易引发哲学争议",
    auditTarget: "队内拥有青训/U23 骨干且保持年轻化架构",
  },
  {
    id: "possession_craft",
    name: "传控主导",
    badge: "技术派",
    preferredTactics: ["传控支配", "边路传中"],
    summary: "强调技术控制与阵地渗透，追求观赏性与体系契合。",
    signingRule: "优先适配传控/技术型球员，忌与防反主帅长期错配",
    auditTarget: "全队战术契合度 ≥72% 且保持技术风格延续",
  },
  {
    id: "press_intensity",
    name: "高位快反",
    badge: "强度派",
    preferredTactics: ["高位逼抢", "快速反击", "防守反击"],
    summary: "讲究节奏强度、跑动覆盖与务实反击效率。",
    signingRule: "看重当打/年轻跑动型球员（均龄 ≤27），注重轮换厚度",
    auditTarget: "维持充沛轮换与战术执行，力拼排名超额达标",
  },
  {
    id: "sustainable_finance",
    name: "财务稳健",
    badge: "理性派",
    preferredTactics: ["传控支配", "快速反击", "高位逼抢", "防守反击", "边路传中"],
    summary: "严守薪资帽与 FFP 纪律，拒绝盲目透支与高龄溢价长约。",
    signingRule: "严控周薪帽占比与转会净支出，慎用财政杠杆",
    auditTarget: "季末 FFP 为正、周薪不超帽且未滥用高风险杠杆",
  },
];

function clubPhilosophyDef(id: string): ClubPhilosophyDef {
  return (
    CLUB_PHILOSOPHIES.find((p) => p.id === id) || CLUB_PHILOSOPHIES[3]
  );
}

function defaultClubPhilosophyId(s): ClubPhilosophyId {
  const arch = s?.ownerArchetype || "";
  if (s?.career?.path?.mode === "academy" || arch === "youth" || (s?.world?.level || 1) >= 4) {
    return "youth_factory";
  }
  if (s?.career?.path?.mode === "rescue" || arch === "moneyball") {
    return "sustainable_finance";
  }
  const tac = s?.coach?.tactic || "";
  if (tac === "传控支配" || tac === "边路传中") return "possession_craft";
  if (tac === "高位逼抢" || tac === "快速反击" || tac === "防守反击") {
    return "press_intensity";
  }
  return "sustainable_finance";
}

function ensureClubPhilosophy(s): ClubPhilosophyDef {
  ensureDirector(s);
  if (
    !s.director.philosophy ||
    !CLUB_PHILOSOPHIES.some((p) => p.id === s.director.philosophy)
  ) {
    s.director.philosophy = defaultClubPhilosophyId(s);
  }
  return clubPhilosophyDef(s.director.philosophy);
}

function evaluateCoachPhilosophyFit(s) {
  const ph = ensureClubPhilosophy(s);
  const coach = s.coach;
  const squad = Array.isArray(s.squad) ? s.squad : [];
  const avgAge = squad.length
    ? round1(squad.reduce((sum, p) => sum + (Number(p.age) || 25), 0) / squad.length)
    : 25;
  const u23Count = squad.filter((p) => (p.age || 25) <= 23 || p.origin === "youth").length;
  const wg = typeof wageOverInfo === "function" ? wageOverInfo(s) : { tier: 0, ratio: 0 };

  if (!coach) {
    return {
      philosophy: ph,
      aligned: true,
      score: 70,
      statusLabel: "待聘主帅",
      tensionNote: `选帅时建议匹配「${ph.name}」哲学。`,
      coachRequest: "帅位空缺，请物色契合俱乐部哲学的主帅。",
    };
  }

  let score = 78;
  const tensions: string[] = [];
  const tacticMatches = ph.preferredTactics.includes(coach.tactic);
  if (!tacticMatches) {
    score -= 24;
    tensions.push(`主帅主打「${coach.tactic}」，与「${ph.name}」路线存在体系分歧`);
  } else {
    score += 8;
  }
  if (ph.id === "youth_factory") {
    if ((coach.ambition || 65) >= 80 || (coach.power || 0) >= 60) {
      score -= 18;
      tensions.push(`${coach.name} 渴望成熟即战力出成绩，与「青训造血」节奏有冲突`);
    }
    if (u23Count < 4) {
      score -= 10;
      tensions.push(`一线队 U23/青训仅 ${u23Count} 人，尚未形成造血梯队`);
    }
  } else if (ph.id === "sustainable_finance") {
    if ((coach.ambition || 65) >= 82) {
      score -= 14;
      tensions.push(`${coach.name} 倾向重金引援，与「财务稳健」预算纪律存在拉锯`);
    }
    if (wg.tier > 0) {
      score -= 16;
      tensions.push("当前周薪已超帽，违背财务稳健红线");
    }
  } else if (ph.id === "press_intensity") {
    if (avgAge > 27.5) {
      score -= 12;
      tensions.push(`全队均龄 ${avgAge} 岁偏大，高强度逼抢体能压力大`);
    }
  } else if (ph.id === "possession_craft") {
    const fitPct = typeof tacticFit === "function" ? Math.round(tacticFit(s) * 100) : 70;
    if (fitPct < 65) {
      score -= 12;
      tensions.push(`战术契合度仅 ${fitPct}%，技术班底仍需补强`);
    }
  }

  score = clamp(Math.round(score), 15, 100);
  const aligned = score >= 65;
  const wish = typeof coachWishes === "function" ? coachWishes(s) : { weakPos: "中场", fitPct: 70 };
  const coachRequest =
    ph.id === "youth_factory" && (coach.ambition || 65) >= 78
      ? `主帅希望直接引进成熟「${wish.weakPos}」即战力，而俱乐部哲学要求优先培养年轻人`
      : ph.id === "sustainable_finance" && (coach.ambition || 65) >= 78
        ? `主帅呼吁加大「${wish.weakPos}」引援投入，但财务稳健路线要求严守周薪帽`
        : `主帅希望补强「${wish.weakPos}」以匹配「${coach.tactic}」（当前契合 ${wish.fitPct}%）`;

  return {
    philosophy: ph,
    aligned,
    score,
    statusLabel: score >= 80 ? "高度契合" : aligned ? "基本协同" : "路线分歧",
    tensionNote: tensions[0] || `主帅「${coach.tactic}」与俱乐部「${ph.name}」哲学方向一致。`,
    coachRequest,
  };
}

function ensureSeasonPlan(s) {
  ensureDirector(s);
  const ph = ensureClubPhilosophy(s);
  const wish =
    s.coach && typeof coachWishes === "function"
      ? coachWishes(s)
      : { weakPos: "中场", fitPct: 70 };
  if (!s.director.seasonPlan || s.director.seasonPlan.season !== s.season) {
    s.director.seasonPlan = {
      season: s.season,
      philosophyId: ph.id,
      budgetFocus: "balanced",
      gapPos: wish.weakPos || "中场",
      confirmed: false,
      confirmedRound: null,
    };
  }
  return s.director.seasonPlan;
}

function setClubPhilosophy(s, philosophyId: ClubPhilosophyId) {
  if (!CLUB_PHILOSOPHIES.some((p) => p.id === philosophyId)) {
    return { ok: false, message: "未知的俱乐部足球哲学。" };
  }
  ensureDirector(s);
  s.director.philosophy = philosophyId;
  const plan = ensureSeasonPlan(s);
  plan.philosophyId = philosophyId;
  const fit = evaluateCoachPhilosophyFit(s);
  return {
    ok: true,
    philosophy: fit.philosophy,
    fit,
    message: `已选定俱乐部哲学「${fit.philosophy.name}」（主帅契合：${fit.statusLabel}）。`,
  };
}

function confirmSeasonPlan(
  s,
  opts?: {
    philosophyId?: ClubPhilosophyId;
    budgetFocus?: "squad" | "balanced" | "infra";
  },
) {
  if (s.gameOver) return { ok: false, message: "本局已结束。" };
  if (s.round > 2) {
    return { ok: false, message: "赛季前规划仅可在 T01–T02 确认。" };
  }
  ensureDirector(s);
  if (opts?.philosophyId && CLUB_PHILOSOPHIES.some((p) => p.id === opts.philosophyId)) {
    s.director.philosophy = opts.philosophyId;
  }
  const plan = ensureSeasonPlan(s);
  const wasConfirmed = !!plan.confirmed;
  plan.philosophyId = ensureClubPhilosophy(s).id;
  if (opts?.budgetFocus && ["squad", "balanced", "infra"].includes(opts.budgetFocus)) {
    plan.budgetFocus = opts.budgetFocus;
  }
  const wish =
    s.coach && typeof coachWishes === "function"
      ? coachWishes(s)
      : { weakPos: "中场", fitPct: 70 };
  plan.gapPos = wish.weakPos || "中场";
  plan.confirmed = true;
  plan.confirmedRound = s.round;
  const fit = evaluateCoachPhilosophyFit(s);

  if (!wasConfirmed) {
    if (fit.aligned && s.coach) {
      s.coach.relation = clamp((s.coach.relation ?? 60) + 3, 0, 100);
    } else if (!fit.aligned) {
      if (s.coach) s.coach.relation = clamp((s.coach.relation ?? 60) - 2, 0, 100);
      s.trust = clamp((s.trust ?? 60) + 2, 0, 100);
    }
    const focusLabel =
      plan.budgetFocus === "squad"
        ? "优先引援冲成绩"
        : plan.budgetFocus === "infra"
          ? "优先基建与青训建设"
          : "战绩与长期建设均衡";
    if (typeof addNews === "function") {
      addNews(
        s,
        "board",
        "赛季前规划",
        `确立 S${s.season} 蓝图：${fit.philosophy.name} · ${focusLabel}`,
        `锁定首要补强「${plan.gapPos}」。${fit.tensionNote}`,
        fit.aligned ? "good" : "warn",
      );
    }
  }
  return {
    ok: true,
    plan,
    fit,
    message: `已确认 S${s.season} 赛季前规划：哲学「${fit.philosophy.name}」，重点补强「${plan.gapPos}」（${fit.statusLabel}）。`,
  };
}

function philosophySigningFeedback(
  s,
  player: { name?: string; age?: number; tactic_tags?: string[]; wage_k?: number },
  feeM = 0,
) {
  const ph = ensureClubPhilosophy(s);
  const age = Number(player?.age) || 25;
  const tags = Array.isArray(player?.tactic_tags) ? player.tactic_tags : [];
  let tone: "good" | "warn" | "info" = "info";
  let trustDelta = 0;
  let note = "";

  if (ph.id === "youth_factory") {
    if (age <= 22) {
      tone = "good";
      trustDelta = 1;
      note = `契合「青训造血」哲学（${age} 岁潜力学员，董事会 +1 信任）`;
    } else if (age >= 30 && feeM >= 10) {
      tone = "warn";
      trustDelta = -1;
      note = `与「青训造血」哲学存在摩擦（高价签入 ${age} 岁老将，满足主帅短期诉求但背离年轻化）`;
    }
  } else if (ph.id === "possession_craft") {
    if (tags.some((t) => ph.preferredTactics.includes(t))) {
      tone = "good";
      note = `契合「传控主导」技术体系`;
    } else if (feeM >= 15) {
      tone = "warn";
      note = `非传控标签高价引援，与「传控主导」风格略有偏差`;
    }
  } else if (ph.id === "press_intensity") {
    if (age <= 26 && tags.some((t) => ph.preferredTactics.includes(t))) {
      tone = "good";
      note = `契合「高位快反」跑动强度要求`;
    } else if (age >= 31 && feeM >= 10) {
      tone = "warn";
      note = `高龄引援在「高位快反」体系下体能风险较高`;
    }
  } else if (ph.id === "sustainable_finance") {
    const wg = typeof wageOverInfo === "function" ? wageOverInfo(s) : { tier: 0 };
    if (wg.tier > 0) {
      tone = "warn";
      trustDelta = -1;
      note = `已突破周薪帽，偏离「财务稳健」纪律（董事会 −1 信任）`;
    } else if (feeM <= 12 && age <= 26) {
      tone = "good";
      note = `高性价比签约，符合「财务稳健」原则`;
    }
  }
  return { philosophy: ph, tone, trustDelta, note };
}

function evaluatePhilosophySeason(s) {
  const ph = ensureClubPhilosophy(s);
  const squad = Array.isArray(s.squad) ? s.squad : [];
  const u23Count = squad.filter((p) => (p.age || 25) <= 23 || p.origin === "youth").length;
  const youthPromoted = squad.filter((p) => p.origin === "youth").length;
  const avgAge = squad.length
    ? round1(squad.reduce((sum, p) => sum + (Number(p.age) || 25), 0) / squad.length)
    : 25;
  const fitPct = typeof tacticFit === "function" ? Math.round(tacticFit(s) * 100) : 70;
  const wg = typeof wageOverInfo === "function" ? wageOverInfo(s) : { tier: 0 };
  const ffpOk = (s.ffpMargin || 0) >= 0;
  const levers = typeof leversUsedCount === "function" ? leversUsedCount(s) : 0;

  let honored = false;
  let score = 60;
  let summary = "";

  if (ph.id === "youth_factory") {
    honored = youthPromoted >= 1 && u23Count >= 5;
    score = clamp(45 + youthPromoted * 15 + Math.min(30, u23Count * 5), 25, 100);
    summary = honored
      ? `一线队含 ${youthPromoted} 名青训与 ${u23Count} 名 U23，稳步践行「青训造血」`
      : `青训/U23 梯队厚度偏薄（青训 ${youthPromoted} / U23 ${u23Count}），造血进度低于预期`;
  } else if (ph.id === "possession_craft") {
    const coachFits = !s.coach || ph.preferredTactics.includes(s.coach.tactic);
    honored = coachFits && fitPct >= 72;
    score = clamp(Math.round(fitPct * 0.85 + (coachFits ? 18 : -10)), 25, 100);
    summary = honored
      ? `战术契合度 ${fitPct}%，完整延续「传控主导」技术风格`
      : `契合度 ${fitPct}%${coachFits ? "" : `且主帅「${s.coach?.tactic}」偏离传控`}，哲学执行打折`;
  } else if (ph.id === "press_intensity") {
    const coachFits = !s.coach || ph.preferredTactics.includes(s.coach.tactic);
    honored = coachFits && avgAge <= 27.2;
    score = clamp(Math.round(70 + (coachFits ? 15 : -12) + (avgAge <= 26.5 ? 12 : avgAge > 28 ? -15 : 0)), 25, 100);
    summary = honored
      ? `全队均龄 ${avgAge} 岁且战术契合，贯彻「高位快反」强度`
      : `阵容均龄 ${avgAge} 岁${coachFits ? "" : "或战术路线不符"}，高位强度未完全落地`;
  } else {
    honored = ffpOk && wg.tier === 0 && levers === 0;
    score = clamp(85 + (ffpOk ? 10 : -30) - wg.tier * 18 - levers * 12, 20, 100);
    summary = honored
      ? "FFP 为正、周薪合规且零杠杆，堪称「财务稳健」标杆"
      : `存在${!ffpOk ? " FFP 赤字" : ""}${wg.tier > 0 ? " 超薪资帽" : ""}${levers > 0 ? ` 动用 ${levers} 项杠杆` : ""}，偏离稳健路线`;
  }

  return { philosophy: ph, honored, score, summary };
}
