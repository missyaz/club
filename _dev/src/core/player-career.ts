// 个人目标随球员流转，未达成前只展示愿望，不向新闻或界面泄露性格数值。
function careerGoal(s, p, from = s.clubId) {
  const a = p.profile || profileOf(s, { ...p });
  if (a.goal) return a.goal;
  if (a.loyalty + a.bond / 5 >= a.ambition)
    return {
      kind: "stay",
      club: from,
      text: "留在" + CLUB_BY_ID[from].display_name + "成为功勋",
    };
  const giants = worldClubList(s)
    .filter((c) => c.prestige > worldReputation(s, from))
    .sort((x, y) => y.prestige - x.prestige || x.clubId.localeCompare(y.clubId))
    .slice(0, 5);
  if (!giants.length || (a.played > 0 && a.bond > 0))
    return { kind: "title", text: "随队争夺联赛冠军" };
  const dream =
    giants[Math.floor(stableUnitHash(worldPersonKey(p)) * giants.length)];
  return { kind: "dream", club: dream.clubId, text: "梦想加盟" + dream.name };
}

function fulfillPlayerGoal(s, p, to: string) {
  const goal = p.profile?.goal;
  if (!goal || goal.done || goal.kind !== "dream" || goal.club !== to) return;
  goal.done = worldTurn(s);
  if (
    to === s.clubId ||
    s.world.former.some((x) => worldPersonKey(x) === worldPersonKey(p))
  )
    remember(s, "达成心愿 · " + goal.text, p, "生涯");
}

function careerPreference(s, goal, clubId: string) {
  if (!goal || goal.done) return 1;
  if (goal.kind === "title")
    return (
      1 + (worldReputation(s, clubId) - worldReputation(s, s.clubId)) / 50000
    );
  return goal.club === clubId ? 1.1 : 1;
}

// 挽留只改变挂靴时间。薪资、年限和续约资格仍由原合同入口决定。
function postponeRetirement(s, p) {
  const plan = p.retirement;
  if (!s.squad.includes(p) || !plan || plan.asked || s.audit)
    return { ok: false, message: "目前不能再次挽留" };
  plan.asked = true;
  const stay =
    p.playerAssistant || p.profile.loyalty + p.profile.bond >= p.profile.injury;
  if (stay) plan.year++;
  const message = stay ? "答应多踢一季，合同到期仍须续约" : "坚持按原计划退役";
  remember(s, message, p, "生涯");
  return { ok: true, message: p.name + message };
}

// 后台和在任球队使用同一份挂靴计划，已同意续约的老将先履行新合同。
function retirementDue(p, year: number) {
  if (!p.retirement || p.incoming || p.retirement.year > year) return false;
  if (p.retirement.untilContractEnd && p.contract_years > 1) {
    p.retirement.year = year + p.contract_years - 1;
    return false;
  }
  return true;
}

function completeRetirement(s, p) {
  clearDepartureRequest(p);
  p.retired = true;
  p.contract_years = 0;
  p.retirement.coach =
    !!p.playerAssistant || p.profile.lead + p.profile.pro >= 20;
  footballWorld(s).owners[worldPersonKey(p)] = "retired";
}

function retireDuePlayers(s) {
  for (const p of s.squad.slice()) {
    const goal = p.profile?.goal;
    if (
      goal &&
      !goal.done &&
      goal.kind === "title" &&
      s.audit.finalRank === 1
    ) {
      goal.done = worldTurn(s);
      remember(s, "如愿夺得联赛冠军", p, "生涯");
    }
    const planned = p.retirement?.year;
    if (!retirementDue(p, worldSeason(s))) {
      if (planned !== p.retirement?.year)
        remember(s, "新合同生效，退役计划顺延到合同期满", p, "生涯");
      continue;
    }
    // 退役不是出售，历史工资、球员档案和名人堂资格全部保留。
    s.squad.splice(s.squad.indexOf(p), 1);
    if (s.director.captain === p.player_id) delete s.director.captain;
    completeRetirement(s, p);
    depart(s, p, "正式挂靴");
  }
}

