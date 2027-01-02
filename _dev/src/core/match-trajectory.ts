// 运动坐标统一使用米。画布只能采样，不能用渲染帧率驱动运动。
interface FieldPoint {
  x: number;
  y: number;
}

interface MotionBody extends FieldPoint {
  vx: number;
  vy: number;
  heading: number;
}

interface MotionRunner extends ShapeUnit {
  key: string;
  side: number;
  pos: string;
  base: FieldPoint;
  speed: number;
}

interface MotionFrame {
  from: FieldPoint;
  to: FieldPoint;
  startHeight: number;
  endHeight: number;
  bend: number;
  duration: number;
  flight: number;
  // 地面出球有单独的准备阶段。球离脚前，主罚人必须留在触球点。
  kicker?: string;
  restart?: "freekick" | "penalty" | "corner" | "kickoff" | "shootout";
  wall?: string[];
  overWall?: boolean;
  reset: boolean;
  start: Map<string, MotionBody>;
  finish: Map<string, MotionBody>;
}

const motionCache = new WeakMap<MatchTimeline, { frames: MotionFrame[] }>();

function pitchMetres(x: number, y: number): FieldPoint {
  return { x: x * 105, y: y * 68 };
}

function pitchDistance(a: FieldPoint, b: FieldPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pitchBetween(a: FieldPoint, b: FieldPoint, f: number) {
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

function pitchToward(a: FieldPoint, b: FieldPoint, d: number) {
  const len = pitchDistance(a, b);
  return len > d ? pitchBetween(a, b, d / len) : b;
}

// 头球、摘球和扑救在空中交接。高度同样是相邻轨迹共享的触球点。
function contactHeight(st: MatchStep, next: MatchStep) {
  if (!next || (st.minute === 45 && next.minute === 46)) return 0;
  if (st.kind === "shot") {
    if (next.kind === "blocked") return 0.45;
    if (next.kind === "save" || next.kind === "goal" || next.kind === "post") {
      return 0.4 + Math.min(1.4, Math.abs(st.ty - 0.5) * 27);
    }
  }
  if (st.kind === "cross" || st.kind === "clearance") {
    if (next.kind === "claim") return 2.2;
    if (next.kind === "aerial" || next.kind === "shot") return 1.85;
  }
  return 0;
}

// 弧线的侧移量按球路长度限制，两端仍然落在实际出脚和接球位置。
function flightBend(st: MatchStep, distance: number) {
  const turn = (st.y < 0.5 ? 1 : -1) * (st.side ? -1 : 1);
  if (st.kind === "cross") return turn * Math.min(3.4, distance * 0.085);
  if (st.kind === "shot") return turn * Math.min(0.85, distance * 0.032);
  if (st.kind === "through" || st.kind === "pass") return turn * Math.min(1.25, distance * 0.022);
  return 0;
}

function motionRoster(t: MatchTimeline, i: number) {
  const st = t.steps[i];
  const runners: MotionRunner[] = [];
  t.teams.forEach((team, side) => {
    const lineup = pitchPlayers(t, side, st.minute, i);
    const shape = pitchFormation(team, lineup);
    lineup.forEach((p, slot) => {
      if (!p) return;
      const a = shape?.[slot];
      const pos = a?.position ?? p.position;
      const x = a?.x ?? (slot ? 0.2 + Math.floor((slot - 1) / 4) * 0.18 : 0.05);
      const y = a?.y ?? (slot ? ((slot - 1) % 4 + 0.5) / 4 : 0.5);
      const speed = 7.6 + ((p.ability ?? 70) - 70) * 0.035 + (pos === "边锋" ? 0.7 : 0);
      runners.push({
        key: p.key, pos, side,
        x, y, pace: speed, px: (side ? 1 - x : x) * 105, py: y * 68,
        base: pitchMetres(side ? 1 - x : x, y),
        speed: speed * (0.8 + 0.002 * p.fitness),
      });
    });
  });
  return runners;
}

// 门将沿来球与门心之间的夹角移动。远端压上接应，近端收窄射门角度，传中时守近柱。
function keeperStance(runner: MotionRunner, st: MatchStep, f: MotionFrame) {
  const home = runner.side ? 105 : 0;
  const dir = runner.side ? -1 : 1;
  const depth = (f.to.x - home) * dir;
  const lateral = f.to.y - 34;
  const ours = runner.side === st.side;
  const shot = !ours && st.kind === "shot";
  const cross = !ours && (st.kind === "cross" || st.kind === "corner");
  const through = !ours && st.kind === "through" && depth < 22;
  const deep = clamp((depth - 12) / 28, 0, 1);
  const angle = Math.atan2(lateral, Math.max(3, depth));
  let line = ours ? 4.5 + depth * 0.14 : 1.8 + depth * 0.125;
  // 球在中场时随队向强侧平移，进入禁区才逐步收回至门柱之间。
  let offset = Math.sin(angle) * 3.4 * (1 - deep) + clamp(lateral * 0.21, -6, 6) * deep;
  if (shot) {
    // 接得住的球由扑救触点约束。其余射门也要向来球侧做出反应。
    line = 1.25;
    offset = clamp(lateral, -3.8, 3.8);
  } else if (through) {
    line = clamp(depth - 2, 2, 9);
    offset = clamp(lateral * 0.56, -6, 6);
  } else if (cross) {
    line = 2.2;
    offset = clamp((f.from.y - 34) * 0.08 + lateral * 0.2, -3.2, 3.2);
  } else if (ours) {
    offset = clamp(lateral * 0.23, -7, 7);
  }
  runner.gx = home + dir * clamp(line, 1, 16);
  runner.gy = 34 + offset;
  runner.run = shot || through ? 6.4 : cross ? 5.4 : 4.2;
}

// 定位球落位也是一个必须按时到达的节点。与接球共用倒推，不在出脚瞬间挪动球员。
function arrangeRestart(steps: MatchStep[], i: number, frames: MotionFrame[],
  roster: MotionRunner[], marks: Map<string, FieldPoint>, arrival: Map<string, FieldPoint>) {
  const kick = steps[i];
  const frame = frames[i];
  const ball = frame.from;
  const dir = kick.side ? -1 : 1;
  const goal = kick.side ? 0 : 105;
  const opponents = roster.filter(p => p.side !== kick.side);
  const keeper = opponents.find(p => p.pos === "门将");
  const penalty = frame.restart === "penalty";
  const corner = frame.restart === "corner";
  const wall: FieldPoint[] = [];
  if (frame.restart === "freekick") {
    const screen = freeKickScreen(kick.side, ball.x, ball.y);
    // 封堵任意球的队员必须真的在墙上；防守传中时，禁区内争顶者不抽去排墙。
    const blocker = steps[i + 1]?.kind === "blocked" ? kick.target : null;
    const cost = (p: MotionRunner) => pitchDistance(p.base, screen.centre);
    const members = opponents.filter(p => p !== keeper && (p.key === blocker || !arrival.has(p.key)))
      .sort((a, b) => cost(a) - cost(b));
    const keys = members.map(p => p.key).filter(key => key !== blocker).slice(0, screen.count - Number(!!blocker));
    if (blocker) keys.splice(Math.ceil(keys.length / 2), 0, blocker);
    frame.wall = frames[i - 1].wall = keys;
    for (const [j, key] of keys.entries()) {
      const point = screen.slot(j - (keys.length - 1) / 2);
      wall.push(point);
      marks.set(key, point);
    }
    if (keeper) {
      const cover = screen.count >= 3 ? -screen.flank * 1.15 : screen.flank * 0.85;
      marks.set(keeper.key, { x: goal - dir * 1.2, y: 34 + cover });
    }
    // 被墙挡住的球在墙面结束，其余射门从墙顶越过或弯向门柱。
    if (kick.kind === "shot" && !blocker) frame.overWall = true;
  } else if (keeper) {
    const offset = corner ? (ball.y < 34 ? -1.1 : 1.1) : 0;
    marks.set(keeper.key, { x: goal - dir * (penalty ? 0.35 : 1.75), y: 34 + offset });
  }

  if (corner) {
    // 角球从近柱到后点布置抢点和跟防。接球人、解围人从真实落点前几米启动。
    const flank = ball.y < 34 ? -1 : 1;
    const lanes = [10, 4, -1, -7, -12];
    const depths = [9, 7.5, 12, 9, 14.5];
    for (const defending of [false, true]) {
      const group = roster.filter(p => (p.side !== kick.side) === defending &&
        p.pos !== "门将" && p.key !== kick.player);
      const rank = (p: MotionRunner) => arrival.has(p.key) ? -1 : defending ? p.x : 1 - p.x;
      const box = group.sort((a, b) => rank(a) - rank(b)).slice(0, lanes.length);
      box.sort((a, b) => flank * (b.y - a.y));
      for (const [j, p] of box.entries()) {
        const receiver = arrival.get(p.key);
        const back = receiver ? Math.abs(receiver.x - goal) + 2.8 : depths[j] - (defending ? 2.1 : 0);
        const y = receiver ? receiver.y : 34 + flank * (lanes[j] + (defending ? 1 : -1));
        marks.set(p.key, { x: goal - dir * back, y });
      }
    }
  }

  // 保留原有阵型的横向顺序。中卫保护中路，锋线和接球者在防线身前预备抢点。
  for (const p of roster) {
    if (marks.has(p.key) || p.pos === "门将") continue;
    const defending = p.side !== kick.side;
    const lane = (p.y - 0.5) * 48;
    const depth = defending ? p.x * 105 : (1 - p.x) * 105;
    const near = depth < 38;
    let back = near ? (defending ? 9 : 13) + depth * 0.12 : 15 + (depth - 35) * 0.72;
    let y = 34 + lane * (near ? 0.78 : 1) + (defending ? -1.5 : 1.5);
    const receive = arrival.get(p.key);
    if (receive && kick.kind === "cross") {
      // 保证接球者有短程起跑空间，避免为了长途赶到落点而放慢传中。
      back = Math.abs(receive.x - goal) + 3.2;
      y = receive.y;
    }
    if (penalty) {
      // 除主罚人与守门员外，所有人都在禁区线和罚球弧外等候。
      const arc = Math.sqrt(Math.max(0, 9.6 ** 2 - (y - 34) ** 2));
      back = Math.max(back, 17.8, Math.abs(ball.x - goal) + arc) + (defending ? 0 : 2.6);
    }
    const point = { x: goal - dir * back, y };
    // 靠罚球点太近的球员沿横向让出空间，同时避开人墙和主罚人的助跑区。
    const blocked = (pos: FieldPoint) => pitchDistance(pos, ball) < (defending ? 9.15 : 4) ||
      wall.some(w => pitchDistance(pos, w) < 5.2);
    if (blocked(point)) {
      const toward = point.y < 34 ? 1 : -1;
      while (blocked(point)) point.y += toward * 1.5;
    }
    marks.set(p.key, point);
  }
}

// 每轮点球单独摆球，所有罚球都面向同一球门。双方不再沿用运动战的整队跑位。
const shootoutHold = 0.85;
function shootoutFrame(st: MatchStep, kick: ShootoutKick, teams: BroadcastPlayer[][]): MotionFrame {
  const dir = st.side ? -1 : 1;
  const from = pitchMetres(st.x, st.y);
  const to = pitchMetres(st.tx, st.ty);
  const line = st.side ? 0.35 : 104.65;
  const pose = (x: number, y: number, attack: boolean): MotionBody => ({
    x, y, heading: attack === (dir > 0) ? 0 : Math.PI, vx: 0, vy: 0,
  });
  const flight = 0.48;
  const waiting = new Map<string, MotionBody>();
  for (const [side, lineup] of teams.entries()) {
    for (const [n, player] of lineup.entries()) {
      if (player.key === st.player || player.key === st.target) continue;
      // 资格名单在中圈分组等候。主罚一方的门将留在球门线与禁区线交界处。
      if (n === lineup.length - 1) {
        waiting.set(player.key, pose(line, 34 + dir * 20.16, false));
      } else {
        const row = n < 5 ? 1.6 : 4.8;
        const x = 52.5 + dir * (side ? row : -row);
        const y = 34 + dir * ((n % 5) - 2) * 3.15;
        waiting.set(player.key, pose(x, y, true));
      }
    }
  }
  return {
    from, to, startHeight: 0, endHeight: kick.result === "save" ? 0.55 : 0.85,
    kicker: st.player, flight, duration: 1.25 + flight + shootoutHold, bend: 0, reset: true, restart: "shootout",
    start: new Map([
      ...waiting,
      [st.player, pose(from.x - dir * 4, 35.3, true)],
      [st.target, pose(line, 34, false)],
    ]),
    finish: new Map([
      ...waiting,
      [st.player, pose(from.x - dir * 0.85, 34, true)],
      [st.target, pose(line - dir * 0.65, kick.dive * 68, false)],
    ]),
  };
}

function heldForKick(f: MotionFrame, key: string) {
  return f.kicker === key || !!f.restart;
}

// 先给触球人安排“到场时间”，再安排无球跑动。接球、断球和门将扑救都不能隔空完成。
function compileMotion(t: MatchTimeline) {
  // 点球大战是独立的逐球对决，不把末分钟的接应、体能或阵型倒推到点球中。
  const steps = t.shootout ? t.steps.slice(0, -t.shootout.length) : t.steps;
  const contacts = Array.from({ length: steps.length + 1 }, () => new Map<string, FieldPoint>());
  const beforeRestart = new Map<number, Map<string, FieldPoint>>();
  const frames: MotionFrame[] = [];
  const rosters: MotionRunner[][] = [];
  const kicks = new Set(["pass", "through", "shot", "cross", "clearance", "dribble", "throwin", "aerial", "mistake"]);
  const meets = new Set(["save", "claim", "blocked", "tackle", "interception", "foul"]);
  let roster: MotionRunner[];
  for (const [i, st] of steps.entries()) {
    if (!i || ["sub", "red", "injury"].includes(st.kind)) roster = motionRoster(t, i);
    rosters.push(roster);
    const from = pitchMetres(st.x, st.y);
    const to = pitchMetres(st.tx, st.ty);
    const distance = pitchDistance(from, to);
    const prev = steps[i - 1];
    const newPeriod = !prev || (prev.minute <= 45 && st.minute > 45) ||
      (prev.minute !== st.minute && (prev.minute === t.extra?.regulationEnd || prev.minute === t.extra?.halfEnd));
    const reset = newPeriod ||
      pitchDistance(frames[i - 1].to, from) > 0.01;
    // 中场或死球重开时，上一段的最后触球与下一段的首脚是两个独立位置。
    if (reset && i > 0) {
      beforeRestart.set(i, contacts[i]);
      contacts[i] = new Map();
    }
    const carry = st.kind === "dribble";
    const placement = st.kind === "corner" || st.kind === "penalty";
    const speed = carry ? 5.6 : st.kind === "shot" ? 26 : placement ? 10 :
      st.kind === "throwin" ? 12 : ["cross", "clearance", "through"].includes(st.kind) ? 21 : 15;
    const flight = distance ? Math.max(0.18, distance / speed) : 0;
    const startHeight = reset ? 0 : frames[i - 1].endHeight;
    const groundKick = flight > 0 && !startHeight &&
      ["pass", "through", "cross", "shot", "clearance", "throwin"].includes(st.kind);
    const keeperRestart = reset && groundKick && roster.some(r => r.key === st.player && r.pos === "门将");
    const rest = keeperRestart ? 0.64 : st.kind === "goal" ? 2.5 : st.kind === "var_check" ? 1.8 :
      st.kind === "throwin" ? 1.3 : st.kind === "save" ? 0.85 :
      placement || ["sub", "freekick", "injury", "red"].includes(st.kind) ? 2.1 :
      distance < 0.05 ? 0.65 : carry ? 0.12 : 0.26;
    frames.push({
      from, to, reset, flight, duration: flight + rest,
      startHeight, kicker: groundKick ? st.player : undefined,
      endHeight: contactHeight(st, steps[i + 1]),
      bend: flightBend(st, distance),
      start: new Map(), finish: new Map(),
    });
    const dir = st.side ? -1 : 1;
    const foot = (p: FieldPoint, sign: number) => ({
      x: clamp(p.x - sign * 0.85, 0.35, 104.65),
      y: clamp(p.y, 0.35, 67.65),
    });
    if (kicks.has(st.kind) || meets.has(st.kind)) {
      contacts[i].set(st.player, foot(from, dir));
    }
    if (st.kind === "shot" && st.target && steps[i + 1]?.kind === "goal") {
      contacts[i + 1].set(st.target, foot(to, -dir));
    }
    if (st.kind === "save") {
      // 横向蹬地扑球，手先碰到来球，身体随后落地。抱稳时保持在球旁等待下一脚。
      const dive = Math.sign(from.y - 34);
      const glove = foot(from, dir);
      const held = st.x === st.tx && st.y === st.ty;
      contacts[i].set(st.player, { x: glove.x, y: glove.y - dive * 0.58 });
      contacts[i + 1].set(st.player, {
        x: glove.x,
        y: clamp(glove.y + dive * (held ? 0 : 0.72), 0.35, 67.65),
      });
    }
    if (carry || st.kind === "claim" || st.kind === "mistake") {
      contacts[i + 1].set(st.player, foot(to, dir));
    }
    if (st.target && ["pass", "through", "cross", "throwin"].includes(st.kind)) {
      const next = steps[i + 1];
      if (!next || next.side === st.side || next.kind === "foul") {
        contacts[i + 1].set(st.target, foot(to, dir));
      }
    }
    if (st.kind === "foul" || st.kind === "tackle") {
      if (st.target) contacts[i].set(st.target, foot(from, -dir));
    }
  }

  // 出脚前全队等候，定位球准备和出球之间可能有换人或伤退。
  for (const [i, st] of steps.entries()) {
    const f = frames[i];
    if (f.reset && st.kind === "pass" && st.x === 0.5 && st.y === 0.5) {
      f.restart = "kickoff";
      // 对方在中圈外等候，开球方的接应点给主罚人留出空间。
      for (const p of rosters[i]) {
        if (p.key === st.player) continue;
        const place = kickoffPosition(p, p.side, st.side);
        // 纵深压缩到本方半场后，同侧同通道的几名球员要前后错开。
        const placed = [...contacts[i].values()];
        while (placed.some(other => pitchDistance(place, other) < 4.2)) {
          place.x += p.side ? 4.3 : -4.3;
        }
        contacts[i].set(p.key, place);
      }
      continue;
    }
    if (!f.kicker || (st.kind !== "shot" && st.kind !== "cross")) continue;
    let before = i - 1;
    while (before >= 0 && ["sub", "injury"].includes(steps[before].kind)) before--;
    const kind = steps[before]?.kind;
    if (kind !== "freekick" && kind !== "corner" && kind !== "penalty") continue;
    if (f.reset) continue;
    f.restart = kind;
    // 等待裁判给出信号，画面上能看清就位后再触球。
    f.duration += kind === "corner" ? 0.25 : 0.62;
    arrangeRestart(steps, i, frames, rosters[i], contacts[i], beforeRestart.get(i + 1) ?? contacts[i + 1]);
  }

  // 触球间隔必须足够角色移动到位。按区段分摊额外时间，避免最后一帧吸附。
  const previous = new Map<string, number>();
  function allowTravel(i: number, points: Map<string, FieldPoint>) {
    for (const [key, pos] of points) {
      const last = previous.get(key);
      if (last != null) {
        const runner = rosters[last].find(p => p.key === key);
        const speed = (runner?.speed ?? 7.5) * 0.78;
        let slack = pitchDistance(pos, contacts[last].get(key)) / speed;
        // 不能把出脚前的等待时间算成主罚人的移动时间。
        const kick = heldForKick(frames[last], key);
        const first = kick ? last + 1 : last;
        if (kick) slack -= frames[last].flight;
        for (let j = first; j < i && slack > 0; j++) slack -= frames[j].duration;
        if (slack > 0 && first === i) {
          frames[last].flight += slack;
          frames[last].duration += slack;
        } else if (slack > 0 && frames[i]?.restart) {
          // 拉长死球准备，不要为排墙而把前一段运动战放慢。
          frames[i - 1].duration += slack;
        } else if (slack > 0) {
          for (let j = first; j < i; j++) frames[j].duration += slack / (i - first);
        }
      }
      previous.set(key, i);
    }
  }
  for (let i = 0; i <= steps.length; i++) {
    const last = beforeRestart.get(i);
    if (last) {
      allowTravel(i, last);
      previous.clear();
    }
    allowTravel(i, contacts[i]);
  }
  // 倒推最近一次接应。越接近触球，越优先保证有足够的起跑距离。
  const future: Map<string, { point: FieldPoint; at: number }>[] = [];
  const next = new Map<string, { point: FieldPoint; at: number }>();
  const times = [0];
  for (const frame of frames) times.push(times.at(-1) + frame.duration);
  for (let i = steps.length; i >= 0; i--) {
    const last = beforeRestart.get(i);
    if (last) next.clear();
    // 倒推只向前一段传播它自己的落点，开球阵容从 contacts[i] 单独初始化。
    for (const [key, point] of last ?? contacts[i]) next.set(key, { point, at: times[i] });
    future[i] = new Map(next);
  }
  const body = (point: FieldPoint, ball: FieldPoint): MotionBody => ({
    x: point.x, y: point.y, vx: 0, vy: 0,
    heading: Math.atan2(ball.y - point.y, ball.x - point.x),
  });
  const score = [0, 0];
  let active: MotionRunner[][];
  let attackingSide = 0;
  for (const [i, f] of frames.entries()) {
    const st = steps[i];
    if (rosters[i] !== rosters[i - 1]) {
      active = [0, 1].map(side => rosters[i].filter(r => r.side === side));
    }
    const transition = !f.reset && st.side !== attackingSide &&
      ["tackle", "claim", "interception", "aerial", "blocked", "save"].includes(st.kind);
    if (!["red", "sub", "yellow", "injury", "clash"].includes(st.kind)) attackingSide = st.side;
    const phase = attackingSide === st.side ? st : { ...st, side: attackingSide };
    for (const runner of rosters[i]) {
      const last = !f.reset && frames[i - 1].finish.get(runner.key);
      const now = last || contacts[i].get(runner.key) || runner.base;
      runner.px = now.x;
      runner.py = now.y;
    }
    for (const side of [0, 1]) {
      teamShape(active[side], active[1 - side], t.teams[side], side, phase,
        score[side] - score[1 - side], transition);
    }
    if (st.kind === "goal") score[st.side]++;
    for (const runner of rosters[i]) {
      const key = runner.key;
      const before = !f.reset && frames[i - 1].finish.get(key);
      const dest = future[i + 1].get(key);
      const fatigue = 1 - Math.min(0.12, st.minute * 0.0012);
      const max = runner.speed * 0.78;
      const moveTime = heldForKick(f, key) ? f.flight : f.duration;
      if (runner.pos === "门将") keeperStance(runner, st, f);
      const restart = { x: runner.gx, y: runner.gy };
      let initial = contacts[i].get(key) ?? (f.reset ? restart : runner.base);
      if (!before && !contacts[i].has(key) && dest) {
        initial = pitchToward(dest.point, initial, max * (dest.at - times[i]));
      }
      const start = before || body(initial, f.from);
      f.start.set(key, start);
      let target = { x: runner.gx, y: runner.gy };
      if (dest) {
        const left = dest.at - times[i + 1];
        if (left < 2.5) target = pitchBetween(target, dest.point, 1 - left / 2.5);
        target = pitchToward(dest.point, target, max * left * 0.85);
      }
      const distance = pitchDistance(start, target);
      const urgency = dest && pitchDistance(start, dest.point) / (dest.at - times[i + 1] + moveTime);
      const response = runner.pos === "门将" ? 1.25 : 0.72;
      const speed = Math.min(max, Math.max(urgency || 0, Math.min(runner.run * fatigue, distance * response)));
      let end = pitchToward(start, target, speed * moveTime);
      if (dest && pitchDistance(end, dest.point) > max * (dest.at - times[i + 1])) {
        end = pitchToward(start, dest.point, max * moveTime);
      }
      if (dest && dest.at === times[i + 1]) end = dest.point;
      const finish = body(end, f.to);
      if (f.kicker === key) start.heading = Math.atan2(f.to.y - f.from.y, f.to.x - f.from.x);
      f.finish.set(key, finish);
    }
  }
  // 共享相邻段的节点速度，连续前插保留惯性，逆向折返先收步。
  for (let i = 1; i < frames.length; i++) {
    const f = frames[i];
    if (f.reset) continue;
    const prev = frames[i - 1];
    const keepers = rosters[i].filter(r => r.pos === "门将");
    for (const [key, point] of f.start) {
      const a = prev.start.get(key);
      const b = f.finish.get(key);
      if (!a || !b || heldForKick(f, key)) continue;
      const slope = (u: number, v: number) => u * v > 0 ? 2 * u * v / (u + v) : 0;
      const elapsed = heldForKick(prev, key) ? prev.flight : prev.duration;
      point.vx = slope((point.x - a.x) / elapsed, (b.x - point.x) / f.duration);
      point.vy = slope((point.y - a.y) / elapsed, (b.y - point.y) / f.duration);
      if (Math.hypot(point.vx, point.vy) > 0.6 && !keepers.some(r => r.key === key)) {
        point.heading = Math.atan2(point.vy, point.vx);
      }
    }
  }
  if (t.shootout) {
    const teams = shootoutLineups(t);
    for (const [i, kick] of t.shootout.entries()) {
      frames.push(shootoutFrame(t.steps[steps.length + i], kick, teams));
    }
  }
  return { frames };
}

function matchMotion(t: MatchTimeline) {
  let motion = motionCache.get(t);
  if (!motion) {
    motion = compileMotion(t);
    motionCache.set(t, motion);
  }
  return motion;
}

function motionProgress(f: MotionFrame, key: string, u: number) {
  if (f.restart === "shootout") {
    const elapsed = u * f.duration;
    const strike = f.duration - f.flight - shootoutHold;
    // 主罚人助跑到点球点，门将出脚后才横扑。
    return key === f.kicker ? Math.min(1, elapsed / strike) : clamp((elapsed - strike) / f.flight, 0, 1);
  }
  if (!heldForKick(f, key)) return u;
  return clamp(1 - (1 - u) * f.duration / f.flight, 0, 1);
}

function motionAt(f: MotionFrame, key: string, u: number) {
  const a = f.start.get(key);
  const b = f.finish.get(key);
  if (a === b) return a;
  if (key === f.kicker && (f.restart === "freekick" || f.restart === "penalty")) {
    // 摆好球后退步、助跑，摆球点和触球点保持一致，防守方等球滚动才解散。
    const runUp = u * f.duration / (f.duration - f.flight);
    if (runUp < 1) {
      const back = Math.sin(Math.PI * runUp) ** 2 * 1.75;
      return {
        x: a.x - Math.cos(a.heading) * back,
        y: a.y - Math.sin(a.heading) * back,
        heading: a.heading,
      };
    }
  }
  const duration = heldForKick(f, key) ? f.flight : f.duration;
  u = motionProgress(f, key, u);
  const smooth = u * u * (3 - 2 * u);
  // 只在起跑和收步时变速。中段保留巡航速度，跨动作时共享速度，避免每一小段都慢起慢停。
  const ramp = Math.min(0.24, 0.32 / duration);
  const axis = (p: number, q: number, v: number, w: number) => {
    const cruise = ((q - p) / duration - (v + w) * ramp / 2) / (1 - ramp);
    if (u < ramp) return p + duration * u * (v + (cruise - v) * u / (2 * ramp));
    const left = 1 - u;
    if (left < ramp) return q - duration * left * (w + (cruise - w) * left / (2 * ramp));
    return p + duration * (cruise * u + (v - cruise) * ramp / 2);
  };
  const turn = b.heading - a.heading;
  return {
    x: axis(a.x, b.x, a.vx, b.vx),
    y: axis(a.y, b.y, a.vy, b.vy),
    heading: a.heading + Math.atan2(Math.sin(turn), Math.cos(turn)) * smooth,
  };
}

function motionBall(st: MatchStep, f: MotionFrame, u: number) {
  const d = pitchDistance(f.from, f.to);
  if (st.kind === "dribble" && f.start.has(st.player)) {
    // 触球节拍按已跑距离推进。球相对脚向前滚再由人追上，不能在草地上倒滚。
    const p = motionAt(f, st.player, u);
    const a = f.start.get(st.player);
    const b = f.finish.get(st.player);
    const dx = (f.to.x - f.from.x) / (d || 1);
    const dy = (f.to.y - f.from.y) / (d || 1);
    const length = (b.x - a.x) * dx + (b.y - a.y) * dy;
    const fraction = length > 0 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / length, 0, 1) : u;
    const offset = pitchBetween(a, b, fraction);
    const base = pitchBetween(f.from, f.to, fraction);
    const taps = Math.max(1, Math.round(d / 2.9));
    const stride = Math.PI * fraction * taps;
    // 沿跑动方向的最大减速幅度为 46%，每一次拨球都有正向余速。
    const touch = Math.sin(stride) ** 2 * 0.46 * d / (Math.PI * taps);
    const lateral = touch * Math.sin(stride) * 0.22;
    return {
      x: clamp(p.x + base.x - offset.x + dx * touch - dy * lateral, 0, 105),
      y: clamp(p.y + base.y - offset.y + dy * touch + dx * lateral, 0, 68),
      z: 0.09 * touch,
    };
  }
  if (st.kind === "claim") {
    // 摘下高球后门将落地、收球，足球随双手一起移动，不能再沿独立的传球曲线飞行。
    const p = motionAt(f, st.player, u);
    const offset = pitchBetween(f.start.get(st.player), f.finish.get(st.player), u);
    const ball = pitchBetween(f.from, f.to, u);
    return {
      x: p.x + ball.x - offset.x,
      y: p.y + ball.y - offset.y,
      z: f.startHeight * (1 - u * u * (3 - 2 * u)),
    };
  }
  const elapsed = f.duration * u;
  const rebound = st.kind === "save" || st.kind === "post" || st.kind === "blocked";
  const placement = st.kind === "corner" || st.kind === "penalty";
  // 扑球、折射和门框反弹没有蓄力过程。定位球先摆到罚球点，再停稳等待开出。
  const hold = st.kind === "shootout" ? shootoutHold : 0;
  const delay = placement || rebound || f.startHeight ? 0 : f.duration - f.flight - hold;
  let phase = f.flight ? clamp((elapsed - delay) / f.flight, 0, 1) : u;
  // 空中直接接力的射门与争顶没有停球，必须恰好在动作末端抵达下一触点。
  if (f.startHeight && !rebound) phase = u;
  if (st.kind === "goal") phase = Math.min(1, u / deflectedGoalContact);
  const progress = phase * (1.22 - 0.22 * phase);
  const p = pitchBetween(f.from, f.to, progress);
  if (f.bend) {
    const shift = 4 * progress * (1 - progress) * f.bend / d;
    p.x = clamp(p.x - (f.to.y - f.from.y) * shift, 0, 105);
    p.y = clamp(p.y + (f.to.x - f.from.x) * shift, 0, 68);
  }

  // 界外球先从地面举至头顶。长传和解围在第一次触地后只保留一小部分弹跳高度。
  const loft = st.kind === "cross" || st.kind === "throwin" || st.kind === "aerial" ||
    st.kind === "clearance" || (st.kind === "pass" && d > 30);
  const start = st.kind === "throwin" ? 2 * clamp(elapsed / delay, 0, 1) : f.startHeight;
  const bounce = !f.endHeight && ((loft && d > 22) || (rebound && d > 2));
  const first = bounce ? 0.76 : 1;
  const time = f.flight * first;
  const peak = f.overWall ? 2.46 : loft ? Math.min(6, 9.81 * time * time / 8) :
    st.kind === "shot" ? Math.min(1.15, time * time) : rebound ? Math.min(0.48, time) : 0;
  const t = Math.min(1, phase / first);
  let z = start * (1 - t) + f.endHeight * t + 4 * peak * t * (1 - t);
  if (phase > first) {
    const hop = (phase - first) / (1 - first);
    z = 4 * hop * (1 - hop) * Math.min(0.65, 0.09 * (start + peak));
  }
  return { ...p, z };
}

function sampleMotion(t: MatchTimeline, index: number, u: number) {
  const f = matchMotion(t).frames[index];
  const players = new Map<string, FieldPoint & { heading: number }>();
  for (const key of f.start.keys()) players.set(key, motionAt(f, key, u));
  return { players, ball: motionBall(t.steps[index], f, u) };
}
