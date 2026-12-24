/* ============================================================
 * 足球总监模拟器 v1.3 · 4. UI & 5. STORAGE
 * 对齐《足球总监模拟器》产品原型图 v1.3（FM27 JSON · 暖砂森绿护眼风）
 * - 8 屏全结构与全子 Tab 真实切换（选队 / 待办 / 阵容转会3子页 / 双阶段谈判 / 制服组5岗动态候选池 / 积分财报设置3子页 / 关键节点弹窗 / T12终审结算）
 * - 全站统一内联 SVG 图标（零易变豆腐块符号）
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
      if (!obj?.clubId || !Array.isArray(obj.squad)) return null;
      const old = !obj.world;
      const state = loadCareer(obj);
      if (old) GameStorage.save(state);
      return state;
    } catch (e) {
      return null;
    }
  },
  write(state) {
    // 只提交一个键，写入失败时仍可读取旧版存档。清档时再标记禁止回退。
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  },
  save(state) {
    try {
      GameStorage.write(state);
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
      return {
        showExactPrice: !!saved.showExactPrice,
        aiAdvisorVisible: !!saved.aiAdvisorVisible,
        eventIntensity: ["calm", "normal", "drama"].includes(
          saved.eventIntensity,
        )
          ? saved.eventIntensity
          : "normal",
      };
    } catch (e) {
      return {
        showExactPrice: false,
        aiAdvisorVisible: false,
        eventIntensity: "normal",
      };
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
  lobbyLeague: "all",
  selectedClubId: CLUBS_DB.clubs[0] ? CLUBS_DB.clubs[0].club_id : "eng_man_red",
  tab: "inbox",
  transferSub: "squad", // 'squad' | 'market' | 'listed'
  marketPosFilter: "all", // 'all' | '前锋' | '中场' | '后卫' | '门将'
  staffRoleKey: null, // 'chief_scout' | 'cfo' | 'medical' | 'youth' | 'pr'
  financeSub: "table", // 'table' | 'fin' | 'settings'
  apSub: null, // null | 'scout' | 'talk' | 'media' | 'board'
  talkPlayerId: "",
  modal: null, // null | 'ai' | 'settings' | 'hire' | 'sponsor' | 'sack' | 'saveio'
  aiPersona: "coach",
  aiBusy: false,
  aiConfig: FD_AI_API.loadAIConfig(),
  pref: GameStorage.loadPref(),
  resetScroll: false,
  focusEventUid: null,
  activeModalKey: null,
  activeModalSubKey: "",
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
      color: "#2d4c41",
      ink: "#ffffff",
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
function fmtWage(v) {
  const n = round1(v);
  return n >= 1000
    ? `€${n.toLocaleString("en-US", { maximumFractionDigits: 1 })}K`
    : `€${n}K`;
}
function shortGoal(label) {
  return String(label || "")
    .replace("欧冠资格（前4）", "前4（欧冠）")
    .replace("联赛上半区（前10）", "上半区")
    .replace("联赛争冠（第1）", "争冠")
    .replace("争冠 / 保底前2", "前2")
    .replace("联赛绝对争冠（第1）", "争冠");
}
function tinyGoal(label) {
  return shortGoal(label).replace(/（.*?）/g, "");
}
function starsText(lv) {
  return "★".repeat(lv) + "☆".repeat(3 - lv);
}
function starTagCls(lv) {
  return lv >= 3 ? "emerald" : lv === 2 ? "amber" : "rose";
}
function stageLabelText(idx) {
  const names = ["正常分工", "1.媒体施压", "2.权力瓜分", "3.全面夺权"];
  return names[idx] || names[0];
}
function posMatchesFilter(pos, filter) {
  if (filter === "all") return true;
  if (filter === "前锋") return pos === "前锋" || pos === "边锋";
  if (filter === "中场") return pos === "中场" || pos === "后腰";
  if (filter === "后卫") return pos === "中卫" || pos === "边后卫";
  if (filter === "门将") return pos === "门将";
  return true;
}
function pipsHtml(cur, max) {
  const m = Math.max(cur, max || 3);
  let h = '<span class="patience">';
  for (let i = 1; i <= m; i++) {
    const cls =
      i <= cur ? (cur <= 1 ? "low" : cur === 2 ? "warn" : "") : "lost";
    h += `<i class="p-pip ${cls}"></i>`;
  }
  return h + "</span>";
}
function defaultStaffRole(s) {
  if (App.staffRoleKey && STAFF_KEYS.includes(App.staffRoleKey))
    return App.staffRoleKey;
  if (!s || !s.staff) return "medical";
  const sorted = STAFF_KEYS.slice().sort(
    (a, b) => (s.staff[a].level || 1) - (s.staff[b].level || 1),
  );
  return sorted[0] || "medical";
}
function intensityMeta(id) {
  return EVENT_INTENSITIES.find((x) => x.id === id) || EVENT_INTENSITIES[1];
}
function circledNum(idx) {
  return ["①", "②", "③", "④"][idx] || `${idx + 1}.`;
}

/* ---------- 垂直错峰飘字（120ms 间隔，暖白气泡不重叠） + 顶栏下方 Toast ---------- */
const DELTA_META = {
  cash: {
    label: "预算",
    fmt: (d) => (d > 0 ? `+€${d}M` : `-€${Math.abs(d)}M`),
    goodPos: true,
  },
  ffp: {
    label: "FFP",
    fmt: (d) => (d > 0 ? `+€${d}M` : `-€${Math.abs(d)}M`),
    goodPos: true,
  },
  trust: {
    label: "信任",
    fmt: (d) => (d > 0 ? `+${d}` : `${d}`),
    goodPos: true,
  },
  relation: {
    label: "关系",
    fmt: (d) => (d > 0 ? `+${d}` : `${d}`),
    goodPos: true,
  },
  power: {
    label: "话语权",
    fmt: (d) => (d > 0 ? `+${d}` : `${d}`),
    goodPos: false,
  },
  locker: {
    label: "稳定",
    fmt: (d) => (d > 0 ? `+${d}` : `${d}`),
    goodPos: true,
  },
  fit: {
    label: "契合",
    fmt: (d) => (d > 0 ? `+${d}%` : `${d}%`),
    goodPos: true,
  },
  rating: {
    label: "战力",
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
      el.className = `float-pill mono ${isGood ? "float-good" : "float-bad"}`;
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
  el.className = `toast show ${tone || ""}`;
  clearTimeout(App.toastTimer);
  App.toastTimer = setTimeout(() => {
    el.classList.remove("show");
  }, 2700);
}

function runAction(fn: () => any, opts?: { silent?: boolean }) {
  const before = App.state ? Engine.metrics(App.state) : null;
  const res = fn();
  if (res && res.state) {
    App.state = res.state;
    App.state.eventIntensity = App.pref.eventIntensity || "normal";
    App.tab = "inbox";
    App.apSub = null;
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
 * Screen 01：选队开局页（五大联赛筛选 + FM27 JSON + 底部确认签约）
 * ============================================================ */
function renderLobby() {
  const saved = GameStorage.load();
  const visibleClubs = CLUBS_DB.clubs.filter(
    (c) => App.lobbyLeague === "all" || c.league === App.lobbyLeague,
  );
  if (
    !visibleClubs.some((c) => c.club_id === App.selectedClubId) &&
    visibleClubs[0]
  ) {
    App.selectedClubId = visibleClubs[0].club_id;
  }
  const selectedClub =
    CLUB_BY_ID[App.selectedClubId] || visibleClubs[0] || CLUBS_DB.clubs[0];

  const savedBtn = saved
    ? (() => {
        const rd = ROUND_INFO[saved.round] || { code: "T01" };
        const rankStr = saved.rank
          ? `${saved.league}第${saved.rank}名`
          : `${saved.league}·未开赛`;
        return `
      <button class="mini-btn pri block" style="padding:9px 11px;font-size:12.5px;" data-act="resume-save">
        继续存档：第${saved.season}季 ${rd.code} · ${esc(clubDisplayName(saved.clubId, saved.clubName))} · ${esc(rankStr)}
      </button>`;
      })()
    : "";

  const leaguePills = ["all", ...LEAGUES]
    .map(
      (lg) => `
    <button class="f-pill ${App.lobbyLeague === lg ? "active" : ""}" data-act="lobby-league" data-league="${lg}">
      ${lg === "all" ? "全部" : esc(lg)}
    </button>`,
    )
    .join("");

  const clubCards = visibleClubs
    .map((c) => {
      const st = clubStyle(c.club_id);
      const active = c.club_id === selectedClub.club_id;
      const diffCls =
        c.difficulty === "困难"
          ? "rose"
          : c.difficulty === "中高"
            ? "amber"
            : c.difficulty === "中低"
              ? "royal"
              : "emerald";
      return `
      <button class="club-card ${active ? "active" : ""}" data-act="select-club" data-id="${c.club_id}">
        <div class="club-row">
          <span class="club-card-name">
            <span class="crest crest-sm" style="background:${st.color};color:${st.ink};">${st.glyph}</span>
            ${esc(c.display_name)}
          </span>
          <span class="tag ${diffCls}">${esc(c.league)} · ${esc(c.difficulty)}</span>
        </div>
        <p class="club-hint">${esc(c.archetype_hint)} · 主帅 ${esc(c.current_coach.name)}</p>
        <div class="club-stats mono">
          <div>目标<strong>${esc(shortGoal(c.board.goal_label))}</strong></div>
          <div>预算<strong>€${c.finance.transfer_budget_m}M</strong></div>
          <div>FFP<strong>+€${c.finance.ffp_margin_m}M</strong></div>
        </div>
      </button>`;
    })
    .join("");

  return `
    <header class="p-header">
      <div class="p-header-top">
        <div class="club-title"><span class="club-title-text">足球总监模拟器</span></div>
        <div class="header-right">
          <span class="power-badge">FM27 JSON</span>
          <button class="icon-btn" data-act="open-modal" data-modal="settings" aria-label="系统设置">${icon("settings")}</button>
        </div>
      </div>
      <p class="header-sub"><code>clubs.json</code> · <code>players.json</code> · <code>staff.json</code> 已接入 · ${Engine.EVENTS_DATA.length} 个纯离线足坛事件</p>
    </header>
    <div class="workspace-wrap">
      <main class="workspace scroll-thin" id="workspace">
        ${savedBtn}
        <div class="filter-strip">${leaguePills}</div>
        <div class="club-grid">${clubCards}</div>
      </main>
    </div>
    <div class="p-cta">
      <button class="cta-btn" data-act="start-club" data-id="${selectedClub.club_id}">
        签约上任 · 接手 ${esc(selectedClub.display_name)} ${icon("arrowRight", "ico-sm")}
      </button>
    </div>`;
}

/* ============================================================
 * 各主标签页 Header（严格区分深森绿 Header 与浅色暖白 Header）
 * ============================================================ */
function renderHeaderAlerts(s) {
  let html = "";
  if (Engine.emergencySackUnlocked(s)) {
    html += `
      <div class="alert-banner">
        <div>
          <strong style="display:inline-flex;align-items:center;gap:4px;">${icon("alert", "ico-sm")} 战绩触发警戒线（第 ${s.rank} 名 / 线 ${s.board.sack_trigger_rank}）</strong>
          <div style="font-size:10.5px;opacity:0.88;">${s.backedCoach ? "已公开死保主帅，下赛段考核" : "可启动中途换帅决策或死保主帅"}</div>
        </div>
        <div class="alert-banner-btns">
          <button class="mini-btn danger" data-act="open-modal" data-modal="sack">中途换帅决策</button>
        </div>
      </div>`;
  }
  if (
    Engine.powerStage(s) === 3 &&
    s.domino &&
    s.domino.active &&
    !s.gameOver
  ) {
    const left = Math.max(1, 3 - (s.domino.ticks || 0));
    html += `
      <div class="alert-banner">
        <div style="display:flex;align-items:center;gap:5px;">${icon("alert", "ico-sm")}<strong>主帅全面夺权</strong> · 剩 <span class="mono">${left}</span> 回合反扑</div>
        <button class="mini-btn warn" data-act="goto-tab" data-tab="staff">去反制</button>
      </div>`;
  }
  if (!s.coach && !s.gameOver) {
    html += `
      <div class="alert-banner warn">
        <div style="font-weight:700;display:flex;align-items:center;gap:5px;">${icon("users", "ico-sm")} 主帅空缺 · 请任命新帅或助教过渡</div>
        <button class="mini-btn warn" data-act="open-modal" data-modal="hire">选帅</button>
      </div>`;
  }
  return html;
}

function renderTopHeader(s) {
  // Screen 08: T12 赛季审计使用深森绿终审结算顶栏
  if (App.tab === "inbox" && s.round === 12 && s.audit) {
    const a = s.audit;
    return `
      <header class="p-header">
        <div class="p-header-top">
          <div class="club-title"><span>第 ${a.season} 赛季 · 终审结算</span></div>
          <div class="header-right">
            <span class="power-badge ${a.met ? "" : "danger"}">评级 ${esc(a.grade)}</span>
            <button class="icon-btn" data-act="goto-settings" aria-label="生涯设置">${icon("settings")}</button>
          </div>
        </div>
        <p class="header-sub">${esc(clubDisplayName(s.clubId, s.clubName))} · 董事会目标与 FFP 年度财务终审</p>
      </header>`;
  }

  // Screen 03: 阵容与转会浅色 Header
  if (App.tab === "transfer") {
    const open = Engine.isWindowOpen(s);
    const winLabel = open
      ? s.round === 8
        ? "冬窗开放"
        : "夏窗开放"
      : "休窗期";
    const fitPct = Math.round(Engine.tacticFit(s) * 100);
    const fitCls = fitPct >= 70 ? "emerald" : fitPct >= 55 ? "amber" : "rose";
    const wageTot = Engine.totalWage(s);
    const wagePct = Math.min(
      100,
      Math.round((wageTot / Math.max(1, s.wageCap)) * 100),
    );
    const wageColor =
      wageTot > s.wageCap
        ? "var(--rose)"
        : wagePct > 90
          ? "var(--amber)"
          : "var(--navy)";
    return `
      <header class="p-header light">
        <div class="p-header-top">
          <div class="club-title">
            <span>阵容与转会</span>
            <span class="turn-pill ${open ? "" : "closed"}">${winLabel}</span>
          </div>
          <div class="header-right">
            <span class="tag ${fitCls}">契合度 ${fitPct}%</span>
            <span class="tag royal mono">战力 ${Engine.teamPower(s)}</span>
          </div>
        </div>
        <div class="header-wage-wrap">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;margin-bottom:4px;">
            <span style="color:var(--muted);">总周薪 / 薪资帽${s.coach ? ` · ${esc(s.coach.tactic)}` : ""}</span>
            <strong class="mono" style="color:${wageColor};">${fmtWage(wageTot)} / ${fmtWage(s.wageCap)}</strong>
          </div>
          <div class="bar-track" style="margin-bottom:4px;"><div class="bar-fill" style="width:${wagePct}%;background:${wageTot > s.wageCap ? "var(--rose)" : wagePct > 90 ? "var(--amber)" : "var(--emerald)"}"></div></div>
          <div style="display:flex;justify-content:space-between;gap:6px;font-size:10.5px;color:var(--muted-light);">
            <span>口径：含 FM27 一线队完整名单及梯队薪资</span>
            <span class="mono" style="color:var(--emerald);font-weight:700;flex-shrink:0;">预算 €${Engine.usableCash(s)}M</span>
          </div>
        </div>
        ${renderHeaderAlerts(s)}
      </header>`;
  }

  // Screen 05: 制服组与权力中心浅色 Header
  if (App.tab === "staff") {
    const pwr = s.coach ? Math.round(s.coach.power) : 0;
    const stgIdx = Engine.powerStage(s);
    const badgeCls = stgIdx >= 2 ? "danger" : stgIdx === 1 ? "warn" : "";
    return `
      <header class="p-header light">
        <div class="p-header-top">
          <div class="club-title"><span>制服组与权力中心</span></div>
          <div class="header-right">
            <span class="power-badge ${badgeCls}" style="${stgIdx === 0 ? "background:var(--emerald-dim);color:var(--emerald);" : ""}">话语权 ${pwr}</span>
            <span class="tag royal mono">可用 €${Engine.usableCash(s)}M</span>
          </div>
        </div>
        <p class="header-sub">点击任意岗位「更换」即可切换下方 <code>staff.json</code> 候选池</p>
        ${renderHeaderAlerts(s)}
      </header>`;
  }

  // Screen 06: 积分与财报浅色 Header
  if (App.tab === "finance") {
    return `
      <header class="p-header light">
        <div class="p-header-top">
          <div class="club-title"><span>积分与财报</span></div>
          <div class="header-right">
            <span class="tag royal">${esc(s.league)} 20 队</span>
            <span class="tag emerald mono">声望 ${Math.round((s.career && s.career.reputation) || 60)}</span>
          </div>
        </div>
        ${renderHeaderAlerts(s)}
      </header>`;
  }

  // Screen 02: 待办消息工作台深森绿 Header
  const rd = ROUND_INFO[s.round];
  const stgIdx = Engine.powerStage(s);
  const stgCls =
    stgIdx === 3
      ? "dead"
      : stgIdx === 2
        ? "danger"
        : stgIdx === 1
          ? "warn"
          : "";
  const locked = Engine.lockedBudget(s);
  const coachPower = s.coach ? Math.round(s.coach.power) : 0;
  const coachRel = s.coach ? Math.round(s.coach.relation) : 0;
  const rankOffTarget = !!s.rank && s.rank > s.board.target_max_rank;
  const phaseSub = rd.matches
    ? `${rd.matches[0]}–${rd.matches[1]}轮`
    : rd.phase;

  return `
    <header class="p-header">
      <div class="p-header-top">
        <div class="club-title">
          <span class="club-title-text">${esc(clubDisplayName(s.clubId, s.clubName))}</span>
          <span class="turn-pill mono">${rd.code} · ${esc(phaseSub)}</span>
        </div>
        <div class="header-right">
          <button class="power-badge ${stgCls}" data-act="goto-tab" data-tab="staff">${esc(stageLabelText(stgIdx))}</button>
          ${App.pref.aiAdvisorVisible ? `<button class="icon-pill" data-act="open-modal" data-modal="ai">${icon("sparkle", "ico-sm")} 智囊</button>` : ""}
          <button class="icon-btn" data-act="goto-settings" aria-label="生涯设置">${icon("settings")}</button>
        </div>
      </div>

      <div class="header-stats-row">
        <div class="p-metrics mono">
          <div class="m-box">
            <span>排名 / 目标</span>
            <strong style="color:${rankOffTarget ? "#f2d193" : "#fff"};">${s.rank ? "第" + s.rank : "待开赛"} / ${esc(tinyGoal(s.board.goal_label))}</strong>
          </div>
          <div class="m-box">
            <span>转会预算${locked > 0 ? " (锁半)" : ""}</span>
            <strong style="color:#a9dcc3;">€${Engine.usableCash(s)}M</strong>
          </div>
          <div class="m-box">
            <span>FFP 余量</span>
            <strong style="color:${s.ffpMargin < 0 ? "#f4b4b4" : s.ffpMargin <= 12 ? "#f2d193" : "#fff"};">${fmtEurSigned(s.ffpMargin)}</strong>
          </div>
        </div>

        <div class="bars-4 mono">
          <div class="bar-item"><span>信任<b>${Math.round(s.trust)}</b></span><div class="bar-track"><div class="bar-fill" style="width:${s.trust}%;background:#74b396;"></div></div></div>
          <div class="bar-item"><span>关系<b>${s.coach ? coachRel : "—"}</b></span><div class="bar-track"><div class="bar-fill" style="width:${s.coach ? coachRel : 0}%;background:#7ca8ad;"></div></div></div>
          <div class="bar-item"><span>话语权<b>${coachPower}</b></span><div class="bar-track"><div class="bar-fill" style="width:${coachPower}%;background:#d6a65a;"></div></div></div>
          <div class="bar-item"><span>稳定<b>${Math.round(s.lockerRoom)}</b></span><div class="bar-track"><div class="bar-fill" style="width:${s.lockerRoom}%;background:#9f92b5;"></div></div></div>
        </div>
      </div>
      ${renderHeaderAlerts(s)}
    </header>`;
}

/* ============================================================
 * Screen 02 暖琥珀 AP 主动行动区（常驻可见 + 点击展开子操作）
 * ============================================================ */
function renderApBox(s) {
  if (s.round === 12 || s.gameOver) return "";
  const noAp = s.ap <= 0;
  const activeBuffs = [];
  if (s.mediaBuffs && s.mediaBuffs.saleBoost > 0)
    activeBuffs.push("挂牌报价 +15%");
  if (s.mediaBuffs && s.mediaBuffs.buyDiscount > 0)
    activeBuffs.push("买人要价 −10%");
  if (s.pendingScoutTrips && s.pendingScoutTrips.length)
    activeBuffs.push(`球探外出 (${s.pendingScoutTrips.length})`);

  let drawer = "";
  if (App.apSub === "scout") {
    drawer = `
      <div class="ap-drawer">
        <div style="font-size:11px;color:var(--muted);margin-bottom:6px;">消耗 1 AP + €2M 派球探前往海外大区，<strong>下回合</strong>带回 1 名新星上架转会市场（真实库与随机新生代交替供给）。</div>
        <div class="grid-2">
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
                  ? `预算不足 €${r.cost}M`
                  : `真实余 ${remaining} · 新星常驻`;
            return `
              <button class="ap-sub-item" ${dis ? "disabled" : ""} data-act="ap-scout" data-id="${r.id}">
                <span class="ap-sub-head"><span>${esc(r.name)}</span><span class="tag emerald mono">€${r.cost}M</span></span>
                <span class="ap-sub-desc">${esc(why)}</span>
              </button>`;
          }).join("")}
        </div>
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
      ? "AP 已用完"
      : !s.coach
        ? "帅位空缺"
        : coachUsed
          ? "本回合已约谈主帅"
          : "";
    const pDis = noAp || !selPid || playerUsed;
    const pWhy = noAp ? "AP 已用完" : playerUsed ? "本回合已约谈球员" : "";
    drawer = `
      <div class="ap-drawer">
        <div class="grid-2" style="margin-bottom:7px;">
          <button class="ap-sub-item" ${coachDis ? "disabled" : ""} data-act="ap-talk-coach" data-mode="soothe">
            <span class="ap-sub-head"><span>画饼安抚主帅</span><span class="tag amber">-1 AP</span></span>
            <span class="ap-sub-desc">${esc(coachWhy || "关系 +7 · 话语权 +2")}</span>
          </button>
          <button class="ap-sub-item" ${coachDis ? "disabled" : ""} data-act="ap-talk-coach" data-mode="press">
            <span class="ap-sub-head"><span>敲打施压限权</span><span class="tag amber">-1 AP</span></span>
            <span class="ap-sub-desc">${esc(coachWhy || "话语权 -7 · 关系 -5 · 信任 +1")}</span>
          </button>
        </div>
        <select class="ap-select" id="ap-player-select">
          ${s.squad.map((p) => `<option value="${p.player_id}" ${p.player_id === selPid ? "selected" : ""}>${esc(p.name)}（${esc(p.position)} · 余${p.contract_years}年 · €${p.wage_k}K）</option>`).join("")}
        </select>
        <div class="grid-2">
          <button class="ap-sub-item" ${pDis ? "disabled" : ""} data-act="ap-talk-player" data-mode="morale">
            <span class="ap-sub-head"><span>安抚更衣室</span><span class="tag amber">-1 AP</span></span>
            <span class="ap-sub-desc">${esc(pWhy || "更衣室稳定 +6")}</span>
          </button>
          <button class="ap-sub-item" ${pDis ? "disabled" : ""} data-act="ap-talk-player" data-mode="probe">
            <span class="ap-sub-head"><span>试探续约底线</span><span class="tag amber">-1 AP</span></span>
            <span class="ap-sub-desc">${esc(pWhy || "下次续约周薪要求 -8%")}</span>
          </button>
        </div>
      </div>`;
  } else if (App.apSub === "media") {
    const poor = Engine.usableCash(s) + 0.001 < 3;
    const prPct = [0, 38, 64, 85][s.staff.pr.level] || 38;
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
        desc: `公关 Lv.${s.staff.pr.level} 胜率 ${prPct}%；低星失败暗藏反噬`,
        needCoach: true,
      },
    ];
    drawer = `
      <div class="ap-drawer">
        <div style="display:flex;flex-direction:column;gap:5px;">
          ${ops
            .map((op) => {
              const used = !!s.apUsesThisRound["media_" + op.id];
              const noCoach = op.needCoach && !s.coach;
              const dis = noAp || poor || used || noCoach;
              const why = noAp
                ? "本回合 AP 已用完"
                : used
                  ? "本回合已操作"
                  : noCoach
                    ? "帅位空缺"
                    : poor
                      ? "可用预算不足 €3M"
                      : "";
              return `
              <button class="ap-sub-item" ${dis ? "disabled" : ""} data-act="ap-media" data-id="${op.id}">
                <span class="ap-sub-head"><span>${esc(op.title)}</span><span class="tag amber mono">-1 AP · €3M</span></span>
                <span class="ap-sub-desc">${esc(why || op.desc)}</span>
              </button>`;
            })
            .join("")}
        </div>
      </div>`;
  } else if (App.apSub === "board") {
    const half = s.round <= 6 ? "H1" : "H2";
    const used = !!s.boardReportHalf[half];
    const dis = noAp || used;
    const why = noAp
      ? "本回合 AP 已用完"
      : used
        ? `${half === "H1" ? "上半程(T1–T6)" : "下半程(T7–T11)"}额度已用完`
        : "";
    drawer = `
      <div class="ap-drawer">
        <div style="font-size:11px;color:var(--muted);margin-bottom:6px;">每半程限 1 次（当前${half === "H1" ? "上半程" : "下半程"}），按排名与老板信任度审批。</div>
        <div class="grid-2">
          <button class="ap-sub-item" ${dis ? "disabled" : ""} data-act="ap-board" data-id="cash">
            <span class="ap-sub-head"><span>申请追加预算</span><span class="tag amber">-1 AP</span></span>
            <span class="ap-sub-desc">${esc(why || "争取 €8M–€14M 现金预算")}</span>
          </button>
          <button class="ap-sub-item" ${dis ? "disabled" : ""} data-act="ap-board" data-id="ffp">
            <span class="ap-sub-head"><span>申请 FFP 宽限</span><span class="tag amber">-1 AP</span></span>
            <span class="ap-sub-desc">${esc(why || "争取 €8M–€15M 合规额度")}</span>
          </button>
        </div>
      </div>`;
  }

  return `
    <div class="ap-box">
      <div class="ap-head">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="ap-title">${icon("bolt", "ico-sm")} 总监主动行动（AP：<span class="mono">${s.ap}/${s.maxAp}</span>）</span>
          ${activeBuffs.map((b) => `<span class="tag royal">${esc(b)}</span>`).join("")}
        </div>
        <div class="ap-dots">
          <i class="ap-dot ${s.ap < 1 ? "used" : ""}"></i>
          <i class="ap-dot ${s.ap < 2 ? "used" : ""}"></i>
        </div>
      </div>
      <div class="grid-2">
        <button class="ap-btn ${App.apSub === "scout" ? "active" : ""}" data-act="ap-sub" data-sub="scout">
          <strong>定向挖宝 (-1 AP)</strong><span>考察南美/荷甲/葡超</span>
        </button>
        <button class="ap-btn ${App.apSub === "talk" ? "active" : ""}" data-act="ap-sub" data-sub="talk">
          <strong>主动约谈 (-1 AP)</strong><span>主帅/刺头/合同年核心</span>
        </button>
        <button class="ap-btn ${App.apSub === "media" ? "active" : ""}" data-act="ap-sub" data-sub="media">
          <strong>舆论操作 (-1 AP)</strong><span>吹捧抬价/压权/施压</span>
        </button>
        <button class="ap-btn ${App.apSub === "board" ? "active" : ""}" data-act="ap-sub" data-sub="board">
          <strong>汇报要钱 (-1 AP)</strong><span>申请追加预算或 FFP</span>
        </button>
      </div>
      ${drawer}
    </div>`;
}

/* ============================================================
 * Screen 08：T12 赛季审计与结算（3 大结局分支）
 * ============================================================ */
function renderAuditScreen(s) {
  const a = s.audit;
  const repDelta = a.repDelta != null ? a.repDelta : a.met ? 12 : -8;
  const repVal =
    a.reputation != null
      ? a.reputation
      : (s.career && s.career.reputation) || 60;
  const netSpend =
    a.netSpend != null
      ? a.netSpend
      : round1((s.seasonStats.sold || 0) - (s.seasonStats.bought || 0));
  const ffpPass = !a.ffpPenalty;
  const comment = a.boardComment || a.notes.join("；");

  return `
    <div class="kv-grid mono">
      <div class="kv-box">
        <span>最终联赛排名</span>
        <strong style="color:${a.met ? "var(--emerald)" : "var(--rose)"};">第 ${a.finalRank} 名（${a.met ? "达标" : "未达标"}）</strong>
      </div>
      <div class="kv-box">
        <span>年度转会净投入</span>
        <strong>${fmtEurSigned(netSpend)}</strong>
      </div>
      <div class="kv-box">
        <span>FFP 终审结果</span>
        <strong style="color:${ffpPass ? "var(--emerald)" : "var(--rose)"};">${ffpPass ? "安全通过" : "违规扣 6 分"}</strong>
      </div>
      <div class="kv-box">
        <span>总监声望变化</span>
        <strong style="color:${repDelta >= 0 ? "var(--royal)" : "var(--rose)"};">${repDelta >= 0 ? "+" + repDelta : repDelta}（${repVal}）</strong>
      </div>
    </div>

    <div class="split-grid">
      <div class="card ${a.met ? "emerald-top" : "rose-top"}">
        <div class="card-kicker"><span>董事会年度评语</span><span class="tag ${a.met ? "emerald" : "rose"}">信任 ${Math.round(a.newTrust)}</span></div>
        <div class="quote-board ${a.met ? "" : "bad"}">“${esc(comment)}”</div>
        <div style="margin-top:8px;">
          ${a.notes.map((n) => `<div class="kv-row"><span>${esc(n)}</span></div>`).join("")}
          <div class="kv-row"><span>下季基础预算 / 主帅去留</span><strong class="mono">€${a.budgetNext}M · ${esc(a.coachVerdict)}</strong></div>
        </div>
      </div>

      <div class="card royal-top">
        <div class="card-kicker"><span>生涯下一步选择</span><span class="tag royal">3 种走向</span></div>
        <div class="choice-list">
          <button class="choice-btn" ${s.gameOver ? "disabled" : ""} data-act="next-season">
            ① 留任加薪，带原班阵容开启第 ${s.season + 1} 季
            <small>${s.gameOver ? "任期已终止，无法留任" : `下季预算 +€${a.budgetNext}M · 保留全部球员成长、青训与关系`}</small>
          </button>
          <button class="choice-btn" ${!s.gameOver && a.eliteOffer ? "" : "disabled"} data-act="accept-elite">
            ② 接受欧洲豪门挖角跳槽${a.eliteOffer ? `（${esc(clubDisplayName(a.eliteOffer.clubId, a.eliteOffer.name))}）` : ""}
            <small>${a.eliteOffer ? `已解锁 · 接手 ${esc(a.eliteOffer.league)} 豪门（预算 €${a.eliteOffer.budget}M）` : "声望 ≥ 75 或带队超额达标解锁 · 接手全新预算与更衣室"}</small>
          </button>
          <button class="choice-btn" data-act="back-lobby">
            ③ 返回选队重开新档
            <small>保留生涯历史记录，或前往五大联赛重新选择起点</small>
          </button>
        </div>
      </div>
    </div>`;
}

/* ============================================================
 * Screen 02：待办消息工作台主体
 * ============================================================ */
function renderInboxTab(s) {
  if (s.round === 12 && s.audit) return renderAuditScreen(s);
  const rd = ROUND_INFO[s.round];
  const dots = Array.from({ length: 12 }, (_, idx) => {
    const n = idx + 1;
    const isWin = [3, 4, 8].includes(n);
    const cls = n < s.round ? "done" : n === s.round ? "now" : "";
    return `<div class="round-dot ${isWin ? "win" : ""} ${cls}" title="T${n}"></div>`;
  }).join("");

  let phaseCard = "";
  if (!s.sponsor && s.round === 1) {
    phaseCard = renderInlineSponsorCards(
      s,
      "原赞助已到期：请签署新赛季胸前赞助",
    );
  } else if (s.round === 1 && s.sponsor && s.sponsor.isExisting) {
    phaseCard = `
      <div class="card emerald-top">
        <div class="card-kicker"><span>T01 赛季筹备 · 非强制锁死</span><span class="tag emerald">原赞助存续中</span></div>
        <div class="card-title">${icon("briefcase")} 胸前赞助存续中（不阻断推进）</div>
        <p class="card-desc">既有胸前赞助（T09 尾款 €${s.sponsor.tailAmount}M）仍在生效期，可直接推进或主动重签更高报价。</p>
        <button class="mini-btn" data-act="open-modal" data-modal="sponsor">打开 T1 招商弹窗（3 选 1）</button>
      </div>`;
  }

  if (s.round === 2 && s.coach) {
    const w = Engine.coachWishes(s);
    phaseCard = `
      <div class="card royal-top">
        <div class="card-kicker"><span>T02 备战评估 · 免强制选帅</span><span class="tag royal">${esc(s.coach.tactic)}</span></div>
        <div class="card-title">${icon("users")} 现任主帅备忘 · ${esc(s.coach.name)}</div>
        <p class="card-desc">当前体系契合度 <strong class="mono">${w.fitPct}%</strong>，主帅建议夏窗优先补强「<strong>${esc(w.weakPos)}</strong>」。无需打卡确认，可自由使用 AP 或推进至夏窗。</p>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${!s.coachExtendedThisSeason && !s.coach.isInterim ? `<button class="mini-btn pri" data-act="extend-coach">提前续约+2年 (€3M)</button>` : ""}
          <button class="mini-btn warn" data-act="fire-coach">主动换帅 (违约金 €${s.coach.release_clause_m || 0}M)</button>
        </div>
      </div>`;
  }

  // 随机突发事件卡（中性统一边框，①②③ 清晰排版）
  const totalEv = s.inboxEvents.length;
  const eventCards = s.inboxEvents
    .map((ev, eIdx) => {
      const evDef =
        ev.eventId === "__custom__" || ev.eventId === "academy_trial"
          ? null
          : EVENTS_DATA.find((x) => x.id === ev.eventId);
      const isFocused = App.focusEventUid === ev.uid;
      const topCls = ev.isFlag
        ? "rose-top"
        : ev.isAI
          ? "royal-top"
          : "amber-top";
      const tagCls = ev.isFlag ? "rose" : ev.isAI ? "royal" : "amber";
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
        <button class="choice-btn" ${can ? "" : "disabled"} data-act="resolve-event" data-uid="${ev.uid}" data-idx="${idx}">
          ${circledNum(idx)} ${esc(o.label)}
          <small>${esc(o.hint)}${can ? "" : "（不可用：预算或名额不足）"}</small>
        </button>`;
        })
        .join("");
      return `
      <div class="card ${topCls} ${isFocused ? "pulse-focus" : ""}" data-ev-uid="${ev.uid}">
        <div class="card-kicker">
          <span>随机事件 ${eIdx + 1}/${totalEv} · ${esc(ev.tag)}</span>
          <span class="tag ${tagCls}">${ev.isFlag ? "因果伏笔爆发" : ev.isAI ? "AI 突发" : "条件权重触发"}</span>
        </div>
        <div class="card-title">${esc(ev.title)}</div>
        <p class="card-desc">${esc(ev.text)}</p>
        <div class="choice-list">${opts}</div>
      </div>`;
    })
    .join("");

  const calmCard =
    s.round >= 2 &&
    s.round <= 11 &&
    s.inboxEvents.length === 0 &&
    s.lastRoundEventCount === 0
      ? `
    <div class="card emerald-top">
      <div class="card-kicker"><span>本回合局势平稳</span><span class="tag emerald">0 突发危机</span></div>
      <div class="card-title">${icon("check")} 自由运营窗口</div>
      <p class="card-desc">俱乐部运行顺畅。你可以使用上方 2 点 AP 定向挖宝、约谈核心或操盘舆论，也可直接推进至下一赛程节点。</p>
    </div>`
      : "";

  let matchCard = "";
  if (s.lastWindow && s.lastWindow.round === s.round) {
    const lw = s.lastWindow;
    const rankDiff = lw.rankBefore ? lw.rankBefore - lw.rank : 0;
    const chips = lw.results
      .map(
        (r) => `
      <div class="match-chip ${r.result}">
        <span><span class="mono" style="color:var(--muted-light);">R${r.round}</span> ${r.home ? "主" : "客"} ${esc(r.oppShort)}</span>
        <strong class="mono">${r.gf}-${r.ga} ${r.result === "W" ? "胜" : r.result === "D" ? "平" : "负"}</strong>
      </div>`,
      )
      .join("");
    matchCard = `
      <div class="card navy-top">
        <div class="card-kicker">
          <span>赛后头条摘要 · 第 ${lw.from}–${lw.to} 轮</span>
          <span class="tag ${rankDiff > 0 ? "emerald" : rankDiff < 0 ? "rose" : "royal"} mono">${lw.w}胜${lw.d}平${lw.l}负 · 第${lw.rank}名</span>
        </div>
        <div class="match-chips">${chips}</div>
      </div>`;
  }

  let aiStrip = "";
  if (App.pref.aiAdvisorVisible) {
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
    aiStrip = `
      <div class="card royal-top">
        <div class="card-kicker">
          <span>可选 AI 总监智囊</span>
          <span class="tag royal">${App.aiConfig.enabled && App.aiConfig.apiKey ? "LLM 实时" : "离线雷达"}</span>
        </div>
        <div class="card-title">${icon("sparkle")} ${esc(aiRadar.headline)}</div>
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:8px;">
          ${aiRadar.alerts.length ? `<div style="color:var(--rose);margin-bottom:3px;">• ${esc(aiRadar.alerts[0].text)}</div>` : ""}
          ${aiRadar.tips
            .slice(0, 2)
            .map((t) => `<div style="margin-bottom:2px;">• ${esc(t)}</div>`)
            .join("")}
        </div>
        <div style="display:flex;gap:6px;">
          <button class="mini-btn pri" style="flex:1;" data-act="open-modal" data-modal="ai">${icon("inbox", "ico-sm")} 办公室面谈</button>
          <button class="mini-btn" style="flex:1;" ${canGenAI && !App.aiBusy ? "" : "disabled"} data-act="gen-ai-event">
            ${icon("bolt", "ico-sm")} ${App.aiBusy ? "生成中…" : aiGenWhy || "额外突发加戏"}
          </button>
        </div>
      </div>`;
  }

  const recentNews = s.news.slice().reverse().slice(0, 8);
  const summaryCard = `
    <div class="card navy-top">
      <div class="card-kicker">
        <span>${rd.code} · ${esc(rd.title)}</span>
        <span class="tag ${rd.window ? "amber" : ""}">${rd.window ? "转会窗开放" : esc(intensityMeta(s.eventIntensity || "normal").label)}</span>
      </div>
      <p class="card-desc">${esc(rd.blurb)} 下回合将按当前局势动态弹出 <strong>0–2 个</strong>随机事件。</p>
      <div class="round-dots">${dots}</div>
    </div>`;

  const newsHtml = recentNews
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
    <div class="inbox-layout">
      <div class="inbox-main">
        ${renderApBox(s)}
        ${phaseCard}
        ${eventCards}
        ${calmCard}
        ${matchCard}
        ${aiStrip}
      </div>
      <div class="inbox-side">
        ${summaryCard}
        ${careerPanel(s)}
        <div class="section-heading"><span>俱乐部动态与赛后简报</span><span class="mono">${s.news.length} 条</span></div>
        <div class="news-list">${newsHtml || '<div class="card" style="text-align:center;color:var(--muted);">暂无新动态</div>'}</div>
      </div>
    </div>`;
}

/* ============================================================
 * Screen 03：阵容与转会（3 子 Tab：一线队名单 / 转会市场 / 挂牌与租借）
 * ============================================================ */
function renderTransferTab(s) {
  const open = Engine.isWindowOpen(s);
  const stage = Engine.powerStage(s);
  const pinnedId = Engine.coachPinnedTargetId(s);
  const allTargets = Engine.allMarketTargets(s);
  const loans = Array.isArray(s.loanedPlayers) ? s.loanedPlayers : [];
  const listedCount = (s.listing ? 1 : 0) + loans.length;

  const switcher = `
    <div class="subtabs">
      <button class="subtab ${App.transferSub === "squad" ? "active" : ""}" data-act="transfer-sub" data-sub="squad">一线队名单 (${s.squad.length})</button>
      <button class="subtab ${App.transferSub === "market" ? "active" : ""}" data-act="transfer-sub" data-sub="market">转会市场 (${allTargets.length})</button>
      <button class="subtab ${App.transferSub === "listed" ? "active" : ""}" data-act="transfer-sub" data-sub="listed">挂牌与租借${listedCount ? ` (${listedCount})` : ""}</button>
    </div>`;

  let body = "";
  if (App.transferSub === "squad") {
    const squadItems = s.squad
      .slice()
      .sort((a, b) => b.ability - a.ability)
      .map((p) => {
        const fits = s.coach ? p.tactic_tags.includes(s.coach.tactic) : true;
        const rejected = Engine.coachRejectsPlayer(s, p);
        const injured = (p.injuredRounds || 0) > 0;
        const lockedTrustee = stage >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT);
        const saleBlocked = !!s.saleBlocked[p.player_id];
        const canSell =
          open && s.squad.length > 4 && !lockedTrustee && !saleBlocked;
        const loanChk = Engine.canLoanOut(s, p);
        const potentialText = Engine.prospectPotentialText(p);
        const probed = !!(
          s.playerRenewalDiscount && s.playerRenewalDiscount[p.player_id]
        );

        // 主标签（对齐原型风格：绝对核心/合同年/主帅嫡系/青训高潜/高薪波动）
        let badgeHtml = `<span class="tag">${esc(p.role_promise)}</span>`;
        if (hasTrait(p, COACH_TRUSTEE_TRAIT))
          badgeHtml = `<span class="tag royal">主帅嫡系</span>`;
        else if (p.contract_years <= 1)
          badgeHtml = `<span class="tag amber">合同年</span>`;
        else if (
          p.origin === "youth" ||
          (p.age <= 21 && Engine.prospectPotentialBasis(p) >= 82)
        )
          badgeHtml = `<span class="tag emerald">青训高潜</span>`;
        else if (p.role_promise === "绝对核心")
          badgeHtml = `<span class="tag amber">绝对核心</span>`;
        else if (hasTrait(p, "高薪包袱"))
          badgeHtml = `<span class="tag rose">高薪包袱</span>`;

        const sellLabel = lockedTrustee
          ? "禁售"
          : p.age >= 32 || p.contract_years <= 1
            ? "清洗"
            : "挂牌";
        const sellBtnCls = lockedTrustee
          ? ""
          : p.contract_years <= 1 || hasTrait(p, "高薪包袱")
            ? "danger"
            : "";

        return `
        <div class="row-item ${injured || rejected ? "danger-row" : ""}">
          <div class="row-left">
            <strong>
              ${esc(p.name)}
              ${badgeHtml}
              ${injured ? `<span class="tag rose">伤缺${p.injuredRounds}段</span>` : ""}
              ${rejected ? `<span class="tag rose">雪藏</span>` : ""}
              ${probed ? `<span class="tag royal">压薪-8%</span>` : ""}
            </strong>
            <small class="mono"><span class="nw">${esc(p.position)} ${p.age}岁</span> · <span class="nw">能力 ${p.ability} / 潜 ${potentialText}</span> · <span class="nw">周薪 €${p.wage_k}K</span> · <span class="nw">剩${p.contract_years}年</span></small>
            <small>身价 €${p.market_value_m}M · <span style="color:${fits ? "var(--emerald)" : "var(--amber)"};">${fits ? "契合战术" : "战术不合"}</span>${(p.traits || []).length ? " · " + esc(p.traits.slice(0, 2).join(" / ")) : ""}</small>
          </div>
          <div class="row-actions">
            <button class="mini-btn ${p.contract_years <= 2 ? "pri" : ""}" data-act="start-renew" data-id="${p.player_id}">续约</button>
            ${loanChk.ok ? `<button class="mini-btn" data-act="loan-out" data-id="${p.player_id}">外租</button>` : ""}
            <button class="mini-btn ${sellBtnCls}" ${canSell ? "" : "disabled"} title="${canSell ? "挂牌收集报价" : !open ? "仅夏/冬窗开放" : lockedTrustee ? "阶段2主帅否决" : saleBlocked ? "本窗抬价谈崩" : "至少保留4人"}" data-act="start-sell" data-id="${p.player_id}">${sellLabel}</button>
          </div>
        </div>`;
      })
      .join("");
    body = `<div class="row-grid">${squadItems}</div>`;
  } else if (App.transferSub === "market") {
    const scoutLv = s.staff.chief_scout.level;
    const medLv = s.staff.medical.level;
    const posPills = ["all", "前锋", "中场", "后卫", "门将"]
      .map(
        (pos) => `
      <button class="f-pill ${App.marketPosFilter === pos ? "active" : ""}" data-act="market-pos" data-pos="${pos}">
        ${pos === "all" ? "全部" : pos}
      </button>`,
      )
      .join("");

    const stageNotice =
      stage >= 3
        ? `<div class="card rose-top"><p class="card-desc" style="color:var(--rose);">主帅全面夺权中：自主买人审批权已被冻结，请先前往「制服组」反制！</p></div>`
        : stage >= 2
          ? `<div class="card amber-top"><p class="card-desc">权力瓜分阶段：50% 预算被锁，当前可用 <strong class="mono">€${Engine.usableCash(s)}M</strong>。</p></div>`
          : !open
            ? `<div class="card"><p class="card-desc">当前为休窗期（仅 T03/T04 夏窗与 T08 冬窗开放签约）。可先在待办页用 AP 派球探定向挖宝，提前扩充目标池。</p></div>`
            : "";

    const filtered = allTargets.filter((t) =>
      posMatchesFilter(t.position, App.marketPosFilter),
    );
    const items = filtered
      .map((t) => {
        const m = s.market[t.player_id];
        const ask = Engine.effectiveAskingFee(s, t);
        const range = Engine.reservePriceRange(s, t, ask);
        const isBargain = s.round === 8 && t.player_id === "mkt_04";
        const fits = s.coach ? t.tactic_tags.includes(s.coach.tactic) : false;
        const isPinned = pinnedId === t.player_id && !m.signed && !m.gone;
        const showTrap = scoutLv >= 2 && t.is_kickback_trap;
        const showInjury = medLv >= 2 && t.hidden_injury_risk;
        const isWonderkid =
          t.age <= 22 && Engine.prospectPotentialBasis(t) >= 82;
        const blacklisted = m.blacklistWindow === Engine.currentWindowKey(s);
        const disabled =
          !open || stage >= 3 || m.signed || m.gone || blacklisted;
        const potentialText = Engine.prospectPotentialText(t);

        let tagHtml = isWonderkid
          ? `<span class="tag emerald">高潜新星</span>`
          : fits
            ? `<span class="tag royal">契合即战力</span>`
            : `<span class="tag">${esc(t.desired_role)}</span>`;
        if (showTrap) tagHtml = `<span class="tag rose">疑似回扣</span>`;
        else if (isBargain) tagHtml = `<span class="tag amber">冬窗65折</span>`;
        else if (isPinned) tagHtml = `<span class="tag amber">主帅钦点</span>`;
        else if (t.scoutRegion)
          tagHtml = `<span class="tag emerald">${esc(t.scoutRegion)}</span>`;

        const rowCls = showTrap
          ? "danger-row"
          : isWonderkid && !m.signed && !m.gone
            ? "highlight"
            : isPinned
              ? "pinned-row"
              : "";
        const btnText = m.signed
          ? "已签入"
          : m.gone
            ? "已转会"
            : blacklisted
              ? "已拉黑"
              : stage >= 3
                ? "已冻结"
                : !open
                  ? "休窗"
                  : showTrap
                    ? "谨慎"
                    : isWonderkid
                      ? "谈判"
                      : "报价";
        const btnCls = disabled
          ? ""
          : showTrap
            ? "danger"
            : isWonderkid || fits
              ? "pri"
              : "";

        return `
        <div class="row-item ${rowCls}" style="${m.signed || m.gone ? "opacity:0.52;" : ""}">
          <div class="row-left">
            <strong>
              ${esc(t.name)}
              ${tagHtml}
              ${showInjury ? `<span class="tag rose">旧伤隐患</span>` : ""}
              ${t.is_newgen ? `<span class="tag royal">新生代</span>` : ""}
            </strong>
            <small>${esc(scoutReport(t))}</small>
            <small class="mono">${esc(t.position)} ${t.age}岁 · 评估能力 ${scoutLv >= 2 ? `${t.true_ability} / 潜 ${potentialText}` : esc(t.scouted_ability_range)} · 标价 €${ask}M</small>
            <small class="mono" style="color:${range.isOverpriced ? "var(--rose)" : isWonderkid ? "var(--royal)" : "var(--muted)"};">
              ${range.isOverpriced ? `公允估值：€${range.fairLo}M–€${range.fairHi}M（严重溢价）` : `底价区间：€${range.lo}M–€${range.hi}M`} · 期薪 €${t.desired_wage_k}K
            </small>
            <div style="margin-top:3px;display:flex;align-items:center;gap:6px;">
              <span style="font-size:10.5px;color:var(--muted-light);">耐心</span>${pipsHtml(m.clubPatience, t.club_patience)}
            </div>
          </div>
          <div class="row-actions">
            <button class="mini-btn ${btnCls}" ${disabled ? "disabled" : ""} data-act="start-buy" data-id="${t.player_id}">${btnText}</button>
          </div>
        </div>`;
      })
      .join("");

    body = `<div class="filter-strip">${posPills}</div>${stageNotice}${items ? `<div class="row-grid">${items}</div>` : '<div class="card" style="text-align:center;color:var(--muted);">该位置暂无目标，可尝试使用 AP 定向挖宝。</div>'}`;
  } else {
    // SubTab 3: 挂牌与租借（收到报价 + 外租练级池）
    let listingCard = "";
    if (s.listing) {
      const l = s.listing;
      const cfoProb = [0, 38, 65, 88][s.staff.cfo.level] || 38;
      listingCard = `
        <div class="card royal-top">
          <div class="card-kicker">
            <span>收到报价 · ${esc(l.playerName)}（身价 €${l.value}M）</span>
            <span class="tag amber">${l.offers.length} 份报价</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:5px;">
            ${l.offers
              .map(
                (o) => `
              <div class="row-item sub">
                <div class="row-left">
                  <strong>${esc(o.buyer)} <span class="tag emerald mono">€${o.total}M</span></strong>
                  <small>${esc(o.label)} · ${esc(o.desc)}</small>
                </div>
                <button class="mini-btn pri" data-act="sell-accept" data-id="${o.id}">接受</button>
              </div>`,
              )
              .join("")}
          </div>
          <div style="display:flex;gap:6px;margin-top:8px;">
            <button class="mini-btn warn" style="flex:1;" ${l.raised ? "disabled" : ""} data-act="sell-raise">
              ${l.raised ? "本轮已抬价" : `抬价 15%（财务 Lv.${s.staff.cfo.level} · ${cfoProb}%）`}
            </button>
            <button class="mini-btn" data-act="sell-cancel">撤回挂牌</button>
          </div>
        </div>`;
    } else {
      const sellables = Engine.getSellablePlayers(s, false)
        .slice()
        .sort(
          (a, b) => a.contract_years - b.contract_years || b.wage_k - a.wage_k,
        )
        .slice(0, 4);
      listingCard = `
        <div class="card royal-top">
          <div class="card-kicker"><span>挂牌出售与报价中心</span><span class="tag">${open ? "窗口开放" : "休窗期"}</span></div>
          ${
            open && sellables.length
              ? `
            <p class="card-desc">选择队内球员挂牌出售，将即时收到纯现金、高价分期或二转分成等多风格报价。</p>
            <div style="display:flex;flex-direction:column;gap:5px;">
              ${sellables
                .map(
                  (p) => `
                <div class="row-item sub">
                  <div class="row-left">
                    <strong>${esc(p.name)} <span class="tag">${esc(p.position)} ${p.age}岁</span></strong>
                    <small class="mono">身价 €${p.market_value_m}M · 周薪 €${p.wage_k}K · 剩${p.contract_years}年</small>
                  </div>
                  <button class="mini-btn danger" data-act="start-sell" data-id="${p.player_id}">挂牌</button>
                </div>`,
                )
                .join("")}
            </div>`
              : `<p class="card-desc">${open ? "暂无可挂牌球员。" : "当前处于休窗期，夏窗（T03/T04）或冬窗（T08）开放后可在一线队名单或此处挂牌出售球员。"}</p>`
          }
        </div>`;
    }

    const loanCard = `
      <div class="card navy-top">
        <div class="card-kicker"><span>外租练级池</span><span class="tag ${loans.length ? "emerald" : ""}">${loans.length} 人在外</span></div>
        ${
          loans.length
            ? `
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;">
            ${loans
              .map((lp) => {
                const valGain = round1(
                  lp.market_value_m - (lp.valueAtLoan || lp.market_value_m),
                );
                const abGain = lp.ability - (lp.abilityAtLoan || lp.ability);
                return `
                <div class="row-item sub">
                  <div class="row-left">
                    <strong>${esc(lp.name)} <span class="tag royal">${esc(lp.position)} ${lp.age}岁</span></strong>
                    <small class="mono">外租${esc(lp.loanClub)} · 能力 ${lp.ability}${abGain > 0 ? ` (+${abGain})` : ""} · 身价 €${lp.market_value_m}M${valGain > 0 ? ` (+€${valGain}M)` : ""}</small>
                  </div>
                  <button class="mini-btn" data-act="recall-loan" data-id="${lp.player_id}">召回</button>
                </div>`;
              })
              .join("")}
          </div>`
            : `<p class="card-desc">暂无外租球员。在转会窗期间，点击一线队中 25 岁以下或替补球员的「外租」即可送往卫星联赛练级并释放周薪。</p>`
        }
      </div>`;

    body = `<div class="split-grid">${listingCard}${loanCard}</div>`;
  }

  return switcher + body;
}

/* ============================================================
 * Screen 05：制服组更换 & 权斗（完整 5 岗 + 动态 staff.json 候选池）
 * ============================================================ */
function renderStaffTab(s) {
  const stg = Engine.stageMeta(s);
  const stgIdx = Engine.powerStage(s);
  const pwr = s.coach ? Math.round(s.coach.power) : 0;
  const activeRole = defaultStaffRole(s);

  let coachCard = "";
  if (s.coach) {
    const c = s.coach;
    const counters = [
      { kind: "media", label: "媒体放风 (-5M)", cls: "warn" },
      { kind: "report", label: "报告制衡", cls: "pri" },
      { kind: "bet", label: "战绩对赌陷阱", cls: "" },
      { kind: "fire", label: "紧急换帅", cls: "danger" },
    ]
      .map((item) => {
        const av = Engine.counterAvailability(s, item.kind);
        return `
        <button class="mini-btn ${av.ok ? item.cls : ""}" style="flex-direction:column;align-items:flex-start;padding:7px 9px;white-space:normal;text-align:left;" ${av.ok ? "" : "disabled"} data-act="counter" data-kind="${item.kind}">
          <span style="font-size:12px;">${item.label}</span>
          <span style="font-size:10px;font-weight:500;opacity:0.84;margin-top:2px;">${esc(av.ok ? (item.kind === "media" || item.kind === "report" ? `胜率 ${Math.round(av.chance * 100)}%` : item.kind === "fire" ? `违约金 €${c.release_clause_m || 0}M` : "€12M · 翻车免违约金") : av.reason)}</span>
        </button>`;
      })
      .join("");

    coachCard = `
      <div class="card rose-top">
        <div class="card-kicker">
          <span>主帅 4 阶段夺权进度 · ${esc(c.name)}</span>
          <span class="tag ${stgIdx >= 2 ? "rose" : stgIdx === 1 ? "amber" : "emerald"}">${esc(stageLabelText(stgIdx))}</span>
        </div>
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:4px;">
          战术「${esc(c.tactic)}」 · 执教 <b style="color:var(--navy);" class="mono">${c.ability}</b> · 野心 <b style="color:var(--navy);" class="mono">${c.ambition}</b> · 关系 <b style="color:var(--navy);" class="mono">${Math.round(c.relation)}</b> · 余 <b class="mono">${c.contract_years}年</b>
        </div>
        <div class="power-segs">
          <div class="power-seg ${pwr > 0 ? "s0" : ""}"></div>
          <div class="power-seg ${pwr >= 50 ? "s1" : ""}"></div>
          <div class="power-seg ${pwr >= 70 ? "s2" : ""}"></div>
          <div class="power-seg ${pwr >= 90 ? "s3" : ""}"></div>
          <div class="power-needle" style="left:${clamp(pwr, 2, 98)}%;"></div>
        </div>
        <div class="gauge-labels mono"><span>0 正常</span><span>50 施压</span><span>70 瓜分</span><span>90 夺权</span></div>
        <p class="card-desc" style="margin-bottom:7px;">${esc(stg.note)}</p>
        ${s.bet && s.bet.active ? `<span class="tag amber" style="margin-bottom:6px;">战绩对赌生效中（下赛段结算）</span>` : ""}
        ${s.backedCoach ? `<span class="tag amber" style="margin-bottom:6px;">死保主帅考察期中</span>` : ""}
        ${c.relation < 30 ? `<span class="tag rose" style="margin-bottom:6px;">关系 &lt; 30：正雪藏新援</span>` : ""}
        <div class="grid-2">${counters}</div>
        ${
          !c.isInterim && !s.coachExtendedThisSeason
            ? `
          <button class="mini-btn block" style="margin-top:7px;" ${Engine.usableCash(s) >= 3 ? "" : "disabled"} data-act="extend-coach">
            提前续约 2 年 (€3M · 关系 +12，话语权 −4)${Engine.usableCash(s) < 3 ? " · 预算不足" : ""}
          </button>`
            : ""
        }
      </div>`;
  } else {
    coachCard = `
      <div class="card amber-top">
        <div class="card-kicker"><span>帅位空缺</span><span class="tag amber">待任命</span></div>
        <div class="card-title">${icon("users")} 请任命新任主帅</div>
        <p class="card-desc">当前阵容最契合的战术体系为「<strong>${esc(bestFitTactic(s))}</strong>」。</p>
        <button class="mini-btn pri block" data-act="open-modal" data-modal="hire">打开自由身教练市场</button>
      </div>`;
  }

  let youthCard = "";
  if (s.world.legacy && s.youthProspect) {
    const y = s.youthProspect;
    const sellEst = Engine.prospectSaleValue(y);
    const potentialText = Engine.prospectPotentialText(y);
    const fullSquad = s.squad.length >= 30;
    youthCard = `
      <div class="card emerald-top">
        <div class="card-kicker"><span>本季青训产出</span><span class="tag emerald mono">潜力评估 ${potentialText}</span></div>
        <div class="card-title">${icon("sprout")} ${esc(y.name)}（${esc(y.position)} · ${y.age}岁）</div>
        <p class="card-desc">能力 <strong class="mono">${y.ability}</strong> · 周薪 <strong class="mono">€${y.wage_k}K</strong> · ${esc(y.tactic_tags.join(" / "))}</p>
        <div style="display:flex;gap:6px;">
          <button class="mini-btn pri" style="flex:1;" ${fullSquad ? "disabled" : ""} data-act="promote-youth">${fullSquad ? "一线队已满" : "破格提拔一线队"}</button>
          <button class="mini-btn" style="flex:1;" data-act="sell-youth">套现 €${sellEst}M 纯利</button>
        </div>
      </div>`;
  }

  // 当前 5 大核心岗位（点击「更换 / 急换」即切换下方候选池）
  const staffRows = STAFF_KEYS.map((k) => {
    const m = STAFF_META[k],
      st = s.staff[k];
    const isSel = k === activeRole;
    const nextCost = st.level < 3 ? STAFF_UPGRADE_COST[st.level + 1] : null;
    const canUp = nextCost != null && Engine.usableCash(s) + 0.001 >= nextCost;
    const urgent = st.level <= 1;
    const parts = String(st.trait || "")
      .split("·")
      .map((x) => x.trim())
      .filter(Boolean);
    return `
      <div class="row-item ${isSel ? "selected-role" : urgent ? "danger-row" : ""}">
        <div class="row-left">
          <strong>
            ${esc(m.label)}
            <span class="tag ${starTagCls(st.level)}">${starsText(st.level)}</span>
          </strong>
          <div class="attr-mini">
            <span>现任 <b>${esc(st.name)}</b></span>
            ${parts.map((pt) => `<span>${esc(pt)}</span>`).join("")}
            ${urgent ? `<span style="color:var(--rose);font-weight:700;">能力短板</span>` : ""}
          </div>
        </div>
        <div class="row-actions">
          ${nextCost != null ? `<button class="mini-btn" ${canUp ? "" : "disabled"} title="${canUp ? "投入预算直接升级当前团队" : "可用预算不足"}" data-act="upgrade-staff" data-key="${k}">升${st.level + 1}★ €${nextCost}M</button>` : ""}
          <button class="mini-btn ${urgent ? "danger" : isSel ? "pri" : ""}" data-act="select-staff-role" data-key="${k}">${urgent ? "急换" : "更换"}</button>
        </div>
      </div>`;
  }).join("");

  // 下方动态招聘候选池（对齐 Screen 05 标注 ⑨）
  const roleMeta = STAFF_META[activeRole];
  const incumbent = s.staff[activeRole];
  const staffMarket = Array.isArray(s.staffMarket) ? s.staffMarket : [];
  const roleCands = staffMarket.filter((c) => c.role === activeRole);
  const candHtml = roleCands.length
    ? roleCands
        .map((c, idx) => {
          const affordable = Engine.usableCash(s) + 0.001 >= c.signing_fee_m;
          const deltaTag =
            c.level > incumbent.level
              ? `<span class="tag emerald">升至 ${c.level}★</span>`
              : c.level < incumbent.level
                ? `<span class="tag amber">降档</span>`
                : "";
          return `
      <div class="row-item sub">
        <div class="row-left">
          <strong>
            ${esc(c.name)}
            <span class="tag ${starTagCls(c.level)}">${starsText(c.level)}</span>
            ${deltaTag}
          </strong>
          <small class="mono">${esc(c.trait)} · 签字费 €${c.signing_fee_m}M</small>
          <small>${esc(c.flavor || "履历扎实的制服组候选人。")}</small>
        </div>
        <div class="row-actions">
          <button class="mini-btn ${idx === 0 ? "pri" : ""}" ${affordable ? "" : "disabled"} title="${affordable ? "" : "可用预算不足"}" data-act="hire-staff-candidate" data-id="${esc(c.id)}">
            ${affordable ? "聘用" : `需€${c.signing_fee_m}M`}
          </button>
        </div>
      </div>`;
        })
        .join("")
    : `<p class="card-desc">本赛季「${esc(roleMeta.label)}」岗位已完成换血，下赛季开启时自动刷新新一批候选人。</p>`;

  return `
    <div class="staff-layout">
      <div class="staff-col">
        ${coachCard}
        <div class="card navy-top">
          <div class="card-kicker"><span>当前 5 大核心岗位</span><span class="tag royal">可随时更换</span></div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;">${staffRows}</div>
        </div>
      </div>
      <div class="staff-col">
        <div class="card royal-top" id="staff-candidate-card">
          <div class="card-kicker">
            <strong style="color:var(--navy);font-size:12.5px;">招聘候选 · ${esc(roleMeta.label)}</strong>
            <span class="tag royal">staff.json · 每季刷新</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;">${candHtml}</div>
        </div>
        ${s.world.legacy ? youthCard : ""}${academyPanel(s)}
      </div>
    </div>`;
}

/* ============================================================
 * Screen 06：积分财报 & 设置（3 子 Tab：联赛积分榜 / 财报公式 / 生涯设置）
 * ============================================================ */
function renderFinanceTab(s) {
  const switcher = `
    <div class="subtabs">
      <button class="subtab ${App.financeSub === "table" ? "active" : ""}" data-act="finance-sub" data-sub="table">联赛积分榜</button>
      <button class="subtab ${App.financeSub === "fin" ? "active" : ""}" data-act="finance-sub" data-sub="fin">财报公式</button>
      <button class="subtab ${App.financeSub === "settings" ? "active" : ""}" data-act="finance-sub" data-sub="settings">生涯设置</button>
    </div>`;

  let body = "";
  if (App.financeSub === "table") {
    const rows = Engine.standings(s);
    const sackRank = s.board.sack_trigger_rank;
    const trs = rows
      .map((r) => {
        const zoneCls =
          r.rank <= 4 ? "ucl" : r.rank <= 6 ? "uel" : r.rank >= 18 ? "rel" : "";
        const sackDivider =
          r.rank === sackRank
            ? `
        <tr class="sack-line-row">
          <td colspan="5"><div class="sack-line-label">换帅警戒线（目标 ${esc(shortGoal(s.board.goal_label))} · 第 ${sackRank} 名触发）</div></td>
        </tr>`
            : "";
        return `${sackDivider}
        <tr class="${zoneCls} ${r.isPlayer ? "me" : ""}">
          <td class="mono">${r.rank}</td>
          <td>${esc(r.isPlayer ? clubDisplayName(s.clubId, s.clubName) + "（你）" : r.name)}</td>
          <td class="num mono">${r.p}</td>
          <td class="num mono">${r.gd > 0 ? "+" + r.gd : r.gd}</td>
          <td class="num mono"><strong>${r.pts}</strong></td>
        </tr>`;
      })
      .join("");
    body = `
      <div class="standings-wrap">
        ${s.pointsDeducted ? `<div class="card rose-top"><p class="card-desc" style="color:var(--rose);">FFP 违规累计扣分：−${s.pointsDeducted} 分</p></div>` : ""}
        <div class="card standings-card">
          <table class="standings-table">
            <thead><tr><th>#</th><th>俱乐部（FM27）</th><th class="num">赛</th><th class="num">净胜</th><th class="num">积分</th></tr></thead>
            <tbody>${trs}</tbody>
          </table>
          <div class="legend-bar">
            <span><i class="sw" style="background:#3a7a61;"></i>欧冠区(1–4)</span>
            <span><i class="sw" style="background:#4a7682;"></i>欧联区(5–6)</span>
            <span><i class="sw-dash"></i>换帅警戒线</span>
            <span><i class="sw" style="background:#ab5a5a;"></i>降级区(18–20)</span>
          </div>
        </div>
      </div>`;
  } else if (App.financeSub === "fin") {
    const pb = Engine.powerBreakdown(s);
    const canSpon = Engine.canChangeSponsor(s);
    const sponsorVal = s.sponsor ? `€${s.sponsor.amount}M / 季` : "已到期";
    const ledger = (s.ledger || []).slice().reverse().slice(0, 10);

    body = `
      <div class="kv-grid mono">
        <div class="kv-box"><span>现金转会预算</span><strong>€${Engine.usableCash(s)}M</strong></div>
        <div class="kv-box"><span>FFP 缓冲余量</span><strong style="color:${s.ffpMargin < 0 ? "var(--rose)" : "var(--emerald)"};">${fmtEurSigned(s.ffpMargin)}</strong></div>
        <div class="kv-box"><span>胸前赞助合同</span><strong>${esc(sponsorVal)}</strong></div>
        <div class="kv-box"><span>当前总周薪</span><strong style="color:${Engine.wageRoom(s) < 0 ? "var(--rose)" : "var(--navy)"};">${fmtWage(Engine.totalWage(s))}</strong></div>
      </div>

      <div class="split-grid">
        <div class="stack-col">
          <div class="card emerald-top">
            <div class="card-kicker"><span>透明战力公式</span><span class="tag emerald mono">${pb.power} 分</span></div>
            <p class="card-desc mono" style="color:var(--text);">
              阵容 ${pb.base} × (0.7 + 0.3 × 契合 ${pb.fit.toFixed(2)}) × (0.8 + 0.2 × 稳定 ${(pb.locker / 100).toFixed(2)}) + 主帅 ${pb.coachAbility} ± 爆冷(−8~+8)
            </p>
          </div>

          <div class="card royal-top">
            <div class="card-kicker"><span>下赛季待收分期与二转分成</span><span class="tag">${s.receivables.length} 笔</span></div>
            ${
              s.receivables.length
                ? s.receivables
                    .map(
                      (r) =>
                        `<div class="kv-row"><span>${esc(r.playerName)} · ${esc(r.buyer)}</span><strong class="mono" style="color:var(--emerald);">+€${r.amount}M (S${r.dueSeason})</strong></div>`,
                    )
                    .join("")
                : '<p class="card-desc">暂无待收尾款。出售年轻球员时可选择二转分成积累长线收益。</p>'
            }
          </div>
        </div>

        <div class="stack-col">
          <div class="card navy-top">
            <div class="card-kicker"><span>近期财政流水</span><span class="tag">第 ${s.season} 季</span></div>
            ${
              ledger.length
                ? ledger
                    .map(
                      (item) => `
              <div class="kv-row">
                <span><span class="mono" style="color:var(--muted-light);margin-right:5px;">T${String(item.round).padStart(2, "0")}</span>${esc(item.label)}</span>
                <strong class="mono" style="color:${item.amount >= 0 ? "var(--emerald)" : "var(--rose)"};">${fmtEurSigned(item.amount)}</strong>
              </div>`,
                    )
                    .join("")
                : `<p class="card-desc">本赛季暂无大额流水变动。签约球员、赞助入账与公关操作均会自动记入账本。</p>`
            }
            <div style="margin-top:9px;display:flex;gap:6px;">
              <button class="mini-btn block ${canSpon ? "pri" : ""}" ${canSpon ? "" : "disabled"} data-act="open-modal" data-modal="sponsor">
                ${canSpon ? "主动寻觅 / 更换胸前赞助商" : `胸前赞助：${s.sponsor ? (s.sponsor.collapsed ? "已暴雷" : s.sponsor.tailPaid ? "已结清" : "T09 尾款 €" + s.sponsor.tailAmount + "M") : "待下季重签"}`}
              </button>
            </div>
          </div>
        </div>
      </div>`;
  } else {
    // SubTab 3: 生涯设置（系统开关 + 烈度3档 + 导出/清空 + 生涯战绩墙）
    const cfg = App.aiConfig;
    const curInt = intensityMeta(
      s.eventIntensity || App.pref.eventIntensity || "normal",
    );
    body = `
      <div class="split-grid">
        <div class="stack-col">
          <div class="card navy-top">
            <div class="card-kicker"><span>系统设置</span><span class="tag">纯离线默认</span></div>
            <div class="switch-row">
              <div>
                <div style="font-weight:700;color:var(--navy);">谈判显示精确底价（新手）</div>
                <div style="font-size:10.5px;color:var(--muted);">关闭时仅显示球探估算区间与模糊反馈</div>
              </div>
              <button class="sw-toggle ${App.pref.showExactPrice ? "on" : ""}" data-act="toggle-exact" aria-label="切换精确底价"></button>
            </div>
            <div class="switch-row">
              <div>
                <div style="font-weight:700;color:var(--navy);">可选 AI 智囊（默认关）</div>
                <div style="font-size:10.5px;color:var(--muted);">开启后在待办页显示态势雷达与办公室面谈</div>
              </div>
              <button class="sw-toggle ${App.pref.aiAdvisorVisible ? "on" : ""}" data-act="toggle-ai-visible" aria-label="切换AI智囊"></button>
            </div>
            <div class="switch-row">
              <div>
                <div style="font-weight:700;color:var(--navy);">事件烈度</div>
                <div style="font-size:10.5px;color:var(--muted);">${esc(curInt.desc)}</div>
              </div>
              <button class="mini-btn pri" data-act="cycle-intensity">${esc(curInt.label)}</button>
            </div>
            ${
              App.pref.aiAdvisorVisible
                ? `
              <div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <span style="font-size:11.5px;font-weight:700;color:var(--royal);">可选 BYOK 大模型接口（本地保存）</span>
                  <button class="sw-toggle ${cfg.enabled ? "on" : ""}" data-act="ai-cfg-toggle" aria-label="切换LLM"></button>
                </div>
                <div style="display:flex;gap:5px;margin-bottom:6px;">
                  <button class="mini-btn" data-act="ai-preset" data-preset="deepseek">DeepSeek</button>
                  <button class="mini-btn" data-act="ai-preset" data-preset="openai">OpenAI</button>
                  <button class="mini-btn" data-act="ai-preset" data-preset="ollama">本地 Ollama</button>
                </div>
                <div style="display:flex;flex-direction:column;gap:6px;">
                  <select class="text-input" id="cfg-mode"><option value="offline" ${!cfg.enabled ? "selected" : ""}>纯离线</option><option value="mixed" ${cfg.enabled && cfg.mode !== "deep" ? "selected" : ""}>混合 · 25% 普通事件</option><option value="deep" ${cfg.enabled && cfg.mode === "deep" ? "selected" : ""}>深度 · 主线和新闻</option></select>
                  <input class="text-input mono" id="cfg-url" value="${esc(cfg.baseUrl)}" placeholder="Base URL" />
                  <input class="text-input mono" id="cfg-model" value="${esc(cfg.model)}" placeholder="Model" />
                  <input class="text-input mono" id="cfg-key" type="password" value="${esc(cfg.apiKey)}" placeholder="API Key (可选，不填走离线角色引擎)" />
                  <button class="mini-btn pri block" data-act="ai-cfg-save">保存大模型配置</button>
                </div>
              </div>`
                : ""
            }
          </div>

          <div class="card emerald-top">
            <div class="card-kicker"><span>数据源校验与存档</span><span class="tag emerald">FM27 JSON</span></div>
            ${memoryPanel(s)}
            <p class="card-desc">存档自动保存于浏览器本地，支持导出备份、导入恢复或清空存档重开。</p>
            <div class="grid-2">
              <button class="mini-btn" data-act="open-modal" data-modal="saveio">导入 / 下载存档</button>
              <button class="mini-btn" data-act="back-lobby">返回选队大厅</button>
            </div>
            <button class="mini-btn danger block" style="margin-top:6px;" data-act="reset-save">清空当前存档并重开</button>
          </div>
        </div>

        <div class="stack-col">
          <div class="card royal-top">
            <div class="card-kicker"><span>总监生涯统计</span><span class="tag royal mono">声望 ${Math.round((s.career && s.career.reputation) || 60)}</span></div>
            <div class="kv-row"><span>已完整执掌赛季</span><strong class="mono">${s.career.seasons} 季</strong></div>
            <div class="kv-row"><span>联赛冠军次数</span><strong class="mono" style="color:var(--amber);">${s.career.titles} 冠</strong></div>
            <div class="kv-row"><span>历史最佳排名</span><strong class="mono">${s.career.bestRank ? "第 " + s.career.bestRank + " 名" : "—"}</strong></div>
            <div class="kv-row"><span>执掌俱乐部</span><span>${esc((s.career.clubs || []).join("、"))}</span></div>
            ${
              s.history.length
                ? `
              <div style="margin-top:7px;padding-top:6px;border-top:1px dashed var(--line);">
                ${s.history
                  .slice()
                  .reverse()
                  .map(
                    (h) =>
                      `<div class="kv-row"><span>S${h.season} · ${esc(h.club)}（${esc(h.league)}）</span><strong class="mono">第${h.finalRank}名 · ${h.grade}</strong></div>`,
                  )
                  .join("")}
              </div>`
                : ""
            }
          </div>
        </div>
      </div>`;
  }

  return switcher + body;
}

/* ============================================================
 * Screen 04：FM 式双阶段谈判弹窗（可视化底价区间标尺 + 实时滑块 + 体检预览）
 * ============================================================ */
function renderMedicalPreviewCard(medLv) {
  return `
    <div class="card amber-top">
      <div class="card-kicker">
        <span>签约体检预览（医疗 ${medLv}★）</span>
        <span class="tag ${medLv >= 2 ? "emerald" : "amber"}">${medLv >= 3 ? "顶级精密" : medLv === 2 ? "可查旧伤" : "精密度低"}</span>
      </div>
      <p class="card-desc">${medLv >= 2 ? "当前医疗主管具备旧伤排查能力，签约前若发现隐藏伤病可选择压价 40% 或中止交易。" : "升级或更换 2★ 以上医疗主管后，可在签字前查出隐藏旧伤并压价 40%。"}</p>
    </div>`;
}

function renderNegotiationModal(s) {
  const v = Engine.negotiationView(s);
  if (!v || v.broken) return "";
  const neg = v.neg,
    b = v.base;
  const isBuy = neg.mode === "buy";
  const showExact = !!App.pref.showExactPrice;
  const medLv = s.staff.medical.level;

  let body = "";
  if (neg.field === "club") {
    const rg = v.reserveRange;
    const span = Math.max(1, rg.scaleMax - rg.scaleMin);
    const bandLeft = clamp(((rg.lo - rg.scaleMin) / span) * 100, 2, 92);
    const bandWidth = clamp(((rg.hi - rg.lo) / span) * 100, 6, 96 - bandLeft);
    const markerLeft = clamp(((v.clubValue - rg.scaleMin) / span) * 100, 2, 98);
    const maxFee =
      v.maxFixedFee || Math.max(140, Math.ceil(v.askingFee * 1.35));

    body = `
      <div class="card royal-top">
        <div class="card-kicker">
          <strong style="color:var(--navy);font-size:12.5px;">阶段一：俱乐部转会费谈判</strong>
          <div style="display:flex;align-items:center;gap:5px;"><span>耐心</span>${pipsHtml(neg.clubPatience, 3)}</div>
        </div>
        <div class="feedback-box">${esc(neg.lastQuote)}</div>
        <div class="range-box">
          <div class="range-head">
            <span>对方底价大致区间（球探${rg.scoutLv}★估算）</span>
            <span class="mono">€${rg.lo}M – €${rg.hi}M${showExact ? `（底线€${v.askingFee}M）` : ""}</span>
          </div>
          ${rg.isOverpriced ? `<div style="font-size:10.5px;color:var(--rose);font-weight:700;margin-bottom:5px;">球探预警：公允估值仅 €${rg.fairLo}M–€${rg.fairHi}M，对方存在严重溢价！</div>` : ""}
          <div class="range-track">
            <div class="range-band ${rg.isOverpriced ? "overpriced" : ""}" style="left:${bandLeft}%;width:${bandWidth}%;"></div>
            <div class="range-marker" data-live-marker="clubVal" style="left:${markerLeft}%;"></div>
          </div>
          <div class="range-scale mono">
            <span>€${rg.scaleMin}M</span>
            <span data-live="clubVal" style="color:${v.clubValue >= rg.lo ? "var(--navy)" : "var(--royal)"};">当前折算 €${v.clubValue}M</span>
            <span>€${rg.scaleMax}M</span>
          </div>
        </div>

        <div class="slider-row">
          <label><span>固定现金首付</span><strong class="mono" data-live="fixedFee">€${neg.fixedFee}M</strong></label>
          <div class="stepper-row">
            <button class="step-btn" data-act="neg-step" data-field="fixedFee" data-delta="-2">−</button>
            <input type="range" min="0" max="${maxFee}" step="0.5" value="${neg.fixedFee}" data-act="neg-range" data-field="fixedFee" />
            <button class="step-btn" data-act="neg-step" data-field="fixedFee" data-delta="2">+</button>
          </div>
        </div>

        <div class="slider-row">
          <label><span>浮动奖金（进前四兑现）</span><strong class="mono" data-live="bonusAmount">€${v.bonusAmount}M</strong></label>
          <div class="stepper-row">
            <button class="step-btn" data-act="neg-step" data-field="bonusAmount" data-delta="-1">−</button>
            <input type="range" min="0" max="15" step="1" value="${v.bonusAmount}" data-act="neg-range" data-field="bonusAmount" />
            <button class="step-btn" data-act="neg-step" data-field="bonusAmount" data-delta="1">+</button>
          </div>
        </div>

        <div class="slider-row">
          <label><span>二次转会分成</span><strong class="mono" data-live="sellOn">${neg.sellOn}%</strong></label>
          <div class="stepper-row">
            <button class="step-btn" data-act="neg-step" data-field="sellOn" data-delta="-5">−</button>
            <input type="range" min="0" max="30" step="5" value="${neg.sellOn}" data-act="neg-range" data-field="sellOn" />
            <button class="step-btn" data-act="neg-step" data-field="sellOn" data-delta="5">+</button>
          </div>
        </div>

        <div style="display:flex;gap:7px;margin-top:9px;">
          <button class="mini-btn" style="flex:1;" data-act="neg-cancel">退出谈判</button>
          <button class="mini-btn pri" style="flex:2;" data-act="neg-submit-club">提交转会报价</button>
        </div>
      </div>

      ${renderMedicalPreviewCard(medLv)}`;
  } else if (neg.field === "contract") {
    const isMaxRole = neg.role === ROLES[0];
    body = `
      <div class="card emerald-top">
        <div class="card-kicker">
          <strong style="color:var(--navy);font-size:12.5px;">${isBuy ? "阶段二：经纪人个人条款" : "队内续约个人条款"}</strong>
          <div style="display:flex;align-items:center;gap:5px;"><span>耐心</span>${pipsHtml(neg.agentPatience, 3)}</div>
        </div>
        <div class="slider-row">
          <label>
            <span>周薪报价</span>
            <strong class="mono" data-live="wage">€${neg.wage}K / 周${showExact ? `（底线 €${v.requiredWage}K）` : ""}</strong>
          </label>
          <div class="stepper-row">
            <button class="step-btn" data-act="neg-step" data-field="wage" data-delta="-1">−</button>
            <input type="range" min="5" max="${v.maxWage}" step="0.5" value="${neg.wage}" data-act="neg-range" data-field="wage" />
            <button class="step-btn" data-act="neg-step" data-field="wage" data-delta="1">+</button>
          </div>
        </div>

        <div class="slider-row">
          <label><span>合同年限</span><strong class="mono" data-live="years">${neg.years} 年</strong></label>
          <div class="stepper-row">
            <button class="step-btn" data-act="neg-step" data-field="years" data-delta="-1">−</button>
            <input type="range" min="1" max="5" step="1" value="${neg.years}" data-act="neg-range" data-field="years" />
            <button class="step-btn" data-act="neg-step" data-field="years" data-delta="1">+</button>
          </div>
        </div>

        <div class="slider-row">
          <label><span>队内定位承诺</span><span data-live="roleHint" style="font-size:10.5px;color:var(--muted);font-weight:500;">${isMaxRole ? "已达最高档" : "提高定位可降薪"}</span></label>
          <div class="role-grid">
            ${ROLES.map((r) => `<button class="choice-chip ${neg.role === r ? "active" : ""}" data-act="neg-role" data-role="${r}">${esc(r)}</button>`).join("")}
          </div>
        </div>

        <div class="switch-row" style="margin-top:4px;">
          <div>
            <div style="font-weight:700;color:var(--navy);">加入解约金条款</div>
            <div style="font-size:10.5px;color:var(--muted);">提供跳槽通道，可压低约 8% 周薪</div>
          </div>
          <button class="sw-toggle ${neg.releaseClause ? "on" : ""}" data-act="neg-toggle" data-field="releaseClause" aria-label="解约金条款"></button>
        </div>

        <div class="slider-row">
          <label><span>经纪人佣金 / 签字费</span><strong class="mono" data-live="commission">€${neg.commission}M</strong></label>
          <div class="stepper-row">
            <button class="step-btn" data-act="neg-step" data-field="commission" data-delta="-0.5">−</button>
            <input type="range" min="0" max="8" step="0.5" value="${neg.commission}" data-act="neg-range" data-field="commission" />
            <button class="step-btn" data-act="neg-step" data-field="commission" data-delta="0.5">+</button>
          </div>
        </div>

        <div class="feedback-box">${esc(neg.lastQuote)}</div>

        <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);margin-bottom:9px;">
          <span>本次立即支付：<strong class="mono" style="color:var(--navy);" data-live="totalCash">€${v.totalCash}M</strong></span>
          <span>可用预算：<strong class="mono" data-live="usable" style="color:${v.usable >= v.totalCash ? "var(--emerald)" : "var(--rose)"};">€${v.usable}M</strong></span>
        </div>

        <div style="display:flex;gap:7px;">
          <button class="mini-btn" style="flex:0.45;" data-act="neg-cancel">退出</button>
          <button class="cta-btn royal" style="flex:1;" data-act="neg-submit-contract">${isBuy ? "确认最终合同 · 完成签约" : "提交续约合同"}</button>
        </div>
      </div>

      ${isBuy ? renderMedicalPreviewCard(medLv) : ""}`;
  } else if (neg.field === "medical") {
    const disc = round1(neg.fixedFee * 0.6);
    body = `
      <div class="card rose-top">
        <div class="card-kicker"><span>体检突发旧伤警报</span><span class="tag rose">医疗 Lv.${medLv}</span></div>
        <div class="card-title">${icon("medical")} 发现隐藏旧伤隐患</div>
        <p class="card-desc">${esc(neg.lastQuote)}</p>
        <div class="choice-list">
          <button class="choice-btn" data-act="neg-med-discount">
            ① 借伤病压价 40% 赌一把（成交价 €${disc}M）
            <small>大幅省钱签下，但后台会埋下旧伤复发隐患</small>
          </button>
          <button class="choice-btn" data-act="neg-med-abort">
            ② 紧急叫停交易，保住转会预算
            <small>零损失退出交易，主帅关系小幅 −2</small>
          </button>
        </div>
      </div>`;
  } else {
    body = `
      <div class="card rose-top">
        <div class="card-kicker"><span>谈判终止</span><span class="tag rose">耐心耗尽</span></div>
        <div class="card-title">${icon("alert")} 谈判破裂</div>
        <p class="card-desc">${esc(neg.lastQuote)}</p>
        <button class="mini-btn block" data-act="neg-cancel">返回转会室</button>
      </div>`;
  }

  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("handshake")} 谈判室 · ${esc(b.name)} <span class="tag royal">${b.age}岁 · ${esc(b.position)}</span></div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">可用预算 <strong class="mono" style="color:var(--navy);">€${v.usable}M</strong> · 薪资空间 <strong class="mono" style="color:${Engine.wageRoom(s) >= 0 ? "var(--emerald)" : "var(--rose)"};">€${Engine.wageRoom(s)}K/周</strong></div>
      </div>
      <button class="icon-btn" data-act="neg-cancel" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">${body}</div>`;
}

