// 历史馆只存个人累计、纪录和年度快照，不复制球队阵容、比赛对象或滚动新闻。
const dynastyRules = { years: 3, academy: 3, leagueGames: 10 };
const historyRoles = ["门将", "后卫", "中场", "前锋"];
const historySlots = [1, 4, 3, 3];
const historyMetrics = ["出场", "进球", "助攻", "最年轻进球"];
type HistorySide = {
  players: any[];
  lineup: string[];
  scorers: { goal: string; assist?: string }[];
};
// 同一套下标用于累计和单季数据。每项纪录只保留实际刷新时的比赛索引。
type HistoryStats = [
  games: number,
  goals: number,
  assists: number,
  youngest: number,
  lastGame: number,
  lastGoal: number,
  lastAssist: number,
  youngestGame: number,
  clean: number,
  positions: number,
  leagueGames: number,
];
// 仅杯赛参赛者或跨级别球员需要额外的分项统计。
type HistoryLine = [games: number, goals: number, assists: number, clean: number, positions: number];
type SeasonBadge = { year: number; clubId: string; title: string };
type DirectorPrize = { key: string; name: string; reason: string; title: string; clubId: string };
interface HistoryPerson {
  name: string;
  total: HistoryStats;
  year: number;
  season: HistoryStats;
  youth?: boolean;
  ability?: number;
  cup?: HistoryLine;
  cupTotal?: HistoryLine;
  divisions?: Record<string, HistoryLine>;
}
type HistoryLeader = [value: number, matches: [string, number][]];
interface ClubHeritage {
  people: Record<string, HistoryPerson>;
  coaches?: { id: string; name: string; from: number; until?: number }[];
  buys?: Record<number, TransferMark>;
  sales?: Record<number, TransferMark>;
  milestones?: SeasonBadge[];
  seasons: Record<
    number,
    {
      league: string;
      rank?: number;
      target?: number;
      rounds?: number;
      points?: number;
      losses?: number;
      size?: number;
      leaders?: string;
      academy?: number;
      euroStreak?: number;
      broken?: number[];
    }
  >;
  streaks?: { count: number; first?: number; last: number }[];
  peaks?: number[];
}
interface TransferMark {
  key: string;
  name: string;
  other: string;
  fee: number;
}
interface HeritageState {
  start: number;
  clubs: Record<string, ClubHeritage>;
  champions: Record<number, Record<string, string>>;
  revenge: {
    key: string;
    match: number;
    from: string;
    to: string;
    text: string;
  }[];
  awards: Record<number, any>;
  year: number;
  played: Record<string, number[]>;
  ages: Record<string, number>;
  leaderKeys: string[];
  directors: Record<string, { games: number; points: number; net: number }>;
  signings?: Record<string, { clubId: string; fee: number; own: boolean }>;
  costs?: Record<string, [string, number]>;
  sale?: DirectorPrize & { profit: number };
  academySales?: Record<string, number>;
  // 以球员永久身份跨队累计。欧冠参赛名单仅在本季结算前保留。
  honors?: Record<string, [titles: number, awards: number]>;
  honorYear?: number;
  uclPlayers?: Record<string, string[]>;
}
function heritage(s): HeritageState {
  const sim = footballWorld(s);
  const year = worldSeason(s);
  const h: HeritageState = (sim.heritage ??= {
    start: sim.migrated ? worldTurn(s) : (year - 1) * 12 + 1,
    clubs: {},
    champions: {},
    revenge: [],
    awards: {},
    leaderKeys: [],
  });
  if (h.year !== year) {
    updateCareerHonors(h, year);
    h.year = year;
    h.played = {};
    h.directors = {};
    h.ages = {};
    h.signings = {};
    delete h.sale;
    h.academySales = {};
    delete h.uclPlayers;
  }
  return h;
}
function clubHeritage(h: HeritageState, id: string): ClubHeritage {
  return (h.clubs[id] ??= { people: {}, seasons: {} });
}
// 荣誉只在下一季生效。初始名单从存档重建时也按同一快照恢复。
function applyPlayerHonor(h: HeritageState, p) {
  const pct = h.awards[h.year - 1]?.bonuses?.[worldPersonKey(p)];
  if (!pct && !p.honorPct) return;
  if (pct) p.honorPct = pct;
  else delete p.honorPct;
  p.market_value_m = calcMarketValue(p);
}

// 六种个人奖以位掩码保存，和按年更新的市场溢价 honorPct 分开。
const honorFlags = { gold: 1, best: 2, boot: 4, glove: 8, youth: 16, eleven: 32 };
function updateCareerHonors(h: HeritageState, year: number) {
  const book = h.honors ??= {};
  const line = (key: string) => book[key] ??= [0, 0];
  const award = (winner, bit: number) => {
    if (winner?.key) line(winner.key)[1] |= bit;
  };
  // 新赛季才兑现。旧档按留存的获奖名单与实际出场索引补记，不拿当前名单倒推。
  for (let y = (h.honorYear ?? 0) + 1; y < year; y++) {
    const a = h.awards[y];
    if (a) {
      award(a.gold, honorFlags.gold);
      award(a.worldBest, honorFlags.best);
      award(a.europeanGoldenBoot, honorFlags.boot);
      award(a.goldenGlove, honorFlags.glove);
      award(a.youth, honorFlags.youth);
      for (const p of a.eleven ?? []) award(p, honorFlags.eleven);
      for (const league in a.byLeague) {
        award(a.byLeague[league].goldenBoot, honorFlags.boot);
        award(a.byLeague[league].cleanSheetKing, honorFlags.glove);
      }
    }
    const winners = h.champions[y] ?? {};
    for (const league of LEAGUES) {
      const club = h.clubs[winners[league]];
      if (!club || isSecondTier(league)) continue;
      for (const [key, person] of Object.entries(club.people)) {
        const played = person.year === y ? person.season[10] > 0
          : person.total.slice(4, 8).some(index => Math.floor(index / 100) === y && index % 100 < 80);
        if (played) line(key)[0]++;
      }
    }
    // 旧档没有欧冠参赛名单，只有当历史索引能证明欧冠出场时才授予冠军。
    const ucl = winners.欧冠;
    if (!ucl) continue;
    const players = h.year === y && h.uclPlayers?.[ucl];
    if (players) {
      for (const key of players) line(key)[0]++;
    } else {
      for (const [key, person] of Object.entries(h.clubs[ucl]?.people ?? {})) {
        const stats = person.year === y ? person.season : person.total;
        if (stats.slice(4, 8).some(index => Math.floor(index / 100) === y && index % 100 >= 90)) {
          line(key)[0]++;
        }
      }
    }
  }
  h.honorYear = year - 1;
  return book;
}

function careerHonorBook(s) {
  const sim = s.career?.sim;
  const h: HeritageState = sim?.heritage;
  if (!h) return {};
  return h.honorYear === sim.year - 1 ? h.honors : updateCareerHonors(h, sim.year);
}

function recordUclPlayers(s, side, swaps: Map<any, any>) {
  // 只在正式完赛时记首发及实际登场的替补，包括未由玩家执教的球队。
  const entries = heritage(s).uclPlayers ??= {};
  const keys = entries[side.id] ??= [];
  for (const p of [...side.players, ...swaps.values()]) {
    const key = worldPersonKey(p);
    if (!keys.includes(key)) keys.push(key);
  }
}

