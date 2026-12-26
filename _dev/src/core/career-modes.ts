// 开局方案只在首次签约时应用，履历与进度跟随总监，俱乐部债务留在原队。
const CAREER_MODES = [
  { id: "free", name: "自由生涯", description: "按俱乐部原有条件上任。" },
  {
    id: "grassroots",
    name: "草根逆袭",
    description:
      "从声望低于 6500 的球队出发。个人声望 40 起步，争取执掌声望至少 8100 的豪门。",
  },
  {
    id: "revival",
    name: "豪门复兴",
    description:
      "接手声望至少 7800 的球队。预算减半，信任 40，更衣室稳定度 50，带领原队重夺联赛冠军。",
  },
  {
    id: "academy",
    name: "青训教父",
    description:
      "三级青训设施，初始预算减半。累计提拔 3 名不同球员，青训出售收入达到 €20M。",
  },
  {
    id: "rescue",
    name: "财政救援",
    description:
      "预算 €5M、FFP −€12M、工资帽为现有周薪的 95%。次季偿还 €12M，留队至偿债后通过财政审查。",
  },
  {
    id: "custom",
    name: "自定义生涯",
    description:
      "自定首队预算、老板与难度。轻松每轮 3 AP、信任 +15，标准 2 AP，困难 1 AP、信任 −15。",
  },
  {
    id: "unemployed",
    name: "待业总监",
    description:
      "先申请职位，按老板的经营偏好回答面试问题。收到录用通知后才能上任。",
  },
] as const;

type CareerMode = (typeof CAREER_MODES)[number]["id"];
interface CareerOptions {
  mode: CareerMode;
  budget?: number;
  owner?: string;
  challenge?: "easy" | "normal" | "hard";
  answer?: number;
}

// 各联赛提供一个非豪门职位。反复打开面试不会重抽喜好或改变比赛随机数。
function jobVacancies(): DbClubRecord[] {
  return LEAGUES.flatMap((league) =>
    CLUBS_DB.clubs
      .filter((c) => c.league === league && c.reputation < 7000)
      .sort((a, b) => b.reputation - a.reputation)
      .slice(0, 1),
  );
}

function careerEligibility(mode: CareerMode, clubId: string): string {
  const club = CLUB_BY_ID[clubId];
  if (!club) return "请先选择俱乐部";
  if (mode === "grassroots" && club.reputation >= 6500)
    return "草根逆袭要求球队声望低于 6500";
  if (mode === "revival" && club.reputation < 7800)
    return "豪门复兴要求球队声望至少 7800";
  if (
    mode === "unemployed" &&
    !jobVacancies().some((c) => c.club_id === clubId)
  )
    return "这家俱乐部没有发布职位";
  return "";
}

const INTERVIEW_PLANS = {
  oil_tycoon: "引进即战力球星，优先保住短期排名",
  smart_us: "低价签年轻球员，严控工资与净投入",
  member_club: "提拔本土青训，留住球迷喜爱的核心",
  impatient_family: "给老板指定的人选机会，及时汇报战绩",
};

function jobInterview(clubId: string) {
  const club = CLUB_BY_ID[clubId];
  const plans = Object.values(INTERVIEW_PLANS);
  const offset = Math.floor(stableUnitHash(clubId) * plans.length);
  return {
    question:
      club.display_name +
      " · " +
      ownerArchetype(clubId).name +
      "希望达到「" +
      club.board.goal_label +
      "」，你打算如何建队？",
    answers: plans.slice(offset).concat(plans.slice(0, offset)),
  };
}

function interviewResult(clubId: string, answer: number) {
  const error = careerEligibility("unemployed", clubId);
  if (error) return { ok: false, message: error };
  const owner = ownerArchetype(clubId);
  const ok = jobInterview(clubId).answers[answer] === INTERVIEW_PLANS[owner.id];
  return {
    ok,
    message: ok
      ? CLUB_BY_ID[clubId].display_name + " 已发出录用通知"
      : "面试未通过。老板偏好：" +
        owner.ruleSummary +
        "。可重新面试或申请其他职位。",
  };
}

function startCareer(clubId: string, options: CareerOptions) {
  const { mode, budget, owner, challenge, answer } = options;
  if (!CAREER_MODES.some((m) => m.id === mode)) throw Error("未知生涯模式");
  if (mode === "unemployed") {
    const result = interviewResult(clubId, answer);
    if (!result.ok) throw Error(result.message);
  } else {
    const error = careerEligibility(mode, clubId);
    if (error) throw Error(error);
  }
  if (mode === "custom") {
    if (!Number.isInteger(budget) || budget < 0 || budget > 500)
      throw Error("预算须为 0 至 500 之间的整数（百万欧元）");
    if (!Object.hasOwn(OWNER_ARCHETYPES, owner)) throw Error("请选择老板性格");
    if (!["easy", "normal", "hard"].includes(challenge))
      throw Error("请选择经营难度");
  }
  return newGame(clubId, undefined, undefined, options);
}

