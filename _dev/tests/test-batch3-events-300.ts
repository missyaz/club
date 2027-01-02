// 实际离线包的事件调度器。--before=... 可与冻结的 100 条版本同种子配对。
const fs = require("node:fs");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const { validateEvents } = require("../tools/validate-events.ts");
const catalog = require("../tools/catalog.ts")();
console.log(validateEvents(catalog));

function loadEvents(path: string, old = false) {
  const html = fs.readFileSync(path, "utf8");
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const hooks = old ? "" : "eventProfileFactor,eventDecay,storyWeight,storyGroup,";
  const context: any = {};
  vm.compileFunction(script.replace("const Engine = {",
    "const Engine = {spawnEvents,eligibleStory," + hooks), ["globalThis"])(context);
  return context.FD_ENGINE;
}
const current = loadEvents("index.html");
assert.equal(current.EVENTS_DATA.length, 300);
const clubs = ["club_679", "eng_south_gulls", "club_23292170"];
const make = (engine, id, trial = 0) => {
  engine.setRng(engine.NEWGEN.stream("event-diversity/" + id + "/" + trial));
  return engine.newGame(id);
};

// 画像边界与升班马数据源。输入只读，不能往存档里塞一份过期快照。
{
  const s = make(current, clubs[0]);
  const read = () => current.clubEventProfile(s);
  assert.equal(read().repTier, "giant");
  assert.equal(read().promoted, false);
  s.board.isPromoted = true;
  assert.equal(read().promoted, false);
  s.world.leaguePromoted[s.league] = { [s.clubId]: { name: s.clubName } };
  assert.equal(read().promoted, true);
  for (const [rank, zone] of [[2, "title"], [3, "europe"], [6, "europe"], [7, "mid"],
    [14, "mid"], [15, "relegation"]]) {
    s.rank = rank;
    assert.equal(read().rankZone, zone);
  }
  for (const [age, group] of [[24, "young"], [24.5, "balanced"], [27.5, "balanced"], [28, "aging"]]) {
    for (const p of s.squad) p.age = age;
    assert.equal(read().ageProfile, group);
  }
  const snapshot = JSON.stringify(s);
  for (const ev of current.EVENTS_DATA.slice(0, 100)) {
    assert.equal(current.eventProfileFactor(read(), ev), 1);
  }
  assert.equal(JSON.stringify(s), snapshot);
  assert.equal(current.eventProfileFactor(read(), { league_tags: ["西甲"] }), 0);
  assert.equal(current.eventProfileFactor(read(), { club_tags: ["promoted"] }), 2.8);
  assert.equal(current.eventProfileFactor(read(), { archetype_tags: [read().archetype] }), 3);
  assert.deepEqual([0, 1, 2, 50].map(n => current.eventDecay(n, 30)), [1, 0.35, 0.2, 0.2]);
  assert.equal(current.eventDecay(50, 31), 0.05);
}

// 让一个没有市场目标的事件先被抽中，确认不消耗名额，不污染次数，不重用固定球员。
{
  const s = make(current, clubs[1]);
  s.round = 3;
  s.inboxEvents = [];
  for (const item of Object.values<any>(s.market)) item.gone = true;
  assert.equal(current.EVENTS_DATA[0].build(s), null);
  const rows = current.EVENTS_DATA;
  const target = rows.find(e => e.subject === "market" && !e.archetype_tags);
  assert.equal(target.build(s), null);
  assert.equal(rows.find(e => e.subject === "honors").when(s), false);
  const divergence = rows.find(e => e.subject === "divergence");
  assert.equal(divergence.when(s), false);
  s.director.tacticalDivergence = 2;
  assert.equal(divergence.when(s), true);
  const club = rows.find(e => e.no > 100 && e.handler === "club" && !e.subject &&
    !e.club_tags && !e.archetype_tags && !e.league_tags && e.rounds.includes(3));
  const saved = rows.splice(0, rows.length, { ...target, rounds: [3] }, club);
  current.setRng(() => 0.00001);
  s.eventIntensity = "drama";
  current.spawnEvents(s);
  assert.deepEqual(s.inboxEvents.map(e => e.eventId), [club.id]);
  assert.equal(s.career.director.eventCounts[target.id], undefined);
  assert.equal(s.career.director.eventCounts[club.id], 1);
  rows.splice(0, rows.length, ...saved);
}

