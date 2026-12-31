const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const context = vm.createContext({ console });
vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], context);
const E = context.FD_ENGINE;
const coventry = E.CLUBS_DB.clubs.find((c) => c.display_name === "考文垂");

// 相邻对手相差两分，玩家插入指定名次，保留审计扣分重新排名的路径。
function finish(s, rank: number, seed = 1) {
  // 完整世界和旧档的附加赛分别读取世界种子和赛季种子。
  s.career.sim.seed = seed;
  s.newgenSeed = seed;
  s.round = 12;
  s.trust = 100;
  const rivals = s.leagueTeams.filter((t) => !t.isPlayer);
  rivals.forEach((t, i) => {
    s.table[t.id].pts = 100 - 2 * i;
  });
  s.table.player.pts = 103 - 2 * rank;
  E.runAudit(s);
  return s.audit.promotion;
}

function checkLeague(s, league: string) {
  const count = league === "英超" ? 20 : 24;
  const divisions = s.career.director.england;
  assert.equal(s.league, league);
  assert.equal(divisions.英超.length, 20);
  assert.equal(divisions.英冠.length, 24);
  assert.equal(new Set([...divisions.英超, ...divisions.英冠]).size, 44);
  assert.equal(s.leagueTeams.length, count);
  assert.equal(new Set(s.leagueTeams.map((t) => t.name)).size, count);
  assert.equal(s.leagueTeams.filter((t) => t.clubId === s.clubId).length, 1);
  assert.ok(s.leagueTeams.every((t) => t.isPlayer || Number.isFinite(t.power)));
  assert.equal(s.schedule.length, (count - 1) * 2);
  for (const round of s.schedule) {
    assert.equal(new Set(round.flat()).size, count);
  }
}

// 终审前后读档结果一致，切换赛制后不得复用上季排名或静态对手。
const start = E.newGame(coventry.club_id);
const direct = finish(start, 2);
assert.equal(direct.nextLeague, "英超");
assert.equal(start.audit.leagueReward.bonus, 15);
assert.equal(start.league, "英冠");
const saved = E.ensureStateV11(JSON.parse(JSON.stringify(start)));
E.runAudit(saved);
assert.deepEqual(saved.audit.promotion, JSON.parse(JSON.stringify(direct)));
assert.ok(E.nextSeason(saved).ok);
checkLeague(saved, "英超");
assert.equal(saved.history.at(-1).league, "英冠");
assert.equal(saved.history.at(-1).nextLeague, "英超");
assert.equal(saved.board.target_max_rank, 17);
assert.equal(saved.table.player.pts, 0);

// 玩家跨多个赛季升降，验证英冠 46 轮、英超 38 轮及两组始终互斥。
for (const rank of [18, 1, 17, 20, 24, 2]) {
  const expected =
    saved.league === "英超"
      ? rank <= 17
        ? "英超"
        : "英冠"
      : rank <= 2
        ? "英超"
        : "英冠";
  const result = finish(saved, rank);
  const moved = saved.league !== expected;
  assert.equal(result.nextLeague, expected);
  assert.ok(E.nextSeason(saved).ok);
  checkLeague(saved, expected);
  if (moved)
    assert.equal(saved.board.target_max_rank, expected === "英超" ? 17 : 6);
}

// 四个名次各有一个附加赛席位，胜负由种子与战力决定，不能直接按第三名升级。
for (const rank of [3, 4, 5, 6, 7]) {
  const s = E.newGame(coventry.club_id);
  const outcome = finish(s, rank, 6);
  assert.equal(outcome.playoffs.length, 3);
  assert.equal(outcome.promoted.length, 3);
  assert.equal(outcome.relegated.length, 3);
  assert.equal(
    outcome.playoffs.some((m) => m.includes(s.clubName)),
    rank <= 6,
  );
  if (rank === 3) {
    assert.equal(outcome.nextLeague, "英超");
    assert.equal(s.audit.leagueReward.bonus, 15);
  }
}
const lost = E.newGame(coventry.club_id);
assert.equal(finish(lost, 3, 1).nextLeague, "英冠");
assert.equal(lost.audit.leagueReward.bonus, 0);
const penalized = E.newGame(coventry.club_id);
penalized.ffpMargin = -10;
const result = finish(penalized, 2);
assert.equal(penalized.audit.finalRank, 5);
assert.ok(result.playoffs.some((m) => m.includes(penalized.clubName)));

