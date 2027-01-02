// 通过交付脚本回放同一人物的跨队经历、拒价意愿和普通市场初评。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({ console });
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = { approachPlayer, playerCareerRound, transferDesk, worldClub, scoutPreview,",
  ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);

function fresh() {
  const s = E.newGame("eng_man_red");
  s.round = 3;
  s.cash = 500;
  s.wageCap = 20000;
  s.coach.power = 0;
  s.staff.medical.level = 1;
  return s;
}
const maguire = (s) => s.squad.find((p) => p.name.includes("马圭尔"));
const key = E.worldPersonKey(maguire(fresh()));

function sold() {
  const s = fresh();
  const p = maguire(s);
  assert.deepEqual([p.age, p.ability, p.profile.played], [33, 75, 0]);
  assert.ok(E.startListing(s, p.player_id).ok);
  assert.ok(E.acceptListing(s, "cash").ok);
  const member = E.worldMember(s, key);
  assert.notEqual(member.ownerId, s.clubId);
  // 原队只保存离队快照，现东家已经带他打了十场并完成能力成长。
  const live = member.player;
  Object.assign(live, {
    age: 34,
    ability: 80,
    potential: 87,
    contract_years: 1,
    wage_k: p.wage_k + 40,
    role_promise: "常规主力",
    injuredRounds: 2,
  });
  live.profile.played = 10;
  assert.equal(p.profile.played, 0);
  // 同窗（第1季夏窗）内严禁连线回购或二次永久买回；推进至次季（已踢完10场并涨龄）后恢复可回购。
  const sameWinOld = s.world.former.find((q) => E.worldPersonKey(q) === key);
  sameWinOld.resale = { price: 14, offer: 18, share: 0.3 };
  assert.equal(E.settleFormer(s, sameWinOld.player_id, true).ok, false, "同窗刚售出的旧将禁止连线回购");
  delete sameWinOld.resale;
  s.season = 2;
  s.career.sim.year = 2;
  return JSON.parse(JSON.stringify(s));
}
function verifyReturn(s, seller) {
  const member = E.worldMember(s, key);
  const p = member.player;
  assert.equal(member.ownerId, s.clubId);
  assert.deepEqual(
    [p.age, p.ability, p.potential, p.profile.played, p.injuredRounds],
    [34, 80, 87, 10, 2],
  );
  assert.equal(s.squad.filter((q) => E.worldPersonKey(q) === key).length, 1);
  assert.ok(!s.world.former.some((q) => E.worldPersonKey(q) === key));
  assert.ok(!E.worldRoster(s, seller).some((q) => E.worldPersonKey(q) === key));
  return p;
}

// 名单询价重新谈判。复用现东家人物经历，采用本次签署的合同。
{
  const s = sold();
  const seller = E.worldMember(s, key).clubId;
  const offer = E.approachPlayer(s, seller, key);
  assert.ok(offer.ok, offer.message);
  const id = decodeURIComponent(offer.page.split(":")[2]);
  assert.ok(E.startNegotiation(s, id).ok);
  E.setNegotiationField(s, "fixedFee", s.negotiation.lockedAskFee);
  assert.ok(E.submitClubOffer(s).ok);
  E.setNegotiationField(s, "wage", 450);
  E.setNegotiationField(s, "years", 5);
  E.setNegotiationField(s, "role", "绝对核心");
  assert.ok(E.submitContractOffer(s).ok);
  const back = verifyReturn(s, seller);
  assert.deepEqual(
    [back.wage_k, back.contract_years, back.role_promise],
    [450, 5, "绝对核心"],
  );
  assert.ok(!E.submitContractOffer(s).ok);
}

