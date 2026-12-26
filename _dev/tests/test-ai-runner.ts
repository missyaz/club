// 在真实单文件闭包里替换网络端点，回放流式检索、权限、跨回合和证据边界。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const input = (request) =>
  JSON.parse(request.messages[1].content.split("\n")[0]);
const model = {
  baseUrl: "mock",
  model: "qwen-thinking",
  enabled: true,
  apiKey: "mock",
  mode: "deep",
};
let requests = [];
let respond;
const context = vm.createContext({
  console,
  AbortController,
  TextDecoderStream,
  setTimeout,
  clearTimeout,
  fetch: async (_url, options) => {
    const request = JSON.parse(options.body);
    requests.push(request);
    const output = respond(input(request), request);
    if (output instanceof Response) return output;
    return {
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content:
                typeof output === "string" ? output : JSON.stringify(output),
            },
          },
        ],
      }),
    };
  },
});
vm.runInContext(
  script.replace(
    "function boot()",
    "globalThis.testApi={runSkill,remember,appendMessage,personKey,skillPack,skillContext,App,requestFast}; function boot()",
  ),
  context,
);
const {
  runSkill,
  remember,
  appendMessage,
  personKey,
  skillPack,
  skillContext,
  App,
} = context.testApi;
const E = context.FD_ENGINE;
const AI = context.FD_AI;
function sse(...parts) {
  return new Response(
    parts
      .map((choice) => "data: " + JSON.stringify({ choices: [choice] }) + "\n")
      .join("") + "data: [DONE]\n",
    { headers: { "content-type": "text/event-stream" } },
  );
}
const fenced = (obj) => "```json\n" + JSON.stringify(obj) + "\n```";
async function replay() {
  E.setRng(() => 0.35);
  const s = E.newGame("eng_man_red");
  const old = "旧日约定只打左路";
  appendMessage(s, { side: "user", text: old }, "coach");
  remember(s, "最早的租借经历", s.squad[0], "阶段");
  for (let i = 0; i < 50; i++) {
    appendMessage(s, { side: "user", text: "近期计划 " + i }, "coach");
    remember(s, "近期战况 " + i, s.squad[1], "表现");
  }
  // 同一条批量检索协议用于办公室、顾问和赛季复盘，旧原话与经历均不在首包。
  const query = {
    queries: [
      { query: "search_conversations", word: "旧日约定" },
      { query: "search_memory", word: "租借经历" },
    ],
  };
  const effectBefore = JSON.stringify([s.ap, s.coach.relation, s.cash]);
  for (const name of ["office-chat", "club-advisor", "season-review"]) {
    requests = [];
    respond = ({ results }) => (results ? "我记得这件事。" : fenced(query));
    const reply = await runSkill(s, model, name, {
      phase: "reply",
      role: "coach",
      question: "当时怎么安排的",
    });
    assert.equal(reply?.text, "我记得这件事。");
    assert.equal(requests.length, 2);
    assert(!requests[0].messages[1].content.includes(old));
    assert(!requests[0].messages[1].content.includes("最早的租借经历"));
    const answer = JSON.stringify(input(requests[1]).results);
    assert(answer.includes(old) && answer.includes("最早的租借经历"));
    assert.equal(requests[0].enable_thinking, false);
  }
  assert.equal(JSON.stringify([s.ap, s.coach.relation, s.cash]), effectBefore);
  // 对外角色的工具权限与内部人员不同，查询不可混入提案，也不支持任意调用。
  const external = skillContext(s, skillPack.skills["club-advisor"], {
    role: "agent",
    ids: [],
  });
  for (const forbidden of [
    "get_contract",
    "get_finance",
    "search_people",
    "create_event",
  ])
    assert.throws(() => external.query(forbidden, ""), /未授权/);
  assert.equal(external.query("search_conversations", "旧日约定").length, 0);
  // 摘要与代词原话不含姓名，仍能从姓名找到绑定的人物记录。
  const player = s.squad[0];
  const signed = remember(s, "转会签约", player);
  appendMessage(s, { side: "user", text: "他的训练怎么样" }, "coach", [
    personKey(player),
  ]);
  const internal = skillContext(s, skillPack.skills["office-chat"], {
    role: "coach",
  });
  assert(
    internal
      .query("search_memory", player.name)
      .some((f) => f.id === signed.id && f.text === "转会签约"),
  );
  assert(
    internal
      .query("search_conversations", player.name)
      .some((m) => m.text === "他的训练怎么样"),
  );
  const director = skillContext(s, skillPack.skills["game-director"], {});
  assert(director.core.proposals.includes("create_event"));
  assert(!director.core.queries.includes("create_event"));
  for (const skill of Object.values<any>(skillPack.skills)) {
    const ctx = skillContext(s, skill, {});
    assert.equal(ctx.core.queries.length, skill.tools.length);
    for (const permission of skill.proposals)
      assert.throws(() => ctx.query(permission, ""), /未授权/);
  }
  // 查询 JSON 和推理内容不得闪现在聊天框，缺少正文或被截断的结果回退。
  const log = [];
  context.document = {
    getElementById: () => ({
      set textContent(value) {
        log.push(value);
      },
    }),
  };
  App.state = s;
  App.screen = "game";
  respond = ({ results }) =>
    results
      ? sse({ delta: { content: "已找到" } })
      : sse(
          { delta: { content: '{"query":"search_conversations",' } },
          { delta: { content: '"word":"旧日约定"}' } },
        );
  assert.equal(
    (await runSkill(s, model, "chat", { phase: "reply", role: "coach" })).text,
    "已找到",
  );
  assert.deepEqual(log, ["已找到"]);
  respond = () =>
    sse(
      { delta: { reasoning_content: "内部", content: "<thi" } },
      { delta: { content: "nk>内部</thi" } },
      { delta: { content: "nk>正式回答" } },
    );
  const reply = await runSkill(s, model, "chat", { phase: "reply" });
  assert.equal(reply.text, "正式回答");
  assert.deepEqual(log, ["已找到", "正式回答"]);
  delete context.document;
  for (const malformed of [
    { delta: { content: "未完成" }, finish_reason: "length" },
    { delta: { reasoning_content: "内部" } },
    { delta: { content: "<think>不应显示" } },
  ]) {
    respond = () => sse(malformed);
    assert.equal(await runSkill(s, model, "chat", { phase: "reply" }), null);
  }
  requests = [];
  respond = () => ({
    query: "search_conversations",
    word: "近期计划 " + requests.length,
  });
  assert.equal(
    await runSkill(s, model, "chat", { phase: "reply", role: "coach" }),
    null,
  );
  assert.equal(requests.length, 4);
  requests = [];
  respond = () => ({ query: "search_memory", word: "租借经历" });
  assert.equal(
    await runSkill(s, model, "chat", { phase: "reply", role: "coach" }),
    null,
  );
  assert.equal(requests.length, 2);

  // 超长记录不挤掉可用证据。保留较短的旧记录，同时明确显示结果数量。
  const compact = E.newGame("eng_man_red");
  appendMessage(compact, { side: "user", text: old }, "coach");
  appendMessage(
    compact,
    { side: "user", text: old + "我".repeat(50000) },
    "coach",
  );
  requests = [];
  respond = ({ results }) =>
    results
      ? "找到较短的原话。"
      : { query: "search_conversations", word: "旧日约定" };
  const answer = await runSkill(
    compact,
    { ...model, contextWindow: 8000 },
    "chat",
    { phase: "reply", role: "coach" },
  );
  assert.equal(answer?.text, "找到较短的原话。");
  const matches = input(requests[1]).results[0];
  assert.equal(matches.count, 2);
  assert.deepEqual(
    matches.data.map((m) => m.text),
    [old],
  );

  // 长档不会在路由时上传所有旧将，仍能按姓名查回稳定身份并继续对话。
  for (let i = 0; i < 500; i++)
    s.world.former.push({
      player_id: "old_" + i,
      name: "昔日球员" + i,
      position: "中卫",
    });
  requests = [];
  respond = ({ task, results }) => {
    if (task.phase === "reply") return "就是这位旧将";
    if (!results) return { query: "search_people", word: "昔日球员499" };
    return fenced({
      intent: "chat",
      ids: [results[0].data[0].id],
      keywords: [],
    });
  };
  const talk = await AI.chatWithPersona(
    s,
    "coach",
    "我指的是那名老中卫",
    model,
  );
  assert.equal(talk.ids[0], "old_499");
  assert(input(requests[0]).task.directory.length <= 24);
  assert(!requests[0].messages[1].content.includes("昔日球员499"));

  // 无已结算协议时可引用本回合真实支持原话，不接受伪造编号、越界值或重复加成。
  for (const [mode, delta, source, expected] of [
    ["deep", 5, true, 5],
    ["deep", -1, true, -1],
    ["deep", 6, true, 3],
    ["deep", 1, false, 3],
    ["mixed", 5, true, 3],
  ] as const) {
    const game = E.newGame("eng_man_red");
    game.coach.relation = 50;
    const text = "董事会那边我帮你顶着";
    const msg = appendMessage(game, { side: "user", text }, "coach");
    respond = ({ task }) =>
      task.phase === "route"
        ? fenced({ intent: "support", ids: [], keywords: [] })
        : {
            text: "收到",
            delta,
            source: source ? task.evidence.supportSource : "错误主帅",
          };
    for (let i = 0; i < 2; i++)
      await AI.chatWithPersona(game, "coach", text, { ...model, mode }, msg.id);
    assert.equal(game.coach.relation, 50 + expected);
  }
  requests = [];
  respond = () => ({});
  for (const name of ["growth", "price", "personality", "round", "story"])
    await runSkill(s, model, name, {});
  // 批量任务和剧情都只在本地预留上下文，不向接口指定输出上限。
  assert.equal(requests.length, 5);
  for (const req of requests) {
    assert.equal("max_tokens" in req, false);
    assert.equal("max_completion_tokens" in req, false);
  }
  await checkCompatibility();
  console.log("AI 检索、权限、流式正文、参数协商与 7 天缓存通过");
}

