// 网页只控制播放位置。重播使用临时游标，永远不会把终场存档退回比赛中。
let broadcastReview: { owner: any; view: MatchBroadcast; finished: boolean } | null = null;
let matchFrame = 0;
let resetMatchFrameTime: () => void;
const modeNames = { focus: "焦点战提醒", all: "全部直播", skip: "快速跳过" };
// 默认始终展示 2D 球场，仅在用户主动关闭时切换为精简文字版（避免系统“减少动画”直接隐藏球场）。
function reduceBroadcastMotion() {
  return App.pref.reducedMotion === true;
}

function broadcastSettings() {
  return `<div class="tv-settings">
    <strong>比赛演播</strong>
    <div>${Object.entries(modeNames).map(([key, label]) =>
      `<button data-act="tv-mode" data-value="${key}" aria-pressed="${App.pref.broadcast === key}">${label}</button>`).join("")}</div>
    <button data-act="tv-motion" aria-pressed="${!reduceBroadcastMotion()}">2D 球场演播 · ${reduceBroadcastMotion() ? "关（精简文字版）" : "开"}</button>
  </div>`;
}

function broadcastBlockReason(s): string {
  if (s.liveMatch) return "当前有未完成的比赛直播";
  const midHearing = Engine.activeHearing(s);
  if (midHearing?.mode === "impeach") return "需先完成紧急董事会弹劾听证会";
  if (s.inboxEvents?.length > 0) return `还有 ${s.inboxEvents.length} 条待办决策未拍板`;
  if (s.negotiation || s.listing) return "需先结束当前转会或合同谈判";
  if (!s.coach && s.round !== 1) return "帅位空缺，需先任命主帅";
  return "";
}

function broadcastHub(s) {
  const available = s.round >= 4 && s.round < 11 && !s.gameOver;
  const replays: MatchTimeline[] = s.director.replays ?? [];
  if (!available && !replays.length) return "";
  const curMode: ViewingMode = App.pref.broadcast || "focus";
  const blockReason = available ? broadcastBlockReason(s) : "";
  const goLabel = curMode === "all"
    ? "▶ 逐场观赛并推进本赛段"
    : curMode === "skip"
      ? "» 快速跳过本赛段"
      : "▶ 推进本赛段（焦点战提醒）";
  const goAct = curMode === "all" ? "tv-all" : curMode === "skip" ? "tv-fast" : "tv-go";
  return `<section class="card tv-hub">
    <div class="card-kicker"><strong>比赛中心</strong><span class="tag emerald">默认观赛模式</span></div>
    <div class="tv-mode-tabs" role="group" aria-label="默认观赛模式">
      ${Object.entries(modeNames).map(([key, label]) =>
        `<button type="button" data-act="tv-mode" data-value="${key}" aria-pressed="${curMode === key}">${label}</button>`).join("")}
    </div>
    ${available ? (blockReason
      ? `<p class="tv-block-hint">当前暂不可开赛：${esc(blockReason)}（处理下方待办后按「${modeNames[curMode]}」推进）</p>`
      : `<div class="tv-launch"><button type="button" data-act="${goAct}" class="mini-btn tv-launch-btn tv-go-btn">${goLabel}</button></div>`) : ""}
    ${replays.length ? `<details data-fold="broadcast-replays"><summary>最近赛段回放 · ${replays.length} 场</summary>
      ${replays.map((t, i) => `<button class="tv-result" data-act="tv-review" data-index="${i}">
        <small>${esc(t.label)}</small><span>${esc(t.teams[0].name)} <b>${t.ftState.score.join("–")}</b> ${esc(t.teams[1].name)}
        ${t.ftState.penaltyWinner ? " · 点球胜者 " + esc(historyName(t.ftState.penaltyWinner)) : ""}</span>回放</button>`).join("")}
    </details>` : ""}
  </section>`;
}

