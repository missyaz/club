/* ============================================================
 * 足球总监模拟器 · 3. AI LAYER
 * 1) 离线内置 AI 总监智囊（实时扫描阵容/战术/FFP/夺权风险）
 * 2) 离线内置角色面谈引擎（主帅 / 球探 / 财务 / 顶级经纪人）
 * 3) 固定目录驱动的动态事件
 * 4) 可选 BYOK 大模型模式（兼容 DeepSeek / OpenAI / 本地 Ollama，仅存浏览器本地）
 * ============================================================ */
const AI_STORAGE_KEY = "fd_sim_ai_cfg_v1";

const DEFAULT_AI_CFG = {
  enabled: false,
  mode: "offline",
  baseUrl: "https://api.deepseek.com/v1",
  model: "deepseek-chat",
  apiKey: "",
};

function loadAIConfig() {
  try {
    const raw = localStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_CFG };
    const saved = JSON.parse(raw);
    // 旧接入配置未授权自动叙事，升级后仍须主动开启。
    return {
      ...DEFAULT_AI_CFG,
      ...saved,
      mode:
        saved.enabled && ["mixed", "deep"].includes(saved.mode)
          ? saved.mode
          : "offline",
      enabled: !!saved.enabled && !!saved.apiKey,
    };
  } catch (e) {
    return { ...DEFAULT_AI_CFG };
  }
}

function saveAIConfig(cfg) {
  const clean = {
    enabled: cfg.mode !== "offline" && !!cfg.apiKey?.trim(),
    mode: ["mixed", "deep"].includes(cfg.mode) ? cfg.mode : "offline",
    baseUrl: String(cfg.baseUrl || DEFAULT_AI_CFG.baseUrl)
      .trim()
      .replace(/\/+$/, ""),
    model:
      String(cfg.model || DEFAULT_AI_CFG.model).trim() || DEFAULT_AI_CFG.model,
    apiKey: String(cfg.apiKey || "").trim(),
  };
  try {
    localStorage.setItem(AI_STORAGE_KEY, JSON.stringify(clean));
  } catch (e) {}
  return clean;
}

