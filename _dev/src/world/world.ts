// 转会市场、青训和旧将共用来源身份，展示名不参与关联。
function personKey(p) {
  return !p.is_newgen && p.source_uid != null
    ? "real_" + p.source_uid
    : p.player_id;
}
function seasonRandom(s, tag) {
  return NEWGEN.stream([s.newgenSeed, s.season, tag].join("|"));
}
function remember(
  s,
  text,
  p = null,
  kind = "俱乐部",
  event?: "academy-promotion" | "promise-broken" | "promise-settled",
  milestone = false,
) {
  const w = s.world;
  const entry = {
    id: ++w.seq,
    turn: absTurn(s),
    season: s.season,
    kind,
    ...(milestone ? { milestone } : {}),
    ...(event ? { event } : {}),
    person: p ? personKey(p) : "",
    text: (p ? p.name + " · " : "") + text,
  };
  w.facts.push(entry);
  return entry;
}
// 普通 HTTP 缺少 randomUUID，使用随机字节生成新档和导入副本的独立标识。
function newSaveId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  if (globalThis.crypto?.getRandomValues) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join("");
  }
  return "save-" + Date.now() + "-" + Math.random().toString(36).slice(2);
}

function ensureWorld(s, fresh = false) {
  if (s.world) return s.world;
  // 档案目录采用独立 UUID，不消耗比赛随机数。
  s.v = 6;
  s.world = {
    legacy: !fresh && !!s.youthProspect,
    version: 1,
    semanticVersion: 1,
    id: newSaveId(),
    seq: 0,
    archivedFactCount: 0,
    archivedUpToSeq: 0,
    facts: [],
    promises: [],
    former: [],
    hall: [],
    history: {},
    queue: [],
    started: 0,
    closed: 0,
    level: 1,
    youth: [],
    batch: [],
    contracts: {},
    theme: "",
    synced: 0,
    leaguePowers: {},
    leaguePromoted: {},
  };
  for (const h of s.history || [])
    remember(
      s,
      "S" +
        h.season +
        " " +
        h.club +
        " 第" +
        h.finalRank +
        "名" +
        (h.champion ? " 冠军" : ""),
    );
  for (const p of [...s.squad, ...academyList(s)]) {
    profileOf(s, p);
    remember(s, "在册 · " + p.position, p);
  }
  startTheme(s, fresh);
  return s.world;
}
function joinClub(s, p, reason, promoted = false) {
  const w = ensureWorld(s);
  const key = worldPersonKey(p);
  const i = w.former.findIndex((old) => worldPersonKey(old) === key);
  if (i >= 0) {
    const old = w.former.splice(i, 1)[0];
    // 正式谈判已带回现东家的人物资料。只有未携带履历的旧入口才需补齐，不能用离队快照倒退成长。
    if (p !== old && !p.profile) {
      const member = worldMember(s, key);
      if (member && member.player !== p) inheritPlayerHistory(s, p, member);
      else {
        p.profile = old.profile;
        p.ability = old.ability;
        p.age = old.age;
        p.potential = old.potential;
      }
    }
    reason = "重返球队 · " + reason;
  }
  profileOf(s, p);
  remember(s, reason, p, "俱乐部", promoted ? "academy-promotion" : undefined);
  if (promoted) {
    // 出身俱乐部随球员保留，转会及外租均不改变青训归属。
    p.academyClub ??= s.clubId;
    careerYouthProgress(s, p);
  }
}
function depart(s, p, reason) {
  profileOf(s, p);
  s.world.former.push(p);
  p.departed = s.season;
  remember(s, reason, p, "离队");
}
function pledgeCareer(s, p, condition, delay) {
  const w = s.world;
  const due = absTurn(s) + delay;
  const id = personKey(p);
  if (
    w.promises.some(
      (q) => q.id === id && q.condition === condition && q.status === "进行中",
    )
  )
    return;
  w.promises.push({
    id,
    name: p.name,
    condition,
    due,
    status: "进行中",
    start: profileOf(s, p).played,
    season: s.season,
  });
  remember(
    s,
    condition + " · 到期 T" + due + "，兑现关系 +4，违约 −12",
    p,
    "承诺",
  );
}
// 结算只登记一次，导演直接使用此标记，不解析履历文案。
function rememberSettlement(s, q, p = null) {
  const event = q.status === "违约" ? "promise-broken" : "promise-settled";
  const fact = remember(s, q.condition + " · " + q.status, p, "承诺", event);
  if (q.coach_id) {
    fact.person = q.id;
    q.settlement = fact.id;
  }
}
// 离任失效，重新上任不恢复旧约。
function closeCoachAgreements(s) {
  // 离任时清除当任主帅的引援分歧，不能让接任者背负旧账。
  if (s.director?.recruitment?.coachId !== s.coach?.coach_id && s.director?.recruitment) {
    delete s.director.recruitment;
    s.director.tacticalDivergence = 0;
  }
  for (const q of s.world.promises) {
    if (
      !q.coach_id ||
      q.status !== "进行中" ||
      q.coach_id === s.coach?.coach_id
    )
      continue;
    q.status = "客观失效";
    remember(s, q.name + "离任，协议失效", null, "承诺").person = q.id;
  }
}
function coachEvidence(s, source) {
  // 同时匹配签约人、实际结算编号和履约结果。
  const q = s.world.promises.find(
    (q) =>
      q.coach_id &&
      q.coach_id === s.coach?.coach_id &&
      q.settlement === source &&
      ["兑现", "违约"].includes(q.status),
  );
  return (
    !!q &&
    visibleFacts(s).some(
      (f) =>
        f.id === source &&
        f.kind === "承诺" &&
        f.person === q.id &&
        f.event ===
          (q.status === "兑现" ? "promise-settled" : "promise-broken"),
    )
  );
}
function settlePromises(s) {
  closeCoachAgreements(s);
  for (const q of s.world.promises) {
    // 补强承诺在关窗时按实际签约人单独结算，不计入青训协议。
    if (q.kind === "recruit_fit" || q.status !== "进行中" || absTurn(s) < q.due) continue;
    if (q.coach_id) {
      const result = s.history.find((h) => h.season === q.season);
      const promoted = s.world.facts.filter(
        (f) => f.season === q.season + 1 && f.event === "academy-promotion",
      );
      const count = new Set(
        promoted
          .filter((f) => !q.select || q.picks?.includes(f.person))
          .map((f) => f.person),
      ).size;
      q.status =
        !result || result.finalRank > 4
          ? "前提未成就"
          : q.spent >= q.amount && count >= q.youth
            ? "兑现"
            : "违约";
      if (s.coach && q.status !== "前提未成就")
        s.coach.relation = clamp(
          s.coach.relation + (q.status === "兑现" ? 4 : -12),
          0,
          100,
        );
      rememberSettlement(s, q);
      continue;
    }
    const p = [...s.squad, ...s.world.youth, ...s.loanedPlayers].find(
      (p) => personKey(p) === q.id,
    );
    const champion = s.history.find((h) => h.season === q.season)?.champion;
    if (!p) q.status = q.condition === "放行" ? "兑现" : "客观失效";
    else if (
      (q.condition === "夺冠降价" && !champion) ||
      (q.condition === "放行" && !q.offer)
    )
      q.status = "前提未成就";
    else if (q.condition === "夺冠降价") {
      p.releaseClause = true;
      p.releasePrice = round1(calcMarketValue(p) * 0.8);
      q.status = "兑现";
    } else
      q.status = (
        q.condition === "出场" ? p.profile.played > q.start : q.accepted
      )
        ? "兑现"
        : "违约";
    if (p && ["兑现", "违约"].includes(q.status)) {
      p.profile.bond += q.status === "兑现" ? 4 : -12;
      if (q.status === "违约") p.profile.grievance = true;
    }
    rememberSettlement(s, q, p);
  }
}
// 每季一条主线，局面不合适的题材不入池，结果取决于经营行为。
const themes = [
  ["黄金一代", "高潜权重增加 25%", "签下青训新人"],
  ["财政寒冬", "新赞助报价降低 15%", "现金保持正值"],
  ["更衣室政变", "主帅权力每阶段 +1", "更衣室保持 65"],
  ["豪门复兴", "专项资金 +8M", "达到董事会目标"],
  ["经纪人战争", "续约薪资要求提高 8%", "完成续约"],
  ["伤病危机", "额外伤病风险", "赛季末无人受伤"],
  ["王朝末期", "老将退步加速", "提拔新人"],
  ["欧战奇迹", "奖金 +6M", "打进前三"],
  ["金元入侵", "球员挂牌估价提高 10%", "完成出售"],
  ["本土化运动", "提拔青训奖励信任", "提拔新人"],
];
function startTheme(s, fresh = true) {
  const w = s.world;
  const pool = themes.filter(
    ([name]) =>
      (fresh || !["欧战奇迹", "豪门复兴"].includes(name)) &&
      name !== w.theme &&
      (name !== "欧战奇迹" || s.history.at(-1)?.finalRank <= 4) &&
      (name !== "王朝末期" || s.squad.some((p) => p.age >= 31)) &&
      (name !== "更衣室政变" || s.coach) &&
      (name !== "豪门复兴" || s.history.length),
  );
  const [name, effect, target] =
    pool.find((t) => t[0] === w.nextTheme) ||
    pool[Math.floor(seasonRandom(s, "theme")() * pool.length)];
  delete w.nextTheme;
  w.theme = name;
  w.goal = target;
  w.effect = effect;
  w.renewed = false;
  if (name === "豪门复兴") s.cash += 8;
  if (name === "欧战奇迹") s.cash += 6;
  remember(
    s,
    name +
      " · " +
      effect +
      " · " +
      target +
      " · 主帅 " +
      (s.coach?.name || "空缺"),
    null,
    "主线",
  );
}
// 运行时保留四季明细和永久里程碑。更早记录只移出热数据，原文仍在记忆档案。
const FACT_PERMANENT_KINDS = new Set(["传奇", "退役", "季末", "主线", "复盘", "教练"]);
const FACT_ROLLING_SEASONS = 4;

