// 国内赛历按国家、级别和俱乐部 ID 运转。玩家使用的 player/db_* 仅是当前界面的赛程席位。
interface DomesticGroup {
  members: string[];
  table: Record<string, any>;
  games: string[];
  // 只有安排了替补的场次需要存人数。旧档阵容全部是首发。
  subCounts?: Record<number, [number, number]>;
  lineups: string[][];
  played: number;
}
interface DomesticYear {
  year: number;
  groups: Record<string, DomesticGroup>;
  next?: Record<string, string[]>;
  outcome?: any;
}

const openingDivisions = Object.fromEntries(
  LEAGUES.map((league) => [
    league,
    CLUBS_DB.clubs.filter((c) => c.league === league).map((c) => c.club_id),
  ]),
);
// 同队数的联赛共用轮转表。存档只保留席位顺序，换队和读档不再抽签。
const domesticSchedules = new Map<number, number[][][]>();
function domesticSchedule(size: number) {
  if (!domesticSchedules.has(size)) {
    const slots = Array.from({ length: size }, (_, i) => i);
    domesticSchedules.set(size, buildSchedule(slots));
  }
  return domesticSchedules.get(size);
}

function domesticLeague(s, id: string, next = false): string | null {
  const season: DomesticYear = s.career.sim?.domestic;
  const c = CLUB_BY_ID[id];
  if (!season) {
    if (!c) return null;
    return englishLeagueFor(s.career.director.england, c);
  }
  const pair = DOMESTIC_PAIR[c?.league ?? "英冠"];
  const future = next && season.next;
  for (const league of [pair.top, pair.lower]) {
    const members = future ? future[league] : season.groups[league].members;
    if (members.includes(id)) return league;
  }
  return null;
}

function domesticId(team): string {
  return team.clubId ?? englishLegacyNames.get(team.name);
}

function newDomesticGroup(members: string[]): DomesticGroup {
  const table = {};
  for (const id of members)
    table[id] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
  return { members, table, lineups: [], games: [], played: 0 };
}

function installDomesticYear(s) {
  const sim = footballWorld(s);
  if (sim.migrated || s.scenario) return;
  let season: DomesticYear = sim.domestic;
  if (!season || season.year !== sim.year) {
    const first = !season && sim.year === 1 && !sim.unemployed;
    if (season?.outcome) s.career.director.england = season.outcome.next;
    const groups = {};
    for (const league of LEAGUES) {
      let members =
        season?.next?.[league] ??
        s.career.director.england?.[league] ??
        openingDivisions[league];
      // 第一季沿用原始开档排赛顺序，保留既有种子与玩家赛果。
      if (first && s.league === league) members = s.leagueTeams.map(domesticId);
      groups[league] = newDomesticGroup(members.slice());
    }
    season = sim.domestic = { year: sim.year, groups };
    if (first) return;
  }
  if (sim.unemployed) return;
  const league = domesticLeague(s, s.clubId);
  const group = season.groups[league];
  const divisions = s.career.director.england;
  const club = clubDef(s);
  s.league = league;
  s.board = copy(boardForLeague(club, league, divisions));
  const rivals = group.members
    .filter((id) => id !== s.clubId)
    .map((id) => {
      const c = englishClub(id);
      return {
        id: "db_" + id,
        clubId: CLUB_BY_ID[id] ? id : null,
        sourceUid: c.source_uid,
        name: c.display_name,
        short: c.style.short,
        power: divisions?.powers[id] ?? CLUB_START_POWER[id],
        isPlayer: false,
      };
    });
  // 玩家仍在列表首行，赛程则按世界中已确定的真实主客顺序映射。
  scheduleLeague(s, rivals);
  const slot = (id: string) => (id === s.clubId ? "player" : "db_" + id);
  s.schedule = buildSchedule(group.members.map(slot));
  s.table = Object.fromEntries(
    group.members.map((id) => [slot(id), group.table[id]]),
  );
  s.rank = group.played ? playerRank(s) : null;
  s.world.leaguePowers[league] = Object.fromEntries(
    rivals.map((t) => [t.id, t.power]),
  );
  const promoted = isEnglishLeague(league)
    ? league === "英超"
      ? divisions?.promoted
      : divisions?.incoming
    : divisions?.moved;
  s.world.leaguePromoted[league] = Object.fromEntries(
    rivals
      .filter((t) => promoted?.includes(t.id.slice(3)))
      .map((t) => [t.id, { name: t.name, short: t.short, clubId: t.clubId }]),
  );
}

