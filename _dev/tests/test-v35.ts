// 验证 v3.5 三线权谋深化：多边对手轮换（超级经纪人寡头 + 董事会空降顾问）、转会军令状豪赌与跨季持久黑料、媒体情报战与烟雾弹。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const env = vm.createContext({ console });
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(script, env);
const E = env.FD_ENGINE;

function fresh() {
  E.setRng(() => 0.15);
  return E.newGame("eng_man_red");
}

// 1. 多边对手轮换：S2+ 董事会空降顾问、联帅抗顾问、把柄掀翻与高星数据驱逐
{
  const s = fresh();
  assert.equal(E.activeAdversary(s).kind, "coach");

  // S1 不自动触发空降顾问
  s.round = 5;
  s.coach.relation = 72;
  s.coach.power = 35;
  assert.equal(E.spawnBoardEnvoy(s, false), null);

  // S2 将帅稳定时可触发空降顾问
  s.season = 2;
  const env1 = E.spawnBoardEnvoy(s, true);
  assert.ok(env1 && env1.active);
  assert.equal(E.activeAdversary(s).kind, "board_envoy");

  // 关系不足 60 时联帅抗顾问被拒
  s.coach.relation = 58;
  s.ap = 2;
  const failRally = E.apRallyCoachVsEnvoy(s);
  assert.equal(failRally.ok, false);

  // 空降顾问推进回合应侵蚀董事会信任（-2）并在 clout >= 60 时拉偏席位
  env1.clout = 58;
  env1.lastTickTurn = 0;
  const tBeforeTick = s.trust;
  E.tickBoardEnvoy(s);
  assert.equal(s.trust, tBeforeTick - 2);
  assert.ok(env1.biasedSeat);

  // 关系达标时联帅重创顾问影响力并拉回体育元老票仓
  s.coach.relation = 76;
  const beforeClout = env1.clout;
  const rally1 = E.apRallyCoachVsEnvoy(s);
  assert.equal(rally1.ok, true);
  assert.ok(env1.clout < beforeClout);
  assert.ok((E.ensureRival(s).seatBias.elder || 0) >= 1);

  // 第二次联帅彻底逼退顾问并清除残留席位偏转
  const rally2 = E.apRallyCoachVsEnvoy(s);
  assert.equal(rally2.ok, true);
  assert.equal(rally2.ousted, true);
  assert.equal(env1.active, false);
  assert.equal(env1.biasedSeat, undefined);

  // 亮把柄 0 AP 直接驱逐空降顾问
  const s2 = fresh();
  s2.season = 2;
  s2.round = 6;
  s2.ap = 0;
  const env2 = E.spawnBoardEnvoy(s2, true);
  assert.ok(env2 && env2.active);
  env2.clout = 62;
  const seatsBefore = E.previewBoardSeats(s2);
  assert.ok(seatsBefore.find((x) => x.id === "owner").note.includes("空降顾问"));
  E.grantLeverage(s2, "dirt_kickback");
  const trustBefore = s2.trust;
  const exposeDirt = E.apExposeBoardEnvoy(s2, "dirt");
  assert.equal(exposeDirt.ok, true);
  assert.equal(exposeDirt.ousted, true);
  assert.equal(env2.active, false);
  assert.ok(s2.trust > trustBefore);

  // 高星数据驱逐需要 Lv.2+ CFO 或首席球探，高 clout 时也能当场彻底移除并清除偏转
  const s3 = fresh();
  s3.season = 2;
  s3.round = 6;
  s3.ap = 2;
  s3.staff.cfo.level = 1;
  s3.staff.chief_scout.level = 1;
  const env3 = E.spawnBoardEnvoy(s3, true);
  env3.clout = 72;
  env3.biasedSeat = "owner";
  E.ensureRival(s3).seatBias.owner = -1;
  assert.equal(E.apExposeBoardEnvoy(s3, "audit").ok, false);
  s3.staff.cfo.level = 2;
  const auditRes = E.apExposeBoardEnvoy(s3, "audit");
  assert.equal(auditRes.ok, true);
  assert.equal(auditRes.ousted, true);
  assert.equal(env3.active, false);
  assert.equal(E.ensureRival(s3).seatBias.owner, 0);
}

