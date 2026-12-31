/* ============================================================
 * 足球总监模拟器 v2.1：回旋镖球迷热评 / VIP 包厢快报 / 复古头版海报
 * - 纯本地模块化词库 + 纯前端 Canvas 导出，零外部依赖、非阻塞
 * ============================================================ */
const FAN_HANDLES = [
  "@北看台老炮",
  "@南门理性哥",
  "@凌晨三点看球",
  "@数据党小王",
  "@球场卖热狗",
  "@死忠二十年",
];

const FAN_MOOD_META = {
  fervent: { id: "fervent", label: "狂热死忠", home: 0.05, tagCls: "emerald", tip: "魔鬼主场 +5% · 赞助报价 +5%" },
  positive: { id: "positive", label: "高涨支持", home: 0.038, tagCls: "emerald", tip: "主场加成 +3.8%" },
  neutral: { id: "neutral", label: "观望挑剔", home: 0.03, tagCls: "royal", tip: "主场加成 +3%" },
  unhappy: { id: "unhappy", label: "失望不满", home: 0.01, tagCls: "amber", tip: "主场加成 +1% · 上座下滑" },
  hostile: { id: "hostile", label: "倒戈抗议", home: -0.008, tagCls: "rose", tip: "主场 −0.8% · 嘘声与董事会问责" },
};

function fanBand(support: number) {
  if (support >= 80) return FAN_MOOD_META.fervent;
  if (support >= 65) return FAN_MOOD_META.positive;
  if (support >= 45) return FAN_MOOD_META.neutral;
  if (support >= 25) return FAN_MOOD_META.unhappy;
  return FAN_MOOD_META.hostile;
}

// director.fans 是长期信任，短期热度随赛果衰减；旧档没有热度时只读信任。
function fanSupport(s) {
  const heat = s.career?.sim?.clubs[s.clubId]?.form?.heat ?? 0;
  return clamp((s.director?.fans ?? 60) + heat, 0, 100);
}

function isBelovedPlayer(p) {
  return (
    !!p &&
    (hasTrait(p, "自家青训") ||
      p.origin === "youth" ||
      p.role_promise === "绝对核心")
  );
}

function ensureAtmosphere(s) {
  if (!s) return;
  if (!Array.isArray(s.fanRoasts)) s.fanRoasts = [];
  if (!Array.isArray(s.fanFeed)) s.fanFeed = [];
  if (s.vipBoxReport === undefined) s.vipBoxReport = null;
  s.fanMood = fanMoodMeta(s).id;
}

function fanMoodMeta(s) {
  const base = fanBand(fanSupport(s));
  if (base.id === "hostile" && ownerArchetypeId(s) === "member_club") {
    return { ...base, tip: base.tip + " · 会员制信任额外 −2" };
  }
  return base;
}

// 只在跨档时记录支持度，单场情绪变化和经营动作共用同一口径。
function recordFanBandChange(s, previous, reason: string) {
  const current = fanMoodMeta(s);
  s.fanMood = current.id;
  if (previous.id !== current.id) {
    remember(s, reason + " · " + previous.label + " → " + current.label +
      " · 支持度 " + fanSupport(s), null, "球迷");
  }
  return current;
}

// 经营和治理使用原始支持度点数，和按档位变动的剧情效果分开。
function adjustFanSupport(s, delta: number, reason: string) {
  const previous = fanMoodMeta(s);
  s.director.fans = clamp((s.director.fans ?? 60) + delta, 0, 100);
  return recordFanBandChange(s, previous, reason);
}

