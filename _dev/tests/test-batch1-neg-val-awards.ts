// 用实际构建产物验证双端共用的状态机，测试入口仅在 VM 内暴露。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const bundle = fs.readFileSync("index.html", "utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
const ctx: any = { console };
vm.runInNewContext(bundle.replace("const Engine = {", `const Engine = {
  realisticDbMarketValue, wageBreakdown, renewalEstimate, renderNegotiationModal,
  renderPlayerBoard, renderDirectorDesk, app: () => App, playerArchive, playerBoard,
  recordDomesticFixture, recordLeagueChampion, recordClubTransfer, recordCupHistory,
  beginHeritage, finishHeritage, heritage, worldPersonKey, historyDesk, applyPlayerHonor,
  contractDecision, contractBase, worldClub, effectiveAskingFee,
`), ctx);
const E = ctx.FD_ENGINE;
E.setRng(E.NEWGEN.stream("batch1"));
const template = E.newGame("eng_man_red");
const fresh = () => structuredClone(template);

function renewal() {
  const s = fresh();
  s.wageCap = 50000;
  s.cash = 1000;
  s.lockerRoom = 60;
  const p = s.squad[0];
  p.role_promise = "轮换奇兵";
  p.wage_k = 100;
  p.releaseClause = false;
  p.profile.bond = 0;
  assert(E.startRenewal(s, p.player_id).ok);
  return { s, p, n: s.negotiation };
}

function offer(s, ratio: number) {
  const n = s.negotiation;
  const need = E.demandedWage(s, n);
  n.wage = ratio * need;
  return need;
}

// 承诺、佣金、解约金和情怀各自独立触发，最低线本身也包含在成交区间。
for (const option of ["full", "role", "commission", "clause", "loyal"]) {
  const { s, n, p } = renewal();
  if (option === "role") n.role = "常规主力";
  if (option === "commission") n.commission = 1.5;
  if (option === "clause") n.releaseClause = true;
  if (option === "loyal") p.academyClub = s.clubId;
  offer(s, option === "full" ? 1 : 0.95);
  assert.equal(E.negotiationMood(s).cls, option === "full" ? "emerald" : "teal");
  assert(E.submitContractOffer(s).ok, option);
  assert.equal(n.agentPatience, 3);
  assert.equal(p.market_value_m, E.calcMarketValue(p));
}
// 续约改变剩余年限，切换档位时不得残留旧买断金额或欧冠限制。
for (const [tier, mult, floor] of [
  ["stepping_stone", 1.2, 10], ["standard", 1.25, 10], ["ucl", 1.35, 12], ["high", 1.65, 14],
] as const) {
  const { s, n, p } = renewal();
  Object.assign(p, { releasePrice: 777, releaseClauseUclOnly: true });
  Object.assign(n, { years: 2, releaseClause: true, releaseClauseTier: tier });
  const value = E.calcMarketValue({ ...p, contract_years: 2 });
  const expected = Math.round(Math.max(value * mult, floor) * 10) / 10;
  offer(s, 1);
  assert(E.renderNegotiationModal(s).includes(`解约金 €${expected}M`));
  assert(E.submitContractOffer(s).ok);
  assert.equal(p.releasePrice, expected);
  assert.equal(!!p.releaseClauseUclOnly, tier === "ucl");
}
{
  const { s, n, p } = renewal();
  p.role_promise = "绝对核心";
  n.role = "常规主力";
  n.commission = 1.49;
  offer(s, 0.999);
  assert.equal(E.negotiationMood(s).cls, "teal");
  const first = E.submitContractOffer(s);
  assert(!first.ok && n.softGraceUsed);
  assert.match(first.message, /还差 €.*K\/周.*解约金/);
  assert.equal(n.agentPatience, 3);
  assert(!E.submitContractOffer(s).ok);
  assert.equal(n.agentPatience, 2);
  assert(E.acceptCounterOffer(s).ok);
}
for (const ratio of [0.9499, 0.88, 0.879, 0.1]) {
  const { s, n, p } = renewal();
  n.payStructure = "incentive";
  p.age = 34;
  const need = offer(s, ratio);
  assert.equal(E.negotiationMood(s).cls, ratio >= 0.88 ? "amber" : "rose");
  assert(!E.submitContractOffer(s).ok);
  assert.equal(n.agentPatience, 2);
  assert(n.contractCounter.wage >= need && n.contractCounter.wage <= need * 1.02);
  assert.equal(n.contractCounter.commission, 0);
  assert(!E.submitContractOffer(s).ok);
  assert.equal(n.agentPatience, 1);
  assert(!E.submitContractOffer(s).ok);
  assert.equal(n.field, "contract_failed");
}
{
  const { s, p, n } = renewal();
  p.honorPct = 15;
  const capped = E.wageBreakdown(s, n);
  assert(capped.final <= capped.base * 1.1 && capped.final >= capped.base * 1.099);
  p.academyClub = s.clubId;
  const parts = E.wageBreakdown(s, n);
  assert.equal(parts.honor, Math.round(parts.base * 1.5) / 10);
  assert.equal(parts.loyalty, Math.round((parts.base + parts.honor) * 0.6) / 10);
  assert(parts.final > parts.base && parts.final <= 1.1 * parts.base);
  assert.equal(E.renewalEstimate(s, p), parts.text);
  assert(E.renderNegotiationModal(s).includes(parts.text));
  assert.match(parts.text, /基础周薪.*荣誉溢价.*情怀折让.*最终期望/);
}
{
  const s = fresh();
  const t = E.getTargetDef(s, "mkt_01");
  const seller = E.worldMember(s, "real_" + t.source_uid).ownerId;
  const n = { mode: "buy", targetId: t.player_id, role: "轮换奇兵", years: 3, commission: 0 };
  s.negotiation = n;
  offer(s, 0.97);
  for (const gap of [599, 600]) {
    E.worldClub(s, seller).reputation = E.effectiveClubRep(s) - gap;
    assert.equal(E.contractDecision(s, n, E.contractBase(s, n)).accepted, gap === 600);
  }
}

