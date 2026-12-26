/* ============================================================
 * 足球总监模拟器 · 统一外租生命周期模块（自 engine.ts / world.ts 拆出）
 * ============================================================ */
// S-01：一线队外租与青训外租共用同一个 loan 字段模型。
function ensureLoanShape(s, p) {
  if (!p || !p.loan) return null;
  const l = p.loan;
  if (!l.club) l.club = p.loanClub || "外租卫星队";
  if (!(Number(l.share) > 0)) l.share = 0.5;
  if (!(Number(l.start) > 0))
    l.start =
      ((Number(p.loanSeason) || s.season || 1) - 1) * 12 +
      (Number(p.loanRound) || s.round || 1);
  if (typeof l.appearances !== "number") l.appearances = 0;
  if (typeof l.target !== "number") l.target = 2;
  if (!Array.isArray(l.results)) l.results = [];
  if (typeof l.valueAtLoan !== "number")
    l.valueAtLoan = Number(p.market_value_m) || 0;
  if (typeof l.abilityAtLoan !== "number")
    l.abilityAtLoan = Number(p.ability) || 0;
  return l;
}
function migrateLoanPlayers(s) {
  const sim = footballWorld(s);
  if (!sim.loanIndexVersion) {
    // 旧版只在返聘时处理旧主租约。先结清已过期的，再登记本季仍有效的。
    sim.loanIndexVersion = 1;
    closeArchivedLoans(s, true);
    for (const [id, prior] of Object.entries<any>(s.career.director.clubs)) {
      if (!prior.squad) continue;
      for (const p of loanOwnerPool(s, id)) {
        if (!p.loan.clubId) registerOutgoingLoan(s, p, id);
      }
    }
  }
  // 待业界面保留的最后一份球队画面不是当前阵容，变更只落在原队档案。
  if (sim.unemployed) return;
  for (const p of s.loanedPlayers || []) {
    if (!p.loan) {
      p.loan = {
        club: p.loanClub || "外租卫星队",
        share: 0.5,
        start:
          ((Number(p.loanSeason) || s.season || 1) - 1) * 12 +
          (Number(p.loanRound) || s.round || 1),
        appearances: 0,
        target: 2,
        results: [],
        valueAtLoan: p.valueAtLoan ?? p.market_value_m,
        abilityAtLoan: p.abilityAtLoan ?? p.ability,
      };
    }
    ensureLoanShape(s, p);
    if (!p.loan.clubId) registerOutgoingLoan(s, p, s.clubId);
    delete p.loanClub;
    delete p.loanSeason;
    delete p.loanRound;
    delete p.valueAtLoan;
    delete p.abilityAtLoan;
  }
  for (const p of s.world.youth) {
    const loan = ensureLoanShape(s, p);
    if (loan && !loan.clubId) registerOutgoingLoan(s, p, s.clubId);
  }
}

// 登记簿只索引合同归属，不在每支球队的存档里再复制一份伤情、成长和租约。
function registerOutgoingLoan(s, p, ownerId: string) {
  const loan = p.loan;
  let host = CLUBS_DB.clubs.find((c) => c.display_name === loan.club);
  if (!host || host.club_id === ownerId || !worldLeague(s, host.club_id))
    host = loanRecipient(s, p.player_id, ownerId);
  const id = host.club_id;
  const key = worldPersonKey(p);
  const club = worldClub(s, id);
  (club.loans ??= {})[key] = ownerId;
  footballWorld(s).owners[key] = id;
  loan.clubId = id;
  loan.club = host.display_name;
  // 冬窗接收的球员从此刻起计算出场，不追记租入前的比赛。
  loan.through =
    footballWorld(s).domestic?.groups[worldLeague(s, id)].played ?? 0;
  if (operationsActive(s, id)) s.squad.push(...hostedLoanPlayers(s, id));
}

function loanOwnerPool(s, id: string) {
  const active = operationsActive(s, id);
  const club = active ? s : s.career.director.clubs[id];
  const youth = active ? s.world.youth : club.youth;
  return [...club.loanedPlayers, ...youth.filter((p) => p.loan)];
}

