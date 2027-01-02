// 用与实际比赛相同的打包代码验证跨季账本、心理修正与市场反馈。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({ console });
vm.runInContext(script.replace("const Engine = {", `const Engine = {
  heritage, worldPersonKey, recordClubTransfer, recordLeagueChampion, recordDomesticFixture,
  finishHeritage, recordUclPlayers, matchSide, advanceLoad, leaguePressure, honorTargeted,
  incidentRates, recordMatchForm, shootoutChance, wageBreakdown, facilityWeight,
  sponsorDealTotal, SPONSOR_TIERS, generateIncomingOffers, effectiveClubRep,
`), context);
const E = context.FD_ENGINE;
E.setRng(E.NEWGEN.stream("honors"));
const template = E.newGame("eng_man_red");
const fresh = () => structuredClone(template);

// 免签门将四场零封与标王五球比拼。真实贡献略低时允许低价球员胜出。
{
  const s = fresh();
  const rival = "eng_south_gulls";
  const [keeper, scorer, unused] = E.matchSide(s, s.clubId, s.league, false).players;
  scorer.position = "前锋";
  E.recordClubTransfer(s, scorer, rival, s.clubId, 100);
  E.recordClubTransfer(s, keeper, "", s.clubId, 0);
  const players = [keeper, scorer];
  const lineup = players.map(E.worldPersonKey);
  for (let round = 1; round <= 10; round++) {
    const scorers = round <= 5 ? [{ goal: lineup[1] }] : [];
    E.recordDomesticFixture(s, s.league, round, s.clubId, rival, scorers.length, round <= 4 ? 0 : 1,
      { players, lineup, scorers }, { players: [], lineup: [], scorers: [] });
  }
  E.recordUclPlayers(s, { id: s.clubId, players: [keeper] }, new Map());
  E.recordLeagueChampion(s, s.league, s.clubId);
  E.recordLeagueChampion(s, "欧冠", s.clubId);
  E.finishHeritage(s);
  const h = E.heritage(s);
  const prize = h.awards[1].directorAwards.find(item => item.title.includes("最佳引援"));
  assert(prize.reason.includes(keeper.name));
  assert.match(prize.reason, /4零封.*性价比 \+50%.*综合 33 分/);
  assert.equal(E.playerHonorEffects(s, keeper).titles, 0, "本季奖项延迟兑现");
  s.career.sim.year++;
  E.heritage(s);
  assert.equal(E.playerHonorEffects(s, keeper).titles, 2);
  assert.equal(E.playerHonorEffects(s, unused).titles, 0);
  const medal = E.playerHonorEffects(s, scorer);
  assert.equal(medal.titles, 1);
  assert(medal.flags & 4, "金靴写入个人位掩码");
  assert.equal(E.playerHonorEffects(s, scorer).titles, 1, "重复查询不得多记冠军");
  // 模拟没有个人奖牌字段的旧存档，只补有出场证据的冠军。
  delete h.honorYear;
  delete h.honors;
  assert.equal(E.playerHonorEffects(s, keeper).titles, 1);
  assert.equal(E.playerHonorEffects(s, scorer).flags, medal.flags);
  assert.equal(E.playerHonorEffects(s, unused).titles, 0);
}

{
  const s = fresh();
  const side = E.matchSide(s, s.clubId, s.league, false);
  const xi = side.players;
  const book = E.heritage(s).honors;
  const update = () => {
    side.honors = E.teamHonorEffects(s, xi, s.squad, s.clubId, s.league, side.form);
    return side.honors;
  };
  const base = E.computeSidePower(side);
  for (let i = 0; i < 7; i++) {
    const p = xi[i];
    book[E.worldPersonKey(p)] = [2, 0];
    p.age = 31;
    p.wage_k = 1000 - i;
    p.sharpness = 50;
    const honors = update();
    assert.equal(honors.nChamp, i + 1);
    const expected = [0, 0, 0.04, 0.055, 0.07, 0.085, 0.1][i];
    assert(Math.abs(honors.buffer - expected) < Number.EPSILON);
  }
  assert.equal(side.honors.saturated, 5, "仅最高薪的五人会饱和");
  assert.equal(E.computeSidePower(side).power, base.power);
  const important = E.computeSidePower(side, { critical: true });
  assert.equal(important.buffer, 0.1);
  assert.equal(E.computeSidePower(side).buffer, 0);
  const composed = { ...side, resilience: side.resilience - important.buffer };
  assert(E.incidentRates(composed, 1).composure > E.incidentRates(side, 1).composure);
  assert(E.shootoutChance(0, important.buffer, 0) > 0.5);
  assert.equal(E.shootoutChance(0, important.buffer, important.buffer), 0.5);
  side.form.losses = 2;
  const untested = E.computeSidePower({ ...side, honors: undefined });
  assert(E.computeSidePower(side).momentum > untested.momentum);
  side.form.losses = 0;
  side.form.wins = 2;
  assert.equal(update().motivation, -0.03);
  assert.equal(E.computeSidePower(side).motivation, -0.03);
  xi[1].terms = { incentiveBonusM: 1 };
  assert.equal(update().saturated, 4);
  assert.equal(E.teamHonorEffects(s, xi.slice(5)).saturated, 0);
  E.advanceLoad(s, side, 1, false, new Map(), () => 0.99);
  assert.equal(xi[0].sharpness, 65.3);
  assert.equal(xi[1].sharpness, 68);
}