function domesticTable(s, league: string) {
  const sim = footballWorld(s);
  const group: DomesticGroup = sim.domestic?.groups[league];
  if (s.league === league && !sim.unemployed && !sim.domestic?.outcome)
    return standings(s).map((row) => ({ ...row, clubId: domesticId(row) }));
  if (!group) return [];
  const leagueTeams = group.members.map((id) => ({
    id,
    clubId: id,
    name: englishClub(id).display_name,
  }));
  return standings({ table: group.table, leagueTeams });
}

// 玩家侧由原终审负责。其他队使用相同的工资超帽、赤字阈值和注册限制。
function auditDomesticRivals(s, group: DomesticGroup) {
  const sim = footballWorld(s);
  for (const id of group.members) {
    // 英格兰第三级轮换席位没有独立账本，在任队由玩家终审结算。
    if (!CLUB_BY_ID[id] || (id === s.clubId && !sim.unemployed)) continue;
    // 本季没有交易的球队也要在青训提拔前锁定工资，不能按换季后的阵容倒算。
    const club = worldClub(s, id);
    const cap = wageOverInfo(club, backgroundWage(s, id));
    // 后续换帅、提拔和还租都不能改变本次工资审查的基数。
    club.payrollBasis = { total: cap.total, budgetFactor: cap.budgetFactor };
    // 轻微超帽未必产生罚款，仍需保留当季事实供财政合规计划考核。
    if (club.operations?.plans && cap.tier)
      club.operations.wageOverYear = sim.year;
    club.ffpMargin = round1(club.ffpMargin - cap.ffpPenaltyM);
    const nextWindow = sim.year + 1 + "-summer";
    const row = group.table[id];
    if (club.ffpMargin <= -10) {
      const penalty = Math.min(10, 6 + Math.floor((-club.ffpMargin - 10) / 5));
      row.pts = Math.max(0, row.pts - penalty);
      row.deducted = penalty;
      club.ban = nextWindow;
    } else if (club.ffpMargin < 0) {
      club.cash = round1(club.cash - round1(-club.ffpMargin * 0.2));
      club.cap = nextWindow;
    }
  }
}