function currentBroadcast(s): MatchBroadcast {
  return broadcastReview?.owner === s ? broadcastReview.view : s.liveMatch;
}

function tvControls(live: MatchBroadcast) {
  const intro = live.phase === "idle";
  const done = live.phase === "settled";
  const interval = live.phase === "halftime";
  if (intro) return `<div class="tv-controls">
    <button class="tv-main" data-act="tv-play">▶ 实时观赛</button>
    <button data-act="tv-skip">快速跳过</button>
    <button data-act="tv-skip-day">跳过本赛段</button>
  </div>`;
  if (done) return `<div class="tv-controls">
    <button class="tv-main" data-act="tv-exit">${App.state.liveMatch ? "下一场 →" : "返回工作台"}</button>
    <button data-act="tv-repeat">↻ 重播</button>
  </div>`;
  return `<div class="tv-controls">
    ${interval ? "" : `<button class="tv-main" data-act="tv-pause">${live.paused ? "▶ 继续" : "Ⅱ 暂停"}</button>
    <div class="tv-speeds">
      ${[1, 2, 4].map(speed =>
        `<button data-act="tv-speed" data-value="${speed}" aria-pressed="${speed === live.speed}">${pitchSpeed(live, speed)}×</button>`).join("")}
      <button data-act="tv-slow" aria-pressed="${!!live.slow}" title="以当前倍速的一半播放">慢放</button>
    </div>`}
    <button data-act="tv-skip">直达终场 →</button>
  </div>`;
}

// 每场只读结算瞬间留下的摘要，跨季重播时不查询当前账户或重算票价。
function broadcastSummary(t: MatchTimeline) {
  const { settlement, score, penaltyWinner, highlights } = t.ftState;
  const ours = t.teams[t.managed];
  const rival = t.teams[1 - t.managed];
  const margin = score[t.managed] - score[1 - t.managed];
  const kicks = t.shootout && shootoutBoard(t, t.shootout.length - 1);
  const shootoutScore = kicks && (t.managed ? kicks.score.split("–").reverse().join("–") : kicks.score);
  const decision = shootoutScore ? "点球 " + shootoutScore + " " : "点球";
  const result = penaltyWinner ? decision + (penaltyWinner === ours.id ? "胜" : "负")
    : margin > 0 ? "战胜" : margin === 0 ? "战平" : "不敌";
  const { income, detail } = ticketSummary(t);
  const form = settlement?.streak;
  const streak = form > 1 ? form + " 连胜" : form < -1 ? -form + " 连败" : "";
  const trend = settlement ? [fanBand(settlement.support).label, streak].filter(Boolean).join(" · ") : "";
  const mainEvent = highlights.find(line => /绝杀|点球大战/.test(line)) ?? highlights.at(-1);
  const ratings = t.ftState.players ? t.teams.map((team, side) => `
    <details class="tv-ratings">
      <summary>${esc(team.name)} · 球员评分</summary>
      <div>${broadcastPlayerLines(t, side).map(line => `<p>${esc(line)}</p>`).join("")}</div>
    </details>`).join("") : "";
  return `<section class="tv-summary" id="tv-summary" aria-label="终场结算">
    <h3>终场 · ${esc(ours.name)} ${score[t.managed]}–${score[1 - t.managed]} ${result} ${esc(rival.name)}
      <small>${settlement ? "已写入长期记忆" : "历史回放"}</small>
    </h3>
    <div class="tv-receipt">
      <div><span>门票确认 · FFP</span><b>${income}</b><small>${detail}</small></div>
      <div><span>球迷支持度</span>
        <b>${settlement ? ours.support + " → " + settlement.support : "未留存"}</b>
        <small>${trend}</small>
      </div>
      <div><span>比赛记忆</span>
        <b>${settlement ? "中场 · " + esc(settlement.decision) : "本场回顾"}</b>
        <small>${esc(mainEvent || "双方均未破门")}</small>
      </div>
    </div>
    ${ratings}
  </section>`;
}

