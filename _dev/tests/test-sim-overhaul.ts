// 模拟经营版核心玩法重构（Phase 0–3）与转会合同平衡规格全量回归测试
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// 0. Phase 0: 微信小游戏双分包结构与 4 MiB 硬门禁验证
{
  const gameJson = JSON.parse(fs.readFileSync("wechat-dist/game.json", "utf8"));
  const names = (gameJson.subpackages || []).map((x: any) => x.name);
  assert.ok(names.includes("data") && names.includes("season"), "应包含 data 与 season 独立分包");
  const limit = 4 * 1024 * 1024;
  for (const rel of ["wechat-dist/game.js", "wechat-dist/data/clubs.js", "wechat-dist/season/play.js"]) {
    const size = fs.statSync(rel).size;
    assert.ok(size > 0 && size <= limit, `${rel} 超出 4 MiB 上限: ${size}`);
  }
}

const html = fs.readFileSync("index.html", "utf8");
const env = vm.createContext({ console });
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = { matchSide, freshClubForm, momentumRate, fixtureLoad, strainRisk, selectionWeights, " +
      "expectedGoals, incidentRates, neutralIncidentSide, playFixture, backgroundPreparation, " +
      "tourPreparation, offseasonLocker, recruitmentNeeds, buildWorldBriefing, worldPersonKey, manageRival, " +
      "demandedWage, seniorTarget, recordGate, settleOperations, beginOperations, worldClub, worldRoster, autonomousMarket, openAuction, activeAuction, marketPerson,",
  ),
  env,
);
const E = env.FD_ENGINE;

function fresh(club = "eng_man_red") {
  E.setRng(() => 0.25);
  return E.newGame(club);
}

// 1. Phase 1: 赛季四段式映射 + 俱乐部足球哲学 + 主帅需求冲突 + T01 规划确认
{
  const s = fresh();
  assert.equal(E.SEASON_STAGES.length, 4);
  assert.equal(E.ROUND_INFO[1].stage, 1);
  assert.equal(E.ROUND_INFO[2].stage, 1);
  assert.equal(E.ROUND_INFO[3].stage, 2);
  assert.equal(E.ROUND_INFO[4].stage, 2);
  assert.equal(E.ROUND_INFO[8].stage, 3);
  assert.equal(E.ROUND_INFO[12].stage, 4);

  // 选定「青训造血」哲学，搭配高野心主帅应呈现路线张力
  s.coach.ambition = 88;
  s.coach.tactic = "防守反击";
  const setPh = E.setClubPhilosophy(s, "youth_factory");
  assert.equal(setPh.ok, true);
  const fit = E.evaluateCoachPhilosophyFit(s);
  assert.equal(fit.philosophy.id, "youth_factory");
  assert.equal(fit.aligned, false, "防反高野心主帅应与青训造血哲学存在路线分歧");
  assert.ok(fit.tensionNote.length > 0 && fit.coachRequest.length > 0);

  // 确认 T01 赛季前规划
  const trustBefore = s.trust;
  const relBefore = s.coach.relation;
  const conf = E.confirmSeasonPlan(s, {
    philosophyId: "youth_factory",
    budgetFocus: "infra",
  });
  assert.equal(conf.ok, true);
  assert.equal(conf.plan.confirmed, true);
  assert.equal(conf.plan.budgetFocus, "infra");
  assert.equal(s.trust, Math.min(100, trustBefore + 2));
  assert.equal(s.coach.relation, Math.max(0, relBefore - 2));
}

// 2. Phase 1: 权谋降噪（平稳经营不常驻阴谋/假征兆；T12 健康达标免质询 + 五维评分卡）
{
  const s = fresh();
  s.difficulty = "标准";
  s.round = 5;
  s.coach.power = 28;
  s.coach.relation = 72;
  s.trust = 74;
  const rv = E.ensureRival(s);
  rv.heat = 5;
  rv.dirt = [];
  assert.equal(E.isHighConflictCoach(s), false);
  assert.equal(E.planNextCoachIntent(s), null, "平稳管理期不应常驻弹出阴谋征兆");
  const mv = E.tickRivalCoachRound(s);
  assert.equal(mv.move, "quiet");
  assert.match(mv.headline, /专注备战/);

  // T12 达标健康俱乐部：生成五维评分卡且不触发对抗质询
  s.round = 12;
  s.ffpMargin = 25;
  s.wageCap = 9999;
  s.table.player.pts = 92;
  E.runAudit(s);
  assert.ok(s.audit.scorecard && s.audit.scorecard.dimensions.length === 5);
  assert.deepEqual(
    Array.from(s.audit.scorecard.dimensions.map((d: any) => d.key)),
    ["sporting", "finance", "youth", "board", "fans"],
  );
  assert.equal(E.shouldTriggerAnnualInquiry(s), false, "达标且财务健康不应升级为危机质询");

  // 财务赤字时应触发年度质询
  s.ffpMargin = -12;
  assert.equal(E.shouldTriggerAnnualInquiry(s), true);
}