function resolveDomesticSeason(s) {
  if (s.scenario) return null;
  const sim = footballWorld(s);
  const season: DomesticYear = sim.domestic;
  // 老档只有执教联赛的记录，不能凭空补出过去其他球队的比赛和冠军。
  if (!season || sim.migrated) return resolveEnglishSeason(s);
  if (season.outcome) return season.outcome;
  const groups = season.groups;
  const orders: Record<string, string[]> = {};
  if (!sim.unemployed) {
    // JSON 读档后两张表不再共享引用。先更新执教联赛的最终财务扣分。
    const group = groups[s.league];
    for (const team of s.leagueTeams)
      group.table[domesticId(team)] = s.table[team.id];
  }
  for (const league of LEAGUES) {
    const group = groups[league];
    auditDomesticRivals(s, group);
    const rows = domesticTable(s, league);
    orders[league] = rows.map((row) => row.clubId);
    if (group.played === (group.members.length - 1) * 2)
      recordLeagueChampion(s, league, orders[league][0]);
  }

  // 只在英格兰旧制未有联赛赛果时走原始推演，正常赛季不再模拟第二遍。
  const skipEngland =
    !groups.英冠.played &&
    !groups.英超.played &&
    isEnglishLeague(s.league) &&
    !sim.unemployed;
  const english = resolveEnglishSeason(
    s,
    skipEngland
      ? undefined
      : {
          英超: orders.英超,
          英冠: orders.英冠,
          powers: groups.英超.played ? domesticEnglishPowers(s) : {},
        },
  );
  const next = { 英超: english.next.英超, 英冠: english.next.英冠 };
  const moved = [];
  const name = (id) => CLUB_BY_ID[id].display_name;
  let outcome = english;
  // 两级同时按终榜换位。先冻结全部次季身份，待跨年后再替换当前赛程。
  for (const { top, lower, size, bonus } of DOMESTIC_PAIRS) {
    const safe = safeLeagueRank(size);
    const promoted =
      top === "英超" ? english.promoted : orders[lower].slice(0, size - safe);
    // 玩家侧由结算账本记账。其他队的升级奖也要留在该俱乐部，接任时可直接动用。
    for (const id of promoted) {
      if (!CLUB_BY_ID[id] || (!sim.unemployed && id === s.clubId)) continue;
      const club = worldClub(s, id);
      club.cash = round1(club.cash + bonus);
    }
    if (top === "英超") continue;
    const relegated = orders[top].slice(safe);
    next[top] = [...orders[top].slice(0, safe), ...promoted];
    next[lower] = [...orders[lower].slice(size - safe), ...relegated];
    moved.push(...promoted, ...relegated);
    if (s.league !== top && s.league !== lower) continue;
    const up = promoted.includes(s.clubId);
    const down = relegated.includes(s.clubId);
    const nextLeague = up ? top : down ? lower : s.league;
    outcome = {
      next: english.next,
      nextLeague,
      promoted,
      relegated,
      playoffs: [],
      summary: (up ? "直接升入" : down ? "降入" : "留在") + nextLeague,
      upNames: promoted.map(name).join("、"),
      downNames: relegated.map(name).join("、"),
    };
  }
  english.next.moved = moved;
  // 在跨年替换分组前冻结终榜，杯赛报名和轮空按真实名次确定。
  sim.orders = orders;
  season.next = next;
  season.outcome = outcome;
  return outcome;
}

// 英甲轮换席位没有独立市场档案，使用固定的虚构阵容，身份不与可执教俱乐部混用。
const reservePlayers = Object.fromEntries(
  Object.keys(lowerClubs).map((id) => [
    id,
    Array.from({ length: 11 }, (_, i) => ({
      player_id: id + "_" + i,
      name: lowerClubs[id].style.short + (i + 1) + "号（虚构）",
      position: i ? "中场" : "门将",
      ability: 55,
      age: 25,
      traits: [],
    })),
  ]),
);

// 同联赛和本轮交手的球队逐人选阵；远端联赛每赛段选一次，逐场更新状态。
function domesticSide(s, league: string, id: string, detailed = true, fallback = 110) {
  if (CLUB_BY_ID[id]) {
    worldClub(s, id);
    return matchSide(s, id, league, false, detailed);
  }
  // 旧档联赛中的虚构席位没有市场合同，保留其已有战力与射手身份。
  const players: any[] = reservePlayers[id] ?? reservePlayers[Object.keys(reservePlayers)[0]];
  const power = s.career.director.england?.powers[id] ?? fallback;
  return {
    id, league, players, roster: players, lineup: players.map(worldPersonKey), power,
    sel: { xi: players, bench: [] }, detailed: false, active: false,
    points: 0, loadMult: 1, injuryMult: 1, tactic: "",
    xiBase: power, coachAbility: 0, benchBonus: 0, fit: 0.5, locker: 65,
    support: 60, form: freshClubForm(), resilience: 1, wear: 0, posPenalty: 0,
    gkAbility: 55, sharpness: 100,
  };
}

function domesticEnglishPowers(s) {
  const powers = {};
  for (const league of ["英超", "英冠"]) {
    for (const id of footballWorld(s).domestic.groups[league].members)
      powers[id] =
        !footballWorld(s).unemployed && s.clubId === id
          ? teamPower(s)
          : domesticSide(s, league, id).power;
  }
  return powers;
}

