// 网页和小游戏共用解说及高光优先级，文字和动画都只读已播出的事件。
function broadcastPeriod(t: MatchTimeline, minute: number, step?: MatchStep) {
  if (!step && minute === t.end) return "终场";
  if (!minute) return "赛前";
  if (!step && minute === 45 && !t.htChoice) return "半场";
  if (step?.kind === "shootout") return "点球大战";
  if (t.extra && minute > t.extra.regulationEnd) {
    return minute <= t.extra.halfEnd ? "加时上半场" : "加时下半场";
  }
  return minute <= 45 ? "上半场" : "下半场";
}

// 三档都是恒速播放。只有观众主动换档、选倍速或开慢放，模拟时钟的倍率才会改变。
const densityNames = { full: "全场", highlights: "快看", clips: "速览" };
const nextDensity = { full: "highlights", highlights: "clips", clips: "full" } as const;
const pitchRates = { full: 1, highlights: 2, clips: 6 };
const deflectedGoalContact = 0.14;

function pitchSpeed(live: MatchBroadcast, speed: number = live.speed) {
  const base = pitchRates[live.density ?? "full"];
  return base * speed * (live.slow ? 0.5 : 1);
}

function pitchModeLabel(live: MatchBroadcast) {
  return densityNames[live.density ?? "full"] + " " + pitchSpeed(live) + "×";
}

interface PitchLookup {
  groups: number[][];
  weights: number[][];
  durations: number[];
}

// 轨迹是唯一时间基准。普通配合、射门、重开和补时共用一套动作分界。
const pitchIndexes = new WeakMap<MatchTimeline, PitchLookup>();
function pitchLookup(t: MatchTimeline): PitchLookup {
  const cached = pitchIndexes.get(t);
  if (cached) return cached;
  const groups: number[][] = [];
  const weights: number[][] = [];
  const durations: number[] = [];
  const { frames } = matchMotion(t);
  t.steps.forEach((play, i) => {
    (groups[play.minute] ??= []).push(i);
  });
  groups.forEach((indices, minute) => {
    let total = 0;
    const ends = indices.map(index => {
      total += frames[index].duration;
      return total;
    });
    durations[minute] = total;
    weights[minute] = ends.map(end => end / total);
  });
  const lookup = { groups, weights, durations };
  pitchIndexes.set(t, lookup);
  return lookup;
}

function pitchSegment(cuts: number[], fraction: number) {
  let offset = 0;
  while (offset < cuts.length - 1 && fraction >= cuts[offset] - 1e-12) offset++;
  const start = offset ? cuts[offset - 1] : 0;
  const u = clamp((fraction - start) / (cuts[offset] - start), 0, 1);
  return { offset, u };
}

// 每帧只换算一次模拟秒数。跨分钟或中场分支时，将余秒交给新的动作序列。
function advancePitchClock(live: MatchBroadcast, seconds: number, commitMinute?: () => void) {
  if (live.paused || seconds <= 0) return false;
  let remaining = seconds * pitchSpeed(live);
  let crossed = false;
  for (let m = live.minute + 1; m <= live.timeline.end; m++) {
    const t = live.timeline;
    const lookup = t.steps?.length ? pitchLookup(t) : undefined;
    // 无动作的旧录像沿用整分钟节奏，上半场补时仍分别计时。
    const duration = lookup?.durations[m] ?? 0.8 * (m === 45 ? 1 + (t.firstAdded ?? 0) : 1);
    const position = live.fraction ?? 0;
    const left = (1 - position) * duration;
    if (remaining < left - 1e-10) {
      live.fraction = position + remaining / duration;
      break;
    }
    remaining -= left;
    live.fraction = 0;
    if (commitMinute) commitMinute();
    // 旧调用者按返回值自行提交最后一分钟。
    else if (crossed) live.minute++;
    crossed = true;
    if (live.paused || live.phase === "halftime" || remaining <= 1e-10) break;
  }
  return crossed;
}

// H5 和微信仅在到达整分钟时推进业务状态，回放始终只动本地游标。
function advanceBroadcastFrame(s, live: MatchBroadcast, seconds: number, replay: boolean) {
  return advancePitchClock(live, seconds, () => {
    if (replay) {
      live.minute++;
      if (live.minute === 45) live.phase = "second_half";
      return;
    }
    stepBroadcast(s, live.timeline.seed, live.minute + 1);
    if (live.phase === "halftime") {
      if (live.stopAtHalf) live.paused = true;
      else chooseInterval(s, live.timeline.seed, "quiet");
    }
  });
}

// 45 分钟包含上半场的全部补时。换边后即使时钟余量恰好为零也要画下一段的中圈开球。
function pitchKickoff(live: MatchBroadcast) {
  const { phase, minute, timeline: { extra } } = live;
  return phase === "second_half" &&
    (minute === 45 || minute === extra?.regulationEnd || minute === extra?.halfEnd);
}

function paintPitchFrame(draw: ReturnType<typeof pitchRenderer>, live: MatchBroadcast) {
  const { timeline, minute, fraction = 0 } = live;
  const kickoff = pitchKickoff(live);
  if (!timeline.steps) {
    // 旧录像用开场阵型重开，避免重播第 45 分钟的射门或提前显示第 46 分钟的结果。
    return draw(timeline, kickoff ? 0 : minute, fraction, false, kickoff || minute > 45);
  }
  const running = live.phase === "first_half" || live.phase === "second_half";
  if (running && (fraction > 0 || kickoff)) draw(timeline, minute + 1, fraction, live.analysis);
  else draw(timeline, minute, 1, live.analysis);
}

function pitchCursor(t: MatchTimeline, minute: number, fraction: number) {
  const lookup = pitchLookup(t);
  const indices = lookup.groups[minute];
  if (!indices?.length) return;
  const { offset, u } = pitchSegment(lookup.weights[minute], fraction);
  const index = indices[offset];
  const step = t.steps[index];
  // 普通射门到门线后才进入 goal，折射还需走完最后一段。计分、解说和看台一起等球入网。
  const pendingGoal = step.kind === "goal" && step.x !== step.tx && u < deflectedGoalContact;
  // 点球到达门线才更新计分牌。结果停留期间仍属同一个动作，单独发一次刷新信号。
  const kickDone = step.kind === "shootout" &&
    (1 - u) * matchMotion(t).frames[index].duration <= shootoutHold + 1e-10;
  const signal = pendingGoal || kickDone ? -index - 1 : index;
  return { index, u, signal, pendingGoal, kickDone };
}

function activePitchCursor(live: MatchBroadcast) {
  // 主帅回应保留到继续播放的第一帧。画布已换边，但此时还没有第 46 分钟的新事件。
  if (live.minute === 45 && !live.fraction) return;
  if (!live.timeline.steps || (!live.fraction && !pitchKickoff(live)) ||
      (live.phase !== "first_half" && live.phase !== "second_half")) return;
  return pitchCursor(live.timeline, live.minute + 1, live.fraction ?? 0);
}

