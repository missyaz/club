/* ============================================================
 * 足球总监模拟器 v1.1 · 2. ENGINE（纯 JS 状态机，零 DOM 依赖）
 * - 条件权重导演系统（每回合动态 0–2 个随机事件 + 冷却防重）
 * - 每回合 2 点 AP 总监主动行动（定向挖宝 / 主动约谈 / 媒体操作 / 董事会汇报）
 * - 延迟伏笔链（delayedFlags 蝴蝶效应）
 * - FM 两阶段转会/续约博弈（模糊底价反馈 + 动态可调话术 + 体检/溢价风险）
 * ============================================================ */
let rng = Math.random;
function setRng(fn: () => number) {
  rng = typeof fn === "function" ? fn : Math.random;
}
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}
function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
function round5(v: number): number {
  return Math.round(v / 5) * 5;
}
function randf(a: number, b: number): number {
  return a + rng() * (b - a);
}
function randi(a: number, b: number): number {
  return Math.floor(rng() * (b - a + 1)) + a;
}
function pickOne<T>(arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}
function copy<T>(o: T): T {
  return JSON.parse(JSON.stringify(o));
}

function absTurn(s) {
  return ((s.season || 1) - 1) * 12 + (s.round || 1);
}
function clubDef(s) {
  return CLUB_BY_ID[s.clubId];
}
function coachDef(id) {
  return COACH_BY_ID[id];
}
function allMarketTargets(s) {
  return ((s && s.dynamicTargets) || []).concat(CLUBS_DB.transfer_market_pool);
}
function getTargetDef(s, id) {
  if (TARGET_BY_ID[id]) return TARGET_BY_ID[id];
  return s && Array.isArray(s.dynamicTargets)
    ? s.dynamicTargets.find((t) => t.player_id === id) || null
    : null;
}
function findPlayer(s, pid) {
  return s.squad.find((p) => p.player_id === pid) || null;
}
function findTeam(s, id) {
  return s.leagueTeams.find((t) => t.id === id) || null;
}
function hasTrait(p, trait) {
  return !!p && Array.isArray(p.traits) && p.traits.includes(trait);
}
function hasContractYear(p) {
  return (
    !!p &&
    (p.contract_years <= 1 ||
      hasTrait(p, "合同年") ||
      (p.traits || []).some((t) => t.includes("合同年")))
  );
}
function isWindowOpen(s) {
  return [3, 4, 8].includes(s.round);
}
function currentWindowKey(s) {
  return `${s.season}-${s.round <= 4 ? "summer" : "winter"}`;
}
function powerStage(s) {
  const p = s.coach ? s.coach.power : 0;
  return p >= 90 ? 3 : p >= 70 ? 2 : p >= 50 ? 1 : 0;
}
function stageMeta(s) {
  return STAGE_META[powerStage(s)];
}
function lockedBudget(s) {
  return powerStage(s) >= 2 ? round1(Math.max(0, s.cash) * 0.5) : 0;
}
function usableCash(s) {
  return round1(s.cash - lockedBudget(s));
}
function totalWage(s) {
  return round1(
    s.wageBase +
      youthWages(s) +
      s.squad.reduce((a, p) => a + (p.wage_k || 0), 0),
  );
}
function wageRoom(s) {
  return round1(s.wageCap - totalWage(s));
}

/* ---------- 旧存档无缝升级 v1.1 / v1.3 字段 ---------- */
function ensureStateV11(s) {
  if (!s) return s;
  if (typeof s.ap !== "number") s.ap = 2;
  if (typeof s.maxAp !== "number") s.maxAp = 2;
  if (!Array.isArray(s.delayedFlags)) s.delayedFlags = [];
  if (!s.eventCooldowns || typeof s.eventCooldowns !== "object")
    s.eventCooldowns = {};
  if (!Array.isArray(s.dynamicTargets)) s.dynamicTargets = [];
  if (!Array.isArray(s.pendingScoutTrips)) s.pendingScoutTrips = [];
  if (!Array.isArray(s.usedSourceUids)) s.usedSourceUids = [];
  if (!Array.isArray(s.loanedPlayers)) s.loanedPlayers = [];
  if (!Array.isArray(s.ledger)) s.ledger = [];
  if (!["calm", "normal", "drama"].includes(s.eventIntensity))
    s.eventIntensity = "normal";
  if (!s.mediaBuffs || typeof s.mediaBuffs !== "object")
    s.mediaBuffs = { saleBoost: 0, buyDiscount: 0 };
  if (!s.playerRenewalDiscount || typeof s.playerRenewalDiscount !== "object")
    s.playerRenewalDiscount = {};
  if (!s.boardReportHalf || typeof s.boardReportHalf !== "object")
    s.boardReportHalf = {};
  if (!s.apUsesThisRound || typeof s.apUsesThisRound !== "object")
    s.apUsesThisRound = {};
  if (typeof s.lastRoundEventCount !== "number")
    s.lastRoundEventCount = (s.inboxEvents || []).length;
  if (!s.career || typeof s.career !== "object")
    s.career = {
      seasons: 0,
      titles: 0,
      bestRank: null,
      clubs: [],
      reputation: 60,
    };
  if (typeof s.career.reputation !== "number") s.career.reputation = 60;
  for (const p of s.squad || [])
    if (typeof p.injuredRounds !== "number") p.injuredRounds = 0;
  if (typeof NEWGEN !== "undefined") NEWGEN.ensureState(s);
  ensureWorld(s);
  return s;
}

function recordLedger(s, label, amount) {
  if (!s) return;
  const amt = round1(Number(amount) || 0);
  if (Math.abs(amt) < 0.05) return;
  if (!Array.isArray(s.ledger)) s.ledger = [];
  if (amount < 0 && label.startsWith("签入 ")) {
    for (const q of s.world?.promises || []) {
      if (
        q.id === "coach" &&
        q.status === "进行中" &&
        q.season + 1 === s.season
      )
        q.spent = round1(q.spent - amount);
    }
  }
  s.ledger.push({
    season: s.season || 1,
    round: s.round || 1,
    label: String(label || "财政变动"),
    amount: amt,
  });
  if (s.ledger.length > 60) s.ledger.splice(0, s.ledger.length - 60);
}

function setEventIntensity(s, mode) {
  if (!s) return { ok: false, message: "无存档。" };
  if (!["calm", "normal", "drama"].includes(mode))
    return { ok: false, message: "无效烈度档位。" };
  s.eventIntensity = mode;
  const meta = (typeof EVENT_INTENSITIES !== "undefined" &&
    EVENT_INTENSITIES.find((x) => x.id === mode)) || { label: mode };
  return { ok: true, message: `事件烈度已切换为「${meta.label}」` };
}

