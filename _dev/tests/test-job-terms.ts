// 在成品脚本中调用真实辞职、面试、签约和经营动作，存取经过完整的生涯编码。
const assert = require("node:assert/strict");
const html = require("node:fs").readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context: any = { console };
require("node:vm").runInNewContext(
  script.replace(
    "const Engine = {",
    "const Engine = {snapshot,decodeBundle,jobDesk,vacancyInfo,INTERVIEW_PLANS," +
      "operationsDesk,finishOperations,decideTakeover,advanceDirectorPosts,",
  ),
  context,
);
const E = context.FD_ENGINE;
const load = (s) => E.decodeBundle(E.snapshot(s));
const posts = (s) => s.career.sim.directorPosts;
const applications = (s) => s.career.sim.applications;
const fresh = (seed = "posts") => {
  E.setRng(E.NEWGEN.stream(seed));
  const s = E.newGame("eng_man_red");
  s.career.reputation = 100;
  return s;
};
function apply(s, id) {
  const owner = E.vacancyInfo(s, id).owner;
  const index = E.jobInterview(id).answers.indexOf(E.INTERVIEW_PLANS[owner]);
  assert(E.applyVacancy(s, id).ok);
  assert(E.applyVacancy(s, id, index).ok);
  assert.equal(applications(s)[id].result, "offered");
}
function wait(s, turn: number) {
  while (E.worldTurn(s) < turn) assert(E.advanceUnemployed(s).ok);
}
function officeCount(s) {
  return Object.values<any>(posts(s)).filter((post) => post.holder === "player")
    .length;
}
function view(s) {
  const before = JSON.stringify(s);
  const ids = E.vacanciesNow(s);
  const labels: string[] = [];
  for (const page of ["jobs", ...ids.map((id) => "jobs:" + id)]) {
    E.jobDesk(s, page, (label) => labels.push(label));
  }
  assert.deepEqual(E.vacanciesNow(s), ids);
  assert.equal(JSON.stringify(s), before, "查看职位或面试页面不得更改世界");
  return { ids, labels };
}

// 三份录用同时存在。一家先选定其他继任者，另一家谢绝，最后一份仍可签约。
{
  let s = fresh();
  const old = s.clubId;
  assert.equal(Object.keys(posts(s)).length, E.CLUBS_DB.clubs.length);
  assert.equal(officeCount(s), 1);
  assert(E.leaveOffice(s).ok);
  assert.equal(officeCount(s), 0);
  assert.equal(posts(s)[old].holder, null);
  assert.equal(posts(s)[old].previous.reason, "主动辞职");
  const { ids } = view(s);
  assert(!ids.includes(old));
  const quick = ids.find((id) => posts(s)[id].closes === 2);
  const [declined, chosen] = ids.filter((id) => posts(s)[id].closes === 3);
  for (const id of [quick, declined, chosen]) apply(s, id);
  assert.equal(officeCount(s), 0);
  const until = applications(s)[quick].until;
  assert(E.respondVacancy(s, declined, false).ok);
  s = load(s);
  wait(s, 3);
  assert(E.worldTurn(s) <= until);
  assert(posts(s)[quick].holder && posts(s)[quick].holder !== "player");
  assert.notEqual(posts(s)[quick].holder, posts(s)[quick].previous.holder);
  assert.equal(applications(s)[quick].result, "closed");
  assert.match(applications(s)[quick].reason, /接任/);
  assert(!view(s).ids.includes(quick));
  s = load(s);
  assert(!E.respondVacancy(s, quick, true).ok);
  assert(!E.respondVacancy(s, declined, true).ok);
  assert.equal(applications(s)[chosen].result, "offered");
  const next = E.respondVacancy(s, chosen, true);
  assert(next.ok, next.message);
  assert(!E.respondVacancy(s, chosen, true).ok, "旧页面不能再次签约");
  s = load(next.state);
  assert.equal(officeCount(s), 1);
  assert.equal(posts(s)[chosen].holder, "player");
  assert.equal(posts(s)[chosen].since, E.worldTurn(s));
  assert.equal(Object.keys(applications(s)).length, 0);
  assert(!E.vacanciesNow(s).includes(chosen));
}

// 老档只有申请结果，展示时不补写岗位。确认入职才把原有聘书与实际岗位衔接。
{
  let s = fresh();
  assert(E.leaveOffice(s).ok);
  const id = E.vacanciesNow(s)[0];
  apply(s, id);
  delete applications(s)[id].batch;
  delete s.career.sim.directorPosts;
  delete s.career.sim.actions.directors;
  s = load(s);
  assert(view(s).ids.includes(id));
  const hired = E.respondVacancy(s, id, true);
  assert(hired.ok, hired.message);
  assert.equal(posts(hired.state)[id].holder, "player");
}

