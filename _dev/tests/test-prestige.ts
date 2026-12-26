// v2.4 声望分层与生态匹配体系全量回归测试
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const sandbox = vm.createContext({ console });
vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], sandbox);
const E = sandbox.FD_ENGINE;
E.setRng(() => 0.35);

const cslClub = E.CLUBS_DB.clubs
  .filter((c) => c.league === "中超")
  .sort((a, b) => a.reputation - b.reputation)[0];
assert.ok(cslClub && cslClub.reputation < 5000, "应存在低声望中超俱乐部");

// 1. 俱乐部有效吸引力动态修正（欧冠 +280 / 功勋总监 +350 / 连冠 +300）
{
  const s = E.newGame(cslClub.club_id);
  const baseRep = E.effectiveClubRep(s);
  assert.equal(baseRep, cslClub.reputation);
  // 升入顶级欧洲联赛打欧冠 + 功勋总监 + 连冠
  s.league = "英超";
  s.cupRun = { name: "欧冠", isUCL: true, eliminated: false, nodes: [] };
  s.career.reputation = 90;
  s.career.titles = 2;
  assert.equal(E.effectiveClubRep(s), baseRep + 280 + 350 + 300);
}

// 2. 高声望球员不去低声望俱乐部（前置拦截，零资源损耗）+ 4 大例外
{
  const low = E.newGame(cslClub.club_id);
  low.round = 3;
  low.cash = 500;
  low.wageCap = 99999;
  const apBefore = low.ap;
  const patBefore = low.market.mkt_05.clubPatience;
  // Frenkie de Jong renown=7500 vs CSL ~3449-4200 -> 明确婉拒
  const refuse = E.startNegotiation(low, "mkt_05");
  assert.equal(refuse.ok, false);
  assert.match(refuse.message, /落差过大/);
  assert.equal(low.ap, apBefore);
  assert.equal(low.market.mkt_05.clubPatience, patBefore);
  assert.equal(low.negotiation, null);

  // 例外 ①：高龄老将豁免（≥32 岁每岁 +250）
  const clubRep = E.effectiveClubRep(low);
  const vetProbe = {
    player_id: "probe_vet",
    name: "老将测试",
    age: 35,
    ability: 79,
    potential: 79,
    renown: clubRep + 1300,
    tactic_tags: ["高位逼抢"],
  };
  assert.equal(E.transferWillingness(low, vetProbe).allowed, true);
  const primeProbe = { ...vetProbe, age: 26 };
  assert.equal(E.transferWillingness(low, primeProbe).allowed, false);

  // 例外 ②：超级经纪人好感 ≥2 斡旋（+350）
  const agIdx = E.agencyOf(primeProbe);
  const borderProbe = { ...primeProbe, renown: clubRep + 1100 };
  assert.equal(E.transferWillingness(low, borderProbe).allowed, false);
  low.career.director.agents[agIdx] = 2;
  const afterAgent = E.transferWillingness(low, borderProbe);
  assert.equal(afterAgent.allowed, true);
  assert.equal(afterAgent.tier, "caution");
  low.career.director.agents[agIdx] = 0;

  // 例外 ③：U23 纯租借练级豁免（+600，仅允许纯租借，禁止买断/永久报价）
  const loanStar = {
    player_id: "test_u23_loan",
    source_uid: 9990001,
    source_club_name: "测试豪门",
    name: "天才边锋",
    position: "边锋",
    age: 20,
    true_ability: 76,
    ability: 76,
    potential: 89,
    renown: clubRep + 1200,
    fair_value_m: 30,
    asking_fee_m: 30,
    desired_wage_k: 45,
    desired_role: "常规主力",
    club_patience: 3,
    agent_patience: 3,
    tactic_tags: ["高位逼抢"],
    traits: [],
  };
  low.dynamicTargets.push(loanStar);
  low.market[loanStar.player_id] = {
    clubPatience: 3,
    agentPatience: 3,
    blacklistWindow: null,
    signed: false,
    gone: false,
  };
  const lw = E.transferWillingness(low, loanStar);
  assert.equal(lw.loanOnly, true);
  assert.equal(E.startNegotiation(low, loanStar.player_id).ok, true);
  assert.equal(E.submitClubOffer(low).ok, false);
  assert.equal(E.signIncoming(low, "option").ok, false);
  assert.equal(E.signIncoming(low, "simple").ok, true);
  assert.ok(low.squad.some((p) => p.player_id === loanStar.player_id && p.incoming?.mode === "simple"));

  // 观望带（351–900）索薪上浮，承诺「绝对核心」+「解约金」可缓和
  const cautionStar = {
    ...loanStar,
    player_id: "test_caution_star",
    source_uid: 9990002,
    age: 26,
    renown: clubRep + 650,
  };
  low.dynamicTargets.push(cautionStar);
  low.market[cautionStar.player_id] = {
    clubPatience: 3,
    agentPatience: 3,
    blacklistWindow: null,
    signed: false,
    gone: false,
  };
  assert.equal(E.startNegotiation(low, cautionStar.player_id).ok, true);
  assert.equal(low.negotiation.willingness.tier, "caution");
  low.negotiation.role = "常规主力";
  low.negotiation.releaseClause = false;
  const wageNormal = E.demandedWage(low, low.negotiation);
  low.negotiation.role = "绝对核心";
  low.negotiation.releaseClause = true;
  const wagePersuaded = E.demandedWage(low, low.negotiation);
  assert.ok(wagePersuaded < wageNormal, "承诺核心地位与解约金应缓和观望带索薪");
  E.cancelNegotiation(low);
}

