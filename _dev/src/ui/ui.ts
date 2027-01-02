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
    return activeCareer;
  },
  save(s) {
    activeCareer = s;
    careers.set(s.world.id, s);
    scheduleJournal(s);
  },
  async clear() {
    const s = activeCareer;
    if (s) {
      const j = journalState(s);
      j.deleted = true;
      await j.work;
      await deletePersistedCareer(s.world.id);
      careers.delete(s.world.id);
    }
    activeCareer = Array.from(careers.values()).pop();
    if (hasPersistentStorage()) {
      try {
        localStorage.setItem(SAVE_KEY + "_opfs", "1");
      } catch {}
    }
  },
  loadPref() {
    try {
      const raw = localStorage.getItem(PREF_KEY);
      const saved = raw ? JSON.parse(raw) : {};
      return {
        showExactPrice: !!saved.showExactPrice,
        aiAdvisorVisible: true,
        broadcast: ["all", "skip"].includes(saved.broadcast) ? saved.broadcast : "focus",
        // 旧版会自动保存默认高光，显式选择的速览继续保留。
        broadcastDensity: saved.broadcastDensity === "clips" ? "clips" :
          saved.broadcastDensityChosen && saved.broadcastDensity === "highlights" ? "highlights" : "full",
        broadcastDensityChosen: !!saved.broadcastDensityChosen || saved.broadcastDensity === "clips",
        stopAtHalf: saved.stopAtHalf !== false,
        reducedMotion: saved.reducedMotion ?? null,
        eventIntensity: ["calm", "normal", "drama"].includes(
          saved.eventIntensity,
        )
          ? saved.eventIntensity
          : "normal",
      };
    } catch (e) {
      return {
        showExactPrice: false,
        aiAdvisorVisible: true,
        broadcast: "focus",
        broadcastDensity: "full",
        broadcastDensityChosen: false,
        stopAtHalf: true,
        reducedMotion: null,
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
  globe:
    '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  building:
    '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
  ticket:
    '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2M13 17v2M13 11v2"/>',
  calendar:
    '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  clipboard:
    '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1"/>',
  chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
  chevronRight: '<polyline points="9 18 15 12 9 6"/>',
  award:
    '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/>',
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  stadium:
    '<ellipse cx="12" cy="8" rx="9" ry="4"/><path d="M3 8v8c0 2.2 4 4 9 4s9-1.8 9-4V8"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
};

function icon(name: string, cls?: string) {
  return `<svg class="ico ${cls || ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG_PATHS[name] || ""}</svg>`;
}

/* ---------- UI 应用状态 ---------- */
function newWorldSearch(): WorldPlayerQuery {
  return {
    keyword: "", league: "", position: "", origin: "", sortBy: "default",
    minAge: 0, maxAge: 0, minAbility: 0, maxFee: 0, maxWageK: 0,
    contractYearOnly: false, affordableOnly: false, willingOnly: false, fitOnly: false,
    loanOnly: false, excludeUntouchable: false, limit: 40,
  };
}

function refreshWorldHits(more = false) {
  App.worldSearch.limit = more ? Math.min(100, App.worldSearch.limit + 30) : 40;
  document.getElementById("world-hits").innerHTML = renderWorldHits(App.state);
}

const App = {
  screen: "lobby",
  desk: "",
  state: null,
  lobbyMode: "career", // 'career' | 'scenario'
  lobbyLeague: null as string | null,
  lobbySearch: "",
  selectedClubId: "",
  selectedScenarioId: Engine.SCENARIOS[0]
    ? Engine.SCENARIOS[0].id
    : "leverage_survival",
  posterMomentId: "",
  tab: "inbox",
  transferSub: "pitch", // 'pitch' | 'squad' | 'market' | 'listed'
  opsSub: "infra", // 'infra' | 'biz' | 'plan'
  academySub: "camp", // 'camp' | 'scout'
  moreSub: "", // '' | 'standings' | 'finance' | 'board' | 'network' | 'settings'
  leaderPage: "",
  boardSub: "relations", // 'relations' | 'governance'
  sheetPlayerId: "",
  sheetFacilityKey: "",
  marketShelf: "all", // 'all' | 'listed' | 'loan' | 'free' | 'search'
  marketPosFilter: "all", // 'all' | '前锋' | '中场' | '后卫' | '门将'
  worldSearch: newWorldSearch(),
  sellModalPid: "",
  sellDraft: {
    askingTier: "normal" as "normal" | "high" | "clearance",
    payMode: "any" as "any" | "cash" | "installment" | "sellon",
    wageSubsidyPct: 0 as 0 | 25 | 50,
    wantBuyback: false,
  },
  loanModalPid: "",
  pendingPackageAgency: -1,
  hideGuide: false,
  clubSub: "media", // 'media' | 'network' | 'hr'
  rivalPanel: "auto", // 'auto' | 'coach' | 'agent' | 'envoy'
  alertsOpen: false,
  staffRoleKey: null, // 'chief_scout' | 'cfo' | 'medical' | 'youth' | 'pr'
  financeSub: "table", // 'table' | 'fin' | 'settings'
  apSub: null, // null | 'scout' | 'talk' | 'media' | 'board'
  talkPlayerId: "",
  seniorDraft: {
    position: "",
    tactic: "",
    league: "",
    minAge: "",
    maxAge: "",
    fee: "",
    wage: "",
    willingOnly: true,
  },
  seniorOpen: false,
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
function renderClubCrest(
  clubIdOrUid: string | number | null | undefined,
  size: "xs" | "sm" | "md" = "sm",
  fallbackName?: string,
) {
  let sourceUid: number | string | null = null;
  let clubId: string | null = null;
  if (typeof clubIdOrUid === "string" && CLUB_BY_ID[clubIdOrUid]) {
    clubId = clubIdOrUid;
    sourceUid = CLUB_BY_ID[clubIdOrUid].source_uid ?? null;
  } else if (clubIdOrUid != null) {
    sourceUid = clubIdOrUid;
    const byUid = CLUB_BY_UID[String(clubIdOrUid)];
    if (byUid) clubId = byUid.club_id;
  }
  const slot = clubLogoSlot(sourceUid);
  if (slot) {
    const posX =
      slot.cols > 1 ? ((slot.col / (slot.cols - 1)) * 100).toFixed(4) : "0";
    const posY =
      slot.rows > 1 ? ((slot.row / (slot.rows - 1)) * 100).toFixed(4) : "0";
    return `<span class="crest-logo crest-logo-${size}" aria-hidden="true"><i class="crest-sprite" style="background-size:${slot.cols * 100}% ${slot.rows * 100}%;background-position:${posX}% ${posY}%;"></i></span>`;
  }
  const st = clubId
    ? clubStyle(clubId)
    : {
        color: "#526a62",
        ink: "#ffffff",
        glyph: (fallbackName || "球").slice(0, 1),
      };
  const cls = size === "xs" ? "crest crest-xs" : "crest crest-sm";
  return `<span class="${cls}" style="background:${st.color};color:${st.ink};">${esc(st.glyph)}</span>`;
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
function isClubCrisis(s) {
  if (!s) return false;
  return (
    s.ffpMargin < 0 ||
    s.trust < 40 ||
    !!Engine.activeHearing(s) ||
    Engine.emergencySackUnlocked(s) ||
    Engine.powerStage(s) >= 2 ||
    !!s.espionage?.caughtRole ||
    !!s.director?.v35?.envoy?.active ||
    !!s.director?.v35?.agentUltimatum?.active
  );
}
function seasonCashForecast(s) {
  const f = Engine.financialStatementSummary(s).forecast;
  return {
    projected: f.projectedCash,
    wageNetDelta: f.wageNetDelta,
    sponsorTail: f.sponsorTail,
    nextReceivable: f.nextReceivable,
    nextPayable: f.nextPayable,
  };
}
function shortGoal(label) {
  return String(label || "")
    .replace("欧冠资格（前4）", "前4（欧冠）")
    .replace("联赛上半区（前10）", "上半区")
    .replace("联赛争冠（第1）", "必须夺冠")
    .replace("争冠 / 保底前2", "前2")
    .replace("联赛绝对争冠（第1）", "必须夺冠");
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

/* ---------- 操作反馈与指标变化共用一行，按可用宽度换行 ---------- */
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
  diffs.slice(0, 4).forEach((item, idx) => {
    const meta = DELTA_META[item.key];
    if (!meta) return;
    setTimeout(() => {
      const layer = document.getElementById("float-layer");
      if (!layer) return;
      while (layer.children.length >= 4 && layer.firstElementChild) {
        layer.firstElementChild.remove();
      }
      const isGood = meta.goodPos ? item.delta > 0 : item.delta < 0;
      const el = document.createElement("div");
      el.className = `float-pill mono ${isGood ? "float-good" : "float-bad"}`;
      el.textContent = `${meta.label} ${meta.fmt(item.delta)}`;
      layer.appendChild(el);
      setTimeout(() => el.remove(), 1500);
    }, idx * 100);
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
  const agentBefore = App.state?.director.agentReply;
  const before = App.state ? Engine.metrics(App.state) : null;
  const res = fn();
  if (res && res.state) {
    App.state = res.state;
    App.desk = "";
    App.state.eventIntensity = App.pref.eventIntensity || "normal";
    App.tab = "inbox";
    App.apSub = null;
    App.resetScroll = true;
  }
  if (App.state) {
    if (res?.ok) App.state.world.revision = (App.state.world.revision || 0) + 1;
    GameStorage.save(App.state);
    if (res?.ok && !res.state && App.state.director.agentReply !== agentBefore)
      void polishAction(App.state, App.aiConfig, "agent");
  }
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
 * 主渲染入口
 * ============================================================ */
// 只保留当前呈现的动作，避免点击时按已变化的排名重新查找目标。
// 办公室渲染实现已拆至 _dev/src/ui/office.ts。
let deskItems: DeskItem[] = [];

function renderGame() {
  const s = App.state;
  const live = currentBroadcast(s);
  if (live) return renderBroadcast(s, live);
  if (footballWorld(s).unemployed || App.desk) return renderDirectorDesk(s);
  const vip = s.vipBoxReport;
  if (vip && vip.round === s.round && s.director.vipSeen !== absTurn(s)) {
    // 只回放已保存的比赛，跳过和读档都不重新抽取结果。
    return `<section class="card emerald-top vip-splash">
      <div class="card-kicker"><span>VIP 老板包厢督战</span><span class="tag emerald">${esc(vip.stageLabel)}</span></div>
      <div class="card-title">${esc(vip.matchLabel || "关键战役快报")}</div>
      ${vip.moments.map((m, i) => `<p class="card-desc" style="color:var(--text);margin:0;animation:vip-reveal .4s ${i * 1.1}s both">• ${esc(m)}</p>`).join("")}
      <p class="feedback-box" style="margin:2px 0 0;font-style:italic;animation:vip-reveal .4s 3s both">${esc(vip.bossLine)}</p>
      <button class="mini-btn pri block" data-act="skip-vip">进入赛后工作台</button>
    </section>`;
  }
  const unread = s.inboxEvents.length + (s.round === 1 && !s.sponsor ? 1 : 0);
  const openWin = Engine.isWindowOpen(s);
  const transferDot =
    openWin ||
    !!s.listing ||
    (s.director?.incomingOffers?.length || 0) > 0;
  const opCur = s.scenario ? null : Engine.clubOperations(s);
  const opsDot =
    (s.round === 1 && !s.sponsor) ||
    !!(opCur?.bids?.at(-1) && !opCur.bids.at(-1).decision);
  const academyDot =
    (s.round === 9 && (s.director?.intake?.length || 0) > 0) ||
    (s.director?.reports?.length || 0) > 0 ||
    (s.director?.youthDiscoveries?.length || 0) > 0;
  const moreCrisis = isClubCrisis(s);

  let mainHtml = "";
  if (App.tab === "inbox") mainHtml = renderInboxTab(s);
  else if (App.tab === "transfer") mainHtml = renderTransferTab(s);
  else if (App.tab === "ops") mainHtml = renderOpsTab(s);
  else if (App.tab === "academy") mainHtml = renderAcademyTab(s);
  else mainHtml = renderMoreTab(s);

  // 底部主推进按钮语义（待拍板暖琥珀 pending / T12 深青 royal / 正常深森绿）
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
  } else if (s.scenarioResult) {
    ctaLabel = s.scenarioResult.won
      ? "剧本通关 · 返回选队大厅"
      : "剧本结束 · 返回选队大厅";
    ctaClass = s.scenarioResult.won ? "royal" : "blocked";
    ctaAct = "back-lobby";
    ctaIcon = s.scenarioResult.won ? "check" : "alert";
  } else if (Engine.activeHearing(s)) {
    const ah = Engine.activeHearing(s);
    ctaLabel =
      ah.mode === "annual"
        ? "进入 T12 年度复盘听证（需先答辩）"
        : "进入董事会质询（待答辩）";
    ctaClass = "pending";
    ctaAct = "open-hearing";
    ctaIcon = "shield";
  } else if (s.round === 12) {
    ctaLabel = `开启第 ${s.season + 1} 赛季 · 新夏窗`;
    ctaClass = "royal";
    ctaAct = "next-season";
  } else if (s.listing) {
    ctaLabel = `还有 1 笔挂牌报价待处理 · 点击定位`;
    ctaClass = "pending";
    ctaAct = "focus-listing";
    ctaIcon = "tag";
  } else if (s.round === 1 && !s.sponsor) {
    ctaLabel = "胸前赞助待签署 · 点击选择";
    ctaClass = "pending";
    ctaAct = "open-sponsor";
    ctaIcon = "briefcase";
  } else if (!s.coach && s.round !== 1) {
    ctaLabel = "帅位空缺 · 点击任命新主帅";
    ctaClass = "pending";
    ctaAct = "open-hire";
    ctaIcon = "users";
  } else if (s.inboxEvents.length > 0) {
    ctaLabel = `还有 ${s.inboxEvents.length} 件事待拍板 · 点击定位`;
    ctaClass = "pending";
    ctaAct = "focus-decision";
    ctaIcon = "arrowDown";
  } else if (App.tab === "more" && App.moreSub === "settings") {
    ctaLabel = "保存进度并返回总览";
    ctaClass = "";
    ctaAct = "save-back-inbox";
    ctaIcon = "check";
  } else {
    const nextRd = roundInfoFor(s, s.round + 1);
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
    <nav class="p-tabbar" aria-label="主导航">
      <button class="tab ${App.tab === "inbox" ? "active" : ""}" data-act="goto-tab" data-tab="inbox">
        ${icon("home", "ico-lg")}<span>总览</span>
        ${unread > 0 ? `<span class="tab-badge mono">${unread}</span>` : ""}
      </button>
      <button class="tab ${App.tab === "transfer" ? "active" : ""}" data-act="goto-tab" data-tab="transfer">
        ${icon("users", "ico-lg")}<span>阵容</span>
        ${transferDot ? `<span class="tab-dot"></span>` : ""}
      </button>
      <button class="tab ${App.tab === "ops" ? "active" : ""}" data-act="goto-tab" data-tab="ops">
        ${icon("building", "ico-lg")}<span>经营</span>
        ${opsDot ? `<span class="tab-dot"></span>` : ""}
      </button>
      <button class="tab ${App.tab === "academy" ? "active" : ""}" data-act="goto-tab" data-tab="academy">
        ${icon("sprout", "ico-lg")}<span>青训</span>
        ${academyDot ? `<span class="tab-dot"></span>` : ""}
      </button>
      <button class="tab ${App.tab === "more" ? "active" : ""}" data-act="goto-tab" data-tab="more">
        ${icon("grid", "ico-lg")}<span>更多</span>
        ${moreCrisis ? `<span class="tab-dot danger"></span>` : ""}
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
    if (App.modal === "opening")
      return {
        key: "opening",
        subKey: openingForm.mode,
        html: renderOpeningModal(),
      };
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
  if (currentBroadcast(s) || footballWorld(s).unemployed || App.desk)
    return { key: null, subKey: "", html: "" };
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
    return {
      key: "neg",
      subKey: `${neg.mode}:${target}:${neg.field}:${neg.dealTab || "buy"}:${neg.loanTier || "standard"}:${(s.negotiations || []).length}`,
      html,
    };
  }
  if (App.modal === "sell-setup") {
    const html = renderSellSetupModal(s);
    return html
      ? { key: "sell-setup", subKey: `sell:${App.sellModalPid}`, html }
      : { key: null, subKey: "", html: "" };
  }
  if (App.modal === "loan-out") {
    const html = renderLoanOutModal(s);
    return html
      ? { key: "loan-out", subKey: `loan:${App.loanModalPid}`, html }
      : { key: null, subKey: "", html: "" };
  }
  if (App.modal === "agent-package") {
    const html = renderAgentPackageModal(s);
    return html
      ? { key: "agent-package", subKey: `pkg:${App.pendingPackageAgency}`, html }
      : { key: null, subKey: "", html: "" };
  }
  if (App.modal === "poster") {
    const html = renderPosterModal(s);
    return html
      ? { key: "poster", subKey: `poster:${App.posterMomentId || ""}`, html }
      : { key: null, subKey: "", html: "" };
  }
  if (App.modal === "hearing") {
    const html = renderHearingModal(s);
    const h = s.director?.hearing;
    return html
      ? {
          key: "hearing",
          subKey: `hearing:${h?.id || ""}:${h?.roundIndex ?? 0}:${h?.resolved ? 1 : 0}`,
          html,
        }
      : { key: null, subKey: "", html: "" };
  }
  if (App.modal === "health")
    return { key: "health", subKey: "health", html: renderHealthSheet(s) };
  if (App.modal === "player") {
    const html = renderPlayerSheet(s);
    return html
      ? { key: "player", subKey: `player:${App.sheetPlayerId}`, html }
      : { key: null, subKey: "", html: "" };
  }
  if (App.modal === "facility") {
    const html = renderFacilitySheet(s);
    return html
      ? { key: "facility", subKey: `fac:${App.sheetFacilityKey}`, html }
      : { key: null, subKey: "", html: "" };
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
      <div id="picker-layer" class="picker-layer"></div>
      <div class="feedback-bar">
        <div id="float-layer" class="float-layer"></div>
        <div id="toast-box" class="toast" role="status" aria-live="polite"></div>
      </div>`;
  }
}

/* ============================================================
 * 全局统一暖砂弹窗选择器（自动接管全站 <select>，保留原生 DOM 供表单与测试兼容）
 * ============================================================ */
let pickerSeq = 0;
const pickerRegistry = new Map<string, HTMLSelectElement>();
let activePickerSelect: HTMLSelectElement | null = null;
let activePickerQuery = "";

function selectLabelText(sel: HTMLSelectElement): string {
  const opt = sel.options[sel.selectedIndex] || sel.options[0];
  return opt ? (opt.textContent || "").trim() : "请选择";
}

function selectPickerTitle(sel: HTMLSelectElement): string {
  if (sel.dataset.pickerTitle) return sel.dataset.pickerTitle;
  const lbl = sel.closest("label");
  if (lbl) {
    const raw = Array.from(lbl.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => (n.textContent || "").trim())
      .join("")
      .trim();
    if (raw) return "选择" + raw;
  }
  return "请选择";
}

function syncSelectTrigger(sel: HTMLSelectElement) {
  const uid = sel?.dataset?.pickerUid;
  if (!uid) return;
  const root = document.getElementById("phone-frame");
  const btn = root?.querySelector<HTMLButtonElement>(
    `[data-act="picker-open"][data-picker-uid="${uid}"]`,
  );
  if (!btn) return;
  const lbl = btn.querySelector<HTMLElement>(".picker-trigger-label");
  const txt = selectLabelText(sel);
  if (lbl) lbl.textContent = txt;
  btn.disabled = sel.disabled;
  btn.classList.toggle("is-placeholder", sel.value === "");
}

function enhanceSelects(root: HTMLElement) {
  pickerRegistry.clear();
  root
    .querySelectorAll<HTMLSelectElement>(
      "#app-view select, #modal-layer select",
    )
    .forEach((sel) => {
      const uid = "pk_" + ++pickerSeq;
      sel.dataset.pickerUid = uid;
      sel.classList.add("native-select-hidden");
      pickerRegistry.set(uid, sel);

      const parent = sel.parentElement;
      if (parent && parent.classList.contains("sp-select-wrap")) {
        parent.classList.add("has-picker");
      }

      const next = sel.nextElementSibling as HTMLElement | null;
      if (next && next.classList.contains("picker-trigger")) {
        next.remove();
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className =
        "picker-trigger" + (sel.value === "" ? " is-placeholder" : "");
      btn.dataset.act = "picker-open";
      btn.dataset.pickerUid = uid;
      btn.disabled = sel.disabled;
      btn.setAttribute("aria-haspopup", "dialog");
      btn.setAttribute("aria-label", selectPickerTitle(sel));
      btn.innerHTML = `<span class="picker-trigger-label">${esc(selectLabelText(sel))}</span><svg class="picker-trigger-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
      sel.insertAdjacentElement("afterend", btn);
    });
}

function renderPickerOptionsHtml(
  sel: HTMLSelectElement,
  query: string,
): string {
  const q = query.trim().toLowerCase();
  const opts = Array.from(sel.options)
    .map((opt, idx) => ({
      idx,
      value: opt.value,
      text: (opt.textContent || "").trim(),
      disabled: opt.disabled,
      selected: idx === sel.selectedIndex,
    }))
    .filter((o) => !q || o.text.toLowerCase().includes(q));
  if (!opts.length) {
    return `<div class="picker-empty">未找到匹配「${esc(query)}」的选项</div>`;
  }
  return opts
    .map(
      (
        o,
      ) => `<button type="button" class="picker-opt ${o.selected ? "active" : ""}" ${o.disabled ? "disabled" : ""} data-act="picker-select" data-opt-idx="${o.idx}">
        <span class="picker-opt-text">${esc(o.text)}</span>
        ${o.selected ? `<span class="picker-opt-check" aria-hidden="true">${icon("check", "ico-sm")}</span>` : ""}
      </button>`,
    )
    .join("");
}

function openSelectPicker(sel: HTMLSelectElement) {
  const root = document.getElementById("phone-frame");
  const layer = root?.querySelector<HTMLElement>("#picker-layer");
  if (!layer || sel.disabled) return;
  activePickerSelect = sel;
  activePickerQuery = "";
  const title = selectPickerTitle(sel);
  const count = sel.options.length;
  const needSearch = count >= 10;
  layer.innerHTML = `
    <div class="picker-backdrop is-entering">
      <div class="picker-sheet is-entering" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="picker-handle" aria-hidden="true"></div>
        <div class="picker-head">
          <div class="picker-title">${esc(title)} <span class="tag mono">${count} 项</span></div>
          <button type="button" class="icon-btn" data-act="picker-close" aria-label="关闭">${icon("close")}</button>
        </div>
        ${
          needSearch
            ? `<div class="picker-search-wrap">
                <input type="search" class="text-input picker-search" id="picker-search-input" placeholder="输入关键词快速筛选..." autocomplete="off">
              </div>`
            : ""
        }
        <div class="picker-list scroll-thin" id="picker-list">
          ${renderPickerOptionsHtml(sel, "")}
        </div>
      </div>
    </div>`;
  const activeOpt = layer.querySelector<HTMLElement>(".picker-opt.active");
  if (activeOpt) {
    requestAnimationFrame(() =>
      activeOpt.scrollIntoView({ block: "nearest", behavior: "auto" }),
    );
  }
}

function closeSelectPicker() {
  const root = document.getElementById("phone-frame");
  const layer = root?.querySelector<HTMLElement>("#picker-layer");
  if (layer) layer.innerHTML = "";
  activePickerSelect = null;
  activePickerQuery = "";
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
    existingSheet.innerHTML =
      '<div class="sheet-handle" aria-hidden="true"></div>' + next.html;
    const nextBody = existingSheet.querySelector<HTMLElement>(".modal-body");
    if (nextBody) {
      nextBody.scrollTop = prevScroll;
      // 谈判进入经纪人还价态时，自动把还价确认卡片滚入可视区，避免还价按钮卡在屏外。
      if (next.key === "neg") {
        const counterBtn = nextBody.querySelector<HTMLElement>(
          '[data-act="neg-accept-counter"]',
        );
        if (counterBtn) {
          requestAnimationFrame(() =>
            counterBtn.scrollIntoView({ block: "nearest", behavior: "smooth" }),
          );
        }
      }
    }
  } else {
    modalLayer.innerHTML = `
      <div class="modal-backdrop is-entering">
        <div class="modal-sheet is-entering"><div class="sheet-handle" aria-hidden="true"></div>${next.html}</div>
      </div>`;
  }
  App.activeModalKey = next.key;
  App.activeModalSubKey = next.subKey;
}

// 拖动时只预览草案，松手产生一次 change 才提交并扣除时间。
function editNegotiation(field: string, value: string | number | boolean) {
  runAction(() => Engine.setNegotiationField(App.state, field, value));
}

function syncSellCounterDOM(
  root: HTMLElement,
  activeInput?: HTMLInputElement | null,
) {
  const c = App.state?.listing?.counter;
  if (!c) return;
  const setTxt = (k: string, txt: string, color?: string) => {
    const n = root.querySelector<HTMLElement>(`[data-sell-live="${k}"]`);
    if (n) {
      n.textContent = txt;
      n.style.color = color || "";
    }
  };
  const immMax = c.buyerCash != null ? Math.min(c.total, c.buyerCash) : c.total;
  setTxt("total", `€${c.total}M`);
  setTxt(
    "immediate",
    `€${c.immediate}M`,
    c.buyerCash != null && c.immediate > c.buyerCash ? "var(--rose)" : "",
  );
  setTxt("sellOnPct", `${c.sellOnPct}%`);
  setTxt("buybackPrice", c.buybackPrice > 0 ? `€${c.buybackPrice}M` : "无");
  const syncInput = (field: string, val: number, maxOverride?: number) => {
    const inp = root.querySelector<HTMLInputElement>(
      `input[data-act="sell-counter-range"][data-field="${field}"]`,
    );
    if (!inp) return;
    if (maxOverride != null) inp.max = String(maxOverride);
    if (inp !== activeInput) {
      if (val > Number(inp.max)) inp.max = String(val);
      inp.value = String(val);
    }
  };
  syncInput("total", c.total);
  syncInput("immediate", Math.min(c.immediate, immMax), immMax);
  syncInput("sellOnPct", c.sellOnPct);
  syncInput("buybackPrice", c.buybackPrice);
}

function syncNegotiationDOM(
  root: HTMLElement,
  preview = App.state.negotiation,
  activeInput?: HTMLInputElement | null,
) {
  const v = Engine.negotiationView({ ...App.state, negotiation: preview });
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
    if (inp && inp !== activeInput) {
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
  setTxt("instBtn0", `€${v.fullCashPrice}M`);
  setTxt("instBtn2", `€${v.twoYearPrice}M`);
  setTxt("instBtn3", `€${v.threeYearPrice}M`);
  setTxt(
    "installmentTag",
    v.installmentYears > 0
      ? `${v.installmentYears}年分期 · 多付 €${v.installmentExtra}M`
      : "全款最低价",
    v.installmentYears > 0 ? "var(--amber)" : "var(--emerald)",
  );
  setTxt(
    "installmentInfo",
    v.installmentYears > 0
      ? `首付 €${v.downPayment}M · 余款 €${v.deferredTotal}M 分 ${v.installmentYears} 年付清（比全款 €${v.fullCashPrice}M 多付 €${v.installmentExtra}M）`
      : `一次付清 €${v.fullCashPrice}M，免分期利息${v.installmentFactor > 1 ? " · 卖方缺钱额外认可 +6%" : ""}`,
  );
  setTxt(
    "swapVal",
    v.swapValue > 0
      ? `+€${v.swapValue}M${v.swapFit ? `（${v.swapFit.label}）` : ""}`
      : "无",
  );
  if (v.reserveRange) {
    const lowWarn =
      v.clubValue < v.reserveRange.lo * 0.82 && !neg.willingness?.loanOnly;
    setTxt(
      "lowBidWarn",
      lowWarn ? "⚠ 当前报价明显低于预估区间，提交可能扣除 2 点耐心。" : "",
    );
  }
  const stage1Need = round1((v.downPayment || 0) + (v.swapClawback || 0));
  setTxt(
    "stage1CashWarn",
    stage1Need > v.usable + 0.001
      ? `⚠ 当前首付需 €${stage1Need}M，已超可用预算 €${v.usable}M，请降价或改选分期。`
      : "",
    "var(--rose)",
  );
  setTxt(
    "swapClawbackNote",
    v.swapClawback > 0 ? `含原东家二转分成现付 −€${v.swapClawback}M` : "",
    "var(--amber)",
  );
  root
    .querySelectorAll<HTMLElement>('[data-act="neg-installment"]')
    .forEach((btn) => {
      btn.classList.toggle(
        "active",
        Number(btn.dataset.years) === (neg.installmentYears || 0),
      );
    });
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
      `卖方估值 €${v.clubValue}M`,
      v.clubValue >= rg.lo ? "var(--navy)" : "var(--royal)",
    );
    setTxt(
      "clubValBreakdown",
      v.extrasValue > 0
        ? `现款等效 €${v.fixedCashEquiv}M + 附加条款/互换 €${v.extrasValue}M`
        : "",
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
  setTxt("wageBreakdown", wageBreakdown(App.state, neg).text);
  if (neg.releaseClause) {
    const value = releasePreviewValue(App.state, neg);
    for (const tier of Object.keys(releaseTerms)) {
      setTxt("release-" + tier, `解约金 €${releaseAmount(value, tier)}M`);
    }
  }
  setTxt("years", `${neg.years} 年`);
  setTxt("commission", `€${neg.commission}M`);
  setTxt("totalCash", `€${v.totalCash}M`);
  setTxt(
    "usable",
    `€${v.usable}M`,
    v.usable >= v.totalCash ? "var(--emerald)" : "var(--rose)",
  );
  if (v.wageProjection) {
    setTxt("wageMatch", v.wageMatch);
    const wp = v.wageProjection;
    const warn = wp.tier > 0;
    const col = warn ? "var(--rose)" : "var(--muted)";
    setTxt(
      "wageAfterTotal",
      `€${wp.total}K`,
      warn ? "var(--rose)" : "var(--navy)",
    );
    const capPct = wp.cap > 0 ? (wp.total / wp.cap) * 100 : 0;
    setTxt(
      "wageAfterRatio",
      `${capPct.toFixed(1)}%`,
      warn ? "var(--rose)" : "var(--emerald)",
    );
    setTxt(
      "wagePenalty",
      warn
        ? `${wp.label} · 超帽 €${wp.over}K（年薪约 €${wp.overAnnual}M）`
        : `薪资帽内 · 余量 €${round1(wp.cap - wp.total)}K`,
      col,
    );
    const box = root.querySelector<HTMLElement>('[data-live="wageWarning"]');
    if (box) {
      box.style.borderColor = warn ? "var(--rose)" : "var(--line)";
      box.style.background = warn ? "rgba(225,29,72,0.06)" : "transparent";
      box.style.color = col;
    }
  }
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
  const mood = Engine.negotiationMood({ ...App.state, negotiation: preview });
  if (mood) {
    setTxt("negMoodFace", mood.face);
    setTxt("negMoodLabel", mood.label);
    setTxt("negMoodHint", mood.hint);
    const bar = root.querySelector<HTMLElement>('[data-live="negMoodBar"]');
    if (bar) bar.style.width = mood.pct + "%";
    const strip = root.querySelector<HTMLElement>(".neg-mood-strip");
    if (strip) strip.className = `neg-mood-strip tone-${mood.cls}`;
  }
}

function syncLobbySelectionDOM(root: HTMLElement) {
  const selectedId = App.selectedClubId;
  root
    .querySelectorAll<HTMLElement>(
      '[data-act="select-giant"],[data-act="select-club"]',
    )
    .forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.id === selectedId);
    });
  const cta = root.querySelector<HTMLButtonElement>("#lobby-cta-btn");
  const club = CLUB_BY_ID[selectedId];
  if (cta) {
    cta.disabled = !club;
    cta.dataset.id = selectedId;
    cta.innerHTML = renderLobbyCtaInner(club);
  }
}

function syncLobbyBrowserDOM(root: HTMLElement) {
  const activeLeague =
    App.lobbyLeague && LEAGUES.includes(App.lobbyLeague)
      ? App.lobbyLeague
      : null;
  const grid = root.querySelector<HTMLElement>("#lobby-league-grid");
  if (grid) {
    grid
      .querySelectorAll<HTMLElement>('[data-act="lobby-league"]')
      .forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.league === activeLeague);
      });
    const section = grid.closest(".lobby-section");
    const sub =
      section && section.querySelector<HTMLElement>(".lobby-section-sub");
    if (sub) {
      sub.textContent = activeLeague
        ? `当前已选：${activeLeague}`
        : "请先选择联赛以展开球队";
    }
  }
  const stage = root.querySelector<HTMLElement>("#lobby-clubs-stage");
  if (stage) {
    stage.classList.toggle("has-league", !!activeLeague);
    stage.innerHTML = renderLobbyClubsStageHtml(
      activeLeague,
      App.selectedClubId,
      App.lobbySearch,
    );
  } else {
    render();
  }
}