function shiftFanMood(s, delta, reason) {
  ensureAtmosphere(s);
  const before = fanMoodMeta(s);
  if (/出售|送走|解约/.test(reason)) s.director.lastBelovedSale = worldTurn(s);
  if (!reason.includes("冠名")) {
    s.director.fans = clamp((s.director.fans ?? 60) + 10 * delta, 0, 100);
  }
  const meta = recordFanBandChange(s, before, reason);
  if (before.id === meta.id) return null;
  const why = reason ? `${reason}，` : "";
  pushFanComment(
    s,
    "@死忠二十年",
    `${why}看台风向转为「${meta.label}」！（${meta.tip}）`,
    delta > 0 ? "boomerang" : "dunk",
    meta.label,
  );
  return meta;
}

function pushFanComment(s, handle, text, kind, tag) {
  ensureAtmosphere(s);
  if (kind === "dunk" || kind === "boomerang" || kind === "roast") {
    remember(s, [tag, handle, text].filter(Boolean).join(" · "), null, "球迷");
  }
  s.fanFeed.unshift({
    season: s.season || 1,
    round: s.round || 1,
    handle,
    text,
    kind: kind || "normal", // normal | roast | boomerang | dunk
    tag: tag || "热评",
  });
  if (s.fanFeed.length > 18) s.fanFeed.length = 18;
}

function recordFanRoast(s, p, fee) {
  if (!s || !p || (Number(fee) || 0) < 12) return;
  ensureAtmosphere(s);
  const r = seasonRandom(s, `roast-${p.player_id}-${s.round}`);
  const handle = FAN_HANDLES[Math.floor(r() * FAN_HANDLES.length)];
  const msg = `€${round1(fee)}M 买了个 ${p.name}？别又是一份高薪摆设，年底看球说话！`;
  s.fanRoasts.push({
    pid: p.player_id,
    name: p.name,
    fee: round1(fee),
    handle,
    signedTurn: absTurn(s),
    resolved: false,
    verdict: null,
  });
  if (s.fanRoasts.length > 12) s.fanRoasts.splice(0, s.fanRoasts.length - 12);
  pushFanComment(s, handle, msg, "roast", "质疑");
}

/* ---------- 经营风格标签演化与长线经营里程碑 ---------- */
function clubIdentityTags(s) {
  const tags: { id: string; label: string; tone: string; desc: string }[] = [];
  const youthPromoted = (s.squad || []).filter((p) => p.origin === "youth").length;
  const u23Cnt = (s.squad || []).filter((p) => (p.age || 25) <= 23).length;
  const acLv = s.world?.level || 1;
  const wg = typeof wageOverInfo === "function" ? wageOverInfo(s) : { tier: 0 };
  const levers = typeof leversUsedCount === "function" ? leversUsedCount(s) : 0;
  const op = !s.scenario && typeof clubOperations === "function" ? clubOperations(s) : null;
  const stadLv = typeof facilityLevel === "function" ? facilityLevel(s, "stadium") : 0;
  const overseasInf = (op?.campaigns || []).reduce(
    (sum, c) => sum + (Number(c.influence) || 0),
    0,
  );
  const rep = typeof effectiveClubRep === "function" ? effectiveClubRep(s) : 6500;
  const target = s.board?.target_max_rank || 6;

  if (acLv >= 3 && (youthPromoted >= 2 || u23Cnt >= 6)) {
    tags.push({
      id: "youth_factory",
      label: "青训造血工厂",
      tone: "emerald",
      desc: "高阶青训与年轻化梯队带来更佳新星加盟意愿",
    });
  }
  if ((s.ffpMargin || 0) >= 12 && wg.tier === 0 && levers === 0) {
    tags.push({
      id: "prudent_finance",
      label: "财务稳健派",
      tone: "royal",
      desc: "FFP 与工资帽高度健康，董事会容忍度更稳健",
    });
  }
  if (stadLv >= 2 || overseasInf >= 18 || fanMoodMeta(s).id === "fervent") {
    tags.push({
      id: "commercial_empire",
      label: "商业帝国",
      tone: "amber",
      desc: "球场氛围或海外品牌强劲，带动商业与门票溢价",
    });
  }
  if (s.rank && s.rank <= Math.max(1, target - 2) && rep < 7800) {
    tags.push({
      id: "smart_underdog",
      label: "理性黑马",
      tone: "violet",
      desc: "以中游投入打出超额排名，深受球迷与媒体赞誉",
    });
  }
  if ((s.career?.titles || 0) >= 1 || (rep >= 8100 && s.rank && s.rank <= 2)) {
    tags.push({
      id: "giant_dynasty",
      label: "豪门王者",
      tone: "amber",
      desc: "具备顶级争冠底蕴与高声望球星号召力",
    });
  }
  if (!tags.length) {
    tags.push({
      id: "building_club",
      label: "蓄力成长期",
      tone: "",
      desc: "通过基建、青训、财务稳健或超额战绩塑造专属俱乐部标签",
    });
  }
  return tags.slice(0, 3);
}

