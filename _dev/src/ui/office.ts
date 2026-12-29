/* ============================================================
 * 总监办公室 / 求职中心 · FM27 暖砂森绿统一界面渲染器
 * - 100% 复用 directorDesk(s, page) 动作表（零业务逻辑重复，零双端分叉）
 * - 所有动作按钮均保持 data-act="office-item" data-index="i" 且 textContent 紧贴 item.label 起始
 * ============================================================ */

class OfficeBag {
  items: DeskItem[];
  used: Set<number> = new Set();

  constructor(items: DeskItem[]) {
    this.items = items;
  }

  takePage(page: string): number {
    const idx = this.items.findIndex(
      (it, i) => !this.used.has(i) && it.page === page,
    );
    if (idx >= 0) this.used.add(idx);
    return idx;
  }

  takeLabel(label: string, actionOnly = false): number {
    const idx = this.items.findIndex(
      (it, i) =>
        !this.used.has(i) &&
        it.label === label &&
        (!actionOnly || !!(it.run || it.page)),
    );
    if (idx >= 0) this.used.add(idx);
    return idx;
  }

  takePrefix(prefix: string, actionOnly = false): number {
    const idx = this.items.findIndex(
      (it, i) =>
        !this.used.has(i) &&
        it.label.startsWith(prefix) &&
        (!actionOnly || !!(it.run || it.page)),
    );
    if (idx >= 0) this.used.add(idx);
    return idx;
  }

  takePred(fn: (item: DeskItem, index: number) => boolean): number {
    const idx = this.items.findIndex((it, i) => !this.used.has(i) && fn(it, i));
    if (idx >= 0) this.used.add(idx);
    return idx;
  }

  consumeNote(labelOrPrefix: string, exact = false): boolean {
    const idx = this.items.findIndex(
      (it, i) =>
        !this.used.has(i) &&
        !it.run &&
        !it.page &&
        (exact ? it.label === labelOrPrefix : it.label.startsWith(labelOrPrefix)),
    );
    if (idx >= 0) {
      this.used.add(idx);
      return true;
    }
    return false;
  }

  remaining(): { item: DeskItem; index: number }[] {
    const out: { item: DeskItem; index: number }[] = [];
    this.items.forEach((item, index) => {
      if (!this.used.has(index)) out.push({ item, index });
    });
    return out;
  }
}

/* ---------- 通用按钮 / 瓷砖 / 面包屑构建器 ---------- */
// 注意：按钮内 SVG 图标 textContent 为空，且在 label 之前绝不插入空白，保证 textContent.startsWith(item.label) 恒成立。
function officeItemButton(
  items: DeskItem[],
  idx: number,
  opts?: {
    cls?: string;
    ico?: string;
    sub?: string;
    right?: string;
    hideArrow?: boolean;
  },
): string {
  if (idx < 0 || !items[idx]) return "";
  const item = items[idx];
  const cls = opts?.cls ? " " + opts.cls : "";
  const prefix = opts?.ico ? icon(opts.ico, "ico-sm") : "";
  const subHtml = opts?.sub
    ? `<span class="office-act-sub">${opts.sub}</span>`
    : "";
  const rightHtml = opts?.right
    ? opts.right
    : opts?.hideArrow
      ? ""
      : `<span class="office-act-arrow">${icon(item.page ? "chevronRight" : "arrowRight", "ico-sm")}</span>`;
  return `<button type="button" class="office-action${cls}" data-act="office-item" data-index="${idx}">${prefix}<span class="office-act-main"><span class="office-act-label">${esc(item.label)}</span>${subHtml}</span>${rightHtml}</button>`;
}

function officeTileButton(
  items: DeskItem[],
  idx: number,
  opts: {
    ico: string;
    tone?: "navy" | "royal" | "emerald" | "amber" | "rose" | "violet";
    badge?: string;
    badgeCls?: string;
    desc: string;
    footLeft?: string;
    footRight?: string;
  },
): string {
  if (idx < 0 || !items[idx]) return "";
  const item = items[idx];
  const toneCls = opts.tone ? " tone-" + opts.tone : "";
  const badgeHtml = opts.badge
    ? `<span class="tag ${opts.badgeCls || ""}">${opts.badge}</span>`
    : "";
  return `<button type="button" class="office-action office-tile${toneCls}" data-act="office-item" data-index="${idx}"><span class="office-tile-top"><span class="office-tile-head"><span class="office-tile-ico">${icon(opts.ico)}</span><span class="office-tile-title">${esc(item.label)}</span></span>${badgeHtml}</span><span class="office-tile-desc">${opts.desc}</span><span class="office-tile-foot"><span>${opts.footLeft || ""}</span><span class="office-act-arrow">${opts.footRight ? esc(opts.footRight) : ""}${icon("chevronRight", "ico-sm")}</span></span></button>`;
}

function officeCrumbBar(
  crumbs: { label: string; page?: string }[],
  rightHtml = "",
): string {
  const hasRightBack = rightHtml.includes('data-act="office-item"');
  const parts = crumbs
    .map((c, idx) => {
      const isLast = idx === crumbs.length - 1 || !c.page;
      const item = isLast
        ? `<span class="office-crumb-cur">${esc(c.label)}</span>`
        : `<button type="button" class="office-crumb-link" data-act="office-page" data-page="${esc(c.page)}">${idx === 0 && !hasRightBack ? icon("chevronLeft", "ico-sm") : ""}${esc(c.label)}</button>`;
      return idx === 0
        ? item
        : `<span class="office-crumb-sep">/</span>${item}`;
    })
    .join("");
  return `<div class="office-crumb-bar"><div class="office-crumbs">${parts}</div>${rightHtml}</div>`;
}

function renderOfficeFallback(bag: OfficeBag): string {
  const rest = bag.remaining();
  if (!rest.length) return "";
  const rows = rest
    .map(({ item, index }) => {
      if (!item.run && !item.page)
        return `<div class="office-note">${esc(item.label)}</div>`;
      return officeItemButton(bag.items, index);
    })
    .join("");
  return `<div class="stack-col">${rows}</div>`;
}

/* ---------- 收件箱顶部「总监办公室」统一入口条 ---------- */
function renderOfficeLaunch(s): string {
  const op = clubOperations(s);
  const pendingBid = op.bids?.at(-1);
  const hasBidVote = !!(pendingBid && !pendingBid.decision);
  const pendingRequests = s.squad.filter(
    (p) => p.exitRequest || p.payClaim || p.retirement,
  ).length;
  const injuredCount = s.squad.filter((p) => p.injuredRounds > 0).length;
  const badges: string[] = [];
  if (hasBidVote) badges.push('<span class="tag amber">收购待表决</span>');
  if (pendingRequests > 0)
    badges.push(`<span class="tag rose">${pendingRequests} 项诉求</span>`);
  if (injuredCount > 0)
    badges.push(`<span class="tag royal">${injuredCount} 伤员</span>`);
  const subText = `全球 16 联赛动态 · 荣誉历史馆 · 辞职求职 · 长期规划`;
  return `<button type="button" class="office-launch" data-act="office-page" data-page="home">
    <span class="office-launch-left">
      <span class="office-launch-ico">${icon("briefcase")}</span>
      <span class="office-launch-text">
        <span class="office-launch-title">总监办公室${badges.join("")}</span>
        <span class="office-launch-sub">${subText}</span>
      </span>
    </span>
    <span class="office-launch-right">进入 ${icon("chevronRight", "ico-sm")}</span>
  </button>`;
}

/* ============================================================
 * 1. 总览页（home）
 * ============================================================ */
function renderOfficeHome(s, bag: OfficeBag): string {
  const sim = footballWorld(s);
  const op = clubOperations(s);
  const arch = ownerArchetype(s);
  const totalLv = (Object.keys(facilityRules) as FacilityId[]).reduce(
    (sum, k) => sum + facilityLevel(s, k),
    0,
  );
  const maxLv = (Object.keys(facilityRules) as FacilityId[]).reduce(
    (sum, k) => sum + facilityRules[k].costs.length,
    0,
  );
  const buildingCount = Object.keys(op.building ?? {}).length;
  const pendingBid = op.bids?.at(-1);
  const hasBidVote = !!(pendingBid && !pendingBid.decision);
  const activeRequests = s.squad.filter(
    (p) => p.exitRequest || p.payClaim || p.retirement,
  ).length;
  const injuredCount = s.squad.filter((p) => p.injuredRounds > 0).length;
  const rosterCount = currentRoster(s).length;
  const moveCount = (sim.moves ?? []).length;
  const plan = currentPlan(s, op);
  const h = heritage(s);
  let trophyCount = 0;
  for (const comps of Object.values(h.champions ?? {})) {
    for (const team of Object.values(comps)) if (team === s.clubId) trophyCount++;
  }

  const alerts: string[] = [];
  if (hasBidVote) {
    alerts.push(
      `<div class="office-callout">${icon("alert", "ico-sm")}<span><strong>收购提案待表决</strong>：${esc(pendingBid.buyer)} 拟注资 €${pendingBid.cash}M，请前往「俱乐部建设与经营」表决。</span></div>`,
    );
  }
  if (activeRequests > 0) {
    alerts.push(
      `<div class="office-callout rose">${icon("users", "ico-sm")}<span><strong>队内 ${activeRequests} 名球员有待处理诉求</strong>（加薪 / 离队 / 退役计划），请前往「转会与球员生涯」处理。</span></div>`,
    );
  }
  if (injuredCount > 0) {
    alerts.push(
      `<div class="office-callout royal">${icon("medical", "ico-sm")}<span><strong>当前 ${injuredCount} 名伤员在册</strong>，可在「大名单与医疗」安排手术、康复或评估复出。</span></div>`,
    );
  }

  const levCount = listLeverage(s).length;
  const rvInfo = s.coach ? ensureRival(s) : null;
  const hearingNow = activeHearing(s);
  const tiles = [
    officeTileButton(bag.items, bag.takePage("intrigue"), {
      ico: "shield",
      tone: hearingNow || rvInfo?.dirt.length ? "rose" : "amber",
      badge: hearingNow
        ? "听证进行中"
        : rvInfo?.dirt.length
          ? `被握 ${rvInfo.dirt.length} 料`
          : `筹码 ${levCount}/${LEVERAGE_CAP}`,
      badgeCls: hearingNow || rvInfo?.dirt.length ? "rose" : "amber",
      desc: "查看把柄/人情/把债手牌、侦查主帅暗牌、庭前游说 5 席、发起紧急弹劾与切换日常托管。",
      footLeft: s.coach
        ? `对手警觉 ${rvInfo?.heat ?? 0}/100`
        : "权力筹码与托管设置",
    }),
    officeTileButton(bag.items, bag.takePage("league"), {
      ico: "globe",
      tone: "royal",
      badge: `${LEAGUES.length} 联赛`,
      badgeCls: "royal",
      desc: "查看八国两级联赛实时积分榜、各队阵容主帅、逐轮战报与足坛成交。",
      footLeft: moveCount ? `近期 ${moveCount} 笔转会成交` : "世界赛历同步运转",
    }),
    officeTileButton(bag.items, bag.takePage("jobs"), {
      ico: "briefcase",
      tone: "navy",
      badge: `声望 ${s.career.reputation}`,
      badgeCls: "emerald",
      desc: "复盘历次执教任期与引援收益，支持主动辞职后跨国竞聘新东家。",
      footLeft: `已历 ${sim.terms.length} 段任期`,
    }),
    officeTileButton(bag.items, bag.takePage("ops"), {
      ico: "building",
      tone: hasBidVote ? "amber" : "emerald",
      badge: hasBidVote
        ? "收购待表决"
        : buildingCount
          ? `施工中 ${buildingCount}`
          : `设施 ${totalLv}/${maxLv}`,
      badgeCls: hasBidVote || buildingCount ? "amber" : "emerald",
      desc: "扩建球场与基地、调控主场票价、开拓海外市场、与董事会签署多年计划。",
      footLeft: plan
        ? `多年计划执行中（+€${plan.bonus}M）`
        : `票价：${ticketOptions[op.ticket ?? 1].label}`,
    }),
    officeTileButton(bag.items, bag.takePage("trade:home"), {
      ico: "transfer",
      tone: activeRequests ? "rose" : "royal",
      badge: activeRequests
        ? `待处理 ${activeRequests}`
        : isWindowOpen(s)
          ? "转会窗开"
          : "休窗期",
      badgeCls: activeRequests ? "rose" : isWindowOpen(s) ? "emerald" : "",
      desc: "向对手阵容主动询价、跟进经纪人施压、处理球员诉求、复盘球探初评。",
      footLeft: `已存 ${Object.keys(s.director.estimates ?? {}).length} 份球探初评`,
    }),
    officeTileButton(bag.items, bag.takePage("health"), {
      ico: "medical",
      tone: injuredCount ? "amber" : "emerald",
      badge: injuredCount ? `伤员 ${injuredCount}` : "全员健康",
      badgeCls: injuredCount ? "rose" : "emerald",
      desc: "管理联赛报名名单、本土与外援名额，为伤员制定保守、手术或强化康复方案。",
      footLeft: `已报 ${rosterCount}/${squadRules(s.league).size} 人`,
    }),
    officeTileButton(bag.items, bag.takePage("history"), {
      ico: "trophy",
      tone: "violet",
      badge: trophyCount ? `${trophyCount} 座奖杯` : `S${h.year}`,
      badgeCls: trophyCount ? "amber" : "violet",
      desc: "查阅历届冠军、主帅与转会纪录、队史最佳十一人、旧将反戈与三大王朝进度。",
      footLeft: "年度颁奖与荣誉殿堂",
    }),
  ].join("");

  return `
    <section class="card navy-top">
      <div class="card-kicker">
        <span class="fold-left">
          ${renderClubCrest(s.clubId, "sm", s.clubName)}
          <strong style="color:var(--navy);font-size:14px;">${esc(clubDisplayName(s.clubId, s.clubName))}</strong>
          <span class="tag royal">${esc(s.league)}</span>
          <span class="tag ${arch.tagCls}">${esc(arch.short)}</span>
        </span>
        <span class="tag emerald mono">声望 ${s.career.reputation}</span>
      </div>
      <div class="kv-grid mono">
        <div class="kv-box"><span>可用预算</span><strong style="color:var(--emerald);">€${usableCash(s)}M</strong></div>
        <div class="kv-box"><span>FFP 余量</span><strong style="color:${s.ffpMargin < 0 ? "var(--rose)" : "var(--navy)"};">${fmtEurSigned(s.ffpMargin)}</strong></div>
        <div class="kv-box"><span>设施建设</span><strong>${totalLv} / ${maxLv} 级</strong></div>
        <div class="kv-box"><span>联赛报名</span><strong>${rosterCount} / ${squadRules(s.league).size} 人</strong></div>
      </div>
    </section>
    ${alerts.join("")}
    <div class="section-heading"><span>办公职能模块</span><span>离线全功能可用</span></div>
    <div class="office-card-grid cols-3">${tiles}</div>
    ${renderOfficeFallback(bag)}
  `;
}

/* ============================================================
 * 2. 联赛与世界动态（league*）
 * ============================================================ */