const tvEventLabels: Partial<Record<MatchEventKind, string>> = {
  goal: "进球", red: "红牌", yellow: "黄牌", sub: "换人", injury: "伤退", penalties: "点球大战",
  var_check: "VAR", freekick: "任意球", throwin: "界外球", claim: "出击", aerial: "争顶",
  clash: "冲突", handball: "手球", mistake: "失误",
};

// 仅为已经发生的关键事件落点，同一分钟的多次换人共享一个节点。
function matchProgress(root: HTMLElement, t: MatchTimeline, minute: number) {
  const track = root.querySelector<HTMLElement>("#tv-progress");
  const added = root.querySelector<HTMLElement>("#tv-added");
  // 进入加时才把常规补时合并到主轴尾部，为加时单独开一条进度。旧回放继续分列常规时间与补时。
  const split = t.extra?.regulationEnd ?? 90;
  const regularPercent = (m: number) => Math.min(m, split) * 100 / split + "%";
  const addedPercent = (m: number) => m <= split ? "0%" : (m - split) * 100 / (t.end - split) + "%";
  track.style.setProperty("--played", regularPercent(minute));
  added.style.setProperty("--played", addedPercent(minute));
  track.setAttribute("aria-label", "当前进度 " + minuteLabel(minute, t.firstAdded, t.extra));
  added.setAttribute("aria-label", t.extra ? "加时赛" : "伤停补时");
  root.querySelector(".tv-ticks:last-child").textContent = t.extra ? "加时赛" : "补时";
  root.querySelector(".tv-ticks span:last-child").textContent = t.extra ? minuteLabel(split) : "90′";
  const markers = new Map<number, MatchEvent[]>();
  for (const event of t.events) {
    if (event.minute > minute) break;
    if (!tvEventLabels[event.kind] && !(event.kind === "save" && event.text.includes("神扑"))) continue;
    const at = event.minute;
    if (!markers.has(at)) markers.set(at, []);
    markers.get(at).push(event);
  }
  const regularPins: string[] = [];
  const addedPins: string[] = [];
  for (const [at, group] of markers) {
    const main = group.find(e => e.kind === "goal" || e.kind === "red") ?? group[0];
    const title = group.map(e => minuteLabel(e.minute, e.added, t.extra) + " " + e.text).join(" · ");
    const pins = at > split ? addedPins : regularPins;
    const left = at > split ? addedPercent(at) : regularPercent(at);
    pins.push(`<i class="tv-pin tv-${main.kind} tv-side-${main.side}" style="left:${left}"
      title="${esc(title)}" role="img" aria-label="${esc(title)}"></i>`);
  }
  track.innerHTML = regularPins.join("");
  added.innerHTML = addedPins.join("");
}

