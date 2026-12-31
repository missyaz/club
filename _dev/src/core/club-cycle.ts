// 找出当前或下轮已经确定的直接杯赛对手。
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

// 同一套跨季规则用于任职和后台俱乐部，名次与达标奖励只取最高一项。
function offseasonLocker(locker: number, rank: number, met: boolean) {
  const bonus = rank === 1 ? 4 : rank === 2 ? 3 : met ? 2 : 0;
  return clamp(Math.round(locker + (68 - locker) * 0.35) + bonus, 0, 100);
}

function changeClubFans(s, id: string, delta: number, reason: string) {
  if (operationsActive(s, id)) {
    adjustFanSupport(s, delta, reason);
    return;
  }
  const club = worldClub(s, id);
  club.fans = clamp((club.fans ?? 60) + delta, 0, 100);
}

function investBackgroundClub(s, id: string, club) {
  const op = clubOperations(s, id);
  if (club.cash < 40 || club.ffpMargin < 10 || Object.keys(op.building ?? {}).length) return;
  const random = worldRandom(s, "construction/" + id);
  const chance = clamp(0.14 + (club.cash - 40) / 400, 0.14, 0.55);
  if (random() >= chance) return;
  // 先排除满级或超预算项目，低等级优先，青训队优先训练、三线队优先医疗。
  const projects: FacilityId[] = ["training", "medical", "stadium"];
  const choices = projects.map(key => {
    const level = facilityLevel(s, key, id);
    const cost = facilityRules[key].costs[level];
    const focus = (key === "training" && club.style === "青训黑店") ||
      (key === "medical" && club.style === "豪门争冠");
    return { key, cost, score: random() + Number(focus) * 0.5 - level };
  }).filter(item => item.cost && item.cost <= club.cash * 0.25);
  if (!choices.length) return;
  const { key, cost } = choices.sort((a, b) => b.score - a.score)[0];
  club.cash = round1(club.cash - cost);
  (op.building ??= {})[key] = worldTurn(s) + facilityRules[key].turns;
}

// 原有换季工资、拨款、退役和青训流程先结清，再做当季决策。世界时钟保证读档不重发。
function planFootballRound(s) {
  const sim = footballWorld(s);
  if (s.scenario || sim.migrated || !sim.domestic) return;
  worldOnce(s, "club-cycle", () => {
    const occupied = occupiedCoaches(s);
    const europe = s.round === 1 && sim.year > 1 ? worldCompetitions(s) : null;
    for (const { club_id: id } of CLUBS_DB.clubs) {
      const active = operationsActive(s, id);
      const league = worldLeague(s, id);
      if (!league) continue;
      const club = worldClub(s, id);
      if (s.round === 1) {
        club.form = freshClubForm();
        // 假期重置体能和锐度，跨年的实际伤停保留到原定复出赛段。
        if (club.loads) {
          const turn = worldTurn(s);
          for (const [key, load] of Object.entries<number[]>(club.loads)) {
            if (load[4] < turn) delete club.loads[key];
            else club.loads[key] = [100, 100, 0, 0, load[4], 0, load[6]];
          }
        }
        // 资格只读已确定的参赛名单，避免杯赛顺延和同国名额造成重复奖励。
        if (europe?.ucl.teams.includes(id) || europe?.uel.teams.includes(id)) {
          changeClubFans(s, id, 4, "取得欧战资格");
        }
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
        const underPressure = last && last.rank >= board.sack_trigger_rank &&
          club.coach?.hiredSeason !== sim.year - 1;
        if (!club.coach || club.coach.contract_years === 0 || underPressure) {
          manageRival(s, id, last?.rank ?? 1, occupied, false);
        }
      }
      if ([3, 4, 8].includes(s.round)) investBackgroundClub(s, id, club);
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
  if (s.director.worldBrief?.turn === now) return;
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
    const highlight = form?.highlight?.turn === now ? form.highlight : null;
    const changed = form?.coachChange === now;
    const story = changed ? "新帅 " + club.coach.name + " 接手"
      : highlight ? highlight.detail
      : form?.upsetTurn === now ? form.lastUpset
      : darkHorse ? "超出季初预期，已冲到联赛第 " + club.rank + " 名"
      : form?.wins >= 4 ? "豪取 " + form.wins + " 连胜"
      : form?.losses >= 4 ? "遭遇 " + form.losses + " 连败" : "";
    const weight = changed ? club.reputation + 2500 : highlight?.weight ?? club.reputation;
    if (league === s.league) {
      local.push({ id, tag: "联赛风云", title: name,
        detail: story || (club.rank ? "暂列第 " + club.rank + " 名 · " : "") + club.style,
        score: story ? 10000 + weight : weight });
    } else if (story && weight >= 7800 && (highlight || !isSecondTier(league))) {
      global.push({ id, tag: "欧陆头条", title: name, detail: story, score: weight });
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
  for (const item of items.slice().reverse()) {
    addNews(s, "match", item.tag, item.title, item.detail, "info");
    // 记忆只引用最终刊发的事实，不收录其余球队的备选文案。
    const kind = item.tag === "市场机会" || item.title.endsWith("补强") ? "转会"
      : item.detail.includes("新帅") ? "管理" : "比赛";
    remember(s, item.title + " · " + item.detail, null, kind);
  }
}
