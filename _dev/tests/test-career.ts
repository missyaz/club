// 在最终 HTML 中注入测试出口，和实际单文件使用同一套闭包。
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const source = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(
    "function boot()",
    "globalThis.cases={spawnEvents,careerClick,developmentSource,forecastPrices,forecastGrowth,coachEvidence,App,GameStorage,archiveWorldFacts,CLUB_BY_ID,loadCareer,personKey,careerRound,readyThread,closeThread,dueStories,pushEventInstance,eligibleStory,storyPerson,remember,depart,bootStorage,readFolder,appendMessage,snapshot,decodeBundle,searchMessages,memoryBody,collectMemory,codePoints,subjects,fitMessages,seasonRandom,requestFast,skillPack,skillContext,invalidateAI,narrateRound,eventInput,evaluation,priceEvidence,validPrice,lockPrice,runSkill,develop,marketKey,validateEvent,attachEvent,importance,acceptDevelopment,flushJournal,journalState,parseTalk,confirmTalk,academyPanel,careerPanel,renderInboxTab,renderStaffTab,renderClubTab,renderFinanceTab,storyToken,recordParticipation,recruitBatch}; function boot()",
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
  let failure = "";
  // 按真实 OPFS 路径区分每份档案，其他生涯的异步保存不得覆盖当前测试目录。
  function directory() {
    const disk = new Map();
    const children = new Map();
    return {
      disk,
      getDirectoryHandle: async (name) => {
        if (!children.has(name)) children.set(name, directory());
        return children.get(name);
      },
      entries: async function* () {
        yield* children;
      },
      removeEntry: async (name) => {
        disk.delete(name);
        children.delete(name);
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
  }
  const root = directory();
  context.crypto = globalThis.crypto;
  context.navigator = { storage: { getDirectory: async () => root } };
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
  C.App.clubSub = "hr";
  const clubHrHtml = C.renderClubTab(loaded);
  assert(clubHrHtml.includes("承诺与谈判"));
  assert(clubHrHtml.includes("青训中心"));
  const id = loaded.world.id;
  const saves = await root.getDirectoryHandle("saves");
  const folder = await saves.getDirectoryHandle(id);
  const disk = folder.disk;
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
  // 长档不再触发模型压缩，越过旧版十万字符阈值后首尾记录都能从磁盘重载。
  const firstFact = C.remember(restored, "起始原文" + "事".repeat(100001), null, "阶段");
  const lastFact = C.remember(restored, "最后一笔");
  await C.flushJournal(restored);
  const fullJournal = await C.readFolder(folder, id);
  const memory = C.collectMemory(fullJournal).memory;
  assert.equal(memory.find(row => row.id === firstFact.id).text, firstFact.text);
  assert.equal(memory.at(-1).id, lastFact.id);
  assert(C.codePoints(C.memoryBody(fullJournal)) > 100000);
  assert.equal(restored.chatLog.length, 35);
  await C.bootStorage();
  assert.equal(C.GameStorage.load().chatLog.length, 35);
  await C.GameStorage.clear();
  await C.bootStorage();
  assert(!C.GameStorage.load());
  // 提交失败时旧事实仍属运行时；重试成功才能归档。
  const pending = fresh();
  const uncommitted = C.remember(pending, "待提交", pending.squad[0], "阶段");
  pending.season = 5;
  failure = "save.json";
  await assert.rejects(C.flushJournal(pending), /配额耗尽/);
  assert.equal(C.archiveWorldFacts(pending), 0);
  failure = "";
  await C.flushJournal(pending);
  const later = C.remember(pending, "稍后添加", pending.squad[0], "阶段");
  pending.season = 9;
  C.archiveWorldFacts(pending);
  assert(!pending.world.facts.includes(uncommitted));
  assert(pending.world.facts.includes(later));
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
      const cashBeforeDrop = s.cash;
      assert(E.sellProspect(s).ok);
      assert.equal(
        s.cash,
        cashBeforeDrop,
        "drop wrapper does not book a sale fee",
      );
      assert(s.world.former.some((t) => C.personKey(t) === id));
      // 旧将回归需要真实离队/转会标记；薄封装 drop 不再伪造出售收入。
      p.departureDeal = true;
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

// 覆盖会跨回合互锁或因归档丢失的业务事实。
function reviewBoundaries() {
  const club = fresh();
  club.round = 3;
  const player = club.squad.find((p) => p.age <= 25);
  const story = {
    pid: C.personKey(player),
    source: C.remember(club, "留队面谈", player, "表现").id,
    title: "职业选择",
    text: "去留",
    options: [
      { label: "鼓励", actions: [{ type: "create_relationship" }] },
      { label: "公开", actions: [{ type: "publish_news" }] },
    ],
  };
  assert(C.attachEvent(club, story));
  const card = club.inboxEvents.at(-1);
  assert(!E.loanOutPlayer(club, player.player_id).ok);
  assert(!E.startListing(club, player.player_id).ok);
  // 模拟旧档已在待办期间外租，或因其他事件被出售。
  for (const loan of [true, false]) {
    const state = structuredClone(club);
    state.inboxEvents = [];
    if (loan) assert(E.loanOutPlayer(state, player.player_id).ok);
    else {
      assert(E.startListing(state, player.player_id).ok);
      assert(E.acceptListing(state, "cash").ok);
    }
    state.inboxEvents.push(card);
    const copy = C.decodeBundle(C.snapshot(state));
    const trust = copy.trust;
    assert(E.resolveEvent(copy, card.uid, 1).ok);
    assert.equal(copy.trust, trust);
    assert(!E.resolveEvent(copy, card.uid, 1).ok);
    if (copy.round === 2 && !copy.director.tour) {
      E.selectTour(copy, 0);
      E.settleTour(copy, false);
    }
    assert(E.advanceRound(copy).ok);
  }

  // 同一张原创卡应只禁用已失效的选项，全部失效时仍能关闭。
  const choices = structuredClone(club);
  const event = choices.inboxEvents.at(-1);
  event.options[0].types = ["trigger_development"];
  event.options[1].types = ["create_conflict"];
  choices.cash = 0;
  const html = C.renderInboxTab(choices);
  const button = (i) =>
    html
      .split("<button")
      .find((b) =>
        b.includes('data-uid="' + event.uid + '" data-idx="' + i + '"'),
      );
  assert(button(0).includes("disabled"));
  assert(!button(1).includes("disabled"));
  assert(!E.resolveEvent(choices, event.uid, 0).ok);
  choices.coach.power = 90;
  choices.lockerRoom = 3;
  assert(E.resolveEvent(choices, event.uid, 1).ok);
  assert.equal(choices.lockerRoom, 0);
  assert(choices.domino.active);
  const failed = structuredClone(club);
  failed.trust = 0;
  assert(E.resolveEvent(failed, card.uid, 0).ok);
  assert.equal(failed.gameOver.type, "fired");

  // 待办暂时占用球员时，外租后续保留到下一轮并且只投递一次。
  const waiting = structuredClone(club);
  waiting.world.followups = [
    { key: "loan", type: "create_loan_offer", pid: story.pid, due: 3 },
  ];
  C.careerRound(waiting);
  assert.equal(waiting.world.followups[0].due, 4);
  assert(E.resolveEvent(waiting, card.uid, 0).ok);
  waiting.round = 4;
  C.careerRound(waiting);
  assert.equal(waiting.world.followups.length, 0);
  assert.equal(
    waiting.inboxEvents.filter((e) => e.args.type === "create_loan_offer")
      .length,
    1,
  );
  const crisis = fresh();
  for (const season of [1, 2]) {
    crisis.season = season;
    crisis.round = 8;
    crisis.ffpMargin = 0;
    crisis.sponsor = {
      collapseAt: 8,
      tailAmount: 25,
      collapsed: false,
      tailPaid: false,
    };
    crisis.inboxEvents = [];
    if (season === 2) crisis.coach.power = 82;
    C.spawnEvents(crisis);
    if (season === 2) assert(crisis.domino.active);
    const cards = crisis.inboxEvents.filter((e) => [13, 14].includes(e.no));
    assert.equal(cards.length, season === 1 ? 2 : 0);
    for (const e of cards) assert(E.resolveEvent(crisis, e.uid, 2).ok);
    assert(crisis.sponsor.collapsed);
    assert.equal(crisis.ffpMargin, 19.5);
  }
  assert.equal(
    crisis.world.facts.filter(
      (f) => f.kind === "财政" && f.text.includes("剧情冷却"),
    ).length,
    2,
  );
  crisis.round = 9;
  crisis.inboxEvents = [];
  crisis.ffpMargin = -1;
  E.beginRound(crisis);
  assert(!crisis.ledger.some((l) => l.label === "胸前赞助尾款到账"));
  assert.equal(
    crisis.world.facts.filter(
      (f) => f.kind === "财政" && f.text.includes("剧情冷却"),
    ).length,
    2,
  );

  const academy = fresh();
  academy.season = 2;
  academy.round = 11;
  academy.history.push({ season: 1, finalRank: 3 });
  const id = academy.coach.coach_id;
  const q = {
    id: "coach:" + id,
    coach_id: id,
    condition: "培养",
    season: 1,
    due: 23,
    spent: 30,
    amount: 30,
    youth: 1,
    status: "进行中",
  };
  academy.world.promises.push(q);
  const promotion = C.remember(
    academy,
    "提拔",
    academy.squad[0],
    "俱乐部",
    "academy-promotion",
  );
  const choice = C.remember(academy, "决定", null, "决策");
  choice.choice = "可见选项";
  for (const [key, value] of [
    ["academy-promotion", "promise-broken"],
    ["可见选项", "替换选项"],
  ]) {
    const bundle = C.snapshot(academy);
    bundle.files["memory.md"] = bundle.files["memory.md"].replace(key, value);
    assert.throws(() => C.decodeBundle(bundle), /记忆来源缺失/);
  }
  for (let i = 0; i < 610; i++) C.remember(academy, "阶段" + i);
  C.archiveWorldFacts(academy);
  assert(academy.world.facts.includes(promotion));
  E.settlePromises(academy);
  assert.equal(q.status, "兑现");
  const migration = fresh();
  delete migration.world.semanticVersion;
  const before = C.remember(migration, "青训提拔", migration.squad[0]);
  const upgraded = C.decodeBundle(
    C.snapshot(C.decodeBundle(C.snapshot(migration))),
  );
  assert.equal(
    upgraded.world.facts.find((f) => f.id === before.id).event,
    "academy-promotion",
  );
  const legacy = fresh();
  delete legacy.coach.coach_id;
  legacy.world.promises.push({
    id: "coach",
    name: legacy.coach.name,
    status: "进行中",
  });
  assert.equal(C.loadCareer(legacy).world.promises[0].status, "客观失效");
  console.log("事件互锁、危机结算及协议证据回归通过");
}

async function main() {
  legacyCoverage();
  pathways();
  accountingAndSafety();
  wageAndDeadClauses();
  leagueAndXI();
  legacyAndCooldown();
  directorCareer();
  ownerArchetypesAndScenarios();
  competitionsAndWindowSlice2();
  espionageSlice3();
  atmosphereV21();
  v22Features();
  archiveWithOpfs();
  reviewBoundaries();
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
      const content = await make(req);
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
  // 真实流解码覆盖空 data、分块结束标记和没有尾换行的情况。
  context.TextDecoderStream = TextDecoderStream;
  const stream = (chunks) => {
    context.fetch = async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const chunk of chunks)
              controller.enqueue(new TextEncoder().encode(chunk));
            controller.close();
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      );
    return C.requestFast(cfg, [], 0.5, false, () => {});
  };
  await assert.rejects(stream(["data: [DONE]\n"]), /流式回复为空/);
  assert.equal(
    await stream([
      'data:   \ndata: {"choices":[{"delta":{"content":"收到"}}]}\n',
      "data: [DO",
      "NE]",
    ]),
    "收到",
  );
  await assert.rejects(stream(["data:   \n"]), /流式回复中断/);
  assert.equal(Object.keys(C.skillPack.skills).length, 14);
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
  // 模型成功时，否定和隐含支持都应按照语义执行，不再依赖同一组关键词。
  mock((req) => {
    const task = JSON.parse(req.messages[1].content.split("\n")[0]).task;
    if (task.phase === "route")
      return {
        intent: task.question.includes("董事会") ? "support" : "chat",
        ids: [],
        keywords: [],
      };
    return task.question.includes("董事会")
      ? { text: "谢谢", delta: -1, source }
      : "明白了";
  });
  const old = s.coach.relation;
  const ap = s.ap;
  await AI.chatWithPersona(s, "coach", "别以为我会支持你", cfg);
  assert.equal(s.coach.relation, old);
  assert.equal(s.ap, ap);
  await AI.chatWithPersona(s, "coach", "董事会那边我帮你顶着", cfg);
  await AI.chatWithPersona(s, "coach", "我支持你", {});
  // 球员事实不能为主帅的负调整背书，沿用本地 +3。
  assert.equal(s.coach.relation, old + 3);
  const mixed = { ...cfg, mode: "mixed" };
  const other = fresh();
  const otherId = C.personKey(other.squad[6]);
  const dialogue = C.appendMessage(
    other,
    { side: "user", text: "去年租借期间的经历" },
    "coach",
    [otherId],
  );
  const privateFact = C.remember(
    other,
    "内部资料不公开",
    other.squad[6],
    "财政",
  );
  privateFact.hiddenValue = "绝不能上传";
  // 新旧决策都不能将结算中的隐藏数值送给模型。
  const decision = C.remember(
    other,
    "租借 · 真实潜力99",
    other.squad[6],
    "决策",
  );
  decision.choice = "租借 · 接受邀请";
  C.remember(other, "租借 · 真实潜力98", other.squad[6], "决策");
  const externalChat = C.skillContext(
    other,
    C.skillPack.skills["office-chat"],
    { role: "agent", ids: [otherId] },
  );
  assert(!JSON.stringify(externalChat).includes(privateFact.text));
  assert.equal(externalChat.query("search_memory", "内部资料").length, 0);
  let prompt = "";
  mock((req) => {
    const task = JSON.parse(req.messages[1].content.split("\n")[0]).task;
    if (task.phase === "route")
      return { intent: "advice", ids: [otherId], keywords: ["租借"] };
    prompt = req.messages[1].content;
    return "可以先续租。";
  });
  const advice = await AI.chatWithPersona(
    other,
    "coach",
    "那个小伙子下一步怎么安排",
    mixed,
  );
  assert.equal(advice.ids[0], otherId);
  assert(prompt.includes(dialogue.text) && prompt.includes("get_finance"));
  assert(!prompt.includes(privateFact.hiddenValue));
  assert(prompt.includes(decision.choice) && !prompt.includes("真实潜力"));
  const before = other.coach.relation;
  mock(() => ({ intent: "clarify", clarification: "你指的是哪一位？" }));
  const clarify = await AI.chatWithPersona(other, "coach", "我支持你", mixed);
  assert.equal(clarify.text, "你指的是哪一位？");
  assert.equal(other.coach.relation, before);
  // 同一轮的原话已在 task 中，不能重复送进历史，也不能引用别档的回复。
  const text = "本次唯一提问";
  const current = C.appendMessage(other, { side: "user", text }, "coach");
  const seen = [];
  mock((req) => {
    const prompt = req.messages[1].content;
    seen.push(prompt.split(text).length - 1);
    return JSON.parse(prompt.split("\n")[0]).task.phase === "route"
      ? { intent: "chat", ids: [], keywords: [] }
      : "明白";
  });
  await AI.chatWithPersona(other, "coach", text, mixed, current.id);
  assert.deepEqual(seen, [1, 1]);
  const foreign = C.appendMessage(
    other,
    { side: "ai", text: "异档原话" },
    "coach",
    [otherId],
  );
  foreign.save = "foreign";
  const local = await AI.chatWithPersona(
    other,
    "coach",
    otherId + "以前答应了什么",
    {},
  );
  assert(!local.text.includes(foreign.text));
  mock(() => ({ terms: ["出场"], unsupported: "", topFour: "x" }));
  assert.equal(
    (await C.parseTalk(other, other.squad[0], "承诺出场", mixed)).term,
    "出场",
  );
  mock(() => ({ unsupported: "无法完整表达", terms: [] }));
  assert.equal(
    await C.parseTalk(other, other.squad[0], "承诺出场", mixed),
    null,
  );
  mock(() => ({ unsupported: "", terms: ["出场"], amount: 30 }));
  assert.equal(
    await C.parseTalk(other, other.squad[0], "完整方案", mixed),
    null,
  );
  mock(() => {
    throw Error("超时");
  });
  const offlineReply = await AI.chatWithPersona(
    other,
    "coach",
    "我支持你",
    mixed,
  );
  assert(!offlineReply.viaLLM);
  assert.equal(other.coach.relation, before + 3);
  assert.equal(
    (await C.parseTalk(other, other.squad[0], "承诺出场", mixed)).term,
    "出场",
  );
  // 请求未完成时切换球员并选择预设，旧回复不得替换新草案。
  const talk = fresh();
  const selector = { value: "0" };
  const preview = { isConnected: true, innerHTML: "" };
  const elements = {
    "promise-player": selector,
    "promise-preview": preview,
    "promise-text": { value: "承诺出场" },
  };
  const previous = {
    state: C.App.state,
    screen: C.App.screen,
    aiConfig: C.App.aiConfig,
  };
  Object.assign(C.App, { state: talk, screen: "game", aiConfig: mixed });
  context.document = { getElementById: (id) => elements[id] };
  try {
    const emptyCalls = mock(() => ({}));
    elements["promise-text"].value = "   ";
    const messagesBefore = talk.chatLog.length;
    await C.careerClick(talk, "parse", 0);
    assert.equal(talk.chatLog.length, messagesBefore);
    assert.equal(emptyCalls(), 0);
    elements["promise-text"].value = "承诺出场";
    let finish;
    mock(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ terms: ["出场"], unsupported: "" });
        }),
    );
    const delayed = C.careerClick(talk, "parse", 0);
    selector.value = "1";
    await C.careerClick(talk, "term", 2);
    finish();
    await delayed;
    assert.equal(talk.world.draft.pid, talk.squad[1].player_id);
    const restoredDraft = C.decodeBundle(C.snapshot(talk));
    assert(C.careerPanel(restoredDraft).includes("career-confirm"));
    restoredDraft.round++;
    const panel = C.careerPanel(restoredDraft);
    assert(
      panel.includes("career-cancel") && !panel.includes("career-confirm"),
    );
    // 主帅协议的双方原话和草案必须使用同一签约人，重读后仍能查询。
    elements["promise-text"].value = "前四后投入三千万，培养一人";
    mock(() => ({
      terms: [],
      unsupported: "",
      topFour: true,
      amount: 30,
      youth: 1,
      coachSelect: false,
    }));
    await C.careerClick(talk, "parse", 0);
    const coachId = "coach:" + talk.coach.coach_id;
    for (const state of [talk, C.decodeBundle(C.snapshot(talk))]) {
      const draft = state.world.draft;
      assert.equal(draft.people[0], coachId);
      assert.equal(draft.session, "谈判-" + coachId);
      assert.equal(C.searchMessages(state, "", coachId).length, 2);
      assert.equal(C.searchMessages(state, "", "coach").length, 2);
      assert.equal(
        C.searchMessages(state, "三千万", C.personKey(state.squad[1])).length,
        0,
      );
    }
  } finally {
    delete context.document;
    Object.assign(C.App, previous);
  }
  const stale = fresh();
  const initial = stale.coach.relation;
  mock(() => {
    C.invalidateAI();
    return { intent: "support", ids: [], keywords: [] };
  });
  await AI.chatWithPersona(stale, "coach", "我支持你", mixed);
  assert.equal(stale.coach.relation, initial);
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
    "如果这个赛季拿到欧冠资格，明年我会拿出三千万欧元，同时希望你重用两个青训小将。",
    cfg,
  );
  assert(contract.details.includes("主帅"));
  assert.equal(s.world.promises.length, 0);
  assert(C.confirmTalk(s, contract).ok);
  assert(!C.confirmTalk(s, contract).ok);
  const fired = C.decodeBundle(C.snapshot(s));
  assert.equal(fired.world.promises[0].coach_id, fired.coach.coach_id);
  assert(E.fireCoachToInterim(fired).ok);
  const interim = fired.coach.relation;
  fired.history.push({ season: 1, finalRank: 3 });
  fired.season = 2;
  fired.round = 11;
  E.settlePromises(fired);
  assert.equal(fired.world.promises[0].status, "客观失效");
  assert.equal(fired.coach.relation, interim);
  s.round = 4;
  const proposal = {
    pid: id,
    // 故意不传固定事件编号。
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
  // 独立原创动作生成待办，读档后通过原有业务接口签约。
  for (const type of [
    "create_loan_offer",
    "sponsor",
    "create_transfer_offer",
  ]) {
    const club = fresh();
    club.round = 2;
    const player = club.squad.find((x) => x.age <= 25);
    const actor = C.personKey(player);
    const story = {
      ...proposal,
      pid: actor,
      source: C.remember(club, "请求", player, "表现").id,
      options: [{ label: "推进", actions: [{ type }] }, proposal.options[1]],
    };
    if (type === "sponsor") {
      const closed = structuredClone(club);
      closed.round = 9;
      assert(!C.attachEvent(closed, story));
      closed.round = 3;
      closed.sponsor = { isExisting: false };
      assert(!C.attachEvent(closed, story));
    }
    assert(C.attachEvent(club, story));
    assert(E.resolveEvent(club, club.inboxEvents.at(-1).uid, 0).ok);
    club.round = 3;
    if (type === "sponsor") {
      const locked = structuredClone(club);
      locked.sponsor = { isExisting: false };
      C.careerRound(locked);
      assert.equal(locked.world.followups.length, 0);
      club.squad.splice(club.squad.indexOf(player), 1);
    }
    C.careerRound(club);
    const state = C.decodeBundle(C.snapshot(club));
    if (type === "create_transfer_offer") {
      assert(state.listing.offers.length);
      assert(E.acceptListing(state, "cash").ok);
      assert(!state.squad.some((x) => C.personKey(x) === actor));
    } else {
      const card = state.inboxEvents.find((x) => x.eventId === "__business__");
      if (type === "create_loan_offer") {
        const rejected = C.decodeBundle(C.snapshot(state));
        assert(E.resolveEvent(rejected, card.uid, 1).ok);
        assert.equal(rejected.loanedPlayers.length, 0);
      }
      assert(E.resolveEvent(state, card.uid, 0).ok);
      if (type === "create_loan_offer") {
        const loan = state.loanedPlayers.find(
          (x) => C.personKey(x) === actor,
        ).loan;
        assert(loan.club && card.options[0].hint.startsWith(loan.club));
        assert.equal(state.world.facts.at(-1).person, actor);
      }
      assert(!E.resolveEvent(state, card.uid, 0).ok);
      if (type === "sponsor")
        assert.equal(state.sponsor.id, card.options[0].tier);
      else
        assert(
          state.loanedPlayers.some(
            (x) => C.personKey(x) === actor && x.loan.share === 0.5,
          ),
        );
    }
  }
  const blank = fresh();
  const target = blank.squad[0];
  C.acceptDevelopment(
    blank,
    [
      {
        id: C.personKey(target),
        source: C.developmentSource(blank, target),
        key: "pro",
        delta: 1,
        position: "",
        reason: "培养",
      },
    ],
    true,
  );
  assert.equal(C.evaluation(blank).players.size, 1);
  p.position = "中场";
  const change = {
    id,
    source: C.developmentSource(s, p),
    key: "pro",
    delta: 1,
    position: "后腰",
    reason: "参与训练",
  };
  C.acceptDevelopment(s, [change], true);
  assert.equal(C.evaluation(s).players.size, 0);
  p.profile.units = 2;
  const item = {
    id,
    source: C.developmentSource(s, p),
    reason: "成长",
    multiplier: 1.51,
    pa: 3,
  };
  C.acceptDevelopment(
    s,
    [{ ...change, source: item.source, position: "门将" }],
    true,
  );
  C.acceptDevelopment(s, [item]);
  assert.equal(C.evaluation(s).players.size, 0);
  C.acceptDevelopment(s, [{ ...item, multiplier: 1.5 }]);
  C.acceptDevelopment(
    s,
    [{ ...item, key: "pro", delta: 2, trait: "自律", position: "后腰" }],
    true,
  );
  p.profile.pro = 19;
  const potential = p.potential;
  s.world.growthPlan = Object.fromEntries(C.evaluation(s).players);
  C.develop(s, p, false);
  assert.equal(p.profile.pro, 20);
  assert.equal(p.position, "后腰");
  assert(p.potential <= p.profile.limit);
  if (!p.profile.breakthrough) assert.equal(p.potential, potential);
  const after = JSON.stringify(p);
  C.develop(s, p, false);
  assert.equal(JSON.stringify(p), after);
  const evidence = C.priceEvidence(s, p, "sell");
  const price = {
    factor: 1.5,
    source: evidence,
    reason: "同位置供应",
    wage: "提高",
    will: "愿意",
  };
  assert(
    !C.validPrice(
      { ...price, reason: "球员年龄、现有能力已经计入参考价，再加价一次" },
      evidence,
    ),
  );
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
  // 按相反顺序返回两个窗口请求，验证旧批次和已展示报价均不可被覆盖。
  const market = fresh();
  market.round = 3;
  const respond = (req, factor) => ({
    items: JSON.parse(req.messages[1].content.split("\n")[0]).task.market.map(
      ({ id, source }) => ({
        ...price,
        id,
        source,
        factor,
      }),
    ),
  });
  let release;
  mock(
    (req) =>
      new Promise((resolve) => {
        release = () => resolve(respond(req, 1.5));
      }),
  );
  const first = C.forecastPrices(market, cfg);
  const shown = market.squad[0];
  assert.equal(C.lockPrice(market, shown, "sell").factor, 1);
  mock((req) => respond(req, 1.2));
  await C.forecastPrices(market, cfg);
  release();
  await first;
  assert.equal(C.lockPrice(market, shown, "sell").factor, 1);
  assert.equal(C.lockPrice(market, market.squad[1], "sell").factor, 1.2);
  // 模拟切档和切模式同时发生，迟到的市场、成长响应必须全部丢弃。
  const pending = [];
  mock(
    (req) =>
      new Promise((resolve) => {
        const task = JSON.parse(req.messages[1].content.split("\n")[0]).task;
        pending.push(() =>
          resolve(
            task.market
              ? respond(req, 1.4)
              : {
                  items: task.players.map(({ id, source }) => ({
                    id,
                    source,
                    multiplier: 1.4,
                    pa: 0,
                    key: "pro",
                    delta: 1,
                    reason: "本季参赛",
                  })),
                },
          ),
        );
      }),
  );
  const windowState = fresh();
  windowState.round = 3;
  const auditState = fresh();
  auditState.round = 12;
  auditState.audit = {};
  const requests = [
    C.forecastPrices(windowState, cfg),
    C.forecastGrowth(auditState, cfg),
  ];
  const loadedAgain = C.decodeBundle(C.snapshot(windowState), true);
  C.invalidateAI();
  assert.equal(pending.length, 3);
  for (const done of pending.reverse()) done();
  await Promise.all(requests);
  assert.equal(C.evaluation(auditState).players.size, 0);
  assert.equal(C.evaluation(windowState).prices.size, 0);
  assert.equal(
    C.lockPrice(loadedAgain, loadedAgain.squad[0], "sell").factor,
    1,
  );
  // 大条目不得挤掉之后追加的事实。
  C.remember(s, "记录".repeat(52000));
  C.collectMemory(s);
  C.remember(s, "归档后追加");
  assert(C.memoryBody(s).includes("归档后追加"));
  assert(C.memoryBody(s).includes("主帅还价"));
  const transfer = C.decodeBundle(C.snapshot(s));
  await C.flushJournal(transfer);
  const root = await context.navigator.storage.getDirectory();
  const saves = await root.getDirectoryHandle("saves");
  const folder = await saves.getDirectoryHandle(s.world.id);
  assert((await C.readFolder(folder, s.world.id)).world.promises.length);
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
    id: "coach:" + s.coach.coach_id,
    coach_id: s.coach.coach_id,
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
  // 只有真实晋升和实际违约可以驱动协议与导演，复盘叙述没有结算权。
  const evidence = fresh();
  evidence.round = 5;
  evidence.coach.relation = 70;
  C.remember(evidence, "曾经提拔新人并违约", evidence.squad[0], "复盘");
  await C.narrateRound(evidence, {});
  assert(evidence.world.lastObservation.score < 70);
  const relation = s.coach.relation;
  E.settlePromises(s);
  E.settlePromises(s);
  assert.equal(q.status, "违约");
  assert.equal(s.coach.relation, relation - 12);
  const broken = s.world.facts.findLast((f) => f.event === "promise-broken");
  assert(C.coachEvidence(s, broken.id));
  broken.text = "已经处理";
  await C.narrateRound(s, {});
  assert(s.world.lastObservation.score >= 70);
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
  // 名称不是能力证明。接口按请求关闭思考并返回纯正文时允许继续。
  await C.requestFast({ ...cfg, model: "deepseek-reasoner" }, [], 0.5, false);
  assert.equal(messages.at(-1).thinking.type, "disabled");
  // 用与测试连接相同的参数检查新旧模型的请求差异。
  for (const model of ["gpt-4o-mini", "gpt-6-luna"]) {
    await C.requestFast({ ...cfg, model }, [], 0.1, false);
    const body = messages.at(-1);
    assert.equal("max_tokens" in body, false);
    assert.equal("max_completion_tokens" in body, false);
    assert.equal(body.temperature, 0.1);
    assert.equal(
      body.reasoning_effort,
      model === "gpt-6-luna" ? "none" : undefined,
    );
  }
  const times = messages.length;
  for (let i = 0; i < 20; i++)
    await C.runSkill(x, cfg, "negotiation", { question: "条件" + i });
  assert.equal(messages.length, times + 20);
  // 连接失败时保留服务端错误原因，隐藏服务端回显的密钥。
  context.fetch = async () =>
    Response.json({ error: { message: "Invalid credential: key" } }, { status: 401 });
  await assert.rejects(
    C.requestFast(cfg, [], 0.1, false),
    /HTTP 401 · Invalid credential: \*\*\*/,
  );
  context.fetch = async (_, opts) =>
    new Promise((resolve, reject) => {
      opts.signal.addEventListener("abort", () => reject(Error("取消")));
    });
  const pending = C.runSkill(x, cfg, "game-director", {});
  C.invalidateAI();
  assert.equal(await pending, null);
  console.log("导演评分、同名追问、跨季协议、复盘与取消通过");
}

