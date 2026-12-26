/* ============================================================
 * 足球总监模拟器 v3 · 3 轮制董事会闭门听证会（hearing.ts）
 * - annual：T12 年度权力清算听证会（四档结局 + 季末清零筹码）
 * - crisis：季中被动危机质询（主帅话语权 ≥85 或连续崩盘）
 * - impeach：总监主动申请召开紧急董事会弹劾主帅（每季限 1 次，1 AP）
 *   · 成功（天平 ≥70）：零违约金免职主帅，老板信任 +8
 *   · 失败（天平 <70）：惨烈反噬！信任 −20、主帅话语权 +20、主帅关系 −35
 * ============================================================ */

type HearingMode = "annual" | "crisis" | "impeach";

interface HearingOption {
  id: string;
  label: string;
  hint: string;
  delta: number;
  cardId?: string;
  cardCode?: string;
  staffBoost?: boolean;
  sideEffect?: {
    trust?: number;
    power?: number;
    relation?: number;
    locker?: number;
    cash?: number;
    ffp?: number;
    probationDebt?: string;
  };
  outcomeText: string;
}

interface HearingCharge {
  id: string;
  speaker: string;
  topic: string;
  statement: string;
  options: HearingOption[];
}

interface HearingSession {
  id: string;
  mode: HearingMode;
  season: number;
  round: number;
  active: boolean;
  resolved: boolean;
  threshold: number;
  verdict: number;
  initialVerdict: number;
  debtPenalty: number;
  roundIndex: number;
  charges: HearingCharge[];
  log: { speaker: string; topic: string; choice: string; delta: number; card?: string; text: string }[];
  outcome?: {
    tier: "mandate" | "retained" | "probation" | "dismissed" | "impeach_win" | "impeach_fail" | "crisis_win" | "crisis_fail";
    title: string;
    summary: string;
    canSackCoachFree?: boolean;
  };
}

function activeHearing(s): HearingSession | null {
  ensureDirector(s);
  const h = s.director.hearing;
  return h && h.active ? h : null;
}

function canStartImpeachHearing(s): { ok: boolean; reason: string } {
  ensureDirector(s);
  if (s.gameOver || footballWorld(s)?.unemployed)
    return { ok: false, reason: "当前状态无法申请召开紧急董事会。" };
  if (!s.coach) return { ok: false, reason: "当前帅位空缺，无需弹劾主帅。" };
  if (s.round < 5 || s.round > 11)
    return { ok: false, reason: "仅赛季中段（T05–T11）可主动申请召开紧急董事会。" };
  if (s.director.hearing?.active)
    return { ok: false, reason: "当前已有正在进行的董事会听证会。" };
  if (s.director.impeachUsedSeason === s.season)
    return { ok: false, reason: "本赛季已主动申请过一次紧急董事会，不可重复发起。" };
  if (s.ap < 1) return { ok: false, reason: "需要 1 点行动精力（AP）来游说并召集董事会。" };
  return { ok: true, reason: "" };
}

