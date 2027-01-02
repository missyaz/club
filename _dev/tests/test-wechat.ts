// 用真实构建产物回放触摸坐标，替换设备接口，不替换游戏引擎。
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
// 模拟微信用户目录，保留多档及最近打开的文件名，重启时不清空。
const storage = new Map<string, string>();
const writes: string[] = [];
let animation: (now: number) => void;
let frames = 0;
let pitchSetups = 0;
let rejectFrame = false;
const first = "local/career.json";
const readSaved = (path = first) => JSON.parse(storage.get(path));
let shared = "",
  touch,
  hide,
  show;
const labels = new Map<string, number>();
let clock,
  now = 1000;
class GameClock extends Date {
  static now() {
    return now;
  }
}
const canvas = () => ({
  getContext: () => ({
    arc() {},
    ellipse() {},
    translate() {},
    setTransform() {
      pitchSetups++;
    },
    restore() {},
    save() {},
    fill() {},
    drawImage() {
      frames++;
    },
    scale() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fillRect(x, y, w) {
      if (w === 390) labels.clear();
    },
    measureText(text) {
      return { width: text.length * 14 };
    },
    fillText(text, x, y) {
      // 按钮已构造，实际首屏绘制到中途失败。大厅重绘仍使用同一画布。
      if (rejectFrame && (text === "推进回合" || text === "求职中心")) {
        rejectFrame = false;
        throw Error("首屏绘制中断");
      }
      labels.set(text, y);
    },
  }),
  toTempFilePath: ({ success }) => success({ tempFilePath: "poster.png" }),
});
const wx = {
  loadSubpackage: ({ success }) => success(),
  createCanvas: canvas,
  getWindowInfo: () => ({
    windowWidth: 390,
    windowHeight: 844,
    pixelRatio: 2,
    statusBarHeight: 24,
  }),
  env: { USER_DATA_PATH: "local" },
  getFileSystemManager: () => ({
    writeFileSync: (path, body) => {
      writes.push(path);
      storage.set(path, body);
    },
    readFileSync: (path) => storage.get(path),
    readdirSync: (dir) =>
      [...storage.keys()].map((path) => path.slice(dir.length + 1)),
  }),
  onTouchEnd: (listener) => {
    touch = listener;
  },
  onHide: (f) => {
    hide = f;
  },
  onShow: (f) => {
    show = f;
  },
  shareAppMessage: (options) => {
    shared = options.imageUrl;
  },
};
function boot(hasFrames = false) {
  const context = vm.createContext({
    console,
    wx,
    requestAnimationFrame: hasFrames ? callback => {
      animation = callback;
    } : undefined,
    Date: GameClock,
    setInterval: (listener) => {
      clock = listener;
    },
    require: (file) =>
      vm.runInContext(fs.readFileSync("wechat-dist/" + file, "utf8"), context),
  });
  vm.runInContext(fs.readFileSync("wechat-dist/game.js", "utf8"), context);
  context.FD_ENGINE.setRng(() => 0.35);
  return context.FD_ENGINE;
}
function tap(x, y) {
  touch({ changedTouches: [{ clientX: x, clientY: y }] });
}
function select(label, x = 60) {
  // 与真机一样只通过触摸翻页，不调用游戏引擎完成动作。
  const find = () => [...labels.keys()].find((k) => k.startsWith(label));
  let key = find();
  const pages = [...labels.keys()]
    .find((k) => /^\d+ \/ \d+$/.test(k))
    .split(" / ")
    .map(Number);
  for (let i = pages[0]; !key && i < pages[1]; i++) {
    tap(335, 771);
    key = find();
  }
  assert(key, label + " 不在页面 " + JSON.stringify([...labels.keys()]));
  const y = labels.get(key);
  tap(x, y);
  return y;
}
function visibleText(prefix) {
  return [...labels.keys()].some((key) => key.startsWith(prefix));
}
// 第二触命中原坐标，第三触模拟手指轻微偏移；总时长超过一次双触间隔。
function rapidLobbyTaps(label: string) {
  now += 500;
  const count = storage.size;
  const y = select(label);
  now += 220;
  tap(60, y);
  now += 220;
  tap(66, y + 3);
  assert.equal(storage.size, count, label + " 连点不能开档");
  now += 500;
}
function checkRestore() {
  const engine = boot();
  const second = "local/career-2.json";
  const recent = "local/active-career.txt";
  const original = engine.newGame("eng_man_red");
  const legacy = engine.newGame("esp_mad_white");
  // v5 于首次加载时补齐世界与总监状态，禁止在试读阶段回写。
  legacy.v = 5;
  delete legacy.world;
  delete legacy.director;
  const good = JSON.stringify(legacy, null, 2);
  const missingMoments = {
    ...original,
    vipBoxReport: {
      season: original.season,
      round: original.round,
      stageLabel: "联赛",
      result: "W",
      bossLine: "继续努力",
    },
  };
  // 首屏还在办公桌时，缺少战线列表的坏档也会在下一次计时触发异常。
  for (const [partial, reason] of [
    [
      {
        career: {
          ...original.career,
          sim: { ...original.career.sim, terms: null },
        },
      },
      "生涯时间",
    ],
    [
      { round: 4, deadlineBoard: { season: 1, round: 4, hoursLeft: 1 } },
      "截止日",
    ],
    [{ inboxEvents: [{ uid: "pending" }] }, "待决事件"],
    [{ round: 12, audit: {} }, "赛季终审"],
  ] as const) {
    const raw = JSON.stringify({ ...original, ...partial });
    storage.set(first, raw);
    boot();
    select("继续生涯");
    assert([...labels.keys()].some((text) => text.includes(reason)));
    clock();
    hide();
    assert.deepEqual(writes, []);
    assert.equal(storage.get(first), raw);
  }
  for (const fromMenu of [false, true]) {
    for (const failPaint of [false, true]) {
      const bad = JSON.stringify(
        failPaint ? original : missingMoments,
        null,
        2,
      );
      storage.set(first, fromMenu ? good : bad);
      storage.set(second, fromMenu ? bad : good);
      storage.set(recent, "career.json");
      const files = new Map(storage);
      writes.length = 0;
      boot();
      if (fromMenu) select("切换生涯");
      const action = fromMenu ? "档 2 · " : "继续生涯";
      for (let retry = 0; retry < 2; retry++) {
        rejectFrame = failPaint;
        select(action);
        assert(!rejectFrame);
        const reason = failPaint ? "首屏绘制中断" : "VIP 战报";
        assert(visibleText("读档失败，已保留原存档 · " + reason));
        now += 5000;
        clock();
        hide();
        clock();
        show();
        assert(visibleText(action));
        assert.deepEqual(writes, []);
        assert.deepEqual(storage, files);
      }
      // 失败后仍能切换到正常档，首次业务操作才保存该档的迁移结果。
      if (!fromMenu) select("切换生涯");
      now += 500;
      select(fromMenu ? "档 1 · " : "档 2 · ");
      const target = fromMenu ? first : second;
      assert(visibleText(legacy.clubName + " · T1"));
      assert.equal(storage.get(target), good);
      assert.deepEqual(writes, fromMenu ? [] : [recent]);
      assert.equal(storage.get(recent), target.slice("local/".length));
      writes.length = 0;
      select("媒体与论坛");
      assert.deepEqual(writes, [target]);
      assert(readSaved(target).world.id);
      assert.equal(storage.get(fromMenu ? second : first), bad);
      boot();
      select("继续生涯");
      assert(visibleText(legacy.clubName + " · T1"));
      assert.deepEqual(writes, [target]);
    }
  }
  storage.clear();
  writes.length = 0;
}
checkRestore();