function accountingAndSafety() {
  // E-02: 分期尾款不得双计 FFP，二转分成仅在入账/折现时计入一次。
  const s = fresh();
  s.round = 3;
  const seller = s.squad[0];
  assert(E.startListing(s, seller.player_id).ok);
  const inst = s.listing.offers.find((o) => o.kind === "structured");
  assert(inst);
  const rest = Math.round((inst.total - inst.immediate) * 10) / 10;
  let sold = false;
  for (let k = 0; k < 20 && !sold; k++) {
    const attempt = structuredClone(s);
    E.setRng(E.NEWGEN.stream("inst_" + k));
    if (E.acceptListing(attempt, inst.id).ok) {
      sold = true;
      const rec = attempt.receivables.find((r) => r.buyer === inst.buyer);
      assert(rec && rec.ffpCounted === true);
      // 提前折现分期尾款：应扣除 10% 折损，而不是再次加回 FFP。
      const disc = structuredClone(attempt);
      const ffpBefore = disc.ffpMargin;
      const cashBefore = disc.cash;
      const ev34 = E.EVENTS_DATA[33];
      const out34 = ev34.build(disc);
      C.pushEventInstance(disc, ev34, out34, false);
      assert(E.resolveEvent(disc, disc.inboxEvents[0].uid, 0).ok);
      const payout = Math.round(rest * 0.9 * 10) / 10;
      assert.equal(disc.cash, Math.round((cashBefore + payout) * 10) / 10);
      assert.equal(
        disc.ffpMargin,
        Math.round((ffpBefore - (rest - payout)) * 10) / 10,
      );
      // 下季正常到账：分期尾款加现金，但不再重复加 FFP。
      attempt.trust = 80;
      attempt.table.player.pts = 200;
      attempt.round = 12;
      E.runAudit(attempt);
      const ffpAudit = attempt.ffpMargin;
      const c = C.CLUB_BY_ID[attempt.clubId];
      const expectedBase =
        Math.round(
          (c.finance.ffp_margin_m * 0.85 + Math.max(0, ffpAudit) * 0.3) * 10,
        ) / 10;
      // E-01：新赛季预算经年度工资结算入账（净拨款 / 回流 / 缺口），不再只加预算。
      const settlement = E.annualWageSettlement(attempt, attempt.audit);
      assert(E.nextSeason(attempt).ok);
      const themeBonus =
        attempt.world.theme === "豪门复兴"
          ? 8
          : attempt.world.theme === "欧战奇迹"
            ? 6
            : 0;
      assert.equal(
        attempt.cash,
        Math.round((settlement.cashAfter + rest + themeBonus) * 10) / 10,
      );
      assert.equal(
        attempt.ffpMargin,
        Math.round((expectedBase - settlement.shortfall) * 10) / 10,
      );
    }
  }
  assert(sold);

  // E-03: story_33 按实际二转应收总额 75% 结算，不影响分期应收。
  const s33 = fresh();
  s33.receivables = [
    { dueSeason: 2, amount: 20, buyer: "某队（30%二转）", ffpCounted: false },
    { dueSeason: 2, amount: 12, buyer: "分期买家", ffpCounted: true },
  ];
  const cash33 = s33.cash,
    ffp33 = s33.ffpMargin;
  const ev33 = E.EVENTS_DATA[32];
  C.pushEventInstance(s33, ev33, ev33.build(s33), false);
  assert(E.resolveEvent(s33, s33.inboxEvents[0].uid, 1).ok);
  assert.equal(s33.cash, Math.round((cash33 + 15) * 10) / 10);
  assert.equal(s33.ffpMargin, Math.round((ffp33 + 15) * 10) / 10);
  assert.equal(s33.receivables.length, 1);
  assert.equal(s33.receivables[0].buyer, "分期买家");

  // E-03 & S-04: story_77 买断同步 FFP/sold 且清除 p.loan；story_81 回购同步 FFP/bought 且清除 departed。
  const s77 = fresh();
  s77.wageCap = 200000;
  s77.round = 2;
  assert(E.academyAction(s77, "keep", 0).ok);
  assert(E.academyAction(s77, "loan", 0).ok);
  const kid = s77.world.youth[0];
  const ffp77 = s77.ffpMargin,
    sold77 = s77.seasonStats.sold;
  const ev77 = E.EVENTS_DATA[76];
  const out77 = ev77.build(s77, { pid: kid.player_id });
  C.pushEventInstance(s77, ev77, out77, false);
  assert(E.resolveEvent(s77, s77.inboxEvents[0].uid, 0).ok);
  assert.equal(kid.loan, undefined);
  assert.equal(s77.ffpMargin, Math.round((ffp77 + out77.args.cost) * 10) / 10);
  assert.equal(
    s77.seasonStats.sold,
    Math.round((sold77 + out77.args.cost) * 10) / 10,
  );
  // story_81 回购该旧将（同窗刚被买断的旧将禁止连线回购，进入下一转会窗后允许回购）
  s77.cash = 500;
  s77.round = 8;
  const ffp81 = s77.ffpMargin,
    bought81 = s77.seasonStats.bought;
  const ev81 = E.EVENTS_DATA[80];
  const out81 = ev81.build(s77, { pid: kid.player_id });
  C.pushEventInstance(s77, ev81, out81, false);
  assert(E.resolveEvent(s77, s77.inboxEvents[0].uid, 0).ok);
  assert.equal(kid.departed, undefined);
  assert.equal(s77.ffpMargin, Math.round((ffp81 - out81.args.cost) * 10) / 10);
  assert.equal(
    s77.seasonStats.bought,
    Math.round((bought81 + out81.args.cost) * 10) / 10,
  );

  // E-03: story_86 被原东家回购时同步 FFP/sold。
  const s86 = fresh();
  const target86 = s86.squad[0];
  target86.buyback = 18.5;
  const ffp86 = s86.ffpMargin,
    sold86 = s86.seasonStats.sold;
  const ev86 = E.EVENTS_DATA[85];
  const out86 = ev86.build(s86, { pid: target86.player_id });
  C.pushEventInstance(s86, ev86, out86, false);
  assert(E.resolveEvent(s86, s86.inboxEvents[0].uid, 0).ok);
  assert.equal(s86.ffpMargin, Math.round((ffp86 + 18.5) * 10) / 10);
  assert.equal(s86.seasonStats.sold, Math.round((sold86 + 18.5) * 10) / 10);

  // S-04: closeThread 遇到不在队列中的对象不会误删队尾。
  const sq = fresh();
  sq.world.queue.push({ target: 85, due: 9, until: 12 });
  C.closeThread(sq, { target: 86, due: 9, until: 12 }, "无效");
  assert.equal(sq.world.queue.length, 1);
  console.log("账务与边界防护回归通过");
}

