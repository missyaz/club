// 验证 v4.0 玩法与总监内斗重构：
// 1) 读心设伏反制（意图征兆 + 1 AP 布控 + 命中截杀缴获 3★ 筹码 + 主帅权 −10）
// 2) 闭门密约双向毁证休战（0 AP 互销黑料 + 清零警觉 + 2 轮停火）
// 3) 筹码牌即时打法（把柄敲打冻结 2 轮 + 人情牌 0 AP 兑现拉票）
// 4) 更衣室三派系政治（拉拢站队 + 多数派被动压制主帅 + 分化主帅嫡系 + 听证会加成）
// 5) 赛段备战指令（4 选 1 0 AP、赢球重奖/推新/焦点战豪赌/轮换保健康 赛前生效与赛后结算）
// 6) 关键节点 2 问新闻发布会（0 AP 互动、亮牌带节奏、写入球迷论坛）
// 7) 跨季重置与返聘归档兼容
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const env = vm.createContext({ console });
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  script.replace("const Engine = {",
    "const Engine = {branchTimeline,snapshot,decodeBundle,validMatchComment,renderSeasonReview,ownerBeginRoundHook,buildPressConference,"),
  env,
);
const E = env.FD_ENGINE;

function fresh() {
  E.setRng(() => 0.15);
  return E.newGame("eng_man_red");
}

// 1. 读心设伏反制：意图征兆 + 1 AP 设伏 + 命中截杀
{
  const s = fresh();
  s.round = 4;
  s.ap = 2;
  s.coach.power = 58;
  const clue = E.planNextCoachIntent(s);
  assert.ok(clue && clue.forRound === 5 && E.TRAP_DOMAINS[clue.domain]);

  const setRes = E.apSetCounterTrap(s, clue.domain);
  assert.equal(setRes.ok, true);
  assert.equal(s.ap, 1);
  // 同回合不可重复布控
  assert.equal(E.apSetCounterTrap(s, "media").ok, false);

  // 推进到 T05 结算对手行动：命中陷阱应截断行动、主帅权 −10 并缴获 3★ 筹码
  s.round = 5;
  const pwrBefore = s.coach.power;
  const levBefore = E.listLeverage(s).length;
  const mv = E.tickRivalCoachRound(s);
  assert.ok(mv && mv.headline.includes("设伏大捷"));
  assert.equal(s.coach.power, pwrBefore - 10);
  assert.ok(E.listLeverage(s).length > levBefore);
}

// 2. 闭门密约（双向毁证休战）+ 休战期跳过反制
{
  const s = fresh();
  s.round = 6;
  s.coach.power = 60;
  s.coach.relation = 45;
  const rv = E.ensureRival(s);
  rv.heat = 55;
  // 缺少把柄或对手黑料时不可签密约
  assert.equal(E.canPactTruce(s).ok, false);

  E.grantLeverage(s, "dirt_kickback");
  E.grantCoachDirt(s, "c_finance", {
    title: "财务透支罪证",
    summary: "测试黑料",
    clueLabel: "财务线",
    seatTarget: "finance",
    strength: 2,
  });
  assert.equal(E.canPactTruce(s).ok, true);

  const truceRes = E.pactTruceWithCoach(s);
  assert.equal(truceRes.ok, true);
  assert.equal(rv.dirt.length, 0);
  assert.equal(E.listLeverage(s).filter((c) => c.code === "dirt_kickback").length, 0);
  assert.equal(rv.heat, 0);
  assert.equal(s.coach.relation, 60);
  assert.equal(s.coach.power, 54);
  // 每季仅限 1 次
  assert.equal(E.canPactTruce(s).ok, false);

  // 休战期内对手不发动反制
  s.round = 7;
  const quietMv = E.tickRivalCoachRound(s);
  assert.ok(quietMv && quietMv.move === "quiet" && quietMv.headline.includes("休战"));
}