// 3. Phase 2: 三柱财报预测、设施瓶颈与揭幕战、维护费、青训 ROI 与经营风格标签
{
  const s = fresh();
  const fin = E.financialStatementSummary(s);
  assert.ok(fin.revenue && fin.expense && fin.forecast);
  assert.ok(typeof fin.forecast.projectedCash === "number");

  const insights = E.facilityInsights(s);
  assert.equal(insights.length, 4);
  assert.ok(insights.every((x: any) => x.roiHint && typeof x.maintenanceM === "number"));

  // 扩建球场竣工触发新看台揭幕战并产生温和维护费
  s.cash = 100;
  assert.ok(E.startFacility(s, "stadium").ok);
  s.round = 3;
  s.career.sim.turn = 3;
  E.beginOperations(s);
  assert.equal(E.facilityLevel(s, "stadium"), 1);
  assert.equal(E.clubOperations(s).stadiumDebutPending, 1);
  assert.equal(E.facilityMaintenanceCost(s), 0.5);
  const fansBefore = s.director.fans ?? 60;
  E.recordGate(s, s.league, 1, s.clubId, "eng_south_gulls");
  assert.equal(E.clubOperations(s).stadiumDebutPending, undefined);
  assert.ok((s.director.fans ?? 60) >= Math.min(100, fansBefore + 4));

  const cashBeforeMaint = s.cash;
  E.settleOperations(s);
  assert.equal(s.cash, Number((cashBeforeMaint - 0.5).toFixed(1)));
  // 同季幂等不重复收维护费
  E.settleOperations(s);
  assert.equal(s.cash, Number((cashBeforeMaint - 0.5).toFixed(1)));

  const yRoi = E.youthRoiReport(s);
  assert.ok(typeof yRoi.netProfitM === "number" && yRoi.pathCounts);
  const tags = E.clubIdentityTags(s);
  assert.ok(tags.length >= 1);
  const ms = E.clubMilestonesProgress(s);
  assert.equal(ms.length, 5);
}

// 4. Phase 3-1: 卖方冷场测试（32 岁高薪低能冗余挂牌 -> 0 报价与诊断提示）
{
  const s = fresh();
  s.round = 3;
  const deadwood = s.squad[s.squad.length - 1];
  deadwood.age = 32;
  deadwood.ability = 62;
  deadwood.potential = 62;
  deadwood.wage_k = 280;
  deadwood.market_value_m = 25;
  deadwood.contract_years = 3;
  delete deadwood.releasePrice;
  const res = E.startListing(s, deadwood.player_id);
  assert.equal(res.ok, true);
  assert.equal(res.coldMarket, true, "32 岁高薪低能冗余应触发 0 报价冷场");
  assert.equal(s.listing.offers.length, 0);
  assert.ok(Array.isArray(s.listing.coldReasons) && s.listing.coldReasons.length >= 1);
  // 0 报价冷场不允许全局抬价
  assert.equal(E.raiseListing(s).ok, false);
  // 现金不足解约时不应误清空冷场挂牌面板
  s.cash = 0;
  assert.equal(E.terminatePlayerContract(s, deadwood.player_id).ok, false);
  assert.ok(s.listing && s.listing.playerId === deadwood.player_id);
}

