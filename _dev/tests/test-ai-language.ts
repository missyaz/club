// 只替换网络响应，在实际构建的脚本中运行谈判预览、润色和传记流程。
const vm = require("node:vm");
const assert = require("node:assert/strict");
const html = require("node:fs").readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
let answer: unknown;
const context = vm.createContext({
  console,
  setTimeout,
  clearTimeout,
  AbortController,
  fetch: async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: JSON.stringify(answer) } }],
    }),
  }),
});
vm.runInContext(
  script.replace(
    "function boot()",
    "globalThis.cases = {parseTalk,validNarrative,narrateRound,seasonRandom}; function boot()",
  ),
  context,
);
const E = context.FD_ENGINE;
const { parseTalk, validNarrative, narrateRound, seasonRandom } = context.cases;
const cfg = {
  mode: "mixed",
  enabled: true,
  baseUrl: "mock",
  model: "fast",
  apiKey: "mock",
};

async function replay() {
  E.setRng(() => 0.35);
  const s = E.newGame("eng_man_red");
  const rookie = E.academyList(s)[0];
  rookie.profile.clue = "青训";
  answer = { text: "17岁进入青年队，后来参加了U19梯队的选拔。" };
  await narrateRound(s, cfg);
  assert.equal(rookie.biography, (answer as { text: string }).text);

  s.round = 3;
  let uid = "test";
  while (seasonRandom(s, "ai" + uid)() >= 0.25) uid += "a";
  const card = { uid, text: "原文", options: [{ label: "继续" }] };
  s.inboxEvents = [card];
  s.coach.relation = 80;
  answer = { intro: "第 3 轮的失误让他想起2年前的德比。" };
  await narrateRound(s, cfg);
  assert.equal(card.text, "第 3 轮的失误让他想起2年前的德比。 原文");
  assert.equal(card.options[0].label, "继续");
  assert(validNarrative("千万别错过U17梯队的比赛。"));
  assert(validNarrative("这是他代表U-19梯队踢的第15场比赛。"));
  for (const invalid of [
    "预算 € 5M",
    "奖金三千万",
    "收到 １２０ 万报价",
    "潜力达到99",
    "关系 + 3",
    "成功率 70%",
    "正式签约",
    "保证首发",
    "3年合同",
    "签约4年",
    "出场15场触发强制买断",
    "出场25场后自动续约",
  ])
    assert(!validNarrative(invalid), invalid);

  // 允许模型补齐无效占位符，预览不登记承诺。
  const preview = (result) => {
    answer = result;
    return parseTalk(s, s.squad[0], "下季放行，同时确保近期出场", cfg);
  };
  const before = s.world.promises.length;
  const offer = { terms: ["出场", "放行"], unsupported: "" };
  for (const topFour of [null, false]) {
    const draft = await preview({
      ...offer,
      topFour,
      amount: 0,
      youth: null,
      coachSelect: false,
      confidence: 0.95,
      reason: "完整表达",
    });
    assert.equal(draft.parts.length, 2);
  }
  answer = {
    topFour: true,
    amount: 30,
    youth: 1,
    terms: null,
    coachSelect: null,
    unsupported: null,
  };
  const coach = await parseTalk(
    s,
    s.squad[0],
    "前四后投入三千万，培养一人",
    cfg,
  );
  assert.equal(coach.term, "前四");
  assert.equal(coach.amount, 30);
  for (const extra of [
    { unsupported: "玩家明确否定" },
    { salary: 20 },
    { amount: 1 },
    { coachSelect: true },
    { terms: ["放行", "放行"] },
    { topFour: true, amount: 30, youth: 1 },
    { topFour: true, terms: [], amount: 0, youth: 1 },
    { topFour: true, terms: [], amount: 30, youth: 1.5 },
  ])
    assert.equal(await preview({ ...offer, ...extra }), null);
  assert.equal(s.world.promises.length, before);
  console.log("AI 叙事数字、金额和结算过滤、谈判空字段与互斥条款通过");
}

replay().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
