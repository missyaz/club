/* ============================================================
 * 足球总监模拟器 · 阵容转会、制服组与财务设置分页视图（自 ui.ts 拆出）
 * ============================================================ */
/* ============================================================
 * Screen 03：阵容与转会（3 子 Tab：一线队名单 / 转会市场 / 挂牌与租借）
 * ============================================================ */
// 总监只能指定管理目标，名单和换人始终由教练组决定。
function renderRotationReport(s, power) {
  const report = Engine.rotationReport(s);
  const reply = s.director.priorityReply;
  const controls = report.options.map((value) => {
    const selected = report.priority === value;
    return `<button class="mini-btn ${selected ? "pri" : ""}" aria-pressed="${selected}"
      data-act="sporting-priority" data-value="${value}"
      ${selected || s.gameOver || s.audit || !s.coach ? "disabled" : ""}>${value}</button>`;
  }).join("");
  const warning = report.warnings.map((p) => `
    <div class="between small">
      <span>${esc(p.name)} · ${p.reason}</span>
      <span class="mono">体能 ${p.fitness} / 锐度 ${p.sharpness}</span>
    </div>`).join("");
  return `<section class="card card-tight royal-top">
    <div class="card-kicker"><span>轮换报告 · 厚度${report.grade}</span>
      <span class="tag ${report.depth < 18 ? "amber" : "emerald"}">${report.depth} 人具备即战力</span></div>
    <p class="card-desc">建议储备 18–22 人 · 主帅${esc(report.style)} · 执行意愿${report.willingness}</p>
    <div class="btn-row">${controls}</div>
    ${reply && reply.coach === s.coach?.coach_id
      ? `<p class="card-desc">主帅「${esc(reply.line)}」</p>` : ""}
    <p class="small muted">基准 ${round1(power.basePower)} · 状态 ${round1(power.softRate * 100)}% ·
      体能与锐度${round1(power.physical) ? "扣 " + round1(power.physical) + " 分" : "无折损"}</p>
    ${power.nearLimit ? '<p class="tag amber">状态已近上限 · 可补强阵容或升级教练组</p>' : ""}
    <button type="button" class="mini-btn block" data-act="open-modal" data-modal="health">
      争冠竞争力体检 · 查看战力构成与短板
    </button>
    ${warning ? `<details class="ui-fold"><summary>体能与锐度预警 · ${report.warnings.length} 人</summary>
      <div class="fold-body">${warning}</div></details>` : ""}
  </section>`;
}

function renderSquadRadar(s) {
  const sel = Engine.selectBestXI(s);
  const form = sel.formation || Engine.formationSpec(s.coach);
  const pb = Engine.powerBreakdown(s);
  const preview = Engine.coachLineupPreview(s, s.coach, sel);
  const totals = Engine.lineupSeasonTotals(s);
  const byId = new Map<string, any>(s.squad.map((p) => [p.player_id, p]));
  const cslForeign =
    s.league === "中超"
      ? sel.xi.filter((p) => !isCslDomestic(p)).length
      : 0;

  const slotAt = (idx: number) =>
    sel.slots[idx] || {
      key: "",
      label: "—",
      scoutPos: "中场",
      playerId: null,
      exact: false,
      kind: "missing",
      proficiency: 0,
      profLabel: "空缺",
      rawAbility: 0,
      effectiveAbility: 0,
      abilityPenalty: 0,
    };
  const renderSlot = (idx: number) => {
    const sl = slotAt(idx);
    const p = sl.playerId ? byId.get(sl.playerId) : null;
    if (!p) {
      return `<button type="button" class="pitch-slot is-miss" data-act="scout-gap" data-pos="${esc(sl.scoutPos || sl.label)}" title="${esc(sl.label)}位空缺：点击派球探补强">
        <div class="pitch-slot-top"><span class="pitch-slot-role">${esc(sl.label)}</span><span class="pitch-slot-ab">—</span></div>
        <div class="pitch-slot-name">空缺</div>
        <div class="pitch-slot-flags"><span class="pflag bad">去寻人</span></div>
      </button>`;
    }
    const fits = s.coach ? Engine.fitsSystem(p, s.coach.tactic) : true;
    const isGuest = !sl.exact;
    const isAging = p.age >= 32 || p.contract_years <= 1;
    const effAb =
      sl.effectiveAbility != null ? sl.effectiveAbility : p.ability;
    const flags = [];
    if (isGuest)
      flags.push(`<span class="pflag warn">客串</span>`);
    else if (p.contract_years <= 1)
      flags.push(`<span class="pflag warn">合同年</span>`);
    else if (p.age >= 32)
      flags.push(`<span class="pflag warn">${p.age}岁</span>`);
    else if (s.league === "中超" && !isCslDomestic(p))
      flags.push(`<span class="pflag royal">外援</span>`);
    else if (fits)
      flags.push(`<span class="pflag ok">契合</span>`);
    const slotTip = isGuest
      ? `${p.name} · ${p.position} ${p.age}岁 · 客串${sl.label}`
      : `${p.name} · ${p.position} ${p.age}岁 · 能力 ${p.ability} · 点看详情`;
    return `<button type="button" class="pitch-slot ${isGuest || isAging ? "is-oop" : ""}" data-act="open-player-sheet" data-id="${esc(p.player_id)}" title="${esc(slotTip)}">
      <div class="pitch-slot-top"><span class="pitch-slot-role">${esc(sl.label)}</span><span class="pitch-slot-ab">${effAb}</span></div>
      <div class="pitch-slot-name">${esc(p.name)}</div>
      <div class="pitch-slot-flags">${flags.slice(0, 1).join("") || `<span class="pflag">${p.age}岁</span>`}</div>
    </button>`;
  };

  // 自动扫描当前阵型位置短板并生成可一键跳转球探的补强建议
  const gaps: { pos: string; title: string; sub: string; crit: boolean }[] = [];
  const seenPos = new Set<string>();
  const addGap = (pos: string, title: string, sub: string, crit: boolean) => {
    if (seenPos.has(pos) || gaps.length >= 3) return;
    seenPos.add(pos);
    gaps.push({ pos, title, sub, crit });
  };
  if (sel.gkMissing) {
    addGap(
      "门将",
      "门将位空缺",
      "当前无具备门将熟练度的可用球员，门将位空缺会拉低首发均值",
      true,
    );
  }
  for (const sl of sel.slots) {
    if (!sl.exact && sl.key !== "GK") {
      const p = sl.playerId ? byId.get(sl.playerId) : null;
      const targetPos = sl.scoutPos || sl.label;
      addGap(
        targetPos,
        `${form.code}「${sl.label}」位${p ? "客串上阵" : "人员空缺"}`,
        p
          ? `${p.name}（${p.position}）以 ${sl.proficiency}/20 熟练度客串 ${sl.label}`
          : `阵中无具备${targetPos}熟练度的可用球员，该位置空缺并拉低战力`,
        true,
      );
    }
  }
  for (const sl of sel.slots) {
    const p = sl.playerId ? byId.get(sl.playerId) : null;
    if (p && p.age >= 32) {
      addGap(
        p.position,
        `${p.position}主力老化（${p.name} · ${p.age}岁）`,
        "建议提前寻觅接班人防能力断崖",
        false,
      );
    }
  }
  if (!gaps.length && sel.xi.length) {
    const weakest = sel.xi.slice().sort((a, b) => a.ability - b.ability)[0];
    if (weakest) {
      addGap(
        weakest.position,
        `首发最薄弱环：${weakest.position}（${weakest.name} · 能力 ${weakest.ability}）`,
        "阵型对位齐整，可定向升级此位置提升战力上限",
        false,
      );
    }
  }

  const avgAge = s.squad.length
    ? (
        s.squad.reduce((sum, p) => sum + (Number(p.age) || 24), 0) /
        s.squad.length
      ).toFixed(1)
    : "—";
  const injuredCnt = s.squad.filter((p) => (p.injuredRounds || 0) > 0).length;
  const contractYrCnt = s.squad.filter((p) => p.contract_years <= 1).length;

  const pitchRowsHtml = form.rows
    .map(
      (row) =>
        `<div class="pitch-line ${row.style}">${row.indices.map((idx) => renderSlot(idx)).join("")}</div>`,
    )
    .join("");

  return `<div class="pitch-screen">
    <div class="card card-tight pitch-summary-bar">
      <div>
        <div class="small muted">当前阵型 ${esc(form.code)}${s.coach ? ` · ${esc(s.coach.tactic)}` : ""}</div>
        <strong style="color:var(--navy);">战力 ${pb.power} · 契合 ${preview.rating} · 均龄 ${avgAge}岁</strong>
        <div class="small muted">本季首发 ${totals.lineups} 套组合 · 用过 ${totals.formations} 种阵型</div>
        ${form.code !== Engine.coachFormationCode(s.coach) ? `<div class="small muted">主帅从首选 ${esc(Engine.coachFormationCode(s.coach))} 变阵，减少缺编与客串</div>` : ""}
      </div>
      <span class="tag ${sel.missingCount || gaps[0]?.crit ? "amber" : "emerald"}">${sel.missingCount ? `缺 ${sel.missingCount} 位` : gaps[0] ? `${esc(gaps[0].pos)} 待补` : "阵型齐整"}</span>
    </div>

    <section class="pitch-board">
      ${pitchRowsHtml}
    </section>
    ${renderRotationReport(s, pb)}

    <div class="card card-tight mono" style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:11.5px;color:var(--muted);flex-wrap:wrap;">
      <span>可出场 ${sel.poolSize}/${s.squad.length} · 伤病 ${injuredCnt} · 合同年 ${contractYrCnt}</span>
      <span>点草坪球员可直开详情抽屉</span>
    </div>

    ${
      gaps.length
        ? `<div class="card card-tight gap-list" style="margin-top:0;">
            ${gaps
              .map(
                (g) => `<div class="gap-row ${g.crit ? "is-crit" : ""}">
                  <div class="gap-row-info">
                    <strong>${esc(g.title)}</strong>
                    <small>${esc(g.sub)}</small>
                  </div>
                  <button type="button" class="mini-btn pri" data-act="scout-gap" data-pos="${esc(g.pos)}">找接班人 →</button>
                </div>`,
              )
              .join("")}
          </div>`
        : ""
    }
  </div>`;
}

// 搜索结果与筛选控件分开渲染，输入法组合、光标和展开状态保持不变。
function renderWorldHits(s) {
  const open = Engine.isWindowOpen(s);
  const { hits, total } = Engine.searchWorldPlayers(s, App.worldSearch);
  const cards = hits.length
    ? `<div class="row-grid">${hits
        .map((h) => {
          const p = h.player;
          const rMeta = Engine.playerRenownMeta(p);
          const sTier = Engine.sellerProtectionTier(s, { ...p, sourceClub: h.clubId });
          const regTag = Engine.registrationOriginTag(s, p);
          const blocked =
            !open || (!h.willing.allowed && !h.willing.loanOnly);
          const winMoved = !!h.windowTransferred;
          const buyBlocked = blocked || winMoved;
          return `<div class="row-item player-card" style="${blocked ? "opacity:0.75;" : ""}">
            <div class="pc-head">
              <div class="pc-title-wrap">
                <strong class="pc-name">${esc(p.name)}</strong>
                <span class="tag">${esc(h.clubName)}</span>
                <span class="tag ${sTier.tagCls}" title="${esc(sTier.reason)}">${esc(sTier.label)}</span>
                <span class="tag ${regTag.cls}">${esc(regTag.label)}</span>
                <span class="tag ${rMeta.tagCls}">${esc(rMeta.label)}</span>
                ${winMoved ? `<span class="tag amber">本窗已转会</span>` : ""}
                ${p.contract_years === 1 ? `<span class="tag amber">合同年</span>` : ""}
              </div>
              <span class="pc-price-pill mono">€${h.askEst}M</span>
            </div>
            <div class="pc-stats mono">
              <div class="pc-stat"><span>位置 / 年龄</span><strong>${esc(p.position)} ${p.age}岁</strong></div>
              <div class="pc-stat"><span>能力</span><strong>${s.director.fog ? Engine.scoutPreview(s, p).ability : p.ability}</strong></div>
              <div class="pc-stat"><span>合同 / 周薪</span><strong>${p.contract_years}年 · €${p.wage_k}K</strong></div>
              <div class="pc-stat"><span>所属联赛</span><strong>${esc(h.league)}</strong></div>
            </div>
            <div class="pc-foot">
              <div class="pc-foot-aux"><span class="pc-note">${winMoved ? "本窗禁连线转会，仅可纯租借" : sTier.tier === "T1" ? esc(sTier.reason) : esc(h.willing.label)}</span></div>
              <div class="pc-foot-main">
                ${!blocked && Engine.canLoanInTarget(p) && sTier.allowLoan ? `<button class="mini-btn ${winMoved ? "pri" : ""}" data-act="quick-loan" data-club="${esc(h.clubId)}" data-key="${esc(h.key)}">纯租借</button>` : ""}
                <button class="mini-btn ${buyBlocked ? "" : "pri"}" ${buyBlocked ? "disabled" : ""} data-act="quick-approach" data-club="${esc(h.clubId)}" data-key="${esc(h.key)}">${!open ? "休窗" : winMoved ? "本窗已转会" : !h.willing.allowed && !h.willing.loanOnly ? "婉拒" : "立即询价"}</button>
              </div>
            </div>
          </div>`;
        })
        .join("")}</div>`
    : '<p class="card-desc">没有符合条件的球员，请放宽筛选。</p>';
  return `<p class="card-desc">共命中 ${total} 人，当前显示前 ${hits.length} 人</p>
    ${cards}
    ${hits.length < Math.min(total, 100) ? '<button class="mini-btn block" data-act="world-search-more">加载更多</button>' : ""}`;
}

