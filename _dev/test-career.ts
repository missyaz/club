// 在最终 HTML 中注入测试出口，和实际单文件使用同一套闭包。
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const source = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(
    "function boot()",
    "globalThis.cases={App,GameStorage,loadCareer,personKey,careerRound,readyThread,closeThread,dueStories,pushEventInstance,eligibleStory,storyPerson,remember,archiveWorldFacts,depart,importHistory,historyFor,memoryFiles,flushJournal,journalState,parseTalk,confirmTalk,academyPanel,careerPanel,renderInboxTab,renderStaffTab,renderFinanceTab,storyToken,recordParticipation,recruitBatch,CLUB_BY_ID}; function boot()",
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
  // 磁盘已同步后 localStorage 配额失败时，不得误报记忆未同步。
  j.root = folder;
  const origSetItem = context.localStorage.setItem;
  context.localStorage.setItem = () => {
    throw Error("QuotaExceeded");
  };
  try {
    C.remember(loaded, "配额测试记录");
    // 前一段用例故意留下了外部改动冲突；先同步当前磁盘内容，再验证配额分支。
    disk.set("club.md", C.memoryFiles(loaded).get("club.md"));
    await C.flushJournal(loaded);
    assert(j.status.startsWith("已同步至 #"));
    assert(j.status.includes("存档写入失败"));
  } finally {
    context.localStorage.setItem = origSetItem;
  }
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
      const cashBeforeDrop = s.cash;
      assert(E.sellProspect(s).ok);
      assert.equal(s.cash, cashBeforeDrop, "drop wrapper does not book a sale fee");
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
        Math.round(
          (settlement.cashAfter + rest + themeBonus) * 10,
        ) / 10,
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
  // story_81 回购该旧将
  s77.cash = 500;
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
    E.wageCapForNextSeason(capBase, { met: false, finalRank: 5, ffpPenalty: 0 }),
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
  assert.equal(
    sp2.cash,
    r1(scoutCash - Math.max(1, reg.cost - 1)),
  );
  assert.equal(sp2.pendingScoutTrips.length, scoutCount + 1);

  console.log("工资帽与死条款修复回归通过");
}

function leagueAndXI() {
  const r1 = (x) => Math.round(x * 10) / 10;
  const s = fresh();
  const sel = E.selectBestXI(s);
  assert.equal(sel.xi.length, 11);
  assert.equal(sel.bench.length, s.squad.length - 11);
  assert.equal(
    sel.slots.map((x) => x.key).join(","),
    "GK,CB,CB,FB,FB,CM,CM,CM,W,W,ST",
  );
  assert.equal(new Set(sel.xi.map((p) => p.player_id)).size, 11);
  assert.equal(sel.slots.every((x) => x.exact), true);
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

  // 缺席/客串：无门将扣 6 分；只剩 3 人时位置分封顶 −10。
  const noGk = fresh();
  noGk.squad = noGk.squad.filter((p) => p.position !== "门将");
  const noGkSel = E.selectBestXI(noGk);
  assert.equal(noGkSel.gkMissing, true);
  const noGkPb = E.powerBreakdown(noGk);
  assert.equal(noGkPb.gkMissing, true);
  assert(noGkPb.posPenalty <= -6);
  assert.equal(
    noGkPb.posPenalty,
    r1(-Math.min(10, 6 + noGkSel.outOfPositionCount * 1.5)),
  );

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
  assert.equal(Object.keys(E.leaguePowerSeed("英超", "eng_man_red")).length, 19);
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
  assert(old.world.leaguePromoted && typeof old.world.leaguePromoted === "object");

  // 密集赛程 T7：可出场球员 <16 时触发 −2.5 疲劳；健康充足时不触发。
  const full = fresh();
  full.round = 7;
  assert(full.squad.filter((p) => !E.isPlayerOut(full, p)).length >= 16);
  E.beginRound(full);
  assert.equal(full.lastWindow.fatiguePenalty, 0);

  const tired = fresh();
  tired.round = 7;
  const healthyBefore = tired.squad.filter((p) => !E.isPlayerOut(tired, p));
  for (const p of healthyBefore.slice(0, healthyBefore.length - 15))
    p.injuredRounds = 99;
  assert(tired.squad.filter((p) => !E.isPlayerOut(tired, p)).length < 16);
  E.beginRound(tired);
  assert.equal(tired.lastWindow.fatiguePenalty, 2.5);

  console.log("首发/位置/替补深度、联赛演化与疲劳回归通过");
}

