/* ============================================================
 * 足球总监模拟器 · FM 式转会谈判、续约与挂牌出售（自 engine.ts 拆出）
 * ============================================================ */
/* ============================================================
 * FM 式转会买卖 & 合同谈判（修复 #9 动态定位话术 & #10 模糊差距反馈）
 * ============================================================ */
function gapFeedback(actual, target) {
  const ratio = actual / Math.max(1, target);
  if (ratio < 0.78) return { tier: "far", label: "差距较大，对方毫无兴趣" };
  if (ratio < 0.93) return { tier: "mid", label: "还差一点诚意，可以继续拉扯" };
  return { tier: "close", label: "非常接近底线，再微调即可成交" };
}

// 只按买方当前联赛计算一次基础索薪，跨季升降时沿用球员原始周薪重新报价。
function marketWage(s, wage: number) {
  return s.league === "英超" ? round1(wage * (1 + EPL_WAGE_PREMIUM)) : wage;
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
      desiredWage: marketWage(s, t.desired_wage_k),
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
    if (p?.profile) {
      w *= 1 + (p.profile.money - 10 - p.profile.bond / 5) / 200;
      w /= careerPreference(s, p.profile.goal, s.clubId);
    }
    if (s.world.theme === "经纪人战争") w *= 1.08;
  }
  if (roleDelta > 0) w *= Math.max(0.62, 1 - 0.08 * roleDelta);
  else if (roleDelta < 0) w *= 1 + 0.13 * -roleDelta;
  // v2.4 观望带高声望球员索薪上浮；承诺「绝对核心」或「解约金跳板」可缓和心理溢价。
  if (neg.mode === "buy" && neg.willingness?.tier === "caution") {
    let mult = Number(neg.willingness.wageMult) || 1.18;
    if (neg.role === ROLES[0]) mult -= 0.05;
    if (neg.releaseClause) mult -= 0.04;
    w *= Math.max(1.06, mult);
  }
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
function swapCandidates(s) {
  if (!s || s.squad.length <= 4) return [];
  const stage = powerStage(s);
  return s.squad.filter(
    (p) =>
      !p.incoming &&
      !s.saleBlocked[p.player_id] &&
      !(stage >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT)) &&
      !(
        s.world &&
        s.world.contracts &&
        s.world.contracts.exclusive >= absTurn(s) &&
        s.world.contracts.target === p.player_id
      ) &&
      !s.inboxEvents.some((e) => e.args && e.args.pid === p.player_id),
  );
}
function swapPlayerValue(s, neg) {
  if (!neg || neg.mode !== "buy" || !neg.swapPlayerId) return 0;
  const p = findPlayer(s, neg.swapPlayerId);
  const t = getTargetDef(s, neg.targetId);
  if (!p || !t) return 0;
  const clauseWeight = t.player_id === "mkt_05" ? 0.25 : 1.0;
  return round1((p.market_value_m || 0) * 0.85 * clauseWeight);
}
function buyDownPayment(neg, feeOverride?: number) {
  const fee = round1(feeOverride == null ? neg.fixedFee || 0 : feeOverride);
  const yrs = neg && neg.mode === "buy" ? neg.installmentYears || 0 : 0;
  if (yrs === 2) return round1(fee * 0.55);
  if (yrs === 3) return round1(fee * 0.4);
  return fee;
}
function clubOfferValue(s, neg) {
  const t = getTargetDef(s, neg.targetId);
  if (!t) return 0;
  const clauseWeight = t.player_id === "mkt_05" ? 0.25 : 1.0;
  return round1(
    (neg.fixedFee || 0) +
      negBonusAmount(neg) * 0.65 * clauseWeight +
      ((neg.games ? 4 : 0) + (neg.title ? 6 : 0)) * 0.65 * clauseWeight +
      ((neg.sellOn || 0) / 100) * t.fair_value_m * 1.55 * clauseWeight +
      swapPlayerValue(s, neg),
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
  const swapPlayer =
    neg.mode === "buy" && neg.swapPlayerId
      ? findPlayer(s, neg.swapPlayerId)
      : null;
  const signer = neg.mode === "renew" ? findPlayer(s, neg.playerId) : null;
  const plan = contractWages(s, neg.wage, signer, swapPlayer);
  const wageProjection = wageOverInfo(s, totalWage(s) + plan.change);
  if (plan.limit) wageProjection.label = plan.limit;
  const downPayment = neg.mode === "buy" ? buyDownPayment(neg) : 0;
  const deferredTotal =
    neg.mode === "buy"
      ? round1(Math.max(0, (neg.fixedFee || 0) - downPayment))
      : 0;
  const swapClawback =
    swapPlayer && Number(swapPlayer.sellOnPercent) > 0
      ? round1(
          (round1((swapPlayer.market_value_m || 0) * 0.85) *
            Number(swapPlayer.sellOnPercent)) /
            100,
        )
      : 0;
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
    installmentYears: neg.mode === "buy" ? neg.installmentYears || 0 : 0,
    downPayment,
    deferredTotal,
    swapValue: neg.mode === "buy" ? swapPlayerValue(s, neg) : 0,
    swapClawback,
    swapCandidates: neg.mode === "buy" ? swapCandidates(s) : [],
    maxWage: Math.max(600, round1(base.desiredWage * 2.1)),
    agentFee: neg.commission || 0,
    totalCash:
      neg.mode === "buy"
        ? round1(
            downPayment +
              agencyFee(s, neg) +
              (neg.raise ? 2 : 0) +
              swapClawback,
          )
        : round1(neg.commission || 0),
    usable: usableCash(s),
    wageProjection,
    wageMatch: plan.detail,
    competition: t ? auctionSummary(s, t) : "",
    pressure: t ? pendingBidPressure(s, t) : undefined,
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
  const unavailable = dealRestriction(s, 0) || marketBlock(s, t);
  if (unavailable) return { ok: false, message: unavailable };
  if (targetReserved(s, t))
    return { ok: false, message: "该球员已签约或被预订" };
  if (rivalRefuses(s, t))
    return { ok: false, message: "双方关系破裂，对方拒绝交易" };
  if (m.blacklistWindow === currentWindowKey(s))
    return { ok: false, message: "对方本窗口已将你拉黑。" };
  if (s.audit) return { ok: false, message: "赛季审计期间无法签约。" };
  const will = transferWillingness(s, t);
  if (!will.allowed && !will.loanOnly) {
    return { ok: false, message: will.reason };
  }
  const usedMediaDisc = !!(s.mediaBuffs && s.mediaBuffs.buyDiscount > 0);
  const pricing = lockPrice(s, t, "buy");
  const ask = round1(effectiveAskingFee(s, t) * pricing.factor);
  if (usedMediaDisc) s.mediaBuffs.buyDiscount = 0; // 消耗一次媒体施压压价
  const initWage =
    will.tier === "caution"
      ? round1(marketWage(s, t.desired_wage_k) * will.wageMult)
      : marketWage(s, t.desired_wage_k);
  const baseQuote = will.loanOnly
    ? `${t.name} 经纪人表态：“目前暂不考虑永久转会，但若贵方愿提供出场锻炼，可点击「改为租借 → 纯租借」。”`
    : t.player_id === "mkt_05"
      ? `对方总监表态：“€${ask}M 违约金一口价，别拿分期和二转来试探。”`
      : `对方俱乐部开价 €${ask}M${usedMediaDisc ? "（舆论施压已压低 10%！）" : ""}。灵活搭配「浮动奖金」与「二转分成」可省下首付现金。${will.tier === "caution" ? "（提示：球员认为本队平台略低，个人索薪偏高且看重核心地位/解约金条款）" : ""}`;
  s.negotiation = {
    mode: "buy",
    targetId,
    field: "club",
    lockedAskFee: ask,
    pricing,
    willingness: {
      tier: will.tier,
      wageMult: will.wageMult,
      loanOnly: will.loanOnly,
      label: will.label,
      reason: will.reason,
    },
    usedMediaDisc,
    clubPatience: m.clubPatience,
    agentPatience: m.agentPatience,
    fixedFee: round1(ask * 0.72),
    installmentYears: 0,
    swapPlayerId: "",
    sellOn: 0,
    bonus: false,
    bonusAmount: 0,
    wage: initWage,
    years: 3,
    role: will.preferCore ? ROLES[0] : t.desired_role,
    releaseClause: false,
    commission: 0,
    lastGapTier: null,
    lastQuote: baseQuote,
  };
  openAuction(s, t);
  const competitors = auctionSummary(s, t);
  if (competitors) s.negotiation.lastQuote += " 已有竞争报价，请留意对手条件。";
  return { ok: true, message: "已开启 " + t.name + " 谈判。" + competitors };
}
function startRenewal(s, playerId) {
  if (s.negotiation || s.listing)
    return { ok: false, message: "请先结束当前谈判。" };
  if (s.gameOver) return { ok: false, message: "本局已结束。" };
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在阵中。" };
  const block = renewalBlock(s, p);
  if (block) return { ok: false, message: block };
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
  if (s.negotiation?.mode === "buy" && deadlineBlocked(s))
    return { ok: false, message: "截止日已暂停或结束" };
  if (!s.negotiation) return { ok: false, message: "无进行中谈判。" };
  // 先归一化草案，重复提交同一值不再次计时。
  const neg = { ...s.negotiation };
  const maxFee = Math.max(140, Math.ceil((neg.lockedAskFee || 90) * 1.35));
  if (field === "fixedFee" && neg.mode === "buy")
    neg.fixedFee = round1(clamp(Number(value) || 0, 0, maxFee));
  else if (field === "installmentYears" && neg.mode === "buy") {
    const yrs = [2, 3].includes(Number(value)) ? Number(value) : 0;
    if (yrs > 0 && neg.targetId === "mkt_05")
      return { ok: false, message: "违约金一口价不支持分期付款。" };
    neg.installmentYears = yrs;
  } else if (field === "swapPlayerId" && neg.mode === "buy") {
    const pid = String(value || "");
    if (!pid) neg.swapPlayerId = "";
    else if (swapCandidates(s).some((p) => p.player_id === pid))
      neg.swapPlayerId = pid;
    else return { ok: false, message: "该球员当前不可用于互换。" };
  } else if (field === "sellOn" && neg.mode === "buy")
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
  if (
    neg.mode === "buy" &&
    neg[field] !== s.negotiation[field] &&
    !spendNegotiationTime(s, 30)
  )
    return { ok: false, message: "修改报价超时" };
  Object.assign(s.negotiation, neg);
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
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const neg = s.negotiation;
  if (!neg || neg.mode !== "buy" || neg.field !== "club")
    return { ok: false, message: "不在转会费阶段。" };
  if (neg.willingness?.loanOnly)
    return {
      ok: false,
      message: "声望落差较大，该 U23 新星目前仅愿接受「纯租借」练级，请改用纯租借签约。",
    };
  const t = getTargetDef(s, neg.targetId);
  if (!isWindowOpen(s) || !isTargetAvailable(s, neg.targetId))
    return { ok: false, message: "该目标当前不可谈" };
  const ask = neg.lockedAskFee ?? effectiveAskingFee(s, t);
  const value = clubOfferValue(s, neg);
  // 兼容旧版已进入谈判、尚未触发普通竞价的存档。
  openAuction(s, t);
  if (value >= ask) {
    neg.field = "contract";
    neg.lastGapTier = null;
    neg.lastQuote = `${t.name} 经纪人步入会议室：“俱乐部转会费谈妥了，现在来聊聊我客户的个人合同吧。”`;
    const competitors = auctionSummary(s, t);
    if (competitors) neg.lastQuote += " 仍有竞争，球员将比较各家待遇。";
    const offer = pendingBidPressure(s, t);
    if (offer) offer.answer = "新报价已获接受，原报价不再处理";
    syncMarketFromNeg(s);
    return {
      ok: true,
      message: "俱乐部接受报价！进入球员与经纪人合同博弈。" + competitors,
    };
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
    noteRefusedBid(s, t, neg, value);
    return { ok: false, message: neg.lastQuote };
  }
  neg.lastQuote = `对方拒绝了报价：${gf.label}。可调整固定转会费、勾选浮动奖金或二转分成。`;
  noteRefusedBid(s, t, neg, value);
  return { ok: false, message: `报价被拒（${gf.label}），耐心 −${drop}。` };
}
function finalizeSigning(s, feeOverride?: number) {
  const neg = s.negotiation;
  if (!neg || neg.mode !== "buy") return { ok: false, message: "无买人谈判。" };
  const t = getTargetDef(s, neg.targetId);
  const m = s.market[neg.targetId];
  if (!t || !m || m.signed || m.gone)
    return { ok: false, message: "目标已不可签。" };
  const swapPid = neg.swapPlayerId || "";
  const swapP = swapPid ? findPlayer(s, swapPid) : null;
  if (swapPid) {
    if (!swapP) return { ok: false, message: "互换球员已不在阵中。" };
    if (!swapCandidates(s).some((p) => p.player_id === swapPid))
      return {
        ok: false,
        message: "该球员当前不可用于互换（已锁定或主帅嫡系）。",
      };
  }
  if (!swapP && s.squad.length >= 30)
    return { ok: false, message: "一线队已满 30 人。" };
  const fee = round1(feeOverride == null ? neg.fixedFee : feeOverride),
    down = buyDownPayment(neg, fee),
    deferred = round1(Math.max(0, fee - down)),
    agentFee = agencyFee(s, neg) + (neg.raise ? 2 : 0),
    swapRawVal = swapP ? round1((swapP.market_value_m || 0) * 0.85) : 0,
    swapClawback =
      swapP && Number(swapP.sellOnPercent) > 0
        ? round1((swapRawVal * Number(swapP.sellOnPercent)) / 100)
        : 0;
  if (usableCash(s) + 0.001 < down + agentFee + swapClawback)
    return {
      ok: false,
      message: `可用现金不足 €${round1(down + agentFee + swapClawback)}M。`,
    };
  // 体检复核可跨操作，确认强签或压价时重新按实时工资判断。
  const restriction =
    dealRestriction(s, fee) ||
    contractWages(s, neg.wage, null, swapP).block;
  if (restriction) return { ok: false, message: restriction };
  // 体检、买方现金及交换资格全部通过后，才允许竞争者成交。
  const purchase = preparePurchase(s, t, neg, fee, down, swapP);
  if (purchase.block) return { ok: false, message: purchase.block };
  const pinnedId = coachPinnedTargetId(s);
  // 最终注册可能因同一 UID 已被其他交易锁定而失败。成功前不做互换或记账。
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
  if (!p) return { ok: false, message: "目标已不可签。" };
  Object.assign(p, {
    cost: fee + agentFee + swapRawVal,
    terms: {
      games: neg.games,
      title: neg.title,
      extend: neg.extend,
      reduction: neg.reduction,
      available: 0,
    },
  });
  if (neg.raise) {
    p.releaseClause = true;
    p.releasePrice = round1(ensureReleasePrice(p) * 1.5);
  }
  if (deferred > 0 && s.career.director.skills.finance)
    tourRevenue(s, round1(deferred * 0.03), "分期成本减免");
  ensurePayables(s);
  let swapOwnerNote = "";
  if (swapP) {
    if (purchase.deal) {
      const swap = marketDeal(
        s,
        swapP,
        s.clubId,
        purchase.deal.from,
        0,
        0,
        swapP.wage_k,
        swapP.contract_years,
        swapP.role_promise,
      );
      commitWorldDeal(s, swap);
    } else {
      outsideTransfer(s, swapP, "sale", 0);
    }
    swapP.destination = `球员互换·${t.name}`;
    removePlayer(s, swapP.player_id);
    if (swapClawback > 0) {
      s.cash = round1(s.cash - swapClawback);
      s.ffpMargin = round1(s.ffpMargin - swapClawback);
      recordLedger(s, "原东家二转分成（互换）", -swapClawback);
    }
    if (s.coach) {
      if (swapP.role_promise === "绝对核心")
        s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
      else if (swapP.role_promise === "常规主力")
        s.coach.relation = clamp(s.coach.relation - 3, 0, 100);
    }
    if (swapP.role_promise === "绝对核心")
      s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
    recordSigningSale(s, swapP, round1(swapRawVal - swapClawback), "swap");
    swapOwnerNote = ownerSaleHook(s, swapP, swapRawVal);
    if (isBelovedPlayer(swapP)) shiftFanMood(s, -1, `互换送走 ${swapP.name}`);
  }
  s.cash = round1(s.cash - down - agentFee);
  s.ffpMargin = round1(s.ffpMargin - down);
  s.seasonStats.bought = round1((s.seasonStats.bought || 0) + fee);
  recordLedger(s, `签入 ${t.name}`, -round1(down + agentFee));
  if (deferred > 0.05) {
    if (neg.installmentYears === 2) {
      s.payables.push({
        dueSeason: s.season + 1,
        amount: deferred,
        ffpAmount: deferred,
        source: "installment",
        label: `引援分期·${t.name}`,
      });
    } else if (neg.installmentYears === 3) {
      const [p1, p2] = futureTransferFees(deferred, neg.installmentYears);
      s.payables.push(
        {
          dueSeason: s.season + 1,
          amount: p1,
          ffpAmount: p1,
          source: "installment",
          label: `引援分期·${t.name} (1/2)`,
        },
        {
          dueSeason: s.season + 2,
          amount: p2,
          ffpAmount: p2,
          source: "installment",
          label: `引援分期·${t.name} (2/2)`,
        },
      );
    }
  }
  completePurchase(s, purchase.deal, p, fee);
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
  const ownerNote = [ownerSigningHook(s, p, neg.years), swapOwnerNote]
    .filter(Boolean)
    .join("；");
  recordFanRoast(s, p, fee);
  const wgAfter = wageOverInfo(s);
  const wgNote =
    wgAfter.tier > 0
      ? `；${wgAfter.label}（签约后周薪 €${wgAfter.total}K / 薪资帽 €${wgAfter.cap}K）`
      : "";
  const dealExtra = [
    deferred > 0.05
      ? `首付 €${down}M，余 €${deferred}M 分${neg.installmentYears}年付`
      : "",
    swapP ? `互换送出 ${swapP.name}` : "",
  ]
    .filter(Boolean)
    .join("，");
  addNews(
    s,
    "transfer",
    "重磅官宣",
    `签下 ${p.name}（€${fee}M${swapP ? ` + ${swapP.name}` : ""}）`,
    `${p.age}岁 ${p.position}，周薪 €${p.wage_k}K / ${p.contract_years}年，定位「${p.role_promise}」${dealExtra ? `（${dealExtra}）` : ""}${ownerNote ? `；${ownerNote}` : ""}${wgNote}。`,
    "good",
  );
  syncDominion(s);
  checkFailures(s);
  return {
    ok: true,
    message: `签约达成！${p.name} 正式加盟（现付 −€${round1(down + agentFee + swapClawback)}M${dealExtra ? `，${dealExtra}` : ""}）。${ownerNote ? `${ownerNote}。` : ""}${wgAfter.tier > 0 ? `${wgAfter.label}，签约后周薪 €${wgAfter.total}K / 薪资帽 €${wgAfter.cap}K。` : ""}`,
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
  const block = renewalBlock(s, p);
  if (block) return { ok: false, message: block };
  const restriction = contractWages(s, neg.wage, p).block;
  if (restriction) return { ok: false, message: restriction };
  s.cash = round1(s.cash - agentFee);
  if (agentFee > 0) recordLedger(s, `续约佣金·${p.name}`, -agentFee);
  p.wage_k = neg.wage;
  s.world.renewed = true;
  remember(s, "续约 " + neg.years + " 年", p);
  p.contract_years = neg.years;
  p.role_promise = neg.role;
  wageWave(s, p, oldWage);
  if (p.exitRequest?.reasons.pay && neg.wage > oldWage) {
    delete p.exitRequest.reasons.pay;
    if (!Object.keys(p.exitRequest.reasons).length) closePlayerRequest(s, p);
  }
  const goal = p.profile?.goal;
  if (goal?.kind === "stay" && goal.club === s.clubId && !goal.done) {
    goal.done = worldTurn(s);
    remember(s, "续约留队，兑现长期效力的心愿", p, "生涯");
  }
  p.releaseClause = !!neg.releaseClause;
  if (p.releaseClause) ensureReleasePrice(p);
  else delete p.releasePrice;
  if (s.playerRenewalDiscount) delete s.playerRenewalDiscount[p.player_id];
  if (s.coach) s.coach.relation = clamp(s.coach.relation + 2, 0, 100);
  s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
  s.negotiation = null;
  const ownerNote = ownerRenewalHook(s, p, neg.years);
  const wgAfter = wageOverInfo(s);
  const wgNote =
    wgAfter.tier > 0
      ? `；${wgAfter.label}（续约后周薪 €${wgAfter.total}K / 薪资帽 €${wgAfter.cap}K）`
      : "";
  addNews(
    s,
    "transfer",
    "续约完成",
    `${p.name} 续约 ${neg.years} 年`,
    `周薪由 €${oldWage}K 调整为 €${p.wage_k}K，定位「${p.role_promise}」${ownerNote ? `；${ownerNote}` : ""}${wgNote}。`,
    "good",
  );
  return {
    ok: true,
    message: `${p.name} 续约完成：周薪 €${p.wage_k}K，合同 ${neg.years} 年。${ownerNote ? `${ownerNote}。` : ""}${wgAfter.tier > 0 ? `注意：续约后周薪 €${wgAfter.total}K 超帽 ${(wgAfter.ratio * 100).toFixed(1)}%。` : ""}`,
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
  if (s.negotiation?.mode === "buy" && deadlineBlocked(s))
    return { ok: false, message: "截止日已暂停或结束" };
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
        if (p) p.renewAfter = worldTurn(s) + 1;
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
    const swapP = neg.swapPlayerId ? findPlayer(s, neg.swapPlayerId) : null;
    // 先抵扣换出球员工资，超帽时保留体检时间和当前报价。
    const restriction = contractWages(s, neg.wage, null, swapP).block;
    if (restriction) return { ok: false, message: restriction };
    const swapRawVal = swapP ? round1((swapP.market_value_m || 0) * 0.85) : 0;
    const swapClawback =
      swapP && Number(swapP.sellOnPercent) > 0
        ? round1((swapRawVal * Number(swapP.sellOnPercent)) / 100)
        : 0;
    const needed = round1(
      buyDownPayment(neg) +
        agencyFee(s, neg) +
        (neg.raise ? 2 : 0) +
        swapClawback,
    );
    if (!swapP && s.squad.length >= 30)
      return { ok: false, message: "一线队已满 30 人。" };
    if (usableCash(s) + 0.001 < needed)
      return {
        ok: false,
        message: `可用现金不足 €${needed}M。`,
      };
    if (!isTargetAvailable(s, neg.targetId))
      return { ok: false, message: "目标已不可签" };
    if (!spendNegotiationTime(s, 60))
      return { ok: false, message: "体检超时，本次交易取消" };
    if (t.hidden_injury_risk && s.staff.medical.level >= 2) {
      neg.field = "medical";
      neg.lastQuote = `医疗主管 ${s.staff.medical.name} 紧急闯入：“核磁发现 ${t.name} 膝盖有陈旧性撕裂隐患！建议压价 30% 或立刻中止！”`;
      syncMarketFromNeg(s);
      return {
        ok: true,
        message: "医疗组要求复核本次签约。",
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
  const fee = round1(neg.fixedFee * 0.7);
  if (!spendNegotiationTime(s, 30))
    return { ok: false, message: "重新报价超时" };
  // 复查压价与强签是互斥处置，只有强签排入旧伤复发事件。
  const r = finalizeSigning(s, fee);
  if (r.ok) r.message = `借体检旧伤压价 30%（€${fee}M）成交！`;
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
  if (neg.mode === "buy") {
    syncMarketFromNeg(s);
    const auction = activeAuction(
      s,
      marketPerson(getTargetDef(s, neg.targetId)),
    );
    if (auction) auction.exited = true;
  }
  s.negotiation = null;
  return { ok: true, message: "已退出谈判桌。" };
}

/* ---------- 挂牌出售（叠加媒体造势 +15% Buff） ---------- */
function formatOfferDesc(o) {
  if (o.kind === "cash") return `一次性现金买断 €${o.total}M，立刻入账。`;
  if (o.kind === "structured") {
    const rest = round1(o.total - o.immediate);
    return `总价 €${o.total}M：现付 €${o.immediate}M + 下季尾款 €${rest}M（需球员同意）。`;
  }
  if (o.resaleShare)
    return `首付 €${o.immediate}M，未来优先回购或按实际成交分成 ${Math.round(o.resaleShare * 100)}%`;
  return `现金首付 €${o.immediate}M，第三方成交后收取 30% 二转分成。`;
}
function startListing(s, playerId) {
  if (!isWindowOpen(s))
    return { ok: false, message: "仅转会窗开放期间可挂牌出售。" };
  if (s.negotiation || s.listing)
    return { ok: false, message: "请先结束当前谈判。" };
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在阵中。" };
  if (p.incoming) return { ok: false, message: "租入球员不能出售" };
  // D-01：解约金条款统一由 p.releasePrice 兑现；旧存档/仅标记条款的球员在此补齐。
  ensureReleasePrice(p);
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
      (s.career.director.skills.trade ? 1.1 : 1) *
      (1 + hype) *
      (s.world.theme === "金元入侵" ? 1.1 : 1),
  );
  for (const q of s.world.promises)
    if (q.id === personKey(p) && q.status === "进行中") q.offer = true;
  const cashFee = round1(val * randf(0.88, 1.02));
  const structTotal = round1(val * randf(1.12, 1.28)),
    structImm = round1(structTotal * 0.55);
  // 报价和询价共用真实俱乐部名称，并按球员名气匹配对应声望层级，公开抬价才会影响下一次往来。
  const rawBuyers = listingBuyers(s, p, Math.max(cashFee, structImm));
  const clubByName = new Map(CLUBS_DB.clubs.map((c) => [c.display_name, c]));
  let buyers = rawBuyers;
  if (rawBuyers.length) {
    for (const tol of [0, 600, 1400]) {
      const hit = rawBuyers.filter((name) => {
        const club = clubByName.get(name);
        return club && clubMatchesPlayerPrestige(club, p, tol);
      });
      if (hit.length >= Math.min(2, rawBuyers.length)) {
        buyers = hit;
        break;
      }
    }
  }
  const dream = p.profile?.goal;
  const dreamName =
    dream?.kind === "dream" && !dream.done
      ? CLUB_BY_ID[dream.club]?.display_name
      : null;
  const preferred = !!(dreamName && rawBuyers.includes(dreamName));
  const buyerA = preferred
    ? dreamName
    : buyers.length
      ? pickOne(buyers)
      : "海外买家";
  const others = buyers.filter((b) => b !== buyerA);
  const buyerB = others.length ? pickOne(others) : "海外分期买家";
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
    const resale = others.filter((b) => b !== buyerB);
    const buyerC = resale.length ? pickOne(resale) : "海外培养俱乐部";
    const lowFee = round1(val * 0.76),
      futureSellOn = round1(Math.max(8, val * 0.42));
    offers.push({
      id: "sellon",
      kind: "sellon",
      buyer: buyerC,
      total: lowFee,
      immediate: lowFee,
      futureSellOn,
      resaleShare:
        p.origin === "youth"
          ? s.career.director.skills.trade
            ? 0.35
            : 0.3
          : undefined,
      chance: 1,
      label:
        p.origin === "youth"
          ? "优先回购或按实际成交分成"
          : "降价换 30% 二转分成",
    });
  }
  const need = s.director.domino;
  if (
    need?.round === s.round &&
    need.position === p.position &&
    need.fund >= val * 1.25
  ) {
    const price = round1(val * 1.25);
    offers.push({
      id: "domino",
      kind: "cash",
      buyer: need.buyer,
      total: price,
      immediate: price,
      chance: 1,
      label: "急购溢价 +25%",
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
  // 普通报价可复用，临时补位报价按本轮缺口即时决定。
  const standard = (pricing.offers ??= offers.filter((o) => o.id !== "domino"));
  const current = [
    ...standard.filter((o) => o.id !== "domino"),
    ...offers.filter((o) => o.id === "domino"),
  ];
  s.listing = {
    playerId,
    playerName: p.name,
    value: val,
    pricing,
    hypeApplied: hype > 0,
    raised: false,
    offers: copy(current),
  };
  return {
    ok: true,
    message: `已挂牌 ${p.name}，收到 ${offers.length} 份报价${hype > 0 ? "（媒体造势已加成 +15%！）" : ""}。`,
  };
}
function raiseListing(s) {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const l = s.listing;
  if (!l) return { ok: false, message: "无挂牌报价。" };
  if (l.raised) return { ok: false, message: "本轮已抬过价。" };
  if (!spendNegotiationTime(s, 30)) return { ok: false, message: "抬价超时" };
  l.raised = true;
  for (const buyer of new Set<string>(l.offers.map((o) => o.buyer))) {
    const rel = s.director.relations;
    rel[buyer] = (rel[buyer] || 0) - 10;
  }
  const prob = [0, 0.38, 0.65, 0.88][s.staff.cfo.level] || 0.38;
  if (rng() < prob) {
    for (const o of l.offers) {
      if (o.id === "release" || o.id === "domino") continue;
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
// 出售预览和实际到账共用同一分成口径。分期只影响当期现金。
function saleAmounts(p, total: number, immediate: number) {
  const share =
    p.sellOnPercent > 0 ? round1((total * p.sellOnPercent) / 100) : 0;
  return {
    share,
    net: round1(immediate - share),
    ffp: round1(total - share),
  };
}

function acceptListing(s, offerId) {
  if (!isWindowOpen(s)) return { ok: false, message: "当前不在可交易窗口" };
  const l = s.listing;
  if (!l) return { ok: false, message: "无有效报价。" };
  const o = l.offers.find((x) => x.id === offerId);
  if (!o) return { ok: false, message: "报价已失效。" };
  const need = offerId === "domino" ? s.director.domino : null;
  // 旧档没有独立预算表时沿用实际补位资金。失效报价在球员离队前终止。
  const funds = need && (s.director.budgets?.[need.clubId] ?? need.fund);
  if (
    offerId === "domino" &&
    (need?.buyer !== o.buyer || need.round !== s.round || !(funds >= o.total))
  )
    return { ok: false, message: "补位报价已失效或买方资金不足" };
  const p = findPlayer(s, l.playerId);
  if (!p) {
    s.listing = null;
    return { ok: false, message: "球员已离队。" };
  }
  const deal = listingDeal(s, p, o);
  const buyerBlock = deal && worldDealBlock(s, deal);
  if (buyerBlock) return { ok: false, message: buyerBlock };
  if (
    o.kind === "structured" &&
    l.acceptedByPlayer !== offerId &&
    (l.refusal?.offer === offerId || rng() >= o.chance)
  ) {
    const reason = ["salary", "city", "pressure"][
      Math.floor(stableUnitHash(p.player_id) * 3)
    ];
    l.refusal = { offer: offerId, reason };
    return { ok: false, message: p.name + " 拒绝转会，请协调意愿或换下家" };
  }
  const rest = round1(o.total - o.immediate);
  p.destination = o.buyer;
  removePlayer(s, l.playerId);
  if (deal) {
    fulfillPlayerGoal(s, p, deal.to);
    commitWorldDeal(s, deal);
  } else {
    outsideTransfer(s, p, "sale", o.total);
  }
  s.listing = null;
  s.cash = round1(s.cash + o.immediate);
  s.ffpMargin = round1(s.ffpMargin + o.total);
  s.seasonStats.sold = round1((s.seasonStats.sold || 0) + o.total);
  recordLedger(s, `出售 ${p.name}`, o.immediate);
  // D-01：买入时承诺的二次转会分成，按成交总价从现金与 FFP 中扣回。
  const {
    share: clawback,
    net: netCash,
    ffp: netFfp,
  } = saleAmounts(p, o.total, o.immediate);
  if (clawback > 0) {
    s.cash = round1(s.cash - clawback);
    s.ffpMargin = round1(s.ffpMargin - clawback);
    recordLedger(s, "原东家二转分成", -clawback);
  }
  recordSigningSale(s, p, netFfp);
  if (rest > 0.05)
    s.receivables.push({
      dueSeason: s.season + 1,
      amount: rest,
      buyer: o.buyer,
      playerName: p.name,
      ffpCounted: true,
    });
  if (need) {
    if (need.clubId) {
      const budgets = (s.director.budgets ??= {});
      budgets[need.clubId] = round1(funds - o.total);
    }
    s.director.domino = null;
  }
  // 只记录二转条款。待第三方成交后按成交价结算，不产生预估应收。
  if (o.futureSellOn) {
    p.resale = {
      price: round1(o.total * 1.1),
      share: o.resaleShare ?? 0.3,
    };
    if (deal) {
      const sim = footballWorld(s);
      (sim.shares ??= {})[deal.key] = {
        payer: deal.to,
        owner: s.clubId,
        share: p.resale.share,
        name: p.name,
      };
    }
  }
  registerPendingBuyouts(s);
  if (s.coach) {
    if (p.role_promise === "绝对核心")
      s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
    else if (p.role_promise === "常规主力")
      s.coach.relation = clamp(s.coach.relation - 3, 0, 100);
  }
  if (p.role_promise === "绝对核心")
    s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
  if (isBelovedPlayer(p)) shiftFanMood(s, -1, `出售标志球员 ${p.name}`);
  const ownerNote = ownerSaleHook(s, p, netFfp);
  addNews(
    s,
    "transfer",
    "球员转出",
    `${p.name} 转会 ${o.buyer}`,
    `${o.label}：现收入 €${netCash}M，FFP +€${netFfp}M${clawback > 0 ? `（已扣原东家二转分成 €${clawback}M）` : ""}${ownerNote ? `；${ownerNote}` : ""}。`,
    "neutral",
  );
  syncDominion(s);
  checkFailures(s);
  return {
    ok: true,
    message: `${p.name} 售出！现金 +€${netCash}M，FFP +€${netFfp}M${clawback > 0 ? `（原东家二转分成 −€${clawback}M）` : ""}。${ownerNote ? `${ownerNote}。` : ""}`,
  };
}
function cancelListing(s) {
  // 挂牌界面整体撤回时，按真实收到的最高报价记录拒售原因。
  if (s.listing?.offers.length && isWindowOpen(s)) {
    const best = s.listing.offers.slice().sort((a, b) => b.total - a.total)[0];
    return refuseBid(s, best.id);
  }
  s.listing = null;
  return { ok: true, message: "已撤回挂牌。" };
}