function renderTransferTab(s) {
  const open = Engine.isWindowOpen(s);
  const stage = Engine.powerStage(s);
  const pinnedId = Engine.coachPinnedTargetId(s);
  if (open) Engine.ensureWindowMarket(s);
  const allTargets = Engine.allMarketTargets(s).filter((t) => !t.isFreeAgent);
  const loans = Array.isArray(s.loanedPlayers) ? s.loanedPlayers : [];
  const activeNegs = Engine.allActiveNegotiations(s);
  const activeNegKeys = new Set(activeNegs.map((x) => x.key));
  const allListings = Engine.allActiveListings(s);
  const listingPlayerIds = new Set(allListings.map((x) => x.listing.playerId));
  const listingIncomingUids = new Set(
    allListings.map((x) => x.listing.fromIncomingUid).filter(Boolean),
  );
  const incomingQueue = (s.director?.incomingOffers || []).filter((x) =>
    Engine.findPlayer(s, x.playerId),
  );
  const visibleIncoming = incomingQueue.filter(
    (item) =>
      !(
        listingIncomingUids.has(item.uid) ||
        (item.type === "transfer" && listingPlayerIds.has(item.playerId))
      ),
  );
  const activeResales = (s.world?.former || []).filter(
    (p) => p.resale && p.resale.share > 0 && !p.retired,
  );
  const squadAlertCount = s.squad.filter(isPendingPlayerRequest).length;
  const listedCount =
    allListings.length + visibleIncoming.length + loans.length;

  const negDock = activeNegs.length
    ? `<div class="fm-neg-dock">
        <div class="fm-neg-dock-head">
          <span>正在并行谈判（${activeNegs.length} / 6 组）</span>
          <small>可随时切回或继续新开其他目标谈判</small>
        </div>
        <div class="fm-neg-dock-list">
          ${activeNegs
            .map(
              (item) => `<div class="fm-neg-dock-item">
                <div class="fm-neg-dock-meta">
                  <strong>${esc(item.name)}</strong>
                  <span class="tag ${item.hasCounter ? "amber" : "royal"}">${esc(item.stageLabel)}</span>
                </div>
                <div class="row-actions">
                  <button class="mini-btn pri" data-act="neg-resume" data-key="${esc(item.key)}">继续谈判</button>
                  <button class="mini-btn" data-act="neg-abandon" data-key="${esc(item.key)}">放弃</button>
                </div>
              </div>`,
            )
            .join("")}
        </div>
      </div>`
    : "";

  const curSub = App.transferSub || "pitch";
  const isTransferActive = curSub === "market" || curSub === "listed";
  const switcher = `
    <div class="seg-wrap">
      <div class="seg">
        <button type="button" class="seg-btn ${curSub === "pitch" ? "active" : ""}" data-act="transfer-sub" data-sub="pitch">阵型</button>
        <button type="button" class="seg-btn ${curSub === "squad" ? "active" : ""}" data-act="transfer-sub" data-sub="squad">名单 (${s.squad.length})${squadAlertCount ? "·!" : ""}</button>
        <button type="button" class="seg-btn ${isTransferActive ? "active" : ""}" data-act="transfer-sub" data-sub="market">转会${listedCount ? ` (${listedCount})` : ""}</button>
      </div>
    </div>${negDock}`;

  const freshBetPlayer =
    s.lastSigning?.pid && Engine.canPlaceTransferBet(s, s.lastSigning.pid).ok
      ? Engine.findPlayer(s, s.lastSigning.pid)
      : null;
  const freshBetBanner = freshBetPlayer
    ? `<div class="card emerald-top" style="margin-bottom:8px;">
        <div class="card-kicker">
          <span>${icon("bolt", "ico-sm")} 新援刚刚落袋 · 是否趁热押注立军令状？</span>
          <span class="tag emerald">0 AP · 立约信任 +3</span>
        </div>
        <p class="card-desc" style="margin-bottom:6px;">刚签下 <strong>${esc(freshBetPlayer.name)}</strong>（${esc(freshBetPlayer.position)} ${freshBetPlayer.age}岁 · 能力 ${freshBetPlayer.ability}）。立军令状可立刻解锁信任 +3 并防主帅雪藏；赢赌获跨季「点石成金」光环，输赌留 3★ 水货黑料。</p>
        <div class="btn-row" style="margin-top:0;">
          <button class="mini-btn pri" data-act="transfer-bet" data-id="${esc(freshBetPlayer.player_id)}" data-mode="impact">立即战力军令状（本季结算）</button>
          <button class="mini-btn warn" data-act="transfer-bet" data-id="${esc(freshBetPlayer.player_id)}" data-mode="growth">立 2 季增值军令状（跨季 / 高卖赢）</button>
        </div>
      </div>`
    : "";

  let body = "";
  const v35Tab = Engine.ensureV35(s);
  if (curSub === "pitch") {
    body = renderSquadRadar(s);
  } else if (curSub === "squad") {
    const squadItems = s.squad
      .slice()
      .sort((a, b) => b.ability - a.ability)
      .map((p) => {
        const fits = s.coach ? p.tactic_tags.includes(s.coach.tactic) : true;
        const rejected = Engine.coachRejectsPlayer(s, p);
        const injured = (p.injuredRounds || 0) > 0;
        const lockedTrustee = stage >= 2 && hasTrait(p, COACH_TRUSTEE_TRAIT);
        const saleBlocked = !!s.saleBlocked[p.player_id];
        const sameWindowNew = Engine.isSameWindowTransferred(s, p);
        const canSell =
          !p.incoming &&
          s.squad.length > 4 &&
          !lockedTrustee &&
          !saleBlocked &&
          !sameWindowNew;
        const loanChk = Engine.canLoanOut(s, p);
        const potentialText = Engine.prospectPotentialText(p);
        const probed = !!(
          s.playerRenewalDiscount && s.playerRenewalDiscount[p.player_id]
        );
        const regTag = Engine.registrationOriginTag(s, p);
        const tStatus = Engine.getTransferStatus(s, p.player_id);
        const stMeta = Engine.TRANSFER_STATUS_META[tStatus.status];

        // 主标签（对齐原型风格：绝对核心/合同年/主帅嫡系/青训高潜/高薪波动）
        let badgeHtml = `<span class="tag">${esc(p.role_promise)}</span>`;
        if (hasTrait(p, COACH_TRUSTEE_TRAIT))
          badgeHtml = `<span class="tag royal">主帅嫡系</span>`;
        else if (p.contract_years <= 1)
          badgeHtml = `<span class="tag rose">合同年</span>`;
        else if (p.contract_years === 2 && !p.incoming)
          badgeHtml = `<span class="tag royal">剩2季·可续约</span>`;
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
          : sameWindowNew
            ? "同窗禁售"
            : p.age >= 32 || p.contract_years <= 1 || hasTrait(p, "高薪包袱")
              ? "推销/清洗"
              : "推销";
        const sellBtnCls =
          lockedTrustee || sameWindowNew
            ? ""
            : p.contract_years <= 1 || hasTrait(p, "高薪包袱")
              ? "danger"
              : "";

        // 直显原本藏在「总监办公室」的加薪诉求、离队申请与退役预告
        let alertStrip = "";
        if (p.exitRequest) {
          const req = p.exitRequest;
          const reasons = Object.values(req.reasons || {}).join("，");
          alertStrip += `<div class="fm-squad-alert">
            <span><strong>${esc(req.status)}</strong>：${esc(reasons)} ${esc(playerRequestHint(s, req))}</span>
            <div class="btn-row" style="margin-top:4px;">
              ${req.status !== "同意挂牌" ? `<button class="mini-btn" data-act="squad-exit-req" data-id="${esc(p.player_id)}" data-kind="allow">同意挂牌</button>` : ""}
              ${req.status !== "同意挂牌" && !req.promise ? `<button class="mini-btn pri" data-act="squad-exit-req" data-id="${esc(p.player_id)}" data-kind="talk">承诺出场和解</button>` : ""}
              ${req.status !== "同意挂牌" && !req.rejected && !req.promise ? `<button class="mini-btn warn" data-act="squad-exit-req" data-id="${esc(p.player_id)}" data-kind="reject">强硬拒绝</button>` : ""}
            </div>
          </div>`;
        }
        if (p.payClaim) {
          alertStrip += `<div class="fm-squad-alert">
            <span><strong>要求加薪</strong>：参照 ${esc(p.payClaim.name)}（€${p.payClaim.wage}K/周）诉求新约</span>
            <div class="btn-row" style="margin-top:4px;">
              <button class="mini-btn pri" data-act="start-renew" data-id="${esc(p.player_id)}">协商加薪续约</button>
              <button class="mini-btn danger" data-act="squad-deny-raise" data-id="${esc(p.player_id)}">拒绝加薪</button>
            </div>
          </div>`;
        }
        if (p.retirement) {
          alertStrip += `<div class="fm-squad-alert">
            <span><strong>退役预告</strong>：预计第 ${p.retirement.year} 季末挂靴</span>
            ${!p.retirement.asked ? `<div class="btn-row" style="margin-top:4px;"><button class="mini-btn pri" data-act="squad-keep-retire" data-id="${esc(p.player_id)}">挽留多踢一季</button></div>` : ""}
          </div>`;
        }
        const pk = worldPersonKey(p);
        const playerBet = v35Tab.bets.find(
          (b) => b.playerId === p.player_id || (pk && b.personKey === pk),
        );
        const canBet = !playerBet && Engine.canPlaceTransferBet(s, p.player_id).ok;
        if (playerBet) {
          const bCls =
            playerBet.status === "won"
              ? "emerald"
              : playerBet.status === "lost"
                ? "rose"
                : "amber";
          const bLbl =
            playerBet.status === "won"
              ? "军令状大胜·点石成金"
              : playerBet.status === "lost"
                ? "军令状翻车·水货核弹"
                : playerBet.status === "void"
                  ? "赌约已结清"
                  : playerBet.mode === "impact"
                    ? "即战力军令状进行中"
                    : "2季增值军令状进行中";
          alertStrip += `<div class="fm-squad-alert"><span><span class="tag ${bCls}">${bLbl}</span> ${esc(playerBet.outcome || playerBet.goalLabel)}</span></div>`;
        } else if (canBet) {
          alertStrip += `<div class="fm-squad-alert">
            <span><strong>押上政治信用立军令状</strong>（0 AP · 立约信任 +3 并解除雪藏 · 赢获跨季点石成金，输留跨季水货核弹）</span>
            <div class="btn-row" style="margin-top:4px;">
              <button class="mini-btn pri" data-act="transfer-bet" data-id="${esc(p.player_id)}" data-mode="impact">立即战力军令状（本季）</button>
              <button class="mini-btn warn" data-act="transfer-bet" data-id="${esc(p.player_id)}" data-mode="growth">立增值军令状（2 季）</button>
            </div>
          </div>`;
        }

        const spList = Engine.secondaryProficiencies(p);
        const disc = Engine.playerDisciplineSummary(s, p);
        const discTags = [
          ...disc.bans.map((b) => `<span class="tag rose">${esc(b.label)}停赛${b.games}</span>`),
          ...disc.yellows.filter((y) => y.risk).map((y) => `<span class="tag amber">${esc(y.label)}${y.count}/${y.limit}黄</span>`),
        ].join("");
        const review =
          p.signedSeason === s.season && p.origin === "transfer"
            ? Engine.signingReview(s, p)
            : null;

        return `
        <div class="m-player-card ${injured || rejected || p.careerStrike || disc.bans.length ? "danger-row" : ""}">
          <button type="button" class="m-player-main" data-act="open-player-sheet" data-id="${esc(p.player_id)}">
            <div class="list-main">
              <div class="list-title">
                <span class="pos-badge">${esc(p.position)}</span>
                <span class="m-pname">${esc(p.name)}</span>
                ${badgeHtml}
                ${sameWindowNew ? `<span class="tag royal">本窗新援</span>` : ""}
                ${injured ? `<span class="tag rose">伤${p.injuredRounds}</span>` : ""}
                ${discTags}
                ${s.director.captain === p.player_id ? `<span class="tag royal">队长</span>` : ""}
              </div>
              <div class="list-sub mono">${p.age}岁 · 剩${p.contract_years}年 · 潜 ${potentialText} · €${p.market_value_m}M${fits ? "" : " · 待磨合"}</div>
            </div>
            <div class="list-right mono">
              <strong class="m-pab">${p.ability}</strong>
              <span class="small muted">€${p.wage_k}K/周</span>
            </div>
          </button>
          ${alertStrip}
          <div class="m-player-foot">
            <button type="button" class="mini-btn ${p.contract_years <= 2 ? "pri" : ""}" ${p.incoming ? "disabled" : ""} data-act="start-renew" data-id="${esc(p.player_id)}">续约</button>
            ${loanChk.ok ? `<button type="button" class="mini-btn" data-act="open-loan-modal" data-id="${esc(p.player_id)}">外租</button>` : ""}
            <button type="button" class="mini-btn ${sellBtnCls}" ${canSell ? "" : "disabled"} data-act="open-sell-modal" data-id="${esc(p.player_id)}">${sellLabel}</button>
          </div>
        </div>`;
      })
      .join("");
    const wageTot = Engine.totalWage(s);
    const wageOver = wageTot > s.wageCap;
    const squadOpsStrip = (() => {
      const rules = Engine.squadRules(s.league);
      const reg = Engine.currentRoster(s);
      const del = Engine.ensureDelegation(s);
      return `<div class="card card-tight slim-strip" style="margin-bottom:8px;">
        <span class="mono" style="font-size:12px;">周薪 <strong style="color:${wageOver ? "var(--rose)" : "var(--navy)"};">${fmtWage(wageTot)}</strong> / ${fmtWage(s.wageCap)}${!s.scenario ? ` · 报名 ${reg.length}/${rules.size}` : ""}</span>
        <span style="display:inline-flex;gap:5px;flex-shrink:0;">
          ${!s.scenario && !del.roster ? `<button type="button" class="mini-btn pri" ${s.gameOver || s.audit ? "disabled" : ""} data-act="squad-auto-reg">最优报名</button>` : ""}
          ${!s.scenario ? `<button type="button" class="mini-btn" data-act="office-page" data-page="health">医疗/大名单</button>` : ""}
        </span>
      </div>`;
    })();
    body = `${squadOpsStrip}<div class="m-list-col">${squadItems}</div>`;
  } else if (curSub === "market") {
    const winMkt = s.director?.windowMarket || { listedIds: [], loanIds: [] };
    const freeList = Engine.availableFreeAgents(s);
    const shelf = App.marketShelf || "all";
    const loanShelfCount = allTargets.filter(
      (t) =>
        Engine.canLoanInTarget(t) &&
        (t.marketCategory === "loan" ||
          (winMkt.loanIds || []).includes(t.player_id) ||
          Engine.transferWillingness(s, t).loanOnly),
    ).length;
    const shelfPills = [
      { id: "all", label: `综合市场 (${allTargets.length})` },
      { id: "listed", label: `挂牌急售 (${(winMkt.listedIds || []).length})` },
      { id: "loan", label: `可租名单 (${loanShelfCount})` },
      { id: "free", label: `自由身与免签 (${freeList.length})` },
      { id: "search", label: "300队直查" },
    ]
      .map(
        (sh) =>
          `<button class="f-pill ${shelf === sh.id ? "active" : ""}" data-act="market-shelf" data-shelf="${sh.id}">${esc(sh.label)}</button>`,
      )
      .join("");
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
        ? `<div class="card rose-top"><p class="card-desc" style="color:var(--rose);">主帅全面夺权中：自主买人审批权已被冻结，请先前往「更多 → 董事会 → 治理与换帅」反制！</p></div>`
        : stage >= 2
          ? `<div class="card amber-top"><p class="card-desc">权力瓜分阶段：50% 预算被锁，当前可用 <strong class="mono">€${Engine.usableCash(s)}M</strong>。</p></div>`
          : !open && shelf !== "free"
            ? `<div class="card"><p class="card-desc">当前为休窗期（仅 T03/T04 夏窗与 T08 冬窗开放俱乐部转会）。可切换「自由身与免签」随时签入无合同自由球员，或派球探提前摸底。</p></div>`
            : "";

    const bosmanCard =
      s.round === 8 && Array.isArray(s.bosmanTargets) && s.bosmanTargets.length
        ? `<div class="card royal-top" style="margin-bottom:10px;">
            <div class="card-kicker"><span>T08 免签暗战（零转会费 · 下季加盟）</span><span class="tag royal mono">AP ${s.ap}/${s.maxAp}</span></div>
            <div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;">
              ${s.bosmanTargets
                .map((bt) => {
                  const bMeta = Engine.playerRenownMeta(bt);
                  const bWill = Engine.transferWillingness(s, bt);
                  const bBlocked = !bt.signed && !bt.lost && !bWill.allowed;
                  return `
                <div class="row-item sub bosman-item" style="${bt.signed ? "opacity:0.55;" : bBlocked ? "opacity:0.78;" : ""}">
                  <div class="row-left">
                    <strong>
                      ${esc(bt.name)}
                      <span class="tag emerald">${esc(bt.position)} ${bt.age}岁</span>
                      <span class="tag ${bMeta.tagCls}">${esc(bMeta.label)}</span>
                      ${bt.rivalClub ? `<span class="tag amber">竞争：${esc(bt.rivalClub)}</span>` : ""}
                      ${!bt.signed && !bt.lost && bWill.tier !== "willing" ? `<span class="tag ${bWill.tagCls}" title="${esc(bWill.reason)}">${esc(bWill.label)}</span>` : ""}
                    </strong>
                    <small class="mono">能力 ${Engine.scoutView(s, bt).ability} / 潜 ${Engine.scoutView(s, bt).potential} · 周薪 €${bt.wage_k}K · 签字费 €${bt.signingBonusM}M · 下季 €0 转会费</small>
                    ${!bt.signed && !bt.lost && !Engine.scoutView(s, bt).known ? inspectButton({ player_id: bt.id }) : ""}
                    ${
                      bt.lost
                        ? `<span class="tag rose" style="margin-top:4px;">已被截胡</span>`
                        : bt.signed
                          ? `<span class="tag emerald" style="margin-top:4px;">已锁定下季免签</span>`
                          : bBlocked
                            ? `<small style="color:var(--rose);margin-top:3px;">${esc(bWill.reason)}</small>`
                            : `<div class="bosman-grid">
                      <div class="sp-field">
                        <div class="sp-label-row"><span>签字费</span></div>
                        <div class="sp-unit-box">
                          <input class="sp-num" type="number" min="0" step="0.1" inputmode="decimal" data-bonus value="${bt.signingBonusM}">
                          <span class="sp-unit-tag">€M</span>
                        </div>
                      </div>
                      <div class="sp-field">
                        <div class="sp-label-row"><span>周薪</span></div>
                        <div class="sp-unit-box">
                          <input class="sp-num" type="number" min="1" step="1" inputmode="numeric" data-wage value="${bt.wage_k}">
                          <span class="sp-unit-tag">€K</span>
                        </div>
                      </div>
                      <div class="sp-field bosman-role-cell">
                        <div class="sp-label-row"><span>定位承诺</span></div>
                        <div class="sp-select-wrap">
                          <select class="sp-select" data-role data-picker-title="选择定位承诺"><option>常规主力</option><option>绝对核心</option></select>
                        </div>
                      </div>
                    </div>`
                    }
                  </div>
                  <div class="bosman-foot">
                    <button class="mini-btn pri" ${!open || bt.lost || bt.signed || bBlocked || targetReserved(s, bt) || s.ap < 1 || stage >= 3 ? "disabled" : ""} data-act="sign-bosman" data-id="${bt.id}">${bt.signed ? "已锁定" : bBlocked ? "婉拒加盟" : "1 AP 抢签"}</button>
                  </div>
                </div>`;
                })
                .join("")}
            </div>
          </div>`
        : Array.isArray(s.pendingBosman) && s.pendingBosman.length
          ? `<div class="card emerald-top" style="margin-bottom:10px;"><div class="card-kicker"><span>已锁定免签</span><span class="tag emerald">${s.pendingBosman.length} 人待报到</span></div><p class="card-desc">${s.pendingBosman.map((b) => `${esc(b.name)}（${esc(b.position)} · 第${b.arrivalSeason}季报到）`).join("、")}</p></div>`
          : "";

    let shelfContent = "";
    if (shelf === "free") {
      const freeFiltered = freeList
        .filter((f) => posMatchesFilter(f.position, App.marketPosFilter))
        .slice(0, 18);
      const freeHtml = freeFiltered
        .map((f) => {
          const rMeta = Engine.playerRenownMeta(f);
          const will = Engine.transferWillingness(s, f);
          const regTag = Engine.registrationOriginTag(s, f);
          const cmp = Engine.compareWithSquad(s, f);
          const blocked = !will.allowed || stage >= 3 || !!s.audit;
          return `<div class="row-item player-card" style="${blocked ? "opacity:0.75;" : ""}">
            <div class="pc-head">
              <div class="pc-title-wrap">
                <strong class="pc-name">${esc(f.name)}</strong>
                <span class="tag emerald">自由身</span>
                <span class="tag ${regTag.cls}">${esc(regTag.label)}</span>
                <span class="tag ${rMeta.tagCls}">${esc(rMeta.label)}</span>
                ${will.tier !== "willing" ? `<span class="tag ${will.tagCls}">${esc(will.label)}</span>` : ""}
              </div>
              <span class="pc-price-pill emerald mono">€0M</span>
            </div>
            <div class="pc-stats mono">
              <div class="pc-stat"><span>位置 / 年龄</span><strong>${esc(f.position)} ${f.age}岁</strong></div>
              <div class="pc-stat"><span>能力 / 潜力</span><strong>${f.ability} / ${f.potential}</strong></div>
              <div class="pc-stat"><span>期望周薪</span><strong>€${marketWage(s, f.desired_wage_k)}K</strong></div>
              <div class="pc-stat">
                <span>同位主力</span>
                <strong>${cmp?.incumbent ? `${esc(cmp.incumbent.name)} (${cmp.incumbent.ability})` : "缺口"}</strong>
              </div>
            </div>
            <div class="pc-foot">
              <div class="pc-foot-aux"><span class="pc-note">${esc(f.freeNote || f.marketReason || "零转会费直签")}</span></div>
              <div class="pc-foot-main">
                <button class="mini-btn ${blocked ? "" : "pri"}" ${blocked ? "disabled" : ""} data-act="start-free-buy" data-id="${esc(f.freeId)}">${!will.allowed ? "婉拒" : "免签谈判"}</button>
              </div>
            </div>
          </div>`;
        })
        .join("");
      shelfContent = `${bosmanCard}<div class="filter-strip">${posPills}</div>${freeHtml ? `<div class="row-grid">${freeHtml}</div>` : '<div class="card" style="text-align:center;color:var(--muted);">该位置暂无自由球员。</div>'}`;
    } else if (shelf === "search") {
      const ws = App.worldSearch;
      const leagues = [...new Set(Engine.worldClubList(s).map((c) => c.league))];
      const filterToggle = (key: string, label: string) =>
        `<button type="button" class="mini-btn ${ws[key] ? "pri" : ""}" aria-pressed="${ws[key]}" data-act="world-search-toggle" data-field="${key}">${label}</button>`;
      const numberField = (key: string, label: string) =>
        `<label>${label}<input class="text-input" type="number" min="0" data-search="${key}" value="${ws[key] || ""}" placeholder="不限"></label>`;
      const options = (field: string, entries: string[][]) => entries.map(([value, label]) =>
        `<option value="${value}" ${ws[field] === value ? "selected" : ""}>${label}</option>`
      ).join("");
      shelfContent = `
        <div class="card royal-top" style="margin-bottom:10px;">
          <div class="card-kicker"><span>300 队全库直查与主动询价</span><span class="tag royal">0 AP · 实时在籍名单</span></div>
          <div class="fm-search-bar">
            ${App.aiConfig.enabled && App.aiConfig.mode === "deep" ? `
              <div class="btn-row">
                <input id="world-search-language" class="text-input" style="flex:1;min-width:150px;"
                  maxlength="120" placeholder="如 24 岁以下、预算内的契合后腰" />
                <button class="mini-btn pri" data-act="world-search-language">一句话找人</button>
              </div>` : ""}
            <input type="search" id="world-player-search" class="text-input" placeholder="输入球员中/英文名、俱乐部名（如 姆巴佩 / Haaland / 皇马 / 申花）..." value="${esc(ws.keyword)}" autocomplete="off" />
            <div class="grid-2" style="margin-top:6px;">
              <select class="text-input" id="world-search-league" data-search="league" data-picker-title="筛选联赛">
                <option value="">全部 16 联赛</option>
                ${leagues.map((lg) => `<option value="${esc(lg)}" ${ws.league === lg ? "selected" : ""}>${esc(lg)}</option>`).join("")}
              </select>
              <select class="text-input" id="world-search-pos" data-search="position" data-picker-title="筛选位置">
                <option value="">全部位置</option>
                ${["前锋", "边锋", "中场", "后腰", "中卫", "边后卫", "门将"].map((ps) => `<option value="${ps}" ${ws.position === ps ? "selected" : ""}>${ps}</option>`).join("")}
              </select>
            </div>
            <div class="btn-row" style="margin-top:6px;">
              ${filterToggle("contractYearOnly", "合同剩1年")}
              ${filterToggle("affordableOnly", "预算内")}
              ${filterToggle("fitOnly", "契合战术")}
              ${filterToggle("willingOnly", "仅愿意加盟")}
              ${filterToggle("excludeUntouchable", "排除T1核心")}
              <button class="mini-btn" data-act="world-search-reset">重置筛选</button>
            </div>
            <details data-fold="world-search-filters">
              <summary>更多筛选与排序</summary>
              <div class="grid-2">
                ${numberField("minAge", "最小年龄")}
                ${numberField("maxAge", "最大年龄")}
                ${numberField("maxFee", "要价上限 €M")}
                ${numberField("minAbility", "能力下限（初评中值）")}
                ${numberField("maxWageK", "周薪上限 €K")}
                <label>注册属性<select class="text-input" data-search="origin">
                  ${options("origin", [["", "不限"], ["homegrown", "本土"], ["foreign", "外援"]])}
                </select></label>
                ${filterToggle("loanOnly", "可纯租借")}
                <label>排序<select class="text-input" data-search="sortBy">
                  ${options("sortBy", [["default", "意愿优先"], ["ability_desc", "能力从高到低"], ["fee_asc", "要价从低到高"], ["wage_asc", "周薪从低到高"], ["age_asc", "年龄从小到大"], ["contract_asc", "合同从短到长"]])}
                </select></label>
              </div>
            </details>
          </div>
        </div>
        <div id="world-hits">${renderWorldHits(s)}</div>`;
    } else {
      const shelfFiltered = allTargets
        .filter((t) => {
          if (!posMatchesFilter(t.position, App.marketPosFilter)) return false;
          if (shelf === "listed")
            return (
              t.marketCategory === "listed" ||
              (winMkt.listedIds || []).includes(t.player_id)
            );
          if (shelf === "loan")
            return (
              Engine.canLoanInTarget(t) &&
              (t.marketCategory === "loan" ||
                (winMkt.loanIds || []).includes(t.player_id) ||
                Engine.transferWillingness(s, t).loanOnly)
            );
          return true;
        })
        .sort((a, b) => {
          // 优先展示可谈、有意加盟的目标，避免低声望队打开市场全是红字拒签
          const ma = s.market[a.player_id] || {};
          const mb = s.market[b.player_id] || {};
          const oa = ma.signed || ma.gone ? -1 : 1;
          const ob = mb.signed || mb.gone ? -1 : 1;
          if (ob !== oa) return ob - oa;
          const wa = Engine.transferWillingness(s, a);
          const wb = Engine.transferWillingness(s, b);
          const sa = wa.allowed ? 2 : wa.loanOnly ? 1 : 0;
          const sb = wb.allowed ? 2 : wb.loanOnly ? 1 : 0;
          return sb - sa;
        });

      const items = shelfFiltered
        .map((t) => {
          const m = s.market[t.player_id];
          const ask = Engine.effectiveAskingFee(s, t);
          const range = Engine.reservePriceRange(s, t, ask);
          const isBargain = s.round === 8 && Engine.isWinterClearanceTarget(t);
          const fits = s.coach ? t.tactic_tags.includes(s.coach.tactic) : false;
          const isPinned = pinnedId === t.player_id && !m.signed && !m.gone;
          const visible = Engine.scoutView(s, t);
          const showTrap = visible.known && range.isOverpriced;
          const showInjury = visible.known && t.hidden_injury_risk;
          const isWonderkid =
            visible.known &&
            t.age <= 22 &&
            Engine.prospectPotentialBasis(t) >= 82;
          const blacklisted = m.blacklistWindow === Engine.currentWindowKey(s);
          const available = Engine.isTargetAvailable(s, t.player_id);
          const rMeta = Engine.playerRenownMeta(t);
          const sTier = Engine.sellerProtectionTier(s, t);
          const will = Engine.transferWillingness(s, t);
          const refused = !m.signed && !m.gone && !will.allowed && !will.loanOnly;
          const disabled = !open || stage >= 3 || !available || refused;
          const regTag = Engine.registrationOriginTag(s, t);
          const cmp = Engine.compareWithSquad(s, t);
          const priceNote = Engine.contractPricingLabel(s, t);
          const tapDisc = Engine.tappedDiscountFor(s, t);
          const curWk = Engine.currentWindowKey(s);
          const tapUsed = v35Tab.tapUpWindowKey === curWk ? v35Tab.tapUpCount : 0;
          const inNegotiation = activeNegKeys.has("buy:" + t.player_id);
          const canTapUp =
            open &&
            !t.isFreeAgent &&
            !m.signed &&
            !m.gone &&
            !blacklisted &&
            available &&
            !inNegotiation &&
            !tapDisc &&
            tapUsed < 2 &&
            s.ap >= 1;
          const tapPct = Engine.hasActiveInformant(s) ? 20 : 15;
          const canBosman =
            s.round === 8 &&
            t.contract_years === 1 &&
            available &&
            will.allowed &&
            !m.signed &&
            !m.gone;

          let tagHtml = isWonderkid
            ? `<span class="tag emerald">高潜新星</span>`
            : fits
              ? `<span class="tag royal">契合即战力</span>`
              : `<span class="tag">${esc(t.desired_role)}</span>`;
          if (showTrap) tagHtml = `<span class="tag amber">估值分歧</span>`;
          else if (isBargain) tagHtml = `<span class="tag amber">冬窗65折</span>`;
          else if (isPinned) tagHtml = `<span class="tag amber">主帅钦点</span>`;
          else if (t.marketCategory === "loan")
            tagHtml = `<span class="tag violet">${t.loanKind === "youth" ? "可租 · 高潜练级" : t.loanKind === "surplus" ? "可租 · 闲置即战力" : esc(t.marketReason || "可租借")}</span>`;
          else if (t.marketCategory === "listed")
            tagHtml = `<span class="tag amber">挂牌急售</span>`;
          else if (t.scoutRegion)
            tagHtml = `<span class="tag emerald">${esc(t.scoutRegion)}</span>`;

          const rowCls = showTrap
            ? "danger-row"
            : isWonderkid && !m.signed && !m.gone
              ? "highlight"
              : isPinned
                ? "pinned-row"
                : "";
          const canLoanBtn =
            !disabled &&
            Engine.canLoanInTarget(t) &&
            sTier.allowLoan &&
            !will.loanOnly;
          const btnText = m.signed
            ? "已签入"
            : m.gone
              ? "已转会"
              : inNegotiation
                ? "继续谈判"
                : blacklisted
                  ? "已拉黑"
                  : refused
                    ? "婉拒加盟"
                    : !available
                      ? "不可谈"
                      : stage >= 3
                        ? "已冻结"
                        : !open
                          ? "休窗"
                          : will.loanOnly
                            ? "纯租借"
                            : showTrap
                              ? "谨慎"
                              : isWonderkid
                                ? "谈判"
                                : "报价";
          const btnCls = disabled
            ? ""
            : inNegotiation
              ? "pri"
              : showTrap
                ? "danger"
                : isWonderkid || fits
                  ? "pri"
                  : "";

          const spList = Engine.secondaryProficiencies(t);
          const clubMeta = [
            t.source_club_name || "转会市场",
            t.contract_years ? `剩${t.contract_years}年` : "",
            priceNote || "",
          ]
            .filter(Boolean)
            .join(" · ");
          const showInspect = !visible.known && !m.gone && !m.signed && !refused;
          const rangeText = range.isOverpriced
            ? `公允 €${range.fairLo}–${range.fairHi}M`
            : `€${range.lo}–${range.hi}M`;

          return `
        <div class="row-item player-card ${rowCls}" style="${m.signed || m.gone ? "opacity:0.52;" : refused ? "opacity:0.78;" : ""}">
          <div class="pc-head">
            <div class="pc-title-wrap">
              <strong class="pc-name">${esc(t.name)}</strong>
              ${inNegotiation ? `<span class="tag emerald">谈判中</span>` : ""}
              <span class="tag ${sTier.tagCls}" title="${esc(sTier.reason)}">${esc(sTier.label)}</span>
              ${tagHtml}
              <span class="tag ${regTag.cls}">${esc(regTag.label)}</span>
              <span class="tag ${rMeta.tagCls}">${esc(rMeta.label)}</span>
              ${!m.signed && !m.gone && will.tier !== "willing" ? `<span class="tag ${will.tagCls}" title="${esc(will.reason)}">${esc(will.label)}</span>` : ""}
              ${tapDisc > 0 ? `<span class="tag emerald">−${Math.round(tapDisc * 100)}%</span>` : ""}
              ${showInjury ? `<span class="tag rose">旧伤</span>` : ""}
              ${t.is_newgen ? `<span class="tag royal">新生代</span>` : ""}
            </div>
            <span class="pc-price-pill ${range.isOverpriced ? "rose" : isBargain ? "amber" : ""} mono">€${ask}M</span>
          </div>

          <div class="pc-sub">
            <span class="pc-sub-left">${esc(refused ? will.reason : clubMeta)}</span>
            <span class="pc-sub-right"><span>耐心</span>${pipsHtml(m.clubPatience, t.club_patience)}</span>
          </div>

          <div class="pc-stats mono">
            <div class="pc-stat">
              <span>位置 / 年龄</span>
              <strong>${esc(t.position)} · ${t.age}岁</strong>
            </div>
            <div class="pc-stat">
              <span>能力 / 潜力${!visible.known ? " (估)" : ""}</span>
              <strong>${visible.ability} / ${visible.potential}</strong>
            </div>
            <div class="pc-stat ${range.isOverpriced ? "warn" : ""}">
              <span>${range.isOverpriced ? "严重溢价" : "全款底价"}</span>
              <strong>${rangeText}</strong>
            </div>
            <div class="pc-stat">
              <span>期望周薪</span>
              <strong>€${marketWage(s, t.desired_wage_k)}K</strong>
            </div>
          </div>

          ${
            cmp?.incumbent || spList.length
              ? `<div class="pc-cmp">
                  ${cmp?.incumbent ? `<span>对比同位：<b>${esc(cmp.incumbent.name)}</b>（${cmp.incumbent.age}岁·能力${cmp.incumbent.ability}·€${cmp.incumbent.wage_k}K）</span>` : ""}
                  ${spList.length ? `<span class="pc-sec-pos">兼任 ${spList.slice(0, 2).map((x) => `${esc(x.pos)}${x.prof}`).join("/")}</span>` : ""}
                </div>`
              : ""
          }

          <div class="pc-foot">
            <div class="pc-foot-aux">
              ${showInspect ? inspectButton(t) : ""}
              ${canTapUp ? `<button class="mini-btn warn" title="消耗 1 AP 给记者喂料促成球员逼宫，要价 −${tapPct}% 且放宽加盟意愿；代价是与卖方关系 −22 且存在违规私联黑料风险" data-act="media-tap-up" data-id="${esc(t.player_id)}">逼宫−${tapPct}% · 1AP</button>` : ""}
              ${canBosman ? `<button class="mini-btn warn" data-act="approach-bosman" data-id="${esc(t.player_id)}">免签预签</button>` : ""}
            </div>
            <div class="pc-foot-main">
              ${canLoanBtn ? `<button class="mini-btn ${shelf === "loan" ? "pri" : ""}" data-act="start-loan-buy" data-id="${t.player_id}">纯租借</button>` : ""}
              <button class="mini-btn ${btnCls}" ${disabled ? "disabled" : ""} ${refused ? `title="${esc(will.reason)}"` : ""} data-act="${will.loanOnly && !inNegotiation ? "start-loan-buy" : "start-buy"}" data-id="${t.player_id}">${btnText}</button>
            </div>
          </div>
        </div>`;
        })
        .join("");

      shelfContent = `${bosmanCard}<div class="filter-strip">${posPills}</div>${items ? `<div class="row-grid">${items}</div>` : '<div class="card" style="text-align:center;color:var(--muted);">当前分类与位置暂无目标，可切换「自由身与免签」或使用「300队直查」/ 球探委托。</div>'}`;
    }

    const pending = s.director.pendingBuyouts;
    const waiting = pending?.length
      ? `<section class="card amber-top">
      <div class="card-kicker"><span>租借买断 · 待注册队列</span><span class="tag amber">${pending.length} 人</span></div>
      ${pending
        .map(
          ({ player, price }) =>
            `<div class="row-item sub" style="margin-top:5px;"><div class="row-left"><strong>${esc(player.name)} <span class="tag amber mono">€${price}M</span></strong><small>${esc(dealRestriction(s, price) || "待窗口开放并满足名额、预算及工资条件")}</small></div></div>`,
        )
        .join("")}
    </section>`
      : "";

    const proposals = open ? Engine.ensurePoliticalProposals(s) : [];
    const proposalDeck =
      open && proposals.length
        ? `<section class="card" style="margin-bottom:8px;">
            <div class="card-kicker" style="margin-bottom:6px;">
              <span>${icon("briefcase", "ico-sm")} 引援与阵容建议</span>
              <span class="tag amber">${proposals.filter((x) => x.status === "open").length} 待回复</span>
            </div>
            <div class="proposal-grid">
              ${proposals
                .map((pr) => {
                  const canInv =
                    (pr.slot === "coach_pick" || pr.slot === "agent_bundle") &&
                    !pr.investigated &&
                    pr.status === "open" &&
                    s.ap >= 1;
                  return `<div class="proposal-card ${pr.status !== "open" ? "is-done" : ""}" title="${esc(pr.pitch)}">
                    <div class="lev-head">
                      <strong style="font-size:12.5px;">${esc(pr.playerName)} · ${esc(pr.position)} ${pr.age}岁</strong>
                      <span class="tag ${pr.slot === "coach_pick" ? "amber" : pr.slot === "owner_wish" ? "royal" : pr.slot === "scout_gem" ? "emerald" : "royal"}">${esc(pr.mgmtRole || pr.badge)}</span>
                    </div>
                    <div class="mono" style="font-size:11.5px;color:var(--navy);font-weight:700;">${esc(pr.sponsorLabel)} · 能力 ${esc(pr.abilityHint)} · ${esc(pr.feeHint)}</div>
                    <div class="ef-pills" style="margin:3px 0;">
                      ${pr.marketTier ? `<span class="ef-pill royal">${esc(pr.marketTier)}</span>` : ""}
                      ${pr.wageCapSharePct != null ? `<span class="ef-pill">占帽 ${pr.wageCapSharePct}%</span>` : ""}
                      ${pr.ageStage ? `<span class="ef-pill">${esc(pr.ageStage)}</span>` : ""}
                      ${pr.strategyTag ? `<span class="ef-pill good">${esc(pr.strategyTag)}</span>` : ""}
                    </div>
                    ${
                      pr.status === "open"
                        ? `<div class="ef-pills">
                             <span class="ef-pill good">✓ ${esc(pr.approveStakes.replace(/^开启谈判\s*·\s*/, ""))}</span>
                             <span class="ef-pill bad">✗ ${esc(pr.rejectStakes.replace(/^直接驳回\s*·\s*/, ""))}</span>
                           </div>
                           <div class="btn-row" style="margin-top:3px;">
                             <button class="mini-btn pri" data-act="proposal-act" data-id="${esc(pr.id)}" data-kind="approve">${pr.kind === "sell" ? "挂牌" : "谈判"}</button>
                             ${pr.slot === "coach_pick" || pr.slot === "agent_bundle" ? `<button class="mini-btn" ${canInv ? "" : "disabled"} data-act="proposal-act" data-id="${esc(pr.id)}" data-kind="investigate">${pr.investigated ? "已查" : "核查 1AP"}</button>` : ""}
                             <button class="mini-btn" data-act="proposal-act" data-id="${esc(pr.id)}" data-kind="reject">${pr.kind === "sell" ? "留队" : "婉拒"}</button>
                           </div>`
                        : `<span class="tag ${pr.status === "approved" ? "emerald" : ""}">${pr.status === "approved" ? "已推进" : "已婉拒"}</span>`
                    }
                  </div>`;
                })
                .join("")}
            </div>
          </section>`
        : "";

    const marketBudgetBar = `
      <div class="card card-tight slim-strip" style="margin-bottom:8px;">
        <div>
          <div class="small muted">可用预算 / FFP 余量</div>
          <strong class="mono" style="color:var(--navy);">€${Engine.usableCash(s)}M / ${fmtEurSigned(s.ffpMargin)}</strong>
        </div>
        <span style="display:inline-flex;gap:6px;flex-shrink:0;">
          <button type="button" class="mini-btn ${listedCount ? "warn" : ""}" data-act="transfer-sub" data-sub="listed">报价与租借${listedCount ? ` (${listedCount})` : ""}</button>
          <button type="button" class="mini-btn pri" data-act="goto-tab" data-tab="academy" data-sub="scout">派球探</button>
        </span>
      </div>`;

    const youthExploreFold = `<details class="card ui-fold" data-fold="market-youth-explore" style="margin-bottom:8px;">
      <summary><span class="fold-left">${icon("compass", "ico-sm")} <span>青少年定向探索（1 AP · 4 大区）</span><span class="tag royal">4 大区</span></span></summary>
      <div class="fold-body">${youthExploreCard(s)}</div>
    </details>`;

    body = `
      ${marketBudgetBar}${proposalDeck}${waiting}
      <div class="filter-strip market-shelves">${shelfPills}</div>
      ${stageNotice}${shelfContent}${seniorPanel(s, "market")}${youthExploreFold}`;
  } else {
    // 报价与租借子页（内嵌返回转会市场按钮，保持 3 段顶部切换清爽）
    const backMarketStrip = `
      <div class="card card-tight slim-strip" style="margin-bottom:8px;">
        <span><strong>报价与租借 (${listedCount})</strong></span>
        <button type="button" class="mini-btn" data-act="transfer-sub" data-sub="market">← 返回转会市场</button>
      </div>`;
    const pressureList = open
      ? allTargets
          .map((t) => ({ t, offer: Engine.pendingBidPressure(s, t) }))
          .filter((x) => x.offer)
      : [];
    const pressureCard = pressureList.length
      ? `<div class="card amber-top" style="margin-bottom:10px;">
          <div class="card-kicker"><span>经纪人施压 · 待跟进重谈</span><span class="tag amber">${pressureList.length} 项</span></div>
          <div style="display:flex;flex-direction:column;gap:5px;margin-top:4px;">
            ${pressureList
              .map(
                ({ t, offer }) => `<div class="row-item sub">
                  <div class="row-left"><strong>${esc(t.name)} · 原报价 €${offer.fee}M</strong><small>球员有意加盟，经纪人正向卖方施压要求重启谈判</small></div>
                  <button class="mini-btn pri" data-act="neg-pressure" data-id="${esc(t.player_id)}">跟进施压</button>
                </div>`,
              )
              .join("")}
          </div>
        </div>`
      : "";

    const incomingQueueCard = visibleIncoming.length
      ? `<div class="card emerald-top" style="margin-bottom:10px;">
          <div class="card-kicker"><span>收到其他俱乐部主动报价</span><span class="tag emerald">${visibleIncoming.length} 份待处置</span></div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:5px;">
            ${visibleIncoming
              .map(
                (item) => `<div class="row-item sub">
                  <div class="row-left">
                    <strong>${esc(item.buyer)} <span class="tag ${item.type === "loan" ? "royal" : "emerald"} mono">${item.type === "loan" ? "外租邀约" : `€${item.total}M`}</span> <span class="tag amber">${esc(item.tag)}</span></strong>
                    <small>${esc(item.desc)}</small>
                  </div>
                  <div class="row-actions">
                    <button class="mini-btn" data-act="decline-incoming" data-id="${esc(item.uid)}">拒绝</button>
                    <button class="mini-btn pri" ${open ? "" : "disabled"} data-act="open-incoming" data-id="${esc(item.uid)}">${item.type === "loan" ? "同意租出" : "谈判/还价"}</button>
                  </div>
                </div>`,
              )
              .join("")}
          </div>
        </div>`
      : "";

    let listingCard = "";
    if (s.listing) {
      const l = s.listing;
      const activeOffers = l.offers.filter(
        (o) => !o.withdrawn && o.id !== "release",
      );
      const canWar = activeOffers.length >= 2 && !l.warTriggered;
      const c = l.counter;
      const counterPanel = c
        ? `<div class="fm-sell-counter">
            <div class="card-kicker">
              <strong style="color:var(--navy);">定向还价 · ${esc(c.buyer)}</strong>
              <div style="display:flex;align-items:center;gap:5px;"><span>买方耐心</span>${pipsHtml(c.patience, 3)}</div>
            </div>
            <div class="feedback-box">${esc(c.lastQuote)}</div>
            ${
              c.buyerCounter
                ? `<div class="fm-counter-box">
                    <div class="fm-counter-head"><strong>买方最终让步方案</strong><span class="tag emerald">一键成交</span></div>
                    <p>${esc(c.buyerCounter.summary)}</p>
                    <button class="mini-btn pri block" data-act="sell-counter-accept">采纳买方让步方案</button>
                  </div>`
                : ""
            }
            <div class="slider-row">
              <label><span>还价总价</span><strong class="mono" data-sell-live="total">€${c.total}M</strong></label>
              <div class="stepper-row">
                <button class="step-btn" data-act="sell-counter-step" data-field="total" data-delta="-2">−</button>
                <input type="range" min="1" max="${Math.max(120, Math.ceil((l.value || 40) * 2.2))}" step="0.5" value="${c.total}" data-act="sell-counter-range" data-field="total" />
                <button class="step-btn" data-act="sell-counter-step" data-field="total" data-delta="2">+</button>
              </div>
            </div>
            <div class="slider-row">
              <label><span>要求首付现金</span><strong class="mono" data-sell-live="immediate" style="${c.buyerCash != null && c.immediate > c.buyerCash ? "color:var(--rose);" : ""}">€${c.immediate}M</strong></label>
              <div class="stepper-row">
                <button class="step-btn" data-act="sell-counter-step" data-field="immediate" data-delta="-2">−</button>
                <input type="range" min="0" max="${c.buyerCash != null ? Math.min(c.total, c.buyerCash) : c.total}" step="0.5" value="${Math.min(c.immediate, c.buyerCash != null ? Math.min(c.total, c.buyerCash) : c.total)}" data-act="sell-counter-range" data-field="immediate" />
                <button class="step-btn" data-act="sell-counter-step" data-field="immediate" data-delta="2">+</button>
              </div>
              <div class="fm-pay-sub mono">余款下季到账${c.buyerCash != null ? ` · 对方现款上限 €${c.buyerCash}M` : ""}</div>
            </div>
            <div class="slider-row">
              <label><span>附加二转分成</span><strong class="mono" data-sell-live="sellOnPct">${c.sellOnPct}%</strong></label>
              <div class="stepper-row">
                <button class="step-btn" data-act="sell-counter-step" data-field="sellOnPct" data-delta="-5">−</button>
                <input type="range" min="0" max="40" step="5" value="${c.sellOnPct}" data-act="sell-counter-range" data-field="sellOnPct" />
                <button class="step-btn" data-act="sell-counter-step" data-field="sellOnPct" data-delta="5">+</button>
              </div>
            </div>
            <div class="slider-row">
              <label><span>优先回购价（0 为不要求）</span><strong class="mono" data-sell-live="buybackPrice">${c.buybackPrice > 0 ? `€${c.buybackPrice}M` : "无"}</strong></label>
              <div class="stepper-row">
                <button class="step-btn" data-act="sell-counter-step" data-field="buybackPrice" data-delta="-5">−</button>
                <input type="range" min="0" max="${Math.max(150, Math.ceil((l.value || 40) * 2.5))}" step="1" value="${c.buybackPrice}" data-act="sell-counter-range" data-field="buybackPrice" />
                <button class="step-btn" data-act="sell-counter-step" data-field="buybackPrice" data-delta="5">+</button>
              </div>
            </div>
            <div class="btn-row">
              <button class="mini-btn" style="flex:1;" data-act="sell-counter-cancel">返回列表</button>
              <button class="mini-btn pri" style="flex:2;" data-act="sell-counter-submit">向 ${esc(c.buyer)} 提交还价</button>
            </div>
          </div>`
        : "";

      const listingSwitcher =
        allListings.length > 1
          ? `<div class="fm-neg-switcher" style="margin-bottom:8px;">
              ${allListings
                .map(
                  (item) => `<button class="fm-neg-pill ${item.active ? "active" : ""}" data-act="listing-resume" data-id="${esc(item.listing.playerId)}">
                    <span>出售 · ${esc(item.listing.playerName)}</span>
                    <small>${item.listing.offers.filter((x) => !x.withdrawn).length} 份报价</small>
                  </button>`,
                )
                .join("")}
            </div>`
          : "";
      listingCard = `
        <div class="card royal-top">
          ${listingSwitcher}
          <div class="card-kicker">
            <span>正在谈判出售 · ${esc(l.playerName)}（估值 €${l.value}M）</span>
            <span class="tag amber">${l.offers.filter((o) => !o.withdrawn).length} 份有效报价</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:5px;">
            ${l.pricing ? "<small>" + esc(l.pricing.reason + " · 转会意愿 " + l.pricing.will) + "</small>" : ""}
            ${
              l.refusal
                ? `<div class="feedback-box" style="margin:2px 0;border-left:3px solid var(--amber);">
                    <div style="font-weight:700;margin-bottom:4px;">球员拒绝该下家 · 真实原因：</div>
                    <div style="font-size:11.5px;margin-bottom:6px;">${esc(l.refusal.detail || "球员不愿接受当前方案，请对症协商或换其他报价。")}</div>
                    <div class="btn-row" style="margin-top:0;">
                      <button class="mini-btn ${l.refusal.reason === "salary" ? "pri" : "warn"}" data-act="exit" data-kind="salary">${l.refusal.reason === "salary" ? "✓ 对症：" : ""}补薪 €3M</button>
                      <button class="mini-btn ${l.refusal.reason === "city" ? "pri" : ""}" data-act="exit" data-kind="city">${l.refusal.reason === "city" ? "✓ 对症：" : ""}忠诚奖 €2M</button>
                      <button class="mini-btn ${l.refusal.reason === "pressure" ? "pri" : "danger"}" data-act="exit" data-kind="pressure">${l.refusal.reason === "pressure" ? "✓ 对症：" : ""}下放施压</button>
                    </div>
                  </div>`
                : ""
            }
            ${counterPanel}
            ${
              l.coldMarket || !l.offers.length
                ? (() => {
                    const lp = Engine.findPlayer(s, l.playerId);
                    const sev = lp ? Engine.severanceCost(s, lp) : 0;
                    const reasons = Array.isArray(l.coldReasons) && l.coldReasons.length
                      ? l.coldReasons
                      : ["暂无俱乐部愿意按当前周薪与条件接盘"];
                    return `<div class="feedback-box" style="border-left:3px solid var(--rose);">
                      <div style="font-weight:700;color:var(--rose);margin-bottom:4px;">0 报价冷场诊断</div>
                      <div style="font-size:11.5px;margin-bottom:7px;">${reasons.map((r) => `• ${esc(r)}`).join("<br/>")}</div>
                      <div class="btn-row" style="margin-top:0;flex-wrap:wrap;">
                        <button class="mini-btn pri" data-act="sell-retry-subsidy" data-id="${esc(l.playerId)}">贴薪 50% 清仓重试</button>
                        ${lp && Engine.canLoanOut(s, lp).ok ? `<button class="mini-btn" data-act="open-loan-modal" data-id="${esc(l.playerId)}">转挂外租刷身价</button>` : ""}
                        ${lp ? `<button class="mini-btn danger" data-act="terminate-player" data-id="${esc(l.playerId)}">协商遣散解约 (€${sev}M)</button>` : ""}
                      </div>
                    </div>`;
                  })()
                : ""
            }
            ${l.offers
              .map(
                (o) => `
              <div class="row-item sub" style="${o.withdrawn ? "opacity:0.48;" : ""}">
                <div class="row-left">
                  <strong>
                    ${esc(o.buyer)}
                    <span class="tag ${o.withdrawn ? "rose" : "emerald"} mono">€${o.total}M</span>
                    ${o.withdrawn ? `<span class="tag rose">已撤回</span>` : o.countered ? `<span class="tag royal">已还价</span>` : ""}
                  </strong>
                  <small>${esc(o.label)} · ${esc(formatOfferDesc(o))}</small>
                </div>
                ${
                  o.withdrawn
                    ? ""
                    : `<div class="row-actions">
                        ${o.id !== "release" ? `<button class="mini-btn" data-act="sell-counter-open" data-id="${o.id}">还价</button>` : ""}
                        <button class="mini-btn" data-act="sell-refuse" data-id="${o.id}">拒绝</button>
                        <button class="mini-btn pri" data-act="sell-accept" data-id="${o.id}">接受</button>
                      </div>`
                }
              </div>`,
              )
              .join("")}
          </div>
          <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
            ${
              activeOffers.length === 0
                ? ""
                : canWar
                  ? `<button class="mini-btn warn" style="flex:1;" data-act="sell-bidding-war">发动竞价战（向低价买家施压加价）</button>`
                  : `<button class="mini-btn warn" style="flex:1;" ${l.raised ? "disabled" : ""} data-act="sell-raise">${l.raised ? "本轮已抬价" : `全局抬价 15%（财务 Lv.${s.staff.cfo.level}）`}</button>`
            }
            <button class="mini-btn" data-act="sell-cancel">撤回退出</button>
          </div>
        </div>`;
    } else {
      const parkedListingCard = allListings.length
        ? `<div class="card amber-top" style="margin-bottom:8px;">
            <div class="card-kicker"><span>挂起中的出售谈判</span><span class="tag amber">${allListings.length} 组</span></div>
            <div style="display:flex;flex-direction:column;gap:5px;margin-top:5px;">
              ${allListings
                .map(
                  ({ listing }) => `<div class="row-item sub">
                    <div class="row-left"><strong>${esc(listing.playerName)}</strong><small>${listing.offers.filter((x) => !x.withdrawn).length} 份有效报价保留中</small></div>
                    <button class="mini-btn pri" data-act="listing-resume" data-id="${esc(listing.playerId)}">继续谈价</button>
                  </div>`,
                )
                .join("")}
            </div>
          </div>`
        : "";
      const markedList = s.squad.filter((p) => {
        const st = Engine.getTransferStatus(s, p.player_id).status;
        return st === "listed" || st === "loan";
      });
      const sellables = Engine.getSellablePlayers(s, false)
        .slice()
        .sort(
          (a, b) => a.contract_years - b.contract_years || b.wage_k - a.wage_k,
        )
        .slice(0, 5);
      listingCard = `
        ${parkedListingCard}
        <div class="card royal-top">
          <div class="card-kicker"><span>清洗名单与 TransferRoom 推销中心</span><span class="tag">${open ? "窗口开放" : "休窗期"}</span></div>
          ${
            markedList.length
              ? `<div style="margin-bottom:8px;">
                  <div style="font-size:11px;font-weight:700;color:var(--navy);margin-bottom:4px;">当前标记待清洗/外租（${markedList.length} 人）</div>
                  <div style="display:flex;flex-direction:column;gap:5px;">
                    ${markedList
                      .map((p) => {
                        const st = Engine.getTransferStatus(s, p.player_id).status;
                        return `<div class="row-item sub">
                          <div class="row-left"><strong>${esc(p.name)} <span class="tag ${Engine.TRANSFER_STATUS_META[st].cls}">${esc(Engine.TRANSFER_STATUS_META[st].label)}</span></strong><small class="mono">身价 €${p.market_value_m}M · 周薪 €${p.wage_k}K · 剩${p.contract_years}年</small></div>
                          <div class="row-actions">
                            ${st === "loan" ? `<button class="mini-btn pri" ${open ? "" : "disabled"} title="${open ? "为球员安排外租" : "休窗期不可操作，待 T03/T08 转会窗开启"}" data-act="open-loan-modal" data-id="${p.player_id}">选外租</button>` : `<button class="mini-btn pri" ${open ? "" : "disabled"} title="${open ? "配置推销策略并向买家报价" : "休窗期不可操作，待 T03/T08 转会窗开启"}" data-act="open-sell-modal" data-id="${p.player_id}">推销</button>`}
                            <button class="mini-btn" data-act="set-transfer-status" data-id="${p.player_id}" data-status="normal">移出</button>
                          </div>
                        </div>`;
                      })
                      .join("")}
                  </div>
                </div>`
              : ""
          }
          ${
            open && sellables.length
              ? `
            <p class="card-desc">点「推销/清洗」可设置要价、补贴周薪、附带回购条款向俱乐部发包，或办理协商解约。</p>
            <div style="display:flex;flex-direction:column;gap:5px;">
              ${sellables
                .map(
                  (p) => `
                <div class="row-item sub">
                  <div class="row-left">
                    <strong>${esc(p.name)} <span class="tag">${esc(p.position)} ${p.age}岁</span></strong>
                    <small class="mono">身价 €${p.market_value_m}M · 周薪 €${p.wage_k}K · 剩${p.contract_years}年</small>
                  </div>
                  <button class="mini-btn danger" data-act="open-sell-modal" data-id="${p.player_id}">推销/清洗</button>
                </div>`,
                )
                .join("")}
            </div>`
              : `<p class="card-desc">${open ? "暂无可挂牌球员。" : "当前处于休窗期，可先在一线队名单标记「挂牌出售 / 挂牌外租」，开窗即自动吸引报价。"}</p>`
          }
        </div>`;
    }

    const youthLoans = (s.world?.youth || []).filter((p) => p.loan);
    const resaleCard = activeResales.length
      ? `<div class="card amber-top" style="margin-top:10px;">
          <div class="card-kicker"><span>在途二转分成与回购条款</span><span class="tag amber">${activeResales.length} 笔资产</span></div>
          <div style="display:flex;flex-direction:column;gap:5px;margin-top:4px;">
            ${activeResales
              .map((fp) => {
                const cashout = Engine.sellOnCashoutValue(s, fp);
                return `<div class="row-item sub">
                  <div class="row-left">
                    <strong>${esc(fp.name)} <span class="tag emerald">${Math.round((fp.resale.share || 0) * 100)}% 二转</span>${fp.resale.price ? `<span class="tag royal">回购 €${fp.resale.price}M</span>` : ""}</strong>
                    <small class="mono">现效力 ${esc(fp.destination || "外部俱乐部")} · ${fp.age}岁 · 能力 ${fp.ability}</small>
                  </div>
                  <button class="mini-btn warn" data-act="cashout-sellon" data-id="${esc(fp.player_id)}">折现卖回 +€${cashout}M</button>
                </div>`;
              })
              .join("")}
          </div>
        </div>`
      : "";
    const loanCard = `
      <div class="card navy-top">
        <div class="card-kicker"><span>外租池（一线队 + 青年队汇总）</span><span class="tag ${loans.length + youthLoans.length ? "emerald" : ""}">${loans.length + youthLoans.length} 人在外</span></div>
        ${
          loans.length
            ? `
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;">
            ${loans
              .map((lp) => {
                const loan = lp.loan || {};
                const valGain = round1(
                  lp.market_value_m - (loan.valueAtLoan || lp.market_value_m),
                );
                const abGain = lp.ability - (loan.abilityAtLoan || lp.ability);
                const share = Math.round((loan.share ?? 0.5) * 100);
                const buyoutTag = loan.buyoutMode
                  ? `<span class="tag ${loan.buyoutMode === "required" ? "emerald" : "amber"}">${loan.buyoutMode === "required" ? "强制买断" : "选择买断"} €${loan.buyoutPrice}M</span>`
                  : "";
                return `
                <div class="row-item sub">
                  <div class="row-left">
                    <strong>${esc(lp.name)} <span class="tag royal">${esc(lp.position)} ${lp.age}岁</span> ${buyoutTag}</strong>
                    <small class="mono">外租${esc(loan.club || "卫星联赛")} · 我方承担${share}%周薪 · 出场 ${loan.appearances || 0}/${loan.target || 2} · 能力 ${lp.ability}${abGain > 0 ? ` (+${abGain})` : ""} · 身价 €${lp.market_value_m}M${valGain > 0 ? ` (+€${valGain}M)` : ""}</small>
                  </div>
                  <button class="mini-btn" data-act="recall-loan" data-id="${lp.player_id}">召回 €${loan.recallFee || 0}M</button>
                </div>`;
              })
              .join("")}
          </div>`
            : `<p class="card-desc">暂无一线队外租球员。转会窗期间点一线队球员的「外租」，可在多家俱乐部的练级/高薪分担+买断方案中自由挑选。</p>`
        }
        <div style="margin-top:9px;padding-top:8px;border-top:1px dashed var(--line);">
          <div class="card-kicker" style="margin-bottom:5px;">
            <span>青年队外租小将</span>
            <button class="mini-btn" data-act="goto-club-sub" data-sub="hr">前往青训中心管理 →</button>
          </div>
          ${
            youthLoans.length
              ? `<div style="display:flex;flex-direction:column;gap:5px;">
                  ${youthLoans
                    .map(
                      (yp) => `<div class="row-item sub">
                        <div class="row-left">
                          <strong>${esc(yp.name)} <span class="tag emerald">${esc(yp.position)} ${yp.age}岁</span></strong>
                          <small class="mono">外租${esc(yp.loan.club || "青年卫星队")} · 承担 ${Math.round((yp.loan.share ?? 0.5) * 100)}% 周薪 · 能力 ${yp.ability} · 出场 ${yp.loan.appearances || 0} 段</small>
                        </div>
                        <span class="tag">青训外租</span>
                      </div>`,
                    )
                    .join("")}
                </div>`
              : `<p class="card-desc" style="margin:0;">青年队暂无外租球员，可在「青训 → 青训营」外租培养。</p>`
          }
        </div>
        ${resaleCard}
      </div>`;

    body = `${backMarketStrip}${pressureCard}${incomingQueueCard}<div class="split-grid">${listingCard}${loanCard}</div>`;
  }

  const incomingCards = s.squad
    .filter((p) => p.incoming)
    .map(
      (p) => `
    <div class="card royal-top">
      <div class="row-item sub" style="padding:0;background:transparent;">
        <div class="row-left">
          <strong>${esc(p.name)} <span class="tag royal">${esc(Engine.incomingModes[p.incoming.mode])}</span></strong>
          <small class="mono">已出场 ${p.stats?.games || 0} 场${p.incoming.mode === "simple" ? " · 无买断条款（季末归队）" : p.incoming.price ? ` · 买断条款 €${p.incoming.price}M` : ""}</small>
        </div>
        ${p.incoming.mode === "option" ? `<button class="mini-btn ${p.incoming.exercise ? "warn" : "pri"}" data-act="exercise" data-id="${p.player_id}">${p.incoming.exercise ? "取消" : "季末"}买断 €${p.incoming.price}M</button>` : ""}
      </div>
    </div>`,
    )
    .join("");
  return switcher + freshBetBanner + incomingCards + body;
}

