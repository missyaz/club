// 用发布包回放 §9.3。两条分支从同一开局出发，只切换诱因，不直接写入伏笔。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const context = vm.createContext({ console });
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(
  script.replace("const Engine = {", "const Engine = {pushEventInstance,"),
  context,
);
const E = context.FD_ENGINE;

function success(result) {
  assert.ok(result.ok, result.message);
}

// 只固定抽中哪张初始事件卡。文案、目标、选项和结算沿用真实事件定义。
function choose(s, no: number, option: number) {
  const event = E.EVENTS_DATA.find((e) => e.no === no);
  assert.ok(event.rounds.includes(s.round) && event.when(s), event.id);
  E.pushEventInstance(s, event, event.build(s), false);
  const card = s.inboxEvents.at(-1);
  success(E.resolveEvent(s, card.uid, option));
  return card.args;
}

function replay(
  id: string,
  start: number,
  due: number,
  act: (s, triggered: boolean) => any,
  happened: (s) => boolean,
  verify: (s, info, control) => void,
) {
  E.setRng(() => 0.01);
  const base = E.newGame("eng_man_red");
  base.cash = 500;
  base.wageCap = 10000;
  base.round = start;
  let control;
  for (const triggered of [false, true]) {
    const s = JSON.parse(JSON.stringify(base));
    const info = act(s, triggered);
    const pending = () =>
      id === "sponsor_default"
        ? s.sponsor.collapseAt
        : s.delayedFlags.find((f) => f.flagId === id)?.triggerAfterTurn;
    assert.equal(pending() ?? null, triggered ? due : null, id);
    // 避开无关回合的随机决策，按相同随机序列检查到期前一轮和到期轮。
    E.setRng(() => 0.01);
    s.round = due - 1;
    E.beginRound(s);
    assert.ok(!happened(s), id + " 提前发生");
    s.round = due;
    E.beginRound(s);
    assert.equal(happened(s), triggered, id);
    if (triggered) verify(s, info, control);
    else control = s;
    const saved = JSON.stringify(s);
    E.beginRound(s);
    assert.ok(JSON.stringify(s) === saved, id + " 重复结算");
  }
}

function resolveFlag(s, id: string, choice: number) {
  const card = s.inboxEvents.find((e) => e.eventId === "flag_" + id);
  success(E.resolveEvent(s, card.uid, choice));
  return card.args;
}

const flagCard = (s) => s.inboxEvents.some((e) => e.isFlag);
const news = (keyword: string) => (s) =>
  s.news.some((entry) => entry.text.includes(keyword));

replay(
  "injury_bomb",
  4,
  6,
  (s, trigger) => choose(s, 3, trigger ? 2 : 0),
  flagCard,
  (s) => {
    const args = resolveFlag(s, "injury_bomb", 0);
    assert.equal(args.pid, "mkt_07");
    assert.equal(E.findPlayer(s, args.pid).injuredRounds, 2);
  },
);

replay(
  "unhappy_star",
  5,
  7,
  (s, trigger) => {
    E.setRng(() => 0.9);
    return choose(s, 7, trigger ? 2 : 0);
  },
  flagCard,
  (s, info) => {
    const before = s.lockerRoom;
    const args = resolveFlag(s, "unhappy_star", 2);
    assert.equal(args.pid, info.pid);
    assert.equal(s.lockerRoom, before - 8);
  },
);

replay(
  "media_leak_backfire",
  1,
  3,
  (s, trigger) => {
    s.staff.pr.level = trigger ? 1 : 3;
    E.setRng(() => 0.7);
    assert.equal(E.apMediaOp(s, "hit_coach").ok, !trigger);
  },
  flagCard,
  (s) => {
    const before = s.coach.relation;
    resolveFlag(s, "media_leak_backfire", 1);
    assert.equal(s.coach.relation, before - 22);
  },
);

replay(
  "kickback_audit",
  3,
  5,
  (s, trigger) => choose(s, 1, trigger ? 0 : 1),
  flagCard,
  (s) => {
    const before = s.coach.power;
    resolveFlag(s, "kickback_audit", 0);
    assert.equal(s.coach.power, before - 18);
  },
);

