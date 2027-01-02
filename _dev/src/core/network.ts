const agencies = ["北岸体育", "绿茵联合", "环球经纪"];
const agencyPerkThreshold = 2;
const poachRetentionFee = 3;
function agencyOf(p) {
  return Math.floor(
    stableUnitHash(sourceUidOf(p) || p.player_id || p.id) * agencies.length,
  );
}

function agencyFee(s, n) {
  const t = getTargetDef(s, n.targetId);
  const favor = t ? s.career.director.agents[agencyOf(t)] : 0;
  const rate = favor >= agencyPerkThreshold ? 0.75 : 1;
  return round1((n.commission || 0) * rate);
}

// 三家公司共享同一个世界回合，转任和待业也不会重置本轮的联络名额。
function agencyContactBlock(s) {
  if (s.career.director.lastAgent === worldTurn(s)) return "本轮已联系经纪人";
  if (deadlineBlocked(s)) return "截止日已暂停或结束";
  return "";
}

function callAgent(s, index: number) {
  const block = agencyContactBlock(s);
  if (block) return { ok: false, message: block };
  if (!agencies[index]) return { ok: false, message: "请选择经纪公司" };
  const cost = consumeAp(s, 1, 0);
  if (!cost.ok) return cost;
  const d = s.career.director;
  d.lastAgent = worldTurn(s);
  d.agents[index]++;
  let message = "已建立联系";
  if (d.agents[index] >= agencyPerkThreshold) {
    const free = s.bosmanTargets.find(
      (x) =>
        agencyOf(x) === index &&
        s.round === 8 &&
        !x.signed &&
        !x.lost &&
        transferWillingness(s, x).allowed,
    );
    const client = free ? null : pickAgentRecommendation(s, index);
    if (free) {
      free.rival = 0.9;
      message = free.name + " 倾向加盟，常规报价即可";
    } else if (client) {
      const tacName = s.coach ? tacticalFamily(s.coach.tactic) : "现有体系";
      const renownLbl = playerRenownMeta(client).label;
      message = `精准推荐 ${client.name}（${renownLbl} · 契合${tacName}），已解锁详细报告`;
      freezeEstimate(s, client).revealed = true;
      if (!s.director.inspected.includes(client.player_id))
        s.director.inspected.push(client.player_id);
      // 救火只为旗下客户加急传真，不延长所有战线的剩余时间。
      const urgent = s.deadlineBoard?.lines.find(
        (l) => l.status === "open" && l.target && agencyOf(l.target) === index,
      );
      if (urgent) {
        urgent.priority = true;
        urgent.hours = 1;
        message += "，" + urgent.target.name + " 可加急签约（1 小时）";
      }
    } else message = "旗下球员佣金减免 25%，声望门槛斡旋放宽";
    if (free || client)
      addDelayedFlag(
        s,
        "agent_favor_due",
        s.round < 8 ? 8 - s.round : 20 - s.round,
        0.9,
        { index },
      );
  }
  addNews(s, "board", "内部密件", agencies[index], message, "info");
  return { ok: true, message };
}