function wageAndDeadClauses() {
  const r1 = (x) => Math.round(x * 10) / 10;
  const auditState = () => {
    const s = fresh();
    s.round = 12;
    s.trust = 55;
    s.table.player.pts = 200;
    return s;
  };

  // E-01：年度工资结算 = 下季预算 + 工资净额；超额现金回流，缺口转 FFP。
  const s = auditState();
  E.runAudit(s);
  const st = E.annualWageSettlement(s, s.audit);
  assert.equal(st.annualWageM, r1(E.totalWage(s) * 0.052));
  assert.equal(st.wageBudgetM, r1(s.wageCap * 0.052));
  assert.equal(st.wageNetDelta, r1(st.wageBudgetM - st.annualWageM));
  assert.equal(st.netInjection, r1(st.budgetNext + st.wageNetDelta));
  // 削减阵容到极低薪资时，节余返还封顶薪资预算的 15%，避免刷空壳奖金。
  const emptyClub = auditState();
  emptyClub.squad = emptyClub.squad.slice(0, 4);
  emptyClub.squad.forEach((p) => (p.wage_k = 5));
  emptyClub.wageBase = 0;
  E.runAudit(emptyClub);
  const stEmpty = E.annualWageSettlement(emptyClub, emptyClub.audit);
  assert.equal(stEmpty.wageNetDelta, r1(stEmpty.wageBudgetM * 0.15));
  s.cash = 1000;
  const stLevy = E.annualWageSettlement(s, s.audit);
  assert(stLevy.preLevy > stLevy.threshold);
  assert.equal(stLevy.levy, r1((stLevy.preLevy - stLevy.threshold) * 0.2));
  assert(stLevy.levy > 0);
  assert.equal(stLevy.cashAfter, r1(stLevy.preLevy - stLevy.levy));
  const capNext = s.audit.wageCapNext;
  assert(E.nextSeason(s).ok);
  const themeBonus =
    s.world.theme === "豪门复兴" ? 8 : s.world.theme === "欧战奇迹" ? 6 : 0;
  assert.equal(s.cash, r1(stLevy.cashAfter + themeBonus));
  assert.equal(s.wageCap, capNext);
  assert(s.ledger.some((e) => e.label.includes("年度工资净额结算")));

  const sf = auditState();
  E.runAudit(sf);
  const ffpBefore = sf.ffpMargin;
  sf.cash = -1000;
  const stShort = E.annualWageSettlement(sf, sf.audit);
  assert(stShort.shortfall > 0);
  assert.equal(stShort.cashAfter, 0);
  assert.equal(stShort.shortfall, r1(-stShort.preLevy));
  const c = C.CLUB_BY_ID[sf.clubId];
  assert(E.nextSeason(sf).ok);
  const shortThemeBonus =
    sf.world.theme === "豪门复兴" ? 8 : sf.world.theme === "欧战奇迹" ? 6 : 0;
  assert.equal(sf.cash, r1(stShort.cashAfter + shortThemeBonus));
  assert.equal(
    sf.ffpMargin,
    r1(
      c.finance.ffp_margin_m * 0.85 +
        Math.max(0, ffpBefore) * 0.3 -
        stShort.shortfall,
    ),
  );

  // E-04：超帽三档边界、信任/FFP/预算处罚与下季薪资帽区间。
  const tierS = fresh();
  tierS.wageCap = 100;
  assert.equal(E.wageOverInfo(tierS, 100).tier, 0);
  assert.equal(E.wageOverInfo(tierS, 105).tier, 1);
  assert.equal(E.wageOverInfo(tierS, 105).trustPenalty, 4);
  assert.equal(E.wageOverInfo(tierS, 105.1).tier, 2);
  assert.equal(E.wageOverInfo(tierS, 105.1).trustPenalty, 10);
  assert.equal(E.wageOverInfo(tierS, 105.1).ffpPenaltyM, r1(5.1 * 0.052));
  assert.equal(E.wageOverInfo(tierS, 115).tier, 2);
  assert.equal(E.wageOverInfo(tierS, 115.1).tier, 3);
  assert.equal(E.wageOverInfo(tierS, 115.1).trustPenalty, 16);
  assert.equal(E.wageOverInfo(tierS, 115.1).ffpPenaltyM, 0);

  const total0 = E.totalWage(fresh());
  const b0 = auditState();
  E.runAudit(b0);
  assert(b0.audit.met);
  const t1 = auditState();
  t1.wageCap = r1(total0 / 1.03);
  assert.equal(E.wageOverInfo(t1).tier, 1);
  E.runAudit(t1);
  assert.equal(t1.audit.wagePenaltyTier, 1);
  assert.equal(t1.audit.trustDelta, b0.audit.trustDelta - 4);

  const t2 = auditState();
  t2.wageCap = r1(total0 / 1.1);
  const info2 = E.wageOverInfo(t2);
  assert.equal(info2.tier, 2);
  const ffpT2 = t2.ffpMargin;
  E.runAudit(t2);
  assert.equal(t2.audit.wagePenaltyTier, 2);
  assert.equal(t2.ffpMargin, r1(ffpT2 - info2.ffpPenaltyM));
  assert(t2.audit.notes.some((n) => n.includes("周薪超出薪资帽")));

  const t3 = auditState();
  t3.wageCap = r1(total0 / 1.2);
  assert.equal(E.wageOverInfo(t3).tier, 3);
  E.runAudit(t3);
  assert.equal(t3.audit.wagePenaltyTier, 3);
  assert.equal(t3.audit.budgetNext, r1(b0.audit.budgetNext * 0.8));

  const capBase = fresh();
  const baseCap = capBase.wageCap;
  assert.equal(
    E.wageCapForNextSeason(capBase, { met: true, finalRank: 2, ffpPenalty: 0 }),
    r1(baseCap * 1.04),
  );
  assert.equal(
    E.wageCapForNextSeason(capBase, { met: true, finalRank: 1, ffpPenalty: 0 }),
    r1(baseCap * 1.08),
  );
  assert.equal(
    E.wageCapForNextSeason(capBase, {
      met: false,
      finalRank: 5,
      ffpPenalty: 0,
    }),
    r1(baseCap * 0.97),
  );
  const capNeg = fresh();
  capNeg.ffpMargin = -1;
  assert.equal(
    E.wageCapForNextSeason(capNeg, { met: false, finalRank: 5, ffpPenalty: 0 }),
    r1(baseCap * 0.97 * 0.96),
  );
  const capLow = fresh();
  capLow.wageCap = r1(baseCap * 0.85);
  assert.equal(
    E.wageCapForNextSeason(capLow, { met: false, finalRank: 5, ffpPenalty: 1 }),
    r1(baseCap * 0.85),
  );
  const capHigh = fresh();
  capHigh.wageCap = r1(baseCap * 1.6);
  assert.equal(
    E.wageCapForNextSeason(capHigh, { met: true, finalRank: 1, ffpPenalty: 0 }),
    r1(baseCap * 1.6),
  );

  // D-01：解约金自动定价、二转分成现金/FFP 同口径扣减。
  const rl = fresh();
  rl.round = 3;
  const rp = rl.squad[1];
  rp.releaseClause = true;
  delete rp.releasePrice;
  assert(E.startListing(rl, rp.player_id).ok);
  assert.equal(rp.releasePrice, r1(Math.max(E.calcMarketValue(rp) * 1.25, 10)));
  const rel = rl.listing.offers.find((o) => o.id === "release");
  assert(rel && rel.total === rp.releasePrice);

  const so = fresh();
  so.round = 3;
  const sp = so.squad[1];
  sp.sellOnPercent = 20;
  assert(E.startListing(so, sp.player_id).ok);
  const cashOffer = so.listing.offers.find((o) => o.id === "cash");
  assert(cashOffer);
  const soCash = so.cash;
  const soFfp = so.ffpMargin;
  const soSold = so.seasonStats.sold;
  const soCut = r1(cashOffer.total * 0.2);
  assert(E.acceptListing(so, "cash").ok);
  assert.equal(so.cash, r1(soCash + cashOffer.immediate - soCut));
  assert.equal(so.ffpMargin, r1(soFfp + cashOffer.total - soCut));
  assert.equal(so.seasonStats.sold, r1(soSold + cashOffer.total));

  // D-01：story_38 的匹配承诺在签下更高薪新援后真正触发 story_87。
  const mp = fresh();
  mp.round = 3;
  mp.cash = 1000;
  const old = [...mp.squad].sort((a, b) => a.wage_k - b.wage_k)[0];
  old.wage_k = 1;
  const ev38 = E.EVENTS_DATA[37];
  const out38 = ev38.build(mp, { pid: old.player_id });
  C.pushEventInstance(mp, ev38, out38, false);
  assert(E.resolveEvent(mp, mp.inboxEvents[0].uid, 0).ok);
  assert.equal(old.matchPay, true);
  const q87 = mp.world.queue.find(
    (q) => q.target === 87 && q.pid === old.player_id,
  );
  assert(q87);
  assert.equal(C.dueStories(mp), 0);
  q87.due = 0;
  const ev2 = E.EVENTS_DATA[1];
  const out2 = ev2.build(mp);
  C.pushEventInstance(mp, ev2, out2, false);
  const signRes = E.resolveEvent(mp, mp.inboxEvents[0].uid, 0);
  assert(signRes.ok);
  const recruit = mp.squad.find(
    (p) => p.origin === "transfer" && p.signedSeason === mp.season,
  );
  assert(recruit && recruit.wage_k > old.wage_k);
  assert.equal(C.dueStories(mp), 1);
  const due87 = mp.inboxEvents.find((e) => e.no === 87);
  assert(due87 && due87.args.pid === old.player_id);
  assert(E.resolveEvent(mp, due87.uid, 0).ok);
  assert.equal(old.wage_k, Math.max(...mp.squad.map((t) => t.wage_k)));
  assert.equal(old.matchPay, undefined);

  // D-01：品牌排他、分期扩建、卫星队合作三条后续条款均在下季落地并清除。
  const brand = fresh();
  const plain = fresh();
  brand.world.contracts.exclusiveBrand = brand.season - 1;
  assert(E.chooseSponsor(plain, "safe").ok);
  assert(E.chooseSponsor(brand, "safe").ok);
  assert(brand.sponsor.amount > plain.sponsor.amount);
  assert(
    Math.abs(brand.sponsor.amount - r1(plain.sponsor.amount * 1.05)) <= 0.11,
  );
  assert.equal(E.sponsorDealTotal(brand, { mult: 0.8 }), plain.sponsor.amount);
  assert.equal(brand.world.contracts.exclusiveBrand, undefined);

  const upPlain = fresh();
  upPlain.cash = 1000;
  const upDiscount = fresh();
  upDiscount.cash = 1000;
  upDiscount.world.contracts.building = true;
  const upLevel = upPlain.world.level;
  assert(E.academyAction(upPlain, "upgrade").ok);
  assert(E.academyAction(upDiscount, "upgrade").ok);
  assert.equal(upDiscount.cash - upPlain.cash, r1(upLevel * 5 * 0.2));
  assert.equal(upDiscount.world.contracts.building, undefined);

  const sp2 = fresh();
  sp2.cash = 200;
  sp2.ap = 2;
  sp2.apUsesThisRound = {};
  sp2.world.contracts.partner = true;
  const reg = E.SCOUT_REGIONS[0];
  const scoutCash = sp2.cash;
  const scoutCount = sp2.pendingScoutTrips.length;
  assert(E.apScoutRegion(sp2, reg.id).ok);
  assert.equal(sp2.cash, r1(scoutCash - Math.max(1, reg.cost - 1)));
  assert.equal(sp2.pendingScoutTrips.length, scoutCount + 1);

  console.log("工资帽与死条款修复回归通过");
}

