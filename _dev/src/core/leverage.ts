/* ============================================================
 * 足球总监模拟器 v3 · 筹码账本（把柄 × 人情 × 血债）与默认自动托管
 * - 手牌上限 6 张，每季 T12 听证会结算/跨季时全额清零
 * - 常规行政杂务（大名单/设施票价/常规医疗）默认托管，可随时切回手动
 * - 暗查取证 AP 动作 + 事件/截止日金色【亮牌破局】
 * ============================================================ */

const LEVERAGE_CAP = 6;

const DEFAULT_DELEGATION = {
  roster: true,
  operations: true,
  medical: true,
};

type DelegationKey = "roster" | "operations" | "medical";

interface LeverageCard {
  id: string;
  kind: "dirt" | "favor" | "debt";
  code: string;
  title: string;
  summary: string;
  target: "owner" | "coach" | "locker" | "agent" | "media";
  actorId?: string;
  createdTurn: number;
  season: number;
  strength: 1 | 2 | 3;
}

const LEVERAGE_CATALOG: Record<
  string,
  {
    kind: "dirt" | "favor" | "debt";
    title: string;
    target: "owner" | "coach" | "locker" | "agent" | "media";
    strength: 1 | 2 | 3;
    defaultSummary: string;
    usageHint: string;
    canDeadline?: boolean;
  }
> = {
  dirt_kickback: {
    kind: "dirt",
    title: "回扣资金链实锤",
    target: "coach",
    strength: 3,
    defaultSummary: "查明主帅力荐溢价引援与关联经纪账户存在异常回流。",
    usageHint: "权斗压制主帅 −30 / 听证会核弹反杀 (+25) / 零违约金免职",
  },
  dirt_mole_tape: {
    kind: "dirt",
    title: "内鬼泄密铁证",
    target: "coach",
    strength: 3,
    defaultSummary: "金丝雀钓鱼截获的密件外泄铁证，已被留作暗棋。",
    usageHint: "无损破局媒体甩锅或泄密事件 / 听证会反转局势 (+25)",
  },
  dirt_coach_affair: {
    kind: "dirt",
    title: "主帅私联下家照",
    target: "coach",
    strength: 2,
    defaultSummary: "公关暗访拍到主帅经纪人与外部豪门代表秘密会面。",
    usageHint: "压制主帅施压 −22 / 听证会反咬失职 (+22)",
  },
  dirt_fake_bid: {
    kind: "dirt",
    title: "假报价拆穿档案",
    target: "agent",
    strength: 2,
    defaultSummary: "核实经纪人宣称的死敌截胡纯属抬价放风。",
    usageHint: "事件或截止日直接砍价 20% / 抵消经纪人强买人情债",
    canDeadline: true,
  },
  dirt_medical_file: {
    kind: "dirt",
    title: "旧伤隐瞒报告",
    target: "agent",
    strength: 2,
    defaultSummary: "队医密档显示目标球员存在未披露的陈旧性膝踝伤史。",
    usageHint: "破局体检翻车与伤病逼宫 / 谈判或截止日强压要价",
    canDeadline: true,
  },
  dirt_press_wave: {
    kind: "dirt",
    title: "看台与媒体定调权",
    target: "media",
    strength: 2,
    defaultSummary: "通过名记深度专访提前掌控了主场舆论风向。",
    usageHint: "抵消舆论丑闻与看台降档 / 听证会甩锅稳盘 (+18)",
    canDeadline: true,
  },
  favor_coach_owe: {
    kind: "favor",
    title: "主帅投名状",
    target: "coach",
    strength: 2,
    defaultSummary: "危难时你力保其帅位，主帅欠下一次公开站队人情。",
    usageHint: "化解更衣室雪藏冲突 / 压低主帅媒体施压",
  },
  favor_owner_owe: {
    kind: "favor",
    title: "老板的默许",
    target: "owner",
    strength: 3,
    defaultSummary: "你顺应了主席意志，换来一次关键时刻的政治庇护。",
    usageHint: "听证会强行免死加分 (+20) / 危机问责免扣信任",
  },
  favor_locker_owe: {
    kind: "favor",
    title: "更衣室誓言",
    target: "locker",
    strength: 2,
    defaultSummary: "你力挺队长与队内骨干预留，更衣室核心愿为你站台。",
    usageHint: "平息罢训兵变 / 听证会力挺总监 (+22，削主帅话语权 −20)",
  },
  favor_agent_owe: {
    kind: "favor",
    title: "经纪人暗门",
    target: "agent",
    strength: 2,
    defaultSummary: "超级经纪公司欠下人情，承诺在关键交易时开绿灯。",
    usageHint: "截止日 1 小时加急保送免超时 / 压低转会或续约阻力",
    canDeadline: true,
  },
  debt_owed: {
    kind: "debt",
    title: "未偿血债",
    target: "owner",
    strength: 2,
    defaultSummary: "尚未履行的政治承诺或人情债，听证会上将被政敌当众发难。",
    usageHint: "不可主动丢弃；未履约将拉低听证会天平 (−10)",
  },
};