function networkRound(s) {
  const d = s.director;
  const r = seasonRandom(s, "network-" + s.round);
  s.career.director.agents ??= [0, 0, 0];
  if (isWindowOpen(s)) {
    d.domino = null;
    const foreign = CLUBS_DB.clubs.filter(
      (c) => c.club_id !== s.clubId && worldLeague(s, c.club_id),
    );
    // 各档单独记账，不能改动下一局复用的静态俱乐部库。
    d.budgets ??= {};
    const budget = (c) =>
      footballWorld(s).clubs[c.club_id]?.cash ??
      d.budgets[c.club_id] ??
      c.finance.transfer_budget_m;
    const richBuyers = foreign.filter((c) => budget(c) > 25);
    const buyer = richBuyers.length
      ? richBuyers[Math.floor(r() * richBuyers.length)]
      : null;
    // 不从本队已持有、已预约或已成交的来源中再卖出同一人；买方仅抢声望与预算均匹配的球员。
    d.transferred ??= [];
    let seller = null;
    let star = null;
    if (buyer) {
      const startIdx = Math.floor(r() * foreign.length);
      for (let step = 0; step < foreign.length; step++) {
        const candClub = foreign[(startIdx + step) % foreign.length];
        if (candClub.club_id === buyer.club_id) continue;
        const found = worldRoster(s, candClub.club_id).find(
          (p) =>
            p.position === "前锋" &&
            !p.incoming &&
            !p.retired &&
            clubMatchesPlayerPrestige(buyer, p, 0) &&
            p.market_value_m <= budget(buyer) * 1.1 &&
            !isSourceUidUsed(s, p.source_uid) &&
            !d.transferred.includes(sourceUidOf(p)) &&
            !s.bosmanTargets.some((t) => t.source_uid === p.source_uid) &&
            !allMarketTargets(s).some((t) => t.source_uid === p.source_uid),
        );
        if (found) {
          seller = candClub;
          star = found;
          break;
        }
      }
    }
    if (star && seller && buyer && r() < 0.6) {
      const fund = round1(Math.min(budget(buyer), star.market_value_m * 1.5));
      const deal = marketDeal(
        s,
        star,
        seller.club_id,
        buyer.club_id,
        fund,
        fund,
        star.wage_k,
        3,
        star.role_promise,
      );
      if (worldDealBlock(s, deal) || holdRivalBid(s, deal)) return;
      commitWorldDeal(s, deal);
      d.budgets[buyer.club_id] = budget(buyer);
      d.budgets[seller.club_id] = budget(seller);
      d.transferred.push(sourceUidOf(star));
      d.domino = {
        clubId: seller.club_id,
        buyer: seller.display_name,
        position: star.position,
        fund,
        round: s.round,
      };
      addNews(
        s,
        "transfer",
        "名记快讯",
        buyer.display_name + " 签下 " + star.name,
        seller.display_name + " 入账 €" + fund + "M，急需前锋，可挂牌加价 25%",
        "good",
      );
    }
  }
  if (s.round === 9 && d.favor != null) {
    s.career.director.agents[d.favor] = 0;
    delete d.favor;
  }
  if (s.round === 9 && s.rank && s.rank <= 5 && r() < 0.5) {
    const scout = s.staff.chief_scout.level >= 3 && r() < 0.5;
    const person = scout ? s.staff.chief_scout : s.coach;
    if (person)
      d.poach = {
        scout,
        name: person.name,
        fee: scout ? 6 : person.release_clause_m || 8,
      };
  }
  // 挖角邀约只保留到下一回合，未出价留人视为放行。
  if (s.round === 10 && d.poach) {
    handlePoach(s, false);
    delete d.poach;
  }
  if (s.round === 10) {
    for (const p of s.world.former.filter(
      (p) => p.resale && !p.retired && p.departed < s.season,
    )) {
      // 各家按存档余额与声望分层出价，不能对同一笔预算反复成交。
      const amount = round1(calcMarketValue(p) * 1.3);
      const ownerId = footballWorld(s).owners[worldPersonKey(p)];
      const bidder = matchBuyerClubs(s, p, {
        excludeIds: ownerId ? [ownerId] : [],
        excludeNames: [p.destination],
        minBudget: amount,
        minCount: 1,
      })[0];
      if (!bidder) continue;
      p.resale.bidder = bidder.display_name;
      p.resale.bidderId = bidder.club_id;
      p.resale.offer = amount;
      addNews(
        s,
        "transfer",
        "优先回购",
        p.name + " 收到报价",
        "可回购或放行领取二转分成",
        "info",
      );
    }
  }
  if (s.round === 11) {
    for (const p of s.world.former.filter((p) => p.resale?.offer))
      settleFormer(s, p.player_id, false);
  }
  // 跳槽会重置俱乐部赛季，国际大赛仍按总监的连续生涯年推进。
  const year = Math.max(s.season, s.career.seasons + 1);
  if (s.round === 1 && year % 2 === 0) {
    // 名单及赛后结果随存档保留，巡回与大赛使用相同的入选条件。
    d.internationals = [];
    for (const p of s.squad.filter(simulatedInternational)) {
      const injured = r() < 0.16;
      if (injured) p.injuredRounds = Math.max(5, p.injuredRounds || 0);
      const boost = r() < 0.35 ? 30 + Math.floor(r() * 16) : 0;
      p.market_value_m = round1(p.market_value_m * (1 + boost / 100));
      d.internationals.push({
        id: p.player_id,
        name: p.name,
        season: year,
        boost,
        injured,
      });
      s.simMods.penalty += 0.25;
      addNews(
        s,
        "match",
        year % 4 === 0 ? "世界杯" : "洲际大赛",
        p.name + " 归队",
        (boost ? "高光表现，身价上涨 " + boost + "%" : "赛后需要休整") +
          (injured ? " · 因伤缺阵" : ""),
        injured ? "warn" : boost ? "good" : "info",
      );
    }
  }
}

