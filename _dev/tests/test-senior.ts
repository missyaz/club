// 在交付的 H5 脚本里绑定真实事件，模拟七个原生表单控件，不另写一套派遣逻辑。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const page = require("node:fs").readFileSync("index.html", "utf8");
const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({ console });
vm.runInContext(
  script.replace(
    "const Engine = {",
    `const Engine = {
      seniorPanel, seniorPlayer, bindEvents, worldDealBlock, commitWorldDeal,
      openSeniorTest(s) {
        App.state = s;
        runAction = fn => fn();
      },`,
  ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);
const handlers: Record<string, Function> = {};
context.document = {
  getElementById: () => ({
    addEventListener(key, run) {
      handlers[key] = run;
    },
  }),
  addEventListener() {},
};
context.HTMLButtonElement = class {};
context.FormData = class {
  form;
  constructor(form) {
    this.form = form;
  }
  forEach(read) {
    this.form
      .querySelectorAll("[name]")
      .forEach((el) => read(el.value, el.name));
  }
};
E.bindEvents();

const s = E.newGame("eng_man_red");
s.round = 7;
s.coach.power = 0;
E.openSeniorTest(s);
const panel = (entry = "ap") => E.seniorPanel(s, entry);
const initial = panel();
const fields = Object.fromEntries(
  Array.from(
    initial.matchAll(/<(?:input|select)[^>]+name="(\w+)"/g),
    (match: any) => {
      const name = match[1];
      return [
        name,
        { name, value: "", validity: { valid: true }, setAttribute() {} },
      ];
    },
  ),
);
assert.equal(Object.keys(fields).length, 7);
assert.match(initial, /class="senior-filter"[^>]+open>/);
assert.doesNotMatch(panel("market"), /class="senior-filter"[^>]+open>/);
assert.equal(initial.match(/data-field="position"/g).length, 8);
assert.equal(initial.match(/data-field="tactic"/g).length, 5);
assert.equal(initial.match(/class="senior-coach"/g).length, 1);
assert.equal(initial.match(/inputmode="decimal"/g).length, 2);
assert.equal(initial.match(/inputmode="numeric"/g).length, 2);
const leagues = new Set(E.worldClubList(s).map((c) => c.league));
assert.equal(leagues.size, 16);
for (const league of leagues)
  assert.ok(initial.includes(`<option value="${league}"`));

const presets = ["16,23", "24,29", "30,"].map((agePreset) => ({
  dataset: { agePreset },
  pressed: false,
  setAttribute(_key, value) {
    this.pressed = value === "true";
  },
}));
const error = { hidden: true, textContent: "" };
const dispatch = { disabled: false };
const summary = { textContent: "" };
const filter = { open: false };
const controls = {
  ".senior-summary": summary,
  ".senior-error": error,
  ".senior-filter": filter,
  ".senior-position [aria-pressed]": { focus() {} },
  '[data-act="senior-dispatch"]': dispatch,
  '[data-act="senior-reset"]': {},
};
const form = {
  closest: () => form,
  matches: (selector) => selector === ".senior-form",
  elements: { namedItem: (name) => fields[name] },
  checkValidity: () => true,
  querySelector: (selector) =>
    selector === ".senior-form" ? form : controls[selector],
  querySelectorAll: (selector) =>
    selector.includes("[data-field]") ? presets : Object.values(fields),
};
const click = (act: string, data = {}) => {
  const target = {
    isConnected: true,
    dataset: { act, ...data },
    closest: (selector) => (selector === "[data-act]" ? target : form),
  };
  return handlers.click({ target });
};
const input = (name, value) => {
  fields[name].value = value;
  handlers.input({ target: { form } });
};
const submit = () => handlers.submit({ target: form, preventDefault() {} });

// 同一份西乙名单，非卫星时优先找适配现帅的即战力，友好达 20 后先推荐卫星 U21。
// 选取当前存在可售、非战术适配 U21 的俱乐部，隔离关系值边界。
const satellite = "巴拉多利德";
function priorityReport(relation: number) {
  const state = E.newGame("eng_man_red");
  state.round = 7;
  state.director.fog = false;
  state.director.relations[satellite] = relation;
  state.coach.tactic = "高位逼抢";
  assert.ok(E.seniorSearch(state, { league: "西乙" }).ok);
  state.round = 8;
  E.beginRound(state);
  return state.director.reports[0].ids.map((id) => E.getTargetDef(state, id));
}
const regular = priorityReport(19);
const priority = priorityReport(20);
assert.ok(regular.every((p) => E.fitsSystem(p, "高位逼抢")));
assert.equal(priority[0].source_club_name, satellite);
assert.ok(priority[0].age <= 21 && !E.fitsSystem(priority[0], "高位逼抢"));
assert.ok(priority[0].true_ability < regular[0].true_ability);
assert.equal(priority[1].player_id, regular[0].player_id);

async function replay() {
  // 手填与预设同步，再点相同预设清空。无效范围和金额不可通过回车绕过。
  for (const preset of presets) {
    await click("senior-age", preset.dataset);
    assert.equal(
      [fields.minAge.value, fields.maxAge.value].join(","),
      preset.dataset.agePreset,
    );
    assert.ok(preset.pressed);
    await click("senior-age", preset.dataset);
    assert.equal(fields.minAge.value + fields.maxAge.value, "");
  }
  for (const [name, value] of [
    ["minAge", "14"],
    ["maxAge", "46"],
    ["minAge", "22.4"],
    ["fee", "-1"],
    ["fee", "0.25"],
    ["wage", "4"],
  ]) {
    input(name, value);
    assert.ok(dispatch.disabled && !error.hidden);
    submit();
    input(name, "");
  }
  input("minAge", "24");
  input("maxAge", "20");
  assert.match(error.textContent, /最小年龄不能大于最大年龄/);
  submit();
  assert.equal(s.ap, 2);
  assert.equal(s.director.trips.length, 0);
  input("maxAge", "29");
  assert.ok(presets[1].pressed && !dispatch.disabled && error.hidden);
  await click("senior-pick", { field: "position", value: "中卫" });
  await click("senior-pick", { field: "tactic", value: "高位逼抢" });
  input("league", "西乙");
  input("fee", "20.5");
  input("wage", "80");
  assert.match(
    summary.textContent,
    /中卫.*高位逼抢.*西乙.*24–29.*€20.5M.*€80K/,
  );
  submit();
  assert.equal(s.ap, 1);
  const d = s.director;
  assert.deepEqual(
    { ...d.trips[0].q },
    {
      position: "中卫",
      tactic: "高位逼抢",
      league: "西乙",
      minAge: 24,
      maxAge: 29,
      fee: 20.5,
      wage: 80,
    },
  );
  assert.match(panel("market"), /在途 1/);
  assert.match(panel("market"), /name="fee" value="20.5"/);

  // 派遣后重置只清表单。零预算不得被丢弃为「不限」，AP 用尽时不重复派遣。
  await click("senior-reset");
  assert.equal(summary.textContent, "不限条件");
  input("fee", "0");
  submit();
  submit();
  assert.equal(s.ap, 0);
  assert.equal(d.trips.length, 2);
  assert.deepEqual({ ...d.trips[1].q }, { fee: 0 });
  assert.match(panel(), /data-act="senior-dispatch" disabled/);
  s.round = 8;
  E.beginRound(s);
  assert.equal(d.trips.length, 0);
  assert.equal(d.reports.length, 2);
  assert.equal(d.reports[0].ids.length, 0);
  await click("senior-retry", { report: "0" });
  assert.ok(filter.open);
  assert.equal(String(fields.fee.value), "0");
  const ids = d.reports[1].ids;
  // 分层推荐已扩至六人，卡片必须逐个对应且不得重复。
  assert.equal(ids.length, 6);
  assert.equal(new Set(ids).size, ids.length);
  const market = panel("market");
  assert.match(market, /class="senior-report"[^>]+open>/);
  assert.equal(market.match(/class="senior-player"/g).length, ids.length);
  const [id, second] = ids;
  const t = E.getTargetDef(s, id);
  const card = () => E.seniorPlayer(s, id);
  const estimate = E.scoutView(s, t);
  assert.ok(!estimate.known);
  assert.ok(
    card().includes(estimate.ability) && card().includes(estimate.potential),
  );
  await click("watch-player", { id });
  await click("senior-reset");
  assert.match(panel(), /收藏名单 · 1 人/);
  assert.equal(d.reports.length, 2);
  await click("toggle-fog");
  assert.match(panel("market"), /情报迷雾 · 关/);
  assert.ok(card().includes(`能力 <b>${t.true_ability}</b>`));
  await click("toggle-fog");
  assert.deepEqual(E.scoutView(s, t), estimate);
  assert.equal(s.ap, 2);
  await click("inspect-player", { id });
  assert.equal(s.ap, 1);
  assert.ok(E.scoutView(s, t).known);
  assert.ok(!E.scoutView(s, E.getTargetDef(s, second)).known);
  assert.doesNotMatch(card(), /inspect-player/);
  assert.match(card(), /可谈/);
  s.round = 9;
  assert.match(card(), /待开窗/);
  assert.doesNotMatch(card(), /start-buy/);
  s.round = 8;

  // 对手成交后，旧报告改显当前东家并撤下谈判按钮，其他目标依旧可谈。
  const buyer = E.worldClubList(s).find((c) => c.name === "曼彻斯特城");
  const deal = {
    id: "senior-fixture",
    key: t.worldKey,
    from: t.sourceClub,
    to: buyer.clubId,
    fee: 1,
    down: 1,
    wage: t.desired_wage_k,
    years: 3,
    role: "轮换奇兵",
  };
  assert.equal(E.worldDealBlock(s, deal), "");
  E.commitWorldDeal(s, deal);
  assert.ok(card().includes(buyer.name));
  assert.match(card(), /不可谈/);
  assert.doesNotMatch(card(), /start-buy/);
  await click("start-buy", { id: second });
  assert.equal(s.negotiation.targetId, second);
  console.log("一线队球探双入口、表单交互、派遣与报告回放通过");
}
replay();
