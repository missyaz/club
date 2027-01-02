// 用实际打包脚本回放旧档、跨回合委托和交易。
const directorFs = require("node:fs");
const directorVm = require("node:vm");
const verifyDirector = require("node:assert/strict");
const directorContext = directorVm.createContext({ console });
directorVm.runInContext(
  directorFs
    .readFileSync("index.html", "utf8")
    .match(/<script>([\s\S]*?)<\/script>/)[1],
  directorContext,
);
const gameEngine = directorContext.FD_ENGINE;
const readDirectorSave = () =>
  JSON.parse(
    directorFs.readFileSync("_dev/tests/director-legacy.json", "utf8"),
  );
const oldDirector = readDirectorSave();
const migratedDirector = readDirectorSave();
gameEngine.ensureStateV11(migratedDirector);
for (const field of [
  "cash",
  "ffpMargin",
  "payables",
  "delayedFlags",
  "eventCooldowns",
  "squad",
  "career.clubs",
]) {
  const read = (s) => field.split(".").reduce((obj, k) => obj[k], s);
  if (field === "squad") {
    // 旧档迁移会将实名球员的英文名按 source_uid 刷新为中文，其余合同与能力字段逐项不变。
    const expected = read(oldDirector).map((p) => ({
      ...p,
      name: gameEngine.zhNameForUid(p.source_uid) || p.name,
    }));
    verifyDirector.deepEqual(read(migratedDirector), expected);
  } else {
    verifyDirector.deepEqual(read(migratedDirector), read(oldDirector));
  }
}
function replaySearch(query) {
  const s = gameEngine.newGame("eng_man_red");
  s.round = 7;
  verifyDirector.ok(gameEngine.seniorSearch(s, query).ok);
  verifyDirector.equal(s.ap, 1);
  s.round = 8;
  gameEngine.beginRound(s);
  const restored = JSON.parse(JSON.stringify(s));
  gameEngine.beginRound(restored);
  verifyDirector.equal(restored.director.reports.length, 1);
  verifyDirector.equal(restored.director.trips.length, 0);
  return restored;
}
const seniors = replaySearch({ position: "门将", minAge: 32 });
const reports = seniors.director.reports[0].ids;
verifyDirector.ok(reports.length > 0 && reports.length <= 6);
const candidates = reports.map((id) => gameEngine.getTargetDef(seniors, id));
verifyDirector.equal(
  new Set(candidates.map((t) => t.source_uid)).size,
  reports.length,
);
for (const t of candidates) {
  verifyDirector.ok(t.age >= 32 && t.position === "门将");
  verifyDirector.ok(!gameEngine.scoutView(seniors, t).known);
}
const veteran = candidates[0];
verifyDirector.ok(gameEngine.inspectTarget(seniors, reports[0]).ok);
verifyDirector.ok(gameEngine.scoutView(seniors, veteran).known);
verifyDirector.ok(gameEngine.startNegotiation(seniors, reports[0]).ok);
// 英超买方基础索薪增加 5%，按 0.1K 取整。报价和球探筛选使用同一上限。
const expectedWage = Math.round(veteran.desired_wage_k * 1.05 * 10) / 10;
verifyDirector.equal(seniors.negotiation.wage, expectedWage);
seniors.ap = 0;
verifyDirector.ok(!gameEngine.seniorSearch(seniors, {}).ok);
verifyDirector.equal(
  replaySearch({ fee: 0 }).director.reports[0].ids.length,
  0,
);
const exactQuery = {
  position: "门将",
  minAge: veteran.age,
  maxAge: veteran.age,
  fee: veteran.asking_fee_m,
  wage: expectedWage,
};
const exactSearch = replaySearch(exactQuery);
verifyDirector.ok(
  exactSearch.director.reports[0].ids.includes(veteran.player_id),
);
const belowLimit = replaySearch({ ...exactQuery, wage: expectedWage - 0.1 });
verifyDirector.ok(!belowLimit.director.reports[0].ids.includes(veteran.player_id));
console.log("旧档迁移和一线队搜寻回放通过");
const touring = gameEngine.newGame("eng_man_red");
touring.round = 2;
Object.assign(touring.squad[0], { nation: 61, renown: 8000, ability: 85 });
const tourCash = touring.cash;
verifyDirector.ok(gameEngine.selectTour(touring, 3).ok);
verifyDirector.equal(touring.cash, Math.round((tourCash + 28) * 10) / 10);
verifyDirector.equal(touring.director.tour.fitness, 75);
verifyDirector.ok(!gameEngine.selectTour(touring, 0).ok);
touring.director.tour.story = 0;
verifyDirector.ok(gameEngine.settleTour(touring, true).ok);
verifyDirector.ok(
  touring.delayedFlags.some((f) => f.flagId === "tour_burnout"),
);
verifyDirector.ok(!gameEngine.settleTour(touring, true).ok);
touring.round = 5;
gameEngine.beginRound(touring);
for (const result of touring.roundResults) {
  verifyDirector.equal(new Set(result.lineup).size, 11);
  verifyDirector.equal(result.scorers.length, result.gf);
}
console.log("巡回、收入上限与逐场统计通过");
for (const games of [14, 15]) {
  const s = gameEngine.newGame("eng_man_red");
  s.round = 3;
  s.cash = 500;
  s.wageCap = 10000;
  const wm = gameEngine.refreshWindowMarket(s);
  const loanId = wm.loanIds.find((id) =>
    gameEngine.transferWillingness(s, gameEngine.getTargetDef(s, id)).allowed,
  );
  verifyDirector.ok(loanId);
  verifyDirector.ok(gameEngine.startNegotiation(s, loanId).ok);
  const terms = gameEngine.loanTerms(s);
  verifyDirector.ok(gameEngine.signIncoming(s, "games").ok);
  const p = s.squad.find((p) => p.incoming);
  verifyDirector.ok(!gameEngine.startListing(s, p.player_id).ok);
  p.stats = { season: 1, games };
  s.round = 12;
  s.table.player.pts = 200;
  gameEngine.runAudit(s);
  gameEngine.runAudit(s);
  verifyDirector.equal(s.squad.includes(p), games === 15);
  verifyDirector.deepEqual(
    Array.from(s.payables, (due: any) => due.ffpAmount),
    games === 15 ? [terms.price] : [],
  );
}
console.log("14/15 场租入与跨季买断通过");
const playerTerms = gameEngine.newGame("eng_man_red");
const starter = gameEngine.selectBestXI(playerTerms).xi[0];
starter.terms = { games: true, extend: true, available: 0 };
starter.stats = { season: 1, games: 23, goals: 0, assists: 0 };
const yearsBefore = starter.contract_years;
const beforeBonus = playerTerms.cash;
for (const count of [24, 25, 26]) {
  gameEngine.recordFixture(playerTerms, count, 0);
  verifyDirector.equal(
    starter.contract_years,
    yearsBefore + Number(count >= 25),
  );
  verifyDirector.equal(
    playerTerms.cash,
    count >= 25 ? beforeBonus - 4 : beforeBonus,
  );
}
for (const choice of ["fire", "sideline", "double_agent"]) {
  const s = gameEngine.newGame("eng_man_red");
  Object.assign(s.espionage, {
    caughtRole: "pr",
    moleRole: "pr",
    reserveMole: "cfo",
  });
  verifyDirector.ok(gameEngine.resolveCaughtMole(s, choice).ok);
  verifyDirector.equal(s.espionage.moleRole, "cfo");
}
const surprise = gameEngine.newGame("eng_man_red");
surprise.round = 2;
gameEngine.selectTour(surprise, 0);
surprise.director.tour.story = 3;
gameEngine.settleTour(surprise, true);
surprise.round = 3;
verifyDirector.ok(
  gameEngine.startNegotiation(surprise, surprise.dynamicTargets[0].player_id)
    .ok,
);
console.log("出场条款、双内鬼与巡回球探回放通过");
const veteranDefenders = replaySearch({
  position: "中卫",
  minAge: 26,
  maxAge: 31,
});
for (const id of veteranDefenders.director.reports[0].ids) {
  const defender = gameEngine.getTargetDef(veteranDefenders, id);
  verifyDirector.ok(defender.age >= 26 && defender.age <= 31);
}
const challenge = gameEngine.newGame("eng_man_red");
challenge.squad[0].contract_years = 3;
gameEngine.appointCaptain(challenge, challenge.squad[0].player_id);
for (const [risk, ability, route] of [
  [0.2, 84, "越级索权"],
  [0, 84, "媒体施压"],
  [0, 72, "更衣室逼宫"],
]) {
  const s = JSON.parse(JSON.stringify(challenge));
  Object.assign(s.coach, { power: 70, kickback_risk: risk, ability });
  verifyDirector.equal(gameEngine.challengeRoute(s), route);
  verifyDirector.ok(gameEngine.counterRoute(s).ok);
  verifyDirector.ok(!gameEngine.counterRoute(s).ok);
}
console.log("三线反制与同轮限制通过");
const winter = gameEngine.newGame("eng_man_red");
winter.round = 8;
winter.cash = 500;
gameEngine.beginRound(winter);
winter.deadlineBoard.paused = true;
gameEngine.elapsedDeadline(winter, 60000);
verifyDirector.equal(winter.deadlineBoard.hoursLeft, 6);
winter.deadlineBoard.paused = false;
gameEngine.elapsedDeadline(winter, 30000);
verifyDirector.equal(winter.deadlineBoard.hoursLeft, 5.5);
verifyDirector.ok(gameEngine.deadlineAction(winter, "blindbox", "check").ok);
verifyDirector.equal(winter.deadlineBoard.hoursLeft, 4.5);
const playerBid = winter.bosmanTargets[0];
const oldCash = winter.cash;
gameEngine.signBosmanTarget(winter, playerBid.id, {
  bonus: 0,
  wage: 1,
  role: "轮换奇兵",
});
verifyDirector.ok(playerBid.lost);
verifyDirector.equal(winter.cash, oldCash);
gameEngine.elapsedDeadline(winter, 300000);
verifyDirector.ok(!gameEngine.resolveDeadlineLine(winter, "hijack", true).ok);
winter.round = 9;
gameEngine.beginRound(winter);
const poolBefore = gameEngine.academyList(winter).length;
verifyDirector.equal(winter.director.intake.length, 3);
const kidId = winter.director.intake[0].player_id;
verifyDirector.ok(gameEngine.youthChoice(winter, kidId, "sell").ok);
verifyDirector.equal(gameEngine.academyList(winter).length, poolBefore);
verifyDirector.ok(!gameEngine.youthChoice(winter, kidId, "sell").ok);
console.log("截止日、免签竞争与年度青训通过");
for (const debt of [5, 10, 30]) {
  const s = gameEngine.newGame("eng_man_red");
  s.round = 12;
  s.ffpMargin = -debt;
  s.table.player.pts = 100;
  gameEngine.runAudit(s);
  verifyDirector.equal(s.pointsDeducted, debt === 5 ? 0 : debt === 10 ? 6 : 10);
  verifyDirector.equal(
    debt === 5 ? s.director.cap : s.director.ban,
    "2-summer",
  );
}
console.log("FFP 分级、禁令与扣分上限通过");
for (const reason of ["salary", "city", "pressure"]) {
  const s = gameEngine.newGame("eng_man_red");
  s.round = 3;
  const id = s.squad.at(-1).player_id;
  verifyDirector.ok(gameEngine.startListing(s, id).ok);
  s.listing.refusal = { offer: "cash", reason };
  verifyDirector.ok(gameEngine.negotiateExit(s, reason).ok);
  verifyDirector.ok(!s.squad.some((p) => p.player_id === id));
}
console.log("离队动机三类处置通过");
const defuse = gameEngine.startScenario("defuse");
verifyDirector.equal(defuse.coach.power, 80);
verifyDirector.notEqual(
  defuse.espionage.moleRole,
  defuse.espionage.reserveMole,
);
defuse.round = 12;
defuse.table.player.pts = 120;
gameEngine.runAudit(defuse);
verifyDirector.equal(gameEngine.directorBadges(defuse).length, 20);
verifyDirector.ok(gameEngine.chooseSpecialty(defuse, "trade").ok);
verifyDirector.ok(!gameEngine.chooseSpecialty(defuse, "press").ok);
verifyDirector.equal(defuse.career.director.history.length, 1);
console.log("拆弹、徽章和专精通过");
// MOD 校验必须原子化，第二条出错时第一条不能先写回。
const applyMod = require("../tools/roster-mod.ts");
const db = require("../../clubs_database.json");
const club = db.clubs[0],
  first = club.core_squad[0];
