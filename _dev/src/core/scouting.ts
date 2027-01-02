/* ============================================================
 * 足球总监模拟器 · 转会池、球探考察与青训候选工具（自 engine.ts 拆出）
 * ============================================================ */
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
// 同一真实球员在市场、免签、租借和旧档中的 player_id 可能不同。
function alreadyRegistered(s, target) {
  const uid = sourceUidOf(target);
  const same = (p) =>
    p.player_id === (target.player_id ?? target.id) ||
    (uid !== null && sourceUidOf(p) === uid);
  return (
    s.squad.some(same) ||
    s.loanedPlayers.some(same) ||
    !!s.director.pendingBuyouts?.some(({ player }) => same(player))
  );
}

// 预签锁随俱乐部保存，转任后也不能从后台买走已承诺下季加盟的球员。
function bosmanReserved(s, key: string) {
  const matches = (p) => marketPerson(p) === key;
  if (s.pendingBosman.some(matches)) return true;
  return Object.values<any>(s.career.director.clubs).some((club) =>
    club.pendingBosman?.some(matches),
  );
}

function targetReserved(s, target) {
  if (alreadyRegistered(s, target)) return true;
  const uid = sourceUidOf(target);
  if (!uid) return false;
  if (bosmanReserved(s, marketPerson(target))) return true;
  // 原有报告的 UID 记录不妨碍球员转队后从当前持有人重新询价。
  if (
    target.sourceClub &&
    worldMember(s, marketPerson(target))?.ownerId === target.sourceClub
  )
    return false;
  // 球探发现时会预占 UID。允许通过这份报告本身成交，禁止另一个入口复制。
  return (
    isSourceUidUsed(s, uid) &&
    !s.dynamicTargets.some(
      (p) => p.player_id === target.player_id && sourceUidOf(p) === uid,
    )
  );
}

function rivalRefuses(s, target) {
  if (
    typeof tappedDiscountFor === "function" &&
    tappedDiscountFor(s, target) > 0
  )
    return false;
  return s.director.relations[target.source_club_name] <= -40;
}

function isTargetAvailable(s, id) {
  const m = s.market[id];
  if (!m || m.signed || m.gone) return false;
  if (m.blacklistWindow && m.blacklistWindow === currentWindowKey(s))
    return false;
  const target = getTargetDef(s, id);
  return (
    !!target &&
    !targetReserved(s, target) &&
    !rivalRefuses(s, target) &&
    !marketBlock(s, target)
  );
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
      !p.incoming &&
      !s.saleBlocked[p.player_id] &&
      !isSameWindowTransferred(s, p) &&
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
      !isSourceUidUsed(s, p.source_uid) &&
      !squadUids.has(String(p.source_uid)) &&
      !contractWages(s, p.offer_wage_k).block,
  );
}

