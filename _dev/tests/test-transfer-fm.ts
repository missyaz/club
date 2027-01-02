// FM 式转会模块全量升级（P0 + P1 + P2）回归测试
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const context = vm.createContext({ console });
const internals = [
  "renderTransferTab",
  "renderNegotiationModal",
  "renderSellSetupModal",
  "renderLoanOutModal",
  "getApp:()=>App",
  "worldClub",
  "marketPerson",
  "competingBids",
  "openAuction",
  "activeAuction",
  "worldDealBlock",
  "marketDeal",
  "tickLoans",
  "closeIncoming",
];
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = {" + internals.join(",") + ",",
  ),
  context,
);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);

function fresh(club = "eng_man_red", round = 3) {
  const s = E.newGame(club);
  s.round = round;
  s.cash = 500;
  s.ffpMargin = 200;
  s.wageCap = 20000;
  s.coach.power = 0;
  s.staff.medical.level = 1;
  return s;
}

// 1. 分期付款总价递增（全款最低 < 2年分期 +8% < 3年分期 +16%）& 卖方现款折算与现金溢价
{
  const s = fresh();
  assert.ok(E.startNegotiation(s, "mkt_02").ok);
  E.setNegotiationField(s, "fixedFee", 40);
  E.setNegotiationField(s, "installmentYears", 0, true);
  const fullFee = s.negotiation.fixedFee;
  const fullVal = E.clubOfferValue(s, s.negotiation);
  // 切换 2 年 / 3 年分期（adjustPrice = true）：总价递增，且切回全款零漂移
  E.setNegotiationField(s, "installmentYears", 2, true);
  const twoYrFee = s.negotiation.fixedFee;
  const twoYrSameVal = E.clubOfferValue(s, s.negotiation);
  E.setNegotiationField(s, "installmentYears", 3, true);
  const threeYrFee = s.negotiation.fixedFee;
  const threeYrSameVal = E.clubOfferValue(s, s.negotiation);
  assert.equal(fullFee, 40);
  assert.equal(twoYrFee, 43.2, "2年分期应比全款多付 8%");
  assert.equal(threeYrFee, 46.4, "3年分期应比全款多付 16%（三年最贵）");
  assert.ok(fullFee < twoYrFee && twoYrFee < threeYrFee, "总价严格满足 全款 < 2年 < 3年");
  assert.equal(twoYrSameVal, 40);
  assert.equal(threeYrSameVal, 40);
  E.setNegotiationField(s, "installmentYears", 0, true);
  assert.equal(s.negotiation.fixedFee, 40, "切回全款应无损恢复最低价");
  // 同等名义总价 €40M 下，分期越长卖方折算越低
  E.setNegotiationField(s, "installmentYears", 2);
  const twoYrVal = E.clubOfferValue(s, s.negotiation);
  E.setNegotiationField(s, "installmentYears", 3);
  const threeYrVal = E.clubOfferValue(s, s.negotiation);
  assert.ok(fullVal > twoYrVal && twoYrVal > threeYrVal, "同总价下分期越长卖方折算越低");
  // 卖方缺钱（cash < 8）时全款现金享受 +6% 折算加成
  const sellerId = E.worldMember(s, E.marketPerson(E.getTargetDef(s, "mkt_02"))).ownerId;
  E.worldClub(s, sellerId).cash = 3;
  E.setNegotiationField(s, "installmentYears", 0);
  assert.equal(E.clubOfferValue(s, s.negotiation), 42.4);
  E.cancelNegotiation(s);
}

// 2. 卖方需求导向的球员互换估值 + 高名气核心拒绝被当添头塞给弱旅
{
  const s = fresh("esp_mad_white");
  const t = E.getTargetDef(s, "mkt_02"); // Monaco
  const sellerId = E.worldMember(s, E.marketPerson(t)).ownerId;
  const young = s.squad.find((p) => p.age <= 25 && p.role_promise !== "绝对核心") || s.squad[5];
  young.age = 22;
  young.market_value_m = 20;
  E.worldClub(s, sellerId).need = young.position;
  const needFit = E.swapFitInfo(s, young, t);
  assert.equal(needFit.allowed, true);
  assert.equal(needFit.rate, 0.95);
  assert.equal(needFit.value, 19);

  const vet = { ...young, player_id: "vet_swap", age: 33, wage_k: 180, market_value_m: 20 };
  const vetFit = E.swapFitInfo(s, vet, t);
  assert.equal(vetFit.rate, 0.55);
  assert.equal(vetFit.value, 11);

  // 超巨绝对核心拒绝被塞给低声望中超俱乐部
  const csl = E.CLUBS_DB.clubs.find((c) => c.league === "中超" && c.reputation < 5000);
  const superstar = s.squad.find((p) => p.role_promise === "绝对核心" && E.effectivePlayerRenown(p) >= 8500);
  const lowTarget = { player_id: "fake_low_t", sourceClub: csl.club_id };
  const refuseFit = E.swapFitInfo(s, superstar, lowTarget);
  assert.equal(refuseFit.allowed, false);
}

