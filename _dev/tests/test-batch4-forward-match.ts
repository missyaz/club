const assert = require("node:assert/strict");
const { E, seed, s, opponent, starters, prepare, verifyPeriods } = require("./match-fixture.ts");

const shotResults = new Set(["goal", "save", "miss", "post", "blocked"]);
const directStats = {
  goal: "score", save: "saves", post: "post", blocked: "blocked", offside: "offside",
  foul: "fouls", corner: "corners", yellow: "yellow", red: "red",
};

// 独立从文字事件记账。扑救记在守方，射门、射正和 xG 都归攻方。
function verifySnapshot(t, state) {
  const stats: Record<string, number[]> = {
    shots: [0, 0], target: [0, 0], changes: [0, 0], misses: [0, 0], xg: [0, 0],
  };
  for (const key of Object.values(directStats)) stats[key] = [0, 0];
  for (const e of t.events) {
    if (e.minute > state.minute) break;
    if (directStats[e.kind]) stats[directStats[e.kind]][e.side]++;
    if (e.incoming) stats.changes[e.side]++;
    if (!shotResults.has(e.kind) && e.kind !== "shot") continue;
    const attack = e.kind === "save" ? 1 - e.side : e.side;
    stats.shots[attack]++;
    if (e.kind === "goal" || e.kind === "save") stats.target[attack]++;
    if (e.kind === "miss" || e.kind === "shot") stats.misses[attack]++;
    assert(e.xg > 0 && e.xg <= 1, "每次真实射门都应有单独的 xG");
    stats.xg[attack] += e.xg;
  }
  for (const key of [...Object.values(directStats), "shots", "target", "changes"]) {
    assert.deepEqual(state[key], stats[key], t.seed + " · " + state.minute + "′ " + key);
  }
  for (const side of [0, 1]) {
    const target = state.score[side] + state.saves[1 - side];
    const shots = target + state.post[side] + state.blocked[side] + stats.misses[side];
    assert.equal(state.target[side], target);
    assert.equal(state.shots[side], shots);
    assert(Math.abs(state.xg[side] - stats.xg[side]) < 0.0051, "xG 只能来自已发生的射门");
  }
  assert.equal(state.possession[0] + state.possession[1], 100);
  assert(state.possession.every(n => n >= 0 && n <= 100));
}

function checkClock(t, rows) {
  let previous = 0;
  for (const item of rows) {
    assert(Number.isInteger(item.minute) && item.minute >= 1 && item.minute <= t.end);
    assert(item.side === 0 || item.side === 1);
    const extra = item.added ?? 0;
    if (extra && item.minute <= 45) {
      assert(item.minute === 45 && extra >= 1 && extra <= t.firstAdded);
    }
    const at = item.minute + (item.minute > 45 ? t.firstAdded : extra);
    assert(at >= previous, "事件或动作时间倒退");
    previous = at;
  }
}

