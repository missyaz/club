/* ============================================================
 * 足球总监模拟器 v1.1 · 4. UI & 5. STORAGE
 * - 全站统一内联 SVG 图标（零特殊 Unicode/Emoji 豆腐块）
 * - 总监主动行动（AP: 2/2）+ 球探定向挖宝 + 主动约谈 + 媒体操作 + 董事会汇报
 * - 全部 12 项实测 UI/交互/逻辑修复落地
 * ============================================================ */
const SAVE_KEY = "fd_sim_save_v6";
// v5 保存为只读回退快照。
const PREF_KEY = "fd_sim_pref_v2";

const GameStorage = {
  load() {
    try {
      // 旧键只读保留，首次迁移后不再重复导入。
      const raw =
        localStorage.getItem(SAVE_KEY) ??
        (!localStorage.getItem(SAVE_KEY + "_migrated") &&
          localStorage.getItem("fd_sim_save_v5"));
      if (!raw) return null;
      const obj = JSON.parse(raw);
      return obj && obj.clubId && Array.isArray(obj.squad)
        ? loadCareer(obj)
        : null;
    } catch (e) {
      return null;
    }
  },
  save(state) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      localStorage.setItem(SAVE_KEY + "_migrated", "1");
      scheduleJournal(state);
    } catch (e) {
      showToast("游戏未保存：" + e.message, "bad");
    }
  },
  clear() {
    try {
      localStorage.removeItem(SAVE_KEY);
      localStorage.setItem(SAVE_KEY + "_migrated", "1");
    } catch (e) {}
  },
  loadPref() {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      const saved = raw ? JSON.parse(raw) : {};
      return { showExactPrice: !!saved.showExactPrice };
    } catch (e) {
      return { showExactPrice: false };
    }
  },
  savePref(p) {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(p));
    } catch (e) {}
  },
};

/* ---------- 内联 SVG 图标库（零跨系统豆腐块） ---------- */
const SVG_PATHS = {
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  settings:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  sparkle:
    '<path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6-5.6-1.9 5.6-1.9L12 3z"/>',
  inbox:
    '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  transfer:
    '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  staff:
    '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>',
  chart: '<path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/>',
  bolt: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  compass:
    '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  users:
    '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  megaphone:
    '<path d="M3 11v2a2 2 0 0 0 2 2h2l5 4V5L7 9H5a2 2 0 0 0-2 2z"/><path d="M16 9a4 4 0 0 1 0 6"/>',
  briefcase:
    '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  alert:
    '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  trophy:
    '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/>',
  mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
  handshake:
    '<path d="M16 11l3-3 3 3-5 5-3-1"/><path d="M8 11 5 8 2 11l5 5 3-1"/><path d="M8 11l4 4 4-4"/>',
  tag: '<path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/>',
  medical:
    '<path d="M12 5v14M5 12h14"/><rect x="3" y="3" width="18" height="18" rx="3"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  flame:
    '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.07-2.14-.22-4.05 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.15.43-2.29 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>',
  chevronDown: '<polyline points="6 9 12 15 18 9"/>',
  chevronUp: '<polyline points="18 15 12 9 6 15"/>',
  arrowRight:
    '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
  arrowDown:
    '<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  sprout:
    '<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
  ball: '<circle cx="12" cy="12" r="10"/><polygon points="12 7 16 10 14.5 15 9.5 15 8 10 12 7"/>',
};

function icon(name: string, cls?: string) {
  return `<svg class="ico ${cls || ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG_PATHS[name] || ""}</svg>`;
}

/* ---------- UI 应用状态 ---------- */
const App = {
  screen: "lobby",
  state: null,
  tab: "inbox",
  transferSub: "squad",
  financeSub: "table",
  apExpanded: false,
  apSub: "scout", // 'scout' | 'talk' | 'media' | 'board'
  talkPlayerId: "",
  modal: null, // null | 'ai' | 'settings' | 'hire' | 'sponsor'
  aiPersona: "coach",
  aiBusy: false,
  aiConfig: FD_AI_API.loadAIConfig(),
  pref: GameStorage.loadPref(),
  resetScroll: false,
  focusEventUid: null,
  toastTimer: null,
  toastText: "",
  toastTone: "",
};

/* ---------- 格式化与工具 ---------- */
function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
function clubDisplayName(clubId, fallback) {
  const c = CLUB_BY_ID[clubId];
  return c ? c.display_name : fallback || "";
}
function clubStyle(clubId) {
  return (
    CLUB_STYLE[clubId] || {
      color: "#2dd487",
      ink: "#041a0f",
      glyph: "球",
      short: "主队",
      code: "CLB",
    }
  );
}
function fmtEurSigned(v) {
  const n = round1(v);
  return n >= 0 ? `+€${n}M` : `-€${Math.abs(n)}M`;
}
function shortGoal(label) {
  return String(label || "")
    .replace(/（.*）/, "")
    .replace("争冠 / 保底前2", "争冠/前2")
    .replace("联赛绝对争冠", "绝对争冠");
}
function starsHtml(lv) {
  return `<span class="stars">${"★".repeat(lv)}${"☆".repeat(3 - lv)}</span>`;
}
function meterColor(val: number, invert?: boolean) {
  if (invert)
    return val >= 70
      ? "var(--crimson)"
      : val >= 50
        ? "var(--amber)"
        : "var(--emerald)";
  return val <= 30
    ? "var(--crimson)"
    : val <= 55
      ? "var(--amber)"
      : "var(--emerald)";
}
function pipsHtml(cur, max) {
  const m = Math.max(cur, max || 3);
  let h = '<span class="pips">';
  for (let i = 1; i <= m; i++) {
    const cls = i <= cur ? (cur <= 1 ? "low" : cur === 2 ? "warn" : "on") : "";
    h += `<span class="pip ${cls}"></span>`;
  }
  return h + "</span>";
}

/* ---------- 垂直错峰飘字（120ms 间隔，绝不重叠） + 顶栏下方 Toast ---------- */
const DELTA_META = {
  cash: {
    label: "现金",
    fmt: (d) => (d > 0 ? `+€${d}M` : `-€${Math.abs(d)}M`),
    goodPos: true,
  },
  ffp: {
    label: "FFP",
    fmt: (d) => (d > 0 ? `+€${d}M` : `-€${Math.abs(d)}M`),
    goodPos: true,
  },
  trust: {
    label: "老板信任",
    fmt: (d) => (d > 0 ? `+${d}` : `${d}`),
    goodPos: true,
  },
  relation: {
    label: "主帅关系",
    fmt: (d) => (d > 0 ? `+${d}` : `${d}`),
    goodPos: true,
  },
  power: {
    label: "主帅话语权",
    fmt: (d) => (d > 0 ? `+${d}` : `${d}`),
    goodPos: false,
  },
  locker: {
    label: "更衣室",
    fmt: (d) => (d > 0 ? `+${d}` : `${d}`),
    goodPos: true,
  },
  fit: {
    label: "契合度",
    fmt: (d) => (d > 0 ? `+${d}%` : `${d}%`),
    goodPos: true,
  },
  rating: {
    label: "球队战力",
    fmt: (d) => (d > 0 ? `+${d}` : `${d}`),
    goodPos: true,
  },
  wage: {
    label: "周薪",
    fmt: (d) => (d > 0 ? `+€${d}K` : `-€${Math.abs(d)}K`),
    goodPos: false,
  },
  rank: {
    label: "排名",
    fmt: (d) => (d > 0 ? `升${d}位` : `降${Math.abs(d)}位`),
    goodPos: true,
  },
};

function spawnFloatingDeltas(diffs) {
  if (!diffs || !diffs.length) return;
  diffs.slice(0, 5).forEach((item, idx) => {
    const meta = DELTA_META[item.key];
    if (!meta) return;
    setTimeout(() => {
      const layer = document.getElementById("float-layer");
      if (!layer) return;
      const isGood = meta.goodPos ? item.delta > 0 : item.delta < 0;
      const el = document.createElement("div");
      el.className = `float-pill ${isGood ? "float-good" : "float-bad"}`;
      el.textContent = `${meta.label} ${meta.fmt(item.delta)}`;
      layer.appendChild(el);
      setTimeout(() => el.remove(), 2000);
    }, idx * 120);
  });
}

function showToast(text: string, tone?: string) {
  App.toastText = text;
  App.toastTone = tone || "";
  const el = document.getElementById("toast-box");
  if (!el) return;
  el.textContent = text;
  el.className = `toast ${App.screen === "lobby" ? "toast-lobby" : ""} show ${tone || ""}`;
  clearTimeout(App.toastTimer);
  App.toastTimer = setTimeout(() => {
    el.classList.remove("show");
  }, 2700);
}

function runAction(fn, opts?: { silent?: boolean }) {
  const before = App.state ? Engine.metrics(App.state) : null;
  const res = fn();
  if (res && res.state) {
    App.state = res.state;
    App.tab = "inbox";
    App.resetScroll = true;
  }
  if (App.state) GameStorage.save(App.state);
  const after = App.state ? Engine.metrics(App.state) : null;
  const diffs =
    before && after && !(res && res.state)
      ? Engine.diffMetrics(before, after)
      : [];
  render();
  if (diffs.length) spawnFloatingDeltas(diffs);
  if (res && res.message && !(opts && opts.silent))
    showToast(res.message, res.ok ? "good" : "bad");
  return res;
}

/* ============================================================
 * 1. 选队大厅 (Lobby)
 * ============================================================ */
function renderLobby() {
  const saved = GameStorage.load();
  const savedCard = saved
    ? (() => {
        const st = clubStyle(saved.clubId);
        const rd = ROUND_INFO[saved.round] || { code: "T01" };
        return `
      <div class="resume-card">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <div class="crest" style="background:${st.color};color:${st.ink};">${st.glyph}</div>
          <div style="min-width:0;">
            <div style="font-weight:800;font-size:14.5px;">继续执掌 · ${esc(clubDisplayName(saved.clubId, saved.clubName))}</div>
            <div class="resume-card-meta mono">S${saved.season} ${rd.code} · ${saved.rank ? "第" + saved.rank + "名" : "未开赛"} · 现金 €${round1(saved.cash)}M · 信任 ${Math.round(saved.trust)}</div>
          </div>
        </div>
        <button class="btn btn-primary btn-sm" data-act="resume-save">继续</button>
      </div>`;
      })()
    : "";

  const clubCards = CLUBS_DB.clubs
    .map((c) => {
      const st = clubStyle(c.club_id);
      const diffTone =
        c.difficulty === "困难"
          ? "pill-danger"
          : c.difficulty === "中高"
            ? "pill-warn"
            : "pill-ok";
      const powerTone =
        c.current_coach.power >= 50
          ? "color:var(--amber)"
          : "color:var(--emerald)";
      return `
      <button class="club-card" style="--club-accent:${st.color}" data-act="start-club" data-id="${c.club_id}">
        <div class="club-card-top">
          <div class="crest" style="background:${st.color};color:${st.ink};">${st.glyph}</div>
          <div style="flex:1;min-width:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="club-name">${esc(clubDisplayName(c.club_id, c.display_name))}</span>
            <span class="pill">${esc(c.league)}</span>
            <span class="pill ${diffTone}">${esc(c.difficulty)}</span>
          </div>
          <span style="color:var(--emerald);font-weight:800;font-size:12px;display:inline-flex;align-items:center;gap:2px;">接手 ${icon("arrowRight", "ico-sm")}</span>
        </div>
        <div class="club-hint">${esc(c.archetype_hint)}</div>
        <div class="club-stats-grid mono">
          <div><span class="club-stat-k">赛季目标</span><span class="club-stat-v">${esc(shortGoal(c.board.goal_label))}</span></div>
          <div><span class="club-stat-k">现金预算</span><span class="club-stat-v" style="color:var(--emerald)">€${c.finance.transfer_budget_m}M</span></div>
          <div><span class="club-stat-k">FFP余量</span><span class="club-stat-v">€${c.finance.ffp_margin_m}M</span></div>
          <div><span class="club-stat-k">现任主帅</span><span class="club-stat-v" style="${powerTone}">${esc(c.current_coach.name.split("·")[0])}·权${c.current_coach.power}</span></div>
        </div>
      </button>`;
    })
    .join("");

  return `
    <div class="lobby-scroll scroll-thin">
      <div class="lobby-hero">
        <div class="lobby-eyebrow">
          <span>SPORTING DIRECTOR · v1.1</span>
          <span class="pill pill-ice">${App.aiConfig.enabled && App.aiConfig.apiKey ? "LLM 实时AI" : "纯离线引擎"}</span>
        </div>
        <h1 class="lobby-title">足球总监模拟器</h1>
        <p class="lobby-sub">零外链纯离线畅玩：条件权重随机事件、2 点 AP 主动运营、延迟伏笔蝴蝶效应与 FM 式转会权谋博弈。</p>
        <div class="lobby-tools">
          <button class="btn btn-ghost btn-xs" data-act="open-modal" data-modal="settings">${icon("settings", "ico-sm")} 设置与 AI 引擎</button>
        </div>
      </div>
      ${savedCard}
      <div class="section-heading">
        <span>选择接手俱乐部（6 支现实蓝本）</span>
        <span class="mono">${Engine.EVENTS_DATA.length} 个本地随机事件</span>
      </div>
      ${clubCards}
    </div>`;
}

/* ============================================================
 * 2. 顶部常驻栏（内联 SVG + AP 状态指示）
 * ============================================================ */