// 与 Edge 使用相同球队和决策，全部动作通过打包后的画布按钮执行。
function checkWorldOffice() {
  const engine = boot();
  select("英超 · 曼联");
  select("就任总监");
  const before = readSaved();
  const id = before.clubId;
  const operations = () => readSaved().career.sim.clubs[id].operations;
  function office(label: string) {
    select("办公室总览");
    select(label);
  }
  select("总监办公室");
  select("俱乐部建设与经营");
  select("设施工程");
  select("确认开工 · 球场");
  assert.equal(operations().building.stadium, 3);
  assert.equal(readSaved().cash, before.cash - 10);
  assert.equal(readSaved().ffpMargin, before.ffpMargin);
  office("俱乐部建设与经营");
  select("海外市场");
  select("确认推广亚洲");
  assert.equal(operations().campaigns[0].fee, 3);
  assert.equal(readSaved().cash, before.cash - 13);
  assert.equal(readSaved().ffpMargin, before.ffpMargin - 3);
  office("俱乐部建设与经营");
  select("主场定价与票房");
  select("改为优惠票价");
  assert.equal(operations().ticket, 0);
  office("俱乐部建设与经营");
  select("董事会多年计划");
  select("提出三年计划");
  select("提交董事会");
  assert(visibleText("董事会还价"));
  select("双方确认签订");
  assert.equal(operations().plans[0].bonus, 3);
  office("大名单与医疗");
  select("联赛报名");
  select("使用自动建议");
  const initial = readSaved().director.rosterDraft.keys.length;
  select("✓ ");
  assert.equal(readSaved().director.rosterDraft.keys.length, initial - 1);
  select("提交报名");
  const keys = readSaved().director.registration.keys;
  assert.equal(keys.length, initial - 1);
  hide();
  boot();
  select("继续生涯");
  select("总监办公室");
  select("大名单与医疗");
  assert(visibleText("联赛报名 · " + keys.length));
  assert.deepEqual(readSaved().director.registration.keys, keys);
  assert.equal(operations().building.stadium, 3);
  assert.equal(operations().plans[0].bonus, 3);
  office("历史馆与年度荣誉");
  select("年度颁奖");
  assert(visibleText("本季排名终审后颁奖"));
  office("总监任期与求职");
  select("主动辞职");
  select("确认辞职并保留生涯");
  select("推进下一回合");
  hide();
  boot();
  select("继续生涯");
  assert(visibleText("求职中心"));
  assert(visibleText("待业总监 · S1 T2"));
  const waiting = readSaved();
  assert.equal(waiting.round, 2);
  assert(waiting.career.sim.unemployed);
  const open = engine.vacanciesNow(waiting);
  const target = engine
    .worldClubList(waiting)
    .find(
      (c) =>
        c.league === "英冠" && c.prestige < 7000 && open.includes(c.clubId),
    );
  select(target.league + " · " + target.name);
  select("投递简历");
  const responses = {
    oil_tycoon: "引进即战力球星",
    member_club: "提拔本土青训",
    smart_us: "低价签年轻球员",
    impatient_family: "给老板指定的人选机会",
  };
  select(responses[engine.ownerArchetypeId(target.clubId)]);
  select("接受聘书");
  const appointed = readSaved();
  assert.equal(appointed.world.id, before.world.id);
  assert.equal(appointed.clubId, target.clubId);
  assert.equal(appointed.round, 2);
  assert.equal(appointed.career.sim.terms.length, 2);
  assert.equal(operations().building.stadium, 3);
  assert(!appointed.career.sim.clubs[target.clubId].operations.building);
  assert(!storage.has("local/career-2.json"));
  storage.clear();
  writes.length = 0;
}
checkWorldOffice();