// 3. 筹码即时打法：把柄敲打冻结 2 轮 + 人情牌 0 AP 兑现拉票
{
  const s = fresh();
  s.round = 5;
  s.ap = 2;
  s.coach.power = 65;
  const dirt = E.grantLeverage(s, "dirt_coach_affair").card;
  const hitRes = E.apLeverageCoach(s, dirt.id);
  assert.equal(hitRes.ok, true);
  assert.ok((E.ensureRival(s).frozenUntilTurn || 0) >= E.absTurn(s) + 2);

  s.round = 6;
  const frozenMv = E.tickRivalCoachRound(s);
  assert.ok(frozenMv && frozenMv.move === "quiet" && frozenMv.headline.includes("震慑"));

  // 人情牌 0 AP 直接拉票
  s.ap = 0;
  const fav = E.grantLeverage(s, "favor_owner_owe").card;
  const trustBefore = s.trust;
  const seatRes = E.playFavorForSeat(s, fav.id);
  assert.equal(seatRes.ok, true);
  assert.equal(seatRes.seatId, "owner");
  assert.equal(s.trust, Math.min(100, trustBefore + 5));
  assert.ok((E.ensureRival(s).seatBias.owner || 0) >= 1);
}

// 4. 更衣室三派系政治：拉拢站队 + 多数派被动 + 分化主帅嫡系
{
  const s = fresh();
  s.round = 5;
  s.ap = 2;
  s.coach.power = 55;
  // 确保队内含 3 个派系成员
  if (!s.squad.some((p) => E.faction(s, p) === "主帅嫡系")) {
    s.squad[0].traits = [...(s.squad[0].traits || []), "主帅嫡系"];
  }
  const r1 = E.apCourtFaction(s, "青训实干派");
  assert.equal(r1.ok, true);
  // 同回合限制 1 次派系运作
  assert.equal(E.apCourtFaction(s, "高薪大牌派").ok, false);

  s.round = 6;
  s.ap = 2;
  const r2 = E.apCourtFaction(s, "高薪大牌派");
  assert.equal(r2.ok, true);
  const ov = E.factionOverview(s);
  assert.equal(ov.hasMajority, true);

  // 多数派被动每回合压制主帅话语权 -2
  const pBefore = s.coach.power;
  E.tickFactionPolitics(s);
  assert.equal(s.coach.power, pBefore - 2);

  // 分化主帅嫡系（固定低 rng 确保成功）
  s.round = 7;
  s.ap = 2;
  E.setRng(() => 0.05);
  const trusteeBefore = s.squad.filter((p) =>
    (p.traits || []).includes("主帅嫡系"),
  ).length;
  const splitRes = E.apSplitTrustee(s);
  assert.equal(splitRes.ok, true);
  assert.equal(splitRes.success, true);
  const trusteeAfter = s.squad.filter((p) =>
    (p.traits || []).includes("主帅嫡系"),
  ).length;
  assert.equal(trusteeAfter, trusteeBefore - 1);
}

// 5. 赛段备战指令（T04 为 T05 赛段定调，推进后自动结算）
{
  const s = fresh();
  s.round = 4;
  assert.equal(E.nextMatchDirectiveRound(s), 5);
  const sel = E.selectMatchDirective(s, "youth_push");
  assert.equal(sel.ok, true);
  assert.equal(E.activeDirectiveForNext(s)?.id, "youth_push");

  // 清除待办后推进至 T05（触发 simulateWindow 与赛段指令结算）
  s.inboxEvents = [];
  s.negotiation = null;
  s.listing = null;
  const adv = E.advanceRound(s);
  assert.equal(adv.ok, true);
  assert.equal(s.round, 5);
  const res = E.ensureV40(s).lastDirectiveResult;
  assert.ok(res && res.round === 5 && res.id === "youth_push");
}

