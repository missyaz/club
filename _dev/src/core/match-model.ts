// 俱乐部持有近期赛果，跨任期保留。赛季开始时重置短期状态。
interface ClubForm {
  wins: number;
  losses: number;
  shock: number;
  heat: number;
  bounce: number;
  settling: number;
  fatigue: number;
  lastCup?: number;
  lastLeague?: number;
  lastUpset?: string;
  upsetTurn?: number;
  highlight?: { turn: number; detail: string; weight: number };
  coachChange?: number;
}

function freshClubForm(): ClubForm {
  return { wins: 0, losses: 0, shock: 0, heat: 0, bounce: 0, settling: 0, fatigue: 0 };
}

interface PowerSide {
  xiBase: number;
  benchBonus: number;
  coachAbility: number;
  posPenalty: number;
  fit: number;
  tactic: string;
  locker: number;
  support: number;
  wear: number;
  form: ClubForm;
  resilience: number;
  honors?: ReturnType<typeof teamHonorEffects>;
}

interface PowerSituation {
  critical?: boolean;
  home?: boolean;
  neutral?: boolean;
  opponentTactic?: string;
  targeted?: number;
  motivation?: number;
  points?: number;
}

function matchFitness(p): number {
  const fitness = p.fitness ?? 100;
  const sharp = p.sharpness ?? 100;
  const legs = fitness >= 85 ? 1 : fitness >= 70 ? 0.96 : fitness >= 55 ? 0.9 : 0.82;
  return legs * (sharp < 55 ? 0.94 : sharp < 75 ? 0.97 : 1);
}

function momentumRate(form: ClubForm, resilience: number) {
  const { wins, losses, shock, bounce } = form;
  const good = wins >= 5 ? 0.022 : wins >= 3 ? 0.015 : wins === 2 ? 0.008 : 0;
  const bad = losses >= 4 ? 0.035 : losses === 3 ? 0.025 : losses === 2 ? 0.015 : 0;
  return good + Math.max(0, shock) + (Math.min(0, shock) - bad) * resilience +
    (bounce > 0 ? 0.015 : 0);
}

function tacticalEdge(ours: string, theirs: string) {
  const counters = {
    传控渗透: "铁桶防反",
    铁桶防反: "边路冲击",
    边路冲击: "高位逼抢",
    高位逼抢: "铁桶防反",
  };
  if (!ours || !theirs) return 0;
  if (counters[theirs] === ours) return 0.025;
  return counters[ours] === theirs ? -0.025 : 0;
}

// 先限制单项，再对软修正总和做边际递减。伤停、空缺和体能不能被软下限抹掉。
function computeSidePower(side: PowerSide, match: PowerSituation = {}) {
  const basePower = Math.max(0, side.xiBase + side.benchBonus + side.coachAbility * 0.85);
  const tactics = clamp((side.fit - 0.5) * 0.1 +
    tacticalEdge(side.tactic, match.opponentTactic), -0.06, 0.04);
  const morale = clamp((side.locker - 65) / 1000, -0.05, 0.03);
  const venue = match.home && !match.neutral ? fanBand(side.support).home : 0;
  // 逆风或关键战才调用冠军经验。只降低负向动量损失，不直接给基础战力加分。
  const pressure = match.critical || side.form.shock < 0 || side.form.losses >= 2;
  const buffer = pressure ? side.honors?.buffer ?? 0 : 0;
  const momentum = clamp(momentumRate(side.form, side.resilience - buffer) -
    (match.targeted ?? 0), -0.045, 0.035);
  const motivation = clamp((match.motivation ?? 0) + (side.honors?.motivation ?? 0) -
    Math.min(0.03, side.form.settling * 0.012), -0.03, 0.025);
  const points = clamp(match.points ?? 0, -2.5, 2.5);
  const raw = tactics + morale + venue + momentum + motivation + points / Math.max(1, basePower);
  const reduced = raw > 0.05 ? (raw + 0.05) / 2 : raw < -0.06 ? (raw - 0.06) / 2 : raw;
  const softRate = clamp(reduced, -0.1, 0.08);
  const softPower = basePower * (1 + softRate);
  const physical = basePower * clamp(side.wear, 0, 0.12);
  const posPenalty = clamp(side.posPenalty, -10, 0);
  const power = Math.max(0, softPower - physical + posPenalty);
  return {
    basePower, softRate, softPower, tactics, morale, venue, momentum, motivation, buffer,
    points, physical, posPenalty, power: round1(power), nearLimit: softRate >= 0.07,
  };
}

