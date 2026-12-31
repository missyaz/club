// 比赛内核只存普通数据。存档不依赖 DOM、Map、球员对象引用或渲染时钟。
type ViewingMode = "focus" | "all" | "skip";
type IntervalChoice = "bonus" | "protect" | "pr" | "quiet";
type MatchPhase = "idle" | "first_half" | "halftime" | "second_half" | "full_time" | "settled";
type MatchEventKind = "goal" | "red" | "yellow" | "save" | "miss" | "injury" | "sub" |
  "mistake" | "crowd" | "shot" | "penalties";
interface MatchEvent {
  minute: number;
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
  fitness: number;
  drain: number;
  risk: number;
  roll: number;
}
interface BroadcastSide {
  id: string;
  name: string;
  formation?: string;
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
  fitness: number[];
  changes: number[];
  support: number[];
  xg: number[];
  warnings: string[];
  penaltyWinner?: string;
}
interface MatchTimeline {
  seed: string;
  competition: string;
  label: string;
  focus: string;
  managed: number;
  knockout: boolean;
  teams: BroadcastSide[];
  notes: string[];
  events: MatchEvent[];
  momentum: number[];
  end: number;
  xg: number[];
  htState: MatchSnapshot;
  ftState: MatchSnapshot & {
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
      drain: fixtureLoad(p, side.tactic, plan.intensity) * side.loadMult,
      risk: strainRisk(p, medical) * plan.intensity * side.injuryMult,
      roll: rolls.get(p) ?? 1,
    };
  });
  return {
    id: side.id, name: side.active ? s.clubName : historyName(side.id),
    formation: side.sel.formation?.code,
    tactic: side.tactic, power: plan.power, intensity: plan.intensity,
    players, starters: side.players.length, swaps, support: side.support,
    injuryLength: medical >= 4 ? 1 : 2,
  };
}

function pitchPlayers(t: MatchTimeline, side: number, minute: number) {
  const team = t.teams[side];
  const lineup = team.players.slice(0, team.starters);
  for (const e of t.events) {
    if (e.side !== side || e.minute > minute || !["sub", "red", "injury"].includes(e.kind)) continue;
    const slot = lineup.findIndex(p => p?.key === e.player);
    if (slot >= 0) lineup[slot] = team.players.find(p => p.key === e.incoming);
  }
  return lineup;
}

function broadcastMinutes(t: MatchTimeline, side: number, key: string, minute: number) {
  const on = t.events.find(e => e.side === side && e.incoming === key);
  const off = t.events.find(e => e.side === side && e.player === key &&
    (e.kind === "sub" || e.kind === "red" || e.kind === "injury"));
  return Math.max(0, Math.min(minute, off?.minute ?? 90) - (on?.minute ?? 0));
}

function broadcastFitness(t: MatchTimeline, side: number, p: BroadcastPlayer, minute: number) {
  return Math.max(0, Math.round(p.fitness - p.drain * broadcastMinutes(t, side, p.key, minute) / 90));
}

