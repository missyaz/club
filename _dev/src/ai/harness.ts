// 构建器注入声明清单，按任务读取正文，不从玩家目录执行代码。
const skillPack: any = /*__SKILLS__*/ null;
let modeEpoch = 0;
const requests = new Set<AbortController>();
function invalidateAI() {
  modeEpoch++;
  for (const ctrl of requests) ctrl.abort();
}
// 中文显示名与英文原名共用人物身份，旧对话无需重写。
function mentionsPerson(text: string, p): boolean {
  const input = foldSearchText(text);
  const english = enNameForUid(p.source_uid);
  return (
    input.includes(foldSearchText(p.name)) ||
    (!!english && input.includes(foldSearchText(english)))
  );
}
function subjects(s, input, role) {
  const names = conversationRoster(s).filter(
    (p) => mentionsPerson(input, p) || input.includes(personKey(p)),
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
// 路由只传人物索引。优先保留直接点名和近期指代，长生涯中的旧将按需查找。
function personIndexRow(s, p) {
  return {
    id: personKey(p),
    name: p.name,
    position: p.position,
    status: s.world.former.includes(p)
      ? "旧将"
      : s.loanedPlayers.includes(p) || p.loan
        ? "外租"
        : s.world.youth.includes(p)
          ? "青年队"
          : "在队",
  };
}
function routeDirectory(s, roster, role, question) {
  const mentioned = roster.filter(
    (p) => mentionsPerson(question, p) || question.includes(personKey(p)),
  );
  const recent = new Set<string>();
  for (let i = s.chatLog.length - 1; i >= 0 && recent.size < 8; i--) {
    const m = s.chatLog[i];
    if (m.save === s.world.id && m.role === role && m.turn <= absTurn(s)) {
      for (const id of m.people) recent.add(id);
    }
  }
  const priority = roster.filter((p) => recent.has(personKey(p)));
  return [...new Set([...mentioned, ...priority, ...s.squad])]
    .slice(0, 24)
    .map((p) => personIndexRow(s, p));
}

// 只发本次明确支持的消息凭据和现任主帅已结算的协议。主帅变动时外层版本检查丢弃回复。
function reactionEvidence(s, question, messageId) {
  const coach = s.coach.coach_id;
  const message =
    messageId == null ||
    s.chatLog.some(
      (m) =>
        m.save === s.world.id &&
        m.id === messageId &&
        m.turn === absTurn(s) &&
        m.side === "user" &&
        m.role === "coach" &&
        m.text === question,
    );
  const settlements = s.world.promises
    .filter(
      (q) =>
        q.coach_id === coach &&
        q.settlement != null &&
        coachEvidence(s, q.settlement),
    )
    .slice(-6)
    .map((q) => ({
      source: q.settlement,
      condition: q.condition,
      status: q.status,
    }));
  return {
    coach,
    relation: s.coach.relation,
    supportSource: message
      ? `support:${coach}:${absTurn(s)}:${messageId ?? "direct"}`
      : undefined,
    settlements,
  };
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
  interaction?: string,
) {
  if (!cfg.enabled || !cfg.apiKey || !["mixed", "deep"].includes(cfg.mode))
    return null;
  const roster = conversationRoster(s);
  const directory = routeDirectory(s, roster, role, question);
  // 两个互动按钮已经表明态度，不再让语义模型猜测是否安抚。
  const route = interaction
    ? {
        intent: interaction === "support" ? "support" : "chat",
        ids: [],
        keywords: [],
      }
    : await runSkill(s, cfg, "chat", {
        phase: "route",
        messageId,
        role,
        question,
        directory,
        market: advisorDirectory(s, role, question),
        topics: advisorTopics[role].filter(
          (t) => t !== "press" && t !== "support",
        ),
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
  if (
    intent === "clarify" &&
    !ids?.length &&
    localTopic(role, question) &&
    !subjects(s, question, role).length &&
    !/他|这位|那个/.test(question)
  )
    return null;
  // 澄清也是可见消息，不能把模型附带的未经验证的事实写进对话。
  if (intent === "clarify") {
    const matches = subjects(s, question, role);
    return clarify(
      matches.length > 1
        ? "有同名球员，请指定：" + matches.join("、")
        : "你指的是哪一位？",
    );
  }
  if (
    !["chat", "advice", "support"].includes(intent) ||
    !Array.isArray(ids) ||
    !Array.isArray(keywords) ||
    !keywords.every((word) => typeof word === "string" && word.trim())
  )
    return null;
  // 普通聊天标签不授予直接陈述经营事实的权限。
  const inferred = localTopic(role, question);
  if (intent === "advice" || (intent === "chat" && inferred && !interaction)) {
    const topics = advisorTopics[role];
    const topic = topics.includes(route.topic)
      ? route.topic
      : (inferred ?? (role === "coach" && ids.length ? "tactics" : null));
    if (!topic || topic === "press" || topic === "support") return null;
    const market = advisorDirectory(s, role, question);
    const allowed = new Set([
      ...roster.map(personKey),
      ...market.map((t) => t.id),
    ]);
    if (ids.some((id) => !allowed.has(id))) return null;
    return answerConsultation(
      s,
      cfg,
      role,
      question,
      speaker,
      topic,
      ids,
      messageId,
      keywords,
    );
  }
  const people = roster.filter((p) => ids.includes(personKey(p)));
  if (people.length !== ids.length || new Set(ids).size !== ids.length)
    return clarify("无法确定相关人物，请补充位置或球员 ID。");
  const support = intent === "support" && role === "coach" && !!s.coach;
  const trigger = support ? "reaction" : "chat";
  const evidence = support
    ? reactionEvidence(s, question, messageId)
    : undefined;
  // 非经营问答也由引擎提供可展示的内容，模型只决定使用哪一种。
  const local = localConversation(s, role, question, ids);
  const choices = [
    local.text,
    "我在听。你想先谈哪件事？",
    "收到，我们按已确认的安排来。",
  ];
  const result = await runSkill(s, cfg, trigger, {
    evidence,
    choices: support ? undefined : choices,
    phase: "reply",
    messageId,
    role,
    question,
    person: speaker,
    ids,
    keywords,
    players: people.map(visiblePlayer),
  });
  if (!stillCurrent(s, token)) return null;
  if (!support) {
    const valid =
      result &&
      Object.keys(result).length === 1 &&
      Number.isInteger(result.choice) &&
      !!choices[result.choice];
    return {
      speaker,
      text: valid ? choices[result.choice] : local.text,
      ids,
      support: false,
      delta: 0,
      viaLLM: !!valid,
    };
  }
  if (!result || result.local) return null;
  const validDelta =
    support &&
    cfg.mode === "deep" &&
    Number.isInteger(result.delta) &&
    result.delta >= -2 &&
    result.delta <= 5 &&
    ((evidence.supportSource !== undefined &&
      result.source === evidence.supportSource) ||
      coachEvidence(s, result.source));
  return {
    speaker,
    // 安抚只采用有凭据的关系变化，文案按真实互动结果生成。
    text:
      validDelta && result.delta < 0
        ? "我听到了，但我们还需要把之前的安排落实。"
        : "谢谢你的支持，我会和更衣室沟通。",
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
// 旧档的通用记录可能混有合同、财务或潜力。只重建已知业务摘要，未知原文不外发。
const clubMilestones = new Set([
  "转会签约",
  "截止日压哨签约",
  "免签报到",
  "博斯曼免签报到",
  "签约青年队",
  "主帅引援",
  "旧将回购",
  "优先回购",
  "特邀加盟",
  "青训提拔",
  "出场续约达成",
  "梯队球员接受外部邀约",
  "租期结束，回归青训",
  "外租期满，回归一线队",
  "外租期满但一线队已满 30 人，顺延留租一年",
]);
function clubSummary(kind: string, text: string) {
  const parts = text.split(" · ");
  if (kind === "发现") {
    // 使用球探报告中已展示的风格与出身枚举，不透传人格、天赋或原报告。
    const details = parts.filter(
      (v) => styles.includes(v) || origins.includes(v),
    );
    return ["青训考察", ...details].join(" · ");
  }
  const last = parts.at(-1);
  if (clubMilestones.has(last))
    return parts.includes("重返球队") ? "重返球队 · " + last : last;
  if (parts.includes("在册") && seniorOptions.position.includes(last))
    return "在册 · " + last;
  if (parts.includes("球探发现") && SCOUT_REGIONS.some((r) => r.name === last))
    return "球探发现 · " + last;
  if (/^续约 [1-5] 年$/.test(last)) return "完成续约";
  if (/^青训设施升级至 Lv\.[1-5]/.test(text)) return "青训设施升级";
  const rank = /^S\d+ .+ 第(\d{1,2})名(?: 冠军)?$/.exec(text);
  return rank ? "赛季成绩 · 第" + rank[1] + "名" : kind;
}

// 角色权限和可用字段由类别决定，外部角色不能读取内部摘要。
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
  "比赛", "建设", "经营", "转会", "管理", "球迷", "阵容",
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
              : clubSummary(kind, text),
    }));
}
// 只在角色有权访问的记录中检索。检索词来自当前问题和已选话题。
function memoryInterests(input): string[] {
  const text = [input.topic, input.question, input.text, ...(input.keywords ?? [])].join(" ");
  const rules: [string, RegExp][] = [
    ["比赛", /比赛|赛果|比分|排名|联赛|杯赛|欧战|抽签|德比|连胜|连败|match|review/],
    ["建设", /基建|建设|扩建|球场|基地|设施|竣工/],
    ["经营", /经营|票价|门票|季票|推广|收购|赞助|ticket/],
    ["财政", /财政|财务|现金|预算|工资|账|分期|赞助|杠杆|FFP|finance/i],
    ["转会", /转会|买|卖|签约|引援|合同|交易|报价|续约|外租|transfer|interest|value/],
    ["管理", /管理|主帅|教练|董事会|听证|内鬼|治理|战术|tactics/],
    ["球迷", /球迷|看台|舆论|舆情|发布会|支持度/],
    ["阵容", /阵容|伤病|恢复|体能|轮换|首发|青训|tactics/],
    ["决策", /决策|决定|结果|复盘/],
  ];
  return rules.filter(([, pattern]) => pattern.test(text)).map(([topic]) => topic);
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
  // 预取和多轮补查共用本次授权范围内的记忆。摘要可以省略姓名，关联仍按稳定 ID 查询。
  const memory = skill.context.includes("facts")
    ? visibleFacts(s, role, ids, collectMemory(s).memory).reverse()
    : [];
  function searchIds(word: string) {
    return new Set([
      word,
      ...people.filter((p) => p.name === word).map(personKey),
    ]);
  }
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
      ...(external
        ? {}
        : {
            delegation: ensureDelegation(s),
            leverage: listLeverage(s).map((c) => ({
              kind: c.kind,
              code: c.code,
              title: c.title,
              target: c.target,
              summary: c.summary,
            })),
            hearing: s.director?.hearing
              ? {
                  mode: s.director.hearing.mode,
                  active: !!s.director.hearing.active,
                  verdict: s.director.hearing.verdict,
                  threshold: s.director.hearing.threshold,
                  votesFor: hearingVotesFor(s.director.hearing.seats),
                  outcome: s.director.hearing.outcome?.title || "",
                }
              : null,
            rival: s.coach
              ? (() => {
                  const rv = ensureRival(s);
                  return {
                    persona: coachPersonaOf(s.coach).name,
                    heat: rv.heat,
                    dirtCount: rv.dirt.length,
                    revealedDirt: rv.dirt
                      .filter((d) => d.revealed)
                      .map((d) => ({ title: d.title, seatTarget: d.seatTarget })),
                    lastMove: rv.lastMove?.headline || "",
                  };
                })()
              : null,
          }),
    }),
    // 全队查询只返回当前队员。查找旧将仅匹配名称、位置与稳定 ID，不开放合同。
    get_squad: () =>
      [...s.squad, ...w.youth, ...s.loanedPlayers]
        .filter((p) => !external || ids.includes(personKey(p)))
        .map(visiblePlayer),
    search_people: (word) =>
      people
        .filter(
          (p) =>
            matchesPersonKeyword(p, word) ||
            p.position.includes(word) ||
            personKey(p) === word,
        )
        .map((p) => personIndexRow(s, p)),
    get_player: () =>
      people.filter((p) => ids.includes(personKey(p))).map(visiblePlayer),
    // 估价按市场 ID 而非生涯人物 ID 分批。外队只用报价中公开的合同信息。
    get_contract: () =>
      input.market
        ? input.market
            .filter((p) => ids.includes(p.id))
            .map((p) => [p.id, p.wage_k, p.contract_years])
        : people
            .filter((p) => ids.includes(personKey(p)))
            .map((p) => [personKey(p), p.wage_k, p.contract_years]),
    get_finance: () => advisorFinance(s),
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
      w.queue.map((q) => {
        // 暴露已发生剧情对应的人物和期限，保留下轮分支及结局。
        const p = people.find((p) => p.player_id === q.pid);
        return {
          person: p ? personKey(p) : "",
          openedSeason: q.season,
          due: q.due,
        };
      }),
    search_conversations: (word) => {
      const matching = searchIds(word);
      return dialogue
        .filter(
          (m) =>
            m.text.includes(word) || m.people.some((id) => matching.has(id)),
        )
        .reverse();
    },
    // 归档原文仍可按角色检索，但不作为新的经营结算依据。
    search_memory: (word) => {
      const matching = searchIds(word);
      return memory.filter(
        (f) => f.text.includes(word) || matching.has(f.person),
      );
    },
  };
  const allowed = skill.tools.filter(
    (t) =>
      Object.hasOwn(tools, t) &&
      !(
        external &&
        [
          "get_finance",
          "get_active_stories",
          "get_contract",
          "search_people",
        ].includes(t)
      ),
  );
  function query(name, word) {
    if (!allowed.includes(name)) throw Error("未授权的查询");
    if (
      name.startsWith("search_") &&
      (typeof word !== "string" || !word.trim())
    )
      throw Error("请提供检索词或人物 ID");
    return tools[name](word);
  }
  const core: any = {
    task: input,
    queries: allowed,
    proposals: skill.proposals,
  };
  if (skill.context.includes("club")) core.club = tools.get_club_state();
  for (const name of allowed) {
    if (!name.startsWith("search_") && name !== "get_squad")
      core[name] = query(name, "");
  }
  let optional = [];
  if (skill.context.includes("facts")) {
    const related = (f) =>
      ids.includes(f.person) ||
      input.sources?.includes(f.id) ||
      input.recentSourceIds?.includes(f.id);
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
    // 赛季复盘按类别交替取本季原文，小窗口也能覆盖不同业务，最终统一受 fitMessages 限制。
    if (skill.triggers[0] === "audit") {
      const groups = memoryTopics.slice(1).map(topic =>
        memory.filter(f => f.season === s.season && memoryTopic(f.kind) === topic));
      for (let i = 0; i < Math.max(...groups.map(group => group.length)); i++) {
        for (const group of groups) add(group[i]);
      }
    } else {
      const topics = memoryInterests(input);
      const latest = new Map(facts.map(f => [f.person, f]));
      for (const id of ids) add(latest.get(id));
      optional.push(...pairs.slice(-5).reverse());
      const older = pairs.slice(0, -5).reverse();
      optional.push(...older.filter(a => a.some(isRelevant)).slice(0, 8));
      // 人物、关键词与话题交叉命中优先，同等相关时按回合和编号倒序。
      const ranked = memory.map(f => ({
        f,
        score: (related(f) ? 8 : 0) +
          (keywords.some(k => f.text.includes(k)) ? 4 : 0) +
          (topics.includes(memoryTopic(f.kind)) ? 3 : 0),
      })).filter(row => row.score > 0);
      ranked.sort((a, b) => b.score - a.score || b.f.turn - a.f.turn || b.f.id - a.f.id);
      ranked.slice(0, 24).forEach(row => add(row.f));
      if (allowed.includes("get_squad")) optional.push(...tools.get_squad());
      memory.slice(0, role ? 8 : 12).forEach(add);
    }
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
function fitMessages(
  system,
  core,
  optional,
  windowSize = 128000,
  reservedTokens = 2048,
) {
  // UTF-8 字节数作为未知分词器的保守上界，另外预留输出及消息包装空间。
  const bytes = (t) =>
    typeof TextEncoder === "undefined"
      ? encodeURIComponent(t).replace(/%../g, ".").length
      : new TextEncoder().encode(t).length;
  const chars = inputLimit - codePoints(system);
  const byteLimit = windowSize - reservedTokens - 256 - bytes(system);
  let required = JSON.stringify(core);
  if (
    core.results &&
    (codePoints(required) > chars || bytes(required) > byteLimit)
  ) {
    // 长对话可能单条就超过窗口。给各项查询轮流放入完整记录，保留命中数量，避免首项占满。
    const results = core.results.map((row) =>
      Array.isArray(row.data)
        ? { ...row, count: row.data.length, data: [] }
        : row,
    );
    const compact = { ...core, results };
    const base = JSON.stringify(compact);
    let space = chars - codePoints(base);
    let budget = byteLimit - bytes(base);
    const longest = Math.max(...results.map((row) => row.count ?? 0));
    for (let i = 0; i < longest; i++) {
      results.forEach((row, index) => {
        if (!row.count || i >= row.count) return;
        const item = core.results[index].data[i];
        const line = (row.data.length ? "," : "") + JSON.stringify(item);
        const n = codePoints(line);
        const size = bytes(line);
        if (n > space || size > budget) return;
        row.data.push(item);
        space -= n;
        budget -= size;
      });
    }
    required = JSON.stringify(compact);
  }
  let room = chars - codePoints(required);
  let remaining = byteLimit - bytes(required);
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
// 只缓存已验证需要省略的可选参数。每项独立过期，普通命中不续期。
const capabilityTTL = 7 * 24 * 60 * 60 * 1000;
const optionalParams = [
  "temperature",
  "reasoning_effort",
  "thinking",
  "enable_thinking",
  "response_format",
  "stream",
];
const sessionCapabilities = new Map<string, Record<string, number>>();

function readCapabilities(key: string): Record<string, number> {
  const memory = sessionCapabilities.get(key);
  if (memory) return memory;
  try {
    const raw = globalThis.localStorage?.getItem(key);
    return raw ? JSON.parse(raw) : {};
  } catch (error) {
    // 禁用站点存储时仍可在当前页面协商。
    console.warn("无法读取模型参数缓存", error);
    return {};
  }
}

function rememberUnsupported(key: string, params: string[]) {
  if (!params.length) return;
  // 同一模型可能有并行任务，合并其他任务已确认的结果。
  const cache = readCapabilities(key);
  const now = Date.now();
  for (const param of params) {
    if (!(cache[param] > now)) cache[param] = now + capabilityTTL;
  }
  sessionCapabilities.set(key, cache);
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(cache));
  } catch (error) {
    console.warn("模型参数缓存仅在当前页面有效", error);
  }
}