function clubHonorProfile(s, id = s.clubId, league = s.league) {
  const sim = s.career?.sim;
  const h: HeritageState = sim?.heritage;
  const previous = sim?.year - 1;
  const titles = h?.champions[previous] ?? {};
  const defending = titles[league] === id;
  const elite = (sim?.clubs[id]?.reputation ?? CLUB_BY_ID[id]?.reputation) >= 8100;
  const euroStreak = h?.clubs[id]?.seasons[previous]?.euroStreak ?? 0;
  // 只认上季俱乐部实绩，不把前任俱乐部的奖杯搬到新东家。
  const trophy = titles.欧冠 === id ? 150 : defending ? 120 : Object.values(titles).includes(id) ? 60 : 0;
  const attraction = Math.min(180, trophy + Math.min(3, euroStreak) * 20);
  // 只读取上季冻结的连冠数，老档没有连续纪录时仍按普通卫冕计算。
  const run = h?.clubs[id]?.streaks?.[0];
  const titleRun = defending && run?.last === previous ? run.count : 0;
  return { defending, elite, euroStreak, attraction, titleRun };
}

function honorTargeted(defending: boolean, elite: boolean, chased = false, titleRun = 0) {
  // 连冠给对手更多研究样本。所有身份仍只生成一个 targeted，沿用动量的 4.5% 下界。
  if (defending) {
    const base = chased ? 0.025 : 0.018;
    return Math.min(0.045, base + Math.max(0, titleRun - 1) * 0.01);
  }
  return chased ? 0.015 : elite ? 0.006 : 0;
}

function honorStatus(p, book, squad) {
  const [titles, flags] = book[worldPersonKey(p)] ?? [0, 0];
  const champion = titles > 0 || !!(flags & (honorFlags.gold | honorFlags.boot));
  // 并列薪资按原名单顺序取前五，激励续约可以化解饱和。
  const saturated = titles >= 2 && p.age >= 30 && !p.terms?.incentiveBonusM &&
    squad.slice().sort((a, b) => b.wage_k - a.wage_k).slice(0, 5).includes(p);
  const sought = titles >= 2 || !!flags || p.honorPct > 0;
  return { titles, flags, champion, saturated, sought };
}

function playerHonorEffects(s, p) {
  const status = honorStatus(p, careerHonorBook(s), s.squad);
  const labels: string[] = [];
  if (status.champion) labels.push("赢家心态 · 关键战更稳");
  if (status.saturated) labels.push("荣誉饱和倾向 · 首发锐度恢复 ×0.85");
  if (status.sought) labels.push("豪门关注 · 续约承压");
  return { ...status, labels };
}

function honorMotivation(saturated: number, wins: number) {
  return wins >= 2 && saturated ? -Math.min(0.03, saturated * 0.01) : 0;
}

function teamHonorEffects(s, starters = selectBestXI(s).xi, squad = s.squad,
  id = s.clubId, league = s.league, form = s.career?.sim?.clubs[id]?.form) {
  const club = clubHonorProfile(s, id, league);
  const book = careerHonorBook(s);
  let nChamp = 0;
  const saturatedKeys: string[] = [];
  // 核心和队长可以在替补席传递经验。饱和只影响本场首发，轮换即可减压。
  for (const p of squad) {
    const starts = starters.includes(p);
    if (!starts && p.role_promise !== "绝对核心" && !p.profile?.captain) continue;
    const status = honorStatus(p, book, squad);
    if (status.champion) nChamp++;
    if (starts && status.saturated) saturatedKeys.push(worldPersonKey(p));
  }
  const saturated = saturatedKeys.length;
  const motivation = honorMotivation(saturated, form?.wins);
  const buffer = nChamp < 3 ? 0 : Math.min(0.1, 0.04 + (nChamp - 3) * 0.015);
  const targeted = honorTargeted(club.defending, club.elite, false, club.titleRun);
  return { ...club, nChamp, buffer, saturated, saturatedKeys, motivation, targeted };
}

// 开季冻结年龄与目标，避免生日、换帅、跳槽和季末排名改变参评资格。
function beginHeritage(s) {
  const h = heritage(s);
  if (s.round !== 1 || footballWorld(s).migrated) return;
  worldOnce(s, "heritage-opening", () => {
    for (const c of CLUBS_DB.clubs) {
      const id = c.club_id;
      const active = operationsActive(s, id);
      if (!active && (s.scenario || !worldLeague(s, id))) continue;
      const club = footballWorld(s).clubs[id];
      const coach = active ? s.coach : club ? club.coach : c.current_coach;
      recordCoachTerm(s, id, coach);
      const league = active ? s.league : worldLeague(s, id);
      const board = active ? s.board : currentClubBoard(s, id, league);
      h.clubs[id].seasons[h.year] ??= { league };
      h.clubs[id].seasons[h.year].target = board.target_max_rank;
      for (const p of worldRoster(s, id)) {
        if (p.age > 0) h.ages[worldPersonKey(p)] = p.age;
        applyPlayerHonor(h, p);
      }
    }
  });
}
function historyName(id: string) {
  return englishClub(id)?.display_name ?? "其他俱乐部";
}
function historyPosition(position: string) {
  if (position === "门将") return 0;
  if (position === "中卫" || position === "边后卫") return 1;
  if (position === "后腰" || position === "中场") return 2;
  if (position === "边锋" || position === "前锋") return 3;
  return -1;
}
function emptyHistoryStats(): HistoryStats {
  return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}

function recordCoachTerm(s, clubId: string, coach) {
  const h = heritage(s);
  const club = clubHeritage(h, clubId);
  const terms = (club.coaches ??= []);
  const last = terms.at(-1);
  const id = coach && String(coach.source_uid ?? coach.coach_id ?? coach.name);
  if (last && !last.until) {
    if (last.id === id) return;
    last.until = worldTurn(s);
  }
  if (coach) terms.push({ id, name: coach.name, from: worldTurn(s) });
}

