// 验证红黄牌跨场停赛、分赛事黄牌累计与跨季重置，以及真实比赛事件与非均匀演播时钟。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const env: any = {};
const hooks = [
  "createMatchTimeline",
  "matchSide",
  "computeSidePower",
  "automaticSubs",
  "playFixture",
  "applyMatchDiscipline",
  "resetSeasonDiscipline",
  "worldPersonKey",
  "advancePitchClock",
  "visibleBroadcast",
  "matchMotion",
  "pitchCursor",
  "pitchLookup",
  "worldClub",
];
vm.compileFunction(
  script.replace("const Engine = {", "const Engine = {" + hooks.join(",") + ","),
  ["globalThis"],
)(env);
const E = env.FD_ENGINE;

// 1. 分赛事停赛与黄牌累计测试
{
  E.setRng(E.NEWGEN.stream("discipline/test/1"));
  const s = E.newGame("eng_man_red");
  const opp = "eng_south_gulls";
  E.worldClub(s, opp);
  const side = E.matchSide(s, s.clubId, s.league, false, true, false, "league");
  const star = side.players[1];
  const starKey = E.worldPersonKey(star);

  // 模拟直接红牌：联赛停赛 2 场，不影响欧冠出场
  const directRedTimeline: any = {
    events: [{ minute: 55, side: 0, kind: "red", player: starKey, text: star.name + "被红牌罚下" }],
    notes: [star.name + " 直接红牌"],
  };
  E.applyMatchDiscipline(s, side, "league", directRedTimeline, 0);
  assert.equal(E.playerBanMatches(s, star, "league"), 2, "直红应停赛 2 场联赛");
  assert.equal(E.playerBanMatches(s, star, "ucl"), 0, "联赛直红不应阻塞欧冠");
  assert.equal(E.isPlayerOut(s, star, "league"), true, "联赛选人应排除停赛球员");
  assert.equal(E.isPlayerOut(s, star, "ucl"), false, "欧冠选人不应排除仅联赛停赛球员");

  // 联赛选人应自动跳过该球员
  const nextLeagueSide = E.matchSide(s, s.clubId, s.league, false, true, false, "league");
  assert(!nextLeagueSide.lineup.includes(starKey), "停赛球员不得入选下场联赛首发");

  // 欧冠选人仍可用
  const uclSide = E.matchSide(s, s.clubId, s.league, true, true, false, "ucl");
  assert(uclSide.roster.some(p => E.worldPersonKey(p) === starKey));

  // 服刑 1 场联赛后停赛剩余 1 场
  E.applyMatchDiscipline(s, nextLeagueSide, "league", { events: [], notes: [] }, 0);
  assert.equal(E.playerBanMatches(s, star, "league"), 1, "缺席 1 场联赛后停赛应减为 1");

  // 再服刑 1 场联赛后解禁
  E.applyMatchDiscipline(s, nextLeagueSide, "league", { events: [], notes: [] }, 0);
  assert.equal(E.playerBanMatches(s, star, "league"), 0, "服完 2 场后应自动解禁");
  assert.equal(E.isPlayerOut(s, star, "league"), false);

  // 两黄变一红只停 1 场，且这两黄不额外叠加进联赛黄牌累计
  const twoYellows: any = {
    events: [
      { minute: 20, side: 0, kind: "yellow", player: starKey, text: star.name + "吃到黄牌" },
      { minute: 70, side: 0, kind: "yellow", player: starKey, text: star.name + "吃到黄牌" },
      { minute: 70, side: 0, kind: "red", player: starKey, text: star.name + "两黄变一红" },
    ],
    notes: [star.name + " 两黄变一红"],
  };
  E.applyMatchDiscipline(s, side, "league", twoYellows, 0);
  assert.equal(E.playerBanMatches(s, star, "league"), 1, "两黄变一红应停 1 场");
  assert.equal(E.playerYellowCount(s, star, "league"), 0, "两黄变一红不重复叠加进赛季黄牌累计");

  // 欧冠累计 3 张黄牌自动停赛 1 场
  const other = side.players[2];
  const otherKey = E.worldPersonKey(other);
  const singleYellow = {
    events: [{ minute: 40, side: 0, kind: "yellow", player: otherKey, text: other.name + "吃到黄牌" }],
    notes: [],
  };
  E.applyMatchDiscipline(s, uclSide, "ucl", singleYellow, 0);
  E.applyMatchDiscipline(s, uclSide, "ucl", singleYellow, 0);
  assert.equal(E.playerYellowCount(s, other, "ucl"), 2);
  assert.equal(E.playerBanMatches(s, other, "ucl"), 0);
  assert.equal(E.playerDisciplineSummary(s, other).yellows.find(y => y.bucket === "ucl")?.risk, true);
  E.applyMatchDiscipline(s, uclSide, "ucl", singleYellow, 0);
  assert.equal(E.playerYellowCount(s, other, "ucl"), 0);
  assert.equal(E.playerBanMatches(s, other, "ucl"), 1, "欧冠累计 3 黄应停赛 1 场");

  // 跨赛季重置：清空累计黄牌与杯赛停赛
  E.applyMatchDiscipline(s, uclSide, "league", singleYellow, 0);
  assert.equal(E.playerYellowCount(s, other, "league"), 1);
  E.resetSeasonDiscipline(s);
  assert.equal(E.playerYellowCount(s, other, "league"), 0, "跨季黄牌累计应清零");
  assert.equal(E.playerBanMatches(s, other, "ucl"), 0, "跨季欧冠停赛应清零");
}

