// 一份生涯共享一个世界。静态球队和人员保留在本地库，存档只写变化。
interface DirectorTenure {
  clubId: string;
  from: number;
  until?: number;
  reason?: string;
  league?: string;
  rank?: number;
  signings?: number;
  sold?: number;
  reviews?: ReturnType<typeof signingReview>[];
  inherited?: {
    bought: number;
    sold: number;
    players: string[];
    season: number;
  };
}
interface FootballClock {
  version: 1;
  seed: number;
  year: number;
  turn: number;
  migrated?: number;
  clubs: Record<string, any>;
  owners: Record<string, string>;
  terms: DirectorTenure[];
  actions: Record<string, number>;
}
type DeskAdd = (label: string, run?: () => any, page?: string) => void;

function initFootballWorld(s, legacy = false) {
  if (s.career.sim) {
    if (s.career.sim.version !== 1) throw Error("暂不支持此世界版本");
    return;
  }
  const year = Math.max(s.season, s.career.seasons + (s.audit ? 0 : 1));
  const sim: FootballClock = {
    version: 1,
    seed: s.newgenSeed,
    year,
    turn: s.round,
    clubs: {},
    owners: {},
    terms: [{ clubId: s.clubId, from: (year - 1) * 12 + s.round }],
    actions: {},
  };
  s.career.sim = sim;
  // 老档的历史只有一部分球队。保留原赛季，待下一季再启用完整世界赛历。
  if (legacy && (s.round > 1 || year > 1)) sim.migrated = year;
  for (const [id, prior] of Object.entries<any>(s.career.director.clubs)) {
    for (const p of prior.squad ?? []) sim.owners[worldPersonKey(p)] = id;
  }
  for (const p of [...s.squad, ...s.loanedPlayers]) {
    if (p.is_newgen)
      p.worldKey ??= s.newgenSeed + ":" + s.clubId + ":" + p.player_id;
    if (p.origin !== "squad") sim.owners[worldPersonKey(p)] = s.clubId;
  }
}

function footballWorld(s): any {
  return s.career.sim;
}
function worldSeason(s): number {
  return s.career.sim.year;
}
function worldTurn(s): number {
  return (worldSeason(s) - 1) * 12 + s.round;
}
function worldRandom(s, tag: string) {
  return NEWGEN.stream([s.career.sim.seed, worldTurn(s), tag].join("|"));
}
function worldPersonKey(p): string {
  return p.worldKey || personKey(p);
}
function worldClub(s, id: string): any {
  const c = CLUB_BY_ID[id];
  return (footballWorld(s).clubs[id] ??= {
    reputation: c.reputation,
    cash: c.finance.transfer_budget_m,
    ffpMargin: c.finance.ffp_margin_m,
    wageCap: c.finance.wage_cap_k,
    coach: copy(c.current_coach),
    arrivals: [],
  });
}
function worldReputation(s, id: string) {
  return s.career.sim?.clubs[id]?.reputation ?? CLUB_BY_ID[id].reputation;
}

function worldLeague(s, id: string): string | null {
  return domesticLeague(s, id);
}
function worldClubList(s) {
  return CLUBS_DB.clubs
    .map((c) => ({
      clubId: c.club_id,
      name: c.display_name,
      league: worldLeague(s, c.club_id),
      prestige: worldReputation(s, c.club_id),
    }))
    .filter((c) => c.league);
}

// 未发生转会的底库球员按世界年计算。缓存随档案释放，不把全库七千多人复制进每份存档。
const projectedRosters = new WeakMap<object, {
  year: number;
  clubs: Map<string, any[]>;
}>();

// 统一后台球员的成长规则。年轻球员至 23 岁每季加一点，31 岁起每季衰退 1～3 点。
// 用人物身份决定三年周期的起点，连续换季与中途载入旧档的结果一致。
function backgroundAbility(p, years: number) {
  const growth = Math.min(years, Math.max(0, 23 - p.age));
  const prime = growth ? Math.min(p.potential, p.ability + growth) : p.ability;
  const declining = years - Math.max(0, 31 - p.age);
  if (declining <= 0) return prime;
  const offset = Math.floor(stableUnitHash(worldPersonKey(p)) * 3);
  let loss = Math.floor(declining / 3) * 6;
  for (let i = 0; i < declining % 3; i++) {
    loss += 1 + ((Math.max(p.age, 31) + offset + i) % 3);
  }
  return Math.max(1, prime - loss);
}

