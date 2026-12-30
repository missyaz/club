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
  { id: "trade", name: "黑店操盘流", color: "emerald", tagline: "慧眼挖宝 · 高溢价变现" },
  { id: "press", name: "宫斗权谋流", color: "violet", tagline: "设伏控局 · 铁腕董事席" },
  { id: "finance", name: "华尔街资本流", color: "amber", tagline: "分期腾挪 · 商业帝国" },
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
    name: "财政紧缩令",
    badge: "紧缩年",
    effectText: "高层紧盯预算纪律（更衣室 −2、警觉 +8）；达标终审信任额外 +4",
    tone: "warn",
  },
  {
    id: "youth_boom",
    name: "青训风暴年",
    badge: "青训年",
    effectText: "全队年轻球员士气高涨（更衣室 +4、球迷 +2），青训话语权提升",
    tone: "good",
  },
  {
    id: "election_year",
    name: "主席换届年",
    badge: "换届年",
    effectText: "高层更敏感（初始警觉 +15），但达标后声望额外 +4",
    tone: "warn",
  },
  {
    id: "inflation",
    name: "转会通胀年",
    badge: "通胀年",
    effectText: "市场热钱涌动（主帅要权欲望 +4、球迷关注度 +2）",
    tone: "info",
  },
  {
    id: "injury_crisis",
    name: "密集赛程潮",
    badge: "疲劳年",
    effectText: "多线消耗加剧（季初更衣室 −5），轮换指令价值大增",
    tone: "warn",
  },
  {
    id: "golden_window",
    name: "资本热潮年",
    badge: "热潮年",
    effectText: "商业热度高涨（球迷 +4），主帅话语权 +5",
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