/* ---------- 1. 实时状态雷达（AI 总监智囊） ---------- */
function analyzeState(s) {
  const alerts = [];
  const tips = [];
  const stg = Engine.powerStage(s);
  const fitPct = Math.round(Engine.tacticFit(s) * 100);
  const wgRoom = Engine.wageRoom(s);

  if (stg === 3) {
    alerts.push({
      level: "danger",
      title: "主帅全面夺权倒计时",
      text: `话语权 ${Math.round(s.coach.power)}！还剩 ${Math.max(1, 3 - (s.domino.ticks || 0))} 回合反扑窗口，立即使用「媒体放风 / 制服组报告 / 换帅」压回 90 以下！`,
    });
  } else if (stg === 2) {
    alerts.push({
      level: "danger",
      title: "50% 现金与嫡系被锁",
      text: `话语权 ${Math.round(s.coach.power)}，已进入权力瓜分。先用制服组报告或媒体放风夺回预算控制权。`,
    });
  } else if (stg === 1) {
    alerts.push({
      level: "warn",
      title: "主帅正在舆论施压",
      text: `话语权 ${Math.round(s.coach.power)}，每回合扣 5 点老板信任。考虑提前续约减权或用公关反制。`,
    });
  }

  if (s.coach && s.coach.relation < 30) {
    alerts.push({
      level: "danger",
      title: "主帅已雪藏你买的新援",
      text: `主帅关系仅 ${Math.round(s.coach.relation)}，所有你签下的新援被按在板凳上不计入有效战力！`,
    });
  }
  if (s.ffpMargin <= 10) {
    alerts.push({
      level: s.ffpMargin < 0 ? "danger" : "warn",
      title: "FFP 红线警报",
      text: `FFP 余量 €${round1(s.ffpMargin)}M。建议出售青训/高薪冗员（青训 100% 计入纯利），避免联赛扣 6 分！`,
    });
  }
  if (wgRoom < 0) {
    alerts.push({
      level: "warn",
      title: "薪资帽超支",
      text: `周薪超出薪资帽 €${round1(Math.abs(wgRoom))}K，赛季末审计将扣减老板信任。`,
    });
  }

  // 合同年预警
  const expiring = s.squad
    .filter((p) => p.contract_years <= 1)
    .sort((a, b) => b.ability - a.ability);
  if (expiring.length) {
    tips.push(
      `合同年警报：${expiring
        .slice(0, 2)
        .map((p) => p.name)
        .join("、")} 合同仅剩 1 年，尽早续约或趁冬窗前高价套现。`,
    );
  }

  // 战术契合与引援建议
  if (s.coach) {
    const mismatch = s.squad.filter(
      (p) => !p.tactic_tags.includes(s.coach.tactic),
    );
    if (fitPct < 70 && mismatch.length) {
      tips.push(
        `当前「${s.coach.tactic}」契合度仅 ${fitPct}%，${mismatch[0].name} 与体系不合；卖掉换契合新援可显著拉升战力。`,
      );
    } else {
      tips.push(
        `「${s.coach.tactic}」契合度 ${fitPct}%，球队战力 ${Engine.teamPower(s)}。保持更衣室稳定（当前 ${Math.round(s.lockerRoom)}）是赢球关键。`,
      );
    }
  } else {
    tips.push(
      `帅位空缺！根据当前阵容，「${bestFitTactic(s)}」流派的主帅契合度最高。`,
    );
  }

  // 转会窗推荐
  if (Engine.isWindowOpen(s)) {
    const targets = Engine.availableTargets(s)
      .filter(
        (t) =>
          !Engine.reservePriceRange(s, t, Engine.effectiveAskingFee(s, t))
            .isOverpriced,
      )
      .filter((t) => !s.coach || t.tactic_tags.includes(s.coach.tactic))
      .sort(
        (a, b) =>
          parseInt(scoutPreview(s, b).ability) /
            Math.max(10, Engine.effectiveAskingFee(s, b)) -
          parseInt(scoutPreview(s, a).ability) /
            Math.max(10, Engine.effectiveAskingFee(s, a)),
      );
    if (targets.length) {
      const best = targets[0];
      const fee = Engine.effectiveAskingFee(s, best);
      tips.push(
        `市场优选：${best.name}（${best.position}，要价 €${fee}M）完美匹配体系${best.player_id === "mkt_04" && s.round === 8 ? "，冬窗 65 折抄底极香！" : "。"}`,
      );
    }
    if (s.staff.chief_scout.level < 2) {
      tips.push(
        "首席球探目前仅 Lv.1，花 €8M 升至 Lv.2 即可看穿球员真实能力与报价溢价风险。",
      );
    }
  } else if (s.round === 1 && !s.sponsor) {
    tips.push(
      s.ffpMargin <= 15
        ? "FFP 偏紧，建议优先签「稳健」或「均衡」赞助，切忌贪高价暴雷导致下半程崩盘。"
        : "财务健康，可根据风格博弈「均衡」或「高价」胸前赞助。",
    );
  } else if (s.ap > 0 && s.round <= 11) {
    tips.push(
      `本回合还有 ${s.ap} 点行动精力（AP），可展开「定向球探挖宝」发掘真实候选或随机新生代，或主动约谈/媒体造势。`,
    );
  }

  return {
    headline: alerts.length
      ? alerts[0].title
      : `S${s.season} ${ROUND_INFO[s.round].code} 局势可控`,
    mood: alerts.some((a) => a.level === "danger")
      ? "danger"
      : alerts.length
        ? "warn"
        : "ok",
    alerts,
    tips: tips.slice(0, 3),
  };
}

/* ---------- 2. 办公室面谈角色与快捷话术 ---------- */
const AI_PERSONAS = [
  {
    id: "coach",
    role: "现任主帅",
    badge: "主帅",
    prompts: [
      "谈谈当前战术与引援需求",
      "请你别在发布会上炮轰管理层",
      "我全力支持你，稳住更衣室",
    ],
  },
  {
    id: "scout",
    role: "首席球探",
    badge: "球探",
    prompts: [
      "转会市场上谁最值得抄底？",
      "主帅推荐的球员有没有水分？",
      "队内谁已经开始下滑了？",
    ],
  },
  {
    id: "cfo",
    role: "财务主管",
    badge: "财务",
    prompts: [
      "汇报 FFP 红线与薪资帽现状",
      "现在卖谁回血最划算？",
      "胸前赞助商稳不稳？",
    ],
  },
  {
    id: "agent",
    role: "超级经纪人",
    badge: "经纪人",
    prompts: [
      "市场上有哪家豪门在挖我队核心？",
      "怎么压低新援的周薪要求？",
      "帮我打听沙特/死敌的报价风声",
    ],
  },
];

