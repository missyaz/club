const incomingModes = {
  simple: "纯租借",
  option: "选择买断",
  required: "强制买断",
  games: "出场满 15 场买断",
  safe: "保级买断",
};
function loanTerms(s) {
  const neg = s.negotiation;
  const t = getTargetDef(s, neg.targetId);
  // 媒体折扣和 AI 估价已在谈判开始时锁定。
  const price = neg.lockedAskFee ?? effectiveAskingFee(s, t);
  return { price, fee: round1(price * 0.1), wage: t.desired_wage_k };
}

// 确认改租前不动原互换球员，所有方式在真正注册前核对同一市场记录。
function signIncoming(s, mode: string) {
  const neg = s.negotiation;
  if (
    !neg ||
    neg.mode !== "buy" ||
    !["club", "medical"].includes(neg.field) ||
    !Object.hasOwn(incomingModes, mode) ||
    !isWindowOpen(s) ||
    powerStage(s) >= 3 ||
    !isTargetAvailable(s, neg.targetId) ||
    neg.targetId === "mkt_05"
  )
    return { ok: false, message: "该目标不能租入" };
  if (neg.willingness?.loanOnly && mode !== "simple") {
    return {
      ok: false,
      message: "声望落差较大，该新星目前仅接受「纯租借」练级，暂不接受买断条款。",
    };
  }
  const { price, fee, wage } = loanTerms(s);
  const restriction = dealRestriction(s, fee);
  if (restriction) return { ok: false, message: restriction };
  if (s.squad.length >= 30 || usableCash(s) < fee || wageRoom(s) < wage)
    return { ok: false, message: "请检查名额、租借费和周薪空间" };
  // 医疗复查后改租只改合同，不再做第二次体检。
  if (!spendNegotiationTime(s, 30))
    return { ok: false, message: "改租超时，窗口已关闭" };
  const p = addSquadPlayerFromTarget(s, neg.targetId, {
    fee,
    wage,
    years: 1,
    role: "常规主力",
    hiddenInjury: neg.field === "medical",
  });
  if (!p) return { ok: false, message: "该目标不能租入" };
  p.incoming = {
    mode,
    price,
    season: s.season,
    exercise: false,
    medicalWarning: neg.field === "medical",
  };
  p.origin = "租入";
  s.cash = round1(s.cash - fee);
  s.ffpMargin = round1(s.ffpMargin - fee);
  s.seasonStats.bought = round1(s.seasonStats.bought + fee);
  recordLedger(s, "租入 " + p.name, -fee);
  s.negotiation = null;
  return { ok: true, message: p.name + " 租借至赛季结束" };
}

function closeIncoming(s, rank: number) {
  // rank 已包含财务扣分，按本赛季参赛队数判断保级，不受下季升降级影响。
  const stayedUp = rank <= safeLeagueRank(s.leagueTeams.length);
  for (const p of s.squad.slice()) {
    const loan = p.incoming;
    if (!loan) continue;
    const games = p.stats?.season === s.season ? p.stats.games : 0;
    const buy =
      loan.mode === "required" ||
      (loan.mode === "option" && loan.exercise) ||
      (loan.mode === "games" && games >= 15) ||
      (loan.mode === "safe" && stayedUp);
    if (!buy) {
      p.destination = p.source_club_name;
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

function completeBuyout(s, p, price: number) {
  // 体检后先租可退回。仍决定永久签下时才承担已知旧伤风险。
  if (p.incoming.medicalWarning)
    addDelayedFlag(s, "injury_bomb", 2, 0.8, {
      pid: p.player_id,
      playerName: p.name,
    });
  p.contract_years = 4;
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
      completeBuyout(s, player, price);
      player.signedSeason = s.season;
      player.age += s.season - arrivalSeason + 1;
      s.squad.push(player);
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