function renderBroadcast(s, live: MatchBroadcast) {
  const t = live.timeline;
  // 旧版挂载时会自动写入 highlights。仅保留明确选择的快看和速览，其他比赛从全场恒速开始。
  const density = App.pref.broadcastDensity;
  if (!live.density || (live.density === "highlights" && density !== "highlights")) {
    live.density = density === "highlights" || density === "clips" ? density : "full";
  }
  const review = broadcastReview?.owner === s;
  const half = live.phase === "halftime";
  const done = live.phase === "settled";
  const motion = !reduceBroadcastMotion();
  const ticket = done && t.ftState.settlement?.ticket;
  const neutral = t.ftState.gate.venue === "neutral";
  const team = (side: number) => {
    const club = t.teams[side];
    const position = neutral ? "中立场" : side ? "客场" : "主场";
    return `<div class="tv-team tv-side-${side}">
      <span class="tv-badge">${renderClubCrest(club.id, "sm", club.name)}</span>
      <div><strong>${esc(club.name)}</strong>
        <small>${position} · ${esc(club.tactic || "均衡")}</small>
      </div>
    </div>`;
  };
  const legend = t.teams.map((club, side) =>
    `<span class="tv-side-${side}"><i></i>${esc(club.name)} ${esc(club.formation ?? "")}</span>`
  ).join("");
  return `<main class="tv-stage" id="match-studio" aria-label="比赛演播室">
    <article class="tv-shell card">
      <header class="tv-board">
        <div class="tv-heading">
          <b><i></i>${esc(t.competition)} · ${esc(t.label)}${t.focus ? " · " + esc(t.focus) : ""}</b>
          <span class="tv-context">${review && !broadcastReview.finished ? "赛事回放" : "总监包厢"}</span>
          <span class="tv-context" id="tv-crowd"></span>
          ${ticket ? `<span class="tv-context">到场 ${ticket.attendance.toLocaleString("zh-CN")} 人</span>` : ""}
          <span id="tv-clock"></span>
        </div>
        <div class="tv-scoreline">
          ${team(0)}
          <div class="tv-centre">
            <div id="tv-score"></div>
            <strong id="tv-shootout"></strong>
            <small id="tv-xg"></small>
          </div>
          ${team(1)}
        </div>
        <div class="tv-timeline">
          <div id="tv-progress" class="tv-track" role="group"></div>
          <div id="tv-added" class="tv-track" role="group" aria-label="伤停补时"></div>
          <div class="tv-ticks"><span>0′</span><span>15′</span><span>45′ 中场</span><span>75′</span><span>90′</span></div>
          <div class="tv-ticks">补时</div>
        </div>
      </header>
      <div class="tv-toolbar">
        ${tvControls(live)}
        ${!done && t.steps?.length ? `<button data-act="tv-density"
          title="恒速播放，切换至${densityNames[nextDensity[live.density]]}">${pitchModeLabel(live)} ↻</button>` : ""}
        ${motion && t.steps?.length ? `<button data-act="tv-analysis" aria-pressed="${!!live.analysis}"
          title="显示比赛分析轨迹">轨迹</button>` : ""}
        <button data-act="tv-motion" aria-pressed="${motion}">2D 球场<span class="tv-option-state"> · ${motion ? "开" : "关"}</span></button>
        ${!review && !t.htChoice && !half ? `<button data-act="tv-stop" aria-pressed="${live.stopAtHalf}">中场暂停<span class="tv-option-state"> · ${live.stopAtHalf ? "开" : "关"}</span></button>` : ""}
        ${review && !done ? '<button data-act="tv-exit">退出回放</button>' : ""}
        ${!review && live.phase !== "idle" ? '<button data-act="tv-leave">存档离开</button>' : ""}
      </div>
      ${done ? broadcastSummary(t) : ""}
      <div class="tv-layout${motion ? "" : " tv-compact"}">
        <div class="tv-field">
          ${motion ? `<div class="tv-grass">
            <canvas id="tv-pitch" aria-label="俯视球场与实时传球"></canvas>
            <div class="tv-legend">${legend}<small>体能预警 · 琥珀 &lt;74% / 红 &lt;55%</small></div>
          </div>` : ""}
          <div class="tv-call" id="tv-call" aria-live="polite"></div>
          <div id="tv-opinion" aria-live="polite"></div>
          <section class="tv-attack">
            <div class="tv-meter"><strong>攻势动量</strong>
              <span>上 · ${esc(t.teams[0].name)}　下 · ${esc(t.teams[1].name)}</span></div>
            <div class="tv-momentum" id="tv-momentum"></div>
          </section>
        </div>
        <aside class="tv-rail${half ? " tv-rail-half" : ""}">
          ${half ? intervalPanel(s, t) : ""}
          <section class="tv-panel card"><h3>实时数据</h3><div id="tv-stats"></div></section>
          <section class="tv-panel card tv-scroll"><h3>比赛进程</h3><div id="tv-log"></div></section>
        </aside>
      </div>
    </article>
  </main>`;
}