function renderTopBar(s) {
  const st = clubStyle(s.clubId);
  const rd = ROUND_INFO[s.round];
  const stg = Engine.stageMeta(s);
  const stgIdx = Engine.powerStage(s);
  const locked = Engine.lockedBudget(s);
  const rankColor = !s.rank
    ? "var(--ink-secondary)"
    : s.rank <= s.board.target_max_rank
      ? "var(--emerald)"
      : s.rank >= s.board.sack_trigger_rank
        ? "var(--crimson)"
        : "var(--amber)";
  const ffpColor =
    s.ffpMargin < 0
      ? "var(--crimson)"
      : s.ffpMargin <= 12
        ? "var(--amber)"
        : "var(--emerald)";
  const coachPower = s.coach ? Math.round(s.coach.power) : 0;
  const coachRel = s.coach ? Math.round(s.coach.relation) : 0;

  let alertHtml = "";
  if (Engine.emergencySackUnlocked(s)) {
    alertHtml += `
      <div class="alert-banner">
        <div>
          <strong style="color:#ff8a94;display:inline-flex;align-items:center;gap:4px;">${icon("alert", "ico-sm")} 帅位红灯（第 ${s.rank} 名 / 警戒线 ${s.board.sack_trigger_rank}）</strong>
          <div style="color:var(--ink-secondary);font-size:11px;">${s.backedCoach ? "已公开死保主帅，下赛段见分晓" : "可立刻解雇换帅，或死保主帅赌反弹"}</div>
        </div>
        <div class="alert-banner-btns">
          ${!s.backedCoach ? `<button class="btn btn-ghost btn-xs" data-act="back-coach">死保</button>` : ""}
          <button class="btn btn-danger btn-xs" data-act="fire-coach">解雇 €${s.coach.release_clause_m || 0}M</button>
        </div>
      </div>`;
  }
  if (stgIdx === 3 && s.domino && s.domino.active && !s.gameOver) {
    const left = Math.max(1, 3 - (s.domino.ticks || 0));
    alertHtml += `
      <div class="alert-banner">
        <div style="display:flex;align-items:center;gap:5px;">${icon("alert", "ico-sm")}<strong style="color:#ff8a94;">主帅全面夺权</strong> · 剩 <span class="mono">${left}</span> 回合反扑</div>
        <button class="btn btn-amber btn-xs" data-act="goto-tab" data-tab="staff">去反制</button>
      </div>`;
  }
  if (!s.coach && !s.gameOver) {
    alertHtml += `
      <div class="alert-banner" style="border-color:rgba(232,184,75,0.55);background:var(--amber-dim);">
        <div style="color:var(--amber);font-weight:700;display:flex;align-items:center;gap:5px;">${icon("users", "ico-sm")} 主帅空缺 · 请任命新帅或临时主帅</div>
        <button class="btn btn-amber btn-xs" data-act="open-modal" data-modal="hire">选帅</button>
      </div>`;
  }

  return `
    <header class="topbar">
      <div class="topbar-row1">
        <div class="topbar-club">
          <div class="crest crest-sm" style="background:${st.color};color:${st.ink};">${st.glyph}</div>
          <div style="min-width:0;">
            <div class="topbar-club-name">${esc(clubDisplayName(s.clubId, s.clubName))}</div>
            <div class="topbar-sub mono">S${s.season} · ${rd.code} ${esc(rd.phase)} · 战力 ${Engine.teamPower(s)}</div>
          </div>
        </div>
        <div class="topbar-actions">
          <button class="icon-pill ${s.ap > 0 ? "ap-pill" : "ap-empty"} mono" data-act="toggle-ap" title="本回合总监行动精力">${icon("bolt", "ico-sm")} AP ${s.ap}/${s.maxAp}</button>
          <button class="icon-pill ai-pill" data-act="open-modal" data-modal="ai">${icon("sparkle", "ico-sm")} 智囊</button>
          <button class="icon-btn" data-act="open-modal" data-modal="settings" aria-label="系统设置">${icon("settings")}</button>
        </div>
      </div>

      <div class="telemetry-strip">
        <div class="tel-box">
          <span class="tel-k"><span>排名</span><span class="mono">目标≤${s.board.target_max_rank}</span></span>
          <div class="tel-v mono" style="color:${rankColor}">${s.rank ? "#" + s.rank : "待开赛"}</div>
        </div>
        <div class="tel-box">
          <span class="tel-k"><span>可用现金</span>${locked > 0 ? `<span style="color:var(--crimson)">锁${locked}M</span>` : ""}</span>
          <div class="tel-v mono" style="color:var(--emerald)">€${Engine.usableCash(s)}M</div>
        </div>
        <div class="tel-box">
          <span class="tel-k"><span>FFP余量</span></span>
          <div class="tel-v mono" style="color:${ffpColor}">${fmtEurSigned(s.ffpMargin)}</div>
        </div>
        <button class="stage-badge stage-${stg.tone}" data-act="goto-tab" data-tab="staff" title="${esc(stg.note)}">
          <span class="sb-tag">${esc(stg.tag)}</span>
          <span class="sb-sub">实权</span>
        </button>
      </div>

      <div class="meters-row">
        <div class="meter">
          <div class="meter-head"><span>老板信任</span><strong class="mono">${Math.round(s.trust)}</strong></div>
          <div class="meter-track"><div class="meter-fill" style="width:${s.trust}%;background:${meterColor(s.trust, false)}"></div></div>
        </div>
        <div class="meter">
          <div class="meter-head"><span>主帅关系</span><strong class="mono">${s.coach ? coachRel : "—"}</strong></div>
          <div class="meter-track"><div class="meter-fill" style="width:${s.coach ? coachRel : 0}%;background:${meterColor(coachRel, false)}"></div></div>
        </div>
        <div class="meter">
          <div class="meter-head"><span>话语权</span><strong class="mono">${s.coach ? coachPower : 0}</strong></div>
          <div class="meter-track"><div class="meter-fill" style="width:${coachPower}%;background:${meterColor(coachPower, true)}"></div></div>
        </div>
        <div class="meter">
          <div class="meter-head"><span>更衣室</span><strong class="mono">${Math.round(s.lockerRoom)}</strong></div>
          <div class="meter-track"><div class="meter-fill" style="width:${s.lockerRoom}%;background:${meterColor(s.lockerRoom, false)}"></div></div>
        </div>
      </div>
      ${alertHtml}
    </header>`;
}

/* ============================================================
 * 2.5 总监主动行动面板（2 AP / 回合，所有禁用按钮附明确原因）
 * ============================================================ */
function renderApPanel(s) {
  if (s.round === 12 || s.gameOver) return "";
  const noAp = s.ap <= 0;
  const activeBuffs = [];
  if (s.mediaBuffs && s.mediaBuffs.saleBoost > 0)
    activeBuffs.push("挂牌报价 +15%");
  if (s.mediaBuffs && s.mediaBuffs.buyDiscount > 0)
    activeBuffs.push("买人要价 −10%");
  if (s.pendingScoutTrips && s.pendingScoutTrips.length)
    activeBuffs.push(`球探外出中 (${s.pendingScoutTrips.length})`);

  let inner = "";
  if (App.apExpanded) {
    const subTabs = `
      <div class="subtabs" style="margin-bottom:8px;">
        <button class="subtab ${App.apSub === "scout" ? "active" : ""}" data-act="ap-sub" data-sub="scout">${icon("compass", "ico-sm")} 挖宝</button>
        <button class="subtab ${App.apSub === "talk" ? "active" : ""}" data-act="ap-sub" data-sub="talk">${icon("users", "ico-sm")} 约谈</button>
        <button class="subtab ${App.apSub === "media" ? "active" : ""}" data-act="ap-sub" data-sub="media">${icon("megaphone", "ico-sm")} 舆论</button>
        <button class="subtab ${App.apSub === "board" ? "active" : ""}" data-act="ap-sub" data-sub="board">${icon("briefcase", "ico-sm")} 汇报</button>
      </div>`;

    let content = "";
    if (App.apSub === "scout") {
      content = `
        <div style="font-size:11.5px;color:var(--ink-secondary);margin-bottom:8px;">消耗 1 AP + €2M 派球探前往海外大区，<strong>下回合</strong>带回 1 名可谈判的新目标。每次考察会在真实候选与随机新生代之间交替；真实池发掘完后仍可继续派员，青训网络会一直产出新星。</div>
        <div class="ap-grid">
          ${SCOUT_REGIONS.map((r) => {
            const used = !!s.apUsesThisRound["scout_" + r.id];
            const poor = Engine.usableCash(s) + 0.001 < r.cost;
            const remaining = Engine.scoutRegionRemaining(s, r.id);
            const dis = noAp || used || poor;
            const why = noAp
              ? "本回合 AP 已用完"
              : used
                ? "本回合已派员前往"
                : poor
                  ? `可用现金不足 €${r.cost}M`
                  : "";
            const supplyLabel =
              remaining > 0
                ? `真实余 ${remaining} 人 · 新星常驻`
                : "真实池已尽 · 新星常驻";
            return `
              <button class="ap-act-btn" ${dis ? "disabled" : ""} data-act="ap-scout" data-id="${r.id}">
                <span class="ap-act-title"><span>${esc(r.name)}</span><span class="pill pill-ok mono">€${r.cost}M</span></span>
                <span class="ap-act-sub">${esc(why || r.desc)}</span>
                <span class="ap-act-sub mono">${supplyLabel}</span>
              </button>`;
          }).join("")}
        </div>`;
    } else if (App.apSub === "talk") {
      const selPid =
        App.talkPlayerId && Engine.findPlayer(s, App.talkPlayerId)
          ? App.talkPlayerId
          : s.squad[0]
            ? s.squad[0].player_id
            : "";
      const coachUsed = !!s.apUsesThisRound.talk_coach;
      const playerUsed = !!s.apUsesThisRound.talk_player;
      const coachDis = noAp || !s.coach || coachUsed;
      const coachWhy = noAp
        ? "本回合 AP 已用完"
        : !s.coach
          ? "帅位空缺"
          : coachUsed
            ? "本回合已约谈过主帅"
            : "";
      const pDis = noAp || !selPid || playerUsed;
      const pWhy = noAp
        ? "本回合 AP 已用完"
        : playerUsed
          ? "本回合已约谈过球员"
          : "";
      content = `
        <div style="font-size:11.5px;color:var(--ink-secondary);margin-bottom:6px;">约谈主帅（1 AP）</div>
        <div class="ap-grid" style="margin-bottom:9px;">
          <button class="ap-act-btn" ${coachDis ? "disabled" : ""} data-act="ap-talk-coach" data-mode="soothe">
            <span class="ap-act-title"><span>画饼安抚主帅</span><span class="pill">1 AP</span></span>
            <span class="ap-act-sub">${esc(coachWhy || "主帅关系 +7，话语权微升 +2")}</span>
          </button>
          <button class="ap-act-btn" ${coachDis ? "disabled" : ""} data-act="ap-talk-coach" data-mode="press">
            <span class="ap-act-title"><span>敲打施压限权</span><span class="pill">1 AP</span></span>
            <span class="ap-act-sub">${esc(coachWhy || "主帅话语权 −7，关系 −5，信任 +1")}</span>
          </button>
        </div>
        <div style="font-size:11.5px;color:var(--ink-secondary);margin-bottom:5px;">约谈队内球员（1 AP）</div>
        <select class="ap-select" id="ap-player-select">
          ${s.squad.map((p) => `<option value="${p.player_id}" ${p.player_id === selPid ? "selected" : ""}>${esc(p.name)}（${esc(p.position)} · 余${p.contract_years}年 · €${p.wage_k}K）</option>`).join("")}
        </select>
        <div class="ap-grid">
          <button class="ap-act-btn" ${pDis ? "disabled" : ""} data-act="ap-talk-player" data-mode="morale">
            <span class="ap-act-title"><span>安抚更衣室情绪</span><span class="pill">1 AP</span></span>
            <span class="ap-act-sub">${esc(pWhy || "倾听诉求，更衣室稳定 +6")}</span>
          </button>
          <button class="ap-act-btn" ${pDis ? "disabled" : ""} data-act="ap-talk-player" data-mode="probe">
            <span class="ap-act-title"><span>试探续约意向</span><span class="pill">1 AP</span></span>
            <span class="ap-act-sub">${esc(pWhy || "下次与该球员续约周薪要求 −8%")}</span>
          </button>
        </div>`;
    } else if (App.apSub === "media") {
      const poor = Engine.usableCash(s) + 0.001 < 3;
      const prPct = [0, 38, 64, 85][s.staff.pr.level];
      const ops = [
        {
          id: "hype_sale",
          title: "吹捧待售球员",
          desc: "下次挂牌出售报价整体 +15%",
        },
        {
          id: "pressure_buy",
          title: "向目标俱乐部施压",
          desc: "下次买人初始要价降低 10%",
        },
        {
          id: "hit_coach",
          title: "放风打压主帅",
          desc: `公关 Lv.${s.staff.pr.level} 胜率 ${prPct}%；低星失败有泄密伏笔`,
          needCoach: true,
        },
      ];
      content = `
        <div style="font-size:11.5px;color:var(--ink-secondary);margin-bottom:8px;">消耗 1 AP + €3M 公关费操盘足坛舆论。</div>
        <div class="option-list">
          ${ops
            .map((op) => {
              const used = !!s.apUsesThisRound["media_" + op.id];
              const noCoach = op.needCoach && !s.coach;
              const dis = noAp || poor || used || noCoach;
              const why = noAp
                ? "本回合 AP 已用完"
                : used
                  ? "本回合已操作过"
                  : noCoach
                    ? "帅位空缺"
                    : poor
                      ? "可用现金不足 €3M"
                      : "";
              return `
              <button class="ap-act-btn" ${dis ? "disabled" : ""} data-act="ap-media" data-id="${op.id}">
                <span class="ap-act-title"><span>${esc(op.title)}</span><span class="pill mono">1 AP · €3M</span></span>
                <span class="ap-act-sub">${esc(why || op.desc)}</span>
              </button>`;
            })
            .join("")}
        </div>`;
    } else {
      const half = s.round <= 6 ? "H1" : "H2";
      const used = !!s.boardReportHalf[half];
      const dis = noAp || used;
      const why = noAp
        ? "本回合 AP 已用完"
        : used
          ? `${half === "H1" ? "上半程(T1–T6)" : "下半程(T7–T11)"}额度已用完`
          : "";
      content = `
        <div style="font-size:11.5px;color:var(--ink-secondary);margin-bottom:8px;">每半程限 1 次（当前 ${half === "H1" ? "上半程" : "下半程"}），按排名与老板信任度审批。</div>
        <div class="ap-grid">
          <button class="ap-act-btn" ${dis ? "disabled" : ""} data-act="ap-board" data-id="cash">
            <span class="ap-act-title"><span>申请追加预算</span><span class="pill">1 AP</span></span>
            <span class="ap-act-sub">${esc(why || "争取 €8M–€14M 现金预算")}</span>
          </button>
          <button class="ap-act-btn" ${dis ? "disabled" : ""} data-act="ap-board" data-id="ffp">
            <span class="ap-act-title"><span>申请 FFP 宽限</span><span class="pill">1 AP</span></span>
            <span class="ap-act-sub">${esc(why || "争取 €8M–€15M FFP 合规额度")}</span>
          </button>
        </div>`;
    }
    inner = `<div class="ap-body">${subTabs}${content}</div>`;
  }

  return `
    <div class="ap-card">
      <button class="ap-header" data-act="toggle-ap">
        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
          <span class="card-title" style="font-size:13.5px;">${icon("bolt", "ico-sm")} 总监主动行动</span>
          <span class="pill ${s.ap > 0 ? "pill-ok" : ""} mono">精力 ${s.ap}/${s.maxAp} AP</span>
          ${activeBuffs.map((b) => `<span class="pill pill-ice">${esc(b)}</span>`).join("")}
        </div>
        <span style="color:var(--ink-muted);display:inline-flex;align-items:center;gap:3px;font-size:11.5px;">
          ${App.apExpanded ? "收起" : "展开"} ${icon(App.apExpanded ? "chevronUp" : "chevronDown", "ico-sm")}
        </span>
      </button>
      ${inner}
    </div>`;
}

