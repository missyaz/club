// 验证 v3.1 主帅反制 AI（4 种政治人格、双向黑料、警觉度洗白、敲门勒索与反勒索、破绽窗口、5 席互殴与路线 B 插槽）。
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

// 1. 4 种主帅政治人格映射（严格去明牌，不读隐藏 kickback_risk）+ 破绽窗口命中率明显高于无破绽
{
  assert.equal(E.coachPersonaOf({ initial_power: 52, ambition: 70 }).id, "board_favorite");
  assert.equal(E.coachPersonaOf({ ambition: 88, initial_power: 35 }).id, "media_hawk");
  assert.equal(E.coachPersonaOf({ ability: 84, ambition: 65, initial_power: 35 }).id, "locker_godfather");
  assert.equal(E.coachPersonaOf({ ability: 70, ambition: 65, initial_power: 30 }).id, "mercenary");

  const s = fresh();
  s.round = 5;
  s.coach.power = 30;
  const closed = E.investigationOpenings(s);
  assert.equal(closed.coach_kickback.open, false);

  s.coach.power = 60;
  const opened = E.investigationOpenings(s);
  assert.equal(opened.coach_kickback.open, true);
  assert.ok(opened.coach_kickback.chance > closed.coach_kickback.chance + 0.2);
}

// 2. 暗查推升主帅警觉度（Heat）；高警觉度触发主帅反制洗白销毁玩家把柄
{
  const s = fresh();
  s.round = 5;
  s.ap = 2;
  s.coach.power = 65;
  E.setRng(() => 0.05);
  const inv = E.apInvestigate(s, "coach_kickback");
  assert.ok(inv.ok && inv.success);
  const rv = E.ensureRival(s);
  assert.ok(rv.heat >= 22);

  // 把柄捂过 1 回合且主帅警觉 >= 45 → 主帅发动 wash_dirt 削弱/洗白把柄
  s.round = 6;
  rv.heat = 55;
  const card = E.listLeverage(s).find((c) => c.code === "dirt_kickback");
  const strBefore = card.strength;
  const mv = E.tickRivalCoachRound(s);
  assert.equal(mv.move, "wash_dirt");
  assert.equal(card.strength, strBefore - 1);
}

// 3. 双向黑料：主帅反向搜证 → 侦查主帅底牌揭露 → 公关灭火销毁
{
  const s = fresh();
  s.round = 5;
  s.ap = 2;
  s.cash = 20;
  s.ffpMargin = -5;
  s.coach.power = 62;
  const mv = E.tickRivalCoachRound(s);
  assert.equal(mv.move, "collect_dirt");
  const rv = E.ensureRival(s);
  assert.equal(rv.dirt.length, 1);
  assert.equal(rv.dirt[0].revealed, false);

  const scout = E.apScoutCoachDirt(s);
  assert.ok(scout.ok && scout.revealedCount === 1);
  assert.equal(rv.dirt[0].revealed, true);

  const clean = E.apCleanseOwnDirt(s, rv.dirt[0].id);
  assert.ok(clean.ok);
  assert.equal(rv.dirt.length, 0);
  assert.equal(s.cash, 18);
}

