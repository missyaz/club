// 从实际网页成品取入口。每场复用同一套开档阵容，仅变更比赛种子。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const env: any = {};
const hooks = [
  "createMatchTimeline", "branchTimeline", "worldClub", "matchSide", "automaticSubs",
  "matchMotion", "sampleMotion", "pitchRenderer", "paintPitchFrame",
  "advancePitchClock", "activePitchCursor", "pitchLookup", "visibleBroadcast",
];
vm.compileFunction(
  script.replace("const Engine = {", "const Engine = {" + hooks.join(",") + ","),
  ["globalThis"],
)(env);
const E = env.FD_ENGINE;
const seed = "batch-a/motion";
E.setRng(E.NEWGEN.stream(seed));
const state = E.newGame("eng_man_red");
const opponent = "eng_south_gulls";
E.worldClub(state, opponent);
const sides = [state.clubId, opponent].map(id => E.matchSide(state, id, state.league, false));
const plans = sides.map(side => ({
  power: E.computeSidePower(side),
  intensity: 1,
  swaps: E.automaticSubs(side),
  boost: 0,
}));

function fixture(index: number) {
  const label = seed + "/" + index;
  const meta = { competition: state.league, label, focus: "", round: 1, kind: "league" };
  return E.createMatchTimeline(
    state, sides, plans, meta, { notes: [] }, E.NEWGEN.stream(label),
    false, 0.5, false, false,
  );
}