function verifyTimeline(t, minute: number) {
  verifyPeriods(t);
  assert.equal(t.htState.minute, 45);
  assert.equal(t.ftState.minute, t.end);
  checkClock(t, t.steps);
  checkClock(t, t.events);
  const stepShots = [0, 0];
  for (let i = 0; i < t.steps.length; i++) {
    const step = t.steps[i];
    for (const value of [step.x, step.y, step.tx, step.ty]) {
      assert(Number.isFinite(value) && value >= 0 && value <= 1, "坐标必须在球场内");
    }
    if (step.kind !== "shot") continue;
    stepShots[step.side]++;
    assert(shotResults.has(t.steps[i + 1]?.kind), "射门动作必须接一个终局动作");
  }
  assert.deepEqual(stepShots, t.ftState.shots);
  // 同一分钟可能先助攻后换下，按真实顺序维护名单，再与该分钟结束时的画面交叉核对。
  const players = t.teams.map(team => new Map(team.players.map(p => [p.key, p])));
  const pitch = t.teams.map(team => new Set(team.players.slice(0, team.starters).map(p => p.key)));
  const played = pitch.map(lineup => new Set(lineup));
  const reds = [0, 0];
  // 顺序遍历动作而不是按整分钟取人，避免同分钟的换人、红牌改变上一脚球的身份。
  let cursor = 0;
  function verifyActors(last: number) {
    while (cursor <= last) {
      const action = t.steps[cursor++];
      assert(pitch[action.side].has(action.player), t.seed + " 动作执行人已离场 " + action.kind);
    }
  }
  let changed = false;
  for (const [index, e] of t.events.entries()) {
    if (e.step != null) verifyActors(e.step);
    const side = e.side;
    const active = pitch[side];
    if (e.player || ["goal", "yellow", "red", "save", "sub", "injury"].includes(e.kind)) {
      assert(active.has(e.player), t.seed + " " + e.minute + "′ " + e.kind + " 当事人不在场");
    }
    if (e.assist) {
      assert.equal(e.kind, "goal");
      assert(e.player !== e.assist && active.has(e.assist));
    }
    if (e.kind === "save") {
      // 门将伤退后可由场上队员临时守门。按当时槽位核对，不用注册主位置替代。
      const lineup = E.pitchPlayers(t, side, e.minute, e.step);
      const anchors = E.pitchFormation(t.teams[side], lineup);
      const slot = lineup.findIndex(p => p?.key === e.player);
      assert.equal(anchors[slot].position, "门将");
      assert(pitch[1 - side].has(e.shooter));
    }
    if (shotResults.has(e.kind)) {
      const step = t.steps[e.step];
      assert.equal(step.kind, e.kind);
      assert.equal(step.minute, e.minute);
      const attempt = t.steps[e.step - 1];
      assert.equal(attempt.kind, "shot");
      assert.equal(attempt.player, e.kind === "save" ? e.shooter : e.player);
      assert.equal(attempt.side, e.kind === "save" ? 1 - side : side);
      if (e.kind === "blocked") assert(pitch[1 - side].has(step.player));
    }
    if (e.kind === "red" || e.kind === "sub" || e.kind === "injury") {
      changed = true;
      assert(active.delete(e.player));
      if (e.kind === "red") {
        reds[side]++;
        assert(!e.incoming, "红牌不得直接补人");
      }
      if (e.kind === "sub") assert(e.incoming);
      if (e.incoming) {
        assert(players[side].has(e.incoming) && !played[side].has(e.incoming));
        active.add(e.incoming);
        played[side].add(e.incoming);
      }
      assert(active.size <= t.teams[side].starters - reds[side]);
    }
    if (changed && t.events[index + 1]?.minute !== e.minute) {
      for (const n of [0, 1]) {
        const visible = E.pitchPlayers(t, n, e.minute);
        assert.deepEqual(new Set(visible.filter(Boolean).map(p => p.key)), pitch[n]);
        const points = E.pitchFormation(t.teams[n], visible);
        assert.equal(points.filter(Boolean).length, pitch[n].size);
      }
      changed = false;
    }
  }
  verifyActors(t.steps.length - 1);
  for (const side of [0, 1]) {
    // 个人统计必须只来自实际出场者，不把计划出场的替补提前记到赛后。
    const records = t.ftState.players[side];
    assert.deepEqual(new Set(Object.keys(records)), played[side]);
    for (const key of Object.keys(records)) {
      const line = records[key];
      const involved = t.events.filter(e => e.side === side && e.player === key);
      const count = kind => involved.filter(e => e.kind === kind).length;
      assert.equal(line.goals, count("goal"));
      assert.equal(line.assists, t.events.filter(e => e.kind === "goal" && e.assist === key).length);
      assert.equal(line.saves, count("save"));
      const position = players[side].get(key).position;
      const defense = ["门将", "中卫", "边后卫"].includes(position);
      assert.equal(line.clean, Number(defense && !t.ftState.score[1 - side]));
      // 用整数十分制反算评分。扑出点球共加 9 个十分，不叠加普通扑救的 2 个十分。
      const savedPens = involved.filter(e => e.kind === "save" && e.penalty).length;
      const tenths = 60 + 7 * line.clean - (defense ? 2 * t.ftState.score[1 - side] : 0)
        + 11 * line.goals + 7 * line.assists + 2 * line.saves + 7 * savedPens
        - 15 * count("red") - 3 * count("yellow") - 4 * count("mistake");
      assert.equal(line.rating, Math.max(10, Math.min(100, tenths)) / 10);
      const enter = t.events.find(e => e.side === side && e.incoming === key);
      const leave = involved.find(e => ["red", "sub", "injury"].includes(e.kind));
      const clock = e => e.minute + (e.minute > 45 ? t.firstAdded : e.added ?? 0);
      const exit = leave ? clock(leave) : t.end + t.firstAdded;
      assert.equal(line.minutes, exit - (enter ? clock(enter) : 0));
    }
    const goals = t.events.filter(e => e.side === side && e.kind === "goal");
    const actual = E.matchScorers(t, side, false);
    assert.deepEqual(actual, goals.map(e => ({ goal: e.player, assist: e.assist })));
  }
  verifySnapshot(t, t.htState);
  verifySnapshot(t, t.ftState);
  verifySnapshot(t, E.matchSnapshot(t, minute));
  assert.deepEqual(t.xg, t.ftState.xg);
}

