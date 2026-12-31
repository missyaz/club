// 每队只有一个总监席位。前任、招聘批次和实际接任者随档保存，主帅任免不占用该席位。
interface DirectorPost {
  holder: string | null;
  since: number;
  batch: number;
  previous?: { holder: string; from: number; until: number; reason: string };
  closes?: number;
  interim?: boolean;
}
type DirectorPosts = Record<string, DirectorPost>;

// 换队会返回新对象。使旧页面保留的闭包失效，而不回写旧档本身。
const replacedDirectorSessions = new WeakSet<object>();

function holdsDirectorPost(s, term = footballWorld(s).terms.at(-1)) {
  const sim = footballWorld(s);
  return (
    !sim.unemployed &&
    !s.gameOver &&
    !replacedDirectorSessions.has(sim) &&
    term === sim.terms.at(-1) &&
    term?.clubId === s.clubId &&
    !term.until &&
    (!sim.directorPosts || sim.directorPosts[s.clubId].holder === "player")
  );
}

function openDirectorPost(
  post: DirectorPost,
  turn: number,
  reason: string,
  closes: number,
) {
  if (!post.holder) return;
  post.previous = {
    holder: post.holder,
    from: post.since,
    until: turn,
    reason,
  };
  post.holder = null;
  post.since = turn;
  post.closes = closes;
  post.batch++;
  delete post.interim;
}

function appointDirector(
  post: DirectorPost,
  id: string,
  turn: number,
  player: boolean,
) {
  post.holder = player ? "player" : "任职-" + id + "-" + post.batch;
  post.since = turn;
  delete post.closes;
  // 季中突然离任先由过渡总监接手，赛季结束公开竞聘。其他正式任命持续到换届或解聘。
  if (!player && post.previous?.holder === "player") post.interim = true;
}

// 季初让任职最久的一批总监合同到期。任期并列才以固定种子排序，浏览职位不抽签。
function rotateDirectorPosts(s, posts: DirectorPosts, turn: number) {
  const clubs = worldClubList(s);
  const seed = footballWorld(s).seed;
  for (const { clubId } of clubs) {
    const post = posts[clubId];
    if (post.interim) openDirectorPost(post, turn, "过渡任期结束", turn + 2);
  }
  for (const league of LEAGUES) {
    const eligible = clubs.filter((club) => {
      const post = posts[club.clubId];
      return club.league === league && post.holder && post.holder !== "player";
    });
    eligible.sort(
      (a, b) =>
        posts[a.clubId].since - posts[b.clubId].since ||
        stableUnitHash(seed + a.clubId) - stableUnitHash(seed + b.clubId),
    );
    if (!eligible.length) continue;
    openDirectorPost(posts[eligible[0].clubId], turn, "年度合同到期", turn + 2);
    // 英冠另留一支低门槛球队公开招聘，让新手和低声望总监都有起点。
    if (league === "英冠") {
      const starter = eligible.find(
        (c) => c.prestige < 7000 && posts[c.clubId].holder,
      );
      if (starter)
        openDirectorPost(posts[starter.clubId], turn, "董事会换届", turn + 1);
    }
  }
}

function reviewDirectorResults(s, posts: DirectorPosts, turn: number) {
  // 首轮联赛考核采取已踢比赛的实际名次。没有触及解聘线的联赛可以没有空缺。
  for (const league of LEAGUES) {
    const rows = domesticTable(s, league);
    const failed = rows.reverse().find(({ clubId, rank, p }) => {
      const post = posts[clubId];
      // 过渡总监只负责当前余下赛程，进入季末统一换届，避免刚接手就按前任战绩二次解聘。
      return (
        p > 0 &&
        post?.holder &&
        !post.interim &&
        post.holder !== "player" &&
        rank >= currentClubBoard(s, clubId, league).sack_trigger_rank
      );
    });
    if (failed)
      openDirectorPost(
        posts[failed.clubId],
        turn,
        "联赛第 " + failed.rank + " 名，董事会解聘",
        turn + 2,
      );
  }
}