const shootoutLabels = { goal: "罚进", save: "被扑出", miss: "射偏" };

// 只根据已结束的罚球累加，不把点球大战计入全场比分、xG 或常规射门数。
function shootoutBoard(t: MatchTimeline, index: number) {
  const score = [0, 0];
  const history = t.shootout.map((kick, i) => {
    if (kick.result === "goal") score[kick.side]++;
    const player = t.teams[kick.side].players.find(p => p.key === kick.player);
    return {
      side: kick.side,
      round: Math.floor(i / 2) + 1,
      text: player.name + " " + shootoutLabels[kick.result] + " · " + score.join("–"),
    };
  });
  return { round: Math.floor(index / 2) + 1, score: score.join("–"), history };
}

function visibleBroadcast(live: MatchBroadcast) {
  const t = live.timeline;
  const cursor = activePitchCursor(live);
  const current = cursor && t.steps[cursor.index];
  const minute = current?.minute ?? live.minute;
  if (!cursor && minute === t.end) {
    const shootout = t.shootout && shootoutBoard(t, t.shootout.length - 1);
    return { t, minute, step: undefined, shootout };
  }
  const kicking = current?.kind === "shootout";
  const pending = cursor?.pendingGoal || (kicking && !cursor.kickDone);
  const through = cursor && cursor.index - Number(pending);
  const events = t.events.filter(e => e.minute < minute ||
    (e.minute === minute && (!cursor || e.step <= through)));
  const shown = { ...t, events };
  if (minute === 45 && current) {
    shown.firstAdded = current.added ?? 0;
    shown.firstMomentum = t.firstMomentum?.slice(0, shown.firstAdded);
  }
  // 常规时间只显示常规时间的长度。动量槽数量和点球队列都不能提前暗示后续赛果。
  if (t.extra && minute <= t.extra.regulationEnd) {
    shown.end = t.extra.regulationEnd;
    shown.momentum = t.momentum.slice(0, shown.end);
    delete shown.extra;
  }
  if (t.extra || t.shootout) {
    const last = cursor?.index ?? pitchLookup(t).groups[minute]?.at(-1) ?? -1;
    shown.steps = t.steps.slice(0, last + 1);
  }
  let shootout: ReturnType<typeof shootoutBoard>;
  if (kicking) {
    const index = cursor.index - (t.steps.length - t.shootout.length);
    shown.shootout = t.shootout.slice(0, index + Number(cursor.kickDone));
    shootout = shootoutBoard(shown, index);
  } else {
    delete shown.shootout;
  }
  const step = cursor?.pendingGoal ? t.steps[through] : current;
  return { t: shown, minute, step, shootout };
}

const pitchActions: Record<string, string> = {
  pass: "传球", cross: "传中", through: "直塞", dribble: "带球推进", tackle: "抢断",
  interception: "拦截", foul: "犯规", shot: "射门", save: "扑救", goal: "进球",
  clearance: "解围", corner: "角球", offside: "越位", blocked: "封堵", post: "击中门框",
  miss: "射偏", red: "红牌", yellow: "黄牌", sub: "换人", injury: "伤退",
  penalty: "点球", mistake: "失误", penalties: "点球大战", shootout: "点球大战", crowd: "看台",
  freekick: "任意球", throwin: "界外球", var_check: "VAR复核", claim: "出击摘球",
  aerial: "争顶", clash: "冲突", handball: "手球",
};

function shortPitchName(name: string) {
  if (!name) return "";
  const parts = name.split(/[·・\s]+/).filter(Boolean);
  const last = parts.at(-1) || name;
  return last.length > 4 ? last.slice(0, 4) : last;
}

// 终场名单直接使用引擎已结算的个人数据。旧回放没有评分，不用当前赛季表现补算。
function broadcastPlayerLines(t: MatchTimeline, side: number) {
  const team = t.ftState.players?.[side];
  if (!team) return [];
  const lines: string[] = [];
  for (const p of t.teams[side].players) {
    const stats = team[p.key];
    if (!stats) continue;
    const facts = [p.name, stats.minutes + "′", stats.rating.toFixed(1) + " 分"];
    if (stats.goals) facts.push(stats.goals + " 球");
    if (stats.assists) facts.push(stats.assists + " 助");
    if (stats.saves) facts.push(stats.saves + " 扑救");
    if (stats.clean) facts.push("零封");
    lines.push(facts.join(" · "));
  }
  return lines;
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

function localComment(t: MatchTimeline, minute: number, state: MatchSnapshot, current?: MatchStep) {
  if (!minute) return t.focus ? t.focus + "即将开球，双方首发已经入场。" : "双方列队入场，等待开球。";
  if (!current && minute === t.end) {
    const last = state.penaltyWinner ? historyName(state.penaltyWinner) + " 点球取胜"
      : state.score[0] === state.score[1] ? "双方战平"
      : t.teams[Number(state.score[1] > state.score[0])].name + " 取胜";
    return "全场结束 · " + last;
  }
  if (!current && minute === 45 && !t.htChoice) return "半场结束 · 主帅回到更衣室，等待你的意见。";
  if (!current && minute === 45 && t.htChoice) return "主帅 · " + t.response;
  if (current?.kind === "shootout") {
    const team = t.teams[current.side];
    const player = team.players.find(p => p.key === current.player);
    const last = t.shootout.at(-1);
    // 双方交替主罚，只有刚刚完成的同侧点球才可播报结果。
    return team.name + " · " + player.name + (last?.side === current.side
      ? " " + shootoutLabels[last.result] : " 准备主罚");
  }
  const event = tvHighlight(t, minute);
  if (event) return minuteLabel(minute, event.added, t.extra) + " " + event.text;
  if (t.steps) {
    const step = current ?? t.steps.filter(step => step.minute === minute).at(-1);
    if (!step) return "等待比赛继续。";
    const team = t.teams[step.side];
    const actor = team.players.find(p => p.key === step.player);
    const target = team.players.find(p => p.key === step.target);
    const receiver = target && ["cross", "through", "pass", "throwin"].includes(step.kind)
      ? "找" + target.name : "";
    const clock = minuteLabel(minute, step.added, t.extra);
    return `${clock} ${actor?.name ?? team.name}${pitchActions[step.kind] ?? "处理球"}${receiver}。`;
  }
  const side = Number(t.momentum[minute - 1] < 0);
  const leading = state.score[side] > state.score[1 - side];
  const lines = ["在中场连续传递", "从边路寻找突破口", "回传重新组织进攻", "向对方禁区推进",
    leading ? "放慢节奏，耐心控制球权" : "提速前插，试图打破防线",
    state.changes[side] ? "换人后重新梳理配合" : "中路接应，拉开宽度"];
  return t.teams[side].name + lines[(minute * 5 + Math.abs(t.momentum[minute - 1])) % lines.length] + "。";
}

function tvHighlight(t: MatchTimeline, minute: number) {
  const order = ["goal", "red", "var_check", "handball", "penalty", "clash", "injury", "sub",
    "mistake", "yellow", "save", "claim", "post", "blocked", "freekick", "offside",
    "aerial", "miss", "shot", "corner", "throwin", "foul"];
  // 45、45+1、45+2 在存档中同属第 45 分钟，字幕只挑当前补时段的事件。
  return t.events.filter(e => e.minute === minute && order.includes(e.kind) &&
    (minute !== 45 || (e.added ?? 0) === (t.firstAdded ?? 0)))
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))[0];
}

