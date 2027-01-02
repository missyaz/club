// 两级联赛共用俱乐部 ID。总监生涯内只移动参赛资格，不改写开档数据库。
type EnglishLeague = "英超" | "英冠";
interface EnglishDivisions {
  英超: string[];
  英冠: string[];
  reserve: string[];
  powers: Record<string, number>;
  promoted: string[];
  relegated: string[];
  incoming: string[];
  moved?: string[];
}

function isEnglishLeague(league: string): league is EnglishLeague {
  return league === "英超" || league === "英冠";
}

// 延用原有英甲候补队，降出英冠的对手进入候补池，可在以后赛季重新升级。
const lowerClubs = Object.fromEntries(
  PROMOTED_BY_LEAGUE.英冠.map(([name, short], i) => [
    "lower_" + i,
    {
      club_id: "lower_" + i,
      display_name: name,
      source_uid: null,
      style: { short },
    },
  ]),
);

function englishClub(id: string) {
  return CLUB_BY_ID[id] || lowerClubs[id];
}

function englishLeagueFor(divisions: EnglishDivisions, club: DbClubRecord) {
  if (!divisions || !isEnglishLeague(club.league)) return club.league;
  if (divisions.英超.includes(club.club_id)) return "英超";
  if (divisions.英冠.includes(club.club_id)) return "英冠";
  return null;
}

// 返聘与留任按同一套规则推导目标。升班马先保级，降班马争取重返升级附加区。
function boardForLeague(
  club: DbClubRecord,
  league: string,
  divisions: EnglishDivisions,
) {
  const changed =
    divisions &&
    (divisions.moved?.includes(club.club_id) ||
      divisions.promoted.includes(club.club_id) ||
      divisions.relegated.includes(club.club_id));
  // 连续两年跨级的俱乐部也先执行升班马或降班马目标。
  if (!changed && club.league === league) return club.board;
  if (!isEnglishLeague(league)) {
    const pair = DOMESTIC_PAIR[league];
    const safe = safeLeagueRank(pair.size);
    const up = pair.size - safe;
    return {
      ...club.board,
      goal_label: league === pair.top ? `${league}保级（前${safe}）` : `直接升级（前${up}）`,
      target_max_rank: league === pair.top ? safe : up,
      sack_trigger_rank: league === pair.top ? pair.size : up + 6,
    };
  }
  return {
    ...club.board,
    ...(league === "英超"
      ? {
          goal_label: "英超保级（前17）",
          target_max_rank: 17,
          sack_trigger_rank: 20,
        }
      : {
          goal_label: "升级附加区（前6）",
          target_max_rank: 6,
          sack_trigger_rank: 14,
        }),
  };
}

function initialEnglishDivisions(): EnglishDivisions {
  const ids = (league: EnglishLeague) =>
    CLUBS_DB.clubs.filter((c) => c.league === league).map((c) => c.club_id);
  return {
    英超: ids("英超"),
    英冠: ids("英冠"),
    reserve: Object.keys(lowerClubs),
    powers: {},
    promoted: [],
    relegated: [],
    incoming: [],
  };
}

// 仅按完整旧名对照。谢菲尔德联与谢菲尔德周三同用“谢菲尔德”，简称不能标识球队。
const englishLegacyNames = new Map<string, string>([
  ["伯恩利紫红", "club_622"],
  ["谢菲联刀锋", "club_708"],
  ["桑德兰黑猫", "club_722"],
  ["诺维奇金丝雀", "club_691"],
  ["沃特福德黄蜂", "club_732"],
  ["米德尔斯堡河畔", "club_685"],
  ["曼城蓝月", "club_679"],
  ["默西河红军", "club_676"],
  ["北伦敦枪手", "club_602"],
  ["西伦敦蓝军", "club_630"],
  ["北伦敦白百合", "club_728"],
  ["泰恩河喜鹊", "club_688"],
  ["维拉雄狮", "club_603"],
  ["东伦敦铁锤", "club_735"],
  ["伦敦老鹰", "club_642"],
  ["西伦敦农场", "club_654"],
  ["伍尔弗狼群", "club_740"],
  ["布伦特蜜蜂", "club_617"],
  ["南岸樱桃", "club_600"],
  ["默西河太妃", "club_649"],
  ["莱斯特狐狸", "club_673"],
  ["利兹白玫瑰", "club_671"],
  ["东岸拖拉机", "club_667"],
]);
const englishSources = new Map<number, string>();
for (const c of CLUBS_DB.clubs.filter((club) => isEnglishLeague(club.league))) {
  englishLegacyNames.set(c.display_name, c.club_id);
  englishSources.set(c.source_uid, c.club_id);
}
for (const c of Object.values(lowerClubs)) {
  englishLegacyNames.set(c.display_name, c.club_id);
}

