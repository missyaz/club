// 直接从单文件交付物开档，验证生涯目标、跨季账本和重开行为。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const source = fs.readFileSync("index.html", "utf8");
const context = vm.createContext({ console });
// 固定触发指定事件，仍走引擎生成选项、结算、记录决策和审计的完整流程。
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = { pushEventInstance, removePlayer, worldClub,",
  ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);
const united = "eng_man_red";
const coventry = E.CLUBS_DB.clubs.find(
  (c) => c.display_name === "考文垂",
).club_id;

function champion(s) {
  s.table.player.pts = 180;
  s.round = 12;
  E.runAudit(s);
  assert.equal(s.audit.finalRank, 1);
}

// 八国两级联赛和七种开局分别验收，防止只改界面数字或覆盖原模式。
const sizes = {
  英超: 20, 英冠: 24, 西甲: 20, 西乙: 20, 德甲: 18, 德乙: 18, 意甲: 20, 意乙: 20,
  法甲: 18, 法乙: 18, 中超: 16, 中甲: 16, 葡超: 18, 葡甲: 18, 荷甲: 18, 荷乙: 18,
};
assert.equal(E.CLUBS_DB.clubs.length, 300);
assert.equal(new Set(E.CLUBS_DB.clubs.map((c) => c.club_id)).size, 300);
assert.deepEqual([...E.CLUBS_DB.leagues].sort(), Object.keys(sizes).sort());
assert.deepEqual(
  [...E.CAREER_MODES].map((mode) => mode.id).sort(),
  ["free", "grassroots", "revival", "academy", "rescue", "custom", "unemployed"].sort(),
);
for (const [league, count] of Object.entries(sizes)) {
  assert.equal(E.CLUBS_DB.clubs.filter((c) => c.league === league).length, count, league);
}

// 各联赛实际赛段首尾连续，跨档查询不能覆盖其他球队的轮次。
for (const club of E.CLUBS_DB.clubs) {
  const game = E.startCareer(club.club_id, { mode: "free" });
  assert.equal(game.clubId, club.club_id);
  assert.equal(game.league, club.league);
  assert.equal(game.schedule.length, 2 * (sizes[club.league] - 1));
  let start = 1;
  for (const round of [5, 6, 7, 9, 10, 11]) {
    const info = E.roundInfoFor(game, round);
    assert.equal(info.matches[0], start);
    const end = info.matches[1];
    assert.ok(info.title.includes(start + "–" + end + " 轮"));
    start = end + 1;
  }
  assert.equal(start - 1, game.schedule.length);
}
for (const story of E.SCENARIOS) {
  const s = E.startScenario(story.id);
  assert.equal(s.board.target_max_rank, story.targetRank);
  if (s.round === 1) {
    const directive = s.news.find((n) => n.title.includes("赛季定调"));
    assert.ok(directive.title.includes("联赛前" + story.targetRank));
  }
}
const dortmund = E.startScenario("selling_club_3y");
E.evaluateScenarioAudit(dortmund, {
  finalRank: 17,
  fired: false,
  netSpend: 50,
});
assert.equal(dortmund.scenarioResult.won, false);

// 皇马 T05 卖掉合同年的吕迪格，T06 再送走老将库尔图瓦。事件均未指定下家。
{
  const s = E.startScenario("leverage_survival");
  for (const [no, index] of [
    [7, 1],
    [9, 0],
  ]) {
    const event = E.EVENTS_DATA.find((e) => e.no === no);
    s.round = event.rounds[0];
    assert.ok(event.when(s));
    const out = event.build(s);
    // 两笔收入以各自成交前的当前身价计算，逐笔核对 FFP 入账。
    const p = E.findPlayer(s, out.args.pid);
    const raw = no === 7 ? Math.max(12, p.market_value_m * 1.25) : Math.max(6, p.market_value_m * 0.9);
    const fee = Math.round(raw * 10) / 10;
    assert.equal(out.args.sellFee ?? out.args.fee, fee);
    const margin = s.ffpMargin;
    E.pushEventInstance(s, event, out, false);
    assert.ok(E.resolveEvent(s, s.inboxEvents.at(-1).uid, index).ok);
    assert.equal(s.ffpMargin, Math.round((margin + fee) * 10) / 10);
    assert.equal(s.scenarioProgress.highWageSale, out.args.pid);
    assert.match(s.world.facts.at(-2).text, /出售 €/);
  }
  assert.ok(s.ffpMargin > 0);
  assert.ok(E.totalWage(s) <= s.wageCap);
  const legacy = JSON.parse(JSON.stringify(s));
  delete legacy.scenarioProgress.highWageSale;
  for (const f of legacy.world.facts.filter((f) => f.kind === "离队")) {
    f.text = f.text.split(" · ")[0] + " · 合同结束";
  }
  for (const save of [s, legacy]) {
    const state = E.ensureStateV11(JSON.parse(JSON.stringify(save)));
    champion(state);
    assert.ok(state.scenarioResult.won);
    assert.ok(state.career.achievements.includes("杠杆求生"));
  }
}

