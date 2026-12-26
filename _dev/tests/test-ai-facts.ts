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
    "const Engine = {personKey,remember,visibleFacts,eventRow,eventInput,narrateRound,attachEvent,archiveWorldFacts,",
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

// 归档超过 600 条的生涯时，不靠固定剧情队列或未结协议间接保住证据。
function checkArchive() {
  const game = E.newGame("eng_man_red");
  const player = game.squad[0];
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
  console.log("剧情可见摘要、旧线召回、导演正文与危机动作筛选通过");
}
checkDirector().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