function syncLobbySearchDOM(root: HTMLElement) {
  const activeLeague =
    App.lobbyLeague && LEAGUES.includes(App.lobbyLeague)
      ? App.lobbyLeague
      : null;
  if (!activeLeague) return;
  const clubGrid = root.querySelector<HTMLElement>("#lobby-club-grid");
  if (!clubGrid) return;
  const clubs = lobbyLeagueClubs(activeLeague, App.lobbySearch);
  // 筛选后不允许签下已经从当前结果中消失的球队。
  if (
    App.selectedClubId &&
    !clubs.some((c) => c.club_id === App.selectedClubId)
  ) {
    App.selectedClubId = "";
    syncLobbySelectionDOM(root);
  }
  const total = CLUBS_DB.clubs.filter((c) => c.league === activeLeague).length;
  const q = String(App.lobbySearch || "").trim();
  const cntEl = root.querySelector<HTMLElement>("#lobby-clubs-count");
  if (cntEl) {
    cntEl.textContent = q
      ? `（命中 ${clubs.length} / ${total} 队）`
      : `（${total} 支球队）`;
  }
  clubGrid.innerHTML = renderLobbyClubCardsHtml(
    clubs,
    App.selectedClubId,
    App.lobbySearch,
  );
}

// 计时锚点只属于当前前台战线，不写进存档。
let clockBoard = null;
let previous = 0;
function syncDeadlineClock() {
  const board = App.state?.deadlineBoard;
  const inModalOrNeg = !!(App.state?.negotiation || App.modal);
  const active =
    App.screen === "game" &&
    !currentBroadcast(App.state) &&
    !document.hidden &&
    !inModalOrNeg &&
    board &&
    board.round === App.state.round &&
    !board.paused &&
    board.hoursLeft > 0
      ? board
      : null;
  if (active !== clockBoard) {
    clockBoard = active;
    previous = Date.now();
  }
}

