// 普通竞价、后台补强共用一张成交凭证。玩家已有的谈判流程负责玩家侧扣款。
interface WorldDeal {
  id: string;
  key: string;
  from: string;
  to: string;
  fee: number;
  down: number;
  wage: number;
  years: number;
  role: string;
  player?: any;
  swapKey?: string;
  installmentYears?: 0 | 2 | 3;
  shareSettled?: boolean;
}

// 两边共用同一分期算法。先四舍五入第一笔，末笔取差额，避免尾数多付。
function futureTransferFees(deferred: number, years: number) {
  if (years !== 3) return [deferred];
  const first = round1(deferred / 2);
  return [first, round1(deferred - first)];
}

function worldWindowKey(s): string {
  return `${worldSeason(s)}-${s.round <= 4 ? "summer" : "winter"}`;
}

// 世界级同窗永久转会锁：同一转会窗内已完成永久转会的球员不得再次永久转会（禁止连线转会），但本队新援允许外租。
function markWindowTransferred(s, key: string) {
  if (!s || !key) return;
  const sim = footballWorld(s);
  if (!sim) return;
  (sim.windowTransfers ??= {})[key] = worldWindowKey(s);
}

function isWindowTransferred(s, key: string): boolean {
  if (!s || !key) return false;
  const sim = footballWorld(s);
  return sim?.windowTransfers?.[key] === worldWindowKey(s);
}

function isSameWindowTransferred(s, p): boolean {
  if (!s || !p) return false;
  if (
    !p.incoming &&
    p.origin !== "squad" &&
    p.origin !== "youth" &&
    p.signedSeason === s.season &&
    p.signedWindow === currentWindowKey(s)
  ) {
    return true;
  }
  const key =
    p.worldKey ||
    (p.source_uid != null ? "real_" + p.source_uid : p.player_id);
  return !!key && isWindowTransferred(s, key);
}

