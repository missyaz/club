// 只替换外部模型响应，读取打包后的导演请求和实际发出的剧情。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const context = vm.createContext({
  console,
  AbortController,
  setTimeout,
  clearTimeout,
});
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = {personKey,remember,visibleFacts,eventRow,eventInput,narrateRound,attachEvent,archiveWorldFacts,spawnEvents,maybeTriggerPressConference," +
      "buildWorldBriefing,upcomingDraws,interpretPlayerSearch,polishAction,ticketPrices," +
      "validateEvent,readableMemorySummary,collectMemory,snapshot,decodeBundle,skillContext," +
      "get skillPack() { return skillPack; },",
  ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);
const s = E.newGame("eng_man_red");
const p = s.squad[0];
const id = E.personKey(p);
const w = s.world;
s.round = 5;
const signed = E.remember(s, "转会签约", p);
const discovery = E.remember(
  s,
  "青训考察 · 自律标兵 · 儿时球迷 · 真实潜力99",
  p,
  "发现",
);
const privateRow = E.remember(s, "工资档案 · 内部金额", p);
privateRow.contract = "绝密合同";
const visible = E.visibleFacts(s);
assert(visible.some((f) => f.id === signed.id && f.text === "转会签约"));
assert(visible.some((f) => f.kind === "俱乐部" && f.text.includes("在册")));
assert(
  visible.some((f) => f.id === discovery.id && f.text.includes("自律标兵")),
);
assert(!/真实潜力|内部金额|绝密合同/.test(JSON.stringify(visible)));
for (const role of ["agent", "player"]) {
  const rows = E.visibleFacts(s, role, [id]);
  assert(!rows.some((f) => f.kind === "俱乐部" || f.kind === "发现"));
}

// 新增大量近况，确保早期未决承诺、未结线程与长期恩怨仍然有来源。
const promise = E.remember(s, "出场 · 到期 T10", p, "承诺");
w.promises.push({
  id,
  status: "进行中",
  condition: "出场",
  due: 10,
  season: s.season,
});
const decision = E.remember(s, "隐藏的结算数值", p, "决策");
decision.choice = E.eventRow(42).title + " / 调整队长";
w.queue.push({
  pid: p.player_id,
  season: s.season,
  source: 42,
  target: 89,
  due: 8,
});
const followup = E.remember(s, "挽留计划", p, "剧情");
w.followups = [
  { pid: id, source: followup.id, type: "schedule_followup", due: 8 },
];
p.profile.grievance = true;
const breach = E.remember(s, "放行 · 违约", p, "承诺", "promise-broken");
for (let i = 0; i < 110; i++) {
  E.remember(s, "训练近况 " + i, p, "阶段");
}
const future = E.remember(s, "未来交易", p, "表现");
future.turn += 1;
const input = E.eventInput(s);
for (const fact of [promise, decision, followup, breach]) {
  assert(input.sources.some((f) => f.id === fact.id));
}
assert(!/未来交易|隐藏的结算数值/.test(JSON.stringify(input)));
assert.equal(
  new Set(input.sources.map((f) => f.id)).size,
  input.sources.length,
);

// 收网时用真实动作区分日常与业务，标题中的“日常”和“玩笑”不决定结果。
s.espionage.caughtRole = "cfo";
const proposal = {
  title: "日常训练的一句玩笑引发续约争议",
  text: "球员希望明确未来。",
  pid: id,
  source: breach.id,
  options: [
    { label: "沟通", actions: [{ type: "create_relationship" }] },
    { label: "发声", actions: [{ type: "publish_news" }] },
  ],
};
assert(!E.attachEvent(s, { ...proposal, title: "休息室聚会" }, true));
proposal.options[0] = {
  label: "谈续约",
  actions: [{ type: "request_renewal" }],
};
assert(!E.attachEvent(s, { ...proposal, tag: "日常" }));
assert(!E.attachEvent(s, { ...proposal, source: future.id }));
assert(E.attachEvent(s, proposal, true));