function settleFormer(s, id: string, buy: boolean) {
  if (s.gameOver || footballWorld(s).unemployed)
    return { ok: false, message: "离任后不能处理旧将交易" };
  const p = s.world.former.find((x) => x.player_id === id && x.resale?.offer);
  if (!p) return { ok: false, message: "回购窗口已结束" };
  const { price, offer, share } = p.resale;
  const member = worldMember(s, worldPersonKey(p));
  if (buy) {
    const block = formerBuyBlock(s, p, price);
    if (block) return { ok: false, message: block };
    if (usableCash(s) < price) return { ok: false, message: "回购预算不足" };
    tourRevenue(s, -price, "优先回购 " + p.name);
    s.seasonStats.bought = round1(s.seasonStats.bought + price);
    repurchaseFormer(s, p, price, "优先回购");
  } else {
    if (member?.block || member?.clubId === s.clubId || p.retired ||
        footballWorld(s).owners[worldPersonKey(p)] === "retired")
      return { ok: false, message: "球员当前不能转会" };
    const bidder = CLUB_BY_ID[p.resale.bidderId];
    if (bidder) {
      const budgets = (s.director.budgets ??= {});
      const remaining =
        footballWorld(s).clubs[bidder.club_id]?.cash ??
        budgets[bidder.club_id] ??
        bidder.finance.transfer_budget_m;
      if (remaining < offer) {
        delete p.resale.offer;
        delete p.resale.bidder;
        delete p.resale.bidderId;
        return { ok: false, message: "买家资金不足，保留未来分成权" };
      }
      budgets[bidder.club_id] = round1(remaining - offer);
    }
    p.destination = p.resale.bidder;
    p.contract_years = 3;
    p.market_value_m = calcMarketValue(p);
    const portion = round1(offer * share);
    // 原队只入分成；成交纪录按第三方之间的固定总价分别记给买卖双方。
    if (bidder && member) {
      const deal = marketDeal(
        s,
        member.player,
        member.ownerId,
        bidder.club_id,
        offer,
        offer,
        p.wage_k,
        3,
        p.role_promise,
      );
      deal.shareSettled = true;
      commitWorldDeal(s, deal);
      const seller = worldClub(s, member.ownerId);
      seller.cash = round1(seller.cash - portion);
      seller.ffpMargin = round1(seller.ffpMargin - portion);
    } else if (bidder || member) {
      recordClubTransfer(
        s,
        p,
        member?.ownerId ?? "",
        bidder?.club_id ?? "",
        offer,
      );
      if (bidder) {
        const club = worldClub(s, bidder.club_id);
        club.cash = round1(club.cash - offer);
        club.ffpMargin = round1(club.ffpMargin - offer);
        club.arrivals.push(copy(p));
      }
      footballWorld(s).owners[worldPersonKey(p)] =
        bidder?.club_id ?? "external";
    }
    tourRevenue(s, portion, "二转分成 " + p.name);
    s.seasonStats.sold = round1(s.seasonStats.sold + portion);
    addNews(
      s,
      "transfer",
      "二转成交",
      p.name + " 转会至 " + p.destination,
      "成交 €" + offer + "M，分成到账 €" + portion + "M",
      "good",
    );
  }
  delete p.resale;
  return { ok: true, message: buy ? "旧将回归" : "二转分成已到账" };
}

function handlePoach(s, retain: boolean) {
  const item = s.director.poach;
  const person = item?.scout ? s.staff.chief_scout : s.coach;
  if (!item || item.name !== person?.name)
    return { ok: false, message: "人员已变动" };
  if (retain && usableCash(s) < poachRetentionFee)
    return { ok: false, message: `续约需 €${poachRetentionFee}M` };
  if (retain) tourRevenue(s, -poachRetentionFee, "留任奖金");
  else {
    tourRevenue(s, item.fee, "挖角赔偿");
    if (item.scout) {
      // 在更换代理人之前抽取新候选，排除刚刚离职的球探。
      refreshScoutVacancy(s);
      s.staff.chief_scout = {
        name: "代理球探",
        level: 1,
        trait: "临时接任",
        source_uid: "interim_scout_" + s.season,
      };
      onStaffReplacedEspionage(s, "chief_scout");
    } else {
      closeCoachAgreements(s);
      s.coach = null;
    }
  }
  delete s.director.poach;
  return {
    ok: true,
    message: retain ? "成功挽留" : "已收取赔偿，请选择继任者",
  };
}