function offlinePersonaReply(s, personaId, userText) {
  const q = String(userText || "").trim();
  const fitPct = Math.round(Engine.tacticFit(s) * 100);
  const stg = Engine.powerStage(s);

  if (personaId === "coach") {
    if (!s.coach)
      return {
        speaker: "助教团代理",
        text: "总监，目前由助教带队训练。请尽快到「更多 → 董事会与主帅关系」任命新帅，以免影响战术磨合。",
        effectText: "",
      };
    const c = s.coach;
    const w = Engine.coachWishes(s);
    if (supportMessage(q)) {
      const effectText = "";
      return {
        speaker: c.name,
        text:
          c.relation >= 60
            ? `总监，有你这句话我就踏实了。接下来我会把「${c.tactic}」打磨到位，绝不辜负董事会对「${s.board.goal_label}」的期待！`
            : `希望你说到做到，而不是转头又塞给我不合「${c.tactic}」的球员。先把「${w.weakPos}」补强，我们成绩自然会反弹。`,
        effectText,
      };
    }
    if (/发布会|媒体|闭嘴|炮轰|甩锅|权力|话语权/.test(q)) {
      return {
        speaker: c.name,
        text:
          stg >= 2
            ? `总监，球迷和老板现在更听我的。与其教我怎么说话，不如想想怎么把阵容契合度从 ${fitPct}% 提上去！`
            : `记者天天拿话筒追着问引援，我只是实话实说。只要我们在窗口按「${c.tactic}」买人，我在镜头前自然为你美言。`,
        effectText: "",
      };
    }
  }

  // 未识别的离线问题也只引用当前事实，不再虚构兴趣或固定推荐某一名球员。
  const fallback = {
    coach: "tactics",
    scout: "value",
    cfo: "finance",
    agent: "interest",
  };
  const topic = localTopic(personaId, q) ?? fallback[personaId];
  return {
    speaker: AI_PERSONAS.find((p) => p.id === personaId).role,
    text: advisorEvidence(s, topic, [], q)
      .map((line) => line.text)
      .join("\n"),
    effectText: "",
  };
}

function supportMessage(text) {
  return (
    !/[？?]|是否|怎么|值得|不支持|不信任/.test(text) &&
    /我(会|全力|一直)?(支持|力挺|信任)你|请?放心|稳住更衣室/.test(text)
  );
}
// 只有离线和请求失败时才由本地词表判断意图与指代。
function localConversation(s, role, text, ids = subjects(s, text, role)) {
  const people = conversationRoster(s).filter((p) =>
    ids.includes(personKey(p)),
  );
  const reply = offlinePersonaReply(s, role, text);
  const ambiguous = new Set(people.map((p) => p.name)).size < people.length;
  const support = !ambiguous && role === "coach" && supportMessage(text);
  if (ambiguous) reply.text = "有同名球员，请补充位置或球员 ID。";
  else if (ids.length && /答应|承诺|以前|当时/.test(text)) {
    const promises = s.world.promises.filter((q) => ids.includes(q.id));
    const history = s.chatLog.findLast(
      (m) =>
        m.save === s.world.id &&
        m.people?.some((id) => ids.includes(id)) &&
        m.text !== text &&
        m.turn <= absTurn(s) &&
        (m.role === role || (!externalRole(role) && m.role === "谈判")),
    );
    reply.text =
      "协议记录：" +
      (promises.map((q) => q.condition + " · " + q.status).join("，") ||
        "暂无已核实协议") +
      "。此前原话：" +
      (history?.text || "未找到");
  }
  return {
    ...reply,
    ids: ambiguous ? [] : ids,
    support,
    delta: 3,
    viaLLM: false,
  };
}

