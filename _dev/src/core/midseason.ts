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
  const index = academyList(s).length;
  s.world.batch.push(p);
  const result = academyAction(s, action === "sell" ? "drop" : action, index);
  if (!result.ok) {
    s.world.batch.pop();
    return result;
  }
  if (action === "sell") {
    const price = prospectSaleValue(p);
    tourRevenue(s, price, "青训出售 " + p.name);
    s.seasonStats.sold = round1(s.seasonStats.sold + price);
  }
  s.director.intake = list.filter((x) => x !== p);
  return result;
}

// 离队当日冻结成交净额，避免季末把售出球员按旧身价估算。
function recordSigningSale(s, p, netFee: number) {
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
  if (s.espionage.moleRole)
    addDelayedFlag(s, "backup_coach_leak", 2, 0.85, { coach: s.coach.name });
  return { ok: true, message: c.name + " 愿意接手，已记录意向" };
}
