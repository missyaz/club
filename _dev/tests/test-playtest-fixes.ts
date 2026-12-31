// 玩家实机体验修复回归测试：覆盖 HTTP 存档降级、玩法漏洞修复、跨队文案与 UI 穿帮回归
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

function makeContext(extra: Record<string, any> = {}) {
  const storage = new Map<string, string>();
  const ctx: any = {
    console,
    crypto: globalThis.crypto,
    setTimeout,
    clearTimeout,
    localStorage: {
      getItem: (k: string) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k: string, v: string) => storage.set(k, String(v)),
      removeItem: (k: string) => storage.delete(k),
    },
    ...extra,
  };
  vm.createContext(ctx);
  const patched = script.replace(
    "function boot() {",
    "globalThis.__TEST__ = { remember, decodeBundle, collectMemory, bootStorage, flushJournal, " +
      "GameStorage, App, careers, snapshot, journalState, hasPersistentStorage, journalStatus, " +
      "CLUB_STYLE, domesticGoals, removePlayer, tickAtmosphereAfterMatch, renderNegotiationModal, " +
      "renderHireModal, renderStaffTab, renderTopHeader, renderTransferTab, renderFinanceTab, " +
      "renderAuditScreen, renderGame, renderLobbySettingsModal, readableMemorySummary }; function boot() {",
  );
  vm.runInContext(patched, ctx);
  return { ctx, E: ctx.FD_ENGINE, T: ctx.__TEST__, storage };
}

