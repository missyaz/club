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
interface HistoryPerson {
  name: string;
  total: HistoryStats;
  year: number;
  season: HistoryStats;
  youth?: boolean;
}
type HistoryLeader = [value: number, matches: [string, number][]];
interface ClubHeritage {
  people: Record<string, HistoryPerson>;
  coaches?: { id: string; name: string; from: number; until?: number }[];
  buys?: Record<number, TransferMark>;
  sales?: Record<number, TransferMark>;
  seasons: Record<
    number,
    {
      league: string;
      rank?: number;
      leaders?: string;
      academy?: number;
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
    h.year = year;
    h.played = {};
    h.directors = {};
    h.ages = {};
  }
  return h;
}
function clubHeritage(h: HeritageState, id: string): ClubHeritage {
  return (h.clubs[id] ??= { people: {}, seasons: {} });
}
// 开季只冻结评选需要的年龄和在任主帅，球员可以在首次登场前转会或过生日。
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
      for (const p of worldRoster(s, id)) {
        if (p.age > 0 && p.age < 21) h.ages[worldPersonKey(p)] = p.age;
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
// 轮次编码仅在球队内解释，1`46 为联赛，90 起为该队杯赛的原始节点编号。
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
  if (match % 100 < 90) line[10]++;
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
  club.seasons[h.year] ??= { league };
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
      person.year = h.year;
      person.name = p.name;
      person.season = emptyHistoryStats();
    }
    if (p.academyClub === id) person.youth = true;
    if (p.age > 0 && p.age < 21) h.ages[key] ??= p.age;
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
  games: number;
  goals: number;
  assists: number;
  clean: number;
  team: number;
  positions: number;
}
function collectCandidates(h: HeritageState, only?: string) {
  const pool = new Map<string, AwardCandidate>();
  const clubs = only ? [only] : Object.keys(h.clubs);
  for (const id of clubs) {
    const club = h.clubs[id];
    const rank = club.seasons[h.year]?.rank;
    const team =
      only || !rank ? 0 : rank === 1 ? 15 : rank <= 4 ? 8 : rank <= 10 ? 4 : 0;
    for (const key in club.people) {
      const person = club.people[key];
      if (!only && person.year !== h.year) continue;
      const stats = only ? person.total : person.season;
      const player = pool.get(key) ?? {
        key,
        name: person.name,
        games: 0,
        goals: 0,
        assists: 0,
        clean: 0,
        team: 0,
        positions: 0,
      };
      player.games += stats[0];
      player.goals += stats[1];
      player.assists += stats[2];
      player.clean += stats[8];
      player.positions |= stats[9];
      player.team += stats[0] * team;
      pool.set(key, player);
    }
  }
  return [...pool.values()];
}
function awardOrder(a, b) {
  return b.score - a.score || (a.key < b.key ? -1 : a.key === b.key ? 0 : 1);
}
function scoreAwardPool(candidates: AwardCandidate[]) {
  // 不同位置看重的贡献不同。跨队赛季的排名分按真实出场占比加权。
  const scored = [];
  for (const p of candidates) {
    const team = Math.round(p.team / p.games);
    for (let role = 0; role < 4; role++) {
      if (!(p.positions & (1 << role))) continue;
      const attack =
        p.goals * (role === 3 ? 3 : 4) + p.assists * (role === 2 ? 4 : 2);
      const defense = p.clean * (role < 2 ? 4 : 0);
      const score = p.games + attack + defense + team;
      scored.push({
        key: p.key,
        name: p.name,
        role,
        score,
        reason: `${p.games}场 · ${p.goals}球${p.assists}助 +${attack} · ${p.clean}零封 +${defense} · 战绩 +${team}`,
      });
    }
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
function finishHeritage(s) {
  const h = heritage(s);
  if (h.awards[h.year]) return;
  if (!s.scenario && !footballWorld(s).migrated) {
    for (const league of LEAGUES) {
      for (const row of domesticTable(s, league)) {
        if (row.p === 0) continue;
        const club = clubHeritage(h, row.clubId);
        (club.seasons[h.year] ??= { league }).rank = row.rank;
      }
    }
  } else if (s.audit) {
    const club = clubHeritage(h, s.clubId);
    club.seasons[h.year] ??= { league: s.league };
    club.seasons[h.year].rank = s.audit.finalRank;
    if (s.audit.finalRank === 1) recordLeagueChampion(s, s.league, s.clubId);
  }
  for (const id in h.clubs) freezeClubSeason(h, id);
  const players = collectCandidates(h);
  const ranked = scoreAwardPool(players);
  h.awards[h.year] = {
    count: players.length,
    gold: ranked[0] ?? null,
    youth: ranked.find((p) => h.ages[p.key] > 0 && h.ages[p.key] < 21) ?? null,
    eleven: historyEleven(ranked),
    director: bestDirector(s, h),
  };
}

function historyDesk(s, page: string, add: DeskAdd) {
  const h = heritage(s);
  const [, section, arg, season] = page.split(":");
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
        (winner?.name ?? "空缺") +
        (winner?.reason ? ` · ${winner.score} 分` : ""),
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
    seasons("history:awards:world");
    const results = h.awards[year];
    if (!results) {
      add("本季排名终审后颁奖");
      return;
    }
    add(
      `${results.count} 名有正式出场记录的球员。金童限季初未满 21 岁，按实际位置评分，同分按身份编号排序。`,
    );
    showWinner("金球奖", results.gold);
    showWinner("金童奖", results.youth);
    add("最佳总监按本人任内战绩、合约目标、奖杯、交易和财政处罚评选。");
    showWinner("最佳总监", results.director);
    add("年度最佳阵容 · 4-3-3");
    for (const p of results.eleven) showWinner(historyRoles[p.role], p);
    return;
  }
  add(name + " · 历史馆");
  if (h.start > 1)
    add(`逐场记录从 ${operationDate(h.start)} 起，之前缺少出场和进球依据。`);
  if (!section || section === "club") {
    add("按赛事和俱乐部查看", null, "history:league");
    add("年度颁奖", null, "history:awards");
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
