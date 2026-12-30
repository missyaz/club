/* ============================================================
 * 足球总监模拟器 v3.1 · 5 席票仓 × 双方当庭亮牌互殴听证会（hearing.ts）
 * - 5 席实时投票阵：俱乐部主席 / 财务股东 / 看台代表 / 队长代表 / 体育元老
 * - 双方互殴：每轮主帅先甩出其攒下的「总监黑料」猛砸对应席位，总监再拆招或金色亮牌反杀
 * - 预留路线 B 接口 submitHearingChoice(s, optionId, freeArgument?)，无缝兼容 LLM 自由辩论评分
 * - annual（T12 年度终审 + 清零筹码）/ crisis（季中危机）/ impeach（主动弹劾，失败信任 −20）
 * ============================================================ */

type HearingMode = "annual" | "crisis" | "impeach";
type SeatStance = "for" | "swing" | "against";

interface HearingSeat {
  id: HearingSeatId;
  name: string;
  focus: string;
  stance: SeatStance;
  note: string;
}

interface HearingCoachAttack {
  dirtId: string;
  title: string;
  summary: string;
  seatId: HearingSeatId;
  seatName: string;
  penalty: number;
}

interface HearingOption {
  id: string;
  label: string;
  hint: string;
  delta: number;
  seatTarget?: HearingSeatId;
  seatSteps?: number;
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
  coachAttack?: HearingCoachAttack | null;
  options: HearingOption[];
}

interface HearingFreeArgument {
  text: string;
  delta: number;
  seatSwings?: Partial<Record<HearingSeatId, number>>;
  cardId?: string;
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
  seats: HearingSeat[];
  charges: HearingCharge[];
  usedCoachDirtIds: string[];
  log: {
    speaker: string;
    topic: string;
    choice: string;
    delta: number;
    coachAttack?: string;
    card?: string;
    text: string;
  }[];
  outcome?: {
    tier:
      | "mandate"
      | "retained"
      | "probation"
      | "dismissed"
      | "impeach_win"
      | "impeach_fail"
      | "crisis_win"
      | "crisis_fail";
    title: string;
    summary: string;
    canSackCoachFree?: boolean;
    votesFor?: number;
  };
}

const SEAT_META: Record<HearingSeatId, { name: string; focus: string }> = {
  owner: { name: "俱乐部主席", focus: "老板原型与排位目标" },
  finance: { name: "财务股东代表", focus: "FFP、工资帽与引援 ROI" },
  fans: { name: "看台球迷代表", focus: "看台风向、青训与杠杆" },
  locker: { name: "更衣室队长团", focus: "更衣室稳定与派系誓言" },
  elder: { name: "体育元老委员", focus: "将帅秩序与职业操守" },
};

const STANCE_SCORE: Record<SeatStance, number> = {
  against: 0,
  swing: 10,
  for: 20,
};

function activeHearing(s): HearingSession | null {
  ensureDirector(s);
  const h = s.director.hearing;
  return h && h.active ? h : null;
}

function hearingVotesFor(seats: HearingSeat[]): number {
  return (seats || []).filter((x) => x.stance === "for").length;
}

function shiftSeatStance(seat: HearingSeat, steps: number, reason?: string): number {
  const order: SeatStance[] = ["against", "swing", "for"];
  const beforeIdx = order.indexOf(seat.stance);
  const nextIdx = clamp(beforeIdx + steps, 0, 2);
  seat.stance = order[nextIdx];
  if (reason) seat.note = reason;
  return STANCE_SCORE[seat.stance] - STANCE_SCORE[order[beforeIdx]];
}