// 对比解包、随机人和跨季三条估值路径，同时验证参考身价与实际要价不同。
const value = (ability: number, position = "中场", years = 3, age = 26, potential = ability) => {
  const player = { age, ability, potential, position, contract_years: years };
  const v = E.calcMarketValue(player);
  assert.equal(v, E.realisticDbMarketValue(age, ability, potential, position, years));
  assert.equal(v, E.NEWGEN.marketValue(age, ability, potential, position, years));
  return v;
};
for (const [ability, low, high] of [[70, 6, 12], [75, 15, 22], [80, 30, 40], [85, 55, 70], [90, 95, 120], [94, 140, 190], [96, 140, 190]]) {
  assert(value(ability) >= low && value(ability) <= high);
}
assert(value(99) > value(97) && value(97) > 180);
assert(value(95, "中场", 4, 20, 99) > 200);
assert(value(80, "前锋") > value(80, "门将"));
assert(value(80, "中场", 1) < value(80) * 0.6);
assert.equal(value(80, "中场", 0), value(80));
assert.equal(E.effectiveAskingFee(fresh(), { contract_years: 0, asking_fee_m: 12 }), 0);
assert(value(54, "中场", 3, 17, 82) <= 4);
assert(value(56, "中场", 3, 17, 94) >= 25);
for (const club of E.CLUBS_DB.clubs) {
  for (const p of club.core_squad) assert.equal(p.market_value_m, E.calcMarketValue(p));
}
console.log("合同四档、宽限、声望差、薪资拆解和多因子估值通过");

const rival = "eng_south_gulls";
function side(players, scorers = []) {
  return { players, lineup: players.map(E.worldPersonKey), scorers };
}
function player(id: string, age: number, position: string) {
  return { player_id: id, age, name: id, position, ability: 80, potential: 80 };
}

// 两位新援各踢十场。让标王的身份编号排在前面，避免同表现时靠默认排序通过。
function bestSigning(fee: number, goals: number, recordGoals: number) {
  const game = fresh();
  const record = player("a-record", 25, "前锋");
  const bargain = player("b-bargain", 25, "前锋");
  E.recordClubTransfer(game, record, rival, game.clubId, 100);
  E.recordClubTransfer(game, bargain, fee === 0 ? "" : rival, game.clubId, fee);
  for (let rd = 1; rd <= 10; rd++) {
    const events = [];
    if (rd <= goals) events.push({ goal: bargain.player_id });
    if (rd <= recordGoals) events.push({ goal: record.player_id });
    E.recordDomesticFixture(game, game.league, rd, game.clubId, rival,
      events.length, 0, side([record, bargain], events), side([]));
  }
  E.finishHeritage(game);
  const prizes = E.heritage(game).awards[1].directorAwards;
  return prizes.find(item => item.title.includes("最佳引援")).reason;
}
assert.match(bestSigning(10, 4, 4), /b-bargain/);
assert.match(bestSigning(10, 4, 5), /b-bargain.*性价比.*25%.*27\.5/);
assert.match(bestSigning(0, 4, 5), /b-bargain.*性价比.*50%.*33/);
assert.match(bestSigning(0, 4, 10), /a-record/);

