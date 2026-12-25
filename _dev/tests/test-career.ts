// 在最终 HTML 中注入测试出口，和实际单文件使用同一套闭包。
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const source = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(
    "function boot()",
    "globalThis.cases={App,GameStorage,loadCareer,personKey,careerRound,readyThread,closeThread,dueStories,pushEventInstance,eligibleStory,storyPerson,remember,depart,bootStorage,readFolder,appendMessage,snapshot,decodeBundle,searchMessages,memoryBody,compactJournal,codePoints,subjects,fitMessages,seasonRandom,requestFast,skillPack,skillContext,invalidateAI,narrateRound,eventInput,evaluation,priceEvidence,validPrice,lockPrice,runSkill,develop,marketKey,validateEvent,attachEvent,importance,acceptDevelopment,flushJournal,journalState,parseTalk,confirmTalk,academyPanel,careerPanel,renderInboxTab,renderStaffTab,renderFinanceTab,storyToken,recordParticipation,recruitBatch}; function boot()",
  );
const storage = new Map();
const context: any = {
  console,
  AbortController,
  setTimeout,
  clearTimeout,
  localStorage: {
    getItem: (k) => storage.get(k),
    setItem: (k, v) => storage.set(k, v),
    removeItem: (k) => storage.delete(k),
  },
};
vm.runInNewContext(source, context);
const E = context.FD_ENGINE,
  C = context.cases,
  AI = context.FD_AI;