// 3. 通用属性去硬编码（非 mkt_05 违约金锁 & 非 mkt_04 冬窗清仓）+ 合同年限价格曲线
{
  const s = fresh("eng_man_red", 8);
  const customRelease = {
    player_id: "dyn_clause_star",
    source_uid: 9980001,
    source_club_name: "测试队",
    name: "违约金新星",
    position: "中场",
    age: 22,
    contract_years: 4,
    true_ability: 78,
    ability: 78,
    potential: 86,
    renown: 7200,
    fair_value_m: 30,
    asking_fee_m: 35,
    desired_wage_k: 60,
    desired_role: "常规主力",
    club_patience: 3,
    agent_patience: 3,
    tactic_tags: ["高位逼抢"],
    traits: [],
    releaseClauseLocked: true,
    winterClearance: true,
  };
  s.dynamicTargets.push(customRelease);
  s.market[customRelease.player_id] = {
    clubPatience: 3,
    agentPatience: 3,
    blacklistWindow: null,
    signed: false,
    gone: false,
  };
  assert.equal(E.isReleaseClauseTarget(customRelease), true);
  assert.equal(E.isWinterClearanceTarget(customRelease), true);
  assert.equal(E.effectiveAskingFee(s, customRelease), 22.8, "冬窗清仓词条按 65 折生效");
  assert.ok(E.startNegotiation(s, customRelease.player_id).ok);
  assert.equal(E.setNegotiationField(s, "installmentYears", 2).ok, false, "通用违约金锁禁用分期");
  assert.equal(E.signIncoming(s, "simple").ok, false, "通用违约金锁禁止改租");
  E.cancelNegotiation(s);

  const lastYear = { age: 27, ability: 80, potential: 80, contract_years: 1 };
  assert.equal(E.calcMarketValue(lastYear), Math.round(33 * 0.58 * 10) / 10);
  assert.equal(E.contractAskingFactor(s, lastYear), 1, "合同年已折价，不重复打折");
  assert.equal(E.contractAskingFactor(s, { contract_years: 4, age: 21 }), 1.22);
}

// 4. 动态窗口市场（按俱乐部声望刷挂牌与可租，且不污染 estimates）+ 自由球员市场 + 300 队直查
{
  const cslClub = E.CLUBS_DB.clubs
    .filter((c) => c.league === "中超")
    .sort((a, b) => a.reputation - b.reputation)[0];
  const s = fresh(cslClub.club_id, 3);
  const wm = E.refreshWindowMarket(s);
  assert.ok(wm && wm.listedIds.length >= 4, "低声望队也能动态刷出挂牌急售货架");
  assert.ok(wm.loanIds.length >= 3, "低声望队也能动态刷出可租借名单");
  assert.equal(Object.keys(s.director.estimates || {}).length, 0, "刷新货架不得污染球探初评");
  for (const id of wm.listedIds) {
    const t = E.getTargetDef(s, id);
    assert.ok(E.transferWillingness(s, t).allowed, `挂牌目标 ${t.name} 应愿意加盟本队`);
  }

  // 自由球员市场可在休窗期（T05）€0 转会费直接签约
  const offWindow = fresh("eng_man_red", 5);
  const frees = E.availableFreeAgents(offWindow);
  assert.ok(frees.length >= 20, "自由身市场应盘活真实自由球员库");
  const chosen = frees[0];
  assert.ok(E.startFreeAgentNegotiation(offWindow, chosen.freeId).ok);
  assert.equal(offWindow.negotiation.field, "contract");
  assert.equal(offWindow.negotiation.fixedFee, 0);
  E.setNegotiationField(offWindow, "wage", E.demandedWage(offWindow, offWindow.negotiation) + 5);
  const beforeCash = offWindow.cash;
  assert.ok(E.submitContractOffer(offWindow).ok);
  assert.ok(offWindow.squad.some((p) => p.name === chosen.name));
  assert.equal(offWindow.cash, Math.round((beforeCash - 1) * 10) / 10, "仅扣签字费，零转会费");

  // 300 队快速搜索与队内对比
  const hits = E.searchWorldPlayers(s, { league: "英超", contractYearOnly: true, limit: 10 });
  assert.ok(hits.length > 0 && hits.every((h) => h.player.contract_years === 1));
  // 只用公开区间重算排序和门槛，筛选不能替玩家精查或写入几百份报告。
  s.director.fog = true;
  const estimated = JSON.stringify(s.director.estimates);
  const query = { league: "英超", sortBy: "ability_desc", limit: 120 };
  const page = E.searchWorldPlayers(s, query);
  assert.ok(page.total > 100);
  assert.equal(page.hits.length, 100);
  const visible = page.hits.map(({ player }) => {
    const range = E.scoutPreview(s, player).ability.split("–").map(Number);
    return (range[0] + range.at(-1)) / 2;
  });
  assert.deepEqual(visible, visible.slice().sort((a, b) => b - a));
  const threshold = visible[8];
  const filtered = E.searchWorldPlayers(s, { ...query, minAbility: threshold });
  assert.equal(filtered.total, visible.filter((n) => n >= threshold).length);
  assert.equal(JSON.stringify(s.director.estimates), estimated);
  const cmp = E.compareWithSquad(s, E.getTargetDef(s, wm.listedIds[0]));
  assert.ok(cmp && cmp.regTag && cmp.regTag.label);
}