const s = fresh();
const h = E.heritage(s);
const club = h.clubs[s.clubId];
const scorer = player("young", 20, "前锋");
const veteran = player("old", 33, "中卫");
const helper = player("helper", 22, "中场");
const keeper = player("keeper", 28, "门将");
const cameo = player("cameo", 18, "门将");
const transfer = player("sale", 26, "边锋");
const own = [scorer, helper, keeper, { ...veteran, academyClub: s.clubId }];
const another = player("other", 28, "边锋");
const goal = { goal: scorer.player_id, assist: helper.player_id };
E.recordClubTransfer(s, scorer, rival, s.clubId, 7);
E.recordClubTransfer(s, transfer, rival, s.clubId, 4);
E.recordClubTransfer(s, transfer, s.clubId, rival, 20);
// 联赛和国内杯产生不同的射手，杯赛不能改写联赛榜。短暂出场门将不满足门槛。
for (let round = 1; round <= 10; round++) {
  const goals = round <= 3 ? [goal, goal] : [];
  E.recordDomesticFixture(s, s.league, round, s.clubId, rival, goals.length, 0,
    side(own, goals), side(round === 1 ? [cameo] : []));
  scorer.age = 21;
}
const extra = Array.from({ length: 28 }, (_, i) => player("outside_" + i, 25, "前锋"));
E.recordDomesticFixture(s, "西甲", 1, "esp_mad_white", "esp_bar_cata", 5, 0,
  side([another, ...extra], Array(5).fill({ goal: another.player_id })), side([]));
s.squad.push(helper);
s.domesticCupRun = { name: "国内杯", nodes: [{}] };
E.recordCupHistory(s, 0, {
  lineup: [helper.player_id], scorers: Array(7).fill({ goal: helper.player_id }),
  gf: 7, ga: 0, status: "won",
}, s.domesticCupRun);
assert.equal(club.people.helper.season[10], 10);
assert.equal(club.people.helper.season[1], 7);
Object.assign(club.seasons[1], { rank: 1, target: 8, points: 102, losses: 0, size: 6 });
s.career.director.history = [1, 2, 3].map(season => ({ club: s.clubName, season }));
E.recordLeagueChampion(s, s.league, s.clubId);
E.recordLeagueChampion(s, "欧冠", s.clubId);
E.finishHeritage(s);
const a = h.awards[1];
assert.equal(new Set(a.goldPodium.map(p => p.key)).size, 3);
assert.equal(a.goldPodium[0].key, a.gold.key);
assert(a.gold.reason && a.worldBest.reason && a.coachOfYear.reason && a.director.reason);
assert.equal(a.youth.key, "young");
assert.equal(a.veteran.key, "old");
assert.equal(a.breakthrough.key, "helper");
assert.equal(a.europeanGoldenBoot.key, "young");
assert.equal(a.europeanGoldenBoot.score, 12);
assert.equal(a.goldenGlove.key, "keeper");
assert.equal(a.playmaker.key, "helper");
assert.equal(a.eleven.length, 11);
assert.equal(Object.keys(a.byLeague).length, 16);
const league = a.byLeague[s.league];
assert(league.leagueMvp && league.leagueCoach && league.leagueYoung);
assert.equal(a.byLeague["西甲"].goldenBoot.key, "other");
assert.equal(a.byLeague["意甲"].goldenBoot, null);
for (const title of ["三冠王", "不败冠军", "百分夺冠", "黑马奇迹奖", "国内杯冠军", "欧冠冠军"]) {
  assert(club.milestones.some(item => item.title === title), title);
}
for (const label of ["最佳引援", "最佳卖人", "青训摇篮", "忠魂"]) {
  assert(s.career.director.personalHonors.some(item => item.title.includes(label)), label);
}
assert.equal(a.directorAwards.find(item => item.title.includes("卖人")).profit, 16);
const frozen = JSON.stringify(a);
E.finishHeritage(s);
assert.equal(frozen, JSON.stringify(h.awards[1]));
for (const [metric, prize] of [["goals", "goldenBoot"], ["assists", "assistKing"], ["clean", "cleanSheetKing"]]) {
  const board = E.playerBoard(s, "history:leaders:" + metric);
  assert.equal(board.rows[0].key, league[prize].key);
  assert.equal(board.rows.length, 1);
  assert(board.rows[0].mine);
  assert(E.playerArchive(s, board.rows[0].page).lines.length >= 2);
}
assert.equal(E.playerBoard(s, "history:leaders:combined").rows[0].value, 6);
const all = E.playerBoard(s, "history:leaders:games:world");
assert.equal(all.rows.length, 25);
assert.equal(all.rows[0].games, 10);
assert(E.playerBoard(s, all.more).rows.length > 25);
assert.match(E.renderPlayerBoard(s, "history:leaders"), /class="me"/);
E.app().desk = "history:awards";
assert.match(E.renderDirectorDesk(s), /金球亚军/);
const legacy = fresh();
E.heritage(legacy).awards[1] = { count: 0, eleven: [], gold: null, youth: null, director: null };
assert.match(E.renderDirectorDesk(legacy), /暂无评选记录/);
assert.match(E.renderPlayerBoard(legacy, "history:leaders"), /暂无符合条件/);

