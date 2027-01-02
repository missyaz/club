// 杯赛共享世界赛历。签表按世界种子、赛季、赛事和阶段派生，浏览页面不消耗随机数。
type CupKind = "ucl" | "uel" | "domestic_cup";
type MatchVenue = "home" | "away" | "neutral";
interface CupFixture {
  stage: number;
  homeId: string;
  awayId: string;
  neutral: boolean;
  hg?: number;
  ag?: number;
  winner?: string;
  incidents?: string[];
  penWinner?: string;
}
interface CupBracket {
  kind: CupKind;
  name: string;
  teams: string[];
  pots?: string[][];
  holder?: string;
  rounds: CupFixture[][];
  qualified?: string[];
  champion?: string;
  selected?: CupFixture[];
}
interface WorldCompetitions {
  season: number;
  ucl: CupBracket;
  uel: CupBracket;
  domesticCups: Record<string, CupBracket>;
}

const CUP_STAGES = [6, 7, 9, 9, 10, 11];
const NATIONAL_STAGES = [5, 6, 7, 8, 10, 11];
const CUP_NAMES = {
  英超: "足总杯", 西甲: "国王杯", 意甲: "意大利杯", 德甲: "德国杯",
  法甲: "法国杯", 葡超: "葡萄牙杯", 荷甲: "荷兰杯", 中超: "足协杯",
};
const EURO_PLACES = { 英超: 4, 西甲: 4, 意甲: 4, 德甲: 4, 法甲: 3, 葡超: 2, 荷甲: 2 };

function cupCountry(id: string): string {
  return DOMESTIC_PAIR[CLUB_BY_ID[id]?.league ?? "英冠"].top;
}

function worldCompetitions(s): WorldCompetitions {
  const sim = footballWorld(s);
  if (sim.competitions?.season === sim.year) return sim.competitions;
  const coef: Record<string, number> = sim.euroCoef ??= {};
  const previous = heritage(s).champions[sim.year - 1] ?? {};
  const order: Record<string, string[]> = {};
  const domesticCups: Record<string, CupBracket> = {};
  for (const league of LEAGUES) {
    const members: string[] = sim.domestic?.groups[league].members ?? openingDivisions[league];
    const last: string[] = sim.orders?.[league] ?? [];
    for (const id of members) {
      if (CLUB_BY_ID[id]) coef[id] ??= round1(worldReputation(s, id) / 100);
    }
    // 上季留级队按终榜排列，升降级补位队排在其后。
    order[league] = [
      ...last.filter((id) => members.includes(id)),
      ...members.filter((id) => !last.includes(id)).sort((a, b) => (coef[b] ?? 0) - (coef[a] ?? 0)),
    ];
  }
  for (const { top, lower } of DOMESTIC_PAIRS) {
    domesticCups[top] = {
      kind: "domestic_cup", name: CUP_NAMES[top],
      teams: [...order[top], ...order[lower]], rounds: [],
    };
  }
  const leagues = Object.keys(EURO_PLACES);
  const topTeams = leagues.flatMap((lg) => order[lg]);
  const byCoef = (a: string, b: string) => coef[b] - coef[a];
  const ucl = leagues.flatMap((lg) => order[lg].slice(0, EURO_PLACES[lg]));
  const eligible = (id: string) => topTeams.includes(id) && !ucl.includes(id);
  const holders = [previous.欧冠, previous.欧联];
  const extra = holders.find(eligible) ??
    leagues.map((lg) => order[lg][4]).filter(eligible).sort(byCoef)[0];
  ucl.push(extra);

  // 杯赛席位不得挤掉同国联赛第一顺位。重复、降级或次级冠军的席位顺延。
  const uel: string[] = [];
  const available = (id: string) => eligible(id) && !uel.includes(id);
  for (const lg of leagues) {
    const winner = previous[CUP_NAMES[lg]];
    uel.push(order[lg].find(available));
    if (available(winner)) uel.push(winner);
    else uel.push(order[lg].find(available));
  }
  while (uel.length < 16) {
    const candidates = leagues.map((lg) => order[lg].find(available));
    uel.push(candidates.sort(byCoef)[0]);
  }
  const champions = leagues.map((lg) => order[lg][0]);
  function europe(kind: CupKind, name: string, teams: string[]): CupBracket {
    const holder = previous[name];
    const size = teams.length / 4;
    const priority = (id: string) => id === holder ? 2 : Number(champions.includes(id));
    const ranked = teams.slice().sort((a, b) => priority(b) - priority(a) || byCoef(a, b));
    const rest = ranked.slice(size).sort(byCoef);
    const pots = [ranked.slice(0, size), rest.slice(0, size), rest.slice(size, 2 * size), rest.slice(2 * size)];
    return { kind, name, holder, teams, pots, rounds: [] };
  }
  return sim.competitions = {
    season: sim.year, domesticCups,
    ucl: europe("ucl", "欧冠", ucl),
    uel: europe("uel", "欧联", uel),
  };
}

function cupShuffle(ids: string[], random: () => number) {
  const pool = ids.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool;
}

function cupOpponent(game: CupFixture, id: string) {
  return game.homeId === id ? game.awayId : game.awayId === id ? game.homeId : null;
}

function cupDraw(s, cup: CupBracket, variant = 0): CupFixture[] {
  const stage = cup.rounds.length;
  const sim = footballWorld(s);
  const random = NEWGEN.stream([sim.seed, sim.year, cup.name, stage, variant].join("/"));
  const national = cup.kind === "domestic_cup";
  const last = cup.rounds.at(-1);
  const matches: CupFixture[] = [];
  // 首轮统一抽出哪一半档位先坐镇主场。第二轮仍跨上下半区，逐队换边。
  const upperAway = !national && stage === 0 &&
    NEWGEN.stream([sim.seed, sim.year, cup.name, "venue"].join("/"))() < 0.5;
  const wasHome = (id: string) => last?.some((g) => g.homeId === id);
  function pair(a: string, b: string) {
    const lowerA = isSecondTier(worldLeague(s, a));
    const lowerB = isSecondTier(worldLeague(s, b));
    let swap = !national && stage === 0 ? upperAway : random() < 0.5;
    if (national && stage <= 2 && lowerA !== lowerB) swap = lowerB;
    if (!national && stage > 0 && wasHome(a) !== wasHome(b)) swap = wasHome(a);
    const [homeId, awayId] = swap ? [b, a] : [a, b];
    matches.push({ stage, homeId, awayId, neutral: stage === 5 });
  }

  if (national || stage >= 3) {
    const count = 2 * (cup.teams.length - 32);
    const entrants = stage === 0
      ? cup.teams.slice(cup.teams.length - count)
      : stage === 1
        ? [...cup.teams.slice(0, cup.teams.length - count), ...last.map((g) => g.winner)]
        : last.map((g) => g.winner);
    const ids = cupShuffle(entrants, random);
    for (let i = 0; i < ids.length; i += 2) pair(ids[i], ids[i + 1]);
    return matches;
  }

  // 前两轮上两档对下两档。16 强按两场积分、净胜球、进球、赛季系数排种子。
  const ranked = stage === 2 ? cup.qualified : cup.pots.flat();
  const half = ranked.length / 2;
  const left = cupShuffle(ranked.slice(0, half), random);
  const right = cupShuffle(ranked.slice(half), random);
  const met = (a: string, b: string) =>
    cup.rounds.some((round) => round.some((g) => cupOpponent(g, a) === b));

  // 从可选对手最少的球队开始，通过增广路径回溯重排，避免贪心抽到死局。
  function matching(allowReplay: boolean) {
    const choices = new Map(left.map((id) => [id, right.filter((other) =>
      cupCountry(id) !== cupCountry(other) && (allowReplay || !met(id, other)))]));
    const assigned = new Map<string, string>();
    function place(id: string, tried: Set<string>): boolean {
      for (const other of choices.get(id)) {
        if (tried.has(other)) continue;
        tried.add(other);
        if (!assigned.has(other) || place(assigned.get(other), tried)) {
          assigned.set(other, id);
          return true;
        }
      }
      return false;
    }
    left.sort((a, b) => choices.get(a).length - choices.get(b).length);
    return left.every((id) => place(id, new Set())) ? assigned : null;
  }
  const assignments = matching(false) ?? (stage === 2 ? matching(true) : null);
  if (!assignments) throw Error(cup.name + "同国回避无法配对");
  for (const [b, a] of assignments) pair(a, b);
  return matches;
}

