// 使用独立浏览器目录和本地页面副本，保留玩家已有的存档。
const fs = require("node:fs");
const path = require("node:path");
const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "director-"));
const html = fs.readFileSync("index.html", "utf8");
const testLocal = process.argv.includes("--local-storage");
// 指定 --legacy-tickets 时，从升级前的离线包实际打到 T05，避免手写流水掩盖格式变更。
function legacyTicketSave() {
  const previous = require("node:child_process").execFileSync(
    "git",
    ["show", "bfebccc:index.html"],
    { cwd: __dirname, encoding: "utf8", maxBuffer: 32000000 },
  );
  const source = previous.match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace("const Engine = {", "const Engine = {snapshot,");
  const scope: any = {};
  require("node:vm").compileFunction(source, ["globalThis"])(scope);
  const legacy = scope.FD_ENGINE;
  legacy.setRng(() => 0.35);
  const s = legacy.newGame("eng_man_red");
  while (s.round < 5) {
    if (s.round === 2) {
      legacy.selectTour(s, 0);
      legacy.settleTour(s, false);
    }
    for (const card of [...s.inboxEvents]) {
      if (!card.options.some((_, i) => legacy.resolveEvent(s, card.uid, i).ok))
        throw Error(card.title);
    }
    const step = legacy.advanceRound(s);
    if (!step.ok) throw Error(step.message);
  }
  return JSON.stringify(legacy.snapshot(s));
}
const legacySave = process.argv.includes("--legacy-tickets") ? legacyTicketSave() : null;
// 用真实页面入口加载后点击操作。测试脚本只进入临时副本。
const script = `
// 仅把测试结果传给本机测试进程。
function finish(text){
  document.title=text;
  fetch("/finished");
}
window.addEventListener("error", e => finish("ERROR "+e.message));
window.addEventListener("unhandledrejection", e=>finish("ERROR "+e.reason));
const observer = new MutationObserver(async () => {
  const pick = act => document.querySelector('[data-act="'+act+'"]:not(:disabled)');
  if (!pick("lobby-league")) return;
  observer.disconnect();
  if (${!!legacySave}) {
    Engine.setRng(() => 0.35);
    await importSave(await (await fetch("/legacy.clubsave")).text());
    const game = App.state;
    const old = game.ledger.filter(row => row.label.includes("主场票房"));
    if (old.length !== 4 || old.some(row => row.amount !== 0.5))
      throw Error("旧档票房样本变化");
    // 同时核对引擎、商业页及存档。旧票房算一次，新票据不再叠加现金流水。
    function checkFinance(s, cash, ffp, income, bills) {
      const fin = Engine.financialStatementSummary(s);
      const tickets = Engine.clubOperations(s).ticketLedger || [];
      if (s.cash !== cash || s.ffpMargin !== ffp || fin.revenue.matchday !== income ||
          tickets.length !== bills || fin.deferred.seasonTicket !== 0)
        throw Error("混合票房不符 " + [s.cash, s.ffpMargin, fin.revenue.matchday, tickets.length]);
      App.tab = "ops";
      App.opsSub = "biz";
      render();
      const box = [...document.querySelectorAll(".kv-box")].find(el =>
        el.textContent.includes("已确认比赛日收入"));
      if (box?.querySelector("strong")?.textContent !== "€" + income + "M")
        throw Error("商业页比赛日收入不符");
    }
    checkFinance(game, 97, 18, 2, 0);
    for (const card of [...game.inboxEvents]) {
      const result = Engine.resolveEvent(game, card.uid, 0);
      if (!result.ok) throw Error(result.message);
    }
    const step = Engine.advanceRound(game);
    if (!step.ok) throw Error(step.message);
    // 联赛四笔各 0.4，杯赛客场分成 0.2，另有 0.4 奖金不计入票房。
    checkFinance(game, 99.2, 20.1, 3.8, 5);
    await flushJournal(game);
    const folder = await saveRoot.getDirectoryHandle(game.world.id);
    const restored = await readFolder(folder, game.world.id);
    activateCareer(restored);
    checkFinance(restored, 99.2, 20.1, 3.8, 5);
    finish("PASS T05-T06 + reload: cash 99.2 FFP 20.1 gate 2 + 1.8 = 3.8");
    return;
  }
  if (${testLocal}) {
    // 清空内存索引，检查启动流程能否从真实 localStorage 恢复多档。
    const restart = async () => {
      careers.clear();
      activeCareer = null;
      await bootStorage();
    };
    const game = Engine.newGame("eng_man_red");
    game.cash = 1234;
    appendMessage(game, { side: "user", text: "兼容档对话" }, "coach");
    remember(game, "兼容档记忆");
    await flushJournal(game);
    await restart();
    const saved = GameStorage.load();
    if (saved?.cash !== 1234) throw Error("未恢复兼容存档");
    if (saved.chatLog.at(-1)?.text !== "兼容档对话" ||
        !memoryBody(saved).includes("兼容档记忆"))
      throw Error("兼容存档丢失对话或记忆");
    const copy = decodeBundle(snapshot(saved), true);
    copy.cash = 5678;
    await flushJournal(copy);
    await restart();
    if (careers.size !== 2 || activeCareer.cash !== 5678)
      throw Error("副本或最近存档错误");
    // 模拟配额耗尽，确认写入失败不会覆盖上次成功的整档。
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    activeCareer.cash++;
    try {
      await flushJournal(activeCareer);
      throw Error("配额耗尽时误报成功");
    } catch (e) {
      if (!e.message.includes("空间不足")) throw e;
    } finally {
      Storage.prototype.setItem = setItem;
    }
    await restart();
    if (activeCareer.cash !== 5678) throw Error("旧存档被覆盖");
    // 恢复 OPFS 后仍可操作原来的 localStorage 存档。
    delete navigator.storage;
    await restart();
    if (!saveRoot || careers.size !== 2) throw Error("恢复 OPFS 后缺档");
    await GameStorage.clear();
    await restart();
    if (careers.size !== 1 || activeCareer.cash !== 1234)
      throw Error("删除副本影响原档");
    // 原生接口可用时，新档只写 OPFS，不再占用 localStorage 配额。
    const nativeGame = Engine.newGame("eng_man_red");
    await flushJournal(nativeGame);
    const folder = await saveRoot.getDirectoryHandle(nativeGame.world.id);
    await readFolder(folder, nativeGame.world.id);
    if (localStorage.getItem(localSavePrefix + nativeGame.world.id))
      throw Error("OPFS 存档重复写入 localStorage");
    finish("PASS localStorage");
    return;
  }
  const click = act => {
    if (!pick(act)) throw Error("找不到 "+act+" "+document.body.innerText.slice(0,100));
    pick(act).click();
  };
  const tab = id => document.querySelector('[data-act="goto-tab"][data-tab="'+id+'"]').click();
  const market = () => {
    tab("transfer");
    document.querySelector('[data-act="transfer-sub"][data-sub="market"]').click();
  };
  // 不依赖默认球队。切换联赛、搜索无匹配和速选都要同步底部签约对象。
  const select = (id, value) => {
    const field = document.getElementById(id);
    field.value = value;
    field.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const league = name =>
    document.querySelector('[data-act="lobby-league"][data-league="' + name + '"]').click();
  // 核对顶栏 AP 徽标，覆盖开局以及实际消耗 AP 之后的状态。
  const checkDots = (total, left) => {
    const pills = [...document.querySelectorAll(".p-header .turn-pill, .p-header .tag")];
    const apPill = pills.find(el => el.textContent.trim().startsWith("AP "));
    if (!apPill || apPill.textContent.trim() !== "AP " + left + "/" + total)
      throw Error("行动点显示错误 " + (apPill ? apPill.textContent.trim() : "缺失") + " 期望 AP " + left + "/" + total);
  };
  const openSettings = () => {
    tab("more");
    const sub = document.querySelector('[data-act="more-sub"][data-sub="settings"]');
    if (sub) sub.click();
  };
  const spendPoint = () => {
    tab("more");
    const sub = document.querySelector('[data-act="more-sub"][data-sub="finance"]');
    if (sub) sub.click();
    click("ap-board");
    tab("inbox");
  };
  if (pick("start-club")) throw Error("未选队就可以签约");
  league("中超");
  click("select-club");
  if (!pick("start-club").textContent.includes("中超")) throw Error("未绑定中超球队");
  league("英冠");
  if (pick("start-club")) throw Error("联赛切换后仍能签约旧队");
  click("select-club");
  const search = document.getElementById("lobby-search");
  search.value = "无此队";
  search.dispatchEvent(new Event("input", { bubbles: true }));
  if (pick("start-club")) throw Error("搜索隐藏的球队仍能签约");

  // 通过真实弹窗验证求职和自定义入口，独立测试目录中保留两份不同的存档。
  click("open-career");
  select("setup-mode", "unemployed");
  const vacancy = Engine.jobVacancies()[0];
  select("setup-club", vacancy.club_id);
  click("apply-job");
  const answers = () => document.querySelectorAll('[data-act="answer-job"]');
  const right = Engine.jobInterview(vacancy.club_id).answers.findIndex(
    (_, i) => Engine.interviewResult(vacancy.club_id, i).ok,
  );
  answers()[(right + 1) % answers().length].click();
  if (pick("begin-opening")) throw Error("未获聘书就能入职");
  answers()[right].click();
  click("begin-opening");
  const jobState = App.state;
  if (jobState.clubId !== vacancy.club_id) throw Error("应聘球队不一致");
  openSettings();
  click("back-lobby");
  click("open-career");
  select("setup-mode", "custom");
  select("setup-club", "eng_man_red");
  select("setup-budget", "0");
  select("setup-owner", "member_club");
  select("setup-challenge", "easy");
  click("begin-opening");
  if (App.state.cash !== 0 || App.state.ownerArchetype !== "member_club" ||
      App.state.ap !== 3 || App.state.world.id === jobState.world.id)
    throw Error("自定义开局或独立存档失败");
  checkDots(3, 3);
  spendPoint();
  checkDots(3, 2);
  openSettings();
  click("back-lobby");
  click("open-career");
  select("setup-mode", "custom");
  select("setup-club", "eng_man_red");
  select("setup-challenge", "hard");
  click("begin-opening");
  checkDots(1, 1);
  spendPoint();
  checkDots(1, 0);
  openSettings();
  click("back-lobby");
  // 与微信模拟回放相同的办公室决策。仅从真实入口取按钮，后台持久化走浏览器 OPFS。
  {
    Engine.setRng(() => 0.35);
    document.querySelector('[data-act="select-giant"][data-id="eng_man_red"]').click();
    click("start-club");
    const original = App.state;
    const id = original.clubId;
    const initialCash = original.cash;
    const initialMargin = original.ffpMargin;
    const club = () => App.state.career.sim.clubs[id].operations;
    function officePage(page) {
      const button = document.querySelector('[data-act="office-page"][data-page="' + page + '"]');
      if (!button) throw Error("缺少办公室入口 " + page);
      button.click();
    }
    function officeAction(label) {
      const button = [...document.querySelectorAll('[data-act="office-item"]')]
        .find(element => element.textContent.startsWith(label));
      if (!button) throw Error("缺少办公室动作 " + label + " · " + document.body.innerText.slice(0, 260));
      button.click();
    }
    async function reloadOffice() {
      const game = App.state;
      await flushJournal(game);
      const dir = await saveRoot.getDirectoryHandle(game.world.id);
      const restored = await readFolder(dir, game.world.id);
      if (game.career.sim.unemployed) {
        click("back-lobby");
      } else {
        click("office-close");
        openSettings();
        click("back-lobby");
      }
      careers.set(game.world.id, restored);
      activeCareer = restored;
      click("resume-save");
      if (App.state !== restored) throw Error("未从磁盘重载办公室进度");
    }
    officePage("home");
    officeAction("俱乐部建设与经营");
    officeAction("设施工程");
    officeAction("确认开工 · 球场");
    if (club().building.stadium !== 3 || original.cash !== initialCash - 10 ||
        original.ffpMargin !== initialMargin) throw Error("设施工程扣款错误");
    officePage("ops");
    officeAction("海外市场");
    officeAction("确认推广亚洲");
    if (club().campaigns[0].fee !== 3 || original.cash !== initialCash - 13 ||
        original.ffpMargin !== initialMargin - 3) throw Error("市场扣款错误");
    officePage("ops");
    officeAction("主场定价与票房");
    // 预设只改草稿，确认后用真实票价策略判断档位，避免读取旧版的 ticket 字段。
    document.querySelector('[data-act="ticket-preset"][data-index="0"]').click();
    if (currentTicketPreset(club()) !== 1) throw Error("草稿提前生效");
    click("ticket-float");
    if (!club().ticketPolicy.lastFloatSummary || pick("ticket-float"))
      throw Error("放风后缺少反馈或仍能重复试探");
    click("ticket-apply");
    if (currentTicketPreset(club()) !== 0) throw Error("票价未更新");
    officePage("ops");
    officeAction("董事会多年计划");
    officeAction("提出三年计划");
    officeAction("提交董事会");
    if (!document.body.innerText.includes("董事会还价")) throw Error("未收到还价");
    officeAction("双方确认签订");
    officePage("health");
    officeAction("联赛报名");
    officeAction("使用自动建议");
    const size = original.director.rosterDraft.keys.length;
    officeAction("✓ ");
    officeAction("提交报名");
    const keys = original.director.registration.keys;
    if (keys.length !== size - 1) throw Error("报名草稿未生效");
    await reloadOffice();
    if (JSON.stringify(App.state.director.registration.keys) !== JSON.stringify(keys) ||
        club().building.stadium !== 3 || club().plans[0].bonus !== 3)
      throw Error("重载后名单、工程或计划改变");
    officePage("home");
    officeAction("历史馆与年度荣誉");
    officeAction("年度颁奖");
    if (!document.body.innerText.includes("本季排名终审后颁奖")) throw Error("未打开年度颁奖");
    officePage("jobs");
    officeAction("主动辞职");
    officeAction("确认辞职并保留生涯");
    officeAction("推进下一回合");
    await reloadOffice();
    const waiting = App.state;
    if (!waiting.career.sim.unemployed || waiting.round !== 2) throw Error("待业进度丢失");
    const openings = Engine.vacanciesNow(waiting);
    const target = Engine.worldClubList(waiting).find(c =>
      c.league === "英冠" && c.prestige < 7000 && openings.includes(c.clubId));
    officeAction(target.league + " · " + target.name);
    officeAction("投递简历");
    officeAction(INTERVIEW_PLANS[Engine.ownerArchetypeId(target.clubId)]);
    officeAction("接受聘书");
    const hired = App.state;
    if (hired.world.id !== original.world.id || hired.clubId !== target.clubId ||
        hired.career.sim.terms.length !== 2 || hired.round !== 2 ||
        club().building.stadium !== 3 || hired.career.sim.clubs[target.clubId].operations.building)
      throw Error("求职换队或资产归属错误");

    // 将缺失任期的副本从文件选择框送入导入流程，失败后校验当前档身份和三个文件逐字不变。
    await flushJournal(hired);
    const folder = await saveRoot.getDirectoryHandle(hired.world.id);
    const files = async () => Promise.all(["save.json", "memory.md", "conversations.md"].map(name => readText(folder, name)));
    const previous = await files();
    const count = careers.size;
    openSettings();
    document.querySelector('[data-act="open-modal"][data-modal="saveio"]').click();
    const broken = JSON.parse(JSON.stringify(hired));
    broken.career.sim.terms = null;
    const input = document.getElementById("save-file");
    const data = new DataTransfer();
    data.items.add(new File([JSON.stringify(broken)], "broken.json", { type: "application/json" }));
    input.files = data.files;
    const error = document.getElementById("save-error");
    const done = new Promise(resolve => {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        resolve();
      });
      observer.observe(error, { childList: true });
    });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await done;
    const after = await files();
    if (!error.textContent.includes("生涯时间") || App.state !== hired || careers.size !== count ||
        previous.some((text, i) => text !== after[i])) throw Error("异常读档污染本地存档");
    click("close-modal");
    click("back-lobby");
  }
  document.querySelector('[data-act="select-giant"][data-id="eng_man_red"]').click();
  if (pick("start-club").dataset.id !== "eng_man_red" || App.lobbyLeague !== "英超")
    throw Error("速选与联赛不一致");
  // 虚拟时间只影响当前测试页面。大厅停留和暂停都不能占用交易时间。
  let now = Date.now();
  Date.now = () => now;
  Engine.setRng(()=>0.35);
  click("start-club");
  checkDots(2, 2);
  // 实际点击四个顾问入口，取消和切换时旧请求不能写到新顾问下面。
  App.modal="ai";
  render();
  const advisor=(id)=>document.querySelector('[data-act="ai-persona"][data-id="'+id+'"]').click();
  const consult=(topic)=>document.querySelector('[data-act="ai-quick"][data-topic="'+topic+'"]').click();
  const history=App.state.chatLog;
  const countBefore=history.length;
  consult("tactics");
  click("cancel-ai");
  consult("tactics");
  advisor("scout");
  await new Promise(resolve=>setTimeout(resolve,0));
  if(history.length!==countBefore+2||App.aiBusy)throw Error("取消或切换后仍写入答复");
  for(const [id,topic] of [["coach","tactics"],["scout","review"],["cfo","finance"],["agent","interest"]]){
    advisor(id);
    consult(topic);
    await new Promise(resolve=>setTimeout(resolve,0));
    const msg=history.at(-1);
    if(msg.role!==id||msg.advisor?.topic!==topic||App.aiBusy)
      throw Error("顾问面谈记录错误 "+id);
  }
  click("close-modal");
  tab("ops");
  tab("academy");
  tab("more");
  // 等开档写入结束，随后只浏览市场。不能用手动存盘掩盖初评没有自动保存的问题。
  const marketState = App.state;
  const journal = journalState(marketState);
  await journal.work;
  if (marketState.director.estimates?.mkt_01) throw Error("未看市场就生成初评");
  market();
  await journal.work;
  const marketFolder = await saveRoot.getDirectoryHandle(marketState.world.id);
  const savedMarket = await readFolder(marketFolder, marketState.world.id);
  const report = savedMarket.director.estimates?.mkt_01;
  if (!report || report.ca.range !== marketState.director.estimates.mkt_01.ca.range)
    throw Error("仅浏览市场后，磁盘缺少初评");
  const ticket = journal.ticket;
  market();
  if (journal.ticket !== ticket) throw Error("重复浏览同一批球员再次写档");
  document.querySelector('form [name="position"]').value="中卫";
  document.querySelector('form [name="wage"]').value="50";
  click("senior-dispatch");
  tab("inbox");
  // 本用例验证受邀跳槽。赛季开始时约定前六目标，排名和信任仍由比赛及经营决定。
  App.state.career.sim.seed = 14;
  App.state.board.target_max_rank = 6;
  let restored=false, timed=false, intake=false;
  for(let i=0;i<70;i++){
    const s=App.state;
    if(s.audit||s.gameOver)break;
    if (s.liveMatch) {
      if (!s.liveMatch.timeline.focus) throw Error("普通场次触发焦点战提醒");
      click("tv-skip-day");
      continue;
    }
    if(s.round===3&&!restored){
      restored=true;
      // 从真实 OPFS 的三个文件恢复，排除仅读取内存缓存的情况。
      await flushJournal(s);
      activeCareer=await readFolder(await saveRoot.getDirectoryHandle(s.world.id),s.world.id);
      careers.set(s.world.id,activeCareer);
      App.screen="lobby";
      App.state=null;
      render();
      click("resume-save");
      if(App.state.round!==3||App.state.director.reports.length!==1)throw Error("恢复失败");
      market();
      click("watch-player");
      click("inspect-player");
      click("start-loan-buy");
      click("incoming");
      if(!App.state.squad.some(p=>p.incoming))throw Error("租入失败");
      tab("inbox");
      continue;
    }
    if(s.round===4&&!timed){
      const hours = s.deadlineBoard.hoursLeft;
      click("pause-deals");
      if(!s.deadlineBoard.paused)throw Error("暂停失败");
      now += 420000;
      click("pause-deals");
      if(s.deadlineBoard.hoursLeft !== hours)throw Error("暂停时扣时");
      await flushJournal(s);
      activeCareer = await readFolder(await saveRoot.getDirectoryHandle(s.world.id),s.world.id);
      careers.set(s.world.id,activeCareer);
      App.screen = "lobby";
      App.state = null;
      render();
      now += 480000;
      click("resume-save");
      now += 10000;
      click("pause-deals");
      if(Math.abs(App.state.deadlineBoard.hoursLeft - hours + 1/6)>0.0001)throw Error("大厅耗时计入截止日");
      click("pause-deals");
      const edit = (kind) => document.querySelector('[data-act="deadline-edit"][data-line="blindbox"][data-kind="'+kind+'"]');
      for (const kind of ["raise","loan","check"]) {
        edit(kind).click();
        if (!edit(kind).disabled) throw Error("重复操作未禁用 "+kind);
      }
      market();
      click("start-buy");
      const pause = () => document.querySelector('.modal-sheet [data-act="pause-deals"]').click();
      pause();
      const frozen = App.state.deadlineBoard.hoursLeft;
      now += 420000;
      pause();
      if (App.state.deadlineBoard.hoursLeft !== frozen || !pick("neg-range")) throw Error("谈判暂停恢复失败");
      const slider = pick("neg-range");
      const budget = App.state.deadlineBoard.hoursLeft;
      for (let i = 0; i < 3; i++) {
        slider.stepUp();
        slider.dispatchEvent(new Event("input", {bubbles:true}));
      }
      slider.dispatchEvent(new Event("change", {bubbles:true}));
      if (Math.abs(budget - App.state.deadlineBoard.hoursLeft - 0.5)>0.0001) throw Error("拖动重复扣时");
      click("neg-cancel");
      tab("inbox");
      timed=true;
      continue;
    }
    if(s.round===9&&!intake){
      // 到冬窗结束后再设置资深总监档位，避免改变前半季的引援条件。
      s.career.reputation = 85;
      document.querySelector('[data-act="intake"][data-kind="sell"]').click();
      if(s.director.intake.length!==2)throw Error("青训出售失败");
      intake=true;
    }
    if(pick("skip-vip"))click("skip-vip");
    else if(pick("tour"))click("tour");
    else if(pick("tour-event"))click("tour-event");
    else if(pick("resolve-event"))click("resolve-event");
    else if(pick("hire-interim"))click("hire-interim");
    else if(pick("open-hire")&&!s.coach)click("open-hire");
    else if(pick("choose-sponsor"))click("choose-sponsor");
    else if(pick("open-sponsor")&&!s.sponsor)click("open-sponsor");
    else click("advance");
  }
  if(!App.state.audit||!restored||!timed||!intake)throw Error("赛季未完成 T"+App.state.round);
  if(!pick("accept-elite"))throw Error("没有邀约 "+App.state.clubName+" "+App.state.rank);
  const canvas=document.createElement("canvas");
  if(!Engine.exportNewspaperPoster(App.state,canvas).ok||!canvas.toDataURL().startsWith("data:image/png"))throw Error("无法导出头版");
  // 用浏览器实际编码 PNG，覆盖空热评、无引援与超长姓名。
  for (const name of ["", "极长姓名".repeat(25)]) {
    const sample = Engine.newGame("eng_man_red");
    sample.round = 12;
    sample.table.player.pts = 150;
    sample.fanFeed = [];
    if (name) {
      Object.assign(sample.squad[0], {
        name,
        origin: "transfer",
        signedSeason: 1,
        cost: 1,
      });
    }
    Engine.runAudit(sample);
    if (!Engine.exportNewspaperPoster(sample, canvas).ok ||
        !canvas.toDataURL().startsWith("data:image/png")) {
      throw Error("边界头版导出失败");
    }
  }
  click("specialty");
  if (pick("specialty")) throw Error("专精按钮没有禁用");
  const dest=pick("accept-elite").dataset.club;
  click("accept-elite");
  if(App.state.clubId!==dest||App.state.round!==1||App.state.career.director.skills.trade!==1)throw Error("跳槽失败");
  if(!document.title.startsWith("ERROR"))finish("PASS "+dest);
});
observer.observe(document.body,{childList:true,subtree:true});
`;
// 单文件通过回环地址加载。保留一个未完成的图像请求直到异步读档结束，避免 Edge 在首次绘制时提前退出。
// 只在测试副本中模拟普通 HTTP 缺少的安全上下文接口。
const setup = testLocal
  ? `<script>
      Object.defineProperty(navigator, "storage", {
        value: undefined,
        configurable: true,
      });
      Object.defineProperty(globalThis, "indexedDB", { value: undefined, configurable: true });
      Object.defineProperty(crypto, "randomUUID", { value: undefined });
    `
  : "<script>";
