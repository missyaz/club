// 验证 v3 单季筹码账本（把柄/人情/血债）、暗查取证、季末清零、事件与截止日亮牌破局。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const html = fs.readFileSync("index.html", "utf8");
const env = vm.createContext({ console });
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  script.replace(
    "const Engine = {",
    "const Engine = { pushEventInstance, generateDeadlineBoard, ownerBeginRoundHook,",
  ),
  env,
);
const E = env.FD_ENGINE;

function fresh(club = "eng_man_red") {
  E.setRng(() => 0.1);
  return E.newGame(club);
}

// 1. 筹码上限 6 张、血债不可丢弃、满额优先替换低强度非血债
{
  const s = fresh();
  assert.equal(E.listLeverage(s).length, 0);

  const g1 = E.grantLeverage(s, "debt_owed", { title: "血债A", silent: true });
  assert.ok(g1.ok);
  assert.equal(E.discardLeverage(s, g1.card.id).ok, false);

  E.grantLeverage(s, "dirt_kickback", { strength: 3, silent: true });
  E.grantLeverage(s, "dirt_mole_tape", { strength: 3, silent: true });
  E.grantLeverage(s, "dirt_coach_affair", { strength: 1, silent: true });
  E.grantLeverage(s, "favor_owner_owe", { strength: 3, silent: true });
  E.grantLeverage(s, "favor_locker_owe", { strength: 2, silent: true });
  assert.equal(E.listLeverage(s).length, 6);

  // 第 7 张应自动替换 strength 最低的非血债（dirt_coach_affair）
  const g7 = E.grantLeverage(s, "dirt_press_wave", { strength: 2, silent: true });
  assert.ok(g7.ok);
  assert.equal(E.listLeverage(s).length, 6);
  assert.ok(!E.listLeverage(s).some((c) => c.code === "dirt_coach_affair"));
  assert.ok(E.listLeverage(s).some((c) => c.code === "dirt_press_wave"));
  assert.ok(E.listLeverage(s).some((c) => c.kind === "debt"));

  // 普通把柄可手动销毁
  const wave = E.listLeverage(s).find((c) => c.code === "dirt_press_wave");
  assert.ok(E.discardLeverage(s, wave.id).ok);
  assert.equal(E.listLeverage(s).length, 5);
}

// 2. 暗查取证 AP 动作、防同轮重复与带把柄敲打主帅
{
  const s = fresh();
  s.round = 5;
  s.ap = 2;
  s.coach.power = 72;
  E.setRng(() => 0.05); // 必定成功

  const r1 = E.apInvestigate(s, "coach_kickback");
  assert.ok(r1.ok && r1.success);
  assert.equal(s.ap, 1);
  assert.ok(E.listLeverage(s).some((c) => c.code === "dirt_kickback"));

  // 同回合不可重复同一暗查
  const dup = E.apInvestigate(s, "coach_kickback");
  assert.equal(dup.ok, false);

  // 拍桌用把柄敲打主帅：大幅压制话语权 −30 且信任 +4
  const card = E.listLeverage(s).find((c) => c.code === "dirt_kickback");
  const trustBefore = s.trust;
  const hit = E.apLeverageCoach(s, card.id);
  assert.ok(hit.ok);
  assert.equal(s.ap, 0);
  assert.equal(s.coach.power, 42);
  assert.equal(s.trust, Math.min(100, trustBefore + 4));
  assert.equal(E.listLeverage(s).length, 0);
}

// 3. 金丝雀钓鱼抓内鬼留暗棋 & 事件金色【亮牌破局】
{
  const s = E.startScenario("defuse");
  s.round = 5;
  s.espionage.caughtRole = "pr";
  const disp = E.resolveCaughtMole(s, "asset");
  assert.ok(disp.ok);
  const tape = E.listLeverage(s).find((c) => c.code === "dirt_mole_tape");
  assert.ok(tape && tape.strength === 3);

  // 触发事件 #4（发布会甩锅），验证可匹配金色亮牌破局
  const evDef = E.EVENTS_DATA.find((e) => e.no === 4);
  const out = evDef.build(s);
  E.pushEventInstance(s, evDef, out, false);
  const inst = s.inboxEvents.at(-1);
  const match = E.leverageOptionForEvent(s, inst);
  assert.ok(match && match.cardId === tape.id);

  const pwrBefore = s.coach.power;
  const res = E.resolveEventWithLeverage(s, inst.uid, tape.id);
  assert.ok(res.ok);
  assert.equal(s.coach.power, Math.max(0, pwrBefore - 20));
  assert.ok(!s.inboxEvents.some((e) => e.uid === inst.uid));
  assert.equal(E.listLeverage(s).length, 0);
}

// 4. 截止日免耗时亮牌破局
{
  const s = fresh();
  s.round = 4;
  E.generateDeadlineBoard(s);
  const openTargetLine = s.deadlineBoard.lines.find(
    (l) => l.status === "open" && l.target,
  );
  assert.ok(openTargetLine);
  const feeBefore = openTargetLine.fee;
  const hoursBefore = s.deadlineBoard.hoursLeft;
  const g = E.grantLeverage(s, "dirt_fake_bid", { silent: true });
  const r = E.playLeverageOnDeadline(s, openTargetLine.id, g.card.id);
  assert.ok(r.ok);
  assert.ok(openTargetLine.fee < feeBefore);
  assert.equal(s.deadlineBoard.hoursLeft, hoursBefore); // 免耗时
  assert.equal(openTargetLine.priority, true);
}

// 4.5 用「假报价拆穿档案」反手抵消经纪人血债
{
  const s = fresh();
  const debt = E.grantLeverage(s, "debt_owed", {
    title: "经纪人血债",
    target: "agent",
    silent: true,
  });
  const dirt = E.grantLeverage(s, "dirt_fake_bid", { silent: true });
  assert.equal(E.listLeverage(s).length, 2);
  const res = E.counterDebtWithDirt(s, debt.card.id, dirt.card.id);
  assert.ok(res.ok);
  assert.equal(E.listLeverage(s).length, 0);
}

// 5. 季末跨季全额清零手牌（含把柄、人情、血债）
{
  const s = fresh();
  E.grantLeverage(s, "dirt_kickback", { silent: true });
  E.grantLeverage(s, "favor_owner_owe", { silent: true });
  E.grantLeverage(s, "debt_owed", { silent: true });
  assert.equal(E.listLeverage(s).length, 3);

  s.table.player.pts = 95;
  s.round = 12;
  E.runAudit(s);
  assert.ok(E.nextSeason(s).ok);
  assert.equal(s.season, 2);
  assert.equal(E.listLeverage(s).length, 0);
}

console.log("[test-leverage] ALL PASSED");
