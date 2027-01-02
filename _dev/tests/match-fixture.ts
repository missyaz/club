// 用成品包与真实球队名单推演。VM 只暴露测试入口，不改变同一进程内的全局 Math。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const env: any = {};
const seededMath = Object.create(Math);
const hooks = [
  "createMatchTimeline", "branchTimeline", "matchSide", "computeSidePower", "automaticSubs",
  "matchScorers", "pitchFormation", "pitchRenderer", "simulateScore", "worldClub", "playFixture",
  "tacticalFamily", "settleEnglishPlayoff", "stoppageSeconds",
];
vm.compileFunction(
  script.replace("const Engine = {", "const Engine = {" + hooks.join(",") + ","),
  ["globalThis", "Math"],
)(env, seededMath);
const E = env.FD_ENGINE;
const seed = "batch4/forward";
E.setRng(E.NEWGEN.stream(seed));
const s = E.newGame("eng_man_red");
s.coach.relation = 95;
s.coach.power = 20;
const opponent = "eng_south_gulls";
E.worldClub(s, opponent);
const starters = [s.clubId, opponent].map(id => E.matchSide(s, id, s.league, false));
assert(starters.every(side => side.players.length === 11));
seededMath.random = () => {
  throw new Error("比赛逻辑必须使用种子随机流");
};

// 两队交替主客场，以同一中立场基准控制战力差，其余球员属性、换人候选沿用实际数据。
function prepare(sides, gap: number) {
  const plans = sides.map((side, i) => ({
    power: { ...E.computeSidePower(side), power: 145 + (i ? -gap : gap) / 2 },
    intensity: 1,
    swaps: E.automaticSubs(side),
    boost: side.active ? 1.25 : 0,
  }));
  return (label: string, knockout = false, oldGoals = 0, penaltyDraw = 0.65, cup = "", round = 1) => {
    const meta = {
      competition: cup || s.league, label, focus: "", round,
      kind: cup ? "domestic_cup" : "league", neutral: true,
    };
    const oldScore = { hg: oldGoals, ag: 0, xg: [oldGoals, 0], notes: [] };
    return E.createMatchTimeline(
      s, sides, plans, meta, oldScore, E.NEWGEN.stream(seed + "/" + label),
      knockout, penaltyDraw, false, false,
    );
  };
}

// 第一段的补时仍属第 45 分钟，之后每段的索引包含前面已踢完的补时。
// 每段独立重算耗时，含该段补时中新增的伤停、VAR 等延误。
function verifyPeriods(t) {
  const minutes = rows => Math.floor(E.stoppageSeconds(rows) / 60);
  const first = t.events.filter(e => e.minute <= 45);
  const regular = t.extra?.regulationEnd ?? t.end;
  const second = t.events.filter(e => e.minute > 45 && e.minute <= regular);
  assert.equal(t.firstAdded, minutes(first), "上半场补时与实际损耗不同");
  assert.equal(t.firstMomentum?.length ?? 0, t.firstAdded);
  assert.equal(regular, 90 + minutes(second), "下半场补时与实际损耗不同");
  assert.equal(t.momentum.length, t.end);
  const score = t.extra ? E.matchSnapshot(t, regular).score : t.ftState.score;
  const needExtra = t.knockout && !t.straightToPens && score[0] === score[1];
  assert.equal(!!t.extra, needExtra, "加时与赛事及常规时间比分不符");
  if (t.extra) {
    const { halfEnd, end } = t.extra;
    const early = t.events.filter(e => e.minute > regular && e.minute <= halfEnd);
    const late = t.events.filter(e => e.minute > halfEnd);
    assert.equal(halfEnd, regular + 15 + minutes(early), "加时上半场须踢满 15 分钟和补时");
    assert.equal(end, halfEnd + 15 + minutes(late), "加时下半场须踢满 15 分钟和补时");
    assert.equal(t.end, end);
  }
}

module.exports = { E, seed, s, opponent, starters, prepare, verifyPeriods };