// 同一世界年只保留最高固定总价。分期结算、附加奖金不会触发成交回调。
function recordClubTransfer(
  s,
  player,
  fromId: string,
  toId: string,
  fee: number,
) {
  const h = heritage(s);
  const key = worldPersonKey(player);
  // 只比较有真实买入成本的交易，不把旧档中未知的成本视作零。
  const cost = h.costs?.[key];
  if (cost && cost[0] === fromId) {
    const profit = round1(fee - cost[1]);
    if (profit > (h.sale?.profit ?? 0)) {
      h.sale = {
        title: "年度最佳卖人 · 理财大师",
        key: operationsActive(s, fromId) ? "player" : fromId,
        name: historyName(fromId), clubId: fromId, profit,
        reason: `${player.name} · €${cost[1]}M 买入，€${fee}M 卖出，净赚 €${profit}M`,
      };
    }
  }
  if (fromId && player.academyClub === fromId) {
    const sales = (h.academySales ??= {});
    sales[fromId] = (sales[fromId] ?? 0) + fee;
  }
  if (toId) {
    (h.costs ??= {})[key] = [toId, fee];
    (h.signings ??= {})[key] = { clubId: toId, fee, own: operationsActive(s, toId) };
    if (operationsActive(s, toId)) noteRecruitment(s, player, fee);
  } else if (cost) {
    delete h.costs[key];
  }
  for (const id of [fromId, toId]) {
    if (!id || !CLUB_BY_ID[id]) continue;
    const club = clubHeritage(h, id);
    const buying = id === toId;
    const list = buying ? (club.buys ??= {}) : (club.sales ??= {});
    const old = list[h.year];
    if (!old || fee > old.fee) {
      list[h.year] = {
        key,
        name: player.name,
        other: buying ? fromId : toId,
        fee,
      };
    }
    directorContribution(s, h, id).net += buying ? -fee : fee;
  }
}
function recordLeagueChampion(s, league: string, id: string) {
  const h = heritage(s);
  if (h.awards[h.year]) return;
  const champions = (h.champions[h.year] ??= {});
  if (champions[league]) return;
  champions[league] = id;
  // 杯赛在赛果结算时单独记录，这里只记本队首次锁定的联赛冠军。
  if (league === s.league && id === s.clubId && operationsActive(s, id)) {
    remember(s, s.clubName + " 夺得" + league + "联赛冠军", null, "比赛", undefined, true);
  }
}
function playedForClub(s, id: string, key: string) {
  const p = footballWorld(s).heritage?.clubs[id]?.people[key];
  return p?.year === worldSeason(s) && p.season[0] > 0;
}
function directorContribution(s, h: HeritageState, id: string) {
  const key = operationsActive(s, id) ? "player" : id;
  return (h.directors[key] ??= { games: 0, points: 0, net: 0 });
}
// 1–46 为联赛，80 起为国内杯赛，90 起为洲际杯赛。
function historyMatchLabel(club: ClubHeritage, match: number) {
  const year = Math.floor(match / 100);
  const rd = match % 100;
  return rd < 90
    ? `S${year} ${club.seasons[year].league}第${rd}轮`
    : `S${year} 洲际杯第${rd - 89}场`;
}
function updateHistoryStats(
  line: HistoryStats,
  pos: number,
  match: number,
  age: number,
  goals: number,
  assists: number,
  clean: boolean,
) {
  line[0]++;
  line[4] = match;
  if (match % 100 < 80) line[10]++;
  if (pos >= 0) line[9] |= 1 << pos;
  if (clean && (pos === 0 || pos === 1)) line[8]++;
  if (goals) {
    line[1] += goals;
    line[5] = match;
    if (age > 0 && (!line[3] || age < line[3])) {
      line[3] = age;
      line[7] = match;
    }
  }
  if (assists) {
    line[2] += assists;
    line[6] = match;
  }
}
function addHistoryLine(line: HistoryLine, pos: number, goals: number, assists: number, clean: boolean) {
  line[0]++;
  line[1] += goals;
  line[2] += assists;
  if (clean && (pos === 0 || pos === 1)) line[3]++;
  if (pos >= 0) line[4] |= 1 << pos;
}

function leagueLine(person: HistoryPerson, total: boolean): HistoryLine {
  const stats = total ? person.total : person.season;
  const cup = total ? person.cupTotal : person.cup;
  // 旧档如无法拆出杯赛进球，不把混合记录当作联赛数据。
  if (!cup && stats[10] !== stats[0]) return [0, 0, 0, 0, 0];
  return [
    stats[10], stats[1] - (cup?.[1] ?? 0), stats[2] - (cup?.[2] ?? 0),
    stats[8] - (cup?.[3] ?? 0), stats[9],
  ];
}

function recordHistorySide(
  s,
  h: HeritageState,
  league: string,
  rd: number,
  id: string,
  rival: string,
  gf: number,
  ga: number,
  side: HistorySide,
  messages: string[],
) {
  const club = clubHeritage(h, id);
  const season = (club.seasons[h.year] ??= { league });
  if (rd < 80) season.rounds = (season.rounds ?? 0) + 1;
  const match = h.year * 100 + rd;
  const director = directorContribution(s, h, id);
  director.games++;
  director.points += gf > ga ? 3 : gf === ga ? 1 : 0;
  const lineup = side.lineup;
  const other = h.clubs[rival];
  for (let i = 0; i < lineup.length; i++) {
    const key = lineup[i];
    if (lineup.indexOf(key) !== i) continue;
    const p = side.players[i];
    if (!p) continue;
    const person: HistoryPerson = (club.people[key] ??= {
      name: p.name,
      year: h.year,
      total: emptyHistoryStats(),
      season: emptyHistoryStats(),
    });
    if (person.year !== h.year) {
      // 升降级时才拆分历史累计，之前的进球不能跟随球队迁入新联赛。
      const previous = club.seasons[person.year]?.league;
      if (previous && previous !== league && !person.divisions) {
        person.divisions = { [previous]: leagueLine(person, true) };
      }
      delete person.cup;
      person.year = h.year;
      person.name = p.name;
      person.season = emptyHistoryStats();
    }
    if (p.academyClub === id) person.youth = true;
    if (p.age > 0) h.ages[key] ??= p.age;
    if (p.ability) person.ability = p.ability;
    const pos = historyPosition(p.position);
    let goals = 0;
    let assists = 0;
    for (let j = 0; j < gf && j < side.scorers.length; j++) {
      const event = side.scorers[j];
      if (event.goal === key) goals++;
      if (
        event.assist === key &&
        event.goal !== key &&
        lineup.includes(event.goal)
      )
        assists++;
    }
    if (rd >= 80) {
      addHistoryLine(person.cup ??= [0, 0, 0, 0, 0], pos, goals, assists, ga === 0);
      addHistoryLine(person.cupTotal ??= [0, 0, 0, 0, 0], pos, goals, assists, ga === 0);
    } else if (person.divisions) {
      const line = (person.divisions[league] ??= [0, 0, 0, 0, 0]);
      addHistoryLine(line, pos, goals, assists, ga === 0);
    }
    updateHistoryStats(
      person.total,
      pos,
      match,
      p.age,
      goals,
      assists,
      ga === 0,
    );
    updateHistoryStats(
      person.season,
      pos,
      match,
      p.age,
      goals,
      assists,
      ga === 0,
    );
    // 反戈依据旧主实际出场记录，同一人同一场的多个进球合并为一条报道。
    if (!goals || !other?.people[key]?.total[0]) continue;
    const text = `${historyName(id)}的${p.name}攻破旧主${historyName(rival)}球门，打进 ${goals} 球`;
    messages.push(text);
    h.revenge.push({ key, match, from: rival, to: id, text });
    if (operationsActive(s, id) || operationsActive(s, rival)) {
      addNews(
        s,
        "match",
        "旧将反戈",
        historyMatchLabel(club, match),
        text,
        "neutral",
      );
      pushFanComment(s, "看台来信", text, "boomerang", "旧将反戈");
    }
  }
}
function recordDomesticFixture(
  s,
  league: string,
  rd: number,
  homeId: string,
  awayId: string,
  hg: number,
  ag: number,
  left: HistorySide,
  right: HistorySide,
): string[] {
  const h = heritage(s);
  // 联赛每轮每队只有一场。主队索引与轮次共同去重，无需在存档复制完整赛历。
  const played = (h.played[homeId] ??= []);
  if (h.awards[h.year] || played.includes(rd)) {
    return h.revenge
      .filter(
        (r) =>
          r.match === h.year * 100 + rd &&
          ((r.from === homeId && r.to === awayId) ||
            (r.to === homeId && r.from === awayId)),
      )
      .map((r) => r.text);
  }
  played.push(rd);
  recordGate(s, league, rd, homeId, awayId);
  const messages: string[] = [];
  recordHistorySide(s, h, league, rd, homeId, awayId, hg, ag, left, messages);
  recordHistorySide(s, h, league, rd, awayId, homeId, ag, hg, right, messages);
  return messages;
}
function recordCupHistory(s, idx: number, node, run = s.cupRun) {
  const h = heritage(s);
  const rd = (run === s.domesticCupRun ? 80 : 90) + idx;
  const played = (h.played[s.clubId] ??= []);
  if (played.includes(rd) || h.awards[h.year]) return;
  played.push(rd);
  // 旧杯赛只提供本队事件，不推测另一队的球员身份。
  const members = new Map<string, any>(s.squad.map((p) => [p.player_id, p]));
  // 首发和实际登场的替补都可贡献进球与助攻。
  const players = [...node.lineup, ...(node.substitutes ?? [])].map(pid => members.get(pid));
  const ids = new Map<string, string>(
    players.map((p) => [p.player_id, worldPersonKey(p)]),
  );
  const side: HistorySide = {
    players,
    lineup: players.map(worldPersonKey),
    scorers: node.scorers.map((v) => ({
      goal: ids.get(v.goal),
      assist: ids.get(v.assist),
    })),
  };
  recordHistorySide(
    s,
    h,
    s.league,
    rd,
    s.clubId,
    node.opponentId ?? "",
    node.gf,
    node.ga,
    side,
    [],
  );
  if (idx === run.nodes.length - 1 && node.status === "won") {
    recordLeagueChampion(s, run.name, s.clubId);
  }
}