/* ============================================================
 * Screen 05 (v4.0 重塑)：权力内斗棋局（零 HR/青训杂务 · 纯粹权谋战场）
 * ============================================================ */
function renderFactionPoliticsCard(s): string {
  const ov = Engine.factionOverview(s);
  const v40 = Engine.ensureV40(s);
  const used = v40.factionActRound === Engine.absTurn(s);
  const disBase = used || s.ap < 1 || s.gameOver || s.round >= 12;

  return `<div class="card violet-top governance-card">
    <div class="card-kicker" style="margin-bottom:5px;">
      <span>${icon("users", "ico-sm")} 更衣室三派系政治</span>
      <span class="tag ${ov.hasMajority ? "emerald" : "violet"}">${ov.hasMajority ? "多数派生效 · 主帅权−2/轮" : `挺总监 ${ov.directorCount}/3`}</span>
    </div>
    <div class="faction-pol-grid">
      ${ov.list
        .map((f) => {
          const stCls =
            f.stance === "director"
              ? "emerald"
              : f.stance === "coach"
                ? "rose"
                : "amber";
          const stLbl =
            f.stance === "director"
              ? "挺总监"
              : f.stance === "coach"
                ? "挺主帅"
                : "观望";
          const isTrustee = f.name === "主帅嫡系";
          const dis = disBase || f.count === 0 || (isTrustee && !s.coach);
          return `<div class="faction-pol-item stance-${f.stance}">
            <div class="lev-head">
              <strong style="font-size:11.5px;">${esc(f.name.replace("派", ""))}</strong>
              <span class="tag ${stCls}">${stLbl}</span>
            </div>
            <div class="mono" style="font-size:10.5px;color:var(--muted);">${f.count}人 · ${esc(f.leaderName)}${f.hasCaptain ? " (队长)" : ""}</div>
            ${
              isTrustee
                ? `<button type="button" class="mini-btn warn" ${dis ? "disabled" : ""}
                    title="暗中策反 1 名主帅嫡系脱离阵营，成功主帅话语权−8" data-act="faction-split">
                    ${used ? "本轮已操作" : "分化嫡系 · 1AP"}
                  </button>`
                : `<button type="button" class="mini-btn pri" ${dis ? "disabled" : ""}
                    title="拉拢该派系倒向总监，凑齐2派激活更衣室多数派" data-act="faction-court" data-name="${esc(f.name)}">
                    ${used ? "本轮已操作" : f.stance === "director" ? "巩固誓言 · 1AP" : "拉拢站队 · 1AP"}
                  </button>`
            }
          </div>`;
        })
        .join("")}
    </div>
  </div>`;
}