// 卖出非目标球员已足以让两份账本合规。其余人外租、到期、互换都不算卖掉高薪包袱。
{
  const s = E.startScenario("leverage_survival");
  s.round = 3;
  const [swap, loan, expired] = s.scenarioProgress.highWages;
  const star = s.squad.find(
    (p) =>
      !s.scenarioProgress.highWages.includes(p.player_id) && p.wage_k > 500,
  );
  assert.ok(E.startListing(s, star.player_id).ok);
  assert.ok(E.acceptListing(s, "cash").ok);
  E.findPlayer(s, loan).role_promise = "轮换奇兵";
  assert.ok(E.loanOutPlayer(s, loan).ok);
  E.findPlayer(s, expired).contract_years = 0;
  E.removePlayer(s, expired);
  assert.ok(E.startNegotiation(s, "mkt_01").ok);
  assert.ok(E.setNegotiationField(s, "swapPlayerId", swap).ok);
  assert.ok(
    E.setNegotiationField(s, "fixedFee", s.negotiation.lockedAskFee).ok,
  );
  assert.ok(E.submitClubOffer(s).ok);
  const wage = E.demandedWage(s, s.negotiation);
  assert.ok(E.setNegotiationField(s, "wage", wage).ok);
  // 互换也须给对方留够接手高薪球员的空间。只扩对手工资帽，不改变皇马的考核条件。
  const key = E.worldPersonKey(E.getTargetDef(s, "mkt_01"));
  const seller = E.worldMember(s, key).ownerId;
  const counterparty = E.worldClub(s, seller);
  const minimum = E.worldRoster(s, seller)
    .filter((p) => E.worldPersonKey(p) !== key)
    .reduce((sum, p) => sum + p.wage_k, E.findPlayer(s, swap).wage_k);
  counterparty.wageCap = minimum - 1;
  const before = s.cash;
  assert.match(E.submitContractOffer(s).message, /买方工资空间不足/);
  assert.equal(s.cash, before);
  assert.ok(E.findPlayer(s, swap));
  counterparty.wageCap = minimum + 1;
  assert.ok(E.submitContractOffer(s).ok);
  assert.equal(E.worldMember(s, key).ownerId, s.clubId);
  assert.ok(s.ffpMargin > 0 && E.wageRoom(s) >= 0);
  const legacy = JSON.parse(JSON.stringify(s));
  delete legacy.scenarioProgress.highWageSale;
  for (const state of [s, legacy]) {
    champion(state);
    assert.equal(state.scenarioResult.won, false);
    assert.match(state.scenarioResult.summary, /尚未出售高薪包袱/);
  }
}

// 草根经历两季积累声望，接到真实豪门邀约时才完成目标。
assert.throws(() => E.startCareer(united, { mode: "grassroots" }), /6500/);
const grass = E.startCareer(coventry, { mode: "grassroots" });
assert.equal(grass.career.reputation, 40);
champion(grass);
assert.ok(E.nextSeason(grass).ok);
champion(grass);
assert.ok(!grass.career.path.completed);
const offer = grass.audit.eliteOffers.find((o) => o.tier === "elite");
const hired = E.acceptEliteOffer(grass, offer.clubId);
assert.ok(hired.ok && hired.state.career.path.completed);

// 重开仅保留最初的玩法选项，不带入已完成标记。
assert.throws(() => E.startCareer(coventry, { mode: "revival" }), /7800/);
const revival = E.startCareer(united, { mode: "revival" });
assert.equal(revival.cash, E.newGame(united).cash / 2);
assert.equal(revival.trust, 40);
champion(revival);
assert.ok(revival.career.path.completed);
assert.ok(!E.startCareer(united, revival.career.path).career.path.completed);

