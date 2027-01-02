// 使用同一套模拟器重放旧版与新版；同时提供被动玩家与基础经营策略两档基线。
const fs = require("node:fs");
const path = require("node:path");
// 经营策略报告单独保存，避免覆盖 Harness 回放数据。
const reportsDir = path.join(__dirname, "../reports/strategies", Number(process.env.CAREERS) < 1000 ? "preview" : "");
fs.mkdirSync(reportsDir, { recursive: true });
const reportPath = (name: string) => path.join(reportsDir, name);
const assert = require("node:assert/strict");
const baseline = process.argv.includes("--baseline");
const baselineFileArg = process.argv.find((a) =>
  a.startsWith("--baseline-file="),
);
const baselineFile = baselineFileArg
  ? baselineFileArg.slice("--baseline-file=".length)
  : process.argv.includes("--baseline-file")
    ? process.argv[process.argv.indexOf("--baseline-file") + 1]
    : null;
const onlyManaged = process.argv.includes("--managed-only");
const onlyPassive = process.argv.includes("--passive-only");
const html = baselineFile
  ? fs.readFileSync(baselineFile, "utf8")
  : baseline
    ? require("node:child_process").execFileSync(
        "git",
        ["show", "460a581:index.html"],
        { encoding: "utf8", maxBuffer: 32000000 },
      )
    : fs.readFileSync(path.join(__dirname, "../../index.html"), "utf8");