/* ============================================================
 * Screen 07：关键节点弹窗（T1 招商 / T2 选帅 / 中途换帅）
 * ============================================================ */
function renderInlineSponsorCards(s, kicker) {
  const c = CLUB_BY_ID[s.clubId];
  const cfoMult = 1 + 0.06 * (s.staff.cfo.level - 1);
  const topMap = {
    risky: "amber-top",
    safe: "emerald-top",
    balanced: "navy-top",
  };
  const btnMap = { risky: "warn", safe: "pri", balanced: "" };
  const ctaMap = {
    risky: "签约高价赞助",
    safe: "签约稳健赞助",
    balanced: "签约均衡赞助",
  };
  // 按原型顺序展示：高价 / 稳健 / 均衡
  const order = ["risky", "safe", "balanced"];
  return order
    .map((id) => {
      const t = SPONSOR_TIERS.find((x) => x.id === id);
      if (!t) return "";
      // 赞助预览沿用财政寒冬的收入倍率，与实际结算一致。
      const total = round1(
        c.finance.sponsor_deal_m * t.mult * cfoMult *
        (s.world.theme === "财政寒冬" ? 0.85 : 1),
      );
      const up = round1(total * 0.55),
        tail = round1(total - up);
      return `
      <div class="card ${topMap[t.id]}">
        <div class="card-kicker">
          <span>${esc(kicker || "胸前赞助 3 选 1")}</span>
          <span class="tag ${t.id === "risky" ? "amber" : t.id === "safe" ? "emerald" : "royal"} mono">€${total}M / 季</span>
        </div>
        <div class="card-title">${esc(t.name)}</div>
        <p class="card-desc">首付 €${up}M + T09 尾款 €${tail}M · 暴雷率 ${Math.round(t.risk * 100)}%。${esc(t.pitch)}</p>
        <button class="mini-btn ${btnMap[t.id]} block" data-act="choose-sponsor" data-id="${t.id}">${ctaMap[t.id]}</button>
      </div>`;
    })
    .join("");
}