async function chatWithPersona(
  s,
  role,
  text,
  cfg,
  messageId?: number,
  quick?: string,
) {
  const token = storyToken(s);
  const speaker =
    role === "coach" && s.coach
      ? s.coach.name
      : AI_PERSONAS.find((p) => p.id === role).role;
  // 快捷咨询已有范围，不让第二次意图判断把问题退回给玩家。
  const persona = AI_PERSONAS.find((p) => p.id === role);
  const topic = quick ?? advisorTopics[role][persona.prompts.indexOf(text)] ??
    (targetQuestion(role, text) ? "targets" : undefined);
  const consult = topic && topic !== "press" && topic !== "support";
  let online = consult
    ? await answerConsultation(
        s,
        cfg,
        role,
        text,
        speaker,
        topic,
        [],
        messageId,
      )
    : await interpretConversation(
        s,
        cfg,
        role,
        text,
        speaker,
        token,
        messageId,
        topic,
      );
  if (!online && stillCurrent(s, token) && !topic) {
    const inferred = localTopic(role, text);
    const named = [
      ...conversationRoster(s)
        .filter((p) => mentionsPerson(text, p) || text.includes(personKey(p)))
        .map((p) => personIndexRow(s, p)),
      ...advisorDirectory(s, role, text),
    ];
    const exact = named.filter(
      (p) => text.includes(p.id) || text.includes(p.position),
    );
    const matches = exact.length ? exact : named;
    const ids = [...new Set(matches.map((p) => p.id))];
    if (inferred && ids.length > new Set(matches.map((p) => p.name)).size) {
      online = {
        speaker,
        text: "有同名球员，请指定：" + ids.join("、"),
        ids: [],
        support: false,
        delta: 0,
        viaLLM: false,
      };
    } else if (inferred) {
      online = await answerConsultation(
        s,
        { enabled: false },
        role,
        text,
        speaker,
        inferred,
        ids,
        messageId,
      );
    }
  }
  // 过期的失败结果也不能走本地安抚，以免给新回合加分。
  if (!stillCurrent(s, token))
    return {
      speaker,
      text: "",
      ids: [],
      effectText: "",
      viaLLM: false,
      fallbackNote: "",
    };
  const reply = online ?? localConversation(s, role, text);
  let effectText = "";
  if (
    reply.support &&
    role === "coach" &&
    s.coach &&
    !s.counterUses._chat_soothe
  ) {
    const before = s.coach.relation;
    s.coach.relation = clamp(before + reply.delta, 0, 100);
    s.counterUses._chat_soothe = true;
    const actual = s.coach.relation - before;
    effectText = "主帅关系 " + (actual > 0 ? "+" : "") + actual + " · 总监支持";
  }
  return {
    speaker: reply.speaker,
    text: reply.text,
    ids: reply.ids,
    effectText,
    viaLLM: reply.viaLLM,
    advisor: "advisor" in reply ? reply.advisor : undefined,
    fallbackNote: !reply.viaLLM && cfg.enabled ? "采用本地回复" : "",
  };
}
const intentMap = {
  属性: 63,
  报价: 32,
  续约: 39,
  球探: 69,
  冲突: 42,
  承诺: 38,
  延迟: 56,
  关系: 46,
  新人物: 62,
  赞助: 52,
  舆论: 61,
  长期: 71,
};
function storyToken(s) {
  return [
    modeEpoch,
    s.world.id,
    s.clubId,
    s.career?.sim?.terms?.length,
    absTurn(s),
    s.world.seq,
    s.eventSeq,
    s.cash,
    s.ap,
    s.world.revision,
    s.coach?.coach_id,
  ].join("|");
}
function stillCurrent(s, token) {
  return (
    storyToken(s) === token &&
    (typeof document === "undefined" ||
      (App.state === s && App.screen === "game"))
  );
}
function offlineCards(s) {
  return EVENTS_DATA.filter(
    (e) =>
      (!seriousRound(s) || ![18, 19, 21, 22, 24, 25, 26, 27].includes(e.no)) &&
      [17, 18, 19, 20, 21, 22, ...Object.values(intentMap)].includes(e.no) &&
      e.rounds.includes(s.round) &&
      eligibleStory(s, e) &&
      e.when(s),
  );
}
// 润色只补叙事。保留年龄、梯队、轮次等背景数字，金额、条款和结算由引擎提供。
function validNarrative(text: unknown): text is string {
  if (typeof text !== "string" || !text.trim()) return false;
  const line = text.normalize("NFKC").replace(/\s+/g, "");
  const money =
    /[€£¥$]|(?:\d|[零一二三四五六七八九十两][十百千]?)(?:万|亿|欧元|英镑|美元|元|[mkb]\b)|(?:EUR|USD|GBP)\d/i;
  const change = /[+−]\d|(?:^|[^\dU])-\d|\d%/i;
  const rating =
    /(?:身价|预算|报价|周薪|奖金|潜力|能力|信任|好感|关系|士气|忠诚|体力|成功率|AP|FFP)值?(?:为|达到|升至|降至|增加|降低|下降|提升|减少|:|=)?\d/i;
  const settlement =
    /(?:已经?|正式)(?:签约|成交|到账|入账|扣款|续约|承诺|兑现)|(?:承诺|保证)(?:上场|出场|首发|加薪|放行)|\d+年(?:长约|合同)/;
  // “第 15 场比赛”可作背景，“出场 15 场触发买断”则属于引擎结算条款。
  const clause =
    /(?:签约|续约|合约|合同|租期)(?:为|至|期为)?\d+年|\d+场(?:后|即|就|可|则)?(?:触发|激活|获得|发放|支付)?(?:强制|自动)?(?:续约|买断|奖金|加薪)/;
  return ![money, change, rating, settlement, clause].some((rule) =>
    rule.test(line),
  );
}