/* ============================================================
 * 3. Tab 1 — 待办消息 (Inbox)
 * ============================================================ */
function renderInboxTab(s) {
  const rd = ROUND_INFO[s.round];
  const dots = Array.from({ length: 12 }, (_, idx) => {
    const n = idx + 1;
    const isWin = [3, 4, 8].includes(n);
    const cls = n < s.round ? "done" : n === s.round ? "now" : "";
    return `<div class="round-dot ${isWin ? "win" : ""} ${cls}" title="T${n}"></div>`;
  }).join("");

  let phaseCard = "";
  // 仅当赞助已到期或暴雷时在待办页展示赞助签约卡；开局既有赞助时只作简短提示，不锁推进
  if (!s.sponsor && s.round === 1) {
    phaseCard = renderInlineSponsorCard(
      s,
      "原赞助已到期：请签署新赛季胸前赞助",
    );
  } else if (s.round === 1 && s.sponsor && s.sponsor.isExisting) {
    phaseCard = `
      <div class="card">
        <div class="card-head">
          <span class="card-title">${icon("briefcase")} 赛季筹备参考（不阻断推进）</span>
          <span class="pill pill-ok">赞助存续中</span>
        </div>
        <p class="card-desc">既有胸前赞助（T09 尾款 €${s.sponsor.tailAmount}M）仍在生效期，无需强制重签；若想冲击更高赞助报价，可随时点击下方主动招商。</p>
        <button class="btn btn-ghost btn-sm" data-act="open-modal" data-modal="sponsor">主动寻觅新胸前赞助</button>
      </div>`;
  }

  // T02 主帅参考消息（不再打卡阻断）
  if (s.round === 2 && s.coach) {
    const w = Engine.coachWishes(s);
    phaseCard = `
      <div class="card">
        <div class="card-head">
          <span class="card-title">${icon("users")} 主帅备战备忘 · ${esc(s.coach.name)}</span>
          <span class="pill pill-ice">${esc(s.coach.tactic)}</span>
        </div>
        <p class="card-desc">当前体系契合度 <strong class="mono">${w.fitPct}%</strong>，主帅建议夏窗优先补强「<strong>${esc(w.weakPos)}</strong>」。此为参考简报，可直接用 AP 挖宝或顺畅推进至夏窗。</p>
        <div style="display:flex;gap:7px;flex-wrap:wrap;">
          ${!s.coachExtendedThisSeason && !s.coach.isInterim ? `<button class="btn btn-ghost btn-sm" data-act="extend-coach">提前续约+2年 (€3M · 关系+12 权-4)</button>` : ""}
          <button class="btn btn-ghost btn-sm" data-act="fire-coach">主动换帅 (违约金 €${s.coach.release_clause_m || 0}M)</button>
        </div>
      </div>`;
  }

  // T12 赛季审计单
  if (s.round === 12 && s.audit) {
    const a = s.audit;
    phaseCard = `
      <div class="card ${a.met ? "card-calm" : "card-danger"}">
        <div class="card-head">
          <div>
            <div class="card-title">${icon("trophy")} S${a.season} 赛季审计结算单</div>
            <div style="font-size:12px;color:var(--ink-secondary);margin-top:2px;">最终 <strong>第 ${a.finalRank} 名</strong> · 目标 ${esc(s.board.goal_label)} · 主帅：${esc(a.coachVerdict)}</div>
          </div>
          <div class="grade-stamp grade-${a.grade}">${a.grade}</div>
        </div>
        <div style="margin:8px 0;">
          ${a.notes.map((n) => `<div class="kv-row"><span>${esc(n)}</span></div>`).join("")}
          <div class="kv-row"><span>下赛季预计基础预算</span><strong class="mono" style="color:var(--emerald)">€${a.budgetNext}M</strong></div>
        </div>
        ${
          !s.gameOver
            ? `
          <div style="display:flex;flex-direction:column;gap:8px;margin-top:10px;">
            <button class="btn btn-primary btn-block" data-act="next-season">留任并携当前阵容进入 S${s.season + 1}</button>
            ${a.eliteOffer ? `<button class="btn btn-amber btn-block" data-act="accept-elite">接受豪门邀约：跳槽 ${esc(clubDisplayName(a.eliteOffer.clubId, a.eliteOffer.name))}（预算 €${a.eliteOffer.budget}M）</button>` : ""}
          </div>`
            : ""
        }
      </div>`;
  }

  // 活跃突发事件决策卡（所有选项统一默认边框）
  const eventCards = s.inboxEvents
    .map((ev) => {
      const evDef =
        ev.eventId === "__custom__" || ev.eventId === "academy_trial"
          ? null
          : EVENTS_DATA.find((x) => x.id === ev.eventId);
      const isFocused = App.focusEventUid === ev.uid;
      const opts = ev.options
        .map((o, idx) => {
          const defOpt = evDef ? evDef.options[idx] : null;
          let can = true;
          if (ev.eventId === "academy_trial" && idx === 0)
            can = usableCash(s) >= 2;
          if (defOpt && defOpt.can) {
            try {
              can = !!defOpt.can(s, ev.args || {});
            } catch (e) {
              can = false;
            }
          }
          if (
            ev.eventId === "__custom__" &&
            o.effects &&
            o.effects.cash < 0 &&
            Engine.usableCash(s) + 0.001 < Math.abs(o.effects.cash)
          )
            can = false;
          return `
        <button class="option-btn" ${can ? "" : "disabled"} data-act="resolve-event" data-uid="${ev.uid}" data-idx="${idx}">
          <span class="option-label">${idx + 1}. ${esc(o.label)}</span>
          <span class="option-hint">${esc(o.hint)}${can ? "" : "（不可用：当前预算或阵容人数不足）"}</span>
        </button>`;
        })
        .join("");
      return `
      <div class="card decision-card ${ev.isFlag ? "card-flag" : ev.isAI ? "card-ai" : "card-warn"} ${isFocused ? "pulse-focus" : ""}" data-ev-uid="${ev.uid}">
        <div class="card-head">
          <span class="card-title">${icon(ev.isFlag ? "flame" : ev.isAI ? "bolt" : "mail")} ${esc(ev.title)}</span>
          <span class="pill ${ev.isFlag ? "pill-danger" : ev.isAI ? "pill-ice" : "pill-warn"}">${esc(ev.tag)}</span>
        </div>
        <p class="card-desc">${esc(ev.text)}</p>
        <div class="option-list">${opts}</div>
      </div>`;
    })
    .join("");

  // 0 事件平静回合提示卡
  const calmCard =
    s.round >= 2 &&
    s.round <= 11 &&
    s.inboxEvents.length === 0 &&
    s.lastRoundEventCount === 0
      ? `
    <div class="card card-calm">
      <div class="card-head">
        <span class="card-title">${icon("check")} 本回合局势平稳（0 突发危机）</span>
        <span class="pill pill-ok">自由运营期</span>
      </div>
      <p class="card-desc" style="margin-bottom:0;">俱乐部运行顺畅。你可以展开上方「总监主动行动」用 2 点 AP 派球探挖宝、约谈核心或操盘媒体，也可直接推进至下一节点。</p>
    </div>`
      : "";

  // 本阶段比赛赛果
  let matchCard = "";
  if (s.lastWindow && s.lastWindow.round === s.round) {
    const lw = s.lastWindow;
    const rankDiff = lw.rankBefore ? lw.rankBefore - lw.rank : 0;
    const chips = lw.results
      .map(
        (r) => `
      <div class="match-chip ${r.result}">
        <span><span class="mono" style="color:var(--ink-muted)">R${r.round}</span> ${r.home ? "主" : "客"} ${esc(r.oppShort)}</span>
        <strong class="mono">${r.gf}-${r.ga} ${r.result === "W" ? "胜" : r.result === "D" ? "平" : "负"}</strong>
      </div>`,
      )
      .join("");
    matchCard = `
      <div class="card">
        <div class="card-head">
          <span class="card-title">${icon("ball")} 第 ${lw.from}–${lw.to} 轮战报 · ${lw.w}胜${lw.d}平${lw.l}负</span>
          <span class="pill ${rankDiff > 0 ? "pill-ok" : rankDiff < 0 ? "pill-danger" : ""} mono">第${lw.rank}名 ${rankDiff > 0 ? "升" + rankDiff : rankDiff < 0 ? "降" + Math.abs(rankDiff) : ""}</span>
        </div>
        <div class="match-chips">${chips}</div>
      </div>`;
  }

  // AI 总监智囊速报
  const aiRadar = FD_AI_API.analyzeState(s);
  const canGenAI =
    s.round >= 3 &&
    s.round <= 11 &&
    !s.gameOver &&
    s.aiBonusUsedRound !== s.round;
  const aiGenWhy =
    s.round < 3 || s.round > 11
      ? "T03–T11 开放"
      : s.aiBonusUsedRound === s.round
        ? "本轮已触发"
        : "";
  const aiStrip = `
    <div class="card card-ai">
      <div class="card-head">
        <span class="card-title">${icon("sparkle")} 总监智囊 · ${esc(aiRadar.headline)}</span>
        <span class="pill pill-ice">${App.aiConfig.enabled && App.aiConfig.apiKey ? "LLM" : "离线雷达"}</span>
      </div>
      <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:9px;">
        ${aiRadar.alerts.length ? `<div style="color:#ff9ba3;margin-bottom:4px;">• ${esc(aiRadar.alerts[0].text)}</div>` : ""}
        ${aiRadar.tips
          .slice(0, 2)
          .map((t) => `<div style="margin-bottom:3px;">• ${esc(t)}</div>`)
          .join("")}
      </div>
      <div style="display:flex;gap:7px;">
        <button class="btn btn-ice btn-sm" style="flex:1;" data-act="open-modal" data-modal="ai">${icon("inbox", "ico-sm")} 办公室面谈</button>
        <button class="btn btn-ghost btn-sm" style="flex:1;" ${canGenAI && !App.aiBusy ? "" : "disabled"} data-act="gen-ai-event">
          ${icon("bolt", "ico-sm")} ${App.aiBusy ? "生成中…" : aiGenWhy || "额外突发加戏"}
        </button>
      </div>
    </div>`;

  const newsHtml = s.news
    .slice()
    .reverse()
    .slice(0, 12)
    .map(
      (n) => `
    <div class="news-item ${n.tone}">
      <div class="news-meta"><span>${esc(n.tag)}</span><span class="mono">S${n.season} · T${String(n.round).padStart(2, "0")}</span></div>
      <div class="news-title">${esc(n.title)}</div>
      <div class="news-body">${esc(n.text)}</div>
    </div>`,
    )
    .join("");

  return `
    <div class="round-banner">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:3px;">
        <strong style="font-size:14.5px;">${rd.code} · ${esc(rd.title)}</strong>
        <span class="pill ${rd.window ? "pill-warn" : "pill-ok"}">${rd.window ? "转会窗开放" : esc(rd.phase)}</span>
      </div>
      <div style="font-size:12px;color:var(--ink-secondary);">${esc(rd.blurb)}</div>
      <div class="round-dots">${dots}</div>
    </div>
    ${renderApPanel(s)}
    ${phaseCard}
    ${eventCards}
    ${calmCard}
    ${matchCard}
    ${careerPanel(s)}
    ${aiStrip}
    <div class="section-heading"><span>俱乐部动态与赛后新闻</span><span class="mono">${s.news.length} 条</span></div>
    ${newsHtml || '<div class="card" style="color:var(--ink-muted);text-align:center;">暂无新动态</div>'}`;
}

function renderInlineSponsorCard(s, title) {
  const c = CLUB_BY_ID[s.clubId];
  const cfoMult = 1 + 0.06 * (s.staff.cfo.level - 1);
  const opts = SPONSOR_TIERS.map((t) => {
    const total = round1(
      c.finance.sponsor_deal_m *
        t.mult *
        cfoMult *
        (s.world.theme === "财政寒冬" ? 0.85 : 1),
    );
    const up = round1(total * 0.55),
      tail = round1(total - up);
    const toneCls =
      t.tone === "danger"
        ? "pill-danger"
        : t.tone === "gold"
          ? "pill-warn"
          : "pill-ok";
    return `
      <button class="option-btn" data-act="choose-sponsor" data-id="${t.id}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <span class="option-label" style="margin:0;">${esc(t.name)}</span>
          <span class="pill ${toneCls} mono">总 €${total}M</span>
        </div>
        <span class="option-hint">首付 €${up}M + T09 尾款 €${tail}M · 暴雷率 ${Math.round(t.risk * 100)}%｜${esc(t.pitch)}</span>
      </button>`;
  }).join("");
  return `
    <div class="card card-warn">
      <div class="card-head">
        <span class="card-title">${icon("briefcase")} ${esc(title)}</span>
        <span class="pill pill-ok">财务 Lv.${s.staff.cfo.level}</span>
      </div>
      <div class="option-list">${opts}</div>
    </div>`;
}

