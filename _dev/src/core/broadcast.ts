// 比赛内核只存普通数据。存档不依赖 DOM、Map、球员对象引用或渲染时钟。
type ViewingMode = "focus" | "all" | "skip";
type IntervalChoice = "bonus" | "protect" | "pr" | "quiet";
type MatchPhase = "idle" | "first_half" | "halftime" | "second_half" | "full_time" | "settled";
type MatchEventKind = "goal" | "red" | "yellow" | "save" | "miss" | "injury" | "sub" |
  "mistake" | "crowd" | "shot" | "penalties" | "penalty" | "post" | "blocked" |
  "offside" | "corner" | "foul" | "freekick" | "throwin" | "var_check" | "claim" |
  "aerial" | "clash" | "handball";
interface MatchEvent {
  minute: number;
  // 上半场补时记作 45 + added，沿用以 46 为下半场起点的直播时钟。
  added?: number;
  step?: number;
  xg?: number;
  shooter?: string;
  penalty?: boolean;
  kind: MatchEventKind;
  side: number;
  text: string;
  player?: string;
  assist?: string;
  incoming?: string;
  method?: string;
  winner?: boolean;
}
interface BroadcastPlayer {
  key: string;
  pid: string;
  name: string;
  number: number;
  position: string;
  ability?: number;
  sharpness?: number;
  traits?: string[];
  fitness: number;
  drain: number;
  risk: number;
  roll: number;
}
interface BroadcastSide {
  id: string;
  name: string;
  formation?: string;
  // 首发顺序与阵型槽位并非一一同序，旧回放无此字段时保留按位置分线的画法。
  slotOrder?: number[];
  tactic: string;
  power: ReturnType<typeof computeSidePower>;
  intensity: number;
  players: BroadcastPlayer[];
  starters: number;
  swaps: [string, string][];
  support: number;
  injuryLength: number;
}
interface MatchSnapshot {
  minute: number;
  score: number[];
  possession: number[];
  shots: number[];
  target: number[];
  saves: number[];
  blocked?: number[];
  post?: number[];
  offside?: number[];
  fouls?: number[];
  corners?: number[];
  yellow?: number[];
  red?: number[];
  fitness: number[];
  changes: number[];
  support: number[];
  xg: number[];
  warnings: string[];
  penaltyWinner?: string;
}
interface MatchPlayerStats {
  minutes: number;
  goals: number;
  assists: number;
  saves: number;
  clean: number;
  rating: number;
}
// minute 单调递增。加时踢完一段后扣除此前的补时，只在本段内显示 105+N 或 120+N。
function minuteLabel(minute: number, added = 0, extra?: MatchTimeline["extra"]) {
  if (minute === 45 && added) return "45+" + added + "′";
  if (extra && minute > extra.regulationEnd) {
    const second = minute > extra.halfEnd;
    const elapsed = minute - (second ? extra.halfEnd : extra.regulationEnd);
    const start = second ? 105 : 90;
    return (elapsed <= 15 ? start + elapsed : start + 15 + "+" + (elapsed - 15)) + "′";
  }
  return (minute > 90 ? "90+" + (minute - 90) : minute) + "′";
}

interface ShootoutKick {
  side: number;
  player: string;
  keeper: string;
  result: "goal" | "save" | "miss";
  // 与普通动作共用场地坐标。转播换边时，球与扑救方向一起镜像。
  y: number;
  dive: number;
}
interface MatchTimeline {
  seed: string;
  competition: string;
  label: string;
  focus: string;
  managed: number;
  knockout: boolean;
  straightToPens?: boolean;
  teams: BroadcastSide[];
  halfNotes?: string[];
  notes: string[];
  events: MatchEvent[];
  steps?: MatchStep[];
  firstAdded?: number;
  firstMomentum?: number[];
  tempo?: number;
  momentum: number[];
  end: number;
  extra?: {
    regulationEnd: number;
    halfEnd: number;
    end: number;
    reversed: boolean;
  };
  shootout?: ShootoutKick[];
  xg: number[];
  htState: MatchSnapshot;
  ftState: MatchSnapshot & {
    players?: Record<string, MatchPlayerStats>[];
    gate: MatchdayContext;
    injuries: MatchEvent[];
    highlights: string[];
    // 只保存本场已确认的数据。旧档没有快照时不借用当前赛季的账单或球迷状态。
    settlement?: {
      ticket?: Pick<MatchdayTicketLedger, "recognizedIncome" | "seasonRecognized" |
        "cashReceived" | "attendance" | "ownerShare">;
      support: number;
      streak: number;
      memoryId: number;
      decision: string;
    };
  };
  penaltyDraw: number;
  boost: number;
  willingness: ReturnType<typeof coachWillingness>;
  htChoice: IntervalChoice | null;
  response: string;
  settled: boolean;
}
interface MatchBroadcast {
  phase: MatchPhase;
  minute: number;
  // 分钟内的真实动作进度，切换演播模式和倍速不改变存档中的位置。
  fraction?: number;
  density?: "full" | "highlights" | "clips";
  analysis?: boolean;
  slow?: boolean;
  timeline: MatchTimeline;
  paused: boolean;
  speed: 1 | 2 | 4;
  stopAtHalf: boolean;
}