function initialRosterAtYear(s, id: string): any[] {
  const sim = footballWorld(s);
  let cache = projectedRosters.get(sim);
  if (cache?.year !== sim.year) {
    cache = { year: sim.year, clubs: new Map() };
    projectedRosters.set(sim, cache);
  }
  const known = cache.clubs.get(id);
  if (known) return known;
  const years = sim.year - 1;
  const players = [];
  for (const original of CLUB_BY_ID[id]?.core_squad ?? []) {
    if (sim.owners[worldPersonKey(original)] === "retired") continue;
    const age = original.age + years;
    if (!years && age < 35) {
      players.push(original);
      continue;
    }
    const p: DbPlayerRecord & { retirement?: { year: number; untilContractEnd: boolean } } = {
      ...original,
      age,
      ability: backgroundAbility(original, years),
      contract_years: Math.max(1, original.contract_years - years),
    };
    // 年长球员沿用个人退役条件。先按原始合同推导到期年，读十季旧档不能重新续命。
    if (age >= 35) {
      profileOf({ newgenSeed: sim.seed }, p);
      if (announceRetirement(p, sim.year)) {
        p.retirement.year = Math.max(
          1,
          original.contract_years,
          1 + retirementAge(p) - original.age,
        );
        if (p.retirement.year < sim.year) continue;
      }
    }
    if (years) {
      const bonus = sim.heritage?.awards[sim.year - 1]?.bonuses?.[worldPersonKey(p)];
      if (bonus) Object.assign(p, { honorPct: bonus });
      p.market_value_m = calcMarketValue(p);
    }
    players.push(p);
  }
  cache.clubs.set(id, players);
  return players;
}
function worldRoster(s, id: string): any[] {
  if (id === s.clubId && !footballWorld(s).unemployed) return s.squad;
  const sim = footballWorld(s);
  const club = sim.clubs[id];
  const prior = s.career.director.clubs[id];
  let squad = prior?.squad ?? initialRosterAtYear(s, id);
  // 早期版本的旧主可能尚未逐年推进球员档案，仅为缺失的年份补算。
  const years = sim.year - (prior?.rosterYear ?? prior?.seasonAtExit ?? sim.year);
  if (years > 0 && prior?.squad) {
    squad = squad.map((p) => ({
      ...p,
      age: p.age + years,
      ability: backgroundAbility(p, years),
      contract_years: Math.max(1, p.contract_years - years),
    }));
  }
  // 离队后重返出身队时，优先取最新转会合同，不能同时恢复底库合同。
  const returns = club?.arrivals.length
    ? new Set(club.arrivals.map(worldPersonKey))
    : null;
  const active = squad.filter((p) => {
    const key = worldPersonKey(p);
    if (returns?.has(key) || (club?.loans?.[key] && !p.incoming?.hosted))
      return false;
    const owner = sim.owners[key];
    return !p.retired && (!owner || owner === id);
  });
  return active.concat(
    (club?.arrivals ?? []).filter((p) => {
      const key = worldPersonKey(p);
      const owner = sim.owners[key];
      return !p.retired && !club.loans?.[key] && (!owner || owner === id);
    }),
    club?.loans ? hostedLoanPlayers(s, id) : [],
  );
}
function worldMember(s, key: string) {
  const sim = footballWorld(s);
  const id = sim.owners[key] || worldBirthClub.get(key) || s.clubId;
  const player = worldRoster(s, id).find((p) => worldPersonKey(p) === key);
  return player
    ? {
        key,
        clubId: id,
        ownerId: player.incoming?.ownerId ?? id,
        player,
        block: player.incoming ? "租借中" : "",
      }
    : null;
}
const worldBirthClub = new Map(
  CLUBS_DB.clubs.flatMap((c) =>
    c.core_squad.map((p) => [worldPersonKey(p), c.club_id] as const),
  ),
);