/* ============================================================
 * 4. Tab 2 — 阵容与转会（含周薪基础薪资口径说明 & 动态球探候选）
 * ============================================================ */
function renderTransferTab(s) {
  const open = Engine.isWindowOpen(s);
  const fitPct = Math.round(Engine.tacticFit(s) * 100);
  const wageTot = Engine.totalWage(s);
  const wagePct = Math.min(100, Math.round((wageTot / s.wageCap) * 100));
  const stage = Engine.powerStage(s);
  const pinnedId = Engine.coachPinnedTargetId(s);
  const allTargets = Engine.allMarketTargets(s);

  const summary = `
    <div class="card">
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:8px;" class="mono">
        <div><span class="club-stat-k">阵容基础分</span><strong style="font-size:16px;">${Engine.squadBase(s)}</strong></div>
        <div><span class="club-stat-k">战术契合度</span><strong style="font-size:16px;color:${fitPct >= 75 ? "var(--emerald)" : fitPct >= 55 ? "var(--amber)" : "var(--crimson)"}">${fitPct}%</strong></div>
        <div><span class="club-stat-k">球队战力</span><strong style="font-size:16px;color:var(--ice)">${Engine.teamPower(s)}</strong></div>
      </div>
      <div style="font-size:11.5px;display:flex;justify-content:space-between;color:var(--ink-muted);margin-bottom:4px;">
        <span>周薪总额 / 薪资帽${s.coach ? ` · 主帅「${esc(s.coach.tactic)}」` : ""}</span>
        <strong class="mono" style="color:${wageTot > s.wageCap ? "var(--crimson)" : "var(--ink-primary)"}">€${wageTot}K / €${s.wageCap}K</strong>
      </div>
      <div class="meter-track"><div class="meter-fill" style="width:${wagePct}%;background:${wageTot > s.wageCap ? "var(--crimson)" : wagePct > 90 ? "var(--amber)" : "var(--emerald)"}"></div></div>
      <div style="font-size:10.5px;color:var(--ink-muted);margin-top:5px;">口径说明：周薪总额含未展示的轮换替补与梯队基础薪资（€${round1(s.wageBase)}K/周）</div>
    </div>`;

  const switcher = `
    <div class="subtabs">
      <button class="subtab ${App.transferSub === "squad" ? "active" : ""}" data-act="transfer-sub" data-sub="squad">现役阵容 (${s.squad.length})</button>
      <button class="subtab ${App.transferSub === "market" ? "active" : ""}" data-act="transfer-sub" data-sub="market">
        转会市场 (${allTargets.length}) ${open ? '<span class="pill pill-ok" style="padding:1px 5px;font-size:10px;">开放</span>' : '<span class="pill" style="padding:1px 5px;font-size:10px;">休窗</span>'}
      </button>
    </div>`;

  let body = "";
  if (App.transferSub === "squad") {
    body = s.squad
      .slice()
      .sort((a, b) => b.ability - a.ability)
      .map((p) => {
        const fits = s.coach ? p.tactic_tags.includes(s.coach.tactic) : true;
        const rejected = Engine.coachRejectsPlayer(s, p);
        const injured = (p.injuredRounds || 0) > 0;
        const potentialText = Engine.prospectPotentialText(p);
        const lockedTrustee = stage >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT);
        const saleBlocked = !!s.saleBlocked[p.player_id];
        const canSell =
          open && s.squad.length > 4 && !lockedTrustee && !saleBlocked;
        const sellDisableReason = !open
          ? "仅夏/冬窗开放"
          : s.squad.length <= 4
            ? "至少保留4人"
            : lockedTrustee
              ? "阶段2主帅否决"
              : saleBlocked
                ? "本窗抬价谈崩"
                : "";
        const probed = !!(
          s.playerRenewalDiscount && s.playerRenewalDiscount[p.player_id]
        );
        return `
        <div class="player-card">
          <div class="player-top">
            <div>
              <div><span class="pos-tag">${esc(p.position)}</span><span class="player-name">${esc(p.name)}</span></div>
              <div class="player-meta mono">
                <span>${p.age}岁</span>
                <span>身价 €${p.market_value_m}M</span>
                <span>周薪 €${p.wage_k}K</span>
                <span style="color:${p.contract_years <= 1 ? "var(--crimson)" : "inherit"}">余 ${p.contract_years} 年</span>
              </div>
            </div>
            <div class="ovr-badge mono">
              <div class="ovr-num">${p.ability}</div>
              <div class="ovr-pot">潜 ${potentialText}</div>
            </div>
          </div>
          <div class="traits-row">
            <span class="pill">${esc(p.role_promise)}</span>
            <span class="pill ${fits ? "pill-ok" : "pill-warn"}">${fits ? "契合战术" : "战术不合"}</span>
            ${injured ? `<span class="pill pill-danger">伤缺 ${p.injuredRounds} 赛段</span>` : ""}
            ${rejected ? `<span class="pill pill-danger">遭主帅雪藏</span>` : ""}
            ${lockedTrustee ? `<span class="pill pill-danger">${icon("lock", "ico-sm")} 嫡系禁售</span>` : ""}
            ${probed ? `<span class="pill pill-ice">约谈压薪 −8%</span>` : ""}
            ${(p.traits || []).map((tr) => `<span class="pill">${esc(tr)}</span>`).join("")}
          </div>
          <div class="player-actions">
            <button class="btn btn-ghost btn-xs" data-act="start-renew" data-id="${p.player_id}">续约谈判</button>
            <button class="btn btn-ghost btn-xs" ${canSell ? "" : "disabled"} data-act="start-sell" data-id="${p.player_id}">
              ${canSell ? "挂牌出售" : `挂牌（${sellDisableReason}）`}
            </button>
          </div>
        </div>`;
      })
      .join("");
  } else {
    const scoutLv = s.staff.chief_scout.level;
    const medLv = s.staff.medical.level;
    const stageNotice =
      stage >= 3
        ? `<div class="card card-danger" style="font-size:12px;">主帅全面夺权中：自主买人审批权已被冻结，请先到「制服组」反制！</div>`
        : stage >= 2
          ? `<div class="card card-warn" style="font-size:12px;">权力瓜分阶段：50% 现金被冻结，目前可动用 <strong>€${Engine.usableCash(s)}M</strong>。</div>`
          : !open
            ? `<div class="card" style="font-size:12px;color:var(--ink-secondary);">转会窗目前关闭（仅 T03/T04 夏窗与 T08 冬窗开放买卖）。你可以先用 AP 派球探海外挖宝，提前充实市场目标！</div>`
            : "";

    const items = allTargets
      .map((t) => {
        const m = s.market[t.player_id];
        const ask = Engine.effectiveAskingFee(s, t);
        const isBargain = s.round === 8 && t.player_id === "mkt_04";
        const fits = s.coach ? t.tactic_tags.includes(s.coach.tactic) : false;
        const isPinned = pinnedId === t.player_id && !m.signed && !m.gone;
        const showTrap = scoutLv >= 2 && t.is_kickback_trap;
        const showInjury = medLv >= 2 && t.hidden_injury_risk;
        const blacklisted = m.blacklistWindow === Engine.currentWindowKey(s);
        const disabled =
          !open || stage >= 3 || m.signed || m.gone || blacklisted;
        const statusLabel = m.signed
          ? "已签入"
          : m.gone
            ? "加盟他队"
            : blacklisted
              ? "本窗已拉黑"
              : stage >= 3
                ? "主帅夺权禁用"
                : !open
                  ? "仅转会窗开放"
                  : "发起谈判";
        const potentialText = Engine.prospectPotentialText(t);

        return `
        <div class="player-card ${isPinned ? "pinned" : ""} ${showTrap ? "trap" : ""}" style="${m.signed || m.gone ? "opacity:0.52" : ""}">
          <div class="player-top">
            <div>
              <div><span class="pos-tag">${esc(t.position)}</span><span class="player-name">${esc(t.name)}</span></div>
              <div class="player-meta mono">
                <span>${t.age}岁</span>
                <span style="color:var(--amber)">要价 €${ask}M${isBargain ? " (冬窗65折)" : ""}</span>
                <span>期薪 €${t.desired_wage_k}K</span>
              </div>
            </div>
            <div class="ovr-badge mono">
              ${
                scoutLv >= 2
                  ? `<div class="ovr-num">${t.true_ability}</div><div class="ovr-pot">潜 ${potentialText}</div>`
                  : `<div class="ovr-num" style="font-size:14px;color:var(--amber)">${esc(t.scouted_ability_range)}</div><div class="ovr-pot">${t.potential_range ? `潜 ${potentialText}` : "Lv.2球探解锁"}</div>`
              }
            </div>
          </div>
          <div class="traits-row">
            ${t.scoutRegion ? `<span class="pill pill-ice">${esc(t.scoutRegion)}挖宝</span>` : ""}
            ${esc(scoutReport(t))} ${t.is_newgen ? '<span class="pill pill-ice">随机新生代</span>' : ""}
            <span class="pill ${fits ? "pill-ok" : ""}">${fits ? "契合主帅" : esc(t.tactic_tags.join("/"))}</span>
            <span class="pill">${esc(t.desired_role)}</span>
            ${isPinned ? `<span class="pill pill-warn">主帅钦点目标</span>` : ""}
            ${showTrap ? `<span class="pill pill-danger">球探预警：报价高于模型估值（公允€${t.fair_value_m}M）</span>` : ""}
            ${showInjury ? `<span class="pill pill-danger">医疗预警：隐藏旧伤风险</span>` : ""}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;">
            <span style="font-size:11px;color:var(--ink-muted);">耐心 ${pipsHtml(m.clubPatience, t.club_patience)}</span>
            <button class="btn ${disabled ? "btn-ghost" : "btn-primary"} btn-xs" ${disabled ? "disabled" : ""} data-act="start-buy" data-id="${t.player_id}">${statusLabel}</button>
          </div>
        </div>`;
      })
      .join("");
    body = stageNotice + items;
  }

  return summary + switcher + body;
}

/* ============================================================
 * 5. Tab 3 — 制服组与权谋
 * ============================================================ */