function stableUnitHash(str) {
  let h = 2166136261 >>> 0;
  const text = String(str || "");
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function reservePriceRange(s, t, lockedAsk) {
  if (!t)
    return {
      lo: 1,
      hi: 2,
      fairLo: 1,
      fairHi: 2,
      scaleMin: 0,
      scaleMax: 10,
      isOverpriced: false,
      scoutLv: 1,
    };
  const ask = lockedAsk != null ? lockedAsk : effectiveAskingFee(s, t);
  const scoutLv = clamp(
    (s && s.staff && s.staff.chief_scout && s.staff.chief_scout.level) || 1,
    1,
    3,
  );
  const bias = stableUnitHash(`${t.player_id}|${(s && s.season) || 1}`);
  const isOverpriced =
    scoutLv >= 2 &&
    !!t.is_kickback_trap &&
    t.fair_value_m > 0 &&
    ask >= t.fair_value_m * 1.2;
  const sp = scoutLv >= 3 ? 0.05 : scoutLv === 2 ? 0.11 : 0.19;
  const lo = round1(Math.max(1, ask * (1 - sp * (0.65 + bias * 0.7))));
  const hi = round1(Math.max(lo + 1, ask * (1 + sp * (1.35 - bias * 0.7))));
  const fsp = scoutLv >= 3 ? 0.06 : 0.12;
  const fairBase = t.fair_value_m || ask;
  const fairLo = round1(Math.max(1, fairBase * (1 - fsp)));
  const fairHi = round1(Math.max(fairLo + 1, fairBase * (1 + fsp * 0.7)));
  const scaleMin = Math.max(0, Math.floor(Math.min(lo, fairLo, ask) * 0.55));
  const scaleMax = Math.max(scaleMin + 10, Math.ceil(Math.max(hi, ask) * 1.28));
  return { lo, hi, fairLo, fairHi, scaleMin, scaleMax, isOverpriced, scoutLv };
}

/* ---------- 延迟伏笔链工具 ---------- */
function addDelayedFlag(s, flagId, delayTurns, probability, payload) {
  ensureStateV11(s);
  const existing = s.delayedFlags.find(
    (f) =>
      f.flagId === flagId &&
      (!payload ||
        !payload.pid ||
        (f.payload && f.payload.pid === payload.pid)),
  );
  if (existing) {
    existing.probability = Math.min(
      0.95,
      Math.max(existing.probability, probability),
    );
    return existing;
  }
  const flag = {
    flagId,
    triggerAfterTurn: absTurn(s) + Math.max(1, delayTurns || 2),
    probability: clamp(probability || 0.7, 0.1, 0.95),
    payload: payload || {},
  };
  s.delayedFlags.push(flag);
  return flag;
}

/* ---------- 主帅钦点目标 & 有效要价（含冬窗抄底与媒体施压折让） ---------- */
function coachPinnedTargetId(s) {
  if (!s || !s.coach || powerStage(s) < 1) return null;
  if (
    s.market.mkt_01 &&
    isTargetAvailable(s, "mkt_01") &&
    s.coach.kickback_risk >= 0.15
  )
    return "mkt_01";
  const cands = allMarketTargets(s)
    .filter(
      (t) =>
        isTargetAvailable(s, t.player_id) &&
        t.tactic_tags.includes(s.coach.tactic),
    )
    .sort((a, b) => b.asking_fee_m - a.asking_fee_m);
  return cands[0] ? cands[0].player_id : null;
}

function effectiveAskingFee(s, t) {
  if (!t) return 0;
  let fee = t.asking_fee_m;
  if (s && s.round === 8 && t.player_id === "mkt_04") fee = round1(fee * 0.65);
  if (s && s.mediaBuffs && s.mediaBuffs.buyDiscount > 0)
    fee = round1(fee * (1 - s.mediaBuffs.buyDiscount));
  return Math.max(2, fee);
}

/* ---------- 阵容评分：严格按策划案公式（排除雪藏与伤缺球员） ---------- */
function coachRejectsPlayer(s, p) {
  return !!s.coach && s.coach.relation < 30 && p.origin && p.origin !== "squad";
}
function isPlayerOut(s, p) {
  return coachRejectsPlayer(s, p) || (p.injuredRounds || 0) > 0;
}
function effectiveSquad(s) {
  const all = s.squad;
  const usable = all.filter((p) => !isPlayerOut(s, p));
  return usable.length ? usable : all;
}
function squadBase(s) {
  const arr = effectiveSquad(s)
    .map((p) => p.ability)
    .sort((a, b) => b - a)
    .slice(0, 6);
  if (!arr.length) return 0;
  return round1(arr.reduce((a, b) => a + b, 0) / arr.length);
}
function tacticFit(s) {
  if (!s.coach) return 0.5;
  if (!s.squad.length) return 0;
  let total = 0,
    fitW = 0;
  for (const p of s.squad) {
    const w = p.ability * (p.age <= 23 ? 1.15 : 1);
    total += w;
    if (p.tactic_tags.includes(s.coach.tactic) && !isPlayerOut(s, p)) fitW += w;
  }
  return total > 0 ? fitW / total : 0;
}
function teamPower(s) {
  const base = squadBase(s);
  if (!s.coach) return round1(base * 0.82);
  return round1(
    base * (0.7 + 0.3 * tacticFit(s)) * (0.8 + (0.2 * s.lockerRoom) / 100) +
      s.coach.ability,
  );
}
function powerBreakdown(s) {
  const base = squadBase(s),
    fit = tacticFit(s),
    locker = s.lockerRoom;
  if (!s.coach)
    return {
      base,
      fit,
      locker,
      coachAbility: 0,
      power: round1(base * 0.82),
      noCoach: true,
    };
  const ability = s.coach.ability;
  const power = round1(
    base * (0.7 + 0.3 * fit) * (0.8 + (0.2 * locker) / 100) + ability,
  );
  return { base, fit, locker, coachAbility: ability, power, noCoach: false };
}
function bestFitTactic(s) {
  let best = TACTICS[0],
    score = -1;
  for (const t of TACTICS) {
    let v = 0;
    for (const p of s.squad)
      if (p.tactic_tags.includes(t)) v += p.ability * (p.age <= 23 ? 1.15 : 1);
    if (v > score) {
      score = v;
      best = t;
    }
  }
  return best;
}

function coachWishes(s) {
  if (!s.coach)
    return { fitPct: 0, weakPos: "门将", mismatched: [], recommended: [] };
  const fitPct = Math.round(tacticFit(s) * 100);
  const mismatched = s.squad.filter(
    (p) => !p.tactic_tags.includes(s.coach.tactic),
  );
  const havePos = new Set(s.squad.map((p) => p.position));
  const missingPos = POSITIONS.find((pos) => !havePos.has(pos));
  const lowest = s.squad.slice().sort((a, b) => a.ability - b.ability)[0];
  const weakPos = missingPos || (lowest ? lowest.position : "中场");
  const recommended = allMarketTargets(s)
    .filter(
      (t) =>
        isTargetAvailable(s, t.player_id) &&
        t.tactic_tags.includes(s.coach.tactic),
    )
    .slice(0, 3);
  return { fitPct, weakPos, mismatched, recommended };
}

/* ---------- 事件选人器 ---------- */
function byAbilityDesc(a, b) {
  return b.ability - a.ability || (a.player_id < b.player_id ? -1 : 1);
}
function pickContractStar(s) {
  const cands = s.squad
    .filter(
      (p) =>
        hasContractYear(p) || (p.traits || []).some((t) => t.includes("续约")),
    )
    .sort(byAbilityDesc);
  return cands[0] || null;
}
function pickStrikePlayer(s) {
  const rejected = s.squad
    .filter((p) => coachRejectsPlayer(s, p))
    .sort(byAbilityDesc);
  if (rejected.length) return rejected[0];
  const keys = [
    "易闹情绪",
    "合同年逼宫风险",
    "续约博弈",
    "偶发纪律问题",
    "高薪包袱",
  ];
  const cands = s.squad
    .filter((p) =>
      (p.traits || []).some((t) => keys.some((k) => t.includes(k))),
    )
    .sort(byAbilityDesc);
  return cands[0] || null;
}
function pickVeteran(s) {
  const cands = s.squad
    .filter((p) => p.age >= 32)
    .sort((a, b) => b.age - a.age || byAbilityDesc(a, b));
  return cands[0] || null;
}
function pickKeyMid(s) {
  const cands = s.squad
    .filter((p) => /中场|后腰/.test(p.position))
    .sort(byAbilityDesc);
  return cands[0] || s.squad.slice().sort(byAbilityDesc)[0] || null;
}
function pickBestStar(s) {
  return s.squad.slice().sort(byAbilityDesc)[0] || null;
}

/* ---------- 指标快照与差值 ---------- */
function metrics(s) {
  if (!s) return {};
  return {
    trust: round1(s.trust),
    relation: s.coach ? round1(s.coach.relation) : null,
    power: s.coach ? round1(s.coach.power) : null,
    locker: round1(s.lockerRoom),
    cash: round1(s.cash),
    usable: round1(usableCash(s)),
    ffp: round1(s.ffpMargin),
    base: round1(squadBase(s)),
    fit: round1(tacticFit(s) * 100),
    rating: round1(teamPower(s)),
    wage: round1(totalWage(s)),
    rank: s.rank || null,
    stage: powerStage(s),
  };
}
function diffMetrics(before, after) {
  const out = [];
  if (!before || !after) return out;
  for (const k of [
    "cash",
    "ffp",
    "trust",
    "relation",
    "power",
    "locker",
    "fit",
    "rating",
    "wage",
  ]) {
    if (before[k] == null || after[k] == null) continue;
    const d = round1(after[k] - before[k]);
    if (Math.abs(d) >= 0.05)
      out.push({ key: k, delta: d, from: before[k], to: after[k] });
  }
  if (before.rank != null && after.rank != null && before.rank !== after.rank) {
    out.push({
      key: "rank",
      delta: before.rank - after.rank,
      from: before.rank,
      to: after.rank,
    });
  }
  if (
    before.stage != null &&
    after.stage != null &&
    before.stage !== after.stage
  ) {
    out.push({
      key: "stage",
      delta: after.stage - before.stage,
      from: before.stage,
      to: after.stage,
    });
  }
  return out;
}

/* ---------- 20 队双循环赛程与积分榜 ---------- */
function buildSchedule(ids) {
  const n = ids.length,
    rest = ids.slice(1),
    first = [];
  for (let r = 0; r < n - 1; r++) {
    const list = [ids[0], ...rest],
      fixtures = [];
    for (let j = 0; j < n / 2; j++) {
      let h = list[j],
        a = list[n - 1 - j];
      if (j === 0 && r % 2 === 1) {
        const tmp = h;
        h = a;
        a = tmp;
      }
      fixtures.push([h, a]);
    }
    first.push(fixtures);
    rest.unshift(rest.pop());
  }
  return first.concat(first.map((rd) => rd.map(([h, a]) => [a, h])));
}
function buildLeague(s) {
  const rivals = [];
  for (const oc of CLUBS_DB.clubs.filter(
    (c) => c.league === s.league && c.club_id !== s.clubId,
  )) {
    rivals.push({
      id: "db_" + oc.club_id,
      name: oc.display_name,
      short: CLUB_STYLE[oc.club_id].short,
      power: CLUB_START_POWER[oc.club_id],
      isPlayer: false,
    });
  }
  (RIVALS_BY_LEAGUE[s.league] || []).forEach((r, i) => {
    rivals.push({
      id: "r_" + i,
      name: r.name,
      short: r.short,
      power: r.power,
      isPlayer: false,
    });
  });
  while (rivals.length < 19)
    rivals.push({
      id: "r_x" + rivals.length,
      name: "联赛对手 " + (rivals.length + 1),
      short: "对手",
      power: 122,
      isPlayer: false,
    });
  if (rivals.length > 19) rivals.length = 19;
  s.leagueTeams = [
    {
      id: "player",
      name: s.clubName,
      short: (CLUB_STYLE[s.clubId] || { short: s.clubName.slice(0, 2) }).short,
      isPlayer: true,
    },
    ...rivals,
  ];
  s.table = {};
  for (const t of s.leagueTeams)
    s.table[t.id] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
  s.schedule = buildSchedule(s.leagueTeams.map((t) => t.id));
  s.rank = null;
}
function standings(s) {
  const rows = s.leagueTeams.map((t) => {
    const r = s.table[t.id] || { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
    return {
      id: t.id,
      name: t.name,
      short: t.short,
      isPlayer: !!t.isPlayer,
      power: t.power,
      p: r.p,
      w: r.w,
      d: r.d,
      l: r.l,
      gf: r.gf,
      ga: r.ga,
      gd: r.gf - r.ga,
      pts: r.pts,
    };
  });
  rows.sort(
    (a, b) =>
      b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || (a.id < b.id ? -1 : 1),
  );
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}
function playerRank(s) {
  const row = standings(s).find((r) => r.isPlayer);
  return row ? row.rank : null;
}
function applyPointsDeduction(s, n) {
  s.pointsDeducted = (s.pointsDeducted || 0) + n;
  s.table.player.pts = Math.max(0, s.table.player.pts - n);
  s.rank = playerRank(s);
}
function poisson(lambda) {
  const L = Math.exp(-lambda);
  let k = 0,
    p = 1;
  do {
    k++;
    p *= rng();
  } while (p > L && k < 30);
  return Math.min(k - 1, 9);
}

/* ---------- 新闻日志 ---------- */
function addNews(s, kind, tag, title, text, tone) {
  s.newsSeq = (s.newsSeq || 0) + 1;
  s.news.push({
    id: s.newsSeq,
    season: s.season,
    round: s.round,
    kind: kind || "info",
    tag: tag || "俱乐部",
    title,
    text,
    tone: tone || "neutral",
  });
  if (s.news.length > 260) s.news.splice(0, s.news.length - 260);
}

/* ---------- 转会市场、定向球探目标与青训 ---------- */
function initMarketState() {
  const m = {};
  for (const t of CLUBS_DB.transfer_market_pool) {
    m[t.player_id] = {
      clubPatience: t.club_patience,
      agentPatience: t.agent_patience,
      blacklistWindow: null,
      signed: false,
      gone: false,
    };
  }
  return m;
}
function isTargetAvailable(s, id) {
  const m = s.market[id];
  if (!m || m.signed || m.gone) return false;
  if (m.blacklistWindow && m.blacklistWindow === currentWindowKey(s))
    return false;
  return true;
}
function availableTargets(s) {
  if (!isWindowOpen(s)) return [];
  return allMarketTargets(s).filter((t) => isTargetAvailable(s, t.player_id));
}
function bestAvailableTarget(s) {
  return (
    availableTargets(s)
      .slice()
      .sort((a, b) => b.true_ability - a.true_ability)[0] || null
  );
}
function getSellablePlayers(s, ignoreWindow) {
  if ((!ignoreWindow && !isWindowOpen(s)) || s.squad.length <= 4) return [];
  const stage = powerStage(s);
  return s.squad.filter(
    (p) =>
      !s.saleBlocked[p.player_id] &&
      !(stage >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT)),
  );
}

/* 真实球员池：每个数据库 UID 在同一存档内只可使用一次。 */
function sourceUidOf(p) {
  return p && p.source_uid != null ? String(p.source_uid) : null;
}
function ensureUsedSourceUids(s) {
  if (!Array.isArray(s.usedSourceUids)) s.usedSourceUids = [];
  return s.usedSourceUids;
}
function isSourceUidUsed(s, uid) {
  return uid != null && ensureUsedSourceUids(s).includes(String(uid));
}
function markSourceUidUsed(s, uid) {
  if (uid == null) return;
  const used = ensureUsedSourceUids(s);
  if (!used.includes(String(uid))) used.push(String(uid));
}
function releaseSourceUidUsed(s, uid) {
  if (uid == null) return;
  s.usedSourceUids = ensureUsedSourceUids(s).filter((id) => id !== String(uid));
}
function availableScoutProspects(s, regionId) {
  const pool =
    CLUBS_DB.prospect_pool && Array.isArray(CLUBS_DB.prospect_pool[regionId])
      ? CLUBS_DB.prospect_pool[regionId]
      : [];
  const squadUids = new Set((s.squad || []).map(sourceUidOf).filter(Boolean));
  return pool.filter(
    (p) =>
      !isSourceUidUsed(s, p.source_uid) && !squadUids.has(String(p.source_uid)),
  );
}
/* 按球探实际结算顺序模拟待处理考察：只有奇数序号且本区真实池非空才会消耗真实候选。 */
function pendingRealScoutReservations(s) {
  const reservations = {};
  const poolLeft = {};
  const hasNewgen = typeof NEWGEN !== "undefined";
  let seq = s.scoutSeq || 0;
  for (const tr of s.pendingScoutTrips || []) {
    if (!Object.prototype.hasOwnProperty.call(poolLeft, tr.regionId)) {
      poolLeft[tr.regionId] = availableScoutProspects(s, tr.regionId).length;
    }
    const left = poolLeft[tr.regionId];
    const useNewgen = hasNewgen && (left <= 0 || seq % 2 === 0);
    if (!useNewgen) {
      if (left <= 0) continue;
      reservations[tr.regionId] = (reservations[tr.regionId] || 0) + 1;
      poolLeft[tr.regionId] = left - 1;
    }
    seq += 1;
  }
  return reservations;
}
function scoutRegionRemaining(s, regionId) {
  const reserved = pendingRealScoutReservations(s)[regionId] || 0;
  return Math.max(0, availableScoutProspects(s, regionId).length - reserved);
}
function availableYouthProspects(s) {
  const club = clubDef(s);
  const pool =
    club && Array.isArray(club.youth_candidates) ? club.youth_candidates : [];
  const squadUids = new Set((s.squad || []).map(sourceUidOf).filter(Boolean));
  return pool.filter(
    (p) =>
      !isSourceUidUsed(s, p.source_uid) && !squadUids.has(String(p.source_uid)),
  );
}
function availableVeteranFreeAgents(s) {
  const pool = Array.isArray(CLUBS_DB.veteran_free_agents)
    ? CLUBS_DB.veteran_free_agents
    : [];
  const squadUids = new Set((s.squad || []).map(sourceUidOf).filter(Boolean));
  return pool.filter(
    (p) =>
      !isSourceUidUsed(s, p.source_uid) && !squadUids.has(String(p.source_uid)),
  );
}
function makeRealPlayer(s, src: PlayerSource, opt: PlayerOptions) {
  opt = opt || {};
  const extraTraits = Array.isArray(opt.extraTraits) ? opt.extraTraits : [];
  const traits = Array.from(new Set((src.traits || []).concat(extraTraits)));
  const p: RealPlayer = {
    player_id: opt.player_id || "real_" + src.source_uid,
    source_uid: src.source_uid,
    source_club_name: src.source_club_name || null,
    name: src.name,
    position: src.position,
    age: src.age,
    ability: src.ability,
    potential: src.potential,
    market_value_m: src.market_value_m,
    wage_k: round1(opt.wage_k == null ? src.wage_k : opt.wage_k),
    contract_years:
      opt.contract_years == null ? src.contract_years || 1 : opt.contract_years,
    role_promise: opt.role_promise || src.role_promise || "轮换奇兵",
    tactic_tags: (src.tactic_tags || []).slice(),
    traits,
    origin: opt.origin || "transfer",
    signedSeason: s.season,
    sellOnPercent: 0,
    releaseClause: false,
    bonusClause: false,
    bonusAmount: 0,
    hiddenInjury: (src.traits || []).includes("伤病隐患"),
    injuryRevealed: false,
    injuredRounds: 0,
    sourceId: opt.player_id || "real_" + src.source_uid,
  };
  if (opt.isProspect) p.isProspect = true;
  return p;
}

/* 定向球探：从真实球员库的对应区域挑选一名未发掘过的球员。 */
function createScoutedWonderkid(s, regionId) {
  const reg = SCOUT_REGIONS.find((r) => r.id === regionId) || SCOUT_REGIONS[0];
  const pool = availableScoutProspects(s, regionId);
  const useNewgen =
    typeof NEWGEN !== "undefined" &&
    (!pool.length || (s.scoutSeq || 0) % 2 === 0);
  if (!useNewgen && !pool.length) return null;
  if (useNewgen) NEWGEN.ensureState(s);
  const src = useNewgen ? NEWGEN.makeScoutProspect(s, regionId) : pickOne(pool);
  s.scoutSeq = (s.scoutSeq || 0) + 1;
  const pid = useNewgen ? src.player_id : `dyn_${s.season}_${s.scoutSeq}`;
  const scoutLv = clamp(Number(s.staff.chief_scout.level) || 1, 1, 3);
  const spread = scoutLv >= 3 ? 1 : scoutLv === 2 ? 3 : 7;
  const trueAb = src.ability;
  const lowEst = clamp(trueAb - randi(Math.max(1, spread - 2), spread), 1, 99);
  const hiEst = clamp(
    trueAb + randi(Math.max(1, spread - 1), spread + 1),
    lowEst,
    99,
  );
  const fair = round1(Math.max(0.3, Number(src.market_value_m) || 0));
  const ask = round1(Math.max(2, fair * (reg.askMultiplier || 1.05)));
  const target = {
    player_id: pid,
    source_uid: src.source_uid,
    source_club_name: src.source_club_name || null,
    name: src.name,
    position: src.position,
    age: src.age,
    scouted_ability_range: `${lowEst}–${hiEst}`,
    true_ability: trueAb,
    potential: src.potential,
    asking_fee_m: ask,
    fair_value_m: fair,
    market_value_m: fair,
    desired_wage_k: src.wage_k,
    desired_role: src.role_promise || (src.age <= 22 ? "未来之星" : "轮换奇兵"),
    club_patience: reg.id === "primeira" ? 2 : 3,
    agent_patience: 3,
    tactic_tags: (src.tactic_tags || []).slice(),
    hidden_injury_risk: (src.traits || []).includes("伤病隐患"),
    scoutRegion: reg.name,
    traits: (src.traits || []).slice(),
    potential_range: src.potential_range || null,
    is_newgen: !!src.is_newgen,
    note: useNewgen
      ? `${reg.name}球探从当地青训网络新发掘的${src.age}岁${src.position}（${src.source_club_name || "青训网络"}）`
      : `${reg.name}球探从真实球员库发掘的${src.age}岁${src.position}（${src.source_club_name || "自由球员"}）`,
  };
  markSourceUidUsed(s, src.source_uid);
  s.dynamicTargets.unshift(target);
  s.market[pid] = {
    clubPatience: target.club_patience,
    agentPatience: target.agent_patience,
    blacklistWindow: null,
    signed: false,
    gone: false,
  };
  return target;
}

function resolveScoutTrips(s) {
  if (!s.pendingScoutTrips || !s.pendingScoutTrips.length) return;
  const cur = absTurn(s);
  const ready = s.pendingScoutTrips.filter((tr) => tr.readyTurn <= cur);
  s.pendingScoutTrips = s.pendingScoutTrips.filter((tr) => tr.readyTurn > cur);
  for (const tr of ready) {
    const gem = createScoutedWonderkid(s, tr.regionId);
    if (gem) {
      profileOf(s, gem);
      remember(s, "球探发现 · " + tr.regionName, gem);
    }
    if (!gem) {
      addNews(
        s,
        "transfer",
        "球探挖宝报告",
        `${tr.regionName || "目标大区"}候选已全部发掘`,
        "真实球员池中已没有可发掘的新目标，本次考察未能带回新球员。",
        "warn",
      );
      continue;
    }
    addNews(
      s,
      "transfer",
      "球探挖宝报告",
      `球探在「${gem.scoutRegion}」发掘新目标：${gem.name}！`,
      `${gem.age}岁 ${gem.position}，评估能力 ${gem.scouted_ability_range}，标价 €${gem.asking_fee_m}M，已上架「转会市场」顶部可供谈判！`,
      "good",
    );
  }
}

function generateYouthProspect(s) {
  if (typeof NEWGEN !== "undefined") NEWGEN.ensureState(s);
  s.youthSeq = (s.youthSeq || 0) + 1;
  const pool = availableYouthProspects(s);
  if (typeof NEWGEN !== "undefined" && (!pool.length || s.youthSeq % 2 === 0)) {
    return NEWGEN.makeYouthProspect(s);
  }
  if (!pool.length) return null;
  const src = pickOne(pool);
  const p = makeRealPlayer(s, src, {
    player_id: "youth_" + s.season + "_" + s.youthSeq,
    origin: "youth",
    isProspect: true,
    contract_years: 1,
    role_promise: "未来之星",
    extraTraits: ["自家青训", "青训新星"],
  });
  markSourceUidUsed(s, src.source_uid);
  return p;
}
function prospectPotentialText(p) {
  if (!p) return "";
  return p.potential_range
    ? `${p.potential_range.lo}–${p.potential_range.hi}`
    : `${p.potential}`;
}
/* 公开的潜力口径：随机人使用球探评估区间中值，真实人仍使用库内潜力。 */
function prospectPotentialBasis(p) {
  if (!p) return 0;
  return p.potential_range
    ? (p.potential_range.lo + p.potential_range.hi) / 2
    : p.potential;
}
function prospectSaleValue(p) {
  if (!p) return 0;
  return round1(Math.max(10, prospectPotentialBasis(p) * 0.25));
}
function promoteYouthProspect(s, years, doubleWage) {
  if (!s.youthProspect) return null;
  const p = s.youthProspect;
  p.contract_years = years || 5;
  if (doubleWage) p.wage_k = round1(p.wage_k * 2);
  delete p.isProspect;
  p.origin = "youth";
  p.signedSeason = s.season;
  p.injuredRounds = 0;
  s.squad.push(p);
  joinClub(s, p, "青训提拔");
  s.youthProspect = s.world.batch.shift() || null;
  return p;
}
function sellYouthProspect(s, fee) {
  if (!s.youthProspect) return 0;
  const p = s.youthProspect;
  s.youthProspect = s.world.batch.shift() || null;
  p.departureDeal = true;
  depart(s, p, "青训出售");
  const f = round1(fee == null ? prospectSaleValue(p) : fee);
  s.cash = round1(s.cash + f);
  s.ffpMargin = round1(s.ffpMargin + f);
  s.seasonStats.sold = round1((s.seasonStats.sold || 0) + f);
  recordLedger(s, `青训套现 ${p.name}`, f);
  return f;
}
function removePlayer(s, pid) {
  const i = s.squad.findIndex((p) => p.player_id === pid);
  if (i >= 0) {
    const p = s.squad.splice(i, 1)[0];
    p.departureDeal = true;
    depart(s, p, p.destination ? "转会至 " + p.destination : "合同结束");
    return p;
  }
  return null;
}
function addSquadPlayerFromTarget(s, targetId, opt) {
  const t = getTargetDef(s, targetId),
    m = s.market[targetId];
  if (!t || !m || m.signed || m.gone) return null;
  const p = {
    player_id: t.player_id,
    source_uid: t.source_uid == null ? null : t.source_uid,
    source_club_name: t.source_club_name || null,
    name: t.name,
    position: t.position,
    age: t.age,
    ability: t.true_ability,
    potential: t.potential,
    market_value_m: t.market_value_m ?? t.fair_value_m,
    wage_k: opt.wage,
    contract_years: opt.years,
    role_promise: opt.role,
    tactic_tags: t.tactic_tags.slice(),
    traits: (t.traits || []).slice(),
    origin: "transfer",
    signedSeason: s.season,
    sellOnPercent: opt.sellOn || 0,
    releaseClause: !!opt.releaseClause,
    bonusClause: !!(opt.bonus || (opt.bonusAmount && opt.bonusAmount > 0)),
    bonusAmount:
      opt.bonusAmount != null ? round1(opt.bonusAmount) : opt.bonus ? 8 : 0,
    hiddenInjury: !!(t.hidden_injury_risk || opt.hiddenInjury),
    injuryRevealed: false,
    injuredRounds: 0,
    sourceId: t.player_id,
    potential_range: t.potential_range || null,
    is_newgen: !!t.is_newgen,
  };
  if (t.is_kickback_trap && !p.traits.includes(COACH_TRUSTEE_TRAIT))
    p.traits.push(COACH_TRUSTEE_TRAIT);
  if (p.hiddenInjury && !p.traits.includes("玻璃体质"))
    p.traits.push("玻璃体质");
  s.squad.push(p);
  joinClub(s, p, "转会签约");
  markSourceUidUsed(s, t.source_uid);
  m.signed = true;
  m.clubPatience = 0;
  m.agentPatience = 0;
  s.lastSigning = {
    name: p.name,
    fee: round1(opt.fee || t.asking_fee_m),
    pid: p.player_id,
  };
  return p;
}
function signTargetDirect(s, targetId, opt) {
  const t = getTargetDef(s, targetId),
    m = s.market[targetId];
  if (!t || !m || m.signed || m.gone) return null;
  const fee = round1(opt.fee);
  if (usableCash(s) + 0.001 < fee) return null;
  const pinnedId = coachPinnedTargetId(s);
  s.cash = round1(s.cash - fee);
  s.ffpMargin = round1(s.ffpMargin - fee);
  s.seasonStats.bought = round1((s.seasonStats.bought || 0) + fee);
  recordLedger(s, `签入 ${t.name}`, -fee);
  const p = addSquadPlayerFromTarget(s, targetId, { ...opt, fee });
  if (!p) return null;
  if (!opt.skipRelation && s.coach) {
    if (targetId === pinnedId) {
      s.coach.relation = clamp(s.coach.relation + 10, 0, 100);
      s.coach.power = clamp(s.coach.power + 6, 0, 100);
    } else if (p.tactic_tags.includes(s.coach.tactic))
      s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
    else {
      s.coach.relation = clamp(s.coach.relation - 5, 0, 100);
      s.coach.power = clamp(s.coach.power + 3, 0, 100);
    }
  }
  syncDominion(s);
  return p;
}

/* ---------- 新游戏（T1 默认携带现有未到期赞助，不卡推进！） ---------- */
function freshSeasonStats() {
  return { bought: 0, sold: 0 };
}
function newGame(
  clubId: string,
  career?: {
    seasons: number;
    titles: number;
    bestRank: number;
    clubs: string[];
    reputation?: number;
  },
) {
  const c = CLUB_BY_ID[clubId];
  if (!c) throw new Error("未知俱乐部: " + clubId);
  const squad = c.core_squad.map((p) => ({
    ...copy(p),
    origin: "squad",
    signedSeason: 0,
    sellOnPercent: 0,
    releaseClause: false,
    bonusClause: false,
    bonusAmount: 0,
    hiddenInjury: false,
    injuryRevealed: false,
    injuredRounds: 0,
  }));
  const coreWages = c.core_squad.reduce((a, p) => a + p.wage_k, 0);
  const car = career
    ? copy(career)
    : { seasons: 0, titles: 0, bestRank: null, clubs: [], reputation: 60 };
  if (typeof car.reputation !== "number") car.reputation = 60;
  if (!car.clubs.includes(c.display_name)) car.clubs.push(c.display_name);
  const dealM = c.finance.sponsor_deal_m;
  const defaultSponsor = {
    id: "existing",
    name: `${c.display_name}原胸前赞助（存续期）`,
    amount: dealM,
    upfront: round1(dealM * 0.55),
    tailAmount: round1(dealM * 0.45),
    risk: 0,
    collapseAt: null,
    collapsed: false,
    tailPaid: false,
    isExisting: true,
    yearsLeft: 1,
    signedSeason: 1,
  };
  const s = {
    v: 5,
    clubId: c.club_id,
    clubName: c.display_name,
    league: c.league,
    difficulty: c.difficulty,
    archetype: c.archetype_hint,
    season: 1,
    round: 1,
    ap: 2,
    maxAp: 2,
    trust: c.board.initial_trust,
    lockerRoom: c.locker_room_stability,
    cash: c.finance.transfer_budget_m,
    wageBase: Math.max(0, round1(c.finance.current_wage_k - coreWages)),
    wageCap: c.finance.wage_cap_k,
    ffpMargin: c.finance.ffp_margin_m,
    board: copy(c.board),
    coach: copy(c.current_coach),
    squad,
    staff: copy(c.staff),
    sponsor: defaultSponsor,
    market: initMarketState(),
    dynamicTargets: [],
    pendingScoutTrips: [],
    usedSourceUids: [],
    scoutSeq: 0,
    loanedPlayers: [],
    ledger: [],
    eventIntensity: "normal",
    negotiation: null,
    listing: null,
    windowKey: null,
    inboxEvents: [],
    news: [],
    newsSeq: 0,
    eventSeq: 0,
    eventCooldowns: {},
    delayedFlags: [],
    lastRoundEventCount: 0,
    mediaBuffs: { saleBoost: 0, buyDiscount: 0 },
    playerRenewalDiscount: {},
    boardReportHalf: {},
    apUsesThisRound: {},
    lastSigning: null,
    lastOpponent: null,
    seasonStats: freshSeasonStats(),
    history: [],
    lastWindow: null,
    rank: null,
    streak: { lossStreak: 0, unbeaten: 0 },
    roundResults: null,
    simMods: { boost: 0, penalty: 0 },
    counterUses: {},
    domino: { active: false, ticks: 0, sinceRound: null },
    bet: null,
    pledge: null,
    backedCoach: null,
    coachExtendedThisSeason: false,
    youthProspect: null,
    youthSeq: 0,
    betSeq: 0,
    receivables: [],
    saleBlocked: {},
    pointsDeducted: 0,
    audit: null,
    gameOver: null,
    career: car,
    chatLog: [],
    aiBonusUsedRound: null,
  };
  buildLeague(s);
  NEWGEN.initNewGame(s);
  ensureWorld(s, true);
  recruitBatch(s);
  beginRound(s);
  return s;
}

/* ---------- 夺权与危机检测 ---------- */
function syncDominion(s) {
  const stage = powerStage(s);
  if (stage === 3) {
    if (!s.domino || !s.domino.active) {
      s.domino = { active: true, ticks: 0, sinceRound: s.round };
      if (s.coach)
        addNews(
          s,
          "coach",
          "夺权危机",
          `${s.coach.name} 全面夺权！`,
          `话语权达到 ${Math.round(s.coach.power)}，自主买人权被冻结；3 回合内必须压回 90 以下！`,
          "danger",
        );
    }
  } else if (s.domino && s.domino.active) {
    s.domino = { active: false, ticks: 0, sinceRound: null };
    addNews(
      s,
      "coach",
      "权力回收",
      "全面夺权警报解除",
      `主帅话语权回落至 ${Math.round(s.coach ? s.coach.power : 0)}，你重新夺回转会话语权。`,
      "good",
    );
  }
}
function emergencySackUnlocked(s) {
  return (
    s.round >= 5 &&
    s.round <= 10 &&
    !!s.rank &&
    s.rank >= s.board.sack_trigger_rank &&
    !!s.coach &&
    !s.gameOver
  );
}
function nextMatchRound(s) {
  for (let r = s.round + 1; r <= 11; r++)
    if (ROUND_INFO[r] && ROUND_INFO[r].matches) return r;
  return null;
}
function ensureWindow(s) {
  if (!isWindowOpen(s)) return;
  const key = currentWindowKey(s);
  if (s.windowKey === key) return;
  s.windowKey = key;
  for (const t of allMarketTargets(s)) {
    const m = s.market[t.player_id];
    if (!m || m.signed || m.gone) continue;
    m.clubPatience = t.club_patience;
    m.agentPatience = t.agent_patience;
    m.blacklistWindow = null;
  }
  s.saleBlocked = {};
  addNews(
    s,
    "transfer",
    "转会窗",
    s.round === 8 ? "冬季转会窗开启" : "夏季转会窗开启",
    s.round === 8
      ? "仅此一轮的冬窗：抄底半年合同目标、签下球探挖宝新星或卖人平 FFP。"
      : "夏窗交易通道开放，可进行 FM 式买人、挂牌出售与核心续约。",
    "info",
  );
}

/* ---------- 条件权重导演系统：每回合动态触发 0–2 个随机事件 + 伏笔引爆 ---------- */
function calcTension(s) {
  let score = 0;
  if (s.streak.lossStreak >= 2) score += 26;
  if (s.streak.lossStreak >= 3) score += 16;
  if (s.ffpMargin <= 12) score += 22;
  if (s.ffpMargin < 0) score += 18;
  if (s.coach && s.coach.power >= 60) score += 22;
  if (s.coach && s.coach.power >= 75) score += 15;
  if (s.lockerRoom < 65) score += 18;
  if (s.lockerRoom < 45) score += 15;
  if (s.rank && s.rank > s.board.target_max_rank + 2) score += 20;
  const cyCount = s.squad.filter((p) => hasContractYear(p)).length;
  if (cyCount >= 2) score += 10;
  return clamp(score, 0, 100);
}

function pushEventInstance(s, ev, out, isFlag) {
  noteStory(s, ev, out.args || {});
  s.eventSeq = (s.eventSeq || 0) + 1;
  s.inboxEvents.push({
    uid: (isFlag ? "flev" : "ev") + s.season + "_" + s.eventSeq,
    eventId: ev.id,
    no: ev.no,
    tag: ev.tag,
    isFlag: !!isFlag,
    title: out.title || ev.title,
    text: out.text,
    args: out.args || {},
    options: ev.options.map((o) => ({
      label:
        typeof o.label === "function" ? o.label(s, out.args || {}) : o.label,
      hint:
        typeof o.hint === "function" ? o.hint(s, out.args || {}) : o.hint || "",
    })),
  });
}

function spawnEvents(s) {
  ensureStateV11(s);
  s.lastRoundEventCount = 0;
  if (s.round < 2 || s.round > 11) return;

  const cur = absTurn(s);
  let spawned = dueStories(s);

  // 1) 优先检定延迟伏笔链（蝴蝶效应）
  const remainFlags = [];
  for (const fl of s.delayedFlags) {
    if (cur < fl.triggerAfterTurn) {
      remainFlags.push(fl);
      continue;
    }
    if (spawned < 2 && rng() < fl.probability) {
      const evDef = EVENTS_DATA.find((e) => e.id === "flag_" + fl.flagId);
      if (evDef) {
        const out = evDef.build(s, fl.payload || {});
        if (out && out.text && eligibleStory(s, evDef, out.args?.pid)) {
          pushEventInstance(s, evDef, out, true);
          spawned++;
          continue; // 消耗该伏笔
        }
      }
    }
    // 若未引爆但只过 1 回合，保留 1 回合再检定一次，超时则自然消散
    if (cur <= fl.triggerAfterTurn + 1) remainFlags.push(fl);
  }
  s.delayedFlags = remainFlags;

  // 2) 确定本回合总事件额度（0 / 1 / 2），受事件烈度档位影响（默认 normal 保持原分布）
  const tension = calcTension(s);
  const isCalm =
    tension < 26 &&
    s.lockerRoom >= 68 &&
    s.ffpMargin > 12 &&
    (!s.rank || s.rank <= s.board.target_max_rank + 1);
  const roll = rng();
  const intensity = s.eventIntensity || "normal";
  let targetCount = 1;
  if (intensity === "calm") {
    if (isCalm) targetCount = roll < 0.58 ? 0 : roll < 0.94 ? 1 : 2;
    else if (tension < 55) targetCount = roll < 0.35 ? 0 : roll < 0.88 ? 1 : 2;
    else targetCount = roll < 0.15 ? 0 : roll < 0.72 ? 1 : 2;
  } else if (intensity === "drama") {
    if (isCalm) targetCount = roll < 0.12 ? 0 : roll < 0.62 ? 1 : 2;
    else if (tension < 55) targetCount = roll < 0.45 ? 1 : 2;
    else targetCount = roll < 0.22 ? 1 : 2;
  } else {
    if (isCalm) {
      targetCount = roll < 0.35 ? 0 : roll < 0.85 ? 1 : 2;
    } else if (tension < 55) {
      targetCount = roll < 0.16 ? 0 : roll < 0.76 ? 1 : 2;
    } else {
      targetCount = roll < 0.4 ? 1 : 2;
    }
  }

  // 必发危机事件（赞助暴雷 / 严重 FFP 突袭）无视 0 事件平静骰
  const eligible = [];
  for (const ev of EVENTS_DATA) {
    if (ev.category === "flag") continue;
    if (!ev.rounds.includes(s.round)) continue;
    const cdUntil = s.eventCooldowns[ev.id] || 0;
    if (cdUntil > cur) continue;
    if (!ev.when(s)) continue;
    const w = Math.max(1, typeof ev.weight === "function" ? ev.weight(s) : 10);
    if (ev.priority >= 15 || eligibleStory(s, ev))
      eligible.push({ ev, w: w * storyWeight(s, ev), prio: ev.priority || 0 });
  }

  const mustFire = eligible
    .filter((x) => x.prio >= 15)
    .sort((a, b) => b.prio - a.prio);
  for (const item of mustFire) {
    if (spawned >= 2 || !eligibleStory(s, item.ev)) {
      // 已满额或处于去重窗口时，必要财务处置仍需落账。
      const crisis = item.ev.build(s);
      const result = item.ev.options.at(-1).resolve(s, crisis.args);
      remember(s, item.ev.title + " · " + result.text, null, "财政");
      addNews(s, "finance", item.ev.tag, item.ev.title, result.text, "warn");
      s.eventCooldowns[item.ev.id] = cur + item.ev.cooldown;
      continue;
    }
    const out = item.ev.build(s);
    if (!out) continue;
    pushEventInstance(s, item.ev, out, false);
    s.eventCooldowns[item.ev.id] = cur + (item.ev.cooldown || 10);
    spawned++;
  }

  // 导演只申请普通卡位，不能挤掉到期分支和危机。
  if (spawned < targetCount && s.world.candidate) {
    if (attachEvent(s, s.world.candidate)) spawned++;
    delete s.world.candidate;
  }
  // 3) 条件加权无放回随机抽取至 targetCount
  const pool = eligible.filter((x) => x.prio < 15);
  while (spawned < targetCount && pool.length > 0) {
    const sumW = pool.reduce((acc, x) => acc + x.w, 0);
    let r = rng() * sumW;
    let pickIdx = 0;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].w;
      if (r <= 0) {
        pickIdx = i;
        break;
      }
    }
    const chosen = pool.splice(pickIdx, 1)[0];
    const out = chosen.ev.build(s);
    if (!out) continue;
    // 防止同回合两张事件卡指向同一名球员引发冲突
    const pid = out.args && out.args.pid;
    if (
      !eligibleStory(s, chosen.ev, pid) ||
      (chosen.ev.no === 12 && s.inboxEvents.some((e) => e.no === 14))
    )
      continue;
    pushEventInstance(s, chosen.ev, out, false);
    s.eventCooldowns[chosen.ev.id] = cur + (chosen.ev.cooldown || 9);
    spawned++;
  }

  s.lastRoundEventCount = spawned;
}