// 5. Phase 3-2: 卖方资产分层（T1 非卖核心 vs T3 合同年边缘人，T1 溢价更高且拒纯租/分期）
{
  const s = fresh("eng_man_red");
  s.round = 3;
  s.cash = 500;
  s.wageCap = 20000;
  const realMadridId = "esp_mad_white";
  const roster = E.worldRoster(s, realMadridId).slice().sort((a: any, b: any) => b.ability - a.ability);
  const topStar = { ...roster[0], contract_years: 4 };
  const fringe = { ...roster[roster.length - 1], contract_years: 1 };
  const t1 = E.seniorTarget(s, topStar, realMadridId);
  const t3 = E.seniorTarget(s, fringe, realMadridId);
  t1.contract_years = 4;
  t3.contract_years = 1;
  // 统一起始要价以直接验证分层倍率
  t1.asking_fee_m = 40;
  t3.asking_fee_m = 40;
  const tier1 = E.sellerProtectionTier(s, t1);
  const tier3 = E.sellerProtectionTier(s, t3);
  assert.equal(tier1.tier, "T1");
  assert.equal(tier3.tier, "T3");
  assert.ok(E.effectiveAskingFee(s, t1) > E.effectiveAskingFee(s, t3), "T1 要价必须高于 T3");
  assert.equal(tier1.allowLoan, false);
  assert.equal(tier1.allowInstallments, false);

  // T1 注册进动态目标并验证谈判中禁止分期与外租
  t1.renown = 6200; // 避免被声望落差拦在谈判外
  t1.desired_wage_k = 100;
  s.dynamicTargets.push(t1);
  s.market[t1.player_id] = { clubPatience: 3, agentPatience: 3, blacklistWindow: null, signed: false, gone: false };
  const start = E.startNegotiation(s, t1.player_id);
  assert.equal(start.ok, true);
  assert.equal(s.negotiation.clubPatience, 2, "T1 卖方初始耐心应为 2");
  assert.equal(E.setNegotiationField(s, "installmentYears", 2).ok, false, "T1 必须拒绝分期");
  assert.equal(E.applyNegPreset(s, "installment").ok, false, "T1 必须拒绝分期预设");
  assert.equal(E.signIncoming(s, "simple").ok, false, "T1 必须拒绝纯租借");
  E.cancelNegotiation(s);
}

// 6. Phase 3-3: 球员拒走权测试（当打主力拒绝被强推至声望落差 > 1200 的低级联赛）
{
  const s = fresh("eng_man_red");
  const starter = s.squad.find((p: any) => p.age < 30 && p.role_promise === "常规主力") || s.squad[2];
  starter.age = 26;
  starter.role_promise = "常规主力";
  starter.contract_years = 3;
  delete starter.exitRequest;
  const lowClub = E.CLUBS_DB.clubs.find((c: any) => c.reputation < 5000);
  const consentNoSub = E.checkSellPlayerConsent(s, starter, {
    id: "cash",
    buyer: lowClub.display_name,
    clubId: lowClub.club_id,
    wageSubsidyPct: 0,
  });
  assert.equal(consentNoSub.allowed, false, "当打主力应拒绝大幅降级转会");
  // 若球员处于合同年并主动求离队，则同意离队
  starter.contract_years = 1;
  const consentContractYr = E.checkSellPlayerConsent(s, starter, {
    id: "cash",
    buyer: lowClub.display_name,
    clubId: lowClub.club_id,
    wageSubsidyPct: 25,
  });
  assert.equal(consentContractYr.allowed, true);
}

// 7. Phase 3-4: 遣散解约费用、FFP、周薪与名额释放测试
{
  const s = fresh();
  s.cash = 100;
  s.ffpMargin = 50;
  const victim = s.squad[s.squad.length - 1];
  victim.wage_k = 100;
  victim.contract_years = 2;
  const expectedCost = E.severanceCost(s, victim);
  assert.ok(expectedCost > 0);
  const countBefore = s.squad.length;
  const wageBefore = E.totalWage(s);
  const res = E.terminatePlayerContract(s, victim.player_id);
  assert.equal(res.ok, true);
  assert.equal(s.squad.length, countBefore - 1);
  assert.equal(s.cash, Number((100 - expectedCost).toFixed(1)));
  assert.equal(s.ffpMargin, Number((50 - expectedCost).toFixed(1)));
  assert.equal(E.totalWage(s), Number((wageBefore - 100).toFixed(1)));
  assert.ok(s.ledger.some((x: any) => x.label.includes("协商解约") && x.amount === -expectedCost));
}

