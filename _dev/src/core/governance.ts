function faction(s, p) {
  if (hasTrait(p, COACH_TRUSTEE_TRAIT)) return "主帅嫡系";
  const avgWage = s.squad.length ? totalWage(s) / s.squad.length : 0;
  return hasTrait(p, "自家青训") ||
    p.origin === "youth" ||
    (p.age <= 21 && p.origin !== "transfer") ||
    p.wage_k < avgWage
    ? "青训实干派"
    : "高薪大牌派";
}

// 名单、剧情和开局均以同一名队长为准。离队时保留个人履历供旧将剧情读取。
function assignCaptain(s, p) {
  s.director.captain = p.player_id;
  for (const member of s.squad) profileOf(s, member).captain = member === p;
}

function changeCaptain(s, p) {
  const d = s.director;
  const prev = findPlayer(s, d.captain);
  if (prev && faction(s, prev) !== faction(s, p))
    addDelayedFlag(s, "captain_mutiny", 2, 0.75, { pid: prev.player_id });
  assignCaptain(s, p);
  d.captainTurn = absTurn(s);
  const members = s.squad.filter((x) => faction(s, x) === faction(s, p));
  for (const f of s.delayedFlags)
    if (
      f.flagId === "unhappy_star" &&
      members.some((m) => m.player_id === f.payload.pid)
    )
      f.probability *= 0.5;
  return members.length;
}

function appointCaptain(s, id: string) {
  const p = findPlayer(s, id);
  const d = s.director;
  if (!p || d.captain === id || s.audit || d.captainTurn === absTurn(s))
    return { ok: false, message: "本轮无法再次任命" };
  const members = changeCaptain(s, p);
  remember(s, "获任队长 · " + faction(s, p) + "支持新任队长", p, "管理");
  breakLosingStreak(s);
  s.lockerRoom = clamp(s.lockerRoom + Math.min(5, members), 0, 100);
  return { ok: true, message: faction(s, p) + " 支持新任队长 " + p.name };
}

/* ---------- v4.0 更衣室三派系政治：阵营立场 / 拉拢 / 分化嫡系 ---------- */
const FACTION_NAMES = ["主帅嫡系", "青训实干派", "高薪大牌派"] as const;
type FactionName = (typeof FACTION_NAMES)[number];

function factionOverview(s) {
  const v40 = typeof ensureV40 === "function" ? ensureV40(s) : null;
  const stances: Record<string, "director" | "neutral" | "coach"> =
    v40?.factionStances || {
      主帅嫡系: "coach",
      青训实干派: "neutral",
      高薪大牌派: "neutral",
    };
  const captain = findPlayer(s, s.director?.captain);
  const capFac = captain ? faction(s, captain) : "";
  const list = FACTION_NAMES.map((name) => {
    const members = (s.squad || []).filter((p) => faction(s, p) === name);
    const leader = members
      .slice()
      .sort((a, b) => (b.ability || 0) - (a.ability || 0))[0];
    let stance: "director" | "neutral" | "coach" = stances[name] || "neutral";
    // 队长所在非嫡系派系若未显式倒向主帅，保持良好倾向
    if (name === "主帅嫡系" && !s.coach) stance = "neutral";
    return {
      name,
      count: members.length,
      leaderName: leader?.name || "无核心",
      leaderId: leader?.player_id || "",
      hasCaptain: capFac === name,
      stance,
    };
  });
  const directorCount = list.filter(
    (x) => x.stance === "director" && x.count > 0,
  ).length;
  const hasMajority = directorCount >= 2;
  return { list, directorCount, hasMajority };
}

function apCourtFaction(s, name: FactionName) {
  if (!["青训实干派", "高薪大牌派"].includes(name))
    return { ok: false, message: "仅可拉拢青训实干派或高薪大牌派。" };
  if (s.gameOver || s.round >= 12)
    return { ok: false, message: "当前阶段无法进行派系运作。" };
  const v40 = ensureV40(s);
  if (v40.factionActRound === absTurn(s))
    return { ok: false, message: "本回合已执行过更衣室派系运作。" };
  const members = (s.squad || []).filter((p) => faction(s, p) === name);
  if (!members.length)
    return { ok: false, message: `当前一线队中没有「${name}」成员。` };

  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;
  v40.factionActRound = absTurn(s);

  const cur = v40.factionStances[name] || "neutral";
  if (cur === "coach") {
    v40.factionStances[name] = "neutral";
    s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
    return {
      ok: true,
      message: `密谈安抚「${name}」奏效：立场回稳为中立，更衣室 +4（−1 AP）。`,
    };
  }
  if (cur === "neutral") {
    v40.factionStances[name] = "director";
    s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
    const rv = ensureRival(s);
    rv.seatBias.locker = clamp((rv.seatBias.locker || 0) + 1, -2, 2);
    const ov = factionOverview(s);
    const msg = `成功拉拢「${name}」倒向总监阵营！更衣室 +5、队长团席位向你倾斜${ov.hasMajority ? "，已达成【更衣室多数派】每回合自动压制主帅话语权！" : "！"}`;
    recordClubNews(s, "管理", "team", "派系结盟", `拉拢 ${name} 站队`, msg, "good");
    return { ok: true, message: msg };
  }
  // 已站总监 → 进一步巩固获得更衣室誓言或拉票
  s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
  grantLeverage(s, "favor_locker_owe", {
    summary: `「${name}」核心公开站队力挺总监建队路线。`,
  });
  return {
    ok: true,
    message: `巩固「${name}」同盟：更衣室 +4，获得【更衣室誓言】筹码（−1 AP）！`,
  };
}