/* ---------- 动态注入自定义 AI 事件 ---------- */
function injectCustomEvent(s, spec) {
  if (!s || s.gameOver || s.round === 12)
    return { ok: false, message: "当前阶段无法注入突发事件。" };
  if (
    !spec ||
    !spec.title ||
    !spec.text ||
    !Array.isArray(spec.options) ||
    spec.options.length < 2
  ) {
    return { ok: false, message: "事件格式不完整。" };
  }
  s.eventSeq = (s.eventSeq || 0) + 1;
  const sanitized = {
    uid: "aiev" + s.eventSeq,
    eventId: "__custom__",
    no: 99,
    tag: String(spec.tag || "AI 突发").slice(0, 8),
    title: String(spec.title).slice(0, 32),
    text: String(spec.text).slice(0, 260),
    isAI: true,
    args: {},
    options: spec.options.slice(0, 3).map((o) => ({
      label: String(o.label || "执行方案").slice(0, 36),
      hint: String(o.hint || "").slice(0, 72),
      outcome: String(o.outcome || "决定已落实。").slice(0, 160),
      tone: ["good", "warn", "bad", "neutral"].includes(o.tone)
        ? o.tone
        : "neutral",
      effects: {
        trust: clamp(Number(o.effects && o.effects.trust) || 0, -15, 15),
        relation: clamp(Number(o.effects && o.effects.relation) || 0, -15, 15),
        power: clamp(Number(o.effects && o.effects.power) || 0, -15, 15),
        locker: clamp(Number(o.effects && o.effects.locker) || 0, -15, 15),
        cash: clamp(round1(Number(o.effects && o.effects.cash) || 0), -20, 20),
        ffp: clamp(round1(Number(o.effects && o.effects.ffp) || 0), -15, 15),
        boost: clamp(Number(o.effects && o.effects.boost) || 0, -5, 5),
      },
    })),
  };
  s.inboxEvents.unshift(sanitized);
  s.aiBonusUsedRound = s.round;
  return {
    ok: true,
    uid: sanitized.uid,
    message: `突发事件「${sanitized.title}」已送达收件箱！`,
  };
}

/* ---------- 回合开始 ---------- */
function beginRound(s) {
  ensureStateV11(s);
  s.ap = s.maxAp;
  s.counterUses = {};
  s.apUsesThisRound = {};
  resolveScoutTrips(s);
  careerRound(s);

  if (s.round === 12) {
    addNews(
      s,
      "board",
      "赛季审计",
      "赛季审计与财报核对开启",
      "董事会正在比对联赛最终排名、薪资帽与 FFP 财报。",
      "info",
    );
    runAudit(s);
    return;
  }

  const info = ROUND_INFO[s.round];
  if (info.matches) {
    if (s.world.specialist?.until >= absTurn(s)) s.simMods.boost += 1;
    simulateWindow(s);
    recordParticipation(s);
  }

  if (s.round === 1) {
    addNews(
      s,
      "board",
      "董事会",
      `S${s.season} 赛季定调：${s.board.goal_label}`,
      `老板风格「${s.board.owner_style}」。${s.sponsor ? `既有胸前赞助（尾款 €${s.sponsor.tailAmount}M 待 T09 结算）继续生效，你可随时在「积分财报」主动重签赞助。` : "胸前赞助已到期，请签署新赛季赞助合同。"}`,
      "info",
    );
    if (s.youthProspect) {
      addNews(
        s,
        "youth",
        "青训营",
        `青训新星 ${s.youthProspect.name} 冒头`,
        `${s.youthProspect.position}，${s.youthProspect.age}岁，${s.youthProspect.potential_range ? "潜力评估" : "潜力"} ${prospectPotentialText(s.youthProspect)}，可在「制服组」提拔或套现。`,
        "good",
      );
    }
  }
  if (s.round === 2 && s.coach) {
    const w = coachWishes(s);
    addNews(
      s,
      "coach",
      "战术参考",
      `${s.coach.name} 提交备战清单`,
      `主打「${s.coach.tactic}」，当前契合度 ${w.fitPct}%，建议补强「${w.weakPos}」。无需打卡确认，可自由使用 AP 或推进至夏窗。`,
      "info",
    );
  }
  if ([3, 4, 8].includes(s.round)) ensureWindow(s);

  if (s.round === 7) {
    if (s.staff.medical.level === 1 && rng() < 0.55) {
      s.simMods.penalty = (s.simMods.penalty || 0) + 3;
      s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
      addNews(
        s,
        "medical",
        "魔鬼赛程",
        "圣诞密集赛程爆发拉伤潮",
        `${s.staff.medical.name}（Lv.1）恢复方案滞后，下阶段战力 −3！`,
        "bad",
      );
    } else if (s.staff.medical.level >= 3) {
      s.simMods.boost = (s.simMods.boost || 0) + 2;
      addNews(
        s,
        "medical",
        "魔鬼赛程",
        "顶级医疗组护航圣诞赛程",
        `${s.staff.medical.name}（Lv.3）精准轮换负荷，全队零伤病，战力 +2！`,
        "good",
      );
    }
    if (s.staff.cfo.level >= 2 && s.ffpMargin <= 12) {
      addNews(
        s,
        "finance",
        "FFP 预警",
        "财务主管提前发出 FFP 预警",
        `当前 FFP 余量仅 €${round1(s.ffpMargin)}M，建议冬窗套现或用董事会汇报争取容忍度！`,
        "warn",
      );
    }
  }

  // T9 赞助尾款结算（若未暴雷）
  if (
    s.round === 9 &&
    s.sponsor &&
    !s.sponsor.collapsed &&
    !s.sponsor.tailPaid &&
    s.sponsor.collapseAt !== 9
  ) {
    const tail = round1(s.sponsor.tailAmount || 0);
    s.sponsor.tailPaid = true;
    if (tail > 0) {
      s.cash = round1(s.cash + tail);
      s.ffpMargin = round1(s.ffpMargin + round1(tail * 0.5));
      recordLedger(s, "胸前赞助尾款到账", tail);
      addNews(
        s,
        "finance",
        "赞助尾款",
        `胸前赞助尾款 €${tail}M 顺利到账`,
        `${s.sponsor.name} 如约结清下半程尾款，现金 +€${tail}M。`,
        "good",
      );
    }
  }

  // 主帅长期雪藏新援可能埋下 unhappy_star 伏笔
  if (s.coach && s.coach.relation < 30 && s.round >= 5) {
    const benched = s.squad.find(
      (p) => coachRejectsPlayer(s, p) && p.role_promise === "绝对核心",
    );
    if (benched)
      addDelayedFlag(s, "unhappy_star", 2, 0.72, {
        pid: benched.player_id,
        playerName: benched.name,
        reason: "违背绝对核心定位承诺遭长期雪藏",
      });
  }

  syncDominion(s);
  spawnEvents(s);
  checkFailures(s);
}

