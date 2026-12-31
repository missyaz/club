// 每轮只交给编辑已发生的重点事实。真实比分、合约、选项效果均由本地保管。
function editorialStories(s, deep: boolean) {
  const items = s.director.worldBrief?.turn === worldTurn(s) ? s.director.worldBrief.items : [];
  const stories = items.slice(0, deep ? 4 : 1).map(({ title, detail, tag }, i) => ({
    id: "news" + i, title, detail, tag,
  }));
  const window = s.lastWindow;
  if (window?.season === s.season && window.round === s.round) {
    const game = window.results.slice().sort((a, b) =>
      Math.abs(b.gf - b.ga) - Math.abs(a.gf - a.ga))[0];
    if (game) stories.push({
      id: "league", tag: "联赛战报",
      title: s.clubName + " " + game.gf + "-" + game.ga + " " + game.opponent,
      detail: [game.home ? "主场" : "客场", ...(game.incidents ?? [])].join(" · "),
    });
  }
  for (const run of [s.cupRun, s.domesticCupRun]) {
    for (const node of run?.nodes ?? []) {
      if (node.round !== s.round || !node.result) continue;
      stories.push({
        id: "cup" + stories.length, tag: run.name + node.label,
        title: s.clubName + " " + node.score + " " + node.opponent,
        detail: [node.status, ...(node.incidents ?? [])].join(" · "),
      });
    }
  }
  return deep ? stories : stories.slice(-2);
}

function editorialInput(s, deep: boolean) {
  const stories = editorialStories(s, deep);
  if (!deep) return { stories };
  const pc = ensureV40(s).press;
  const press = pc?.active && pc.round === s.round && !pc.step
    ? pc.questions.map(({ prompt, options }) => ({
      prompt: prompt.replace(/€[\d.]+M/g, "相应金额"),
      options: options.map(({ id, label }) => ({ id, label })),
    })) : [];
  const draws = upcomingDraws(s).map(({ cup, options }) => ({
    kind: cup.kind, name: cup.name, candidates: options.map((o) => o.summary),
  }));
  const report = rotationReport(s);
  const agents = s.squad.filter((p) => p.exitRequest || p.payClaim).map((p) => ({
    id: personKey(p), name: p.name,
    status: p.exitRequest?.status ?? "同角色球员要求加薪",
  }));
  const settled = s.director.lastSettlement;
  if (settled?.turn === worldTurn(s))
    agents.unshift({ id: settled.id, name: settled.name, status: "和解撤回" });
  const workload = {
    style: report.style, depth: report.grade, priority: report.priority,
    warnings: report.warnings.slice(0, 3).map(({ name, reason }) => ({ name, reason })),
    atmosphere: fanMoodMeta(s).label,
    settling: !!footballWorld(s).clubs[s.clubId]?.form?.settling,
  };
  return { stories, press, draws, workload, agents: agents.slice(0, 2) };
}

// 只按发出的编号匹配短句。数字和人名使用本地占位替换，不接收模型拼出的赛果。
// 记者只表达观感，身份、进球、牌色与胜负全由本地事件栏呈现。
function validMatchComment(value: unknown): value is string {
  return editorialLine(value) && value.length <= 65 &&
    /^[\p{Script=Han}，。！？、…\s]+$/u.test(value) &&
    !/进球|破门|扳平|反超|点球|绝杀|红牌|黄牌|胜出|失利|受伤|伤退|出局|领先|落后|比分|夺冠|晋级/.test(value) &&
    !CLUBS_DB.clubs.some(c => value.includes(c.display_name) ||
      c.core_squad.some(p => p.name.split("·").some(part => part.length > 1 && value.includes(part))));
}

function editorialLine(value: unknown): value is string {
  return validNarrative(value) && value.length <= 90 &&
    !/[\d０-９<>·]|[A-Za-z]{3,}|[零一二三四五六七八九十]+比[零一二三四五六七八九十]+/.test(value) &&
    !/(?:已|确认|官宣|正式)(?:经|被)?(?:解雇|下课|夺冠|退役|转会|晋级|出局|受伤|降级)/.test(value);
}