// 6. 关键节点 2 问新闻发布会（支持金色亮牌带节奏 + 0 AP 完结 + 球迷论坛留痕）
{
  const s = fresh();
  s.round = 5;
  const newcomer = s.squad[0];
  Object.assign(newcomer, {
    origin: "transfer", signedWindow: "1-summer", signedSeason: 1,
    cost: newcomer.market_value_m + 4,
  });
  E.grantLeverage(s, "dirt_kickback");
  const pc = E.maybeTriggerPressConference(s);
  assert.ok(pc && pc.active && pc.questions.length === 2);
  const cardOpt = pc.questions[0].options.find((o) => o.style === "card");
  assert.ok(cardOpt);

  const a1 = E.answerPressConference(s, cardOpt.id);
  assert.equal(a1.ok, true);
  assert.equal(a1.finished, false);

  const q2Opt = pc.questions[1].options[2]; // q2_wave
  const a2 = E.answerPressConference(s, q2Opt.id);
  assert.equal(a2.ok, true);
  assert.equal(a2.finished, true);
  assert.equal(pc.active, false);
  assert.ok((s.fanFeed || []).length >= 2);
  const v = E.ensureV40(s);
  assert.equal(v.lastPressResult.mode, "answered");
  assert.ok(pc.questions[0].prompt.includes(newcomer.name));
  s.round = 9;
  const winter = E.maybeTriggerPressConference(s);
  assert.ok(!winter.questions.some((q) => q.prompt.includes(newcomer.name)));
  assert.equal(new Set(v.askedPressTopics).size, 4);
  E.dismissPressConference(s);
  assert.equal(v.lastPressResult.mode, "dismissed");
  assert.ok(E.listLeverage(s).some((c) => c.code === "dirt_press_wave"));

  // 同一人下一季再签也不应紧接着被点名。
  s.season = 2;
  s.round = 5;
  E.resetV40ForNewSeason(s);
  newcomer.signedSeason = 2;
  newcomer.signedWindow = "2-summer";
  const next = E.maybeTriggerPressConference(s);
  assert(!next.questions.some(q => q.prompt.includes(newcomer.name)));
}

// 旧档已问完所有主题时仍要生成两道不同的问题。
{
  const s = fresh();
  s.round = 5;
  E.ensureV40(s).askedPressTopics = [
    "control", "squad", "locker", "youth", "wages", "fans", "ffp", "protest",
    "depth", "fitness", "trust", "budget", "identity", "academy",
  ];
  const press = E.buildPressConference(s, "赛后", "例行发布会");
  assert.equal(new Set(press.questions.map(q => q.prompt)).size, 2);
}

// 家族干预至少间隔 24 回合，到期才重新开放。
{
  const s = fresh();
  s.round = 5;
  s.inboxEvents = [];
  assert(E.ownerBeginRoundHook(s));
  s.inboxEvents = [];
  s.season = 2;
  assert(!E.ownerBeginRoundHook(s));
  s.season = 3;
  assert(E.ownerBeginRoundHook(s));
}

// 7. 微信/总监办公室条目表同步涵盖 v4.0 动作 + 跨季清零
{
  const s = fresh();
  s.round = 4;
  const items = E.directorDesk(s, "intrigue");
  assert.ok(items.some((i) => i.label.includes("设伏反制")));
  assert.ok(items.some((i) => i.label.includes("下赛段备战指令")));
  assert.ok(items.some((i) => i.label.includes("更衣室派系政治")));

  E.resetV40ForNewSeason(s);
  assert.equal(E.ensureV40(s).directive, null);
  assert.equal(E.ensureV40(s).press, null);
}

