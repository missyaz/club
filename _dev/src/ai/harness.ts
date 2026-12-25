// 构建器注入声明清单，按任务读取正文，不从玩家目录执行代码。
const skillPack: any = /*__SKILLS__*/ null;
let modeEpoch = 0;
const requests = new Set<AbortController>();
function invalidateAI() {
  modeEpoch++;
  for (const ctrl of requests) ctrl.abort();
}
function subjects(s, input, role) {
  const names = [
    ...s.squad,
    ...s.world.youth,
    ...s.loanedPlayers,
    ...s.world.former,
  ].filter((p) => input.includes(p.name) || input.includes(personKey(p)));
  const exact = names.find((p) => input.includes(personKey(p)));
  if (exact) return [personKey(exact)];
  const specified = names.filter((p) => input.includes(p.position));
  if (names.length)
    return (specified.length ? specified : names).map(personKey);
  if (/他|这名|该球员|刚才|以前|当时/.test(input)) {
    return (
      s.chatLog?.findLast((m) => m.role === role && m.people?.length)?.people ||
      []
    );
  }
  return [];
}
function visiblePlayer(p) {
  return {
    id: personKey(p),
    name: p.name,
    age: p.age,
    position: p.position,
    ability: p.ability,
    style: p.profile?.style,
    origin: p.profile?.origin,
    played: p.profile?.played,
  };
}
function visibleFacts(s) {
  return s.world.facts.filter(
    (f) =>
      f.turn <= absTurn(s) &&
      !/(隐藏|真实潜力|天赋极限|伤病倾向|潜力\s*\d)/.test(f.text),
  );
}
// 只有本档已知的可见字段可供查询。人物模式还需限制金融和合同访问。
function skillContext(s, skill, input) {
  const w = s.world;
  const ids = input.ids || [];
  const role = input.role;
  const external = role === "agent" || role === "player";
  const people = [
    ...s.squad,
    ...w.youth,
    ...s.loanedPlayers,
    ...w.former,
  ].filter((p) => !external || ids.includes(personKey(p)));
  const facts = external
    ? visibleFacts(s).filter(
        (f) => ids.includes(f.person) && !/(财政|董事会|合同)/.test(f.text),
      )
    : visibleFacts(s);
  const dialogue = s.chatLog.filter(
    (m) =>
      m.turn <= absTurn(s) &&
      (!role ||
        m.role === role ||
        (!external &&
          m.role === "谈判" &&
          m.people.some((id) => ids.includes(id)))),
  );
  const tools = {
    get_club_state: () => ({
      name: s.clubName,
      rank: s.rank,
      season: s.season,
      round: s.round,
      theme: w.theme,
    }),
    get_squad: () => people.map(visiblePlayer),
    get_player: () =>
      people.filter((p) => ids.includes(personKey(p))).map(visiblePlayer),
    get_contract: () =>
      people
        .filter((p) => ids.includes(personKey(p)))
        .map((p) => [personKey(p), p.wage_k, p.contract_years]),
    get_finance: () => ({
      cash: usableCash(s),
      ffp: s.ffpMargin,
      wages: wageRoom(s),
    }),
    get_relationship: () => (external ? [] : w.motives),
    get_promises: () =>
      w.promises.filter(
        (q) => q.status === "进行中" && (!external || ids.includes(q.id)),
      ),
    get_active_stories: () =>
      w.queue.map((q) => [q.pid, q.source, q.target, q.due]),
    search_conversations: (word) =>
      dialogue.filter((m) => m.text.includes(word)),
    search_memory: (word) => facts.filter((f) => f.text.includes(word)),
  };
  const allowed = skill.tools.filter(
    (t) =>
      Object.hasOwn(tools, t) &&
      !(
        external &&
        ["get_finance", "get_active_stories", "get_contract"].includes(t)
      ),
  );
  function query(name, word) {
    if (!allowed.includes(name)) throw Error("未授权的查询");
    return tools[name](word);
  }
  const core: any = { task: input, queries: allowed };
  if (skill.context.includes("club")) core.club = tools.get_club_state();
  for (const name of allowed) {
    if (!name.startsWith("search_") && name !== "get_squad")
      core[name] = query(name, "");
  }
  let optional = [];
  if (skill.context.includes("facts")) {
    const related = (f) =>
      ids.includes(f.person) || input.sources?.includes(f.id);
    const keywords =
      String(input.question || "").match(
        /续约|放行|出场|承诺|降价|解约|转会|报价|前四|引援|外租|违约/g,
      ) || [];
    const isRelevant = (m) =>
      m.people.some((id) => ids.includes(id)) ||
      keywords.some((k) => m.text.includes(k));
    // 同一问答整体取舍，先补各人物各自的证据，再按相关性排序。
    const pairs = [];
    for (const m of dialogue) {
      if (
        m.side === "user" ||
        !pairs.length ||
        pairs.at(-1)[0].conversation !== m.conversation
      )
        pairs.push([]);
      pairs.at(-1).push(m);
    }
    const used = new Set();
    function add(f) {
      if (f && !used.has(f.id)) {
        optional.push(f);
        used.add(f.id);
      }
    }
    for (const id of ids) add(facts.findLast((f) => f.person === id));
    optional.push(...pairs.slice(-5).reverse());
    const older = pairs.slice(0, -5).reverse();
    optional.push(...older.filter((a) => a.some(isRelevant)));
    const visible = new Set(facts.map((f) => f.id));
    const memory = collectMemory(s)
      .memory.filter((f) => visible.has(f.id))
      .reverse();
    memory.filter(related).forEach(add);
    if (allowed.includes("get_squad")) optional.push(...tools.get_squad());
    const fallback = memory.filter((f) =>
      keywords.some((k) => f.text.includes(k)),
    );
    fallback.forEach(add);
    // 不为填满上下文而发送无关历史。可选记录分配后按实际余量借用。
    memory.slice(0, role ? 8 : 35).forEach(add);
    const budgets = {
      memory: 30000,
      history: 30000,
      recent: 10000,
      person: 25000,
    };
    const reserve = [];
    optional = optional
      .filter((row) => {
        const key = Array.isArray(row)
          ? pairs.slice(-5).includes(row)
            ? "recent"
            : "history"
          : row.section
            ? "memory"
            : "person";
        const n = codePoints(JSON.stringify(row));
        if (n > budgets[key]) {
          reserve.push(row);
          return false;
        }
        budgets[key] -= n;
        return true;
      })
      .concat(reserve);
  }
  return { core, optional, query };
}
const inputLimit = 150000;
function fitMessages(system, core, optional, windowSize = 128000) {
  // UTF-8 字节数作为未知分词器的保守上界，另外预留输出及消息包装空间。
  const bytes = (t) =>
    typeof TextEncoder === "undefined"
      ? encodeURIComponent(t).replace(/%../g, ".").length
      : new TextEncoder().encode(t).length;
  const required = JSON.stringify(core);
  let room = inputLimit - codePoints(system) - codePoints(required);
  let remaining = windowSize - 2304 - bytes(system) - bytes(required);
  if (room < 0 || remaining < 0) throw Error("必要条款超过模型窗口");
  const parts = [required];
  for (const row of optional) {
    const line = "\n" + JSON.stringify(row);
    const n = codePoints(line);
    if (n > room) continue;
    const size = bytes(line);
    if (size > remaining) continue;
    parts.push(line);
    remaining -= size;
    room -= n;
  }
  return [
    { role: "system", content: system },
    { role: "user", content: parts.join("") },
  ];
}
async function requestFast(
  cfg,
  messages,
  temperature,
  jsonMode,
  onChunk = null,
) {
  if (/reasoner|^o[134](-|$)|thinking|deepseek-r1/i.test(cfg.model))
    throw Error("请选择支持快速响应的模型");
  const ctrl = new AbortController();
  requests.add(ctrl);
  const timer = setTimeout(() => ctrl.abort(), 16000);
  const body: any = {
    model: cfg.model,
    messages,
    temperature,
    max_tokens: 2048,
  };
  if (/deepseek/i.test(cfg.baseUrl)) body.thinking = { type: "disabled" };
  else if (/qwen/i.test(cfg.model)) body.enable_thinking = false;
  if (jsonMode) body.response_format = { type: "json_object" };
  if (onChunk) body.stream = true;
  try {
    const res = await fetch(
      cfg.baseUrl.replace(/\/+$/, "") + "/chat/completions",
      {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + cfg.apiKey,
        },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) throw Error("HTTP " + res.status);
    if (onChunk && res.headers?.get("content-type")?.includes("event-stream")) {
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "",
        answer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) throw Error("流式回复中断");
        const lines = (buffer + value).split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]" && answer) return answer;
          const delta = JSON.parse(data).choices[0]?.delta;
          if (delta?.reasoning_content) throw Error("接口开启了思考");
          answer += delta?.content || "";
          onChunk(answer);
        }
      }
    }
    const choice = (await res.json()).choices[0];
    const msg = choice.message;
    if (
      msg.reasoning_content ||
      choice.finish_reason === "length" ||
      !msg.content?.trim() ||
      msg.content.includes("<think>")
    )
      throw Error("回复无效或开启了思考");
    return msg.content.trim();
  } finally {
    clearTimeout(timer);
    requests.delete(ctrl);
  }
}
const temperatures = {
  terms: 0.1,
  compact: 0.2,
  reaction: 0.5,
  audit: 0.6,
  chat: 0.7,
  story: 0.85,
  arrival: 0.9,
  round: 0.85,
};
// 面谈可直接生成离线答复。数值与事件任务返回空提案，保留引擎已算好的结果。
const LocalRunner = {
  run(s, skill, input) {
    if (
      ["chat", "advice", "reaction"].includes(skill.triggers[0]) &&
      input.role &&
      input.question
    ) {
      const reply = offlinePersonaReply(s, input.role, input.question);
      return { ...reply, local: true };
    }
    return null;
  },
};
const LLMRunner = {
  async run(s, cfg, skill, input, token) {
    const { core, optional, query } = skillContext(s, skill, input);
    const trigger = skill.triggers[0];
    const plain = ["chat", "audit", "advice"].includes(trigger);
    const system = [
      skillPack.global,
      skill.body,
      ...skill.refs,
      plain
        ? ""
        : "只返回 JSON 对象。缺资料可返回 {query,word}，仅可调用 queries 中的查询。",
    ].join("\n");
    const seen = new Set();
    const onChunk = (text) => {
      if (typeof document === "undefined" || !stillCurrent(s, token)) return;
      const el = document.getElementById(
        trigger === "audit" ? "review-stream" : "chat-stream",
      );
      if (el) el.textContent = text;
    };
    while (stillCurrent(s, token)) {
      const messages = fitMessages(system, core, optional, cfg.contextWindow);
      const raw = await requestFast(
        cfg,
        messages,
        input.polish ? 0.75 : (temperatures[trigger] ?? 0.5),
        !plain,
        plain ? onChunk : null,
      );
      if (!stillCurrent(s, token)) return null;
      if (plain) return { text: raw };
      const result = JSON.parse(raw);
      if (!result?.query) {
        if (result?.event && !skill.tools.includes("create_event"))
          throw Error("未授权的事件");
        if (result?.meeting && !skill.tools.includes("request_meeting"))
          throw Error("未授权的面谈");
        return result;
      }
      const answer = JSON.stringify(query(result.query, result.word));
      if (seen.has(answer)) throw Error("重复查询未获得新资料");
      seen.add(answer);
      (core.results ??= []).push(answer);
    }
    return null;
  },
};
async function runSkill(s, cfg, name, input) {
  const skill = skillPack.skills[skillPack.routes[name] || name];
  if (!cfg.enabled || !cfg.apiKey || !skill.modes.includes(cfg.mode))
    return LocalRunner.run(s, skill, input);
  const token = storyToken(s);
  try {
    return await LLMRunner.run(s, cfg, skill, input, token);
  } catch (e) {
    if (stillCurrent(s, token) && typeof document !== "undefined")
      showToast("已使用本地结果 · " + e.message, "warn");
    return LocalRunner.run(s, skill, input);
  }
}