// 只给模型看己方对手和场地。完整签表始终由本地种子生成。
function upcomingDraws(s) {
  if (s.scenario || footballWorld(s).unemployed || footballWorld(s).migrated) return [];
  const world = worldCompetitions(s);
  const cups = [world.ucl, world.uel, world.domesticCups[DOMESTIC_PAIR[s.league].top]];
  const ties = footballWorld(s).terms.map((t) => t.clubId);
  return cups.flatMap((cup) => {
    const dates = cup.kind === "domestic_cup" ? NATIONAL_STAGES : CUP_STAGES;
    if (cup.selected || dates[cup.rounds.length] !== s.round + 1 || !cup.teams.includes(s.clubId))
      return [];
    const options = [0, 1, 2].map((index) => {
      const games = cupDraw(s, cup, index);
      const game = games.find((g) => cupOpponent(g, s.clubId));
      if (!game) return null;
      const id = cupOpponent(game, s.clubId);
      const venue = game.neutral ? "中立场" : game.homeId === s.clubId ? "主场" : "客场";
      const derby = derbyGroups.some((group) => group.includes(id) && group.includes(s.clubId));
      const note = [derby && "德比", ties.includes(id) && "旧主重逢",
        cup.pots && "第" + (1 + cup.pots.findIndex((pot) => pot.includes(id))) + "档"].filter(Boolean).join(" · ");
      return { games, id, summary: { index, opponent: historyName(id), venue, note } };
    });
    return options.every(Boolean) ? [{ cup, options }] : [];
  });
}

// 单项赛事单独锁定。非法序号与缺席的回应统一选第零套。
function selectCupDraw(s, index: number, comment: string, kind?: CupKind) {
  for (const { cup, options } of upcomingDraws(s)) {
    if (kind && cup.kind !== kind) continue;
    const choice = options[Number.isInteger(index) && index >= 0 && index < 3 ? index : 0];
    cup.selected = choice.games;
    const { opponent, venue, note } = choice.summary;
    const signals = opponentSignals(s, choice.id);
    remember(s, cup.name + "抽签 · " + venue + "对阵" + opponent, null, "比赛");
    addNews(s, "match", "抽签仪式", cup.name + " · " + venue + "对阵" + opponent,
      [note, ...signals, comment].filter(Boolean).join(" · ") || "签表已确定，准备下一场比赛。", "info");
  }
}

function cupStandings(s, cup: CupBracket) {
  const scores = new Map(cup.teams.map((id) => [id, { pts: 0, gd: 0, gf: 0 }]));
  for (const g of cup.rounds.flat()) {
    for (const id of [g.homeId, g.awayId]) {
      const row = scores.get(id);
      const goals = id === g.homeId ? g.hg : g.ag;
      row.pts += g.hg === g.ag ? 1 : g.winner === id ? 3 : 0;
      row.gd += 2 * goals - g.hg - g.ag;
      row.gf += goals;
    }
  }
  const coef = footballWorld(s).euroCoef;
  return cup.teams.slice().sort((a, b) => {
    const x = scores.get(a);
    const y = scores.get(b);
    return y.pts - x.pts || y.gd - x.gd || y.gf - x.gf || coef[b] - coef[a];
  }).slice(0, 16);
}

function ensureCompetitions(s) {
  if (!s) return;
  if (!Array.isArray(s.pendingBosman)) s.pendingBosman = [];
  if (!Array.isArray(s.bosmanTargets)) s.bosmanTargets = [];
  if (
    !s.deadlineBoard ||
    s.deadlineBoard.season !== s.season ||
    s.deadlineBoard.round !== s.round
  ) {
    if (![4, 8].includes(s.round)) s.deadlineBoard = null;
  }
  const sim = footballWorld(s);
  if (sim.unemployed) {
    worldCompetitions(s);
    return;
  }
  if (!s.cupRun || s.cupRun.season !== s.season || !s.domesticCupRun ||
      s.cupRun.clubId !== s.clubId || sim.competitions?.season !== sim.year) {
    const prior = s.cupRun;
    initCupRun(s);
    // 旧档只沿用已结算节点和奖金。新赛制无资格的队伍不能保留虚构的待赛轮次。
    if (prior?.season === s.season && !prior.clubId && prior.stageIdx > 0) {
      const run = s.cupRun;
      run.legacy = true;
      run.stageIdx = prior.stageIdx;
      run.earnedM = prior.earnedM;
      run.won = prior.won;
      run.eliminated = prior.eliminated || !run.qualified;
      run.nodes.splice(0, prior.stageIdx, ...prior.nodes.slice(0, prior.stageIdx));
    }
  }
}

function initCupRun(s) {
  const world = worldCompetitions(s);
  const euro = [world.ucl, world.uel].find((cup) => cup.teams.includes(s.clubId));
  const local = world.domesticCups[DOMESTIC_PAIR[s.league].top];
  s.cupRun = cupView(s, euro);
  s.domesticCupRun = cupView(s, local);
}

function cupView(s, cup?: CupBracket) {
  const national = cup?.kind === "domestic_cup";
  const labels = [national ? "资格轮" : "联赛阶段一", national ? "32强" : "联赛阶段二", "16强", "8强", "半决赛", "决赛"];
  const prizes = national ? [0.2, 0.4, 0.6, 1, 2, 4]
    : cup?.kind === "ucl" ? [10, 12, 14, 16, 18, 20] : [10, 10, 11, 12, 13, 15];
  const view = {
    season: s.season, clubId: s.clubId, name: cup?.name ?? "本季未获欧战资格",
    isUCL: cup?.kind === "ucl", qualified: !!cup, stageIdx: 0, won: false,
    eliminated: !cup, earnedM: 0, pot: cup?.pots ? cup.pots.findIndex((p) => p.includes(s.clubId)) + 1 : undefined,
    nodes: cup ? (national ? NATIONAL_STAGES : CUP_STAGES).map((round, i) => ({
      round, label: labels[i], prizeM: prizes[i], status: "pending", opponent: null, score: null,
    })) : [],
  };
  // 轮空名单在赛季开始就已确定，不能让资格轮给轮空队叠加双赛疲劳。
  if (national && cup.teams.indexOf(s.clubId) < 64 - cup.teams.length) {
    view.nodes[0].status = "bye";
  }
  // 中途接任只恢复赛况，不能重发奖金或重复登记出场。
  cup?.rounds.forEach((games, stage) => updateCupView(s, cup, stage, games, view, false));
  return view;
}