// 年度冠军、个人纪录和王朝只按终审后的最终排名冻结一次。
function historyLeaders(club: ClubHeritage, year = 0): HistoryLeader[] {
  const result: HistoryLeader[] = historyMetrics.map(() => [0, []]);
  for (const key in club.people) {
    const person = club.people[key];
    if (year && person.year !== year) continue;
    const stats = year ? person.season : person.total;
    for (let i = 0; i < result.length; i++) {
      const value = stats[i];
      if (!value) continue;
      const old = result[i][0];
      if (!old || (i === 3 ? value < old : value > old))
        result[i] = [value, []];
      if (result[i][0] === value) result[i][1].push([key, stats[i + 4]]);
    }
  }
  return result;
}
// 常有十一人并列全勤。共享稳定身份字典，只在排行榜存下标和末次达成轮次。
// 数字以 36 进制写入，各项由斜杠分隔，年度已在外层，不随每位持有人重复保存。
const leaderKeyIndex = new WeakMap<HeritageState, Map<string, number>>();
function packRecords(h: HeritageState, leaders: HistoryLeader[]) {
  let ids = leaderKeyIndex.get(h);
  if (!ids) {
    ids = new Map(h.leaderKeys.map((key, index) => [key, index]));
    leaderKeyIndex.set(h, ids);
  }
  return leaders
    .map(([value, entries]) => {
      const encoded = entries.map(([key, match]) => {
        if (!ids.has(key)) ids.set(key, h.leaderKeys.push(key) - 1);
        return (ids.get(key) * 100 + (match % 100)).toString(36);
      });
      return [value, ...encoded].join(".");
    })
    .join("/");
}
function readRecords(
  h: HeritageState,
  year: number,
  text: string,
): HistoryLeader[] {
  return text.split("/").map((metric) => {
    const [value, ...entries] = metric.split(".");
    return [
      Number(value),
      entries.map((token) => {
        const number = parseInt(token, 36);
        return [
          h.leaderKeys[Math.floor(number / 100)],
          year * 100 + (number % 100),
        ];
      }),
    ];
  });
}
function freezeClubSeason(h: HeritageState, id: string) {
  const club = h.clubs[id];
  const record = club.seasons[h.year];
  if (!record) return;
  const leaders = historyLeaders(club, h.year);
  record.leaders = packRecords(h, leaders);
  record.academy = Object.values(club.people).filter(
    (p) =>
      p.year === h.year && p.youth && p.season[10] >= dynastyRules.leagueGames,
  ).length;
  club.peaks ??= [0, 0, 0];
  record.broken = [];
  for (let i = 0; i < 3; i++) {
    const best = club.peaks[i];
    if (best > 0 && leaders[i][0] > best) record.broken.push(i);
    club.peaks[i] = Math.max(best, leaders[i][0]);
  }
  const earned = [
    !isSecondTier(record.league) && h.champions[h.year]?.[record.league] === id,
    record.academy >= dynastyRules.academy,
    record.broken.length > 0,
  ];
  club.streaks ??= earned.map(() => ({ count: 0, last: 0 }));
  earned.forEach((success, i) => {
    const streak = club.streaks[i];
    const current = streak.last === h.year - 1 ? streak.count : 0;
    streak.count = success ? current + 1 : 0;
    streak.last = h.year;
    if (streak.count >= dynastyRules.years) streak.first ??= h.year;
  });
}
interface AwardCandidate {
  key: string;
  name: string;
  clubId: string;
  games: number;
  goals: number;
  assists: number;
  clean: number;
  team: number;
  positions: number;
  ability: number;
  weighted: number;
  threshold: number;
  leagueGames: number;
  leagueImpact: number;
  cupImpact: number;
  titles: number;
}
const bootLeagues = new Set(["英超", "西甲", "德甲", "意甲", "法甲"]);
const boardLabels = {
  goals: "射手榜", assists: "助攻榜", combined: "制造进球榜", clean: "零封榜", games: "出场榜",
};
type BoardMetric = keyof typeof boardLabels;

// 默认全赛事当季；指定联赛时只取联赛数据。跨队按世界身份合并，避免重复领奖。
function collectCandidates(h: HeritageState, only?: string, league?: string, total = !!only) {
  const pool = new Map<string, AwardCandidate>();
  const champions = Object.values(h.champions[h.year] ?? {});
  const rounds: Record<string, number> = {};
  for (const club of Object.values(h.clubs)) {
    const row = club.seasons[h.year];
    if (row) rounds[row.league] = Math.max(rounds[row.league] ?? 0, row.rounds ?? 0);
  }
  for (const id of only ? [only] : Object.keys(h.clubs)) {
    const club = h.clubs[id];
    const row = club.seasons[h.year];
    if (!total && league && league !== "*" && row?.league !== league) continue;
    const rank = row?.rank;
    const titles = total ? 0 : champions.filter(team => team === id).length;
    const team = total ? 0 : Math.min(100, titles * 35 + (rank === 1 ? 45 : rank <= 4 ? 25 : rank <= 10 ? 10 : 0));
    for (const [key, person] of Object.entries(club.people)) {
      if (!total && person.year !== h.year) continue;
      const division = club.seasons[person.year]?.league;
      const stats = total ? person.total : person.season;
      let line = leagueLine(person, total);
      if (total && league && league !== "*") {
        if (person.divisions) line = person.divisions[league];
        else if (division !== league) continue;
      }
      if (league && !line?.[0]) continue;
      const [games, goals, assists, clean, positions] = league ? line :
        [stats[0], stats[1], stats[2], stats[8], stats[9]];
      if (!games) continue;
      const p = pool.get(key) ?? {
        key, name: person.name, clubId: id, games: 0, goals: 0, assists: 0,
        clean: 0, team: 0, positions: 0, ability: 0, weighted: 0,
        threshold: 3, leagueGames: 0, leagueImpact: 0, cupImpact: 0, titles: 0,
      };
      if (games >= p.games) p.clubId = id;
      p.games += games;
      p.goals += goals;
      p.assists += assists;
      p.clean += clean;
      p.positions |= positions;
      p.team += games * team;
      p.ability = Math.max(p.ability, person.ability ?? 0);
      p.titles += titles;
      p.threshold = Math.max(p.threshold, Math.floor((rounds[division] ?? 0) * 0.4));
      p.weighted += line[1] * (bootLeagues.has(division) ? 2 : 1.5);
      p.leagueGames += line[0];
      p.leagueImpact += line[1] + line[2] + line[3];
      const cup = !total && person.cup;
      if (cup) p.cupImpact += cup[1] + cup[2] + cup[3];
      pool.set(key, p);
    }
  }
  return [...pool.values()];
}