// 5. 前置摸底 + 买人双向还价 + 3 档解约金 + 3 档灵活租入 + 竞价 Last Call 反截胡
{
  const s = fresh();
  const inq = E.inquireTarget(s, "mkt_02");
  assert.ok(inq && inq.wageLo > 0 && inq.wageHi >= inq.wageLo && inq.stance);

  // 阶段一还价与一键采纳
  assert.ok(E.startNegotiation(s, "mkt_02").ok);
  E.setNegotiationField(s, "fixedFee", s.negotiation.lockedAskFee * 0.85);
  assert.equal(E.submitClubOffer(s).ok, false);
  assert.ok(s.negotiation.clubCounter && s.negotiation.clubCounter.fixedFee > 0, "卖方应给出具体还价");
  assert.ok(E.acceptCounterOffer(s).ok, "一键采纳卖方还价直接进入阶段二");
  assert.equal(s.negotiation.field, "contract");

  // 3 档解约金条款与阶段二经纪人还价
  E.setNegotiationField(s, "releaseClauseTier", "high");
  const wageHighRc = E.demandedWage(s, s.negotiation);
  E.setNegotiationField(s, "releaseClauseTier", "standard");
  const wageStdRc = E.demandedWage(s, s.negotiation);
  assert.ok(wageStdRc < wageHighRc, "标准解约金比高额解约金更能压低周薪");
  E.setNegotiationField(s, "releaseClauseTier", "ucl");
  E.setNegotiationField(s, "wage", E.demandedWage(s, s.negotiation) * 0.85);
  assert.equal(E.submitContractOffer(s).ok, false);
  assert.ok(s.negotiation.contractCounter && s.negotiation.contractCounter.wage > 0, "经纪人应给出还价草案");

  // 竞价 Last Call 反截胡（差距在 18% 内触发反截胡窗口，提薪后成功抢下）
  const t02 = E.getTargetDef(s, "mkt_02");
  const key = E.marketPerson(t02);
  let rivals = E.competingBids(s, t02);
  if (!rivals.length) {
    // 若本次未命中 30% 他队抢购概率，显式拉起对手竞价以验证 Last Call 反截胡机制
    delete s.career.sim.auctions[key];
    E.openAuction(s, t02, { forceRivals: true });
    rivals = E.competingBids(s, t02);
  }
  assert.ok(rivals.length > 0);
  const myWage = E.demandedWage(s, s.negotiation);
  const myOfferVal = E.clubOfferValue(s, s.negotiation);
  rivals[0].fee = Math.round(myOfferVal * 1.06 * 10) / 10;
  rivals[0].wage = Math.round(myWage * 1.14 * 10) / 10;
  rivals[0].role = s.negotiation.role;
  if (rivals[1]) E.worldClub(s, rivals[1].to).cash = 0;
  E.worldClub(s, rivals[0].to).cash = 300;
  E.worldClub(s, rivals[0].to).wageCap = 10000;
  E.setNegotiationField(s, "wage", myWage);
  const lcRes = E.submitContractOffer(s);
  assert.ok(lcRes.ok && s.negotiation.field === "last_call", "接近竞价应触发 Last Call 反截胡窗口");
  assert.ok(E.resolveLastCall(s, "match").ok, "提薪反截胡成功签下");
  const signed = s.squad.find((p) => E.worldPersonKey(p) === key);
  assert.ok(signed && signed.releaseClauseUclOnly === true);

  // 3 档灵活租入：省薪资帽档（60% 周薪）与 U23 零租费练级档（€0 租费，出场不足扣 -15 外交）
  const ls = fresh();
  const lwm = E.refreshWindowMarket(ls);
  const youthLoanId = lwm.loanIds.find((id) => {
    const t = E.getTargetDef(ls, id);
    return t && t.age <= 23 && E.transferWillingness(ls, t).allowed;
  });
  assert.ok(youthLoanId, "应存在可租借的 U23 高潜目标");
  assert.ok(E.startNegotiation(ls, youthLoanId).ok);
  const stdTerms = E.loanTerms(ls, "standard");
  const capTerms = E.loanTerms(ls, "cap_relief");
  const devTerms = E.loanTerms(ls, "develop");
  assert.ok(capTerms.wage < stdTerms.wage && capTerms.fee > stdTerms.fee);
  assert.equal(devTerms.fee, 0);
  assert.equal(devTerms.wage, Math.round(stdTerms.wage * 0.5 * 10) / 10);
  assert.equal(E.signIncoming(ls, "option", "develop").ok, false, "练级零租费仅允许纯租借");
  assert.ok(E.signIncoming(ls, "simple", "develop").ok);
  const loanedIn = ls.squad.find((p) => p.incoming?.tier === "develop");
  assert.ok(loanedIn);
  const parentClubName = loanedIn.source_club_name;
  const relBefore = ls.director.relations[parentClubName] || 0;
  E.closeIncoming(ls, 5);
  assert.equal(ls.director.relations[parentClubName], relBefore - 15, "零租费练级出场不足应扣减外交关系 -15");
}