function worldDealBlock(s, deal: WorldDeal) {
  const sim = footballWorld(s);
  const member = worldMember(s, deal.key);
  if (!member || member.clubId !== deal.from || deal.from === deal.to)
    return "球员所属球队已变化";
  if (member.block || member.player.retired) return "球员当前不可交易";
  if (bosmanReserved(s, deal.key)) return "该球员已预签";
  if (![3, 4, 8].includes(s.round)) return "转会窗已关闭";
  if (sim.deals?.[deal.id]) return "该交易已经完成";
  if (isWindowTransferred(s, deal.key))
    return "该球员本转会窗已完成永久转会，同窗禁止连线转会";
  const playerClub = deal.to === s.clubId && !sim.unemployed;
  const club = playerClub ? s : worldClub(s, deal.to);
  const squad = worldRoster(s, deal.to);
  const funds = playerClub ? usableCash(s) : club.cash;
  if (funds < deal.down) return "首付款超出预算";
  const swap = squad.find((p) => worldPersonKey(p) === deal.swapKey);
  if (squad.length >= 30 && !swap) return "一线队名单已满";
  if (playerClub)
    return (
      dealRestriction(s, deal.fee) ||
      ligaWageBlock(s, deal.wage - (swap?.wage_k ?? 0)) ||
      ""
    );
  const prior = s.career.director.clubs[deal.to];
  const windowKey = worldSeason(s) + (s.round <= 4 ? "-summer" : "-winter");
  const proceeds = club.transferWindow === windowKey ? club.transferSurplus : 0;
  if (
    club.ban === windowKey ||
    prior?.ban === windowKey ||
    ((club.cap === windowKey || prior?.cap === windowKey) &&
      deal.fee > proceeds)
  )
    return "买方处于注册限制期";
  const wage = backgroundWage(s, deal.to, squad) + deal.wage - (swap?.wage_k ?? 0);
  if (round1(wage) > club.wageCap)
    return "买方工资空间不足";
  return "";
}
function worldSide(s, id: string, player, deal: WorldDeal, buying: boolean) {
  if (id === s.clubId && !footballWorld(s).unemployed) return;
  const club = worldClub(s, id);
  const prior = s.career.director.clubs[id];
  const direction = buying ? -1 : 1;
  // 轻度违规限制的是净投入，先卖后买可以动用同一窗口已取得的收入。
  const window = worldSeason(s) + (s.round <= 4 ? "-summer" : "-winter");
  if (club.transferWindow !== window) {
    club.transferWindow = window;
    club.transferSurplus = 0;
  }
  club.transferSurplus = round1(club.transferSurplus + direction * deal.fee);
  club.cash = round1(club.cash + deal.down * direction);
  club.ffpMargin = round1(club.ffpMargin + direction * deal.fee);
  if (prior) {
    prior.cash = club.cash;
    prior.ffpMargin = club.ffpMargin;
  }
  if (deal.fee > deal.down) {
    const due = futureTransferFees(
      round1(deal.fee - deal.down),
      deal.installmentYears,
    );
    due.forEach((amount, index) => {
      (club.dues ??= []).push({
        year: worldSeason(s) + 1 + index,
        amount: direction * amount,
        id: deal.id,
      });
    });
  }
  if (buying) {
    club.arrivals.push(player);
    if (club.need === player.position) delete club.need;
  } else {
    club.arrivals = club.arrivals.filter((p) => worldPersonKey(p) !== deal.key);
    if (prior?.squad)
      prior.squad = prior.squad.filter((p) => worldPersonKey(p) !== deal.key);
    club.need = player.position;
  }
}
// 二转权按人物和当前持有球队绑定。经办人已离任时应付、应收仍留在各自俱乐部。
function settleWorldShare(
  s,
  key: string,
  from: string,
  to: string,
  fee: number,
  manual = false,
) {
  const sim = footballWorld(s);
  const claim = sim.shares?.[key];
  if (!claim || claim.payer !== from) return;
  delete sim.shares[key];
  const active = operationsActive(s, claim.owner);
  const former = active
    ? s.world.former
    : s.career.director.clubs[claim.owner]?.former;
  const record = former?.find((p) => worldPersonKey(p) === key && p.resale);
  if (record && !manual) delete record.resale;
  if (manual || claim.owner === to || fee === 0) return;
  const amount = round1(fee * claim.share);
  // 在任卖家的挂牌账本已经扣了原东家分成。
  if (!operationsActive(s, from)) {
    const seller = worldClub(s, from);
    seller.cash = round1(seller.cash - amount);
    seller.ffpMargin = round1(seller.ffpMargin - amount);
  }
  if (active) {
    tourRevenue(s, amount, "二转分成 " + claim.name);
    s.seasonStats.sold = round1(s.seasonStats.sold + amount);
  } else {
    const owner = worldClub(s, claim.owner);
    owner.cash = round1(owner.cash + amount);
    owner.ffpMargin = round1(owner.ffpMargin + amount);
  }
}
function commitWorldDeal(s, deal: WorldDeal) {
  const sim = footballWorld(s);
  sim.deals ??= {};
  if (sim.deals[deal.id]) return;
  const origin = deal.player ?? worldMember(s, deal.key)?.player;
  if (!origin) throw Error("成交时找不到球员");
  const owned = deal.to === s.clubId && !sim.unemployed;
  const player = owned
    ? s.squad.find((p) => worldPersonKey(p) === deal.key)
    : {
        ...copy(origin),
        worldKey: deal.key,
        wage_k: deal.wage,
        role_promise: deal.role,
        contract_years: deal.years,
        source_club_name: CLUB_BY_ID[deal.from].display_name,
        origin: "transfer",
        signedSeason: worldSeason(s),
        signedWindow: worldWindowKey(s),
        sellOnPercent: 0,
      };
  if (!player) throw Error("买方尚未登记球员");
  player.market_value_m = calcMarketValue(player);
  // 转会保留原有负荷，磨合从实际成交起算。多人同时更换阵容时影响全队。
  const seller = sim.clubs[deal.from];
  restoreLoad(player, seller, worldTurn(s));
  if (seller?.loads) delete seller.loads[deal.key];
  player.newClubGames = 6;
  const buyer = worldClub(s, deal.to);
  const arrivals = (sim.moves ?? []).filter((m) => m.to === deal.to &&
    worldTurn(s) - m.turn <= 2).length + 1;
  if (arrivals >= 3) {
    const form = buyer.form ??= freshClubForm();
    form.settling = facilityLevel(s, "training", deal.to) >= 2 ? 1 : 2;
  }
  if (owned) player.signedWindow = currentWindowKey(s);
  for (const key of [
    "exitRequest",
    "careerStrike",
    "payClaim",
    "departed",
    "destination",
    "resale",
    "departureDeal",
  ]) {
    delete player[key];
  }
  worldSide(s, deal.from, player, deal, false);
  worldSide(s, deal.to, player, deal, true);
  settleWorldShare(
    s,
    deal.key,
    deal.from,
    deal.to,
    deal.fee,
    deal.shareSettled,
  );
  if (owned && player.sellOnPercent > 0) {
    (sim.shares ??= {})[deal.key] = {
      payer: deal.to,
      owner: deal.from,
      share: player.sellOnPercent / 100,
      name: player.name,
    };
  }
  sim.owners[deal.key] = deal.to;
  sim.deals[deal.id] = worldSeason(s);
  markWindowTransferred(s, deal.key);
  const log = (sim.moves ??= []);
  log.unshift({
    turn: worldTurn(s),
    name: player.name,
    from: deal.from,
    to: deal.to,
    fee: deal.fee,
  });
  if (log.length > 60) log.pop();
  fulfillPlayerGoal(s, player, deal.to);
  recordClubTransfer(s, player, deal.from, deal.to, deal.fee);
}

