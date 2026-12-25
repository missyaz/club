// 数值建议与游戏状态分开，结算前失效的结果不会跨档或跨模式使用。
const forecasts = new WeakMap<object, any>();
function evaluation(s) {
  const key = [s.season, s.round, modeEpoch, s.world.seq].join("|");
  if (forecasts.get(s)?.key !== key)
    forecasts.set(s, { key, players: new Map(), prices: new Map() });
  return forecasts.get(s);
}
// 仅允许同一条线或相邻职责之间改位，门将不参与跨线转换。
const adjacentRoles = {
  中卫: ["边后卫", "后腰"],
  边后卫: ["中卫", "边锋"],
  后腰: ["中卫", "中场"],
  中场: ["后腰", "边锋"],
  边锋: ["边后卫", "中场", "前锋"],
  前锋: ["边锋"],
};
function eligiblePositions(p) {
  return p.profile.units > 0 || p.focus || p.profile.mentor
    ? adjacentRoles[p.position] || []
    : [];
}
// 来源包含本季实际训练和出场记录，不能跨人物、赛季或状态复用。
function developmentSource(s, p) {
  const a = p.profile;
  return JSON.stringify([
    s.season,
    personKey(p),
    p.position,
    a.units,
    a.form,
    a.injuries,
    !!p.focus,
    !!a.mentor,
  ]);
}
function acceptDevelopment(s, items, personality = false) {
  if (!Array.isArray(items)) return;
  for (const v of items) {
    const p = [...s.squad, ...s.world.youth, ...s.loanedPlayers].find(
      (p) => personKey(p) === v?.id,
    );
    if (
      !p ||
      typeof v.reason !== "string" ||
      !v.reason ||
      v.source !== developmentSource(s, p)
    )
      continue;
    const players = evaluation(s).players;
    const row = players.get(v.id) || {};
    if (personality) {
      if (
        ![
          "pro",
          "ambition",
          "loyalty",
          "pressure",
          "steady",
          "adapt",
          "injury",
          "discipline",
          "lead",
          "money",
        ].includes(v.key) ||
        !Number.isInteger(v.delta) ||
        Math.abs(v.delta) > 2 ||
        (v.trait && !["自律", "领袖", "抗压"].includes(v.trait)) ||
        (v.position != null &&
          v.position !== "" &&
          !eligiblePositions(p).includes(v.position))
      )
        continue;
      row.personality = v;
    } else {
      if (
        !Number.isFinite(v.multiplier) ||
        v.multiplier < 0.6 ||
        v.multiplier > 1.5 ||
        !Number.isInteger(v.pa) ||
        Math.abs(v.pa) > 3
      )
        continue;
      row.growth = v;
    }
    players.set(v.id, row);
  }
}
async function forecastGrowth(s, cfg) {
  if (!cfg.enabled || cfg.mode !== "deep" || !s.audit) return;
  const squad = [...s.squad, ...s.world.youth, ...s.loanedPlayers];
  const token = storyToken(s);
  for (let i = 0; i < squad.length; i += 12) {
    const players = squad.slice(i, i + 12).map((p) => ({
      ...visiblePlayer(p),
      source: developmentSource(s, p),
      positions: eligiblePositions(p),
      units: p.profile.units,
      form: p.profile.form,
      injuries: p.profile.injuries,
      focus: p.focus,
      mentor: !!p.profile.mentor,
      loan: p.loan?.results,
    }));
    const input = { players, ids: players.map((p) => p.id) };
    const [growth, traits] = await Promise.all(
      ["player-development", "personality-evolution"].map((name) =>
        runSkill(s, cfg, name, input),
      ),
    );
    if (!stillCurrent(s, token)) return;
    // 模型只能评价本批提供过依据的人物。
    for (const [result, personality] of [
      [growth, false],
      [traits, true],
    ] as const) {
      if (Array.isArray(result?.items))
        acceptDevelopment(
          s,
          result.items.filter((v) => input.ids.includes(v?.id)),
          personality,
        );
    }
  }
}
function marketKey(s, p, kind) {
  return JSON.stringify([
    s.world.id,
    s.clubId,
    kind,
    p.player_id,
    p.source_club_name,
    currentWindowKey(s),
    p.contract_years,
    p.releasePrice,
    p.market_value_m,
    s.market[p.player_id]?.clubPatience,
    s.world.theme,
    priceEvidence(s, p, kind),
    s.mediaBuffs?.saleBoost,
    s.mediaBuffs?.buyDiscount,
  ]);
}
function priceEvidence(s, p, kind) {
  const count = availableTargets(s).filter(
    (x) => x.position === p.position,
  ).length;
  return [
    kind,
    p.position,
    "同位置供应",
    count,
    "本队同位置人数",
    s.squad.filter((x) => x.position === p.position).length,
    "窗口",
    currentWindowKey(s),
  ].join(" ");
}
function validPrice(v, source) {
  return (
    v?.source === source &&
    // 理由是单项供需维度，不允许附加自由文本重复计算年龄、能力或合同。
    ["同位置供应", "本队同位置人数"].includes(v.reason) &&
    Number.isFinite(v.factor) &&
    v.factor >= 0.7 &&
    v.factor <= 1.5 &&
    ["降低", "维持", "提高"].includes(v.wage) &&
    ["拒绝", "观望", "愿意"].includes(v.will)
  );
}
async function forecastPrices(s, cfg) {
  if (!cfg.enabled || cfg.mode !== "deep" || !isWindowOpen(s)) return;
  // 同一窗口重复发起估价时，只接收最新一批，已展示的报价始终锁定。
  const token = storyToken(s);
  const plan = evaluation(s);
  const batchId = Symbol();
  plan.priceBatch = batchId;
  for (const [kind, players] of [
    ["buy", availableTargets(s)],
    ["sell", s.squad],
  ] as const) {
    const rows = players
      .map((p) => ({
        id: p.player_id,
        source: priceEvidence(s, p, kind),
        key: marketKey(s, p, kind),
      }))
      .filter((r) => !s.world.quotes?.[r.key]);
    for (let i = 0; i < rows.length; i += 16) {
      const batch = rows.slice(i, i + 16);
      const result = await runSkill(s, cfg, "market-valuation", {
        market: batch.map(({ id, source }) => ({ id, source })),
      });
      if (
        !stillCurrent(s, token) ||
        plan.priceBatch !== batchId ||
        !Array.isArray(result?.items)
      )
        return;
      for (const row of batch) {
        const v = result.items.find((x) => x?.id === row.id);
        if (!s.world.quotes?.[row.key] && validPrice(v, row.source))
          plan.prices.set(row.key, v);
      }
    }
  }
}
function lockPrice(s, p, kind) {
  const key = marketKey(s, p, kind);
  const quotes = (s.world.quotes ??= {});
  const suggestion = evaluation(s).prices.get(key);
  return (quotes[key] ??= validPrice(suggestion, priceEvidence(s, p, kind))
    ? {
        factor: suggestion.factor,
        source: suggestion.source,
        wage: suggestion.wage,
        will: suggestion.will,
        reason: suggestion.reason,
      }
    : { factor: 1, wage: "维持", will: "观望", reason: "本地估值" });
}