function clubMilestonesProgress(s) {
  const hist = s.career?.director?.history || [];
  let profitStreak = 0;
  for (let i = hist.length - 1; i >= 0; i--) {
    if ((Number(hist[i].netSpend) || 0) >= 0) profitStreak++;
    else break;
  }
  const youthRoi = typeof youthRoiReport === "function" ? youthRoiReport(s) : { revenueM: 0 };
  const totalFacLv =
    typeof facilityLevel === "function"
      ? (["stadium", "training", "medical", "scout"] as const).reduce(
          (sum, k) => sum + facilityLevel(s, k),
          0,
        )
      : 0;
  const stadLv = typeof facilityLevel === "function" ? facilityLevel(s, "stadium") : 0;
  const titles = Number(s.career?.titles || 0);
  return [
    {
      id: "profit_3y",
      label: "连续 3 季转会正收益",
      current: profitStreak,
      target: 3,
      done: profitStreak >= 3,
      text: `${Math.min(profitStreak, 3)} / 3 季`,
    },
    {
      id: "youth_20m",
      label: "青训累计变现破 €20M",
      current: youthRoi.revenueM,
      target: 20,
      done: youthRoi.revenueM >= 20,
      text: `€${youthRoi.revenueM}M / €20M`,
    },
    {
      id: "infra_6",
      label: "俱乐部基建总等级达 6 级",
      current: totalFacLv,
      target: 6,
      done: totalFacLv >= 6,
      text: `${totalFacLv} / 6 级`,
    },
    {
      id: "stadium_max",
      label: "球场扩建至满级（35,000 座）",
      current: stadLv,
      target: 3,
      done: stadLv >= 3,
      text: `Lv.${stadLv} / 3`,
    },
    {
      id: "title_1",
      label: "带队捧起联赛冠军奖杯",
      current: titles,
      target: 1,
      done: titles >= 1,
      text: titles >= 1 ? `已夺 ${titles} 冠` : "0 / 1 冠",
    },
  ];
}