const change = {
  club_id: club.club_id,
  source_uid: first.source_uid,
  wage_k: 123,
};
const original = first.wage_k;
verifyDirector.throws(
  () => applyMod(db, { players: [change, change] }),
  /重复来源/,
);
verifyDirector.throws(
  () =>
    applyMod(db, {
      players: [change, { ...change, source_uid: 0, club_id: "missing" }],
    }),
  /不存在俱乐部/,
);
verifyDirector.equal(first.wage_k, original);
applyMod(db, { players: [change] });
verifyDirector.equal(first.wage_k, 123);
gameEngine.setRng(() => 0.01);
const networkState = gameEngine.newGame("eng_man_red");
networkState.round = 3;
const target = gameEngine
  .availableTargets(networkState)
  .find((p) => p.source_club_name && p.asking_fee_m > 5);
const relation = networkState.director.relations;
relation[target.source_club_name] = -20;
verifyDirector.equal(
  gameEngine.effectiveAskingFee(networkState, target),
  Math.round(target.asking_fee_m * 13) / 10,
);
relation[target.source_club_name] = -40;
verifyDirector.ok(
  !gameEngine.startNegotiation(networkState, target.player_id).ok,
);
networkState.staff.chief_scout.level = 3;
networkState.director.poach = {
  scout: true,
  name: networkState.staff.chief_scout.name,
  fee: 6,
};
verifyDirector.ok(gameEngine.handlePoach(networkState, false).ok);
verifyDirector.equal(networkState.staff.chief_scout.level, 1);
verifyDirector.ok(!gameEngine.handlePoach(networkState, false).ok);
const needPlayer = networkState.squad.at(-1);
networkState.director.domino = {
  round: 3,
  position: needPlayer.position,
  buyer: "测试买家",
  fund: 999,
};
verifyDirector.ok(
  gameEngine.startListing(networkState, needPlayer.player_id).ok,
);
verifyDirector.ok(gameEngine.acceptListing(networkState, "domino").ok);
verifyDirector.equal(networkState.director.domino, null);
const former = networkState.world.former.at(-1);
former.resale = { price: 5, offer: 30, share: 0.3 };
const cashBefore = networkState.cash;
verifyDirector.ok(
  gameEngine.settleFormer(networkState, former.player_id, false).ok,
);
verifyDirector.equal(networkState.cash, Math.round((cashBefore + 9) * 10) / 10);
verifyDirector.ok(
  !gameEngine.settleFormer(networkState, former.player_id, true).ok,
);
console.log("MOD、世仇、挖角、补位和二转通过");
const cupTeam = gameEngine.newGame("eng_man_red");
cupTeam.season = 2;
cupTeam.squad[0].renown = 0;
const values = new Map(
  cupTeam.squad.map((p) => [p.player_id, p.market_value_m]),
);
gameEngine.beginRound(cupTeam);
const selected = cupTeam.director.internationals;
verifyDirector.ok(selected.length > 0);
verifyDirector.ok(!selected.some((x) => x.id === cupTeam.squad[0].player_id));
gameEngine.beginRound(cupTeam);
for (const item of selected) {
  const p = gameEngine.findPlayer(cupTeam, item.id);
  verifyDirector.ok(!item.boost || (item.boost >= 30 && item.boost <= 45));
  verifyDirector.equal(
    p.market_value_m,
    Math.round(Number(values.get(item.id)) * (1 + item.boost / 100) * 10) / 10,
  );
  if (item.injured) verifyDirector.ok(p.injuredRounds > 0);
}
const fax = gameEngine.newGame("eng_man_red");
fax.round = 8;
fax.cash = 500;
fax.wageCap = 20000;
gameEngine.beginRound(fax);
fax.deadlineBoard.hoursLeft = 0.75;
fax.deadlineBoard.lines.find((l) => l.id === "blindbox").priority = true;
verifyDirector.ok(gameEngine.resolveDeadlineLine(fax, "blindbox", true).ok);
verifyDirector.equal(fax.career.director.deadline, 1);
verifyDirector.equal(fax.deadlineBoard.hoursLeft, 0);
console.log("国脚名单、一次性涨幅和最后一小时传真通过");
// 截止日不仅约束三条情报，也约束普通转会、免签和经纪人。
const closing = gameEngine.newGame("eng_man_red");
closing.round = 8;
closing.cash = 500;
gameEngine.beginRound(closing);
const listingPlayer = gameEngine
  .getSellablePlayers(closing, false)
  .find((p) => !closing.inboxEvents.some((e) => e.args.pid === p.player_id));