function render(preparedPage?: string) {
  syncDeadlineClock();
  const root = document.getElementById("phone-frame");
  if (!root) return;
  ensureShellLayers(root);
  const view = root.querySelector<HTMLElement>("#app-view");
  if (!view) return;
  // 重绘时保留正在计时的提示节点，避免重新播放或提前清空。
  const feedback = root.querySelector<HTMLElement>(".feedback-bar");

  const ws = document.getElementById("workspace");
  const prevScroll = App.resetScroll ? 0 : ws ? ws.scrollTop : 0;

  const isGame = App.screen === "game" && !!App.state;
  root.classList.toggle("mode-game", isGame);
  root.classList.toggle("mode-lobby", !isGame);

  // 原生折叠区的状态只沿用到同一生涯的重绘，不修改存档或再执行动作。
  const folds = new Map<string, boolean>();
  const saveId = isGame ? String(App.state.world.id) : "";
  const selector = "details[data-fold]";
  if (view.dataset.career === saveId && isGame) {
    view.querySelectorAll<HTMLDetailsElement>(selector).forEach((el) => {
      folds.set(el.dataset.fold, el.open);
    });
  }
  view.dataset.career = saveId;
  const officeScroll = view.querySelector(".office-content")?.scrollTop;
  // 市场、办公室和详情页会在首次展示时出具初评。只跟踪当前生涯，试读存档不写盘。
  const career = isGame && App.state === activeCareer ? App.state : null;
  const reportCount = () => Object.keys(career.director.estimates ?? {}).length;
  const before = career && reportCount();
  view.innerHTML = preparedPage ?? (isGame ? renderGame() : renderLobby());
  view.querySelectorAll<HTMLDetailsElement>(selector).forEach((el) => {
    if (folds.has(el.dataset.fold)) el.open = folds.get(el.dataset.fold);
  });
  const office = view.querySelector(".office-content");
  if (office && !App.resetScroll && officeScroll)
    office.scrollTop = officeScroll;
  renderModalLayer(root);
  // 主界面在滚动区与推进栏之间显示反馈，弹窗和全屏演播室各自在底部留位。
  const feedbackHost =
    root.querySelector(".modal-sheet") ?? view.querySelector(".workspace-wrap") ?? root;
  feedbackHost.append(feedback);
  enhanceSelects(root);
  if (activePickerSelect && !activePickerSelect.isConnected) {
    closeSelectPicker();
  }
  // 一页可能出现多名新目标，整批只提交一次，筛选和反复重绘已有报告不触发保存。
  if (career && reportCount() > before) void flushJournal(career);
  const vipSkip = view.querySelector<HTMLButtonElement>(
    '[data-act="skip-vip"]',
  );
  if (vipSkip)
    setTimeout(() => {
      if (vipSkip.isConnected) vipSkip.click();
    }, 4200);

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
  mountBroadcast();
  const chatBox = document.getElementById("ai-chat-box");
  if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
}

