// 只为玩家联赛和直接杯赛对手逐场重选首发，其余联赛以赛段阵容推进。
function trackedOpponents(s, next = false) {
  const ids = new Set<string>();
  if (footballWorld(s).unemployed) return ids;
  const world = worldCompetitions(s);
  for (const cup of [world.ucl, world.uel, world.domesticCups[DOMESTIC_PAIR[s.league].top]]) {
    const stage = cup.rounds.length;
    const date = (cup.kind === "domestic_cup" ? NATIONAL_STAGES : CUP_STAGES)[stage];
    if (date !== s.round + Number(next) || !cup.teams.includes(s.clubId)) continue;
    // 选签前不把候选对手当成已确定的新闻。抽签消息另附最终对手情报。
    if (next && !cup.selected) continue;
    const games = cup.selected ?? cupDraw(s, cup);
    const game = games.find((g) => cupOpponent(g, s.clubId));
    if (game) ids.add(cupOpponent(game, s.clubId));
  }
  return ids;
}

function clubStrategy(club, board) {
  if (club.reputation >= 8000) return "豪门争冠";
  if (club.cash >= 75 && club.ffpMargin >= 15) return "金元投入";
  if (board.target_max_rank >= 14) return "保级求生";
  if (club.ffpMargin <= 8 || club.cash <= 15) return "理性控薪";
  return "青训黑店";
}

function investBackgroundClub(s, id: string, club) {
  const op = clubOperations(s, id);
  if (club.cash < 40 || club.ffpMargin < 10 || Object.keys(op.building ?? {}).length) return;
  const random = worldRandom(s, "construction/" + id);
  if (random() >= 0.14) return;
  const key: FacilityId = club.style === "青训黑店" ? "training"
    : random() < 0.5 ? "medical" : "stadium";
  const rule = facilityRules[key];
  const cost = rule.costs[facilityLevel(s, key, id)];
  if (!cost || cost > club.cash * 0.25) return;
  club.cash = round1(club.cash - cost);
  (op.building ??= {})[key] = worldTurn(s) + rule.turns;
}

// 原有换季工资、拨款、退役和青训流程先结清，再做当季决策。世界时钟保证读档不重发。
function planFootballRound(s) {
  const sim = footballWorld(s);
  if (s.scenario || sim.migrated || !sim.domestic) return;
  worldOnce(s, "club-cycle", () => {
    const occupied = occupiedCoaches(s);
    for (const { club_id: id } of CLUBS_DB.clubs) {
      const active = operationsActive(s, id);
      const league = worldLeague(s, id);
      if (!league) continue;
      const club = worldClub(s, id);
      if (s.round === 1) {
        club.form = freshClubForm();
        delete club.loads;
        if (active) {
          for (const p of s.squad) {
            p.fitness = 100;
            p.sharpness = 100;
            p.startsInRow = p.idleGames = 0;
          }
        }
      }
      if (active) continue;
      const board = currentClubBoard(s, id, league);
      if (s.round === 1 || !club.style) {
        club.style = clubStrategy(club, board);
        club.priority = club.style === "青训黑店" ? "杯赛锻炼新人"
          : club.style === "保级求生" ? "稳保联赛" : "三线争冠";
        if (s.round === 1) {
          prepareTicketSeason(s, id);
          issueSeasonTickets(s, id);
        }
      }
      if (s.round === 2) {
        // T01 还由玩家执掌、发售前离任的队伍按原定日期发售，已锁定的后台队不会重收。
        if (club.operations?.ticketYear) issueSeasonTickets(s, id);
        const last = club.marks?.at(-1);
        if (!club.coach || (last && last.rank >= board.sack_trigger_rank &&
            club.coach.hiredSeason !== sim.year - 1)) {
          manageRival(s, id, last?.rank ?? 1, occupied, false);
        }
        club.locker = clamp((club.locker ?? CLUB_BY_ID[id].locker_room_stability) + 2, 0, 100);
      }
      if (s.round === 3 || s.round === 4) investBackgroundClub(s, id, club);
    }
  });
}

// 连败且跌破解雇线才会中途换帅，新任教练至少有三个回合观察期。
function reviewMidseasonCoaches(s) {
  const sim = footballWorld(s);
  if (s.scenario || !sim.domestic || s.round < 5 || s.round > 11) return;
  const occupied = occupiedCoaches(s);
  for (const league of LEAGUES) {
    for (const row of domesticTable(s, league)) {
      const id = row.clubId;
      const club = sim.clubs[id];
      if (!club || operationsActive(s, id)) continue;
      club.rank = row.rank;
      club.inRace = row.pts >= 2 * row.p || row.rank >= safeLeagueRank(sim.domestic.groups[league].members.length);
      if (club.form?.losses < 3 || !club.form || row.p < 6 ||
          worldTurn(s) - (club.form.coachChange ?? 0) < 3) continue;
      if (row.rank >= currentClubBoard(s, id, league).sack_trigger_rank)
        manageRival(s, id, row.rank, occupied, false);
    }
  }
}

interface WorldBrief {
  tag: "对手情报" | "市场机会" | "联赛风云" | "欧陆头条";
  title: string;
  detail: string;
  id: string;
  player?: string;
}