function tickBoomerangComments(s, lw) {
  ensureAtmosphere(s);
  if (!lw || !Array.isArray(lw.results) || !lw.results.length) return;
  const avg = lw.pts / lw.results.length;
  const curTurn = absTurn(s);
  const xiIds = new Set(selectBestXI(s).xi.map((p) => p.player_id));

  for (const roast of s.fanRoasts) {
    if (roast.resolved || curTurn - roast.signedTurn < 2) continue;
    const p = findPlayer(s, roast.pid);
    if (!p) {
      roast.resolved = true;
      continue;
    }
    const review = signingReview(s, p);
    const shining =
      review.profit >= 25 ||
      (avg >= 1.6 && (xiIds.has(p.player_id) || p.ability >= 80));
    const flopping = avg <= 0.9;
    if (shining) {
      roast.resolved = true;
      roast.verdict = "真香";
      pushFanComment(
        s,
        roast.handle,
        `给总监磕一个！当初我骂 €${roast.fee}M 签 ${roast.name} 太大声了，${review.goals} 球 ${review.assists} 助，${review.label}，真香！`,
        "boomerang",
        "回旋镖",
      );
      if (typeof recordCausalEcho === "function") {
        recordCausalEcho(s, {
          originSeason: Math.ceil((roast.signedTurn || 1) / 12),
          originRound: ((roast.signedTurn || 1) - 1) % 12 + 1,
          originLabel: `顶住质疑 €${roast.fee}M 签下 ${roast.name}`,
          outcomeTitle: `看台大型真香回旋镖`,
          impactText: `${roast.name} 贡献 ${review.goals} 球 ${review.assists} 助（${review.label}）`,
          tone: "good",
        });
      }
    } else if (flopping) {
      roast.resolved = true;
      roast.verdict = "补刀";
      pushFanComment(
        s,
        roast.handle,
        `我说啥来着？€${roast.fee}M 砸给 ${roast.name}，到现在还是踢得发懵……`,
        "dunk",
        "锐评",
      );
      if (typeof recordCausalEcho === "function") {
        recordCausalEcho(s, {
          originSeason: Math.ceil((roast.signedTurn || 1) / 12),
          originRound: ((roast.signedTurn || 1) - 1) % 12 + 1,
          originLabel: `€${roast.fee}M 重金引进 ${roast.name}`,
          outcomeTitle: `球迷补刀「水货质疑」发酵`,
          impactText: `球队战绩滑坡，高价引援成为北看台众矢之的`,
          tone: "bad",
        });
      }
    }
  }

  // 每赛段补充 1 条简洁风向热评
  const r = seasonRandom(s, `fan-${s.round}`);
  const handle = FAN_HANDLES[Math.floor(r() * FAN_HANDLES.length)];
  const star = pickBestStar(s);
  const line =
    avg >= 2.0
      ? `连战连捷暂列第 ${s.rank}！${star ? star.name + " 状态火热，" : ""}总监这波操作我给满分！`
      : avg <= 0.85
        ? `才拿 ${lw.pts} 分掉到第 ${s.rank}，再这么踢死忠看台就要举牌子了！`
        : lw.l > lw.w
          ? `${lw.w}胜${lw.d}平${lw.l}负起伏太大（暂列第 ${s.rank} 名），防线再不稳住要出大事！`
          : `${lw.w}胜${lw.d}平${lw.l}负暂列第 ${s.rank} 名，稳定压住节奏就是胜利。`;
  pushFanComment(
    s,
    handle,
    line,
    "normal",
    avg >= 2 ? "狂欢" : avg <= 0.85 ? "不满" : lw.l > lw.w ? "担忧" : "热议",
  );
}

// 同城对手用俱乐部 ID 匹配，升降级改名后不会沿用旧队的德比关系。
const derbyGroups = [
  ["eng_man_red", "club_679"],
  ["club_676", "club_649"],
  [
    "club_602",
    "club_728",
    "club_630",
    "club_617",
    "club_654",
    "club_735",
    "club_642",
  ],
  ["ita_mil_inter", "club_1099"],
  ["club_1100", "club_1140"],
  ["club_1139", "club_1174"],
  ["esp_mad_white", "club_1686", "club_1729", "club_1710"],
  ["club_1708", "club_1725"],
  ["club_1730", "club_1754"],
  ["club_1773", "club_1717"],
  ["club_947", "club_946"],
  ["fra_par_crown", "club_867"],
];

function leagueVipStage(s, opponent, table) {
  const rival = table.find((r) => r.name === opponent.name);
  if (!rival) return "";
  if (derbyGroups.some((g) => g.includes(s.clubId) && g.includes(rival.clubId)))
    return "同城德比";
  const team = table.find((r) => r.isPlayer);
  // 直接竞争对手交锋，双方距榜首或保级线最多两场胜差。
  if (table[0].pts - Math.min(team.pts, rival.pts) <= 6) return "争冠关键战";
  const line = table[safeLeagueRank(table.length) - 1].pts;
  if (Math.abs(team.pts - line) <= 6 && Math.abs(rival.pts - line) <= 6)
    return "保级六分战";
  return "";
}

