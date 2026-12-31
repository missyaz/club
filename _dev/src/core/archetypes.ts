/* ============================================================
 * 足球总监模拟器 v2.0 · 切片 1：四大老板性格原型 & 三大短剧本挑战
 * - 老板原型真实改变耐心、引援/续约/卖人/青训奖惩与越级干预规则
 * - 剧本挑战复用现有俱乐部底座，改写开局约束并结算专属通关条件
 * ============================================================ */
const OWNER_ARCHETYPES = {
  oil_tycoon: {
    id: "oil_tycoon",
    name: "石油土豪",
    short: "土豪",
    tagCls: "amber",
    ruleSummary: "缺耐心（低迷/连续失位扣信任）· 巨星加成 · 夺冠嘉奖",
    detail:
      "签入能力≥84球星信任+3，夺冠审计+2；赛段低迷额外−2，连续2轮处于目标外催帅−2，季末未达标额外−2。",
  },
  smart_us: {
    id: "smart_us",
    name: "精明美资",
    short: "美资",
    tagCls: "royal",
    ruleSummary: "偏妖星与盈利 · 反感老将高薪长约 · FFP重罚",
    detail:
      "签入≤22岁新星或溢价卖人信任+2；签/续≥30岁高薪(≥120K)长约(≥3年)−4；FFP违规季末额外−3。",
  },
  member_club: {
    id: "member_club",
    name: "传统会员制",
    short: "会员制",
    tagCls: "emerald",
    ruleSummary: "重青训归属 · 售卖青训/核心引众怒 · 低信任弹劾预警",
    detail:
      "提拔青训进一队信任+3，季末本季有青训提拔+2；粗暴出售自家青训或绝对核心信任−3、氛围−2。",
  },
  impatient_family: {
    id: "impatient_family",
    name: "急躁家族老板",
    short: "家族",
    tagCls: "rose",
    ruleSummary: "赢球大喜 · 每季偶发越级干预决策卡",
    detail:
      "赛段爆发额外信任+2；每季 T03–T09 偶发一次家族越级干预（顺从加信任耗现金氛围 vs 拒绝扣信任保专业）。",
  },
};

const DEFAULT_OWNER_BY_CLUB = {
  fra_par_crown: "oil_tycoon",
  esp_mad_white: "oil_tycoon",
  eng_south_gulls: "smart_us",
  ita_mil_inter: "smart_us",
  ger_dor_yellow: "member_club",
  eng_man_red: "impatient_family",
};

function ownerArchetypeId(sOrClubId) {
  if (sOrClubId && typeof sOrClubId === "object") {
    if (sOrClubId.ownerArchetype && OWNER_ARCHETYPES[sOrClubId.ownerArchetype])
      return sOrClubId.ownerArchetype;
    const def = CLUB_BY_ID[sOrClubId.clubId];
    if (def && def.owner_archetype && OWNER_ARCHETYPES[def.owner_archetype])
      return def.owner_archetype;
    return DEFAULT_OWNER_BY_CLUB[sOrClubId.clubId] || "smart_us";
  }
  const def = CLUB_BY_ID[sOrClubId];
  if (def && def.owner_archetype && OWNER_ARCHETYPES[def.owner_archetype])
    return def.owner_archetype;
  return DEFAULT_OWNER_BY_CLUB[sOrClubId] || "smart_us";
}

function ownerArchetype(sOrClubId) {
  return OWNER_ARCHETYPES[ownerArchetypeId(sOrClubId)];
}