function opponentSignals(s, id: string): string[] {
  const club = footballWorld(s).clubs[id];
  if (!club) return [];
  const form = club.form;
  const labels: string[] = [];
  if (form?.coachChange === worldTurn(s)) labels.push("新帅 " + club.coach.name + " 上任");
  const squad = worldRoster(s, id).sort(byAbilityDesc);
  const injured = squad.find((p) => medicallyOut(p) || club.loads?.[worldPersonKey(p)]?.[4] >= worldTurn(s));
  if (injured) labels.push(injured.position + " " + injured.name + " 伤缺");
  if (form?.losses >= 2) labels.push(form.losses + " 连败");
  if (form?.wins >= 2) labels.push(form.wins + " 连胜");
  if (form?.shock > 0) labels.push("上场净胜至少三球");
  if (form?.lastCup === worldTurn(s)) labels.push("本轮多线作战");
  if (form?.fatigue >= 5 || Object.values<any>(club.loads ?? {}).some((load) => load[0] < 55))
    labels.push("体能告急");
  if (club.coach) labels.push(club.coach.tactic + " · " + rotationStyle(club.coach));
  labels.push(fanBand(clamp((club.fans ?? 60) + (form?.heat ?? 0), 0, 100)).label);
  return labels.slice(0, 2);
}

function nextLeagueOpponent(s) {
  const rd = s.lastWindow?.season === s.season ? s.lastWindow.to : 0;
  const pair = s.schedule[rd]?.find((ids) => ids.includes("player"));
  if (!pair) return null;
  const team = findTeam(s, pair.find((id) => id !== "player"));
  return { id: domesticId(team), name: team.name, home: pair[0] === "player", rd: rd + 1 };
}

// 直接对手排第一，其次选本联赛和转会机会；跨联赛头条只占一个位置。
function buildWorldBriefing(s) {
  const sim = footballWorld(s);
  if (sim.unemployed || s.scenario || sim.migrated) return;
  const now = worldTurn(s);
  const items: WorldBrief[] = [];
  const seen = new Set([s.clubId]);
  function add(item: WorldBrief) {
    if (seen.has(item.id) || items.length >= 4) return;
    seen.add(item.id);
    items.push(item);
  }
  const next = nextLeagueOpponent(s);
  const opponents = trackedOpponents(s, true);
  if (next?.id) opponents.add(next.id);
  for (const id of opponents) {
    const labels = opponentSignals(s, id);
    if (!labels.length) continue;
    add({ id, tag: "对手情报", title: historyName(id), detail: labels.join(" · ") });
  }
  const local = [];
  const global = [];
  // 玩家上轮操作发生在简报发布后，下一轮优先跟进真正截胡的买家。
  const hijack = s.director.lastHijack;
  if (hijack?.turn === now - 1) {
    add({ id: hijack.id, tag: "市场机会", title: historyName(hijack.id) + " 赢得竞价",
      detail: hijack.player + " 最终选择了竞争对手，本队需要寻找替代者。" });
  }
  for (const [id, club] of Object.entries<any>(sim.clubs)) {
    if (seen.has(id)) continue;
    const form = club.form;
    const league = worldLeague(s, id);
    const name = historyName(id);
    const darkHorse = s.round >= 7 && club.rank <= 4 &&
      currentClubBoard(s, id, league).target_max_rank >= 9;
    const story = form?.coachChange === now ? "新帅 " + club.coach.name + " 接手"
      : form?.upsetTurn === now ? form.lastUpset
      : darkHorse ? "超出季初预期，已冲到联赛第 " + club.rank + " 名"
      : form?.wins >= 4 ? "豪取 " + form.wins + " 连胜"
      : form?.losses >= 4 ? "遭遇 " + form.losses + " 连败" : "";
    if (league === s.league) {
      local.push({ id, tag: "联赛风云", title: name,
        detail: story || (club.rank ? "暂列第 " + club.rank + " 名 · " : "") + club.style,
        score: story ? 10000 + club.reputation : club.reputation });
    } else if (story && club.reputation >= 7800 && !isSecondTier(league)) {
      global.push({ id, tag: "欧陆头条", title: name, detail: story, score: club.reputation });
    }
  }
  if ([3, 4, 8].includes(s.round)) {
    const opportunity = Object.entries<any>(sim.clubs)
      .filter(([id, club]) => !seen.has(id) && (club.ffpMargin < 0 || club.cash < 8))
      .sort(([, a], [, b]) => b.reputation - a.reputation);
    for (const [id] of opportunity) {
      const p = worldRoster(s, id).filter((p) => p.contract_years === 1 && !p.incoming &&
        !isWindowTransferred(s, worldPersonKey(p))).sort(byAbilityDesc)[0];
      if (!p) continue;
      add({ id, player: worldPersonKey(p), tag: "市场机会", title: historyName(id) + " 资金承压",
        detail: p.name + " 合同只剩一年，可尝试询价。" });
      break;
    }
  }
  // 同一转会窗只取最相关的一笔本联赛交易，跨联赛重磅交易与豪门新闻竞争一个头条。
  let reportedTransfer = false;
  const moves = (sim.moves ?? []).filter((move) => move.turn === now && !seen.has(move.to))
    .sort((a, b) => b.fee - a.fee);
  for (const move of moves) {
    const detail = move.name + " 从 " + historyName(move.from) + " 转入，成交 €" + move.fee + "M。";
    const title = historyName(move.to) + " 补强";
    if ([move.from, move.to].some((id) => worldLeague(s, id) === s.league)) {
      if (!reportedTransfer) add({ id: move.to, tag: "市场机会", title, detail });
      reportedTransfer = true;
    } else if (move.fee >= 40) {
      global.push({ id: move.to, tag: "欧陆头条", title, detail,
        score: worldReputation(s, move.to) + move.fee * 10 });
    }
  }
  const top = global.sort((a, b) => b.score - a.score).find((item) => !seen.has(item.id));
  for (const item of local.sort((a, b) => b.score - a.score)) {
    if (items.length >= (top ? 3 : 4) || items.filter((x) => x.tag === "联赛风云").length === 2) break;
    add(item);
  }
  if (top) add(top);
  s.director.worldBrief = { turn: now, items };
  for (const item of items.slice().reverse())
    addNews(s, "match", item.tag, item.title, item.detail, "info");
}