// 只记录已用的随机数数量。恢复时定位到上次挂起处，不执行任何已结束的比赛。
function matchStream(source: () => number, used = 0) {
  for (let i = 0; i < used; i++) source();
  const next = () => {
    next.used++;
    return source();
  };
  next.used = used;
  return next;
}

function broadcastTeam(s, side, plan, random): BroadcastSide {
  const medical = matchMedical(s, side);
  const swaps: [string, string][] = [];
  const entering = [];
  for (const [off, on] of plan.swaps) {
    swaps.push([worldPersonKey(off), worldPersonKey(on)]);
    entering.push(on);
  }
  // 伤病和旧的逐人结算沿用同一条随机流、同一份报名顺序。回放不再抽签。
  const rolls = new Map();
  if (side.club && side.detailed) {
    for (const p of side.roster) {
      if (side.players.includes(p) || entering.includes(p)) rolls.set(p, random());
    }
  }
  const numbers = new Set<number>();
  const players = [...side.players, ...entering].map((p, i) => {
    let number = p.shirtNumber ?? (i + 1);
    while (numbers.has(number)) number++;
    numbers.add(number);
    return {
      key: worldPersonKey(p), pid: p.player_id, name: p.name, number,
      position: p.position, fitness: p.fitness ?? 100,
      ability: p.ability, sharpness: p.sharpness ?? 100,
      traits: p.traits?.slice(),
      drain: fixtureLoad(p, side.tactic, plan.intensity) * side.loadMult,
      risk: strainRisk(p, medical) * plan.intensity * side.injuryMult,
      roll: rolls.get(p) ?? 1,
    };
  });
  return {
    id: side.id, name: side.active ? s.clubName : historyName(side.id),
    formation: side.sel.formation?.code,
    slotOrder: side.sel.slots && side.players.map(p =>
      side.sel.slots.findIndex(slot => slot.player === p),
    ),
    // 保留教练的原始踢法，用于区分翼卫与边路传中；负荷依旧按战术家族计算。
    tactic: side.coach?.tactic || side.tactic, power: plan.power, intensity: plan.intensity,
    players, starters: side.players.length, swaps, support: side.support,
    injuryLength: medical >= 4 ? 1 : 2,
  };
}

function pitchPlayers(t: MatchTimeline, side: number, minute: number, step?: number) {
  const team = t.teams[side];
  const lineup = team.players.slice(0, team.starters);
  for (const e of t.events) {
    if (e.side !== side || e.minute > minute || !["sub", "red", "injury"].includes(e.kind)) continue;
    // 动作播放中，同分钟尚未发生的罚下和换人不能提前改变阵型。
    if (step != null && e.minute === minute && (e.step == null || e.step > step)) continue;
    const slot = lineup.findIndex(p => p?.key === e.player);
    if (slot >= 0) lineup[slot] = team.players.find(p => p.key === e.incoming);
  }
  return lineup;
}

// 补位仅移动场上球员，不动开球名单。替补沿用被换下者的槽，红牌则让前场球员回撤填空。
function pitchFormation(team: BroadcastSide, present: BroadcastPlayer[]) {
  if (!team.formation || !team.slotOrder) return;
  const code = team.formation;
  const form = formationSpec(code);
  const order = team.slotOrder.slice();
  const vacant: number[] = [];
  for (let i = 0; i < form.slots.length; i++) {
    if (!order.includes(i)) vacant.push(i);
  }
  present.forEach((player, index) => {
    if (player) return;
    const dropped = formationVacancy(code, vacant);
    if (dropped < 0) {
      vacant.push(order[index]);
      return;
    }
    const donor = order.indexOf(dropped);
    order[donor] = order[index];
    order[index] = dropped;
    vacant.push(dropped);
  });
  const anchors = formationAnchors(code, vacant);
  return order.map(slot => {
    const point = anchors[slot];
    return point && { ...point, slot, position: form.slots[slot].scoutPos };
  });
}