function updateCupView(s, cup: CupBracket, stage: number, games: CupFixture[], run, settle: boolean, appearance?) {
  if (run.legacy && stage < run.stageIdx) return null;
  if (run.eliminated || run.won) return null;
  const game = games.find((g) => cupOpponent(g, s.clubId));
  const node = run.nodes[stage];
  const national = cup.kind === "domestic_cup";
  run.stageIdx = stage + 1;
  if (!game) {
    if (national && stage === 0) node.status = "bye";
    else run.eliminated = true;
    return null;
  }
  const home = game.homeId === s.clubId;
  const gf = home ? game.hg : game.ag;
  const ga = home ? game.ag : game.hg;
  const won = game.winner === s.clubId;
  const result = won ? "W" : game.winner ? "L" : "D";
  const opponentId = cupOpponent(game, s.clubId);
  const opponent = historyName(opponentId);
  const score = gf + "-" + ga + (game.penWinner ? won ? "（点胜）" : "（点负）" : "");
  Object.assign(node, {
    incidents: game.incidents ?? [],
    opponentId, opponent, gf, ga, score, result,
    venue: game.neutral ? "neutral" : home ? "home" : "away",
    status: won ? "won" : result === "D" ? "draw" : "lost",
  });
  // 两场联赛阶段均须踢完，欧联 16 队全部进入淘汰赛，以积分决定种子。
  run.eliminated = !national && stage < 2
    ? stage === 1 && !cup.qualified.includes(s.clubId) : !won;
  run.won = stage === 5 && won;
  const prize = won ? node.prizeM : 0;
  run.earnedM = round1(run.earnedM + prize);
  if (!settle) return node;
  Object.assign(node, appearance);
  recordCupHistory(s, stage, node, run);
  if (prize) {
    s.cash = round1(s.cash + prize);
    s.ffpMargin = round1(s.ffpMargin + round1(prize * 0.7));
    recordLedger(s, cup.name + node.label + "奖金", prize);
  }
  if (run.won) {
    s.trust = clamp(s.trust + 4, 0, 100);
    const badge = cup.name + "冠军";
    if (!s.career.achievements.includes(badge)) s.career.achievements.push(badge);
    s.career.milestones.push({
      season: s.season, club: s.clubName, type: "cup", text: s.clubName + " " + badge,
    });
  }
  if (run.won) shiftFanMood(s, 1, cup.name + "夺冠");
  const status = run.won ? "夺冠" : run.eliminated ? "出局" : !national && !stage ? "首战" : "晋级";
  const venue = game.neutral ? "中立场" : home ? "主场" : "客场";
  // 仅由真实结算节点写入，回放历史轮次不再发奖、不再写记忆。
  remember(s, [cup.name + node.label, venue + "对阵" + opponent, score, status,
    "奖金 €" + prize + "M", ...node.incidents].join(" · "), null, "比赛", undefined, run.won);
  addNews(s, "match", cup.name + status, node.label + " · " + venue + "对阵" + opponent + " " + score,
    ["本场奖金 €" + prize + "M，累计 €" + run.earnedM + "M。", ...node.incidents].join(" · "),
    run.eliminated ? "warn" : won ? "good" : "info");
  if (s.round >= 10) buildVipBoxReport(s, s.lastWindow);
  return node;
}

function playCupStage(s, cup: CupBracket, stage: number, settle: boolean) {
  const national = cup.kind === "domestic_cup";
  const sim = footballWorld(s);
  const cursor = s.matchDay?.cup;
  const selected = cursor?.selected ?? !!cup.selected;
  const games: CupFixture[] = cursor?.games ?? cup.selected ?? cupDraw(s, cup);
  delete cup.selected;
  const stream = NEWGEN.stream([sim.seed, sim.year, cup.name, "score", stage].join("/"));
  const random = matchStream(stream, cursor?.random);
  let timeline: MatchTimeline;
  let appearance;
  for (let index = cursor?.index ?? 0; index < games.length; index++) {
    const g = games[index];
    const managed = !sim.unemployed && !!cupOpponent(g, s.clubId);
    // 跨国对手和同联赛球队逐人模拟，其他赛场沿用同一套战力和比分规则。
    const prepare = (id: string) => {
      const league = worldLeague(s, id);
      if (!CLUB_BY_ID[id]) return domesticSide(s, league, id);
      worldClub(s, id);
      const world = worldCompetitions(s);
      const threeFronts = world.ucl.teams.includes(id) || world.uel.teams.includes(id);
      const detailed = managed || league === s.league || threeFronts || sim.clubs[id].reputation >= 8000;
      return matchSide(s, id, league, true, detailed, false, cup.kind);
    };
    const host = prepare(g.homeId);
    const guest = prepare(g.awayId);
    const run = national ? s.domesticCupRun : s.cupRun;
    const meta = managed && settle ? {
      kind: cup.kind, round: stage + 1, neutral: g.neutral,
      competition: cup.name, label: run.nodes[stage].label,
      focus: !national ? "欧战" : stage >= 4 ? "杯赛关键战" : "",
    } : undefined;
    const match = playFixture(s, host, guest, random, cup, undefined, meta);
    if (meta && s.liveMatch?.phase === "idle") {
      // 本轮已结束的其它场次随签表保存，读档后直接从本队所在位置继续。
      s.matchDay.cup = { index, selected, games, random: random.used, name: cup.name };
      return null;
    }
    if (cursor && managed) delete s.matchDay.cup;
    g.hg = match.hg;
    g.ag = match.ag;
    if (match.notes.length) g.incidents = match.notes;
    if (g.hg !== g.ag) g.winner = g.hg > g.ag ? g.homeId : g.awayId;
    if (match.penaltyWinner) g.winner = g.penWinner = match.penaltyWinner;
    if (!settle) continue;
    if (managed) {
      const home = g.homeId === s.clubId;
      // 离线快进可能跳过抽签仪式，此时以最终落定的签表补记对阵。
      if (!selected) {
        const venue = g.neutral ? "中立场" : home ? "主场" : "客场";
        remember(s, cup.name + "抽签 · " + venue + "对阵" +
          historyName(cupOpponent(g, s.clubId)), null, "比赛");
      }
      timeline = match.timeline;
      const swaps = home ? match.left.swaps : match.right.swaps;
      appearance = recordFixture(s, (national ? "national-" : "cup-") + stage,
        home ? g.hg : g.ag, home ? host.sel : guest.sel, [...swaps.values()],
        matchScorers(match.timeline, home ? 0 : 1, true));
    }
    match.finish();
    settleCupTickets(s, cup, g);
  }
  cup.rounds.push(games);
  if (!national && stage === 1) cup.qualified = cupStandings(s, cup);
  if (stage === 5) {
    cup.champion = games[0].winner;
    if (settle) recordLeagueChampion(s, cup.name, cup.champion);
    // 在任队由 updateCupView 发放同样的夺冠支持度，历史回放不重复发奖。
    if (settle && !operationsActive(s, cup.champion) && CLUB_BY_ID[cup.champion]) {
      changeClubFans(s, cup.champion, 10, cup.name + "夺冠");
    }
    if (!national) {
      // 只在决赛完成后滚动一次，避免读档或同轮第二场重复加分。
      for (const id of cup.teams) {
        const played = cup.rounds.flat().filter((g) => cupOpponent(g, id));
        const wins = played.filter((g) => g.winner === id).length;
        sim.euroCoef[id] = round1(sim.euroCoef[id] * 0.85 +
          (played.length + wins * 2) * (cup.kind === "ucl" ? 1.5 : 1));
      }
    }
  }
  if (sim.unemployed || !cup.teams.includes(s.clubId)) return null;
  const node = updateCupView(s, cup, stage, games, national ? s.domesticCupRun : s.cupRun, settle, appearance);
  // 决赛的看台反应在颁奖时落定。补全历史签表和轮空都没有本场时间轴。
  if (timeline) commitTimeline(s, timeline);
  return node;
}