// 2. 新增真实比赛事件覆盖 & 非均匀动作时长演播时钟测试
{
  E.setRng(E.NEWGEN.stream("events/extra/check"));
  const s = E.newGame("eng_man_red");
  const opp = "eng_south_gulls";
  E.worldClub(s, opp);
  const sides = [s.clubId, opp].map(id => E.matchSide(s, id, s.league, false));
  const plans = sides.map((side, i) => ({
    power: { ...E.computeSidePower(side), power: 145 },
    intensity: 1,
    swaps: E.automaticSubs(side),
    boost: i === 0 ? 1.25 : 0,
  }));
  const seen = new Set<string>();
  let sampleTimeline: any = null;
  for (let i = 0; i < 80; i++) {
    const meta = { competition: s.league, label: "测试 " + i, focus: "", round: 1, kind: "league", neutral: true };
    const t = E.createMatchTimeline(
      s, sides, plans, meta, { notes: [], tempo: 1 }, E.NEWGEN.stream("extra/" + i),
      false, 0.5, false, false,
    );
    if (!sampleTimeline) sampleTimeline = t;
    for (const e of t.events) seen.add(e.kind);
    for (const st of t.steps) seen.add(st.kind);
  }
  for (const kind of ["freekick", "throwin", "var_check", "claim", "aerial", "mistake", "crowd"]) {
    assert(seen.has(kind), "80 场内应出现真实比赛事件：" + kind);
  }

  // 每段补时都来自轨迹真实时长，不能和第 45 分钟一起压缩到固定上限。
  const lookup = E.pitchLookup(sampleTimeline);
  const { frames } = E.matchMotion(sampleTimeline);
  const live = {
    timeline: sampleTimeline, minute: 44, fraction: 0,
    speed: 1, phase: "first_half", density: "full", paused: false,
  };
  const addedShown = new Set<number>();
  const indices = lookup.groups[45];
  for (const index of indices) {
    const seconds = frames[index].duration;
    assert.equal(E.advancePitchClock(live, seconds / 2), false);
    const view = E.visibleBroadcast(live);
    assert.equal(view.t.firstAdded, sampleTimeline.steps[index].added ?? 0);
    addedShown.add(view.t.firstAdded);
    assert.equal(E.advancePitchClock(live, seconds / 2), index === indices.at(-1));
  }
  assert.equal(addedShown.size, sampleTimeline.firstAdded + 1);

  // 一帧跨过两分钟后，余秒必须按第三分钟的时长折算。
  live.minute = 0;
  const elapsed = lookup.durations[1] + lookup.durations[2] + lookup.durations[3] / 4;
  E.advancePitchClock(live, elapsed, () => live.minute++);
  assert.equal(live.minute, 2);
  assert(Math.abs(live.fraction - 0.25) < 1e-9);
}

console.log("红黄牌分赛事停赛与累计、新增真实比赛事件及按动作时长演播时钟全部通过");