function broadcastMinutes(t: MatchTimeline, side: number, key: string, minute: number) {
  const on = t.events.find(e => e.side === side && e.incoming === key);
  const off = t.events.find(e => e.side === side && e.player === key &&
    (e.kind === "sub" || e.kind === "red" || e.kind === "injury"));
  if (!t.steps) return Math.max(0, Math.min(minute, off?.minute ?? 90) - (on?.minute ?? 0));
  // 两个半场的补时都纳入个人负荷。45+N 仍归属上半场，不挤占下半场分钟。
  const added = t.firstAdded ?? 0;
  const clock = (event: MatchEvent) => event.minute + (event.minute > 45 ? added : event.added ?? 0);
  const now = minute + (minute >= 45 ? added : 0);
  return Math.max(0, Math.min(now, off ? clock(off) : now) - (on ? clock(on) : 0));
}

function broadcastFitness(t: MatchTimeline, side: number, p: BroadcastPlayer, minute: number) {
  return Math.max(0, Math.round(p.fitness - p.drain * broadcastMinutes(t, side, p.key, minute) / 90));
}

// 时间快照只读已发生的事件。扑救事件属于门将，射门和 xG 则记在对方。
function matchSnapshot(t: MatchTimeline, minute: number): MatchSnapshot {
  const score = [0, 0];
  const saves = [0, 0];
  const missed = [0, 0];
  const blocked = [0, 0];
  const post = [0, 0];
  const offside = [0, 0];
  const fouls = [0, 0];
  const corners = [0, 0];
  const yellow = [0, 0];
  const red = [0, 0];
  const chances = [0, 0];
  const changes = [0, 0];
  const support = t.teams.map(team => team.support);
  const warnings = [];
  let home = 0;
  let elapsed = Math.min(minute, t.momentum.length);
  for (let i = 0; i < elapsed; i++) home += Number(t.momentum[i] > 0);
  // 上半场补时不挤占第 45 分钟的控球样本，也不改变下半场的分钟索引。
  if (minute >= 45 && t.firstMomentum) {
    for (const value of t.firstMomentum) home += Number(value > 0);
    elapsed += t.firstMomentum.length;
  }
  const share = elapsed ? Math.round(home / elapsed * 100) : 50;
  for (const e of t.events) {
    if (e.minute > minute) continue;
    const n = e.side;
    if (e.incoming) changes[n]++;
    // 一次射门只有一个结果。进球折射不再另记封堵，补射由下一条射门事件独立登记。
    switch (e.kind) {
      case "goal":
        score[n]++;
        support[n] += 3;
        support[1 - n] -= t.htChoice === "pr" && t.managed !== n && e.minute > 45 ? 1 : 3;
        break;
      case "save":
        saves[n]++;
        break;
      case "shot":
      case "miss":
        missed[n]++;
        break;
      case "post":
        post[n]++;
        break;
      case "blocked":
        blocked[n]++;
        break;
      case "offside":
        offside[n]++;
        continue;
      case "foul":
        fouls[n]++;
        continue;
      case "corner":
        corners[n]++;
        continue;
      case "yellow":
        yellow[n]++;
        continue;
      case "red":
        red[n]++;
        support[n] -= 2;
        continue;
      default:
        continue;
    }
    chances[e.kind === "save" ? 1 - n : n] += e.xg ?? 0;
  }
  const target = score.map((goals, i) => goals + saves[1 - i]);
  const shots = target.map((onGoal, i) => onGoal + missed[i] + blocked[i] + post[i]);
  const fitness = t.teams.map((_, side) => {
    const xi = pitchPlayers(t, side, minute).filter(Boolean);
    const total = xi.reduce((sum, p) => {
      const value = broadcastFitness(t, side, p, minute);
      if (value < 74 && side === t.managed) warnings.push(p.name + " " + value + "%");
      return sum + value;
    }, 0);
    return Math.round(total / Math.max(1, xi.length));
  });
  // 旧档只记录全场期望值，继续按原有半场比例回放。新档拒绝提前展示未来的机会。
  const xg = t.steps ? chances : t.xg.map((v, i) => {
    if (minute <= 45) return t.htState ? t.htState.xg[i] * minute / 45 : v * minute / 90;
    const first = t.htState.xg[i];
    return first + (v - first) * (minute - 45) / (t.end - 45);
  });
  const penaltyWinner = t.events.find(e => e.minute <= minute && e.kind === "penalties");
  return {
    minute, score, shots, target, saves, changes, fitness, xg, warnings,
    blocked, post, offside, fouls, corners, yellow, red,
    support: support.map(n => clamp(n, 0, 100)), possession: [share, 100 - share],
    penaltyWinner: penaltyWinner && t.teams[penaltyWinner.side].id,
  };
}

