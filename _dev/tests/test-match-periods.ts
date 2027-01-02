// 用真实比赛生成器对照同一种子的联赛与淘汰赛。除是否决胜外，双方名单、战术和主场条件不变。
const assert = require("node:assert/strict");
const { E, seed, starters, prepare, verifyPeriods } = require("./match-fixture.ts");
const create = prepare(starters, 0);
const random = E.NEWGEN.stream(seed + "/periods");
const counts = {
  matches: 240, leagueDraws: 0, extra: 0, shootouts: 0, early: 0, sudden: 0,
  zeroAdded: 0, extended: 0, kicks: 0, rotated: 0,
};

// 区分一次连续换人与重复停表。无停表不应被强行补足一分钟。
assert.equal(E.stoppageSeconds([]), 0);
const change = { kind: "sub", minute: 66 };
assert.equal(E.stoppageSeconds([change, change]), 40);
assert.equal(E.stoppageSeconds([change, { ...change, minute: 67 }]), 60);
assert(E.stoppageSeconds([{ kind: "var_check" }, { kind: "injury" }]) >= 120);

// 英冠半决赛以两场合计为准，首回合与次回合任一单场打平都不能提前抽签。
function verifyPlayoffs() {
  const game = (hg: number, ag: number) => ({ hg, ag, gap: 0, xg: [1.32, 1.32] });
  const noDraw = () => assert.fail("非平局不应触发加时判定");
  const firstDraw = E.settleEnglishPlayoff(game(1, 1), game(0, 2), noDraw);
  assert.deepEqual([firstDraw.a, firstDraw.b, firstDraw.winner], [1, 3, 1]);
  const lastDraw = E.settleEnglishPlayoff(game(1, 3), game(2, 2), noDraw);
  assert.deepEqual([lastDraw.a, lastDraw.b, lastDraw.winner], [5, 3, 0]);
  assert.equal(E.settleEnglishPlayoff(null, game(1, 0), noDraw).winner, 0);

  // 首回合 2–0、次回合 3–1，客场进球不同但总分相同。与中立场单场平局对照。
  let decidedInExtra = 0;
  let decidedOnPens = 0;
  for (let i = 0; i < 32; i++) {
    const draw = E.NEWGEN.stream("playoffs-" + i)();
    const semi = E.settleEnglishPlayoff(game(2, 0), game(3, 1), () => draw);
    const final = E.settleEnglishPlayoff(null, game(3, 3), () => draw);
    assert.deepEqual(semi, final);
    assert.deepEqual([semi.a, semi.b], semi.extra.map(n => n + 3));
    if (semi.a === semi.b) {
      decidedOnPens++;
      assert.notEqual(semi.pens[0], semi.pens[1]);
      assert.equal(semi.winner, Number(semi.pens[1] > semi.pens[0]));
    } else {
      decidedInExtra++;
      assert(!semi.pens);
      assert.equal(semi.winner, Number(semi.b > semi.a));
    }
  }
  assert(decidedInExtra && decidedOnPens);
}
verifyPlayoffs();

function verifyShootout(t) {
  const kicks = t.shootout;
  const steps = t.steps.filter(step => step.kind === "shootout");
  const result = t.events.filter(e => e.kind === "penalties");
  const tied = t.ftState.score[0] === t.ftState.score[1];
  const required = !!t.extra && tied;
  assert.equal(!!kicks, required);
  assert.equal(result.length, Number(required));
  assert.equal(!!t.ftState.penaltyWinner, required);
  assert.equal(steps.length, kicks?.length ?? 0);
  if (!required) return;

  counts.shootouts++;
  counts.kicks += kicks.length;
  if (kicks.length < 10) counts.early++;
  if (kicks.length > 10) counts.sudden++;
  const active = [0, 1].map(side => E.pitchPlayers(t, side, t.end));
  const eligible = active.map(lineup => new Set(lineup.filter(Boolean).map(player => player.key)));
  const keepers = active.map((lineup, side) => {
    const slots = E.pitchFormation(t.teams[side], lineup);
    return lineup[slots.findIndex(slot => slot?.position === "门将")].key;
  });
  const rotation = Math.min(eligible[0].size, eligible[1].size);
  if (kicks.length > 2 * rotation) counts.rotated++;
  const used = [new Set(), new Set()];
  const attempts = [0, 0];
  const goals = [0, 0];
  for (const [i, kick] of kicks.entries()) {
    const { side, player, keeper, result, y, dive } = kick;
    assert.equal(side, (kicks[0].side + i) % 2, "每次主罚后交换球队");
    assert(eligible[side].has(player), "离场球员不能参加点球大战");
    assert.equal(keeper, keepers[1 - side]);
    if (used[side].size === rotation) used[side].clear();
    assert(!used[side].has(player), "尚未轮遍全部主罚球员");
    used[side].add(player);
    assert(["goal", "save", "miss"].includes(result));
    assert(Number.isFinite(y) && Number.isFinite(dive));
    assert.equal(Math.abs(y - 0.5) * 68 > 3.66, result === "miss", "罚偏必须飞到门框外");
    if (result === "save") assert.equal(y, dive);
    const step = steps[i];
    assert.equal(step.minute, t.end);
    assert.equal(step.side, side);
    assert.equal(step.player, player);
    assert.equal(step.target, keeper);
    assert.equal(step.ty, y);
    attempts[side]++;
    if (result === "goal") goals[side]++;

    // 前五轮按尚可追平的最大球数判断，突然死亡须双方踢完同一轮才可分胜负。
    const decided = i < 10
      ? goals[0] > goals[1] + 5 - attempts[1] || goals[1] > goals[0] + 5 - attempts[0]
      : attempts[0] === attempts[1] && goals[0] !== goals[1];
    assert.equal(decided, i === kicks.length - 1, "点球大战提前终止或胜负已定后继续罚球");
  }
  const winner = Number(goals[1] > goals[0]);
  assert.equal(result[0].side, winner);
  assert.equal(result[0].minute, t.end);
  assert.equal(result[0].step, t.steps.length - 1, "必须踢完最后一脚才公布点球胜负");
  assert.equal(t.ftState.penaltyWinner, t.teams[winner].id);

  // 移除决胜阶段后，射门、破门、扑救、xG 和个人数据均应保持原值。
  const regular = {
    ...t,
    steps: t.steps.filter(step => step.kind !== "shootout"),
    events: t.events.filter(e => e.kind !== "penalties"),
    shootout: undefined,
  };
  const snapshot = E.matchSnapshot(regular, t.end);
  for (const field of ["score", "shots", "target", "saves", "xg", "blocked", "post", "offside"]) {
    assert.deepEqual(t.ftState[field], snapshot[field]);
  }
  for (const side of [0, 1]) {
    const shots = regular.steps.filter(step => step.kind === "shot" && step.side === side);
    assert.equal(shots.length, snapshot.shots[side]);
    const stats = Object.values<any>(t.ftState.players[side]);
    assert.equal(stats.reduce((n, p) => n + p.goals, 0), snapshot.score[side]);
    assert.equal(stats.reduce((n, p) => n + p.saves, 0), snapshot.saves[side]);
  }
}

