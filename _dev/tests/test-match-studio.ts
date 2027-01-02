// 从真实赛程入口冻结双方名单和时间轴，再用网页与微信共用的回放时钟、画布验证观看效果。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const env: any = {};
const hooks = [
  "worldClub", "matchSide", "playFixture", "matchMotion", "advanceBroadcastFrame",
  "pitchRenderer", "paintPitchFrame", "activePitchCursor", "sampleMotion",
];
vm.compileFunction(
  script.replace("const Engine = {", "const Engine = {" + hooks.join(",") + ","),
  ["globalThis"],
)(env);
const E = env.FD_ENGINE;
const seed = "batch-e/studio";
E.setRng(E.NEWGEN.stream(seed));
const state = E.newGame("eng_man_red");
const opponent = "eng_south_gulls";
E.worldClub(state, opponent);

function fixture(index: number) {
  const s = { ...state, matchDay: { mode: "all", speed: 1, stopAtHalf: false } };
  const home = E.matchSide(s, s.clubId, s.league, false);
  const away = E.matchSide(s, opponent, s.league, false);
  const label = seed + "/" + index;
  const meta = { competition: s.league, label, focus: "", round: index + 1, kind: "league" };
  const match = E.playFixture(s, home, away, E.NEWGEN.stream(label), undefined, new Map(), meta);
  assert(E.stepBroadcast(s, match.timeline.seed, 0));
  s.liveMatch.paused = false;
  return s.liveMatch;
}

const modes = [
  { density: "full", rate: 1, min: 10, max: 15 },
  { density: "highlights", rate: 2, min: 4, max: 7 },
  { density: "clips", rate: 6, min: 1, max: 3 },
];
const fps = 30;
function tick(live) {
  E.advanceBroadcastFrame(state, live, 1 / fps, true);
}

// 每档都逐帧走到终场，容许最后一帧不足整帧。
function verifyDuration(source, density: string, seconds: number) {
  const live = { ...source, density };
  const expected = Math.ceil(seconds * fps - 1e-7);
  for (let i = 0; i < expected - 1; i++) tick(live);
  assert(live.minute < live.timeline.end, density + " 提前结束");
  tick(live);
  assert.equal(live.minute, live.timeline.end, density + " 实际播放时长与轨迹不符");
}

// 直接按轨迹的真实秒数走到每个动作中点，覆盖重开、射门、普通过渡、补时和中场。
function verifyConstantRate(source, frames, density: string | undefined, rate: number) {
  const live = { ...source, density };
  for (const [index, frame] of frames.entries()) {
    const half = frame.duration / (2 * rate);
    E.advanceBroadcastFrame(state, live, half, true);
    const cursor = E.activePitchCursor(live);
    const label = (density ?? "默认") + " #" + index + " " + live.timeline.steps[index].kind;
    assert.equal(cursor?.index, index, label + " 自动切换速度");
    assert(Math.abs(cursor.u - 0.5) < 1e-7, label + " 未匀速走到动作中点");
    E.advanceBroadcastFrame(state, live, half, true);
  }
  assert.equal(live.minute, live.timeline.end);
}

// 让不同速度组合走过相同的比赛内容，跨分钟时也要保留余下的时间。
function verifySpeed(source, density: string) {
  function play(speed: number, slow: boolean) {
    const live = { ...source, density, speed, slow };
    const frames = 12 * fps * (slow ? 2 : 1) / speed;
    for (let i = 0; i < frames; i++) tick(live);
    return live;
  }
  const reference = play(1, false);
  // 前台刷新时差不固定，长帧横跨数次传球也要消耗完整的 12 秒。
  const uneven = { ...source, density };
  for (const delta of [0.016, 0.034, 0.25, 1.7, 0.02, 9.98]) {
    E.advanceBroadcastFrame(state, uneven, delta, true);
  }
  assert.equal(uneven.minute, reference.minute);
  assert(Math.abs(uneven.fraction - reference.fraction) < 1e-7);
  for (const speed of [1, 2, 4]) {
    for (const slow of [false, true]) {
      const live = play(speed, slow);
      const label = density + " ×" + speed + (slow ? " 慢放" : "");
      assert.equal(live.minute, reference.minute, label);
      assert(Math.abs(live.fraction - reference.fraction) < 1e-7, label);
    }
  }
}