const actionHints = {
  create_transfer_offer: "征集转会报价",
  create_loan_offer: "征集外租意向",
  request_transfer: "提出离队申请",
  request_renewal: "要求续约",
  request_meeting: "主帅面谈，关系 +2",
  create_promise: "承诺五回合内出场",
  create_conflict: "更衣室 −3，董事会信任 +2",
  create_relationship: "球员关系 +2",
  generate_prospect: "派球探，1 AP",
  trigger_development: "专项指导，€2M",
  schedule_followup: "两回合后复查",
  publish_news: "公开声明，信任 +1",
  sponsor: "安排赞助洽谈",
};
function eventInput(s) {
  return {
    actions: Object.keys(actionHints),
    sources: visibleFacts(s)
      .slice(-20)
      .map(({ id, person, kind, text }) => ({ id, person, kind, text })),
    players: s.squad.map(visiblePlayer),
  };
}
function canPerform(s, p, types) {
  return (
    !!p &&
    types.every((t) => Object.hasOwn(actionHints, t)) &&
    // 赞助洽谈在下一轮送达，T09 到账后不能再签。
    (!types.includes("sponsor") ||
      (canChangeSponsor(s) &&
        s.round < 8 &&
        !s.world.followups?.some((q) => q.type === "sponsor") &&
        !s.inboxEvents.some((e) => e.args.type === "sponsor"))) &&
    (!types.includes("create_loan_offer") || loanCandidate(p)) &&
    (!types.includes("create_transfer_offer") ||
      getSellablePlayers(s, true).includes(p)) &&
    (!types.includes("generate_prospect") || s.ap >= 1) &&
    (!types.includes("trigger_development") ||
      (usableCash(s) >= 2 && !p.profile.mentor)) &&
    (!types.includes("create_promise") ||
      !s.world.promises.some(
        (q) =>
          q.id === personKey(p) &&
          q.status === "进行中" &&
          q.condition === "出场",
      )) &&
    (!types.includes("request_meeting") || s.coach) &&
    types.filter((t) =>
      [
        "request_renewal",
        "request_transfer",
        "create_transfer_offer",
        "create_loan_offer",
      ].includes(t),
    ).length <= 1
  );
}
function validateEvent(s, event) {
  const p = s.squad.find((p) => personKey(p) === event?.pid);
  if (
    !p ||
    !visibleFacts(s).some(
      (f) => f.id === event.source && (!f.person || f.person === event.pid),
    ) ||
    ![event.title, event.text].every(
      (x) => typeof x === "string" && x.trim(),
    ) ||
    !Array.isArray(event.options) ||
    event.options.length < 2 ||
    event.options.length > 4
  )
    return null;
  const choices = [];
  const seen = new Set();
  for (const o of event.options) {
    if (
      typeof o?.label !== "string" ||
      !o.label.trim() ||
      !Array.isArray(o.actions) ||
      !o.actions.length ||
      o.actions.some(
        (a) => !a || Object.keys(a).length !== 1 || typeof a.type !== "string",
      )
    )
      return null;
    const types = o.actions.map((a) => a.type);
    const key = types.slice().sort().join("|");
    if (
      !canPerform(s, p, types) ||
      seen.has(key) ||
      new Set(types).size !== types.length
    )
      return null;
    seen.add(key);
    choices.push({
      label: o.label,
      types,
      hint: types.map((t) => actionHints[t]).join(" · "),
    });
  }
  if (
    !choices.some(
      (o) =>
        !o.types.some((t) =>
          [
            "generate_prospect",
            "trigger_development",
            "create_promise",
            "request_meeting",
          ].includes(t),
        ),
    )
  )
    return null;
  // 以动作集合确定家族，选项组合确定剧情。标题和模型提供的编号都不能绕过冷却。
  const actions = [...new Set(choices.flatMap((o) => o.types))].sort();
  const family = {
    id: "original:" + actions.join(","),
    no: 0,
    tag: "原创",
    cooldown: 9,
    fingerprint: choices
      .map((o) => o.types.slice().sort().join(","))
      .sort()
      .join("|"),
  };
  if (!eligibleStory(s, family, p.player_id)) return null;
  return { p, family, choices };
}
// 原创卡与固定卡共用调度和冷却记录。
function attachEvent(s, event, manual = false) {
  const valid = validateEvent(s, event);
  if (!valid) return false;
  const { family, p, choices } = valid;
  pushEventInstance(
    s,
    { ...family, options: choices },
    { args: { pid: p.player_id }, title: event.title, text: event.text },
    false,
  );
  const card = s.inboxEvents.at(-1);
  Object.assign(card, {
    eventId: "__director__",
    isAI: true,
    manual,
    source: event.source,
    options: choices,
  });
  return true;
}
// 展示和点击时共用同一组选项条件，避免把整卡失效与单项失效混淆。
function proposalAvailability(s, inst, p) {
  return inst.options.map(
    (o) => Array.isArray(o.types) && canPerform(s, p, o.types),
  );
}
function resolveProposal(s, inst, i, index) {
  const p = findPlayer(s, inst.args.pid);
  const opt = inst.options[index];
  if (!opt) return { ok: false, message: "无效选项" };
  const available = proposalAvailability(s, inst, p);
  if (!available.some(Boolean)) {
    s.inboxEvents.splice(i, 1);
    const message = "原条件已失效，事项关闭，不产生奖惩";
    remember(s, inst.title + " · " + message, p, "剧情");
    return { ok: true, message };
  }
  if (!available[index])
    return { ok: false, message: "当前条件不允许，未执行任何动作" };
  for (const t of opt.types) {
    switch (t) {
      case "request_meeting":
        s.coach.relation = clamp(s.coach.relation + 2, 0, 100);
        break;
      case "create_promise":
        pledgeCareer(s, p, "出场", 5);
        break;
      case "create_conflict":
        s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
        s.trust = clamp(s.trust + 2, 0, 100);
        break;
      case "create_relationship":
        p.profile.bond += 2;
        break;
      case "generate_prospect":
        s.ap--;
        queueScout(s);
        break;
      case "trigger_development":
        s.cash = round1(s.cash - 2);
        recordLedger(s, "专项指导", -2);
        p.profile.mentor = true;
        break;
      case "publish_news":
        s.trust = clamp(s.trust + 1, 0, 100);
        break;
      default:
        (s.world.followups ??= []).push({
          key: inst.uid + t,
          source: inst.source,
          pid: personKey(p),
          type: t,
          due: absTurn(s) + (t === "schedule_followup" ? 2 : 1),
        });
    }
  }
  const choice = inst.title + " · " + opt.hint;
  Object.assign(remember(s, choice, p, "决策"), { choice });
  s.inboxEvents.splice(i, 1);
  addNews(s, "event", "决定", inst.title, opt.hint, "info");
  // 组合动作全部落账后，按普通事件的顺序更新权力预警和结局。
  syncDominion(s);
  checkFailures(s);
  return { ok: true, message: opt.hint };
}
// 经营事项必须进入现有签约流程。窗口未开时保留请求，转会报价仍由玩家在挂牌页确认。
function deliverBusiness(s, p, q) {
  if (q.type === "create_transfer_offer") {
    if (!isWindowOpen(s) || s.listing || s.negotiation) return null;
    const result = startListing(s, p.player_id);
    return result.ok
      ? result.message + " 请在挂牌与租借页处理。"
      : result.message;
  }
  const sponsor = q.type === "sponsor";
  if (sponsor && !canChangeSponsor(s))
    return "赞助已签约或窗口已关闭，洽谈结束";
  if (!sponsor) {
    const check = canLoanOut(s, p);
    // 窗口、谈判和关联待办只延后邀约，真实资格不符才结束。
    if (!check.ok) return check.retry ? null : check.reason;
  }
  if (
    s.inboxEvents.length >= 2 ||
    s.inboxEvents.some((c) => c.args.type === q.type)
  )
    return null;
  const terms = sponsor
    ? SPONSOR_TIERS.map((t) => ({
        label: t.name,
        hint:
          "总额 €" +
          sponsorDealTotal(s, t) +
          "M · 风险 " +
          Math.round(t.risk * 100) +
          "%",
        tier: t.id,
        total: sponsorDealTotal(s, t),
      }))
    : [
        {
          label: "确认外租",
          hint:
            loanDestination(s, p.player_id) + " · 本队承担 50% 周薪 · 可召回",
        },
      ];
  const title = sponsor ? "胸前赞助洽谈" : p.name + " · 外租邀约";
  s.inboxEvents.push({
    uid: "business_" + q.key,
    eventId: "__business__",
    isAI: true,
    isFlag: false,
    no: 0,
    tag: sponsor ? "财政" : "转会",
    title,
    text: sponsor
      ? "选择本季赞助方案，签约后不可再次更换。"
      : "确认后进入外租练级池。",
    args: { pid: sponsor ? null : p.player_id, type: q.type },
    options: [...terms, { label: "婉拒", hint: "不签约" }],
  });
  return title + "已加入待办";
}
function resolveBusiness(s, card, i, index) {
  const option = card.options[index];
  if (!option) return { ok: false, message: "无效选项" };
  // 签约会把球员移出一线队，先保留事实归属。
  const target = card.args.pid ? findPlayer(s, card.args.pid) : null;
  let result = { ok: true, message: "已婉拒" };
  if (index !== card.options.length - 1) {
    if (card.args.type === "sponsor") {
      const tier = SPONSOR_TIERS.find((t) => t.id === option.tier);
      if (!tier || sponsorDealTotal(s, tier) !== option.total)
        return { ok: false, message: "报价已变化，请婉拒后在财报页重新选择" };
      result = chooseSponsor(s, tier.id);
    } else result = loanOutPlayer(s, card.args.pid, card);
  }
  if (result.ok) {
    s.inboxEvents.splice(i, 1);
    remember(s, card.title + " · " + result.message, target, "剧情");
  }
  return result;
}
function settleFollowups(s) {
  const w = s.world;
  for (const q of w.followups || []) {
    if (q.due > absTurn(s)) continue;
    // 赞助义务属于俱乐部，不随发起球员离队而消失。
    const sponsor = q.type === "sponsor";
    const p = sponsor ? null : s.squad.find((p) => personKey(p) === q.pid);
    if (
      sponsor ||
      (p && ["create_transfer_offer", "create_loan_offer"].includes(q.type))
    ) {
      const message = deliverBusiness(s, p, q);
      if (message === null) {
        q.due = absTurn(s) + 1;
      } else {
        addNews(s, "event", "后续", actionHints[q.type], message, "info");
        remember(s, message, p, "剧情");
      }
      continue;
    }
    const text = p
      ? actionHints[q.type] +
        " · " +
        p.name +
        " · 当前估值 €" +
        calcMarketValue(p) +
        "M"
      : "已离队，事项关闭";
    if (p) {
      p.profile.request = q.type;
      if (q.type === "request_transfer") p.profile.grievance = true;
      if (q.type === "request_renewal") p.profile.bond--;
    }
    addNews(s, "event", "后续", "事项回访", text, "info");
    remember(s, text, p, "剧情");
  }
  w.followups = (w.followups || []).filter((q) => q.due > absTurn(s));
}