// 战力差按本队视角取正负，不对强弱差或弱队进球期望做截断。
const MATCH_GOAL_MEAN = 1.32;
// 放大战力差对期望进球的影响，平局基线和弱队的进球长尾保持不变。
const MATCH_GOAL_BETA = 0.042;
function expectedGoals(gap: number, tempo = 1): [number, number] {
  const factor = Math.exp(MATCH_GOAL_BETA * gap);
  const mean = MATCH_GOAL_MEAN * tempo;
  return [mean * factor, mean / factor];
}

interface IncidentSide {
  gkAbility: number;
  sharpness: number;
  wear: number;
  locker: number;
  resilience: number;
}

const neutralIncidentSide: IncidentSide = {
  gkAbility: 70,
  sharpness: 100,
  wear: 0,
  locker: 68,
  resilience: 1,
};

// 单队在一场比赛中的事件概率。门将空缺时不可能触发神扑。
function incidentRates(side: IncidentSide, intensity: number) {
  const fatigue = clamp(side.wear / 0.12, 0, 1);
  const morale = Math.max(0, (50 - side.locker) / 50);
  const inexperience = Math.max(0, side.resilience - 1);
  const stress = 1 + 0.6 * fatigue + 0.5 * morale + inexperience + Math.max(0, intensity - 1);
  return {
    red: 0.045 * stress,
    mistake: 0.015 * stress,
    keeper: 0.035 * (side.gkAbility / 70) ** 3,
    misfire: 0.035 * (1 + fatigue + (100 - side.sharpness) / 100),
    composure: 1 + (1 - side.resilience) * 0.4,
  };
}

// 两队的事件共用一次互斥抽样，绝杀独立抽样。所有随机数来自赛程的存档种子。
function simulateScore(
  gap: number,
  random: () => number,
  knockout = false,
  canHomeScore = true,
  canAwayScore = true,
  home: IncidentSide = neutralIncidentSide,
  away: IncidentSide = neutralIncidentSide,
  tempo = 1,
  intensity = knockout ? 1.16 : 1,
) {
  const goals = expectedGoals(gap, tempo);
  const notes: string[] = [];
  const rates = [incidentRates(home, intensity), incidentRates(away, intensity)];
  const labels = ["主队", "客队"];
  let roll = random();
  for (let i = 0; i < 2; i++) {
    const rate = rates[i];
    const label = labels[i];
    if ((roll -= rate.red) < 0) {
      goals[i] *= 0.66;
      goals[1 - i] *= 1.32;
      notes.push(label + "拼抢犯规吃到红牌，少一人作战");
    } else if ((roll -= rate.mistake) < 0) {
      goals[1 - i] *= 1.55;
      notes.push(label + "后场传球失误，送给对方单刀机会");
    } else if ((roll -= rate.keeper) < 0) {
      goals[1 - i] *= 0.6;
      notes.push(label + "门将连续神扑，化解禁区险情");
    } else if ((roll -= rate.misfire) < 0) {
      goals[i] *= 0.67;
      notes.push(label + "锋线临门失准，错失良机");
    } else {
      continue;
    }
    break;
  }
  const score = [
    canHomeScore ? cupGoals(random, goals[0]) : 0,
    canAwayScore ? cupGoals(random, goals[1]) : 0,
  ];
  if (score[0] === score[1] && random() < 0.07) {
    const left = canHomeScore ? rates[0].composure : 0;
    const right = canAwayScore ? rates[1].composure : 0;
    if (left + right > 0) {
      const side = random() * (left + right) < left ? 0 : 1;
      score[side]++;
      const why = rates[side].composure > 1 ? "老将稳住局面，" : "";
      notes.push(labels[side] + why + (random() < 0.5 ? "补时点球绝杀" : "终场前定位球绝杀"));
    }
  }
  return { hg: score[0], ag: score[1], notes, xg: goals };
}

