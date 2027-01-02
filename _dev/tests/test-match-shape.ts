// 用网页成品与真实开档测量跑位。只观察动作、人员事件和起止坐标，不读取跑位算法的目标值。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const env: any = {};
const hooks = ["createMatchTimeline", "worldClub", "matchSide", "automaticSubs", "matchMotion"];
vm.compileFunction(
  script.replace("const Engine = {", "const Engine = {" + hooks.join(",") + ","),
  ["globalThis"],
)(env);
const E = env.FD_ENGINE;
const seed = "batch-c/shape";
E.setRng(E.NEWGEN.stream(seed));
const state = E.newGame("eng_man_red");
const opponent = "eng_south_gulls";
E.worldClub(state, opponent);
const away = E.matchSide(state, opponent, state.league, false);

function fixture(formation: string, trial: number) {
  const tactic = /^[35]-/.test(formation) ? "三中卫翼卫"
    : formation === "4-4-2" ? "边路传中"
    : ["4-3-3", "4-2-3-1", "4-2-2-2"].includes(formation) ? "高位逼抢"
    : formation === "4-1-4-1" ? "快速防反" : "传控渗透";
  const coach = { ...state.coach, formation, tactic, formationPool: [formation] };
  const s = { ...state, coach };
  const sides = [E.matchSide(s, s.clubId, s.league, false), away];
  const plans = sides.map(side => ({
    power: E.computeSidePower(side),
    intensity: 1,
    swaps: E.automaticSubs(side),
    boost: 0,
  }));
  const label = [seed, formation, trial].join("/");
  const meta = { competition: s.league, label, focus: "", round: 1, kind: "league" };
  return E.createMatchTimeline(
    s, sides, plans, meta, { notes: [] }, E.NEWGEN.stream(label),
    false, 0.5, false, false,
  );
}

type Point = { x: number; y: number };
type Frame = {
  from: Point;
  to: Point;
  reset: boolean;
  start: Map<string, Point>;
  finish: Map<string, Point>;
};
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const openPlay = new Set(["pass", "through", "dribble"]);
const changes = new Set(["red", "injury", "sub"]);
const stats = {
  matches: 0, red: 0, subs: 0,
  wide: 0, support: 0, close: 0, press: 0,
  advancedBacks: 0, recoveries: 0,
};

// 边路推进时，要求两名不同的无球队员同时跟进。弱侧从另一边前插，中路留出接应点。
function checkWing(step, f: Frame, attackers: string[]) {
  if (f.to.x < 58 || Math.abs(f.to.y - 34) < 20) return;
  stats.wide++;
  let centre = false;
  let far = false;
  for (const key of attackers) {
    if (key === step.player || key === step.target) continue;
    const a = f.start.get(key);
    const b = f.finish.get(key);
    if (b.x < f.to.x - 18 || b.x < a.x + 1) continue;
    if (Math.abs(b.y - 34) <= 6) centre = true;
    if (Math.abs(b.y - 34) > 6 && (b.y - 34) * (f.to.y - 34) < 0) far = true;
  }
  if (far && centre) stats.support++;
}

// 对同一个带球终点量两次距离，防止把持球人迎面跑来误判成防守人主动上抢。
function checkPressure(f: Frame, defenders: string[], next) {
  const near = defenders.filter(key =>
    key !== next?.player && distance(f.start.get(key), f.from) < 18,
  );
  if (!near.length) return;
  stats.close++;
  if (near.some(key => distance(f.start.get(key), f.to) - distance(f.finish.get(key), f.to) > 1)) {
    stats.press++;
  }
}

// 从丢球一刻追踪已经压过中线的同一名边后卫，最多看随后三脚。死球或夺回球权即结束。
function checkRecovery(t, frames: Frame[], index: number, backs: string[]) {
  const lost = frames[index];
  let end = index;
  while (end < index + 3 && end + 1 < frames.length) {
    const next = t.steps[end + 1];
    if (frames[end + 1].reset || next.side !== 1 || !openPlay.has(next.kind)) break;
    end++;
  }
  if (end === index || frames[end].to.x > lost.from.x - 5) return;
  for (const key of backs) {
    const start = lost.start.get(key);
    if (start.x < 52.5) continue;
    stats.advancedBacks++;
    if (frames[end].finish.get(key).x <= start.x - 3) stats.recoveries++;
  }
}