// 按主帅阵型比较各位置最后一名正选。缺首发优先，其次考虑年龄、合同与替补厚度。
function recruitmentNeeds(squad, club) {
  const slots = formationSpec(club.coach).slots;
  return POSITIONS.map(position => {
    const required = slots.filter(slot => slot.scoutPos === position).length;
    const pool = squad.filter(p => p.position === position).sort(byAbilityDesc);
    const starter = pool[required - 1];
    const missing = required > pool.length;
    const thin = required === pool.length;
    const succession = starter && (starter.age >= 31 || starter.contract_years === 1);
    const score = missing ? 100 + required - pool.length
      : required === 0 ? 0
      : 100 - starter.ability + (thin ? 5 : 0) + (succession ? 3 : 0);
    return {
      position,
      score: score + (club.need === position ? 4 : 0),
      starter: starter?.ability ?? 0,
      thin: thin || missing,
    };
  }).sort((a, b) => b.score - a.score);
}

// 每窗按声望与预算撮合多笔真实转会：优先寻找合同年、位置冗余或降级队的合适战力，让足坛转会生态真正流动。
function autonomousMarket(s) {
  if (s.scenario) return;
  if ([3, 4, 8].includes(s.round)) registerArchivedBuyouts(s);
  // 旧主沿用已经提交的名单直到冬窗，仍在禁注册期时不得重新报名。
  if (s.round === 8) {
    for (const id of Object.keys(s.career.director.clubs)) {
      const club = footballWorld(s).clubs[id];
      if (club?.registration && club.ban !== worldSeason(s) + "-winter")
        delete club.registration;
    }
  }
  if (![3, 4, 8].includes(s.round)) return;
  const sim = footballWorld(s);
  const pool = CLUBS_DB.clubs.filter(
    (c) =>
      (c.club_id !== s.clubId || sim.unemployed) && worldLeague(s, c.club_id),
  );
  const rand = worldRandom(s, "market");
  const offset = Math.floor(rand() * pool.length);
  // 轮换买家顺序不会改变买卖双方的相对位置。另按赛季移动考察范围，保留窗内跟踪。
  const scoutingOffset = (sim.year - 1) * 61;
  for (let i = 0; i < pool.length; i++) {
    const buyer = pool[(offset + i) % pool.length];
    const b = buyer.club_id;
    const team = worldClub(s, b);
    const urgent = s.round === 8 && team.inRace;
    const tracked = worldLeague(s, b) === s.league || team.reputation >= 8000 ||
      team.style === "豪门争冠";
    if (!urgent && !tracked && i % 8 !== 0) continue;
    if (team.ffpMargin < 0) continue;
    const mine = worldRoster(s, b);
    if (mine.length >= 30 || team.cash < 2) continue;
    const room = round1(team.wageCap - backgroundWage(s, b, mine));
    if (room <= 0) continue;
    const needs = recruitmentNeeds(mine, team).slice(0, tracked ? 3 : 1);
    // 重点球队扩大考察范围。保留候补报价，首选受注册限制时再尝试下一人。
    const offers: { sellerId: string; player: any; fee: number; score: number }[] = [];
    for (let step = 1; step <= (tracked ? 12 : 6); step++) {
      const seller = pool[(offset + i + scoutingOffset + step * 5) % pool.length];
      const a = seller.club_id;
      if (a === b) continue;
      const squad = worldRoster(s, a);
      const fieldCount = squad.filter(p => p.position !== "门将").length;
      for (const p of squad) {
        const priority = needs.findIndex(need => need.position === p.position);
        if (priority < 0 || p.incoming || p.retired || p.wage_k > room) continue;
        const need = needs[priority];
        if (!need.thin && p.ability < need.starter && p.potential <= need.starter) continue;
        if (p.position !== "门将" && fieldCount <= 10) continue;
        if (!squad.some(q => q !== p && q.position === p.position)) continue;
        if (isWindowTransferred(s, worldPersonKey(p)) ||
            !clubMatchesPlayerPrestige(buyer, p, 300)) continue;
        const demand = evaluateBuyerDemand(s, b, p, p.wage_k, false);
        if (!demand.eligible) continue;
        const sTier = sellerProtectionTier(s, { ...p, sourceClub: a });
        const tierMult = sTier.tier === "T1" ? 1.55 : 1;
        const sellerClub = worldClub(s, a);
        const clearance = (sellerClub.cash < 8 || sellerClub.ffpMargin < 0 ||
          (s.round === 8 && !sellerClub.inRace)) && (p.contract_years === 1 || p.wage_k >= 100);
        const factor = (urgent ? 1.18 : 1) * (clearance ? 0.85 : 1);
        const fee = p.contract_years === 0 ? 0 : round1(Math.max(0.5, calcMarketValue(p) *
          contractAskingFactor(s, p, a) * tierMult * factor));
        if (fee > team.cash * 1.45) continue;
        const fit = team.coach && fitsSystem(p, team.coach.tactic);
        const score = p.ability * (urgent ? 1.45 : 1) + (fit ? 7 : 0) - priority * 9 +
          (sTier.tier === "T3" ? 5 : sTier.tier === "T1" ? -10 : 0) +
          (p.contract_years === 1 ? 5 : 0) +
          (p.age <= 24 ? team.style === "青训黑店" ? 12 : 5 : 0) +
          (clearance ? 5 : 0) - (team.style === "理性控薪" ? p.wage_k / 10 : 0) +
          rand() * 3;
        offers.push({ sellerId: a, player: p, fee, score });
      }
    }
    for (const { sellerId: a, player: p, fee } of offers.sort((x, y) => y.score - x.score)) {
      const deal: WorldDeal = {
        id: [worldTurn(s), a, b, worldPersonKey(p)].join("/"),
        key: worldPersonKey(p),
        from: a,
        to: b,
        fee,
        down: team.cash >= fee ? fee : round1(fee * 0.55),
        installmentYears: team.cash >= fee ? 0 : 2,
        wage: p.wage_k,
        years: 3,
        role: p.ability >= 78 ? "常规主力" : "轮换奇兵",
        player: p,
      };
      if (worldDealBlock(s, deal)) continue;
      if (!holdRivalBid(s, deal)) commitWorldDeal(s, deal);
      break;
    }
  }
}