// 旧式战报没有 steps。离屏画布也没有 window、document、setLineDash 或 ellipse。
function verifyPlayback(t) {
  let frames = 0;
  const finite = (...args: number[]) => assert(args.every(Number.isFinite));
  const ctx = {
    beginPath() {}, save() {}, restore() {}, fill() {}, stroke() {},
    fillRect: finite, strokeRect: finite, moveTo: finite, lineTo: finite,
    setTransform: finite, translate: finite, scale: finite,
    arc(x, y, radius) {
      finite(x, y, radius);
    },
    drawImage() {
      frames++;
    },
    fillText(text, x, y) {
      finite(x, y);
    },
    measureText(text) {
      return { width: String(text).length * 12 };
    },
  };
  const createCanvas = () => ({ getContext: () => ctx });
  const draw = E.pitchRenderer(createCanvas(), { createCanvas, pixels: 375 });
  const legacy = structuredClone(t);
  delete legacy.steps;
  delete legacy.firstAdded;
  delete legacy.ftState.players;
  for (const team of legacy.teams) delete team.slotOrder;
  for (const event of legacy.events) {
    delete event.step;
    delete event.xg;
  }
  for (const timeline of [t, legacy]) {
    const before = JSON.stringify(timeline);
    const previous = frames;
    for (const minute of [1, 45, 46, timeline.end]) {
      draw(timeline, minute, 0.4);
    }
    assert(frames > previous);
    assert.equal(JSON.stringify(timeline), before, "重播不能修改进程或结算");
    assert.deepEqual(E.matchSnapshot(timeline, timeline.end).score, t.ftState.score);
  }
  assert.deepEqual(E.branchTimeline(legacy, "quiet").ftState.score, t.ftState.score);
}

// 相同种子用两个矛盾的旧比分参数，验证事件和比分只来自正向推演。
const prepareNormal = prepare(starters, 0);
const original = prepareNormal("repeat");
assert.deepEqual(original, prepareNormal("repeat", false, 19));
assert.notDeepEqual(original.steps, prepareNormal("different").steps);
const legacyScore = () => E.simulateScore(5, E.NEWGEN.stream(seed + "/legacy"));
assert.deepEqual(legacyScore(), legacyScore());
verifyPlayback(original);

// 比较 JSON 往返后的分叉。初始集体状态、上半场补时、球员和事件不能被新决定改写。
function verifyInterval(source) {
  const serialized = JSON.stringify(source);
  const beforeBreak = items => items.filter(item => item.minute <= 45);
  for (const choice of ["quiet", "bonus", "protect", "pr"]) {
    const replay = JSON.parse(serialized);
    const branch = E.branchTimeline(replay, choice);
    assert.equal(branch.htChoice, choice);
    assert.equal(branch.firstAdded, source.firstAdded);
    assert.deepEqual(beforeBreak(branch.events), beforeBreak(replay.events));
    assert.deepEqual(beforeBreak(branch.steps), beforeBreak(replay.steps));
    assert.deepEqual(branch.htState, replay.htState);
    assert.deepEqual(branch.momentum.slice(0, 45), replay.momentum.slice(0, 45));
    assert.equal(JSON.stringify(branch), JSON.stringify(E.branchTimeline(source, choice)));
    assert.equal(JSON.stringify(replay), serialized);
    assert.equal(JSON.stringify(source), serialized);
    verifyTimeline(branch, 46);
    if (choice === "pr" || choice === "quiet") {
      assert.deepEqual(branch.ftState.score, source.ftState.score);
      assert(branch.ftState.support[source.managed] >= source.ftState.support[source.managed]);
    }
    if (choice === "bonus") assert.notDeepEqual(branch.xg, source.xg);
    if (choice === "protect") {
      const firstSub = t => t.events.find(e => e.kind === "sub" && e.side === t.managed);
      assert(firstSub(branch).minute < firstSub(source).minute);
    }
  }
}
verifyInterval(original);

