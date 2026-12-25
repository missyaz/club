// 数值建议与游戏状态分开，结算前失效的结果不会跨档或跨模式使用。
const forecasts = new WeakMap<object, any>();
function evaluation(s) {
  const key = [s.season, s.round, modeEpoch, s.world.seq].join("|");
  if (forecasts.get(s)?.key !== key)
    forecasts.set(s, { key, players: new Map(), prices: new Map() });
  return forecasts.get(s);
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
      !visibleFacts(s).some((f) => f.id === v.source && f.person === v.id)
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
        (v.position && !(v.position === p.position && p.profile.units > 0))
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
    acceptDevelopment(s, growth?.items);
    acceptDevelopment(s, traits?.items, true);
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
    typeof v.reason === "string" &&
    v.reason.trim() &&
    Number.isFinite(v.factor) &&
    v.factor >= 0.7 &&
    v.factor <= 1.5 &&
    ["降低", "维持", "提高"].includes(v.wage) &&
    ["拒绝", "观望", "愿意"].includes(v.will)
  );
}
async function forecastPrices(s, cfg) {
  if (!cfg.enabled || cfg.mode !== "deep" || !isWindowOpen(s)) return;
  const token = storyToken(s);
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
      if (!stillCurrent(s, token) || !Array.isArray(result?.items)) return;
      for (const row of batch) {
        const v = result.items.find((x) => x?.id === row.id);
        if (validPrice(v, row.source)) evaluation(s).prices.set(row.key, v);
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
    families: offlineCards(s)
      .filter((e) => eligibleStory(s, e))
      .map((e) => [e.no, e.title]),
    players: s.squad.map(visiblePlayer),
  };
}
function canPerform(s, p, types) {
  return (
    !!p &&
    types.every((t) => Object.hasOwn(actionHints, t)) &&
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
  const family = offlineCards(s).find((e) => e.no === event?.family);
  if (
    !family ||
    !p ||
    !eligibleStory(s, family, p.player_id) ||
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
  return { p, family, choices };
}
// 先校验全部选项，复用 SQL 家族冷却，再登记实际采用的卡。
function attachEvent(s, event, manual = false) {
  const valid = validateEvent(s, event);
  if (!valid) return false;
  const { family, p, choices } = valid;
  const signature = [
    family.id,
    ...choices.map((o) => o.types.slice().sort().join(",")).sort(),
  ].join("|");
  if (absTurn(s) - s.world.history[signature] < 36) return false;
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
  s.world.history[signature] = absTurn(s);
  return true;
}
function resolveProposal(s, inst, i, index) {
  const p = findPlayer(s, inst.args.pid);
  const opt = inst.options[index];
  if (!Array.isArray(opt?.types) || !canPerform(s, p, opt.types))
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
  remember(s, inst.title + " · " + opt.hint, p, "决策");
  s.inboxEvents.splice(i, 1);
  addNews(s, "event", "决定", inst.title, opt.hint, "info");
  return { ok: true, message: opt.hint };
}
function settleFollowups(s) {
  const w = s.world;
  for (const q of w.followups || []) {
    if (q.due > absTurn(s)) continue;
    const p = s.squad.find((p) => personKey(p) === q.pid);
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