function ensureDelegation(s) {
  ensureDirector(s);
  const cur = s.director.delegation;
  if (!cur || typeof cur !== "object") {
    s.director.delegation = { ...DEFAULT_DELEGATION };
  } else {
    if (typeof cur.roster !== "boolean") cur.roster = true;
    if (typeof cur.operations !== "boolean") cur.operations = true;
    if (typeof cur.medical !== "boolean") cur.medical = true;
  }
  return s.director.delegation as Record<DelegationKey, boolean>;
}

function setDelegation(s, key: DelegationKey, enabled: boolean) {
  const del = ensureDelegation(s);
  if (!(key in DEFAULT_DELEGATION))
    return { ok: false, message: "未知托管项目。" };
  del[key] = !!enabled;
  if (key === "roster" && enabled) {
    // 切回大名单自动托管时释放手工锁定，回归最优报名表。
    delete s.director.registration;
  }
  const labels: Record<DelegationKey, string> = {
    roster: "大名单注册",
    operations: "设施与票价运营",
    medical: "常规伤病疗程",
  };
  return {
    ok: true,
    message: `${labels[key]}已切换为「${enabled ? "制服组自动托管" : "总监手动管理"}」`,
  };
}

// 常规杂务托管：仅做零现金损耗的稳健维护，不擅自替玩家花钱建工程或锁死手动医疗选项。
function runAutoDelegation(s) {
  if (!s || s.gameOver || footballWorld(s)?.unemployed) return;
  const del = ensureDelegation(s);
  if (del.roster && s.director.registration) {
    const cur = currentRoster(s);
    const totals = rosterTotals(cur, s.clubId, squadRules(s.league));
    if (totals.block) delete s.director.registration;
  }
}

function ensureLeverage(s) {
  ensureDirector(s);
  let lev = s.director.leverage;
  if (!lev || typeof lev !== "object" || !Array.isArray(lev.cards)) {
    lev = s.director.leverage = {
      season: s.season || 1,
      seq: 0,
      cards: [],
    };
  }
  // 跨季自动清零（兜底防漏清）。
  if (lev.season !== s.season) {
    lev.cards = [];
    lev.season = s.season;
  }
  return lev as { season: number; seq: number; cards: LeverageCard[] };
}

function resetSeasonLeverage(s) {
  const lev = ensureLeverage(s);
  const dropped = lev.cards.length;
  lev.cards = [];
  lev.season = s.season;
  return dropped;
}

function listLeverage(s): LeverageCard[] {
  return ensureLeverage(s).cards.slice();
}