// 在可执行状态下渲染新增的两百条并逐项结算，人物来自实际开档阵容。
{
  const s = make(current, clubs[0]);
  assert(current.academyAction(s, "keep", 0).ok);
  s.round = 3;
  s.cash = 500;
  s.world.former = [structuredClone(s.squad.at(-1))];
  s.squad[0].injuredRounds = 2;
  s.squad[1].age = 19;
  s.squad[2].age = 32;
  s.squad[2].wage_k = 900;
  const h = s.career.sim.heritage;
  h.honorYear = s.career.sim.year - 1;
  h.honors = Object.fromEntries(s.squad.slice(1, 4).map(p => [current.worldPersonKey(p), [2, 1]]));
  s.director.captain = s.squad[4].player_id;
  for (const ev of current.EVENTS_DATA.slice(100)) {
    const out = ev.build(s);
    assert(out && out.text && !/[{}]|undefined|NaN/.test(out.text), ev.id);
    const args = out.args;
    assert(ev.options.length >= 2);
    for (const opt of ev.options) {
      assert(opt.label.trim() && !/[{}]/.test(opt.label));
      assert(opt.can(s, args), ev.id);
      const copy = { ...s, coach: { ...s.coach } };
      const result = opt.resolve(copy, args);
      assert(result.text && !/[{}]|undefined|NaN/.test(result.text), ev.id);
    }
  }
}

// 固定开档人员和财务，隔离中途解雇、转会、赛程差异。只推进实际发卡轮和冷却时钟。
// 三季用于验收，延长到六季检验 36 回合冷却后触发过的卡片是否过度回流。
function sample(engine, id, trial: number) {
  const s = make(engine, id, trial);
  const seasons: any[][] = [];
  for (s.season = 1; s.season <= 6; s.season++) {
    const cards = [];
    for (s.round = 2; s.round <= 11; s.round++) {
      s.inboxEvents = [];
      engine.spawnEvents(s);
      for (const item of s.inboxEvents) {
        const ev = engine.EVENTS_DATA[item.no - 1];
        if (!ev) continue;
        assert(!/[{}]|undefined|NaN/.test(item.text), item.eventId);
        const specific = !!(ev.club_tags || ev.league_tags || ev.archetype_tags);
        if (specific) assert(engine.eventProfileFactor(engine.clubEventProfile(s), ev) > 1);
        cards.push({ id: ev.id, specific });
      }
    }
    seasons.push(cards);
  }
  return seasons;
}

function diversity(engine) {
  const trials = Array.from({ length: 8 }, (_, i) => clubs.map(id => sample(engine, id, i)));
  const flat = (years, n = 3) => years.slice(0, n).flat();
  const keys = (years, n = 3) => new Set(flat(years, n).map(card => card.id));
  const rate = (a, b) => Number((100 * a / b).toFixed(2));
  const teams = clubs.map((id, team) => {
    const groups = trials.map(r => r[team]);
    const total = groups.flatMap(y => flat(y));
    const unique = (n: number) => groups.reduce((v, y) => v + keys(y, n).size, 0);
    const counts = [0, 1, 2].map(i => groups.reduce((v, y) => v + y[i].length, 0));
    const six = groups.flatMap(y => flat(y, 6)).length;
    return {
      id, counts, distinctPerRun: unique(3) / groups.length,
      repeatPct: rate(total.length - unique(3), total.length),
      specificPct: rate(total.filter(card => card.specific).length, total.length),
      densityPct: rate(counts[2], counts[0]),
      sixSeasonRepeatPct: rate(six - unique(6), six),
    };
  });
  // 球队两两 Jaccard 重合率，各种子独立计算，避免把不同档案拼成一个大集合。
  let overlap = 0;
  for (const run of trials) {
    for (const [i, j] of [[0, 1], [1, 2], [0, 2]]) {
      const a = keys(run[i]);
      const b = keys(run[j]);
      overlap += [...a].filter(id => b.has(id)).length / new Set([...a, ...b]).size;
    }
  }
  const union = trials.reduce((n, run) =>
    n + new Set(run.flatMap(y => flat(y).map(card => card.id))).size, 0);
  return { teams, unionPerRun: union / trials.length, overlapPct: rate(overlap, trials.length * 3) };
}
const beforePath = process.argv.find(v => v.startsWith("--before="))?.slice(9);
const before = beforePath ? diversity(loadEvents(beforePath, true)) : null;
const after = diversity(current);
console.log(JSON.stringify({ before, after }));
assert(after.teams.every(team => team.specificPct >= 30 && team.densityPct >= 80));
if (before) {
  assert(after.overlapPct <= before.overlapPct * 0.75);
  for (const [i, team] of after.teams.entries()) {
    assert(team.repeatPct <= before.teams[i].repeatPct * 0.7);
    assert(team.sixSeasonRepeatPct <= before.teams[i].sixSeasonRepeatPct * 0.7);
  }
}