function renderStaffTab(s) {
  const stgIdx = Engine.powerStage(s);
  const pwr = s.coach ? Math.round(s.coach.power) : 0;
  const rv = Engine.ensureRival(s);
  const v35 = Engine.ensureV35(s);
  const seats = Engine.previewBoardSeats(s);
  const votesFor = Engine.hearingVotesFor(seats);
  const levCards = Engine.listLeverage(s);
  const facOv = Engine.factionOverview(s);
  const hasDirtCard = levCards.some((c) => c.kind === "dirt");

  // 1) 顶部高优危机卡（空降顾问 / 主帅雪藏新援 / 冲突路线反制）
  const envoyCard = v35.envoy?.active
    ? `<div class="card rose-top">
        <div class="card-kicker">
          <span>${icon("alert", "ico-sm")} 空降顾问 · ${esc(v35.envoy.name)}</span>
          <span class="tag rose mono">影响力 ${v35.envoy.clout}/100</span>
        </div>
        <div class="ef-pills" style="margin-bottom:6px;">
          <span class="ef-pill bad">每轮信任−2</span>
          <span class="ef-pill bad">≥55 拉偏主席席</span>
        </div>
        <div class="btn-row" style="margin-top:0;">
          <button class="mini-btn pri" ${s.ap < 1 || !s.coach || (s.coach.relation || 0) < 60 ? "disabled" : ""} data-act="envoy-rally">联帅抗顾问 · 1AP</button>
          <button class="mini-btn warn" ${hasDirtCard ? "" : "disabled"} data-act="envoy-expose" data-mode="dirt">亮把柄掀翻 · 0AP</button>
          <button class="mini-btn" ${s.ap < 1 || ((s.staff?.cfo?.level || 1) < 2 && (s.staff?.chief_scout?.level || 1) < 2) ? "disabled" : ""} data-act="envoy-expose" data-mode="audit">高星审计驱逐 · 1AP</button>
        </div>
      </div>`
    : "";

  const sabPlayer = Engine.sabotagedPlayer(s);
  const sabotageCard = sabPlayer
    ? (() => {
        const favorCard = levCards.find(
          (c) => c.code === "favor_coach_owe" || c.code === "favor_locker_owe",
        );
        return `<div class="card rose-top">
          <div class="card-kicker">
            <span>${icon("alert", "ico-sm")} 新援遭雪藏 · ${esc(sabPlayer.name)}</span>
            <span class="tag rose">用人使绊</span>
          </div>
          <div class="btn-row" style="margin-top:0;">
            <button class="mini-btn ${favorCard ? "pri" : ""}" ${favorCard ? "" : "disabled"} data-act="resolve-sabotage" data-mode="card">亮人情解禁 · 0AP</button>
            <button class="mini-btn warn" ${s.ap < 1 ? "disabled" : ""} data-act="resolve-sabotage" data-mode="media">公关反咬+毁水货料 · 1AP</button>
            <button class="mini-btn" ${s.ap < 1 ? "disabled" : ""} data-act="resolve-sabotage" data-mode="board">主席强压 · 1AP</button>
          </div>
        </div>`;
      })()
    : "";

  const route = Engine.challengeRoute(s);
  const routeBtnMap = {
    媒体施压: "危机发布会反制",
    更衣室逼宫: "联合长约队长反制",
    越级索权: "携财务报表反杀",
  };
  const conflictStrip = route
    ? `<div class="card rose-top slim-strip">
        <span>${icon("alert", "ico-sm")} 主帅冲突：<strong>${esc(route)}</strong>（成功话语权 −15）</span>
        <button class="mini-btn pri" ${s.ap < (s.career.director.skills?.press ? 0.5 : 1) ? "disabled" : ""} data-act="counter-route">${esc(routeBtnMap[route] || "反制")} · ${s.career.director.skills?.press ? "0.5" : "1"}AP</button>
      </div>`
    : "";

  // 2) 主帅双边权力棋盘（去文字化 + 闭门密约 + 终极手段折叠）
  let coachCard = "";
  const impeachChk = Engine.canStartImpeachHearing(s);
  const truceChk = Engine.canPactTruce(s);
  const curHearing = Engine.activeHearing(s);
  if (s.coach) {
    const c = s.coach;
    const persona = Engine.coachPersonaOf(c);
    const heatCls = rv.heat >= 50 ? "rose" : rv.heat >= 25 ? "amber" : "emerald";
    const curTurn = Engine.absTurn(s);
    const truceLeft = Math.max(0, (rv.truceUntilTurn || 0) - curTurn + 1);
    const frozenLeft = Math.max(0, (rv.frozenUntilTurn || 0) - curTurn + 1);

    const ultimateCounters = [
      { kind: "bet", label: "战绩对赌陷阱", cls: "warn" },
      { kind: "fire", label: "违约金强炒", cls: "danger" },
    ]
      .map((item) => {
        const av = Engine.counterAvailability(s, item.kind);
        return `<button class="mini-btn ${av.ok ? item.cls : ""}" ${av.ok ? "" : "disabled"} title="${esc(av.ok ? (item.kind === "fire" ? `违约金 €${c.release_clause_m || 0}M` : "€12M · 不达标免违约金下课") : av.reason)}" data-act="counter" data-kind="${item.kind}">${item.label}${item.kind === "fire" ? ` €${c.release_clause_m || 0}M` : " €12M"}</button>`;
      })
      .join("");

    const rivalDirtHtml = rv.dirt.length
      ? `<div class="lev-grid" style="margin-bottom:6px;">
          ${rv.dirt
            .map(
              (d) => `<div class="lev-card kind-debt" title="${esc(d.revealed ? d.summary : `未侦查方向：${d.clueLabel}`)}">
                <div class="lev-head">
                  <strong>${esc(d.revealed ? d.title : `密档·${d.clueLabel}`)}</strong>
                  <span class="tag ${d.revealed ? "rose" : "amber"}">${d.revealed ? `${"★".repeat(d.strength)}` : "暗牌"}</span>
                </div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;">
                  <span style="font-size:10px;color:var(--muted);">砸${esc(SEAT_SHORT_NAME[d.seatTarget] || "董事")}席</span>
                  <button class="mini-btn warn" style="padding:2px 7px;font-size:10.5px;" ${s.ap < 1 || Engine.usableCash(s) < 2 || s.gameOver ? "disabled" : ""} data-act="ap-cleanse-dirt" data-id="${esc(d.id)}">灭火 · 1AP €2M</button>
                </div>
              </div>`,
            )
            .join("")}
        </div>`
      : `<div style="font-size:11px;color:var(--muted);margin:3px 0 6px;">对手暂无你的黑料。</div>`;

    coachCard = `
      <div class="card rose-top">
        <div class="card-kicker">
          <span style="display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <strong>${esc(c.name)}</strong>
            <span class="tag ${persona.tagCls}" title="打法：${esc(persona.style)}">${esc(persona.name)}</span>
            <span class="tag" title="克制：${esc(persona.weakness)}">克:${esc(persona.weakness.split(/[、与/，, ]/)[0])}</span>
          </span>
          <span class="tag ${stgIdx >= 2 ? "rose" : stgIdx === 1 ? "amber" : "emerald"}">${esc(stageLabelText(stgIdx))}</span>
        </div>

        <div class="vs-board mono">
          <div class="vs-side me">
            <span>总监实权</span>
            <strong>${votesFor}/5票·${levCards.length}牌·${facOv.directorCount}派</strong>
          </div>
          <div class="vs-mid">VS</div>
          <div class="vs-side foe">
            <span>对手势能</span>
            <strong>权${pwr}·关${Math.round(c.relation)}·${rv.dirt.length}料</strong>
          </div>
        </div>

        ${
          truceLeft > 0
            ? `<div class="dir-result-bar tone-good" style="margin-bottom:6px;">🛡 闭门密约休战中（剩 ${truceLeft} 轮不互斗）</div>`
            : frozenLeft > 0
              ? `<div class="dir-result-bar tone-good" style="margin-bottom:6px;">🔒 把柄禁言生效中（主帅 ${frozenLeft} 轮不敢反制）</div>`
              : rv.lastMove && rv.lastMove.round === s.round
                ? `<div class="dir-result-bar tone-${rv.lastMove.tone === "danger" ? "bad" : rv.lastMove.tone === "warn" ? "warn" : "info"}" style="margin-bottom:6px;"><strong>上轮：</strong>${esc(rv.lastMove.headline)}</div>`
                : ""
        }

        <div class="power-segs">
          <div class="power-seg ${pwr > 0 ? "s0" : ""}"></div>
          <div class="power-seg ${pwr >= 50 ? "s1" : ""}"></div>
          <div class="power-seg ${pwr >= 70 ? "s2" : ""}"></div>
          <div class="power-seg ${pwr >= 90 ? "s3" : ""}"></div>
          <div class="power-needle" style="left:${clamp(pwr, 2, 98)}%;"></div>
        </div>
        <div class="gauge-labels mono"><span>0</span><span>50施压</span><span>70瓜分</span><span>90夺权</span></div>

        <div class="heat-row">
          <span title="警觉 ≥45 将洗白你手里的把柄或先发制人">警觉度 Heat</span>
          <strong class="mono" style="color:var(--${heatCls});">${rv.heat}/100</strong>
        </div>
        <div class="bar-track" style="margin-bottom:7px;"><div class="bar-fill" style="width:${rv.heat}%;background:var(--${heatCls});"></div></div>

        <div class="card-kicker" style="margin-top:2px;margin-bottom:3px;">
          <span>主帅攥着的你的黑料</span>
          <span class="tag ${rv.dirt.length ? "rose" : ""} mono">${rv.dirt.length}/${Engine.COACH_DIRT_CAP}</span>
        </div>
        ${rivalDirtHtml}

        <div class="btn-row" style="margin-top:4px;margin-bottom:6px;">
          <button class="mini-btn" ${s.ap < 1 || s.apUsesThisRound?.scout_coach_dirt || s.gameOver ? "disabled" : ""} data-act="ap-scout-coach-dirt">侦底牌 · 1AP</button>
          <button class="mini-btn ${truceChk.ok ? "pri" : ""}" ${truceChk.ok ? "" : "disabled"} title="${esc(truceChk.ok ? "双方各毁1张黑料、警觉清零、关系+15、休战2轮" : truceChk.reason)}" data-act="pact-truce">闭门密约 · 0AP</button>
          ${
            curHearing
              ? `<button class="mini-btn warn" style="flex:1;" data-act="open-hearing">进入听证会</button>`
              : `<button class="mini-btn danger" style="flex:1;" ${impeachChk.ok ? "" : "disabled"} title="${esc(impeachChk.ok ? "≥4票或天平≥70 免违约金开除；失败信任−20" : impeachChk.reason)}" data-act="start-impeach">弹劾主帅 · 1AP</button>`
          }
        </div>

        <details class="ui-fold" data-fold="legacy-counters">
          <summary><span class="fold-left"><span>终极手段 / 续约 / 密谈备胎</span><span class="tag">对赌 · 强炒 · 备胎</span></span></summary>
          <div class="fold-body" style="display:flex;flex-direction:column;gap:7px;">
            <div class="btn-row" style="margin-top:0;">
              ${ultimateCounters}
              ${!c.isInterim && !s.coachExtendedThisSeason ? `<button class="mini-btn" ${Engine.usableCash(s) >= 3 ? "" : "disabled"} data-act="extend-coach">续约+2年 €3M</button>` : ""}
              <button class="mini-btn" ${s.ap < 1 || s.apUsesThisRound?.talk_coach ? "disabled" : ""} data-act="ap-talk-coach" data-mode="soothe">画饼安抚 1AP</button>
            </div>
            ${coachContactCard(s)}
          </div>
        </details>
      </div>`;
  } else {
    coachCard = `
      <div class="card amber-top">
        <div class="card-kicker"><span>帅位空缺</span><span class="tag amber">最适「${esc(bestFitTactic(s))}」</span></div>
        <button class="mini-btn pri block" data-act="open-modal" data-modal="hire">任命新任主帅</button>
      </div>`;
  }

  // 3) 内鬼谍战卡（仅在有线索/钓鱼/抓获时出现）
  const esp = s.espionage || {};
  const trapBlock = s.gameOver ? "生涯已结束"
    : s.round >= 11 ? "临近终审，暂不可发动钓鱼"
    : s.ap < 1 ? "本回合 AP 不足（需 1 AP）" : "";
  const espionageCard = esp.caughtRole
    ? `<div id="espionage-card" class="card rose-top">
        <div class="card-kicker"><span>内鬼已锁定 · ${esc(STAFF_META[esp.caughtRole].label)} ${esc(s.staff[esp.caughtRole].name)}</span><span class="tag rose">4选1</span></div>
        <div class="choice-list" style="margin-top:4px;">
          <button class="choice-btn" data-act="mole-dispose" data-choice="fire"><span>① 公开开除</span>${renderHintPills("免违约金·信任+4·氛围+3·话语权−5")}</button>
          <button class="choice-btn" data-act="mole-dispose" data-choice="sideline"><span>② 秘密架空留证</span>${renderHintPills("信任+2·获【内鬼泄密铁证】")}</button>
          <button class="choice-btn" data-act="mole-dispose" data-choice="double_agent"><span>③ 反间计套利</span>${renderHintPills("现金+€8M·FFP+€5M·信任+2")}</button>
          <button class="choice-btn leverage-choice" data-act="mole-dispose" data-choice="asset"><span>④ 收编暗棋（王牌）</span>${renderHintPills("保星级·信任+2·获3★核弹把柄")}</button>
        </div>
      </div>`
    : esp.canary
      ? `<div id="espionage-card" class="card amber-top slim-strip">
          <span>🎣 金丝雀钓鱼中（${esc(STAFF_META[esp.canary.roleA].label)} / ${esc(STAFF_META[esp.canary.roleB].label)}）· 下轮收网</span>
          <span class="tag amber">进行中</span>
        </div>`
      : esp.leakActive
        ? `<div id="espionage-card" class="card amber-top">
            <div class="card-kicker"><span>疑似内部泄密</span><span class="tag amber">${trapBlock ? "暂不可用" : "可钓鱼"}</span></div>
            <p class="card-desc" style="margin:0 0 6px;">${esc(esp.clueText)}</p>
            <button class="mini-btn pri block" ${trapBlock ? "disabled" : ""} data-act="canary-trap">发动金丝雀钓鱼 · 1 AP</button>
            ${trapBlock ? `<p class="card-desc">${trapBlock}</p>` : ""}
          </div>`
        : "";

  return `
    <div class="staff-layout">
      <div class="staff-col">
        ${envoyCard}
        ${sabotageCard}
        ${conflictStrip}
        ${coachCard}
        ${renderLeverageBox(s, false)}
        ${espionageCard}
      </div>
      <div class="staff-col">
        ${renderPowerOpsCard(s)}
        ${renderFactionPoliticsCard(s)}
      </div>
    </div>`;
}