function renderSponsorModal(s) {
  return `
    <div class="modal-head">
      <div class="modal-title">${icon("briefcase")} 商业招商 · 胸前赞助 3 选 1 <span class="tag amber">非强制锁死</span></div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      ${renderInlineSponsorCards(s, `财务 Lv.${s.staff.cfo.level} 加成`)}
    </div>`;
}

function renderHireModal(s) {
  const fitBest = bestFitTactic(s);
  const cards = Engine.coachMarket(s)
    .map((c) => {
      const canAfford = s.cash + 0.001 >= c.asking_wage_m_year;
      const highAmb = c.ambition >= 85;
      return `
      <div class="card ${highAmb ? "rose-top" : "royal-top"}">
        <div class="card-kicker">
          <span>${esc(c.tactic)}${c.tactic === fitBest ? " · 最契合现阵" : ""}</span>
          <span class="tag ${c.is_newgen ? "emerald" : "royal"} mono">年薪 €${c.asking_wage_m_year}M</span>
        </div>
        <div class="card-title">${esc(c.name)} ${c.is_newgen ? '<span class="tag emerald">新生代少帅</span>' : ""}</div>
        <p class="card-desc">能力 <strong class="mono">${c.ability}</strong> · 野心 <strong class="mono">${c.ambition}</strong> · 初始话语权 <strong class="mono">${c.initial_power}</strong> · 违约金 <strong class="mono">€${c.release_clause_m}M</strong>。${esc(c.archetype_hint)}</p>
        <button class="mini-btn ${canAfford ? "pri" : ""} block" ${canAfford ? "" : "disabled"} data-act="hire-coach" data-id="${c.coach_id}">
          ${canAfford ? `聘为主帅（−€${c.asking_wage_m_year}M）` : `现金不足（需 €${c.asking_wage_m_year}M）`}
        </button>
      </div>`;
    })
    .join("");

  return `
    <div class="modal-head">
      <div class="modal-title">${icon("users")} 选帅中心 · 自由身教练市场</div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card emerald-top">
        <div class="card-kicker"><span>选帅规则</span><span class="tag emerald">staff.json</span></div>
        <p class="card-desc">当前阵容最契合「<strong>${esc(fitBest)}</strong>」。可直接聘任名帅/新生代教练，或先免费启用助教团过渡至夏窗。</p>
      </div>
      ${cards}
      <button class="mini-btn block" data-act="hire-interim">免费由助教临时过渡至夏窗（话语权 6 · 免费）</button>
    </div>`;
}