// 只处理明确拒绝某个可选参数的请求错误，不能因鉴权、限流或普通输入错误重发。
async function parameterError(res: Response, apiKey: string) {
  const contentType = res.headers.get("content-type") || "";
  let detail = "";
  let param = "";
  let code = "";
  if (contentType.includes("json")) {
    const data = await res.json();
    const error = data.error ?? data;
    detail = typeof error === "string" ? error : error.message || "";
    param = error.param || "";
    code = error.code || "";
  } else if (contentType.includes("text/plain")) {
    detail = (await res.text()).trim();
  }
  const reason = detail || [code, param].filter(Boolean).join(" ");
  const safe = apiKey ? reason.replaceAll(apiKey, "***") : reason;
  const failure = Error("HTTP " + res.status + (safe ? " · " + safe : ""));
  const unsupported =
    /^(unsupported_parameter|unsupported_value|unknown_parameter)$/.test(
      code,
    ) ||
    /unsupported|not supported|does not support|only .{0,40}supported|unrecognized|unknown (?:parameter|argument)|not allowed|不支持|未知参数/i.test(
      detail,
    );
  if (![400, 422].includes(res.status) || !unsupported) throw failure;

  // 优先使用服务端明确指出的字段。仅有错误文本时，歧义匹配不猜测。
  const candidates = optionalParams.filter((name) =>
    param
      ? param === name || param.startsWith(name + ".")
      : new RegExp("\\b" + name + "\\b", "i").test(detail),
  );
  if (candidates.length !== 1) throw failure;
  return { param: candidates[0], failure };
}