// 用微信分包的实际引擎构造十季待业档，再让画布和文件系统走真实的读档、前后台与重试路径。
function checkLongCareerRestore() {
  const engine = boot();
  const state = engine.newGame("eng_man_red");
  assert(engine.leaveOffice(state).ok);
  for (let turn = 1; turn < 120; turn++)
    assert(engine.advanceUnemployed(state).ok);
  const raw = JSON.stringify(state);
  const awards = state.career.sim.heritage.awards;
  assert.equal(Object.keys(awards).length, 10);
  storage.set(first, raw);
  writes.length = 0;
  boot();
  rejectFrame = true;
  select("继续生涯");
  assert(visibleText("读档失败，已保留原存档 · 首屏绘制中断"));
  clock();
  hide();
  show();
  assert.deepEqual(writes, []);
  assert.equal(storage.get(first), raw);
  select("继续生涯");
  assert(visibleText("世界 S10 · T12"));
  assert.deepEqual(writes, []);
  select("历史馆");
  select("年度颁奖");
  assert(visibleText("S10 年度颁奖"));
  assert(visibleText("金球奖 · " + awards[10].gold.name));
  select("上一季");
  assert(visibleText("S9 年度颁奖"));
  hide();
  assert.deepEqual(
    readSaved().career.sim.heritage.awards,
    JSON.parse(JSON.stringify(awards)),
  );
  storage.clear();
  writes.length = 0;
}
checkLongCareerRestore();