// 在效力队以租入身份参加报名、首发和历史统计。母队的场次和合同不随球衣转移。
function hostedLoanPlayers(s, id: string) {
  const loans = footballWorld(s).clubs[id]?.loans;
  if (!loans) return [];
  const current = operationsActive(s, id)
    ? s.squad
    : s.career.director.clubs[id]?.squad;
  const players = [];
  for (const [key, ownerId] of Object.entries<string>(loans)) {
    if (current?.some((p) => p.incoming?.hosted && worldPersonKey(p) === key))
      continue;
    const source = loanOwnerPool(s, ownerId).find(
      (p) => worldPersonKey(p) === key,
    );
    const { loan, stats, terms, ...fields } = source;
    players.push({
      ...(operationsActive(s, id) ? copy(fields) : fields),
      worldKey: key,
      player_id: "loan_" + key,
      wage_k: round1(source.wage_k * (1 - loan.share)),
      origin: "租入",
      contract_years: 1,
      incoming: {
        mode: "simple",
        ownerId,
        hosted: true,
        priority: loan.priority,
        price: 0,
        season: s.season,
      },
    });
  }
  return players;
}

function endOutgoingLoan(s, p, ownerId = s.clubId) {
  const key = worldPersonKey(p);
  const host = p.loan.clubId;
  const sim = footballWorld(s);
  const loans = sim.clubs[host]?.loans;
  if (loans) {
    delete loans[key];
    if (!Object.keys(loans).length) delete sim.clubs[host].loans;
  }
  // 总监季中曾执教租入方时，归档名单中可能有一份用于手动管理的注册记录。
  const roster = operationsActive(s, host)
    ? s.squad
    : s.career.director.clubs[host]?.squad;
  if (roster) {
    const i = roster.findIndex(
      (q) => q.incoming?.hosted && worldPersonKey(q) === key,
    );
    if (i >= 0) {
      const [borrower] = roster.splice(i, 1);
      copyLoanHealth(borrower, p);
    }
  }
  sim.owners[key] = ownerId;
  delete p.loan;
}

// 只读取已落盘的接收队赛果。逐场登记，周报和成长仍按整段更新一次。
function recordLoanRounds(s) {
  const sim = footballWorld(s);
  const sources = Object.keys(s.career.director.clubs);
  if (!sim.unemployed) sources.push(s.clubId);
  for (const id of sources) {
    if (!operationsActive(s, id) && !s.career.director.clubs[id].squad)
      continue;
    for (const p of loanOwnerPool(s, id)) {
      const loan = p.loan;
      const host = loan.clubId;
      if (!host) continue;
      const league = worldLeague(s, host);
      if (!league) continue;
      const played = sim.domestic.groups[league].played;
      if (played <= loan.through) continue;
      const key = worldPersonKey(p);
      for (let rd = loan.through + 1; rd <= played; rd++) {
        const fixture = domesticFixtureAt(s, league, rd, host);
        const side = fixture.homeId === host ? fixture.left : fixture.right;
        if (!side) continue;
        loan.fixtures = (loan.fixtures ?? 0) + 1;
        loan.matches ??= 0;
        if (side.lineup.includes(key)) {
          loan.matches++;
          loan.appearances++;
          loan.lastPlayed = worldTurn(s);
        }
      }
      loan.through = played;
      if (!operationsActive(s, id)) {
        const result =
          loan.lastPlayed === worldTurn(s)
            ? "出场"
            : medicallyOut(p)
              ? "伤停"
              : "替补";
        loan.results.push(result);
        // 只有旧主的青年外租未经过在任的 recordParticipation。through 保证同一赛段只累计一次。
        const prior = s.career.director.clubs[id];
        if (result === "出场" && prior.youth.includes(p)) {
          const { r } = participationRoll(prior, p, s.round);
          addStageForm(p.profile, r() * 2, r);
        }
      }
    }
  }
}