function intervalPanel(s, t: MatchTimeline) {
  const warnings = t.htState.warnings;
  const choices = [
    ["bonus", "承诺赢球奖", "赢球后支付 €1M"],
    ["protect", "提醒保护疲劳球员", "主帅态度 · " + t.willingness.label],
    ["pr", "公关吹风", "缓和看台不满"],
    ["quiet", "信任主帅", "照常轮换 · 关系微升"],
  ];
  return `<section class="tv-panel card tv-interval"><h3>45′ 中场包厢 · 0 AP · 选一项</h3>
    <p>${esc(warnings.length ? "体能告急 · " + warnings.join("、") : "暂无体能预警")}</p>
    <div>${choices.map(([id, label, description]) => {
      const blocked = id === "bonus" && usableCash(s) < 1;
      return `<button data-act="tv-choose" data-value="${id}" ${blocked ? "disabled" : ""}>
        ${label}<small>${blocked ? "可用现金不足 €1M" : description}</small></button>`;
    }).join("")}</div></section>`;
}

function paintMatchMinute(root: HTMLElement, live: MatchBroadcast, previous?: string) {
  const { t, minute: m, step, shootout } = visibleBroadcast(live);
  const state = matchSnapshot(t, m);
  // 同一分钟的传带只刷新解说。没有新事件时保留统计、动量和日志节点，避免整栏重复排版。
  const stamp = [
    live.minute, m, t.firstAdded, t.events.length, live.phase, shootout?.round, shootout?.history.length,
  ].join("/");
  root.querySelector("#tv-call").textContent = localComment(t, m, state, step);
  if (stamp === previous) return stamp;
  const period = broadcastPeriod(t, m, step);
  const clock = step?.kind === "shootout" ? "第" + shootout.round + "轮" : minuteLabel(m, t.firstAdded, t.extra);
  root.querySelector("#tv-clock").textContent = period + " · " + clock;
  // 回放和直播都只读取当前分钟的热度，进球、红牌和终场同步更新看台。
  const crowd = fanBand(state.support[t.managed]);
  root.querySelector("#tv-crowd").textContent = `${period}看台 · ${crowd.label}`;
  root.querySelector("#tv-score").textContent = state.score.join(" – ");
  root.querySelector("#tv-shootout").textContent = shootout ? "点球 " + shootout.score : "";
  root.querySelector("#tv-xg").textContent = "xG " + state.xg.map(value => value.toFixed(2)).join(" – ");
  matchProgress(root, t, m);
  const rows = [
    ["控球", state.possession, "%"], ["射门", state.shots, ""], ["射正", state.target, ""],
    ["预期进球", state.xg.map(n => n.toFixed(2)), ""], ["扑救", state.saves, ""],
    ["被封堵", state.blocked, ""], ["中框", state.post, ""], ["越位", state.offside, ""],
    ["角球", state.corners, ""], ["犯规", state.fouls, ""],
    ["黄牌", state.yellow, ""], ["红牌", state.red, ""],
    ["平均体能", state.fitness, "%"], ["换人", state.changes, ""], ["看台热度", state.support, ""],
  ] as const;
  root.querySelector("#tv-stats").innerHTML = rows.map(([label, v, unit]) => {
    if (!v) return "";
    const ratio = Number(v[0]) + Number(v[1]);
    const percent = ratio ? Number(v[0]) / ratio * 100 : 0;
    return `<div class="tv-stat${ratio ? "" : " tv-empty"}"><b>${v[0]}${unit}</b><span>${label}</span><b>${v[1]}${unit}</b>
      <i style="--share:${percent}%"></i></div>`;
  }).join("");
  // 常规时间不预留加时的空白区，否则可以从赛前柱宽看出淘汰赛将踢平。
  const momentum = root.querySelector<HTMLElement>("#tv-momentum");
  if (momentum.childElementCount !== t.momentum.length) {
    momentum.innerHTML = "<i></i>".repeat(t.momentum.length);
  }
  momentum.querySelectorAll<HTMLElement>("i").forEach((el, i) => {
    if (i >= live.minute) return;
    const value = t.momentum[i];
    el.style.height = Math.abs(value) / 2 + "%";
    el.className = value > 0 ? "home" : "away";
  });
  const log = root.querySelector<HTMLElement>("#tv-log");
  if (m === 0) {
    // 开球前只写一次纯文本首发名单，不创建空事件占位。
    log.textContent = t.teams.map(team =>
      team.name + " · " + team.players.slice(0, team.starters).map(p => p.name).join("、")
    ).join("\n\n");
    return stamp;
  }
  const rowsPlayed = t.events.filter(e => e.minute <= m && e.kind !== "shot").reverse();
  const rowsHTML = rowsPlayed.map(e => {
    const kind = tvEventLabels[e.kind] ?? pitchActions[e.kind] ?? "场上";
    const xg = e.xg != null ? " · xG " + e.xg.toFixed(2) : "";
    return `<div class="tv-note tv-side-${e.side}">
      <time>${minuteLabel(e.minute, e.added, t.extra)}</time><strong>${kind}</strong><span>${esc(e.text)}${xg}</span>
    </div>`;
  });
  // 逐球记录跟随可见点球更新，终场胜负消息仍排在最前。
  if (shootout) {
    const kicks = shootout.history.map(kick => `<div class="tv-note tv-side-${kick.side}">
      <time>第${kick.round}轮</time><strong>点球</strong><span>${esc(kick.text)}</span>
    </div>`).reverse();
    rowsHTML.splice(rowsPlayed[0]?.kind === "penalties" ? 1 : 0, 0, ...kicks);
  }
  log.innerHTML = rowsHTML.join("") || "等待比赛事件";
  return stamp;
}