// 从球员原有履历生成可聘用的主帅，不再创建另一个球员身份。
function graduateCoach(s, p) {
  const key = worldPersonKey(p);
  return {
    coach_id: "graduate_" + key,
    source_uid: p.source_uid ?? key,
    worldKey: key,
    name: p.name,
    archetype_hint: p.profile.style,
    tactic: p.tactic_tags[0] || TACTICS[0],
    ability: clamp(
      Math.round(p.ability * 0.6 + p.profile.lead + p.profile.played / 5),
      40,
      90,
    ),
    ambition: p.profile.ambition * 5,
    initial_power: p.playerAssistant ? 35 : 25,
    kickback_risk: 0,
    asking_wage_m_year: round1(Math.max(0.5, p.wage_k * 0.02)),
    release_clause_m: 1,
  };
}

function hireGraduate(s, p) {
  if (
    !p.retired ||
    !s.world.former.includes(p) ||
    !p.retirement?.coach ||
    p.retirement.hired
  )
    return { ok: false, message: "这位旧将当前无法执教" };
  const candidate = graduateCoach(s, p);
  if (s.audit || (s.coach && !s.coach.isInterim))
    return { ok: false, message: "需先腾出帅位，终审期间不能换帅" };
  if (usableCash(s) < candidate.asking_wage_m_year)
    return { ok: false, message: "可用资金不足以支付首年年薪" };
  // 临时主帅在正式聘任时交接，沿用全队换帅和入账流程。
  const interim = s.coach;
  s.coach = null;
  const result = hireCoach(s, candidate.coach_id, candidate);
  if (!result.ok) {
    s.coach = interim;
    return result;
  }
  p.retirement.hired = worldTurn(s);
  remember(s, "退役后获聘为主教练", p, "执教");
  return result;
}

function clearDepartureRequest(p) {
  delete p.careerStrike;
  delete p.exitRequest;
  delete p.payClaim;
}

function requestDeparture(s, p, cause: string, reason: string) {
  if (p.incoming || p.retired || p.exitTruce >= worldTurn(s)) return;
  if (!p.exitRequest) {
    p.exitRequest = { status: "申请离队", reasons: {}, turn: worldTurn(s) };
    addNews(s, "transfer", "转会申请", p.name + " 希望离队", reason, "warn");
  }
  p.exitRequest.reasons[cause] = reason;
  return p.exitRequest;
}

// 已经给出答复的事项保留在跟踪列表，不再计入红点。
function isPendingPlayerRequest(p): boolean {
  const req = p.exitRequest;
  return !!(p.payClaim || (p.retirement && !p.retirement.asked) ||
    (req && !req.rejected && !req.promise && req.status !== "同意挂牌"));
}

function trackingPlayerRequest(p): boolean {
  return !isPendingPlayerRequest(p) && !!(p.exitRequest || p.retirement);
}

function playerRequestHint(s, req): string {
  if (req.status === "同意挂牌") return "已同意放人，转会窗内可与买家谈判。";
  if (req.promise) return "承诺期内出场一次即可撤回申请。";
  if (!req.rejected) return "";
  const delay = Math.max(0, (req.resolveAfter ?? req.rejected + 4) - worldTurn(s));
  const decision = req.bid ? "拒绝报价" : "拒绝放人";
  return `第 ${req.rejected} 回合已${decision}，${delay ? delay + " 回合后" : "每回合"}复评。无新报价且排名达标或更衣室达到 62 时撤回，仍可改口放人或协商出场。`;
}

function noteRejectedOffer(s, request, offer) {
  request.bid = { buyer: offer.buyer, amount: offer.total };
  if (request.promise || request.status === "同意挂牌") return;
  request.status = "拒绝报价";
  request.rejected ??= worldTurn(s);
  request.resolveAfter = worldTurn(s) + 4;
}