function buildHearingCharges(s, mode: HearingMode): HearingCharge[] {
  const coachName = s.coach?.name || "现任主帅";
  const ownerName = ownerArchetype(s).name;
  const rank = s.rank || playerRank(s) || 10;
  const target = s.board?.target_max_rank || 4;
  const met = rank <= target;
  const ffp = round1(s.ffpMargin || 0);
  const wg = wageOverInfo(s);
  const worstSign =
    typeof tenureSigningReviews === "function"
      ? tenureSigningReviews(s).at(-1)
      : null;
  const bestSign =
    typeof tenureSigningReviews === "function"
      ? tenureSigningReviews(s)[0]
      : null;
  const captain = findPlayer(s, s.director?.captain);
  const cfoLv = s.staff?.cfo?.level || 1;
  const scoutLv = s.staff?.chief_scout?.level || 1;

  if (mode === "impeach") {
    return [
      {
        id: "imp_1",
        speaker: ownerName,
        topic: "第一轮质询 · 执教与权力越界",
        statement: `总监，你坚持要免掉 ${coachName}（当前排名第 ${rank} 名 / 目标前 ${target}，话语权 ${s.coach?.power || 0}）。董事会需要硬证据，而不是私人恩怨！`,
        options: [
          {
            id: "imp_1_sport",
            label: met
              ? "指责主帅固执己见、无视长期建队规划"
              : `拿出第 ${rank} 名战绩单，痛斥 ${coachName} 战术失灵`,
            hint: met ? "天平 +6 · 理由偏弱" : "天平 +12 · 战绩站得住脚",
            delta: met ? 6 : 12,
            outcomeText: met
              ? "部分董事皱眉认为成绩尚可，你的攻势并未完全打穿。"
              : `你把联赛第 ${rank} 名的冰冷积分摆在桌上，董事们开始动摇。`,
          },
          {
            id: "imp_1_oath",
            label: "立下军令状：换帅后若本季不达标我自动辞职",
            hint: "天平 +10 · 写入未偿血债",
            delta: 10,
            sideEffect: { probationDebt: "紧急弹劾军令状：换帅后本季必须达标" },
            outcomeText: "你押上了个人前途，主席点头表示愿意继续听证。",
          },
        ],
      },
      {
        id: "imp_2",
        speaker: coachName,
        topic: "第二轮反咬 · 引援质量与财政账本",
        statement: worstSign
          ? `${coachName} 拍案反击：“总监花钱签的 ${worstSign.name} 表现糟糕，如今 FFP 余量 €${ffp}M，真正拖累球队的是管理层！”`
          : `${coachName} 当庭反咬：“我在场上拼命，总监却在办公室里克扣预算（FFP €${ffp}M），现在还想拿我当替罪羊！”`,
        options: [
          {
            id: "imp_2_staff",
            label:
              scoutLv >= 2 || cfoLv >= 2
                ? "请制服组主管宣读专业数据报告与 ROI 账本"
                : "亲自汇报薪资结构与青训长期资产账目",
            hint:
              scoutLv >= 2 || cfoLv >= 2
                ? "制服组背书 · 天平 +11"
                : "天平 +6",
            delta: scoutLv >= 2 || cfoLv >= 2 ? 11 : 6,
            staffBoost: scoutLv >= 2 || cfoLv >= 2,
            outcomeText:
              scoutLv >= 2 || cfoLv >= 2
                ? `高星制服组拿出详实估值与财务数据，硬生生顶住了 ${coachName} 的反咬。`
                : "你尽力用账本数据自辩，勉强稳住财务董事的态度。",
          },
          {
            id: "imp_2_budget",
            label: "承诺亲手兜底：新帅上任无需额外追加转会拨款",
            hint: "天平 +9 · 现金 −€3M（安抚股东）",
            delta: 9,
            sideEffect: { cash: -3 },
            outcomeText: "省钱承诺让财务股东眼前一亮，天平向你倾斜了一截。",
          },
        ],
      },
      {
        id: "imp_3",
        speaker: "董事会主席",
        topic: "第三轮终审 · 更衣室归属与舆论风向",
        statement: `最后一个问题：更衣室稳定度当前为 ${s.lockerRoom}，看台风向为「${fanMoodMeta(s).label}」。此刻临阵换帅，你能压得住更衣室和球迷吗？`,
        options: [
          {
            id: "imp_3_locker",
            label: captain
              ? `强调队长 ${captain.name} 与多数球员支持俱乐部制度`
              : "承诺换帅后立即召开更衣室闭门会议稳军心",
            hint: s.lockerRoom >= 65 ? "更衣室稳定 · 天平 +10" : "天平 +5",
            delta: s.lockerRoom >= 65 ? 10 : 5,
            outcomeText:
              s.lockerRoom >= 65
                ? "更衣室目前并未失控，董事会认可你的内部掌控力。"
                : "更衣室本身暗流涌动，董事们对换帅震荡仍有顾虑。",
          },
          {
            id: "imp_3_pr",
            label: "调动公关团队承诺承担全部舆论压力",
            hint: "天平 +7 · 若公关 ≥2★ 额外 +4",
            delta: (s.staff?.pr?.level || 1) >= 2 ? 11 : 7,
            outcomeText: "公关预案让董事会看到了你的担当与准备。",
          },
        ],
      },
    ];
  }

  // annual & crisis 共同使用真实事实三连质询
  return [
    {
      id: "aud_1",
      speaker: ownerName,
      topic: "第一轮质询 · 赛季竞技成绩与帅位责任",
      statement: met
        ? `球队最终排名第 ${rank} 名，达成了「${s.board.goal_label}」。但董事会仍在审视你与 ${coachName} 之间的权力摩擦（主帅话语权 ${s.coach?.power || 0}）。`
        : `董事会明确要求「${s.board.goal_label}」，目前却排在第 ${rank} 名！作为体育总监，你怎么解释这次竞技滑坡？`,
      options: [
        {
          id: "aud_1_own",
          label: "主动揽责并提交下阶段针对性补强路线图",
          hint: "天平 +10 · 稳健守势",
          delta: 10,
          outcomeText: "你冷静承担管理责任并给出路线图，赢得温和派董事点头。",
        },
        {
          id: "aud_1_blame",
          label: `将战绩波动归咎于 ${coachName} 战术僵化与用人固执`,
          hint: "天平 +12 · 主帅关系 −20",
          delta: 12,
          sideEffect: { relation: -20 },
          outcomeText: `你把矛头指向教练组，部分董事若有所思，但 ${coachName} 脸色铁青。`,
        },
      ],
    },
    {
      id: "aud_2",
      speaker: "财务与转会委员会",
      topic: "第二轮质询 · 财政红线、工资帽与引援回报",
      statement:
        ffp < 0 || wg.tier > 0
          ? `账本亮起红灯：FFP 余量 €${ffp}M${wg.tier > 0 ? `，周薪超帽 ${(wg.ratio * 100).toFixed(1)}%` : ""}！${worstSign ? `且高价引入的 ${worstSign.name} 未达预期。` : ""}`
          : `目前 FFP 余量 €${ffp}M，${bestSign ? `签下的 ${bestSign.name} 口碑不错，` : ""}但股东仍质疑你的现金效率与未来负债结构。`,
      options: [
        {
          id: "aud_2_report",
          label:
            cfoLv >= 2 || scoutLv >= 2
              ? "请高星财务/球探主管出示估值增值与风控证明"
              : "详细拆解转会净支出与工资管控轨迹",
          hint: cfoLv >= 2 || scoutLv >= 2 ? "制服组加分 · 天平 +14" : "天平 +8",
          delta: cfoLv >= 2 || scoutLv >= 2 ? 14 : 8,
          staffBoost: cfoLv >= 2 || scoutLv >= 2,
          outcomeText:
            cfoLv >= 2 || scoutLv >= 2
              ? "详实的资产增值报表堵住了股东的嘴，财务质询顺利过关。"
              : "你逐项解释了账本结构，财务委员会勉强接受。",
        },
        {
          id: "aud_2_pledge",
          label: "承诺下一窗口收紧预算并优先消化高薪冗员",
          hint: "天平 +11 · 信任 +2",
          delta: 11,
          sideEffect: { trust: 2 },
          outcomeText: "财政克制承诺让资本方吃下定心丸。",
        },
      ],
    },
    {
      id: "aud_3",
      speaker: s.coach ? `${coachName} / 看台代表` : "俱乐部股东与看台代表",
      topic: "第三轮质询 · 更衣室秩序、看台风向与实权归属",
      statement: `当前更衣室稳定度 ${s.lockerRoom}，看台风向「${fanMoodMeta(s).label}」。反对派质疑你是否还有资格继续独揽转会与人事拍板权。`,
      options: [
        {
          id: "aud_3_compromise",
          label: "适当放权安抚：承诺重大引援将与教练组共同签字",
          hint: "天平 +10 · 主帅话语权 +12",
          delta: 10,
          sideEffect: { power: 12 },
          outcomeText: "你用让渡部分话语权换取董事会妥协，暂时稳住了局面。",
        },
        {
          id: "aud_3_firm",
          label: "强硬捍卫现代总监制：绝不退回主帅独断旧时代",
          hint: s.lockerRoom >= 62 ? "更衣室尚稳 · 天平 +12" : "风险硬刚 · 天平 +6",
          delta: s.lockerRoom >= 62 ? 12 : 6,
          sideEffect: { power: -5 },
          outcomeText:
            s.lockerRoom >= 62
              ? "你掷地有声的表态配合稳定的更衣室数据，赢得了主席赞赏。"
              : "强硬表态激起了部分保守派董事的反感，票数险象环生。",
        },
      ],
    },
  ];
}