// 模拟没有浏览器 window 的微信画布，按真实点击进入、暂停到中场、继续并自动入账。
{
  const engine = boot();
  const game = engine.newGame("eng_man_red");
  game.round = 4;
  game.inboxEvents = [];
  storage.set(first, JSON.stringify(game));
  boot(true);
  select("继续生涯");
  select("逐场观赛");
  select("实时观赛");
  assert(visibleText("全场 1×"), "首次观赛应全场恒速 1×");
  select("倍速");
  select("倍速");
  // 三个触摸区域共用一行。暂停在动作中途，切换观察方式不能重置进度或覆盖原倍速。
  animation(now);
  now += 50;
  animation(now);
  select("暂停观赛");
  const stopped = readSaved().liveMatch;
  assert(stopped.fraction > 0);
  select("全场 4×");
  select("快看 8×");
  select("速览 24×");
  select("慢放 关", 190);
  select("轨迹 关", 310);
  const watched = readSaved().liveMatch;
  assert.equal(watched.density, "full");
  assert(visibleText("倍速 · 2×") && visibleText("全场 2×"), "显示的速度应计入慢放倍率");
  assert(watched.slow && watched.analysis && watched.paused);
  assert.equal(watched.speed, 4);
  assert.equal(watched.fraction, stopped.fraction);
  select("慢放 开", 190);
  select("轨迹 开", 310);
  select("继续观赛");
  // 恢复前台后的首帧只重建时钟起点，后台两分钟不计入比赛。
  hide();
  now += 120000;
  show();
  animation(now);
  select("暂停观赛");
  assert.equal(readSaved().liveMatch.fraction, stopped.fraction);
  select("继续观赛");
  const playUntil = (button: string) => {
    // 4 倍速逐帧走完每个动作，单个半场最多容纳 10 分钟的 1 倍速内容。
    for (let i = 0; i < 3000 && !visibleText(button); i++) {
      now += 50;
      animation(now);
    }
    assert(visibleText(button));
  };
  playUntil("信任主帅");
  const beforeChoice = pitchSetups;
  select("信任主帅");
  // 未推进下一帧时就应刷新 45′ 的画布，下一分钟继续使用这张画布。
  assert.equal(pitchSetups, beforeChoice + 1);
  assert(visibleText("主帅 · "));
  playUntil("下一场");
  assert.equal(pitchSetups, beforeChoice + 1);
  assert(visibleText("门票确认 · FFP"));
  assert(visibleText("已写入长期记忆"));
  select("重播本场");
  select("直达终场");
  select("下一场");
  assert(visibleText("实时观赛"));
  assert.equal(readSaved().director.replays.length, 1);
  assert(frames > 100);
  storage.clear();
  writes.length = 0;
}
// 时钟专项也经过真实触摸、半场、终场和重播。完整回归继续验证整季经营与转职。
if (process.argv.includes("--studio")) {
  console.log("微信演播室检查通过", { frames, pitchSetups });
  process.exit(0);
}