function makeFakeIndexedDB() {
  const stores = new Map<string, Map<string, any>>();
  return {
    open(name: string) {
      const req: any = {};
      queueMicrotask(() => {
        if (!stores.has(name)) stores.set(name, new Map());
        const map = stores.get(name)!;
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => {},
          transaction: () => {
            const tx: any = {};
            const done = () => queueMicrotask(() => tx.oncomplete?.());
            return {
              set oncomplete(fn: any) {
                tx.oncomplete = fn;
              },
              set onerror(fn: any) {
                tx.onerror = fn;
              },
              objectStore: () => ({
                put: (val: any, key: string) => {
                  map.set(key, structuredClone(val));
                  done();
                },
                delete: (key: string) => {
                  map.delete(key);
                  done();
                },
                getAll: () => {
                  const r: any = {};
                  queueMicrotask(() => {
                    r.result = Array.from(map.values()).map((v) =>
                      structuredClone(v),
                    );
                    r.onsuccess?.();
                  });
                  return r;
                },
              }),
            };
          },
        };
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

async function run() {
  // 1) HTTP 降级持久化：无 OPFS → IndexedDB 自动保存/重加载/删除
  {
    const fakeIdb = makeFakeIndexedDB();
    const { E, T } = makeContext({ navigator: {}, indexedDB: fakeIdb });
    await T.bootStorage();
    assert.equal(
      T.hasPersistentStorage(),
      true,
      "无 OPFS 时应自动降级至 IndexedDB",
    );
    const s = E.newGame("eng_man_red");
    s.cash = 188.5;
    T.GameStorage.save(s);
    await T.flushJournal(s);
    assert.equal(T.journalStatus(s), "已保存");
    assert.ok(!T.journalStatus(s).includes("getDirectory"));

    // 模拟刷新页面后重新启动存储
    const { T: T2 } = makeContext({ navigator: {}, indexedDB: fakeIdb });
    await T2.bootStorage();
    const restored = T2.GameStorage.load();
    assert.ok(restored, "刷新后应从 IndexedDB 恢复存档");
    assert.equal(restored.clubId, "eng_man_red");
    assert.equal(restored.cash, 188.5);
    await T2.GameStorage.clear();

    const { T: T3 } = makeContext({ navigator: {}, indexedDB: fakeIdb });
    await T3.bootStorage();
    assert.equal(T3.GameStorage.load(), undefined, "清空存档后刷新不应残留");
  }

  // 2) HTTP 二级降级：无 OPFS 且无 IndexedDB → localStorage
  {
    const sharedLs = new Map<string, string>();
    const lsApi = {
      getItem: (k: string) => (sharedLs.has(k) ? sharedLs.get(k) : null),
      setItem: (k: string, v: string) => sharedLs.set(k, String(v)),
      removeItem: (k: string) => sharedLs.delete(k),
    };
    const { E, T } = makeContext({ navigator: {}, localStorage: lsApi });
    await T.bootStorage();
    assert.equal(
      T.hasPersistentStorage(),
      true,
      "无 IDB 时应降级至 localStorage",
    );
    const s = E.newGame("esp_mad_white");
    s.cash = 77.7;
    T.GameStorage.save(s);
    await T.flushJournal(s);

    const { T: T2 } = makeContext({ navigator: {}, localStorage: lsApi });
    await T2.bootStorage();
    assert.equal(T2.GameStorage.load()?.cash, 77.7);
  }

  // 两个分支的 localStorage 整档与 IndexedDB 同时存在时，逐档沿用原位置。
  {
    const values = new Map<string, string>();
    const ls = {
      get length() {
        return values.size;
      },
      key: (i: number) => [...values.keys()][i],
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };
    const idb = makeFakeIndexedDB();
    const { E, T } = makeContext({
      navigator: {},
      localStorage: ls,
      indexedDB: idb,
    });
    const old = E.newGame("eng_man_red");
    old.cash = 42;
    const key = "fd_sim_clubsave_" + old.world.id;
    values.set(key, JSON.stringify(T.snapshot(old)));
    await T.bootStorage();
    const restored = T.GameStorage.load();
    assert.equal(restored.cash, 42);
    restored.cash = 43;
    await T.flushJournal(restored);
    assert.equal(
      JSON.parse(JSON.parse(values.get(key)).files["save.json"]).cash,
      43,
    );
    const next = E.newGame("esp_mad_white");
    next.cash = 88;
    T.GameStorage.save(next);
    await T.flushJournal(next);
    const { T: reload } = makeContext({
      navigator: {},
      localStorage: ls,
      indexedDB: idb,
    });
    await reload.bootStorage();
    assert.equal(reload.careers.size, 2);
    assert.equal(reload.GameStorage.load().cash, 88);
    await reload.GameStorage.clear();
    assert(values.has(key), "删除 IDB 档不能影响原 localStorage 档");
    // 模拟只够写入精简副本的浏览器，原文仍应可完整导出，旧里程碑不能丢。
    const milestone = T.remember(restored, "往季夺冠", null, "比赛", undefined, true);
    const early = T.remember(restored, "早期赛段", null, "比赛");
    for (let i = 0; i < 3000; i++) {
      T.remember(restored, "普通战报 " + i, null, "比赛");
    }
    const write = ls.setItem;
    ls.setItem = (name, data) => {
      if (data.includes(early.text)) {
        throw Object.assign(Error("full"), { name: "QuotaExceededError" });
      }
      return write(name, data);
    };
    await T.flushJournal(restored);
    const limited = T.decodeBundle(JSON.parse(values.get(key)));
    const saved = T.collectMemory(limited).memory;
    assert(saved.some(f => f.id === milestone.id));
    assert(!saved.some(f => f.id === early.id));
    assert.equal(saved.filter(f => f.text.startsWith("普通战报 ")).length, 3000);
    assert(T.snapshot(restored).files["memory.md"].includes(early.text));
    // 配额已满仍要恢复旧档，写入失败保留上次成功的快照。
    ls.setItem = () => {
      throw Object.assign(Error("full"), { name: "QuotaExceededError" });
    };
    const { T: full } = makeContext({ navigator: {}, localStorage: ls });
    await full.bootStorage();
    assert.equal(full.GameStorage.load().cash, 43);
    full.GameStorage.load().cash = 44;
    await assert.rejects(
      full.flushJournal(full.GameStorage.load()),
      /空间不足/,
    );
    assert.equal(
      JSON.parse(JSON.parse(values.get(key)).files["save.json"]).cash,
      43,
    );
  }

  // 3) 全部本地存储不可用时：提示干净，不暴露原始 JS 错误
  {
    const brokenLs = {
      getItem: () => {
        throw Error("blocked");
      },
      setItem: () => {
        throw Error("blocked");
      },
      removeItem: () => {
        throw Error("blocked");
      },
    };
    const { E, T } = makeContext({ navigator: {}, localStorage: brokenLs });
    await T.bootStorage();
    assert.equal(T.hasPersistentStorage(), false);
    const s = E.newGame("eng_man_red");
    assert.equal(T.journalStatus(s), "仅本次会话，请下载整档");
  }

  const { E, T } = makeContext();

  // 4) 同窗刚转会加盟的新援禁止二次永久出售/互换，但可外租；下个转会窗恢复正常出售
  {
    E.setRng(() => 0.5);
    const s = E.newGame("club_602");
    s.round = 3;
    s.cash = 300;
    s.wageCap = 10000;
    E.beginRound(s);
    const target = E.availableTargets(s).find(
      (t) =>
        !t.isFreeAgent &&
        !t.hidden_injury_risk &&
        E.transferWillingness(s, t).allowed,
    );
    assert.ok(target, "应存在可签目标");
    assert.ok(E.startNegotiation(s, target.player_id).ok);
    const neg = s.negotiation;
    assert.ok(E.setNegotiationField(s, "fixedFee", neg.lockedAskFee).ok);
    assert.ok(E.submitClubOffer(s).ok);
    assert.ok(
      E.setNegotiationField(s, "wage", E.demandedWage(s, neg) * 1.2).ok,
    );
    let signed = E.submitContractOffer(s);
    assert.ok(signed.ok, signed.message);
    if (s.negotiation?.field === "last_call") {
      signed = E.resolveLastCall(s, "match");
      assert.ok(signed.ok, signed.message);
    }
    if (s.negotiation?.field === "medical") {
      signed = E.acceptMedicalDiscount(s);
      assert.ok(signed.ok, signed.message);
    }
    const p = s.squad.find((x) => x.player_id === target.player_id);
    assert.ok(p && p.cost > 0);
    assert.equal(E.isSameWindowTransferred(s, p), true);
    assert.equal(E.startListing(s, p.player_id).ok, false, "同窗刚转会球员禁止二次永久出售");
    assert.equal(E.setTransferStatus(s, p.player_id, "listed").ok, false, "同窗刚转会球员禁止挂牌出售");
    assert.equal(E.setTransferStatus(s, p.player_id, "loan").ok, true, "同窗刚转会球员可标记挂牌外租");
    assert.ok(!E.swapCandidates(s).some((x) => x.player_id === p.player_id), "同窗刚转会球员禁止互换");
    assert.ok(!E.getSellablePlayers(s, false).some((x) => x.player_id === p.player_id));
    assert.equal(E.canLoanOut(s, p).ok, true, "同窗刚转会球员允许外租");
    const loanCopy = JSON.parse(JSON.stringify(s));
    assert.equal(E.loanOutPlayer(loanCopy, p.player_id).ok, true, "同窗刚转会球员可直接外租离队");
    // 推进至冬窗（新转会窗）后恢复可正常出售
    s.round = 8;
    assert.equal(E.isSameWindowTransferred(s, p), false);
    assert.equal(E.startListing(s, p.player_id).ok, true, "下一转会窗允许正常挂牌出售");
    E.setRng(Math.random);
  }

  // 5) 阶段一超预算首付提前拦截且不扣耐心
  {
    const s = E.newGame("ger_dor_yellow");
    s.round = 3;
    s.cash = 10;
    E.beginRound(s);
    const target = E.availableTargets(s).find(
      (t) =>
        !t.isFreeAgent &&
        t.asking_fee_m > 25 &&
        E.transferWillingness(s, t).allowed,
    );
    assert.ok(target);
    assert.ok(E.startNegotiation(s, target.player_id).ok);
    const beforePatience = s.negotiation.clubPatience;
    E.setNegotiationField(s, "fixedFee", 40);
    const res = E.submitClubOffer(s);
    assert.equal(res.ok, false);
    assert.match(res.message, /可用预算不足首付/);
    assert.equal(
      s.negotiation.clubPatience,
      beforePatience,
      "预算不足拦截不应扣除对方耐心",
    );
  }

  // 6) 截止日幽灵出售卡同步失效
  {
    const s = E.newGame("eng_south_gulls");
    s.round = 8;
    E.generateDeadlineBoard(s);
    const bidLine = s.deadlineBoard.lines.find((l) => l.kind === "bid");
    assert.ok(bidLine && bidLine.status === "open");
    T.removePlayer(s, bidLine.playerId, 30);
    assert.equal(bidLine.status, "expired");
  }

  // 7) domesticGoals 严禁门将进球
  {
    const side = {
      players: [
        { position: "门将", name: "GK1" },
        { position: "中卫", name: "CB1" },
        { position: "中场", name: "CM1" },
        { position: "门将", name: "GK2" },
        { position: "前锋", name: "ST1" },
      ],
      lineup: ["gk1", "cb1", "cm1", "gk2", "st1"],
    };
    let seed = 1;
    const rng = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const out = T.domesticGoals(side, 80, rng);
    assert.ok(
      out.scorers.every((x) => x.goal !== "gk1" && x.goal !== "gk2"),
      "门将不得出现在进球者列表中",
    );
  }

  // 8) 俱乐部简称无硬截断残缺
  {
    const badShorts = [
      "VfB斯",
      "TSG霍",
      "桑德兰A",
      "PSV埃",
      "莱比锡R",
      "布伦特福",
      "阿斯顿维",
      "马德里竞",
      "拜仁慕尼",
      "托特纳姆",
      "诺丁汉森",
    ];
    for (const [id, st] of Object.entries<any>(T.CLUB_STYLE)) {
      assert.ok(
        !badShorts.includes(st.short),
        `${id} 仍存在残缺简称: ${st.short}`,
      );
    }
  }

  // 9) 跨队文案（会员制弹劾 / 沙特报价 / 球迷负多胜少 / 伤病来源 / 派系）
  {
    const bha = E.newGame("eng_south_gulls");
    bha.director.fans = 20;
    assert.ok(!E.fanMoodMeta(bha).tip.includes("会员制"));
    const bvb = E.newGame("ger_dor_yellow");
    bvb.director.fans = 20;
    assert.ok(E.fanMoodMeta(bvb).tip.includes("会员制"));

    const ars = E.newGame("club_602");
    ars.rank = 1;
    ars.fanFeed = [];
    T.tickAtmosphereAfterMatch(ars, {
      round: 11,
      w: 2,
      d: 0,
      l: 4,
      pts: 6,
      results: [
        { result: "L" },
        { result: "L" },
        { result: "W" },
        { result: "L" },
        { result: "W" },
        { result: "L" },
      ],
    });
    assert.ok(
      !ars.fanFeed[0].text.includes("稳定压住节奏就是胜利"),
      "2胜4负不应输出稳定压住节奏就是胜利",
    );

    // 派系标签不再使用本土青训派/高薪外援派
    for (const p of bha.squad) {
      const f = E.faction(bha, p);
      assert.ok(["主帅嫡系", "青训实干派", "高薪大牌派"].includes(f), f);
    }

    // 非沙特买家不标「沙特报价」
    bha.round = 3;
    const sellP = bha.squad.find((p) => !p.incoming);
    assert.ok(E.startListing(bha, sellP.player_id).ok);
    for (const o of bha.listing.offers) {
      if (!String(o.buyer).includes("沙特")) {
        assert.ok(
          !String(o.label).includes("沙特"),
          `非沙特买家 ${o.buyer} 不应标沙特报价`,
        );
      }
    }

    // 皇马姆巴佩季前巡回伤病不标「压价赌来的」
    const rm = E.newGame("esp_mad_white");
    const ev28 = E.EVENTS_DATA.find((e) => e.no === 28);
    const mbappe =
      rm.squad.find((p) => p.name.includes("姆巴佩")) || rm.squad[0];
    const built = ev28.build(rm, {
      pid: mbappe.player_id,
      playerName: mbappe.name,
      source: "tour",
    });
    assert.ok(!built.text.includes("压价赌来的"), built.text);
  }

  // 10) UI 渲染回归（薪资帽占比、负号格式、无 staff.json/unhappy_star、剧本终局 CTA、T12 算式与编号、未开赛积分榜）
  {
    const s = E.newGame("eng_man_red");
    s.round = 3;
    s.wageCap = 1000;
    const p = s.squad[0];
    assert.ok(E.startRenewal(s, p.player_id).ok);
    const negHtml = T.renderNegotiationModal(s);
    assert.ok(!negHtml.includes("€-"), "薪资空间负号应写在欧元符号前");
    assert.ok(!negHtml.includes("（0.0%）"), "签约后薪资帽检查不得显示 0.0%");
    s.negotiation = null;

    // 工程字段不泄漏
    T.App.state = s;
    T.App.tab = "staff";
    assert.ok(!T.renderTopHeader(s).includes("staff.json"));
    assert.ok(!T.renderStaffTab(s).includes("staff.json"));
    assert.ok(!T.renderHireModal(s).includes("staff.json"));
    T.App.tab = "transfer";
    T.App.transferSub = "squad";
    assert.ok(!T.renderTransferTab(s).includes("unhappy_star"));

    // 未开赛积分榜不显示第20名与换帅警戒线
    T.App.tab = "finance";
    T.App.financeSub = "table";
    const tableHtml = T.renderFinanceTab(s);
    assert.ok(tableHtml.includes("联赛尚未开赛"));
    assert.ok(!tableHtml.includes("换帅警戒线（目标"));

    // 大厅设置包含副标题说明
    const lobbySetHtml = T.renderLobbySettingsModal();
    assert.ok(lobbySetHtml.includes("球探估算区间"));

    // 剧本终局底部主按钮直接返回大厅
    const sc = E.startScenario("miracle_survival");
    sc.round = 12;
    for (const r of Object.values<any>(sc.table)) r.pts = 10;
    sc.table.player.pts = 55;
    E.runAudit(sc);
    assert.ok(sc.scenarioResult?.won);
    T.App.state = sc;
    T.App.tab = "inbox";
    const gameHtml = T.renderGame();
    assert.ok(gameHtml.includes("剧本通关 · 返回选队大厅"));
    assert.ok(!gameHtml.includes('data-act="next-season">进入第'));

    // T12 算式顺序与编号 ① ② ③ ④
    const auditHtml = T.renderAuditScreen(sc);
    assert.ok(auditHtml.includes("年度工资结算（薪资帽营收额度 − 年薪）"));
    const i1 = auditHtml.indexOf("① 留任加薪");
    const i3 = auditHtml.indexOf("③ 生成《欧洲足球报》");
    const i4 = auditHtml.indexOf("④ 返回选队重开新档");
    assert.ok(
      i1 > 0 && i3 > i1 && i4 > i3,
      "T12 选项编号应按 ① ② ③ ④ 顺序排列",
    );
  }

  console.log("玩家实机体验修复全项回归通过");
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