const script = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace(
    "while (spawned < targetCount",
    "s.quota = Math.max(0,targetCount-spawned); while (spawned < targetCount",
  )
  .replace(
    "const Engine = {",
    process.argv.includes("--follow-club")
      ? "const Engine = {totalWage,DOMESTIC_PAIRS,"
      : "const Engine = {totalWage,",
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
const POSITION_ACCEPTS = {
  GK: ["门将"],
  CB: ["中卫"],
  FB: ["边后卫"],
  CM: ["后腰", "中场"],
  W: ["边锋"],
  ST: ["前锋"],
};

function seedRng(seed) {
  let x = seed;
  E.setRng(() => (x = (Math.imul(1664525, x) + 1013904223) >>> 0) / 4294967296);
}

function countEntries(v) {
  if (!v) return 0;
  return Array.isArray(v) ? v.length : Object.keys(v).length;
}

/* ---------- 基础经营策略（仅用于 balance 基准，不进入生产逻辑） ---------- */

function starterIds(s) {
  const out = new Set();
  for (const p of E.selectBestXI(s).xi) out.add(p.player_id);
  for (const p of s.squad) {
    if (p.role_promise === "绝对核心" && (p.contract_years || 0) >= 2)
      out.add(p.player_id);
  }
  return out;
}

// 主力合同剩 1 年且薪资允许时按能力从高到低续约。
function manageRenewals(s, counts) {
  if (s.gameOver || s.negotiation || s.listing) return;
  const xi = new Set(E.selectBestXI(s).xi.map((p) => p.player_id));
  const targets = s.squad
    .filter(
      (p) =>
        (p.contract_years || 0) <= 1 &&
        (xi.has(p.player_id) || p.role_promise === "绝对核心"),
    )
    .sort(
      (a, b) => b.ability - a.ability || b.player_id.localeCompare(a.player_id),
    );
  for (const p of targets) {
    if (s.gameOver || s.negotiation || s.listing) break;
    if (E.wageRoom(s) <= 0) break;
    const res = E.startRenewal(s, p.player_id);
    if (!res || !res.ok) continue;
    const view = E.negotiationView(s);
    if (!view) {
      E.cancelNegotiation(s);
      continue;
    }
    const needed = Math.max(0, Number(view.requiredWage) - Number(p.wage_k));
    if (
      needed > E.wageRoom(s) ||
      Number(view.totalCash || 0) > E.usableCash(s)
    ) {
      E.cancelNegotiation(s);
      continue;
    }
    const set = E.setNegotiationField(s, "wage", view.requiredWage);
    if (!set || !set.ok) {
      E.cancelNegotiation(s);
      continue;
    }
    const done = E.submitContractOffer(s);
    if (done && done.ok && !s.negotiation) {
      counts.renewals++;
      continue;
    }
    if (s.negotiation) {
      if (s.negotiation.field === "medical") E.abortMedical(s);
      else E.cancelNegotiation(s);
    }
  }
}

function chooseSaleCandidate(s, xiIds) {
  if (s.squad.length <= 19) return null;
  const sellable = E.getSellablePlayers(s);
  const surplus = sellable.filter((p) => !xiIds.has(p.player_id));
  if (!surplus.length) return null;
  const vets = surplus
    .filter((p) => p.age >= 30)
    .sort(
      (a, b) => b.market_value_m - a.market_value_m || b.ability - a.ability,
    );
  if (vets.length) return vets[0];
  const youth = surplus
    .filter((p) => p.age <= 24)
    .sort(
      (a, b) => b.market_value_m - a.market_value_m || b.ability - a.ability,
    );
  if (youth.length) return youth[0];
  return (
    surplus
      .slice()
      .sort(
        (a, b) => b.market_value_m - a.market_value_m || b.ability - a.ability,
      )[0] || null
  );
}

function trySell(s, p) {
  const started = E.startListing(s, p.player_id);
  if (!started || !started.ok || !s.listing) {
    if (s.listing) E.cancelListing(s);
    return false;
  }
  const offers = s.listing.offers || [];
  const ranked = offers
    .filter((o) => o.kind === "cash")
    .sort((a, b) => b.immediate - a.immediate);
  const fallback = offers
    .filter((o) => (o.chance ?? 1) >= 0.99)
    .sort((a, b) => b.immediate - a.immediate);
  const pick = ranked[0] || fallback[0] || null;
  if (!pick) {
    E.cancelListing(s);
    return false;
  }
  const done = E.acceptListing(s, pick.id);
  if (!done || !done.ok) {
    if (s.listing) E.cancelListing(s);
    return false;
  }
  return true;
}

function windowTargets(s, needKeys, xi) {
  if (!s.coach) return [];
  const feeLimit = E.usableCash(s);
  const available = E.availableTargets(s).filter(
    (t) =>
      t.tactic_tags.includes(s.coach.tactic) &&
      E.effectiveAskingFee(s, t) <= feeLimit,
  );
  const xiAbility =
    xi.xi.reduce((sum, p) => sum + p.ability, 0) / Math.max(1, xi.xi.length);
  const score = (t) => {
    const covers = needKeys.some((k) =>
      (POSITION_ACCEPTS[k] || []).includes(t.position),
    );
    return (
      (covers ? 1000 : 0) +
      (t.true_ability >= xiAbility ? 200 : 0) +
      (t.potential > t.true_ability ? 20 : 0) +
      t.true_ability
    );
  };
  return available
    .slice()
    .sort(
      (a, b) =>
        score(b) - score(a) ||
        b.true_ability - a.true_ability ||
        a.player_id.localeCompare(b.player_id),
    );
}

function trySign(s, t) {
  if (s.gameOver || s.negotiation || s.listing) return false;
  if (E.wageRoom(s) <= 0) return false;
  const res = E.startNegotiation(s, t.player_id);
  if (!res || !res.ok) return false;
  const firstView = E.negotiationView(s);
  if (
    !firstView ||
    firstView.field === "contract" ||
    firstView.field === "medical"
  ) {
    E.cancelNegotiation(s);
    return false;
  }
  const fee = E.effectiveAskingFee(s, t);
  const setFee = E.setNegotiationField(s, "fixedFee", fee);
  if (!setFee || !setFee.ok) {
    E.cancelNegotiation(s);
    return false;
  }
  const club = E.submitClubOffer(s);
  if (
    !club ||
    !club.ok ||
    !s.negotiation ||
    s.negotiation.field !== "contract"
  ) {
    if (s.negotiation) E.cancelNegotiation(s);
    return false;
  }
  const view = E.negotiationView(s);
  if (!view) {
    E.cancelNegotiation(s);
    return false;
  }
  if (
    Number(view.totalCash || 0) > E.usableCash(s) ||
    Number(view.requiredWage) > E.wageRoom(s)
  ) {
    E.cancelNegotiation(s);
    return false;
  }
  const setWage = E.setNegotiationField(s, "wage", view.requiredWage);
  if (!setWage || !setWage.ok) {
    E.cancelNegotiation(s);
    return false;
  }
  const done = E.submitContractOffer(s);
  if (done && done.ok && !s.negotiation) return true;
  if (s.negotiation) {
    if (s.negotiation.field === "medical") E.abortMedical(s);
    else E.cancelNegotiation(s);
  }
  return false;
}

function manageCoach(s, counts) {
  if (s.gameOver || !s.coach || s.apUsesThisRound.talk_coach) return;
  if (E.powerStage(s) >= 1) {
    const res = E.apTalkCoach(s, "pressure");
    if (res && res.ok) counts.coachActions = (counts.coachActions || 0) + 1;
  } else if (s.coach.relation < 32) {
    const res = E.apTalkCoach(s, "soothe");
    if (res && res.ok) counts.coachActions = (counts.coachActions || 0) + 1;
  }
}

function manageWindow(s, counts, memo) {
  const key = E.currentWindowKey(s);
  if (memo.windowDone.has(key)) return;
  memo.windowDone.add(key);

  // 财政止损：FFP 安全垫低于 5M 时先处理非首发高价值老将，再考虑青训资产。
  let sold = 0;
  while (
    s.ffpMargin < 5 &&
    sold < 2 &&
    E.isWindowOpen(s) &&
    !s.negotiation &&
    !s.listing
  ) {
    const xiIds = new Set(E.selectBestXI(s).xi.map((p) => p.player_id));
    const pick = chooseSaleCandidate(s, xiIds);
    if (!pick) break;
    if (!trySell(s, pick)) break;
    sold++;
    counts.sales++;
  }

  if (s.gameOver || !s.coach || s.negotiation || s.listing) return;
  if (!E.isWindowOpen(s)) return;
  const xi = E.selectBestXI(s);
  const pb = E.powerBreakdown(s);
  const needKeys = xi.slots.filter((sl) => !sl.exact).map((sl) => sl.key);
  const need =
    pb.gkMissing || pb.outOfPositionCount > 0 || E.tacticFit(s) < 0.7;
  if (!need) return;
  const candidates = windowTargets(s, needKeys, xi).slice(0, 3);
  for (const t of candidates) {
    if (!E.isWindowOpen(s) || s.gameOver || s.negotiation || s.listing) break;
    if (trySign(s, t)) {
      counts.transfers++;
      break;
    }
  }
}

/* ---------- 回放 ---------- */

// 可选的十季跟踪只观察原俱乐部。离任后按待业时钟让 AI 接管，不改考核或强行续任。
const followClub = process.argv.includes("--follow-club");
function clubAssets(finance, players) {
  return finance.cash + players.reduce((n, p) => n + p.market_value_m, 0)
    + (finance.receivables ?? []).reduce((n, item) => n + item.amount, 0)
    - (finance.payables ?? []).reduce((n, item) => n + item.amount, 0);
}

function followAfterExit(s, logs) {
  const last = logs.at(-1);
  const follow = [];
  for (let year = last.year + Number(!!last.rank); year <= 10; year++) {
    while (s.season < year || s.round < 12) {
      const step = E.advanceUnemployed(s);
      assert(step.ok, step.message);
    }
    const sim = s.career.sim;
    const record = sim.heritage.clubs[s.clubId].seasons[year];
    const netAssets = clubAssets(sim.clubs[s.clubId], E.worldRoster(s, s.clubId));
    assert(Number.isFinite(netAssets));
    // 英格兰第三级只有轮换席位，既无赛程也无终榜，不能给它捏造排名或积分。
    if (!record?.rank) {
      assert(s.career.director.england.reserve.includes(s.clubId));
      follow.push({ year, league: "英甲", netAssets });
    } else {
      assert(record.rank && Number.isFinite(record.points));
      follow.push({ year, league: record.league, rank: record.rank, points: record.points, netAssets });
    }
  }
  last.follow = follow;
}

function replay(seed, strategy) {
  seedRng(seed);
  const club = clubs[seed % clubs.length];
  const s = E.newGame(club);
  const managed = strategy === "managed";
  const seen = new Map();
  const people = new Map();
  const fingerprints = new Map();
  const blackmailSeasons = new Set<number>();
  const logs = [];
  const memo = { windowDone: new Set() };
  for (let year = 1; year <= 10; year++) {
    const row = {
      seed,
      club,
      league: s.league,
      year,
      normal: 0,
      repeat: 0,
      miss: 0,
      quota: 0,
      actions: [],
      signed: 0,
      intake: [],
      growth: [],
      strategy,
    };
    const counts = { transfers: 0, renewals: 0, sales: 0 };
    const trace = process.env.TRACE_SEED === String(seed);
    logs.push(row);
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
    if (managed) manageRenewals(s, counts);
    while (!s.gameOver && s.round < 12) {
      if (!s.coach) E.hireInterim(s);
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
        const trustBeforeEvent = s.trust;
        const chosen = e.options.findIndex(
          (_, i) => E.resolveEvent(s, e.uid, (seed + i) % e.options.length).ok,
        );
        if (chosen < 0) {
          if (!baseline) throw Error(seed + " " + e.eventId);
          row["stop"] = "旧版无可用选项 " + e.eventId;
          return logs;
        }
        row.actions.push([s.round, e.no, (seed + chosen) % e.options.length]);
        if (trace)
          console.error(
            "EVENT",
            "y" + year,
            "r" + s.round,
            "no" + e.no,
            chosen,
            e.options[chosen] && e.options[chosen].label,
            "trust",
            trustBeforeEvent,
            "->",
            s.trust,
            "cash",
            s.cash,
            "ffp",
            s.ffpMargin,
          );
        assert(!E.resolveEvent(s, e.uid, 0).ok);
      }
      if (s.gameOver) break;
      if (!s.coach) E.hireInterim(s);
      if (managed) manageCoach(s, counts);
      if (managed && E.isWindowOpen(s)) manageWindow(s, counts, memo);
      if (s.gameOver) break;
      if (process.env.DEBUG_BALANCE && (s.negotiation || s.listing)) {
        console.error(
          "OPEN_STATE",
          seed,
          year,
          s.round,
          s.negotiation && s.negotiation.field,
          s.listing && s.listing.playerId,
        );
      }
      const trustBeforeRound = s.trust;
      if (s.round === 2 && E.selectTour && !s.director.tour) {
        E.selectTour(s, 0);
        E.settleTour(s, false);
      }
      const r = E.advanceRound(s);
      assert(r.ok, seed + " " + r.message);
      if (trace)
        console.error(
          "ROUND",
          "y" + year,
          "r" + s.round,
          "trust",
          trustBeforeRound,
          "->",
          s.trust,
          "cash",
          s.cash,
          "ffp",
          s.ffpMargin,
          "rank",
          s.rank,
        );
    }
    if (trace && s.audit)
      console.error(
        "AUDIT",
        year,
        JSON.stringify({
          finalRank: s.audit.finalRank,
          target: s.audit.target,
          trustBefore: s.audit.trustBefore,
          trustDelta: s.audit.trustDelta,
          newTrust: s.audit.newTrust,
          notes: s.audit.notes,
          fired: !!s.gameOver,
        }),
      );
    Object.assign(row, {
      cash: s.cash,
      ffp: s.ffpMargin,
      wages: E.totalWage(s),
      value: s.squad.reduce((n, p) => n + p.market_value_m, 0),
      // 只计可观察资产与已签分期，排除尚未兑现的奖金。
      netAssets: clubAssets(s, s.squad),
      stars: s.squad.filter((p) => p.ability >= 90).length,
      size: s.squad.length,
      stop: s.gameOver?.title,
    });
    if (managed) Object.assign(row, counts);
    if (s.audit) {
      Object.assign(row, {
        rank: s.audit.finalRank,
        points: s.table.player.pts,
        target: s.audit.target,
        trust: s.audit.newTrust,
        trustBefore: s.audit.trustBefore,
        trustDelta: s.audit.trustDelta,
        met: s.audit.met,
        wagePenaltyTier: s.audit.wagePenaltyTier,
      });
    }
    if (!baseline && s.world) {
      Object.assign(row, {
        history: countEntries(s.world.history),
        historyChars: JSON.stringify(s.world.history || {}).length,
        facts: Array.isArray(s.world.facts) ? s.world.facts.length : 0,
        debt: Math.max(0, -Number(s.cash || 0)),
      });
    }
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
    for (const p of s.squad) {
      if (prev.has(p.player_id))
        row.growth.push(p.ability - Number(prev.get(p.player_id)));
      if (p.profile) assert(p.ability <= p.profile.limit);
    }
  }
  if (followClub && s.gameOver) followAfterExit(s, logs);
  return logs;
}