function initialDirectorPosts(s): DirectorPosts {
  const sim = footballWorld(s);
  const turn = worldTurn(s);
  const posts: DirectorPosts = {};
  for (const c of CLUBS_DB.clubs) {
    const id = c.club_id;
    posts[id] = { holder: "任职-" + id + "-0", since: 0, batch: 0 };
  }
  const last = sim.terms.at(-1);
  if (!sim.unemployed) {
    appointDirector(posts[s.clubId], s.clubId, last.from, true);
  } else if (turn <= last.until + 3) {
    const post = posts[last.clubId];
    appointDirector(post, last.clubId, last.from, true);
    openDirectorPost(post, last.until, last.reason, last.until + 3);
  }
  if (s.round <= 3) rotateDirectorPosts(s, posts, turn - s.round + 1);
  // 没有岗位表的老档沿用仍有效的招聘结果与期限，不给已过期聘书续期。
  for (const [id, row] of Object.entries<any>(sim.applications ?? {})) {
    if (!sim.unemployed || row.until < turn || !posts[id]) continue;
    openDirectorPost(posts[id], turn, "原有招聘", row.until);
    posts[id].closes = row.until;
  }
  return posts;
}

function advanceDirectorPosts(s) {
  if (s.scenario) return;
  const sim = footballWorld(s);
  const turn = worldTurn(s);
  if (!sim.directorPosts) {
    sim.directorPosts = initialDirectorPosts(s);
    sim.actions.directors = turn;
    return;
  }
  worldOnce(s, "directors", () => {
    const posts: DirectorPosts = sim.directorPosts;
    for (const [id, post] of Object.entries(posts)) {
      if (post.holder || post.closes >= turn) continue;
      appointDirector(post, id, turn, false);
      const row = sim.applications?.[id];
      if (row && (row.result === "offered" || row.result === "interview")) {
        row.result = "closed";
        row.reason = "已由其他总监接任";
      }
    }
    if (s.round === 1) rotateDirectorPosts(s, posts, turn);
    // T5 才开始首批联赛，T6 开始时才能按已有赛果考核。
    if (s.round === 6) reviewDirectorResults(s, posts, turn);
  });
}

function vacanciesNow(s) {
  if (s.round === 12 || s.scenario) return [];
  const sim = footballWorld(s);
  const posts: DirectorPosts = sim.directorPosts ?? initialDirectorPosts(s);
  const turn = worldTurn(s);
  return Object.keys(posts).filter((id) => {
    const post = posts[id];
    if (post.holder || turn > post.closes || !worldLeague(s, id)) return false;
    return post.previous?.holder !== "player" || turn > post.since;
  });
}