function tickCupRound(s) {
  if (s.liveMatch && (!s.matchDay.cup || s.liveMatch.phase !== "full_time")) return null;
  ensureCompetitions(s);
  const world = worldCompetitions(s);
  let playerGame = null;
  for (const cup of [world.ucl, world.uel, ...Object.values(world.domesticCups)]) {
    if (s.matchDay?.cup && s.matchDay.cup.name !== cup.name) continue;
    const dates = cup.kind === "domestic_cup" ? NATIONAL_STAGES : CUP_STAGES;
    // 旧档缺少的背景轮次只补签表，不追发收入、奖金或场次统计。
    while (dates[cup.rounds.length] < s.round)
      playCupStage(s, cup, cup.rounds.length, false);
    if (dates[cup.rounds.length] !== s.round) continue;
    const game = playCupStage(s, cup, cup.rounds.length, true);
    if (s.liveMatch) return null;
    playerGame ??= game;
  }
  return playerGame;
}

function cupGoals(r, lambda) {
  // 逆变换抽取泊松进球数。极大均值可拆成独立泊松变量相加，避免指数下溢。
  let goals = 0;
  while (lambda > 0) {
    const mean = Math.min(32, lambda);
    lambda -= mean;
    let probability = Math.exp(-mean);
    let draw = r();
    let k = 0;
    while (draw >= probability) {
      draw -= probability;
      k++;
      probability *= mean / k;
      if (k > mean && probability < Number.EPSILON) break;
    }
    goals += k;
  }
  return goals;
}

/* ---------- T04 / T08 6 小时多线截止日情报板 ---------- */
// 情报板与普通谈判共用一组买家。旧档已有竞价或总监已退出时，浏览不能重抽或代替出价。
function openDeadlineAuctions(s) {
  const board = s.deadlineBoard;
  if (!board || board.round !== s.round || !board.hoursLeft) return;
  for (const line of board.lines) {
    if (line.status !== "open" || line.buyout || !line.target) continue;
    const t = getTargetDef(s, line.target.player_id);
    if (t && !activeAuction(s, marketPerson(t)) && isTargetAvailable(s, t.player_id))
      openAuction(s, t, { forceRivals: line.kind === "hijack" });
  }
}

// 普通谈判也可能先行成交。同一人物的其他战线立即失效，不能再花时间加价或体检。
function closeDeadlineOffers(s, key: string, lostToRival?: string) {
  for (const line of s.deadlineBoard?.lines ?? []) {
    if (line.status !== "open" || !line.target) continue;
    const t = getTargetDef(s, line.target.player_id) ?? line.target;
    if (marketPerson(t) !== key) continue;
    line.status = lostToRival ? "lost" : "expired";
    line.outcome = lostToRival ?? t.name + " 已加盟本队";
  }
}

// 只提交当前战线的全额报价，不继承谈判桌上的分期、互换或附加条款。
function deadlineTerms(line, target) {
  const p = line.target;
  return {
    mode: "buy",
    targetId: p.player_id,
    fixedFee: line.fee,
    installmentYears: 0,
    years: line.buyout ? 1 : 3,
    wage: p.wage_k,
    role: line.buyout
      ? "常规主力"
      : target.desired_role ?? (p.ability >= 82 ? "常规主力" : "轮换奇兵"),
  };
}

// 两端展示与确认成交使用同一份待遇，改租后只展示租期义务。
function deadlineSummary(s, line) {
  if (!line.target) return "";
  const target = getTargetDef(s, line.target.player_id) ?? line.target;
  const terms = deadlineTerms(line, target);
  const wages = contractWages(s, terms.wage);
  const rivals = line.buyout ? "" : auctionSummary(s, target, true);
  return [
    "周薪 €" + terms.wage + "K · " + terms.role + " · " + terms.years + " 年",
    wages.block || wages.detail,
    rivals && "竞争报价 · " + rivals,
  ].filter(Boolean).join("。");
}