const memoryTopics = ["全部", "比赛", "建设", "经营", "转会", "财政", "决策", "管理", "球迷", "阵容"];
function memoryTopic(kind: string) {
  if (memoryTopics.includes(kind)) return kind;
  if (["教练", "关系", "承诺"].includes(kind)) return "管理";
  if (["离队", "谈判"].includes(kind)) return "转会";
  if (["表现", "阶段", "试训", "培养", "成长", "发现"].includes(kind)) return "阵容";
  return "决策";
}

function isProtectedFact(s, f) {
  const w = s.world;
  if (FACT_PERMANENT_KINDS.has(f.kind)) return true;
  if (f.milestone) return true;
  // 尚待履约的提拔证据保留至实际结算。
  if (
    f.event === "academy-promotion" &&
    w.promises.some(
      (q) =>
        q.coach_id &&
        q.status === "进行中" &&
        f.season === q.season + 1 &&
        (!q.select || q.picks?.includes(f.person)),
    )
  )
    return true;
  if (
    f.kind === "承诺" &&
    (w.promises || []).some(
      (q) =>
        q.status === "进行中" &&
        (q.id === f.person || (q.coach_id && !f.person)) &&
        q.season === f.season,
    )
  )
    return true;
  // 未结线程从建立当季起的关联记录继续保留，避免选完选项就忘。
  if (
    f.person &&
    (w.queue || []).some((q) => {
      if (!q.pid) return false;
      const p = storyPerson(s, q.pid);
      const pk = p ? personKey(p) : q.pid;
      return (
        (f.person === pk || f.person === q.pid) &&
        (Number(f.season) || 0) >= (Number(q.season) || 0)
      );
    })
  )
    return true;
  return false;
}