const fresh = () => E.newGame("eng_man_red");
E.setRng(E.NEWGEN.stream("tests"));
function events() {
  const list = E.EVENTS_DATA;
  assert.equal(list.filter((e) => e.category === "flag").length, 20);
  assert.equal(
    list.slice(0, 71).filter((e) => e.category !== "flag").length,
    67,
  );
  const checked = new Set();
  for (const ev of list.slice(31, 84)) {
    for (let option = 0; option < 2; option++) {
      const s = fresh(),
        w = s.world;
      s.cash = 1000;
      s.wageCap = 100000;
      s.round = 2;
      s.receivables = [{ amount: 3, dueSeason: 2, buyer: "豪门二转" }];
      w.theme = "本土化运动";
      assert(E.academyAction(s, "keep", 0).ok);
      if (ev.no >= 77 && ev.no <= 80) assert(E.academyAction(s, "loan", 0).ok);
      s.round = 4;
      const old = s.squad.pop();
      old.departureDeal = true;
      old.profile.captain = true;
      old.retired = ev.no === 83;
      old.profile.played = 2;
      C.depart(s, old, "离队");
      for (const p of s.squad) {
        p.origin = "transfer";
        p.contract_years = 1;
        p.injuredRounds = 1;
        p.age = 31;
      }
      assert(ev.when(s), ev.id);
      const out = ev.build(s);
      assert(!/undefined|\{player\}/.test(out.text), ev.id);
      C.pushEventInstance(s, ev, out, false);
      assert(!C.eligibleStory(s, ev, out.args.pid));
      const card = s.inboxEvents[0];
      const r = E.resolveEvent(s, card.uid, option);
      assert(r.ok, ev.id + " " + r.message);
      assert(!E.resolveEvent(s, card.uid, option).ok);
      checked.add(ev.no);
      if (!w.queue.length) continue;
      const q = w.queue[0];
      const p = C.storyPerson(s, q.pid);
      s.round += 2;
      if (q.target === 87)
        s.squad.push({
          ...s.squad[0],
          player_id: "high",
          wage_k: 9999,
          signedSeason: 1,
        });
      if (q.target === 88) p.profile.played++;
      if (q.target === 90) s.lockerRoom = 40;
      if (q.target === 92) p.injuredRounds = 1;
      if (q.target === 98) p.focus = true;
      if (q.target === 99) {
        s.round += 3;
        E.settlePromises(s);
      }
      const expired = structuredClone(s);
      expired.season = 5;
      C.careerRound(expired);
      assert.equal(expired.world.queue.length, 0);
      assert.equal(C.dueStories(s), 1, "后续 " + q.target);
      const next = s.inboxEvents[0];
      assert.equal(next.no, q.target);
      for (const idx of [0, 1]) {
        const child = structuredClone(s);
        const result = E.resolveEvent(child, next.uid, idx);
        assert(result.ok, next.no + " " + result.message);
        assert(!E.resolveEvent(child, next.uid, idx).ok);
      }
      checked.add(next.no);
    }
  }
  assert.equal(checked.size, 69);
  console.log("新增 69 个事件及分支通过");
}
function evolution() {
  const r = E.NEWGEN.stream("sample");
  const bands = [0, 0, 0, 0, 0, 0],
    curves = [0, 0, 0, 0, 0, 0, 0];
  for (const weight of [0.7, 0.9, 1, 1.3, 1.6, 2]) {
    assert.equal(E.talentBand(() => 1 - Number.EPSILON, weight)[1], 99);
  }
  for (let i = 0; i < 100000; i++) {
    bands[[55, 70, 80, 85, 90, 95].indexOf(E.talentBand(r)[0])]++;
    curves[E.curveIndex(r)]++;
  }
  const compare = (values, percent) =>
    values.forEach((n, i) => {
      const p = percent[i] / 100;
      assert(Math.abs(n - 100000 * p) < 4 * Math.sqrt(100000 * p * (1 - p)));
    });
  compare(bands, [35, 38, 18, 7, 1.8, 0.2]);
  compare(curves, [40, 15, 15, 12, 10, 5, 3]);
  console.log({ bands, curves });
  const s = fresh();
  const p = s.squad[0];
  p.age = 25;
  p.ability = 60;
  p.potential = 85;
  Object.assign(p.profile, { curve: 2, limit: 90, units: 5, form: 12 });
  const idle = structuredClone(p);
  idle.profile.units = idle.profile.form = 0;
  E.develop(s, p, false);
  E.develop(s, idle, false);
  assert(p.ability > idle.ability);
  const ca = p.ability;
  E.develop(s, p, false);
  assert.equal(ca, p.ability);
  p.ability = 85;
  s.season++;
  E.develop(s, p, false);
  assert.equal(p.ability, 85);
  p.profile.breakthrough = true;
  p.profile.units = 9;
  s.season++;
  E.develop(s, p, false);
  assert(p.ability > 85 && p.ability <= 90);
  for (const [i, n] of [3, 4, 5, 6, 8].entries()) {
    s.world.level = i + 1;
    C.recruitBatch(s);
    assert.equal(new Set(E.academyList(s).map(C.personKey)).size, n);
  }
  const prospect = E.academyList(s)[0];
  s.wageCap = 100000;
  assert(E.academyAction(s, "keep", 0).ok);
  assert(E.academyAction(s, "loan", 0).ok);
  assert(!E.academyAction(s, "promote", 0).ok);
  s.round++;
  assert(E.academyAction(s, "recall", 0).ok);
  s.round += 5;
  E.settlePromises(s);
  assert.equal(s.world.promises[0].status, "违约");
  const bond = prospect.profile.bond;
  E.settlePromises(s);
  assert.equal(prospect.profile.bond, bond);
  const veteran = s.squad.pop();
  veteran.profile.played = 1;
  veteran.retired = true;
  C.depart(s, veteran, "退役");
  assert(E.induct(s, 0));
  assert(!E.induct(s, 0));
}
async function memory() {
  const s = fresh();
  delete s.world;
  s.v = 5;
  storage.set("fd_sim_save_v5", JSON.stringify(s));
  const disk = new Map();
  let failure = "";
  // 用可中断的文件替身重放写入中断和浏览器重启。
  const folder = {
    getDirectoryHandle: async () => folder,
    entries: async function* () {
      if (disk.has("save.json"))
        yield [JSON.parse(disk.get("save.json")).world.id, folder];
    },
    removeEntry: async (name) => {
      if (name.startsWith("probe")) disk.delete(name);
      else disk.clear();
    },
    getFileHandle: async (name) => ({
      getFile: async () => ({ text: async () => disk.get(name) }),
      createWritable: async () => ({
        write: async (value) => {
          if (failure === name) throw Error("配额耗尽");
          disk.set(name, value);
        },
        close: async () => {},
      }),
    }),
  };
  context.crypto = globalThis.crypto;
  context.navigator = { storage: { getDirectory: async () => folder } };
  await C.bootStorage();
  const loaded = C.GameStorage.load();
  assert(loaded.world.legacy);
  assert.equal(loaded.cash, s.cash);
  assert.equal(
    JSON.stringify(loaded.youthProspect),
    JSON.stringify(s.youthProspect),
  );
  assert.equal(C.GameStorage.load().world.id, loaded.world.id);
  assert.equal(storage.get("fd_sim_save_v5"), JSON.stringify(s));
  C.App.state = loaded;
  C.App.screen = "game";
  context.window = {};
  // 新版将生涯设置放在财务页，继续验证历史管理入口。
  C.App.financeSub = "settings";
  assert(C.renderFinanceTab(loaded).includes("Markdown"));
  assert(C.renderInboxTab(loaded).includes("承诺与谈判"));
  assert(C.renderStaffTab(loaded).includes("青训中心"));
  const id = loaded.world.id;
  assert.deepEqual([...disk.keys()].sort(), [
    "conversations.md",
    "memory.md",
    "save.json",
  ]);
  const pid = C.personKey(loaded.squad[5]);
  const original = "约定\n# 标题\n---\n- 换行";
  for (let i = 0; i < 35; i++)
    C.appendMessage(
      loaded,
      { side: "user", text: i ? String(i) : original },
      "coach",
      [pid],
    );
  C.remember(loaded, "历史标记");
  failure = "save.json";
  await assert.rejects(C.flushJournal(loaded), /配额耗尽/);
  assert.equal((await C.readFolder(folder, id)).chatLog.length, 0);
  failure = "";
  await C.flushJournal(loaded);
  const bundle = C.snapshot(loaded);
  assert(!bundle.files["save.json"].includes("chatLog"));
  const restored = C.decodeBundle(bundle);
  assert.equal(restored.chatLog.length, 35);
  assert.equal(
    C.searchMessages(restored, "标题", pid, "1", "1")[0].text,
    original,
  );
  assert.equal(C.subjects(restored, "答应过他什么", "coach")[0], pid);
  const copy = C.decodeBundle(bundle, true);
  assert.notEqual(copy.world.id, id);
  assert.equal(copy.chatLog[0].save, copy.world.id);
  for (const name of Object.keys(bundle.files)) {
    const broken = structuredClone(bundle);
    delete broken.files[name];
    assert.throws(() => C.decodeBundle(broken));
  }
  const j = C.journalState(restored);
  const n = C.codePoints(C.memoryBody(restored));
  j.memory[0].text += "事".repeat(99999 - n);
  await C.compactJournal(restored, {});
  assert.equal(C.codePoints(C.memoryBody(restored)), 99999);
  j.memory[0].text += "记";
  await C.compactJournal(restored, {});
  assert(C.codePoints(C.memoryBody(restored)) <= 20000);
  assert.equal(restored.chatLog.length, 35);
  await C.bootStorage();
  assert.equal(C.GameStorage.load().chatLog.length, 35);
  await C.GameStorage.clear();
  await C.bootStorage();
  assert(!C.GameStorage.load());
  assert.equal(C.codePoints("球⚽😀"), 3);
  C.fitMessages("", { x: "😀".repeat(149992) }, [], 1000000);
  assert.throws(() =>
    C.fitMessages("", { x: "😀".repeat(149993) }, [], 1000000),
  );
  assert.throws(() => C.fitMessages("", { x: "必要条款" }, [], 2304));
}
async function ai() {
  const cfg = {
    enabled: true,
    mode: "mixed",
    model: "fast",
    apiKey: "test",
    baseUrl: "mock",
  };
  for (const mode of ["offline", "ok", "timeout", "invalid", "stale"]) {
    const s = fresh();
    s.round = 4;
    let calls = 0;
    context.fetch = async () => {
      calls++;
      if (mode === "timeout") throw Error("timeout");
      if (mode === "stale") s.round++;
      const content = JSON.stringify(
        mode === "invalid"
          ? { action: "球探", potential: 99 }
          : { action: "长期", intro: "办公室气氛紧张。" },
      );
      return {
        ok: true,
        json: async () => ({ choices: [{ message: { content } }] }),
      };
    };
    const res = await AI.generateDynamicEvent(s, mode === "offline" ? {} : cfg);
    assert.equal(calls, mode === "offline" ? 0 : 1);
    assert.equal(res.ok, mode !== "stale");
    if (mode === "stale") {
      assert.equal(s.aiBonusUsedRound, null);
      continue;
    }
    assert.equal(res.viaLLM, mode === "ok");
    assert(!(await AI.generateDynamicEvent(s, cfg)).ok);
    assert.equal(s.inboxEvents.length, 1);
  }
  const s = fresh();
  const p = s.squad[0];
  p.profile.loyalty = 20;
  const offer = await C.parseTalk(s, p, "夺冠后明夏降低解约金", {});
  assert(C.confirmTalk(s, offer).ok);
  assert(!C.confirmTalk(s, offer).ok);
  s.season = 2;
  s.round = 4;
  E.settlePromises(s);
  assert.equal(s.world.promises[0].status, "前提未成就");
}