function generateDeadlineBoard(s) {
  if (![4, 8].includes(s.round) || s.gameOver) {
    s.deadlineBoard = null;
    return null;
  }
  if (
    s.deadlineBoard &&
    s.deadlineBoard.season === s.season &&
    s.deadlineBoard.round === s.round
  )
    return s.deadlineBoard;
  const r = seasonRandom(s, "deadline-" + s.round);
  if (!Array.isArray(s.director.recentDeadlinePids))
    s.director.recentDeadlinePids = [];
  const recentSet = new Set<string>(s.director.recentDeadlinePids);
  const availAll = allMarketTargets(s).filter((t) =>
    isTargetAvailable(s, t.player_id),
  );
  const availWilling = availAll.filter((t) => transferWillingness(s, t).allowed);
  const availBuy = availWilling.filter(
    (t) =>
      t.marketCategory !== "loan" && !isWindowTransferred(s, marketPerson(t)),
  );
  // 从全库各俱乐部真实阵容动态抽选适配声望与实力的截胡目标，避免反复出现法蒂/奥尔班或低级联赛球员
  const clubRepForDl = effectiveClubRep(s);
  const clubAvgAb =
    s.squad && s.squad.length
      ? s.squad
          .slice()
          .sort((a, b) => b.ability - a.ability)
          .slice(0, 11)
          .reduce((acc, p) => acc + (p.ability || 65), 0) /
        Math.min(11, s.squad.length)
      : 72;
  const minHijackAb = Math.max(60, Math.round(clubAvgAb - 9));
  const budgetCap = Math.max(15, round1(usableCash(s) * 1.5));
  const worldCands: any[] = [];
  for (const { clubId } of worldClubList(s)) {
    if (clubId === s.clubId) continue;
    const cDef = CLUB_BY_ID[clubId];
    if (!cDef) continue;
    const repDiff = (cDef.reputation || 6000) - clubRepForDl;
    if (repDiff > 1300 || repDiff < -1600) continue;
    for (const p of worldRoster(s, clubId)) {
      if (p.incoming || p.retired || p.age < 19 || p.age > 30) continue;
      if ((p.ability || 0) < minHijackAb) continue;
      if (p.market_value_m > budgetCap) continue;
      const key = worldPersonKey(p);
      if (recentSet.has(key) || isWindowTransferred(s, key)) continue;
      if (alreadyRegistered(s, p)) continue;
      worldCands.push({ p, clubId });
    }
  }
  const freshStatic = availBuy.filter((t) => !recentSet.has(marketPerson(t)));
  let focus: any = null;
  if (worldCands.length >= 6 && r() < 0.78) {
    const pickEntry = worldCands[Math.floor(r() * worldCands.length)];
    const rawFocus = seniorTarget(s, pickEntry.p, pickEntry.clubId);
    const pubId = publishTarget(s, rawFocus);
    focus = getTargetDef(s, pubId) || rawFocus;
  } else if (freshStatic.length) {
    focus = freshStatic[Math.floor(r() * freshStatic.length)];
  } else if (availBuy.length) {
    focus = availBuy[Math.floor(r() * availBuy.length)];
  } else if (availWilling.length) {
    focus = availWilling[Math.floor(r() * availWilling.length)];
  } else if (availAll.length) {
    focus = availAll[Math.floor(r() * availAll.length)];
  } else {
    focus = NEWGEN.makeScoutProspect(s, "eredivisie");
  }
  if (focus) {
    const fKey = marketPerson(focus);
    if (fKey) {
      s.director.recentDeadlinePids.unshift(fKey);
      if (s.director.recentDeadlinePids.length > 16)
        s.director.recentDeadlinePids.length = 16;
    }
  }
  const focusFee = round1(
    Math.max(
      8,
      (focus.asking_fee_m
        ? effectiveAskingFee(s, focus)
        : focus.fair_value_m || 20) + 6,
    ),
  );
  const hijackRivals = pickBuyerClubs(s, focus, r, 2, {
    excludeNames: [focus.source_club_name],
    minBudget: Math.max(8, focusFee * 0.6),
  });
  const hijackRivalNames =
    hijackRivals.map((c) => c.display_name).join("/") || "联赛竞争对手";
  const hijackTitle = hijackRivals.some((c) => (c.reputation || 0) >= 8100)
    ? "豪门截胡预警"
    : hijackRivals.some((c) => (c.reputation || 0) >= 7000)
      ? "欧战劲旅截胡"
      : "同级对手截胡";

  const blindRaw = NEWGEN.makeScoutProspect(
    s,
    r() < 0.5 ? "south_america" : "primeira",
  );
  const blindFair = calcMarketValue(blindRaw);
  const blindFee = round1(blindFair * 0.5);
  const clubRepNow = effectiveClubRep(s);
  const blindCap = clubRepNow >= 8000 ? 88 : clubRepNow >= 6800 ? 82 : 76;
  const blindAbility = clamp(blindRaw.ability + 6, 66, blindCap);
  const blindPotential = Math.max(
    blindAbility,
    clamp(blindRaw.potential + 4, 74, Math.min(94, blindCap + 8)),
  );

  const saleCands = s.squad
    .filter(
      (p) =>
        !p.incoming &&
        !s.saleBlocked[p.player_id] &&
        !isSameWindowTransferred(s, p),
    )
    .sort((a, b) => b.market_value_m - a.market_value_m);
  const sellTarget =
    saleCands[Math.min(1, saleCands.length - 1)] || saleCands[0];
  let sellOffer = 0;
  let sellBidderName = "海外劲旅";
  let sellBidTitle = "压哨重金求购主力";
  let sellPremiumPct = 28;
  if (sellTarget) {
    const sellRenown = effectivePlayerRenown(sellTarget);
    const sellAb = Number(sellTarget.ability || 70);
    const matchedBuyer = pickBuyerClubs(s, sellTarget, r, 1, {
      minBudget: Math.max(8, sellTarget.market_value_m),
    })[0];
    if (sellTarget.age >= 29 && sellRenown >= 6800 && r() < 0.45) {
      sellBidderName = "沙特豪门";
      sellBidTitle = "沙特豪门压哨砸主力";
      sellPremiumPct = 40;
    } else if (sellRenown >= 7200 || sellAb >= 82) {
      sellBidderName = matchedBuyer?.display_name || "欧洲豪门";
      sellBidTitle = "豪门压哨砸主力";
      sellPremiumPct = 40;
    } else {
      sellBidderName = matchedBuyer?.display_name || "联赛竞争对手";
      sellBidTitle = "压哨重金求购主力";
      sellPremiumPct = 28;
    }
    sellOffer = round1(
      Math.max(10, sellTarget.market_value_m * (1 + sellPremiumPct / 100)),
    );
  }

  const lines: any[] = [
    {
      id: "hijack",
      kind: "hijack",
      hours: 2,
      title: hijackTitle,
      rivalClubs: hijackRivals.map((c) => c.display_name),
      desc: `${focus.name}（${focus.position} · ${focus.age}岁）遭 ${hijackRivalNames} 抬价抢人，将比较转会费和个人待遇。`,
      fee: focusFee,
      target: {
        player_id: focus.player_id,
        source_uid: focus.source_uid ?? null,
        source_club_name: focus.source_club_name,
        nation: focus.nation,
        renown: focus.renown,
        honorPct: focus.honorPct,
        name: focus.name,
        position: focus.position,
        ...(focus.pos_prof ? { pos_prof: { ...focus.pos_prof } } : {}),
        age: focus.age,
        ability: focus.true_ability ?? focus.ability,
        potential: focus.potential,
        market_value_m: focus.fair_value_m ?? focus.market_value_m ?? blindFair,
        wage_k: focus.desired_wage_k ?? focus.wage_k ?? 60,
        tactic_tags: (focus.tactic_tags || ["高位逼抢"]).slice(),
        traits: (focus.traits || []).slice(),
        is_newgen: !!focus.is_newgen,
        potential_range: focus.potential_range || null,
      },
      acceptLabel: `提交报价 €${focusFee}M`,
      declineLabel: "果断止损",
      status: "open",
      outcome: "",
    },
    {
      id: "blindbox",
      kind: "blindbox",
      hours: 2,
      title: "半价盲盒大牌",
      desc: `海外豪门急甩 ${blindRaw.name}（${blindRaw.position} · ${blindRaw.age}岁），估值 €${blindFair}M 现价仅 €${blindFee}M，但无暇深度体检。`,
      fee: blindFee,
      riskInjury: r() < 0.35,
      target: {
        player_id: `dl_${s.season}_${s.round}_bb`,
        source_uid: null,
        name: blindRaw.name,
        position: blindRaw.position,
        ...(blindRaw.pos_prof ? { pos_prof: { ...blindRaw.pos_prof } } : {}),
        age: blindRaw.age,
        ability: blindAbility,
        potential: blindPotential,
        market_value_m: blindFair,
        wage_k: round1(Math.max(40, (blindRaw.wage_k || 40) * 1.15)),
        tactic_tags: (blindRaw.tactic_tags || ["传控渗透"]).slice(),
        traits: (blindRaw.traits || []).slice(),
        is_newgen: true,
        potential_range: blindRaw.potential_range || null,
      },
      acceptLabel: `压哨抄底 €${blindFee}M`,
      declineLabel: "规避风险",
      status: "open",
      outcome: "",
    },
  ];
  if (sellTarget && s.squad.length > 5) {
    lines.push({
      id: "bid",
      kind: "bid",
      hours: 2,
      title: sellBidTitle,
      buyerName: sellBidderName,
      desc: `${sellBidderName} 压哨报价 €${sellOffer}M（溢价 ${sellPremiumPct}%）全款收购 ${sellTarget.name}（现估值 €${sellTarget.market_value_m}M）。`,
      fee: sellOffer,
      playerId: sellTarget.player_id,
      playerName: sellTarget.name,
      acceptLabel: `套现血赚 +€${sellOffer}M`,
      declineLabel: "硬气留人",
      status: "open",
      outcome: "",
    });
  }
  s.deadlineBoard = {
    season: s.season,
    round: s.round,
    hoursLeft: 6,
    lines,
  };
  openDeadlineAuctions(s);
  return s.deadlineBoard;
}