// 错误输入只显示读档失败，不自动另开新档。
for (const raw of ["{", JSON.stringify({ round: 9 })]) {
  storage.set(first, raw);
  boot();
  select("继续生涯");
  assert(visibleText("读档失败"));
  assert.equal(storage.get(first), raw);
  assert.deepEqual(writes, []);
}
// 读档失败后可以另开生涯。保留坏档原文，浏览球队后回到同一页。
const invalid = storage.get(first);
select("中超 · 梅州客家");
select("‹ 重新选队");
assert(visibleText("中超 · 梅州客家"));
select("中超 · 梅州客家");
select("就任总监");
assert.equal(storage.get(first), invalid);
assert.equal(readSaved("local/career-2.json").clubName, "梅州客家");
select("完整战报与积分榜");
select("联赛积分榜");
assert(visibleText("中超 · 已赛 0 / 30 轮"));
tap(350, 822);
assert(visibleText("中超 · 本土培养"));
assert(visibleText("外援首发"));
storage.clear();
const seasonEngine = boot();
select("英超 · 曼联");
select("就任总监");
const tab = (x) => tap(x, 822);
tab(350);
select("制服组任免");
assert(visibleText("首席球探"));
tab(350);
select("财报与收支");
assert(visibleText("现金"));
tab(195);
select("青训中心");
assert(visibleText("设施 "));
tab(30);
select("媒体与论坛");
select("球迷论坛");
assert(visibleText("‹ 返回媒体"));
tab(110);
select("一线队委托");
select("周薪上限");
select("派遣一线队球探 · 中卫");
hide();
const before = readSaved();
// 本赛程中曼联终审前四且收到邀约，用同一份档案核对留任和跳槽后的国脚名单。
before.career.sim.seed = 100;
storage.set(first, JSON.stringify(before));
boot();
select("继续生涯");
assert.equal(readSaved().ap, before.ap);
assert.equal(before.director.trips[0].q.position, "中卫");
assert.equal(before.director.trips[0].q.wage, 50);
show();
let watched = false;
let signed = false,
  timed = false,
  legacyIntake = false,
  vipPlayed = false,
  vipSkipped = false;