// 用同一批真实来源分别经过提拔、外租、出售，验证离队后只沿原身份重逢。
function pathways() {
  const original = fresh();
  original.wageCap = 200000;
  original.squad = original.squad.slice(0, 15);
  const id = C.personKey(original.youthProspect);
  for (const act of ["first", "keep", "sale"]) {
    const s = structuredClone(original);
    if (act === "sale") {
      const p = s.youthProspect;
      assert(E.sellProspect(s).ok);
      assert(s.world.former.some((t) => C.personKey(t) === id));
      s.cash = 500;
      const ev = E.EVENTS_DATA[80];
      assert(ev.when(s));
      const built = ev.build(s);
      assert.equal(built.args.pid, p.player_id);
      C.pushEventInstance(s, ev, built, false);
      assert(E.resolveEvent(s, s.inboxEvents[0].uid, 0).ok);
      assert.equal(s.squad.filter((t) => C.personKey(t) === id).length, 1);
      assert(!s.world.former.includes(p));
    } else {
      assert(E.academyAction(s, act, 0).ok);
      if (act === "keep") {
        assert(E.academyAction(s, "loan", 0).ok);
        s.lastWindow = { pts: 3, results: [{ gf: 1, ga: 0 }] };
        C.recordParticipation(s);
        assert.equal(s.world.youth[0].loan.results.length, 1);
        assert(!s.squad.some((t) => C.personKey(t) === id));
      } else assert(s.squad.some((t) => C.personKey(t) === id));
    }
  }
}
function legacyCoverage() {
  // 所有旧直接事件必须能在指定回合形成候选。
  for (const ev of E.EVENTS_DATA.slice(0, 27)) {
    const s = fresh();
    s.cash = 1000;
    s.ffpMargin = 3;
    s.squad = s.squad.slice(0, 15);
    s.rank = 20;
    s.streak.lossStreak = 3;
    s.squad[0].age = 34;
    s.squad[0].contract_years = 1;
    s.squad[0].traits.push("易闹情绪");
    s.coach.kickback_risk = 0.4;
    s.round = ev.rounds[0];
    s.sponsor.collapseAt = s.round;
    assert(ev.when(s), ev.id);
    const out = ev.build(s);
    C.pushEventInstance(s, ev, out, false);
    s.inboxEvents = [];
    assert(!C.eligibleStory(s, ev, out.args?.pid), ev.id);
    s.season += 3;
    assert(C.eligibleStory(s, ev, out.args?.pid), ev.id);
  }
}