// 2. 超级经纪人阵营：势力盘点、王牌打包搭售、同门施压与三路处置
{
  const s = fresh();
  s.round = 3; // 夏窗开放
  const inf = E.agencySquadInfluence(s);
  assert.equal(inf.length, 3);
  assert.ok(inf.some((x) => x.squadCount > 0));

  // 找到有可用王牌目标的经纪公司发起打包
  let pkgIdx = -1;
  for (let i = 0; i < 3; i++) {
    if (E.offerAgentPackage(s, i).ok) {
      pkgIdx = i;
      break;
    }
  }
  assert.ok(pkgIdx >= 0, "夏窗应至少有 1 家经纪公司可提供王牌打包");
  const preview = E.offerAgentPackage(s, pkgIdx);
  const squadBefore = s.squad.length;
  const favorBefore = s.career.director.agents[pkgIdx];
  const acc = E.acceptAgentPackage(s, pkgIdx);
  assert.equal(acc.ok, true);
  assert.equal(s.squad.length, squadBefore + 1);
  assert.equal(s.career.director.agents[pkgIdx], favorBefore + 1);
  assert.equal(E.tappedDiscountFor(s, { player_id: preview.starId }), 0.25);
  assert.equal(E.tappedWillingnessBonus(s, { player_id: preview.starId }), 500);
  // 同窗同经纪公司不可重复打包
  assert.equal(E.acceptAgentPackage(s, pkgIdx).ok, false);

  // 转会禁令期间禁止打包且不得泄漏搭售水货进阵容
  const sBan = fresh();
  sBan.round = 3;
  sBan.director.ban = E.currentWindowKey(sBan);
  const lenBanBefore = sBan.squad.length;
  assert.equal(E.acceptAgentPackage(sBan, pkgIdx).ok, false);
  assert.equal(sBan.squad.length, lenBanBefore);

  // 超级经纪人同门逼宫与三路处置
  const s2 = fresh();
  s2.season = 2;
  s2.round = 4;
  s2.career.director.agents = [0, 0, 0];
  const v2 = E.ensureV35(s2);
  v2.agentSnubs = [1, 1, 1];
  const ult = E.tickSuperAgentPressure(s2);
  assert.ok(ult && ult.active);
  assert.equal(E.activeAdversary(s2).kind, "super_agent");

  // 亮把柄 0 成本反杀
  E.grantLeverage(s2, "dirt_fake_bid");
  const cashBefore = s2.cash;
  const repBefore = s2.career.reputation;
  const resDirt = E.resolveAgentUltimatum(s2, "dirt");
  assert.equal(resDirt.ok, true);
  assert.equal(s2.cash, cashBefore);
  assert.equal(s2.career.reputation, repBefore + 2);
  assert.equal(v2.agentUltimatum.active, false);

  // 付钱安抚 & 强硬回绝
  v2.agentUltimatum = {
    id: "test_ult",
    agencyIndex: 0,
    agencyName: "北岸体育",
    boss: "若热·门多萨",
    playerNames: ["测试球星"],
    createdTurn: 999,
    active: true,
    summary: "测试施压",
  };
  s2.cash = 10;
  const resPay = E.resolveAgentUltimatum(s2, "pay");
  assert.equal(resPay.ok, true);
  assert.equal(s2.cash, 7);

  v2.agentUltimatum.active = true;
  const lockBefore = s2.lockerRoom;
  const resDefy = E.resolveAgentUltimatum(s2, "defy");
  assert.equal(resDefy.ok, true);
  assert.equal(s2.lockerRoom, lockBefore - 5);
  assert.equal(s2.career.director.agents[0], 0);
}