// 新赛季只应用一次上季最高荣誉，失效时回到原始市值和声望。
const star: typeof scorer & { renown: number; market_value_m: number; honorPct?: number } = {
  ...scorer,
  renown: 5000,
  market_value_m: E.calcMarketValue(scorer),
};
const original = E.calcMarketValue(star);
s.career.sim.year = 2;
E.heritage(s);
E.applyPlayerHonor(h, star);
const boost = star.market_value_m;
assert(boost > original && star.honorPct <= 15);
assert(E.effectivePlayerRenown(star) > 5000);
E.applyPlayerHonor(h, star);
assert.equal(star.market_value_m, boost);
assert.equal(E.playerBoard(s, "history:leaders").rows.length, 0);
assert.equal(E.playerBoard(s, "history:leaders:goals:local:all").rows[0].value, 6);
E.recordDomesticFixture(s, "英冠", 1, s.clubId, rival, 1, 0, side([scorer], [goal]), side([]));
s.league = "英冠";
assert.equal(E.playerBoard(s, "history:leaders:goals:local:all").rows[0].value, 1);
assert.equal(E.playerBoard(s, "history:leaders:goals:world:all").rows[0].value, 7);
s.career.sim.year = 3;
E.heritage(s);
E.applyPlayerHonor(h, star);
assert.equal(star.market_value_m, original);
assert.equal(E.effectivePlayerRenown(star), 5000);

// 确保同分少赛者优先，三场零封在联赛已踢十轮时仍未达到四场门槛。
{
  const game = fresh();
  const first = player("a", 25, "中场");
  const second = player("b", 25, "前锋");
  for (let rd = 1; rd <= 10; rd++) {
    const home = rd <= 3 ? [first, cameo] : [first, keeper];
    if (rd <= 8) home.push(second);
    const goals = rd === 1 ? [{ goal: "a" }, { goal: "b" }] : [];
    E.recordDomesticFixture(game, game.league, rd, game.clubId, rival,
      goals.length, 0, side(home, goals), side([]));
  }
  E.finishHeritage(game);
  const local = E.heritage(game).awards[1].byLeague[game.league];
  assert.equal(local.goldenBoot.key, "b");
  assert.equal(E.playerBoard(game, "history:leaders").rows[0].key, "b");
  assert.equal(E.playerBoard(game, "history:leaders:clean").rows.length, 1);
  assert.equal(local.cleanSheetKing.key, keeper.player_id);
}

// 连冠与任期只在到达相应年限时点亮，五季后回读仍保留第三季的徽章。
{
  const game = fresh();
  const archive = E.heritage(game);
  for (let year = 1; year <= 5; year++) {
    game.career.sim.year = game.season = year;
    game.career.director.history.push({ club: game.clubName, season: year });
    E.recordDomesticFixture(game, game.league, 1, game.clubId, rival,
      1, 0, side([scorer], [{ goal: scorer.player_id }]), side([]));
    Object.assign(archive.clubs[game.clubId].seasons[year], { rank: 1, target: 2 });
    E.recordLeagueChampion(game, game.league, game.clubId);
    if (year === 1) E.recordLeagueChampion(game, "国内杯", game.clubId);
    E.finishHeritage(game);
  }
  const milestones = archive.clubs[game.clubId].milestones;
  for (const [year, title] of [[1, "双冠王"], [3, "三连冠"], [5, "五连冠"]]) {
    assert.equal(milestones.filter(m => m.title === title && m.year === year).length, 1);
  }
  assert(game.career.director.personalHonors.some(item => item.title === "传奇总监勋章"));
}
console.log("年度个人与团队荣誉、总监档案、联赛榜单、跨季溢价及旧档通过");
