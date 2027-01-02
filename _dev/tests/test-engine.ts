/* ============================================================
 * 足球总监模拟器 v1.1 · 全面自动化回归测试
 * 运行：node _dev/tests/test-engine.ts
 * ============================================================ */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const ROOT = path.resolve(__dirname, "../..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

const m = html.match(/<script>([\s\S]*?)<\/script>/);
assert(m, "index.html must contain inline <script>");

// 检查 HTML/JS 中不包含易变豆腐块的特殊符号 ✦ / ✕ / ⚙
assert(
  !html.includes("✦") && !html.includes("✕") && !html.includes("⚙"),
  "Zero fragile special Unicode symbols in index.html",
);

const store = {};
const sandbox: import("node:vm").Context = {
  console,
  Math,
  Date,
  JSON,
  Number,
  String,
  Array,
  Object,
  Boolean,
  Set,
  Map,
  RegExp,
  Error,
  parseFloat,
  parseInt,
  isNaN,
  setTimeout: () => 0,
  clearTimeout: () => {},
  localStorage: {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => {
      store[k] = String(v);
    },
    removeItem: (k) => {
      delete store[k];
    },
  },
  globalThis: null,
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(m[1], sandbox, { filename: "index.html" });

const Engine = sandbox.FD_ENGINE;
const AI = sandbox.FD_AI;
assert(Engine && AI, "FD_ENGINE & FD_AI exported");

function advanceFixture(s) {
  if (s.round === 2 && !s.director.tour) {
    Engine.selectTour(s, 0);
    Engine.settleTour(s, false);
  }
  return Engine.advanceRound(s);
}
function makeRng(seed) {
  let x = seed >>> 0;
  return () => {
    x = (1664525 * x + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

let passed = 0;
async function test(name, fn) {
  Engine.setRng(makeRng(20261223));
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

(async function main() {
  console.log("Running Football Director Simulator v1.1 Tests...");

  await test("T2 requires a tour decision after retaining the coach", () => {
    const s = Engine.newGame("eng_south_gulls");
    assert(
      s.sponsor && s.sponsor.isExisting,
      "S1 starts with existing sponsor",
    );
    assert.strictEqual(s.ap, 2, "Starts with 2 AP");
    const r1 = Engine.advanceRound(s);
    assert(
      r1.ok && s.round === 2,
      "T1 advances immediately without mandatory sponsor lock",
    );
    s.inboxEvents = [];
    assert(!Engine.advanceRound(s).ok);
    assert(Engine.selectTour(s, 0).ok);
    assert(Engine.settleTour(s, false).ok);
    assert(!Engine.settleTour(s, false).ok);
    const r2 = Engine.advanceRound(s);
    assert(r2.ok && s.round === 3, "T2 advances after the tour");
  });

  await test("Condition-weighted Director yields 0, 1, and 2 events across seasons with real player names", () => {
    const counts = new Set();
    let realNameFound = false;
    for (let seed = 1; seed <= 12; seed++) {
      Engine.setRng(makeRng(seed * 7919));
      const s = Engine.newGame("eng_south_gulls"); // calm club
      const names = s.squad.map((p) => p.name);
      for (let i = 0; i < 11 && s.round < 12 && !s.gameOver; i++) {
        if (s.round >= 2) counts.add(s.lastRoundEventCount);
        for (const ev of s.inboxEvents) {
          assert(
            !/\{[a-zA-Z0-9_]+\}/.test(ev.text),
            `no unresolved slots in ${ev.eventId}: ${ev.text}`,
          );
          if (names.some((nm) => ev.text.includes(nm))) realNameFound = true;
        }
        while (s.inboxEvents.length > 0) {
          const ev = s.inboxEvents[0];
          let done = false;
          for (let idx = 0; idx < ev.options.length; idx++) {
            if (Engine.resolveEvent(s, ev.uid, idx).ok) {
              done = true;
              break;
            }
          }
          assert(done, `resolved ${ev.eventId}`);
        }
        if (!s.coach) Engine.hireInterim(s);
        assert(advanceFixture(s).ok);
      }
    }
    assert(
      counts.has(0) && counts.has(1) && counts.has(2),
      `expected 0, 1, and 2 event rounds, got: ${[...counts]}`,
    );
    assert(
      realNameFound,
      "event text dynamically substituted real squad player names",
    );
  });

  await test("2 AP Director actions: regional scout wonderkid, talk, media buffs, board report", () => {
    const s = Engine.newGame("eng_man_red");
    assert.strictEqual(s.ap, 2);

    // 1 AP: 定向球探挖宝南美
    const sc = Engine.apScoutRegion(s, "south_america");
    assert(sc.ok && s.ap === 1 && s.pendingScoutTrips.length === 1);

    // 1 AP: 约谈球员试探续约
    const pid = s.squad[0].player_id;
    const tk = Engine.apTalkPlayer(s, pid, "probe");
    assert(tk.ok && s.ap === 0 && s.playerRenewalDiscount[pid] === 0.08);

    // 0 AP 时第 3 次操作被拒绝
    const fail = Engine.apTalkCoach(s, "soothe");
    assert(!fail.ok && fail.message.includes("AP"));

    // 推进到 T2：AP 刷新回 2，且南美球探发掘的真实新目标上架转会市场！
    advanceFixture(s);
    assert.strictEqual(s.ap, 2, "AP refreshed to 2 on next round");
    assert.strictEqual(
      s.dynamicTargets.length,
      1,
      "new regional wonderkid generated in market",
    );
    const gem = s.dynamicTargets[0];
    assert(s.market[gem.player_id] && gem.scoutRegion === "南美淘金");

    // 媒体造势 & 董事会汇报
    const m1 = Engine.apMediaOp(s, "pressure_buy");
    assert(m1.ok && s.mediaBuffs.buyDiscount === 0.1);
    const b1 = Engine.apBoardReport(s, "cash");
    assert(b1.ok, `H1 board report succeeded: ${b1.message}`);
    // 推进到 T3 验证上半程限 1 次
    s.inboxEvents = [];
    advanceFixture(s);
    assert(
      !Engine.apBoardReport(s, "ffp").ok,
      "H1 board report blocked after already used",
    );
    // 动态发掘的新目标可进入谈判且享受 -10% 舆论压价
    const origFee = gem.asking_fee_m;
    const startBuy = Engine.startNegotiation(s, gem.player_id);
    assert(
      startBuy.ok && s.negotiation.lockedAskFee < origFee,
      "media pressure lowered asking fee by 10%",
    );
    Engine.cancelNegotiation(s);
  });

  await test("4 Delayed Butterfly-Effect Flag Chains detonate after delay turns", () => {
    const flagIds = [
      "injury_bomb",
      "unhappy_star",
      "media_leak_backfire",
      "kickback_audit",
    ];
    for (const fid of flagIds) {
      Engine.setRng(() => 0.1); // 确保概率引爆
      const s = Engine.newGame("eng_man_red");
      Engine.addDelayedFlag(s, fid, 2, 0.9, {
        pid: s.squad[0].player_id,
        playerName: s.squad[0].name,
        signingName: "测试新援",
        fee: 55,
      });
      assert.strictEqual(s.delayedFlags.length, 1);

      // T1 -> T2 (absTurn=2, triggerAfterTurn=3 -> 尚未引爆)
      advanceFixture(s);
      assert(
        !s.inboxEvents.some((e) => e.eventId === "flag_" + fid),
        `${fid} stays dormant before triggerAfterTurn`,
      );
      s.inboxEvents = [];

      // T2 -> T3 (absTurn=3 >= triggerAfterTurn -> 引爆!)
      advanceFixture(s);
      const detonated = s.inboxEvents.find((e) => e.eventId === "flag_" + fid);
      assert(
        detonated && detonated.isFlag,
        `${fid} detonated into flag_${fid}`,
      );
      assert(
        !/\{[a-zA-Z0-9_]+\}/.test(detonated.text),
        "no raw placeholders in flag event",
      );
      const res = Engine.resolveEvent(s, detonated.uid, 0);
      assert(res.ok, `flag_${fid} resolved cleanly`);
      if (fid === "injury_bomb") {
        assert.strictEqual(
          s.squad[0].injuredRounds,
          2,
          "injury_bomb sidelines player for 2 match segments",
        );
      }
    }
  });

  await test("Renewal at max role hides raise-role hint & uses fuzzy feedback without leaking exact wage", () => {
    const s = Engine.newGame("eng_man_red");
    // 曼联能力最高的布鲁诺·费尔南德斯默认定位已是「绝对核心」
    assert(Engine.startRenewal(s, s.squad[0].player_id).ok);
    assert.strictEqual(s.negotiation.role, "绝对核心");
    Engine.setNegotiationField(s, "wage", 150); // 低于期望
    const r = Engine.submitContractOffer(s);
    assert(!r.ok);
    assert(
      !s.negotiation.lastQuote.includes("提高队内定位"),
      `should NOT suggest raising role at max tier: ${s.negotiation.lastQuote}`,
    );
    assert(
      !r.message.includes("€") &&
        /差距较大|还差一点诚意|非常接近底线/.test(r.message),
      `fuzzy feedback without exact price leak: ${r.message}`,
    );
  });

  await test("All 31 legacy events build without placeholders and resolve every option", () => {
    assert.strictEqual(Engine.EVENTS_DATA.length, 300);
    const events = Engine.EVENTS_DATA.slice(0, 31);
    assert.strictEqual(
      events.length,
      31,
      "exactly 31 events (15 classic + 12 random + 4 flag)",
    );
    for (const ev of events) {
      for (let optIdx = 0; optIdx < ev.options.length; optIdx++) {
        for (const rngVal of [0.05, 0.95]) {
          Engine.setRng(() => rngVal);
          const s = Engine.newGame("eng_man_red");
          Engine.chooseSponsor(s, "risky");
          s.sponsor.collapseAt = 8;
          s.cash = 120;
          s.ffpMargin = 5;
          s.round = ev.rounds[0];
          s.rank = 12;
          s.streak.lossStreak = 3;
          s.lockerRoom = 45;
          s.squad[0].contract_years = 1;
          s.squad[0].age = 34;
          const payload = {
            pid: s.squad[0].player_id,
            playerName: s.squad[0].name,
            signingName: "测试新援",
            fee: 50,
          };
          const built = ev.build(s, payload);
          assert(
            built && built.text && !/\{[a-zA-Z0-9_]+\}/.test(built.text),
            `event ${ev.id} builds cleanly without slots`,
          );
          const args = built.args || {};
          const options = ev.options.map((o) => ({
            label: typeof o.label === "function" ? o.label(s, args) : o.label,
            hint: typeof o.hint === "function" ? o.hint(s, args) : o.hint,
          }));
          for (const option of options) {
            assert(
              option.label &&
                !/\{[a-zA-Z0-9_]+\}/.test(option.label) &&
                !option.label.includes("undefined"),
              `event ${ev.id} option label renders cleanly`,
            );
            assert(
              typeof option.hint === "string" &&
                !/\{[a-zA-Z0-9_]+\}/.test(option.hint) &&
                !option.hint.includes("undefined"),
              `event ${ev.id} option hint renders cleanly`,
            );
          }
          s.inboxEvents = [
            {
              uid: "t_" + ev.id,
              eventId: ev.id,
              no: ev.no,
              tag: ev.tag,
              title: ev.title,
              text: built.text,
              args,
              options,
            },
          ];
          const res = Engine.resolveEvent(s, "t_" + ev.id, optIdx);
          assert(
            res.ok && res.message && !res.message.includes("undefined"),
            `event ${ev.id} opt ${optIdx}: ${res.message}`,
          );
        }
      }
    }
  });

  await test("Real database powers six squads, staff and all eight market targets", () => {
    const fixtures = [
      [
        "eng_man_red",
        26,
        "毛里西奥·波切蒂诺",
        4054,
        "赫拉尔多·古兹曼",
        67040584,
        "布鲁诺·费尔南德斯",
        3389.9,
        3609.9,
        220,
      ],
      [
        "eng_south_gulls",
        29,
        "法比安·许尔策勒",
        92016245,
        "蒂姆·凯",
        28095475,
        "三笘薰",
        1458.6,
        1728.6,
        270,
      ],
      [
        "esp_mad_white",
        26,
        "何塞·穆里尼奥",
        4211733,
        "朱尼·卡拉法特",
        67217282,
        "基利安·姆巴佩",
        5514.5,
        5894.5,
        380,
      ],
      [
        "ita_mil_inter",
        23,
        "克里斯蒂安·基伏",
        7100168,
        "达尼埃莱·贝尔纳扎尼",
        6100561,
        "劳塔罗·马丁内斯",
        2347.6,
        2457.6,
        110,
      ],
      [
        "ger_dor_yellow",
        27,
        "尼科·科瓦奇",
        8679,
        "洛朗·布塞尔",
        85013938,
        "格雷戈·科贝尔",
        2045.3,
        2325.3,
        280,
      ],
      [
        "fra_par_crown",
        23,
        "路易斯·恩里克",
        1122,
        "拉杜安·阿蒂尔",
        2000591234,
        "奥斯曼·登贝莱",
        3721,
        4571,
        850,
      ],
    ];
    for (const [
      clubId,
      count,
      coach,
      coachUid,
      chiefScout,
      chiefUid,
      firstPlayer,
      wage,
      cap,
      room,
    ] of fixtures) {
      const s = Engine.newGame(clubId);
      assert.strictEqual(
        s.squad.length,
        count,
        `${clubId} imported squad size`,
      );
      const ids = s.squad.map((p) => p.player_id);
      assert.strictEqual(
        new Set(ids).size,
        count,
        `${clubId} player ids are unique`,
      );
      assert(
        ids.every((id) => typeof id === "string" && id.startsWith("real_")),
        `${clubId} player ids are real database rows`,
      );
      assert.strictEqual(
        s.squad[0].name,
        firstPlayer,
        `${clubId} top player is imported`,
      );
      assert.strictEqual(
        s.squad[0].player_id,
        `real_${s.squad[0].source_uid}`,
        `${clubId} player id traces back to UID`,
      );
      assert.strictEqual(s.coach.name, coach);
      assert.strictEqual(s.coach.source_uid, coachUid);
      assert.strictEqual(s.staff.chief_scout.name, chiefScout);
      assert.strictEqual(s.staff.chief_scout.source_uid, chiefUid);
      assert.strictEqual(Engine.totalWage(s), wage);
      assert.strictEqual(Engine.wageRoom(s), room);
      assert.strictEqual(s.wageCap, cap);
    }
    const testState = Engine.newGame("eng_man_red");
    assert.strictEqual(Object.keys(testState.market).length, 8);
    const target = (id) => Engine.getTargetDef(testState, id);
    const mkt01Fair = target("mkt_01").fair_value_m;
    assert(mkt01Fair > 15 && mkt01Fair < 40, `realistic mkt_01 fair value expected, got ${mkt01Fair}`);
    assert.strictEqual(target("mkt_01").market_value_m, mkt01Fair);
    assert(target("mkt_01").asking_fee_m > mkt01Fair && target("mkt_01").asking_fee_m < 50, `realistic mkt_01 asking fee expected, got ${target("mkt_01").asking_fee_m}`);
    assert.strictEqual(target("mkt_02").name, "安苏·法蒂");
    assert.strictEqual(target("mkt_02").desired_wage_k, 47.4);
    assert.strictEqual(target("mkt_04").name, "威利·奥尔班");
    assert.strictEqual(target("mkt_07").name, "帕特里克·希克");
    assert.strictEqual(target("mkt_08").name, "霍安·加西亚");
    // 校验全库中文化、双语检索与旧存档英文名自动迁移
    const hasZh = (n: string) => /[\u4e00-\u9fff]/.test(n);
    for (const c of Engine.CLUBS_DB.clubs) {
      assert(hasZh(c.current_coach.name), `${c.club_id} coach should be Chinese: ${c.current_coach.name}`);
      for (const p of c.core_squad) {
        assert(hasZh(p.name) && !/[A-Za-z]/.test(p.name.replace(/（虚构）|^[A-Za-z.]+(?=[\u4e00-\u9fff])/g, "")), `${c.club_id} player should be Chinese: ${p.name}`);
      }
      for (const st of Object.values<any>(c.staff)) {
        assert(hasZh(st.name), `${c.club_id} staff should be Chinese: ${st.name}`);
      }
    }
    const cnHits = Engine.searchWorldPlayers(testState, { keyword: "哈兰德" });
    const enHits = Engine.searchWorldPlayers(testState, { keyword: "haaland" });
    const noAccentHits = Engine.searchWorldPlayers(testState, { keyword: "mbappe" });
    assert(cnHits.some((h) => h.player.name.includes("哈兰德")), "Chinese search finds Haaland");
    assert(enHits.some((h) => h.player.name.includes("哈兰德")), "English search finds Haaland");
    assert(noAccentHits.some((h) => h.player.name.includes("姆巴佩")), "Accent-stripped English search finds Mbappe");
    const legacy = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, "director-legacy.json"), "utf8"),
    );
    assert.strictEqual(legacy.squad[0].name, "Bruno Fernandes");
    Engine.ensureStateV11(legacy);
    assert.strictEqual(legacy.squad[0].name, "布鲁诺·费尔南德斯");
    assert.strictEqual(legacy.coach.name, "毛里西奥·波切蒂诺");
    for (const target of Engine.CLUBS_DB.transfer_market_pool) {
      assert(
        target.market_value_m > 0 &&
          target.desired_wage_k > 0 &&
          target.source_uid > 0,
      );
    }
  });

  await test("Real-player pools are unique, newgen scouting alternates, and scouting continues after exhaustion", () => {
    const db = Engine.CLUBS_DB;
    for (const regionId of Object.keys(db.prospect_pool)) {
      const s = Engine.newGame("eng_man_red");
      const expected = db.prospect_pool[regionId].length;
      assert.strictEqual(
        Engine.scoutRegionRemaining(s, regionId),
        expected,
        `${regionId} starts with its full real pool`,
      );
      s.inboxEvents = [];
      assert(
        Engine.apScoutRegion(s, regionId).ok,
        `${regionId} newgen scouting can start`,
      );
      assert.strictEqual(
        Engine.scoutRegionRemaining(s, regionId),
        expected,
        `${regionId} pending newgen trip does not reserve a real candidate`,
      );
      assert(
        !Engine.apScoutRegion(s, regionId).ok,
        `${regionId} allows only one trip per round`,
      );
      s.inboxEvents = [];
      assert(
        advanceFixture(s).ok,
        `${regionId} newgen trip resolves next round`,
      );
      assert.strictEqual(
        s.dynamicTargets.length,
        1,
        `${regionId} returns one scouting target`,
      );
      const newgen = s.dynamicTargets[0];
      assert(
        newgen.is_newgen && String(newgen.source_uid).startsWith("ng_p_"),
        `${regionId} first trip returns a fresh generated prospect`,
      );
      assert.strictEqual(
        newgen.player_id,
        newgen.source_uid,
        `${regionId} scouted newgen keeps its ng_p player id`,
      );
      assert(
        newgen.potential_range &&
          newgen.potential_range.lo <= newgen.potential &&
          newgen.potential <= newgen.potential_range.hi,
        "newgen prospect has a talent estimate around hidden true potential",
      );
      assert(
        /^\d+–\d+$/.test(newgen.scouted_ability_range),
        "generated scout target keeps a fuzzy ability range",
      );
      assert.strictEqual(
        Engine.prospectPotentialText(newgen),
        `${newgen.potential_range.lo}–${newgen.potential_range.hi}`,
        "newgen potential renders as a range",
      );
      assert.strictEqual(
        Engine.scoutRegionRemaining(s, regionId),
        expected,
        `${regionId} newgen trip does not consume a real pool row`,
      );

      s.inboxEvents = [];
      assert(
        Engine.apScoutRegion(s, regionId).ok,
        `${regionId} real trip can be scheduled next`,
      );
      assert.strictEqual(
        Engine.scoutRegionRemaining(s, regionId),
        expected - 1,
        `${regionId} pending trip reserves one real name`,
      );
      s.inboxEvents = [];
      assert(advanceFixture(s).ok, `${regionId} real trip resolves`);
      const real = s.dynamicTargets.find((t) => !t.is_newgen);
      assert(real, `${regionId} second trip alternates back to the real pool`);
      const poolByUid = new Map<
        string,
        { name: string; ability: number; wage_k: number }
      >(db.prospect_pool[regionId].map((p) => [String(p.source_uid), p]));
      const source = poolByUid.get(String(real.source_uid));
      assert(source, `${real.name} comes from the real ${regionId} pool`);
      assert.strictEqual(real.name, source.name);
      assert.strictEqual(real.true_ability, source.ability);
      assert.strictEqual(real.desired_wage_k, source.wage_k);
      assert(real.asking_fee_m > 0);
      assert.strictEqual(
        real.potential_range,
        null,
        "real target keeps its original reveal rules",
      );
      assert.strictEqual(
        Engine.scoutRegionRemaining(s, regionId),
        expected - 1,
        `${regionId} real target leaves the pool once`,
      );
      assert.strictEqual(
        new Set(s.dynamicTargets.map((t) => t.source_uid)).size,
        s.dynamicTargets.length,
        `${regionId} target UIDs are unique`,
      );
      assert.strictEqual(
        new Set(s.dynamicTargets.map((t) => t.name)).size,
        s.dynamicTargets.length,
        `${regionId} target names are unique`,
      );
    }

    const exhausted = Engine.newGame("eng_man_red");
    const exhaustedRegion = "championship";
    const realUids = db.prospect_pool[exhaustedRegion].map((p) =>
      String(p.source_uid),
    );
    exhausted.usedSourceUids = Array.from(
      new Set(exhausted.usedSourceUids.concat(realUids)),
    );
    assert.strictEqual(
      Engine.scoutRegionRemaining(exhausted, exhaustedRegion),
      0,
      "real pool can be exhausted",
    );
    assert.strictEqual(
      Engine.availableScoutProspects(exhausted, exhaustedRegion).length,
      0,
      "no real candidate remains",
    );
    exhausted.ap = 2;
    exhausted.apUsesThisRound = {};
    exhausted.inboxEvents = [];
    assert(
      Engine.apScoutRegion(exhausted, exhaustedRegion).ok,
      "scouting is never blocked after real pool exhaustion",
    );
    exhausted.inboxEvents = [];
    assert(
      advanceFixture(exhausted).ok,
      "newgen scouting resolves after real pool exhaustion",
    );
    assert.strictEqual(
      exhausted.dynamicTargets.length,
      1,
      "exhausted real pool still yields a target",
    );
    assert(
      exhausted.dynamicTargets[0].is_newgen &&
        exhausted.dynamicTargets[0].potential_range,
      "post-exhaustion target is a generated prospect",
    );
    assert(
      String(exhausted.dynamicTargets[0].player_id).startsWith("ng_p_"),
      "post-exhaustion target keeps its generated player id",
    );

    const s = Engine.newGame("eng_man_red");
    const youth = s.youthProspect;
    const youthSource = db.clubs
      .find((c) => c.club_id === "eng_man_red")
      .youth_candidates.find(
        (p) => String(p.source_uid) === String(youth.source_uid),
      );
    assert(
      youthSource &&
        youthSource.name === youth.name &&
        youthSource.wage_k === youth.wage_k,
      "initial youth prospect is a real academy row",
    );
    const youthPid = youth.player_id;
    assert(
      Engine.promoteProspect(s).ok,
      "real academy prospect can be promoted",
    );
    assert(
      s.squad.some(
        (p) =>
          p.player_id === youthPid &&
          String(p.source_uid) === String(youth.source_uid),
      ),
      "promoted youth keeps database UID",
    );

    s.squad = s.squad.slice(0, 19);
    s.cash = 100;
    const vetEvent = Engine.EVENTS_DATA.find(
      (e) => e.id === "veteran_free_pitch",
    );
    assert(
      vetEvent.when(s),
      "veteran event opens only with availability and room",
    );
    const vetFail = Engine.newGame("eng_man_red");
    vetFail.squad = vetFail.squad.slice(0, 19);
    const vetFailBefore = Engine.availableVeteranFreeAgents(vetFail).length;
    const vetFailOffer = vetEvent.build(vetFail);
    assert.strictEqual(
      Engine.availableVeteranFreeAgents(vetFail).length,
      vetFailBefore - 1,
      "pending veteran offer reserves its candidate",
    );
    vetFail.squad = Array.from({ length: 30 }, (_, i) => ({
      source_uid: `vet_fail_dummy_${i}`,
    }));
    const vetFailResult = vetEvent.options[0].resolve(
      vetFail,
      vetFailOffer.args,
    );
    assert.strictEqual(
      vetFailResult.tone,
      "warn",
      "failed veteran acceptance reports why it could not finish",
    );
    assert.strictEqual(
      Engine.availableVeteranFreeAgents(vetFail).length,
      vetFailBefore,
      "failed veteran acceptance returns the candidate to the pool",
    );
    const vetBefore = Engine.availableVeteranFreeAgents(s).length;
    const vetDeclined = vetEvent.build(s);
    assert.strictEqual(
      Engine.availableVeteranFreeAgents(s).length,
      vetBefore - 1,
      "offered veteran is reserved while the offer is pending",
    );
    vetEvent.options[1].resolve(s, vetDeclined.args);
    assert.strictEqual(
      Engine.availableVeteranFreeAgents(s).length,
      vetBefore,
      "declined veteran returns to the real pool",
    );
    const vetBuilt = vetEvent.build(s);
    const vetSource = db.veteran_free_agents.find(
      (v) => String(v.source_uid) === String(vetBuilt.args.source_uid),
    );
    assert(vetSource, "veteran event selects a real free-agent row");
    const vetResult = vetEvent.options[0].resolve(s, vetBuilt.args);
    assert(
      vetResult.text.includes(vetSource.name) &&
        s.squad.some(
          (p) => String(p.source_uid) === String(vetSource.source_uid),
        ),
      "veteran signing keeps real identity and UID",
    );
    assert(
      Engine.availableVeteranFreeAgents(s).every(
        (v) => String(v.source_uid) !== String(vetSource.source_uid),
      ),
      "signed veteran leaves pool",
    );

    const t = Engine.newGame("eng_man_red");
    t.squad = t.squad.slice(0, 19);
    t.cash = 100;
    const trialEvent = Engine.EVENTS_DATA.find((e) => e.id === "trial_gem");
    assert(
      trialEvent.when(t),
      "trial event opens only with room and unscouted academy rows",
    );
    const trialFail = Engine.newGame("eng_man_red");
    trialFail.squad = trialFail.squad.slice(0, 19);
    const trialFailBefore = Engine.availableYouthProspects(trialFail).length;
    const trialFailOffer = trialEvent.build(trialFail);
    trialFail.squad = Array.from({ length: 30 }, (_, i) => ({
      source_uid: `trial_fail_dummy_${i}`,
    }));
    const trialFailResult = trialEvent.options[0].resolve(
      trialFail,
      trialFailOffer.args,
    );
    assert.strictEqual(
      trialFailResult.tone,
      "warn",
      "failed trial acceptance reports why it could not finish",
    );
    assert.strictEqual(
      Engine.availableYouthProspects(trialFail).length,
      trialFailBefore,
      "failed trial acceptance returns the candidate to the pool",
    );
    const trialBefore = Engine.availableYouthProspects(t).length;
    const trialDeclined = trialEvent.build(t);
    assert.strictEqual(
      Engine.availableYouthProspects(t).length,
      trialBefore - 1,
      "trialist is reserved while the offer is pending",
    );
    trialEvent.options[1].resolve(t, trialDeclined.args);
    assert.strictEqual(
      Engine.availableYouthProspects(t).length,
      trialBefore,
      "declined trialist returns to the real pool",
    );
    const trialBuilt = trialEvent.build(t);
    const trialSource = db.clubs
      .find((c) => c.club_id === "eng_man_red")
      .youth_candidates.find(
        (p) => String(p.source_uid) === String(trialBuilt.args.source_uid),
      );
    assert(trialSource, "trial event selects a real academy row");
    const trialResult = trialEvent.options[0].resolve(t, trialBuilt.args);
    assert(
      trialResult.text.includes(trialSource.name) &&
        t.lastSigning.name === trialSource.name,
      "trial signing keeps real identity",
    );
  });

  await test("Newgen players are unique, range-valued and deterministic from the save seed", () => {
    const s = Engine.newGame("eng_man_red");
    const realYouth = s.youthProspect;
    assert(
      realYouth && !realYouth.is_newgen,
      "S1 initially still showcases a real academy prospect",
    );
    const generatedYouth = Engine.generateYouthProspect(s);
    assert(
      generatedYouth && generatedYouth.is_newgen === true,
      "next academy intake switches to a generated player",
    );
    assert.strictEqual(
      s.youthProspect,
      realYouth,
      "generator returns a candidate without assigning it",
    );
    const nextRealYouth = Engine.generateYouthProspect(s);
    assert(
      nextRealYouth && nextRealYouth.is_newgen !== true,
      "following academy intake alternates back to the real pool",
    );
    assert.notStrictEqual(
      nextRealYouth.name,
      generatedYouth.name,
      "consecutive academy intakes do not repeat a name",
    );
    assert(
      String(generatedYouth.player_id).startsWith("ng_p_") &&
        String(generatedYouth.source_uid).startsWith("ng_p_"),
      "newgen uses ng_p ids",
    );
    assert.strictEqual(generatedYouth.origin, "youth");
    assert.strictEqual(generatedYouth.isProspect, true);
    assert.strictEqual(generatedYouth.contract_years, 1);
    assert(
      generatedYouth.potential >= generatedYouth.ability &&
        generatedYouth.ability >= 1,
      "newgen ability never exceeds potential",
    );
    assert(
      generatedYouth.potential_range &&
        generatedYouth.potential_range.lo <= generatedYouth.potential &&
        generatedYouth.potential <= generatedYouth.potential_range.hi,
      "newgen hidden potential sits inside its public range",
    );
    assert(
      generatedYouth.tactic_tags.length >= 2 &&
        generatedYouth.traits.length >= 2,
      "newgen carries tactical tags and traits",
    );
    const shiftedPotential = {
      ...generatedYouth,
      potential: generatedYouth.ability,
    };
    assert.strictEqual(
      Engine.prospectSaleValue(shiftedPotential),
      Engine.prospectSaleValue(generatedYouth),
      "sale value uses the midpoint of the shown range without leaking hidden potential",
    );
    assert.strictEqual(
      generatedYouth.market_value_m,
      Engine.calcMarketValue(generatedYouth),
      "generated market value is derived from the public range midpoint",
    );
    assert.strictEqual(
      Engine.calcMarketValue(shiftedPotential),
      Engine.calcMarketValue(generatedYouth),
      "changing hidden potential does not change generated market value",
    );
    // 普通潜力青训卖出价与身价都很低，仅超级高潜天才（≥90）才卖出高价。
    const lowYouth = { age: 17, ability: 50, potential: 68 };
    const midYouth = { age: 17, ability: 52, potential: 76 };
    const goodYouth = { age: 17, ability: 54, potential: 82 };
    const superYouth = { age: 17, ability: 56, potential: 94 };
    assert(
      Engine.prospectSaleValue(lowYouth) <= 1.0 &&
        Engine.prospectSaleValue(midYouth) <= 2.0 &&
        Engine.prospectSaleValue(goodYouth) <= 4.0,
      "ordinary and decent youth prospects sell for low fees",
    );
    assert(
      Engine.prospectSaleValue(superYouth) >= 25 &&
        Engine.prospectSaleValue(superYouth) >
          Engine.prospectSaleValue(goodYouth) * 5,
      "only super-high-potential youth prodigies command steep sale prices",
    );
    assert(
      Engine.calcMarketValue(lowYouth) <= 1.5 &&
        Engine.calcMarketValue(midYouth) <= 2.5 &&
        Engine.calcMarketValue(superYouth) >= 25,
      "calcMarketValue aligns with youth pricing and closes promote-and-sell loopholes",
    );
    const beforeSale = s.cash;
    s.youthProspect = generatedYouth;
    assert(
      Engine.sellProspect(s).ok,
      "generated youth can be released via unified academyAction",
    );
    assert.strictEqual(
      s.cash,
      beforeSale,
      "sellProspect is a drop wrapper: it no longer sells for cash",
    );
    assert(
      s.world.former.includes(generatedYouth),
      "dropping a youth prospect records them in the former list",
    );

    const promotedState = Engine.newGame("eng_man_red");
    const promoted = Engine.generateYouthProspect(promotedState);
    promotedState.youthProspect = promoted;
    assert(
      Engine.promoteProspect(promotedState).ok,
      "generated youth can be promoted",
    );
    const promotedPlayer = promotedState.squad.find(
      (p) => p.player_id === promoted.player_id,
    );
    assert(
      promotedPlayer &&
        promotedPlayer.is_newgen &&
        promotedPlayer.potential_range,
      "promotion keeps newgen metadata and potential range",
    );

    const realNames = new Set();
    for (const c of Engine.CLUBS_DB.clubs) {
      for (const group of [c.core_squad, c.youth_candidates])
        for (const p of group || []) realNames.add(p.name);
    }
    for (const group of [
      ...Object.values(Engine.CLUBS_DB.prospect_pool),
      Engine.CLUBS_DB.transfer_market_pool,
      Engine.CLUBS_DB.veteran_free_agents,
      Engine.CLUBS_DB.free_agent_coaches,
    ]) {
      for (const p of group || []) realNames.add(p.name);
    }
    const generated = Array.from({ length: 24 }, (_, i) =>
      Engine.NEWGEN.makeScoutProspect(
        s,
        Object.keys(Engine.CLUBS_DB.prospect_pool)[i % 4],
      ),
    );
    assert.strictEqual(
      new Set(generated.map((p) => p.player_id)).size,
      generated.length,
      "generated player ids are unique",
    );
    assert.strictEqual(
      new Set(generated.map((p) => p.name)).size,
      generated.length,
      "generated player names are unique",
    );
    assert(
      generated.every((p) => !realNames.has(p.name)),
      "generated names do not duplicate real database names",
    );
    assert(
      generated.every((p) =>
        ["门将", "中卫", "边后卫", "后腰", "中场", "边锋", "前锋"].includes(
          p.position,
        ),
      ),
      "generated positions come from the known role set",
    );
    for (const p of generated) {
      const publicBasis = (p.potential_range.lo + p.potential_range.hi) / 2;
      assert.strictEqual(
        p.market_value_m,
        Engine.calcMarketValue(p),
        "generated player market value follows its public talent band",
      );
      if (p.traits.includes("潜力新星"))
        assert(
          publicBasis >= 82 && p.age <= 21,
          "potential-star tag only follows the public talent band",
        );
    }

    Engine.setRng(makeRng(9001));
    const a = Engine.newGame("fra_par_crown");
    Engine.setRng(makeRng(9001));
    const b = Engine.newGame("fra_par_crown");
    assert.strictEqual(
      a.newgenSeed,
      b.newgenSeed,
      "same game seed yields same newgen seed",
    );
    assert.strictEqual(
      JSON.stringify(a.staffMarket),
      JSON.stringify(b.staffMarket),
      "same save seed yields same generated staff market",
    );
    assert.strictEqual(
      JSON.stringify(a.newgenCoaches),
      JSON.stringify(b.newgenCoaches),
      "same save seed yields same generated coach market",
    );
    assert.strictEqual(
      JSON.stringify(Engine.generateYouthProspect(a)),
      JSON.stringify(Engine.generateYouthProspect(b)),
      "academy newgen sequence is reproducible",
    );

    const legacy = Engine.newGame("eng_man_red");
    delete legacy.newgenSeed;
    delete legacy.newgenSeq;
    delete legacy.newgenNames;
    delete legacy.staffMarket;
    delete legacy.newgenCoaches;
    Engine.ensureStateV11(legacy);
    assert(
      Number.isFinite(legacy.newgenSeed) && legacy.newgenSeed > 0,
      "old saves receive a stable newgen seed",
    );
    assert.strictEqual(
      legacy.staffMarket.length,
      10,
      "old saves receive the current ten-person staff market",
    );
    assert.strictEqual(
      legacy.newgenCoaches.length,
      2,
      "old saves receive two current newgen coaches",
    );
  });

  await test("Newgen staff and coaches can be hired, are budget-checked, and refresh with each season", () => {
    const s = Engine.newGame("eng_man_red");
    assert.strictEqual(
      s.staffMarket.length,
      10,
      "five roles x two candidates open the staff market",
    );
    for (const role of Object.keys(Engine.CLUBS_DB.clubs[0].staff)) {
      assert.strictEqual(
        s.staffMarket.filter((c) => c.role === role).length,
        2,
        `${role} has two fresh candidates`,
      );
    }
    assert.strictEqual(
      new Set(s.staffMarket.map((c) => c.id)).size,
      10,
      "staff market ids are unique",
    );
    assert(
      s.staffMarket.every(
        (c) =>
          (String(c.id).startsWith("ng_s_") ||
            String(c.id).startsWith("real_st_")) &&
          c.level >= 1 &&
          c.level <= 3 &&
          c.signing_fee_m > 0 &&
          c.name &&
          c.trait,
      ),
      "staff candidates carry complete real/generated attributes",
    );
    assert.strictEqual(
      s.staffMarket.filter((c) => c.is_newgen).length,
      5,
      "five newgen staff candidates pair with five real free-agent staff",
    );
    assert.strictEqual(
      s.staffMarket.filter((c) => !c.is_newgen).length,
      5,
      "five real free-agent staff candidates enter the market",
    );
    const coachMarket = Engine.coachMarket(s);
    assert.strictEqual(
      coachMarket.length,
      6,
      "coach market combines four real names and two newgens",
    );
    assert.strictEqual(
      coachMarket.filter((c) => c.is_newgen).length,
      2,
      "exactly two newgen coaches per market",
    );
    const newgenCoach = coachMarket.find((c) => c.is_newgen);
    assert(
      String(newgenCoach.coach_id).startsWith("ng_c_") &&
        newgenCoach.ability >= 63 &&
        newgenCoach.ability <= 88,
      "newgen coach has a bounded ability and ng_c id",
    );
    assert(
      newgenCoach.kickback_risk >= 0.05 && newgenCoach.kickback_risk <= 0.2,
      "newgen coach has a bounded backhander tendency",
    );

    s.cash = 200;
    const beforeCash = s.cash;
    const candidate = s.staffMarket.find((c) => c.role === "pr" && c.is_newgen);
    const otherStaff = s.staff.cfo.name;
    const hire = Engine.hireStaffCandidate(s, candidate.id);
    assert(hire.ok, hire.message);
    assert.strictEqual(
      s.staff.pr.name,
      candidate.name,
      "hired staff replaces the incumbent role",
    );
    assert.strictEqual(s.staff.pr.level, candidate.level);
    assert.strictEqual(s.staff.pr.source_uid, candidate.id);
    assert.strictEqual(s.staff.pr.is_newgen, true);
    assert.strictEqual(
      s.staff.cfo.name,
      otherStaff,
      "hiring only changes the chosen role",
    );
    assert.strictEqual(
      s.cash,
      Math.round((beforeCash - candidate.signing_fee_m) * 10) / 10,
      "hiring deducts the disclosed signing fee",
    );
    assert(
      !s.staffMarket.some((c) => c.role === "pr"),
      "signed role closes for the rest of the window",
    );
    assert(
      !Engine.hireStaffCandidate(s, candidate.id).ok,
      "same staff candidate cannot be hired twice",
    );
    const realCand = s.staffMarket.find(
      (c) => c.role === "medical" && !c.is_newgen,
    );
    assert(realCand, "real free-agent staff candidate exists for medical");
    const hireReal = Engine.hireStaffCandidate(s, realCand.id);
    assert(hireReal.ok, hireReal.message);
    assert.strictEqual(s.staff.medical.name, realCand.name);
    assert.strictEqual(s.staff.medical.source_uid, realCand.source_uid);
    assert.strictEqual(s.staff.medical.is_newgen, false);

    const poor = Engine.newGame("eng_man_red");
    poor.cash = 0;
    const poorCandidate = poor.staffMarket.find((c) => c.role === "cfo");
    const poorResult = Engine.hireStaffCandidate(poor, poorCandidate.id);
    assert(!poorResult.ok, "unaffordable staff hire is rejected");
    assert(
      !poor.staff.cfo.is_newgen &&
        poor.staffMarket.some((c) => c.id === poorCandidate.id),
      "failed staff hire leaves money, staff and market untouched",
    );

    s.cash = 200;
    assert(
      Engine.fireCoach(s).ok,
      "incumbent can be fired before hiring a newgen coach",
    );
    const cashBeforeCoach = s.cash;
    const coachHire = Engine.hireCoach(s, newgenCoach.coach_id);
    assert(coachHire.ok, coachHire.message);
    assert.strictEqual(s.coach.coach_id, newgenCoach.coach_id);
    assert.strictEqual(s.coach.is_newgen, true);
    assert.strictEqual(s.coach.power, newgenCoach.initial_power);
    assert.strictEqual(s.coach.contract_years, 2);
    assert.strictEqual(
      s.cash,
      Math.round((cashBeforeCoach - newgenCoach.asking_wage_m_year) * 10) / 10,
      "coach hire deducts first-year salary",
    );

    const roll = Engine.newGame("eng_man_red");
    const oldStaffIds = new Set(roll.staffMarket.map((c) => c.id));
    const oldCoachIds = new Set(roll.newgenCoaches.map((c) => c.coach_id));
    const oldStaffJson = JSON.stringify(roll.staffMarket);
    roll.round = 12;
    roll.audit = {
      finalRank: 1,
      met: true,
      newTrust: 78,
      grade: "A",
      budgetNext: 30,
      eliteOffer: null,
    };
    const next = Engine.nextSeason(roll);
    assert(next.ok, next.message);
    assert.strictEqual(roll.season, 2);
    assert.strictEqual(
      roll.staffMarket.length,
      10,
      "new season refreshes the staff market",
    );
    assert.strictEqual(
      roll.newgenCoaches.length,
      2,
      "new season refreshes the newgen coaches",
    );
    assert.notStrictEqual(
      JSON.stringify(roll.staffMarket),
      oldStaffJson,
      "new season does not reuse the previous market list",
    );
    assert(
      !roll.staffMarket.some((c) => oldStaffIds.has(c.id)),
      "new staff market uses new sequence ids",
    );
    assert(
      !roll.newgenCoaches.some((c) => oldCoachIds.has(c.coach_id)),
      "new coach market uses new sequence ids",
    );
    assert(
      roll.newgenCoaches.every((c) => c.is_newgen),
      "refreshed coaches keep newgen metadata",
    );
  });

  await test("A scouted newgen prospect can be negotiated, signed, and keeps its range metadata", () => {
    Engine.setRng(makeRng(818181));
    const s = Engine.newGame("eng_man_red");
    s.round = 3;
    s.ap = 2;
    s.apUsesThisRound = {};
    s.inboxEvents = [];
    s.cash = 200;
    assert(
      Engine.apScoutRegion(s, "south_america").ok,
      "newgen scouting trip can be scheduled in the window",
    );
    s.inboxEvents = [];
    assert(advanceFixture(s).ok, "trip resolves");
    assert.strictEqual(s.round, 4);
    const target = s.dynamicTargets[0];
    assert(target && target.is_newgen, "trip delivers a generated prospect");
    const rangeBefore = JSON.stringify(target.potential_range);
    const started = Engine.startNegotiation(s, target.player_id);
    assert(started.ok, started.message);
    assert(
      Engine.setNegotiationField(
        s,
        "fixedFee",
        Engine.effectiveAskingFee(s, target),
      ).ok,
      "fixed fee can be entered",
    );
    const clubAccepted = Engine.submitClubOffer(s);
    assert(clubAccepted.ok, clubAccepted.message);
    assert.strictEqual(
      s.negotiation.field,
      "contract",
      "successful club offer moves to contract stage",
    );
    assert(
      Engine.setNegotiationField(s, "wage", 600).ok,
      "wage can be entered",
    );
    s.staff.medical.level = 1; // deterministic test path: avoid an unrelated medical detour
    const signed = Engine.submitContractOffer(s);
    assert(signed.ok, signed.message);
    const player = s.squad.find((p) => p.player_id === target.player_id);
    assert(
      player && player.is_newgen,
      "signed generated prospect joins the squad",
    );
    assert.strictEqual(player.ability, target.true_ability);
    assert.strictEqual(player.potential, target.potential);
    assert.strictEqual(
      JSON.stringify(player.potential_range),
      rangeBefore,
      "range metadata survives negotiation and signing",
    );
  });

  await test("Squad cap, fractional wages and contract renewal remain consistent", () => {
    const s = Engine.newGame("eng_man_red");
    s.coach.power = 70;
    assert(
      Engine.counterAvailability(s, "bet").ok,
      "bet is available below the squad cap",
    );
    s.squad = Array.from({ length: 30 }, (_, i) => ({
      ...s.squad[i % s.squad.length],
      player_id: `cap_test_${i}`,
    }));
    assert(
      !Engine.counterAvailability(s, "bet").ok,
      "bet cannot bypass the 30-player squad cap",
    );
    assert(
      !Engine.doCounter(s, "bet").ok &&
        s.cash === Engine.newGame("eng_man_red").cash,
      "rejected bet does not charge the fee",
    );

    const c = Engine.newGame("eng_south_gulls");
    const p = c.squad.find((x) => x.wage_k < 20);
    assert(p, "a low-wage player is available for fractional renewal checks");
    const lowWage = p.wage_k;
    const started = Engine.startRenewal(c, p.player_id);
    assert(started.ok, "renewal starts");
    assert.strictEqual(
      c.negotiation.wage,
      Math.max(5, Math.round(lowWage * 1.08 * 10) / 10),
      "renewal opening wage keeps one decimal",
    );
    Engine.setNegotiationField(c, "wage", 10.3);
    assert.strictEqual(c.negotiation.wage, 10.3, "wage field keeps tenths");
  });

  await test("All 6 clubs complete full 12-round season + S2 rollover without AI Key", () => {
    const clubIds = [
      "eng_man_red",
      "eng_south_gulls",
      "esp_mad_white",
      "ita_mil_inter",
      "ger_dor_yellow",
      "fra_par_crown",
    ];
    for (const cid of clubIds) {
      const s = Engine.newGame(cid);
      for (let step = 0; step < 25 && s.round < 12 && !s.gameOver; step++) {
        if (!s.coach) Engine.hireInterim(s);
        while (s.inboxEvents.length > 0) {
          const ev = s.inboxEvents[0];
          let ok = false;
          for (let i = 0; i < ev.options.length; i++)
            if (Engine.resolveEvent(s, ev.uid, i).ok) {
              ok = true;
              break;
            }
          assert(ok, `resolved ${ev.eventId} for ${cid}`);
        }
        assert(advanceFixture(s).ok);
      }
      assert(s.round === 12 || s.gameOver);
      if (!s.gameOver) {
        assert(s.audit);
        assert(
          s.squad.every((p) => p.source_uid != null),
          `${cid} squad contains only database-derived players`,
        );
        const ns = Engine.nextSeason(s);
        assert(
          ns.ok && s.season === 2 && s.sponsor === null,
          `${cid} rolled to S2 with expired sponsor`,
        );
      }
    }
  });

  await test("v1.3 mechanics: loan-out growth/recall, reserve range & bonus slider, ledger, event intensity, reputation & sack-to-interim", () => {
    // 1. Reserve price range + numeric bonus slider + 30% sell-on
    const s = Engine.newGame("eng_man_red");
    s.round = 3;
    s.cash = 200;
    s.inboxEvents = [];
    const trap = Engine.getTargetDef(s, "mkt_01");
    const rgTrap = Engine.reservePriceRange(s, trap);
    assert(
      rgTrap.isOverpriced &&
        rgTrap.fairHi < trap.asking_fee_m &&
        rgTrap.lo <= trap.asking_fee_m &&
        rgTrap.hi >= trap.asking_fee_m,
      "Lv.3 scout flags overpriced kickback while keeping actual reserve band accurate",
    );
    s.staff.chief_scout.level = 1;
    const rg1 = Engine.reservePriceRange(s, Engine.getTargetDef(s, "mkt_02"));
    s.staff.chief_scout.level = 3;
    const rg3 = Engine.reservePriceRange(s, Engine.getTargetDef(s, "mkt_02"));
    assert(
      rg3.hi - rg3.lo < rg1.hi - rg1.lo,
      "higher chief scout narrows reserve price band",
    );

    assert(Engine.startNegotiation(s, "mkt_02").ok);
    const v0 = Engine.negotiationView(s);
    assert(
      v0.reserveRange && v0.reserveRange.lo < v0.reserveRange.hi,
      "negotiationView includes reserveRange",
    );
    assert(
      !Engine.loanOutPlayer(s, s.squad[0].player_id).ok,
      "cannot loan out player while negotiation is active",
    );
    Engine.setNegotiationField(s, "bonusAmount", 10);
    Engine.setNegotiationField(s, "sellOn", 30);
    const v1 = Engine.negotiationView(s);
    assert.strictEqual(v1.bonusAmount, 10);
    assert.strictEqual(s.negotiation.bonus, true);
    assert.strictEqual(s.negotiation.sellOn, 30);
    assert(
      v1.clubValue > v0.clubValue,
      "numeric bonus & 30% sellOn raise effective bid",
    );
    // High askingFee slider/clamp consistency
    s.negotiation.lockedAskFee = 120;
    Engine.setNegotiationField(s, "fixedFee", 155);
    assert.strictEqual(
      s.negotiation.fixedFee,
      155,
      "fixedFee clamp adapts above 140 for high-fee targets",
    );
    Engine.cancelNegotiation(s);

    // 2. Loan-out, wage relief, growth during match window, recall & season-end return (including cap safety)
    const young = s.squad.find((p) => p.age <= 24);
    assert(young, "man utd has young loan candidate");
    assert(Engine.startListing(s, young.player_id).ok);
    assert(
      !Engine.loanOutPlayer(s, young.player_id).ok,
      "cannot loan out while listing is active",
    );
    Engine.cancelListing(s);
    const wageBeforeLoan = Engine.totalWage(s);
    const valAtLoan = young.market_value_m;
    const loanRes = Engine.loanOutPlayer(s, young.player_id);
    assert(loanRes.ok && s.loanedPlayers.length === 1, loanRes.message);
    assert(
      Math.abs(wageBeforeLoan - Engine.totalWage(s) - young.wage_k * 0.5) <
        0.11,
      "loaning player only relieves half of the wage (shared-loan model)",
    );
    const loan0 = s.loanedPlayers[0].loan;
    assert(
      loan0 &&
        loan0.club &&
        loan0.share === 0.5 &&
        loan0.start === (s.season - 1) * 12 + s.round &&
        loan0.appearances === 0 &&
        loan0.target === 2 &&
        loan0.results.length === 0 &&
        loan0.valueAtLoan === valAtLoan &&
        loan0.abilityAtLoan === young.ability,
      "senior loan uses the unified loan contract shape",
    );
    assert(
      !s.world.former.some((p) => p.player_id === young.player_id),
      "loaning out is not recorded as a permanent departure",
    );
    assert(
      !Engine.recallLoanPlayer(s, young.player_id).ok,
      "recall is blocked before one full turn of the loan has elapsed",
    );
    s.round = 4;
    s.inboxEvents = [];
    assert(
      Engine.advanceRound(s).ok && s.round === 5,
      "match window simulates with loaned player",
    );
    assert(
      s.loanedPlayers[0].loan.results.length > 0,
      "recordParticipation writes loan appearance reports",
    );
    assert.strictEqual(
      s.loanedPlayers[0].market_value_m,
      valAtLoan,
      "loan growth no longer bypasses develop during every match window",
    );
    const roundWage = (v) => Math.round(v * 10) / 10;
    const loaneeWage = roundWage(s.loanedPlayers[0].wage_k * 0.5);
    const capBeforeRecall = s.wageCap;
    s.wageCap = roundWage(Engine.totalWage(s) + loaneeWage - 0.1);
    assert(
      !Engine.recallLoanPlayer(s, young.player_id).ok,
      "recall is blocked when wage room cannot absorb the unshared wage",
    );
    s.wageCap = capBeforeRecall;
    assert(
      Engine.recallLoanPlayer(s, young.player_id).ok &&
        s.loanedPlayers.length === 0,
      "loaned player can be recalled",
    );
    assert(
      s.squad.some(
        (p) => p.player_id === young.player_id && p.loan === undefined,
      ),
      "recalled player back in squad and loan field is cleared",
    );

    // Season-end auto-return of remaining loaned players + cap preservation (no silent loss at 30)
    s.round = 8;
    s.inboxEvents = [];
    assert(
      Engine.loanOutPlayer(s, young.player_id).ok &&
        s.loanedPlayers.length === 1,
    );
    while (s.squad.length < 30)
      s.squad.push({
        ...s.squad[0],
        player_id: `cap_pad_${s.squad.length}`,
        contract_years: 3,
      });
    for (const p of s.squad) p.contract_years = Math.max(2, p.contract_years);
    s.round = 12;
    s.audit = {
      finalRank: 2,
      met: true,
      newTrust: 80,
      grade: "A",
      budgetNext: 50,
      eliteOffer: null,
    };
    assert(Engine.nextSeason(s).ok);
    assert.strictEqual(
      s.loanedPlayers.length,
      1,
      "loanee exceeding 30-man cap stays loaned instead of being silently dropped",
    );
    assert.strictEqual(
      s.loanedPlayers[0].profile.last,
      1,
      "senior loan growth goes through the unified develop() path",
    );
    s.squad.pop();
    s.round = 12;
    s.audit = {
      finalRank: 2,
      met: true,
      newTrust: 80,
      grade: "A",
      budgetNext: 50,
      eliteOffer: null,
    };
    assert(
      Engine.nextSeason(s).ok && s.loanedPlayers.length === 0,
      "loaned players auto-return at season end when slot opens",
    );
    assert(
      s.squad.some(
        (p) => p.player_id === young.player_id && p.loan === undefined,
      ),
      "returned player is in squad with loan field cleared",
    );

    // Legacy saves stored senior loans as flat fields: migrate into p.loan.
    const legacyLoanState = Engine.newGame("eng_man_red");
    legacyLoanState.round = 3;
    const legacyYoung = legacyLoanState.squad.find((p) => p.age <= 24);
    assert(
      Engine.loanOutPlayer(legacyLoanState, legacyYoung.player_id).ok,
      "seed legacy loan record",
    );
    const legacyLoanee = legacyLoanState.loanedPlayers[0];
    legacyLoanee.loanClub = legacyLoanee.loan.club;
    legacyLoanee.loanSeason = 1;
    legacyLoanee.loanRound = 1;
    legacyLoanee.valueAtLoan = legacyLoanee.loan.valueAtLoan;
    legacyLoanee.abilityAtLoan = legacyLoanee.loan.abilityAtLoan;
    delete legacyLoanee.loan;
    Engine.ensureStateV11(legacyLoanState);
    const migratedLoan = legacyLoanState.loanedPlayers[0].loan;
    assert(
      migratedLoan && !!migratedLoan.club,
      "legacy loan record migrates to the unified loan object",
    );
    assert.strictEqual(migratedLoan.share, 0.5, "legacy loan gets share 0.5");
    assert.strictEqual(
      migratedLoan.start,
      1,
      "legacy loan restores start turn",
    );
    assert.strictEqual(
      migratedLoan.appearances,
      0,
      "legacy loan gets appearances",
    );
    assert.strictEqual(migratedLoan.target, 2, "legacy loan gets target");
    assert(
      Array.isArray(migratedLoan.results) &&
        legacyLoanee.loanClub === undefined &&
        legacyLoanee.loanSeason === undefined,
      "legacy flat loan fields are cleaned after migration",
    );

    // 3. Financial ledger records cash movements & resets cleanly
    const lState = Engine.newGame("eng_man_red");
    assert(Engine.chooseSponsor(lState, "safe").ok);
    assert(Engine.apScoutRegion(lState, "south_america").ok);
    assert(
      lState.ledger.length >= 2,
      "ledger tracks sponsor and AP scouting outlays",
    );
    assert(
      lState.ledger.some((e) => e.amount > 0) &&
        lState.ledger.some((e) => e.amount < 0),
      "ledger captures both inflows and outflows",
    );

    // 4. Event intensity modes affect spawn rates without breaking normal default
    let calmEvents = 0,
      dramaEvents = 0;
    for (let seed = 1; seed <= 25; seed++) {
      Engine.setRng(makeRng(seed * 1337));
      const sc = Engine.newGame("eng_south_gulls");
      assert(Engine.setEventIntensity(sc, "calm").ok);
      sc.inboxEvents = [];
      advanceFixture(sc);
      calmEvents += sc.lastRoundEventCount;

      Engine.setRng(makeRng(seed * 1337));
      const sd = Engine.newGame("eng_south_gulls");
      assert(Engine.setEventIntensity(sd, "drama").ok);
      sd.inboxEvents = [];
      advanceFixture(sd);
      dramaEvents += sd.lastRoundEventCount;
    }
    assert(
      dramaEvents > calmEvents,
      `drama intensity (${dramaEvents}) yields more events than calm (${calmEvents})`,
    );

    // 5. Reputation update, elite poaching threshold >= 75, and fireCoachToInterim
    const repState = Engine.newGame("eng_south_gulls");
    repState.cash = 100;
    assert(
      Engine.fireCoachToInterim(repState).ok &&
        repState.coach &&
        repState.coach.isInterim,
      "fireCoachToInterim installs free interim coach",
    );
    repState.career.reputation = 72;
    repState.table.player.pts = 95;
    repState.round = 12;
    Engine.runAudit(repState);
    assert(
      repState.audit &&
        repState.audit.repDelta > 0 &&
        repState.career.reputation >= 75,
      "successful season raises director reputation",
    );
    assert(
      repState.audit.eliteOffer && repState.audit.boardComment,
      "high reputation unlocks elite club offer & board verdict",
    );
  });

  console.log(`\nALL ${passed} TEST SUITES PASSED!`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
