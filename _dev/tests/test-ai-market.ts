// 运行打包后的引擎，只替换模型响应。校验真正发出的字段和最终采用的价格。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const html = fs.readFileSync("index.html", "utf8");
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const sandbox: any = { console, AbortController, setTimeout, clearTimeout };
vm.runInNewContext(
  source.replace(
    "const Engine = {",
    "const Engine = { forecastGrowth, forecastPrices, lockPrice, marketKey, validPrice, evaluation, remember, personKey,",
  ),
  sandbox,
);
const E = sandbox.FD_ENGINE;
const cfg = {
  mode: "deep",
  model: "fast",
  enabled: true,
  apiKey: "mock",
  baseUrl: "mock",
};
const requests = [];
const reason = "边锋库存紧张，对方急卖";
let beforeReturn = (_task) => {};
sandbox.fetch = async (_url, options) => {
  const request = JSON.parse(options.body);
  const core = JSON.parse(request.messages[1].content.split("\n")[0]);
  requests.push(core);
  const task = core.task;
  beforeReturn(task);
  const items = task.market
    ? task.market.map(({ id, source }) => ({
        id,
        source,
        factor: 1.2,
        wage: "维持",
        will: "愿意",
        reason,
      }))
    : task.players.map(({ id, source }) => ({
        id,
        source,
        multiplier: 1.1,
        pa: 0,
        key: "pro",
        delta: 1,
        reason: "参与训练",
      }));
  const message = { content: JSON.stringify({ items }) };
  return { ok: true, json: async () => ({ choices: [{ message }] }) };
};

async function main() {
  E.setRng(() => 0.35);
  const s = E.newGame("eng_man_red");
  s.round = 3;
  const target = E.getTargetDef(s, "mkt_01");
  const owner = s.squad[0];
  owner.profile.request = "request_transfer";
  // 未签字的经营建议在聊天期间仍可接收，不能因为事实序号变化被丢弃。
  const pending = E.forecastPrices(s, cfg);
  E.remember(s, "聊了天气", null, "关系");
  await pending;
  const buy = requests.find((q) => q.task.market[0].kind === "buy");
  const sell = requests.find((q) => q.task.market[0].kind === "sell");
  const row = buy.task.market.find((p) => p.id === target.player_id);
  for (const r of [buy, sell]) {
    assert.deepEqual(
      r.task.ids,
      r.task.market.map((p) => p.id),
    );
    assert.deepEqual(
      r.get_contract,
      r.task.market.map((p) => [p.id, p.wage_k, p.contract_years]),
    );
  }
  assert.equal(row.name, target.name);
  assert.equal(row.age, target.age);
  assert.equal(row.position, target.position);
  assert.equal(row.wage_k, target.desired_wage_k);
  assert.equal(row.contract_years, null);
  assert.equal(row.ability, E.scoutView(s, target).ability);
  for (const key of [
    "hidden_injury_risk",
    "true_ability",
    "is_kickback_trap",
    "loyalty",
    "profile",
  ])
    assert(!Object.hasOwn(row, key));
  assert.equal(sell.task.market[0].contract_years, owner.contract_years);
  assert.equal(sell.task.market[0].will, "申请转会");
  const count = requests.length;
  E.remember(s, "又一次对话", null, "关系");
  await E.forecastPrices(s, cfg);
  assert.equal(requests.length, count);
  assert.equal(E.lockPrice(s, target, "buy").reason, reason);
  assert.equal(E.lockPrice(s, owner, "sell").factor, 1.2);
  const price = { ...E.lockPrice(s, target, "buy") };
  assert(E.validPrice({ ...price, reason: "年轻球员市场供给紧张" }, row.source));
  for (const change of [
    { reason: " " },
    { reason: "年龄较小，再次溢价" },
    { reason: "能力达到 99，应再次溢价" },
    { reason: "收到 €300M 报价" },
    { source: "伪造依据" },
    { factor: 1.6 },
  ])
    assert(!E.validPrice({ ...price, ...change }, row.source));

  // 续约只改变当事人的估价版本，已展示和未展示的其他人仍能保留价格。
  s.squad[1].contract_years++;
  assert.equal(E.lockPrice(s, s.squad[1], "sell").factor, 1);
  assert.equal(E.lockPrice(s, s.squad[2], "sell").factor, 1.2);
  s.squad[3].wage_k++;
  await E.forecastPrices(s, cfg);
  assert.equal(requests.length, count + 1);
  assert.deepEqual(requests.at(-1).task.ids, [s.squad[3].player_id]);
  // 旧档以原报价恢复。迁移完成后，只有合同的新条件才开启新报价。
  const legacy = E.newGame("eng_man_red");
  legacy.round = 3;
  const veteran = legacy.squad[0];
  const legacyKey = JSON.stringify(
    JSON.parse(E.marketKey(legacy, veteran, "sell")).slice(0, 14),
  );
  legacy.world.quotes = { [legacyKey]: { ...price, factor: 1.3 } };
  assert.equal(E.lockPrice(legacy, veteran, "sell").factor, 1.3);
  assert(!Object.hasOwn(legacy.world.quotes, legacyKey));
  veteran.wage_k++;
  assert.equal(E.lockPrice(legacy, veteran, "sell").factor, 1);

  const old = E.newGame("eng_man_red");
  old.round = 3;
  beforeReturn = (task) => {
    if (
      task.market[0].kind === "sell" &&
      task.ids.includes(old.squad[0].player_id)
    )
      old.squad[0].wage_k++;
  };
  await E.forecastPrices(old, cfg);
  assert.equal(E.lockPrice(old, old.squad[0], "sell").factor, 1);
  assert.equal(E.lockPrice(old, old.squad[1], "sell").factor, 1.2);

  const audit = E.newGame("eng_man_red");
  audit.round = 12;
  audit.audit = {};
  const [first, second, third] = audit.squad;
  beforeReturn = () => {};
  const growth = E.forecastGrowth(audit, cfg);
  first.profile.units++;
  E.remember(audit, "关于下赛季的闲聊", null, "关系");
  await growth;
  const players = E.evaluation(audit).players;
  assert(!players.has(E.personKey(first)));
  assert(players.get(E.personKey(second)).growth);
  assert(players.get(E.personKey(second)).personality);
  const sent = requests.length;
  await E.forecastGrowth(audit, cfg);
  for (const request of requests.slice(sent))
    assert.deepEqual(request.task.ids, [E.personKey(first)]);
  third.profile.injuries++;
  E.remember(audit, "再次发言", null, "关系");
  assert(!E.evaluation(audit).players.has(E.personKey(third)));
  assert(E.evaluation(audit).players.has(E.personKey(second)));

  // 相同对象进入下一轮时，上一轮仍在途的请求不得落入新计划。
  const changed = E.newGame("eng_man_red");
  changed.round = 3;
  const late = E.forecastPrices(changed, cfg);
  changed.round = 4;
  await late;
  assert.equal(E.evaluation(changed).prices.size, 0);
  console.log("AI 市场可见字段、供需说明、聊天保留预测及按人失效通过");
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