// 按时间轴原有顺序逐球判断。曾经落后的一方从平局变为领先才算反超。
function comebackAt(events: MatchEvent[], minute: number) {
  const score = [0, 0];
  const trailed = [false, false];
  for (const event of events) {
    if (event.minute > minute) break;
    if (event.kind !== "goal") continue;
    const side = event.side;
    const other = 1 - side;
    score[side]++;
    if (score[side] > score[other]) trailed[other] = true;
    if (event.minute === minute && trailed[side] && score[side] === score[other] + 1) return true;
  }
  return false;
}

// 回应只进入字幕。模型只收到已播放的事实和本地角色口径，异步过期不能串到下一场。
const tvComments = new WeakMap<MatchTimeline, { key: string; line: string; period: number }>();
async function requestMatchComment(s, live: MatchBroadcast, root: HTMLElement) {
  const cfg = App.aiConfig;
  const t = live.timeline;
  if (!cfg.enabled || !cfg.apiKey || (cfg.mode !== "deep" && cfg.mode !== "mixed")) return;
  const final = live.phase === "settled";
  if (cfg.mode === "mixed" && !final) return;
  const m = live.minute;
  // 普通进球不发请求。落后过的球队反超时才追加转折点评。
  const turning = t.events.find(e => e.minute === m && (e.kind === "red" || e.winner));
  const comeback = comebackAt(t.events, m);
  const stage = final ? "终场" : m === 45 && t.htChoice ? "主帅回应"
    : turning || comeback ? "转折" : m === 0 && t.focus ? "赛前" : "";
  const box = root.querySelector("#tv-opinion");
  // 快进时按比赛阶段和最新事件判定时效，网络超时由接口层控制。
  const period = () => live.phase === "settled" ? 3 : live.phase === "halftime" ? 1
    : live.timeline.htChoice ? 2 : 0;
  const existing = tvComments.get(t);
  if (!stage) {
    box.textContent = existing?.period === period() ? existing.line : "";
    return;
  }
  const key = stage + m;
  if (existing?.key === key) {
    box.textContent = existing.line;
    return;
  }
  const token = storyToken(s);
  const pending = { key, line: "", period: period() };
  box.textContent = "";
  tvComments.set(t, pending);
  const valid = () => stillCurrent(s, token) && currentBroadcast(s) === live &&
    live.timeline === t && tvComments.get(t) === pending && pending.period === period();
  const facts = {
    phase: "broadcast", stage, focus: t.focus, score: matchSnapshot(t, m).score,
    scene: final ? [...t.notes, ...t.ftState.highlights] : comeback ? "反超" : turning?.text ?? t.response,
    coach: stage === "主帅回应"
      ? [s.coach?.personality, s.coach?.relation, t.willingness.label] : undefined,
  };
  const result = await runSkill(s, cfg, "editor", facts, valid);
  if (!valid() || !validMatchComment(result?.text)) return;
  const source = stage === "主帅回应" ? "主帅" : "场边记者";
  pending.line = (m ? minuteLabel(m, turning?.added, t.extra) : "赛前") + " " + source + " · " + result.text;
  const output = document.getElementById("tv-opinion");
  if (output) output.textContent = pending.line;
}