/* ---------- 赛段模拟 ---------- */
function simulateWindow(s) {
  const info = ROUND_INFO[s.round],
    [from, to] = info.matches;
  const beforeRank = s.rank;
  const playerPower =
    teamPower(s) + ((s.simMods.boost || 0) - (s.simMods.penalty || 0));
  const results = [];
  let w = 0,
    d = 0,
    l = 0,
    gf = 0,
    ga = 0,
    pts = 0;

  for (let rd = from; rd <= to; rd++) {
    const fixtures = s.schedule[rd - 1] || [];
    for (const [hid, aid] of fixtures) {
      const ht = findTeam(s, hid),
        at = findTeam(s, aid);
      const pH =
        (hid === "player" ? playerPower : ht.power) + randf(-8, 8) + 2.4;
      const pA = (aid === "player" ? playerPower : at.power) + randf(-8, 8);
      const diff = pH - pA;
      const gh = poisson(clamp(1.32 + diff * 0.052, 0.2, 4.2));
      const gA = poisson(clamp(1.18 - diff * 0.052, 0.15, 4.2));
      const th = s.table[hid],
        ta = s.table[aid];
      th.p++;
      ta.p++;
      th.gf += gh;
      th.ga += gA;
      ta.gf += gA;
      ta.ga += gh;
      if (gh > gA) {
        th.w++;
        ta.l++;
        th.pts += 3;
      } else if (gh < gA) {
        ta.w++;
        th.l++;
        ta.pts += 3;
      } else {
        th.d++;
        ta.d++;
        th.pts++;
        ta.pts++;
      }

      if (hid === "player" || aid === "player") {
        const isHome = hid === "player",
          opp = isHome ? at : ht;
        const pg = isHome ? gh : gA,
          og = isHome ? gA : gh;
        const result = pg > og ? "W" : pg < og ? "L" : "D";
        results.push({
          round: rd,
          opponent: opp.name,
          oppShort: opp.short,
          home: isHome,
          gf: pg,
          ga: og,
          result,
        });
        if (result === "W") {
          w++;
          pts += 3;
        } else if (result === "D") {
          d++;
          pts += 1;
        } else l++;
        gf += pg;
        ga += og;
      }
    }
  }
  s.simMods = { boost: 0, penalty: 0 };
  if (results.length) s.lastOpponent = results[results.length - 1].opponent;

  // 伤缺倒计时恢复
  for (const p of s.squad) {
    if ((p.injuredRounds || 0) > 0) {
      p.injuredRounds -= 1;
      if (p.injuredRounds === 0)
        addNews(
          s,
          "medical",
          "伤愈复出",
          `${p.name} 伤愈归队合练`,
          "医疗组亮起绿灯，已恢复正式比赛出战资格。",
          "good",
        );
    }
  }

  // 外租练级池成长（仅在存在外租球员时演算，不干扰常规随机序列）
  if (Array.isArray(s.loanedPlayers) && s.loanedPlayers.length) {
    for (const lp of s.loanedPlayers) {
      // 外租期间只更新估值和表现，能力与本队经历统一在季末结算。
      const valBump = round1(
        0.5 + stableUnitHash(`${lp.player_id}|val|${s.round}`) * 1.4,
      );
      lp.market_value_m = round1(
        Math.max(lp.market_value_m + valBump, calcMarketValue(lp)),
      );
    }
  }

  for (const r of results) {
    if (r.result === "L") {
      s.streak.lossStreak++;
      s.streak.unbeaten = 0;
    } else {
      s.streak.lossStreak = 0;
      if (r.result === "W") s.streak.unbeaten++;
    }
  }
  s.rank = playerRank(s);
  s.lastWindow = {
    round: s.round,
    from,
    to,
    results,
    w,
    d,
    l,
    gf,
    ga,
    pts,
    rank: s.rank,
    rankBefore: beforeRank,
  };
  s.roundResults = results;

  const avg = pts / results.length;
  let td = 0,
    pd = 0,
    rdlt = 0;
  if (avg >= 2.0) {
    td = 3;
    pd = 2;
    rdlt = 2;
  } else if (avg <= 0.85) {
    td = -4;
    pd = -1;
    rdlt = -2;
  }
  if (td < 0 && s.staff.pr.level >= 3) td = Math.min(0, td + 1);
  s.trust = clamp(s.trust + td, 0, 100);
  if (s.coach) {
    const ambBonus = avg >= 2.0 && s.coach.ambition >= 80 ? 2 : 0;
    s.coach.power = clamp(s.coach.power + pd + ambBonus, 0, 100);
    s.coach.relation = clamp(s.coach.relation + rdlt, 0, 100);
  }

  const star = pickBestStar(s);
  const headlineBody =
    avg >= 2
      ? `${star ? star.name + " 领衔爆发，" : ""}进 ${gf} 球失 ${ga} 球豪取 ${pts} 分，暂列第 ${s.rank} 名！`
      : avg <= 0.85
        ? `面对 ${s.lastOpponent || "强敌"} 等对手仅拿 ${pts} 分跌至第 ${s.rank} 名，${s.coach ? s.coach.name : "球队"} 与管理层双双承压！`
        : `进 ${gf} 球失 ${ga} 球拿 ${pts} 分暂列第 ${s.rank} 名（目标：${s.board.goal_label}），积分榜胶着。`;

  addNews(
    s,
    "match",
    `第 ${from}–${to} 轮战报`,
    `${w}胜 ${d}平 ${l}负 · 暂列第 ${s.rank} 名`,
    headlineBody,
    avg >= 2 ? "good" : avg <= 0.85 ? "bad" : "neutral",
  );

  evaluatePostMatch(s);
  syncDominion(s);
  checkFailures(s);
}

function evaluatePostMatch(s) {
  if (s.bet && s.bet.active) {
    s.bet = null;
    if (s.coach) {
      if (s.rank <= s.board.target_max_rank) {
        s.coach.power = clamp(s.coach.power + 12, 0, 100);
        s.trust = clamp(s.trust - 5, 0, 100);
        addNews(
          s,
          "coach",
          "对赌反噬",
          "主帅赢下战绩对赌！",
          `球队杀回第 ${s.rank} 名，主帅借势话语权 +12，信任 −5。`,
          "danger",
        );
      } else {
        const nm = s.coach.name;
        setInterimCoach(s);
        addNews(
          s,
          "coach",
          "对赌成功",
          `对赌条款生效：${nm} 免费下课！`,
          "未达目标区，主帅无偿解约，话语权清零！",
          "good",
        );
      }
    }
  }
  if (s.pledge && s.round >= s.pledge.dueRound) {
    const pledge = s.pledge;
    s.pledge = null;
    if (s.rank > pledge.target) {
      s.trust = clamp(s.trust - 20, 0, 100);
      addNews(
        s,
        "board",
        "军令状",
        "军令状落空：老板震怒！",
        `当前第 ${s.rank} 名未达第 ${pledge.target} 承诺，信任 −20。`,
        "danger",
      );
    } else {
      s.trust = clamp(s.trust + 6, 0, 100);
      addNews(
        s,
        "board",
        "军令状",
        "军令状兑现！",
        `球队重返第 ${s.rank} 名，完美履约，信任 +6！`,
        "good",
      );
    }
  }
  if (s.backedCoach && s.round >= s.backedCoach.dueRound) {
    const bk = s.backedCoach;
    s.backedCoach = null;
    if (s.rank <= s.board.target_max_rank || s.rank <= bk.startRank - 3) {
      s.trust = clamp(s.trust + 6, 0, 100);
      addNews(
        s,
        "board",
        "力保见效",
        "死保主帅赌对了！",
        `球队反弹至第 ${s.rank} 名，老板赞赏你的定力（信任 +6）。`,
        "good",
      );
    } else {
      s.trust = clamp(s.trust - 18, 0, 100);
      addNews(
        s,
        "board",
        "问责转向",
        "死保主帅失败：怒火烧向总监！",
        `球队仍停留在第 ${s.rank} 名，董事会信任 −18！`,
        "danger",
      );
    }
  }
}

function checkFailures(s) {
  if (s.gameOver) return;
  if (s.trust <= 0)
    finishGameOver(
      s,
      "fired",
      "老板信任归零 · 惨遭解雇",
      `董事会已对你失去全部耐心，你在 ${s.clubName} 的任期戛然而止。`,
    );
}
function finishGameOver(s, type, title, text) {
  if (s.gameOver) return;
  s.gameOver = {
    type,
    title,
    text,
    season: s.season,
    round: s.round,
    clubName: s.clubName,
    league: s.league,
    rank: s.rank,
    finalRank: s.audit ? s.audit.finalRank : s.rank,
    trust: round1(s.trust),
  };
  addNews(s, "board", "结局", title, text, "danger");
}
function setInterimCoach(s) {
  const tactic = bestFitTactic(s);
  s.coach = {
    coach_id: "interim_" + s.season + "_" + s.round,
    name: "临时主帅 · 助教团",
    archetype_hint: "免费内部过渡方案：话语权极低，适合撑到夏窗再聘大牌。",
    tactic,
    ability: 72,
    ambition: 20,
    power: 6,
    relation: 68,
    kickback_risk: 0,
    contract_years: 1,
    release_clause_m: 0,
    isInterim: true,
    hiredSeason: s.season,
  };
  s.bet = null;
  s.backedCoach = null;
  s.domino = { active: false, ticks: 0, sinceRound: null };
  s.counterUses = {};
}

/* ---------- 推进回合（T1 有存续赞助不锁死、T2 有现任主帅不锁死） ---------- */
function advanceRound(s) {
  ensureStateV11(s);
  if (!s) return { ok: false, message: "没有进行中的存档。" };
  if (s.gameOver) return { ok: false, message: "本局已结束。" };
  if (s.round >= 12)
    return { ok: false, message: "T12 赛季审计已完成，请点击进入下赛季。" };
  if (s.inboxEvents.length > 0)
    return {
      ok: false,
      message: `还有 ${s.inboxEvents.length} 条待办决策未拍板。`,
    };
  if (s.negotiation || s.listing)
    return { ok: false, message: "请先结束当前转会或合同谈判。" };
  if (s.round === 1 && !s.sponsor)
    return {
      ok: false,
      message: "原赞助合同已到期，请先签署新赛季胸前赞助商。",
    };
  if (!s.coach && s.round !== 1)
    return { ok: false, message: "帅位空缺：请先签约主帅或启用临时主帅。" };

  if ((s.round === 4 || s.round === 8) && powerStage(s) >= 1 && s.coach) {
    const pinned = coachPinnedTargetId(s);
    if (pinned && s.market[pinned] && !s.market[pinned].signed) {
      s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
      const t = getTargetDef(s, pinned);
      addNews(
        s,
        "coach",
        "窗口不满",
        `${s.coach.name} 对未签钦点目标不满`,
        `转会窗关闭，未买下他点名的 ${t ? t.name : "目标"}，主帅关系 −6。`,
        "warn",
      );
    }
  }

  if (powerStage(s) === 1 && s.coach) {
    s.trust = clamp(s.trust - 5, 0, 100);
    addNews(
      s,
      "coach",
      "媒体施压",
      "主帅舆论施压：老板信任 −5",
      `${s.coach.name} 话语权处于 50–69，持续放话施压，每回合信任 −5。`,
      "warn",
    );
    checkFailures(s);
    if (s.gameOver) return { ok: true, message: "老板信任归零，你被解雇了。" };
  }

  if (s.domino && s.domino.active && powerStage(s) === 3 && !s.gameOver) {
    s.domino.ticks = (s.domino.ticks || 0) + 1;
    if (s.domino.ticks >= 3) {
      finishGameOver(
        s,
        "marginalized",
        "全面架空 · 边缘化辞退",
        `${s.coach.name} 全面夺权持续 3 回合未被反制，你被边缘化辞退。`,
      );
      return { ok: true, message: s.gameOver.title };
    }
  }

  s.round += 1;
  beginRound(s);
  return {
    ok: true,
    message: s.gameOver
      ? s.gameOver.title
      : `进入 ${ROUND_INFO[s.round].code} · ${ROUND_INFO[s.round].title}`,
  };
}

/* ============================================================
 * 总监主动行动系统（每回合 2 点 AP）
 * ============================================================ */
function consumeAp(s, costAp, cashCost) {
  ensureStateV11(s);
  if (s.gameOver || s.round === 12)
    return { ok: false, message: "当前阶段无法执行主动行动。" };
  if (s.ap < costAp)
    return {
      ok: false,
      message: "本回合行动精力（AP）已用完，推进至下回合刷新。",
    };
  if (cashCost > 0 && usableCash(s) + 0.001 < cashCost)
    return { ok: false, message: `可用现金不足 €${cashCost}M。` };
  s.ap -= costAp;
  if (cashCost > 0) s.cash = round1(s.cash - cashCost);
  return { ok: true };
}

function apScoutRegion(s, regionId) {
  const reg = SCOUT_REGIONS.find((r) => r.id === regionId);
  if (!reg) return { ok: false, message: "未知球探大区。" };
  if (s.apUsesThisRound["scout_" + regionId])
    return { ok: false, message: `本回合已派员前往${reg.name}。` };
  const remaining = scoutRegionRemaining(s, regionId);
  const pay = consumeAp(s, 1, reg.cost);
  if (!pay.ok) return pay;
  s.apUsesThisRound["scout_" + regionId] = true;
  recordLedger(s, `定向球探·${reg.name}`, -reg.cost);
  s.pendingScoutTrips.push({
    regionId: reg.id,
    regionName: reg.name,
    readyTurn: absTurn(s) + 1,
  });
  addNews(
    s,
    "transfer",
    "定向挖宝",
    `派出球探团奔赴「${reg.name}」`,
    `考察费 €${reg.cost}M，下回合将带回 1 名可谈判的新目标（真实库尚余 ${remaining} 人，发掘完后青训网络仍会持续产出新星）！`,
    "info",
  );
  return {
    ok: true,
    message: `球探已出发前往${reg.name}（−1 AP，−€${reg.cost}M），下回合新目标上架！`,
  };
}

function apTalkCoach(s, mode) {
  if (!s.coach) return { ok: false, message: "当前帅位空缺。" };
  if (s.apUsesThisRound.talk_coach)
    return { ok: false, message: "本回合已约谈过主帅。" };
  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;
  s.apUsesThisRound.talk_coach = true;
  if (mode === "soothe") {
    s.coach.relation = clamp(s.coach.relation + 7, 0, 100);
    s.coach.power = clamp(s.coach.power + 2, 0, 100);
    addNews(
      s,
      "coach",
      "主动约谈",
      `办公室画饼安抚 ${s.coach.name}`,
      "你肯定了他的战术蓝图，主帅关系 +7（话语权微升 +2）。",
      "good",
    );
    syncDominion(s);
    return {
      ok: true,
      message: `安抚奏效：${s.coach.name} 关系 +7，话语权 +2（−1 AP）。`,
    };
  }
  s.coach.power = clamp(s.coach.power - 7, 0, 100);
  s.coach.relation = clamp(s.coach.relation - 5, 0, 100);
  s.trust = clamp(s.trust + 1, 0, 100);
  addNews(
    s,
    "coach",
    "主动约谈",
    `闭门敲打 ${s.coach.name}`,
    "你明确重申“转会与财政由总监主责”，主帅话语权 −7，关系 −5。",
    "warn",
  );
  syncDominion(s);
  return {
    ok: true,
    message: `敲打施压完成：主帅话语权 −7，关系 −5（−1 AP）。`,
  };
}

function apTalkPlayer(s, playerId, mode) {
  const p = findPlayer(s, playerId) || pickContractStar(s) || pickBestStar(s);
  if (!p) return { ok: false, message: "暂无可约谈球员。" };
  if (s.apUsesThisRound.talk_player)
    return { ok: false, message: "本回合已约谈过队内球员。" };
  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;
  s.apUsesThisRound.talk_player = true;
  if (mode === "probe") {
    s.playerRenewalDiscount[p.player_id] = 0.08;
    s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
    addNews(
      s,
      "transfer",
      "续约试探",
      `提前摸底 ${p.name} 续约意向`,
      `私下沟通顺畅，下次与 ${p.name} 谈判续约时其期望周薪下调 8%！`,
      "good",
    );
    return {
      ok: true,
      message: `试探成功！下次与 ${p.name} 续约周薪要求 −8%（−1 AP）。`,
    };
  }
  s.lockerRoom = clamp(s.lockerRoom + 6, 0, 100);
  addNews(
    s,
    "info",
    "更衣室安抚",
    `闭门约谈安抚 ${p.name}`,
    "你耐心倾听球员诉求并稳住军心，更衣室稳定 +6。",
    "good",
  );
  return { ok: true, message: `安抚 ${p.name} 成功：更衣室稳定 +6（−1 AP）。` };
}