function apSplitTrustee(s) {
  if (!s.coach) return { ok: false, message: "当前帅位空缺，无主帅嫡系可分化。" };
  if (s.gameOver || s.round >= 12)
    return { ok: false, message: "当前阶段无法进行派系运作。" };
  const v40 = ensureV40(s);
  if (v40.factionActRound === absTurn(s))
    return { ok: false, message: "本回合已执行过更衣室派系运作。" };
  const trustees = (s.squad || []).filter((p) =>
    hasTrait(p, COACH_TRUSTEE_TRAIT),
  );
  if (!trustees.length)
    return { ok: false, message: "当前队内已无主帅嫡系成员。" };

  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;
  v40.factionActRound = absTurn(s);

  const target = trustees
    .slice()
    .sort((a, b) => (a.ability || 0) - (b.ability || 0))[0];
  const prLv = s.staff?.pr?.level || 1;
  const perkBonus = typeof hasPerk === "function" && hasPerk(s, "press_coalition") ? 0.2 : 0;
  const chance = clamp(0.45 + prLv * 0.12 + perkBonus + (s.lockerRoom - 60) * 0.005, 0.4, 0.95);
  if (rng() < chance) {
    target.traits = (target.traits || []).filter(
      (t) => t !== COACH_TRUSTEE_TRAIT,
    );
    s.coach.power = clamp(s.coach.power - 8, 0, 100);
    s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
    const msg = `策反成功！${target.name} 脱离「主帅嫡系」转投俱乐部大局，${s.coach.name} 根基动摇（话语权 −8，更衣室 +3）！`;
    recordClubNews(s, "管理", "coach", "瓦解嫡系", `成功分化 ${target.name}`, msg, "good");
    syncDominion(s);
    return { ok: true, success: true, message: msg };
  }
  s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
  if (typeof addCoachHeat === "function") addCoachHeat(s, 15);
  const msg = `策反 ${target.name} 走漏风声！${s.coach.name} 警觉度飙升（关系 −6，警觉 +15）。`;
  recordClubNews(s, "管理", "coach", "策反败露", `分化 ${target.name} 失败`, msg, "warn");
  return { ok: true, success: false, message: msg };
}

function tickFactionPolitics(s) {
  if (!s || s.gameOver || !s.coach || s.round < 3 || s.round >= 12) return;
  const ov = factionOverview(s);
  if (ov.hasMajority) {
    const drop = typeof hasPerk === "function" && hasPerk(s, "press_coalition") ? 3 : 2;
    s.coach.power = clamp(s.coach.power - drop, 0, 100);
    pushTurnRecap(
      s,
      `更衣室多数派站队总监（${ov.directorCount}/3 派系）：主帅话语权自然回落 −${drop}`,
    );
  }
}

function challengeRoute(s) {
  if (!s.coach || s.coach.power < 55 || s.round >= 12) return "";
  if (s.coach.kickback_risk >= 0.15) return "越级索权";
  return s.coach.ability >= 80 ? "媒体施压" : "更衣室逼宫";
}

function counterRoute(s) {
  const route = challengeRoute(s);
  if (!route || s.director.counter === absTurn(s))
    return { ok: false, message: "暂无可处理的冲突" };
  const cost = consumeAp(s, s.career.director.skills.press ? 0.5 : 1, 0);
  if (!cost.ok) return cost;
  const captain = findPlayer(s, s.director.captain);
  const gains = s.squad
    .filter((p) => p.signedSeason === s.season && p.cost)
    .reduce((v, p) => v + p.market_value_m - p.cost - (p.paidBonuses || 0), 0);
  const success =
    route === "越级索权"
      ? gains >= 0 && s.ffpMargin >= 0
      : route === "媒体施压"
        ? rng() < 0.4 + s.staff.pr.level * 0.15
        : !!captain && captain.contract_years >= 2;
  s.director.counter = absTurn(s);
  s.coach.power = clamp(s.coach.power + (success ? -15 : 5), 0, 100);
  s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
  return {
    ok: true,
    message: route + (success ? " 化解，话语权 −15" : " 反制失败，话语权 +5"),
  };
}

