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
}

interface PowerSituation {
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
  const momentum = clamp(momentumRate(side.form, side.resilience) -
    (match.targeted ?? 0), -0.045, 0.035);
  const motivation = clamp((match.motivation ?? 0) -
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
    basePower, softRate, softPower, tactics, morale, venue, momentum, motivation,
    points, physical, posPenalty, power: round1(power), nearLimit: softRate >= 0.07,
  };
}

// 战力差按本队视角取正负，不对强弱差或弱队进球期望做截断。
const MATCH_GOAL_MEAN = 1.32;
const MATCH_GOAL_BETA = 0.032;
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

// 单场动量只传给下一场。热情会回落，售卖青训、调价等长期支持度变化单独保留。
function recordMatchForm(s, side, difference: number, home: boolean, big: boolean, cup: boolean, timeline?: MatchTimeline) {
  const beforeMood = side.active ? fanMoodMeta(s) : null;
  const form: ClubForm = side.form;
  form.wins = difference > 0 ? form.wins + 1 : 0;
  form.losses = difference < 0 ? form.losses + 1 : 0;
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
  const loss = trend + margin;
  if (shield) form.heat = Math.max(form.heat, -2);
  account.fans = clamp((account.fans ?? 60) + (shield ? Math.ceil(loss / 2) : loss), 0, 100);
  if (active) {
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
  const title = footballWorld(s).heritage?.champions[worldSeason(s) - 1]?.[league];
  const safe = safeLeagueRank(rows.length) - 1;
  const qualifying = isSecondTier(league) ? 2 : EURO_PLACES[league] ?? 3;
  for (const row of rows) {
    const chased = row.p >= 4 && row.rank === 1;
    const targeted = title === row.clubId ? (chased ? 0.025 : 0.018) : chased ? 0.015 : 0;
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
  const score = saved ? null : simulateScore(
    gap, random, knockout, !!home.players.length, !!away.players.length,
    home, away, tempo, Math.max(left.intensity, right.intensity),
  );
  const shootout = saved ? saved.penaltyDraw : knockout && score.hg === score.ag ? random()
    : meta ? worldRandom(s, "penalties/" + meta.label + home.id + away.id)() : 0;
  let timeline = saved;
  if (meta && !saved) {
    timeline = createMatchTimeline(s, [home, away], [left, right], meta,
      { ...score, notes: [...incidents, ...score.notes] }, random, knockout, shootout, big, derby);
    const mode = s.matchDay?.mode;
    if (mode === "all" || (mode === "focus" && timeline.focus)) {
      s.liveMatch = {
        phase: "idle", minute: 0, timeline, speed: s.matchDay.speed,
        paused: true, stopAtHalf: s.matchDay.stopAtHalf,
      };
    } else timeline = branchTimeline(timeline, "quiet");
  }
  const [hg, ag] = timeline ? timeline.ftState.score : [score.hg, score.ag];
  const xg = timeline ? timeline.xg : score.xg;
  const notes = timeline ? timeline.notes.slice() : score.notes;
  const penalties = knockout && hg === ag;
  const penaltyWinner = timeline ? timeline.ftState.penaltyWinner
    : penalties ? (shootout < 0.5 + clamp(gap / 250, -0.1, 0.1) ? home.id : away.id) : null;
  const difference = penalties ? (penaltyWinner === home.id ? 1 : -1) : hg - ag;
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
        const shootout = penalties ? historyName(winner.id) + " 点球获胜" : "";
        const detail = [score, shootout, ...notes].filter(Boolean).join(" · ");
        lead.form.highlight = { turn, detail, weight };
      }
    }
    for (const [side, info, diff] of [[home, left, difference], [away, right, -difference]]) {
      if (!side.club) continue;
      side.club.form = side.form;
      advanceLoad(s, side, info.intensity, penalties, info.swaps, random, timeline);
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