function grantLeverage(
  s,
  code: string,
  opts?: {
    title?: string;
    summary?: string;
    target?: "owner" | "coach" | "locker" | "agent" | "media";
    actorId?: string;
    strength?: 1 | 2 | 3;
    silent?: boolean;
  },
) {
  const meta = LEVERAGE_CATALOG[code];
  if (!meta) return { ok: false, message: "未知筹码类型。" };
  const lev = ensureLeverage(s);
  const target = opts?.target || meta.target;
  const actorId = opts?.actorId || "";

  // 非血债的同类牌若已持有，则合并强化等级避免占满手牌。
  if (meta.kind !== "debt") {
    const existing = lev.cards.find(
      (c) => c.code === code && (c.actorId || "") === actorId,
    );
    if (existing) {
      existing.strength = Math.min(3, Math.max(existing.strength, opts?.strength || meta.strength) + 1) as 1 | 2 | 3;
      if (opts?.summary) existing.summary = opts.summary;
      return { ok: true, upgraded: true, card: existing, message: `筹码升级：${existing.title}（强度 ${existing.strength}★）` };
    }
  }

  let replacedTitle = "";
  if (lev.cards.length >= LEVERAGE_CAP) {
    const removable = lev.cards
      .map((c, idx) => ({ c, idx }))
      .filter((x) => x.c.kind !== "debt")
      .sort((a, b) => a.c.strength - b.c.strength || a.c.createdTurn - b.c.createdTurn);
    if (!removable.length) {
      return { ok: false, message: "筹码位已被未偿血债占满，需先履约清理。" };
    }
    const drop = removable[0];
    replacedTitle = drop.c.title;
    lev.cards.splice(drop.idx, 1);
  }

  lev.seq = (lev.seq || 0) + 1;
  const card: LeverageCard = {
    id: `lev_s${s.season}_${lev.seq}`,
    kind: meta.kind,
    code,
    title: opts?.title || meta.title,
    summary: opts?.summary || meta.defaultSummary,
    target,
    actorId: actorId || undefined,
    createdTurn: absTurn(s),
    season: s.season,
    strength: opts?.strength || meta.strength,
  };
  lev.cards.push(card);
  if (typeof remember === "function") {
    remember(
      s,
      `筹码入账「${card.title}」：${card.summary}`,
      null,
      meta.kind === "debt" ? "承诺" : "决策",
    );
  }
  if (!opts?.silent) {
    addNews(
      s,
      "board",
      meta.kind === "debt" ? "政治欠债" : meta.kind === "dirt" ? "绝密把柄" : "政治人情",
      `获得筹码：${card.title}`,
      `${card.summary}${replacedTitle ? `（手牌已满，自动替下「${replacedTitle}」）` : ""}`,
      meta.kind === "debt" ? "warn" : "good",
    );
  }
  return { ok: true, card, replacedTitle, message: `获得筹码【${card.title}】` };
}

function discardLeverage(s, cardId: string) {
  const lev = ensureLeverage(s);
  const idx = lev.cards.findIndex((c) => c.id === cardId);
  if (idx < 0) return { ok: false, message: "未找到该筹码牌。" };
  const card = lev.cards[idx];
  if (card.kind === "debt")
    return { ok: false, message: "未偿血债无法主动丢弃，只能履约消除或承受听证会追责。" };
  lev.cards.splice(idx, 1);
  return { ok: true, message: `已销毁筹码【${card.title}】` };
}

function consumeLeverage(s, cardId: string) {
  const lev = ensureLeverage(s);
  const idx = lev.cards.findIndex((c) => c.id === cardId);
  if (idx < 0) return null;
  const [card] = lev.cards.splice(idx, 1);
  // 入口众多，统一在成功出牌时登记一次。
  remember(s, "使用筹码「" + card.title + "」", null, "管理");
  return card;
}

function settleDebt(s, codeOrActor: string, rewardFavorCode?: string) {
  const lev = ensureLeverage(s);
  const idx = lev.cards.findIndex(
    (c) =>
      c.kind === "debt" &&
      (c.id === codeOrActor ||
        c.actorId === codeOrActor ||
        c.target === codeOrActor ||
        c.title.includes(codeOrActor)),
  );
  if (idx < 0) return false;
  lev.cards.splice(idx, 1);
  if (rewardFavorCode && LEVERAGE_CATALOG[rewardFavorCode]) {
    grantLeverage(s, rewardFavorCode, {
      summary: "如约兑现先前承诺，反手攒下宝贵政治人情。",
    });
  }
  return true;
}