// 4. 主帅手握 >=2 张总监黑料 → 上门敲门勒索；玩家凭把柄牌触发【亮牌反勒索】逼其交出黑料
{
  const s = fresh();
  s.round = 6;
  E.grantCoachDirt(s, "c_finance", {
    title: "财务透支罪证",
    summary: "测试黑料1",
    clueLabel: "财务账本线",
    seatTarget: "finance",
    strength: 2,
  });
  E.grantCoachDirt(s, "c_backstab", {
    title: "背后插刀铁证",
    summary: "测试黑料2",
    clueLabel: "人事暗战线",
    seatTarget: "owner",
    strength: 3,
  });
  const mv = E.tickRivalCoachRound(s);
  assert.equal(mv.move, "blackmail_door");
  const bmEv = s.inboxEvents.find((e) => e.isBlackmail);
  assert.ok(bmEv);

  // 下一季重置主帅状态并重新持有两张黑料，仍受上次实际登门时间限制。
  for (const season of [2, 3]) {
    const next = JSON.parse(JSON.stringify(s));
    next.season = season;
    next.inboxEvents = [];
    E.ensureRival(next).dirt = structuredClone(E.ensureRival(s).dirt);
    const move = E.tickRivalCoachRound(next);
    assert.equal(move?.move === "blackmail_door", season === 3);
  }

  // 持有主帅把柄 → 解锁金色反勒索，消耗主帅 1 张黑料且降其话语权 −22
  const g = E.grantLeverage(s, "dirt_kickback", { silent: true });
  const match = E.leverageOptionForEvent(s, bmEv);
  assert.ok(match && match.label.includes("反勒索"));
  const pwrBefore = s.coach.power;
  const res = E.resolveEventWithLeverage(s, bmEv.uid, g.card.id);
  assert.ok(res.ok);
  assert.equal(E.ensureRival(s).dirt.length, 1);
  assert.equal(s.coach.power, Math.max(0, pwrBefore - 22));
}

// 5. 5 席听证会双方当庭亮牌互殴 + 路线 B 外部决策与自由辩词插槽
{
  const s = fresh();
  s.round = 6;
  s.ap = 2;
  s.trust = 55;
  E.grantCoachDirt(s, "c_flop", {
    title: "水货引援实锤",
    summary: "主帅当庭发难测试",
    clueLabel: "引援质量线",
    seatTarget: "finance",
    strength: 3,
  });

  // 路线 B 外部覆盖主帅动向插槽
  const customMove = E.tickRivalCoachRound(s, {
    move: "lobby_seat",
    seat: "elder",
    headline: "LLM 外部决策：主帅游说体育元老",
    detail: "外部 AI 决定先拉拢体育元老席位。",
    tone: "warn",
  });
  assert.equal(customMove.move, "lobby_seat");
  assert.equal(E.ensureRival(s).seatBias.elder, -1);

  // 开启 5 席弹劾听证会：第一轮主帅立即自动拍出黑料重砸财务席位！
  const st = E.startImpeachHearing(s);
  assert.ok(st.ok);
  const h = E.activeHearing(s);
  assert.equal(h.seats.length, 5);
  assert.ok(h.charges[0].coachAttack);
  assert.equal(h.charges[0].coachAttack.title, "水货引援实锤");

  // 路线 B 自由辩词插槽：直接传入自由辩护评分与席位翻转
  const r1 = E.submitHearingChoice(s, "", {
    text: "这是主帅自己签字同意的引援方案，我方有财务估值报告作证。",
    delta: 18,
    seatSwings: { finance: 2, owner: 1 },
  });
  assert.ok(r1.ok);
  assert.equal(
    h.seats.find((x) => x.id === "finance").stance,
    "for",
  );
}

// 6. 主帅「用人使绊」专属 3 选 1 破局（公关反咬解禁并毁其 c_flop 黑料）+ 亮牌解禁
{
  const s = fresh();
  s.round = 6;
  s.ap = 2;
  const target = s.squad[1];
  const rv = E.ensureRival(s);
  rv.sabotagedPid = target.player_id;
  E.grantCoachDirt(s, "c_flop", {
    title: "新援磨合失灵",
    summary: "主帅借此反咬",
    clueLabel: "引援质量线",
    seatTarget: "finance",
    strength: 2,
  });
  assert.equal(E.coachRejectsPlayer(s, target), true);

  const mediaRes = E.resolveSabotage(s, "media");
  assert.ok(mediaRes.ok);
  assert.equal(E.sabotagedPlayer(s), null);
  assert.equal(E.coachRejectsPlayer(s, target), false);
  assert.equal(rv.dirt.some((d) => d.code === "c_flop"), false);

  // 亮牌无损解禁
  rv.sabotagedPid = target.player_id;
  E.grantLeverage(s, "favor_locker_owe", { silent: true });
  const cardRes = E.resolveSabotage(s, "card");
  assert.ok(cardRes.ok);
  assert.equal(E.sabotagedPlayer(s), null);
}

