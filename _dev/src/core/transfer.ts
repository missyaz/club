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
    fair: calcMarketValue(p),
    probeDiscount: disc,
  };
}
/* ---------- 合同薪酬 3 档结构与队内薪资梯度锚定（模拟经营转会规格） ---------- */
const PAY_STRUCTURE_TIERS = {
  standard: {
    id: "standard" as const,
    label: "稳健标准",
    wageMult: 1,
    demandMult: 1,
    bonusM: 0,
    desc: "100% 固定周薪，无额外赛季达标奖金",
  },
  incentive: {
    id: "incentive" as const,
    label: "绩效激励",
    wageMult: 0.82,
    demandMult: 0.88,
    bonusM: 2.5,
    desc: "82% 固定周薪降占帽，达成前四/夺冠时兑现浮动奖金",
  },
  heavy: {
    id: "heavy" as const,
    label: "核心重金",
    wageMult: 1.15,
    demandMult: 1,
    bonusM: 0,
    desc: "一键提高 15% 固定周薪促成签约，注意队内薪资梯度锚定风险",
  },
};

function wageStructureAnchorInfo(s, newWage: number, excludePlayer?: any) {
  const wages = (s?.squad || [])
    .filter((p) => !excludePlayer || p.player_id !== excludePlayer.player_id)
    .map((p) => Number(p.wage_k) || 0)
    .filter((w) => w > 0)
    .sort((a, b) => b - a);
  const top3 = wages.slice(0, 3);
  const top3AvgWage = top3.length
    ? round1(top3.reduce((a, b) => a + b, 0) / top3.length)
    : 0;
  const threshold = round1(top3AvgWage * 1.25);
  const ratio = top3AvgWage > 0 ? round1(newWage / top3AvgWage) : 1;
  const broken = top3AvgWage > 0 && newWage > threshold;
  const surchargePct = broken
    ? clamp(Math.round((ratio - 1.25) * 40 + 10), 10, 20)
    : 0;
  return {
    broken,
    top3AvgWage,
    threshold,
    ratio,
    surchargePct,
    warning: broken
      ? `打破队内薪资梯度（€${round1(newWage)}K > 队内前3均薪 €${top3AvgWage}K × 1.25）：未来 2 季核心续约索薪基准将上浮 ${surchargePct}%！`
      : "",
  };
}

function recordWageAnchorIfBroken(s, p, newWage: number, excludePlayer?: any) {
  const info = wageStructureAnchorInfo(s, newWage, excludePlayer);
  if (!info.broken) return info;
  ensureDirector(s);
  s.director.wageAnchor = {
    untilSeason: (s.season || 1) + 2,
    playerName: p.name,
    thresholdWage: round1(newWage),
    minAbility: Math.max(60, (Number(p.ability) || 75) - 3),
    surchargePct: info.surchargePct,
  };
  addNews(
    s,
    "finance",
    "薪资梯度警报",
    `${p.name} 新合同打破队内薪资结构`,
    info.warning,
    "warn",
  );
  return info;
}

function baseContractWage(s, neg) {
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
    // 队内薪资结构锚定效应：曾砸出打破前 3 均薪 1.25× 的高薪合同后，核心续约索薪基准上浮 10%–20%。
    const anchor = s.director?.wageAnchor;
    if (
      anchor &&
      (s.season || 1) <= anchor.untilSeason &&
      p &&
      ((p.ability || 65) >= (anchor.minAbility || 70) ||
        p.role_promise === "绝对核心")
    ) {
      w *= 1 + (Number(anchor.surchargePct) || 12) / 100;
    }
  }
  if (roleDelta > 0) w *= Math.max(0.62, 1 - 0.08 * roleDelta);
  else if (roleDelta < 0) w *= 1 + 0.13 * -roleDelta;
  // v2.4 观望带高声望球员索薪上浮；承诺「绝对核心」或「解约金跳板」可缓和心理溢价。
  if (neg.mode === "buy" && neg.willingness?.tier === "caution") {
    let mult = Number(neg.willingness.wageMult) || 1.18;
    if (neg.role === ROLES[0]) mult -= 0.05;
    if (neg.releaseClause) mult -= neg.releaseClauseTier === "stepping_stone" ? 0.08 : 0.04;
    w *= Math.max(1.04, mult);
  }
  const years = neg.years || 3;
  w *= 1 + 0.05 * Math.max(0, 3 - years) - 0.015 * Math.max(0, years - 3);
  if (neg.releaseClause) {
    const tier = neg.releaseClauseTier || "standard";
    w *= 1 - releaseTerms[tier].discount / 100;
  } else {
    w *= 1.04;
  }
  // 薪酬结构 3 档：绩效激励降低固定周薪底线（但对重利或 30+ 球员折让收敛，且达标季末须兑现 €2.5M 奖金）。
  const payMeta =
    PAY_STRUCTURE_TIERS[neg.payStructure as keyof typeof PAY_STRUCTURE_TIERS] ||
    PAY_STRUCTURE_TIERS.standard;
  if (payMeta.id === "incentive") {
    const pRef =
      neg.mode === "renew"
        ? findPlayer(s, neg.playerId)
        : getTargetDef(s, neg.targetId);
    const riskAverse =
      (pRef?.profile?.money || 10) >= 15 || (Number(pRef?.age) || 25) >= 30;
    w *= riskAverse ? 0.95 : payMeta.demandMult;
  } else {
    w *= payMeta.demandMult;
  }
  w *= 1 - Math.min(0.22, 0.03 * (neg.commission || 0));
  return round1(Math.max(5, w));
}

function wageBreakdown(s, neg) {
  const base = baseContractWage(s, neg);
  const renew = neg.mode === "renew";
  const p = renew ? findPlayer(s, neg.playerId) : getTargetDef(s, neg.targetId);
  const streak = s.career.sim?.heritage?.clubs[s.clubId]?.streaks?.[0]?.count ?? 0;
  // 续约情怀取最强一项，先计上季荣誉，再对溢价后周薪折让。
  const academy = p?.academyClub === s.clubId || p?.origin === "youth";
  const loyal = p?.profile?.bond >= 12 || s.lockerRoom >= 85;
  const discount = !renew ? 0 : academy ? 6 : streak >= 2 ? 5 : loyal ? 3 : 0;
  const careerPremium = renew && playerHonorEffects(s, p).sought ? 6 : 0;
  const honor = round1(base * Math.max(p?.honorPct ?? 0, careerPremium) / 100);
  const loyalty = round1((base + honor) * discount / 100);
  const raw = round1(base + honor - loyalty);
  // 以 €0.1K 为精度向区间内部取整，避免四舍五入越过 ±10%。
  const units = Math.round(base * 10);
  const final = clamp(raw, Math.ceil(units * 9 / 10) / 10, Math.floor(units * 11 / 10) / 10);
  const cap = final === raw ? "" : `（净调整限幅 ${round1(final - raw)}K）`;
  return {
    base, honor, loyalty, final,
    text: `基础周薪 €${base}K + 荣誉溢价 €${honor}K − 情怀折让 €${loyalty}K${cap} = 最终期望 €${final}K`,
  };
}

function demandedWage(s, neg) {
  return wageBreakdown(s, neg).final;
}

function renewalEstimate(s, p) {
  const neg = s.negotiation;
  if (neg?.mode === "renew" && neg.playerId === p.player_id) {
    return wageBreakdown(s, neg).text;
  }
  return "续约测算（3年，现定位） · " + wageBreakdown(s, {
    mode: "renew", playerId: p.player_id, role: p.role_promise,
    years: 3, releaseClause: !!p.releaseClause, commission: 0,
  }).text;
}