function renderStaffTab(s) {
  const stg = Engine.stageMeta(s);
  const pwr = s.coach ? Math.round(s.coach.power) : 0;

  let coachCard = "";
  if (s.coach) {
    const c = s.coach;
    const counters = [
      { kind: "media", ico: "megaphone", title: "媒体放风", cls: "" },
      { kind: "report", ico: "chart", title: "制服组报告", cls: "" },
      { kind: "bet", ico: "flag", title: "捧杀对赌", cls: "" },
      { kind: "fire", ico: "flame", title: "直接换帅", cls: "fire-card" },
    ]
      .map((item) => {
        const av = Engine.counterAvailability(s, item.kind);
        return `
        <button class="counter-card ${item.cls}" ${av.ok ? "" : "disabled"} data-act="counter" data-kind="${item.kind}">
          <span class="counter-title">${icon(item.ico, "ico-sm")} ${item.title}</span>
          <span class="counter-sub">${esc(av.ok ? av.label : `不可用：${av.reason}`)}</span>
        </button>`;
      })
      .join("");

    coachCard = `
      <div class="card ${pwr >= 70 ? "card-danger" : pwr >= 50 ? "card-warn" : ""}">
        <div class="card-head">
          <div>
            <div class="card-title">${icon("users")} 现任主帅 · ${esc(c.name)}</div>
            <div style="font-size:11.5px;color:var(--ink-muted);margin-top:2px;">战术「${esc(c.tactic)}」 · 执教 <strong class="mono">${c.ability}</strong> · 野心 <strong class="mono">${c.ambition}</strong> · 余 <strong class="mono">${c.contract_years}年</strong></div>
          </div>
          <span class="pill ${pwr >= 70 ? "pill-danger" : pwr >= 50 ? "pill-warn" : "pill-ok"}">${esc(stg.name)}</span>
        </div>
        <div style="font-size:12px;color:var(--ink-secondary);">${esc(c.archetype_hint)}</div>

        <div class="power-gauge">
          <div style="display:flex;justify-content:space-between;font-size:11.5px;">
            <strong>实权博弈仪 · 主帅话语权</strong>
            <span class="mono" style="font-weight:800;color:${meterColor(pwr, true)}">${pwr} / 100</span>
          </div>
          <div class="gauge-track">
            <div class="g-seg-0"></div><div class="g-seg-1"></div><div class="g-seg-2"></div><div class="g-seg-3"></div>
            <div class="gauge-needle" style="left:${clamp(pwr, 2, 98)}%;"></div>
          </div>
          <div class="gauge-labels mono"><span>0 正常</span><span>50 施压</span><span>70 瓜分</span><span>90 夺权</span></div>
          <div style="font-size:11.5px;color:var(--ink-secondary);margin-top:6px;">${esc(stg.note)}</div>
          ${s.bet && s.bet.active ? `<div class="pill pill-warn" style="margin-top:6px;">战绩对赌生效中（下一赛段结算）</div>` : ""}
          ${s.backedCoach ? `<div class="pill pill-warn" style="margin-top:6px;">死保主帅考察期中（下一赛段考核）</div>` : ""}
          ${c.relation < 30 ? `<div class="pill pill-danger" style="margin-top:6px;">主帅关系 < 30：正雪藏你签下的新援</div>` : ""}
        </div>

        <div class="section-heading" style="margin-top:8px;"><span>总监 4 大反制与反夺权手段</span></div>
        <div class="counter-grid">${counters}</div>
        ${
          !c.isInterim && !s.coachExtendedThisSeason
            ? `
          <button class="btn btn-ghost btn-sm btn-block" style="margin-top:8px;" ${Engine.usableCash(s) >= 3 ? "" : "disabled"} data-act="extend-coach">提前续约 2 年 (€3M · 关系 +12，话语权 −4)${Engine.usableCash(s) < 3 ? " · 现金不足" : ""}</button>`
            : ""
        }
      </div>`;
  } else {
    coachCard = `
      <div class="card card-warn">
        <div class="card-head"><span class="card-title">${icon("users")} 帅位空缺 · 请任命新帅</span></div>
        <p class="card-desc">当前阵容最契合的战术流派为 <strong>「${esc(bestFitTactic(s))}」</strong>。</p>
        <button class="btn btn-amber btn-block" data-act="open-modal" data-modal="hire">打开自由身教练市场</button>
      </div>`;
  }

  let youthCard = "";
  if (s.world.legacy && s.youthProspect) {
    const y = s.youthProspect;
    const sellEst = Engine.prospectSaleValue(y);
    const potentialText = Engine.prospectPotentialText(y);
    const fullSquad = s.squad.length >= 30;
    youthCard = `
      <div class="card">
        <div class="card-head">
          <span class="card-title">${icon("sprout")} 本季青训产出 · ${esc(y.name)}</span>
          <span class="pill pill-ok mono">潜力评估 ${potentialText}</span>
        </div>
        <div style="font-size:12px;color:var(--ink-secondary);margin-bottom:9px;">
          ${y.age}岁 · ${esc(y.position)} · 能力 <strong class="mono">${y.ability}</strong> · 青训合同周薪 <strong class="mono">€${y.wage_k}K</strong> · ${esc(y.tactic_tags.join(" / "))}
        </div>
        <div style="display:flex;gap:7px;">
          <button class="btn btn-primary btn-sm" style="flex:1;" ${fullSquad ? "disabled" : ""} data-act="promote-youth">${fullSquad ? "一线队已满(30人)" : "破格提拔进一线队"}</button>
          <button class="btn btn-ghost btn-sm" style="flex:1;" data-act="sell-youth">套现 €${sellEst}M (100%纯利)</button>
        </div>
      </div>`;
  }

  const staffRows = STAFF_KEYS.map((k) => {
    const m = STAFF_META[k],
      st = s.staff[k];
    const nextCost = st.level < 3 ? STAFF_UPGRADE_COST[st.level + 1] : null;
    const canUp = nextCost != null && Engine.usableCash(s) + 0.001 >= nextCost;
    return `
      <div class="staff-row">
        <div style="flex:1;min-width:0;">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong>${esc(m.label)}</strong>
            ${starsHtml(st.level)}
            <span class="pill">${esc(st.name)} · ${esc(st.trait)}</span>
          </div>
          <div style="font-size:11.5px;color:var(--ink-muted);margin-top:3px;">${esc(m.desc)}</div>
        </div>
        ${
          nextCost != null
            ? `<button class="btn btn-ghost btn-xs" ${canUp ? "" : "disabled"} data-act="upgrade-staff" data-key="${k}" title="${canUp ? "" : "可用现金不足"}">${canUp ? `升${st.level + 1}星 €${nextCost}M` : `需 €${nextCost}M`}</button>`
            : `<span class="pill pill-ok">满级</span>`
        }
      </div>`;
  }).join("");

  const staffMarket = Array.isArray(s.staffMarket) ? s.staffMarket : [];
  const marketGroups = STAFF_KEYS.map((k) => {
    const meta = STAFF_META[k],
      incumbent = s.staff[k];
    const list = staffMarket.filter((c) => c.role === k);
    const candidates = list.length
      ? list
          .map((c) => {
            const affordable = Engine.usableCash(s) + 0.001 >= c.signing_fee_m;
            const change =
              c.level > incumbent.level
                ? `<span class="pill pill-ok">Lv.+${c.level - incumbent.level}</span>`
                : c.level < incumbent.level
                  ? '<span class="pill pill-warn">降档</span>'
                  : "";
            return `
        <div class="staff-market-candidate">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
            <div style="min-width:0;">
              <strong>${esc(c.name)}</strong> <span class="stars">${"★".repeat(c.level)}${"☆".repeat(3 - c.level)}</span> ${change}
              <div class="mono" style="font-size:11px;color:var(--ink-secondary);margin-top:2px;">Lv.${c.level} · ${esc(c.trait)}</div>
            </div>
            <strong class="mono" style="color:var(--amber);white-space:nowrap;">€${c.signing_fee_m}M</strong>
          </div>
          <div style="font-size:11.5px;color:var(--ink-muted);margin:5px 0 7px;">${esc(c.flavor || "履历扎实的制服组候选人。")}</div>
          <button class="btn btn-primary btn-xs btn-block" ${affordable ? "" : "disabled"} data-act="hire-staff-candidate" data-id="${esc(c.id)}">
            ${affordable ? `聘任并接替 ${esc(incumbent.name)}（−€${c.signing_fee_m}M）` : `可用现金不足（需 €${c.signing_fee_m}M）`}
          </button>
        </div>`;
          })
          .join("")
      : '<div class="staff-market-empty">本岗位本期已完成换血，下赛季刷新新的候选人。</div>';
    return `
      <details class="staff-market-group">
        <summary>
          <span class="staff-market-summary">
            <strong>${esc(meta.label)}</strong>
            <span>现任 ${esc(incumbent.name)} · Lv.${incumbent.level}</span>
          </span>
          <span class="pill ${list.length ? "pill-ice" : ""}">${list.length ? `${list.length} 位候选` : "已换血"} <span class="staff-market-arrow">▾</span></span>
        </summary>
        ${candidates}
      </details>`;
  }).join("");
  const staffMarketCard = `
    <div class="card">
      <div class="card-head">
        <span class="card-title">${icon("briefcase")} 制服组人才市场</span>
        <span class="pill">每季刷新</span>
      </div>
      <p class="card-desc">每赛季更新一批自由身制服组人选；聘任会直接接替现任并花费签约费，每岗本期只能签下一人。点击岗位展开候选人，新生代教练则会在选帅中心与真实名帅同场竞争。</p>
      <div class="staff-market-list">${marketGroups}</div>
    </div>`;

  return `
    ${coachCard}
    ${s.world.legacy ? youthCard : ""}${academyPanel(s)}
    <div class="card">
      <div class="card-head">
        <span class="card-title">${icon("staff")} 俱乐部 5 大制服组</span>
        <span class="mono" style="font-size:11.5px;color:var(--ink-muted);">可用 €${Engine.usableCash(s)}M</span>
      </div>
      ${staffRows}
    </div>
    ${staffMarketCard}`;
}

/* ============================================================
 * 6. Tab 4 — 积分与财报（修复 #11 准确分区色条、换帅虚线、底部图例）
 * ============================================================ */
function renderFinanceTab(s) {
  const switcher = `
    <div class="subtabs">
      <button class="subtab ${App.financeSub === "table" ? "active" : ""}" data-act="finance-sub" data-sub="table">联赛积分榜</button>
      <button class="subtab ${App.financeSub === "ledger" ? "active" : ""}" data-act="finance-sub" data-sub="ledger">财报与赞助</button>
      <button class="subtab ${App.financeSub === "career" ? "active" : ""}" data-act="finance-sub" data-sub="career">生涯履历</button>
    </div>`;

  let body = "";
  if (App.financeSub === "table") {
    const rows = Engine.standings(s);
    const sackRank = s.board.sack_trigger_rank;
    const trs = rows
      .map((r) => {
        // 精确分区：#1 冠军金、#2–4 欧冠翠绿、#5–6 欧联冰蓝、#7–17 无色、仅 #18–20 降级红！
        const barColor =
          r.rank === 1
            ? "var(--amber)"
            : r.rank <= 4
              ? "var(--emerald)"
              : r.rank <= 6
                ? "var(--ice)"
                : r.rank >= 18
                  ? "var(--crimson)"
                  : "transparent";
        const sackDivider =
          r.rank === sackRank
            ? `
        <tr class="sack-line-row">
          <td colspan="6"><div class="sack-line-label">董事会换帅警戒线（第 ${sackRank} 名及以后解锁紧急解雇）</div></td>
        </tr>`
            : "";
        return `${sackDivider}
        <tr class="${r.isPlayer ? "me" : ""}">
          <td class="mono"><span class="rank-dot" style="background:${barColor}"></span>${r.rank}</td>
          <td>${esc(r.isPlayer ? clubDisplayName(s.clubId, s.clubName) : r.name)}</td>
          <td class="num mono">${r.p}</td>
          <td class="num mono">${r.w}/${r.d}/${r.l}</td>
          <td class="num mono">${r.gd > 0 ? "+" + r.gd : r.gd}</td>
          <td class="num mono"><strong>${r.pts}</strong></td>
        </tr>`;
      })
      .join("");
    body = `
      <div class="card" style="padding:10px;">
        <div class="card-head" style="padding:0 3px;">
          <span class="card-title">${icon("trophy")} ${esc(s.league)} 20 队实时积分榜</span>
          <span class="pill pill-ok">目标 ≤ 第${s.board.target_max_rank}名</span>
        </div>
        ${s.pointsDeducted ? `<div class="pill pill-danger" style="margin-bottom:7px;">FFP 违规累计扣分：−${s.pointsDeducted} 分</div>` : ""}
        <table class="standings-table">
          <thead><tr><th>#</th><th>球队</th><th class="num">赛</th><th class="num">胜/平/负</th><th class="num">净胜</th><th class="num">积分</th></tr></thead>
          <tbody>${trs}</tbody>
        </table>
        <div class="table-legend">
          <span class="legend-item"><span class="legend-swatch" style="background:var(--amber)"></span>冠军 (#1)</span>
          <span class="legend-item"><span class="legend-swatch" style="background:var(--emerald)"></span>欧冠区 (1–4)</span>
          <span class="legend-item"><span class="legend-swatch" style="background:var(--ice)"></span>欧联区 (5–6)</span>
          <span class="legend-item"><span class="legend-dash"></span>换帅警戒线</span>
          <span class="legend-item"><span class="legend-swatch" style="background:var(--crimson)"></span>降级区 (18–20)</span>
        </div>
      </div>`;
  } else if (App.financeSub === "ledger") {
    const pb = Engine.powerBreakdown(s);
    const locked = Engine.lockedBudget(s);
    const canSpon = Engine.canChangeSponsor(s);
    body = `
      <div class="card">
        <div class="card-head"><span class="card-title">${icon("chart")} 比赛战力演算公式（透明）</span><strong class="mono" style="color:var(--ice)">${pb.power}</strong></div>
        <div class="formula-box mono">
          综合战力 = 基础分(${pb.base}) × (0.7 + 0.3 × 契合 ${(pb.fit * 100).toFixed(0)}%) × (0.8 + 0.2 × 更衣室 ${Math.round(pb.locker)}%) + 主帅(${pb.coachAbility}) ± 爆冷(−8~+8)
        </div>
      </div>
      <div class="card">
        <div class="card-head"><span class="card-title">${icon("briefcase")} 财政与 FFP 审计账本</span></div>
        <div class="kv-row"><span>俱乐部总现金</span><strong class="mono">€${round1(s.cash)}M</strong></div>
        <div class="kv-row"><span>可自主支配预算${locked > 0 ? "（阶段2锁50%）" : ""}</span><strong class="mono" style="color:var(--emerald)">€${Engine.usableCash(s)}M</strong></div>
        <div class="kv-row"><span>周薪总额 / 薪资帽</span><strong class="mono" style="color:${Engine.wageRoom(s) < 0 ? "var(--crimson)" : "var(--ink-primary)"}">€${Engine.totalWage(s)}K / €${s.wageCap}K</strong></div>
        <div class="kv-row"><span>其中轮换与梯队基础周薪</span><strong class="mono" style="color:var(--ink-muted)">€${round1(s.wageBase)}K</strong></div>
        <div class="kv-row"><span>FFP 财政公平安全余量</span><strong class="mono" style="color:${s.ffpMargin < 0 ? "var(--crimson)" : s.ffpMargin <= 12 ? "var(--amber)" : "var(--emerald)"}">${fmtEurSigned(s.ffpMargin)}</strong></div>
        <div class="kv-row"><span>本季转会支出 / 收入</span><strong class="mono">-€${s.seasonStats.bought}M / +€${s.seasonStats.sold}M</strong></div>
        <div class="kv-row"><span>胸前赞助状态</span><strong style="font-size:12px;">${s.sponsor ? `${esc(s.sponsor.name)} (${s.sponsor.collapsed ? "已暴雷" : s.sponsor.tailPaid ? "全款结清" : "T09 尾款 €" + s.sponsor.tailAmount + "M"})` : "已到期"}</strong></div>
        <div style="margin-top:9px;">
          <button class="btn btn-ghost btn-sm btn-block" ${canSpon ? "" : "disabled"} data-act="open-modal" data-modal="sponsor">
            ${canSpon ? "主动寻觅 / 更换胸前赞助商" : "本赛季已签新赞助或已过 T09 招商期"}
          </button>
        </div>
      </div>
      <div class="card">
        <div class="card-head"><span class="card-title">${icon("mail")} 下赛季待收分期与二转分成</span></div>
        ${
          s.receivables.length
            ? s.receivables
                .map(
                  (r) =>
                    `<div class="kv-row"><span>${esc(r.playerName)} · ${esc(r.buyer)}</span><strong class="mono" style="color:var(--emerald)">+€${r.amount}M (S${r.dueSeason})</strong></div>`,
                )
                .join("")
            : '<div style="font-size:12px;color:var(--ink-muted);">暂无待收尾款。出售年轻球员时可选「30% 二转分成」积累长线收益。</div>'
        }
      </div>`;
  } else {
    body = `
      <div class="card">
        <div class="card-head"><span class="card-title">${icon("trophy")} 总监生涯统计</span></div>
        <div class="kv-row"><span>已完整执掌赛季</span><strong class="mono">${s.career.seasons} 季</strong></div>
        <div class="kv-row"><span>联赛冠军次数</span><strong class="mono" style="color:var(--amber)">${s.career.titles} 冠</strong></div>
        <div class="kv-row"><span>历史最佳排名</span><strong class="mono">${s.career.bestRank ? "第 " + s.career.bestRank + " 名" : "—"}</strong></div>
        <div class="kv-row"><span>执掌过的俱乐部</span><span>${esc((s.career.clubs || []).join("、"))}</span></div>
      </div>
      <div class="card">
        <div class="card-head"><span class="card-title">${icon("flag")} 历届赛季战绩墙</span></div>
        ${
          s.history.length
            ? s.history
                .slice()
                .reverse()
                .map(
                  (h) =>
                    `<div class="kv-row"><span>S${h.season} · ${esc(h.club)}（${esc(h.league)}）</span><strong class="mono">第${h.finalRank}名 · 评级 ${h.grade}</strong></div>`,
                )
                .join("")
            : '<div style="font-size:12px;color:var(--ink-muted);">完成首个完整赛季（T12）后将记入荣誉墙。</div>'
        }
      </div>`;
  }

  return switcher + body;
}