// 待办事项直接引用事实编号。每位仍有心结的球员额外保留最近一次违约，解开后恢复正常归档。
function activeStoryFactIds(s) {
  const w = s.world;
  const ids = new Set<number>((w.followups || []).map((q) => q.source));
  const unresolved = new Set(
    [...s.squad, ...w.youth, ...s.loanedPlayers]
      .filter((p) => p.profile?.grievance)
      .map(personKey),
  );
  for (let i = w.facts.length - 1; i >= 0 && unresolved.size; i--) {
    const f = w.facts[i];
    if (
      f.event === "promise-broken" &&
      f.turn <= absTurn(s) &&
      unresolved.delete(f.person)
    )
      ids.add(f.id);
  }
  return ids;
}

function archiveWorldFacts(s) {
  const w = s.world;
  if (!w || !Array.isArray(w.facts)) return 0;
  if (typeof w.archivedFactCount !== "number") w.archivedFactCount = 0;
  if (typeof w.archivedUpToSeq !== "number") w.archivedUpToSeq = 0;
  const before = w.facts.length;
  if (!before) return 0;
  const j = collectMemory(s);
  // OPFS 以 save.json 提交为准，纯会话模式由整档快照携带记忆。
  const dropAllowed = (f) => !hasPersistentStorage() || f.id <= j.committedSeq;
  const protectedFacts = new Set<any>();
  const active = activeStoryFactIds(s);
  for (const f of w.facts) {
    if (active.has(f.id) || isProtectedFact(s, f)) protectedFacts.add(f);
  }
  const kept = w.facts.filter(
    (f) =>
      protectedFacts.has(f) ||
      (Number(f.season) || 0) >=
        (Number(s.season) || 0) - (FACT_ROLLING_SEASONS - 1) ||
      !dropAllowed(f),
  );
  if (kept.length === before) return 0;
  const keptSet = new Set(kept);
  const removed = w.facts.filter((f) => !keptSet.has(f));
  w.facts = kept;
  w.archivedFactCount += removed.length;
  for (const f of removed)
    w.archivedUpToSeq = Math.max(w.archivedUpToSeq, Number(f.id) || 0);
  return removed.length;
}