function finishViewer(s, live: MatchBroadcast, skip: boolean, rest = false) {
  if (broadcastReview?.owner === s) {
    live.phase = "settled";
    live.minute = live.timeline.end;
    live.paused = true;
    render();
    return;
  }
  // 赛前快进可直接换场。已经开始观看时，“直达终场”应停在本场收据上。
  const showSummary = !rest && live.phase !== "idle";
  const result = closeBroadcast(s, live.timeline.seed, skip, rest);
  if (!result.ok) return;
  // 后续赛程可继续排队。终场画面只持有刚完成的这一场，不覆盖下一场的暂停点。
  if (showSummary) broadcastReview = { owner: s, view: live, finished: true };
  if (s.vipBoxReport?.round === s.round) {
    s.director.vipSeen = absTurn(s);
    if (s.vipBoxReport.result === "W") s.career.director.vipWin = true;
  }
  GameStorage.save(s);
  render();
  if (!s.liveMatch) void narrateRound(s, App.aiConfig);
}

function mountBroadcast() {
  if (matchFrame) cancelAnimationFrame(matchFrame);
  if (resetMatchFrameTime) document.removeEventListener("visibilitychange", resetMatchFrameTime);
  const root = document.getElementById("match-studio");
  if (!root) return;
  const s = App.state;
  const live = currentBroadcast(s);
  const replay = broadcastReview?.owner === s;
  const canvas = root.querySelector<HTMLCanvasElement>("#tv-pitch");
  const draw = canvas ? pitchRenderer(canvas) : null;
  let panelStamp: string;
  const update = () => {
    panelStamp = paintMatchMinute(root, live);
    if (!replay || broadcastReview?.finished) void requestMatchComment(s, live, root);
  };
  update();
  if (draw) paintPitchFrame(draw, live);
  if (live.phase === "halftime") {
    root.querySelector(".tv-interval")?.scrollIntoView({ block: "nearest" });
    return;
  }
  if (live.paused || live.phase === "settled") return;
  let previousTime = performance.now();
  // 仅排除隐藏标签页的时间。前台掉帧按完整时差采样，低刷新率设备也能保持相同节奏。
  resetMatchFrameTime = () => {
    previousTime = performance.now();
  };
  document.addEventListener("visibilitychange", resetMatchFrameTime);
  function animate(now: number) {
    if (!root.isConnected || currentBroadcast(s) !== live || live.paused) return;
    // 同一刷新周期内重复或过期的时间戳不能让下一帧重复计时。
    now = Math.max(previousTime, now);
    const dt = (now - previousTime) / 1000;
    previousTime = now;
    const before = activePitchCursor(live)?.signal;
    const timeline = live.timeline;
    if (!document.hidden && advanceBroadcastFrame(s, live, dt, replay)) {
      if (live.minute >= live.timeline.end) {
        finishViewer(s, live, false);
        return;
      }
      // 自动选择中场方案也会生成新时间轴，此时重挂画布并保存已经消耗的余秒。
      if (live.phase === "halftime" || live.timeline !== timeline) {
        GameStorage.save(s);
        render();
        return;
      }
      update();
      if (!replay && live.minute % 5 === 0) GameStorage.save(s);
    } else if (activePitchCursor(live)?.signal !== before) {
      // 一脚补射或同分钟换人也要立即刷新；纯插值帧不重绘数据面板。
      panelStamp = paintMatchMinute(root, live, panelStamp);
    }
    if (draw && !document.hidden) paintPitchFrame(draw, live);
    matchFrame = requestAnimationFrame(animate);
  }
  matchFrame = requestAnimationFrame(animate);
}