function leagueAndXI() {
  const r1 = (x) => Math.round(x * 10) / 10;
  const s = fresh();
  const sel = E.selectBestXI(s);
  assert.equal(sel.xi.length, 11);
  const registered = E.currentRoster(s);
  assert.equal(sel.bench.length, registered.length - 11);
  assert([...sel.xi,...sel.bench].every(p=>registered.includes(p)));
  assert.equal(
    sel.slots.map((x) => x.key).join(","),
    "GK,CB,CB,FB,FB,CM,CM,CM,W,W,ST",
  );
  assert.equal(sel.formation.code, "4-2-3-1");
  // 不同主帅阵型真实改变选人坑位（3-5-2 需 3 中卫 + 2 前锋、3-4-3 需 3 中卫 + 2 边锋、4-4-2 需 2 前锋）
  const sel352 = E.selectBestXI(s, { tactic: "三中卫翼卫", formation: "3-5-2" });
  assert.equal(
    sel352.slots.map((x) => x.key).join(","),
    "GK,CB,CB,CB,FB,FB,CM,CM,CM,ST,ST",
  );
  assert.equal(sel352.formation.code, "3-5-2");
  const sel343 = E.selectBestXI(s, { tactic: "三中卫翼卫", formation: "3-4-3" });
  assert.equal(
    sel343.slots.map((x) => x.key).join(","),
    "GK,CB,CB,CB,FB,FB,CM,CM,W,W,ST",
  );
  const sel442 = E.selectBestXI(s, { tactic: "边路传中", formation: "4-4-2" });
  assert.equal(
    sel442.slots.map((x) => x.key).join(","),
    "GK,CB,CB,FB,FB,CM,CM,W,W,ST,ST",
  );
  // 兼容旧存档无 formation 字段时按 tactic 自动回退
  const legacy3cb = E.selectBestXI(s, { tactic: "三中卫翼卫" });
  assert.equal(legacy3cb.formation.code, "3-5-2");
  assert.equal(new Set(sel.xi.map((p) => p.player_id)).size, 11);
  assert.equal(
    sel.slots.every((x) => x.exact),
    true,
  );
  const pb = E.powerBreakdown(s);
  assert.equal(pb.power, E.teamPower(s));
  assert.equal(pb.outOfPositionCount, sel.outOfPositionCount);
  assert.equal(pb.gkMissing, sel.gkMissing);
  const rawXi = sel.xi.reduce((a, p) => a + p.ability, 0) / sel.xi.length;
  const top5 = sel.bench.slice(0, 5);
  const rawBench = top5.reduce((a, p) => a + p.ability, 0) / top5.length;
  assert.equal(pb.base, r1(rawXi));
  assert.equal(pb.benchAvg, r1(rawBench));
  assert.equal(
    pb.benchBonus,
    r1(Math.max(-3, Math.min(3, (rawBench - (rawXi - 12)) * 0.15))),
  );

  // 没有替补：深度加成为 0；把首发全部拿走之后不会重复选人。
  const bare = fresh();
  bare.squad = E.selectBestXI(bare).xi.slice();
  const barePb = E.powerBreakdown(bare);
  assert.equal(E.selectBestXI(bare).bench.length, 0);
  assert.equal(barePb.benchBonus, 0);
  assert.equal(barePb.benchAvg, barePb.base);

  // 缺席/客串：无门将时门将位必须空缺（不拉外场球员客串门将）并扣 6 分；只剩 3 人时位置分封顶 −10。
  const noGk = fresh();
  noGk.squad = noGk.squad.filter((p) => p.position !== "门将");
  const noGkSel = E.selectBestXI(noGk);
  assert.equal(noGkSel.gkMissing, true);
  assert.equal(noGkSel.slots[0].key, "GK");
  assert.equal(noGkSel.slots[0].playerId, null);
  assert.equal(noGkSel.slots[0].kind, "missing");
  assert.equal(noGkSel.xi.length, 10);
  const noGkPb = E.powerBreakdown(noGk);
  assert.equal(noGkPb.gkMissing, true);
  assert(noGkPb.posPenalty <= -6);
  assert.equal(
    noGkPb.posPenalty,
    r1(-Math.min(10, 6 + noGkSel.outOfPositionCount * 1.5)),
  );
  // 空缺门将位导致首发均值按 11 个阵型坑位计入 0 分，显著低于正常满员首发。
  assert(noGkPb.base < pb.base - 4);

  // 客串必须有该位置熟练度（>=10），且按熟练度折减有效能力值；熟练度越高折损越小。
  const profTest = fresh();
  profTest.coach = {
    ...profTest.coach,
    tactic: "三中卫翼卫",
    formation: "3-4-3",
  };
  const mkP = (id, pos, ab, pos_prof?) => ({
    player_id: id,
    source_uid: null,
    name: id,
    position: pos,
    pos_prof,
    age: 24,
    ability: ab,
    potential: ab,
    market_value_m: 20,
    wage_k: 50,
    contract_years: 3,
    role_promise: "常规主力",
    tactic_tags: ["三中卫翼卫"],
    traits: [],
    injuredRounds: 0,
  });
  assert.equal(E.effectiveAbilityAt(mkP("t0", "边后卫", 87, { 门将: 1 }), "门将"), 0);
  assert.equal(E.effectiveAbilityAt(mkP("t1", "边后卫", 87, { 中卫: 18 }), "中卫"), 87);
  const eff17 = E.effectiveAbilityAt(mkP("t2", "边后卫", 87, { 中卫: 17 }), "中卫");
  const eff15 = E.effectiveAbilityAt(mkP("t3", "边后卫", 87, { 中卫: 15 }), "中卫");
  const eff12 = E.effectiveAbilityAt(mkP("t4", "边后卫", 87, { 中卫: 12 }), "中卫");
  const eff10 = E.effectiveAbilityAt(mkP("t5", "边后卫", 87, { 中卫: 10 }), "中卫");
  assert(87 > eff17 && eff17 > eff15 && eff15 > eff12 && eff12 > eff10 && eff10 > 0);
  // 客串中卫（熟练度 16）有效能力被扣减；无门将且无人会前锋时门将与前锋均留空缺。
  profTest.squad = [
    mkP("cb1", "中卫", 82),
    mkP("cb2", "中卫", 80),
    mkP("fb1", "边后卫", 90),
    mkP("fb2", "边后卫", 88),
    mkP("fb3", "边后卫", 87, { 中卫: 16 }),
    mkP("cm1", "中场", 85),
    mkP("cm2", "中场", 84),
    mkP("w1", "边锋", 81),
    mkP("w2", "边锋", 78),
  ];
  const profSel = E.selectBestXI(profTest);
  const gkSlot = profSel.slots.find((sl) => sl.key === "GK");
  const stSlot = profSel.slots.find((sl) => sl.key === "ST");
  const guestCb = profSel.slots.find((sl) => sl.key === "CB" && !sl.exact);
  assert.equal(gkSlot.playerId, null);
  assert.equal(gkSlot.kind, "missing");
  assert.equal(stSlot.playerId, null);
  assert.equal(stSlot.kind, "missing");
  assert(guestCb && guestCb.playerId === "fb3" && guestCb.kind === "guest");
  assert.equal(guestCb.proficiency, 16);
  assert.equal(guestCb.rawAbility, 87);
  assert.equal(guestCb.effectiveAbility, 80);
  assert.equal(guestCb.abilityPenalty, 7);
  // 首发均值按有效能力计算（fb1 计入折减后能力，空缺坑位计 0）。
  const profPb = E.powerBreakdown(profTest);
  const expectedBase = r1(
    profSel.slots.reduce((a, sl) => a + sl.effectiveAbility, 0) / 11,
  );
  assert.equal(profPb.base, expectedBase);

  const tiny = fresh();
  const tinyGk = tiny.squad.find((p) => p.position === "门将");
  const tinyFw = tiny.squad.filter((p) => p.position === "前锋").slice(0, 2);
  tiny.squad = [tinyGk, ...tinyFw];
  tiny.coach.relation = 100;
  tiny.coach.tactic = tinyGk.tactic_tags[0] || "控球";
  for (const p of tiny.squad) p.injuredRounds = 0;
  const tinySel = E.selectBestXI(tiny);
  assert.equal(tinySel.xi.length, 3);
  assert.equal(E.powerBreakdown(tiny).posPenalty, -10);

  // 出场记录使用同一套首发：非首发（非外租）不会获得出场成长。
  const part = fresh();
  part.lastWindow = { pts: 6, results: [1, 1, 1, 1] };
  const active = E.selectBestXI(part).xi;
  const beforePlayed = new Map(
    part.squad.map((p) => [p.player_id, p.profile?.played || 0]),
  );
  C.recordParticipation(part);
  let activePlayed = 0;
  for (const p of part.squad) {
    const after = p.profile?.played || 0;
    const before = beforePlayed.get(p.player_id) || 0;
    if (!active.includes(p) && !p.loan) assert.equal(after, before);
    if (after > before) activePlayed++;
  }
  assert(activePlayed > 0);

  // 联赛战力随赛季演化；降级 3 队被真实升班马替换，下一季沿用演化后的表。
  const lg = fresh();
  const league = lg.league;
  const map = lg.world.leaguePowers[league];
  assert.equal(
    Object.keys(E.leaguePowerSeed("英超", "eng_man_red")).length,
    19,
  );
  assert.equal(Object.keys(map).length, 19);
  for (const t of lg.leagueTeams.filter((x) => !x.isPlayer))
    assert.equal(t.power, map[t.id]);
  const before = { ...map };
  lg.round = 12;
  lg.trust = 55;
  lg.table.player.pts = 200;
  E.runAudit(lg);
  assert(E.nextSeason(lg).ok);
  const after = lg.world.leaguePowers[league];
  assert(Object.keys(after).some((id) => after[id] !== before[id]));
  const promoted = lg.world.leaguePromoted[league];
  assert.equal(Object.keys(promoted).length, 3);
  for (const t of lg.leagueTeams.filter((x) => !x.isPlayer)) {
    assert.equal(t.power, after[t.id]);
    if (promoted[t.id]) {
      assert.equal(t.name, promoted[t.id].name);
      assert.equal(t.short, promoted[t.id].short);
    }
  }

  // 旧档惰性迁移：缺失世界联赛表时补齐，并用当前赛季榜单战力。
  const old = fresh();
  delete old.world.leaguePowers;
  delete old.world.leaguePromoted;
  E.ensureStateV11(old);
  assert.equal(Object.keys(old.world.leaguePowers[old.league]).length, 19);
  assert(
    old.world.leaguePromoted && typeof old.world.leaguePromoted === "object",
  );

  // 相同赛程比较健康阵容与低体能的单薄阵容，体能按实际出场结算。
  const full = fresh();
  full.round = 7;
  assert(full.squad.filter((p) => !E.isPlayerOut(full, p)).length >= 16);
  E.beginRound(full);
  assert(full.lastWindow.fatiguePenalty >= 0);

  const tired = fresh();
  tired.round = 7;
  const healthyBefore = tired.squad.filter((p) => !E.isPlayerOut(tired, p));
  for (const p of healthyBefore.slice(0, healthyBefore.length - 15))
    p.injuredRounds = 99;
  assert(tired.squad.filter((p) => !E.isPlayerOut(tired, p)).length < 16);
  for (const p of healthyBefore) p.fitness = 50;
  E.beginRound(tired);
  assert(tired.lastWindow.fatiguePenalty > full.lastWindow.fatiguePenalty);

  console.log("首发/位置/替补深度、联赛演化与疲劳回归通过");
}