// 计划换人、出场时长与伤退共用同一组人。红牌后不得补回第十一人。
function planSecondHalf(t: MatchTimeline) {
  for (const [side, team] of t.teams.entries()) {
    const protect = side === t.managed && t.htChoice === "protect" ? t.willingness.factor : 0;
    const random = NEWGEN.stream(t.seed + "/protection/" + side);
    const byKey = key => team.players.find(p => p.key === key);
    const red = t.events.find(e => e.side === side && e.kind === "red")?.player;
    for (const [i, [off, on]] of team.swaps.entries()) {
      if (off === red) continue;
      // 常规换人沿用原先七成出场时间。愿意保护时才提前，折中时只略提前。
      const minute = protect === 1 ? 50 + Math.floor(random() * 9) + i * 2
        : protect ? 60 + i : 63;
      t.events.push({
        minute, kind: "sub", side, player: off, incoming: on,
        text: byKey(on).name + " 换下 " + byKey(off).name,
      });
    }
    for (const player of team.players) {
      if (player.key === red) continue;
      const coming = t.events.find(e => e.side === side && e.incoming === player.key);
      const leaving = t.events.find(e => e.side === side && e.player === player.key && e.kind === "sub");
      const start = coming?.minute ?? 0;
      const end = leaving?.minute ?? 90;
      if (!coming && team.players.indexOf(player) >= team.starters) continue;
      if (player.roll >= player.risk * (end - start) / 90) continue;
      // 将同一次抽样映射到实际出场分钟。中场的保护指令只能消除尚未发生的伤退。
      const incident = t.events.find(e => e.side === side && e.player === player.key &&
        (e.kind === "miss" || e.kind === "mistake" || e.text.includes("神扑")));
      const onset = start + 1 + Math.floor(player.roll * 90 / player.risk);
      const minute = Math.max(onset, (incident?.minute ?? 0) + 1);
      const text = player.name + " 肌肉拉伤离场" +
        (leaving ? "，" + byKey(leaving.incoming).name + " 替补出场" : "");
      if (leaving) Object.assign(leaving, { minute, kind: "injury", text });
      else t.events.push({ minute, kind: "injury", side, player: player.key, text });
    }
  }
}

function placeGoal(t: MatchTimeline, side: number, minute: number, winner = false) {
  const roll = NEWGEN.stream(t.seed + "/goal/" + side + "/" + minute + "/" +
    t.events.filter(e => e.kind === "goal" && e.minute === minute).length);
  const team = t.teams[side];
  // 换人和伤退已经生效，进球与助攻都必须来自这一分钟仍在场的人。
  const active = pitchPlayers(t, side, minute).filter(Boolean);
  const outfield = active.filter(p => p.position !== "门将");
  const pool = outfield.length ? outfield : active;
  const pick = list => list[Math.floor(roll() * list.length)];
  const scorer = pick(pool);
  const method = winner ? (t.notes.some(note => note.includes("点球绝杀")) ? "点球" : "定位球")
    : pick(["反击", "定位球", "远射", "传中抢点", "禁区配合"]);
  const passer = method === "点球" ? undefined : pick(pool.filter(p => p !== scorer));
  const text = scorer.name + " " + method + (winner ? "绝杀" : "破门") +
    (passer ? " · " + passer.name + " 助攻" : "");
  t.events.push({
    minute, kind: "goal", side, player: scorer.key, assist: passer?.key, method, winner, text,
  });
  t.events.push({ minute, side, kind: "crowd", text: team.name + " 看台欢呼，包厢起立鼓掌" });
}