function startMatchDay(s, mode: ViewingMode) {
  App.tab = "inbox";
  App.apSub = null;
  App.resetScroll = true;
  const result = runAction(() => Engine.advanceRound(s, mode, App.pref.stopAtHalf));
  if (result.ok && !s.liveMatch) void narrateRound(s, App.aiConfig);
}

function broadcastAction(s, act: string, el: HTMLElement) {
  const value = el.dataset.value;
  if (act === "tv-mode" || act === "tv-motion") {
    if (act === "tv-mode") App.pref.broadcast = value;
    else App.pref.reducedMotion = !reduceBroadcastMotion();
    GameStorage.savePref(App.pref);
    render();
    return;
  }
  if (act === "tv-all" || act === "tv-fast" || act === "tv-go") {
    const mode: ViewingMode = act === "tv-all" ? "all" : act === "tv-fast" ? "skip" : (App.pref.broadcast || "focus");
    App.pref.broadcast = mode;
    GameStorage.savePref(App.pref);
    startMatchDay(s, mode);
    return;
  }
  const live = currentBroadcast(s);
  if (act === "tv-review" || act === "tv-repeat") {
    const timeline = act === "tv-review" ? s.director.replays[Number(el.dataset.index)] : live.timeline;
    broadcastReview = {
      owner: s, finished: false,
      view: { timeline, phase: "first_half", minute: 0, speed: 1, paused: false, stopAtHalf: false },
    };
    render();
    return;
  }
  if (act === "tv-exit") {
    broadcastReview = null;
    render();
    return;
  }
  if (act === "tv-leave") {
    live.paused = true;
    invalidateAI();
    GameStorage.save(s);
    App.screen = "lobby";
    App.state = null;
    render();
    return;
  }
  if (act === "tv-skip" || act === "tv-skip-day") {
    finishViewer(s, live, true, act === "tv-skip-day");
    return;
  }
  if (act === "tv-play") {
    stepBroadcast(s, live.timeline.seed, 0);
    live.paused = false;
  }
  if (act === "tv-pause") live.paused = !live.paused;
  if (act === "tv-stop") {
    live.stopAtHalf = !live.stopAtHalf;
    App.pref.stopAtHalf = s.matchDay.stopAtHalf = live.stopAtHalf;
    GameStorage.savePref(App.pref);
  }
  // 只改观看选项。保留原来的动作进度和倍速，切回正常播放无需重新定位。
  if (act === "tv-analysis") live.analysis = !live.analysis;
  if (act === "tv-slow") live.slow = !live.slow;
  if (act === "tv-density") {
    live.density = nextDensity[live.density];
    App.pref.broadcastDensity = live.density;
    App.pref.broadcastDensityChosen = true;
    GameStorage.savePref(App.pref);
  }
  if (act === "tv-speed") {
    live.speed = Number(value) as 1 | 2 | 4;
    if (!broadcastReview) s.matchDay.speed = live.speed;
  }
  if (act === "tv-choose") chooseInterval(s, live.timeline.seed, value as IntervalChoice);
  if (!broadcastReview) GameStorage.save(s);
  render();
}