function breakLosingStreak(s, id = s.clubId, changeCoach = false) {
  const club = worldClub(s, id);
  const form: ClubForm = club.form ??= freshClubForm();
  form.losses = 0;
  form.shock = Math.max(0, form.shock);
  if (operationsActive(s, id)) s.streak.lossStreak = 0;
  if (changeCoach) {
    form.bounce = 2;
    form.coachChange = worldTurn(s);
    form.settling = 2;
  }
}

// 点球大战与转播分支共用一条判定。双方冠军经验相同会抵消，旧录像缺少缓冲则沿用原概率。
function shootoutChance(gap: number, homeBuffer = 0, awayBuffer = 0) {
  return 0.5 + clamp(gap / 250, -0.1, 0.1) + 0.4 * (homeBuffer - awayBuffer);
}

// 直播和后台按相同顺序逐球决胜。名单、球路等表现层数据不消耗判定用的随机数。
function playShootout(
  penaltyDraw: number,
  chance: number,
  record?: (side: number, round: number, goal: boolean) => void,
) {
  const roll = NEWGEN.stream("shootout/" + penaltyDraw);
  const first = roll() < 0.5 ? 0 : 1;
  const pens = [0, 0];
  const taken = [0, 0];
  // 以单球 76% 为基准。双方每球命中率各偏移约 2.8 个百分点，整场胜率约偏移 10 个百分点。
  const edge = (chance - 0.5) * 0.28;
  for (let i = 0; ; i++) {
    const side = (first + i) % 2;
    const goal = roll() < 0.76 + (side ? -edge : edge);
    record?.(side, taken[side], goal);
    taken[side]++;
    if (goal) pens[side]++;
    if (i < 10) {
      // 前五轮每一脚后检查剩余罚球数，任何一方无力追平就立即结束。
      if (pens[0] > pens[1] + 5 - taken[1] || pens[1] > pens[0] + 5 - taken[0]) break;
    } else if (taken[0] === taken[1] && pens[0] !== pens[1]) {
      // 突然死亡必须让后罚队也完成本轮。
      break;
    }
  }
  return { pens, winner: pens[0] > pens[1] ? 0 : 1 };
}

// 游戏国内杯统一六轮，按资格轮、32 强、16 强、8 强、半决赛、决赛映射各杯的决胜规则。
// round 从 1 开始，与赛季日历的赛段编号无关。
function straightToPenalties(competition: string, round: number) {
  if (competition === "法国杯") return round < 6;
  if (competition === "意大利杯") return round < 5;
  if (competition === "足协杯") return round < 3;
  return false;
}

// 只在淘汰赛打平时调用。沿用原本的一次抽签派生两条流，加时和点球不挤占下一场的随机数。
function knockoutTiebreak(
  penaltyDraw: number,
  gap: number,
  regulationXg: number[],
  homeBuffer = 0,
  awayBuffer = 0,
): { extra: number[]; pens?: number[]; winner: number } {
  const roll = NEWGEN.stream("extra/" + penaltyDraw);
  const extra = regulationXg.map(xg => cupGoals(roll, xg / 3));
  if (extra[0] !== extra[1]) {
    return { extra, winner: extra[0] > extra[1] ? 0 : 1 };
  }
  const chance = shootoutChance(gap, homeBuffer, awayBuffer);
  return { extra, ...playShootout(penaltyDraw, chance) };
}

