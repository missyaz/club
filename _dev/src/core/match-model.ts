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
  lastUpset?: string;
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
  if (counters[theirs] === ours) return 0.01;
  return counters[ours] === theirs ? -0.01 : 0;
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
  const points = clamp(match.points ?? 0, -4, 4);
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

// 意外只作用于本场进球期望。强弱两侧按同一规则掷骰，点球大战另行决胜。
function simulateScore(
  gap: number,
  random: () => number,
  knockout = false,
  canHomeScore = true,
  canAwayScore = true,
) {
  const slope = knockout ? 0.041 : 0.044;
  const spread = knockout ? (random() - 0.5) * 0.52 : 0;
  const goals = [1.35 + gap * slope + spread, 1.35 - gap * slope - spread];
  const notes: string[] = [];
  const side = random() < 0.5 ? 0 : 1;
  const label = side === 0 ? "主队" : "客队";
  const incident = random();
  if (incident < 0.09) {
    goals[side] *= 0.58;
    goals[1 - side] += 0.48;
    notes.push(label + "早早吃到红牌，少一人作战");
  } else if (incident < 0.16) {
    goals[1 - side] *= 0.48;
    notes.push(label + "门将连续化解险情");
  } else if (incident < 0.23) {
    goals[side] *= 0.55;
    notes.push(label + "锋线错失良机");
  }
  const score = [
    canHomeScore ? cupGoals(random, clamp(goals[0], 0.22, 3.9)) : 0,
    canAwayScore ? cupGoals(random, clamp(goals[1], 0.22, 3.9)) : 0,
  ];
  if (score[0] === score[1] && random() < 0.07 && (side ? canAwayScore : canHomeScore)) {
    score[side]++;
    notes.push(label + (random() < 0.5 ? "补时点球绝杀" : "终场前定位球绝杀"));
  }
  return { hg: score[0], ag: score[1], notes };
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
function recordMatchForm(s, side, difference: number, home: boolean, big: boolean, cup: boolean) {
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
  if (!side.club) return;
  const active = side.active;
  const account = active ? s.director : side.club;
  const trend = form.wins >= 3 ? 1 : form.losses >= 3 ? -2 : 0;
  account.fans = clamp((account.fans ?? 60) + trend, 0, 100);
  if (active) {
    if (difference <= -3) {
      s.trust = clamp(s.trust - (home ? 2 : 1), 0, 100);
      s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
      pushFanComment(s, "@北看台", "惨败后看台响起嘘声，董事会要求解释。", "dunk", "赛后问责");
    }
    s.streak.lossStreak = form.losses;
    s.streak.unbeaten = difference < 0 ? 0 : s.streak.unbeaten + 1;
    s.fanMood = fanMoodMeta(s).id;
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
    const targeted = title === row.clubId ? 0.018 : chased ? 0.01 : 0;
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

function playFixture(s, home, away, random, cup?: CupBracket, pressure = new Map()) {
  const stage = cup?.rounds.length;
  const neutral = stage === 5;
  const domestic = cup?.kind === "domestic_cup";
  const knockout = !!cup && (domestic || stage >= 2);
  const derby = derbyGroups.some((g) => g.includes(home.id) && g.includes(away.id));
  const marquee = [home, away].every((side) => side.club?.reputation >= 8000);
  const big = derby || marquee || (knockout && (!domestic || stage >= 4));
  const grassRoots = domestic && !neutral && isSecondTier(home.league) && !isSecondTier(away.league);
  const incidents: string[] = [];
  function evaluate(side, opp, isHome: boolean) {
    const context = pressure.get(side.id);
    const urgent = context?.motivation > 0;
    const giantKiller = isHome && grassRoots;
    const push = derby || giantKiller || urgent;
    let motivation = push ? Math.max(0.02, context?.motivation ?? 0) : context?.motivation ?? 0;
    const gap = side.power - opp.power;
    if (gap > 10 && side.form.wins >= 3 && random() < 0.09) {
      motivation -= 0.03;
      incidents.push((isHome ? "主队" : "客队") + "连胜后轻敌松懈");
    }
    if ((gap < -12 || giantKiller) && random() < 0.25) {
      motivation += 0.015;
      incidents.push((isHome ? "主队" : "客队") + "收缩防线打反击");
    }
    if (big) motivation += (1 - side.resilience) * 0.012;
    const power = computeSidePower(side, {
      home: isHome, neutral, motivation, targeted: context?.targeted,
      points: side.points, opponentTactic: opp.tactic,
    });
    const intensity = (big ? 1.16 : domestic && stage <= 2 ? 0.9 : 1) * (push ? 1.15 : 1);
    return { power, intensity, swaps: automaticSubs(side) };
  }
  const left = evaluate(home, away, true);
  const right = evaluate(away, home, false);
  const gap = left.power.power - right.power.power;
  const { hg, ag, notes } = simulateScore(gap, random, knockout, !!home.players.length, !!away.players.length);
  const penalties = knockout && hg === ag;
  const penaltyWinner = penalties ? (random() < 0.5 + clamp(gap / 250, -0.1, 0.1) ? home.id : away.id) : null;
  const difference = penalties ? (penaltyWinner === home.id ? 1 : -1) : hg - ag;
  if (difference * gap < 0 && Math.abs(gap) >= 10) {
    const winner = difference > 0 ? home : away;
    const loser = difference > 0 ? away : home;
    winner.form.lastUpset = historyName(winner.id) + " 爆冷击败 " + historyName(loser.id);
    winner.form.upsetTurn = worldTurn(s);
  }
  // 赛后才消耗体能。先让调用方按开球时的健康名单登记出场，再执行此函数。
  function finish() {
    for (const [side, info, diff] of [[home, left, difference], [away, right, -difference]]) {
      if (!side.club) continue;
      side.club.form = side.form;
      advanceLoad(s, side, info.intensity, penalties, info.swaps, random);
      recordMatchForm(s, side, diff, side === home && !neutral, big, !!cup);
      if (!side.detailed) {
        side.wear = side.form.fatigue / 100;
        side.support = clamp(side.club.fans + side.form.heat, 0, 100);
      }
    }
  }
  return { hg, ag, penaltyWinner, left, right, notes: [...incidents, ...notes], finish };
}