// 统一自由身球员池：合入 60 名真实自由身老将 + 世界合同到期/解约自由人
function availableFreeAgents(s) {
  const seen = new Set<string>();
  const out: any[] = [];
  const push = (raw, isWorldFree = false) => {
    const uid = sourceUidOf(raw);
    const key = uid ? "real_" + uid : String(raw.player_id || raw.name);
    if (seen.has(key)) return;
    if (alreadyRegistered(s, raw)) return;
    if (isWorldFree) {
      const owner = footballWorld(s)?.owners?.[key];
      if (owner && owner !== "external") return;
    } else if (uid && isSourceUidUsed(s, uid)) {
      return;
    }
    if (bosmanReserved(s, key)) return;
    if (isWindowTransferred(s, key)) return;
    seen.add(key);
    const wage = round1(
      Math.max(5, Number(raw.offer_wage_k ?? raw.wage_k ?? 15)),
    );
    const value = calcMarketValue({ ...raw, contract_years: 0 });
    const item = {
      freeId: "free_" + (uid || raw.player_id || key),
      source_uid: raw.source_uid ?? null,
      worldKey: key,
      name: raw.name,
      position: raw.position,
      age: raw.age,
      nation: raw.nation,
      renown: raw.renown,
      ability: raw.ability,
      true_ability: raw.ability,
      potential: raw.potential ?? raw.ability,
      contract_years: 0,
      honorPct: raw.honorPct,
      market_value_m: value,
      fair_value_m: value,
      asking_fee_m: 0,
      wage_k: wage,
      desired_wage_k: wage,
      desired_role:
        raw.role_promise || (raw.age >= 32 ? "轮换奇兵" : "常规主力"),
      tactic_tags: (raw.tactic_tags || ["高位逼抢"]).slice(),
      traits: (raw.traits || []).slice(),
      source_club_name: "自由球员",
      isFreeAgent: true,
      marketCategory: "free",
      marketReason: isWorldFree ? "合同到期自由身" : "经验丰富自由身",
      freeNote: raw.free_agent_note || "零转会费即插即用，仅谈周薪与签字费",
      club_patience: 3,
      agent_patience: 3,
    };
    out.push(item);
  };
  for (const p of s.director?.worldFreeAgents || []) {
    if (!p.retired && p.age <= 40) push(p, true);
  }
  for (const v of CLUBS_DB.veteran_free_agents || []) {
    push(v, false);
  }
  const clubRep = effectiveClubRep(s);
  out.sort((a, b) => {
    const wa = transferWillingness(s, a).allowed ? 1 : 0;
    const wb = transferWillingness(s, b).allowed ? 1 : 0;
    if (wb !== wa) return wb - wa;
    const da = Math.abs(effectivePlayerRenown(a) - clubRep);
    const db = Math.abs(effectivePlayerRenown(b) - clubRep);
    return b.ability - a.ability || da - db;
  });
  return out;
}

function ensureFreeAgentTarget(s, freeId: string) {
  const existing = getTargetDef(s, freeId);
  if (existing) return existing;
  const free = availableFreeAgents(s).find((x) => x.freeId === freeId);
  if (!free) return null;
  const t = {
    ...free,
    player_id: free.freeId,
    scouted_ability_range: scoutPreview(s, free).ability,
  };
  s.dynamicTargets.push(t);
  s.market[t.player_id] ??= {
    clubPatience: 3,
    agentPatience: 3,
    blacklistWindow: null,
    signed: false,
    gone: false,
  };
  return t;
}