// 单场动量只传给下一场。热情会回落，售卖青训、调价等长期支持度变化单独保留。
function recordMatchForm(s, side, difference: number, home: boolean, big: boolean, cup: boolean, timeline?: MatchTimeline) {
  const beforeMood = side.active ? fanMoodMeta(s) : null;
  const form: ClubForm = side.form;
  form.wins = difference > 0 ? form.wins + 1 : 0;
  form.losses = difference < 0 ? form.losses + 1 : 0;
  // 后台联赛会跨轮复用同一套首发，连胜状态变化时同步重算动力。
  if (side.honors) side.honors.motivation = honorMotivation(side.honors.saturated, form.wins);
  form.bounce = Math.max(0, form.bounce - 1);
  form.settling = Math.max(0, form.settling - 1);
  form.shock = difference >= 3 ? (big ? 0.018 : 0.012)
    : difference <= -3 ? (home || big ? -0.022 : -0.015) : 0;
  form.heat = clamp(Math.trunc(form.heat * 0.6) + Math.sign(difference) *
    (Math.abs(difference) >= 3 ? 8 : 2), -15, 15);
  if (cup) form.lastCup = worldTurn(s);
  else form.lastLeague = worldTurn(s);
  if (!side.club) return;
  const active = side.active;
  const account = active ? s.director : side.club;
  const trend = form.wins >= 3 ? 1 : form.losses >= 3 ? -2 : 0;
  const margin = Math.abs(difference) >= 3 ? Math.sign(difference) * 2 : 0;
  const shield = active && timeline?.htChoice === "pr" && difference < 0;
  const demanding = side.honors?.defending || side.honors?.elite;
  const crisis = demanding && (form.losses === 2 || form.losses === 4);
  const loss = trend + margin - (crisis ? 1 : 0);
  if (shield) form.heat = Math.max(form.heat, -2);
  account.fans = clamp((account.fans ?? 60) + (shield ? Math.ceil(loss / 2) : loss), 0, 100);
  if (active) {
    if (crisis) {
      s.trust = clamp(s.trust - 1, 0, 100);
      pushFanComment(s, "@北看台", "高期待下遭遇连败，董事会要求尽快止跌。", "dunk", "连败问责");
    }
    if (difference <= -3) {
      s.trust = clamp(s.trust - (home ? 2 : 1), 0, 100);
      s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
      pushFanComment(s, "@北看台", "惨败后看台响起嘘声，董事会要求解释。", "dunk", "赛后问责");
    }
    s.streak.lossStreak = form.losses;
    s.streak.unbeaten = difference < 0 ? 0 : s.streak.unbeaten + 1;
    const reason = (cup ? "杯赛" : "联赛") + (difference > 0 ? "取胜" : difference < 0 ? "失利" : "战平");
    recordFanBandChange(s, beforeMood, reason);
  } else {
    side.club.locker = clamp(side.locker + Math.sign(difference) * (Math.abs(difference) >= 3 ? 3 : 1), 20, 95);
    side.locker = side.club.locker;
  }
}

// 先冻结同轮积分形势，再逐场结算，避免赛程数组顺序左右战意。
function leaguePressure(s, league: string) {
  const rows = domesticTable(s, league);
  const result = new Map<string, { motivation: number; targeted: number }>();
  const safe = safeLeagueRank(rows.length) - 1;
  const qualifying = isSecondTier(league) ? 2 : EURO_PLACES[league] ?? 3;
  for (const row of rows) {
    const chased = row.p >= 4 && row.rank === 1;
    const club = clubHonorProfile(s, row.clubId, league);
    const targeted = honorTargeted(club.defending, club.elite, chased, club.titleRun);
    let motivation = 0;
    if (s.round >= 9 && row.p) {
      const titleRace = rows[0].pts - row.pts <= 6;
      const battle = Math.abs(row.pts - rows[safe].pts) <= 6;
      const europe = Math.abs(row.pts - rows[qualifying - 1].pts) <= 4;
      motivation = titleRace || battle ? 0.025 : europe ? 0.015 : -0.008;
    }
    result.set(row.clubId, { motivation, targeted });
  }
  return result;
}

