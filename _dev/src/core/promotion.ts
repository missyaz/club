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
    (divisions.promoted.includes(club.club_id) ||
      divisions.relegated.includes(club.club_id));
  // 连续两年跨级的俱乐部也先执行升班马或降班马目标。
  if (!changed && club.league === league) return club.board;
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

function resolveEnglishSeason(s) {
  if (s.scenario || !isEnglishLeague(s.league)) return null;
  const current: EnglishDivisions =
    s.career.director.england || initialEnglishDivisions();
  const powers = { ...current.powers };
  const random = seasonRandom(s, "england-leagues");
  for (const id of [...current.英超, ...current.英冠]) {
    powers[id] ??= CLUB_START_POWER[id];
  }
  // 早期六队库用 r_0、r_x18 等占位。按原赛程顺序分给尚未登场的球队，
  // 保留其本季积分、战力和玩家名次，不改写已完成的比赛。
  const existing = new Set(s.leagueTeams.map((t) => t.id));
  const unused = current[s.league].filter(
    (id) => id !== s.clubId && !existing.has("db_" + id),
  );
  const legacy = new Map(
    s.leagueTeams
      .filter((t) => t.id.startsWith("r_"))
      .map((t, i) => [t.id, unused[i]]),
  );
  const played = standings(s).map((row) => {
    const id = row.isPlayer
      ? s.clubId
      : row.clubId ?? legacy.get(row.id) ?? row.id.slice(3);
    powers[id] = row.isPlayer ? teamPower(s) : row.power;
    return id;
  });

  // 未执教的另一组按本季种子踢双循环，积分相同依次比较净胜球、进球数和 ID。
  function score(home: string, away: string, neutral = false) {
    const gap = powers[home] - powers[away] + (neutral ? 0 : 4);
    return [
      cupGoals(random, clamp(1.25 + gap * 0.052, 0.2, 4.2)),
      cupGoals(random, clamp(1.25 - gap * 0.052, 0.2, 4.2)),
    ];
  }
  function rankDivision(ids: string[]) {
    const table = Object.fromEntries(
      ids.map((id) => [id, { pts: 0, gf: 0, ga: 0 }]),
    );
    for (const fixtures of buildSchedule(ids)) {
      for (const [home, away] of fixtures) {
        const [h, a] = score(home, away);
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
  const premier = s.league === "英超" ? played : rankDivision(current.英超);
  const championship =
    s.league === "英冠" ? played : rankDivision(current.英冠);
  const playoffs: string[] = [];
  const name = (id: string) => englishClub(id).display_name;

  // 第 3 对第 6、第 4 对第 5。半决赛低位队先主场，决赛单场中立场。
  function knockOut(a: string, b: string, final = false) {
    const [firstB, firstA] = final ? [0, 0] : score(b, a);
    const [lastA, lastB] = score(a, b, final);
    const goalsA = lastA + firstA;
    const goalsB = lastB + firstB;
    const tied = goalsA === goalsB;
    const win = tied ? random() < 0.5 : goalsA > goalsB;
    const winner = win ? a : b;
    const stage = final ? "决赛" : "半决赛总比分";
    playoffs.push(
      `${stage} · ${name(a)} ${goalsA}–${goalsB} ${name(b)} · ${name(winner)}${tied ? "点球" : ""}${final ? "升级" : "晋级"}`,
    );
    return winner;
  }
  const semiA = knockOut(championship[2], championship[5]);
  const semiB = knockOut(championship[3], championship[4]);
  const winner = knockOut(semiA, semiB, true);
  const promoted = [...championship.slice(0, 2), winner];
  const relegated = premier.slice(-3);
  // 英甲没有可操作赛程。延续原本的英冠末位 AI 轮换，玩家的最低级别仍是英冠。
  const outgoing = championship.filter((id) => id !== s.clubId).slice(-3);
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