function legacyAndCooldown() {
  // S-02：新档直接写 v6；旧档只保留兼容提示，青训按钮走统一的招新面板。
  const legacy = fresh();
  assert.equal(legacy.v, 6, "newGame writes save version 6 directly");
  legacy.world.legacy = true;
  const legacyPanel = C.academyPanel(legacy);
  assert(
    legacyPanel.includes("旧存档兼容"),
    "legacy prospect uses the unified panel",
  );
  const legacyStaff = C.renderStaffTab(legacy);
  assert(
    !legacyStaff.includes("promote-youth"),
    "old separate promote button is gone",
  );
  C.App.clubSub = "hr";
  const legacyClubHr = C.renderClubTab(legacy);
  assert(
    legacyClubHr.includes("旧存档兼容"),
    "legacy hint is rendered on the club hr tab",
  );
  const legacyProspect = legacy.youthProspect;
  const legacyMove = E.promoteProspect(legacy);
  assert(legacyMove.ok, legacyMove.message);
  assert(
    legacyMove.message.startsWith("旧存档兼容"),
    "wrapper notes the legacy path",
  );
  assert(
    legacy.squad.some((p) => p.player_id === legacyProspect.player_id),
    "promoteProspect delegates to academyAction(first)",
  );

  // 薄封装必须继承 academyAction 的周薪预算门禁，而不是自己另写一套。
  const blocked = fresh();
  blocked.wageCap = E.totalWage(blocked) + 0.01;
  const blockedMove = E.promoteProspect(blocked);
  assert(
    !blockedMove.ok && /周薪预算/.test(blockedMove.message),
    "wrapper inherits academyAction wage guard",
  );
  assert(
    blocked.youthProspect,
    "blocked promotion leaves the prospect untouched",
  );

  // sellProspect 现在等价于 academyAction(drop)：只离队，不发现金/FFP 收入。
  const dropped = fresh();
  const sp = dropped.youthProspect;
  const cashBefore = dropped.cash;
  const ffpBefore = dropped.ffpMargin;
  const dropResult = E.sellProspect(dropped);
  assert(dropResult.ok, dropResult.message);
  assert.equal(dropped.cash, cashBefore, "drop wrapper does not add cash");
  assert.equal(
    dropped.ffpMargin,
    ffpBefore,
    "drop wrapper does not add FFP room",
  );
  assert(
    dropped.world.former.includes(sp),
    "drop wrapper files the prospect in former",
  );
  assert.notStrictEqual(
    dropped.youthProspect,
    sp,
    "dropped prospect leaves the academy list",
  );

  // 旧档 eventCooldowns 一次性合并进 world.history，之后不再双写。
  const cd = fresh();
  const kickback = E.EVENTS_DATA.find((e) => e.id === "kickback");
  assert(kickback, "kickback event exists");
  cd.round = 2;
  cd.world.history = {};
  const until = E.absTurn(cd) + 10;
  cd.eventCooldowns = { kickback: until };
  E.advanceRound(cd);
  assert.equal(
    Object.keys(cd.eventCooldowns).length,
    0,
    "legacy eventCooldowns is cleared after migration",
  );
  const expectedLast =
    until - Math.max(6, Math.min(12, kickback.cooldown || 9));
  assert.equal(
    cd.world.history.kickback,
    expectedLast,
    "legacy cooldown is merged into history",
  );
  assert.equal(
    C.eligibleStory(cd, kickback),
    false,
    "migrated cooldown is still enforced",
  );
  assert(
    !cd.inboxEvents.some((e) => e.eventId === "kickback" || e.no === 1),
    "migrated cooldown prevents kickback from spawning",
  );
  const now = E.absTurn(cd);
  C.pushEventInstance(
    cd,
    kickback,
    { title: kickback.title, text: "cooldown test", args: {} },
    false,
  );
  assert.equal(
    cd.world.history.kickback,
    now,
    "noteStory is the only cooldown writer",
  );
  assert.equal(
    Object.keys(cd.eventCooldowns).length,
    0,
    "pushing a story never writes the legacy cooldown map",
  );

  // 迁移使用较大值，不能把更新的 history 记录往回拨。
  const mergedNewer = fresh();
  mergedNewer.world.history = { kickback: 999 };
  mergedNewer.eventCooldowns = { kickback: E.absTurn(mergedNewer) + 5 };
  E.ensureStateV11(mergedNewer);
  assert.equal(
    mergedNewer.world.history.kickback,
    999,
    "migration keeps the newer history entry",
  );
  assert.equal(Object.keys(mergedNewer.eventCooldowns).length, 0);

  console.log("旧存档兼容、瘦封装与统一冷却回归通过");
}