// 6. T08 球探筛选合同年并加入免签暗战
{
  const s = fresh("eng_man_red", 7);
  assert.ok(E.seniorSearch(s, { contractYearOnly: true }).ok);
  s.round = 8;
  E.beginRound(s);
  const rep = s.director.reports[0];
  assert.ok(rep && rep.ids.length > 0);
  const tid = rep.ids[0];
  const t = E.getTargetDef(s, tid);
  assert.equal(t.contract_years, 1);
  const addBos = E.approachBosmanFromTarget(s, tid);
  assert.ok(addBos.ok, addBos.message);
  assert.ok(s.bosmanTargets.some((b) => b.id === addBos.id));
}

// 7. 卖人端全面升级：多球员转会状态、推销补贴周薪、定向还价（单家撤回不连累他家）、竞价战、透明拒签原因、主动求购、外租带买断、协商解约、二转提前套现
{
  const s = fresh();
  const [p0, p1, p2, p3] = s.squad.filter((p) => p.age <= 35).slice(-4);
  // 批量转会状态
  assert.ok(E.setTransferStatus(s, p0.player_id, "listed").ok);
  assert.ok(E.setTransferStatus(s, p1.player_id, "loan").ok);
  assert.ok(E.setTransferStatus(s, p2.player_id, "untouchable").ok);
  assert.equal(E.getTransferStatus(s, p0.player_id).status, "listed");
  assert.equal(E.getTransferStatus(s, p1.player_id).status, "loan");
  assert.equal(E.getTransferStatus(s, p2.player_id).status, "untouchable");

  // 主动求购生成 & 打开谈判桌
  const inc = E.generateIncomingOffers(s);
  assert.ok(inc.length >= 1, "开窗应生成主动求购/响应挂牌报价");
  const transferInc = inc.find((x) => x.type === "transfer");
  if (transferInc) {
    assert.ok(E.openIncomingOffer(s, transferInc.uid).ok);
    assert.ok(s.listing && s.listing.offers.length >= 1);
    E.cancelListing(s);
  }

  // TransferRoom 推销 + 补贴周薪 25% + 要求回购 + 竞价战 + 单家定向还价（谈崩只撤该家）
  p0.wage_k = 120;
  p0.market_value_m = 20;
  assert.ok(
    E.startListing(s, p0.player_id, {
      askingTier: "clearance",
      payMode: "any",
      wageSubsidyPct: 25,
      wantBuyback: true,
    }).ok,
  );
  assert.ok(s.listing.offers.length >= 2);
  assert.ok(s.listing.offers[0].subsidyCost > 0);
  assert.ok(s.listing.offers[0].buybackPrice > 0);

  // 发动竞价战
  E.triggerBiddingWar(s);
  assert.equal(s.listing.warTriggered, true);

  // 单家定向还价谈崩：仅该买家撤回，不触发 saleBlocked，其他报价可正常接受
  const active = s.listing.offers.filter((o) => !o.withdrawn && o.id !== "release");
  const firstOffer = active[0];
  assert.ok(E.startSellCounter(s, firstOffer.id).ok);
  E.setSellCounterField(s, "total", 120);
  E.setSellCounterField(s, "immediate", 120);
  E.submitSellCounter(s);
  if (s.listing.counter) E.submitSellCounter(s);
  assert.equal(firstOffer.withdrawn, true, "单家谈崩仅撤回该报价");
  assert.ok(!s.saleBlocked[p0.player_id], "单家谈崩不再全窗拉黑球员");
  E.cancelListing(s);

  // 透明因果拒签测试：确认 refusal 包含明确 detail，且对症 negotiateExit 成交
  assert.ok(E.startListing(s, p3.player_id).ok);
  const stOffer = s.listing.offers.find((o) => o.kind === "structured");
  stOffer.chance = 0; // 必触发拒签
  const refRes = E.acceptListing(s, stOffer.id);
  assert.equal(refRes.ok, false);
  assert.ok(s.listing.refusal && s.listing.refusal.detail && s.listing.refusal.detail.length > 8);
  assert.ok(E.negotiateExit(s, s.listing.refusal.reason).ok);
  assert.ok(!s.squad.some((p) => p.player_id === p3.player_id));

  // 外租多方案选择（含强制买断）& 季末买断入账
  p1.age = 28; // 验证 25 岁以上同样可外租清薪！
  const loanOffers = E.getLoanOutOffers(s, p1.player_id);
  assert.ok(loanOffers.length >= 2, "外租应提供多家可选方案");
  const reqLoan = loanOffers.find((o) => o.buyoutMode === "required") || loanOffers[0];
  assert.ok(E.loanOutPlayer(s, p1.player_id, reqLoan).ok);
  assert.equal(s.loanedPlayers[0].loan.club, reqLoan.club);
  if (reqLoan.buyoutMode === "required") {
    const recBefore = s.receivables.length;
    E.tickLoans(s);
    assert.equal(s.loanedPlayers.length, 0);
    assert.ok(s.receivables.length > recBefore, "外租强制买断应在季末生成应收账款");
  }

  // 一线队协商解约（释放工资并进入自由球员池）
  const wageBeforeTerm = E.totalWage(s);
  const cashBeforeTerm = s.cash;
  const tq = E.terminationQuote(s, p2);
  assert.ok(tq.ok && tq.fee > 0);
  assert.ok(E.terminatePlayerContract(s, p2.player_id).ok);
  assert.ok(!s.squad.some((p) => p.player_id === p2.player_id));
  assert.equal(E.totalWage(s), Math.round((wageBeforeTerm - p2.wage_k) * 10) / 10);
  assert.equal(s.cash, Math.round((cashBeforeTerm - tq.fee) * 10) / 10);
  assert.ok(E.availableFreeAgents(s).some((f) => f.name === p2.name), "解约球员应进入自由身池");

  // 二转分成条款主动折现变现
  const soldTarget = s.squad.find((p) => p.age <= 25 && !p.incoming);
  assert.ok(E.startListing(s, soldTarget.player_id, { payMode: "sellon", wantBuyback: true }).ok);
  const soOffer = s.listing.offers.find((o) => o.kind === "sellon");
  assert.ok(E.acceptListing(s, soOffer.id).ok);
  const formerP = s.world.former.find((x) => x.player_id === soldTarget.player_id);
  assert.ok(formerP && formerP.resale && formerP.resale.share > 0);
  const cashoutVal = E.sellOnCashoutValue(s, formerP);
  assert.ok(cashoutVal >= 1);
  const c0 = s.cash;
  assert.ok(E.cashoutSellOnClause(s, formerP.player_id).ok);
  assert.equal(s.cash, Math.round((c0 + cashoutVal) * 10) / 10);
  assert.equal(formerP.resale, undefined);

  // 回归修复：主动求购还价改全款超过买方现款上限时，不得虚假「还价达成」导致接受时报「首付款超出预算」；且已打开报价不重复显示、拒后清空队列
  const bs = fresh("eng_man_red", 3);
  const star = bs.squad.find((p) => !p.incoming && p.age <= 30 && p.market_value_m >= 25) || bs.squad[2];
  const juve = E.CLUBS_DB.clubs.find((c) => c.display_name === "尤文图斯");
  assert.ok(juve);
  E.worldClub(bs, juve.club_id).cash = 65;
  E.worldClub(bs, juve.club_id).wageCap = 10000;
  bs.director.incomingOffers = [
    {
      uid: "inc_repro_juve",
      window: "1-summer",
      type: "transfer",
      playerId: star.player_id,
      playerName: star.name,
      position: star.position,
      age: star.age,
      buyer: juve.display_name,
      clubId: juve.club_id,
      tag: "主动求购主力",
      kind: "structured",
      total: 91.5,
      immediate: 54.9,
      desc: "尤文图斯 正式报价 €91.5M（首付 €54.9M + 下季尾款）",
    },
  ];
  assert.ok(E.openIncomingOffer(bs, "inc_repro_juve").ok);
  const AppRef = E.getApp();
  AppRef.state = bs;
  AppRef.transferSub = "listed";
  const listedHtml = E.renderTransferTab(bs);
  assert.ok(!listedHtml.includes("收到其他俱乐部主动报价"), "已打开进入谈判桌的主动报价不应重复显示在上方队列");
  assert.match(listedHtml, /报价与租借 \(1\)/, "同一报价不应重复计数为 2");

  const juveOffer = bs.listing.offers[0];
  assert.ok(E.startSellCounter(bs, juveOffer.id).ok);
  assert.equal(bs.listing.counter.buyerCash, 65);
  E.setSellCounterField(bs, "total", 91.5);
  E.setSellCounterField(bs, "immediate", 91.5);
  const overCashRes = E.submitSellCounter(bs);
  assert.equal(overCashRes.ok, false, "超过买方现款上限的全款还价不能虚假达成");
  assert.ok(bs.listing.counter.buyerCounter, "应回抛符合买方现款上限的分期让步方案");
  assert.equal(bs.listing.counter.buyerCounter.immediate, 65);
  assert.ok(E.acceptSellCounter(bs).ok);
  assert.equal(juveOffer.immediate, 65);
  assert.equal(juveOffer.total, 91.5);
  // 强制跳过球员拒签随机性以验证买方预算校验 100% 放行成交
  juveOffer.chance = 1;
  const sellOk = E.acceptListing(bs, juveOffer.id);
  assert.ok(sellOk.ok, "采纳分期让步后点击接受必须直接成交，不报首付款超出预算: " + sellOk.message);
  assert.equal(bs.director.incomingOffers.length, 0);

  // 回归修复：拒绝/撤回已打开的主动求购必须同步移出待处置队列
  const bs2 = fresh("eng_man_red", 3);
  const star2 = bs2.squad.find((p) => !p.incoming && p.age <= 30) || bs2.squad[2];
  E.worldClub(bs2, juve.club_id).cash = 80;
  E.worldClub(bs2, juve.club_id).wageCap = 10000;
  bs2.director.incomingOffers = [
    {
      uid: "inc_repro_refuse",
      window: "1-summer",
      type: "transfer",
      playerId: star2.player_id,
      playerName: star2.name,
      position: star2.position,
      age: star2.age,
      buyer: juve.display_name,
      clubId: juve.club_id,
      tag: "主动求购主力",
      kind: "cash",
      total: 40,
      immediate: 40,
      desc: "尤文图斯 正式报价 €40M",
    },
  ];
  assert.ok(E.openIncomingOffer(bs2, "inc_repro_refuse").ok);
  assert.ok(E.refuseBid(bs2, bs2.listing.offers[0].id).ok);
  assert.equal(bs2.director.incomingOffers.length, 0, "拒绝谈判桌中的主动报价后应同步移出队列");
}