// 8. Phase 3-5: 队内薪资结构锚定（超前 3 均薪 1.25× 推高核心续约索薪）+ 3 档薪酬结构 & 跳板解约金
{
  const s = fresh();
  s.round = 3;
  s.cash = 500;
  s.wageCap = 20000;
  const star = s.squad[1];
  assert.ok(E.startRenewal(s, star.player_id).ok);
  const baseRenewDemand = E.demandedWage(s, s.negotiation);
  // 切换为「绩效激励」档应降低固定周薪底线
  E.setNegotiationField(s, "payStructure", "incentive", false);
  const incDemand = E.demandedWage(s, s.negotiation);
  assert.ok(incDemand < baseRenewDemand, "绩效激励档应降低固定周薪底线");
  E.setNegotiationField(s, "payStructure", "standard", false);
  // 跳板解约金（1.2×）应比无解约金更压低周薪底线
  E.setNegotiationField(s, "releaseClauseTier", "stepping_stone", false);
  const stepDemand = E.demandedWage(s, s.negotiation);
  assert.ok(stepDemand < baseRenewDemand, "跳板解约金应压低周薪底线");
  E.cancelNegotiation(s);

  // 砸出打破前 3 均薪 1.25× 的顶薪合同 -> 触发薪资锚定
  const top3 = s.squad.map((p: any) => p.wage_k).sort((a: number, b: number) => b - a).slice(0, 3);
  const top3Avg = top3.reduce((a: number, b: number) => a + b, 0) / 3;
  const breakerWage = Math.ceil(top3Avg * 1.45);
  const anc = E.wageStructureAnchorInfo(s, breakerWage);
  assert.equal(anc.broken, true);
  assert.ok(anc.surchargePct >= 10 && anc.surchargePct <= 20);

  // 用最高薪续约落笔触发锚定，随后其他核心续约索薪基准显著上浮
  const topper = s.squad[0];
  assert.ok(E.startRenewal(s, topper.player_id).ok);
  E.setNegotiationField(s, "wage", breakerWage);
  const fin = E.submitContractOffer(s);
  assert.equal(fin.ok, true);
  assert.ok(s.director.wageAnchor && s.director.wageAnchor.surchargePct >= 10);

  assert.ok(E.startRenewal(s, star.player_id).ok);
  const anchoredDemand = E.demandedWage(s, s.negotiation);
  assert.ok(
    anchoredDemand > baseRenewDemand * 1.08,
    `打破薪资结构后核心续约索薪应上浮（原 ${baseRenewDemand} -> 现 ${anchoredDemand}）`,
  );
  E.cancelNegotiation(s);
}

// 9. Phase 3-6: 5 份转会提案具备模拟经营 4 大标签
{
  const s = fresh();
  s.round = 3;
  const props = E.ensurePoliticalProposals(s);
  assert.equal(props.length, 5);
  for (const pr of props) {
    assert.ok(pr.mgmtRole && pr.marketTier && pr.ageStage && pr.strategyTag);
    assert.ok(typeof pr.wageCapSharePct === "number");
  }
  // 动用杠杆（对象结构与 tv_rights 应付）必须被「财务稳健」哲学准确扣分
  const sLev = fresh();
  sLev.ffpMargin = 25;
  sLev.wageCap = 9999;
  E.setClubPhilosophy(sLev, "sustainable_finance");
  assert.equal(E.evaluatePhilosophySeason(sLev).honored, true);
  assert.equal(E.useFinancialLever(sLev, "naming_rights").ok, true);
  assert.equal(E.evaluatePhilosophySeason(sLev).honored, false, "动用球场冠名权杠杆后应识别偏离财务稳健");
}