function apMediaOp(s, opType) {
  if (s.apUsesThisRound["media_" + opType])
    return { ok: false, message: "本回合已执行过该媒体操作。" };
  const pay = consumeAp(s, 1, 3);
  if (!pay.ok) return pay;
  s.apUsesThisRound["media_" + opType] = true;
  recordLedger(s, "公关舆论操作", -3);

  if (opType === "hype_sale") {
    s.mediaBuffs.saleBoost = 0.15;
    addNews(
      s,
      "transfer",
      "媒体造势",
      "放出高光集锦吹捧待售球员",
      "花 €3M 投放专栏造势，下一次挂牌出售报价整体 +15%！",
      "good",
    );
    return {
      ok: true,
      message: "造势生效！下次挂牌出售报价 +15%（−1 AP，−€3M）。",
    };
  }
  if (opType === "pressure_buy") {
    s.mediaBuffs.buyDiscount = 0.1;
    addNews(
      s,
      "transfer",
      "舆论施压",
      "向目标俱乐部放风施压压价",
      "花 €3M 炒作球员思走传闻，下一次买人初始要价降低 10%！",
      "good",
    );
    return {
      ok: true,
      message: "施压生效！下次买人要价 −10%（−1 AP，−€3M）。",
    };
  }
  // hit_coach
  if (!s.coach) return { ok: false, message: "当前无现任主帅。" };
  const prob = [0, 0.38, 0.64, 0.85][s.staff.pr.level] || 0.38;
  if (rng() < prob) {
    const drop = 10 + 3 * s.staff.pr.level;
    s.coach.power = clamp(s.coach.power - drop, 0, 100);
    s.coach.relation = clamp(s.coach.relation - 7, 0, 100);
    addNews(
      s,
      "coach",
      "舆论打压",
      "媒体专栏精准削减主帅话语权",
      `放风奏效！${s.coach.name} 话语权 −${drop}，关系 −7。`,
      "good",
    );
    syncDominion(s);
    return {
      ok: true,
      message: `放风成功！主帅话语权 −${drop}（−1 AP，−€3M）。`,
    };
  }
  s.coach.power = clamp(s.coach.power + 4, 0, 100);
  s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
  if (s.staff.pr.level <= 2)
    addDelayedFlag(s, "media_leak_backfire", 2, 0.72, {
      reason: "低星公关放风打压主帅",
    });
  addNews(
    s,
    "coach",
    "舆论反噬",
    "放风打压主帅失败遭反噬",
    `公关 Lv.${s.staff.pr.level} 露出破绽，更衣室 −6，且暗藏信源泄露隐患！`,
    "bad",
  );
  syncDominion(s);
  return {
    ok: false,
    message: "放风失败遭反噬！更衣室 −6，且可能留下泄密伏笔（−1 AP）。",
  };
}

function apBoardReport(s, askType) {
  const half = s.round <= 6 ? "H1" : "H2";
  if (s.boardReportHalf[half])
    return {
      ok: false,
      message: `${half === "H1" ? "上半程(T1–T6)" : "下半程(T7–T11)"}已向董事会汇报过。`,
    };
  const pay = consumeAp(s, 1, 0);
  if (!pay.ok) return pay;
  s.boardReportHalf[half] = true;

  const rankOk = !s.rank || s.rank <= s.board.target_max_rank + 2;
  const score = s.trust + (rankOk ? 10 : -12);
  if (askType === "ffp") {
    if (score >= 68) {
      s.ffpMargin = round1(s.ffpMargin + 15);
      s.trust = clamp(s.trust - 3, 0, 100);
      addNews(
        s,
        "board",
        "董事会汇报",
        "董事会批复 €15M FFP 股东合规支持",
        "凭借扎实汇报与信任度，FFP 余量 +€15M（信任 −3）。",
        "good",
      );
      return { ok: true, message: "汇报成功！FFP 安全余量 +€15M（−1 AP）。" };
    }
    if (score >= 45) {
      s.ffpMargin = round1(s.ffpMargin + 8);
      s.trust = clamp(s.trust - 5, 0, 100);
      addNews(
        s,
        "board",
        "董事会汇报",
        "董事会勉强放宽 €8M FFP 额度",
        "FFP 余量 +€8M，信任 −5。",
        "warn",
      );
      return {
        ok: true,
        message: "汇报部分获批：FFP +€8M，信任 −5（−1 AP）。",
      };
    }
    s.trust = clamp(s.trust - 4, 0, 100);
    return {
      ok: false,
      message: "信任不足，董事会驳回 FFP 调整请求（信任 −4，−1 AP）。",
    };
  }
  // cash
  if (score >= 70) {
    s.cash = round1(s.cash + 14);
    s.ffpMargin = round1(s.ffpMargin - 4);
    s.trust = clamp(s.trust - 4, 0, 100);
    recordLedger(s, "董事会追加预算", 14);
    addNews(
      s,
      "board",
      "董事会汇报",
      "董事会批复 €14M 追加转会预算",
      "现金 +€14M，FFP −4M，信任 −4。",
      "good",
    );
    return { ok: true, message: "汇报成功！追加现金预算 +€14M（−1 AP）。" };
  }
  if (score >= 48) {
    s.cash = round1(s.cash + 8);
    s.ffpMargin = round1(s.ffpMargin - 3);
    s.trust = clamp(s.trust - 6, 0, 100);
    recordLedger(s, "董事会应急预算", 8);
    addNews(
      s,
      "board",
      "董事会汇报",
      "董事会批复 €8M 应急转会款",
      "现金 +€8M，信任 −6。",
      "warn",
    );
    return { ok: true, message: "获批 €8M 追加预算，老板信任 −6（−1 AP）。" };
  }
  s.trust = clamp(s.trust - 4, 0, 100);
  return {
    ok: false,
    message: "排名或信任偏低，老板驳回了追加预算申请（信任 −4，−1 AP）。",
  };
}

/* ---------- 赛季审计与下赛季 ---------- */
function calcMarketValue(p) {
  const potentialBasis = prospectPotentialBasis(p);
  let v =
    Math.pow(Math.max(0, p.ability - 60), 1.75) * 0.23 +
    Math.max(0, potentialBasis - p.ability) * 0.45 +
    4;
  if (p.age <= 21) v *= 1.25;
  else if (p.age >= 31) v *= 0.55;
  else if (p.age >= 29) v *= 0.8;
  return round1(Math.max(1, v));
}

function runAudit(s) {
  if (s.audit || s.gameOver) return;
  const c = clubDef(s),
    target = s.board.target_max_rank;
  const trustBefore = s.trust;
  let trustDelta = 0;
  const notes = [];
  let ffpPenalty = 0;

  if (s.ffpMargin < 0) {
    ffpPenalty = 6;
    applyPointsDeduction(s, 6);
    trustDelta -= 6;
    notes.push(
      `FFP 触碰红线（−€${Math.abs(round1(s.ffpMargin))}M）：联赛扣 6 分，信任 −6`,
    );
  }
  const finalRank = playerRank(s);
  s.rank = finalRank;
  const met = finalRank <= target;
  if (met) {
    const extra = finalRank === 1 ? 10 : finalRank < target ? 4 : 0;
    trustDelta += 12 + extra;
    notes.push(
      `达成目标「${s.board.goal_label}」（第 ${finalRank} 名）：信任 +${12 + extra}`,
    );
  } else {
    const d = Math.min(38, 8 + (finalRank - target) * 2);
    trustDelta -= d;
    notes.push(
      `未达目标「${s.board.goal_label}」（第 ${finalRank} 名）：信任 −${d}`,
    );
  }

  const wgOver = totalWage(s) > s.wageCap;
  if (wgOver) {
    trustDelta -= 6;
    notes.push(
      `周薪超出薪资帽（€${round1(totalWage(s))}K / €${s.wageCap}K）：信任 −6`,
    );
  }

  const prize = met ? (finalRank === 1 ? 32 : finalRank <= 4 ? 22 : 14) : 6;
  s.cash = round1(s.cash + prize);
  notes.push(`联赛分红奖金：现金 +€${prize}M`);
  recordLedger(s, "联赛分红奖金", prize);

  let bonusPaid = 0;
  if (finalRank <= 4) {
    for (const p of s.squad)
      if (p.bonusClause && p.bonusAmount) {
        bonusPaid += p.bonusAmount;
        p.bonusClause = false;
        p.bonusAmount = 0;
      }
    if (bonusPaid > 0) {
      s.cash = round1(s.cash - bonusPaid);
      recordLedger(s, "转会浮动奖金兑现", -bonusPaid);
      notes.push(`进前四浮动奖金兑现：现金 −€${bonusPaid}M`);
    }
  }

  const newTrust = clamp(s.trust + trustDelta, 0, 100);
  s.trust = newTrust;
  const missBy = finalRank - target;
  const fired =
    newTrust <= 0 || (!met && newTrust < 26) || (missBy >= 8 && newTrust < 40);

  let budgetNext = c.finance.transfer_budget_m;
  if (met) budgetNext *= finalRank === 1 ? 1.25 : 1.1;
  else budgetNext *= newTrust < 40 ? 0.65 : 0.8;
  budgetNext = round1(budgetNext);

  let grade = "D";
  if (met && finalRank === 1) grade = "S";
  else if (met && newTrust >= 65) grade = "A";
  else if (met) grade = "B";
  else if (newTrust >= 45) grade = "C";

  const repBefore =
    typeof s.career.reputation === "number" ? s.career.reputation : 60;
  let repDelta = met
    ? finalRank === 1
      ? 22
      : finalRank < target
        ? 16
        : 11
    : -Math.min(18, 5 + Math.max(0, missBy) * 2);
  repDelta += ffpPenalty > 0 ? -6 : 2;
  if (wgOver) repDelta -= 2;
  const repAfter = clamp(repBefore + repDelta, 0, 100);
  s.career.reputation = repAfter;
  const netSpend = round1(
    (s.seasonStats.sold || 0) - (s.seasonStats.bought || 0),
  );

  let coachVerdict = "留任";
  if (s.coach) {
    if (!met && (newTrust < 28 || missBy >= 6)) {
      coachVerdict = "董事会解雇";
      s.coach = null;
      s.bet = null;
    } else if (!met && missBy >= 3) coachVerdict = "留任察看";
  } else coachVerdict = "空缺";

  const elitePool = [
    "esp_mad_white",
    "eng_man_red",
    "fra_par_crown",
    "ita_mil_inter",
  ].filter((id) => id !== s.clubId);
  const offerClub =
    (met &&
      newTrust >= 68 &&
      (finalRank <= Math.max(2, target) || finalRank === 1)) ||
    (met && repAfter >= 75)
      ? elitePool[0]
      : null;
  const highlightSigning = s.lastSigning
    ? `转会窗签下的 ${s.lastSigning.name} 成为关键拼图，`
    : "";
  const boardComment = fired
    ? `最终仅列第 ${finalRank} 名且信任跌至 ${newTrust}，董事会认为本赛季竞技与经营均未达底线，决定即时终止你的总监任期。`
    : met
      ? `顶住赛季起伏锁定第 ${finalRank} 名顺利完成「${s.board.goal_label}」，${highlightSigning}${ffpPenalty > 0 ? "虽有 FFP 扣分隐忧，但" : "FFP 账本健康稳健，"}董事会批准你留任并批复下季基础预算 €${budgetNext}M！`
      : `最终位列第 ${finalRank} 名略逊于「${s.board.goal_label}」，但董事会认可你在更衣室与账本上的止损努力，决定再给一个赛季并批复 €${budgetNext}M 预算。`;

  s.audit = {
    season: s.season,
    finalRank,
    target,
    met,
    missBy,
    trustBefore,
    trustDelta,
    newTrust,
    wageOver: wgOver,
    ffpPenalty,
    prize,
    bonusPaid,
    notes,
    grade,
    coachVerdict,
    budgetNext,
    netSpend,
    repBefore,
    repDelta,
    reputation: repAfter,
    boardComment,
    eliteOffer: offerClub
      ? {
          clubId: offerClub,
          name: CLUB_BY_ID[offerClub].display_name,
          league: CLUB_BY_ID[offerClub].league,
          budget: CLUB_BY_ID[offerClub].finance.transfer_budget_m,
        }
      : null,
  };
  s.career.seasons = (s.career.seasons || 0) + 1;
  if (finalRank === 1) s.career.titles = (s.career.titles || 0) + 1;
  s.career.bestRank =
    s.career.bestRank == null
      ? finalRank
      : Math.min(s.career.bestRank, finalRank);
  if (!s.career.clubs.includes(s.clubName)) s.career.clubs.push(s.clubName);

  addNews(
    s,
    "board",
    "赛季审计",
    `S${s.season} 结算：第 ${finalRank} 名 · 评级 ${grade}`,
    notes.join("；") + `。最终信任 ${newTrust}。`,
    fired ? "danger" : met ? "good" : "warn",
  );
  if (fired)
    finishGameOver(
      s,
      "audit_fired",
      "赛季审计未通过 · 惨遭解雇",
      `目标「${s.board.goal_label}」最终第 ${finalRank} 名，信任 ${newTrust}，董事会解除你的职务。`,
    );
}

function nextSeason(s) {
  if (s.gameOver) return { ok: false, message: "本局已结束。" };
  if (s.round !== 12 || !s.audit)
    return { ok: false, message: "尚未完成 T12 赛季审计。" };
  const audit = s.audit,
    c = clubDef(s);
  s.history.push({
    season: s.season,
    league: s.league,
    club: s.clubName,
    finalRank: audit.finalRank,
    met: audit.met,
    trust: audit.newTrust,
    grade: audit.grade,
    champion: audit.finalRank === 1,
  });
  const plan = evaluation(s);
  s.world.growthPlan = Object.fromEntries(plan.players);
  careerEnd(s);
  (s.world.evaluations ??= {})[s.season] = s.world.growthPlan;
  delete s.world.growthPlan;
  s.season += 1;
  s.round = 1;
  s.cash = round1(Math.max(0, s.cash) + audit.budgetNext);
  s.ffpMargin = round1(
    c.finance.ffp_margin_m * 0.85 + Math.max(0, s.ffpMargin) * 0.3,
  );
  s.trust = clamp(s.trust + 4, 0, 100);
  s.lockerRoom = clamp(s.lockerRoom + 8, 0, 100);

  const due = s.receivables.filter((r) => r.dueSeason <= s.season);
  s.receivables = s.receivables.filter((r) => r.dueSeason > s.season);

  s.news = [];
  s.newsSeq = 0;
  s.inboxEvents = [];
  s.eventSeq = 0;
  s.audit = null;
  s.pointsDeducted = 0;
  s.lastWindow = null;
  s.bet = null;
  s.pledge = null;
  s.backedCoach = null;
  s.boardReportHalf = {};
  s.coachExtendedThisSeason = false;
  s.simMods = { boost: 0, penalty: 0 };
  s.counterUses = {};
  s.negotiation = null;
  s.listing = null;
  s.saleBlocked = {};
  s.windowKey = null;
  s.sponsor = null; // 下赛季胸前赞助到期，需要重新招商
  s.aiBonusUsedRound = null;
  s.domino = { active: false, ticks: 0, sinceRound: null };
  s.streak = { lossStreak: 0, unbeaten: 0 };
  s.roundResults = null;
  s.rank = null;
  s.seasonStats = freshSeasonStats();
  s.ledger = [];

  const leaving = [];
  for (const p of s.squad) {
    p.age += 1;
    p.contract_years = (p.contract_years || 1) - 1;
    p.injuredRounds = 0;
    // 成长已按全季有效参与度统一结算。
    p.market_value_m = calcMarketValue(p);
  }
  for (const p of s.squad.slice()) {
    if (p.contract_years <= 0 && s.squad.length > 4) {
      leaving.push(p);
      removePlayer(s, p.player_id);
    } else if (p.contract_years <= 0) p.contract_years = 1;
  }

  // 外租练级球员赛季末回归一线队（在到期离队腾出名额后执行；若仍满 30 人则续租保留，不静默丢失）
  const returnedLoans = [];
  const extendedLoans = [];
  if (Array.isArray(s.loanedPlayers) && s.loanedPlayers.length) {
    for (const lp of s.loanedPlayers) {
      lp.age += 1;
      lp.contract_years = Math.max(1, (lp.contract_years || 1) - 1);
      lp.injuredRounds = 0;
      lp.market_value_m = calcMarketValue(lp);
      if (s.squad.length < 30) {
        const clean = copy(lp);
        delete clean.loan;
        delete clean.loanClub;
        delete clean.loanSeason;
        delete clean.loanRound;
        delete clean.valueAtLoan;
        delete clean.abilityAtLoan;
        s.squad.push(clean);
        returnedLoans.push(clean.name);
      } else {
        lp.loan = { results: [], appearances: 0 };
        extendedLoans.push(lp);
      }
    }
    s.loanedPlayers = extendedLoans;
  }
  if (s.coach) {
    s.coach.contract_years = (s.coach.contract_years || 1) - 1;
    s.coach.power = clamp(s.coach.power - 8, 0, 100);
    if (s.coach.contract_years <= 0) {
      const nm = s.coach.name;
      s.coach = null;
      s.bet = null;
      addNews(
        s,
        "coach",
        "主帅离任",
        `${nm} 合同到期离任`,
        "教练席空缺，请物色新任主帅。",
        "warn",
      );
    }
  }
  s.wageCap = c.finance.wage_cap_k;
  s.board = copy(c.board);
  buildLeague(s);
  NEWGEN.refreshMarkets(s);
  for (const t of allMarketTargets(s)) {
    const m = s.market[t.player_id];
    if (!m || m.signed || m.gone) continue;
    m.clubPatience = t.club_patience;
    m.agentPatience = t.agent_patience;
    m.blacklistWindow = null;
  }
  startTheme(s);
  recruitBatch(s);
  addNews(
    s,
    "board",
    "新赛季",
    `第 ${s.season} 赛季启幕 · 新预算 €${audit.budgetNext}M`,
    `留任开启新征程！${returnedLoans.length ? "外租回归：" + returnedLoans.join("、") + "。" : ""}${leaving.length ? "合同到期离队：" + leaving.map((p) => p.name).join("、") + "。" : "核心框架保持完整。"}`,
    "good",
  );
  recordLedger(s, `S${s.season} 董事会初始预算`, audit.budgetNext);
  for (const r of due) {
    s.cash = round1(s.cash + r.amount);
    s.ffpMargin = round1(s.ffpMargin + r.amount);
    recordLedger(s, `尾款/二转·${r.playerName}`, r.amount);
    addNews(
      s,
      "finance",
      "尾款/二转",
      `入账 €${r.amount}M（${r.playerName}）`,
      `${r.buyer} 结清分期/二转分成！`,
      "good",
    );
  }
  beginRound(s);
  return {
    ok: true,
    message: `第 ${s.season} 赛季开启，新预算 €${audit.budgetNext}M 到账！`,
  };
}

function acceptEliteOffer(s) {
  if (!s || s.gameOver || !s.audit || !s.audit.eliteOffer)
    return { ok: false, message: "暂无豪门邀约。" };
  const dest = s.audit.eliteOffer.clubId;
  return {
    ok: true,
    message: `你接受了 ${CLUB_BY_ID[dest].display_name} 的高薪邀约！`,
    state: newGame(dest, copy(s.career)),
  };
}

