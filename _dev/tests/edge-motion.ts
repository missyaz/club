// 运行 node _dev/tests/edge-motion.ts moving 1440 60 1 --slow --analysis。
// 镜头可选 gk、keeper、moving、wing、save、counter、reset、midfield、receive 或实际动作名。
// node _dev/tests/edge-motion.ts halftime 验证换边，输出两次开球及出球后的对照图。
// node _dev/tests/edge-motion.ts knockout 验证足总杯加时换边与双方逐粒罚球。
// 用 --full 或 --clips 切换模式，--seed=开档名 选择真实赛程。
// 在独立 Edge 配置里检查已构建的 H5。只在临时副本导出测试入口，用户存档与页面不参与。
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { pathToFileURL } = require("node:url");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function attachEdge(scratch: string) {
  const profile = path.join(scratch, "profile");
  const edge = spawn(
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    [
      "--headless", "--disable-gpu", "--no-first-run", "--disable-background-networking",
      "--user-data-dir=" + profile, "--remote-debugging-port=0",
      "--remote-debugging-address=127.0.0.1", "about:blank",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  const exited = new Promise<void>((resolve) => edge.once("exit", () => resolve()));
  try {
    // 随机端口由本次 Edge 写入，避免误连用户的浏览器或另一个测试。
    const portFile = path.join(profile, "DevToolsActivePort");
    for (let i = 0; i < 200 && !fs.existsSync(portFile); i++) await wait(100);
    const port = parseInt(fs.readFileSync(portFile, "utf8"), 10);
    const tabs = await (await fetch("http://127.0.0.1:" + port + "/json/list")).json();
    const page = tabs.find((tab) => tab.type === "page" && tab.url === "about:blank");
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => resolve();
      socket.onerror = reject;
    });
    let nextId = 0;
    const replies = new Map<number, Function>();
    socket.onmessage = (e) => {
      const message = JSON.parse(String(e.data));
      replies.get(message.id)?.(message);
    };
    function send(method: string, params = {}): Promise<any> {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error(method + " 超时")), 60000);
        replies.set(id, (msg) => {
          clearTimeout(timer);
          replies.delete(id);
          if (msg.error) reject(Error(msg.error.message));
          else resolve(msg.result);
        });
        socket.send(JSON.stringify({ id, method, params }));
      });
    }
    async function evaluate(expression: string) {
      const response = await send("Runtime.evaluate", { expression, returnByValue: true });
      if (response.exceptionDetails) throw Error(response.exceptionDetails.exception.description);
      return response.result.value;
    }
    return {
      send,
      evaluate,
      async close() {
        // Edge 可能先退出再关闭调试连接。直接等待本次启动的进程，避免永远等不到关闭回包。
        socket.send(JSON.stringify({ id: ++nextId, method: "Browser.close" }));
        await exited;
        socket.close();
      },
    };
  } catch (error) {
    edge.kill();
    await exited;
    throw error;
  }
}

type Point = { x: number; y: number };

