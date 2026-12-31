// 网页只控制播放位置。重播使用临时游标，永远不会把终场存档退回比赛中。
let broadcastReview: { owner: any; view: MatchBroadcast; finished: boolean } | null = null;
let matchFrame = 0;
const modeNames = { focus: "焦点战提醒", all: "全部直播", skip: "快速跳过" };
// 初次使用跟随系统，用户明确切换后以比赛设置为准。
function reduceBroadcastMotion() {
  return App.pref.reducedMotion ??
    (typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function broadcastSettings() {
  return `<div class="tv-settings">
    <strong>比赛演播</strong>
    <div>${Object.entries(modeNames).map(([key, label]) =>
      `<button data-act="tv-mode" data-value="${key}" aria-pressed="${App.pref.broadcast === key}">${label}</button>`).join("")}</div>
    <button data-act="tv-motion" aria-pressed="${reduceBroadcastMotion()}">减少动态效果 · ${reduceBroadcastMotion() ? "开" : "关"}</button>
  </div>`;
}

function broadcastHub(s) {
  const available = s.round >= 4 && s.round < 11 && !s.gameOver;
  const replays: MatchTimeline[] = s.director.replays ?? [];
  if (!available && !replays.length) return "";
  return `<section class="card tv-hub">
    <div class="card-kicker"><strong>比赛中心</strong><span class="tag emerald">${modeNames[App.pref.broadcast]}</span></div>
    ${available ? `<div class="tv-launch">
      <button data-act="tv-all" class="mini-btn pri">逐场观赛</button>
      <button data-act="tv-fast" class="mini-btn">快速跳过本赛段</button>
    </div>` : ""}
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

function tvControls(live: MatchBroadcast, review: boolean) {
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
    <div class="tv-speeds">${[1, 2, 4].map(speed =>
      `<button data-act="tv-speed" data-value="${speed}" aria-pressed="${speed === live.speed}">${speed}×</button>`).join("")}</div>`}
    <button data-act="tv-skip">直达终场 →</button>
    ${review ? '<button data-act="tv-exit">退出回放</button>' : ""}
  </div>`;
}

// 每场只读结算瞬间留下的摘要，跨季重播时不查询当前账户或重算票价。
function broadcastSummary(t: MatchTimeline) {
  const { settlement, score, penaltyWinner, highlights } = t.ftState;
  const ours = t.teams[t.managed];
  const rival = t.teams[1 - t.managed];
  const margin = score[t.managed] - score[1 - t.managed];
  const result = penaltyWinner ? (penaltyWinner === ours.id ? "点球胜" : "点球负")
    : margin > 0 ? "战胜" : margin === 0 ? "战平" : "不敌";
  const { income, detail } = ticketSummary(t);
  const form = settlement?.streak;
  const streak = form > 1 ? form + " 连胜" : form < -1 ? -form + " 连败" : "";
  const trend = settlement ? [fanBand(settlement.support).label, streak].filter(Boolean).join(" · ") : "";
  const mainEvent = highlights.find(line => /绝杀|点球大战/.test(line)) ?? highlights.at(-1);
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
  </section>`;
}

const tvEventLabels: Partial<Record<MatchEventKind, string>> = {
  goal: "进球", red: "红牌", yellow: "黄牌", sub: "换人", injury: "伤退", penalties: "点球大战",
};

// 仅为已经发生的关键事件落点，同一分钟的多次换人共享一个节点。
function matchProgress(root: HTMLElement, t: MatchTimeline, minute: number) {
  const track = root.querySelector<HTMLElement>("#tv-progress");
  const added = root.querySelector<HTMLElement>("#tv-added");
  // 常规时间和补时分别计量，45′ 始终在常规时间正中，补时开始前不展示终场分钟。
  const regularPercent = (m: number) => Math.min(m, 90) * 100 / 90 + "%";
  const addedPercent = (m: number) => m <= 90 ? "0%" : (m - 90) * 100 / (t.end - 90) + "%";
  track.style.setProperty("--played", regularPercent(minute));
  added.style.setProperty("--played", addedPercent(minute));
  track.setAttribute("aria-label", "当前进度 " + minuteLabel(minute));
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
    const title = group.map(e => minuteLabel(e.minute) + " " + e.text).join(" · ");
    const pins = at > 90 ? addedPins : regularPins;
    const left = at > 90 ? addedPercent(at) : regularPercent(at);
    pins.push(`<i class="tv-pin tv-${main.kind} tv-side-${main.side}" style="left:${left}"
      title="${esc(title)}" role="img" aria-label="${esc(title)}"></i>`);
  }
  track.innerHTML = regularPins.join("");
  added.innerHTML = addedPins.join("");
}

