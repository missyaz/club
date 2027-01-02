// 从网页成品取真实比赛和实际采样入口。逐动作检查人球距离，避免只核对事件文字。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const env: any = {};
const hooks = [
  "createMatchTimeline", "worldClub", "matchSide", "automaticSubs",
  "sampleMotion", "matchMotion", "motionRoster",
];
vm.compileFunction(
  script.replace("const Engine = {", "const Engine = {" + hooks.join(",") + ","),
  ["globalThis"],
)(env);
const E = env.FD_ENGINE;
const seed = "batch-d/contact";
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

const matches = 40;
const counts = {
  held: 0, parried: 0, blocked: 0, tackle: 0, foul: 0, interception: 0,
  rebound: 0, cornerKicks: 0, headers: 0, cornerHeaders: 0, claims: 0,
  homeOffside: 0, awayOffside: 0, reviewed: 0,
  freeKicks: 0, singleWalls: 0, multiWalls: 0, penalties: 0,
};
const passes = new Set(["pass", "through", "cross"]);
const decisions = new Set(["goal", "miss", "post", "save", "blocked"]);
const personnel = new Set(["sub", "injury", "red"]);
let maxGap = 0;
type Point = { x: number; y: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

// 距离按球场平面量取，起跳头球不把球离地的高度计作水平间隔。
function contact(t, i: number, key: string, linked = false) {
  const current = E.sampleMotion(t, i, 0);
  const label = t.label + " #" + i + " " + t.steps[i].kind + " " + key;
  const body = current.players.get(key);
  assert(body, label + " 触球人不在场");
  const gap = distance(current.ball, body);
  assert(gap <= 1.2, label + " 触球距离 " + gap);
  maxGap = Math.max(maxGap, gap);
  if (linked) {
    const previous = E.sampleMotion(t, i - 1, 1);
    assert(distance(previous.ball, current.ball) < 1e-7, label + " 上一脚落点不连续");
    assert(Math.abs(previous.ball.z - current.ball.z) < 1e-7, label + " 触球时高度跳变");
    assert(distance(previous.players.get(key), body) < 1e-7, label + " 触球人瞬移");
  }
  return current;
}

function checkOffside(t, index: number) {
  const call = t.steps[index];
  let i = index - 1;
  if (t.steps[i].kind === "var_check") {
    counts.reviewed++;
    i--;
  }
  const kick = t.steps[i];
  const label = t.label + " #" + i + " 越位";
  assert(passes.has(kick.kind), label + " 缺少传球");
  assert.equal(kick.side, call.side, label);
  assert.equal(kick.target, call.player, label);
  // 出脚时要在对方半场，且超过球和倒数第二名对手。只使用出脚快照，接球时的落点不参与。
  const dir = kick.side === 0 ? 1 : -1;
  assert(kick.line >= 0 && kick.line <= 1 && kick.launch >= 0 && kick.launch <= 1, label);
  assert((kick.launch - 0.5) * dir > 0, label + " 接应者仍在己方半场");
  assert((kick.line - kick.x) * dir >= -0.001, label + " 越位线落在球后");
  assert((kick.launch - kick.line) * dir > 0, label + " 接应者未超越出脚瞬间的防线");
  if (kick.side === 0) counts.homeOffside++;
  else counts.awayOffside++;
}

const epsilon = 1e-7;

// 人墙按站位顺序排列。除相邻间距外还要核对整排方向，防止折线、前后两排或球员重叠。
function checkWall(wall: Point[], attackers: Point[], label: string) {
  assert(wall.length >= 1 && wall.length <= 5, label + " 人墙人数异常");
  for (const p of wall) {
    for (const other of attackers) {
      assert(distance(p, other) >= 1 - epsilon, label + " 进攻球员贴入人墙");
    }
  }
  if (wall.length === 1) {
    counts.singleWalls++;
    return;
  }
  counts.multiWalls++;
  const dx = wall[1].x - wall[0].x;
  const dy = wall[1].y - wall[0].y;
  assert(Math.abs(Math.hypot(dx, dy) - 0.85) < 0.05, label + " 墙员间距异常");
  for (let i = 2; i < wall.length; i++) {
    const expected = { x: wall[0].x + i * dx, y: wall[0].y + i * dy };
    assert(distance(wall[i], expected) < 0.05, label + " 人墙未排成一列");
  }
}

function checkSetPiece(t, preparation: number, execution: number) {
  const step = t.steps[preparation];
  const kick = t.steps[execution];
  const label = t.label + " #" + preparation + " " + step.kind;
  const { frames } = E.matchMotion(t);
  const frame = frames[execution];
  assert.equal(kick.side, step.side, label + " 主罚方变化");
  // 球静止到准备时间结束。只测摆球段末尾会漏掉发球前提前冲出的球员。
  const release = (frame.duration - frame.flight) / frame.duration;
  const { players, ball } = E.sampleMotion(t, execution, release);
  assert(distance(ball, frames[preparation].to) < epsilon, label + " 出脚前球已移位");
  assert(distance(players.get(kick.player), ball) <= 1.2, label + " 主罚人隔空出球");

  // 使用执行时的在场槽位，角球等待期间允许换人，代打门将也按门将处理。
  const roster = E.motionRoster(t, execution);
  const defenders = roster.filter(p => p.side !== kick.side);
  if (step.kind === "penalty") {
    const keeper = defenders.find(p => p.pos === "门将");
    assert(keeper, label + " 缺少防守门将");
    const goal = kick.side ? 0 : 105;
    const goalie = players.get(keeper.key);
    assert(Math.abs(goalie.x - goal) <= 0.35 + epsilon, label + " 门将提前离开门线");
    assert(Math.abs(goalie.y - 34) <= 3.66, label + " 门将站到门柱外");
    for (const p of roster) {
      if (p.key === kick.player || p === keeper) continue;
      const pos = players.get(p.key);
      const depth = Math.abs(pos.x - goal);
      assert(depth > 16.5 || Math.abs(pos.y - 34) > 20.16, label + " 提前进入禁区 " + p.key);
      assert(distance(pos, ball) >= 9.15 - epsilon, label + " 提前进入弧顶 " + p.key);
      assert(depth > Math.abs(ball.x - goal), label + " 站到点球点前 " + p.key);
    }
    counts.penalties++;
    return;
  }
  for (const p of defenders) {
    const gap = distance(players.get(p.key), ball);
    assert(gap >= 9.15 - epsilon, label + " 防守人 " + p.key + " 距球仅 " + gap + " 米");
  }
  if (step.kind === "corner") {
    for (const side of [0, 1]) {
      const box = roster.filter(p => {
        const point = players.get(p.key);
        const depth = kick.side ? point.x : 105 - point.x;
        return p.side === side && p.pos !== "门将" && depth <= 16.5 && Math.abs(point.y - 34) <= 20.16;
      });
      assert(box.length >= 3, label + " 禁区内缺少抢点或跟防球员");
    }
  }
  if (step.kind === "freekick") {
    assert(Array.isArray(frame.wall), label + " 缺少人墙名单");
    assert.deepEqual(frame.wall, frames[preparation].wall, label + " 出脚前人墙换人");
    const wall = frame.wall.map((key: string) => {
      assert(defenders.some(p => p.key === key && p.pos !== "门将"), label + " 墙员身份错误");
      return players.get(key);
    });
    const attackers = roster.filter(p => p.side === kick.side).map(p => players.get(p.key));
    checkWall(wall, attackers, label);
    counts.freeKicks++;
  }
}

function inspect(t) {
  const before = JSON.stringify(t);
  const { steps } = t;
  const shots = [0, 0];
  const saves = [0, 0];
  for (const [i, step] of steps.entries()) {
    const prev = steps[i - 1];
    const next = steps[i + 1];
    const label = t.label + " #" + i + " " + step.kind;
    if (step.kind === "shot") {
      shots[step.side]++;
      assert(decisions.has(next.kind), label + " 射门无结果");
      const follow = prev.kind === "post";
      const shot = contact(t, i, step.player, follow || prev.kind === "cross");
      if (prev.kind === "cross") assert(shot.ball.z > 1, label + " 传中头球落到了脚下");
      if (follow) {
        // 门框弹回后新的一脚单独记账，原传球不再算这次补射的助攻。
        assert.equal(prev.side, step.side, label);
        const event = t.events.find(e => e.step === i + 1 && decisions.has(e.kind));
        assert.equal(event.shooter, step.player, label);
        assert(!event.assist, label);
        counts.rebound++;
      }
    }
    if (step.kind === "save" || step.kind === "blocked") {
      assert.equal(prev.kind, "shot", label);
      assert.equal(prev.side, 1 - step.side, label);
      assert.equal(prev.target, step.player, label);
      const start = contact(t, i, step.player, true);
      if (step.kind === "blocked") {
        counts.blocked++;
      } else {
        saves[step.side]++;
        const end = E.sampleMotion(t, i, 1);
        if (step.tx === step.x) {
          assert(distance(start.ball, end.ball) < 1e-7, label + " 抱球后球继续滚动");
          assert(distance(end.players.get(step.player), end.ball) <= 1.2, label + " 抱球后门将离开球");
          counts.held++;
        } else {
          assert(distance(start.ball, end.ball) > 0, label + " 扑出后球未弹开");
          counts.parried++;
        }
      }
    }
    if (["interception", "tackle", "foul"].includes(step.kind)) {
      contact(t, i, step.player);
      // 抢断和犯规的 target 是当事人，拦截的 target 可以是远处的传球者。
      if (step.kind !== "interception") contact(t, i, step.target);
      counts[step.kind]++;
    }
    if (step.kind === "freekick" || step.kind === "penalty") {
      checkSetPiece(t, i, i + 1);
    }
    if (step.kind === "corner") {
      // 角球判罚与开球之间可能有换人。若半场已经结束，不向下一半场寻找主罚人。
      let j = i + 1;
      while (personnel.has(steps[j]?.kind)) j++;
      const kick = steps[j];
      if (!kick || (step.minute <= 45 && kick.minute > 45)) continue;
      assert.equal(kick.kind, "cross", label);
      checkSetPiece(t, i, j);
      assert(Math.abs(kick.x - (kick.side ? 0 : 1)) < 0.03, label);
      assert(Math.min(kick.y, 1 - kick.y) < 0.04, label);
      contact(t, j, kick.player, true);
      counts.cornerKicks++;
      if (steps[j + 1].kind === "aerial") counts.cornerHeaders++;
    }
    if (step.kind === "aerial" || step.kind === "claim") {
      assert.equal(prev.kind, "cross", label);
      const arrival = contact(t, i, step.player, true);
      assert(arrival.ball.z > 1, label + " 高空球在接触前已落地");
      if (step.kind === "aerial") counts.headers++;
      else counts.claims++;
    }
    if (step.kind === "offside") checkOffside(t, i);
  }
  assert.deepEqual(t.ftState.shots, shots, t.label);
  assert.deepEqual(t.ftState.saves, saves, t.label);
  assert.equal(JSON.stringify(t), before, t.label + " 定位球采样改写时间轴");
}

for (let i = 0; i < matches; i++) inspect(fixture(i));
console.log(JSON.stringify({ seed, matches, maxGap, ...counts }, null, 2));
for (const [kind, count] of Object.entries(counts)) {
  assert(count > 0, "未覆盖 " + kind);
}