// 10. 买人端：俱乐部声望落差（>1500 拒永久/U23 仅纯租；600-1500 观望带）+ 合同保护期
{
  const lowClub = E.CLUBS_DB.clubs
    .filter((c: any) => c.reputation >= 5200 && c.reputation <= 5800)[0];
  const s = fresh(lowClub.club_id);
  s.round = 3;
  const realMadridId = "esp_mad_white"; // rep ~8800 -> gap > 2500
  const primeTarget = {
    player_id: "test_gap_prime",
    source_uid: 9981001,
    sourceClub: realMadridId,
    source_club_name: E.CLUBS_DB.clubs.find((c: any) => c.club_id === realMadridId).display_name,
    name: "豪门当打中场",
    position: "中场",
    age: 26,
    ability: 76,
    true_ability: 76,
    potential: 78,
    renown: lowClub.reputation + 100, // 球员本人声望不高，测试俱乐部声望落差拦截
    contract_years: 3,
    asking_fee_m: 18,
    fair_value_m: 18,
    desired_wage_k: 40,
    desired_role: "常规主力",
    tactic_tags: ["高位逼抢"],
    traits: [],
  };
  const wPrime = E.transferWillingness(s, primeTarget);
  assert.equal(wPrime.allowed, false, "现东家声望高出 >1500 且非合同年时应拒绝永久加盟");
  assert.equal(wPrime.loanOnly, false);

  // 20 岁非超巨且非 T1 青训允许仅纯租借，且 pureLoan: true 必须返回 allowed: true
  const youthTarget = { ...primeTarget, player_id: "test_gap_u21", age: 20, renown: 4800, potential: 80 };
  const wYouth = E.transferWillingness(s, youthTarget);
  assert.equal(wYouth.allowed, false);
  assert.equal(wYouth.loanOnly, true, "跨级俱乐部 U23 非超巨应允许仅纯租借");
  assert.equal(
    E.transferWillingness(s, youthTarget, { pureLoan: true }).allowed,
    true,
    "pureLoan: true 必须与 loanOnly 保持一致",
  );
  // T1 非卖青训（potential >= 84）不可产生 loanOnly 死胡同
  const t1CrownYouth = { ...youthTarget, player_id: "test_t1_crown", potential: 90 };
  const wCrown = E.transferWillingness(s, t1CrownYouth);
  assert.equal(wCrown.loanOnly, false, "T1 非卖核心青训不应标记为 loanOnly");

  // 合同保护期：本季或上窗刚签 ≥3 年长约拒绝二次谈判
  const protectedTarget = {
    ...primeTarget,
    player_id: "test_contract_protected",
    sourceClub: lowClub.club_id,
    signedSeason: s.season,
    contract_years: 4,
  };
  const wProt = E.transferWillingness(s, protectedTarget);
  assert.equal(wProt.allowed, false);
  assert.match(wProt.label, /保护期/);
  const prevWinProtected = {
    ...primeTarget,
    player_id: "test_prev_win_protected",
    sourceClub: lowClub.club_id,
    signedWindow: `${s.season - 1}-winter`,
    contract_years: 4,
  };
  assert.equal(E.transferWillingness(s, prevWinProtected).allowed, false);
}

// 11. 黄金期主力接受低定位需更高周薪，满足底线即通过个人条款。
{
  const s = fresh("eng_man_red");
  s.round = 3;
  s.cash = 300;
  s.wageCap = 20000;
  const primeStar = {
    player_id: "test_prime_role",
    source_uid: 9981002,
    source_club_name: "测试队",
    name: "黄金期主力边锋",
    position: "边锋",
    age: 26,
    ability: 80,
    true_ability: 80,
    potential: 82,
    renown: 7200,
    contract_years: 2,
    asking_fee_m: 25,
    fair_value_m: 25,
    desired_wage_k: 70,
    desired_role: "常规主力",
    club_patience: 3,
    agent_patience: 3,
    tactic_tags: ["高位逼抢"],
    traits: [],
  };
  s.dynamicTargets.push(primeStar);
  s.market[primeStar.player_id] = { clubPatience: 3, agentPatience: 3, blacklistWindow: null, signed: false, gone: false };
  assert.equal(E.startNegotiation(s, primeStar.player_id).ok, true);
  s.negotiation.field = "contract";
  s.negotiation.role = "常规主力";
  const starterWage = E.demandedWage(s, s.negotiation);
  s.negotiation.role = "轮换奇兵";
  const rotationWage = E.demandedWage(s, s.negotiation);
  assert(rotationWage > starterWage);
  s.negotiation.wage = starterWage;
  assert.equal(E.submitContractOffer(s).ok, false);
  s.negotiation.wage = rotationWage;
  assert.equal(E.negotiationMood(s).cls, "emerald");
  assert.equal(E.submitContractOffer(s).ok, true);
}

// 12. 买人端：T3 香饽饽识别与 AI 世界市场流动性验证（不死锁）
{
  const s = fresh("eng_man_red");
  s.round = 3;
  const bargain = {
    player_id: "test_t3_hot",
    source_uid: 9981003,
    name: "合同年高潜小妖",
    position: "中场",
    age: 21,
    ability: 76,
    true_ability: 76,
    potential: 86,
    contract_years: 1,
    asking_fee_m: 14,
  };
  assert.equal(E.isHotBargainTarget(s, bargain), true);

  // 运行自主 AI 市场，确保接入 demandScore + sellerTier 后 300 队仍保持健康流动性
  const movesBefore = (s.career.sim?.moves || []).length;
  E.autonomousMarket(s);
  const movesAfter = (s.career.sim?.moves || []).length;
  assert.ok(movesAfter > movesBefore, "AI 世界市场接入需求与分层后不应死锁（应有真实成交）");
}