// 同一世界回合按业务记录最后一次真正执行的时点，页面查询不消耗机会。
function worldOnce(s, stage: string, apply: () => void) {
  const sim = footballWorld(s);
  const turn = worldTurn(s);
  if (sim.actions[stage] === turn) return;
  apply();
  sim.actions[stage] = turn;
}

// 换队时沿用原存档的目录和日志序号，俱乐部事实按新任期重新记载。
function inheritWorldJournal(s, next) {
  const previous = collectMemory(s);
  next.world.id = s.world.id;
  next.world.revision = (s.world.revision || 0) + 1;
  next.chatLog = s.chatLog;
  const offset = s.world.seq;
  for (const fact of next.world.facts) fact.id += offset;
  next.world.seq += offset;
  // 前任俱乐部的原始事实仍在 memory.md，明确其已归档范围。
  next.world.archivedUpToSeq = offset;
  next.world.archivedFactCount =
    s.world.archivedFactCount + s.world.facts.length;
  journals.set(next, previous);
}

// 季中接手时把前任的转会额与球员名单单独记下，不计入新总监的业绩。
function startTenureAccounts(s) {
  const term = footballWorld(s).terms.at(-1);
  term.inherited = {
    season: s.season,
    bought: s.seasonStats.bought,
    sold: s.seasonStats.sold,
    players: annualSigningReviews(s).map((row) => row.id),
  };
}

function tenureSigningReviews(s) {
  const baseline = footballWorld(s).terms.at(-1)?.inherited;
  const rows = annualSigningReviews(s);
  if (baseline?.season !== s.season) return rows;
  return rows.filter((row) => !baseline.players.includes(row.id));
}

function closeTenure(s, reason: string) {
  const term = footballWorld(s).terms.at(-1);
  if (!term || term.until) return;
  const baseline = term.inherited?.season === s.season ? term.inherited : null;
  const audit = s.audit && s.career.director.history.at(-1);
  // 审计会清空已卖新援的临时列表，终审离任使用当季冻结的复盘。
  const reviews =
    audit?.season === s.season && audit.club === s.clubName
      ? audit.reviews
      : tenureSigningReviews(s);
  delete term.inherited;
  Object.assign(term, {
    until: worldTurn(s),
    reason,
    league: s.league,
    rank: s.audit?.finalRank ?? s.rank,
    signings: round1(s.seasonStats.bought - (baseline?.bought ?? 0)),
    sold: round1(s.seasonStats.sold - (baseline?.sold ?? 0)),
    reviews: copy(reviews),
  });
}
// 原队与后台新援采用相同的短约续期规则。接任只接收现有合同，不重新决定去留。
function ageBackgroundSquad(squad) {
  for (const p of squad) {
    if (p._loanReturned) {
      delete p._loanReturned;
      continue;
    }
    p.ability = backgroundAbility(p, 1);
    p.age++;
    p.contract_years = Math.max(1, p.contract_years - 1);
    p.market_value_m = calcMarketValue(p);
  }
}

function archiveRetirements(s, players, year: number, prior?) {
  for (let i = players.length - 1; i >= 0; i--) {
    const p = players[i];
    if (p.incoming || (!p.retirement && p.age < 35)) continue;
    profileOf(s, p);
    announceRetirement(p, year);
    if (!retirementDue(p, year)) continue;
    completeRetirement(s, p);
    players.splice(i, 1);
    if (prior) {
      p.departed = year;
      prior.former.push(p);
      if (prior.captain === p.player_id) delete prior.captain;
    }
  }
}

// 从未接手的原始阵容同样在赛季终审后释放名额，保留历史馆的真实出场和荣誉。
function retireOriginalPlayers(s) {
  const sim = footballWorld(s);
  for (const c of CLUBS_DB.clubs) {
    const id = c.club_id;
    if (operationsActive(s, id) || s.career.director.clubs[id]?.squad) continue;
    for (const p of initialRosterAtYear(s, id)) {
      if (!p.retirement || p.retirement.year !== sim.year) continue;
      const key = worldPersonKey(p);
      // 已经换约、外租或转会的球员由现合同管理，不按原队到期时间释放。
      if (sim.owners[key] || bosmanReserved(s, key)) continue;
      sim.owners[key] = "retired";
      worldClub(s, id).need ??= p.position;
    }
  }
}