function resolvePlayerRequest(s, p, action: string) {
  const request = p.exitRequest;
  if (!s.squad.includes(p) || !request || request.status === "同意挂牌")
    return { ok: false, message: "没有待处理的申请" };
  if (action === "reject") {
    if (request.rejected) return { ok: false, message: "已拒绝离队" };
    request.rejected = worldTurn(s);
    request.resolveAfter = request.rejected + 4;
    request.status = "拒绝放人";
  } else if (action === "allow") {
    request.status = "同意挂牌";
    delete p.careerStrike;
  } else {
    // 给球员明确且可验证的留队条件，恢复上场机会后才开始计算。
    if (request.promise) return { ok: false, message: "正在履行承诺" };
    request.promise = {
      games: p.stats?.games || 0,
      season: s.season,
      due: worldTurn(s) + 3,
    };
    request.status = "三回合内出场一次";
    delete p.careerStrike;
  }
  s.director.agentReply = { name: p.name, status: request.status };
  remember(s, request.status, p, "转会申请");
  return { ok: true, message: p.name + " · " + request.status };
}

function closePlayerRequest(s, p) {
  s.director.lastSettlement = { turn: worldTurn(s), id: personKey(p), name: p.name };
  delete p.exitRequest;
  delete p.careerStrike;
  p.exitTruce = worldTurn(s) + 3;
  remember(s, "和解后撤回离队申请", p, "转会申请");
}

function pressureRound(s, p) {
  const req = p.exitRequest;
  if (!req || req.status === "同意挂牌") return;
  const now = worldTurn(s);
  if (req.promise) {
    const games = p.stats?.season === s.season ? p.stats.games : 0;
    const baseline = req.promise.season === s.season ? req.promise.games : 0;
    if (games > baseline) return closePlayerRequest(s, p);
    if (now < req.promise.due) return;
    delete req.promise;
    req.rejected = now - 1;
    req.resolveAfter = now + 4;
  }
  if (req.rejected) {
    // 只在收到新报价时顺延一次。即使进入罢训也必须继续复评。
    req.resolveAfter ??= req.rejected + 4;
    if (req.escalated && now >= req.resolveAfter &&
        (s.lockerRoom >= 62 || (s.rank && s.rank <= s.board.target_max_rank))) {
      closePlayerRequest(s, p);
      p.exitTruce = now + 4;
      addNews(s, "team", "风波降温", p.name + " 收回离队申请", "留队争议告一段落，恢复正常训练。", "good");
      return;
    }
  }
  if (
    !req.rejected ||
    req.rejected >= now ||
    req.escalated === now ||
    p.careerStrike
  )
    return;
  req.escalated = now;
  req.status = now === req.rejected + 1 ? "经纪人公开施压" : "罢训";
  if (req.status === "罢训") p.careerStrike = true;
  s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
  const reasons = Object.values(req.reasons).join("，");
  addNews(
    s,
    "team",
    "转会申请",
    p.name + " · " + req.status,
    reasons + "，更衣室 −2",
    "warn",
  );
}

function renewalBlock(s, p): string {
  if (p.incoming) return "租入球员不能续约";
  if (s.gameOver || s.audit) return "终审或离任后无法续约";
  if (p.renewAfter > worldTurn(s)) return "经纪人本回合拒绝再谈";
  if (p.careerStrike) return "罢训中，请先协商留队";
  return "";
}

// 互换或续约先移除原合同，最高薪与应调薪的队员只按签字后保留的名单计算。
function matchWages(s, wage: number, replaced) {
  const retained = s.squad.filter((p) => p !== replaced);
  const highest = Math.max(wage, ...retained.map((p) => p.wage_k));
  const matches = retained.filter(
    (p) => !p.incoming && p.matchPay && p.wage_k < wage,
  );
  return { highest, matches };
}

function contractWages(s, wage: number, signer = null, swap = null) {
  const { matches, highest } =
    wage > (signer?.wage_k ?? 0)
      ? matchWages(s, wage, signer ?? swap)
      : { matches: [], highest: 0 };
  const extra = round1(matches.reduce((sum, p) => sum + highest - p.wage_k, 0));
  const change = round1(
    wage - (signer?.wage_k ?? 0) - (swap?.wage_k ?? 0) + extra,
  );
  const detail = matches.length
    ? "含最高薪匹配 · " +
      matches.map((p) => p.name).join("、") +
      " 合计增加 €" +
      extra +
      "K/周"
    : "";
  const limit = ligaWageBlock(s, change);
  const block = limit && detail ? limit + "，" + detail : limit;
  return { change, extra, detail, limit, block };
}