function initBoardSeats(s, mode: HearingMode): HearingSeat[] {
  const rank = s.rank || playerRank(s) || 10;
  const target = s.board?.target_max_rank || 4;
  const met = rank <= target;
  const wg = wageOverInfo(s);
  const ffp = s.ffpMargin || 0;
  const rv = typeof ensureRival === "function" ? ensureRival(s) : null;
  const bias = rv?.seatBias || {};
  const debts = ensureLeverage(s).cards.filter((c) => c.kind === "debt");

  const calc = (id: HearingSeatId, rawScore: number, note: string): HearingSeat => {
    const b = bias[id] || 0;
    const vetoBonus = typeof hasPerk === "function" && hasPerk(s, "press_veto") ? 12 : 0;
    const adjusted = rawScore + b * 18 + vetoBonus - (mode === "impeach" ? 12 : 0);
    const stance: SeatStance =
      adjusted >= 65 ? "for" : adjusted >= 35 ? "swing" : "against";
    return {
      id,
      name: SEAT_META[id].name,
      focus: SEAT_META[id].focus,
      stance,
      note:
        b < 0
          ? `${note}（遭主帅提前游说）`
          : b > 0
            ? `${note}（总监已游说拉拢）`
            : note,
    };
  };

  const goldenEye = typeof hasGoldenEye === "function" && hasGoldenEye(s);
  const envoyPenalty = !!(
    s.director?.v35?.envoy?.active && (s.director.v35.envoy.clout || 0) >= 55
  );
  const ownerScore =
    (s.trust || 50) +
    (met ? 15 : -12) +
    (goldenEye ? 18 : 0) -
    (envoyPenalty ? 20 : 0) -
    debts.filter((d) => d.target === "owner").length * 16;
  const finScore =
    55 +
    (ffp >= 0 ? 18 : -20) +
    (goldenEye ? 12 : 0) -
    wg.tier * 14 -
    (s.leversUsed?.length || 0) * 8;
  const fanScore = s.fanMood === "fervent" ? 78 : s.fanMood === "hostile" ? 20 : 48;
  const facMajority =
    typeof factionOverview === "function" && factionOverview(s).hasMajority;
  const lockScore =
    (s.lockerRoom || 65) +
    (facMajority ? 14 : 0) -
    debts.filter((d) => d.target === "locker").length * 18;
  const elderScore = 52 + (met ? 12 : -8) - ((s.coach?.power || 0) >= 70 ? 15 : 0);

  return [
    calc(
      "owner",
      ownerScore,
      (met ? "肯定赛季达标" : "不满排位落差") +
        (goldenEye ? " · 点石成金光环" : "") +
        (envoyPenalty ? " · 空降顾问施压" : ""),
    ),
    calc(
      "finance",
      finScore,
      (ffp >= 0 && wg.tier === 0 ? "认可账本稳健" : "紧盯 FFP/工资帽") +
        (goldenEye ? " · 点石成金光环" : ""),
    ),
    calc("fans", fanScore, `看台「${fanMoodMeta(s).label}」`),
    calc(
      "locker",
      lockScore,
      `更衣室 ${s.lockerRoom}${facMajority ? " · 多数派挺总监" : ""}`,
    ),
    calc("elder", elderScore, (s.coach?.power || 0) >= 70 ? "忌惮将帅失衡" : "审视管理秩序"),
  ];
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
        topic: "第一轮质询 · 执教失职与主席票仓",
        statement: `总监，你坚持要免掉 ${coachName}（当前第 ${rank} 名 / 目标前 ${target}，话语权 ${s.coach?.power || 0}）。想拿走主席这一票，拿出硬证据来！`,
        options: [
          {
            id: "imp_1_sport",
            label: met
              ? "指责主帅固执己见、无视长期建队蓝图"
              : `摊开第 ${rank} 名积分榜，痛斥 ${coachName} 战术失灵`,
            hint: met ? "天平 +6 · 体育元老摇摆" : "天平 +12 · 拉拢「俱乐部主席」",
            delta: met ? 6 : 12,
            seatTarget: met ? "elder" : "owner",
            seatSteps: met ? 0 : 1,
            outcomeText: met
              ? "部分董事皱眉认为成绩尚可，主席席暂未松口。"
              : `冰冷的第 ${rank} 名积分榜让主席脸色铁青，开始动摇保帅念头。`,
          },
          {
            id: "imp_1_oath",
            label: "立下军令状：换帅后若本季不达标我自动辞职",
            hint: "天平 +10 · 拉拢「俱乐部主席」· 写入未偿血债",
            delta: 10,
            seatTarget: "owner",
            seatSteps: 1,
            sideEffect: { probationDebt: "紧急弹劾军令状：换帅后本季必须达标" },
            outcomeText: "你押上了个人乌纱帽，主席点头表示愿意给你一次换帅机会。",
          },
        ],
      },
      {
        id: "imp_2",
        speaker: coachName,
        topic: "第二轮攻防 · 引援账本与财务票仓",
        statement:
          worstSign && worstSign.profit < -1
            ? `${coachName} 拍案反击：总监花钱签的 ${worstSign.name} 账面亏损（ROI €${worstSign.profit}M），如今 FFP €${ffp}M，真正拖累球队的是管理层！`
            : !met || ffp < 0 || wg.tier > 0
              ? `${coachName} 当庭反咬：我在场上拼命，总监却在办公室里管不好预算与薪资（FFP €${ffp}M），现在还想拿我当替罪羊！`
              : `${coachName} 当庭反击：虽然眼下排在第 ${rank} 名且账面过得去（FFP €${ffp}M），但总监屡屡在转会和用人上越权抢功，根本不尊重教练组权威！`,
        options: [
          {
            id: "imp_2_staff",
            label:
              scoutLv >= 2 || cfoLv >= 2
                ? "请高星制服组宣读估值与 ROI 数据报告"
                : "亲自汇报薪资结构与青训长期资产账目",
            hint:
              scoutLv >= 2 || cfoLv >= 2
                ? "制服组背书 · 天平 +11 · 稳住「财务股东」"
                : "天平 +6",
            delta: scoutLv >= 2 || cfoLv >= 2 ? 11 : 6,
            seatTarget: "finance",
            seatSteps: scoutLv >= 2 || cfoLv >= 2 ? 1 : 0,
            staffBoost: scoutLv >= 2 || cfoLv >= 2,
            outcomeText:
              scoutLv >= 2 || cfoLv >= 2
                ? `高星制服组拿出详实估值与财务数据，硬生生顶住了 ${coachName} 的反咬并拉拢财务代表。`
                : "你尽力用账本数据自辩，勉强稳住财务董事态度。",
          },
          {
            id: "imp_2_budget",
            label: "承诺亲手兜底：新帅上任无需额外追加转会拨款",
            hint: "天平 +9 · 拉拢「财务股东」· 现金 −€3M",
            delta: 9,
            seatTarget: "finance",
            seatSteps: 1,
            sideEffect: { cash: -3 },
            outcomeText: "省钱承诺打动了财务股东代表，关键一票向你倾斜！",
          },
        ],
      },
      {
        id: "imp_3",
        speaker: "董事会主席",
        topic: "第三轮决胜 · 更衣室与看台票仓",
        statement: `最后两席决定胜负：更衣室稳定度 ${s.lockerRoom}，看台风向「${fanMoodMeta(s).label}」。此刻临阵换帅，你能压得住更衣室和看台吗？`,
        options: [
          {
            id: "imp_3_locker",
            label: captain
              ? `强调队长 ${captain.name} 与多数球员支持俱乐部制度`
              : "承诺换帅后立即召开更衣室闭门会议稳军心",
            hint: s.lockerRoom >= 65 ? "更衣室稳定 · 天平 +10 · 拉拢「队长团」" : "天平 +5",
            delta: s.lockerRoom >= 65 ? 10 : 5,
            seatTarget: "locker",
            seatSteps: s.lockerRoom >= 65 ? 1 : 0,
            outcomeText:
              s.lockerRoom >= 65
                ? "更衣室并未失控，队长团代表点头站向管理层。"
                : "更衣室暗流涌动，队长团对临阵换帅仍有顾虑。",
          },
          {
            id: "imp_3_pr",
            label: "调动公关团队正面回应看台、承担全部舆论压力",
            hint: (s.staff?.pr?.level || 1) >= 2 ? "高星公关 · 天平 +11 · 拉拢「看台代表」" : "天平 +7",
            delta: (s.staff?.pr?.level || 1) >= 2 ? 11 : 7,
            seatTarget: "fans",
            seatSteps: (s.staff?.pr?.level || 1) >= 2 ? 1 : 0,
            outcomeText: "公关预案让看台与舆论代表看到了你的担当。",
          },
        ],
      },
    ];
  }

  return [
    {
      id: "aud_1",
      speaker: ownerName,
      topic: "第一轮质询 · 赛季排位与主席票仓",
      statement: met
        ? `球队排在第 ${rank} 名达成了「${s.board.goal_label}」，但董事会仍在审视你与 ${coachName} 之间的权力摩擦（话语权 ${s.coach?.power || 0}）。`
        : `董事会明确要求「${s.board.goal_label}」，目前却排在第 ${rank} 名！作为体育总监，你怎么解释这次竞技滑坡？`,
      options: [
        {
          id: "aud_1_own",
          label: "主动揽责并提交下阶段针对性补强路线图",
          hint: "天平 +10 · 稳住「俱乐部主席」",
          delta: 10,
          seatTarget: "owner",
          seatSteps: 1,
          outcomeText: "你冷静承担管理责任并给出路线图，赢得温和派董事点头。",
        },
        {
          id: "aud_1_blame",
          label: `将战绩波动归咎于 ${coachName} 战术僵化与用人固执`,
          hint: "天平 +12 · 拉拢「体育元老」· 主帅关系 −20",
          delta: 12,
          seatTarget: "elder",
          seatSteps: 1,
          sideEffect: { relation: -20 },
          outcomeText: `你把矛头指向教练组，体育元老若有所思，但 ${coachName} 脸色铁青。`,
        },
      ],
    },
    {
      id: "aud_2",
      speaker: "财务与转会委员会",
      topic: "第二轮质询 · 财政红线与财务票仓",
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
          hint: cfoLv >= 2 || scoutLv >= 2 ? "制服组加分 · 天平 +14 · 拉拢「财务股东」" : "天平 +8",
          delta: cfoLv >= 2 || scoutLv >= 2 ? 14 : 8,
          seatTarget: "finance",
          seatSteps: 1,
          staffBoost: cfoLv >= 2 || scoutLv >= 2,
          outcomeText:
            cfoLv >= 2 || scoutLv >= 2
              ? "详实的资产增值报表堵住了股东的嘴，财务代表投下赞成票。"
              : "你逐项解释了账本结构，财务委员会勉强接受。",
        },
        {
          id: "aud_2_pledge",
          label: "承诺下一窗口收紧预算并优先消化高薪冗员",
          hint: "天平 +11 · 信任 +2 · 拉拢「财务股东」",
          delta: 11,
          seatTarget: "finance",
          seatSteps: 1,
          sideEffect: { trust: 2 },
          outcomeText: "财政克制承诺让资本方吃下定心丸。",
        },
      ],
    },
    {
      id: "aud_3",
      speaker: s.coach ? `${coachName} / 看台代表` : "俱乐部股东与看台代表",
      topic: "第三轮质询 · 更衣室、看台与实权归属",
      statement: `当前更衣室稳定度 ${s.lockerRoom}，看台风向「${fanMoodMeta(s).label}」。反对派质疑你是否还有资格继续独揽转会与人事拍板权。`,
      options: [
        {
          id: "aud_3_compromise",
          label: "适当放权安抚：承诺重大引援将与教练组共同签字",
          hint: "天平 +10 · 稳住「体育元老」· 主帅话语权 +12",
          delta: 10,
          seatTarget: "elder",
          seatSteps: 1,
          sideEffect: { power: 12 },
          outcomeText: "你用让渡部分话语权换取元老派妥协，暂时稳住了局面。",
        },
        {
          id: "aud_3_firm",
          label: "强硬捍卫现代总监制：绝不退回主帅独断旧时代",
          hint: s.lockerRoom >= 62 ? "更衣室尚稳 · 天平 +12 · 拉拢「队长团」" : "风险硬刚 · 天平 +6",
          delta: s.lockerRoom >= 62 ? 12 : 6,
          seatTarget: "locker",
          seatSteps: s.lockerRoom >= 62 ? 1 : 0,
          sideEffect: { power: -5 },
          outcomeText:
            s.lockerRoom >= 62
              ? "你掷地有声的表态配合稳定的更衣室数据，赢得队长团与主席赞赏。"
              : "强硬表态激起保守派反感，票数险象环生。",
        },
      ],
    },
  ];
}