function currentApplication(s, id: string, post: DirectorPost) {
  const row = footballWorld(s).applications?.[id];
  // 旧版聘书没有批次，只允许在原有效期和仍空缺的岗位使用。
  if (
    row?.until >= worldTurn(s) &&
    (row.batch == null || row.batch === post.batch)
  )
    return row;
}
function vacancyInfo(s, id: string) {
  const club = CLUB_BY_ID[id];
  const record = footballWorld(s).clubs[id];
  const owner = record?.owner ?? ownerArchetypeId(id);
  const league = worldLeague(s, id);
  const goal = currentClubBoard(s, id, league).goal_label;
  const prestige = worldReputation(s, id);
  const min = prestige >= 8100 ? 80 : prestige >= 7000 ? 60 : 0;
  return {
    owner,
    league,
    goal,
    min,
    cash: record?.cash ?? club.finance.transfer_budget_m,
    margin: record?.ffpMargin ?? club.finance.ffp_margin_m,
  };
}
function leaveOffice(s, reason = "主动辞职") {
  const sim = footballWorld(s);
  if (s.scenario || sim.unemployed || replacedDirectorSessions.has(sim))
    return { ok: false, message: "当前不能离职" };
  sim.turn = s.round;
  advanceDirectorPosts(s);
  // 读档后的积分表是独立副本，离任前交还当前赛果。
  const group = sim.domestic?.groups[s.league];
  if (group && !sim.domestic.outcome) {
    for (const team of s.leagueTeams)
      group.table[domesticId(team)] = s.table[team.id];
  }
  closeTenure(s, reason);
  openDirectorPost(
    sim.directorPosts[s.clubId],
    worldTurn(s),
    reason,
    worldTurn(s) + 3,
  );
  syncWorldClub(s);
  const prior = archiveClub(s);
  s.career.director.clubs[s.clubId] = prior;
  if (
    s.audit &&
    !s.history.some((row) => row.season === s.season && row.club === s.clubName)
  ) {
    s.history.push({
      season: s.season,
      club: s.clubName,
      league: s.league,
      finalRank: s.audit.finalRank,
      met: s.audit.met,
      trust: s.audit.newTrust,
      grade: s.audit.grade,
      champion: s.audit.finalRank === 1,
    });
  }
  sim.unemployed = true;
  sim.applications = {};
  s.negotiation = null;
  s.negotiations = [];
  s.listing = null;
  s.listings = [];
  s.deadlineBoard = null;
  s.vipBoxReport = null;
  s.gameOver ??= {
    type: "resigned",
    title: reason,
    text: "可以继续在本档求职",
    season: s.season,
    round: s.round,
  };
  return { ok: true, page: "jobs", message: reason + " · 进入待业" };
}
function applyVacancy(s, id: string, answer?: number) {
  const sim = footballWorld(s);
  if (
    !sim.unemployed ||
    replacedDirectorSessions.has(sim) ||
    !vacanciesNow(s).includes(id)
  )
    return { ok: false, message: "该职位已关闭" };
  advanceDirectorPosts(s);
  const post = sim.directorPosts[id];
  const current = currentApplication(s, id, post);
  if (current && current.result !== "interview")
    return { ok: false, message: "这次申请已结束" };
  const info = vacancyInfo(s, id);
  const until = current?.until ?? worldTurn(s) + 2;
  if (answer == null) {
    sim.applications[id] = { result: "interview", until, batch: post.batch };
    return { ok: true, message: "简历已提交，请参加面试" };
  }
  if (current?.result !== "interview")
    return { ok: false, message: "请先提交简历" };
  const last = sim.terms.filter((t) => t.clubId === id).at(-1);
  const track = last
    ? last.rank && last.rank <= 4
      ? 8
      : last.reason === "跳槽"
        ? 0
        : -4
    : 0;
  const score = s.career.reputation + track;
  const reason =
    jobInterview(id).answers[answer] !== INTERVIEW_PLANS[info.owner]
      ? "建队方向不符合现任老板的要求"
      : score < info.min
        ? "履历和声望不足，需 " + info.min + "，当前 " + score
        : "";
  sim.applications[id] = {
    until,
    batch: post.batch,
    result: reason ? "rejected" : "offered",
    reason,
  };
  return { ok: true, message: reason || "收到录用通知，可确认入职" };
}
function respondVacancy(s, id: string, accept: boolean, shown?: object) {
  const sim = footballWorld(s);
  if (
    !sim.unemployed ||
    replacedDirectorSessions.has(sim) ||
    !vacanciesNow(s).includes(id)
  )
    return { ok: false, message: "该职位已关闭" };
  advanceDirectorPosts(s);
  const offer = currentApplication(s, id, sim.directorPosts[id]);
  if (offer?.result !== "offered" || (shown && shown !== offer))
    return { ok: false, message: "没有有效聘书" };
  if (!accept) {
    offer.result = "declined";
    return { ok: true, message: "已谢绝聘书", page: "jobs" };
  }
  const career = copy(s.career);
  const w = career.sim;
  w.turn = s.round;
  w.unemployed = false;
  w.applications = {};
  appointDirector(w.directorPosts[id], id, worldTurn(s), true);
  w.terms.push({ clubId: id, from: worldTurn(s) });
  const next = newGame(id, career, s.history);
  inheritWorldJournal(s, next);
  replacedDirectorSessions.add(sim);
  return { ok: true, state: next, message: "已接任 " + next.clubName };
}
function advanceUnemployed(s) {
  const sim = footballWorld(s);
  if (!sim.unemployed || replacedDirectorSessions.has(sim))
    return { ok: false, message: "当前已有职位" };
  if (s.round === 12) {
    if (s.audit?.promotion) s.career.director.england = s.audit.promotion.next;
    openWorldYear(s);
    s.season++;
    s.round = 1;
    s.audit = null;
    installDomesticYear(s);
  } else {
    s.round++;
  }
  sim.turn = s.round;
  advanceDirectorPosts(s);
  beginOperations(s);
  planFootballRound(s);
  worldOnce(s, "market", () => autonomousMarket(s));
  if (ROUND_INFO[s.round].matches) {
    startDomesticRound(s);
  }
  // 待业期间十项杯赛也照常推进，T9 同轮进行两场欧战。
  if (s.round >= 5 && s.round <= 11) {
    tickCupRound(s);
    if (s.round === 9) tickCupRound(s);
  }
  if (ROUND_INFO[s.round].matches) recoverWorldPlayers(s);
  reviewMidseasonCoaches(s);
  if (s.round === 12) {
    settleOperations(s);
    const promotion = resolveDomesticSeason(s);
    if (!sim.domestic && promotion) s.career.director.england = promotion.next;
    reviewFootballWorld(s);
    finishHeritage(s);
  }
  return {
    ok: true,
    page: "jobs",
    message: "世界进度 S" + worldSeason(s) + " · T" + s.round,
  };
}