/* ---------- 决策卡结算 ---------- */
function resolveEvent(s, uid, optionIndex) {
  const i = s.inboxEvents.findIndex((e) => e.uid === uid);
  if (i < 0) return { ok: false, message: "该待办已处理。" };
  const inst = s.inboxEvents[i];
  if (inst.eventId === "academy_trial")
    return resolveTrial(s, inst, i, optionIndex);
  if (inst.eventId === "__director__")
    return resolveProposal(s, inst, i, optionIndex);
  // 模型提议也按本地事件定义结算。

  if (inst.eventId === "__custom__") {
    const opt = inst.options[optionIndex];
    if (!opt) return { ok: false, message: "无效选项。" };
    const ef = opt.effects || {};
    if (ef.cash < 0 && usableCash(s) + 0.001 < Math.abs(ef.cash))
      return { ok: false, message: `可用现金不足 €${Math.abs(ef.cash)}M。` };
    if (ef.cash) {
      s.cash = round1(s.cash + ef.cash);
      recordLedger(s, inst.title, ef.cash);
    }
    if (ef.ffp) s.ffpMargin = round1(s.ffpMargin + ef.ffp);
    if (ef.trust) s.trust = clamp(s.trust + ef.trust, 0, 100);
    if (ef.locker) s.lockerRoom = clamp(s.lockerRoom + ef.locker, 0, 100);
    if (s.coach) {
      if (ef.relation)
        s.coach.relation = clamp(s.coach.relation + ef.relation, 0, 100);
      if (ef.power) s.coach.power = clamp(s.coach.power + ef.power, 0, 100);
    }
    if (ef.boost > 0) s.simMods.boost = (s.simMods.boost || 0) + ef.boost;
    else if (ef.boost < 0)
      s.simMods.penalty = (s.simMods.penalty || 0) + Math.abs(ef.boost);
    recordChoice(s, inst, optionIndex, opt.outcome);
    s.inboxEvents.splice(i, 1);
    addNews(
      s,
      "event",
      inst.tag,
      inst.title,
      opt.outcome,
      opt.tone || "neutral",
    );
    syncDominion(s);
    checkFailures(s);
    return { ok: true, message: opt.outcome };
  }

  const ev = EVENTS_DATA.find((e) => e.id === inst.eventId);
  if (!ev) {
    s.inboxEvents.splice(i, 1);
    return { ok: false, message: "未知事件。" };
  }
  const opt = ev.options[optionIndex];
  if (!opt) return { ok: false, message: "无效选项。" };
  if (opt.can && !opt.can(s, inst.args || {}))
    return { ok: false, message: "当前预算或阵容条件不满足。" };

  let result;
  const cashBefore = s.cash;
  try {
    result = opt.resolve(s, inst.args || {});
  } catch (e) {
    return { ok: false, message: "结算异常：" + e.message };
  }
  if (!result) result = { text: "决策已执行。", tone: "neutral" };
  // 同时记录剧情选择与现金变化，保留生涯历史和财务流水。
  recordChoice(s, inst, optionIndex, result.text);
  if (Math.abs(s.cash - cashBefore) >= 0.05)
    recordLedger(s, inst.title, round1(s.cash - cashBefore));
  s.inboxEvents.splice(i, 1);
  addNews(
    s,
    "event",
    inst.tag,
    inst.title,
    result.text,
    result.tone || "neutral",
  );
  syncDominion(s);
  checkFailures(s);
  return { ok: true, message: result.text };
}

/* ============================================================
 * FM 式转会买卖 & 合同谈判（修复 #9 动态定位话术 & #10 模糊差距反馈）
 * ============================================================ */
function gapFeedback(actual, target) {
  const ratio = actual / Math.max(1, target);
  if (ratio < 0.78) return { tier: "far", label: "差距较大，对方毫无兴趣" };
  if (ratio < 0.93) return { tier: "mid", label: "还差一点诚意，可以继续拉扯" };
  return { tier: "close", label: "非常接近底线，再微调即可成交" };
}

function contractBase(s, neg) {
  if (neg.mode === "buy") {
    const t = getTargetDef(s, neg.targetId);
    if (!t) return null;
    return {
      name: t.name,
      position: t.position,
      age: t.age,
      ability: t.true_ability,
      desiredWage: t.desired_wage_k,
      desiredRole: t.desired_role,
      askingFee:
        neg.lockedAskFee != null ? neg.lockedAskFee : effectiveAskingFee(s, t),
      fair: t.fair_value_m,
    };
  }
  const p = findPlayer(s, neg.playerId);
  if (!p) return null;
  const disc =
    (s.playerRenewalDiscount && s.playerRenewalDiscount[p.player_id]) || 0;
  return {
    name: p.name,
    position: p.position,
    age: p.age,
    ability: p.ability,
    desiredWage: round1(Math.max(p.wage_k + 5, p.wage_k * 1.15 * (1 - disc))),
    desiredRole: p.role_promise,
    askingFee: 0,
    fair: p.market_value_m,
    probeDiscount: disc,
  };
}
function demandedWage(s, neg) {
  const base = contractBase(s, neg);
  if (!base) return 0;
  const wantIdx = ROLES.indexOf(base.desiredRole),
    offerIdx = ROLES.indexOf(neg.role);
  const roleDelta = wantIdx - offerIdx;
  let w = base.desiredWage;
  if (neg.pricing) {
    w *=
      neg.pricing.wage === "提高"
        ? 1.08
        : neg.pricing.wage === "降低"
          ? 0.92
          : 1;
    w *=
      neg.pricing.will === "拒绝"
        ? 1.15
        : neg.pricing.will === "愿意"
          ? 0.95
          : 1;
  }
  if (neg.mode === "renew") {
    const p = findPlayer(s, neg.playerId);
    if (p?.profile) w *= 1 + (p.profile.money - 10 - p.profile.bond / 5) / 200;
    if (s.world.theme === "经纪人战争") w *= 1.08;
  }
  if (roleDelta > 0) w *= Math.max(0.62, 1 - 0.08 * roleDelta);
  else if (roleDelta < 0) w *= 1 + 0.13 * -roleDelta;
  const years = neg.years || 3;
  w *= 1 + 0.05 * Math.max(0, 3 - years) - 0.015 * Math.max(0, years - 3);
  w *= neg.releaseClause ? 0.92 : 1.04;
  w *= 1 - Math.min(0.22, 0.03 * (neg.commission || 0));
  return round1(Math.max(5, w));
}
function negBonusAmount(neg) {
  return neg && neg.bonusAmount != null
    ? neg.bonusAmount
    : neg && neg.bonus
      ? 8
      : 0;
}
function clubOfferValue(s, neg) {
  const t = getTargetDef(s, neg.targetId);
  if (!t) return 0;
  const clauseWeight = t.player_id === "mkt_05" ? 0.25 : 1.0;
  return round1(
    (neg.fixedFee || 0) +
      negBonusAmount(neg) * 0.65 * clauseWeight +
      ((neg.sellOn || 0) / 100) * t.fair_value_m * 1.55 * clauseWeight,
  );
}
function negotiationView(s) {
  const neg = s.negotiation;
  if (!neg) return null;
  const base = contractBase(s, neg);
  if (!base) return { neg, broken: true };
  const t = neg.mode === "buy" ? getTargetDef(s, neg.targetId) : null;
  const maxFixedFee =
    neg.mode === "buy"
      ? Math.max(140, Math.ceil((base.askingFee || 90) * 1.35))
      : 140;
  return {
    neg,
    base,
    requiredWage: demandedWage(s, neg),
    clubValue: neg.mode === "buy" ? clubOfferValue(s, neg) : 0,
    askingFee: neg.mode === "buy" ? base.askingFee : 0,
    maxFixedFee,
    reserveRange:
      neg.mode === "buy" && t ? reservePriceRange(s, t, base.askingFee) : null,
    bonusAmount: negBonusAmount(neg),
    maxWage: Math.max(600, round1(base.desiredWage * 2.1)),
    agentFee: neg.commission || 0,
    totalCash:
      neg.mode === "buy"
        ? round1(neg.fixedFee + (neg.commission || 0))
        : round1(neg.commission || 0),
    usable: usableCash(s),
    hiddenInjury:
      neg.mode === "buy" &&
      !!t &&
      !!t.hidden_injury_risk &&
      s.staff.medical.level >= 2,
  };
}
function startNegotiation(s, targetId) {
  if (!isWindowOpen(s))
    return {
      ok: false,
      message: "转会窗关闭（仅 T03/T04 夏窗与 T08 冬窗开放）。",
    };
  if (s.negotiation || s.listing)
    return { ok: false, message: "请先结束当前谈判。" };
  if (powerStage(s) >= 3)
    return { ok: false, message: "主帅已全面夺权，禁止自主买人。" };
  const t = getTargetDef(s, targetId),
    m = s.market[targetId];
  if (!t || !m || m.signed || m.gone)
    return { ok: false, message: "该目标已不可签。" };
  if (m.blacklistWindow === currentWindowKey(s))
    return { ok: false, message: "对方本窗口已将你拉黑。" };
  if (s.audit) return { ok: false, message: "赛季审计期间无法签约。" };
  const usedMediaDisc = !!(s.mediaBuffs && s.mediaBuffs.buyDiscount > 0);
  const pricing = lockPrice(s, t, "buy");
  const ask = round1(effectiveAskingFee(s, t) * pricing.factor);
  if (usedMediaDisc) s.mediaBuffs.buyDiscount = 0; // 消耗一次媒体施压压价
  s.negotiation = {
    mode: "buy",
    targetId,
    field: "club",
    lockedAskFee: ask,
    pricing,
    usedMediaDisc,
    clubPatience: m.clubPatience,
    agentPatience: m.agentPatience,
    fixedFee: round1(ask * 0.72),
    sellOn: 0,
    bonus: false,
    bonusAmount: 0,
    wage: t.desired_wage_k,
    years: 3,
    role: t.desired_role,
    releaseClause: false,
    commission: 0,
    lastGapTier: null,
    lastQuote:
      t.player_id === "mkt_05"
        ? `对方总监表态：“€${ask}M 违约金一口价，别拿分期和二转来试探。”`
        : `对方俱乐部开价 €${ask}M${usedMediaDisc ? "（舆论施压已压低 10%！）" : ""}。灵活搭配「浮动奖金」与「二转分成」可省下首付现金。`,
  };
  return { ok: true, message: `已开启 ${t.name} 谈判。` };
}
function startRenewal(s, playerId) {
  if (s.negotiation || s.listing)
    return { ok: false, message: "请先结束当前谈判。" };
  if (s.gameOver) return { ok: false, message: "本局已结束。" };
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在阵中。" };
  const hasProbe = !!(
    s.playerRenewalDiscount && s.playerRenewalDiscount[playerId]
  );
  s.negotiation = {
    mode: "renew",
    playerId,
    field: "contract",
    clubPatience: 0,
    agentPatience: 3,
    wage: Math.max(5, round1(p.wage_k * 1.08)),
    years: 3,
    role: p.role_promise,
    releaseClause: !!p.releaseClause,
    commission: 0,
    lastGapTier: null,
    lastQuote: `${p.name} 的经纪人坐下端起咖啡：“待遇必须配得上我客户的实力。${hasProbe ? "（此前约谈试探已软化其心理底线 −8%）" : ""}”`,
  };
  return { ok: true, message: `开启 ${p.name} 续约谈判。` };
}
function setNegotiationField(s, field, value) {
  const neg = s.negotiation;
  if (!neg) return { ok: false, message: "无进行中谈判。" };
  const maxFee = Math.max(140, Math.ceil((neg.lockedAskFee || 90) * 1.35));
  if (field === "fixedFee" && neg.mode === "buy")
    neg.fixedFee = round1(clamp(Number(value) || 0, 0, maxFee));
  else if (field === "sellOn" && neg.mode === "buy")
    neg.sellOn = Math.round(clamp(Number(value) || 0, 0, 30));
  else if (field === "bonus" && neg.mode === "buy") {
    neg.bonus = !!value;
    neg.bonusAmount = neg.bonus
      ? neg.bonusAmount > 0
        ? neg.bonusAmount
        : 8
      : 0;
  } else if (field === "bonusAmount" && neg.mode === "buy") {
    neg.bonusAmount = round1(clamp(Number(value) || 0, 0, 15));
    neg.bonus = neg.bonusAmount > 0;
  } else if (field === "wage")
    neg.wage = round1(clamp(Number(value) || 5, 5, 1500));
  else if (field === "years")
    neg.years = Math.round(clamp(Number(value) || 1, 1, 5));
  else if (field === "role") {
    if (ROLES.includes(value)) neg.role = value;
  } else if (field === "releaseClause") neg.releaseClause = !!value;
  else if (field === "commission")
    neg.commission = Math.round(clamp(Number(value) || 0, 0, 8) * 2) / 2;
  else return { ok: false, message: "无效参数。" };
  return { ok: true };
}
function syncMarketFromNeg(s) {
  const neg = s.negotiation;
  if (!neg || neg.mode !== "buy") return;
  const m = s.market[neg.targetId];
  if (!m) return;
  m.clubPatience = clamp(neg.clubPatience, 0, 3);
  m.agentPatience = clamp(neg.agentPatience, 0, 3);
}
function submitClubOffer(s) {
  const neg = s.negotiation;
  if (!neg || neg.mode !== "buy" || neg.field !== "club")
    return { ok: false, message: "不在转会费阶段。" };
  const t = getTargetDef(s, neg.targetId);
  const ask =
    neg.lockedAskFee != null ? neg.lockedAskFee : effectiveAskingFee(s, t);
  const value = clubOfferValue(s, neg);
  if (value >= ask) {
    neg.field = "contract";
    neg.lastGapTier = null;
    neg.lastQuote = `${t.name} 经纪人步入会议室：“俱乐部转会费谈妥了，现在来聊聊我客户的个人合同吧。”`;
    syncMarketFromNeg(s);
    return { ok: true, message: "俱乐部接受报价！进入球员与经纪人合同博弈。" };
  }
  const gf = gapFeedback(value, ask);
  const drop = gf.tier === "far" ? 2 : 1;
  neg.clubPatience -= drop;
  neg.lastGapTier = gf;
  syncMarketFromNeg(s);
  if (neg.clubPatience <= 0) {
    s.market[neg.targetId].blacklistWindow = currentWindowKey(s);
    neg.field = "club_failed";
    neg.lastQuote =
      "对方体育总监冷笑挂断：“拿这种毫无诚意的报价浪费时间，本窗口拉黑！”";
    return { ok: false, message: "对方耐心耗尽并将你拉黑：本窗口不再谈判。" };
  }
  neg.lastQuote = `对方拒绝了报价：${gf.label}。可调整固定转会费、勾选浮动奖金或二转分成。`;
  return { ok: false, message: `报价被拒（${gf.label}），耐心 −${drop}。` };
}
function finalizeSigning(s, feeOverride?: number) {
  const neg = s.negotiation;
  if (!neg || neg.mode !== "buy") return { ok: false, message: "无买人谈判。" };
  const t = getTargetDef(s, neg.targetId);
  if (!t) return { ok: false, message: "目标不存在。" };
  const fee = round1(feeOverride == null ? neg.fixedFee : feeOverride),
    agentFee = neg.commission || 0;
  if (usableCash(s) + 0.001 < fee + agentFee)
    return { ok: false, message: `可用现金不足 €${round1(fee + agentFee)}M。` };
  const pinnedId = coachPinnedTargetId(s);
  s.cash = round1(s.cash - fee - agentFee);
  s.ffpMargin = round1(s.ffpMargin - fee);
  s.seasonStats.bought = round1((s.seasonStats.bought || 0) + fee);
  recordLedger(s, `签入 ${t.name}`, -round1(fee + agentFee));
  const p = addSquadPlayerFromTarget(s, neg.targetId, {
    fee,
    wage: neg.wage,
    years: neg.years,
    role: neg.role,
    sellOn: neg.sellOn,
    releaseClause: neg.releaseClause,
    bonus: neg.bonus,
    bonusAmount: neg.bonusAmount,
    hiddenInjury: feeOverride != null,
  });
  if (!p) return { ok: false, message: "签约失败。" };
  if (t.is_kickback_trap && fee >= t.fair_value_m * 1.6) {
    addDelayedFlag(s, "kickback_audit", 2, 0.75, { signingName: p.name, fee });
  }
  if (s.coach) {
    if (neg.targetId === pinnedId) {
      s.coach.relation = clamp(s.coach.relation + 10, 0, 100);
      s.coach.power = clamp(s.coach.power + 6, 0, 100);
    } else if (p.tactic_tags.includes(s.coach.tactic))
      s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
    else {
      s.coach.relation = clamp(s.coach.relation - 5, 0, 100);
      s.coach.power = clamp(s.coach.power + 3, 0, 100);
    }
  }
  s.negotiation = null;
  addNews(
    s,
    "transfer",
    "重磅官宣",
    `签下 ${p.name}（€${fee}M）`,
    `${p.age}岁 ${p.position}，周薪 €${p.wage_k}K / ${p.contract_years}年，定位「${p.role_promise}」。`,
    "good",
  );
  syncDominion(s);
  checkFailures(s);
  return {
    ok: true,
    message: `签约达成！${p.name} 正式加盟（现金 −€${round1(fee + agentFee)}M）。`,
  };
}
function finalizeRenewalOffer(s) {
  const neg = s.negotiation;
  if (!neg || neg.mode !== "renew")
    return { ok: false, message: "无续约谈判。" };
  const p = findPlayer(s, neg.playerId);
  if (!p) return { ok: false, message: "球员已离队。" };
  const agentFee = neg.commission || 0;
  if (usableCash(s) + 0.001 < agentFee)
    return { ok: false, message: `可用现金不足支付佣金 €${agentFee}M。` };
  const oldWage = p.wage_k;
  s.cash = round1(s.cash - agentFee);
  if (agentFee > 0) recordLedger(s, `续约佣金·${p.name}`, -agentFee);
  p.wage_k = neg.wage;
  s.world.renewed = true;
  remember(s, "续约 " + neg.years + " 年", p);
  p.contract_years = neg.years;
  p.role_promise = neg.role;
  p.releaseClause = !!neg.releaseClause;
  if (s.playerRenewalDiscount) delete s.playerRenewalDiscount[p.player_id];
  if (s.coach) s.coach.relation = clamp(s.coach.relation + 2, 0, 100);
  s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
  s.negotiation = null;
  addNews(
    s,
    "transfer",
    "续约完成",
    `${p.name} 续约 ${neg.years} 年`,
    `周薪由 €${oldWage}K 调整为 €${p.wage_k}K，定位「${p.role_promise}」。`,
    "good",
  );
  return {
    ok: true,
    message: `${p.name} 续约完成：周薪 €${p.wage_k}K，合同 ${neg.years} 年。`,
  };
}
function buildDynamicContractHints(neg) {
  const tips = ["上调周薪"];
  if (neg.role !== ROLES[0]) tips.push("提高队内定位"); // 已是“绝对核心”时不再提示提高定位！
  if (!neg.releaseClause) tips.push("加入解约金条款");
  if ((neg.commission || 0) < 6) tips.push("提高经纪人佣金");
  if ((neg.years || 3) < 4) tips.push("延长合同年限");
  return tips.join("、");
}
function submitContractOffer(s) {
  const neg = s.negotiation;
  if (!neg || neg.field !== "contract")
    return { ok: false, message: "不在合同阶段。" };
  const base = contractBase(s, neg);
  if (!base) return { ok: false, message: "谈判对象不存在。" };
  const need = demandedWage(s, neg);
  if (neg.wage < need) {
    const gf = gapFeedback(neg.wage, need);
    const drop = gf.tier === "far" ? 2 : 1;
    neg.agentPatience -= drop;
    neg.lastGapTier = gf;
    if (neg.mode === "buy") syncMarketFromNeg(s);
    if (neg.agentPatience <= 0) {
      neg.field = "contract_failed";
      neg.lastQuote =
        "经纪人合上文件夹起身离席：“我们感受不到俱乐部的诚意，谈判破裂！”";
      if (neg.mode === "renew") {
        const p = findPlayer(s, neg.playerId);
        if (p && hasContractYear(p))
          addDelayedFlag(s, "unhappy_star", 2, 0.72, {
            pid: p.player_id,
            playerName: p.name,
            reason: "续约谈判彻底破裂",
          });
      }
      return { ok: false, message: `经纪人耐心耗尽摔门离去（${gf.label}）。` };
    }
    const adjustable = buildDynamicContractHints(neg);
    neg.lastQuote = `经纪人摇头：“这套方案与我们的预期「${gf.label}」。你还可以尝试：${adjustable}。”`;
    return { ok: false, message: `报价被拒：${gf.label}（耐心 −${drop}）。` };
  }
  if (neg.mode === "buy") {
    const t = getTargetDef(s, neg.targetId);
    if (usableCash(s) + 0.001 < neg.fixedFee + (neg.commission || 0))
      return {
        ok: false,
        message: `可用现金不足 €${round1(neg.fixedFee + (neg.commission || 0))}M。`,
      };
    if (t && t.hidden_injury_risk && s.staff.medical.level >= 2) {
      neg.field = "medical";
      neg.lastQuote = `医疗主管 ${s.staff.medical.name} 紧急闯入：“核磁发现 ${t.name} 膝盖有陈旧性撕裂隐患！建议压价 40% 或立刻中止！”`;
      syncMarketFromNeg(s);
      return {
        ok: true,
        message: "体检触发旧伤警报！请选择压价 40% 赌一把或中止交易。",
      };
    }
    return finalizeSigning(s);
  }
  return finalizeRenewalOffer(s);
}
function acceptMedicalDiscount(s) {
  const neg = s.negotiation;
  if (!neg || neg.field !== "medical")
    return { ok: false, message: "不在体检阶段。" };
  const targetId = neg.targetId,
    t = getTargetDef(s, targetId);
  const fee = round1(neg.fixedFee * 0.6);
  const r = finalizeSigning(s, fee);
  if (r.ok) {
    addDelayedFlag(
      s,
      "injury_bomb",
      2,
      clamp(0.8 - 0.14 * s.staff.medical.level, 0.35, 0.8),
      { pid: targetId, playerName: t ? t.name : "新援" },
    );
    r.message = `借体检旧伤压价 40%（€${fee}M）成交！但埋下了伤病隐患。`;
  }
  return r;
}
function abortMedical(s) {
  const neg = s.negotiation;
  if (!neg || neg.field !== "medical")
    return { ok: false, message: "不在体检阶段。" };
  s.negotiation = null;
  if (s.coach) s.coach.relation = clamp(s.coach.relation - 2, 0, 100);
  addNews(
    s,
    "medical",
    "体检叫停",
    "医疗组识破隐藏旧伤，交易中止",
    "你叫停了这笔高风险交易，保住了转会预算。",
    "warn",
  );
  syncDominion(s);
  return { ok: true, message: "交易已紧急叫停。" };
}
function cancelNegotiation(s) {
  const neg = s.negotiation;
  if (!neg) return { ok: false, message: "无谈判。" };
  if (neg.mode === "buy") syncMarketFromNeg(s);
  s.negotiation = null;
  return { ok: true, message: "已退出谈判桌。" };
}

