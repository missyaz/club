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

const FAN_MOOD_ORDER = ["hostile", "neutral", "fervent"];
const FAN_MOOD_META = {
  fervent: {
    id: "fervent",
    label: "狂热支持",
    tagCls: "emerald",
    tip: "魔鬼主场（主场加成 5%）· 赞助报价 +5%",
  },
  neutral: {
    id: "neutral",
    label: "观望挑剔",
    tagCls: "royal",
    tip: "常规主场（主场加成 3%）",
  },
  hostile: {
    id: "hostile",
    label: "倒戈施压",
    tagCls: "rose",
    tip: "主场优势归零 · 会员制额外弹劾压力（信任 −2）",
  },
};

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
  if (!FAN_MOOD_ORDER.includes(s.fanMood)) s.fanMood = "neutral";
}

function fanMoodMeta(s) {
  const id = s && FAN_MOOD_ORDER.includes(s.fanMood) ? s.fanMood : "neutral";
  return FAN_MOOD_META[id];
}

function shiftFanMood(s, delta, reason) {
  ensureAtmosphere(s);
  const curIdx = FAN_MOOD_ORDER.indexOf(s.fanMood);
  const nextIdx = clamp(curIdx + (Number(delta) || 0), 0, FAN_MOOD_ORDER.length - 1);
  if (nextIdx === curIdx) return null;
  s.fanMood = FAN_MOOD_ORDER[nextIdx];
  const meta = FAN_MOOD_META[s.fanMood];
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
    const shining = avg >= 1.6 && (xiIds.has(p.player_id) || p.ability >= 80);
    const flopping = avg <= 0.9;
    if (shining) {
      roast.resolved = true;
      roast.verdict = "真香";
      pushFanComment(
        s,
        roast.handle,
        `给总监磕一个！当初我骂 €${roast.fee}M 签 ${roast.name} 太大声了，现在真香！`,
        "boomerang",
        "回旋镖",
      );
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
        ? `才拿 ${lw.pts} 分掉到第 ${s.rank}，再这么踢北看台就要举牌子了！`
        : `${lw.w}胜${lw.d}平${lw.l}负第 ${s.rank} 名，稳定压住节奏就是胜利。`;
  pushFanComment(s, handle, line, "normal", avg >= 2 ? "狂欢" : avg <= 0.85 ? "不满" : "热议");
}

function buildVipBoxReport(s, lw) {
  if (![10, 11].includes(s.round) || !lw || !lw.results || !lw.results.length) {
    s.vipBoxReport = null;
    return null;
  }
  const best = lw.results
    .slice()
    .sort((a, b) => Math.abs(b.gf - b.ga) - Math.abs(a.gf - a.ga) || b.gf + b.ga - (a.gf + a.ga))[0];
  const xi = selectBestXI(s).xi;
  const star = xi[xi.length - 1] || pickBestStar(s);
  const gk = xi[0] || star;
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
    best.result === "W"
      ? `第 63' · ${star ? star.name : "锋线核心"} 禁区冷静推射破门，客场球迷鸦雀无声！`
      : best.result === "L"
        ? `第 68' · 防线漏人丢球，${star ? star.name : "核心"} 摊手回望教练席。`
        : `第 71' · 双方中场肉搏焦灼，比分咬在 ${best.gf}-${best.ga}。`,
    best.result === "W"
      ? `第 89' · 终场哨响锁定 ${best.gf}-${best.ga} 胜局，贵宾席爆发出欢呼！`
      : best.result === "L"
        ? `第 90+2' · 绝平单刀擦柱偏出，最终遗憾 ${best.gf}-${best.ga} 告负。`
        : `第 88' · 压哨角球险些绝杀，惊险带走 ${best.gf}-${best.ga} 平局。`,
  ];
  const stageLabel = s.round === 11 ? "收官生死战" : "争冠/保级冲刺战";
  s.vipBoxReport = {
    season: s.season,
    round: s.round,
    stageLabel,
    matchLabel: `R${best.round} ${best.home ? "主" : "客"}场 vs ${best.opponent}（${best.gf}-${best.ga}）`,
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
  const topFan =
    (s.fanFeed || []).find((f) => f.kind === "boomerang") ||
    (s.fanFeed || [])[0] ||
    null;
  const cup = s.cupRun
    ? `${s.cupRun.name}${s.cupRun.won ? "夺冠" : s.cupRun.eliminated ? "出局" : "在战"}（+€${s.cupRun.earnedM}M）`
    : "无杯赛记录";
  const signLine = s.lastSigning
    ? `焦点引援：${s.lastSigning.name}（€${s.lastSigning.fee}M）`
    : "本季稳守原班阵容";
  const rep = Math.round(a.reputation || (s.career && s.career.reputation) || 60);
  const nickname =
    a.finalRank === 1
      ? "冠军掌舵人"
      : (s.career && s.career.achievements && s.career.achievements.includes("钓鱼大师"))
        ? "谍战清道夫"
        : a.netSpend >= 20
          ? "黑店操盘手"
          : rep >= 80
            ? "欧洲名宿总监"
            : "冷峻经理人";
  return {
    masthead: "欧洲足球报 · 年度特刊",
    issue: `第 ${a.season} 季 · ${s.clubName} · 评级 ${a.grade}`,
    headline: a.finalRank === 1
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
    quoteTitle: "董事会年度评语",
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

function exportNewspaperPoster(s) {
  if (typeof document === "undefined") return { ok: false, message: "当前环境不支持画布导出。" };
  const canvas = document.createElement("canvas");
  if (!canvas || !canvas.getContext) return { ok: false, message: "浏览器不支持海报生成。" };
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
  ctx.fillText(d.quoteTitle, 48, 624);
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

  const link = document.createElement("a");
  link.download = d.fileName;
  link.href = canvas.toDataURL("image/png");
  link.click();
  return { ok: true, message: `已导出头版海报 ${d.fileName}` };
}
