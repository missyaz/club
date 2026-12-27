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
        <span class="lobby-section-sub">单击选中 · 双击直接执教</span>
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

  const scenarioSpotlight = !isScenarioMode
    ? `<div class="scenario-spotlight">
        <div class="card-kicker" style="margin-bottom:4px;">
          <span style="color:#6a450b;font-weight:700;">推荐上手 · 15 分钟高压权谋短剧本</span>
          <span class="tag amber">把柄博弈 · 董事会听证</span>
        </div>
        <p class="card-desc" style="margin:0 0 7px;">想直接体验「暗查攒把柄 → 抓内鬼 → 主动召开董事会弹劾主帅」的足坛纸牌屋核心循环？推荐先开一局《拆弹专家》。</p>
        <div class="btn-row" style="margin-top:0;">
          <button class="mini-btn pri" data-act="start-scenario" data-id="defuse">立即挑战《拆弹专家》</button>
          <button class="mini-btn" data-act="lobby-mode" data-mode="scenario">查看全部 ${Engine.SCENARIOS.length} 个剧本</button>
        </div>
      </div>`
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
      <p class="header-sub">足坛权力博弈 × 政治化转会 · ${CLUBS_DB.clubs.length} 家俱乐部 · 纯离线可玩</p>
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
  let html = "";
  const curHearing = Engine.activeHearing(s);
  if (curHearing) {
    const hLabel =
      curHearing.mode === "impeach"
        ? "紧急董事会 · 弹劾主帅听证进行中"
        : curHearing.mode === "crisis"
          ? "董事会危机质询听证进行中"
          : "年度董事会闭门听证会待答辩";
    html += `
      <div class="alert-banner">
        <div>
          <strong style="display:inline-flex;align-items:center;gap:4px;">${icon("shield", "ico-sm")} ${esc(hLabel)}</strong>
          <div style="font-size:10.5px;opacity:0.9;">第 ${curHearing.roundIndex + 1}/3 轮 · 当前天平 ${curHearing.verdict} / 过线 ${curHearing.threshold}</div>
        </div>
        <div class="alert-banner-btns">
          <button class="mini-btn warn" data-act="open-hearing">立即进入听证会</button>
        </div>
      </div>`;
  }
  const del = Engine.ensureDelegation(s);
  if (!del.medical && !s.gameOver && Array.isArray(s.squad)) {
    const untreated = s.squad.filter((p) => p.injuredRounds > 0 && !p.treatment);
    if (untreated.length) {
      html += `
        <div class="alert-banner warn">
          <div style="font-weight:700;display:flex;align-items:center;gap:5px;">${icon("medical", "ico-sm")} 手动医疗模式：${untreated.length} 名伤员待安排治疗方案</div>
          <button class="mini-btn warn" data-act="open-desk" data-page="health">去安排</button>
        </div>`;
    }
  }
  if (
    !del.roster &&
    !s.gameOver &&
    !s.scenario &&
    [1, 2, 3, 4, 8].includes(s.round) &&
    s.director?.registration?.season !== s.season
  ) {
    html += `
      <div class="alert-banner warn">
        <div style="font-weight:700;display:flex;align-items:center;gap:5px;">${icon("users", "ico-sm")} 手动报名模式：本季大名单尚未手工提交</div>
        <button class="mini-btn warn" data-act="open-desk" data-page="health:roster">去提交</button>
      </div>`;
  }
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
  if (
    s.espionage &&
    !s.gameOver &&
    (s.espionage.caughtRole || s.espionage.leakActive)
  ) {
    html += `
      <div class="alert-banner warn">
        <div style="font-weight:700;display:flex;align-items:center;gap:5px;">${icon("alert", "ico-sm")} ${s.espionage.caughtRole ? "钓鱼收网：已锁定内鬼，待拍板处置" : "疑似内部泄密 · 可用 1 AP 金丝雀钓鱼"}</div>
        <button class="mini-btn warn" data-act="goto-tab" data-tab="staff">去处理</button>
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
    const wageInfo = Engine.wageOverInfo(s);
    return `
      <header class="p-header light">
        <div class="p-header-top">
          <div class="club-title">
            <span>阵容与转会</span>
            <span class="turn-pill ${open ? "" : "closed"}">${winLabel}</span>
          </div>
          <div class="header-right">
            <span class="tag ${s.ap > 0 ? "amber" : ""} mono">AP ${s.ap}/${s.maxAp}</span>
            <span class="tag ${fitCls}">契合度 ${fitPct}%</span>
            <span class="tag royal mono">战力 ${Engine.teamPower(s)}</span>
          </div>
        </div>
        <div class="header-wage-wrap">
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:11.5px;margin-bottom:4px;gap:6px;flex-wrap:wrap;">
            <span style="color:var(--muted);">总周薪 / 薪资帽</span>
            <strong class="mono" style="color:${wageColor};">${fmtWage(wageTot)} / ${fmtWage(s.wageCap)}</strong>
          </div>
          <div class="bar-track" style="margin-bottom:4px;"><div class="bar-fill" style="width:${wagePct}%;background:${wageTot > s.wageCap ? "var(--rose)" : wagePct > 90 ? "var(--amber)" : "var(--emerald)"}"></div></div>
          <div style="display:flex;justify-content:space-between;gap:6px;font-size:10.5px;color:var(--muted-light);flex-wrap:wrap;">
            <span>${s.coach ? `主帅战术：${esc(s.coach.tactic)} · ${esc(Engine.coachFormationCode(s.coach))}（含一线队及梯队薪资）` : "口径：含一线队完整名单及梯队薪资"}</span>
            <span class="mono" style="color:var(--emerald);font-weight:700;flex-shrink:0;">预算 €${Engine.usableCash(s)}M</span>
          </div>
          ${wageInfo.tier > 0 ? `<div class="mono" style="margin-top:4px;font-size:10.5px;color:var(--rose);font-weight:700;">${esc(wageInfo.label)} · 超帽 ${(wageInfo.ratio * 100).toFixed(1)}%</div>` : ""}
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
          <div class="club-title"><span>权力中心 · 暗查 / 5席游说 / 弹劾</span></div>
          <div class="header-right">
            <span class="tag ${s.ap > 0 ? "amber" : ""} mono">AP ${s.ap}/${s.maxAp}</span>
            <span class="power-badge ${badgeCls}" style="${stgIdx === 0 ? "background:var(--emerald-dim);color:var(--emerald);" : ""}">话语权 ${pwr}</span>
            <span class="tag royal mono">可用 €${Engine.usableCash(s)}M</span>
          </div>
        </div>
        <p class="header-sub">一站式权谋战场：抓破绽攒把柄 · 游说 5 席抢票 · 发起弹劾听证会；职员与青训在下方按需展开</p>
        ${renderHeaderAlerts(s)}
      </header>`;
  }

  // Screen 06: 积分与财报浅色 Header
  if (App.tab === "finance") {
    const teamCnt =
      (Array.isArray(s.leagueTeams) && s.leagueTeams.length) || 20;
    return `
      <header class="p-header light">
        <div class="p-header-top">
          <div class="club-title"><span>积分与财报</span></div>
          <div class="header-right">
            <span class="tag ${s.ap > 0 ? "amber" : ""} mono">AP ${s.ap}/${s.maxAp}</span>
            <span class="tag royal">${esc(s.league)} ${teamCnt} 队</span>
            <span class="tag emerald mono">声望 ${Math.round((s.career && s.career.reputation) || 60)}</span>
          </div>
        </div>
        ${renderHeaderAlerts(s)}
      </header>`;
  }

  // Screen 02: 待办消息工作台深森绿 Header
  const rd = roundInfoFor(s);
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
  const winRange = rd.matches;
  const phaseSub = winRange ? `${winRange[0]}–${winRange[1]}轮` : rd.phase;

  const arch = Engine.ownerArchetype(s);
  return `
    <header class="p-header">
      <div class="p-header-top">
        <div class="club-title">
          ${renderClubCrest(s.clubId, "sm", s.clubName)}
          <span class="club-title-text">${esc(clubDisplayName(s.clubId, s.clubName))}</span>
          <span class="turn-pill mono">${rd.code} · ${esc(phaseSub)}</span>
          <span class="tag ${arch.tagCls}" title="${esc(arch.detail)}">${esc(arch.short)}</span>
        </div>
        <div class="header-right">
          <span class="turn-pill mono">AP ${s.ap}/${s.maxAp}</span>
          <button class="power-badge ${stgCls}" data-act="goto-tab" data-tab="staff" title="点击进入权力中心">${esc(stageLabelText(stgIdx))}</button>
          ${App.pref.aiAdvisorVisible ? `<button class="icon-pill" data-act="open-modal" data-modal="ai" title="打开总监办公室智囊面谈">${icon("sparkle", "ico-sm")} 智囊</button>` : ""}
          <button class="icon-btn" data-act="goto-settings" title="进入生涯设置与存档管理" aria-label="生涯设置">${icon("settings")}</button>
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
// 探索费用只看已签的合作合同。候选池用尽后仍可发掘新生代。
function youthExploreCard(s) {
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
    <div class="card-kicker"><strong class="card-title">青少年探索</strong>
    <span>${s.world.contracts.partner ? "合作减免 €1M" : "每区 1 AP"}</span></div>
    <p>下回合带回 1 名 18–23 岁新星。真实候选用尽后由新生代补充。</p>
    <div class="youth-grid">${grid}</div>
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
      const fit = Math.round(tacticFit({ ...s, coach: c }) * 100);
      const action = locked
        ? '<b class="coach-lock">已锁定意向主帅</b>'
        : `<button type="button" class="mini-btn" data-act="backup" data-id="${esc(c.coach_id)}" ${s.ap < 1 ? "disabled" : ""}>${s.ap < 1 ? "AP 不足" : "密谈锁定 · 1 AP"}</button>`;
      return `<div class="coach-option ${locked ? "is-locked" : ""}">
      <strong>${esc(c.name)}</strong>
      <span class="coach-tactic">${esc(c.tactic)} · ${esc(Engine.coachFormationCode(c))}</span>
      <span>阵容适配 <b class="mono">${fit}%</b></span>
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

/* ---------- 筹码手牌组件（把柄 × 人情 × 血债 · 季末清零） ---------- */
function renderLeverageBox(s, compact?: boolean) {
  const cards = Engine.listLeverage(s);
  const itemsHtml = cards.length
    ? `<div class="lev-grid">
        ${cards
          .map((c) => {
            const kindTag =
              c.kind === "dirt"
                ? `<span class="tag amber">把柄 ${c.strength}★</span>`
                : c.kind === "favor"
                  ? `<span class="tag emerald">人情 ${c.strength}★</span>`
                  : `<span class="tag rose">未偿血债</span>`;
            const canHitCoach =
              !compact &&
              c.kind !== "debt" &&
              !!s.coach &&
              ["coach", "locker", "media"].includes(c.target) &&
              s.ap >= 1 &&
              !s.gameOver &&
              s.round < 12;
            const meta = Engine.LEVERAGE_CATALOG[c.code];
            const hasFakeBid =
              c.kind === "debt" &&
              c.target === "agent" &&
              cards.some((x) => x.code === "dirt_fake_bid");
            return `<div class="lev-card kind-${c.kind}">
              <div class="lev-head">
                <strong>${esc(c.title)}</strong>
                ${kindTag}
              </div>
              <p class="lev-summary">${esc(c.summary)}</p>
              ${meta?.usageHint ? `<small style="font-size:10px;color:var(--muted-light);">${esc(meta.usageHint)}</small>` : ""}
              ${
                !compact
                  ? `<div class="btn-row" style="margin-top:3px;">
                      ${canHitCoach ? `<button class="mini-btn pri" data-act="leverage-coach" data-id="${esc(c.id)}">拍桌压制主帅 · 1 AP</button>` : ""}
                      ${hasFakeBid ? `<button class="mini-btn warn" data-act="counter-debt" data-id="${esc(c.id)}">凭假报价档案销债</button>` : ""}
                      ${c.kind !== "debt" ? `<button class="mini-btn" data-act="leverage-discard" data-id="${esc(c.id)}">销毁</button>` : `<span style="font-size:10px;color:var(--rose);">不可丢弃 · 听证会扣分</span>`}
                    </div>`
                  : ""
              }
            </div>`;
          })
          .join("")}
      </div>`
    : `<p class="card-desc" style="margin:0;">暂无筹码手牌。通过「暗查取证」「金丝雀抓内鬼留暗棋」「力保主帅 / 顺从老板」攒下把柄与人情，在事件或董事会听证会中一击破局！</p>`;

  return `<div class="card amber-top">
    <div class="card-kicker">
      <span>${icon("shield", "ico-sm")} 本季筹码手牌（季末清零）</span>
      <span class="tag amber mono">${cards.length} / ${Engine.LEVERAGE_CAP}</span>
    </div>
    ${itemsHtml}
  </div>`;
}

/* ---------- 权力中心专属：5 席实时票仓游说 + 暗查取证破绽战板 ---------- */
function renderPowerOpsCard(s) {
  const noAp = s.ap < 1 || s.gameOver || s.round === 12;
  const scopes = Object.entries(Engine.INVESTIGATE_META) as [string, any][];
  const openings = Engine.investigationOpenings(s);
  const rv = Engine.ensureRival(s);
  const seats = Engine.previewBoardSeats(s);
  const votesFor = Engine.hearingVotesFor(seats);
  const lobbyUsed = !!s.apUsesThisRound?.lobby_seat;

  return `
    <div class="card navy-top">
      <div class="card-kicker">
        <span>${icon("users", "ico-sm")} 5 席董事会票仓 · 庭前游说抢票（-1 AP）</span>
        <span class="tag ${votesFor >= 4 ? "emerald" : votesFor >= 3 ? "royal" : "rose"} mono">支持 ${votesFor}/5 票</span>
      </div>
      <p class="card-desc" style="margin:0 0 6px;">弹劾主帅需 ≥4 票或天平 ≥70；每轮可花 1 AP 游说 1 个席位（每席每季限 2 次）。</p>
      <div style="display:flex;flex-direction:column;gap:5px;">
        ${seats
          .map((st) => {
            const cls =
              st.stance === "for" ? "emerald" : st.stance === "against" ? "rose" : "amber";
            const txt =
              st.stance === "for" ? "支持你" : st.stance === "against" ? "倒向主帅" : "摇摆";
            const cnt = rv.lobbyCounts?.[st.id] || 0;
            const dis = noAp || lobbyUsed || cnt >= 2;
            const sm = Engine.SEAT_LOBBY_META[st.id];
            return `<div class="row-item sub" style="padding:5px 8px;">
              <div class="row-left">
                <strong>${esc(st.name)} <span class="tag ${cls}">${txt}</span></strong>
                <small>${esc(st.note)}</small>
              </div>
              <button class="mini-btn ${cnt >= 2 ? "" : "pri"}" ${dis ? "disabled" : ""} title="${esc(sm?.desc || "")}" data-act="ap-lobby-seat" data-seat="${st.id}">${cnt >= 2 ? "已满 2/2" : `游说 (${cnt}/2) · 1 AP`}</button>
            </div>`;
          })
          .join("")}
      </div>
    </div>
    <div class="card amber-top">
      <div class="card-kicker">
        <span>${icon("bolt", "ico-sm")} 暗查取证 · 抓破绽攒把柄（-1 AP）</span>
        <span class="tag ${noAp ? "" : "amber"} mono">AP ${s.ap}/${s.maxAp}</span>
      </div>
      <p class="card-desc" style="margin:0 0 6px;">标「有破绽」时命中率大幅提升；暗查主帅会抬升其警觉度（当前 ${rv.heat}/100）。</p>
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
    </div>`;
}

/* ---------- 5 席董事会实时风向雷达（非听证会期也能随时盯盘抢票） ---------- */
function renderBoardSeatsRadar(s) {
  const seats = Engine.previewBoardSeats(s);
  if (!seats.length) return "";
  const votesFor = Engine.hearingVotesFor(seats);
  const rv = Engine.ensureRival(s);
  return `<div class="card navy-top">
    <div class="card-kicker">
      <span>${icon("users", "ico-sm")} 5 席董事会实时风向</span>
      <span class="tag ${votesFor >= 4 ? "emerald" : votesFor >= 3 ? "royal" : "rose"} mono">支持 ${votesFor}/5 票</span>
    </div>
    <div style="display:flex;flex-direction:column;gap:4px;margin-top:4px;">
      ${seats
        .map((st) => {
          const cls =
            st.stance === "for" ? "emerald" : st.stance === "against" ? "rose" : "amber";
          const txt =
            st.stance === "for" ? "支持你" : st.stance === "against" ? "倒向主帅" : "摇摆";
          const b = rv.seatBias?.[st.id] || 0;
          return `<div class="kv-row" style="padding:2px 0;">
            <span><strong>${esc(st.name)}</strong> <small style="color:var(--muted-light);">${esc(st.note)}</small></span>
            <span class="tag ${cls}">${txt}${b !== 0 ? ` (${b > 0 ? "+" + b : b})` : ""}</span>
          </div>`;
        })
        .join("")}
    </div>
  </div>`;
}

/* ============================================================
 * Screen 08：T12 赛季审计与结算（3 大结局分支）
 * ============================================================ */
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

  return `
    ${hearingCard}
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
        <p class="card-desc" id="review-stream" style="margin:0;color:var(--text);">${esc(s.world.review)}</p>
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
        <p class="card-desc">当前体系契合度 <strong class="mono">${w.fitPct}%</strong>，主帅建议夏窗优先补强「<strong>${esc(w.weakPos)}</strong>」。确认主帅后选择季前巡回。</p>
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
          ${circledNum(idx)} ${esc(o.label)}
          <small>${esc(o.hint)}${can ? "" : available ? "（当前条件不满足）" : "（不可用：预算或名额不足）"}</small>
        </button>`;
        })
        .join("");
      const levOpt = !expired ? Engine.leverageOptionForEvent(s, ev) : null;
      const levBtn = levOpt
        ? `<button class="choice-btn leverage-choice" data-act="resolve-event-leverage" data-uid="${ev.uid}" data-card="${esc(levOpt.cardId)}">
            ${icon("bolt", "ico-sm")} ${esc(levOpt.label)}
            <small>${esc(levOpt.hint)}</small>
          </button>`
        : "";
      return `
      <div class="card ${topCls} ${isFocused ? "pulse-focus" : ""}" data-ev-uid="${ev.uid}">
        <div class="card-kicker">
          <span>随机事件 ${eIdx + 1}/${totalEv} · ${esc(ev.tag)}</span>
          <span class="tag ${tagCls}">${ev.isFlag ? "后续进展" : ev.isOwner ? "老板越级干预" : ev.isAI ? "AI 突发" : "待决事项"}</span>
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
      ? `
    <div class="card emerald-top">
      <div class="card-kicker"><span>本回合局势平稳</span><span class="tag emerald">0 突发危机</span></div>
      <div class="card-title">${icon("check")} 自由运营窗口</div>
      <p class="card-desc">俱乐部运行顺畅。你可以使用剩余 AP 定向挖宝、约谈核心或操盘舆论，也可直接推进至下一赛程节点。</p>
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
        ${(r.revenge ?? []).map((text) => `<small>${esc(text)}</small>`).join("")}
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
        <p class="card-desc">疲劳 −${lw.fatiguePenalty} · 错位 ${lw.positionLoss || 0} · 备战 ${lw.prep || 0}</p>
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

  const recentNews = s.news.slice().reverse();
  const privateNews = recentNews
    .filter((n) => n.kind === "board" || n.tag === "内部密件")
    .slice(0, 5);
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
                              <button class="mini-btn" ${dl.paused || l.buyout || Engine.isReleaseClauseTarget(l.target) || dl.hoursLeft < 0.5 ? "disabled" : ""} data-act="deadline-edit" data-line="${l.id}" data-kind="loan">${l.buyout ? "已改租" : "改租 −30m"}</button>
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
  const cupCard = s.cupRun
    ? `<div class="card emerald-top">
        <div class="card-kicker"><span>${esc(s.cupRun.name)}晋级树</span><span class="tag ${s.cupRun.won ? "amber" : s.cupRun.eliminated ? "rose" : "emerald"} mono">${s.cupRun.won ? "夺冠" : s.cupRun.eliminated ? "已出局" : "进行中"} · 累计 +€${s.cupRun.earnedM}M</span></div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:4px;">
          ${s.cupRun.nodes
            .map(
              (n) =>
                `<span class="tag ${n.status === "won" ? "emerald" : n.status === "lost" ? "rose" : ""}" title="${esc(n.opponent ? `${n.opponent} ${n.score}` : `T${String(n.round).padStart(2, "0")} · 奖金 €${n.prizeM}M`)}">${esc(n.label)} ${n.status === "won" ? "✓" : n.status === "lost" ? "✗" : `€${n.prizeM}M`}</span>`,
            )
            .join("")}
        </div>
      </div>`
    : "";

  const vipCard =
    [10, 11].includes(s.round) &&
    s.vipBoxReport &&
    s.vipBoxReport.season === s.season &&
    s.vipBoxReport.round === s.round
      ? `<div class="card ${s.vipBoxReport.result === "W" ? "emerald-top" : s.vipBoxReport.result === "L" ? "rose-top" : "amber-top"}">
          <div class="card-kicker"><span>VIP 包厢督战 · ${esc(s.vipBoxReport.stageLabel)}</span><span class="tag royal mono">${esc(s.vipBoxReport.matchLabel)}</span></div>
          <div style="display:flex;flex-direction:column;gap:4px;font-size:12px;">
            ${s.vipBoxReport.moments.map((m) => `<div>• ${esc(m)}</div>`).join("")}
          </div>
          <p class="card-desc" style="margin-top:6px;font-style:italic;color:var(--navy);">包厢侧写：${esc(s.vipBoxReport.bossLine)}</p>
        </div>`
      : "";
  const fm = Engine.fanMoodMeta(s);
  const fanFeed = Array.isArray(s.fanFeed) ? s.fanFeed : [];
  const fanFeedCard = `<div class="card navy-top">
      <div class="card-kicker"><span>球迷论坛 · 回旋镖热评</span><span class="tag ${fm.tagCls}" title="${esc(fm.tip)}">${esc(fm.label)}</span></div>
      ${
        fanFeed.length
          ? `<div style="display:flex;flex-direction:column;gap:6px;">
              ${fanFeed
                .slice(0, 4)
                .map(
                  (
                    f,
                  ) => `<div style="font-size:11.5px;border-bottom:1px dashed var(--line);padding-bottom:4px;">
                    <strong>${esc(f.handle)}</strong> <span class="tag ${f.kind === "boomerang" ? "emerald" : f.kind === "dunk" || f.kind === "roast" ? "rose" : ""}">${esc(f.tag)}</span>${f.season && f.round ? ` <span class="mono" style="font-size:10px;color:var(--muted-light);">S${f.season}·T${String(f.round).padStart(2, "0")}</span>` : ""}
                    <div style="color:var(--muted);margin-top:2px;">${esc(f.text)}</div>
                  </div>`,
                )
                .join("")}
            </div>`
          : `<p class="card-desc" style="margin:0;">${esc(fm.tip)}。重磅引援、冲突决策或强赛果将牵动看台风向。</p>`
      }
    </div>`;

  const intakeCard =
    s.round === 9 && s.director.intake?.length
      ? `<section class="card emerald-top sp-card">
          <div class="card-kicker"><span>T09 年度青训揭晓</span><span class="tag emerald">${s.director.intake.length} 名新星待拍板</span></div>
          ${s.director.intake
            .map(
              (p) => `<div class="row-item sub"><div class="row-left">
                <strong>${esc(p.name)} <span class="tag">${p.age}岁 · ${esc(p.position)}</span> <span class="tag emerald">${esc(p.intakeType)}</span></strong>
                <small class="mono">能力 ${p.ability} / 潜力 ${Engine.prospectPotentialText(p)} · 周薪 €${p.wage_k}K</small>
                <div class="btn-row">
                  ${[
                    ["first", "提拔一队", "pri"],
                    ["keep", "五年长约", ""],
                    ["sell", "出售 €" + prospectSaleValue(p) + "M", "warn"],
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
  const routeInfo = {
    媒体施压: {
      btn: "召开公关发布会",
      desc: "主帅正借媒体向总监施压，可凭高星公关召开危机发布会反制（成功话语权 −15）。",
    },
    更衣室逼宫: {
      btn: "联合长约队长",
      desc: "主帅正拉拢更衣室嫡系施压，可联合合同 ≥2 年的队长稳住局面（成功话语权 −15）。",
    },
    越级索权: {
      btn: "呈交引援与财务报表",
      desc: "主帅绕过总监向老板告状，若本季引援正收益且 FFP 非负可携报表当场反杀（话语权 −15）。",
    },
  };
  const conflictCard = route
    ? `<section class="card rose-top">
        <div class="card-kicker"><span>主帅冲突路线预警</span><span class="tag rose">${esc(route)}</span></div>
        <p class="card-desc">${esc(routeInfo[route]?.desc || "")}</p>
        <button class="mini-btn pri block" ${s.ap < (s.career.director.skills?.press ? 0.5 : 1) ? "disabled" : ""} data-act="counter-route">${esc(routeInfo[route]?.btn || "反制")} · ${s.career.director.skills?.press ? "0.5" : "1"} AP</button>
      </section>`
    : "";

  const backupCard = (() => {
    if (!s.coach) return "";
    if (s.director.backup) {
      const locked = Engine.coachMarket(s).find(
        (c) => c.coach_id === s.director.backup,
      );
      return `<section class="card violet-top">
        <div class="net-locked-banner">
          <div>
            <strong>已秘密锁定备胎主帅${locked ? " · " + esc(locked.name) : ""}</strong>
            <div style="font-size:11px;color:var(--muted);margin-top:2px;">正式聘用时初始关系提升至 77（常规 62），换帅无缝衔接。</div>
          </div>
          <span class="tag violet">意向已锁定</span>
        </div>
      </section>`;
    }
    const candidates = Engine.coachMarket(s).slice(0, 3);
    if (!candidates.length) return "";
    return `<section class="card violet-top sp-card">
      <details class="ui-fold">
        <summary>
          <span class="fold-left">
            ${icon("shield", "ico-sm")}
            <span>私下接洽自由身主帅</span>
            <span class="tag violet">1 AP · 备胎筹划</span>
          </span>
        </summary>
        <div class="fold-body">
          <div class="net-risk-bar">
            ${icon("alert", "ico-sm")}
            <span>提前锁定意向后，正式聘用初始关系 <strong>77</strong>（常规 62）；⚠ 若队内存在未排查内鬼，2 回合后存在 <strong>85%</strong> 泄密风险（现帅关系归 0 · 信任 −12 · 更衣室 −20）。</span>
          </div>
          <div class="net-coach-grid">
            ${candidates
              .map((c) => {
                const fam = Engine.tacticalFamily(c.tactic);
                const fitPct = Math.round(
                  Engine.tacticFit({ ...s, coach: c }) * 100,
                );
                return `<div class="net-coach-card">
                  <div class="net-coach-top">
                    <strong>${esc(c.name)}</strong>
                    <span class="tag ${fitPct >= 75 ? "emerald" : fitPct >= 65 ? "royal" : "amber"} mono">适配 ${fitPct}%</span>
                  </div>
                  <div class="net-coach-meta">
                    <span class="tag royal">${esc(fam)} · ${esc(Engine.coachFormationCode(c))}</span>
                    <span class="mono">执教 <strong>${c.ability}</strong> · €${round1(c.asking_wage_m_year)}M/年</span>
                  </div>
                  <button class="mini-btn pri" ${s.ap < 1 ? "disabled" : ""} data-act="backup" data-id="${esc(c.coach_id)}">${s.ap < 1 ? "AP 不足" : "密谈锁定 · 1 AP"}</button>
                </div>`;
              })
              .join("")}
          </div>
        </div>
      </details>
    </section>`;
  })();

  const urgentNetwork = renderNetworkUrgent(s);
  const rvBrief = s.coach ? Engine.ensureRival(s) : null;
  const rivalBriefCard =
    s.coach && rvBrief?.lastMove && rvBrief.lastMove.round === s.round
      ? (() => {
          const mv = rvBrief.lastMove;
          const pMeta = Engine.coachPersonaOf(s.coach);
          const topCls =
            mv.tone === "danger"
              ? "rose-top"
              : mv.tone === "warn"
                ? "amber-top"
                : "navy-top";
          return `<div class="card ${topCls}">
            <div class="card-kicker">
              <span>${icon("alert", "ico-sm")} 对手落子简报 · ${esc(s.coach.name)}（${esc(pMeta.name)}）</span>
              <span class="tag ${rvBrief.dirt.length ? "rose" : "royal"} mono">对手暗牌 ${rvBrief.dirt.length}/${Engine.COACH_DIRT_CAP} · 警觉 ${rvBrief.heat}</span>
            </div>
            <div class="card-title" style="font-size:13px;">${esc(mv.headline)}</div>
            <p class="card-desc" style="margin-bottom:6px;">${esc(mv.detail)}</p>
            <div class="btn-row" style="margin-top:0;">
              <button class="mini-btn pri" data-act="goto-tab" data-tab="staff">前往权力中心拆招</button>
              ${rvBrief.dirt.length ? `<button class="mini-btn warn" ${s.ap < 1 || s.apUsesThisRound?.scout_coach_dirt ? "disabled" : ""} data-act="ap-scout-coach-dirt">侦查底牌 · 1 AP</button>` : ""}
            </div>
          </div>`;
        })()
      : "";
  const sabPlayer = Engine.sabotagedPlayer(s);
  const sabotageCard = sabPlayer
    ? (() => {
        const favorCard = Engine.listLeverage(s).find(
          (c) => c.code === "favor_coach_owe" || c.code === "favor_locker_owe",
        );
        return `<div class="card rose-top">
          <div class="card-kicker">
            <span>${icon("alert", "ico-sm")} 主帅用人使绊 · 新援遭雪藏</span>
            <span class="tag rose">待破局</span>
          </div>
          <div class="card-title" style="font-size:13px;">${esc(s.coach.name)} 正刻意雪藏你签下的 ${esc(sabPlayer.name)}！</div>
          <p class="card-desc" style="margin-bottom:6px;">该新援当前无法进入比赛阵容并正沦为对手的“水货引援”黑料素材，请选择破局方式：</p>
          <div class="choice-list" style="margin-top:0;">
            <button class="choice-btn ${favorCard ? "leverage-choice" : ""}" ${favorCard ? "" : "disabled"} data-act="resolve-sabotage" data-mode="card">
              ① 亮牌无损解禁${favorCard ? `（消耗「${esc(favorCard.title)}」）` : "（需持有主帅投名状或更衣室誓言）"}
              <small>0 AP · 强制解禁首发 · 更衣室 +4 · 不伤老板信任</small>
            </button>
            <button class="choice-btn" ${s.ap < 1 ? "disabled" : ""} data-act="resolve-sabotage" data-mode="media">
              ② 公关反咬主帅浪费俱乐部资产（−1 AP）
              <small>立刻解禁 + 顺手销毁主帅手里 1 张水货黑料 · 主帅话语权 −6 · 关系 −10</small>
            </button>
            <button class="choice-btn" ${s.ap < 1 ? "disabled" : ""} data-act="resolve-sabotage" data-mode="board">
              ③ 请主席出面强压解禁（−1 AP）
              <small>立刻解禁新援 · 老板信任 −4 · 主帅关系 −8</small>
            </button>
          </div>
        </div>`;
      })()
    : "";

  const openProposals = Engine.isWindowOpen(s)
    ? Engine.ensurePoliticalProposals(s).filter((x) => x.status === "open")
    : [];
  const proposalPromptCard = openProposals.length
    ? `<div class="card amber-top">
        <div class="card-kicker">
          <span>${icon("briefcase", "ico-sm")} 本窗政治转会提案待批</span>
          <span class="tag amber mono">${openProposals.length} 份未表态</span>
        </div>
        <p class="card-desc" style="margin-bottom:6px;">包含主帅钦点、主席点名、球探遗珠、经纪暗门与队内清洗。<strong>关窗前若对主帅/主席提案装瞎不表态，将自动触发冷处理追责！</strong></p>
        <button class="mini-btn pri block" data-act="goto-proposals">前往政治提案桌拍板 ${icon("arrowRight", "ico-sm")}</button>
      </div>`
    : "";

  const grudge = s.career?.director?.grudgeClub;
  const grudgeCard =
    grudge && grudge.clubId !== s.clubId && grudge.settledSeason !== s.season
      ? `<div class="card rose-top">
          <div class="card-kicker"><span>跨队宿敌恩怨</span><span class="tag rose">待复仇</span></div>
          <p class="card-desc" style="margin:0;">曾将你罢免的旧主 <strong>${esc(grudge.clubName)}</strong> 仍在足坛版图中。联赛正面击败老东家将触发「复仇德比大捷」（声望 +5 · 信任 +4 · 看台升档）！</p>
        </div>`
      : "";

  const v35 = Engine.ensureV35(s);
  const hasDirtCard = Engine.listLeverage(s).some((c) => c.kind === "dirt");
  const envoyCard = v35.envoy?.active
    ? `<div class="card rose-top">
        <div class="card-kicker">
          <span>${icon("alert", "ico-sm")} 第三幕危机 · 董事会空降顾问</span>
          <span class="tag rose mono">影响力 ${v35.envoy.clout}/100</span>
        </div>
        <div class="card-title" style="font-size:13px;">${esc(v35.envoy.name)}（${esc(v35.envoy.roleTitle)}）试图架空你</div>
        <p class="card-desc" style="margin-bottom:6px;">每回合影响力持续上涨，听证会前若达到 ≥ 55 将拉偏「俱乐部主席」票仓！</p>
        <div class="btn-row" style="margin-top:0;">
          <button class="mini-btn pri" ${s.ap < 1 || !s.coach || (s.coach.relation || 0) < 60 ? "disabled" : ""} data-act="envoy-rally">联帅抗顾问 · 1 AP</button>
          <button class="mini-btn warn" ${hasDirtCard ? "" : "disabled"} data-act="envoy-expose" data-mode="dirt">亮把柄掀翻 · 0 AP</button>
          <button class="mini-btn" ${s.ap < 1 || ((s.staff?.cfo?.level || 1) < 2 && (s.staff?.chief_scout?.level || 1) < 2) ? "disabled" : ""} data-act="envoy-expose" data-mode="audit">高星数据驱逐 · 1 AP</button>
        </div>
      </div>`
    : "";

  const agentUltCard = v35.agentUltimatum?.active
    ? `<div class="card rose-top">
        <div class="card-kicker">
          <span>${icon("alert", "ico-sm")} 第二幕危机 · 超级经纪人联手施压</span>
          <span class="tag rose">${esc(v35.agentUltimatum.agencyName)}</span>
        </div>
        <div class="card-title" style="font-size:13px;">${esc(v35.agentUltimatum.boss)} 挟旗下球员逼宫！</div>
        <p class="card-desc" style="margin-bottom:6px;">${esc(v35.agentUltimatum.summary)}（拖到下回合将触发更衣室动荡 −4）</p>
        <div class="btn-row" style="margin-top:0;">
          <button class="mini-btn pri" ${Engine.usableCash(s) < Engine.AGENT_ULTIMATUM_PAY_FEE ? "disabled" : ""} data-act="agent-ultimatum" data-mode="pay">支付安抚佣金 €${Engine.AGENT_ULTIMATUM_PAY_FEE}M</button>
          <button class="mini-btn warn" ${hasDirtCard ? "" : "disabled"} data-act="agent-ultimatum" data-mode="dirt">亮把柄反杀 · 0 成本</button>
          <button class="mini-btn" data-act="agent-ultimatum" data-mode="defy">强硬回绝（更衣室 −5）</button>
        </div>
      </div>`
    : "";

  const adv = Engine.activeAdversary(s);
  const activeBets = Engine.activeTransferBets(s);
  const seasonBetsCount = v35.bets.filter((b) => b.createdSeason === s.season).length;
  const informantOn = Engine.hasActiveInformant(s);
  const latestIntel = v35.informantReports?.[0];
  const wk = Engine.currentWindowKey(s);
  const fakeUsed = v35.fakeBidWindowKey === wk ? v35.fakeBidCount : 0;
  const v35SideCard = `<div class="card ${adv.badgeCls === "rose" ? "rose-top" : adv.badgeCls === "amber" ? "amber-top" : "royal-top"}">
      <div class="card-kicker">
        <span>${icon("shield", "ico-sm")} ${esc(adv.stageLabel)}</span>
        <span class="tag ${adv.badgeCls}">${Engine.hasGoldenEye(s) ? "点石成金光环" : esc(adv.kind === "board_envoy" ? "顾问压境" : adv.kind === "super_agent" ? "经纪寡头" : "将帅对峙")}</span>
      </div>
      <div style="font-size:12px;font-weight:700;color:var(--navy);margin-bottom:2px;">${esc(adv.title)}</div>
      <p class="card-desc" style="margin-bottom:6px;">${esc(adv.subtitle)}</p>
      ${
        activeBets.length
          ? `<div style="border-top:1px dashed var(--line);padding-top:6px;margin-top:4px;margin-bottom:6px;">
              <div style="font-size:11px;font-weight:700;color:var(--navy);margin-bottom:3px;">进行中转会军令状（${activeBets.length} 份 · 本季立约 ${seasonBetsCount}/${Engine.TRANSFER_BET_SEASON_CAP}）</div>
              ${activeBets
                .map(
                  (b) =>
                    `<div style="font-size:11px;color:var(--muted);margin-bottom:2px;">• <strong>${esc(b.playerName)}</strong>（${b.mode === "impact" ? "即战力" : "2季增值"}）：${esc(b.goalLabel)}</div>`,
                )
                .join("")}
            </div>`
          : ""
      }
      ${
        v35.persistentFlops?.length
          ? `<div style="font-size:11px;color:var(--rose);margin-bottom:6px;">⚠ 跨季遗留水货核弹：${v35.persistentFlops.map((f) => esc(f.playerName)).join("、")}（下季听证会仍会被反咬）</div>`
          : ""
      }
      <div style="border-top:1px dashed var(--line);padding-top:6px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
          <span style="font-size:11px;font-weight:700;color:var(--navy);">${icon("sparkle", "ico-sm")} 御用线人 & 媒体烟雾弹</span>
          <span class="tag ${informantOn ? "emerald" : ""}">${informantOn ? esc(v35.informantName) : "未聘请"}</span>
        </div>
        ${latestIntel ? `<p class="card-desc" style="margin:0 0 6px;font-size:11px;"><strong>最新密报 · ${esc(latestIntel.title)}</strong>：${esc(latestIntel.text)}</p>` : `<p class="card-desc" style="margin:0 0 6px;font-size:11px;">€${Engine.INFORMANT_SEASON_FEE}M 买通名记线人：每轮自动破译主帅暗牌、提前验货高潜目标并降低烟雾弹被抓风险。</p>`}
        <div class="btn-row" style="margin-top:0;">
          ${!informantOn ? `<button class="mini-btn pri" ${Engine.usableCash(s) < Engine.INFORMANT_SEASON_FEE || s.gameOver ? "disabled" : ""} data-act="hire-informant">聘请线人 · €${Engine.INFORMANT_SEASON_FEE}M</button>` : ""}
          ${Engine.isWindowOpen(s) ? `<button class="mini-btn warn" ${s.ap < 1 || fakeUsed >= 2 || s.gameOver ? "disabled" : ""} data-act="fake-bid-rival">放风抬价坑死敌 · 1 AP (${fakeUsed}/2)</button>` : ""}
        </div>
      </div>
    </div>`;

  const turnRecapItems =
    s.director?.turnRecap?.round === s.round &&
    Array.isArray(s.director.turnRecap.items) &&
    s.director.turnRecap.items.length
      ? s.director.turnRecap.items
      : [];
  const turnRecapCard = turnRecapItems.length
    ? `<div class="recap-banner">
        <div class="card-kicker" style="margin-bottom:3px;">
          <span style="color:var(--rose);font-weight:700;">${icon("alert", "ico-sm")} 本回合交接变动说明</span>
          <span class="tag rose">原因透明</span>
        </div>
        ${turnRecapItems.map((it) => `<div style="margin-top:2px;">• ${esc(it)}</div>`).join("")}
      </div>`
    : "";

  const onboardingStrip =
    s.season === 1 && !s.scenario && !App.hideGuide && !s.gameOver
      ? (() => {
          const step1Done =
            Engine.listLeverage(s).some((c) => c.kind === "dirt") ||
            Engine.hasActiveInformant(s);
          const step2Done =
            (s.seasonStats?.bought || 0) > 0 ||
            (s.director?.proposals?.items || []).some((x) => x.status !== "open");
          const step3Done =
            !!s.director?.hearing ||
            s.director?.impeachUsedSeason === s.season ||
            Object.values(Engine.ensureRival(s).lobbyCounts || {}).some(
              (n: any) => Number(n) > 0,
            );
          return `<div class="onboarding-strip">
            <div class="card-kicker" style="margin-bottom:2px;">
              <span style="color:var(--navy);font-weight:800;">${icon("compass", "ico-sm")} 总监上手 3 步核心循环（第 1 季指引）</span>
              <button type="button" class="mini-btn" style="padding:2px 8px;font-size:10.5px;" data-act="dismiss-guide">收起引导</button>
            </div>
            <div class="onboarding-steps">
              <div class="onboarding-step ${step1Done ? "is-done" : ""}">
                <strong>${step1Done ? "✓ " : "① "}攒把柄 & 雇线人</strong>
                <span style="color:var(--muted);">去「权力中心」暗查抓主帅把柄，或在右侧雇 €2M 线人破译暗牌。</span>
                ${!step1Done ? `<button class="mini-btn pri" data-act="goto-tab" data-tab="staff">去权力中心暗查 →</button>` : `<span class="tag emerald" style="align-self:flex-start;">已完成</span>`}
              </div>
              <div class="onboarding-step ${step2Done ? "is-done" : ""}">
                <strong>${step2Done ? "✓ " : "② "}批转会提案 & 立军令状</strong>
                <span style="color:var(--muted);">${Engine.isWindowOpen(s) ? "夏窗已开！审批政治提案、用媒体逼宫压价，签人后立军令状赢光环。" : "T03 夏窗开启后，点击左侧「转会提案」拍板引援并押注军令状。"}</span>
                ${!step2Done && Engine.isWindowOpen(s) ? `<button class="mini-btn pri" data-act="goto-proposals">去转会提案桌 →</button>` : step2Done ? `<span class="tag emerald" style="align-self:flex-start;">已完成</span>` : `<span class="tag" style="align-self:flex-start;">T03 夏窗解锁</span>`}
              </div>
              <div class="onboarding-step ${step3Done ? "is-done" : ""}">
                <strong>${step3Done ? "✓ " : "③ "}游说 5 席 & 听证翻盘</strong>
                <span style="color:var(--muted);">提前游说 5 席董事锁定票仓；T05 起可主动弹劾主帅，亮把柄当庭反杀！</span>
                ${!step3Done ? `<button class="mini-btn pri" data-act="goto-tab" data-tab="staff">去权力中心抢票 →</button>` : `<span class="tag emerald" style="align-self:flex-start;">已上手</span>`}
              </div>
            </div>
          </div>`;
        })()
      : "";

  const urgentItemsCount =
    s.inboxEvents.length +
    (deadlineCard ? 1 : 0) +
    (urgentNetwork ? 1 : 0) +
    (intakeCard ? 1 : 0) +
    (conflictCard ? 1 : 0) +
    (sabotageCard ? 1 : 0) +
    (envoyCard ? 1 : 0) +
    (agentUltCard ? 1 : 0);

  return `
    <div class="inbox-layout">
      <div class="inbox-main">
        ${turnRecapCard}
        ${onboardingStrip}
        ${envoyCard}
        ${agentUltCard}
        ${sabotageCard}

        <div class="inbox-tier-hd">
          <span>${icon("inbox", "ico-sm")} 今日必办 · 危机、事件与提案</span>
          <span class="tag ${urgentItemsCount ? "amber" : "emerald"}">${urgentItemsCount ? `${urgentItemsCount} 项待拍板` : "当前无阻塞"}</span>
        </div>
        ${deadlineCard}
        ${renderTour(s)}
        ${urgentNetwork}
        ${intakeCard}
        ${conflictCard}
        ${eventCards}
        ${proposalPromptCard}
        ${rivalBriefCard}
        ${grudgeCard}
        ${phaseCard}
        ${calmCard}
        ${renderApBox(s)}
        ${matchCard}
        ${vipCard}

        <div class="inbox-tier-hd">
          <span>${icon("handshake", "ico-sm")} 常驻工具 · 外交 / 备胎 / 智囊</span>
          <span class="tag">默认收起 · 按需展开</span>
        </div>
        ${renderNetworkTools(s)}
        ${coachContactCard(s)}
        ${
          aiStrip
            ? `<details class="card ui-fold" data-fold="inbox-ai"><summary><span class="fold-left">${icon("sparkle", "ico-sm")} <span>可选 AI 总监智囊与办公室面谈</span><span class="tag royal">${App.aiConfig.enabled && App.aiConfig.apiKey ? "LLM 实时" : "离线雷达"}</span></span></summary><div class="fold-body">${aiStrip}</div></details>`
            : ""
        }
      </div>
      <div class="inbox-side">
        ${summaryCard}
        ${v35SideCard}
        ${renderBoardSeatsRadar(s)}
        ${renderLeverageBox(s, true)}
        <details class="card ui-fold"><summary><span class="fold-left">${icon("lock", "ico-sm")} <span>俱乐部内部密件</span><span class="tag ${privateNews.length ? "amber" : ""}">${privateNews.length} 条</span></span></summary>
          <div class="fold-body">
            ${
              privateNews.length
                ? privateNews
                    .map(
                      (n) =>
                        `<div class="row-item sub"><div class="row-left"><strong>${esc(n.title)}</strong><small>${esc(n.text)}</small></div></div>`,
                    )
                    .join("")
                : `<p class="card-desc" style="margin:0;">暂无内部密件。经纪人情报、内鬼线索与老板密令将归档于此。</p>`
            }
          </div>
        </details>
        ${careerPanel(s)}
        <details class="card ui-fold" data-fold="inbox-news">
          <summary>
            <span class="fold-left">
              ${icon("inbox", "ico-sm")}
              <span>论坛、杯赛、进度与历史动态</span>
              <span class="tag mono">${s.news.length} 条</span>
            </span>
          </summary>
          <div class="fold-body" style="display:flex;flex-direction:column;gap:8px;">
            ${renderCareerProgress(s)}
            ${cupCard}
            ${fanFeedCard}
            <div class="news-list">${newsHtml || '<div class="card" style="text-align:center;color:var(--muted);">暂无新动态</div>'}</div>
          </div>
        </details>
      </div>
    </div>`;
}