const page = html.replace("<script>", setup).replace(
  /\}\)\(\);\r?\n  <\/script>/,
  () => script + "})();\n  </script><img hidden src='/hold'>",
);
let pending: any;
let complete = false;
const server = require("node:http").createServer((req, res) => {
  if (req.url === "/legacy.clubsave" && legacySave) {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(legacySave);
    return;
  }
  if (req.url === "/") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(page);
    return;
  }
  if (req.url === "/hold" && !complete) {
    pending = res;
    return;
  }
  if (req.url === "/finished") {
    complete = true;
    pending?.end();
  }
  res.end();
});
server.listen(0, "127.0.0.1", () => {
  const address = "http://127.0.0.1:" + server.address().port + "/";
  require("node:child_process").execFile(
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    [
      "--headless",
      "--no-first-run",
      "--disable-background-networking",
      "--disable-gpu",
      "--user-data-dir=" + dir,
      "--dump-dom",
      address,
    ],
    {
      windowsHide: true,
      encoding: "utf8",
      maxBuffer: 16000000,
      timeout: 90000,
    },
    (error, stdout) => {
      server.close();
      server.closeAllConnections();
      const title = stdout.match(/<title>([\s\S]*?)<\/title>/)?.[1];
      console.log(title || error);
      if (error || !title?.startsWith("PASS")) process.exitCode = 1;
    },
  );
});