function ownerMatchHook(s, avg) {
  const id = ownerArchetypeId(s);
  const arch = OWNER_ARCHETYPES[id];
  if (!s.rank) return;
  const offTarget = s.rank > s.board.target_max_rank;
  s.ownerOutOfTargetStreak = offTarget
    ? (s.ownerOutOfTargetStreak || 0) + 1
    : 0;

  if (id === "oil_tycoon") {
    if (avg <= 0.85) {
      s.trust = clamp(s.trust - 2, 0, 100);
      addNews(
        s,
        "board",
        arch.name,
        "石油老板不满低迷表现（信任 −2）",
        "战绩未达土豪预期，老板要求尽快重回争冠轨道。",
        "warn",
      );
    }
    if (s.ownerOutOfTargetStreak >= 2) {
      s.trust = clamp(s.trust - 2, 0, 100);
      addNews(
        s,
        "board",
        arch.name,
        "连续掉出目标区 · 老板催帅警告（信任 −2）",
        `已连续 ${s.ownerOutOfTargetStreak} 赛段位列目标（前 ${s.board.target_max_rank}）之外，耐心正在加速流失。`,
        "danger",
      );
    }
  } else if (id === "impatient_family" && avg >= 2.0) {
    s.trust = clamp(s.trust + 2, 0, 100);
    addNews(
      s,
      "board",
      arch.name,
      "家族老板狂喜加奖（信任 +2）",
      "连胜势头让主席在包厢里笑容满面。",
      "good",
    );
  } else if (id === "member_club") {
    if (fanSupport(s) < 25) {
      s.trust = clamp(s.trust - 2, 0, 100);
      addNews(
        s,
        "board",
        arch.name,
        "看台倒戈施压（信任 −2）",
        "北看台横幅施压会员董事会，要求总监承担责任。",
        "danger",
      );
    } else if (offTarget && s.trust < 38) {
      addNews(
        s,
        "board",
        arch.name,
        "会员弹劾警报",
        "球迷代表要求召开紧急会员大会质询管理层，请尽快稳住战绩与信任。",
        "danger",
      );
    }
  }
}

function ownerSigningHook(s, p, years) {
  if (!p) return "";
  const id = ownerArchetypeId(s);
  if (id === "oil_tycoon" && p.ability >= 84) {
    s.trust = clamp(s.trust + 3, 0, 100);
    return "石油土豪满意巨星加盟（信任 +3）";
  }
  if (id === "smart_us") {
    if (p.age <= 22) {
      s.trust = clamp(s.trust + 2, 0, 100);
      return "精明美资认可年轻资产（信任 +2）";
    }
    if (p.age >= 30 && years >= 3 && p.wage_k >= 120) {
      s.trust = clamp(s.trust - 4, 0, 100);
      return "精明美资反感老将高薪长约（信任 −4）";
    }
  }
  return "";
}

function ownerRenewalHook(s, p, years) {
  if (!p) return "";
  const id = ownerArchetypeId(s);
  if (id === "smart_us" && p.age >= 30 && years >= 3 && p.wage_k >= 120) {
    s.trust = clamp(s.trust - 4, 0, 100);
    return "精明美资反感老将高薪长约（信任 −4）";
  }
  return "";
}

function ownerSaleHook(s, p, netFfp) {
  if (!p) return "";
  const id = ownerArchetypeId(s);
  if (id === "smart_us" && netFfp >= (p.market_value_m || 0) * 1.05) {
    s.trust = clamp(s.trust + 2, 0, 100);
    return "精明美资点赞高价变现（信任 +2）";
  }
  if (
    id === "member_club" &&
    (hasTrait(p, "自家青训") ||
      p.origin === "youth" ||
      p.role_promise === "绝对核心")
  ) {
    s.trust = clamp(s.trust - 3, 0, 100);
    s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
    return "会员制董事会不满出售队内标志球员（信任 −3、氛围 −2）";
  }
  return "";
}

function ownerYouthPromoteHook(s) {
  if (ownerArchetypeId(s) === "member_club") {
    s.trust = clamp(s.trust + 3, 0, 100);
    return "会员制董事会赞赏青训提拔（信任 +3）";
  }
  return "";
}

