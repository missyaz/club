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
    delete p.loanClub;
    delete p.loanSeason;
    delete p.loanRound;
    delete p.valueAtLoan;
    delete p.abilityAtLoan;
  }
  for (const p of s.world?.youth || []) ensureLoanShape(s, p);
}

/* ---------- 外租练级池（挂牌与租借子页） ---------- */
// 预览与签约共用球员资格和确定性目的地。
function loanCandidate(p) {
  return p.age <= 25 || ["未来之星", "轮换奇兵"].includes(p.role_promise);
}
function loanDestination(s, playerId): string {
  const clubs = CLUBS_DB.clubs.filter(
    (c) => c.club_id !== s.clubId && c.reputation < 7000,
  );
  const partner = clubs.find((c) => s.director.relations[c.display_name] >= 20);
  if (partner) return partner.display_name;
  const index = Math.floor(
    stableUnitHash(playerId + "|" + s.season) * clubs.length,
  );
  return clubs[index].display_name;
}
function canLoanOut(s, p, offer = null) {
  if (!s || !p || s.gameOver || s.audit)
    return { ok: false, reason: "当前阶段不可外租" };
  if (p.incoming) return { ok: false, reason: "租入球员不能再次外租" };
  if (s.listing || s.negotiation)
    return { ok: false, retry: true, reason: "请先结束当前谈判或挂牌" };
  if (!isWindowOpen(s))
    return { ok: false, retry: true, reason: "仅夏/冬窗开放" };
  // 确认外租邀约时仅排除正在处理的卡，其余关联待办仍须先结清。
  if (s.inboxEvents.some((e) => e !== offer && e.args.pid === p.player_id))
    return { ok: false, retry: true, reason: "请先处理这名球员的待办" };
  if (s.squad.length <= 4) return { ok: false, reason: "至少保留 4 名球员" };
  if (powerStage(s) >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT))
    return { ok: false, reason: "阶段2主帅否决" };
  if (!loanCandidate(p)) return { ok: false, reason: "仅25岁以下或替补可外租" };
  return { ok: true };
}
function loanOutPlayer(s, playerId, offer = null) {
  ensureStateV11(s);
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在一线队中。" };
  if (p.loan) return { ok: false, message: "该球员已在外租名单中。" };
  const chk = canLoanOut(s, p, offer);
  if (!chk.ok) return { ok: false, message: `无法外租：${chk.reason}。` };
  const dest = loanDestination(s, playerId);
  const share = 0.5;
  // 外租不是离队：直接从一线队名单移出并挂统一 loan 字段，不写入 former / departed。
  const idx = s.squad.findIndex((x) => x.player_id === playerId);
  if (idx < 0) return { ok: false, message: "球员不在一线队中。" };
  s.squad.splice(idx, 1);
  p.loan = {
    club: dest,
    priority: (s.director.relations[dest] || 0) >= 20,
    share,
    start: absTurn(s),
    recallFee: p.age < 22 ? 0 : 1,
    appearances: 0,
    target: 2,
    results: [],
    valueAtLoan: p.market_value_m,
    abilityAtLoan: p.ability,
  };
  s.loanedPlayers.push(p);
  remember(s, "外租至 " + dest, p, "阶段");
  const retainedWage = round1((p.wage_k || 0) * share);
  addNews(
    s,
    "transfer",
    "外租练级",
    `${p.name} 外租至「${dest}」`,
    `仍承担 ${Math.round(share * 100)}% 周薪 €${retainedWage}K/周；租借期间按统一成长曲线结算并记录出场，可在「挂牌与租借」申请召回。`,
    "info",
  );
  return {
    ok: true,
    message: `${p.name} 已外租至${dest}（仍承担 ${Math.round(share * 100)}% 周薪 €${retainedWage}K/周）。`,
  };
}
function recallLoanPlayer(s, playerId) {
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
  delete lp.loan;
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
    lp.injuredRounds = 0;
    lp.market_value_m = calcMarketValue(lp);
    if (s.squad.length < 30) {
      const idx = s.loanedPlayers.indexOf(lp);
      if (idx >= 0) s.loanedPlayers.splice(idx, 1);
      delete lp.loan;
      lp._loanReturned = true;
      s.squad.push(lp);
      returned.push(lp.name);
      remember(s, "外租期满，回归一线队", lp);
    } else {
      remember(s, "外租期满但一线队已满 30 人，顺延留租一年", lp);
    }
  }
  return returned;
}