function renderOfficeLeague(s, page: string, bag: OfficeBag): string {
  const sim = footballWorld(s);
  const parts = page.split(":");
  const league = parts[1];
  const team = parts[2];
  const section = parts[3];
  const rd = Number(parts[4]);

  // 2.1 全部联赛 + 近期成交
  if (!league) {
    const migratedNote = bag.consumeNote("旧档仅保留")
      ? `<div class="office-callout">${icon("alert", "ico-sm")}<span>旧档仅保留已记录的联赛，本季结束后开启全部联赛。</span></div>`
      : "";
    const leagueBtns = LEAGUES.map((l) => {
      const idx = bag.takePage("league:" + l);
      if (idx < 0) return "";
      const isMe = !sim.unemployed && s.league === l;
      const tier = isSecondTier(l) ? "次级联赛" : "顶级联赛";
      const count = sim.domestic?.groups?.[l]?.members?.length ?? 0;
      return `<button type="button" class="office-action office-league-btn ${isMe ? "is-current" : ""}" data-act="office-item" data-index="${idx}"><span class="office-league-top"><span class="office-act-label">${esc(l)}</span>${isMe ? '<span class="tag emerald">当前</span>' : `<span class="tag">${tier.slice(0, 2)}</span>`}</span><span class="office-league-meta mono">${count ? count + " 支球队" : tier}</span></button>`;
    }).join("");

    bag.consumeNote("近期成交", true);
    const moves = (sim.moves ?? []).slice(0, 10);
    const moveRows = moves.map((move) => {
      const label =
        move.name +
        " · " +
        CLUB_STYLE[move.from].short +
        " → " +
        CLUB_STYLE[move.to].short +
        " €" +
        move.fee +
        "M";
      bag.consumeNote(label, true);
      return `<div class="row-item sub">
        <div class="row-left">
          <strong>${esc(move.name)}</strong>
          <small>${renderClubCrest(move.from, "xs", CLUB_STYLE[move.from]?.short)} ${esc(CLUB_STYLE[move.from]?.short || move.from)} → ${renderClubCrest(move.to, "xs", CLUB_STYLE[move.to]?.short)} ${esc(CLUB_STYLE[move.to]?.short || move.to)}</small>
        </div>
        <span class="tag amber mono">€${move.fee}M</span>
      </div>`;
    });

    return `
      ${migratedNote}
      <section class="card royal-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("globe")} 世界联赛积分榜</span>
          <span class="tag royal mono">${LEAGUES.length} 联赛</span>
        </div>
        <p class="card-desc">选择任意国家联赛查看实时积分榜、各队主帅与阵容档案，点击赛果可复盘首发与进球。</p>
        <div class="office-league-grid">${leagueBtns}</div>
      </section>
      <section class="card amber-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("transfer")} 足坛近期成交</span>
          <span class="tag mono">${moves.length} 笔</span>
        </div>
        ${moveRows.length ? `<div class="office-grid-2">${moveRows.join("")}</div>` : '<div class="office-empty">本季尚无公开转会成交记录，窗口开启后各队将自主引援。</div>'}
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 消费顶部返回全部联赛按钮（放进面包屑栏）
  const backAllIdx = bag.takePage("league");

  // 2.2 俱乐部本季赛程 / 单场战报
  if (team && section === "games") {
    const teamName = historyName(team);
    const backTeamIdx = bag.takePage(`league:${league}:${team}`);
    const backGamesIdx = rd
      ? bag.takePage(`league:${league}:${team}:games`)
      : -1;

    // 单场战报
    if (rd) {
      const game = domesticFixtureAt(s, league, rd, team);
      const scoreText = game.left ? `${game.hg} – ${game.ag}` : "未赛";
      bag.consumeNote("第" + game.rd + "轮 · ");

      const sideCards = [
        [game.left, game.homeId, "主队"],
        [game.right, game.awayId, "客队"],
      ].map(([side, id, role]: [any, string, string]) => {
        const people = sim.heritage.clubs[id].people;
        const pname = (key: string) => people[key].name;
        bag.consumeNote(historyName(id) + " · 首发 ");
        const scorersHtml = (side.scorers || []).map(
          ({ goal, assist }: any) => {
            const txt =
              "进球 · " +
              pname(goal) +
              (assist ? " · 助攻 " + pname(assist) : "");
            bag.consumeNote(txt, true);
            return `<div class="row-item sub">
              <div class="row-left"><strong>${icon("ball", "ico-sm")} ${esc(pname(goal))}</strong>${assist ? `<small>助攻：${esc(pname(assist))}</small>` : ""}</div>
              <span class="tag emerald">进球</span>
            </div>`;
          },
        );
        for (let i = 0; i < side.lineup.length; i += 3) {
          bag.consumeNote(
            side.lineup
              .slice(i, i + 3)
              .map(pname)
              .join(" / "),
            true,
          );
        }
        return `<section class="card ${role === "主队" ? "emerald-top" : "royal-top"}">
          <div class="card-kicker">
            <span class="fold-left">${renderClubCrest(id, "xs", historyName(id))} <strong style="color:var(--navy);">${esc(historyName(id))}</strong></span>
            <span class="tag">${role} · 首发 ${side.lineup.length} 人</span>
          </div>
          ${scorersHtml.length ? `<div class="stack-col" style="margin-bottom:8px;">${scorersHtml.join("")}</div>` : '<p class="card-desc">本场未取得进球。</p>'}
          <div class="section-heading" style="padding:0;"><span>首发名单</span></div>
          <div class="office-lineup-chips">${side.lineup.map((k: string) => `<span class="office-chip">${esc(pname(k))}</span>`).join("")}</div>
        </section>`;
      });

      const revengeItems = sim.heritage.revenge.filter(
        (fact: any) =>
          fact.match === worldSeason(s) * 100 + rd &&
          [game.homeId, game.awayId].includes(fact.to),
      );
      const revengeHtml = revengeItems
        .map((fact: any) => {
          bag.consumeNote(fact.text, true);
          return `<div class="office-callout">${icon("flame", "ico-sm")}<span><strong>旧将反戈</strong>：${esc(fact.text)}</span></div>`;
        })
        .join("");

      return `
        ${officeCrumbBar(
          [
            { label: "全部联赛", page: "league" },
            { label: league, page: "league:" + league },
            { label: teamName, page: `league:${league}:${team}` },
            { label: "本季赛程", page: `league:${league}:${team}:games` },
            { label: `第 ${rd} 轮战报` },
          ],
        )}
        <section class="card navy-top">
          <div class="card-kicker">
            <span>${esc(league)} · S${worldSeason(s)} 第 ${game.rd} 轮</span>
            <span class="tag royal">完场战报</span>
          </div>
          <div class="office-score-hero">
            <div class="office-score-team">
              ${renderClubCrest(game.homeId, "md", historyName(game.homeId))}
              <strong>${esc(historyName(game.homeId))}</strong>
            </div>
            <div class="office-score-num mono">${scoreText}</div>
            <div class="office-score-team">
              ${renderClubCrest(game.awayId, "md", historyName(game.awayId))}
              <strong>${esc(historyName(game.awayId))}</strong>
            </div>
          </div>
          <div class="office-btn-row" style="margin-top:9px;">
            ${officeItemButton(bag.items, backGamesIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true })}
            ${officeItemButton(bag.items, backTeamIdx, { cls: "is-compact is-sub", ico: "shield", hideArrow: true })}
          </div>
        </section>
        ${revengeHtml}
        <div class="split-grid">${sideCards.join("")}</div>
        ${renderOfficeFallback(bag)}
      `;
    }

    // 赛程列表
    const group = sim.domestic.groups[league];
    const totalRounds = 2 * (group.members.length - 1);
    const fixtureCards: string[] = [];
    for (let i = 1; i <= totalRounds; i++) {
      const g = domesticFixtureAt(s, league, i, team);
      const isHome = g.homeId === team;
      const myGoals = isHome ? g.hg : g.ag;
      const oppGoals = isHome ? g.ag : g.hg;
      const resCls = !g.left
        ? ""
        : myGoals > oppGoals
          ? "is-w"
          : myGoals === oppGoals
            ? "is-d"
            : "is-l";
      const resTag = !g.left
        ? '<span class="tag">待赛</span>'
        : myGoals > oppGoals
          ? '<span class="tag emerald">胜</span>'
          : myGoals === oppGoals
            ? '<span class="tag amber">平</span>'
            : '<span class="tag rose">负</span>';
      if (g.left) {
        const idx = bag.takePage(`league:${league}:${team}:games:${i}`);
        fixtureCards.push(
          officeItemButton(bag.items, idx, {
            cls: `office-fixture-row ${resCls}`,
            right: `<span class="fold-left">${resTag}<span class="office-act-arrow">${icon("chevronRight", "ico-sm")}</span></span>`,
          }),
        );
      } else {
        const label = `第${g.rd}轮 · ${historyName(g.homeId)} 对阵 ${historyName(g.awayId)}`;
        bag.consumeNote(label, true);
        fixtureCards.push(`<div class="office-fixture-row">
          <div class="row-left">
            <strong style="font-size:12.5px;">${esc(label)}</strong>
          </div>
          ${resTag}
        </div>`);
      }
    }

    return `
      ${officeCrumbBar([
        { label: "全部联赛", page: "league" },
        { label: league, page: "league:" + league },
        { label: teamName, page: `league:${league}:${team}` },
        { label: "本季赛程" },
      ])}
      <section class="card navy-top">
        <div class="card-kicker">
          <span class="fold-left">${renderClubCrest(team, "sm", teamName)} <strong style="color:var(--navy);">${esc(teamName)} · S${worldSeason(s)} 赛程</strong></span>
          <span class="tag royal mono">共 ${totalRounds} 轮</span>
        </div>
        <div class="office-btn-row">
          ${officeItemButton(bag.items, backTeamIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true })}
          ${officeItemButton(bag.items, backAllIdx, { cls: "is-compact is-sub", ico: "globe", hideArrow: true })}
        </div>
      </section>
      <div class="office-grid-2">${fixtureCards.join("")}</div>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 2.3 俱乐部档案
  if (team) {
    const c = sim.clubs[team];
    const clubName = CLUB_BY_ID[team].display_name;
    const rep = worldReputation(s, team);
    const coach =
      team === s.clubId && !sim.unemployed
        ? s.coach
        : c
          ? c.coach
          : CLUB_BY_ID[team].current_coach;
    bag.consumeNote(clubName + " · 声望 ");
    bag.consumeNote("主帅 · ");
    const marks = c?.marks ?? [];
    for (const m of marks) {
      bag.consumeNote("S" + m.year + " 第" + m.rank + "名");
    }
    const backTableIdx = bag.takePage("league:" + league);
    const gamesIdx = bag.takePage(`league:${league}:${team}:games`);
    const historyIdx = bag.takePage(`history:club:${team}`);
    const roster = worldRoster(s, team);
    for (const p of roster) {
      bag.consumeNote(p.name + " · " + p.position + " · " + p.age + " 岁", true);
    }

    return `
      ${officeCrumbBar([
        { label: "全部联赛", page: "league" },
        { label: league, page: "league:" + league },
        { label: clubName },
      ])}
      <section class="card navy-top">
        <div class="card-kicker">
          <span class="fold-left">
            ${renderClubCrest(team, "md", clubName)}
            <span>
              <strong style="display:block;font-size:15px;color:var(--navy);">${esc(clubName)}</strong>
              <small style="font-size:11px;color:var(--muted);">${esc(league)} · 现任主帅：${esc(coach?.name ?? "空缺")}</small>
            </span>
          </span>
          <span class="tag emerald mono">声望 ${rep}</span>
        </div>
        <div class="office-btn-row" style="margin-top:8px;">
          ${officeItemButton(bag.items, gamesIdx, { cls: "is-compact is-primary", ico: "calendar" })}
          ${officeItemButton(bag.items, historyIdx, { cls: "is-compact", ico: "trophy" })}
          ${officeItemButton(bag.items, backTableIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true })}
        </div>
      </section>
      ${
        marks.length
          ? `<section class="card royal-top">
              <div class="card-kicker"><span>近三季声望评估轨迹</span><span class="tag royal mono">${marks.length} 季</span></div>
              <div class="office-grid-2">
                ${marks
                  .map(
                    (m: any) => `<div class="row-item sub">
                      <div class="row-left">
                        <strong class="mono">S${m.year} · 第 ${m.rank} 名</strong>
                        <small class="mono">竞技 ${m.sporting} · 财政 ${m.fiscal} · 球星 ${m.talent}</small>
                      </div>
                    </div>`,
                  )
                  .join("")}
              </div>
            </section>`
          : ""
      }
      <section class="card">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("users")} 一线队阵容</span>
          <span class="tag mono">${roster.length} 人</span>
        </div>
        <div class="office-grid-2">
          ${roster
            .slice()
            .sort((a: any, b: any) => (b.ability || 0) - (a.ability || 0))
            .map(
              (p: any) => `<div class="row-item sub">
                <div class="row-left">
                  <strong>${esc(p.name)} <span class="tag">${esc(p.position)}</span></strong>
                  <small class="mono">${p.age} 岁${p.role_promise ? " · " + esc(p.role_promise) : ""}</small>
                </div>
                ${p.ability ? `<span class="tag royal mono">能力 ${p.ability}</span>` : ""}
              </div>`,
            )
            .join("")}
        </div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 2.4 单联赛积分榜（对齐 Screen 06 .standings-table）
  const rows = domesticTable(s, league);
  const totalTeams = rows.length;
  const relStart = safeLeagueRank(totalTeams) + 1;
  const secondTier = isSecondTier(league);
  const topZoneMax =
    league === "英冠"
      ? 2
      : secondTier
        ? totalTeams - safeLeagueRank(totalTeams)
        : league === "中超"
          ? 3
          : 4;
  const secondZoneMax =
    league === "英冠" ? 6 : secondTier ? topZoneMax : topZoneMax + 2;

  const trs = rows
    .map((r: any) => {
      const zoneCls =
        r.rank <= topZoneMax
          ? "ucl"
          : r.rank <= secondZoneMax
            ? "uel"
            : r.rank >= relStart
              ? "rel"
              : "";
      const isMe = !sim.unemployed && r.clubId === s.clubId;
      const targetPage = CLUB_BY_ID[r.clubId]
        ? `league:${league}:${r.clubId}`
        : "";
      const idx = targetPage ? bag.takePage(targetPage) : -1;
      if (idx < 0) {
        bag.consumeNote(r.rank + " " + r.name + " · ");
      }
      const crest = renderClubCrest(r.clubId, "xs", r.name);
      const nameCell =
        idx >= 0
          ? `<button type="button" class="office-action office-club-link" data-act="office-item" data-index="${idx}"><span class="office-act-label">${esc(r.name)}${isMe ? "（你）" : ""}</span><span class="office-act-crest">${crest}</span></button>`
          : `<span class="standings-club-cell">${crest}<span>${esc(r.name)}</span></span>`;
      const gd = r.gd != null ? r.gd : (r.gf || 0) - (r.ga || 0);
      return `<tr class="${zoneCls} ${isMe ? "me" : ""}">
        <td class="mono">${r.rank}</td>
        <td>${nameCell}</td>
        <td class="num mono">${r.p}</td>
        <td class="num mono">${gd > 0 ? "+" + gd : gd}</td>
        <td class="num mono"><strong>${r.pts}</strong></td>
      </tr>`;
    })
    .join("");

  const topZoneLabel = secondTier
    ? `直升区(1–${topZoneMax})`
    : league === "中超"
      ? `亚冠区(1–${topZoneMax})`
      : `欧冠区(1–${topZoneMax})`;
  const secondZoneLabel =
    league === "英冠"
      ? `附加赛(${topZoneMax + 1}–${secondZoneMax})`
      : league === "中超"
        ? `亚冠二级(${topZoneMax + 1}–${secondZoneMax})`
        : `欧联区(${topZoneMax + 1}–${secondZoneMax})`;

  return `
    ${officeCrumbBar(
      [{ label: "全部联赛", page: "league" }, { label: league }],
      officeItemButton(bag.items, backAllIdx, {
        cls: "is-compact is-sub",
        ico: "chevronLeft",
        hideArrow: true,
      }),
    )}
    <div class="card standings-card">
      <div class="office-table-wrap">
        <table class="standings-table office-standings">
          <thead><tr><th>#</th><th>俱乐部（${esc(league)} · 点击查看档案）</th><th class="num">赛</th><th class="num">净胜</th><th class="num">积分</th></tr></thead>
          <tbody>${trs}</tbody>
        </table>
      </div>
      <div class="legend-bar">
        <span><i class="sw" style="background:#3a7a61;"></i>${topZoneLabel}</span>
        ${secondZoneMax > topZoneMax ? `<span><i class="sw" style="background:#4a7682;"></i>${secondZoneLabel}</span>` : ""}
        <span><i class="sw" style="background:#ab5a5a;"></i>${secondTier ? "保级安全线外" : "降级区"}(${relStart}–${totalTeams})</span>
      </div>
    </div>
    ${renderOfficeFallback(bag)}
  `;
}

/* ============================================================
 * 3. 总监任期与求职（jobs*）
 * ============================================================ */
function renderOfficeJobs(s, page: string, bag: OfficeBag): string {
  const sim = footballWorld(s);

  // 3.1 辞职确认页
  if (page === "jobs:leave") {
    bag.consumeNote("离任会关闭");
    const confirmIdx = bag.takeLabel("确认辞职并保留生涯", true);
    return `
      ${officeCrumbBar([
        { label: "任期与求职", page: "jobs" },
        { label: "主动辞职" },
      ])}
      <section class="card rose-top">
        <div class="card-kicker"><span>离任确认</span><span class="tag rose">不可撤销</span></div>
        <div class="card-title">${icon("alert")} 确认辞去 ${esc(clubDisplayName(s.clubId, s.clubName))} 体育总监职务？</div>
        <p class="card-desc">离任会关闭当前未成交的谈判，原队继续承担既有合同、分期与账款。你的个人生涯与声望将完整保留，可立即进入「求职中心」应聘其他俱乐部。</p>
        <div class="office-btn-row" style="margin-top:10px;">
          ${officeItemButton(bag.items, confirmIdx, { cls: "is-danger", ico: "alert" })}
          <button type="button" class="mini-btn" style="min-height:42px;padding:8px 16px;" data-act="office-page" data-page="jobs">暂不离任</button>
        </div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 3.2 任期履历与引援复盘
  if (page === "jobs:terms") {
    const terms = [...sim.terms].reverse();
    const termCards = terms
      .map((t: any) => {
        const clubName = CLUB_BY_ID[t.clubId].display_name;
        const league = t.league ?? worldLeague(s, t.clubId);
        const active = !t.until;
        bag.consumeNote(clubName + " · " + league + " · 第 " + t.from + " 回合");
        bag.consumeNote(t.reason ?? "在任");
        const reviews = t.reviews ?? [];
        const reviewHtml = reviews
          .map((row: any) => {
            bag.consumeNote(`${row.name} · €${row.cost}M`);
            bag.consumeNote(`周薪 €${row.wage}K · 身价 €${row.value}M`);
            const profitCls =
              row.profit > 0 ? "emerald" : row.profit < 0 ? "rose" : "";
            return `<div class="row-item sub">
              <div class="row-left">
                <strong>${esc(row.name)} <span class="tag ${profitCls}">${esc(row.label)}</span></strong>
                <small class="mono">转会费 €${row.cost}M · ${row.games} 场 ${row.goals} 球 ${row.assists} 助 · 周薪 €${row.wage}K</small>
              </div>
              <div style="text-align:right;flex-shrink:0;">
                <span class="tag ${profitCls} mono">${row.profit >= 0 ? "+" : ""}€${row.profit}M</span>
                <small class="mono" style="display:block;font-size:10px;color:var(--muted);margin-top:2px;">身价 €${row.value}M</small>
              </div>
            </div>`;
          })
          .join("");
        return `<section class="card ${active ? "emerald-top" : "navy-top"}">
          <div class="card-kicker">
            <span class="fold-left">
              ${renderClubCrest(t.clubId, "sm", clubName)}
              <strong style="color:var(--navy);font-size:14px;">${esc(clubName)}</strong>
              <span class="tag royal">${esc(league)}</span>
            </span>
            <span class="tag ${active ? "emerald" : ""}">${esc(t.reason ?? "在任")}</span>
          </div>
          <div class="kv-grid mono" style="margin-bottom:${reviews.length ? "9px" : "0"};">
            <div class="kv-box"><span>任期时段</span><strong>T${t.from} – ${t.until ? "T" + t.until : "至今"}</strong></div>
            <div class="kv-box"><span>最终排名</span><strong>${t.rank ? "第 " + t.rank + " 名" : "进行中"}</strong></div>
            <div class="kv-box"><span>任内引援</span><strong>${t.signings != null ? "€" + t.signings + "M" : "—"}</strong></div>
            <div class="kv-box"><span>任内售出</span><strong>${t.sold != null ? "€" + t.sold + "M" : "—"}</strong></div>
          </div>
          ${reviews.length ? `<div class="section-heading" style="padding:0 0 4px;"><span>任内引援复盘（${reviews.length} 笔）</span></div><div class="office-grid-2">${reviewHtml}</div>` : ""}
        </section>`;
      })
      .join("");

    return `
      ${officeCrumbBar([
        { label: sim.unemployed ? "求职中心" : "任期与求职", page: "jobs" },
        { label: "历次任期履历" },
      ])}
      ${termCards || '<div class="office-empty">暂无任期履历记录。</div>'}
      ${renderOfficeFallback(bag)}
    `;
  }

  // 3.3 顶部状态条（在任 / 待业共用）
  bag.consumeNote("世界 S");
  const termsIdx = bag.takePage("jobs:terms");

  // 在任状态
  if (!sim.unemployed) {
    const leaveIdx = bag.takePage("jobs:leave");
    const cur = sim.terms.at(-1);
    return `
      <section class="card navy-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("briefcase")} 总监任期档案</span>
          <span class="tag emerald">在任执掌</span>
        </div>
        <div class="kv-grid mono" style="margin-bottom:10px;">
          <div class="kv-box"><span>现任俱乐部</span><strong>${esc(clubDisplayName(s.clubId, s.clubName))}</strong></div>
          <div class="kv-box"><span>总监声望</span><strong style="color:var(--emerald);">${s.career.reputation}</strong></div>
          <div class="kv-box"><span>世界进度</span><strong>S${worldSeason(s)} · T${s.round}</strong></div>
          <div class="kv-box"><span>执教总任数</span><strong>第 ${sim.terms.length} 站${cur ? `（T${cur.from} 起）` : ""}</strong></div>
        </div>
        <div class="office-card-grid">
          ${officeTileButton(bag.items, termsIdx, {
            ico: "clipboard",
            tone: "royal",
            badge: `${sim.terms.length} 站`,
            badgeCls: "royal",
            desc: "查看历次执教排名、引援与售出总额，以及每笔引援的出场与增值复盘。",
            footLeft: "完整职业履历",
          })}
          ${
            leaveIdx >= 0
              ? officeTileButton(bag.items, leaveIdx, {
                  ico: "alert",
                  tone: "rose",
                  badge: "保留生涯",
                  badgeCls: "rose",
                  desc: "主动辞去现任职务进入待业求职中心，在八国联赛中竞聘新俱乐部。",
                  footLeft: "原队继续运转",
                })
              : ""
          }
        </div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 3.4 待业求职中心
  const lastTerm = sim.terms.at(-1);
  bag.consumeNote("待业 · ");
  const advanceIdx = bag.takeLabel("推进下一回合", true);
  const ids = vacanciesNow(s);
  const posts: DirectorPosts = sim.directorPosts ?? initialDirectorPosts(s);
  const selected = page.split(":")[1];

  // 单个职位详情 / 面试 / 聘书
  if (selected && ids.includes(selected)) {
    const info = vacancyInfo(s, selected);
    const post = posts[selected];
    const row = currentApplication(s, selected, post);
    const owner = OWNER_ARCHETYPES[info.owner];
    const clubName = CLUB_BY_ID[selected].display_name;
    const leftRounds = post.closes - worldTurn(s) + 1;

    bag.consumeNote(clubName + " · " + info.league);
    bag.consumeNote(owner.name + " · ");
    bag.consumeNote(post.previous.reason + " · 招聘剩余 ");
    bag.consumeNote("现金 €");

    const backListIdx = bag.takePage("jobs");
    const repOk = s.career.reputation >= info.min;

    let actionCard = "";
    if (!row) {
      const applyIdx = bag.takeLabel("投递简历", true);
      actionCard = `<section class="card emerald-top">
        <div class="card-kicker"><span>简历投递</span><span class="tag ${repOk ? "emerald" : "rose"}">${repOk ? "满足声望门槛" : `需声望 ${info.min}`}</span></div>
        <p class="card-desc">向 ${esc(clubName)} 董事会提交正式应聘申请，通过初审后进入建队理念面试。</p>
        ${officeItemButton(bag.items, applyIdx, { cls: "is-primary", ico: "mail" })}
      </section>`;
    } else if (row.result === "interview") {
      bag.consumeNote("准备如何建队？", true);
      const ansHtml = jobInterview(selected)
        .answers.map((ans: string) => {
          const idx = bag.takeLabel(ans, true);
          return officeItemButton(bag.items, idx, { cls: "is-sub" });
        })
        .join("");
      actionCard = `<section class="card amber-top">
        <div class="card-kicker"><span>董事会面试问答</span><span class="tag amber">决定录用</span></div>
        <div class="card-title">${icon("users")} 董事会提问：准备如何建队？</div>
        <p class="card-desc">结合该俱乐部的老板风格（<strong>${esc(owner.name)}</strong>）选择最契合的建队纲领。</p>
        <div class="stack-col">${ansHtml}</div>
      </section>`;
    } else if (row.result === "offered") {
      const offerLeft = Math.min(row.until, post.closes) - worldTurn(s) + 1;
      bag.consumeNote("聘书还剩 ");
      const acceptIdx = bag.takeLabel("接受聘书", true);
      const declineIdx = bag.takeLabel("谢绝", true);
      actionCard = `<section class="card emerald-top">
        <div class="card-kicker"><span>正式录用聘书</span><span class="tag emerald mono">有效期剩 ${offerLeft} 回合</span></div>
        <div class="card-title">${icon("check")} ${esc(clubName)} 决定聘任你为体育总监</div>
        <p class="card-desc">接受后立即上任，接手该队当前积分榜名次、剩余赛程、一线队阵容与俱乐部账本。</p>
        <div class="office-btn-row" style="margin-top:8px;">
          ${officeItemButton(bag.items, acceptIdx, { cls: "is-emerald", ico: "check" })}
          ${officeItemButton(bag.items, declineIdx, { cls: "is-danger", ico: "close" })}
        </div>
      </section>`;
    } else {
      const reason = row.reason || "已谢绝";
      bag.consumeNote(reason, true);
      actionCard = `<div class="office-callout rose">${icon("alert", "ico-sm")}<span>应聘结果：${esc(reason)}</span></div>`;
    }

    return `
      ${officeCrumbBar(
        [{ label: "求职中心", page: "jobs" }, { label: clubName }],
        officeItemButton(bag.items, backListIdx, {
          cls: "is-compact is-sub",
          ico: "chevronLeft",
          hideArrow: true,
        }),
      )}
      <section class="card royal-top">
        <div class="card-kicker">
          <span class="fold-left">
            ${renderClubCrest(selected, "md", clubName)}
            <span>
              <strong style="display:block;font-size:15px;color:var(--navy);">${esc(clubName)}</strong>
              <small style="font-size:11px;color:var(--muted);">${esc(info.league)} · 考核目标：${esc(info.goal)}</small>
            </span>
          </span>
          <span class="tag amber mono">剩余 ${leftRounds} 回合</span>
        </div>
        <p class="card-desc"><span class="tag ${owner.tagCls}">${esc(owner.name)}</span> ${esc(owner.ruleSummary)}</p>
        <p class="card-desc" style="color:var(--muted-light);">空缺缘由：${esc(post.previous.reason)}</p>
        <div class="kv-grid mono">
          <div class="kv-box"><span>可用现金</span><strong style="color:var(--emerald);">€${info.cash}M</strong></div>
          <div class="kv-box"><span>FFP 余量</span><strong>${fmtEurSigned(info.margin)}</strong></div>
          <div class="kv-box"><span>声望门槛</span><strong style="color:${repOk ? "var(--emerald)" : "var(--rose)"};">${info.min}（你 ${s.career.reputation}）</strong></div>
          <div class="kv-box"><span>剩余窗口</span><strong>${leftRounds} 回合</strong></div>
        </div>
      </section>
      ${actionCard}
      <div class="office-btn-row">
        ${officeItemButton(bag.items, advanceIdx, { cls: "is-compact is-navy" })}
        ${officeItemButton(bag.items, termsIdx, { cls: "is-compact is-sub", ico: "clipboard" })}
      </div>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 待业职位列表总览
  const closedMsg =
    selected && sim.applications?.[selected]?.result === "closed"
      ? (bag.consumeNote("该职位已由其他总监接任"),
        `<div class="office-callout rose">${icon("alert", "ico-sm")}<span>该职位已由其他总监接任，请查看其他公开空缺。</span></div>`)
      : "";
  const settlingMsg =
    s.round === 12
      ? (bag.consumeNote("赛季结算中"),
        `<div class="office-callout">${icon("calendar", "ico-sm")}<span>赛季终审结算中，推进至新赛季将开放新一轮公开招聘。</span></div>`)
      : "";
  if (!ids.length && s.round !== 12) bag.consumeNote("暂无公开招聘");

  const vacancyCards = ids
    .map((id: string) => {
      const idx = bag.takePage("jobs:" + id);
      const info = vacancyInfo(s, id);
      const post = posts[id];
      const row = currentApplication(s, id, post);
      const owner = OWNER_ARCHETYPES[info.owner];
      const offered = row?.result === "offered";
      const interview = row?.result === "interview";
      const badge = offered
        ? '<span class="tag emerald">已录用</span>'
        : interview
          ? '<span class="tag amber">待面试</span>'
          : `<span class="tag ${s.career.reputation >= info.min ? "royal" : ""}">声望 ≥ ${info.min}</span>`;
      const sub = `${esc(owner.short)} · 目标 ${esc(shortGoal(info.goal))} · 现金 €${info.cash}M · FFP ${fmtEurSigned(info.margin)}`;
      return `<button type="button" class="office-action ${offered ? "is-warn is-list-item" : ""}" data-act="office-item" data-index="${idx}"><span class="office-act-main"><span class="office-act-label">${esc(bag.items[idx]?.label || "")}</span><span class="office-act-sub">${sub}</span></span><span class="office-act-crest">${renderClubCrest(id, "sm", CLUB_BY_ID[id].display_name)}</span>${badge}</button>`;
    })
    .join("");

  return `
    <section class="card navy-top">
      <div class="card-kicker">
        <span class="card-title" style="margin:0;">${icon("briefcase")} 待业求职中心</span>
        <span class="tag amber">${esc(lastTerm?.reason || "待业")}</span>
      </div>
      <div class="kv-grid mono" style="margin-bottom:10px;">
        <div class="kv-box"><span>世界进度</span><strong>S${worldSeason(s)} · T${s.round}</strong></div>
        <div class="kv-box"><span>总监声望</span><strong style="color:var(--emerald);">${s.career.reputation}</strong></div>
        <div class="kv-box"><span>公开空缺</span><strong>${ids.length} 个职位</strong></div>
        <div class="kv-box"><span>历任站数</span><strong>${sim.terms.length} 站</strong></div>
      </div>
      <div class="office-btn-row">
        ${officeItemButton(bag.items, advanceIdx, { cls: "is-navy" })}
        ${officeItemButton(bag.items, termsIdx, { cls: "is-compact", ico: "clipboard" })}
      </div>
    </section>
    ${closedMsg}
    ${settlingMsg}
    <section class="card royal-top">
      <div class="card-kicker">
        <span class="card-title" style="margin:0;">${icon("globe")} 公开招聘职位</span>
        <span class="tag royal mono">${ids.length} 队</span>
      </div>
      ${vacancyCards ? `<div class="office-grid-2">${vacancyCards}</div>` : '<div class="office-empty">当前暂无公开招聘职位，点击上方「推进下一回合」等待俱乐部解聘或新季换届。</div>'}
    </section>
    ${renderOfficeFallback(bag)}
  `;
}

/* ============================================================
 * 4. 俱乐部建设与经营（ops*）
 * ============================================================ */
function renderOfficeOps(s, page: string, bag: OfficeBag): string {
  const op = clubOperations(s);
  const [, section, arg] = page.split(":");
  const year = worldSeason(s);
  const bid = op.bids?.at(-1);

  // 4.1 设施工程
  if (section === "build") {
    bag.consumeNote("可用预算 €");
    const facIcons: Record<FacilityId, string> = {
      stadium: "building",
      training: "bolt",
      medical: "medical",
      scout: "compass",
    };
    const facCards = (Object.keys(facilityRules) as FacilityId[])
      .map((key) => {
        const level = facilityLevel(s, key);
        const rule = facilityRules[key];
        const max = rule.costs.length;
        const due = op.building?.[key];
        const completed = op.completions?.[key]?.at(-1);
        bag.consumeNote(`${rule.title} Lv.${level}`);

        const dots = Array.from({ length: max }, (_, idx) => {
          const cls =
            idx < level ? "on" : due && idx === level ? "building" : "";
          return `<i class="office-level-dot ${cls}"></i>`;
        }).join("");

        let statusTag = `<span class="tag royal mono">Lv.${level}/${max}</span>`;
        let bodyHtml = "";
        let footHtml = "";

        if (level === max) {
          bag.consumeNote("已满级", true);
          statusTag = '<span class="tag emerald">已满级</span>';
          bodyHtml = `<div class="office-fac-next">当前设施已达最高规格，持续发挥顶级加成。</div>`;
        } else if (due) {
          const nextEffect = facilityEffect(key, level + 1);
          bag.consumeNote("施工中 · ");
          statusTag = '<span class="tag amber">施工中</span>';
          bodyHtml = `<div class="office-fac-next">预计 <strong>${esc(operationDate(due))}</strong> 竣工投用 · 升级后 ${esc(nextEffect)}</div>`;
        } else {
          const cost = rule.costs[level];
          const nextEffect = facilityEffect(key, level + 1);
          bag.consumeNote(`€${cost}M · ${rule.turns} 回合`);
          const reason = operationsBlock(s, cost);
          bodyHtml = `<div class="office-fac-next">下一级（Lv.${level + 1}）：<strong>€${cost}M</strong> · 工期 ${rule.turns} 回合 · ${esc(operationDate(worldTurn(s) + rule.turns))} 投用后 ${esc(nextEffect)}</div>`;
          if (reason) {
            bag.consumeNote(reason, true);
            footHtml = `<div class="office-callout rose" style="padding:7px 9px;">${icon("lock", "ico-sm")}<span>${esc(reason)}</span></div>`;
          } else {
            const actIdx = bag.takeLabel("确认开工 · " + rule.title, true);
            footHtml = officeItemButton(bag.items, actIdx, {
              cls: "is-primary",
              ico: "building",
            });
          }
        }

        return `<section class="card ${level === max ? "emerald-top" : due ? "amber-top" : "royal-top"} office-fac-card">
          <div class="card-kicker">
            <span class="card-title" style="margin:0;">${icon(facIcons[key])} ${esc(rule.title)}</span>
            ${statusTag}
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
            <span class="office-level-dots">${dots}</span>
            ${completed ? `<span style="font-size:11px;color:var(--muted);">最近投用 ${esc(operationDate(completed))}</span>` : ""}
          </div>
          <p class="card-desc" style="margin:0;color:var(--text);">当前效果：<strong>${esc(facilityEffect(key, level))}</strong></p>
          ${bodyHtml}
          ${footHtml ? `<div class="office-fac-foot">${footHtml}</div>` : ""}
        </section>`;
      })
      .join("");

    return `
      ${officeCrumbBar(
        [{ label: "建设与经营", page: "ops" }, { label: "设施工程" }],
        `<span class="tag emerald mono">可用 €${usableCash(s)}M · 仅扣现金</span>`,
      )}
      <div class="office-card-grid">${facCards}</div>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 4.2 主场定价与票房
  if (section === "ticket") {
    const game = nextHomeFixture(s);
    let pricingCard = "";
    if (game && !operationsBlock(s)) {
      const oppName = englishClub(game.awayId)?.display_name ?? "联赛对手";
      bag.consumeNote(`第 ${game.rd} 轮主场`);
      const tierCards = ticketOptions
        .map((option, index) => {
          const { price, capacity, attendance, revenue } = ticketForecast(
            s,
            s.clubId,
            game.awayId,
            index,
          );
          const pct = Math.round((attendance / capacity) * 100);
          bag.consumeNote(`€${price} · 上座 `);
          const isCur = (op.ticket ?? 1) === index;
          let actionHtml = "";
          if (isCur) {
            bag.consumeNote("当前 · " + option.label, true);
            actionHtml = `<span class="tag emerald" style="justify-content:center;padding:6px 8px;">当前执行 · ${esc(option.label)}票价</span>`;
          } else {
            const idx = bag.takeLabel("改为" + option.label + "票价", true);
            actionHtml = officeItemButton(bag.items, idx, {
              cls: "is-sub",
              hideArrow: true,
            });
          }
          return `<div class="office-ticket-card ${isCur ? "is-active" : ""}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <strong style="color:var(--navy);">${esc(option.label)}档</strong>
              <span class="tag ${option.fans > 0 ? "emerald" : option.fans < 0 ? "rose" : ""}">支持度 ${option.fans > 0 ? "+" : ""}${option.fans}</span>
            </div>
            <div class="office-ticket-price mono">€${price}</div>
            <div style="font-size:11px;color:var(--muted);" class="mono">上座 ${attendance.toLocaleString("en-US")}/${capacity.toLocaleString("en-US")}（${pct}%）</div>
            <div class="office-meter"><div class="office-meter-fill ${isCur ? "" : "royal"}" style="width:${Math.min(100, pct)}%;"></div></div>
            <div style="font-size:12px;color:var(--navy);font-weight:700;" class="mono">预计票房 €${revenue}M</div>
            <div style="margin-top:auto;padding-top:4px;display:flex;flex-direction:column;">${actionHtml}</div>
          </div>`;
        })
        .join("");

      pricingCard = `<section class="card emerald-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("ticket")} 下一主场定价</span>
          <span class="fold-left">${renderClubCrest(game.awayId, "xs", oppName)}<span class="tag royal">第 ${game.rd} 轮 · 对 ${esc(oppName)}</span></span>
        </div>
        <div class="office-ticket-grid">${tierCards}</div>
      </section>`;
    } else {
      bag.consumeNote("本季没有待赛联赛主场");
      pricingCard = `<div class="office-callout royal">${icon("ticket", "ico-sm")}<span>本季没有待赛联赛主场，可在下方查阅历史主场实收票据。</span></div>`;
    }

    const books = worldClub(s, s.clubId).gates;
    const season = Number(arg) || year;
    bag.consumeNote("S" + season + " · 主场实收", true);
    const book = books?.[season];
    const entries = book ? ticketEntries(s, book) : [];
    if (!book) bag.consumeNote("暂无票据", true);
    const entryRows = entries
      .map((e: any) => {
        const opp = englishClub(e.awayId).display_name;
        bag.consumeNote(`${book.league}第${e.rd}轮 对${opp}`);
        return `<div class="row-item sub">
          <div class="row-left">
            <strong>${renderClubCrest(e.awayId, "xs", opp)} 第 ${e.rd} 轮 · 对 ${esc(opp)}</strong>
            <small class="mono">${e.attendance.toLocaleString("en-US")} 人 × €${e.price}</small>
          </div>
          <span class="tag emerald mono">€${e.revenue}M</span>
        </div>`;
      })
      .join("");
    const totalGate = entries.reduce((sum: number, e: any) => sum + e.revenue, 0);
    const prevIdx = season > 1 ? bag.takePage("ops:ticket:" + (season - 1)) : -1;
    const nextIdx =
      season < year ? bag.takePage("ops:ticket:" + (season + 1)) : -1;

    return `
      ${officeCrumbBar([{ label: "建设与经营", page: "ops" }, { label: "主场定价与票房" }])}
      ${pricingCard}
      <section class="card navy-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("chart")} S${season} 主场实收票据</span>
          <span class="tag emerald mono">${entries.length ? `累计 €${totalGate.toFixed(1)}M` : "暂无"}</span>
        </div>
        ${entryRows ? `<div class="office-grid-2">${entryRows}</div>` : '<div class="office-empty">本赛季暂无已结算的主场票房票据。</div>'}
        ${prevIdx >= 0 || nextIdx >= 0 ? `<div class="office-btn-row" style="margin-top:9px;">${officeItemButton(bag.items, prevIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true })}${officeItemButton(bag.items, nextIdx, { cls: "is-compact is-sub", ico: "chevronRight" })}</div>` : ""}
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 4.3 海外市场
  if (section === "market") {
    bag.consumeNote("当地球星需能力");
    const marketCards = regionalMarkets
      .map((market, index) => {
        const campaign = op.campaigns?.[index];
        const inf = campaign?.influence ?? 0;
        const fee = campaign?.fee ?? 0;
        bag.consumeNote(`${market.name} · 影响力 `);
        let forecastHtml = "";
        let actionHtml = "";
        if (campaign?.revenue != null) {
          bag.consumeNote(`已入账 €${campaign.revenue}M`);
          forecastHtml = `<div class="office-callout emerald">${icon("check", "ico-sm")}<span>本季已入账 <strong>€${campaign.revenue}M</strong> · ${esc(campaign.detail)}</span></div>`;
        } else {
          const preview = marketForecast(s, index);
          bag.consumeNote(`T12 预计 €${preview.revenue}M`);
          forecastHtml = `<div class="office-fac-next">T12 预计收益 <strong class="mono" style="color:var(--emerald);">€${preview.revenue}M</strong><div style="font-size:11px;color:var(--muted);margin-top:2px;">${esc(preview.detail)}</div></div>`;
          if (fee) {
            bag.consumeNote("推广中", true);
            actionHtml = '<span class="tag emerald">本季海外推广进行中</span>';
          } else {
            const reason = operationsBlock(s, market.cost);
            if (reason) {
              bag.consumeNote(reason, true);
              actionHtml = `<div class="office-callout rose" style="padding:7px 9px;">${icon("lock", "ico-sm")}<span>${esc(reason)}</span></div>`;
            } else {
              const idx = bag.takePrefix(`确认推广${market.name}`, true);
              actionHtml = officeItemButton(bag.items, idx, {
                cls: "is-primary",
                ico: "globe",
              });
            }
          }
        }
        return `<section class="card ${fee ? "emerald-top" : "royal-top"} office-fac-card">
          <div class="card-kicker">
            <span class="card-title" style="margin:0;">${icon("globe")} ${esc(market.name)}市场</span>
            <span class="tag ${fee ? "emerald" : "royal"} mono">影响力 ${inf}/100</span>
          </div>
          <div class="office-meter"><div class="office-meter-fill ${fee ? "" : "royal"}" style="width:${Math.min(100, inf)}%;"></div></div>
          <div style="font-size:11.5px;color:var(--muted);" class="mono">当季已投入 €${fee}M · 推广费用 €${market.cost}M</div>
          ${forecastHtml}
          ${actionHtml ? `<div class="office-fac-foot">${actionHtml}</div>` : ""}
        </section>`;
      })
      .join("");

    return `
      ${officeCrumbBar([{ label: "建设与经营", page: "ops" }, { label: "海外市场" }])}
      <div class="office-callout royal">${icon("sparkle", "ico-sm")}<span>当地球星条件：能力 ≥ 75、声望 ≥ 5000、本季为本队登场且结算时仍在队，可大幅拉升海外转播与商业分成。</span></div>
      <div class="office-card-grid">${marketCards}</div>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 4.4 董事会多年计划 & 提案编排
  if (section === "propose" && canPlan(s)) {
    const choices = planChoices(s);
    const selected = arg.split("").map(Number);
    bag.consumeNote("逐年选择里程碑");
    const stepBtns = selected
      .map((code, i) => {
        const next = [...selected];
        next[i] = (code + 1) % choices.length;
        const idx = bag.takePage("ops:propose:" + next.join(""));
        return officeItemButton(bag.items, idx, {
          cls: "is-sub",
          ico: "calendar",
          right: '<span class="tag royal">切换目标</span>',
        });
      })
      .join("");
    const submitIdx = bag.takeLabel("提交董事会", true);
    return `
      ${officeCrumbBar([
        { label: "建设与经营", page: "ops" },
        { label: "多年计划", page: "ops:plan" },
        { label: `拟定 ${selected.length} 年计划` },
      ])}
      <section class="card royal-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("calendar")} 逐年里程碑编排</span>
          <span class="tag emerald">达标下季 +€5M</span>
        </div>
        <p class="card-desc">点击任意赛季卡片循环切换目标，确认后提交董事会审议（董事会可能接受、还价或拒绝）。</p>
        <div class="stack-col" style="margin-bottom:10px;">${stepBtns}</div>
        ${officeItemButton(bag.items, submitIdx, { cls: "is-primary", ico: "check" })}
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  if (section === "plan" || section === "propose") {
    if (s.scenario) {
      bag.consumeNote("短剧本按通关条件");
      return `
        ${officeCrumbBar([{ label: "建设与经营", page: "ops" }, { label: "董事会多年计划" }])}
        <div class="office-callout royal">${icon("calendar", "ico-sm")}<span>短剧本按通关条件独立结算。</span></div>
        ${renderOfficeFallback(bag)}
      `;
    }
    const prior = currentPlan(s, op);
    const planCards = (op.plans ?? [])
      .map((plan) => {
        bag.consumeNote(`S${plan.start} 签约`);
        if (plan.adjustment) bag.consumeNote(plan.adjustment, true);
        const rows = plan.goals
          .map((goal, i) => {
            const txt = `S${plan.start + i} · ${plan.reviews[i] ?? goal}`;
            bag.consumeNote(txt, true);
            const reviewed = !!plan.reviews[i];
            return `<div class="row-item sub">
              <div class="row-left"><strong>${esc(txt)}</strong></div>
              <span class="tag ${reviewed ? "emerald" : "royal"}">${reviewed ? "已评估" : "待考核"}</span>
            </div>`;
          })
          .join("");
        return `<section class="card emerald-top">
          <div class="card-kicker">
            <span class="card-title" style="margin:0;">${icon("calendar")} S${plan.start} 多年计划</span>
            <span class="tag emerald mono">达标 +€${plan.bonus}M / 季</span>
          </div>
          ${plan.adjustment ? `<p class="card-desc" style="color:var(--amber);">${esc(plan.adjustment)}</p>` : ""}
          <div class="stack-col">${rows}</div>
        </section>`;
      })
      .join("");

    if (!prior) bag.consumeNote("未签多年计划");

    let draftCard = "";
    if (canPlan(s) && op.draft?.start === year) {
      const draft = op.draft;
      const draftHeadline = "董事会" + draft.status + " · " + draft.goals.join(" → ");
      bag.consumeNote(draftHeadline, true);
      if (draft.status !== "拒绝") {
        bag.consumeNote("达标下季预算 +€");
        const signIdx = bag.takeLabel("双方确认签订", true);
        draftCard = `<section class="card amber-top">
          <div class="card-kicker">
            <span class="card-title" style="margin:0;">${icon("handshake")} 董事会回复</span>
            <span class="tag amber">${esc(draft.status)}</span>
          </div>
          <p class="card-desc" style="color:var(--navy);font-weight:700;">${esc(draftHeadline)}</p>
          <p class="card-desc">达标下季预算 +€${draft.bonus}M，未达标不追加。排名只按董事会指标评一次。</p>
          ${officeItemButton(bag.items, signIdx, { cls: "is-emerald", ico: "check" })}
        </section>`;
      } else {
        draftCard = `<div class="office-callout rose">${icon("alert", "ico-sm")}<span>${esc(draftHeadline)}</span></div>`;
      }
    }

    const proposeButtons: string[] = [];
    if (canPlan(s)) {
      const renegotiate = bag.takeLabel("重谈剩余计划", true);
      const three = bag.takeLabel("提出三年计划", true);
      const five = bag.takeLabel("提出五年计划", true);
      if (renegotiate >= 0)
        proposeButtons.push(
          officeItemButton(bag.items, renegotiate, {
            cls: "is-primary",
            ico: "calendar",
          }),
        );
      if (three >= 0)
        proposeButtons.push(
          officeItemButton(bag.items, three, { cls: "is-primary", ico: "calendar" }),
        );
      if (five >= 0)
        proposeButtons.push(
          officeItemButton(bag.items, five, { cls: "is-sub", ico: "calendar" }),
        );
    }

    return `
      ${officeCrumbBar([{ label: "建设与经营", page: "ops" }, { label: "董事会多年计划" }])}
      ${draftCard}
      ${planCards || '<div class="office-empty">当前尚未签署多年计划，俱乐部按单季董事会目标考核。</div>'}
      ${proposeButtons.length ? `<section class="card royal-top"><div class="card-kicker"><span>发起或调整长期协议</span><span class="tag royal">可商议</span></div><div class="office-btn-row">${proposeButtons.join("")}</div></section>` : ""}
      ${renderOfficeFallback(bag)}
    `;
  }

  // 4.5 收购历史与表决
  if (section === "bid") {
    bag.consumeNote("连续工资缺口 ");
    const bids = op.bids ?? [];
    if (!bid) bag.consumeNote("暂无收购提案", true);
    const bidCards = bids
      .map((offer: any) => {
        const ownerName = OWNER_ARCHETYPES[offer.owner].name;
        bag.consumeNote(`S${offer.year} · ${offer.buyer}`);
        let footHtml = "";
        if (offer.decision) {
          bag.consumeNote(offer.decision, true);
          footHtml = `<span class="tag ${offer.decision.includes("通过") || offer.decision.includes("完成") ? "emerald" : ""}">${esc(offer.decision)}</span>`;
        } else {
          bag.consumeNote("注资只增加现金");
          const yesIdx = bag.takeLabel("支持收购", true);
          const noIdx = bag.takeLabel("反对收购", true);
          footHtml = `<p class="card-desc" style="margin:0 0 8px;">注资只增加现金，既有应付款和处罚继续执行。</p>
            <div class="office-btn-row">
              ${officeItemButton(bag.items, yesIdx, { cls: "is-emerald", ico: "check" })}
              ${officeItemButton(bag.items, noIdx, { cls: "is-danger", ico: "close" })}
            </div>`;
        }
        return `<section class="card ${offer.decision ? "" : "amber-top"}">
          <div class="card-kicker">
            <span class="card-title" style="margin:0;">${icon("shield")} S${offer.year} · ${esc(offer.buyer)}</span>
            <span class="tag ${OWNER_ARCHETYPES[offer.owner].tagCls}">${esc(ownerName)}</span>
          </div>
          <div class="kv-grid mono" style="margin-bottom:8px;">
            <div class="kv-box"><span>承诺注资</span><strong style="color:var(--emerald);">+€${offer.cash}M</strong></div>
            <div class="kv-box"><span>未来目标</span><strong>${esc(offer.goal)}</strong></div>
          </div>
          ${footHtml}
        </section>`;
      })
      .join("");

    return `
      ${officeCrumbBar([{ label: "建设与经营", page: "ops" }, { label: "收购与股权" }])}
      <section class="card navy-top">
        <div class="card-kicker"><span>当前股权与财政预警</span><span class="tag ${ownerArchetype(s).tagCls}">${esc(ownerArchetype(s).name)}</span></div>
        <div class="kv-grid mono">
          <div class="kv-box"><span>连续工资缺口</span><strong style="color:${(op.deficit ?? 0) > 0 ? "var(--rose)" : "var(--emerald)"};">${op.deficit ?? 0} / 2 季</strong></div>
          <div class="kv-box"><span>历史收购提案</span><strong>${bids.length} 份</strong></div>
        </div>
      </section>
      ${bidCards || '<div class="office-empty">暂无俱乐部收购提案记录。连续出现严重财政缺口时可能引来外部财团报价。</div>'}
      ${renderOfficeFallback(bag)}
    `;
  }

  // 4.6 经营总览（ops）
  bag.consumeNote(s.clubName + " · 可用预算");
  const totalLv = (Object.keys(facilityRules) as FacilityId[]).reduce(
    (sum, k) => sum + facilityLevel(s, k),
    0,
  );
  const maxLv = (Object.keys(facilityRules) as FacilityId[]).reduce(
    (sum, k) => sum + facilityRules[k].costs.length,
    0,
  );
  const buildingCount = Object.keys(op.building ?? {}).length;
  const activeCampaigns = (op.campaigns ?? []).filter((c: any) => c?.fee > 0).length;
  const plan = currentPlan(s, op);
  const hasBidVote = !!(bid && !bid.decision);

  const opsTiles = [
    officeTileButton(bag.items, bag.takePage("ops:build"), {
      ico: "building",
      tone: buildingCount ? "amber" : "royal",
      badge: buildingCount ? `施工中 ${buildingCount}` : `${totalLv}/${maxLv} 级`,
      badgeCls: buildingCount ? "amber" : "royal",
      desc: `球场 Lv.${facilityLevel(s, "stadium")} · 训练 Lv.${facilityLevel(s, "training")} · 医疗 Lv.${facilityLevel(s, "medical")} · 球探 Lv.${facilityLevel(s, "scout")}`,
      footLeft: "开工仅扣现金，不影响 FFP",
    }),
    officeTileButton(bag.items, bag.takePage("ops:ticket"), {
      ico: "ticket",
      tone: "emerald",
      badge: `${ticketOptions[op.ticket ?? 1].label}票价`,
      badgeCls: "emerald",
      desc: "按对手与球场容量调节优惠、标准或高价档位，查阅各季主场实收票据。",
      footLeft: `球场容量 ${facilityEffect("stadium", facilityLevel(s, "stadium"))}`,
    }),
    officeTileButton(bag.items, bag.takePage("ops:market"), {
      ico: "globe",
      tone: "royal",
      badge: activeCampaigns ? `推广中 ${activeCampaigns}` : "2 大区域",
      badgeCls: activeCampaigns ? "emerald" : "royal",
      desc: "深耕亚洲与美洲海外市场，结合当地球星拉升季末商业与转播回报。",
      footLeft: "T12 自动结算入账",
    }),
    officeTileButton(bag.items, bag.takePage("ops:plan"), {
      ico: "calendar",
      tone: plan ? "emerald" : "violet",
      badge: plan ? `达标 +€${plan.bonus}M` : "未签约",
      badgeCls: plan ? "emerald" : "",
      desc: "与董事会协商三年或五年里程碑，每年达标额外追加下季转会预算。",
      footLeft: plan ? `始于 S${plan.start}` : "支持重谈与还价",
    }),
    officeTileButton(bag.items, bag.takePage("ops:bid"), {
      ico: "shield",
      tone: hasBidVote ? "amber" : "navy",
      badge: hasBidVote ? "待表决" : `${(op.bids ?? []).length} 条`,
      badgeCls: hasBidVote ? "amber" : "",
      desc: "查看俱乐部股权变动与外部收购提案，关键收购由总监参与表决。",
      footLeft: `老板：${ownerArchetype(s).name}`,
    }),
  ].join("");

  return `
    <section class="card navy-top">
      <div class="card-kicker">
        <span class="card-title" style="margin:0;">${icon("building")} ${esc(s.clubName)} · 经营财政概览</span>
        <span class="tag ${ownerArchetype(s).tagCls}">${esc(ownerArchetype(s).short)}</span>
      </div>
      <div class="kv-grid mono">
        <div class="kv-box"><span>可用预算</span><strong style="color:var(--emerald);">€${usableCash(s)}M</strong></div>
        <div class="kv-box"><span>FFP 余量</span><strong style="color:${s.ffpMargin < 0 ? "var(--rose)" : "var(--navy)"};">${fmtEurSigned(s.ffpMargin)}</strong></div>
        <div class="kv-box"><span>设施总等级</span><strong>${totalLv} / ${maxLv} 级</strong></div>
        <div class="kv-box"><span>当前票价档</span><strong>${esc(ticketOptions[op.ticket ?? 1].label)}</strong></div>
      </div>
    </section>
    <div class="office-card-grid">${opsTiles}</div>
    ${renderOfficeFallback(bag)}
  `;
}

/* ============================================================
 * 5. 转会与球员生涯（trade:*）
 * ============================================================ */
function renderOfficeTrade(s, page: string, bag: OfficeBag): string {
  const [, section, encoded] = page.split(":");
  const id = decodeURIComponent(encoded || "");
  const backTradeIdx =
    section !== "home" ? bag.takePage("trade:home") : -1;

  // 5.1 总览
  if (section === "home") {
    const active = s.squad.filter(
      (p: any) => p.exitRequest || p.payClaim || p.retirement,
    );
    bag.consumeNote("待处理 · ");
    const activeRows = active
      .map((p: any) => {
        const idx = bag.takePage(
          "trade:player:" + encodeURIComponent(worldPersonKey(p)),
        );
        const tagCls = p.exitRequest
          ? "rose"
          : p.payClaim
            ? "amber"
            : "violet";
        const tagText = p.exitRequest
          ? "离队申请"
          : p.payClaim
            ? "加薪诉求"
            : "退役计划";
        return officeItemButton(bag.items, idx, {
          cls: "is-sub",
          right: `<span class="fold-left"><span class="tag ${tagCls}">${tagText}</span><span class="office-act-arrow">${icon("chevronRight", "ico-sm")}</span></span>`,
        });
      })
      .join("");

    const pressureBtns: string[] = [];
    if (isWindowOpen(s)) {
      for (const t of allMarketTargets(s)) {
        const offer = pendingBidPressure(s, t);
        if (!offer) continue;
        const idx = bag.takePrefix(t.name + " · 跟进经纪人施压", true);
        if (idx >= 0) {
          pressureBtns.push(
            officeItemButton(bag.items, idx, {
              cls: "is-warn is-list-item",
              ico: "megaphone",
            }),
          );
        }
      }
    }

    const reportCount = Object.keys(s.director.estimates ?? {}).length;
    const alumniCount = s.world.former.filter(
      (p: any) => p.retired && p.retirement?.coach,
    ).length;
    const offerCount = availableTargets(s).length;

    const tradeTiles = [
      officeTileButton(bag.items, bag.takePage("trade:leagues"), {
        ico: "globe",
        tone: "royal",
        badge: `${LEAGUES.length} 联赛`,
        badgeCls: "royal",
        desc: "浏览世界各国俱乐部一线队名单，对心仪球员直接发起询价。",
        footLeft: isWindowOpen(s) ? "当前窗口可谈" : "休窗期可先考察",
      }),
      officeTileButton(bag.items, bag.takePage("trade:offers"), {
        ico: "tag",
        tone: isWindowOpen(s) ? "emerald" : "navy",
        badge: `${offerCount} 名目标`,
        badgeCls: isWindowOpen(s) ? "emerald" : "",
        desc: "查看挂牌与自由市场目标详情，执行定向精查或自主加入竞价。",
        footLeft: isWindowOpen(s) ? "夏窗/冬窗开放中" : "休窗等待开启",
      }),
      officeTileButton(bag.items, bag.takePage("trade:squad"), {
        ico: "users",
        tone: "navy",
        badge: `${s.squad.length} 人`,
        badgeCls: "royal",
        desc: "检视全队职业目标达成进度，管理顶薪匹配条款、加薪与退役挽留。",
        footLeft: active.length ? `${active.length} 人有待处理事项` : "队内情绪平稳",
      }),
      officeTileButton(bag.items, bag.takePage("trade:coaches"), {
        ico: "award",
        tone: "violet",
        badge: alumniCount ? `${alumniCount} 名可选` : "暂无",
        badgeCls: alumniCount ? "violet" : "",
        desc: "发掘退役后有意转型执教的本队名宿，可直接聘任为主帅。",
        footLeft: "保留原球员完整履历",
      }),
      officeTileButton(bag.items, bag.takePage("trade:reports"), {
        ico: "compass",
        tone: "amber",
        badge: `${reportCount} 份报告`,
        badgeCls: reportCount ? "amber" : "",
        desc: "对比球探初评区间与实际能力潜力，追踪加盟后的成长与出场。",
        footLeft: "初评快照永久留存",
      }),
    ].join("");

    return `
      <section class="card ${active.length ? "amber-top" : "emerald-top"}">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("users")} 待处理球员诉求</span>
          <span class="tag ${active.length ? "rose" : "emerald"} mono">${active.length} 人</span>
        </div>
        ${activeRows ? `<div class="office-grid-2">${activeRows}</div>` : '<p class="card-desc" style="margin:0;">当前没有待处理的加薪诉求、离队申请或退役预告。</p>'}
      </section>
      ${
        pressureBtns.length
          ? `<section class="card royal-top">
              <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("megaphone")} 经纪人施压跟进</span><span class="tag amber">${pressureBtns.length} 条</span></div>
              <div class="stack-col">${pressureBtns.join("")}</div>
            </section>`
          : ""
      }
      <div class="office-card-grid">${tradeTiles}</div>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 5.2 选联赛 / 选俱乐部 / 选球员询价
  if (section === "leagues") {
    const btns = LEAGUES.map((l) => {
      const idx = bag.takePage("trade:league:" + l);
      return `<button type="button" class="office-action office-league-btn" data-act="office-item" data-index="${idx}"><span class="office-league-top"><span class="office-act-label">${esc(l)}</span><span class="tag">${isSecondTier(l) ? "次级" : "顶级"}</span></span><span class="office-league-meta">点击浏览对手名单</span></button>`;
    }).join("");
    return `
      ${officeCrumbBar(
        [{ label: "转会与生涯", page: "trade:home" }, { label: "对手名单与询价" }],
        officeItemButton(bag.items, backTradeIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card royal-top">
        <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("globe")} 选择目标联赛</span><span class="tag royal">${LEAGUES.length} 联赛</span></div>
        <div class="office-league-grid">${btns}</div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  if (section === "league") {
    const backLeaguesIdx = bag.takePage("trade:leagues");
    const clubs = worldClubList(s).filter(
      (c: any) => c.clubId !== s.clubId && c.league === id,
    );
    const clubBtns = clubs
      .map((c: any) => {
        const idx = bag.takePage("trade:club:" + c.clubId);
        return `<button type="button" class="office-action" data-act="office-item" data-index="${idx}"><span class="office-act-main"><span class="office-act-label">${esc(c.name)}</span><span class="office-act-sub mono">声望 ${worldReputation(s, c.clubId)}</span></span><span class="office-act-crest">${renderClubCrest(c.clubId, "sm", c.name)}</span><span class="office-act-arrow">${icon("chevronRight", "ico-sm")}</span></button>`;
      })
      .join("");
    return `
      ${officeCrumbBar(
        [
          { label: "转会与生涯", page: "trade:home" },
          { label: "选择联赛", page: "trade:leagues" },
          { label: id },
        ],
        officeItemButton(bag.items, backLeaguesIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card royal-top">
        <div class="card-kicker"><span class="card-title" style="margin:0;">${esc(id)} 对手俱乐部</span><span class="tag mono">${clubs.length} 队</span></div>
        <div class="office-grid-2">${clubBtns}</div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  if (section === "club") {
    const clubName = CLUB_BY_ID[id]?.display_name || id;
    const lg = worldLeague(s, id);
    bag.consumeNote(clubName + " · 选择球员询价");
    const backLgIdx = bag.takePage("trade:league:" + lg);
    const roster = worldRoster(s, id);
    const playerBtns = roster
      .map((p: any) => {
        const label = p.name + " · " + p.position + " · " + p.age + "岁";
        const idx = bag.takeLabel(label, true);
        return officeItemButton(bag.items, idx, {
          cls: "is-sub",
          right: `<span class="tag royal">询价 →</span>`,
        });
      })
      .join("");
    return `
      ${officeCrumbBar(
        [
          { label: "转会与生涯", page: "trade:home" },
          { label: lg, page: "trade:league:" + lg },
          { label: clubName },
        ],
        officeItemButton(bag.items, backLgIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card navy-top">
        <div class="card-kicker">
          <span class="fold-left">${renderClubCrest(id, "sm", clubName)} <strong style="color:var(--navy);">${esc(clubName)} · 主动询价</strong></span>
          <span class="tag royal mono">${roster.length} 人</span>
        </div>
        <div class="office-grid-2">${playerBtns}</div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 5.3 挂牌目标与竞价
  if (section === "offers") {
    const open = isWindowOpen(s);
    if (!open) bag.consumeNote("夏窗 T3");
    const targets = availableTargets(s);
    const targetBtns = targets
      .map((t: any) => {
        const idx = bag.takePage("trade:target:" + encodeURIComponent(t.player_id));
        const view = scoutPreview(s, t);
        return officeItemButton(bag.items, idx, {
          sub: `${esc(t.position)} · ${t.age} 岁 · 能力 ${esc(view.ability)} / 潜力 ${esc(view.potential)}`,
          right: `<span class="fold-left"><span class="tag emerald mono">€${effectiveAskingFee(s, t)}M</span><span class="office-act-arrow">${icon("chevronRight", "ico-sm")}</span></span>`,
        });
      })
      .join("");
    return `
      ${officeCrumbBar(
        [{ label: "转会与生涯", page: "trade:home" }, { label: "挂牌目标与自由竞价" }],
        officeItemButton(bag.items, backTradeIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      ${!open ? `<div class="office-callout">${icon("calendar", "ico-sm")}<span>当前为休窗期，夏窗 T3、T4 和冬窗 T8 开放正式竞价签约。</span></div>` : ""}
      <section class="card royal-top">
        <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("tag")} 市场可竞价目标</span><span class="tag royal mono">${targets.length} 人</span></div>
        ${targetBtns ? `<div class="office-grid-2">${targetBtns}</div>` : '<div class="office-empty">当前窗口暂无可用目标。</div>'}
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  if (section === "target") {
    const t = getTargetDef(s, id);
    if (!t || !isTargetAvailable(s, id)) {
      return `
        ${officeCrumbBar(
          [{ label: "转会与生涯", page: "trade:home" }, { label: "目标不可谈" }],
          officeItemButton(bag.items, backTradeIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
        )}
        ${renderOfficeFallback(bag)}
      `;
    }
    const view = scoutPreview(s, t);
    bag.consumeNote(t.name + " · " + t.position);
    bag.consumeNote("能力 " + view.ability);
    if (view.note) bag.consumeNote(view.note, true);
    bag.consumeNote("参考价 €");
    const inspectIdx = bag.takePrefix("定向精查", true);
    const bidIdx = bag.takePrefix("加入竞价", true);
    return `
      ${officeCrumbBar(
        [
          { label: "转会与生涯", page: "trade:home" },
          { label: "市场目标", page: "trade:offers" },
          { label: t.name },
        ],
        officeItemButton(bag.items, backTradeIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card royal-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${esc(t.name)} <span class="tag royal">${esc(t.position)}</span> <span class="tag">${t.age} 岁</span></span>
          <span class="tag ${view.known ? "emerald" : "amber"}">${view.known ? "已精查" : "初评区间"}</span>
        </div>
        <div class="kv-grid mono" style="margin-bottom:8px;">
          <div class="kv-box"><span>评估能力</span><strong>${esc(view.ability)}</strong></div>
          <div class="kv-box"><span>评估潜力</span><strong>${esc(view.potential)}</strong></div>
          <div class="kv-box"><span>参考转会费</span><strong style="color:var(--emerald);">€${effectiveAskingFee(s, t)}M</strong></div>
          <div class="kv-box"><span>预期周薪</span><strong>€${marketWage(s, t.desired_wage_k)}K</strong></div>
        </div>
        ${view.note ? `<p class="card-desc">${esc(view.note)}</p>` : ""}
        <div class="office-btn-row">
          ${officeItemButton(bag.items, bidIdx, { cls: "is-primary", ico: "transfer" })}
          ${officeItemButton(bag.items, inspectIdx, { cls: "is-warn", ico: "compass" })}
        </div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 5.4 全队职业目标 & 单人详情
  if (section === "squad") {
    const rows = s.squad
      .map((p: any) => {
        const idx = bag.takePage(
          "trade:player:" + encodeURIComponent(worldPersonKey(p)),
        );
        const hasIssue = !!(p.exitRequest || p.payClaim || p.retirement);
        const goal = p.profile?.goal;
        const badge = p.exitRequest
          ? '<span class="tag rose">离队</span>'
          : p.payClaim
            ? '<span class="tag amber">加薪</span>'
            : p.retirement
              ? '<span class="tag violet">退役</span>'
              : goal?.done
                ? '<span class="tag emerald">已达成</span>'
                : `<span class="tag">${esc(p.position)}</span>`;
        return officeItemButton(bag.items, idx, {
          cls: hasIssue ? "is-warn is-list-item" : "",
          sub: `${esc(p.position)} · ${p.age} 岁 · €${p.wage_k}K/周`,
          right: `<span class="fold-left">${badge}<span class="office-act-arrow">${icon("chevronRight", "ico-sm")}</span></span>`,
        });
      })
      .join("");
    return `
      ${officeCrumbBar(
        [{ label: "转会与生涯", page: "trade:home" }, { label: "全队职业目标" }],
        officeItemButton(bag.items, backTradeIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card navy-top">
        <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("users")} 全队职业目标与合同诉求</span><span class="tag royal mono">${s.squad.length} 人</span></div>
        <div class="office-grid-2">${rows}</div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  if (section === "player") {
    const p = s.squad.find((x: any) => worldPersonKey(x) === id);
    const backSquadIdx = bag.takePage("trade:squad");
    if (!p) {
      return `
        ${officeCrumbBar([{ label: "转会与生涯", page: "trade:home" }, { label: "球员档案" }])}
        ${renderOfficeFallback(bag)}
      `;
    }
    bag.consumeNote(p.name + " · " + p.age + "岁");
    const goal = p.profile?.goal;
    if (goal) bag.consumeNote(goal.text);
    if (p.matchPay) bag.consumeNote("合同约定 · 最高薪匹配", true);

    let retireCard = "";
    if (p.retirement) {
      bag.consumeNote("预计第 " + p.retirement.year + " 季末退役");
      const keepIdx = bag.takeLabel("尝试挽留一季", true);
      retireCard = `<section class="card violet-top">
        <div class="card-kicker"><span>退役计划</span><span class="tag violet">S${p.retirement.year} 季末</span></div>
        <p class="card-desc">球员计划于第 ${p.retirement.year} 赛季结束后挂靴。</p>
        ${keepIdx >= 0 ? officeItemButton(bag.items, keepIdx, { cls: "is-primary", ico: "handshake" }) : '<span class="tag">已沟通过挽留事宜</span>'}
      </section>`;
    }

    let exitCard = "";
    if (p.exitRequest) {
      const req = p.exitRequest;
      bag.consumeNote(req.status + " · ");
      const allowIdx = bag.takeLabel("同意放人", true);
      const rejectIdx = bag.takePrefix("拒绝离队", true);
      const talkIdx = bag.takePrefix("留队协商", true);
      const listIdx = bag.takeLabel("重新与买家谈判", true);
      if (!isWindowOpen(s)) bag.consumeNote("转会窗开放后可以挂牌", true);
      exitCard = `<section class="card rose-top">
        <div class="card-kicker"><span>离队申请</span><span class="tag rose">${esc(req.status)}</span></div>
        <p class="card-desc">诉求原因：${esc(Object.values(req.reasons).join("，"))}</p>
        <div class="office-btn-row">
          ${officeItemButton(bag.items, allowIdx, { cls: "is-warn", ico: "check" })}
          ${officeItemButton(bag.items, talkIdx, { cls: "is-primary", ico: "handshake" })}
          ${officeItemButton(bag.items, rejectIdx, { cls: "is-danger", ico: "close" })}
          ${officeItemButton(bag.items, listIdx, { cls: "is-emerald", ico: "transfer" })}
        </div>
        ${!isWindowOpen(s) ? '<p class="card-desc" style="margin:6px 0 0;">转会窗开放后可直接挂牌与买家谈判。</p>' : ""}
      </section>`;
    }

    let payCard = "";
    if (p.payClaim) {
      bag.consumeNote("参照" + p.payClaim.name);
      bag.consumeNote("当前周薪空间");
      const block =
        renewalBlock(s, p) || contractWages(s, p.payClaim.wage, p).block;
      if (block) bag.consumeNote(block, true);
      const renewIdx = bag.takeLabel("协商新合同", true);
      const denyIdx = bag.takePrefix("拒绝加薪", true);
      payCard = `<section class="card amber-top">
        <div class="card-kicker"><span>加薪诉求</span><span class="tag amber mono">目标 €${p.payClaim.wage}K/周</span></div>
        <p class="card-desc">参照 <strong>${esc(p.payClaim.name)}</strong> 的周薪 €${p.payClaim.wage}K 要求加薪（当前周薪空间 €${wageRoom(s)}K）。</p>
        ${block ? `<div class="office-callout rose" style="margin-bottom:8px;">${icon("lock", "ico-sm")}<span>${esc(block)}</span></div>` : ""}
        <div class="office-btn-row">
          ${officeItemButton(bag.items, renewIdx, { cls: "is-primary", ico: "handshake" })}
          ${officeItemButton(bag.items, denyIdx, { cls: "is-danger", ico: "close" })}
        </div>
      </section>`;
    }

    return `
      ${officeCrumbBar(
        [
          { label: "转会与生涯", page: "trade:home" },
          { label: "全队目标", page: "trade:squad" },
          { label: p.name },
        ],
        officeItemButton(bag.items, backSquadIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card navy-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${esc(p.name)} <span class="tag royal">${esc(p.position)}</span></span>
          <span class="tag">${esc(p.role_promise)}</span>
        </div>
        <div class="kv-grid mono">
          <div class="kv-box"><span>年龄 / 能力</span><strong>${p.age} 岁 · ${p.ability}</strong></div>
          <div class="kv-box"><span>周薪</span><strong>€${p.wage_k}K / 周</strong></div>
          <div class="kv-box"><span>职业目标</span><strong>${goal ? esc(goal.text) : "尚未表态"}</strong></div>
          <div class="kv-box"><span>特殊条款</span><strong>${p.matchPay ? "最高薪匹配" : "常规合同"}</strong></div>
        </div>
      </section>
      ${exitCard}
      ${payCard}
      ${retireCard}
      ${renderOfficeFallback(bag)}
    `;
  }

  // 5.5 退役球员转任教练
  if (section === "coaches") {
    const alumni = s.world.former.filter(
      (p: any) => p.retired && p.retirement?.coach,
    );
    if (!alumni.length) bag.consumeNote("暂无愿意执教");
    const cards = alumni
      .map((p: any) => {
        const coach = graduateCoach(s, p);
        bag.consumeNote(p.name + " · " + coach.tactic);
        let foot = "";
        if (p.retirement.hired) {
          bag.consumeNote("曾获聘本队主帅");
          foot = '<span class="tag emerald">曾获聘本队主帅 · 球员履历已保留</span>';
        } else {
          const hireIdx = bag.takePrefix("聘为主帅", true);
          foot = officeItemButton(bag.items, hireIdx, {
            cls: "is-primary",
            ico: "users",
          });
        }
        return `<section class="card violet-top office-fac-card">
          <div class="card-kicker">
            <span class="card-title" style="margin:0;">${esc(p.name)}</span>
            <span class="tag violet">${esc(coach.tactic)}</span>
          </div>
          <div class="kv-grid mono">
            <div class="kv-box"><span>执教能力</span><strong>${coach.ability}</strong></div>
            <div class="kv-box"><span>要求年薪</span><strong>€${coach.asking_wage_m_year}M</strong></div>
          </div>
          <div class="office-fac-foot">${foot}</div>
        </section>`;
      })
      .join("");
    return `
      ${officeCrumbBar(
        [{ label: "转会与生涯", page: "trade:home" }, { label: "退役球员与执教" }],
        officeItemButton(bag.items, backTradeIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      ${cards ? `<div class="office-card-grid">${cards}</div>` : '<div class="office-empty">暂无退役后愿意转任主帅的本队旧将。</div>'}
      ${renderOfficeFallback(bag)}
    `;
  }

  // 5.6 球探估计列表 & 单份复盘
  if (section === "reports") {
    const reports = Object.values<any>(s.director.estimates ?? {}).reverse();
    if (!reports.length) bag.consumeNote("先派遣球探");
    const rows = reports
      .map((r: any) => {
        const idx = bag.takePage("trade:review:" + encodeURIComponent(r.id));
        return officeItemButton(bag.items, idx, {
          sub: `能力初估 ${r.ca.range} · 潜力初估 ${r.pa.range} · 球探 ${r.level}★`,
          right: `<span class="fold-left"><span class="tag ${r.revealed ? "emerald" : "amber"}">${r.revealed ? "可复盘" : "初评"}</span><span class="office-act-arrow">${icon("chevronRight", "ico-sm")}</span></span>`,
        });
      })
      .join("");
    return `
      ${officeCrumbBar(
        [{ label: "转会与生涯", page: "trade:home" }, { label: "球探估计与复盘" }],
        officeItemButton(bag.items, backTradeIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card amber-top">
        <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("compass")} 球探初评档案</span><span class="tag amber mono">${reports.length} 份</span></div>
        ${rows ? `<div class="office-grid-2">${rows}</div>` : '<div class="office-empty">尚未生成球探初评，请先派遣球探、浏览市场或向对手询价。</div>'}
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  if (section === "review") {
    const report = s.director.estimates?.[id];
    const backReportsIdx = bag.takePage("trade:reports");
    if (!report) {
      return `
        ${officeCrumbBar([{ label: "转会与生涯", page: "trade:home" }, { label: "球探复盘" }])}
        ${renderOfficeFallback(bag)}
      `;
    }
    bag.consumeNote(report.name + " · 球探 ");
    const visible = report.revealed || !s.director.fog;
    const compareCards = [
      ["能力 (CA)", "能力", report.ca],
      ["潜力 (PA)", "潜力", report.pa],
    ]
      .map(([title, rawLabel, entry]: [string, string, any]) => {
        bag.consumeNote(rawLabel + "初估 ");
        let actualHtml = `<span class="tag amber">待精查或签约后揭晓</span>`;
        if (visible) {
          bag.consumeNote("当时实际 " + entry.actual);
          const error = entry.predicted - entry.actual;
          const accuracy =
            error === 0
              ? "判断准确"
              : (error > 0 ? "高估 " : "低估 ") + Math.abs(error);
          const accCls =
            error === 0
              ? "emerald"
              : Math.abs(error) <= 3
                ? "royal"
                : "rose";
          actualHtml = `<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:6px;">
            <span class="mono" style="font-size:12px;">当时实际 <strong>${entry.actual}</strong></span>
            <span class="tag ${accCls}">${accuracy}</span>
          </div>`;
        }
        return `<div class="kv-box">
          <span>${title} 初估</span>
          <strong class="mono">${entry.predicted} <small style="font-size:11px;font-weight:600;color:var(--muted);">(${esc(entry.range)})</small></strong>
          ${actualHtml}
        </div>`;
      })
      .join("");

    const p = s.squad.find((x: any) => worldPersonKey(x) === report.key);
    let followHtml = "";
    if (visible && p) {
      const change = p.ability - report.ca.actual;
      const games = p.stats?.season === s.season ? p.stats.games : 0;
      bag.consumeNote("后续能力变化 ");
      followHtml = `<div class="office-callout emerald">${icon("sprout", "ico-sm")}<span>加盟后追踪：能力变化 <strong class="mono">${change > 0 ? "+" : ""}${change}</strong> · 本季出场 <strong class="mono">${games}</strong> 次</span></div>`;
    }
    const targetIdx = bag.takePage("trade:target:" + encodeURIComponent(id));
    const reApproachIdx = bag.takePrefix("重新询价", true);
    if (!p && targetIdx < 0 && reApproachIdx < 0)
      bag.consumeNote("当前不可谈", true);

    return `
      ${officeCrumbBar(
        [
          { label: "转会与生涯", page: "trade:home" },
          { label: "球探复盘", page: "trade:reports" },
          { label: report.name },
        ],
        officeItemButton(bag.items, backReportsIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card amber-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${esc(report.name)} · 初评复盘</span>
          <span class="tag royal mono">球探 ${report.level}★ · 网络 ${report.network} 级</span>
        </div>
        <div class="office-grid-2" style="margin-bottom:8px;">${compareCards}</div>
        ${followHtml}
        ${targetIdx >= 0 || reApproachIdx >= 0 ? `<div class="office-btn-row" style="margin-top:8px;">${officeItemButton(bag.items, targetIdx, { cls: "is-primary", ico: "tag" })}${officeItemButton(bag.items, reApproachIdx, { cls: "is-primary", ico: "transfer" })}</div>` : ""}
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  return renderOfficeFallback(bag);
}

/* ============================================================
 * 6. 大名单与医疗（health*）
 * ============================================================ */
function renderOfficeHealth(s, page: string, bag: OfficeBag): string {
  const rules = squadRules(s.league);

  // 6.1 联赛大名单报名
  if (page === "health:roster") {
    const keys = draftRegistration(s);
    const totals = rosterTotals(
      s.squad.filter((p: any) => keys.includes(worldPersonKey(p))),
      s.clubId,
      rules,
    );
    const locked = registrationBlock(s);
    bag.consumeNote("大名单 ");
    bag.consumeNote("本土 ");
    bag.consumeNote("外援 ");
    if (totals.block) bag.consumeNote(totals.block, true);
    if (locked) bag.consumeNote(locked, true);

    const submitIdx = bag.takeLabel("提交报名", true);
    const autoIdx = bag.takeLabel("使用自动建议", true);
    const resetIdx = bag.takeLabel("撤销未提交调整", true);

    const playerItems = s.squad
      .map((p: any) => {
        const key = worldPersonKey(p);
        const isIn = keys.includes(key);
        const isLocal = localPlayer(p, rules, s.clubId);
        const isYouth = locallyTrained(p, s.clubId);
        const label =
          (isIn ? "✓ " : "＋ ") +
          p.name +
          " · " +
          p.position +
          " · " +
          (isLocal ? "本土" : "外援") +
          (isYouth ? " 青训" : "");
        if (locked) {
          bag.consumeNote(label, true);
          return `<div class="office-roster-item ${isIn ? "is-in" : ""}" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span style="font-size:12.5px;font-weight:700;">${esc(label)}</span>
            <span class="tag ${isIn ? "emerald" : ""}">${isIn ? "已报" : "未报"}</span>
          </div>`;
        }
        const idx = bag.takeLabel(label, true);
        return officeItemButton(bag.items, idx, {
          cls: `office-roster-item ${isIn ? "is-in" : ""}`,
          right: `<span class="office-roster-tags"><span class="tag ${isIn ? "emerald" : ""}">${isIn ? "已入选" : "点击勾选"}</span><span class="tag mono">${p.ability}</span></span>`,
        });
      })
      .join("");

    return `
      ${officeCrumbBar(
        [{ label: "大名单与医疗", page: "health" }, { label: "联赛大名单报名" }],
        `<span class="tag ${locked ? "amber" : "emerald"}">${locked ? "报名锁定" : "可调整"}</span>`,
      )}
      <section class="card navy-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("clipboard")} ${esc(s.league)} 报名配额</span>
          <span class="tag royal mono">空缺保留 ${totals.reserved}</span>
        </div>
        <div class="kv-grid mono" style="margin-bottom:8px;">
          <div class="kv-box"><span>已选名单</span><strong style="color:${keys.length > totals.slots ? "var(--rose)" : "var(--navy)"};">${keys.length} / ${rules.size}</strong></div>
          <div class="kv-box"><span>本土球员</span><strong>${totals.locals}（需 ≥ ${rules.local}）</strong></div>
          <div class="kv-box"><span>本队青训</span><strong>${totals.youths}（需 ≥ ${rules.academy}）</strong></div>
          <div class="kv-box"><span>外援配额</span><strong style="color:${totals.foreign > rules.foreign ? "var(--rose)" : "var(--navy)"};">${totals.foreign} / ${rules.foreign} · 首发≤${rules.starters}</strong></div>
        </div>
        ${totals.block ? `<div class="office-callout rose" style="margin-bottom:8px;">${icon("alert", "ico-sm")}<span>${esc(totals.block)}</span></div>` : ""}
        ${locked ? `<div class="office-callout" style="margin-bottom:8px;">${icon("lock", "ico-sm")}<span>${esc(locked)}</span></div>` : ""}
        ${!locked ? `<div class="office-btn-row">${officeItemButton(bag.items, submitIdx, { cls: "is-emerald", ico: "check", hideArrow: true })}${officeItemButton(bag.items, autoIdx, { cls: "is-primary", ico: "sparkle", hideArrow: true })}${officeItemButton(bag.items, resetIdx, { cls: "is-sub", ico: "close", hideArrow: true })}</div>` : ""}
      </section>
      <section class="card">
        <div class="card-kicker"><span>一线队名单（点击切换报名资格）</span><span class="tag mono">${s.squad.length} 人</span></div>
        <div class="office-roster-grid">${playerItems}</div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 6.2 医疗总览
  const rosterIdx = bag.takePage("health:roster");
  const injured = s.squad.filter((p: any) => p.injuredRounds > 0);
  if (!injured.length) bag.consumeNote("目前没有伤员", true);
  const locked = registrationBlock(s);

  const injuryCards = injured
    .map((p: any) => {
      bag.consumeNote(p.name + " · 还需 ");
      if (p.treatment) bag.consumeNote("已安排治疗 · ");
      const planBtns: string[] = [];
      for (const plan of ["rest", "surgery", "rehab", "early"] as const) {
        const t = injuryPlan(s, p, plan);
        if (
          (plan === "surgery" && p.injuredRounds < 2) ||
          (p.treatment && (plan !== "early" || p.treatment.cleared))
        )
          continue;
        const name = {
          rest: "保守治疗",
          surgery: "手术",
          rehab: "强化康复",
          early: "提前复出",
        }[plan];
        if (plan === "early" && !t.allowed) {
          bag.consumeNote("提前复出 · 队医尚未许可", true);
          planBtns.push(
            `<div class="office-note" style="font-size:11.5px;">提前复出 · 队医尚未许可</div>`,
          );
          continue;
        }
        const label = `${name} €${t.fee}M · 缺席 ${t.estimate} 段 · 风险 ${Math.round(t.risk * 100)}%`;
        const idx = bag.takeLabel(label, true);
        const cls =
          plan === "early"
            ? "is-warn"
            : plan === "rehab"
              ? "is-primary"
              : "is-sub";
        planBtns.push(
          officeItemButton(bag.items, idx, { cls, ico: "medical" }),
        );
      }

      return `<section class="card rose-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${esc(p.name)} <span class="tag">${esc(p.position)}</span></span>
          <span class="tag rose mono">还需 ${p.injuredRounds} 赛段</span>
        </div>
        ${
          p.treatment
            ? `<div class="office-callout ${p.treatment.cleared ? "emerald" : "royal"}" style="margin-bottom:8px;">${icon("medical", "ico-sm")}<span>${p.treatment.cleared ? "已获许可提前复出" : "已安排疗程"} · 复发风险 <strong class="mono">${Math.round(p.treatment.risk * 100)}%</strong></span></div>`
            : ""
        }
        <div class="office-grid-2">${planBtns.join("")}</div>
      </section>`;
    })
    .join("");

  return `
    <section class="card royal-top">
      <div class="card-kicker">
        <span class="card-title" style="margin:0;">${icon("clipboard")} 联赛大名单管理</span>
        <span class="tag ${locked ? "amber" : "emerald"}">${locked ? "已锁定" : "窗口可调"}</span>
      </div>
      <p class="card-desc">正式比赛仅从已报名且未伤停球员中选人。医疗中心等级越高，康复越快且许可复发率越低。</p>
      ${officeTileButton(bag.items, rosterIdx, {
        ico: "clipboard",
        tone: "royal",
        badge: `上限 ${rules.size} 人`,
        badgeCls: "royal",
        desc: `本土保留 ${rules.local} · 本队青训 ${rules.academy} · 外援上限 ${rules.foreign} · 首发外援 ≤ ${rules.starters}`,
        footLeft: locked || "点击进入名单编辑",
      })}
    </section>
    <div class="section-heading"><span>队医室与伤员治疗</span><span class="mono">医疗中心 Lv.${facilityLevel(s, "medical")}</span></div>
    ${injuryCards || `<div class="card emerald-top"><div class="card-kicker"><span>伤病名单</span><span class="tag emerald">全员健康</span></div><p class="card-desc" style="margin:0;">目前一线队没有伤员，全员可正常参与轮换与比赛。</p></div>`}
    ${renderOfficeFallback(bag)}
  `;
}

/* ============================================================
 * 7. 历史馆与年度荣誉（history*）
 * ============================================================ */
function renderOfficeHistory(s, page: string, bag: OfficeBag): string {
  const h = heritage(s);
  const [, section, arg, season] = page.split(":");
  const year = Number(season) || h.year;
  const id =
    section === "league" || section === "awards" ? s.clubId : arg || s.clubId;
  const club = h.clubs[id];
  const name = historyName(id);
  const link = (target: string) => `history:${target}:${id}`;

  const renderSeasonPager = (path: string) => {
    const prevIdx =
      year > Math.ceil(h.start / 12) ? bag.takePage(`${path}:${year - 1}`) : -1;
    const nextIdx = year < h.year ? bag.takePage(`${path}:${year + 1}`) : -1;
    if (prevIdx < 0 && nextIdx < 0) return "";
    return `<div class="office-btn-row">${officeItemButton(bag.items, prevIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true })}<span class="tag royal mono">S${year}</span>${officeItemButton(bag.items, nextIdx, { cls: "is-compact is-sub", ico: "chevronRight" })}</div>`;
  };

  // 7.1 按赛事与俱乐部浏览
  if (section === "league") {
    const league = arg;
    if (!league) {
      const leagueBtns = LEAGUES.map((comp) => {
        const idx = bag.takePage("history:league:" + comp);
        const champ = h.champions[h.year]?.[comp];
        return `<button type="button" class="office-action office-league-btn" data-act="office-item" data-index="${idx}"><span class="office-league-top"><span class="office-act-label">${esc(comp)}</span><span class="tag">${isSecondTier(comp) ? "次级" : "顶级"}</span></span><span class="office-league-meta">${champ ? "冠军：" + esc(historyName(champ)) : "待结算"}</span></button>`;
      }).join("");
      return `
        ${officeCrumbBar([{ label: "历史馆", page: "history" }, { label: "按赛事查看" }])}
        <section class="card violet-top">
          <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("trophy")} 历届赛事档案</span><span class="tag violet">${LEAGUES.length} 项赛事</span></div>
          <div class="office-league-grid">${leagueBtns}</div>
        </section>
        ${renderOfficeFallback(bag)}
      `;
    }
    const champId = h.champions[year]?.[league];
    bag.consumeNote(`S${year} ${league} · 冠军 `);
    const pager = renderSeasonPager("history:league:" + league);
    const teams = new Set(
      Object.keys(h.clubs).filter(
        (key) => h.clubs[key].seasons[year]?.league === league,
      ),
    );
    if (year === h.year) {
      for (const t of worldClubList(s))
        if (t.league === league) teams.add(t.clubId);
    }
    const teamBtns = Array.from(teams)
      .map((key) => {
        const idx = bag.takePage("history:club:" + key);
        const isChamp = champId === key;
        return `<button type="button" class="office-action ${isChamp ? "is-warn is-list-item" : ""}" data-act="office-item" data-index="${idx}"><span class="office-act-main"><span class="office-act-label">${esc(historyName(key))}</span></span><span class="office-act-crest">${renderClubCrest(key, "sm", historyName(key))}</span>${isChamp ? '<span class="tag amber">冠军 ★</span>' : `<span class="office-act-arrow">${icon("chevronRight", "ico-sm")}</span>`}</button>`;
      })
      .join("");
    return `
      ${officeCrumbBar([
        { label: "历史馆", page: "history" },
        { label: "赛事档案", page: "history:league" },
        { label: `${league} S${year}` },
      ])}
      <section class="card amber-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("trophy")} S${year} ${esc(league)} 冠军</span>
          <span class="tag amber">${champId ? esc(historyName(champId)) : "尚未结算"}</span>
        </div>
        ${pager}
      </section>
      <section class="card">
        <div class="card-kicker"><span>参赛俱乐部历史馆</span><span class="tag mono">${teams.size} 队</span></div>
        <div class="office-grid-2">${teamBtns}</div>
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 7.2 年度颁奖
  if (section === "awards") {
    bag.consumeNote(`S${year} 年度颁奖`, true);
    const pager = renderSeasonPager("history:awards:world");
    const results = h.awards[year];
    if (!results) {
      bag.consumeNote("本季排名终审后颁奖", true);
      return `
        ${officeCrumbBar([{ label: "历史馆", page: "history" }, { label: `S${year} 年度颁奖` }])}
        <section class="card amber-top">
          <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("award")} S${year} 年度颁奖典礼</span><span class="tag amber">待终审</span></div>
          ${pager}
          <div class="office-empty" style="margin-top:8px;">本季排名终审后颁奖，将评选金球奖、金童奖、最佳总监与年度最佳 4-3-3 阵容。</div>
        </section>
        ${renderOfficeFallback(bag)}
      `;
    }
    bag.consumeNote(`${results.count} 名有正式出场记录`);
    bag.consumeNote("最佳总监按本人任内");
    bag.consumeNote("年度最佳阵容 · 4-3-3", true);
    const consumeWinner = (label: string, w: any) => {
      bag.consumeNote(label + " · " + (w?.name ?? "空缺"));
      if (w?.reason) bag.consumeNote(w.reason, true);
    };
    consumeWinner("金球奖", results.gold);
    consumeWinner("金童奖", results.youth);
    consumeWinner("最佳总监", results.director);
    for (const p of results.eleven) consumeWinner(historyRoles[p.role], p);

    const awardCard = (title: string, tone: string, w: any) => `<section class="card ${tone}">
      <div class="card-kicker"><span>${title}</span>${w?.score ? `<span class="tag amber mono">${w.score} 分</span>` : '<span class="tag">空缺</span>'}</div>
      <div class="card-title" style="font-size:15px;">${icon("award")} ${esc(w?.name ?? "空缺")}</div>
      ${w?.reason ? `<p class="card-desc" style="margin:0;">${esc(w.reason)}</p>` : ""}
    </section>`;

    return `
      ${officeCrumbBar([{ label: "历史馆", page: "history" }, { label: `S${year} 年度颁奖` }])}
      <section class="card violet-top">
        <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("trophy")} S${year} 足坛年度颁奖</span><span class="tag violet mono">${results.count} 名候选球员</span></div>
        <p class="card-desc">金童限季初未满 21 岁，按实际位置评分；最佳总监按任内战绩、合约目标、奖杯、交易和财政合规评选。</p>
        ${pager}
      </section>
      <div class="office-card-grid cols-3">
        ${awardCard("金球奖", "amber-top", results.gold)}
        ${awardCard("金童奖", "emerald-top", results.youth)}
        ${awardCard("最佳总监", "violet-top", results.director)}
      </div>
      ${renderXiBoard("S" + year + " 年度最佳阵容 · 4-3-3", results.eleven)}
      ${renderOfficeFallback(bag)}
    `;
  }

  // 7.3 俱乐部历史馆总览及各子页
  bag.consumeNote(name + " · 历史馆", true);
  const startNote =
    h.start > 1
      ? (bag.consumeNote("逐场记录从 "),
        `<div class="office-callout royal">${icon("calendar", "ico-sm")}<span>逐场记录从 ${esc(operationDate(h.start))} 起，之前缺少出场和进球依据。</span></div>`)
      : "";

  if (!section || section === "club") {
    let trophies = 0;
    for (const comps of Object.values(h.champions ?? {})) {
      for (const team of Object.values(comps)) if (team === id) trophies++;
    }
    const coachCount = club?.coaches?.length ?? 0;
    const buyTop = Object.values(club?.buys ?? {}).sort((a, b) => b.fee - a.fee)[0];
    const dynastyDone = (club?.streaks ?? []).filter((st) => st?.first).length;

    const tiles = [
      officeTileButton(bag.items, bag.takePage("history:league"), {
        ico: "globe",
        tone: "royal",
        badge: `${LEAGUES.length} 联赛`,
        badgeCls: "royal",
        desc: "按国家赛事检索历届冠军与任意俱乐部历史档案。",
      }),
      officeTileButton(bag.items, bag.takePage("history:awards"), {
        ico: "award",
        tone: "amber",
        badge: `S${h.year}`,
        badgeCls: "amber",
        desc: "查阅金球奖、金童奖、最佳总监与年度最佳 4-3-3 阵容。",
      }),
      officeTileButton(bag.items, bag.takePage(link("titles")), {
        ico: "trophy",
        tone: "amber",
        badge: `${trophies} 冠`,
        badgeCls: trophies ? "amber" : "",
        desc: "查看各季排名、队史荣誉陈列柜及同期各国联赛冠军。",
      }),
      officeTileButton(bag.items, bag.takePage(link("terms")), {
        ico: "users",
        tone: "navy",
        badge: `${coachCount} 任主帅`,
        badgeCls: "royal",
        desc: "回溯历任主帅执教周期，以及队史最高价引进与出售纪录。",
      }),
      officeTileButton(bag.items, bag.takePage(link("records")), {
        ico: "chart",
        tone: "emerald",
        desc: "队史累计与单季正式比赛出场、进球、助攻及最年轻进球纪录。",
      }),
      officeTileButton(bag.items, bag.takePage(link("xi")), {
        ico: "shield",
        tone: "emerald",
        badge: "4-3-3",
        badgeCls: "emerald",
        desc: "基于本队历史正式出场与评分评选出的队史最佳十一人。",
      }),
      officeTileButton(bag.items, bag.takePage(link("revenge")), {
        ico: "flame",
        tone: "rose",
        desc: "追踪旧将面对老东家取得关键进球或赛场复仇的高光时刻。",
      }),
      officeTileButton(bag.items, bag.takePage(link("dynasty")), {
        ico: "sparkle",
        tone: "violet",
        badge: `${dynastyDone}/3 王朝`,
        badgeCls: dynastyDone ? "violet" : "",
        desc: "连冠王朝、青训王朝与破纪录王朝连续 3 季达成进度追踪。",
      }),
    ].join("");

    return `
      <section class="card violet-top">
        <div class="card-kicker">
          <span class="fold-left">
            ${renderClubCrest(id, "md", name)}
            <span>
              <strong style="display:block;font-size:15px;color:var(--navy);">${esc(name)} · 历史馆</strong>
              <small style="font-size:11px;color:var(--muted);">队史荣誉、纪录与传奇名宿殿堂</small>
            </span>
          </span>
          <span class="tag violet mono">S${h.year}</span>
        </div>
        <div class="kv-grid mono">
          <div class="kv-box"><span>队史奖杯</span><strong style="color:var(--amber);">${trophies} 座</strong></div>
          <div class="kv-box"><span>记录主帅</span><strong>${coachCount} 任</strong></div>
          <div class="kv-box"><span>标王引援</span><strong>${buyTop ? "€" + buyTop.fee + "M" : "暂无"}</strong></div>
          <div class="kv-box"><span>王朝称号</span><strong style="color:var(--violet);">${dynastyDone} / 3</strong></div>
        </div>
      </section>
      ${startNote}
      <div class="office-card-grid">${tiles}</div>
      ${renderOfficeFallback(bag)}
    `;
  }

  const backClubIdx = bag.takePage(link("club"));
  if (!club) {
    bag.consumeNote("本队暂无记录", true);
    return `
      ${officeCrumbBar(
        [{ label: `${name} 历史馆`, page: link("club") }, { label: "暂无记录" }],
        officeItemButton(bag.items, backClubIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <div class="office-empty">本队暂无正式比赛历史记录。</div>
      ${renderOfficeFallback(bag)}
    `;
  }

  const result = club.seasons[year];

  // 7.4 历届冠军与排名
  if (section === "titles") {
    bag.consumeNote(`S${year} · `);
    const pager = renderSeasonPager(link("titles"));
    const yearChamps = Object.entries(h.champions[year] ?? {}).map(
      ([lg, winner]) => {
        bag.consumeNote(lg + "冠军 · " + historyName(winner));
        return `<div class="row-item sub ${winner === id ? "pinned-row" : ""}">
          <div class="row-left">
            <strong>${renderClubCrest(winner, "xs", historyName(winner))} ${esc(historyName(winner))}${winner === id ? " ★" : ""}</strong>
            <small>${esc(lg)}冠军</small>
          </div>
          <span class="tag ${winner === id ? "amber" : ""}">${esc(lg)}</span>
        </div>`;
      },
    );
    bag.consumeNote("队史奖杯", true);
    const clubTrophies: string[] = [];
    for (const [y, competitions] of Object.entries(h.champions)) {
      for (const [lg, team] of Object.entries(competitions)) {
        if (team === id) {
          bag.consumeNote("S" + y + " · " + lg + "冠军", true);
          clubTrophies.push(
            `<div class="row-item pinned-row"><div class="row-left"><strong>${icon("trophy", "ico-sm")} S${y} · ${esc(lg)}冠军</strong></div><span class="tag amber">冠军</span></div>`,
          );
        }
      }
    }
    return `
      ${officeCrumbBar(
        [{ label: `${name} 历史馆`, page: link("club") }, { label: "历届冠军与排名" }],
        officeItemButton(bag.items, backClubIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card amber-top">
        <div class="card-kicker">
          <span class="card-title" style="margin:0;">${icon("trophy")} S${year} 战绩与冠军</span>
          <span class="tag royal">${result?.league ? esc(result.league) : "暂无记录"} · ${result?.rank ? "第 " + result.rank + " 名" : "待终审"}</span>
        </div>
        ${pager}
      </section>
      <div class="split-grid">
        <section class="card amber-top">
          <div class="card-kicker"><span>队史荣誉陈列柜</span><span class="tag amber mono">${clubTrophies.length} 座</span></div>
          ${clubTrophies.length ? `<div class="stack-col">${clubTrophies.join("")}</div>` : '<div class="office-empty">尚未收获联赛冠军奖杯。</div>'}
        </section>
        <section class="card royal-top">
          <div class="card-kicker"><span>S${year} 各国联赛冠军</span><span class="tag mono">${yearChamps.length} 项</span></div>
          ${yearChamps.length ? `<div class="stack-col">${yearChamps.join("")}</div>` : '<div class="office-empty">本赛季冠军尚未结算。</div>'}
        </section>
      </div>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 7.5 主帅任期与转会纪录
  if (section === "terms") {
    bag.consumeNote("主帅任期", true);
    const coachRows = (club.coaches ?? []).map((t) => {
      bag.consumeNote(`${t.name} · ${operationDate(t.from)}`);
      return `<div class="row-item sub">
        <div class="row-left"><strong>${esc(t.name)}</strong><small class="mono">${esc(operationDate(t.from))} 至 ${t.until ? esc(operationDate(t.until)) : "今"}</small></div>
        <span class="tag ${t.until ? "" : "emerald"}">${t.until ? "历任" : "现任"}</span>
      </div>`;
    });
    const transferCards = (["buys", "sales"] as const).map((side) => {
      const entries = Object.entries(club[side] ?? {}).sort(
        (a, b) => b[1].fee - a[1].fee,
      );
      bag.consumeNote(side === "buys" ? "最高价引进" : "最高价出售");
      const rows = entries.map(([y, player]) => {
        bag.consumeNote(`S${y} · ${player.name}`);
        return `<div class="row-item sub">
          <div class="row-left">
            <strong>${esc(player.name)}</strong>
            <small>S${y} · ${side === "buys" ? "自" : "至"} ${esc(historyName(player.other))}</small>
          </div>
          <span class="tag ${side === "buys" ? "royal" : "emerald"} mono">€${player.fee}M</span>
        </div>`;
      });
      return `<section class="card ${side === "buys" ? "royal-top" : "emerald-top"}">
        <div class="card-kicker"><span>${side === "buys" ? "最高价引进 · 固定总价" : "最高价出售 · 固定总价"}</span><span class="tag mono">${entries.length} 笔</span></div>
        ${rows.length ? `<div class="stack-col">${rows.join("")}</div>` : '<div class="office-empty">暂无纪录。</div>'}
      </section>`;
    });

    return `
      ${officeCrumbBar(
        [{ label: `${name} 历史馆`, page: link("club") }, { label: "主帅与转会纪录" }],
        officeItemButton(bag.items, backClubIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card navy-top">
        <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("users")} 历任主帅任期</span><span class="tag mono">${coachRows.length} 任</span></div>
        ${coachRows.length ? `<div class="office-grid-2">${coachRows.join("")}</div>` : '<div class="office-empty">暂无主帅记录。</div>'}
      </section>
      <div class="split-grid">${transferCards.join("")}</div>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 7.6 球员纪录
  if (section === "records") {
    const consumeRecords = (records: HistoryLeader[]) =>
      records
        .map(([value, entries], metric) => {
          bag.consumeNote(historyMetrics[metric] + " · ");
          const items = entries
            .map(([key, match]) => {
              const pname = club.people[key].name;
              const mlabel = historyMatchLabel(club, match);
              bag.consumeNote(pname + " · " + mlabel, true);
              return `<div class="row-item sub">
                <div class="row-left"><strong>${esc(pname)}</strong><small>${esc(mlabel)}</small></div>
                <span class="tag royal mono">${value}</span>
              </div>`;
            })
            .join("");
          return `<div class="stack-col" style="gap:5px;">
            <div class="section-heading" style="padding:0;"><span>${esc(historyMetrics[metric])}</span><span class="mono">${value || "暂无"}</span></div>
            ${items || '<div class="office-note" style="padding:6px 9px;">暂无刷新记录</div>'}
          </div>`;
        })
        .join("");

    bag.consumeNote("队史累计 · 正式比赛", true);
    const allTimeHtml = consumeRecords(historyLeaders(club));
    bag.consumeNote(`S${year} 单季`, true);
    const pager = renderSeasonPager(link("records"));
    let seasonHtml = "";
    if (result?.leaders)
      seasonHtml = consumeRecords(readRecords(h, year, result.leaders));
    else if (year === h.year)
      seasonHtml = consumeRecords(historyLeaders(club, year));
    else {
      bag.consumeNote("无记录", true);
      seasonHtml = '<div class="office-empty">该赛季无正式比赛记录。</div>';
    }

    return `
      ${officeCrumbBar(
        [{ label: `${name} 历史馆`, page: link("club") }, { label: "球员纪录" }],
        officeItemButton(bag.items, backClubIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <div class="split-grid">
        <section class="card emerald-top">
          <div class="card-kicker"><span>队史累计 · 正式比赛</span><span class="tag emerald">总榜</span></div>
          <div class="stack-col">${allTimeHtml}</div>
        </section>
        <section class="card royal-top">
          <div class="card-kicker"><span>S${year} 单季纪录</span><span class="tag royal mono">S${year}</span></div>
          ${pager ? `<div style="margin-bottom:8px;">${pager}</div>` : ""}
          <div class="stack-col">${seasonHtml}</div>
        </section>
      </div>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 7.7 队史最佳阵容
  if (section === "xi") {
    const best = historyEleven(scoreAwardPool(collectCandidates(h, id)));
    for (const p of best) {
      bag.consumeNote(historyRoles[p.role] + " · " + p.name);
      if (p.reason) bag.consumeNote(p.reason, true);
    }
    return `
      ${officeCrumbBar(
        [{ label: `${name} 历史馆`, page: link("club") }, { label: "队史最佳阵容" }],
        officeItemButton(bag.items, backClubIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      ${renderXiBoard(name + " 队史最佳十一人 · 4-3-3", best)}
      ${renderOfficeFallback(bag)}
    `;
  }

  // 7.8 旧将反戈
  if (section === "revenge") {
    const incidents = h.revenge.filter((r) => r.from === id || r.to === id);
    if (!incidents.length) bag.consumeNote("暂无旧将反戈记录", true);
    const cards = incidents
      .map((item) => {
        const mlabel = historyMatchLabel(h.clubs[item.to], item.match);
        bag.consumeNote(mlabel + " · " + item.text, true);
        return `<div class="news-item warn">
          <div class="news-meta"><span>${esc(mlabel)}</span><span>旧将反戈</span></div>
          <div class="news-title">${esc(item.text)}</div>
        </div>`;
      })
      .join("");
    return `
      ${officeCrumbBar(
        [{ label: `${name} 历史馆`, page: link("club") }, { label: "旧将反戈" }],
        officeItemButton(bag.items, backClubIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <section class="card amber-top">
        <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("flame")} 旧将反戈档案</span><span class="tag amber mono">${incidents.length} 次</span></div>
        ${cards ? `<div class="stack-col">${cards}</div>` : '<div class="office-empty">暂无旧将反戈高光记录。</div>'}
      </section>
      ${renderOfficeFallback(bag)}
    `;
  }

  // 7.9 三大王朝称号
  if (section === "dynasty") {
    const defs = [
      {
        title: "连冠王朝",
        rule: "顶级联赛冠军",
        tone: "amber-top",
        meter: "amber",
        label: "连冠王朝 · 顶级联赛冠军",
      },
      {
        title: "青训王朝",
        rule: `每季 ${dynastyRules.academy} 名本队青训各联赛出场 ${dynastyRules.leagueGames} 次`,
        tone: "emerald-top",
        meter: "",
        label: `青训王朝 · 每季${dynastyRules.academy}名本队青训各联赛出场${dynastyRules.leagueGames}次`,
      },
      {
        title: "破纪录王朝",
        rule: "严格刷新队史单季出场、进球或助攻纪录",
        tone: "violet-top",
        meter: "violet",
        label: "破纪录王朝 · 严格刷新队史单季出场、进球或助攻纪录",
      },
    ];
    const dynastyCards = defs
      .map((d, i) => {
        const streak = club.streaks?.[i];
        const count = streak?.last < h.year - 1 ? 0 : (streak?.count ?? 0);
        const pct = Math.min(100, Math.round((count / dynastyRules.years) * 100));
        bag.consumeNote(d.label, true);
        bag.consumeNote("连续 " + count + "/" + dynastyRules.years + " 季");
        return `<section class="card ${d.tone}">
          <div class="card-kicker">
            <span class="card-title" style="margin:0;">${icon("trophy")} ${d.title}</span>
            <span class="tag ${streak?.first ? "emerald" : "royal"}">${streak?.first ? `S${streak.first} 首次达成` : "尚未获得"}</span>
          </div>
          <p class="card-desc">${d.rule}</p>
          <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--navy);font-weight:700;" class="mono">
            <span>当前连续进度</span>
            <span>${count} / ${dynastyRules.years} 季</span>
          </div>
          <div class="office-meter"><div class="office-meter-fill ${d.meter}" style="width:${pct}%;"></div></div>
        </section>`;
      })
      .join("");

    const pager = renderSeasonPager(link("dynasty"));
    let auditCard = "";
    if (result?.leaders) {
      const brokenTxt =
        result.broken.map((i: number) => historyMetrics[i]).join("、") || "无";
      bag.consumeNote(`S${year} ${result.league}`);
      auditCard = `<section class="card navy-top">
        <div class="card-kicker"><span>S${year} 王朝考核快照</span><span class="tag royal">${esc(result.league)} 第 ${result.rank ?? "—"} 名</span></div>
        <div class="kv-grid mono">
          <div class="kv-box"><span>达标青训</span><strong>${result.academy} 人</strong></div>
          <div class="kv-box"><span>刷新纪录</span><strong>${esc(brokenTxt)}</strong></div>
        </div>
      </section>`;
    }

    return `
      ${officeCrumbBar(
        [{ label: `${name} 历史馆`, page: link("club") }, { label: "王朝称号" }],
        officeItemButton(bag.items, backClubIdx, { cls: "is-compact is-sub", ico: "chevronLeft", hideArrow: true }),
      )}
      <div class="office-card-grid cols-3">${dynastyCards}</div>
      ${pager}
      ${auditCard}
      ${renderOfficeFallback(bag)}
    `;
  }

  return renderOfficeFallback(bag);
}

function renderXiBoard(title: string, eleven: any[]): string {
  const byRole = [3, 2, 1, 0]; // 前锋 -> 中场 -> 后卫 -> 门将
  const rowsHtml = byRole
    .map((roleIdx) => {
      const group = eleven.filter((p) => p.role === roleIdx);
      if (!group.length) return "";
      return `<div class="office-xi-row">
        <span class="office-xi-role">${esc(historyRoles[roleIdx])}</span>
        <div class="office-xi-cards">
          ${group
            .map(
              (p) => `<div class="office-xi-slot">
                <strong>${esc(p.name)}</strong>
                ${p.score ? `<span class="tag emerald mono" style="align-self:flex-start;">${p.score} 分</span>` : ""}
                ${p.reason ? `<small>${esc(p.reason)}</small>` : ""}
              </div>`,
            )
            .join("")}
        </div>
      </div>`;
    })
    .join("");
  return `<section class="card emerald-top">
    <div class="card-kicker"><span class="card-title" style="margin:0;">${icon("shield")} ${esc(title)}</span><span class="tag emerald mono">${eleven.length} 人</span></div>
    ${eleven.length ? `<div class="office-xi-board">${rowsHtml}</div>` : '<div class="office-empty">尚无足够正式比赛出场记录以评选最佳十一人。</div>'}
  </section>`;
}

/* ============================================================
 * 主渲染入口：总监办公室 / 求职中心
 * ============================================================ */
function renderDirectorDesk(s): string {
  const sim = footballWorld(s);
  const unemployed = sim.unemployed;
  const rawPage = App.desk || "jobs";
  const rawSection = rawPage.split(":")[0];
  const page =
    unemployed && !["jobs", "history", "league"].includes(rawSection)
      ? "jobs"
      : rawPage;
  const section = page.split(":")[0];
  const activePage =
    section === "trade"
      ? "trade:home"
      : unemployed && page === "jobs:terms"
        ? page
        : section;
  const title = unemployed ? "求职中心" : "总监办公室";

  deskItems = directorDesk(s, rawPage);
  const bag = new OfficeBag(deskItems);

  // 实时红点 / 计数徽标
  const op = unemployed ? null : clubOperations(s);
  const hasBidVote = !!(op?.bids?.at(-1) && !op.bids.at(-1).decision);
  const activeRequests = unemployed
    ? 0
    : s.squad.filter((p: any) => p.exitRequest || p.payClaim || p.retirement)
        .length;
  const injuredCount = unemployed
    ? 0
    : s.squad.filter((p: any) => p.injuredRounds > 0).length;
  const vacancyCount = unemployed ? vacanciesNow(s).length : 0;

  const navDefs: [string, string, string, string][] = unemployed
    ? [
        [
          "jobs",
          "职位",
          "briefcase",
          vacancyCount
            ? `<span class="office-nav-badge mono">${vacancyCount}</span>`
            : "",
        ],
        ["jobs:terms", "履历", "clipboard", ""],
        ["league", "联赛", "globe", ""],
        ["history", "荣誉", "trophy", ""],
      ]
    : [
        ["home", "总览", "briefcase", ""],
        ["league", "联赛", "globe", ""],
        ["jobs", "任期", "clipboard", ""],
        [
          "ops",
          "经营",
          "building",
          hasBidVote ? '<span class="office-nav-dot"></span>' : "",
        ],
        [
          "trade:home",
          "转会",
          "transfer",
          activeRequests
            ? `<span class="office-nav-badge danger mono">${activeRequests}</span>`
            : "",
        ],
        [
          "health",
          "医疗",
          "medical",
          injuredCount ? '<span class="office-nav-dot danger"></span>' : "",
        ],
        ["history", "荣誉", "trophy", ""],
      ];

  let contentHtml = "";
  switch (section) {
    case "intrigue": {
      const backHomeIdx = bag.takePage("home");
      contentHtml = `${officeCrumbBar(
        [{ label: "总览", page: "home" }, { label: "权力筹码与董事会听证" }],
        officeItemButton(bag.items, backHomeIdx, {
          cls: "is-compact is-sub",
          ico: "chevronLeft",
          hideArrow: true,
        }),
      )}<section class="card rose-top"><div class="card-kicker"><span class="card-title" style="margin:0;">${icon("shield")} 权力筹码、听证会与日常托管</span><span class="tag rose">足坛权谋</span></div>${renderOfficeFallback(bag)}</section>`;
      break;
    }
    case "league":
      contentHtml = renderOfficeLeague(s, page, bag);
      break;
    case "jobs":
      contentHtml = renderOfficeJobs(s, page, bag);
      break;
    case "ops":
      contentHtml = renderOfficeOps(s, page, bag);
      break;
    case "trade":
      contentHtml = renderOfficeTrade(s, page, bag);
      break;
    case "health":
      contentHtml = renderOfficeHealth(s, page, bag);
      break;
    case "history":
      contentHtml = renderOfficeHistory(s, page, bag);
      break;
    default:
      contentHtml = renderOfficeHome(s, bag);
  }

  const headMetrics = unemployed
    ? `<div class="office-head-metrics mono">
        <div class="m-box"><span>世界进度</span><strong>S${worldSeason(s)} · T${s.round}</strong></div>
        <div class="m-box"><span>总监声望</span><strong style="color:#a9dcc3;">${s.career.reputation}</strong></div>
        <div class="m-box"><span>公开空缺</span><strong>${vacancyCount} 个职位</strong></div>
      </div>`
    : `<div class="office-head-metrics mono">
        <div class="m-box"><span>可用预算</span><strong style="color:#a9dcc3;">€${usableCash(s)}M</strong></div>
        <div class="m-box"><span>FFP 余量</span><strong style="color:${s.ffpMargin < 0 ? "#f4b4b4" : s.ffpMargin <= 12 ? "#f2d193" : "#fff"};">${fmtEurSigned(s.ffpMargin)}</strong></div>
        <div class="m-box"><span>总监声望</span><strong>${s.career.reputation} · ${esc(s.league)}</strong></div>
      </div>`;

  return `<section class="office">
    <header>
      <div class="office-head-top">
        <div class="office-head-brand">
          ${unemployed ? `<span class="office-head-badge">${icon("briefcase")}</span>` : renderClubCrest(s.clubId, "sm", s.clubName)}
          <div class="office-head-titles">
            <h2>${title}</h2>
            <span class="turn-pill mono">S${worldSeason(s)} · T${s.round}</span>
            ${unemployed ? "" : `<span class="office-head-club">${esc(clubDisplayName(s.clubId, s.clubName))}</span>`}
          </div>
        </div>
        <button type="button" class="mini-btn office-back-btn" data-act="${unemployed ? "back-lobby" : "office-close"}">${icon("chevronLeft", "ico-sm")}${unemployed ? "保存并返回" : "返回球队"}</button>
      </div>
      ${headMetrics}
    </header>
    <nav>${navDefs
      .map(
        ([id, name, ico, badge]) =>
          `<button type="button" data-act="office-page" data-page="${id}" class="${activePage === id ? "selected" : ""}">${icon(ico, "ico-sm")}<span>${name}</span>${badge}</button>`,
      )
      .join("")}</nav>
    <section class="office-content scroll-thin">${contentHtml}</section>
  </section>`;
}
