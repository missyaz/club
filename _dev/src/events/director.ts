// 目录由构建器注入。数据库只提供数据，不编译或执行用户文本。
const eventDirectory: any[] = /*__EVENT_DB__*/ null;
function eventRow(no) {
  return eventDirectory[no - 1];
}
function eventMeta(no) {
  const row = eventRow(no);
  return { ...row, weight: () => row.weight };
}
// 每轮只生成一次画像。升级名单往往只含对手，本队用上季实际联赛补证。
function clubEventProfile(s) {
  const reputation = effectiveClubRep(s);
  const repTier = reputation >= 8100 ? "giant" : reputation >= 7000 ? "euro"
    : reputation >= 6000 ? "mid" : "relegation";
  const sim = s.career.sim;
  const past = sim?.heritage?.clubs[s.clubId]?.seasons[sim.year - 1];
  const promoted = !!s.world?.leaguePromoted?.[s.league]?.[s.clubId] ||
    DOMESTIC_PAIRS.some(pair => pair.top === s.league && pair.lower === past?.league);
  const senior = s.squad.slice().sort(byAbilityDesc).slice(0, 16);
  const age = senior.length ? senior.reduce((n, p) => n + p.age, 0) / senior.length : 26;
  const rank = s.rank || past?.rank || s.history.at(-1)?.finalRank;
  return {
    league: s.league,
    repTier,
    promoted,
    archetype: ownerArchetypeId(s),
    ageProfile: age < 24.5 ? "young" : age > 27.5 ? "aging" : "balanced",
    rankZone: !rank ? "mid" : rank <= 2 ? "title" : rank <= 6 ? "europe"
      : rank <= 14 ? "mid" : "relegation",
  };
}

function eventProfileFactor(profile, ev: EventDefinition) {
  if (ev.league_tags && !ev.league_tags.includes(profile.league)) return 0;
  if (ev.archetype_tags && !ev.archetype_tags.includes(profile.archetype)) return 0;
  if (ev.club_tags) {
    const zone = { mid: "midtable", relegation: "danger" }[profile.rankZone] || profile.rankZone;
    const tags = [profile.repTier, profile.ageProfile, zone];
    if (profile.promoted) tags.push("promoted");
    if (!ev.club_tags.some(tag => tags.includes(tag))) return 0;
  }
  if (ev.archetype_tags || ev.league_tags) return 3;
  return ev.club_tags ? 2.8 : 1;
}

// 专属主题独立计算可抽数量，不会被大量通用故事挤成大池。
function eventPool(ev: EventDefinition) {
  if (ev.archetype_tags) return "owner";
  if (ev.league_tags) return "league";
  return ev.club_tags ? "club" : "common";
}
function eventDecay(count: number, poolSize: number) {
  return poolSize <= 30
    ? Math.max(0.2, 0.35 ** count)
    : Math.max(0.05, 0.15 ** count);
}

