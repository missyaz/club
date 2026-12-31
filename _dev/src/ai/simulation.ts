// 数值建议只在本档、俱乐部、回合和当前 AI 模式内有效。聊天和新闻不会重置整批建议。
const forecasts = new WeakMap<object, any>();
function forecastScope(s) {
  return JSON.stringify([s.world.id, s.clubId, s.season, s.round, modeEpoch]);
}
function evaluation(s) {
  const key = forecastScope(s);
  if (forecasts.get(s)?.key !== key)
    forecasts.set(s, { key, players: new Map(), prices: new Map() });
  const plan = forecasts.get(s);
  // 季末结算也走这里，只丢弃离队或成长依据已变化的球员。
  if (plan.players.size) {
    const people = new Map(
      [...s.squad, ...s.world.youth, ...s.loanedPlayers].map(
        (p) => [personKey(p), p] as const,
      ),
    );
    for (const [id, row] of plan.players) {
      const p = people.get(id);
      if (
        !p ||
        (row.growth ?? row.personality).source !== developmentSource(s, p)
      )
        plan.players.delete(id);
    }
  }
  return plan;
}

// 价格、成长可并行请求。同类请求以后发批次为准，换档、切换模式或跨回合立即作废。
function beginForecast(s, kind: "priceBatch" | "growthBatch") {
  const plan = evaluation(s);
  const batch = Symbol();
  plan[kind] = batch;
  return () =>
    forecasts.get(s) === plan &&
    plan.key === forecastScope(s) &&
    plan[kind] === batch &&
    (typeof document === "undefined" ||
      (App.state === s && App.screen === "game"));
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
    p.age,
    p.ability,
    a.played,
    a.units,
    a.form,
    a.injuries,
    !!p.focus,
    !!a.mentor,
    p.loan?.results,
  ]);
}
function acceptDevelopment(s, items, personality = false) {
  if (!Array.isArray(items)) return;
  const players = evaluation(s).players;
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
  const isCurrent = beginForecast(s, "growthBatch");
  const known = evaluation(s).players;
  const squad = [...s.squad, ...s.world.youth, ...s.loanedPlayers].filter(
    (p) => {
      const row = known.get(personKey(p));
      return !row?.growth || !row.personality;
    },
  );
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
        runSkill(s, cfg, name, input, isCurrent),
      ),
    );
    if (!isCurrent() || !s.audit) return;
    // 模型只能评价本批提供过依据的人物。
    for (const [result, personality] of [
      [growth, false],
      [traits, true],
    ] as const) {
      if (Array.isArray(result?.items))
        acceptDevelopment(
          s,
          result.items.filter((v) =>
            players.some((p) => p.id === v?.id && p.source === v.source),
          ),
          personality,
        );
    }
  }
}
// 买方只能看到球探展示的区间和公开要价，不能把隐藏能力、性格、医疗风险或忠诚度发给模型。
function marketContext(s, p, kind) {
  const buying = kind === "buy";
  const request = p.profile?.request;
  const will =
    request === "request_transfer"
      ? "申请转会"
      : request === "request_renewal"
        ? "要求续约"
        : "未表态";
  return {
    id: p.player_id,
    kind,
    name: p.name,
    age: p.age,
    position: p.position,
    club: buying ? p.source_club_name : s.clubName,
    ability: buying ? scoutPreview(s, p).ability : p.ability,
    wage_k: buying ? p.desired_wage_k : p.wage_k,
    role: buying ? p.desired_role : p.role_promise,
    contract_years: p.contract_years ?? null,
    reference_m: buying ? effectiveAskingFee(s, p) : p.market_value_m,
    will,
    source: priceEvidence(s, p, kind),
  };
}