// 以新人的稳定出生队、世界年和序号创建身份，不借用数据库中的真实球员。
function promoteWorldYouth(s, id: string, pos: string, replacement = 0) {
  const club = worldClub(s, id);
  const year = worldSeason(s);
  if ((!replacement && club.intakeYear === year) || worldRoster(s, id).length >= 30)
    return;
  const suffix = replacement ? "_补" + replacement : "";
  const random = worldRandom(s, "academy/" + id + suffix);
  const training = facilityLevel(s, "training", id);
  const ability = 54 + Math.floor(random() * 17) + training;
  const key = "junior_" + id + "_" + year + suffix;
  const p = {
    player_id: key,
    worldKey: key,
    source_uid: null,
    is_newgen: true,
    origin: "youth",
    name: CLUB_STYLE[id].short + "青训" + year + "期" + suffix,
    position: pos,
    age: 17,
    ability,
    potential: ability + 12,
    wage_k: 4,
    market_value_m: realisticDbMarketValue(17, ability, ability + 12, pos, 4),
    role_promise: "潜力新星",
    contract_years: 4,
    tactic_tags: club.coach && training > 0 ? [club.coach.tactic] : [],
    traits: [],
    injuredRounds: 0,
    academyClub: id,
  };
  club.arrivals.push(p);
  club.intakeYear = year;
  if (club.need === pos) delete club.need;
  rememberPlanYouth(s, id, key);
  footballWorld(s).owners[key] = id;
  return p;
}
// 集中退役可能同时腾出多个位置。新季先补足门将与最少 10 名外场球员，仍受禁注册与名单上限约束。
function supportDepletedSquads(s) {
  if (s.scenario) return;
  for (const { club_id: id } of CLUBS_DB.clubs) {
    if (operationsActive(s, id)) continue;
    const club = worldClub(s, id);
    if (club.ban === worldSeason(s) + "-summer") continue;
    // 原班主力在换年时才正式退役，先为实际缺口补一名学员，再检查最低参赛人数。
    if (club.need) {
      const need = recruitmentNeeds(worldRoster(s, id), club)[0];
      if (need.thin) promoteWorldYouth(s, id, need.position);
    }
    const squad = worldRoster(s, id);
    const keepers = squad.filter((p) => p.position === "门将").length;
    let serial = 1;
    if (!keepers) promoteWorldYouth(s, id, "门将", serial++);
    const toFill = 10 - (squad.length - keepers);
    if (toFill <= 0) continue;
    const positions = POSITIONS.filter((pos) => pos !== "门将");
    for (let i = 0; i < toFill; i++) {
      const count = (pos: string) => squad.filter((p) => p.position === pos).length;
      const need = positions.reduce((a, b) => count(a) <= count(b) ? a : b);
      const kid = promoteWorldYouth(s, id, need, serial++);
      if (!kid) break;
      squad.push(kid);
    }
  }
}