for (let i = 0; i < 70; i++) {
  const s = readSaved();
  if (s.round === 12 || s.gameOver) break;
  if (s.liveMatch) {
    assert(s.liveMatch.timeline.focus);
    if (!watched) {
      select("实时观赛");
      select("倍速");
      // 老设备只有秒级定时器，使用与画布相同的时钟，等待真实中场按钮出现。
      for (let n = 0; n < 300 && !visibleText("信任主帅"); n++) {
        now += 1000;
        clock();
      }
      assert(visibleText("信任主帅"));
      assert.equal(readSaved().liveMatch.phase, "halftime");
      select("信任主帅");
      select("直达终场");
      assert(readSaved().director.replays.some(t => t.seed === s.liveMatch.timeline.seed));
      select(visibleText("下一场") ? "下一场" : "返回工作台");
      watched = true;
    } else select("跳过本赛段");
    continue;
  }
  if (visibleText("VIP 包厢 · ")) {
    const vip = s.vipBoxReport;
    if (!vipPlayed) {
      assert(visibleText(vip.moments[0].slice(0, 8)));
      hide();
      now += 5000;
      clock();
      show();
      for (let frame = 1; frame <= 3; frame++) {
        now += 1000;
        clock();
        assert(
          visibleText(frame === 3 ? "老板 · " : vip.moments[frame].slice(0, 8)),
        );
      }
      now += 1000;
      clock();
      vipPlayed = true;
      // 从同一次关键战的入口分别验证自动结束和跳过，赛季不一定有两场关键战。
      const played = readSaved();
      assert.equal(played.director.vipSeen, (s.season - 1) * 12 + s.round);
      storage.set(first, JSON.stringify(s));
      boot();
      select("继续生涯");
    }
    select("跳过演出");
    vipSkipped = true;
    const finished = readSaved();
    assert.equal(finished.director.vipSeen, (s.season - 1) * 12 + s.round);
    assert.deepEqual(finished.lastWindow, s.lastWindow);
    boot();
    select("继续生涯");
    assert(!visibleText("VIP 包厢 · "));
    select("完整战报");
    select("联赛 R");
    assert(visibleText("比分 "));
    select("‹ 返回完整战报");
    select("联赛积分榜");
    assert(visibleText("1 "));
    tab(30);
  } else if (s.round === 9 && !legacyIntake) {
    // 旧版 T9 读档不能凭空重发三名球员。
    delete s.director.intake;
    // 保持前半程市场门槛不变，模拟已有资历、达到目标后可收邀约的总监。
    s.career.reputation = 85;
    storage.set(first, JSON.stringify(s));
    boot();
    select("继续生涯");
    assert.equal(readSaved().round, 9);
    assert(!readSaved().director.intake?.length);
    legacyIntake = true;
  } else if (s.round === 3 && !signed) {
    const id =
      s.director.reports[0].ids.find((cid) => {
        const cand = seasonEngine.getTargetDef(s, cid);
        return (
          seasonEngine.canLoanInTarget(cand) &&
          seasonEngine.sellerProtectionTier(s, cand).allowInstallments
        );
      }) ||
      s.director.reports[0].ids.find((cid) =>
        seasonEngine.canLoanInTarget(seasonEngine.getTargetDef(s, cid)),
      ) ||
      s.director.reports[0].ids[0];
    const reportTarget = seasonEngine.getTargetDef(s, id);
    // 首次查看普通目标后立即重启，不经过 onHide 或下一次操作的保存。
    const target = seasonEngine.availableTargets(s).find((p) =>
      p.player_id.startsWith("mkt_"),
    );
    assert(!s.director.estimates[target.player_id]);
    tab(110);
    select("市场 · " + target.name + " ");
    const report = readSaved().director.estimates[target.player_id];
    assert(report, "仅浏览市场后，微信生涯文件缺少初评");
    assert(visibleText("能力 " + report.ca.range));
    boot();
    select("继续生涯");
    tab(110);
    select("市场 · " + target.name + " ");
    assert(visibleText("能力 " + report.ca.range));
    assert.deepEqual(readSaved().director.estimates[target.player_id], report);
    tab(110);
    select("报告 · " + reportTarget.name);
    // 目标详情中的基础期薪应在委托上限内，并与打开谈判时的首份报价一致。
    const quote = [...labels.keys()].find((line) => line.startsWith("报价 €"));
    select("实地考察");
    select("发起谈判");
    const offer = readSaved().negotiation.wage;
    assert(offer <= before.director.trips[0].q.wage);
    assert(quote.includes(`期薪 €${offer}K`));
    select("付款 · 全额");
    assert.equal(readSaved().negotiation.installmentYears, 2);
    select("加入出场 25 场");
    assert.equal(readSaved().negotiation.games, true);
    let loanId = id;
    if (!seasonEngine.canLoanInTarget(reportTarget)) {
      assert(![...labels.keys()].some((k) => k.startsWith("租入 · ")));
      select("结束谈判");
      tab(110);
      const loanCand = seasonEngine
        .availableTargets(readSaved())
        .find((p) => seasonEngine.canLoanInTarget(p) && p.asking_fee_m > 0);
      assert(loanCand, "市场应存在可租借的 C/D 级目标");
      loanId = loanCand.player_id;
      select("市场 · " + loanCand.name + " ");
      select("发起谈判");
    }
    select("租入 · 纯租借");
    const after = readSaved();
    assert(
      after.squad.some(
        (p) => p.player_id === loanId && p.incoming.mode === "simple",
      ),
    );
    assert(after.cash < s.cash);
    signed = true;
    tab(30);
  } else if (s.round === 4 && !timed) {
    tab(268);
    select("暂停截止日");
    now += 60000;
    clock();
    select("继续计时");
    assert.equal(readSaved().deadlineBoard.hoursLeft, 6);
    now += 30000;
    clock();
    assert([...labels.keys()].some((label) => label.includes("5小时30分")));
    // 暂停与后台都不推进倒计时，重进后从同一秒继续。
    hide();
    now += 90000;
    boot();
    select("继续生涯");
    tab(268);
    assert.equal(readSaved().deadlineBoard.hoursLeft, 5.5);
    select("加价 €2M");
    const raised = readSaved().deadlineBoard;
    assert.equal(raised.hoursLeft, 5);
    assert.equal(raised.lines.filter((l) => l.priority).length, 1);
    timed = true;
    tab(30);
  } else if (!s.coach) select("任命临时主帅");
  else if (s.round === 1 && !s.sponsor) select("赞助");
  else if (s.round === 2 && !s.director.tour) select("本国封闭");
  else if (s.round === 2 && !s.director.tour.done)
    select(
      ["安排休息", "结束巡回", "取消比赛", "暂不跟进"][s.director.tour.story],
    );
  else if (s.inboxEvents.length) {
    const event = s.inboxEvents[0];
    select(event.options[0].label.slice(0, 9));
  } else select("推进回合");
}
assert.equal(readSaved().round, 12);
assert(legacyIntake && vipPlayed && vipSkipped && watched);
assert(readSaved().audit.met && readSaved().audit.eliteOffers.length > 0);
const movement = readSaved().audit.promotion;
select("升降级与附加赛");
assert(visibleText("升入英超 · "));
assert(visibleText("降入英冠 · "));
assert(visibleText("决赛 · "));
select("‹ 返回赛季审计");
assert.deepEqual(readSaved().audit.promotion, movement);
select("成就墙");
assert(visibleText("成就墙 · "));
assert([...labels.keys()].some((key) => key.includes(" / 20")));
select("‹ 返回");
select("预览年度头版");
assert(visibleText("欧洲足球报"));
select("‹ 返回");
select("导出并分享");
assert.equal(shared, "poster.png");
assert(signed && timed);
// 同一份终审分两条路径测试。真实邀约可能三家都没有国脚，留任曼联要能看到非空归队结果。
const beforeDecision = storage.get(first);
select("留任 · 进入新赛季");
assert.equal(readSaved().round, 1);
const roster = readSaved().director.internationals;
assert(roster.length > 0);
tab(195);
select("国脚名单 · 第 2 季");
assert([...labels.keys()].some((key) => key.startsWith(roster[0].name)));
assert.deepEqual(readSaved().director.internationals, roster);