// 换动作和换球员无法绕过标题冷却，另一个人发生的真正不同事件仍可发出。
{
  const game = E.newGame("eng_man_red");
  game.round = 5;
  const [one, two] = game.squad;
  const original = {
    ...proposal,
    source: "situation",
    pid: E.personKey(one),
    title: one.name + "：训练争议！",
  };
  assert(E.attachEvent(game, original));
  game.inboxEvents = [];
  const changed = {
    ...original,
    pid: E.personKey(two),
    title: two.name + " · 训 练争议",
    options: [
      { label: "私下沟通", actions: [{ type: "create_relationship" }] },
      proposal.options[1],
    ],
  };
  assert.equal(E.validateEvent(game, changed), null);
  changed.title = "球迷见面会";
  assert(E.validateEvent(game, changed));
  changed.pid = E.personKey(one);
  game.round = 10;
  assert.equal(E.validateEvent(game, changed), null);
  game.round = 11;
  assert(E.validateEvent(game, changed));
}

// 归档超过 600 条的生涯时，不靠固定剧情队列或未结协议间接保住证据。
function checkArchive() {
  const game = E.newGame("eng_man_red");
  const player = game.squad[0];
  const works = E.remember(game, "训练楼开工 · €8M", null, "建设");
  const pending = E.remember(game, "外租回访", player, "剧情");
  const broken = E.remember(
    game,
    "违反出场承诺",
    player,
    "承诺",
    "promise-broken",
  );
  game.world.followups = [
    { source: pending.id, pid: E.personKey(player), due: 50 },
  ];
  player.profile.grievance = true;
  game.season += 4;
  for (let i = 0; i < 640; i++) {
    E.remember(game, "训练近况 " + i, player, "阶段");
  }
  assert(E.archiveWorldFacts(game) > 0);
  assert.equal(game.world.facts.filter(f => f.text.includes("训练近况")).length, 640);
  const loaded = E.decodeBundle(E.snapshot(game));
  assert(E.readableMemorySummary(loaded, "阵容", 21).includes("训练近况 0"));
  assert(!E.readableMemorySummary(loaded, "建设").includes("训练近况"));
  assert(E.readableMemorySummary(loaded, "建设").includes(works.text));
  // 关键词与原文没有交集，仍应按话题找到四季前归档的建设记录。
  const chat = E.skillPack.skills["office-chat"];
  const question = { role: "coach", question: "最近有什么基建项目？" };
  const answer = E.skillContext(loaded, chat, question);
  assert(answer.optional.some(row => row.id === works.id));
  assert(answer.optional.length < 100);
  const external = E.skillContext(loaded, chat, { ...question, role: "agent" });
  assert(!external.optional.some(row => row.id === works.id));
  const retained = E.eventInput(game).sources.map((f) => f.id);
  assert(retained.includes(pending.id));
  assert(retained.includes(broken.id));

  game.world.followups = [];
  player.profile.grievance = false;
  E.archiveWorldFacts(game);
  assert(!game.world.facts.some((f) => [pending.id, broken.id].includes(f.id)));
}
checkArchive();