function ownerAuditHook(s, ctx) {
  const id = ownerArchetypeId(s);
  const arch = OWNER_ARCHETYPES[id];
  const notes = [];
  let trustDelta = 0;
  if (id === "oil_tycoon") {
    if (ctx.finalRank === 1) {
      trustDelta += 2;
      notes.push(`${arch.name}：夺冠额外嘉奖信任 +2`);
    } else if (!ctx.met) {
      trustDelta -= 2;
      notes.push(`${arch.name}：未达标耐心耗损，信任 −2`);
    }
  } else if (id === "smart_us") {
    if (s.ffpMargin < 0) {
      trustDelta -= 3;
      notes.push(`${arch.name}：FFP 违规额外信任 −3`);
    }
  } else if (id === "member_club") {
    const graduated = (s.squad || []).some(
      (p) => p.origin === "youth" && p.signedSeason === s.season,
    );
    if (graduated) {
      trustDelta += 2;
      notes.push(`${arch.name}：本季提拔青训进一队，信任 +2`);
    }
  }
  return { trustDelta, notes };
}

function ownerBeginRoundHook(s) {
  if (
    ownerArchetypeId(s) !== "impatient_family" ||
    s.gameOver ||
    s.round < 3 ||
    s.round > 9 ||
    s.ownerInterventionSeason === s.season ||
    absTurn(s) - s.world.history.ownev < 24 ||
    s.inboxEvents.length >= 2
  )
    return false;
  if (rng() >= 0.25) return false;
  // 家族越级干预独立计时，翻季不清空。
  s.world.history.ownev = absTurn(s);
  s.ownerInterventionSeason = s.season;
  s.eventSeq = (s.eventSeq || 0) + 1;
  const variants = [
    {
      title: "家族老板越级要求重用亲信",
      text: "老板跳过主帅直接致电，要求安排赞助商推荐球员进入轮换并追加宣传资源。",
      opt0: "顺从安排",
      hint0: "信任 +4 · 现金 −€4M · 氛围 −4 · 关系 −4",
      out0: "你妥协接下老板要求，主席很满意，但更衣室与主帅颇有微词。",
      eff0: { trust: 4, cash: -4, locker: -4, relation: -4 },
    },
    {
      title: "主席临时要求加办商业见面会",
      text: "老板亲属牵线了一笔私下活动，希望赛前抽调主力配合拍片站台。",
      opt0: "配合站台",
      hint0: "信任 +4 · 现金 +€2M · 氛围 −4 · 战力 −1",
      out0: "活动反响不错，老板心情大好，但队内对备战被打断颇有怨言。",
      eff0: { trust: 4, cash: 2, locker: -4, boost: -1 },
    },
    {
      title: "家族元老干预转会审批",
      text: "董事会里的家族代表点名质疑球探方案，要求优先推进他们熟识经纪人的目标。",
      opt0: "给足面子",
      hint0: "信任 +4 · 现金 −€4M · 关系 −3",
      out0: "你批出公关与考察预算暂缓冲突，家族派系满意点头。",
      eff0: { trust: 4, cash: -4, relation: -3 },
    },
  ];
  const v = variants[(s.season - 1) % variants.length];
  // 走独立家族干预事件，不占用玩家的 AI 额外加戏额度。
  s.inboxEvents.unshift({
    uid: "ownev" + s.season + "_" + s.eventSeq,
    eventId: "__custom__",
    no: 99,
    tag: "老板干预",
    title: v.title,
    text: v.text,
    isAI: false,
    isOwner: true,
    args: {},
    options: [
      {
        label: v.opt0,
        hint: v.hint0,
        outcome: v.out0,
        tone: "warn",
        effects: v.eff0,
      },
      {
        label: "坚持专业路线",
        hint: "信任 −6 · 关系 +2",
        outcome: "你顶住压力拒绝越级插手，主帅认可你的担当，但老板脸色铁青。",
        tone: "bad",
        effects: { trust: -6, relation: 2 },
      },
      ...(s.coach
        ? [
            {
              label: `联合主帅 ${s.coach.name} 共同抵制越级干预（将帅结盟）`,
              hint: "主帅关系 +15 · 更衣室 +5 · 销毁主帅 1 张你的黑料 & 解除使绊 · 老板信任 −8",
              outcome: `你与 ${s.coach.name} 临时达成统一战线联手挡回主席越级插手！将帅化干戈为玉帛，但老板对你俩抱团极为不满。`,
              tone: "good",
              isCoachAlly: true,
              effects: { trust: -8, relation: 15, locker: 5 },
            },
          ]
        : []),
    ],
  });
  return true;
}