type Point = { x: number; y: number };
type Sample = {
  players: Map<string, Point & { heading: number }>;
  ball: Point & { z: number };
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const epsilon = 1e-7;
const passing = new Set(["pass", "through", "cross"]);
const stats = {
  matches: 20,
  actions: 0,
  minuteLinks: 0,
  receptions: 0,
  releases: 0,
  repeatedTouches: 0,
  longCarries: 0,
  maxPlayerReverse: 0,
  maxBallReverse: 0,
  keeperPasses: 0,
  maxPreparationGap: 0,
  maxKickGap: 0,
  claims: 0,
  maxClaimGap: 0,
  wideAttacks: 0,
  keeperNearSide: 0,
  keeperShifts: 0,
  maxSpeed: 0,
  maxHandoff: 0,
  maxReceptionStep60: 0,
  maxBallStep60: 0,
};

// 仅比较两帧都在场的同一球员，避免把换上球员当成被换下的人。
function playerShift(a: Sample, b: Sample) {
  let farthest = 0;
  for (const [key, point] of a.players) {
    const next = b.players.get(key);
    if (next) farthest = Math.max(farthest, distance(point, next));
  }
  return farthest;
}

function verifyKeeper(t, index: number, frame, keepers: string[][]) {
  const step = t.steps[index];
  if (step.kind === "pass" && keepers[step.side].includes(step.player) &&
      frame.startHeight === 0 && frame.flight > 0) {
    // 门将可以先摆腿，但球还没飞出去时必须在脚边。最后一次恰好采到出脚时刻。
    const kick = 1 - frame.flight / frame.duration;
    stats.keeperPasses++;
    for (let i = 0; i <= 10; i++) {
      const sample: Sample = E.sampleMotion(t, index, kick * i / 10);
      const gap = distance(sample.players.get(step.player), sample.ball);
      if (i === 10) stats.maxKickGap = Math.max(stats.maxKickGap, gap);
      else stats.maxPreparationGap = Math.max(stats.maxPreparationGap, gap);
    }
  }
  if (step.kind === "claim") {
    stats.claims++;
    for (let i = 0; i <= 30; i++) {
      const sample: Sample = E.sampleMotion(t, index, i / 30);
      const gap = distance(sample.players.get(step.player), sample.ball);
      stats.maxClaimGap = Math.max(stats.maxClaimGap, gap);
    }
  }

  // 对方进入门前 35 米且偏向边路时，分别检查是否站在近侧、是否主动横移。
  const depth = step.side ? frame.to.x : 105 - frame.to.x;
  const offset = frame.to.y - 34;
  if (frame.reset || depth >= 35 || Math.abs(offset) <= 16) return;
  if (!["pass", "through", "dribble"].includes(step.kind)) return;
  const key = keepers[1 - step.side].find(k => frame.start.has(k));
  if (!key) return;
  const from = frame.start.get(key).y;
  const to = frame.finish.get(key).y;
  stats.wideAttacks++;
  if ((to - 34) * offset > 0) stats.keeperNearSide++;
  if ((to - from) * Math.sign(offset) > 0.25) stats.keeperShifts++;
}

function verifyMotion(t, detailed: boolean) {
  const { frames } = E.matchMotion(t);
  const keepers = t.teams.map(team => team.players.filter(p => p.position === "门将").map(p => p.key));
  assert.equal(frames.length, t.steps.length);
  stats.actions += frames.length;
  let last: Sample;
  for (const [index, step] of t.steps.entries()) {
    const prev = t.steps[index - 1];
    const frame = frames[index];
    const label = t.label + " #" + index + " " + step.minute + "′ " + step.kind;
    const { duration } = frame;
    assert(Number.isFinite(duration) && duration > 0, label + " 动作时长无效");
    const start: Sample = E.sampleMotion(t, index, 0);
    if (index === 0) assert.equal(start.players.size, 22);
    for (const p of start.players.values()) {
      assert(Number.isFinite(p.heading) && p.x >= 0 && p.x <= 105 && p.y >= 0 && p.y <= 68, label);
    }

    const reception = prev?.minute === step.minute && passing.has(prev.kind) &&
      prev.target === step.player && step.kind === "dribble";
    const release = prev?.minute === step.minute && prev.kind === "dribble" &&
      prev.player === step.player && (passing.has(step.kind) || step.kind === "shot");
    if (reception || release) assert(!frame.reset, label + " 连续触球不能标记为重开");

    // 同一物理时刻，上一段的落点必须等于下一段的起点，尤其不能在跨分钟时重置。
    if (prev && !(prev.minute === 45 && step.minute === 46) && !frame.reset) {
      const jump = distance(last.ball, start.ball);
      assert(jump < epsilon && Math.abs(last.ball.z - start.ball.z) < epsilon, label + " 球跳变 " + jump);
      assert(playerShift(last, start) < epsilon, label + " 球员跨动作瞬移");
      if (prev.minute !== step.minute) stats.minuteLinks++;
      if (reception || release) {
        const contact = distance(start.players.get(step.player), start.ball);
        assert(contact <= 1.2 + epsilon, label + " 触球距离 " + contact);
        stats.maxHandoff = Math.max(stats.maxHandoff, contact);
        if (reception) {
          // 复现传球转盘带时两帧跳过 19 米的问题，让一次 60 FPS 刷新正好跨过接球点。
          const before = E.sampleMotion(t, index - 1, 1 - 1 / (120 * frames[index - 1].duration));
          const after = E.sampleMotion(t, index, 1 / (120 * duration));
          const travel = distance(before.ball, after.ball);
          assert(travel <= 40 / 60 + epsilon, label + " 接球单帧位移 " + travel);
          stats.maxReceptionStep60 = Math.max(stats.maxReceptionStep60, travel);
          stats.receptions++;
        } else {
          stats.releases++;
        }
      }
    }

    verifyKeeper(t, index, frame, keepers);
    // 所有超过 6 米的直线带球按 60 FPS 扫描。只测主方向上的回退，允许球在左右脚间横移。
    const length = distance(frame.from, frame.to);
    const longCarry = step.kind === "dribble" && length > 6;
    const project = (p: Point) => (
      (p.x - frame.from.x) * (frame.to.x - frame.from.x) +
      (p.y - frame.from.y) * (frame.to.y - frame.from.y)
    ) / length;
    let playerPeak = longCarry ? project(start.players.get(step.player)) : 0;
    let ballPeak = 0;
    if (longCarry) stats.longCarries++;
    const slices = detailed || longCarry ? Math.ceil(duration * 60) : 4;
    const dt = duration / slices;
    last = start;
    let near = Infinity;
    let peak = -Infinity;
    let pushes = 0;
    for (let i = 1; i <= slices; i++) {
      const next: Sample = E.sampleMotion(t, index, i / slices);
      const speed = playerShift(last, next) / dt;
      assert(speed <= 11 + epsilon, label + " 球员速度 " + speed);
      stats.maxSpeed = Math.max(stats.maxSpeed, speed);
      const travel = distance(last.ball, next.ball);
      assert(travel <= dt * 40 + epsilon, label + " 单帧球位移 " + travel);
      if (detailed) stats.maxBallStep60 = Math.max(stats.maxBallStep60, travel);
      if (step.kind === "dribble") {
        const gap = distance(next.players.get(step.player), next.ball);
        assert(gap <= 2.5 + epsilon, label + " 带球脱离 " + gap);
        if (longCarry) {
          const player = project(next.players.get(step.player));
          const ball = project(next.ball);
          stats.maxPlayerReverse = Math.max(stats.maxPlayerReverse, playerPeak - player);
          stats.maxBallReverse = Math.max(stats.maxBallReverse, ballPeak - ball);
          playerPeak = Math.max(playerPeak, player);
          ballPeak = Math.max(ballPeak, ball);
        }
        near = Math.min(near, gap);
        if (gap - near > 0.2) peak = Math.max(peak, gap);
        if (peak - gap > 0.2) {
          pushes++;
          near = gap;
          peak = -Infinity;
        }
      }
      last = next;
    }
    if (pushes >= 2) stats.repeatedTouches++;
  }
}

function liveView(t, density: string) {
  return {
    timeline: t, minute: 0, fraction: 0, phase: "first_half",
    speed: 1, paused: false, density,
  };
}

function tick(live, seconds: number) {
  E.advancePitchClock(live, seconds, () => {
    live.minute++;
  });
}

// 同样推进 60 秒模拟时间，实际刷新的次数和中途切换的倍速各不相同。
function verifyClock(t, density: string) {
  function play(fps: number, speeds: number[]) {
    const live = liveView(t, density);
    for (const speed of speeds) {
      live.speed = speed;
      const count = 60 * fps / speeds.length / speed;
      for (let i = 0; i < count; i++) tick(live, 1 / fps);
    }
    const { index, u } = E.activePitchCursor(live);
    return { index, u, sample: E.sampleMotion(t, index, u) };
  }
  const reference = play(60, [1]);
  assert(t.steps[reference.index].minute > 1, "演播未跨过首分钟");
  for (const fps of [30, 60]) {
    for (const speeds of [[1], [2], [4], [1, 4, 2]]) {
      const actual = play(fps, speeds);
      const label = density + " " + fps + " FPS ×" + speeds.join("→");
      assert.equal(actual.index, reference.index, label);
      assert(Math.abs(actual.u - reference.u) < epsilon, label);
      assert(playerShift(actual.sample, reference.sample) < epsilon, label);
      assert(distance(actual.sample.ball, reference.sample.ball) < epsilon, label);
      assert(Math.abs(actual.sample.ball.z - reference.sample.ball.z) < epsilon, label);
    }
  }
}

// 精确定位动作内某一刻，避免按分钟均分后误测到下一次射门或换人。
function seek(t, index: number, u: number) {
  const live = liveView(t, "full");
  const minute = t.steps[index].minute;
  const { groups, weights } = E.pitchLookup(t);
  const slot = groups[minute].indexOf(index);
  const cuts = weights[minute];
  const start = slot ? cuts[slot - 1] : 0;
  live.minute = minute - 1;
  live.phase = minute <= 45 ? "first_half" : "second_half";
  live.fraction = start + u * (cuts[slot] - start);
  assert.equal(E.activePitchCursor(live).index, index);
  return live;
}

// 离屏画布记录真实绘制的圆和球衣号码。每次重挂载都有独立上下文及渲染闭包。
function mount() {
  let marks: number[][] = [];
  const noop = () => {};
  const ctx = {
    beginPath: noop, save: noop, restore: noop, fill: noop, stroke: noop,
    fillRect: noop, strokeRect: noop, moveTo: noop, lineTo: noop, drawImage: noop,
    setTransform: noop, translate: noop, scale: noop,
    arc(x, y, r) {
      marks.push([x, y, r]);
    },
    fillText(text, x, y) {
      if (/^\d+$/.test(text)) marks.push([x, y, Number(text)]);
    },
    measureText(text) {
      return { width: String(text).length * 12 };
    },
  };
  const createCanvas = () => ({ getContext: () => ctx });
  const draw = E.pitchRenderer(createCanvas(), { createCanvas, pixels: 375 });
  return live => {
    marks = [];
    E.paintPitchFrame(draw, live);
    assert(marks.length > 22, "未画出场上球员与球");
    return marks;
  };
}

function verifyReplay(t) {
  const index = t.steps.findIndex((step, i) =>
    step.minute < 45 && step.kind === "dribble" && t.steps[i - 1]?.target === step.player,
  );
  assert(index > 0, "缺少上半场传球接带球样本");
  const live = seek(t, index, 0.4);
  const draw = mount();
  const prior = draw(seek(t, index, 0.2));
  const marks = draw(live);
  assert.notDeepEqual(prior, marks, "带球时画面没有移动");
  live.paused = true;
  const saved = JSON.stringify(live);
  tick(live, 1 / 30);
  assert.equal(JSON.stringify(live), saved, "暂停后时钟仍在前进");
  assert.deepEqual(draw(live), marks, "暂停时重复绘制改变了画面");
  assert.deepEqual(mount()(live), marks, "重挂载画布后位置变化");
  assert.deepEqual(mount()(JSON.parse(saved)), marks, "读档后位置变化");

  // 中场分叉和跳到终场再倒回，都不应改变已经看过的跑位。
  const first = structuredClone(E.sampleMotion(t, index, 0.4));
  E.sampleMotion(t, t.steps.length - 1, 1);
  assert.deepEqual(E.sampleMotion(t, index, 0.4), first);
  const branch = E.branchTimeline(t, "bonus");
  const end = t.steps.findLastIndex(step => step.minute === 45);
  for (const i of [index, end]) {
    assert.deepEqual(E.sampleMotion(branch, i, 0.4), E.sampleMotion(t, i, 0.4));
  }
}

let goals = 0;
for (let match = 0; match < stats.matches; match++) {
  const t = fixture(match);
  const before = JSON.stringify(t);
  verifyMotion(t, match === 0);
  if (!match) {
    verifyReplay(t);
    verifyClock(t, "full");
    verifyClock(t, "highlights");
  }
  // 门前一脚尚在飞行时，演播统计不能已加上接下来的进球。
  for (const goal of t.events.filter(e => e.kind === "goal")) {
    const shown = E.visibleBroadcast(seek(t, goal.step - 1, 0.99));
    const visible = shown.t.events.filter(e => e.kind === "goal" && e.minute <= shown.minute);
    assert(visible.every(e => e.step < goal.step), t.label + " 进球提前显示");
    goals++;
  }
  assert.equal(JSON.stringify(t), before, "采样和回放不得把轨迹写入存档");
}
assert(stats.minuteLinks && stats.receptions && stats.releases && stats.repeatedTouches && goals);
console.log(JSON.stringify({ seed, ...stats, goals }, null, 2));
assert(stats.longCarries && stats.keeperPasses, "未覆盖长距离带球或门将传球");
assert(stats.maxPlayerReverse < epsilon, "直线带球时球员倒退");
assert(stats.maxBallReverse < epsilon, "直线带球时足球反向滚动");
assert(stats.maxPreparationGap <= 1.2 + epsilon, "出脚前门将已离开足球");
assert(stats.maxKickGap <= 1.2 + epsilon, "门将出脚时未触及足球");
assert(stats.claims && stats.maxClaimGap <= 1.2 + epsilon, "门将摘下传中后人球分离");
assert(stats.keeperNearSide > stats.wideAttacks / 2, "门将多数时间未封近侧");
assert(stats.keeperShifts > stats.wideAttacks / 4, "门将未随边路攻势主动横移");