// 为当前听证会轮次动态附加金色【亮牌反杀】选项。
function hearingOptionsForCurrentRound(s): HearingOption[] {
  const h = activeHearing(s);
  if (!h) return [];
  const charge = h.charges[h.roundIndex];
  if (!charge) return [];
  const base = charge.options.slice();
  const cards = ensureLeverage(s).cards.filter((c) => c.kind !== "debt");
  if (!cards.length) return base;

  const roundCodes: string[][] = [
    ["dirt_kickback", "dirt_coach_affair", "favor_owner_owe"],
    ["dirt_kickback", "dirt_fake_bid", "dirt_medical_file", "favor_agent_owe"],
    ["dirt_mole_tape", "favor_locker_owe", "dirt_press_wave", "favor_coach_owe"],
  ];
  const preferred = roundCodes[h.roundIndex] || [];
  const matched = cards
    .filter((c) => preferred.includes(c.code))
    .slice(0, 2);

  // 若本轮无精确匹配，但手握核弹级 3★ 把柄/老板人情，也允许强行拍桌亮牌。
  const picks = matched.length
    ? matched
    : cards.filter((c) => c.strength >= 3).slice(0, 1);

  for (const card of picks) {
    const bonus =
      card.code === "dirt_kickback" || card.code === "dirt_mole_tape"
        ? 25
        : card.code === "favor_locker_owe" || card.code === "dirt_coach_affair"
          ? 22
          : card.code === "favor_owner_owe"
            ? 20
            : 18;
    const isCoachHit = ["dirt_kickback", "dirt_mole_tape", "dirt_coach_affair", "favor_locker_owe"].includes(
      card.code,
    );
    base.push({
      id: "lev_" + card.id,
      cardId: card.id,
      cardCode: card.code,
      label: `【亮牌反杀】当庭拍出「${card.title}」`,
      hint: `消耗筹码 · 天平 +${bonus}${isCoachHit ? " · 重创主帅话语权" : " · 强势稳盘"}`,
      delta: bonus,
      sideEffect: isCoachHit ? { power: -20 } : { trust: 3 },
      outcomeText: `全场哗然！你在会议桌上当众亮出【${card.title}】（${card.summary}），局势瞬间一边倒（天平 +${bonus}）！`,
    });
  }
  return base;
}