/* ---------- 报告 ---------- */

function legacyReport(rows) {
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
      stopped: sample.filter((r) => r.stop).length,
    });
  }
  const stops = {};
  for (const r of rows) if (r.stop) stops[r.stop] = (stops[r.stop] || 0) + 1;
  report[0].reasons = stops;
  return report;
}

function buildReport(rows) {
  const report = legacyReport(rows);
  const pct = (v) => {
    const a = v.slice().sort((x, y) => x - y);
    if (!a.length) return [null, null];
    return [0.5, 0.9].map(
      (p) => a[Math.min(a.length - 1, Math.floor(a.length * p))],
    );
  };
  for (let y = 0; y <= 10; y++) {
    const sample = y ? rows.filter((r) => r.year === y) : rows;
    const sum = (k) => sample.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    Object.assign(report[y], {
      history: pct(sample.map((r) => Number(r.history) || 0)),
      historyChars: pct(sample.map((r) => Number(r.historyChars) || 0)),
      facts: pct(sample.map((r) => Number(r.facts) || 0)),
      debt: pct(sample.map((r) => Math.max(0, -Number(r.cash) || 0))),
      transfer: sum("transfers"),
      renewals: sum("renewals"),
      sales: sum("sales"),
    });
  }
  const first = rows.filter((r) => r.year === 1);
  const firstStops = first.filter((r) => r.stop).length;
  const firstAudit = first.filter(
    (r) => r.stop && r.stop.includes("审计"),
  ).length;
  report[0].firstSeasonStopped = firstStops;
  report[0].firstSeasonSurvival = first.length
    ? 1 - firstStops / first.length
    : null;
  report[0].firstSeasonAuditStopRate = first.length
    ? firstAudit / first.length
    : null;
  report[0].strategy = rows[0] && rows[0].strategy;
  return report;
}

