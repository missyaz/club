const incomingModes = {
  simple: "纯租借",
  option: "选择买断",
  required: "强制买断",
  games: "出场满 15 场买断",
  safe: "保级买断",
};
const incomingTiers = {
  standard: {
    label: "标准租借",
    feeRate: 0.1,
    wageShare: 1,
    role: "常规主力",
    desc: "租借费 10% · 承担 100% 周薪",
  },
  cap_relief: {
    label: "省薪资帽档",
    feeRate: 0.15,
    wageShare: 0.6,
    role: "常规主力",
    desc: "租借费 15% · 母队补贴 40% 周薪",
  },
  develop: {
    label: "U23 练级零租费",
    feeRate: 0,
    wageShare: 0.5,
    role: "绝对核心",
    desc: "€0 租借费 · 仅担 50% 周薪 · 须保障出场（仅 U23 纯租借）",
  },
};
function loanTerms(s, tierOverride?: string) {
  const neg = s.negotiation;
  const t = getTargetDef(s, neg.targetId);
  // 媒体折扣和 AI 估价已在谈判开始时锁定。
  const price = neg.lockedAskFee ?? effectiveAskingFee(s, t);
  const rawTier = tierOverride || neg.loanTier || "standard";
  const tierKey =
    rawTier === "develop" && Number(t?.age || 30) <= 23
      ? "develop"
      : rawTier === "cap_relief"
        ? "cap_relief"
        : "standard";
  const tier = incomingTiers[tierKey];
  // 改租取消互换，原拟换出的球员仍在队。按租借周薪和全队有效条款重新计算。
  const wage = round1(t.desired_wage_k * tier.wageShare);
  const fee = round1(price * tier.feeRate);
  const wages = contractWages(s, wage);
  return {
    price,
    fee,
    wage,
    wages,
    tier: tierKey,
    tierLabel: tier.label,
    tierDesc: tier.desc,
    wageShare: tier.wageShare,
    role: tier.role,
    canDevelop: Number(t?.age || 30) <= 23,
  };
}

// 确认改租前不动原互换球员，所有方式在真正注册前核对同一市场记录。
function signIncoming(s, mode: string, tierOverride?: string) {
  const neg = s.negotiation;
  const target = neg ? getTargetDef(s, neg.targetId) : null;
  if (target && isLoanBlockedStar(target)) {
    return {
      ok: false,
      message: "世界超巨、洲际球星与欧战主力不开放外租引进，仅支持永久转会报价。",
    };
  }
  const sTier =
    target && typeof sellerProtectionTier === "function"
      ? sellerProtectionTier(s, target)
      : null;
  if (sTier && !sTier.allowLoan) {
    return {
      ok: false,
      message: `对方将 ${target.name} 视为【${sTier.label}】，拒绝外租，仅接受高额永久转会。`,
    };
  }
  if (
    !neg ||
    neg.mode !== "buy" ||
    !["club", "medical"].includes(neg.field) ||
    !Object.hasOwn(incomingModes, mode) ||
    !isWindowOpen(s) ||
    powerStage(s) >= 3 ||
    !isTargetAvailable(s, neg.targetId) ||
    !canLoanInTarget(target)
  )
    return { ok: false, message: "该目标不能租入" };
  if ((neg.willingness?.loanOnly || neg.sameWindowLoanOnly) && mode !== "simple") {
    return {
      ok: false,
      message: neg.sameWindowLoanOnly
        ? "该球员本转会窗已完成永久转会，同窗仅允许纯租借，禁止附加买断条款。"
        : "声望落差较大，该新星目前仅接受「纯租借」练级，暂不接受买断条款。",
    };
  }
  const reqTier = tierOverride || neg.loanTier || "standard";
  if (reqTier === "develop" && (mode !== "simple" || Number(target?.age || 30) > 23)) {
    return {
      ok: false,
      message: "「U23 练级零租费」仅适用于 23 岁以下球员的纯租借。",
    };
  }
  // 展示后可能已调整阵容，确认时须在耗时、注册和扣费之前再次核对。
  const { price, fee, wage, wages, tier, role } = loanTerms(s, reqTier);
  const restriction = dealRestriction(s, fee) || wages.block;
  if (restriction) return { ok: false, message: restriction };
  if (s.squad.length >= 30 || usableCash(s) < fee || wageRoom(s) < wages.change)
    return { ok: false, message: "请检查名额、租借费和周薪空间" };
  // 医疗复查后改租只改合同，不再做第二次体检。
  if (!spendNegotiationTime(s, 30))
    return { ok: false, message: "改租超时，窗口已关闭" };
  const p = addSquadPlayerFromTarget(s, neg.targetId, {
    fee,
    wage,
    years: 1,
    role,
    hiddenInjury: neg.field === "medical",
  });
  if (!p) return { ok: false, message: "该目标不能租入" };
  p.incoming = {
    mode,
    tier,
    price,
    season: s.season,
    exercise: false,
    medicalWarning: neg.field === "medical",
  };
  completeMarketArrival(s, p, getTargetDef(s, neg.targetId), fee);
  if (fee > 0) {
    s.cash = round1(s.cash - fee);
    s.ffpMargin = round1(s.ffpMargin - fee);
    s.seasonStats.bought = round1(s.seasonStats.bought + fee);
    recordLedger(s, "租入 " + p.name, -fee);
  }
  s.negotiation = null;
  pruneNegotiationsForPlayer(s, undefined, worldPersonKey(p));
  return {
    ok: true,
    message:
      p.name +
      ` 租借至赛季结束（${incomingTiers[tier].label} · 租费 €${fee}M · 周薪 €${wage}K）`,
  };
}