// 8. Web H5 渲染冒烟校验（3 个转会子页 + 4 货架 + 谈判/推销/外租弹窗）
{
  const s = fresh();
  E.refreshWindowMarket(s);
  E.generateIncomingOffers(s);
  const App = E.getApp();
  App.state = s;
  for (const sub of ["squad", "market", "listed"]) {
    App.transferSub = sub;
    if (sub === "market") {
      for (const sh of ["all", "listed", "loan", "free", "search"]) {
        App.marketShelf = sh;
        const htmlOut = E.renderTransferTab(s);
        assert.ok(htmlOut && htmlOut.length > 200);
      }
    } else {
      const htmlOut = E.renderTransferTab(s);
      assert.ok(htmlOut && htmlOut.length > 200);
    }
  }
  App.sellModalPid = s.squad[0].player_id;
  assert.match(E.renderSellSetupModal(s), /TransferRoom/);
  App.loanModalPid = s.squad[0].player_id;
  assert.match(E.renderLoanOutModal(s), /选择外租方案/);

  // 市场卡片直接提供「纯租借」入口，点击直达谈判室租借引进页并首屏显示「确认纯租借」
  App.transferSub = "market";
  App.marketShelf = "all";
  assert.match(E.renderTransferTab(s), /data-act="start-loan-buy"/, "市场列表应直接显示纯租借按钮");
  const sampleLoanId = s.director.windowMarket.loanIds[0];
  assert.ok(E.startNegotiation(s, sampleLoanId, { initialTab: "loan" }).ok);
  assert.equal(s.negotiation.dealTab, "loan");
  const loanModalHtml = E.renderNegotiationModal(s);
  assert.match(loanModalHtml, /确认纯租借/, "租借切页应首屏直接展示确认纯租借按钮");
  assert.match(loanModalHtml, /经纪人摸底/);

  // 9. 多组并行谈判（同时开展 2 组买人 + 1 组续约 + 2 组卖人，挂起保留进度、无损切换）
  assert.ok(E.setNegotiationField(s, "dealTab", "buy").ok);
  E.setNegotiationField(s, "fixedFee", s.negotiation.lockedAskFee + 5);
  assert.ok(E.submitClubOffer(s).ok, "目标1进入阶段二个人条款");
  assert.equal(s.negotiation.field, "contract");

  // 直接开启第二个买人目标 + 队内续约 + 2 组卖人，全部并行保留
  assert.ok(E.startNegotiation(s, "mkt_03").ok, "可直接新开第二组买人谈判（自动挂起第一组）");
  assert.ok(E.startRenewal(s, s.squad[0].player_id).ok, "可并行开启队内续约谈判");
  assert.ok(E.startListing(s, s.squad[1].player_id).ok, "谈判买人/续约期间可同时开启出售挂牌");
  assert.ok(E.startListing(s, s.squad[2].player_id).ok, "可同时挂起并开展多组出售谈判");
  assert.equal(E.allActiveNegotiations(s).length, 3, "应同时存在 3 组买人/续约并行谈判");
  assert.equal(E.allActiveListings(s).length, 2, "应同时存在 2 组出售并行谈判");

  // 挂起当前谈判后关闭弹窗，不丢失进度也不标记竞价退出，转会页显示并行谈判槽位
  assert.ok(E.suspendNegotiation(s).ok);
  assert.equal(s.negotiation, null);
  assert.equal(E.allActiveNegotiations(s).length, 3);
  assert.match(E.renderTransferTab(s), /正在并行谈判（3 \/ 6 组）/);

  // 切回目标1，阶段二合同状态完好保留，模态框顶部显示多组切换条
  assert.ok(E.resumeNegotiation(s, "buy:" + sampleLoanId).ok);
  assert.equal(s.negotiation.field, "contract", "切回挂起的谈判应完整保留阶段二进度");
  assert.match(E.renderNegotiationModal(s), /3 组并行/);
  assert.ok(E.resumeListing(s, s.squad[1].player_id).ok);
  assert.equal(s.listing.playerId, s.squad[1].player_id);
}