function occupiedCoaches(s) {
  const sim = footballWorld(s);
  const ids = new Set<string>();
  for (const [id, c] of Object.entries<any>(sim.clubs)) {
    if (id !== s.clubId || sim.unemployed) ids.add(c.coach?.coach_id);
  }
  if (!sim.unemployed) {
    ids.add(s.coach?.coach_id);
    ids.add(s.director.backup);
  }
  return ids;
}
function manageRival(
  s,
  id: string,
  rank: number,
  occupied = occupiedCoaches(s),
  youth = true,
) {
  const club = worldClub(s, id);
  const board = currentClubBoard(s, id, worldLeague(s, id));
  const contender = !isSecondTier(worldLeague(s, id)) && board.target_max_rank <= 3;
  const floor = club.reputation >= 8500 ? 83 : contender || club.reputation >= 8000 ? 78 : 0;
  // 合同到期且成绩不理想才额外考察升级。留任冠军主帅，不为制造竞争强制解雇。
  const renewal = club.coach?.contract_years === 0 && rank > board.target_max_rank &&
    club.coach.ability < floor;
  if ((!club.coach || rank >= board.sack_trigger_rank || renewal) && club.cash >= 3) {
    const squad = worldRoster(s, id);
    const fit = coach => squad.filter(p => fitsSystem(p, coach.tactic)).length /
      Math.max(1, squad.length);
    const target = clamp(club.reputation / 100 + 6, Math.max(52, floor), 90);
    const pool = CLUBS_DB.free_agent_coaches
      .filter(coach => !occupied.has(coach.coach_id) && coach.ability >= floor)
      .map(coach => ({
        coach,
        score: fit(coach) * 12 - Math.abs(target - coach.ability),
      }))
      .sort((a, b) => b.score - a.score);
    if (pool.length) {
      const coach = pool[0].coach;
      occupied.delete(club.coach?.coach_id);
      occupied.add(coach.coach_id);
      club.coach = {
        ...copy(coach),
        contract_years: 2,
        hiredSeason: worldSeason(s),
        power: coach.initial_power,
        relation: 62,
      };
      club.cash = round1(club.cash - 3);
      breakLosingStreak(s, id, true);
      recordCoachTerm(s, id, club.coach);
    }
  }
  // 没有合格替代者时短约续用，避免空缺造成战力骤降。
  if (club.coach?.contract_years === 0) club.coach.contract_years = 1;
  if (youth && (club.need || rank > board.target_max_rank))
    promoteWorldYouth(s, id, club.need ?? "中场");
}
function reviewPrestige(
  s,
  id: string,
  rank: number,
  count: number,
  occupied?: Set<any>,
) {
  const club = worldClub(s, id);
  const player = id === s.clubId && !footballWorld(s).unemployed;
  const finance = player ? s : club;
  const stars = worldRoster(s, id).filter((p) => p.ability >= 80).length;
  const marks = (club.marks ??= []);
  const year = worldSeason(s);
  if (marks.at(-1)?.year === year) return;
  const sporting = Math.round((1 - (2 * (rank - 1)) / (count - 1)) * 150);
  // 已触发的 FFP 处罚不会因审计后又收到奖金而撤销。
  const sanctioned = player && (s.audit?.ffpLimited || s.audit?.ffpPenalty);
  const fiscal =
    finance.cash >= 0 && finance.ffpMargin >= 0 && !sanctioned ? 35 : -70;
  const talent = Math.min(50, stars * 10);
  const league = worldLeague(s, id);
  const met = rank <= currentClubBoard(s, id, league).target_max_rank;
  marks.push({ year, rank, sporting, fiscal, talent, met });
  if (marks.length > 3) marks.shift();
  const change = Math.round(
    marks.reduce((a, x) => a + x.sporting + x.fiscal + x.talent, 0) /
      marks.length,
  );
  club.change = change;
  club.reputation = clamp(club.reputation + change, 1, 10000);
  if (!player && (club.need || !met)) {
    promoteWorldYouth(s, id, club.need ?? recruitmentNeeds(worldRoster(s, id), club)[0].position);
  }
}
function reviewFootballWorld(s) {
  const sim = footballWorld(s);
  if (s.scenario || sim.migrated) return;
  worldOnce(s, "prestige", () => {
    const occupied = occupiedCoaches(s);
    for (const league of LEAGUES) {
      const rows = domesticTable(s, league);
      for (const row of rows) {
        const id = row.clubId;
        if (!CLUB_BY_ID[id]) continue;
        reviewPrestige(s, id, row.rank, rows.length, occupied);
        // 当前总监的联赛夺冠庆祝已在终审结算。升降级按附加赛后的真实去向计算。
        if (row.rank === 1 && !operationsActive(s, id)) changeClubFans(s, id, 10, "联赛夺冠");
        const pair = DOMESTIC_PAIR[league];
        const next = sim.domestic.next;
        if (league === pair.top && next?.[pair.lower].includes(id)) {
          changeClubFans(s, id, -8, "联赛降级");
        } else if (league === pair.lower && next?.[pair.top].includes(id)) {
          changeClubFans(s, id, 6, "联赛升级");
        }
        if (!operationsActive(s, id) && sim.clubs[id].operations?.plans) {
          reviewOperations(s, id, { league, rank: row.rank });
        }
      }
    }
  });
}
// 一线队、青训及分摊工资与在任球队使用同一口径，只读本季实际名单。
function backgroundWage(s, id: string, squad = worldRoster(s, id)) {
  const def = CLUB_BY_ID[id];
  const prior = s.career.director.clubs[id];
  const base = def.core_squad.reduce((sum, p) => sum + p.wage_k, 0);
  return totalWage({
    squad,
    wageBase: Math.max(0, round1(def.finance.current_wage_k - base)),
    world: { youth: prior?.youth },
    loanedPlayers: prior?.loanedPlayers,
  });
}