function setupCareerMode(s, options?: CareerOptions) {
  if (options && options.mode !== "free") {
    // 重开只继承起始设置，旧档的达成状态和累计交易不得进入新档。
    const { mode, budget, owner, challenge, answer } = options;
    s.career.path = { mode, clubId: s.clubId };
    if (mode === "custom")
      Object.assign(s.career.path, { budget, owner, challenge });
    if (mode === "unemployed") s.career.path.answer = answer;
  }
  const path = s.career.path;
  if (!path) return;
  // 跳槽沿用总监难度，绝不再次注入初始资金或债务。
  if (path.mode === "custom") {
    const ap = { easy: 3, normal: 2, hard: 1 }[path.challenge];
    s.maxAp = ap;
    s.trust = clamp(s.trust + (ap - 2) * 15, 0, 100);
    if (s.clubId === path.clubId) {
      s.ownerArchetype = path.owner;
      s.board.owner_style = OWNER_ARCHETYPES[path.owner].name;
    }
  }
  if (!options) {
    if (path.mode === "grassroots" && worldReputation(s, s.clubId) >= 8100)
      completeCareerGoal(s);
    return;
  }
  switch (path.mode) {
    case "grassroots":
      s.career.reputation = 40;
      break;
    case "revival":
      s.cash = round1(s.cash / 2);
      s.trust = 40;
      s.lockerRoom = 50;
      break;
    case "academy":
      s.world.level = 3;
      s.cash = round1(s.cash / 2);
      path.promoted = [];
      path.sales = 0;
      break;
    case "rescue":
      s.cash = 5;
      s.ffpMargin = -12;
      s.wageCap = round1(totalWage(s) * 0.95);
      s.payables.push({
        dueSeason: 2,
        amount: 12,
        ffpAmount: 0,
        source: "rescue",
        label: "财政救援 · 偿还旧债",
      });
      break;
    case "custom":
      s.cash = path.budget;
      break;
  }
  remember(s, careerBrief(s), null, "生涯");
}

// 只在真实提拔与成交入口累计，查询界面和读档均不改变进度。
function careerYouthProgress(s, p, fee?: number) {
  const path = s.career.path;
  if (path?.mode !== "academy" || path.completed) return;
  if (fee !== undefined) {
    path.sales = round1(path.sales + fee);
  } else if (!path.promoted.includes(personKey(p))) {
    path.promoted.push(personKey(p));
  }
}

function completeCareerGoal(s) {
  const path = s.career.path;
  if (path.completed) return;
  path.completed = true;
  const name = CAREER_MODES.find((m) => m.id === path.mode).name;
  s.career.achievements.push(name);
  s.career.milestones.push({
    season: s.season,
    club: s.clubName,
    type: "career",
    text: name + " · 达成生涯目标",
  });
  remember(s, name + " · 达成生涯目标", null, "生涯");
  addNews(
    s,
    "board",
    "生涯里程碑",
    name + " · 目标达成",
    "已记入总监履历，可继续执教。",
    "good",
  );
}

function settleCareerGoal(s) {
  const path = s.career.path;
  if (!path || path.completed) return;
  const home = path.clubId === s.clubId;
  const achieved =
    (path.mode === "revival" && home && s.audit.finalRank === 1) ||
    (path.mode === "academy" &&
      path.promoted.length >= 3 &&
      path.sales >= 20) ||
    (path.mode === "rescue" &&
      home &&
      s.season >= 2 &&
      s.cash >= 0 &&
      s.ffpMargin >= 0 &&
      !s.audit.ffpPenalty &&
      !s.audit.ffpLimited &&
      !s.audit.wageOver &&
      !s.payables.some((p) => p.source === "rescue"));
  if (achieved) completeCareerGoal(s);
}

function careerBrief(s): string {
  const path = s.career.path;
  if (!path) return "";
  const name = CAREER_MODES.find((m) => m.id === path.mode).name;
  if (path.completed) return name + " · 已达成，继续自由执教";
  const home = CLUB_BY_ID[path.clubId].display_name;
  switch (path.mode) {
    case "grassroots":
      return (
        name +
        " · 个人声望 " +
        s.career.reputation +
        "，目标执掌声望 ≥8100 的豪门"
      );
    case "revival":
      return name + " · 带领" + home + "夺得联赛冠军";
    case "academy":
      return (
        name +
        " · 已提拔 " +
        path.promoted.length +
        "/3 人，青训出售 €" +
        path.sales +
        "M / €20M"
      );
    case "rescue":
      return (
        name +
        " · " +
        home +
        "次季偿还 €12M。偿债后季末现金和 FFP 均不为负，工资合规"
      );
    case "custom":
      return (
        name +
        " · " +
        { easy: "轻松", normal: "标准", hard: "困难" }[path.challenge] +
        " · 每轮 " +
        s.maxAp +
        " AP · " +
        ownerArchetype(s).name
      );
    case "unemployed":
      return name + " · 首份聘书来自" + home;
  }
}