// 10. 可租借名单与租借引进规则：严禁世界超巨(S)/洲际球星(A)/欧战主力(B)，以年轻高潜力小孩为主 + 母队闲置即战力
{
  const cslClub = E.CLUBS_DB.clubs
    .filter((c) => c.league === "中超")
    .sort((a, b) => a.reputation - b.reputation)[0];
  for (const clubId of ["esp_mad_white", "eng_man_red", "eng_south_gulls", cslClub.club_id]) {
    const s = fresh(clubId, 3);
    const wm = E.refreshWindowMarket(s);
    assert.ok(wm.loanIds.length >= 5, `${s.clubName} 可租名单应刷出足够人选`);
    let youthCount = 0;
    let surplusCount = 0;
    for (const id of wm.loanIds) {
      const t = E.getTargetDef(s, id);
      const rm = E.playerRenownMeta(t);
      assert.ok(
        rm.tier !== "S" && rm.tier !== "A" && rm.tier !== "B",
        `${s.clubName} 可租借名单不得包含世界超巨/洲际球星/欧战主力: ${t.name}(${rm.tier}:${rm.label})`,
      );
      assert.notEqual(t.desired_role, "绝对核心", `${t.name} 不应为母队绝对核心`);
      assert.equal(E.canLoanInTarget(t), true);
      if (t.loanKind === "youth") {
        youthCount++;
        assert.ok(t.age <= 22 && t.potential > t.true_ability, `练级小将 ${t.name} 应为年轻高潜`);
      } else if (t.loanKind === "surplus") {
        surplusCount++;
        assert.ok(t.age >= 23, `闲置即战力 ${t.name} 应为成熟即战力`);
      }
    }
    assert.ok(youthCount > surplusCount, `${s.clubName} 可租名单应以年轻高潜力小孩为主 (${youthCount} vs ${surplusCount})`);
    assert.ok(surplusCount >= 1, `${s.clubName} 可租名单应包含母队用不上的即战力`);
  }

  // 世界超巨（S）、洲际球星（A）与欧战主力（B）全面禁止租借引进（含 U23 豁免、谈判改租与界面按钮）
  const rm = fresh("esp_mad_white", 3);
  for (const [tid, expectedTier] of [
    ["mkt_03", "A"],
    ["mkt_01", "B"],
    ["mkt_02", "B"],
  ] as const) {
    const star = E.getTargetDef(rm, tid);
    assert.equal(E.playerRenownMeta(star).tier, expectedTier);
    assert.equal(E.isLoanBlockedStar(star), true);
    assert.equal(E.canLoanInTarget(star), false);
    assert.ok(E.startNegotiation(rm, tid, { initialTab: "loan" }).ok);
    assert.equal(rm.negotiation.dealTab, "buy", `${star.name}(${expectedTier}) 不得进入租借引进页签`);
    assert.equal(E.negotiationView(rm).canLoan, false);
    const blockRes = E.signIncoming(rm, "simple");
    assert.equal(blockRes.ok, false);
    assert.match(blockRes.message, /世界超巨、洲际球星与欧战主力不开放外租/);
    E.cancelNegotiation(rm);
  }

  // U23 洲际球星/欧战主力不得获得 loanOnly 纯租借豁免
  const mid = fresh("eng_south_gulls", 3);
  for (const rVal of [7600, 6500]) {
    const youngStar = {
      player_id: "test_u22_blocked_" + rVal,
      name: "U22高声望球星",
      age: 21,
      ability: 78,
      potential: 90,
      renown: rVal,
      tactic_tags: ["传控渗透"],
    };
    assert.equal(E.transferWillingness(mid, youngStar).loanOnly, false);
  }

  // H5 可租名单页签展示分类标签，且不含任何世界超巨/洲际球星/欧战主力徽章
  E.refreshWindowMarket(rm);
  const App = E.getApp();
  App.state = rm;
  App.transferSub = "market";
  App.marketShelf = "loan";
  const loanShelfHtml = E.renderTransferTab(rm);
  assert.match(loanShelfHtml, /可租 · 高潜练级/);
  assert.match(loanShelfHtml, /可租 · 闲置即战力/);
  assert.ok(!loanShelfHtml.includes("世界超巨"), "可租名单页面不得出现世界超巨");
  assert.ok(!loanShelfHtml.includes("洲际球星"), "可租名单页面不得出现洲际球星");
  assert.ok(!loanShelfHtml.includes("欧战主力"), "可租名单页面不得出现欧战主力");
}

