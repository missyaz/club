// 在最终 HTML 中注入测试出口，和实际单文件使用同一套闭包。
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const source = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(
    "function boot()",
    "globalThis.cases={App,GameStorage,loadCareer,personKey,careerRound,readyThread,closeThread,dueStories,pushEventInstance,eligibleStory,storyPerson,remember,depart,importHistory,historyFor,memoryFiles,flushJournal,journalState,parseTalk,confirmTalk,academyPanel,careerPanel,renderInboxTab,renderStaffTab,renderFinanceTab,storyToken,recordParticipation,recruitBatch}; function boot()",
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
  const j = C.journalState(loaded);
  const disk = new Map();
  const folder = {
    getDirectoryHandle: async () => folder,
    getFileHandle: async (name) => ({
      getFile: async () => ({ text: async () => disk.get(name) || "" }),
      createWritable: async () => ({
        write: async (v) => disk.set(name, v),
        close: async () => {},
      }),
    }),
  };
  j.root = folder;
  await C.flushJournal(loaded);
  const prior = disk.get("club.md");
  disk.set("club.md", prior + "私人笔记");
  C.remember(loaded, "历史标记");
  await C.flushJournal(loaded);
  assert(disk.get("club.md").endsWith("私人笔记"));
  assert(!C.historyFor(loaded).includes("私人笔记"));
  assert(C.historyFor(loaded).includes("历史标记"));
  disk.set("club.md", disk.get("club.md").replace("历史标记", "外部改动"));
  await assert.rejects(C.flushJournal(loaded), /外部改动/);
  assert(disk.get("club.md").includes("外部改动"));
  assert.throws(() => C.importHistory(fresh(), prior));
  assert.throws(() =>
    C.importHistory(loaded, prior.replace(/ (\d+)\n/, " 999999\n")),
  );
  j.root = {
    getDirectoryHandle: async () => {
      throw Error("权限撤销");
    },
  };
  const synced = loaded.world.synced;
  await assert.rejects(C.flushJournal(loaded), /权限撤销/);
  assert.equal(loaded.world.synced, synced);
  for (let i = 0; i < 250; i++) C.remember(loaded, "本队历史记录 " + i);
  C.importHistory(loaded, [...C.memoryFiles(loaded, true).values()][0]);
  assert(C.historyFor(loaded).length <= 4000);
}
async function ai() {
  const cfg = { enabled: true, apiKey: "test", baseUrl: "mock" };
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
  console.log("生涯回归通过");
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