// 卫冕与豪门压力不叠加，明确区分联赛被针对和关键战抗压。
{
  const s = fresh();
  const h = E.heritage(s);
  const pressure = () => E.leaguePressure(s, s.league).get(s.clubId).targeted;
  assert.equal(pressure(), 0.006);
  s.career.sim.year++;
  h.champions[1] = { [s.league]: s.clubId };
  assert.equal(pressure(), 0.018);
  assert.equal(E.honorTargeted(true, true, true), 0.025);
  const side = E.matchSide(s, s.clubId, s.league, false);
  assert.equal(E.computeSidePower(side, { targeted: pressure() }).momentum, -0.018);
  const before = s.trust;
  E.recordMatchForm(s, side, -1, true, false, false);
  assert.equal(s.trust, before);
  E.recordMatchForm(s, side, -1, true, false, false);
  assert.equal(s.trust, before - 1);

  // 只允许上季仍在延续的连冠抬高被针对程度，且体检与比赛共用同一档。
  const trophyClub = (h.clubs[s.clubId] ??= { people: {}, seasons: {} });
  s.career.sim.year = 3;
  h.champions[2] = { [s.league]: s.clubId };
  trophyClub.streaks = [{ last: 2, count: 2 }];
  assert(Math.abs(pressure() - 0.028) < 1e-10);
  assert.equal(E.teamHonorEffects(s).targeted, pressure());
  assert.equal(E.honorTargeted(true, true, true, 6), 0.045);
  trophyClub.streaks[0].last = 1;
  assert.equal(pressure(), 0.018);
}

{
  const s = E.newGame("eng_south_gulls");
  const tier = E.SPONSOR_TIERS.find(item => item.id === "balanced");
  const price = E.sponsorDealTotal(s, tier);
  const weight = E.facilityWeight(s);
  const rep = E.effectiveClubRep(s);
  assert.equal(E.sponsorTargetRank(s), 4);
  E.heritage(s).champions[1] = { [s.league]: s.clubId };
  s.career.sim.year++;
  assert(E.effectiveClubRep(s) > rep);
  assert(E.facilityWeight(s) > weight);
  assert(E.sponsorDealTotal(s, tier) > price);
  assert(E.chooseSponsor(s, "balanced").ok);
  assert.equal(s.sponsor.targetRank, 3);
}

// 低于主动求购门槛的非挂牌球员，靠冠军身份进入买家的名单，非卖品仍受保护。
{
  const s = fresh();
  const p = E.matchSide(s, s.clubId, s.league, false).players[0];
  s.round = 3;
  p.ability = 77;
  p.age = 26;
  p.contract_years = 4;
  for (const x of s.squad) if (x !== p) s.saleBlocked[x.player_id] = true;
  assert.equal(E.generateIncomingOffers(structuredClone(s)).length, 0);
  E.heritage(s).honors[E.worldPersonKey(p)] = [2, 0];
  const renewal = E.wageBreakdown(s, { mode: "renew", playerId: p.player_id, years: 3 });
  assert(renewal.honor > 0 && renewal.final <= renewal.base * 1.1);
  const offer = E.generateIncomingOffers(structuredClone(s))[0];
  assert.equal(offer.playerId, p.player_id);
  assert.match(offer.tag, /荣誉/);
  s.saleBlocked[p.player_id] = true;
  assert.equal(E.generateIncomingOffers(s).length, 0);
}
console.log("最佳引援、历史奖牌、冠军抗压、饱和轮换、卫冕压力、赞助和求购通过");