// 统计不同的正式提拔和实际成交。读档、重复点击或放弃不应增加业绩。
const academy = E.startCareer(united, { mode: "academy" });
assert.equal(academy.world.level, 3);
for (let i = 0; i < 3; i++) assert.ok(E.academyAction(academy, "first", 0).ok);
assert.equal(academy.career.path.promoted.length, 3);
assert.ok(E.academyAction(academy, "drop", 0).ok);
assert.equal(academy.career.path.sales, 0);
academy.round = 9;
E.beginRound(academy);
const intake = academy.director.intake;
// 普通潜力青训单笔卖出很低，仅超高潜青训可快速达标 €20M。
intake[0].potential = 72;
intake[0].potential_range = { lo: 69, hi: 75 };
intake[0].ability = 50;
assert.ok(E.prospectSaleValue(intake[0]) <= 2);
intake[1].potential = 95;
intake[1].potential_range = { lo: 93, hi: 97 };
intake[1].ability = 56;
assert.ok(E.prospectSaleValue(intake[1]) >= 25);
for (const p of intake.slice(0, 2)) {
  const sale = E.youthChoice(academy, p.player_id, "sell");
  assert.match(sale.message, /出售.*收入/);
  assert.ok(academy.world.former.at(-1).departureDeal);
  assert.equal(E.youthChoice(academy, p.player_id, "sell").ok, false);
}
assert.equal(academy.career.path.sales, academy.seasonStats.sold);
const resumed = E.ensureStateV11(JSON.parse(JSON.stringify(academy)));
champion(resumed);
assert.ok(resumed.career.path.completed);
assert.ok(resumed.career.achievements.includes("青训教父"));

// 财政救援只能在次季实际偿还旧债后达成，不能靠第一季一次性卖人跳过还款。
const rescue = E.startCareer(united, { mode: "rescue" });
assert.equal(rescue.cash, 5);
assert.equal(rescue.ffpMargin, -12);
assert.ok(E.wageRoom(rescue) < 0);
rescue.ffpMargin = 10;
rescue.wageCap = E.totalWage(rescue);
champion(rescue);
assert.ok(!rescue.career.path.completed);
assert.ok(E.nextSeason(rescue).ok);
assert.equal(
  rescue.ledger.filter((l) => l.label.includes("偿还旧债") && l.amount === -12)
    .length,
  1,
);
assert.equal(rescue.payables.length, 0);
champion(rescue);
assert.ok(rescue.career.path.completed);

// 自定义老板和行动点留任后保持有效。预算仅初始化一次。
const setup = {
  mode: "custom",
  budget: 0,
  owner: "member_club",
  challenge: "hard",
};
for (const budget of [-1, 1.5, 501])
  assert.throws(() => E.startCareer(united, { ...setup, budget }), /预算/);
assert.throws(
  () => E.startCareer(united, { ...setup, owner: "other" }),
  /老板/,
);
const custom = E.startCareer(united, setup);
assert.equal(custom.ap, 1);
assert.equal(custom.cash, 0);
champion(custom);
assert.ok(E.nextSeason(custom).ok);
assert.equal(custom.ap, 1);
assert.equal(custom.board.owner_style, E.OWNER_ARCHETYPES.member_club.name);
assert.ok(custom.cash > 0);

// 每家招聘球队都有能拿到聘书的方案，落选不会创建存档。
assert.equal(E.jobVacancies().length, 16);
assert.deepEqual(
  [...E.jobVacancies()].map((c) => c.league).sort(),
  Object.keys(sizes).sort(),
);
for (const club of E.jobVacancies()) {
  const id = club.club_id;
  const answers = E.jobInterview(id).answers;
  const correct = answers.findIndex((_, i) => E.interviewResult(id, i).ok);
  assert.ok(correct >= 0);
  assert.throws(
    () =>
      E.startCareer(id, {
        mode: "unemployed",
        answer: (correct + 1) % answers.length,
      }),
    /未通过/,
  );
  const s = E.startCareer(id, { mode: "unemployed", answer: correct });
  assert.equal(s.clubId, id);
}
console.log("16 联赛 300 队赛程、剧本考核、七种生涯开局与跨季目标通过");