// 成交时已计入全额 FFP。到期只动现金，接任时只移交尚未到期的款项。
function postWorldInstallment(team, amount: number, dueSeason: number) {
  if (amount < 0) {
    team.payables.push({
      dueSeason,
      amount: -amount,
      ffpAmount: 0,
      source: "world",
      label: "原队引援分期",
    });
  } else {
    team.receivables.push({
      dueSeason,
      amount,
      ffpCounted: true,
      playerName: "原队转让",
      buyer: "原买方",
    });
  }
}

function recordBackgroundPayroll(team, payroll, bonus = 0) {
  recordLedger(
    team,
    "S" + team.season + " 董事会初始预算",
    round1(payroll.budgetNext - bonus),
  );
  if (bonus) recordLedger(team, "多年计划达标拨款", bonus);
  recordLedger(team, "年度工资净额结算", payroll.wageNetDelta);
  if (payroll.levy) recordLedger(team, "超额现金回流", -payroll.levy);
}

// 旧主和其他球队同季只结算一次。在任队由 nextSeason 单独处理。
function settleFormerEmployers(s) {
  const sim = footballWorld(s);
  const year = worldSeason(s);
  if (sim.payrollYear === year) return;
  for (const def of CLUBS_DB.clubs) {
    const id = def.club_id;
    if (operationsActive(s, id)) continue;
    const club = worldClub(s, id);
    const prior = s.career.director.clubs[id];
    const archived = !!(prior?.squad && prior.seasonAtExit);
    // 季中离职不发总监终审奖励，俱乐部和普通后台队一样获得基础拨款。
    const approved = prior?.seasonAtExit === year ? prior.budgetNext : undefined;
    const factor = club.payrollBasis?.budgetFactor ?? 1;
    const baseBudget = approved ?? round1(def.finance.transfer_budget_m * factor);
    const grant = club.operations?.planBonus;
    const bonus = grant?.year === year ? grant.amount : 0;
    const budgetNext = round1(baseBudget + bonus);
    const team = {
      clubId: id,
      season: archived ? prior.season + year - prior.seasonAtExit + 1 : year + 1,
      round: 1,
      cash: club.cash,
      wageCap: club.wageCap,
      ffpMargin: club.ffpMargin,
      receivables: archived ? prior.receivables : [],
      payables: archived ? prior.payables : [],
      news: [],
      ledger: [],
    };
    // 审计至换季间可能有租约归还或青训提拔，使用终审时的应付工资。
    const total = club.payrollBasis?.total ?? backgroundWage(s, id);
    const pay = annualWageSettlement(team, { budgetNext }, total);
    const payroll = {
      year,
      budgetNext,
      wageNetDelta: pay.wageNetDelta,
      shortfall: pay.shortfall,
      levy: pay.levy,
    };
    club.payroll = payroll;
    delete club.payrollBasis;
    if (bonus) delete club.operations.planBonus;
    team.cash = pay.cashAfter;
    team.ffpMargin = round1(
      def.finance.ffp_margin_m * 0.85 +
        Math.max(0, team.ffpMargin) * 0.3 -
        pay.shortfall,
    );

    // 两组分期合并后先收后付，现金不足只把未付部分计入下季 FFP。
    if (club.dues?.length) {
      for (const due of club.dues) {
        if (due.year <= year + 1)
          postWorldInstallment(team, due.amount, team.season);
      }
      club.dues = club.dues.filter((due) => due.year > year + 1);
    }
    if (archived) recordBackgroundPayroll(team, payroll, bonus);
    if (team.payables.length || team.receivables.length) settleClubAccounts(team);
    if (archived) {
      prior.payables = team.payables;
      prior.receivables = team.receivables;
      prior.paidThrough = team.season;
      prior.currentLedger = team.ledger;
    } else if (team.ledger.length) {
      // 只保留本季发生过的付款明细，工资拨款按年度摘要在接任时展开。
      club.payroll.entries = team.ledger;
    }
    club.cash = team.cash;
    club.ffpMargin = team.ffpMargin;
    if (approved != null) club.wageCap = prior.wageCapNext;
    finishOperations(s, pay.shortfall, id);
  }
  sim.payrollYear = year;
}
// 财务已在换年前统一结清，这里只推进教练合同和球员状态。
function settleWorldOffseason(s) {
  const sim = footballWorld(s);
  const year = worldSeason(s);
  if (sim.offseason === year) return;
  sim.offseason = year;
  for (const [id, c] of Object.entries<any>(sim.clubs)) {
    if (id === s.clubId && !sim.unemployed) continue;
    delete c.exitStats;
    const last = c.marks?.at(-1);
    if (last?.year === year - 1) {
      const locker = c.locker ?? CLUB_BY_ID[id].locker_room_stability;
      c.locker = offseasonLocker(locker, last.rank, last.met);
    }
    // 到期后由新季选帅流程评估续约。刚上任的教练从下个完整赛季计算合同。
    if (c.coach?.contract_years && c.coach.hiredSeason !== year - 1) {
      c.coach.contract_years--;
    }
    ageBackgroundSquad(c.arrivals);
  }
  for (const [key, last] of Object.entries<number>(sim.deals ?? {})) {
    if (last < year) delete sim.deals[key];
  }
  if (sim.windowTransfers) {
    for (const [key, wk] of Object.entries<string>(sim.windowTransfers)) {
      if (Number(String(wk).split("-")[0]) < year) {
        delete sim.windowTransfers[key];
      }
    }
  }
}
// 只带回后台期间新增的联赛统计。离任前的杯赛和已计入的场次保留在球员档案里。
function leagueStatsAtHandover(s) {
  const people = footballWorld(s).heritage?.clubs[s.clubId]?.people ?? {};
  const lines: Record<string, number[]> = {};
  for (const p of s.squad) {
    const key = worldPersonKey(p);
    const person = people[key];
    if (person?.year === worldSeason(s)) lines[key] = person.season.slice(0, 3);
  }
  return lines;
}