/* ---------- 暗查取证与直接亮牌敲打（升级 AP 权谋手段） ---------- */
const INVESTIGATE_META = {
  coach_kickback: {
    label: "暗查引援资金流",
    staff: "chief_scout",
    code: "dirt_kickback",
    desc: "由首席球探与财务联手核查主帅力荐引援的真实估值与佣金流向。",
  },
  coach_affair: {
    label: "公关盯梢主帅动向",
    staff: "pr",
    code: "dirt_coach_affair",
    desc: "由媒体公关官核查主帅经纪人近期是否私下接触外部俱乐部。",
  },
  agent_bluff: {
    label: "拆穿经纪人假抬价",
    staff: "pr",
    code: "dirt_fake_bid",
    desc: "由公关与球探交叉核实市场上流传的“死敌截胡”是否属实。",
  },
  press_wave: {
    label: "主导专访控盘舆论",
    staff: "pr",
    code: "dirt_press_wave",
    desc: "由公关官安排独家专访定调建队功绩，提前攥紧媒体与看台话语权。",
  },
} as const;

type InvestigateScope = keyof typeof INVESTIGATE_META;

function apInvestigate(s, scope: InvestigateScope) {
  ensureLeverage(s);
  const meta = INVESTIGATE_META[scope];
  if (!meta) return { ok: false, message: "未知暗查方向。" };
  if (
    (scope === "coach_kickback" || scope === "coach_affair") &&
    !s.coach
  ) {
    return { ok: false, message: "当前帅位空缺，无需暗查主帅。" };
  }
  const useKey = "inv_" + scope;
  if (s.apUsesThisRound?.[useKey])
    return { ok: false, message: `本回合已执行过「${meta.label}」。` };

  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;
  s.apUsesThisRound[useKey] = true;

  const openings =
    typeof investigationOpenings === "function"
      ? investigationOpenings(s)
      : null;
  let chance = openings?.[scope]?.chance ?? 0.55;
  chance = clamp(chance, 0.2, 0.95);
  const isCoachProbe = scope === "coach_kickback" || scope === "coach_affair";
  if (isCoachProbe && typeof addCoachHeat === "function") {
    addCoachHeat(s, 22);
  }

  if (rng() < chance) {
    const actorId = isCoachProbe ? s.coach?.coach_id : undefined;
    const summaryMap: Record<InvestigateScope, string> = {
      coach_kickback: `核查坐实：${s.coach?.name || "主帅"}力荐目标溢价异常，经纪人存在疑似回扣关联。`,
      coach_affair: `暗访截获：${s.coach?.name || "主帅"}团队近期曾私下接洽外部俱乐部试探下家。`,
      agent_bluff: "交叉查证：传闻中的豪门截胡纯属经纪人放风造势，我方掌握议价主动。",
      press_wave: "专访反响极佳，主流体育媒体已站在俱乐部长期建队路线一边。",
    };
    const granted = grantLeverage(s, meta.code, {
      actorId,
      summary: summaryMap[scope],
    });
    return {
      ok: true,
      success: true,
      card: granted.card,
      message: `${meta.label}得手！${granted.message}${isCoachProbe ? "（主帅警觉度上升）" : ""}`,
    };
  }

  let backlash = "";
  if (isCoachProbe && s.coach) {
    s.coach.relation = clamp(s.coach.relation - 3, 0, 100);
    if (typeof addCoachHeat === "function") addCoachHeat(s, 15);
    backlash = `打草惊蛇！${s.coach.name} 警觉度飙升（关系 −3），可能提前洗白证据或反向搜证。`;
  } else {
    backlash = "暂无明显破绽，暂未挖到实锤。";
  }
  addNews(
    s,
    "board",
    "暗查无果",
    `${meta.label}未获实锤`,
    backlash,
    "info",
  );
  return {
    ok: true,
    success: false,
    message: `${meta.label}暂未拿到实锤（−1 AP）。${backlash}`,
  };
}

