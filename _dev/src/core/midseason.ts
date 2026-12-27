// 活动候选独立保存，签约和提拔仍由原青训中心执行。
function youthDay(s) {
  const types = ["本地太子", "玻璃天才", "态度刺头", "体系遗珠"];
  const roll = seasonRandom(s, "intake");
  s.director.intake = Array.from({ length: 3 }, () => {
    const p = NEWGEN.makeYouthProspect(s);
    p.age = Math.min(17, p.age);
    const tier = s.staff.youth.level + s.world.level;
    p.potential = clamp(p.potential + Math.floor(tier / 3), p.ability, 99);
    const intakeType = types[Math.floor(roll() * types.length)];
    p.traits.push(intakeType);
    Object.assign(p, { intakeType });
    profileOf(s, p);
    return p;
  });
}
function youthChoice(s, id: string, action: string) {
  const list = s.director.intake;
  const p = list?.find((x) => x.player_id === id);
  if (!p || s.round !== 9) return { ok: false, message: "该候选已处理" };
  // 成交有真实收入和离队记录，不走无偿放弃流程，也不占用常规青训名额。
  if (action === "sell") {
    if (s.gameOver) return { ok: false, message: "本局已结束" };
    const price = prospectSaleValue(p);
    p.departureDeal = true;
    depart(s, p, "青训出售 €" + price + "M");
    tourRevenue(s, price, "青训出售 " + p.name);
    recordLeagueSale(s, p, price);
    outsideTransfer(s, p, "sale", price);
    s.seasonStats.sold = round1(s.seasonStats.sold + price);
    s.director.intake = list.filter((x) => x !== p);
    return { ok: true, message: "出售 " + p.name + " · 收入 €" + price + "M" };
  }
  const index = academyList(s).length;
  s.world.batch.push(p);
  const result = academyAction(s, action, index);
  if (result.ok) s.director.intake = list.filter((x) => x !== p);
  else s.world.batch.pop();
  return result;
}

// 离队当日冻结成交净额，避免季末把售出球员按旧身价估算。
function recordSigningSale(
  s,
  p,
  netFee: number,
  kind: "sale" | "swap" = "sale",
) {
  // 互换折价只用于复盘估值。剧本及人才输出要求真实成交，回购不会抹去已完成的出售。
  if (kind === "sale" && netFee > 0) {
    const progress = s.scenarioProgress;
    if (progress?.highWages?.includes(p.player_id))
      progress.highWageSale = p.player_id;
    recordLeagueSale(s, p, netFee);
  }
  if (typeof settleTransferBetOnSale === "function") {
    settleTransferBetOnSale(s, p, netFee);
  }
  if (p.signedSeason !== s.season || p.origin !== "transfer") return;
  (s.director.exits ??= []).push(signingReview(s, p, netFee));
}

function annualSigningReviews(s) {
  const exits = s.director.exits || [];
  const sold = new Set(exits.map((entry) => entry.id ?? entry.name));
  const players = [
    ...s.squad,
    ...s.loanedPlayers,
    ...s.world.former.filter(
      (p) =>
        p.departed === s.season && !sold.has(p.player_id) && !sold.has(p.name),
    ),
  ];
  return players
    .filter((p) => p.signedSeason === s.season && p.origin === "transfer")
    .map((p) => signingReview(s, p))
    .concat(exits)
    .sort((a, b) => b.profit - a.profit);
}

function signingReview(s, p, netFee?: number) {
  const profit = round1(
    (netFee ?? p.market_value_m) - (p.cost || 0) - (p.paidBonuses || 0),
  );
  const stats =
    p.stats?.season === s.season ? p.stats : { games: 0, goals: 0, assists: 0 };
  const label =
    profit >= 25
      ? "年度神签"
      : stats.games >= 8 && p.wage_k >= 100 && !stats.goals && !stats.assists
        ? "高薪水货"
        : fitsSystem(p, s.coach?.tactic)
          ? "体系拼图"
          : "磨合阵痛";
  return {
    id: p.player_id,
    name: p.name,
    profit,
    label,
    ...stats,
    wage: p.wage_k,
    cost: p.cost || 0,
    value: p.market_value_m,
    soldFor: netFee,
    bonuses: p.paidBonuses || 0,
    loanClub: p.loan?.club,
  };
}

function contactBackup(s, id: string) {
  const c = coachMarket(s).find((c) => c.coach_id === id);
  if (!s.coach || !c || s.director.backup)
    return { ok: false, message: "无法继续接洽" };
  const ap = consumeAp(s, 1, 0);
  if (!ap.ok) return ap;
  s.director.backup = id;
  // 跨季市场会轮换，仅为没有静态资料的意向人选保存一份快照。
  if (!COACH_BY_ID[id]) s.director.intention = copy(c);
  if (s.espionage.moleRole && !s.espionage.caughtRole) {
    addDelayedFlag(s, "backup_coach_leak", 2, 0.85, {
      coach: s.coach.name,
      coachId: s.coach.coach_id,
    });
  }
  return { ok: true, message: c.name + " 愿意接手，已记录意向" };
}