function createHearing(s, mode: HearingMode): HearingSession {
  const rank = s.rank || playerRank(s) || 10;
  const target = s.board?.target_max_rank || 4;
  const met = rank <= target;
  const moodBonus = s.fanMood === "fervent" ? 7 : s.fanMood === "hostile" ? -8 : 0;
  const debts = ensureLeverage(s).cards.filter((c) => c.kind === "debt");
  const debtPenalty = Math.min(25, debts.length * 10);

  let initial = 0;
  let threshold = 60;
  if (mode === "impeach") {
    threshold = 70;
    const coachPowerDrag = (s.coach?.power || 0) >= 70 ? -8 : (s.coach?.power || 0) >= 50 ? -3 : 4;
    initial = clamp(
      Math.round((s.trust || 50) * 0.42 + (met ? 8 : 4) + coachPowerDrag + moodBonus * 0.5 - debtPenalty),
      15,
      58,
    );
  } else {
    threshold = 60;
    initial = clamp(
      Math.round((s.trust || 50) * 0.48 + (met ? 20 : 2) + moodBonus - debtPenalty),
      12,
      72,
    );
  }

  const h: HearingSession = {
    id: `hear_s${s.season}_r${s.round}_${mode}`,
    mode,
    season: s.season,
    round: s.round,
    active: true,
    resolved: false,
    threshold,
    verdict: initial,
    initialVerdict: initial,
    debtPenalty,
    roundIndex: 0,
    charges: buildHearingCharges(s, mode),
    log: [],
  };
  s.director.hearing = h;
  return h;
}