// 同一个球员池交给后台，基准战力应与总监任职时一致。状态上下限与缺人损耗分别核算。
{
  const s = fresh();
  const side = E.matchSide(s, s.clubId, s.league, false);
  const active = E.computeSidePower(side);
  const other = fresh("esp_mad_white");
  const background = E.matchSide(other, s.clubId, s.league, false);
  assert(Math.abs(active.basePower - E.computeSidePower(background).basePower) <= 0.1);
  assert.equal(active.basePower, side.xiBase + side.benchBonus + side.coachAbility * 0.85);
  const form = E.freshClubForm();
  const high = E.computeSidePower({
    ...side, locker: 100, fit: 1, support: 100, form: { ...form, wins: 9, shock: 0.018 },
  }, { home: true, motivation: 1, points: 100 });
  assert.equal(high.softRate, 0.08);
  assert.equal(high.points, 2.5);
  assert(high.nearLimit);
  const low = E.computeSidePower({
    ...side, locker: 0, fit: 0, support: 0, wear: 0.5, posPenalty: -20,
    form: { ...form, losses: 9, shock: -0.022 }, resilience: 1.35,
  }, { home: true, motivation: -1, points: -100 });
  assert.equal(low.points, -2.5);
  assert.equal(low.softRate, -0.1);
  assert.equal(low.momentum, -0.045);
  assert.equal(low.posPenalty, -10);
  assert.equal(low.physical, low.basePower * 0.12);
  for (const [support, venue] of [[24, -0.008], [25, 0.01], [45, 0.03], [65, 0.038], [80, 0.05]]) {
    assert.equal(E.computeSidePower({ ...side, support }, { home: true }).venue, venue);
    assert.equal(E.computeSidePower({ ...side, support }, { home: true, neutral: true }).venue, 0);
    assert.equal(E.computeSidePower({ ...side, support }).venue, 0);
  }
  assert.equal(E.momentumRate({ ...form, wins: 5 }, 1), 0.022);
  assert.equal(E.momentumRate({ ...form, losses: 3 }, 0.5), -0.0125);
}

// 不写死胜率。交换实力差后两端期望应互换，进球长尾不能在六球被截断。
{
  const random = E.NEWGEN.stream("multiplicative");
  for (const gap of [0, 5, 10, 20, 30, 60]) {
    const [left, right] = E.expectedGoals(gap);
    const [reverse, opposite] = E.expectedGoals(-gap);
    assert(Math.abs(left - 1.32 * Math.exp(0.042 * gap)) < 1e-10);
    assert(Math.abs(right - reverse) < 1e-10 && Math.abs(left - opposite) < 1e-10);
    assert(right > 0 && Math.abs(left * right - 1.32 ** 2) < 1e-10);
    assert(Math.abs(E.expectedGoals(gap, 0.85)[0] - left * 0.85) < 1e-10);
    assert(Math.abs(E.expectedGoals(gap, 0.85)[1] - right * 0.85) < 1e-10);
  }
  assert(E.expectedGoals(60)[1] < 0.22);
  let goals = 0;
  let high = 0;
  let reds = 0;
  for (let i = 0; i < 30000; i++) {
    const { hg, ag, notes } = E.simulateScore(0, random);
    goals += hg + ag;
    high = Math.max(high, hg, ag);
    if (notes.some(text => text.includes("红牌"))) reds++;
  }
  assert(goals / 30000 > 2.55 && goals / 30000 < 2.75);
  assert(high > 6 && reds > 2400 && reds < 3000);
}

// 每次只改变一项真实特征，核对红牌、失误、神扑和临门表现的方向。
{
  const neutral = E.neutralIncidentSide;
  const rates = (changes, intensity = 1) => E.incidentRates({ ...neutral, ...changes }, intensity);
  const base = rates({});
  for (const risk of [rates({ wear: 0.09 }), rates({ locker: 30 }),
    rates({ resilience: 1.35 }), rates({}, 1.16)]) {
    assert(risk.red > base.red && risk.mistake > base.mistake);
  }
  assert.equal(rates({ gkAbility: 0 }).keeper, 0);
  assert(rates({ gkAbility: 90 }).keeper > rates({ gkAbility: 60 }).keeper);
  assert(rates({ sharpness: 40 }).misfire > base.misfire);
  assert(rates({ wear: 0.1 }).misfire > base.misfire);
  assert(rates({ resilience: 0.5 }).composure > base.composure);
  const saves = (gkAbility: number) => E.simulateScore(0, () => 0.11, false, true, true,
    { ...neutral, gkAbility }, neutral).notes.some(note => note.includes("主队门将"));
  assert(saves(90) && !saves(60));
  const empty = E.simulateScore(0, () => 0, true, false, false);
  assert.equal(empty.hg + empty.ag, 0);
  assert(!empty.notes.some(note => note.includes("绝杀")));
}