// 8. 比赛在中场只能分叉一次，进度与账本不能靠重播或旧计时器倒退。
{
  const s = fresh();
  s.round = 4;
  s.inboxEvents = [];
  s.coach.relation = 100;
  s.coach.power = 0;
  E.ensureV40(s).marqueeTicker = { beats: [{ text: "不敌 undefined" }] };
  assert.equal(E.ensureV40(s).marqueeTicker, undefined);
  assert(E.advanceRound(s, "all").ok);
  const live = s.liveMatch;
  const original = live.timeline;
  const key = original.seed;
  const accounts = () => JSON.stringify([s.cash, s.table.player, s.squad, s.ledger]);
  const before = accounts();
  assert.equal(live.phase, "idle");
  assert.equal(E.advanceRound(s).ok, false);
  assert(!E.chooseInterval(s, key, "protect"));
  assert(!E.closeBroadcast(s, key).ok);
  E.stepBroadcast(s, key, 90);
  assert.equal(live.phase, "halftime");
  assert.equal(live.minute, 45);
  const first = t => JSON.stringify(t.events.filter(e => e.minute <= 45));
  assert(E.chooseInterval(s, key, "protect"));
  assert(!E.chooseInterval(s, key, "pr"));
  const t = live.timeline;
  assert.equal(first(original), first(t));
  const subs = t.events.filter(e => e.kind === "sub" && e.side === t.managed);
  assert(subs.length && subs.every(e => e.minute >= 50 && e.minute <= 65));
  E.stepBroadcast(s, key, t.end);
  assert.equal(live.phase, "full_time");
  assert.equal(accounts(), before);
  assert(E.closeBroadcast(s, key).ok);
  assert(t.settled);
  assert.equal(live.phase, "settled");
  const after = accounts();
  assert(!E.closeBroadcast(s, key, true).ok);
  assert.equal(accounts(), after);
  assert(E.closeBroadcast(s, s.liveMatch.timeline.seed, true, true).ok);
  const game = s.lastWindow.results[0];
  assert.equal(game.gf, t.ftState.score[t.managed]);
  assert.equal(game.ga, t.ftState.score[1 - t.managed]);
  assert(s.world.facts.some(f => f.kind === "比赛" && f.text.includes(game.opponent) &&
    f.text.includes(game.gf + "–" + game.ga) && f.text.includes("排名第 ")));
}

// 联赛、欧战和国内杯赛串在同一个赛段。每场读档续播与跳过全赛段应得到同一份数据。
{
  const quick = fresh();
  quick.round = 5;
  quick.inboxEvents = [];
  let watch = E.decodeBundle(E.snapshot(quick));
  assert(E.advanceRound(quick).ok);
  assert(E.advanceRound(watch, "all").ok);
  let count = 0;
  while (watch.liveMatch) {
    const t = watch.liveMatch.timeline;
    assert(++count <= 12);
    E.stepBroadcast(watch, t.seed, 45);
    watch = E.decodeBundle(E.snapshot(watch));
    const cash = watch.cash;
    watch.cash = 0;
    assert(!E.chooseInterval(watch, t.seed, "bonus"));
    watch.cash = cash;
    assert(E.chooseInterval(watch, t.seed, "quiet"));
    E.stepBroadcast(watch, t.seed, 76);
    watch = E.decodeBundle(E.snapshot(watch));
    assert.equal(watch.liveMatch.minute, 76);
    assert(E.closeBroadcast(watch, t.seed, true).ok);
    for (const e of t.events.filter(e => e.kind === "goal")) {
      const onPitch = E.pitchPlayers(t, e.side, e.minute);
      assert(onPitch.some(p => p?.key === e.player));
      if (e.assist) assert(e.player !== e.assist && onPitch.some(p => p?.key === e.assist));
    }
    assert(!JSON.stringify(t.events).includes("undefined"));
  }
  assert(count > watch.lastWindow.results.length);
  assert.equal(watch.director.replays.length, count);
  const same = (a, b, label) => assert(JSON.stringify(a) === JSON.stringify(b), label);
  for (const prop of ["table", "cash", "ledger", "squad", "lastWindow", "cupRun", "domesticCupRun"])
    same(quick[prop], watch[prop], prop);
  same(quick.world.facts, watch.world.facts, "比赛记忆");
  same(quick.director.replays, watch.director.replays, "逐球记录");
  // 终场摘要只能引用对应场次的实际入账值和记忆，客场联赛无主场分成。
  const receipts = E.clubOperations(watch).ticketLedger;
  for (const t of watch.director.replays) {
    const { gate, settlement } = t.ftState;
    const fact = watch.world.facts.find(f => f.id === settlement.memoryId);
    assert(fact.text.includes(settlement.decision));
    assert(fact.text.includes(t.ftState.score.join("–")));
    const receipt = receipts.find(b => b.compType === gate.compType && b.round === gate.round);
    if (gate.venue === "away" && gate.compType !== "domestic_cup") {
      assert.equal(settlement.ticket, undefined);
    } else {
      assert.equal(settlement.ticket.recognizedIncome, receipt.recognizedIncome);
      assert.equal(settlement.ticket.cashReceived, receipt.cashReceived);
      assert.equal(settlement.ticket.seasonRecognized, receipt.seasonRecognized);
      assert.equal(settlement.ticket.ownerShare, receipt.ownerShare);
    }
  }
  assert(E.validMatchComment("看台的呼声让场上更有底气。"));
  assert(!E.validMatchComment("曼联逆转取胜"));
  assert(!E.validMatchComment("主队三比零领先"));
}