function restoreLeagueStats(s) {
  const club = footballWorld(s).clubs[s.clubId];
  const old = club?.exitStats;
  const lines = leagueStatsAtHandover(s);
  for (const p of s.squad) {
    const key = worldPersonKey(p);
    if (!lines[key]) continue;
    const before = old?.year === worldSeason(s) && old.lines[key];
    const [games, goals, assists] = lines[key];
    const count = games - (before?.[0] ?? 0);
    if (!count) continue;
    if (p.stats?.season !== s.season)
      p.stats = { season: s.season, games: 0, goals: 0, assists: 0 };
    p.stats.games += count;
    p.stats.goals += goals - (before?.[1] ?? 0);
    p.stats.assists += assists - (before?.[2] ?? 0);
    p.stats.available = (p.stats.available ?? 0) + count;
  }
  if (club) delete club.exitStats;
}

function syncWorldClub(s) {
  rememberPlanYouth(s, s.clubId);
  const c = worldClub(s, s.clubId);
  c.cash = s.cash;
  c.ffpMargin = s.ffpMargin;
  c.wageCap = s.wageCap;
  c.coach = copy(s.coach);
  c.owner = s.ownerArchetype;
  c.fans = s.director.fans;
  c.locker = s.lockerRoom;
  c.ban = s.director.ban;
  c.cap = s.director.cap;
  c.registration = s.director.registration;
  c.exitStats = { year: worldSeason(s), lines: leagueStatsAtHandover(s) };
  for (const p of s.squad) {
    footballWorld(s).owners[worldPersonKey(p)] = s.clubId;
  }
}
function assumeWorldClub(s, returning: boolean) {
  const sim = footballWorld(s);
  const c = sim.clubs[s.clubId];
  if (!returning) {
    // 继任当天只读本季真实阵容，不能从开档资料重新得到年轻时的能力或已退役的球员。
    const originals = new Map(
      initialRosterAtYear(s, s.clubId).map((p) => [worldPersonKey(p), p]),
    );
    s.squad = s.squad.filter((p) => {
      const player = originals.get(worldPersonKey(p));
      if (!player) return false;
      Object.assign(p, copy(player));
      return true;
    });
  }
  if (c) {
    s.cash = c.cash;
    s.ffpMargin = c.ffpMargin;
    s.wageCap = c.wageCap;
    s.coach = copy(c.coach);
    if (c.fans != null) s.director.fans = c.fans;
    if (c.owner) s.ownerArchetype = c.owner;
    if (c.registration?.season === s.season)
      s.director.registration = c.registration;
    for (const key of ["ban", "cap"]) {
      if (c[key] === currentWindowKey(s)) s.director[key] = c[key];
    }
  }
  s.squad = s.squad.filter((p) => {
    const key = worldPersonKey(p);
    if (c?.loans?.[key] && !p.incoming?.hosted) return false;
    const owner = sim.owners[key];
    return !owner || owner === s.clubId;
  });
  // 目的地可能仍在使用静态名单，租来的球员也要随接任一并移交。
  s.squad.push(...hostedLoanPlayers(s, s.clubId));
  if (!c) return;
  for (const p of c.arrivals) {
    const key = worldPersonKey(p);
    if (c.loans?.[key] || (sim.owners[key] && sim.owners[key] !== s.clubId))
      continue;
    const slot = s.squad.findIndex((q) => worldPersonKey(q) === key);
    if (slot >= 0) s.squad[slot] = p;
    else s.squad.push(p);
    profileOf(s, p);
  }
  c.arrivals = [];
  // 接任时把俱乐部缓存的个人负荷交给在队档案，之后不再用旧值覆盖。
  for (const p of s.squad) restoreLoad(p, c, worldTurn(s));
  delete c.loads;
  if (c.locker != null) s.lockerRoom = c.locker;
  // 首次接任只恢复本季账目。旧主已通过归档恢复，不能补发同一笔拨款。
  if (!returning && c.payroll?.year === sim.year - 1) {
    const book = { season: s.season, round: 1, ledger: s.ledger };
    recordBackgroundPayroll(book, c.payroll);
    s.ledger.push(...(c.payroll.entries ?? []));
    const bid = c.operations?.bids?.at(-1);
    if (bid?.year === c.payroll.year && bid.reviewFrom)
      recordLedger(book, "收购注资·" + bid.buyer, bid.cash);
  }
  for (const due of c.dues ?? []) {
    const dueSeason = s.season + due.year - worldSeason(s);
    postWorldInstallment(s, due.amount, dueSeason);
  }
  c.dues = [];
}
