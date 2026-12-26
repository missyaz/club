// 用真实构建产物回放触摸坐标，替换设备接口，不替换游戏引擎。
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
// 模拟微信用户目录，保留多档及最近打开的文件名，重启时不清空。
const storage = new Map<string, string>();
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
function boot() {
  const context = vm.createContext({
    console,
    wx,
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
function select(label) {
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
  tap(60, y);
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
// 错误输入只显示读档失败，不自动另开新档。
for (const raw of ["{", JSON.stringify({ round: 9 })]) {
  storage.set(first, raw);
  boot();
  select("继续生涯");
  assert(visibleText("读档失败"));
  assert.equal(storage.get(first), raw);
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
boot();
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
boot();
select("继续生涯");
assert.equal(readSaved().ap, before.ap);
assert.equal(before.director.trips[0].q.position, "中卫");
assert.equal(before.director.trips[0].q.wage, 50);
show();
let signed = false,
  timed = false,
  legacyIntake = false,
  vipPlayed = false,
  vipSkipped = false;
for (let i = 0; i < 70; i++) {
  const s = readSaved();
  if (s.round === 12 || s.gameOver) break;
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
    storage.set(first, JSON.stringify(s));
    boot();
    select("继续生涯");
    assert.equal(readSaved().round, 9);
    assert(!readSaved().director.intake?.length);
    legacyIntake = true;
  } else if (s.round === 3 && !signed) {
    const id = s.director.reports[0].ids[0];
    tab(110);
    select("报告 · ");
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
    select("租入 · 纯租借");
    const after = readSaved();
    assert(
      after.squad.some(
        (p) => p.player_id === id && p.incoming.mode === "simple",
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
assert(legacyIntake && vipPlayed && vipSkipped);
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
const offer = readSaved().audit.eliteOffers[0];
assert(offer);
select("跳槽");
assert.equal(readSaved().clubId, offer.clubId);
assert.equal(readSaved().round, 1);
// 跨队进入生涯第二年后，在阵容页查看本届比赛的归队结果。
const roster = readSaved().director.internationals;
assert(roster.length > 0);
tab(195);
select("国脚名单 · 第 2 季");
assert([...labels.keys()].some((key) => key.startsWith(roster[0].name)));
assert.deepEqual(readSaved().director.internationals, roster);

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
oldStory.news[0].title = "S1 赛季定调：欧冠资格（前4）";
storage.set("local/career-3.json", JSON.stringify(oldStory));
boot();
select("继续生涯");
const restoredStory = readSaved("local/career-3.json");
assert.equal(restoredStory.board.goal_label, "联赛前6");
assert.match(restoredStory.news[0].title, /赛季定调：联赛前6/);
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
assert.equal(CLUBS_DB.clubs.length, 172);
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
  "微信分包、多档切换、坏档、面试、剧本、自定义、触摸租入、截止日、T9 旧档、VIP、战报、成就墙、分享与跳槽回放通过",
);