function applyEditorialCopy(s, response, input, deep: boolean) {
  const byId = (list, id) => Array.isArray(list) ? list.find((row) => row?.id === id) : null;
  for (const story of input.stories) {
    const row = byId(response.stories, story.id);
    if (!row) continue;
    const title = editorialLine(row.headline) && row.headline.split("{事实}").length === 2
      ? row.headline.replace("{事实}", () => story.title) : story.title;
    const detail = editorialLine(row.comment) ? story.detail + " · 名记点评：" + row.comment : story.detail;
    const news = s.news.find((n) => n.season === s.season && n.round === s.round &&
      n.tag === story.tag && n.title === story.title);
    if (news) Object.assign(news, { title, text: detail });
    else if (title !== story.title || detail !== story.detail)
      addNews(s, "match", story.tag, title, detail, "info");
    if (editorialLine(row.fan))
      pushFanComment(s, "@看台回声", row.fan, "boomerang", story.tag);
  }
  if (!deep) return;
  for (const draw of input.draws) {
    const answer = Array.isArray(response.draws)
      ? response.draws.find((row) => row?.kind === draw.kind)
      : { index: response.draw, comment: response.comment };
    const valid = draw.candidates.some((o) => o.index === answer?.index);
    selectCupDraw(s, valid ? answer.index : 0,
      valid && editorialLine(answer.comment) ? answer.comment : "", draw.kind);
  }
  for (const agent of input.agents) {
    const row = byId(response.agents, agent.id);
    if (editorialLine(row?.text))
      addNews(s, "team", "经纪人来信", agent.name + " · " + agent.status, row.text, "info");
  }
  const pc = ensureV40(s).press;
  if (!input.press.length || !pc?.active || pc.step) return;
  for (const q of pc.questions) {
    for (const option of q.options) {
      const row = byId(response.pressComments, option.id);
      if (editorialLine(row?.media)) option.apply.mediaLine = row.media;
      if (editorialLine(row?.fan)) option.apply.fanQuote = row.fan;
    }
  }
}

// 操作已经在本地结算。只允许给同一回合、同一次操作附加台词。
async function polishAction(s, cfg, phase: "coach" | "ticket" | "agent", draft?: TicketPrices) {
  if (!cfg.enabled || !cfg.apiKey || (phase !== "ticket" && cfg.mode !== "deep")) return;
  const token = storyToken(s);
  const coach = s.director.priorityReply;
  const agent = s.director.agentReply;
  const policy = clubOperations(s).ticketPolicy;
  let task;
  if (phase === "ticket") {
    const { delta, ratio, sold } = ticketSentiment(s, draft);
    task = {
      phase, direction: ["反对", "观望", "支持"][delta + 1], changePercent: Math.round((ratio - 1) * 100),
      sold, unbeaten: s.streak.unbeaten, losses: s.streak.lossStreak, atmosphere: fanMoodMeta(s).label,
    };
  } else if (phase === "coach") {
    task = { phase, priority: coach.priority, response: coach.response };
  } else task = { phase, status: agent.status };
  const answer = await runSkill(s, cfg, "editor", task);
  if (!stillCurrent(s, token) || !editorialLine(answer?.text)) return;
  if (phase === "ticket") {
    if ((task.direction === "反对" && /支持涨|欢迎涨|欣然接受/.test(answer.text)) ||
        (task.direction !== "反对" && /抵制|抗议|罢看/.test(answer.text))) return;
    policy.lastFloatSummary = task.direction + " · " + answer.text;
  } else if (phase === "coach") coach.line = answer.text;
  else addNews(s, "team", "经纪人回应", agent.name + " · " + agent.status, answer.text, "info");
  GameStorage.save(s);
  if (typeof document !== "undefined") render();
}

// 只翻译筛选条件。没有候选名单、球探真值或隐性意愿进入请求。
async function interpretPlayerSearch(s, cfg, text: string): Promise<WorldPlayerQuery> {
  const limits = { minAge: 60, maxAge: 60, minAbility: 100, maxFee: 2000, maxWageK: 5000 };
  const flags = ["affordableOnly", "fitOnly", "contractYearOnly", "willingOnly", "loanOnly", "excludeUntouchable"];
  const result = cfg.enabled && cfg.mode === "deep" ? await runSkill(s, cfg, "editor", {
    phase: "search", text: text.slice(0, 120),
    fields: [...Object.keys(limits), ...flags, "position", "league", "origin"],
    positions: targetPosition.source.split("|"), leagues: LEAGUES, origins: ["homegrown", "foreign"],
  }) : null;
  const filters = result?.filters ?? {};
  const q: WorldPlayerQuery = {};
  for (const [key, max] of Object.entries(limits)) {
    const value = filters[key];
    if (Number.isFinite(value) && value > 0 && value <= max)
      q[key] = key === "maxFee" || key === "maxWageK" ? value : Math.floor(value);
  }
  for (const key of flags) if (filters[key] === true) q[key] = true;
  if (targetPosition.source.split("|").includes(filters.position)) q.position = filters.position;
  if (LEAGUES.includes(filters.league)) q.league = filters.league;
  if (["homegrown", "foreign"].includes(filters.origin)) q.origin = filters.origin;

  // 明确写出的硬条件优先。超时仍能识别常用的年龄、预算与位置组合。
  const compact = text.replace(/\s+/g, "");
  const age = /(?:U|小于|未满)(\d{2})|(\d{2})岁(?:以下|以内)/i.exec(compact);
  if (age) q.maxAge = age[1] ? Number(age[1]) - 1 : Number(age[2]);
  const position = compact.match(targetPosition);
  if (position) q.position = position[0];
  if (/预算内|买得起/.test(compact)) q.affordableOnly = true;
  if (/契合|适配|符合战术/.test(compact)) q.fitOnly = true;
  return q;
}