// 仅展示正式正文。分片可能在 <think> 标签中间断开，暂存未完整的标签。
function visibleAnswer(raw: string, streaming = false) {
  const text = raw.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "");
  if (streaming) {
    const start = text.lastIndexOf("<");
    if (start >= 0 && "<think>".startsWith(text.slice(start).toLowerCase()))
      return text.slice(0, start);
  }
  return text;
}

async function readModelAnswer(res: Response, onChunk) {
  if (onChunk && res.headers?.get("content-type")?.includes("event-stream")) {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    let raw = "";
    let shown = "";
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
          const answer = visibleAnswer(raw).trim();
          if (!answer) throw Error("流式回复为空或仅包含思考内容");
          return answer;
        }
        const choice = JSON.parse(data).choices[0];
        if (choice?.finish_reason === "length") throw Error("流式回复被截断");
        // 独立的 reasoning 和 reasoning_content 不进入界面或游戏记录。
        if (!choice?.delta?.content) continue;
        raw += choice.delta.content;
        const answer = visibleAnswer(raw, true);
        if (answer !== shown) {
          shown = answer;
          onChunk(answer);
        }
      }
      if (done) throw Error("流式回复中断");
    }
  }
  const choice = (await res.json()).choices[0];
  if (choice.finish_reason === "length") throw Error("回复被截断");
  const answer = visibleAnswer(choice.message.content || "").trim();
  if (!answer) throw Error("回复为空或仅包含思考内容");
  return answer;
}