async function checkCompatibility() {
  const cfg = { ...model, model: "gpt-6-luna", baseUrl: "https://mock/v1/" };
  const messages = [{ role: "user", content: "只返回 JSON 对象" }];
  const send = (config = cfg) =>
    context.testApi.requestFast(config, messages, 0.7, true, () => {});
  const rejected = (param, status = 400) =>
    Response.json(
      { error: { param, code: "unsupported_parameter", message: "拒绝参数" } },
      { status },
    );
  const success = () =>
    Response.json({
      choices: [
        { message: { reasoning: "内部", content: "<think>内部</think>{}" } },
      ],
    });
  // 单独控制沙箱时间，核对命中不续期和到期边界。
  let now = Date.now();
  context.Date = { now: () => now };
  const saved = new Map();
  context.localStorage = {
    getItem: (key) => saved.get(key),
    setItem: (key, value) => saved.set(key, value),
  };
  let respondTo;
  context.fetch = async (_, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    return respondTo(body);
  };
  requests = [];
  respondTo = (body) => {
    if (body.temperature) return rejected("temperature");
    if (body.reasoning_effort) return rejected("reasoning_effort", 422);
    return success();
  };
  assert.equal(await send(), "{}");
  assert.equal(requests.length, 3);
  assert.equal(requests[1].temperature, undefined);
  assert.equal(requests[1].reasoning_effort, "none");
  assert.equal(saved.size, 1);
  now += 7 * 24 * 60 * 60 * 1000 - 1;
  respondTo = success;
  await send({ ...cfg, baseUrl: "https://mock/v1" });
  assert.equal(requests.at(-1).temperature, undefined);
  assert.equal(requests.at(-1).reasoning_effort, undefined);
  await send({ ...cfg, model: "other" });
  assert.equal(requests.at(-1).temperature, 0.7);
  await send({ ...cfg, baseUrl: "https://other/v1" });
  assert.equal(requests.at(-1).temperature, 0.7);
  now++;
  await send();
  assert.equal(requests.at(-1).temperature, 0.7);

  // 失败不写缓存，第三次仍报错则停止。降级保留原始 JSON 提示。
  requests = [];
  respondTo = (body) => {
    if (body.stream) return new Response("stream is not supported", { status: 400 });
    if (body.response_format) return rejected("response_format.type");
    return rejected("temperature");
  };
  await assert.rejects(send(), /HTTP 400/);
  assert.equal(requests.length, 3);
  assert.equal(requests[2].stream, undefined);
  assert.equal(requests[2].response_format, undefined);
  assert.deepEqual(requests[2].messages, messages);
  for (const status of [401, 429, 500]) {
    requests = [];
    respondTo = () => rejected("temperature", status);
    await assert.rejects(send(), new RegExp("HTTP " + status));
    assert.equal(requests.length, 1);
    assert.equal(requests[0].stream, true);
    assert.ok(requests[0].response_format);
  }
}
replay().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
