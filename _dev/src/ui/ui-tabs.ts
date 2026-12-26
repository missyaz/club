/* ============================================================
 * 足球总监模拟器 · 阵容转会、制服组与财务设置分页视图（自 ui.ts 拆出）
 * ============================================================ */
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
              ${s.league === "中超" && !isCslDomestic(p) ? '<span class="tag royal">外援</span>' : ""}
              ${badgeHtml}
              ${p.signedSeason === s.season && p.origin === "transfer" ? `<small>${Engine.signingReview(s, p).label} · ROI €${Engine.signingReview(s, p).profit}M · ${p.stats?.games || 0}场 ${p.stats?.goals || 0}球 ${p.stats?.assists || 0}助</small>` : ""}
              ${injured ? `<span class="tag rose">伤缺${p.injuredRounds}段</span>` : ""}
              ${rejected ? `<span class="tag rose">雪藏</span>` : ""}
              ${p.profile?.request ? '<span class="tag amber">' + esc(actionHints[p.profile.request]) + "</span>" : ""}
              ${probed ? `<span class="tag royal">压薪-8%</span>` : ""}
            </strong>
            <small>${Engine.faction(s, p)} · ${s.director.captain === p.player_id ? "队长" : `<button class="mini-btn" data-act="captain" data-id="${p.player_id}">任命队长</button>`}</small>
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
        const visible = Engine.scoutView(s, t);
        const showTrap = visible.known && range.isOverpriced;
        const showInjury = visible.known && t.hidden_injury_risk;
        const isWonderkid =
          visible.known &&
          t.age <= 22 &&
          Engine.prospectPotentialBasis(t) >= 82;
        const blacklisted = m.blacklistWindow === Engine.currentWindowKey(s);
        const available = Engine.isTargetAvailable(s, t.player_id);
        const disabled = !open || stage >= 3 || !available;

        let tagHtml = isWonderkid
          ? `<span class="tag emerald">高潜新星</span>`
          : fits
            ? `<span class="tag royal">契合即战力</span>`
            : `<span class="tag">${esc(t.desired_role)}</span>`;
        if (showTrap) tagHtml = `<span class="tag amber">估值分歧</span>`;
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
              : !available
                ? "不可谈"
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
            <small>${esc(visible.note)}</small>
            <small>${esc(t.position)} ${t.age}岁 · 能力 ${visible.ability} / 潜力 ${visible.potential} · €${ask}M</small>
            ${!visible.known && !m.gone && !m.signed ? inspectButton(t) : ""}
            <small class="mono" style="color:${range.isOverpriced ? "var(--rose)" : isWonderkid ? "var(--royal)" : "var(--muted)"};">
              ${range.isOverpriced ? `公允估值：€${range.fairLo}M–€${range.fairHi}M（严重溢价）` : `底价区间：€${range.lo}M–€${range.hi}M`} · 期薪 €${marketWage(s, t.desired_wage_k)}K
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
    const bosmanCard =
      s.round === 8 && Array.isArray(s.bosmanTargets) && s.bosmanTargets.length
        ? `<div class="card royal-top" style="margin-bottom:10px;">
            <div class="card-kicker"><span>T08 博斯曼免签暗战（零转会费 · 下季加盟）</span><span class="tag royal mono">AP ${s.ap}/${s.maxAp}</span></div>
            <div style="display:flex;flex-direction:column;gap:6px;margin-top:4px;">
              ${s.bosmanTargets
                .map(
                  (bt) => `
                <div class="row-item sub" style="${bt.signed ? "opacity:0.55;" : ""}">
                  <div class="row-left">
                    <strong>${esc(bt.name)} <span class="tag emerald">${esc(bt.position)} ${bt.age}岁</span></strong>
                    <small class="mono">能力 ${Engine.scoutView(s, bt).ability} / 潜 ${Engine.scoutView(s, bt).potential} · 周薪 €${bt.wage_k}K · 签字费 €${bt.signingBonusM}M · 下季 €0 转会费</small>
                    ${!bt.signed && !bt.lost && !Engine.scoutView(s, bt).known ? inspectButton({ player_id: bt.id }) : ""}
                    ${
                      bt.lost
                        ? "已被截胡"
                        : bt.signed
                          ? ""
                          : `<div class="grid-2">
                      <label>签字费 €M<input style="width:100%" type="number" min="0" step="0.1" data-bonus value="${bt.signingBonusM}"></label>
                      <label>周薪 €K<input style="width:100%" type="number" min="1" data-wage value="${bt.wage_k}"></label>
                      <select data-role><option>常规主力</option><option>绝对核心</option></select>
                    </div>`
                    }
                  </div>
                  <button class="mini-btn pri" ${!open || bt.lost || bt.signed || targetReserved(s, bt) || s.ap < 1 || stage >= 3 ? "disabled" : ""} data-act="sign-bosman" data-id="${bt.id}">${bt.signed ? "已锁定" : "1 AP 抢签"}</button>
                </div>`,
                )
                .join("")}
            </div>
          </div>`
        : Array.isArray(s.pendingBosman) && s.pendingBosman.length
          ? `<div class="card emerald-top" style="margin-bottom:10px;"><div class="card-kicker"><span>已锁定博斯曼免签</span><span class="tag emerald">${s.pendingBosman.length} 人待报到</span></div><p class="card-desc">${s.pendingBosman.map((b) => `${esc(b.name)}（${esc(b.position)} · 第${b.arrivalSeason}季报到）`).join("、")}</p></div>`
          : "";
    const pending = s.director.pendingBuyouts;
    const waiting = pending?.length
      ? `<section class="card amber-top">
      <strong>租借买断 · 待注册</strong>
      ${pending
        .map(
          ({ player, price }) =>
            `<p class="card-desc">${esc(player.name)} · €${price}M · ${esc(dealRestriction(s, price) || "待窗口开放并满足名额、预算及工资条件")}</p>`,
        )
        .join("")}
    </section>`
      : "";

    body = `${seniorPanel(s, "market")}${waiting}${bosmanCard}<div class="filter-strip">${posPills}</div>${stageNotice}${items ? `<div class="row-grid">${items}</div>` : '<div class="card" style="text-align:center;color:var(--muted);">该位置暂无目标，可尝试使用 AP 定向挖宝。</div>'}`;
  } else {
    // SubTab 3: 挂牌与租借（收到报价 + 外租练级池）
    let listingCard = "";
    if (s.listing) {
      const l = s.listing;
      listingCard = `
        <div class="card royal-top">
          <div class="card-kicker">
            <span>收到报价 · ${esc(l.playerName)}（身价 €${l.value}M）</span>
            <span class="tag amber">${l.offers.length} 份报价</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px;margin-top:5px;">
            ${l.pricing ? "<small>" + esc(l.pricing.reason + " · 转会意愿 " + l.pricing.will) + "</small>" : ""}
            ${
              l.refusal
                ? `<p>球员拒签，可换下家或协商。</p>
              <button class="mini-btn" data-act="exit" data-kind="salary">补薪 €3M</button>
              <button class="mini-btn" data-act="exit" data-kind="city">忠诚奖 €2M</button>
              <button class="mini-btn" data-act="exit" data-kind="pressure">下放施压</button>`
                : ""
            }
            ${l.offers
              .map(
                (o) => `
              <div class="row-item sub">
                <div class="row-left">
                  <strong>${esc(o.buyer)} <span class="tag emerald mono">€${o.total}M</span></strong>
                  <small>${esc(o.label)} · ${esc(formatOfferDesc(o))}</small>
                </div>
                <button class="mini-btn" data-act="sell-refuse" data-id="${o.id}">拒绝</button>
                <button class="mini-btn pri" data-act="sell-accept" data-id="${o.id}">接受</button>
              </div>`,
              )
              .join("")}
          </div>
          <div style="display:flex;gap:6px;margin-top:8px;">
            <button class="mini-btn warn" style="flex:1;" ${l.raised ? "disabled" : ""} data-act="sell-raise">
              ${l.raised ? "本轮已抬价" : `抬价 15%（财务 Lv.${s.staff.cfo.level} · 谈崩将锁定挂牌）`}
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
                const loan = lp.loan || {};
                const valGain = round1(
                  lp.market_value_m - (loan.valueAtLoan || lp.market_value_m),
                );
                const abGain = lp.ability - (loan.abilityAtLoan || lp.ability);
                const share = Math.round((loan.share ?? 0.5) * 100);
                return `
                <div class="row-item sub">
                  <div class="row-left">
                    <strong>${esc(lp.name)} <span class="tag royal">${esc(lp.position)} ${lp.age}岁</span></strong>
                    <small class="mono">外租${esc(loan.club || "卫星联赛")} · 承担${share}%周薪 · 出场 ${loan.appearances || 0}/${loan.target || 2} · 能力 ${lp.ability}${abGain > 0 ? ` (+${abGain})` : ""} · 身价 €${lp.market_value_m}M${valGain > 0 ? ` (+€${valGain}M)` : ""}</small>
                  </div>
                  <button class="mini-btn" data-act="recall-loan" data-id="${lp.player_id}">召回 €${loan.recallFee || 0}M</button>
                </div>`;
              })
              .join("")}
          </div>`
            : `<p class="card-desc">暂无外租球员。在转会窗期间，点击一线队中 25 岁以下或替补球员的「外租」即可送往卫星联赛练级（母队仍承担 50% 周薪）。</p>`
        }
      </div>`;

    body = `<div class="split-grid">${listingCard}${loanCard}</div>`;
  }

  const incomingCards = s.squad
    .filter((p) => p.incoming)
    .map(
      (p) => `
    <div class="card">${esc(p.name)} · ${Engine.incomingModes[p.incoming.mode]} · 出场 ${p.stats?.games || 0} 场
      ${p.incoming.mode === "option" ? `<button class="mini-btn" data-act="exercise" data-id="${p.player_id}">${p.incoming.exercise ? "取消" : "季末"}买断 €${p.incoming.price}M</button>` : ""}
    </div>`,
    )
    .join("");
  return switcher + incomingCards + body;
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
          <span style="font-size:10px;font-weight:500;opacity:0.84;margin-top:2px;">${esc(av.ok ? (item.kind === "media" || item.kind === "report" ? (av.chance >= 0.7 ? "把握较大" : av.chance >= 0.45 ? "胜负难料" : "风险较高") : item.kind === "fire" ? `违约金 €${c.release_clause_m || 0}M` : "€12M · 翻车免违约金") : av.reason)}</span>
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
          <button class="choice-btn" data-act="mole-dispose" data-choice="sideline">② 秘密架空雪藏<small>避免家丑外扬 · 信任 +2 · 该岗位暂降 1★</small></button>
          <button class="choice-btn" data-act="mole-dispose" data-choice="double_agent">③ 将计就计反间计<small>诱骗对手高价接盘 · 现金 +€8M · FFP +€5M · 信任 +2</small></button>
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

  return `
    <div class="staff-layout">
      <div class="staff-col">
        ${espionageCard}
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
    const rows = Engine.standings(s);
    const totalTeams = rows.length;
    const relStart = safeLeagueRank(totalTeams) + 1;
    const secondTier=isSecondTier(s.league);
    const topZoneMax = s.league === "英冠" ? 2 : secondTier ? totalTeams-safeLeagueRank(totalTeams) : s.league === "中超" ? 3 : 4;
    const secondZoneMax = s.league === "英冠" ? 6 : secondTier ? topZoneMax : topZoneMax + 2;
    const sackRank = s.board.sack_trigger_rank;
    const trs = rows
      .map((r) => {
        const zoneCls =
          r.rank <= topZoneMax
            ? "ucl"
            : r.rank <= secondZoneMax
              ? "uel"
              : r.rank >= relStart
                ? "rel"
                : "";
        const sackDivider =
          r.rank === sackRank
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
          <td class="mono">${r.rank}</td>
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

    body = `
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
              首发按 GK×1 / CB×2 / FB×2 / CM×3 / W×2 / ST×1 选人，缺席或客串按位置扣分；替补席前 5 人均值高于首发 -12 时提供最多 +3.0 深度加成${pb.gkMissing ? "。当前无正印门将可用！" : ""}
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
              <button class="mini-btn pri" data-act="cycle-intensity">${esc(curInt.label)}</button>
            </div>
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
