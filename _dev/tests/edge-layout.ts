// 在独立的 Edge 配置目录中打开本地单文件。浏览器只响应本进程，不接管已打开的标签页。
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const widths = [320, 338, 639, 640, 959, 960, 1260];
const reports = path.resolve("_dev/reports/edge-layout");
const tempRoot = fs.realpathSync(require("node:os").tmpdir());
const scratch = fs.mkdtempSync(path.join(tempRoot, "club-layout-"));
const edgePath = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function openEdge() {
  const child = spawn(
    edgePath,
    [
      "--headless",
      "--disable-gpu",
      "--no-first-run",
      "--disable-background-networking",
      "--user-data-dir=" + path.join(scratch, "profile"),
      "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1",
      "about:blank",
    ],
    { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] },
  );
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  const url = await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill();
      reject(Error("Edge 未启动调试会话"));
    }, 20000);
    child.once("error", reject);
    child.stderr.on("data", (data) => {
      const endpoint = data
        .toString()
        .match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\d+\/devtools\/browser\/[\w-]+)/);
      if (endpoint) {
        clearTimeout(timer);
        resolve(endpoint[1]);
      }
    });
  });
  const socket = new WebSocket(url);
  let seq = 0;
  const replies = new Map<number, (message: any) => void>();
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id) replies.get(message.id)?.(message);
  };
  await new Promise<void>((resolve, reject) => {
    socket.onopen = () => resolve();
    socket.onerror = reject;
  });
  let sessionId: string;
  function send(method: string, params = {}): Promise<any> {
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error(method + " 调用超时")), 20000);
      replies.set(id, (message) => {
        clearTimeout(timer);
        replies.delete(id);
        if (message.error) reject(Error(message.error.message));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }
  async function evaluate(expression: string) {
    const response = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (response.exceptionDetails)
      throw Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text);
    return response.result.value;
  }
  const browser = await send("Browser.getVersion");
  const version = browser.userAgent.match(/Edg\/[\d.]+/)?.[0] ?? browser.product;
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  sessionId = (await send("Target.attachToTarget", { targetId, flatten: true })).sessionId;
  await send("Network.enable");
  await send("Network.setBlockedURLs", { urls: ["http://*", "https://*"] });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  return {
    send,
    evaluate,
    version,
    async close() {
      sessionId = undefined;
      await send("Browser.close");
      socket.close();
      await exited;
      // 仅清理本次新建的独立目录，等浏览器释放配置文件后再删除。
      const target = fs.realpathSync(scratch);
      assert(path.dirname(target) === tempRoot && target === scratch, "临时目录路径已改变");
      // 千档模拟同时运行时，Windows 可能在主进程退出后仍短暂持有配置文件。
      fs.rmSync(target, { recursive: true, maxRetries: 8, retryDelay: 300 });
    },
  };
}