async function generateDynamicEvent(s, cfg) {
  const fail = (message) => ({ ok: false, message, viaLLM: false });
  if (
    s.gameOver ||
    s.round < 3 ||
    s.round > 11 ||
    s.aiBonusUsedRound === s.round
  )
    return fail("本轮不能加戏");
  const pool = offlineCards(s);
  const token = storyToken(s);
  let ev = pool.length ? pickOne(pool) : null;
  let intro = "";
  let fallbackNote = "";
  if (cfg.enabled && cfg.apiKey) {
    const proposal = await runSkill(s, cfg, "story", eventInput(s));
    if (!stillCurrent(s, token)) return fail("局面已变化");
    if (proposal?.event && attachEvent(s, proposal.event, true)) {
      s.aiBonusUsedRound = s.round;
      return { ok: true, message: "额外事件已送达", viaLLM: true };
    }
    const allowed = pool.find((e) => e.no === intentMap[proposal?.action]);
    if (
      allowed &&
      Object.keys(proposal).every((k) => ["action", "intro"].includes(k)) &&
      validNarrative(proposal.intro)
    ) {
      ev = allowed;
      intro = proposal.intro.slice(0, 90);
    } else fallbackNote = "已使用本地剧情";
  }
  if (!stillCurrent(s, token)) return fail("局面已变化");
  if (!ev) return fail("暂无新故事");
  const out = ev.build(s);
  if (!eligibleStory(s, ev, out.args?.pid)) return fail("暂无新故事");
  pushEventInstance(s, ev, out, false);
  const card = s.inboxEvents.pop();
  card.isAI = true;
  card.text = intro + card.text;
  s.inboxEvents.unshift(card);
  s.aiBonusUsedRound = s.round;
  return {
    ok: true,
    message: "额外事件已送达",
    viaLLM: !!intro,
    ...(fallbackNote ? { fallbackNote } : {}),
  };
}
function importance(score) {
  return score >= 90
    ? "跨季"
    : score >= 70
      ? "优先"
      : score >= 40
        ? "候选"
        : "新闻";
}
function observeClub(s) {
  const w = s.world;
  // 导演、媒体及邀谈共用同一批已公开的编号，未发生的记录不能作为证据。
  const facts = visibleFacts(s);
  const changes = facts.filter((f) => f.id > (w.observed || 0));
  // 新增列表保留发生顺序，查找人物最近一次相关记录则从新到旧。
  const newestFirst = facts.reverse();
  w.observed = w.seq;
  const breach = changes.some((f) => f.event === "promise-broken");
  const score = Math.min(
    100,
    (breach ? 70 : 0) +
      (s.streak.lossStreak >= 2 ? 30 : 0) +
      (s.coach?.relation < 45 ? 30 : 0) +
      (w.crisis ? 70 : 0) +
      (s.inboxEvents.length ? 40 : 0),
  );
  w.motives = [
    {
      id: "coach:" + s.coach?.coach_id,
      goal: w.goal,
      wish: s.coach ? Engine.coachWishes(s).weakPos : "待任命",
      bond: s.coach?.relation,
    },
    {
      id: "board:" + s.clubId,
      goal: s.board.goal_label,
      wish: w.crisis ? "控制支出" : "达成排名",
      bond: s.trust,
    },
    ...s.squad.flatMap((p) => [
      {
        id: personKey(p),
        goal: p.role_promise,
        wish: p.profile.grievance
          ? "追责"
          : p.profile.units
            ? "维持位置"
            : "争取出场",
        bond: p.profile.bond,
      },
      {
        id: "agent:" + personKey(p),
        goal: "维护球员利益",
        wish: p.contract_years <= 1 ? "续约" : "关注报价",
      },
    ]),
  ].map((m) => ({
    ...m,
    source: newestFirst.find((f) => f.person === m.id || !f.person)?.id,
  }));
  const sources = changes.map((f) => f.id);
  w.lastObservation = {
    score,
    tier: importance(score),
    sources,
    turn: absTurn(s),
  };
  return w.lastObservation;
}
// 文案使用本地占位符，与已冻结的选题、签表和民意结果合并，不改变选项及后果。
function applyDirectorCopy(s, response) {
  const shortLine = editorialLine;
  const pc = ensureV40(s).press;
  const prompts = response.questions;
  if (pc?.active && !pc.step && pc.round === s.round && Array.isArray(prompts) &&
      prompts.length === 2 && prompts[0] !== prompts[1] &&
      prompts.every((q) => shortLine(q) && q.split("{话题}").length === 2)) {
    pc.questions.forEach((q, i) => {
      q.prompt = prompts[i].replace("{话题}", () => q.prompt);
    });
  }
  if (shortLine(response.brief))
    addNews(s, "event", "更衣室短讯", "训练场边", response.brief, "info");
  if (Array.isArray(response.fanLines) && response.fanLines.length === 3 &&
      response.fanLines.every(shortLine)) {
    Object.defineProperty(s.world, "fanLines", {
      configurable: true, enumerable: false, value: response.fanLines,
    });
  }
}