// 跳槽去刚降级的俱乐部，同一生涯的联赛归属不能回滚到初始数据库。
const destination = direct.relegated[0];
start.audit.eliteOffers = [{ clubId: destination }];
const hired = E.acceptEliteOffer(start, destination);
assert.ok(hired.ok);
checkLeague(hired.state, "英冠");
assert.equal(hired.state.board.target_max_rank, 6);
assert.equal(hired.state.history.at(-1).nextLeague, "英超");
assert.ok(hired.state.career.director.england.英超.includes(start.clubId));
assert.equal(E.newGame(destination).league, "英超");
assert.equal(finish(E.startScenario("miracle_survival"), 17), null);

// 旧席位的成绩属于赛程，修复身份不能按今天的球队 ID 重排比赛。
function competitionSnapshot(s) {
  return JSON.stringify({
    teams: s.leagueTeams.map((t) => [t.id, t.power]),
    powers: s.world.leaguePowers,
    table: s.table,
    ranks: E.standings(s).map((t) => [t.id, t.rank, t.pts, t.gd]),
    rank: s.rank,
    schedule: s.schedule,
    results: s.lastWindow,
    audit: s.audit,
    cash: s.cash,
  });
}

function checkEnglishSave(s) {
  const before = competitionSnapshot(s);
  const load = (raw) => E.ensureStateV11(JSON.parse(JSON.stringify(raw)));
  const current = load(s);
  const teams = current.leagueTeams;
  const count = current.league === "英超" ? 20 : 24;
  assert.equal(new Set(teams.map((t) => t.name)).size, count);
  const divisions = current.career.director.england;
  const all = [...divisions.英超, ...divisions.英冠, ...divisions.reserve];
  assert.equal(all.length, 50);
  assert.equal(new Set(all).size, 50);
  for (const t of teams) {
    if (!t.clubId) continue;
    assert.ok(divisions[s.league].includes(t.clubId));
    const club = E.CLUBS_DB.clubs.find((c) => c.club_id === t.clubId);
    assert.equal(t.name, club.display_name);
    assert.equal(t.short, club.style.short);
    assert.equal(t.sourceUid, club.source_uid);
  }
  assert.equal(competitionSnapshot(current), before);
  assert.equal(JSON.stringify(load(current)), JSON.stringify(current));
  return current;
}

// 曼联第四季还没有分区。谢菲联已升级，重复的谢菲联与伯恩利旧别名不能再占席。
const oldUnited = E.newGame("eng_man_red");
oldUnited.season = 4;
oldUnited.round = 7;
oldUnited.table.player.pts = 31;
const aliases = ["谢菲联刀锋", "谢菲联刀锋", "伯恩利紫红"];
oldUnited.world.leaguePromoted.英超 = {};
for (const [i, name] of aliases.entries()) {
  const t = oldUnited.leagueTeams[i + 1];
  const short = i === 2 ? "伯恩利" : "谢菲联";
  Object.assign(t, { clubId: null, sourceUid: null, name, short });
  oldUnited.world.leaguePromoted.英超[t.id] = { name, short };
  oldUnited.table[t.id].pts = 28 + i * 2;
  oldUnited.table[t.id].gf = 15 + i;
}
oldUnited.rank = E.standings(oldUnited).find((t) => t.isPlayer).rank;
oldUnited.lastWindow = { results: [{ opponent: "谢菲联刀锋", gf: 2, ga: 1 }] };
const united = checkEnglishSave(oldUnited);
assert.ok(united.career.director.england.英超.includes("club_708"));
assert.equal(united.leagueTeams.filter((t) => t.clubId === "club_622").length, 1);
finish(united, 1);
assert.ok(E.nextSeason(united).ok);
checkLeague(united, "英超");

// 考文垂在英冠完成终审。误写的当季对手从本季分区恢复，下季名单和奖项不可变。
const oldCoventry = E.newGame(coventry.club_id);
finish(oldCoventry, 7);
assert.ok(E.nextSeason(oldCoventry).ok);
oldCoventry.season = 4;
finish(oldCoventry, 2);
const validTeams = JSON.stringify(oldCoventry.leagueTeams);
const [one, two] = oldCoventry.leagueTeams.slice(1, 3);
Object.assign(two, {
  name: one.name,
  short: one.short,
  clubId: one.clubId,
  sourceUid: one.sourceUid,
});
oldCoventry.world.leaguePromoted.英冠[two.id] = { name: one.name, short: one.short };
const corrected = checkEnglishSave(oldCoventry);
assert.equal(JSON.stringify(corrected.leagueTeams), validTeams);
assert.equal(corrected.world.leaguePromoted.英冠[two.id].name, corrected.leagueTeams[2].name);
assert.ok(E.nextSeason(corrected).ok);
checkLeague(corrected, "英超");
const validPromotion = JSON.stringify(corrected.leagueTeams);
E.ensureStateV11(corrected);
assert.equal(JSON.stringify(corrected.leagueTeams), validPromotion);