// 每名实际登场者只占一行。零封与历史馆共用口径，评分只由这场比赛的事件组成。
function matchPlayerStats(t: MatchTimeline, score: number[]) {
  const players = t.teams.map((team, side) => {
    const lines: Record<string, MatchPlayerStats> = {};
    const subs = new Set(t.events.filter(e => e.side === side && e.incoming).map(e => e.incoming));
    for (const [i, p] of team.players.entries()) {
      if (i >= team.starters && !subs.has(p.key)) continue;
      const minutes = broadcastMinutes(t, side, p.key, t.end);
      const defense = [0, 1].includes(historyPosition(p.position));
      const clean = Number(defense && !score[1 - side]);
      const rating = 6 + clean * 0.7 - (defense ? 0.2 * score[1 - side] : 0);
      lines[p.key] = { minutes, goals: 0, assists: 0, saves: 0, clean, rating };
    }
    return lines;
  });
  for (const e of t.events) {
    const line = players[e.side][e.player];
    if (!line) continue;
    if (e.kind === "goal") {
      line.goals++;
      line.rating += 1.1;
      if (e.assist) {
        const passer = players[e.side][e.assist];
        passer.assists++;
        passer.rating += 0.7;
      }
    } else if (e.kind === "save") {
      line.saves++;
      line.rating += e.penalty ? 0.9 : 0.2;
    } else if (e.kind === "red") line.rating -= 1.5;
    else if (e.kind === "yellow") line.rating -= 0.3;
    else if (e.kind === "mistake") line.rating -= 0.4;
  }
  for (const lines of players) {
    for (const line of Object.values(lines)) line.rating = round1(clamp(line.rating, 1, 10));
  }
  return players;
}

// 按加时结束时的阵型取门将，兼容门将离场后由场上队员补位的情况。
function shootoutTeam(t: MatchTimeline, side: number) {
  const lineup = pitchPlayers(t, side, t.end);
  const slots = pitchFormation(t.teams[side], lineup);
  const players = lineup.filter(Boolean);
  const keeper = lineup.find((p, i) => p && (slots?.[i]?.position ?? p.position) === "门将") ?? players[0];
  const outfield = players.filter(p => p !== keeper);
  // 优先安排能力和体能较好的主罚人。人数较多的一方从末位减员，双方门将都保留。
  const merit = (p: BroadcastPlayer) =>
    (p.ability ?? 70) + broadcastFitness(t, side, p, t.end) * 0.15;
  outfield.sort((a, b) => merit(b) - merit(a));
  return { keeper, outfield };
}

// 选人和画面共用资格名单，减员后不让已经排除的球员在中圈等候。
function shootoutLineups(t: MatchTimeline) {
  const teams = [shootoutTeam(t, 0), shootoutTeam(t, 1)];
  const fieldCount = Math.min(teams[0].outfield.length, teams[1].outfield.length);
  return teams.map(team => [...team.outfield.slice(0, fieldCount), team.keeper]);
}

function appendShootout(t: MatchTimeline, chance: number) {
  const takers = shootoutLineups(t);
  const roll = NEWGEN.stream("shootout/path/" + t.penaltyDraw);
  t.shootout = [];
  const outcome = playShootout(t.penaltyDraw, chance, (side, round, goal) => {
    // 每人都主罚过一次后才重新开始，突然死亡沿用首轮顺序。
    const player = takers[side][round % takers[side].length].key;
    const keeper = takers[1 - side].at(-1).key;
    const result = goal ? "goal" : roll() < 0.65 ? "save" : "miss";
    const direction = roll() < 0.5 ? 1 : -1;
    // 门宽 7.32 米。罚偏落在柱外，扑救落在手边，进球时门将可能判断错误或够不到。
    const lateral = result === "miss" ? 4.1 + roll() * 1.6 : 0.35 + roll() * 3.05;
    const y = 0.5 + direction * lateral / 68;
    const dive = result === "save" ? y
      : lateral > 2.35 && roll() < 0.35 ? 0.5 + direction * 0.012
      : 0.5 - direction * (0.022 + roll() * 0.024);
    t.shootout.push({ side, player, keeper, result, y, dive });
    const inset = result === "save" ? 0.01 : 0;
    // 不增加比赛分钟，也不生成进球或扑救统计事件。最后一脚结束后才发布胜负。
    t.steps.push({
      minute: t.end, kind: "shootout", side, player, target: keeper,
      x: side ? 0.105 : 0.895, y: 0.5, tx: side ? inset : 1 - inset, ty: y,
    });
  });
  t.events.push({
    minute: t.end, step: t.steps.length - 1, side: outcome.winner, kind: "penalties",
    text: "点球大战 " + outcome.pens.join("–") + "，" + t.teams[outcome.winner].name + " 取胜",
  });
  return outcome.winner;
}

