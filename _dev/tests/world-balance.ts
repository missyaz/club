// 逐档并行，档内严格按玩家可用动作推进。每个 worker 独立加载旧版和当前离线包。
const fs = require("node:fs");
const {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} = require("node:worker_threads");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const baseline = "200222e";
// 三组平衡脚本共享 CAREERS，小样本单独输出，避免覆盖千档基准。
const count = Number(process.env.CAREERS ?? process.argv[2] ?? 1000);
const directory = count < 1000 ? "_dev/reports/preview" : "_dev/reports";
const report = directory + "/world-balance.json";
const series = [
  "cash",
  "wages",
  "ffp",
  "growth",
  "value",
  "stars",
  "fees",
  "worldDeals",
  "idle",
  "ms",
  "kb",
];
function bind(html: string, prior: boolean) {
  const src = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const extra = prior ? "" : "vacancyInfo,INTERVIEW_PLANS,";
  // 每个版本独立导出引擎，不让 VM 全局代理的属性访问成本混入回合耗时。
  const context: any = {};
  const instrumented = src
    .replace("const Engine = {", "const Engine = {snapshot,totalWage," + extra)
    .replace(
      "while (spawned < targetCount",
      "s.quota=Math.max(0,targetCount-spawned); while (spawned < targetCount",
    );
  vm.compileFunction(instrumented, ["globalThis"])(context);
  return context.FD_ENGINE;
}
function group(rows) {
  const out: any = { samples: rows.length };
  for (const k of series) {
    const values = rows
      .map((r) => r[k])
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    out[k] = [0.5, 0.9].map((q) =>
      values.length
        ? Math.round(values[Math.ceil(values.length * q) - 1] * 100) / 100
        : null,
    );
  }
  for (const k of [
    "normal",
    "repeat",
    "quota",
    "missing",
    "started",
    "closed",
    "signed",
    "intake",
    "over",
    "dismissed",
  ])
    out[k] = rows.reduce((n, r) => n + r[k], 0);
  return out;
}
function summarize(logs) {
  const rows = logs.flatMap((r) => r.rows);
  const by = (k: string) =>
    Object.fromEntries(
      Object.entries(
        rows.reduce((all, r) => {
          (all[r[k]] ??= []).push(r);
          return all;
        }, {}),
      ).map(([key, data]) => [key, group(data)]),
    );
  return {
    seeds: logs.length,
    complete: logs.filter((r) => r.rows.length === 10 && !r.error).length,
    errors: logs
      .filter((r) => r.error)
      .map(({ seed, error, trace }) => ({ seed, error, trace })),
    repeats: logs
      .filter((r) => r.firstRepeat)
      .map(({ seed, firstRepeat }) => [seed, firstRepeat]),
    gaps: logs.flatMap((r) => r.gaps),
    stops: logs
      .filter((r) => r.stop)
      .map(({ seed, stop, rows }) => [seed, rows.length, stop]),
    overall: group(rows),
    byYear: by("year"),
    byLeague: by("league"),
  };
}
function replay(E, club, seed, prior) {
  let x = seed;
  E.setRng(() => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296);
  const log: any = { seed, rows: [], trace: [], gaps: [] };
  const seen = new Map();
  try {
    let s = E.newGame(club);
    for (let year = 1; year <= 10; year++) {
      const start = performance.now();
      const skills = new Map(s.squad.map((p) => [p.player_id, p.ability]));
      const startStats = [s.world.started, s.world.closed];
      const row: any = {
        year,
        league: s.league,
        normal: 0,
        repeat: 0,
        quota: 0,
        missing: 0,
        idle: prior ? null : 0,
      };
      s.world.level = (seed % 5) + 1;
      const list = E.academyList(s);
      row.intake = list.length;
      row.signed = Number(E.academyAction(s, "keep", 0).ok);
      if (row.signed)
        E.academyAction(
          s,
          ["focus", "loan", "promote"][Math.floor(seed / 5) % 3],
          s.world.youth.length - 1,
        );
      if (!s.sponsor) E.chooseSponsor(s, "safe");
      const initialDeals = Object.keys(s.career.sim?.deals ?? {}).length;
      let turns = 0;
      while (!s.gameOver && s.round < 12) {
        assert(++turns <= 12);
        if (!s.coach) E.hireInterim(s);
        const ordinary = s.inboxEvents.filter(
          (e) => !e.isFlag && !e.isOwner && !e.isAI && ![13, 14].includes(e.no),
        );
        const quota = s.round === 1 ? 0 : (s.quota ?? 0);
        row.quota += quota;
        // 保留发生空额的具体回合和当季选项，方便区分剧情冷却与实际漏发。
        if (quota > ordinary.length) {
          row.missing += quota - ordinary.length;
          log.gaps.push({
            seed,
            clubId: s.clubId,
            year,
            round: s.round,
            quota,
            issued: ordinary.length,
            lossStreak: s.streak.lossStreak,
            trace: log.trace.filter(([season]) => season === year),
          });
        }
        for (const event of ordinary) {
          const turn = year * 12 + s.round;
          row.normal++;
          const fingerprint = s.clubId + "/" + event.eventId;
          if (turn - seen.get(fingerprint) < 36) {
            row.repeat++;
            log.firstRepeat ??= [
              s.clubId,
              event.eventId,
              seen.get(fingerprint),
              turn,
            ];
          }
          seen.set(fingerprint, turn);
        }
        for (const e of [...s.inboxEvents]) {
          if (s.gameOver) break;
          const pick = e.options.findIndex(
            (_, i) =>
              E.resolveEvent(s, e.uid, (seed + i) % e.options.length).ok,
          );
          assert(pick >= 0, e.eventId);
          log.trace.push([
            year,
            s.round,
            e.no,
            (seed + pick) % e.options.length,
          ]);
        }
        if (s.gameOver) break;
        if (!s.coach) E.hireInterim(s);
        if (s.round === 2 && !s.director.tour) {
          E.selectTour(s, 0);
          E.settleTour(s, false);
        }
        const step = E.advanceRound(s);
        assert(step.ok, step.message);
      }
      const bytes = Object.values<string>(E.snapshot(s).files).reduce(
        (n, b) => n + Buffer.byteLength(b),
        0,
      );
      Object.assign(row, {
        cash: s.cash,
        wages: E.totalWage(s),
        ffp: s.ffpMargin,
        over: Number(s.ffpMargin < 0),
        value: s.squad.reduce((n, p) => n + p.market_value_m, 0),
        stars:
          s.squad.filter((p) => p.ability >= 90).length /
          Math.max(1, s.squad.length),
        started: s.world.started - startStats[0],
        closed: s.world.closed - startStats[1],
        dismissed: Number(!!s.gameOver),
        kb: bytes / 1024,
        fees: s.seasonStats.bought + s.seasonStats.sold,
        worldDeals: prior
          ? null
          : Object.keys(s.career.sim.deals ?? {}).length - initialDeals,
      });
      if (s.gameOver) {
        if (prior) log.stop = s.gameOver.title;
        else {
          // 解雇后应聘当期首个符合声望的职位，空窗按实际推进计数。
          do {
            const step = E.advanceUnemployed(s);
            assert(step.ok, step.message);
            row.idle++;
            if (s.round !== 1) continue;
            for (const id of E.vacanciesNow(s)) {
              const info = E.vacancyInfo(s, id);
              const index = E.jobInterview(id).answers.indexOf(
                E.INTERVIEW_PLANS[info.owner],
              );
              E.applyVacancy(s, id);
              E.applyVacancy(s, id, index);
              const offer = E.respondVacancy(s, id, true);
              if (offer.ok) {
                s = offer.state;
                break;
              }
            }
            if (s.gameOver) log.stop = "新季无录用";
          } while (s.gameOver && !log.stop && row.idle <= 12);
        }
      } else {
        const step = E.nextSeason(s);
        assert(step.ok, step.message);
        const kept = s.squad.filter((p) => skills.has(p.player_id));
        row.growth =
          kept.reduce(
            (n, p) => n + p.ability - Number(skills.get(p.player_id)),
            0,
          ) / Math.max(1, kept.length);
      }
      row.ms = (performance.now() - start) / (turns + (row.idle ?? 0) + 1);
      log.rows.push(row);
      if (log.stop) break;
    }
    delete log.trace;
  } catch (error) {
    log.error = String(error.stack).slice(0, 500);
  }
  return log;
}
if (!isMainThread) {
  const before = bind(workerData.before, true);
  const after = bind(fs.readFileSync("index.html", "utf8"), false);
  const clubs = before.CLUBS_DB.clubs.map((c) => c.club_id);
  const added = after.CLUBS_DB.clubs
    .map((c) => c.club_id)
    .filter((id) => !clubs.includes(id));
  for (
    let i = workerData.id;
    i < workerData.n + (workerData.n >= 1000 ? added.length : 0);
    i += workerData.workers
  ) {
    const paired = i < workerData.n;
    const id = paired ? clubs[i % clubs.length] : added[i - workerData.n];
    parentPort.postMessage({
      before: paired ? replay(before, id, i + 1, true) : null,
      after: replay(after, id, i + 1, false),
    });
  }
} else {
  const before = require("node:child_process").execFileSync(
    "git",
    ["show", baseline + ":index.html"],
    { encoding: "utf8", maxBuffer: 32e6 },
  );
  const workers = Math.max(
    1,
    Math.min(require("node:os").availableParallelism() - 1, 9, count),
  );
  const results = [];
  const jobs = Array.from(
    { length: workers },
    (_, id) =>
      new Promise<void>((resolve, reject) => {
        const worker = new Worker(__filename, {
          workerData: { before, id, n: count, workers },
        });
        worker.on("message", (r) => {
          results.push(r);
          if (results.length % 100 === 0)
            console.log(results.length + " 档完成");
          if ((r.before?.error || r.after.error) && results.length <= 15)
            console.log(r.after.seed, r.before?.error, r.after.error);
        });
        worker.on("error", reject);
        worker.on("exit", (code) =>
          code ? reject(Error("回放进程退出 " + code)) : resolve(),
        );
      }),
  );
  Promise.all(jobs).then(() => {
    results.sort((a, b) => a.after.seed - b.after.seed);
    const out = {
      baseline,
      seedCount: count,
      target: 10,
      policy:
        "LCG 1..N，原 172 队轮换，新增队逐一追加。设施 1~5，首名青训轮换重点/租借/提拔，保守赞助，第一巡回，事件按种子循环选首个有效项。旧版解雇停止，新版待业至新季应聘首份有效工作。成对样本按开局匹配。数据为中位数和 P90，过线指 FFP<0，fees 为自队转会买卖总额，worldDeals 为世界交易数，旧版无世界交易或待业记 null，档案为三文件总 KiB。",
      before: summarize(results.filter((r) => r.before).map((r) => r.before)),
      after: summarize(results.slice(0, count).map((r) => r.after)),
      added: summarize(results.slice(count).map((r) => r.after)),
    };
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(report, JSON.stringify(out, null, 2) + "\n");
    for (const r of [out.before, out.after, out.added]) {
      console.log(
        r.seeds,
        r.complete,
        r.errors.length,
        JSON.stringify(r.overall),
      );
      if (r.errors.length) {
        console.log(r.errors[0].error);
        process.exitCode = 1;
      }
    }
  });
}