// 3. 转会军令状豪赌：立约解雪藏、高价售出提前赢赌获点石成金光环、翻车留跨季核弹黑料
{
  const s = fresh();
  s.round = 4;
  // 非本季新援不能立军令状
  const orig = s.squad[0];
  assert.equal(E.canPlaceTransferBet(s, orig.player_id).ok, false);

  // 模拟签入 2 名本季新援
  const rookie1 = {
    ...orig,
    player_id: "new_star_1",
    source_uid: 990001,
    name: "测试天才前锋",
    position: "前锋",
    age: 20,
    ability: 78,
    market_value_m: 20,
    cost: 20,
    origin: "transfer",
    signedSeason: s.season,
    stats: { season: s.season, games: 10, goals: 9, assists: 3 },
  };
  const rookie2 = {
    ...orig,
    player_id: "new_flop_2",
    source_uid: 990002,
    name: "测试水货中场",
    position: "中场",
    age: 25,
    ability: 76,
    market_value_m: 25,
    cost: 25,
    origin: "transfer",
    signedSeason: s.season,
    stats: { season: s.season, games: 5, goals: 1, assists: 0 },
  };
  s.squad.push(rookie1, rookie2);

  // 立军令状立即解除主帅雪藏并提振信任
  E.ensureRival(s).sabotagedPid = rookie1.player_id;
  const trust0 = s.trust;
  const bet1 = E.placeTransferBet(s, rookie1.player_id, "growth");
  assert.equal(bet1.ok, true);
  assert.equal(s.trust, Math.min(100, trust0 + 3));
  assert.equal(E.ensureRival(s).sabotagedPid, undefined);

  const bet2 = E.placeTransferBet(s, rookie2.player_id, "impact");
  assert.equal(bet2.ok, true);

  // 第 3 份同季军令状被上限拦下
  const rookie3 = { ...rookie1, player_id: "new_star_3", source_uid: 990003, name: "第三新援" };
  s.squad.push(rookie3);
  assert.equal(E.canPlaceTransferBet(s, rookie3.player_id).ok, false);

  // 高价售出 rookie1（€30M >= 1.4 * €20M = €28M）提前兑现增值军令状！
  const settledEarly = E.settleTransferBetOnSale(s, rookie1, 30);
  assert.ok(settledEarly && settledEarly.status === "won");
  assert.equal(E.hasGoldenEye(s), true);
  assert.ok(E.listLeverage(s).some((c) => c.code === "favor_owner_owe"));

  // 已有普通 1★ c_flop 时，输掉军令状仍须追加独立 3★ 世纪水货核弹黑料，不被吞并
  E.grantCoachDirt(s, "c_flop", {
    title: "普通旧水货",
    summary: "普通水货质疑",
    clueLabel: "旧水货",
    seatTarget: "finance",
    strength: 1,
    revealed: false,
  });

  // T12 结算 rookie2（仅 1 球助 < 8）触发军令状翻车并写入跨季持久水货黑料
  s.audit = { finalRank: 5, met: false };
  const t12Settled = E.settleSeasonTransferBets(s);
  assert.equal(t12Settled.length, 1);
  assert.equal(t12Settled[0].status, "lost");
  const v35 = E.ensureV35(s);
  assert.equal(v35.persistentFlops.length, 1);
  const flopCard = E.ensureRival(s).dirt.find((d) => d.title === `世纪水货·${rookie2.name}`);
  assert.ok(flopCard && flopCard.strength === 3 && flopCard.revealed === true);

  // 跨季重置常规筹码与主帅黑料后，持久水货核弹黑料与点石成金光环仍在下季生效！
  s.season += 1;
  E.resetSeasonLeverage(s);
  E.resetRivalForNewSeason(s);
  E.rolloverV35ForNewSeason(s);
  assert.equal(E.hasGoldenEye(s), true, "点石成金光环应延续至下赛季");
  const nextFlop = E.ensureRival(s).dirt.find(
    (d) => d.title === `世纪水货·${rookie2.name}` && d.strength === 3,
  );
  assert.ok(nextFlop, "输掉军令状的世纪水货核弹黑料必须跨季注入下季主帅手牌");
  // 公关灭火销毁跨季水货黑料后，下回合不得复活
  s.ap = 2;
  s.cash = 10;
  assert.equal(E.apCleanseOwnDirt(s, nextFlop.id).ok, true);
  E.injectPersistentFlops(s);
  assert.equal(
    E.ensureRival(s).dirt.some((d) => d.title === `世纪水货·${rookie2.name}`),
    false,
    "公关销毁后的跨季水货黑料不得再次复活",
  );
  const nextSeats = E.previewBoardSeats(s);
  assert.ok(nextSeats.find((x) => x.id === "owner").note.includes("点石成金"));

  // T09+ 后不允许空手套白狼补立军令状，且 growth 赌约平价微利售出记为 void 而非水货翻车
  const sLate = fresh();
  sLate.round = 11;
  const lateRookie = { ...rookie1, player_id: "late_r1", source_uid: 990009, signedSeason: sLate.season };
  sLate.squad.push(lateRookie);
  assert.equal(E.canPlaceTransferBet(sLate, lateRookie.player_id).ok, false);
  sLate.round = 4;
  assert.equal(E.placeTransferBet(sLate, lateRookie.player_id, "growth").ok, true);
  const voidRes = E.settleTransferBetOnSale(sLate, lateRookie, 22);
  assert.equal(voidRes.status, "void");
}