function overallSummary(report) {
  const o = report[0];
  return {
    strategy: o.strategy,
    samples: o.samples,
    firstSeasonSurvival: o.firstSeasonSurvival,
    firstSeasonAuditStopRate: o.firstSeasonAuditStopRate,
    stopped: o.stopped,
    reasons: o.reasons,
    cash: o.cash,
    wages: o.wages,
    value: o.value,
    ffp: o.ffp,
    debt: o.debt,
    history: o.history,
    historyChars: o.historyChars,
    facts: o.facts,
    losses: o.loss,
    transfers: o.transfer,
    renewals: o.renewals,
    sales: o.sales,
  };
}

const count = Number(process.env.CAREERS || 1000);

if (baseline) {
  const rows = [];
  for (let seed = 1; seed <= count; seed++) {
    const logs = replay(seed, "passive");
    if (seed <= 3) assert.deepEqual(logs, replay(seed, "passive"));
    rows.push(...logs);
  }
  const report = legacyReport(rows);
  fs.writeFileSync(reportPath("baseline.log"), JSON.stringify(rows));
  fs.writeFileSync(
    reportPath("baseline-balance.json"),
    JSON.stringify(report, null, 2),
  );
  console.log(report[0]);
  process.exit(0);
}

const { Worker, isMainThread, parentPort, workerData } = require("node:worker_threads");