// rosterYear 指名单已更新到哪一季的季初。只结算其后已经结束的赛季。
function advancePriorSquad(s, prior, players, nextYear: number) {
  prior.rosterYear ??= prior.seasonAtExit;
  while (prior.rosterYear < nextYear) {
    archiveRetirements(s, players, prior.rosterYear, prior);
    ageBackgroundSquad(players);
    prior.rosterYear++;
  }
}

// 旧版仅推进一队，青年队需要独立的世界季序。成长随机数和离队日期沿用原队的队内季序。
function advancePriorYouth(s, id: string, prior, nextYear: number) {
  const exit = prior.seasonAtExit ?? prior.left;
  prior.youthYear ??= exit;
  if (prior.youthYear >= nextYear) return;
  const sim = footballWorld(s);
  const club = sim.clubs[id];
  // 使用旧主自己的设施、教练和培养记录，不套用新东家的总监专精，也不向新东家发送消息。
  const team = {
    clubId: id,
    season: prior.season,
    round: 12,
    newgenSeed: prior.newgenSeed,
    coach: club ? club.coach : prior.coach,
    career: { sim },
    world: {
      level: prior.level,
      former: prior.former,
      youth: prior.youth,
      seq: 0,
      facts: [],
    },
  };
  for (let year = prior.youthYear; year < nextYear && prior.youth.length; year++) {
    team.season = prior.season + year - exit;
    for (const p of prior.youth) {
      develop(team, p, false);
      if (p.loan) endOutgoingLoan(s, p, id);
    }
    ageAcademy(team);
  }
  prior.youthYear = nextYear;
}

// 旧档的旧主可能几年都没有更新过名单。先恢复现有合同，再补退役和身价，
// 避免在返聘前的赛程中继续使用已挂靴球员。此处不补发拨款、不重算比赛。
function migrateArchivedRosters(s) {
  const sim = footballWorld(s);
  if (!sim.unemployed) releaseOverageYouth(s);
  for (const [id, prior] of Object.entries<any>(s.career.director.clubs)) {
    if (!prior.squad || operationsActive(s, id)) continue;
    advancePriorYouth(s, id, prior, sim.year);
    if (
      !prior.seasonAtExit ||
      (prior.rosterYear ?? prior.seasonAtExit) >= sim.year
    )
      continue;

    // 现任球队、转会新合同和单独保管的外租合同优先，旧快照没有处置权。
    const replaced = new Set([
      ...(sim.unemployed ? [] : s.squad.map(worldPersonKey)),
      ...(sim.clubs[id]?.arrivals ?? []).map(worldPersonKey),
      ...prior.loanedPlayers.map(worldPersonKey),
    ]);
    const owned = prior.squad.filter((p) => {
      const key = worldPersonKey(p);
      const holder = sim.owners[key];
      return !replaced.has(key) && (!holder || holder === id);
    });
    const permanent = owned.filter((p) => !p.loan && !p.incoming);
    advancePriorSquad(s, prior, permanent, sim.year);
    prior.squad = owned.filter((p) => !p.retired);
  }
}

function advanceArchivedRosters(s) {
  const year = worldSeason(s);
  const sim = footballWorld(s);
  for (const [id, club] of Object.entries<any>(sim.clubs)) {
    if (id === s.clubId && !sim.unemployed) continue;
    const prior = s.career.director.clubs[id];
    archiveRetirements(s, club.arrivals, year, prior);
    if (!prior?.squad || !prior.seasonAtExit) continue;
    advancePriorSquad(s, prior, prior.squad, year + 1);
    delete prior.seasonDesk;
    delete prior.tour;
  }
}

function openWorldYear(s) {
  const sim = footballWorld(s);
  settleFormerEmployers(s);
  closeArchivedLoans(s);
  retireOriginalPlayers(s);
  advanceArchivedRosters(s);
  sim.year++;
  sim.turn = 1;
  delete sim.migrated;
  resetSeasonDiscipline(s);
  settleWorldOffseason(s);
  supportDepletedSquads(s);
}