/* ============================================================
 * Screen 04 (新增第 5 Tab)：外联俱乐部（3 子 Tab：媒体情报 / 经纪外交 / 制服青训）
 * ============================================================ */
function renderClubTab(s, forcedSub?: string) {
  const v35 = Engine.ensureV35(s);
  const v40 = Engine.ensureV40(s);
  const sub = forcedSub || App.clubSub || "media";
  const switcher = forcedSub
    ? ""
    : `
    <div class="subtabs">
      <button class="subtab ${sub === "media" ? "active" : ""}" data-act="club-sub" data-sub="media">媒体情报${v40.press?.active ? " · !" : ""}</button>
      <button class="subtab ${sub === "network" ? "active" : ""}" data-act="club-sub" data-sub="network">经纪外交${v35.agentUltimatum?.active ? " · !" : ""}</button>
      <button class="subtab ${sub === "hr" ? "active" : ""}" data-act="club-sub" data-sub="hr">制服青训</button>
    </div>`;

  let body = "";
  if (sub === "media") {
    const informantOn = Engine.hasActiveInformant(s);
    const wk = Engine.currentWindowKey(s);
    const fakeUsed = v35.fakeBidWindowKey === wk ? v35.fakeBidCount : 0;
    const noAp = s.ap < 1 || s.gameOver || s.round === 12;
    const poor3 = Engine.usableCash(s) + 0.001 < 3;
    const fm = Engine.fanMoodMeta(s);
    const fanFeed = Array.isArray(s.fanFeed) ? s.fanFeed : [];
    const reports = (v35.informantReports || []).slice(0, 4);

    const informantCard = `<div class="card royal-top">
      <div class="card-kicker">
        <span>${icon("sparkle", "ico-sm")} 御用线人 & 媒体烟雾弹</span>
        <span class="tag ${informantOn ? "emerald" : ""}">${informantOn ? esc(v35.informantName) : "未聘请"}</span>
      </div>
      <div class="btn-row" style="margin-top:0;margin-bottom:6px;">
        ${!informantOn ? `<button class="mini-btn pri" ${Engine.usableCash(s) < Engine.INFORMANT_SEASON_FEE || s.gameOver ? "disabled" : ""} title="每轮自动破译主帅暗牌、验货高潜、逼宫压价增至20%" data-act="hire-informant">聘请线人 · €${Engine.INFORMANT_SEASON_FEE}M</button>` : ""}
        ${Engine.isWindowOpen(s) ? `<button class="mini-btn warn" ${noAp || fakeUsed >= 2 ? "disabled" : ""} title="放风假报价扣除直接争冠/同级对手 €6–15M 预算" data-act="fake-bid-rival">放风抬价坑死敌 · 1AP (${fakeUsed}/2)</button>` : ""}
        <button class="mini-btn" ${noAp || poor3 || !!s.apUsesThisRound?.media_hype_sale ? "disabled" : ""} data-act="ap-media" data-id="hype_sale">吹捧待售 +15% · 1AP €3M</button>
        <button class="mini-btn" ${noAp || poor3 || !!s.apUsesThisRound?.media_pressure_buy ? "disabled" : ""} data-act="ap-media" data-id="pressure_buy">施压买人 −10% · 1AP €3M</button>
      </div>
      ${
        reports.length
          ? `<div style="display:flex;flex-direction:column;gap:4px;border-top:1px dashed var(--line);padding-top:6px;">
              ${reports
                .map(
                  (r) => `<div style="font-size:11.5px;">
                    <span class="tag royal mono">T${String(r.round).padStart(2, "0")}</span> <strong>${esc(r.title)}</strong>：${esc(r.text)}
                  </div>`,
                )
                .join("")}
            </div>`
          : `<p class="card-desc" style="margin:0;">雇佣线人后每回合自动破译主帅暗牌与转会预警。</p>`
      }
    </div>`;

    const fanCard = `<div class="card navy-top">
      <div class="card-kicker"><span>球迷论坛 · 回旋镖热评</span><span class="tag ${fm.tagCls}" title="${esc(fm.tip)}">${esc(fm.label)}</span></div>
      ${
        fanFeed.length
          ? `<div style="display:flex;flex-direction:column;gap:5px;">
              ${fanFeed
                .slice(0, 6)
                .map(
                  (f) => `<div style="font-size:11.5px;border-bottom:1px dashed var(--line);padding-bottom:4px;">
                    <strong>${esc(f.handle)}</strong> <span class="tag ${f.kind === "boomerang" ? "emerald" : f.kind === "dunk" || f.kind === "roast" ? "rose" : ""}">${esc(f.tag)}</span>
                    <div style="color:var(--muted);margin-top:2px;">${esc(f.text)}</div>
                  </div>`,
                )
                .join("")}
            </div>`
          : `<p class="card-desc" style="margin:0;">重磅引援、发布会表态或焦点赛果将牵动看台热评。</p>`
      }
    </div>`;

    const aiCard = App.pref.aiAdvisorVisible
      ? (() => {
          const canGenAI =
            s.round >= 3 &&
            s.round <= 11 &&
            !s.gameOver &&
            s.aiBonusUsedRound !== s.round;
          return `<div class="card royal-top slim-strip">
            <span>${icon("sparkle", "ico-sm")} <strong>总监智囊面谈</strong>（${App.aiConfig.enabled && App.aiConfig.apiKey ? "LLM 实时" : "离线角色"}）</span>
            <span style="display:inline-flex;gap:5px;">
              <button class="mini-btn pri" data-act="open-modal" data-modal="ai">闭门面谈</button>
              <button class="mini-btn" ${canGenAI && !App.aiBusy ? "" : "disabled"} data-act="gen-ai-event">${App.aiBusy ? "生成中…" : "加戏"}</button>
            </span>
          </div>`;
        })()
      : "";

    const moments = Engine.listHighlightMoments(s);
    const highlightStudioCard = `<div class="card amber-top">
      <div class="card-kicker">
        <span>${icon("trophy", "ico-sm")} 名场面复古海报画室</span>
        <span class="tag amber">${moments.length} 张可出图</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:5px;">
        ${moments
          .slice(0, 4)
          .map(
            (m) => `<div class="row-item sub">
              <div class="row-left">
                <strong>${esc(m.headline)} <span class="tag ${m.tone} mono">S${m.season}T${String(m.round).padStart(2, "0")}</span></strong>
                <small>${esc(m.subline)}</small>
              </div>
              <div class="row-actions">
                <button type="button" class="mini-btn pri" data-act="poster-open" data-id="${esc(m.id)}">预览/下载</button>
              </div>
            </div>`,
          )
          .join("")}
      </div>
    </div>`;

    body = `${renderPressCard(s)}<div class="split-grid"><div class="stack-col">${informantCard}${highlightStudioCard}${aiCard}</div><div class="stack-col">${fanCard}</div></div>`;
  } else if (sub === "network") {
    const hasDirtCard = Engine.listLeverage(s).some((c) => c.kind === "dirt");
    const agentUltCard = v35.agentUltimatum?.active
      ? `<div class="card rose-top">
          <div class="card-kicker">
            <span>${icon("alert", "ico-sm")} 超级经纪人逼宫 · ${esc(v35.agentUltimatum.boss)}</span>
            <span class="tag rose">${esc(v35.agentUltimatum.agencyName)}</span>
          </div>
          <p class="card-desc" style="margin-bottom:6px;">${esc(v35.agentUltimatum.summary)}</p>
          <div class="btn-row" style="margin-top:0;">
            <button class="mini-btn pri" ${Engine.usableCash(s) < Engine.AGENT_ULTIMATUM_PAY_FEE ? "disabled" : ""} data-act="agent-ultimatum" data-mode="pay">安抚佣金 €${Engine.AGENT_ULTIMATUM_PAY_FEE}M</button>
            <button class="mini-btn warn" ${hasDirtCard ? "" : "disabled"} data-act="agent-ultimatum" data-mode="dirt">亮把柄反杀 · 0成本</button>
            <button class="mini-btn" data-act="agent-ultimatum" data-mode="defy">强硬回绝 (更衣室−5)</button>
          </div>
        </div>`
      : "";

    body = `${agentUltCard}${renderNetworkPanel(s).replace("<details ", "<details open ")}${renderNetworkInternationals(s)}`;
  } else {
    // hr: 制服组 5 岗 + 青训中心 + 球员约谈 + 总监办公室直达
    const activeRole = defaultStaffRole(s);
    const staffRows = STAFF_KEYS.map((k) => {
      const m = STAFF_META[k],
        st = s.staff[k];
      const isSel = k === activeRole;
      const nextCost = st.level < 3 ? STAFF_UPGRADE_COST[st.level + 1] : null;
      const canUp = nextCost != null && Engine.usableCash(s) + 0.001 >= nextCost;
      const urgent = st.level <= 1;
      return `
        <div class="row-item ${isSel ? "selected-role" : urgent ? "danger-row" : ""}">
          <div class="row-left">
            <strong>${esc(m.label)} <span class="tag ${starTagCls(st.level)}">${starsText(st.level)}</span></strong>
            <div class="attr-mini">
              <span><b>${esc(st.name)}</b></span>
              <span class="tag" title="内部印象">${esc(Engine.loyaltyImpression(s, k))}</span>
              ${urgent ? `<span style="color:var(--rose);font-weight:700;">短板</span>` : ""}
            </div>
          </div>
          <div class="row-actions">
            ${nextCost != null ? `<button class="mini-btn" ${canUp ? "" : "disabled"} data-act="upgrade-staff" data-key="${k}">升${st.level + 1}★ €${nextCost}M</button>` : ""}
            <button class="mini-btn ${urgent ? "danger" : isSel ? "pri" : ""}" data-act="select-staff-role" data-key="${k}">${urgent ? "急换" : "更换"}</button>
          </div>
        </div>`;
    }).join("");

    const roleMeta = STAFF_META[activeRole];
    const incumbent = s.staff[activeRole];
    const staffMarket = Array.isArray(s.staffMarket) ? s.staffMarket : [];
    const roleCands = staffMarket.filter((c) => c.role === activeRole);
    const candHtml = roleCands.length
      ? roleCands
          .map((c, idx) => {
            const affordable = Engine.usableCash(s) + 0.001 >= c.signing_fee_m;
            return `<div class="row-item sub">
              <div class="row-left">
                <strong>${esc(c.name)} <span class="tag ${starTagCls(c.level)}">${starsText(c.level)}</span>${c.level > incumbent.level ? `<span class="tag emerald">↑</span>` : ""}</strong>
                <small class="mono">${esc(c.trait)} · €${c.signing_fee_m}M</small>
              </div>
              <button class="mini-btn ${idx === 0 ? "pri" : ""}" ${affordable ? "" : "disabled"} data-act="hire-staff-candidate" data-id="${esc(c.id)}">${affordable ? "聘用" : `€${c.signing_fee_m}M`}</button>
            </div>`;
          })
          .join("")
      : `<p class="card-desc">本季「${esc(roleMeta.label)}」已完成换血。</p>`;

    const selPid =
      App.talkPlayerId && Engine.findPlayer(s, App.talkPlayerId)
        ? App.talkPlayerId
        : s.squad[0]?.player_id || "";
    const pDis = s.ap < 1 || !selPid || !!s.apUsesThisRound?.talk_player || s.gameOver || s.round === 12;
    const playerTalkCard = `<div class="card royal-top">
      <div class="card-kicker"><span>队内约谈与续约摸底（1 AP）</span><span class="tag royal">更衣室 / 压薪</span></div>
      <select class="ap-select" id="ap-player-select" data-picker-title="选择约谈球员">
        ${s.squad.map((p) => `<option value="${p.player_id}" ${p.player_id === selPid ? "selected" : ""}>${esc(p.name)}（${esc(p.position)} · 余${p.contract_years}年 · €${p.wage_k}K）</option>`).join("")}
      </select>
      <div class="grid-2">
        <button class="mini-btn pri" ${pDis ? "disabled" : ""} data-act="ap-talk-player" data-mode="morale">安抚更衣室 +6 · 1AP</button>
        <button class="mini-btn" ${pDis ? "disabled" : ""} data-act="ap-talk-player" data-mode="probe">试探续约 −8% · 1AP</button>
      </div>
    </div>`;

    const perkTreeCard = (() => {
      const ov = Engine.perkTreeOverview(s);
      const pressure =
        typeof Engine.perkCounterPressure === "function"
          ? Engine.perkCounterPressure(s)
          : { notes: [] };
      return `<div class="card emerald-top" style="margin-bottom:8px;">
        <div class="card-kicker" style="margin-bottom:6px;">
          <span>${icon("sparkle", "ico-sm")} <strong>总监三系流派天赋树</strong>（每层 2 选 1 构筑专属打法）</span>
          <span class="tag ${ov.points > 0 ? "amber" : "emerald"} mono">${ov.points > 0 ? `可点 ${ov.points} 点` : `已习得 ${ov.owned.length} 项`}</span>
        </div>
        ${pressure.notes.length ? `<div class="muted" style="font-size:11.5px;margin-bottom:6px;">对称戒心：${esc(pressure.notes.join(" · "))}</div>` : ""}
        <div class="perk-tree-grid">
          ${ov.branches
            .map(
              (br) => `<div class="perk-branch tone-${br.color}">
                <div class="perk-branch-hd">
                  <strong>${esc(br.name)}</strong>
                  <span>${esc(br.tagline)}</span>
                </div>
                ${br.tiers
                  .map(
                    (t) => `<div class="perk-tier-row">
                      <span class="perk-tier-tag mono">T${t.tier}</span>
                      <div class="perk-pair">
                        ${t.items
                          .map(
                            (pk) => `<button type="button" class="perk-node ${pk.unlocked ? "unlocked" : pk.canUnlock ? "avail" : "locked"}" ${pk.canUnlock ? "" : "disabled"} data-act="perk-unlock" data-id="${pk.id}" title="${esc(pk.desc)}">
                              <strong>${pk.unlocked ? "✓ " : ""}${esc(pk.name)}</strong>
                              <span>${esc(pk.short)}</span>
                            </button>`,
                          )
                          .join("")}
                      </div>
                    </div>`,
                  )
                  .join("")}
              </div>`,
            )
            .join("")}
        </div>
      </div>`;
    })();

    body = `
      ${perkTreeCard}
      ${!s.scenario ? renderOfficeLaunch(s) : ""}
      <div class="split-grid">
        <div class="stack-col">
          <div class="card navy-top">
            <div class="card-kicker"><span>制服组 5 大岗位</span><span class="tag royal">招聘候选：${esc(roleMeta.label)}</span></div>
            <div style="display:flex;flex-direction:column;gap:5px;">${staffRows}</div>
            <div id="staff-candidate-card" style="border-top:1px dashed var(--line);padding-top:8px;margin-top:8px;display:flex;flex-direction:column;gap:5px;">
              ${candHtml}
            </div>
          </div>
          ${playerTalkCard}
        </div>
        <div class="stack-col">
          ${academyPanel(s)}
          ${careerPanel(s)}
        </div>
      </div>`;
  }

  return switcher + body;
}