/* ============================================================
 * 7. 底部抽屉弹窗（SVG 关闭按钮 + 模糊/精确底价切换 + 统一边框）
 * ============================================================ */
function renderNegotiationModal(s) {
  const v = Engine.negotiationView(s);
  if (!v || v.broken) return "";
  const neg = v.neg,
    b = v.base;
  const isBuy = neg.mode === "buy";
  const showExact = !!App.pref.showExactPrice;

  let body = "";
  if (neg.field === "club") {
    const pct = Math.min(
      100,
      Math.round((v.clubValue / Math.max(1, v.askingFee)) * 100),
    );
    body = `
      <div class="patience-row">
        <span>阶段 1/2：俱乐部转会费博弈</span>
        <span>对方耐心 ${pipsHtml(neg.clubPatience, 3)}</span>
      </div>
      <div class="quote-bubble">${esc(neg.lastQuote)}</div>
      <div class="field-block">
        <div class="field-top"><span>固定转会费（首付现金）</span><strong class="mono" style="color:var(--emerald)" data-live="fixedFee">€${neg.fixedFee}M</strong></div>
        <div class="stepper-row">
          <button class="step-btn" data-act="neg-step" data-field="fixedFee" data-delta="-2">−</button>
          <input type="range" min="0" max="${Math.max(90, Math.ceil(v.askingFee * 1.3))}" step="0.5" value="${neg.fixedFee}" data-act="neg-range" data-field="fixedFee" />
          <button class="step-btn" data-act="neg-step" data-field="fixedFee" data-delta="2">+</button>
        </div>
      </div>
      <div class="field-block">
        <div class="toggle-row">
          <div>
            <div style="font-size:12.5px;font-weight:700;">浮动奖金条款（进前四追加 €8M）</div>
            <div style="font-size:11px;color:var(--ink-muted);">用未来成绩承诺折抵当下现金首付</div>
          </div>
          <button class="switch-pill ${neg.bonus ? "on" : ""}" data-act="neg-toggle" data-field="bonus">${neg.bonus ? "已勾选" : "未勾选"}</button>
        </div>
      </div>
      <div class="field-block">
        <div class="field-top"><span>二次转会分成条款</span><strong class="mono" data-live="sellOn">${neg.sellOn}%</strong></div>
        <div class="stepper-row">
          <button class="step-btn" data-act="neg-step" data-field="sellOn" data-delta="-5">−</button>
          <input type="range" min="0" max="20" step="5" value="${neg.sellOn}" data-act="neg-range" data-field="sellOn" />
          <button class="step-btn" data-act="neg-step" data-field="sellOn" data-delta="5">+</button>
        </div>
      </div>
      <div class="card" style="margin-top:8px;">
        ${
          showExact
            ? `
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:5px;">
            <span>新手模式 · 综合估值 / 要价</span>
            <strong class="mono" data-live="clubVal" style="color:${v.clubValue >= v.askingFee ? "var(--emerald)" : "var(--amber)"}">€${v.clubValue}M / €${v.askingFee}M</strong>
          </div>
          <div class="meter-track"><div class="meter-fill" data-live-bar="clubVal" style="width:${pct}%;background:${v.clubValue >= v.askingFee ? "var(--emerald)" : "var(--amber)"}"></div></div>`
            : `<div style="display:flex;justify-content:space-between;font-size:12px;">
            <span>对方参考要价</span>
            <strong class="mono" style="color:var(--amber)">€${v.askingFee}M（可在设置开启底价参考）</strong>
          </div>`
        }
        <div style="font-size:11px;color:var(--ink-muted);margin-top:5px;">可动用现金：€${v.usable}M</div>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-ghost" style="flex:0.4;" data-act="neg-cancel">退出</button>
        <button class="btn btn-primary" style="flex:1;" data-act="neg-submit-club">向对方提交报价</button>
      </div>`;
  } else if (neg.field === "contract") {
    const isMaxRole = neg.role === ROLES[0];
    const wageColor = showExact
      ? neg.wage >= v.requiredWage
        ? "var(--emerald)"
        : "var(--amber)"
      : "var(--ink-primary)";
    body = `
      <div class="patience-row">
        <span>${isBuy ? "阶段 2/2：球员与经纪人合同博弈" : "队内续约谈判"}</span>
        <span>经纪人耐心 ${pipsHtml(neg.agentPatience, 3)}</span>
      </div>
      <div class="quote-bubble">${esc(neg.lastQuote)}</div>
      <div class="field-block">
        <div class="field-top">
          <span>周薪报价（薪资帽余 €${Engine.wageRoom(s)}K）</span>
          <strong class="mono" data-live="wage" style="color:${wageColor}">€${neg.wage}K/周${showExact ? ` / 底线€${v.requiredWage}K` : ""}</strong>
        </div>
        <div class="stepper-row">
          <button class="step-btn" data-act="neg-step" data-field="wage" data-delta="-1">−</button>
          <input type="range" min="5" max="${v.maxWage}" step="0.1" value="${neg.wage}" data-act="neg-range" data-field="wage" />
          <button class="step-btn" data-act="neg-step" data-field="wage" data-delta="1">+</button>
        </div>
      </div>
      <div class="field-block">
        <div class="field-top"><span>合同年限</span><strong class="mono" data-live="years">${neg.years} 年</strong></div>
        <div class="stepper-row">
          <button class="step-btn" data-act="neg-step" data-field="years" data-delta="-1">−</button>
          <input type="range" min="1" max="5" step="1" value="${neg.years}" data-act="neg-range" data-field="years" />
          <button class="step-btn" data-act="neg-step" data-field="years" data-delta="1">+</button>
        </div>
      </div>
      <div class="field-block">
        <div class="field-top"><span>队内定位承诺（${isMaxRole ? "当前已达最高档" : "提高定位可压低周薪"}）</span></div>
        <div class="role-grid">
          ${ROLES.map((r) => `<button class="choice-chip ${neg.role === r ? "active" : ""}" data-act="neg-role" data-role="${r}">${esc(r)}</button>`).join("")}
        </div>
      </div>
      <div class="field-block">
        <div class="toggle-row" style="margin-bottom:8px;">
          <div>
            <div style="font-size:12.5px;font-weight:700;">加入解约金条款</div>
            <div style="font-size:11px;color:var(--ink-muted);">允许跳槽通道，可压低约 8% 周薪</div>
          </div>
          <button class="switch-pill ${neg.releaseClause ? "on" : ""}" data-act="neg-toggle" data-field="releaseClause">${neg.releaseClause ? "已加入" : "不加入"}</button>
        </div>
        <div class="field-top" style="margin-top:6px;">
          <span>经纪人签字费 / 佣金（劝降薪）</span>
          <strong class="mono" data-live="commission">€${neg.commission}M</strong>
        </div>
        <div class="stepper-row">
          <button class="step-btn" data-act="neg-step" data-field="commission" data-delta="-1">−</button>
          <input type="range" min="0" max="8" step="0.5" value="${neg.commission}" data-act="neg-range" data-field="commission" />
          <button class="step-btn" data-act="neg-step" data-field="commission" data-delta="1">+</button>
        </div>
      </div>
      <div style="font-size:11.5px;color:var(--ink-secondary);margin-bottom:10px;display:flex;justify-content:space-between;">
        <span>立即支付现金：<strong class="mono" data-live="totalCash">€${v.totalCash}M</strong></span>
        <span>可用现金：<strong class="mono" style="color:${v.usable >= v.totalCash ? "var(--emerald)" : "var(--crimson)"}">€${v.usable}M</strong></span>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-ghost" style="flex:0.4;" data-act="neg-cancel">退出</button>
        <button class="btn btn-primary" style="flex:1;" data-act="neg-submit-contract">提交个人合同</button>
      </div>`;
  } else if (neg.field === "medical") {
    const disc = round1(neg.fixedFee * 0.6);
    body = `
      <div class="card card-danger">
        <div class="card-head"><span class="card-title">${icon("medical")} 体检突发旧伤警报</span><span class="pill pill-danger">医疗 Lv.${s.staff.medical.level}</span></div>
        <p class="card-desc">${esc(neg.lastQuote)}</p>
        <div class="option-list">
          <button class="btn btn-amber btn-block" data-act="neg-med-discount">借伤病压价 40% 赌一把（€${disc}M · 埋旧伤伏笔）</button>
          <button class="btn btn-danger btn-block" data-act="neg-med-abort">紧急叫停交易，保住预算</button>
        </div>
      </div>`;
  } else {
    body = `
      <div class="card card-danger">
        <div class="card-head"><span class="card-title">${icon("alert")} 谈判破裂</span></div>
        <p class="card-desc">${esc(neg.lastQuote)}</p>
        <button class="btn btn-ghost btn-block" data-act="neg-cancel">返回</button>
      </div>`;
  }

  return `
    <div class="modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-head">
          <div>
            <div class="modal-title">${icon("handshake")} ${isBuy ? "引援谈判" : "续约谈判"} · ${esc(b.name)}</div>
            <div style="font-size:11.5px;color:var(--ink-muted);">${esc(b.position)} · ${b.age}岁 · 期望定位「${esc(b.desiredRole)}」</div>
          </div>
          <button class="icon-btn" data-act="neg-cancel" aria-label="关闭">${icon("close")}</button>
        </div>
        <div class="modal-body scroll-thin">${body}</div>
      </div>
    </div>`;
}

function renderListingModal(s) {
  const l = s.listing;
  if (!l) return "";
  const cfoProb = [0, 38, 65, 88][s.staff.cfo.level] || 38;
  return `
    <div class="modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-head">
          <div>
            <div class="modal-title">${icon("tag")} 挂牌出售 · ${esc(l.playerName)}</div>
            <div style="font-size:11.5px;color:var(--ink-muted);">评估身价 €${l.value}M${l.hypeApplied ? " · 媒体造势已 +15%" : ""} · 收到 ${l.offers.length} 份报价</div>
          </div>
          <button class="icon-btn" data-act="sell-cancel" aria-label="关闭">${icon("close")}</button>
        </div>
        <div class="modal-body scroll-thin">
          <div style="margin-bottom:10px;">
            <button class="btn btn-amber btn-sm btn-block" ${l.raised ? "disabled" : ""} data-act="sell-raise">
              ${l.raised ? "本轮已尝试过抬价" : `财务主管反向抬价 +15%（Lv.${s.staff.cfo.level} 成功率 ${cfoProb}% · 失败谈崩）`}
            </button>
          </div>
          <div class="option-list">
            ${l.offers
              .map(
                (o) => `
              <div class="card" style="margin-bottom:0;">
                <div class="card-head">
                  <span class="card-title">${esc(o.buyer)} · ${esc(o.label)}</span>
                  <strong class="mono" style="color:var(--emerald)">€${o.total}M</strong>
                </div>
                <div class="card-desc" style="margin-bottom:8px;">${esc(o.desc)}</div>
                <button class="btn btn-primary btn-sm btn-block" data-act="sell-accept" data-id="${o.id}">接受此报价</button>
              </div>`,
              )
              .join("")}
          </div>
        </div>
      </div>
    </div>`;
}

function renderHireModal(s) {
  const fitBest = bestFitTactic(s);
  const cards = Engine.coachMarket(s)
    .map((c) => {
      const canAfford = s.cash + 0.001 >= c.asking_wage_m_year;
      return `
      <div class="card">
        <div class="card-head">
          <div>
            <div class="card-title">${esc(c.name)} ${c.is_newgen ? '<span class="pill pill-ice">新生代少帅</span>' : ""} ${c.tactic === fitBest ? '<span class="pill pill-ok">最契合现阵</span>' : ""}</div>
            <div style="font-size:11.5px;color:var(--ink-muted);">战术「${esc(c.tactic)}」</div>
          </div>
          <strong class="mono" style="color:var(--amber)">年薪 €${c.asking_wage_m_year}M</strong>
        </div>
        <p class="card-desc">${esc(c.archetype_hint)}</p>
        <div class="traits-row mono">
          <span class="pill pill-ok">执教 ${c.ability}</span>
          <span class="pill">野心 ${c.ambition}</span>
          <span class="pill ${c.initial_power >= 50 ? "pill-warn" : ""}">初始话语权 ${c.initial_power}</span>
          <span class="pill">违约金 €${c.release_clause_m}M</span>
        </div>
        <button class="btn btn-primary btn-sm btn-block" ${canAfford ? "" : "disabled"} data-act="hire-coach" data-id="${c.coach_id}">
          ${canAfford ? `签约 ${esc(c.name)}（−€${c.asking_wage_m_year}M）` : `现金不足（需 €${c.asking_wage_m_year}M）`}
        </button>
      </div>`;
    })
    .join("");

  return `
    <div class="modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-head">
          <div class="modal-title">${icon("users")} 选帅中心 · 自由身教练市场</div>
          <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
        </div>
        <div class="modal-body scroll-thin">
          ${cards}
          <button class="btn btn-ghost btn-block" data-act="hire-interim">启用免费临时主帅 · 助教团过渡（话语权 6 · 免费）</button>
        </div>
      </div>
    </div>`;
}

function renderSponsorModal(s) {
  return `
    <div class="modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-head">
          <div class="modal-title">${icon("briefcase")} 胸前赞助商业谈判</div>
          <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
        </div>
        <div class="modal-body scroll-thin">
          ${renderInlineSponsorCard(s, "选择新的胸前赞助合同")}
        </div>
      </div>
    </div>`;
}

