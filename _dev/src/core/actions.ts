/* ============================================================
 * 足球总监模拟器 · 总监 2 AP 主动行动系统（自 engine.ts 拆出）
 * ============================================================ */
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

// 页面预览与派遣确认共用费用和资格，不能从外交分推断减免。
function scoutTripQuote(s, reg) {
  const partnerDiscount = !!s.world.contracts.partner;
  const cost = round1(partnerDiscount ? Math.max(1, reg.cost - 1) : reg.cost);
  const remaining = scoutRegionRemaining(s, reg.id);
  const block = s.apUsesThisRound["scout_" + reg.id]
    ? "本回合已派遣"
    : s.ap < 1
      ? "AP 不足"
      : usableCash(s) + 0.001 < cost
        ? "预算不足"
        : "";
  return { partnerDiscount, cost, remaining, block };
}
function apScoutRegion(s, regionId) {
  const reg = SCOUT_REGIONS.find((r) => r.id === regionId);
  if (!reg) return { ok: false, message: "未知球探大区。" };
  const { cost, partnerDiscount, remaining, block } = scoutTripQuote(s, reg);
  if (block) return { ok: false, message: reg.name + " · " + block };
  const pay = consumeAp(s, 1, cost);
  if (!pay.ok) return pay;
  s.apUsesThisRound["scout_" + regionId] = true;
  recordLedger(s, `定向球探·${reg.name}`, -cost);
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
    `考察费 €${cost}M${partnerDiscount ? "（卫星队合作减免 €1M）" : ""}，下回合将带回 1 名可谈判的新目标（真实库尚余 ${remaining} 人，发掘完后青训网络仍会持续产出新星）！`,
    "info",
  );
  return {
    ok: true,
    message: `球探已出发前往${reg.name}（−1 AP，−€${cost}M），下回合新目标上架！`,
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
  breakLosingStreak(s);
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
    s.mediaBuffs.buyDiscount = s.career.director.skills.press ? 0.15 : 0.1;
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
  if (rng() < (s.career.director.skills.press ? (1 + prob) / 2 : prob)) {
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
    message: "放风失败遭反噬！更衣室 −6，消息来源受到质疑（−1 AP）。",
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