// 所有中场策略沿用上半场的机会与射手，奖金只对获胜场次支付一次。
{
  const s = fresh();
  s.round = 4;
  s.inboxEvents = [];
  s.cash = 100;
  assert(E.advanceRound(s, "all").ok);
  let paid = 0;
  let improved = 0;
  const outcomes = new Set(["goal", "miss", "save", "blocked", "post"]);
  // 扑救事件记在门将一方，其余射门结果记在进攻方。全场 xG 只汇总各自实际发生的机会。
  function checkChances(timeline) {
    const total = [0, 0];
    for (const e of timeline.events) {
      if (!outcomes.has(e.kind)) continue;
      total[e.kind === "save" ? 1 - e.side : e.side] += e.xg;
    }
    assert(timeline.xg.every((v, i) => Math.abs(v - total[i]) < 1e-10), timeline.label);
    return timeline.events.find(e => e.minute > 45 && !e.penalty && outcomes.has(e.kind));
  }
  while (s.liveMatch) {
    const live = s.liveMatch;
    const source = live.timeline;
    const side = source.managed;
    E.stepBroadcast(s, source.seed, 45);
    const pr = E.branchTimeline(source, "pr");
    assert(pr.ftState.support[side] >= source.ftState.support[side]);
    assert.deepEqual(pr.ftState.score, source.ftState.score);
    const original = JSON.stringify(source);
    const cash = s.cash;
    assert(E.chooseInterval(s, source.seed, "bonus"));
    assert.equal(s.cash, cash);
    const t = live.timeline;
    assert.equal(JSON.stringify(source), original);
    assert.deepEqual(t.events.filter(e => e.minute <= 45), source.events.filter(e => e.minute <= 45));
    assert.deepEqual(E.matchSnapshot(t, 45).score, source.htState.score);
    assert(E.matchSnapshot(t, 45).xg.every((v, i) => Math.abs(v - source.htState.xg[i]) < 1e-10));
    // 首次非点球射门之后，赛况可能分叉。仅比较同一时刻、同一人、同一位置出脚的机会。
    const before = checkChances(source);
    const after = checkChances(t);
    if (before && after && before.step === after.step) {
      const a = source.steps[before.step - 1];
      const b = t.steps[after.step - 1];
      if (a.minute === b.minute && a.side === b.side && a.player === b.player && a.x === b.x && a.y === b.y) {
        const gain = (after.xg - before.xg) * (a.side === side ? 1 : -1);
        assert(gain >= 0, t.label + " 同一射门的奖金加成方向错误");
        if (gain > 0) improved++;
      }
    }
    const score = t.ftState.score;
    if (score[side] > score[1 - side]) paid++;
    assert(E.closeBroadcast(s, t.seed, true).ok);
    assert(!E.closeBroadcast(s, t.seed, true).ok);
  }
  assert(improved > 0, "奖金至少应使一次可比射门的 xG 向本队有利的方向变化");
  const bonuses = s.ledger.filter(row => row.label.startsWith("中场承诺赢球奖"));
  assert(paid > 0 && bonuses.length === paid);
  assert(bonuses.every(row => row.amount === -1));
}