function renderAIModal(s) {
  const radar = FD_AI_API.analyzeState(s);
  const pObj =
    FD_AI_API.AI_PERSONAS.find((p) => p.id === App.aiPersona) ||
    FD_AI_API.AI_PERSONAS[0];
  const log = (s.chatLog || []).slice(-10);

  return `
    <div class="modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-head">
          <div>
            <div class="modal-title">${icon("sparkle")} 总监办公室 · 智囊与面谈</div>
            <div style="font-size:11px;color:var(--ice);">${App.aiConfig.enabled && App.aiConfig.apiKey ? `已接入 LLM (${esc(App.aiConfig.model)})` : "纯离线角色引擎运行中 · 可在设置中可选接入 LLM"}</div>
          </div>
          <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
        </div>
        <div class="modal-body scroll-thin">
          <div class="card card-ai" style="padding:10px 11px;">
            <div style="font-size:12px;font-weight:800;margin-bottom:5px;">实时态势雷达</div>
            ${radar.alerts.map((a) => `<div style="font-size:11.5px;color:#ff9ba3;margin-bottom:3px;">• <strong>${esc(a.title)}</strong>：${esc(a.text)}</div>`).join("")}
            ${radar.tips.map((t) => `<div style="font-size:11.5px;color:var(--ink-secondary);margin-bottom:3px;">• ${esc(t)}</div>`).join("")}
          </div>

          <div class="subtabs" style="margin-bottom:8px;">
            ${FD_AI_API.AI_PERSONAS.map((p) => `<button class="subtab ${App.aiPersona === p.id ? "active" : ""}" data-act="ai-persona" data-id="${p.id}">${esc(p.badge)}</button>`).join("")}
          </div>

          <div class="chat-box scroll-thin" id="ai-chat-box">
            ${
              log.length
                ? log
                    .map(
                      (m) => `
                <div class="chat-msg ${m.side}">
                  ${m.speaker ? `<div class="chat-speaker">${esc(m.speaker)}${m.viaLLM ? " · LLM" : ""}</div>` : ""}
                  <div>${esc(m.text)}</div>
                  ${m.note ? `<div style="font-size:10.5px;color:var(--amber);margin-top:3px;">${esc(m.note)}</div>` : ""}
                </div>`,
                    )
                    .join("")
                : `<div style="font-size:12px;color:var(--ink-muted);text-align:center;padding:18px 8px;">点选下方快捷话术或直接输入，与 <strong>${esc(pObj.role)}</strong> 闭门面谈。</div>`
            }
          </div>

          <div class="prompt-chips">
            ${pObj.prompts.map((pr) => `<button class="prompt-chip" ${App.aiBusy ? "disabled" : ""} data-act="ai-quick" data-text="${esc(pr)}">${esc(pr)}</button>`).join("")}
          </div>
          <div class="chat-input-row">
            <input class="text-input" id="ai-input" placeholder="对${esc(pObj.role)}说点什么…" ${App.aiBusy ? "disabled" : ""} />
            <button class="btn btn-ice btn-sm" ${App.aiBusy ? "disabled" : ""} data-act="ai-send">${App.aiBusy ? "…" : "发送"}</button>
          </div>
        </div>
      </div>
    </div>`;
}

function renderSettingsModal() {
  const cfg = App.aiConfig;
  return `
    <div class="modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-head">
          <div class="modal-title">${icon("settings")} 系统设置与偏好</div>
          <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
        </div>
        <div class="modal-body scroll-thin">
          <div class="card">
            <div class="card-head"><span class="card-title">${icon("shield")} 玩法与显示偏好</span></div>
            <div class="toggle-row">
              <div>
                <div style="font-size:12.5px;font-weight:700;">显示谈判精确底价（新手模式）</div>
                <div style="font-size:11px;color:var(--ink-muted);">关闭时仅给出模糊差距反馈，保留 FM 式拉扯博弈感</div>
              </div>
              <button class="switch-pill ${App.pref.showExactPrice ? "on" : ""}" data-act="toggle-exact">${App.pref.showExactPrice ? "已开启" : "已关闭"}</button>
            </div>
          </div>

          <div class="card card-ai">
            <div class="card-head">
              <span class="card-title">${icon("sparkle")} 大模型 AI 增强（完全可选）</span>
              <button class="switch-pill ${cfg.enabled ? "on" : ""}" data-act="ai-cfg-toggle">${cfg.enabled ? "已开启" : "离线模式"}</button>
            </div>
            <p class="card-desc">不配置任何 Key 即可纯离线完整体验全部 ${Engine.EVENTS_DATA.length} 个事件与 AP 玩法。填入兼容 OpenAI/DeepSeek 接口后，可解锁实时大模型对话与额外事件生成。</p>
            <div style="display:flex;gap:6px;margin-bottom:8px;">
              <button class="btn btn-ghost btn-xs" data-act="ai-preset" data-preset="deepseek">DeepSeek</button>
              <button class="btn btn-ghost btn-xs" data-act="ai-preset" data-preset="openai">OpenAI</button>
              <button class="btn btn-ghost btn-xs" data-act="ai-preset" data-preset="ollama">本地 Ollama</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:7px;">
              <select class="text-input" id="cfg-mode"><option value="offline" ${!cfg.enabled ? "selected" : ""}>纯离线</option><option value="mixed" ${cfg.enabled && cfg.mode !== "deep" ? "selected" : ""}>混合 · 25% 普通事件</option><option value="deep" ${cfg.enabled && cfg.mode === "deep" ? "selected" : ""}>深度 · 主线和新闻</option></select>
              <input class="text-input mono" id="cfg-url" value="${esc(cfg.baseUrl)}" placeholder="Base URL" />
              <input class="text-input mono" id="cfg-model" value="${esc(cfg.model)}" placeholder="Model" />
              <input class="text-input mono" id="cfg-key" type="password" value="${esc(cfg.apiKey)}" placeholder="API Key (sk-...)" />
              <button class="btn btn-ice btn-sm" data-act="ai-cfg-save">保存 AI 配置</button>
            </div>
          </div>

          ${
            App.screen === "game"
              ? `
            <div class="card">
              ${memoryPanel(App.state)}
              <div class="card-head"><span class="card-title">${icon("briefcase")} 存档管理</span></div>
              <div style="display:flex;gap:7px;">
                <button class="btn btn-ghost btn-sm" style="flex:1;" data-act="back-lobby">返回选队大厅</button>
                <button class="btn btn-danger btn-sm" style="flex:1;" data-act="reset-save">清空当前存档</button>
              </div>
            </div>`
              : ""
          }
        </div>
      </div>
    </div>`;
}

function renderGameOverModal(s) {
  if (!s || !s.gameOver) return "";
  const g = s.gameOver;
  return `
    <div class="modal-backdrop">
      <div class="modal-sheet">
        <div class="modal-head" style="background:#281014;">
          <div class="modal-title" style="color:#ff8a94;">${icon("alert")} 俱乐部紧急公告 · 任期结束</div>
        </div>
        <div class="modal-body scroll-thin">
          <div class="card card-danger">
            <h2 style="margin:0 0 8px;font-size:18px;">${esc(g.title)}</h2>
            <p class="card-desc" style="font-size:13px;">${esc(g.text)}</p>
            <div class="kv-row"><span>执掌俱乐部</span><strong>${esc(clubDisplayName(s.clubId, g.clubName))}（${esc(g.league)}）</strong></div>
            <div class="kv-row"><span>止步节点</span><strong class="mono">S${g.season} · T${String(g.round).padStart(2, "0")}</strong></div>
            <div class="kv-row"><span>最终排名</span><strong class="mono">${g.finalRank ? "第 " + g.finalRank + " 名" : "未完赛"}</strong></div>
            <div class="kv-row"><span>生涯冠军 / 赛季</span><strong class="mono">${s.career.titles} 冠 / ${s.career.seasons} 季</strong></div>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-primary btn-block" data-act="restart-club">原俱乐部重新挑战</button>
            <button class="btn btn-ghost btn-block" data-act="back-lobby">重返选队大厅</button>
          </div>
        </div>
      </div>
    </div>`;
}

/* ============================================================
 * 主渲染入口（统一底部 CTA 语义 + 切 Tab 回顶 + 顶栏下方 Toast）
 * ============================================================ */
function renderGame() {
  const s = App.state;
  const unread = s.inboxEvents.length + (s.round === 1 && !s.sponsor ? 1 : 0);
  const openWin = Engine.isWindowOpen(s);

  let mainHtml = "";
  if (App.tab === "inbox") mainHtml = renderInboxTab(s);
  else if (App.tab === "transfer") mainHtml = renderTransferTab(s);
  else if (App.tab === "staff") mainHtml = renderStaffTab(s);
  else mainHtml = renderFinanceTab(s);

  // 修复 #7：统一底部主推进按钮语义（仅可推进时亮绿色；阻塞时采用明确引导态或禁用态）
  let ctaLabel = "",
    ctaClass = "btn-primary",
    ctaDisabled = false,
    ctaAct = "advance",
    ctaIcon = "arrowRight";
  if (s.gameOver) {
    ctaLabel = "任期已结束";
    ctaClass = "btn-ghost";
    ctaDisabled = true;
    ctaIcon = "alert";
  } else if (s.round === 12) {
    ctaLabel = `留任并开启 S${s.season + 1} 新赛季`;
    ctaAct = "next-season";
  } else if (s.round === 1 && !s.sponsor) {
    ctaLabel = "原赞助已到期 · 点击签署新胸前赞助";
    ctaClass = "btn-guide";
    ctaAct = "open-sponsor";
    ctaIcon = "briefcase";
  } else if (!s.coach && s.round !== 1) {
    ctaLabel = "帅位空缺 · 点击先任命主帅";
    ctaClass = "btn-guide";
    ctaAct = "open-hire";
    ctaIcon = "users";
  } else if (s.inboxEvents.length > 0) {
    ctaLabel = `定位并拍板 ${s.inboxEvents.length} 条待办决策`;
    ctaClass = "btn-guide";
    ctaAct = "focus-decision";
    ctaIcon = "arrowDown";
  } else {
    const nextRd = ROUND_INFO[s.round + 1];
    ctaLabel = `推进至 ${nextRd.code} · ${nextRd.title}`;
  }

  let modalHtml = "";
  if (s.gameOver) modalHtml = renderGameOverModal(s);
  else if (s.negotiation) modalHtml = renderNegotiationModal(s);
  else if (s.listing) modalHtml = renderListingModal(s);
  else if (App.modal === "hire") modalHtml = renderHireModal(s);
  else if (App.modal === "sponsor") modalHtml = renderSponsorModal(s);
  else if (App.modal === "ai") modalHtml = renderAIModal(s);
  else if (App.modal === "settings") modalHtml = renderSettingsModal();

  return `
    ${renderTopBar(s)}
    <div class="workspace-wrap">
      <div id="toast-box" class="toast ${App.toastTone}">${esc(App.toastText)}</div>
      <div id="float-layer" class="float-layer"></div>
      <main class="workspace scroll-thin" id="workspace">${mainHtml}</main>
    </div>
    <div class="sticky-cta">
      <button class="btn ${ctaClass} btn-block" ${ctaDisabled ? "disabled" : ""} data-act="${ctaAct}">${esc(ctaLabel)} ${icon(ctaIcon, "ico-sm")}</button>
    </div>
    <nav class="tabbar">
      <button class="tab-btn ${App.tab === "inbox" ? "active" : ""}" data-act="goto-tab" data-tab="inbox">
        ${icon("inbox", "ico-lg")}<span>待办消息</span>
        ${unread > 0 ? `<span class="tab-badge mono">${unread}</span>` : ""}
      </button>
      <button class="tab-btn ${App.tab === "transfer" ? "active" : ""}" data-act="goto-tab" data-tab="transfer">
        ${icon("transfer", "ico-lg")}<span>阵容转会</span>
        ${openWin ? `<span class="tab-dot"></span>` : ""}
      </button>
      <button class="tab-btn ${App.tab === "staff" ? "active" : ""}" data-act="goto-tab" data-tab="staff">
        ${icon("staff", "ico-lg")}<span>制服组</span>
        ${Engine.powerStage(s) >= 2 ? `<span class="tab-dot" style="background:var(--crimson)"></span>` : ""}
      </button>
      <button class="tab-btn ${App.tab === "finance" ? "active" : ""}" data-act="goto-tab" data-tab="finance">
        ${icon("chart", "ico-lg")}<span>积分财报</span>
      </button>
    </nav>
    ${modalHtml}`;
}

function render() {
  const root = document.getElementById("phone-frame");
  if (!root) return;
  const ws = document.getElementById("workspace");
  const prevScroll = App.resetScroll ? 0 : ws ? ws.scrollTop : 0;

  let html = App.screen === "game" && App.state ? renderGame() : renderLobby();
  if (App.screen === "lobby") {
    if (App.modal === "settings") html += renderSettingsModal();
    html += `<div id="toast-box" class="toast toast-lobby ${App.toastTone}">${esc(App.toastText)}</div>`;
  }
  root.innerHTML = html;

  const newWs = document.getElementById("workspace");
  if (newWs) newWs.scrollTop = App.resetScroll ? 0 : prevScroll;
  App.resetScroll = false;

  if (App.focusEventUid) {
    const target = root.querySelector<HTMLElement>(
      `[data-ev-uid="${App.focusEventUid}"]`,
    );
    if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => {
      App.focusEventUid = null;
    }, 1400);
  }
  const chatBox = document.getElementById("ai-chat-box");
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
}

/* ============================================================
 * 事件绑定
 * ============================================================ */
async function handleAIChat(text) {
  const msg = String(text || "").trim();
  if (!msg || !App.state || App.aiBusy) return;
  App.aiBusy = true;
  if (!App.state.chatLog) App.state.chatLog = [];
  App.state.chatLog.push({ side: "user", text: msg });
  render();
  const before = Engine.metrics(App.state);
  const chatState = App.state,
    version = storyToken(chatState);
  const res = await FD_AI_API.chatWithPersona(
    App.state,
    App.aiPersona,
    msg,
    App.aiConfig,
  );
  App.aiBusy = false;
  if (!stillCurrent(chatState, version)) {
    render();
    return;
  }
  App.state.chatLog.push({
    side: "ai",
    speaker: res.speaker,
    text: res.text,
    viaLLM: res.viaLLM,
    note: [res.effectText, "fallbackNote" in res ? res.fallbackNote : ""]
      .filter(Boolean)
      .join(" · "),
  });
  if (App.state.chatLog.length > 30)
    App.state.chatLog.splice(0, App.state.chatLog.length - 30);
  GameStorage.save(App.state);
  const diffs = Engine.diffMetrics(before, Engine.metrics(App.state));
  render();
  if (diffs.length) spawnFloatingDeltas(diffs);
}