function buildVipBoxReport(s, lw) {
  if (![10, 11].includes(s.round)) {
    s.vipBoxReport = null;
    return null;
  }
  // 优先选择本轮已结算的欧战淘汰赛，其次为德比与竞争对手交锋。
  const run = [s.cupRun, s.domesticCupRun].find((item) =>
    item?.nodes.some((n) => n.round === s.round && n.result));
  const cup = run?.nodes.find((n) => n.round === s.round && n.result);
  let best = cup;
  let stageLabel = cup ? run.name + cup.label : "";
  if (!cup && lw?.round === s.round) {
    for (const match of lw.results) {
      const stage =
        match.vipStage ??
        leagueVipStage(s, { name: match.opponent }, standings(s));
      if (!stage) continue;
      best = match;
      stageLabel = stage;
      if (stage === "同城德比") break;
    }
  }
  if (!best) {
    s.vipBoxReport = null;
    return null;
  }
  const scorer = best.scorers?.[0];
  const star = scorer && findPlayer(s, scorer.goal);
  const gk = best.lineup
    ?.map((id) => findPlayer(s, id))
    .find((p) => p?.position === "门将");
  const shootout = cup && best.gf === best.ga;
  const score = best.score || `${best.gf}-${best.ga}`;
  const arch = ownerArchetypeId(s);
  const bossLine =
    best.result === "W"
      ? {
          oil_tycoon: "石油老板挥手让侍者再开两瓶香槟，心情极佳。",
          smart_us: "美资代表在平板上默默调高了欧战分红预期。",
          member_club: "会员制老主席高举围巾，和全场一起高唱队歌。",
          impatient_family: "家族老板笑着拍了拍你的肩膀：“就该这么踢！”",
        }[arch]
      : best.result === "L"
        ? {
            oil_tycoon: "石油老板默默合上了香槟单，转身不再看你。",
            smart_us: "美资代表眉头紧锁，反复翻看本季工资表。",
            member_club: "老主席盯着看台上的横幅，轻轻叹了口气。",
            impatient_family: "家族老板猛地把酒杯磕在桌上，脸色铁青。",
          }[arch]
        : {
            oil_tycoon: "老板敲着扶手嘟囔：“平局可拿不了冠军。”",
            smart_us: "美资代表点头：“客场拿 1 分，ROI 还能接受。”",
            member_club: "老主席鼓掌安慰球员：“拼尽全力就够了。”",
            impatient_family: "家族老板撇嘴：“下场必须给我赢回来。”",
          }[arch];

  const moments = [
    `第 19' · ${gk ? gk.name : "门将"} 飞身扑出对手近距离低射，包厢一阵惊呼。`,
    best.gf > 0
      ? `第 63' · ${star ? star.name : "锋线核心"} 禁区冷静推射破门，看台欢声雷动！`
      : best.ga > 0
        ? "第 68' · 防线漏人丢球，教练急忙调整阵型。"
        : "第 71' · 双方中场肉搏焦灼，比分仍是 0-0。",
    shootout
      ? `第 120' · 常规比赛和加时战平，点球大战决出胜负：${score}。`
      : `第 90+2' · 终场哨响，${score} ${{ W: "获胜", L: "告负", D: "握手言和" }[best.result]}。`,
  ];
  s.vipBoxReport = {
    season: s.season,
    round: s.round,
    stageLabel,
    matchLabel: `${cup ? stageLabel : "R" + best.round + (best.home ? " 主场" : " 客场")} vs ${best.opponent}（${score}）`,
    result: best.result,
    moments,
    bossLine,
  };
  return s.vipBoxReport;
}

function tickAtmosphereAfterMatch(s, lw) {
  tickBoomerangComments(s, lw);
  buildVipBoxReport(s, lw);
}