// 备战、战术和季末回归共用规则，主帅决定的阵型影响引援顺序。
{
  const s = fresh();
  s.director.tour = { prep: 10 };
  assert.equal(E.tourPreparation(s), 2);
  s.round = 8;
  assert.equal(E.tourPreparation(s), 0);
  assert.equal(E.offseasonLocker(88, 5, false), 81);
  assert.equal(E.offseasonLocker(48, 1, true), 59);
  const side = E.matchSide(s, s.clubId, s.league, false);
  const keeper = side.sel.slots.find(slot => slot.key === "GK");
  assert.equal(side.gkAbility, keeper.effectiveAbility);
  const tactics = ["传控渗透", "铁桶防反", "边路冲击", "高位逼抢", "铁桶防反"];
  for (let i = 1; i < tactics.length; i++) {
    const edge = (tactic, opponentTactic) =>
      E.computeSidePower({ ...side, fit: 0.5, tactic }, { opponentTactic }).tactics;
    assert.equal(edge(tactics[i], tactics[i - 1]), 0.025);
    assert.equal(edge(tactics[i - 1], tactics[i]), -0.025);
  }
  const missingKeeper = s.squad.filter(p => p.position !== "门将");
  assert.equal(E.recruitmentNeeds(missingKeeper, s)[0].position, "门将");
}

// 到期选帅同时考虑成绩、声望和现金。达标留任，未达标但没有合格候选人时续短约。
{
  const s = fresh();
  const id = "esp_mad_white";
  const club = E.worldClub(s, id);
  const original = club.coach.coach_id;
  club.coach.contract_years = 0;
  club.cash = 40;
  E.manageRival(s, id, 1, new Set(), false);
  assert.equal(club.coach.coach_id, original);
  assert.equal(club.coach.contract_years, 1);
  const occupied = new Set(E.CLUBS_DB.free_agent_coaches.map(c => c.coach_id));
  club.coach.contract_years = 0;
  E.manageRival(s, id, 2, occupied, false);
  assert.equal(club.coach.coach_id, original);
  assert.equal(club.cash, 40);
  club.coach.contract_years = 0;
  E.manageRival(s, id, 2, new Set(), false);
  assert.notEqual(club.coach.coach_id, original);
  assert(club.coach.ability >= 83);
  assert.equal(club.cash, 37);
}

// 同回合联赛后接杯赛，AI 继承个人负荷。补算签表只读，正式结算后再产生重点新闻。
{
  const s = fresh();
  s.round = 7;
  const ids = E.CLUBS_DB.clubs.filter(c => c.league === "西甲")
    .sort((a, b) => b.reputation - a.reputation).slice(0, 2).map(c => c.club_id);
  const prepare = (cup: boolean) => ids.map(id => {
    E.worldClub(s, id);
    return E.matchSide(s, id, "西甲", cup);
  });
  const [home, away] = prepare(false);
  assert(E.backgroundPreparation(s, home, true) <= 1.5);
  const match = E.playFixture(s, home, away, () => 0.08);
  assert(!home.form.highlight);
  match.finish();
  assert(home.form.highlight || away.form.highlight);
  const [host, guest] = prepare(true);
  assert(host.players.some(p => p.startsInRow === 1));
  const cup = E.playFixture(s, host, guest, () => 0.5, { kind: "ucl", rounds: [[], []] });
  cup.finish();
  const [next] = prepare(false);
  assert(next.roster.some(p => p.startsInRow === 2 && p.fitness < 100));
  assert(next.roster.some(p => p.idleGames >= 2 && p.sharpness < 100));
  assert(E.backgroundPreparation(s, next, false) >= -1);
  E.buildWorldBriefing(s);
  const brief = s.director.worldBrief.items.find(item => item.detail.includes("神扑"));
  assert(brief && s.world.facts.some(fact => fact.text.includes(brief.detail)));
  const count = s.world.facts.length;
  E.buildWorldBriefing(s);
  assert.equal(s.world.facts.length, count);
}