function resolveDeadlineLine(s, lineId, accept) {
  if (![4, 8].includes(s.round) || !s.deadlineBoard || s.gameOver)
    return { ok: false, message: "当前不在截止日情报板窗口。" };
  const board = s.deadlineBoard;
  const line = board.lines.find((l) => l.id === lineId);
  if (!line || line.status !== "open")
    return { ok: false, message: "该战线已处理。" };
  if (board.paused || board.hoursLeft <= 0)
    return { ok: false, message: "暂停或已关窗" };
  if (accept && line.target) {
    // 战线生成后也可能出现预签、外租或外交变化。先查实时状态，再决定是否发传真。
    const target = line.target;
    const source = getTargetDef(s, target.player_id) || target;
    if (rivalRefuses(s, source))
      return { ok: false, message: "双方关系破裂，对方拒绝交易" };
    if (
      targetReserved(s, target) ||
      (s.market[target.player_id] && !isTargetAvailable(s, target.player_id))
    )
      return { ok: false, message: "目标已不可签" };
    const why = dealRestriction(s, line.fee);
    if (why) return { ok: false, message: why };
    // 发传真前按全部必须支付的周薪预检，包括改租触发的顶薪补差。
    const wages = contractWages(s, target.wage_k);
    if (wages.block) return { ok: false, message: wages.block };
    if (wageRoom(s) < wages.change)
      return { ok: false, message: "周薪空间不足" + (wages.detail ? "，" + wages.detail : "") };
  }
  if (
    accept &&
    board.hoursLeft <= 1 &&
    !line.priority &&
    seasonRandom(s, "fax-" + s.round + lineId)() < 0.35
  ) {
    line.status = "expired";
    line.outcome = "传真超时";
    elapsedDeadline(s, 60000);
    return { ok: false, message: line.outcome };
  }
  // 最后一小时允许冒险传真，失败时耗尽余下时间。
  if (accept && board.hoursLeft > 1 && board.hoursLeft < line.hours)
    return { ok: false, message: "剩余倒计时不足，窗口即将关闭。" };

  if (!accept) {
    line.status = "declined";
    if (line.kind === "bid") {
      const star = findPlayer(s, line.playerId);
      if (star && star.age <= 22 && star.potential >= 82)
        addDelayedFlag(s, "wonderkid_head_turned", 5, 0.7, {
          pid: star.player_id,
        });
      s.trust = clamp(s.trust + 1, 0, 100);
      if (s.coach) s.coach.relation = clamp(s.coach.relation + 2, 0, 100);
      line.outcome = `拒绝高价留住 ${line.playerName}（信任 +1 · 关系 +2）`;
    } else line.outcome = `冷静止损，保留预算`;
    remember(s, "截止日 · " + line.title + " · " + line.outcome, null, "转会");
    return { ok: true, message: line.outcome };
  }

  if (line.kind === "hijack" || line.kind === "blindbox") {
    if (powerStage(s) >= 3)
      return { ok: false, message: "主帅全面夺权中，无法压哨引援。" };
    if (s.squad.length >= 30)
      return { ok: false, message: "一线队已满 30 人。" };
    if (usableCash(s) + 0.001 < line.fee)
      return { ok: false, message: `可用预算不足 €${line.fee}M。` };
    const t = line.target;
    const pid = t.player_id;
    const listed = getTargetDef(s, pid);
    const marketSource = listed ?? t;
    if (!line.buyout && isWindowTransferred(s, marketPerson(marketSource))) {
      return {
        ok: false,
        message: "该球员本转会窗已完成永久转会，同窗禁止连线转会。",
      };
    }
    const terms = deadlineTerms(line, marketSource);
    // 盲盒没有挂牌卖方，租借也不按永久转会竞价。挂牌引援和替代人选必须先取得双方同意。
    let deal: WorldDeal | null = null;
    if (listed && !line.buyout) {
      const ask = auctionAskingFee(s, listed);
      if (line.fee < ask)
        return { ok: false, message: "低于卖方要价 €" + ask + "M，请重新报价" };
      openAuction(s, listed, { forceRivals: line.kind === "hijack" });
      const purchase = preparePurchase(s, listed, terms, line.fee, line.fee, null);
      if (purchase.block) return { ok: false, message: purchase.block };
      deal = purchase.deal;
    }
    s.cash = round1(s.cash - line.fee);
    s.ffpMargin = round1(s.ffpMargin - line.fee);
    s.seasonStats.bought = round1((s.seasonStats.bought || 0) + line.fee);
    recordLedger(s, `截止日签约·${t.name}`, -line.fee);
    const p: any = {
      player_id: pid,
      source_uid: t.source_uid,
      nation: t.nation,
      renown: t.renown,
      source_club_name: t.source_club_name || null,
      name: t.name,
      position: t.position,
      ...(t.pos_prof ? { pos_prof: { ...t.pos_prof } } : {}),
      age: t.age,
      ability: t.ability,
      potential: t.potential,
      honorPct: t.honorPct,
      market_value_m: calcMarketValue({ ...t, contract_years: terms.years }),
      wage_k: terms.wage,
      contract_years: terms.years,
      role_promise: terms.role,
      tactic_tags: t.tactic_tags.slice(),
      traits: t.traits.slice(),
      origin: "transfer",
      signedSeason: s.season,
      signedWindow: currentWindowKey(s),
      sellOnPercent: 0,
      releaseClause: false,
      bonusClause: false,
      bonusAmount: 0,
      hiddenInjury: !!line.riskInjury,
      injuryRevealed: false,
      injuredRounds: 0,
      sourceId: pid,
      is_newgen: !!t.is_newgen,
      potential_range: t.potential_range || null,
    };
    if (s.market[t.player_id]) s.market[t.player_id].signed = true;
    markSourceUidUsed(s, t.source_uid);
    s.career.director.deadline = (s.career.director.deadline || 0) + 1;
    p.cost = line.fee;
    if (line.buyout)
      p.incoming = {
        mode: "option",
        price: line.buyout,
        season: s.season,
        exercise: false,
      };
    attachMember(s, p, marketSource);
    s.squad.push(p);
    joinClub(s, p, "截止日压哨签约");
    line.status = "accepted";
    if (p.incoming) completeMarketArrival(s, p, marketSource, line.fee);
    else completePurchase(s, deal, p, line.fee);
    closeTargetNegotiation(s, marketSource);
    s.lastSigning = { name: p.name, fee: line.fee, pid: p.player_id };
    if (line.riskInjury)
      addDelayedFlag(s, "injury_bomb", 2, 0.72, {
        pid: p.player_id,
        playerName: p.name,
      });
    const ownerNote = ownerSigningHook(s, p, terms.years);
    recordFanRoast(s, p, line.fee);
    elapsedDeadline(s, line.hours * 60000);
    line.outcome = `压哨签下 ${p.name}（−€${line.fee}M）${line.riskInjury ? "，体检仓促似有隐患" : ""}${ownerNote ? " · " + ownerNote : ""}`;
    remember(s, "截止日 · " + (p.incoming ? "租入" : "签约") +
      (p.source_club_name ? "自" + p.source_club_name : "") + " · €" + line.fee +
      "M，周薪 €" + p.wage_k + "K，" + p.contract_years + " 年", p, "转会", undefined, line.fee >= 30);
    addNews(
      s,
      "transfer",
      "截止日快讯",
      line.title + " · 官宣",
      line.outcome,
      "good",
    );
    syncDominion(s);
    checkFailures(s);
    return { ok: true, message: line.outcome };
  }

  // 出售核心后保留两小时寻找替代人选。
  const p = findPlayer(s, line.playerId);
  if (!p || s.squad.length <= 4)
    return { ok: false, message: "该球员已不在阵中或人数不足。" };
  if (isSameWindowTransferred(s, p))
    return {
      ok: false,
      message: "本转会窗刚加盟的新援不可同窗二次永久转出，可先安排外租。",
    };
  if (powerStage(s) >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT))
    return { ok: false, message: "权力瓜分阶段：禁止出售主帅嫡系。" };
  p.destination = line.buyerName || "压哨豪门";
  removePlayer(s, p.player_id);
  const sellOnPct = Number(p.sellOnPercent) || 0;
  const clawback = sellOnPct > 0 ? round1((line.fee * sellOnPct) / 100) : 0;
  const netCash = round1(line.fee - clawback);
  recordSigningSale(s, p, netCash);
  outsideTransfer(s, p, "sale", line.fee);
  s.cash = round1(s.cash + netCash);
  s.ffpMargin = round1(s.ffpMargin + netCash);
  s.seasonStats.sold = round1((s.seasonStats.sold || 0) + line.fee);
  recordLedger(s, `截止日出售·${p.name}`, line.fee);
  if (clawback > 0) recordLedger(s, "原东家二转分成", -clawback);
  s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
  if (isBelovedPlayer(p)) shiftFanMood(s, -1, `压哨出售 ${p.name}`);
  const ownerNote = ownerSaleHook(s, p, netCash);
  line.status = "accepted";
  s.career.director.deadline = (s.career.director.deadline || 0) + 1;
  elapsedDeadline(s, line.hours * 60000);
  registerPendingBuyouts(s);
  const backup = availableTargets(s).find((t) => t.position === p.position);
  if (backup && board.hoursLeft > 0) {
    board.lines.push({
      id: "replacement",
      kind: "hijack",
      hours: 1,
      title: "紧急替代 · 限时 2 小时",
      expiresAt: Math.max(0, board.hoursLeft - 2),
      status: "open",
      desc: backup.name + " · " + backup.position,
      fee: effectiveAskingFee(s, backup),
      target: {
        ...backup,
        ability: backup.true_ability,
        wage_k: backup.desired_wage_k,
      },
      acceptLabel: "签入 €" + effectiveAskingFee(s, backup) + "M",
      declineLabel: "放弃",
    });
    openDeadlineAuctions(s);
  }
  line.outcome = `压哨套现 ${p.name}（+€${netCash}M，氛围 −3）${ownerNote ? " · " + ownerNote : ""}`;
  remember(s, "截止日出售至" + p.destination + " · €" + line.fee +
    "M，二转分成 €" + clawback + "M，实收 €" + netCash + "M", p, "转会", undefined, line.fee >= 30);
  addNews(
    s,
    "transfer",
    "截止日快讯",
    line.title + " · 成交",
    line.outcome,
    "warn",
  );
  syncDominion(s);
  checkFailures(s);
  return { ok: true, message: line.outcome };
}