function buildPosterLines(s) {
  const a = s.audit || {
    season: s.season,
    finalRank: s.rank || "—",
    grade: "—",
    met: false,
    netSpend: 0,
    reputation: (s.career && s.career.reputation) || 60,
    boardComment: "赛季圆满落幕。",
  };
  // 终审生成一次排版内容，后续估值、转会和热评变化不重写头版。
  if (a.poster) return a.poster;
  const year = s.career.director.history
    .slice()
    .reverse()
    .find((h) => h.season === s.season && h.club === s.clubName);
  const topFan = year
    ? year.fan
    : s.fanFeed?.find((f) => f.season === s.season);
  const cup = year?.cupSummary || "无杯赛记录";
  const signLine = year?.best
    ? `年度神签 ${year.best.name} · ROI €${year.best.profit}M`
    : "本季稳守原班阵容";
  const rep = Math.round(
    a.reputation || (s.career && s.career.reputation) || 60,
  );
  const nickname =
    a.finalRank === 1
      ? "冠军掌舵人"
      : s.career &&
          s.career.achievements &&
          s.career.achievements.includes("钓鱼大师")
        ? "谍战清道夫"
        : a.netSpend >= 20
          ? "黑店操盘手"
          : rep >= 80
            ? "欧洲名宿总监"
            : "冷峻经理人";
  return {
    masthead: "欧洲足球报 · 年度特刊",
    issue: `第 ${a.season} 季 · ${s.clubName} · 评级 ${a.grade}`,
    headline:
      a.finalRank === 1
        ? `${s.clubName} 加冕联赛之王！`
        : a.met
          ? `${s.clubName} 第 ${a.finalRank} 名圆满达标`
          : `${s.clubName} 第 ${a.finalRank} 名惊险收官`,
    subline: `${signLine} ｜ ${cup}`,
    metrics: [
      `最终排名：第 ${a.finalRank} 名`,
      `转会净收支：${a.netSpend >= 0 ? "+" : "−"}€${Math.abs(round1(a.netSpend || 0))}M`,
      `总监声望：${rep}（${nickname}）`,
      `老板原型：${ownerArchetype(s).name}`,
    ],
    quoteTitle: year?.moment ? "名场面 · " + year.moment : "董事会年度评语",
    quote: String(a.boardComment || "年度审计完成。").slice(0, 96),
    fanTitle: topFan ? `论坛热评 Top1 · ${topFan.handle}` : "论坛风向",
    fanText: topFan ? topFan.text.slice(0, 68) : "下赛季继续冲击更高目标！",
    fileName: `europe-football-S${a.season}-${s.clubId}.png`,
  };
}

function wrapCanvasText(ctx, text, x, y, maxW, lineH, maxLines) {
  let line = "";
  let cy = y;
  let lines = 0;
  for (const ch of String(text || "")) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxW && line) {
      if (lines === maxLines - 1) {
        let ell = line;
        while (ell.length > 1 && ctx.measureText(ell + "…").width > maxW)
          ell = ell.slice(0, -1);
        ctx.fillText(ell + "…", x, cy);
        return cy + lineH;
      }
      ctx.fillText(line, x, cy);
      line = ch;
      cy += lineH;
      lines++;
    } else {
      line = test;
    }
  }
  if (line && lines < maxLines) ctx.fillText(line, x, cy);
  return cy + lineH;
}