/* ============================================================
 * 新 Tab 3：经营（基建 | 商业 | 计划）— 手机端模拟经营主场
 * ============================================================ */
// 调价草稿只绑定当前俱乐部和回合，不改存档中的已生效政策。
const priceDrafts = new WeakMap<ClubOperations, { turn: number; prices: TicketPrices }>();
function ticketDraft(s): TicketPrices {
  const op = clubOperations(s);
  const policy = prepareTicketSeason(s, s.clubId);
  const prev = priceDrafts.get(op);
  if (prev?.turn === worldTurn(s)) return prev.prices;
  const prices = ticketPrices(policy);
  priceDrafts.set(op, { turn: worldTurn(s), prices });
  return prices;
}

function ticketProjection(s, prices: TicketPrices) {
  const op = clubOperations(s);
  const policy = { ...op.ticketPolicy, ...prices };
  const offer = seasonTicketOffer(s, s.clubId, policy);
  const season = policy.seasonLocked
    ? `已预收 €${policy.seasonTotalCash}M · 待确认 €${op.deferredSeasonTicket}M · 剩余 ${op.seasonHomeRemaining} 个联赛主场`
    : `预计售出 ${offer.sold} 张 · T02 预收 €${offer.cash}M，届时锁定整季`;
  // 用不同声望的样例对手试算，避免普通票和焦点票共用同一组需求参数。
  const samples: [string, MatchdayContext["compType"], number][] = [
    ["普通联赛", "league", 5000],
    ["焦点战", "league", 8500],
    ["欧战", "ucl", 8500],
    ["国内杯赛", "domestic_cup", 5000],
  ];
  const examples = samples.map(([label, compType, reputation]) => {
    const bill = estimateGate(s, {
      compType, compName: label, round: 0, venue: "home", opponentId: "",
    }, policy, reputation);
    const rate = Math.round(100 * bill.attendance / bill.capacity);
    return `<div class="kv-box"><span>${label} · 归属 ${bill.ownerShare * 100}%</span>
      <strong>净额 €${bill.recognizedIncome}M</strong>
      <small>散票 ${bill.sellable - bill.seasonUsed} 席 · 上座 ${Math.max(0, rate - 4)}–${Math.min(100, rate + 4)}%</small>
    </div>`;
  });
  return `<p class="card-desc">${season}</p>
    <div class="small muted">${prices.nextOverridePrice ? "按下个主场临时价" : "按各档定价"}试算 · 普通联赛和国内杯赛以一般对手为例，焦点战和欧战以强队为例</div>
    <div class="kv-grid mono" style="grid-template-columns:repeat(2,minmax(0,1fr))">${examples.join("")}</div>`;
}

function renderTicketControls(s) {
  const prices = ticketDraft(s);
  const policy = clubOperations(s).ticketPolicy;
  const disabled = s.gameOver || s.audit;
  const slider = (key: keyof TicketPrices, title: string, min = 10, max = 80, locked = false) => {
    const percent = key === "seasonQuotaPct";
    const value = percent ? Math.round(prices[key] * 100) : prices[key] ?? prices.regularPrice;
    return `<label class="ticket-slider">
      <span>${title}</span><output>${percent ? value + "%" : "€" + value}</output>
      <input type="range" min="${min}" max="${max}" step="1" data-ticket="${key}" value="${value}" ${disabled || locked ? "disabled" : ""}>
    </label>`;
  };
  return `<section class="card ticket-plan">
    <div class="card-kicker"><span>联赛季票</span><span class="tag">${policy.seasonLocked ? "本季已锁定" : "季前可调"}</span></div>
    ${slider("seasonQuotaPct", "可售席位配额", 40, 70, policy.seasonLocked)}
    ${slider("seasonPricePerGame", "折算单场价", 12, 50, policy.seasonLocked)}
    <div class="card-kicker">单场票 · €10–80</div>
    <div class="seg">${ticketOptions.map((opt, i) =>
      `<button class="seg-btn" data-act="ticket-preset" data-index="${i}" ${disabled ? "disabled" : ""}>${opt.label}</button>`
    ).join("")}</div>
    ${slider("regularPrice", "普通联赛")}
    ${slider("marqueePrice", "焦点战")}
    ${slider("cupPrice", "杯赛与欧战")}
    <label><input type="checkbox" data-ticket-override ${prices.nextOverridePrice ? "checked" : ""} ${disabled ? "disabled" : ""}> 仅下一主场临时改价</label>
    ${slider("nextOverridePrice", "临时票价", 10, 80, !prices.nextOverridePrice)}
    <div data-ticket-preview>${ticketProjection(s, prices)}</div>
    <div class="btn-row">
      <button class="mini-btn" data-act="ticket-float" ${disabled || policy.lastFloatTurn === worldTurn(s) ? "disabled" : ""}>放出风声试探 · 0 AP</button>
      <button class="mini-btn pri" data-act="ticket-apply" ${disabled ? "disabled" : ""}>确认票价</button>
    </div>
    <small class="muted">每回合可试探一次，首场主场赛后公布看台反应。</small>
    ${policy.lastFloatSummary ? `<p class="card-desc">上次试探 · ${esc(policy.lastFloatSummary)}</p>` : ""}
  </section>`;
}

function renderTicketBills(s, season = worldSeason(s)) {
  const bills = clubOperations(s).ticketLedger?.filter((b) => b.season === season) ?? [];
  const rows = bills.slice().reverse().map((b) => {
    const venue = b.venue === "neutral" ? "中立场" : b.venue === "home" ? "主" : "客";
    const details = b.venue === "neutral" ? "中立场地，赛事组织方统一分配"
      : `票价 €${b.price} · ${b.attendance} 人 · 季票分摊 €${b.seasonRecognized}M
        · 会员 €${b.memberRevenue.toFixed(3)}M · 普通票 €${b.regularRevenue.toFixed(3)}M
        · 转售 €${b.resaleRevenue.toFixed(3)}M · 直接成本 €${b.directCost}M · 归属 ${b.ownerShare * 100}%`;
    return `<div class="card-desc"><strong>${esc(b.compName)} 第${b.round}轮 · ${venue} · ${esc(historyName(b.opponentId))}</strong>
      <br>${details}<br>现金 €${b.cashReceived}M · 确认收入 €${b.recognizedIncome}M</div>`;
  });
  return `<details class="card"><summary>比赛日门票账单明细 · ${bills.length} 场</summary>
    ${rows.join("") || '<p class="card-desc">本季暂无新账单。</p>'}</details>`;
}