function directorCareer() {
  // S-03：生涯字段补齐、分层邀约、跳槽保留生涯且重置俱乐部层。
  const clean = fresh();
  for (const key of ["milestones", "formerNotable", "achievements", "clubs"]) {
    assert(
      Array.isArray(clean.career[key]),
      `newGame career.${key} is an array`,
    );
  }
  const migrated = fresh();
  delete migrated.career.milestones;
  delete migrated.career.formerNotable;
  delete migrated.career.achievements;
  E.ensureStateV11(migrated);
  assert.equal(
    migrated.career.milestones.length,
    0,
    "old career gets milestones",
  );
  assert.equal(
    migrated.career.formerNotable.length,
    0,
    "old career gets formerNotable",
  );
  assert.equal(
    migrated.career.achievements.length,
    0,
    "old career gets achievements",
  );

  const winSeason = (state, reputation) => {
    if (reputation !== undefined) state.career.reputation = reputation;
    state.table.player.pts = 95;
    state.round = 12;
    E.runAudit(state);
  };
  const offerOk = (offer) =>
    offer.clubId &&
    offer.name &&
    offer.league &&
    offer.tier &&
    offer.tierLabel &&
    offer.budget > 0 &&
    offer.wageCap > 0 &&
    offer.goal &&
    offer.target >= 1 &&
    offer.difficulty &&
    offer.ownerStyle;

  const low = fresh();
  winSeason(low, 48);
  assert.equal(
    low.audit.eliteOffers.length,
    3,
    "low reputation gets only the rebuild tier",
  );
  assert.equal(low.audit.eliteOffers[0].tier, "rebuild");
  assert(
    offerOk(low.audit.eliteOffers[0]),
    "offer exposes budget, target and owner style",
  );

  const mid = fresh();
  winSeason(mid, mid.career.reputation);
  assert.equal(
    mid.audit.eliteOffers.length,
    3,
    "mid reputation gets balanced + rebuild tiers",
  );
  assert.equal(
    mid.audit.eliteOffers.map((o) => o.tier).join(","),
    "balanced,rebuild,rebuild",
    "tier order stays stable",
  );

  const top = fresh();
  winSeason(top, 90);
  const offers = top.audit.eliteOffers;
  assert.equal(offers.length, 3, "high reputation gets three tier offers");
  assert.equal(
    new Set(offers.map((o) => o.clubId)).size,
    3,
    "offers are distinct clubs",
  );
  assert(
    offers.every((o) => o.clubId !== top.clubId),
    "current club never appears in offers",
  );
  assert(offers.every(offerOk), "every offer carries decision-useful fields");
  assert.equal(
    new Set(offers.map((o) => o.tier)).size,
    3,
    "three reputation tiers are represented",
  );
  assert.equal(
    top.audit.eliteOffer,
    offers[0],
    "legacy first-offer field is preserved",
  );
  assert(
    top.career.milestones.some((m) => m.type === "title"),
    "title milestone is recorded",
  );
  assert(
    top.career.milestones.some((m) => m.type === "best-rank"),
    "best-rank milestone is recorded",
  );
  assert(
    top.career.achievements.includes("联赛冠军"),
    "title achievement is recorded",
  );
  const inboxHtml = C.renderInboxTab(top);
  for (const o of offers) {
    assert(
      inboxHtml.includes(`data-club="${o.clubId}"`),
      "audit screen renders every offer as a choice",
    );
    assert(
      inboxHtml.includes(o.tierLabel),
      "audit screen labels the offer tier",
    );
  }

  // 给旧世界塞入大量历史、提高设施等级，确认跳槽只带少量生涯摘要。
  top.career.achievements.push("S03-MARKER-ACH");
  top.career.milestones.push({
    season: 0,
    club: "测试",
    type: "marker",
    text: "S03-MARKER-MS",
  });
  top.career.formerNotable.push({
    id: "S03-MARKER-NOTABLE",
    name: "老部下标记",
  });
  top.world.level = 5;
  top.world.facts.push(
    ...Array.from({ length: 500 }, (_, i) => ({
      seq: 999000 + i,
      text: `S03-OLD-WORLD-MARKER-${i}`,
    })),
  );
  const oldSquadTop = [...top.squad].sort(
    (a, b) =>
      b.ability - a.ability ||
      (b.profile?.played || 0) - (a.profile?.played || 0) ||
      String(a.player_id).localeCompare(String(b.player_id)),
  )[0];
  const oldClub = top.clubName;
  const snapshot = {
    reputation: top.career.reputation,
    seasons: top.career.seasons,
    titles: top.career.titles,
    achievements: [...top.career.achievements],
    milestones: top.career.milestones.map((m) => ({ ...m })),
    notableLen: top.career.formerNotable.length,
  };
  const target = offers[1];
  const accepted = E.acceptEliteOffer(top, target.clubId);
  assert(accepted.ok, accepted.message);
  const next = accepted.state;
  assert.equal(next.clubId, target.clubId, "accepted offer switches club");
  assert.notEqual(next.world, top.world, "new club gets a fresh world object");
  assert.notEqual(
    next.world.facts,
    top.world.facts,
    "world facts array is not shared",
  );
  assert(
    !next.world.facts.some((f) => /S03-OLD-WORLD-MARKER/.test(f.text || "")),
    "old world memory is dropped",
  );
  assert(
    next.world.facts.length < 100,
    "only a small career digest carries into the new world",
  );
  assert(
    next.world.facts.some((f) => /旧部/.test(f.text || "")),
    "former notable is remembered",
  );
  assert(
    next.world.facts.some((f) => /履历/.test(f.text || "")),
    "career reputation and clubs are remembered",
  );
  assert.equal(next.world.level, 1, "club-level facility level resets");
  assert.equal(top.world.level, 5, "old world is not mutated by accepting");
  assert.equal(next.table.player.pts, 0, "table resets with the new club");
  assert.equal(
    next.career.reputation,
    snapshot.reputation,
    "reputation carries over",
  );
  assert.equal(
    next.career.seasons,
    snapshot.seasons,
    "career season count carries over",
  );
  assert.equal(next.career.titles, snapshot.titles, "career titles carry over");
  assert.equal(
    next.career.achievements.slice(0, snapshot.achievements.length).join("|"),
    snapshot.achievements.join("|"),
    "old achievements keep their order",
  );
  assert(
    next.career.achievements.includes("S03-MARKER-ACH"),
    "achievements survive the jump",
  );
  assert(
    next.career.milestones.some((m) => m.text === "S03-MARKER-MS"),
    "milestones survive the jump",
  );
  assert(
    next.career.formerNotable.some((p) => p.id === "S03-MARKER-NOTABLE"),
    "old formerNotable survives",
  );
  assert(
    next.career.formerNotable.some((p) => p.name === oldSquadTop.name),
    "a few old players are kept",
  );
  assert(
    next.career.formerNotable.length <= snapshot.notableLen + 3,
    "no more than three players are added",
  );
  assert(
    next.career.clubs.includes(oldClub) &&
      next.career.clubs.includes(target.name),
    "club history lists both clubs",
  );
  assert(
    next.history.length === 1 && next.history[0].club === oldClub,
    "the just-finished season is added to history",
  );
  assert.equal(
    next.history[0].finalRank,
    top.audit.finalRank,
    "history row mirrors the final audit",
  );
  assert(
    !next.squad.some((p) => p.player_id === oldSquadTop.player_id),
    "squad is rebuilt for the new club",
  );
  assert(
    next.sponsor && next.sponsor.name.includes(target.name),
    "sponsor is reset to the new club's own deal",
  );
  assert.equal(
    top.clubId,
    "eng_man_red",
    "the previous state object is not replaced in place",
  );

  assert(!E.acceptEliteOffer(top, "not-a-club").ok, "unknown club is rejected");
  assert(
    !E.acceptEliteOffer(top, top.clubId).ok,
    "club that did not make an offer is rejected",
  );

  const auto = fresh();
  winSeason(auto, 90);
  const autoExpected = auto.audit.eliteOffers[0].clubId;
  const autoAccepted = E.acceptEliteOffer(auto);
  assert(
    autoAccepted.ok && autoAccepted.state.clubId === autoExpected,
    "omitting clubId accepts the first offer",
  );

  const legacy = fresh();
  winSeason(legacy, 90);
  delete legacy.audit.eliteOffers;
  const legacyExpected = legacy.audit.eliteOffer.clubId;
  const legacyAccepted = E.acceptEliteOffer(legacy);
  assert(
    legacyAccepted.ok && legacyAccepted.state.clubId === legacyExpected,
    "legacy single-offer audit still accepts",
  );

  console.log("豪门邀约分层、生涯继承与俱乐部层重置回归通过");
}

// 归档只缩减运行时事实；整档中的 OPFS 记忆仍保留原记录。
function archiveWithOpfs() {
  const s = fresh();
  C.remember(s, "合并验证：归档前的完整原文");
  const fact = s.world.facts.at(-1);
  s.season += 4;
  s.round = 1;
  assert(C.archiveWorldFacts(s) > 0);
  assert(!s.world.facts.some((row) => row.id === fact.id));
  const restored = C.decodeBundle(C.snapshot(s));
  assert(
    C.journalState(restored).memory.some(
      (row) => row.id === fact.id && row.text === fact.text,
    ),
  );
  // 修复早期版本清理运行时阶段记录、未写归档水位的整档。
  const old = fresh();
  const phase = C.remember(old, "外租报告 · 出场", old.squad[1], "阶段");
  old.season = 5;
  const bundle = C.snapshot(old);
  const state = JSON.parse(bundle.files["save.json"]);
  delete state.world.archivedUpToSeq;
  state.world.facts = state.world.facts.filter((f) => f.id !== phase.id);
  bundle.files["save.json"] = JSON.stringify(state);
  const recovered = C.decodeBundle(C.snapshot(C.decodeBundle(bundle)));
  assert(C.journalState(recovered).memory.some((f) => f.id === phase.id));
  const search = C.skillContext(recovered, C.skillPack.skills["office-chat"], {
    role: "coach",
  });
  assert(
    search.query("search_memory", "外租报告").some((f) => f.id === phase.id),
  );
  assert(search.optional.some((f) => f.id === phase.id));
  const hidden = C.skillContext(recovered, C.skillPack.skills["office-chat"], {
    role: "agent",
    ids: [],
  });
  assert(!hidden.optional.some((f) => f.id === phase.id));
  console.log("OPFS 归档原文回放通过");
}

function ownerArchetypesAndScenarios() {
  // 1) 四大老板原型：旧存档自动推导 + 真实规则生效
  const psg = E.newGame("fra_par_crown");
  assert.equal(E.ownerArchetypeId(psg), "oil_tycoon");
  const psgNoArch = structuredClone(psg);
  delete psgNoArch.ownerArchetype;
  E.ensureStateV11(psgNoArch);
  assert.equal(psgNoArch.ownerArchetype, "oil_tycoon");

  // 石油土豪：签入能力≥84球星信任+3
  psg.round = 3;
  psg.cash = 300;
  psg.trust = 50;
  const starTarget = E.allMarketTargets(psg).find((t) => t.true_ability >= 84);
  if (starTarget) {
    assert(E.startNegotiation(psg, starTarget.player_id).ok);
    psg.negotiation.field = "contract";
    psg.negotiation.fixedFee = 10;
    psg.negotiation.wage = 100;
    assert(
      E.submitContractOffer(psg).ok || psg.negotiation?.field === "medical",
    );
    if (psg.negotiation?.field === "medical")
      assert(E.acceptMedicalDiscount(psg).ok);
    assert.equal(psg.trust, 53, "oil_tycoon rewards signing >=84 star");
  }

  // 精明美资：反感 30+ 高薪长约，奖励年轻引援与 FFP 违规重罚
  const bha = E.newGame("eng_south_gulls");
  assert.equal(E.ownerArchetypeId(bha), "smart_us");
  const vet =
    bha.squad.find((p) => p.age >= 30) ||
    Object.assign(bha.squad[0], { age: 31 });
  vet.age = 31;
  bha.trust = 60;
  assert(E.startRenewal(bha, vet.player_id).ok);
  bha.negotiation.years = 4;
  bha.negotiation.wage = Math.max(
    150,
    E.demandedWage(bha, bha.negotiation) + 10,
  );
  assert(E.submitContractOffer(bha).ok);
  assert.equal(bha.trust, 56, "smart_us penalizes 30+ high-wage long renewal");
  bha.ffpMargin = -5;
  bha.round = 12;
  bha.table.player.pts = 200;
  bha.trust = 60;
  E.runAudit(bha);
  assert(
    bha.audit.notes.some((n) => n.includes("精明美资") && n.includes("FFP")),
    "smart_us FFP audit note",
  );

  // 传统会员制：青训提拔加信任，出售标志球员扣信任与氛围
  const bvb = E.newGame("ger_dor_yellow");
  assert.equal(E.ownerArchetypeId(bvb), "member_club");
  bvb.wageCap = 200000;
  bvb.trust = 50;
  const bvbTheme = bvb.world.theme;
  assert(E.academyAction(bvb, "first", 0).ok);
  assert.equal(
    bvb.trust,
    bvbTheme === "本土化运动" ? 56 : 53,
    "member_club rewards youth promotion",
  );
  bvb.round = 3;
  const core =
    bvb.squad.find((p) => p.role_promise === "绝对核心") || bvb.squad[0];
  core.role_promise = "绝对核心";
  const tBeforeSale = bvb.trust,
    lBeforeSale = bvb.lockerRoom;
  assert(E.startListing(bvb, core.player_id).ok);
  const cashOffer = bvb.listing.offers.find((o) => o.kind === "cash");
  assert(E.acceptListing(bvb, cashOffer.id).ok);
  assert.equal(
    bvb.trust,
    tBeforeSale - 3,
    "member_club penalizes selling core",
  );
  assert.equal(
    bvb.lockerRoom,
    lBeforeSale - 5,
    "selling core hits lockerRoom -3 and member_club -2",
  );

  // 急躁家族老板：偶发越级干预且不占用 AI 加戏额度
  const mun = E.newGame("eng_man_red");
  assert.equal(E.ownerArchetypeId(mun), "impatient_family");
  mun.round = 4;
  mun.inboxEvents = [];
  mun.aiBonusUsedRound = null;
  E.setRng(() => 0.01);
  E.beginRound(mun);
  const ownev = mun.inboxEvents.find((e) => e.tag === "老板干预");
  assert(ownev, "impatient_family triggers intervention");
  assert.equal(
    mun.aiBonusUsedRound,
    null,
    "owner intervention does not consume AI bonus",
  );
  assert(E.resolveEvent(mun, ownev.uid, 1).ok);
  E.setRng(E.NEWGEN.stream("tests"));

  // 2) 三个短剧本挑战
  const lev = E.startScenario("leverage_survival");
  assert.equal(lev.clubId, "esp_mad_white");
  assert.equal(lev.ffpMargin, -14);
  assert(E.totalWage(lev) > lev.wageCap);
  lev.round = 12;
  lev.table.player.pts = 200;
  E.runAudit(lev);
  assert.equal(
    lev.scenarioResult.won,
    false,
    "leverage fails when FFP<0 & over cap",
  );
  assert(!E.nextSeason(lev).ok, "completed scenario blocks nextSeason");
  assert.equal(
    lev.audit.eliteOffers.length,
    0,
    "scenario hides club jump offers",
  );

  const levWin = E.startScenario("leverage_survival");
  levWin.round = 3;
  const highWage = levWin.scenarioProgress.highWages[0];
  assert(E.startListing(levWin, highWage).ok);
  assert(E.acceptListing(levWin, "cash").ok);
  levWin.ffpMargin = 5;
  levWin.wageCap = E.totalWage(levWin) + 100;
  levWin.round = 12;
  levWin.table.player.pts = 200;
  E.runAudit(levWin);
  assert.equal(
    levWin.scenarioResult.won,
    true,
    "leverage passes when rank<=2, ffp>=0, wage<=cap",
  );

  const mir = E.startScenario("miracle_survival");
  assert.equal(mir.round, 8);
  assert(E.isWindowOpen(mir));
  assert.equal(mir.rank, mir.leagueTeams.length, "保级剧本从联赛垫底开局");
  assert.equal(mir.table.player.p, 20);
  mir.round = 12;
  mir.table.player.pts = 200;
  E.runAudit(mir);
  assert.equal(mir.scenarioResult.won, true, "miracle passes when safe");

  const sel = E.startScenario("selling_club_3y");
  assert.equal(sel.board.target_max_rank, 12);
  // 旧档可能已经迁移董事会排名，但开局信仍在说德甲前 17 可以保级。
  const launch = (s) => s.news.find((n) => n.title === "《黑店三年计划》启动");
  const oldText = "3 季内累计转会净盈利 ≥ €150M 且期间不降级（每季前 17）。";
  for (const oldBoard of [true, false]) {
    const old = JSON.parse(JSON.stringify(sel));
    if (oldBoard) old.board.goal_label = "3季净赚€150M且保级";
    old.scenario.summary = oldText;
    launch(old).text = oldText;
    old.news.push({ ...launch(old), title: "上赛季回顾" });
    const migrated = C.loadCareer(old);
    assert.match(migrated.scenario.summary, /每季前 16/);
    assert.equal(launch(migrated).text, sel.scenario.summary);
    assert.equal(migrated.board.goal_label, sel.board.goal_label);
    assert.equal(
      migrated.news.find((n) => n.title === "上赛季回顾").text,
      oldText,
    );
  }
  sel.round = 12;
  sel.table.player.pts = 200;
  sel.seasonStats.sold = 80;
  sel.seasonStats.bought = 20;
  E.runAudit(sel);
  assert.equal(sel.scenarioResult, null, "3y scenario continues after S1");
  assert(E.nextSeason(sel).ok);
  assert.equal(
    sel.board.target_max_rank,
    12,
    "scenario board persists across nextSeason",
  );
  sel.round = 12;
  sel.table.player.pts = 200;
  sel.seasonStats.sold = 60;
  sel.seasonStats.bought = 10;
  E.runAudit(sel);
  assert(E.nextSeason(sel).ok);
  sel.round = 12;
  sel.table.player.pts = 200;
  sel.seasonStats.sold = 50;
  sel.seasonStats.bought = 0;
  E.runAudit(sel);
  assert.equal(
    sel.scenarioResult.won,
    true,
    "3y selling club passes at >=150M cumulative net profit",
  );
  console.log("老板原型与三大短剧本回归通过");
}