// 优先回购也按当前工资预检，退役标记、工资不足或重复回购均不扣款。
{
  const s = sold();
  const old = s.world.former.find((p) => E.worldPersonKey(p) === key);
  old.resale = { price: 14, offer: 18, share: 0.3 };
  const member = E.worldMember(s, key);
  const wage = member.player.wage_k;
  const before = s.cash;
  const retired = structuredClone(s);
  retired.career.sim.owners[key] = "retired";
  assert.ok(!E.settleFormer(retired, old.player_id, true).ok);
  assert.equal(retired.cash, before);
  s.wageCap = E.totalWage(s) + old.wage_k;
  assert.ok(!E.settleFormer(s, old.player_id, true).ok);
  assert.equal(s.cash, before);
  s.wageCap += 40;
  assert.ok(E.settleFormer(s, old.player_id, true).ok);
  const back = verifyReturn(s, member.ownerId);
  assert.deepEqual(
    [back.wage_k, back.contract_years, back.role_promise],
    [wage, 3, "常规主力"],
  );
  assert.ok(!E.settleFormer(s, old.player_id, true).ok);
  assert.equal(s.cash, Math.round((before - 14) * 10) / 10);
}

// 留队目标、明显低价、球员拒绝与梦想球队的有效报价分别回放到 T05。
for (const reason of ["留队", "留队且低价", "低价", "本人拒绝", "梦想球队"]) {
  const s = fresh();
  const p = maguire(s);
  assert.equal(p.profile.goal.kind, "stay");
  assert.ok(E.startListing(s, p.player_id).ok);
  const o = s.listing.offers[0];
  const buyer = E.worldClubList(s).find((c) => c.name === o.buyer);
  if (!reason.startsWith("留队"))
    p.profile.goal = { kind: "dream", club: buyer.clubId };
  if (reason.includes("低价")) o.total = o.immediate = 1;
  if (reason === "本人拒绝")
    s.listing.refusal = { offer: o.id, reason: "salary" };
  const cash = s.cash;
  assert.ok(E.refuseBid(s, o.id).ok);
  assert.equal(!!p.exitRequest, reason === "梦想球队");
  for (s.round = 4; s.round <= 5; s.round++) E.playerCareerRound(s);
  assert.equal(!!p.careerStrike, reason === "梦想球队");
  assert.equal(s.cash, cash);
  if (p.exitRequest) assert.equal(p.exitRequest.bid.buyer, buyer.name);
}

// 普通挂牌目标首次展示才落初评，升级球探、设施、读档和重复浏览均不重抽也不重复结算。
{
  const s = fresh();
  const id = "mkt_01";
  const target = E.getTargetDef(s, id);
  s.staff.chief_scout.level = 1;
  E.scoutPreview(s, target);
  assert.equal(s.director.estimates?.[id], undefined);
  const first = E.scoutView(s, target);
  const record = s.director.estimates[id];
  assert.equal(record.level, 1);
  const [lo, hi] = first.ability.split("–").map(Number);
  assert.equal(hi - lo, 11);
  s.staff.chief_scout.level = 3;
  E.worldClub(s, s.clubId).operations = { completions: { scout: [1, 2, 3] } };
  const loaded = JSON.parse(JSON.stringify(s));
  const before = JSON.stringify(loaded);
  for (let i = 0; i < 3; i++)
    assert.deepEqual(E.scoutView(loaded, target), first);
  assert.equal(JSON.stringify(loaded), before);
  const review = () => {
    const lines = [];
    E.transferDesk(loaded, "trade:review:" + id, (text) => lines.push(text));
    return lines.join("\n");
  };
  assert.doesNotMatch(review(), /当时实际/);
  const ap = loaded.ap;
  assert.ok(E.inspectTarget(loaded, id).ok);
  assert.ok(!E.inspectTarget(loaded, id).ok);
  assert.equal(loaded.ap, ap - 1);
  assert.match(review(), /球探 1 星/);
  assert.match(review(), /当时实际/);
  assert.equal(loaded.director.estimates[id].ca.range, first.ability);
}

// 全库试算不能为未推荐的每一个球员留下报告。
{
  const s = fresh();
  s.round = 6;
  assert.ok(E.seniorSearch(s, {}).ok);
  s.round = 7;
  E.beginRound(s);
  assert.equal(s.director.reports[0].ids.length, 6);
  assert.equal(Object.keys(s.director.estimates).length, 6);
}
console.log("旧将回购最新经历、拒价意愿和初评冻结回放通过");