function eventSubjectGroup(s, subject: string) {
  switch (subject) {
    case "keeper":
      return s.squad.filter(p => p.position === "门将");
    case "veteran":
      return s.squad.filter(p => p.age >= 30);
    case "prospect":
      return s.squad.filter(p => p.age <= 23);
    case "reserve": {
      const starters = new Set(selectBestXI(s).xi);
      return s.squad.filter(p => !starters.has(p) && !isPlayerOut(s, p));
    }
    case "star":
      return s.squad.slice().sort(byAbilityDesc).slice(0, 3);
    case "captain":
      return s.squad.filter(p => p.player_id === s.director.captain);
    case "saturated":
      return s.squad.filter(p => playerHonorEffects(s, p).saturated);
    case "honors": {
      const contenders = s.squad.filter(p => playerHonorEffects(s, p).sought);
      return contenders.length >= 2 ? contenders : [];
    }
    case "former":
      return s.world.former.filter(p => !p.retired);
  }
}
function storyGroup(s, row) {
  const w = s.world;
  const n = row.no;
  const filtered = row.subject && eventSubjectGroup(s, row.subject);
  if (filtered) return filtered;
  switch (row.handler) {
    case "former":
      return w.former.filter((p) =>
        n === 81
          ? !p.retired && !!p.departureDeal
          : n === 82
            ? p.profile.captain
            : p.retired && p.profile.played,
      );
    case "loan":
      return w.youth.filter(
        (p) =>
          p.loan &&
          (n !== 79 ||
            (absTurn(s) > p.loan.start && p.loan.appearances < p.loan.target)),
      );
    case "youth":
      return w.youth.filter((p) => !p.loan);
    case "injury":
      return s.squad.filter((p) => p.injuredRounds > 0);
    case "person":
      return s.squad.filter((p) =>
        n === 36 || n === 45
          ? p.origin === "transfer"
          : n === 41
            ? p.age >= 29
            : n === 39
              ? p.contract_years <= 2
              : n === 42
                ? p.player_id !== s.director.captain && s.director.captainTurn !== absTurn(s)
                : true,
      );
    default:
      return [];
  }
}
function storyPerson(s, id) {
  return [...s.squad, ...s.world.youth, ...s.world.former].find(
    (p) => p.player_id === id,
  );
}
function storyAllowed(s, row) {
  const n = row.no;
  if (row.subject === "divergence") return !!s.coach && s.director.tacticalDivergence > 0;
  if (row.subject === "defending") return clubHonorProfile(s).defending;
  if (row.subject === "winners") return teamHonorEffects(s).nChamp >= 3;
  if (row.subject === "market") return isWindowOpen(s);
  if (row.handler === "follow") return false;
  if (n === 34 || n === 54) return s.receivables.length > 0;
  if (n === 33)
    return s.receivables.some((r) => String(r.buyer || "").includes("二转"));
  if (n === 46 && !s.squad.some((p) => p.age >= 28)) return false;
  if (n === 84) return s.world.theme === "本土化运动";
  if (n === 52 && !s.sponsor) return false;
  if (n >= 62 && n <= 66 && !s.coach) return false;
  return row.handler === "club" || storyGroup(s, row).length > 0;
}
function closeThread(s, q, why) {
  const w = s.world;
  const qi = w.queue.indexOf(q);
  if (qi < 0) return;
  w.queue.splice(qi, 1);
  w.closed++;
  remember(
    s,
    eventRow(q.target).title + " · " + why,
    storyPerson(s, q.pid),
    "后续",
  );
}
function readyThread(s, q) {
  const p = storyPerson(s, q.pid);
  if (q.pid && !p) return false;
  const a = p?.profile;
  const active = s.squad.includes(p);
  switch (q.target) {
    case 85:
      return s.world.contracts.resale;
    case 86:
      return active && s.squad.length > 4 && p.buyback;
    case 87:
      return (
        active &&
        !!p.matchPay &&
        s.squad.some(
          (t) =>
            !q.roster.includes(t.player_id) &&
            t.signedSeason >= q.season &&
            t.wage_k > p.wage_k &&
            t.origin === "transfer",
        )
      );
    case 88:
      return active && a.played === q.played + 1 && p.injuredRounds;
    case 90:
      return a.mentor && s.lockerRoom < 70;
    case 91:
      return active && p.injuredRounds > 0;
    case 92:
      return active && p.injuredRounds > 0;
    case 97:
      return a.played === q.played;
    case 98:
      return a.converted && (a.form > 0 || a.units > 0 || p.focus);
    case 99:
      return s.world.promises.some(
        (t) => t.id === personKey(p) && t.status === "违约",
      );
    case 100:
      return s.world.former.includes(p) && !p.retired;
    default:
      return true;
  }
}
function storyCost(s, n, p) {
  if (n === 81 || n === 100) return calcMarketValue(p);
  if (n === 86) return p?.buyback || 0;
  if (n === 77) return calcMarketValue(p);
  if (n === 33)
    return round1(
      s.receivables
        .filter((r) => String(r.buyer || "").includes("二转"))
        .reduce((sum, r) => sum + (r.amount || 0), 0) * 0.75,
    );
  if (n === 34) return round1((s.receivables[0]?.amount || 0) * 0.9);
  return 0;
}
function storyHint(row, o, args) {
  let hint = o.effects
    .map((e) => e.stat + (e.delta > 0 ? "+" : "") + e.delta)
    .join(" · ");
  if (
    args.cost &&
    ((!o.idx && row.no !== 33) || (o.idx === 1 && row.no === 33))
  )
    hint +=
      " · " +
      ([81, 100].includes(row.no) ? "回购支出" : "收款") +
      " €" +
      args.cost +
      "M";
  if (o.edge) hint += " · 后续可能发生变化";
  return hint;
}
function applyDelta(s, stat, value) {
  const key = {
    现金: "cash",
    财务: "ffpMargin",
    信任: "trust",
    氛围: "lockerRoom",
  }[stat];
  if (key)
    s[key] = ["trust", "lockerRoom"].includes(key)
      ? clamp(s[key] + value, 0, 100)
      : round1(s[key] + value);
  if (stat === "关系" && s.coach)
    s.coach.relation = clamp(s.coach.relation + value, 0, 100);
  if (stat === "战力")
    s.simMods[value > 0 ? "boost" : "penalty"] += Math.abs(value);
}
// 把签署的真实条款写入球员或队伍状态，后继节点引用同一人。
function storyAction(s, n, j, args) {
  const w = s.world;
  const p = storyPerson(s, args.pid);
  const a = p?.profile;
  if (j === 1) {
    if (n === 33) {
      const bought = s.receivables.filter((r) =>
        String(r.buyer || "").includes("二转"),
      );
      if (bought.length) {
        s.receivables = s.receivables.filter(
          (r) => !String(r.buyer || "").includes("二转"),
        );
        const ffpGain = round1(
          bought
            .filter(receivableNeedsFfp)
            .reduce((sum, r) => sum + (r.amount || 0), 0) * 0.75,
        );
        s.cash = round1(s.cash + args.cost);
        if (ffpGain > 0) s.ffpMargin = round1(s.ffpMargin + ffpGain);
      }
    }
    if (n === 90) delete a.mentor;
    if (n === 86) delete p.buyback;
    if (n === 87) delete p.matchPay;
    // D-01：后续事件的「买断原协议 / 缩减规模 / 取消合作」选项主动放弃对应条款。
    if (n === 93) delete w.contracts.exclusiveBrand;
    if (n === 94) delete w.contracts.building;
    if (n === 96) delete w.contracts.partner;
    return;
  }
  switch (n) {
    case 32:
      w.contracts.exclusive = absTurn(s) + 2;
      w.contracts.target = p.player_id;
      break;
    case 33:
      w.contracts.resale = true;
      break;
    case 34:
      if (s.receivables.length) {
        const r = s.receivables.shift();
        s.cash = round1(s.cash + args.cost);
        // 分期尾款在出售当季已按全价计入 FFP，提前折现只扣折损差额。
        if (receivableNeedsFfp(r))
          s.ffpMargin = round1(s.ffpMargin + args.cost);
        else
          s.ffpMargin = round1(
            s.ffpMargin - Math.max(0, round1((r.amount || 0) - args.cost)),
          );
      }
      break;
    case 35:
    case 67:
    case 68:
    case 69:
    case 95:
      queueScout(s);
      break;
    case 36:
      p.buyback = round1(calcMarketValue(p) * 1.15);
      break;
    case 37:
      p.relegation = true;
      break;
    case 38:
      p.matchPay = true;
      break;
    case 39:
      p.autoRenew = a.played + 2;
      break;
    case 41:
      p.contract_years++;
      break;
    case 42:
      // 事件的氛围奖励由目录统一发放，此处只改选并处理派系后果。
      changeCaptain(s, p);
      break;
    case 43:
      a.adapt = 20;
      break;
    case 44:
      a.pressure = Math.min(20, a.pressure + 2);
      break;
    case 46:
    case 90:
      a.mentor = true;
      break;
    case 48:
      p.injuredRounds = Math.max(0, p.injuredRounds - 1);
      break;
    case 51:
      p.injuredRounds = 0;
      break;
    case 52:
      w.contracts.exclusiveBrand = s.season;
      break;
    case 56:
      w.contracts.building = true;
      break;
    case 62: {
      const name = pickOne(["卢卡·贝尔", "尼科·雷斯", "莱昂·韦伯"]);
      w.specialist = { name, until: absTurn(s) + 3 };
      remember(s, "定位球教练 " + name + " 加盟，指导三回合", null, "教练");
      break;
    }
    case 65:
      if (s.coach) s.coach.contract_years++;
      break;
    case 71:
      w.contracts.partner = true;
      break;
    case 73:
      a.bond += 5;
      break;
    case 75:
      pledgeCareer(s, p, "出场", 5);
      break;
    case 76:
      p.position = p.position === "中场" ? "后腰" : "中场";
      a.converted = true;
      break;
    case 77: {
      const yi = w.youth.indexOf(p);
      if (yi < 0) break;
      const host = p.loan.clubId;
      endOutgoingLoan(s, p);
      w.youth.splice(yi, 1);
      p.departureDeal = true;
      depart(s, p, "租借买断");
      s.cash = round1(s.cash + args.cost);
      s.ffpMargin = round1(s.ffpMargin + args.cost);
      s.seasonStats.sold = round1((s.seasonStats.sold || 0) + args.cost);
      recordLeagueSale(s, p, args.cost);
      // 租方行使买断权，按实际效力队登记交易和永久合同。
      const deal = marketDeal(
        s,
        p,
        s.clubId,
        host,
        args.cost,
        args.cost,
        p.wage_k,
        3,
        p.role_promise,
      );
      commitWorldDeal(s, deal);
      break;
    }
    case 78:
      p.loan.share = 0.8;
      p.loan.priority = true;
      break;
    case 79:
      endOutgoingLoan(s, p);
      pledgeCareer(s, p, "出场", 5);
      break;
    case 80:
      p.loan.priority = true;
      break;
    case 81:
    case 100: {
      s.cash = round1(s.cash - args.cost);
      s.ffpMargin = round1(s.ffpMargin - args.cost);
      s.seasonStats.bought = round1((s.seasonStats.bought || 0) + args.cost);
      repurchaseFormer(s, p, args.cost, "旧将回购");
      break;
    }
    case 82:
      for (const y of w.youth) y.profile.mentor = true;
      break;
    case 86:
      s.cash = round1(s.cash + args.cost);
      s.ffpMargin = round1(s.ffpMargin + args.cost);
      s.seasonStats.sold = round1((s.seasonStats.sold || 0) + args.cost);
      removePlayer(s, p.player_id, args.cost);
      break;
    case 87:
      p.wage_k = Math.max(...s.squad.map((t) => t.wage_k));
      delete p.matchPay;
      break;
    case 88:
      p.contract_years++;
      delete p.autoRenew;
      break;
    case 94:
      w.level = Math.min(5, w.level + 1);
      delete w.contracts.building;
      break;
    case 98:
      a.breakthrough = true;
      break;
    case 99:
      a.grievance = false;
      break;
  }
}
function queueScout(s) {
  const reg = SCOUT_REGIONS[0];
  s.pendingScoutTrips.push({
    regionId: reg.id,
    regionName: reg.name,
    readyTurn: absTurn(s) + 1,
  });
}
function makeStory(row): EventDefinition {
  const n = row.no;
  return {
    ...eventMeta(n),
    when: (s) => storyAllowed(s, row),
    build(s, payload = {}) {
      // 人物和转会目标在抽中后才绑定，池子为空就把该名额还给调度器。
      const target = row.subject === "market" ? bestAvailableTarget(s) : null;
      if (row.subject === "market" && !target) return null;
      const people = storyGroup(s, row);
      // 同一题材优先抽取有明确动机的当事人，避免仅替换姓名。
      const tickets = people.flatMap((p) => {
        const a = profileOf(s, p);
        const bias =
          n === 42
            ? a.lead
            : n === 43
              ? 21 - a.adapt
              : n === 38 || n === 40
                ? a.money
                : n === 32
                  ? a.ambition + 20 - a.loyalty
                  : n === 45
                    ? 21 - a.pressure
                    : a.grievance
                      ? 20
                      : 1;
        return Array(1 + Math.floor(bias / 5)).fill(p);
      });
      const p = payload.pid
        ? storyPerson(s, payload.pid)
        : tickets.length
          ? pickOne(tickets)
          : null;
      if (!p && (payload.pid || row.texts[0].includes("{player}"))) return null;
      const args = {
        targetId: target?.player_id,
        pid: p?.player_id,
        cost: storyCost(s, n, p),
        source: payload.source,
      };
      const context =
        s.streak.lossStreak >= 2
          ? "连败之后"
          : s.ffpMargin <= 12
            ? "财务吃紧时"
            : s.round >= 9
              ? "冲刺阶段"
              : "本轮例会";
      const voice = p?.profile?.grievance
        ? "经纪人追问旧承诺。"
        : p?.profile?.origin === origins[0]
          ? "被青训队放弃的经历让他格外谨慎。"
          : p?.profile?.ambition > 15
            ? "经纪人希望有更大的舞台。"
            : "";
      return {
        text:
          context +
          "，" +
          fillTemplate(row.texts[0], { player: p?.name, target: target?.name }) +
          voice,
        args,
      };
    },
    options: row.options.map((o) => ({
      label: o.label,
      hint: (_, args) => storyHint(row, o, args),
      can(s, args) {
        const p = storyPerson(s, args.pid);
        if (args.pid && !p) return false;
        if (!o.idx && n === 42 && !storyGroup(s, row).includes(p)) return false;
        if (!o.idx && n === 78 && wageRoom(s) < p.wage_k * 0.3) return false;
        if (o.idx === 0 && n === 77 && (!p.loan || !s.world.youth.includes(p)))
          return false;
        if (
          !o.idx &&
          [81, 100].includes(n) &&
          (!s.world.former.includes(p) || p.resale || formerBuyBlock(s, p, args.cost))
        )
          return false;
        if (!o.idx && n === 86 && (p.incoming || s.squad.length <= 4))
          return false;
        if (!o.idx && n === 87) {
          const highest = Math.max(...s.squad.map((t) => t.wage_k));
          if (ligaWageBlock(s, highest - p.wage_k)) return false;
        }
        const spend =
          (!o.idx && [81, 100].includes(n) ? args.cost : 0) -
          Math.min(0, o.effects.find((e) => e.stat === "现金")?.delta || 0);
        return !spend || usableCash(s) >= spend;
      },
      resolve(s, args) {
        const p = storyPerson(s, args.pid);
        storyAction(s, n, o.idx, args);
        for (const e of o.effects) applyDelta(s, e.stat, e.delta);
        if (o.edge && rng() < o.edge.chance) {
          const now = absTurn(s);
          const w = s.world;
          w.queue.push({
            roster: n === 38 ? s.squad.map((t) => t.player_id) : [],
            target: o.edge.target,
            due: now + o.edge.delay,
            until: now + o.edge.expiry,
            pid: args.pid,
            source: n,
            season: s.season,
            played: p?.profile?.played,
          });
          w.started++;
        }
        return {
          text: o.label + " · " + storyHint(row, o, args),
          tone: "neutral",
        };
      },
    })),
  };
}
// 更衣室分数上下波动不改变同一张卡的剧情，沿用旧档已记录的事件时间。
function fingerprint(s, ev) {
  return ev.fingerprint ? ev.id + "|" + ev.fingerprint : ev.id;
}
function eligibleStory(s, ev, pid = null) {
  const h = s.world.history,
    t = absTurn(s);
  const old = h[ev.id];
  if (t - old < clamp(ev.cooldown, 6, 12) || t - h[fingerprint(s, ev)] < 36)
    return false;
  const p = pid && storyPerson(s, pid);
  const person = p ? personKey(p) : pid;
  // 新题材也要给同一球员留出间隔，已到期的因果链不受普通卡降权影响。
  return !pid || (
    !(t - h[ev.id + "@" + person] < 24) &&
    !(ev.category !== "flag" && ev.no < 85 && t - h["person:" + person] < 3) &&
    !s.inboxEvents.some((e) => e.args.pid === pid)
  );
}
function noteStory(s, ev, args) {
  const h = s.world.history,
    t = absTurn(s);
  // 次数跨赛季、跨任职保留。老档已触发过的卡至少记一次。
  if (ev.no) {
    const counts = s.career.director.eventCounts ??= {};
    counts[ev.id] = (counts[ev.id] ?? Number(h[ev.id] != null)) + 1;
  }
  h[ev.id] = h[fingerprint(s, ev)] = t;
  if (ev.tag) h["tag:" + ev.tag] = t;
  if (args.pid) {
    const p = storyPerson(s, args.pid);
    const person = p ? personKey(p) : args.pid;
    h[ev.id + "@" + person] = t;
    h["person:" + person] = t;
  }
}
function storyWeight(s, ev, poolSize: number) {
  const count = s.career.director.eventCounts?.[ev.id] ?? Number(s.world.history[ev.id] != null);
  const novelty = eventDecay(count, poolSize);
  const fav = {
    黄金一代: "青训",
    财政寒冬: "财政",
    更衣室政变: "更衣室",
    经纪人战争: "合同",
    伤病危机: "医疗",
    金元入侵: "转会",
    本土化运动: "青训",
    王朝末期: "旧将与主线",
    豪门复兴: "球探",
    欧战奇迹: "教练",
  };
  // 同类剧情短期只保留一成权重，危机结算和强制伏笔不参与加权。
  const tagWeight = absTurn(s) - s.world.history["tag:" + ev.tag] < 3 ? 0.1 : 1;
  return novelty * tagWeight * (fav[s.world.theme] === ev.tag ? 2 : 1);
}
function dueStories(s, limit = 2) {
  let count = 0;
  for (const q of [...s.world.queue]) {
    if (count >= limit) break;
    const ev = EVENTS_DATA[q.target - 1];
    if (
      q.due > absTurn(s) ||
      !readyThread(s, q) ||
      !eligibleStory(s, ev, q.pid)
    )
      continue;
    const out = ev.build(s, q);
    if (!out) continue;
    pushEventInstance(s, ev, out, true);
    closeThread(s, q, "进入决策");
    count++;
  }
  return count;
}
function recordChoice(s, inst, i, text) {
  const p = storyPerson(s, inst.args.pid);
  if (p) profileOf(s, p).bond += i === 0 ? 2 : -1;
  // 结算原文可能带有真实潜力，在线检索只读取标题和选项。
  const choice = inst.title + " / " + inst.options[i].label;
  const fact = remember(s, choice + " / " + text, p, "决策");
  Object.assign(fact, { choice });
}