/* ---------- 3 个短剧本挑战 ---------- */
const SCENARIOS = [
  {
    id: "defuse",
    title: "《拆弹专家》",
    clubId: "eng_man_red",
    ownerArchetype: "impatient_family",
    seasonsLimit: 1,
    difficulty: "高难",
    summary: "主帅话语权 80，两名内鬼潜伏，保持在任到季末。",
    goalLabel: "在任通过终审",
    targetRank: 6,
    sackRank: 18,
  },
  {
    id: "leverage_survival",
    title: "《杠杆求生》",
    clubId: "esp_mad_white",
    ownerArchetype: "oil_tycoon",
    seasonsLimit: 1,
    difficulty: "高难",
    summary:
      "预算 €35M、FFP −€14M。出售至少一名高薪包袱，联赛前 2、FFP 转正且工资回到帽内。",
    goalLabel: "清洗高薪 + 前2 + FFP≥0 + 帽内",
    targetRank: 2,
    sackRank: 6,
  },
  {
    id: "miracle_survival",
    title: "《保级奇迹 12 周》",
    clubId: "eng_south_gulls",
    ownerArchetype: "smart_us",
    seasonsLimit: 1,
    difficulty: "刺激",
    summary:
      "T08 冬窗空降联赛垫底区（20 轮已赛），仅 €15M 预算带队冲出降级区。",
    goalLabel: "奇迹保级（前17）",
    targetRank: 17,
    sackRank: 20,
  },
  {
    id: "selling_club_3y",
    title: "《黑店三年计划》",
    clubId: "ger_dor_yellow",
    ownerArchetype: "member_club",
    seasonsLimit: 3,
    difficulty: "耐玩",
    summary: "每季转会净投入不得为正，3 季累计净赚 €150M 且每季前 16。",
    goalLabel: "3季净赚€150M且保级",
    targetRank: 12,
    sackRank: 18,
  },
];

function scenarioDef(id) {
  return SCENARIOS.find((x) => x.id === id) || null;
}

function applyScenarioBoard(s) {
  const sc = s && s.scenario ? scenarioDef(s.scenario.id) : null;
  if (!sc) return;
  s.board.target_max_rank = sc.targetRank;
  s.board.sack_trigger_rank = sc.sackRank;
  // 董事会按排名考核。剧本的多项通关要求独立展示和结算。
  s.board.goal_label = "联赛前" + sc.targetRank;
}

function seedMidSeasonRelegationTable(s) {
  // 模拟前 20 轮赛果：让玩家稳居降级区，剩余 18 轮（T09–T11）真实演算。
  const weakPower = Math.max(100, teamPower(s) - 24);
  for (let rd = 1; rd <= 20; rd++) {
    const fixtures = s.schedule[rd - 1] || [];
    for (const [hid, aid] of fixtures) {
      const ht = findTeam(s, hid),
        at = findTeam(s, aid);
      const pH = (hid === "player" ? weakPower : ht.power) + randf(-6, 6) + 2.4;
      const pA = (aid === "player" ? weakPower : at.power) + randf(-6, 6);
      const diff = pH - pA;
      const gh = poisson(clamp(1.32 + diff * 0.052, 0.2, 4.0));
      const gA = poisson(clamp(1.18 - diff * 0.052, 0.15, 4.0));
      const th = s.table[hid],
        ta = s.table[aid];
      th.p++;
      ta.p++;
      th.gf += gh;
      th.ga += gA;
      ta.gf += gA;
      ta.ga += gh;
      if (gh > gA) {
        th.w++;
        ta.l++;
        th.pts += 3;
      } else if (gh < gA) {
        ta.w++;
        th.l++;
        ta.pts += 3;
      } else {
        th.d++;
        ta.d++;
        th.pts++;
        ta.pts++;
      }
    }
  }
  // 与当前垫底球队交换前半程战绩，保留真实胜平负、进球和积分合计。
  const bottom = standings(s).at(-1);
  if (!bottom.isPlayer) {
    [s.table.player, s.table[bottom.id]] = [s.table[bottom.id], s.table.player];
  }
  s.rank = playerRank(s);
}