function renderSackModal(s) {
  if (!s.coach) return "";
  const clause = round1(s.coach.release_clause_m || 0);
  const canPay = s.cash + 0.001 >= clause;
  return `
    <div class="modal-head danger">
      <div class="modal-title" style="color:var(--rose);">${icon("alert")} 赛季关键决策 · 中途换帅</div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card rose-top">
        <div class="card-kicker">
          <span>战绩触发警戒线（第 ${s.rank} 名）</span>
          <span class="tag rose">可紧急解雇</span>
        </div>
        <div class="card-title">是否立刻解雇现任主帅 ${esc(s.coach.name)}？</div>
        <p class="card-desc">当前董事会目标「${esc(s.board.goal_label)}」，实际跌至第 ${s.rank} 名。继续留任若下赛段仍无起色，老板将严厉扣减总监信任。</p>
        <div class="choice-list">
          <button class="choice-btn" ${canPay ? "" : "disabled"} data-act="sack-hire">
            ① 付违约金 €${clause}M 立刻解雇并聘请救火名帅
            <small>${canPay ? "话语权归零 · 短期提振战力 · 立即打开选帅市场" : `总现金不足违约金 €${clause}M`}</small>
          </button>
          <button class="choice-btn" ${canPay ? "" : "disabled"} data-act="sack-interim">
            ② 付违约金 €${clause}M 解雇并由助教免费临时过渡至夏窗
            <small>${canPay ? "省下名帅年薪 · 话语权归零 · 等夏窗再选大牌" : `总现金不足违约金 €${clause}M`}</small>
          </button>
          <button class="choice-btn" ${s.backedCoach ? "disabled" : ""} data-act="back-coach">
            ③ 死保主帅再看 1 个赛程段
            <small>${s.backedCoach ? "已公开表态死保主帅，正在考察期" : "省违约金 · 关系 +25 · 若反弹失败老板怒火将烧向总监"}</small>
          </button>
        </div>
      </div>
    </div>`;
}