// 同一生涯的十个赛季保持串行。每个线程独立加载引擎和随机流，不共享存档。
if (isMainThread) {
  void runReports();
} else {
  const { first, step, strategy } = workerData;
  for (let seed = first; seed <= count; seed += step) {
    const logs = replay(seed, strategy);
    if (seed <= 3) assert.deepEqual(logs, replay(seed, strategy));
    parentPort.postMessage({ seed, logs });
  }
}

async function runStrategy(strategy: "passive" | "managed") {
  const parallel = require("node:os").availableParallelism();
  const step = Math.min(count, Math.max(1, parallel - 1), 8);
  const careers = new Array(count);
  let completed = 0;
  await Promise.all(Array.from({ length: step }, (_, i) =>
    new Promise<void>((resolve, reject) => {
      const worker = new Worker(__filename, {
        argv: process.argv.slice(2),
        workerData: { first: i + 1, step, strategy },
      });
      worker.on("message", ({ seed, logs }) => {
        // 按种子顺序写入，避免线程完成顺序改变配对、汇总和日志。
        careers[seed - 1] = logs;
        completed++;
        if (completed % 100 === 0) console.log(strategy, completed, "/", count);
      });
      worker.on("error", reject);
      worker.on("exit", (code) => {
        if (code) reject(Error("策略回放线程退出 " + code));
        else resolve();
      });
    }),
  ));
  assert.equal(completed, count);
  const rows = careers.flat();
  return { rows, report: buildReport(rows) };
}