function legacyAndCooldown() {
  // S-02：新档直接写 v6；旧档只保留兼容提示，青训按钮走统一的招新面板。
  const legacy = fresh();
  assert.equal(legacy.v, 6, "newGame writes save version 6 directly");
  legacy.world.legacy = true;
  const legacyPanel = C.academyPanel(legacy);
  assert(legacyPanel.includes("旧存档兼容"), "legacy prospect uses the unified panel");
  const legacyStaff = C.renderStaffTab(legacy);
  assert(!legacyStaff.includes("promote-youth"), "old separate promote button is gone");
  assert(legacyStaff.includes("旧存档兼容"), "legacy hint is rendered on the staff tab");
  const legacyProspect = legacy.youthProspect;
  const legacyMove = E.promoteProspect(legacy);
  assert(legacyMove.ok, legacyMove.message);
  assert(legacyMove.message.startsWith("旧存档兼容"), "wrapper notes the legacy path");
  assert(
    legacy.squad.some((p) => p.player_id === legacyProspect.player_id),
    "promoteProspect delegates to academyAction(first)",
  );

  // 薄封装必须继承 academyAction 的周薪预算门禁，而不是自己另写一套。
  const blocked = fresh();
  blocked.wageCap = E.totalWage(blocked) + 0.01;
  const blockedMove = E.promoteProspect(blocked);
  assert(!blockedMove.ok && /周薪预算/.test(blockedMove.message), "wrapper inherits academyAction wage guard");
  assert(blocked.youthProspect, "blocked promotion leaves the prospect untouched");

  // sellProspect 现在等价于 academyAction(drop)：只离队，不发现金/FFP 收入。
  const dropped = fresh();
  const sp = dropped.youthProspect;
  const cashBefore = dropped.cash;
  const ffpBefore = dropped.ffpMargin;
  const dropResult = E.sellProspect(dropped);
  assert(dropResult.ok, dropResult.message);
  assert.equal(dropped.cash, cashBefore, "drop wrapper does not add cash");
  assert.equal(dropped.ffpMargin, ffpBefore, "drop wrapper does not add FFP room");
  assert(dropped.world.former.includes(sp), "drop wrapper files the prospect in former");
  assert.notStrictEqual(dropped.youthProspect, sp, "dropped prospect leaves the academy list");

  // 旧档 eventCooldowns 一次性合并进 world.history，之后不再双写。
  const cd = fresh();
  const kickback = E.EVENTS_DATA.find((e) => e.id === "kickback");
  assert(kickback, "kickback event exists");
  cd.round = 2;
  cd.world.history = {};
  const until = E.absTurn(cd) + 10;
  cd.eventCooldowns = { kickback: until };
  E.advanceRound(cd);
  assert.equal(Object.keys(cd.eventCooldowns).length, 0, "legacy eventCooldowns is cleared after migration");
  const expectedLast = until - Math.max(6, Math.min(12, kickback.cooldown || 9));
  assert.equal(cd.world.history.kickback, expectedLast, "legacy cooldown is merged into history");
  assert.equal(C.eligibleStory(cd, kickback), false, "migrated cooldown is still enforced");
  assert(
    !cd.inboxEvents.some((e) => e.eventId === "kickback" || e.no === 1),
    "migrated cooldown prevents kickback from spawning",
  );
  const now = E.absTurn(cd);
  C.pushEventInstance(cd, kickback, { title: kickback.title, text: "cooldown test", args: {} }, false);
  assert.equal(cd.world.history.kickback, now, "noteStory is the only cooldown writer");
  assert.equal(Object.keys(cd.eventCooldowns).length, 0, "pushing a story never writes the legacy cooldown map");

  // 迁移使用较大值，不能把更新的 history 记录往回拨。
  const mergedNewer = fresh();
  mergedNewer.world.history = { kickback: 999 };
  mergedNewer.eventCooldowns = { kickback: E.absTurn(mergedNewer) + 5 };
  E.ensureStateV11(mergedNewer);
  assert.equal(mergedNewer.world.history.kickback, 999, "migration keeps the newer history entry");
  assert.equal(Object.keys(mergedNewer.eventCooldowns).length, 0);

  console.log("旧存档兼容、瘦封装与统一冷却回归通过");
}