// 实际赛果触发季中解聘，过渡总监任期结束后可再竞聘。过期批次不能复活。
{
  let s = fresh("handover");
  const old = s.clubId;
  assert(E.leaveOffice(s).ok);
  wait(s, 2);
  assert(E.vacanciesNow(s).includes(old));
  apply(s, old);
  const original = { ...applications(s)[old] };
  wait(s, 5);
  assert(!E.vacanciesNow(s).includes(old));
  assert(posts(s)[old].interim);
  assert.equal(view(s).ids.length, 0, "招聘空窗不能临时抽队");
  const priorTable = E.domesticTable(s, "德乙");
  wait(s, 6);
  const opened = E.vacanciesNow(s);
  const id = opened.find((c) => E.domesticLeague(s, c) === "德乙");
  const row = priorTable.find((c) => c.clubId === id);
  assert(row.p > 0);
  assert(posts(s)[id].previous.reason.includes("第 " + row.rank + " 名"));
  const before = JSON.stringify(posts(s));
  E.advanceDirectorPosts(s);
  assert.equal(JSON.stringify(posts(s)), before);
  wait(s, 12);
  assert.equal(view(s).ids.length, 0);
  wait(s, 13);
  s = load(s);
  assert(E.vacanciesNow(s).includes(old));
  assert(posts(s)[old].batch > original.batch);
  applications(s)[old] = { ...original, until: 14 };
  assert(!E.respondVacancy(s, old, true).ok);
  apply(s, old);
  const next = E.respondVacancy(s, old, true);
  assert(next.ok, next.message);
  assert.equal(officeCount(next.state), 1);
  assert.equal(next.state.clubId, old);
}

// 低声望总监每季都有可应聘的公开职位，不能因固定种子长期卡死。
for (const seed of ["first", "second"]) {
  const s = fresh(seed);
  s.career.reputation = 0;
  assert(E.leaveOffice(s).ok);
  for (const turn of [1, 13, 25]) {
    wait(s, turn);
    const id = E.vacanciesNow(s).find(
      (c) => c !== s.clubId && E.vacancyInfo(s, c).min === 0,
    );
    assert(id);
    apply(s, id);
    assert(E.respondVacancy(s, id, false).ok);
  }
}

function ballot(s) {
  let saved;
  E.operationsDesk(s, "ops:bid", (label, run) => {
    if (label === "支持收购") saved = run;
  });
  assert(saved);
  return saved;
}
function takeover() {
  const s = fresh();
  const op = s.career.sim.clubs[s.clubId].operations;
  op.payrollYear = 0;
  op.deficit = 1;
  E.finishOperations(s, 5);
  assert.equal(op.bids.length, 1);
  return s;
}

// 原队能在下一回合自主表决。辞职、读档或同队换任后，缓存的按钮不能替董事会交割。
{
  const s = takeover();
  const callback = ballot(s);
  assert(E.leaveOffice(s).ok);
  const before = JSON.stringify(s);
  assert(!callback().ok);
  assert.equal(JSON.stringify(s), before);
  const waiting = load(s);
  const saved = JSON.stringify(waiting);
  assert(!E.decideTakeover(waiting, true).ok);
  assert.equal(JSON.stringify(waiting), saved);
  assert(E.advanceUnemployed(waiting).ok);
  const decision =
    waiting.career.sim.clubs[s.clubId].operations.bids[0].decision;
  assert(decision);
  const settled = load(waiting);
  assert(!E.decideTakeover(settled, true).ok);
  assert.equal(
    settled.career.sim.clubs[s.clubId].operations.bids[0].decision,
    decision,
  );
}
{
  const s = takeover();
  const callback = ballot(s);
  Object.assign(s, load(s));
  assert(!callback().ok);
  const current = ballot(s);
  const bid = s.career.sim.clubs[s.clubId].operations.bids[0];
  const before = s.cash;
  assert(current().ok);
  assert.equal(s.cash, before + bid.cash);
  assert(!current().ok);
}

// 跳槽复制生涯对象。旧对象中看似仍有效的表决和邀请也必须一起失效。
{
  const s = takeover();
  const callback = ballot(s);
  s.round = 12;
  s.table.player.pts = 120;
  E.runAudit(s);
  const offer = s.audit.eliteOffers[0];
  const occupied = load(s);
  posts(occupied)[offer.clubId].holder = "继任总监";
  assert(!E.acceptEliteOffer(occupied, offer.clubId).ok);
  const hired = E.acceptEliteOffer(s, offer.clubId);
  assert(hired.ok, hired.message);
  const next = load(hired.state);
  assert.equal(officeCount(next), 1);
  assert.equal(posts(next)[offer.clubId].holder, "player");
  assert.equal(posts(next)[s.clubId].previous.reason, "跳槽");
  const before = JSON.stringify(s);
  assert(!callback().ok);
  assert(!E.acceptEliteOffer(s, offer.clubId).ok);
  assert.equal(JSON.stringify(s), before);
}

console.log("总监岗位回放通过 · 真实交接、旧档招聘、转任与收购授权");