function renderOpsTab(s) {
  const sub = App.opsSub || "infra";
  const switcher = `
    <div class="seg-wrap">
      <div class="seg">
        <button type="button" class="seg-btn ${sub === "infra" ? "active" : ""}" data-act="ops-sub" data-sub="infra">基建</button>
        <button type="button" class="seg-btn ${sub === "biz" ? "active" : ""}" data-act="ops-sub" data-sub="biz">商业</button>
        <button type="button" class="seg-btn ${sub === "plan" ? "active" : ""}" data-act="ops-sub" data-sub="plan">计划</button>
      </div>
    </div>`;

  const op = s.scenario ? null : Engine.clubOperations(s);
  const delOps = Engine.ensureDelegation(s).operations;
  let body = "";

  if (sub === "infra") {
    const insights = Engine.facilityInsights(s);
    const insightByKey = Object.fromEntries(insights.map((x) => [x.key, x]));
    const facIcons: Record<FacilityId, string> = {
      stadium: "stadium",
      training: "bolt",
      medical: "medical",
      scout: "search",
    };
    const facCards = s.scenario
      ? `<div class="card"><p class="card-desc" style="margin:0;">短剧本模式聚焦核心挑战，暂不开放大型基建扩建；可在下方管理制服组 5 大岗位。</p></div>`
      : `<div class="m-list-col">
          ${(Object.keys(Engine.facilityRules) as FacilityId[])
            .map((k) => {
              const rule = Engine.facilityRules[k];
              const ins = insightByKey[k];
              const lv = ins.level;
              const due = ins.due;
              const cost = ins.cost;
              const dots = Array.from(
                { length: 3 },
                (_, i) => `<span class="lv-dot ${i < lv ? "on" : ""}"></span>`,
              ).join("");
              return `<button type="button" class="fac-card" data-act="open-facility-sheet" data-key="${k}">
                <div class="fac-head">
                  <div class="fac-title">
                    <span class="fac-ico">${icon(facIcons[k])}</span>
                    <div>
                      <strong style="font-size:14.5px;color:var(--navy);">${esc(rule.title)}</strong>
                      <div class="lv-dots">${dots}</div>
                    </div>
                  </div>
                  <span class="tag ${due ? "amber" : ins.bottleneck ? "rose" : "royal"} mono">${due ? "施工中" : ins.bottleneck ? `Lv.${lv}/3 · 瓶颈` : `Lv.${lv}/3`}</span>
                </div>
                <div class="small ${ins.bottleneck ? "" : "muted"}" style="${ins.bottleneck ? "color:var(--amber);" : ""}">${esc(ins.bottleneck || ins.roiHint)}</div>
                <div class="fac-foot small">
                  <span style="color:var(--emerald);font-weight:700;">${esc(ins.effect)}${ins.maintenanceM > 0 ? ` · 维护 €${ins.maintenanceM}M/季` : ""}</span>
                  <span class="mono muted">${due ? esc(Engine.operationDate(due)) + " 投用" : cost == null ? "已满级" : `升级 €${cost}M →`}</span>
                </div>
              </button>`;
            })
            .join("")}
        </div>`;

    // 制服组 5 大岗位收纳在基建下方折叠卡，手机端零拥挤且随时可换血
    const activeRole = defaultStaffRole(s);
    const roleMeta = STAFF_META[activeRole];
    const incumbent = s.staff[activeRole];
    const staffRows = STAFF_KEYS.map((k) => {
      const m = STAFF_META[k];
      const st = s.staff[k];
      const isSel = k === activeRole;
      const nextCost = st.level < 3 ? STAFF_UPGRADE_COST[st.level + 1] : null;
      const canUp = nextCost != null && Engine.usableCash(s) + 0.001 >= nextCost;
      const urgent = st.level <= 1;
      return `
        <div class="row-item ${isSel ? "selected-role" : urgent ? "danger-row" : ""}">
          <div class="row-left">
            <strong>${esc(m.label)} <span class="tag ${starTagCls(st.level)}">${starsText(st.level)}</span></strong>
            <div class="attr-mini"><span><b>${esc(st.name)}</b></span>${urgent ? `<span style="color:var(--rose);font-weight:700;">短板</span>` : ""}</div>
          </div>
          <div class="row-actions">
            ${nextCost != null ? `<button class="mini-btn" ${canUp ? "" : "disabled"} data-act="upgrade-staff" data-key="${k}">升${st.level + 1}★ €${nextCost}M</button>` : ""}
            <button class="mini-btn ${urgent ? "danger" : isSel ? "pri" : ""}" data-act="select-staff-role" data-key="${k}">${urgent ? "急换" : "更换"}</button>
          </div>
        </div>`;
    }).join("");
    const roleCands = (Array.isArray(s.staffMarket) ? s.staffMarket : []).filter(
      (c) => c.role === activeRole,
    );
    const candHtml = roleCands.length
      ? roleCands
          .map((c, idx) => {
            const affordable = Engine.usableCash(s) + 0.001 >= c.signing_fee_m;
            return `<div class="row-item sub">
              <div class="row-left">
                <strong>${esc(c.name)} <span class="tag ${starTagCls(c.level)}">${starsText(c.level)}</span>${c.level > incumbent.level ? `<span class="tag emerald">↑</span>` : ""}</strong>
                <small class="mono">${esc(c.trait)} · €${c.signing_fee_m}M</small>
              </div>
              <button class="mini-btn ${idx === 0 ? "pri" : ""}" ${affordable ? "" : "disabled"} data-act="hire-staff-candidate" data-id="${esc(c.id)}">${affordable ? "聘用" : `€${c.signing_fee_m}M`}</button>
            </div>`;
          })
          .join("")
      : `<p class="card-desc">本季「${esc(roleMeta.label)}」已完成换血。</p>`;

    const staffFold = `
      <details class="card ui-fold" data-fold="ops-staff">
        <summary><span class="fold-left">${icon("users", "ico-sm")} <span>制服组 5 大岗位</span><span class="tag royal">${esc(roleMeta.label)}</span></span></summary>
        <div class="fold-body" style="display:flex;flex-direction:column;gap:6px;">
          ${staffRows}
          <div id="staff-candidate-card" style="border-top:1px dashed var(--line);padding-top:8px;margin-top:4px;display:flex;flex-direction:column;gap:5px;">
            ${candHtml}
          </div>
        </div>
      </details>`;

    body = `${facCards}${staffFold}`;
  } else if (sub === "biz") {
    const canSpon = Engine.canChangeSponsor(s);
    const fin = Engine.financialStatementSummary(s);
    const finCard = `
      <div class="card emerald-top" style="display:flex;flex-direction:column;gap:7px;">
        <div class="between">
          <strong style="color:var(--navy);">三柱营收与季末财报预测</strong>
          <span class="tag ${fin.forecast.projectedCash >= 0 && fin.forecast.projectedFfp >= 0 ? "emerald" : "rose"} mono">预计结余 ${fmtEurSigned(fin.forecast.projectedCash)}</span>
        </div>
        <div class="kv-grid mono" style="grid-template-columns:1fr 1fr;">
          <div class="kv-box"><span>已确认比赛日收入 · 计入 FFP</span><strong>€${fin.revenue.matchday}M</strong></div>
          <div class="kv-box"><span>待确认季票 · 现金已收</span><strong>€${fin.deferred.seasonTicket}M</strong></div>
          <div class="kv-box"><span>商业赞助</span><strong>€${fin.revenue.commercial}M</strong></div>
          <div class="kv-box"><span>赛事分红 / 转会进项</span><strong>€${fin.revenue.prize}M / €${fin.revenue.transfer}M</strong></div>
          <div class="kv-box"><span>年化工资 / 设施维护</span><strong>€${fin.expense.wagesAnnual}M / €${fin.expense.maintenance}M</strong></div>
          <div class="kv-box"><span>预计 FFP / 薪帽占比</span><strong>${fmtEurSigned(fin.forecast.projectedFfp)} / ${fin.forecast.wagePct}%</strong></div>
        </div>
        ${
          fin.warnings.length
            ? `<div class="small" style="color:var(--rose);">${fin.warnings.map((w) => `• ${esc(w)}`).join("<br/>")}</div>`
            : `<div class="small muted">当前收支结构健康，季末现金与 FFP 均在安全区间。</div>`
        }
      </div>`;
    const ticketCard = s.scenario ? "" : renderTicketControls(s) + renderTicketBills(s);

    const sponsorCard = `
      <div class="card" style="display:flex;flex-direction:column;gap:8px;">
        <div class="between">
          <div>
            <div class="small muted">当前胸前赞助</div>
            <strong style="color:var(--navy);">${s.sponsor ? `€${s.sponsor.amount}M / 季${s.sponsor.tailPaid ? "（尾款已清）" : ` · T09 尾款 €${s.sponsor.tailAmount}M`}` : "暂无在途赞助"}</strong>
          </div>
          <span class="tag ${s.sponsor && !s.sponsor.collapsed ? "emerald" : "amber"}">${s.sponsor ? (s.sponsor.collapsed ? "已违约" : "履约中") : "待签约"}</span>
        </div>
        <button type="button" class="mini-btn block ${canSpon ? "pri" : ""}" ${canSpon ? "" : "disabled"} data-act="open-modal" data-modal="sponsor">
          ${canSpon ? "寻觅 / 更换胸前赞助商" : "本季赞助合约履行中"}
        </button>
      </div>`;

    const marketCard = s.scenario
      ? ""
      : `<div class="card" style="display:flex;flex-direction:column;gap:8px;">
          <div class="between"><strong style="color:var(--navy);">海外市场开拓</strong><span class="small muted">提升商业分成</span></div>
          <div class="grid-2">
            ${Engine.regionalMarkets
              .map((m, idx) => {
                const done = !!(op?.campaigns?.[idx]?.fee);
                const dis = !!Engine.operationsBlock(s, m.cost) || done;
                return `<button type="button" class="mini-btn ${!dis ? "pri" : ""}" ${dis ? "disabled" : ""} data-act="ops-market" data-index="${idx}">${done ? `${m.name}已推广 ✓` : `推广${m.name} · €${m.cost}M`}</button>`;
              })
              .join("")}
          </div>
        </div>`;

    const leverFold = `
      <details class="risk-fold">
        <summary>高风险融资工具（财政杠杆 · 默认收起）</summary>
        <p class="small muted" style="margin:7px 0 8px;">动用杠杆可立即换取现金与 FFP，但会降低看台氛围并增加未来赛季偿还负担。</p>
        <div style="display:flex;flex-direction:column;gap:6px;">
          ${Engine.FINANCIAL_LEVERS.map((lv) => {
            const st = Engine.leverStatus(s, lv.id);
            const dis = st.used || !!s.gameOver || !!s.audit;
            return `<div class="row-item sub" style="${st.used ? "opacity:0.65;" : ""}">
              <div class="row-left">
                <strong>${esc(lv.name)} <span class="tag emerald mono">+€${lv.cash}M / FFP +${lv.ffp}</span></strong>
                <small>${esc(st.used ? st.reason : `${lv.limitLabel} · ${lv.costText}`)}</small>
              </div>
              <button class="mini-btn warn" ${dis ? "disabled" : ""} data-act="use-lever" data-id="${lv.id}">${st.used ? "已用" : "激活"}</button>
            </div>`;
          }).join("")}
        </div>
      </details>`;

    const cfoBar = `
      <div class="card card-tight slim-strip">
        <span class="small">设施与票价运营：<strong>${delOps ? "CFO 自动托管" : "总监手动微调"}</strong></span>
        <button type="button" class="mini-btn" data-act="toggle-delegation" data-key="operations">${delOps ? "切手动" : "恢复托管"}</button>
      </div>`;

    body = `${finCard}${ticketCard}${sponsorCard}${marketCard}${leverFold}${cfoBar}`;
  } else {
    // 计划：三年发展计划 + 看台风向 + 流派天赋树
    const curPlan = op ? Engine.currentPlan(s, op) : null;
    const fm = Engine.fanMoodMeta(s);
    const fanFeed = Array.isArray(s.fanFeed) ? s.fanFeed : [];
    const totalFacLv = (Object.keys(Engine.facilityRules) as FacilityId[]).reduce(
      (sum, k) => sum + Engine.facilityLevel(s, k),
      0,
    );
    const rankPct = s.rank
      ? clamp(Math.round(((21 - s.rank) / Math.max(1, 21 - s.board.target_max_rank)) * 100), 10, 100)
      : 35;
    const planCard = `
      <div class="card" style="display:flex;flex-direction:column;gap:9px;">
        <div class="between">
          <strong style="color:var(--navy);">长期蓝图与考核进度</strong>
          <span class="tag emerald">${curPlan ? `三年计划：${esc(curPlan.status)}` : "稳健推进"}</span>
        </div>
        <div class="sh-meter">
          <div class="sh-meter-hd"><span>联赛排名（目标 ${esc(shortGoal(s.board.goal_label))}）</span><strong class="mono">${s.rank ? `第 ${s.rank} 名` : "待开赛"}</strong></div>
          <div class="bar-track"><div class="bar-fill" style="width:${rankPct}%;"></div></div>
        </div>
        <div class="sh-meter">
          <div class="sh-meter-hd"><span>俱乐部四大基建总等级</span><strong class="mono">${totalFacLv} / 12</strong></div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round((totalFacLv / 12) * 100)}%;"></div></div>
        </div>
        <div class="sh-meter">
          <div class="sh-meter-hd"><span>青训中心等级</span><strong class="mono">Lv.${s.world.level} / 5</strong></div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round((s.world.level / 5) * 100)}%;"></div></div>
        </div>
        ${!s.scenario ? `<button type="button" class="mini-btn block" data-act="open-desk" data-page="ops">进入办公室拟定三年计划 / 查看收购提案</button>` : ""}
      </div>`;

    const fanCard = `
      <div class="card" style="display:flex;flex-direction:column;gap:6px;">
        <div class="between">
          <div>
            <div class="small muted">看台风向与社区氛围</div>
            <strong style="color:var(--navy);">${esc(fm.label)}</strong>
          </div>
          <span class="tag ${fm.tagCls}">${esc(fm.label)}</span>
        </div>
        <div class="small muted">${esc(fm.tip)}</div>
        ${
          fanFeed.length
            ? `<details class="ui-fold" style="margin-top:4px;">
                <summary><span class="fold-left"><span>近期球迷热评</span><span class="tag">${fanFeed.length} 条</span></span></summary>
                <div class="fold-body" style="display:flex;flex-direction:column;gap:5px;">
                  ${fanFeed
                    .slice(0, 5)
                    .map(
                      (f) => `<div style="font-size:12px;border-bottom:1px dashed var(--line);padding-bottom:4px;">
                        <strong>${esc(f.handle)}</strong> <span class="tag">${esc(f.tag)}</span>
                        <div class="muted" style="margin-top:2px;">${esc(f.text)}</div>
                      </div>`,
                    )
                    .join("")}
                </div>
              </details>`
            : ""
        }
      </div>`;

    const ov = Engine.perkTreeOverview(s);
    const perkFold = `
      <details class="card ui-fold" ${ov.points > 0 ? "open" : ""}>
        <summary><span class="fold-left">${icon("sparkle", "ico-sm")} <span>总监经营流派天赋树</span><span class="tag ${ov.points > 0 ? "amber" : "emerald"} mono">${ov.points > 0 ? `可点 ${ov.points} 点` : `已选 ${ov.owned.length}`}</span></span></summary>
        <div class="fold-body">
          <div class="perk-tree-grid">
            ${ov.branches
              .map(
                (br) => `<div class="perk-branch tone-${br.color}">
                  <div class="perk-branch-hd"><strong>${esc(br.name)}</strong><span>${esc(br.tagline)}</span></div>
                  ${br.tiers
                    .map(
                      (t) => `<div class="perk-tier-row">
                        <span class="perk-tier-tag mono">T${t.tier}</span>
                        <div class="perk-pair">
                          ${t.items
                            .map(
                              (pk) => `<button type="button" class="perk-node ${pk.unlocked ? "unlocked" : pk.canUnlock ? "avail" : "locked"}" ${pk.canUnlock ? "" : "disabled"} data-act="perk-unlock" data-id="${pk.id}" title="${esc(pk.desc)}">
                                <strong>${pk.unlocked ? "✓ " : ""}${esc(pk.name)}</strong>
                                <span>${esc(pk.short)}</span>
                              </button>`,
                            )
                            .join("")}
                        </div>
                      </div>`,
                    )
                    .join("")}
                </div>`,
              )
              .join("")}
          </div>
        </div>
      </details>`;

    const identityTags = Engine.clubIdentityTags(s);
    const milestones = Engine.clubMilestonesProgress(s);
    const phFit = Engine.evaluateCoachPhilosophyFit(s);
    const identityCard = `
      <div class="card royal-top" style="display:flex;flex-direction:column;gap:8px;">
        <div class="between">
          <strong style="color:var(--navy);">俱乐部经营风格与哲学</strong>
          <span class="tag ${phFit.aligned ? "emerald" : "amber"}">${esc(phFit.philosophy.name)} · ${esc(phFit.statusLabel)}</span>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap;">
          ${identityTags.map((t) => `<span class="tag ${t.tone}" title="${esc(t.desc)}">${esc(t.label)}</span>`).join("")}
        </div>
        <div class="small muted">${esc(phFit.tensionNote)}</div>
        <details class="ui-fold">
          <summary><span class="fold-left"><span>长线经营里程碑</span><span class="tag emerald mono">${milestones.filter((m) => m.done).length}/${milestones.length}</span></span></summary>
          <div class="fold-body" style="display:flex;flex-direction:column;gap:5px;">
            ${milestones
              .map(
                (m) => `<div class="kv-row"><span>${m.done ? "✓ " : ""}${esc(m.label)}</span><strong class="mono" style="color:${m.done ? "var(--emerald)" : "var(--muted)"};">${esc(m.text)}</strong></div>`,
              )
              .join("")}
          </div>
        </details>
      </div>`;

    body = `${identityCard}${planCard}${fanCard}${perkFold}`;
  }

  return switcher + body;
}

/* ============================================================
 * 新 Tab 4：青训与球探（青训营 | 球探）— 长期造血引擎
 * ============================================================ */
function renderAcademyTab(s) {
  const sub = App.academySub || "camp";
  const switcher = `
    <div class="seg-wrap">
      <div class="seg">
        <button type="button" class="seg-btn ${sub === "camp" ? "active" : ""}" data-act="academy-sub" data-sub="camp">青训营</button>
        <button type="button" class="seg-btn ${sub === "scout" ? "active" : ""}" data-act="academy-sub" data-sub="scout">球探${(s.director?.reports?.length || 0) ? ` (${s.director.reports.length})` : ""}</button>
      </div>
    </div>`;

  let body = "";
  if (sub === "camp") {
    const roi = Engine.youthRoiReport(s);
    const roiCard = `
      <div class="card">
        <div class="between">
          <div>
            <div class="small muted">青训造血概览（ROI 账本）</div>
            <div class="ov-hero-rank mono" style="color:${roi.netProfitM >= 0 ? "var(--emerald)" : "var(--navy)"};">${fmtEurSigned(roi.netProfitM)}</div>
          </div>
          <span class="tag emerald mono">青训 Lv.${roi.facilityLevel}/5</span>
        </div>
        <div class="ov-kpis mono" style="grid-template-columns:1fr 1fr 1fr;">
          <div class="kpi-cell"><span>投入估算</span><strong>€${roi.investedM}M</strong></div>
          <div class="kpi-cell"><span>出售产出</span><strong>€${roi.revenueM}M</strong></div>
          <div class="kpi-cell"><span>提拔 / 外租</span><strong>${roi.promotedCount} / ${roi.loanedCount}</strong></div>
        </div>
        <div class="small muted" style="margin-top:6px;">
          培养路径分布：留队跟练 ${roi.pathCounts.stay} · 外租练级 ${roi.pathCounts.loan} · 适时套现 ${roi.pathCounts.cashout}
        </div>
      </div>`;

    body = `${roiCard}${academyPanel(s)}`;
  } else {
    body = `${seniorPanel(s, "ap")}${youthExploreCard(s)}`;
  }

  return switcher + body;
}

/* ============================================================
 * 新 Tab 5：更多（分组列表菜单 + 低频关系/治理/榜单/设置子页）
 * ============================================================ */
function renderMoreTab(s) {
  const sub = App.moreSub || "";
  if (!sub) {
    const fc = seasonCashForecast(s);
    const coachRel = s.coach ? Math.round(s.coach.relation) : "—";
    const crisis = isClubCrisis(s);
    const chev = icon("chevronRight", "ico-sm");
    return `
      <div class="ov-sec-head"><span class="ov-sec-title">赛况与财务</span></div>
      <div class="menu-group">
        <button type="button" class="menu-item" data-act="more-sub" data-sub="standings">
          <span class="menu-left">${icon("trophy", "ico-sm")}<span>联赛积分榜</span></span>
          <span class="menu-right mono">${esc(s.league)} · ${s.rank ? `第${s.rank}名` : "待开赛"} ${chev}</span>
        </button>
        <button type="button" class="menu-item" data-act="more-sub" data-sub="finance">
          <span class="menu-left">${icon("chart", "ico-sm")}<span>年度收支与财报公式</span></span>
          <span class="menu-right mono">${fmtEurSigned(fc.projected)} ${chev}</span>
        </button>
      </div>

      <div class="ov-sec-head"><span class="ov-sec-title">关系与董事会</span></div>
      <div class="menu-group">
        <button type="button" class="menu-item" data-act="more-sub" data-sub="board">
          <span class="menu-left">${icon("shield", "ico-sm")}<span>董事会与主帅关系</span>${crisis ? `<span class="tag rose">关注</span>` : ""}</span>
          <span class="menu-right mono">信任 ${Math.round(s.trust)} · 关系 ${coachRel} ${chev}</span>
        </button>
        <button type="button" class="menu-item" data-act="more-sub" data-sub="network">
          <span class="menu-left">${icon("globe", "ico-sm")}<span>经纪外交与媒体智囊</span></span>
          <span class="menu-right">外联工具 ${chev}</span>
        </button>
      </div>

      <div class="ov-sec-head"><span class="ov-sec-title">荣耀与设置</span></div>
      <div class="menu-group">
        ${
          !s.scenario
            ? `<button type="button" class="menu-item" data-act="open-desk" data-page="home">
                <span class="menu-left">${icon("briefcase", "ico-sm")}<span>总监办公室 · 历史馆与求职</span></span>
                <span class="menu-right">16 联赛 ${chev}</span>
              </button>`
            : ""
        }
        <button type="button" class="menu-item" data-act="more-sub" data-sub="settings">
          <span class="menu-left">${icon("settings", "ico-sm")}<span>存档管理与系统设置</span></span>
          <span class="menu-right">离线/AI ${chev}</span>
        </button>
      </div>`;
  }

  const titleMap: Record<string, string> = {
    standings: "联赛积分榜",
    finance: "年度收支与财报公式",
    board: "董事会与主帅关系",
    network: "经纪外交与媒体智囊",
    settings: "存档管理与系统设置",
  };
  const backBar = `
    <div class="more-back-bar">
      <button type="button" class="mini-btn" data-act="more-sub" data-sub="">${icon("chevronLeft", "ico-sm")} 返回更多</button>
      <strong>${esc(titleMap[sub] || "详情")}</strong>
    </div>`;

  if (sub === "standings") {
    const players = App.leaderPage;
    const tabs = `<div class="leader-filters">
      <button class="mini-btn ${players ? "" : "pri"}" data-act="leader-page" data-page="">联赛积分榜</button>
      <button class="mini-btn ${players ? "pri" : ""}" data-act="leader-page" data-page="history:leaders">球员榜</button>
    </div>`;
    return backBar + tabs + (players ? renderPlayerBoard(s, players) : renderFinanceTab(s, "table"));
  }
  if (sub === "finance") return backBar + renderFinanceTab(s, "fin");
  if (sub === "settings") return backBar + renderFinanceTab(s, "settings");
  if (sub === "network") {
    const netSub = App.clubSub === "media" ? "media" : "network";
    const netSeg = `
      <div class="seg-wrap" style="top:0;margin-top:0;">
        <div class="seg">
          <button type="button" class="seg-btn ${netSub === "network" ? "active" : ""}" data-act="club-sub" data-sub="network">经纪与外交</button>
          <button type="button" class="seg-btn ${netSub === "media" ? "active" : ""}" data-act="club-sub" data-sub="media">媒体与智囊</button>
        </div>
      </div>`;
    return backBar + netSeg + renderClubTab(s, netSub);
  }

  // board: 默认展示清爽的「关系与履历」，原权谋面板收纳在「治理与换帅」第二段
  const bSub = App.boardSub || "relations";
  const bSeg = `
    <div class="seg-wrap" style="top:0;margin-top:0;">
      <div class="seg">
        <button type="button" class="seg-btn ${bSub === "relations" ? "active" : ""}" data-act="board-sub" data-sub="relations">关系与履历</button>
        <button type="button" class="seg-btn ${bSub === "governance" ? "active" : ""}" data-act="board-sub" data-sub="governance">治理与换帅${isClubCrisis(s) ? " · !" : ""}</button>
      </div>
    </div>`;
  if (bSub === "governance") {
    return backBar + bSeg + renderStaffTab(s);
  }

  const coachRel = s.coach ? Math.round(s.coach.relation) : 0;
  const selPid =
    App.talkPlayerId && Engine.findPlayer(s, App.talkPlayerId)
      ? App.talkPlayerId
      : s.squad[0]?.player_id || "";
  const pDis =
    s.ap < 1 || !selPid || !!s.apUsesThisRound?.talk_player || s.gameOver || s.round === 12;
  const relCard = `
    <div class="card" style="display:flex;flex-direction:column;gap:8px;">
      <div class="between"><strong style="color:var(--navy);">核心关系温度</strong><span class="tag emerald">稳健经营态</span></div>
      <div class="sh-meter">
        <div class="sh-meter-hd"><span>董事会信任</span><strong class="mono">${Math.round(s.trust)}</strong></div>
        <div class="bar-track"><div class="bar-fill ${s.trust < 45 ? "bad" : ""}" style="width:${clamp(s.trust, 2, 100)}%;"></div></div>
      </div>
      ${
        s.coach
          ? `<div class="sh-meter">
              <div class="sh-meter-hd"><span>主帅关系 · ${esc(s.coach.name)}（${esc(s.coach.tactic)}）</span><strong class="mono">${coachRel}</strong></div>
              <div class="bar-track"><div class="bar-fill ${coachRel < 45 ? "warn" : ""}" style="width:${clamp(coachRel, 2, 100)}%;"></div></div>
            </div>`
          : `<div class="between"><span>当前帅位空缺</span><button class="mini-btn pri" data-act="open-modal" data-modal="hire">任命新帅</button></div>`
      }
      <div class="sh-meter">
        <div class="sh-meter-hd"><span>更衣室稳定</span><strong class="mono">${Math.round(s.lockerRoom)}</strong></div>
        <div class="bar-track"><div class="bar-fill ${s.lockerRoom < 45 ? "warn" : ""}" style="width:${clamp(s.lockerRoom, 2, 100)}%;"></div></div>
      </div>
      ${
        s.coach
          ? `<div class="btn-row" style="margin-top:2px;">
              <button class="mini-btn pri" ${s.ap < 1 || s.apUsesThisRound?.talk_coach ? "disabled" : ""} data-act="ap-talk-coach" data-mode="soothe">沟通安抚主帅 · 1AP</button>
              ${!s.coach.isInterim && !s.coachExtendedThisSeason ? `<button class="mini-btn" ${Engine.usableCash(s) >= 3 ? "" : "disabled"} data-act="extend-coach">续约+2年 €3M</button>` : ""}
            </div>`
          : ""
      }
    </div>`;

  const talkCard = `
    <div class="card">
      <div class="card-kicker"><span>队内约谈与续约摸底（1 AP）</span><span class="tag royal">更衣室 / 压薪</span></div>
      <select class="ap-select" id="ap-player-select" data-picker-title="选择约谈球员">
        ${s.squad.map((p) => `<option value="${p.player_id}" ${p.player_id === selPid ? "selected" : ""}>${esc(p.name)}（${esc(p.position)} · 余${p.contract_years}年 · €${p.wage_k}K）</option>`).join("")}
      </select>
      <div class="grid-2">
        <button class="mini-btn pri" ${pDis ? "disabled" : ""} data-act="ap-talk-player" data-mode="morale">安抚更衣室 +6 · 1AP</button>
        <button class="mini-btn" ${pDis ? "disabled" : ""} data-act="ap-talk-player" data-mode="probe">试探续约 −8% · 1AP</button>
      </div>
    </div>`;

  return backBar + bSeg + relCard + talkCard + careerPanel(s);
}