function exportNewspaperPoster(s, outputCanvas?: any) {
  if (!outputCanvas && typeof document === "undefined")
    return { ok: false, message: "当前环境不支持画布导出。" };
  const canvas = outputCanvas || document.createElement("canvas");
  if (!canvas || !canvas.getContext)
    return { ok: false, message: "浏览器不支持海报生成。" };
  const ctx = canvas.getContext("2d");
  if (!ctx) return { ok: false, message: "无法初始化画布。" };
  const d = buildPosterLines(s);
  canvas.width = 720;
  canvas.height = 1000;

  // 暖砂复古报纸底色与森绿报头
  ctx.fillStyle = "#F4F1EA";
  ctx.fillRect(0, 0, 720, 1000);
  ctx.strokeStyle = "#2D4C41";
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, 680, 960);
  ctx.fillStyle = "#2D4C41";
  ctx.fillRect(36, 36, 648, 122);

  ctx.fillStyle = "#FCFAF6";
  ctx.textAlign = "center";
  ctx.font = "bold 46px serif";
  ctx.fillText(d.masthead, 360, 102);
  ctx.font = "20px sans-serif";
  ctx.fillText(d.issue, 360, 140);

  ctx.textAlign = "left";
  ctx.fillStyle = "#1E2D27";
  ctx.font = "bold 40px serif";
  wrapCanvasText(ctx, d.headline, 48, 224, 624, 52, 2);

  ctx.fillStyle = "#5B6B64";
  ctx.font = "22px sans-serif";
  wrapCanvasText(ctx, d.subline, 48, 322, 624, 34, 2);

  ctx.strokeStyle = "#CFC6B4";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(48, 392);
  ctx.lineTo(672, 392);
  ctx.stroke();

  // 核心指标卡
  ctx.fillStyle = "#FCFAF6";
  ctx.fillRect(48, 416, 624, 152);
  ctx.strokeStyle = "#2D4C41";
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 416, 624, 152);
  ctx.fillStyle = "#1E2D27";
  ctx.font = "bold 23px sans-serif";
  d.metrics.forEach((m, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    ctx.fillText(m, 72 + col * 304, 472 + row * 62);
  });

  // 董事会评语
  ctx.fillStyle = "#2D4C41";
  ctx.font = "bold 24px serif";
  ctx.fillText(d.quoteTitle, 48, 624, 624);
  ctx.fillStyle = "#2C3A34";
  ctx.font = "22px sans-serif";
  wrapCanvasText(ctx, `“${d.quote}”`, 48, 666, 624, 36, 4);

  // 球迷热评
  ctx.fillStyle = "#ECE6D9";
  ctx.fillRect(48, 804, 624, 118);
  ctx.fillStyle = "#2D4C41";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText(d.fanTitle, 68, 840);
  ctx.fillStyle = "#3A4943";
  ctx.font = "21px sans-serif";
  wrapCanvasText(ctx, d.fanText, 68, 876, 584, 32, 2);

  ctx.textAlign = "center";
  ctx.fillStyle = "#7D7565";
  ctx.font = "16px sans-serif";
  ctx.fillText("《足球总监模拟器》 · 纯本地复古Canvas头版纪念", 360, 956);

  if (outputCanvas) return { ok: true, message: "头版已生成" };
  const link = document.createElement("a");
  link.download = d.fileName;
  link.href = canvas.toDataURL("image/png");
  link.click();
  return { ok: true, message: `已导出头版海报 ${d.fileName}` };
}