/* ---------- 可选 AI 办公室面谈 / 独立设置弹窗 / 存档导入导出 / 结局弹窗 ---------- */
function renderAIModal(s) {
  const radar = FD_AI_API.analyzeState(s);
  const pObj =
    FD_AI_API.AI_PERSONAS.find((p) => p.id === App.aiPersona) ||
    FD_AI_API.AI_PERSONAS[0];
  const log = (s.chatLog || []).slice(-10);

  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("sparkle")} 总监办公室 · 智囊与面谈</div>
        <div style="font-size:10.5px;color:var(--royal);">${App.aiConfig.enabled && App.aiConfig.apiKey ? `已接入 LLM (${esc(App.aiConfig.model)})` : "纯离线角色引擎运行中"}</div>
      </div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card royal-top">
        <div class="card-kicker"><span>实时态势雷达</span><span class="tag royal">离线分析</span></div>
        ${radar.alerts.map((a) => `<div style="font-size:11.5px;color:var(--rose);margin-bottom:3px;">• <strong>${esc(a.title)}</strong>：${esc(a.text)}</div>`).join("")}
        ${radar.tips.map((t) => `<div style="font-size:11.5px;color:var(--muted);margin-bottom:2px;">• ${esc(t)}</div>`).join("")}
      </div>

      <div class="subtabs cols-4">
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
            : `<div style="font-size:11.5px;color:var(--muted);text-align:center;padding:16px 8px;">点选下方快捷话术或直接输入，与 <strong>${esc(pObj.role)}</strong> 闭门面谈。</div>`
        }
      </div>

      <div class="prompt-chips">
        ${pObj.prompts.map((pr) => `<button class="prompt-chip" ${App.aiBusy ? "disabled" : ""} data-act="ai-quick" data-text="${esc(pr)}">${esc(pr)}</button>`).join("")}
      </div>
      <div class="chat-input-row">
        <input class="text-input" id="ai-input" placeholder="对${esc(pObj.role)}说点什么…" ${App.aiBusy ? "disabled" : ""} />
        <button class="mini-btn pri" ${App.aiBusy ? "disabled" : ""} data-act="ai-send">${App.aiBusy ? "…" : "发送"}</button>
      </div>
    </div>`;
}

function renderLobbySettingsModal() {
  const curInt = intensityMeta(App.pref.eventIntensity || "normal");
  return `
    <div class="modal-head">
      <div class="modal-title">${icon("settings")} 系统设置</div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card navy-top">
        <div class="card-kicker"><span>玩法偏好</span><span class="tag">纯离线默认</span></div>
        <div class="switch-row">
          <span>谈判显示精确底价（新手）</span>
          <button class="sw-toggle ${App.pref.showExactPrice ? "on" : ""}" data-act="toggle-exact"></button>
        </div>
        <div class="switch-row">
          <span>可选 AI 智囊（默认关）</span>
          <button class="sw-toggle ${App.pref.aiAdvisorVisible ? "on" : ""}" data-act="toggle-ai-visible"></button>
        </div>
        <div class="switch-row">
          <span>事件烈度</span>
          <button class="mini-btn pri" data-act="cycle-intensity">${esc(curInt.label)}</button>
        </div>
      </div>
      <div class="card emerald-top">
        <div class="card-kicker"><span>存档管理</span><span class="tag emerald">FM27 JSON</span></div>
        <div style="display:flex;gap:6px;">
          <button class="mini-btn" style="flex:1;" data-act="open-modal" data-modal="saveio">导入 / 下载存档</button>
          <button class="mini-btn danger" style="flex:1;" data-act="reset-save">清空本地存档</button>
        </div>
      </div>
    </div>`;
}

// 大厅也能备份上次进度，下载始终使用实际存档，避免把粘贴的内容当成备份。
function currentSave() {
  return App.state ?? GameStorage.load();
}

function importSave(raw: string) {
  const error = document.getElementById("save-error");
  error.textContent = "";
  let state;
  try {
    const data = JSON.parse(raw);
    if (
      !Object.hasOwn(CLUB_BY_ID, data?.clubId) ||
      !Array.isArray(data.squad) ||
      !Array.isArray(data.inboxEvents) ||
      !data.board ||
      !data.staff ||
      !Number.isInteger(data.season) ||
      data.season < 1 ||
      !Number.isInteger(data.round) ||
      !ROUND_INFO[data.round]
    ) {
      error.textContent = "存档无效，请选择本游戏的完整 JSON 存档。";
      return;
    }
    state = loadCareer(data);
  } catch (e) {
    error.textContent = "无法解析存档，请检查 JSON 是否完整。";
    return;
  }

  const name = clubDisplayName(state.clubId, state.clubName);
  if (
    currentSave() &&
    !window.confirm(
      `导入${name}第${state.season}季第${state.round}回合的存档？这会覆盖当前进度。`,
    )
  ) {
    return;
  }

  // 先试生成游戏页面，存档损坏或本地空间不足时保留原进度和弹窗。
  const previous = { ...App };
  App.state = state;
  App.screen = "game";
  App.tab = "inbox";
  App.modal = null;
  App.apSub = null;
  App.resetScroll = true;
  let page: string;
  try {
    page = renderGame();
    GameStorage.write(state);
  } catch (e) {
    Object.assign(App, previous);
    error.textContent = "导入失败：" + e.message;
    return;
  }
  scheduleJournal(state);
  void reconnectJournal(state);
  render(page);
  showToast("存档导入成功！", "good");
}

function renderSaveIOModal() {
  const saved = currentSave();
  const raw = saved ? JSON.stringify(saved) : "";
  return `
    <div class="modal-head">
      <div class="modal-title">${icon("briefcase")} 导入 / 下载存档</div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card navy-top">
        <div class="card-kicker"><span>JSON 存档快照</span><span class="tag royal">本地离线</span></div>
        <p class="card-desc">${saved ? "下载当前进度为 JSON 文件，或从备份文件恢复。" : "暂无本地存档，可从 JSON 文件恢复进度。"}</p>
        <input hidden type="file" id="save-file" accept=".json,application/json">
        <div class="grid-2">
          <button class="mini-btn pri" data-act="choose-save">导入存档文件</button>
          <button class="mini-btn" data-act="download-save" ${saved ? "" : "disabled"}>下载存档</button>
        </div>
        <div id="save-error" role="alert" style="color:var(--rose);"></div>
        <details style="margin-top:12px;">
        <summary>复制或粘贴 JSON 文本</summary>
        <textarea class="textarea-io mono" id="save-io-text" placeholder="粘贴存档 JSON...">${esc(raw)}</textarea>
        <div class="grid-2" style="margin-top:8px;">
          <button class="mini-btn" data-act="copy-save">复制文本</button>
          <button class="mini-btn pri" data-act="import-save">导入并载入</button>
        </div>
        </details>
      </div>
    </div>`;
}

function renderGameOverModal(s) {
  if (!s || !s.gameOver) return "";
  const g = s.gameOver;
  return `
    <div class="modal-head danger">
      <div class="modal-title" style="color:var(--rose);">${icon("alert")} 俱乐部紧急公告 · 任期结束</div>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card rose-top">
        <div class="card-title" style="font-size:16px;color:var(--rose);">${esc(g.title)}</div>
        <p class="card-desc" style="color:var(--text);">${esc(g.text)}</p>
        <div class="kv-row"><span>执掌俱乐部</span><strong>${esc(clubDisplayName(s.clubId, g.clubName))}（${esc(g.league)}）</strong></div>
        <div class="kv-row"><span>止步节点</span><strong class="mono">S${g.season} · T${String(g.round).padStart(2, "0")}</strong></div>
        <div class="kv-row"><span>最终排名</span><strong class="mono">${g.finalRank ? "第 " + g.finalRank + " 名" : "未完赛"}</strong></div>
        <div class="kv-row"><span>生涯冠军 / 声望</span><strong class="mono">${s.career.titles} 冠 / 声望 ${Math.round((s.career && s.career.reputation) || 60)}</strong></div>
      </div>
      <div class="grid-2">
        <button class="cta-btn" data-act="restart-club">原队重开</button>
        <button class="mini-btn block" data-act="back-lobby">重返选队</button>
      </div>
    </div>`;
}

/* ============================================================
 * 主渲染入口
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

  // 底部主推进按钮语义（对齐原型：阻塞态 warm-sand blocked / T12 royal / 正常 navy）
  let ctaLabel = "",
    ctaClass = "",
    ctaDisabled = false,
    ctaAct = "advance",
    ctaIcon = "arrowRight";
  if (s.gameOver) {
    ctaLabel = "返回选队重开新档";
    ctaClass = "blocked";
    ctaAct = "back-lobby";
    ctaIcon = "alert";
  } else if (s.round === 12) {
    ctaLabel = `进入第 ${s.season + 1} 赛季 · 新夏窗开启`;
    ctaClass = "royal";
    ctaAct = "next-season";
  } else if (s.listing) {
    ctaLabel = `还有 1 笔挂牌报价待处理（点击定位）`;
    ctaClass = "blocked";
    ctaAct = "focus-listing";
    ctaIcon = "tag";
  } else if (s.round === 1 && !s.sponsor) {
    ctaLabel = "原赞助已到期 · 点击签署胸前赞助";
    ctaClass = "blocked";
    ctaAct = "open-sponsor";
    ctaIcon = "briefcase";
  } else if (!s.coach && s.round !== 1) {
    ctaLabel = "帅位空缺 · 点击任命新主帅";
    ctaClass = "blocked";
    ctaAct = "open-hire";
    ctaIcon = "users";
  } else if (s.inboxEvents.length > 0) {
    ctaLabel = `还有 ${s.inboxEvents.length} 张待办事件待拍板（点击定位）`;
    ctaClass = "blocked";
    ctaAct = "focus-decision";
    ctaIcon = "arrowDown";
  } else if (App.tab === "finance" && App.financeSub === "settings") {
    ctaLabel = "保存进度并返回待办";
    ctaClass = "";
    ctaAct = "save-back-inbox";
    ctaIcon = "check";
  } else {
    const nextRd = ROUND_INFO[s.round + 1];
    ctaLabel = `推进至 ${nextRd.code} · ${nextRd.title}`;
  }

  return `
    ${renderTopHeader(s)}
    <div class="workspace-wrap">
      <main class="workspace scroll-thin" id="workspace">${mainHtml}</main>
    </div>
    <div class="p-cta">
      <button class="cta-btn ${ctaClass}" ${ctaDisabled ? "disabled" : ""} data-act="${ctaAct}">${esc(ctaLabel)} ${icon(ctaIcon, "ico-sm")}</button>
    </div>
    <nav class="p-tabbar">
      <button class="tab ${App.tab === "inbox" ? "active" : ""}" data-act="goto-tab" data-tab="inbox">
        ${icon("inbox", "ico-lg")}<span>待办消息</span>
        ${unread > 0 ? `<span class="tab-badge mono">${unread}</span>` : ""}
      </button>
      <button class="tab ${App.tab === "transfer" ? "active" : ""}" data-act="goto-tab" data-tab="transfer">
        ${icon("transfer", "ico-lg")}<span>阵容转会</span>
        ${openWin || s.listing ? `<span class="tab-dot"></span>` : ""}
      </button>
      <button class="tab ${App.tab === "staff" ? "active" : ""}" data-act="goto-tab" data-tab="staff">
        ${icon("staff", "ico-lg")}<span>制服组</span>
        ${Engine.powerStage(s) >= 2 ? `<span class="tab-dot danger"></span>` : ""}
      </button>
      <button class="tab ${App.tab === "finance" ? "active" : ""}" data-act="goto-tab" data-tab="finance">
        ${icon("chart", "ico-lg")}<span>积分财报</span>
      </button>
    </nav>`;
}

function getActiveModalDescriptor(): {
  key: string | null;
  subKey: string;
  html: string;
} {
  const s = App.state;
  if (App.screen === "lobby") {
    if (App.modal === "settings")
      return {
        key: "settings",
        subKey: "settings",
        html: renderLobbySettingsModal(),
      };
    if (App.modal === "saveio")
      return { key: "saveio", subKey: "saveio", html: renderSaveIOModal() };
    return { key: null, subKey: "", html: "" };
  }
  if (!s) return { key: null, subKey: "", html: "" };
  if (s.gameOver && (App.tab !== "inbox" || s.round !== 12)) {
    const html = renderGameOverModal(s);
    return html
      ? { key: "gameover", subKey: "gameover", html }
      : { key: null, subKey: "", html: "" };
  }
  if (s.negotiation) {
    const html = renderNegotiationModal(s);
    if (!html) return { key: null, subKey: "", html: "" };
    const neg = s.negotiation;
    const target = neg.mode === "buy" ? neg.targetId : neg.playerId;
    return { key: "neg", subKey: `${neg.mode}:${target}:${neg.field}`, html };
  }
  if (App.modal === "hire")
    return { key: "hire", subKey: "hire", html: renderHireModal(s) };
  if (App.modal === "sponsor")
    return { key: "sponsor", subKey: "sponsor", html: renderSponsorModal(s) };
  if (App.modal === "sack") {
    const html = renderSackModal(s);
    return html
      ? { key: "sack", subKey: "sack", html }
      : { key: null, subKey: "", html: "" };
  }
  if (App.modal === "ai")
    return { key: "ai", subKey: `ai:${App.aiPersona}`, html: renderAIModal(s) };
  if (App.modal === "saveio")
    return { key: "saveio", subKey: "saveio", html: renderSaveIOModal() };
  return { key: null, subKey: "", html: "" };
}

function ensureShellLayers(root: HTMLElement) {
  if (!root.querySelector("#app-view")) {
    root.innerHTML = `
      <div id="app-view" class="app-view"></div>
      <div id="modal-layer" class="modal-layer"></div>
      <div id="float-layer" class="float-layer"></div>
      <div id="toast-box" class="toast" role="status" aria-live="polite"></div>`;
  }
}

function renderModalLayer(root: HTMLElement) {
  const modalLayer = root.querySelector<HTMLElement>("#modal-layer");
  if (!modalLayer) return;
  const next = getActiveModalDescriptor();
  if (!next.key || !next.html) {
    if (App.activeModalKey !== null || modalLayer.childElementCount > 0) {
      modalLayer.innerHTML = "";
    }
    root.classList.remove("has-modal");
    App.activeModalKey = null;
    App.activeModalSubKey = "";
    return;
  }

  root.classList.add("has-modal");
  const existingSheet = modalLayer.querySelector<HTMLElement>(".modal-sheet");
  if (App.activeModalKey !== null && existingSheet) {
    // 已打开的弹窗原地更新，复用遮罩与弹窗壳体，避免重播进场动画导致抖动。
    const prevBody = existingSheet.querySelector<HTMLElement>(".modal-body");
    const keepScroll = App.activeModalSubKey === next.subKey;
    const prevScroll = keepScroll && prevBody ? prevBody.scrollTop : 0;
    existingSheet.classList.remove("is-entering");
    existingSheet.innerHTML = next.html;
    const nextBody = existingSheet.querySelector<HTMLElement>(".modal-body");
    if (nextBody) nextBody.scrollTop = prevScroll;
  } else {
    modalLayer.innerHTML = `
      <div class="modal-backdrop is-entering">
        <div class="modal-sheet is-entering">${next.html}</div>
      </div>`;
  }
  App.activeModalKey = next.key;
  App.activeModalSubKey = next.subKey;
}

function syncNegotiationDOM(root: HTMLElement) {
  if (!App.state || !App.state.negotiation) return;
  const v = Engine.negotiationView(App.state);
  if (!v || v.broken) return;
  const neg = v.neg;
  const showExact = !!App.pref.showExactPrice;
  const setTxt = (k: string, txt: string, color?: string) => {
    const n = root.querySelector<HTMLElement>(`[data-live="${k}"]`);
    if (n) {
      n.textContent = txt;
      if (color) n.style.color = color;
    }
  };
  const setRange = (field: string, val: number) => {
    const inp = root.querySelector<HTMLInputElement>(
      `input[data-act="neg-range"][data-field="${field}"]`,
    );
    if (inp) {
      if (val > Number(inp.max)) inp.max = String(val);
      inp.value = String(val);
    }
  };

  setRange("fixedFee", neg.fixedFee);
  setRange("bonusAmount", v.bonusAmount);
  setRange("sellOn", neg.sellOn);
  setRange("wage", neg.wage);
  setRange("years", neg.years);
  setRange("commission", neg.commission);

  setTxt("fixedFee", `€${neg.fixedFee}M`);
  setTxt("bonusAmount", `€${v.bonusAmount}M`);
  setTxt("sellOn", `${neg.sellOn}%`);
  if (v.reserveRange) {
    const rg = v.reserveRange;
    const pct = clamp(
      ((v.clubValue - rg.scaleMin) / Math.max(1, rg.scaleMax - rg.scaleMin)) *
        100,
      2,
      98,
    );
    setTxt(
      "clubVal",
      `当前折算 €${v.clubValue}M`,
      v.clubValue >= rg.lo ? "var(--navy)" : "var(--royal)",
    );
    const marker = root.querySelector<HTMLElement>(
      '[data-live-marker="clubVal"]',
    );
    if (marker) marker.style.left = pct + "%";
  }
  setTxt(
    "wage",
    `€${neg.wage}K / 周${showExact ? `（底线 €${v.requiredWage}K）` : ""}`,
  );
  setTxt("years", `${neg.years} 年`);
  setTxt("commission", `€${neg.commission}M`);
  setTxt("totalCash", `€${v.totalCash}M`);
  setTxt(
    "usable",
    `€${v.usable}M`,
    v.usable >= v.totalCash ? "var(--emerald)" : "var(--rose)",
  );
  setTxt("roleHint", neg.role === ROLES[0] ? "已达最高档" : "提高定位可降薪");

  root.querySelectorAll<HTMLElement>('[data-act="neg-role"]').forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.role === neg.role);
  });
  root
    .querySelectorAll<HTMLElement>('[data-act="neg-toggle"]')
    .forEach((btn) => {
      const fld = btn.dataset.field;
      if (fld) btn.classList.toggle("on", !!neg[fld]);
    });
}

function render(preparedPage?: string) {
  const root = document.getElementById("phone-frame");
  if (!root) return;
  ensureShellLayers(root);
  const view = root.querySelector<HTMLElement>("#app-view");
  if (!view) return;

  const ws = document.getElementById("workspace");
  const prevScroll = App.resetScroll ? 0 : ws ? ws.scrollTop : 0;

  const isGame = App.screen === "game" && !!App.state;
  root.classList.toggle("mode-game", isGame);
  root.classList.toggle("mode-lobby", !isGame);

  view.innerHTML = preparedPage ?? (isGame ? renderGame() : renderLobby());
  renderModalLayer(root);

  const newWs = document.getElementById("workspace");
  if (newWs) newWs.scrollTop = App.resetScroll ? 0 : prevScroll;
  App.resetScroll = false;

  if (App.focusEventUid) {
    const target = view.querySelector<HTMLElement>(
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
    // Screen 01 选队大厅交互
    if (act === "lobby-league") {
      App.lobbyLeague = el.dataset.league;
      render();
      return;
    }
    if (act === "select-club") {
      App.selectedClubId = el.dataset.id;
      render();
      return;
    }
    if (act === "start-club") {
      App.state = Engine.newGame(el.dataset.id);
      App.state.eventIntensity = App.pref.eventIntensity || "normal";
      App.screen = "game";
      App.tab = "inbox";
      App.modal = null;
      App.apSub = null;
      App.staffRoleKey = null;
      App.resetScroll = true;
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
        App.pref.eventIntensity =
          saved.eventIntensity || App.pref.eventIntensity || "normal";
        App.screen = "game";
        App.tab = "inbox";
        App.modal = null;
        App.apSub = null;
        App.staffRoleKey = null;
        App.resetScroll = true;
        render();
      }
      return;
    }
    if (act === "restart-club" && s) {
      App.state = Engine.newGame(s.clubId);
      App.state.eventIntensity = App.pref.eventIntensity || "normal";
      App.tab = "inbox";
      App.modal = null;
      App.apSub = null;
      App.resetScroll = true;
      GameStorage.save(App.state);
      render();
      return;
    }
    if (act === "back-lobby") {
      App.screen = "lobby";
      App.modal = null;
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "reset-save") {
      GameStorage.clear();
      App.state = null;
      App.screen = "lobby";
      App.modal = null;
      render();
      showToast("存档已清空", "good");
      return;
    }

    // 偏好设置
    if (act === "toggle-exact") {
      App.pref.showExactPrice = !App.pref.showExactPrice;
      GameStorage.savePref(App.pref);
      render();
      showToast(
        App.pref.showExactPrice
          ? "已开启：显示谈判精确底价（新手）"
          : "已关闭：仅显示球探大致底价区间",
        "good",
      );
      return;
    }
    if (act === "toggle-ai-visible") {
      App.pref.aiAdvisorVisible = !App.pref.aiAdvisorVisible;
      GameStorage.savePref(App.pref);
      render();
      showToast(
        App.pref.aiAdvisorVisible
          ? "已开启可选 AI 智囊增强"
          : "已切换为 100% 纯离线简洁模式",
        "good",
      );
      return;
    }
    if (act === "cycle-intensity") {
      const order = ["calm", "normal", "drama"];
      const cur =
        (s && s.eventIntensity) || App.pref.eventIntensity || "normal";
      const next = order[(order.indexOf(cur) + 1) % order.length];
      App.pref.eventIntensity = next;
      GameStorage.savePref(App.pref);
      if (s) {
        const r = Engine.setEventIntensity(s, next);
        GameStorage.save(s);
        render();
        showToast(r.message, "good");
      } else {
        render();
        showToast(`事件烈度已切换为「${intensityMeta(next).label}」`, "good");
      }
      return;
    }

    // 存档导出与导入
    if (act === "choose-save") {
      document.getElementById("save-file").click();
      return;
    }
    if (act === "download-save") {
      const saved = currentSave();
      const name = `FM27-${saved.clubId}-S${saved.season}-T${saved.round}.json`;
      downloadFile(name, JSON.stringify(saved), "application/json");
      return;
    }
    if (act === "copy-save") {
      const ta = document.getElementById("save-io-text") as HTMLTextAreaElement;
      if (ta) {
        ta.select();
        if (navigator.clipboard && navigator.clipboard.writeText)
          navigator.clipboard.writeText(ta.value).catch(() => {});
        else {
          try {
            document.execCommand("copy");
          } catch (e) {}
        }
        showToast("存档 JSON 已复制", "good");
      }
      return;
    }
    if (act === "import-save") {
      const ta = document.getElementById("save-io-text") as HTMLTextAreaElement;
      importSave(ta.value);
      return;
    }

    // 导航与子 Tab（切页自动滚动回顶）
    if (act === "goto-tab") {
      App.tab = el.dataset.tab;
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "goto-settings") {
      App.tab = "finance";
      App.financeSub = "settings";
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "save-back-inbox") {
      if (s) GameStorage.save(s);
      App.tab = "inbox";
      App.resetScroll = true;
      render();
      showToast("进度已自动保存", "good");
      return;
    }
    if (act === "transfer-sub") {
      App.transferSub = el.dataset.sub;
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "market-pos") {
      App.marketPosFilter = el.dataset.pos;
      render();
      return;
    }
    if (act === "finance-sub") {
      App.financeSub = el.dataset.sub;
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "select-staff-role") {
      App.staffRoleKey = el.dataset.key;
      render();
      const candCard = document.getElementById("staff-candidate-card");
      if (candCard)
        candCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
      showToast(`已切换至「${STAFF_META[el.dataset.key].label}」候选池`);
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
    if (act === "ap-sub") {
      App.apSub = App.apSub === el.dataset.sub ? null : el.dataset.sub;
      render();
      return;
    }
    if (act === "focus-decision" && s && s.inboxEvents.length > 0) {
      App.tab = "inbox";
      App.focusEventUid = s.inboxEvents[0].uid;
      render();
      return;
    }
    if (act === "focus-listing" && s && s.listing) {
      App.tab = "transfer";
      App.transferSub = "listed";
      App.resetScroll = true;
      render();
      return;
    }

    // AI 配置与对话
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
    if (act === "advance") {
      App.tab = "inbox";
      App.apSub = null;
      App.resetScroll = true;
      if (runAction(() => Engine.advanceRound(s)).ok)
        void narrateRound(s, App.aiConfig);
      return;
    }
    if (act === "next-season") {
      App.tab = "inbox";
      App.apSub = null;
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
      const r = runAction(() => Engine.backCoach(s));
      if (r && r.ok) {
        App.modal = null;
        render();
      }
      return;
    }
    if (act === "fire-coach" || act === "sack-hire") {
      const r = runAction(() => Engine.fireCoach(s));
      if (r && r.ok) {
        App.modal = "hire";
        render();
      }
      return;
    }
    if (act === "sack-interim") {
      const r = runAction(() => Engine.fireCoachToInterim(s));
      if (r && r.ok) {
        App.modal = null;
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

    // 转会、续约、挂牌与外租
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
      const fld = el.dataset.field;
      const curVal =
        fld === "bonusAmount"
          ? s.negotiation.bonusAmount != null
            ? s.negotiation.bonusAmount
            : s.negotiation.bonus
              ? 8
              : 0
          : s.negotiation[fld] || 0;
      Engine.setNegotiationField(s, fld, curVal + Number(el.dataset.delta));
      syncNegotiationDOM(root);
      return;
    }
    if (act === "neg-toggle") {
      Engine.setNegotiationField(
        s,
        el.dataset.field,
        !s.negotiation[el.dataset.field],
      );
      syncNegotiationDOM(root);
      return;
    }
    if (act === "neg-role") {
      Engine.setNegotiationField(s, "role", el.dataset.role);
      syncNegotiationDOM(root);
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

    if (act === "start-sell") {
      const r = runAction(() => Engine.startListing(s, el.dataset.id));
      if (r && r.ok) {
        App.tab = "transfer";
        App.transferSub = "listed";
        App.resetScroll = true;
        render();
      }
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
      runAction(() => Engine.cancelListing(s));
      return;
    }
    if (act === "loan-out") {
      runAction(() => Engine.loanOutPlayer(s, el.dataset.id));
      return;
    }
    if (act === "recall-loan") {
      runAction(() => Engine.recallLoanPlayer(s, el.dataset.id));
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
        (!App.state || (!App.state.negotiation && !App.state.gameOver))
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
      syncNegotiationDOM(root);
    }
  });

  root.addEventListener("change", async (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el.id === "save-file") {
      const file = el.files[0];
      if (!file) return;
      // 允许再次选择同一文件，关闭弹窗后丢弃尚未读完的结果。
      el.value = "";
      let raw: string;
      try {
        raw = await file.text();
      } catch (e) {
        if (el.isConnected)
          document.getElementById("save-error").textContent = "读取文件失败：" + e.message;
        return;
      }
      if (el.isConnected) importSave(raw);
      return;
    }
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
    ) {
      Engine.setNegotiationField(App.state, el.dataset.field, Number(el.value));
      syncNegotiationDOM(root);
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (
      ev.key === "Escape" &&
      App.modal &&
      (!App.state || (!App.state.negotiation && !App.state.gameOver))
    ) {
      App.modal = null;
      render();
    }
  });

  root.addEventListener("keydown", (ev) => {
    if (
      ev.key === "Enter" &&
      (ev.target as HTMLInputElement)?.id === "ai-input"
    ) {
      ev.preventDefault();
      const input = ev.target as HTMLInputElement;
      if (input.value.trim()) handleAIChat(input.value);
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