function studioProbe(App, Engine, render, cursorAt, stream, trajectory, sample, tag: string, knockout: boolean) {
  function click(selector: string) {
    const button = document.querySelector<HTMLButtonElement>(selector);
    if (!button || button.disabled) throw Error("演播入口不可用 " + selector);
    button.click();
  }
  function pitch() {
    return document.querySelector<HTMLCanvasElement>("#match-studio #tv-pitch");
  }
  // 沿用布局回归的赛前开档条件，比赛对手、人员、动作和结果全部由引擎决定。
  Engine.setRng(stream(tag));
  const s = Engine.newGame("eng_man_red");
  s.round = knockout ? 6 : 4;
  s.inboxEvents = [];
  if (knockout) {
    // 在真实赛程里逐场完成联赛和欧战，直到足总杯。不得改比分、追加动作或手写时间轴。
    Engine.advanceRound(s, "all", false);
    while (s.liveMatch && !s.liveMatch.timeline.knockout) {
      const result = Engine.closeBroadcast(s, s.liveMatch.timeline.seed, true);
      if (!result.ok) throw Error("赛程推进失败");
    }
    if (!s.liveMatch?.timeline.shootout) throw Error("当前开档未进入点球大战 " + tag);
  }
  Object.assign(App, { screen: "game", state: s, modal: null, desk: "", tab: "inbox" });
  App.pref.reducedMotion = false;
  render();
  if (!knockout) {
    click('[data-act="tv-mode"][data-value="all"]');
    click('[data-act="tv-all"]');
  }
  const live = s.liveMatch;
  const { steps, teams, seed } = live.timeline;
  const fixtures = teams.map((team) => team.name);
  const teamKeys = teams.map((team) => new Set(team.players.map((player) => player.key)));
  const motion = trajectory?.(live.timeline).frames;

  // 只推进真实演播室注册的帧回调。暂停、变速及重挂载仍通过页面按钮执行。
  let now = performance.now();
  let next = 0;
  const queue = new Map<number, FrameRequestCallback>();
  performance.now = () => now;
  window.requestAnimationFrame = (fn) => {
    queue.set(++next, fn);
    return next;
  };
  window.cancelAnimationFrame = (key) => queue.delete(key);
  function tick(fps: number) {
    now += 1000 / fps;
    const tasks = [...queue.values()];
    queue.clear();
    for (const fn of tasks) fn(now);
  }

  // 读取最终绘制的圆心，连同原始参数转交 Canvas。测量的是画面投影，空中球包含高度偏移。
  let ball: Point;
  let players: Point[] = [];
  let keepers: Point[] = [];
  let outfield: Point[][] = [[], []];
  let ballRadius = 0;
  const arc = CanvasRenderingContext2D.prototype.arc;
  CanvasRenderingContext2D.prototype.arc = function (x, y, radius, ...angles) {
    if (this.canvas.id === "tv-pitch" && this.globalAlpha === 1) {
      if (radius === 16.5 || (knockout && radius === 12)) players.push({ x, y });
      if (radius >= 7 && radius <= 11) {
        ball = { x, y };
        ballRadius = radius;
      }
    }
    arc.call(this, x, y, radius, ...angles);
  };
  // 持球人绘制顺序会变，按门将的两种实际球衣填色识别圆心，不能按球员序号猜测。
  const fill = CanvasRenderingContext2D.prototype.fill;
  CanvasRenderingContext2D.prototype.fill = function (...args) {
    if (this.canvas.id === "tv-pitch") {
      if (this.fillStyle === "#72bc86") keepers[0] = players.at(-1);
      if (this.fillStyle === "#e4b64f") keepers[1] = players.at(-1);
      if (this.fillStyle === "#7db4d6") outfield[0].push(players.at(-1));
      if (this.fillStyle === "#c04b44") outfield[1].push(players.at(-1));
    }
    fill.apply(this, args);
  };
  function reset() {
    keepers = [];
    outfield = [[], []];
    players = [];
    ball = undefined;
  }
  function distance(a: Point, b: Point) {
    return Math.hypot((a.x - b.x) * 105 / 1008, (a.y - b.y) * 68 / 652);
  }
  const canvas = (width: number, height: number) => {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    return c;
  };
  function png(c: HTMLCanvasElement) {
    return c.toDataURL("image/png").split(",")[1];
  }

  // 对照动作身份和实测运动，确保没有把定位球、失误或抢断误记成队友接应。
  function selectScene(kind: string) {
    const passes = ["pass", "through", "cross"];
    function wanted(step, i: number) {
      const prev = steps[i - 1];
      const after = steps[i + 1];
      if (!prev || !after || after.minute > 45) return false;
      if (kind === "reset") return motion[i].reset;
      if (kind === "gk") {
        const keeper = teams[step.side].players.find((p) => p.key === step.player);
        return step.kind === "pass" && motion[i].reset && keeper.position === "门将"
          && Math.min(step.x, 1 - step.x) < 0.1;
      }
      if (kind === "keeper") {
        // 只观察运动战中对方门将跟随传带的站位，避开扑救、定位球和门将正在控球的回合。
        return step.kind === "dribble" && !motion[i].reset && passes.includes(prev.kind)
          && passes.includes(after.kind) && prev.side === step.side && step.side === after.side
          && (step.tx - step.x) * (step.side ? -105 : 105) > 5;
      }
      if (kind === "save") {
        return step.kind === "save" && prev.kind === "shot" && prev.target === step.player;
      }
      if (kind === "wing") {
        // 取落点前后的连续帧，前一脚必须是边路活球传中。
        return prev.kind === "cross" && !["corner", "freekick"].includes(steps[i - 2]?.kind)
          && Math.abs(prev.y - 0.5) > 0.2 && Math.abs(prev.ty - 0.5) < Math.abs(prev.y - 0.5);
      }
      if (kind === "counter") {
        const gain = (after.tx - step.tx) * (step.side ? -105 : 105);
        return ["interception", "tackle"].includes(step.kind) && prev.side !== step.side
          && after.side === step.side && after.player === step.player
          && (passes.includes(after.kind) || after.kind === "dribble") && gain > 5;
      }
      if (!["receive", "moving", "midfield"].includes(kind)) return step.kind === kind;
      if (step.kind !== "dribble" || !passes.includes(prev.kind)
        || prev.target !== step.player || prev.side !== step.side) return false;
      if (kind === "receive") return true;
      if (!passes.includes(after.kind) || step.player !== after.player) return false;
      if (kind === "midfield") {
        return Math.abs(step.x - 0.5) <= 0.22 && Math.abs(step.y - 0.5) < 0.35;
      }
      // 接球人须在传球期间实际跑动至少 1 米，并在随后带球至少 3 米后传出。
      const route = motion[i - 1];
      const a = route.start.get(step.player);
      const b = route.finish.get(step.player);
      return Math.hypot(b.x - a.x, b.y - a.y) >= 1
        && Math.hypot((step.tx - step.x) * 105, (step.ty - step.y) * 68) >= 3;
    }
    const focus = steps.findIndex(wanted);
    if (focus < 0) throw Error("当前赛程上半场没有该镜头 " + kind + "，开档 " + tag);
    return focus;
  }

  // 把场上真实米制距离和图标的屏幕距离分开。前者用于判断到位，后者用于发现遮挡。
  function measure(index: number, u: number, focus: number, kind: string) {
    if (!sample) return;
    const scene = sample(live.timeline, index, u);
    const actor = steps[focus];
    const runner = scene.players.get(actor.player);
    const gap = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
    let space = Infinity;
    for (const [key, body] of scene.players) {
      if (!teamKeys[actor.side].has(key)) space = Math.min(space, gap(runner, body));
    }
    let overlaps = 0;
    for (let i = 0; i < players.length; i++) {
      for (let j = 0; j < i; j++) {
        if (gap(players[i], players[j]) < 33) overlaps++;
      }
    }
    let keeper;
    if (kind === "gk" || kind === "keeper") {
      const side = kind === "gk" ? actor.side : 1 - actor.side;
      const player = teams[side].players.find((p) => p.position === "门将" && scene.players.has(p.key));
      const body = scene.players.get(player.key);
      const icon = keepers[side];
      const scale = pitch().clientWidth / 1080;
      // 正值表示图标间有空隙，负值表示两圆相交，单位为页面 CSS 像素。
      const center = gap(icon, ball);
      keeper = {
        side, name: player.name, body, icon,
        groundGap: gap(body, scene.ball),
        centerPx: center * scale,
        edgePx: (center - 16.5 - ballRadius) * scale,
      };
    }
    return {
      ground: scene.ball, runner, space, overlaps, keeper, actorIcon: players.at(-1),
      controlGap: gap(runner, scene.ball), reset: motion[index].reset,
    };
  }

  // 两次开球都从中圈回传。记录画布上的队服、门将和球，防止只换开球队或只换门将。
  function* observeHalves(fps: number) {
    const pitchWidth = pitch().width;
    const pitchHeight = pitch().height;
    const comparison = canvas(pitchWidth * 2, pitchHeight * 2);
    const ctx = comparison.getContext("2d");
    const frames = [];
    const starts = [];
    const errors: string[] = [];
    const goalDirection = (side: number, half: number) => side === half ? -1 : 1;
    function checkSides(half: number, label: string) {
      for (const side of [0, 1]) {
        const direction = goalDirection(side, half);
        if ((keepers[side].x - 540) * direction < 280) {
          errors.push(label + " 门将守错球门 " + fixtures[side]);
        }
      }
    }
    function opening(half: number) {
      const label = half ? "下半场" : "上半场";
      // 中场决定会更换时间轴，必须在点击后重新取开球和采样数据。
      const timeline = live.timeline;
      const index = timeline.steps.findIndex(step =>
        step.minute === (half ? 46 : 1) && step.kind === "pass" && step.x === 0.5 && step.y === 0.5);
      if (index < 0) throw Error(label + "没有中圈开球");
      starts.push(timeline.steps[index]);
      let panel = 0;
      for (let n = 0; n < fps * 12; n++) {
        reset();
        tick(fps);
        const pos = cursorAt(live);
        if (!pos || pos.index < index) continue;
        if (pos.index > index) break;
        if (panel === 1 && pos.u < 0.7) continue;
        checkSides(half, label);
        for (const side of [0, 1]) {
          const direction = goalDirection(side, half);
          const team = outfield[side];
          const inOwnHalf = team.filter(p => (p.x - 540) * direction > 0);
          if (!team.length || inOwnHalf.length <= team.length / 2) {
            errors.push(label + " 场上球员未换边 " + fixtures[side]);
          }
        }
        // 球离开中圈后逐轴核对，垂直投影在换边时仍朝屏幕上方。
        const raw = sample(timeline, index, pos.u).ball;
        const target = {
          x: 36 + (half ? 105 - raw.x : raw.x) * 1008 / 105,
          y: 24 + (half ? 68 - raw.y : raw.y) * 652 / 68 - raw.z * 1008 / 105,
        };
        if (distance(ball, target) > 0.01) errors.push(label + " 足球位置不符");
        frames.push({ half, index, u: pos.u, ball, target, keepers, outfield });
        ctx.drawImage(pitch(), panel * pitchWidth, half * pitchHeight);
        if (++panel === 2) return;
      }
      throw Error(label + "未完整捕获中圈回传");
    }
    opening(0);
    yield;
    click('[data-act="tv-speed"][data-value="4"]');
    for (let n = 0; n < 3000 && live.phase === "first_half"; n++) {
      reset();
      tick(10);
    }
    if (live.phase !== "halftime") throw Error("未到中场休息");
    checkSides(0, "中场休息");
    reset();
    click('[data-act="tv-choose"][data-value="quiet"]');
    checkSides(1, "下半场首帧");
    click('[data-act="tv-speed"][data-value="1"]');
    opening(1);
    return {
      sequence: png(comparison),
      report: {
        fixtures, seed, tag, kind: "halftime", fps, width: innerWidth,
        errors: [...new Set(errors)], steps: starts, frames,
      },
    };
  }

  function* observeKnockout(fps: number) {
    const { extra, shootout, end, ftState } = live.timeline;
    const errors: string[] = [];
    const frames = [];
    const board = canvas(1200, 3 * 420);
    const ctx = board.getContext("2d");
    const clock = () => document.querySelector("#tv-clock").textContent;
    const score = () => document.querySelector("#tv-shootout").textContent;
    const starts = [0];
    for (const f of motion) starts.push(starts.at(-1) + f.duration);
    let elapsed = 0;

    // 以真实帧回调越过无关片段，游标必须由页面时钟自己推进到预期的动作。
    function watch(index: number, offset: number, panel?: number) {
      const at = starts[index] + offset;
      reset();
      tick(1 / (at - elapsed));
      elapsed = at;
      const pos = cursorAt(live);
      if (pos?.index !== index) throw Error("演播室时钟未到动作 " + index);
      frames.push({ index, u: pos.u, ball, keepers, clock: clock(), score: score() });
      if (panel === undefined) return;
      const x = (panel % 2) * 600;
      const y = Math.floor(panel / 2) * 420;
      ctx.fillStyle = "#152331";
      ctx.fillRect(x, y, 600, 420);
      ctx.drawImage(pitch(), x, y, 599, 389);
      ctx.font = "17px sans-serif";
      ctx.fillStyle = "#fff";
      ctx.fillText(clock() + "   " + score(), x + 12, y + 412);
    }

    const regulation = steps.findIndex(step => step.minute === extra.regulationEnd);
    watch(regulation, motion[regulation].duration / 2);
    if (score() || document.querySelector(".tv-timeline").textContent.includes("加时") ||
        document.querySelector("#tv-momentum").childElementCount !== extra.regulationEnd) {
      errors.push("常规时间提前提示加时或点球");
    }
    for (const half of [0, 1]) {
      const minute = (half ? extra.halfEnd : extra.regulationEnd) + 1;
      const index = steps.findIndex(step => step.minute === minute && step.kind === "pass" && step.x === 0.5);
      if (index < 0) throw Error("加时缺少中圈开球");
      watch(index, motion[index].duration * 0.15, half);
      const reversed = half ? !extra.reversed : extra.reversed;
      const expected = half ? "加时下半场 · 106′" : "加时上半场 · 91′";
      if (clock() !== expected || score()) errors.push("加时时钟错误 " + clock());
      if ((keepers[0].x > 540) !== reversed || (keepers[1].x < 540) !== reversed) {
        errors.push(expected + " 守门方向错误");
      }
      if (!half) yield;
    }

    // 每一脚各检查一次触线前和触线后的相邻帧，漏记、抢记、加到全场比分均报错。
    const tally = [0, 0];
    for (const [i, kick] of shootout.entries()) {
      const index = steps.length - shootout.length + i;
      const arrival = motion[index].duration - 0.85;
      for (const after of [false, true]) {
        const panel = i < 2 ? 2 + i * 2 + Number(after) : undefined;
        watch(index, arrival + (after ? 0.5 : -0.5) / fps, panel);
        if (after && kick.result === "goal") tally[kick.side]++;
        if (score() !== "点球 " + tally.join("–")) errors.push("第 " + (i + 1) + " 脚计分不同步");
        if (document.querySelector("#tv-score").textContent !== ftState.score.join(" – ")) {
          errors.push("点球混入全场比分");
        }
        const keeper = keepers[1 - kick.side];
        // 除当轮两人和另一方门将，其他具备资格的球员必须在中圈。
        const atCentre = players.filter(p => distance(p, { x: 540, y: 350 }) <= 9.15).length;
        const waitingKeeper = keepers[kick.side]?.y > 480;
        const outside = kick.player === shootout.find(k => k.side !== kick.side)?.keeper ? 2 : 3;
        if (atCentre !== players.length - outside || (outside === 3 && !waitingKeeper)) {
          errors.push("未主罚球员或另一方门将的等候位置错误");
        }
        if (!keeper || ball.x < 995 || keeper.x < 995) {
          errors.push("点球未在同一端完成");
        }
      }
    }
    return {
      sequence: png(board),
      report: {
        fixtures, seed, tag, kind: "knockout", fps, width: innerWidth, extra, end, tally,
        errors: [...new Set(errors)], frames, steps: steps.slice(-shootout.length),
      },
    };
  }

  function* shoot(kind: string, fps: number, speed: number, options: string[]) {
    click('[data-act="tv-play"]');
    const mode = options.includes("--full") ? "full" : options.includes("--clips") ? "clips" : null;
    for (let i = 0; mode && live.density !== mode && i < 2; i++) click('[data-act="tv-density"]');
    if (mode && live.density !== mode) throw Error("无法切换演播模式 " + mode);
    if (knockout) return yield* observeKnockout(fps);
    if (kind === "halftime") return yield* observeHalves(fps);
    const focus = selectScene(kind);
    const speedButton = (value: number) => '[data-act="tv-speed"][data-value="' + value + '"]';
    // 远端镜头用页面四倍速预播，提前三步恢复实测帧率，始终由真实动画循环推进。
    let warmup = 0;
    if (focus >= 24) {
      click(speedButton(4));
      while (warmup < 6000 && live.phase === "first_half") {
        tick(20);
        warmup++;
        if (cursorAt(live)?.index >= focus - 3) break;
      }
    }
    if (live.speed !== speed) click(speedButton(speed));
    if (options.includes("--slow")) click('[data-act="tv-slow"]');
    if (options.includes("--analysis")) click('[data-act="tv-analysis"]');
    if (!!live.slow !== options.includes("--slow") || !!live.analysis !== options.includes("--analysis")
      || live.speed !== speed) throw Error("慢放、轨迹或倍速未生效");
    const short = canvas(4 * 300, 3 * 202);
    const long = canvas(4 * 350, 3 * 250);
    const ring = Array.from({ length: 12 }, () => canvas(pitch().width, pitch().height));
    const samples = [];
    let start = -1;
    let panel = 0;
    let captured = false;
    for (let frame = 0; frame < 360 * fps && live.phase === "first_half"; frame++) {
      reset();
      tick(fps);
      const pos = cursorAt(live);
      if (!pos) continue;
      const { index, u } = pos;
      if (index < focus - 2) continue;
      if (index > focus && start < 0) throw Error("播放跳过所选镜头 " + focus);
      if (!ball || !players.length) throw Error("未读到足球或球员的画布圆心");
      const image = pitch();
      const step = steps[index];
      const prev = samples.at(-1);
      const delta = prev ? distance(prev.ball, ball) : 0;
      const elapsed = warmup / 5 + (frame + 1) * speed * (live.slow ? 0.5 : 1) / fps;
      const state = measure(index, u, focus, kind);
      samples.push({ frame, elapsed, index, u, kind: step.kind, ball, delta, players, state });
      if (start < 0 || frame <= start + 5) {
        ring[frame % ring.length].getContext("2d").drawImage(image, 0, 0);
      }
      if (index === focus && start < 0) {
        // 门将开球先有摆球时间。球第一次离开摆球点的相邻两帧才是出脚边界。
        const origin = motion?.[focus].from;
        const leftFoot = kind !== "gk" ||
          Math.hypot(state.ground.x - origin.x, state.ground.y - origin.y) > 1e-6;
        if (leftFoot) {
          if (samples.length < 7) throw Error("触球前连续帧不足");
          start = frame;
        }
      }

      // 暂停测试驱动器，让 CDP 在真实播放中的页面截取按钮与球场。没有点击暂停或移动游标。
      const ready = kind === "gk" ? start >= 0 : index === focus - 1 && u >= 0.7 || index === focus;
      if (!captured && ready) {
        captured = true;
        yield;
      }
      // 同一固定裁切框保留触球前后 12 帧，不能跟随球移动，否则会掩盖跳变。
      if (start >= 0 && frame === start + 5) {
        const ctx = short.getContext("2d");
        const touch = samples.find((row) => row.frame === start);
        const center = kind === "keeper" ? touch.state.keeper.icon : touch.ball;
        const left = Math.max(0, Math.min(center.x - 150, 780));
        const top = Math.max(0, Math.min(center.y - 90, 520));
        const scale = image.width / 1080;
        for (let k = 0; k < 12; k++) {
          const f = start - 6 + k;
          const x = k % 4 * 300;
          const y = Math.floor(k / 4) * 202;
          ctx.drawImage(ring[f % 12], left * scale, top * scale, 300 * scale, 180 * scale,
            x, y, 299, 180);
          ctx.fillStyle = "#152331";
          ctx.fillRect(x, y + 180, 299, 22);
          ctx.fillStyle = "#fff";
          ctx.font = "14px sans-serif";
          ctx.fillText("F" + f + "  " + samples.find((row) => row.frame === f)?.kind, x + 8, y + 196);
        }
      }
      // 全景按真实动作进度选取，标注对应的原始帧号。
      const goal = Math.min(11, Math.floor((index - focus + 1 + u) * 4));
      if (panel <= goal) {
        const ctx = long.getContext("2d");
        const x = panel % 4 * 350;
        const y = Math.floor(panel / 4) * 250;
        ctx.drawImage(image, x, y, 349, 226);
        ctx.fillStyle = "#152331";
        ctx.fillRect(x, y + 226, 349, 24);
        ctx.fillStyle = "#fff";
        ctx.font = "15px sans-serif";
        ctx.fillText("F" + frame + "  #" + index + " " + step.kind, x + 8, y + 243);
        panel++;
      }
      if (panel === 12 && start >= 0 && frame >= start + 5) break;
    }
    if (start < 0 || panel !== 12) throw Error("未完整捕获动作 " + kind);
    const frames = samples.filter((row) => row.index >= focus - 1 || row.frame >= start - 6);
    const contact = frames.find((sample) => sample.frame === start);
    const release = kind === "gk" ? [frames.find((row) => row.frame === start - 1), contact].map(
      ({ frame, state }) => ({
        frame, groundGap: state.keeper.groundGap,
        centerPx: state.keeper.centerPx, edgePx: state.keeper.edgePx,
      }),
    ) : undefined;
    const before = frames.at(-1);
    const oldFrame = png(pitch());
    const pixels = () => {
      const c = pitch();
      return c.getContext("2d").getImageData(0, 0, c.width, c.height);
    };
    const playing = pixels();
    reset();
    click('[data-act="tv-pause"]');
    // 截图触发浏览器合成后 PNG 编码可能变化，逐像素区分编码差异、尺寸变化与真实重绘。
    const still = pixels();
    const sameSize = playing.width === still.width && playing.height === still.height;
    let changedPixels = 0;
    if (sameSize) {
      const a = new Uint32Array(playing.data.buffer);
      const b = new Uint32Array(still.data.buffer);
      for (let i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) changedPixels++;
      }
    }
    const redraw = {
      maxPlayer: Math.max(...players.map((p, i) => distance(before.players[i], p))),
      ball: distance(before.ball, ball),
      identical: sameSize && changedPixels === 0,
      changedPixels: sameSize ? changedPixels : null,
      sizes: [playing.width, playing.height, still.width, still.height],
    };
    const paused = png(pitch());
    tick(fps);
    if (!live.paused || paused !== png(pitch())) throw Error("暂停期间画面变化");
    return {
      contact: png(short), sequence: png(long),
      comparison: redraw.identical ? {} : { playing: oldFrame, paused: paused },
      report: {
        fixtures, seed, tag, kind, fps, speed, density: live.density, width: innerWidth,
        slow: !!live.slow, analysis: !!live.analysis, warmup,
        start, focus, deltaMeters: contact.delta, redraw, release,
        steps: steps.slice(focus - 1, focus + 2), frames,
      },
    };
  }
  return shoot;
}

