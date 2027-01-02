// 比赛坐标为全场比例，主队向右。只有动作和快照写入存档，推演中的阵容索引留在内存。
interface MatchStep {
  minute: number;
  added?: number;
  side: number;
  kind: MatchEventKind | "pass" | "cross" | "through" | "dribble" | "tackle" | "interception" | "clearance" | "shootout";
  player: string;
  target?: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  // 传球出脚时的越位线与前插球员位置，均为全场横坐标。
  line?: number;
  launch?: number;
}

interface FieldPlayer extends ShapeUnit {
  p: BroadcastPlayer;
  since: number;
  flair: number;
}

// 换人继承槽位，红牌和无人可换的伤退由 pitchFormation 收拢阵型。
function forwardLine(team: BroadcastSide, lineup: BroadcastPlayer[], entry: Map<string, number>,
  side: number, prior: FieldPlayer[] = []) {
  const points = pitchFormation(team, lineup);
  const players: FieldPlayer[] = [];
  for (const [i, p] of lineup.entries()) {
    if (!p) continue;
    const anchor = points?.[i];
    const x = anchor?.x ?? 0.4;
    const y = anchor?.y ?? 0.5;
    const last = prior.find(m => m.p.key === p.key);
    const pos = anchor?.position ?? p.position;
    // 同一名球员在不同回合保持相近偏好，体能和压迫决定能否发挥。
    const style = p.traits?.join("") ?? "";
    const flair = ((p.number * 17 + p.key.charCodeAt(p.key.length - 1)) % 13) / 40 +
      (pos === "边锋" || /突破|速度|盘带/.test(style) ? 0.23 : 0) -
      (/领袖|组织|传球/.test(style) ? 0.13 : 0);
    players.push({
      p, pos, x, y, flair, since: entry.get(p.key) ?? 0,
      px: last?.px ?? (side ? 1 - x : x) * 105, py: last?.py ?? y * 68,
      pace: (7.4 + flair + ((p.ability ?? 70) - 70) * 0.034) * (0.8 + p.fitness * 0.002),
    });
  }
  const keeper = players.find(m => m.pos === "门将");
  const outfield = players.filter(m => m !== keeper);
  const group = (test: (m: FieldPlayer) => boolean) => {
    const list = outfield.filter(test);
    return list.length ? list : outfield;
  };
  return {
    players, keeper, outfield,
    backs: group(m => m.pos === "中卫" || m.pos === "后腰"),
    fullbacks: group(m => m.pos === "边后卫"),
    centre: group(m => m.pos === "中场" || m.pos === "后腰"),
    flank: group(m => m.pos === "边锋" || m.pos === "边后卫"),
    forwards: group(m => m.pos === "前锋" || m.pos === "边锋"),
    press: team.tactic === "高位逼抢",
    possession: team.tactic === "传控渗透",
    counter: /防反/.test(team.tactic),
    wide: /边路/.test(team.tactic),
    wingback: team.tactic === "三中卫翼卫" || /^[35]-/.test(team.formation),
  };
}

function forwardFitness(m: FieldPlayer, minute: number) {
  const duration = Math.max(0, minute - m.since);
  return Math.max(0, m.p.fitness - m.p.drain * duration / 90);
}
function duelSkill(m: FieldPlayer, minute: number) {
  // 七十分钟后慢一拍的回追和仓促出球，更容易被刚刚登场的对手利用。
  const tired = (100 - forwardFitness(m, minute)) * (minute > 70 ? 0.32 : 0.18);
  return (m.p.ability ?? 70) - tired;
}

// 换边或失球后从本方半场重新开始。推演和球场共用站位，避免沿用进球前的门前逼抢。
function kickoffPosition(p: ShapeUnit, side: number, kicking: number) {
  const space = side === kicking ? 6 : 11;
  const back = Math.max(space, 52.5 - p.x * 105);
  return { x: 52.5 + (side ? back : -back), y: p.y * 68 };
}

// 墙封近角，门将留在能看见球的另一侧。人数由罚球点决定，不预读主罚人会传还是射。
function freeKickScreen(side: number, x: number, y: number) {
  const gx = side ? 0 : 105;
  const flank = y < 34 ? -1 : 1;
  const range = Math.hypot(gx - x, 34 - y);
  const width = Math.abs(y - 34);
  const count = width > 22 ? 1 : range > 31 ? 2 : width > 13 || range > 26 ? 3 : range > 20 ? 4 : 5;
  const angle = Math.atan2(34 + flank * 1.45 - y, gx - x);
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const centre = { x: x + dx * 9.15, y: y + dy * 9.15 };
  const slot = (offset: number) => ({
    x: centre.x - dy * offset * 0.85,
    y: centre.y + dx * offset * 0.85,
  });
  return { count, centre, slot, flank };
}

// 每个时段独立估计损失秒数。一次停表里连续换多人时，只计算一次组织换人的时间。
function stoppageSeconds(events: MatchEvent[]) {
  let lost = 0;
  let lastChange: MatchEvent;
  for (const e of events) {
    if (e.kind === "sub") {
      const together = lastChange?.minute === e.minute && lastChange.added === e.added;
      lost += together ? 10 : 30;
      lastChange = e;
    } else if (e.kind === "injury") lost += 85;
    else if (e.kind === "var_check") lost += 75;
    else if (e.kind === "red" || e.kind === "clash") lost += 40;
    else if (e.kind === "yellow") lost += 15;
    else if (e.kind === "goal") lost += 45;
    else if (e.kind === "penalty") lost += 35;
    else if (e.kind === "freekick") lost += 12;
  }
  return lost;
}