function boardValue(p: AwardCandidate, metric: BoardMetric) {
  return metric === "combined" ? p.goals + p.assists : p[metric];
}

// 榜首就是奖项得主。同分比较效率，再按身份稳定排序，未达门槛不授奖。
function rankPlayers(pool: AwardCandidate[], metric: BoardMetric, total = false) {
  return pool.filter(p =>
    boardValue(p, metric) > 0 &&
    (metric !== "clean" || ((p.positions & 1) && p.games >= (total ? 3 : p.threshold))),
  ).sort((a, b) =>
    boardValue(b, metric) - boardValue(a, metric) || a.games - b.games || a.key.localeCompare(b.key),
  );
}

function awardOrder(a, b) {
  return b.score - a.score || (a.key < b.key ? -1 : a.key === b.key ? 0 : 1);
}

function scoreAwardPool(candidates: AwardCandidate[]) {
  const scored = [];
  let peak = 1;
  for (const p of candidates) {
    const team = p.team / p.games;
    for (let role = 0; role < 4; role++) {
      if (!(p.positions & (1 << role))) continue;
      const attack = p.goals * (role === 3 ? 3 : 4) + p.assists * (role === 2 ? 4 : 2);
      const defense = p.clean * (role < 2 ? 4 : 0);
      const impact = p.games + attack + defense;
      peak = Math.max(peak, impact);
      scored.push({
        key: p.key, name: p.name, role, clubId: p.clubId,
        impact,
        score: team * 0.35 + (p.ability ?? 0) * 0.15,
        reason: `${p.games}场 ${p.goals}球${p.assists}助 ${p.clean}零封 · 团队 ${round1(team)} · 能力 ${p.ability || "无记录"}`,
      });
    }
  }
  // 以同届最高个人贡献为满分，赛季长短不会改变三项权重。
  for (const item of scored) {
    item.score = round1(item.score + 50 * item.impact / peak);
    delete item.impact;
  }
  return scored.sort(awardOrder);
}
function historyEleven(scored) {
  const result = [];
  const used = new Set<string>();
  historySlots.forEach((count, role) => {
    for (const p of scored) {
      if (p.role !== role || used.has(p.key)) continue;
      used.add(p.key);
      result.push(p);
      if (--count === 0) break;
    }
    while (count-- > 0) result.push({ role, name: "空缺" });
  });
  return result;
}
function bestDirector(s, h: HeritageState) {
  const scores = [];
  for (const [key, contribution] of Object.entries(h.directors)) {
    if (!contribution.games) continue;
    const player = key === "player";
    const id = player ? s.clubId : key;
    const definition = CLUB_BY_ID[id];
    if (!definition) continue;
    const active = player === operationsActive(s, id);
    const result = h.clubs[id]?.seasons[h.year];
    // 总监只在终审时仍在任才能领取这家球队的达标分、奖杯和处罚。
    const eligible = active && result?.rank;
    // 升降级及多年计划都可以改变本季排名目标，不能回到开档数据库的名次。
    let met = 0;
    if (eligible) {
      const board = player ? s.board : currentClubBoard(s, id, result.league);
      if (result.rank <= board.target_max_rank) met = 12;
    }
    const titles = eligible
      ? Object.values(h.champions[h.year] ?? {}).filter((team) => team === id)
          .length * 10
      : 0;
    const finance = player ? s : footballWorld(s).clubs[id];
    const penalty =
      eligible &&
      (player
        ? s.audit?.ffpLimited || s.audit?.ffpPenalty
        : finance?.ffpMargin < 0)
        ? 12
        : 0;
    const points = Math.round((contribution.points / contribution.games) * 10);
    const net = clamp(Math.round(contribution.net / 5), -8, 8);
    scores.push({
      key,
      name: player ? "你" : historyName(id) + "总监",
      score: met + titles + points + net - penalty,
      reason: `任内${contribution.games}场 +${points} · 达标 +${met} · 奖杯 +${titles} · 交易净额 €${round1(contribution.net)}M（${net}） · 财政 −${penalty}`,
    });
  }
  return scores.sort(awardOrder)[0] ?? null;
}
const worldPrizes = {
  gold: "金球奖", worldBest: "世界足球先生", youth: "金童奖", europeanGoldenBoot: "欧洲金靴奖",
  goldenGlove: "雅辛奖 · 金手套", playmaker: "年度助攻王", breakthrough: "U23 突破奖",
  veteran: "最佳老将", coachOfYear: "年度最佳主帅", director: "年度最佳总监",
};
const leaguePrizes = {
  goldenBoot: "联赛金靴", assistKing: "联赛助攻王", cleanSheetKing: "联赛金手套",
  leagueMvp: "联赛 MVP", leagueYoung: "联赛最佳年轻球员", leagueCoach: "联赛最佳主帅",
};

function awardEntry(p: AwardCandidate, score: number, reason: string) {
  return { key: p.key, name: p.name, clubId: p.clubId, score: round1(score), reason };
}
function leaderAward(pool: AwardCandidate[], metric: BoardMetric) {
  const top = rankPlayers(pool, metric)[0];
  if (!top) return null;
  const unit = metric === "goals" ? "球" : metric === "assists" ? "助攻" : "零封";
  const value = boardValue(top, metric);
  return awardEntry(top, value, `${top.games}场 ${value}${unit} · 场均 ${(value / top.games).toFixed(2)}`);
}

function teamAwards(s, h: HeritageState) {
  const milestones: SeasonBadge[] = [];
  const coaches = [];
  const year = h.year;
  for (const [clubId, club] of Object.entries(h.clubs)) {
    const row = club.seasons[year];
    const titles = Object.entries(h.champions[year] ?? {}).filter(([, winner]) => winner === clubId);
    const badge = (title: string) => milestones.push({ year, clubId, title });
    for (const [name] of titles) badge(name + "冠军");
    if (titles.length >= 3) badge("三冠王");
    else if (titles.length === 2) badge("双冠王");
    if (!row?.rank) continue;
    if (row.euroStreak === 3) badge("连续三季参加欧战");
    if (operationsActive(s, clubId) && s.sponsor?.amount >= 100 && s.sponsor.tailPaid && !s.sponsor.collapsed) {
      badge("单季赞助到账破亿");
    }
    const league = row.league;
    const champion = h.champions[year]?.[league] === clubId;
    if (champion) {
      if (row.losses === 0 && row.rounds === (row.size - 1) * 2) badge("不败冠军");
      if (row.points >= 100) badge("百分夺冠");
      const streak = club.streaks?.[0]?.count;
      if (streak === 3 || streak === 5) badge(streak === 3 ? "三连冠" : "五连冠");
      const top = DOMESTIC_PAIR[league]?.top;
      if (isSecondTier(league) && footballWorld(s).domestic?.next?.[top]?.includes(clubId)) {
        badge("升级冠军");
      }
    }
    const previous = club.seasons[year - 1];
    const promoted = previous && isSecondTier(previous.league) && !isSecondTier(league);
    const excess = row.target - row.rank;
    if (excess >= 5 || (promoted && row.rank <= row.size / 2)) badge("黑马奇迹奖");
    const coach = club.coaches?.at(-1);
    if (!coach || coach.until || !row.target || !row.rounds) continue;
    coaches.push({
      key: coach.id, name: coach.name, league, clubId,
      score: excess * 3 + titles.length * 18 + round1((row.points ?? 0) / row.rounds),
      reason: `${historyName(clubId)} · 目标第${row.target}，实际第${row.rank} · ${titles.length}冠`,
    });
  }
  return { milestones, coaches: coaches.sort(awardOrder) };
}