// 时间快照只读已发生的事件。射正恒等于进球与对方扑救之和。
function matchSnapshot(t: MatchTimeline, minute: number): MatchSnapshot {
  const score = [0, 0];
  const shots = [0, 0];
  const saves = [0, 0];
  const changes = [0, 0];
  const support = t.teams.map(team => team.support);
  const warnings = [];
  let home = 0;
  for (let i = 0; i < minute; i++) home += Number(t.momentum[i] > 0);
  const share = minute ? Math.round(home / minute * 100) : 50;
  for (const e of t.events) {
    if (e.minute > minute) continue;
    const n = e.side;
    if (e.kind === "goal") {
      score[n]++;
      support[n] += 3;
      support[1 - n] -= t.htChoice === "pr" && t.managed !== n && e.minute > 45 ? 1 : 3;
    }
    if (e.kind === "goal" || e.kind === "shot" || e.kind === "miss") shots[n]++;
    if (e.kind === "save") {
      saves[n]++;
      shots[1 - n]++;
    }
    if (e.incoming) changes[n]++;
    if (e.kind === "red") support[n] -= 2;
  }
  const fitness = t.teams.map((_, side) => {
    const xi = pitchPlayers(t, side, minute).filter(Boolean);
    const total = xi.reduce((sum, p) => {
      const value = broadcastFitness(t, side, p, minute);
      if (value < 74 && side === t.managed) warnings.push(p.name + " " + value + "%");
      return sum + value;
    }, 0);
    return Math.round(total / Math.max(1, xi.length));
  });
  const xg = t.xg.map((v, i) => {
    // 半场选择不会改写上半场已经播出的预期进球。
    if (minute <= 45) return t.htState ? t.htState.xg[i] * minute / 45 : v * minute / 90;
    const first = t.htState.xg[i];
    return first + (v - first) * (minute - 45) / (t.end - 45);
  });
  const penaltyWinner = t.events.find(e => e.minute <= minute && e.kind === "penalties");
  return {
    minute, score, shots, saves, changes, fitness, xg, warnings,
    target: [score[0] + saves[1], score[1] + saves[0]],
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

function finalizeTimeline(t: MatchTimeline, gate: MatchdayContext) {
  t.events.sort((a, b) => a.minute - b.minute);
  // 重新评价淘汰赛时先移除原判定，避免主帅未采纳提醒时重复播报点球。
  t.events = t.events.filter(e => e.kind !== "penalties");
  const state = matchSnapshot(t, t.end);
  if (t.knockout && state.score[0] === state.score[1]) {
    const gap = t.teams[0].power.power - t.teams[1].power.power;
    const side = t.penaltyDraw < 0.5 + clamp(gap / 250, -0.1, 0.1) ? 0 : 1;
    t.events.push({ minute: t.end, side, kind: "penalties", text: t.teams[side].name + " 点球大战取胜" });
    state.penaltyWinner = t.teams[side].id;
  }
  // 冻结票务归属和记忆素材，现金仍由统一票务账本在终场确认。
  const highlights = t.events.filter(e => ["goal", "red", "injury", "penalties"].includes(e.kind) ||
    (e.kind === "save" && e.text.includes("神扑"))).map(e => e.minute + "′ " + e.text);
  t.ftState = {
    ...state, gate, highlights,
    injuries: t.events.filter(e => e.kind === "injury"),
  };
}

function createMatchTimeline(s, sides, plans, meta, score, random, knockout, penaltyDraw, big, derby): MatchTimeline {
  const seed = [footballWorld(s).seed, worldTurn(s), meta.competition, meta.label,
    sides[0].id, sides[1].id].join("/");
  const roll = NEWGEN.stream(seed + "/timeline");
  const managed = sides[0].active ? 0 : 1;
  const teams = sides.map((side, i) => broadcastTeam(s, side, plans[i], random));
  const end = 92 + Math.floor(roll() * 5);
  const focus = derby ? "德比" : meta.focus || (big ? "焦点战" : "");
  const t: MatchTimeline = {
    seed, competition: meta.competition, label: meta.label, focus, managed, knockout, teams, end,
    notes: [...score.notes], xg: score.xg.slice(), penaltyDraw, events: [], momentum: [],
    boost: plans[managed].boost, willingness: coachWillingness(s.coach),
    htState: null, ftState: null, htChoice: null, response: "", settled: false,
  };
  const share = clamp(0.5 + (teams[0].power.power - teams[1].power.power) / 160, 0.29, 0.71);
  for (let minute = 1; minute <= end; minute++) {
    const side = roll() < share ? 0 : 1;
    t.momentum.push((side ? -1 : 1) * (12 + Math.floor(roll() * 64)));
    const team = teams[side];
    if (roll() < 0.13) {
      t.events.push({ minute, side, kind: "shot", text: team.name + " 尝试射门，皮球偏出" });
    } else if (roll() < 0.065 && teams[1 - side].players.some(p => p.position === "门将")) {
      t.events.push({ minute, side: 1 - side, kind: "save", text: teams[1 - side].name + " 门将稳稳将球抱住" });
    }
  }
  for (const note of score.notes) {
    const side = note.startsWith("主队") ? 0 : 1;
    const kind = note.includes("红牌") ? "red" : note.includes("神扑") ? "save"
      : note.includes("失误") ? "mistake" : note.includes("失准") ? "miss" : null;
    if (!kind) continue;
    const team = teams[side];
    const targets = team.players.slice(0, team.starters).filter(p =>
      kind === "save" ? p.position === "门将" : p.position !== "门将" &&
        !team.swaps.some(pair => pair[0] === p.key));
    const actor = targets[Math.floor(roll() * targets.length)];
    const minute = 7 + Math.floor(roll() * 38);
    t.events.push({
      minute, kind, side, player: actor?.key,
      text: (actor ? actor.name + " · " : "") + note,
    });
  }
  planSecondHalf(t);
  // 只有仍在场的门将能完成扑救。常规扑救与关键神扑共用真实球员身份。
  t.events = t.events.filter(e => {
    if (e.kind !== "save" || e.player) return true;
    const keeper = pitchPlayers(t, e.side, e.minute).find(p => p?.position === "门将");
    if (!keeper) return false;
    e.player = keeper.key;
    e.text = keeper.name + " 稳稳将球抱住";
    return true;
  });
  for (const [side, n] of [score.hg, score.ag].entries()) {
    const used = new Set();
    for (let i = 0; i < 1 + Math.floor(roll() * 3); i++) {
      const minute = 4 + Math.floor(roll() * 85);
      const pool = pitchPlayers(t, side, minute).filter(p => p && p.position !== "门将" &&
        !used.has(p.key) && !t.events.some(e => e.kind === "red" && e.player === p.key));
      const p = pool[Math.floor(roll() * pool.length)];
      if (!p) continue;
      used.add(p.key);
      t.events.push({ minute, side, kind: "yellow", player: p.key, text: p.name + " 战术犯规染黄" });
    }
    const late = score.notes.some(note => note.startsWith(side ? "客队" : "主队") && note.includes("绝杀"));
    for (let i = 0; i < n; i++) {
      const winner = late && i === n - 1;
      placeGoal(t, side, winner ? end - 1 : 1 + Math.floor(roll() * 90), winner);
    }
  }
  for (const e of t.events) {
    if (e.kind === "goal" || e.kind === "save" || e.kind === "shot") {
      t.momentum[e.minute - 1] = (e.side === Number(e.kind === "save") ? 1 : -1) *
        (e.kind === "goal" ? 100 : 83);
    }
  }
  t.htState = matchSnapshot(t, 45);
  finalizeTimeline(t, {
    compName: t.competition, compType: meta.kind, round: meta.round,
    clubId: s.clubId, opponentId: teams[1 - managed].id,
    venue: meta.neutral ? "neutral" : managed === 0 ? "home" : "away",
  });
  return t;
}

// 半场只能替换后半段。奖金沿用同一批机会，以泊松增量和稀释计算额外攻势。
function branchTimeline(source: MatchTimeline, choice: IntervalChoice): MatchTimeline {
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
    .map(e => ({ goal: key(e.player), assist: key(e.assist) }));
}

function restoreMatchPlan(side, team: BroadcastSide) {
  // 读档后球员是新对象，按开球时的稳定身份重绑，不能用当前排序重新排首发。
  const members = new Map<string, any>(side.roster.map(p => [worldPersonKey(p), p]));
  side.lineup = team.players.slice(0, team.starters).map(p => p.key);
  side.players = side.lineup.map(key => members.get(key));
  side.sel.xi = side.players;
  return {
    power: team.power, intensity: team.intensity, boost: 0,
    swaps: new Map<any, any>(team.swaps.map(([off, on]) => [members.get(off), members.get(on)])),
  };
}

function commitTimeline(s, t: MatchTimeline) {
  const ft = t.ftState;
  const us = t.managed;
  const won = ft.penaltyWinner ? ft.penaltyWinner === s.clubId : ft.score[us] > ft.score[1 - us];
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
