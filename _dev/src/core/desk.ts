// 两端都从同一条目表调用经营动作，页面导航不修改生涯。
type DeskItem = { label: string; run?: () => any; page?: string };
function directorDesk(s, page: string): DeskItem[] {
  const list: DeskItem[] = [];
  const add: DeskAdd = (label, run, page) => {
    list.push({ label, run, page });
  };
  const sim = footballWorld(s);
  const section = page.split(":")[0];
  if (sim.unemployed && !["jobs", "history", "league"].includes(section))
    page = "jobs";
  switch (page.split(":")[0]) {
    case "jobs":
      jobDesk(s, page, add);
      break;
    case "ops":
      operationsDesk(s, page, add);
      break;
    case "trade":
      transferDesk(s, page, add);
      break;
    case "history":
      historyDesk(s, page, add);
      break;
    case "health":
      healthDesk(s, page, add);
      break;
    case "league":
      leagueDesk(s, page, add);
      break;
    case "intrigue":
      intrigueDesk(s, page, add);
      break;
    default:
      add("权力筹码与董事会听证", null, "intrigue");
      add("联赛与世界动态", null, "league");
      add("总监任期与求职", null, "jobs");
      add("俱乐部建设与经营", null, "ops");
      add("转会与球员生涯", null, "trade:home");
      add("大名单与医疗", null, "health");
      add("历史馆与年度荣誉", null, "history");
  }
  return list;
}