// 双端共用同一套场地坐标。仅缺少 steps 的历史回放沿用旧版的视觉随机流。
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
  const shadow = (x: number, y: number, rx: number, ry: number) => {
    ctx.beginPath();
    if (typeof ctx.ellipse === "function") ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    else ctx.arc(x, y, ry, 0, Math.PI * 2);
    ctx.fill();
  };
  const easeIO = (u: number) => {
    const c = clamp(u, 0, 1);
    return c * c * (3 - 2 * c);
  };
  const lerp = (a: number, b: number, u: number) => a + (b - a) * u;

  // 草纹、禁区、球门和边线单独缓存，动画帧仅绘制动态球员、战术线条和足球。
  field.fillStyle = "#1b4f34";
  field.fillRect(0, 0, width, height);
  for (let i = 0; i < 18; i++) {
    field.fillStyle = i % 2 ? "#236442" : "#29704b";
    field.fillRect(36 + i * 56, 24, 56, 652);
  }
  field.fillStyle = "rgba(255,255,255,0.035)";
  field.fillRect(36, 157, 158, 386);
  field.fillRect(886, 157, 158, 386);
  field.strokeStyle = "rgba(246,255,227,.80)";
  field.lineWidth = 2.4;
  field.strokeRect(36, 24, 1008, 652);
  field.beginPath();
  field.moveTo(540, 24);
  field.lineTo(540, 676);
  field.stroke();
  circle(field, 540, 350, 89);
  field.stroke();
  field.fillStyle = "#eef7d4";
  circle(field, 540, 350, 4.2);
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
    field.lineWidth = 2.4;
    circle(field, 142, 350, 3.6);
    field.fill();
    field.beginPath();
    field.arc(142, 350, 89, -0.94, 0.94);
    field.stroke();
    field.beginPath();
    field.arc(36, 24, 14, 0, Math.PI / 2);
    field.stroke();
    field.beginPath();
    field.arc(36, 676, 14, -Math.PI / 2, 0);
    field.stroke();
    field.restore();
  }

  type Spot = {
    p: BroadcastPlayer;
    ax: number;
    ay: number;
    line: "GK" | "DEF" | "MID" | "ATT";
    side: number;
    stamina: number;
    yellow: boolean;
  };
  type Pt = { x: number; y: number };
  type PassSeg = {
    from: Spot;
    to: Spot;
    t0: number;
    t1: number;
    loft: number;
    isShot?: boolean;
    endPt?: Pt;
    kind?: string;
  };

  let lastMinute = -1;
  let players: Spot[] = [];
  let prevPos = new Map<string, Pt>();
  let currPos = new Map<string, Pt>();
  let segments: PassSeg[] = [];
  let event: MatchEvent | undefined;
  let blockShiftX = 0;
  let blockShiftY = 0;
  let prevShiftX = 0;
  let prevShiftY = 0;
  let ballOrigin: Pt = { x: 540, y: 350 };
  let ballTrail: { x: number; y: number; loft: number }[] = [];
  let size = 0;
  let possessionSide = 0;

  function tacticStyle(tactic: string) {
    if (tactic === "高位逼抢") return { pressX: 54, width: 1.04, compact: 0.92 };
    if (tactic === "铁桶防反" || tactic === "快速防反")
      return { pressX: -48, width: 0.88, compact: 0.78 };
    if (tactic === "三中卫翼卫") return { pressX: 12, width: 1.12, compact: 0.96 };
    if (tactic === "边路冲击" || tactic === "边路传中")
      return { pressX: 16, width: 1.18, compact: 0.98 };
    return { pressX: 28, width: 0.96, compact: 0.88 };
  }

  function roleLine(pos: string): "GK" | "DEF" | "MID" | "ATT" {
    if (pos === "门将") return "GK";
    if (pos === "中卫" || pos === "边后卫") return "DEF";
    if (pos === "后腰" || pos === "中场") return "MID";
    return "ATT";
  }

  function lineup(t: MatchTimeline, minute: number, step?: number) {
    const spots: Spot[] = [];
    t.teams.forEach((team, side) => {
      const present = pitchPlayers(t, side, minute, step);
      const shape = pitchFormation(team, present);
      const st = tacticStyle(team.tactic);
      const lines: Record<"GK" | "DEF" | "MID" | "ATT", number[]> = {
        GK: [], DEF: [], MID: [], ATT: [],
      };
      team.players.slice(0, team.starters).forEach((p, slot) => {
        lines[roleLine(shape?.[slot]?.position ?? p.position)].push(slot);
      });
      const baseX = { GK: 82, DEF: 248, MID: 428, ATT: 590 };
      const order: ("GK" | "DEF" | "MID" | "ATT")[] = ["GK", "DEF", "MID", "ATT"];
      for (const ln of order) {
        const slots = lines[ln];
        const rawX = baseX[ln] + (ln === "GK" ? 0 : st.pressX);
        slots.forEach((slot, idx) => {
          const p = present[slot];
          if (!p) return;
          const rel = slots.length === 1 ? 0.5 : (idx + 0.5) / slots.length;
          const spread = ln === "GK" ? 0 : (rel - 0.5) * 560 * st.width;
          const edgeBend =
            slots.length >= 3 && (idx === 0 || idx === slots.length - 1) && ln !== "GK"
              ? (ln === "DEF" ? 26 : 30)
              : 0;
          const anchor = shape?.[slot];
          const localX = anchor
            ? clamp(anchor.x * width + (ln === "GK" ? 0 : st.pressX), 72, 680)
            : clamp(rawX + edgeBend, 72, 680);
          const lateral = anchor ? (anchor.y - 0.5) * height * st.width : spread;
          spots.push({
            p,
            side,
            line: ln,
            ax: side ? width - localX : localX,
            ay: clamp(350 + lateral, 56, 644),
            stamina: broadcastFitness(t, side, p, minute),
            yellow: t.events.some(
              e => e.kind === "yellow" && e.player === p.key &&
                (e.minute < minute || (e.minute === minute && (step == null || e.step <= step))),
            ),
          });
        });
      }
    });
    return spots;
  }

  function pickByLine(list: Spot[], lines: ("GK" | "DEF" | "MID" | "ATT")[], rng: () => number, exclude?: Set<string>) {
    const cands = list.filter((s) => lines.includes(s.line) && (!exclude || !exclude.has(s.p.key)));
    const fallback = list.filter((s) => !exclude || !exclude.has(s.p.key));
    const pool = cands.length ? cands : fallback.length ? fallback : list;
    return pool[Math.floor(rng() * pool.length)];
  }

  function buildMinuteSequence(t: MatchTimeline, minute: number, rng: () => number) {
    const ev = tvHighlight(t, minute);
    const mom = t.momentum[Math.max(0, minute - 1)] || 0;
    possessionSide =
      ev?.kind === "save" ? 1 - ev.side
      : ev?.side ?? Number(mom < 0);

    const atk = players.filter((s) => s.side === possessionSide);
    const def = players.filter((s) => s.side !== possessionSide);
    const atkOut = atk.filter((s) => s.line !== "GK");
    const atkPool = atkOut.length ? atkOut : atk;
    const used = new Set<string>();
    const segs: PassSeg[] = [];
    const targetGoalX = possessionSide ? 24 : 1056;
    const isShotEv = ev && (ev.kind === "goal" || ev.kind === "save" || ev.kind === "shot" || ev.kind === "miss");

    const hero = ev?.player ? atk.find((s) => s.p.key === ev.player) : null;
    const assister = ev?.assist ? atk.find((s) => s.p.key === ev.assist) : null;

    if (isShotEv) {
      const shooter = hero ?? pickByLine(atkPool, ["ATT", "MID"], rng);
      used.add(shooter.p.key);
      const creator = assister ?? pickByLine(atkPool, ["MID", "ATT"], rng, used);
      used.add(creator.p.key);
      const builder = pickByLine(atkPool, ["DEF", "MID"], rng, used);
      const shotY =
        ev.kind === "miss" || ev.kind === "shot"
          ? 350 + (rng() < 0.5 ? -1 : 1) * (58 + rng() * 55)
          : 350 + (rng() - 0.5) * 58;
      const isCross = Math.abs(creator.ay - 350) > 165;
      const endX =
        ev.kind === "save" ? (possessionSide ? 56 : 1024)
        : ev.kind === "goal" ? (possessionSide ? 16 : 1064)
        : targetGoalX;
      segs.push({ from: builder, to: creator, t0: 0.0, t1: 0.28, loft: rng() < 0.35 ? 0.6 : 0.15 });
      segs.push({ from: creator, to: shooter, t0: 0.28, t1: 0.58, loft: isCross ? 0.9 : 0.22 });
      segs.push({
        from: shooter,
        to: shooter,
        t0: 0.58,
        t1: 0.86,
        loft: ev.kind === "goal" ? 0.45 : 0.55,
        isShot: true,
        endPt: { x: endX, y: shotY },
        kind: ev.kind,
      });
    } else if (ev?.kind === "mistake") {
      const villain = hero ?? pickByLine(def.length ? def : players, ["DEF", "MID"], rng);
      const stealer = pickByLine(atkPool, ["ATT", "MID"], rng);
      const runner = pickByLine(atkPool, ["ATT", "MID"], rng, new Set([stealer.p.key]));
      segs.push({ from: villain, to: stealer, t0: 0.0, t1: 0.42, loft: 0.1 });
      segs.push({ from: stealer, to: runner, t0: 0.42, t1: 0.88, loft: 0.35 });
    } else {
      const p1 = pickByLine(atkPool, ["DEF", "MID"], rng);
      used.add(p1.p.key);
      const p2 = hero && rng() < 0.35 ? hero : pickByLine(atkPool, ["MID"], rng, used);
      used.add(p2.p.key);
      const p3 = hero && !used.has(hero.p.key) ? hero : pickByLine(atkPool, ["ATT", "MID"], rng, used);
      used.add(p3.p.key);
      const p4 = pickByLine(atkPool, ["MID", "ATT"], rng, used);
      segs.push({ from: p1, to: p2, t0: 0.0, t1: 0.32, loft: Math.abs(p1.ax - p2.ax) > 220 ? 0.65 : 0.12 });
      segs.push({ from: p2, to: p3, t0: 0.32, t1: 0.66, loft: Math.abs(p2.ay - p3.ay) > 230 ? 0.75 : 0.18 });
      segs.push({ from: p3, to: p4, t0: 0.66, t1: 0.96, loft: 0.2 });
    }
    return segs;
  }

  function drawNameTag(name: string, x: number, y: number, highlight: boolean) {
    const text = shortPitchName(name);
    if (!text) return;
    ctx.font = highlight ? "bold 25px sans-serif" : "600 16px sans-serif";
    const w = (typeof ctx.measureText === "function" ? ctx.measureText(text).width : text.length * 20) + 14;
    const ty = y > height - 76 ? y - 40 : y + 40;
    const tx = clamp(x, w / 2 + 12, width - w / 2 - 12);
    ctx.fillStyle = highlight ? "rgba(14, 30, 25, 0.86)" : "rgba(14, 30, 25, 0.56)";
    ctx.fillRect(tx - w / 2, ty - 15, w, 30);
    ctx.fillStyle = highlight ? "#fef3c7" : "#f1f5f2";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, tx, ty + 0.5);
  }

  function drawPlayer(
    spot: Spot,
    x: number,
    y: number,
    isCarrier: boolean,
    isTarget: boolean,
    heading?: number,
    showName = isCarrier || isTarget,
    waiting = false,
  ) {
    const keeper = spot.line === "GK";
    const color = keeper ? (spot.side ? "#e4b64f" : "#72bc86")
      : spot.side ? "#c04b44" : "#7db4d6";
    ctx.fillStyle = "rgba(8, 35, 28, 0.46)";
    if (!waiting) shadow(x + 2, y + 11, 17, 9);
    if (!waiting && spot.stamina < 74) {
      circle(ctx, x, y, 21);
      ctx.strokeStyle = spot.stamina < 55 ? "#ed5345" : "#efa631";
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }
    if (isCarrier) {
      circle(ctx, x, y, 27);
      ctx.strokeStyle = "rgba(253, 230, 138, 0.96)";
      ctx.lineWidth = 3.2;
      ctx.stroke();
    } else if (isTarget) {
      circle(ctx, x, y, 24);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.52)";
      if (typeof ctx.setLineDash === "function") ctx.setLineDash([5, 5]);
      ctx.lineWidth = 2;
      ctx.stroke();
      if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
    }
    if (heading != null && Number.isFinite(heading)) {
      const hx = x + Math.cos(heading) * 20;
      const hy = y + Math.sin(heading) * 20;
      circle(ctx, hx, hy, 4.0);
      ctx.fillStyle = isCarrier ? "#fde68a" : "rgba(255,255,255,0.72)";
      ctx.fill();
    }
    circle(ctx, x, y, waiting ? 12 : 16.5);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "#f7fff9";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = !keeper && spot.side ? "#fffaf4" : "#102826";
    ctx.font = waiting ? "bold 15px Arial" : "bold 20px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(spot.p.number), x, y + 1);
    if (!waiting && spot.yellow) {
      ctx.fillStyle = "#ffda4d";
      ctx.fillRect(x + 11, y - 20, 8, 11);
    }
    if (showName) {
      drawNameTag(spot.p.name, x, y, isCarrier || isTarget);
    }
  }

  // 推演坐标始终以球队为基准。下半场将地面落点绕中圈转半圈，保留队员的左右边路关系。
  // 只投影坐标，球高、阴影、球衣号码和字幕仍按屏幕方向绘制，微信离屏画布也走同一条路径。
  function pitchView(swapped: boolean) {
    return {
      x: (px: number) => swapped ? width - px : px,
      y: (py: number) => swapped ? height - py : py,
      turn: swapped ? Math.PI : 0,
      net: (side: number) => Boolean(side) !== swapped ? 9 : 1044,
    };
  }
  const firstHalf = pitchView(false);
  const secondHalf = pitchView(true);
  let legacyView = firstHalf;

  // 场地、图标和脚下足球共享同一采样时刻。重绘不产生新的物理帧。
  let source: MatchTimeline;
  let activeIndex = -1;
  function drawForward(t: MatchTimeline, minute: number, fraction: number, analysis: boolean) {
    const cursor = pitchCursor(t, minute, fraction);
    const { index, u } = cursor ?? { index: 0, u: 0 };
    if (source !== t || activeIndex !== index) {
      source = t;
      activeIndex = index;
      players = lineup(t, t.steps[index].minute, index);
      // 点球大战只保留有资格主罚的球员，双方人数在加时结束时取齐。
      if (t.steps[index].kind === "shootout") {
        const eligible = matchMotion(t).frames[index].start;
        players = players.filter(sp => eligible.has(sp.p.key));
      }
    }
    const step = t.steps[index];
    const frame = matchMotion(t).frames[index];
    const sample = sampleMotion(t, index, u);
    // 加时重新选边，第二段交换球门。点球大战双方依次朝右侧的同一座球门罚球。
    let reversed = step.minute > 45;
    if (t.extra && step.minute > t.extra.regulationEnd) {
      reversed = t.extra.reversed !== (step.minute > t.extra.halfEnd);
    }
    if (step.kind === "shootout") reversed = step.side === 1;
    const view = reversed ? secondHalf : firstHalf;
    const sx = 1008 / 105;
    const sy = 652 / 68;
    const bx = view.x(36 + sample.ball.x * sx);
    const by = view.y(24 + sample.ball.y * sy);
    const loft = sample.ball.z * sx;
    const rawStart = { x: view.x(36 + step.x * 1008), y: view.y(24 + step.y * 652) };
    // 号码避让只参考前后两个触球点。拨球时距离不断变化，不能让球反向推着人一顿一顿地走。
    const bodies = new Map<string, { x: number; y: number; heading: number; contact: number }>();
    const contactWeight = (p: FieldPoint, ball: FieldPoint) => clamp(2.1 - pitchDistance(p, ball), 0, 1);
    for (const [key, player] of sample.players) {
      const start = frame.start.get(key);
      const finish = frame.finish.get(key);
      const phase = easeIO(motionProgress(frame, key, u));
      const first = contactWeight(start, frame.from) * (1 - phase);
      const last = contactWeight(finish, frame.to) * phase;
      // 扑救和争顶时足球本身已有垂直投影，高空接触无需再把图标向后推。
      const shift = first * clamp((start.x - frame.from.x) / 0.85, -1, 1) * clamp(1 - frame.startHeight / 2, 0, 1) +
        last * clamp((finish.x - frame.to.x) / 0.85, -1, 1) * clamp(1 - frame.endHeight / 2, 0, 1);
      bodies.set(key, {
        contact: start === finish ? 1 : first + last,
        x: view.x(36 + player.x * sx + shift * 12),
        y: view.y(24 + player.y * sy),
        heading: player.heading + view.turn,
      });
    }
    // 真实墙员肩并肩，但号码盘直径约等于场上 3.4 米。只沿墙面展开图标，保留防守纵深。
    if (frame.wall?.length > 1) {
      const setting = step.kind === "freekick";
      const marks = setting ? frame.finish : frame.start;
      const first = marks.get(frame.wall[0]);
      const next = marks.get(frame.wall[1]);
      const time = setting ? (u - 1) * frame.duration : u * frame.duration - (frame.duration - frame.flight);
      const join = setting ? easeIO(clamp(1 + time / 1.2, 0, 1))
        : 1 - easeIO(clamp(time / Math.min(0.72, frame.flight), 0, 1));
      const jump = step.kind === "shot" ? 7 * Math.sin(Math.PI * clamp(time / 0.49, 0, 1)) : 0;
      const sign = view.turn ? -1 : 1;
      for (const [i, key] of frame.wall.entries()) {
        const body = bodies.get(key);
        const offset = (i - (frame.wall.length - 1) / 2) * 25 * join * sign / 0.85;
        body.x += (next.x - first.x) * offset;
        body.y += (next.y - first.y) * offset - jump * join;
        body.contact = Math.max(body.contact, join);
      }
    }
    // 拼抢时优先保留实际触球人的位置，其他号码适度错开。
    const icons = [...bodies.values()];
    for (let i = 0; i < icons.length; i++) {
      const a = icons[i];
      for (let j = 0; j < i; j++) {
        const b = icons[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (dx * dx + dy * dy >= 36 * 36) continue;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const shift = (36 - dist) * 0.46 / Math.max(15, dist);
        const moveA = shift * (1 - a.contact);
        const moveB = shift * (1 - b.contact);
        a.x += dx * moveA;
        a.y += dy * moveA;
        b.x -= dx * moveB;
        b.y -= dy * moveB;
      }
    }
    const card = ["red", "yellow", "foul", "injury", "clash", "handball"].includes(step.kind);
    const finish = ["shot", "goal", "post", "miss", "save", "blocked", "shootout"].includes(step.kind);
    // 分析只显示已经走过的球路和当前参与者的跑位，不将断球、射门结果提前画出来。
    if (analysis) {
      ctx.save();
      ctx.lineWidth = 3;
      let from = index;
      while (step.kind !== "shootout" && from > 0 && index - from < 3 &&
             !matchMotion(t).frames[from].reset) from--;
      for (let i = from; i <= index; i++) {
        const segment = matchMotion(t).frames[i];
        const action = t.steps[i];
        const end = i === index ? u : 1;
        ctx.strokeStyle = action.side ? "rgba(255,187,156,0.82)" : "rgba(178,230,255,0.88)";
        if (typeof ctx.setLineDash === "function") ctx.setLineDash(action.kind === "dribble" ? [] : [9, 7]);
        ctx.beginPath();
        ctx.moveTo(view.x(36 + segment.from.x * sx), view.y(24 + segment.from.y * sy));
        for (let n = 1; n <= 16; n++) {
          const pos = motionBall(action, segment, end * n / 16);
          ctx.lineTo(view.x(36 + pos.x * sx), view.y(24 + pos.y * sy));
        }
        ctx.stroke();
      }
      if (typeof ctx.setLineDash === "function") ctx.setLineDash([4, 5]);
      ctx.strokeStyle = "rgba(255,237,158,0.9)";
      for (const key of [step.player, step.target]) {
        if (!frame.start.has(key)) continue;
        const p = frame.start.get(key);
        ctx.beginPath();
        ctx.moveTo(view.x(36 + p.x * sx), view.y(24 + p.y * sy));
        for (let n = 1; n <= 10; n++) {
          const pos = motionAt(frame, key, u * n / 10);
          ctx.lineTo(view.x(36 + pos.x * sx), view.y(24 + pos.y * sy));
        }
        ctx.stroke();
      }
      if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
      ctx.restore();
    }

    // 3. 越位红色划线演出
    if (step.kind === "offside") {
      ctx.save();
      ctx.strokeStyle = "rgba(248, 86, 74, 0.92)";
      ctx.lineWidth = 3;
      if (typeof ctx.setLineDash === "function") ctx.setLineDash([10, 8]);
      ctx.beginPath();
      const line = step.line === undefined ? rawStart.x : view.x(36 + step.line * 1008);
      ctx.moveTo(line, 24);
      ctx.lineTo(line, 676);
      ctx.stroke();
      if (step.launch !== undefined) {
        const run = view.x(36 + step.launch * 1008);
        ctx.fillStyle = "rgba(248, 86, 74, 0.22)";
        ctx.fillRect(line, 24, run - line, 652);
      }
      if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
      ctx.restore();
    }

    // 4. 进球球网金光与庆祝氛围
    const kickIndex = step.kind === "shootout" ? index - (t.steps.length - t.shootout.length) : -1;
    const result = cursor?.kickDone ? t.shootout[kickIndex].result : undefined;
    if (result === "goal" || (step.kind === "goal" && (!frame.flight || u >= deflectedGoalContact))) {
      ctx.fillStyle = `rgba(255, 224, 110, ${(0.16 + 0.14 * Math.sin(u * Math.PI)).toFixed(2)})`;
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "rgba(255,220,105,0.65)";
      ctx.fillRect(view.net(step.side), 311, 27, 78);
      ctx.strokeStyle = "#fff4a8";
      ctx.lineWidth = 6;
      ctx.strokeRect(view.net(step.side), 311, 27, 78);
    }

    // 持球人最后画，铲抢或犯规时只保留一个名字，避免双方姓名叠在一起。
    const active = players.find(sp => sp.p.key === step.player);
    const ordered = active ? [...players.filter(sp => sp !== active), active] : players;
    for (const sp of ordered) {
      const key = sp.p.key;
      const body = bodies.get(key);
      if (key === step.player && (step.kind === "save" || step.kind === "claim")) {
        ctx.strokeStyle = "#7dd3fc";
        ctx.lineWidth = 5;
        ctx.beginPath();
        const earlier = motionAt(frame, key, Math.max(0, u - 0.25));
        ctx.moveTo(view.x(36 + earlier.x * sx), view.y(24 + earlier.y * sy));
        ctx.lineTo(body.x, body.y);
        ctx.stroke();
      }
      const isActive = key === step.player;
      const isTarget = key === step.target && ["pass", "cross", "through", "throwin"].includes(step.kind);
      const waiting = step.kind === "shootout" && !isActive && key !== step.target;
      drawPlayer(sp, body.x, body.y, isActive, isTarget, waiting ? undefined : body.heading, isActive, waiting);
    }

    // 6. 犯规 / 牌 / 冲突 / VAR / 换人专属脉冲标记
    if (card) {
      const actorBody = bodies.get(step.player);
      const cx = actorBody ? actorBody.x : rawStart.x;
      const cy = actorBody ? actorBody.y : rawStart.y;
      circle(ctx, cx, cy, 20 + 42 * u);
      ctx.strokeStyle = step.kind === "red"
        ? `rgba(250, 84, 74, ${(0.95 - 0.65 * u).toFixed(2)})`
        : step.kind === "clash"
          ? `rgba(251, 146, 60, ${(0.95 - 0.65 * u).toFixed(2)})`
          : `rgba(255, 221, 97, ${(0.95 - 0.65 * u).toFixed(2)})`;
      ctx.lineWidth = 5 - 3 * u;
      ctx.stroke();
    }
    if (step.kind === "var_check") {
      ctx.save();
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 4;
      ctx.strokeRect(rawStart.x - 38, rawStart.y - 28, 76, 56);
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.fillRect(540 - 110, 316, 220, 68);
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 3;
      ctx.strokeRect(540 - 110, 316, 220, 68);
      ctx.fillStyle = "#fef08a";
      ctx.font = "bold 24px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("VAR 复核中", 540, 350);
      ctx.restore();
    }
    if (step.kind === "sub") {
      ctx.save();
      ctx.fillStyle = "rgba(16, 40, 34, 0.9)";
      ctx.fillRect(465, 622, 150, 34);
      ctx.fillStyle = "#86efac";
      ctx.font = "bold 18px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("⇅ 换人调整", 540, 639);
      ctx.restore();
    }

    // 7. 足球尾迹、地面投射阴影（随高度偏移与缩放）与足球本体
    // 拖影也按历史时间采样，反复暂停或切倍速时不会把旧帧叠在当前画面。
    const trace = [];
    if (frame.flight && step.kind !== "dribble") {
      for (let k = 5; k >= 1; k--) {
        const at = u - k * 0.018 / frame.duration;
        if (at <= 0) continue;
        const prior = motionBall(step, frame, at);
        trace.push({ x: view.x(36 + prior.x * sx), y: view.y(24 + prior.y * sy) - prior.z * sx });
      }
    }
    const shadowAlpha = clamp(0.38 - loft * 0.004, 0.14, 0.38);
    ctx.fillStyle = `rgba(0,0,0,${shadowAlpha.toFixed(2)})`;
    shadow(bx + 2 + loft * 0.22, by + 5 + loft * 0.14, 7.5 + loft * 0.08, 4.5 + loft * 0.04);
    for (let i = 0; i < trace.length; i++) {
      const tr = trace[i];
      const ratio = (i + 1) / trace.length;
      ctx.globalAlpha = ratio * (finish ? 0.52 : 0.28);
      circle(ctx, tr.x, tr.y, 2.8 + ratio * 4.4);
      ctx.fillStyle = finish ? "#fde68a" : "#ffffff";
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const ballR = 8.6 + loft * 0.035;
    circle(ctx, bx, by - loft, ballR);
    ctx.fillStyle = "#fffefa";
    ctx.fill();
    ctx.strokeStyle = "#162d27";
    ctx.lineWidth = 2;
    ctx.stroke();

    // 8. 精巧顶缘字幕（不压边路球员）
    const team = t.teams[step.side];
    const actor = team.players.find(p => p.key === step.player);
    const restart = frame.reset && index > 0 && step.kind === "pass";
    const preparing = u * frame.duration < frame.duration - frame.flight;
    const action = frame.restart === "kickoff" ? "中圈开球" : restart ? "球门球重开"
      : preparing && frame.restart === "freekick" ? "任意球助跑"
      : preparing && frame.restart === "penalty" ? "点球助跑"
      : pitchActions[step.kind] ?? "场上";
    const actorName = shortPitchName(actor?.name ?? team.name);
    const label = kickIndex >= 0
      ? `点球第${Math.floor(kickIndex / 2) + 1}轮 · ${actorName}${result ? " " + shootoutLabels[result] : ""}`
      : `${minuteLabel(minute, step.added, t.extra)}  ${action} · ${actorName}`;
    // 重开首脚保留提示，淡入仅覆盖球场，切换前后都能看清字幕。
    if (restart && step.minute !== 46) {
      const fade = Math.max(0, 1 - Math.max(u / 0.24, frame.duration * u / 0.42));
      ctx.fillStyle = `rgba(9, 32, 26, ${0.85 * fade})`;
      ctx.fillRect(0, 0, width, height);
    }
    drawCaption(label, result === "goal" ? "goal" : step.kind);
  }

  function drawCaption(text: string, kind: string) {
    ctx.font = "bold 24px sans-serif";
    const measured = typeof ctx.measureText === "function" ? ctx.measureText(text).width : text.length * 19;
    const length = Math.min(measured + 34, 420);
    const r = 20;
    const cy = 22;
    ctx.beginPath();
    ctx.arc(540 - length / 2 + r, cy, r, Math.PI / 2, Math.PI * 1.5);
    ctx.arc(540 + length / 2 - r, cy, r, -Math.PI / 2, Math.PI / 2);
    ctx.fillStyle = kind === "goal" ? "rgba(180, 125, 28, 0.94)"
      : kind === "red" ? "rgba(165, 42, 42, 0.94)"
      : kind === "var_check" ? "rgba(30, 58, 138, 0.94)"
      : "rgba(18, 36, 30, 0.86)";
    ctx.fill();
    ctx.fillStyle = "#fcfaf6";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 540, cy + 0.5, length - 24);
  }

  return (t: MatchTimeline, minute: number, fraction: number, analysis = false, swapped = minute > 45) => {
    // 小屏浏览器的 DPR 可能只有 1，保留至少两倍采样精度，避免号码和足球糊成一个点。
    const ratio = Math.min(2, Math.max(canvas.clientWidth < 540 ? 2 : 1, globalThis.devicePixelRatio || 1));
    const pixels = surface?.pixels ?? Math.round(canvas.clientWidth * ratio);
    if (pixels && size !== pixels) {
      size = pixels;
      canvas.width = pixels;
      canvas.height = Math.round(pixels * height / width);
      const scale = pixels / width;
      if (typeof ctx.setTransform === "function") ctx.setTransform(scale, 0, 0, scale, 0, 0);
      else ctx.scale(scale, scale);
    }
    ctx.drawImage(turf, 0, 0);
    if (t.steps) {
      drawForward(t, minute, fraction, analysis);
      return;
    }
    // 历史时间轴没有动作坐标，完整保留旧版按分钟生成的传递与射门。
    const view = swapped ? secondHalf : firstHalf;
    if (lastMinute !== minute || view !== legacyView) {
      // 旧回放依赖上一分钟的球迹和阵型平移量。换边或倒回上半场时不可跨半场插值。
      if (view !== legacyView) {
        legacyView = view;
        currPos.clear();
        blockShiftX = blockShiftY = 0;
        ballTrail = [];
      }
      prevPos = new Map(currPos);
      prevShiftX = blockShiftX;
      prevShiftY = blockShiftY;
      ballOrigin = ballTrail.length ? { x: ballTrail[ballTrail.length - 1].x, y: ballTrail[ballTrail.length - 1].y } : { x: 540, y: 350 };
      ballTrail = [];
      lastMinute = minute;
      // 旧录像用第 0 分钟的开场动作代替中圈重开，仍沿用半场结束时的换人和红黄牌。
      players = lineup(t, swapped && minute === 0 ? 45 : minute);
      event = tvHighlight(t, minute);
      const rng = NEWGEN.stream(t.seed + "/fm2d/" + minute);
      segments = buildMinuteSequence(t, minute, rng);
      const prevEv = minute > 1 ? tvHighlight(t, minute - 1) : null;
      if (prevEv?.kind === "goal") {
        ballOrigin = { x: 540, y: 350 };
      }
    }

    if (!segments.length) return;

    let activeSeg = segments[segments.length - 1];
    for (const seg of segments) {
      if (fraction >= seg.t0 && fraction <= seg.t1) {
        activeSeg = seg;
        break;
      }
    }
    const segU = easeIO((fraction - activeSeg.t0) / Math.max(0.01, activeSeg.t1 - activeSeg.t0));
    const isShooting = !!activeSeg.isShot;
    const isShotEvent = event && (event.kind === "goal" || event.kind === "save" || event.kind === "shot" || event.kind === "miss");
    const pushMag = Math.min(90, Math.abs(t.momentum[Math.max(0, minute - 1)] || 0));
    const goalDir = possessionSide ? -1 : 1;
    const targetShiftX = goalDir * (isShotEvent ? 148 : 34 + pushMag * 1.15);
    const focusY = activeSeg.to.ay;
    const targetShiftY = (focusY - 350) * 0.24;
    const moveEase = easeIO(fraction);
    blockShiftX = lerp(prevShiftX, targetShiftX, moveEase);
    blockShiftY = lerp(prevShiftY, targetShiftY, moveEase);

    const roughBallX = activeSeg.endPt
      ? lerp(activeSeg.from.ax + blockShiftX, activeSeg.endPt.x, segU)
      : lerp(activeSeg.from.ax, activeSeg.to.ax, segU) + blockShiftX;
    const roughBallY = activeSeg.endPt
      ? lerp(activeSeg.from.ay + blockShiftY, activeSeg.endPt.y, segU)
      : lerp(activeSeg.from.ay, activeSeg.to.ay, segU) + blockShiftY;

    const defOutfield = players
      .filter((sp) => sp.side !== possessionSide && sp.line !== "GK")
      .map((sp) => {
        const dx = sp.ax + blockShiftX - roughBallX;
        const dy = sp.ay + blockShiftY - roughBallY;
        return { key: sp.p.key, dist: Math.sqrt(dx * dx + dy * dy) };
      })
      .sort((a, b) => a.dist - b.dist);
    const pressers = new Set(defOutfield.slice(0, 2).map((d) => d.key));
    const isCardEv = event && (event.kind === "yellow" || event.kind === "red" || event.kind === "injury");

    const nextPos = new Map<string, Pt>();
    const time = minute + fraction;
    for (const sp of players) {
      let tx = sp.ax;
      let ty = sp.ay;
      if (sp.line === "GK") {
        const trackY = clamp((roughBallY - 350) * 0.28, -68, 68);
        tx = sp.ax + blockShiftX * 0.08;
        ty = 350 + trackY;
        if (isShooting && event?.kind === "save" && sp.side !== possessionSide && activeSeg.endPt) {
          tx = lerp(tx, activeSeg.endPt.x, segU * 0.65);
          ty = lerp(ty, activeSeg.endPt.y, segU * 0.85);
        }
      } else {
        const lineFactor = sp.line === "DEF" ? 0.82 : sp.line === "MID" ? 1.0 : 1.12;
        const atkBoost = sp.side === possessionSide && sp.line === "ATT" ? goalDir * 32 * moveEase : 0;
        const swayX = Math.sin(time * 1.45 + sp.p.number * 1.7) * 14;
        const swayY = Math.cos(time * 1.75 + sp.p.number * 2.3) * 11;
        tx = sp.ax + blockShiftX * lineFactor + atkBoost + swayX;
        ty = sp.ay + blockShiftY + swayY;
        if (sp.p.key === activeSeg.to.p.key && !isShooting) {
          tx += goalDir * 24 * segU;
        }
        if (pressers.has(sp.p.key)) {
          const pull = isCardEv ? 0.58 : 0.36;
          tx = lerp(tx, roughBallX, pull);
          ty = lerp(ty, roughBallY, pull);
        }
        if (event?.kind === "goal" && isShooting && segU > 0.72 && sp.side === possessionSide && sp.line !== "DEF") {
          tx = lerp(tx, activeSeg.from.ax + blockShiftX, (segU - 0.72) * 1.2);
          ty = lerp(ty, activeSeg.from.ay + blockShiftY, (segU - 0.72) * 1.2);
        }
      }
      tx = clamp(tx, 58, 1022);
      ty = clamp(ty, 48, 652);
      const old = prevPos.get(sp.p.key);
      const blend = Math.min(1, fraction * 3.8);
      const fx = old ? lerp(old.x, tx, blend) : tx;
      const fy = old ? lerp(old.y, ty, blend) : ty;
      nextPos.set(sp.p.key, { x: fx, y: fy });
    }
    currPos = nextPos;

    ctx.save();
    for (const seg of segments) {
      if (fraction < seg.t0) continue;
      const pFrom = currPos.get(seg.from.p.key);
      const pTo = seg.endPt ?? currPos.get(seg.to.p.key);
      if (!pFrom || !pTo) continue;
      const doneU = seg === activeSeg ? segU : 1;
      const ex = lerp(pFrom.x, pTo.x, doneU);
      const ey = lerp(pFrom.y, pTo.y, doneU);
      ctx.beginPath();
      ctx.moveTo(view.x(pFrom.x), view.y(pFrom.y));
      ctx.lineTo(view.x(ex), view.y(ey));
      ctx.strokeStyle = seg.isShot
        ? "rgba(255, 240, 160, 0.72)"
        : "rgba(255, 255, 255, 0.34)";
      ctx.lineWidth = seg.isShot ? 3 : 2;
      if (typeof ctx.setLineDash === "function")
        ctx.setLineDash(seg.isShot ? [8, 5] : [5, 6]);
      ctx.stroke();
    }
    if (typeof ctx.setLineDash === "function") ctx.setLineDash([]);
    ctx.restore();

    const carrierKey = isShooting ? "" : (segU < 0.52 ? activeSeg.from.p.key : activeSeg.to.p.key);
    const targetKey = !isShooting && segU < 0.52 ? activeSeg.to.p.key : "";
    for (const sp of players) {
      const pt = currPos.get(sp.p.key);
      if (!pt) continue;
      drawPlayer(sp, view.x(pt.x), view.y(pt.y), sp.p.key === carrierKey, sp.p.key === targetKey);
    }

    const fPt = currPos.get(activeSeg.from.p.key) ?? ballOrigin;
    const tPt = activeSeg.endPt ?? currPos.get(activeSeg.to.p.key) ?? fPt;
    const rawBX = lerp(fPt.x, tPt.x, segU);
    const rawBY = lerp(fPt.y, tPt.y, segU);
    const loftArc = Math.sin(Math.PI * segU) * (activeSeg.loft || 0.15) * 32;
    const bx = fraction < 0.08 ? lerp(ballOrigin.x, rawBX, fraction / 0.08) : rawBX;
    const by = fraction < 0.08 ? lerp(ballOrigin.y, rawBY, fraction / 0.08) : rawBY;
    ballTrail.push({ x: bx, y: by, loft: loftArc });
    if (ballTrail.length > 10) ballTrail.shift();

    if (isCardEv && fraction > 0.35 && fraction < 0.85) {
      const ringU = (fraction - 0.35) / 0.5;
      circle(ctx, view.x(bx), view.y(by), 20 + ringU * 38);
      ctx.strokeStyle = event.kind === "red"
        ? `rgba(239, 68, 68, ${0.8 * (1 - ringU)})`
        : `rgba(250, 204, 21, ${0.8 * (1 - ringU)})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
    shadow(view.x(bx) + 3, view.y(by) + 5, 7 + loftArc * 0.12, 4.5 + loftArc * 0.08);

    for (let i = 0; i < ballTrail.length; i++) {
      const tr = ballTrail[i];
      const alpha = (i + 1) / ballTrail.length;
      const r = 3 + alpha * 5.2;
      ctx.globalAlpha = i === ballTrail.length - 1 ? 1 : alpha * 0.38;
      circle(ctx, view.x(tr.x), view.y(tr.y) - tr.loft, r);
      ctx.fillStyle = "#fffefa";
      ctx.fill();
      if (i === ballTrail.length - 1) {
        ctx.strokeStyle = "#1b2e2b";
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    if (event?.kind === "goal" && isShooting && segU >= 0.85) {
      ctx.fillStyle = "rgba(255, 237, 165, 0.22)";
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = "#fff4ac";
      ctx.lineWidth = 6;
      ctx.strokeRect(view.net(possessionSide), 311, 27, 78);
    }

    if (event && event.kind !== "shot") {
      const labels = {
        goal: event.winner ? "绝杀" : "进球", red: "红牌", yellow: "黄牌", sub: "换人",
        save: event.text.includes("神扑") ? "神扑" : "扑救", injury: "伤退", miss: "错失良机", mistake: "失误",
      };
      const actor = t.teams[event.side].players.find((p) => p.key === event.player);
      const text = minuteLabel(minute, event.added, t.extra) + "  " + (labels[event.kind] ?? "场上") + " · " +
        (actor?.name ?? t.teams[event.side].name);
      drawCaption(text, event.kind);
    }
  };
}