async function requestFast(
  cfg,
  messages,
  temperature,
  jsonMode,
  onChunk = null,
  timeoutMs = 30000,
) {
  const baseUrl = cfg.baseUrl.trim().replace(/\/+$/, "");
  const model = cfg.model.trim();
  const key = "fd_sim_ai_params_v1:" + JSON.stringify([baseUrl, model]);
  const cache = readCapabilities(key);
  const body: any = { model, messages, temperature };
  // 保留游戏各场景的温度，已知模型优先请求快速模式。
  if (/(?:^|\/)gpt-6-luna(?:-\d{4}-\d{2}-\d{2})?$/i.test(model))
    body.reasoning_effort = "none";
  if (/deepseek/i.test(baseUrl) || /deepseek/i.test(model))
    body.thinking = { type: "disabled" };
  else if (/qwen/i.test(model)) body.enable_thinking = false;
  // 不支持 JSON 模式时，保留调用方的 JSON 提示词和后续完整对象解析。
  if (jsonMode) body.response_format = { type: "json_object" };
  if (onChunk) body.stream = true;
  for (const param of optionalParams) {
    if (cache[param] > Date.now()) delete body[param];
  }

  const ctrl = new AbortController();
  requests.add(ctrl);
  const timer = setTimeout(() => ctrl.abort("timeout"), timeoutMs);
  const removed: string[] = [];
  try {
    // 共用超时和取消信号。只在服务端明确拒绝参数时最多重试两次。
    while (true) {
      const res = await fetch(baseUrl + "/chat/completions", {
        method: "POST",
        signal: ctrl.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + cfg.apiKey,
        },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const answer = await readModelAnswer(res, body.stream ? onChunk : null);
        rememberUnsupported(key, removed);
        return answer;
      }
      const { param, failure } = await parameterError(res, cfg.apiKey);
      if (removed.length >= 2 || !Object.hasOwn(body, param)) throw failure;
      delete body[param];
      removed.push(param);
    }
  } catch (error) {
    if (ctrl.signal.reason === "timeout") throw Error("模型请求超时");
    throw error;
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
// 只去除包住整个对象的 Markdown 围栏。禁止截取混在正文中的半截 JSON。
function parseSkillReply(raw: string, plain: boolean) {
  const text = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (plain && !fenced && !text.startsWith("{")) return { text };
  const result = JSON.parse(fenced ? fenced[1] : text);
  if (!result || typeof result !== "object" || Array.isArray(result))
    throw Error("需要完整的 JSON 对象");
  return result;
}

function answerBudget(trigger, input, windowSize = 128000) {
  const batch = ["price", "growth", "personality"].includes(trigger);
  const story = ["round", "story"].includes(trigger) && !input.polish;
  // 仅在拼装输入时为回复预留上下文空间，不限制接口输出长度。
  const reservedTokens = Math.min(
    batch ? 6144 : story ? 4096 : 2048,
    Math.floor(windowSize / 3),
  );
  return { reservedTokens, timeoutMs: batch || story ? 60000 : 30000 };
}

const LLMRunner = {
  async run(s, cfg, skill, input, isCurrent: () => boolean) {
    const { core, optional, query } = skillContext(s, skill, input);
    const trigger = skill.triggers[0];
    const routing =
      input.phase === "advisor" ||
      (trigger === "chat" && (input.phase === "route" || !!input.choices));
    const plain = !routing && ["chat", "audit", "advice"].includes(trigger);
    const budget = answerBudget(trigger, input, cfg.contextWindow);
    const system = [
      skillPack.global,
      input.phase === "advisor"
        ? "用当前角色口吻直接回答问题，只能引用 task.evidence 内的球员、数字和事实。不得编造报价、承诺、隐藏属性。按 {text,highlightIds?} 返回，highlightIds 仅可引用证据中的人物 ID。"
        : "",
      skill.body,
      ...skill.refs,
      plain ? "最终回答只写中文正文。" : "最终回答只返回指定 JSON 对象。",
      core.queries.length
        ? '需要资料时先单独返回 {"query":"查询名","word":"关键词或人物ID"}，或 {"queries":[{"query":"查询名","word":"检索词"}]}。只读查询仅限 queries，最多补查 3 轮，每轮至多 4 项。results 为此前查询结果。'
        : "",
      "proposals 仅表示允许提交的提案，不能作为查询或直接执行。",
    ].join("\n");
    const seen = new Set<string>();
    const onChunk = (text) => {
      // JSON 查询在完整解析后交给本地工具，不把协议片段显示给玩家。
      if (
        /^\s*[{\x60<]/.test(text) ||
        typeof document === "undefined" ||
        !isCurrent()
      )
        return;
      const el = document.getElementById(
        trigger === "audit" ? "review-stream" : "chat-stream",
      );
      if (!el) return;
      // 复盘流与终稿共用安全排版，聊天内容仍按纯文本显示。
      if (trigger === "audit") el.innerHTML = renderSeasonReview(input.summary + "\n\n" + text);
      else el.textContent = text;
    };
    for (let round = 0; round <= 3 && isCurrent(); round++) {
      const messages = fitMessages(
        system,
        core,
        optional,
        cfg.contextWindow,
        budget.reservedTokens,
      );
      const raw = await requestFast(
        cfg,
        messages,
        routing ? 0.1 : input.polish ? 0.75 : (temperatures[trigger] ?? 0.5),
        !plain,
        plain ? onChunk : null,
        budget.timeoutMs,
      );
      if (!isCurrent()) return null;
      const result = parseSkillReply(raw, plain);
      if (!("query" in result || "queries" in result)) {
        if (result.event && !skill.proposals.includes("create_event"))
          throw Error("未授权的事件");
        if (result.meeting && !skill.proposals.includes("request_meeting"))
          throw Error("未授权的面谈");
        if (plain) {
          if (typeof result.text !== "string" || !result.text.trim())
            throw Error("回复缺少正文");
          return { text: result.text.trim() };
        }
        return result;
      }
      if (round === 3) throw Error("连续查询未能完成回答");
      const batch = result.queries ?? [result];
      if (!Array.isArray(batch) || batch.length < 1 || batch.length > 4)
        throw Error("单次查询需要 1 到 4 项");
      // 限制的是一次补查循环，玩家可继续提问。结果只保留完整记录，禁止反复读取相同内容。
      let added = 0;
      for (const request of batch) {
        const name = request.query;
        const word = request.word ?? "";
        const rows = query(name, word);
        const data = name.startsWith("search_") ? rows.slice(0, 20) : rows;
        const signature = JSON.stringify([name, data]);
        if (seen.has(signature)) continue;
        seen.add(signature);
        (core.results ??= []).push({ query: name, word, data });
        added++;
      }
      if (!added) throw Error("重复查询未获得新资料");
    }
    return null;
  },
};
async function runSkill(s, cfg, name, input, current?: () => boolean) {
  const skill = skillPack.skills[skillPack.routes[name] || name];
  // 两段面谈共用外层回退，避免回复失败后重复执行本地规则。
  const fallback = () =>
    ["route", "reply", "advisor"].includes(input.phase)
      ? null
      : LocalRunner.run(s, skill, input);
  if (!cfg.enabled || !cfg.apiKey || !skill.modes.includes(cfg.mode))
    return fallback();
  // 故事和谈判依赖整局版本，预测批次只检查其专属状态。
  const token = storyToken(s);
  const isCurrent = current ?? (() => stillCurrent(s, token));
  try {
    return await LLMRunner.run(s, cfg, skill, input, isCurrent);
  } catch (e) {
    if (input.phase !== "broadcast" && isCurrent() && typeof document !== "undefined")
      showToast("已使用本地结果 · " + e.message, "warn");
    return fallback();
  }
}
