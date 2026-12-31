// 使用同一套决策策略重放旧版与新版，避免在生产逻辑中插入统计分支。
const fs = require("node:fs");
const path = require("node:path");
// 报告和配对用的基线日志共用_dev/reports 目录，不受启动位置影响。
// 小样本试跑与完整基线分开保存，避免覆盖已有的千档报告。
const reportsDir = path.join(__dirname, "../reports", Number(process.env.CAREERS) < 1000 ? "preview" : "");
const reportPath = (name: string) => path.join(reportsDir, name);
const assert = require("node:assert/strict");
// 保留既有剧情基线，并单列本次 v2 实施前的同库版本。
const beforeDirector = process.argv.includes("--before-director");
const baseline = beforeDirector || process.argv.includes("--baseline");
const mode = process.argv.find((v) => v.startsWith("--mode="))?.slice(7);
if (mode && !["offline", "mixed", "deep", "failure"].includes(mode)) {
  throw Error("未知的回放模式 " + mode);
}
const html = baseline
  ? require("node:child_process").execFileSync(
      "git",
      ["show", beforeDirector ? "06114c5:index.html" : "460a581:index.html"],
      { cwd: __dirname, encoding: "utf8", maxBuffer: 32000000 },
    )
  : fs.readFileSync(path.join(__dirname, "../..", "index.html"), "utf8");
const script = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(
    "while (spawned < targetCount",
    "s.quota = Math.max(0,targetCount-spawned); while (spawned < targetCount",
  )
  .replace(
    "const Engine = {",
    baseline
      ? "const Engine = {totalWage,"
      : "const Engine = {totalWage,forecastPrices,forecastGrowth,lockPrice,snapshot,readFolder,decodeBundle,",
  );
