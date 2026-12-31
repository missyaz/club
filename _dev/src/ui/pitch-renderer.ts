// 网页和小游戏共用解说及高光优先级，文字和动画都只读已播出的事件。
function minuteLabel(minute: number) {
  return (minute > 90 ? "90+" + (minute - 90) : minute) + "′";
}

// 网页和微信共用票据文案，分成比例来自本场结算，不读取重播时的票价。
function ticketSummary(t: MatchTimeline) {
  const { gate, settlement } = t.ftState;
  const ticket = settlement?.ticket;
  if (!ticket) {
    const noShare = gate.venue === "away" && gate.compType !== "domestic_cup";
    return { income: noShare ? "客场无分成" : "本场无票据", detail: "" };
  }
  const income = `${ticket.recognizedIncome < 0 ? "−" : "+"}€${Math.abs(ticket.recognizedIncome)}M`;
  const split = gate.venue === "neutral" ? "中立场无分成"
    : gate.compType === "domestic_cup" ? "分成 " + Math.round(ticket.ownerShare * 100) + "%"
    : gate.compType === "league" ? "季票分摊 €" + ticket.seasonRecognized + "M" : "主场全额归属";
  return { income, detail: "现金净额 €" + ticket.cashReceived + "M · " + split };
}

function localComment(t: MatchTimeline, minute: number, state: MatchSnapshot) {
  if (!minute) return t.focus ? t.focus + "即将开球，双方首发已经入场。" : "双方列队入场，等待开球。";
  if (minute === t.end) {
    const last = state.penaltyWinner ? historyName(state.penaltyWinner) + " 点球取胜"
      : state.score[0] === state.score[1] ? "双方战平"
      : t.teams[Number(state.score[1] > state.score[0])].name + " 取胜";
    return "全场结束 · " + last;
  }
  if (minute === 45 && !t.htChoice) return "半场结束 · 主帅回到更衣室，等待你的意见。";
  if (minute === 45 && t.htChoice) return "主帅 · " + t.response;
  const event = tvHighlight(t, minute);
  if (event) return minuteLabel(minute) + " " + event.text;
  const side = Number(t.momentum[minute - 1] < 0);
  const leading = state.score[side] > state.score[1 - side];
  const lines = ["在中场连续传递", "从边路寻找突破口", "回传重新组织进攻", "向对方禁区推进",
    leading ? "放慢节奏，耐心控制球权" : "提速前插，试图打破防线",
    state.changes[side] ? "换人后重新梳理配合" : "中路接应，拉开宽度"];
  return t.teams[side].name + lines[(minute * 5 + Math.abs(t.momentum[minute - 1])) % lines.length] + "。";
}

function tvHighlight(t: MatchTimeline, minute: number) {
  const order = ["goal", "red", "injury", "sub", "yellow", "save", "mistake", "miss", "shot"];
  return t.events.filter(e => e.minute === minute && order.includes(e.kind))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))[0];
}