function renderBroadcast(s, live: MatchBroadcast) {
  const t = live.timeline;
  const review = broadcastReview?.owner === s;
  const half = live.phase === "halftime";
  const done = live.phase === "settled";
  const motion = !reduceBroadcastMotion();
  const ticket = done && t.ftState.settlement?.ticket;
  const crowd = fanBand(t.teams[t.managed].support);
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
          <span class="tv-context">赛前看台 · ${crowd.label}</span>
          ${ticket ? `<span class="tv-context">到场 ${ticket.attendance.toLocaleString("zh-CN")} 人</span>` : ""}
          <span id="tv-clock"></span>
        </div>
        <div class="tv-scoreline">
          ${team(0)}<div class="tv-centre"><div id="tv-score"></div><small id="tv-xg"></small></div>${team(1)}
        </div>
        <div class="tv-timeline">
          <div id="tv-progress" class="tv-track" role="group"></div>
          <div id="tv-added" class="tv-track" role="group" aria-label="伤停补时"></div>
          <div class="tv-ticks"><span>0′</span><span>15′</span><span>45′ 中场</span><span>75′</span><span>90′</span></div>
          <div class="tv-ticks">补时</div>
        </div>
      </header>
      <div class="tv-toolbar">
        ${tvControls(live, review)}
        ${!review && !t.htChoice && !half ? `<button data-act="tv-stop" aria-pressed="${live.stopAtHalf}">45′ 中场暂停 · ${live.stopAtHalf ? "开" : "关"}</button>` : ""}
        ${!review && live.phase !== "idle" ? '<button data-act="tv-leave">存档离开</button>' : ""}
      </div>
      ${done ? broadcastSummary(t) : ""}
      <div class="tv-layout">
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
            <div class="tv-momentum" id="tv-momentum">${t.momentum.map(() => "<i></i>").join("")}</div>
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

function paintMatchMinute(root: HTMLElement, live: MatchBroadcast) {
  const t = live.timeline;
  const m = live.minute;
  const state = matchSnapshot(t, m);
  const period = m === t.end ? "终场" : !m ? "赛前" : m === 45 && !t.htChoice ? "半场"
    : m < 45 ? "上半场" : "下半场";
  root.querySelector("#tv-clock").textContent = period + " · " + minuteLabel(m);
  root.querySelector("#tv-score").textContent = state.score.join(" – ");
  root.querySelector("#tv-xg").textContent = "xG " + state.xg.map(value => value.toFixed(2)).join(" – ");
  matchProgress(root, t, m);
  root.querySelector("#tv-call").textContent = localComment(t, m, state);
  const rows = [
    ["控球", state.possession, "%"], ["射门", state.shots, ""], ["射正", state.target, ""],
    ["预期进球", state.xg.map(n => n.toFixed(2)), ""], ["扑救", state.saves, ""],
    ["平均体能", state.fitness, "%"], ["换人", state.changes, ""], ["看台热度", state.support, ""],
  ] as const;
  root.querySelector("#tv-stats").innerHTML = rows.map(([label, v, unit]) => {
    const ratio = Number(v[0]) + Number(v[1]);
    const percent = ratio ? Number(v[0]) / ratio * 100 : 0;
    return `<div class="tv-stat${ratio ? "" : " tv-empty"}"><b>${v[0]}${unit}</b><span>${label}</span><b>${v[1]}${unit}</b>
      <i style="--share:${percent}%"></i></div>`;
  }).join("");
  root.querySelectorAll<HTMLElement>("#tv-momentum i").forEach((el, i) => {
    if (i >= m) return;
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
    return;
  }
  const rowsPlayed = t.events.filter(e => e.minute <= m && e.kind !== "shot").reverse();
  log.innerHTML = rowsPlayed.map(e => {
    const kind = tvEventLabels[e.kind] ?? (e.kind === "save" ? "扑救" : e.kind === "crowd" ? "看台" : "场上");
    return `<div class="tv-note tv-side-${e.side}">
      <time>${minuteLabel(e.minute)}</time><strong>${kind}</strong><span>${esc(e.text)}</span>
    </div>`;
  }).join("") || "等待比赛事件";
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
  // 4× 时一秒会走过五个比赛分钟。按比赛阶段和最新事件判定时效，网络超时由接口层控制。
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
  pending.line = (m ? minuteLabel(m) : "赛前") + " " + source + " · " + result.text;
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
  const root = document.getElementById("match-studio");
  if (!root) return;
  const s = App.state;
  const live = currentBroadcast(s);
  const replay = broadcastReview?.owner === s;
  const canvas = root.querySelector<HTMLCanvasElement>("#tv-pitch");
  const draw = canvas ? pitchRenderer(canvas) : null;
  const update = () => {
    paintMatchMinute(root, live);
    if (!replay || broadcastReview?.finished) void requestMatchComment(s, live, root);
  };
  update();
  draw?.(live.timeline, live.minute, 0);
  if (live.phase === "halftime") {
    root.querySelector(".tv-interval")?.scrollIntoView({ block: "nearest" });
    return;
  }
  if (live.paused || live.phase === "settled") return;
  let previousTime = performance.now();
  let fraction = 0;
  function animate(now: number) {
    if (!root.isConnected || currentBroadcast(s) !== live || live.paused) return;
    const dt = clamp((now - previousTime) / 1000, 0, 0.05);
    previousTime = now;
    if (!document.hidden) fraction += dt * live.speed * 1.25;
    if (fraction >= 1) {
      fraction -= 1;
      if (replay) live.minute++;
      else stepBroadcast(s, live.timeline.seed, live.minute + 1);
      if (live.minute >= live.timeline.end) {
        finishViewer(s, live, false);
        return;
      }
      if (!replay && live.phase === "halftime") {
        if (live.stopAtHalf) live.paused = true;
        else chooseInterval(s, live.timeline.seed, "quiet");
        GameStorage.save(s);
        render();
        return;
      }
      update();
      if (!replay && live.minute % 5 === 0) GameStorage.save(s);
    }
    if (!document.hidden) draw?.(live.timeline, live.minute, fraction);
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
  if (act === "tv-all" || act === "tv-fast") {
    startMatchDay(s, act === "tv-all" ? "all" : "skip");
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
  if (act === "tv-speed") {
    live.speed = Number(value) as 1 | 2 | 4;
    if (!broadcastReview) s.matchDay.speed = live.speed;
  }
  if (act === "tv-choose") chooseInterval(s, live.timeline.seed, value as IntervalChoice);
  if (!broadcastReview) GameStorage.save(s);
  render();
}