/* ---------- T08 免签暗战 ---------- */
function generateBosmanTargets(s) {
  if (s.round !== 8 || s.gameOver) return [];
  if (s.bosmanSeason === s.season && s.bosmanTargets.length)
    return s.bosmanTargets;
  const r = seasonRandom(s, "bosman");
  // 免签也以当季生效的合同为准，不让底库中已经转会或决定挂靴的人重新出现，并优先产出本队声望可触及目标。
  const rawPool = [];
  for (const { club_id: id } of CLUBS_DB.clubs) {
    if (id === s.clubId) continue;
    for (const p of worldRoster(s, id)) {
      if (p.contract_years !== 1 || p.incoming || p.retirement || p.age >= 40) continue;
      if (p.source_uid == null || isSourceUidUsed(s, p.source_uid)) continue;
      if (s.director.transferred?.includes(sourceUidOf(p))) continue;
      if (s.squad.some((x) => sourceUidOf(x) === sourceUidOf(p))) continue;
      rawPool.push({ player: p, club: id });
    }
  }
  const willingPool = rawPool.filter(({ player: p }) =>
    transferWillingness(s, p).allowed,
  );
  const pool = (willingPool.length >= 3 ? willingPool : rawPool).slice();
  const clubRep = effectiveClubRep(s);
  const list = [];
  for (let i = 0; i < 3 && pool.length; i++) {
    const { player: raw, club } = pool.splice(Math.floor(r() * pool.length), 1)[0];
    const age = raw.age;
    const ability = raw.ability;
    const potential = raw.potential;
    const wageK = raw.wage_k;
    const signingBonusM = round1(
      Math.max(1, 3 + Math.floor((ability - 75) * 0.7)) *
        (s.career.director.skills.finance ? 0.85 : 1),
    );
    const probe = { ...raw, age };
    const rivalObj = pickBuyerClubs(s, probe, r, 1, {
      excludeIds: [club],
      excludeNames: [raw.source_club_name],
    })[0];
    const rivalClub = rivalObj ? rivalObj.display_name : "海外劲旅";
    const rivalClubRep = rivalObj
      ? Number(rivalObj.reputation) || clubRep
      : effectivePlayerRenown(probe);
    const rivalFactor = round1(
      clamp(1.0 + (rivalClubRep - clubRep) / 4000 + (r() - 0.35) * 0.25, 0.88, 1.45),
    );
    list.push({
      id: `bos_${s.season}_${i + 1}`,
      source_uid: raw.source_uid,
      contractClub: club,
      nation: raw.nation,
      renown: raw.renown,
      rival: rivalFactor,
      rivalClub,
      rivalClubRep,
      name: raw.name,
      position: raw.position,
      ...(raw.pos_prof ? { pos_prof: { ...raw.pos_prof } } : {}),
      age,
      ability,
      potential,
      market_value_m: realisticDbMarketValue(age, ability, potential, raw.position, 0),
      wage_k: wageK,
      signingBonusM,
      tactic_tags: (raw.tactic_tags || ["高位逼抢"]).slice(),
      traits: (raw.traits || []).slice(),
      signed: false,
    });
  }
  s.bosmanSeason = s.season;
  s.bosmanTargets = list;
  return list;
}

function signBosmanTarget(
  s,
  targetId,
  offer?: { bonus: number; wage: number; role: string },
) {
  if (s.round !== 8 || s.gameOver || deadlineBlocked(s))
    return { ok: false, message: "免签仅在 T08 冬窗开放。" };
  if (powerStage(s) >= 3)
    return { ok: false, message: "主帅全面夺权中，无法接触免签球星。" };
  const t = (s.bosmanTargets || []).find((x) => x.id === targetId);
  if (!t || t.signed || t.lost || targetReserved(s, t))
    return { ok: false, message: "该免签目标已不可用" };
  const will = transferWillingness(s, t);
  if (!will.allowed) return { ok: false, message: will.reason };
  const blocked = dealRestriction(s, 0) || marketBlock(s, t);
  if (blocked) return { ok: false, message: blocked };
  const bonus = offer?.bonus ?? t.signingBonusM;
  const wage = offer?.wage ?? t.wage_k;
  if (!(bonus >= 0 && wage > 0) || usableCash(s) < bonus)
    return { ok: false, message: "请核对签字费和周薪" };
  // 西甲预签按整批未报到的承诺工资计入，超帽前不消耗行动点和签字费。
  if (DOMESTIC_PAIR[s.league]?.top === "西甲") {
    const reserved = s.pendingBosman.reduce((sum, b) => sum + b.wage_k, 0);
    // 最高薪条款只算一次，按已承诺到队球员的最高周薪预留差额。
    const peak = Math.max(wage, ...s.pendingBosman.map((b) => b.wage_k));
    const restriction = ligaWageBlock(s, reserved + wage + contractWages(s, peak).extra);
    if (restriction) return { ok: false, message: restriction };
  }
  if (s.ap < 1) return { ok: false, message: "本回合 AP 不足（需 1 AP）。" };
  s.ap -= 1;
  if (
    offer &&
    (bonus / Math.max(1, t.signingBonusM) + wage / Math.max(1, t.wage_k)) / 2 +
      (offer.role === "绝对核心" ? 0.2 : 0) <
      t.rival
  ) {
    t.lost = true;
    remember(s, t.name + " 免签竞争失利，未支付签字费", null, "转会");
    return { ok: true, message: "球员选择了竞争对手，未支付签字费" };
  }
  t.signingBonusM = bonus;
  t.wage_k = wage;
  t.role = offer?.role;
  markSourceUidUsed(s, t.source_uid);
  s.cash = round1(s.cash - t.signingBonusM);
  s.ffpMargin = round1(s.ffpMargin - t.signingBonusM);
  recordLedger(s, `免签签字费·${t.name}`, -t.signingBonusM);
  t.signed = true;
  s.career.director.free = (s.career.director.free || 0) + 1;
  if (!Array.isArray(s.pendingBosman)) s.pendingBosman = [];
  s.pendingBosman.push({ ...copy(t), arrivalSeason: s.season + 1 });
  remember(s, "博斯曼预签 · 签字费 €" + bonus + "M，周薪 €" + wage +
    "K，约定下季加盟", { ...t, player_id: t.id }, "转会");
  addNews(
    s,
    "transfer",
    "免签",
    `提前锁定 ${t.name} 下季免签加盟！`,
    `支付签字费 €${t.signingBonusM}M（零转会费），${t.age}岁 ${t.position}（能力 ${t.ability}）将于第 ${s.season + 1} 季报道。`,
    "good",
  );
  return {
    ok: true,
    message: `已锁定 ${t.name}（签字费 −€${t.signingBonusM}M，第 ${s.season + 1} 季免转会费加盟）！`,
  };
}