// 离任后按同一份合同结算。出场以租入球队的正式比赛为准，不带入母队场次。
function incomingTriggered(loan, games: number, stayedUp: boolean) {
  return (
    loan.mode === "required" ||
    (loan.mode === "option" && loan.exercise) ||
    (loan.mode === "games" && games >= 15) ||
    (loan.mode === "safe" && stayedUp)
  );
}

function loanGames(s, id: string, p, year = worldSeason(s)) {
  const person =
    footballWorld(s).heritage?.clubs[id]?.people[worldPersonKey(p)];
  const official =
    person?.year === year
      ? person.season[0] - (p.incoming.previousGames ?? 0)
      : 0;
  // 老档或只记录本队比赛的赛段仍有 stats，不能将同一场的两份记录相加。
  const local = p.stats?.season === p.incoming.season ? p.stats.games : 0;
  return Math.max(official, local);
}

function copyLoanHealth(from, to) {
  to.injuredRounds = from.injuredRounds;
  to.treatment = from.treatment;
  to.lastRecovery = from.lastRecovery;
}

function returnToLoanOwner(s, p) {
  const key = worldPersonKey(p);
  const loan = p.incoming;
  const id = loan.ownerId ?? worldBirthClub.get(key);
  if (!id) {
    footballWorld(s).owners[key] = "external";
    return;
  }
  footballWorld(s).owners[key] = id;
  if (loan.hosted) {
    const parent = loanOwnerPool(s, id).find((q) => worldPersonKey(q) === key);
    copyLoanHealth(p, parent);
    return;
  }
  // 母队在租期中被接任时，原合同可能已经移出可用阵容。归还时恢复原工资和身份。
  const original = worldRoster(s, id).find((q) => worldPersonKey(q) === key);
  if (original && !p.injuredRounds && !original.injuredRounds) return;
  const base =
    original ??
    CLUB_BY_ID[id].core_squad.find((q) => worldPersonKey(q) === key);
  const returned = {
    ...copy(base ?? p),
    ...loan.contract,
    worldKey: key,
    age: p.age,
    ability: p.ability,
  };
  copyLoanHealth(p, returned);
  delete returned.incoming;
  if (operationsActive(s, id)) {
    profileOf(s, returned);
    s.squad.push(returned);
  } else {
    const club = worldClub(s, id);
    club.arrivals = club.arrivals.filter((q) => worldPersonKey(q) !== key);
    club.arrivals.push(returned);
  }
}

function closeIncoming(s, rank: number) {
  // rank 已包含财务扣分，按本赛季参赛队数判断保级，不受下季升降级影响。
  const stayedUp = rank <= safeLeagueRank(s.leagueTeams.length);
  for (const p of s.squad.slice()) {
    const loan = p.incoming;
    if (!loan) continue;
    const games = loanGames(s, s.clubId, p);
    if (loan.tier === "develop" && games < 4 && p.source_club_name) {
      const rel = s.director.relations;
      rel[p.source_club_name] = (rel[p.source_club_name] || 0) - 15;
      addNews(
        s,
        "transfer",
        "练级违约",
        `${p.name} 租借出场不足（仅 ${games} 场）`,
        `${p.source_club_name} 对零租费练级承诺落空不满，俱乐部外交关系 −15。`,
        "warn",
      );
    }
    if (!incomingTriggered(loan, games, stayedUp)) {
      returnToLoanOwner(s, p);
      p.destination = p.source_club_name;
      delete p.incoming;
      removePlayer(s, p.player_id);
      continue;
    }
    const nextWindow = s.season + 1 + "-summer";
    // 到期条件成立不等于已经注册。下季净投入从零算，不能挪用本季卖人额度。
    if (
      s.director.ban === nextWindow ||
      (s.director.cap === nextWindow && loan.price > 0)
    ) {
      s.squad.splice(s.squad.indexOf(p), 1);
      (s.director.pendingBuyouts ??= []).push({
        player: p,
        price: loan.price,
        arrivalSeason: s.season + 1,
      });
      addNews(
        s,
        "transfer",
        "待注册",
        p.name + " 买断暂缓",
        "满足注册条件后再支付买断款。",
        "warn",
      );
      continue;
    }
    s.payables.push({
      label: "租借买断·" + p.name,
      amount: loan.price,
      ffpAmount: loan.price,
      source: "buyout",
      dueSeason: s.season + 1,
    });
    completeBuyout(s, p, loan.price);
  }
}