verifyDirector.ok(gameEngine.startListing(closing, listingPlayer.player_id).ok);
closing.deadlineBoard.paused = true;
verifyDirector.ok(!gameEngine.acceptListing(closing, "cash").ok);
verifyDirector.ok(!gameEngine.raiseListing(closing).ok);
closing.deadlineBoard.paused = false;
gameEngine.elapsedDeadline(closing, 360000);
verifyDirector.equal(closing.listing, null);
verifyDirector.ok(
  !gameEngine.startListing(closing, listingPlayer.player_id).ok,
);
verifyDirector.ok(
  !gameEngine.signBosmanTarget(closing, closing.bosmanTargets[0].id).ok,
);
verifyDirector.ok(!gameEngine.callAgent(closing, 0).ok);
const capped = gameEngine.newGame("eng_man_red");
capped.round = 12;
capped.ffpMargin = 0;
capped.wageCap = gameEngine.totalWage(capped) / 1.1;
gameEngine.runAudit(capped);
verifyDirector.equal(capped.director.ban, "2-summer");
verifyDirector.ok(capped.pointsDeducted >= 6 && capped.pointsDeducted <= 10);
const blocked = gameEngine.newGame("eng_man_red");
blocked.director.ban = "1-summer";
blocked.coach.power = 60;
blocked.round = 3;
verifyDirector.ok(!gameEngine.doCounter(blocked, "bet").ok);
delete blocked.director.ban;
blocked.mediaBuffs.buyDiscount = 0.1;
verifyDirector.ok(gameEngine.startNegotiation(blocked, "mkt_01").ok);
verifyDirector.equal(
  gameEngine.loanTerms(blocked).price,
  blocked.negotiation.lockedAskFee,
);
console.log("暂停、关窗、超帽处罚、禁注册与租购锁价通过");