// 在每道轮次分界两侧各找一场自然战平的比赛，直接点球时不能多计三十分钟。
for (const [cup, firstExtra] of [["法国杯", 6], ["意大利杯", 5], ["足协杯", 3]] as const) {
  for (const round of [firstExtra - 1, firstExtra]) {
    let covered = false;
    for (let i = 0; i < 50 && !covered; i++) {
      const t = create("round-" + i, true, 0, 0.57, cup, round);
      assert.equal(t.straightToPens, round < firstExtra);
      const regular = E.matchSnapshot(t, t.extra?.regulationEnd ?? t.end);
      if (regular.score[0] !== regular.score[1]) continue;
      verifyPeriods(t);
      if (round < firstExtra) {
        assert(t.shootout.length >= 6 && t.ftState.penaltyWinner);
        assert.deepEqual(t.ftState.score, regular.score);
      } else {
        assert(t.extra && t.extra.end - t.extra.regulationEnd >= 30);
      }
      covered = true;
    }
    assert(covered, cup + " 未覆盖轮次 " + round);
  }
}

for (let i = 0; i < counts.matches; i++) {
  const label = "periods-" + i;
  const cup = create(label, true, 0, random());
  verifyPeriods(cup);
  verifyShootout(cup);
  if (!cup.firstAdded) counts.zeroAdded++;
  const initial = cup.events.filter(e => e.minute <= 45 && !e.added);
  if (cup.firstAdded > Math.floor(E.stoppageSeconds(initial) / 60)) counts.extended++;
  if (!cup.extra) continue;
  counts.extra++;
  const { regulationEnd, halfEnd, end, reversed } = cup.extra;
  const league = create(label);
  assert.equal(league.end, regulationEnd);
  assert.equal(league.ftState.score[0], league.ftState.score[1]);
  assert(!league.extra && !league.shootout && !league.ftState.penaltyWinner);
  assert.deepEqual(league.steps, cup.steps.filter(step => step.minute <= regulationEnd));
  counts.leagueDraws++;
  assert.equal(typeof reversed, "boolean");
  const extraSteps = cup.steps.filter(step => step.minute > regulationEnd && step.kind !== "shootout");
  const played = new Set(extraSteps.map(step => step.minute));
  for (let minute = regulationEnd + 1; minute <= end; minute++) {
    assert(played.has(minute), "加时赛每分钟都必须有真实比赛动作");
  }
  const openings = [regulationEnd + 1, halfEnd + 1].map(m =>
    extraSteps.find(step => step.minute === m && step.kind === "pass" && step.x === 0.5 && step.y === 0.5));
  assert(openings.every(Boolean), "加时两个半场都从中圈开球");
  assert.notEqual(openings[0].side, openings[1].side);

  // 读档后保持原执教选择，必须逐球一致。中场重新决策后不能遗留旧分支的加时或点球。
  const saved = JSON.parse(JSON.stringify(cup));
  const restored = E.branchTimeline(saved, "quiet");
  assert.deepEqual(restored.extra, cup.extra);
  assert.deepEqual(restored.shootout, cup.shootout);
  const branch = E.branchTimeline(saved, "protect");
  verifyPeriods(branch);
  assert.equal(!!branch.shootout, !!branch.extra && branch.ftState.score[0] === branch.ftState.score[1]);
}
assert(counts.zeroAdded && counts.extended, "应覆盖零补时和补时内延误继续延长");
assert(counts.extra > counts.shootouts && counts.leagueDraws, "应覆盖加时决胜以及常规赛平局");
assert(counts.early && counts.sudden && counts.rotated, "应覆盖提前取胜、突然死亡与全员主罚后再次轮换");
console.log(JSON.stringify(counts, null, 2));