/* ---------- 挂牌出售（叠加媒体造势 +15% Buff） ---------- */
function formatOfferDesc(o) {
  if (o.kind === "cash") return `一次性现金买断 €${o.total}M，立刻入账。`;
  if (o.kind === "structured") {
    const rest = round1(o.total - o.immediate);
    return `总价 €${o.total}M：现付 €${o.immediate}M + 下季尾款 €${rest}M（球员意愿 70%）。`;
  }
  return `现金首付 €${o.immediate}M + 30% 未来二转分成（下季预计额外回血 €${o.futureSellOn}M）。`;
}
function startListing(s, playerId) {
  if (!isWindowOpen(s))
    return { ok: false, message: "仅转会窗开放期间可挂牌出售。" };
  if (s.negotiation || s.listing)
    return { ok: false, message: "请先结束当前谈判。" };
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在阵中。" };
  if (s.squad.length <= 4)
    return { ok: false, message: "核心阵容至少保留 4 人。" };
  if (powerStage(s) >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT))
    return {
      ok: false,
      message: "权力瓜分阶段：主帅手握一票否决权，禁止出售其嫡系。",
    };
  if (s.saleBlocked[playerId])
    return { ok: false, message: "本窗口买家已因抬价撤回报价。" };
  if (
    s.world.contracts.exclusive >= absTurn(s) &&
    s.world.contracts.target === playerId
  )
    return { ok: false, message: "交换提案仍有独家谈判权，暂时不能公开挂牌" };
  if (s.inboxEvents.some((e) => e.args.pid === playerId))
    return { ok: false, message: "请先处理这名球员的待办" };
  const hype = (s.mediaBuffs && s.mediaBuffs.saleBoost) || 0;
  const pricing = lockPrice(s, p, "sell");
  if (hype > 0) s.mediaBuffs.saleBoost = 0;
  const val = Math.min(
    p.releasePrice ?? Infinity,
    p.market_value_m *
      pricing.factor *
      (1 + hype) *
      (s.world.theme === "金元入侵" ? 1.1 : 1),
  );
  for (const q of s.world.promises)
    if (q.id === personKey(p) && q.status === "进行中") q.offer = true;
  const cashFee = round1(val * randf(0.88, 1.02));
  const structTotal = round1(val * randf(1.12, 1.28)),
    structImm = round1(structTotal * 0.55);
  const buyerA = pickOne(BUYER_NAMES),
    buyerB = pickOne(BUYER_NAMES.filter((b) => b !== buyerA));
  const offers: SaleOffer[] = [
    {
      id: "cash",
      kind: "cash",
      buyer: buyerA,
      total: cashFee,
      immediate: cashFee,
      chance: 1,
      label: "现金一口价",
    },
    {
      id: "structured",
      kind: "structured",
      buyer: buyerB,
      total: structTotal,
      immediate: structImm,
      chance: 0.7,
      label: "高价分期 / 沙特报价",
    },
  ];
  if (p.age <= 26 || hasTrait(p, "自家青训")) {
    const buyerC = pickOne(
      BUYER_NAMES.filter((b) => b !== buyerA && b !== buyerB),
    );
    const lowFee = round1(val * 0.76),
      futureSellOn = round1(Math.max(8, val * 0.42));
    offers.push({
      id: "sellon",
      kind: "sellon",
      buyer: buyerC,
      total: lowFee,
      immediate: lowFee,
      futureSellOn,
      chance: 1,
      label: "降价换 30% 二转分成",
    });
  }
  offers.forEach((o) => {
    o.desc = formatOfferDesc(o);
  });
  if (p.releasePrice) {
    // 已承诺的违约金是挂牌直接放行价。
    offers.push({
      id: "release",
      kind: "cash",
      buyer: buyerA,
      total: p.releasePrice,
      immediate: p.releasePrice,
      chance: 1,
      label: "按解约金放行",
      desc: "约定解约金 €" + p.releasePrice + "M",
    });
  }
  s.listing = {
    playerId,
    playerName: p.name,
    value: val,
    pricing,
    hypeApplied: hype > 0,
    raised: false,
    offers: JSON.parse(JSON.stringify((pricing.offers ??= offers))),
  };
  return {
    ok: true,
    message: `已挂牌 ${p.name}，收到 ${offers.length} 份报价${hype > 0 ? "（媒体造势已加成 +15%！）" : ""}。`,
  };
}
function raiseListing(s) {
  const l = s.listing;
  if (!l) return { ok: false, message: "无挂牌报价。" };
  if (l.raised) return { ok: false, message: "本轮已抬过价。" };
  l.raised = true;
  const prob = [0, 0.38, 0.65, 0.88][s.staff.cfo.level] || 0.38;
  if (rng() < prob) {
    for (const o of l.offers) {
      if (o.id === "release") continue;
      o.total = round1(o.total * 1.15);
      o.immediate = round1(o.immediate * 1.15);
      if (o.futureSellOn) o.futureSellOn = round1(o.futureSellOn * 1.15);
      o.desc = formatOfferDesc(o);
    }
    return {
      ok: true,
      message: `${s.staff.cfo.name} 抬价 15% 成功！全部报价上调。`,
    };
  }
  const pid = l.playerId,
    nm = l.playerName;
  s.saleBlocked[pid] = true;
  s.listing = null;
  addNews(
    s,
    "transfer",
    "卖人谈崩",
    `${nm} 抬价过猛导致交易告吹`,
    `买家撤回全部报价，${nm} 本窗口滞留队内。`,
    "bad",
  );
  return { ok: false, message: "抬价被识破谈崩！本窗口无法再次出售该球员。" };
}
function acceptListing(s, offerId) {
  const l = s.listing;
  if (!l) return { ok: false, message: "无有效报价。" };
  const o = l.offers.find((x) => x.id === offerId);
  if (!o) return { ok: false, message: "报价已失效。" };
  const p = findPlayer(s, l.playerId);
  if (!p) {
    s.listing = null;
    return { ok: false, message: "球员已离队。" };
  }
  if (o.kind === "structured" && rng() >= o.chance) {
    l.offers = l.offers.filter((x) => x.id !== offerId);
    if (!l.offers.length) s.listing = null;
    return {
      ok: false,
      message: `${p.name} 嫌弃 ${o.buyer} 拒绝前往，可改选其余报价。`,
    };
  }
  const rest = round1(o.total - o.immediate);
  p.destination = o.buyer;
  removePlayer(s, l.playerId);
  s.listing = null;
  s.cash = round1(s.cash + o.immediate);
  s.ffpMargin = round1(s.ffpMargin + o.total);
  s.seasonStats.sold = round1((s.seasonStats.sold || 0) + o.total);
  recordLedger(s, `出售 ${p.name}`, o.immediate);
  if (rest > 0.05)
    s.receivables.push({
      dueSeason: s.season + 1,
      amount: rest,
      buyer: o.buyer,
      playerName: p.name,
    });
  if (o.futureSellOn)
    s.receivables.push({
      dueSeason: s.season + 1,
      amount: o.futureSellOn,
      buyer: o.buyer + "（30%二转）",
      playerName: p.name,
    });
  if (s.coach) {
    if (p.role_promise === "绝对核心")
      s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
    else if (p.role_promise === "常规主力")
      s.coach.relation = clamp(s.coach.relation - 3, 0, 100);
  }
  if (p.role_promise === "绝对核心")
    s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
  addNews(
    s,
    "transfer",
    "球员转出",
    `${p.name} 转会 ${o.buyer}`,
    `${o.label}：现收入 €${o.immediate}M，FFP +€${o.total}M。`,
    "neutral",
  );
  syncDominion(s);
  checkFailures(s);
  return {
    ok: true,
    message: `${p.name} 售出！现金 +€${o.immediate}M，FFP +€${o.total}M。`,
  };
}
function cancelListing(s) {
  s.listing = null;
  return { ok: true, message: "已撤回挂牌。" };
}

/* ---------- 外租练级池（挂牌与租借子页） ---------- */
function canLoanOut(s, p) {
  if (!s || !p || s.gameOver || s.audit)
    return { ok: false, reason: "当前阶段不可外租" };
  if (s.listing || s.negotiation)
    return { ok: false, reason: "请先结束当前谈判或挂牌" };
  if (!isWindowOpen(s)) return { ok: false, reason: "仅夏/冬窗开放" };
  if (s.squad.length <= 4) return { ok: false, reason: "至少保留 4 名球员" };
  if (powerStage(s) >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT))
    return { ok: false, reason: "阶段2主帅否决" };
  if (
    p.age > 25 &&
    p.role_promise !== "未来之星" &&
    p.role_promise !== "轮换奇兵"
  )
    return { ok: false, reason: "仅25岁以下或替补可外租" };
  return { ok: true };
}
function loanOutPlayer(s, playerId) {
  ensureStateV11(s);
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在一线队中。" };
  const chk = canLoanOut(s, p);
  if (!chk.ok) return { ok: false, message: `无法外租：${chk.reason}。` };
  // 租借没有转移所有权，避免把同一人同时计入旧将和外租池。
  s.squad.splice(s.squad.indexOf(p), 1);
  const destList =
    typeof LOAN_DESTINATIONS !== "undefined"
      ? LOAN_DESTINATIONS
      : ["英冠主力", "荷甲练级", "葡超主力"];
  const dest =
    destList[
      Math.floor(
        stableUnitHash(`${playerId}|${s.season}|${s.round}`) * destList.length,
      )
    ] || destList[0];
  const loaned = {
    ...p,
    loanClub: dest,
    loan: { results: [], appearances: 0 },
    loanSeason: s.season,
    loanRound: s.round,
    valueAtLoan: p.market_value_m,
    abilityAtLoan: p.ability,
  };
  s.loanedPlayers.push(loaned);
  remember(s, "外租至 " + dest, p, "阶段");
  addNews(
    s,
    "transfer",
    "外租练级",
    `${p.name} 外租至「${dest}」`,
    `释放周薪 €${p.wage_k}K/周，租借期间随赛段持续成长并提升身价，可在「挂牌与租借」随时召回。`,
    "info",
  );
  return {
    ok: true,
    message: `${p.name} 已外租至${dest}（释放周薪 €${p.wage_k}K/周）。`,
  };
}
function recallLoanPlayer(s, playerId) {
  ensureStateV11(s);
  const idx = s.loanedPlayers.findIndex((p) => p.player_id === playerId);
  if (idx < 0) return { ok: false, message: "该球员不在外租名单中。" };
  if (s.squad.length >= 30)
    return { ok: false, message: "一线队已满 30 人，请先腾出名额。" };
  const lp = s.loanedPlayers.splice(idx, 1)[0];
  const gain = round1(
    lp.market_value_m - (lp.valueAtLoan || lp.market_value_m),
  );
  delete lp.loan;
  remember(s, "提前召回", lp, "阶段");
  delete lp.loanClub;
  delete lp.loanSeason;
  delete lp.loanRound;
  delete lp.valueAtLoan;
  delete lp.abilityAtLoan;
  s.squad.push(lp);
  addNews(
    s,
    "transfer",
    "外租召回",
    `召回 ${lp.name} 回归一线队`,
    `结束外租练级回归，期间身价变动 ${gain >= 0 ? "+€" + gain + "M" : "-€" + Math.abs(gain) + "M"}。`,
    "good",
  );
  return { ok: true, message: `${lp.name} 已召回一线队！` };
}

/* ---------- 制服组、反夺权、换帅、死保、主动重签赞助 ---------- */
function upgradeStaff(s, key) {
  const meta = STAFF_META[key];
  if (!meta || s.gameOver) return { ok: false, message: "无法升级。" };
  const item = s.staff[key],
    lv = item.level;
  if (lv >= 3) return { ok: false, message: `${meta.label} 已满级。` };
  const cost = STAFF_UPGRADE_COST[lv + 1];
  if (usableCash(s) + 0.001 < cost)
    return { ok: false, message: `可用现金不足 €${cost}M。` };
  s.cash = round1(s.cash - cost);
  item.level = lv + 1;
  recordLedger(s, `升级${meta.label}`, -cost);
  addNews(
    s,
    "finance",
    "制服组升级",
    `${meta.label} 晋升至 ${lv + 1} 星`,
    `投入 €${cost}M 扩充 ${item.name} 团队，解锁高阶能力。`,
    "good",
  );
  return {
    ok: true,
    message: `${meta.label} 升级至 Lv.${lv + 1}（现金 −€${cost}M）。`,
  };
}

function coachMarket(s): CoachCandidate[] {
  const extra = s && Array.isArray(s.newgenCoaches) ? s.newgenCoaches : [];
  return CLUBS_DB.free_agent_coaches.concat(extra);
}

function hireStaffCandidate(s, candidateId) {
  if (!s || s.gameOver) return { ok: false, message: "本局已结束。" };
  const market = Array.isArray(s.staffMarket) ? s.staffMarket : [];
  const cand = market.find((c) => c.id === candidateId);
  if (!cand) return { ok: false, message: "该候选人已不在本期人才市场。" };
  const meta = STAFF_META[cand.role];
  if (!meta || !s.staff[cand.role])
    return { ok: false, message: "未知的制服组岗位。" };
  if (usableCash(s) + 0.001 < cand.signing_fee_m)
    return { ok: false, message: `可用现金不足 €${cand.signing_fee_m}M。` };
  const oldName = s.staff[cand.role].name;
  s.cash = round1(s.cash - cand.signing_fee_m);
  recordLedger(s, `聘任${meta.label}·${cand.name}`, -cand.signing_fee_m);
  s.staff[cand.role] = {
    source_uid: cand.source_uid || cand.id,
    name: cand.name,
    level: cand.level,
    trait: cand.trait,
    is_newgen: true,
  };
  s.staffMarket = market.filter((c) => c.role !== cand.role);
  addNews(
    s,
    "finance",
    "制服组换血",
    `${meta.label}：${cand.name} 上任`,
    `接替 ${oldName}，Lv.${cand.level} · ${cand.trait}。签约投入 €${cand.signing_fee_m}M，本赛季本岗位不再接受其他市场人选。`,
    "good",
  );
  return {
    ok: true,
    message: `${cand.name} 出任${meta.label}（Lv.${cand.level}，签约费 −€${cand.signing_fee_m}M）。`,
  };
}