storage.set(first, beforeDecision);
boot();
select("继续生涯");
const offer = readSaved().audit.eliteOffers[0];
assert(offer);
select("跳槽 · " + offer.name + " ·");
const next = readSaved();
assert.equal(next.clubId, offer.clubId);
assert.equal(next.round, 1);
assert.equal(seasonEngine.worldSeason(next), 2);
// 跳槽名单严格对应新东家的国脚，不能沿用前任俱乐部名单。
const selected = next.squad.filter(
  (p) => p.nation && p.ability >= 75 && p.renown >= 5000,
);
assert.deepEqual(
  next.director.internationals.map((p) => p.id),
  selected.map((p) => p.player_id),
);
tab(195);
assert.equal(visibleText("国脚名单 · 第 2 季"), selected.length > 0);
if (selected.length) {
  select("国脚名单 · 第 2 季");
  assert(visibleText(selected[0].name));
  assert.deepEqual(
    readSaved().director.internationals,
    next.director.internationals,
  );
}

// 自定义档、剧本档和旧版 career.json 独立保存，重启后仍能选择任意一档。
const original = storage.get(first);
boot();
select("英超 · 曼联");
select("生涯设置");
assert(visibleText("草根逆袭 · "));
rapidLobbyTaps("自定义生涯");
select("-100M");
assert(visibleText("初始预算 €0M"));
select("+1M");
select("+1M");
assert(visibleText("初始预算 €2M"));
select("-1M");
select("更换老板");
select("调整难度 · 标准");
select("确认上任");
const custom = readSaved("local/career-2.json");
assert.equal(custom.cash, 1);
assert.equal(custom.ownerArchetype, "oil_tycoon");
assert.equal(custom.maxAp, 1);
select("保存并返回大厅");
rapidLobbyTaps("剧本 · 《拆弹专家》");
assert(visibleText("英超 · 曼联"));
select("开启挑战");
assert.equal(readSaved("local/career-3.json").scenario.id, "defuse");
assert.equal(storage.get(first), original);
tab(350);
assert(visibleText("董事会考核 · "));
assert(visibleText("《拆弹专家》 · 通关目标"));
// 读入目标栏仍使用通关描述的旧档，核实董事会信和实际排名考核同步。
const oldStory = readSaved("local/career-3.json");
oldStory.board.goal_label = "在任通过终审";
const directive = (game) =>
  game.news.find(
    (entry) => entry.kind === "board" && entry.title.startsWith("S1 赛季定调"),
  );