// 3. 球探模块：经纪人精准推荐（战术契合 + 名气舒适带）& 一线队球探默认过滤拒签球星
{
  for (const clubId of ["esp_mad_white", "ger_dor_yellow", cslClub.club_id]) {
    const s = E.newGame(clubId);
    s.round = 3;
    s.ap = 2;
    const band = E.agentComfortBand(s);
    assert.equal(E.callAgent(s, 0).ok, true);
    s.round = 4;
    s.ap = 2;
    const beforeInspected = new Set(s.director.inspected);
    const res = E.callAgent(s, 0);
    assert.equal(res.ok, true);
    const newlyInspected = s.director.inspected.filter((id) => !beforeInspected.has(id));
    if (newlyInspected.length) {
      const rec = E.getTargetDef(s, newlyInspected[0]);
      assert.ok(rec, "经纪人推荐球员应已注册");
      assert.equal(
        E.fitsSystem(rec, s.coach.tactic),
        true,
        `${s.clubName} 经纪人推荐 ${rec.name} 必须契合战术 ${s.coach.tactic}`,
      );
      const rVal = E.effectivePlayerRenown(rec);
      assert.ok(
        rVal <= band.maxRenown,
        `${s.clubName} 推荐 ${rec.name} 名气 ${rVal} 不得超过舒适带上限 ${band.maxRenown}`,
      );
      const isWonderkid = rec.age <= 21 && (rec.potential || rec.ability) >= 82;
      assert.ok(
        isWonderkid || rVal >= band.minRenown || rVal <= band.maxRenown,
        "名气应符合俱乐部舒适带或高潜妖人豁免",
      );
    }
  }

  // 低声望中超球探搜英超：默认 willingOnly=true 自动略过高声望拒签球星
  const lowScout = E.newGame(cslClub.club_id);
  lowScout.round = 3;
  assert.equal(E.seniorSearch(lowScout, { league: "英超" }).ok, true);
  lowScout.round = 4;
  E.beginRound(lowScout);
  const rep = lowScout.director.reports[0];
  assert.ok(rep.skippedRefuse > 0, "低声望球探搜英超应自动略过拒签球星");
  for (const id of rep.ids) {
    const t = E.getTargetDef(lowScout, id);
    const w = E.transferWillingness(lowScout, t);
    assert.ok(w.allowed || w.loanOnly, `推荐球探报告中不应出现完全拒签球员 ${t.name}`);
  }
}