async function runReports() {
  let passive = null;
  let managed = null;
  if (!onlyManaged) {
    passive = await runStrategy("passive");
    fs.writeFileSync(reportPath("passive.log"), JSON.stringify(passive.rows));
    fs.writeFileSync(
      reportPath("passive-balance.json"),
      JSON.stringify(passive.report, null, 2),
    );
    fs.writeFileSync(reportPath("career.log"), JSON.stringify(passive.rows));
    fs.writeFileSync(
      reportPath("career-balance.json"),
      JSON.stringify(passive.report, null, 2),
    );
    console.log(passive.report[0]);
    if (fs.existsSync(reportPath("baseline.log"))) {
      const old = JSON.parse(fs.readFileSync(reportPath("baseline.log"), "utf8"));
      const key = (r) => r.seed + "-" + r.club + "-" + r.year;
      const prior = new Map(old.map((r) => [key(r), r]));
      const current = passive.rows.filter((r) => prior.has(key(r)));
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

  if (!onlyPassive) {
    managed = await runStrategy("managed");
    fs.writeFileSync(reportPath("managed.log"), JSON.stringify(managed.rows));
    fs.writeFileSync(
      reportPath("managed-balance.json"),
      JSON.stringify(managed.report, null, 2),
    );
    console.log(managed.report[0]);
  }

  if (passive && managed) {
    // 只配对相同开局且双方都完成考核的赛季，解雇后的缺失值不计零。
    const key = (r) => [r.seed, r.club, r.year].join("/");
    const peers = new Map<string, any>(
      passive.rows.filter((r) => r.rank).map((r) => [key(r), r]),
    );
    const paired = managed.rows.filter((r) => r.rank && peers.has(key(r)));
    function metrics(rows) {
      const mean = (field) => rows.length
        ? rows.reduce((n, r) => n + r[field], 0) / rows.length
        : null;
      return { samples: rows.length, rank: mean("rank"), points: mean("points"), netAssets: mean("netAssets") };
    }
    const matched = {
      passive: metrics(paired.map((r) => peers.get(key(r)))),
      managed: metrics(paired),
    };
    function decade(rows) {
      const seasons = rows.filter(r => r.rank).concat(rows.flatMap(r =>
        (r.follow || []).map(item => ({ seed: r.seed, club: r.club, ...item })),
      ));
      assert.equal(new Set(seasons.map(key)).size, count * 10);
      const top = seasons.filter(r => E.DOMESTIC_PAIRS.some(pair => pair.top === r.league));
      const reserve = seasons.filter(r => r.league === "英甲").length;
      const summary = {
        seasons: seasons.length,
        top: top.length,
        second: seasons.length - top.length - reserve,
        reserve,
        netAssets: seasons.reduce((total, r) => total + r.netAssets, 0) / seasons.length,
      };
      return { top, summary };
    }
    function compareDecade() {
      // 去掉层级差异，不将次级联赛名次与顶级联赛混算。资产覆盖全部十季。
      const left = decade(passive.rows);
      const right = decade(managed.rows);
      const index = new Map<string, any>(left.top.map(r => [key(r), r]));
      const both = right.top.filter(r => index.has(key(r)));
      return {
        passive: { ...left.summary, matchedTop: metrics(both.map(r => index.get(key(r)))) },
        managed: { ...right.summary, matchedTop: metrics(both) },
      };
    }
    const summary = {
      matched,
      decade: followClub ? compareDecade() : undefined,
      careers: count,
      clubs,
      passive: overallSummary(passive.report),
      managed: overallSummary(managed.report),
      deltas: {
        firstSeasonSurvival:
          managed.report[0].firstSeasonSurvival -
          passive.report[0].firstSeasonSurvival,
        stopped: managed.report[0].stopped - passive.report[0].stopped,
        medianCash: managed.report[0].cash[0] - passive.report[0].cash[0],
        medianValue: managed.report[0].value[0] - passive.report[0].value[0],
        medianWages: managed.report[0].wages[0] - passive.report[0].wages[0],
        medianFfp: managed.report[0].ffp[0] - passive.report[0].ffp[0],
        historyMedian:
          managed.report[0].history[0] - passive.report[0].history[0],
        // 分季报表沿用单数 transfer，汇总使用复数 transfers，避免写入 undefined 漏掉成交数。
        transfers: managed.report[0].transfer,
        renewals: managed.report[0].renewals,
        sales: managed.report[0].sales,
      },
    };
    fs.writeFileSync(
      reportPath("balance-report.json"),
      JSON.stringify(summary, null, 2),
    );
    console.log("strategy comparison", JSON.stringify(summary.deltas));
  }
}