directive(oldStory).title = "S1 赛季定调：欧冠资格（前4）";
storage.set("local/career-3.json", JSON.stringify(oldStory));
boot();
select("继续生涯");
assert.equal(readSaved("local/career-3.json").board.goal_label, "在任通过终审");
select("媒体与论坛");
const restoredStory = readSaved("local/career-3.json");
assert.equal(restoredStory.board.goal_label, "联赛前6");
assert.match(directive(restoredStory).title, /赛季定调：联赛前6/);
boot();
select("切换生涯");
select("档 2 · 曼联");
assert(visibleText("曼联 · T1   €1M"));
boot();
select("继续生涯");
assert(visibleText("曼联 · T1   €1M"));
assert.equal(readSaved("local/career-3.json").scenario.id, "defuse");
assert.equal(storage.get(first), original);

// 落选不写档，重试录用后单独建档。
select("保存并返回大厅");
select("待业总监");
rapidLobbyTaps("英超 · 埃弗顿");
select("低价签年轻球员");
assert(visibleText("面试未通过"));
assert(!storage.has("local/career-4.json"));
select("提拔本土青训");
assert.equal(readSaved("local/career-4.json").career.path.mode, "unemployed");
assert.equal(storage.get(first), original);

// 每支队都按真实坐标连点，停留在详情后明确签约，核对新档球队与联赛。
storage.clear();
const { CLUBS_DB, SCENARIOS } = boot();
assert.equal(CLUBS_DB.clubs.length, 300);
for (const club of CLUBS_DB.clubs) {
  const label = club.league + " · " + club.display_name;
  rapidLobbyTaps(label);
  assert(visibleText(label), label);
  assert(visibleText("就任总监"), label);
  select("就任总监");
  const slot = storage.get("local/active-career.txt") || "career.json";
  const state = readSaved("local/" + slot);
  assert.equal(state.clubId, club.club_id);
  assert.equal(state.league, club.league);
  select("保存并返回大厅");
}
for (const story of SCENARIOS) {
  rapidLobbyTaps("剧本 · " + story.title);
  assert(visibleText("开启挑战"), story.title);
  select("‹ 重新选队");
}
console.log(
  "微信模拟分包、多档与坏档、办公室经营、报名、辞职再就业、面试、剧本、自定义、租入、截止日、VIP、分享与跳槽回放通过",
);