function finishTheme(s) {
  const w = s.world;
  const graduated = s.squad.some(
    (p) => p.origin === "youth" && p.signedSeason === s.season,
  );
  const ok = [
    graduated || w.youth.some((p) => p.signedSeason === s.season),
    s.cash > 0,
    s.lockerRoom >= 65,
    s.audit.met,
    w.renewed,
    !s.squad.some((p) => p.injuredRounds),
    graduated,
    s.rank <= 3,
    s.seasonStats.sold > 0,
    graduated,
  ][themes.findIndex((t) => t[0] === w.theme)];
  s.trust = clamp(s.trust + (ok ? 2 : -2), 0, 100);
  remember(
    s,
    w.theme +
      (ok ? " · 目标达成，信任 +2" : " · 目标落空，信任 −2") +
      " · " +
      s.clubName +
      " 第" +
      s.audit.finalRank +
      "名" +
      (s.audit.finalRank === 1 ? " 冠军" : "") +
      " · FFP " +
      s.ffpMargin,
    null,
    "季末",
  );
  // 普通记录在最近四季常驻，较早原文仍可通过存档检索。
  archiveWorldFacts(s);
}
// 赛季排名确定后才执行主帅的选人权，不替玩家签约或扣款。
function coachAcademyPicks(s) {
  closeCoachAgreements(s);
  for (const q of s.world.promises) {
    if (
      q.kind === "recruit_fit" ||
      !q.coach_id ||
      q.status !== "进行中" ||
      q.season + 1 !== s.season ||
      q.picks
    )
      continue;
    const result = s.history.find((h) => h.season === q.season);
    if (!result || result.finalRank > 4) {
      q.status = "前提未成就";
      remember(s, "未进入前四，协议不生效", null, "承诺");
      continue;
    }
    if (!q.select) continue;
    const players = [...academyList(s), ...s.world.youth]
      .sort(byAbilityDesc)
      .slice(0, q.youth);
    q.picks = players.map(personKey);
    q.names = players.map((p) => p.name);
    remember(s, "主帅选定培养对象 · " + q.names.join("、"), null, "承诺");
  }
}
function careerRound(s) {
  if (s.round === 1) coachAcademyPicks(s);
  const w = s.world;
  settlePromises(s);
  settleFollowups(s);
  if (w.coach !== s.coach?.name) {
    w.coach = s.coach?.name;
    remember(s, "教练席 · " + (w.coach || "空缺"), null, "教练");
  }
  if (s.round === 6)
    remember(s, w.theme + " · 半程检视 · " + w.goal, null, "主线");
  if (s.ffpMargin < 0 && !w.crisis)
    remember(s, "财政预警 FFP " + s.ffpMargin, null, "财政");
  w.crisis = s.ffpMargin < 0;
  for (const q of [...w.queue]) {
    if (q.until < absTurn(s)) closeThread(s, q, "窗口关闭");
  }
}
function careerEnd(s) {
  for (const p of academyList(s)) depart(s, p, "招新期结束，未签约");
  const w = s.world;
  finishTheme(s);
  for (const p of w.former) {
    if (p.retired || p.departed === s.season) continue;
    p.age++;
    if (p.age >= 36) {
      p.retired = true;
      delete p.loan;
      remember(s, "挂靴 · 本队参赛阶段 " + p.profile.played, p, "退役");
    } else {
      develop(s, p, true);
      remember(
        s,
        "旧将近况 · 能力 " + p.ability + " · " + (p.destination || "自由市场"),
        p,
        "阶段",
      );
    }
  }
  // 与积分榜、保级买断使用同一赛季的降级线，在球员成长和联赛切换前兑现条款。
  const relegated = s.audit.finalRank > safeLeagueRank(s.leagueTeams.length);
  // 外租球员由 tickLoans 单独成长，避免同季结算两次。
  for (const p of [...s.squad, ...w.youth]) {
    if (p.relegation && relegated) {
      p.releaseClause = true;
      p.releasePrice = round1(calcMarketValue(p) * 0.6);
    }
    develop(s, p, false);
    if (p.loan && !p.loanClub) {
      remember(s, "租期结束，回归青训", p);
      endOutgoingLoan(s, p);
    }
  }
  ageAcademy(s);
  return tickLoans(s);
}
function induct(s, index) {
  const p = s.world.former[index];
  if (!p?.retired || !p.profile.played || s.world.hall.includes(personKey(p)))
    return false;
  s.world.hall.push(personKey(p));
  remember(s, "入选俱乐部名人堂", p, "传奇");
  return true;
}