function competitionsAndWindowSlice2() {
  // 欧战名额取自真实联赛，杯赛奖金和主场门票分别入账。
  const ucl = E.newGame("fra_par_crown");
  assert.equal(ucl.cupRun.name, "欧冠");
  const uel = E.newGame(E.worldCompetitions(ucl).uel.teams[0]);
  assert.equal(E.newGame("eng_south_gulls").cupRun.qualified, false);
  assert.equal(uel.cupRun.name, "欧联");
  const cashBeforeCup = ucl.cash;
  const ffpBeforeCup = ucl.ffpMargin;
  E.setRng(() => 0.99);
  for (const r of [5, 6, 7, 8, 9, 9, 10, 11]) {
    ucl.round = r;
    ucl.squad.forEach((p) => (p.ability = Math.max(p.ability, 90)));
    const node = E.tickCupRound(ucl);
    if (r === 6 || r === 7) assert(node, "联赛阶段必须踢满两场");
  }
  const cashGates = E.clubOperations(ucl).ticketLedger.reduce((sum, b) => sum + b.cashReceived, 0);
  assert(cashGates > 0, "联赛阶段至少有一个欧战主场");
  assert.equal(
    ucl.cash,
    Math.round((cashBeforeCup + ucl.cupRun.earnedM + ucl.domesticCupRun.earnedM + cashGates) * 10) / 10,
  );
  assert(ucl.ffpMargin > ffpBeforeCup, "cup prize improves FFP margin");
  E.setRng(E.NEWGEN.stream("tests"));

  // 2) T04/T08 多线截止日情报板：3 条战线各耗 2h，不阻塞回合推进，签约/套现入账。
  const dl = E.newGame("eng_man_red");
  dl.cash = 300;
  dl.round = 4;
  E.beginRound(dl);
  assert(dl.deadlineBoard && dl.deadlineBoard.hoursLeft === 6);
  assert(dl.deadlineBoard.lines.length >= 2);
  const hijack = dl.deadlineBoard.lines.find((l) => l.id === "hijack");
  const dlSquadBefore = dl.squad.length;
  assert(E.resolveDeadlineLine(dl, hijack.id, true).ok);
  assert.equal(dl.deadlineBoard.hoursLeft, 4);
  assert.equal(dl.squad.length, dlSquadBefore + 1);
  assert(
    !E.resolveDeadlineLine(dl, hijack.id, true).ok,
    "line cannot resolve twice",
  );
  const bid = dl.deadlineBoard.lines.find((l) => l.id === "bid");
  if (bid) {
    const cBefore = dl.cash;
    assert(E.resolveDeadlineLine(dl, bid.id, true).ok);
    assert.equal(dl.deadlineBoard.hoursLeft, 2);
    assert(dl.cash > cBefore);
  }
  const blind = dl.deadlineBoard.lines.find((l) => l.id === "blindbox");
  assert(E.resolveDeadlineLine(dl, blind.id, false).ok);
  assert.equal(dl.deadlineBoard.hoursLeft, bid ? 2 : 4);

  // 3) T08 免签：耗 1 AP + 签字费，下季免转会费报道；满 30 人顺延不丢人。
  const bos = E.newGame("ger_dor_yellow");
  bos.round = 8;
  bos.cash = 100;
  E.beginRound(bos);
  assert.equal(bos.bosmanTargets.length, 3);
  const bt = bos.bosmanTargets[0];
  const cashB = bos.cash,
    apB = bos.ap;
  assert(E.signBosmanTarget(bos, bt.id).ok);
  assert.equal(bos.ap, apB - 1);
  assert.equal(bos.cash, Math.round((cashB - bt.signingBonusM) * 10) / 10);
  assert.equal(bos.pendingBosman.length, 1);
  assert(
    !E.signBosmanTarget(bos, bt.id).ok,
    "cannot double-sign bosman target",
  );
  bos.round = 12;
  bos.trust = 80;
  bos.table.player.pts = 200;
  E.runAudit(bos);
  assert(E.nextSeason(bos).ok);
  assert(
    bos.squad.some((p) => p.player_id === bt.id),
    "bosman player arrives next season",
  );
  assert.equal(bos.pendingBosman.length, 0);

  // 满 30 人顺延
  const bosFull = E.newGame("ger_dor_yellow");
  bosFull.round = 8;
  bosFull.cash = 100;
  E.beginRound(bosFull);
  while (bosFull.squad.length < 30)
    bosFull.squad.push({
      ...bosFull.squad[0],
      player_id: "fill_" + bosFull.squad.length,
    });
  bosFull.squad.forEach((p) => (p.contract_years = 3));
  assert(E.signBosmanTarget(bosFull, bosFull.bosmanTargets[0].id).ok);
  bosFull.round = 12;
  bosFull.trust = 80;
  bosFull.table.player.pts = 200;
  E.runAudit(bosFull);
  assert(E.nextSeason(bosFull).ok);
  assert.equal(
    bosFull.pendingBosman.length,
    1,
    "full squad defers bosman arrival",
  );

  // 4) 旧存档兼容：无 cupRun/bosman 字段自动补齐
  const old = E.newGame("eng_man_red");
  delete old.cupRun;
  delete old.pendingBosman;
  delete old.bosmanTargets;
  E.ensureStateV11(old);
  assert(
    old.cupRun &&
      Array.isArray(old.pendingBosman) &&
      Array.isArray(old.bosmanTargets),
  );
  console.log("欧战奖金树、截止日情报板与免签回归通过");
}

function espionageSlice3() {
  // 1) 去明牌隐藏忠诚度：非数值模糊印象 + 兼容旧存档自动初始化
  const s = E.newGame("eng_man_red");
  delete s.espionage;
  for (const k of ["chief_scout", "cfo", "medical", "youth", "pr"])
    delete s.staff[k]._loyalty;
  E.ensureEspionage(s);
  assert(s.espionage && typeof s.espionage === "object");
  for (const k of ["chief_scout", "cfo", "medical", "youth", "pr"]) {
    const imp = E.loyaltyImpression(s, k);
    assert(["稳固", "疏离", "难以捉摸"].includes(imp));
  }

  // 2) 泄密线索 -> 金丝雀钓鱼 -> 下回合收网 -> 3 选 1 处置（含反间计套利与成就解锁）
  s.espionage.moleRole = "cfo";
  s.espionage.leakTriggeredSeason = 0;
  s.espionage.leakActive = false;
  s.espionage.canary = null;
  s.espionage.caughtRole = null;
  s.round = 3;
  for (let i = 0; i < 40 && !s.espionage.leakActive; i++) {
    s.round = 3 + (i % 8);
    if (i % 8 === 0 && i > 0) s.season += 1;
    E.tickEspionageRound(s);
  }
  assert(s.espionage.leakActive, "mole triggers leak clue");
  assert.equal(s.espionage.suspects.length, 2);
  assert(s.espionage.suspects.includes("cfo"));
  assert(s.espionage.clueText.includes("财务"));
  const apBefore = s.ap;
  assert(E.launchCanaryTrap(s).ok);
  assert.equal(s.ap, apBefore - 1);
  assert(
    !E.launchCanaryTrap(s).ok,
    "cannot launch two canary traps concurrently",
  );
  s.round += 1;
  E.tickEspionageRound(s);
  assert.equal(
    s.espionage.caughtRole,
    "cfo",
    "canary catches exact mole on next round",
  );
  const cashBefore = s.cash,
    ffpBefore = s.ffpMargin;
  assert(E.resolveCaughtMole(s, "double_agent").ok);
  assert.equal(s.cash, Math.round((cashBefore + 8) * 10) / 10);
  assert.equal(s.ffpMargin, Math.round((ffpBefore + 5) * 10) / 10);
  assert.equal(s.espionage.moleRole, null);
  assert(s.career.achievements.includes("钓鱼大师"));

  // 3) 钓鱼排查无辜组合不会误抓
  const s2 = E.newGame("ger_dor_yellow");
  s2.espionage.moleRole = "pr";
  s2.espionage.leakActive = true;
  s2.espionage.suspects = ["chief_scout", "cfo"];
  s2.espionage.canary = null;
  s2.espionage.caughtRole = null;
  s2.round = 4;
  assert(E.launchCanaryTrap(s2, "chief_scout", "cfo").ok);
  s2.round = 5;
  E.tickEspionageRound(s2);
  assert.equal(
    s2.espionage.caughtRole,
    null,
    "innocent suspects are not falsely accused",
  );
  assert.equal(s2.espionage.canary, null);

  // 4) 跨季清理过期线索与未收网诱饵
  s2.espionage.leakActive = true;
  s2.espionage.suspects = ["pr", "cfo"];
  s2.espionage.clueText = "旧线索";
  s2.espionage.canary = {
    roleA: "pr",
    roleB: "cfo",
    baitA: "A",
    baitB: "B",
    resolveTurn: 999,
  };
  s2.season += 1;
  E.ensureEspionage(s2);
  assert.equal(
    s2.espionage.leakActive,
    false,
    "stale leak clue clears on new season",
  );
  assert.equal(s2.espionage.canary, null, "stale canary clears on new season");

  // 5) 开除路径免违约金且更换为代理职员
  s2.espionage.caughtRole = "pr";
  const oldPr = s2.staff.pr.name;
  assert(E.resolveCaughtMole(s2, "fire").ok);
  assert.notEqual(s2.staff.pr.name, oldPr);
  assert.equal(s2.espionage.moleRole, null);
  E.setRng(E.NEWGEN.stream("tests"));
  console.log("去明牌内鬼与金丝雀钓鱼执法回归通过");
}

function atmosphereV21() {
  // 1) 回旋镖球迷热评：高价引援先质疑 -> 2回合后爆发触发「真香」回旋镖
  const s = E.newGame("fra_par_crown");
  delete s.fanRoasts;
  delete s.fanFeed;
  delete s.vipBoxReport;
  E.ensureAtmosphere(s);
  const p = s.squad[0];
  p.ability = 86;
  s.round = 3;
  E.recordFanRoast(s, p, 45);
  assert.equal(s.fanRoasts.length, 1);
  assert.equal(s.fanFeed[0].kind, "roast");
  s.round = 5;
  E.tickBoomerangComments(s, {
    round: 5,
    pts: 16,
    w: 5,
    d: 1,
    l: 0,
    results: [
      { round: 1, home: true, opponent: "测试", gf: 3, ga: 0, result: "W" },
    ],
  });
  assert(
    s.fanFeed.some((f) => f.kind === "boomerang" && f.text.includes(p.name)),
    "winning window flips roast into boomerang praise",
  );

  // 2) T10/T11 VIP 包厢督战快报：含 3 条分钟事件 + 对应老板原型台词
  s.round = 11;
  const rep = E.buildVipBoxReport(s, {
    round: 11,
    pts: 3,
    results: [
      // 巴黎德比优先于普通大胜，球队名与 FM 名单保持一致。
      { round: 37, home: false, opponent: "里昂", gf: 6, ga: 0, result: "W" },
      { round: 38, home: true, opponent: "巴黎FC", gf: 2, ga: 1, result: "W" },
    ],
  });
  assert(rep && rep.moments.length === 3);
  assert.equal(rep.stageLabel, "同城德比");
  assert.match(rep.matchLabel, /巴黎FC/);
  assert(rep.bossLine.includes("石油老板"));
  s.round = 9;
  assert.equal(
    E.buildVipBoxReport(s, {
      round: 9,
      results: [{ round: 21, gf: 1, ga: 0, result: "W" }],
    }),
    null,
    "VIP report only appears on T10/T11",
  );

  // 3) 复古年度头版海报数据完整无 undefined
  s.round = 12;
  s.table.player.pts = 200;
  E.runAudit(s);
  const poster = E.buildPosterLines(s);
  assert(poster.masthead.includes("欧洲足球报"));
  assert(poster.metrics.length === 4);
  assert(!/undefined|null/.test(JSON.stringify(poster)));
  console.log("v2.1 氛围系统（回旋镖热评/VIP包厢/复古头版）回归通过");
}

