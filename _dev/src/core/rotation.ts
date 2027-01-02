// 总监确定资源倾向，主帅根据性格、话语权和双方关系自主选人。
const sportingPriorities = ["三线争冠", "稳保联赛", "杯赛锻炼新人", "保护伤员", "重用新援"] as const;
type SportingPriority = typeof sportingPriorities[number];

function rotationStyle(coach) {
  if (coach?.rotation) return coach.rotation;
  if (coach?.ambition >= 85 || coach?.personality?.includes("强势")) return "死操主力";
  if (coach?.youth_preference >= 70 || stableUnitHash(coach?.coach_id ?? "caretaker") < 0.3)
    return "重用青训";
  return "均衡轮换";
}

function coachWillingness(coach) {
  const score = (coach?.relation ?? 50) - (coach?.power ?? 50) * 0.5;
  if (score >= 40) return { label: "配合", factor: 1 };
  if (score >= 10) return { label: "折中", factor: 0.5 };
  return { label: "自行其是", factor: 0 };
}

function setSportingPriority(s, priority: SportingPriority) {
  if (!sportingPriorities.includes(priority) || s.gameOver || s.audit || footballWorld(s).unemployed)
    return { ok: false, message: "当前无法调整战略" };
  s.director.sportingPriority = priority;
  const response = coachWillingness(s.coach);
  const line = response.factor === 1 ? "我会把这个目标放在首位，按赛程调整用人。"
    : response.factor ? "我会试，但也得看对手和球员身体情况。" : "你的意见我听到了，首发还是由我来定。";
  s.director.priorityReply = { coach: s.coach?.coach_id, priority, response: response.label, line };
  remember(s, "战略指示 · " + priority + " · " + (s.coach?.name ?? "临时教练组") +
    "（" + response.label + "）" + line, null, "管理");
  return { ok: true, message: priority + " · 主帅倾向" + response.label + "，下场比赛起执行" };
}

function rotationReport(s) {
  const squad = currentRoster(s);
  const available = squad.filter((p) => !isPlayerOut(s, p));
  const cutoff = xiPowerParts(s).xiBase - 10;
  const ready = available.filter((p) => p.ability >= cutoff && (p.fitness ?? 100) >= 55);
  const warnings = squad.filter((p) => p.ability >= cutoff && (
    (p.fitness ?? 100) < 70 || (p.sharpness ?? 100) < 75 || medicallyOut(p)
  )).map((p) => ({
    name: p.name,
    fitness: p.fitness ?? 100,
    sharpness: p.sharpness ?? 100,
    reason: medicallyOut(p) ? "伤缺" : p.fitness < 70 ? "疲劳" : "久疏战阵",
  }));
  return {
    depth: ready.length,
    grade: ready.length >= 22 ? "充足" : ready.length >= 18 ? "均衡" : "偏薄",
    style: rotationStyle(s.coach),
    willingness: coachWillingness(s.coach).label,
    priority: s.director.sportingPriority ?? "三线争冠",
    options: sportingPriorities,
    warnings,
  };
}

function selectionWeights(roster, coach, priority: SportingPriority, cup: boolean, protect: boolean) {
  const style = rotationStyle(coach);
  const compliance = coachWillingness(coach).factor;
  const weights = new Map<any, number>();
  for (const p of roster) {
    const fatigue = Math.max(0, 90 - (p.fitness ?? 100));
    let weight = -fatigue * (style === "死操主力" ? 0.1 : 0.45);
    if (style === "重用青训" && p.age <= 21) weight += 5;
    if (p.incoming?.priority) weight += 10;
    if (protect || priority === "保护伤员") {
      weight -= compliance * (0.55 * fatigue + (p.injuredRounds ? 20 : 0));
    }
    if (cup && priority === "稳保联赛") weight -= compliance * (p.startsInRow ?? 0) * 3;
    if (cup && priority === "杯赛锻炼新人" && p.age <= 23) weight += compliance * 12;
    if (priority === "重用新援" && p.newClubGames > 0) weight += compliance * 9;
    weights.set(p, weight);
  }
  return weights;
}