function setupScenario(s, sc) {
  s.ownerArchetype = sc.ownerArchetype;
  s.scenario = {
    id: sc.id,
    title: sc.title,
    seasonsLimit: sc.seasonsLimit,
    summary: sc.summary,
  };
  s.scenarioProgress = { seasonsDone: 0, netProfit: 0, relegated: false };
  s.scenarioResult = null;
  applyScenarioBoard(s);
}

function startScenario(scenarioId) {
  const sc = scenarioDef(scenarioId);
  if (!sc) throw new Error("未知剧本: " + scenarioId);
  const s: any = newGame(sc.clubId, undefined, undefined, {
    mode: "scenario",
    story: sc,
  });
  if (sc.id === "defuse") {
    s.coach.power = 80;
    s.lockerRoom = 42;
    s.squad[0].traits.push(COACH_TRUSTEE_TRAIT);
    assignCaptain(s, s.squad[0]);
    const roles = STAFF_KEYS.slice();
    const roll = seasonRandom(s, "dual-moles");
    s.espionage.moleRole = roles.splice(
      Math.floor(roll() * roles.length),
      1,
    )[0];
    s.espionage.reserveMole = roles[Math.floor(roll() * roles.length)];
    syncDominion(s);
  }
  if (sc.id === "leverage_survival") {
    s.cash = 35;
    s.ffpMargin = -14;
    s.trust = 55;
    s.wageCap = round1(totalWage(s) * 0.95);
    s.scenarioProgress.highWages = s.squad
      .filter((p) => hasTrait(p, "高薪包袱"))
      .map((p) => p.player_id);
    // 新档只认成交时记下的开局名单球员。空串表示尚未成交，缺少字段的是旧档。
    s.scenarioProgress.highWageSale = "";
    addNews(
      s,
      "board",
      "剧本挑战",
      "《杠杆求生》启动",
      "至少出售一名高薪包袱（" +
        s.squad
          .filter((p) => s.scenarioProgress.highWages.includes(p.player_id))
          .map((p) => p.name)
          .join("、") +
        "），联赛前 2、FFP≥0 且周薪回归帽内。",
      "danger",
    );
  } else if (sc.id === "miracle_survival") {
    s.cash = 15;
    s.ffpMargin = 20;
    s.trust = 52;
    s.news = [];
    s.newsSeq = 0;
    s.inboxEvents = [];
    s.windowKey = null;
    s.round = 8;
    seedMidSeasonRelegationTable(s);
    beginRound(s);
    addNews(
      s,
      "board",
      "剧本挑战",
      `《保级奇迹 12 周》 · 第 ${s.rank} 名空降`,
      `20 轮已赛仅积 ${s.table.player.pts} 分。冬窗仅此一轮，靠 €15M 预算带队逃出降级区！`,
      "danger",
    );
  } else if (sc.id === "selling_club_3y") {
    s.cash = 25;
    s.ffpMargin = 35;
    s.trust = 68;
    addNews(s, "board", "剧本挑战", "《黑店三年计划》启动", sc.summary, "info");
  }
  return s;
}

// 旧版事件卖人只写“合同结束”。用当时紧随离队记录的卖人选项核实，
// 不按姓名、队伍总收入或球员缺席推断，避免把到期、退租和其他人的成交算进去。
function legacyHighWageSale(s) {
  const options = [
    [7, 1],
    [8, 2],
    [9, 0],
    [13, 1],
    [14, 0],
    [29, 0],
    [86, 0],
  ];
  const choices = new Set(
    options.map(([no, index]) => {
      const row = eventRow(no);
      return row.title + " / " + row.options[index].label;
    }),
  );
  const player = s.world.former.find((p) => {
    if (
      !s.scenarioProgress.highWages.includes(p.player_id) ||
      p.departed !== s.season ||
      !p.departureDeal ||
      p.incoming ||
      p.loan ||
      p.contract_years <= 0
    )
      return false;
    if (p.destination) return !p.destination.startsWith("球员互换·");
    const key = personKey(p);
    return s.world.facts.some((fact, i, facts) => {
      if (
        fact.kind !== "离队" ||
        fact.person !== key ||
        fact.season !== s.season
      )
        return false;
      const decision = facts[i + 1];
      // 赞助和 FFP 危机现场决定卖谁，旧版决策未单独存储人物编号。
      return (
        decision?.kind === "决策" &&
        decision.turn === fact.turn &&
        (!decision.person || decision.person === key) &&
        choices.has(decision.choice)
      );
    });
  });
  return player?.player_id;
}