function sampleShape() {
  return { count: 0, depth: 0, width: 0, gain: 0 };
}

function inspect(t, attack: ReturnType<typeof sampleShape>, defence: ReturnType<typeof sampleShape>) {
  const frames: Frame[] = E.matchMotion(t).frames;
  const active = t.teams.map(team => new Set<string>(team.players.slice(0, team.starters).map(p => p.key)));
  const personnel = new Map<number, any>();
  for (const event of t.events) {
    if (changes.has(event.kind)) personnel.set(event.step, event);
  }
  const outfield = (side: number) => t.teams[side].players
    .filter(p => active[side].has(p.key) && p.position !== "门将")
    .map(p => p.key);
  for (const [i, step] of t.steps.entries()) {
    const f = frames[i];
    const event = personnel.get(i);
    // 独立按事件维护在场身份，逐段对照画面两端，防止同分钟换人提前或红牌后又补满。
    if (event) {
      const line = active[event.side];
      assert(line.delete(event.player));
      if (event.incoming) line.add(event.incoming);
      if (event.kind === "red") stats.red++;
      if (event.kind === "sub") stats.subs++;
    }
    for (const bodies of [f.start, f.finish]) {
      assert.equal(bodies.size, active[0].size + active[1].size, t.label + " #" + i);
      for (const line of active) {
        for (const key of line) assert(bodies.has(key), t.label + " #" + i + " 缺少 " + key);
      }
    }

    if (step.side === 1 && ["tackle", "interception"].includes(step.kind)) {
      const backs = t.teams[0].players
        .filter(p => active[0].has(p.key) && p.position === "边后卫")
        .map(p => p.key);
      checkRecovery(t, frames, i, backs);
    }
    if (!openPlay.has(step.kind) || f.reset) continue;
    if (step.side === 0) checkWing(step, f, outfield(0));
    if (step.kind === "dribble") checkPressure(f, outfield(1 - step.side), t.steps[i + 1]);

    // 只比较球在中场、同队连续控制时的站位，避免把球离哪边球门更近当成阵型差异。
    const prev = t.steps[i - 1];
    if (Math.abs(f.to.x - 52.5) > 12 || prev.side !== step.side || !openPlay.has(prev.kind)) continue;
    // 反击可能从很深的位置发起。报告终点站位，同时按同一人的起止差判断阵型移动方向。
    const keys = outfield(0);
    const points = keys.map(key => f.finish.get(key));
    const ys = points.map(p => p.y);
    const sample = step.side === 0 ? attack : defence;
    sample.gain += keys.reduce((sum, key) => sum + f.finish.get(key).x - f.start.get(key).x, 0) / keys.length;
    sample.depth += points.reduce((sum, p) => sum + p.x, 0) / points.length;
    sample.width += Math.max(...ys) - Math.min(...ys);
    sample.count++;
  }
  stats.matches++;
}

const formations = Object.keys(E.FORMATIONS_MAP);
assert.equal(formations.length, 12);
const shapes = formations.map(formation => {
  const attack = sampleShape();
  const defence = sampleShape();
  for (let trial = 0; trial < 4; trial++) {
    const t = fixture(formation, trial);
    assert.equal(t.teams[0].formation, formation);
    inspect(t, attack, defence);
  }
  const gain = attack.gain / attack.count - defence.gain / defence.count;
  const spread = attack.width / attack.count - defence.width / defence.count;
  assert(gain > 0, formation + " 有球时未比无球时更加前移 " + gain);
  assert(spread > 0, formation + " 有球和无球时未拉开阵型宽度 " + spread);
  return {
    formation,
    attackingDepth: +(attack.depth / attack.count).toFixed(2),
    defendingDepth: +(defence.depth / defence.count).toFixed(2),
    gain: +gain.toFixed(2),
    spread: +spread.toFixed(2),
  };
});

console.log(JSON.stringify({ seed, ...stats, shapes }, null, 2));
assert(stats.red > 0 && stats.subs > 0, "未实际覆盖红牌或换人");
// 要求一批真实比赛中反复出现配合，避免一次偶然跑位就让整套阵型回归通过。
assert(stats.support > stats.wide / 5, "不足两成边路推进同时出现弱侧和中路接应");
assert(stats.press > stats.close / 2, "可近身防守时主动上抢未过半");
assert(stats.recoveries > stats.advancedBacks / 2, "丢球后压过中线的边后卫回追未过半");