replay(
  "tour_burnout",
  2,
  5,
  (s, trigger) => {
    // 固定世界赛程与巡回剧情，让两个分支经历相同的普通比赛。
    s.career.sim.seed = 1;
    s.newgenSeed = 1;
    success(E.selectTour(s, 3));
    assert.equal(s.director.tour.story, 0);
    success(E.settleTour(s, trigger));
  },
  news("三名主力肌肉拉伤"),
  (s, _, control) => {
    // 同轮比赛也可能伤人。保留对照组的伤停，只允许额外三名可出场主力各伤停两轮。
    const injuries = (team) => new Map(team.squad.map(p => [p.player_id, p.injuredRounds]));
    const expected = injuries(control);
    const starters = E.selectBestXI(control).xi.slice(0, 3);
    assert.equal(starters.length, 3);
    for (const p of starters) {
      assert(!p.injuredRounds);
      expected.set(p.player_id, 2);
    }
    assert.deepEqual(injuries(s), expected);
  },
);

replay(
  "wonderkid_head_turned",
  4,
  9,
  (s, trigger) => {
    const line = E.generateDeadlineBoard(s).lines.find((l) => l.id === "bid");
    const p = E.findPlayer(s, line.playerId);
    p.age = 21;
    p.potential = 92;
    success(E.resolveDeadlineLine(s, line.id, !trigger));
    return { id: p.player_id, price: p.market_value_m };
  },
  news("训练消极"),
  (s, info) =>
    assert.equal(
      E.findPlayer(s, info.id).market_value_m,
      Math.round(info.price * 5) / 10,
    ),
);

replay(
  "captain_mutiny",
  2,
  4,
  (s, trigger) => {
    const first = s.squad[0];
    s.round = 1;
    success(E.appointCaptain(s, first.player_id));
    s.round = 2;
    const replacement = s.squad
      .slice(1)
      .find((p) => (E.faction(s, p) !== E.faction(s, first)) === trigger);
    success(E.appointCaptain(s, replacement.player_id));
    return s.lockerRoom;
  },
  news("联合抗议"),
  (s, before) => assert.equal(s.lockerRoom, before - 15),
);

replay(
  "agent_favor_due",
  3,
  8,
  (s, trigger) => {
    const index = E.agencyOf(E.availableTargets(s)[0]);
    s.round = 2;
    if (trigger) success(E.callAgent(s, index));
    s.round = 3;
    success(E.callAgent(s, index));
    return index;
  },
  news("请在本窗签下"),
  (s, index) => {
    assert.equal(s.director.favor, index);
    assert.equal(E.agencyOf(E.getTargetDef(s, s.director.favorTarget)), index);
  },
);

replay(
  "sponsor_default",
  1,
  7,
  (s, trigger) => success(E.chooseSponsor(s, trigger ? "risky" : "safe")),
  (s) => s.inboxEvents.some((e) => e.no === 13),
  (s) => {
    const crisis = s.inboxEvents.find((e) => e.no === 13);
    success(E.resolveEvent(s, crisis.uid, 0));
    assert.equal(s.sponsor.tailAmount, 0);
    assert.ok(s.sponsor.collapsed);
  },
);

replay(
  "tax_audit",
  1,
  3,
  (s, trigger) => {
    success(E.useFinancialLever(s, "naming_rights"));
    if (trigger) success(E.useFinancialLever(s, "tv_rights"));
    return s.cash;
  },
  news("罚款 €5M"),
  (s, cash) => assert.equal(s.cash,
    Math.round((cash + E.clubOperations(s).ticketPolicy.seasonTotalCash - 5) * 10) / 10),
);

replay(
  "backup_coach_leak",
  1,
  3,
  (s, trigger) => {
    s.espionage.moleRole = trigger ? "pr" : null;
    success(E.contactBackup(s, E.coachMarket(s)[0].coach_id));
    return s.trust;
  },
  news("消息见报"),
  (s, trust) => {
    assert.equal(s.coach.relation, 0);
    assert.equal(s.trust, trust - 12);
  },
);

replay(
  "ex_coach_revenge",
  1,
  4,
  (s, trigger) => {
    if (!trigger) return;
    const name = s.coach.name;
    success(E.fireCoach(s));
    success(E.hireInterim(s));
    return name;
  },
  news("播客批评"),
  (s, name) => assert.ok(news(name + " 在播客")(s)),
);

console.log("十二条因果链的实际诱因、到期轮、后果、无诱因及重复结算对照通过");
