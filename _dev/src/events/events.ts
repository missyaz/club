/* ============================================================
 * 足球总监模拟器 v1.1 · 旧事件处理器 (EVENTS_DATA)
 * - 15 个经典足坛事件 (no 1–15)
 * - 12 个纯离线随机事件 (no 16–27)
 * - 4 个延迟伏笔链专属引爆事件 (no 28–31)
 * 全部支持动态变量插槽 {playerName}/{newSigningName}/{coachName}/{rivalClub} 等
 * ============================================================ */
function buildTemplateCtx(s, overrides?: Record<string, string | number>) {
  const star = pickBestStar(s);
  const secondStar = s.squad.slice().sort(byAbilityDesc)[1] || star;
  const rival =
    s.lastOpponent ||
    (s.leagueTeams && s.leagueTeams[1] ? s.leagueTeams[1].name : "同城死敌");
  const ns = s.lastSigning;
  return {
    clubName: s.clubName,
    league: s.league,
    coachName: s.coach ? s.coach.name : "教练组",
    playerName: star ? star.name : "主力核心",
    secondPlayerName: secondStar ? secondStar.name : "替补主力",
    newSigningName: ns ? ns.name : star ? star.name : "核心新援",
    signingFee: ns ? `€${ns.fee}M` : "高额转会费",
    rivalClub: rival,
    streakCount: String(
      Math.max(2, s.streak.lossStreak || s.streak.unbeaten || 2),
    ),
    rank: s.rank ? `第 ${s.rank} 名` : "赛季初",
    goalLabel: s.board.goal_label,
    scoutName: s.staff.chief_scout.name,
    cfoName: s.staff.cfo.name,
    medicalName: s.staff.medical.name,
    youthName: s.staff.youth.name,
    prName: s.staff.pr.name,
    sponsorName: s.sponsor ? s.sponsor.name : "胸前赞助商",
    ...(overrides || {}),
  };
}

function fillTemplate(tpl, ctx) {
  return String(tpl || "").replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) =>
    ctx && ctx[k] != null ? String(ctx[k]) : "",
  );
}

const legacyEvents: EventDefinition[] = [
  ...classicEventsA,
  ...classicEventsB,
];

const EVENTS_DATA: EventDefinition[] = [
  ...legacyEvents,
  ...eventDirectory.slice(31).map(makeStory),
];
const EVENT_IDS = EVENTS_DATA.map((e) => e.id);
