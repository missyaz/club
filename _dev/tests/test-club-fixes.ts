// 使用同一份离线包验证跨队、终审及转会结算，避免测试桩绕过真实账户。
const assertClub = require("node:assert/strict");
const clubVm = require("node:vm");
const clubSandbox = clubVm.createContext({ console });
const clubHtml = require("node:fs").readFileSync("index.html", "utf8");
clubVm.runInContext(
  clubHtml.match(/<script>([\s\S]*?)<\/script>/)[1],
  clubSandbox,
);
const clubEngine = clubSandbox.FD_ENGINE;
clubEngine.setRng(() => 0.35);

function finishClubYear(state) {
  state.round = 12;
  state.trust = 90;
  state.table.player.pts = 120;
  clubEngine.runAudit(state);
}

// 夺冠奖金使余额由正转负，轻度违规罚款和下季净投入限制只执行一次。
{
  const state = clubEngine.newGame("eng_man_red");
  state.squad[0].terms = { title: true, available: 0 };
  state.ffpMargin = 2;
  finishClubYear(state);
  assertClub.equal(state.ffpMargin, -4);
  assertClub.equal(state.director.cap, "2-summer");
  assertClub.ok(state.audit.notes.some((note) => note.includes("€0.8M")));
  const cash = state.cash;
  clubEngine.runAudit(state);
  assertClub.equal(state.cash, cash);
}

// 外租、截止日出售都属于当季引援，成交后以实际转会净额计算收益。
{
  const state = clubEngine.newGame("eng_man_red");
  state.round = 3;
  const young = state.squad.find((p) => p.age <= 23);
  Object.assign(young, { origin: "transfer", signedSeason: 1, cost: 10 });
  assertClub.ok(clubEngine.loanOutPlayer(state, young.player_id).ok);
  state.round = 4;
  clubEngine.beginRound(state);
  const bid = state.deadlineBoard.lines.find((line) => line.id === "bid");
  const star = clubEngine.findPlayer(state, bid.playerId);
  Object.assign(star, { origin: "transfer", signedSeason: 1, cost: 20 });
  assertClub.ok(clubEngine.resolveDeadlineLine(state, "bid", true).ok);
  finishClubYear(state);
  const { reviews } = state.career.director.history.at(-1);
  assertClub.equal(reviews.filter((r) => r.id === young.player_id).length, 1);
  assertClub.equal(reviews.filter((r) => r.id === star.player_id).length, 1);
  assertClub.equal(
    reviews.find((r) => r.id === star.player_id).soldFor,
    bid.fee,
  );
}

// 成交前无分成应收，回购和第三方成交互斥，读档也不能重复领取。
{
  const state = clubEngine.newGame("eng_man_red");
  const youth = state.youthProspect;
  const event = clubEngine.EVENTS_DATA.find((e) => e.no === 12);
  event.options[1].resolve(state, event.build(state).args);
  assertClub.equal(state.receivables.length, 0);
  assertClub.equal(youth.resale.share, 0.5);
  state.season = 2;
  state.round = 10;
  clubEngine.beginRound(state);
  const fee = youth.resale.offer;
  assertClub.ok(fee > 0);
  const restored = JSON.parse(JSON.stringify(state));
  const before = restored.cash;
  assertClub.ok(clubEngine.settleFormer(restored, youth.player_id, false).ok);
  assertClub.equal(
    restored.cash,
    Math.round((before + Math.round(fee * 5) / 10) * 10) / 10,
  );
  assertClub.ok(!clubEngine.settleFormer(restored, youth.player_id, true).ok);
  state.cash = 500;
  state.wageCap = 10000;
  assertClub.ok(clubEngine.settleFormer(state, youth.player_id, true).ok);
  assertClub.ok(
    !state.world.former.some((p) => p.player_id === youth.player_id),
  );
  assertClub.ok(!clubEngine.settleFormer(state, youth.player_id, false).ok);
}

// 同季先换人再被挖角，原来已清空的岗位也必须有可聘继任者。
{
  const state = clubEngine.newGame("eng_man_red");
  const scout = state.staffMarket.find((p) => p.role === "chief_scout");
  scout.level = 3;
  assertClub.ok(clubEngine.hireStaffCandidate(state, scout.id).ok);
  state.director.poach = { name: scout.name, scout: true, fee: 6 };
  const cash = state.cash;
  assertClub.ok(clubEngine.handlePoach(state, false).ok);
  assertClub.equal(state.staff.chief_scout.level, 1);
  assertClub.equal(state.cash, Math.round((cash + 6) * 10) / 10);
  const successor = state.staffMarket.find((p) => p.role === "chief_scout");
  assertClub.notEqual(successor.id, scout.id);
  assertClub.ok(clubEngine.hireStaffCandidate(state, successor.id).ok);
}

// A→B→A。往季款项归原队对应赛季，回归季只入账本期，远期合同留存。
{
  const original = clubEngine.newGame("eng_man_red");
  const youth = original.youthProspect;
  const event = clubEngine.EVENTS_DATA.find((e) => e.no === 12);
  event.options[1].resolve(original, event.build(original).args);
  original.squad[0].contract_years = 5;
  original.squad[0].name = "留队队员";
  original.world.level = 4;
  original.payables = [2, 3, 4].map((dueSeason) => ({
    dueSeason,
    amount: 5,
    ffpAmount: 0,
    label: "旧分期" + dueSeason,
  }));
  original.receivables = [2, 3, 4].map((dueSeason) => ({
    dueSeason,
    amount: 7,
    ffpCounted: true,
    playerName: "旧应收" + dueSeason,
    buyer: "买家",
  }));
  original.ffpMargin = -12;
  finishClubYear(original);
  const other = clubEngine.acceptEliteOffer(original).state;
  assertClub.equal(other.payables.length, 0);
  assertClub.equal(other.receivables.length, 0);
  assertClub.equal(
    other.career.director.clubs[original.clubId].ban,
    "2-summer",
  );
  finishClubYear(other);
  other.audit.eliteOffers = [{ clubId: original.clubId }];
  const back = clubEngine.acceptEliteOffer(
    JSON.parse(JSON.stringify(other)),
  ).state;
  assertClub.equal(back.season, 3);
  assertClub.equal(back.squad[0].name, "留队队员");
  assertClub.equal(back.squad[0].contract_years, 3);
  assertClub.equal(back.world.level, 4);
  assertClub.ok(
    back.world.former.some((p) => p.player_id === youth.player_id && p.resale),
  );
  assertClub.equal(back.director.ban, undefined);
  assertClub.equal(back.payables.length, 1);
  assertClub.equal(back.payables[0].dueSeason, 4);
  assertClub.equal(back.receivables.length, 1);
  assertClub.equal(back.receivables[0].dueSeason, 4);
  const ledger = JSON.stringify(back.ledger);
  assertClub.match(ledger, /旧分期3/);
  assertClub.match(ledger, /旧应收3/);
  assertClub.doesNotMatch(ledger, /旧分期2|旧应收2/);
  const cash = back.cash;
  clubEngine.beginRound(back);
  assertClub.equal(back.cash, cash);
}
console.log("终审计提、引援归档、青训回购、职员继任与返聘账本通过");