function directorPrizes(s, h: HeritageState) {
  const prizes: DirectorPrize[] = [];
  const signings = [];
  const academies = [];
  for (const [clubId, club] of Object.entries(h.clubs)) {
    const row = club.seasons[h.year];
    if (!row) continue;
    let games = 0;
    let promoted = 0;
    for (const [key, person] of Object.entries(club.people)) {
      if (person.year !== h.year) continue;
      const [played, goals, assists] = person.season;
      if (person.youth) {
        games += played;
        if (person.total[0] === played) promoted++;
      }
      const deal = h.signings?.[key];
      if (deal?.clubId !== clubId) continue;
      const clean = person.season[8];
      const performance = played + 3 * (goals + assists + clean);
      // 转会费单位为百万欧元。免签最多加成 50%，€10M 时减半，避免低价压过悬殊的表现差距。
      const valueBonus = 0.5 / (1 + deal.fee / 10);
      const score = performance * (1 + valueBonus);
      signings.push({
        key, clubId, own: deal.own,
        score,
        reason: `${person.name} · €${deal.fee}M · ${played}场 ${goals}球${assists}助 ${clean}零封` +
          ` · 表现 ${performance} 分 · 性价比 +${round1(valueBonus * 100)}% · 综合 ${round1(score)} 分`,
      });
    }
    const sales = round1(h.academySales?.[clubId] ?? 0);
    if (games || sales) academies.push({
      key: clubId, clubId, own: operationsActive(s, clubId),
      score: games + promoted * 5 + sales,
      reason: `青训 ${games} 出场 · ${promoted} 人首秀 · 出售 €${sales}M`,
    });
  }
  const grant = (winner, title: string) => {
    if (!winner) return;
    const { clubId, own, reason } = winner;
    prizes.push({ key: own ? "player" : clubId, name: historyName(clubId), clubId, title, reason });
  };
  grant(signings.sort(awardOrder)[0], "点石成金 · 最佳引援");
  if (h.sale) prizes.push(h.sale);
  grant(academies.sort(awardOrder)[0], "青训摇篮奖");
  const row = h.clubs[s.clubId]?.seasons[h.year];
  if (operationsActive(s, s.clubId) && row?.rank <= row?.target) {
    let tenure = 0;
    for (const term of [...s.career.director.history].reverse()) {
      if (term.club !== s.clubName) break;
      tenure++;
    }
    if (tenure === 3 || tenure === 5) {
      grant({
        clubId: s.clubId, own: true, reason: `连续执掌 ${tenure} 季 · 第${row.rank}名达标`,
      }, tenure === 3 ? "忠魂总监" : "传奇总监勋章");
    }
  }
  return prizes;
}

// 终审只结算一次。全赛事个人奖、联赛榜首和下一季溢价都归档到这份快照。
function computeSeasonAwards(s, h: HeritageState) {
  const players = collectCandidates(h);
  const ranked = scoreAwardPool(players);
  const unique = new Map<string, any>();
  for (const item of ranked) if (!unique.has(item.key)) unique.set(item.key, item);
  const podium = [...unique.values()].slice(0, 3);
  const { milestones, coaches } = teamAwards(s, h);
  const leaguePlayers = collectCandidates(h, undefined, "*");
  const young = (p) => h.ages[p.key] > 0 && h.ages[p.key] < 21;
  const eligible = new Set(players.filter(p => p.games >= p.threshold).map(p => p.key));
  // 用同届最高效率和杯赛贡献归一化，避免小样本的场均值挤掉团队分。
  const contenders = players.filter(p => p.leagueGames > 0);
  let bestRate = 0;
  let bestCup = 0;
  for (const p of contenders) {
    bestRate = Math.max(bestRate, p.leagueImpact / p.leagueGames);
    bestCup = Math.max(bestCup, p.cupImpact);
  }
  const worldBest = contenders.map(p => {
    const rate = p.leagueImpact / p.leagueGames;
    const score = (bestRate ? 45 * rate / bestRate : 0) +
      (bestCup ? 40 * p.cupImpact / bestCup : 0) + 15 * Math.min(1, p.titles);
    return awardEntry(p, score,
      `联赛场均贡献 ${rate.toFixed(2)} · 杯赛进球、助攻及零封共 ${p.cupImpact} 次 · ${p.titles}冠`);
  }).sort(awardOrder)[0] ?? null;
  const boot = leaguePlayers.filter(p => p.weighted > 0).map(p =>
    awardEntry(p, p.weighted, `联赛 ${p.goals} 球 · 五大联赛 ×2，其他 ×1.5，折合 ${p.weighted} 分`),
  ).sort(awardOrder)[0] ?? null;
  const bonuses: Record<string, number> = {};
  const boost = (winner, pct: number) => {
    if (winner) bonuses[winner.key] = Math.max(bonuses[winner.key] ?? 0, pct);
  };
  const byLeague = {};
  for (const league of LEAGUES) {
    const pool = collectCandidates(h, undefined, league);
    const scores = scoreAwardPool(pool);
    const awards = {
      goldenBoot: leaderAward(pool, "goals"),
      assistKing: leaderAward(pool, "assists"),
      cleanSheetKing: leaderAward(pool, "clean"),
      leagueMvp: scores[0] ?? null,
      leagueYoung: scores.find(young) ?? null,
      leagueCoach: coaches.find(c => c.league === league) ?? null,
    };
    byLeague[league] = awards;
    boost(awards.goldenBoot, 8);
    boost(awards.leagueMvp, 9);
  }
  const results = {
    count: players.length, gold: podium[0] ?? null, goldPodium: podium, worldBest,
    youth: ranked.find(young) ?? null, europeanGoldenBoot: boot,
    goldenGlove: leaderAward(leaguePlayers, "clean"),
    playmaker: leaderAward(leaguePlayers, "assists"),
    breakthrough: ranked.find(p => h.ages[p.key] >= 21 && h.ages[p.key] <= 23) ?? null,
    veteran: ranked.find(p => h.ages[p.key] >= 32 && eligible.has(p.key)) ?? null,
    coachOfYear: coaches[0] ?? null, eleven: historyEleven(ranked),
    director: bestDirector(s, h), directorAwards: directorPrizes(s, h),
    byLeague, milestones, bonuses,
  };
  boost(results.gold, 15);
  boost(worldBest, 12);
  boost(boot, 10);
  for (const winner of [results.youth, results.goldenGlove, results.playmaker, results.breakthrough, results.veteran]) {
    boost(winner, 8);
  }
  return results;
}