function runForwardMatch(t: MatchTimeline, resume: boolean) {
  const teams = t.teams;
  const steps = t.steps ??= [];
  const goalCount = resume ? t.htState.score.slice() : [0, 0];
  const entry = new Map<string, number>();
  const cautions = new Set<string>();
  const exits = new Set<string>();
  for (const event of t.events) {
    if (event.incoming) entry.set(event.incoming, event.minute + (event.added ?? 0));
    if (event.kind === "yellow") cautions.add(event.player);
    if (["sub", "red", "injury"].includes(event.kind)) exits.add(event.player);
  }
  const starters = teams.map((_, side) => pitchPlayers(t, side, resume ? 45 : 0));
  const lines = teams.map((team, i) => forwardLine(team, starters[i], entry, i));
  let minute = 0;
  let elapsed = 0;
  let added = 0;
  let roll: () => number;
  let ballX = 0.5;
  let ballY = 0.5;
  let possession = 0;
  let breakaway = false;
  let setPiece: "" | "corner" | "throwin" = "";
  let throwSideY = 0.04;
  let control = "";
  let lastTouch = "";
  let choice: () => number;

  // 只保留这一步的动态位置。球未到达前用跑动距离判断能否接应，不把阵型锚点当成当前位置。
  function advanceField(node: MatchStep) {
    const dx = (node.tx - node.x) * 105;
    const dy = (node.ty - node.y) * 68;
    const dribble = node.kind === "dribble";
    const dt = 0.32 + Math.sqrt(dx * dx + dy * dy) / (dribble ? 5.6 : 17);
    const prev = steps[steps.length - 2];
    const transition = !!prev && prev.side !== node.side;
    for (let side = 0; side < 2; side++) {
      const line = lines[side];
      teamShape(line.players, lines[1 - side].players, teams[side], side, node,
        goalCount[side] - goalCount[1 - side], transition);
    }
    for (const line of lines) {
      for (const m of line.players) {
        const atBall = control === m.p.key;
        const vx = m.gx - m.px;
        const vy = m.gy - m.py;
        const effort = Math.min(m.run, m.pace * (0.68 + forwardFitness(m, elapsed) * 0.0025));
        const f = Math.min(1, dt * effort / Math.sqrt(vx * vx + vy * vy + 0.001));
        m.px = atBall ? node.tx * 105 : m.px + vx * f;
        m.py = atBall ? node.ty * 68 : m.py + vy * f;
      }
    }
  }


  // 同一回合的每一步都接上一步的落点。统计事件只引用已经发生的动作。
  function step(kind: MatchStep["kind"], side: number, man: FieldPlayer, x: number, y: number, target?: string) {
    const node: MatchStep = {
      minute, side, kind, player: man.p.key, target, x: ballX, y: ballY,
      tx: Math.round(clamp(x, 0, 1) * 1000) / 1000,
      ty: Math.round(clamp(y, 0, 1) * 1000) / 1000,
    };
    if (added) node.added = added;
    steps.push(node);
    // 控制权在动作结束时交接。解围和反弹落点是自由球，牌和换人都不算触球。
    switch (kind) {
      case "pass": case "through": case "cross": case "throwin":
        control = target;
        break;
      case "tackle": case "dribble": case "claim": case "freekick": case "interception":
        control = man.p.key;
        break;
      case "save":
        control = node.x === node.tx ? man.p.key : "";
        break;
      case "foul":
        control = target;
        break;
      case "red": case "yellow": case "clash": case "var_check":
      case "sub": case "injury":
        if (control === man.p.key && kind !== "yellow") control = "";
        return;
      default:
        control = "";
    }
    lastTouch = man.p.key;
    advanceField(node);
    ballX = node.tx;
    ballY = node.ty;
  }
  function report(kind: MatchEventKind, side: number, man: FieldPlayer, text: string, details: Partial<MatchEvent> = {}) {
    const event: MatchEvent = {
      minute, side, kind, player: man.p.key, step: steps.length - 1, text, ...details,
    };
    if (added) event.added = added;
    t.events.push(event);
    return event;
  }
  function pick(players: FieldPlayer[], avoid?: FieldPlayer) {
    const index = Math.floor(roll() * players.length);
    const p = players[index];
    return p === avoid && players.length > 1 ? players[(index + 1) % players.length] : p;
  }
  // 同一方向跑动时按到场时间挑人。体能下降会让替补在回追中占先。
  function pickNear(players: FieldPlayer[], side: number, tx: number, ty: number, avoid?: FieldPlayer) {
    const pool = avoid && players.length > 1 ? players.filter(p => p !== avoid) : players;
    let best = pool[0];
    let bestDist = Infinity;
    for (const p of pool) {
      const dx = p.px - tx * 105;
      const dy = p.py - ty * 68;
      const speed = p.pace * (0.74 + 0.0026 * forwardFitness(p, elapsed));
      const d = Math.sqrt(dx * dx + dy * dy) / speed + roll() * 1.15;
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }
  function buildUp(side: number, player: FieldPlayer, settle: boolean, chase: number) {
    const a = lines[side];
    const b = lines[1 - side];
    const dir = side ? -1 : 1;
    const bx = ballX * 105;
    const by = ballY * 68;
    const depth = side ? 105 - bx : bx;
    const fresh = forwardFitness(player, elapsed) * 0.01;
    let closest = 400;
    for (const rival of b.outfield) {
      const d = (rival.px - bx) ** 2 + (rival.py - by) ** 2;
      if (d < closest) closest = d;
    }
    const pressure = clamp(1 - Math.sqrt(closest) / (b.press ? 14 : 9), 0, 1);
    const ambition = (settle ? -0.12 : a.counter ? 0.63 : 0.37) + chase * 0.12;
    let best = -Infinity;
    let runner = player;
    let endX = bx;
    let endY = by;
    let risk = 0;
    let cutter: FieldPlayer;
    // 提前量由接应人脚程和传球距离决定。沿球路比较防守者与球抵达同一点的时间。
    for (const mate of a.players) {
      if (mate === player || (mate.pos === "门将" && (depth > 36 || pressure < 0.45))) continue;
      const gap = (mate.px - bx) * dir;
      const lead = settle ? 0 : clamp(gap * 0.24, 0, mate.pace);
      const tx = clamp(mate.px + dir * lead, 5, 100);
      const ty = clamp(mate.py + (choice() - 0.5) * 5, 3, 65);
      const dx = tx - bx;
      const dy = ty - by;
      const len2 = dx * dx + dy * dy;
      if (len2 < 12) continue;
      const len = Math.sqrt(len2);
      let danger = 0;
      let marker: FieldPlayer;
      for (const rival of b.outfield) {
        const k = ((rival.px - bx) * dx + (rival.py - by) * dy) / len2;
        if (k < 0.08 || k > 1.1) continue;
        const dt = Math.sqrt((bx + dx * k - rival.px) ** 2 + (by + dy * k - rival.py) ** 2) / rival.pace;
        const value = clamp(0.35 + len * k / 17 - dt, 0, 1);
        if (value > danger) {
          danger = value;
          marker = rival;
        }
      }
      const width = Math.abs(dy) > 30 && (pressure > 0.2 || a.wide) ? 4 : 0;
      const weight = Math.min(24, gap) * ambition + width + choice() * 8 -
        Math.abs(len - (a.possession ? 10 : 16)) * 0.36 -
        danger * (depth < 35 ? 10 : 6) - (mate.p.key === lastTouch && !settle ? 3 : 0);
      if (weight > best) {
        best = weight;
        runner = mate;
        endX = tx;
        endY = ty;
        risk = danger;
        cutter = marker;
      }
    }
    const drive = clamp(0.17 + player.flair + fresh * 0.12 - pressure * 0.48 -
      (a.possession || settle ? 0.21 : 0), 0.04, 0.72);
    if (runner === player || (player !== a.keeper && choice() < drive)) {
      const advance = clamp(4 + choice() * 9 - pressure * 4, 2, 13);
      const bend = (choice() - 0.5) * 8 + (34 - by) * 0.08;
      step("dribble", side, player, clamp(bx + dir * advance, 5, 99) / 105, clamp(by + bend, 3, 65) / 68);
      return player;
    }
    const forward = (endX - bx) * dir;
    const pass = !settle && forward > 23 && !a.possession ? "through" : "pass";
    if (cutter && choice() < risk * (b.press ? 0.24 : 0.13) * (1.45 - fresh * 0.58)) {
      const k = clamp(((cutter.px - bx) * (endX - bx) + (cutter.py - by) * (endY - by)) /
        ((endX - bx) ** 2 + (endY - by) ** 2), 0.14, 1);
      step(pass, side, player, (bx + k * (endX - bx)) / 105, (by + k * (endY - by)) / 68, runner.p.key);
      step("interception", 1 - side, cutter, ballX, ballY, player.p.key);
      possession = 1 - side;
      breakaway = true;
      return;
    }
    step(pass, side, player, endX / 105, endY / 68, runner.p.key);
    return runner;
  }

  function leave(side: number, man: FieldPlayer, kind: "sub" | "injury" | "red", replacement?: BroadcastPlayer) {
    const lineup = starters[side];
    const index = lineup.indexOf(man.p);
    const incoming = replacement?.key;
    if (incoming) entry.set(incoming, elapsed);
    exits.add(man.p.key);
    const reason = kind === "red" ? "被红牌罚下" : kind === "injury" ? "拉伤离场" : "被换下";
    const message = man.p.name + reason + (replacement ? "，" + replacement.name + " 登场" : "");
    step(kind, side, man, ballX, ballY, incoming);
    report(kind, side, man, message, { incoming });
    lineup[index] = replacement;
    lines[side] = forwardLine(teams[side], lineup, entry, side, lines[side].players);
  }

  function personnel(side: number) {
    const team = teams[side];
    const protection = side === t.managed && t.htChoice === "protect" ? t.willingness.factor : 0;
    for (const [i, [off, on]] of team.swaps.entries()) {
      const due = protection === 1 ? 51 + i * 3 : protection ? 59 + i * 2 : 63 + i * 5;
      if (minute !== due || exits.has(off) || entry.has(on)) continue;
      const man = lines[side].players.find(m => m.p.key === off);
      const replacement = team.players.find(p => p.key === on);
      if (man && replacement) leave(side, man, "sub", replacement);
    }
    // 只计算实际在场分钟的累计拉伤风险。70 分钟后斜率加倍，提前轮换可规避。
    for (const m of lines[side].players) {
      const duration = elapsed - m.since;
      const late = Math.max(0, elapsed - Math.max(70 + (t.firstAdded ?? 0), m.since));
      if (m.p.roll >= m.p.risk * (duration + late) / 110) continue;
      const planned = team.swaps.find(([off]) => off === m.p.key)?.[1];
      const bench = team.players.slice(team.starters).filter(p => !entry.has(p.key));
      const replacement = bench.find(p => p.key === planned) ?? bench.find(p => p.position === m.pos);
      leave(side, m, "injury", replacement);
    }
  }

  function offsideAtKick(side: number, runner: FieldPlayer) {
    const forward = (x: number) => side ? 1 - x : x;
    let first = 0;
    let second = 0;
    for (const m of lines[1 - side].players) {
      const x = forward(m.px / 105);
      if (x > first) {
        second = first;
        first = x;
      } else if (x > second) second = x;
    }
    const line = Math.max(0.5, second, forward(ballX));
    const launch = forward(runner.px / 105);
    if (launch <= line) return;
    return { line: forward(line), launch: forward(launch) };
  }

  // 以轨迹交点附近的球员为第一人选，比较能赶到的时间和身体对抗能力。
  function contest(players: FieldPlayer[], tx: number, ty: number) {
    let best: FieldPlayer;
    let arrival = Infinity;
    for (const m of players) {
      const distance = Math.sqrt((m.px - tx * 105) ** 2 + (m.py - ty * 68) ** 2);
      const dt = Math.max(0, distance - 1.2) / (m.pace * (0.76 + forwardFitness(m, elapsed) * 0.0024));
      if (dt < arrival) {
        arrival = dt;
        best = m;
      }
    }
    return { best, arrival };
  }

  function corner(side: number, man: FieldPlayer) {
    step("corner", side, man, side ? 0.01 : 0.99, ballY < 0.5 ? 0.02 : 0.98);
    report("corner", side, man, teams[side].name + " 获得角球");
    possession = side;
    setPiece = "corner";
  }

  function shoot(side: number, shooter: FieldPlayer, supplier: FieldPlayer, method: string, follow = false) {
    const opp = 1 - side;
    const keeper = lines[opp].keeper;
    const penalty = method === "点球";
    const gap = teams[side].power.power - teams[opp].power.power;
    const distance = side ? ballX : 1 - ballX;
    const angle = Math.abs(ballY - 0.5);
    const skill = duelSkill(shooter, elapsed) - (keeper ? duelSkill(keeper, elapsed) : 45);
    const sharpness = (shooter.p.sharpness ?? 100) - 90;
    const advantage = t.htChoice === "bonus" && minute > 45 ? (side === t.managed ? t.boost : -t.boost) : 0;
    const pressure = penalty || minute >= 85 || goalCount[side] < goalCount[opp];
    const calm = pressure ? teams[side].power.buffer ?? 0 : 0;
    // 先确定射门位置和机会质量，再用独立抽样判定落点。校准 gap 权重使强队胜率贴合 Batch 2C。
    const base = clamp(0.162 - distance * 0.36 - angle * 0.13, 0.034, 0.180);
    const quality = Math.exp(clamp(gap * 0.0245 + skill * 0.009 + sharpness * 0.004 +
      advantage * MATCH_GOAL_BETA + calm, -1.25, 1.05));
    const chance = penalty ? clamp(0.76 + skill * 0.003 + calm, 0.52, 0.92)
      : clamp(base * quality * (keeper ? 1 : 2), 0.01, 0.60);
    const xg = Math.round(chance * 1000) / 1000;
    const shot = { shooter: shooter.p.key, method, xg, penalty };
    const goalX = side ? 0 : 1;
    const goalY = 0.452 + roll() * 0.096;
    const rollShot = roll();
    const block = penalty ? 0 : 0.20;
    const post = penalty ? 0.035 : 0.032;
    const save = keeper ? (penalty ? 0.15 : 0.268) : 0;
    const name = shooter.p.name;
    possession = opp;
    if (rollShot < chance) {
      const deflected = !penalty && roll() < 0.065;
      const ownGoalFlavor = deflected && (method === "头球" || method === "角球头球" || method === "推射") && roll() < 0.42;
      // 进入加时后，只有加时末段的制胜球才属于绝杀。
      const winner = minute >= (t.extra ? t.extra.halfEnd + 15 : 90) && goalCount[side] === goalCount[opp];
      const preceding = steps.at(-1);
      const delivery = preceding?.kind === "aerial" ? steps.at(-2) : preceding;
      const assisted = delivery?.target === shooter.p.key && delivery.player === supplier?.p.key &&
        ["pass", "through", "cross"].includes(delivery.kind);
      const assist = !ownGoalFlavor && assisted && supplier !== shooter ? supplier.p.key : undefined;
      const prefix = ownGoalFlavor ? "传中折射造乌龙" : deflected ? "折射" : method;
      const text = ownGoalFlavor
        ? `${name} 制造折射乌龙${winner ? "绝杀" : "破门"}`
        : name + " " + prefix + (winner ? "绝杀" : "破门");
      const deflector = deflected ? contest(lines[opp].outfield, goalX, goalY).best : null;
      step("shot", side, shooter, deflected ? goalX + (side ? 0.04 : -0.04) : goalX, goalY, deflector?.p.key);
      step("goal", side, shooter, goalX, deflected ? 1 - goalY : goalY);
      // 折射入网只登记一脚进球，既不多记一次封堵，也不把乌龙算成队友助攻。
      report("goal", side, shooter, text, { ...shot, assist, winner, method: prefix });
      if (winner || goalCount[side] === goalCount[opp]) {
        report("crowd", side, shooter, teams[side].name + " 看台沸腾，全场响起震天欢呼");
      }
      goalCount[side]++;
      ballX = ballY = 0.5;
      return;
    }
    const rest = rollShot - chance;
    if (rest < block && lines[opp].outfield.length) {
      // 任意球封堵发生在人墙所在平面。命中点与演播室的中间墙员对应。
      const wall = method === "任意球" ? freeKickScreen(side, ballX * 105, ballY * 68) : null;
      const hit = wall?.slot(wall.count % 2 ? 0 : 0.5);
      const onLine = !hit && distance < 0.16 && roll() < 0.16;
      const blockX = hit ? hit.x / 105 : onLine ? (side ? 0.025 : 0.975) : (ballX + goalX) / 2;
      const blockY = hit ? hit.y / 68 : onLine ? goalY : (ballY + goalY) / 2;
      const defender = contest(lines[opp].outfield, blockX, blockY).best;
      step("shot", side, shooter, blockX, blockY, defender.p.key);
      step("blocked", opp, defender, ballX + (side ? 0.04 : -0.04), goalY < 0.5 ? 0.28 : 0.72);
      report(
        "blocked",
        side,
        shooter,
        onLine
          ? `${defender.p.name} 门线极限解围，挡出${name}的必进球`
          : hit ? `${defender.p.name} 在人墙中挡出${name}的任意球`
          : `${name} 的射门被${defender.p.name}封堵`,
        shot,
      );
      if (roll() < 0.48) corner(side, shooter);
      return;
    }
    if (rest < block + post) {
      const edge = goalY < 0.5 ? 0.446 : 0.554;
      const away = clamp(0.066 + distance * 0.22, 0.07, 0.15);
      const lateral = clamp((edge - ballY) * 0.45 + (edge - 0.5) * 0.6, -0.14, 0.14);
      step("shot", side, shooter, goalX, edge);
      step("post", side, shooter, side ? away : 1 - away, edge + lateral);
      report("post", side, shooter, name + " 击中门框", shot);
      // 弹回后的第一点由落点和回追时间决定，补射是新的一脚，不沿用助攻。
      const support = contest(lines[side].outfield, ballX, ballY);
      const cover = contest(lines[opp].players, ballX, ballY);
      if (!follow && support.best && support.arrival < cover.arrival + 0.45 && roll() < 0.76) {
        shoot(side, support.best, null, "补射", true);
      }
      return;
    }
    if (keeper && rest < block + post + save) {
      step("shot", side, shooter, side ? 0.021 : 0.979, goalY, keeper.p.key);
      const parry = roll();
      const behind = parry < 0.38;
      const brilliant = chance > 0.15;
      const hold = parry > 0.63 + chance * 0.36;
      const push = goalY < 0.5 ? -1 : 1;
      const loose = goalY + push * clamp(0.035 + chance * 0.27, 0.04, 0.13);
      step("save", opp, keeper, hold ? ballX : behind ? goalX : side ? 0.09 : 0.91,
        hold ? ballY : behind ? 0.5 + push * 0.18 : loose);
      const saveText = hold ? " 稳稳抱住" : brilliant ? " 神扑化解" : " 扑出";
      report("save", opp, keeper, keeper.p.name + saveText + name + "的" + method, shot);
      if (behind) corner(side, shooter);
      else if (!hold && lines[opp].outfield.length) {
        const cover = contest(lines[opp].outfield, ballX, ballY);
        const rebound = contest(lines[side].outfield, ballX, ballY);
        if (!follow && rebound.best && rebound.arrival + 0.2 < cover.arrival) {
          shoot(side, rebound.best, null, "补射", true);
        } else {
          step("clearance", opp, cover.best, 0.5, roll());
        }
      } else if (brilliant && roll() < 0.35) {
        report("crowd", opp, keeper, teams[opp].name + " 球迷高呼门将名字");
      }
      return;
    }
    const wideY = roll() < 0.5 ? 0.36 : 0.64;
    step("shot", side, shooter, goalX, wideY);
    step("miss", side, shooter, goalX, wideY);
    report("miss", side, shooter, name + " " + method + "偏出", shot);
  }

  function playDirectFreeKick(side: number, taker: FieldPlayer) {
    const opp = 1 - side;
    const x = (depth: number) => side ? 1 - depth : depth;
    const depth = side ? 1 - ballX : ballX;
    step("freekick", side, taker, ballX, ballY);
    if (depth >= 0.74 && Math.abs(ballY - 0.5) < 0.25 && roll() < 0.44) {
      report("freekick", side, taker, `${taker.p.name} 主罚禁区前沿直接任意球`);
      shoot(side, taker, null, "任意球");
      return;
    }
    // 45 度角任意球斜传禁区抢点
    report("freekick", side, taker, `${taker.p.name} 开出前场任意球吊入禁区`);
    const target = pick(lines[side].forwards, taker);
    const boxY = 0.5 + (roll() - 0.5) * 0.32;
    step("cross", side, taker, x(0.89), boxY, target.p.key);
    const keeper = lines[opp].keeper;
    if (keeper && roll() < 0.32) {
      step("claim", opp, keeper, x(0.94), boxY);
      report("claim", opp, keeper, `${keeper.p.name} 果断出击双拳击出任意球`);
      possession = opp;
      return;
    }
    const defender = contest(lines[opp].outfield, ballX, ballY).best;
    const aerialWin = duelSkill(target, elapsed) - (defender ? duelSkill(defender, elapsed) : 65);
    if (defender && roll() < clamp(0.58 - aerialWin * 0.006, 0.25, 0.80)) {
      step("aerial", opp, defender, x(0.76), clamp(boxY + (roll() - 0.5) * 0.22, 0.15, 0.85));
      report("aerial", opp, defender, `${defender.p.name} 禁区争顶头球解围`);
      possession = opp;
      breakaway = roll() < (lines[opp].counter ? 0.52 : 0.18);
      return;
    }
    step("aerial", side, target, x(0.91), boxY);
    shoot(side, target, taker, "头球");
  }

  function playCornerRoutine(side: number, taker: FieldPlayer) {
    const opp = 1 - side;
    const x = (depth: number) => side ? 1 - depth : depth;
    const target = pick(lines[side].forwards, taker);
    const boxY = 0.5 + (roll() - 0.5) * 0.34;
    step("cross", side, taker, x(0.91), boxY, target.p.key);
    const keeper = lines[opp].keeper;
    if (keeper && roll() < 0.28) {
      step("claim", opp, keeper, x(0.95), boxY);
      report("claim", opp, keeper, `${keeper.p.name} 飞身出击稳稳摘下角球`);
      possession = opp;
      breakaway = roll() < 0.35;
      return;
    }
    const defender = contest(lines[opp].outfield, ballX, ballY).best;
    if (defender && roll() < 0.008) {
      step("var_check", side, taker, x(0.91), boxY);
      report("var_check", side, taker, "VAR 介入回看禁区内争顶手球嫌疑");
      step("handball", opp, defender, x(0.91), boxY);
      report("handball", opp, defender, `${defender.p.name} 禁区内手球犯规，主裁改判点球`);
      step("penalty", side, target, x(0.895), 0.5);
      report("penalty", side, target, teams[side].name + " 获得点球");
      shoot(side, target, null, "点球");
      return;
    }
    const aerialEdge = duelSkill(target, elapsed) - (defender ? duelSkill(defender, elapsed) : 65);
    if (defender && roll() < clamp(0.60 - aerialEdge * 0.006, 0.28, 0.82)) {
      step("aerial", opp, defender, x(0.70), clamp(boxY + (roll() - 0.5) * 0.3, 0.12, 0.88));
      report("aerial", opp, defender, `${defender.p.name} 前点力压抢下角球第一点`);
      possession = opp;
      breakaway = roll() < (lines[opp].counter ? 0.55 : 0.2);
      return;
    }
    step("aerial", side, target, x(0.92), boxY);
    shoot(side, target, taker, "角球头球");
  }

  function foul(side: number, victim: FieldPlayer, defender: FieldPlayer, penalty: boolean, tactical = false) {
    const opp = 1 - side;
    step("foul", opp, defender, ballX, ballY, victim.p.key);
    report(
      "foul",
      opp,
      defender,
      tactical
        ? `${defender.p.name} 战术拉拽放倒${victim.p.name}阻断反击`
        : `${defender.p.name} 放倒了${victim.p.name}`,
    );
    const late = minute > 70 ? 0.05 : 0;
    const risk = (100 - forwardFitness(defender, elapsed)) / 950;
    const card = roll();
    const booked = cautions.has(defender.p.key);
    // 战术犯规极高概率染黄；已背黄牌的防守者主动收脚，严重犯规的直红阈值不变。
    const baseBooking = tactical ? 0.56 : 0.155;
    const booking = (baseBooking + late + risk) * (booked ? 0.22 : 1);
    if (card < booking) {
      const straight = !tactical && card < 0.003;
      if (!straight) {
        cautions.add(defender.p.key);
        step("yellow", opp, defender, ballX, ballY);
        report("yellow", opp, defender, defender.p.name + " 吃到黄牌");
      }
      if ((straight || booked) && lines[opp].players.length > 7) {
        leave(opp, defender, "red");
        t.notes.push(defender.p.name + (straight ? " 直接红牌" : " 两黄变一红"));
        report("crowd", side, victim, "主裁亮出红牌，看台爆发嘘声与欢呼");
      }
    } else if (!penalty && !booked && !cautions.has(victim.p.key) && roll() < 0.025) {
      // 激烈犯规后偶发双方推搡冲突各领黄牌
      cautions.add(defender.p.key);
      cautions.add(victim.p.key);
      step("clash", opp, defender, ballX, ballY, victim.p.key);
      report("clash", opp, defender, `${defender.p.name} 与 ${victim.p.name} 爆发口角推搡，主裁各出一黄`);
      step("yellow", opp, defender, ballX, ballY);
      report("yellow", opp, defender, defender.p.name + " 因冲突吃到黄牌");
      step("yellow", side, victim, ballX, ballY);
      report("yellow", side, victim, victim.p.name + " 因冲突吃到黄牌");
    }
    if (penalty) {
      if (roll() < 0.28) {
        step("var_check", side, victim, ballX, ballY);
        report("var_check", side, victim, "VAR 回看禁区倒地画面，确认点球有效");
      }
      step("penalty", side, victim, side ? 0.105 : 0.895, 0.5);
      report("penalty", side, victim, teams[side].name + " 获得点球");
      shoot(side, victim, null, "点球");
    } else {
      possession = side;
      const depth = side ? 1 - ballX : ballX;
      if (depth >= 0.70 && lines[side].outfield.length && roll() < 0.48) {
        playDirectFreeKick(side, pick(lines[side].centre));
      }
    }
  }

  // 每分钟按场上态势动态分支，不再每分钟套用同一套固定轨道。
  function attack() {
    const side = possession;
    const opp = 1 - side;
    const ours = lines[side];
    const theirs = lines[opp];
    if (!ours.outfield.length) {
      possession = opp;
      return;
    }
    const x = (depth: number) => side ? 1 - depth : depth;
    const gap = teams[side].power.power - teams[opp].power.power;
    const numbers = ours.players.length - theirs.players.length;
    const score = goalCount[side] - goalCount[opp];
    const chase = minute >= 75 ? -Math.sign(score) : 0;
    const edge = clamp(gap * 0.0078 + numbers * 0.044 + chase * 0.052, -0.28, 0.28);
    const direct = breakaway;
    const currentSetPiece = setPiece;
    breakaway = false;
    setPiece = "";

    // 1. 角球专属战术回合
    if (currentSetPiece === "corner") {
      const taker = pickNear(ours.flank, side, ballX, ballY);
      playCornerRoutine(side, taker);
      return;
    }

    const reset = !control && ballX === 0.5 && ballY === 0.5;
    if (reset) {
      for (const [team, line] of lines.entries()) {
        for (const m of line.players) {
          const pos = kickoffPosition(m, team, side);
          m.px = pos.x;
          m.py = pos.y;
        }
      }
    }
    let carrier = pickNear(ours.backs, side, ballX, ballY);
    const holder = control && ours.players.find(m => m.p.key === control);

    // 2. 界外球手抛重开（由该侧边后卫手抛找同侧中场）
    if (currentSetPiece === "throwin") {
      const thrower = pickNear(ours.fullbacks, side, ballX, throwSideY);
      const target = pickNear(ours.centre, side, ballX, throwSideY, thrower);
      const throwDepth = clamp((side ? 1 - ballX : ballX) + 0.06, 0.25, 0.78);
      step("throwin", side, thrower, x(throwDepth), throwSideY < 0.5 ? 0.14 : 0.86, target.p.key);
      report("throwin", side, thrower, `${thrower.p.name} 边线手抛界外球找${target.p.name}`);
      carrier = target;
    } else if (!direct || !holder) {
      // 3. 后场出球 / 门球 / 中圈开球
      const goalKick = !holder && (ballX < 0.05 || ballX > 0.95);
      if (reset || goalKick) {
        const start = reset ? ours.forwards[0] : ours.keeper ?? carrier;
        if (goalKick) {
          ballX = x(0.06);
          ballY = 0.5;
        }
        const depth = clamp(0.12 + carrier.x * 0.52 + (roll() - 0.5) * 0.06, 0.14, 0.44);
        const y = clamp(carrier.y + (roll() - 0.5) * 0.1, 0.1, 0.9);
        step(start === carrier ? "dribble" : "pass", side, start, x(depth), y, carrier.p.key);
      } else {
        carrier = holder || pickNear(ours.outfield, side, ballX, ballY);
        if (carrier === ours.keeper || carrier.x > 0.55 || choice() < 0.45) {
          carrier = buildUp(side, carrier, false, chase);
          if (!carrier) return;
        }
      }

      // 高压逼抢与低级后场失误送礼
      const highPress = theirs.press ? 0.105 : 0;
      const pressure = contest(theirs.outfield, ballX, ballY);
      const rival = pressure.best;
      const duel = rival ? duelSkill(carrier, elapsed) - duelSkill(rival, elapsed) : 0;
      const carrierTired = Math.max(0, 82 - forwardFitness(carrier, elapsed)) * 0.0007;
      if (rival && pressure.arrival < 2.4 && steps.at(-1)?.target === carrier.p.key &&
        (side ? 1 - ballX : ballX) < 0.4 &&
        roll() < clamp(0.009 + highPress * 0.16 + carrierTired - duel * 0.0004, 0.002, 0.04)) {
        step("mistake", side, carrier, ballX, clamp(ballY + (roll() - 0.5) * 0.1, 0.05, 0.95));
        report("mistake", side, carrier, `${carrier.p.name} 后场停球过大，${rival.p.name} 抢走球形成单刀`);
        step("interception", opp, rival, ballX, ballY, carrier.p.key);
        possession = opp;
        shoot(opp, rival, null, "单刀");
        return;
      }
      if (rival && pressure.arrival < (theirs.press ? 2.1 : 1.3) &&
        roll() < clamp(0.066 + highPress - duel * 0.002 - edge * 0.25, 0.01, 0.34)) {
        step("interception", opp, rival, ballX, ballY, carrier.p.key);
        possession = opp;
        breakaway = true;
        return;
      }

      // 中场拉锯控球 / 倒脚 / 节奏控制回合（领先或传控队常出现，避免每分钟强行一条龙）
      const calmHold = roll() < (score > 0 && minute >= 72 ? 0.34 : ours.possession ? 0.22 : 0.15);
      const count = calmHold ? (ours.possession ? 3 : 2) :
        ours.possession ? 3 : ours.counter ? 1 : 1 + Number(roll() < 0.55);
      for (let i = 0; i < count; i++) {
        carrier = buildUp(side, carrier, calmHold, chase);
        if (!carrier) return;
        if (!calmHold && (side ? 1 - ballX : ballX) > 0.63) break;
      }
      // 最后一脚仍在本方脚下，下一分钟从这个人、这个位置继续。
      if (calmHold) return;
    } else {
      // 4. 快速反击直塞回合
      carrier = pickNear(ours.forwards, side, x(0.68), ballY, holder);
      if (holder && holder !== carrier) {
        const progress = clamp(Math.max(side ? 1 - ballX : ballX, 0.58) + roll() * 0.12, 0.55, 0.78);
        step("through", side, holder, x(progress), clamp(carrier.y + (roll() - 0.5) * 0.14, 0.16, 0.84), carrier.p.key);
      }
    }

    const flank = roll() < (ours.wide ? 0.74 : ours.wingback ? 0.58 : 0.34);
    const winger = pickNear(ours.flank, side, x(0.66), ballY, carrier);
    if (flank) {
      const wingY = winger.y <= 0.5 ? 0.08 + roll() * 0.06 : 0.86 + roll() * 0.06;
      step(carrier === winger ? "dribble" : "pass", side, carrier, x(0.64 + roll() * 0.09), wingY, winger.p.key);
      carrier = winger;
    }
    const drive = direct || (ours.counter && roll() < 0.48);
    const curDepth = side ? 1 - ballX : ballX;
    const depth = clamp(Math.max(curDepth + 0.03, (drive ? 0.78 : flank ? 0.81 : 0.68) +
      (roll() - 0.5) * 0.07), 0.58, 0.91);
    if (depth - curDepth > 0.22) {
      const ahead = pickNear(ours.forwards, side, x(depth - 0.09), ballY, carrier);
      if (ahead !== carrier) {
        step("through", side, carrier, x(depth - 0.09), clamp(0.65 * ballY + 0.35 * ahead.y, 0.1, 0.9), ahead.p.key);
        carrier = ahead;
      }
    }
    const cut = (roll() - 0.5) * 0.15;
    const room = depth - (side ? 1 - ballX : ballX);
    if (room > 0.10 && choice() < 0.32 + carrier.flair) {
      step("dribble", side, carrier, x(depth - room * 0.5), clamp(ballY + cut, 0.06, 0.94));
    }
    step("dribble", side, carrier, x(depth), clamp(ballY - cut * 0.45, 0.07, 0.93));
    const challenge = contest(theirs.outfield, ballX, ballY);
    let defender = challenge.best;

    if (defender && challenge.arrival <= 1.65) {
      const tired = minute > 70 ? (100 - forwardFitness(defender, elapsed)) * 0.0013 : 0;
      if (roll() < 0.21 + tired + (drive ? 0.035 : 0)) {
        // 已在禁区内的拉拽和绊倒直接判点，禁区外的突破才可能继续带入禁区。
        const inside = (side ? ballX : 1 - ballX) * 105 <= 16.5 && Math.abs(ballY - 0.5) * 68 <= 20.16;
        const penalty = inside || (!flank && roll() < (drive ? 0.038 : 0.009));
        const tactical = !penalty && drive && roll() < 0.42;
        if (penalty && !inside) step("dribble", side, carrier, x(0.88), 0.45 + roll() * 0.1);
        foul(side, carrier, defender, penalty, tactical);
        return;
      }
      const strength = duelSkill(carrier, elapsed) - duelSkill(defender, elapsed);
      const recovery = drive && (theirs.press || chase < 0) ? 0.16 : 0;
      const stopped = clamp(0.30 - strength * 0.004 - edge * 0.52 - recovery, 0.06, 0.64);
      if (roll() < stopped) {
        const outForCorner = flank && roll() < 0.27;
        const outForThrow = flank && !outForCorner && roll() < 0.34;
        throwSideY = ballY < 0.5 ? 0.02 : 0.98;
        step("tackle", opp, defender, ballX, outForThrow ? throwSideY : ballY, carrier.p.key);
        if (outForCorner) {
          corner(side, carrier);
        } else if (outForThrow) {
          possession = side;
          setPiece = "throwin";
        } else {
          possession = opp;
          breakaway = roll() < (theirs.counter ? 0.62 : ours.press || chase > 0 ? 0.42 : 0.18);
        }
        return;
      }
    }

    const receiver = pickNear(ours.forwards, side, x(0.84), ballY, carrier);
    const cross = flank;
    const through = !cross && (drive || roll() < (ours.possession ? 0.72 : 0.38));
    const action = receiver === carrier ? "dribble" : cross ? "cross" : through ? "through" : "pass";
    const atGoal = drive ? 0.90 : cross ? 0.89 : through ? 0.86 : 0.76;
    const y = cross
      ? clamp(0.5 + (roll() - 0.5) * 0.34, 0.25, 0.75)
      : clamp(receiver.y + (roll() - 0.5) * 0.18, 0.20, 0.80);
    const flag = action === "dribble" ? undefined : offsideAtKick(side, receiver);
    const destination = x(atGoal + roll() * 0.06 - 0.03);
    const flight = Math.hypot((ballX - destination) * 105, (ballY - y) * 68) / (cross ? 20 : 16);
    const cover = contest(theirs.outfield, destination, y);
    defender = cover.best;
    step(action, side, carrier, destination, y, receiver.p.key);
    if (flag) {
      Object.assign(steps.at(-1), flag);
      if (Math.abs(flag.launch - flag.line) < 0.015) {
        step("var_check", side, receiver, ballX, ballY);
        report("var_check", side, receiver, `VAR 划线复核 ${receiver.p.name} 前插位置…`);
      }
      step("offside", side, receiver, ballX, ballY);
      Object.assign(steps.at(-1), flag);
      report("offside", side, receiver, receiver.p.name + " 提前启动，越位在先");
      possession = opp;
      return;
    }

    // 边路传中时门将果断出击摘球或禁区手球判点
    if (cross && action === "cross") {
      const keeper = theirs.keeper;
      if (keeper && roll() < 0.11) {
        step("claim", opp, keeper, x(0.95), y);
        report("claim", opp, keeper, `${keeper.p.name} 提前预判出击摘下传中球`);
        possession = opp;
        breakaway = roll() < 0.3;
        return;
      }
      if (defender && roll() < 0.004) {
        step("var_check", side, carrier, x(0.90), y);
        report("var_check", side, carrier, "VAR 提示边路传中疑似打在防守球员手臂");
        step("handball", opp, defender, x(0.90), y);
        report("handball", opp, defender, `${defender.p.name} 禁区手球犯规，主裁吹罚点球`);
        step("penalty", side, receiver, x(0.895), 0.5);
        report("penalty", side, receiver, teams[side].name + " 获得点球");
        shoot(side, receiver, null, "点球");
        return;
      }
    }

    const pace = (t.tempo ?? 1) * (ours.possession ? 0.94 : 1);
    const opening = clamp((cover.arrival - flight) * 0.065, -0.08, 0.15);
    const finish = (0.52 + edge + (drive ? 0.13 : 0) + opening) * pace;
    if (defender && roll() >= finish) {
      if (cross && roll() < 0.55) {
        step("aerial", opp, defender, x(0.68), defender.y);
        report("aerial", opp, defender, `${defender.p.name} 禁区高空争顶化险为夷`);
      } else {
        const kind = through ? "interception" : "clearance";
        step(kind, opp, defender, through ? ballX : x(0.45), through ? ballY : defender.y);
      }
      possession = opp;
      breakaway = possession === opp && roll() < (theirs.counter ? 0.5 : 0.15);
      return;
    }
    const method = cross ? "头球" : drive ? "单刀" : through ? "推射" : "远射";
    shoot(side, receiver, carrier, method);
  }

  function playMinute() {
    elapsed = minute + (minute > 45 ? t.firstAdded : added);
    if (!added) {
      personnel(0);
      personnel(1);
    }
    const side = possession;
    const count = steps.length;
    attack();
    const last = steps.at(-1);
    const danger = last && ["goal", "miss", "save", "blocked", "post", "corner", "freekick", "var_check"].includes(last.kind);
    const weight = last?.kind === "goal" ? 100 : danger ? 83 : Math.min(70, 8 + (steps.length - count) * 7);
    const value = side ? -weight : weight;
    if (added) (t.firstMomentum ??= []).push(value);
    else t.momentum[minute - 1] = value;
  }

  // 常规两段各 45 分钟。只有需要决胜且常规补时结束仍平局，才追加两个完整的 15 分钟。
  // 分叉只继承上半场，清除原分支的加时与点球，避免把旧赛果带入新时间轴。
  delete t.extra;
  delete t.shootout;
  let firstKick = 0;
  for (let half = resume ? 1 : 0; half < 4; half++) {
    if (half === 2) {
      if (!t.knockout || t.straightToPens || goalCount[0] !== goalCount[1]) break;
      const toss = NEWGEN.stream(t.seed + "/extra/toss");
      firstKick = Number(toss() < 0.5);
      t.extra = { regulationEnd: t.end, halfEnd: 0, end: 0, reversed: toss() < 0.5 };
    }
    // 各半场独立随机流，中场选择不会重抽上半场。
    roll = NEWGEN.stream(t.seed + "/play/" + half);
    choice = NEWGEN.stream(t.seed + "/movement/" + half);
    control = lastTouch = "";
    possession = (firstKick + half) % 2;
    ballX = ballY = 0.5;
    setPiece = "";
    breakaway = false;
    const start = t.events.length;
    added = 0;
    const begin = half < 2 ? half * 45 : t.end;
    const stop = begin + (half < 2 ? 45 : 15);
    for (minute = begin + 1; minute <= stop; minute++) playMinute();

    // 补时期间发生延误继续累计。本分钟内判罚的点球由 attack 完整执行后才判断结束。
    let lost = stoppageSeconds(t.events.slice(start));
    let played = 0;
    while ((played + 1) * 60 <= lost) {
      played++;
      minute = half ? stop + played : 45;
      added = half ? 0 : played;
      const from = t.events.length;
      playMinute();
      lost += stoppageSeconds(t.events.slice(from));
    }
    if (half) {
      t.end = stop + played;
      if (half === 2) t.extra.halfEnd = t.end;
      if (half === 3) t.extra.end = t.end;
    } else {
      t.firstAdded = played;
      t.halfNotes = t.notes.slice();
      t.htState = matchSnapshot(t, 45);
    }
  }
  // 补时先领先又被扳平的进球不能留着“绝杀”标记。
  const lastGoal = t.events.filter(e => e.kind === "goal").at(-1);
  for (const event of t.events) {
    if (!event.winner) continue;
    if (event === lastGoal && goalCount[event.side] > goalCount[1 - event.side]) {
      t.notes.push(event.text);
    } else {
      event.winner = false;
      event.text = event.text.replace("绝杀", "破门");
    }
  }
}

// 中场只读第一阶段的动作和人员。即使下半场已为快进预演过，也不改写源时间轴。
function forkForwardMatch(source: MatchTimeline, choice: IntervalChoice): MatchTimeline {
  const responses = {
    quiet: "我会按原计划轮换，感谢你的信任。",
    bonus: "我会把赢球奖的消息带进更衣室。",
    pr: "看台交给你们，场上由我负责。",
    protect: source.willingness.factor ? "我会提前轮换，保护高负荷球员。" : "换人时机由我决定。",
  };
  const t = { ...source, htChoice: choice, response: responses[choice], ftState: { ...source.ftState } };
  // 无战术变化时可直接复用确定性的原计划，公关只改变球迷反应。
  if (choice === "quiet" && !source.htChoice) return t;
  t.steps = source.steps.filter(node => node.minute <= 45);
  t.events = source.events.filter(event => event.minute <= 45);
  t.momentum = source.momentum.slice(0, 45);
  t.notes = source.halfNotes.slice();
  runForwardMatch(t, true);
  finalizeTimeline(t, source.ftState.gate);
  return t;
}