// 双方当庭互殴核心：每轮开场若主帅暗牌库有黑料，主帅先拍出 1 张「总监黑料」砸对应席位！
function triggerCoachRoundAttack(s, h: HearingSession) {
  if (!s.coach || typeof ensureRival !== "function") return null;
  const charge = h.charges[h.roundIndex];
  if (!charge || charge.coachAttack !== undefined) return charge?.coachAttack || null;
  const rv = ensureRival(s);
  const avail = rv.dirt.filter((d) => !h.usedCoachDirtIds.includes(d.id));
  if (!avail.length) {
    charge.coachAttack = null;
    return null;
  }
  // 优先选强度最高、切合本轮的把柄发难
  const chosen = avail.slice().sort((a, b) => b.strength - a.strength)[0];
  h.usedCoachDirtIds.push(chosen.id);
  chosen.revealed = true;
  const seat = h.seats.find((x) => x.id === chosen.seatTarget) || h.seats[0];
  const penalty = 6 + chosen.strength * 3; // 9 / 12 / 15 分重击
  if (seat) {
    shiftSeatStance(seat, -1, `遭主帅拍出「${chosen.title}」动摇`);
  }
  h.verdict = clamp(h.verdict - penalty, 0, 100);
  charge.coachAttack = {
    dirtId: chosen.id,
    title: chosen.title,
    summary: chosen.summary,
    seatId: seat.id,
    seatName: seat.name,
    penalty,
  };
  return charge.coachAttack;
}