// 再从赛程入口检查直播、快进与挂起恢复，三者都必须返回动作时间线里的比分。
function fixture(mode: string, restored?) {
  const state = structuredClone(s);
  state.matchDay = { mode, speed: 1, stopAtHalf: true };
  if (restored) state.liveMatch = restored;
  const home = E.matchSide(state, state.clubId, state.league, false);
  const away = E.matchSide(state, opponent, state.league, false);
  const meta = { competition: state.league, label: "联赛第 1 轮", focus: "", round: 1, kind: "league" };
  const random = E.NEWGEN.stream(seed + "/fixture");
  const match = E.playFixture(state, home, away, random, undefined, new Map(), meta);
  assert.deepEqual([match.hg, match.ag], match.timeline.ftState.score);
  assert.deepEqual(match.xg, match.timeline.ftState.xg);
  return { state, timeline: match.timeline };
}
const watching = fixture("all");
const skipped = fixture("skip");
assert(!skipped.state.liveMatch);
assert.deepEqual(watching.timeline.events, skipped.timeline.events);
assert(E.stepBroadcast(watching.state, watching.timeline.seed, 45));
assert.equal(watching.state.liveMatch.phase, "halftime");
const saved = JSON.parse(JSON.stringify(watching.state.liveMatch));
const resumed = fixture("all", saved);
assert.equal(resumed.timeline.seed, watching.timeline.seed);
assert.deepEqual(resumed.timeline.ftState.score, watching.timeline.ftState.score);
assert(E.chooseInterval(resumed.state, resumed.timeline.seed, "quiet"));
const complete = resumed.state.liveMatch.timeline;
assert(E.stepBroadcast(resumed.state, complete.seed, complete.end));
assert.equal(resumed.state.liveMatch.phase, "full_time");
assert.equal(JSON.stringify(complete.events), JSON.stringify(skipped.timeline.events));
verifyTimeline(complete, 74);

// 比赛开始时已少一人，空槽不能经换人补回。名单按真实阵型空缺规则生成。
const shortSelection = E.selectBestXI(s, true, s.coach, undefined, 1);
const depleted = { ...starters[0], sel: shortSelection, players: shortSelection.xi };
const ten = prepare([depleted, starters[1]], 0)("ten-men");
assert.equal(ten.teams[0].starters, 10);
verifyTimeline(ten, 78);

// 淘汰赛在加时后仍平才踢点球，整场点球大战只登记一次胜负。
let shootout = false;
for (let i = 0; i < 50 && !shootout; i++) {
  const cup = prepareNormal("knockout-" + i, true);
  const ft = cup.ftState;
  shootout = !!cup.extra && ft.score[0] === ft.score[1];
  assert.equal(!!ft.penaltyWinner, shootout);
  assert.equal(cup.events.filter(e => e.kind === "penalties").length, Number(shootout));
  verifyTimeline(cup, 45);
}
assert(shootout);

// 相同对手与随机流，保留真实人员及独立换人计划，只改变战术与阵型。
const styleSample = (tactic: string, formation = "4-3-3") => {
  const coach = { ...s.coach, tactic, formation, formationPool: [formation] };
  const sel = E.selectBestXI(s, true, coach);
  const ours = { ...starters[0], coach, tactic: E.tacticalFamily(tactic), sel, players: sel.xi };
  const create = prepare([ours, starters[1]], 0);
  let passes = 0;
  let crosses = 0;
  let highPress = 0;
  let load = 0;
  for (let i = 0; i < 24; i++) {
    const t = create("style-" + i);
    for (const step of t.steps) {
      if (step.side !== 0) continue;
      if (step.kind === "pass") passes++;
      if (step.kind === "cross") crosses++;
      if (step.kind === "interception" && step.x > 0.5) highPress++;
    }
    load += t.teams[0].players.reduce((sum, p) => sum + p.drain, 0);
  }
  return { passes, crosses, highPress, load: Number(load.toFixed(2)) };
};
const pressing = styleSample("高位逼抢");
const possession = styleSample("传控渗透");
const counter = styleSample("快速防反");
const wide = styleSample("边路传中");
const wingbacks = styleSample("三中卫翼卫", "3-5-2");
assert(possession.passes > counter.passes);
assert(pressing.highPress > counter.highPress && pressing.load > counter.load);
assert(wide.crosses > possession.crosses && wingbacks.crosses > possession.crosses);