function finalizeTimeline(t: MatchTimeline, gate: MatchdayContext) {
  t.events.sort((a, b) => a.minute - b.minute);
  // 重新评价淘汰赛时先移除原判定，避免主帅未采纳提醒时重复播报点球。
  t.events = t.events.filter(e => e.kind !== "penalties");
  if (t.shootout) {
    t.steps = t.steps.slice(0, -t.shootout.length);
    delete t.shootout;
  }
  const state = matchSnapshot(t, t.end);
  if (t.steps) t.xg = state.xg.slice();
  if (t.knockout && state.score[0] === state.score[1]) {
    const gap = t.teams[0].power.power - t.teams[1].power.power;
    const chance = shootoutChance(gap, t.teams[0].power.buffer, t.teams[1].power.buffer);
    let side: number;
    if (t.steps && (t.extra || t.straightToPens)) {
      side = appendShootout(t, chance);
    } else {
      // 旧存档没有加时记录或逐帧动作，保留原有的点球签，不给既有比赛补造进程。
      side = t.penaltyDraw < chance ? 0 : 1;
      t.events.push({ minute: t.end, side, kind: "penalties", text: t.teams[side].name + " 点球大战取胜" });
    }
    state.penaltyWinner = t.teams[side].id;
  }
  // 冻结票务归属和记忆素材，现金仍由统一票务账本在终场确认。
  const highlights = t.events.filter(e => ["goal", "red", "injury", "penalties", "var_check", "mistake"].includes(e.kind) ||
    (e.kind === "save" && e.text.includes("神扑"))).map(e =>
      e.kind === "penalties" ? e.text : minuteLabel(e.minute, e.added, t.extra) + " " + e.text);
  t.ftState = {
    ...state, gate, highlights,
    players: t.steps ? matchPlayerStats(t, state.score) : undefined,
    injuries: t.events.filter(e => e.kind === "injury"),
  };
}

function createMatchTimeline(s, sides, plans, meta, score, random, knockout, penaltyDraw, big, derby): MatchTimeline {
  const seed = [footballWorld(s).seed, worldTurn(s), meta.competition, meta.label,
    sides[0].id, sides[1].id].join("/");
  const managed = sides[0].active ? 0 : 1;
  const teams = sides.map((side, i) => broadcastTeam(s, side, plans[i], random));
  const focus = derby ? "德比" : meta.focus || (big ? "焦点战" : "");
  // 兼容旧调用签名，score 只提供赛前说明和节奏。比分、xG、补时由场上动作决定。
  const t: MatchTimeline = {
    seed, competition: meta.competition, label: meta.label, focus, managed, knockout, teams,
    straightToPens: knockout && meta.kind === "domestic_cup" && straightToPenalties(meta.competition, meta.round),
    notes: score.notes.slice(), tempo: score.tempo ?? 1,
    xg: [0, 0], penaltyDraw, steps: [], events: [], momentum: [], end: 90,
    boost: plans[managed].boost, willingness: coachWillingness(s.coach),
    htState: null, ftState: null, htChoice: null, response: "", settled: false,
  };
  runForwardMatch(t, false);
  finalizeTimeline(t, {
    compName: t.competition, compType: meta.kind, round: meta.round,
    clubId: s.clubId, opponentId: teams[1 - managed].id,
    venue: meta.neutral ? "neutral" : managed === 0 ? "home" : "away",
  });
  return t;
}