// 后台只保存变动值。静态库、多个存档和不同俱乐部之间不共享可写的球员对象。
function restoreLoad(p, club, turn: number) {
  const load = club?.loads?.[worldPersonKey(p)];
  if (!load) return;
  const [fitness, sharpness, starts, idle, injuryUntil, fresh, injuryTurn] = load;
  Object.assign(p, { fitness, sharpness, startsInRow: starts, idleGames: idle, newClubGames: fresh });
  if (injuryUntil >= turn) {
    // 同一赛段再次开球时不能重复增加一轮伤停，也不能让转会后当轮立即康复。
    const remaining = injuryUntil - turn + Number(turn !== injuryTurn);
    p.injuredRounds = Math.max(p.injuredRounds ?? 0, remaining);
    if (turn === injuryTurn) p.lastRecovery = turn;
  }
}

function tourPreparation(s) {
  return s.round < 8 ? (s.director.tour?.prep ?? 0) / 5 : 0;
}

function matchPreparation(s) {
  return (s.simMods?.boost ?? 0) - (s.simMods?.penalty ?? 0) + tourPreparation(s);
}

// 对手依据实际休息、赛程与备战条件浮动，不读取玩家强弱或比分。
function backgroundPreparation(s, side, important: boolean) {
  if (!side.club) return 0;
  const lastCup = side.form.lastCup;
  const crowded = lastCup != null && worldTurn(s) - lastCup <= 1;
  const rest = crowded ? -0.6 : side.wear < 0.025 ? 0.35 : 0;
  const preparation = (important ? 0.85 : 0) + facilityLevel(s, "training", side.id) * 0.1;
  return clamp(preparation + rest - side.wear * 5, -1, 1.5);
}

// 开档、管理层预览、世界联赛和杯赛都从同一个选人结果提取硬实力。
function rateLineup(team, sel, form: ClubForm, support: number) {
  const parts = xiPowerParts(team, sel);
  const veteran = sel.xi.some((p) => p.age >= 30 || p.profile?.captain || p.traits.includes("领袖"));
  const young = sel.xi.filter((p) => p.age <= 22).length >= 6;
  const keeper = sel.slots.find(slot => slot.key === "GK");
  const attack = sel.xi.filter(p => p.position === "前锋" || p.position === "边锋");
  const front = attack.length ? attack : sel.xi;
  const sharpness = front.reduce((total, p) => total + (p.sharpness ?? 100), 0) /
    Math.max(1, front.length);
  const wear = sel.xi.reduce((total, p) => total + 1 - matchFitness(p), 0) / 11;
  return {
    ...parts,
    gkAbility: sel.gkMissing ? 0 : keeper.effectiveAbility,
    sharpness,
    coachAbility: team.coach?.ability ?? 0,
    fit: tacticFit(team),
    tactic: tacticalFamily(team.coach?.tactic),
    locker: team.lockerRoom,
    support,
    wear,
    form,
    resilience: veteran ? 0.5 : young ? 1.35 : 1,
  };
}

function openingMatchPower(c) {
  const team = {
    clubId: c.club_id,
    league: c.league,
    squad: proposedRoster(c.core_squad, c.club_id, c.league),
    coach: c.current_coach,
    lockerRoom: c.locker_room_stability,
  };
  const sel = selectBestXI(team, false);
  return computeSidePower(rateLineup(team, sel, freshClubForm(), 60)).power;
}