function domesticGoals(side, total: number, random) {
  const scorers = [];
  const n = side.lineup.length;
  const outfield = [];
  for (let idx = 0; idx < n; idx++) {
    if (side.players[idx]?.position !== "门将") outfield.push(idx);
  }
  const pool = outfield.length ? outfield : side.lineup.map((_, idx) => idx);
  for (let g = 0; g < total && pool.length; g++) {
    const i = pool[Math.floor(random() * pool.length)];
    const assisters = pool.length > 1 ? pool.filter((idx) => idx !== i) : [];
    const j = assisters.length
      ? assisters[Math.floor(random() * assisters.length)]
      : undefined;
    scorers.push({
      goal: side.lineup[i],
      assist: j != null ? side.lineup[j] : undefined,
    });
  }
  return { players: side.players, lineup: side.lineup, scorers };
}

function managedGoals(s, fixture) {
  const appearances = [...fixture.lineup, ...fixture.substitutes];
  const players = appearances.map(id => s.squad.find(p => p.player_id === id));
  const lineup = players.map(worldPersonKey);
  const key = id => lineup[appearances.indexOf(id)];
  const scorers = fixture.scorers.map((g) => ({
    goal: key(g.goal),
    assist: key(g.assist),
  }));
  return { players, lineup, scorers, subs: fixture.substitutes.length };
}

// 每种首发只写一份。单场依次保存主客阵容编号、主队进球数、每粒球的球员与助攻者下标。
const domesticLineupIndex = new WeakMap<DomesticGroup, Map<string, number>>();
const domesticLineupLabels = new WeakMap<string[], number>();
function lineupNumber(group: DomesticGroup, lineup: string[]) {
  const cached = domesticLineupLabels.get(lineup);
  if (cached != null) return cached;
  let index = domesticLineupIndex.get(group);
  if (!index) {
    index = new Map(group.lineups.map((list, i) => [list.join("|"), i]));
    domesticLineupIndex.set(group, index);
  }
  const key = lineup.join("|");
  if (!index.has(key)) index.set(key, group.lineups.push(lineup) - 1);
  const number = index.get(key);
  domesticLineupLabels.set(lineup, number);
  return number;
}
function encodeDomesticSide(group: DomesticGroup, side) {
  // 12 进制兼容原有 11 人记录。替补也可参与进球，按出场名单扩展基数。
  const base = Math.max(12, side.lineup.length + 1);
  let code = "";
  for (const { goal, assist } of side.scorers) {
    const shooter = side.lineup.indexOf(goal);
    const passer = side.lineup.indexOf(assist);
    code += String.fromCharCode(64 + shooter * base + passer + 1);
  }
  return { index: lineupNumber(group, side.lineup), code };
}

function domesticFixture(
  s,
  group: DomesticGroup,
  league,
  rd,
  slot,
  homeId,
  awayId,
  left,
  right,
) {
  const hg = left.scorers.length;
  const ag = right.scorers.length;
  const home = encodeDomesticSide(group, left);
  const away = encodeDomesticSide(group, right);
  const index = (rd - 1) * (group.members.length / 2) + slot;
  if (left.subs || right.subs) {
    (group.subCounts ??= {})[index] = [left.subs ?? 0, right.subs ?? 0];
  }
  group.games[index] =
    String.fromCharCode(64 + home.index, 64 + away.index, 64 + hg) +
    home.code +
    away.code;
  group.played = rd;
  return recordDomesticFixture(
    s,
    league,
    rd,
    homeId,
    awayId,
    hg,
    ag,
    left,
    right,
  );
}

