// 使用独立浏览器目录和本地页面副本，保留玩家已有的存档。
const fs = require("node:fs");
const path = require("node:path");
const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "director-"));
const html = fs.readFileSync("index.html", "utf8");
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
  if (!pick("start-club")) return;
  observer.disconnect();
  const click = act => {
    if (!pick(act)) throw Error("找不到 "+act+" "+document.body.innerText.slice(0,100));
    pick(act).click();
  };
  const tab = id => document.querySelector('[data-act="goto-tab"][data-tab="'+id+'"]').click();
  const market = () => {
    tab("transfer");
    document.querySelector('[data-act="transfer-sub"][data-sub="market"]').click();
  };
  // 虚拟时间只影响当前测试页面。大厅停留和暂停都不能占用交易时间。
  let now = Date.now();
  Date.now = () => now;
  Engine.setRng(()=>0.35);
  click("start-club");
  tab("staff");
  tab("finance");
  market();
  document.querySelector('form [name="position"]').value="中卫";
  document.querySelector('form [name="wage"]').value="50";
  click("senior-dispatch");
  tab("inbox");
  let restored=false, timed=false, intake=false;
  for(let i=0;i<70;i++){
    const s=App.state;
    if(s.audit||s.gameOver)break;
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
      click("start-buy");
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
const page = html.replace(
  "})();\n  </script>",
  () => script + "})();\n  </script><img hidden src='/hold'>",
);
let pending: any;
let complete = false;
const server = require("node:http").createServer((req, res) => {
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
      timeout: 40000,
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