async function narrateRound(s, cfg) {
  if (s.gameOver) return;
  const w = s.world;
  if (!s.audit && w.editedAt === worldTurn(s)) return;
  const token = storyToken(s);
  const state = observeClub(s);
  const deep = cfg.enabled && cfg.mode === "deep";
  // 离线和混合模式只用第一套。深度模式等待本回合的选择，超时仍由本地锁签。
  if (!deep && !s.audit) selectCupDraw(s, 0, "");
  const cards = s.inboxEvents.filter(
    (c) =>
      !c.isAI &&
      !c.isFlag &&
      !c.narrated &&
      seasonRandom(s, "ai" + c.uid)() < 0.25,
  );
  if (s.audit) {
    if (w.reviewSeason === s.season) return;
    const style =
      s.seasonStats.bought > s.seasonStats.sold ? "投入引援" : "控制净支出";
    const summary =
      "经营风格（归纳）" +
      style +
      " · 第" +
      s.audit.finalRank +
      "名 · 转入 €" +
      s.seasonStats.bought +
      "M · 出售 €" +
      s.seasonStats.sold +
      "M · 现金 €" +
      s.cash +
      "M · 未决承诺 " +
      w.promises.filter((q) => q.status === "进行中").length;
    w.reviewSeason = s.season;
    const promises = w.promises.filter((q) => q.season === s.season);
    const kept = promises.filter((q) => q.status === "兑现").length;
    const broken = promises.filter((q) => q.status === "违约").length;
    const report =
      summary +
      " · 声誉 " +
      s.career.reputation +
      " · 兑现 " +
      kept +
      " / 违约 " +
      broken +
      " · 主帅关系 " +
      (s.coach?.relation ?? "空缺");
    w.review = report;
    const open = w.promises
      .filter((q) => q.status === "进行中")
      .map((q) => [q.id, q.condition, q.due]);
    w.nextLead = { season: s.season + 1, open, sources: state.sources };
    remember(s, report, null, "复盘");
    GameStorage.save(s);
    void forecastGrowth(s, cfg);
    const version = storyToken(s);
    const facts = visibleFacts(s, "", [], collectMemory(s).memory);
    const result = await runSkill(s, cfg, "season-review", {
      summary: report,
      // 只传当季各类别条数，按类分组的可见原文在 skillContext 内按预算装配。
      seasonFacts: Object.fromEntries(memoryTopics.slice(1).map(topic => [
        topic, facts.filter(f => f.season === s.season && memoryTopic(f.kind) === topic).length,
      ])),
      history: s.history.slice(-3),
      goals: w.motives,
      open,
    });
    if (!stillCurrent(s, version)) return;
    if (typeof result?.text !== "string") {
      if (typeof document !== "undefined") render();
      return;
    }
    w.review = report + "\n\n" + result.text;
    w.nextLead.text = result.text;
  } else {
    void forecastPrices(s, cfg);
    if (cfg.enabled && s.round === 1) {
      const rare = academyList(s).find((p) => p.profile?.clue && !p.biography);
      if (rare) {
        const bio = await runSkill(s, cfg, "wonderkid-story", {
          player: visiblePlayer(rare),
        });
        if (!stillCurrent(s, token)) return;
        if (validNarrative(bio?.text)) rare.biography = bio.text;
      }
    }
    const focus = s.director.worldBrief?.items.some((item) => item.tag === "欧陆头条") ||
      s.lastWindow?.round === s.round && s.lastWindow.results.some((g) => Math.abs(g.gf - g.ga) >= 3);
    if (deep || (cfg.enabled && (state.score >= 70 || focus))) {
      // 复盘线索须仍有未完成的对应义务，不能把预测直接写入事实。
      const lead =
        w.nextLead?.season === s.season &&
        w.nextLead.open.some(([id, condition, due]) =>
          w.promises.some(
            (q) =>
              q.id === id &&
              q.condition === condition &&
              q.due === due &&
              q.status === "进行中",
          ),
        )
          ? w.nextLead
          : null;
      const editorial = editorialInput(s, deep);
      const response = await runSkill(s, cfg, "round", {
        ...state,
        // 观察结果中的 sources 只有编号，不能覆盖导演需要的事实正文。
        recentSourceIds: state.sources,
        ...eventInput(s),
        editorial,
        lead,
        themes: themes.map((t) => t[0]),
      });
      if (!stillCurrent(s, token)) return;
      if (w.editedAt === worldTurn(s)) return;
      w.editedAt = worldTurn(s);
      applyEditorialCopy(s, response ?? {}, editorial, deep);
      if (response?.event && validateEvent(s, response.event)) {
        w.candidate = response.event;
        w.candidateDeep = deep;
        logAiDispatch(s, "回合导演", "accepted", "已安排原创事件 · " + response.event.title);
      } else {
        logAiDispatch(s, "回合导演", response?.event ? "rejected" : "fallback",
          response?.event ? "人物、事实或选项不符合规则" : "未返回原创事件，沿用本地安排");
      }
      if (deep && response) applyDirectorCopy(s, response);
      if (deep && themes.some((t) => t[0] === response?.theme))
        w.nextTheme = response.theme;
      if (
        validNarrative(response?.meeting) &&
        w.meetingSource !== response.source &&
        visibleFacts(s).some((f) => f.id === response.source)
      ) {
        w.meetingSource = response.source;
        addNews(s, "event", "主动邀谈", "办公室来信", response.meeting, "info");
        const f = w.facts.find((f) => f.id === response.source);
        const person = w.motives.find((m) => m.id === response.actor);
        const role = person?.id.startsWith("agent:")
          ? "agent"
          : person?.id.startsWith("board:")
            ? "cfo"
            : "coach";
        const speaker =
          s.squad.find((p) => personKey(p) === person?.id)?.name ||
          AI_PERSONAS.find((p) => p.id === role).role;
        appendMessage(
          s,
          {
            side: "ai",
            speaker,
            text: response.meeting,
            story: response.source,
          },
          role,
          f.person ? [f.person] : [],
        );
      }
      if (deep && state.sources.length && !editorial.stories.length) {
        const news = await runSkill(s, cfg, "media-news", state);
        if (!stillCurrent(s, token)) return;
        if (
          state.sources.includes(news?.source) &&
          validNarrative(news.text)
        )
          addNews(s, "event", "媒体", w.theme, news.text, "info");
      }
    } else if (cfg.enabled && state.tier === "候选") {
      for (const card of cards) {
        const line = await runSkill(s, cfg, "story-generator", {
          polish: true,
          text: card.text,
        });
        if (!stillCurrent(s, token)) return;
        if (validNarrative(line?.intro)) {
          card.text = line.intro.slice(0, 60) + " " + card.text;
          card.narrated = true;
        }
      }
    }
  }
  GameStorage.save(s);
  if (typeof document !== "undefined" && cfg.enabled) render();
}
const talkTerms = ["夺冠降价", "出场", "放行"];
function offerTalk(s, p, term) {
  if (!talkTerms.includes(term) || !p || s.round === 12 || s.gameOver)
    return null;
  const delay = term === "出场" ? 5 : 16 - s.round;
  const details =
    term === "夺冠降价"
      ? "本季联赛夺冠后，下季 T04 解约价降至届时估值的 80%"
      : term === "出场"
        ? "未来五回合至少参加一个比赛阶段"
        : "下季 T04 前有报价时放行";
  return { pid: p.player_id, term, delay, details, token: storyToken(s) };
}
async function parseTalk(s, p, input, cfg) {
  const known = {
    夺冠后明夏降低解约金: "夺冠降价",
    承诺出场: "出场",
    明夏放行: "放行",
  };
  const local = () =>
    Object.hasOwn(known, input) ? offerTalk(s, p, known[input]) : null;
  if (!cfg.enabled || !cfg.apiKey || !["mixed", "deep"].includes(cfg.mode))
    return local();
  const token = storyToken(s);
  const result = await runSkill(s, cfg, "terms", {
    question: input,
    ids: [personKey(p)],
  });
  if (!stillCurrent(s, token)) return null;
  // 明确拒绝不是服务故障，不能用预设条款替换模型指出的缺失条件。
  if (!result) return local();
  const { unsupported, topFour, coachSelect, amount, youth, terms, ...extra } =
    result;
  if (
    unsupported != null &&
    unsupported !== false &&
    String(unsupported).trim()
  )
    return null;
  // 只提取已支持的义务。允许模型补齐空字段与说明，不把未知的非空条件悄悄删掉。
  const metadata = ["reason", "explanation", "confidence", "note"];
  const empty = (v) => v == null || v === false || v === 0 || v === "";
  if (
    Object.entries(extra).some(
      ([key, value]) =>
        !empty(value) &&
        !(
          metadata.includes(key) &&
          (typeof value === "string" || typeof value === "number")
        ),
    )
  )
    return null;
  if (
    (terms != null &&
      (!Array.isArray(terms) || terms.some((v) => typeof v !== "string"))) ||
    (topFour != null && typeof topFour !== "boolean") ||
    (coachSelect != null && typeof coachSelect !== "boolean")
  )
    return local();
  if (topFour === true) {
    if (
      !s.coach ||
      s.gameOver ||
      s.round === 12 ||
      terms?.length ||
      !Number.isInteger(youth) ||
      youth < 1 ||
      youth > s.world.level * 3 ||
      !Number.isFinite(amount) ||
      amount <= 0
    )
      return null;
    const select = coachSelect || s.coach.power >= 50;
    const details =
      "本季前四后，下季 T11 前引援投入 €" +
      amount +
      "M，提拔 " +
      youth +
      " 名新人，" +
      (select ? "主帅还价要求自己选人" : "总监选人") +
      "，未兑现关系 −12";
    return {
      term: "前四",
      amount,
      youth,
      select,
      coach_id: s.coach.coach_id,
      details,
      token,
    };
  }
  if (!terms?.length || !empty(amount) || !empty(youth) || coachSelect)
    return null;
  const parts = terms.map((term) => offerTalk(s, p, term));
  if (parts.some((x) => !x) || new Set(terms).size !== parts.length)
    return null;
  return {
    ...parts[0],
    parts,
    details: parts.map((x) => x.details).join("；"),
  };
}
function confirmTalk(s, t) {
  if (!t || t.token !== storyToken(s))
    return { ok: false, message: "局面已变化，请重新预览" };
  if (t.term === "前四") {
    if (
      !s.coach ||
      s.coach.coach_id !== t.coach_id ||
      !Number.isFinite(t.amount) ||
      t.amount <= 0 ||
      !Number.isInteger(t.youth) ||
      t.youth < 1 ||
      t.youth > s.world.level * 3
    )
      return { ok: false, message: "主帅或条款已失效" };
    if (s.world.promises.some((q) => q.coach_id && q.status === "进行中"))
      return { ok: false, message: "已有主帅协议" };
    s.world.promises.push({
      id: "coach:" + t.coach_id,
      coach_id: t.coach_id,
      name: s.coach.name,
      condition: t.details,
      amount: t.amount,
      spent: 0,
      youth: t.youth,
      select: t.select,
      due: s.season * 12 + 11,
      season: s.season,
      status: "进行中",
    });
    remember(s, t.details, null, "承诺").person = "coach:" + t.coach_id;
    return { ok: true, message: "已确认主帅协议" };
  }
  const p = findPlayer(s, t.pid);
  if (!p) return { ok: false, message: "球员已离开" };
  const a = profileOf(s, p);
  const parts = t.parts || [t];
  if (parts.some((part) => offerTalk(s, p, part.term)?.delay !== part.delay))
    return { ok: false, message: "条款或期限已失效" };
  if (
    parts.some((part) =>
      s.world.promises.some(
        (q) =>
          q.status === "进行中" &&
          q.id === personKey(p) &&
          q.condition === part.term,
      ),
    )
  )
    return { ok: false, message: "已有相同承诺" };
  const score = a.loyalty + a.bond - a.ambition + (t.term === "放行" ? 6 : 0);
  const decision =
    score >= 0 ? "接受" : score >= -5 ? "还价，希望先安排出场" : "拒绝";
  if (score >= 0)
    for (const part of parts) pledgeCareer(s, p, part.term, part.delay);
  remember(s, t.details + " · " + decision, p, "谈判");
  return { ok: true, message: decision };
}
const FD_AI_API = {
  AI_PERSONAS,
  DEFAULT_AI_CFG,
  loadAIConfig,
  saveAIConfig,
  analyzeState,
  chatWithPersona,
  generateDynamicEvent,
};
if (typeof globalThis !== "undefined") {
  globalThis.FD_AI = FD_AI_API;
}