// 态度条和提交共用判定，不让低定位或激励结构在索薪之外重复扣耐心。
function contractDecision(s, neg, base) {
  const { final: need, loyalty } = wageBreakdown(s, neg);
  const wage = neg.wage || 0;
  const gap = `还差 €${round1(need - wage)}K/周`;
  if (wage >= need) {
    return {
      need, accepted: true, grace: false, tier: "met",
      face: "😄", label: "满足预期 · 随时落笔", cls: "emerald" as const,
      pct: 96, hint: "个人条款已达标，可以提交。",
    };
  }
  if (wage >= need * 0.95) {
    const commission = clamp(need * 0.015, 0.2, 1.5);
    const role = ROLES.indexOf(neg.role);
    const starter = role >= 0 && role <= 1 && role <= ROLES.indexOf(base.desiredRole);
    const t = neg.mode === "buy" ? getTargetDef(s, neg.targetId) : null;
    const seller = t && !t.isFreeAgent && currentSeller(s, t);
    const rep = seller ? worldReputation(s, seller) : effectivePlayerRenown(t);
    const draw = t && effectiveClubRep(s) - rep >= 600;
    const accepted = !!(neg.commission >= commission || starter || neg.releaseClause || draw || loyalty);
    const grace = !accepted && !neg.softGraceUsed;
    const action = `佣金提到 €${Math.ceil(commission * 10) / 10}M 或加入解约金即可。`;
    return {
      need, accepted, grace, tier: "close", cls: "teal" as const, pct: 76,
      face: "🙂", label: accepted ? "非常接近底线 · 可签约" : "非常接近底线 · 可谈",
      hint: accepted ? "附加条件已弥补薪差，可以提交。" :
        `${gap}。${action}${grace ? "本次宽限，不扣耐心。" : "再提交将扣 1 点耐心。"}`,
    };
  }
  const mid = wage >= need * 0.88;
  return {
    need, accepted: false, grace: false, tier: mid ? "mid" : "far",
    face: mid ? "🤨" : "😤", label: mid ? "还差一点诚意 · 需拉锯" : "差距较大 · 诚意不足",
    cls: mid ? "amber" as const : "rose" as const, pct: mid ? 48 : 22,
    hint: `${gap}，提交将扣 1 点耐心。`,
  };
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
      !isSameWindowTransferred(s, p) &&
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
// 卖方对互换球员的真实需求评估：对位急需 95% / 常规 80% / 位置冗余或高薪老将 55%（无具体卖方时默认 85%）。
function swapFitInfo(s, p, t) {
  if (!p || !t)
    return {
      allowed: false,
      rate: 0,
      value: 0,
      rawValue: 0,
      label: "无",
      reason: "",
    };
  const clauseWeight = isReleaseClauseTarget(t) ? 0.25 : 1.0;
  const sellerId = currentSeller(s, t);
  let rate = 0.85;
  let label = "常规折抵 85%";
  if (sellerId && CLUB_BY_ID[sellerId]) {
    const sellerDef = CLUB_BY_ID[sellerId];
    const sellerRep = Number(
      worldReputation(s, sellerId) || sellerDef.reputation || 6000,
    );
    const pRenown = effectivePlayerRenown(p);
    // 超巨或高名气当打主力不愿作为添头被强塞给声望落差过大的俱乐部
    if (
      pRenown > sellerRep + 1800 &&
      p.age < 32 &&
      p.role_promise === "绝对核心"
    ) {
      return {
        allowed: false,
        rate: 0,
        value: 0,
        rawValue: 0,
        label: "球员拒赴对方",
        reason: `${p.name} 不愿作为互换添头前往 ${sellerDef.display_name}`,
      };
    }
    const sellerClub = worldClub(s, sellerId);
    const sellerRoster = worldRoster(s, sellerId);
    const samePosCount = sellerRoster.filter(
      (x) => x.position === p.position && !x.injuredRounds,
    ).length;
    if ((sellerClub?.need === p.position || samePosCount <= 2) && p.age <= 28) {
      rate = 0.95;
      label = "卖方急需对位 · 折抵 95%";
    } else if (samePosCount >= 5 || (p.age >= 31 && p.wage_k >= 120)) {
      rate = 0.55;
      label = "位置冗余/高薪老将 · 折抵 55%";
    } else {
      rate = 0.8;
      label = "常规对位 · 折抵 80%";
    }
  }
  // 按当前身价折抵，保留国际大赛或球员事件已计入的当季涨跌。
  const rawValue = round1(p.market_value_m * rate);
  const value = round1(rawValue * clauseWeight);
  return { allowed: true, rate, value, rawValue, label, reason: "" };
}
function swapPlayerValue(s, neg) {
  if (!neg || neg.mode !== "buy" || !neg.swapPlayerId) return 0;
  const p = findPlayer(s, neg.swapPlayerId);
  const t = getTargetDef(s, neg.targetId);
  if (!p || !t) return 0;
  return swapFitInfo(s, p, t).value;
}
function buyDownPayment(neg, feeOverride?: number) {
  const fee = round1(feeOverride == null ? neg.fixedFee || 0 : feeOverride);
  const yrs = neg && neg.mode === "buy" ? neg.installmentYears || 0 : 0;
  if (yrs === 2) return round1(fee * 0.55);
  if (yrs === 3) return round1(fee * 0.4);
  return fee;
}
// 分期付款总价倍率：全款 1.00×（最低总价），2年分期 +8%（精算分期天赋 +4%），3年分期 +16%（精算分期 +8%）
function installmentSurchargeMult(yrs: number, s?: any) {
  const half = s && typeof hasPerk === "function" && hasPerk(s, "fin_installment");
  if (yrs === 2) return half ? 1.04 : 1.08;
  if (yrs === 3) return half ? 1.08 : 1.16;
  return 1;
}
// 卖方对报价的现款折算系数：分期付款因延迟回款被折现（等价于买方必须多付总价）；极度缺钱卖方对全款额外认可 +6%。
function installmentOfferFactor(s, neg) {
  if (!neg || neg.mode !== "buy") return 1;
  const yrs = neg.installmentYears || 0;
  if (yrs === 2) return 1 / installmentSurchargeMult(2, s);
  if (yrs === 3) return 1 / installmentSurchargeMult(3, s);
  const t = getTargetDef(s, neg.targetId);
  const sellerId = t ? currentSeller(s, t) : null;
  if (sellerId && CLUB_BY_ID[sellerId] && worldClub(s, sellerId).cash < 8)
    return 1.06;
  return 1;
}
function clubOfferValue(s, neg) {
  const t = getTargetDef(s, neg.targetId);
  if (!t) return 0;
  const clauseWeight = isReleaseClauseTarget(t) ? 0.25 : 1.0;
  const payFactor = installmentOfferFactor(s, neg);
  return round1(
    (neg.fixedFee || 0) * payFactor +
      negBonusAmount(neg) * 0.65 * clauseWeight +
      ((neg.games ? 4 : 0) + (neg.title ? 6 : 0)) * 0.65 * clauseWeight +
      ((neg.sellOn || 0) / 100) * t.fair_value_m * 1.55 * clauseWeight +
      swapPlayerValue(s, neg),
  );
}

/* ---------- 多组并行谈判队列（s.negotiations + s.listings） ---------- */
const MAX_PARALLEL_NEGOTIATIONS = 6;
const MAX_PARALLEL_LISTINGS = 4;

function negKey(neg) {
  if (!neg) return "";
  return neg.mode === "buy" ? "buy:" + neg.targetId : "renew:" + neg.playerId;
}
function ensureNegQueue(s): any[] {
  if (!Array.isArray(s.negotiations)) s.negotiations = [];
  return s.negotiations;
}
function ensureListingQueue(s): any[] {
  if (!Array.isArray(s.listings)) s.listings = [];
  return s.listings;
}
function isNegAlive(s, neg): boolean {
  if (!neg) return false;
  if (["club_failed", "contract_failed"].includes(neg.field)) return false;
  if (neg.mode === "buy") {
    const t = getTargetDef(s, neg.targetId);
    const m = s.market?.[neg.targetId];
    if (!t || !m || m.signed || m.gone) return false;
    if (!t.isFreeAgent && !isWindowOpen(s)) return false;
    return true;
  }
  return !!findPlayer(s, neg.playerId);
}
function parkActiveNegotiation(s) {
  const neg = s.negotiation;
  if (!neg) return;
  if (neg.mode === "buy") syncMarketFromNeg(s);
  if (isNegAlive(s, neg)) {
    const q = ensureNegQueue(s);
    const key = negKey(neg);
    const idx = q.findIndex((x) => negKey(x) === key);
    if (idx >= 0) q.splice(idx, 1);
    q.unshift(neg);
  }
  s.negotiation = null;
}
function suspendNegotiation(s) {
  const neg = s.negotiation;
  if (!neg) return { ok: false, message: "当前无进行中谈判。" };
  if (!isNegAlive(s, neg)) {
    return cancelNegotiation(s);
  }
  parkActiveNegotiation(s);
  return {
    ok: true,
    message: "已挂起谈判并保留当前进度，可同时洽谈其他目标或随时切回。",
  };
}
function resumeNegotiation(s, key: string) {
  if (s.negotiation && negKey(s.negotiation) === key) {
    return { ok: true, message: "已在当前谈判中。" };
  }
  const q = ensureNegQueue(s);
  const idx = q.findIndex((x) => negKey(x) === key);
  if (idx < 0) return { ok: false, message: "该谈判已结束或不存在。" };
  const target = q.splice(idx, 1)[0];
  if (!isNegAlive(s, target)) {
    return { ok: false, message: "该谈判目标已成交或失效，已自动清理。" };
  }
  if (s.negotiation) parkActiveNegotiation(s);
  s.negotiation = target;
  if (target.mode === "buy") restoreNegotiationAuction(s);
  const base = contractBase(s, target);
  return {
    ok: true,
    message: `已切回 ${base ? base.name : "目标"} 的谈判桌。`,
  };
}
function abandonParkedNegotiation(s, key: string) {
  if (s.negotiation && negKey(s.negotiation) === key) {
    return cancelNegotiation(s);
  }
  const q = ensureNegQueue(s);
  const idx = q.findIndex((x) => negKey(x) === key);
  if (idx < 0) return { ok: false, message: "该谈判不存在。" };
  const neg = q.splice(idx, 1)[0];
  if (neg.mode === "buy") {
    const t = getTargetDef(s, neg.targetId);
    const m = s.market?.[neg.targetId];
    if (m) {
      m.clubPatience = clamp(neg.clubPatience, 0, 3);
      m.agentPatience = clamp(neg.agentPatience, 0, 3);
    }
    const auction = t ? activeAuction(s, marketPerson(t)) : null;
    if (auction) auction.exited = true;
  }
  return { ok: true, message: "已放弃该组谈判。" };
}
function pruneNegotiationsForPlayer(s, playerId?: string, worldKey?: string) {
  const cleanSwap = (neg) => {
    if (playerId && neg?.mode === "buy" && neg.swapPlayerId === playerId) {
      neg.swapPlayerId = "";
    }
  };
  cleanSwap(s.negotiation);
  if (Array.isArray(s.negotiations)) {
    s.negotiations = s.negotiations.filter((neg) => {
      if (playerId && neg.mode === "renew" && neg.playerId === playerId)
        return false;
      if (worldKey && neg.mode === "buy") {
        const t = getTargetDef(s, neg.targetId);
        if (t && marketPerson(t) === worldKey) return false;
      }
      cleanSwap(neg);
      return isNegAlive(s, neg);
    });
  }
  if (playerId && Array.isArray(s.listings)) {
    s.listings = s.listings.filter((l) => l.playerId !== playerId);
  }
  if (
    playerId &&
    s.listing?.playerId === playerId &&
    !findPlayer(s, playerId)
  ) {
    s.listing = null;
  }
}
function negStageSummary(neg) {
  if (neg.field === "last_call") return "反截胡";
  if (neg.field === "medical") return "体检复核";
  if (neg.mode === "renew")
    return neg.contractCounter ? "续约·已还价" : "续约谈判";
  if (neg.field === "contract")
    return neg.contractCounter ? "合同·已还价" : "阶段二·合同";
  if (neg.dealTab === "loan") return "租借方案";
  return neg.clubCounter ? "转会费·已还价" : "阶段一·转会费";
}
function allActiveNegotiations(s) {
  const out: any[] = [];
  const seen = new Set<string>();
  const push = (neg, active: boolean) => {
    if (!neg) return;
    const key = negKey(neg);
    if (seen.has(key)) return;
    if (!active && !isNegAlive(s, neg)) return;
    const base = contractBase(s, neg);
    if (!base) return;
    seen.add(key);
    out.push({
      key,
      active,
      neg,
      mode: neg.mode,
      targetId: neg.targetId || null,
      playerId: neg.playerId || null,
      name: base.name,
      position: base.position,
      age: base.age,
      field: neg.field,
      stageLabel: negStageSummary(neg),
      hasCounter: !!(
        neg.clubCounter ||
        neg.contractCounter ||
        neg.field === "last_call"
      ),
    });
  };
  if (s.negotiation) push(s.negotiation, true);
  if (Array.isArray(s.negotiations)) {
    s.negotiations = s.negotiations.filter((neg) => {
      if (!isNegAlive(s, neg)) return false;
      const key = negKey(neg);
      if (seen.has(key)) return false;
      push(neg, false);
      return true;
    });
  }
  return out;
}
function parkActiveListing(s) {
  const l = s.listing;
  if (!l) return;
  if (findPlayer(s, l.playerId) && (l.offers || []).some((o) => !o.withdrawn)) {
    const q = ensureListingQueue(s);
    const idx = q.findIndex((x) => x.playerId === l.playerId);
    if (idx >= 0) q.splice(idx, 1);
    q.unshift(l);
  }
  s.listing = null;
}
function resumeListing(s, playerId: string) {
  if (s.listing?.playerId === playerId)
    return { ok: true, message: "已在当前出售谈判中。" };
  const q = ensureListingQueue(s);
  const idx = q.findIndex((x) => x.playerId === playerId);
  if (idx < 0) return { ok: false, message: "该出售谈判已结束。" };
  const found = q.splice(idx, 1)[0];
  if (!findPlayer(s, found.playerId))
    return { ok: false, message: "该球员已离队。" };
  if (s.listing) parkActiveListing(s);
  s.listing = found;
  return { ok: true, message: `已切换至 ${found.playerName} 的出售谈判桌。` };
}
function allActiveListings(s) {
  const out: any[] = [];
  const seen = new Set<string>();
  if (s.listing && findPlayer(s, s.listing.playerId)) {
    seen.add(s.listing.playerId);
    out.push({ active: true, listing: s.listing });
  }
  if (Array.isArray(s.listings)) {
    s.listings = s.listings.filter((l) => {
      if (!l || seen.has(l.playerId) || !findPlayer(s, l.playerId))
        return false;
      seen.add(l.playerId);
      out.push({ active: false, listing: l });
      return true;
    });
  }
  return out;
}
// 前置问询（不扣 AP / 不扣耐心）：摸清卖方立场、合同处境与经纪人薪资/定位区间。
function inquireTarget(s, targetId: string) {
  const t = getTargetDef(s, targetId);
  if (!t) return null;
  const ask = effectiveAskingFee(s, t);
  const will = transferWillingness(s, t);
  const baseWage = marketWage(s, t.desired_wage_k || t.wage_k || 20);
  const mult = will.tier === "caution" ? will.wageMult : 1;
  const wageLo = round1(Math.max(5, baseWage * mult * 0.92));
  const wageHi = round1(Math.max(wageLo + 2, baseWage * mult * 1.12));
  let stance = "正常议价";
  if (t.isFreeAgent) stance = "自由身（零转会费）";
  else if (isReleaseClauseTarget(t)) stance = "违约金一口价（拒分期）";
  else if (
    t.marketCategory === "listed" ||
    (s.round === 8 && isWinterClearanceTarget(t))
  )
    stance = "挂牌急售（可压价）";
  else if (t.marketCategory === "loan") stance = "开放外租（可纯租/选买）";
  else if (t.desired_role === "绝对核心") stance = "核心主力（要价强硬）";
  const sellerId = currentSeller(s, t);
  const sellerCash =
    sellerId && CLUB_BY_ID[sellerId] ? worldClub(s, sellerId).cash : null;
  return {
    stance,
    contractYears: t.contract_years ?? null,
    pricingLabel: contractPricingLabel(s, t),
    ask,
    will,
    wageLo,
    wageHi,
    desiredRole: will.preferCore ? ROLES[0] : t.desired_role || "常规主力",
    prefersCash: sellerCash != null && sellerCash < 8,
    compare: compareWithSquad(s, t),
  };
}
function negotiationView(s) {
  const neg = s.negotiation;
  if (!neg) return null;
  const base = contractBase(s, neg);
  if (!base) return { neg, broken: true };
  const t = neg.mode === "buy" ? getTargetDef(s, neg.targetId) : null;
  const maxFixedFee =
    neg.mode === "buy"
      ? Math.max(160, Math.ceil((base.askingFee || 90) * 1.65))
      : 140;
  const swapPlayer =
    neg.mode === "buy" && neg.swapPlayerId
      ? findPlayer(s, neg.swapPlayerId)
      : null;
  const swapFit = swapPlayer && t ? swapFitInfo(s, swapPlayer, t) : null;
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
    swapPlayer && swapFit && Number(swapPlayer.sellOnPercent) > 0
      ? round1((swapFit.rawValue * Number(swapPlayer.sellOnPercent)) / 100)
      : 0;
  const instYears = neg.mode === "buy" ? neg.installmentYears || 0 : 0;
  const instMult = installmentSurchargeMult(instYears);
  const instFactor = neg.mode === "buy" ? installmentOfferFactor(s, neg) : 1;
  const clubVal = neg.mode === "buy" ? clubOfferValue(s, neg) : 0;
  const fixedCashEquiv =
    neg.mode === "buy" ? round1((neg.fixedFee || 0) * instFactor) : 0;
  const extrasValue =
    neg.mode === "buy" ? round1(Math.max(0, clubVal - fixedCashEquiv)) : 0;
  const cashBaseFee =
    neg.mode === "buy"
      ? neg.baseCashFee != null &&
        Math.abs(round1(neg.baseCashFee * instMult) - (neg.fixedFee || 0)) <=
          0.2
        ? round1(neg.baseCashFee)
        : round1((neg.fixedFee || 0) / instMult)
      : 0;
  const fullCashPrice = cashBaseFee;
  const twoYearPrice = round1(cashBaseFee * installmentSurchargeMult(2, s));
  const threeYearPrice = round1(cashBaseFee * installmentSurchargeMult(3, s));
  const installmentExtra =
    neg.mode === "buy" && instYears > 0
      ? round1(Math.max(0, (neg.fixedFee || 0) - cashBaseFee))
      : 0;
  const sTierView =
    neg.mode === "buy" && t ? sellerProtectionTier(s, t) : null;
  const canLoan =
    neg.mode === "buy" &&
    canLoanInTarget(t) &&
    (!sTierView || sTierView.allowLoan);
  const dealTab =
    canLoan &&
    (neg.dealTab === "loan" ||
      neg.willingness?.loanOnly ||
      neg.sameWindowLoanOnly)
      ? "loan"
      : "buy";
  return {
    neg,
    base,
    requiredWage: demandedWage(s, neg),
    clubValue: clubVal,
    fixedCashEquiv,
    extrasValue,
    askingFee: neg.mode === "buy" ? base.askingFee : 0,
    maxFixedFee,
    reserveRange:
      neg.mode === "buy" && t && !t.isFreeAgent
        ? reservePriceRange(s, t, base.askingFee)
        : null,
    bonusAmount: negBonusAmount(neg),
    installmentYears: instYears,
    installmentFactor: instFactor,
    installmentMult: instMult,
    cashBaseFee,
    fullCashPrice,
    twoYearPrice,
    threeYearPrice,
    installmentExtra,
    downPayment,
    deferredTotal,
    swapValue: neg.mode === "buy" ? swapPlayerValue(s, neg) : 0,
    swapFit,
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
    competition: t && !t.isFreeAgent ? auctionSummary(s, t) : "",
    pressure: t && !t.isFreeAgent ? pendingBidPressure(s, t) : undefined,
    inquiry: t ? inquireTarget(s, neg.targetId) : null,
    isReleaseClause: isReleaseClauseTarget(t),
    isFreeAgent: !!t?.isFreeAgent,
    canLoan,
    dealTab,
    hiddenInjury:
      neg.mode === "buy" &&
      !!t &&
      !!t.hidden_injury_risk &&
      (s.staff.medical.level >= 2 || (typeof hasPerk === "function" && hasPerk(s, "trade_hawk"))),
  };
}

// 谈判桌对手微表情与态度仪（P1-3）
function negotiationMood(s): {
  face: string;
  label: string;
  cls: "emerald" | "royal" | "amber" | "rose" | "teal";
  pct: number;
  hint: string;
} | null {
  const neg = s?.negotiation;
  if (!neg) return null;
  const v = negotiationView(s);
  if (!v) return null;
  if (neg.field === "club") {
    const rg = v.reserveRange;
    const ratio = rg.lo > 0 ? v.clubValue / rg.lo : 1;
    const pat = neg.clubPatience ?? 3;
    if (pat <= 1 && ratio < 0.96) {
      return {
        face: "😡",
        label: "即将拍桌离席",
        cls: "rose",
        pct: 18,
        hint: "对方只剩最后 1 点耐心，继续压价极易直接谈崩！",
      };
    }
    if (v.clubValue >= rg.hi * 0.97) {
      return {
        face: "😄",
        label: "颇为满意 · 大概率秒过",
        cls: "emerald",
        pct: 92,
        hint: "报价已触达卖方心理高位，提交几乎稳进个人条款。",
      };
    }
    if (v.clubValue >= rg.lo * 0.98) {
      return {
        face: "🙂",
        label: "愿意坐谈 · 区间博弈",
        cls: "royal",
        pct: 68,
        hint: "落在卖方预估区间内，可成交或换取对方还价草案。",
      };
    }
    if (ratio >= 0.82) {
      return {
        face: "🤨",
        label: "眉头紧锁 · 偏低试探",
        cls: "amber",
        pct: 42,
        hint: "略低于对方底线，建议加浮动奖金或二转分成补齐。",
      };
    }
    return {
      face: "😠",
      label: "视为侮辱报价",
      cls: "rose",
      pct: 15,
      hint: "远低于估值区间，直接提交将重创谈判耐心 −2！",
    };
  }
  // 阶段二：经纪人个人条款
  return contractDecision(s, neg, v.base);
}

// 一键谈判策略预设（P1-3：大幅降低滑块微操疲劳，100% 兼容手动微调）
function applyNegPreset(
  s,
  preset: "probe" | "fair" | "installment" | "wage_cap" | "wage_fair" | "wage_clause",
) {
  const neg = s?.negotiation;
  if (!neg) return { ok: false, message: "当前没有进行中的谈判。" };
  const v = negotiationView(s);
  if (!v) return { ok: false, message: "谈判状态不可用。" };

  if (neg.field === "club") {
    const rg = v.reserveRange;
    const isRel = v.isReleaseClause;
    if (preset === "probe") {
      neg.installmentYears = 0;
      neg.fixedFee = round1(Math.max(0.5, rg.lo * 0.92));
      neg.bonusAmount = Math.min(6, Math.max(2, Math.round(rg.lo * 0.08)));
      neg.sellOn = 10;
      return { ok: true, message: "已套用「极限试探」：全款压底 + 浮动与二转补位。" };
    }
    if (preset === "fair") {
      neg.installmentYears = 0;
      neg.fixedFee = round1(Math.max(0.5, (rg.lo + rg.hi) * 0.52));
      neg.bonusAmount = Math.min(5, Math.max(0, Math.round((rg.hi - rg.lo) * 0.35)));
      neg.sellOn = 0;
      return { ok: true, message: "已套用「公允速签」：全款直击区间中上沿，高通过率。" };
    }
    if (preset === "installment") {
      if (isRel) return { ok: false, message: "违约金一口价不支持分期。" };
      const t = getTargetDef(s, neg.targetId);
      const sTier = neg.sellerTier || (t ? sellerProtectionTier(s, t) : null);
      if (sTier && !sTier.allowInstallments) {
        return {
          ok: false,
          message: `对方视 ${t?.name || "该球员"} 为【${sTier.label}】，拒绝分期，仅接受全款。`,
        };
      }
      neg.installmentYears = 2;
      const mult = installmentSurchargeMult(2, s);
      neg.fixedFee = round1(Math.max(1, rg.lo * 1.01 * mult));
      neg.bonusAmount = Math.min(8, Math.max(2, Math.round(rg.lo * 0.1)));
      neg.sellOn = 5;
      return { ok: true, message: "已套用「分期腾现款」：2 年分期大幅压低当季首付现金。" };
    }
  } else if (neg.field === "contract") {
    const req = v.requiredWage || neg.wage || 40;
    if (preset === "wage_cap") {
      neg.releaseClause = true;
      neg.releaseClauseTier = "standard";
      neg.years = 4;
      neg.wage = round1(Math.max(5, Math.min(v.maxWage, req * 0.91)));
      return { ok: true, message: "已套用「严控薪资帽」：附带解约金换取更低周薪。" };
    }
    if (preset === "wage_fair") {
      neg.releaseClause = false;
      neg.years = 4;
      neg.wage = round1(Math.max(5, Math.min(v.maxWage, req * 1.04)));
      return { ok: true, message: "已套用「诚意直签」：无解约金条款 + 公允周薪稳过。" };
    }
    if (preset === "wage_clause") {
      const idx = Math.max(0, ROLES.indexOf(neg.role) - 1);
      neg.role = ROLES[idx] || ROLES[0];
      neg.releaseClause = true;
      neg.releaseClauseTier = "ucl";
      neg.years = 5;
      neg.wage = round1(Math.max(5, Math.min(v.maxWage, req * 0.94)));
      return { ok: true, message: `已套用「核心长约」：升档定位为「${neg.role}」换 5 年低薪锁定。` };
    }
  }
  return { ok: false, message: "预设与当前谈判阶段不匹配。" };
}
function startNegotiation(s, targetId, opts?: { initialTab?: "buy" | "loan" }) {
  if (!isWindowOpen(s))
    return {
      ok: false,
      message: "转会窗关闭（仅 T03/T04 夏窗与 T08 冬窗开放）。",
    };
  if (powerStage(s) >= 3)
    return { ok: false, message: "主帅已全面夺权，禁止自主买人。" };
  const t = getTargetDef(s, targetId),
    m = s.market[targetId];
  if (!t || !m || m.signed || m.gone)
    return { ok: false, message: "该目标已不可签。" };
  const sTier = sellerProtectionTier(s, t);
  const canLoanTarget = canLoanInTarget(t) && sTier.allowLoan;
  const wantTab = canLoanTarget && opts?.initialTab === "loan" ? "loan" : "buy";
  const existingKey = "buy:" + targetId;
  if (s.negotiation && negKey(s.negotiation) === existingKey) {
    if (canLoanTarget && opts?.initialTab) s.negotiation.dealTab = wantTab;
    return { ok: true, message: "已切回 " + t.name + " 的进行中谈判。" };
  }
  if (ensureNegQueue(s).some((x) => negKey(x) === existingKey)) {
    const res = resumeNegotiation(s, existingKey);
    if (res.ok && s.negotiation && canLoanTarget && opts?.initialTab) {
      s.negotiation.dealTab = wantTab;
    }
    return res;
  }
  if (allActiveNegotiations(s).length >= MAX_PARALLEL_NEGOTIATIONS) {
    return {
      ok: false,
      message: `最多同时进行 ${MAX_PARALLEL_NEGOTIATIONS} 组谈判，请先完成或放弃其中一组。`,
    };
  }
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
  const sameWindowLoanOnly = isWindowTransferred(s, marketPerson(t));
  if (sameWindowLoanOnly && !canLoanTarget) {
    return {
      ok: false,
      message: `${t.name} 本转会窗已完成永久转会，同窗禁止连线转会。`,
    };
  }
  if (s.negotiation) parkActiveNegotiation(s);
  const usedMediaDisc = !!(s.mediaBuffs && s.mediaBuffs.buyDiscount > 0);
  const pricing = lockPrice(s, t, "buy");
  const ask = round1(effectiveAskingFee(s, t) * pricing.factor);
  if (usedMediaDisc) s.mediaBuffs.buyDiscount = 0; // 消耗一次媒体施压压价
  const initWage =
    will.tier === "caution"
      ? round1(marketWage(s, t.desired_wage_k) * will.wageMult)
      : marketWage(s, t.desired_wage_k);
  const initFixed = t.isFreeAgent ? 0 : round1(ask * 0.72);
  const baseQuote = t.isFreeAgent
    ? `${t.name} 为自由身球员（€0 转会费），经纪人直接落座洽谈个人合同与签字费。`
    : sameWindowLoanOnly
      ? `${t.name} 本转会窗刚完成永久转会，按规则同窗禁止再次永久转会（连线转会），仅可商谈「纯租借」。`
      : will.loanOnly
        ? `${t.name} 经纪人表态：“目前暂不考虑永久转会，但若贵方愿提供出场锻炼，可在上方「租借引进」中选择纯租借。”`
        : isReleaseClauseTarget(t)
          ? `对方总监表态：“€${ask}M 违约金一口价，别拿分期和二转来试探。”`
          : `对方俱乐部全款开价 €${ask}M${usedMediaDisc ? "（舆论施压已压低 10%！）" : ""}。全款总价最低，2年/3年分期需额外多付 8%/16% 分期溢价${canLoanTarget ? "；也可切换顶部「租借引进」直接发起纯租借" : "（该级别球星仅接受永久转会）"}。${will.tier === "caution" ? "（提示：球员认为本队平台略低，个人索薪偏高且看重核心地位/解约金条款）" : ""}`;
  s.negotiation = {
    mode: "buy",
    targetId,
    field: t.isFreeAgent ? "contract" : "club",
    dealTab:
      canLoanTarget &&
      (wantTab === "loan" || will.loanOnly || sameWindowLoanOnly)
        ? "loan"
        : "buy",
    sameWindowLoanOnly,
    lockedAskFee: t.isFreeAgent ? 0 : ask,
    pricing,
    willingness: {
      tier: will.tier,
      wageMult: will.wageMult,
      loanOnly: will.loanOnly,
      label: will.label,
      reason: will.reason,
    },
    usedMediaDisc,
    sellerTier: sTier,
    clubPatience: Math.min(m.clubPatience, sTier.maxPatience),
    agentPatience: m.agentPatience,
    payStructure: "standard",
    fixedFee: initFixed,
    baseCashFee: initFixed,
    installmentYears: 0,
    loanTier: "standard",
    swapPlayerId: "",
    sellOn: 0,
    bonus: false,
    bonusAmount: 0,
    wage: initWage,
    years: t.isFreeAgent ? 2 : 3,
    role: will.preferCore ? ROLES[0] : t.desired_role,
    releaseClause: false,
    releaseClauseTier: "standard",
    commission: t.isFreeAgent ? 1 : 0,
    clubCounter: null,
    contractCounter: null,
    lastCall: null,
    lastCallUsed: false,
    lastGapTier: null,
    lastQuote: baseQuote,
  };
  if (!t.isFreeAgent) openAuction(s, t);
  const competitors = t.isFreeAgent ? "" : auctionSummary(s, t);
  if (competitors) s.negotiation.lastQuote += " 已有竞争报价，请留意对手条件。";
  return { ok: true, message: "已开启 " + t.name + " 谈判。" + competitors };
}
function startFreeAgentNegotiation(s, freeId: string) {
  if (powerStage(s) >= 3)
    return { ok: false, message: "主帅已全面夺权，禁止自主买人。" };
  if (s.audit || s.gameOver || footballWorld(s)?.unemployed)
    return { ok: false, message: "当前阶段无法签约自由球员。" };
  const unavailable = dealRestriction(s, 0);
  if (unavailable) return { ok: false, message: unavailable };
  const t = ensureFreeAgentTarget(s, freeId);
  if (!t) return { ok: false, message: "该自由球员已不可签。" };
  const existingKey = "buy:" + t.player_id;
  if (s.negotiation && negKey(s.negotiation) === existingKey)
    return { ok: true, message: `已切回自由球员 ${t.name} 谈判。` };
  if (ensureNegQueue(s).some((x) => negKey(x) === existingKey))
    return resumeNegotiation(s, existingKey);
  if (allActiveNegotiations(s).length >= MAX_PARALLEL_NEGOTIATIONS) {
    return {
      ok: false,
      message: `最多同时进行 ${MAX_PARALLEL_NEGOTIATIONS} 组谈判，请先完成或放弃其中一组。`,
    };
  }
  const m = s.market[t.player_id];
  if (!m || m.signed || m.gone)
    return { ok: false, message: "该自由球员已签约。" };
  if (m.blacklistWindow === currentWindowKey(s))
    return { ok: false, message: "对方本窗口已拒绝继续谈判。" };
  if (isWindowTransferred(s, worldPersonKey(t)))
    return {
      ok: false,
      message: "该球员本转会窗已完成转会，同窗禁止连线转会。",
    };
  const will = transferWillingness(s, t);
  if (!will.allowed) return { ok: false, message: will.reason };
  if (s.negotiation) parkActiveNegotiation(s);
  const initWage =
    will.tier === "caution"
      ? round1(marketWage(s, t.desired_wage_k) * will.wageMult)
      : marketWage(s, t.desired_wage_k);
  s.negotiation = {
    mode: "buy",
    targetId: t.player_id,
    field: "contract",
    dealTab: "buy",
    lockedAskFee: 0,
    pricing: { factor: 1, wage: "维持", will: "愿意", reason: "自由身直签" },
    willingness: {
      tier: will.tier,
      wageMult: will.wageMult,
      loanOnly: false,
      label: will.label,
      reason: will.reason,
    },
    usedMediaDisc: false,
    clubPatience: 3,
    agentPatience: m.agentPatience,
    fixedFee: 0,
    baseCashFee: 0,
    installmentYears: 0,
    loanTier: "standard",
    swapPlayerId: "",
    sellOn: 0,
    bonus: false,
    bonusAmount: 0,
    wage: initWage,
    years: 2,
    role: will.preferCore ? ROLES[0] : t.desired_role,
    releaseClause: false,
    releaseClauseTier: "standard",
    commission: 1,
    clubCounter: null,
    contractCounter: null,
    lastCall: null,
    lastCallUsed: false,
    lastGapTier: null,
    lastQuote: `${t.name} 为自由身球员（€0 转会费），经纪人直接洽谈个人周薪、年限与签字费。`,
  };
  return { ok: true, message: `已开启自由球员 ${t.name} 合同谈判。` };
}
function startRenewal(s, playerId) {
  if (s.gameOver) return { ok: false, message: "本局已结束。" };
  const existingKey = "renew:" + playerId;
  if (s.negotiation && negKey(s.negotiation) === existingKey)
    return { ok: true, message: "已切回该球员续约谈判。" };
  if (ensureNegQueue(s).some((x) => negKey(x) === existingKey))
    return resumeNegotiation(s, existingKey);
  if (allActiveNegotiations(s).length >= MAX_PARALLEL_NEGOTIATIONS) {
    return {
      ok: false,
      message: `最多同时进行 ${MAX_PARALLEL_NEGOTIATIONS} 组谈判，请先完成或放弃其中一组。`,
    };
  }
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在阵中。" };
  const block = renewalBlock(s, p);
  if (block) return { ok: false, message: block };
  if (s.negotiation) parkActiveNegotiation(s);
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
function setNegotiationField(s, field, value, adjustPrice = false) {
  if (!s.negotiation) return { ok: false, message: "无进行中谈判。" };
  if (field === "dealTab" && s.negotiation.mode === "buy") {
    const t = getTargetDef(s, s.negotiation.targetId);
    const tab = String(value) === "loan" ? "loan" : "buy";
    if (tab === "loan" && (isReleaseClauseTarget(t) || t?.isFreeAgent))
      return { ok: false, message: "该目标不支持租借引进。" };
    s.negotiation.dealTab = tab;
    return { ok: true };
  }
  if (s.negotiation?.mode === "buy" && deadlineBlocked(s))
    return { ok: false, message: "截止日已暂停或结束" };
  // 先归一化草案，重复提交同一值不再次计时。
  const neg = { ...s.negotiation };
  const maxFee = Math.max(160, Math.ceil((neg.lockedAskFee || 90) * 1.65));
  if (field === "fixedFee" && neg.mode === "buy") {
    neg.fixedFee = round1(clamp(Number(value) || 0, 0, maxFee));
    neg.baseCashFee = round1(
      neg.fixedFee / installmentSurchargeMult(neg.installmentYears || 0),
    );
  } else if (field === "installmentYears" && neg.mode === "buy") {
    const yrs = [2, 3].includes(Number(value)) ? Number(value) : 0;
    const t = getTargetDef(s, neg.targetId);
    if (yrs > 0 && isReleaseClauseTarget(t))
      return { ok: false, message: "违约金一口价不支持分期付款。" };
    const sTier = neg.sellerTier || (t ? sellerProtectionTier(s, t) : null);
    if (yrs > 0 && sTier && !sTier.allowInstallments)
      return { ok: false, message: `对方视 ${t?.name || "该球员"} 为【${sTier.label}】，拒绝分期，仅接受全款报价。` };
    const oldYrs = neg.installmentYears || 0;
    const oldMult = installmentSurchargeMult(oldYrs);
    const newMult = installmentSurchargeMult(yrs);
    const base =
      neg.baseCashFee != null &&
      Math.abs(round1(neg.baseCashFee * oldMult) - (neg.fixedFee || 0)) <= 0.2
        ? round1(neg.baseCashFee)
        : round1((neg.fixedFee || 0) / oldMult);
    neg.installmentYears = yrs;
    if (adjustPrice) {
      neg.baseCashFee = base;
      neg.fixedFee = round1(clamp(base * newMult, 0, maxFee));
    } else {
      neg.baseCashFee = round1((neg.fixedFee || 0) / newMult);
    }
  } else if (field === "loanTier" && neg.mode === "buy") {
    const tier = ["standard", "cap_relief", "develop"].includes(String(value))
      ? String(value)
      : "standard";
    const t = getTargetDef(s, neg.targetId);
    if (tier === "develop" && Number(t?.age || 30) > 23)
      return { ok: false, message: "仅 23 岁以下球员支持 U23 练级零租费。" };
    neg.loanTier = tier;
  } else if (field === "swapPlayerId" && neg.mode === "buy") {
    const pid = String(value || "");
    if (!pid) neg.swapPlayerId = "";
    else if (swapCandidates(s).some((p) => p.player_id === pid)) {
      const sp = findPlayer(s, pid);
      const t = getTargetDef(s, neg.targetId);
      const fit = swapFitInfo(s, sp, t);
      if (!fit.allowed)
        return { ok: false, message: fit.reason || "该球员拒绝互换。" };
      neg.swapPlayerId = pid;
    } else return { ok: false, message: "该球员当前不可用于互换。" };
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
  } else if (field === "payStructure") {
    const key = String(value);
    if (Object.hasOwn(PAY_STRUCTURE_TIERS, key)) {
      const oldMeta =
        PAY_STRUCTURE_TIERS[neg.payStructure as keyof typeof PAY_STRUCTURE_TIERS] ||
        PAY_STRUCTURE_TIERS.standard;
      const nextMeta = PAY_STRUCTURE_TIERS[key as keyof typeof PAY_STRUCTURE_TIERS];
      const baseWage = round1((neg.wage || 30) / (oldMeta.wageMult || 1));
      neg.payStructure = key;
      if (adjustPrice) {
        neg.wage = round1(clamp(baseWage * nextMeta.wageMult, 5, 1500));
      }
    }
  } else if (field === "releaseClause") neg.releaseClause = !!value;
  else if (field === "releaseClauseTier") {
    if (["standard", "high", "ucl", "stepping_stone"].includes(String(value))) {
      neg.releaseClauseTier = String(value);
      neg.releaseClause = true;
    }
  } else if (field === "commission")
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
function swapClawbackOf(s, swapP, t) {
  if (!swapP || !(Number(swapP.sellOnPercent) > 0)) return 0;
  const swapFit = swapFitInfo(s, swapP, t);
  const raw = swapFit ? swapFit.rawValue : 0;
  return round1((raw * Number(swapP.sellOnPercent)) / 100);
}
function submitClubOffer(s) {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const neg = s.negotiation;
  if (!neg || neg.mode !== "buy" || neg.field !== "club")
    return { ok: false, message: "不在转会费阶段。" };
  if (neg.sameWindowLoanOnly)
    return {
      ok: false,
      message:
        "该球员本转会窗已完成永久转会，同窗禁止连线转会，仅可商谈纯租借。",
    };
  if (neg.willingness?.loanOnly)
    return {
      ok: false,
      message:
        "声望落差较大，该 U23 新星目前仅愿接受「纯租借」练级，请改用纯租借签约。",
    };
  const t = getTargetDef(s, neg.targetId);
  if (!isWindowOpen(s) || !isTargetAvailable(s, neg.targetId))
    return { ok: false, message: "该目标当前不可谈" };
  const sTier = neg.sellerTier || (t ? sellerProtectionTier(s, t) : null);
  if ((neg.installmentYears || 0) > 0 && sTier && !sTier.allowInstallments) {
    return {
      ok: false,
      message: `对方视 ${t?.name || "该球员"} 为【${sTier.label}】，拒绝分期，请改用全款报价。`,
    };
  }
  const swapP = neg.swapPlayerId ? findPlayer(s, neg.swapPlayerId) : null;
  const swapClawback = swapClawbackOf(s, swapP, t);
  const downNeeded = round1(
    (t.isFreeAgent ? 0 : buyDownPayment(neg)) + swapClawback,
  );
  if (usableCash(s) + 0.001 < downNeeded) {
    return {
      ok: false,
      message: `可用预算不足首付 €${downNeeded}M（当前可用 €${usableCash(s)}M），请降低报价或选择分期付款。`,
    };
  }
  const ask = neg.lockedAskFee ?? effectiveAskingFee(s, t);
  const value = clubOfferValue(s, neg);
  // 兼容旧版已进入谈判、尚未触发普通竞价的存档。
  openAuction(s, t);
  if (value >= ask) {
    neg.field = "contract";
    neg.clubCounter = null;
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
    neg.clubCounter = null;
    neg.lastQuote =
      "对方体育总监冷笑挂断：“拿这种毫无诚意的报价浪费时间，本窗口拉黑！”";
    noteRefusedBid(s, t, neg, value);
    return { ok: false, message: neg.lastQuote };
  }
  // FM 式明确还价（略高于底线 3%–5%，一键采纳必过，也留出微调压价空间）
  const payFactor = installmentOfferFactor(s, neg);
  const clauseWeight = isReleaseClauseTarget(t) ? 0.25 : 1;
  const swapVal = swapPlayerValue(s, neg);
  const targetVal = round1(ask * (gf.tier === "close" ? 1.02 : 1.05));
  const wantBonus = isReleaseClauseTarget(t)
    ? negBonusAmount(neg)
    : Math.min(12, Math.max(negBonusAmount(neg), Math.round(ask * 0.08)));
  const wantSellOn = isReleaseClauseTarget(t)
    ? neg.sellOn || 0
    : Math.min(20, Math.max(neg.sellOn || 0, gf.tier === "far" ? 15 : 10));
  const nonFixed =
    wantBonus * 0.65 * clauseWeight +
    ((neg.games ? 4 : 0) + (neg.title ? 6 : 0)) * 0.65 * clauseWeight +
    (wantSellOn / 100) * t.fair_value_m * 1.55 * clauseWeight +
    swapVal;
  const counterFixed = round1(
    Math.max(
      neg.fixedFee || 0,
      (targetVal - nonFixed) / Math.max(0.5, payFactor),
    ),
  );
  const counterParts = [
    `固定 €${counterFixed}M`,
    wantBonus > 0 ? `浮动 €${wantBonus}M` : "",
    wantSellOn > 0 ? `${wantSellOn}% 二转` : "",
    neg.installmentYears ? `${neg.installmentYears}年分期` : "全款",
  ].filter(Boolean);
  neg.clubCounter = {
    fixedFee: counterFixed,
    bonusAmount: wantBonus,
    sellOn: wantSellOn,
    installmentYears: neg.installmentYears || 0,
    summary: counterParts.join(" + "),
  };
  neg.lastQuote = `对方拒绝了报价（${gf.label}），并给出还价方案：${neg.clubCounter.summary}。可直接采纳或继续微调。`;
  noteRefusedBid(s, t, neg, value);
  return { ok: false, message: `报价被拒（${gf.label}），耐心 −${drop}。` };
}
function finalizeSigning(s, feeOverride?: number, allowLastCall = false) {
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
  const fee = t.isFreeAgent
      ? 0
      : round1(feeOverride == null ? neg.fixedFee : feeOverride),
    down = t.isFreeAgent ? 0 : buyDownPayment(neg, fee),
    deferred = round1(Math.max(0, fee - down)),
    agentFee = agencyFee(s, neg) + (neg.raise ? 2 : 0),
    swapFit = swapP ? swapFitInfo(s, swapP, t) : null,
    swapRawVal = swapFit ? swapFit.rawValue : 0,
    swapClawback = swapClawbackOf(s, swapP, t);
  if (usableCash(s) + 0.001 < down + agentFee + swapClawback)
    return {
      ok: false,
      message: `可用现金不足 €${round1(down + agentFee + swapClawback)}M。`,
    };
  // 体检复核可跨操作，确认强签或压价时重新按实时工资判断。
  const restriction =
    dealRestriction(s, fee) || contractWages(s, neg.wage, null, swapP).block;
  if (restriction) return { ok: false, message: restriction };
  // 体检、买方现金及交换资格全部通过后，才允许竞争者成交。
  const purchase = t.isFreeAgent
    ? { deal: null, block: "", lastCall: null }
    : preparePurchase(s, t, neg, fee, down, swapP, allowLastCall);
  if (purchase.lastCall) {
    neg.field = "last_call";
    neg.lastCall = purchase.lastCall;
    neg.lastCallUsed = true;
    neg.lastQuote = `经纪人紧急来电：“${purchase.lastCall.rivalName} 刚开出 €${purchase.lastCall.rivalFee}M / 周薪 €${purchase.lastCall.rivalWage}K（${purchase.lastCall.rivalRole}），客户正在犹豫！若愿提薪至 €${purchase.lastCall.neededWage}K 或加签字费可立刻反截胡。”`;
    return {
      ok: true,
      message: `竞价白热化！${purchase.lastCall.rivalName} 临时抬价，请决定是否反截胡。`,
    };
  }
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
  if (t.isFreeAgent) {
    p.source_club_name = "免签";
    if (Array.isArray(s.director.worldFreeAgents)) {
      s.director.worldFreeAgents = s.director.worldFreeAgents.filter(
        (x) =>
          (x.source_uid == null || x.source_uid !== t.source_uid) &&
          x.player_id !== t.player_id &&
          x.name !== t.name,
      );
    }
  }
  setContractRelease(p, neg);
  const incentiveBonusM =
    neg.payStructure === "incentive"
      ? PAY_STRUCTURE_TIERS.incentive.bonusM
      : 0;
  Object.assign(p, {
    cost: fee + agentFee + swapRawVal,
    terms: {
      games: neg.games,
      title: neg.title,
      extend: neg.extend,
      reduction: neg.reduction,
      available: 0,
      ...(incentiveBonusM > 0 ? { incentiveBonusM } : {}),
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
  recordWageAnchorIfBroken(s, p, neg.wage, p);
  if (typeof philosophySigningFeedback === "function") {
    const fb = philosophySigningFeedback(s, p, fee);
    if (fb.trustDelta) s.trust = clamp(s.trust + fb.trustDelta, 0, 100);
    if (fb.note) {
      addNews(
        s,
        "board",
        "哲学契合",
        `${p.name} 签约与俱乐部哲学对照`,
        fb.note,
        fb.tone === "warn" ? "warn" : "info",
      );
    }
  }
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
  pruneNegotiationsForPlayer(
    s,
    swapP ? swapP.player_id : undefined,
    worldPersonKey(p),
  );
  const ownerNote = [ownerSigningHook(s, p, neg.years), swapOwnerNote]
    .filter(Boolean)
    .join("；");
  recordFanRoast(s, p, fee);
  if (typeof recordHighlightMoment === "function" && (fee >= 25 || p.ability >= 82 || s.round === 4 || s.round === 8)) {
    recordHighlightMoment(s, {
      kind: "signing",
      kicker: "欧洲足球报 · HERE WE GO 官宣",
      headline: `官宣！${s.clubName} 签下 ${p.name}`,
      subline: `${p.position} · ${p.age}岁 · 能力 ${p.ability} ｜ 转会费 €${round1(fee)}M · 周薪 €${p.wage_k}K`,
      metrics: [
        `转会成交价：${fee > 0 ? `€${round1(fee)}M` : "免签落袋"}`,
        `签约周薪：€${p.wage_k}K / 周`,
        `合同定位：${p.role_promise}（${p.contract_years}年）`,
        `战力评分：能力 ${p.ability}`,
      ],
      quote: `${s.clubName} 体育总监雷霆出手！${p.name} 正式披上战袍，转会市场为之震动。`,
      fanQuote: fee >= 25
        ? `€${round1(fee)}M 豪购 ${p.name}！只要踢出来总监直接封神！`
        : `这笔 ${p.name} 性价比拉满，总监谈判桌把对方拿捏死了！`,
      tone: "emerald",
    });
  }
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
  // 记录实际成交条款，不采用谈判初始报价。
  const seller = t.source_club_name || (t.isFreeAgent ? "自由市场" : "");
  remember(s, (t.isFreeAgent ? "免签" : "转入") + (seller ? " · " + seller : "") +
    " · 总价 €" + fee + "M，首付 €" + down + "M，分期 €" + deferred +
    "M，周薪 €" + p.wage_k + "K，合同 " + p.contract_years + " 年" +
    (swapP ? "，互换送出 " + swapP.name : ""), p, "转会", undefined, fee >= 30);
  if (swapP) remember(s, "互换转出 · 换入 " + p.name, swapP, "转会");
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
  if (neg.payStructure === "incentive") {
    p.terms = { ...(p.terms || {}), incentiveBonusM: PAY_STRUCTURE_TIERS.incentive.bonusM };
  } else if (p.terms?.incentiveBonusM) {
    delete p.terms.incentiveBonusM;
  }
  // 续约只有在真正加薪且超过全队现行前 3 均薪 1.25× 时才触发薪资结构锚定（不把续约者本人从样本中剔除）。
  if (neg.wage > oldWage) {
    recordWageAnchorIfBroken(s, p, neg.wage);
  }
  s.world.renewed = true;
  remember(s, "续约 " + neg.years + " 年", p);
  p.contract_years = neg.years;
  p.market_value_m = calcMarketValue(p);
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
  setContractRelease(p, neg);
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
function submitContractOffer(s) {
  if (s.negotiation?.mode === "buy" && deadlineBlocked(s))
    return { ok: false, message: "截止日已暂停或结束" };
  const neg = s.negotiation;
  if (!neg || neg.field !== "contract")
    return { ok: false, message: "不在合同阶段。" };
  const base = contractBase(s, neg);
  if (!base) return { ok: false, message: "谈判对象不存在。" };
  const decision = contractDecision(s, neg, base);
  if (!decision.accepted) {
    const { grace, label, tier, hint, need } = decision;
    if (grace) neg.softGraceUsed = true;
    else neg.agentPatience -= 1;
    neg.lastGapTier = { tier, label };
    if (neg.mode === "buy") syncMarketFromNeg(s);
    if (neg.agentPatience <= 0) {
      neg.field = "contract_failed";
      neg.contractCounter = null;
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
      return { ok: false, message: `经纪人耐心耗尽摔门离去（${label}）。` };
    }
    // 还价仅改周薪，避免悄悄提高佣金导致底线变化。
    const wage = round1(need * 1.01);
    neg.contractCounter = {
      wage,
      years: neg.years,
      role: neg.role,
      releaseClause: !!neg.releaseClause,
      commission: neg.commission,
      summary: `周薪 €${wage}K · ${neg.years}年 · ${neg.role} · 佣金 €${neg.commission || 0}M`,
    };
    neg.lastQuote = `${label}。${hint}${grace ? "" : "（耐心 −1）"}`;
    const message = tier === "close" ? neg.lastQuote : `${label}（耐心 −1），经纪人已还价。`;
    return { ok: false, message };
  }
  neg.contractCounter = null;
  if (neg.mode === "buy") {
    const t = getTargetDef(s, neg.targetId);
    const swapP = neg.swapPlayerId ? findPlayer(s, neg.swapPlayerId) : null;
    // 先抵扣换出球员工资，超帽时保留体检时间和当前报价。
    const restriction = contractWages(s, neg.wage, null, swapP).block;
    if (restriction) return { ok: false, message: restriction };
    const swapClawback = swapClawbackOf(s, swapP, t);
    const needed = round1(
      (t.isFreeAgent ? 0 : buyDownPayment(neg)) +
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
    return finalizeSigning(s, undefined, true);
  }
  return finalizeRenewalOffer(s);
}
// 一键采纳对方俱乐部或经纪人的还价并重新提交
function acceptCounterOffer(s) {
  if (s.negotiation?.mode === "buy" && deadlineBlocked(s))
    return { ok: false, message: "截止日已暂停或结束" };
  const neg = s.negotiation;
  if (!neg) return { ok: false, message: "无进行中谈判。" };
  if (neg.field === "club" && neg.clubCounter) {
    const c = neg.clubCounter;
    neg.fixedFee = c.fixedFee;
    neg.baseCashFee = round1(
      c.fixedFee / installmentSurchargeMult(neg.installmentYears || 0),
    );
    neg.bonusAmount = c.bonusAmount;
    neg.bonus = c.bonusAmount > 0;
    neg.sellOn = c.sellOn;
    neg.clubCounter = null;
    return submitClubOffer(s);
  }
  if (neg.field === "contract" && neg.contractCounter) {
    const c = neg.contractCounter;
    neg.wage = c.wage;
    neg.years = c.years;
    neg.role = c.role;
    neg.releaseClause = c.releaseClause;
    neg.commission = c.commission;
    neg.contractCounter = null;
    return submitContractOffer(s);
  }
  return { ok: false, message: "当前没有可采纳的还价方案。" };
}
// 竞价战最终反截胡（Last Call）处置：match 提薪反截胡 / hold 坚持原条件 / walk 冷静放弃
function resolveLastCall(s, action: "match" | "hold" | "walk") {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const neg = s.negotiation;
  if (!neg || neg.mode !== "buy" || neg.field !== "last_call" || !neg.lastCall)
    return { ok: false, message: "当前没有待处理的竞价反截胡。" };
  if (action === "walk") return cancelNegotiation(s);
  if (action === "match") {
    const lc = neg.lastCall;
    const prevWage = neg.wage;
    const prevRole = neg.role;
    const prevComm = neg.commission;
    neg.wage = round1(Math.max(neg.wage, lc.neededWage));
    if (ROLES.indexOf(neg.role) > 0) neg.role = ROLES[0];
    neg.commission = round1(
      Math.min(8, (neg.commission || 0) + lc.neededBonus),
    );
    neg.field = "contract";
    const r = finalizeSigning(s, undefined, false);
    if (!r.ok && s.negotiation) {
      // 预算或工资帽不足时回滚至 last_call 状态以便玩家改选放弃或坚持
      neg.wage = prevWage;
      neg.role = prevRole;
      neg.commission = prevComm;
      neg.field = "last_call";
    }
    return r;
  }
  neg.field = "contract";
  return finalizeSigning(s, undefined, false);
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

/* ---------- 挂牌状态、FM 式主动推销（TransferRoom）、定向还价、竞价战与清人工具箱 ---------- */
const TRANSFER_STATUS_META = {
  normal: { label: "正常", cls: "" },
  listed: { label: "挂牌出售", cls: "amber" },
  loan: { label: "挂牌外租", cls: "royal" },
  untouchable: { label: "非卖品", cls: "emerald" },
};

function getTransferStatus(s, playerId: string) {
  return s?.director?.transferStatus?.[playerId] || { status: "normal" };
}

function setTransferStatus(
  s,
  playerId: string,
  status: "normal" | "listed" | "loan" | "untouchable",
  askingPrice?: number,
) {
  if (!s || s.gameOver || s.audit)
    return { ok: false, message: "当前阶段无法修改球员转会状态。" };
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在一线队中。" };
  if (p.incoming && status !== "normal")
    return { ok: false, message: "租入球员不能设置挂牌或非卖状态。" };
  if (!Object.hasOwn(TRANSFER_STATUS_META, status))
    return { ok: false, message: "无效转会状态。" };
  if (status === "listed" && isSameWindowTransferred(s, p))
    return {
      ok: false,
      message:
        "本转会窗刚加盟的新援不可同窗挂牌出售，可设为「挂牌外租」安排租借。",
    };
  const stage = powerStage(s);
  if (
    stage >= 2 &&
    hasTrait(p, COACH_TRUSTEE_TRAIT) &&
    (status === "listed" || status === "loan")
  )
    return {
      ok: false,
      message: "权力瓜分阶段：主帅手握一票否决权，禁止将嫡系列入清洗名单。",
    };
  const map = (s.director.transferStatus ??= {});
  const prev = map[playerId]?.status || "normal";
  if (status === "normal") {
    delete map[playerId];
  } else {
    map[playerId] = {
      status,
      askingPrice:
        askingPrice != null && askingPrice > 0
          ? round1(askingPrice)
          : undefined,
    };
  }
  let note = "";
  if (
    status === "listed" &&
    prev !== "listed" &&
    !p.exitRequest &&
    ["绝对核心", "常规主力"].includes(p.role_promise)
  ) {
    const prof = profileOf(s, p);
    prof.bond = clamp((prof.bond || 0) - 2, -20, 20);
    note = "（主力对被挂牌略有不满）";
  }
  return {
    ok: true,
    message: `${p.name} 转会状态已设为「${TRANSFER_STATUS_META[status].label}」${note}。`,
  };
}

function formatOfferDesc(o) {
  const extras: string[] = [];
  if (o.wageSubsidyPct > 0)
    extras.push(
      `含我方离队薪资补贴 ${o.wageSubsidyPct}%（−€${o.subsidyCost || 0}M）`,
    );
  if (o.buybackPrice > 0) extras.push(`含 €${o.buybackPrice}M 回购条款`);
  const extraStr = extras.length ? `；${extras.join("，")}` : "";
  if (o.kind === "cash")
    return `一次性现金买断 €${o.total}M，立刻入账${extraStr}。`;
  if (o.kind === "structured") {
    const rest = round1(o.total - o.immediate);
    return `总价 €${o.total}M：现付 €${o.immediate}M + 下季尾款 €${rest}M（需球员同意）${extraStr}。`;
  }
  if (o.resaleShare)
    return `首付 €${o.immediate}M，未来优先回购或按实际成交分成 ${Math.round(o.resaleShare * 100)}%${extraStr}。`;
  return `现金首付 €${o.immediate}M，第三方成交后收取 30% 二转分成${extraStr}。`;
}

// 透明因果拒签分析：不再按球员 ID 哈希猜谜，而是根据声望落差、合同/归属感、薪资预期给出明确原因与对症手段。
function refusalReasonFor(s, p, o) {
  const buyerClub = CLUBS_DB.clubs.find((c) => c.display_name === o.buyer);
  const myRep = effectiveClubRep(s);
  const buyerRep = buyerClub
    ? Number(buyerClub.reputation) || 6000
    : myRep - 200;
  if (buyerRep < myRep - 550) {
    return {
      reason: "pressure" as const,
      detail: `${p.name} 认为 ${o.buyer} 竞技平台低于本队、不愿降档离队（对症方案：明确告知不在计划内 / 下放施压）。`,
    };
  }
  if (p.contract_years <= 1 || p.profile?.goal?.kind === "stay") {
    return {
      reason: "city" as const,
      detail: `${p.name} 对目前城市与俱乐部有深厚感情，要求获得忠诚补偿金（€2M）才愿提前告别。`,
    };
  }
  return {
    reason: "salary" as const,
    detail: `${o.buyer} 开出的新约薪资低于 ${p.name} 现有待遇，需要我方支付一次性离队补薪（€3M）。`,
  };
}

function startListing(
  s,
  playerId,
  opts?: {
    askingTier?: "normal" | "high" | "clearance";
    payMode?: "any" | "cash" | "installment" | "sellon";
    wageSubsidyPct?: 0 | 25 | 50;
    wantBuyback?: boolean;
  },
) {
  if (!isWindowOpen(s))
    return { ok: false, message: "仅转会窗开放期间可挂牌出售。" };
  const customMode = !!(
    opts &&
    (opts.askingTier || opts.payMode || opts.wageSubsidyPct || opts.wantBuyback)
  );
  if (!customMode && s.listing?.playerId === playerId)
    return { ok: true, message: "已在当前出售谈判中。" };
  if (!customMode && ensureListingQueue(s).some((x) => x.playerId === playerId))
    return resumeListing(s, playerId);
  if (
    s.listing &&
    s.listing.playerId !== playerId &&
    allActiveListings(s).length >= MAX_PARALLEL_LISTINGS
  ) {
    return {
      ok: false,
      message: `最多同时进行 ${MAX_PARALLEL_LISTINGS} 组出售谈判，请先完成或撤回其中一组。`,
    };
  }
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
  if (s.listing && s.listing.playerId !== playerId) parkActiveListing(s);
  if (Array.isArray(s.listings)) {
    s.listings = s.listings.filter((x) => x.playerId !== playerId);
  }
  const askingTier = opts?.askingTier || "normal";
  const payMode = opts?.payMode || "any";
  const wageSubsidyPct: 0 | 25 | 50 = [25, 50].includes(
    Number(opts?.wageSubsidyPct),
  )
    ? (Number(opts?.wageSubsidyPct) as 25 | 50)
    : 0;
  const subsidyCost =
    wageSubsidyPct > 0
      ? round1(
          Math.max(
            0.5,
            p.wage_k *
              0.052 *
              (wageSubsidyPct / 100) *
              Math.min(2, Math.max(1, p.contract_years || 1)),
          ),
        )
      : 0;
  const wantBuyback = !!opts?.wantBuyback;
  const hype = (s.mediaBuffs && s.mediaBuffs.saleBoost) || 0;
  const pricing = lockPrice(s, p, "sell");
  if (hype > 0) s.mediaBuffs.saleBoost = 0;
  const tierMult =
    askingTier === "high" ? 1.14 : askingTier === "clearance" ? 0.82 : 1;
  if (isSameWindowTransferred(s, p)) {
    return {
      ok: false,
      message:
        "本转会窗刚完成转会的新援不可同窗二次出售（禁止连线转会），但可安排外租。",
    };
  }
  const wk = currentWindowKey(s);
  const windowSales = s.director?.windowListedSales?.[wk] || 0;
  const massSaleFactor = windowSales >= 3 ? 0.92 : 1;
  const staleMark = s.director?.staleListings?.[playerId];
  const staleFactor =
    staleMark && staleMark.window === wk && staleMark.round < s.round ? 0.78 : 1;
  const val = Math.min(
    p.releasePrice ?? Infinity,
    round1(
      p.market_value_m *
        pricing.factor *
        tierMult *
        massSaleFactor *
        staleFactor *
        (s.career.director.skills.trade ? 1.1 : 1) *
        (1 + hype) *
        (s.world.theme === "金元入侵" ? 1.1 : 1),
    ),
  );
  for (const q of s.world.promises)
    if (q.id === personKey(p) && q.status === "进行中") q.offer = true;
  // 主动挂牌折价曲线（转会规格 §3.3）：首轮挂牌现金 0.82×–0.95×，滞销次轮叠加 0.78× 流动性折价。
  const cashFee = round1(val * randf(0.82, 0.95));
  const structTotal = round1(val * randf(1.05, 1.18)),
    structImm = round1(structTotal * 0.55);
  // 报价和询价共用真实俱乐部名称，并按需求分（demandScore >= 40）与声望层级过滤；非超巨且 0 真实买家时严格触发 0 报价冷场。
  const rawBuyers = listingBuyers(
    s,
    p,
    Math.max(cashFee, structImm),
    wageSubsidyPct,
  );
  const isUnmarketableCold =
    !rawBuyers.length &&
    !p.releasePrice &&
    !(s.director.domino?.round === s.round && s.director.domino?.position === p.position) &&
    (p.ability || 65) < 82;
  if (isUnmarketableCold) {
    const coldReasons = diagnoseNoOfferReasons(s, p, wageSubsidyPct);
    s.director.staleListings ??= {};
    s.director.staleListings[playerId] = { window: wk, round: s.round };
    s.listing = {
      playerId,
      playerName: p.name,
      value: val,
      pricing,
      hypeApplied: hype > 0,
      raised: false,
      warTriggered: false,
      counter: null,
      coldMarket: true,
      coldReasons,
      opts: customMode
        ? { askingTier, payMode, wageSubsidyPct, wantBuyback }
        : null,
      offers: [],
    };
    return {
      ok: true,
      coldMarket: true,
      coldReasons,
      message: `市场冷场：暂无俱乐部愿接盘 ${p.name}（${coldReasons[0]}）。可尝试贴薪出售、先租后卖或协商遣散解约。`,
    };
  }
  s.director.staleListings ??= {};
  s.director.staleListings[playerId] = { window: wk, round: s.round };
  const clubByName = new Map(CLUBS_DB.clubs.map((c) => [c.display_name, c]));
  let buyers = rawBuyers;
  if (rawBuyers.length) {
    const curRep = effectiveClubRep(s);
    const wantsOut = !!p.exitRequest || (p.contract_years || 1) <= 1;
    const playerWillsJoin = (club: any) => {
      if (!club) return false;
      if (wantsOut || (p.age || 25) >= 31) return true;
      if (p.role_promise !== "绝对核心" && p.role_promise !== "常规主力")
        return true;
      const bRep = Number(worldReputation(s, club.club_id) || club.reputation || 6000);
      return curRep - bRep <= 1200;
    };
    // 优先过滤出球员本身愿意接受的同级/高声望买家（避免刚挂牌收到的报价一点接受就被拒）
    const willingExact = rawBuyers.filter((name) => {
      const club = clubByName.get(name);
      return club && clubMatchesPlayerPrestige(club, p, 0) && playerWillsJoin(club);
    });
    const willingAny = willingExact.length
      ? willingExact
      : rawBuyers.filter((name) => playerWillsJoin(clubByName.get(name)));
    if (willingAny.length) {
      buyers = willingAny;
    } else {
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
  const buybackOf = (fee) =>
    wantBuyback ? round1(Math.max(fee * 1.5, val * 1.45)) : undefined;
  const offers: SaleOffer[] = [];
  if (payMode === "any" || payMode === "cash") {
    offers.push({
      id: "cash",
      kind: "cash",
      buyer: buyerA,
      clubId: clubByName.get(buyerA)?.club_id,
      total: cashFee,
      immediate: cashFee,
      chance: 1,
      wageSubsidyPct,
      subsidyCost,
      buybackPrice: buybackOf(cashFee),
      label: wageSubsidyPct > 0 ? "补贴周薪 · 现金一口价" : "现金一口价",
    });
  }
  if (payMode === "any" || payMode === "installment") {
    offers.push({
      id: "structured",
      kind: "structured",
      buyer: buyerB,
      clubId: clubByName.get(buyerB)?.club_id,
      total: structTotal,
      immediate: structImm,
      chance: askingTier === "clearance" ? 0.85 : 0.7,
      wageSubsidyPct,
      subsidyCost,
      buybackPrice: buybackOf(structTotal),
      label: buyerB.includes("沙特") ? "高价分期 / 沙特报价" : "高价分期报价",
    });
  }
  if (
    payMode === "sellon" ||
    (payMode === "any" &&
      (p.age <= 26 || hasTrait(p, "自家青训") || wantBuyback))
  ) {
    const resale = others.filter((b) => b !== buyerB);
    const buyerC = resale.length ? pickOne(resale) : "海外培养俱乐部";
    const lowFee = round1(val * 0.76),
      futureSellOn = round1(Math.max(8, val * 0.42));
    offers.push({
      id: "sellon",
      kind: "sellon",
      buyer: buyerC,
      clubId: clubByName.get(buyerC)?.club_id,
      total: lowFee,
      immediate: lowFee,
      futureSellOn,
      resaleShare:
        p.origin === "youth"
          ? s.career.director.skills.trade
            ? 0.35
            : 0.3
          : 0.3,
      buybackPrice:
        buybackOf(lowFee) ??
        (p.origin === "youth" ? round1(lowFee * 1.1) : undefined),
      wageSubsidyPct,
      subsidyCost,
      chance: 1,
      label:
        p.origin === "youth" || wantBuyback
          ? "优先回购或按实际成交分成"
          : "降价换 30% 二转分成",
    });
  }
  if (payMode === "cash" && others.length) {
    const cash2 = round1(val * randf(0.84, 0.98));
    offers.push({
      id: "cash_alt",
      kind: "cash",
      buyer: buyerB,
      clubId: clubByName.get(buyerB)?.club_id,
      total: cash2,
      immediate: cash2,
      chance: 1,
      wageSubsidyPct,
      subsidyCost,
      buybackPrice: buybackOf(cash2),
      label: "次选现金报价",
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
      clubId: need.clubId,
      total: price,
      immediate: price,
      chance: 1,
      origin: "domino",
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
      clubId: clubByName.get(buyerA)?.club_id,
      total: p.releasePrice,
      immediate: p.releasePrice,
      chance: 1,
      origin: "release",
      label: "按解约金放行",
      desc: "约定解约金 €" + p.releasePrice + "M",
    });
  }
  // 普通报价可复用，带自定义推销条件或临时补位报价按当次条件生成。
  const current = customMode
    ? offers
    : (() => {
        const standard = (pricing.offers ??= offers.filter(
          (o) => o.id !== "domino",
        ));
        return [
          ...standard.filter((o) => o.id !== "domino"),
          ...offers.filter((o) => o.id === "domino"),
        ];
      })();
  s.listing = {
    playerId,
    playerName: p.name,
    value: val,
    pricing,
    hypeApplied: hype > 0,
    raised: false,
    warTriggered: false,
    counter: null,
    opts: customMode
      ? { askingTier, payMode, wageSubsidyPct, wantBuyback }
      : null,
    offers: copy(current),
  };
  return {
    ok: true,
    message: `已向俱乐部推销 ${p.name}，收到 ${current.length} 份报价${hype > 0 ? "（媒体造势已加成 +15%！）" : ""}${wageSubsidyPct > 0 ? `（含 ${wageSubsidyPct}% 薪资补贴）` : ""}。`,
  };
}

// 读取买方俱乐部本窗真实可用现款上限（外部虚拟买家返回 Infinity）
function buyerCashCap(s, o) {
  const club =
    (o?.clubId && CLUB_BY_ID[o.clubId]) ||
    CLUBS_DB.clubs.find((c) => c.display_name === o?.buyer);
  if (!club) return Infinity;
  const cash =
    footballWorld(s)?.clubs?.[club.club_id]?.cash ??
    club.finance.transfer_budget_m;
  return Math.max(0, round1(cash));
}

// FM 式单家定向还价：针对单份报价谈判总价、首付、二转与回购，谈崩只撤该家不连累其他买家。
function startSellCounter(s, offerId: string) {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const l = s.listing;
  if (!l) return { ok: false, message: "当前没有进行中的出售报价。" };
  const o = l.offers.find((x) => x.id === offerId);
  if (!o || o.withdrawn) return { ok: false, message: "该报价已撤回或失效。" };
  if (o.id === "release")
    return { ok: false, message: "约定解约金为固定放行价，不可还价。" };
  const p = findPlayer(s, l.playerId);
  if (!p) return { ok: false, message: "球员已离队。" };
  const cap = buyerCashCap(s, o);
  const rel = s.director.relations[o.buyer] || 0;
  const isDomino = o.id === "domino" || o.origin === "domino";
  const cfoBoost = 0.04 * (s.staff.cfo.level || 1);
  const headroom =
    (isDomino ? 1.24 : 1.12) +
    cfoBoost +
    (rel >= 20 ? 0.05 : rel <= -20 ? -0.06 : 0);
  const maxTotalCap = isFinite(cap)
    ? Math.max(o.total * 1.15, round1(cap * 1.65))
    : Math.max(o.total * 1.35, l.value * 1.5);
  const maxWilling = round1(
    Math.min(maxTotalCap, Math.max(o.total * 1.05, l.value * headroom)),
  );
  const initTotal = round1(o.total * 1.1);
  const rawInitImm =
    o.kind === "structured" ? round1(initTotal * 0.6) : initTotal;
  const initImm = round1(
    Math.min(initTotal, isFinite(cap) ? cap : initTotal, rawInitImm),
  );
  l.counter = {
    offerId: o.id,
    buyer: o.buyer,
    patience: 3,
    total: initTotal,
    immediate: initImm,
    sellOnPct: o.resaleShare
      ? Math.round(o.resaleShare * 100)
      : o.futureSellOn
        ? 30
        : 0,
    buybackPrice: o.buybackPrice || 0,
    maxWilling,
    buyerCash: isFinite(cap) ? cap : null,
    buyerCounter: null,
    lastQuote: `${o.buyer} 总监正在等待你的还价条件（原报价 €${o.total}M，现付 €${o.immediate}M${isFinite(cap) ? `；对方本窗可用现款上限约 €${cap}M` : ""}）。`,
  };
  return { ok: true, message: `已进入与 ${o.buyer} 的定向还价。` };
}

function setSellCounterField(s, field: string, value: number) {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const c = s.listing?.counter;
  if (!c) return { ok: false, message: "当前没有进行中的定向还价。" };
  const maxCap = Math.max(120, Math.ceil((s.listing.value || 40) * 2.2));
  if (field === "total") {
    c.total = round1(clamp(Number(value) || 1, 1, maxCap));
    if (c.immediate > c.total) c.immediate = c.total;
  } else if (field === "immediate") {
    c.immediate = round1(clamp(Number(value) || 0, 0, c.total));
  } else if (field === "sellOnPct") {
    c.sellOnPct = Math.round(clamp(Number(value) || 0, 0, 40));
  } else if (field === "buybackPrice") {
    c.buybackPrice = round1(clamp(Number(value) || 0, 0, maxCap * 2));
  } else {
    return { ok: false, message: "无效还价参数。" };
  }
  return { ok: true };
}

function applyAcceptedCounter(l, o, total, immediate, sellOnPct, buybackPrice) {
  o.total = round1(total);
  o.immediate = round1(Math.min(o.total, immediate));
  if (o.immediate < o.total - 0.05) {
    o.kind = "structured";
    o.label = "还价达成 · 分期";
  } else if (sellOnPct > 0) {
    o.kind = "sellon";
    o.label = `还价达成 · ${sellOnPct}% 二转`;
  } else {
    o.kind = "cash";
    o.label = "还价达成 · 全款";
  }
  if (sellOnPct > 0) {
    o.resaleShare = round1(sellOnPct / 100);
    o.futureSellOn = round1(Math.max(4, o.total * (sellOnPct / 100)));
  } else {
    delete o.resaleShare;
    delete o.futureSellOn;
  }
  if (buybackPrice > 0) o.buybackPrice = round1(buybackPrice);
  else delete o.buybackPrice;
  o.countered = true;
  o.desc = formatOfferDesc(o);
  l.counter = null;
}

function submitSellCounter(s) {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const l = s.listing;
  const c = l?.counter;
  if (!l || !c) return { ok: false, message: "当前没有进行中的定向还价。" };
  const o = l.offers.find((x) => x.id === c.offerId);
  if (!o || o.withdrawn) {
    l.counter = null;
    return { ok: false, message: "原报价已失效。" };
  }
  const p = findPlayer(s, l.playerId);
  if (!p) {
    l.counter = null;
    return { ok: false, message: "球员已离队。" };
  }
  if (!spendNegotiationTime(s, 30)) return { ok: false, message: "还价超时" };
  const cap = buyerCashCap(s, o);
  c.buyerCash = isFinite(cap) ? cap : null;
  const deferred = round1(Math.max(0, c.total - c.immediate));
  const sellOnCost = (c.sellOnPct / 100) * (l.value || c.total) * 0.55;
  const buybackCost = c.buybackPrice > 0 ? (l.value || c.total) * 0.08 : 0;
  const effectiveAsk = round1(
    c.immediate + deferred * 0.9 + sellOnCost + buybackCost,
  );

  // 总价可接受但要求首付超过买方本窗真实可用现款时，严禁虚假同意，直接回抛分期让步方案！
  if (effectiveAsk <= c.maxWilling + 0.05 && c.immediate > cap + 0.001) {
    const affordableImm = round1(Math.max(0, Math.min(c.total, cap)));
    if (c.patience > 1) c.patience -= 1;
    const rem = round1(Math.max(0, c.total - affordableImm));
    c.buyerCounter = {
      total: c.total,
      immediate: affordableImm,
      sellOnPct: c.sellOnPct,
      buybackPrice: c.buybackPrice,
      summary: `总价 €${c.total}M（首付 €${affordableImm}M${rem > 0.05 ? ` + 下季尾款 €${rem}M` : ""}${c.sellOnPct > 0 ? ` + ${c.sellOnPct}% 二转` : ""}${c.buybackPrice > 0 ? ` + €${c.buybackPrice}M 回购` : ""}）`,
    };
    c.lastQuote = `${o.buyer} 认可总价 €${c.total}M，但本窗可用现金上限仅 €${affordableImm}M，无法一次付清 €${c.immediate}M，提出改签分期：${c.buyerCounter.summary}。`;
    return {
      ok: false,
      message: `${o.buyer} 现款预算仅 €${affordableImm}M，无法全款付清，已给出分期让步方案。`,
    };
  }

  if (effectiveAsk <= c.maxWilling + 0.05) {
    const preview = { ...o, total: c.total, immediate: c.immediate };
    const deal = listingDeal(s, p, preview);
    const blk = deal && worldDealBlock(s, deal);
    if (blk) {
      return {
        ok: false,
        message: `${o.buyer} 当前无法按此条件履约（${blk}），请调低首付或另选买家。`,
      };
    }
    applyAcceptedCounter(
      l,
      o,
      c.total,
      c.immediate,
      c.sellOnPct,
      c.buybackPrice,
    );
    return {
      ok: true,
      message: `${o.buyer} 接受了你的还价（总价 €${o.total}M / 现付 €${o.immediate}M），可直接点击「接受」成交！`,
    };
  }
  const ratio = effectiveAsk / Math.max(1, c.maxWilling);
  const drop = ratio > 1.25 ? 2 : 1;
  c.patience -= drop;
  if (c.patience <= 0) {
    o.withdrawn = true;
    l.counter = null;
    const rel = s.director.relations;
    rel[o.buyer] = (rel[o.buyer] || 0) - 5;
    return {
      ok: false,
      message: `${o.buyer} 认为要价过高撤回了报价（外交 −5）；其余报价仍保留有效。`,
    };
  }
  // 买家回抛具体妥协方案（接近其真实上限，且首付严格不超过其可用现款）
  const wantSellOn = Math.min(c.sellOnPct, 20);
  const sellOnBurden = (wantSellOn / 100) * (l.value || c.total) * 0.55;
  const wantBuyback =
    c.buybackPrice > 0
      ? round1(Math.max(c.buybackPrice, c.maxWilling * 1.6))
      : 0;
  const bbBurden = wantBuyback > 0 ? (l.value || c.total) * 0.08 : 0;
  const cashBudget = Math.max(
    o.total,
    round1(c.maxWilling - sellOnBurden - bbBurden),
  );
  const rawCounterImm =
    c.immediate < c.total - 0.05 ? round1(cashBudget * 0.65) : cashBudget;
  const counterImm = round1(
    Math.min(cashBudget, isFinite(cap) ? cap : cashBudget, rawCounterImm),
  );
  c.buyerCounter = {
    total: cashBudget,
    immediate: counterImm,
    sellOnPct: wantSellOn,
    buybackPrice: wantBuyback,
    summary: `总价 €${cashBudget}M（现付 €${counterImm}M${cashBudget - counterImm > 0.05 ? ` + 下季尾款 €${round1(cashBudget - counterImm)}M` : ""}${wantSellOn > 0 ? ` + ${wantSellOn}% 二转` : ""}${wantBuyback > 0 ? ` + €${wantBuyback}M 回购` : ""}）`,
  };
  c.lastQuote = `${o.buyer} 摇头拒绝，并给出最终让步方案：${c.buyerCounter.summary}（剩余耐心 ${c.patience}）。`;
  return {
    ok: false,
    message: `${o.buyer} 拒绝还价并回抛妥协方案（耐心 −${drop}）。`,
  };
}

function acceptSellCounter(s) {
  const l = s.listing;
  const c = l?.counter;
  if (!l || !c || !c.buyerCounter)
    return { ok: false, message: "没有可采纳的买家让步方案。" };
  const o = l.offers.find((x) => x.id === c.offerId);
  if (!o || o.withdrawn) return { ok: false, message: "原报价已失效。" };
  const bc = c.buyerCounter;
  const cap = buyerCashCap(s, o);
  const safeImm = round1(
    Math.min(bc.total, bc.immediate, isFinite(cap) ? cap : bc.total),
  );
  applyAcceptedCounter(l, o, bc.total, safeImm, bc.sellOnPct, bc.buybackPrice);
  return {
    ok: true,
    message: `已采纳 ${o.buyer} 让步方案（总价 €${o.total}M / 现付 €${o.immediate}M），可立即点击「接受」成交！`,
  };
}

function cancelSellCounter(s) {
  if (s.listing) s.listing.counter = null;
  return { ok: true };
}

// FM 式多家竞价战（Bidding War）：向所有低价买家亮出最高报价，施压跟价或反超！
function triggerBiddingWar(s) {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const l = s.listing;
  if (!l) return { ok: false, message: "当前没有进行中的出售报价。" };
  if (l.warTriggered) return { ok: false, message: "本轮已发动过竞价战。" };
  const active = l.offers.filter((o) => !o.withdrawn && o.id !== "release");
  if (active.length < 2)
    return { ok: false, message: "至少需要 2 份有效报价才能发动竞价战。" };
  if (!spendNegotiationTime(s, 30)) return { ok: false, message: "操作超时" };
  l.warTriggered = true;
  const top = active.slice().sort((a, b) => b.total - a.total)[0];
  const raised: string[] = [];
  const dropped: string[] = [];
  const cfoEdge = 0.04 * (s.staff.cfo.level || 1);
  const p = findPlayer(s, l.playerId);
  for (const o of active) {
    if (o === top) continue;
    const rel = s.director.relations;
    rel[o.buyer] = (rel[o.buyer] || 0) - 5;
    const cap = buyerCashCap(s, o);
    const funds = isFinite(cap) ? cap : top.total * 1.3;
    const targetBid = round1(
      Math.max(o.total * 1.12, top.total * (1.03 + cfoEdge)),
    );
    const ratio = o.total > 0 ? o.immediate / o.total : 1;
    const nextImm = round1(Math.min(targetBid, targetBid * ratio, funds));
    const preview = { ...o, total: targetBid, immediate: nextImm };
    const deal = p ? listingDeal(s, p, preview) : null;
    const blk = deal && worldDealBlock(s, deal);
    if (!blk && funds >= targetBid * 0.55 && rng() < 0.62 + cfoEdge) {
      o.total = targetBid;
      o.immediate = nextImm;
      if (o.immediate < o.total - 0.05) o.kind = "structured";
      if (o.futureSellOn) o.futureSellOn = round1(o.futureSellOn * 1.1);
      o.label = "竞价战跟涨";
      o.desc = formatOfferDesc(o);
      raised.push(`${o.buyer} 加价至 €${o.total}M`);
    } else {
      o.withdrawn = true;
      dropped.push(o.buyer);
    }
  }
  const msg = raised.length
    ? `竞价战奏效！${raised.join("；")}${dropped.length ? `（${dropped.join("、")} 退出竞争）` : ""}。`
    : `对手拒绝跟价（${dropped.join("、")} 退出），保留最高报价 ${top.buyer} €${top.total}M。`;
  return { ok: raised.length > 0, message: msg };
}

function raiseListing(s) {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const l = s.listing;
  if (!l) return { ok: false, message: "无挂牌报价。" };
  if (l.raised) return { ok: false, message: "本轮已抬过价。" };
  if (!l.offers.some((o) => !o.withdrawn && o.id !== "release"))
    return { ok: false, message: "当前暂无有效报价，无法抬价。" };
  if (!spendNegotiationTime(s, 30)) return { ok: false, message: "抬价超时" };
  l.raised = true;
  for (const buyer of new Set<string>(l.offers.map((o) => o.buyer))) {
    const rel = s.director.relations;
    rel[buyer] = (rel[buyer] || 0) - 10;
  }
  const prob = [0, 0.38, 0.65, 0.88][s.staff.cfo.level] || 0.38;
  if (rng() < prob) {
    const p = findPlayer(s, l.playerId);
    for (const o of l.offers) {
      if (o.id === "release" || o.id === "domino" || o.withdrawn) continue;
      const cap = buyerCashCap(s, o);
      const nextTotal = round1(o.total * 1.15);
      const nextImm = round1(
        Math.min(
          nextTotal,
          o.immediate * 1.15,
          isFinite(cap) ? cap : nextTotal,
        ),
      );
      const deal = p
        ? listingDeal(s, p, { ...o, total: nextTotal, immediate: nextImm })
        : null;
      if (deal && worldDealBlock(s, deal)) continue;
      o.total = nextTotal;
      o.immediate = nextImm;
      if (o.immediate < o.total - 0.05) o.kind = "structured";
      if (o.futureSellOn) o.futureSellOn = round1(o.futureSellOn * 1.15);
      o.desc = formatOfferDesc(o);
    }
    return {
      ok: true,
      message: `${s.staff.cfo.name} 抬价 15% 成功！全部报价上调（超出买方现款上限部分自动转为下季尾款）。`,
    };
  }
  const pid = l.playerId,
    nm = l.playerName;
  s.saleBlocked[pid] = true;
  s.listing = null;
  recordClubNews(s, "转会",
    "transfer",
    "卖人谈崩",
    `${nm} 抬价过猛导致交易告吹`,
    `买家撤回全部报价，${nm} 本窗口滞留队内。`,
    "bad",
  );
  return { ok: false, message: "抬价被识破谈崩！本窗口无法再次出售该球员。" };
}
// 出售预览和实际到账共用同一分成口径。分期只影响当期现金。
function saleAmounts(p, total: number, immediate: number, subsidyCost = 0) {
  const share =
    p.sellOnPercent > 0 ? round1((total * p.sellOnPercent) / 100) : 0;
  return {
    share,
    net: round1(immediate - share - subsidyCost),
    ffp: round1(total - share - subsidyCost),
  };
}

/* ---------- 卖人端球员拒走权（Sell-side Player Consent）与冗余合同遣散解约 ---------- */
function checkSellPlayerConsent(s, p, o) {
  if (!p || !o || o.id === "release" || !o.clubId)
    return { allowed: true, reasonCode: "city" as const, reason: "" };
  const buyerClub = CLUB_BY_ID[o.clubId];
  if (!buyerClub) return { allowed: true, reasonCode: "city" as const, reason: "" };
  const curRep = effectiveClubRep(s);
  const buyerRep = Number(
    worldReputation(s, buyerClub.club_id) || buyerClub.reputation || 6000,
  );
  const wantsOut = !!p.exitRequest || (p.contract_years || 1) <= 1;
  const subsidyPct = Number(o.wageSubsidyPct) || 0;
  const buyerRoster = worldRoster(s, buyerClub.club_id);
  const buyerAvgWage = buyerRoster.length
    ? buyerRoster.reduce((sum, x) => sum + (x.wage_k || 15), 0) /
      buyerRoster.length
    : 25;
  const effectiveOfferedWage =
    subsidyPct > 0
      ? p.wage_k
      : round1(Math.max(buyerAvgWage * 1.15, p.wage_k * (buyerRep / Math.max(3000, curRep))));

  // 1) 当打主力/核心拒绝被强推至声望落差 > 1200 的低级平台（除非已主动要求离队或合同年）
  if (
    !wantsOut &&
    curRep - buyerRep > 1200 &&
    (p.age || 25) < 31 &&
    (p.role_promise === "绝对核心" || p.role_promise === "常规主力")
  ) {
    return {
      allowed: false,
      reasonCode: "city" as const,
      reason: `不愿降级前往声望落差过大的 ${buyerClub.display_name}（可付忠诚奖安抚或改选同级买家）`,
    };
  }
  // 2) 未贴薪且买方平均薪资远低于当前合同（隐含大幅降薪），非 31+ 老将拒绝降薪离队
  if (
    !wantsOut &&
    subsidyPct === 0 &&
    (p.age || 25) < 31 &&
    effectiveOfferedWage < p.wage_k * 0.72 &&
    curRep - buyerRep > 800
  ) {
    return {
      allowed: false,
      reasonCode: "salary" as const,
      reason: `拒绝大幅降薪加盟 ${buyerClub.display_name}（可补薪和解或贴薪 25%–50% 重挂）`,
    };
  }
  // 3) 功勋留队目标或明确死敌拒绝直接转投
  if (rivalRefuses(s, { source_club_name: buyerClub.display_name })) {
    return {
      allowed: false,
      reasonCode: "city" as const,
      reason: `不愿直接转投死敌 ${buyerClub.display_name}`,
    };
  }
  const stayGoal = p.profile?.goal;
  if (
    !wantsOut &&
    stayGoal?.kind === "stay" &&
    stayGoal.club === s.clubId &&
    !stayGoal.done &&
    p.role_promise === "绝对核心" &&
    curRep - buyerRep > 1000
  ) {
    return {
      allowed: false,
      reasonCode: "city" as const,
      reason: `怀有留队功勋心愿，不愿离队转投 ${buyerClub.display_name}`,
    };
  }
  return { allowed: true, reasonCode: "city" as const, reason: "" };
}

function severanceCost(s, p): number {
  const q = terminationQuote(s, p);
  return q.ok ? q.fee : round1(Math.max(0.3, (Number(p?.wage_k) || 10) * 0.052 * Math.max(0.5, Number(p?.contract_years) || 1) * 0.62));
}

function acceptListing(s, offerId) {
  if (!isWindowOpen(s)) return { ok: false, message: "当前不在可交易窗口" };
  const l = s.listing;
  if (!l) return { ok: false, message: "无有效报价。" };
  const o = l.offers.find((x) => x.id === offerId && !x.withdrawn);
  if (!o) return { ok: false, message: "报价已失效或撤回。" };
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
  const subsidyCost = Number(o.subsidyCost) || 0;
  if (subsidyCost > 0 && usableCash(s) + o.immediate + 0.001 < subsidyCost)
    return {
      ok: false,
      message: `可用现金不足支付离队薪资补贴 €${subsidyCost}M。`,
    };
  const deal = listingDeal(s, p, o);
  const buyerBlock = deal && worldDealBlock(s, deal);
  if (buyerBlock) {
    if (buyerBlock === "首付款超出预算") {
      const cap = buyerCashCap(s, o);
      return {
        ok: false,
        message: `${o.buyer} 本窗可用现款仅 €${cap}M，无法支付 €${o.immediate}M 首付（可点击「还价」将首付调至 ≤ €${cap}M 分期成交）。`,
      };
    }
    return { ok: false, message: buyerBlock };
  }
  if (
    o.kind === "structured" &&
    l.acceptedByPlayer !== offerId &&
    (l.refusal?.offer === offerId || rng() >= o.chance)
  ) {
    const cause = refusalReasonFor(s, p, o);
    l.refusal = { offer: offerId, reason: cause.reason, detail: cause.detail };
    return { ok: false, message: cause.detail };
  }
  if (l.acceptedByPlayer !== offerId) {
    const consent = checkSellPlayerConsent(s, p, o);
    if (!consent.allowed) {
      l.refusal = {
        offer: offerId,
        reason: consent.reasonCode,
        detail: `${p.name} 拒绝加盟 ${o.buyer}（${consent.reason}）`,
      };
      return { ok: false, message: l.refusal.detail };
    }
  }
  if (p.role_promise === "绝对核心" || p.role_promise === "常规主力") {
    const wkSale = currentWindowKey(s);
    s.director.windowListedSales ??= {};
    s.director.windowListedSales[wkSale] =
      (s.director.windowListedSales[wkSale] || 0) + 1;
    if (s.director.windowListedSales[wkSale] === 3) {
      s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
      shiftFanMood(s, -1, "同窗频繁甩卖主力");
      addNews(
        s,
        "transfer",
        "市场警戒",
        "同窗大面积清洗主力引发市场与看台警惕",
        "本窗已连续挂牌出售 3 名常规主力，后续挂牌估值触发 −8% 议价折价，更衣室 −3、看台风向下调。",
        "warn",
      );
    }
  }
  const rest = round1(o.total - o.immediate);
  p.destination = o.buyer;
  removePlayer(s, l.playerId);
  if (s.director.transferStatus) delete s.director.transferStatus[l.playerId];
  if (Array.isArray(s.director.incomingOffers)) {
    s.director.incomingOffers = s.director.incomingOffers.filter(
      (item) => item.playerId !== l.playerId,
    );
  }
  if (deal) {
    fulfillPlayerGoal(s, p, deal.to);
    commitWorldDeal(s, deal);
  } else {
    outsideTransfer(s, p, "sale", o.total);
  }
  s.listing = null;
  pruneNegotiationsForPlayer(s, l.playerId);
  s.cash = round1(s.cash + o.immediate);
  s.ffpMargin = round1(s.ffpMargin + o.total);
  s.seasonStats.sold = round1((s.seasonStats.sold || 0) + o.total);
  recordLedger(s, `出售 ${p.name}`, o.immediate);
  if (subsidyCost > 0) {
    s.cash = round1(s.cash - subsidyCost);
    s.ffpMargin = round1(s.ffpMargin - subsidyCost);
    recordLedger(s, `离队薪资补贴·${p.name}`, -subsidyCost);
  }
  // D-01：买入时承诺的二次转会分成，按成交总价从现金与 FFP 中扣回。
  const {
    share: clawback,
    net: netCash,
    ffp: netFfp,
  } = saleAmounts(p, o.total, o.immediate, subsidyCost);
  if (clawback > 0) {
    s.cash = round1(s.cash - clawback);
    s.ffpMargin = round1(s.ffpMargin - clawback);
    recordLedger(s, "原东家二转分成", -clawback);
  }
  recordSigningSale(s, p, netFfp);
  const saleProfit = round1(netFfp - (p.cost || 0));
  if (
    typeof registerNemesis === "function" &&
    (p.cost || 0) >= 10 &&
    netFfp < (p.cost || 0) * 0.8
  ) {
    registerNemesis(s, {
      kind: "player",
      name: p.name,
      reason: "被低价甩卖离队",
      heat: netFfp < (p.cost || 0) * 0.6 ? 2 : 1,
    });
  }
  if (typeof hasPerk === "function" && hasPerk(s, "trade_midas") && saleProfit >= 15) {
    s.trust = clamp(s.trust + 4, 0, 100);
    if (s.career) s.career.reputation = clamp((s.career.reputation || 60) + 2, 0, 100);
    pushTurnRecap(s, `天赋【点石成金·宗师】生效：出售 ${p.name} 净赚 €${saleProfit}M，信任 +4、声望 +2！`);
  }
  if (typeof recordHighlightMoment === "function" && (o.total >= 30 || saleProfit >= 15)) {
    recordHighlightMoment(s, {
      kind: "profit",
      kicker: "欧洲足球报 · 黑店财经专刊",
      headline: `神级套现！€${round1(o.total)}M 高价送走 ${p.name}`,
      subline: `买家 ${o.buyer} ｜ 本笔净溢价 ${saleProfit >= 0 ? "+" : ""}€${saleProfit}M`,
      metrics: [
        `成交总价：€${round1(o.total)}M`,
        `即期到账：€${round1(netCash)}M`,
        `账面盈利：${saleProfit >= 0 ? "+" : ""}€${saleProfit}M`,
        `当前可用预算：€${round1(usableCash(s))}M`,
      ],
      quote: `${s.clubName} 总监再次在转会市场完成教科书级高卖套现，账房笑开了花！`,
      fanQuote: `€${round1(o.total)}M 卖给 ${o.buyer}？欧洲第一黑店实至名归！`,
      tone: "amber",
    });
  }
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
  // 记录二转与/或优先回购条款。待第三方成交或玩家主动折现变现时结算。
  if (o.futureSellOn || o.resaleShare || o.buybackPrice) {
    p.resale = {
      price: o.buybackPrice || round1(o.total * 1.1),
      share: o.resaleShare ?? (o.futureSellOn ? 0.3 : 0),
    };
    if (deal && p.resale.share > 0) {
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
  remember(s, "转出至" + o.buyer + " · 总价 €" + o.total + "M，首付 €" +
    o.immediate + "M，分期 €" + round1(o.total - o.immediate) + "M，二转支出 €" +
    clawback + "M，原周薪 €" + p.wage_k + "K，原合同剩余 " + p.contract_years +
    " 年", p, "转会", undefined, o.total >= 30);
  addNews(
    s,
    "transfer",
    "球员转出",
    `${p.name} 转会 ${o.buyer}`,
    `${o.label}：现收入 €${netCash}M，FFP +€${netFfp}M${subsidyCost > 0 ? `（含薪资补贴 −€${subsidyCost}M）` : ""}${clawback > 0 ? `（已扣原东家二转分成 €${clawback}M）` : ""}${ownerNote ? `；${ownerNote}` : ""}。`,
    "neutral",
  );
  syncDominion(s);
  checkFailures(s);
  return {
    ok: true,
    message: `${p.name} 售出！现金 +€${netCash}M，FFP +€${netFfp}M${subsidyCost > 0 ? `（含薪资补贴 −€${subsidyCost}M）` : ""}${clawback > 0 ? `（原东家二转分成 −€${clawback}M）` : ""}。${ownerNote ? `${ownerNote}。` : ""}`,
  };
}
function cancelListing(s) {
  // 挂牌界面整体撤回时，按真实收到的最高有效报价记录拒售原因。
  const active = (s.listing?.offers || []).filter((o) => !o.withdrawn);
  if (active.length && isWindowOpen(s)) {
    const best = active.slice().sort((a, b) => b.total - a.total)[0];
    return refuseBid(s, best.id);
  }
  if (s.listing?.fromIncomingUid && Array.isArray(s.director?.incomingOffers)) {
    const uid = s.listing.fromIncomingUid;
    s.director.incomingOffers = s.director.incomingOffers.filter(
      (item) => item.uid !== uid,
    );
  }
  s.listing = null;
  return { ok: true, message: "已撤回挂牌。" };
}

// 一线队协商解约（Mutual Termination）：清洗高薪毒药合同与多余名额
function terminationQuote(s, p) {
  if (!s || !p) return { ok: false, fee: 0, reason: "球员不存在" };
  if (p.incoming) return { ok: false, fee: 0, reason: "租入球员不能解约" };
  if (s.squad.length <= 4)
    return { ok: false, fee: 0, reason: "核心阵容至少保留 4 人" };
  if (powerStage(s) >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT))
    return { ok: false, fee: 0, reason: "权力瓜分阶段禁止解约主帅嫡系" };
  if (s.inboxEvents.some((e) => e.args?.pid === p.player_id))
    return { ok: false, fee: 0, reason: "请先处理该球员的待办事件" };
  const cfoLv = s.staff?.cfo?.level || 1;
  const years = Math.max(0.5, Number(p.contract_years) || 1);
  const rate = clamp(0.68 - 0.06 * cfoLv - (p.age >= 32 ? 0.1 : 0), 0.35, 0.7);
  const fee = round1(Math.max(0.3, p.wage_k * 0.052 * years * rate));
  return { ok: true, fee, rate, annualSaved: round1(p.wage_k * 0.052) };
}

function terminatePlayerContract(s, playerId: string) {
  if (!s || s.gameOver || s.audit || footballWorld(s)?.unemployed)
    return { ok: false, message: "当前阶段无法办理协商解约。" };
  const isColdListing =
    s.listing?.playerId === playerId &&
    (s.listing.coldMarket || !s.listing.offers?.length);
  if (s.listing?.playerId === playerId && !isColdListing) {
    return { ok: false, message: "请先结束该球员当前的出售谈判。" };
  }
  if (s.negotiation?.mode === "renew" && s.negotiation.playerId === playerId)
    return { ok: false, message: "请先结束该球员当前的续约谈判。" };
  const p = findPlayer(s, playerId);
  if (!p) return { ok: false, message: "球员不在一线队中。" };
  const q = terminationQuote(s, p);
  if (!q.ok) return { ok: false, message: q.reason };
  if (usableCash(s) + 0.001 < q.fee)
    return { ok: false, message: `可用现金不足支付解约赔偿金 €${q.fee}M。` };
  if (isColdListing) s.listing = null;
  s.cash = round1(s.cash - q.fee);
  s.ffpMargin = round1(s.ffpMargin - q.fee);
  recordLedger(s, `协商解约·${p.name}`, -q.fee);
  const freedWage = p.wage_k;
  p.destination = "协商解约（自由身）";
  removePlayer(s, playerId);
  pruneNegotiationsForPlayer(s, playerId);
  if (s.director.transferStatus) delete s.director.transferStatus[playerId];
  if (Array.isArray(s.director.incomingOffers)) {
    s.director.incomingOffers = s.director.incomingOffers.filter(
      (item) => item.playerId !== playerId,
    );
  }
  footballWorld(s).owners[worldPersonKey(p)] = "external";
  if (!p.retired && p.age <= 39) {
    const pool = (s.director.worldFreeAgents ??= []);
    if (!pool.some((x) => x.source_uid === p.source_uid && x.name === p.name)) {
      pool.unshift({
        ...copy(p),
        contract_years: 0,
        offer_wage_k: round1(Math.max(5, p.wage_k * 0.7)),
      });
      if (pool.length > 40) pool.pop();
    }
  }
  if (isBelovedPlayer(p)) shiftFanMood(s, -1, `解约标志球员 ${p.name}`);
  recordClubNews(s, "转会",
    "transfer",
    "协商解约",
    `${p.name} 提前解约离队`,
    `支付违约金 €${q.fee}M，释放周薪 €${freedWage}K/周（年省 €${q.annualSaved}M）。`,
    "warn",
  );
  syncDominion(s);
  return {
    ok: true,
    message: `已与 ${p.name} 协商解约（赔付 €${q.fee}M，释放周薪 €${freedWage}K/周）。`,
  };
}

// 主动变现二转分成条款（Sell Clause）：按折现价立刻卖回给持有俱乐部换现金与 FFP
function sellOnCashoutValue(s, p) {
  if (!p?.resale || !(p.resale.share > 0) || p.retired) return 0;
  const member = worldMember(s, worldPersonKey(p));
  const curVal = member?.player?.market_value_m ?? calcMarketValue(p);
  const mult = typeof hasPerk === "function" && hasPerk(s, "trade_youth_gold") ? 0.616 : 0.55;
  return round1(Math.max(1, curVal * p.resale.share * mult));
}

function cashoutSellOnClause(s, formerId: string) {
  if (!s || s.gameOver || s.audit || footballWorld(s)?.unemployed)
    return { ok: false, message: "当前阶段无法变现二转条款。" };
  const p = (s.world?.former || []).find(
    (x) => x.player_id === formerId && x.resale && x.resale.share > 0,
  );
  if (!p) return { ok: false, message: "未找到可折现的二转分成条款。" };
  if (p.retired || footballWorld(s).owners[worldPersonKey(p)] === "retired")
    return { ok: false, message: "该旧将已退役，条款已失效。" };
  const payout = sellOnCashoutValue(s, p);
  const key = worldPersonKey(p);
  const sim = footballWorld(s);
  if (sim.shares?.[key]) delete sim.shares[key];
  delete p.resale;
  tourRevenue(s, payout, `提前买断二转条款·${p.name}`);
  s.seasonStats.sold = round1((s.seasonStats.sold || 0) + payout);
  recordClubNews(s, "财政",
    "finance",
    "二转套现",
    `提前变现 ${p.name} 二转条款 +€${payout}M`,
    `已将未来二转分成权折现卖回，现金与 FFP 实时入账 +€${payout}M。`,
    "good",
  );
  return {
    ok: true,
    message: `已提前变现 ${p.name} 二转条款，到账 +€${payout}M（计入 FFP）！`,
  };
}

// 活态世界主动求购：转会窗开启时，AI 俱乐部按声望/预算主动对玩家挂牌球员及非挂牌妖人/合同年主力递交正式报价！
function generateIncomingOffers(s) {
  if (!s || s.gameOver || ![3, 4, 8].includes(s.round)) return [];
  const key = currentWindowKey(s) + "-r" + s.round;
  if (s.director.incomingOfferKey === key)
    return s.director.incomingOffers || [];
  s.director.incomingOfferKey = key;
  const r = seasonRandom(s, "incoming-offers-" + key);
  const existing = (s.director.incomingOffers || []).filter((item) => {
    const p = findPlayer(s, item.playerId);
    return p && !p.incoming && item.window === currentWindowKey(s);
  });
  const stage = powerStage(s);
  const eligible = (p) =>
    !p.incoming &&
    !s.saleBlocked[p.player_id] &&
    !(stage >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT)) &&
    !s.inboxEvents.some((e) => e.args?.pid === p.player_id) &&
    !existing.some((x) => x.playerId === p.player_id);

  const targets: {
    player: any;
    kind: "listed" | "loan" | "unsolicited";
    tag: string;
  }[] = [];
  // 1) 优先响应玩家标记的「挂牌出售」和「挂牌外租」球员（本窗新援仅响应外租，不触发二次永久求购）
  for (const p of s.squad) {
    if (!eligible(p)) continue;
    const st = getTransferStatus(s, p.player_id);
    if (st.status === "listed" && !isSameWindowTransferred(s, p))
      targets.push({ player: p, kind: "listed", tag: "响应挂牌求购" });
    else if (st.status === "loan")
      targets.push({ player: p, kind: "loan", tag: "响应外租意向" });
  }
  // 2) 非挂牌主动砸人：挑 1 名高潜 U23 妖人、合同年主力或高身价当打核心（跳过「非卖品」与本窗刚加盟新援）
  const decorated = new Set(s.squad.filter(p => playerHonorEffects(s, p).sought));
  const unsolicitedPool = s.squad
    .filter(
      (p) =>
        eligible(p) &&
        !isSameWindowTransferred(s, p) &&
        getTransferStatus(s, p.player_id).status === "normal" &&
        ((p.age <= 23 && (p.potential || p.ability) >= 78) ||
          p.contract_years === 1 ||
          p.ability >= 78 || decorated.has(p)),
    )
    .sort((a, b) => b.market_value_m - a.market_value_m);
  // 荣誉球员多一份抽签权，仍受非卖品、转会保护和买方财务条件约束。
  const watched = unsolicitedPool.filter(p => decorated.has(p));
  const shortlist = unsolicitedPool.slice(0, 4).concat(watched);
  if (shortlist.length && s.squad.length > 6 && r() < (watched.length ? 0.8 : 0.72)) {
    const pick = shortlist[Math.floor(r() * shortlist.length)];
    const tag =
      decorated.has(pick) ? "荣誉球员引来挖角" :
      pick.age <= 23 && (pick.potential || pick.ability) >= 78
        ? "豪门重金挖妖人"
        : pick.contract_years === 1
          ? "趁合同年低价挖角"
          : "主动求购主力";
    targets.push({ player: pick, kind: "unsolicited", tag });
  }

  let seq = existing.length;
  for (const item of targets.slice(0, 3)) {
    const p = item.player;
    if (item.kind === "loan") {
      const loanBids = getLoanOutOffers(s, p.player_id);
      if (!loanBids.length) continue;
      const chosen = loanBids[Math.min(1, loanBids.length - 1)] || loanBids[0];
      existing.push({
        uid: `inc_${s.season}_${s.round}_${++seq}`,
        window: currentWindowKey(s),
        type: "loan",
        playerId: p.player_id,
        playerName: p.name,
        position: p.position,
        age: p.age,
        buyer: chosen.club,
        clubId: chosen.clubId,
        tag: item.tag,
        loanOffer: chosen,
        total: chosen.buyoutPrice || 0,
        desc: `${chosen.club} 发来外租报价：${chosen.label}（${chosen.desc}）`,
      });
      continue;
    }
    const baseVal = p.market_value_m;
    const mult =
      item.kind === "unsolicited"
        ? p.contract_years === 1
          ? 0.85 + r() * 0.15
          : 1.05 + r() * 0.25
        : 0.9 + r() * 0.2;
    const fee = round1(Math.max(1, baseVal * mult));
    const buyers = matchBuyerClubs(s, p, {
      minBudget: Math.max(1, fee * 0.55),
      minCount: 2,
    }).filter((c) => {
      const cash =
        footballWorld(s).clubs[c.club_id]?.cash ?? c.finance.transfer_budget_m;
      if (cash < fee * 0.5) return false;
      if ((s.director.relations[c.display_name] || 0) <= -40) return false;
      if (
        typeof evaluateBuyerDemand === "function" &&
        !evaluateBuyerDemand(s, c.club_id, p, p.wage_k).eligible
      ) {
        return false;
      }
      const testImm = cash < fee ? round1(Math.min(fee * 0.6, cash)) : fee;
      const testDeal = marketDeal(
        s,
        p,
        s.clubId,
        c.club_id,
        fee,
        testImm,
        p.wage_k,
        3,
        p.role_promise,
      );
      return !worldDealBlock(s, testDeal);
    });
    if (!buyers.length) continue;
    if (item.kind === "unsolicited" && decorated.has(p)) {
      buyers.sort((a, b) => worldReputation(s, b.club_id) - worldReputation(s, a.club_id));
    }
    const buyer = buyers[Math.floor(r() * Math.min(3, buyers.length))];
    const buyerCash =
      footballWorld(s).clubs[buyer.club_id]?.cash ??
      buyer.finance.transfer_budget_m;
    const isStruct = buyerCash < fee || r() < 0.4;
    const imm = isStruct ? round1(Math.min(fee * 0.6, buyerCash)) : fee;
    // 只有新发出的正式求购重置冷静期，旧报价和租借询问不延后复评。
    if (p.exitRequest?.rejected) p.exitRequest.resolveAfter = worldTurn(s) + 4;
    existing.push({
      uid: `inc_${s.season}_${s.round}_${++seq}`,
      window: currentWindowKey(s),
      type: "transfer",
      playerId: p.player_id,
      playerName: p.name,
      position: p.position,
      age: p.age,
      buyer: buyer.display_name,
      clubId: buyer.club_id,
      tag: item.tag,
      kind: isStruct ? "structured" : "cash",
      total: fee,
      immediate: imm,
      desc: `${buyer.display_name} 正式报价 €${fee}M${isStruct ? `（首付 €${imm}M + 下季尾款）` : "（现金全款）"}求购 ${p.name}（现身价 €${p.market_value_m}M）。`,
    });
  }
  s.director.incomingOffers = existing;
  if (existing.length) {
    addNews(
      s,
      "transfer",
      "收到求购报价",
      `本窗收到 ${existing.length} 份俱乐部主动报价`,
      existing.map((x) => `${x.buyer} 求购 ${x.playerName}`).join("；") +
        "。请前往「阵容转会 → 报价与租借」谈判或拒绝。",
      "info",
    );
  }
  return existing;
}

// 打开一份主动求购进入统一卖人谈判/还价桌（或在租借报价时直接执行外租）
function openIncomingOffer(s, uid: string) {
  if (!isWindowOpen(s)) return { ok: false, message: "转会窗未开放。" };
  const list = s.director.incomingOffers || [];
  const idx = list.findIndex((x) => x.uid === uid);
  if (idx < 0) return { ok: false, message: "该报价已过期。" };
  const item = list[idx];
  const p = findPlayer(s, item.playerId);
  if (!p || p.incoming) {
    list.splice(idx, 1);
    return { ok: false, message: "球员已不在队中。" };
  }
  if (item.type === "loan") {
    const res = loanOutPlayer(s, p.player_id, item.loanOffer);
    if (res.ok) list.splice(idx, 1);
    return res;
  }
  if (isSameWindowTransferred(s, p)) {
    list.splice(idx, 1);
    return {
      ok: false,
      message: "本转会窗刚加盟的新援不可同窗二次永久出售，该报价已失效。",
    };
  }
  if (
    s.listing &&
    s.listing.playerId !== p.player_id &&
    allActiveListings(s).length >= MAX_PARALLEL_LISTINGS
  ) {
    return {
      ok: false,
      message: `最多同时进行 ${MAX_PARALLEL_LISTINGS} 组出售谈判，请先完成或撤回其中一组。`,
    };
  }
  if (s.listing && s.listing.playerId !== p.player_id) parkActiveListing(s);
  if (Array.isArray(s.listings)) {
    s.listings = s.listings.filter((x) => x.playerId !== p.player_id);
  }
  const buildIncomingSaleOffer = (src): SaleOffer | null => {
    const o: SaleOffer = {
      id: "incoming_" + src.uid,
      kind: src.kind === "structured" ? "structured" : "cash",
      buyer: src.buyer,
      clubId: src.clubId,
      total: src.total,
      immediate: src.immediate,
      chance: src.kind === "structured" ? 0.78 : 1,
      origin: "incoming",
      label: src.tag,
    };
    const cap = buyerCashCap(s, o);
    if (isFinite(cap) && o.immediate > cap) {
      if (cap < o.total * 0.4) return null;
      o.immediate = round1(Math.min(o.total, cap));
      o.kind = "structured";
      o.chance = 0.78;
    }
    const deal = listingDeal(s, p, o);
    if (deal && worldDealBlock(s, deal)) return null;
    o.desc = formatOfferDesc(o);
    return o;
  };
  const primaryOffer = buildIncomingSaleOffer(item);
  if (!primaryOffer) {
    list.splice(idx, 1);
    return {
      ok: false,
      message: `${item.buyer} 本窗可用预算或名额已变化，该主动报价自动失效。`,
    };
  }
  // 若该球员本窗还有其他主动报价，一并汇入谈判桌方便直接发动竞价战！
  const samePlayer = list.filter(
    (x) => x.uid !== uid && x.playerId === p.player_id && x.type === "transfer",
  );
  const offers: SaleOffer[] = [primaryOffer];
  for (const extra of samePlayer) {
    const eo = buildIncomingSaleOffer(extra);
    if (eo) offers.push(eo);
  }
  s.listing = {
    playerId: p.player_id,
    playerName: p.name,
    value: p.market_value_m,
    pricing: lockPrice(s, p, "sell"),
    hypeApplied: false,
    raised: false,
    warTriggered: false,
    counter: null,
    fromIncomingUid: uid,
    offers,
  };
  return {
    ok: true,
    message: `已打开 ${item.buyer} 对 ${p.name} 的正式报价，可直接接受、定向还价或拒绝。`,
  };
}

function declineIncomingOffer(s, uid: string) {
  const list = s.director.incomingOffers || [];
  const idx = list.findIndex((x) => x.uid === uid);
  if (idx < 0) return { ok: false, message: "报价已处理。" };
  const item = list.splice(idx, 1)[0];
  const p = findPlayer(s, item.playerId);
  if (!p || item.type === "loan") {
    return {
      ok: true,
      message: `已拒绝 ${item.buyer} 对 ${item.playerName} 的报价。`,
    };
  }
  // 拒绝主动求购同样接入 bidAppeal 意愿判定（高价/梦想球队被拒可能引发离队申请！）
  const tempListing = {
    playerId: p.player_id,
    value: p.market_value_m,
    pricing: lockPrice(s, p, "sell"),
    offers: [],
  };
  const interest = bidAppeal(s, p, tempListing, {
    id: item.uid,
    buyer: item.buyer,
    total: item.total,
  });
  if (!interest) {
    return {
      ok: true,
      message: `已拒绝 ${item.buyer} 报价，${p.name} 保持专注。`,
    };
  }
  const req = requestDeparture(
    s,
    p,
    "offer",
    `${interest}，俱乐部拒绝${item.buyer}的 €${item.total}M 报价`,
  );
  if (req) noteRejectedOffer(s, req, item);
  return {
    ok: true,
    message: req
      ? `${p.name} ${interest}，对拒绝 ${item.buyer} 报价不满并申请离队！`
      : `已拒绝 ${item.buyer} 报价，双方仍在和解期。`,
  };
}
