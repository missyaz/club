// 从网页成品启动真实开档。用同一阵容和赛程分别跑逼抢与传控，避免把换人差异当成战术效果。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const env: any = {};
const hooks = ["createMatchTimeline", "worldClub", "matchSide", "automaticSubs", "tacticalFamily"];
vm.compileFunction(
  script.replace("const Engine = {", "const Engine = {" + hooks.join(",") + ","),
  ["globalThis"],
)(env);
const E = env.FD_ENGINE;
const seed = "batch-b/possession";
E.setRng(E.NEWGEN.stream(seed));
const state = E.newGame("eng_man_red");
const opponent = "eng_south_gulls";
E.worldClub(state, opponent);
const home = E.matchSide(state, state.clubId, state.league, false);
const away = E.matchSide(state, opponent, state.league, false);

function schedule(tactic: string) {
  const coach = { ...home.coach, tactic };
  const sides = [{ ...home, coach, tactic: E.tacticalFamily(tactic) }, away];
  const plans = sides.map(side => ({
    power: E.computeSidePower(side),
    intensity: 1,
    swaps: E.automaticSubs(side),
    boost: 0,
  }));
  return (index: number) => {
    const label = seed + "/" + index;
    const meta = { competition: state.league, label, focus: "", round: 1, kind: "league" };
    return E.createMatchTimeline(
      state, sides, plans, meta, { notes: [] }, E.NEWGEN.stream(label),
      false, 0.5, false, false,
    );
  };
}

const pass = new Set(["pass", "through"]);
const regain = new Set(["tackle", "interception"]);
const play = new Set([...pass, "dribble"]);
const touch = new Set([...play, "cross", "shot", "mistake"]);
const pairs = 48;
const counts = {
  minuteLinks: 0,
  carries: 0,
  backPasses: 0,
  switches: 0,
  tackleBreaks: 0,
  interceptionBreaks: 0,
};

// 主队向右、客队向左。只算真正送到队友脚下的回传和换边，不计被断的传球意图。
function forwardMetres(step) {
  return (step.tx - step.x) * 105 * (step.side === 0 ? 1 : -1);
}

function inspect(t) {
  let errors = 0;
  for (let i = 1; i < t.steps.length; i++) {
    const prev = t.steps[i - 1];
    const step = t.steps[i];
    if (prev.minute <= 45 && step.minute > 45) continue;
    const label = t.label + " #" + i + " " + prev.kind + "→" + step.kind;
    if (play.has(prev.kind) && touch.has(step.kind)) {
      // 活球对接要同时满足人、球和球队连续。带球人自己保留球权，传球后看接应者。
      const holder = prev.kind === "dribble" ? prev.player : prev.target;
      assert.equal(step.side, prev.side, label + " 未争球即改变控球队");
      assert.equal(step.player, holder, label + " 控球人无故变化");
      assert.equal(step.x, prev.tx, label + " 纵向落点不连续");
      assert.equal(step.y, prev.ty, label + " 横向落点不连续");
      if (step.minute !== prev.minute && play.has(step.kind)) counts.minuteLinks++;
      if (prev.kind === "dribble" && step.kind === "dribble") counts.carries++;
      if (pass.has(prev.kind) && step.kind !== "mistake") {
        assert.notEqual(prev.player, prev.target, label + " 自传应记为带球");
        if (forwardMetres(prev) <= -5) counts.backPasses++;
        const otherWing = (prev.y - 0.5) * (prev.ty - 0.5) < 0;
        if (otherWing && Math.abs(prev.ty - prev.y) * 68 >= 34) counts.switches++;
      }
    }

    // 只有接球人停坏、被对手从失误落点抢到的完整序列，才计入逼抢下的停球失误。
    if (step.kind === "mistake" && step.side === 1 && pass.has(prev.kind)) {
      const won = t.steps[i + 1];
      assert(regain.has(won?.kind) && won.side === 0, label + " 停球失误后缺少对方断球");
      assert.equal(won.x, step.tx, label);
      assert.equal(won.y, step.ty, label);
      errors++;
    }

    // 断球者本人紧接着向前推进至少 5 米，排除球出界、死球重开和其他队员再捡球。
    if (regain.has(prev.kind) && play.has(step.kind) && prev.player === step.player &&
        forwardMetres(step) >= 5) {
      assert.equal(step.side, prev.side, label);
      assert.equal(step.x, prev.tx, label);
      assert.equal(step.y, prev.ty, label);
      if (prev.kind === "tackle") counts.tackleBreaks++;
      else counts.interceptionBreaks++;
    }
  }
  return errors;
}

const pressing = schedule("高位逼抢");
const possession = schedule("传控渗透");
const first = pressing(0);
let underPress = 0;
let underPossession = 0;
for (let i = 0; i < pairs; i++) {
  underPress += inspect(i === 0 ? first : pressing(i));
  underPossession += inspect(possession(i));
}

// 穿插其他比赛后再跑首场，检查持球状态和随机流未串场。
assert.deepEqual(pressing(0), first);
assert.notDeepEqual(pressing(1).steps, first.steps);
for (const [name, value] of Object.entries(counts)) {
  assert(value > 0, "未覆盖 " + name);
}
assert(underPress > underPossession, "高位逼抢应制造更多对手接球失误");
console.log(JSON.stringify({ seed, pairs, ...counts, underPress, underPossession }, null, 2));