// 同笔交易只提出一轮协商要求。必须履行的条款独立于可协商诉求，也计入工资限制。
function wageWave(s, signer, priorWage: number) {
  const followUp = !!signer.payClaim;
  if (followUp) delete signer.payClaim;
  if (signer.wage_k <= priorWage) return;
  const source =
    worldPersonKey(signer) + "/" + worldTurn(s) + "/" + signer.wage_k;
  if (signer.lastWageWave === source) return;
  signer.lastWageWave = source;
  // 此时新合同已入册，仅重算实际仍在队的条款人选，不把签约人本身列入。
  const { matches, highest } = matchWages(s, signer.wage_k, signer);
  for (const p of matches) {
    const queued = s.world.queue.find(
      (q) => q.target === 87 && q.pid === p.player_id,
    );
    // 其他联赛保留原有后续事件。西班牙两级联赛在登记合同的同一步结清承诺，避免延后占用工资额度。
    if (
      queued &&
      signer.origin === "transfer" &&
      !priorWage &&
      DOMESTIC_PAIR[s.league]?.top !== "西甲"
    )
      continue;
    p.wage_k = highest;
    delete p.matchPay;
    if (queued) closeThread(s, queued, "已随合同履行");
    remember(s, "履行最高薪匹配条款，周薪 €" + p.wage_k + "K", p, "合同");
  }
  if (followUp) return;
  for (const p of s.squad) {
    if (p === signer || p.incoming || p.matchPay || p.wage_k >= signer.wage_k)
      continue;
    if (p.payClaim || p.role_promise !== signer.role_promise) continue;
    const evidence =
      p.ability >= signer.ability ||
      p.stats?.games > (signer.stats?.games || 0);
    if (!evidence) continue;
    p.payClaim = { source, name: signer.name, wage: signer.wage_k };
  }
}

function denyRaise(s, p) {
  if (!s.squad.includes(p) || !p.payClaim)
    return { ok: false, message: "诉求已失效" };
  const reason =
    "同角色的" +
    p.payClaim.name +
    "周薪 €" +
    p.payClaim.wage +
    "K，要求重新谈薪被拒";
  delete p.payClaim;
  requestDeparture(s, p, "pay", reason);
  s.director.agentReply = { name: p.name, status: "加薪被拒，申请离队" };
  return { ok: true, message: reason };
}

function retirementAge(p) {
  const profile = p.profile;
  return 36 + (profile.pro >= 15 ? 1 : 0) - (profile.injuries >= 2 ? 1 : 0);
}

function announceRetirement(p, year: number) {
  if (p.retirement || p.age < retirementAge(p)) return false;
  p.retirement = {
    year: year + Math.max(0, p.contract_years - 1),
    untilContractEnd: true,
  };
  return true;
}

function playerCareerRound(s) {
  for (const p of s.squad) {
    if (p.incoming) continue;
    const profile = profileOf(s, p);
    profile.goal ??= careerGoal(s, p);
    const goal = profile.goal;
    // 年长、累积伤病和本人意愿共同决定退役预告，不用年龄直接移走球员。
    if (s.round !== 12 && announceRetirement(p, worldSeason(s))) {
      addNews(
        s,
        "team",
        "退役计划",
        p.name + " 计划合同期满退役",
        "可在球员生涯中尝试挽留",
        "warn",
      );
    }
    const stats = p.stats?.season === s.season ? p.stats : null;
    if (
      stats?.available >= 4 &&
      stats.games * 3 < stats.available &&
      ["常规主力", "绝对核心"].includes(p.role_promise) &&
      profile.ambition >= profile.loyalty
    )
      requestDeparture(
        s,
        p,
        "games",
        "可出场 " + stats.available + " 场，实际出场 " + stats.games + " 场",
      );
    if (
      stats?.available &&
      s.round >= 8 &&
      !goal.done &&
      goal.kind === "title" &&
      playerRank(s) > Math.ceil(s.leagueTeams.length / 2)
    )
      requestDeparture(
        s,
        p,
        "results",
        "志在争冠，球队目前排名第 " + playerRank(s),
      );
    pressureRound(s, p);
  }
}