// 带着实锤直接敲打主帅：消耗把柄牌 + 1 AP，强势压制夺权并冻结对手 2 回合反制。
function apLeverageCoach(s, cardId: string) {
  if (!s.coach) return { ok: false, message: "当前帅位空缺。" };
  const lev = ensureLeverage(s);
  const found = lev.cards.find((c) => c.id === cardId);
  if (!found || found.kind === "debt")
    return { ok: false, message: "请选择一张可用的把柄或人情牌。" };
  if (!["coach", "locker", "media"].includes(found.target))
    return { ok: false, message: "该筹码无法直接用于压制主帅。" };
  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;

  consumeLeverage(s, cardId);
  const drop = found.code === "dirt_kickback" ? 30 : found.code === "dirt_mole_tape" ? 26 : 20;
  s.coach.power = clamp(s.coach.power - drop, 0, 100);
  let freezeNote = "";
  if (found.kind === "dirt") {
    s.trust = clamp(s.trust + 4, 0, 100);
    s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
    if (typeof ensureRival === "function") {
      const rv = ensureRival(s);
      rv.frozenUntilTurn = absTurn(s) + 2;
      rv.nextIntent = null;
      freezeNote = "，并震慑冻结对手 2 回合政治反制";
    }
  } else {
    s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
  }
  const text = `你在办公室拍出【${found.title}】，${s.coach.name} 被迫低头让步：话语权 −${drop}${found.kind === "dirt" ? "，老板信任 +4" : "，关系缓和 +3"}${freezeNote}！`;
  addNews(s, "coach", "亮牌敲打", `凭【${found.title}】压制 ${s.coach.name}`, text, "good");
  if (typeof remember === "function") remember(s, text, null, "决策");
  syncDominion(s);
  checkFailures(s);
  return { ok: true, message: text };
}

// 0 AP 主动打出人情牌：直接撬动对应董事会席位 + 即时政治收益
function playFavorForSeat(s, cardId: string) {
  if (s.gameOver || s.round >= 12)
    return { ok: false, message: "当前阶段无法使用人情牌。" };
  const lev = ensureLeverage(s);
  const card = lev.cards.find((c) => c.id === cardId && c.kind === "favor");
  if (!card) return { ok: false, message: "未找到可用的人情牌。" };
  consumeLeverage(s, card.id);

  const rv = ensureRival(s);
  const seatMap: Record<string, HearingSeatId> = {
    favor_owner_owe: "owner",
    favor_locker_owe: "locker",
    favor_agent_owe: "finance",
    favor_coach_owe: "elder",
  };
  const seatId: HearingSeatId = seatMap[card.code] || "owner";
  rv.seatBias[seatId] = clamp((rv.seatBias[seatId] || 0) + 1, -2, 2);

  let extra = "";
  if (card.code === "favor_owner_owe") {
    s.trust = clamp(s.trust + 5, 0, 100);
    extra = "信任 +5";
  } else if (card.code === "favor_locker_owe") {
    s.lockerRoom = clamp(s.lockerRoom + 6, 0, 100);
    extra = "更衣室 +6";
  } else if (card.code === "favor_coach_owe" && s.coach) {
    s.coach.relation = clamp(s.coach.relation + 6, 0, 100);
    s.coach.power = clamp(s.coach.power - 8, 0, 100);
    extra = "主帅关系 +6、话语权 −8";
  } else {
    s.ffpMargin = round1(s.ffpMargin + 3);
    extra = "FFP +€3M";
  }
  const seatName = SEAT_META[seatId]?.name || "董事会席位";
  const msg = `兑现【${card.title}】（0 AP）：直接拉拢「${seatName}」站队，${extra}！`;
  addNews(s, "board", "人情兑现", `凭【${card.title}】拉票`, msg, "good");
  syncDominion(s);
  return { ok: true, seatId, message: msg };
}

function canUseLeverageOnDeadline(card: LeverageCard | null | undefined): boolean {
  return !!card && card.kind !== "debt" && !!LEVERAGE_CATALOG[card.code]?.canDeadline;
}