// 兼容旧档粘连的标题和列表，模型返回的 HTML 只能当作文字显示。
{
  const content = E.renderSeasonReview(
    "总览 · ## 成长 ### 建设 - 球场 * <img src=x onerror=alert(1)> 1. 一 2. **二**\n\n继续",
  );
  assert(content.includes("<p>总览</p><h3>成长</h3><h4>建设</h4>"));
  assert(content.includes("<ul><li>球场</li><li>&lt;img"));
  assert(!content.includes("<img"));
  assert(content.includes("<ol><li>一</li><li><strong>二</strong></li></ol><p>继续</p>"));
}

// 9. P0-2 因果链「前因 → 后果」回溯铭牌
{
  const s = fresh();
  s.round = 2;
  const fl = E.addDelayedFlag(s, "injury_bomb", 2, 0.9, { originLabel: "带伤强签玻璃前锋" });
  assert.equal(fl.originRound, 2);
  assert.equal(fl.originLabel, "带伤强签玻璃前锋");
  E.recordCausalEcho(s, {
    originSeason: 1,
    originRound: 2,
    originLabel: "带伤强签玻璃前锋",
    outcomeTitle: "旧伤复发休战两段",
    impactText: "医疗室亮起红灯",
    tone: "bad",
  });
  const echoes = E.roundCausalEchoes(s);
  assert.equal(echoes.length, 1);
  assert.equal(echoes[0].originRound, 2);
}

// 10. P0-3 首季 FTUE 3 步交互追踪与跳过
{
  const s = fresh();
  const f0 = E.ftueStatus(s);
  assert.equal(f0.active, true);
  assert.equal(f0.steps.length, 3);
  assert.equal(f0.doneCount, 0);
  s.ap = 1;
  const f1 = E.ftueStatus(s);
  assert.equal(f1.steps[0].done, true);
  E.dismissFtue(s);
  assert.equal(E.ftueStatus(s).active, false);
}

// 11. P1-2 总监 3 系 3 层流派天赋树（前置校验、2 选 1 互斥与实际数值生效）
{
  const s = fresh();
  const ov0 = E.perkTreeOverview(s);
  assert.equal(ov0.points, 1, "首季默认应赠送 1 点流派天赋点");
  assert.equal(ov0.branches.length, 3);
  // 未点 T1 不能越级点 T2
  const skip = E.unlockDirectorPerk(s, "press_burn_dirt");
  assert.equal(skip.ok, false, "未解锁 T1 不得越级点 T2");
  // 点 T1 精算分期
  const u1 = E.unlockDirectorPerk(s, "fin_installment");
  assert.ok(u1.ok, "应成功解锁 T1 精算分期");
  assert.equal(E.hasPerk(s, "fin_installment"), true);
  // 同层 2 选 1 互斥
  s.career.director.perkPoints = 3;
  const dupTier = E.unlockDirectorPerk(s, "fin_gate");
  assert.equal(dupTier.ok, false, "同路线同层应严格 2 选 1 互斥");
  // 解锁 T2 基建提速并验证工程打 85 折
  const baseCost = E.facilityCost(s, "stadium");
  const u2 = E.unlockDirectorPerk(s, "fin_builder");
  assert.ok(u2.ok);
  const discCost = E.facilityCost(s, "stadium");
  assert.ok(discCost < baseCost, "基建提速天赋应使工程造价立减 15%");
  // 解锁 T2 FFP 财技立即加合规余量
  const beforeFfp = s.ffpMargin;
  s.career.director.perks = ["fin_installment"];
  const uFfp = E.unlockDirectorPerk(s, "fin_ffp_magic");
  assert.ok(uFfp.ok);
  assert.equal(s.ffpMargin, Math.round((beforeFfp + 8) * 10) / 10);
  // 设伏命中叠加 press_mole 与 press_burn_dirt
  s.career.director.perks = ["press_mole", "press_burn_dirt"];
  s.round = 4;
  s.ap = 2;
  s.coach.power = 60;
  const rv = E.ensureRival(s);
  rv.dirt = [{ id: "d_test", title: "测试黑料", summary: "x", clueLabel: "账目", seatTarget: "finance", strength: 2, revealed: true }];
  const clue = E.planNextCoachIntent(s);
  E.apSetCounterTrap(s, clue.domain);
  s.round = 5;
  E.tickRivalCoachRound(s);
  assert.equal(s.coach.power, 46, "暗线耳目天赋应使设伏削权从 10 增强至 14");
  assert.equal(rv.dirt.length, 0, "窃密反噬天赋应在设伏命中时撕毁对手 1 份黑料");
}