// 没有分区的英冠旧档已有英甲升班马，修复后该身份要从候补池移出。
const oldGuest = E.newGame(coventry.club_id);
oldGuest.season = 4;
oldGuest.world.leaguePromoted.英冠 = {};
for (const t of oldGuest.leagueTeams.slice(1, 3)) {
  const guest = { name: "博尔顿流浪", short: "博尔顿" };
  Object.assign(t, guest, { clubId: null, sourceUid: null });
  oldGuest.world.leaguePromoted.英冠[t.id] = guest;
}
const updatedGuest = checkEnglishSave(oldGuest);
assert.ok(updatedGuest.career.director.england.英冠.includes("lower_0"));
assert.ok(!updatedGuest.career.director.england.reserve.includes("lower_0"));
finish(updatedGuest, 7);
assert.ok(E.nextSeason(updatedGuest).ok);
checkLeague(updatedGuest, "英冠");

// 谢菲尔德联和谢菲尔德周三采用同一简称，不能合并。
const sameShort = E.newGame(coventry.club_id);
const pair = sameShort.leagueTeams.filter((t) => t.short === "谢菲尔德");
assert.equal(pair.length, 2);
const intact = JSON.stringify(sameShort.leagueTeams);
E.ensureStateV11(sameShort);
assert.equal(JSON.stringify(sameShort.leagueTeams), intact);

// 老版英超仅两家真实俱乐部，其余为占位对手。不能改动本季排名或重复分配球队。
const legacy = E.newGame("eng_man_red");
let serial = 0;
for (const t of legacy.leagueTeams) {
  if (t.isPlayer || t.clubId === "eng_south_gulls") continue;
  const id = serial < 10 ? "r_" + serial : "r_x" + serial;
  serial++;
  legacy.table[id] = legacy.table[t.id];
  delete legacy.table[t.id];
  delete t.clubId;
  t.id = id;
}
finish(legacy, 1);
assert.equal(legacy.audit.finalRank, 1);
assert.ok(E.nextSeason(legacy).ok);
checkLeague(legacy, "英超");

// 旧版终审已经发出的邀约必须可以履行，包括按新赛果可能进入英甲的球队。
const previous = E.newGame("eng_man_red");
const oldResult = finish(previous, 1);
const oldJob = oldResult.next.reserve.find((id) => !id.startsWith("lower_"));
delete previous.audit.promotion;
// 旧版邀约没有配套的世界赛季快照。
delete previous.career.sim.domestic;
previous.audit.eliteOffers = [{ clubId: oldJob }];
const accepted = E.acceptEliteOffer(previous, oldJob);
assert.equal(accepted.state.clubId, oldJob);
assert.equal(accepted.state.league, "英冠");