// 新档从上半场冻结状态续推，旧档没有动作序列，保留原有的半场分叉逻辑。
function branchTimeline(source: MatchTimeline, choice: IntervalChoice): MatchTimeline {
  if (source.steps) return forkForwardMatch(source, choice);
  const t = { ...source, htChoice: choice, events: source.events.slice() };
  const side = t.managed;
  t.response = "我会按原计划轮换，感谢你的信任。";
  if (choice === "pr") t.response = "看台交给你们，场上由我负责。";
  if (choice === "protect") {
    const factor = t.willingness.factor;
    t.response = factor === 1 ? "我会尽早换下负荷最高的主力。"
      : factor ? "我会看比赛走势，稍早一些换人。" : "我知道他们的情况，换人时机由我决定。";
    if (factor) {
      t.events = t.events.filter(e => e.kind !== "sub" && e.kind !== "injury" && e.kind !== "penalties");
      planSecondHalf(t);
      // 换下的球员不能再进球、助攻或染黄。
      const later = t.events.filter(e => e.minute > 45 && e.kind === "goal");
      t.events = t.events.filter(e => e.minute <= 45 || !["goal", "crowd"].includes(e.kind));
      for (const goal of later) placeGoal(t, goal.side, goal.minute, goal.winner);
      t.events = t.events.filter(e => e.kind !== "yellow" || e.minute <= 45 ||
        pitchPlayers(t, e.side, e.minute).some(p => p?.key === e.player));
      // 保留同分钟事件的原始顺序，包括上半场伤退与紧急换人。
      t.events = [
        ...source.events.filter(e => e.minute <= 45),
        ...t.events.filter(e => e.minute > 45),
      ];
    }
  }
  if (choice === "bonus") {
    t.response = "我会把赢球奖的消息带进更衣室。";
    const roll = NEWGEN.stream(t.seed + "/bonus");
    const factor = Math.exp(MATCH_GOAL_BETA * t.boost);
    t.xg = source.xg.map((x, i) => x * (1 + (i === side ? factor : 1 / factor)) / 2);
    t.events = t.events.filter(e => e.kind !== "penalties" && !(e.kind === "crowd" && e.minute > 45));
    const extra = t.teams[side].starters ? cupGoals(roll, t.xg[side] - source.xg[side]) : 0;
    t.events = t.events.filter(e => e.kind !== "goal" || e.side === side || e.minute <= 45 || roll() < 1 / factor);
    for (const goal of t.events.filter(e => e.kind === "goal" && e.minute > 45)) {
      t.events.push({ minute: goal.minute, side: goal.side, kind: "crowd", text: t.teams[goal.side].name + " 看台响起欢呼" });
    }
    for (let i = 0; i < extra; i++) placeGoal(t, side, 46 + Math.floor(roll() * 45));
    // 奖金有可能改变分差，仅在原补时球依然决定胜负时保留绝杀标识。
    const final = matchSnapshot(t, t.end);
    const decisive = t.events.find(e => e.winner);
    if (!decisive || final.score[decisive.side] - final.score[1 - decisive.side] !== 1) {
      t.notes = t.notes.filter(line => !line.includes("绝杀"));
      t.events = t.events.map(e => e.winner
        ? { ...e, winner: false, text: e.text.replace("绝杀", "破门") } : e);
    }
    t.momentum = source.momentum.slice();
    for (const e of source.events) {
      if (e.kind === "goal" && e.minute > 45) t.momentum[e.minute - 1] /= 2;
    }
    for (const e of t.events) {
      if (e.kind === "goal" && e.minute > 45) t.momentum[e.minute - 1] = e.side ? -100 : 100;
    }
  }
  if (choice === "bonus" || choice === "protect") finalizeTimeline(t, source.ftState.gate);
  if (choice === "pr") t.ftState = { ...source.ftState, ...matchSnapshot(t, t.end) };
  return t;
}

function matchScorers(t: MatchTimeline, side: number, managed: boolean) {
  const key = id => managed ? t.teams[side].players.find(p => p.key === id)?.pid : id;
  return t.events.filter(e => e.side === side && e.kind === "goal")
    .map(e => ({ goal: key(e.player), assist: e.assist ? key(e.assist) : undefined }));
}

function actualMatchSwaps(t: MatchTimeline, teamIndex: number, side) {
  // 只有实况中有明确替补上场的换人和伤退才能登记。红牌与未使用的预案均不算出场。
  const members = new Map<string, any>(side.roster.map(p => [worldPersonKey(p), p]));
  const swaps = new Map<any, any>();
  for (const e of t.events) {
    if (e.side === teamIndex && e.incoming && (e.kind === "sub" || e.kind === "injury")) {
      swaps.set(members.get(e.player), members.get(e.incoming));
    }
  }
  return swaps;
}

function restoreMatchPlan(side, team: BroadcastSide) {
  // 读档后球员是新对象，按开球时的稳定身份重绑，不能用当前排序重新排首发。
  const members = new Map<string, any>(side.roster.map(p => [worldPersonKey(p), p]));
  side.lineup = team.players.slice(0, team.starters).map(p => p.key);
  side.players = side.lineup.map(key => members.get(key));
  side.sel.xi = side.players;
  return {
    power: team.power, intensity: team.intensity, boost: 0,
    swaps: new Map<any, any>(),
  };
}