function restoreEnglishIdentities(s) {
  const league: EnglishLeague = s.league;
  const saved: EnglishDivisions = s.career.director.england;
  const teams = s.leagueTeams;
  const promoted = s.world.leaguePromoted[league] || {};
  const currentIds = saved?.[league];
  const count = league === "英超" ? 20 : 24;
  if (teams.length !== count || new Set(teams.map((t) => t.id)).size !== count)
    throw Error("英格兰联赛席位不完整");
  if (saved) {
    const all = [...saved.英超, ...saved.英冠, ...saved.reserve];
    if (
      saved.英超.length !== 20 ||
      saved.英冠.length !== 24 ||
      new Set(all).size !== all.length ||
      !currentIds.includes(s.clubId)
    )
      throw Error("英格兰当季分区冲突");
  }

  // 正常档只核对当季身份，不按静态联赛或下一季快照重排已升降的球队。
  const used = new Set<string>();
  const valid = teams.every((team) => {
    const id = team.clubId || englishLegacyNames.get(team.name);
    const c = englishClub(id);
    const entry = promoted[team.id];
    if (
      !c || used.has(id) ||
      (saved ? !currentIds.includes(id) : CLUB_BY_ID[id]?.league !== league) ||
      (team.isPlayer && id !== s.clubId) ||
      (CLUB_BY_ID[id] && team.clubId !== id) ||
      team.sourceUid !== c.source_uid || team.name !== c.display_name ||
      team.short !== c.style.short ||
      (entry && (entry.name !== team.name || entry.short !== team.short ||
        (entry.clubId && entry.clubId !== id)))
    ) return false;
    used.add(id);
    return true;
  });
  if (valid) return;

  const divisions = saved || initialEnglishDivisions();
  const roster = divisions[league];
  const assigned = new Map<string, string>();
  used.clear();
  function claim(team, id: string) {
    if (!id || assigned.has(team.id) || used.has(id)) return;
    if (saved ? !roster.includes(id) : !englishClub(id)) return;
    if (CLUB_BY_ID[id] && !isEnglishLeague(CLUB_BY_ID[id].league)) return;
    assigned.set(team.id, id);
    used.add(id);
  }
  const rivals = teams.filter((t) => !t.isPlayer);
  const player = teams.find((t) => t.isPlayer);
  if (!player || rivals.length !== count - 1) throw Error("英格兰玩家席位冲突");
  claim(player, s.clubId);
  // 有分区时，db_ 席位标识本季真实参赛者。早期换名档优先保留有来源的球队。
  if (saved) {
    for (const t of rivals) {
      if (t.id.startsWith("db_")) claim(t, t.id.slice(3));
    }
  }
  for (const t of rivals) {
    claim(t, t.clubId);
    claim(t, englishSources.get(t.sourceUid));
  }
  for (const t of rivals) {
    const entry = promoted[t.id];
    claim(t, entry?.clubId);
    claim(t, englishLegacyNames.get(entry?.name));
    claim(t, englishLegacyNames.get(t.name));
  }
  for (const t of rivals) {
    if (t.id.startsWith("db_")) claim(t, t.id.slice(3));
  }
  // r_* 缺少唯一证据时，按原席位顺序分配未占用的本级 ID，不调用比赛随机数。
  const unused = roster.filter((id) => !used.has(id)).sort();
  for (const t of rivals) {
    if (!assigned.has(t.id)) claim(t, unused.shift());
  }
  if (assigned.size !== count) throw Error("英格兰联赛没有足够的可用球队");

  // 老档可能已有跨级升级。原级别的空缺由被替换球队补上，保持两级和候补池互斥。
  if (!saved) {
    const other = league === "英超" ? divisions.英冠 : divisions.英超;
    const incoming = [...used].filter((id) => !roster.includes(id));
    for (const id of incoming) {
      const from = other.includes(id) ? other : divisions.reserve;
      const outgoing = unused.shift();
      from[from.indexOf(id)] = outgoing;
      roster[roster.indexOf(outgoing)] = id;
    }
    s.career.director.england = divisions;
  }
  for (const t of rivals) {
    const id = assigned.get(t.id);
    const c = englishClub(id);
    const clubId = CLUB_BY_ID[id] ? id : null;
    t.clubId = clubId;
    t.sourceUid = c.source_uid;
    t.name = c.display_name;
    t.short = c.style.short;
    if (!saved) divisions.powers[id] = t.power;
    if (promoted[t.id] || t.id !== "db_" + id) {
      promoted[t.id] = { name: t.name, short: t.short, clubId };
    }
  }
  s.world.leaguePromoted[league] = promoted;
}