// 积分榜和办公室共用同一个球员表格，路径区分各自的返回位置。
function renderPlayerBoard(s, page: string, inOffice = false) {
  const act = inOffice ? "office-page" : "leader-page";
  const button = (label: string, target: string, active = false) =>
    `<button type="button" class="mini-btn ${active ? "pri" : ""}" data-act="${act}" data-page="${esc(target)}">${esc(label)}</button>`;
  if (page.startsWith("history:profile:")) {
    const archive = playerArchive(s, page);
    return `<section class="card royal-top player-archive">
      <div class="card-kicker">球员档案 ${button("返回球员榜", archive.back)}</div>
      ${archive.lines.map(line => `<p class="card-desc">${esc(line)}</p>`).join("")}
    </section>`;
  }
  const board = playerBoard(s, page);
  const filters = board.options.map(group =>
    `<div class="leader-filters">${group.map(item => button(item.label, item.page, item.active)).join("")}</div>`,
  ).join("");
  const labels = { goals: "进球", assists: "助攻", combined: "球+助", clean: "零封", games: "球/助/零" };
  // 积分榜内的本队球员沿用现有详情抽屉，离队或其他俱乐部球员仍可查历史档案。
  const own = new Map(s.squad.map(p => [worldPersonKey(p), p.player_id] as const));
  const rows = board.rows.map(p => {
    const count = board.metric === "games" ? `${p.goals}/${p.assists}/${p.clean}` : p.value;
    const id = !inOffice && own.get(p.key);
    const action = id
      ? `data-act="open-player-sheet" data-id="${esc(id)}"`
      : `data-act="${act}" data-page="${esc(p.page)}"`;
    return `<tr class="${p.mine ? "me" : ""}" ${action}>
      <td>${p.rank}</td>
      <td><button type="button" class="leader-name">${esc(p.name)}</button></td>
      <td>${esc(p.club)}</td><td class="num">${p.games}</td>
      <td class="num"><strong>${count}</strong></td><td class="num">${p.rate}</td>
    </tr>`;
  }).join("");
  return `<div class="leader-stack">
    <section class="card royal-top">
      <div class="card-kicker">${esc(board.title)}<span>仅联赛 · 点击查看档案</span></div>
      ${filters}
      ${board.metric === "clean" ? '<small>仅统计门将，单季至少出场 3 场且达到已赛轮次的 40%（向下取整）。</small>' : ""}
    </section>
    <section class="card standings-card">
      <table class="standings-table player-table">
        <thead><tr><th>#</th><th>球员</th><th>球队</th><th class="num">场</th>
          <th class="num">${labels[board.metric]}</th><th class="num">${board.metric === "games" ? "场均造球" : "场均"}</th>
        </tr></thead>
        <tbody>${rows || '<tr><td colspan="6">暂无符合条件的联赛出场记录</td></tr>'}</tbody>
      </table>
    </section>
    ${board.more ? button("再显示 25 人", board.more) : ""}
  </div>`;
}

/* ============================================================
 * Screen 06：积分财报 & 设置（3 子 Tab：联赛积分榜 / 财报公式 / 生涯设置）
 * ============================================================ */
function renderFinanceTab(s, forcedSub?: string) {
  const sub = forcedSub || App.financeSub || "table";
  const switcher = forcedSub
    ? ""
    : `
    <div class="subtabs">
      <button class="subtab ${sub === "table" ? "active" : ""}" data-act="finance-sub" data-sub="table">联赛积分榜</button>
      <button class="subtab ${sub === "fin" ? "active" : ""}" data-act="finance-sub" data-sub="fin">财报公式</button>
      <button class="subtab ${sub === "settings" ? "active" : ""}" data-act="finance-sub" data-sub="settings">生涯设置</button>
    </div>`;

  let body = "";
  if (sub === "table") {
    const rawRows = Engine.standings(s);
    const preSeason = rawRows.every((r) => r.p === 0);
    const rows = preSeason
      ? rawRows
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"))
      : rawRows;
    const totalTeams = rows.length;
    const relStart = safeLeagueRank(totalTeams) + 1;
    const secondTier=isSecondTier(s.league);
    const topZoneMax = s.league === "英冠" ? 2 : secondTier ? totalTeams-safeLeagueRank(totalTeams) : s.league === "中超" ? 3 : EURO_PLACES[s.league];
    const secondZoneMax = s.league === "英冠" ? 6 : secondTier ? topZoneMax : topZoneMax + 2;
    const sackRank = s.board.sack_trigger_rank;
    const trs = rows
      .map((r) => {
        const zoneCls = preSeason
          ? ""
          : r.rank <= topZoneMax
            ? "ucl"
            : r.rank <= secondZoneMax
              ? "uel"
              : r.rank >= relStart
                ? "rel"
                : "";
        const sackDivider =
          !preSeason && r.rank === sackRank
            ? `
        <tr class="sack-line-row">
          <td colspan="5"><div class="sack-line-label">换帅警戒线（目标 ${esc(shortGoal(s.board.goal_label))} · 第 ${sackRank} 名触发）</div></td>
        </tr>`
            : "";
        const crestHtml = renderClubCrest(
          r.clubId || r.sourceUid,
          "xs",
          r.name,
        );
        return `${sackDivider}
        <tr class="${zoneCls} ${r.isPlayer ? "me" : ""}">
          <td class="mono">${preSeason ? "—" : r.rank}</td>
          <td><span class="standings-club-cell">${crestHtml}<span>${esc(r.isPlayer ? clubDisplayName(s.clubId, s.clubName) + "（你）" : r.name)}</span></span></td>
          <td class="num mono">${r.p}</td>
          <td class="num mono">${r.gd > 0 ? "+" + r.gd : r.gd}</td>
          <td class="num mono"><strong>${r.pts}</strong></td>
        </tr>`;
      })
      .join("");
    const topZoneLabel =
      secondTier
        ? `直升区(1–${topZoneMax})`
        : s.league === "中超"
          ? `亚冠区(1–${topZoneMax})`
          : `欧冠区(1–${topZoneMax})`;
    const secondZoneLabel =
      s.league === "英冠"
        ? `附加赛(${topZoneMax + 1}–${secondZoneMax})`
        : s.league === "中超"
          ? `亚冠二级(${topZoneMax + 1}–${secondZoneMax})`
          : `欧联竞争区(${topZoneMax + 1}–${secondZoneMax})`;
    const cupBar = [s.cupRun, s.domesticCupRun].filter(Boolean).map((run) => {
      if (run.qualified === false) return '<div class="card slim-strip">本季未获欧战资格</div>';
      const tags = run.nodes.map((n) => {
        const venue = n.venue === "neutral" ? "中立场" : n.venue === "home" ? "主" : "客";
        const detail = n.status === "bye" ? " · 轮空" : n.opponent ?
          ` · ${venue} vs ${esc(n.opponent)} ${esc(n.score)}` : "";
        const tone = n.status === "won" ? "emerald" : n.status === "lost" ? "rose" : "";
        return `<span class="tag ${tone}">T${n.round} ${esc(n.label)}${detail}</span>`;
      });
      return `<div class="card emerald-top">
        <div class="card-kicker"><span>${icon("trophy", "ico-sm")} ${esc(run.name)}${run.pot ? " · 第" + run.pot + "档" : ""}</span>
          <span>${run.won ? "夺冠" : run.eliminated ? "出局" : "在战"} · +€${run.earnedM}M</span></div>
        <div class="btn-row">${tags.join("")}</div>
      </div>`;
    }).join("");
    body = `
      <div class="standings-wrap">
        ${cupBar}
        ${preSeason ? `<div class="card royal-top"><p class="card-desc" style="margin:0;">联赛尚未开赛，开赛后显示积分排名与警戒线。</p></div>` : ""}
        ${s.pointsDeducted ? `<div class="card rose-top"><p class="card-desc" style="color:var(--rose);">FFP 违规累计扣分：−${s.pointsDeducted} 分</p></div>` : ""}
        <div class="card standings-card">
          <table class="standings-table">
            <thead><tr><th>#</th><th>俱乐部（${esc(s.league)}）</th><th class="num">赛</th><th class="num">净胜</th><th class="num">积分</th></tr></thead>
            <tbody>${trs}</tbody>
          </table>
          <div class="legend-bar">
            <span><i class="sw" style="background:#3a7a61;"></i>${topZoneLabel}</span>
            ${secondZoneMax>topZoneMax ? `<span><i class="sw" style="background:#4a7682;"></i>${secondZoneLabel}</span>`:""}
            <span><i class="sw-dash"></i>换帅警戒线</span>
            <span><i class="sw" style="background:#ab5a5a;"></i>${secondTier?"保级条款未达线":"降级区"}(${relStart}–${totalTeams})</span>
          </div>
        </div>
      </div>`;
  } else if (sub === "fin") {
    const pb = Engine.powerBreakdown(s);
    const benchSigned = `${pb.benchBonus >= 0 ? "+" : ""}${pb.benchBonus.toFixed(1)}`;
    const lineup = Engine.coachLineupPreview(s);
    const canSpon = Engine.canChangeSponsor(s);
    const sponsorVal = s.sponsor ? `€${s.sponsor.amount}M / 季` : "已到期";
    const ledger = (s.ledger || []).slice().reverse().slice(0, 10);

    const delOps = Engine.ensureDelegation(s).operations;
    const half = s.round <= 6 ? "H1" : "H2";
    const boardUsed = !!s.boardReportHalf?.[half];
    const boardDis = s.ap < 1 || boardUsed || s.gameOver || s.round === 12;
    body = `
      <div class="card ${delOps ? "emerald-top" : "amber-top"} slim-strip" style="margin-bottom:8px;">
        <span>设施与票价 · <strong>${delOps ? "CFO 自动托管" : "手动模式"}</strong></span>
        <span style="display:inline-flex;gap:5px;">
          ${!delOps ? `<button class="mini-btn pri" data-act="open-desk" data-page="ops">经营面板</button>` : ""}
          <button class="mini-btn" data-act="toggle-delegation" data-key="operations">${delOps ? "切手动" : "恢复托管"}</button>
        </span>
      </div>
      <div class="kv-grid mono">
        <div class="kv-box"><span>现金转会预算</span><strong>€${Engine.usableCash(s)}M</strong></div>
        <div class="kv-box"><span>FFP 余量</span><strong style="color:${s.ffpMargin < 0 ? "var(--rose)" : "var(--emerald)"};">${fmtEurSigned(s.ffpMargin)}</strong></div>
        <div class="kv-box"><span>胸前赞助</span><strong>${esc(sponsorVal)}</strong></div>
        <div class="kv-box"><span>当前总周薪</span><strong style="color:${Engine.wageRoom(s) < 0 ? "var(--rose)" : "var(--navy)"};">${fmtWage(Engine.totalWage(s))}</strong></div>
      </div>

      <div class="split-grid">
        <div class="stack-col">
          <div class="card royal-top">
            <div class="card-kicker"><span>董事会汇报要钱（1 AP · 每半程1次）</span><span class="tag royal">${half === "H1" ? "上半程" : "下半程"}</span></div>
            <div class="grid-2">
              <button class="mini-btn pri" ${boardDis ? "disabled" : ""} data-act="ap-board" data-id="cash">${boardUsed ? "本半程已用" : "申请预算 +€8~14M · 1AP"}</button>
              <button class="mini-btn" ${boardDis ? "disabled" : ""} data-act="ap-board" data-id="ffp">${boardUsed ? "本半程已用" : "申请 FFP +€8~15M · 1AP"}</button>
            </div>
          </div>

          <div class="card emerald-top">
            <div class="card-kicker"><span>战力构成 · ${esc(lineup.code)}</span><span class="tag emerald mono">${pb.power} 分</span></div>
            <div class="pulse-kpis mono">
              <div class="pulse-kpi"><span>首发均值</span><strong>${pb.base}</strong></div>
              <div class="pulse-kpi"><span>替补加成</span><strong>${benchSigned}</strong></div>
              <div class="pulse-kpi"><span>班底契合</span><strong>${lineup.rating}</strong></div>
              <div class="pulse-kpi"><span>主帅加成</span><strong>+${round1(pb.coachAbility * 0.85)}</strong></div>
            </div>
            <details class="ui-fold" style="margin-top:6px;">
              <summary><span class="fold-left"><span>查看透明战力公式</span><span class="tag">规则</span></span></summary>
              <div class="fold-body">
                <p class="card-desc mono" style="margin:0;color:var(--text);">
                  基准 ${round1(pb.basePower)} = 首发 + 替补 + 主帅能力 × 0.85。<br>
                  战术、士气、动量和备战共 ${round1(pb.softRate * 100)}%，比赛另计主场和战意，合计限 −10% 至 +8%。<br>
                  再扣体能与锐度 ${round1(pb.physical)} 分（最多 12%），位置修正最多扣 10 分，详见体检卡。
                </p>
              </div>
            </details>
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

          <div class="card rose-top">
            <div class="card-kicker"><span>下季待付分期与杠杆</span><span class="tag">${(s.payables || []).length} 笔</span></div>
            ${
              (s.payables || []).length
                ? (s.payables || [])
                    .map(
                      (p) =>
                        `<div class="kv-row"><span>${esc(p.label)}</span><strong class="mono" style="color:var(--rose);">−€${p.amount}M${p.ffpAmount > 0 ? ` / FFP −${p.ffpAmount}` : ""} (S${p.dueSeason})</strong></div>`,
                    )
                    .join("")
                : '<p class="card-desc">暂无待付转会分期或转播质押债务。</p>'
            }
          </div>
        </div>

        <div class="stack-col">
          ${(() => {
            if (s.scenario) return "";
            const op = Engine.clubOperations(s);
            const curTicket = currentTicketPreset(op);
            const curPlan = Engine.currentPlan(s, op);
            const facHtml = (Object.keys(Engine.facilityRules) as FacilityId[])
              .map((k) => {
                const rule = Engine.facilityRules[k];
                const lv = Engine.facilityLevel(s, k);
                const due = op.building?.[k];
                const cost = Engine.facilityCost(s, k);
                const blocked = cost == null ? "已满级" : Engine.operationsBlock(s, cost);
                return `<div class="ops-fac-item">
                  <div class="lev-head">
                    <strong>${esc(rule.title)}</strong>
                    <span class="tag royal mono">Lv.${lv}/3</span>
                  </div>
                  <div style="font-size:10px;color:var(--muted);">${esc(Engine.facilityEffect(k, lv))}</div>
                  ${
                    due
                      ? `<span class="tag amber" style="margin-top:3px;">施工中 · ${esc(Engine.operationDate(due))}</span>`
                      : `<button type="button" class="mini-btn ${!blocked ? "pri" : ""}" style="margin-top:4px;width:100%;font-size:10.5px;" ${blocked ? "disabled" : ""} data-act="ops-facility" data-key="${k}">${cost == null ? "已满级" : `扩建 €${cost}M`}</button>`
                  }
                </div>`;
              })
              .join("");
            const mktBtns = Engine.regionalMarkets
              .map((m, idx) => {
                const done = !!(op.campaigns?.[idx]?.fee);
                const dis = !!Engine.operationsBlock(s, m.cost) || done;
                return `<button type="button" class="mini-btn ${!dis ? "pri" : ""}" style="flex:1;font-size:10.5px;" ${dis ? "disabled" : ""} data-act="ops-market" data-index="${idx}">${done ? `${m.name}已推广` : `推广${m.name} €${m.cost}M`}</button>`;
              })
              .join("");
            return `<div class="card emerald-top">
              <div class="card-kicker" style="margin-bottom:6px;">
                <span>${icon("briefcase", "ico-sm")} 俱乐部建设与商业运营</span>
                <span class="tag emerald">${curPlan ? `三年计划：${esc(curPlan.status)}` : "日常直操"}</span>
              </div>
              <div class="ops-fac-grid">${facHtml}</div>
              <div style="margin-top:7px;padding-top:7px;border-top:1px dashed var(--line);display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                <span style="font-size:11px;font-weight:700;color:var(--navy);">主场票价</span>
                <div style="display:inline-flex;gap:4px;">
                  ${Engine.ticketOptions
                    .map(
                      (tk, i) => `<button type="button" class="mini-btn ${curTicket === i ? "pri" : ""}" style="padding:3px 8px;font-size:10.5px;" ${s.gameOver || s.audit ? "disabled" : ""} data-act="ops-ticket" data-index="${i}">${esc(tk.label)}</button>`,
                    )
                    .join("")}
                </div>
              </div>
              <div style="margin-top:6px;display:flex;gap:5px;flex-wrap:wrap;">
                ${mktBtns}
                <button type="button" class="mini-btn" style="font-size:10.5px;" data-act="office-page" data-page="ops">三年计划/详情</button>
              </div>
            </div>`;
          })()}

          <div class="card amber-top">
            <div class="card-kicker"><span>财政杠杆工具箱</span><span class="tag amber">绝境救急</span></div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${Engine.FINANCIAL_LEVERS.map((lv) => {
                const st = Engine.leverStatus(s, lv.id);
                const dis = st.used || !!s.gameOver || !!s.audit;
                return `
                  <div class="row-item sub" style="${st.used ? "opacity:0.65;" : ""}">
                    <div class="row-left">
                      <strong>${esc(lv.name)} <span class="tag emerald mono">+€${lv.cash}M / FFP +${lv.ffp}</span></strong>
                      <small>${esc(st.used ? st.reason : `${lv.limitLabel} · ${lv.costText}`)}</small>
                    </div>
                    <button class="mini-btn warn" ${dis ? "disabled" : ""} data-act="use-lever" data-id="${lv.id}">${st.used ? "已用" : "激活"}</button>
                  </div>`;
              }).join("")}
            </div>
          </div>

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
            ${broadcastSettings()}
            <div class="switch-row">
              <div>
                <div style="font-weight:700;color:var(--navy);">谈判显示精确底价（新手）</div>
                <div style="font-size:10.5px;color:var(--muted);">关闭时仅显示球探估算区间与模糊反馈</div>
              </div>
              <button class="sw-toggle ${App.pref.showExactPrice ? "on" : ""}" data-act="toggle-exact" aria-label="切换精确底价"></button>
            </div>
            <div class="switch-row">
              <div>
                <div style="font-weight:700;color:var(--navy);">事件烈度</div>
                <div style="font-size:10.5px;color:var(--muted);">${esc(curInt.desc)}</div>
              </div>
              <button class="mini-btn pri" data-act="cycle-intensity" title="点击循环切换：平稳经营 / 真实足坛 / 抓马宫斗">${esc(curInt.label)} ↻</button>
            </div>
            ${(() => {
              const del = Engine.ensureDelegation(s);
              return `
              <div class="switch-row">
                <div>
                  <div style="font-weight:700;color:var(--navy);">大名单注册 · 制服组自动托管</div>
                  <div style="font-size:10.5px;color:var(--muted);">默认开启（自动按最优名单合规报名，关闭可切回手动）</div>
                </div>
                <button class="sw-toggle ${del.roster ? "on" : ""}" data-act="toggle-delegation" data-key="roster" aria-label="切换大名单自动托管"></button>
              </div>
              <div class="switch-row">
                <div>
                  <div style="font-weight:700;color:var(--navy);">设施与票价运营 · CFO 自动托管</div>
                  <div style="font-size:10.5px;color:var(--muted);">默认开启（聚焦核心权谋转会，关闭可在办公室手动微调）</div>
                </div>
                <button class="sw-toggle ${del.operations ? "on" : ""}" data-act="toggle-delegation" data-key="operations" aria-label="切换设施票价自动托管"></button>
              </div>
              <div class="switch-row">
                <div>
                  <div style="font-weight:700;color:var(--navy);">常规伤病疗程 · 队医自动托管</div>
                  <div style="font-size:10.5px;color:var(--muted);">默认开启（常规伤病自动稳健康复，生死战打封闭仍由你拍板）</div>
                </div>
                <button class="sw-toggle ${del.medical ? "on" : ""}" data-act="toggle-delegation" data-key="medical" aria-label="切换伤病疗程自动托管"></button>
              </div>`;
            })()}
            ${settingsAI(cfg)}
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