// 4. AI 豪门按声望分层抢人：挂牌出售、截止日截胡/砸主力、免签
{
  // 4a. 挂牌低名气中超非妖人球员，绝不匹配 T1 顶级豪门买家
  const low = E.newGame(cslClub.club_id);
  low.round = 3;
  const lowPlayer = low.squad.find((p) => p.age >= 25 && E.effectivePlayerRenown(p) < 4800) || low.squad[0];
  lowPlayer.age = 27;
  lowPlayer.renown = 3600;
  lowPlayer.potential = 65;
  assert.equal(E.startListing(low, lowPlayer.player_id).ok, true);
  for (const o of low.listing.offers) {
    const buyerClub = E.CLUBS_DB.clubs.find((c) => c.display_name === o.buyer);
    if (buyerClub) {
      assert.ok(
        buyerClub.reputation < 7500,
        `普通低名气球员(${lowPlayer.renown})不应收到高声望豪门 ${buyerClub.display_name}(${buyerClub.reputation}) 报价`,
      );
    }
  }
  E.cancelListing(low);

  // 4b. 挂牌皇马顶级超巨，应由高声望俱乐部报价
  const rm = E.newGame("esp_mad_white");
  rm.round = 3;
  const superStar = rm.squad.slice().sort((a, b) => E.effectivePlayerRenown(b) - E.effectivePlayerRenown(a))[0];
  assert.equal(E.startListing(rm, superStar.player_id).ok, true);
  for (const o of rm.listing.offers) {
    const buyerClub = E.CLUBS_DB.clubs.find((c) => c.display_name === o.buyer);
    if (buyerClub) {
      assert.ok(
        buyerClub.reputation >= 7400,
        `顶级球星(${E.effectivePlayerRenown(superStar)})挂牌应由高声望俱乐部报价，实际为 ${buyerClub.display_name}(${buyerClub.reputation})`,
      );
    }
  }

  // 4c. 截止日截胡不再写死“切尔西/皇马”，且低声望低名气目标不被 T1 豪门截胡
  const lowDl = E.newGame(cslClub.club_id);
  lowDl.round = 4;
  // 清空高声望固定池，只保留低名气动态目标验证截胡匹配
  for (const id of Object.keys(lowDl.market)) lowDl.market[id].gone = true;
  const lowTarget = {
    player_id: "dl_low_test",
    source_uid: 9990009,
    source_club_name: "测试队",
    name: "本土中卫",
    position: "中卫",
    age: 26,
    true_ability: 64,
    ability: 64,
    potential: 66,
    renown: 3800,
    fair_value_m: 3,
    asking_fee_m: 3,
    desired_wage_k: 8,
    desired_role: "常规主力",
    club_patience: 3,
    agent_patience: 3,
    tactic_tags: ["高位逼抢"],
    traits: [],
  };
  lowDl.dynamicTargets.push(lowTarget);
  lowDl.market[lowTarget.player_id] = {
    clubPatience: 3,
    agentPatience: 3,
    blacklistWindow: null,
    signed: false,
    gone: false,
  };
  const board = E.generateDeadlineBoard(lowDl);
  const hijack = board.lines.find((l) => l.id === "hijack");
  assert.ok(hijack && !hijack.desc.includes("切尔西/皇马"), "截胡文案不应再硬编码切尔西/皇马");
  for (const rn of hijack.rivalClubs || []) {
    const rc = E.CLUBS_DB.clubs.find((c) => c.display_name === rn);
    if (rc) assert.ok(rc.reputation < 7500, `低名气目标不应被 T1 豪门 ${rn} 截胡`);
  }

  // 4d. T08 免签目标自带真实领跑对手且低声望俱乐部强签超巨免签会被拒签
  const bosLow = E.newGame(cslClub.club_id);
  bosLow.round = 8;
  bosLow.cash = 500;
  const targets = E.generateBosmanTargets(bosLow);
  assert.ok(targets.length > 0);
  for (const bt of targets) {
    assert.ok(bt.rivalClub && bt.rivalClub.length > 0, "免签目标应具象化领跑对手俱乐部");
    assert.equal(E.transferWillingness(bosLow, bt).allowed, true, "刷出的免签目标应在本队可接触范围内");
  }
  // 注入一名超巨免签目标验证硬拦截（不扣 AP）
  const bossSuper = {
    id: "bos_super_refuse",
    source_uid: 9990088,
    name: "超巨免签",
    position: "前锋",
    age: 26,
    ability: 92,
    potential: 94,
    renown: 9200,
    market_value_m: 120,
    wage_k: 250,
    signingBonusM: 12,
    rival: 1.2,
    rivalClub: "皇家马德里",
    tactic_tags: ["高位逼抢"],
    traits: [],
    signed: false,
  };
  bosLow.bosmanTargets.push(bossSuper);
  const ap0 = bosLow.ap;
  const bosRefuse = E.signBosmanTarget(bosLow, bossSuper.id);
  assert.equal(bosRefuse.ok, false);
  assert.equal(bosLow.ap, ap0, "免签声望拒签不得消耗 AP");
}

console.log("v2.4 声望分层、经纪人精准推荐与 AI 豪门分级抢人回归通过");