// 原队在年度工资账完成后支付买断款，世界成交账同时登记卖方、二转和转会纪录。
function finishArchivedBuyout(s, id: string, p, price: number) {
  const owner = p.incoming.ownerId;
  const club = worldClub(s, id);
  delete p.incoming;
  p.origin = "transfer";
  p.contract_years = 4;
  p.market_value_m = calcMarketValue(p);
  p.cost = price;
  if (owner) {
    const deal = marketDeal(
      s,
      p,
      owner,
      id,
      price,
      price,
      p.wage_k,
      4,
      p.role_promise,
    );
    commitWorldDeal(s, deal);
    // 总监若已转任原母队，世界交易只会自动记后台一侧。
    if (operationsActive(s, owner)) {
      if (s.round === 12) {
        s.receivables.push({
          playerName: p.name,
          amount: price,
          dueSeason: s.season,
          buyer: CLUB_BY_ID[id].display_name,
          ffpCounted: false,
        });
      } else {
        tourRevenue(s, price, "租借买断·" + p.name);
        s.seasonStats.sold = round1(s.seasonStats.sold + price);
      }
    }
  } else {
    // 自由市场虚构目标没有可记账的原俱乐部。
    club.cash = round1(club.cash - price);
    club.ffpMargin = round1(club.ffpMargin - price);
    club.arrivals.push(p);
    footballWorld(s).owners[worldPersonKey(p)] = id;
    recordClubTransfer(s, p, "", id, price);
  }
  if (club.cash < 0) {
    club.ffpMargin = round1(club.ffpMargin + club.cash);
    club.cash = 0;
  }
}

function closeArchivedLoans(s, catchUp = false) {
  const clubs = Object.entries<any>(s.career.director.clubs).filter(
    ([, prior]) =>
      prior.squad && (!catchUp || prior.seasonAtExit < worldSeason(s)),
  );
  for (const [id, prior] of clubs) {
    const incoming = prior.squad.filter(
      (p) => p.incoming && !p.incoming.hosted,
    );
    if (!incoming.length) continue;
    const year = catchUp ? prior.seasonAtExit : worldSeason(s);
    const result = footballWorld(s).heritage?.clubs[id]?.seasons[year];
    const league = result?.league ?? worldLeague(s, id);
    const rows = !catchUp && league ? domesticTable(s, league) : [];
    const rank = result?.rank ?? rows.find((r) => r.clubId === id)?.rank;
    const safe =
      rank && rank <= safeLeagueRank(openingDivisions[league].length);
    const club = worldClub(s, id);
    const next = worldSeason(s) + 1 + "-summer";
    for (const p of incoming) {
      const loan = p.incoming;
      prior.squad.splice(prior.squad.indexOf(p), 1);
      if (!incomingTriggered(loan, loanGames(s, id, p, year), safe)) {
        returnToLoanOwner(s, p);
      } else if (club.ban === next || (club.cap === next && loan.price > 0)) {
        (prior.pendingBuyouts ??= []).push({
          player: p,
          price: loan.price,
          arrivalSeason: prior.season + worldSeason(s) - prior.seasonAtExit + 1,
        });
      } else {
        finishArchivedBuyout(s, id, p, loan.price);
      }
    }
  }

  // 先腾出租入名额，再接回本队外租球员，与玩家侧 30 人上限保持一致。
  for (const [id, prior] of clubs) {
    // 青年队先按外租身份成长，再归还并判断是否超龄。
    advancePriorYouth(s, id, prior, worldSeason(s) + (catchUp ? 0 : 1));
    for (const p of prior.loanedPlayers.slice()) {
      if (worldRoster(s, id).length >= 30) {
        p.loan.through = 0;
        ageBackgroundSquad([p]);
        continue;
      }
      endOutgoingLoan(s, p, id);
      prior.loanedPlayers.splice(prior.loanedPlayers.indexOf(p), 1);
      prior.squad.push(p);
    }
  }
}

