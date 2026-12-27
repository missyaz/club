/* ============================================================
 * 足球总监模拟器 · 阵容转会、制服组与财务设置分页视图（自 ui.ts 拆出）
 * ============================================================ */
/* ============================================================
 * Screen 03：阵容与转会（3 子 Tab：一线队名单 / 转会市场 / 挂牌与租借）
 * ============================================================ */
function renderSquadRadar(s) {
  const sel = Engine.selectBestXI(s);
  const form = sel.formation || Engine.formationSpec(s.coach);
  const pb = Engine.powerBreakdown(s);
  const fitPct = Math.round(Engine.tacticFit(s) * 100);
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
      return `<div class="pitch-slot is-miss" title="${esc(sl.label)}位空缺：阵中无具备${esc(sl.scoutPos || sl.label)}熟练度的可用球员">
        <div class="pitch-slot-top"><span class="pitch-slot-role">${esc(sl.label)}</span><span class="pitch-slot-ab">—</span></div>
        <div class="pitch-slot-name">空缺</div>
        <div class="pitch-slot-flags"><span class="pflag bad">缺人</span></div>
      </div>`;
    }
    const fits = s.coach ? Engine.fitsSystem(p, s.coach.tactic) : true;
    const isGuest = !sl.exact;
    const effAb =
      sl.effectiveAbility != null ? sl.effectiveAbility : p.ability;
    const drop = isGuest ? Math.max(0, p.ability - effAb) : 0;
    const flags = [];
    if (isGuest)
      flags.push(
        `<span class="pflag warn">客串·${esc(sl.profLabel || "")}${sl.proficiency || ""}</span>`,
      );
    else if (fits) flags.push(`<span class="pflag ok">契合</span>`);
    if (s.league === "中超" && !isCslDomestic(p))
      flags.push(`<span class="pflag royal">外援</span>`);
    if (p.age >= 32) flags.push(`<span class="pflag warn">${p.age}岁</span>`);
    else if (p.contract_years <= 1)
      flags.push(`<span class="pflag warn">合同年</span>`);
    const slotTip = isGuest
      ? `${p.name} · ${p.position} ${p.age}岁 · 客串${sl.label}（熟练度 ${sl.proficiency}/20 · 能力 ${p.ability} → ${effAb}，−${drop}）`
      : p.position !== sl.scoutPos
        ? `${p.name} · ${p.position} ${p.age}岁 · 自然兼任${sl.label}（熟练度 ${sl.proficiency}/20 · 能力 ${p.ability}）`
        : `${p.name} · ${p.position} ${p.age}岁 · 能力 ${p.ability}`;
    const abHtml =
      isGuest && drop > 0
        ? `${effAb}<span class="pitch-slot-drop">−${drop}</span>`
        : `${effAb}`;
    return `<div class="pitch-slot ${isGuest ? "is-oop" : ""}" title="${esc(slotTip)}">
      <div class="pitch-slot-top"><span class="pitch-slot-role">${esc(sl.label)}</span><span class="pitch-slot-ab">${abHtml}</span></div>
      <div class="pitch-slot-name">${esc(p.name)}</div>
      <div class="pitch-slot-flags">${flags.slice(0, 2).join("") || `<span class="pflag">${p.age}岁</span>`}</div>
    </div>`;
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
      "当前无具备门将熟练度的可用球员，门将位空缺（实战扣 6 分且拉低首发均值）",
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
          ? `${p.name}（${p.position}）以 ${sl.proficiency}/20 熟练度客串 ${sl.label}，能力 ${p.ability} → ${sl.effectiveAbility}（−${sl.abilityPenalty}），位置扣 1.5 分`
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

  // 更衣室 3 派系统计与队长规则外显
  const facCounts = { 主帅嫡系: 0, 青训实干派: 0, 高薪大牌派: 0 };
  for (const p of s.squad) {
    const f = Engine.faction(s, p);
    if (facCounts[f] != null) facCounts[f]++;
  }
  const totalSquad = Math.max(1, s.squad.length);
  const captain = Engine.findPlayer(s, s.director.captain);
  const capFac = captain ? Engine.faction(s, captain) : "未任命";

  const pitchRowsHtml = form.rows
    .map(
      (row) =>
        `<div class="pitch-line ${row.style}">${row.indices.map((idx) => renderSlot(idx)).join("")}</div>`,
    )
    .join("");

  return `<div class="radar-grid">
    <section class="card emerald-top">
      <div class="card-kicker">
        <span class="fold-left">
          <span>主帅现行首发 ${sel.xi.length < 11 ? `${sel.xi.length}/11` : "11"} 人</span>
          <span class="tag royal mono">${esc(form.code)}</span>
          ${sel.missingCount ? `<span class="tag rose">空缺 ${sel.missingCount}</span>` : ""}
        </span>
        <span class="fold-left">
          <span class="tag emerald mono">战力 ${pb.power}</span>
          <span class="tag ${fitPct >= 75 ? "royal" : "amber"} mono">适配 ${fitPct}%</span>
          ${s.league === "中超" ? `<span class="tag ${cslForeign >= 5 ? "amber" : "royal"} mono">外援 ${cslForeign}/5</span>` : ""}
        </span>
      </div>
      <div class="pitch-meta-bar">
        <span>${s.coach ? `主帅 <strong>${esc(s.coach.name)}</strong> · ${esc(s.coach.tactic)}` : "帅位空缺 · 默认阵型排布"}</span>
        <span class="mono">${esc(form.code)} · ${esc(form.name)}</span>
      </div>
      <div class="pitch-board">
        ${pitchRowsHtml}
      </div>
      ${
        gaps.length
          ? `<div class="gap-list">
              ${gaps
                .map(
                  (g) => `<div class="gap-row ${g.crit ? "is-crit" : ""}">
                    <div class="gap-row-info">
                      <strong>${esc(g.title)}</strong>
                      <small>${esc(g.sub)}</small>
                    </div>
                    <button class="mini-btn pri" data-act="scout-gap" data-pos="${esc(g.pos)}">派球探找${esc(g.pos)} →</button>
                  </div>`,
                )
                .join("")}
            </div>`
          : ""
      }
    </section>

    <section class="card violet-top">
      <div class="card-kicker">
        <span>更衣室 3 派系与队长袖标</span>
        <span class="tag violet">${captain ? "队长 · " + esc(captain.name) : "待任命队长"}</span>
      </div>
      <div class="faction-bar" aria-label="更衣室派系占比">
        <div class="faction-seg f-trustee" style="width:${(facCounts["主帅嫡系"] / totalSquad) * 100}%;" title="主帅嫡系 ${facCounts["主帅嫡系"]} 人"></div>
        <div class="faction-seg f-youth" style="width:${(facCounts["青训实干派"] / totalSquad) * 100}%;" title="青训实干派 ${facCounts["青训实干派"]} 人"></div>
        <div class="faction-seg f-foreign" style="width:${(facCounts["高薪大牌派"] / totalSquad) * 100}%;" title="高薪大牌派 ${facCounts["高薪大牌派"]} 人"></div>
      </div>
      <div class="faction-legend">
        <div class="faction-pill"><span><i class="faction-dot" style="background:var(--violet);"></i>主帅嫡系</span><strong class="mono">${facCounts["主帅嫡系"]} 人</strong></div>
        <div class="faction-pill"><span><i class="faction-dot" style="background:var(--emerald);"></i>青训实干</span><strong class="mono">${facCounts["青训实干派"]} 人</strong></div>
        <div class="faction-pill"><span><i class="faction-dot" style="background:var(--amber);"></i>高薪大牌</span><strong class="mono">${facCounts["高薪大牌派"]} 人</strong></div>
      </div>
      <p class="card-desc" style="margin:7px 0 0;">
        现任队长所属「<strong>${esc(capFac)}</strong>」：可安抚同派系并将同派系核心闹离队风险减半；跨派系撤换队长有 <strong>75%</strong> 概率触发更衣室兵变。
      </p>
      <p class="card-desc mono" style="margin:4px 0 0;color:var(--muted-light);">
        健康可用 ${sel.poolSize}/${s.squad.length} 人 · 替补深度 ${pb.benchBonus >= 0 ? "+" : ""}${pb.benchBonus.toFixed(1)} · 位置修正 ${pb.posPenalty >= 0 ? "+" : ""}${pb.posPenalty.toFixed(1)}
      </p>
    </section>
  </div>`;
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
  const squadAlertCount = s.squad.filter(
    (p) => p.exitRequest || p.payClaim || p.retirement,
  ).length;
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

  const switcher = `
    <div class="subtabs">
      <button class="subtab ${App.transferSub === "market" ? "active" : ""}" data-act="transfer-sub" data-sub="market">${open ? "政治提案与市场" : "转会市场"} (${allTargets.length})</button>
      <button class="subtab ${App.transferSub === "squad" ? "active" : ""}" data-act="transfer-sub" data-sub="squad">一线队名单 (${s.squad.length})${squadAlertCount ? ` · ${squadAlertCount}!` : ""}</button>
      <button class="subtab ${App.transferSub === "listed" ? "active" : ""}" data-act="transfer-sub" data-sub="listed">报价与租借${listedCount ? ` (${listedCount})` : ""}</button>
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
            <span><strong>${esc(req.status)}</strong>：${esc(reasons)}</span>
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

        return `
        <div class="row-item ${injured || rejected || p.careerStrike ? "danger-row" : ""}">
          <div class="row-left">
            <strong>
              ${esc(p.name)}
              <span class="tag ${regTag.cls}">${esc(regTag.label)}</span>
              ${badgeHtml}
              ${sameWindowNew ? `<span class="tag royal">本窗新援</span>` : ""}
              ${tStatus.status !== "normal" ? `<span class="tag ${stMeta.cls}">${esc(stMeta.label)}</span>` : ""}
              ${p.signedSeason === s.season && p.origin === "transfer" ? `<span class="tag ${Engine.signingReview(s, p).profit >= 0 ? "emerald" : "rose"}">${esc(Engine.signingReview(s, p).label)} · ROI €${Engine.signingReview(s, p).profit}M</span>` : ""}
              ${injured ? `<span class="tag rose">伤缺${p.injuredRounds}段</span>` : ""}
              ${rejected ? `<span class="tag rose">雪藏</span>` : ""}
              ${p.careerStrike ? `<span class="tag rose">罢训</span>` : ""}
              ${p.profile?.request ? '<span class="tag amber">' + esc(actionHints[p.profile.request]) + "</span>" : ""}
              ${probed ? `<span class="tag royal">压薪-8%</span>` : ""}
            </strong>
            <div class="attr-mini" style="align-items:center;">
              <span class="tag">${esc(Engine.faction(s, p))}</span>
              ${s.director.captain === p.player_id ? `<span class="tag violet">现任队长</span>` : `<button class="mini-btn" style="padding:2px 7px;font-size:10.5px;" data-act="captain" data-id="${p.player_id}">任命队长</button>`}
              ${!p.incoming ? `<button class="mini-btn" style="padding:2px 7px;font-size:10.5px;" data-act="cycle-status" data-id="${p.player_id}">状态:${esc(stMeta.label)}</button>` : ""}
              ${p.signedSeason === s.season && p.origin === "transfer" ? `<span class="mono">${p.stats?.games || 0}场 ${p.stats?.goals || 0}球 ${p.stats?.assists || 0}助</span>` : ""}
            </div>
            <small class="mono"><span class="nw">${esc(p.position)} ${p.age}岁</span> · <span class="nw">能力 ${p.ability} / 潜 ${potentialText}</span> · <span class="nw">周薪 €${p.wage_k}K</span> · <span class="nw">剩${p.contract_years}年</span></small>
            <small>身价 €${p.market_value_m}M · <span style="color:${fits ? "var(--emerald)" : "var(--amber)"};">${fits ? "契合战术" : "战术不合"}</span>${(() => {
              const sp = Engine.secondaryProficiencies(p);
              return sp.length
                ? ` · 兼任 ${sp
                    .slice(0, 3)
                    .map((x) => `${esc(x.pos)}${x.prof}`)
                    .join("/")}`
                : "";
            })()}${(p.traits || []).length ? " · " + esc(p.traits.slice(0, 2).join(" / ")) : ""}</small>
            ${alertStrip}
          </div>
          <div class="row-actions">
            <button class="mini-btn ${p.contract_years <= 2 ? "pri" : ""}" data-act="start-renew" data-id="${p.player_id}">续约</button>
            ${loanChk.ok ? `<button class="mini-btn" data-act="open-loan-modal" data-id="${p.player_id}">外租</button>` : ""}
            <button class="mini-btn ${sellBtnCls}" ${canSell ? "" : "disabled"} title="${canSell ? "配置推销策略、挂牌状态或协商解约" : lockedTrustee ? "阶段2主帅否决" : sameWindowNew ? "本转会窗刚加盟的新援不可二次出售，可点左侧「外租」" : saleBlocked ? "本窗抬价谈崩" : "不可出售"}" data-act="open-sell-modal" data-id="${p.player_id}">${sellLabel}</button>
          </div>
        </div>`;
      })
      .join("");
    body = `${renderSquadRadar(s)}<div class="row-grid">${squadItems}</div>`;
  } else if (App.transferSub === "market") {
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
        ? `<div class="card rose-top"><p class="card-desc" style="color:var(--rose);">主帅全面夺权中：自主买人审批权已被冻结，请先前往「制服组」反制！</p></div>`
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
          return `<div class="row-item" style="${blocked ? "opacity:0.75;" : ""}">
            <div class="row-left">
              <strong>
                ${esc(f.name)}
                <span class="tag emerald">自由身 €0</span>
                <span class="tag ${regTag.cls}">${esc(regTag.label)}</span>
                <span class="tag ${rMeta.tagCls}">${esc(rMeta.label)}</span>
                ${will.tier !== "willing" ? `<span class="tag ${will.tagCls}">${esc(will.label)}</span>` : ""}
              </strong>
              <small>${esc(f.position)} ${f.age}岁 · 能力 ${f.ability} / 潜 ${f.potential} · 期望周薪 €${marketWage(s, f.desired_wage_k)}K</small>
              <small>${esc(f.freeNote || f.marketReason)}${cmp?.incumbent ? ` · 对比同位 ${esc(cmp.incumbent.name)}(${cmp.incumbent.ability})` : ""}</small>
            </div>
            <div class="row-actions">
              <button class="mini-btn ${blocked ? "" : "pri"}" ${blocked ? "disabled" : ""} data-act="start-free-buy" data-id="${esc(f.freeId)}">${!will.allowed ? "婉拒" : "免签谈判"}</button>
            </div>
          </div>`;
        })
        .join("");
      shelfContent = `${bosmanCard}<div class="filter-strip">${posPills}</div>${freeHtml ? `<div class="row-grid">${freeHtml}</div>` : '<div class="card" style="text-align:center;color:var(--muted);">该位置暂无自由球员。</div>'}`;
    } else if (shelf === "search") {
      const ws = App.worldSearch;
      const leagues = [...new Set(Engine.worldClubList(s).map((c) => c.league))];
      const hits = Engine.searchWorldPlayers(s, {
        keyword: ws.keyword,
        league: ws.league,
        position: ws.position,
        contractYearOnly: ws.contractYearOnly,
        limit: 20,
      });
      shelfContent = `
        <div class="card royal-top" style="margin-bottom:10px;">
          <div class="card-kicker"><span>300 队全库直查与主动询价</span><span class="tag royal">0 AP · 实时在籍名单</span></div>
          <div class="fm-search-bar">
            <input type="search" id="world-player-search" class="text-input" placeholder="输入球员中/英文名、俱乐部名（如 姆巴佩 / Haaland / 皇马 / 申花）..." value="${esc(ws.keyword)}" autocomplete="off" />
            <div class="grid-2" style="margin-top:6px;">
              <select class="text-input" id="world-search-league" data-picker-title="筛选联赛">
                <option value="">全部 16 联赛</option>
                ${leagues.map((lg) => `<option value="${esc(lg)}" ${ws.league === lg ? "selected" : ""}>${esc(lg)}</option>`).join("")}
              </select>
              <select class="text-input" id="world-search-pos" data-picker-title="筛选位置">
                <option value="">全部位置</option>
                ${["前锋", "边锋", "中场", "后腰", "中卫", "边后卫", "门将"].map((ps) => `<option value="${ps}" ${ws.position === ps ? "selected" : ""}>${ps}</option>`).join("")}
              </select>
            </div>
            <div class="btn-row" style="margin-top:6px;">
              <button type="button" class="mini-btn ${ws.contractYearOnly ? "pri" : ""}" data-act="world-search-contract">${ws.contractYearOnly ? "✓ 仅合同剩1年" : "筛选合同年球员"}</button>
              <span style="font-size:11px;color:var(--muted);">命中 ${hits.length} 人（优先显示愿意加盟）</span>
            </div>
          </div>
        </div>
        ${
          hits.length
            ? `<div class="row-grid">${hits
                .map((h) => {
                  const p = h.player;
                  const rMeta = Engine.playerRenownMeta(p);
                  const regTag = Engine.registrationOriginTag(s, p);
                  const blocked =
                    !open || (!h.willing.allowed && !h.willing.loanOnly);
                  const winMoved = !!h.windowTransferred;
                  const buyBlocked = blocked || winMoved;
                  return `<div class="row-item" style="${blocked ? "opacity:0.75;" : ""}">
                    <div class="row-left">
                      <strong>
                        ${esc(p.name)}
                        <span class="tag">${esc(h.clubName)}</span>
                        <span class="tag ${regTag.cls}">${esc(regTag.label)}</span>
                        <span class="tag ${rMeta.tagCls}">${esc(rMeta.label)}</span>
                        ${winMoved ? `<span class="tag amber">本窗已转会</span>` : ""}
                        ${p.contract_years === 1 ? `<span class="tag amber">合同年</span>` : ""}
                      </strong>
                      <small class="mono">${esc(p.position)} ${p.age}岁 · 能力 ${s.director.fog ? Engine.scoutPreview(s, p).ability : p.ability} · 剩${p.contract_years}年 · 估价 €${h.askEst}M · 周薪 €${p.wage_k}K</small>
                      <small>${winMoved ? "本转会窗已完成永久转会（禁连线转会，符合条件仅可纯租借）" : esc(h.willing.label)} · ${esc(h.league)}</small>
                    </div>
                    <div class="row-actions">
                      ${!blocked && Engine.canLoanInTarget(p) ? `<button class="mini-btn ${winMoved ? "pri" : ""}" data-act="quick-loan" data-club="${esc(h.clubId)}" data-key="${esc(h.key)}">纯租借</button>` : ""}
                      <button class="mini-btn ${buyBlocked ? "" : "pri"}" ${buyBlocked ? "disabled" : ""} data-act="quick-approach" data-club="${esc(h.clubId)}" data-key="${esc(h.key)}">${!open ? "休窗" : winMoved ? "本窗已转会" : !h.willing.allowed && !h.willing.loanOnly ? "婉拒" : "立即询价"}</button>
                    </div>
                  </div>`;
                })
                .join("")}</div>`
            : `<div class="card" style="text-align:center;color:var(--muted);">输入球员名/球队名，或筛选联赛、位置与「合同剩 1 年」即可直接跨 300 队询价。</div>`
        }`;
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

          return `
        <div class="row-item ${rowCls}" style="${m.signed || m.gone ? "opacity:0.52;" : refused ? "opacity:0.78;" : ""}">
          <div class="row-left">
            <strong>
              ${esc(t.name)}
              ${inNegotiation ? `<span class="tag emerald">谈判中</span>` : ""}
              ${tagHtml}
              <span class="tag ${regTag.cls}">${esc(regTag.label)}</span>
              <span class="tag ${rMeta.tagCls}">${esc(rMeta.label)}</span>
              ${!m.signed && !m.gone && will.tier !== "willing" ? `<span class="tag ${will.tagCls}" title="${esc(will.reason)}">${esc(will.label)}</span>` : ""}
              ${tapDisc > 0 ? `<span class="tag emerald">造势/打包 −${Math.round(tapDisc * 100)}%</span>` : ""}
              ${showInjury ? `<span class="tag rose">旧伤隐患</span>` : ""}
              ${t.is_newgen ? `<span class="tag royal">新生代</span>` : ""}
            </strong>
            <small>${esc(t.source_club_name || "转会市场")}${t.contract_years ? ` · 剩${t.contract_years}年` : ""}${priceNote ? ` · ${esc(priceNote)}` : ""} · ${esc(refused ? will.reason : visible.note)}</small>
            <small>${esc(t.position)} ${t.age}岁 · 能力 ${visible.ability} / 潜力 ${visible.potential} · €${ask}M${(() => {
              const sp = Engine.secondaryProficiencies(t);
              return sp.length
                ? ` · 兼任 ${sp
                    .slice(0, 3)
                    .map((x) => `${esc(x.pos)}${x.prof}`)
                    .join("/")}`
                : "";
            })()}</small>
            ${cmp?.incumbent ? `<small style="color:var(--muted-light);">对比队内主力：${esc(cmp.incumbent.name)}（${cmp.incumbent.age}岁 · 能力 ${cmp.incumbent.ability} · €${cmp.incumbent.wage_k}K）</small>` : ""}
            ${!visible.known && !m.gone && !m.signed && !refused ? inspectButton(t) : ""}
            <small class="mono" style="color:${range.isOverpriced ? "var(--rose)" : isWonderkid ? "var(--royal)" : "var(--muted)"};">
              ${range.isOverpriced ? `公允估值：€${range.fairLo}M–€${range.fairHi}M（严重溢价）` : `全款底价区间：€${range.lo}M–€${range.hi}M`} · 期薪 €${marketWage(s, t.desired_wage_k)}K
            </small>
            <div style="margin-top:3px;display:flex;align-items:center;gap:6px;">
              <span style="font-size:10.5px;color:var(--muted-light);">耐心</span>${pipsHtml(m.clubPatience, t.club_patience)}
            </div>
          </div>
          <div class="row-actions">
            ${canTapUp ? `<button class="mini-btn warn" title="消耗 1 AP 给记者喂料促成球员逼宫，要价 −${tapPct}% 且放宽加盟意愿；代价是与卖方关系 −22 且存在违规私联黑料风险" data-act="media-tap-up" data-id="${esc(t.player_id)}">逼宫−${tapPct}% · 1 AP</button>` : ""}
            ${canBosman ? `<button class="mini-btn warn" data-act="approach-bosman" data-id="${esc(t.player_id)}">免签预签</button>` : ""}
            ${canLoanBtn ? `<button class="mini-btn ${shelf === "loan" ? "pri" : ""}" data-act="start-loan-buy" data-id="${t.player_id}">纯租借</button>` : ""}
            <button class="mini-btn ${btnCls}" ${disabled ? "disabled" : ""} ${refused ? `title="${esc(will.reason)}"` : ""} data-act="${will.loanOnly && !inNegotiation ? "start-loan-buy" : "start-buy"}" data-id="${t.player_id}">${btnText}</button>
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
        ? `<section class="card amber-top" style="margin-bottom:10px;">
            <div class="card-kicker">
              <span>${icon("briefcase", "ico-sm")} 政治化转会提案桌（本窗 5 份利益卷宗）</span>
              <span class="tag amber">${proposals.filter((x) => x.status === "open").length} 份待拍板</span>
            </div>
            <p class="card-desc" style="margin-bottom:4px;">每一笔引援与清洗都是政治站队：批准、暗查取证或驳回都会直接改写势力天平与筹码手牌。</p>
            <div class="proposal-grid">
              ${proposals
                .map((pr) => {
                  const canInv =
                    (pr.slot === "coach_pick" || pr.slot === "agent_bundle") &&
                    !pr.investigated &&
                    pr.status === "open" &&
                    s.ap >= 1;
                  return `<div class="proposal-card ${pr.status !== "open" ? "is-done" : ""}">
                    <div class="lev-head">
                      <strong style="font-size:12px;">${esc(pr.title)}</strong>
                      <span class="tag ${pr.slot === "coach_pick" ? "rose" : pr.slot === "owner_wish" ? "amber" : pr.slot === "scout_gem" ? "emerald" : pr.slot === "agent_bundle" ? "violet" : "royal"}">${esc(pr.badge)}</span>
                    </div>
                    <small style="color:var(--navy);font-weight:600;">${esc(pr.sponsorLabel)} · ${esc(pr.position)} ${pr.age}岁 · 能力 ${esc(pr.abilityHint)} · ${esc(pr.feeHint)}</small>
                    <p class="lev-summary">${esc(pr.status === "open" ? pr.pitch : pr.outcome || pr.pitch)}</p>
                    ${
                      pr.status === "open"
                        ? `<div style="font-size:10px;color:var(--muted-light);">✓ ${esc(pr.approveStakes)}<br/>✗ ${esc(pr.rejectStakes)}</div>
                           <div class="btn-row" style="margin-top:4px;">
                             <button class="mini-btn pri" data-act="proposal-act" data-id="${esc(pr.id)}" data-kind="approve">${pr.kind === "sell" ? "挂牌清洗" : "批准谈判"}</button>
                             ${pr.slot === "coach_pick" || pr.slot === "agent_bundle" ? `<button class="mini-btn warn" ${canInv ? "" : "disabled"} data-act="proposal-act" data-id="${esc(pr.id)}" data-kind="investigate">${pr.investigated ? "已暗查" : "暗查 1 AP"}</button>` : ""}
                             <button class="mini-btn" data-act="proposal-act" data-id="${esc(pr.id)}" data-kind="reject">${pr.kind === "sell" ? "公开力保" : "回绝提案"}</button>
                           </div>`
                        : `<span class="tag ${pr.status === "approved" ? "emerald" : ""}">${pr.status === "approved" ? "已推进" : "已表态回绝"}</span>`
                    }
                  </div>`;
                })
                .join("")}
            </div>
          </section>`
        : "";

    const v35Bar = open
      ? (() => {
          const wk = Engine.currentWindowKey(s);
          const fUsed = v35Tab.fakeBidWindowKey === wk ? v35Tab.fakeBidCount : 0;
          const tUsed = v35Tab.tapUpWindowKey === wk ? v35Tab.tapUpCount : 0;
          const infOn = Engine.hasActiveInformant(s);
          return `<div class="card royal-top" style="margin-bottom:8px;">
            <div class="card-kicker">
              <span>${icon("sparkle", "ico-sm")} 媒体情报战与烟雾弹</span>
              <span class="tag ${infOn ? "emerald" : "royal"}">${infOn ? `线人 ${esc(v35Tab.informantName)} 生效` : "未聘线人"} · 抬价 ${fUsed}/2 · 逼宫 ${tUsed}/2</span>
            </div>
            <p class="card-desc" style="margin-bottom:6px;">可对竞争对手放风抬价消耗其真实转会资金，或在下方目标卡片点「逼宫」喂料压价（卖方关系 −22）。</p>
            <div class="btn-row" style="margin-top:0;">
              ${!infOn ? `<button class="mini-btn pri" ${Engine.usableCash(s) < Engine.INFORMANT_SEASON_FEE || s.gameOver ? "disabled" : ""} data-act="hire-informant">聘请线人记者 · €${Engine.INFORMANT_SEASON_FEE}M</button>` : ""}
              <button class="mini-btn warn" ${s.ap < 1 || fUsed >= 2 || s.gameOver ? "disabled" : ""} data-act="fake-bid-rival">放风抬价坑死敌 · 1 AP (${fUsed}/2)</button>
            </div>
          </div>`;
        })()
      : "";

    const marketAgentsFold = open
      ? (() => {
          const infList = Engine.agencySquadInfluence(s);
          const agBlock =
            agencyContactBlock(s) ||
            (s.gameOver || s.round === 12 ? "本轮不能联系" : s.ap < 1 ? "AP 不足" : "");
          return `<details class="card violet-top ui-fold" data-fold="market-agents" style="margin-bottom:8px;">
            <summary><span class="fold-left">${icon("handshake", "ico-sm")} <span>超级经纪人寡头 · 王牌打包 75 折与关系</span><span class="tag violet">3 大掌门</span></span></summary>
            <div class="fold-body">
              <div class="agency-grid" style="margin-bottom:0;">
                ${infList
                  .map((inf) => {
                    const pkg = Engine.offerAgentPackage(s, inf.index);
                    return `<article class="agency-card ${inf.favor >= agencyPerkThreshold ? "unlocked" : ""}">
                      <div class="network-line">
                        <strong>${esc(inf.agency)} · ${esc(inf.boss)}</strong>
                        <span class="tag ${inf.favor >= agencyPerkThreshold ? "emerald" : "royal"}">好感 ${inf.favor} · 控队 ${inf.squadCount}人</span>
                      </div>
                      <small style="color:var(--muted);">${esc(inf.style)}${inf.highRisk ? " · ⚠ 逼宫隐患" : ""}</small>
                      <div class="btn-row" style="margin-top:4px;">
                        ${pkg && pkg.ok ? `<button type="button" class="mini-btn warn" data-act="agent-package" data-id="${inf.index}">预览打包 75折·${esc(pkg.starName)}</button>` : ""}
                        <button type="button" class="mini-btn pri" data-act="agency" data-id="${inf.index}" ${agBlock ? "disabled" : ""}>联系 · 1 AP</button>
                      </div>
                    </article>`;
                  })
                  .join("")}
              </div>
            </div>
          </details>`;
        })()
      : "";

    body = `${proposalDeck}${v35Bar}${marketAgentsFold}${seniorPanel(s, "market")}${waiting}<div class="filter-strip">${shelfPills}</div>${stageNotice}${shelfContent}`;
  } else {
    // SubTab 3: 报价与租借中心（经纪人施压 + AI 主动求购 + 卖人定向还价/竞价战 + 清洗清单 + 外租池 + 二转条款套现）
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
              canWar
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
            <button class="mini-btn" data-act="goto-tab" data-tab="staff">前往青训中心管理 →</button>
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
              : `<p class="card-desc" style="margin:0;">青年队暂无外租球员，可在「制服组 → 青训中心」外租培养。</p>`
          }
        </div>
        ${resaleCard}
      </div>`;

    body = `${pressureCard}${incomingQueueCard}<div class="split-grid">${listingCard}${loanCard}</div>`;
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
 * Screen 05：制服组更换 & 权斗（完整 5 岗 + 动态 staff.json 候选池）
 * ============================================================ */
function renderStaffTab(s) {
  const stg = Engine.stageMeta(s);
  const stgIdx = Engine.powerStage(s);
  const pwr = s.coach ? Math.round(s.coach.power) : 0;
  const activeRole = defaultStaffRole(s);

  let coachCard = "";
  const impeachChk = Engine.canStartImpeachHearing(s);
  const curHearing = Engine.activeHearing(s);
  if (s.coach) {
    const c = s.coach;
    const persona = Engine.coachPersonaOf(c);
    const rv = Engine.ensureRival(s);
    const heatCls = rv.heat >= 50 ? "rose" : rv.heat >= 25 ? "amber" : "emerald";
    const counters = [
      { kind: "media", label: "媒体放风 (-5M)", cls: "warn" },
      { kind: "report", label: "报告制衡", cls: "pri" },
      { kind: "bet", label: "战绩对赌陷阱", cls: "" },
      { kind: "fire", label: "违约金强炒", cls: "danger" },
    ]
      .map((item) => {
        const av = Engine.counterAvailability(s, item.kind);
        return `
        <button class="mini-btn ${av.ok ? item.cls : ""}" style="flex-direction:column;align-items:flex-start;padding:7px 9px;white-space:normal;text-align:left;" ${av.ok ? "" : "disabled"} data-act="counter" data-kind="${item.kind}">
          <span style="font-size:12px;">${item.label}</span>
          <span style="font-size:10px;font-weight:500;opacity:0.84;margin-top:2px;">${esc(av.ok ? (item.kind === "media" || item.kind === "report" ? (av.chance >= 0.7 ? "把握较大" : av.chance >= 0.45 ? "胜负难料" : "风险较高") : item.kind === "fire" ? `违约金 €${c.release_clause_m || 0}M` : "€12M · 翻车免违约金") : av.reason)}</span>
        </button>`;
      })
      .join("");

    const rivalDirtHtml = rv.dirt.length
      ? `<div class="lev-grid" style="margin-bottom:7px;">
          ${rv.dirt
            .map(
              (d) => `<div class="lev-card kind-debt">
                <div class="lev-head">
                  <strong>${esc(d.revealed ? d.title : `加密档案 · ${d.clueLabel}`)}</strong>
                  <span class="tag ${d.revealed ? "rose" : "amber"}">${d.revealed ? `威胁 ${d.strength}★` : "未侦查"}</span>
                </div>
                <p class="lev-summary">${esc(d.revealed ? `${d.summary}（听证会猛砸「${Engine.SEAT_META[d.seatTarget]?.name || "董事会"}」）` : `主帅暗中整理了你的「${d.clueLabel}」材料，听证会或将当庭反咬！`)}</p>
                <div class="btn-row" style="margin-top:2px;">
                  <button class="mini-btn warn" ${s.ap < 1 || Engine.usableCash(s) < 2 || s.gameOver ? "disabled" : ""} data-act="ap-cleanse-dirt" data-id="${esc(d.id)}">公关灭火销毁 · 1 AP €2M</button>
                </div>
              </div>`,
            )
            .join("")}
        </div>`
      : `<p class="card-desc" style="margin:4px 0 7px;">主帅目前尚未攒下你的实锤黑料（保持低警觉度、控好 FFP 与引援 ROI 可防其搜证）。</p>`;

    coachCard = `
      <div class="card rose-top">
        <div class="card-kicker">
          <span>双边权力对峙 · ${esc(c.name)}</span>
          <span style="display:inline-flex;gap:4px;align-items:center;">
            <span class="tag ${persona.tagCls}" title="${esc(persona.style)}">${esc(persona.name)}</span>
            <span class="tag ${stgIdx >= 2 ? "rose" : stgIdx === 1 ? "amber" : "emerald"}">${esc(stageLabelText(stgIdx))}</span>
          </span>
        </div>
        <div style="font-size:11.5px;color:var(--muted);margin-bottom:4px;">
          战术「${esc(c.tactic)}」 · 阵型 <b style="color:var(--royal);" class="mono">${esc(Engine.coachFormationCode(c))}</b> · 执教 <b style="color:var(--navy);" class="mono">${c.ability}</b> · 关系 <b style="color:var(--navy);" class="mono">${Math.round(c.relation)}</b> · 余 <b class="mono">${c.contract_years}年</b>
        </div>
        <p class="card-desc" style="margin:0 0 6px;font-size:11px;"><strong>政治打法</strong>：${esc(persona.style)} · <strong>克制点</strong>：${esc(persona.weakness)}</p>
        <div class="power-segs">
          <div class="power-seg ${pwr > 0 ? "s0" : ""}"></div>
          <div class="power-seg ${pwr >= 50 ? "s1" : ""}"></div>
          <div class="power-seg ${pwr >= 70 ? "s2" : ""}"></div>
          <div class="power-seg ${pwr >= 90 ? "s3" : ""}"></div>
          <div class="power-needle" style="left:${clamp(pwr, 2, 98)}%;"></div>
        </div>
        <div class="gauge-labels mono"><span>0 正常</span><span>50 施压</span><span>70 瓜分</span><span>90 夺权</span></div>

        <div class="heat-row">
          <span>主帅警觉度（Heat ≥45 将洗白你手里的把柄或先发制人）</span>
          <strong class="mono" style="color:var(--${heatCls});">${rv.heat} / 100</strong>
        </div>
        <div class="bar-track" style="margin-bottom:8px;"><div class="bar-fill" style="width:${rv.heat}%;background:var(--${heatCls});"></div></div>

        <div class="card-kicker" style="margin-top:2px;">
          <span>主帅手握的总监黑料（听证会当庭反咬）</span>
          <span class="tag ${rv.dirt.length ? "rose" : ""} mono">${rv.dirt.length} / ${Engine.COACH_DIRT_CAP}</span>
        </div>
        ${rivalDirtHtml}

        <div class="btn-row" style="margin-top:4px;margin-bottom:7px;">
          <button class="mini-btn" ${s.ap < 1 || s.apUsesThisRound?.scout_coach_dirt || s.gameOver ? "disabled" : ""} data-act="ap-scout-coach-dirt">侦查主帅底牌 · 1 AP</button>
          ${
            curHearing
              ? `<button class="mini-btn warn" style="flex:1;" data-act="open-hearing">回到 5 席董事会听证会</button>`
              : `<button class="mini-btn danger" style="flex:1;" ${impeachChk.ok ? "" : "disabled"} title="成功（≥4票或天平≥70）零违约金免职+8信任；失败信任−20、话语权+20、关系−35" data-act="start-impeach">${impeachChk.ok ? `主动弹劾主帅（1 AP · 失败信任 −20）` : esc(impeachChk.reason)}</button>`
          }
        </div>

        ${s.bet && s.bet.active ? `<span class="tag amber" style="margin-bottom:6px;">战绩对赌生效中（下赛段结算）</span>` : ""}
        ${s.backedCoach ? `<span class="tag amber" style="margin-bottom:6px;">死保主帅考察期中</span>` : ""}
        ${c.relation < 30 ? `<span class="tag rose" style="margin-bottom:6px;">关系 &lt; 30：正雪藏新援</span>` : ""}

        <details class="ui-fold" data-fold="legacy-counters">
          <summary><span class="fold-left"><span>常规应急反制与续约</span><span class="tag">放风 / 报告 / 对赌 / 强炒</span></span></summary>
          <div class="fold-body">
            <p class="card-desc" style="margin:0 0 6px;">${esc(stg.note)}</p>
            <div class="grid-2">${counters}</div>
            ${
              !c.isInterim && !s.coachExtendedThisSeason
                ? `<button class="mini-btn block" style="margin-top:7px;" ${Engine.usableCash(s) >= 3 ? "" : "disabled"} data-act="extend-coach">提前续约 2 年 (€3M · 关系 +12，话语权 −4)${Engine.usableCash(s) < 3 ? " · 预算不足" : ""}</button>`
                : ""
            }
          </div>
        </details>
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
            <span class="tag" title="内部印象（非精确值）">${esc(Engine.loyaltyImpression(s, k))}</span>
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
            <span class="tag ${c.is_newgen ? "emerald" : "royal"}">${c.is_newgen ? "新生代" : "真实自由身"}</span>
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

  const esp = s.espionage || {};
  const espionageCard = esp.caughtRole
    ? `<div class="card rose-top">
        <div class="card-kicker"><span>内部密件 · 内鬼已锁定</span><span class="tag rose">待处置</span></div>
        <p class="card-desc">假情报已证实「<strong>${esc(STAFF_META[esp.caughtRole].label)} · ${esc(s.staff[esp.caughtRole].name)}</strong>」走漏风声！选择处置方案（解锁「钓鱼大师」成就）：</p>
        <div class="choice-list">
          <button class="choice-btn" data-act="mole-dispose" data-choice="fire">① 公开开除杀鸡儆猴<small>免违约金 · 信任 +4 · 氛围 +3 · 话语权 −5 · 代理接任降 1★</small></button>
          <button class="choice-btn" data-act="mole-dispose" data-choice="sideline">② 秘密架空并留存铁证<small>避免家丑外扬 · 信任 +2 · 降 1★ · 获得【内鬼泄密铁证】筹码</small></button>
          <button class="choice-btn" data-act="mole-dispose" data-choice="double_agent">③ 将计就计反间计<small>诱骗对手高价接盘 · 现金 +€8M · FFP +€5M · 信任 +2</small></button>
          <button class="choice-btn leverage-choice" data-act="mole-dispose" data-choice="asset">④ 收编留作暗棋（权谋王牌）<small>保留原岗位星级 · 信任 +2 · 获得核弹级 3★【内鬼泄密铁证】把柄牌</small></button>
        </div>
      </div>`
    : esp.canary
      ? `<div class="card amber-top">
          <div class="card-kicker"><span>金丝雀钓鱼进行中</span><span class="tag amber">下回合收网</span></div>
          <p class="card-desc">已向「${esc(STAFF_META[esp.canary.roleA].label)}」投放「${esc(esp.canary.baitA)}」，向「${esc(STAFF_META[esp.canary.roleB].label)}」投放「${esc(esp.canary.baitB)}」，静待名记爆料锁定真内鬼。</p>
        </div>`
      : esp.leakActive
        ? `<div class="card amber-top">
            <div class="card-kicker"><span>内部密件 · 泄密线索</span><span class="tag amber">待排查</span></div>
            <p class="card-desc">${esc(esp.clueText)}。发动钓鱼将向两名嫌疑人投放不同假目标，下回合按见报内容锁定真内鬼。</p>
            <button class="mini-btn pri block" ${s.ap < 1 || s.round >= 11 || s.gameOver ? "disabled" : ""} data-act="canary-trap">发动金丝雀钓鱼（−1 AP）${s.ap < 1 ? " · AP不足" : s.round >= 11 ? " · 临近审计" : ""}</button>
          </div>`
        : "";

  const hrOpen = !!App.staffRoleKey;
  return `
    <div class="staff-layout">
      <div class="staff-col">
        ${coachCard}
        ${renderLeverageBox(s, false)}
        ${espionageCard}
      </div>
      <div class="staff-col">
        ${renderPowerOpsCard(s)}
        <details class="card navy-top ui-fold" data-fold="staff-hr" ${hrOpen ? "open" : ""}>
          <summary><span class="fold-left">${icon("staff", "ico-sm")} <span>制服组 5 大岗位与招聘人才库</span><span class="tag royal">按需展开</span></span></summary>
          <div class="fold-body" style="display:flex;flex-direction:column;gap:8px;">
            <div style="display:flex;flex-direction:column;gap:6px;">${staffRows}</div>
            <div id="staff-candidate-card" style="border-top:1px dashed var(--line);padding-top:8px;">
              <div class="card-kicker" style="margin-bottom:5px;">
                <strong style="color:var(--navy);font-size:12.5px;">招聘候选 · ${esc(roleMeta.label)}</strong>
                <span class="tag royal">职员人才库 · 每季刷新</span>
              </div>
              <div style="display:flex;flex-direction:column;gap:6px;">${candHtml}</div>
            </div>
          </div>
        </details>
        ${academyPanel(s)}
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
    const topZoneMax = s.league === "英冠" ? 2 : secondTier ? totalTeams-safeLeagueRank(totalTeams) : s.league === "中超" ? 3 : 4;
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
          : `欧联区(${topZoneMax + 1}–${secondZoneMax})`;
    body = `
      <div class="standings-wrap">
        ${preSeason ? `<div class="card royal-top"><p class="card-desc" style="margin:0;">联赛尚未开赛（当前按中文队名暂列；开赛后按积分排名并显示换帅警戒线与欧战/降级分区）。</p></div>` : ""}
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
  } else if (App.financeSub === "fin") {
    const pb = Engine.powerBreakdown(s);
    const benchSigned = `${pb.benchBonus >= 0 ? "+" : ""}${pb.benchBonus.toFixed(1)}`;
    const posSigned = `${pb.posPenalty >= 0 ? "+" : ""}${pb.posPenalty.toFixed(1)}`;
    const canSpon = Engine.canChangeSponsor(s);
    const sponsorVal = s.sponsor ? `€${s.sponsor.amount}M / 季` : "已到期";
    const ledger = (s.ledger || []).slice().reverse().slice(0, 10);

    const delOps = Engine.ensureDelegation(s).operations;
    body = `
      <div class="card ${delOps ? "emerald-top" : "amber-top"}" style="margin-bottom:10px;">
        <div class="card-kicker">
          <span>设施与票价运营 · ${delOps ? "CFO 自动托管中" : "总监手动模式"}</span>
          <button class="mini-btn" data-act="toggle-delegation" data-key="operations">${delOps ? "切回手动管理" : "恢复自动托管"}</button>
        </div>
        <p class="card-desc" style="margin:0;">${delOps ? "CFO 正按稳健标准票价维持日常运营，不擅自动用转会预算，让你专注核心权谋与交易。" : "手动运营模式已开启：可前往总监办公室管理球场/训练基地建设、票价与海外市场投资。"}</p>
        ${!delOps ? `<button class="mini-btn pri" style="margin-top:6px;" data-act="open-desk" data-page="ops">打开俱乐部建设与经营</button>` : ""}
      </div>
      <div class="kv-grid mono">
        <div class="kv-box"><span>现金转会预算</span><strong>€${Engine.usableCash(s)}M</strong></div>
        <div class="kv-box"><span>FFP 缓冲余量 · 球迷好感 ${s.director.fans ?? 60}</span><strong style="color:${s.ffpMargin < 0 ? "var(--rose)" : "var(--emerald)"};">${fmtEurSigned(s.ffpMargin)}</strong></div>
        <div class="kv-box"><span>胸前赞助合同</span><strong>${esc(sponsorVal)}</strong></div>
        <div class="kv-box"><span>当前总周薪</span><strong style="color:${Engine.wageRoom(s) < 0 ? "var(--rose)" : "var(--navy)"};">${fmtWage(Engine.totalWage(s))}</strong></div>
      </div>

      <div class="split-grid">
        <div class="stack-col">
          <div class="card emerald-top">
            <div class="card-kicker"><span>透明战力公式</span><span class="tag emerald mono">${pb.power} 分</span></div>
            <p class="card-desc mono" style="color:var(--text);">
              ${
                pb.noCoach
                  ? `无主帅： (首发均值 ${pb.base} + 替补深度 ${benchSigned}) × 0.82 + 位置 ${posSigned} ± 爆冷(−8~+8)`
                  : `(首发均值 ${pb.base} + 替补深度 ${benchSigned}) × (0.7 + 0.3 × 契合 ${pb.fit.toFixed(2)}) × (0.8 + 0.2 × 稳定 ${(pb.locker / 100).toFixed(2)}) + 主帅 ${pb.coachAbility} + 位置 ${posSigned} ± 爆冷(−8~+8)`
              }
            </p>
            <p class="card-desc" style="color:var(--muted-light);">
              当前按主帅 ${esc(Engine.formationSpec(s.coach).code)}（${esc(Engine.formationSpec(s.coach).name)}）阵型自动选人：仅具备位置熟练度（≥10）者方可客串并按熟练度折减能力，无人胜任时位置空缺；替补席前 5 人均值高于首发 −12 时提供最多 +3.0 深度加成${pb.gkMissing ? "。当前门将位空缺！" : ""}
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