function evaluateScenarioAudit(s, ctx) {
  if (!s.scenario) return null;
  const sc = scenarioDef(s.scenario.id);
  if (!sc) return null;
  if (!s.scenarioProgress)
    s.scenarioProgress = { seasonsDone: 0, netProfit: 0, relegated: false };
  const prog = s.scenarioProgress;
  prog.seasonsDone += 1;
  prog.netProfit = round1((prog.netProfit || 0) + (ctx.netSpend || 0));
  // 和积分榜使用同一条降级线，避免德甲倒数第二被判作保级成功。
  if (ctx.finalRank > safeLeagueRank(s.leagueTeams.length))
    prog.relegated = true;

  let result = null;
  if (sc.id === "defuse") {
    result = {
      won: !ctx.fired,
      title: ctx.fired ? "拆弹失败" : "拆弹成功",
      summary: ctx.fired ? "提前离任" : "安全通过终审",
    };
  }
  if (sc.id === "leverage_survival") {
    const ffpOk = s.ffpMargin >= 0;
    const wageOk = totalWage(s) <= s.wageCap;
    const rankOk = ctx.finalRank <= 2;
    // 更早的剧本没有指定高薪名单，仍按当时的目标结算。
    const cleared =
      !prog.highWages ||
      prog.highWages.includes(prog.highWageSale ?? legacyHighWageSale(s));
    const won = !ctx.fired && rankOk && ffpOk && wageOk && cleared;
    result = {
      won,
      title: won ? "剧本通关 · 杠杆破局！" : "剧本失败 · 危机失控",
      summary: `最终第 ${ctx.finalRank} 名（需前2）、FFP ${fmtSignM(s.ffpMargin)}（需≥0）、周薪 €${totalWage(s)}K / 帽 €${s.wageCap}K。${cleared ? "" : "尚未出售高薪包袱。"}`,
    };
  } else if (sc.id === "miracle_survival") {
    const won = !ctx.fired && ctx.finalRank <= 17;
    result = {
      won,
      title: won ? "剧本通关 · 奇迹保级！" : "剧本失败 · 黯然降级",
      summary: `最终第 ${ctx.finalRank} 名（需前 17 保级）。`,
    };
  } else if (sc.id === "selling_club_3y") {
    if (ctx.netSpend < 0) prog.overspent = true;
    if (prog.relegated || ctx.fired || prog.overspent) {
      result = {
        won: false,
        title: "剧本失败 · 提前出局",
        summary: prog.overspent
          ? "违反零净投入约束"
          : prog.relegated
            ? `第 ${s.season} 季降级（第 ${ctx.finalRank} 名），累计净赚 €${prog.netProfit}M。`
            : `第 ${s.season} 季惨遭解雇，累计净赚 €${prog.netProfit}M。`,
      };
    } else if (prog.seasonsDone >= sc.seasonsLimit) {
      const won = prog.netProfit >= 150;
      result = {
        won,
        title: won ? "剧本通关 · 欧洲第一黑店！" : "剧本失败 · 盈利未达标",
        summary: `3 季累计转会净盈利 €${prog.netProfit}M（目标 €150M），全程成功保级。`,
      };
    }
  }
  if (result) {
    s.scenarioResult = result;
    addNews(
      s,
      "board",
      result.won ? "剧本通关" : "剧本失败",
      result.title,
      result.summary,
      result.won ? "good" : "danger",
    );
  }
  return result;
}

function fmtSignM(v) {
  const n = round1(v);
  return n >= 0 ? `+€${n}M` : `−€${Math.abs(n)}M`;
}