function marketKey(
  s,
  p,
  kind,
  row = marketContext(s, p, kind),
  readOnly = false,
) {
  const key = [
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
    row.source,
    s.mediaBuffs?.saleBoost,
    s.mediaBuffs?.buyDiscount,
  ];
  // 旧档首次命中时沿用已展示的报价，以后真实合同和意愿变化才允许重估。
  const legacy = JSON.stringify(key);
  const current = JSON.stringify([
    ...key,
    row.age,
    row.wage_k,
    row.role,
    row.reference_m,
    row.will,
  ]);
  if (s.world.quotes?.[legacy]) {
    // 顾问预览读取已有报价，真正交易时再迁移键。
    if (readOnly) return s.world.quotes[current] ? current : legacy;
    s.world.quotes[current] ??= s.world.quotes[legacy];
    delete s.world.quotes[legacy];
  }
  return current;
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
    typeof v.reason === "string" &&
    !!v.reason.trim() &&
    v.reason.length <= 120 &&
    // source 必须逐字对应本地供需。允许自然语言说明，不让已计价的因素再次调价。
    !/再(?:次)?(?:加价|溢价|计价|折价)/.test(v.reason) &&
    !/€\s*\d|\d+(?:\.\d+)?\s*(?:岁|[MK]|万欧|亿欧)|(?:能力|潜力|薪资|工资|年龄|合同|解约金|忠诚度)\D{0,6}\d|[\r\n]/i.test(
      v.reason,
    ) &&
    Number.isFinite(v.factor) &&
    v.factor >= 0.7 &&
    v.factor <= 1.5 &&
    ["降低", "维持", "提高"].includes(v.wage) &&
    ["拒绝", "观望", "愿意"].includes(v.will)
  );
}
async function forecastPrices(s, cfg) {
  if (!cfg.enabled || cfg.mode !== "deep" || !isWindowOpen(s)) return;
  const isCurrent = beginForecast(s, "priceBatch");
  const plan = evaluation(s);
  for (const [kind, players] of [
    ["buy", availableTargets(s)],
    ["sell", s.squad],
  ] as const) {
    const rows = players
      .map((p) => {
        const row = marketContext(s, p, kind);
        return { row, key: marketKey(s, p, kind, row) };
      })
      .filter(({ key }) => !s.world.quotes?.[key] && !plan.prices.has(key));
    for (let i = 0; i < rows.length; i += 16) {
      const batch = rows.slice(i, i + 16);
      const market = batch.map(({ row }) => row);
      const result = await runSkill(
        s,
        cfg,
        "market-valuation",
        {
          market,
          ids: market.map((row) => row.id),
        },
        isCurrent,
      );
      if (!isCurrent() || !isWindowOpen(s)) return;
      if (!Array.isArray(result?.items)) continue;
      for (const { row, key } of batch) {
        const v = result.items.find((x) => x?.id === row.id);
        if (s.world.quotes?.[key] || !validPrice(v, row.source)) continue;
        // 回复等待期间可能已转会或续约。逐人重查，其他人无需跟着回退。
        const current =
          kind === "sell"
            ? findPlayer(s, row.id)
            : isTargetAvailable(s, row.id) && getTargetDef(s, row.id);
        if (current && key === marketKey(s, current, kind))
          plan.prices.set(key, v);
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
function storySources(s) {
  const w = s.world;
  const recent = visibleFacts(s).reverse();
  // 只从本档仍可验证的可见事实取证。历史摘要和未发生的后果不能当作来源。
  const priority = activeStoryFactIds(s);
  for (const q of w.promises) {
    if (q.status !== "进行中") continue;
    const fact = recent.find(
      (f) =>
        f.kind === "承诺" &&
        f.person === q.id &&
        f.season === q.season &&
        !f.event &&
        f.text.includes(q.condition),
    );
    if (fact) priority.add(fact.id);
  }
  for (const q of w.queue) {
    // 固定事件队列的 source 是模板号，通过当时的人物与决策找回事实编号。
    const p = storyPerson(s, q.pid);
    const id = p ? personKey(p) : q.pid || "";
    const original = eventRow(q.source)?.title;
    const relevant = (f) => f.person === id && f.season === q.season;
    const decision = recent.find(
      (f) =>
        relevant(f) &&
        f.kind === "决策" &&
        original &&
        f.text.startsWith(original),
    );
    const fact = decision || recent.find(relevant);
    if (fact) priority.add(fact.id);
  }
  // 未结事项先占位，再按时间倒序装入完整记录。超长单条不能挤掉其他素材。
  const rows = [];
  let room = 6000;
  recent.sort(
    (a, b) => Number(priority.has(b.id)) - Number(priority.has(a.id)),
  );
  for (const f of recent) {
    const size = codePoints(JSON.stringify(f));
    if (size > room) continue;
    rows.push(f);
    room -= size;
  }
  return rows;
}

// 非枚举属性只供当前会话查看，不进入存档和回合快照。
function logAiDispatch(s, skill: string, status: "accepted" | "rejected" | "fallback", reason: string) {
  Object.defineProperty(s.world, "aiLastLog", {
    configurable: true, enumerable: false,
    value: { round: s.round, skill, status, reason },
  });
}

function eventInput(s) {
  return {
    actions: Object.keys(actionHints),
    sources: storySources(s),
    blockedDaily: seriousRound(s),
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
    (event.source != null && event.source !== "situation" && !visibleFacts(s).some(
      (f) => f.id === event.source && (!f.person || f.person === event.pid),
    )) ||
    ![event.title, event.text].every(
      (x) => validNarrative(x) && x.length <= 300,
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
      !validNarrative(o?.label) || o.label.length > 64 ||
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
  // 用经审核的动作识别轻松日常，避免“日常训练引发续约争议”等标题误判。
  const light = actions.every((type) =>
    ["create_relationship", "publish_news", "schedule_followup"].includes(type),
  );
  if (seriousRound(s) && (light || event.tag === "日常")) return null;
  const family = {
    id: "original:" + actions.join(","),
    no: 0,
    tag: "原创",
    cooldown: 12,
    fingerprint: choices
      .map((o) => o.types.slice().sort().join(","))
      .sort()
      .join("|"),
  };
  // 标题去掉球员名和标点后独立计时，换动作不能重发同一故事。
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, "");
  const title = normalize(event.title).replaceAll(normalize(p.name), "");
  const titleKey = "originalTitle:" + title;
  const actorKey = "originalPerson:" + personKey(p);
  const history = s.world.history;
  const turn = absTurn(s);
  if ((title && turn - history[titleKey] < 12) || turn - history[actorKey] < 6 ||
      !eligibleStory(s, family, p.player_id)) return null;
  return { p, family, choices, titleKey, actorKey };
}
// 原创卡与固定卡共用调度和冷却记录。
function attachEvent(s, event, manual = false) {
  const valid = validateEvent(s, event);
  if (!valid) return false;
  const { family, p, choices, titleKey, actorKey } = valid;
  // 只在发卡时登记，候选预检不消耗名额。
  s.world.history[titleKey] = s.world.history[actorKey] = absTurn(s);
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
  // 业务邀约按对象计时，不阻塞其他球员。
  const business = {
    id: "__business__:" + q.type + (sponsor ? "" : ":" + personKey(p)),
    tag: sponsor ? "财政" : "转会",
  };
  if (absTurn(s) - s.world.history[business.id] < 6) return null;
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
  noteStory(s, business, { pid: sponsor ? null : p.player_id });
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
