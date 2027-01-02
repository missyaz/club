// 复用 H5 构建产物，只在测试 VM 中暴露内部函数。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const ctx = vm.createContext({ console });
vm.runInContext(
  script.replace("const Engine = {", `const Engine = {
    SLOT_BASE, TACTIC_FORMATION_POOL, freezeCoachFormations, xiPowerParts,
    pitchFormation, recordSeasonLineup, renderHireModal, renderSquadRadar,
    recordClubTransfer, settleRecruitmentWindow, deliverRecruitmentConflict, closeCoachAgreements,
  `),
  ctx,
);
const E = ctx.FD_ENGINE;
E.setRng(E.NEWGEN.stream("batch2-formations"));
const template = E.newGame("eng_man_red");
const fresh = () => structuredClone(template);

// 每个位置只给一名自然熟练球员，避免数据库副位置掩盖排位或空缺。
function squadFor(code: string) {
  return E.formationSpec(code).slots.map((slot, i) => ({
    player_id: "slot-" + i,
    name: slot.label + i,
    position: slot.scoutPos,
    ability: 80,
    age: 25,
    tactic_tags: ["快速防反"],
    traits: [],
    role_promise: "常规主力",
  }));
}

const vacantByCode = {
  "4-3-3": 9, "4-2-3-1": 7, "4-1-4-1": 9, "4-4-2": 8,
  "3-5-2": 10, "3-4-3": 9, "5-3-2": 10, "4-2-2-2": 8,
  "4-3-1-2": 8, "4-3-2-1": 9, "3-4-1-2": 8, "5-4-1": 9,
};
const newFormations = {
  "4-2-2-2": ["高位逼抢", "快速防反"],
  "4-3-1-2": ["传控渗透", "快速防反"],
  "4-3-2-1": ["传控渗透", "高位逼抢"],
  "3-4-1-2": ["三中卫翼卫", "传控渗透"],
  "5-4-1": ["快速防反", "三中卫翼卫"],
};
assert.equal(Object.keys(E.FORMATIONS_MAP).length, 12);
for (const coach of template.newgenCoaches) {
  const pool = E.TACTIC_FORMATION_POOL[coach.tactic];
  assert.notEqual(coach.formationPool, pool);
  assert.equal(coach.formationPool.join(), pool.join());
  assert(pool.includes(coach.formation));
}
for (const [code, tactics] of Object.entries(newFormations)) {
  for (const [tactic, pool] of Object.entries<string[]>(E.TACTIC_FORMATION_POOL))
    assert.equal(pool.includes(code), tactics.includes(tactic), tactic + " " + code);
}
for (const [code, expected] of Object.entries(vacantByCode)) {
  const s = fresh();
  const form = E.formationSpec(code);
  const indices = form.rows.flatMap(row => row.indices);
  assert.equal(form.code, code);
  assert.equal(form.slots.length, 11);
  assert.equal(indices.sort((a, b) => a - b).join(), "0,1,2,3,4,5,6,7,8,9,10");
  s.coach.formation = code;
  s.coach.formationPool = [code];
  const board = E.renderSquadRadar(s);
  assert.equal((board.match(/class="pitch-slot /g) || []).length, 11);
  for (const row of form.rows) assert(board.includes("pitch-line " + row.style));
  s.squad = squadFor(code);
  const full = E.selectBestXI(s, false);
  assert.equal(full.xi.length, 11, code);
  assert.equal(new Set(full.xi).size, 11);
  const short = E.selectBestXI(s, false, s.coach, undefined, 1);
  assert.equal(short.formation.code, code);
  assert.equal(short.xi.length, 10);
  assert.equal(short.vacant.join(), String(expected));
  assert.equal(short.slots[expected].player, null);
  assert.equal(short.slots[expected].kind, "red");
  assert.equal(short.missingCount, 0);
  // 中卫被罚下，演播室应有人回撤至该槽，真正空出的仍是规定的前场槽。
  const players = full.xi.slice();
  const team = { formation: code, slotOrder: players.map((_, i) => i) };
  players[1] = null;
  const shape = E.pitchFormation(team, players);
  const anchors = E.formationAnchors(code, short.vacant);
  assert.equal(anchors[expected], null);
  assert.equal(shape.filter(Boolean).length, 10);
  assert(shape.some(a => a?.slot === 1));
  assert(!shape.some(a => a?.slot === expected));
  for (const a of shape.filter(Boolean)) {
    assert.equal(a.x, anchors[a.slot].x);
    assert.equal(a.y, anchors[a.slot].y);
  }
  const spots = E.formationAnchors(code);
  assert.equal(new Set(spots.map(p => [p.x, p.y].join())).size, 11);
  assert(Math.abs(anchors[1].y - 0.5) < Math.abs(spots[1].y - 0.5));
  assert.equal(E.pitchFormation({ formation: code }, players), undefined);
}

// 旧帅不漂移。新帅冻池后首发有空缺可临时调整，不能改写原首选。
{
  const s = fresh();
  assert(s.coach.formationPool.includes(s.coach.formation));
  s.squad = squadFor("4-3-1-2");
  s.coach = { tactic: "快速防反", formation: "4-4-2", relation: 80 };
  assert.equal(E.selectBestXI(s, false).formation.code, "4-4-2");
  assert.equal(s.coach.formationPool, undefined);
  const old = { ...s.coach, formationPool: ["4-4-2"] };
  E.freezeCoachFormations(old);
  assert.equal(E.selectBestXI(s, false, old).formation.code, "4-4-2");
  assert.deepEqual(old.formationPool, ["4-4-2"]);
  E.freezeCoachFormations(s.coach);
  assert(s.coach.formationPool.includes("4-3-1-2"));
  assert.equal(E.selectBestXI(s, false).formation.code, "4-3-1-2");
  const candidate = E.coachLineupPreview(s, { ...s.coach });
  assert.equal(candidate.code, "4-4-2");
  assert.match(candidate.label, /缺边前卫 · 薄弱/);
  assert.equal(E.chooseCoachAlternative(s), "4-3-1-2");
  assert.equal(s.coach.formation, "4-4-2");
  assert.equal(E.lineupSeasonTotals(s).lineups, 0);
}

// 完整首发时检验两个临界值。三名客串扣 4.5，备选仅客串后腰扣 2.5。
{
  const s = fresh();
  s.coach.formation = "4-4-2";
  s.coach.formationPool = ["4-4-2", "4-3-2-1"];
  s.squad = squadFor("4-3-2-1");
  s.squad[5].position = "中场";
  for (const p of s.squad.filter(p => p.position === "中场"))
    p.pos_prof = { 边锋: 14, 前锋: 14, 后腰: 14 };
  const main = E.selectBestXI(s, false, "4-4-2");
  assert.equal(main.xi.length, 11);
  assert.equal(E.xiPowerParts(s, main).posPenalty, -4.5);
  const alternate = E.selectBestXI(s, false);
  assert.equal(E.xiPowerParts(s, alternate).posPenalty, -2.5);
  assert.equal(alternate.formation.code, "4-3-2-1");
  s.squad[1].position = "边后卫";
  s.squad[1].pos_prof = { 中卫: 14 };
  s.squad[6].position = "边锋";
  s.squad[6].pos_prof = { 中场: 14 };
  assert.equal(E.selectBestXI(s, false).formation.code, "4-4-2", "改善不足 2 分");
}

{
  const s = fresh();
  const preview = E.coachLineupPreview(s);
  assert.match(preview.label, /班底契合：[高中低]（约 \d+%–\d+%）/);
  assert(preview.gaps.length >= 2 && preview.gaps.length <= 3);
  assert.equal(preview.posPenalty, E.xiPowerParts(s).posPenalty);
  const modal = E.renderHireModal(s);
  assert.match(modal, /班底契合：[高中低]（约 \d+%–\d+%）/);
  assert.doesNotMatch(modal, /适配 \d+%/);
}

// 真实比赛结算才计数，替补与首发换位不会生成新组合。
{
  const s = fresh();
  s.round = 4;
  s.inboxEvents = [];
  assert(E.advanceRound(s, "all").ok);
  const t = s.liveMatch.timeline;
  const team = t.teams[t.managed];
  assert.equal(E.lineupSeasonTotals(s).lineups, 0);
  assert(E.closeBroadcast(s, t.seed, true).ok);
  assert.equal(E.lineupSeasonTotals(s).lineups, 1);
  const players = team.players.slice(0, 11).reverse();
  const next = { ...team, players, formation: team.formation === "5-4-1" ? "4-3-3" : "5-4-1" };
  E.recordSeasonLineup(s, next);
  E.recordSeasonLineup(s, next);
  assert.equal(E.lineupSeasonTotals(s).formations, 2);
  assert.equal(E.lineupSeasonTotals(s).lineups, 1);
  assert.equal(s.news.filter(n => n.tag === "变阵简报" && n.title.includes(next.formation)).length, 1);
  next.players[0] = { key: "new-starter" };
  E.recordSeasonLineup(s, next);
  assert.equal(E.lineupSeasonTotals(s).lineups, 2);
}

console.log("Batch 2 · 12 套阵型、红牌补位、选帅区间、变阵与首发去重通过");
const { checkDiagnostics } = require("./test-batch2-diagnostics.ts");
checkDiagnostics(E, fresh());

// 从正式转会登记入口触发冲突，关闭窗口后重新读档，四项决定均实际结算。
function routeFixture(start: number) {
  const state = fresh();
  state.round = start;
  state.coach.relation = 60;
  state.coach.formationPool = ["4-3-3", "4-4-2"];
  state.coach.formation = "4-3-3";
  state.trust = 60;
  state.lockerRoom = 70;
  state.cash = 200;
  for (const p of state.squad.slice(0, 2)) {
    p.tactic_tags = [];
    p.traits = [];
    E.recordClubTransfer(state, p, "", state.clubId, 12);
    E.recordClubTransfer(state, p, "", state.clubId, 12);
  }
  assert.equal(state.director.tacticalDivergence, 4);
  E.settleRecruitmentWindow(state);
  const saved = JSON.parse(JSON.stringify(state));
  saved.round++;
  E.deliverRecruitmentConflict(saved);
  E.deliverRecruitmentConflict(saved);
  const cards = saved.inboxEvents.filter(item => item.eventId === "__route__");
  assert.equal(cards.length, 1);
  assert.equal(cards[0].options.length, 4);
  return { state: saved, uid: cards[0].uid };
}

for (const choice of [0, 2, 3]) {
  const { state, uid } = routeFixture(4);
  assert(E.resolveEvent(state, uid, choice).ok);
  assert(!E.resolveEvent(state, uid, choice).ok);
  if (choice === 0) assert.equal(state.coach.formation, "4-4-2");
  if (choice === 2) {
    assert.equal(state.coach.relation, 48);
    assert.equal(state.lockerRoom, 64);
  }
  if (choice === 3) assert(state.coach.isInterim);
}

for (const outcome of ["兑现", "违约", "客观失效"]) {
  const start = outcome === "兑现" ? 8 : 4;
  const { state, uid } = routeFixture(start);
  assert(E.resolveEvent(state, uid, 1).ok);
  const q = state.world.promises.at(-1);
  assert.equal(q.kind, "recruit_fit");
  assert.equal(q.status, "进行中");
  assert.equal(q.targetTurn, start + 4);
  if (outcome === "客观失效") {
    state.coach.coach_id = "next";
    E.closeCoachAgreements(state);
    assert.equal(q.status, outcome);
    continue;
  }
  if (start === 8) {
    state.round = 12;
    E.settlePromises(state);
    assert.equal(q.status, "进行中");
    state.season++;
    state.round = 4;
    const p = state.squad[2];
    p.position = q.position;
    p.tactic_tags = [state.coach.tactic];
    p.traits = [];
    E.recordClubTransfer(state, p, "", state.clubId, 1);
  } else state.round = 8;
  E.settleRecruitmentWindow(state);
  E.settleRecruitmentWindow(state);
  assert.equal(q.status, outcome);
  assert(q.settlement);
  assert.equal(state.coach.relation, outcome === "兑现" ? 66 : 50);
  assert.equal(state.trust, outcome === "兑现" ? 62 : 60);
  assert.equal(state.director.tacticalDivergence, outcome === "兑现" ? 0 : 2);
}