function domesticFixtureAt(s, league: string, rd: number, clubId: string) {
  const season: DomesticYear = footballWorld(s).domestic;
  const group = season?.groups[league];
  if (!group) return;
  const members = group.members;
  const round = domesticSchedule(members.length)[rd - 1];
  const who = members.indexOf(clubId);
  const slot = round?.findIndex(([h, a]) => h === who || a === who);
  if (!(slot >= 0)) return;
  const [home, away] = round[slot];
  const index = (rd - 1) * (members.length / 2) + slot;
  const fixture: any = {
    id: [season.year, league, rd, members[home], members[away]].join("/"),
    league,
    rd,
    homeId: members[home],
    awayId: members[away],
  };
  const code = group.games[index];
  if (!code) return fixture;
  function team(at: number, goals: string) {
    const players = group.lineups[code.charCodeAt(at) - 64];
    const starters = players.length - (group.subCounts?.[index]?.[at] ?? 0);
    const base = Math.max(12, players.length + 1);
    const scorers = Array.from(goals, token => {
      const n = token.charCodeAt(0) - 64;
      return { goal: players[Math.floor(n / base)], assist: players[(n % base) - 1] };
    });
    return {
      lineup: players.slice(0, starters),
      substitutes: players.slice(starters),
      scorers,
    };
  }
  const hg = code.charCodeAt(2) - 64;
  const ag = code.length - 3 - hg;
  return {
    ...fixture,
    hg,
    ag,
    left: team(0, code.slice(3, 3 + hg)),
    right: team(1, code.slice(3 + hg)),
  };
}

// 执教联赛与后台共用记分方法，避免同场两队各自计算一遍胜负。
function scoreDomesticGame(th, ta, gh: number, ga: number) {
  th.p++;
  ta.p++;
  th.gf += gh;
  th.ga += ga;
  ta.gf += ga;
  ta.ga += gh;
  if (gh > ga) {
    th.w++;
    ta.l++;
    th.pts += 3;
  } else if (gh < ga) {
    ta.w++;
    th.l++;
    ta.pts += 3;
  } else {
    th.d++;
    ta.d++;
    th.pts++;
    ta.pts++;
  }
}

function startDomesticRound(s) {
  const sim = footballWorld(s);
  if (sim.migrated || s.scenario) return;
  if (!sim.domestic) installDomesticYear(s);
  const detailed = trackedOpponents(s);
  // 欧战队与争冠队在远端联赛也要按场选人，沿用杯赛积累的个人体能和伤停。
  const world = worldCompetitions(s);
  for (const id of [...world.ucl.teams, ...world.uel.teams]) detailed.add(id);
  const groups = sim.domestic.groups;
  // 待业没有托管球队，所有联赛照常进行。各联赛的随机流不消耗玩家侧随机数。
  for (const league of LEAGUES) {
    if (s.league === league && !sim.unemployed) continue;
    const group: DomesticGroup = groups[league];
    const members = group.members;
    const window = matchWindowFor({ leagueTeams: members, round: s.round });
    if (!window || group.played >= window[1]) continue;
    const schedule = domesticSchedule(members.length);
    const sides = members.map((id) =>
      detailed.has(id) || sim.clubs[id]?.reputation >= 8000 ? null : domesticSide(s, league, id, false));
    const random = worldRandom(s, "league/" + league);
    for (let rd = window[0]; rd <= window[1]; rd++) {
      const pressure = leaguePressure(s, league);
      const fixtures = schedule[rd - 1];
      for (let slot = 0; slot < fixtures.length; slot++) {
        const [home, away] = fixtures[slot];
        const h = members[home];
        const a = members[away];
        const host = sides[home] ?? domesticSide(s, league, h);
        const visitor = sides[away] ?? domesticSide(s, league, a);
        const match = playFixture(s, host, visitor, random, undefined, pressure);
        const { hg, ag } = match;
        const left = domesticGoals(host, hg, random);
        const right = domesticGoals(visitor, ag, random);
        match.finish();
        scoreDomesticGame(group.table[h], group.table[a], hg, ag);
        domesticFixture(s, group, league, rd, slot, h, a, left, right);
      }
    }
  }
  recordLoanRounds(s);
}