/* ============================================================
 * 事件绑定
 * ============================================================ */
let officeRequest = 0;
async function handleAIChat(text, quick?: string) {
  const msg = String(text || "").trim();
  if (!msg || !App.state || App.aiBusy) return;
  App.aiBusy = true;
  const request = ++officeRequest;
  const persona = App.aiPersona;
  const original = appendMessage(
    App.state,
    { side: "user", text: msg },
    persona,
  );
  GameStorage.save(App.state);
  render();
  const before = Engine.metrics(App.state);
  const chatState = App.state,
    version = storyToken(chatState);
  const res = await FD_AI_API.chatWithPersona(
    App.state,
    App.aiPersona,
    msg,
    App.aiConfig,
    original.id,
    quick,
  );
  // 旧请求晚到时不能关闭新顾问的进度提示。
  if (request !== officeRequest) return;
  App.aiBusy = false;
  if (!stillCurrent(chatState, version)) {
    render();
    return;
  }
  original.people = res.ids;
  indexMessage(journalState(chatState), original, res.ids);
  appendMessage(
    App.state,
    {
      side: "ai",
      speaker: res.speaker,
      text: res.text,
      viaLLM: res.viaLLM,
      advisor: "advisor" in res ? res.advisor : undefined,
      note: [res.effectText, "fallbackNote" in res ? res.fallbackNote : ""]
        .filter(Boolean)
        .join(" · "),
    },
    persona,
    res.ids,
  );
  if (res.effectText)
    remember(
      chatState,
      res.effectText + " · 消息 #" + chatState.chatLog.length,
      null,
      "关系",
    );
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
  root.addEventListener("click", async (ev) => {
    const el = (ev.target as Element).closest<HTMLElement>("[data-act]");
    // 捕获阶段的时钟可能已关闭过期的谈判窗口。
    if (!el?.isConnected || (el instanceof HTMLButtonElement && el.disabled))
      return;
    const act = el.dataset.act;
    const s = App.state;
    if (act.startsWith("tv-")) {
      broadcastAction(s, act, el);
      return;
    }

    // 全局弹窗选择器交互（大厅与局内通用，优先于 s 判空）
    if (act === "picker-open") {
      const target = pickerRegistry.get(el.dataset.pickerUid || "");
      if (target && target.isConnected) openSelectPicker(target);
      return;
    }
    if (act === "picker-close") {
      closeSelectPicker();
      return;
    }
    if (act === "picker-select") {
      const target = activePickerSelect;
      const idx = Number(el.dataset.optIdx);
      closeSelectPicker();
      if (target && target.isConnected && target.options[idx]) {
        const changed = target.selectedIndex !== idx;
        target.selectedIndex = idx;
        syncSelectTrigger(target);
        if (changed) {
          target.dispatchEvent(new Event("input", { bubbles: true }));
          target.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      return;
    }

    if (s && act.startsWith("career-")) {
      void careerClick(s, act.slice(7), Number(el.dataset.index));
      return;
    }
    // Screen 01 选队大厅交互
    if (act === "open-career") {
      openingForm.mode = "free";
      selectOpeningClub(App.selectedClubId);
      App.modal = "opening";
      render();
      return;
    }
    if (act === "lobby-career-mode") {
      openingForm.mode = (el.dataset.mode || "free") as CareerMode;
      selectOpeningClub(App.selectedClubId);
      App.modal = "opening";
      render();
      return;
    }
    if (act === "apply-job" || act === "answer-job") {
      openingForm.applied = true;
      if (act === "answer-job") openingForm.answer = Number(el.dataset.index);
      render();
      return;
    }
    if (act === "begin-opening") {
      submitOpening();
      return;
    }
    if (act === "export-poster") {
      const res = Engine.exportNewspaperPoster(s);
      showToast(res.message, res.ok ? "good" : "warn");
      return;
    }
    if (act === "canary-trap") {
      runAction(() => Engine.launchCanaryTrap(s));
      return;
    }
    if (act === "mole-dispose") {
      runAction(() => Engine.resolveCaughtMole(s, el.dataset.choice));
      return;
    }
    if (act === "pause-deals") {
      runAction(() => {
        s.deadlineBoard.paused = !s.deadlineBoard.paused;
        return { ok: true };
      });
      return;
    }
    if (act === "deadline-edit" || act === "exit") {
      runAction(() =>
        act === "exit"
          ? Engine.negotiateExit(s, el.dataset.kind)
          : Engine.deadlineAction(s, el.dataset.line, el.dataset.kind),
      );
      return;
    }
    if (act === "deadline-act") {
      runAction(() =>
        Engine.resolveDeadlineLine(
          s,
          el.dataset.line,
          el.dataset.accept === "1",
        ),
      );
      return;
    }
    if (act === "sign-bosman") {
      const row = el.closest(".row-item");
      const offer = {
        bonus: Number(
          row.querySelector<HTMLInputElement>("[data-bonus]").value,
        ),
        wage: Number(row.querySelector<HTMLInputElement>("[data-wage]").value),
        role: row.querySelector<HTMLSelectElement>("[data-role]").value,
      };
      runAction(() => Engine.signBosmanTarget(s, el.dataset.id, offer));
      return;
    }
    if (act === "use-lever") {
      runAction(() => Engine.useFinancialLever(s, el.dataset.id));
      return;
    }
    if (act === "lobby-mode") {
      App.lobbyMode = el.dataset.mode === "scenario" ? "scenario" : "career";
      render();
      return;
    }
    if (act === "select-scenario") {
      App.selectedScenarioId = el.dataset.id;
      render();
      return;
    }
    if (act === "start-scenario") {
      enterNewCareer(Engine.startScenario(el.dataset.id));
      return;
    }
    if (act === "lobby-league") {
      const nextLeague = el.dataset.league || null;
      if (App.lobbyLeague !== nextLeague) {
        App.lobbyLeague = nextLeague;
        App.lobbySearch = "";
        App.selectedClubId = "";
        syncLobbyBrowserDOM(root);
        syncLobbySelectionDOM(root);
      }
      return;
    }
    if (act === "select-club" || act === "select-giant") {
      App.selectedClubId = el.dataset.id;
      // 速选与联赛列表指向同一支球队，清除之前联赛的筛选词。
      if (act === "select-giant") {
        App.lobbyLeague = CLUB_BY_ID[App.selectedClubId].league;
        App.lobbySearch = "";
        syncLobbyBrowserDOM(root);
      }
      syncLobbySelectionDOM(root);
      return;
    }
    if (act === "cancel-ai") {
      officeRequest++;
      invalidateAI();
      App.aiBusy = false;
      render();
      return;
    }
    if (act === "start-club") {
      enterNewCareer(Engine.newGame(App.selectedClubId));
      return;
    }
    if (act === "resume-save") {
      const saved = GameStorage.load();
      if (saved) {
        App.state = saved;
        // 续播期间不重新发起市场预测，避免加载后修改已冻结的比赛背景。
        if (!saved.liveMatch) {
          void forecastPrices(saved, App.aiConfig);
          void forecastGrowth(saved, App.aiConfig);
        }
        App.pref.eventIntensity =
          saved.eventIntensity || App.pref.eventIntensity || "normal";
        App.desk = "";
        App.screen = "game";
        App.tab = "inbox";
        App.transferSub = "pitch";
        App.opsSub = "infra";
        App.academySub = "camp";
        App.moreSub = "";
        App.boardSub = "relations";
        App.sheetPlayerId = "";
        App.sheetFacilityKey = "";
        App.modal = null;
        App.apSub = null;
        App.staffRoleKey = null;
        App.resetScroll = true;
        render();
      }
      return;
    }
    if (act === "restart-club" && s) {
      const path = s.career.path;
      const state = s.scenario
        ? Engine.startScenario(s.scenario.id)
        : path?.clubId === s.clubId
          ? startCareer(s.clubId, path)
          : Engine.newGame(s.clubId);
      enterNewCareer(state);
      return;
    }
    if (act === "back-lobby") {
      App.desk = "";
      invalidateAI();
      App.state = null;
      App.screen = "lobby";
      App.modal = null;
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "reset-save") {
      const saved = GameStorage.load();
      if (
        !saved ||
        !window.confirm(
          `确定删除 ${saved.clubName} 第 ${saved.season} 季 T${saved.round} 的存档？删除后无法撤销。`,
        )
      )
        return;
      invalidateAI();
      await GameStorage.clear();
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
    if (act === "switch-save") {
      const target = careers.get(el.dataset.id);
      if (!target) return;
      if (App.state && target.world?.id === App.state.world?.id) {
        App.modal = null;
        render();
        showToast("当前已在该存档中", "good");
        return;
      }
      if (
        App.state &&
        !window.confirm(
          `确认从「${App.state.clubName} S${App.state.season} T${App.state.round}」切换至「${target.clubName} S${target.season} T${target.round}」？${hasPersistentStorage() ? "当前进度已自动保留。" : "当前处于仅本次会话模式，切换前请确认已下载备份。"}`,
        )
      ) {
        return;
      }
      activateCareer(target);
      return;
    }
    if (act === "download-save") {
      const saved = currentSave();
      try {
        // 直接导出内存进度，自动存档空间不足时也能下载。
        downloadFile(
          "FM27-" + saved.clubId + "-S" + saved.season + ".clubsave",
          JSON.stringify(snapshot(saved)),
          "application/json",
        );
      } catch (e) {
        document.getElementById("save-error").textContent =
          "未能保存最新版本 · " + e.message;
      }
      return;
    }

    // 导航与子 Tab（切页自动滚动回顶）
    if (act === "office-page" || act === "office-close") {
      App.desk = el.dataset.page || "";
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "office-item") {
      const item = deskItems[Number(el.dataset.index)];
      if (item.page) {
        App.desk = item.page;
        App.resetScroll = true;
        render();
      } else if (item.run) {
        runAction(() => {
          const result = item.run();
          if (result?.page) {
            App.resetScroll = App.desk !== result.page;
            App.desk = result.page;
          }
          if (s.negotiation || s.listing) {
            App.desk = "";
            App.tab = "transfer";
          }
          return result;
        });
      }
      return;
    }
    if (act === "goto-tab") {
      const targetTab = el.dataset.tab || "inbox";
      App.modal = null;
      App.desk = "";
      if (targetTab === "staff") {
        App.tab = "more";
        App.moreSub = "board";
        App.boardSub = "governance";
      } else if (targetTab === "club") {
        if (el.dataset.sub === "hr") {
          App.tab = "academy";
          App.academySub = "camp";
        } else {
          App.tab = "ops";
        }
      } else if (targetTab === "finance") {
        App.tab = "more";
        App.moreSub = "finance";
      } else if (targetTab === "more") {
        App.moreSub = "";
        App.tab = "more";
      } else {
        App.tab = targetTab;
      }
      if (el.dataset.sub) {
        if (App.tab === "ops") App.opsSub = el.dataset.sub;
        else if (App.tab === "academy") App.academySub = el.dataset.sub;
        else if (App.tab === "more") App.moreSub = el.dataset.sub;
        else if (App.tab === "transfer") App.transferSub = el.dataset.sub;
      }
      App.resetScroll = true;
      render();
      // 泄密提醒指向治理页的具体事项，居中避开固定页眉与底部操作栏。
      if (el.dataset.focus === "espionage") {
        document.getElementById("espionage-card")?.scrollIntoView({ block: "center" });
      }
      return;
    }
    if (act === "ops-sub") {
      App.opsSub = el.dataset.sub || "infra";
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "academy-sub") {
      App.academySub = el.dataset.sub || "camp";
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "leader-page") {
      App.leaderPage = el.dataset.page || "";
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "more-sub") {
      App.modal = null;
      App.tab = "more";
      App.moreSub = el.dataset.sub || "";
      App.leaderPage = "";
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "board-sub") {
      App.boardSub = el.dataset.sub || "relations";
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "open-player-sheet") {
      App.sheetPlayerId = el.dataset.id || "";
      App.modal = "player";
      render();
      return;
    }
    if (act === "open-facility-sheet") {
      App.sheetFacilityKey = el.dataset.key || "";
      App.modal = "facility";
      render();
      return;
    }
    if (act === "goto-settings") {
      App.modal = null;
      App.tab = "more";
      App.moreSub = "settings";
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
    if (act === "market-shelf") {
      App.marketShelf = el.dataset.shelf || "all";
      // 切换市场分类和切换阵容子页一样从顶部开始，原地筛选仍保留位置。
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "world-search-language") {
      const input = document.querySelector<HTMLInputElement>("#world-search-language");
      if (!input.value.trim()) return showToast("先写下想找的球员条件", "warn");
      const before = JSON.stringify(App.worldSearch);
      const token = storyToken(s);
      el.setAttribute("disabled", "");
      el.textContent = "识别中…";
      const filters = await interpretPlayerSearch(s, App.aiConfig, input.value.trim());
      el.removeAttribute("disabled");
      el.textContent = "一句话找人";
      // 搜索返回时若已改过筛选条件，保留最新操作。
      if (!stillCurrent(s, token) || !input.isConnected || JSON.stringify(App.worldSearch) !== before) return;
      if (!Object.keys(filters).length) return showToast("没有识别到条件，可直接选择下面的筛选项", "warn");
      App.worldSearch = { ...newWorldSearch(), ...filters };
      render();
      return;
    }
    if (act === "world-search-toggle") {
      const key = el.dataset.field;
      const enabled = !App.worldSearch[key];
      App.worldSearch[key] = enabled;
      el.classList.toggle("pri", enabled);
      el.setAttribute("aria-pressed", String(enabled));
      refreshWorldHits();
      return;
    }
    if (act === "world-search-more") {
      refreshWorldHits(true);
      return;
    }
    if (act === "world-search-reset") {
      App.worldSearch = newWorldSearch();
      render();
      return;
    }
    if (act === "finance-sub") {
      const fsub = el.dataset.sub;
      App.tab = "more";
      App.moreSub =
        fsub === "table" ? "standings" : fsub === "settings" ? "settings" : "finance";
      App.financeSub = fsub;
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "club-sub") {
      const csub = el.dataset.sub || "media";
      App.clubSub = csub;
      if (csub === "hr") {
        App.tab = "academy";
        App.academySub = "camp";
      } else {
        App.tab = "more";
        App.moreSub = "network";
      }
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "goto-club-sub") {
      const csub = el.dataset.sub || "media";
      App.modal = null;
      App.clubSub = csub;
      if (csub === "hr") {
        App.tab = "academy";
        App.academySub = "camp";
      } else {
        App.tab = "more";
        App.moreSub = "network";
      }
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "rival-panel") {
      App.rivalPanel = el.dataset.panel || "auto";
      render();
      return;
    }
    if (act === "toggle-alerts") {
      App.alertsOpen = !App.alertsOpen;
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
      App.modal = null;
      App.desk = "";
      App.tab = "inbox";
      App.focusEventUid = s.inboxEvents[0].uid;
      render();
      return;
    }
    if (act === "focus-listing" && s && s.listing) {
      App.modal = null;
      App.desk = "";
      App.tab = "transfer";
      App.transferSub = "listed";
      App.resetScroll = true;
      render();
      return;
    }

    // AI 配置与对话
    if (act === "ai-cfg-save" || act === "ai-test") {
      const value = (id) =>
        (document.getElementById("cfg-" + id) as HTMLInputElement).value;
      const cfg = {
        mode: value("mode"),
        baseUrl: value("url"),
        model: value("model"),
        apiKey: value("key"),
      };
      if (act === "ai-test") {
        if (cfg.mode === "offline") return showToast("离线模式不联网", "good");
        try {
          await requestFast(
            cfg,
            [{ role: "user", content: "请回复 OK" }],
            0.1,
            false,
          );
          showToast("连接成功", "good");
        } catch (e) {
          showToast(e.message, "bad");
        }
        return;
      }
      invalidateAI();
      App.aiConfig = FD_AI_API.saveAIConfig(cfg);
      if (s && App.aiConfig.enabled) {
        void forecastPrices(s, App.aiConfig);
        void forecastGrowth(s, App.aiConfig);
      }
      render();
      showToast(App.aiConfig.enabled ? "已保存" : "使用本地玩法", "good");
      return;
    }
    if (act === "ai-persona") {
      if (App.aiBusy && App.aiPersona !== el.dataset.id) {
        officeRequest++;
        invalidateAI();
        App.aiBusy = false;
      }
      App.aiPersona = el.dataset.id;
      render();
      return;
    }
    if (act === "ai-quick") {
      handleAIChat(el.dataset.text, el.dataset.topic);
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
    if (
      [
        "senior-pick",
        "senior-age",
        "senior-reset",
        "senior-retry",
        "senior-toggle-willing",
        "senior-toggle-contract",
      ].includes(act)
    ) {
      editSeniorForm(s, el);
      return;
    }
    if (act === "scout-gap") {
      const pos = el.dataset.pos || "";
      App.modal = null;
      App.tab = "academy";
      App.academySub = "scout";
      const nextDraft: SeniorQuery = {};
      if (pos) nextDraft.position = pos;
      if (s.coach) nextDraft.tactic = Engine.tacticalFamily(s.coach.tactic);
      seniorDrafts.set(s, nextDraft);
      App.seniorOpen = true;
      App.resetScroll = true;
      render();
      const card = document.getElementById("senior-scout-card");
      if (card) {
        card.classList.add("pulse-focus");
        setTimeout(() => card.classList.remove("pulse-focus"), 1400);
      }
      showToast(
        pos
          ? `已带入「${pos}」补强条件至球探委托，可直接派遣`
          : "已打开一线队球探委托",
        "good",
      );
      return;
    }
    if (act === "inspect-player") {
      runAction(() => Engine.inspectTarget(s, el.dataset.id));
      return;
    }
    if (act === "toggle-fog" || act === "watch-player") {
      runAction(() => {
        const d = s.director;
        if (act === "toggle-fog") d.fog = !d.fog;
        else {
          const id = el.dataset.id;
          d.watched = d.watched.includes(id)
            ? d.watched.filter((x) => x !== id)
            : [...d.watched, id];
        }
        return { ok: true };
      });
      return;
    }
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
      // 体检直达的详情卡优先约谈当前球员，不沿用旧列表中的选项。
      const pid = el.dataset.id ?? sel?.value ?? App.talkPlayerId;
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
    if (act === "specialty") {
      runAction(() => Engine.chooseSpecialty(s, el.dataset.id));
      return;
    }
    if (act === "skip-vip") {
      if (s.vipBoxReport.result === "W") s.career.director.vipWin = true;
      s.director.vipSeen = absTurn(s);
      GameStorage.save(s);
      render();
      return;
    }
    if (act === "intake" || act === "backup") {
      runAction(() =>
        act === "intake"
          ? Engine.youthChoice(s, el.dataset.id, el.dataset.kind)
          : Engine.contactBackup(s, el.dataset.id),
      );
      return;
    }
    if (act === "agency" || act === "former" || act === "poach") {
      runAction(() => {
        if (act === "agency") return Engine.callAgent(s, Number(el.dataset.id));
        if (act === "poach")
          return Engine.handlePoach(s, el.dataset.kind === "stay");
        return Engine.settleFormer(s, el.dataset.id, el.dataset.kind === "buy");
      });
      return;
    }
    if (act === "pre-coach") {
      runAction(() => Engine.appointPreseasonCoach(s, el.dataset.id));
      return;
    }
    if (act === "captain" || act === "counter-route") {
      runAction(() =>
        act === "captain"
          ? Engine.appointCaptain(s, el.dataset.id)
          : Engine.counterRoute(s),
      );
      return;
    }
    if (act === "tour" || act === "tour-event") {
      runAction(() =>
        act === "tour"
          ? Engine.selectTour(s, Number(el.dataset.id))
          : Engine.settleTour(s, el.dataset.id === "0"),
      );
      return;
    }
    if (act === "advance") {
      startMatchDay(s, App.pref.broadcast);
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
      runAction(() => Engine.acceptEliteOffer(s, el.dataset.club));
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
    // 转会、续约、挂牌与外租
    if (act === "start-buy") {
      runAction(() => Engine.startNegotiation(s, el.dataset.id), {
        silent: true,
      });
      return;
    }
    if (act === "start-loan-buy") {
      runAction(
        () => Engine.startNegotiation(s, el.dataset.id, { initialTab: "loan" }),
        { silent: true },
      );
      return;
    }
    if (act === "start-free-buy") {
      runAction(() => Engine.startFreeAgentNegotiation(s, el.dataset.id), {
        silent: true,
      });
      return;
    }
    if (act === "approach-bosman") {
      const r = runAction(() =>
        Engine.approachBosmanFromTarget(s, el.dataset.id),
      );
      if (r && r.ok) {
        App.marketShelf = "free";
        render();
      }
      return;
    }
    if (act === "quick-approach" || act === "quick-loan") {
      const wantLoan = act === "quick-loan";
      const r = runAction(() =>
        Engine.approachPlayer(s, el.dataset.club, el.dataset.key),
      );
      if (r && r.ok && r.page) {
        const tid = decodeURIComponent(r.page.split(":")[2] || "");
        if (tid)
          runAction(
            () =>
              Engine.startNegotiation(
                s,
                tid,
                wantLoan ? { initialTab: "loan" } : undefined,
              ),
            { silent: true },
          );
      }
      return;
    }
    if (act === "start-renew") {
      App.modal = null;
      runAction(() => Engine.startRenewal(s, el.dataset.id), { silent: true });
      return;
    }
    if (act === "cycle-status") {
      const pid = el.dataset.id;
      const p = Engine.findPlayer(s, pid);
      const order =
        p && Engine.isSameWindowTransferred(s, p)
          ? (["normal", "loan", "untouchable"] as const)
          : (["normal", "listed", "loan", "untouchable"] as const);
      const cur = Engine.getTransferStatus(s, pid).status;
      const idx = (order as readonly string[]).indexOf(cur);
      const next = order[(idx + 1) % order.length];
      runAction(() => Engine.setTransferStatus(s, pid, next));
      return;
    }
    if (act === "set-transfer-status") {
      runAction(() =>
        Engine.setTransferStatus(
          s,
          el.dataset.id,
          el.dataset.status as "normal" | "listed" | "loan" | "untouchable",
        ),
      );
      return;
    }
    if (act === "squad-exit-req") {
      const p = Engine.findPlayer(s, el.dataset.id);
      if (p)
        runAction(() => Engine.resolvePlayerRequest(s, p, el.dataset.kind));
      return;
    }
    if (act === "squad-deny-raise") {
      const p = Engine.findPlayer(s, el.dataset.id);
      if (p) runAction(() => Engine.denyRaise(s, p));
      return;
    }
    if (act === "squad-keep-retire") {
      const p = Engine.findPlayer(s, el.dataset.id);
      if (p) runAction(() => Engine.postponeRetirement(s, p));
      return;
    }
    if (act === "open-sell-modal") {
      App.sellModalPid = el.dataset.id || "";
      App.sellDraft = {
        askingTier: "normal",
        payMode: "any",
        wageSubsidyPct: 0,
        wantBuyback: false,
      };
      App.modal = "sell-setup";
      render();
      return;
    }
    if (act === "sell-draft-pick") {
      const fld = el.dataset.field;
      if (fld === "wageSubsidyPct")
        App.sellDraft.wageSubsidyPct = Number(el.dataset.value) as 0 | 25 | 50;
      else if (fld === "askingTier")
        App.sellDraft.askingTier = el.dataset.value as any;
      else if (fld === "payMode")
        App.sellDraft.payMode = el.dataset.value as any;
      render();
      return;
    }
    if (act === "sell-draft-toggle") {
      if (el.dataset.field === "wantBuyback")
        App.sellDraft.wantBuyback = !App.sellDraft.wantBuyback;
      render();
      return;
    }
    if (act === "confirm-sell-push") {
      const r = runAction(() =>
        Engine.startListing(s, el.dataset.id, { ...App.sellDraft }),
      );
      if (r && r.ok) {
        App.modal = null;
        App.tab = "transfer";
        App.transferSub = "listed";
        App.resetScroll = true;
        render();
      }
      return;
    }
    if (act === "terminate-player") {
      const r = runAction(() =>
        Engine.terminatePlayerContract(s, el.dataset.id),
      );
      if (r && r.ok) {
        App.modal = null;
        render();
      }
      return;
    }
    if (act === "open-loan-modal") {
      App.loanModalPid = el.dataset.id || "";
      App.modal = "loan-out";
      render();
      return;
    }
    if (act === "confirm-loan-out") {
      const offers = Engine.getLoanOutOffers(s, el.dataset.id);
      const chosen = offers[Number(el.dataset.idx)];
      const r = runAction(() =>
        Engine.loanOutPlayer(s, el.dataset.id, chosen || null),
      );
      if (r && r.ok) {
        App.modal = null;
        App.tab = "transfer";
        App.transferSub = "listed";
        render();
      }
      return;
    }
    if (act === "open-incoming") {
      runAction(() => Engine.openIncomingOffer(s, el.dataset.id));
      return;
    }
    if (act === "decline-incoming") {
      runAction(() => Engine.declineIncomingOffer(s, el.dataset.id));
      return;
    }
    if (act === "cashout-sellon") {
      runAction(() => Engine.cashoutSellOnClause(s, el.dataset.id));
      return;
    }
    if (act === "neg-deal-tab") {
      const res = Engine.setNegotiationField(s, "dealTab", el.dataset.tab);
      if (res && res.ok) {
        GameStorage.save(s);
        render();
      } else if (res && res.message) {
        showToast(res.message, "bad");
      }
      return;
    }
    if (act === "neg-suspend") {
      runAction(() => Engine.suspendNegotiation(s));
      return;
    }
    if (act === "neg-resume") {
      runAction(() => Engine.resumeNegotiation(s, el.dataset.key), {
        silent: true,
      });
      return;
    }
    if (act === "neg-abandon") {
      runAction(() => Engine.abandonParkedNegotiation(s, el.dataset.key));
      return;
    }
    if (act === "listing-resume") {
      runAction(() => Engine.resumeListing(s, el.dataset.id), { silent: true });
      return;
    }
    if (act === "neg-loan-tier") {
      editNegotiation("loanTier", el.dataset.tier);
      return;
    }
    if (act === "neg-clause-tier") {
      editNegotiation("releaseClauseTier", el.dataset.tier);
      return;
    }
    if (act === "neg-pay-structure") {
      const res = Engine.setNegotiationField(s, "payStructure", el.dataset.tier, true);
      if (res.ok) {
        GameStorage.save(s);
        render();
      } else {
        showToast(res.message || "无法切换薪酬结构");
      }
      return;
    }
    if (act === "sell-retry-subsidy") {
      runAction(() =>
        Engine.startListing(s, el.dataset.id, {
          askingTier: "clearance",
          wageSubsidyPct: 50,
        }),
      );
      return;
    }
    if (act === "neg-accept-counter") {
      runAction(() => Engine.acceptCounterOffer(s));
      return;
    }
    if (act === "neg-last-call") {
      runAction(() =>
        Engine.resolveLastCall(
          s,
          el.dataset.choice as "match" | "hold" | "walk",
        ),
      );
      return;
    }
    if (act === "sell-counter-open") {
      runAction(() => Engine.startSellCounter(s, el.dataset.id));
      return;
    }
    if (act === "sell-counter-step") {
      const fld = el.dataset.field;
      const cur = s.listing?.counter?.[fld] || 0;
      const r = Engine.setSellCounterField(
        s,
        fld,
        cur + Number(el.dataset.delta),
      );
      if (r && r.ok) {
        syncSellCounterDOM(root);
        GameStorage.save(s);
      } else if (r && r.message) {
        showToast(r.message, "bad");
      }
      return;
    }
    if (act === "sell-counter-submit") {
      runAction(() => Engine.submitSellCounter(s));
      return;
    }
    if (act === "sell-counter-accept") {
      runAction(() => Engine.acceptSellCounter(s));
      return;
    }
    if (act === "sell-counter-cancel") {
      runAction(() => Engine.cancelSellCounter(s), { silent: true });
      return;
    }
    if (act === "sell-bidding-war") {
      runAction(() => Engine.triggerBiddingWar(s));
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
      editNegotiation(fld, curVal + Number(el.dataset.delta));
      return;
    }
    if (act === "neg-toggle") {
      editNegotiation(el.dataset.field, !s.negotiation[el.dataset.field]);
      return;
    }
    if (act === "neg-role") {
      editNegotiation("role", el.dataset.role);
      return;
    }
    if (act === "neg-installment") {
      runAction(
        () =>
          Engine.setNegotiationField(
            s,
            "installmentYears",
            Number(el.dataset.years),
            true,
          ),
        { silent: true },
      );
      return;
    }
    if (act === "neg-pressure") {
      runAction(() => followBidPressure(s, el.dataset.id));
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
    if (
      act === "clause" ||
      act === "incoming" ||
      act === "force-medical" ||
      act === "exercise"
    ) {
      runAction(() => {
        if (act === "clause")
          return Engine.transferClauses(s, el.dataset.field);
        if (act === "incoming") return Engine.signIncoming(s, el.dataset.mode);
        if (act === "force-medical") return Engine.forceMedical(s);
        const loan = s.squad.find(
          (p) => p.player_id === el.dataset.id,
        )?.incoming;
        if (loan?.mode !== "option")
          return { ok: false, message: "该买断选项已失效" };
        loan.exercise = !loan.exercise;
        return { ok: true };
      });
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
    if (act === "sell-refuse") {
      runAction(() => Engine.refuseBid(s, el.dataset.id));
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
    if (act === "ap-investigate") {
      runAction(() => Engine.apInvestigate(s, el.dataset.scope as any));
      return;
    }
    if (act === "ap-scout-coach-dirt") {
      runAction(() => Engine.apScoutCoachDirt(s));
      return;
    }
    if (act === "ap-cleanse-dirt") {
      runAction(() => Engine.apCleanseOwnDirt(s, el.dataset.id));
      return;
    }
    if (act === "ap-lobby-seat") {
      runAction(() => Engine.apLobbySeat(s, el.dataset.seat as any));
      return;
    }
    if (act === "resolve-sabotage") {
      runAction(() =>
        Engine.resolveSabotage(
          s,
          el.dataset.mode as "card" | "board" | "media",
          el.dataset.card,
        ),
      );
      return;
    }
    if (act === "goto-proposals") {
      App.tab = "transfer";
      App.transferSub = "market";
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "leverage-discard") {
      runAction(() => Engine.discardLeverage(s, el.dataset.id));
      return;
    }
    if (act === "leverage-coach") {
      runAction(() => Engine.apLeverageCoach(s, el.dataset.id));
      return;
    }
    if (act === "counter-debt") {
      runAction(() => Engine.counterDebtWithDirt(s, el.dataset.id));
      return;
    }
    if (act === "open-desk") {
      App.modal = null;
      App.desk = el.dataset.page || "home";
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "resolve-event-leverage") {
      runAction(() =>
        Engine.resolveEventWithLeverage(s, el.dataset.uid, el.dataset.card),
      );
      return;
    }
    if (act === "deadline-leverage") {
      runAction(() =>
        Engine.playLeverageOnDeadline(s, el.dataset.line, el.dataset.card),
      );
      return;
    }
    if (act === "start-impeach") {
      const r = runAction(() => Engine.startImpeachHearing(s));
      if (r && r.ok) {
        App.modal = "hearing";
        render();
      }
      return;
    }
    if (act === "open-hearing") {
      if (s.director?.hearing) {
        App.modal = "hearing";
        render();
      }
      return;
    }
    if (act === "hearing-choice") {
      runAction(() => Engine.submitHearingChoice(s, el.dataset.id));
      return;
    }
    if (act === "hearing-sack-coach") {
      runAction(() => Engine.hearingSackCoachFree(s));
      return;
    }
    if (act === "proposal-act") {
      const r = runAction(() =>
        Engine.actOnProposal(
          s,
          el.dataset.id,
          el.dataset.kind as "approve" | "reject" | "investigate",
        ),
      );
      if (r && r.ok && r.opened === "listing") {
        App.tab = "transfer";
        App.transferSub = "listed";
        render();
      }
      return;
    }
    if (act === "toggle-delegation") {
      const k = el.dataset.key as "roster" | "operations" | "medical";
      const cur = Engine.ensureDelegation(s)[k];
      runAction(() => Engine.setDelegation(s, k, !cur));
      return;
    }
    if (act === "envoy-rally") {
      runAction(() => Engine.apRallyCoachVsEnvoy(s));
      return;
    }
    if (act === "envoy-expose") {
      runAction(() =>
        Engine.apExposeBoardEnvoy(s, el.dataset.mode as "dirt" | "audit"),
      );
      return;
    }
    if (act === "agent-ultimatum") {
      runAction(() =>
        Engine.resolveAgentUltimatum(
          s,
          el.dataset.mode as "pay" | "dirt" | "defy",
        ),
      );
      return;
    }
    if (act === "agent-package") {
      App.pendingPackageAgency = Number(el.dataset.id);
      App.modal = "agent-package";
      render();
      return;
    }
    if (act === "confirm-agent-package") {
      App.modal = null;
      runAction(() => Engine.acceptAgentPackage(s, Number(el.dataset.id)));
      return;
    }
    if (act === "dismiss-guide") {
      App.hideGuide = true;
      render();
      return;
    }
    if (act === "transfer-bet") {
      runAction(() =>
        Engine.placeTransferBet(
          s,
          el.dataset.id,
          el.dataset.mode as "impact" | "growth",
        ),
      );
      return;
    }
    if (act === "fake-bid-rival") {
      runAction(() => Engine.apFakeBidRival(s, el.dataset.id));
      return;
    }
    if (act === "media-tap-up") {
      runAction(() => Engine.apMediaTapUp(s, el.dataset.id));
      return;
    }
    if (act === "hire-informant") {
      runAction(() => Engine.hireInformant(s));
      return;
    }
    if (act === "select-directive") {
      const id = el.dataset.id as any;
      const cur = Engine.activeDirectiveForNext(s);
      const nextId = cur && cur.id === id ? null : id;
      runAction(() => Engine.selectMatchDirective(s, nextId));
      return;
    }
    if (act === "ftue-go") {
      App.modal = null;
      const t = el.dataset.tab || "inbox";
      const sub = el.dataset.sub;
      if (t === "staff") {
        App.tab = "more";
        App.moreSub = "board";
        App.boardSub = "governance";
      } else if (t === "club") {
        App.tab = sub === "hr" ? "academy" : "ops";
        if (sub === "hr") App.academySub = "camp";
      } else if (t === "finance") {
        App.tab = "more";
        App.moreSub = sub === "table" ? "standings" : sub === "settings" ? "settings" : "finance";
      } else {
        App.tab = t;
        if (t === "ops" && sub) App.opsSub = sub;
        if (t === "academy" && sub) App.academySub = sub;
        if (t === "transfer" && sub) App.transferSub = sub;
        if (t === "more" && sub) App.moreSub = sub;
      }
      App.resetScroll = true;
      render();
      return;
    }
    if (act === "ftue-dismiss") {
      App.hideGuide = true;
      runAction(() => Engine.dismissFtue(s));
      return;
    }
    if (act === "perk-unlock") {
      runAction(() => Engine.unlockDirectorPerk(s, el.dataset.id));
      return;
    }
    if (act === "set-philosophy") {
      runAction(() => Engine.setClubPhilosophy(s, el.dataset.id as any));
      return;
    }
    if (act === "set-budget-focus") {
      const plan = Engine.ensureSeasonPlan(s);
      plan.budgetFocus = el.dataset.id || "balanced";
      GameStorage.save(s);
      render();
      return;
    }
    if (act === "confirm-season-plan") {
      const plan = Engine.ensureSeasonPlan(s);
      runAction(() =>
        Engine.confirmSeasonPlan(s, {
          philosophyId: plan.philosophyId,
          budgetFocus: plan.budgetFocus,
        }),
      );
      return;
    }
    if (act === "ops-facility") {
      App.modal = null;
      runAction(() => Engine.startFacility(s, el.dataset.key as any));
      return;
    }
    if (act === "sporting-priority") {
      const result = runAction(() => Engine.setSportingPriority(s, el.dataset.value as SportingPriority));
      if (result.ok) void polishAction(s, App.aiConfig, "coach");
      return;
    }
    if (act === "ticket-apply" || act === "ticket-float") {
      const draft = ticketDraft(s);
      const result = runAction(() => act === "ticket-apply"
        ? Engine.applyTicketPrices(s, draft) : Engine.floatTicketPrices(s, draft));
      if (result.ok && act === "ticket-float") void polishAction(s, App.aiConfig, "ticket", draft);
      return;
    }
    if (act === "ticket-preset") {
      const draft = ticketDraft(s);
      const preset = ticketPreset(Number(el.dataset.index), clubOperations(s).ticketPolicy);
      Object.assign(draft, preset);
      render();
      return;
    }
    if (act === "ops-ticket") {
      priceDrafts.delete(clubOperations(s));
      runAction(() => Engine.selectTicket(s, Number(el.dataset.index)));
      return;
    }
    if (act === "ops-market") {
      runAction(() => Engine.investMarket(s, Number(el.dataset.index)));
      return;
    }
    if (act === "squad-auto-reg") {
      runAction(() => {
        const keys = Engine.proposedRoster(s.squad, s.clubId, s.league).map(
          worldPersonKey,
        );
        return Engine.submitRoster(s, keys);
      });
      return;
    }
    if (act === "poster-open") {
      App.posterMomentId = el.dataset.id || "";
      App.modal = "poster";
      render();
      return;
    }
    if (act === "poster-export") {
      const res = Engine.exportHighlightPoster(s, el.dataset.id || App.posterMomentId);
      showToast(res.message || "已导出海报", res.ok ? "good" : "bad");
      return;
    }
    if (act === "neg-preset") {
      const res = Engine.applyNegPreset(s, el.dataset.preset as any);
      if (res.ok) {
        GameStorage.save(s);
        render();
        showToast(res.message, "good");
      } else {
        showToast(res.message, "bad");
      }
      return;
    }
    if (act === "press-answer") {
      runAction(() => Engine.answerPressConference(s, el.dataset.id));
      return;
    }
    if (act === "press-collapse") {
      delete Engine.ensureV40(s).lastPressResult;
      render();
      return;
    }
    if (act === "press-dismiss") {
      runAction(() => Engine.dismissPressConference(s));
      return;
    }
    if (act === "ap-set-trap") {
      runAction(() => Engine.apSetCounterTrap(s, el.dataset.domain as any));
      return;
    }
    if (act === "pact-truce") {
      runAction(() => Engine.pactTruceWithCoach(s));
      return;
    }
    if (act === "leverage-favor-seat") {
      runAction(() => Engine.playFavorForSeat(s, el.dataset.id));
      return;
    }
    if (act === "faction-court") {
      runAction(() => Engine.apCourtFaction(s, el.dataset.name as any));
      return;
    }
    if (act === "faction-split") {
      runAction(() => Engine.apSplitTrustee(s));
      return;
    }
  });

  root.addEventListener("mousedown", (ev) => {
    const tgt = ev.target as Element | null;
    if (tgt && tgt.classList && tgt.classList.contains("picker-backdrop")) {
      closeSelectPicker();
      return;
    }
    if (tgt && tgt.classList && tgt.classList.contains("modal-backdrop")) {
      if (
        App.modal &&
        (!App.state || (!App.state.negotiation && !App.state.gameOver))
      ) {
        App.modal = null;
        render();
      }
    }
  });

  root.addEventListener("dblclick", (ev) => {
    const el = (ev.target as HTMLElement).closest(
      "[data-act='select-giant'],[data-act='select-club']",
    ) as HTMLElement | null;
    if (!el || App.screen !== "lobby") return;
    const id = el.dataset.id;
    if (!id || !CLUB_BY_ID[id]) return;
    App.selectedClubId = id;
    enterNewCareer(Engine.newGame(id));
  });

  // 点击派遣和键盘回车共用一次提交，筛选变化不重绘页面或移动输入光标。
  root.addEventListener("submit", (ev) => {
    const form = ev.target as HTMLFormElement;
    if (!form.matches(".senior-form")) return;
    ev.preventDefault();
    const s = App.state;
    const query = syncSeniorForm(s, form);
    if (query) {
      App.seniorOpen = false;
      runAction(() => Engine.seniorSearch(s, query));
    }
  });

  root.addEventListener("input", (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el && el.id === "picker-search-input" && activePickerSelect) {
      activePickerQuery = el.value;
      const list = root.querySelector<HTMLElement>("#picker-list");
      if (list)
        list.innerHTML = renderPickerOptionsHtml(
          activePickerSelect,
          activePickerQuery,
        );
      return;
    }
    if (el?.form?.matches(".senior-form")) {
      syncSeniorForm(App.state, el.form);
      return;
    }
    if (el.dataset.ticket || el.hasAttribute("data-ticket-override")) {
      // 拖动中只更新数字和试算区域，保留滑块的指针捕获。
      const plan = el.closest<HTMLElement>(".ticket-plan");
      const draft = ticketDraft(App.state);
      if (el.dataset.ticket) {
        const key = el.dataset.ticket;
        const percent = key === "seasonQuotaPct";
        draft[key] = Number(el.value) / (percent ? 100 : 1);
        el.closest("label").querySelector("output").textContent =
          percent ? el.value + "%" : "€" + el.value;
      } else {
        const override = plan.querySelector<HTMLInputElement>('[data-ticket="nextOverridePrice"]');
        override.disabled = !el.checked;
        draft.nextOverridePrice = el.checked ? Number(override.value) : null;
      }
      plan.querySelector("[data-ticket-preview]").innerHTML = ticketProjection(App.state, draft);
      return;
    }
    if (el.id === "world-player-search" || el.type === "number" && el.dataset.search) {
      const key = el.dataset.search || "keyword";
      App.worldSearch[key] = key === "keyword" ? el.value : Math.max(0, Number(el.value));
      refreshWorldHits();
      return;
    }
    if (el && el.id === "lobby-search") {
      App.lobbySearch = el.value;
      syncLobbySearchDOM(root);
      return;
    }
    if (
      el &&
      el.dataset &&
      el.dataset.act === "sell-counter-range" &&
      App.state &&
      App.state.listing?.counter
    ) {
      Engine.setSellCounterField(App.state, el.dataset.field, Number(el.value));
      syncSellCounterDOM(root, el);
      return;
    }
    if (
      el &&
      el.dataset &&
      el.dataset.act === "neg-range" &&
      App.state &&
      App.state.negotiation
    ) {
      const fld = el.dataset.field;
      const preview = {
        ...App.state.negotiation,
        [fld]: Number(el.value),
      };
      if (fld === "fixedFee") delete preview.baseCashFee;
      syncNegotiationDOM(root, preview, el);
    }
  });

  root.addEventListener("change", async (ev) => {
    const el = ev.target as HTMLInputElement;
    if (el && el.tagName === "SELECT") {
      syncSelectTrigger(el as unknown as HTMLSelectElement);
      if (el.id === "memory-topic" || el.id === "club-memory-topic") {
        void careerClick(App.state, el.id.slice(0, -"-topic".length), 0);
        return;
      }
      if (el.form?.matches(".senior-form")) {
        syncSeniorForm(App.state, el.form);
        return;
      }
    }
    if (el.id === "setup-mode") {
      openingForm.mode = el.value as CareerMode;
      const id = openingForm.clubId;
      // 待业先申请职位，其余模式只沿用符合条件的球队。
      const clear =
        openingForm.mode === "unemployed" ||
        careerEligibility(openingForm.mode, id);
      selectOpeningClub(clear ? "" : id);
      render();
      return;
    }
    if (el.id === "setup-club") {
      selectOpeningClub(el.value);
      render();
      return;
    }
    if (el.id === "promise-player") talkRequest++;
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
          document.getElementById("save-error").textContent =
            "读取文件失败：" + e.message;
        return;
      }
      if (el.isConnected) importSave(raw);
      return;
    }
    if (el && el.id === "ap-player-select") {
      App.talkPlayerId = el.value;
      return;
    }
    if (el && el.dataset && el.dataset.act === "senior-input" && el.name) {
      App.seniorDraft[el.name] = el.value;
      App.seniorOpen = true;
      if (el.tagName === "SELECT") render();
      return;
    }
    if (
      el &&
      el.dataset &&
      el.dataset.act === "neg-swap" &&
      App.state &&
      App.state.negotiation
    ) {
      editNegotiation("swapPlayerId", el.value);
      return;
    }
    if (el.tagName === "SELECT" && el.dataset.search) {
      App.worldSearch[el.dataset.search] = el.value;
      refreshWorldHits();
      return;
    }
    if (
      el &&
      el.dataset &&
      el.dataset.act === "sell-counter-range" &&
      App.state &&
      App.state.listing?.counter
    ) {
      Engine.setSellCounterField(App.state, el.dataset.field, Number(el.value));
      syncSellCounterDOM(root);
      GameStorage.save(App.state);
      return;
    }
    if (
      el &&
      el.dataset &&
      el.dataset.act === "neg-range" &&
      App.state &&
      App.state.negotiation
    ) {
      editNegotiation(el.dataset.field, Number(el.value));
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && activePickerSelect) {
      closeSelectPicker();
      return;
    }
    if (
      ev.key === "Escape" &&
      App.screen === "game" &&
      !App.desk &&
      App.state?.negotiation &&
      !App.state.gameOver &&
      !footballWorld(App.state).unemployed
    ) {
      runAction(() => Engine.suspendNegotiation(App.state));
      return;
    }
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
  // 只在前台计时，不用每秒重新构建表单。
  const tick = () => {
    syncDeadlineClock();
    const b = clockBoard;
    if (!b) return;
    const s = App.state;
    const now = Date.now();
    const ms = Math.max(0, now - previous) * 0.25;
    previous = now;
    if (ms <= 0) return;
    const before = Math.ceil(b.hoursLeft * 60);
    const openBefore = b.lines.filter((l) => l.status === "open").length;
    Engine.elapsedDeadline(s, ms);
    const left = Math.ceil(b.hoursLeft * 60);
    document
      .querySelectorAll("#deal-clock, [data-deal-clock]")
      .forEach((label) => {
        label.textContent = left + " 分钟";
      });
    if (left !== before && left % 10 === 0) GameStorage.save(s);
    // 到达末小时或战线到期时刷新可用按钮，避免停留在之前的禁用状态。
    if (
      !left ||
      (before > 60 && left <= 60) ||
      (before >= 120 && left < 120) ||
      (before >= 60 && left < 60) ||
      (before >= 30 && left < 30) ||
      b.lines.filter((l) => l.status === "open").length !== openBefore
    )
      render();
  };
  // 刷新、返回或关闭页面时，保存最近一分钟和已锁定的中场选择。
  window.addEventListener("pagehide", () => {
    if (App.state?.liveMatch) GameStorage.save(App.state);
  });
  document.addEventListener("visibilitychange", () => {
    syncDeadlineClock();
    if (document.hidden && (App.state?.liveMatch || App.state?.deadlineBoard))
      GameStorage.save(App.state);
  });
  document.addEventListener("click", tick, true);
  document.addEventListener("change", tick, true);
  setInterval(tick, 1000);
  bootStorage().then(
    () => {
      bindEvents();
      render();
    },
    (e) => {
      bindEvents();
      render();
      showToast("未能恢复存档 · " + e.message, "bad");
    },
  );
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", boot);
  else boot();
}

function activateCareer(state) {
  activeCareer = state;
  careers.set(state.world.id, state);
  invalidateAI();
  Object.assign(App, {
    state,
    desk: "",
    screen: "game",
    tab: "inbox",
    transferSub: "pitch",
    opsSub: "infra",
    academySub: "camp",
    moreSub: "",
    boardSub: "relations",
    sheetPlayerId: "",
    sheetFacilityKey: "",
    modal: null,
    apSub: null,
    seniorDraft: {
      position: "",
      tactic: "",
      league: "",
      minAge: "",
      maxAge: "",
      fee: "",
      wage: "",
      willingOnly: true,
    },
    seniorOpen: false,
    resetScroll: true,
    aiBusy: false,
  });
  render();
  if (!state.liveMatch) {
    void forecastPrices(state, App.aiConfig);
    void forecastGrowth(state, App.aiConfig);
  }
}