async function checkDirector() {
  w.crisis = true;
  let task;
  context.fetch = async (_, options) => {
    const body = JSON.parse(options.body);
    task = JSON.parse(body.messages[1].content.split("\n")[0]).task;
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content: "{}" } }] }),
    };
  };
  await E.narrateRound(s, {
    enabled: true,
    mode: "mixed",
    model: "fast",
    baseUrl: "mock",
    apiKey: "mock",
  });
  assert(task.blockedDaily);
  assert(
    task.sources.some(
      (f) => f.id === decision.id && f.text === decision.choice,
    ),
  );
  assert(task.recentSourceIds.includes(decision.id));
  assert(!task.recentSourceIds.includes(future.id));
  assert(!w.motives.some((m) => m.source === future.id));

  // 模型只提供模板和合法签表偏好。实际问题、票价反馈方向和对阵由本地确定。
  const club = E.newGame("eng_man_red");
  club.round = 5;
  E.tickCupRound(club);
  E.buildWorldBriefing(club);
  const lead = club.director.worldBrief.items[0];
  club.squad[0].payClaim = { name: "同位置球员" };
  const press = E.maybeTriggerPressConference(club);
  const topics = press.questions.map((q) => q.prompt);
  const response = {
    questions: ["主帅也在场，{话题}", "球迷想知道，{话题}"],
    draws: [{ kind: "ucl", index: 2, comment: "边路较量值得关注。" }],
    pressComments: [{ id: "q1_blame", media: "这个回答把压力推给了教练席。", fan: "看台可不想看内斗。" }],
    agents: [{ id: E.personKey(club.squad[0]), text: "同样是主力，我们也希望得到尊重。" }],
    stories: [
      { id: "news0", headline: "球场观察｜{事实}", comment: "关键在于如何调整节奏。", fan: "等着看临场变化。" },
      { id: "fake", headline: "凭空编造的头条{事实}" },
      { id: "news1", comment: "已经签约，花费€90M" },
    ],
    fanLines: ["涨价让人失望。", "票价可以接受。", "期待全家一起去看球。"],
    event: {
      ...proposal,
      pid: E.personKey(club.squad[0]),
      source: "situation",
    },
  };
  let directorCalls = 0;
  let material;
  const candidates = E.upcomingDraws(club).find((entry) => entry.cup.kind === "ucl").options;
  context.fetch = async (_, options) => {
    const body = JSON.parse(options.body);
    const { task } = JSON.parse(body.messages[1].content.split("\n")[0]);
    if (task.actions) {
      material = task.editorial;
      directorCalls++;
    }
    const content = task.actions ? JSON.stringify(response) : "{}";
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content } }] }),
    };
  };
  const deep = {
    enabled: true,
    mode: "deep",
    model: "fast",
    baseUrl: "mock",
    apiKey: "mock",
  };
  await E.narrateRound(club, deep);
  assert.equal(material.press.length, 2);
  assert(material.stories.length <= 4);
  assert.equal(material.draws.find((d) => d.kind === "ucl").candidates.length, 3);
  assert.equal(JSON.stringify(material).includes("hidden_injury_risk"), false);
  assert(club.news.some((n) => n.title === "球场观察｜" + lead.title && n.text.includes(lead.detail)));
  assert(club.news.some((n) => n.tag === "经纪人来信"));
  assert(!club.news.some((n) => n.title.includes("凭空编造") || n.text.includes("花费€90M")));
  assert(!club.news.some((n) => n.tag === "发布会点评"));
  assert.equal(press.questions[0].options[0].apply.fanQuote, response.pressComments[0].fan);
  assert.equal(press.questions[0].prompt, "主帅也在场，" + topics[0]);
  assert.equal(press.questions[1].prompt, "球迷想知道，" + topics[1]);
  assert.equal(club.world.aiLastLog.status, "accepted");
  assert.equal(club.world.fanLines[1], response.fanLines[1]);
  const saved = JSON.parse(JSON.stringify(club));
  assert.ok(!saved.world.aiLastLog && !saved.world.fanLines);
  const draw = E.worldCompetitions(saved).ucl.selected;
  assert.equal(JSON.stringify(draw), JSON.stringify(candidates[2].games));
  await E.narrateRound(saved, deep);
  assert.equal(directorCalls, 1);
  assert(E.answerPressConference(club, "q1_blame").ok);
  assert(club.news.some((n) => n.text === response.pressComments[0].media));
  assert.equal(draw.length, 12);
  const fixtures = draw.map((g) => [g.homeId, g.awayId]);
  // 固定事件数为零时，深度模式仍能挂载一张原创事件。
  saved.round = 6;
  saved.eventIntensity = "calm";
  E.setRng(() => 0);
  E.spawnEvents(saved);
  assert.equal(saved.inboxEvents.filter((card) => card.isAI).length, 1);
  E.tickCupRound(saved);
  const games = E.worldCompetitions(saved).ucl.rounds[0];
  assert.deepEqual(games.map((g) => [g.homeId, g.awayId]), fixtures);
  const node = saved.cupRun.nodes[0];
  const matches = saved.world.facts.filter(f => f.kind === "比赛");
  assert(matches.some(f => f.text.includes("抽签") && f.text.includes(node.opponent)));
  assert(matches.some(f => f.text.includes(node.score) && f.text.includes(node.opponent) &&
    f.text.includes("奖金 €")));

  // 编辑只能传递台词与白名单筛选条件。错误候选和金额不能改变游戏。
  const local = E.newGame("eng_man_red");
  local.round = 5;
  const first = E.upcomingDraws(local).find((d) => d.cup.kind === "ucl").options[0].games;
  const answers = {
    search: { filters: { position: "前锋", maxAge: 30, minAbility: 120, limit: 800, fitOnly: "true" } },
    coach: { text: "联赛任务也要顾及，我会给年轻人机会。", factor: 1 },
    ticket: { text: "已经入账九百万" },
  };
  const ticketTasks = [];
  context.fetch = async (_, options) => {
    const { task } = JSON.parse(JSON.parse(options.body).messages[1].content.split("\n")[0]);
    if (task.phase === "ticket") ticketTasks.push(task);
    const answer = answers[task.phase] ?? { draws: [{ kind: "ucl", index: 9 }] };
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(answer) } }] }) };
  };
  await E.narrateRound(local, deep);
  assert.equal(JSON.stringify(E.worldCompetitions(local).ucl.selected), JSON.stringify(first));
  const q = await E.interpretPlayerSearch(local, deep, "找24岁以下、预算内的契合后腰");
  assert.deepEqual({ ...q }, { position: "后腰", maxAge: 24, affordableOnly: true, fitOnly: true });
  const cash = local.cash;
  const willingness = E.rotationReport(local).willingness;
  E.setSportingPriority(local, "杯赛锻炼新人");
  await E.polishAction(local, deep, "coach");
  assert.equal(local.director.priorityReply.line, answers.coach.text);
  assert.equal(E.rotationReport(local).willingness, willingness);
  const policy = E.clubOperations(local).ticketPolicy;
  const draft = E.ticketPrices(policy);
  const priorPrice = policy.regularPrice;
  const fans = local.director.fans;
  const margin = local.ffpMargin;
  draft.regularPrice = 50;
  const float = E.floatTicketPrices(local, draft);
  assert(float.ok);
  // 同一份真实涨价草稿分别送给模拟编辑。按玩家最终可见文案判断是否采纳。
  const samples: [string, boolean][] = [
    [answers.ticket.text, false],
    ["球迷欢迎涨价，欣然接受。", false],
    ["俱乐部已确认晋级。", false],
    ["预计上座率会下降 12%。", false],
    ["看台担心散票涨得太快，要求公开解释。", true],
    ["死忠组织在酝酿抗议，家庭看台也开始犹豫。", true],
    ["当地媒体质疑这次调价的时机。", true],
  ];
  let expected = float.message;
  let accepted = 0;
  for (const [text, valid] of samples) {
    answers.ticket = { text };
    await E.polishAction(local, deep, "ticket", draft);
    if (valid) expected = "反对 · " + text;
    assert.equal(policy.lastFloatSummary, expected, text);
    if (policy.lastFloatSummary === "反对 · " + text) accepted++;
  }
  assert.equal(ticketTasks.length, samples.length);
  assert(ticketTasks.every(task => task.direction === "反对" && task.changePercent === 79));
  assert.equal(policy.regularPrice, priorPrice);
  assert.equal(local.director.fans, fans);
  assert.equal(local.ffpMargin, margin);
  assert.equal(local.cash, cash);
  console.log("football-editor 模拟放风采纳", accepted, "拒绝", samples.length - accepted);
  console.log("剧情可见摘要、旧线召回、导演正文与危机动作筛选通过");
}
checkDirector().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