require("node:vm").runInThisContext(script);
const E = globalThis["FD_ENGINE"];
const clubs = [
  "eng_man_red",
  "eng_south_gulls",
  "esp_mad_white",
  "ita_mil_inter",
  "ger_dor_yellow",
  "fra_par_crown",
];
const rows = [];
async function replay(seed) {
  let x = seed;
  E.setRng(() => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296);
  const club = clubs[seed % clubs.length];
  let s = E.newGame(club);
  const cfg = {
    mode: mode === "failure" ? "deep" : mode,
    enabled: mode !== "offline",
    apiKey: "mock",
    model: "fast",
    baseUrl: "mock",
  };
  const seen = new Map();
  const people = new Map();
  const fingerprints = new Map();
  const blackmailSeasons = new Set<number>();
  const logs = [];
  for (let year = 1; year <= 10; year++) {
    const row = {
      seed,
      club,
      year,
      normal: 0,
      repeat: 0,
      miss: 0,
      quota: 0,
      actions: [],
      signed: 0,
      intake: [],
      growth: [],
    };
    logs.push(row);
    if (mode) {
      Object.assign(row, { marketCalls: 0, growthCalls: 0, traitCalls: 0 });
      row["peak"] = 0;
      row["fallback"] = 0;
      globalThis.fetch = async (_url, options) => {
        assert.notEqual(mode, "offline");
        const request = JSON.parse(String(options.body));
        row["peak"] = Math.max(
          row["peak"],
          request.messages.reduce(
            (n, m) => n + Array.from(m.content).length,
            0,
          ),
        );
        if (mode === "failure") {
          row["fallback"]++;
          throw Error("固定超时");
        }
        const task = JSON.parse(
          request.messages[1].content.split("\n")[0],
        ).task;
        // 只模拟服务端响应，批次生成、请求、证据校验和落地都走正式入口。
        let response;
        if (task.market) {
          row["marketCalls"]++;
          response = {
            items: task.market.map(({ id, source }) => ({
              id,
              source,
              factor: 1.2,
              wage: "维持",
              will: "愿意",
              reason: "同位置供应",
            })),
          };
        } else if (task.players && !task.role) {
          const traits =
            request.messages[0].content.includes("personality") ||
            request.messages[0].content.includes("delta 整数");
          row[traits ? "traitCalls" : "growthCalls"]++;
          response = {
            items: task.players
              .slice(0, 1)
              .map(({ id, source }) =>
                traits
                  ? { id, source, key: "pro", delta: 1, reason: "训练" }
                  : { id, source, multiplier: 1.25, pa: 0, reason: "参赛" },
              ),
          };
        } else
          response =
            task.phase === "route"
              ? { intent: "support", ids: [], keywords: [] }
              : { text: "收到" };
        const content = JSON.stringify(response);
        return {
          ok: true,
          json: async () => ({ choices: [{ message: { content } }] }),
        } as Response;
      };
    }
    if (s.world) {
      s.world.level = (seed % 5) + 1;
      const list = E.academyList(s);
      for (const p of list) row.intake.push(p.potential);
      const a = E.academyAction(s, "keep", 0);
      if (a.ok) {
        row.signed++;
        E.academyAction(
          s,
          ["focus", "loan", "promote"][Math.floor(seed / 6) % 3],
          s.world.youth.length - 1,
        );
      }
    } else if (s.youthProspect) row.intake.push(s.youthProspect.potential);
    if (!s.sponsor) E.chooseSponsor(s, "safe");
    while (!s.gameOver && s.round < 12) {
      if (!s.coach) E.hireInterim(s);
      if (mode && s.round === 3) {
        await E.forecastPrices(s, cfg);
        const p = s.squad[0];
        const quote = E.lockPrice(s, p, "sell");
        assert.equal(quote.factor, mode === "deep" ? 1.2 : 1);
        row["quote"] = quote.factor * p.market_value_m;
      }
      const turn = E.absTurn(s);
      if (s.round === 1) s.quota = 0;
      if (s.world) {
        assert(s.inboxEvents.length <= 2);
        for (const card of s.inboxEvents) {
          if (card.isOwner || card.isAI) continue;
          // 主帅勒索独立于常规抽卡，T05–T10 每季最多一次，换帅也不重置。
          if (card.isBlackmail) {
            assert(s.round >= 5 && s.round <= 10, "勒索回合越界 " + seed);
            assert(!blackmailSeasons.has(s.season), "同季重复勒索 " + seed);
            blackmailSeasons.add(s.season);
            continue;
          }
          const key = card.eventId;
          assert(
            !(turn - fingerprints.get(key) < 36),
            "重复剧情 " + seed + " " + key,
          );
          fingerprints.set(key, turn);
        }
      }
      const ordinary = s.inboxEvents.filter(
        (e) =>
          !e.isFlag && !e.isOwner && !e.isAI && !e.isBlackmail &&
          ![13, 14].includes(e.no),
      );
      row.quota += s.quota || 0;
      row.miss += Math.max(0, (s.quota || 0) - ordinary.length);
      for (const e of ordinary) {
        row.normal++;
        if (turn - seen.get(e.eventId) < 36) row.repeat++;
        seen.set(e.eventId, turn);
        if (s.world && e.args.pid) {
          const key = e.eventId + "@" + e.args.pid;
          assert(!(turn - people.get(key) < 24), "人物重复 " + seed);
          people.set(key, turn);
        }
      }
      for (const e of [...s.inboxEvents]) {
        if (s.gameOver) break;
        const chosen = e.options.findIndex(
          (_, i) => E.resolveEvent(s, e.uid, (seed + i) % e.options.length).ok,
        );
        if (chosen < 0) {
          if (!baseline) throw Error(seed + " " + e.eventId);
          row["stop"] = "旧版无可用选项 " + e.eventId;
          return logs;
        }
        row.actions.push([s.round, e.no, (seed + chosen) % e.options.length]);
        assert(!E.resolveEvent(s, e.uid, 0).ok);
      }
      if (s.gameOver) break;
      if (!s.coach) E.hireInterim(s);
      if (s.round === 2 && E.selectTour && !s.director.tour) {
        E.selectTour(s, 0);
        E.settleTour(s, false);
      }
      const r = E.advanceRound(s);
      assert(r.ok, seed + " " + r.message);
    }
    if (mode && !s.gameOver) {
      await globalThis["FD_AI"].chatWithPersona(s, "coach", "我支持你", cfg);
      row["relation"] = s.coach?.relation || 0;
      await E.forecastGrowth(s, cfg);
      if (mode === "deep")
        assert(row["growthCalls"] && row["traitCalls"] && row["marketCalls"]);
    }
    Object.assign(row, {
      cash: s.cash,
      ffp: s.ffpMargin,
      wages: E.totalWage(s),
      value: s.squad.reduce((n, p) => n + p.market_value_m, 0),
      stars: s.squad.filter((p) => p.ability >= 90).length,
      size: s.squad.length,
      stop: s.gameOver?.title,
    });
    if (s.world) {
      Object.assign(row, {
        started:
          s.world.started -
          logs.slice(0, -1).reduce((n, r) => n + r.started, 0),
        closed:
          s.world.closed - logs.slice(0, -1).reduce((n, r) => n + r.closed, 0),
      });
      assert(!s.world.queue.some((q) => q.until < E.absTurn(s)));
    }
    if (s.gameOver || year === 10) break;
    const prev = new Map(s.squad.map((p) => [p.player_id, p.ability]));
    assert(E.nextSeason(s).ok);
    if (mode) {
      // 每次跨季丢弃运行时对象，以三个文件重建。导入入口也要能读同一快照。
      const bundle = E.snapshot(s);
      const folder = {
        getFileHandle: async (name) => ({
          getFile: async () => ({ text: async () => bundle.files[name] }),
        }),
      };
      const imported = E.decodeBundle(bundle);
      s = await E.readFolder(folder, bundle.id);
      assert.equal(s.season, year + 1);
      assert.equal(s.world.seq, imported.world.seq);
      row["restored"] = 1;
    }
    for (const p of s.squad) {
      if (prev.has(p.player_id))
        row.growth.push(p.ability - Number(prev.get(p.player_id)));
      if (p.profile) assert(p.ability <= p.profile.limit);
    }
  }
  return logs;
}
async function simulate() {
  const count = Number(process.env.CAREERS || 1000);
  for (let seed = 1; seed <= count; seed++) {
    const logs = await replay(seed);
    if (seed <= 3) assert.deepEqual(logs, await replay(seed));
    rows.push(...logs);
  }
  const report = [];
  for (let y = 0; y <= 10; y++) {
    const sample = y ? rows.filter((r) => r.year === y) : rows;
    const sum = (k) => sample.reduce((a, r) => a + (r[k] ?? 0), 0);
    const stats = (v) =>
      [0.5, 0.9].map(
        (p) => v.sort((a, b) => a - b)[Math.floor(v.length * p)] ?? null,
      );
    const pa = sample.flatMap((r) => r.intake);
    report.push({
      season: y || "总计",
      samples: sample.length,
      repeat: sum("repeat") / sum("normal"),
      missing: sum("miss") / sum("quota"),
      cards: sum("normal"),
      quota: sum("quota"),
      bands: [55, 70, 80, 85, 90, 95].map(
        (lo, i) =>
          pa.filter((n) => n >= lo && n < [70, 80, 85, 90, 95, 100][i]).length,
      ),
      signed: sum("signed") / pa.length,
      stars: sum("stars") / sum("size"),
      growth: stats(sample.flatMap((r) => r.growth)),
      loss: sample.filter((r) => r.ffp < 0).length / sample.length,
      started: sum("started"),
      closed: sum("closed"),
      ...Object.fromEntries(
        ["cash", "wages", "value", "ffp"].map((k) => [
          k,
          stats(sample.map((r) => r[k])),
        ]),
      ),
      ...(mode
        ? {
            mode,
            peak: Math.max(0, ...sample.map((r) => r.peak)),
            fallback: sum("fallback"),
            restores: sum("restored"),
            marketCalls: sum("marketCalls"),
            growthCalls: sum("growthCalls"),
            traitCalls: sum("traitCalls"),
            relation: stats(
              sample.filter((r) => r.relation != null).map((r) => r.relation),
            ),
            quote: stats(
              sample.filter((r) => r.quote != null).map((r) => r.quote),
            ),
          }
        : {}),
      stopped: sample.filter((r) => r.stop).length,
    });
  }
  const stops = {};
  for (const r of rows) if (r.stop) stops[r.stop] = (stops[r.stop] || 0) + 1;
  report[0].reasons = stops;
  const name = beforeDirector
    ? "before-director"
    : baseline
      ? "baseline"
      : mode
        ? "harness-" + mode
        : "career";
  fs.mkdirSync(reportsDir, { recursive: true });
  fs.writeFileSync(reportPath(name + ".log"), JSON.stringify(rows));
  fs.writeFileSync(
    reportPath(name + "-balance.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(report[0]);
  // 用两边都已到达的同种子同赛季配对，防止生存期差异扭曲比较。
  const baselineLog = reportPath("baseline.log");
  if (!baseline && !mode && fs.existsSync(baselineLog)) {
    const old = JSON.parse(fs.readFileSync(baselineLog, "utf8"));
    const key = (r) => r.seed + "-" + r.club + "-" + r.year;
    const prior = new Map(old.map((r) => [key(r), r]));
    const current = rows.filter((r) => prior.has(key(r)));
    function measures(list) {
      const sum = (k) => list.reduce((n, r) => n + r[k], 0);
      return {
        samples: list.length,
        repeat: sum("repeat") / sum("normal"),
        missing: sum("miss") / sum("quota"),
      };
    }
    const before = measures(current.map((r) => prior.get(key(r))));
    const after = measures(current);
    console.log({ before, after });
    assert(after.repeat <= before.repeat * 0.7);
    assert(after.missing <= before.missing + 0.05);
    fs.writeFileSync(
      reportPath("matched-balance.json"),
      JSON.stringify({ before, after }, null, 2),
    );
  }
}
void simulate();
