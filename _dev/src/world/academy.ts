const academySizes = [0, 3, 4, 5, 6, 8];
const styles = [
  "创造者",
  "战术执行者",
  "身体突破手",
  "组织核心",
  "防线指挥官",
  "本土焦点",
  "远射专家",
  "自律标兵",
  "青训弃将",
  "易伤天才",
  "晚熟新星",
  "逆境斗士",
];
const origins = [
  "被原青训队淘汰",
  "家庭经济困难",
  "儿时球迷",
  "退役球员子女",
  "五人制转型",
  "旧伤复健",
];
function facilityWeight(s) {
  // 仅影响青训选材时高潜力档位的抽样权重，不抬高已生成球员的能力或潜力。
  const exposure = clubHonorProfile(s);
  const appeal = 1 + (exposure.elite ? 0.03 : 0) + exposure.attraction / 1200;
  return (
    [0, 0.7, 0.9, 1, 1.3, 1.6][s.world?.level || 1] *
    appeal *
    (s.world?.theme === "黄金一代" ? 1.25 : 1)
  );
}
function talentBand(r, weight = 1) {
  // 按实际权重归一化，否则高等级设施会抽到最后一档以外。
  const weights = [35, 38, 18, 7 * weight, 1.8 * weight, 0.2 * weight];
  let x = r() * weights.reduce((a, b) => a + b, 0);
  const bands = [
    [55, 69],
    [70, 79],
    [80, 84],
    [85, 89],
    [90, 94],
    [95, 99],
  ];
  const i = weights.findIndex(
    (n, i) => i === weights.length - 1 || (x -= n) < 0,
  );
  return bands[i];
}
function curveIndex(r) {
  const x = r();
  return [0.4, 0.55, 0.7, 0.82, 0.92, 0.97, 1].findIndex((v) => x < v);
}
// 人格由人物身份决定，不依赖报告查询顺序。
function profileOf(s, p) {
  // 各俱乐部的生成序号独立，从出生队建立跨队身份，保留本地 player_id。
  if (p.is_newgen)
    p.worldKey ??= s.newgenSeed + ":" + s.clubId + ":" + p.player_id;
  if (p.profile) return p.profile;
  const r = NEWGEN.stream(s.newgenSeed + "|profile|" + personKey(p));
  const roll = () => 1 + Math.floor(r() * 20);
  const choices = styles
    .filter(
      (name) =>
        name !== "防线指挥官" || ["门将", "中卫", "后腰"].includes(p.position),
    )
    .filter((name) => name !== "远射专家" || p.position !== "门将");
  const style = choices[Math.floor(r() * choices.length)];
  const origin =
    style === "青训弃将"
      ? origins[0]
      : origins[Math.floor(r() * origins.length)];
  const base = p.potential;
  const profile = {
    style,
    origin,
    curve: curveIndex(r),
    limit: Math.max(
      p.ability ?? p.true_ability,
      Math.min(99, base + Math.floor(r() * 9)),
    ),
    pro: roll(),
    ambition: roll(),
    loyalty: roll(),
    pressure: roll(),
    steady: roll(),
    adapt: roll(),
    injury: roll(),
    discipline: roll(),
    lead: roll(),
    money: roll(),
    played: 0,
    units: 0,
    form: 0,
    injuries: 0,
    bond: 0,
    fraction: 0,
    breakthrough: false,
  };
  if (style === "组织核心") profile.lead = 18;
  if (style === "逆境斗士") profile.pressure = 20;
  if (style === "战术执行者") profile.discipline = 19;
  if (style === "创造者") profile.ambition = 18;
  if (style === "本土焦点") profile.loyalty = 18;
  if (style === "身体突破手") profile.steady = 17;
  if (style === "远射专家") profile.pressure = 18;
  if (style === "晚熟新星") profile.adapt = 19;
  if (style === "自律标兵") profile.pro = 20;
  if (style === "防线指挥官") profile.lead = 20;
  if (style === "易伤天才" || origin === origins[5]) profile.injury = 20;
  if (origin === origins[1]) profile.money = 19;
  if (origin === origins[2]) profile.loyalty = 20;
  if (origin === origins[3]) profile.pro = 18;
  if (origin === origins[4]) profile.adapt = 18;
  // 潜力只给出线索，少量误报让球探口碑有不确定性。
  if (p.is_newgen && (base >= 95 || r() < 0.01))
    Object.assign(profile, { clue: true });
  p.profile = profile;
  return profile;
}
function scoutReport(p) {
  const a = p.profile;
  if (!a) return "";
  return [
    a.style,
    a.origin,
    a.pro > 15 ? "训练刻苦" : a.discipline < 6 ? "训练纪律成疑" : "训练正常",
    a.ambition > a.loyalty ? "希望挑战豪门" : "重视归属感",
    a.injury > 15 ? "需关注伤病" : "",
    a.clue ? "球探紧急推荐 · 建议安排专属试训" : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
function academyList(s) {
  return [s.youthProspect, ...(s.world?.batch || [])].filter(Boolean);
}
function recruitBatch(s) {
  const w = s.world;
  w.legacy = false;
  w.batch = [];
  for (let i = 0; i < academySizes[w.level]; i++) {
    const p = generateYouthProspect(s);
    const a = profileOf(s, p);

    if (i === 0) s.youthProspect = p;
    else w.batch.push(p);
    remember(s, "青训考察 · " + scoutReport(p), p, "发现");
  }
}
function youthWages(s) {
  return (s.world?.youth || []).reduce(
    (n, p) => n + p.wage_k * (p.loan?.share ?? 1),
    0,
  );
}

function youthRoiReport(s) {
  const w = s.world || { level: 1, youth: [], former: [] };
  const youthList = Array.isArray(w.youth) ? w.youth : [];
  const squadYouth = (s.squad || []).filter((p) => p.origin === "youth");
  const loanedYouth = [
    ...youthList.filter((p) => !!p.loan),
    ...(s.loanedPlayers || []).filter((p) => p.origin === "youth"),
  ];
  const ledgerYouthSold = (s.ledger || [])
    .filter((item) => item.amount > 0 && /青训/.test(String(item.label || "")))
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const formerYouthSold = (w.former || [])
    .filter((p) => p.origin === "youth" && Number(p.soldFee) > 0)
    .reduce((sum, p) => sum + Number(p.soldFee || 0), 0);
  const sellOnYouth = (s.ledger || [])
    .filter((item) => item.amount > 0 && /二转/.test(String(item.label || "")))
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const pathYouthSold =
    s.career?.path?.mode === "academy" ? Number(s.career.path.sales || 0) : 0;
  const revenueM = round1(
    Math.max(ledgerYouthSold + sellOnYouth * 0.5, formerYouthSold, pathYouthSold),
  );
  const upgradeSpent =
    w.level > 1
      ? Array.from({ length: w.level - 1 }, (_, i) => (i + 1) * 5).reduce(
          (a, b) => a + b,
          0,
        )
      : 0;
  const wageCostEst = round1(youthWages(s) * 0.052 + youthList.length * 0.25);
  const investedM = round1(upgradeSpent + wageCostEst);
  const netProfitM = round1(revenueM - investedM);

  const squadAvgAb = (s.squad || []).length
    ? (s.squad || []).reduce((sum, p) => sum + (Number(p.ability) || 65), 0) /
      s.squad.length
    : 68;
  const recommendations = youthList.map((p) => {
    const pot = Number(p.potential || p.ability || 65);
    const ab = Number(p.ability || 60);
    let path: "stay" | "loan" | "cashout" = "stay";
    let label = "留队跟练";
    let reason = "享受训练基地与老将传帮带，稳步打底";
    if (p.loan) {
      path = "loan";
      label = "外租练级中";
      reason = `正在 ${p.loan.club} 积累实战经验`;
    } else if (ab >= squadAvgAb - 5 && p.age >= 18) {
      path = "stay";
      label = "可提拔一线队";
      reason = "即战力已接近轮换门槛，可享本土/青训注册红利";
    } else if (p.age >= 19 && pot >= squadAvgAb + 4) {
      path = "loan";
      label = "建议外租练级";
      reason = "潜力高但一线队难获稳定出场，外租刷实战成长最快";
    } else if (p.age >= 21 && pot < squadAvgAb - 2) {
      path = "cashout";
      label = "建议适时套现";
      reason = "上限略逊于一线队标准，趁年轻套现并留二转分成更划算";
    }
    return {
      playerId: p.player_id,
      name: p.name,
      age: p.age,
      position: p.position,
      path,
      label,
      reason,
    };
  });

  return {
    facilityLevel: w.level || 1,
    investedM,
    revenueM,
    netProfitM,
    promotedCount: squadYouth.length,
    loanedCount: loanedYouth.length,
    youthSquadCount: youthList.length,
    pathCounts: {
      stay: recommendations.filter((x) => x.path === "stay").length,
      loan: recommendations.filter((x) => x.path === "loan").length,
      cashout: recommendations.filter((x) => x.path === "cashout").length,
    },
    recommendations,
  };
}
function academyAction(s, act, index) {
  const w = s.world;
  const cap = academySizes[w.level];
  const fail = (message) => ({ ok: false, message });
  if (s.gameOver) return fail("本局已结束");
  if (act === "upgrade") {
    if (w.level >= 5) return fail("设施已满级");
    const buildDiscount = !!(w.contracts && w.contracts.building);
    const baseCost = w.level * 5;
    const cost = round1(baseCost * (buildDiscount ? 0.8 : 1));
    if (usableCash(s) < cost)
      return fail("可用预算还差 €" + round1(cost - usableCash(s)) + "M");
    s.cash = round1(s.cash - cost);
    if (buildDiscount) delete w.contracts.building;
    w.level++;
    remember(
      s,
      "青训设施升级至 Lv." +
        w.level +
        (buildDiscount ? "（扩建分期条款 −20%）" : ""),
    );
    return {
      ok: true,
      message:
        "下次招新使用新规模" +
        (buildDiscount
          ? `（已兑现分期扩建条款，省 €${round1(baseCost * 0.2)}M）`
          : ""),
    };
  }
  const candidate = ["keep", "drop", "first"].includes(act);
  const p = candidate
    ? academyList(s)[index]
    : act === "senior-trial"
      ? s.squad[index]
      : w.youth[index];
  if (!p) return fail("人选已变动");
  if (
    s.inboxEvents.some(
      (e) =>
        e.args?.pid === p.player_id ||
        (p === s.youthProspect && [12, 14].includes(e.no)),
    )
  )
    return fail("请先解决相关事件");
  if (act === "trial" || act === "senior-trial") {
    if (!p.profile.clue || p.profile.trial || s.round >= 12 || p.loan)
      return fail("专项试训不可用");
    // 试训由玩家主动发起，只登记球员，不剥夺其他人的试训机会。
    noteStory(s, { id: "academy_trial", tag: "球探加急" }, { pid: p.player_id });
    p.profile.trial = true;
    s.inboxEvents.push({
      uid: "trial" + s.season + "_" + ++s.eventSeq,
      eventId: "academy_trial",
      title: "天才专项试训",
      tag: "球探加急",
      text: p.name + " 在跨龄对抗中脱颖而出。是否安排专属技术指导？",
      args: { pid: p.player_id },
      options: [
        { label: "专项培养", hint: "现金 −2M · 打开突破空间" },
        { label: "按常规培养", hint: "保留预算" },
      ],
    });
    return { ok: true, message: "试训报告已送达" };
  }
  if (act === "focus") {
    if (!p.focus && w.youth.filter((q) => q.focus).length >= Math.ceil(cap / 3))
      return fail("重点名额已满，请先释放一个");
    p.focus = !p.focus;
  } else if (act === "loan") {
    if (p.loan || s.round >= 11) return fail("已外租或租期不足");
    const destination = loanDestination(s, p.player_id);
    p.loan = {
      club: destination,
      priority: s.director.relations[destination] >= 20,
      share: 0.5,
      start: absTurn(s),
      appearances: 0,
      results: [],
      target: 2,
      valueAtLoan: p.market_value_m,
      abilityAtLoan: p.ability,
    };
    registerOutgoingLoan(s, p, s.clubId);
  } else if (act === "recall") {
    if (
      !p.loan ||
      absTurn(s) <= p.loan.start ||
      p.loan.appearances >= p.loan.target
    )
      return fail("未满足召回条件");
    const increase = p.wage_k * (1 - p.loan.share);
    if (wageRoom(s) < increase)
      return fail("周薪预算还差 €" + round1(increase - wageRoom(s)) + "K");
    endOutgoingLoan(s, p);
    pledgeCareer(s, p, "出场", 5);
  } else if (["keep", "drop", "first", "promote", "release"].includes(act)) {
    if (p.loan) return fail("须先召回");
    if (act === "keep" && w.youth.length >= cap * 2)
      return fail("青年队满员，需释放一个名额");
    if (
      ["first", "promote"].includes(act) &&
      s.director.ban === currentWindowKey(s)
    )
      return fail("本窗禁止注册新援");
    if (["first", "promote"].includes(act) && s.squad.length >= 30)
      return fail("一队已满");
    if (candidate && act !== "drop" && wageRoom(s) < p.wage_k)
      return fail("周薪预算还差 €" + round1(p.wage_k - wageRoom(s)) + "K");
    if (candidate) {
      const rest = academyList(s).filter((q) => q !== p);
      s.youthProspect = rest.shift() || null;
      w.batch = rest;
    } else w.youth.splice(index, 1);
    if (act === "drop" || act === "release") depart(s, p, "未留队");
    else {
      p.signedSeason = s.season;
      p.origin = "youth";
      p.contract_years = 5;
      p.market_value_m = calcMarketValue(p);
      delete p.isProspect;
      if (act === "keep") w.youth.push(p);
      else {
        delete p.focus;
        s.squad.push(p);
        if (w.theme === "本土化运动") s.trust = clamp(s.trust + 3, 0, 100);
        ownerYouthPromoteHook(s);
      }
      joinClub(
        s,
        p,
        act === "keep" ? "签约青年队" : "青训提拔",
        act !== "keep",
      );
    }
  } else return fail("未知培养操作");
  const message = {
    focus: p.focus ? "重点培养" : "释放名额",
    loan: "外租至季末",
    recall: "召回",
    drop: "放弃",
    keep: "签下",
    release: "解约",
    first: "提拔",
    promote: "提拔",
  }[act];
  remember(s, message, p, "培养");
  return { ok: true, message: message + " · " + p.name };
}
// 伤病与表现沿用同一随机流。离任后仍在外租的青年球员按原队的流计算表现。
function participationRoll(s, p, round: number) {
  const r = seasonRandom(s, "phase" + round + personKey(p));
  return { injury: r(), r };
}
function addStageForm(a, perf: number, r: () => number) {
  a.units++;
  a.form +=
    perf * (0.75 + a.pressure / 40) + ((r() - 0.5) * (20 - a.steady)) / 10;
}

// 租方逐场记录决定本段是否有过出场，成长仍按赛段累计。
function recordParticipation(s) {
  const w = s.world;
  if (w.theme === "更衣室政变" && s.coach)
    s.coach.power = clamp(s.coach.power + 1, 0, 100);
  // 赛后按实际轮换累计出场，兼容未记录出场名单的历史赛段。
  const games = s.lastWindow?.results ?? [];
  const recorded = games.some((g) => g.lineup);
  const active = new Set(recorded
    ? games.flatMap((g) => [...g.lineup, ...(g.substitutes ?? [])])
    : selectBestXI(s).xi.map((p) => p.player_id));
  const loanPool = Array.isArray(s.loanedPlayers) ? s.loanedPlayers : [];
  for (const p of [...s.squad, ...w.youth, ...loanPool]) {
    const a = profileOf(s, p);
    const { injury, r } = participationRoll(s, p, s.round);
    // 一队、外租和梯队统一在赛段末康复。新伤从下一赛段开始计算。
    const risk = recorded && s.squad.includes(p) ? 0 : a.injury / 1000;
    const injured = injury < risk + (w.theme === "伤病危机" ? 0.04 : 0);
    const plays = p.loan
      ? p.loan.lastPlayed === worldTurn(s)
      : active.has(p.player_id) && (recorded || !isPlayerOut(s, p));
    if (injured && !p.injuredRounds) {
      p.injuredRounds = 2;
      p.lastRecovery = worldTurn(s);
      a.injuries++;
    }
    if (plays) {
      if (!p.loan) a.played++;
      if (p.autoRenew && a.played >= p.autoRenew) {
        p.contract_years++;
        delete p.autoRenew;
        remember(s, "出场续约达成", p);
      }
      const perf = p.loan
        ? r() * 2
        : s.lastWindow.pts / s.lastWindow.results.length;
      addStageForm(a, perf, r);
      if (perf >= 2 && a.played === 1)
        remember(s, "一队首次高光阶段", p, "表现");
    }
    if (w.youth.includes(p) && !p.loan && p.focus) a.form += 0.6;
    if (p.loan) {
      const result = plays ? "出场" : medicallyOut(p) ? "伤停" : "替补";
      p.loan.results.push(result);
      if (
        p.age < 22 &&
        !p.loan.warned &&
        p.loan.fixtures >= 4 &&
        p.loan.matches / p.loan.fixtures < 0.5
      ) {
        p.loan.warned = true;
        addNews(
          s,
          "team",
          "外租预警",
          p.name + " 出场不足",
          "出场率低于 50%，可考虑提前召回",
          "warn",
        );
      }
      remember(s, "外租报告 · " + result, p, "阶段");
    }
  }
}
function develop(s, p, away) {
  const a = profileOf(s, p);
  if (a.last === s.season) return;
  // 只在真实成长结算前留下对照值，旧档缺失时不猜测往年能力。
  a.beforeGrowth = p.ability;
  a.last = s.season;
  const r = seasonRandom(s, "growth" + personKey(p));
  const age = p.age;
  const curve = [
    1,
    age <= 21 ? 1.55 : 0.55,
    age < 23 ? 0.45 : 1.65,
    age === 19 + (a.pro % 6) ? 2.8 : 0.8,
    0.25 + r() * 1.6,
    age < 20 ? 1.6 : 0.35,
    1.8,
  ][a.curve];
  const fit = p.tactic_tags.includes(s.coach?.tactic);
  const training = away
    ? 1
    : p.loan
      ? 0.9
      : 0.65 +
        (s.coach?.ability || 60) / 400 +
        (fit ? 0.15 : 0) +
        s.world.level * 0.04;
  const rate =
    curve *
    (s.career.director?.skills.trade && p.age <= 22 ? 1.1 : 1) *
    training *
    (0.45 + a.pro / 30 + a.discipline / 65) *
    (away
      ? 1.2
      : 0.4 +
        a.units * 0.26 +
        a.form * 0.06 +
        (p.focus ? 0.65 : 0) +
        (a.mentor ? 0.4 : 0));
  // 一般球员同样可以凭持续高表现获得一次突破机会。
  if (
    !away &&
    !a.breakthrough &&
    p.ability >= p.potential &&
    a.limit > p.potential &&
    a.units >= 4 &&
    a.form >= 9 &&
    a.pro >= 14
  ) {
    a.breakthrough = true;
    remember(s, "连续高光表现，获得突破机会", p, "表现");
  }
  // 本季评估只消费一次，不让潜力下调反向扣除现有能力。
  const suggestion = away ? null : s.world.growthPlan?.[personKey(p)];
  const growth = suggestion?.growth;
  const personality = suggestion?.personality;
  if (growth) {
    const delta = growth.pa > 0 && !a.breakthrough ? 0 : growth.pa;
    p.potential = clamp(p.potential + delta, p.ability, a.limit);
    remember(s, "成长方向 · " + growth.reason, p, "成长");
  }
  if (personality) {
    a[personality.key] = clamp(a[personality.key] + personality.delta, 1, 20);
    if (personality.trait && !p.traits.includes(personality.trait))
      p.traits.push(personality.trait);
    // 读档后仍按结算前的本季证据核实资格，避免重复或越位调整。
    if (
      personality.position &&
      eligiblePositions(p).includes(personality.position)
    ) {
      const previous = p.position;
      p.pos_prof = { ...(p.pos_prof || {}) };
      if (previous && previous !== "门将") {
        p.pos_prof[previous] = Math.max(p.pos_prof[previous] || 0, 18);
      }
      delete p.pos_prof[personality.position];
      p.position = personality.position;
      remember(s, "位置调整 · " + previous + " → " + p.position, p, "成长");
    }
    remember(s, "性格变化 · " + personality.reason, p, "成长");
  }
  const cap = a.breakthrough && !growth ? a.limit : p.potential;
  const decline =
    age >= 31
      ? 1 + Math.floor(r() * 3) + (s.world.theme === "王朝末期" ? 1 : 0)
      : 0;
  const baseChange =
    (age <= 27
      ? Math.max(0, rate) * Math.min(1, Math.max(0, cap - p.ability) / 5)
      : 0) -
    a.injuries * 0.4 -
    decline;
  // 基地只提高在队正成长，外租、衰退和此前积攒的小数不追溯重算。
  const trainingFactor = away || p.loan ? 1 : 1 + trainingBonus(s);
  const change =
    (baseChange > 0
      ? baseChange * (growth?.multiplier ?? 1) * trainingFactor
      : baseChange) + a.fraction;
  a.fraction = change - Math.trunc(change);
  p.ability = clamp(
    p.ability + Math.trunc(change),
    1,
    Math.max(cap, p.ability),
  );
  p.potential = Math.max(p.potential, p.ability);
  p.market_value_m = calcMarketValue(p);
  a.units = a.form = a.injuries = 0;
}

// 在任与离任共用同一年龄线。先按本季身份完成成长和归还，再让满 24 岁者转入旧将。
function ageAcademy(s) {
  for (const p of s.world.youth) p.age++;
  releaseOverageYouth(s);
}

// 旧版已经返聘的超龄球员也要退出，仍在履行的租约留到归队当天处理。
function releaseOverageYouth(s) {
  const youth = s.world.youth;
  for (const p of youth.slice()) {
    if (p.age <= 23 || p.loan) continue;
    youth.splice(youth.indexOf(p), 1);
    const owners = footballWorld(s).owners;
    const key = worldPersonKey(p);
    if (owners[key] === s.clubId) delete owners[key];
    depart(s, p, "青年队超龄离队");
  }
}

// 专项试训占独立培养决策位，不计为固定剧情。
function resolveTrial(s, inst, index, option) {
  const p = [...s.squad, ...s.world.youth].find(
    (p) => p.player_id === inst.args.pid,
  );
  if (!p || ![0, 1].includes(option))
    return { ok: false, message: "试训对象或选项无效" };
  if (option === 0) {
    if (usableCash(s) < 2) return { ok: false, message: "预算不足" };
    s.cash = round1(s.cash - 2);
    p.profile.breakthrough = true;
  }
  const message = inst.options[option].label;
  remember(s, message, p, "试训");
  s.inboxEvents.splice(index, 1);
  return { ok: true, message };
}