// 分开计时，断言、统计和渲染均不计入单场逻辑推演。
const bins = [0, 5, 10, 15];
const perGroup = 500;
const matches = perGroup * bins.length;
const elapsed: number[] = [];
const total = {
  goals: 0, red: 0, yellow: 0, saves: 0, penalties: 0, shots: 0,
  blocked: 0, post: 0, offside: 0, fouls: 0, corners: 0, injuries: 0,
};
const observed = new Set<string>();
let largestScore = 0;
let largestMargin = 0;
let penaltySaved = 0;
let postRebound = 0;
let deflected = 0;
let parriedCorner = 0;
const rounded = (n: number) => Number(n.toFixed(3));
const rates = bins.map(gap => {
  const schedule = [prepare(starters, gap), prepare(starters.slice().reverse(), gap)];
  let wins = 0;
  let draws = 0;
  let goals = 0;
  for (let i = 0; i < perGroup; i++) {
    const start = performance.now();
    const t = schedule[i % 2]("sample-" + i);
    elapsed.push(performance.now() - start);
    const [home, away] = t.ftState.score;
    wins += Number(home > away);
    draws += Number(home === away);
    goals += home + away;
    largestScore = Math.max(largestScore, home, away);
    largestMargin = Math.max(largestMargin, Math.abs(home - away));
    total.goals += home + away;
    for (const key of ["red", "yellow", "saves", "shots", "blocked", "post", "offside", "fouls", "corners"]) {
      total[key] += t.ftState[key][0] + t.ftState[key][1];
    }
    total.injuries += t.ftState.injuries.length;
    for (const [j, e] of t.events.entries()) {
      const next = t.events[j + 1];
      if (e.kind === "penalty") total.penalties++;
      if (e.kind === "save" && e.penalty) penaltySaved++;
      if (e.kind === "save" && next?.kind === "corner" && next.step === e.step + 1) parriedCorner++;
      if (e.kind === "post" && next?.step === e.step + 2 && next.method === "补射") postRebound++;
      if (e.kind === "goal" && e.method?.includes("折射")) deflected++;
    }
    for (const step of t.steps) observed.add(step.kind);
    verifyTimeline(t, i % 91);
  }
  return {
    gap, wins, draws, losses: perGroup - wins - draws,
    winPct: rounded(wins * 100 / perGroup),
    goals: rounded(goals / perGroup),
  };
});
elapsed.sort((a, b) => a - b);
const meanMs = elapsed.reduce((a, b) => a + b, 0) / matches;
const perMatch = Object.fromEntries(Object.entries(total).map(([key, value]) => [key, rounded(value / matches)]));
console.log(JSON.stringify({
  seed, matches, perGroup, rates, perMatch, largestScore, largestMargin,
  styles: { perStyle: 24, pressing, possession, counter, wide, wingbacks },
  penaltySaved, deflected, postRebound, parriedCorner, actions: [...observed],
  timeMs: { mean: rounded(meanMs), median: rounded(elapsed[matches / 2]), p95: rounded(elapsed[Math.floor(matches * 0.95)]) },
}, null, 2));

assert(perMatch.goals >= 2.4 && perMatch.goals <= 3.0);
// 这些宽区间仅防止统计遗漏或频率失控，不把某一赛季的偶然观测当成常数。
assert(perMatch.red >= 0.02 && perMatch.red <= 0.35);
assert(perMatch.yellow >= 1 && perMatch.yellow <= 8);
assert(perMatch.penalties >= 0.03 && perMatch.penalties <= 0.6);
assert(perMatch.saves >= 2 && perMatch.saves <= 12);
assert(largestScore < 12 && largestMargin < 10);
assert(rates.every((rate, i) => !i || rate.wins > rates[i - 1].wins));
assert(rates.at(-1).losses > 0, "弱队应保留爆冷机会");
assert(penaltySaved && deflected && postRebound && parriedCorner);
for (const kind of ["pass", "cross", "through", "dribble", "tackle", "interception", "foul",
  "shot", "save", "goal", "clearance", "corner", "offside", "blocked", "post", "miss",
  "red", "yellow", "injury", "sub", "penalty"]) {
  assert(observed.has(kind), "未覆盖动作 " + kind);
}
assert(meanMs < 5, "90 分钟逻辑推演平均耗时必须小于 5ms");