function jobDesk(s, page: string, add: DeskAdd) {
  const sim = footballWorld(s);
  if (page === "jobs:leave") {
    add("离任会关闭未成交的谈判，原队继续承担合同和账款。");
    add("确认辞职并保留生涯", () => leaveOffice(s));
    return;
  }
  if (page === "jobs:terms") {
    for (const t of [...sim.terms].reverse()) {
      add(
        CLUB_BY_ID[t.clubId].display_name +
          " · " +
          (t.league ?? worldLeague(s, t.clubId)) +
          " · 第 " +
          t.from +
          " 回合至" +
          (t.until ?? "现在"),
      );
      add(
        (t.reason ?? "在任") +
          (t.rank ? " · 第 " + t.rank + " 名" : "") +
          (t.signings != null ? " · 引援 €" + t.signings + "M" : "") +
          (t.sold != null ? " · 售出 €" + t.sold + "M" : ""),
      );
      for (const row of t.reviews ?? []) {
        add(
          `${row.name} · €${row.cost}M · ${row.games} 场 ${row.goals} 球 ${row.assists} 助`,
        );
        add(
          `周薪 €${row.wage}K · 身价 €${row.value}M · ${row.label} · 收益 €${row.profit}M`,
        );
      }
    }
    return;
  }
  add(
    "世界 S" +
      worldSeason(s) +
      " · T" +
      s.round +
      " · 总监声望 " +
      s.career.reputation,
  );
  add("查看任期履历", null, "jobs:terms");
  if (!sim.unemployed) {
    if (!s.scenario) add("主动辞职", null, "jobs:leave");
    return;
  }
  add("待业 · " + sim.terms.at(-1).reason);
  add("推进下一回合", () => advanceUnemployed(s));
  if (s.round === 12) {
    add("赛季结算中，新季将开放招聘。");
    return;
  }
  const ids = vacanciesNow(s);
  const posts: DirectorPosts = sim.directorPosts ?? initialDirectorPosts(s);
  const selected = page.split(":")[1];
  if (!ids.includes(selected)) {
    if (selected && sim.applications[selected]?.result === "closed") {
      add("该职位已由其他总监接任，请查看其他空缺。");
    }
    if (!ids.length) add("暂无公开招聘，推进回合等待解聘或新季换届。");
    for (const id of ids) {
      const info = vacancyInfo(s, id);
      const row = currentApplication(s, id, posts[id]);
      const tag = row?.result === "offered" ? " · 已录用" : "";
      add(
        info.league + " · " + CLUB_BY_ID[id].display_name + tag,
        null,
        "jobs:" + id,
      );
    }
    return;
  }
  const info = vacancyInfo(s, selected);
  const post = posts[selected];
  const row = currentApplication(s, selected, post);
  const owner = OWNER_ARCHETYPES[info.owner];
  add(
    CLUB_BY_ID[selected].display_name + " · " + info.league + " · " + info.goal,
  );
  add(owner.name + " · " + owner.ruleSummary);
  add(
    post.previous.reason +
      " · 招聘剩余 " +
      (post.closes - worldTurn(s) + 1) +
      " 回合",
  );
  add(
    "现金 €" +
      info.cash +
      "M · FFP €" +
      info.margin +
      "M · 履历要求 " +
      info.min,
  );
  if (!row) {
    add("投递简历", () => applyVacancy(s, selected));
  } else if (row.result === "interview") {
    add("准备如何建队？");
    jobInterview(selected).answers.forEach((a, i) =>
      add(a, () => applyVacancy(s, selected, i)),
    );
  } else if (row.result === "offered") {
    add(
      "聘书还剩 " +
        (Math.min(row.until, post.closes) - worldTurn(s) + 1) +
        " 回合",
    );
    add("接受聘书", () => respondVacancy(s, selected, true, row));
    add("谢绝", () => respondVacancy(s, selected, false, row));
  } else add(row.reason || "已谢绝");
  add("返回职位列表", null, "jobs");
}