// 11. 现实转会锁：刚转会球员同窗禁二次转会（可外租），同窗禁连线转会（含 AI 间/回购/300队直查/界面状态）
{
  const s = fresh("eng_man_red", 3);
  E.refreshWindowMarket(s);
  // 11a. 玩家刚永久签入的新援：同窗不可出售/挂牌出售/互换/截止日出售，但可直接外租或标记挂牌外租
  assert.ok(E.startNegotiation(s, "mkt_02").ok);
  E.setNegotiationField(s, "fixedFee", s.negotiation.lockedAskFee + 5);
  assert.ok(E.submitClubOffer(s).ok);
  E.setNegotiationField(s, "wage", E.demandedWage(s, s.negotiation) + 10);
  assert.ok(E.submitContractOffer(s).ok);
  const newPlayer = s.squad.find((p) => p.player_id === "mkt_02");
  assert.ok(newPlayer);
  assert.equal(E.isSameWindowTransferred(s, newPlayer), true);
  assert.equal(E.startListing(s, newPlayer.player_id).ok, false);
  assert.equal(E.setTransferStatus(s, newPlayer.player_id, "listed").ok, false);
  assert.equal(E.setTransferStatus(s, newPlayer.player_id, "loan").ok, true);
  assert.ok(!E.swapCandidates(s).some((p) => p.player_id === newPlayer.player_id));
  assert.equal(E.canLoanOut(s, newPlayer).ok, true);
  // H5 一线队界面展示「本窗新援」「同窗禁售」并保留「外租」按钮
  const App = E.getApp();
  App.state = s;
  App.transferSub = "squad";
  const squadHtml = E.renderTransferTab(s);
  assert.match(squadHtml, /本窗新援/);
  assert.match(squadHtml, /同窗禁售/);
  assert.match(squadHtml, new RegExp(`data-act="open-loan-modal" data-id="${newPlayer.player_id}"`));
  // 同窗可直接执行外租
  assert.ok(E.loanOutPlayer(s, newPlayer.player_id).ok, "刚转会加盟的新援允许同窗直接外租");

  // 11b. 刚卖出的球员禁止在同窗发生连线转会（既不能被 AI 二次转卖，也不能被玩家永久买回；仅 C/D 级允许同窗纯租借）
  const s2 = fresh("eng_man_red", 3);
  const sellerP = s2.squad.find((p) => !p.incoming && E.canLoanInTarget(p));
  assert.ok(sellerP);
  const pKey = E.worldPersonKey(sellerP);
  assert.ok(E.startListing(s2, sellerP.player_id).ok);
  assert.ok(E.acceptListing(s2, "cash").ok);
  assert.equal(E.isWindowTransferred(s2, pKey), true);
  const newOwnerId = E.worldMember(s2, pKey).ownerId;
  // AI-to-AI 同窗连线转会同样被 worldDealBlock 拦截
  const thirdClub = E.CLUBS_DB.clubs.find(
    (c) => c.club_id !== s2.clubId && c.club_id !== newOwnerId,
  );
  E.worldClub(s2, thirdClub.club_id).cash = 500;
  E.worldClub(s2, thirdClub.club_id).wageCap = 20000;
  const chainDeal = E.marketDeal(
    s2,
    E.worldMember(s2, pKey).player,
    newOwnerId,
    thirdClub.club_id,
    10,
    10,
    sellerP.wage_k,
    3,
    sellerP.role_promise,
  );
  assert.match(
    E.worldDealBlock(s2, chainDeal),
    /同窗禁止连线转会/,
    "同一转会窗内 AI 俱乐部之间亦不可对同一球员连线转会",
  );
  // 300 队直查应标记「本窗已转会」
  const hits = E.searchWorldPlayers(s2, { keyword: sellerP.name, limit: 10 });
  const hit = hits.find((h) => h.key === pKey);
  assert.ok(hit && hit.windowTransferred === true, "300队直查应标记本窗已转会");
  // 同窗再次从新东家询价：永久报价与带买断租借均禁止，仅可纯租借
  const appRes = E.approachPlayer(s2, newOwnerId, pKey);
  if (appRes.ok) {
    const tid = decodeURIComponent(appRes.page.split(":")[2]);
    assert.ok(E.startNegotiation(s2, tid).ok);
    assert.equal(s2.negotiation.sameWindowLoanOnly, true);
    assert.equal(s2.negotiation.dealTab, "loan");
    assert.equal(E.submitClubOffer(s2).ok, false, "同窗已转会球员严禁再次永久报价（禁连线转会）");
    assert.equal(E.signIncoming(s2, "option").ok, false, "同窗已转会球员禁止带买断租借");
    assert.equal(E.signIncoming(s2, "simple").ok, true, "同窗已转会且非超巨/洲际球星允许纯租借");
  }

  // 11c. 跨入冬窗（T08，新转会窗）后，永久转会锁自动解除
  const s3 = fresh("eng_man_red", 3);
  const sell2 = s3.squad.find((p) => !p.incoming && p.age <= 30);
  const pKey2 = E.worldPersonKey(sell2);
  assert.ok(E.startListing(s3, sell2.player_id).ok);
  assert.ok(E.acceptListing(s3, "cash").ok);
  assert.equal(E.isWindowTransferred(s3, pKey2), true);
  s3.round = 8; // 冬窗
  assert.equal(E.isWindowTransferred(s3, pKey2), false, "进入新转会窗后同窗锁应自动解除");
}

console.log("FM 式转会模块全量升级（动态货架/自由身/双向还价/反截胡/定向卖人/竞价战/清人三件套）回归通过");