// 固定抽样次序，验证弱旅主场收缩时只放慢节奏，爆冷和支持度在终场入账。
{
  const s = fresh();
  s.round = 6;
  const opposition = E.CLUBS_DB.clubs.find(c => c.league === "英冠");
  E.worldClub(s, opposition.club_id);
  const home = E.matchSide(s, opposition.club_id, "英冠", true);
  const away = E.matchSide(s, s.clubId, s.league, true);
  home.club.fans = 60;
  home.form.wins = 2;
  home.xiBase = 55;
  home.coachAbility = 55;
  home.power = E.computeSidePower(home).power;
  const draws = [0.1, 0.9, 0.99999, 0];
  const match = E.playFixture(s, home, away, () => draws.shift() ?? 0.5, {
    kind: "domestic_cup", rounds: [],
  });
  const gap = match.left.power.power - match.right.power.power;
  assert(gap < -12 && match.hg - match.ag >= 3);
  assert.deepEqual(match.xg, E.expectedGoals(gap, 0.85));
  assert(match.notes.some(note => note.includes("爆冷")));
  assert.equal(home.form.upsetTurn, undefined);
  assert.equal(home.club.fans, 60);
  match.finish();
  assert.equal(home.form.upsetTurn, 6);
  assert.equal(home.club.fans, 63);
}

// 同赛段再赛、读档和下一赛段均不能把受伤日期顺延。
{
  const s = fresh();
  s.round = 9;
  const id = "esp_mad_white";
  const club = E.worldClub(s, id);
  const opponent = () => E.matchSide(s, s.clubId, s.league, true);
  const side = () => E.matchSide(s, id, "西甲", true);
  const first = side();
  const key = E.worldPersonKey(first.players[0]);
  const stage = { kind: "ucl", rounds: [[], []] };
  // 只让该队第一名出场球员触发伤病。
  const start = first.roster.findIndex(p => E.worldPersonKey(p) === key);
  const draws = Array(start).fill(0.5);
  let finished = false;
  draws.push(0);
  const injury = E.playFixture(s, first, opponent(), () => finished ? draws.shift() ?? 0.5 : 0.5, stage);
  finished = true;
  injury.finish();
  const deadline = club.loads[key][4];
  assert(deadline > s.round);
  const second = side();
  assert(!second.lineup.includes(key));
  E.playFixture(s, second, opponent(), () => 0.5, stage).finish();
  assert.equal(club.loads[key][4], deadline);
  const saved = JSON.parse(JSON.stringify(s));
  const remaining = () => E.matchSide(saved, id, "西甲", true).roster
    .find(p => E.worldPersonKey(p) === key).injuredRounds ?? 0;
  saved.round = deadline;
  assert.equal(remaining(), 1);
  saved.round++;
  assert.equal(remaining(), 0);
}

// 总监只控制战略。主帅关系决定执行权重，替补与连续首发分别影响脚感和健康。
{
  const s = fresh();
  const player = { ...s.squad[0], age: 20, position: "边锋", fitness: 69, startsInRow: 2 };
  const rested = { ...player, startsInRow: 0 };
  assert(E.fixtureLoad(player, "高位逼抢", 1) > E.fixtureLoad(rested, "高位逼抢", 1));
  assert(E.strainRisk(player, 1) > E.strainRisk(rested, 1));
  assert(E.strainRisk(player, 4) < E.strainRisk(player, 1));
  assert.equal(E.matchFitness({ fitness: 85, sharpness: 100 }), 1);
  assert.equal(E.matchFitness({ fitness: 54, sharpness: 50 }), 0.82 * 0.94);
  const weight = (rotation, relation, priority) => E.selectionWeights([player],
    { rotation, relation, power: 60 }, priority, true, false).get(player);
  assert(weight("均衡轮换", 80, "三线争冠") < weight("死操主力", 80, "三线争冠"));
  assert(weight("均衡轮换", 80, "杯赛锻炼新人") > weight("均衡轮换", 20, "杯赛锻炼新人"));
  assert(!E.setSportingPriority(s, "指定门将").ok);
  assert(E.setSportingPriority(s, "保护伤员").ok);
  assert.equal(E.rotationReport(s).priority, "保护伤员");
  s.round = 5;
  E.beginRound(s);
  const items = s.director.worldBrief.items;
  assert(items.length >= 2 && items.length <= 4);
  assert(items.filter((item) => item.tag === "欧陆头条").length <= 1);
  assert(s.squad.some((p) => p.sharpness < 100));
  assert(s.squad.some((p) => p.fitness < 100));
  assert(Object.values<any>(s.career.sim.clubs).some((c) => c.loads && c.form));
}

console.log("模拟经营、战力封顶、爆冷概率、轮换与世界简报回归通过");
