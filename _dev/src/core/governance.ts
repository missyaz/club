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
  s.lockerRoom = clamp(s.lockerRoom + Math.min(5, members), 0, 100);
  return { ok: true, message: faction(s, p) + " 支持新任队长 " + p.name };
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
      addNews(
        s,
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
  addNews(s, "team", "队内报告", "更衣室动态", text, "warn");
  return true;
}