function startImpeachHearing(s) {
  const chk = canStartImpeachHearing(s);
  if (!chk.ok) return { ok: false, message: chk.reason };
  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;
  s.director.impeachUsedSeason = s.season;
  const h = createHearing(s, "impeach");
  addNews(
    s,
    "board",
    "紧急董事会",
    `你主动申请召开董事会，弹劾 ${s.coach.name}！`,
    `闭门听证会开启（需天平 ≥ ${h.threshold} 分方可免职主帅；若失败将遭董事会严厉反噬）。`,
    "warn",
  );
  return { ok: true, hearing: h, message: "紧急董事会已召开，进入 3 轮弹劾听证！" };
}

function initAnnualHearing(s) {
  ensureDirector(s);
  if (s.director.hearing?.season === s.season && s.director.hearing?.mode === "annual")
    return s.director.hearing;
  return createHearing(s, "annual");
}

function checkCrisisHearing(s) {
  ensureDirector(s);
  if (
    s.gameOver ||
    footballWorld(s)?.unemployed ||
    s.round < 6 ||
    s.round > 11 ||
    s.director.hearing?.active ||
    s.director.crisisHearingSeason === s.season
  ) {
    return null;
  }
  const coup = !!s.coach && (s.coach.power || 0) >= 85;
  const meltdown = (s.ownerOutOfTargetStreak || 0) >= 3 && s.trust < 40;
  if (!coup && !meltdown) return null;
  s.director.crisisHearingSeason = s.season;
  const h = createHearing(s, "crisis");
  addNews(
    s,
    "board",
    "权力危机",
    coup ? `${s.coach.name} 联合董事发起夺权质询！` : "战绩持续滑坡，董事会启动紧急问责听证！",
    "请立即进入「董事会听证会」完成 3 轮质询答辩以守住实权。",
    "danger",
  );
  return h;
}

function dismissCoachFree(s) {
  s.coach = null;
  if (typeof recordCoachTerm === "function") recordCoachTerm(s, s.clubId, null);
  if (typeof closeCoachAgreements === "function") closeCoachAgreements(s);
  s.bet = null;
}