async function main() {
  const params = process.argv.slice(2);
  const options = params.filter((arg) => arg.startsWith("--"));
  const [kind = "receive", widthArg = "1440", fpsArg = "60", speedArg = "1", build = "index.html"] =
    params.filter((arg) => !arg.startsWith("--"));
  // 足总杯实战样本在加时仍平，前五轮后继续逐轮决胜。
  const defaultTag = kind === "knockout" ? "studio-motion/knockout/43"
    : kind === "corner" || kind === "penalty" ? "wall-7"
    : kind === "freekick" ? "wall-16" : "studio-motion";
  const tag = options.find((arg) => arg.startsWith("--seed="))?.slice(7) ?? defaultTag;
  const width = Number(widthArg);
  const fps = Number(fpsArg);
  const speed = Number(speedArg);
  assert([30, 60].includes(fps) && [1, 2, 4].includes(speed), "需使用 30/60 帧、1/2/4 倍速");
  const html = fs.readFileSync(build, "utf8");
  // 并行构建期间标记读到的成品，避免把两套不同画法误当作跨帧率差异。
  const sha256 = require("node:crypto").createHash("sha256").update(html).digest("hex");
  const marker = "})();\n  </script>";
  assert(html.includes(marker), "请先构建离线 H5");
  const temp = fs.realpathSync(require("node:os").tmpdir());
  const scratch = fs.mkdtempSync(path.join(temp, "club-motion-"));
  const file = path.join(scratch, "motion.html");
  const fixture = "\nwindow.captureMotion=() => (" + studioProbe.toString() +
    ")(App,Engine,render,activePitchCursor,NEWGEN.stream," +
    "typeof matchMotion === 'function' ? matchMotion : null," +
    "typeof sampleMotion === 'function' ? sampleMotion : null," +
    JSON.stringify(tag) + "," + (kind === "knockout") + ");\n";
  fs.writeFileSync(file, html.replace(marker, () => fixture + marker));
  const { send, evaluate, close } = await attachEdge(scratch);
  try {
    await send("Network.enable");
    await send("Network.setBlockedURLs", { urls: ["http://*", "https://*"] });
    await send("Emulation.setDeviceMetricsOverride", {
      width, height: 1040, deviceScaleFactor: 1, mobile: false,
    });
    await send("Page.navigate", { url: pathToFileURL(file).href });
    for (let i = 0; i < 100; i++) {
      if (await evaluate('!!document.querySelector("[data-act=lobby-league]")')) break;
      await wait(100);
    }
    const args = JSON.stringify([kind, fps, speed, options]);
    await evaluate("window.playback = captureMotion()(..." + args + "); playback.next().done");
    const action = await send("Page.captureScreenshot", { format: "png" });
    const { report, contact, sequence, comparison } = await evaluate("playback.next().value");
    const studio = await send("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(path.resolve("_dev/reports/preview"), { recursive: true });
    const dir = fs.mkdtempSync(path.resolve("_dev/reports/preview/motion-"));
    const images = { action: action.data, studio: studio.data, sequence, ...(contact ? { contact } : {}), ...comparison };
    for (const [name, data] of Object.entries(images)) {
      fs.writeFileSync(path.join(dir, name + ".png"), Buffer.from(String(data), "base64"));
    }
    fs.writeFileSync(path.join(dir, "frames.json"), JSON.stringify({ build, sha256, ...report }, null, 2));
    const { frames, steps, ...summary } = report;
    console.log(dir, sha256.slice(0, 12), summary, frames.length + " 帧", steps.map((step) => step.kind).join(" → "));
    // 保留失败现场，便于逐帧定位哪一层没有换边。
    if (kind === "halftime" || kind === "knockout") assert.deepEqual(report.errors, []);
  } finally {
    await close();
    // 只清除本次新建的临时副本和浏览器配置，Windows 可能稍晚释放文件句柄。
    const target = fs.realpathSync(scratch);
    assert(path.dirname(target) === temp && target === scratch, "临时目录已改变");
    fs.rmSync(target, { recursive: true, maxRetries: 8, retryDelay: 300 });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