// 只嵌入测试副本。实际按钮、表单和渲染仍来自构建后的 index.html。
function pageHarness(
  App: any,
  Engine: any,
  render: () => void,
  pushEventInstance: Function,
  remember: Function,
  matchProgress: Function,
) {
  const all = (selector: string): any[] => Array.from(document.querySelectorAll(selector));
  function pick(selector: string): any {
    const node = document.querySelector(selector);
    if (!node) throw Error(innerWidth + "px 缺少 " + selector);
    return node;
  }
  function check(ok, message: string) {
    if (!ok) throw Error(innerWidth + "px " + message);
  }
  function click(selector: string) {
    const button = pick(selector);
    check(!button.disabled, selector + " 禁用");
    button.click();
  }
  function value(selector: string, next: string) {
    const control = pick(selector);
    control.value = next;
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const tab = (key: string) => click('.p-tabbar [data-tab="' + key + '"]');
  function openMore(sub: string) {
    tab("more");
    if (document.querySelector('[data-act="more-sub"][data-sub=""]')) {
      click('[data-act="more-sub"][data-sub=""]');
    }
    click('[data-act="more-sub"][data-sub="' + sub + '"]');
  }
  function fold(prefix: string) {
    const title = all("summary").find((node) => node.textContent.trim().startsWith(prefix));
    check(title, "缺少面板 " + prefix);
    if (!title.parentElement.open) title.click();
    check(title.parentElement.open && title.getBoundingClientRect().height > 0, prefix + " 未展开");
    return title;
  }
  function open(selector: string) {
    const details = pick(selector);
    if (!details.open) details.querySelector("summary").click();
    check(details.open, selector + " 未展开");
  }
  function center(selector: string) {
    const node = pick(selector);
    node.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    const rect = node.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2);
    const y = Math.round(rect.top + rect.height / 2);
    check(node.contains(document.elementFromPoint(x, y)), selector + " 中心被遮挡");
    return { x, y };
  }
  function launch() {
    Engine.setRng(() => 0.35);
    check(location.protocol === "file:", "没有离线打开单文件");
    // 模式说明曾在模板中直接截短，单测滚动宽度发现不了这种丢字。
    for (const button of all(".lobby-mode-chip")) {
      const description = button.querySelector("span");
      check(description.textContent === button.title, "开局模式说明不完整");
      check(description.scrollWidth <= description.clientWidth + 1, "开局模式说明溢出");
    }
    click('[data-act=lobby-league][data-league="西乙"]');
    click("[data-act=select-club]");
    check(pick("[data-act=start-club]").textContent.includes("西乙"), "选队后底栏未更新");
    click("[data-act=open-career]");
    check(pick("#setup-mode").options.length === 7, "生涯开局选项缺失");
    click("[data-act=close-modal]");
    click("[data-act=select-giant][data-id=eng_man_red]");
    click("[data-act=start-club]");
    const s = App.state;
    check(s.clubId === "eng_man_red" && s.ap === 2, "豪门速选开局异常");
    const tip = pick(".toast.show").getBoundingClientRect();
    const cta = pick(".p-cta").getBoundingClientRect();
    check(tip.bottom <= cta.top && cta.bottom <= pick(".p-tabbar").getBoundingClientRect().top,
      "开局提示遮挡推进按钮或底栏");
  }
  function resumeNarrow() {
    // 桌面窗口内收窄游戏，再立即继续存档，整个过程不派发窗口 resize。
    openMore("settings");
    click("[data-act=back-lobby]");
    document.body.style.width = "390px";
    click("[data-act=resume-save]");
    const workspace = pick("#workspace");
    check(getComputedStyle(pick(".p-tabbar")).display === "grid", "窄屏续档仍显示侧栏");
    check(workspace.clientWidth <= 390 && workspace.scrollWidth <= workspace.clientWidth + 1,
      "窄屏续档时工作台越界");
    document.body.style.removeProperty("width");
    check(getComputedStyle(pick(".p-tabbar")).flexDirection === "column", "宽屏侧栏未恢复");
  }
  // 办公室以独立布局替换工作台。实测标题与返回按钮未被导航、列表挡住。
  function office() {
    const before = state();
    center(".office-launch");
    click(".office-launch");
    const title = pick(".office header h2");
    const close = "[data-act=office-close]";
    center(".office header h2");
    center(close);
    const shell = pick(".office");
    const frame = pick("#app-view");
    check(
      shell.clientWidth >= frame.clientWidth - 1 && shell.clientHeight >= frame.clientHeight - 1,
      "办公室未占满工作台",
    );
    check(
      (getComputedStyle(pick(".office nav")).flexDirection === "column") === innerWidth >= 960,
      "办公室导航断点错误",
    );
    check(
      title.textContent === "总监办公室" &&
        title.getBoundingClientRect().right <= pick(close).getBoundingClientRect().left,
      "办公室标题或返回按钮被遮挡",
    );
    const ops = '.office nav [data-page="ops"]';
    center(ops);
    click(ops);
    check(
      pick(ops).classList.contains("selected") && pick(".office-content .office-action"),
      "无法打开经营页",
    );
    for (const panel of all(".office, .office-content, .office header")) {
      check(panel.scrollWidth <= panel.clientWidth + 1, panel.className + " 办公室横向溢出");
    }
    return before;
  }
  function returnToClub(before: string) {
    click("[data-act=office-close]");
    center(".office-launch");
    check(!document.querySelector(".office") && before === state(), "返回球队异常");
  }
  // 用同一 DOM 节点连续输入，检查搜索和票价试算不会打断键盘或拖动。
  function checkClubControls() {
    const before = state();
    tab("transfer");
    click('[data-act="transfer-sub"][data-sub="pitch"]');
    for (const name of all(".pitch-slot-name")) {
      check(name.scrollWidth <= name.clientWidth + 1, "阵型球员姓名被截断");
    }
    check(all("[data-act=sporting-priority]").length === 5, "阵型页未显示五种战略");
    click('[data-act=sporting-priority][data-value="杯赛锻炼新人"]');
    check(App.state.director.priorityReply?.line, "主帅未回应战略指示");
    click('[data-act=sporting-priority][data-value="三线争冠"]');
    click('[data-act="transfer-sub"][data-sub="market"]');
    const shelves = pick("[data-act=market-shelf]").parentElement;
    check(shelves.scrollWidth <= shelves.clientWidth + 1, "转会分类超出可见区域");
    pick("#workspace").scrollTop = 180;
    click('[data-act="market-shelf"][data-shelf="search"]');
    check(pick("#workspace").scrollTop === 0, "切换转会分类后没有回到顶部");
    open(".fm-search-bar details");
    const filters = pick(".fm-search-bar details");
    check(filters.scrollWidth <= filters.clientWidth + 1, "直查筛选项超出面板");
    const search = pick("#world-player-search");
    search.focus();
    value("#world-player-search", "Haaland");
    check(document.activeElement === search, "直查输入时焦点丢失");
    check(!!pick("#world-hits .player-card"), "直查无匹配球员");
    click('[data-act=world-search-toggle][data-field=fitOnly]');
    check(App.worldSearch.fitOnly, "战术契合筛选未启用");
    click("[data-act=world-search-reset]");
    check(all("#world-hits .player-card").length === 40, "直查重置未恢复首屏");
    click("[data-act=world-search-more]");
    check(all("#world-hits .player-card").length === 70, "直查分页未追加球员");
    click('[data-act="market-shelf"][data-shelf="free"]');
    check(!pick("#workspace").textContent.includes("offer_wage_k"), "免签说明泄露字段名");
    click('[data-act="market-shelf"][data-shelf="all"]');

    tab("ops");
    check(all(".p-header .office-head-metrics .m-box").length === 3, "经营页缺少顶栏指标");
    click('[data-act="ops-sub"][data-sub="biz"]');
    const selector = "[data-ticket=regularPrice]";
    const range = pick(selector);
    const estimate = pick("[data-ticket-preview]").textContent;
    value(selector, "80");
    check(pick(selector) === range, "拖动时重建了票价滑块");
    check(estimate !== pick("[data-ticket-preview]").textContent, "票价试算没有更新");
    check(range.closest("label").querySelector("output").textContent === "€80", "票价未同步");
    value(selector, "28");
    click('[data-act="ops-sub"][data-sub="infra"]');

    App.modal = "ai";
    render();
    const body = pick(".ai-chat-body");
    check(pick("#ai-chat-box").clientHeight >= (innerWidth < 640 ? 220 : 300), "聊天框高度不足");
    check(body.scrollHeight <= body.clientHeight + 1, "智囊输入框被截断");
    click("[data-act=close-modal]");
    tab("inbox");
    check(state() === before, "预览或查看消息改动了账目或 AP");
  }
  function setup() {
    const s = App.state;
    // 构造确定的边界分值和一条归队记录。卡片渲染、行为与扣款均由正式入口执行。
    const scores = [-40, -39, -20, -19, 19, 20];
    s.director.relations = Object.fromEntries(
      scores.map((score, i) => [Engine.CLUBS_DB.clubs[i + 2].display_name, score]),
    );
    s.career.director.agents[0] = 1;
    s.director.poach = { name: s.coach.name, fee: 12 };
    s.director.internationals = [{ season: 1, name: s.squad[0].name, boost: 32 }];
    render();
    // 检验 5 Tab 栏与更多->关系与履历嵌套折叠键盘焦点
    check(all(".p-tabbar .tab").length === 5, "导航应为 5 个 Tab");
    openMore("board");
    fold("俱乐部与球员履历");
    const nested = pick("details[open] details > summary");
    nested.scrollIntoView({ block: "center" });
    nested.focus();
    check(document.activeElement === nested, "嵌套标题未获焦");
    return nested.parentElement.open;
  }
  function state() {
    const s = App.state;
    return JSON.stringify([
      s.ap,
      s.cash,
      s.director.trips.length,
      s.career.director.agents,
      s.director.backup,
    ]);
  }
  function conditions() {
    tab("transfer");
    click('[data-act="transfer-sub"][data-sub="market"]');
    open(".senior-panel[data-entry=market] .senior-filter");
    open('[data-fold="market-youth-explore"]');
    const field = (name: string) => '.senior-form [name="' + name + '"]';
    const pickAge = (preset: string) => click('[data-act=senior-age][data-age-preset="' + preset + '"]');
    for (const [low, high] of [
      ["16", "23"],
      ["24", "29"],
      ["30", ""],
    ]) {
      pickAge(low + "," + high);
      check(pick(field("minAge")).value === low && pick(field("maxAge")).value === high, "年龄预设不一致");
    }
    pickAge("30,");
    check(!pick(field("minAge")).value, "重复点年龄预设未清空");
    value(field("minAge"), "31");
    value(field("maxAge"), "28");
    check(
      pick("[data-act=senior-dispatch]").disabled && pick(".senior-error").textContent.trim(),
      "倒置年龄没有阻止派遣",
    );
    click("[data-act=senior-reset]");
    click('[data-act=senior-pick][data-field=position][data-value="中卫"]');
    click('.senior-tactic [data-act=senior-pick]:not([data-value=""])');
    pickAge("16,23");
    value(field("league"), "西乙");
    value(field("fee"), "20.5");
    value(field("wage"), "80");
    const form = new FormData(pick(".senior-form"));
    check(
      form.get("position") === "中卫" && form.get("league") === "西乙" && form.get("tactic"),
      "位置、战术或联赛丢失",
    );
    check(form.get("fee") === "20.5" && form.get("wage") === "80", "金额未保存");
    return formState();
  }
  function formState() {
    return JSON.stringify([...new FormData(pick(".senior-form")).entries()]);
  }
  function columns(selector: string, expected: number[]) {
    const grid = pick(selector);
    const count = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
    check(expected.includes(count), selector + " 列数 " + count + "，期望 " + expected.join("/"));
    return count;
  }
  function bounds(selector: string) {
    const region = pick(selector);
    const visible = [
      region,
      ...region.querySelectorAll(
        "button,summary,input:not([type=hidden]),select,.agency-client,.senior-player,.diplomacy-card",
      ),
    ].filter((el) => el.getClientRects().length && el.getBoundingClientRect().height > 0);
    const box = region.getBoundingClientRect();
    const workspace = pick("#workspace");
    check(
      document.documentElement.scrollWidth <= innerWidth &&
        workspace.scrollWidth <= workspace.clientWidth + 1,
      selector + " 工作台横向溢出 " + workspace.scrollWidth + "/" + workspace.clientWidth,
    );
    const buttons = [];
    for (const el of visible) {
      const area = el.getBoundingClientRect();
      const label = el.className + " " + el.textContent.trim().slice(0, 18);
      check(
        area.left >= Math.max(-1, box.left - 1) && area.right <= Math.min(innerWidth + 1, box.right + 1),
        label + " 超出卡片",
      );
      if (el.matches("button,summary,input,select")) {
        check(area.height >= 35.9, label + " 高度 " + area.height);
        buttons.push(el);
      }
      if (!el.matches("select,input")) {
        check(
          el.scrollWidth <= el.clientWidth + 1,
          label + " 内部横向溢出 " + el.scrollWidth + "/" + el.clientWidth,
        );
      }
    }
    for (let i = 0; i < buttons.length; i++) {
      const one = buttons[i].getBoundingClientRect();
      for (const other of buttons.slice(i + 1)) {
        const two = other.getBoundingClientRect();
        if (buttons[i].contains(other) || other.contains(buttons[i])) continue;
        check(
          Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top) <= 1 ||
            Math.min(one.right, two.right) - Math.max(one.left, two.left) <= 1,
          selector + " 控件重叠",
        );
      }
    }
    return buttons.length;
  }
  function layout(input: string) {
    const wide = innerWidth >= 640;
    const pc = innerWidth >= 960;
    const errors = [];
    const result: any = { width: innerWidth, controls: 0, errors };
    const test = (fn: () => void) => {
      try {
        fn();
      } catch (error) {
        errors.push(error.message);
      }
    };
    // 1) 转会阵容页：球探筛选与青少年探索
    tab("transfer");
    click('[data-act="transfer-sub"][data-sub="market"]');
    open(".senior-panel[data-entry=market] .senior-filter");
    open('[data-fold="market-youth-explore"]');
    test(() => {
      check(input === formState(), "跨断点后表单值丢失");
      check((getComputedStyle(pick(".p-tabbar")).flexDirection === "column") === pc, "导航断点错误");
      check(all(".p-tabbar .tab").length === 5, "应为 5 Tab 导航");
      check(
        all(".senior-position button").length === 8 && all(".senior-tactic button").length === 5,
        "胶囊选择项缺失",
      );
      for (const item of all(".senior-position button,.senior-tactic button")) {
        const text = document.createRange();
        text.selectNodeContents(item);
        check(text.getClientRects().length === 1, item.textContent + " 胶囊文字换行");
      }
      check(all(".youth-region").length === 4, "青少年卡片数错误");
    });
    for (const [selector, counts] of [
      [".senior-position", [wide ? 8 : 4]],
      [".senior-tactic", [5]],
      [".senior-mid", [wide ? 2 : 1]],
      [".senior-budget", [2]],
      [".senior-footer", [wide ? 2 : 1]],
      [".youth-grid", [wide ? 4 : 2]],
    ] as [string, number[]][]) {
      test(() => {
        result[selector] = columns(selector, counts);
      });
    }
    for (const selector of [".senior-panel[data-entry=market]", ".youth-explore"]) {
      test(() => {
        result.controls += bounds(selector);
      });
    }
    for (const name of ["minAge", "maxAge", "fee", "wage"]) {
      test(() => {
        const field = pick('.senior-form [name="' + name + '"]');
        const style = getComputedStyle(field);
        const age = name.endsWith("Age");
        check(
          field.inputMode === (age ? "numeric" : "decimal") && style.appearance === "textfield",
          name + " 键盘或数字微调设置错误",
        );
        check(
          parseFloat(style.fontSize) >= 14 && parseFloat(style.borderTopWidth) > 0,
          name + " 字号或边框",
        );
        check(style.backgroundColor !== "rgba(0, 0, 0, 0)", name + " 输入框底色缺失");
        const rect = field.getBoundingClientRect();
        if (age) {
          check(field.min === "15" && field.max === "45" && field.step === "1", "年龄范围错误");
          const suffix = pick(".senior-range span:last-child");
          check(
            suffix.textContent === "岁" && rect.right <= suffix.getBoundingClientRect().left,
            "年龄单位遮挡数值",
          );
        } else {
          check(
            field.min === "0" && Number(field.step) === (name === "fee" ? 0.5 : 5),
            name + " 步长或下限错误",
          );
          const unit = field.nextElementSibling;
          const label = unit.getBoundingClientRect();
          check(
            unit.textContent === (name === "fee" ? "€M" : "€K") &&
              label.right <= rect.right &&
              rect.right - parseFloat(style.paddingRight) <= label.left,
            name + " 单位遮挡输入区",
          );
        }
        const before = style.borderColor + style.boxShadow;
        field.focus();
        check(document.activeElement === field, name + " 不能聚焦");
        check(
          before !== style.borderColor + style.boxShadow || style.outlineStyle !== "none",
          name + " 无焦点样式",
        );
        field.blur();
      });
    }

    // 2) 更多 -> 经纪与外交
    openMore("network");
    click('[data-act="club-sub"][data-sub="network"]');
    open(".network-panel");
    open(".network-internationals");
    test(() => {
      const levels = all(".diplomacy-card").map((item) => item.dataset.level);
      check(
        all(".agency-card").length === 3 && levels.join() === "blocked,rival,rival,neutral,neutral,ally",
        "外交分档错误",
      );
      for (const card of all(".agency-card")) {
        const action = card.querySelector("[data-act=agency]").getBoundingClientRect();
        const clients = card.querySelector(".agency-clients").getBoundingClientRect();
        check(action.top >= clients.bottom, "旗下球员标签遮挡联系按钮");
      }
      result[".agency-grid"] = columns(".agency-grid", wide ? [2, 3] : [1]);
      result[".diplomacy-grid"] = columns(".diplomacy-grid", [wide ? 2 : 1]);
      result.controls += bounds(".network-panel");
    });

    // 3) 更多 -> 董事会 -> 治理与换帅（5 席圆桌 + 设伏反制 + 主帅密谈）
    openMore("board");
    click('[data-act="board-sub"][data-sub="governance"]');
    open('[data-fold="legacy-counters"]');
    open(".coach-contact");
    test(() => {
      check(all(".council-seat").length === 5, "5 席圆桌数量错误");
      check(all(".trap-btn").length === 4, "4 项设伏反制缺失");
      check(all(".coach-option").length === 3, "备胎主帅卡片数错误");
      const hint = pick(".coach-contact").textContent;
      check(hint.includes("77") && hint.includes("62") && hint.includes("85%"), "密谈关系或风险说明缺失");
      const title = pick(".coach-contact > summary");
      const style = getComputedStyle(title);
      check(
        style.listStyleType === "none" &&
          style.backgroundColor !== "rgba(0, 0, 0, 0)" &&
          getComputedStyle(title, "::after").content !== "none",
        "标题底色或箭头错误",
      );
      result[".coach-grid"] = columns(".coach-grid", [wide ? 3 : 1]);
      result.controls += bounds(".coach-contact");
    });

    // 4) 经营与青训新一级 Tab 布局检查
    tab("ops");
    test(() => {
      check(all(".fac-card").length === 4, "四大基建卡片数错误");
      result.controls += bounds(".m-list-col");
    });
    tab("academy");
    test(() => {
      result.controls += bounds(".career-panel");
    });

    // 5) 总览页：精简顶栏无遮挡 + Hero 卡 + AP 快捷坞 + 挖角紧急卡 + 栅格切换
    tab("inbox");
    test(() => {
      check((getComputedStyle(pick(".inbox-layout")).display === "grid") === pc, "工作台栏数未切换");
      const headerRight = pick(".header-right").getBoundingClientRect();
      for (const badge of all(".club-title > *")) {
        check(badge.getBoundingClientRect().right <= headerRight.left + 1, "球队或回合标签遮住右侧体检按钮");
      }
      check(!!pick(".ov-hero") && all(".ap-tile").length === 3, "总览 Hero 或 AP 快捷坞缺失");
      result.controls += bounds(".network-poach");
    });
    for (const row of all(".btn-row")) {
      const style = getComputedStyle(row);
      test(() =>
        check(
          style.flexWrap === "wrap" && style.rowGap === "6px" && style.columnGap === "6px",
          "按钮行间距或换行错误",
        ),
      );
    }
    test(() => check(all(".btn-row").length > 0, "未找到按钮组"));
    return result;
  }

  // 先真实派遣及消费 AP，再经正常回合入口读取市场报告。
  function dispatch() {
    const s = App.state;
    delete s.director.poach;
    tab("transfer");
    click('[data-act="transfer-sub"][data-sub="market"]');
    open(".senior-panel[data-entry=market] .senior-filter");
    open('[data-fold="market-youth-explore"]');
    click("[data-act=senior-reset]");
    check(
      [...new FormData(pick(".senior-form")).values()].every((v) => v === ""),
      "不限条件未清空",
    );
    click("[data-act=senior-dispatch]");
    check(s.ap === 1 && s.director.trips.length === 1, "委托消耗错误");
    const cash = s.cash;
    click(".youth-region:not(:disabled)");
    check(s.ap === 0 && s.cash === cash - 2, "青少年探索扣款错误");
    check(pick("[data-act=senior-dispatch]").disabled, "AP 耗尽仍可派遣");
    click("[data-act=advance]");
    check(s.round === 2 && s.director.reports.length === 1, "下回合没有交付报告");
    tab("transfer");
    click("[data-act=transfer-sub][data-sub=market]");
    const players = all(".senior-report[open] .senior-player");
    // 页面应展示本次委托交付的全部球员，推荐上限由球探规则决定。
    check(players.length > 0 && players.length === s.director.reports[0].ids.length,
      "球探报告与页面人数不一致");
    const prior = players[0].textContent;
    click("[data-act=toggle-fog]");
    click("[data-act=toggle-fog]");
    check(prior === pick(".senior-report[open] .senior-player").textContent, "切换迷雾后报告改变");
    click(".senior-report[open] [data-act=watch-player]");
    check(s.director.watched.length === 1 && s.ap === 2, "收藏未同步或消耗 AP");
    return state();
  }
  function report(before: string) {
    check(state() === before, "跨断点后业务状态发生变化");
    const count = columns(".senior-report[open] .senior-grid", [innerWidth >= 640 ? 2 : 1]);
    bounds(".senior-report[open]");
    return count;
  }
  // 用正式剧情定义构造待办。三个选项都在 AP 用尽时触摸，避免误套治理页的消耗条件。
  function leakEvent() {
    const s = Engine.newGame("eng_man_red");
    s.round = 6;
    s.ap = 0;
    s.lockerRoom = 50;
    const event = Engine.EVENTS_DATA.find(e => e.id === "mole");
    check(event.when(s), "泄密剧情不满足触发条件");
    pushEventInstance(s, event, event.build(s), false);
    App.state = s;
    App.tab = "inbox";
    App.resetScroll = true;
    render();
    const uid = s.inboxEvents.at(-1).uid;
    const card = '[data-ev-uid="' + uid + '"]';
    check(all(card + ' [data-act="resolve-event"]:enabled').length === 3, "泄密卡选项不可用");
    return card;
  }
  function checkLeakChoice(index: number) {
    const s = App.state;
    check(!s.inboxEvents.some(e => e.eventId === "mole"), "泄密卡触摸后未移除");
    check(s.ap === 0 && s.lockerRoom === [59, 41, 48][index], "泄密选择结算错误");
  }
  function leakGovernance() {
    const s = App.state;
    Object.assign(s.espionage, {
      leakActive: true,
      moleRole: "pr",
      suspects: ["pr", "cfo"],
      clueText: "泄密范围锁定在公关与财务环节",
    });
    App.alertsOpen = true;
    render();
    click('.alert-banner [data-focus="espionage"]');
    const button = '[data-act="canary-trap"]';
    // 不手动滚动，先断言从提醒进来就能看见卡片及置灰说明。
    const card = pick("#espionage-card").getBoundingClientRect();
    const workspace = pick("#workspace").getBoundingClientRect();
    check(card.top >= workspace.top && card.bottom <= workspace.bottom, "泄密提醒没有定位到卡片");
    function blocked(reason: string) {
      const btn = pick(button);
      check(btn.disabled && btn.closest(".card").innerText.includes(reason), "未说明" + reason);
    }
    blocked("AP 不足");
    s.ap = 1;
    s.round = 11;
    render();
    blocked("临近终审");
    s.round = 10;
    render();
    check(!pick(button).disabled, "有线索和 AP 仍无法发动钓鱼");
    return button;
  }
  function checkTrap() {
    const s = App.state;
    check(s.ap === 0 && s.espionage.canary?.resolveTurn === Engine.absTurn(s) + 1,
      "发动后扣点或收网时间不符");
    check(!document.querySelector('[data-act="canary-trap"]') &&
      pick(".staff-layout").innerText.includes("金丝雀钓鱼中"), "钓鱼后未锁定按钮");
  }
  function otherPanels() {
    const s = App.state;
    openMore("network");
    click('[data-act="club-sub"][data-sub="network"]');
    open(".network-panel");
    click("[data-act=agency][data-id='0']");
    check(
      s.ap === 1 && s.career.director.agents[0] === 2 && all("[data-act=agency]:disabled").length === 3,
      "经纪联系次数或扣款错误",
    );
    check(
      pick(".network-panel").open &&
        pick(".network-panel").textContent.includes("本轮已联系经纪人") &&
        pick(".agency-card.unlocked").textContent.includes("75 折"),
      "联系后未保持展开或缺失特权",
    );
    openMore("board");
    click('[data-act="board-sub"][data-sub="governance"]');
    open('[data-fold="legacy-counters"]');
    open(".coach-contact");
    const id = pick(".coach-option [data-act=backup]").dataset.id;
    click(".coach-option [data-act=backup]");
    check(
      s.ap === 0 && s.director.backup === id && all(".coach-option.is-locked").length === 1,
      "主帅意向锁定错误",
    );
    check(
      pick(".coach-contact").open && pick(".coach-contact").textContent.includes("85%"),
      "密谈提示或展开状态缺失",
    );
    tab("academy");
    click('[data-act="academy-sub"][data-sub="camp"]');
    fold("本季招新");
    check(all("[data-act=career-keep]").length > 0, "没有青训留队入口");
    // 实际点击分页和切换筛选，检查旧条目可达且不会混入其他类别。
    for (let i = 0; i < 31; i++) remember(s, "测试工程第" + i + "项", null, "建设");
    openMore("settings");
    fold("查找对话");
    fold("长期记忆");
    value("#memory-topic", "建设");
    check(pick("#memory-page").textContent.includes("测试工程第30项"), "建设筛选未刷新");
    click("#memory-page [data-act=career-memory]");
    check(pick("#memory-page").textContent.includes("测试工程第0项"), "第二页缺少早期工程");
    value("#memory-topic", "比赛");
    check(!pick("#memory-page").textContent.includes("测试工程") &&
      pick("#memory-page").textContent.includes("第 1/"), "更换类别后未恢复到首页");
    fold("连接设置");
    check(
      pick("#cfg-mode").options.length === 3 && pick("#history-word") && pick("#cfg-key"),
      "缺少 AI 模式或本地历史",
    );
    click("[data-act=open-modal][data-modal=saveio]");
    check(pick("#save-file") && !pick("[data-act=download-save]").disabled, "存档导入或下载入口错误");
    click("[data-act=close-modal]");
    tab("inbox");
    // 只构造终审时点，使用引擎实际的附加赛生成和排名逻辑，不手写晋级文字。
    const audited = Engine.newGame("eng_man_red");
    audited.round = 12;
    audited.table.player.pts = 150;
    Engine.runAudit(audited);
    audited.world.review = "摘要 · ## 本季战绩 ### 赛场 - 联赛 - 杯赛 1. 引援 2. <img src=x>";
    App.state = audited;
    render();
    check(pick("#review-stream h3").textContent === "本季战绩" &&
      all("#review-stream ul li").length === 2 && all("#review-stream ol li").length === 2 &&
      !document.querySelector("#review-stream img"), "终审排版或 HTML 转义异常");
    const playoffs = fold("英冠升级附加赛");
    const achievements = fold("履历与成就");
    check(
      playoffs.parentElement.querySelectorAll("p").length >= 3 && achievements.textContent.includes("/20"),
      "附加赛或成就内容缺失",
    );
  }
  // 通过真实 H5 控件观看，测试时只将比赛时钟定位到中场前一刻。
  function broadcast(stage: string) {
    if (stage === "start") {
      const s = Engine.newGame("eng_man_red");
      s.round = 4;
      s.inboxEvents = [];
      App.screen = "game";
      App.state = s;
      App.modal = null;
      App.desk = "";
      App.tab = "inbox";
      App.pref.reducedMotion = false;
      App.pref.stopAtHalf = true;
      render();
      click('[data-act=tv-mode][data-value="all"]');
      click("[data-act=tv-all]");
      check(pick("#tv-xg").textContent === "xG 0.00 – 0.00", "赛前 xG 错误");
      check(pick("#tv-log").textContent.includes(s.liveMatch.timeline.teams[0].players[0].name), "缺少首发名单");
      check(!all(".tv-pin, #tv-summary").length, "赛前泄露关键节点或票据");
      check(s.liveMatch.phase === "idle", "缺少开球前双入口");
      click("[data-act=tv-play]");
      click('[data-act=tv-speed][data-value="4"]');
      click("[data-act=tv-pause]");
      check(s.liveMatch.speed === 4 && s.liveMatch.paused, "倍速或暂停未生效");
      // 在一次传递中途切换三种演播和慢放，检查暂停位置及已选倍速均保持。
      const live = s.liveMatch;
      live.fraction = 0.37;
      const modes = new Set<string>();
      for (let i = 0; i < 3; i++) {
        click("[data-act=tv-density]");
        modes.add(live.density);
      }
      check(modes.has("full") && modes.has("highlights") && modes.has("clips"), "演播三档切换失败");
      click("[data-act=tv-slow]");
      click("[data-act=tv-analysis]");
      check(live.slow && live.analysis && live.speed === 4, "慢放或轨迹开关覆盖了倍速");
      check(live.paused && live.fraction === 0.37 && live.minute === 0, "切换观察方式时跳帧");
      click("[data-act=tv-slow]");
      click("[data-act=tv-analysis]");
    }
    const s = App.state;
    if (stage === "mobile-half") {
      check(pick(".tv-interval").getBoundingClientRect().bottom <= pick(".tv-field").getBoundingClientRect().top,
        "窄屏包厢应排在球场上方");
      return;
    }
    if (stage === "time") {
      Engine.stepBroadcast(s, s.liveMatch.timeline.seed, 44);
      // 将含补时的第 45 分钟定位到最后 1%，仍由真实动画帧触发中场暂停。
      s.liveMatch.fraction = 0.99;
      click("[data-act=tv-pause]");
      return;
    }
    if (stage === "half") {
      check(parseFloat(pick("#tv-progress").style.getPropertyValue("--played")) === 50, "半场进度错误");
      check(all(".tv-pin").every(pin => parseFloat(pin.style.left) <= 50), "进度条展示未发生的事件");
      check(s.liveMatch.phase === "halftime", "没有停在中场");
      check(all("[data-act=tv-choose]").length === 4, "缺少总监中场选项");
      click('[data-act=tv-choose][data-value="protect"]');
      click("[data-act=tv-pause]");
      const seed = s.liveMatch.timeline.seed;
      click("[data-act=tv-leave]");
      click("[data-act=resume-save]");
      check(App.state.liveMatch.timeline.seed === seed && App.state.liveMatch.minute === 45 &&
        App.state.liveMatch.timeline.htChoice === "protect", "离开再续播丢失比赛进度");
      Engine.stepBroadcast(App.state, seed, App.state.liveMatch.timeline.end - 1);
      App.state.liveMatch.fraction = 0.99;
      click("[data-act=tv-pause]");
      return;
    }
    if (stage === "finish") {
      check(pick("#tv-clock").textContent.includes("终场"), "比赛未自动结束");
      check(pick(".tv-heading").textContent.includes("终场看台"), "终场仍显示赛前看台");
      // 在页面副本上重放连续补时进球，不改动真实比赛记录。
      const copy = pick(".tv-timeline").cloneNode(true);
      const events = [90, 91, 91, 92, 93].map(minute => ({ minute, kind: "goal", side: 0, text: "破门" }));
      matchProgress(copy, { events, end: 93 }, 92);
      const added = copy.querySelectorAll("#tv-added .tv-pin");
      check(copy.querySelectorAll("#tv-progress .tv-pin").length === 1, "常规时间节点与补时混合");
      check(added.length === 2 && parseFloat(added[0].style.left) < parseFloat(added[1].style.left),
        "补时节点重叠或提前显示");
      check(added[0].title.split("90+1′").length === 3, "同分钟进球丢失");
      const summary = pick("#tv-summary").textContent;
      check(summary.includes("已写入长期记忆") && summary.includes("提醒保护球员"), "终场缺失中场记忆");
      check(pick("#tv-progress").style.getPropertyValue("--played") === "100%" &&
        all(".tv-pin").length > 0, "终场进度或节点缺失");
      click("[data-act=tv-exit]");
      check(s.director.replays.length === 1, "首场未完成或重复结算");
      click("[data-act=tv-play]");
      click("[data-act=tv-skip]");
      check(pick("#tv-summary").textContent.includes("客场无分成"), "直达终场缺少客场结算");
      click("[data-act=tv-exit]");
      click("[data-act=tv-skip]");
      check(s.director.replays.length === 3, "赛前快速跳过未单独入账");
      click("[data-act=tv-skip-day]");
      check(!s.liveMatch, "未跳过剩余场次");
      const before = JSON.stringify([s.cash, s.squad, s.table, s.world.seq]);
      click("[data-act=tv-review]");
      click("[data-act=tv-skip]");
      check(pick("#tv-summary").textContent === summary, "回放串用其他场次的票据或记忆");
      click("[data-act=tv-exit]");
      check(before === JSON.stringify([s.cash, s.squad, s.table, s.world.seq]), "网页重播产生第二笔结算");
      App.pref.reducedMotion = true;
      click("[data-act=tv-review]");
      check(!document.querySelector("#tv-pitch") && pick("#tv-momentum"), "精简模式未隐藏画布");
      click("[data-act=tv-exit]");
      return;
    }
    render();
    const studio = pick("#match-studio");
    const canvas = pick("#tv-pitch");
    check(canvas.width >= canvas.clientWidth && canvas.clientWidth > 260, "球场未绘制");
    check(studio.scrollWidth <= studio.clientWidth + 1, "演播室横向溢出");
    check(!studio.textContent.includes("undefined"), "演播文案出现空值");
  }
  return {
    broadcast,
    launch,
    resumeNarrow,
    checkClubControls,
    office,
    returnToClub,
    setup,
    state,
    center,
    conditions,
    layout,
    dispatch,
    report,
    otherPanels,
    leakEvent,
    checkLeakChoice,
    leakGovernance,
    checkTrap,
  };
}