function directorCareer() {
  // S-03：生涯字段补齐、分层邀约、跳槽保留生涯且重置俱乐部层。
  const clean = fresh();
  for (const key of ["milestones", "formerNotable", "achievements", "clubs"]) {
    assert(Array.isArray(clean.career[key]), `newGame career.${key} is an array`);
  }
  const migrated = fresh();
  delete migrated.career.milestones;
  delete migrated.career.formerNotable;
  delete migrated.career.achievements;
  E.ensureStateV11(migrated);
  assert.equal(migrated.career.milestones.length, 0, "old career gets milestones");
  assert.equal(migrated.career.formerNotable.length, 0, "old career gets formerNotable");
  assert.equal(migrated.career.achievements.length, 0, "old career gets achievements");

  const winSeason = (state, reputation) => {
    if (reputation !== undefined) state.career.reputation = reputation;
    state.table.player.pts = 95;
    state.round = 12;
    E.runAudit(state);
  };
  const offerOk = (offer) =>
    offer.clubId && offer.name && offer.league && offer.tier && offer.tierLabel
    && offer.budget > 0 && offer.wageCap > 0 && offer.goal && offer.target >= 1
    && offer.difficulty && offer.ownerStyle;

  const low = fresh();
  winSeason(low, 48);
  assert.equal(low.audit.eliteOffers.length, 1, "low reputation gets only the rebuild tier");
  assert.equal(low.audit.eliteOffers[0].tier, "rebuild");
  assert(offerOk(low.audit.eliteOffers[0]), "offer exposes budget, target and owner style");

  const mid = fresh();
  winSeason(mid, mid.career.reputation);
  assert.equal(mid.audit.eliteOffers.length, 2, "mid reputation gets balanced + rebuild tiers");
  assert.equal(
    mid.audit.eliteOffers.map((o) => o.tier).join(","),
    "balanced,rebuild",
    "tier order stays stable",
  );

  const top = fresh();
  winSeason(top, 90);
  const offers = top.audit.eliteOffers;
  assert.equal(offers.length, 3, "high reputation gets three tier offers");
  assert.equal(new Set(offers.map((o) => o.clubId)).size, 3, "offers are distinct clubs");
  assert(offers.every((o) => o.clubId !== top.clubId), "current club never appears in offers");
  assert(offers.every(offerOk), "every offer carries decision-useful fields");
  assert.equal(new Set(offers.map((o) => o.tier)).size, 3, "three reputation tiers are represented");
  assert.equal(top.audit.eliteOffer, offers[0], "legacy first-offer field is preserved");
  assert(top.career.milestones.some((m) => m.type === "title"), "title milestone is recorded");
  assert(top.career.milestones.some((m) => m.type === "best-rank"), "best-rank milestone is recorded");
  assert(top.career.achievements.includes("联赛冠军"), "title achievement is recorded");
  const inboxHtml = C.renderInboxTab(top);
  for (const o of offers) {
    assert(inboxHtml.includes(`data-club="${o.clubId}"`), "audit screen renders every offer as a choice");
    assert(inboxHtml.includes(o.tierLabel), "audit screen labels the offer tier");
  }

  // 给旧世界塞入大量历史、提高设施等级，确认跳槽只带少量生涯摘要。
  top.career.achievements.push("S03-MARKER-ACH");
  top.career.milestones.push({ season: 0, club: "测试", type: "marker", text: "S03-MARKER-MS" });
  top.career.formerNotable.push({ id: "S03-MARKER-NOTABLE", name: "老部下标记" });
  top.world.level = 5;
  top.world.facts.push(
    ...Array.from({ length: 500 }, (_, i) => ({ seq: 999000 + i, text: `S03-OLD-WORLD-MARKER-${i}` })),
  );
  const oldSquadTop = [...top.squad].sort(
    (a, b) => b.ability - a.ability
      || ((b.profile?.played || 0) - (a.profile?.played || 0))
      || String(a.player_id).localeCompare(String(b.player_id)),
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
  assert.notEqual(next.world.facts, top.world.facts, "world facts array is not shared");
  assert(!next.world.facts.some((f) => /S03-OLD-WORLD-MARKER/.test(f.text || "")), "old world memory is dropped");
  assert(next.world.facts.length < 100, "only a small career digest carries into the new world");
  assert(next.world.facts.some((f) => /旧部/.test(f.text || "")), "former notable is remembered");
  assert(next.world.facts.some((f) => /履历/.test(f.text || "")), "career reputation and clubs are remembered");
  assert.equal(next.world.level, 1, "club-level facility level resets");
  assert.equal(top.world.level, 5, "old world is not mutated by accepting");
  assert.equal(next.table.player.pts, 0, "table resets with the new club");
  assert.equal(next.career.reputation, snapshot.reputation, "reputation carries over");
  assert.equal(next.career.seasons, snapshot.seasons, "career season count carries over");
  assert.equal(next.career.titles, snapshot.titles, "career titles carry over");
  assert.equal(
    next.career.achievements.slice(0, snapshot.achievements.length).join("|"),
    snapshot.achievements.join("|"),
    "old achievements keep their order",
  );
  assert(next.career.achievements.includes("S03-MARKER-ACH"), "achievements survive the jump");
  assert(next.career.milestones.some((m) => m.text === "S03-MARKER-MS"), "milestones survive the jump");
  assert(next.career.formerNotable.some((p) => p.id === "S03-MARKER-NOTABLE"), "old formerNotable survives");
  assert(next.career.formerNotable.some((p) => p.name === oldSquadTop.name), "a few old players are kept");
  assert(next.career.formerNotable.length <= snapshot.notableLen + 3, "no more than three players are added");
  assert(next.career.clubs.includes(oldClub) && next.career.clubs.includes(target.name), "club history lists both clubs");
  assert(next.history.length === 1 && next.history[0].club === oldClub, "the just-finished season is added to history");
  assert.equal(next.history[0].finalRank, top.audit.finalRank, "history row mirrors the final audit");
  assert(!next.squad.some((p) => p.player_id === oldSquadTop.player_id), "squad is rebuilt for the new club");
  assert(next.sponsor && next.sponsor.name.includes(target.name), "sponsor is reset to the new club's own deal");
  assert.equal(top.clubId, "eng_man_red", "the previous state object is not replaced in place");

  assert(!E.acceptEliteOffer(top, "not-a-club").ok, "unknown club is rejected");
  assert(!E.acceptEliteOffer(top, top.clubId).ok, "club that did not make an offer is rejected");

  const auto = fresh();
  winSeason(auto, 90);
  const autoExpected = auto.audit.eliteOffers[0].clubId;
  const autoAccepted = E.acceptEliteOffer(auto);
  assert(autoAccepted.ok && autoAccepted.state.clubId === autoExpected, "omitting clubId accepts the first offer");

  const legacy = fresh();
  winSeason(legacy, 90);
  delete legacy.audit.eliteOffers;
  const legacyExpected = legacy.audit.eliteOffer.clubId;
  const legacyAccepted = E.acceptEliteOffer(legacy);
  assert(legacyAccepted.ok && legacyAccepted.state.clubId === legacyExpected, "legacy single-offer audit still accepts");

  console.log("豪门邀约分层、生涯继承与俱乐部层重置回归通过");
}

async function memoryArchive() {
  // P-01b：季末归档保留永久里程碑、进行中承诺与未结线程记录，其余滚动近三季。
  const s = fresh();
  s.season = 6;
  const w = s.world;
  w.facts = [];
  w.seq = 0;
  w.promises = [];
  w.queue = [];
  let id = 0;
  const fact = (kind, season, text, person = "") => {
    const f = { id: ++id, turn: id, season, kind, person, text };
    w.facts.push(f);
    return f;
  };
  const permanent = [
    fact("传奇", 1, "P01b-传奇"),
    fact("退役", 1, "P01b-退役"),
    fact("季末", 2, "P01b-季末"),
    fact("主线", 1, "P01b-主线"),
  ];
  const p = s.squad[0];
  const pk = C.personKey(p);
  w.promises.push({
    id: pk,
    name: p.name,
    condition: "P01b-承诺条件",
    due: 99,
    status: "进行中",
    start: 0,
    season: 1,
  });
  const promiseFact = fact("承诺", 1, "P01b-承诺条件", pk);
  w.queue.push({ pid: p.player_id, season: 4, due: 99, until: 99, target: 87, source: "test" });
  const threadFact = fact("后续", 4, "P01b-线程", pk);
  const oldThreadFact = fact("后续", 3, "P01b-旧线程", pk);
  const oldPhase = fact("阶段", 3, "P01b-旧阶段");
  const oldClub = fact("俱乐部", 1, "P01b-旧俱乐部");
  const recentPhase = fact("阶段", 4, "P01b-近阶段");
  const recentClub = fact("俱乐部", 6, "P01b-近俱乐部");
  w.seq = id;
  const removed = C.archiveWorldFacts(s);
  assert.equal(removed, 3, "only old unprotected facts are archived");
  assert.equal(w.archivedFactCount, 3);
  assert.equal(
    w.archivedUpToSeq,
    Math.max(oldThreadFact.id, oldPhase.id, oldClub.id),
    "archive watermark advances to the newest archived fact",
  );
  for (const f of [...permanent, promiseFact, threadFact])
    assert(w.facts.includes(f), "protected fact stays: " + f.kind);
  assert(w.facts.includes(recentPhase), "recent non-stage facts stay in rolling three seasons");
  assert(w.facts.includes(recentClub), "current-season facts stay");
  assert(!w.facts.includes(oldThreadFact), "thread protection starts at the thread season");
  assert(!w.facts.includes(oldPhase) && !w.facts.includes(oldClub));

  // 超过 600 条时优先裁最旧非里程碑，永久里程碑仍在。
  const cap = fresh();
  cap.season = 3;
  cap.world.facts = [
    { id: 1, turn: 1, season: 1, kind: "传奇", person: "", text: "P01b-CAP-传奇" },
  ];
  for (let i = 2; i <= 651; i++)
    cap.world.facts.push({
      id: i,
      turn: i,
      season: 2,
      kind: "俱乐部",
      person: "",
      text: "P01b-CAP-" + i,
    });
  cap.world.seq = 651;
  assert.equal(C.archiveWorldFacts(cap), 51, "capacity trims oldest non-milestones first");
  assert.equal(cap.world.facts.length, 600);
  assert(cap.world.facts.some((f) => f.id === 1), "permanent legend survives capacity trimming");
  assert(!cap.world.facts.some((f) => f.id === 2), "oldest ordinary fact is archived");
  assert(cap.world.facts.some((f) => f.id === 53), "newer ordinary facts remain");
  assert.equal(cap.world.archivedUpToSeq, 52);

  // 目录模式：未同步的旧事实不裁；同步归档后 flushJournal 不再报外部改动。
  const d = fresh();
  d.world.facts = [];
  d.world.seq = 0;
  d.world.promises = [];
  d.world.queue = [];
  const jd = C.journalState(d);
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
  jd.root = folder;
  d.season = 1;
  C.remember(d, "P01b-DIR-旧1", null, "俱乐部");
  C.remember(d, "P01b-DIR-旧2", null, "俱乐部");
  d.season = 6;
  C.remember(d, "P01b-DIR-新", null, "俱乐部");
  const unsyncedLen = d.world.facts.length;
  assert.equal(C.archiveWorldFacts(d), 0, "directory mode keeps unsynced old facts");
  assert.equal(d.world.facts.length, unsyncedLen);
  await C.flushJournal(d);
  assert(d.world.synced >= d.world.seq);
  const oldClubText = disk.get("club.md");
  assert(oldClubText.includes("P01b-DIR-旧1"));
  assert.equal(C.archiveWorldFacts(d), 2, "synced old facts can be archived");
  assert(!d.world.facts.some((f) => String(f.text).includes("P01b-DIR-旧")));
  await C.flushJournal(d);
  assert(
    disk.get("club.md").includes("P01b-DIR-旧1") &&
      disk.get("club.md").includes("P01b-DIR-旧2") &&
      disk.get("club.md").includes("P01b-DIR-新"),
    "archived lines stay preserved on disk across flushJournal",
  );
  C.importHistory(d, oldClubText);
  assert(!C.historyFor(d).includes("P01b-DIR-旧1"), "archived lines are not resurrected into history");
  assert(C.historyFor(d).includes("P01b-DIR-新"));

  // GameStorage.write 超过 3.5 MB 提示备份，小存档不提示。
  const oldRaw = storage.get("fd_sim_save_v6");
  const previousDocument = context.document;
  context.document = { getElementById: () => null };
  try {
    C.App.toastText = "sentinel";
    C.App.toastTone = "";
    C.GameStorage.write(fresh());
    assert.equal(C.App.toastText, "sentinel", "small save does not warn");
    const big = fresh();
    big.pad = "x".repeat(Math.ceil(3.5 * 1024 * 1024) + 100);
    C.GameStorage.write(big);
    assert(storage.get("fd_sim_save_v6").length > 3.5 * 1024 * 1024);
    assert(C.App.toastText.includes("3.5 MB"), "oversize save warns");
    assert(C.App.toastText.includes("备份") && C.App.toastText.includes("Markdown"));
    assert.equal(C.App.toastTone, "warn");
  } finally {
    if (oldRaw === undefined) storage.delete("fd_sim_save_v6");
    else storage.set("fd_sim_save_v6", oldRaw);
    C.App.toastText = "";
    C.App.toastTone = "";
    if (previousDocument === undefined) delete context.document;
    else context.document = previousDocument;
  }

  console.log("历史归档、目录同步与存档体积提示回归通过");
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
    assert(E.submitContractOffer(psg).ok || psg.negotiation?.field === "medical");
    if (psg.negotiation?.field === "medical") assert(E.acceptMedicalDiscount(psg).ok);
    assert.equal(psg.trust, 53, "oil_tycoon rewards signing >=84 star");
  }

  // 精明美资：反感 30+ 高薪长约，奖励年轻引援与 FFP 违规重罚
  const bha = E.newGame("eng_south_gulls");
  assert.equal(E.ownerArchetypeId(bha), "smart_us");
  const vet = bha.squad.find((p) => p.age >= 30) || Object.assign(bha.squad[0], { age: 31 });
  vet.age = 31;
  bha.trust = 60;
  assert(E.startRenewal(bha, vet.player_id).ok);
  bha.negotiation.years = 4;
  bha.negotiation.wage = Math.max(150, E.demandedWage(bha, bha.negotiation) + 10);
  assert(E.submitContractOffer(bha).ok);
  assert.equal(bha.trust, 56, "smart_us penalizes 30+ high-wage long renewal");
  bha.ffpMargin = -5;
  bha.round = 12;
  bha.table.player.pts = 200;
  bha.trust = 60;
  E.runAudit(bha);
  assert(bha.audit.notes.some((n) => n.includes("精明美资") && n.includes("FFP")), "smart_us FFP audit note");

  // 传统会员制：青训提拔加信任，出售标志球员扣信任与氛围
  const bvb = E.newGame("ger_dor_yellow");
  assert.equal(E.ownerArchetypeId(bvb), "member_club");
  bvb.wageCap = 200000;
  bvb.trust = 50;
  const bvbTheme = bvb.world.theme;
  assert(E.academyAction(bvb, "first", 0).ok);
  assert.equal(bvb.trust, bvbTheme === "本土化运动" ? 56 : 53, "member_club rewards youth promotion");
  bvb.round = 3;
  const core = bvb.squad.find((p) => p.role_promise === "绝对核心") || bvb.squad[0];
  core.role_promise = "绝对核心";
  const tBeforeSale = bvb.trust, lBeforeSale = bvb.lockerRoom;
  assert(E.startListing(bvb, core.player_id).ok);
  const cashOffer = bvb.listing.offers.find((o) => o.kind === "cash");
  assert(E.acceptListing(bvb, cashOffer.id).ok);
  assert.equal(bvb.trust, tBeforeSale - 3, "member_club penalizes selling core");
  assert.equal(bvb.lockerRoom, lBeforeSale - 5, "selling core hits lockerRoom -3 and member_club -2");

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
  assert.equal(mun.aiBonusUsedRound, null, "owner intervention does not consume AI bonus");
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
  assert.equal(lev.scenarioResult.won, false, "leverage fails when FFP<0 & over cap");
  assert(!E.nextSeason(lev).ok, "completed scenario blocks nextSeason");
  assert.equal(lev.audit.eliteOffers.length, 0, "scenario hides club jump offers");

  const levWin = E.startScenario("leverage_survival");
  levWin.ffpMargin = 5;
  levWin.wageCap = E.totalWage(levWin) + 100;
  levWin.round = 12;
  levWin.table.player.pts = 200;
  E.runAudit(levWin);
  assert.equal(levWin.scenarioResult.won, true, "leverage passes when rank<=2, ffp>=0, wage<=cap");

  const mir = E.startScenario("miracle_survival");
  assert.equal(mir.round, 8);
  assert(E.isWindowOpen(mir));
  assert(mir.rank >= 18, "miracle starts in relegation zone");
  assert.equal(mir.table.player.p, 20);
  mir.round = 12;
  mir.table.player.pts = 200;
  E.runAudit(mir);
  assert.equal(mir.scenarioResult.won, true, "miracle passes when safe");

  const sel = E.startScenario("selling_club_3y");
  assert.equal(sel.board.target_max_rank, 12);
  sel.round = 12;
  sel.table.player.pts = 200;
  sel.seasonStats.sold = 80;
  sel.seasonStats.bought = 20;
  E.runAudit(sel);
  assert.equal(sel.scenarioResult, null, "3y scenario continues after S1");
  assert(E.nextSeason(sel).ok);
  assert.equal(sel.board.target_max_rank, 12, "scenario board persists across nextSeason");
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
  assert.equal(sel.scenarioResult.won, true, "3y selling club passes at >=150M cumulative net profit");
  console.log("老板原型与三大短剧本回归通过");
}