// 4. 媒体情报战与烟雾弹：放风抬价坑死敌、媒体逼宫压价、御用线人自动破译暗牌
{
  const s = fresh();
  s.round = 3;
  s.ap = 2;

  // 聘请线人记者（€2M，0 AP）并自动破译 1 张主帅未侦查加密黑料
  E.grantCoachDirt(s, "c_finance", {
    title: "测试加密账目黑料",
    summary: "财务黑料细节",
    clueLabel: "账目线",
    seatTarget: "finance",
    revealed: false,
  });
  const cash0 = s.cash;
  const infRes = E.hireInformant(s);
  assert.equal(infRes.ok, true);
  assert.equal(s.cash, cash0 - E.INFORMANT_SEASON_FEE);
  assert.equal(E.hasActiveInformant(s), true);
  assert.equal(E.ensureRival(s).dirt[0].revealed, true, "线人应自动破译主帅未侦查加密黑料");
  assert.equal(E.hireInformant(s).ok, false, "同季不可重复聘请线人");

  // 放风抬价真实扣除联赛直接竞争对手资金与 FFP，每窗限 2 次
  const fb1 = E.apFakeBidRival(s);
  assert.equal(fb1.ok, true);
  assert.ok(fb1.drain >= 6 && fb1.drain <= 15);
  const fb2 = E.apFakeBidRival(s);
  assert.equal(fb2.ok, true);
  s.ap = 2;
  assert.equal(E.apFakeBidRival(s).ok, false, "每转会窗最多放风抬价 2 次");

  // 媒体逼宫压价（有线人享 20% 折扣），同时重创卖方关系 −22 且不影响当前被逼宫目标的报价
  const t = E.availableTargets(s).find((x) => !x.isFreeAgent && x.source_club_name);
  assert.ok(t, "夏窗应存在可逼宫目标");
  const askBefore = E.effectiveAskingFee(s, t);
  const relBefore = s.director.relations[t.source_club_name] || 0;
  const tap = E.apMediaTapUp(s, t.player_id);
  assert.equal(tap.ok, true);
  assert.equal(tap.rate, 0.2);
  assert.ok(tap.afterAsk < askBefore, `逼宫压价后要价应下降（${askBefore} -> ${tap.afterAsk}）`);
  assert.equal(s.director.relations[t.source_club_name], relBefore - 22);
  assert.equal(E.isTargetAvailable(s, t.player_id), true, "被逼宫目标本人仍可正常报价");
  // 同目标同窗不可二次逼宫
  assert.equal(E.apMediaTapUp(s, t.player_id).ok, false);
}

// 5. 办公桌与微信双端统一入口校验（含打包、逼宫、军令状交互动作）
{
  const s = fresh();
  s.round = 3;
  const rk = {
    ...s.squad[0],
    player_id: "desk_rookie_1",
    source_uid: 990010,
    name: "双端测试新援",
    origin: "transfer",
    signedSeason: s.season,
    cost: 12,
  };
  s.squad.push(rk);
  const desk = E.directorDesk(s, "intrigue");
  assert.ok(desk.some((x) => x.label.includes("当前权力主轴")));
  assert.ok(desk.some((x) => x.label.includes("聘请御用线人记者")));
  assert.ok(desk.some((x) => x.label.includes("放风抬价坑死敌")));
  assert.ok(desk.some((x) => x.label.includes("经纪人打包") && typeof x.run === "function"));
  assert.ok(desk.some((x) => x.label.includes("媒体逼宫压价") && typeof x.run === "function"));
  assert.ok(desk.some((x) => x.label.includes("双端测试新援") && typeof x.run === "function"));
}

console.log("[test-v35] ALL PASSED");
