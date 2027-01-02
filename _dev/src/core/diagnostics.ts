// 风险分用于给管理动作排序，绝不回写球队状态，也不作为比赛战力加成。
type DirectorAction = "market" | "coach" | "medical" | "renew" | "talk" | "finance";
interface DirectorDimension {
  id: string;
  title: string;
  risk: number;
  lines: string[];
  action: DirectorAction;
  playerId?: string;
}

function directorDiagnostics(s) {
  // 与 powerBreakdown 复用同一联赛选人、备战和中立场口径，不假设下一场对手。
  const side = matchSide(s, s.clubId, s.league, false);
  const factors = computeSidePower(side, { points: matchPreparation(s) });
  const { sel, honors } = side;
  const preview = coachLineupPreview(s, s.coach, sel);
  const percentage = (rate: number) => round1(rate * 100) + "%";
  const prime = sel.xi.filter(p => p.age >= 23 && p.age <= 28).length;
  const injuries = s.squad.filter(p => p.injuredRounds > 0).length;
  const banned = s.squad.filter(p => isSuspended(s, p, "league")).length;
  const medical = facilityLevel(s, "medical");
  const coach = s.coach;
  const divergence = s.director.tacticalDivergence ?? 0;
  const promises = s.world.promises;
  const recruit = promises.find(q => q.kind === "recruit_fit" && q.status === "进行中");
  // 未到期、客观失效的承诺不进入履约率分母。
  const kept = promises.filter(q => q.status === "兑现").length;
  const broken = promises.filter(q => q.status === "违约").length;
  const settled = kept + broken;
  const factions = factionOverview(s).list.filter(f => f.count && f.stance === "coach");
  const captain = findPlayer(s, s.director.captain);
  const unhappy = s.squad.find(p => p.profile?.grievance || p.payClaim);
  const wagePct = round1(100 * totalWage(s) / Math.max(1, s.wageCap));
  const anchor = s.director.wageAnchor;
  const wagePressure = anchor && s.season <= anchor.untilSeason ? anchor.surchargePct : 0;
  const expiring = s.squad.filter(p =>
    !p.incoming && p.contract_years <= 1 && p.role_promise === "绝对核心",
  ).sort(byAbilityDesc);
  const forecast = financialStatementSummary(s).forecast;
  const leversUsed = FINANCIAL_LEVERS.filter(lever => leverStatus(s, lever.id).used).length;
  // 应付合计还含转会分期，单列转播质押全期余额。下季还款已在现金预测内扣过。
  const leverDebt = round1(s.payables
    .filter(payment => payment.source === "tv_rights")
    .reduce((sum, payment) => sum + payment.amount, 0));
  const stand = fanBand(side.support);
  // 只计已报名、健康、能自然胜任的中轴球员。人数刚好等于首发需求也没有替补。
  const axis = ["门将", "中卫", "后腰"].map(position => {
    const need = Math.max(1, sel.slots.filter(slot => slot.scoutPos === position).length);
    const count = side.roster.filter(p =>
      !isPlayerOut(s, p) && positionProficiency(p, position) >= NATURAL_PROFICIENCY,
    ).length;
    return { position, need, count };
  });
  const assets = swapCandidates(s).filter(p =>
    !sel.xi.includes(p) || p.honorPct > 0,
  );
  // 卖方、位置需求和解约金条款都会影响折抵，这里只给出资产身价。
  const swapCount = assets.length;
  const swapValue = round1(assets.reduce((sum, p) => sum + p.market_value_m, 0));
  const u21 = s.squad.filter(p => p.age <= 21).length;
  const loans = s.loanedPlayers.length;
  const dimensions: DirectorDimension[] = [
    {
      id: "lineup", title: "阵容硬实力与结构", action: "market",
      risk: -factors.posPenalty * 10,
      lines: [
        `首发 ${side.xiBase} · 替补 ${side.benchBonus} · 位置 ${factors.posPenalty} 分`,
        `客串 ${sel.guestCount} 人 · 空缺 ${sel.missingCount} 席 · 23–28 岁占首发 ${percentage(prime / Math.max(1, sel.xi.length))}`,
      ],
    },
    {
      id: "fit", title: "战术体系匹配度", action: "market",
      risk: (100 - preview.fitPct) / 2 + (1 - side.fit) * 50 + (divergence >= 4 ? 25 : 0),
      lines: [
        `战术适配 ${percentage(side.fit)} · ${preview.code} 班底契合 ${preview.fitPct}%`,
        `路线分歧 ${divergence} 分${divergence >= 4 ? " · 已达预警线" : ""}`,
        ...(recruit ? [`待兑现补强 · ${recruit.condition}`] : []),
      ],
    },
    {
      id: "coach", title: "主帅权威与协同", action: "coach",
      risk: coach ? Math.max(0, 60 - coach.relation) + 15 * powerStage(s) + 10 * side.form.settling : 100,
      lines: coach ? [
        `能力 ${side.coachAbility} · 关系 ${coach.relation} · 话语权 ${coach.power}`,
        `换帅磨合剩 ${side.form.settling} 场 · 赛前适应剩 ${s.director.adapt ?? 0} 场`,
      ] : ["帅位空缺"],
    },
    {
      id: "medical", title: "医疗、体能与负荷", action: "medical",
      risk: factors.physical * 5 + injuries * 10 + banned * 8,
      lines: [
        `医疗中心 Lv.${medical} · 伤病 ${injuries} 人${banned ? ` · 停赛 ${banned} 人` : ""}`,
        `首发损耗 ${percentage(side.wear)} · 体能与锐度扣 ${round1(factors.physical)} 分`,
      ],
    },
    {
      id: "contract", title: "合同安全与薪资公平", action: "renew",
      playerId: expiring[0]?.player_id,
      risk: expiring.length * 25 + Math.max(0, wagePct - 90) * 2 + wagePressure,
      lines: [
        `合同年核心 ${expiring.length} 人 · 周薪帽 ${wagePct}%`,
        wagePressure ? `薪资锚定 · 核心续约索薪上浮 ${wagePressure}%` : "暂无薪资锚定",
      ],
    },
    {
      id: "locker", title: "更衣室生态与领袖", action: "talk",
      playerId: (unhappy ?? captain ?? s.squad[0])?.player_id,
      risk: Math.max(0, 65 - side.locker) + (settled ? 30 * broken / settled : 0)
        + (captain ? 0 : 10) + (factions.length >= 2 ? 15 : 0),
      lines: [
        `稳定 ${side.locker} · ${settled ? "承诺兑现 " + percentage(kept / settled) : "暂无已结算承诺"}`,
        `队长 ${captain?.name ?? "空缺"} · ${factions.length} 个派系支持主帅`,
      ],
    },
    {
      id: "finance", title: "设施、财政杠杆与外部保障", action: "finance",
      risk: leversUsed * 8 + Math.max(0, -s.ffpMargin) * 2
        + Math.max(0, -forecast.projectedCash) * 2 + Math.max(0, forecast.nextPayable - forecast.nextReceivable),
      lines: [
        `训练 Lv.${facilityLevel(s, "training")} · 看台${stand.label} · 主场 ${percentage(stand.home)}`,
        `FFP 余量 €${s.ffpMargin}M · 杠杆占用 ${leversUsed}/${FINANCIAL_LEVERS.length}`,
        `转播质押待偿合计 €${leverDebt}M · 下季全部应付 €${forecast.nextPayable}M`,
        `下季应收 €${forecast.nextReceivable}M · 预计季末${forecast.projectedCash < 0 ? "现金缺口" : "现金"} €${Math.abs(forecast.projectedCash)}M`,
      ],
    },
    {
      id: "depth", title: "位置冗余、互换与梯队", action: "market",
      risk: axis.reduce((sum, item) => sum + (item.count < item.need ? 35 : item.count === item.need ? 20 : 0), 0)
        + (swapCount ? 0 : 10) + (u21 + loans ? 0 : 10),
      lines: [
        axis.map(a => `${a.position} ${a.count}${a.count < a.need ? " 缺人" : a.count === a.need ? " 无替补" : ""}`).join(" · "),
        `可互换替补或荣誉溢价球员 ${swapCount} 人 · 身价 €${swapValue}M，折抵看卖方需求`,
        `U21 ${u21} 人 · 外租 ${loans} 人`,
      ],
    },
  ];
  for (const item of dimensions) item.risk = clamp(Math.round(item.risk), 0, 100);
  const top = dimensions.slice().sort((a, b) => b.risk - a.risk).slice(0, 3);
  const composition = [
    `首发 ${side.xiBase} + 替补 ${side.benchBonus} + 主帅 ${round1(side.coachAbility * 0.85)}`,
    `战术 ${percentage(factors.tactics)} · 士气 ${percentage(factors.morale)} · 场地 ${percentage(factors.venue)}`,
    `势头 ${percentage(factors.momentum)} · 动力 ${percentage(factors.motivation)} · 备战 ${round1(factors.points)} 分`,
    `基准 ${round1(factors.basePower)} · 综合状态 ${percentage(factors.softRate)} · 调整后 ${round1(factors.softPower)}`,
    `体能扣 ${round1(factors.physical)} · 位置扣 ${-factors.posPenalty} · 战力 ${factors.power}`,
  ];
  const labels = [
    ...(honors.buffer ? [`赢家心态 · 关键战或逆风抗压 ${percentage(honors.buffer)}`] : []),
    ...(honors.saturated ? [`荣誉饱和倾向 ${honors.saturated} 人 · 当前动力修正 ${percentage(honors.motivation)}`] : []),
    ...(honors.targeted ? [`${honors.defending ? "卫冕" : "豪门"}被针对 · 联赛基础压力 ${percentage(honors.targeted)}`] : []),
    ...(honors.attraction ? [`荣誉吸引力 +${honors.attraction}`] : []),
  ];
  return {
    power: factors.power, factors, composition, dimensions, top, labels, honors,
    leversUsed, leverDebt, forecast, swapCount, swapValue,
    summary: seasonPowerSummary(s),
  };
}

// 从本季实际赛段记录按场次加权；空档或旧档不拿当前阵容补造历史数据。
function seasonPowerSummary(s) {
  let matches = 0;
  let physical = 0;
  let position = 0;
  let prep = 0;
  for (const report of s.director.leagueReports ?? []) {
    if (report.season !== s.season) continue;
    const games = report.results.length;
    matches += games;
    physical += report.fatiguePenalty * games;
    position += report.positionLoss * games;
    prep += report.prep * games;
  }
  if (!matches) return "";
  return [
    `本季 ${matches} 场联赛 · 体能与锐度场均扣 ${round1(physical / matches)} 分`,
    `赛段阵容位置场均扣 ${round1(-position / matches)} 分`,
    `热身备战场均 ${round1(prep / matches)} 分`,
  ].join(" · ");
}