function finishHearing(s, h: HearingSession) {
  h.active = false;
  h.resolved = true;
  const v = h.verdict;
  const coachName = s.coach?.name || "原主帅";

  if (h.mode === "impeach") {
    if (v >= h.threshold) {
      // 弹劾成功：零违约金免职主帅，老板信任 +8
      dismissCoachFree(s);
      s.trust = clamp(s.trust + 8, 0, 100);
      h.outcome = {
        tier: "impeach_win",
        title: "弹劾成功 · 主帅即刻免职",
        summary: `最终天平 ${v}/${h.threshold}！董事会当场批准零违约金解除 ${coachName} 职务，你的实权大涨（老板信任 +8）。请尽快敲定新帅或临时主帅！`,
      };
      addNews(s, "board", "政变大胜", h.outcome.title, h.outcome.summary, "good");
      if (typeof remember === "function") remember(s, h.outcome.summary, null, "决策");
    } else {
      // 弹劾失败：惨烈反噬！大幅降低董事会信任 −20，主帅话语权 +20，主帅关系 −35
      s.trust = clamp(s.trust - 20, 0, 100);
      if (s.coach) {
        s.coach.power = clamp(s.coach.power + 20, 0, 100);
        s.coach.relation = clamp(s.coach.relation - 35, 0, 100);
      }
      s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
      h.outcome = {
        tier: "impeach_fail",
        title: "弹劾失败 · 惨遭董事会反噬",
        summary: `最终天平仅 ${v}/${h.threshold}！未能干掉 ${coachName}，主席震怒认为你轻率挑起内耗：董事会信任 −20、主帅话语权 +20、主帅关系 −35！`,
      };
      addNews(s, "board", "政变反噬", h.outcome.title, h.outcome.summary, "danger");
      if (typeof remember === "function") remember(s, h.outcome.summary, null, "决策");
    }
    syncDominion(s);
    checkFailures(s);
    return h.outcome;
  }

  if (h.mode === "crisis") {
    if (v >= h.threshold) {
      if (s.coach) s.coach.power = clamp(s.coach.power - 18, 0, 100);
      s.trust = clamp(s.trust + 5, 0, 100);
      h.outcome = {
        tier: "crisis_win",
        title: "听证会过关 · 稳住实权",
        summary: `最终天平 ${v}/${h.threshold}！你在董事会上成功击退发难，主帅话语权 −18，老板信任 +5。`,
      };
      addNews(s, "board", "听证过关", h.outcome.title, h.outcome.summary, "good");
    } else {
      if (s.coach) s.coach.power = clamp(s.coach.power + 15, 0, 100);
      s.trust = clamp(s.trust - 12, 0, 100);
      h.outcome = {
        tier: "crisis_fail",
        title: "听证会失守 · 权力受损",
        summary: `最终天平 ${v}/${h.threshold}，反对派占了上风：老板信任 −12，主帅话语权 +15！`,
      };
      addNews(s, "board", "听证失利", h.outcome.title, h.outcome.summary, "danger");
    }
    syncDominion(s);
    checkFailures(s);
    return h.outcome;
  }

  // annual T12 年度权力听证会四档判决
  if (v >= 80) {
    s.trust = clamp(s.trust + 8, 0, 100);
    if (s.coach) s.coach.power = clamp(s.coach.power - 20, 0, 100);
    if (s.audit) {
      s.audit.newTrust = s.trust;
      s.audit.budgetNext = round1((s.audit.budgetNext || 20) * 1.1);
      s.audit.notes.push(`董事会听证会完胜（${v} 分）：大权独揽，信任 +8，下季预算 +10%`);
      if (s.gameOver?.type === "audit_fired" && s.trust > 0) s.gameOver = null;
    }
    h.outcome = {
      tier: "mandate",
      title: "大权独揽 · 听证会完胜",
      summary: `最终天平 ${v} 分！董事会授予你绝对主导权：信任 +8、下季预算 +10%，且可免费清洗现任主帅！`,
      canSackCoachFree: !!s.coach,
    };
  } else if (v >= 60) {
    s.trust = clamp(s.trust + 2, 0, 100);
    if (s.audit) {
      s.audit.newTrust = s.trust;
      s.audit.notes.push(`董事会听证会过关（${v} 分）：稳步留任，信任 +2`);
    }
    h.outcome = {
      tier: "retained",
      title: "稳步留任 · 听证会过关",
      summary: `最终天平 ${v} 分，董事会认可你的年度执掌，批准留任并按既定方案开启下赛季。`,
    };
  } else if (v >= 45) {
    s.director.probationSeason = s.season + 1;
    if (s.audit) {
      s.audit.budgetNext = round1((s.audit.budgetNext || 15) * 0.9);
      s.audit.notes.push(`董事会听证会险过（${v} 分）：戴罪立功，下季预算打九折并背负军令状考核`);
      if (s.gameOver?.type === "audit_fired" && s.trust >= 15) s.gameOver = null;
    }
    h.outcome = {
      tier: "probation",
      title: "戴罪立功 · 留任察看",
      summary: `最终天平 ${v} 分，你惊险保住总监职位，但下季预算打九折且自动背上董事会军令状（未达标将直接问责）。`,
    };
  } else {
    s.trust = clamp(s.trust - 15, 0, 100);
    if (s.audit) {
      s.audit.newTrust = s.trust;
      s.audit.notes.push(`董事会听证会失守（${v} 分）：信任 −15，遭罢免解职`);
    }
    if (s.career?.director) {
      s.career.director.grudgeClub = {
        clubId: s.clubId,
        clubName: s.clubName,
        coachName,
        season: s.season,
      };
    }
    h.outcome = {
      tier: "dismissed",
      title: "权力失守 · 听证会罢免",
      summary: `最终天平仅 ${v} 分，反对派赢得信任投票！董事会正式解除你的职务，你与 ${s.clubName} 结下恩怨。`,
    };
    if (!s.gameOver) {
      finishGameOver(
        s,
        "hearing_dismissed",
        "听证会失守 · 遭董事会罢免",
        h.outcome.summary,
      );
    }
  }

  // 年度听证会结束，清零本季筹码手牌。
  resetSeasonLeverage(s);
  addNews(
    s,
    "board",
    "年度听证",
    h.outcome.title,
    h.outcome.summary,
    h.outcome.tier === "dismissed" ? "danger" : h.outcome.tier === "probation" ? "warn" : "good",
  );
  syncDominion(s);
  return h.outcome;
}