function playFixture(s, home, away, random, cup?: CupBracket, pressure = new Map(),
  meta?: { competition: string; label: string; focus: string; round: number;
    kind: MatchdayContext["compType"]; neutral?: boolean }) {
  const stage = cup?.rounds.length;
  const neutral = stage === 5;
  const domestic = cup?.kind === "domestic_cup";
  const knockout = !!cup && (domestic || stage >= 2);
  const derby = derbyGroups.some((g) => g.includes(home.id) && g.includes(away.id));
  const marquee = [home, away].every((side) => side.club?.reputation >= 8000);
  const big = derby || marquee || (knockout && (!domestic || stage >= 4));
  const grassRoots = domestic && !neutral && isSecondTier(home.league) && !isSecondTier(away.league);
  let tempo = 1;
  const incidents: string[] = [];
  function evaluate(side, opp, isHome: boolean) {
    const context = pressure.get(side.id);
    const urgent = context?.motivation > 0;
    const giantKiller = isHome && grassRoots;
    const push = derby || giantKiller || urgent;
    let motivation = push ? Math.max(0.02, context?.motivation ?? 0) : context?.motivation ?? 0;
    const gap = side.power - opp.power;
    if (gap > 10 && side.form.wins >= 3 && random() < 0.135) {
      motivation -= 0.03;
      incidents.push((isHome ? "主队" : "客队") + "连胜后轻敌松懈");
    }
    if ((gap < -12 || giantKiller) && random() < (isHome && !neutral ? 0.4 : 0.25)) {
      // 密集防守会同时减少双方机会，不改写场上战力差。
      tempo = 0.85;
      incidents.push((isHome ? "主队" : "客队") + "收缩防线打反击，双方进攻节奏放缓");
    }
    if (big) motivation += (1 - side.resilience) * 0.012;
    const situation = {
      home: isHome, neutral, motivation, targeted: context?.targeted,
      critical: big || urgent || knockout,
      points: side.active ? side.points : backgroundPreparation(s, side, big || push),
      opponentTactic: opp.tactic,
    };
    const power = computeSidePower(side, situation);
    // 奖金只取得双层封顶后仍有的增量，不向最终比分直接加球。
    const boost = side.active ? computeSidePower(side, {
      ...situation, points: situation.points + 1.25,
    }).power - power.power : 0;
    const intensity = (big ? 1.16 : domestic && stage <= 2 ? 0.9 : 1) * (push ? 1.15 : 1);
    return { power, intensity, swaps: automaticSubs(side), boost };
  }
  // 挂起比赛已在开球时冻结，恢复只重新绑定球员对象，不重抽比分或伤停。
  const saved: MatchTimeline = meta && s.liveMatch?.timeline;
  const left = saved ? restoreMatchPlan(home, saved.teams[0]) : evaluate(home, away, true);
  const right = saved ? restoreMatchPlan(away, saved.teams[1]) : evaluate(away, home, false);
  const gap = left.power.power - right.power.power;
  // 仅本场的绝杀与点球使用抗压修正，避免写回球队造成跨场累积。
  const incidentSide = (side, bonus: number) => bonus
    ? { ...side, resilience: side.resilience - bonus }
    : side;
  // 有时间轴的比赛由场上动作产出比分，后台比赛才走简化抽样。
  const score = meta ? null : simulateScore(
    gap, random, knockout, !!home.players.length, !!away.players.length,
    incidentSide(home, left.power.buffer), incidentSide(away, right.power.buffer),
    tempo, Math.max(left.intensity, right.intensity),
  );
  // 直播的点球签单独冻结，不依赖常规时间比分，半场分叉也能复用。
  const penaltyDraw = saved ? saved.penaltyDraw
    : meta ? worldRandom(s, "penalties/" + meta.competition + meta.label + home.id + away.id)()
    : knockout && score.hg === score.ag ? random() : 0;
  let tiebreak: { winner: number; pens?: number[] };
  const skipExtra = domestic && straightToPenalties(cup.name, stage + 1);
  if (!meta && knockout && score.hg === score.ag) {
    const xg = [home.players.length ? score.xg[0] : 0, away.players.length ? score.xg[1] : 0];
    if (skipExtra) {
      tiebreak = playShootout(penaltyDraw, shootoutChance(gap, left.power.buffer, right.power.buffer));
    } else {
      const result = knockoutTiebreak(penaltyDraw, gap, xg, left.power.buffer, right.power.buffer);
      tiebreak = result;
      // 加时赛改变比赛比分和预期进球，点球大战只决定晋级归属。
      score.hg += result.extra[0];
      score.ag += result.extra[1];
      score.xg[0] += xg[0] / 3;
      score.xg[1] += xg[1] / 3;
      score.notes.push("加时赛 " + result.extra.join("–"));
    }
    if (tiebreak.pens) score.notes.push("点球大战 " + tiebreak.pens.join("–"));
  }
  let timeline = saved;
  if (meta && !saved) {
    timeline = createMatchTimeline(s, [home, away], [left, right], meta,
      { notes: incidents, tempo }, random, knockout, penaltyDraw, big, derby);
    const mode = s.matchDay?.mode;
    if (mode === "all" || (mode === "focus" && timeline.focus)) {
      s.liveMatch = {
        phase: "idle", minute: 0, timeline, speed: s.matchDay.speed,
        paused: true, stopAtHalf: s.matchDay.stopAtHalf,
      };
    } else timeline = branchTimeline(timeline, "quiet");
  }
  // 快进、直播完场和存档恢复都以最终事件重绑换人，不耗用任何额外随机数。
  if (timeline) {
    left.swaps = actualMatchSwaps(timeline, 0, home);
    right.swaps = actualMatchSwaps(timeline, 1, away);
  }
  const [hg, ag] = timeline ? timeline.ftState.score : [score.hg, score.ag];
  const xg = timeline ? timeline.xg : score.xg;
  const notes = timeline ? timeline.notes.slice() : score.notes;
  const extraTime = !!timeline?.extra || (!!tiebreak && !skipExtra);
  const penaltyWinner = timeline ? timeline.ftState.penaltyWinner
    : tiebreak?.pens ? [home.id, away.id][tiebreak.winner] : null;
  const difference = penaltyWinner ? (penaltyWinner === home.id ? 1 : -1) : hg - ag;
  const upset = difference * gap < 0 && Math.abs(gap) >= 10;
  const winner = difference > 0 ? home : away;
  const loser = difference > 0 ? away : home;
  const upsetTitle = historyName(winner.id) + " 爆冷击败 " + historyName(loser.id);
  const events = notes.slice();
  if (upset) notes.push(upsetTitle);
  // 只在正式结算时写回，补算历史签表不能改变当前赛段的新闻和球队状态。
  // 赛后才消耗体能。先让调用方按开球时的健康名单登记出场，再执行此函数。
  let finished = false;
  function finish() {
    if (finished || timeline?.settled || (timeline && s.liveMatch && s.liveMatch.phase !== "full_time")) return;
    finished = true;
    const turn = worldTurn(s);
    if (upset) {
      winner.form.lastUpset = upsetTitle;
      winner.form.upsetTurn = turn;
    }
    // 同一队同一赛段只留最值得报道的一场，主客队描述与实际比分保持同一方向。
    const lead = difference === 0 ? home : winner;
    if (!home.active && !away.active && (upset || (big && events.length))) {
      const weight = Math.max(home.club?.reputation ?? 0, away.club?.reputation ?? 0) +
        (upset ? 2000 : 0) + (events.some(note => note.includes("绝杀")) ? 500 : 0);
      const prior = lead.form.highlight;
      if (prior?.turn !== turn || prior.weight < weight) {
        const score = historyName(home.id) + " " + hg + "–" + ag + " " + historyName(away.id);
        const shootout = penaltyWinner ? historyName(winner.id) + " 点球获胜" : "";
        const detail = [score, shootout, ...notes].filter(Boolean).join(" · ");
        lead.form.highlight = { turn, detail, weight };
      }
    }
    const bucket: DisciplineBucket = cup ? cup.kind : "league";
    for (const [idx, [side, info, diff]] of ([[home, left, difference], [away, right, -difference]] as const).entries()) {
      if (!side.club) continue;
      side.club.form = side.form;
      if (cup?.kind === "ucl") recordUclPlayers(s, side, info.swaps);
      advanceLoad(s, side, info.intensity, extraTime, info.swaps, random, timeline);
      applyMatchDiscipline(s, side, bucket, timeline, idx);
      recordMatchForm(s, side, diff, side === home && !neutral, big, !!cup, timeline);
      if (!side.detailed) {
        side.wear = side.form.fatigue / 100;
        side.support = clamp(side.club.fans + side.form.heat, 0, 100);
      }
    }
    if (timeline) timeline.notes = notes;
  }
  return {
    hg, ag, xg, penaltyWinner, left, right, timeline,
    notes: timeline ? notes : [...incidents, ...notes],
    finish,
  };
}