function approachBosmanFromTarget(s, targetId: string) {
  if (s.round !== 8 || s.gameOver || deadlineBlocked(s))
    return { ok: false, message: "免签预签仅在 T08 冬窗开放。" };
  const t = getTargetDef(s, targetId);
  if (!t) return { ok: false, message: "目标不存在。" };
  const member = worldMember(s, marketPerson(t));
  const p = member?.player;
  const years = p?.contract_years ?? t.contract_years;
  if (years !== 1)
    return { ok: false, message: "仅合同剩 1 年的球员可在冬窗免签预签。" };
  if (member?.ownerId === s.clubId || targetReserved(s, t))
    return { ok: false, message: "该球员已不可预签。" };
  const will = transferWillingness(s, t);
  if (!will.allowed) return { ok: false, message: will.reason };
  ensureCompetitions(s);
  const existing = s.bosmanTargets.find(
    (b) =>
      (b.source_uid != null && b.source_uid === t.source_uid) ||
      b.id === "bos_target_" + t.player_id,
  );
  if (existing) {
    return {
      ok: true,
      id: existing.id,
      message: `${t.name} 已在免签暗战名单中，可直接报价抢签。`,
    };
  }
  const clubRep = effectiveClubRep(s);
  const r = seasonRandom(s, "bosman-add-" + t.player_id);
  const ability = Number(t.true_ability ?? t.ability ?? 72);
  const signingBonusM = round1(
    Math.max(1, 2.5 + Math.floor(Math.max(0, ability - 72) * 0.6)) *
      (s.career.director.skills.finance ? 0.85 : 1),
  );
  const sellerId = currentSeller(s, t);
  const rivalObj = pickBuyerClubs(s, t, r, 1, {
    excludeIds: sellerId ? [sellerId] : [],
    excludeNames: [t.source_club_name],
  })[0];
  const rivalClub = rivalObj ? rivalObj.display_name : "海外劲旅";
  const rivalClubRep = rivalObj
    ? Number(rivalObj.reputation) || clubRep
    : effectivePlayerRenown(t);
  const rivalFactor = round1(
    clamp(1.0 + (rivalClubRep - clubRep) / 4000 + (r() - 0.35) * 0.25, 0.88, 1.4),
  );
  const entry = {
    id: "bos_target_" + t.player_id,
    source_uid: t.source_uid,
    contractClub: sellerId,
    nation: t.nation,
    renown: t.renown,
    rival: rivalFactor,
    rivalClub,
    rivalClubRep,
    name: t.name,
    position: t.position,
    ...(t.pos_prof ? { pos_prof: { ...t.pos_prof } } : {}),
    age: t.age,
    ability,
    potential: t.potential,
    market_value_m: t.fair_value_m ?? t.market_value_m ?? 10,
    wage_k: marketWage(s, t.desired_wage_k ?? t.wage_k ?? 30),
    signingBonusM,
    tactic_tags: (t.tactic_tags || ["高位逼抢"]).slice(),
    traits: (t.traits || []).slice(),
    signed: false,
  };
  s.bosmanTargets.unshift(entry);
  return {
    ok: true,
    id: entry.id,
    message: `已将合同年球员 ${t.name} 加入 T08 免签暗战名单！`,
  };
}

function arrivePendingBosman(s) {
  if (s.gameOver || !Array.isArray(s.pendingBosman) || !s.pendingBosman.length)
    return [];
  const arrived = [];
  const remain = [];
  for (const b of s.pendingBosman) {
    // 旧档可能在预签后已从另一入口买入同一人，报到不能再造一份球员。
    if (alreadyRegistered(s, b)) continue;
    if (b.arrivalSeason > s.season || s.director.ban === currentWindowKey(s)) {
      remain.push(b);
      continue;
    }
    // 下季可能降帽，合同保留到下一次可注册的窗口，不重复收签字费。
    const restriction = contractWages(s, b.wage_k).block;
    if (restriction) {
      addNews(
        s,
        "transfer",
        "待注册",
        b.name + " 暂缓报到",
        restriction,
        "warn",
      );
      remain.push(b);
      continue;
    }
    if (s.squad.length >= 30) {
      b.arrivalSeason = s.season + 1;
      remain.push(b);
      continue;
    }
    const p: any = {
      player_id: b.id,
      source_uid: b.source_uid ?? null,
      nation: b.nation,
      renown: b.renown,
      cost: b.signingBonusM,
      source_club_name: "免签",
      name: b.name,
      position: b.position,
      ...(b.pos_prof ? { pos_prof: { ...b.pos_prof } } : {}),
      age: b.age,
      ability: b.ability,
      potential: b.potential,
      market_value_m: calcMarketValue({ ...b, contract_years: 3 }),
      wage_k: b.wage_k,
      contract_years: 3,
      role_promise: b.role || (b.ability >= 82 ? "常规主力" : "轮换奇兵"),
      tactic_tags: b.tactic_tags.slice(),
      traits: (b.traits || []).slice(),
      origin: "transfer",
      signedSeason: s.season,
      signedWindow: currentWindowKey(s),
      sellOnPercent: 0,
      releaseClause: false,
      bonusClause: false,
      bonusAmount: 0,
      hiddenInjury: false,
      injuryRevealed: false,
      injuredRounds: 0,
      sourceId: b.id,
      is_newgen: b.source_uid == null,
    };
    s.squad.push(p);
    attachMember(s, p, b);
    joinClub(s, p, "免签报到");
    completeMarketArrival(s, p, b, 0);
    markWindowTransferred(s, worldPersonKey(p));
    remember(s, "免签报到 · 周薪 €" + p.wage_k + "K，合同 " + p.contract_years + " 年", p, "转会");
    arrived.push(p.name);
  }
  s.pendingBosman = remain;
  return arrived;
}