// 用「假报价拆穿档案」反手抵消经纪人血债。
function counterDebtWithDirt(s, debtCardId: string, dirtCardId?: string) {
  const lev = ensureLeverage(s);
  const debt = lev.cards.find((c) => c.id === debtCardId && c.kind === "debt" && c.target === "agent");
  if (!debt) return { ok: false, message: "未找到可抵消的经纪人血债。" };
  const dirt = dirtCardId
    ? lev.cards.find((c) => c.id === dirtCardId && c.code === "dirt_fake_bid")
    : lev.cards.find((c) => c.code === "dirt_fake_bid");
  if (!dirt) return { ok: false, message: "需要持有【假报价拆穿档案】方可反制经纪人血债。" };
  consumeLeverage(s, debt.id);
  consumeLeverage(s, dirt.id);
  if (s.director.favorTarget && debt.actorId === s.director.favorTarget) {
    delete s.director.favor;
    delete s.director.favorTarget;
  }
  const msg = `你亮出【${dirt.title}】当场拆穿经纪公司抬价套路，彻底勾销【${debt.title}】！`;
  addNews(s, "board", "销债反杀", `勾销 ${debt.title}`, msg, "good");
  return { ok: true, message: msg };
}

// 赛段达标时自动核销「弹劾军令状」血债。
function checkAutoSettleDebts(s) {
  if (!s || s.gameOver || !s.rank || s.rank > s.board?.target_max_rank) return;
  const lev = ensureLeverage(s);
  const oath = lev.cards.find(
    (c) => c.kind === "debt" && c.target === "owner" && c.title.includes("军令状") && s.round >= 9,
  );
  if (oath) {
    settleDebt(s, oath.id, "favor_owner_owe");
  }
}

/* ---------- 截止日亮牌破局（免耗时砍价 / 加急保送） ---------- */
function playLeverageOnDeadline(s, lineId: string, cardId: string) {
  const b = s.deadlineBoard;
  const line = b?.lines?.find((l) => l.id === lineId && l.status === "open");
  if (!line || b.paused || b.round !== s.round || !line.target)
    return { ok: false, message: "当前无法对该截止日战线亮牌。" };
  const card = ensureLeverage(s).cards.find((c) => c.id === cardId);
  if (!canUseLeverageOnDeadline(card)) {
    return { ok: false, message: "仅经纪人/伤病/舆论类筹码可用于截止日压哨破局。" };
  }
  consumeLeverage(s, cardId);
  let msg = "";
  if (card.code === "favor_agent_owe") {
    line.priority = true;
    line.hours = 1;
    msg = `打出【${card.title}】开启超级经纪暗门：${line.target.name} 1 小时加急保送且免超时！`;
  } else {
    const cut = card.code === "dirt_medical_file" ? 0.72 : 0.8;
    if (line.buyout) {
      line.buyout = round1(Math.max(1, line.buyout * cut));
      line.fee = round1(line.buyout * 0.1);
      line.acceptLabel = `租入 €${line.fee}M · 可买断 €${line.buyout}M`;
    } else {
      line.fee = round1(Math.max(1, line.fee * cut));
      line.acceptLabel = `提交报价 €${line.fee}M`;
    }
    line.priority = true;
    msg = `打出【${card.title}】免耗时压价成功！${line.target.name} 报价直降至 €${line.fee}M 且锁定优先传真。`;
  }
  line.desc += ` · 已亮牌「${card.title}」`;
  addNews(s, "transfer", "截止日亮牌", `压哨亮出【${card.title}】`, msg, "good");
  return { ok: true, message: msg };
}

