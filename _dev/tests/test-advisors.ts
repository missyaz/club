// 在实际交付脚本内重建曼城首轮。只模拟网络，不读取个人存档。
const vm = require("node:vm");
const assert = require("node:assert/strict");
const html = require("node:fs").readFileSync("index.html", "utf8");
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
let answer = (task: any): any => ({ text: "无效内容" });
const requests: string[] = [];
const context = vm.createContext({
  console,
  setTimeout,
  clearTimeout,
  AbortController,
  fetch: async (_, opt) => {
    const content = JSON.parse(opt.body).messages[1].content;
    requests.push(content);
    const data = answer(JSON.parse(content.split("\n")[0]).task);
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify(data) } }],
      }),
    };
  },
});
vm.runInContext(
  source.replace(
    "function boot()",
    "globalThis.office={chatWithPersona,AI_PERSONAS,appendMessage,personKey,snapshot,decodeBundle,enNameForUid};function boot()",
  ),
  context,
);
const E = context.FD_ENGINE;
const { chatWithPersona, AI_PERSONAS, appendMessage, personKey } =
  context.office;
const cfg = {
  mode: "mixed",
  enabled: true,
  apiKey: "mock",
  model: "fast",
  baseUrl: "mock",
};
async function replay() {
  E.setRng(() => 0.35);
  const s = E.newGame("club_679");
  assert.equal(s.squad.length, 25);
  Object.assign(s, { cash: 115.4, wageCap: 4221.2, ffpMargin: 68.3 });
  const ask = (
    role: string,
    input: string | number,
    config: Partial<typeof cfg> = { enabled: false },
  ) => {
    const question =
      typeof input === "number"
        ? AI_PERSONAS.find((p) => p.id === role).prompts[input]
        : input;
    return chatWithPersona(s, role, question, config);
  };
  appendMessage(
    s,
    { side: "ai", text: "建议引进 Enzo Fernández 加强中场。" },
    "coach",
  );
  const before = JSON.stringify(s);
  const tactics = await ask("coach", 0);
  assert.match(tactics.text, /高位逼抢/);
  assert.doesNotMatch(tactics.text, /引进 Enzo/);
  const enzo = s.squad.find(
    (p) => context.office.enNameForUid(p.source_uid) === "Enzo Fernández",
  );
  assert(enzo);
  const reviewEnzo = (await ask("scout", 1)).text;
  assert(reviewEnzo.includes(enzo.name) && reviewEnzo.includes("在队"));
  assert.match((await ask("scout", 2)).text, /无法确认/);
  assert.match((await ask("agent", 0)).text, /暂无/);
  const finance = (await ask("cfo", 0)).text;
  for (const value of ["3702.8", "4221.2", "518.4", "115.4", "68.3"])
    assert(finance.includes(value), finance);
  assert.doesNotMatch((await ask("cfo", 1)).text, /Haaland/);
  assert.equal(JSON.stringify(s), before);
  // 原存档另有青训外租，半薪 0.15K 也参与游戏的总额取整。
  s.world.youth.push({ wage_k: 0.3, loan: { share: 0.5 } });
  assert.match((await ask("cfo", 0)).text, /3703K.*518.2K/);
  s.world.youth.pop();
  // 覆盖全部快捷话术，模拟模型只选择证据，不能任意改写账本。
  answer = (task) =>
    task.phase === "advisor"
      ? { highlight: 0 }
      : { intent: "chat", ids: [], keywords: [] };
  for (const role of AI_PERSONAS) {
    for (const prompt of role.prompts) {
      const local = await ask(role.id, prompt);
      assert(local.text.length > 0);
      if (role.id === "coach" && prompt !== role.prompts[0]) {
        const relation = s.coach.relation;
        await ask(role.id, prompt, cfg);
        assert.equal(s.coach.relation, relation);
        continue;
      }
      for (const mode of ["mixed", "deep"]) {
        const online = await ask(role.id, prompt, { ...cfg, mode });
        assert.equal(online.viaLLM, true, prompt);
        assert.equal(online.text.replace("重点 · ", ""), local.text);
      }
    }
  }
  assert.equal(s.counterUses._chat_soothe, true);
  answer = () => ({ highlight: 1, text: "虚构买家，剩余工资是支出" });
  const bad = await ask("cfo", 0, cfg);
  assert.equal(bad.viaLLM, false);
  assert.equal(bad.text, finance);
  answer = () => {
    throw Error("断线");
  };
  assert.equal((await ask("cfo", 0, cfg)).text, finance);
  answer = (task) =>
    task.phase === "route"
      ? { intent: "advice", topic: "decline", ids: [], keywords: [] }
      : { highlight: 0 };
  const last = s.squad.at(-1);
  Object.assign(last.profile, { beforeGrowth: 80, last: 1 });
  last.ability = 77;
  const decline = await ask("scout", "最近有谁不如以前了吗", cfg);
  assert(decline.text.includes(last.name) && decline.text.includes("下降 3"));
  assert(
    (await ask("scout", last.name + " 有没有下滑")).ids.includes(
      personKey(last),
    ),
  );
  // 自由输入即使被判为普通闲聊，也不能直接展示模型编造的事实。
  const fake = "周薪支出是 €518.4K，现金为 €999M，建议引进 Enzo Fernández";
  answer = (task) =>
    task.phase === "route"
      ? { intent: "chat", ids: [], keywords: [] }
      : { text: fake };
  const free = await ask("cfo", "说说我们的周薪支出和现金", cfg);
  assert.match(free.text, /3702\.8K/);
  assert.doesNotMatch(free.text, /999M|引进 Enzo/);
  for (const role of AI_PERSONAS) {
    const reply = await ask(role.id, "你对当前情况怎么看？", cfg);
    assert.doesNotMatch(reply.text, /999M|引进 Enzo/);
  }
  answer = () => ({ intent: "clarify", clarification: fake });
  assert.doesNotMatch((await ask("coach", "还有呢？", cfg)).text, /999M/);

  // 阵型中的必需位置不能因名单为空而消失。
  const squad = s.squad;
  s.squad = squad.filter((p) => p.position !== "门将");
  assert.match((await ask("coach", 0)).text, /门将.*可上场 0 人/);
  s.squad = squad.filter((p) => p.position !== "中卫");
  assert.match((await ask("coach", 0)).text, /中卫.*可上场 0 人/);
  s.squad = squad;

  // 额外筹资已扣除现有现金，不能再扣一次，分期尾款不能填本期缺口。
  s.cash = 1;
  const target = "本窗口准备支付 €80M，需要额外筹集 €79M，请比较卖人方案。";
  const raising = await ask("cfo", target);
  assert.match(raising.text, /筹资目标 €79M/);
  assert.match(raising.text, /缺口 €79M/);
  assert.match((await ask("cfo", "需要额外筹集 €79M，卖谁")).text, /缺口 €79M/);
  assert.match((await ask("cfo", "计划卖人筹集 79M 美元")).text, /单位/);
  assert.match((await ask("cfo", "卖人筹集 €79K/周")).text, /单位/);
  assert.doesNotMatch(raising.text, /暂不出售/);
  assert.match(
    (await ask("cfo", "打算支付 8000 万欧元，卖谁？")).text,
    /筹资目标 €79M/,
  );
  assert.match((await ask("cfo", "卖人筹集 €79000K")).text, /筹资目标 €79M/);
  assert.match((await ask("cfo", "卖人筹集 79")).text, /单位/);
  s.cash = 115.4;
  const first = await ask("cfo", 0);
  appendMessage(s, { ...first, side: "ai" }, "cfo", first.ids);
  assert.equal((await ask("cfo", 0)).text, first.text);
  answer = () => ({ text: "可以动用 €115.4M，签约前留好工资空间。" });
  assert.equal((await ask("cfo", 0, cfg)).viaLLM, true);
  answer = () => ({ text: "可以动用 €999M。" });
  assert.equal((await ask("cfo", 0, cfg)).viaLLM, false);
  const targets = await ask("coach", "需要哪个后腰我去淘？");
  assert.match(targets.text, /后腰.*初评.*周薪/);
  assert.ok(targets.ids.length >= 1 && targets.ids.length <= 4);
  appendMessage(s, { ...targets, side: "ai" }, "coach", targets.ids);
  assert.match((await ask("coach", "便宜点的人选呢？")).text, /后腰/);
  // 追问没有再说位置。深度模式必须沿用本档主帅的上一条建议，候选编号来自本轮证据。
  const followup = "便宜点的人选呢？";
  const deep = { ...cfg, mode: "deep" };
  let candidate = "";
  answer = (task) => {
    if (task.phase !== "advisor") return { intent: "support", ids: [], keywords: [] };
    assert.equal(task.role, "coach");
    assert.equal(task.question, followup);
    const first = task.evidence[0];
    assert.match(first.summary, /后腰.*初评.*周薪/);
    candidate = first.id;
    return {
      text: "想省预算，我会先谈这名后腰。" + first.summary,
      highlightIds: [candidate],
    };
  };
  const cheaper = await ask("coach", followup, deep);
  assert.equal(cheaper.viaLLM, true);
  assert.ok(candidate && cheaper.advisor.recommendations.includes(candidate));
  assert.match(cheaper.text, /^想省预算/);
  answer = () => ({ text: "先联系这名后腰。", highlightIds: ["unknown-player"] });
  const invalid = await ask("coach", followup, deep);
  assert.equal(invalid.viaLLM, false);
  assert.match(invalid.text, /后腰.*初评/);
  s.wageCap = 3702.7;
  assert.match((await ask("cfo", 0)).text, /最新情况.*超额 €0.1K/);
  s.wageCap = 4221.2;
  assert.match((await ask("cfo", 2)).text, /待收/);
  s.sponsor.collapsed = true;
  assert.match((await ask("cfo", 2)).text, /违约/);

  // 释放报名名额后形成多名真实推荐，读档后重新核对归属。
  s.squad.splice(-2);
  s.round = 3;
  const snapshotBefore = JSON.stringify(s);
  const report = await ask("coach", 0);
  assert(report.advisor.recommendations.length > 1);
  assert.match((await ask("scout", 0)).text, /首年/);
  assert.equal(JSON.stringify(s), snapshotBefore);
  appendMessage(
    s,
    { ...report, side: "ai", text: report.text + " 内部专属标记" },
    "coach",
    report.ids,
  );
  const restored = context.office.decodeBundle(context.office.snapshot(s));
  const review = await chatWithPersona(
    restored,
    "scout",
    "主帅推荐的球员有没有水分？",
    {},
  );
  assert.equal(review.ids.length, report.ids.length);
  assert.match(review.text, /初评/);
  assert.doesNotMatch(review.text, /内部专属标记/);
  restored.career.sim.terms.push({ from: 3, clubId: restored.clubId });
  assert.match(
    (await chatWithPersona(restored, "scout", "主帅推荐的球员有没有水分？", {}))
      .text,
    /暂无可核实/,
  );

  const star = s.squad[0];
  star.sellOnPercent = 10;
  s.listing = {
    playerId: star.player_id,
    offers: [{ buyer: "沙特豪门", total: 100, immediate: 55, id: "cash" }],
  };
  const sale = await ask("cfo", "出售 " + star.name + " 能回血多少");
  assert.match(sale.text, /分成 €10M.*净收 €45M.*后续 €45M.*FFP 改善 €90M/);
  assert.match((await ask("cfo", target)).text, /缺口 €34M/);
  assert.match((await ask("cfo", "卖人需要额外筹集 €45M")).text, /缺口 €0M/);
  answer = (task) =>
    task.phase === "route"
      ? { intent: "advice", topic: "sale", ids: [], keywords: [] }
      : { highlight: 0 };
  assert.match((await ask("cfo", target, cfg)).text, /缺口 €34M/);
  requests.length = 0;
  answer = () => ({ highlight: 0 });
  assert.match((await ask("agent", 2, cfg)).text, /正式报价/);
  assert(requests.length > 0);
  assert(!requests.join("").includes("内部专属标记"));
  assert(!requests.join("").includes("get_finance"));
  assert(requests.every((msg) => Array.from(msg).length < 150000));
  star.renewAfter = 100;
  star.contract_years = 1;
  assert.match((await ask("agent", "谁有续约风险")).text, /拒绝再谈/);
  assert.match(
    (await ask("agent", "怎么压低 Antony 的周薪")).text,
    /佣金.*预计索薪/,
  );
  console.log("曼城顾问、12 条话术、对话恢复、报价与角色权限回放通过");
}
replay().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