// 记录真实画布的球衣号中心、足球圆心和画线次数。分析线可增减，球和人不能移动。
function mount() {
  const noop = () => {};
  let lines = [];
  let jerseys = [];
  let circles = [];
  const ctx = {
    save: noop, restore: noop, beginPath: noop, fill: noop, stroke: noop,
    fillRect: noop, strokeRect: noop, moveTo: noop, setLineDash: noop,
    drawImage: noop, setTransform: noop, translate: noop, scale: noop,
    lineTo(x, y) {
      lines.push([x, y]);
    },
    arc(x, y) {
      circles.push([x, y]);
    },
    fillText(text, x, y) {
      if (/^\d+$/.test(text)) jerseys.push([text, x, y]);
    },
    measureText(text) {
      return { width: String(text).length * 12 };
    },
  };
  const createCanvas = () => ({ getContext: () => ctx });
  const draw = E.pitchRenderer(createCanvas(), { createCanvas, pixels: 375 });
  return live => {
    lines = [];
    jerseys = [];
    circles = [];
    E.paintPitchFrame(draw, live);
    const { index, u } = E.activePitchCursor(live);
    const { ball, players } = E.sampleMotion(live.timeline, index, u);
    const bx = 36 + ball.x * 1008 / 105;
    const by = 24 + ball.y * 652 / 68 - ball.z * 1008 / 105;
    const centre = circles.find(([x, y]) => Math.hypot(x - bx, y - by) < 1e-7);
    assert(centre, "画布足球位置偏离实际采样");
    assert.equal(jerseys.length, players.size);
    return { jerseys, centre, lines };
  };
}

function verifyControls(source) {
  const live = { ...source, density: "full" };
  const draw = mount();
  // 通过真实时钟找到一次已经有队友配合的传球中段，不预设具体的分钟或球员。
  while (live.minute < 45) {
    tick(live);
    const cursor = E.activePitchCursor(live);
    if (!cursor || cursor.u < 0.5 || cursor.u > 0.85) continue;
    const steps = live.timeline.steps;
    const step = steps[cursor.index];
    if (step.kind !== "pass" || steps[cursor.index - 1]?.side !== step.side) continue;
    const { ball } = E.sampleMotion(live.timeline, cursor.index, cursor.u);
    if (Math.hypot(ball.x - step.x * 105, ball.y - step.y * 68) > 2) break;
  }
  assert(live.minute < 45, "上半场没有传球样本");
  const cursor = E.activePitchCursor(live);
  const normal = draw(live);
  live.paused = true;
  for (const mode of modes) {
    live.density = mode.density;
    for (const speed of [1, 2, 4]) {
      live.speed = speed;
      live.slow = !live.slow;
      tick(live);
      assert.deepEqual(E.activePitchCursor(live), cursor);
      assert.deepEqual(draw(live), normal, "暂停切档时改变了画面");
    }
  }
  live.analysis = true;
  const analysis = draw(live);
  assert(analysis.lines.length > normal.lines.length, "开启分析后未绘制传球轨迹");
  const { ball } = E.sampleMotion(live.timeline, cursor.index, cursor.u);
  const x = 36 + ball.x * 1008 / 105;
  const y = 24 + ball.y * 652 / 68;
  assert(analysis.lines.some(([a, b]) => Math.hypot(a - x, b - y) < 1e-7), "轨迹未画到当前球位");
  assert.deepEqual(analysis.jerseys, normal.jerseys);
  assert.deepEqual(analysis.centre, normal.centre);
  live.analysis = false;
  assert.deepEqual(draw(live), normal, "关闭分析后轨迹残留");
  live.paused = false;
  tick(live);
  assert.notDeepEqual(E.activePitchCursor(live), cursor, "继续播放后时钟停滞");
}

const matches = 20;
const totals = { full: 0, highlights: 0, clips: 0 };
let largestKiB = 0;
for (let i = 0; i < matches; i++) {
  const live = fixture(i);
  const stored = JSON.stringify(live.timeline);
  largestKiB = Math.max(largestKiB, Buffer.byteLength(stored, "utf8") / 1024);
  const { frames } = E.matchMotion(live.timeline);
  const duration = frames.reduce((sum, frame) => sum + frame.duration, 0);
  if (!i) verifyConstantRate(live, frames, undefined, 1);
  for (const { density, rate } of modes) {
    const seconds = duration / rate;
    totals[density] += seconds;
    verifyConstantRate(live, frames, density, rate);
    verifyDuration(live, density, seconds);
    if (i === 0) verifySpeed(live, density);
  }
  if (i === 0) verifyControls(live);
  assert.equal(JSON.stringify(live.timeline), stored, "播放缓存或轨迹进入存档");
}

// 片长用多场均值验收，比赛本身可以有长有短。存档按实际 UTF-8 字节统计最大值。
for (const { density, min, max } of modes) {
  const minutes = totals[density] / matches / 60;
  assert(minutes >= min && minutes <= max, density + " 平均片长 " + minutes + " 分钟");
  totals[density] = +minutes.toFixed(2);
}
assert(largestKiB <= 400, "最大时间轴 " + largestKiB + " KiB");
console.log(JSON.stringify({ seed, matches, minutes: totals, largestKiB: +largestKiB.toFixed(2) }));