// 12. P1-3 谈判桌微表情与 3 档一键策略预设
{
  const s = fresh();
  s.round = 3;
  const target = E.availableTargets(s).find((t) => !t.isFreeAgent && !E.isReleaseClauseTarget(t));
  assert.ok(target, "应存在可谈转会目标");
  const st = E.startNegotiation(s, target.player_id);
  assert.ok(st.ok);
  const m0 = E.negotiationMood(s);
  assert.ok(m0 && m0.face && m0.label, "谈判开启后应计算对手微表情");
  const pProbe = E.applyNegPreset(s, "probe");
  assert.ok(pProbe.ok);
  const feeProbe = s.negotiation.fixedFee;
  const pFair = E.applyNegPreset(s, "fair");
  assert.ok(pFair.ok);
  assert.ok(s.negotiation.fixedFee >= feeProbe, "公允速签出价应高于极限试探");
  const pInst = E.applyNegPreset(s, "installment");
  assert.ok(pInst.ok);
  assert.equal(s.negotiation.installmentYears, 2, "分期腾现款预设应切换为 2 年分期");
  // 阶段二个人条款预设
  s.negotiation.field = "contract";
  const m2 = E.negotiationMood(s);
  assert.ok(m2 && m2.face);
  const pCap = E.applyNegPreset(s, "wage_cap");
  assert.ok(pCap.ok);
  assert.equal(s.negotiation.releaseClause, true);
}

// 13. P1-4 名场面高光记录与离线 Canvas 海报生成 + 办公室日常经营直操
{
  const s = fresh();
  E.recordHighlightMoment(s, {
    kind: "signing",
    kicker: "欧洲足球报 · HERE WE GO",
    headline: "官宣！重磅签约",
    subline: "测试副标题",
    metrics: ["A", "B", "C", "D"],
    quote: "测试语录",
    fanQuote: "真香！",
    tone: "emerald",
  });
  const list = E.listHighlightMoments(s);
  assert.ok(list.length >= 1 && list[0].kind === "signing");
  const noop = () => {};
  const mockCanvas = {
    width: 0,
    height: 0,
    getContext: () => ({
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      textAlign: "",
      fillRect: noop,
      strokeRect: noop,
      fillText: noop,
      beginPath: noop,
      moveTo: noop,
      lineTo: noop,
      stroke: noop,
      save: noop,
      restore: noop,
      translate: noop,
      rotate: noop,
      measureText: (t) => ({ width: String(t).length * 14 }),
    }),
    toDataURL: () => "data:image/png;base64,AAAA",
  };
  const exp = E.exportHighlightPoster(s, list[0].id, mockCanvas);
  assert.ok(exp.ok && exp.dataUrl.startsWith("data:image/png"));
  // 日常经营接口直操（对应 Tab 5 融合卡片）
  assert.ok(E.selectTicket(s, 0).ok);
  assert.ok(E.investMarket(s, 0).ok);
  const regKeys = E.proposedRoster(s.squad, s.clubId, s.league).map((p) =>
    p.source_uid != null ? "u" + p.source_uid : p.player_id,
  );
  assert.ok(regKeys.length > 0);
}