// 让三支高声望球队降级，验证球探按新联赛查找，也不影响其他国家的联赛。
const scouts = E.newGame("eng_man_red");
scouts.round = 12;
scouts.table.player.pts = 90;
const down = ["曼彻斯特城", "阿森纳", "利物浦"];
for (const team of scouts.leagueTeams) {
  if (!team.isPlayer)
    scouts.table[team.id].pts = down.includes(team.name) ? 0 : 30;
}
E.runAudit(scouts);
assert.ok(E.nextSeason(scouts).ok);
scouts.director.fog = false;
for (const league of ["英超", "英冠", "西甲"]) {
  const s = E.ensureStateV11(JSON.parse(JSON.stringify(scouts)));
  assert.ok(E.seniorSearch(s, { league }).ok);
  s.round = 2;
  E.beginRound(s);
  const players = s.director.reports[0].ids.map((id) => E.getTargetDef(s, id));
  assert.ok(players.length);
  for (const player of players) {
    const club = E.CLUBS_DB.clubs.find((c) =>
      c.core_squad.some((p) => p.source_uid === player.source_uid),
    );
    if (league === "西甲") assert.equal(E.domesticLeague(s, club.club_id), league);
    else assert.ok(s.career.director.england[league].includes(club.club_id));
  }
  if (league === "英冠") {
    assert.ok(players.some((p) => down.includes(p.source_club_name)));
  }
}
// 每季固定降级名额且真实两级同步互换。席位随升降而变，保留队名、来源与战力检查。
for (const league of ["中超", "西甲", "德甲", "意甲", "法甲", "葡超", "荷甲"]) {
  const club = E.CLUBS_DB.clubs.find((c) => c.league === league);
  const s = E.newGame(club.club_id);
  const count = s.leagueTeams.length;
  const changes = count >= 20 ? 3 : 2;
  for (let year = 1; year <= 20; year++) {
    const prior = new Set(s.leagueTeams.map((t) => t.name));
    s.round = 12;
    s.trust = 100;
    s.table.player.pts = 110;
    const rivals = s.leagueTeams
      .filter((t) => !t.isPlayer)
      .sort((a, b) => Number(!!a.clubId) - Number(!!b.clubId));
    rivals.forEach((t, i) => {
      s.table[t.id].pts = 90 - 2 * i;
    });
    E.runAudit(s);
    assert.ok(E.nextSeason(s).ok);
    const teams = s.leagueTeams;
    assert.equal(new Set(teams.map((t) => t.id)).size, count);
    assert.equal(new Set(teams.map((t) => t.clubId)).size, count);
    assert.equal(new Set(teams.map((t) => t.name)).size, count);
    assert.equal(teams.filter((t) => !prior.has(t.name)).length, changes);
    for (const t of teams) {
      if (t.isPlayer) continue;
      assert.equal(t.power, s.world.leaguePowers[league][t.id]);
      if (t.clubId) {
        const real = E.CLUBS_DB.clubs.find((c) => c.club_id === t.clubId);
        assert.equal(t.name, real.display_name);
        assert.equal(t.sourceUid, real.source_uid);
      }
    }
    if (s.season === 5 && (league === "中超" || league === "西甲")) {
      checkOldLeague(s, league === "中超" ? "辽宁铁人" : "马拉加蓝白");
    }
  }
}

function checkOldLeague(s, name: string) {
  // 模拟旧版第五季的重名名单，读档不得重置已完成比赛，也不得二次换队。
  const old = JSON.parse(JSON.stringify(s));
  delete old.career.sim;
  old.round = 7;
  const rivals = old.leagueTeams.filter((t) => !t.isPlayer);
  const first = rivals.find((t) => t.name === name) ?? rivals[0];
  const other = rivals.find((t) => t !== first);
  const duplicate = { name, short: name === "辽宁铁人" ? "辽铁" : "马拉加" };
  for (const team of [first, other]) {
    Object.assign(team, duplicate, { clubId: null, sourceUid: null });
    old.world.leaguePromoted[s.league][team.id] = duplicate;
  }
  old.table[other.id].pts = 12;
  old.rank = E.standings(old).find((t) => t.isPlayer).rank;
  const saved = JSON.parse(JSON.stringify(old));
  const restored = E.ensureStateV11(old);
  const teams = restored.leagueTeams;
  assert.equal(new Set(teams.map((t) => t.name)).size, teams.length);
  assert.equal(teams.filter((t) => t.name === name).length, 1);
  assert.deepEqual(restored.table, saved.table);
  assert.deepEqual(restored.schedule, saved.schedule);
  assert.equal(restored.rank, saved.rank);
  const identity = (t) => [t.id, t.power];
  assert.deepEqual(teams.map(identity), saved.leagueTeams.map(identity));
  const repaired = JSON.stringify(teams);
  E.ensureStateV11(restored);
  assert.equal(JSON.stringify(teams), repaired);
}
// 旧版把真实俱乐部的别名混入候补，保留真实球队，只替换别名占据的席位。
for (const [name, alias] of [
  ["莱万特", "莱万特青蛙"],
  ["克雷莫纳", "克雷莫纳灰红"],
]) {
  const club = E.CLUBS_DB.clubs.find((c) => c.display_name === name);
  const s = E.newGame(club.club_id);
  const guest = s.leagueTeams.find((t) => !t.isPlayer);
  const duplicate = { name: alias, short: name };
  Object.assign(guest, duplicate, { clubId: null, sourceUid: null });
  s.world.leaguePromoted[s.league] = { [guest.id]: duplicate };
  const restored = E.ensureStateV11(JSON.parse(JSON.stringify(s)));
  const matching = restored.leagueTeams.filter((t) => t.short === name);
  assert.equal(matching.length, 1);
  assert.equal(matching[0].clubId, club.club_id);
  assert.equal(
    restored.leagueTeams.some((t) => t.name === alias),
    false,
  );
}
console.log("八国两级升降级、赛程、重名旧档、跳槽和球探检查通过");