function submitHearingChoice(s, optionId: string) {
  const h = activeHearing(s);
  if (!h) return { ok: false, message: "当前没有进行中的董事会听证会。" };
  const opts = hearingOptionsForCurrentRound(s);
  const opt = opts.find((o) => o.id === optionId);
  if (!opt) return { ok: false, message: "无效的听证会应答选项。" };

  const charge = h.charges[h.roundIndex];
  let usedCardTitle = "";
  if (opt.cardId) {
    const consumed = consumeLeverage(s, opt.cardId);
    if (!consumed) return { ok: false, message: "所选筹码牌已失效。" };
    usedCardTitle = consumed.title;
  }

  h.verdict = clamp(h.verdict + opt.delta, 0, 100);
  const ef = opt.sideEffect || {};
  if (ef.trust) s.trust = clamp(s.trust + ef.trust, 0, 100);
  if (ef.locker) s.lockerRoom = clamp(s.lockerRoom + ef.locker, 0, 100);
  if (ef.cash) {
    s.cash = round1(Math.max(0, s.cash + ef.cash));
    recordLedger(s, "董事会听证承诺", ef.cash);
  }
  if (ef.ffp) s.ffpMargin = round1(s.ffpMargin + ef.ffp);
  if (s.coach) {
    if (ef.power) s.coach.power = clamp(s.coach.power + ef.power, 0, 100);
    if (ef.relation) s.coach.relation = clamp(s.coach.relation + ef.relation, 0, 100);
  }
  if (ef.probationDebt) {
    grantLeverage(s, "debt_owed", {
      title: "弹劾军令状",
      summary: ef.probationDebt,
      target: "owner",
      silent: true,
    });
  }

  h.log.push({
    speaker: charge.speaker,
    topic: charge.topic,
    choice: opt.label,
    delta: opt.delta,
    card: usedCardTitle || undefined,
    text: opt.outcomeText,
  });
  h.roundIndex += 1;

  if (h.roundIndex >= h.charges.length) {
    const outcome = finishHearing(s, h);
    return { ok: true, finished: true, outcome, message: outcome.summary };
  }
  return { ok: true, finished: false, message: opt.outcomeText };
}

function hearingSackCoachFree(s) {
  const h = s.director?.hearing;
  if (!h || !h.resolved || !h.outcome?.canSackCoachFree || !s.coach)
    return { ok: false, message: "当前没有免违约金清洗主帅的授权。" };
  const name = s.coach.name;
  dismissCoachFree(s);
  h.outcome.canSackCoachFree = false;
  if (s.audit) s.audit.coachVerdict = "听证会大权独揽免职";
  addNews(
    s,
    "coach",
    "大权独揽",
    `免违约金清洗主帅 ${name}`,
    "你行使年度听证会完胜授权，零违约金解除现帅职务，下季可亲自选帅重塑体系！",
    "good",
  );
  return { ok: true, message: `已零违约金免职 ${name}！` };
}