/* ---------- 外租练级与清薪池（挂牌与租借子页） ---------- */
// 预览与签约共用球员资格和确定性目的地。
function loanCandidate(p) {
  return !!p && !p.incoming;
}
function isYoungLoanCandidate(p) {
  return p.age <= 25 || ["未来之星", "轮换奇兵"].includes(p.role_promise);
}
function loanRecipient(s, playerId, ownerId = s.clubId) {
  const clubs = CLUBS_DB.clubs.filter(
    (c) =>
      c.club_id !== ownerId && c.reputation < 7000 && worldLeague(s, c.club_id),
  );
  const relations = operationsActive(s, ownerId)
    ? s.director.relations
    : s.career.director.clubs[ownerId].relations;
  const accepts = (c) => worldRoster(s, c.club_id).length < 30;
  const partner = clubs.find(
    (c) => relations[c.display_name] >= 20 && accepts(c),
  );
  if (partner) return partner;
  const index = Math.floor(
    stableUnitHash(playerId + "|" + s.season) * clubs.length,
  );
  return clubs.slice(index).concat(clubs.slice(0, index)).find(accepts);
}
function loanDestination(s, playerId): string {
  return loanRecipient(s, playerId).display_name;
}
// FM 式外租多方案：返回 2–3 家真实接收队报价（卫星练级 / 高薪分担+选买 / 租借+强买）
function getLoanOutOffers(s, playerId) {
  const p = findPlayer(s, playerId);
  if (!p) return [];
  const chk = canLoanOut(s, p);
  if (!chk.ok) return [];
  const offers: {
    id: string;
    clubId: string;
    club: string;
    share: number;
    borrowerShare: number;
    priority: boolean;
    buyoutMode?: "option" | "required";
    buyoutPrice?: number;
    label: string;
    desc: string;
  }[] = [];
  const used = new Set<string>([s.clubId]);
  const devClub = loanRecipient(s, playerId, s.clubId);
  if (devClub) {
    used.add(devClub.club_id);
    const isPartner = (s.director.relations[devClub.display_name] || 0) >= 20;
    offers.push({
      id: "dev",
      clubId: devClub.club_id,
      club: devClub.display_name,
      share: 0.5,
      borrowerShare: 0.5,
      priority: isPartner || p.age <= 23,
      label: isPartner ? "卫星队优先练级" : "练级纯租借",
      desc: `对方担 50% 周薪（我方留 €${round1(p.wage_k * 0.5)}K/周）· 保障出场机会`,
    });
  }
  // 匹配声望与预算符合的真实俱乐部提供高薪分担 + 选择/强制买断方案
  const cands = matchBuyerClubs(s, p, {
    excludeIds: [...used],
    minCount: 3,
  }).filter(
    (c) =>
      worldLeague(s, c.club_id) &&
      worldRoster(s, c.club_id).length < 30 &&
      (s.director.relations[c.display_name] || 0) > -40,
  );
  const optClub = cands.find((c) => !used.has(c.club_id));
  if (optClub) {
    used.add(optClub.club_id);
    const bShare = p.wage_k >= 100 ? 0.75 : 0.8;
    const myShare = round1(1 - bShare);
    const buyoutPrice = round1(Math.max(1, p.market_value_m * 0.92));
    offers.push({
      id: "option",
      clubId: optClub.club_id,
      club: optClub.display_name,
      share: myShare,
      borrowerShare: bShare,
      priority: false,
      buyoutMode: "option",
      buyoutPrice,
      label: `高薪分担 + 选择买断 €${buyoutPrice}M`,
      desc: `对方担 ${Math.round(bShare * 100)}% 周薪（我方仅留 €${round1(p.wage_k * myShare)}K/周）· 季末可买断`,
    });
  }
  const reqClub = cands.find(
    (c) =>
      !used.has(c.club_id) &&
      (footballWorld(s).clubs[c.club_id]?.cash ?? c.finance.transfer_budget_m) >=
        p.market_value_m * 0.5,
  );
  if (reqClub && (p.age >= 24 || p.wage_k >= 80 || p.market_value_m >= 5)) {
    used.add(reqClub.club_id);
    const bShare = 0.85;
    const myShare = round1(1 - bShare);
    const buyoutPrice = round1(Math.max(1, p.market_value_m * 0.84));
    offers.push({
      id: "required",
      clubId: reqClub.club_id,
      club: reqClub.display_name,
      share: myShare,
      borrowerShare: bShare,
      priority: false,
      buyoutMode: "required",
      buyoutPrice,
      label: `清薪 + 强制买断 €${buyoutPrice}M`,
      desc: `对方担 85% 周薪（我方仅留 €${round1(p.wage_k * myShare)}K/周）· 季末强制买断入账`,
    });
  }
  return offers;
}
function canLoanOut(s, p, offer = null) {
  if (!s || !p || s.gameOver || s.audit)
    return { ok: false, reason: "当前阶段不可外租" };
  if (p.incoming) return { ok: false, reason: "租入球员不能再次外租" };
  if (s.negotiation)
    return { ok: false, retry: true, reason: "请先挂起或结束当前前台谈判" };
  if (
    s.listing?.playerId === p.player_id ||
    (Array.isArray(s.listings) && s.listings.some((l) => l.playerId === p.player_id))
  )
    return { ok: false, retry: true, reason: "该球员正在出售谈判中" };
  if (!isWindowOpen(s))
    return { ok: false, retry: true, reason: "仅夏/冬窗开放" };
  // 确认外租邀约时仅排除正在处理的卡，其余关联待办仍须先结清。
  if (s.inboxEvents.some((e) => e !== offer && e.args.pid === p.player_id))
    return { ok: false, retry: true, reason: "请先处理这名球员的待办" };
  if (s.squad.length <= 4) return { ok: false, reason: "至少保留 4 名球员" };
  if (powerStage(s) >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT))
    return { ok: false, reason: "阶段2主帅否决" };
  return { ok: true };
}
function loanOutPlayer(s, playerId, offerOrSpec = null) {
  ensureStateV11(s);
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在一线队中。" };
  if (p.loan) return { ok: false, message: "该球员已在外租名单中。" };
  const isInboxEvent = !!(offerOrSpec && offerOrSpec.uid);
  const spec =
    offerOrSpec && !isInboxEvent && (offerOrSpec.clubId || offerOrSpec.club)
      ? offerOrSpec
      : null;
  const chk = canLoanOut(s, p, isInboxEvent ? offerOrSpec : null);
  if (!chk.ok) return { ok: false, message: `无法外租：${chk.reason}。` };
  const dest = spec?.club || loanDestination(s, playerId);
  const share =
    spec && typeof spec.share === "number" ? clamp(spec.share, 0, 1) : 0.5;
  // 外租不是离队：直接从一线队名单移出并挂统一 loan 字段，不写入 former / departed。
  const idx = s.squad.findIndex((x) => x.player_id === playerId);
  if (idx < 0) return { ok: false, message: "球员不在一线队中。" };
  s.squad.splice(idx, 1);
  p.loan = {
    club: dest,
    priority:
      spec?.priority != null
        ? !!spec.priority
        : (s.director.relations[dest] || 0) >= 20,
    share,
    start: absTurn(s),
    recallFee: p.age < 22 ? 0 : 1,
    appearances: 0,
    target: 2,
    results: [],
    valueAtLoan: p.market_value_m,
    abilityAtLoan: p.ability,
    ...(spec?.buyoutMode && spec?.buyoutPrice > 0
      ? {
          buyoutMode: spec.buyoutMode,
          buyoutPrice: round1(spec.buyoutPrice),
        }
      : {}),
  };
  s.loanedPlayers.push(p);
  pruneNegotiationsForPlayer(s, playerId);
  registerOutgoingLoan(s, p, s.clubId);
  remember(s, "外租至 " + dest, p, "阶段");
  const retainedWage = round1((p.wage_k || 0) * share);
  const buyoutNote = p.loan.buyoutMode
    ? `；含${p.loan.buyoutMode === "required" ? "强制" : "选择"}买断 €${p.loan.buyoutPrice}M`
    : "";
  addNews(
    s,
    "transfer",
    "外租练级",
    `${p.name} 外租至「${dest}」`,
    `仍承担 ${Math.round(share * 100)}% 周薪 €${retainedWage}K/周${buyoutNote}；租借期间按统一成长曲线结算并记录出场，可在「挂牌与租借」申请召回。`,
    "info",
  );
  return {
    ok: true,
    message: `${p.name} 已外租至${dest}（仍承担 ${Math.round(share * 100)}% 周薪 €${retainedWage}K/周${buyoutNote}）。`,
  };
}
function recallLoanPlayer(s, playerId) {
  if (s.gameOver) return { ok: false, message: "离任后不能召回球员" };
  ensureStateV11(s);
  const idx = s.loanedPlayers.findIndex((p) => p.player_id === playerId);
  if (idx < 0) return { ok: false, message: "该球员不在外租名单中。" };
  if (s.squad.length >= 30)
    return { ok: false, message: "一线队已满 30 人，请先腾出名额。" };
  const lp = s.loanedPlayers[idx];
  const loan = ensureLoanShape(s, lp);
  const emergency = s.squad.some(
    (p) => p.injuredRounds >= 2 && p.position === lp.position,
  );
  if (!loan || (!emergency && absTurn(s) <= loan.start))
    return { ok: false, message: "租期未满 1 个回合，暂时无法召回。" };
  const increase = round1((lp.wage_k || 0) * (1 - (loan.share ?? 0.5)));
  if (wageRoom(s) + 0.001 < increase)
    return {
      ok: false,
      message: `周薪预算还差 €${round1(increase - wageRoom(s))}K，无法召回。`,
    };
  const cost = loan.recallFee || 0;
  if (usableCash(s) < cost)
    return { ok: false, message: "召回需支付 €" + cost + "M" };
  if (cost) {
    s.cash = round1(s.cash - cost);
    recordLedger(s, "提前召回 " + lp.name, -cost);
  }
  const relations = s.director.relations;
  relations[loan.club] = (relations[loan.club] || 0) - 10;
  s.loanedPlayers.splice(idx, 1);
  const gain = round1(
    lp.market_value_m - (loan.valueAtLoan || lp.market_value_m),
  );
  endOutgoingLoan(s, lp);
  remember(s, "提前召回", lp, "阶段");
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

function tickLoans(s) {
  const returned = [];
  if (!Array.isArray(s.loanedPlayers) || !s.loanedPlayers.length)
    return returned;
  for (const lp of s.loanedPlayers.slice()) {
    ensureLoanShape(s, lp);
    // 与一线队/青训同一套 develop：受潜力与 profile.limit 约束，不再走 randf(1.2,3.4) 后门。
    if (lp.age <= 22 && lp.loan.appearances >= lp.loan.target) {
      const name = lp.loan.club;
      const rel = s.director.relations;
      rel[name] = (rel[name] || 0) + (s.career.director.skills.trade ? 30 : 20);
      addNews(
        s,
        "transfer",
        "卫星合作",
        name + " 保级成功",
        lp.name + " 获得稳定出场，双方建立优先合作",
        "good",
      );
    }
    develop(s, lp, false);
    lp.age += 1;
    lp.contract_years = Math.max(1, (lp.contract_years || 1) - 1);
    lp.market_value_m = calcMarketValue(lp);
    // 外租含买断条款结算：强制买断必触发；选择买断按出场与身价判定对方是否激活。
    const bm = lp.loan.buyoutMode;
    const bp = Number(lp.loan.buyoutPrice) || 0;
    const hostId = lp.loan.clubId;
    const hostClub = hostId ? worldClub(s, hostId) : null;
    const exerciseOpt =
      bm === "option" &&
      (lp.loan.appearances >= 4 || lp.market_value_m >= bp * 0.95) &&
      hostClub &&
      hostClub.cash >= bp * 0.6;
    if (bp > 0 && (bm === "required" || exerciseOpt)) {
      const idx = s.loanedPlayers.indexOf(lp);
      if (idx >= 0) s.loanedPlayers.splice(idx, 1);
      const buyerName = lp.loan.club || "接收俱乐部";
      endOutgoingLoan(s, lp);
      lp.destination = buyerName;
      const sellOnPct = Number(lp.sellOnPercent) || 0;
      const clawback = sellOnPct > 0 ? round1((bp * sellOnPct) / 100) : 0;
      const net = round1(bp - clawback);
      depart(s, lp, "外租买断至 " + buyerName);
      if (hostId && CLUB_BY_ID[hostId]) {
        const deal = marketDeal(
          s,
          lp,
          s.clubId,
          hostId,
          bp,
          Math.min(bp, hostClub?.cash ?? bp),
          lp.wage_k,
          3,
          lp.role_promise,
        );
        commitWorldDeal(s, deal);
      } else {
        outsideTransfer(s, lp, "sale", bp);
      }
      s.receivables.push({
        dueSeason: s.season + 1,
        amount: net,
        buyer: buyerName,
        playerName: lp.name,
        ffpCounted: false,
      });
      recordSigningSale(s, lp, net);
      addNews(
        s,
        "transfer",
        "外租买断",
        `${buyerName} 激活 ${lp.name} 买断条款（€${bp}M）`,
        `买断净收益 €${net}M 将计入新赛季账本${clawback > 0 ? `（已扣原东家二转分成 €${clawback}M）` : ""}。`,
        "good",
      );
      continue;
    }
    if (s.squad.length < 30) {
      const idx = s.loanedPlayers.indexOf(lp);
      if (idx >= 0) s.loanedPlayers.splice(idx, 1);
      endOutgoingLoan(s, lp);
      lp._loanReturned = true;
      s.squad.push(lp);
      returned.push(lp.name);
      remember(s, "外租期满，回归一线队", lp);
    } else {
      lp.loan.through = 0;
      remember(s, "外租期满但一线队已满 30 人，顺延留租一年", lp);
    }
  }
  return returned;
}