async function main() {
  legacyCoverage();
  pathways();
  events();
  evolution();
  await memory();
  await ai();
  await harnessCases();
  await seasonsAndDialogue();
  console.log("生涯回归通过");
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
async function harnessCases() {
  const cfg = {
    enabled: true,
    mode: "deep",
    model: "fast",
    baseUrl: "mock",
    apiKey: "secret",
  };
  const s = fresh();
  const p = s.squad[0];
  const id = C.personKey(p);
  const source = C.remember(s, "出场承诺兑现", p, "承诺").id;
  function mock(make) {
    let calls = 0;
    context.fetch = async (_, opt) => {
      calls++;
      const req = JSON.parse(opt.body);
      assert.equal(
        req.messages.some((m) => m.content.includes("secret")),
        false,
      );
      const content = make(req);
      return {
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content:
                  typeof content === "string"
                    ? content
                    : JSON.stringify(content),
              },
            },
          ],
        }),
      };
    };
    return () => calls;
  }
  assert.equal(Object.keys(C.skillPack.skills).length, 13);
  const calls = mock(() => ({ text: "好的", delta: -1, source }));
  for (const [name, skill] of Object.entries(C.skillPack.skills) as any) {
    assert(skill.triggers.length);
    const before = calls();
    await C.runSkill(s, { ...cfg, mode: "offline" }, name, {});
    assert.equal(calls(), before);
    await C.runSkill(s, { ...cfg, mode: "mixed" }, name, {});
    assert.equal(calls() - before, Number(skill.modes.includes("mixed")));
    await C.runSkill(s, cfg, name, {});
    assert.equal(calls() - before, 1 + Number(skill.modes.includes("mixed")));
  }
  const external = C.skillContext(s, C.skillPack.skills["club-advisor"], {
    role: "agent",
    ids: [id],
  });
  assert.throws(() => external.query("get_finance", ""));
  assert.throws(() => external.query("read_file", ""));
  assert(!JSON.stringify(external.core).includes("potential"));
  const old = s.coach.relation;
  const ap = s.ap;
  await AI.chatWithPersona(s, "coach", "值得支持你吗？", cfg);
  assert.equal(s.coach.relation, old);
  assert.equal(s.ap, ap);
  await AI.chatWithPersona(s, "coach", "我支持你", cfg);
  await AI.chatWithPersona(s, "coach", "我支持你", {});
  assert.equal(s.coach.relation, old - 1);
  const repeat = mock(() => ({ query: "get_promises", word: "" }));
  assert.equal(await C.runSkill(s, cfg, "negotiation", {}), null);
  assert.equal(repeat(), 2);
  mock(() => {
    C.invalidateAI();
    return { text: "过期" };
  });
  assert.equal(await C.runSkill(s, cfg, "game-director", {}), null);
  assert.deepEqual([39, 40, 69, 70, 89, 90].map(C.importance), [
    "新闻",
    "候选",
    "候选",
    "优先",
    "优先",
    "跨季",
  ]);
  mock(() => ({
    unsupported: "",
    topFour: true,
    amount: 30,
    youth: 2,
    coachSelect: true,
    terms: [],
  }));
  const contract = await C.parseTalk(
    s,
    p,
    "本季前四，下季投入3000万，培养两名新人",
    cfg,
  );
  assert(contract.details.includes("主帅"));
  assert.equal(s.world.promises.length, 0);
  assert(C.confirmTalk(s, contract).ok);
  assert(!C.confirmTalk(s, contract).ok);
  s.round = 4;
  const proposal = {
    pid: id,
    family: C.eventInput(s).families[0][0],
    source,
    title: "续约风波",
    text: "给出明确答复",
    options: [
      {
        label: "谈一谈",
        actions: [{ type: "request_meeting" }, { type: "create_relationship" }],
      },
      { label: "公开", actions: [{ type: "publish_news" }] },
    ],
  };
  const bad = structuredClone(proposal);
  bad.options[0].actions.push({ type: "write_file" });
  assert(!C.attachEvent(s, bad));
  assert(C.attachEvent(s, proposal));
  assert(!C.attachEvent(s, { ...proposal, title: "换标题" }));
  const next = C.decodeBundle(C.snapshot(s));
  const uid = next.inboxEvents[0].uid;
  assert(E.resolveEvent(next, uid, 1).ok);
  assert(!E.resolveEvent(next, uid, 1).ok);
  const item = { id, source, reason: "成长", multiplier: 1.51, pa: 3 };
  C.acceptDevelopment(s, [item]);
  assert.equal(C.evaluation(s).players.size, 0);
  C.acceptDevelopment(s, [{ ...item, multiplier: 1.5 }]);
  C.acceptDevelopment(
    s,
    [{ ...item, key: "pro", delta: 2, trait: "自律" }],
    true,
  );
  p.profile.pro = 19;
  const potential = p.potential;
  s.world.growthPlan = Object.fromEntries(C.evaluation(s).players);
  C.develop(s, p, false);
  assert.equal(p.profile.pro, 20);
  assert(p.potential <= p.profile.limit);
  if (!p.profile.breakthrough) assert.equal(p.potential, potential);
  const after = JSON.stringify(p);
  C.develop(s, p, false);
  assert.equal(JSON.stringify(p), after);
  const evidence = C.priceEvidence(s, p, "sell");
  const price = {
    factor: 1.5,
    source: evidence,
    reason: "稀缺",
    wage: "提高",
    will: "愿意",
  };
  assert(!C.validPrice({ ...price, factor: 1.51 }, evidence));
  assert(!C.validPrice({ ...price, wage: "翻倍" }, evidence));
  assert(!C.validPrice(price, "不同依据"));
  C.evaluation(s).prices.set(C.marketKey(s, p, "sell"), price);
  assert.equal(C.lockPrice(s, p, "sell").factor, 1.5);
  C.invalidateAI();
  const restored = C.decodeBundle(C.snapshot(s));
  assert.equal(C.lockPrice(restored, restored.squad[0], "sell").factor, 1.5);
  restored.squad[0].contract_years++;
  assert.equal(C.lockPrice(restored, restored.squad[0], "sell").factor, 1);
  const journal = C.journalState(s);
  C.remember(s, "记录".repeat(52000));
  mock(() => {
    C.remember(s, "压缩期间追加");
    return { ids: ["伪造"] };
  });
  await C.compactJournal(s, cfg);
  assert(C.memoryBody(s).includes("压缩期间追加"));
  assert(C.memoryBody(s).includes("主帅还价"));
  const transfer = C.decodeBundle(C.snapshot(s));
  await C.flushJournal(transfer);
  assert(
    (
      await C.readFolder(
        await context.navigator.storage.getDirectory(),
        s.world.id,
      )
    ).world.promises.length,
  );
  const invalid = C.snapshot(s);
  invalid.files["memory.md"] = invalid.files["memory.md"].replace(
    '"turn":1',
    '"turn":999',
  );
  assert.throws(() => C.decodeBundle(invalid));
  console.log("Harness 三档、权限、数值与整档回放通过");
}
async function seasonsAndDialogue() {
  const s = fresh();
  const cfg = {
    enabled: true,
    mode: "mixed",
    model: "fast",
    baseUrl: "mock",
    apiKey: "key",
  };
  const messages = [];
  let answer: any = { intro: "来信到了。" };
  context.fetch = async (_, opts) => {
    const req = JSON.parse(opts.body);
    messages.push(req);
    const content = JSON.stringify(answer);
    return {
      ok: true,
      json: async () => ({ choices: [{ message: { content } }] }),
    };
  };
  s.round = 2;
  s.coach.relation = 70;
  s.streak.lossStreak = 0;
  let uid = "card";
  while (C.seasonRandom(s, "ai" + uid)() >= 0.25) uid += "a";
  const card = {
    uid,
    title: "试训",
    text: "原文",
    options: [{ label: "查看" }],
  };
  s.inboxEvents = [card];
  await C.narrateRound(s, cfg);
  assert.equal(s.world.lastObservation.score, 40);
  assert.equal(card.text, "来信到了。 原文");
  assert.equal(card.options[0].label, "查看");
  await C.narrateRound(s, cfg);
  assert.equal(messages.length, 1);
  s.inboxEvents = [];
  s.world.crisis = true;
  const source = C.remember(s, "经营困难").id;
  answer = { source, meeting: "希望谈谈工资结构", actor: "board:" + s.clubId };
  await C.narrateRound(s, cfg);
  assert.equal(s.world.lastObservation.score, 70);
  assert.equal(s.chatLog.at(-1).role, "cfo");
  assert.equal(s.inboxEvents.length, 0);
  s.world.crisis = false;
  const deep = { ...cfg, mode: "deep" };
  answer = {};
  await C.narrateRound(s, deep);
  assert.equal(s.inboxEvents.length, 0);
  s.round = 12;
  s.audit = { finalRank: 3 };
  const before = s.world.seq;
  await C.narrateRound(s, {});
  await C.narrateRound(s, {});
  assert.equal(s.world.seq, before + 1);
  assert(s.world.review.includes("声誉"));
  assert.equal(s.world.nextLead.season, 2);
  s.season = 2;
  s.audit = null;
  s.round = 1;
  s.world.nextLead.text = "未触发的预测";
  await C.narrateRound(s, deep);
  assert(!messages.at(-1).messages[1].content.includes("未触发的预测"));
  const q = {
    id: "coach",
    condition: "前四培养",
    season: 1,
    due: 23,
    status: "进行中",
    spent: 0,
    amount: 30,
    youth: 2,
  };
  s.world.promises.push(q);
  s.history.push({ season: 1, finalRank: 3 });
  s.round = 11;
  const relation = s.coach.relation;
  E.settlePromises(s);
  E.settlePromises(s);
  assert.equal(q.status, "违约");
  assert.equal(s.coach.relation, relation - 12);
  const x = fresh();
  const person = x.squad[0];
  const same = x.squad[1];
  same.name = person.name;
  const ambiguous = await AI.chatWithPersona(
    x,
    "coach",
    person.name + "值得续约吗",
    cfg,
  );
  assert(ambiguous.text.includes("同名"));
  assert.equal(
    C.subjects(x, C.personKey(person), "coach")[0],
    C.personKey(person),
  );
  await assert.rejects(
    C.requestFast({ ...cfg, model: "deepseek-reasoner" }, [], 0.5, false),
    /快速/,
  );
  const times = messages.length;
  for (let i = 0; i < 20; i++)
    await C.runSkill(x, cfg, "negotiation", { question: "条件" + i });
  assert.equal(messages.length, times + 20);
  context.fetch = async (_, opts) =>
    new Promise((resolve, reject) => {
      opts.signal.addEventListener("abort", () => reject(Error("取消")));
    });
  const pending = C.runSkill(x, cfg, "game-director", {});
  C.invalidateAI();
  assert.equal(await pending, null);
  console.log("导演评分、同名追问、跨季协议、复盘与取消通过");
}