/* ---------- 事件动态匹配金色【亮牌破局】选项 ---------- */
const EVENT_LEVERAGE_RULES: {
  match: (inst: any) => boolean;
  codes: string[];
  label: (card: LeverageCard) => string;
  hint: (card: LeverageCard) => string;
  apply: (s: any, inst: any, card: LeverageCard) => { text: string; tone: string };
}[] = [
  {
    // 主帅携黑料上门勒索 → 亮牌反勒索！不仅降主帅话语权，还逼其交出并销毁 1 张你的黑料
    match: (inst) => !!inst.isBlackmail,
    codes: ["dirt_kickback", "dirt_mole_tape", "dirt_coach_affair", "favor_owner_owe"],
    label: (c) => `【亮牌反勒索】甩出「${c.title}」反杀主帅！`,
    hint: () => "消耗把柄 · 逼主帅交出并销毁 1 张你的黑料 · 主帅话语权 −22 · 信任 +5",
    apply: (s, _inst, card) => {
      if (s.coach) s.coach.power = clamp(s.coach.power - 22, 0, 100);
      s.trust = clamp(s.trust + 5, 0, 100);
      let dropped = "";
      if (typeof ensureRival === "function") {
        const rv = ensureRival(s);
        const removed = rv.dirt.shift();
        if (removed) dropped = `，当场逼其交出并销毁了【${removed.title}】`;
      }
      return {
        text: `你冷笑着把【${card.title}】拍在主帅面前反将一军！${s.coach?.name || "主帅"} 脸色剧变被迫撤回勒索${dropped}（话语权 −22，老板信任 +5）！`,
        tone: "good",
      };
    },
  },
  {
    // 主帅权斗/回扣/发布会甩锅/董事会移交警告/备胎泄密
    match: (inst) =>
      [1, 4, 5, 10, 11].includes(inst.no) ||
      ["flag_backup_coach_leak", "coach_kickback", "press_blame", "board_warning"].includes(inst.eventId) ||
      /主帅|权|甩锅|回扣|眼缘|备胎|泄密/.test((inst.tag || "") + (inst.title || "")),
    codes: ["dirt_kickback", "dirt_mole_tape", "dirt_coach_affair", "favor_coach_owe", "favor_locker_owe"],
    label: (c) => `【亮牌破局】拍出「${c.title}」反制`,
    hint: (c) =>
      c.kind === "dirt"
        ? "消耗把柄 · 主帅话语权 −20 · 信任 +6 · 零代价稳盘"
        : "消耗人情 · 主帅话语权 −12 · 关系 +6 · 化险为夷",
    apply: (s, inst, card) => {
      if (card.kind === "dirt") {
        if (s.coach) s.coach.power = clamp(s.coach.power - 20, 0, 100);
        s.trust = clamp(s.trust + 6, 0, 100);
        s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
        return {
          text: `你当场甩出【${card.title}】彻底扭转「${inst.title}」！反对声音瞬间哑火：主帅话语权 −20，老板信任 +6，更衣室稳定 +4。`,
          tone: "good",
        };
      }
      if (s.coach) {
        s.coach.power = clamp(s.coach.power - 12, 0, 100);
        s.coach.relation = clamp(s.coach.relation + 6, 0, 100);
      }
      s.trust = clamp(s.trust + 3, 0, 100);
      return {
        text: `你动用【${card.title}】居中摆平「${inst.title}」：主帅话语权 −12，关系 +6，老板信任 +3。`,
        tone: "good",
      };
    },
  },
  {
    // 死敌抬价 / 体检翻车 / 合同年逼宫 / 罢训 / 青训挖角 / 经纪人事件
    match: (inst) =>
      [2, 3, 7, 8, 12].includes(inst.no) ||
      ["flag_unhappy_star", "flag_injury_bomb"].includes(inst.eventId) ||
      /截胡|抬价|体检|逼宫|罢训|续约|经纪|挖角|转会/.test((inst.tag || "") + (inst.title || "")),
    codes: ["dirt_fake_bid", "dirt_medical_file", "favor_agent_owe", "favor_locker_owe"],
    label: (c) => `【亮牌破局】动用「${c.title}」强压谈判`,
    hint: () => "消耗筹码 · 零出血化解逼宫 · 信任 +4 · 更衣室 +6",
    apply: (s, inst, card) => {
      s.trust = clamp(s.trust + 4, 0, 100);
      s.lockerRoom = clamp(s.lockerRoom + 6, 0, 100);
      s.cash = round1(s.cash + 2);
      return {
        text: `你亮出【${card.title}】精准拿捏对方软肋，「${inst.title}」不战而解！节省公关/补偿开支（现金 +€2M），老板信任 +4，更衣室 +6。`,
        tone: "good",
      };
    },
  },
  {
    // 老板越级干预 / 赞助暴雷 / FFP 突袭 / 德比夜店丑闻 / 更衣室内鬼 / 老队长下滑
    match: (inst) =>
      !!inst.isOwner ||
      [6, 9, 13, 14, 15].includes(inst.no) ||
      /老板|干预|赞助|FFP|财务|夜店|丑闻|内鬼|队长|更衣室|球迷|看台/.test(
        (inst.tag || "") + (inst.title || ""),
      ),
    codes: ["favor_owner_owe", "dirt_press_wave", "dirt_mole_tape", "favor_locker_owe"],
    label: (c) => `【亮牌破局】启用「${c.title}」化解危机`,
    hint: (c) =>
      c.code === "favor_owner_owe"
        ? "消耗老板默许 · 信任 +8 · FFP +€4M · 安然过关"
        : "消耗筹码 · 舆论稳盘 · 信任 +5 · 氛围 +6",
    apply: (s, inst, card) => {
      if (card.code === "favor_owner_owe") {
        s.trust = clamp(s.trust + 8, 0, 100);
        s.ffpMargin = round1(s.ffpMargin + 4);
        return {
          text: `你援引【${card.title}】获得主席直接背书，「${inst.title}」被内部消化：信任 +8，FFP 缓冲 +€4M。`,
          tone: "good",
        };
      }
      s.trust = clamp(s.trust + 5, 0, 100);
      s.lockerRoom = clamp(s.lockerRoom + 6, 0, 100);
      if (card.code === "dirt_press_wave" && typeof shiftFanMood === "function") {
        shiftFanMood(s, 1, `公关定调化解「${inst.title}」`);
      }
      return {
        text: `你抛出【${card.title}】瞬间掌控全场节奏，「${inst.title}」风波平息：老板信任 +5，更衣室稳定 +6。`,
        tone: "good",
      };
    },
  },
];