function exportHighlightPoster(s, momentId?: string, outputCanvas?: any) {
  if (!outputCanvas && typeof document === "undefined")
    return { ok: false, message: "当前环境不支持画布导出。" };
  const canvas = outputCanvas || document.createElement("canvas");
  if (!canvas || !canvas.getContext)
    return { ok: false, message: "浏览器不支持海报生成。" };
  const ctx = canvas.getContext("2d");
  if (!ctx) return { ok: false, message: "无法初始化画布。" };

  const moments = typeof listHighlightMoments === "function" ? listHighlightMoments(s) : [];
  const m =
    (momentId && moments.find((x) => x.id === momentId)) || moments[0];
  if (!m) return { ok: false, message: "暂无可导出的名场面。" };

  const palette = {
    emerald: { header: "#2D4C41", accent: "#3A6B55", stamp: "HERE WE GO" },
    rose: { header: "#7C2D36", accent: "#AB5A5A", stamp: "BREAKING" },
    amber: { header: "#7A521E", accent: "#9D6B2D", stamp: "HOT DEAL" },
    navy: { header: "#25364A", accent: "#3E6B6E", stamp: "OFFICIAL" },
  }[m.tone || "navy"];

  canvas.width = 720;
  canvas.height = 960;

  ctx.fillStyle = "#F4F1EA";
  ctx.fillRect(0, 0, 720, 960);
  ctx.strokeStyle = palette.header;
  ctx.lineWidth = 6;
  ctx.strokeRect(20, 20, 680, 920);
  ctx.fillStyle = palette.header;
  ctx.fillRect(36, 36, 648, 120);

  ctx.fillStyle = "#FCFAF6";
  ctx.textAlign = "center";
  ctx.font = "bold 40px serif";
  ctx.fillText(m.kicker || "欧洲足球报 · 名场面特刊", 360, 96);
  ctx.font = "19px sans-serif";
  ctx.fillText(`第 ${m.season} 季 T${String(m.round).padStart(2, "0")} · ${s.clubName} · ${s.league}`, 360, 134);

  // 右上复古印章
  ctx.save();
  ctx.translate(585, 222);
  ctx.rotate(-0.14);
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 3;
  ctx.strokeRect(-86, -24, 172, 48);
  ctx.fillStyle = palette.accent;
  ctx.font = "bold 20px sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(palette.stamp, 0, 7);
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = "#1E2D27";
  ctx.font = "bold 38px serif";
  wrapCanvasText(ctx, m.headline, 48, 222, 450, 48, 2);

  ctx.fillStyle = "#5B6B64";
  ctx.font = "21px sans-serif";
  wrapCanvasText(ctx, m.subline, 48, 326, 624, 32, 2);

  ctx.strokeStyle = "#CFC6B4";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(48, 388);
  ctx.lineTo(672, 388);
  ctx.stroke();

  ctx.fillStyle = "#FCFAF6";
  ctx.fillRect(48, 412, 624, 146);
  ctx.strokeStyle = palette.header;
  ctx.lineWidth = 2;
  ctx.strokeRect(48, 412, 624, 146);
  ctx.fillStyle = "#1E2D27";
  ctx.font = "bold 22px sans-serif";
  (m.metrics || []).slice(0, 4).forEach((line, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    ctx.fillText(line, 70 + col * 304, 466 + row * 58);
  });

  ctx.fillStyle = palette.header;
  ctx.font = "bold 23px serif";
  ctx.fillText("现场纪实", 48, 610);
  ctx.fillStyle = "#2C3A34";
  ctx.font = "21px sans-serif";
  wrapCanvasText(ctx, `“${m.quote}”`, 48, 650, 624, 34, 3);

  ctx.fillStyle = "#ECE6D9";
  ctx.fillRect(48, 774, 624, 108);
  ctx.fillStyle = palette.header;
  ctx.font = "bold 19px sans-serif";
  ctx.fillText("北看台热评", 68, 808);
  ctx.fillStyle = "#3A4943";
  ctx.font = "20px sans-serif";
  wrapCanvasText(ctx, m.fanQuote, 68, 842, 584, 30, 2);

  ctx.textAlign = "center";
  ctx.fillStyle = "#7D7565";
  ctx.font = "15px sans-serif";
  ctx.fillText("《足球总监模拟器》 · 名场面一键纪念海报", 360, 916);

  const dataUrl = canvas.toDataURL("image/png");
  if (outputCanvas) return { ok: true, dataUrl, moment: m, message: "名场面海报已生成" };
  const fileName = `director-highlight-S${m.season}T${m.round}-${m.kind}.png`;
  const link = document.createElement("a");
  link.download = fileName;
  link.href = dataUrl;
  link.click();
  return { ok: true, dataUrl, moment: m, message: `已导出名场面海报 ${fileName}` };
}