// 按真实履历在跳槽前后核对年度快照和专精归属。
for (const choice of ["trade", "finance", "press"]) {
  const state = gameEngine.newGame("eng_man_red");
  state.round = 12;
  state.table.player.pts = 150;
  state.trust = 100;
  state.fanFeed = [];
  if (choice === "trade") {
    Object.assign(state.squad[0], {
      name: "极长姓名".repeat(25),
      signedSeason: 1,
      origin: "transfer",
      cost: 1,
    });
  }
  gameEngine.runAudit(state);
  gameEngine.runAudit(state);
  verifyDirector.equal(state.career.director.points, 1);
  const archive = state.career.director.history[0];
  verifyDirector.ok(
    archive.poster.subline.includes(
      choice === "trade" ? "极长姓名" : "稳守原班",
    ),
  );
  verifyDirector.ok(!archive.poster.fanText.includes("undefined"));
  const report = JSON.stringify(archive);
  state.squad[0].market_value_m = 0;
  verifyDirector.ok(gameEngine.chooseSpecialty(state, choice).ok);
  verifyDirector.equal(
    new Set(state.audit.eliteOffers.map((o) => o.clubId)).size,
    3,
  );
  const other = gameEngine.acceptEliteOffer(state).state;
  verifyDirector.equal(other.career.director.skills[choice], 1);
  verifyDirector.equal(
    JSON.stringify(other.career.director.history[0]),
    report,
  );
  verifyDirector.ok(gameEngine.nextSeason(state).ok);
  verifyDirector.equal(state.career.director.skills[choice], 1);
  verifyDirector.equal(state.career.director.points, 0);
}
console.log("三路线跨季跨队继承与年度头版冻结通过");