// 动态窗口转会市场：每窗从 300 队按声望舒适带动态刷出「挂牌急售」与「可租借」两类货架，不写死 8 人，且不污染 estimates。
function refreshWindowMarket(s) {
  if (!s || s.gameOver || ![3, 4, 8].includes(s.round)) return null;
  const key = currentWindowKey(s);
  if (s.director.windowMarket?.key === key) return s.director.windowMarket;
  const r = seasonRandom(s, "win-market-" + key);
  const existingKeys = new Set(
    [
      ...(s.squad || []),
      ...(s.loanedPlayers || []),
      ...(s.pendingBosman || []),
      ...allMarketTargets(s),
    ]
      .filter(Boolean)
      .map((x) => (x.worldKey || (x.source_uid != null ? "real_" + x.source_uid : x.player_id))),
  );
  const listedPool: { player: any; clubId: string; reason: string; score: number; winterClearance?: boolean; releaseClauseLocked?: boolean }[] = [];
  const youthLoanPool: { player: any; clubId: string; reason: string; loanKind: "youth"; score: number }[] = [];
  const surplusLoanPool: { player: any; clubId: string; reason: string; loanKind: "surplus"; score: number }[] = [];
  const clubRep = effectiveClubRep(s);
  const loanRepTarget = Math.min(clubRep, 5750);
  const topSquad = (s.squad || [])
    .slice()
    .sort((a, b) => (b.ability || 0) - (a.ability || 0))
    .slice(0, 14);
  const squadRefAb = topSquad.length
    ? Math.round(
        topSquad.reduce((sum, x) => sum + Number(x.ability || 65), 0) /
          topSquad.length,
      )
    : 68;
  const minSurplusAb = Math.max(55, Math.min(69, squadRefAb - 10));
  const clubs = worldClubList(s);
  const stride = Math.max(1, Math.floor(clubs.length / 100));
  const offset = Math.floor(r() * stride);
  const visitedClubs = new Set<string>();

  const scanClub = (clubId: string, league: string, loanOnlyScan = false) => {
    if (clubId === s.clubId || visitedClubs.has(clubId)) return;
    visitedClubs.add(clubId);
    const clubName = CLUB_BY_ID[clubId]?.display_name || "";
    if (rivalRefuses(s, { source_club_name: clubName })) return;
    const wc = worldClub(s, clubId);
    const roster = worldRoster(s, clubId);
    const distressed = wc.cash < 6;
    const lastMark = wc.marks?.[wc.marks.length - 1];
    const relegated =
      lastMark &&
      openingDivisions[league] &&
      lastMark.rank > safeLeagueRank(openingDivisions[league].length);

    // 预计算各球员在母队的全队能力顺位与同位置顺位，精准识别「队里用不上的即战力」与「练级小将」
    const activeRoster = roster.filter((x) => !x.incoming && !x.retired);
    const overallSorted = activeRoster
      .slice()
      .sort((a, b) => (b.ability || 0) - (a.ability || 0));
    const overallRankMap = new Map<any, number>();
    overallSorted.forEach((x, i) => overallRankMap.set(x, i));
    const byPos = new Map<string, any[]>();
    for (const x of activeRoster) {
      if (x.injuredRounds) continue;
      let list = byPos.get(x.position);
      if (!list) {
        list = [];
        byPos.set(x.position, list);
      }
      list.push(x);
    }
    for (const list of byPos.values()) {
      list.sort((a, b) => (b.ability || 0) - (a.ability || 0));
    }

    for (const p of activeRoster) {
      if (p.age > 35) continue;
      const pKey = worldPersonKey(p);
      if (existingKeys.has(pKey) || targetReserved(s, p)) continue;
      const member = worldMember(s, pKey);
      if (!member || member.ownerId !== clubId || member.block) continue;
      const posList = byPos.get(p.position) || [];
      const depth = posList.length;
      if (depth < 2) continue;
      const posRank = posList.indexOf(p);
      const overallRank = overallRankMap.get(p) ?? 99;
      const pWithClub = { ...p, sourceClub: clubId };
      const will = transferWillingness(s, pWithClub);
      const loanWill = transferWillingness(s, pWithClub, { pureLoan: true });
      const fitBonus = s.coach && fitsSystem(p, s.coach.tactic) ? 40 : 0;
      const pRenown = effectivePlayerRenown(p);
      const repFit = Math.max(
        0,
        50 - Math.round(Math.abs(pRenown - clubRep) / 60),
      );

      if (!loanOnlyScan && will.allowed && !isWindowTransferred(s, pKey)) {
        let reason = "";
        let bonus = 0;
        let winterClearance = false;
        let releaseClauseLocked = false;
        if (p.contract_years === 1) {
          reason = "合同年急售";
          bonus = 60;
          if (s.round === 8) winterClearance = true;
        } else if (relegated) {
          reason = "降级队清仓";
          bonus = 55;
        } else if (distressed) {
          reason = "卖方财政套现";
          bonus = 45;
        } else if (p.role_promise !== "绝对核心") {
          reason = "队内冗员挂牌";
          bonus = 25;
        }
        if (reason) {
          if (p.releaseClause && p.ability >= 78 && p.contract_years >= 3)
            releaseClauseLocked = true;
          listedPool.push({
            player: p,
            clubId,
            reason,
            score: bonus + fitBonus + repFit + p.ability + r() * 25,
            winterClearance,
            releaseClauseLocked,
          });
        }
      }

      // 可租借名单严格排除世界超巨（S）、洲际球星（A）、欧战主力（B）、违约金锁定球员及母队绝对核心
      if (
        isLoanBlockedStar(p) ||
        isReleaseClauseTarget(p) ||
        p.role_promise === "绝对核心" ||
        !(loanWill.allowed || will.loanOnly)
      ) {
        continue;
      }

      const pot = Number(p.potential || p.ability);
      const ab = Number(p.ability || 0);
      const upside = pot - ab;
      const loanRepFit = Math.max(
        0,
        40 - Math.round(Math.abs(pRenown - loanRepTarget) / 65),
      );
      const notUndisputedStarter =
        p.role_promise === "未来之星" ||
        p.role_promise === "轮换奇兵" ||
        posRank >= 1 ||
        overallRank >= 11;

      // 分类 A：年轻高潜力小孩（≤22岁，非绝对核心，具明显成长潜力）
      const minPot = clubRep < 5500 ? 66 : 75;
      if (
        p.age <= 22 &&
        upside >= 5 &&
        pot >= minPot &&
        (notUndisputedStarter || p.age <= 20)
      ) {
        youthLoanPool.push({
          player: p,
          clubId,
          reason: "高潜新星练级",
          loanKind: "youth",
          score:
            pot * 1.45 +
            Math.min(22, upside) * 1.6 +
            (23 - p.age) * 4.5 +
            (p.role_promise === "未来之星"
              ? 20
              : p.role_promise === "轮换奇兵"
                ? 12
                : posRank >= 1
                  ? 8
                  : 0) +
            fitBonus * 0.6 +
            loanRepFit +
            r() * 22,
        });
      } else if (
        // 分类 B：队里用不上的即战力（23–32岁，在母队属轮换/替补冗余，但具备直接上场战力）
        loanWill.allowed &&
        p.age >= 23 &&
        p.age <= 32 &&
        ab >= minSurplusAb &&
        (p.role_promise === "轮换奇兵" ||
          posRank >= 2 ||
          (posRank >= 1 && overallRank >= 11))
      ) {
        surplusLoanPool.push({
          player: p,
          clubId,
          reason: "母队闲置即战力",
          loanKind: "surplus",
          score:
            ab * 1.65 +
            (p.role_promise === "轮换奇兵" ? 22 : 0) +
            (posRank >= 2 ? 16 : posRank >= 1 ? 10 : 0) +
            (overallRank >= 11 ? 12 : 0) +
            (p.age >= 24 && p.age <= 30 ? 10 : 0) +
            fitBonus * 0.8 +
            loanRepFit +
            r() * 22,
        });
      }
    }
  };

  for (let idx = offset; idx < clubs.length; idx += stride) {
    const { clubId, league } = clubs[idx];
    scanClub(clubId, league, false);
  }
  // 极端低声望队若任一可租池偏薄，补扫剩余俱乐部保证货架结构完整
  if (youthLoanPool.length < 4 || surplusLoanPool.length < 2) {
    for (const { clubId, league } of clubs) {
      scanClub(clubId, league, true);
      if (youthLoanPool.length >= 6 && surplusLoanPool.length >= 4) break;
    }
  }

  listedPool.sort((a, b) => b.score - a.score);
  youthLoanPool.sort((a, b) => b.score - a.score);
  surplusLoanPool.sort((a, b) => b.score - a.score);
  const pickedKeys = new Set<string>();
  const register = (item, category: "listed" | "loan") => {
    const pKey = worldPersonKey(item.player);
    if (pickedKeys.has(pKey)) return null;
    pickedKeys.add(pKey);
    const t = seniorTarget(s, item.player, item.clubId, {
      marketCategory: category,
      marketReason: item.reason,
      loanKind: item.loanKind || null,
      marketWindow: key,
      winterClearance: !!item.winterClearance,
      releaseClauseLocked: !!item.releaseClauseLocked,
    });
    t.scouted_ability_range = scoutPreview(s, t).ability;
    if (!getTargetDef(s, t.player_id)) {
      s.dynamicTargets.push(t);
      s.market[t.player_id] ??= {
        clubPatience: 3,
        agentPatience: 3,
        blacklistWindow: null,
        signed: false,
        gone: false,
      };
    }
    return t.player_id;
  };
  const listedIds: string[] = [];
  for (const item of listedPool) {
    if (listedIds.length >= 7) break;
    const id = register(item, "listed");
    if (id) listedIds.push(id);
  }
  // 可租名单固定构成：4 名年轻高潜力小孩 + 2 名母队闲置即战力（分散不同母队，避免扎堆同一豪门）
  const loanIds: string[] = [];
  const loanClubCount = new Map<string, number>();
  const takeLoans = (
    pool: { player: any; clubId: string; reason: string; loanKind: string; score: number }[],
    quota: number,
    maxPerClub: number,
  ) => {
    let added = 0;
    for (const item of pool) {
      if (added >= quota || loanIds.length >= 6) break;
      if ((loanClubCount.get(item.clubId) || 0) >= maxPerClub) continue;
      const id = register(item, "loan");
      if (id) {
        loanIds.push(id);
        loanClubCount.set(item.clubId, (loanClubCount.get(item.clubId) || 0) + 1);
        added++;
      }
    }
    return added;
  };
  takeLoans(youthLoanPool, 4, 1);
  takeLoans(surplusLoanPool, 2, 1);
  if (loanIds.length < 6) {
    takeLoans(youthLoanPool, 6 - loanIds.length, 2);
    takeLoans(surplusLoanPool, 6 - loanIds.length, 2);
  }
  s.director.windowMarket = { key, listedIds, loanIds };
  return s.director.windowMarket;
}