function v22Features() {
  // 1) 连续支持度跨档、赞助 +5%、会员制压力与出售核心。
  const s = E.newGame("ger_dor_yellow");
  delete s.fanMood;
  delete s.payables;
  delete s.leversUsed;
  E.ensureStateV11(s);
  assert.equal(s.fanMood, "neutral");
  assert(Array.isArray(s.payables) && s.payables.length === 0);
  assert(s.leversUsed && Object.keys(s.leversUsed).length === 0);

  const tierSafe = { id: "safe", mult: 1.0, risk: 0, name: "稳健", pitch: "" };
  const quoteNeutral = E.sponsorDealTotal(s, tierSafe);
  s.director.fans = 70;
  assert(E.shiftFanMood(s, 1, "杯赛晋级"));
  assert.equal(s.fanMood, "fervent");
  assert.equal(E.shiftFanMood(s, 1, "溢出测试"), null);
  assert.equal(s.fanMood, "fervent");
  const quoteFervent = E.sponsorDealTotal(s, tierSafe);
  assert(
    quoteFervent > quoteNeutral,
    "fervent mood boosts sponsor quote by 5%",
  );

  s.sponsor = null;
  s.director.fans = 80;
  assert(E.chooseSponsor(s, "risky").ok);
  assert.equal(s.fanMood, "positive");

  // 售卖核心 / 青训触发 -1 档，倒戈态下会员制额外扣信任
  s.round = 3;
  s.director.fans = 25;
  const star = s.squad[0];
  star.role_promise = "绝对核心";
  assert(E.startListing(s, star.player_id).ok);
  assert(E.acceptListing(s, "cash").ok);
  assert.equal(s.fanMood, "hostile");
  const trustBeforeHostile = s.trust;
  s.round = 5;
  E.advanceRound(s);
  assert(
    s.trust <= trustBeforeHostile - 2,
    "member_club hostile mood adds trust pressure",
  );

  // 2) 财政杠杆：冠名权单档限1次、转播质押产生2笔含€2M利息、青训资产单档限1次且最低Lv.1
  const fl = E.newGame("esp_mad_white");
  fl.round = 3;
  fl.world.level = 2;
  const c0 = fl.cash,
    f0 = fl.ffpMargin,
    t0 = fl.trust;
  assert(E.useFinancialLever(fl, "naming_rights").ok);
  assert.equal(fl.cash, Math.round((c0 + 25) * 10) / 10);
  assert.equal(fl.ffpMargin, Math.round((f0 + 18) * 10) / 10);
  assert.equal(fl.trust, t0 - 3);
  assert.equal(fl.fanMood, "unhappy");
  assert(
    !E.useFinancialLever(fl, "naming_rights").ok,
    "naming_rights is once per save",
  );

  assert(E.useFinancialLever(fl, "tv_rights").ok);
  assert.equal(fl.payables.length, 2);
  assert.equal(fl.payables[0].amount + fl.payables[1].amount, 32);
  assert.equal(fl.payables[0].ffpAmount + fl.payables[1].ffpAmount, 20);
  assert(
    !E.useFinancialLever(fl, "tv_rights").ok,
    "cannot stack tv_rights before paid",
  );

  assert(E.useFinancialLever(fl, "sell_academy_asset").ok);
  assert.equal(fl.world.level, 1);
  assert(
    !E.useFinancialLever(fl, "sell_academy_asset").ok,
    "sell_academy_asset is once per save",
  );

  // 3) 买人分期 + 球员互换：首付校验、FFP不重复计入、互换离队与嫡系禁换、mkt_05 25%权重
  const tr = E.newGame("fra_par_crown");
  tr.round = 3;
  tr.cash = 100;
  tr.ffpMargin = 80;
  tr.coach.power = 75; // stage 2 trustee veto active
  const trustee =
    tr.squad.find((p) => p.traits && p.traits.includes("主帅嫡系")) ||
    tr.squad[0];
  trustee.traits = Array.from(new Set([...(trustee.traits || []), "主帅嫡系"]));
  const swapP = tr.squad.find((p) => p.player_id !== trustee.player_id);
  swapP.role_promise = "轮换奇兵";
  swapP.origin = "squad";
  swapP.traits = (swapP.traits || []).filter((x) => x !== "自家青训");
  swapP.sellOnPercent = 20;
  const target = E.availableTargets(tr).find((t) => t.player_id !== "mkt_05");
  assert(target);
  assert(E.startNegotiation(tr, target.player_id).ok);
  assert(
    !E.setNegotiationField(tr, "swapPlayerId", trustee.player_id).ok,
    "trustee blocked from swap at stage >= 2",
  );
  assert(E.setNegotiationField(tr, "swapPlayerId", swapP.player_id).ok);
  const baseVal = E.clubOfferValue(tr, { ...tr.negotiation, swapPlayerId: "" });
  const swapOfferVal = E.clubOfferValue(tr, tr.negotiation);
  const swapFit = E.swapFitInfo(tr, swapP, target);
  const expectedSwap = swapFit.value;
  assert.equal(swapOfferVal, Math.round((baseVal + expectedSwap) * 10) / 10);

  // 设置3年分期（40%首付），确保报价被接受且签约时只扣首付+二转分成
  assert(E.setNegotiationField(tr, "installmentYears", 3).ok);
  const ask = tr.negotiation.lockedAskFee;
  const instFactor = E.negotiationView(tr).installmentFactor;
  const fixed = Math.max(
    10,
    Math.round(((ask - expectedSwap) / instFactor + 1) * 10) / 10,
  );
  E.setNegotiationField(tr, "fixedFee", fixed);
  E.setNegotiationField(tr, "commission", 1);
  assert(E.submitClubOffer(tr).ok);
  const reqWage = E.demandedWage(tr, tr.negotiation);
  E.setNegotiationField(tr, "wage", reqWage + 1);
  const cashBeforeBuy = tr.cash;
  const ffpBeforeBuy = tr.ffpMargin;
  const down = E.buyDownPayment(tr.negotiation);
  const deferred = Math.round((fixed - down) * 10) / 10;
  const clawback = Math.round(expectedSwap * 0.2 * 10) / 10;
  const v = E.negotiationView(tr);
  assert.equal(v.totalCash, Math.round((down + 1 + clawback) * 10) / 10);
  assert(E.submitContractOffer(tr).ok);
  assert(
    !tr.squad.some((p) => p.player_id === swapP.player_id),
    "swap player removed",
  );
  assert(
    tr.world.former.some((p) => p.player_id === swapP.player_id),
    "swap player archived in former",
  );
  assert.equal(
    tr.cash,
    Math.round((cashBeforeBuy - down - 1 - clawback) * 10) / 10,
  );
  assert.equal(
    tr.ffpMargin,
    Math.round((ffpBeforeBuy - down - clawback) * 10) / 10,
  );
  assert.equal(tr.payables.length, 2);
  assert.equal(
    Math.round((tr.payables[0].amount + tr.payables[1].amount) * 10) / 10,
    deferred,
  );
  assert.equal(tr.payables[0].ffpAmount, tr.payables[0].amount);
  assert.equal(tr.payables[1].ffpAmount, tr.payables[1].amount);

  // 新合同到期款按期计入现金与 FFP。
  tr.round = 12;
  tr.table.player.pts = 200;
  E.runAudit(tr);
  const pay1 = tr.payables[0].amount;
  const ffpPreNext = tr.ffpMargin;
  const settle = E.annualWageSettlement(tr, tr.audit);
  assert(E.nextSeason(tr).ok);
  const trThemeBonus =
    tr.world.theme === "豪门复兴" ? 8 : tr.world.theme === "欧战奇迹" ? 6 : 0;
  assert.equal(tr.payables.length, 1, "one installment settled in nextSeason");
  const expectedCashAfter =
    Math.round(
      (Math.max(0, Math.round((settle.cashAfter - pay1) * 10) / 10) +
        trThemeBonus) *
        10,
    ) / 10;
  assert.equal(tr.cash, expectedCashAfter);
  const clubFfp = E.CLUBS_DB.clubs.find((c) => c.club_id === tr.clubId).finance
    .ffp_margin_m;
  const expectedFfp =
    Math.round(
      (clubFfp * 0.85 +
        Math.max(0, ffpPreNext) * 0.3 -
        settle.shortfall -
        pay1) *
        10,
    ) / 10;
  assert.equal(
    tr.ffpMargin,
    expectedFfp,
    "installment cash settlement does not double-count FFP",
  );

  // mkt_05 违约金目标：互换同样按 25% 权重折算
  const m5 = E.newGame("esp_mad_white");
  m5.round = 3;
  const m5t = E.getTargetDef(m5, "mkt_05");
  if (m5t && E.isTargetAvailable(m5, "mkt_05")) {
    const sp5 = m5.squad[0];
    assert(E.startNegotiation(m5, "mkt_05").ok);
    assert(E.setNegotiationField(m5, "swapPlayerId", sp5.player_id).ok);
    const sp5Fit = E.swapFitInfo(m5, sp5, m5t);
    assert.equal(
      E.swapPlayerValue(m5, m5.negotiation),
      Math.round(sp5Fit.rawValue * 0.25 * 10) / 10,
      "mkt_05 swap uses 25% clauseWeight",
    );
    assert(
      !E.setNegotiationField(m5, "installmentYears", 2).ok,
      "mkt_05 release clause disallows installments",
    );
  }

  // 4) 补齐审查边界：audit/gameOver 禁杠杆、tv_rights 两季还清解锁+缺口扣FFP、体检压价分期+取消保互换球员、满30人禁纯买可互换
  const lv = E.newGame("eng_south_gulls");
  lv.audit = {
    finalRank: 10,
    met: true,
    newTrust: 60,
    budgetNext: 20,
    grade: "B",
  };
  assert(
    !E.useFinancialLever(lv, "naming_rights").ok,
    "lever blocked during audit",
  );
  lv.audit = null;
  lv.gameOver = { reason: "test" };
  assert(
    !E.useFinancialLever(lv, "naming_rights").ok,
    "lever blocked during gameOver",
  );
  lv.gameOver = null;
  assert(E.useFinancialLever(lv, "tv_rights").ok);
  const clubFfpLv = E.CLUBS_DB.clubs.find((c) => c.club_id === lv.clubId)
    .finance.ffp_margin_m;
  for (let i = 0; i < 2; i++) {
    lv.round = 12;
    lv.table.player.pts = 200;
    lv.cash = i === 1 ? 0 : 100;
    lv.audit = null;
    E.runAudit(lv);
    const stLv = E.annualWageSettlement(lv, lv.audit);
    const preFfp = lv.ffpMargin;
    assert(E.nextSeason(lv).ok);
    const lvThemeBonus =
      lv.world.theme === "豪门复兴" ? 8 : lv.world.theme === "欧战奇迹" ? 6 : 0;
    const rawCash = Math.round((stLv.cashAfter - 16) * 10) / 10;
    const expectedShortfall = rawCash < 0 ? -rawCash : 0;
    assert.equal(
      lv.cash,
      Math.round((Math.max(0, rawCash) + lvThemeBonus) * 10) / 10,
    );
    assert.equal(
      lv.ffpMargin,
      Math.round(
        (clubFfpLv * 0.85 +
          Math.max(0, preFfp) * 0.3 -
          stLv.shortfall -
          expectedShortfall -
          10) *
          10,
      ) / 10,
      "tv_rights deducts cash and FFP cleanly across 2 seasons",
    );
  }
  assert.equal(lv.payables.length, 0);
  assert(
    !E.leverStatus(lv, "tv_rights").used,
    "tv_rights unlocks after 2 seasons repaid",
  );

  // 满 30 人禁止纯买，取消或体检叫停保留互换球员；体检压价按折后价分期
  const cap = E.newGame("eng_man_red");
  cap.round = 3;
  cap.cash = 300;
  cap.ffpMargin = 200;
  cap.staff.medical.level = 3;
  while (cap.squad.length < 30) {
    const baseP = cap.squad[0];
    cap.squad.push({
      ...JSON.parse(JSON.stringify(baseP)),
      player_id: `pad_${cap.squad.length}`,
      name: `补员${cap.squad.length}`,
    });
  }
  const injuryT =
    E.availableTargets(cap).find((t) => t.hidden_injury_risk) ||
    E.availableTargets(cap)[0];
  assert(E.startNegotiation(cap, injuryT.player_id).ok);
  cap.negotiation.field = "contract";
  cap.negotiation.fixedFee = 20;
  cap.negotiation.wage = E.demandedWage(cap, cap.negotiation) + 1;
  assert(!E.submitContractOffer(cap).ok, "non-swap buy blocked at 30 players");
  const swCap = cap.squad[cap.squad.length - 1];
  assert(E.setNegotiationField(cap, "swapPlayerId", swCap.player_id).ok);
  assert(E.setNegotiationField(cap, "installmentYears", 2).ok);
  if (injuryT.hidden_injury_risk) {
    assert(E.submitContractOffer(cap).ok);
    assert.equal(cap.negotiation.field, "medical");
    assert(E.acceptMedicalDiscount(cap).ok);
    assert.equal(cap.squad.length, 30, "swap buy keeps squad at 30");
    assert(!cap.squad.some((p) => p.player_id === swCap.player_id));
    assert.equal(
      cap.payables[0].amount,
      6.3,
      "2y medical 30% discount (14M) defers 45% = 6.3M",
    );
  } else {
    assert(E.cancelNegotiation(cap).ok);
    assert(
      cap.squad.some((p) => p.player_id === swCap.player_id),
      "cancelled negotiation keeps swap player",
    );
  }
  const abortT = E.newGame("ita_mil_inter");
  abortT.round = 3;
  const at0 = E.availableTargets(abortT)[0];
  const abSw = abortT.squad[0];
  assert(E.startNegotiation(abortT, at0.player_id).ok);
  assert(E.setNegotiationField(abortT, "swapPlayerId", abSw.player_id).ok);
  abortT.negotiation.field = "medical";
  assert(E.abortMedical(abortT).ok);
  assert(
    abortT.squad.some((p) => p.player_id === abSw.player_id),
    "aborted medical keeps swap player",
  );
  console.log("看台五档、财政杠杆、买人分期和球员互换回归通过");
}