// 14. 读心设伏心理战：高警觉下烟雾弹假征兆（扑空反噬 vs 识破反杀）
{
  const s = fresh();
  s.round = 4;
  s.ap = 2;
  s.coach.power = 65;
  const rv = E.ensureRival(s);
  rv.heat = 65;
  rv.trapIntercepts = 1;
  E.setRng(() => 0.1);
  const clue = E.planNextCoachIntent(s);
  assert.ok(clue && clue.isFeint === true && clue.trueDomain && clue.trueDomain !== clue.domain);

  // 轻信假征兆 -> 扑空且警觉上升
  E.apSetCounterTrap(s, clue.domain);
  s.round = 5;
  const heatBefore = rv.heat;
  E.tickRivalCoachRound(s);
  assert.ok(rv.heat >= heatBefore);

  // 识破假征兆 -> 击中 trueDomain 额外压权 −4（共 −14）
  rv.heat = 65;
  rv.trapIntercepts = 1;
  s.round = 6;
  s.ap = 2;
  s.coach.power = 65;
  E.setRng(() => 0.1);
  const clue2 = E.planNextCoachIntent(s);
  assert.ok(clue2 && clue2.isFeint && clue2.trueDomain);
  E.apSetCounterTrap(s, clue2.trueDomain);
  s.round = 7;
  const pwrBefore = s.coach.power;
  const hit = E.tickRivalCoachRound(s);
  assert.ok(hit && hit.headline.includes("设伏大捷"));
  assert.equal(s.coach.power, pwrBefore - 14);
}

// 15. 流派对称戒心 & 赛季大势词条
{
  const s = fresh();
  const basePressure = E.perkCounterPressure(s);
  assert.equal(basePressure.heatMult, 1);
  assert.equal(basePressure.auditExtraPenalty, 0);

  s.career.director.perkPoints = 2;
  assert.equal(E.unlockDirectorPerk(s, "press_mole").ok, true);
  assert.equal(E.unlockDirectorPerk(s, "fin_gate").ok, true);
  const p = E.perkCounterPressure(s);
  assert.ok(p.heatMult > 1);
  assert.equal(p.auditExtraPenalty, 1);
  assert.ok(p.notes.length >= 2);

  const lockerBefore = s.lockerRoom;
  const heatBefore = E.ensureRival(s).heat;
  const theme = E.rollSeasonTheme(s, "austerity");
  assert.equal(theme.id, "austerity");
  assert.equal(E.currentSeasonTheme(s).id, "austerity");
  assert.ok(s.lockerRoom <= lockerBefore);
  assert.ok(E.ensureRival(s).heat >= heatBefore + 8);
}

// 16. 跨季宿敌网：解雇主帅登记 -> 跨季 T04 触发回旋镖
{
  const s = fresh();
  s.cash = 100;
  const oldCoachName = s.coach.name;
  assert.equal(E.fireCoach(s).ok, true);
  const nems = E.listNemeses(s);
  assert.ok(nems.some((n) => n.kind === "coach" && n.name === oldCoachName));

  s.season += 1;
  s.round = 4;
  const trustBefore = s.trust;
  const boom = E.checkNemesisRound(s);
  assert.ok(boom && boom.title.includes(oldCoachName));
  assert.ok(s.trust < trustBefore);
  // 同季不重复触发
  assert.equal(E.checkNemesisRound(s), null);
}

console.log("✓ v4.0 + P0-P1 产品与玩法重构全套测试全部通过！");
