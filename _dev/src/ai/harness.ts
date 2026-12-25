// 构建器注入声明清单，按任务读取正文，不从玩家目录执行代码。
const skillPack: any = /*__SKILLS__*/ null;
let modeEpoch = 0;
const requests = new Set<AbortController>();
function invalidateAI() {
  modeEpoch++;
  for (const ctrl of requests) ctrl.abort();
}
function subjects(s, input, role) {
  const names = conversationRoster(s).filter(
    (p) => input.includes(p.name) || input.includes(personKey(p)),
  );
  const exact = names.find((p) => input.includes(personKey(p)));
  if (exact) return [personKey(exact)];
  const specified = names.filter((p) => input.includes(p.position));
  if (names.length)
    return (specified.length ? specified : names).map(personKey);
  if (/他|这名|该球员|刚才|以前|当时/.test(input)) {
    return (
      s.chatLog?.findLast(
        (m) => m.save === s.world.id && m.role === role && m.people?.length,
      )?.people || []
    );
  }
  return [];
}
function conversationRoster(s) {
  return [...s.squad, ...s.world.youth, ...s.loanedPlayers, ...s.world.former];
}
function externalRole(role) {
  return role === "agent" || role === "player";
}
// 先让模型根据最近对话和身份目录消解指代，第二步只加载选中的业务 Skill。
async function interpretConversation(
  s,
  cfg,
  role,
  question,
  speaker,
  token,
  messageId,
) {
  if (!cfg.enabled || !cfg.apiKey || !["mixed", "deep"].includes(cfg.mode))
    return null;
  const roster = conversationRoster(s);
  const directory = roster.map((p) => ({
    id: personKey(p),
    name: p.name,
    position: p.position,
    status:
      s.loanedPlayers.includes(p) || p.loan
        ? "外租"
        : s.world.former.includes(p)
          ? "旧将"
          : "在队",
  }));
  const route = await runSkill(s, cfg, "chat", {
    phase: "route",
    messageId,
    role,
    question,
    directory,
  });
  if (!stillCurrent(s, token) || !route || route.local) return null;
  const { intent, ids, keywords } = route;
  const clarify = (text: string) => ({
    speaker,
    text,
    ids: [],
    support: false,
    delta: 0,
    viaLLM: true,
  });
  if (intent === "clarify")
    return clarify(
      typeof route.clarification === "string" && route.clarification.trim()
        ? route.clarification
        : "请补充你指的人物或具体诉求。",
    );
  if (
    !["chat", "advice", "support"].includes(intent) ||
    !Array.isArray(ids) ||
    !Array.isArray(keywords) ||
    !keywords.every((word) => typeof word === "string" && word.trim())
  )
    return null;
  const people = roster.filter((p) => ids.includes(personKey(p)));
  if (people.length !== ids.length || new Set(ids).size !== ids.length)
    return clarify("无法确定相关人物，请补充位置或球员 ID。");
  const support = intent === "support" && role === "coach" && !!s.coach;
  const trigger = support
    ? "reaction"
    : intent === "advice"
      ? "advice"
      : "chat";
  const result = await runSkill(s, cfg, trigger, {
    phase: "reply",
    messageId,
    role,
    question,
    person: speaker,
    ids,
    keywords,
    players: people.map(visiblePlayer),
  });
  if (
    !stillCurrent(s, token) ||
    result?.local ||
    typeof result?.text !== "string" ||
    !result.text.trim()
  )
    return null;
  const validDelta =
    support &&
    cfg.mode === "deep" &&
    Number.isInteger(result.delta) &&
    result.delta >= -2 &&
    result.delta <= 5 &&
    coachEvidence(s, result.source);
  return {
    speaker,
    text: result.text,
    ids,
    support,
    delta: validDelta ? result.delta : 3,
    viaLLM: true,
  };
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
// 只投影已公开的事实字段。未分类的俱乐部记录只提供编号和归属，禁止透传原文。
const publicFactKinds = new Set([
  "表现",
  "阶段",
  "培养",
  "退役",
  "传奇",
  "离队",
  "成长",
  "试训",
]);
const internalFactKinds = new Set([
  "主线",
  "世界",
  "教练",
  "剧情",
  "后续",
  "决策",
  "谈判",
  "关系",
  "财政",
  "复盘",
  "季末",
  "承诺",
]);
function visibleFacts(
  s,
  role = "",
  ids: string[] = [],
  records = s.world.facts,
): ReturnType<typeof remember>[] {
  const external = externalRole(role);
  return records
    .filter((f) => {
      if (f.turn > absTurn(s)) return false;
      if (external)
        return ids.includes(f.person) && publicFactKinds.has(f.kind);
      return (
        publicFactKinds.has(f.kind) ||
        internalFactKinds.has(f.kind) ||
        f.kind === "俱乐部" ||
        f.kind === "发现"
      );
    })
    .map(({ id, season, turn, person, kind, text, event, choice }) => ({
      id,
      season,
      turn,
      person,
      kind,
      event,
      text:
        event === "academy-promotion"
          ? "青训提拔"
          : kind === "决策"
            ? (choice ?? kind)
            : publicFactKinds.has(kind) || internalFactKinds.has(kind)
              ? text
              : kind,
    }));
}
// 只有本档已知的可见字段可供查询。人物模式还需限制金融和合同访问。
function skillContext(s, skill, input) {
  const w = s.world;
  const ids = input.ids || [];
  const role = input.role;
  const external = externalRole(role);
  const people = conversationRoster(s).filter(
    (p) => !external || ids.includes(personKey(p)),
  );
  const facts = visibleFacts(s, role, ids);
  const dialogue = s.chatLog
    .filter(
      (m) =>
        m.save === w.id &&
        m.id !== input.messageId &&
        m.turn <= absTurn(s) &&
        (!role ||
          m.role === role ||
          (!external &&
            m.role === "谈判" &&
            m.people.some((id) => ids.includes(id)))),
    )
    .map(({ id, turn, role, side, conversation, people, text }) => ({
      id,
      turn,
      role,
      side,
      conversation,
      people,
      text,
    }));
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
    get_relationship: () =>
      external
        ? []
        : w.motives?.map(({ id, goal, wish, bond, source }) => ({
            id,
            goal,
            wish,
            bond,
            source,
          })),
    get_promises: () =>
      w.promises
        .filter(
          (q) => q.status === "进行中" && (!external || ids.includes(q.id)),
        )
        .map(({ id, condition, due, status }) => ({
          id,
          condition,
          due,
          status,
        })),
    get_active_stories: () =>
      w.queue.map((q) => [q.pid, q.source, q.target, q.due]),
    search_conversations: (word) =>
      dialogue.filter((m) => m.text.includes(word)),
    // 归档原文仍可按角色检索，但不作为新的经营结算依据。
    search_memory: (word) =>
      visibleFacts(s, role, ids, collectMemory(s).memory).filter((f) =>
        f.text.includes(word),
      ),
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
    const keywords = input.keywords ?? [];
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
    const memoryRows = new Set();
    function add(f) {
      if (f && !used.has(f.id)) {
        optional.push(f);
        memoryRows.add(f);
        used.add(f.id);
      }
    }
    // 事实按发生顺序排列，每人只保留最近的一条作为检索起点。
    const latest = new Map(facts.map((f) => [f.person, f]));
    for (const id of ids) add(latest.get(id));
    optional.push(...pairs.slice(-5).reverse());
    const older = pairs.slice(0, -5).reverse();
    optional.push(...older.filter((a) => a.some(isRelevant)));
    // 归档原文和工具检索共用角色投影，不要求明细仍留在运行时事实表。
    const memory = visibleFacts(
      s,
      role,
      ids,
      collectMemory(s).memory,
    ).reverse();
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
          : memoryRows.has(row)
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
        // 最后一行可能没有换行符，结束时仍要处理已收到的标记。
        const lines = (buffer + (done ? "" : value)).split("\n");
        if (!done) buffer = lines.pop();
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (!data) continue;
          if (data === "[DONE]") {
            if (!answer.trim()) throw Error("流式回复为空");
            return answer;
          }
          const delta = JSON.parse(data).choices[0]?.delta;
          if (delta?.reasoning_content) throw Error("接口开启了思考");
          answer += delta?.content || "";
          onChunk(answer);
        }
        if (done) throw Error("流式回复中断");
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
    const routing = trigger === "chat" && input.phase === "route";
    const plain = !routing && ["chat", "audit", "advice"].includes(trigger);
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
        routing ? 0.1 : input.polish ? 0.75 : (temperatures[trigger] ?? 0.5),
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
  // 两段面谈共用外层回退，避免回复失败后重复执行本地规则。
  const fallback = () =>
    input.phase === "route" || input.phase === "reply"
      ? null
      : LocalRunner.run(s, skill, input);
  if (!cfg.enabled || !cfg.apiKey || !skill.modes.includes(cfg.mode))
    return fallback();
  const token = storyToken(s);
  try {
    return await LLMRunner.run(s, cfg, skill, input, token);
  } catch (e) {
    if (stillCurrent(s, token) && typeof document !== "undefined")
      showToast("已使用本地结果 · " + e.message, "warn");
    return fallback();
  }
}