function archiveHonors(s, h: HeritageState, results: ReturnType<typeof computeSeasonAwards>) {
  for (const badge of results.milestones) {
    (clubHeritage(h, badge.clubId).milestones ??= []).push(badge);
  }
  const personal = (s.career.director.personalHonors ??= []);
  const titles = results.directorAwards.filter(item => item.key === "player");
  if (results.director?.key === "player") {
    titles.push({ ...results.director, clubId: s.clubId, title: worldPrizes.director });
  }
  for (const item of titles) personal.push({ ...item, year: h.year });
  if (!operationsActive(s, s.clubId)) return;
  for (const p of s.squad) {
    const key = worldPersonKey(p);
    const labels = playerPrizeNames(results, key);
    if (labels.length) remember(s, labels.join("、"), p, "年度荣誉", undefined, true);
  }
  const badges = results.milestones.filter(b => b.clubId === s.clubId).map(b => b.title);
  const honors = badges.concat(titles.map(t => t.title));
  if (honors.length) remember(s, honors.join("、"), null, "年度荣誉", undefined, true);
  if (results.gold) {
    addNews(s, "board", "年度颁奖", `${results.gold.name} 摘得金球奖`, results.gold.reason, "good");
  }
}

function playerPrizeNames(results, key: string) {
  const names = [];
  const place = results.goldPodium?.findIndex(entry => entry.key === key);
  if (place === 1 || place === 2) names.push(place === 1 ? "金球亚军" : "金球季军");
  for (const [field, label] of Object.entries(worldPrizes)) {
    if (field !== "director" && field !== "coachOfYear" && results[field]?.key === key) names.push(label);
  }
  for (const [league, awards] of Object.entries(results.byLeague ?? {})) {
    for (const [field, label] of Object.entries(leaguePrizes)) {
      if (field !== "leagueCoach" && awards[field]?.key === key) names.push(league + label);
    }
  }
  return names;
}

function finishHeritage(s) {
  const h = heritage(s);
  if (h.awards[h.year]) return;
  if (!s.scenario && !footballWorld(s).migrated) {
    for (const league of LEAGUES) {
      const table = domesticTable(s, league);
      for (const row of table) {
        if (row.p === 0) continue;
        const club = clubHeritage(h, row.clubId);
        const entry = (club.seasons[h.year] ??= { league });
        Object.assign(entry, {
          rank: row.rank, size: table.length, rounds: row.p, points: row.pts, losses: row.l,
        });
      }
    }
  } else if (s.audit) {
    const club = clubHeritage(h, s.clubId);
    club.seasons[h.year] ??= { league: s.league };
    club.seasons[h.year].rank = s.audit.finalRank;
    if (s.audit.finalRank === 1) recordLeagueChampion(s, s.league, s.clubId);
  }
  // 直接读取已生成的欧冠、欧联签表，纳入杯赛顺延和卫冕席位。
  const cups = footballWorld(s).competitions;
  if (cups?.season === h.year) {
    for (const id of [...cups.ucl.teams, ...cups.uel.teams]) {
      const seasons = h.clubs[id]?.seasons;
      if (seasons?.[h.year]) seasons[h.year].euroStreak = 1 + (seasons[h.year - 1]?.euroStreak ?? 0);
    }
  }
  for (const id in h.clubs) freezeClubSeason(h, id);
  const results = computeSeasonAwards(s, h);
  h.awards[h.year] = results;
  archiveHonors(s, h, results);
}

// 路径包含筛选和页长，点进档案再返回时保留当前榜单。
function playerBoard(s, page: string) {
  const [, , field = "goals", range = "local", period = "season", size = "25"] = page.split(":");
  const metric = field as BoardMetric;
  const total = period === "all";
  const league = range === "local" ? s.league : "*";
  const pool = collectCandidates(heritage(s), undefined, league, total);
  const ranked = rankPlayers(pool, metric, total);
  const limit = Number(size);
  const path = (m: string, r: string, p: string, n = 25) => `history:leaders:${m}:${r}:${p}:${n}`;
  const options = [
    Object.entries(boardLabels).map(([m, label]) => ({
      label, active: metric === m, page: path(m, range, period),
    })),
    [
      { label: "本联赛", active: range === "local", page: path(metric, "local", period) },
      { label: "全部联赛", active: range === "world", page: path(metric, "world", period) },
      { label: "本赛季", active: !total, page: path(metric, range, "season") },
      { label: "历史累计", active: total, page: path(metric, range, "all") },
    ],
  ];
  const rows = ranked.slice(0, limit).map((p, i) => {
    const value = boardValue(p, metric);
    return {
      ...p, rank: i + 1, value, mine: p.clubId === s.clubId,
      club: CLUB_STYLE[p.clubId]?.short ?? historyName(p.clubId),
      rate: metric === "games" ? ((p.goals + p.assists) / p.games).toFixed(2) : (value / p.games).toFixed(2),
      page: `history:profile:${encodeURIComponent(p.key)}:${metric}:${range}:${period}:${limit}`,
    };
  });
  const more = ranked.length > limit ? path(metric, range, period, limit + 25) : "";
  const title = (league === "*" ? "全部联赛" : league) + " · " + boardLabels[metric];
  return { title, metric, options, rows, more };
}

function playerArchive(s, page: string) {
  const [, , encoded, ...filters] = page.split(":");
  const key = decodeURIComponent(encoded);
  const h = heritage(s);
  const lines: string[] = [];
  const member = worldMember(s, key);
  if (member) {
    const p = member.player;
    lines.push(`${p.name} · ${p.position} · ${p.age} 岁 · ${historyName(member.clubId)}`);
    lines.push(`能力 ${p.ability} · 身价 €${p.market_value_m}M · 声望 ${effectivePlayerRenown(p)}`);
  }
  for (const [id, club] of Object.entries(h.clubs)) {
    const person = club.people[key];
    if (!person) continue;
    const [games, goals, assists] = person.total;
    lines.push(`${person.name} · ${historyName(id)} · 各项赛事 ${games}场 ${goals}球 ${assists}助 ${person.total[8]}零封`);
  }
  for (const [year, awards] of Object.entries(h.awards)) {
    const titles = playerPrizeNames(awards, key);
    if (titles.length) lines.push(`S${year} · ${titles.join("、")}`);
  }
  return { lines, back: "history:leaders:" + filters.join(":") };
}

function seasonAwardGroups(results, league: string) {
  const world = Object.entries(worldPrizes).map(([key, label]) => ({ label, winner: results[key] }));
  world.splice(1, 0,
    { label: "金球亚军", winner: results.goldPodium?.[1] },
    { label: "金球季军", winner: results.goldPodium?.[2] },
  );
  const local = Object.entries(leaguePrizes).map(([key, label]) => ({
    label, winner: results.byLeague?.[league]?.[key],
  }));
  const directors = (results.directorAwards ?? []).map(item => ({ label: item.title, winner: item }));
  const teams = new Map<string, string[]>();
  for (const badge of results.milestones ?? []) {
    if (!teams.has(badge.clubId)) teams.set(badge.clubId, []);
    teams.get(badge.clubId).push(badge.title);
  }
  const clubs = [...teams].map(([id, entries]) => ({
    label: historyName(id), winner: { name: entries.join(" · ") },
  }));
  return [
    { title: "世界个人大奖", items: world },
    { title: league + " · 联赛奖项", items: local },
    { title: "总监荣誉", items: directors },
    { title: "球队荣誉与里程碑", items: clubs },
  ];
}