// 首回合由低排名队主场，次回合反向相加。决赛是中立场单场，不设客场进球优势。
function settleEnglishPlayoff(
  first: { hg: number; ag: number } | null,
  last: { hg: number; ag: number; gap: number; xg: number[] },
  random: () => number,
) {
  const a = last.hg + (first?.ag ?? 0);
  const b = last.ag + (first?.hg ?? 0);
  if (a !== b) return { a, b, winner: a > b ? 0 : 1, extra: null, pens: null };

  // 加时沿用决胜场的主场修正。只消耗原有的一次平局抽签，点球数单列。
  const { extra, pens, winner } = knockoutTiebreak(random(), last.gap, last.xg);
  return { a: a + extra[0], b: b + extra[1], winner, extra, pens };
}

function resolveEnglishSeason(
  s,
  frozen?: { 英超: string[]; 英冠: string[]; powers: Record<string, number> },
) {
  if (s.scenario || (!frozen && !isEnglishLeague(s.league))) return null;
  if (!frozen) restoreEnglishIdentities(s);
  const current: EnglishDivisions =
    s.career.director.england || initialEnglishDivisions();
  const powers = { ...current.powers, ...frozen?.powers };
  const random = frozen ? worldRandom(s, "england-playoffs") : seasonRandom(s, "england-leagues");
  for (const id of [...current.英超, ...current.英冠]) {
    powers[id] ??= CLUB_START_POWER[id];
  }
  // 排名按旧席位取得，升降按读档时确定的俱乐部身份结算。
  const played = frozen ? [] : standings(s).map((row) => {
    const id = row.clubId ?? englishLegacyNames.get(row.name);
    powers[id] = row.isPlayer ? teamPower(s) : row.power;
    return id;
  });

  // 老档没有另一组的逐场数据，保留原有种子推演。完整世界直接使用扣分后的终榜。
  function score(home: string, away: string, neutral = false) {
    const support = gateFanSupport(s, home);
    const venue = neutral ? 0 : powers[home] * fanBand(support).home;
    const gap = powers[home] - powers[away] + venue;
    const xg = expectedGoals(gap);
    return { hg: cupGoals(random, xg[0]), ag: cupGoals(random, xg[1]), gap, xg };
  }
  function rankDivision(ids: string[]) {
    const table = Object.fromEntries(
      ids.map((id) => [id, { pts: 0, gf: 0, ga: 0 }]),
    );
    for (const fixtures of buildSchedule(ids)) {
      for (const [home, away] of fixtures) {
        const { hg: h, ag: a } = score(home, away);
        const left = table[home];
        const right = table[away];
        left.gf += h;
        left.ga += a;
        right.gf += a;
        right.ga += h;
        left.pts += h > a ? 3 : h === a ? 1 : 0;
        right.pts += a > h ? 3 : a === h ? 1 : 0;
      }
    }
    return standings({ table, leagueTeams: ids.map((id) => ({ id })) }).map(
      (team) => team.id,
    );
  }
  const premier = frozen?.英超 ?? (s.league === "英超" ? played : rankDivision(current.英超));
  const championship = frozen?.英冠 ??
    (s.league === "英冠" ? played : rankDivision(current.英冠));
  const playoffs: string[] = [];
  const name = (id: string) => englishClub(id).display_name;

  // 第 3 对第 6、第 4 对第 5。半决赛低位队先主场，决赛单场中立场。
  function knockOut(a: string, b: string, final = false) {
    const first = final ? null : score(b, a);
    const last = score(a, b, final);
    const match = settleEnglishPlayoff(first, last, random);
    const winner = match.winner === 0 ? a : b;
    const stage = final ? "决赛" : "半决赛总比分";
    const detail = [`${stage} · ${name(a)} ${match.a}–${match.b} ${name(b)}`];
    if (match.extra) detail.push("加时 " + match.extra.join("–"));
    if (match.pens) detail.push("点球 " + match.pens.join("–"));
    detail.push(name(winner) + (final ? "升级" : "晋级"));
    playoffs.push(detail.join(" · "));
    return winner;
  }
  const semiA = knockOut(championship[2], championship[5]);
  const semiB = knockOut(championship[3], championship[4]);
  const winner = knockOut(semiA, semiB, true);
  const promoted = [...championship.slice(0, 2), winner];
  const relegated = premier.slice(-3);
  // 英甲没有可操作赛程。延续原本的英冠末位 AI 轮换，玩家的最低级别仍是英冠。
  const outgoing = championship
    .filter((id) => footballWorld(s).unemployed || id !== s.clubId)
    .slice(-3);
  const incoming = current.reserve.slice(0, 3);
  for (const order of [premier, championship]) {
    const median = leaguePowerMedian(order.map((id) => powers[id]));
    order.forEach((id, index) => {
      const drift = (median - powers[id]) * 0.08 + (random() - 0.5) * 6;
      powers[id] = round1(
        clamp(powers[id] + drift + (index < 4 ? 0.8 : 0), 105, 182),
      );
    });
  }
  const bottom = leaguePowerMedian(outgoing.map((id) => powers[id]));
  for (const id of incoming) {
    powers[id] ??= round1(bottom + (random() - 0.5) * 2.5);
  }
  const next: EnglishDivisions = {
    英超: [...premier.slice(0, -3), ...promoted],
    英冠: [
      ...championship.filter(
        (id) => !promoted.includes(id) && !outgoing.includes(id),
      ),
      ...relegated,
      ...incoming,
    ],
    reserve: [...current.reserve.slice(3), ...outgoing],
    promoted,
    relegated,
    incoming,
    powers,
  };
  const nextLeague = next.英超.includes(s.clubId) ? "英超" : "英冠";
  const summary = promoted.includes(s.clubId)
    ? winner === s.clubId
      ? "附加赛夺胜，升入英超"
      : "直接升入英超"
    : relegated.includes(s.clubId)
      ? "降入英冠"
      : championship.slice(2, 6).includes(s.clubId)
        ? "附加赛出局，留在英冠"
        : championship.slice(-3).includes(s.clubId)
          ? "英冠为最低可玩级别，下季留在英冠"
          : "留在" + nextLeague;
  return {
    next,
    nextLeague,
    summary,
    promoted,
    relegated,
    playoffs,
    upNames: promoted.map(name).join("、"),
    downNames: relegated.map(name).join("、"),
  };
}
