// 验证 v3 政治化转会提案桌（5 槽位）、默认自动托管与切回手动、以及双端办公室入口。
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

// 1. 默认自动托管开启，支持随时切回手动再切回托管
{
  const s = fresh();
  const del = E.ensureDelegation(s);
  assert.deepEqual({ ...del }, { roster: true, operations: true, medical: true });

  assert.ok(E.setDelegation(s, "roster", false).ok);
  assert.ok(E.setDelegation(s, "operations", false).ok);
  assert.ok(E.setDelegation(s, "medical", false).ok);
  assert.deepEqual(
    { ...E.ensureDelegation(s) },
    {
      roster: false,
      operations: false,
      medical: false,
    },
  );

  // 切回大名单自动托管时释放手工锁定
  s.director.registration = { season: 1, league: s.league, keys: [] };
  assert.ok(E.setDelegation(s, "roster", true).ok);
  assert.equal(s.director.registration, undefined);
}

// 2. 夏窗 T03 自动生成 5 份政治化转会提案并缓存；暗查、驳回、力保均产生真实政治后果
{
  const s = fresh();
  s.round = 3;
  s.ap = 2;
  const items = E.ensurePoliticalProposals(s);
  assert.equal(items.length, 5);
  assert.deepEqual(
    Array.from(items.map((x) => x.slot)),
    ["coach_pick", "scout_gem", "owner_wish", "agent_bundle", "squad_cleanse"],
  );
  // 同一窗口幂等缓存不重抽
  const again = E.ensurePoliticalProposals(s);
  assert.deepEqual(
    Array.from(again.map((x) => x.id)),
    Array.from(items.map((x) => x.id)),
  );

  // 去明牌校验：主帅钦点卡面绝不提前剧透回扣陷阱标签
  const coachProp = items.find((x) => x.slot === "coach_pick");
  assert.equal(coachProp.badge, "主帅钦点");
  assert.ok(!coachProp.pitch.includes("回扣把柄"));

  // 暗查主帅钦点提案 → 消耗 1 AP 并产出 dirt_kickback
  const inv = E.actOnProposal(s, coachProp.id, "investigate");
  assert.ok(inv.ok && inv.success);
  assert.equal(s.ap, 1);
  assert.ok(E.listLeverage(s).some((c) => c.code === "dirt_kickback"));

  // 驳回主帅提案 → 主帅关系 −6，且驳回后禁止再暗查或二次表态
  const relBefore = s.coach.relation;
  const rejCoach = E.actOnProposal(s, coachProp.id, "reject");
  assert.ok(rejCoach.ok);
  assert.equal(s.coach.relation, relBefore - 6);
  assert.equal(coachProp.status, "rejected");
  assert.equal(E.actOnProposal(s, coachProp.id, "investigate").ok, false);

  // 公开力保清洗目标（reject squad_cleanse） → 更衣室 +4 + 获得更衣室誓言筹码
  const cleanseProp = items.find((x) => x.slot === "squad_cleanse");
  const lockBefore = s.lockerRoom;
  const keepRes = E.actOnProposal(s, cleanseProp.id, "reject");
  assert.ok(keepRes.ok);
  assert.equal(s.lockerRoom, Math.min(100, lockBefore + 4));
  assert.ok(E.listLeverage(s).some((c) => c.code === "favor_locker_owe"));

  // 批准经纪暗门提案 → 开启谈判并背上未偿血债
  const agentProp = items.find((x) => x.slot === "agent_bundle");
  const appRes = E.actOnProposal(s, agentProp.id, "approve");
  assert.ok(appRes.ok);
  assert.ok(s.negotiation);
  assert.ok(E.listLeverage(s).some((c) => c.kind === "debt"));
}

// 3. 双端共用总监办公室（含微信小游戏）包含权力筹码与托管设置页
{
  const s = fresh();
  const rootDesk = E.directorDesk(s, "home");
  assert.ok(rootDesk.some((x) => x.page === "intrigue"));
  const subDesk = E.directorDesk(s, "intrigue");
  assert.ok(subDesk.some((x) => x.label.includes("筹码手牌")));
  assert.ok(subDesk.some((x) => x.label.includes("自动托管")));
}

// 4. 关窗冷处理追责：夏窗 T04 结束对主帅钦点 / 主席点名装瞎不表态，自动扣关系与信任
{
  const s = fresh();
  s.round = 4;
  const items = E.ensurePoliticalProposals(s);
  assert.ok(items.some((x) => x.slot === "coach_pick" && x.status === "open"));
  assert.ok(items.some((x) => x.slot === "owner_wish" && x.status === "open"));
  const relBefore = s.coach.relation;
  const trustBefore = s.trust;
  const notes = E.settleIgnoredProposals(s);
  assert.ok(notes.length >= 2);
  assert.equal(s.coach.relation, relBefore - 5);
  assert.equal(s.trust, trustBefore - 4);
  assert.ok(
    items
      .filter((x) => x.slot === "coach_pick" || x.slot === "owner_wish")
      .every((x) => x.status === "rejected"),
  );
}

console.log("[test-proposals] ALL PASSED");