// 7. 总监主动游说 5 席抢票（对冲主帅拉票 + 每轮 1 席 + 每席限 2 次）
{
  const s = fresh();
  s.round = 6;
  s.ap = 2;
  const rv = E.ensureRival(s);
  rv.seatBias.finance = -1;
  const r1 = E.apLobbySeat(s, "finance");
  assert.ok(r1.ok);
  assert.equal(rv.seatBias.finance, 0);
  // 同回合不能游说第二席
  assert.equal(E.apLobbySeat(s, "owner").ok, false);
  // 5 席风向实时预览可用
  assert.equal(E.previewBoardSeats(s).length, 5);
}

// 8. 三方合纵：老板越级干预新增「联帅共同抵制」，关系 +15、销毁主帅 1 张黑料、解除使绊
{
  const s = fresh();
  s.ownerArchetype = "impatient_family";
  s.round = 5;
  s.coach.relation = 50;
  const rv = E.ensureRival(s);
  rv.sabotagedPid = s.squad[1].player_id;
  rv.heat = 60;
  E.grantCoachDirt(s, "c_finance", {
    title: "财务罪证",
    summary: "测试",
    clueLabel: "财务线",
    seatTarget: "finance",
    strength: 2,
  });
  // 手动通过 rng 触发家族干预事件
  E.setRng(() => 0.05);
  // 利用 beginRound 或从已注入干预测试联帅选项
  s.round = 5;
  s.director.started = 0;
  E.beginRound(s);
  const ownerEv = s.inboxEvents.find((e) => e.isOwner);
  assert.ok(ownerEv && ownerEv.options.length === 3);
  const relBefore = s.coach.relation;
  const dirtBefore = rv.dirt.length;
  const res = E.resolveEvent(s, ownerEv.uid, 2);
  assert.ok(res.ok);
  assert.equal(s.coach.relation, Math.min(100, relBefore + 15));
  assert.equal(rv.dirt.length, Math.max(0, dirtBefore - 1));
  assert.equal(E.sabotagedPlayer(s), null);
  assert.ok(E.listLeverage(s).some((c) => c.code === "favor_coach_owe"));
}

// 9. 旧主复仇德比（grudgeClub）：正面战胜曾罢免自己的旧主触发声望 +5、信任 +4 与里程碑
{
  const s = fresh();
  s.round = 6;
  const rivalClub = E.CLUBS_DB.clubs.find(
    (c) => c.league === s.league && c.club_id !== s.clubId,
  );
  s.career.director.grudgeClub = {
    clubId: rivalClub.club_id,
    clubName: rivalClub.display_name,
    coachName: "老冤家",
    season: 1,
  };
  s.lastWindow = {
    round: 6,
    results: [
      {
        round: 10,
        opponent: rivalClub.display_name,
        oppShort: rivalClub.display_name,
        gf: 3,
        ga: 0,
        result: "W",
      },
    ],
  };
  const repBefore = s.career.reputation;
  const trustBefore = s.trust;
  const out = E.checkGrudgeMatch(s);
  assert.ok(out && out.result === "W");
  assert.equal(s.career.reputation, Math.min(100, repBefore + 5));
  assert.equal(s.trust, Math.min(100, trustBefore + 4));
  assert.equal(s.career.director.grudgeClub.settledSeason, s.season);

  // 验证 seatBias 对称 clamp：总监拉到 +2 后，主帅拉一次只降至 +1（不会被误清回 0）
  const sBias = fresh();
  sBias.round = 6;
  const rvB = E.ensureRival(sBias);
  rvB.seatBias.owner = 2;
  E.tickRivalCoachRound(sBias, {
    move: "lobby_seat",
    seat: "owner",
    headline: "主帅拉票测试",
    detail: "验证对称 clamp",
    tone: "info",
  });
  assert.equal(rvB.seatBias.owner, 1);
}

console.log("[test-rival] ALL PASSED");
