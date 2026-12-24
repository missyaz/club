/* ============================================================
 * 足球总监模拟器 · 3. AI LAYER
 * 1) 离线内置 AI 总监智囊（实时扫描阵容/战术/FFP/夺权风险）
 * 2) 离线内置角色面谈引擎（主帅 / 球探 / 财务 / 顶级经纪人）
 * 3) 离线动态黑天鹅事件池（8 套上下文参数化事件）
 * 4) 可选 BYOK 大模型模式（兼容 DeepSeek / OpenAI / 本地 Ollama，仅存浏览器本地）
 * ============================================================ */
const AI_STORAGE_KEY = "fd_sim_ai_cfg_v1";

const DEFAULT_AI_CFG = {
  enabled: false,
  baseUrl: "https://api.deepseek.com/v1",
  model: "deepseek-chat",
  apiKey: "",
};

function loadAIConfig() {
  try {
    const raw = localStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_CFG };
    return { ...DEFAULT_AI_CFG, ...JSON.parse(raw) };
  } catch (e) {
    return { ...DEFAULT_AI_CFG };
  }
}

function saveAIConfig(cfg) {
  const clean = {
    enabled: !!cfg.enabled,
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

function stateSnapshotForLLM(s) {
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

/* ---------- 4. 离线 + LLM 动态黑天鹅事件生成器 ---------- */
function buildOfflineDynamicEvent(s) {
  const star = pickBestStar(s);
  const coachName = s.coach ? s.coach.name : "教练组";
  const templates = [
    {
      tag: "AI 黑天鹅",
      title: "沙特财团深夜密电挖角",
      text: `沙特联赛高层越过俱乐部官方邮箱，直接发加密信息给你：愿意额外付 €12M 商业友情费，换取你放宽对 ${star ? star.name : "头牌"} 明年夏天的转会放行承诺。`,
      options: [
        {
          label: "私下签优先议价备忘录，先拿 €10M",
          hint: "现金 +10M、FFP +6M；更衣室担心人心浮动（更衣室 −5、关系 −4）",
          outcome: "€10M 商业合作费悄然入账，但更衣室隐约听到了风声。",
          tone: "warn",
          effects: { cash: 10, ffp: 6, locker: -5, relation: -4 },
        },
        {
          label: "严词拒绝并高调表忠心",
          hint: "老板信任 +4、更衣室 +5、主帅关系 +3",
          outcome: "你对外宣称非卖品绝不低头，球迷与更衣室士气大振！",
          tone: "good",
          effects: { trust: 4, locker: 5, relation: 3 },
        },
        {
          label: "借沙特风声反手敲打经纪人压薪",
          hint: "老板信任 +3、话语权 −4；更衣室 −2",
          outcome: "你借力打力稳住了薪资谈判筹码，老板赞赏你的老辣手腕。",
          tone: "good",
          effects: { trust: 3, power: -4, locker: -2 },
        },
      ],
    },
    {
      tag: "AI 舆情战",
      title: "死敌名宿电视节目嘴炮挑衅",
      text: `${s.league} 头号解说嘉宾在黄金档嘲讽 ${s.clubName}“花钱如流水、管理层一团糟，${coachName} 迟早带队翻车”，话题瞬间冲上热搜第一！`,
      options: [
        {
          label: "花 €3M 买水军+名记专栏精准反击",
          hint: "现金 −3M；老板信任 +4、更衣室 +4、话语权 −3",
          outcome:
            "公关矩阵火力全开，直接把对方黑历史翻上热搜，主场球迷大呼解气！",
          tone: "good",
          effects: { cash: -3, trust: 4, locker: 4, power: -3 },
        },
        {
          label: "联合主帅拍团结宣传片回应",
          hint: "主帅关系 +8、更衣室 +5；但主帅话语权 +5",
          outcome: "你和主帅罕见并肩亮相训练场，外界猜忌一扫而空。",
          tone: "good",
          effects: { relation: 8, locker: 5, power: 5 },
        },
        {
          label: "高冷无视：让球场表现说话",
          hint: "下阶段战力 +2；老板觉得公关偏软（信任 −2）",
          outcome: "更衣室把嘲讽截屏贴在了战术板上，全队憋着一股劲！",
          tone: "neutral",
          effects: { boost: 2, trust: -2 },
        },
      ],
    },
    {
      tag: "AI 设施危",
      title: "更衣室吐槽训练基地设施老化",
      text: `几名主力向队长抱怨理疗室水疗池和草皮维护落后，称“这硬件怎么配得上 ${s.board.goal_label} 的野心？”，小报已经蠢蠢欲动。`,
      options: [
        {
          label: "立批 €6M 紧急翻新理疗室",
          hint: "现金 −6M；更衣室 +10、下阶段战力 +2、主帅关系 +5",
          outcome: "顶级低温恢复舱连夜进驻基地，全队训练热情暴涨！",
          tone: "good",
          effects: { cash: -6, locker: 10, boost: 2, relation: 5 },
        },
        {
          label: "压缩开支，只做表面维护（€1.5M）",
          hint: "现金 −1.5M、老板信任 +3；更衣室 −3",
          outcome: "老板满意你勤俭持家，球员们吐槽“刷层新漆就想糊弄我们”。",
          tone: "warn",
          effects: { cash: -1.5, trust: 3, locker: -3 },
        },
        {
          label: "把锅推给前任管理层，承诺休赛期大改",
          hint: "老板信任 −2、主帅话语权 +3；省下预算",
          outcome: "你发表了滴水不漏的公关声明，大家半信半疑。",
          tone: "neutral",
          effects: { trust: -2, power: 3 },
        },
      ],
    },
    {
      tag: "AI 球迷潮",
      title: "球迷协会抗议季票涨价",
      text: `商业部门原计划下月微调主场票价以补 FFP，死忠看台组织威胁在下一场主场比赛第 15 分钟集体举标语抗议管理层。`,
      options: [
        {
          label: "立刻冻涨并赠送客场大巴补贴（€2M）",
          hint: "现金 −2M；更衣室 +6、下阶段战力 +2、老板信任 −2",
          outcome: "死忠看台全场高唱赞歌，主场氛围重回魔鬼主场！",
          tone: "good",
          effects: { cash: -2, locker: 6, boost: 2, trust: -2 },
        },
        {
          label: "坚持涨价保财报（FFP +€8M）",
          hint: "现金 +8M、FFP +8M、信任 +3；更衣室 −5、战力 −2",
          outcome: "账面进账 €8M，但主场嘘声让年轻球员双腿发软。",
          tone: "warn",
          effects: { cash: 8, ffp: 8, trust: 3, locker: -5, boost: -2 },
        },
        {
          label: "邀请球迷代表进董事会闭门听证",
          hint: "老板信任 +4、更衣室 +3、现金 +3M（温和阶梯调价）",
          outcome:
            "坦诚沟通赢得尊重，高价 VIP 包厢涨价、普通看台冻涨，皆大欢喜！",
          tone: "good",
          effects: { trust: 4, locker: 3, cash: 3, ffp: 3 },
        },
      ],
    },
    {
      tag: "AI 病毒期",
      title: "国际比赛日“FIFA 病毒”突袭",
      text: `国家队集训归来，多名国脚长途飞行体能透支。${coachName} 要求立刻包机接回主力，并加码高价恢复补剂。`,
      options: [
        {
          label: "豪掷 €4M 包专机 + 定制恢复方案",
          hint: "现金 −4M；下阶段战力 +3、更衣室 +5、主帅关系 +4",
          outcome: "私人包机落地直达训练基地，主力满血复活！",
          tone: "good",
          effects: { cash: -4, boost: 3, locker: 5, relation: 4 },
        },
        {
          label: "严格按预算坐常规航班，轮换替补",
          hint: "老板信任 +2；下阶段战力 −2、更衣室 −2",
          outcome: "省下了开支，但主力归队哈欠连天，开场节奏略显滞涩。",
          tone: "warn",
          effects: { trust: 2, boost: -2, locker: -2 },
        },
      ],
    },
    {
      tag: "AI 商业局",
      title: "亚洲/北美季前商业行邀约",
      text: `国际赛事推广商抛来丰厚合同：利用间歇期拍一组海外商业推广并锁定休赛期热身赛，预付 €9M 商业定金！但主帅嫌折腾体能。`,
      options: [
        {
          label: "果断签字落袋 €9M",
          hint: "现金 +9M、FFP +7M、信任 +4；主帅关系 −6、更衣室 −3",
          outcome:
            "商业定金迅速到账，老板喜笑颜开，主帅在内部群连发三个省略号。",
          tone: "warn",
          effects: { cash: 9, ffp: 7, trust: 4, relation: -6, locker: -3 },
        },
        {
          label: "尊重竞技规律，婉拒商业奔波",
          hint: "主帅关系 +7、更衣室 +4、下阶段战力 +2；老板信任 −3",
          outcome: "你力排众议守住备战节奏，全队体能储备远超同城对手！",
          tone: "good",
          effects: { relation: 7, locker: 4, boost: 2, trust: -3 },
        },
      ],
    },
  ];
  return pickOne(templates);
}

async function generateDynamicEvent(s, cfg) {
  if (cfg && cfg.enabled && cfg.apiKey) {
    try {
      const raw = await callOpenAICompat(
        cfg,
        [
          {
            role: "system",
            content: `你是《足球总监模拟器》的事件编剧。根据当前俱乐部实时局面，创作 1 个极具欧洲足坛权谋/转会/更衣室张力的游戏事件，严格返回 JSON，格式如下：
{"tag":"4字标签","title":"12字内标题","text":"80字内事件描述，只可点名当前存档中已有的人物","options":[{"label":"选项1","hint":"简短后果提示","outcome":"40字结果播报","tone":"good|warn|bad|neutral","effects":{"trust":0,"relation":0,"power":0,"locker":0,"cash":0,"ffp":0,"boost":0}}]}
要求：人物姓名沿用当前存档或角色设定中的游戏化称谓，不得编造现实球星、教练或经纪人的言论；options 固定 3 个，数值幅度克制（单属性绝对值 ≤ 12，cash 绝对值 ≤ 12），体现真实权衡。`,
          },
          { role: "user", content: stateSnapshotForLLM(s) },
        ],
        true,
      );
      const match = raw.match(/\{[\s\S]*\}/);
      const spec = JSON.parse(match ? match[0] : raw);
      const r = Engine.injectCustomEvent(s, spec);
      if (r.ok) return { ...r, viaLLM: true };
    } catch (e) {
      const fb = Engine.injectCustomEvent(s, buildOfflineDynamicEvent(s));
      return {
        ...fb,
        viaLLM: false,
        fallbackNote: `LLM 生成失败（${e.message}），已派发离线动态黑天鹅事件`,
      };
    }
  }
  const r = Engine.injectCustomEvent(s, buildOfflineDynamicEvent(s));
  return { ...r, viaLLM: false };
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