function historyDesk(s, page: string, add: DeskAdd) {
  const h = heritage(s);
  const [, section, arg, season] = page.split(":");
  if (section === "leaders") {
    const board = playerBoard(s, page);
    add(board.title);
    for (const group of board.options) {
      for (const filter of group) add((filter.active ? "✓ " : "") + filter.label, null, filter.page);
    }
    if (!board.rows.length) add("暂无符合条件的联赛出场记录");
    for (const p of board.rows) {
      const count = board.metric === "games" ? `${p.goals}球${p.assists}助${p.clean}零封` : p.value;
      add(`${p.rank}. ${p.mine ? "★" : ""}${p.name} · ${p.club} · ${p.games}场 · ${count} · 场均 ${p.rate}`, null, p.page);
    }
    if (board.more) add("再显示 25 人", null, board.more);
    return;
  }
  if (section === "profile") {
    const archive = playerArchive(s, page);
    add("返回球员榜", null, archive.back);
    for (const line of archive.lines) add(line);
    return;
  }
  const year = Number(season) || h.year;
  const id =
    section === "league" || section === "awards" ? s.clubId : arg || s.clubId;
  const club = h.clubs[id];
  const name = historyName(id);
  const link = (target: string) => `history:${target}:${id}`;
  function seasons(path: string) {
    if (year > Math.ceil(h.start / 12))
      add("上一季", null, path + ":" + (year - 1));
    if (year < h.year) add("下一季", null, path + ":" + (year + 1));
  }
  function showWinner(label: string, winner) {
    add(
      label +
        " · " +
        (winner?.name ?? "暂无评选记录") +
        (winner?.score != null ? ` · ${winner.score} 分` : ""),
    );
    if (winner?.reason) add(winner.reason);
  }
  function showRecords(records: HistoryLeader[]) {
    records.forEach(([value, entries], metric) => {
      add(historyMetrics[metric] + " · " + (value || "暂无"));
      for (const [key, match] of entries)
        add(club.people[key].name + " · " + historyMatchLabel(club, match));
    });
  }
  if (section === "league") {
    const league = arg;
    if (!league) {
      for (const competition of LEAGUES)
        add(competition, null, "history:league:" + competition);
      return;
    }
    add(
      `S${year} ${league} · 冠军 ${h.champions[year]?.[league] ? historyName(h.champions[year][league]) : "尚未结算"}`,
    );
    seasons("history:league:" + league);
    const teams = new Set(
      Object.keys(h.clubs).filter(
        (key) => h.clubs[key].seasons[year]?.league === league,
      ),
    );
    if (year === h.year) {
      for (const team of worldClubList(s))
        if (team.league === league) teams.add(team.clubId);
    }
    for (const key of teams) add(historyName(key), null, "history:club:" + key);
    return;
  }
  if (section === "awards") {
    add(`S${year} 年度颁奖`);
    const league = arg && arg !== "world" ? arg : s.league;
    seasons("history:awards:" + league);
    const results = h.awards[year];
    if (!results) {
      add("本季排名终审后颁奖");
      return;
    }
    for (const group of seasonAwardGroups(results, league)) {
      add(group.title);
      if (!group.items.length) add("暂无评选记录");
      for (const item of group.items) showWinner(item.label, item.winner);
    }
    for (const competition of LEAGUES) {
      add(competition, null, `history:awards:${competition}:${year}`);
    }
    add("年度最佳阵容 · 4-3-3");
    for (const p of results.eleven ?? []) showWinner(historyRoles[p.role], p);
    return;
  }
  add(name + " · 历史馆");
  if (h.start > 1)
    add(`逐场记录从 ${operationDate(h.start)} 起，之前缺少出场和进球依据。`);
  if (!section || section === "club") {
    add("按赛事和俱乐部查看", null, "history:league");
    add("年度颁奖", null, "history:awards");
    add("球员榜", null, "history:leaders");
    add("历届冠军与排名", null, link("titles"));
    add("主帅任期与转会纪录", null, link("terms"));
    add("球员纪录", null, link("records"));
    add("队史最佳阵容", null, link("xi"));
    add("旧将反戈", null, link("revenge"));
    add("王朝称号", null, link("dynasty"));
    return;
  }
  add("返回" + name + "历史馆", null, link("club"));
  if (!club) {
    add("本队暂无记录");
    return;
  }
  const result = club.seasons[year];
  if (section === "titles") {
    for (const item of club.milestones ?? []) {
      if (item.year === year) add("荣誉 · " + item.title);
    }
    add(
      `S${year} · ${result?.league ?? "暂无赛季记录"} · ${result?.rank ? "第 " + result.rank + " 名" : "待终审"}`,
    );
    seasons(link("titles"));
    for (const [league, winner] of Object.entries(h.champions[year] ?? {})) {
      add(
        league + "冠军 · " + historyName(winner) + (winner === id ? " ★" : ""),
      );
    }
    add("队史奖杯");
    for (const [y, competitions] of Object.entries(h.champions)) {
      for (const [league, team] of Object.entries(competitions))
        if (team === id) add("S" + y + " · " + league + "冠军");
    }
  } else if (section === "terms") {
    add("主帅任期");
    for (const t of club.coaches ?? []) {
      add(
        `${t.name} · ${operationDate(t.from)} 至${t.until ? operationDate(t.until) : "今"}`,
      );
    }
    for (const side of ["buys", "sales"] as const) {
      const entries = Object.entries(club[side] ?? {}).sort(
        (a, b) => b[1].fee - a[1].fee,
      );
      add(
        (side === "buys" ? "最高价引进" : "最高价出售") +
          (entries.length ? " · 固定总价" : " · 暂无"),
      );
      for (const [y, player] of entries) {
        add(
          `S${y} · ${player.name} · ${historyName(player.other)} · €${player.fee}M`,
        );
      }
    }
  } else if (section === "records") {
    add("队史累计 · 正式比赛");
    showRecords(historyLeaders(club));
    add(`S${year} 单季`);
    seasons(link("records"));
    if (result?.leaders) showRecords(readRecords(h, year, result.leaders));
    else if (year === h.year) showRecords(historyLeaders(club, year));
    else add("无记录");
  } else if (section === "xi") {
    const best = historyEleven(scoreAwardPool(collectCandidates(h, id)));
    for (const p of best) showWinner(historyRoles[p.role], p);
  } else if (section === "revenge") {
    const incidents = h.revenge.filter((r) => r.from === id || r.to === id);
    if (!incidents.length) add("暂无旧将反戈记录");
    for (const item of incidents)
      add(historyMatchLabel(h.clubs[item.to], item.match) + " · " + item.text);
  } else if (section === "dynasty") {
    const labels = [
      "连冠王朝 · 顶级联赛冠军",
      `青训王朝 · 每季${dynastyRules.academy}名本队青训各联赛出场${dynastyRules.leagueGames}次`,
      "破纪录王朝 · 严格刷新队史单季出场、进球或助攻纪录",
    ];
    labels.forEach((label, i) => {
      const streak = club.streaks?.[i];
      add(label);
      add(
        `连续 ${streak?.last < h.year - 1 ? 0 : (streak?.count ?? 0)}/${dynastyRules.years} 季 · ${streak?.first ? "S" + streak.first + " 首次达成" : "尚未获得"}`,
      );
    });
    seasons(link("dynasty"));
    if (result?.leaders) {
      add(
        `S${year} ${result.league} 第${result.rank ?? "—"}名 · 达标青训 ${result.academy} 人 · 刷新纪录 ${result.broken.map((i) => historyMetrics[i]).join("、") || "无"}`,
      );
    }
  }
}
