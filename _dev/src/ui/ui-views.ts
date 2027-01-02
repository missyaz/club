/* ============================================================
 * 足球总监模拟器 · 选队、顶栏、AP 面板、T12 审计与收件箱视图（自 ui.ts 拆出）
 * ============================================================ */
/* ============================================================
 * Screen 01：选队开局页（顶部 20 豪门速选 + 两步式 9 大联赛选队）
 * ============================================================ */
function lobbyLeagueClubs(league: string | null, searchQuery?: string) {
  if (!league || !LEAGUES.includes(league)) return [];
  const q = String(searchQuery || "")
    .trim()
    .toLowerCase();
  return CLUBS_DB.clubs
    .filter((c) => {
      if (c.league !== league) return false;
      if (!q) return true;
      return (
        c.display_name.toLowerCase().includes(q) ||
        (c.archetype_hint || "").toLowerCase().includes(q)
      );
    })
    .slice()
    .sort(
      (a, b) =>
        (Number(b.reputation) || 0) - (Number(a.reputation) || 0) ||
        a.display_name.localeCompare(b.display_name),
    );
}

function renderLobbyClubCardsHtml(
  clubs: DbClubRecord[],
  selectedClubId: string,
  searchQuery?: string,
) {
  if (!clubs.length) {
    return `<p class="card-desc" style="padding:16px 6px;text-align:center;">未在当前联赛中找到匹配「${esc(searchQuery || "")}」的俱乐部。</p>`;
  }
  return clubs
    .map((c) => {
      const arch = Engine.ownerArchetype(c.club_id);
      const active = c.club_id === selectedClubId;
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
            ${renderClubCrest(c.club_id, "sm", c.display_name)}
            ${esc(c.display_name)}
          </span>
          <span class="tag ${diffCls}">${esc(c.difficulty)}</span>
        </div>
        <p class="club-hint"><span class="tag ${arch.tagCls}">${esc(arch.name)}</span> ${esc(arch.ruleSummary)}</p>
        <div class="club-stats mono">
          <div>目标<strong>${esc(shortGoal(c.board.goal_label))}</strong></div>
          <div>预算<strong>€${c.finance.transfer_budget_m}M</strong></div>
          <div>FFP<strong>+€${c.finance.ffp_margin_m}M</strong></div>
        </div>
      </button>`;
    })
    .join("");
}

function renderLobbyClubsStageHtml(
  league: string | null,
  selectedClubId: string,
  searchQuery?: string,
) {
  if (!league || !LEAGUES.includes(league)) {
    return `
      <div class="lobby-step-placeholder">
        <strong>请先在上方选择一个联赛</strong>
        <span>选择联赛后将展开该联赛全部真实俱乐部；也可直接点选顶部 20 豪门速选执教</span>
      </div>`;
  }
  const clubs = lobbyLeagueClubs(league, searchQuery);
  const totalInLeague = CLUBS_DB.clubs.filter(
    (c) => c.league === league,
  ).length;
  const q = String(searchQuery || "").trim();
  const countLabel = q
    ? `命中 ${clubs.length} / ${totalInLeague} 队`
    : `${totalInLeague} 支球队`;
  return `
    <div class="lobby-clubs-bar">
      <span class="lobby-section-title">
        <span class="lobby-step-badge">2</span>
        ${esc(league)}俱乐部
        <span id="lobby-clubs-count" class="lobby-section-sub mono">（${countLabel}）</span>
      </span>
      <input id="lobby-search" class="lobby-search" type="search" placeholder="在${esc(league)}内筛选球队..." value="${esc(searchQuery || "")}" autocomplete="off" />
    </div>
    <div id="lobby-club-grid" class="club-grid">${renderLobbyClubCardsHtml(clubs, selectedClubId, searchQuery)}</div>`;
}

function renderLobbyCtaInner(selectedClub: DbClubRecord) {
  if (!selectedClub) return "请选择要执教的俱乐部";
  return `${renderClubCrest(selectedClub.club_id, "xs", selectedClub.display_name)} 签约上任 · 接手 ${esc(selectedClub.display_name)}（${esc(selectedClub.league)}） ${icon("arrowRight", "ico-sm")}`;
}

function renderLobby() {
  const saved = GameStorage.load();
  const activeLeague =
    App.lobbyLeague && LEAGUES.includes(App.lobbyLeague)
      ? App.lobbyLeague
      : null;
  const selectedClub = CLUB_BY_ID[App.selectedClubId];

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

  const isScenarioMode = App.lobbyMode === "scenario";
  const selectedScenario =
    Engine.scenarioDef(App.selectedScenarioId) || Engine.SCENARIOS[0];
  const modeStrip = `
    <div class="filter-strip">
      <button class="f-pill ${!isScenarioMode ? "active" : ""}" data-act="lobby-mode" data-mode="career">自由生涯（${CLUBS_DB.clubs.length} 队）</button>
      <button class="f-pill ${isScenarioMode ? "active" : ""}" data-act="lobby-mode" data-mode="scenario">剧本挑战（${Engine.SCENARIOS.length} 个）</button>
      <button class="f-pill" data-act="open-career">生涯设置</button>
    </div>`;

  // 上方：20 支豪门快速选择区
  const giantClubs = FEATURED_GIANT_IDS.map((id) => CLUB_BY_ID[id]).filter(
    Boolean,
  );
  const giantsHtml = `
    <section class="lobby-section">
      <div class="lobby-section-head">
        <span class="lobby-section-title">豪门速选 · TOP ${giantClubs.length}</span>
        <span class="lobby-section-sub">选队后点「签约上任」<span class="giant-shortcut"> · 双击直接执教</span></span>
      </div>
      <div class="giants-grid">
        ${giantClubs
          .map((c) => {
            const active = c.club_id === App.selectedClubId;
            return `
          <button class="giant-tile ${active ? "active" : ""}" data-act="select-giant" data-id="${c.club_id}" title="${esc(c.display_name)}（${esc(c.league)} · 预算 €${c.finance.transfer_budget_m}M）">
            ${renderClubCrest(c.club_id, "sm", c.display_name)}
            <span class="giant-name">${esc(c.display_name)}</span>
            <span class="giant-lg">${esc(c.league)}</span>
          </button>`;
          })
          .join("")}
      </div>
    </section>`;

  // 下方：第一步选联赛（无「全部」），第二步选球队
  const leagueCounts: Record<string, number> = {};
  for (const c of CLUBS_DB.clubs) {
    leagueCounts[c.league] = (leagueCounts[c.league] || 0) + 1;
  }
  const leagueButtons = LEAGUES.map((lg) => {
    const cnt = leagueCounts[lg] || 0;
    const isActive = activeLeague === lg;
    return `
      <button class="league-btn ${isActive ? "active" : ""}" data-act="lobby-league" data-league="${esc(lg)}">
        <span class="league-btn-name">${esc(lg)}</span>
        <span class="league-btn-cnt mono">${cnt} 队</span>
      </button>`;
  }).join("");

  const leagueBrowserHtml = `
    <section class="lobby-section">
      <div class="lobby-section-head">
        <span class="lobby-section-title"><span class="lobby-step-badge">1</span>选择联赛</span>
        <span class="lobby-section-sub">${activeLeague ? `当前已选：${esc(activeLeague)}` : "请先选择联赛以展开球队"}</span>
      </div>
      <div id="lobby-league-grid" class="league-grid">${leagueButtons}</div>
      <div id="lobby-clubs-stage" class="lobby-clubs-stage ${activeLeague ? "has-league" : ""}">
        ${renderLobbyClubsStageHtml(activeLeague, App.selectedClubId, App.lobbySearch)}
      </div>
    </section>`;

  const scenarioCards = Engine.SCENARIOS.map((sc) => {
    const c = CLUB_BY_ID[sc.clubId];
    const arch = Engine.OWNER_ARCHETYPES[sc.ownerArchetype];
    const active = sc.id === selectedScenario.id;
    return `
      <button class="club-card ${active ? "active" : ""}" data-act="select-scenario" data-id="${sc.id}">
        <div class="club-row">
          <span class="club-card-name">
            ${renderClubCrest(sc.clubId, "sm", c ? c.display_name : "")}
            ${esc(sc.title)}
          </span>
          <span class="tag amber">${sc.seasonsLimit} 季 · ${esc(sc.difficulty)}</span>
        </div>
        <p class="club-hint">${esc(sc.summary)}</p>
        <p class="club-hint"><span class="tag ${arch.tagCls}">${esc(arch.name)}</span> ${esc(c ? c.display_name : "")} · 董事会前${sc.targetRank} · 通关要求 ${esc(sc.goalLabel)}</p>
      </button>`;
  }).join("");

  const careerQuickCards = !isScenarioMode
    ? `<div class="lobby-modes-row">
        ${CAREER_MODES.filter((m) => m.id !== "free")
          .map(
            (m) => `<button type="button" class="lobby-mode-chip" data-act="lobby-career-mode" data-mode="${m.id}" title="${esc(m.description)}">
              <strong>${esc(m.name)}</strong>
              <span>${esc(m.description)}</span>
            </button>`,
          )
          .join("")}
      </div>`
    : "";

  const scenarioSpotlight = !isScenarioMode
    ? `${careerQuickCards}`
    : "";

  return `
    <header class="p-header">
      <div class="p-header-top">
        <div class="club-title"><span class="club-title-text">足球总监模拟器</span></div>
        <div class="header-right">
          <span class="power-badge">${LEAGUES.length} 联赛 · ${CLUBS_DB.clubs.length} 队</span>
          <button class="icon-btn" data-act="open-modal" data-modal="settings" aria-label="系统设置">${icon("settings")}</button>
        </div>
      </div>
      <p class="header-sub">俱乐部模拟经营 × 理性建队 · ${CLUBS_DB.clubs.length} 家真实俱乐部 · 纯离线可玩</p>
    </header>
    <div class="workspace-wrap">
      <main class="workspace scroll-thin" id="workspace">
        ${!hasPersistentStorage() ? '<p class="card-desc">' + esc(sessionReason) + "</p>" : ""}${savedBtn}
        ${modeStrip}
        ${scenarioSpotlight}
        ${isScenarioMode ? `<div class="club-grid">${scenarioCards}</div>` : `${giantsHtml}${leagueBrowserHtml}`}
      </main>
    </div>
    <div class="p-cta">
      ${
        isScenarioMode
          ? `<button class="cta-btn" data-act="start-scenario" data-id="${selectedScenario.id}">开启剧本 · ${esc(selectedScenario.title)} ${icon("arrowRight", "ico-sm")}</button>`
          : `<button id="lobby-cta-btn" class="cta-btn" data-act="start-club" data-id="${App.selectedClubId}" ${selectedClub ? "" : "disabled"}>${renderLobbyCtaInner(selectedClub)}</button>`
      }
    </div>`;
}

/* ============================================================
 * 各主标签页 Header（严格区分深森绿 Header 与浅色暖白 Header）
 * ============================================================ */
function renderHeaderAlerts(s) {
  const alerts: { tone: "" | "warn"; html: string }[] = [];
  const curHearing = Engine.activeHearing(s);
  if (curHearing) {
    const hLabel =
      curHearing.mode === "impeach"
        ? "紧急弹劾听证"
        : curHearing.mode === "crisis"
          ? "董事会危机质询"
          : "年度闭门听证";
    alerts.push({
      tone: "",
      html: `<div class="alert-main">${icon("shield", "ico-sm")}<strong>${esc(hLabel)}</strong><span class="mono">R${curHearing.roundIndex + 1}/3 · ${curHearing.verdict}/${curHearing.threshold}</span></div><button class="mini-btn warn" data-act="open-hearing">进入听证</button>`,
    });
  }
  if (Engine.emergencySackUnlocked(s)) {
    alerts.push({
      tone: "",
      html: `<div class="alert-main">${icon("alert", "ico-sm")}<strong>触换帅线</strong><span class="mono">第${s.rank}名 / 线${s.board.sack_trigger_rank}</span></div><button class="mini-btn danger" data-act="open-modal" data-modal="sack">换帅决策</button>`,
    });
  }
  if (
    Engine.powerStage(s) === 3 &&
    s.domino &&
    s.domino.active &&
    !s.gameOver
  ) {
    const left = Math.max(1, 3 - (s.domino.ticks || 0));
    alerts.push({
      tone: "",
      html: `<div class="alert-main">${icon("alert", "ico-sm")}<strong>主帅全面夺权</strong><span class="mono">剩 ${left} 轮反扑</span></div><button class="mini-btn warn" data-act="goto-tab" data-tab="staff">去反制</button>`,
    });
  }
  if (!s.coach && !s.gameOver) {
    alerts.push({
      tone: "warn",
      html: `<div class="alert-main">${icon("users", "ico-sm")}<strong>主帅空缺</strong><span>待任命新帅或过渡</span></div><button class="mini-btn warn" data-act="open-modal" data-modal="hire">选帅</button>`,
    });
  }
  if (
    s.espionage &&
    !s.gameOver &&
    (s.espionage.caughtRole || s.espionage.leakActive)
  ) {
    alerts.push({
      tone: "warn",
      html: `<div class="alert-main">${icon("alert", "ico-sm")}
        <strong>${s.espionage.caughtRole ? "已锁定内鬼待处置" : s.espionage.canary ? "金丝雀钓鱼中" : "疑似内部泄密"}</strong>
        </div><button class="mini-btn warn" data-act="goto-tab" data-tab="staff" data-focus="espionage">${s.espionage.canary ? "查看进度" : "去处理"}</button>`,
    });
  }
  const del = Engine.ensureDelegation(s);
  if (!del.medical && !s.gameOver && Array.isArray(s.squad)) {
    const untreated = s.squad.filter((p) => p.injuredRounds > 0 && !p.treatment);
    if (untreated.length) {
      alerts.push({
        tone: "warn",
        html: `<div class="alert-main">${icon("medical", "ico-sm")}<strong>${untreated.length} 伤员待治</strong></div><button class="mini-btn warn" data-act="open-desk" data-page="health">去安排</button>`,
      });
    }
  }
  if (
    !del.roster &&
    !s.gameOver &&
    !s.scenario &&
    [1, 2, 3, 4, 8].includes(s.round) &&
    s.director?.registration?.season !== s.season
  ) {
    alerts.push({
      tone: "warn",
      html: `<div class="alert-main">${icon("users", "ico-sm")}<strong>大名单未手工提交</strong></div><button class="mini-btn warn" data-act="open-desk" data-page="health:roster">去提交</button>`,
    });
  }
  if (!alerts.length) return "";
  const extraCount = alerts.length - 1;
  const shown = App.alertsOpen ? alerts : [alerts[0]];
  return shown
    .map(
      (a, idx) => `<div class="alert-banner ${a.tone}">
        ${a.html}
        ${idx === 0 && extraCount > 0 ? `<button class="mini-btn" style="padding:2px 6px;font-size:10px;" data-act="toggle-alerts">${App.alertsOpen ? "收起" : `+${extraCount}`}</button>` : ""}
      </div>`,
    )
    .join("");
}

// 办公室和各业务页共用相同的可用资金、风险阈值和声望口径。
function renderClubHeadMetrics(s): string {
  const cells = footballWorld(s).unemployed
    ? [
        ["世界进度", `S${worldSeason(s)} · T${s.round}`, "#fff"],
        ["总监声望", s.career.reputation, "#a9dcc3"],
        ["公开空缺", vacanciesNow(s).length + " 个职位", "#fff"],
      ]
    : [
        ["可用预算", `€${usableCash(s)}M`, "#a9dcc3"],
        ["FFP 余量", fmtEurSigned(s.ffpMargin), s.ffpMargin < 0 ? "#f4b4b4" : s.ffpMargin <= 12 ? "#f2d193" : "#fff"],
        ["总监声望", s.career.reputation + " · " + esc(s.league), "#fff"],
      ];
  return `<div class="office-head-metrics mono">${cells.map(([title, value, color]) =>
    `<div class="m-box"><span>${title}</span><strong style="color:${color}">${value}</strong></div>`
  ).join("")}</div>`;
}

function renderTopHeader(s) {
  // Screen 08: T12 赛季审计使用深森绿终审结算顶栏
  if (App.tab === "inbox" && s.round === 12 && s.audit) {
    const a = s.audit;
    return `
      <header class="p-header">
        <div class="p-header-top">
          <div class="club-title"><span>第 ${a.season} 赛季 · 年度经营复盘</span></div>
          <div class="header-right">
            <span class="power-badge ${a.met ? "" : "danger"}">评级 ${esc(a.grade)}</span>
            <button class="icon-btn" data-act="goto-settings" aria-label="生涯设置">${icon("settings")}</button>
          </div>
        </div>
        <p class="header-sub">${esc(clubDisplayName(s.clubId, s.clubName))} · 董事会目标与 FFP 年度财务终审</p>
      </header>`;
  }

  // 统一精简 56px 单行深森绿顶栏（对齐手机端原型：队徽+简称+回合 | AP | 体检抽屉）
  const rd = roundInfoFor(s);
  const winRange = rd.matches;
  const phaseSub = winRange ? `${winRange[0]}–${winRange[1]}轮` : rd.title;
  const crisis = isClubCrisis(s);
  return `
    <header class="p-header p-header-compact">
      <div class="p-header-top">
        <div class="club-title">
          ${renderClubCrest(s.clubId, "sm", s.clubName)}
          <div class="hud-meta">
            <span class="club-title-text">${esc(clubDisplayName(s.clubId, s.clubName))}</span>
            <span class="hud-sub mono">S${s.season} · ${rd.code} ${esc(phaseSub)}</span>
          </div>
        </div>
        <div class="header-right">
          <button type="button" class="ap-pill turn-pill mono" data-act="open-modal" data-modal="health" title="查看俱乐部健康体检">AP ${s.ap}/${s.maxAp}</button>
          <button type="button" class="hud-drawer-btn" data-act="open-modal" data-modal="health" aria-label="俱乐部体检抽屉">
            ${icon("menu")}
            ${crisis ? '<span class="warn-dot" aria-hidden="true"></span>' : ""}
          </button>
        </div>
      </div>
      ${renderClubHeadMetrics(s)}
      ${renderHeaderAlerts(s)}
    </header>`;
}

/* ============================================================
 * Screen 02 暖琥珀 AP 主动行动区（常驻可见 + 点击展开子操作）
 * ============================================================ */
// 探索费用只看已签的合作合同。候选池用尽后仍可发掘新生代。
function youthExploreCard(s) {
  const pending = Array.isArray(s.pendingScoutTrips) ? s.pendingScoutTrips : [];
  const discoveries = Array.isArray(s.director?.youthDiscoveries)
    ? s.director.youthDiscoveries.filter((d) => {
        const t = Engine.getTargetDef(s, d.targetId);
        return !!t;
      })
    : [];
  const pendingHtml = pending.length
    ? `<div class="office-callout" style="margin-bottom:8px;">
        ${icon("compass", "ico-sm")}
        <span><strong>考察在途（${pending.length} 支）：</strong>${pending
          .map((tr) => `${esc(tr.regionName)}（下回合交付 1 名新星）`)
          .join("、")}</span>
      </div>`
    : "";
  const discoveryHtml = discoveries.length
    ? `<div style="margin-top:9px;display:flex;flex-direction:column;gap:6px;">
        <div class="between" style="font-size:11.5px;">
          <strong style="color:var(--navy);">已带回的青训淘金人选（${discoveries.length}）</strong>
          <button type="button" class="mini-btn" data-act="goto-tab" data-tab="transfer" data-sub="market">去转会市场查看 →</button>
        </div>
        ${discoveries
          .map((d) => {
            const avail = Engine.isTargetAvailable(s, d.targetId);
            const t = Engine.getTargetDef(s, d.targetId);
            const signed = !!s.market?.[d.targetId]?.signed;
            const fee = t ? Engine.effectiveAskingFee(s, t) : d.fee;
            return `<div class="row-item sub">
              <div class="row-left">
                <strong>${esc(d.name)} <span class="tag emerald">${esc(d.region)}</span></strong>
                <small class="mono">${d.age}岁 · ${esc(d.position)} · 能力 ${esc(d.abilityRange)} · 潜 ${esc(d.potentialRange)} · €${fee}M</small>
              </div>
              ${
                signed
                  ? `<span class="tag emerald">已签约</span>`
                  : avail && Engine.isWindowOpen(s)
                    ? `<button type="button" class="mini-btn pri" data-act="start-buy" data-id="${esc(d.targetId)}">谈判</button>`
                    : `<span class="tag">${avail ? "待开窗" : "已离场"}</span>`
              }
            </div>`;
          })
          .join("")}
      </div>`
    : "";
  const grid = SCOUT_REGIONS.map((region) => {
    const info = scoutTripQuote(s, region);
    const price = info.partnerDiscount
      ? `<s>€${region.cost}M</s> €${info.cost}M`
      : `€${info.cost}M`;
    const status = info.block || "派遣 · 1 AP";
    return `<button type="button" class="youth-region" data-act="ap-scout" data-id="${region.id}" ${info.block ? "disabled" : ""}>
      <strong>${esc(region.name)}</strong>
      <span class="youth-price mono">${price}</span>
      <span>真实余量 ${info.remaining} 人</span>
      <b>${esc(status)}</b>
    </button>`;
  }).join("");
  return `<section class="card royal-top youth-explore">
    <div class="card-kicker"><strong class="card-title">青少年探索（淘金）</strong>
    <span>${s.world.contracts.partner ? "合作减免 €1M" : "每区 1 AP"}</span></div>
    <p>派遣球探赴海外大区挖掘 18–23 岁新星：<b>下回合自动带回并展示在下方</b>，同时上架「阵容 → 转会市场」顶部。</p>
    ${pendingHtml}
    <div class="youth-grid">${grid}</div>
    ${discoveryHtml}
  </section>`;
}

// 展示固定条件，不能从页面推断有无内鬼或是否已经排入泄密事件。
function coachContactCard(s) {
  if (!s.coach) return "";
  const locked = s.director.backup;
  const candidates = locked
    ? [
        COACH_BY_ID[locked] ??
          s.director.intention ??
          s.newgenCoaches.find((c) => c.coach_id === locked),
      ].filter(Boolean)
    : coachMarket(s).slice(0, 3);
  const cards = candidates
    .map((c) => {
      const preview = Engine.coachLineupPreview(s, c);
      const action = locked
        ? '<b class="coach-lock">已锁定意向主帅</b>'
        : `<button type="button" class="mini-btn" data-act="backup" data-id="${esc(c.coach_id)}" ${s.ap < 1 ? "disabled" : ""}>${s.ap < 1 ? "AP 不足" : "密谈锁定 · 1 AP"}</button>`;
      return `<div class="coach-option ${locked ? "is-locked" : ""}">
      <strong>${esc(c.name)}</strong>
      <span class="coach-tactic">${esc(c.tactic)} · ${esc(preview.code)}</span>
      <span>${esc(preview.label)}</span>
      <span>能力 ${c.ability} · 年薪 €${c.asking_wage_m_year}M</span>
      ${action}
    </div>`;
    })
    .join("");
  return `<details class="card violet-top coach-contact" data-fold="coach-contact">
    <summary>私下接洽自由身主帅 · ${locked ? "已锁定意向主帅" : "1 AP"}</summary>
    <div class="coach-brief">
      <strong>正式聘用后初始关系 77，常规为 62。</strong>
      <span>若有尚未查出的内鬼，密谈有 85% 概率在两回合后泄密。</span>
    </div>
    <div class="coach-grid">${cards}</div>
  </details>`;
}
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
  const scoutPartner =
    !!s.world && !!s.world.contracts && !!s.world.contracts.partner;
  if (scoutPartner) activeBuffs.push("卫星队合作：球探考察 −€1M");

  let drawer = "";
  if (App.apSub === "scout") {
    drawer = `
      <div class="ap-drawer">
        ${seniorPanel(s, "ap")}
        ${youthExploreCard(s)}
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
        <select class="ap-select" id="ap-player-select" data-picker-title="选择约谈球员">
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
        desc: `公关 Lv.${s.staff.pr.level} · 尝试削弱主帅的舆论影响`,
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
  } else if (App.apSub === "investigate") {
    const scopes = Object.entries(Engine.INVESTIGATE_META) as [string, any][];
    const openings = Engine.investigationOpenings(s);
    const rv = Engine.ensureRival(s);
    const canScoutDirt = !noAp && !!s.coach && !s.apUsesThisRound?.scout_coach_dirt;
    const canCleanse = !noAp && !!s.coach && rv.dirt.length > 0 && Engine.usableCash(s) >= 2;
    drawer = `
      <div class="ap-drawer">
        <div style="font-size:11px;color:var(--muted);margin-bottom:6px;">
          抓<strong>真实破绽窗口</strong>暗查命中更高；频繁查主帅将抬升其<strong>警觉度（当前 ${rv.heat}/100）</strong>，触发洗白毁证或先发制人反扑！
        </div>
        <div class="grid-2">
          ${scopes
            .map(([sc, meta]) => {
              const used = !!s.apUsesThisRound?.["inv_" + sc];
              const noCoach =
                (sc === "coach_kickback" || sc === "coach_affair") && !s.coach;
              const dis = noAp || used || noCoach;
              const op = openings[sc];
              const why = noAp
                ? "AP 不足"
                : used
                  ? "本回合已暗查"
                  : noCoach
                    ? "帅位空缺"
                    : op?.reason || meta.desc;
              return `<button class="ap-sub-item" ${dis ? "disabled" : ""} data-act="ap-investigate" data-scope="${sc}">
                <span class="ap-sub-head"><span>${esc(meta.label)}</span><span class="tag ${op?.open ? "emerald" : "amber"}">${op?.open ? "有破绽" : "低命中"} · -1 AP</span></span>
                <span class="ap-sub-desc">${esc(why)}</span>
              </button>`;
            })
            .join("")}
        </div>
        ${
          s.coach
            ? `<div class="grid-2" style="margin-top:6px;padding-top:6px;border-top:1px dashed var(--line);">
                <button class="ap-sub-item" ${canScoutDirt ? "" : "disabled"} data-act="ap-scout-coach-dirt">
                  <span class="ap-sub-head"><span>侦查主帅底牌</span><span class="tag royal">对手 ${rv.dirt.length} 牌 · -1 AP</span></span>
                  <span class="ap-sub-desc">${rv.dirt.length ? "揭露主帅暗中攥着的你的黑料真容" : "摸底主帅是否已收集你的失误"}</span>
                </button>
                <button class="ap-sub-item" ${canCleanse ? "" : "disabled"} data-act="ap-cleanse-dirt">
                  <span class="ap-sub-head"><span>公关灭火毁黑料</span><span class="tag amber">-1 AP · €2M</span></span>
                  <span class="ap-sub-desc">${rv.dirt.length ? "抢在听证会前销毁对手手里 1 张你的黑料" : "主帅当前未持有你的黑料"}</span>
                </button>
              </div>`
            : ""
        }
        <div style="margin-top:7px;padding-top:7px;border-top:1px dashed var(--line);">
          <div style="font-size:11px;color:var(--muted);margin-bottom:5px;"><strong>庭前游说 5 席抢票（-1 AP · 每轮 1 席 · 每席限 2 次）</strong>：提前把摇摆董事锁成铁票，对冲主帅暗中拉票！</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap;">
            ${(Object.entries(Engine.SEAT_LOBBY_META) as [string, any][])
              .map(([sid, sm]) => {
                const cnt = rv.lobbyCounts?.[sid] || 0;
                const dis = noAp || !!s.apUsesThisRound?.lobby_seat || cnt >= 2;
                return `<button class="mini-btn ${cnt >= 2 ? "" : "pri"}" ${dis ? "disabled" : ""} title="${esc(sm.desc)}" data-act="ap-lobby-seat" data-seat="${sid}">${esc(sm.name)} (${cnt}/2)</button>`;
              })
              .join("")}
          </div>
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

  // 圆点总数跟随当前存档的难度，未使用的行动点从左侧开始点亮。
  const dots = Array.from(
    { length: s.maxAp },
    (_, index) => `<i class="ap-dot${index < s.ap ? "" : " used"}"></i>`,
  ).join("");
  return `
    <div class="ap-box">
      <div class="ap-head">
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span class="ap-title">${icon("bolt", "ico-sm")} 总监主动行动（AP：<span class="mono">${s.ap}/${s.maxAp}</span>）</span>
          ${activeBuffs.map((b) => `<span class="tag royal">${esc(b)}</span>`).join("")}
        </div>
        <div class="ap-dots" aria-hidden="true">${dots}</div>
      </div>
      <div class="grid-2">
        <button class="ap-btn ${App.apSub === "investigate" ? "active" : ""}" style="grid-column:1 / -1;" data-act="ap-sub" data-sub="investigate">
          <strong>权谋暗战 · 查破绽 / 侦底牌 / 灭火 (-1 AP)</strong><span>抓破绽攒把柄 · 侦查主帅黑料 · 公关毁证</span>
        </button>
        <button class="ap-btn ${App.apSub === "scout" ? "active" : ""}" data-act="ap-sub" data-sub="scout">
          <strong>派遣球探</strong><span>一线队 / 青少年探索</span>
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

/* ---------- 去文字化工具：将长句代价自动拆为彩色数值药丸 ---------- */
function renderHintPills(hint: string): string {
  const raw = String(hint || "").trim();
  if (!raw) return "";
  const parts = raw
    .split(/[·｜|；;，,]+/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!parts.length) return "";
  return `<span class="ef-pills">${parts
    .slice(0, 5)
    .map((part) => {
      const isPowerDown = /话语权\s*[-−]/.test(part);
      const isPowerUp = /话语权\s*\+/.test(part);
      const isPos =
        isPowerDown ||
        (!isPowerUp &&
          /(\+|获|免|解禁|通过|升档|加分|反杀|无损|零代价|拉拢|稳住|销毁对手)/.test(
            part,
          ));
      const isNeg =
        isPowerUp ||
        (!isPowerDown &&
          /([-−]\s*\d|[-−]\s*€|降档|扣|违约|血债|雪藏|反噬|激怒|辞职|风险|禁)/.test(
            part,
          ));
      const cls = isPos && !isNeg ? "good" : isNeg ? "bad" : "royal";
      return `<span class="ef-pill ${cls}">${esc(part)}</span>`;
    })
    .join("")}</span>`;
}

/* ---------- 赛段备战指令条（0 AP · 推进前 4 选 1） ---------- */
function renderDirectiveBar(s): string {
  const forRound = Engine.nextMatchDirectiveRound(s);
  if (!forRound) return "";
  const cur = Engine.activeDirectiveForNext(s);
  const cash = Engine.usableCash(s);
  return `<section class="card royal-top directive-card">
    <div class="card-kicker" style="margin-bottom:5px;">
      <span>${icon("bolt", "ico-sm")} T${String(forRound).padStart(2, "0")} 赛段备战指令</span>
      <span class="tag ${cur ? "emerald" : "royal"}">${cur ? `已选：${esc(cur.short)}` : "0 AP · 4 选 1"}</span>
    </div>
    <div class="directive-grid">
      ${Engine.DIRECTIVES_CATALOG.map((d) => {
        const active = cur?.id === d.id;
        const poor = d.costM > 0 && cash + 0.001 < d.costM;
        return `<button type="button" class="directive-btn ${active ? "active" : ""}" ${poor ? "disabled" : ""} title="${esc(d.tip)}" data-act="select-directive" data-id="${d.id}">
          <span class="directive-top"><strong>${esc(d.name)}</strong>${d.costM > 0 ? `<span class="tag amber mono">€${d.costM}M</span>` : `<span class="tag emerald">免费</span>`}</span>
          <span class="ef-pill good">${esc(d.proTag)}</span>
          <span class="ef-pill ${d.id === "rotate_safe" ? "royal" : "bad"}">${esc(d.conTag)}</span>
        </button>`;
      }).join("")}
    </div>
  </section>`;
}

/* ---------- 关键节点 2 问新闻发布会卡片（0 AP） ---------- */
function renderPressCard(s): string {
  const { press: pc, lastPressResult: result } = Engine.ensureV40(s);
  if (!pc?.active) {
    if (result?.round !== s.round) return "";
    return `<section class="card emerald-top">
      <div class="card-kicker"><span>已处理 ✓ · ${esc(result.title)} · ${result.mode === "dismissed" ? "公关代答" : "亲自回应"}</span>
        <button class="mini-btn" data-act="press-collapse">收起</button>
      </div>
      <div class="card-desc">${esc(result.summary)}</div>
    </section>`;
  }
  const q = pc.questions[pc.step];
  if (!q) return "";
  return `<section class="card violet-top press-card">
    <div class="card-kicker">
      <span>${icon("megaphone", "ico-sm")} ${esc(pc.title)} · 问 ${pc.step + 1}/${pc.questions.length}</span>
      <span style="display:inline-flex;gap:4px;align-items:center;">
        <span class="tag violet">${esc(pc.reasonTag)}</span>
        <button type="button" class="mini-btn" style="padding:2px 7px;font-size:10.5px;" data-act="press-dismiss">公关代答</button>
      </span>
    </div>
    <div class="press-quote"><strong>${esc(q.reporter)}：</strong>“${esc(q.prompt)}”</div>
    <div class="choice-list" style="margin-top:6px;">
      ${q.options
        .map(
          (o, idx) => `<button type="button" class="choice-btn ${o.style === "card" ? "leverage-choice" : ""}" data-act="press-answer" data-id="${esc(o.id)}">
            <span>${o.style === "card" ? icon("bolt", "ico-sm") + " " : circledNum(idx) + " "}${esc(o.label)}</span>
            <span class="ef-pills">${o.pills.map((pl) => `<span class="ef-pill ${pl.tone}">${esc(pl.text)}</span>`).join("")}</span>
          </button>`,
        )
        .join("")}
    </div>
  </section>`;
}

/* ---------- 筹码手牌组件 v4.0（紧凑卡牌 + 主动直出 + 悬浮详情） ---------- */
const LEVERAGE_SHORT_PILLS: Record<string, string[]> = {
  dirt_kickback: ["主帅权−30", "听证+25", "免违约金"],
  dirt_mole_tape: ["主帅权−26", "听证+25", "防泄密"],
  dirt_coach_affair: ["主帅权−20", "听证+22", "冻2轮"],
  dirt_fake_bid: ["砍价20%", "销经纪债"],
  dirt_medical_file: ["压价28%", "破体检雷"],
  dirt_press_wave: ["稳看台", "听证+18"],
  favor_coach_owe: ["元老票+1", "解雪藏"],
  favor_owner_owe: ["主席票+1", "听证+20"],
  favor_locker_owe: ["队长票+1", "平兵变"],
  favor_agent_owe: ["财务票+1", "截止保送"],
  debt_owed: ["听证−10", "不可弃"],
};

function renderLeverageBox(s, compact?: boolean) {
  const cards = Engine.listLeverage(s);
  const itemsHtml = cards.length
    ? `<div class="lev-grid">
        ${cards
          .map((c) => {
            const stars = "★".repeat(c.strength);
            const kindTag =
              c.kind === "dirt"
                ? `<span class="tag amber">${stars}</span>`
                : c.kind === "favor"
                  ? `<span class="tag emerald">${stars}</span>`
                  : `<span class="tag rose">血债</span>`;
            const canHitCoach =
              !compact &&
              c.kind === "dirt" &&
              !!s.coach &&
              ["coach", "locker", "media"].includes(c.target) &&
              s.ap >= 1 &&
              !s.gameOver &&
              s.round < 12;
            const canFavorSeat =
              !compact &&
              c.kind === "favor" &&
              !s.gameOver &&
              s.round < 12;
            const hasFakeBid =
              c.kind === "debt" &&
              c.target === "agent" &&
              cards.some((x) => x.code === "dirt_fake_bid");
            const pills = LEVERAGE_SHORT_PILLS[c.code] || [];
            return `<div class="lev-card kind-${c.kind}" title="${esc(c.summary)}">
              <div class="lev-head">
                <strong>${esc(c.title)}</strong>
                ${kindTag}
              </div>
              <div class="ef-pills">${pills.map((t) => `<span class="ef-pill ${c.kind === "debt" ? "bad" : c.kind === "favor" ? "good" : "amber"}">${esc(t)}</span>`).join("")}</div>
              ${
                !compact
                  ? `<div class="btn-row" style="margin-top:2px;">
                      ${canHitCoach ? `<button class="mini-btn pri" data-act="leverage-coach" data-id="${esc(c.id)}">拍桌禁言 · 1AP</button>` : ""}
                      ${canFavorSeat ? `<button class="mini-btn pri" data-act="leverage-favor-seat" data-id="${esc(c.id)}">兑现拉票 · 0AP</button>` : ""}
                      ${hasFakeBid ? `<button class="mini-btn warn" data-act="counter-debt" data-id="${esc(c.id)}">假报价销债</button>` : ""}
                      ${c.kind !== "debt" ? `<button class="mini-btn" data-act="leverage-discard" data-id="${esc(c.id)}">弃置</button>` : ""}
                    </div>`
                  : ""
              }
            </div>`;
          })
          .join("")}
      </div>`
    : `<p class="card-desc" style="margin:0;">暂无手牌 · 通过设伏截杀、暗查破绽或抓内鬼攒牌。</p>`;

  return `<div class="card amber-top">
    <div class="card-kicker">
      <span>${icon("shield", "ico-sm")} 筹码手牌（季末清零）</span>
      <span class="tag amber mono">${cards.length}/${Engine.LEVERAGE_CAP}</span>
    </div>
    ${itemsHtml}
  </div>`;
}

/* ---------- 横向 5 席圆桌票仓（高度压缩 65%，直观红黄绿抢票） ---------- */
const SEAT_SHORT_NAME: Record<string, string> = {
  owner: "主席",
  finance: "财务",
  fans: "看台",
  locker: "队长",
  elder: "元老",
};

function renderBoardCouncilStrip(s) {
  const noAp = s.ap < 1 || s.gameOver || s.round === 12;
  const rv = Engine.ensureRival(s);
  const seats = Engine.previewBoardSeats(s);
  const votesFor = Engine.hearingVotesFor(seats);
  const lobbyUsed = !!s.apUsesThisRound?.lobby_seat;

  return `<div class="card navy-top governance-card">
    <div class="card-kicker" style="margin-bottom:5px;">
      <span>${icon("users", "ico-sm")} 5 席圆桌票仓</span>
      <span style="display:inline-flex;gap:4px;align-items:center;">
        <span class="tag ${votesFor >= 4 ? "emerald" : votesFor >= 3 ? "royal" : "rose"} mono">支持 ${votesFor}/5</span>
        <span class="tag mono" title="年度稳过需 ≥3 票；主动弹劾主帅需 ≥4 票">过线≥3 · 弹劾≥4</span>
      </span>
    </div>
    <div class="council-strip">
      ${seats
        .map((st) => {
          const cnt = rv.lobbyCounts?.[st.id] || 0;
          const dis = noAp || lobbyUsed || cnt >= 2;
          const sm = Engine.SEAT_LOBBY_META[st.id];
          const stTxt =
            st.stance === "for" ? "挺你" : st.stance === "against" ? "倒帅" : "摇摆";
          return `<div class="council-seat stance-${st.stance}" title="${esc(st.name)}：${esc(st.note)} · ${esc(sm?.desc || "")}">
            <div class="council-seat-name">${esc(SEAT_SHORT_NAME[st.id] || st.name)}</div>
            <div class="council-seat-state">${stTxt}</div>
            <button type="button" class="council-lobby-btn" ${dis ? "disabled" : ""} data-act="ap-lobby-seat" data-seat="${st.id}">${cnt >= 2 ? "满2/2" : `游说 ${cnt}/2`}</button>
          </div>`;
        })
        .join("")}
    </div>
  </div>`;
}

/* ---------- 权力中心专属：读心设伏反制 + 4 格破绽暗查 ---------- */
function renderPowerOpsCard(s) {
  const noAp = s.ap < 1 || s.gameOver || s.round === 12;
  const scopes = Object.entries(Engine.INVESTIGATE_META) as [string, any][];
  const openings = Engine.investigationOpenings(s);
  const rv = Engine.ensureRival(s);
  const intent = rv.nextIntent?.forRound === s.round + 1 ? rv.nextIntent : null;
  const armed = rv.armedTrap?.setRound === s.round ? rv.armedTrap : null;
  const truceOn = (rv.truceUntilTurn || 0) >= Engine.absTurn(s);
  const frozenOn = (rv.frozenUntilTurn || 0) >= Engine.absTurn(s);

  const feintAlert =
    !truceOn && !frozenOn && (rv.heat >= 55 || (rv.trapIntercepts || 0) >= 1);
  const trapBlock = s.coach
    ? `<div class="card violet-top">
        <div class="card-kicker" style="margin-bottom:5px;">
          <span>${icon("compass", "ico-sm")} 读心设伏 · 预判截杀（1 AP）</span>
          <span class="tag ${armed ? "emerald" : truceOn || frozenOn ? "royal" : feintAlert ? "amber" : "violet"}">${armed ? `已布：${esc(armed.label)}` : truceOn ? "密约休战中" : frozenOn ? "把柄禁言中" : feintAlert ? "警惕假征兆" : "命中100%缴3★牌"}</span>
        </div>
        <div class="intent-clue-bar">
          <strong>下轮征兆：</strong>
          <span>${truceOn ? "双方休战中，主帅暂不发动反制" : frozenOn ? "主帅遭把柄震慑，暂不敢轻举妄动" : intent ? esc(intent.clue) + (feintAlert ? "（对手已戒备，小心烟雾弹）" : "") : "暂无明显异动（按人格规律预判）"}</span>
        </div>
        <div class="trap-grid">
          ${(Object.entries(Engine.TRAP_DOMAINS) as [string, any][])
            .map(([dom, tm]) => {
              const isArmed = armed?.domain === dom;
              const dis = noAp || !!armed || s.round >= 11 || truceOn || frozenOn;
              return `<button type="button" class="trap-btn ${isArmed ? "active" : ""}" ${dis && !isArmed ? "disabled" : ""} title="${esc(tm.counterLabel)}：预判命中截断主帅行动、主帅权−10并缴获3★筹码" data-act="ap-set-trap" data-domain="${dom}">
                <strong>${esc(tm.name)}</strong>
                <span>${esc(tm.short)}</span>
              </button>`;
            })
            .join("")}
        </div>
      </div>`
    : "";

  const seasonTheme =
    typeof Engine.currentSeasonTheme === "function"
      ? Engine.currentSeasonTheme(s)
      : null;
  const nemeses =
    typeof Engine.listNemeses === "function" ? Engine.listNemeses(s) : [];
  const metaStrip =
    seasonTheme || nemeses.length
      ? `<div class="card" style="margin-top:8px;padding:8px 10px;">
          ${seasonTheme ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:${nemeses.length ? "6px" : "0"};"><span class="tag ${seasonTheme.tone === "warn" ? "amber" : seasonTheme.tone === "good" ? "emerald" : "royal"}">${esc(seasonTheme.badge)}</span><strong style="font-size:12px;">${esc(seasonTheme.name)}</strong><span class="muted" style="font-size:11.5px;">${esc(seasonTheme.effectText)}</span></div>` : ""}
          ${nemeses.length ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;"><span class="tag rose">宿敌 ${nemeses.length}</span>${nemeses.slice(0, 3).map((n) => `<span class="tag mono" title="${esc(`S${n.season} ${n.originClubName} · ${n.reason}`)}">${esc(n.name)} · Lv.${n.heat}</span>`).join("")}</div>` : ""}
        </div>`
      : "";

  return `
    ${renderBoardCouncilStrip(s)}
    ${metaStrip}
    ${trapBlock}
    <div class="card amber-top">
      <div class="card-kicker" style="margin-bottom:5px;">
        <span>${icon("bolt", "ico-sm")} 破绽暗查（1 AP）</span>
        <span class="tag mono">警觉 ${rv.heat}/100</span>
      </div>
      <div class="grid-2">
        ${scopes
          .map(([sc, meta]) => {
            const used = !!s.apUsesThisRound?.["inv_" + sc];
            const noCoach =
              (sc === "coach_kickback" || sc === "coach_affair") && !s.coach;
            const dis = noAp || used || noCoach;
            const op = openings[sc];
            const pct = Math.round((op?.chance || 0.3) * 100);
            return `<button class="ap-sub-item compact-op" ${dis ? "disabled" : ""} title="${esc(op?.reason || meta.desc)}" data-act="ap-investigate" data-scope="${sc}">
              <span class="ap-sub-head">
                <span>${esc(meta.label)}</span>
                <span class="tag ${op?.open ? "emerald" : "amber"} mono">${used ? "已查" : `${op?.open ? "破绽" : "低"} ${pct}%`}</span>
              </span>
            </button>`;
          })
          .join("")}
      </div>
    </div>`;
}

/* ---------- 兼容保留：极简 5 席速览 ---------- */
function renderBoardSeatsRadar(s) {
  return renderBoardCouncilStrip(s);
}

/* ============================================================
 * Screen 08：T12 赛季审计与结算（3 大结局分支）
 * ============================================================ */
// 先转义整段原文，再按白名单生成块级标签。旧档拼接的标题和列表也能恢复分行。
function renderSeasonReview(raw: string): string {
  const text = esc(raw)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+(?:·[ \t]+)?(?=#{1,3}[ \t]+|[-*][ \t]+|\d{1,3}\.[ \t]+)/g, "\n");
  const blocks: string[] = [];
  let list = "";
  function closeList() {
    if (list) blocks.push("</" + list + ">");
    list = "";
  }
  for (const line of text.split("\n")) {
    const row = line.trim().replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    const item = /^([-*]|\d+\.)\s+(.+)$/.exec(row);
    const type = item ? (item[1].endsWith(".") ? "ol" : "ul") : "";
    if (type !== list) closeList();
    if (item) {
      if (!list) blocks.push("<" + type + ">");
      list = type;
      blocks.push("<li>" + item[2] + "</li>");
    } else if (row) {
      const heading = /^(#{1,3})\s+(.+)$/.exec(row);
      const tag = heading ? (heading[1].length === 3 ? "h4" : "h3") : "p";
      blocks.push("<" + tag + ">" + (heading ? heading[2] : row) + "</" + tag + ">");
    }
  }
  closeList();
  return blocks.join("");
}

function renderAuditScreen(s) {
  const a = s.audit;
  // 终审中展示已结算的比分，展开与收起不会重新模拟附加赛。
  const movement = a.promotion;
  const leagueReport = movement
    ? `<section class="card royal-top">
        <div class="card-kicker">
          <span>${esc(s.league)} · 升降级</span>
          <span class="tag royal">下季 · ${esc(movement.nextLeague)}</span>
        </div>
        <strong>${esc(s.clubName)} · ${esc(movement.summary)}</strong>
        <p class="card-desc">升级 · ${esc(movement.upNames)}</p>
        <p class="card-desc">降级 · ${esc(movement.downNames)}</p>
        ${
          movement.playoffs.length
            ? `
        <details class="ui-fold"${s.league === "英冠" && a.finalRank >= 3 && a.finalRank <= 6 ? " open" : ""}>
          <summary><span class="fold-left"><span>英冠升级附加赛</span><span class="tag royal">两回合 + 决赛</span></span></summary>
          <div class="fold-body">
            ${movement.playoffs.map((line) => `<p class="card-desc" style="margin:0;">${esc(line)}</p>`).join("")}
          </div>
        </details>`
            : ""
        }
      </section>`
    : "";
  const repDelta = a.repDelta != null ? a.repDelta : a.met ? 12 : -8;
  const repVal =
    a.reputation != null
      ? a.reputation
      : (s.career && s.career.reputation) || 60;
  const netSpend =
    a.netSpend != null
      ? a.netSpend
      : round1((s.seasonStats.sold || 0) - (s.seasonStats.bought || 0));
  const ffpPass = !a.ffpPenalty && !a.ffpLimited;
  const comment = a.boardComment || a.notes.join("；");
  const ws = Engine.annualWageSettlement(s, a);
  const wsSign = ws.wageNetDelta >= 0 ? "+" : "−";
  const eliteOffers = Array.isArray(a.eliteOffers)
    ? a.eliteOffers
    : a.eliteOffer
      ? [a.eliteOffer]
      : [];
  const eliteOfferCards = eliteOffers
    .map((o) => {
      const def: any = CLUB_BY_ID[o.clubId] || {};
      const goal = o.goal || (def.board && def.board.goal_label) || "目标待定";
      const difficulty = o.difficulty || def.difficulty || "—";
      const ownerStyle =
        o.ownerStyle || (def.board && def.board.owner_style) || "—";
      const budget =
        o.budget != null
          ? o.budget
          : def.finance && def.finance.transfer_budget_m;
      return `<button class="choice-btn" ${s.gameOver ? "disabled" : ""} data-act="accept-elite" data-club="${esc(o.clubId)}">
        <span class="standings-club-cell">${renderClubCrest(o.clubId, "sm", o.name)}<span class="tag royal">${esc(o.tierLabel || "俱乐部邀约")}</span> <span>${esc(clubDisplayName(o.clubId, o.name))} · ${esc(o.league || def.league || "")}</span></span>
        <small>目标 ${esc(goal)} · 难度 ${esc(difficulty)} · 预算 €${esc(String(budget ?? "—"))}M · 老板 ${esc(ownerStyle)}</small>
        <small>FFP 余量 ${fmtEurSigned(o.ffp ?? def.finance.ffp_margin_m)} · ${esc(def.archetype_hint)}</small>
      </button>`;
    })
    .join("");
  const sr = s.scenarioResult;
  const hearing = s.director?.hearing;
  const hearingCard =
    hearing && hearing.season === s.season && hearing.mode === "annual"
      ? hearing.active
        ? `<div class="card rose-top">
            <div class="card-kicker"><span>年度权力清算 · 闭门听证会</span><span class="tag rose mono">待完成 3 轮答辩</span></div>
            <div class="card-title">${icon("shield")} 董事会已就座，等待你的年度质询答辩！</div>
            <p class="card-desc">你可以亮出本季攒下的把柄与人情牌逆转局势、争取大权独揽（完胜可零违约金免职现帅），答辩结束后本季手牌将统一清零。</p>
            <button class="cta-btn royal" data-act="open-hearing">进入 3 轮董事会听证会 ${icon("arrowRight", "ico-sm")}</button>
          </div>`
        : hearing.outcome
          ? `<div class="card ${hearing.outcome.tier === "dismissed" ? "rose-top" : hearing.outcome.tier === "probation" ? "amber-top" : "emerald-top"}">
              <div class="card-kicker"><span>年度听证会裁决</span><span class="tag ${hearing.outcome.tier === "dismissed" ? "rose" : "emerald"} mono">天平 ${hearing.verdict} 分</span></div>
              <div class="card-title">${esc(hearing.outcome.title)}</div>
              <p class="card-desc">${esc(hearing.outcome.summary)}</p>
              <div class="btn-row" style="margin-top:4px;">
                ${hearing.outcome.canSackCoachFree && s.coach ? `<button class="mini-btn danger" data-act="hearing-sack-coach">零违约金免职现帅 ${esc(s.coach.name)}</button>` : ""}
                <button class="mini-btn" data-act="open-hearing">查看听证会纪要</button>
              </div>
            </div>`
          : ""
      : "";
  const scenarioBanner = sr
    ? `<div class="card ${sr.won ? "emerald-top" : "rose-top"}">
        <div class="card-kicker"><span>剧本挑战终局</span><span class="tag ${sr.won ? "emerald" : "rose"}">${sr.won ? "挑战成功" : "挑战失败"}</span></div>
        <div class="card-title">${esc(sr.title)}</div>
        <p class="card-desc">${esc(sr.summary)}</p>
      </div>`
    : "";
  const eliteCardBlock = s.scenario
    ? `<button class="choice-btn" disabled>
        ② 剧本挑战期间暂不开放跨队跳槽
        <small>请先完成「${esc(s.scenario.title)}」挑战目标</small>
      </button>`
    : eliteOffers.length
      ? `<div class="kv-row" style="margin-top:4px;"><span>② 接受跳槽邀约（${eliteOffers.length} 选 1）</span><span class="tag royal">按声望档位解锁</span></div>${eliteOfferCards}`
      : `<button class="choice-btn" disabled>
        ② 接受欧洲豪门挖角跳槽
        <small>声望 ≥ 75 或带队超额达标解锁 · 按声望档位最多收到 3 份邀约</small>
      </button>`;

  const scCard = a.scorecard
    ? `<section class="card emerald-top sp-card">
        <div class="card-kicker">
          <span>阶段 4 · 赛季末五维评估卡</span>
          <span class="tag ${a.scorecard.overallScore >= 75 ? "emerald" : a.scorecard.overallScore >= 58 ? "royal" : "amber"} mono">综合 ${a.scorecard.overallScore} 分 · ${esc(a.grade)} 级</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px;">
          ${a.scorecard.dimensions
            .map((dim) => {
              const cls = dim.score >= 75 ? "" : dim.score >= 55 ? "warn" : "bad";
              return `<div class="sh-meter">
                <div class="sh-meter-hd">
                  <span><strong>${esc(dim.label)}</strong> <span class="small muted">${esc(dim.note)}</span></span>
                  <strong class="mono">${dim.score} (${esc(dim.grade)})</strong>
                </div>
                <div class="bar-track"><div class="bar-fill ${cls}" style="width:${dim.score}%;"></div></div>
              </div>`;
            })
            .join("")}
        </div>
        ${
          a.scorecard.philosophy
            ? `<div class="dir-result-bar tone-${a.scorecard.philosophy.honored ? "good" : "warn"}" style="margin-top:8px;">
                <strong>俱乐部哲学「${esc(a.scorecard.philosophy.name)}」：</strong>${esc(a.scorecard.philosophy.summary)}
              </div>`
            : ""
        }
      </section>`
    : "";
  const calmAuditStrip =
    !hearingCard && !s.gameOver
      ? `<div class="card emerald-top slim-strip">
          <span>${icon("check", "ico-sm")} <strong>年度经营复盘通过</strong> · 财务与治理状态稳健，无需召开危机质询</span>
          <span class="tag emerald">经营稳健</span>
        </div>`
      : "";

  return `
    ${scCard}
    ${hearingCard || calmAuditStrip}
    ${scenarioBanner}
    ${leagueReport}
    ${renderCareerProgress(s)}
    <section class="card emerald-top sp-card">
      <div class="card-kicker"><span>总监专精成长树（跨赛季继承）</span><span class="tag emerald mono">剩余 ${s.career.director.points} 点</span></div>
      <div class="choice-list" style="margin-top:0;">
        ${Object.entries(Engine.specialties)
          .map(
            ([k, v]) =>
              `<button class="choice-btn" ${!s.career.director.points || s.career.director.chosen === s.career.seasons ? "disabled" : ""} data-act="specialty" data-id="${k}">${v} · Lv.${s.career.director.skills[k] || 0}</button>`,
          )
          .join("")}
      </div>
      <details class="ui-fold"><summary><span class="fold-left"><span>履历与成就墙</span><span class="tag royal mono">${Engine.directorBadges(s).filter(([name]) => s.career.achievements.includes(name)).length}/20</span></span></summary>
        <div class="fold-body">
          ${s.career.director.history
            .map(
              (a) => `<div class="row-item sub"><div class="row-left">
                <strong>S${a.season} ${esc(a.club)} <span class="tag">${esc(a.league || "")}第 ${a.finalRank} 名</span>${a.cup ? ` <span class="tag emerald">${esc(a.cup)}</span>` : ""}</strong>
                <small class="mono">${a.promotion ? esc(a.promotion) + " · " : ""}净收益 €${a.netSpend}M · 最佳 ${esc(a.best?.name || "—")} · 最差 ${esc(a.worst?.name || "—")}</small>
              </div></div>`,
            )
            .join("")}
          <div class="row-grid">
            ${Engine.directorBadges(s)
              .map(([n, desc]) => {
                const got = s.career.achievements.includes(n);
                return `<div class="row-item ${got ? "highlight" : "sub"}"><div class="row-left"><strong>${esc(n)} <span class="tag ${got ? "emerald" : ""}">${got ? "已获" : "待解锁"}</span></strong><small>${esc(desc)}</small></div></div>`;
              })
              .join("")}
          </div>
        </div>
      </details>
    </section>
    <div class="kv-grid mono">
      <div class="kv-box">
        <span>最终联赛排名</span>
        <strong style="color:${a.met ? "var(--emerald)" : "var(--rose)"};">第 ${a.finalRank} 名（${a.met ? "达标" : "未达标"}）</strong>
      </div>
      <div class="kv-box">
        <span>年度转会净收益</span>
        <strong>${fmtEurSigned(netSpend)}</strong>
      </div>
      <div class="kv-box">
        <span>FFP 终审结果</span>
        <strong style="color:${ffpPass ? "var(--emerald)" : "var(--rose)"};">${ffpPass ? "安全通过" : a.ffpLimited ? "罚款并限制净投入" : "违规扣 " + a.ffpPenalty + " 分"}</strong>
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
          <div class="kv-row"><span>年度工资结算（薪资帽营收额度 − 年薪）</span><strong class="mono">€${ws.wageBudgetM}M − €${ws.annualWageM}M = ${wsSign}€${Math.abs(ws.wageNetDelta)}M${ws.wageBudgetM - ws.annualWageM > ws.wageNetDelta + 0.05 ? "（节余上限15%）" : ""}</strong></div>
          <div class="kv-row"><span>净拨款 / 超额现金回流 / 现金缺口</span><strong class="mono">€${ws.netInjection}M${ws.levy > 0 ? ` · −€${ws.levy}M` : ""}${ws.shortfall > 0 ? ` · FFP −€${ws.shortfall}M` : ""}</strong></div>
        </div>
      </div>

      <div class="card navy-top">
        <div class="card-kicker"><span>赛季复盘与下季线索</span><span class="tag royal">AI / 本地总结</span></div>
        <div class="season-review" id="review-stream">${renderSeasonReview(s.world.review)}</div>
      </div>
      <div class="card royal-top">
        <div class="card-kicker"><span>生涯下一步选择</span><span class="tag royal">3 种走向</span></div>
        <div class="choice-list">
          <button class="choice-btn" ${s.gameOver || s.scenarioResult || (hearing && hearing.mode === "annual" && hearing.active) ? "disabled" : ""} data-act="next-season">
            ① 留任加薪，带原班阵容开启第 ${s.season + 1} 季
            <small>${hearing && hearing.mode === "annual" && hearing.active ? "请先完成上方「3 轮年度董事会听证会」再进入下季" : s.scenarioResult ? "剧本挑战已结束，请返回大厅" : s.gameOver ? "任期已终止，无法留任" : `下季基础预算 €${a.budgetNext}M + 工资结算 ${wsSign}€${Math.abs(ws.wageNetDelta)}M = 净拨款 €${ws.netInjection}M · 保留全部球员成长、青训与关系`}</small>
          </button>
          ${eliteCardBlock}
          <button class="choice-btn" data-act="export-poster">
            ③ 生成《欧洲足球报》复古年度头版海报
            <small>纯本地导出 PNG 纪念海报（含排名、焦点引援、董事会评语与热评 Top1）</small>
          </button>
          <button class="choice-btn" data-act="back-lobby">
            ④ 返回选队重开新档
            <small>保留生涯历史记录，或前往九大联赛重新选择起点</small>
          </button>
        </div>
      </div>
    </div>`;
}

/* ============================================================
 * Screen 02：待办消息工作台主体
 * ============================================================ */
function renderOpponentCard(s) {
  if (s.scenario || s.audit) return "";
  const next = nextLeagueOpponent(s);
  const rivals = [...trackedOpponents(s, true)];
  if (next?.id) rivals.unshift(next.id);
  const opportunity = s.director.worldBrief?.items.find((item) => item.player);
  if (!rivals.length && !opportunity) return "";
  return `<section class="card card-tight royal-top">
    <div class="card-kicker"><span>赛前情报</span>
      <span class="tag royal">看台 ${fanSupport(s)} · ${fanMoodMeta(s).label}</span></div>
    ${[...new Set(rivals)].map((id) => `
      <div class="small"><strong>${id === next?.id ? "联赛 " + (next.home ? "主场" : "客场") : "杯赛"}
        · ${esc(historyName(id))}</strong>
        <p class="card-desc">${esc(opponentSignals(s, id).join(" · "))}</p></div>`).join("")}
    ${opportunity && isWindowOpen(s) ? `
      <div class="between small"><span>${esc(opportunity.detail)}</span>
        <button class="mini-btn" data-act="quick-approach" data-club="${esc(opportunity.id)}"
          data-key="${esc(opportunity.player)}">去询价</button></div>` : ""}
  </section>`;
}

function renderInboxTab(s) {
  if (s.round === 12 && s.audit) return renderAuditScreen(s);
  const rd = roundInfoFor(s);
  const dots = Array.from({ length: 12 }, (_, idx) => {
    const n = idx + 1;
    const isWin = [3, 4, 8].includes(n);
    const cls = n < s.round ? "done" : n === s.round ? "now" : "";
    return `<div class="round-dot ${isWin ? "win" : ""} ${cls}" title="T${n}"></div>`;
  }).join("");

  const arch = Engine.ownerArchetype(s);
  const scenarioStrip = s.scenario
    ? `<div class="card amber-top">
        <div class="card-kicker"><span>剧本挑战 · ${esc(s.scenario.title)}</span><span class="tag ${arch.tagCls}">${esc(arch.name)}</span></div>
        <strong>董事会考核 · 联赛前${s.board.target_max_rank}　剧本通关另计</strong>
        <p class="card-desc">${esc(s.scenario.summary)}${s.scenario.id === "selling_club_3y" ? `（已完 ${(s.scenarioProgress && s.scenarioProgress.seasonsDone) || 0}/${s.scenario.seasonsLimit} 季，累计净赚 €${round1(((s.scenarioProgress && s.scenarioProgress.netProfit) || 0) + (s.seasonStats.sold || 0) - (s.seasonStats.bought || 0))}M）` : ""}</p>
      </div>`
    : "";
  let phaseCard = scenarioStrip;
  if (s.round <= 2 && !s.gameOver) {
    const plan = Engine.ensureSeasonPlan(s);
    const fit = Engine.evaluateCoachPhilosophyFit(s);
    const curPh = fit.philosophy;
    const wageRm = Engine.wageRoom(s);
    phaseCard += `
      <div class="card ${plan.confirmed ? "emerald-top" : "royal-top"}" style="display:flex;flex-direction:column;gap:8px;">
        <div class="card-kicker">
          <span>阶段 1 · 赛季前规划（${rd.code}）</span>
          <span class="tag ${plan.confirmed ? "emerald" : "amber"}">${plan.confirmed ? "蓝图已确认" : "待定调"}</span>
        </div>
        <div class="kv-grid mono" style="grid-template-columns:1fr 1fr 1fr;">
          <div class="kv-box"><span>董事会目标</span><strong>${esc(shortGoal(s.board.goal_label))}</strong></div>
          <div class="kv-box"><span>预算 / 薪帽余</span><strong>€${Engine.usableCash(s)}M / ${wageRm >= 0 ? "+" : "−"}€${Math.abs(wageRm)}K</strong></div>
          <div class="kv-box"><span>首要缺口</span><strong>${esc(plan.gapPos)}</strong></div>
        </div>
        <div>
          <div class="small muted" style="margin-bottom:5px;">俱乐部足球哲学（影响引援评价、主帅协同与季末评估）：</div>
          <div class="grid-2" style="gap:6px;">
            ${Engine.CLUB_PHILOSOPHIES.map(
              (ph) => `<button type="button" class="mini-btn ${curPh.id === ph.id ? "pri" : ""}" data-act="set-philosophy" data-id="${ph.id}" title="${esc(ph.summary)}">${esc(ph.name)} · ${esc(ph.badge)}</button>`,
            ).join("")}
          </div>
          <div class="small muted" style="margin-top:5px;">${esc(curPh.summary)}（${esc(curPh.signingRule)}）</div>
        </div>
        <div class="dir-result-bar tone-${fit.aligned ? "good" : "warn"}">
          <strong>主帅需求 vs 俱乐部哲学（${esc(fit.statusLabel)} ${fit.score}%）：</strong>${esc(fit.coachRequest)}。${esc(fit.tensionNote)}
        </div>
        <div class="between" style="gap:6px;flex-wrap:wrap;">
          <div class="seg" style="flex:1;min-width:200px;">
            ${[
              ["squad", "重引援"],
              ["balanced", "均衡建队"],
              ["infra", "重基建青训"],
            ]
              .map(
                ([k, lbl]) =>
                  `<button type="button" class="seg-btn ${plan.budgetFocus === k ? "active" : ""}" data-act="set-budget-focus" data-id="${k}">${lbl}</button>`,
              )
              .join("")}
          </div>
          <button type="button" class="mini-btn ${plan.confirmed ? "" : "pri"}" data-act="confirm-season-plan">${plan.confirmed ? "更新本季规划" : "确认本季规划 (0 AP)"}</button>
        </div>
      </div>`;
  }
  if (!s.sponsor && s.round === 1) {
    phaseCard += renderInlineSponsorCards(
      s,
      "原赞助已到期：请签署新赛季胸前赞助",
    );
  } else if (s.round === 1 && s.sponsor && s.sponsor.isExisting) {
    phaseCard += `
      <div class="card emerald-top">
        <div class="card-kicker"><span>T01 赛季筹备 · 非强制锁死</span><span class="tag emerald">原赞助存续中</span></div>
        <div class="card-title">${icon("briefcase")} 胸前赞助存续中（不阻断推进）</div>
        <p class="card-desc">既有胸前赞助（T09 尾款 €${s.sponsor.tailAmount}M）仍在生效期，可直接推进或主动重签更高报价。</p>
        <button class="mini-btn" data-act="open-modal" data-modal="sponsor">打开 T1 招商弹窗（3 选 1）</button>
      </div>`;
  }

  if (s.round === 2 && s.coach) {
    const w = Engine.coachWishes(s);
    phaseCard += `
      <div class="card royal-top">
        <div class="card-kicker"><span>T02 备战评估 · 免强制选帅</span><span class="tag royal">${esc(s.coach.tactic)} · ${esc(Engine.coachFormationCode(s.coach))}</span></div>
        <div class="card-title">${icon("users")} 现任主帅备忘 · ${esc(s.coach.name)}</div>
        <p class="card-desc">${esc(Engine.coachLineupPreview(s).label)}。主帅建议夏窗优先补强「<strong>${esc(w.weakPos)}</strong>」。确认主帅后选择季前巡回。</p>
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
      const topCls =
        ev.isFlag || ev.isOwner
          ? "rose-top"
          : ev.isAI
            ? "royal-top"
            : "amber-top";
      const tagCls =
        ev.isFlag || ev.isOwner ? "rose" : ev.isAI ? "royal" : "amber";
      const available =
        ev.eventId === "__director__"
          ? proposalAvailability(s, ev, findPlayer(s, ev.args.pid))
          : null;
      // 全部失效时保留无罚关闭入口，不沿用第一项的禁用状态。
      const expired = available && !available.some(Boolean);
      const opts = (
        expired
          ? [{ label: "关闭失效事项", hint: "原条件已失效，不产生奖惩" }]
          : ev.options
      )
        .map((o, idx) => {
          const defOpt = evDef ? evDef.options[idx] : null;
          let can = !available || expired || available[idx];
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
          <span>${circledNum(idx)} ${esc(o.label)}</span>
          ${renderHintPills(o.hint)}${can ? "" : `<span class="ef-pill bad">${available ? "条件不足" : "预算/名额不足"}</span>`}
        </button>`;
        })
        .join("");
      const levOpt = !expired ? Engine.leverageOptionForEvent(s, ev) : null;
      const levBtn = levOpt
        ? `<button class="choice-btn leverage-choice" data-act="resolve-event-leverage" data-uid="${ev.uid}" data-card="${esc(levOpt.cardId)}">
            <span>${icon("bolt", "ico-sm")} ${esc(levOpt.label)}</span>
            ${renderHintPills(levOpt.hint)}
          </button>`
        : "";
      return `
      <div class="card ${topCls} ${isFocused ? "pulse-focus" : ""}" data-ev-uid="${ev.uid}">
        <div class="card-kicker">
          <span>待办 ${eIdx + 1}/${totalEv} · ${esc(ev.tag)}</span>
          <span class="tag ${tagCls}">${ev.isFlag ? "伏笔" : ev.isOwner ? "老板干预" : ev.isAI ? "AI" : "拍板"}</span>
        </div>
        <div class="card-title">${esc(ev.title)}</div>
        <p class="card-desc">${esc(ev.text)}</p>
        <div class="choice-list">${opts}${levBtn}</div>
      </div>`;
    })
    .join("");

  const calmCard =
    s.round >= 2 &&
    s.round <= 11 &&
    s.inboxEvents.length === 0 &&
    s.lastRoundEventCount === 0
      ? `<div class="card emerald-top slim-strip">
          <span>${icon("check", "ico-sm")} <strong>本轮无突发待办</strong> · 可使用剩余 AP 或直接推进</span>
          <span class="tag emerald mono">AP ${s.ap}/${s.maxAp}</span>
        </div>`
      : "";

  const v40 = Engine.ensureV40(s);
  const dirRes =
    v40.lastDirectiveResult && v40.lastDirectiveResult.round === s.round
      ? v40.lastDirectiveResult
      : null;
  let matchCard = "";
  if (s.lastWindow && s.lastWindow.round === s.round) {
    const lw = s.lastWindow;
    const rankDiff = lw.rankBefore ? lw.rankBefore - lw.rank : 0;
    const chips = lw.results
      .map((r) => {
        const isMarquee = dirRes?.marquee?.round === r.round;
        return `
      <div class="match-chip ${r.result} ${isMarquee ? "is-marquee" : ""}">
        <span><span class="mono" style="color:var(--muted-light);">R${r.round}</span> ${r.home ? "主" : "客"} ${esc(r.oppShort)}${isMarquee ? ` <b class="tag amber" style="padding:0 4px;font-size:9px;">焦点</b>` : ""}</span>
        <strong class="mono">${r.gf}-${r.ga} ${r.result === "W" ? "胜" : r.result === "D" ? "平" : "负"}</strong>
        ${[...(r.incidents ?? []), ...(r.revenge ?? [])].map((text) => `<small>${esc(text)}</small>`).join("")}
      </div>`;
      })
      .join("");
    matchCard = `
      <div class="card navy-top">
        <div class="card-kicker">
          <span>第 ${lw.from}–${lw.to} 轮战报</span>
          <span class="tag ${rankDiff > 0 ? "emerald" : rankDiff < 0 ? "rose" : "royal"} mono">${lw.w}胜${lw.d}平${lw.l}负 · 第${lw.rank}名</span>
        </div>
        <div class="match-chips">${chips}</div>
        ${dirRes ? `<div class="dir-result-bar tone-${dirRes.tone}"><strong>[${esc(dirRes.name)}]</strong> ${esc(dirRes.summary)}</div>` : ""}
        <div class="ef-pills" style="margin-top:5px;">
          <span class="ef-pill royal mono">疲劳 −${lw.fatiguePenalty}</span>
          ${lw.positionLoss ? `<span class="ef-pill bad mono">错位 ${lw.positionLoss}</span>` : ""}
          ${lw.prep ? `<span class="ef-pill good mono">备战 +${lw.prep}</span>` : ""}
        </div>
      </div>`;
  }

  const recentNews = s.news.slice().reverse();
  const privateNews = recentNews
    .filter((n) => n.kind === "board" || n.tag === "内部密件")
    .slice(0, 5);
  const curStage = rd.stage || (s.round <= 2 ? 1 : s.round <= 4 ? 2 : s.round <= 11 ? 3 : 4);
  const stageStrip = Engine.SEASON_STAGES.map(
    (st) =>
      `<span class="tag ${st.id === curStage ? "emerald" : st.id < curStage ? "royal" : ""}" style="${st.id === curStage ? "font-weight:800;" : "opacity:0.75;"}">${st.id}.${esc(st.name.replace("赛季", ""))}</span>`,
  ).join("");
  const summaryCard = `
    <div class="card navy-top" style="padding:10px 12px;">
      <div class="card-kicker" style="margin-bottom:5px;">
        <span><strong>${rd.code}</strong> · ${esc(rd.title)}</span>
        <span class="tag ${rd.window ? "amber" : ""}">${rd.window ? "转会窗开放" : esc(rd.stageName || "赛季进行")}</span>
      </div>
      <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:6px;">${stageStrip}</div>
      <div class="round-dots">${dots}</div>
    </div>`;

  const newsHtml = recentNews
    .filter((n) => n.kind !== "board" && n.tag !== "内部密件")
    .slice(0, 8)
    .map(
      (n) => `
    <div class="news-item ${n.tone}">
      <div class="news-meta"><span>${esc(n.tag)}</span><span class="mono">S${n.season} · T${String(n.round).padStart(2, "0")}</span></div>
      <div class="news-title">${esc(n.title)}</div>
      <div class="news-body">${esc(n.text)}</div>
    </div>`,
    )
    .join("");

  const deadlineCard =
    [4, 8].includes(s.round) && s.deadlineBoard && !s.gameOver
      ? (() => {
          const dl = s.deadlineBoard;
          const minsLeft = Math.ceil(dl.hoursLeft * 60);
          const clockCls = dl.paused
            ? "is-paused"
            : dl.hoursLeft <= 1
              ? "is-urgent"
              : "";
          return `<div class="card amber-top">
          <div class="dl-head">
            <span class="dl-title">${icon("bolt", "ico-sm")} 截止日 · 多线情报板</span>
            <div class="dl-clock-group">
              <span id="deal-clock" class="dl-clock-pill ${clockCls}">${minsLeft} 分钟</span>
              <button class="mini-btn" data-act="pause-deals">${dl.paused ? "继续" : "暂停"}</button>
            </div>
          </div>
          <p class="dl-tip">前台每秒消耗 1 分钟；改价/加急/改租耗时 30 分钟，体检 60 分钟；暂停时不可交易；最后 1 小时无保送可能传真超时。</p>
          <div class="dl-lines">
            ${dl.lines
              .map((l) => {
                const kindCls =
                  l.kind === "bid"
                    ? "kind-bid"
                    : l.kind === "blindbox"
                      ? "kind-blindbox"
                      : l.kind === "hijack"
                        ? "kind-hijack"
                        : "kind-emergency";
                const tagCls =
                  l.kind === "bid"
                    ? "emerald"
                    : l.kind === "blindbox"
                      ? "amber"
                      : l.kind === "hijack"
                        ? "rose"
                        : "royal";
                return `
              <div class="dl-line ${kindCls} ${l.status !== "open" ? "is-closed" : ""}">
                <div class="dl-line-head">
                  <strong>${esc(l.title)}</strong>
                  <span class="dl-line-badges">
                    <span class="tag ${tagCls} mono">-${l.hours}h</span>
                    ${l.checked ? `<span class="tag emerald">已体检</span>` : ""}
                    ${l.priority ? `<span class="tag royal">已保送</span>` : ""}
                    ${l.buyout ? `<span class="tag violet">已改租</span>` : ""}
                    ${l.status !== "open" ? `<span class="tag">${l.status === "accepted" ? "已成交" : "已放弃"}</span>` : ""}
                  </span>
                </div>
                <p class="dl-line-desc">${esc(l.status === "open" ? l.desc : l.outcome)}</p>
                ${l.status === "open" && l.target ? `<p class="dl-line-desc" style="color:var(--navy);font-weight:600;">${esc(Engine.deadlineSummary(s, l))}</p>` : ""}
                ${
                  l.status === "open"
                    ? `${
                        l.target
                          ? (() => {
                              const dlCard = Engine.listLeverage(s).find((c) =>
                                Engine.canUseLeverageOnDeadline(c),
                              );
                              return `<div class="dl-tools">
                              <button class="mini-btn" ${dl.paused || l.checked || dl.hoursLeft < 1 ? "disabled" : ""} data-act="deadline-edit" data-line="${l.id}" data-kind="check">${l.checked ? "已体检" : "体检 −1h"}</button>
                              <button class="mini-btn" ${dl.paused || l.priority || dl.hoursLeft < 0.5 ? "disabled" : ""} data-act="deadline-edit" data-line="${l.id}" data-kind="raise">${l.priority ? "已保送" : "加€2M保送 −30m"}</button>
                              <button class="mini-btn" ${dl.paused || l.buyout || !Engine.canLoanInTarget(l.target) || dl.hoursLeft < 0.5 ? "disabled" : ""} data-act="deadline-edit" data-line="${l.id}" data-kind="loan">${l.buyout ? "已改租" : "改租 −30m"}</button>
                              ${dlCard ? `<button class="mini-btn warn" ${dl.paused ? "disabled" : ""} data-act="deadline-leverage" data-line="${l.id}" data-card="${esc(dlCard.id)}">亮牌「${esc(dlCard.title)}」免耗时</button>` : ""}
                            </div>`;
                            })()
                          : ""
                      }
                      <div class="dl-decision">
                        <button class="mini-btn pri" ${dl.paused || (dl.hoursLeft > 1 && dl.hoursLeft < l.hours) ? "disabled" : ""} data-act="deadline-act" data-line="${l.id}" data-accept="1">${esc(l.acceptLabel)}</button>
                        <button class="mini-btn" ${dl.paused ? "disabled" : ""} data-act="deadline-act" data-line="${l.id}" data-accept="0">${esc(l.declineLabel)}</button>
                      </div>`
                    : ""
                }
              </div>`;
              })
              .join("")}
          </div>
        </div>`;
        })()
      : "";
  const vipCard =
    [10, 11].includes(s.round) &&
    s.vipBoxReport &&
    s.vipBoxReport.season === s.season &&
    s.vipBoxReport.round === s.round
      ? `<div class="card ${s.vipBoxReport.result === "W" ? "emerald-top" : s.vipBoxReport.result === "L" ? "rose-top" : "amber-top"}">
          <div class="card-kicker"><span>VIP 包厢 · ${esc(s.vipBoxReport.stageLabel)}</span><span class="tag royal mono">${esc(s.vipBoxReport.matchLabel)}</span></div>
          <div style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;">
            ${s.vipBoxReport.moments.map((m) => `<div>• ${esc(m)}</div>`).join("")}
          </div>
          <p class="card-desc" style="margin-top:5px;font-style:italic;color:var(--navy);">${esc(s.vipBoxReport.bossLine)}</p>
        </div>`
      : "";

  const intakeCard =
    s.round === 9 && s.director.intake?.length
      ? `<section class="card emerald-top sp-card">
          <div class="card-kicker"><span>T09 青训揭晓</span><span class="tag emerald">${s.director.intake.length} 新星</span></div>
          ${s.director.intake
            .map(
              (p) => `<div class="row-item sub"><div class="row-left">
                <strong>${esc(p.name)} <span class="tag">${p.age}岁 · ${esc(p.position)}</span> <span class="tag emerald">${esc(p.intakeType)}</span></strong>
                <small class="mono">能力 ${p.ability}/潜 ${Engine.prospectPotentialText(p)} · €${p.wage_k}K</small>
                <div class="btn-row">
                  ${[
                    ["first", "提拔", "pri"],
                    ["keep", "留队", ""],
                    ["sell", "套现 €" + prospectSaleValue(p) + "M", "warn"],
                  ]
                    .map(
                      ([key, label, cls]) =>
                        `<button class="mini-btn ${cls}" data-act="intake" data-kind="${key}" data-id="${esc(p.player_id)}">${label}</button>`,
                    )
                    .join("")}
                </div>
              </div></div>`,
            )
            .join("")}
        </section>`
      : "";

  const route = Engine.challengeRoute(s);
  const urgentNetwork = renderNetworkUrgent(s);
  const rvBrief = s.coach ? Engine.ensureRival(s) : null;
  const rivalBriefCard = !!(
    s.coach &&
    rvBrief?.lastMove &&
    rvBrief.lastMove.round === s.round
  );
  const sabPlayer = Engine.sabotagedPlayer(s);

  const openProposals = Engine.isWindowOpen(s)
    ? Engine.ensurePoliticalProposals(s).filter((x) => x.status === "open")
    : [];
  const proposalPromptCard = openProposals.length
    ? `<div class="card amber-top slim-strip">
        <span>${icon("briefcase", "ico-sm")} <strong>${openProposals.length} 份引援与阵容建议</strong>待回复</span>
        <button class="mini-btn pri" data-act="goto-proposals">去查看 →</button>
      </div>`
    : "";

  const grudge = s.career?.director?.grudgeClub;
  const grudgeCard =
    grudge && grudge.clubId !== s.clubId && grudge.settledSeason !== s.season
      ? `<div class="card slim-strip">
          <span>${icon("flame", "ico-sm")} 旧主动态：<strong>${esc(grudge.clubName)}</strong> 本季同场交锋值得留意</span>
          <span class="tag">故人</span>
        </div>`
      : "";

  const v35 = Engine.ensureV35(s);
  const crisisStrips: string[] = [];
  if (s.ffpMargin < 0 || s.trust < 40) {
    const crisisSub = s.trust < 40 ? "board" : "finance";
    crisisStrips.push(
      `<div class="crisis-banner"><span>${icon("alert", "ico-sm")} ${s.ffpMargin < 0 ? `FFP 缺口 ${fmtEurSigned(s.ffpMargin)}` : ""}${s.ffpMargin < 0 && s.trust < 40 ? " · " : ""}${s.trust < 40 ? `董事会信任偏低 (${Math.round(s.trust)})` : ""}</span><button class="mini-btn danger" data-act="more-sub" data-sub="${crisisSub}">查看应对</button></div>`,
    );
  }
  if (v35.envoy?.active) {
    crisisStrips.push(
      `<div class="crisis-banner"><span>${icon("alert", "ico-sm")} <strong>空降顾问 ${esc(v35.envoy.name)}</strong>（影响力 ${v35.envoy.clout}/100）介入董事会</span><button class="mini-btn danger" data-act="goto-tab" data-tab="staff">去处理 →</button></div>`,
    );
  }
  if (v35.agentUltimatum?.active) {
    crisisStrips.push(
      `<div class="crisis-banner"><span>${icon("alert", "ico-sm")} <strong>${esc(v35.agentUltimatum.boss)}</strong> 施压要求调整佣金</span><button class="mini-btn danger" data-act="goto-club-sub" data-sub="network">去应对 →</button></div>`,
    );
  }
  if (sabPlayer) {
    crisisStrips.push(
      `<div class="crisis-banner"><span>${icon("alert", "ico-sm")} 主帅暂未启用新援 <strong>${esc(sabPlayer.name)}</strong></span><button class="mini-btn warn" data-act="goto-tab" data-tab="staff">去沟通 →</button></div>`,
    );
  }
  if (route) {
    crisisStrips.push(
      `<div class="crisis-banner"><span>${icon("alert", "ico-sm")} 与主帅出现分歧：<strong>${esc(route)}</strong></span><button class="mini-btn pri" data-act="goto-tab" data-tab="staff">去化解 →</button></div>`,
    );
  }

  const turnRecapItems =
    s.director?.turnRecap?.round === s.round &&
    Array.isArray(s.director.turnRecap.items) &&
    s.director.turnRecap.items.length
      ? s.director.turnRecap.items
      : [];
  const turnRecapCard = turnRecapItems.length
    ? `<div class="recap-banner">
        ${turnRecapItems.map((it) => `<div>• ${esc(it)}</div>`).join("")}
      </div>`
    : "";

  // 首季 3 步交互上手指引（支持跳转与一键跳过）
  const onboardingStrip = (() => {
    if (App.hideGuide) return "";
    const ft = Engine.ftueStatus(s);
    if (!ft.active) return "";
    return `<div class="ftue-bar">
      <div class="ftue-head">
        <span>${icon("compass", "ico-sm")} <strong>首季上手指引</strong> <span class="tag royal mono">${ft.doneCount}/${ft.total}</span></span>
        <button type="button" class="mini-btn" style="padding:2px 7px;font-size:10.5px;" data-act="ftue-dismiss">跳过指引</button>
      </div>
      <div class="ftue-steps">
        ${ft.steps
          .map(
            (st) => `<button type="button" class="ftue-step ${st.done ? "done" : ""}" data-act="ftue-go" data-tab="${st.targetTab}" data-sub="${st.targetSub || ""}" title="${esc(st.desc)}">
              <strong>${st.done ? "✓ " : ""}${esc(st.title)}</strong>
              <span>${esc(st.desc)}</span>
            </button>`,
          )
          .join("")}
      </div>
    </div>`;
  })();

  const marqueeCard = broadcastHub(s);

  const causalEchoCard = (() => {
    const echoes = Engine.roundCausalEchoes(s);
    if (!echoes.length) return "";
    return `<section class="card violet-top causal-echo-card">
      <div class="card-kicker" style="margin-bottom:5px;">
        <span>${icon("sparkle", "ico-sm")} <strong>因果回响</strong> · 往期伏笔今日兑现</span>
        <span class="tag violet">${echoes.length} 条</span>
      </div>
      <div class="causal-list">
        ${echoes
          .slice(0, 3)
          .map(
            (e) => `<div class="causal-row tone-${e.tone}">
              <div class="causal-chain">
                <span class="tag mono">S${e.originSeason} T${String(e.originRound).padStart(2, "0")}</span>
                <span class="causal-origin">${esc(e.originLabel)}</span>
                <span class="causal-arrow">→</span>
                <strong>${esc(e.outcomeTitle)}</strong>
              </div>
              <div class="causal-impact">${esc(e.impactText)}</div>
            </div>`,
          )
          .join("")}
      </div>
    </section>`;
  })();

  const freshHighlight = (v40.highlights || []).find(
    (h) => h.season === s.season && h.round === s.round,
  );
  const highlightStrip = freshHighlight
    ? `<div class="card amber-top slim-strip">
        <span>${icon("trophy", "ico-sm")} <strong>名场面：</strong>${esc(freshHighlight.headline)}</span>
        <button type="button" class="mini-btn pri" data-act="poster-open" data-id="${esc(freshHighlight.id)}">一键出图</button>
      </div>`
    : "";

  // 经营向核心 Hero 概览卡 + 横滑简报 + 快捷行动坞（对齐手机端原型）
  const fc = seasonCashForecast(s);
  const wageTot = Engine.totalWage(s);
  const wagePct = Math.round((wageTot / Math.max(1, s.wageCap)) * 100);
  const ffpColor =
    s.ffpMargin < 0
      ? "var(--rose)"
      : s.ffpMargin <= 10
        ? "var(--amber)"
        : "var(--emerald)";
  const fcCls = fc.projected < 0 ? "bad" : fc.projected < 5 ? "warn" : "";
  const fcWidth = clamp(Math.round(((fc.projected + 12) / 36) * 100), 6, 100);
  const lwRankDiff =
    s.lastWindow && s.lastWindow.rankBefore
      ? s.lastWindow.rankBefore - s.lastWindow.rank
      : 0;
  const rankBadge = s.rank
    ? lwRankDiff > 0
      ? `<span class="tag emerald">▲ 升 ${lwRankDiff}</span>`
      : lwRankDiff < 0
        ? `<span class="tag rose">▼ 降 ${Math.abs(lwRankDiff)}</span>`
        : s.rank <= s.board.target_max_rank
          ? `<span class="tag emerald">达标区</span>`
          : `<span class="tag amber">待追赶</span>`
    : `<span class="tag royal">${rd.window ? "转会窗开放" : "季前备战"}</span>`;

  const heroCard = `
    <section class="card ov-hero">
      <div class="ov-hero-top">
        <div>
          <div class="ov-hero-rank mono">${s.rank ? `第 ${s.rank} 名` : "待开赛"}</div>
          <div class="ov-hero-goal">董事会目标：${esc(shortGoal(s.board.goal_label))} · ${esc(s.league)}</div>
        </div>
        ${rankBadge}
      </div>
      <div class="ov-kpis mono">
        <div class="kpi-cell"><span>可用预算</span><strong>€${Engine.usableCash(s)}M</strong></div>
        <div class="kpi-cell"><span>FFP 余量</span><strong style="color:${ffpColor};">${fmtEurSigned(s.ffpMargin)}</strong></div>
        <div class="kpi-cell"><span>周薪帽</span><strong style="color:${wagePct > 100 ? "var(--rose)" : wagePct > 90 ? "var(--amber)" : "var(--text)"};">${wagePct}%</strong></div>
      </div>
      <div class="ov-forecast">
        <div class="ov-forecast-hd">
          <span>季末现金流预测</span>
          <strong class="mono" style="color:${fc.projected < 0 ? "var(--rose)" : "var(--emerald)"};">${fmtEurSigned(fc.projected)}</strong>
        </div>
        <div class="bar-track"><div class="bar-fill ${fcCls}" style="width:${fcWidth}%;"></div></div>
      </div>
    </section>`;

  const injuredCnt = s.squad.filter((p) => (p.injuredRounds || 0) > 0).length;
  const contractYrCnt = s.squad.filter((p) => p.contract_years <= 1).length;
  const fm = Engine.fanMoodMeta(s);
  const stadiumLv = Engine.facilityLevel(s, "stadium");
  const stadiumSeats = (20000 + stadiumLv * Engine.facilityRules.stadium.step).toLocaleString("en-US");
  const curOp = s.scenario ? null : Engine.clubOperations(s);
  const buildingCnt = curOp?.building ? Object.keys(curOp.building).length : 0;
  const phFit = Engine.evaluateCoachPhilosophyFit(s);
  const briefStrip = `
    <div class="ov-sec-head">
      <span class="ov-sec-title">本轮简报</span>
      <span class="ov-sec-sub">左滑查看</span>
    </div>
    <div class="snap-row">
      <button type="button" class="brief-card" data-act="more-sub" data-sub="standings">
        <span class="b-k">上轮赛果</span>
        <span class="b-v mono">${s.lastWindow ? `${s.lastWindow.w}胜 ${s.lastWindow.d}平 ${s.lastWindow.l}负` : "联赛未开赛"}</span>
        <span class="b-s">${s.lastWindow ? `当前第 ${s.lastWindow.rank} 名 · 查看积分榜` : "先完成季前与夏窗建队"}</span>
      </button>
      <button type="button" class="brief-card" data-act="goto-tab" data-tab="transfer" data-sub="pitch">
        <span class="b-k">阵容健康</span>
        <span class="b-v">伤病 ${injuredCnt} · 合同年 ${contractYrCnt}</span>
        <span class="b-s">战力 ${Engine.teamPower(s)} · 班底契合 ${Engine.coachLineupPreview(s).rating}</span>
      </button>
      <button type="button" class="brief-card" data-act="goto-tab" data-tab="ops" data-sub="${buildingCnt ? "infra" : "biz"}">
        <span class="b-k">球场与工程</span>
        <span class="b-v">${esc(fm.label)}${buildingCnt ? ` · ${buildingCnt} 项在建` : ""}</span>
        <span class="b-s">主场 ${stadiumSeats} 座 · 点击调运营</span>
      </button>
      <button type="button" class="brief-card" data-act="goto-tab" data-tab="ops" data-sub="plan">
        <span class="b-k">哲学与主帅</span>
        <span class="b-v">${esc(phFit.philosophy.name)} · ${esc(phFit.statusLabel)}</span>
        <span class="b-s">${rd.code} ${esc(rd.stageName || "")} · 协同 ${phFit.score}%</span>
      </button>
    </div>`;

  const apDock = `
    <div class="ov-sec-head">
      <span class="ov-sec-title">快捷行动（AP ${s.ap}/${s.maxAp}）</span>
      <button type="button" class="ov-sec-link" data-act="open-modal" data-modal="health">全部指标 →</button>
    </div>
    <div class="ap-dock">
      <button type="button" class="ap-tile" data-act="goto-tab" data-tab="academy" data-sub="scout">
        <span class="ap-ico">${icon("search")}</span>
        <strong>派球探</strong>
        <span class="mono">1 AP · 找人</span>
      </button>
      <button type="button" class="ap-tile" data-act="goto-tab" data-tab="academy" data-sub="camp">
        <span class="ap-ico">${icon("sprout")}</span>
        <strong>练青训</strong>
        <span class="mono">造血培养</span>
      </button>
      <button type="button" class="ap-tile" data-act="goto-tab" data-tab="ops" data-sub="infra">
        <span class="ap-ico">${icon("building")}</span>
        <strong>扩基建</strong>
        <span class="mono">看回报率</span>
      </button>
    </div>`;

  const urgentItemsCount =
    s.inboxEvents.length +
    (deadlineCard ? 1 : 0) +
    (urgentNetwork ? 1 : 0) +
    (intakeCard ? 1 : 0) +
    (v40.press?.active ? 1 : 0);

  return `
    <div class="inbox-layout">
      <div class="inbox-main">
        ${crisisStrips.join("")}
        ${heroCard}
        ${briefStrip}
        ${apDock}
        ${turnRecapCard}
        ${onboardingStrip}
        ${marqueeCard}
        ${causalEchoCard}
        ${renderPressCard(s)}

        <div class="inbox-tier-hd" id="eventsAnchor">
          <span>${icon("inbox", "ico-sm")} 待拍板事项</span>
          <span class="tag ${urgentItemsCount ? "amber" : "emerald"} mono">${urgentItemsCount ? `${urgentItemsCount} 项待处理` : "已清空"}</span>
        </div>
        ${deadlineCard}
        ${renderTour(s)}
        ${urgentNetwork}
        ${intakeCard}
        ${eventCards}
        ${proposalPromptCard}
        ${grudgeCard}
        ${phaseCard}
        ${calmCard}
        ${renderDirectiveBar(s)}
      </div>
      <div class="inbox-side">
        ${summaryCard}
        ${highlightStrip}
        ${renderOpponentCard(s)}
        ${matchCard}
        ${vipCard}
        ${!s.scenario ? renderOfficeLaunch(s) : ""}
        <details class="card ui-fold" data-fold="inbox-news">
          <summary>
            <span class="fold-left">
              ${icon("inbox", "ico-sm")}
              <span>俱乐部新闻与简报</span>
              <span class="tag mono">${s.news.length}</span>
            </span>
          </summary>
          <div class="fold-body" style="display:flex;flex-direction:column;gap:7px;">
            ${
              privateNews.length
                ? `<div style="display:flex;flex-direction:column;gap:4px;">
                    <div style="font-size:11px;font-weight:800;color:var(--amber);">董事会简报 (${privateNews.length})</div>
                    ${privateNews
                      .slice(0, 3)
                      .map(
                        (n) =>
                          `<div class="row-item sub"><div class="row-left"><strong>${esc(n.title)}</strong><small>${esc(n.text)}</small></div></div>`,
                      )
                      .join("")}
                  </div>`
                : ""
            }
            <div class="news-list">${newsHtml || '<div class="card" style="text-align:center;color:var(--muted);">暂无动态</div>'}</div>
          </div>
        </details>
      </div>
    </div>`;
}