// 原队解禁后自主登记，原有买断约定不会因离任被免费执行或长期冻结。
function registerArchivedBuyouts(s) {
  const window = worldSeason(s) + (s.round <= 4 ? "-summer" : "-winter");
  for (const [id, prior] of Object.entries<any>(s.career.director.clubs)) {
    if (!prior.pendingBuyouts?.length) continue;
    const club = worldClub(s, id);
    if (club.ban === window) continue;
    const proceeds = club.transferWindow === window ? club.transferSurplus : 0;
    const season = prior.season + worldSeason(s) - prior.seasonAtExit;
    prior.pendingBuyouts = prior.pendingBuyouts.filter(
      ({ player, price, arrivalSeason }) => {
        const roster = worldRoster(s, id);
        if (
          arrivalSeason > season ||
          club.cash < price ||
          roster.length >= 30 ||
          (club.cap === window && price > proceeds) ||
          round1(backgroundWage(s, id, roster) + player.wage_k) > club.wageCap
        )
          return true;
        player.age += season - arrivalSeason + 1;
        finishArchivedBuyout(s, id, player, price);
        return false;
      },
    );
  }
}

function completeBuyout(s, p, price: number) {
  // 体检后先租可退回。仍决定永久签下时才承担已知旧伤风险。
  if (p.incoming.medicalWarning)
    addDelayedFlag(s, "injury_bomb", 2, 0.8, {
      pid: p.player_id,
      playerName: p.name,
    });
  noteBuyout(s, p, price);
  p.contract_years = 4;
  p.market_value_m = calcMarketValue(p);
  p.origin = "transfer";
  p.cost = price;
  delete p.incoming;
}

function registerPendingBuyouts(s) {
  const pending = s.director.pendingBuyouts;
  if (!pending?.length || s.gameOver) return;
  s.director.pendingBuyouts = pending.filter(
    ({ player, price, arrivalSeason }) => {
      if (
        arrivalSeason > s.season ||
        dealRestriction(s, price) ||
        s.squad.length >= 30 ||
        usableCash(s) < price ||
        wageRoom(s) < player.wage_k
      )
        return true;
      player.signedSeason = s.season;
      player.signedWindow = currentWindowKey(s);
      player.age += s.season - arrivalSeason + 1;
      s.squad.push(player);
      completeBuyout(s, player, price);
      markWindowTransferred(s, worldPersonKey(player));
      s.seasonStats.bought = round1(s.seasonStats.bought + price);
      tourRevenue(s, -price, "租借买断·" + player.name);
      addNews(
        s,
        "transfer",
        "买断完成",
        player.name + " 完成注册",
        "已支付买断费 €" + price + "M。",
        "good",
      );
      return false;
    },
  );
}

function settlePersonalTerms(s, rank: number) {
  for (const p of s.squad) {
    const terms = p.terms;
    if (!terms) continue;
    if (rank > 4 && terms.reduction) {
      p.wage_k = round1(p.wage_k * 0.8);
      terms.reduction = false;
    }
    if (terms.title && rank === 1) {
      payContractBonus(s, p, 6);
      terms.title = false;
    }
    if (
      p.role_promise === "绝对核心" &&
      terms.available >= 5 &&
      (p.stats?.season === s.season ? p.stats.games : 0) < terms.available * 0.6
    )
      addDelayedFlag(s, "unhappy_star", 2, 0.75, {
        pid: p.player_id,
        playerName: p.name,
      });
    terms.available = 0;
  }
}

function payContractBonus(s, p, amount: number) {
  s.cash = round1(s.cash - amount);
  s.ffpMargin = round1(s.ffpMargin - amount);
  p.paidBonuses = round1((p.paidBonuses || 0) + amount);
  recordLedger(s, p.name + " 条件奖金", -amount);
}

function transferClauses(s, key: string) {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const n = s.negotiation;
  if (
    !n ||
    n.mode !== "buy" ||
    !(
      n.field === "club"
        ? ["games", "title"]
        : n.field === "contract"
          ? ["extend", "reduction", "raise"]
          : []
    ).includes(key)
  )
    return { ok: false, message: "该阶段无法调整条款" };
  if (!spendNegotiationTime(s, 30))
    return { ok: false, message: "修改条款超时" };
  n[key] = !n[key];
  if (n.raise) n.releaseClause = true;
  return { ok: true };
}

function forceMedical(s) {
  const n = s.negotiation;
  if (n?.field !== "medical") return { ok: false, message: "体检尚未完成" };
  const result = finalizeSigning(s, n.fixedFee);
  if (result.ok)
    addDelayedFlag(s, "injury_bomb", 2, 0.8, {
      pid: n.targetId,
      playerName: getTargetDef(s, n.targetId).name,
    });
  return result;
}