function intrigueDesk(s, _page: string, add: DeskAdd) {
  add("返回总监办公室", null, "home");
  const cards = listLeverage(s);
  const rv = ensureRival(s);
  const h = activeHearing(s);
  if (s.coach) {
    const pMeta = coachPersonaOf(s.coach);
    add(
      `对手主帅：${s.coach.name}（${pMeta.name}）· 警觉 ${rv.heat}/100 · 手握你 ${rv.dirt.length} 份黑料`,
    );
    if (rv.lastMove) add(`最新动向：${rv.lastMove.headline}`);
    const sab = sabotagedPlayer(s);
    if (sab) {
      add(`⚠ 新援 ${sab.name} 遭主帅刻意雪藏！`);
      if (
        cards.some(
          (c) => c.code === "favor_coach_owe" || c.code === "favor_locker_owe",
        )
      ) {
        add("亮牌无损解禁（消耗投名状/更衣室誓言）", () =>
          resolveSabotage(s, "card"),
        );
      }
      add("公关反咬解禁并毁其水货黑料 · 1 AP", () =>
        resolveSabotage(s, "media"),
      );
      add("请主席强压解禁 · 1 AP（信任 −4）", () =>
        resolveSabotage(s, "board"),
      );
    }
    add("侦查主帅底牌 · 1 AP", () => apScoutCoachDirt(s));
    if (rv.dirt.length)
      add("公关灭火销毁 1 份黑料 · 1 AP €2M", () => apCleanseOwnDirt(s));
  }
  const previewSeats = previewBoardSeats(s);
  if (previewSeats.length) {
    add(`庭前游说 5 席抢票（当前支持 ${hearingVotesFor(previewSeats)}/5 票 · 1 AP）`);
    for (const [sid, sm] of Object.entries(SEAT_LOBBY_META)) {
      const cnt = rv.lobbyCounts?.[sid] || 0;
      add(`游说 ${sm.name}（${cnt}/2）· 1 AP`, () =>
        apLobbySeat(s, sid as HearingSeatId),
      );
    }
  }
  if (h) {
    const ch = h.charges[h.roundIndex];
    const votes = hearingVotesFor(h.seats);
    add(
      `进行中 5 席听证会（第 ${h.roundIndex + 1}/3 轮 · ${votes}/5 票 · 天平 ${h.verdict}/${h.threshold}）`,
    );
    if (ch?.coachAttack)
      add(`⚠ 主帅当庭拍出黑料【${ch.coachAttack.title}】砸向${ch.coachAttack.seatName}`);
    if (ch) {
      add(`${ch.speaker}：${ch.statement}`);
      for (const opt of hearingOptionsForCurrentRound(s)) {
        add(`${opt.label}（${opt.hint}）`, () => submitHearingChoice(s, opt.id));
      }
    }
  } else {
    const chk = canStartImpeachHearing(s);
    add(
      chk.ok
        ? "主动申请召开紧急董事会 · 弹劾主帅（1 AP · 失败信任 −20）"
        : `紧急董事会（暂不可用：${chk.reason}）`,
      chk.ok ? () => startImpeachHearing(s) : undefined,
    );
  }
  add(`本季筹码手牌（${cards.length}/${LEVERAGE_CAP} · 季末清零）`);
  if (!cards.length) {
    add("暂无筹码 · 可通过下方暗查取证或抓内鬼攒把柄");
  } else {
    for (const c of cards) {
      const kindLbl =
        c.kind === "dirt" ? "把柄" : c.kind === "favor" ? "人情" : "血债";
      add(
        `[${kindLbl}] ${c.title} · ${c.summary}`,
        c.kind !== "debt" ? () => discardLeverage(s, c.id) : undefined,
      );
    }
  }
  add("暗查取证（1 AP）");
  for (const [scope, meta] of Object.entries(INVESTIGATE_META)) {
    add(`${meta.label} · 1 AP`, () =>
      apInvestigate(s, scope as InvestigateScope),
    );
  }
  const del = ensureDelegation(s);
  add("常规杂务自动托管设置（默认开启）");
  add(
    `大名单注册：${del.roster ? "自动托管（点此切手动）" : "手动管理（点此切自动）"}`,
    () => setDelegation(s, "roster", !del.roster),
  );
  add(
    `设施与票价运营：${del.operations ? "自动托管（点此切手动）" : "手动管理（点此切自动）"}`,
    () => setDelegation(s, "operations", !del.operations),
  );
  add(
    `常规伤病疗程：${del.medical ? "自动托管（点此切手动）" : "手动管理（点此切自动）"}`,
    () => setDelegation(s, "medical", !del.medical),
  );
}
// 同一比赛从任一球队打开都读取原赛果与原首发，避免用现时阵容倒推出场者。
function fixtureDesk(
  s,
  league: string,
  team: string,
  rd: number,
  add: DeskAdd,
) {
  const sim = footballWorld(s);
  const group = sim.domestic.groups[league];
  const link = "league:" + league + ":" + team;
  const scores = link + ":games";
  add("返回" + historyName(team), null, link);
  function headline(game) {
    const score = game.left ? game.hg + " – " + game.ag : "对阵";
    return (
      "第" +
      game.rd +
      "轮 · " +
      historyName(game.homeId) +
      " " +
      score +
      " " +
      historyName(game.awayId)
    );
  }
  if (!rd) {
    for (let i = 1; i <= 2 * (group.members.length - 1); i++) {
      const g = domesticFixtureAt(s, league, i, team);
      add(headline(g), null, g.left ? scores + ":" + i : undefined);
    }
    return;
  }
  add("返回本季赛程", null, scores);
  const game = domesticFixtureAt(s, league, rd, team);
  add(headline(game));
  for (const [side, id] of [
    [game.left, game.homeId],
    [game.right, game.awayId],
  ]) {
    const people = sim.heritage.clubs[id].people;
    const name = (key) => people[key].name;
    add(historyName(id) + " · 首发 " + side.lineup.length + " 人");
    for (const { goal, assist } of side.scorers)
      add("进球 · " + name(goal) + (assist ? " · 助攻 " + name(assist) : ""));
    for (let i = 0; i < side.lineup.length; i += 3)
      add(
        side.lineup
          .slice(i, i + 3)
          .map(name)
          .join(" / "),
      );
  }
  for (const fact of sim.heritage.revenge) {
    if (
      fact.match === worldSeason(s) * 100 + rd &&
      [game.homeId, game.awayId].includes(fact.to)
    )
      add(fact.text);
  }
}
function leagueDesk(s, page: string, add: DeskAdd) {
  const sim = footballWorld(s);
  const league = page.split(":")[1];
  if (!league) {
    if (sim.migrated) add("旧档仅保留已记录的联赛，本季结束后开启全部联赛。");
    for (const l of LEAGUES) {
      if (!sim.migrated || l === s.league) add(l, null, "league:" + l);
    }
    add("近期成交");
    for (const move of (sim.moves ?? []).slice(0, 10)) {
      add(
        move.name +
          " · " +
          CLUB_STYLE[move.from].short +
          " → " +
          CLUB_STYLE[move.to].short +
          " €" +
          move.fee +
          "M",
      );
    }
    return;
  }
  add("返回全部联赛", null, "league");
  const team = page.split(":")[2];
  if (team) {
    const [, , , section, rd] = page.split(":");
    if (section === "games")
      return fixtureDesk(s, league, team, Number(rd), add);
    const c = sim.clubs[team];
    add(CLUB_BY_ID[team].display_name + " · 声望 " + worldReputation(s, team));
    const coach =
      team === s.clubId && !sim.unemployed
        ? s.coach
        : c
          ? c.coach
          : CLUB_BY_ID[team].current_coach;
    add("主帅 · " + (coach?.name ?? "空缺"));
    for (const m of c?.marks ?? []) {
      add(
        "S" +
          m.year +
          " 第" +
          m.rank +
          "名 · 竞技 " +
          m.sporting +
          " 财政 " +
          m.fiscal +
          " 球星 " +
          m.talent,
      );
    }
    add("返回积分榜", null, "league:" + league);
    if (sim.domestic)
      add(
        "查看本季赛程和战报",
        null,
        "league:" + league + ":" + team + ":games",
      );
    add("查看俱乐部历史馆", null, "history:club:" + team);
    for (const p of worldRoster(s, team))
      add(p.name + " · " + p.position + " · " + p.age + " 岁");
    return;
  }
  const rows = domesticTable(s, league);
  for (const r of rows) {
    add(
      r.rank + " " + r.name + " · " + r.p + " 场 " + r.pts + " 分",
      null,
      CLUB_BY_ID[r.clubId] ? "league:" + league + ":" + r.clubId : undefined,
    );
  }
}