// 无球跑位和传球用独立视觉种子，不影响赛果。
function pitchRenderer(
  canvas: HTMLCanvasElement,
  surface?: { createCanvas: () => HTMLCanvasElement; pixels: number },
) {
  const ctx = canvas.getContext("2d");
  const width = 1080;
  const height = 700;
  const turf = surface ? surface.createCanvas() : document.createElement("canvas");
  turf.width = width;
  turf.height = height;
  const field = turf.getContext("2d");
  const circle = (g: CanvasRenderingContext2D, x: number, y: number, radius: number) => {
    g.beginPath();
    g.arc(x, y, radius, 0, Math.PI * 2);
  };
  // 草纹、球门和边线单独缓存，动画帧仅绘制动态球员和足球。
  field.fillStyle = "#246644";
  field.fillRect(0, 0, width, height);
  for (let i = 0; i < 16; i++) {
    field.fillStyle = i % 2 ? "#276f4a" : "#2d7c54";
    field.fillRect(36 + i * 63, 24, 63, 652);
  }
  field.strokeStyle = "rgba(246,255,227,.75)";
  field.lineWidth = 2.3;
  field.strokeRect(36, 24, 1008, 652);
  field.beginPath();
  field.moveTo(540, 24);
  field.lineTo(540, 676);
  field.stroke();
  circle(field, 540, 350, 89);
  field.stroke();
  field.fillStyle = "#eef7d4";
  circle(field, 540, 350, 4);
  field.fill();
  for (const flip of [false, true]) {
    field.save();
    if (flip) {
      field.translate(width, 0);
      field.scale(-1, 1);
    }
    field.strokeRect(36, 157, 158, 386);
    field.strokeRect(36, 262, 53, 176);
    field.strokeRect(9, 311, 27, 78);
    field.lineWidth = 0.9;
    for (let i = 0; i < 10; i++) field.strokeRect(9, 311 + i * 8, 27, 6);
    field.lineWidth = 2.3;
    circle(field, 142, 350, 3.5);
    field.fill();
    field.beginPath();
    field.arc(142, 350, 89, -0.94, 0.94);
    field.stroke();
    field.restore();
  }

  type Spot = { p: BroadcastPlayer; x: number; y: number; side: number; stamina: number; yellow: boolean };
  let lastMinute = -1;
  let players: Spot[] = [];
  let targets: Spot[] = [];
  let event: MatchEvent;
  // 保存上一段传球的落点和阵型偏移，避免攻守转换时整队瞬移。
  let attack = 0;
  let drift = 0;
  let origin = { x: 540, y: 350 };
  let ball = origin;
  let previousAttack = 0;
  let previousDrift = 0;
  let size = 0;

  function lineup(t: MatchTimeline, minute: number) {
    const spots: Spot[] = [];
    t.teams.forEach((team, side) => {
      const present = pitchPlayers(t, side, minute);
      // 保留离场前的位置，替补继承被换者的站位，红牌留下真正的空缺。
      const lines = new Map<string, number[]>();
      team.players.slice(0, team.starters).forEach((p, slot) => {
        const line = ["中卫", "边后卫"].includes(p.position) ? "防线"
          : ["后腰", "中场"].includes(p.position) ? "中场"
          : p.position === "门将" ? "门将" : "锋线";
        if (!lines.has(line)) lines.set(line, []);
        lines.get(line).push(slot);
      });
      for (const [line, slots] of lines) {
        const x = { 门将: 86, 防线: 251, 中场: 427, 锋线: 592 }[line];
        slots.forEach((slot, index) => {
          const p = present[slot];
          if (!p) return;
          const y = 56 + 588 * (index + 0.5) / slots.length;
          spots.push({
            p, side, x: side ? width - x : x, y,
            stamina: broadcastFitness(t, side, p, minute),
            yellow: t.events.some(e => e.kind === "yellow" && e.player === p.key && e.minute <= minute),
          });
        });
      }
    });
    return spots;
  }
  function drawPlayer(spot: Spot, x: number, y: number, owner: boolean) {
    const keeper = spot.p.position === "门将";
    // 两端使用相同的草坪、球衣和门将色，号码按球衣亮度切换深浅。
    const color = keeper ? spot.side ? "#e4b64f" : "#72bc86"
      : spot.side ? "#bb4741" : "#83b4d2";
    ctx.fillStyle = "#082b3080";
    ctx.beginPath();
    ctx.ellipse(x + 3, y + 12, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    // 体能提示在内，持球光环在外；两圈之间保留间隔，缩小到手机宽度也能辨认。
    if (spot.stamina < 74) {
      circle(ctx, x, y, 23);
      ctx.strokeStyle = spot.stamina < 55 ? "#ed5345" : "#efa631";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    if (owner) {
      circle(ctx, x, y, 30);
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    circle(ctx, x, y, 18);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#f5fff9";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = !keeper && spot.side ? "#fffaf4" : "#142f2d";
    ctx.font = "bold 21px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(spot.p.number), x, y + 1);
    if (spot.yellow) {
      ctx.fillStyle = "#ffda4d";
      ctx.fillRect(x + 13, y - 23, 9, 13);
    }
  }
  return (t: MatchTimeline, minute: number, fraction: number) => {
    // 微信离屏画布没有 DOM 宽度或 window，由小游戏传入实际像素宽度。
    const pixels = surface?.pixels ??
      Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
    if (pixels && size !== pixels) {
      size = pixels;
      canvas.width = pixels;
      canvas.height = Math.round(pixels * height / width);
      ctx.setTransform(pixels / width, 0, 0, pixels / width, 0, 0);
    }
    if (lastMinute !== minute) {
      previousAttack = attack;
      previousDrift = drift;
      origin = event?.kind === "goal" ? { x: 540, y: 350 } : ball;
      const prior = event?.kind === "shot" || event?.kind === "goal" ? null : targets[1];
      lastMinute = minute;
      players = lineup(t, minute);
      event = tvHighlight(t, minute);
      const rngVisual = NEWGEN.stream(t.seed + "/visual/" + minute);
      const possession = event?.kind === "save" ? 1 - event.side
        : event?.side ?? Number(t.momentum[Math.max(0, minute - 1)] < 0);
      const outfield = players.filter(p => p.side === possession && p.p.position !== "门将");
      const pool = outfield.length ? outfield : players;
      const receiver = pool.find(p => p.p.key === event?.player) ?? pool[Math.floor(rngVisual() * pool.length)];
      const others = pool.filter(p => p !== receiver);
      const giver = others.find(p => p.p.key === event?.assist) ??
        others.find(p => p.p.key === prior?.p.key) ?? others[Math.floor(rngVisual() * others.length)];
      targets = [giver ?? receiver, receiver];
    }
    ctx.drawImage(turf, 0, 0);
    const [from, to] = targets;
    if (!from || !to) return;
    const side = to.side;
    const time = minute + fraction;
    const shooting = event?.kind === "goal" || event?.kind === "save" || event?.kind === "shot";
    const u = clamp(fraction / (shooting ? 0.46 : 0.9), 0, 1);
    const pass = u * u * (3 - 2 * u);
    const shot = shooting ? clamp((fraction - 0.46) / 0.36, 0, 1) : 0;
    const move = fraction * fraction * (3 - 2 * fraction);
    const push = Math.abs(t.momentum[Math.max(0, minute - 1)]);
    const target = (side ? -1 : 1) * (shooting ? 184 : 42 + push);
    attack = previousAttack + (target - previousAttack) * move;
    const ballY = from.y * (1 - pass) + to.y * pass;
    drift = previousDrift + ((ballY - 350) * 0.19 - previousDrift) * move;
    const goalX = side ? 24 : 1056;
    const save = event?.kind === "save";
    const goalY = 350 + (minute % 2 ? 1 : -1) * (event?.kind === "shot" ? 83 : 27);
    function position(p: Spot) {
      const keeper = p.p.position === "门将";
      if (keeper && save && p.side !== side) {
        return { x: p.x + (goalX - p.x) * shot * 0.48, y: 350 + (goalY - 350) * shot };
      }
      return {
        x: clamp(p.x + (keeper ? 0.12 : 1) * (attack + Math.sin(time * 1.8 + p.p.number) * 26), 64, 1016),
        y: clamp(p.y + drift + Math.cos(time * 2.1 + p.p.number * 2) * 17, 50, 650),
      };
    }
    for (const p of players) {
      const pos = position(p);
      drawPlayer(p, pos.x, pos.y, !shot && p === (pass < 0.5 ? from : to));
    }
    const a = position(from);
    const b = position(to);
    const endX = save ? (side ? 56 : 1024) : goalX;
    const startX = a.x * (1 - pass) + b.x * pass + (side ? -19 : 19);
    const startY = a.y * (1 - pass) + b.y * pass + 11;
    const receive = Math.min(1, fraction * 5);
    const x = origin.x + (startX * (1 - shot) + endX * shot - origin.x) * receive;
    const y = origin.y + (startY * (1 - shot) + goalY * shot - origin.y) * receive;
    ball = { x, y };
    for (let i = 5; i >= 0; i--) {
      ctx.globalAlpha = 1 - i * 0.17;
      const dx = shot ? endX - b.x : b.x - a.x;
      const dy = shot ? goalY - b.y : b.y - a.y;
      circle(ctx, x - dx * i * 0.022, y - dy * i * 0.022, 8 - i);
      ctx.fillStyle = "#fffefa";
      ctx.fill();
      if (i === 0) {
        ctx.strokeStyle = "#253936";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    if (event?.kind === "goal" && shot === 1) {
      ctx.fillStyle = "#ffeda53d";
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = "#fff4ac";
      ctx.lineWidth = 6;
      ctx.strokeRect(side ? 9 : 1044, 311, 27, 78);
    }
    if (event && event.kind !== "shot") {
      // 高光以顶部短签提示，完整人名和助攻详情留在下方解说，不遮住底线球员。
      const labels = {
        goal: event.winner ? "绝杀" : "进球", red: "红牌", yellow: "黄牌", sub: "换人",
        save: event.text.includes("神扑") ? "神扑" : "扑救", injury: "伤退", miss: "错失良机", mistake: "失误",
      };
      const actor = t.teams[event.side].players.find(p => p.key === event.player);
      const text = minuteLabel(minute) + "  " + (labels[event.kind] ?? "场上") + " · " +
        (actor?.name ?? t.teams[event.side].name);
      ctx.font = "bold 28px sans-serif";
      const length = Math.min(ctx.measureText(text).width + 48, 660);
      ctx.beginPath();
      ctx.arc(540 - length / 2 + 25, 46, 25, Math.PI / 2, Math.PI * 1.5);
      ctx.arc(540 + length / 2 - 25, 46, 25, -Math.PI / 2, Math.PI / 2);
      ctx.fillStyle = "rgba(20,38,31,.9)";
      ctx.fill();
      ctx.fillStyle = "#fcfaf6";
      ctx.textAlign = "center";
      ctx.fillText(text, 540, 47, length - 32);
    }
  };
}
