// 对照交付的离线页面验证按钮与引擎，不注入真实密探资料或额外 AP。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const env = vm.createContext({ console });
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  source.replace(
    "const Engine = {",
    "const Engine = {coachContactCard,youthExploreCard,scoutTripQuote,resolveScoutTrips,availableScoutProspects,snapshot,decodeBundle,resolveDirectorFlag,tacticFit,",
  ),
  env,
);
const E = env.FD_ENGINE;
const reload = (s) => E.decodeBundle(E.snapshot(s));
function fresh() {
  E.setRng(() => 0.33);
  return E.newGame("eng_man_red");
}
{
  const s = fresh();
  s.ap = 1;
  s.cash = 1;
  s.scoutSeq = 1;
  const area = E.SCOUT_REGIONS[0];
  const markup = E.youthExploreCard(s);
  assert.equal((markup.match(/data-act="ap-scout"/g) ?? []).length, 4);
  assert.equal((markup.match(/预算不足/g) ?? []).length, 4);
  assert(!E.apScoutRegion(s, area.id).ok);
  assert.equal(s.cash, 1);
  assert.equal(s.ap, 1);
  s.world.contracts.partner = true;
  s.usedSourceUids = E.availableScoutProspects(s, area.id).map((p) =>
    String(p.source_uid),
  );
  assert.equal(E.scoutTripQuote(s, area).remaining, 0);
  assert.match(E.youthExploreCard(s), /<s>€2M<\/s> €1M/);
  assert(E.apScoutRegion(s, area.id).ok);
  assert.equal(s.ap, 0);
  assert.equal(s.cash, 0);
  assert.match(E.youthExploreCard(s), /本回合已派遣/);
  assert.match(E.youthExploreCard(s), /AP 不足/);
  assert(!E.apScoutRegion(s, area.id).ok);
  const after = reload(s);
  const n = after.dynamicTargets.length;
  after.round = after.career.sim.turn = 2;
  E.resolveScoutTrips(after);
  E.resolveScoutTrips(after);
  assert.equal(after.dynamicTargets.length, n + 1);
  const player = after.dynamicTargets[0];
  assert(player.is_newgen && player.age >= 18 && player.age <= 23);
}
{
  const s = fresh();
  const coach = s.coach.coach_id;
  const candidate = E.coachMarket(s)[0];
  const id = candidate.coach_id;
  s.ap = 0;
  assert(!E.contactBackup(s, id).ok);
  assert.equal((E.coachContactCard(s).match(/disabled/g) ?? []).length, 3);
  s.cash = 200;
  s.ap = 1;
  s.espionage.moleRole = null;
  const infiltrated = reload(s);
  infiltrated.espionage.moleRole = "pr";
  const plain = E.coachContactCard(s);
  assert.equal(plain, E.coachContactCard(infiltrated));
  assert(plain.includes(candidate.name));
  assert(plain.includes(candidate.tactic));
  assert(plain.includes("年薪 €" + candidate.asking_wage_m_year + "M"));
  // 选帅卡只展示首选阵型的等级、十个百分点区间与缺口。
  const preview = E.coachLineupPreview(s, candidate);
  const low = Math.min(90, Math.floor(preview.fitPct / 10) * 10);
  assert(plain.includes(`班底契合：${preview.rating}（约 ${low}%–${low + 10}%）`));
  assert(plain.includes(preview.gaps.join("/")));
  assert(plain.includes(preview.code));
  assert(plain.includes("若有尚未查出的内鬼，密谈有 85% 概率在两回合后泄密"));
  const standard = reload(s);
  for (const state of [s, infiltrated]) {
    assert(E.contactBackup(state, id).ok);
    assert.equal(state.ap, 0);
    assert(!E.contactBackup(state, id).ok);
    assert.equal(state.coach.coach_id, coach);
    assert.equal(state.director.backup, id);
  }
  assert.equal(E.coachContactCard(s), E.coachContactCard(infiltrated));
  const signed = reload(infiltrated);
  const locked = E.coachContactCard(signed);
  assert.match(locked, /已锁定意向主帅/);
  assert.doesNotMatch(locked, /data-act="backup"/);
  assert(locked.includes(candidate.name));
  const leak = signed.delayedFlags.find(
    (f) => f.flagId === "backup_coach_leak",
  );
  assert.equal(leak.triggerAfterTurn, 3);
  assert.equal(leak.probability, 0.85);
  assert(!s.delayedFlags.some((f) => f.flagId === "backup_coach_leak"));
  for (const state of [signed, standard]) {
    assert(E.fireCoach(state).ok);
    assert(E.hireCoach(state, id).ok);
    assert.equal(state.coach.relation, state === signed ? 77 : 62);
  }
  const trust = signed.trust;
  E.resolveDirectorFlag(signed, leak);
  assert.equal(signed.coach.relation, 77);
  assert.equal(signed.trust, trust);
  const caught = fresh();
  caught.espionage.moleRole = caught.espionage.caughtRole = "pr";
  assert(E.contactBackup(caught, E.coachMarket(caught)[0].coach_id).ok);
  assert(!caught.delayedFlags.some((f) => f.flagId === "backup_coach_leak"));
}
console.log("青少年合作费用、真实池用尽、密谈保密、意向读档与正式聘用通过");