function matchSide(
  s,
  id: string,
  league: string,
  cup: boolean,
  detailed = true,
  protect = false,
  comp: DisciplineBucket = cup ? "ucl" : "league",
) {
  const db = CLUB_BY_ID[id];
  const sim = s.career?.sim;
  const active = id === s.clubId && !sim?.unemployed;
  const club = sim?.clubs[id];
  const form: ClubForm = club?.form ?? freshClubForm();
  const coach = active ? s.coach : club ? club.coach : db.current_coach;
  let roster;
  if (active) {
    roster = cup || !sim ? s.squad : currentRoster(s);
  } else {
    const raw = worldRoster(s, id);
    const record = club?.registration;
    const saved = record?.season === sim.year && record.league === league ? record : undefined;
    roster = cup ? raw : registeredPlayers(raw, id, league, saved);
    if (detailed || club?.loads) {
      roster = roster.map((p) => {
        const player = { ...p };
        restoreLoad(player, club, worldTurn(s));
        return player;
      });
    }
  }
  const team = {
    clubId: id, league, coach, squad: roster,
    career: s.career, matchComp: comp,
    director: active ? s.director : undefined,
    lockerRoom: active ? s.lockerRoom : club?.locker ?? db.locker_room_stability,
  };
  const strategy = active ? s.director.sportingPriority : club?.priority;
  const weights = detailed ? selectionWeights(roster, coach, strategy, cup, protect) : undefined;
  const sel = selectBestXI(team, false, coach, weights);
  const fans = active ? s.director.fans : club?.fans;
  const rated = rateLineup(team, sel, form, clamp((fans ?? 60) + form.heat, 0, 100));
  if (!detailed) rated.wear = form.fatigue / 100;
  const honors = teamHonorEffects(s, sel.xi, active ? s.squad : roster, id, league, form);
  return {
    ...rated, id, league, coach, roster, club, active, detailed, cup, honors,
    players: sel.xi, lineup: sel.xi.map(worldPersonKey),
    power: computeSidePower({ ...rated, honors }).power,
    points: active ? matchPreparation(s) : 0,
    injuryMult: 1, loadMult: 1,
  };
}

// 按球员位置、年龄与主帅的踢法计算负荷。第三次低体能连场首发会陡增。
function fixtureLoad(p, tactic: string, intensity: number) {
  const position = p.position === "门将" ? 0.25
    : ["边后卫", "边锋", "翼卫"].includes(p.position) ? 1.25
    : ["后腰", "中场"].includes(p.position) ? 1.15 : 1;
  const style = { 高位逼抢: 1.2, 边路冲击: 1.1, 铁桶防反: 0.9 }[tactic] ?? 1;
  const overload = (p.fitness ?? 100) < 70 && p.startsInRow >= 2 ? 1.45 : 1;
  return 14 * position * style * intensity * overload;
}

function strainRisk(p, medical: number) {
  const tired = (p.fitness ?? 100) < 70 && p.startsInRow >= 2;
  const fragile = p.hidden_injury_risk || p.traits.some((t) => /玻璃|易伤/.test(t));
  const risk = tired ? 0.022 : 0.0015;
  return risk * (p.age >= 31 ? 1.5 : 1) * (fragile ? 2 : 1) * (p.treatment?.cleared ? 2 : 1)
    * Math.max(0.35, 1 - medical * 0.1);
}

// 主帅优先换下高负荷球员。实际替补出场计入合同和锐度，不改首发统计。
function automaticSubs(side) {
  const swaps = new Map<any, any>();
  if (!side.detailed) return swaps;
  const candidates = side.players.filter((p) => p.position !== "门将")
    .sort((a, b) => (a.fitness ?? 100) - (b.fitness ?? 100));
  const used = new Set();
  const limit = rotationStyle(side.coach) === "死操主力" ? 1 : 3;
  for (const starter of candidates) {
    if (swaps.size >= limit) break;
    const sub = side.sel.bench.find((p) => !used.has(p) &&
      positionProficiency(p, starter.position) >= MIN_GUEST_PROFICIENCY);
    if (sub) {
      swaps.set(starter, sub);
      used.add(sub);
    }
  }
  return swaps;
}

function matchMedical(s, side) {
  const staff = side.active ? s.staff : CLUB_BY_ID[side.id]?.staff;
  return facilityLevel(s, "medical", side.id) + (staff?.medical?.level ?? 1);
}