function commitTimeline(s, t: MatchTimeline) {
  const ft = t.ftState;
  const us = t.managed;
  const won = ft.penaltyWinner ? ft.penaltyWinner === s.clubId : ft.score[us] > ft.score[1 - us];
  recordSeasonLineup(s, t.teams[us]);
  // 出场、进球、助攻已由 recordFixture 记入赛季数据。这里仅补齐实际时间、零封和评分。
  if (ft.players) {
    for (const p of s.squad) {
      const line = ft.players[us][worldPersonKey(p)];
      if (!line) continue;
      p.stats.minutes = (p.stats.minutes ?? 0) + line.minutes;
      p.stats.clean = (p.stats.clean ?? 0) + line.clean;
      p.stats.saves = (p.stats.saves ?? 0) + line.saves;
      p.stats.lastRating = line.rating;
    }
  }
  if (t.htChoice === "bonus" && won) {
    s.cash = round1(s.cash - 1);
    s.ffpMargin = round1(s.ffpMargin - 1);
    recordLedger(s, "中场承诺赢球奖 · " + t.label, -1);
  }
  if (t.htChoice === "quiet" && s.coach) {
    s.coach.relation = clamp(round1(s.coach.relation + 0.1), 0, 100);
  }
  const decision = { quiet: "信任主帅", bonus: "承诺赢球奖", pr: "稳住看台", protect: "提醒保护球员" };
  const score = t.teams[0].name + " " + ft.score.join("–") + " " + t.teams[1].name;
  // 联赛和杯赛都在票款入账后到这里，仅按本赛季、本轮与双方身份读取已结票据。
  const club = footballWorld(s).clubs[s.clubId];
  const gate = ft.gate;
  const receipt: MatchdayTicketLedger = club.operations?.ticketLedger?.find(bill =>
    bill.season === worldSeason(s) && bill.compType === gate.compType &&
    bill.round === gate.round && bill.compName === gate.compName &&
    bill.opponentId === gate.opponentId && bill.venue === gate.venue);
  const summary = [t.competition, t.label, score, "中场 · " + decision[t.htChoice], ...ft.highlights];
  for (const e of t.events) {
    if (e.kind === "sub" && e.side === us) summary.push(e.minute + "′ " + e.text);
  }
  if (receipt) {
    summary.push("门票确认 €" + receipt.recognizedIncome + "M，现金净额 €" + receipt.cashReceived + "M");
  }
  const memory = remember(s, summary.join(" · "), null, "比赛");
  ft.settlement = {
    ticket: receipt && {
      recognizedIncome: receipt.recognizedIncome,
      cashReceived: receipt.cashReceived,
      seasonRecognized: receipt.seasonRecognized,
      attendance: receipt.attendance,
      ownerShare: receipt.ownerShare,
    },
    support: fanSupport(s),
    streak: club.form.wins - club.form.losses,
    memoryId: memory.id,
    decision: decision[t.htChoice],
  };
  t.settled = true;
  if (s.director.replayTurn !== worldTurn(s)) {
    s.director.replayTurn = worldTurn(s);
    s.director.replays = [];
  }
  s.director.replays.push(t);
  if (s.liveMatch) {
    s.liveMatch.phase = "settled";
    delete s.liveMatch;
  }
}

// 每次操作都校对场次。旧计时器、重复点击、回放与上一场的异步回调不能推进下一场。
function stepBroadcast(s, seed: string, minute: number) {
  const live: MatchBroadcast = s.liveMatch;
  if (!live || live.timeline.seed !== seed || live.timeline.settled) return false;
  const t = live.timeline;
  if (live.phase === "halftime" || live.phase === "full_time") return false;
  live.minute = clamp(Math.floor(minute), live.minute, t.htChoice ? t.end : 45);
  live.phase = live.minute === t.end ? "full_time" : live.minute === 45 && !t.htChoice
    ? "halftime" : t.htChoice ? "second_half" : "first_half";
  return true;
}

function chooseInterval(s, seed: string, choice: IntervalChoice) {
  const live: MatchBroadcast = s.liveMatch;
  if (live?.timeline.seed !== seed || live.phase !== "halftime" || live.timeline.htChoice ||
      !["bonus", "quiet", "pr", "protect"].includes(choice)) return false;
  if (choice === "bonus" && usableCash(s) < 1) return false;
  live.timeline = branchTimeline(live.timeline, choice);
  live.phase = "second_half";
  live.paused = false;
  return true;
}

function closeBroadcast(s, seed: string, skip = false, skipDay = false) {
  const live: MatchBroadcast = s.liveMatch;
  if (!live || live.timeline.seed !== seed || live.timeline.settled) return { ok: false };
  if (skip) {
    if (!live.timeline.htChoice) {
      stepBroadcast(s, seed, 45);
      chooseInterval(s, seed, "quiet");
    }
    stepBroadcast(s, seed, live.timeline.end);
  }
  if (live.phase !== "full_time") return { ok: false };
  const day = s.matchDay;
  if (skipDay) day.mode = "skip";
  continueMatchDay(s);
  if (s.liveMatch) return { ok: true };
  delete s.matchDay;
  return finishRoundAdvance(s, day.prevTrust, day.prevPower);
}