function competitionsAndWindowSlice2() {
  // 1) 欧战/杯赛：目标<=4 为欧冠，其余为欧联；赢球实时发奖金并记录夺冠成就。
  const ucl = E.newGame("fra_par_crown");
  assert.equal(ucl.cupRun.name, "欧冠");
  const uel = E.newGame("eng_south_gulls");
  assert.equal(uel.cupRun.name, "欧联");
  const cashBeforeCup = ucl.cash;
  const ffpBeforeCup = ucl.ffpMargin;
  E.setRng(() => 0.99);
  for (const r of [6, 7, 9, 10, 11]) {
    ucl.round = r;
    ucl.squad.forEach((p) => (p.ability = Math.max(p.ability, 90)));
    const node = E.tickCupRound(ucl);
    assert(node, "cup node runs at T" + r);
    if (ucl.cupRun.eliminated) break;
  }
  assert(ucl.cupRun.earnedM > 0, "winning cup round pays real prize money");
  assert.equal(
    ucl.cash,
    Math.round((cashBeforeCup + ucl.cupRun.earnedM) * 10) / 10,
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
  assert(!E.resolveDeadlineLine(dl, hijack.id, true).ok, "line cannot resolve twice");
  const bid = dl.deadlineBoard.lines.find((l) => l.id === "bid");
  if (bid) {
    const cBefore = dl.cash;
    assert(E.resolveDeadlineLine(dl, bid.id, true).ok);
    assert.equal(dl.deadlineBoard.hoursLeft, 2);
    assert(dl.cash > cBefore);
  }
  const blind = dl.deadlineBoard.lines.find((l) => l.id === "blindbox");
  assert(E.resolveDeadlineLine(dl, blind.id, false).ok);
  assert.equal(dl.deadlineBoard.hoursLeft, bid ? 0 : 2);

  // 3) T08 博斯曼免签：耗 1 AP + 签字费，下季免转会费报道；满 30 人顺延不丢人。
  const bos = E.newGame("ger_dor_yellow");
  bos.round = 8;
  bos.cash = 100;
  E.beginRound(bos);
  assert.equal(bos.bosmanTargets.length, 3);
  const bt = bos.bosmanTargets[0];
  const cashB = bos.cash, apB = bos.ap;
  assert(E.signBosmanTarget(bos, bt.id).ok);
  assert.equal(bos.ap, apB - 1);
  assert.equal(bos.cash, Math.round((cashB - bt.signingBonusM) * 10) / 10);
  assert.equal(bos.pendingBosman.length, 1);
  assert(!E.signBosmanTarget(bos, bt.id).ok, "cannot double-sign bosman target");
  bos.round = 12;
  bos.trust = 80;
  bos.table.player.pts = 200;
  E.runAudit(bos);
  assert(E.nextSeason(bos).ok);
  assert(bos.squad.some((p) => p.player_id === bt.id), "bosman player arrives next season");
  assert.equal(bos.pendingBosman.length, 0);

  // 满 30 人顺延
  const bosFull = E.newGame("ger_dor_yellow");
  bosFull.round = 8;
  bosFull.cash = 100;
  E.beginRound(bosFull);
  while (bosFull.squad.length < 30)
    bosFull.squad.push({ ...bosFull.squad[0], player_id: "fill_" + bosFull.squad.length });
  bosFull.squad.forEach((p) => (p.contract_years = 3));
  assert(E.signBosmanTarget(bosFull, bosFull.bosmanTargets[0].id).ok);
  bosFull.round = 12;
  bosFull.trust = 80;
  bosFull.table.player.pts = 200;
  E.runAudit(bosFull);
  assert(E.nextSeason(bosFull).ok);
  assert.equal(bosFull.pendingBosman.length, 1, "full squad defers bosman arrival");

  // 4) 旧存档兼容：无 cupRun/bosman 字段自动补齐
  const old = E.newGame("eng_man_red");
  delete old.cupRun;
  delete old.pendingBosman;
  delete old.bosmanTargets;
  E.ensureStateV11(old);
  assert(old.cupRun && Array.isArray(old.pendingBosman) && Array.isArray(old.bosmanTargets));
  console.log("欧战奖金树、截止日情报板与博斯曼免签回归通过");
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
  assert(!E.launchCanaryTrap(s).ok, "cannot launch two canary traps concurrently");
  s.round += 1;
  E.tickEspionageRound(s);
  assert.equal(s.espionage.caughtRole, "cfo", "canary catches exact mole on next round");
  const cashBefore = s.cash, ffpBefore = s.ffpMargin;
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
  assert.equal(s2.espionage.caughtRole, null, "innocent suspects are not falsely accused");
  assert.equal(s2.espionage.canary, null);

  // 4) 跨季清理过期线索与未收网诱饵
  s2.espionage.leakActive = true;
  s2.espionage.suspects = ["pr", "cfo"];
  s2.espionage.clueText = "旧线索";
  s2.espionage.canary = { roleA: "pr", roleB: "cfo", baitA: "A", baitB: "B", resolveTurn: 999 };
  s2.season += 1;
  E.ensureEspionage(s2);
  assert.equal(s2.espionage.leakActive, false, "stale leak clue clears on new season");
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
    results: [{ round: 1, home: true, opponent: "测试", gf: 3, ga: 0, result: "W" }],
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
    results: [{ round: 38, home: true, opponent: "摩纳哥", gf: 2, ga: 1, result: "W" }],
  });
  assert(rep && rep.moments.length === 3);
  assert(rep.bossLine.includes("石油老板"));
  s.round = 9;
  assert.equal(
    E.buildVipBoxReport(s, { round: 9, results: [{ round: 21, gf: 1, ga: 0, result: "W" }] }),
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
  events();
  evolution();
  await memory();
  await memoryArchive();
  await ai();
  console.log("生涯回归通过");
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