function advanceLoad(s, side, intensity: number, extraTime: boolean, swaps: Map<any, any>, random,
  timeline?: MatchTimeline) {
  const { club, form, active, id } = side;
  if (!club) return;
  if (!side.detailed) {
    form.fatigue = clamp(form.fatigue * 0.65 + intensity * (extraTime ? 1.6 : 1.2), 0, 12);
    return;
  }
  const staff = active ? s.staff : CLUB_BY_ID[id].staff;
  const medical = matchMedical(s, side);
  const teamIndex = timeline?.teams.findIndex(team => team.id === side.id);
  const injuries = timeline?.ftState.injuries.filter(e => e.side === teamIndex);
  const training = facilityLevel(s, "training", id) + (staff?.medical?.level ?? 1) * 0.5;
  const busy = side.league === "英超" && [7, 8].includes(s.round);
  const now = worldTurn(s);
  // 联赛赛段内的补赛或欧战双赛，不能再获得整周的恢复时间。
  const midweek = side.cup && (form.lastLeague === now || form.lastCup === now);
  const starters = new Set(side.players);
  const subs = new Set(swaps.values());
  const loads = {};
  for (const p of side.roster) {
    const starts = starters.has(p);
    const plays = starts || subs.has(p);
    // 直播与快进均按实际离场分钟计算，伤退、红牌和保护性换人不会再踢满全场。
    let minutes = timeline && plays
      ? broadcastMinutes(timeline, teamIndex, worldPersonKey(p), timeline.steps ? timeline.end : 90) / 90
      : starts ? (swaps.has(p) ? 0.7 : 1) : plays ? 0.3 : 0;
    // 实况时间轴已含加时。后台只给常规时间结束时仍在场的人加 30 分钟，点球不重复计负荷。
    if (!timeline && extraTime && plays && !swaps.has(p)) minutes += 1 / 3;
    const cost = minutes * fixtureLoad(p, side.tactic, intensity) * side.loadMult;
    const recovery = (midweek ? 7 : 15) + training - Math.max(0, p.age - 28) * 0.6 - (busy ? 3 : 0);
    const risk = strainRisk(p, medical) * minutes * intensity * side.injuryMult;
    const beforeFitness = p.fitness ?? 100;
    p.fitness = clamp(Math.round(beforeFitness + recovery - cost), 0, 100);
    // 只在首次跌入疲劳区时提醒，不为每次出场重复记一笔。
    if (active && beforeFitness >= 60 && p.fitness < 60)
      remember(s, "疲劳预警 · 体能降至 " + p.fitness + "，建议轮换", p, "阵容");
    p.startsInRow = starts ? (p.startsInRow ?? 0) + 1 : 0;
    p.idleGames = plays ? 0 : (p.idleGames ?? 0) + 1;
    // 功勋老将仅在首发时减慢锐度恢复，替补轮换和闲置扣减仍走原规则。
    const saturated = starts && side.honors?.saturatedKeys.includes(worldPersonKey(p));
    const change = plays ? 18 * (saturated ? 0.85 : 1) : p.idleGames >= 2 ? -14 : 0;
    p.sharpness = round1(clamp((p.sharpness ?? 100) + change, 0, 100));
    if (p.newClubGames > 0) p.newClubGames--;
    const injured = plays && (timeline
      ? injuries.some(e => e.player === worldPersonKey(p))
      : random() < risk);
    if (injured) {
      // 挂起比赛沿用开球时已冻结的医疗保障，读档时不重抽伤停。
      p.injuredRounds = timeline ? timeline.teams[teamIndex].injuryLength : medical >= 4 ? 1 : 2;
      p.lastRecovery = now;
      delete p.treatment;
      if (active) {
        profileOf(s, p).injuries++;
        remember(s, "赛后检查 · 肌肉拉伤，预计缺席 " + p.injuredRounds + " 个赛段", p, "阵容");
        addNews(s, "medical", "赛后检查", p.name + " 肌肉拉伤",
          "医疗组预计缺席 " + p.injuredRounds + " 个赛段。", "warn");
      }
    }
    if (!active) {
      const key = worldPersonKey(p);
      const old = club.loads?.[key];
      const injuredNow = p.lastRecovery === now && p.injuredRounds > 0;
      const until = injuredNow ? now + p.injuredRounds : old?.[4] ?? 0;
      loads[key] = [
        p.fitness, p.sharpness, p.startsInRow, p.idleGames, until, p.newClubGames ?? 0,
        injuredNow ? now : old?.[6],
      ];
    } else if (p.idleGames === 6 && p.cost >= 15 && !medicallyOut(p)) {
      requestDeparture(s, p, "minutes", "重金加盟后连续六场没有出场，担心失去比赛状态。");
    }
  }
  if (!active) club.loads = { ...club.loads, ...loads };
  form.fatigue = Math.round(side.wear * 100);
}