function leverageOptionForEvent(s, inst) {
  if (!s || !inst || inst.eventId === "academy_trial" || inst.eventId === "__business__")
    return null;
  const cards = ensureLeverage(s).cards.filter((c) => c.kind !== "debt");
  if (!cards.length) return null;
  for (const rule of EVENT_LEVERAGE_RULES) {
    if (!rule.match(inst)) continue;
    const hit = rule.codes
      .map((code) => cards.find((c) => c.code === code))
      .find(Boolean);
    if (hit) {
      return {
        cardId: hit.id,
        cardCode: hit.code,
        cardTitle: hit.title,
        label: rule.label(hit),
        hint: rule.hint(hit),
        rule,
      };
    }
  }
  return null;
}

function resolveEventWithLeverage(s, uid: string, cardId?: string) {
  if (s.career.sim?.unemployed)
    return { ok: false, message: "已离职，不能处理原队待办" };
  const idx = s.inboxEvents.findIndex((e) => e.uid === uid);
  if (idx < 0) return { ok: false, message: "该待办已处理。" };
  const inst = s.inboxEvents[idx];
  const match = leverageOptionForEvent(s, inst);
  if (!match) return { ok: false, message: "当前没有可破局该事件的筹码牌。" };
  const targetId = cardId || match.cardId;
  const card = consumeLeverage(s, targetId);
  if (!card) return { ok: false, message: "筹码牌已失效或已被使用。" };

  const cashBefore = s.cash;
  const result = match.rule.apply(s, inst, card);
  if (typeof remember === "function") {
    const p = typeof storyPerson === "function" ? storyPerson(s, inst.args?.pid) : null;
    const choice = `${inst.title} / ${match.label}`;
    const fact = remember(s, `${choice} / ${result.text}`, p, "决策");
    if (fact) Object.assign(fact, { choice });
  }
  if (Math.abs(s.cash - cashBefore) >= 0.05) {
    recordLedger(s, `亮牌破局·${inst.title}`, round1(s.cash - cashBefore));
  }
  s.inboxEvents.splice(idx, 1);
  addNews(s, "event", "亮牌破局", inst.title, result.text, result.tone || "good");
  syncDominion(s);
  checkFailures(s);
  return { ok: true, card, message: result.text };
}