function ensureWindowMarket(s) {
  if (!s || s.gameOver || ![3, 4, 8].includes(s.round))
    return s?.director?.windowMarket || { key: "", listedIds: [], loanIds: [] };
  return refreshWindowMarket(s);
}

// 球员注册身份标签（本土 / 本队青训 / 外援）
function registrationOriginTag(s, p) {
  if (!s || !p) return { label: "常规", cls: "" };
  const rules = squadRules(s.league);
  if (locallyTrained(p, s.clubId))
    return { label: "本队青训", cls: "emerald" };
  if (localPlayer(p, rules, s.clubId))
    return { label: "本土", cls: "royal" };
  return { label: "外援", cls: "amber" };
}

// 买人决策辅助：对比目标与队内同位置最强主力
function compareWithSquad(s, target) {
  if (!s || !target) return null;
  const samePos = (s.squad || [])
    .filter((p) => p.position === target.position)
    .sort((a, b) => b.ability - a.ability);
  const groupPos = samePos.length
    ? samePos
    : (s.squad || [])
        .filter((p) => {
          const pos = target.position;
          return (
            (["前锋", "边锋"].includes(pos) &&
              ["前锋", "边锋"].includes(p.position)) ||
            (["中场", "后腰"].includes(pos) &&
              ["中场", "后腰"].includes(p.position)) ||
            (["中卫", "边后卫"].includes(pos) &&
              ["中卫", "边后卫"].includes(p.position))
          );
        })
        .sort((a, b) => b.ability - a.ability);
  const best = groupPos[0] || null;
  const regTag = registrationOriginTag(s, target);
  const view = scoutPreview(s, target);
  const targetAbNum = view.known
    ? Number(target.true_ability ?? target.ability ?? 0)
    : Number(String(view.ability).split("–")[0]) || 0;
  return {
    regTag,
    samePosCount: samePos.length,
    incumbent: best
      ? {
          name: best.name,
          position: best.position,
          age: best.age,
          ability: best.ability,
          potential: best.potential,
          wage_k: best.wage_k,
          contract_years: best.contract_years,
          fits: s.coach ? fitsSystem(best, s.coach.tactic) : true,
          abilityDiff: view.known ? targetAbNum - best.ability : null,
        }
      : null,
  };
}
function makeRealPlayer(s, src: PlayerSource, opt: PlayerOptions) {
  opt = opt || {};
  const extraTraits = Array.isArray(opt.extraTraits) ? opt.extraTraits : [];
  const traits = Array.from(new Set((src.traits || []).concat(extraTraits)));
  const p: RealPlayer = {
    player_id: opt.player_id || "real_" + src.source_uid,
    source_uid: src.source_uid,
    source_club_name: src.source_club_name || null,
    nation: src.nation,
    renown: src.renown,
    name: src.name,
    position: src.position,
    ...(src.pos_prof ? { pos_prof: { ...src.pos_prof } } : {}),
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
  if (p.contract_years !== src.contract_years) p.market_value_m = calcMarketValue(p);
  if (opt.isProspect) p.isProspect = true;
  return p;
}

/* 定向球探：从真实球员库的对应区域挑选一名未发掘过的球员。 */
function createScoutedWonderkid(s, regionId, forceNewgen = false) {
  const reg = SCOUT_REGIONS.find((r) => r.id === regionId) || SCOUT_REGIONS[0];
  const pool = availableScoutProspects(s, regionId);
  const useNewgen =
    typeof NEWGEN !== "undefined" &&
    (forceNewgen || !pool.length || (s.scoutSeq || 0) % 2 === 0);
  if (!useNewgen && !pool.length) return null;
  if (useNewgen) NEWGEN.ensureState(s);
  const src = useNewgen ? NEWGEN.makeScoutProspect(s, regionId) : pickOne(pool);
  s.scoutSeq = (s.scoutSeq || 0) + 1;
  const pid = useNewgen ? src.player_id : `dyn_${s.season}_${s.scoutSeq}`;
  const trueAb = src.ability;
  const fair = round1(Math.max(0.3, Number(src.market_value_m) || 0));
  const ask = round1(Math.max(2, fair * (reg.askMultiplier || 1.05)));
  const target = {
    player_id: pid,
    source_uid: src.source_uid,
    source_club_name: src.source_club_name || null,
    name: src.name,
    position: src.position,
    ...(src.pos_prof ? { pos_prof: { ...src.pos_prof } } : {}),
    age: src.age,
    contract_years: src.contract_years,
    scouted_ability_range: "",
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
  freezeEstimate(s, target);
  target.scouted_ability_range = scoutView(s, target).ability;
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
      if (!Array.isArray(s.director.youthDiscoveries))
        s.director.youthDiscoveries = [];
      s.director.youthDiscoveries.unshift({
        targetId: gem.player_id,
        name: gem.name,
        position: gem.position,
        age: gem.age,
        region: gem.scoutRegion,
        abilityRange: gem.scouted_ability_range,
        potentialRange: prospectPotentialText(gem),
        fee: gem.asking_fee_m,
        turn: absTurn(s),
      });
      if (s.director.youthDiscoveries.length > 8)
        s.director.youthDiscoveries.length = 8;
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
/* 青训直接出售估值：普通/中等潜力青训价格很低，仅当潜力极高（尤其 ≥88/90 超级天才）或已具备一线即战力时才大幅飙升。 */
function prospectSaleValue(p) {
  if (!p) return 0;
  const pot = prospectPotentialBasis(p);
  const ab = Number(p.ability) || 50;
  let base: number;
  if (pot <= 69) base = 0.2 + Math.max(0, pot - 55) * 0.03;
  else if (pot <= 79) base = 0.7 + (pot - 70) * 0.12;
  else if (pot <= 84) base = 2.0 + (pot - 80) * 0.55;
  else if (pot <= 89) base = 4.5 + Math.pow(pot - 84, 1.45) * 0.85;
  else base = 14.5 + Math.pow(pot - 89, 1.45) * 1.45;
  const abBonus = ab > 60 ? Math.pow(ab - 60, 1.65) * 0.16 : 0;
  return round1(Math.max(0.2, base + abBonus));
}
function promoteYouthProspect(s, years, doubleWage) {
  if (!s.youthProspect) return null;
  const p = s.youthProspect;
  p.contract_years = years || 5;
  p.market_value_m = calcMarketValue(p);
  if (doubleWage) p.wage_k = round1(p.wage_k * 2);
  delete p.isProspect;
  p.origin = "youth";
  p.signedSeason = s.season;
  p.injuredRounds = 0;
  s.squad.push(p);
  joinClub(s, p, "青训提拔", true);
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
  recordLeagueSale(s, p, f);
  outsideTransfer(s, p, "sale", f);
  return f;
}
function removePlayer(s, pid, eventFee?: number) {
  const i = s.squad.findIndex((p) => p.player_id === pid);
  if (i >= 0) {
    const p = s.squad.splice(i, 1)[0];
    clearDepartureRequest(p);
    if (s.director.captain === pid) {
      if (p.destination) addDelayedFlag(s, "captain_mutiny", 2, 0.9, { pid });
      delete s.director.captain;
    }
    p.departureDeal = true;
    // 同步失效截止日情报板上针对该球员的未处理收购线，避免出现幽灵出售卡。
    if (s.deadlineBoard?.round === s.round && Array.isArray(s.deadlineBoard.lines)) {
      for (const line of s.deadlineBoard.lines) {
        if (line.status === "open" && line.kind === "bid" && line.playerId === pid) {
          line.status = "expired";
          line.outcome = "该球员已通过其他途径离队，压哨报价自动撤回。";
        }
      }
    }
    // 事件出售没有买家名，直接保存成交金额，避免在球员履历里误写成合同结束。
    if (eventFee > 0) {
      depart(s, p, `出售 €${eventFee}M`);
      recordSigningSale(s, p, eventFee);
      outsideTransfer(s, p, "sale", eventFee);
    } else {
      depart(s, p, p.destination ? "转会至 " + p.destination : "合同结束");
    }
    return p;
  }
  return null;
}
function addSquadPlayerFromTarget(s, targetId, opt) {
  const t = getTargetDef(s, targetId),
    m = s.market[targetId];
  if (!isTargetAvailable(s, targetId)) return null;
  const p = {
    player_id: t.player_id,
    source_uid: t.source_uid == null ? null : t.source_uid,
    source_club_name: t.source_club_name || null,
    nation: t.nation,
    renown: t.renown,
    name: t.name,
    position: t.position,
    ...(t.pos_prof ? { pos_prof: { ...t.pos_prof } } : {}),
    age: t.age,
    ability: t.true_ability,
    potential: t.potential,
    honorPct: t.honorPct,
    market_value_m: calcMarketValue({ ...t, contract_years: opt.years }),
    wage_k: opt.wage,
    contract_years: opt.years,
    role_promise: opt.role,
    tactic_tags: t.tactic_tags.slice(),
    traits: (t.traits || []).slice(),
    origin: "transfer",
    cost: opt.fee ?? t.asking_fee_m,
    incoming: undefined as
      | {
          mode: string;
          tier?: string;
          price: number;
          season: number;
          exercise: boolean;
          medicalWarning?: boolean;
        }
      | undefined,
    releasePrice: undefined as number | undefined,
    releaseClauseUclOnly: undefined as boolean | undefined,
    signedSeason: s.season,
    signedWindow: currentWindowKey(s),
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
  if (p.releaseClause) ensureReleasePrice(p);
  attachMember(s, p, t);
  s.squad.push(p);
  joinClub(s, p, "转会签约");
  // D-01：matchPay 老将的既有 story_87 线程会由 readyThread 自动读取
  // 新援 signedSeason/周薪（此处写入 origin / signedSeason）并在满足时触发。
  markSourceUidUsed(s, t.source_uid);
  if (s.director.favorTarget === targetId) {
    delete s.director.favor;
    delete s.director.favorTarget;
    if (typeof settleDebt === "function")
      settleDebt(s, targetId, "favor_agent_owe");
  }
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
  if (
    dealRestriction(s, fee) ||
    contractWages(s, opt.wage).block ||
    usableCash(s) + 0.001 < fee
  )
    return null;
  const pinnedId = coachPinnedTargetId(s);
  const p = addSquadPlayerFromTarget(s, targetId, { ...opt, fee });
  if (!p) return null;
  completeMarketArrival(s, p, t, fee);
  s.cash = round1(s.cash - fee);
  s.ffpMargin = round1(s.ffpMargin - fee);
  s.seasonStats.bought = round1((s.seasonStats.bought || 0) + fee);
  recordLedger(s, `签入 ${t.name}`, -fee);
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