// 为当前听证会轮次动态附加金色【亮牌反杀】选项（既加天平又翻盘关键席位）。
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
  const matched = cards.filter((c) => preferred.includes(c.code)).slice(0, 2);
  const picks = matched.length
    ? matched
    : cards.filter((c) => c.strength >= 3).slice(0, 1);

  const cardSeatMap: Record<string, HearingSeatId> = {
    dirt_kickback: "owner",
    dirt_mole_tape: "elder",
    dirt_coach_affair: "owner",
    dirt_fake_bid: "finance",
    dirt_medical_file: "finance",
    dirt_press_wave: "fans",
    favor_owner_owe: "owner",
    favor_locker_owe: "locker",
    favor_agent_owe: "finance",
    favor_coach_owe: "elder",
  };

  for (const card of picks) {
    const bonus =
      card.code === "dirt_kickback" || card.code === "dirt_mole_tape"
        ? 25
        : card.code === "favor_locker_owe" || card.code === "dirt_coach_affair"
          ? 22
          : card.code === "favor_owner_owe"
            ? 20
            : 18;
    const isCoachHit = [
      "dirt_kickback",
      "dirt_mole_tape",
      "dirt_coach_affair",
      "favor_locker_owe",
    ].includes(card.code);
    const targetSeat = charge.coachAttack?.seatId || cardSeatMap[card.code] || "owner";
    const seatName = SEAT_META[targetSeat]?.name || "关键席位";
    base.push({
      id: "lev_" + card.id,
      cardId: card.id,
      cardCode: card.code,
      label: `【亮牌反杀】当庭拍出「${card.title}」`,
      hint: `消耗筹码 · 强翻「${seatName}」· 天平 +${bonus}${charge.coachAttack ? " · 粉碎主帅攻势" : ""}`,
      delta: bonus,
      seatTarget: targetSeat,
      seatSteps: 2,
      sideEffect: isCoachHit ? { power: -20 } : { trust: 3 },
      outcomeText: `全场哗然！你在会议桌上当众亮出【${card.title}】（${card.summary}），直接翻转「${seatName}」站队（天平 +${bonus}）！`,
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
  const seats = initBoardSeats(s, mode);
  const seatSum = seats.reduce((a, x) => a + STANCE_SCORE[x.stance], 0);

  let initial = 0;
  let threshold = 60;
  if (mode === "impeach") {
    threshold = 70;
    const coachPowerDrag =
      (s.coach?.power || 0) >= 70 ? -8 : (s.coach?.power || 0) >= 50 ? -3 : 4;
    initial = clamp(
      Math.round(
        (s.trust || 50) * 0.3 +
          seatSum * 0.25 +
          (met ? 6 : 4) +
          coachPowerDrag +
          moodBonus * 0.4 -
          debtPenalty,
      ),
      15,
      58,
    );
  } else {
    threshold = 60;
    initial = clamp(
      Math.round(
        (s.trust || 50) * 0.32 +
          seatSum * 0.32 +
          (met ? 14 : 0) +
          moodBonus * 0.5 -
          debtPenalty,
      ),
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
    seats,
    charges: buildHearingCharges(s, mode),
    usedCoachDirtIds: [],
    log: [],
  };
  s.director.hearing = h;
  // 开庭第一轮即触发主帅先手发难（若主帅攒有你的黑料）
  triggerCoachRoundAttack(s, h);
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
    `5 席闭门听证开启（需天平 ≥ ${h.threshold} 分或 ≥4 票方可免职主帅；失败将遭信任 −20 反噬）。`,
    "warn",
  );
  return { ok: true, hearing: h, message: "紧急董事会已召开，进入 5 席 3 轮弹劾听证！" };
}

function shouldTriggerAnnualInquiry(s): boolean {
  if (!s || s.gameOver) return false;
  const wg = typeof wageOverInfo === "function" ? wageOverInfo(s) : { tier: 0 };
  const ffpDeficit = (s.ffpMargin || 0) < 0;
  const lowTrust = (s.trust || 0) < 40;
  const badMiss = !!(s.audit && !s.audit.met && (s.audit.missBy || 0) >= 3);
  return ffpDeficit || wg.tier >= 2 || lowTrust || badMiss;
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
  const coup = !!s.coach && (s.coach.power || 0) >= 85 && (s.coach.relation ?? 60) < 58;
  const meltdown = (s.ownerOutOfTargetStreak || 0) >= 3 && s.trust < 40;
  if (!coup && !meltdown) return null;
  s.director.crisisHearingSeason = s.season;
  const h = createHearing(s, "crisis");
  addNews(
    s,
    "board",
    "权力危机",
    coup
      ? `${s.coach.name} 联合董事发起夺权质询！`
      : "战绩持续滑坡，董事会启动紧急问责听证！",
    "请立即进入「董事会听证会」完成 5 席 3 轮质询答辩以守住实权。",
    "danger",
  );
  return h;
}

function dismissCoachFree(s) {
  s.coach = null;
  if (typeof recordCoachTerm === "function") recordCoachTerm(s, s.clubId, null);
  if (typeof closeCoachAgreements === "function") closeCoachAgreements(s);
  if (typeof clearRivalOnCoachExit === "function") clearRivalOnCoachExit(s);
  s.bet = null;
}

function finishHearing(s, h: HearingSession) {
  h.active = false;
  h.resolved = true;
  const v = h.verdict;
  const votesFor = hearingVotesFor(h.seats);
  const coachName = s.coach?.name || "原主帅";

  if (h.mode === "impeach") {
    const won = v >= h.threshold || votesFor >= 4;
    if (won) {
      dismissCoachFree(s);
      s.trust = clamp(s.trust + 8, 0, 100);
      h.outcome = {
        tier: "impeach_win",
        title: "弹劾成功 · 主帅即刻免职",
        summary: `5 席表决 ${votesFor}/5 赞成（天平 ${v}/${h.threshold}）！董事会批准零违约金解除 ${coachName} 职务，你的实权大涨（老板信任 +8）。请尽快任命新帅或临时主帅！`,
        votesFor,
      };
      addNews(s, "board", "政变大胜", h.outcome.title, h.outcome.summary, "good");
      if (typeof remember === "function") remember(s, h.outcome.summary, null, "决策");
      if (typeof recordHighlightMoment === "function") {
        recordHighlightMoment(s, {
          kind: "impeach",
          kicker: "欧洲足球报 · 董事会号外",
          headline: `${votesFor}: ${5 - votesFor}！总监弹劾 ${coachName} 绝杀成功`,
          subline: `零违约金免职 ｜ 董事会信任飙升至 ${Math.round(s.trust)}`,
          metrics: [
            `董事会票数：${votesFor}/5 赞成`,
            `听证会天平：${v}/${h.threshold}`,
            `节约违约金：零成本免职`,
            `董事会信任：${Math.round(s.trust)}/100`,
          ],
          quote: h.outcome.summary,
          fanQuote: `凌晨官宣！总监在董事会当庭亮牌把主帅送走了，这就是足坛纸牌屋！`,
          tone: "rose",
        });
      }
    } else {
      s.trust = clamp(s.trust - 20, 0, 100);
      if (s.coach) {
        s.coach.power = clamp(s.coach.power + 20, 0, 100);
        s.coach.relation = clamp(s.coach.relation - 35, 0, 100);
      }
      s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
      h.outcome = {
        tier: "impeach_fail",
        title: "弹劾失败 · 惨遭董事会反噬",
        summary: `5 席表决仅 ${votesFor}/5 赞成（天平 ${v}/${h.threshold}）！未能干掉 ${coachName}，主席震怒认为你轻率挑起内耗：董事会信任 −20、主帅话语权 +20、主帅关系 −35！`,
        votesFor,
      };
      addNews(s, "board", "政变反噬", h.outcome.title, h.outcome.summary, "danger");
      if (typeof remember === "function") remember(s, h.outcome.summary, null, "决策");
    }
    syncDominion(s);
    checkFailures(s);
    return h.outcome;
  }

  if (h.mode === "crisis") {
    if (v >= h.threshold || votesFor >= 3) {
      if (s.coach) s.coach.power = clamp(s.coach.power - 18, 0, 100);
      s.trust = clamp(s.trust + 5, 0, 100);
      h.outcome = {
        tier: "crisis_win",
        title: "听证会过关 · 稳住实权",
        summary: `5 席表决 ${votesFor}/5 支持（天平 ${v}/${h.threshold}）！你在董事会上成功击退发难，主帅话语权 −18，老板信任 +5。`,
        votesFor,
      };
      addNews(s, "board", "听证过关", h.outcome.title, h.outcome.summary, "good");
    } else {
      if (s.coach) s.coach.power = clamp(s.coach.power + 15, 0, 100);
      s.trust = clamp(s.trust - 12, 0, 100);
      h.outcome = {
        tier: "crisis_fail",
        title: "听证会失守 · 权力受损",
        summary: `5 席表决仅 ${votesFor}/5 支持（天平 ${v}/${h.threshold}），反对派占了上风：老板信任 −12，主帅话语权 +15！`,
        votesFor,
      };
      addNews(s, "board", "听证失利", h.outcome.title, h.outcome.summary, "danger");
    }
    syncDominion(s);
    checkFailures(s);
    return h.outcome;
  }

  // annual T12 年度权力听证会四档判决
  if (v >= 80 || votesFor >= 5) {
    s.trust = clamp(s.trust + 8, 0, 100);
    if (s.coach) s.coach.power = clamp(s.coach.power - 20, 0, 100);
    if (s.audit) {
      s.audit.newTrust = s.trust;
      s.audit.budgetNext = round1((s.audit.budgetNext || 20) * 1.1);
      s.audit.notes.push(
        `董事会 5 席听证完胜（${votesFor}/5 票 · ${v} 分）：大权独揽，信任 +8，下季预算 +10%`,
      );
      if (s.gameOver?.type === "audit_fired" && s.trust > 0) s.gameOver = null;
    }
    h.outcome = {
      tier: "mandate",
      title: "大权独揽 · 听证会完胜",
      summary: `5 席斩获 ${votesFor}/5 支持（天平 ${v} 分）！董事会授予你绝对主导权：信任 +8、下季预算 +10%，且可零违约金清洗现任主帅！`,
      canSackCoachFree: !!s.coach,
      votesFor,
    };
  } else if (v >= 60 || votesFor >= 3) {
    s.trust = clamp(s.trust + 2, 0, 100);
    if (s.audit) {
      s.audit.newTrust = s.trust;
      s.audit.notes.push(`董事会 5 席听证过关（${votesFor}/5 票 · ${v} 分）：稳步留任，信任 +2`);
    }
    h.outcome = {
      tier: "retained",
      title: "稳步留任 · 听证会过关",
      summary: `5 席收获 ${votesFor}/5 支持（天平 ${v} 分），董事会认可你的年度执掌，批准留任开启下赛季。`,
      votesFor,
    };
  } else if (v >= 45) {
    s.director.probationSeason = s.season + 1;
    if (s.audit) {
      s.audit.budgetNext = round1((s.audit.budgetNext || 15) * 0.9);
      s.audit.notes.push(
        `董事会听证会险过（${votesFor}/5 票 · ${v} 分）：戴罪立功，下季预算打九折并背负军令状考核`,
      );
      if (s.gameOver?.type === "audit_fired" && s.trust >= 15) s.gameOver = null;
    }
    h.outcome = {
      tier: "probation",
      title: "戴罪立功 · 留任察看",
      summary: `5 席仅得 ${votesFor}/5 支持（天平 ${v} 分），惊险保住总监职位，但下季预算打九折且背上董事会军令状。`,
      votesFor,
    };
  } else {
    s.trust = clamp(s.trust - 15, 0, 100);
    if (s.audit) {
      s.audit.newTrust = s.trust;
      s.audit.notes.push(`董事会听证会失守（${votesFor}/5 票 · ${v} 分）：信任 −15，遭罢免解职`);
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
      summary: `5 席表决惨败（${votesFor}/5 票 · 天平 ${v} 分）！董事会正式解除你的职务，你与 ${s.clubName} 结下恩怨。`,
      votesFor,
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

  // 年度听证会结束，清零本季双方筹码与黑料。
  resetSeasonLeverage(s);
  if (typeof resetRivalForNewSeason === "function") resetRivalForNewSeason(s);
  addNews(
    s,
    "board",
    "年度听证",
    h.outcome.title,
    h.outcome.summary,
    h.outcome.tier === "dismissed"
      ? "danger"
      : h.outcome.tier === "probation"
        ? "warn"
        : "good",
  );
  syncDominion(s);
  return h.outcome;
}

function submitHearingChoice(
  s,
  optionId: string,
  freeArgument?: HearingFreeArgument | null,
) {
  const h = activeHearing(s);
  if (!h) return { ok: false, message: "当前没有进行中的董事会听证会。" };
  const charge = h.charges[h.roundIndex];
  if (!charge) return { ok: false, message: "听证会轮次异常。" };

  let usedCardTitle = "";
  let choiceLabel = "";
  let delta = 0;
  let outcomeText = "";

  if (freeArgument) {
    // 路线 B 插槽：允许自由辩词 + 外部评判直接翻盘 5 席票仓
    if (freeArgument.cardId) {
      const consumed = consumeLeverage(s, freeArgument.cardId);
      if (!consumed) return { ok: false, message: "所选筹码牌已失效。" };
      usedCardTitle = consumed.title;
    }
    delta = clamp(Math.round(freeArgument.delta || 0), -20, 30);
    choiceLabel = freeArgument.text.slice(0, 60);
    outcomeText = `自由辩护生效：${freeArgument.text}`;
    for (const [sid, step] of Object.entries(freeArgument.seatSwings || {})) {
      const seat = h.seats.find((x) => x.id === sid);
      if (seat && step) shiftSeatStance(seat, step, "受你的当庭辩护打动");
    }
  } else {
    const opts = hearingOptionsForCurrentRound(s);
    const opt = opts.find((o) => o.id === optionId);
    if (!opt) return { ok: false, message: "无效的听证会应答选项。" };
    if (opt.cardId) {
      const consumed = consumeLeverage(s, opt.cardId);
      if (!consumed) return { ok: false, message: "所选筹码牌已失效。" };
      usedCardTitle = consumed.title;
    }
    delta = opt.delta;
    choiceLabel = opt.label;
    outcomeText = opt.outcomeText;

    if (opt.seatTarget && opt.seatSteps) {
      const seat = h.seats.find((x) => x.id === opt.seatTarget);
      if (seat) {
        shiftSeatStance(
          seat,
          opt.seatSteps,
          usedCardTitle ? `被【${usedCardTitle}】震撼改投` : "认可你的答辩立场",
        );
      }
    }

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
  }

  h.verdict = clamp(h.verdict + delta, 0, 100);
  h.log.push({
    speaker: charge.speaker,
    topic: charge.topic,
    choice: choiceLabel,
    delta,
    coachAttack: charge.coachAttack ? `${charge.coachAttack.title} (−${charge.coachAttack.penalty})` : undefined,
    card: usedCardTitle || undefined,
    text: outcomeText,
  });
  h.roundIndex += 1;

  if (h.roundIndex >= h.charges.length) {
    const outcome = finishHearing(s, h);
    return { ok: true, finished: true, outcome, message: outcome.summary };
  }
  // 进入下一轮前，主帅若还有剩余黑料，立即发动新一轮当庭攻击！
  triggerCoachRoundAttack(s, h);
  return { ok: true, finished: false, message: outcomeText };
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
