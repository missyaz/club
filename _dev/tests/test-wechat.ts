// 用真实构建产物回放触摸坐标，替换设备接口，不替换游戏引擎。
const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
let saved = "",
  shared = "",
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
    writeFileSync: (_, body) => {
      saved = body;
    },
    readFileSync: () => saved,
    readdirSync: () => (saved ? ["career.json"] : []),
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
  tap(60, labels.get(key));
}
function visibleText(prefix) {
  return [...labels.keys()].some((key) => key.startsWith(prefix));
}
// 错误输入只显示读档失败，不自动另开新档。
for (const raw of ["{", JSON.stringify({ round: 9 })]) {
  saved = raw;
  boot();
  select("继续生涯");
  assert(visibleText("读档失败"));
  assert.equal(saved, raw);
}
saved = "";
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
const before = JSON.parse(saved);
boot();
select("继续生涯");
assert.equal(JSON.parse(saved).ap, before.ap);
assert.equal(before.director.trips[0].q.position, "中卫");
assert.equal(before.director.trips[0].q.wage, 50);
show();
let signed = false,
  timed = false,
  legacyIntake = false,
  vipPlayed = false,
  vipSkipped = false;
for (let i = 0; i < 70; i++) {
  const s = JSON.parse(saved);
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
      const played = JSON.parse(saved);
      assert.equal(played.director.vipSeen, (s.season - 1) * 12 + s.round);
      saved = JSON.stringify(s);
      boot();
      select("继续生涯");
    }
    select("跳过演出");
    vipSkipped = true;
    const finished = JSON.parse(saved);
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
    saved = JSON.stringify(s);
    boot();
    select("继续生涯");
    assert.equal(JSON.parse(saved).round, 9);
    assert(!JSON.parse(saved).director.intake?.length);
    legacyIntake = true;
  } else if (s.round === 3 && !signed) {
    const id = s.director.reports[0].ids[0];
    tab(110);
    select("报告 · ");
    select("实地考察");
    select("发起谈判");
    select("付款 · 全额");
    assert.equal(JSON.parse(saved).negotiation.installmentYears, 2);
    select("加入出场 25 场");
    assert.equal(JSON.parse(saved).negotiation.games, true);
    select("租入 · 纯租借");
    const after = JSON.parse(saved);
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
    assert.equal(JSON.parse(saved).deadlineBoard.hoursLeft, 6);
    now += 30000;
    clock();
    assert([...labels.keys()].some((label) => label.includes("5小时30分")));
    // 暂停与后台都不推进倒计时，重进后从同一秒继续。
    hide();
    now += 90000;
    boot();
    select("继续生涯");
    tab(268);
    assert.equal(JSON.parse(saved).deadlineBoard.hoursLeft, 5.5);
    select("加价 €2M");
    const raised = JSON.parse(saved).deadlineBoard;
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
assert.equal(JSON.parse(saved).round, 12);
assert(legacyIntake && vipPlayed && vipSkipped);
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
const offer = JSON.parse(saved).audit.eliteOffers[0];
assert(offer);
select("跳槽");
assert.equal(JSON.parse(saved).clubId, offer.clubId);
assert.equal(JSON.parse(saved).round, 1);
// 跨队进入生涯第二年后，在阵容页查看本届比赛的归队结果。
const roster = JSON.parse(saved).director.internationals;
assert(roster.length > 0);
tab(195);
select("国脚名单 · 第 2 季");
assert([...labels.keys()].some((key) => key.startsWith(roster[0].name)));
assert.deepEqual(JSON.parse(saved).director.internationals, roster);
console.log(
  "微信分包、坏档、触摸租入、截止日、T9 旧档、VIP、战报、成就墙、分享与跳槽回放通过",
);
