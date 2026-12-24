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
  mode: "mixed",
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
      enabled: !!saved.mode && !!saved.enabled,
    };
  } catch (e) {
    return { ...DEFAULT_AI_CFG };
  }
}

function saveAIConfig(cfg) {
  const clean = {
    enabled: !!cfg.enabled,
    mode: cfg.mode === "deep" ? "deep" : "mixed",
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
      .filter((t) => !t.is_kickback_trap || s.staff.chief_scout.level < 2)
      .filter((t) => !s.coach || t.tactic_tags.includes(s.coach.tactic))
      .sort(
        (a, b) =>
          b.true_ability / Math.max(10, Engine.effectiveAskingFee(s, b)) -
          a.true_ability / Math.max(10, Engine.effectiveAskingFee(s, a)),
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

function stateSnapshotForLLM(s, pid = "") {
  const top3 = s.squad
    .slice()
    .sort((a, b) => b.ability - a.ability)
    .slice(0, 4)
    .map(
      (p) =>
        `${p.name}(${p.position},${p.age}岁,能力${p.ability},周薪${p.wage_k}K,余${p.contract_years}年)`,
    )
    .join("、");
  return [
    `俱乐部:${s.clubName}(${s.league}), 赛季:S${s.season} ${ROUND_INFO[s.round].code}(${ROUND_INFO[s.round].title})`,
    `排名:${s.rank ? "第" + s.rank + "名" : "未开赛"}, 董事会目标:${s.board.goal_label}, 老板信任:${Math.round(s.trust)}/100`,
    `现金:€${round1(s.cash)}M(可用€${usableCash(s)}M), FFP余量:€${round1(s.ffpMargin)}M, 周薪:${round1(totalWage(s))}K/${s.wageCap}K`,
    `更衣室:${Math.round(s.lockerRoom)}/100, 战术契合:${Math.round(tacticFit(s) * 100)}%, 综合战力:${teamPower(s)}`,
    s.coach
      ? `主帅:${s.coach.name}(战术:${s.coach.tactic},能力:${s.coach.ability},关系:${Math.round(s.coach.relation)},话语权:${Math.round(s.coach.power)}/100[${stageMeta(s).name}])`
      : "主帅:空缺",
    `核心球员:${top3}`,
    historyFor(s, pid),
    s.lastWindow
      ? `近期战绩:${s.lastWindow.w}胜${s.lastWindow.d}平${s.lastWindow.l}负`
      : "尚未开赛",
  ].join("\n");
}

function offlinePersonaReply(s, personaId, userText) {
  const q = String(userText || "").trim();
  const fitPct = Math.round(Engine.tacticFit(s) * 100);
  const stg = Engine.powerStage(s);

  if (personaId === "coach") {
    if (!s.coach)
      return {
        speaker: "助教团代理",
        text: "总监，目前帅位空缺，训练场正由助教维持。请尽快在「制服组」选定正式主帅，不然战术磨合会掉队。",
        effectText: "",
      };
    const c = s.coach;
    const w = Engine.coachWishes(s);
    if (/支持|力挺|信任|稳住|放心/.test(q)) {
      let effectText = "";
      if (!s.counterUses._chat_soothe) {
        s.counterUses._chat_soothe = true;
        c.relation = clamp(c.relation + 3, 0, 100);
        effectText = "主帅关系 +3";
      }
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
    const rec = w.recommended[0];
    return {
      speaker: c.name,
      text: `目前「${c.tactic}」契合度 ${fitPct}%，${w.mismatched.length ? `${w.mismatched[0].name} 踢起来非常别扭。` : "大家执行力不错。"}我最希望补强「${w.weakPos}」${rec ? `，转会市场上 ${rec.name}（€${effectiveAskingFee(s, rec)}M）我很欣赏。` : "。"}`,
      effectText: "",
    };
  }

  if (personaId === "scout") {
    const sc = s.staff.chief_scout;
    const trap = TARGET_BY_ID.mkt_01;
    if (/水分|回扣|溢价|主帅|陷阱|坑/.test(q)) {
      if (sc.level >= 2) {
        return {
          speaker: `${sc.name}（Lv.${sc.level} 首席球探）`,
          text: `总监你问到点子上了！${trap.name} 对方叫价 €${trap.asking_fee_m}M，但我翻遍录像他真实能力只有 ${trap.true_ability}，模型公允估值才 €${trap.fair_value_m}M——这笔报价明显偏高，建议谨慎评估！`,
          effectText: "",
        };
      }
      return {
        speaker: `${sc.name}（Lv.1 首席球探）`,
        text: `坦白说，我现在只有 1 星球探网络，只能看个集锦估区间。花 €8M 把球探部门升到 2 星，我就能帮你把真实能力和报价溢价风险查清楚！`,
        effectText: "",
      };
    }
    if (/下滑|老|卖|清理/.test(q)) {
      const old = s.squad.slice().sort((a, b) => b.age - a.age)[0];
      return {
        speaker: `${sc.name}（首席球探）`,
        text: old
          ? `队里 ${old.name} 已经 ${old.age} 岁，周薪 €${old.wage_k}K，下赛季开始能力会逐步下滑。趁还有残值或者合同没到期，早做接班预案！`
          : "目前阵容结构还算年轻。",
        effectText: "",
      };
    }
    const best =
      Engine.availableTargets(s).sort(
        (a, b) =>
          Engine.prospectPotentialBasis(b) - Engine.prospectPotentialBasis(a),
      )[0] || TARGET_BY_ID.mkt_02;
    return {
      speaker: `${sc.name}（${sc.trait}）`,
      text: `按当前球探雷达，我强烈推荐关注 ${best.name}（${best.position}，${best.age}岁，标价 €${effectiveAskingFee(s, best)}M）。${best.note}。`,
      effectText: "",
    };
  }

  if (personaId === "cfo") {
    const cfo = s.staff.cfo;
    if (/赞助|暴雷/.test(q)) {
      return {
        speaker: `${cfo.name}（财务主管）`,
        text: !s.sponsor
          ? "T01 还没签胸前赞助呢！我的建议是：如果 FFP 余量紧张，稳健或均衡合同最踏实；高价加密赞助虽然香，但一半概率下半程尾款归零！"
          : `我们签的是「${s.sponsor.name}」，总价 €${s.sponsor.amount}M。${s.sponsor.collapsed ? "遗憾的是暴雷了，好在已经止损。" : s.sponsor.tailPaid ? "尾款已全部落袋，高枕无忧！" : `首付已到账，剩余尾款 €${s.sponsor.tailAmount}M 等 T09 结算${s.sponsor.risk >= 0.4 ? "，但我总觉得对方背景有点悬…" : "，看起来很稳。"}`}`,
        effectText: "",
      };
    }
    if (/卖|回血|套现/.test(q)) {
      const topAsset = s.squad
        .slice()
        .sort(
          (a, b) =>
            b.wage_k * 0.2 +
            b.market_value_m -
            (a.wage_k * 0.2 + a.market_value_m),
        )[0];
      return {
        speaker: `${cfo.name}（Lv.${cfo.level} 财务主管）`,
        text: `${s.youthProspect ? `青训小将 ${s.youthProspect.name} 卖掉是 100% 纯利，最补 FFP！` : ""}一线队里 ${topAsset ? `${topAsset.name}（身价 €${topAsset.market_value_m}M，周薪 €${topAsset.wage_k}K）` : "冗余高薪"} 是最能回血的资产。窗口期挂牌后记得让我试着抬价 15%（目前成功率 ${[0, 38, 65, 88][cfo.level]}%）！`,
        effectText: "",
      };
    }
    return {
      speaker: `${cfo.name}（${cfo.trait}）`,
      text: `实时账本：总现金 €${round1(s.cash)}M（可动用 €${usableCash(s)}M），FFP 安全余量 €${round1(s.ffpMargin)}M，周薪 €${round1(totalWage(s))}K / 上限 €${s.wageCap}K。${s.ffpMargin <= 12 ? "⚠️ 极度危险！必须在审计前通过卖人或青训把 FFP 拉正，否则铁定扣 6 分！" : "财政目前在安全区，可以稳步推进引援。"}`,
      effectText: "",
    };
  }

  // 超级经纪人
  const star = pickContractStar(s) || pickBestStar(s);
  if (/压低|周薪|谈判|条款/.test(q)) {
    return {
      speaker: "灰狐·超级经纪人",
      text: "哈哈哈，总监想省周薪？圈内潜规则教你三招：① 给更高队内定位（如绝对核心）；② 同意加解约金条款（省 8% 周薪）；③ 塞给我 €2M–€4M 经纪人佣金，我亲自帮你劝球员降薪！",
      effectText: "",
    };
  }
  return {
    speaker: "灰狐·超级经纪人",
    text: star
      ? `总监，圈子里都在打听 ${star.name}（身价 €${star.market_value_m}M，合同剩 ${star.contract_years} 年）。${star.contract_years <= 1 ? "他都进合同年了，沙特和死敌都在摩拳擦掌，你不早点续约或者套现，明年就人财两空咯！" : "如果想在窗口出手套现，我有几家英超和沙特大买家随时待命。"}`
      : "欧洲转会市场暗流涌动，有买卖需求随时打我加密电话。",
    effectText: "",
  };
}

/* ---------- 3. OpenAI 兼容接口调用（可选 BYOK） ---------- */
async function callOpenAICompat(cfg, messages, jsonMode) {
  const url = `${cfg.baseUrl}/chat/completions`;
  const body: ChatRequest = {
    model: cfg.model,
    messages,
    temperature: 0.85,
    max_tokens: jsonMode ? 650 : 240,
  };
  if (jsonMode) body.response_format = { type: "json_object" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 16000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const content =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content;
    if (!content) throw new Error("模型返回为空");
    return content.trim();
  } catch (e) {
    clearTimeout(timer);
    throw e;
  }
}

async function chatWithPersona(s, personaId, userText, cfg) {
  const meta = AI_PERSONAS.find((p) => p.id === personaId) || AI_PERSONAS[0];
  if (cfg && cfg.enabled && cfg.apiKey) {
    const roleDesc =
      personaId === "coach"
        ? `你是 ${s.clubName} 现任主帅 ${s.coach ? s.coach.name : "临时助教"}（风格：${s.coach ? s.coach.archetype_hint : "务实过渡"}）`
        : personaId === "scout"
          ? `你是首席球探 ${s.staff.chief_scout.name}（Lv.${s.staff.chief_scout.level}，特质：${s.staff.chief_scout.trait}）`
          : personaId === "cfo"
            ? `你是财务与商业主管 ${s.staff.cfo.name}（Lv.${s.staff.cfo.level}，特质：${s.staff.cfo.trait}）`
            : "你是欧洲足坛精明的超级经纪人";
    try {
      const reply = await callOpenAICompat(
        cfg,
        [
          {
            role: "system",
            content: `${roleDesc}。你正在俱乐部体育总监的办公室面谈。请完全代入角色，结合以下当前俱乐部实时数据，用简练有力、带足坛职场权谋味的中文回复（不超过 110 字）。人物和俱乐部名称沿用下方存档或角色设定中的游戏化称谓，不得新增现实世界的人物，也不要假托现实球员、教练、经纪人发表真实言论：\n${stateSnapshotForLLM(s)}`,
          },
          { role: "user", content: userText },
        ],
        false,
      );
      return {
        speaker: personaId === "coach" && s.coach ? s.coach.name : meta.role,
        text: reply,
        viaLLM: true,
        effectText: "",
      };
    } catch (e) {
      const fb = offlinePersonaReply(s, personaId, userText);
      return {
        ...fb,
        viaLLM: false,
        fallbackNote: `LLM 连接失败（${e.message}），已自动切换离线角色 AI`,
      };
    }
  }
  return { ...offlinePersonaReply(s, personaId, userText), viaLLM: false };
}

// 仅允许模型选择在本回合合法的本地剧本，选项、数值和后续由目录与引擎决定。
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
    s.world.id,
    absTurn(s),
    s.world.seq,
    s.eventSeq,
    s.cash,
    s.ap,
    s.world.revision,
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
      [17, 18, 19, 20, 21, 22, ...Object.values(intentMap)].includes(e.no) &&
      e.rounds.includes(s.round) &&
      eligibleStory(s, e) &&
      e.when(s),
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
  const pool = offlineCards(s).filter(
    (e) =>
      e.no > 31 ||
      !s.eventCooldowns[e.id] ||
      absTurn(s) >= s.eventCooldowns[e.id],
  );
  if (!pool.length) return fail("暂无新故事");
  const token = storyToken(s);
  let ev = pickOne(pool);
  let intro = "";
  let fallbackNote = "";
  if (cfg.enabled && cfg.apiKey) {
    const actions = Object.entries(intentMap)
      .filter(([, no]) => pool.some((e) => e.no === no))
      .map(([action]) => action);
    try {
      const raw = await callOpenAICompat(
        cfg,
        [
          {
            role: "system",
            content:
              "选择一个行动 " +
              actions.join("/") +
              "，只返回 JSON {action, intro}。intro 为气氛描写，不写姓名、数值、承诺或结果。",
          },
          { role: "user", content: stateSnapshotForLLM(s) },
        ],
        true,
      );
      const proposal = JSON.parse(raw);
      const allowed = pool.find((e) => e.no === intentMap[proposal.action]);
      if (
        !allowed ||
        Object.keys(proposal).some((k) => !["action", "intro"].includes(k)) ||
        typeof proposal.intro !== "string" ||
        /[0-9€]/.test(proposal.intro)
      )
        throw Error("提议超出当前局面");
      ev = allowed;
      intro = proposal.intro.slice(0, 90);
    } catch (e) {
      fallbackNote = "已使用本地剧情 · " + e.message;
    }
  }
  if (!stillCurrent(s, token)) return fail("局面已变化");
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
// 自动叙事只增加导语，沿用原始事件正文、条件和后果。
async function narrateRound(s, cfg) {
  if (!cfg.enabled || !cfg.apiKey || s.gameOver) return;
  const w = s.world;
  const deep = cfg.mode === "deep";
  const cards = s.inboxEvents.filter(
    (c) =>
      !c.isAI &&
      !c.narrated &&
      (deep ||
        (!c.isFlag &&
          ![13, 14].includes(c.no) &&
          seasonRandom(s, "ai" + c.uid)() < 0.25)),
  );
  const headline = deep && w.headlineTurn !== absTurn(s);
  if (!cards.length && !headline) return;
  const token = storyToken(s);
  const targets = cards.map((e) => e.title + " " + e.text);
  if (headline)
    targets.push(
      w.theme + " · " + w.goal + " · " + (s.news.at(-1)?.title || ""),
    );
  try {
    const raw = await callOpenAICompat(
      cfg,
      [
        {
          role: "system",
          content:
            "为每条新闻或连续剧情各写一句不超过40字的现场导语，不新增事实、姓名和数值。返回 JSON {lines:字符串数组}",
        },
        {
          role: "user",
          content:
            stateSnapshotForLLM(s, cards[0]?.args.pid) +
            "\n" +
            targets.join("\n"),
        },
      ],
      true,
    );
    if (!stillCurrent(s, token)) return;
    const lines = JSON.parse(raw).lines;
    if (
      !Array.isArray(lines) ||
      lines.length !== targets.length ||
      lines.some((l) => typeof l !== "string" || !l || /[0-9€]/.test(l))
    )
      throw Error("导语格式不符");
    cards.forEach((c, i) => {
      c.text = lines[i].slice(0, 60) + " " + c.text;
      c.narrated = true;
    });
    if (headline) {
      w.headlineTurn = absTurn(s);
      addNews(
        s,
        "event",
        "赛季观察",
        w.theme,
        lines.at(-1).slice(0, 90),
        "info",
      );
    }
    GameStorage.save(s);
    render();
  } catch (e) {
    if (stillCurrent(s, token)) showToast("保留原剧情 · " + e.message, "warn");
  }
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
  if (known[input]) return offerTalk(s, p, known[input]);
  if (!cfg.enabled || !cfg.apiKey) return null;
  const token = storyToken(s);
  const raw = await callOpenAICompat(
    cfg,
    [
      {
        role: "system",
        content:
          "将原话完整映射到以下一项：夺冠降价（本季夺冠后明夏降解约金到估值八折）、出场（五回合内）、放行（明夏有报价时）。返回 JSON {term,unsupported}，不支持的部分原样写在 unsupported，完全匹配才填空字符串。不得忽略前提。",
      },
      { role: "user", content: input },
    ],
    true,
  );
  const result = JSON.parse(raw);
  if (
    !stillCurrent(s, token) ||
    result.unsupported !== "" ||
    /\d|薪|奖金|免费/.test(input) ||
    (input.includes("夺冠") && result.term !== "夺冠降价")
  )
    return null;
  return offerTalk(s, p, result.term);
}
function confirmTalk(s, t) {
  if (!t || t.token !== storyToken(s))
    return { ok: false, message: "局面已变化，请重新预览" };
  const p = findPlayer(s, t.pid);
  const a = profileOf(s, p);
  const score = a.loyalty + a.bond - a.ambition + (t.term === "放行" ? 6 : 0);
  const decision =
    score >= 0 ? "接受" : score >= -5 ? "还价，希望先安排出场" : "拒绝";
  if (score >= 0) pledgeCareer(s, p, t.term, t.delay);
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