function ownerDirective(s) {
  return {
    oil_tycoon: "连续两轮落后目标将触发问责，优先即战力。",
    smart_us: "保持 FFP 非负，控制高龄长约，争取溢价出售。",
    member_club: "至少提拔一名青训，并防止看台倒戈。",
    impatient_family: "维持排名，并处理家族临时用人要求。",
  }[ownerArchetypeId(s)];
}

function seriousRound(s) {
  return (
    !!s.espionage?.caughtRole ||
    s.inboxEvents.some((e) => e.isFlag || [13, 14].includes(e.no)) ||
    s.director.crisis === absTurn(s) ||
    powerStage(s) >= 2 ||
    s.streak.lossStreak >= 3
  );
}

// 已确定的经营后果独立结算，不占自动卡位。
function resolveDirectorFlag(s, fl) {
  const p = findPlayer(s, fl.payload.pid);
  const id = fl.flagId;
  if (id === "agent_favor_due") {
    if (rng() < fl.probability) {
      const { maxRenown } = agentComfortBand(s);
      const agencyClients = availableTargets(s).filter(
        (t) =>
          agencyOf(t) === fl.payload.index &&
          transferWillingness(s, t).allowed,
      );
      const inBand = agencyClients.filter(
        (t) => effectivePlayerRenown(t) <= maxRenown,
      );
      const player = (inBand.length ? inBand : agencyClients).sort(
        (a, b) => b.desired_wage_k - a.desired_wage_k,
      )[0];
      if (!player) return true;
      s.director.favor = fl.payload.index;
      s.director.favorTarget = player.player_id;
      grantLeverage(s, "debt_owed", {
        title: `${agencies[fl.payload.index]} 人情追讨`,
        summary: `须在本窗签下 ${player.name}，否则关系归零并在听证会遭发难。`,
        target: "agent",
        actorId: player.player_id,
        silent: true,
      });
      recordClubNews(s, "管理",
        "board",
        "内部密件",
        agencies[fl.payload.index] + " 请求回报",
        "请在本窗签下 " + player.name + "，否则关系归零",
        "warn",
      );
    }
    return true;
  }
  if (
    ![
      "tax_audit",
      "backup_coach_leak",
      "ex_coach_revenge",
      "captain_mutiny",
      "tour_burnout",
      "wonderkid_head_turned",
    ].includes(id)
  )
    return false;
  if (rng() >= fl.probability) return true;
  let text = "";
  if (id === "tax_audit") {
    tourRevenue(s, -5, "合规审查罚款");
    text = "连续处置资产触发审查，罚款 €5M";
  } else if (id === "backup_coach_leak") {
    // 旧档只有姓名，新密谈按主帅 ID 核对，避免同名继任者承担后果。
    if (
      fl.payload.coachId
        ? s.coach?.coach_id !== fl.payload.coachId
        : s.coach?.name !== fl.payload.coach
    )
      return true;
    s.coach.relation = 0;
    s.trust = clamp(s.trust - 12, 0, 100);
    s.lockerRoom = clamp(s.lockerRoom - 20, 0, 100);
    text = "接触新帅的消息见报，老板要求解释";
  } else if (id === "ex_coach_revenge") {
    s.trust = clamp(s.trust - 4, 0, 100);
    text = fl.payload.coach + " 在播客批评引援政策，信任 −4";
  } else if (id === "captain_mutiny") {
    s.lockerRoom = clamp(s.lockerRoom - 15, 0, 100);
    s.simMods.penalty += 4;
    text = "队长风波引发联合抗议，更衣室 −15";
  } else if (id === "tour_burnout") {
    for (const x of selectBestXI(s).xi.slice(0, 3)) x.injuredRounds = 2;
    text = "巡回负荷累积，三名主力肌肉拉伤";
  } else {
    if (!p) return true;
    p.market_value_m = round1(p.market_value_m / 2);
    text = p.name + " 训练消极，身价腰斩";
  }
  s.director.crisis = absTurn(s);
  recordClubNews(s, "管理", "team", "队内报告", "更衣室动态", text, "warn");
  if (typeof recordCausalEcho === "function") {
    recordCausalEcho(s, {
      originSeason: fl.originSeason || s.season,
      originRound: fl.originRound || Math.max(1, s.round - 2),
      originLabel: fl.originLabel || FLAG_CAUSAL_TITLES[id] || "早前埋下的经营伏笔",
      outcomeTitle: text.slice(0, 28),
      impactText: text,
      tone: "bad",
    });
  }
  return true;
}