function counterAvailability(s, kind) {
  if (s.gameOver) return { ok: false, reason: "本局已结束" };
  if (!s.coach) return { ok: false, reason: "帅位空缺" };
  if (s.counterUses[kind]) return { ok: false, reason: "本回合已用过" };
  if (kind === "media") {
    if (usableCash(s) + 0.001 < 5)
      return { ok: false, reason: "可用现金不足 €5M" };
    const ch = [0, 0.38, 0.62, 0.84][s.staff.pr.level];
    return {
      ok: true,
      chance: ch,
      label: `花 €5M 向名记喂料 · 公关 Lv.${s.staff.pr.level}（胜率 ${Math.round(ch * 100)}%）`,
    };
  }
  if (kind === "report") {
    const lv = Math.max(s.staff.chief_scout.level, s.staff.cfo.level);
    const ch = Math.min(0.92, 0.34 + 0.18 * lv);
    return {
      ok: true,
      chance: ch,
      label: `球探/财务数据制衡 · 最高 Lv.${lv}（胜率 ${Math.round(ch * 100)}%）`,
    };
  }
  if (kind === "bet") {
    if (powerStage(s) < 1)
      return { ok: false, reason: "话语权 ≥ 50 时解锁对赌" };
    if (s.bet && s.bet.active) return { ok: false, reason: "对赌协议生效中" };
    if (s.squad.length >= 30)
      return { ok: false, reason: "一线队核心池已满 30 人" };
    if (usableCash(s) + 0.001 < 12)
      return { ok: false, reason: "可用现金不足 €12M" };
    if (!availableVeteranFreeAgents(s).length)
      return { ok: false, reason: "真实自由身老将池已用完" };
    return {
      ok: true,
      chance: null,
      label: "€12M 签嫡系 + 战绩对赌：下赛段未达标则免费解雇主帅",
    };
  }
  if (kind === "fire") {
    if (s.cash + 0.001 < (s.coach.release_clause_m || 0))
      return {
        ok: false,
        reason: `总现金不足违约金 €${s.coach.release_clause_m || 0}M`,
      };
    return {
      ok: true,
      chance: null,
      label: `支付违约金 €${s.coach.release_clause_m || 0}M，立即解雇清空话语权`,
    };
  }
  return { ok: false, reason: "未知操作" };
}

function doCounter(s, kind) {
  const av = counterAvailability(s, kind);
  if (!av.ok) return { ok: false, message: av.reason };
  if (kind === "fire") return fireCoach(s);
  if (kind === "media") {
    s.counterUses.media = true;
    s.cash = round1(s.cash - 5);
    recordLedger(s, "媒体放风反制主帅", -5);
    if (rng() < av.chance) {
      const drop = 11 + 4 * s.staff.pr.level;
      s.coach.power = clamp(s.coach.power - drop, 0, 100);
      s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
      s.trust = clamp(s.trust + 2, 0, 100);
      addNews(
        s,
        "coach",
        "舆论反制",
        "媒体放风奏效！",
        `名记连发长文质疑战术僵化，${s.coach.name} 话语权 −${drop}。`,
        "good",
      );
      syncDominion(s);
      return {
        ok: true,
        message: `舆论战大捷！主帅话语权 −${drop}（现金 −€5M）。`,
      };
    }
    s.coach.power = clamp(s.coach.power + 4, 0, 100);
    s.lockerRoom = clamp(s.lockerRoom - 8, 0, 100);
    s.trust = clamp(s.trust - 3, 0, 100);
    if (s.staff.pr.level <= 2)
      addDelayedFlag(s, "media_leak_backfire", 2, 0.72, {
        reason: "低星公关放风反制主帅",
      });
    addNews(
      s,
      "coach",
      "反噬",
      "媒体放风遭反咬",
      "公关粗糙被识破，更衣室 −8，且留下信源泄露隐患。",
      "bad",
    );
    syncDominion(s);
    return { ok: false, message: "放风被反咬！更衣室 −8、话语权 +4。" };
  }
  if (kind === "report") {
    s.counterUses.report = true;
    const lv = Math.max(s.staff.chief_scout.level, s.staff.cfo.level);
    if (rng() < av.chance) {
      const drop = 9 + 4 * lv;
      s.coach.power = clamp(s.coach.power - drop, 0, 100);
      s.coach.relation = clamp(s.coach.relation - 10, 0, 100);
      s.trust = clamp(s.trust + 4, 0, 100);
      addNews(
        s,
        "coach",
        "制服组制衡",
        "专业报告打动董事会",
        `球探与财务联合数据报告生效：话语权 −${drop}，信任 +4。`,
        "good",
      );
      syncDominion(s);
      return { ok: true, message: `制衡成功！主帅话语权 −${drop}，信任 +4。` };
    }
    s.coach.power = clamp(s.coach.power + 3, 0, 100);
    s.trust = clamp(s.trust - 4, 0, 100);
    syncDominion(s);
    return { ok: false, message: "报告被主帅反驳，老板信任 −4。" };
  }
  if (kind === "bet") {
    const candidates = availableVeteranFreeAgents(s);
    if (!candidates.length)
      return { ok: false, message: "真实自由身老将池已用完。" };
    s.counterUses.bet = true;
    s.cash = round1(s.cash - 12);
    s.ffpMargin = round1(s.ffpMargin - 12);
    recordLedger(s, "战绩对赌签入嫡系", -12);
    const src = pickOne(candidates);
    s.betSeq = (s.betSeq || 0) + 1;
    const p = makeRealPlayer(s, src, {
      player_id: "bet_" + s.season + "_" + s.betSeq,
      wage_k: src.offer_wage_k,
      contract_years: 1,
      role_promise: "轮换奇兵",
      extraTraits: [COACH_TRUSTEE_TRAIT],
    });
    s.squad.push(p);
    joinClub(s, p, "主帅引援");
    markSourceUidUsed(s, src.source_uid);
    s.coach.relation = clamp(s.coach.relation + 8, 0, 100);
    s.bet = { active: true, createdRound: s.round };
    addNews(
      s,
      "coach",
      "捧杀对赌",
      "战绩对赌协议生效",
      `批准 €12M 签下主帅嫡系 ${src.name}（${src.position}，${src.age}岁，一年合同），下赛段未达标即可免费解雇主帅！`,
      "warn",
    );
    syncDominion(s);
    return {
      ok: true,
      message: "捧杀陷阱布下！下赛段战绩翻车即可零违约金换帅。",
    };
  }
  return { ok: false, message: "未知操作。" };
}

function extendCoach(s) {
  if (!s.coach || s.coach.isInterim || s.gameOver)
    return { ok: false, message: "当前无正式主帅可续约。" };
  if (s.coachExtendedThisSeason)
    return { ok: false, message: "本赛季已续约过主帅。" };
  if (usableCash(s) + 0.001 < 3)
    return { ok: false, message: "可用现金不足 €3M 续约签字费。" };
  s.cash = round1(s.cash - 3);
  recordLedger(s, `主帅续约·${s.coach.name}`, -3);
  s.coach.contract_years = (s.coach.contract_years || 1) + 2;
  s.coach.relation = clamp(s.coach.relation + 12, 0, 100);
  s.coach.power = clamp(s.coach.power - 4, 0, 100);
  s.coachExtendedThisSeason = true;
  addNews(
    s,
    "coach",
    "主帅续约",
    `与 ${s.coach.name} 提前续约 2 年`,
    "投入 €3M 明确分工条款：主帅关系 +12，话语权 −4。",
    "good",
  );
  syncDominion(s);
  return {
    ok: true,
    message: `已与 ${s.coach.name} 续约 2 年（关系 +12，话语权 −4）。`,
  };
}

function backCoach(s) {
  if (!emergencySackUnlocked(s))
    return { ok: false, message: "未触发帅位危机。" };
  if (s.backedCoach)
    return { ok: false, message: "已表态死保主帅，正在考察期。" };
  const due = nextMatchRound(s);
  if (!due) return { ok: false, message: "收官阶段无法设考察期。" };
  s.coach.relation = clamp(s.coach.relation + 25, 0, 100);
  s.coach.power = clamp(s.coach.power + 6, 0, 100);
  s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
  s.backedCoach = { dueRound: due, startRank: s.rank };
  addNews(
    s,
    "coach",
    "死保主帅",
    `公开力保 ${s.coach.name}！`,
    `省下违约金且主帅关系 +25，但若下一赛段仍无起色，老板怒火将烧向你！`,
    "warn",
  );
  syncDominion(s);
  return {
    ok: true,
    message: `已公开力保 ${s.coach.name}（关系 +25）！下赛段必须止跌。`,
  };
}

function fireCoach(s) {
  if (!s.coach || s.gameOver || s.audit)
    return { ok: false, message: "当前无法解雇主帅。" };
  const cost = round1(s.coach.release_clause_m || 0);
  if (s.cash + 0.001 < cost)
    return { ok: false, message: `总现金不足违约金 €${cost}M。` };
  const nm = s.coach.name;
  s.cash = round1(s.cash - cost);
  s.coach = null;
  s.bet = null;
  s.backedCoach = null;
  s.counterUses = {};
  s.negotiation = null;
  if (cost > 0) recordLedger(s, `解雇主帅违约金·${nm}`, -cost);
  s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
  s.domino = { active: false, ticks: 0, sinceRound: null };
  addNews(
    s,
    "coach",
    "中途换帅",
    `${nm} 黯然下课（违约金 €${cost}M）`,
    "话语权危机清空，请立即任命新帅或启用临时主帅。",
    "warn",
  );
  return { ok: true, message: `已解雇 ${nm}（−€${cost}M），请立即选帅。` };
}
function fireCoachToInterim(s) {
  const r = fireCoach(s);
  if (!r.ok) return r;
  setInterimCoach(s);
  addNews(
    s,
    "coach",
    "临时接管",
    "助教团免费出任临时主帅过渡至夏窗",
    "话语权归零，省下名帅年薪，可从容等到夏窗再聘大牌。",
    "warn",
  );
  return { ok: true, message: "已解雇原主帅并由助教团免费临时过渡！" };
}
function hireCoach(s, coachId) {
  if (s.coach || s.gameOver)
    return { ok: false, message: "请先解雇现任主帅。" };
  const def =
    COACH_BY_ID[coachId] ||
    (s.newgenCoaches || []).find((c) => c.coach_id === coachId);
  if (!def) return { ok: false, message: "未知主帅。" };
  const cost = round1(def.asking_wage_m_year || 0);
  if (s.cash + 0.001 < cost)
    return { ok: false, message: `总现金不足首年年薪 €${cost}M。` };
  s.cash = round1(s.cash - cost);
  if (cost > 0) recordLedger(s, `聘任主帅·${def.name}`, -cost);
  s.coach = {
    ...copy(def),
    power: def.initial_power,
    relation: 62,
    contract_years: 2,
    isInterim: false,
    hiredSeason: s.season,
  };
  if (s.round >= 5) {
    s.simMods.boost = (s.simMods.boost || 0) + 3;
    s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
  }
  s.bet = null;
  s.backedCoach = null;
  s.counterUses = {};
  s.domino = { active: false, ticks: 0, sinceRound: null };
  addNews(
    s,
    "coach",
    "新帅上任",
    `${def.name} 执掌教鞭！`,
    `战术「${def.tactic}」，执教力 ${def.ability}，初始话语权 ${def.initial_power}。`,
    "good",
  );
  syncDominion(s);
  return { ok: true, message: `${def.name} 正式上任（年薪 −€${cost}M）！` };
}
function hireInterim(s) {
  if (s.coach || s.gameOver)
    return { ok: false, message: "当前无需临时主帅。" };
  setInterimCoach(s);
  addNews(
    s,
    "coach",
    "临时接管",
    "助教团免费出任临时主帅",
    "低成本过渡，话语权仅 6。",
    "warn",
  );
  return { ok: true, message: "已启用免费临时主帅过渡。" };
}

function promoteProspect(s) {
  if (s.inboxEvents.some((e) => e.no === 12))
    return { ok: false, message: "请先解决青训挖角事件" };
  if (!s.youthProspect) return { ok: false, message: "本赛季青训新星已处理。" };
  if (s.squad.length >= 30)
    return { ok: false, message: "一线队核心池已满 30 人。" };
  const p = promoteYouthProspect(s, 5, false);
  addNews(
    s,
    "youth",
    "破格提拔",
    `青训新星 ${p.name} 升入一线队`,
    `${p.age}岁 ${p.position}，能力 ${p.ability}/${p.potential_range ? "潜力评估" : "潜力"} ${prospectPotentialText(p)}，周薪仅 €${p.wage_k}K！`,
    "good",
  );
  return { ok: true, message: `${p.name} 已升入一线队！` };
}
function sellProspect(s) {
  if (!s.youthProspect) return { ok: false, message: "本赛季青训新星已处理。" };
  const p = s.youthProspect;
  if (s.inboxEvents.some((e) => e.no === 12))
    return { ok: false, message: "请先解决青训挖角事件" };
  const fee = prospectSaleValue(p);
  sellYouthProspect(s, fee);
  addNews(
    s,
    "youth",
    "青训套现",
    `${p.name} 售出获 €${fee}M 纯利`,
    "100% 计入 FFP 盈余。",
    "warn",
  );
  return { ok: true, message: `${p.name} 套现成功：现金 & FFP +€${fee}M！` };
}

/* ---------- 胸前赞助签约（支持到期签约、暴雷重签或任意财报页主动更换） ---------- */
function canChangeSponsor(s) {
  if (!s || s.gameOver || s.round >= 9) return false;
  if (!s.sponsor || s.sponsor.collapsed) return true;
  return !!s.sponsor.isExisting; // 原有默认合同允许玩家主动升级更换一次
}
function chooseSponsor(s, tierId) {
  if (!canChangeSponsor(s))
    return {
      ok: false,
      message: "本赛季已签下新胸前赞助，或已过 T09 尾款结算点。",
    };
  const tier = SPONSOR_TIERS.find((t) => t.id === tierId);
  if (!tier) return { ok: false, message: "未知赞助方案。" };
  const c = clubDef(s);
  const totalAmount = round1(
    c.finance.sponsor_deal_m *
      (s.world.theme === "财政寒冬" ? 0.85 : 1) *
      tier.mult *
      (1 + 0.06 * (s.staff.cfo.level - 1)),
  );
  const upfront = round1(totalAmount * 0.55);
  const tailAmount = round1(totalAmount - upfront);
  const collapseAt =
    tier.risk > 0 && rng() < tier.risk ? [7, 8, 9][randi(0, 2)] : null;
  const replacingExisting = !!(s.sponsor && s.sponsor.isExisting);
  // 替换默认既有合同时，只入账新签升级差额（保底 +€6M 签字费），避免刷钱漏洞
  const cashGain = replacingExisting
    ? round1(Math.max(6, upfront - s.sponsor.upfront + 8))
    : upfront;
  s.sponsor = {
    id: tier.id,
    name: tier.name,
    amount: totalAmount,
    upfront,
    tailAmount,
    risk: tier.risk,
    collapseAt,
    collapsed: false,
    tailPaid: false,
    isExisting: false,
    signedSeason: s.season,
  };
  s.cash = round1(s.cash + cashGain);
  s.ffpMargin = round1(s.ffpMargin + round1(cashGain * 0.55));
  recordLedger(s, `胸前赞助首款·${tier.name.split("·")[0].trim()}`, cashGain);
  addNews(
    s,
    "finance",
    "商业招商",
    `签署胸前赞助：${tier.name}`,
    `合同总额 €${totalAmount}M：${replacingExisting ? `升级首付差额入账 €${cashGain}M` : `首付入账 €${cashGain}M`}，T09 尾款 €${tailAmount}M。`,
    tier.tone === "danger" ? "warn" : "good",
  );
  return {
    ok: true,
    message: `赞助签约完成！现金 +€${cashGain}M，T09 待收尾款 €${tailAmount}M。`,
  };
}

/* ---------- 对外 API ---------- */
const Engine = {
  academyList,
  academyAction,
  induct,
  pledgeCareer,
  settlePromises,
  talentBand,
  curveIndex,
  profileOf,
  develop,
  CLUBS_DB,
  EVENTS_DATA,
  SCOUT_REGIONS,
  newGame,
  ensureStateV11,
  absTurn,
  advanceRound,
  nextSeason,
  acceptEliteOffer,
  resolveEvent,
  injectCustomEvent,
  canChangeSponsor,
  chooseSponsor,
  addDelayedFlag,
  calcTension,
  setEventIntensity,
  reservePriceRange,
  recordLedger,
  apScoutRegion,
  apTalkCoach,
  apTalkPlayer,
  apMediaOp,
  apBoardReport,
  metrics,
  diffMetrics,
  usableCash,
  lockedBudget,
  powerStage,
  stageMeta,
  emergencySackUnlocked,
  nextMatchRound,
  coachPinnedTargetId,
  effectiveAskingFee,
  coachWishes,
  allMarketTargets,
  getTargetDef,
  negotiationView,
  startNegotiation,
  startRenewal,
  setNegotiationField,
  submitClubOffer,
  submitContractOffer,
  acceptMedicalDiscount,
  abortMedical,
  cancelNegotiation,
  demandedWage,
  clubOfferValue,
  gapFeedback,
  startListing,
  raiseListing,
  acceptListing,
  cancelListing,
  canLoanOut,
  loanOutPlayer,
  recallLoanPlayer,
  counterAvailability,
  doCounter,
  upgradeStaff,
  fireCoach,
  fireCoachToInterim,
  hireCoach,
  hireInterim,
  extendCoach,
  backCoach,
  coachMarket,
  hireStaffCandidate,
  NEWGEN: typeof NEWGEN !== "undefined" ? NEWGEN : null,
  prospectSaleValue,
  prospectPotentialText,
  prospectPotentialBasis,
  promoteProspect,
  sellProspect,
  standings,
  squadBase,
  tacticFit,
  teamPower,
  powerBreakdown,
  totalWage,
  wageRoom,
  isWindowOpen,
  currentWindowKey,
  getSellablePlayers,
  availableTargets,
  isTargetAvailable,
  bestAvailableTarget,
  hasContractYear,
  findPlayer,
  playerRank,
  effectiveSquad,
  contractBase,
  setRng,
  calcMarketValue,
  generateYouthProspect,
  addNews,
  availableScoutProspects,
  scoutRegionRemaining,
  availableYouthProspects,
  availableVeteranFreeAgents,
  makeRealPlayer,
  finishGameOver,
  syncDominion,
  checkFailures,
  runAudit,
  beginRound,
  buildLeague,
  coachRejectsPlayer,
  isPlayerOut,
};
if (typeof globalThis !== "undefined") {
  globalThis.FD_ENGINE = Engine;
}