async function main() {
  const html = fs.readFileSync("index.html", "utf8");
  const marker = "})();\n  </script>";
  assert(html.includes(marker), "请先构建离线 H5");
  const file = path.join(scratch, "layout.html");
  const fixture = "\nwindow.layoutTest=(" + pageHarness.toString() +
    ")(App,Engine,render,pushEventInstance,remember,matchProgress);\n";
  fs.writeFileSync(
    file,
    html.replace(marker, () => fixture + marker),
  );
  fs.mkdirSync(reports, { recursive: true });
  const { send, evaluate, close, version } = await openEdge();
  const run = (action: string, ...args: any[]) =>
    evaluate("layoutTest." + action + "(..." + JSON.stringify(args) + ")");
  const results = [];
  const captures = [];
  const faults: string[] = [];
  async function resize(width: number) {
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height: 1040,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await evaluate("new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))");
    assert.equal(await evaluate("innerWidth"), width, "视口未切换");
  }
  async function screenshot(
    width: number,
    title: string,
    selector: string,
    name: string,
    block: "start" | "center" = "start",
  ) {
    await evaluate(
      "document.querySelector(" +
        JSON.stringify(selector) +
        ').scrollIntoView({block:"' + block + '",behavior:"instant"})',
    );
    await pause(215);
    // 等真实反馈自然退场，避免入职提示或预算飘字遮住截图。
    const settled =
      '!document.querySelector(".float-pill, .toast.show") && getComputedStyle(document.querySelector(".toast")).opacity === "0"';
    for (let i = 0; i < 50 && !(await evaluate(settled)); i++) {
      await pause(100);
    }
    assert(await evaluate(settled), "临时反馈未退场");
    const png = await send("Page.captureScreenshot", { format: "png" });
    const filename = width + "-" + name + ".png";
    const bytes = Buffer.from(png.data, "base64");
    assert.equal(bytes.readUInt32BE(16), width, "截图像素宽度错误");
    fs.writeFileSync(path.join(reports, filename), bytes);
    captures.push("[" + width + " px · " + title + "](" + filename + ")");
  }
  async function tap(selector: string) {
    const point = await run("center", selector);
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await pause(215);
  }
  async function tapTitle() {
    await tap(".coach-contact > summary");
    return evaluate('document.querySelector(".coach-contact").open');
  }
  try {
    await send("Page.navigate", { url: pathToFileURL(file).href });
    for (let i = 0; i < 100; i++) {
      if (await evaluate('!!document.querySelector("[data-act=lobby-league]")')) break;
      await pause(100);
    }
    await resize(widths[0]);
    await run("launch");
    for (const width of widths) {
      await resize(width);
      const original = await run("office");
      if (width === 320 || width === 1260) {
        await screenshot(width, "总监办公室经营页", ".office", "office");
      }
      await run("returnToClub", original);
      if (width === 320 || width === 1260) await run("checkClubControls");
    }
    await run("resumeNarrow");
    await resize(widths[0]);
    const wasOpen = await run("setup");
    // 以真实 Enter 键切换嵌套标题，检查外层不被误关及键盘焦点可见。
    for (const type of ["keyDown", "keyUp"]) {
      await send("Input.dispatchKeyEvent", {
        type,
        key: "Enter",
        code: "Enter",
        windowsVirtualKeyCode: 13,
        text: type === "keyDown" ? "\r" : "",
      });
    }
    assert.equal(
      await evaluate("document.activeElement.parentElement.open"),
      !wasOpen,
      "嵌套标题键盘展开失败",
    );
    assert(
      await evaluate('document.activeElement.closest("details").parentElement.closest("details").open'),
      "错误折叠父面板",
    );
    assert(
      await evaluate('getComputedStyle(document.activeElement).outlineStyle!=="none"'),
      "键盘焦点不可见",
    );
    const before = await run("state");
    const input = await run("conditions");
    await pause(215);
    for (const width of widths) {
      await resize(width);
      const row = await run("layout", input);
      results.push(row);
      faults.push(...row.errors);
      await evaluate('{ document.querySelector(\'.p-tabbar [data-tab="more"]\').click(); const b = document.querySelector(\'[data-act="more-sub"][data-sub=""]\'); if (b) b.click(); document.querySelector(\'[data-act="more-sub"][data-sub="board"]\').click(); document.querySelector(\'[data-act="board-sub"][data-sub="governance"]\').click(); }');
      await evaluate('{ const d = document.querySelector(\'[data-fold="legacy-counters"]\'); if (d && !d.open) d.querySelector("summary").click(); }');
      await evaluate('{ const c = document.querySelector(".coach-contact"); if (c && !c.open) c.querySelector("summary").click(); }');
      await pause(320);
      const arrow =
        'getComputedStyle(document.querySelector(".coach-contact > summary"),"::after").transform';
      const opened = await evaluate(arrow);
      assert.equal(await tapTitle(), false, width + "px 触摸收起失败");
      assert.notEqual(await evaluate(arrow), opened, "箭头未旋转");
      assert.equal(await tapTitle(), true, width + "px 触摸展开失败");
      assert.equal(await evaluate(arrow), opened, "箭头未复位");
      assert.equal(await run("state"), before, "切换视口或折叠消耗 AP");
      if (width === 338 || width === 959) await screenshot(width, "治理与主帅密谈", ".staff-layout", "coaches");
      if (width === 338 || width === 960 || width === 320 || width === 640) {
        await evaluate('document.querySelector(\'.p-tabbar [data-tab="transfer"]\').click(); document.querySelector(\'[data-act="transfer-sub"][data-sub="market"]\').click();');
        if (width === 338 || width === 960) await screenshot(width, "球探委托", ".senior-panel", "scouting");
        if (width === 320 || width === 640) await screenshot(width, "青少年探索", ".youth-explore", "youth");
      }
      if (width === 639 || width === 1260) {
        await evaluate('{ document.querySelector(\'.p-tabbar [data-tab="more"]\').click(); const b = document.querySelector(\'[data-act="more-sub"][data-sub=""]\'); if (b) b.click(); document.querySelector(\'[data-act="more-sub"][data-sub="network"]\').click(); document.querySelector(\'[data-act="club-sub"][data-sub="network"]\').click(); }');
        await screenshot(width, "经纪与外交", ".network-panel", "agencies");
      }
      if (width === 338 || width === 1260) {
        // 在窄屏和桌面分别核对五项战略，避免最后一项被横向裁剪。
        await evaluate(`{
          document.querySelector('.p-tabbar [data-tab="transfer"]').click();
          document.querySelector('[data-act="transfer-sub"][data-sub="pitch"]').click();
        }`);
        assert(await evaluate(`[...document.querySelectorAll('[data-act="sporting-priority"]')].every((el) => {
          const rect = el.getBoundingClientRect();
          return rect.left >= 0 && rect.right <= innerWidth;
        })`), "战略按钮越过视口");
        await screenshot(width, "阵型与轮换报告", ".pitch-screen", "rotation");
        await evaluate('document.querySelector(\'.p-tabbar [data-tab="inbox"]\').click();');
        await screenshot(width, "总览驾驶舱", "#workspace", "overview");
      }
    }
    const market = await run("dispatch");
    for (const row of results) {
      await resize(row.width);
      try {
        row.report = await run("report", market);
      } catch (error) {
        faults.push(error.message);
      }
      if (row.width === 338 || row.width === 1260)
        await screenshot(row.width, "委托报告", ".senior-report[open]", "report");
    }
    await run("otherPanels");
    // 触摸真实渲染的按钮中心，底栏遮挡或点击未派发时直接失败。
    await resize(338);
    for (const index of [0, 1, 2]) {
      const card = await run("leakEvent");
      if (index === 0) await screenshot(338, "待拍板泄密卡", card, "leak");
      await tap(card + ' [data-act="resolve-event"][data-idx="' + index + '"]');
      await run("checkLeakChoice", index);
    }
    const trap = await run("leakGovernance");
    await screenshot(338, "治理页金丝雀钓鱼", "#espionage-card", "canary", "center");
    await tap(trap);
    await run("checkTrap");
    // Windows 的系统动效偏好可能关闭画布，先验证正常模式，再单独测试精简模式。
    await send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "no-preference" }],
    });
    await run("broadcast", "start");
    for (const width of widths) {
      await resize(width);
      await run("broadcast", "check");
      if (width === 338 || width === 1260)
        await screenshot(width, "比赛演播", "#match-studio", "match");
    }
    await run("broadcast", "time");
    await pause(900);
    await screenshot(1260, "中场包厢", "#match-studio", "interval");
    await resize(338);
    await run("broadcast", "mobile-half");
    await screenshot(338, "中场包厢", "#match-studio", "interval");
    await resize(1260);
    await run("broadcast", "half");
    await pause(900);
    await screenshot(1260, "终场结算", "#match-studio", "settlement");
    await resize(338);
    await screenshot(338, "终场结算", "#match-studio", "settlement");
    await run("broadcast", "finish");
    assert.equal(faults.length, 0, [...new Set(faults)].join("\n"));
    const table = results.map((r) =>
      [
        r.width,
        r[".senior-position"],
        r[".senior-tactic"],
        r[".youth-grid"],
        r[".agency-grid"],
        r[".diplomacy-grid"],
        r[".coach-grid"],
        r.report,
        r.controls,
      ].join(" | "),
    );
    const notes = [
      "# H5 七档宽度回放",
      "",
      "在 Windows 本机 Microsoft Edge（" +
        version +
        "）无头浏览器中打开 index.html 的临时 file 副本，禁用网页 HTTP 和 HTTPS 请求。视口高度 1040 px，像素比 1。触摸由浏览器模拟，未使用实体手机。",
      "",
      "先运行 `npm run build`，再执行 `node _dev/tests/edge-layout.ts`。每次使用独立浏览器目录，正式存档不参与测试。",
      "",
      "## 操作步骤",
      "",
      "1. 在西乙选择球队，打开七种生涯设置，再用曼联速选签约。逐档进入总监办公室，检查标题、打开经营页并返回球队。测试副本再预置六档外交分、经纪好感 1、国脚和挖角消息。",
      "2. 在待办页展开派遣球探、人脉、密谈和内部密件。按 Enter 切换球员履历内层标题，检查父层和键盘焦点。",
      "3. 依次试选三个年龄预设和 31～28 岁倒置输入，再设中卫、西乙、U23、战术、报价 €20.5M 和周薪 €80K。逐档调整宽度，触摸收放密谈，核对箭头旋转、筛选值和 AP。",
      "4. 重置为不限并派遣一线队球探，再花 €2M 派遣一支青少年探索队。进入 T2 市场切换迷雾、收藏和核对最新三份报告，逐档复查列数与溢出。",
      "5. 联系经纪公司、锁定意向主帅，检查下一次操作受限。再查看青训招新、AI 三种模式、本地历史和导入下载入口。最后用独立曼联终审样本打开英冠附加赛及履历成就。",
      "6. 338 px 下滚动并触摸更衣室泄密卡的三个选项。通过泄密提醒直达治理卡，核对 AP 不足、临近终审的禁用原因和发动后扣 1 AP、次轮收网。",
      "",
      "## 检查结果",
      "",
      "四个重点区域均未发现横向溢出或控件互相覆盖。控件列记录四个面板中可见的按钮、折叠标题、输入框及下拉框数量，均达到 36 px。其余数字为每行列数。",
      "",
      "宽度 px | 位置 | 战术 | 探索 | 经纪 | 外交 | 主帅 | 报告 | 控件",
      "--- | --- | --- | --- | --- | --- | --- | --- | ---",
      ...table,
      "",
      "## 代表性截图",
      "",
      ...captures.map((label) => "- " + label),
      "",
    ];
    fs.writeFileSync(path.join(reports, "README.md"), notes.join("\n"));
    console.log("Edge H5 七档宽度回放通过", widths.join("/"), captures.length, "张截图");
  } catch (error) {
    console.error([...new Set(faults)].join("\n"));
    throw error;
  } finally {
    await close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