async function handleGenerateAIEvent() {
  if (!App.state || App.aiBusy) return;
  App.aiBusy = true;
  render();
  const current = App.state;
  const res = await FD_AI_API.generateDynamicEvent(current, App.aiConfig);
  if (App.state !== current) {
    App.aiBusy = false;
    render();
    return;
  }
  App.aiBusy = false;
  GameStorage.save(App.state);
  render();
  showToast(
    ("fallbackNote" in res ? res.fallbackNote : "") || res.message,
    res.ok ? "good" : "bad",
  );
}

function bindEvents() {
  const root = document.getElementById("phone-frame");
  root.addEventListener("click", (ev) => {
    const el = (ev.target as Element).closest<HTMLElement>("[data-act]");
    if (!el || (el instanceof HTMLButtonElement && el.disabled)) return;
    const act = el.dataset.act;
    const s = App.state;

    if (s && act.startsWith("career-")) {
      void careerClick(s, act.slice(7), Number(el.dataset.index));
      return;
    }
    if (act === "start-club") {
      App.state = Engine.newGame(el.dataset.id);
      App.screen = "game";
      App.tab = "inbox";
      App.modal = null;
      App.resetScroll = true;
      App.apExpanded = false;
      GameStorage.save(App.state);
      render();
      showToast(
        `正式入职 ${clubDisplayName(App.state.clubId, App.state.clubName)} 体育总监！`,
        "good",
      );
      return;
    }
    if (act === "resume-save") {
      const saved = GameStorage.load();
      if (saved) {
        App.state = saved;
        void reconnectJournal(saved);
        App.screen = "game";
        App.tab = "inbox";
        App.modal = null;
        App.resetScroll = true;
        render();
      }
      return;
    }
    if (act === "restart-club" && s) {
      App.state = Engine.newGame(s.clubId);
      App.tab = "inbox";
      App.modal = null;
      App.resetScroll = true;
      GameStorage.save(App.state);
      render();
      return;
    }
    if (act === "back-lobby") {
      App.screen = "lobby";
      App.modal = null;
      render();
      return;
    }
    if (act === "reset-save") {
      GameStorage.clear();
      App.state = null;
      App.screen = "lobby";
      App.modal = null;
      render();
      showToast("存档已清空");
      return;
    }
    if (act === "toggle-exact") {
      App.pref.showExactPrice = !App.pref.showExactPrice;
      GameStorage.savePref(App.pref);
      render();
      showToast(
        App.pref.showExactPrice
          ? "已开启谈判精确底价（新手模式）"
          : "已切换为模糊差距谈判模式",
      );
      return;
    }
    // 修复 #5：切换底部 Tab 与子 Tab 重置滚动回顶
    if (act === "goto-tab") {
      App.tab = el.dataset.tab;
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "transfer-sub") {
      App.transferSub = el.dataset.sub;
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "finance-sub") {
      App.financeSub = el.dataset.sub;
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "open-modal") {
      App.modal = el.dataset.modal;
      render();
      return;
    }
    if (act === "open-hire") {
      App.modal = "hire";
      render();
      return;
    }
    if (act === "open-sponsor") {
      App.modal = "sponsor";
      render();
      return;
    }
    if (act === "close-modal") {
      App.modal = null;
      render();
      return;
    }
    if (act === "toggle-ap") {
      if (App.tab !== "inbox") {
        App.tab = "inbox";
        App.apExpanded = true;
        App.resetScroll = true;
      } else App.apExpanded = !App.apExpanded;
      render();
      return;
    }
    if (act === "ap-sub") {
      App.apSub = el.dataset.sub;
      render();
      return;
    }
    if (act === "focus-decision" && s && s.inboxEvents.length > 0) {
      App.tab = "inbox";
      App.focusEventUid = s.inboxEvents[0].uid;
      render();
      return;
    }

    // AI 设置
    if (act === "ai-cfg-toggle") {
      App.aiConfig = FD_AI_API.saveAIConfig({
        ...App.aiConfig,
        enabled: !App.aiConfig.enabled,
      });
      render();
      return;
    }
    if (act === "ai-preset") {
      const map = {
        deepseek: {
          baseUrl: "https://api.deepseek.com/v1",
          model: "deepseek-chat",
        },
        openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
        ollama: { baseUrl: "http://localhost:11434/v1", model: "qwen2.5:7b" },
      };
      if (map[el.dataset.preset]) {
        App.aiConfig = FD_AI_API.saveAIConfig({
          ...App.aiConfig,
          ...map[el.dataset.preset],
        });
        render();
      }
      return;
    }
    if (act === "ai-cfg-save") {
      const url = (document.getElementById("cfg-url") as HTMLInputElement)
        ?.value;
      const model = (document.getElementById("cfg-model") as HTMLInputElement)
        ?.value;
      const key = (document.getElementById("cfg-key") as HTMLInputElement)
        ?.value;
      App.aiConfig = FD_AI_API.saveAIConfig({
        ...App.aiConfig,
        baseUrl: url,
        model,
        apiKey: key,
        mode: (document.getElementById("cfg-mode") as HTMLSelectElement).value,
        enabled:
          !!key &&
          (document.getElementById("cfg-mode") as HTMLSelectElement).value !==
            "offline",
      });
      render();
      showToast(
        App.aiConfig.enabled ? "LLM 配置已保存" : "已切换为纯离线模式",
        "good",
      );
      return;
    }
    if (act === "ai-persona") {
      App.aiPersona = el.dataset.id;
      render();
      return;
    }
    if (act === "ai-quick") {
      handleAIChat(el.dataset.text);
      return;
    }
    if (act === "ai-send") {
      const inp = document.querySelector<HTMLInputElement>("#ai-input");
      if (inp && inp.value.trim()) handleAIChat(inp.value);
      return;
    }
    if (act === "gen-ai-event") {
      handleGenerateAIEvent();
      return;
    }

    if (!s) return;

    // 2 AP 总监主动行动
    if (act === "ap-scout") {
      runAction(() => Engine.apScoutRegion(s, el.dataset.id));
      return;
    }
    if (act === "ap-talk-coach") {
      runAction(() => Engine.apTalkCoach(s, el.dataset.mode));
      return;
    }
    if (act === "ap-talk-player") {
      const sel =
        document.querySelector<HTMLSelectElement>("#ap-player-select");
      const pid = sel ? sel.value : App.talkPlayerId;
      App.talkPlayerId = pid;
      runAction(() => Engine.apTalkPlayer(s, pid, el.dataset.mode));
      return;
    }
    if (act === "ap-media") {
      runAction(() => Engine.apMediaOp(s, el.dataset.id));
      return;
    }
    if (act === "ap-board") {
      runAction(() => Engine.apBoardReport(s, el.dataset.id));
      return;
    }

    // 核心引擎动作
    if (act === "choose-sponsor") {
      const r = runAction(() => Engine.chooseSponsor(s, el.dataset.id));
      if (r && r.ok) {
        App.modal = null;
        render();
      }
      return;
    }
    if (act === "resolve-event") {
      runAction(() =>
        Engine.resolveEvent(s, el.dataset.uid, Number(el.dataset.idx)),
      );
      return;
    }
    // 修复 #6：推进回合自动切回「待办消息」并回顶
    if (act === "advance") {
      App.tab = "inbox";
      App.resetScroll = true;
      if (runAction(() => Engine.advanceRound(s)).ok)
        void narrateRound(s, App.aiConfig);
      return;
    }
    if (act === "next-season") {
      App.tab = "inbox";
      App.resetScroll = true;
      if (runAction(() => Engine.nextSeason(s)).ok)
        void narrateRound(s, App.aiConfig);
      return;
    }
    if (act === "accept-elite") {
      runAction(() => Engine.acceptEliteOffer(s));
      return;
    }
    if (act === "extend-coach") {
      runAction(() => Engine.extendCoach(s));
      return;
    }
    if (act === "back-coach") {
      runAction(() => Engine.backCoach(s));
      return;
    }
    if (act === "fire-coach") {
      const r = runAction(() => Engine.fireCoach(s));
      if (r && r.ok) {
        App.modal = "hire";
        render();
      }
      return;
    }
    if (act === "hire-coach") {
      const r = runAction(() => Engine.hireCoach(s, el.dataset.id));
      if (r && r.ok) {
        App.modal = null;
        render();
      }
      return;
    }
    if (act === "hire-interim") {
      const r = runAction(() => Engine.hireInterim(s));
      if (r && r.ok) {
        App.modal = null;
        render();
      }
      return;
    }
    if (act === "counter") {
      const k = el.dataset.kind;
      const r = runAction(() => Engine.doCounter(s, k));
      if (k === "fire" && r && r.ok) {
        App.modal = "hire";
        render();
      }
      return;
    }
    if (act === "upgrade-staff") {
      runAction(() => Engine.upgradeStaff(s, el.dataset.key));
      return;
    }
    if (act === "hire-staff-candidate") {
      runAction(() => Engine.hireStaffCandidate(s, el.dataset.id));
      return;
    }
    if (act === "promote-youth") {
      runAction(() => Engine.promoteProspect(s));
      return;
    }
    if (act === "sell-youth") {
      runAction(() => Engine.sellProspect(s));
      return;
    }

    // 转会与合同谈判
    if (act === "start-buy") {
      runAction(() => Engine.startNegotiation(s, el.dataset.id), {
        silent: true,
      });
      return;
    }
    if (act === "start-renew") {
      runAction(() => Engine.startRenewal(s, el.dataset.id), { silent: true });
      return;
    }
    if (act === "neg-step") {
      Engine.setNegotiationField(
        s,
        el.dataset.field,
        (s.negotiation[el.dataset.field] || 0) + Number(el.dataset.delta),
      );
      render();
      return;
    }
    if (act === "neg-toggle") {
      Engine.setNegotiationField(
        s,
        el.dataset.field,
        !s.negotiation[el.dataset.field],
      );
      render();
      return;
    }
    if (act === "neg-role") {
      Engine.setNegotiationField(s, "role", el.dataset.role);
      render();
      return;
    }
    if (act === "neg-submit-club") {
      runAction(() => Engine.submitClubOffer(s));
      return;
    }
    if (act === "neg-submit-contract") {
      runAction(() => Engine.submitContractOffer(s));
      return;
    }
    if (act === "neg-med-discount") {
      runAction(() => Engine.acceptMedicalDiscount(s));
      return;
    }
    if (act === "neg-med-abort") {
      runAction(() => Engine.abortMedical(s));
      return;
    }
    if (act === "neg-cancel") {
      runAction(() => Engine.cancelNegotiation(s), { silent: true });
      return;
    }

    // 挂牌出售
    if (act === "start-sell") {
      runAction(() => Engine.startListing(s, el.dataset.id), { silent: true });
      return;
    }
    if (act === "sell-raise") {
      runAction(() => Engine.raiseListing(s));
      return;
    }
    if (act === "sell-accept") {
      runAction(() => Engine.acceptListing(s, el.dataset.id));
      return;
    }
    if (act === "sell-cancel") {
      runAction(() => Engine.cancelListing(s), { silent: true });
      return;
    }
  });

  root.addEventListener("mousedown", (ev) => {
    if (
      ev.target &&
      (ev.target as Element).classList &&
      (ev.target as Element).classList.contains("modal-backdrop")
    ) {
      if (
        App.modal &&
        (!App.state ||
          (!App.state.negotiation && !App.state.listing && !App.state.gameOver))
      ) {
        App.modal = null;
        render();
      }
    }
  });

  root.addEventListener("input", (ev) => {
    const el = ev.target as HTMLInputElement;
    if (
      el &&
      el.dataset &&
      el.dataset.act === "neg-range" &&
      App.state &&
      App.state.negotiation
    ) {
      Engine.setNegotiationField(App.state, el.dataset.field, Number(el.value));
      const v = Engine.negotiationView(App.state);
      if (!v || v.broken) return;
      const neg = v.neg,
        showExact = !!App.pref.showExactPrice;
      const setTxt = (k: string, txt: string, color?: string) => {
        const n = root.querySelector<HTMLElement>(`[data-live="${k}"]`);
        if (n) {
          n.textContent = txt;
          if (color) n.style.color = color;
        }
      };
      setTxt("fixedFee", `€${neg.fixedFee}M`);
      setTxt("sellOn", `${neg.sellOn}%`);
      if (showExact) {
        setTxt(
          "clubVal",
          `€${v.clubValue}M / €${v.askingFee}M`,
          v.clubValue >= v.askingFee ? "var(--emerald)" : "var(--amber)",
        );
        const bar = root.querySelector<HTMLElement>(
          '[data-live-bar="clubVal"]',
        );
        if (bar) {
          bar.style.width =
            Math.min(
              100,
              Math.round((v.clubValue / Math.max(1, v.askingFee)) * 100),
            ) + "%";
          bar.style.background =
            v.clubValue >= v.askingFee ? "var(--emerald)" : "var(--amber)";
        }
      }
      setTxt(
        "wage",
        `€${neg.wage}K/周${showExact ? ` / 底线€${v.requiredWage}K` : ""}`,
        showExact
          ? neg.wage >= v.requiredWage
            ? "var(--emerald)"
            : "var(--amber)"
          : "var(--ink-primary)",
      );
      setTxt("years", `${neg.years} 年`);
      setTxt("commission", `€${neg.commission}M`);
      setTxt("totalCash", `€${v.totalCash}M`);
    }
  });
  root.addEventListener("change", (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el && el.id === "ap-player-select") {
      App.talkPlayerId = el.value;
      return;
    }
    if (
      el &&
      el.dataset &&
      el.dataset.act === "neg-range" &&
      App.state &&
      App.state.negotiation
    )
      render();
  });
  root.addEventListener("keydown", (ev) => {
    if (
      ev.key === "Enter" &&
      ev.target &&
      (ev.target as HTMLInputElement).id === "ai-input"
    ) {
      ev.preventDefault();
      if ((ev.target as HTMLInputElement).value.trim())
        handleAIChat((ev.target as HTMLInputElement).value);
    }
  });
}

function boot() {
  bindEvents();
  render();
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", boot);
  else boot();
}
