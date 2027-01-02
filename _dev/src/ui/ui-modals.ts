/* ============================================================
 * 足球总监模拟器 · 谈判、招商、聘帅、AI、存档导入导出与结局弹窗（自 ui.ts 拆出）
 * ============================================================ */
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
      <p class="card-desc">${medLv >= 2 ? "当前医疗主管具备旧伤排查能力，签约前若发现隐藏伤病可选择压价 30% 、改租、强签或取消。" : "升级或更换 2★ 以上医疗主管后，可在签字前查出隐藏旧伤并压价 30%。"}</p>
    </div>`;
}

function releasePreviewValue(s, neg) {
  const p = neg.mode === "buy" ? getTargetDef(s, neg.targetId) : findPlayer(s, neg.playerId);
  return calcMarketValue({ ...p, contract_years: neg.years });
}

function renderNegotiationModal(s) {
  const v = Engine.negotiationView(s);
  if (!v || v.broken) return "";
  const neg = v.neg,
    b = v.base;
  const isBuy = neg.mode === "buy";
  const showExact = !!App.pref.showExactPrice;
  const medLv = s.staff.medical.level;
  const wp = v.wageProjection || Engine.wageOverInfo(s);
  const wpWarn = wp.tier > 0;

  let body = "";
  const clause = (key, label) =>
    `<button class="choice-chip ${neg[key] ? "active" : ""}" data-act="clause" data-field="${key}">${label}</button>`;
  const isRelClause = !!v.isReleaseClause;
  const isFree = !!v.isFreeAgent;
  const inq = v.inquiry;
  const activeNegs = Engine.allActiveNegotiations(s);
  const switcherBar =
    activeNegs.length > 1
      ? `<div class="fm-neg-switcher">
          ${activeNegs
            .map(
              (item) =>
                `<button class="fm-neg-pill ${item.active ? "active" : ""}" data-act="neg-resume" data-key="${esc(item.key)}">
                  <span>${esc(item.name)}</span>
                  <small>${esc(item.stageLabel)}</small>
                </button>`,
            )
            .join("")}
        </div>`
      : "";
  const inquiryBanner =
    isBuy && inq
      ? `<div class="fm-inquiry-strip">
          <div class="fm-inq-tags">
            <span class="tag royal">${esc(inq.stance)}</span>
            ${neg.sellerTier ? `<span class="tag ${neg.sellerTier.tagCls || "royal"}" title="${esc(neg.sellerTier.reason || "")}">${esc(neg.sellerTier.label)}</span>` : ""}
            ${inq.compare?.regTag ? `<span class="tag ${inq.compare.regTag.cls}">${esc(inq.compare.regTag.label)}</span>` : ""}
            ${inq.contractYears != null ? `<span class="tag ${inq.contractYears === 1 ? "amber" : ""}">合同剩 ${inq.contractYears} 年</span>` : ""}
            ${inq.prefersCash ? `<span class="tag emerald">卖方缺钱 · 全款额外认可 +6%</span>` : ""}
          </div>
          <div class="fm-inq-meta">
            <span>经纪人摸底：周薪约 <b class="mono">€${inq.wageLo}K–€${inq.wageHi}K</b> · 期望「${esc(inq.desiredRole)}」</span>
            ${
              inq.compare?.incumbent
                ? `<span>对比队内最强同位：<b>${esc(inq.compare.incumbent.name)}</b>（${inq.compare.incumbent.age}岁 · 能力 ${inq.compare.incumbent.ability} · 周薪 €${inq.compare.incumbent.wage_k}K）</span>`
                : `<span>队内当前缺少正印${esc(b.position)}</span>`
            }
          </div>
        </div>`
      : "";
  const renderLoanPanel = (embedded = false) => {
    if (!isBuy || !v.canLoan) return "";
    const terms = Engine.loanTerms(s);
    const loanOnly = !!(neg.willingness?.loanOnly || neg.sameWindowLoanOnly);
    const { block, detail, change } = terms.wages;
    const tierBtns = Object.entries(Engine.incomingTiers)
      .map(([key, meta]: [string, any]) => {
        const disabled = key === "develop" && !terms.canDevelop;
        return `<button class="choice-chip ${terms.tier === key ? "active" : ""}" ${disabled ? "disabled" : ""} data-act="neg-loan-tier" data-tier="${key}" title="${esc(meta.desc)}">${esc(meta.label)}</button>`;
      })
      .join("");
    const modeBtns = Object.entries(Engine.incomingModes)
      .map(([key, label]) => {
        const modeDisabled =
          !!block ||
          (loanOnly && key !== "simple") ||
          (terms.tier === "develop" && key !== "simple");
        const subDesc =
          key === "simple"
            ? `租借至本季末 · 租借费 €${terms.fee}M · 周薪 €${terms.wage}K · 无强制买断义务`
            : key === "option"
              ? `租借费 €${terms.fee}M · 季末可自主选择是否 €${terms.price}M 买断`
              : key === "required"
                ? `租借费 €${terms.fee}M · 季末强制 €${terms.price}M 买断（先租后买省当季预算）`
                : key === "games"
                  ? `租借费 €${terms.fee}M · 本季出场满 15 场触发 €${terms.price}M 买断`
                  : `租借费 €${terms.fee}M · 球队保级成功触发 €${terms.price}M 买断`;
        return `<button class="choice-btn ${key === "simple" && !modeDisabled ? "fm-loan-pure" : ""}" data-act="incoming" data-mode="${key}"${modeDisabled ? " disabled" : ""}>
          <span>${key === "simple" ? "★ 确认纯租借（免买断压力）" : `确认${label}`}</span>
          <small>${esc(subDesc)}</small>
        </button>`;
      })
      .join("");
    const inner = `
      <div class="slider-row" style="margin-bottom:8px;">
        <label><span>第一步：选择租借薪资与租费档位</span><span class="tag royal mono">租费 €${terms.fee}M · 周薪 €${terms.wage}K</span></label>
        <div class="role-grid" style="grid-template-columns:repeat(3,1fr);">${tierBtns}</div>
      </div>
      <p class="card-desc" style="margin:0 0 6px;"><strong>${esc(terms.tierLabel)}</strong>：${esc(terms.tierDesc)} · 买断基准价 €${terms.price}M。${neg.sameWindowLoanOnly ? "（该球员本转会窗已完成转会，同窗仅允许纯租借，禁止买断）" : loanOnly ? "（声望落差较大，该新星目前仅接受纯租借练级）" : ""}</p>
      <p class="card-desc" style="margin:0 0 8px;color:${block ? "var(--rose)" : "var(--muted)"};">全队周薪增加 €${change}K${block || detail ? " · " + esc(block || detail) : ""}</p>
      <div class="choice-list" style="margin-top:0;">${modeBtns}</div>`;
    if (embedded) {
      return `<details class="ui-fold" open><summary><span class="fold-left"><span>改为租借 · 规避旧伤风险</span><span class="tag royal mono">租借费 €${terms.fee}M</span></span></summary><div class="fold-body">${inner}</div></details>`;
    }
    return `<div class="card royal-top fm-loan-panel">
      <div class="card-kicker">
        <strong style="color:var(--navy);font-size:12.5px;">租借引进方案（支持纯租借 / 先租后买）</strong>
        <span class="tag emerald mono">可用 €${v.usable}M</span>
      </div>
      ${inner}
      <div style="display:flex;gap:7px;margin-top:10px;">
        <button class="mini-btn" style="flex:1;" data-act="neg-suspend">挂起稍后谈</button>
        <button class="mini-btn danger" style="flex:1;" data-act="neg-cancel">放弃谈判</button>
      </div>
    </div>`;
  };
  const rentals = () => renderLoanPanel(true);
  if (neg.field === "club") {
    const rg = v.reserveRange;
    const span = Math.max(1, rg.scaleMax - rg.scaleMin);
    const bandLeft = clamp(((rg.lo - rg.scaleMin) / span) * 100, 2, 92);
    const bandWidth = clamp(((rg.hi - rg.lo) / span) * 100, 6, 96 - bandLeft);
    const markerLeft = clamp(((v.clubValue - rg.scaleMin) / span) * 100, 2, 98);
    const maxFee =
      v.maxFixedFee || Math.max(160, Math.ceil(v.askingFee * 1.65));
    const lowBidRisk = v.clubValue < rg.lo * 0.82;
    const tDef = Engine.getTargetDef(s, neg.targetId);
    const loanPreviewTerms = v.canLoan ? Engine.loanTerms(s) : null;
    const regPreview = registrationPreview(s, neg);
    const dealModeTabs = v.canLoan
      ? `<div class="fm-deal-tabs">
          <button type="button" class="fm-deal-tab ${v.dealTab === "buy" ? "active" : ""}" data-act="neg-deal-tab" data-tab="buy">永久转会${neg.sameWindowLoanOnly ? "（本窗禁连线）" : neg.willingness?.loanOnly ? "（暂不接受）" : ""}</button>
          <button type="button" class="fm-deal-tab ${v.dealTab === "loan" ? "active" : ""}" data-act="neg-deal-tab" data-tab="loan">租借引进 · 纯租借 €${loanPreviewTerms.fee}M</button>
        </div>`
      : "";
    const counterCard = neg.clubCounter
      ? `<div class="fm-counter-box">
          <div class="fm-counter-head">
            <strong>对方体育总监还价方案</strong>
            <span class="tag amber">一键采纳必过</span>
          </div>
          <p>${esc(neg.clubCounter.summary)}</p>
          <button class="mini-btn pri block" data-act="neg-accept-counter">采纳对方还价并进入个人条款</button>
        </div>`
      : "";
    const instTag =
      v.installmentYears > 0
        ? `${v.installmentYears}年分期 · 多付 €${v.installmentExtra}M`
        : "全款最低价";
    const instSummary =
      v.installmentYears > 0
        ? `首付 €${v.downPayment}M · 余款 €${v.deferredTotal}M 分 ${v.installmentYears} 年付清（比全款 €${v.fullCashPrice}M 多付 €${v.installmentExtra}M）`
        : `一次付清 €${v.fullCashPrice}M，免分期利息${v.installmentFactor > 1 ? " · 卖方缺钱额外认可 +6%" : ""}`;

    body = `
        ${regPreview ? `<div class="fm-reg-note">${esc(regPreview)}</div>` : ""}
        ${dealModeTabs}
      ${v.canLoan ? `<div style="${v.dealTab === "loan" ? "" : "display:none;"}">${renderLoanPanel(false)}</div>` : ""}
      <div style="${v.dealTab === "loan" && v.canLoan ? "display:none;" : ""}">
      <div class="card royal-top">
        <div class="card-kicker">
          <strong style="color:var(--navy);font-size:12.5px;">阶段一：俱乐部转会费谈判</strong>
          <div style="display:flex;align-items:center;gap:5px;"><span>耐心</span>${pipsHtml(neg.clubPatience, 3)}</div>
        </div>
        ${(() => {
          const mood = Engine.negotiationMood(s);
          return mood
            ? `<div class="neg-mood-strip tone-${mood.cls}">
                <span class="neg-mood-face" data-live="negMoodFace">${mood.face}</span>
                <div class="neg-mood-body">
                  <div class="neg-mood-top">
                    <strong data-live="negMoodLabel">${esc(mood.label)}</strong>
                    <span class="neg-mood-bar"><i data-live="negMoodBar" style="width:${mood.pct}%;"></i></span>
                  </div>
                  <small data-live="negMoodHint">${esc(mood.hint)}</small>
                </div>
              </div>`
            : "";
        })()}
        <div class="neg-presets">
          <button type="button" class="neg-preset-btn" data-act="neg-preset" data-preset="probe" title="全款压至区间下沿 + 浮动与二转">极限试探</button>
          <button type="button" class="neg-preset-btn pri" data-act="neg-preset" data-preset="fair" title="直击卖方心理区间中上沿，高通过率">公允速签</button>
          <button type="button" class="neg-preset-btn" ${isRelClause ? "disabled" : ""} data-act="neg-preset" data-preset="installment" title="2 年分期大幅减轻当季现款压力">分期腾现款</button>
        </div>
        <div class="feedback-box">${esc(neg.lastQuote)}</div>
        ${counterCard}
        ${neg.pricing ? `<p class="card-desc" style="margin:-2px 0 6px;">${esc(neg.pricing.reason + " · 薪资诉求 " + neg.pricing.wage + " · 转会意愿 " + neg.pricing.will)}</p>` : ""}
        <div class="clause-bar">
          ${clause("games", "附加：出场 25 场 +€4M")}
          ${clause("title", "附加：联赛夺冠 +€6M")}
        </div>
        <div class="range-box">
          <div class="range-head">
            <span>对方全款底价区间（球探${rg.scoutLv}★估算）</span>
            <span class="mono">€${rg.lo}M – €${rg.hi}M${showExact ? `（底线€${v.askingFee}M）` : ""}</span>
          </div>
          ${rg.isOverpriced ? `<div style="font-size:10.5px;color:var(--rose);font-weight:700;margin-bottom:5px;">球探预警：公允估值仅 €${rg.fairLo}M–€${rg.fairHi}M，对方存在严重溢价！</div>` : ""}
          <div class="range-track">
            <div class="range-band ${rg.isOverpriced ? "overpriced" : ""}" style="left:${bandLeft}%;width:${bandWidth}%;"></div>
            <div class="range-marker" data-live-marker="clubVal" style="left:${markerLeft}%;"></div>
          </div>
          <div class="range-scale mono">
            <span>€${rg.scaleMin}M</span>
            <span data-live="clubVal" style="color:${v.clubValue >= rg.lo ? "var(--navy)" : "var(--royal)"};">卖方估值 €${v.clubValue}M</span>
            <span>€${rg.scaleMax}M</span>
          </div>
          <div class="fm-val-breakdown mono" data-live="clubValBreakdown">${v.extrasValue > 0 ? `现款等效 €${v.fixedCashEquiv}M + 附加条款/互换 €${v.extrasValue}M` : ""}</div>
        </div>

        <div class="slider-row">
          <label>
            <span>付款方式</span>
            <strong class="mono" data-live="installmentTag" style="font-size:11px;color:${v.installmentYears > 0 ? "var(--amber)" : "var(--emerald)"};">${instTag}</strong>
          </label>
          <div class="role-grid" style="grid-template-columns:repeat(3,1fr);">
            <button class="choice-chip fm-pay-chip ${(neg.installmentYears || 0) === 0 ? "active" : ""}" data-act="neg-installment" data-years="0">
              <small>全款 · 最低价</small>
              <strong class="mono" data-live="instBtn0">€${v.fullCashPrice}M</strong>
            </button>
            <button class="choice-chip fm-pay-chip ${(neg.installmentYears || 0) === 2 ? "active" : ""}" ${isRelClause ? "disabled" : ""} data-act="neg-installment" data-years="2">
              <small>2年分期 +8%</small>
              <strong class="mono" data-live="instBtn2">€${v.twoYearPrice}M</strong>
            </button>
            <button class="choice-chip fm-pay-chip ${(neg.installmentYears || 0) === 3 ? "active" : ""}" ${isRelClause ? "disabled" : ""} data-act="neg-installment" data-years="3">
              <small>3年分期 +16%</small>
              <strong class="mono" data-live="instBtn3">€${v.threeYearPrice}M</strong>
            </button>
          </div>
          <div class="fm-pay-sub mono" data-live="installmentInfo">${instSummary}</div>
        </div>

        <div class="slider-row">
          <label><span>固定转会费（含分期总价）</span><strong class="mono" data-live="fixedFee">€${neg.fixedFee}M</strong></label>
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

        <div class="slider-row">
          <label><span>球员互换折抵（按卖方需求）</span><strong class="mono" data-live="swapVal">${v.swapValue > 0 ? `+€${v.swapValue}M${v.swapFit ? `（${esc(v.swapFit.label)}）` : ""}` : "无"}</strong></label>
          <select class="ap-select" data-act="neg-swap" data-picker-title="选择球员互换折抵" style="margin:0;">
            <option value="">不加入互换球员（纯现金/条款）</option>
            ${(v.swapCandidates || [])
              .map((p) => {
                const fit = Engine.swapFitInfo(s, p, tDef);
                return `<option value="${p.player_id}" ${neg.swapPlayerId === p.player_id ? "selected" : ""} ${fit.allowed ? "" : "disabled"}>${esc(p.name)}（${esc(p.position)} · ${p.age}岁 · ${fit.allowed ? `折抵 €${fit.value}M · ${esc(fit.label)}` : esc(fit.label)}）</option>`;
              })
              .join("")}
          </select>
          ${isRelClause ? `<div style="font-size:10px;color:var(--rose);margin-top:3px;">违约金一口价：不支持分期与租借；浮动、二转与互换折抵均按 25% 权重计算。</div>` : ""}
          <div data-live="swapClawbackNote" style="font-size:10px;color:${v.swapClawback > 0 ? "var(--amber)" : "var(--muted)"};margin-top:3px;">${v.swapClawback > 0 ? `含原东家二转分成现付 −€${v.swapClawback}M` : ""}</div>
        </div>

        ${lowBidRisk && !neg.willingness?.loanOnly ? `<div data-live="lowBidWarn" style="font-size:10.5px;color:var(--amber);margin-top:6px;">⚠ 当前报价明显低于预估区间，提交可能扣除 2 点耐心。</div>` : `<div data-live="lowBidWarn" style="font-size:10.5px;color:var(--amber);margin-top:6px;"></div>`}
        <div data-live="stage1CashWarn" style="font-size:10.5px;color:var(--rose);font-weight:700;margin-top:4px;">${round1((v.downPayment || 0) + (v.swapClawback || 0)) > v.usable + 0.001 ? `⚠ 当前首付需 €${round1((v.downPayment || 0) + (v.swapClawback || 0))}M，已超可用预算 €${v.usable}M，请降价或改选分期。` : ""}</div>
        <div style="display:flex;gap:7px;margin-top:9px;">
          <button class="mini-btn" style="flex:0.85;" data-act="neg-suspend">挂起稍后谈</button>
          <button class="mini-btn danger" style="flex:0.65;" data-act="neg-cancel">放弃</button>
          <button class="mini-btn pri" style="flex:1.5;" ${neg.willingness?.loanOnly || neg.sameWindowLoanOnly ? "disabled" : ""} data-act="neg-submit-club">${neg.sameWindowLoanOnly ? "本窗禁二次转会（仅纯租借）" : neg.willingness?.loanOnly ? "仅接受纯租借" : "提交转会报价"}</button>
        </div>
      </div>
      ${renderMedicalPreviewCard(medLv)}
      </div>
      ${inquiryBanner}`;
  } else if (neg.field === "contract") {
    const isMaxRole = neg.role === ROLES[0];
    const rcTier = neg.releaseClauseTier || "standard";
    const contractCounterCard = neg.contractCounter
      ? `<div class="fm-counter-box">
          <div class="fm-counter-head">
            <strong>经纪人还价草案</strong>
            <span class="tag emerald">一键采纳必过</span>
          </div>
          <p>${esc(neg.contractCounter.summary)}</p>
          <button class="mini-btn pri block" data-act="neg-accept-counter">采纳经纪人还价并签约</button>
        </div>`
      : "";
    body = `
      ${isBuy ? `${registrationPreview(s, neg) ? `<div class="fm-reg-note">${esc(registrationPreview(s, neg))}</div>` : ""}${inquiryBanner}` : ""}
      <div class="card emerald-top">
        <div class="card-kicker">
          <strong style="color:var(--navy);font-size:12.5px;">${isBuy ? (isFree ? "自由身直签：个人条款谈判" : "阶段二：经纪人个人条款") : "队内续约个人条款"}</strong>
          <div style="display:flex;align-items:center;gap:5px;"><span>耐心</span>${pipsHtml(neg.agentPatience, 3)}</div>
        </div>
        ${(() => {
          const mood = Engine.negotiationMood(s);
          return mood
            ? `<div class="neg-mood-strip tone-${mood.cls}">
                <span class="neg-mood-face" data-live="negMoodFace">${mood.face}</span>
                <div class="neg-mood-body">
                  <div class="neg-mood-top">
                    <strong data-live="negMoodLabel">${esc(mood.label)}</strong>
                    <span class="neg-mood-bar"><i data-live="negMoodBar" style="width:${mood.pct}%;"></i></span>
                  </div>
                  <small data-live="negMoodHint">${esc(mood.hint)}</small>
                </div>
              </div>`
            : "";
        })()}
        <div class="neg-presets">
          <button type="button" class="neg-preset-btn" data-act="neg-preset" data-preset="wage_cap" title="用解约金换取更低周薪，严控工资帽">严控薪资帽</button>
          <button type="button" class="neg-preset-btn pri" data-act="neg-preset" data-preset="wage_fair" title="公允周薪无解约金，稳步落笔">诚意直签</button>
          <button type="button" class="neg-preset-btn" data-act="neg-preset" data-preset="wage_clause" title="提升队内定位锁定 5 年长约">核心长约</button>
        </div>
        ${isBuy && neg.willingness?.tier === "caution" ? `<div class="feedback-box" style="margin-bottom:8px;">声望观望提示：对方认为本队平台略低，个人索薪上浮；承诺「绝对核心」地位或加入「解约金条款」可有效缓和溢价。</div>` : ""}
        ${contractCounterCard}
        <p class="card-desc" data-live="wageBreakdown">${esc(wageBreakdown(s, neg).text)}</p>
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

        <div data-live="wageWarning" style="border:1px solid ${wpWarn ? "var(--rose)" : "var(--line)"};background:${wpWarn ? "rgba(225,29,72,0.06)" : "transparent"};border-radius:8px;padding:7px 9px;margin:6px 0 9px;font-size:10.5px;line-height:1.5;color:${wpWarn ? "var(--rose)" : "var(--muted)"};">
          <div><strong>签约后薪资帽检查</strong> · 总周薪 <strong class="mono" data-live="wageAfterTotal">€${wp.total}K</strong> / 薪资帽 €${wp.cap}K（<span data-live="wageAfterRatio">${(wp.cap > 0 ? (wp.total / wp.cap) * 100 : 0).toFixed(1)}%</span>）</div>
          <div data-live="wageMatch">${esc(v.wageMatch)}</div>
          <div data-live="wagePenalty">${esc(wp.label)}${wp.tier > 0 ? ` · 超帽 €${wp.over}K（年薪约 €${wp.overAnnual}M）` : ` · 余量 €${round1(wp.cap - wp.total)}K`}</div>
        </div>

        ${
          (() => {
            const pTarget = neg.mode === "buy" ? Engine.getTargetDef(s, neg.targetId) : Engine.findPlayer(s, neg.playerId);
            const anchor = Engine.wageStructureAnchorInfo(s, neg.wage);
            const willBreak =
              anchor.broken &&
              (neg.mode === "buy" || neg.wage > (Number(pTarget?.wage_k) || 0));
            const ageWarn = (Number(pTarget?.age) || 24) >= 29 && (neg.years || 3) >= 4;
            return `${willBreak ? `<div class="dir-result-bar tone-warn" style="margin:5px 0;">⚠ ${esc(anchor.warning)}</div>` : ""}${ageWarn ? `<div class="dir-result-bar tone-warn" style="margin:5px 0;">⚠ 高龄长约折旧警示：${pTarget.age} 岁签 ${neg.years} 年合同，后期能力下滑将极难脱手。</div>` : ""}`;
          })()
        }

        <div class="slider-row">
          <label><span>薪酬结构（3 档）</span><span class="tag">${esc((Engine.PAY_STRUCTURE_TIERS[neg.payStructure || "standard"] || Engine.PAY_STRUCTURE_TIERS.standard).label)}</span></label>
          <div style="font-size:10.5px;color:var(--muted);margin:-2px 0 5px;line-height:1.45;">${esc((Engine.PAY_STRUCTURE_TIERS[neg.payStructure || "standard"] || Engine.PAY_STRUCTURE_TIERS.standard).desc)}</div>
          <div class="role-grid" style="grid-template-columns:repeat(3,1fr);">
            ${Object.values(Engine.PAY_STRUCTURE_TIERS)
              .map(
                (pt: any) =>
                  `<button type="button" class="choice-chip ${(neg.payStructure || "standard") === pt.id ? "active" : ""}" data-act="neg-pay-structure" data-tier="${pt.id}">${esc(pt.label)}</button>`,
              )
              .join("")}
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
            <div style="font-size:10.5px;color:var(--muted);">设定对方可直接买断的解约金，换取周薪压降 4%–12%</div>
          </div>
          <button type="button" class="sw-toggle ${neg.releaseClause ? "on" : ""}" data-act="neg-toggle" data-field="releaseClause" aria-label="解约金条款"></button>
        </div>
        ${
          neg.releaseClause
            ? (() => {
                const value = releasePreviewValue(s, neg);
                const buttons = Object.entries(releaseTerms).map(([tier, rule]) => `
                  <button type="button" class="choice-chip ${rcTier === tier ? "active" : ""}"
                    data-act="neg-clause-tier" data-tier="${tier}">
                    <span data-live="release-${tier}">解约金 €${releaseAmount(value, tier)}M</span><br>
                    <small style="font-weight:500;opacity:.85;">${rule.label} · 薪−${rule.discount}%</small>
                  </button>`);
                return `<div class="role-grid" style="grid-template-columns:repeat(2,1fr);margin:4px 0 6px;">${buttons.join("")}</div>`;
              })()
            : ""
        }

        <div class="slider-row">
          <label><span>经纪人佣金 / 签字费</span><strong class="mono" data-live="commission">€${neg.commission}M</strong></label>
          <div class="stepper-row">
            <button class="step-btn" data-act="neg-step" data-field="commission" data-delta="-0.5">−</button>
            <input type="range" min="0" max="8" step="0.5" value="${neg.commission}" data-act="neg-range" data-field="commission" />
            <button class="step-btn" data-act="neg-step" data-field="commission" data-delta="0.5">+</button>
          </div>
        </div>

        ${isBuy ? `<div class="clause-bar">${clause("extend", "25 场续约一年")}${clause("reduction", "无缘欧冠降薪 20%")}${clause("raise", "签字费 €2M · 解约金 +50%")}</div>` : ""}
        <div class="feedback-box">${esc(neg.lastQuote)}</div>

        ${
          (() => {
            const pTarget = neg.mode === "buy" ? Engine.getTargetDef(s, neg.targetId) : Engine.findPlayer(s, neg.playerId);
            const anchor = Engine.wageStructureAnchorInfo(s, neg.wage);
            const willBreak =
              anchor.broken &&
              (neg.mode === "buy" || neg.wage > (Number(pTarget?.wage_k) || 0));
            const ffpDelta = isBuy ? round1((v.downPayment || 0) + (v.swapClawback || 0)) : 0;
            const capRatio = wp.cap > 0 ? ((wp.total / wp.cap) * 100).toFixed(1) : "0.0";
            return `<div class="card card-tight mono" style="margin-bottom:8px;font-size:11px;display:flex;flex-direction:column;gap:3px;">
              <div class="between">
                <span>签约前影响预览</span>
                <span class="tag ${willBreak ? "rose" : wp.tier > 0 ? "amber" : "emerald"}">${willBreak ? "⚠ 打破薪资梯度" : wp.tier > 0 ? "超帽风险" : "结构健康"}</span>
              </div>
              <div>现金 −<strong style="color:${v.usable >= v.totalCash ? "var(--navy)" : "var(--rose)"};" data-live="totalCash">€${v.totalCash}M</strong>（余 <strong data-live="usable">€${v.usable}M</strong>） · FFP <strong>${ffpDelta > 0 ? `−€${ffpDelta}M` : "€0M"}</strong> · 占帽 <strong data-live="wageAfterRatio">${capRatio}%</strong>${isBuy && v.deferredTotal > 0 ? ` · 分${v.installmentYears}年余€${v.deferredTotal}M` : ""}</div>
            </div>`;
          })()
        }

        <div style="display:flex;gap:7px;">
          <button class="mini-btn" style="flex:0.65;" data-act="neg-suspend">挂起</button>
          <button class="mini-btn danger" style="flex:0.45;" data-act="neg-cancel">放弃</button>
          <button class="cta-btn royal" style="flex:1.25;" data-act="neg-submit-contract">${isBuy ? "确认最终合同 · 完成签约" : "提交续约合同"}</button>
        </div>
      </div>

      ${isBuy && !isFree ? renderMedicalPreviewCard(medLv) : ""}`;
  } else if (neg.field === "last_call" && neg.lastCall) {
    const lc = neg.lastCall;
    body = `
      <div class="card rose-top">
        <div class="card-kicker"><span>竞价战白热化 · 反截胡窗口</span><span class="tag rose">Last Call</span></div>
        <div class="card-title">${icon("bolt")} ${esc(lc.rivalName)} 临门抬价截胡！</div>
        <p class="card-desc">${esc(neg.lastQuote)}</p>
        <div class="kv-row"><span>竞争对手条件</span><strong class="mono">€${lc.rivalFee}M · 周薪 €${lc.rivalWage}K · ${esc(lc.rivalRole)}</strong></div>
        <div class="kv-row"><span>我方当前报价</span><strong class="mono">€${neg.fixedFee}M · 周薪 €${neg.wage}K · ${esc(neg.role)}</strong></div>
        <div class="choice-list" style="margin-top:8px;">
          <button class="choice-btn" data-act="neg-last-call" data-choice="match">
            ① 提薪反截胡（周薪提至 €${lc.neededWage}K + 签字费 +€${lc.neededBonus}M · 绝对核心）
            <small>当场压过对手条件锁死签约（将重新校验现金与工资帽）</small>
          </button>
          <button class="choice-btn" data-act="neg-last-call" data-choice="hold">
            ② 坚持原条件不动摇
            <small>若对方综合分更高将被截胡，本队不扣款</small>
          </button>
          <button class="choice-btn" data-act="neg-last-call" data-choice="walk">
            ③ 冷静放弃，退出竞价
            <small>零损失退场，保留预算寻找替代人选</small>
          </button>
        </div>
      </div>`;
  } else if (neg.field === "medical") {
    const disc = round1(neg.fixedFee * 0.7);
    const discDown = Engine.buyDownPayment(neg, disc);
    body = `
      <div class="card rose-top">
        <div class="card-kicker"><span>体检突发旧伤警报</span><span class="tag rose">医疗 Lv.${medLv}</span></div>
        <div class="card-title">${icon("medical")} 发现隐藏旧伤隐患</div>
        <p class="card-desc">${esc(neg.lastQuote)}</p>
        <div class="choice-list">
          <button class="choice-btn" data-act="neg-med-discount">
            ① 借伤病压价 30% 赌一把（成交价 €${disc}M${discDown < disc ? ` · 首付 €${discDown}M` : ""}）
            <small>球员愿意接受进一步的医疗评估</small>
          </button>
          ${rentals()}
          <button class="choice-btn" data-act="force-medical">原价签约</button>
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

  // 竞争与施压展示实时状态，不从上次谈判对白推断，避免展示已无资格的报价。
  if (v.pressure)
    body =
      `<button class="choice-btn" data-act="neg-pressure" data-id="${esc(neg.targetId)}">
      跟进经纪人施压 · 原报价 €${v.pressure.fee}M
      <small>查看卖方是否同意重谈，不自动提交或扣款</small>
    </button>` + body;
  if (v.competition)
    body =
      `<div class="card amber-top">
      <strong>竞争报价</strong><p class="card-desc">${esc(v.competition)}</p>
    </div>` + body;
  const board =
    isBuy && s.deadlineBoard?.round === s.round ? s.deadlineBoard : null;
  const clockBanner = board
    ? `<div class="neg-dl-bar">
        <div class="neg-dl-top">
          <span class="dl-title" style="font-size:12px;">${icon("bolt", "ico-sm")} 截止日倒计时 <span class="tag emerald" style="margin-left:4px;">谈判中已自动暂停</span></span>
          <div class="dl-clock-group">
            <span class="dl-clock-pill ${board.paused ? "is-paused" : board.hoursLeft <= 1 ? "is-urgent" : ""}" data-deal-clock>${Math.ceil(board.hoursLeft * 60)} 分钟</span>
            <button type="button" class="mini-btn" data-act="pause-deals">${board.paused ? "继续" : "暂停"}</button>
          </div>
        </div>
        <p class="neg-dl-tip">打开谈判室期间不会自动读秒，可安心思考；仅确认修改条款/改租扣 30 分钟，体检扣 60 分钟。</p>
      </div>`
    : "";
  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("handshake")} 谈判室 · ${esc(b.name)} <span class="tag royal">${b.age}岁 · ${esc(b.position)}</span>${activeNegs.length > 1 ? `<span class="tag emerald">${activeNegs.length} 组并行</span>` : ""}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">可用预算 <strong class="mono" style="color:var(--navy);">€${v.usable}M</strong> · 薪资空间 <strong class="mono" style="color:${Engine.wageRoom(s) >= 0 ? "var(--emerald)" : "var(--rose)"};">${Engine.wageRoom(s) < 0 ? `−€${Math.abs(Engine.wageRoom(s))}` : `€${Engine.wageRoom(s)}`}K/周</strong></div>
      </div>
      <button class="icon-btn" data-act="neg-suspend" title="挂起并保留谈判进度" aria-label="挂起关闭">${icon("close")}</button>
    </div>
    ${switcherBar}
    <div class="modal-body scroll-thin">${clockBanner}${board?.paused ? '<div class="card amber-top"><p class="card-desc" style="margin:0;">截止日计时已暂停，点击上方「继续」后可调整报价或提交谈判。</p></div>' : body}</div>`;
}

/* ============================================================
 * Screen 07：关键节点弹窗（T1 招商 / T2 选帅 / 中途换帅）
 * ============================================================ */
function renderInlineSponsorCards(s, kicker) {
  const brandBonus =
    !!s.world &&
    s.world.contracts &&
    s.world.contracts.exclusiveBrand === s.season - 1;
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
      // 与 Engine.chooseSponsor 共用同一报价函数，避免预览与实际签约漂移。
      const total = Engine.sponsorDealTotal(s, t);
      // 只展示本次报价锁定的名次目标，历史合同仍按签约时的条款结算。
      const pitch = t.id === "balanced" && Engine.sponsorTargetRank(s) === 3
        ? t.pitch.replace("前四", "前三")
        : t.pitch;
      const up = round1(total * 0.55),
        tail = round1(total - up);
      return `
      <div class="card ${topMap[t.id]}">
        <div class="card-kicker">
          <span>${esc(kicker || "胸前赞助 3 选 1")}</span>
          <span class="tag ${t.id === "risky" ? "amber" : t.id === "safe" ? "emerald" : "royal"} mono">€${total}M / 季</span>
        </div>
        <div class="card-title">${esc(t.name)}</div>
        <p class="card-desc">${brandBonus ? `<strong style="color:var(--emerald)">上季品牌排他加成 +5%</strong> · ` : ""}首付 €${up}M + T09 尾款 €${tail}M。${esc(pitch)}</p>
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
      const preview = Engine.coachLineupPreview(s, c);
      return `
      <div class="card ${highAmb ? "rose-top" : "royal-top"}">
        <div class="card-kicker">
          <span>${esc(Engine.tacticalFamily(c.tactic))} · 夺权倾向 ${c.initial_power >= 55 ? "强" : c.initial_power >= 35 ? "中" : "弱"}</span>
          <span class="tag ${c.is_newgen ? "emerald" : "royal"} mono">年薪 €${c.asking_wage_m_year}M</span>
        </div>
        <div class="card-title">
          ${esc(c.name)}
          <span class="tag royal mono">${esc(preview.code)}</span>
          ${c.is_newgen ? '<span class="tag emerald">新生代少帅</span>' : ""}
        </div>
        <p class="card-desc">${esc(preview.label)}</p>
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
        <div class="card-kicker"><span>选帅规则</span><span class="tag emerald">教练人才库</span></div>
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
  const log = (s.chatLog || [])
    .filter((m) => m.role === App.aiPersona)
    .slice(-10);

  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("sparkle")} 总监办公室 · 智囊与面谈</div>
        <div style="font-size:10.5px;color:var(--royal);">${App.aiConfig.enabled && App.aiConfig.apiKey ? `已接入 LLM (${esc(App.aiConfig.model)})` : "纯离线角色引擎运行中"}</div>
      </div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body ai-chat-body">
      <details class="card royal-top">
        <summary class="card-kicker"><span>实时态势雷达</span><span class="tag royal">离线分析</span></summary>
        ${radar.alerts.map((a) => `<div style="font-size:11.5px;color:var(--rose);margin-bottom:3px;">• <strong>${esc(a.title)}</strong>：${esc(a.text)}</div>`).join("")}
        ${radar.tips.map((t) => `<div style="font-size:11.5px;color:var(--muted);margin-bottom:2px;">• ${esc(t)}</div>`).join("")}
        ${s.world.aiLastLog ? `<div class="card-desc">AI 导演动态 · T${s.world.aiLastLog.round} · ${esc(s.world.aiLastLog.skill)}
          · ${({ accepted: "已采用", rejected: "未采用", fallback: "本地接管" })[s.world.aiLastLog.status]} · ${esc(s.world.aiLastLog.reason)}</div>` : ""}
      </details>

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
              <div style="white-space:pre-line">${esc(m.text)}</div>
              ${m.note ? `<div style="font-size:10.5px;color:var(--amber);margin-top:3px;">${esc(m.note)}</div>` : ""}
            </div>`,
                )
                .join("")
            : `<div style="font-size:11.5px;color:var(--muted);text-align:center;padding:16px 8px;">点选下方快捷话术或直接输入，与 <strong>${esc(pObj.role)}</strong> 闭门面谈。</div>`
        }
      </div>

      <div id="chat-stream" role="status">${App.aiBusy ? "正在核对资料…" : ""}</div>
      ${App.aiBusy ? '<button class="mini-btn" data-act="cancel-ai">取消请求</button>' : ""}
      <div class="prompt-chips">
        ${pObj.prompts.map((pr, i) => `<button class="prompt-chip" ${App.aiBusy ? "disabled" : ""} data-act="ai-quick" data-topic="${advisorTopics[pObj.id][i]}" data-text="${esc(pr)}">${esc(pr)}</button>`).join("")}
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
        ${broadcastSettings()}
        <div class="switch-row">
          <div>
            <div style="font-weight:700;color:var(--navy);">谈判显示精确底价（新手）</div>
            <div style="font-size:10.5px;color:var(--muted);">关闭时仅显示球探估算区间与模糊反馈</div>
          </div>
          <button class="sw-toggle ${App.pref.showExactPrice ? "on" : ""}" data-act="toggle-exact" aria-label="切换精确底价"></button>
        </div>
        ${settingsAI(App.aiConfig)}
        <div class="switch-row">
          <div>
            <div style="font-weight:700;color:var(--navy);">事件烈度</div>
            <div style="font-size:10.5px;color:var(--muted);">${esc(curInt.desc)}</div>
          </div>
          <button class="mini-btn pri" data-act="cycle-intensity" title="点击循环切换：平稳经营 / 真实足坛 / 抓马宫斗">${esc(curInt.label)} ↻</button>
        </div>
      </div>
      <div class="card emerald-top">
        <div class="card-kicker"><span>存档管理</span><span class="tag emerald">FM27 JSON</span></div>
        <div style="display:flex;gap:6px;">
          <button class="mini-btn" style="flex:1;" data-act="open-modal" data-modal="saveio">导入 / 下载存档</button>
          <button class="mini-btn danger" style="flex:1;" data-act="reset-save" ${currentSave() ? "" : "disabled"}>删除当前存档</button>
        </div>
      </div>
    </div>`;
}

// 大厅也能备份上次进度，下载始终使用实际存档，避免把粘贴的内容当成备份。
function currentSave() {
  return App.state ?? GameStorage.load();
}

async function importSave(raw: string) {
  const error = document.getElementById("save-error");
  try {
    const data = JSON.parse(raw);
    const state = decodeBundle(data, careers.has(data.id || data.world?.id));

    if (
      currentSave() &&
      !window.confirm(
        "导入并切换至 " +
          state.clubName +
          " S" +
          state.season +
          "？同名存档将作为副本保留。",
      )
    )
      return;
    const previous = { ...App };
    // 导入先试渲染，落盘之前不切换当前游戏。
    try {
      Object.assign(App, {
        state,
        screen: "game",
        tab: "inbox",
        modal: null,
        apSub: null,
      });
      renderGame();
    } finally {
      Object.assign(App, previous);
    }
    await flushJournal(state);
    activateCareer(state);
  } catch (e) {
    error.textContent = "导入失败 · " + e.message;
  }
}

function renderSaveIOModal() {
  const saved = currentSave();
  const statusText = saved
    ? journalStatus(saved)
    : hasPersistentStorage()
      ? "浏览器本地存档"
      : sessionReason;
  const slots = Array.from(careers.values());
  const curId = App.state?.world?.id;
  return `
    <div class="modal-head">
      <div class="modal-title">${icon("briefcase")} 导入 / 下载存档</div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card navy-top">
        <div class="card-kicker">
          <span>整档备份 · .clubsave</span>
          <span class="tag ${saved ? "emerald" : "royal"}">${esc(statusText)}</span>
        </div>
        <p class="card-desc">${saved ? "下载游戏、完整对话与长期记忆，或从备份文件恢复。" : "暂无本地存档，可从整档或旧 JSON 恢复进度。"}</p>
        <input hidden type="file" id="save-file" accept=".clubsave,.json,application/json">
        <div class="grid-2">
          <button class="mini-btn pri" data-act="choose-save">导入存档文件</button>
          <button class="mini-btn" data-act="download-save" ${saved ? "" : "disabled"}>下载存档</button>
        </div>
        <div id="save-error" role="alert" style="color:var(--rose);font-size:11.5px;margin-top:6px;"></div>
        ${
          slots.length
            ? `<div class="save-slots-wrap">
                <div class="card-kicker" style="margin-bottom:2px;">
                  <span>本地多档快速切换</span>
                  <span class="tag">${slots.length} 档</span>
                </div>
                <div class="save-slots-list scroll-thin">
                  ${slots
                    .map((c) => {
                      const active = curId && c.world?.id === curId;
                      return `<button class="mini-btn ${active ? "pri" : ""}" data-act="switch-save" data-id="${esc(c.world.id)}" title="${esc(c.clubName)} S${c.season} T${c.round}">${esc(c.clubName)} · S${c.season} T${c.round}</button>`;
                    })
                    .join("")}
                </div>
              </div>`
            : ""
        }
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

// FM 式推销挂牌（TransferRoom）与协商解约弹窗
function renderSellSetupModal(s) {
  const p = Engine.findPlayer(s, App.sellModalPid);
  if (!p) return "";
  const d = App.sellDraft;
  const open = Engine.isWindowOpen(s);
  const sameWindowNew = Engine.isSameWindowTransferred(s, p);
  const st = Engine.getTransferStatus(s, p.player_id);
  const subCost =
    d.wageSubsidyPct > 0
      ? round1(
          Math.max(
            0.5,
            p.wage_k *
              0.052 *
              (d.wageSubsidyPct / 100) *
              Math.min(2, Math.max(1, p.contract_years || 1)),
          ),
        )
      : 0;
  const termQ = Engine.terminationQuote(s, p);
  const chip = (field: string, val: any, label: string) =>
    `<button type="button" class="choice-chip ${String(d[field]) === String(val) ? "active" : ""}" data-act="sell-draft-pick" data-field="${field}" data-value="${val}">${esc(label)}</button>`;
  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("tag")} 推销出售与清洗 · ${esc(p.name)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">${esc(p.position)} · ${p.age}岁 · 能力 ${p.ability} · 身价 €${p.market_value_m}M · 周薪 €${p.wage_k}K · 剩${p.contract_years}年</div>
      </div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card royal-top">
        <div class="card-kicker"><span>① 球员转会状态（常驻生效）</span><span class="tag ${Engine.TRANSFER_STATUS_META[st.status].cls}">${esc(Engine.TRANSFER_STATUS_META[st.status].label)}</span></div>
        <div class="role-grid" style="grid-template-columns:repeat(4,1fr);">
          ${Object.entries(Engine.TRANSFER_STATUS_META)
            .map(
              ([k, m]: [string, any]) =>
                `<button type="button" class="choice-chip ${st.status === k ? "active" : ""}" ${sameWindowNew && k === "listed" ? "disabled" : ""} data-act="set-transfer-status" data-id="${esc(p.player_id)}" data-status="${k}">${esc(m.label)}</button>`,
            )
            .join("")}
        </div>
        <p class="card-desc" style="margin:6px 0 0;">设为「挂牌出售 / 挂牌外租」后每窗自动吸引多队主动求购；设为「非卖品」屏蔽非挂牌低价骚扰。</p>
      </div>

      <div class="card emerald-top">
        <div class="card-kicker"><span>② TransferRoom · 向俱乐部推销</span><span class="tag ${open ? "emerald" : ""}">${open ? "窗口开放" : "休窗期"}</span></div>
        <div class="slider-row">
          <label><span>要价策略</span></label>
          <div class="role-grid" style="grid-template-columns:repeat(3,1fr);">
            ${chip("askingTier", "normal", "市场原价")}
            ${chip("askingTier", "high", "溢价试探 +14%")}
            ${chip("askingTier", "clearance", "折价速清 −18%")}
          </div>
        </div>
        <div class="slider-row">
          <label><span>收款结构偏好</span></label>
          <div class="role-grid" style="grid-template-columns:repeat(2,1fr);">
            ${chip("payMode", "any", "全部报价类型")}
            ${chip("payMode", "cash", "只要全款现金")}
            ${chip("payMode", "installment", "分期换高总价")}
            ${chip("payMode", "sellon", "降价换二转/回购")}
          </div>
        </div>
        <div class="slider-row">
          <label><span>离队薪资补贴（清洗高薪包袱神器）</span><strong class="mono">${d.wageSubsidyPct > 0 ? `现付 €${subCost}M · 释 €${p.wage_k}K/周` : "不补贴"}</strong></label>
          <div class="role-grid" style="grid-template-columns:repeat(3,1fr);">
            ${chip("wageSubsidyPct", 0, "不补贴")}
            ${chip("wageSubsidyPct", 25, "补贴 25% 周薪")}
            ${chip("wageSubsidyPct", 50, "补贴 50% 周薪")}
          </div>
        </div>
        <div class="switch-row" style="margin-top:4px;">
          <div>
            <div style="font-weight:700;color:var(--navy);">附带优先回购条款</div>
            <div style="font-size:10.5px;color:var(--muted);">保留未来按约 1.5× 成交价优先买回权利</div>
          </div>
          <button class="sw-toggle ${d.wantBuyback ? "on" : ""}" data-act="sell-draft-toggle" data-field="wantBuyback"></button>
        </div>
        <button class="cta-btn royal" style="margin-top:8px;" ${open && !sameWindowNew ? "" : "disabled"} data-act="confirm-sell-push" data-id="${esc(p.player_id)}">${sameWindowNew ? "本窗刚转会加盟 · 禁止同窗二次出售（可外租）" : open ? "立即向俱乐部推销 · 收集报价" : "仅夏窗（T03/T04）与冬窗（T08）可推销"}</button>
      </div>

      <div class="card rose-top">
        <div class="card-kicker"><span>③ 协商解约（Mutual Termination）</span><span class="tag rose">立腾名额与薪资帽</span></div>
        <p class="card-desc">${termQ.ok ? `支付一次性解约赔偿金 <strong class="mono">€${termQ.fee}M</strong>（按财务 ${s.staff.cfo.level}★ 折让），立刻释放周薪 <strong class="mono">€${p.wage_k}K/周</strong>（年省 €${termQ.annualSaved}M）与 1 个一线队名额。` : esc(termQ.reason)}</p>
        <button class="mini-btn danger block" ${termQ.ok && Engine.usableCash(s) >= termQ.fee ? "" : "disabled"} data-act="terminate-player" data-id="${esc(p.player_id)}">${termQ.ok ? `确认协商解约（赔付 €${termQ.fee}M）` : esc(termQ.reason)}</button>
      </div>
    </div>`;
}

// FM 式外租多方案选择弹窗（卫星练级 / 高薪分担+选买 / 租借+强买）
function renderLoanOutModal(s) {
  const p = Engine.findPlayer(s, App.loanModalPid);
  if (!p) return "";
  const offers = Engine.getLoanOutOffers(s, p.player_id);
  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("transfer")} 选择外租方案 · ${esc(p.name)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">${esc(p.position)} · ${p.age}岁 · 能力 ${p.ability} · 周薪 €${p.wage_k}K · 身价 €${p.market_value_m}M</div>
      </div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card royal-top">
        <div class="card-kicker"><span>收到 ${offers.length} 家真实俱乐部租借意向</span><span class="tag royal">可自由挑选</span></div>
        ${
          offers.length
            ? `<div class="choice-list">${offers
                .map(
                  (
                    o,
                    idx,
                  ) => `<button class="choice-btn" data-act="confirm-loan-out" data-id="${esc(p.player_id)}" data-idx="${idx}">
                    ${esc(o.club)} · ${esc(o.label)}
                    <small>${esc(o.desc)}</small>
                  </button>`,
                )
                .join("")}</div>`
            : `<p class="card-desc">当前暂不可外租（仅转会窗开放且须先结清球员待办）。</p>`
        }
      </div>
    </div>`;
}

// v3.1 · 5 席票仓 × 双方当庭亮牌互殴听证会弹窗（年度终审 / 季中危机 / 主动弹劾主帅）
function renderHearingModal(s) {
  const h = s.director?.hearing;
  if (!h) return "";
  const modeTitle =
    h.mode === "impeach"
      ? "紧急董事会 · 弹劾主帅动议"
      : h.mode === "crisis"
        ? "紧急董事会 · 权力危机质询"
        : `第 ${h.season} 季 · 年度董事会闭门听证会`;
  const pct = clamp(h.verdict, 0, 100);
  const thr = h.threshold || 60;
  const passCls = pct >= thr ? "emerald" : pct >= thr - 12 ? "amber" : "rose";
  const seats = Array.isArray(h.seats) ? h.seats : [];
  const votesFor = Engine.hearingVotesFor(seats);
  const needVotes = h.mode === "impeach" ? 4 : 3;

  const seatGridHtml = seats.length
    ? `<div class="seat-grid">
        ${seats
          .map((st) => {
            const stCls =
              st.stance === "for"
                ? "emerald"
                : st.stance === "against"
                  ? "rose"
                  : "amber";
            const stTxt =
              st.stance === "for"
                ? "支持你"
                : st.stance === "against"
                  ? "倒向主帅"
                  : "摇摆";
            return `<div class="seat-chip stance-${st.stance}" title="${esc(st.focus)}">
              <div class="seat-top"><strong>${esc(st.name)}</strong><span class="tag ${stCls}">${stTxt}</span></div>
              <small>${esc(st.note)}</small>
            </div>`;
          })
          .join("")}
      </div>`
    : "";

  let body = "";
  if (h.active) {
    const ch = h.charges[h.roundIndex];
    const opts = Engine.hearingOptionsForCurrentRound(s);
    const atk = ch?.coachAttack;
    const attackHtml = atk
      ? `<div class="coach-attack-box">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <strong style="color:var(--rose);">${icon("alert", "ico-sm")} 对手亮牌反咬：【${esc(atk.title)}】→ 猛砸「${esc(atk.seatName)}」</strong>
            <span class="tag rose mono">天平 −${atk.penalty}</span>
          </div>
          <p class="card-desc" style="margin:2px 0 0;font-size:11px;">${esc(atk.summary)}</p>
        </div>`
      : "";

    body = `
      <div class="card ${h.mode === "impeach" ? "rose-top" : "navy-top"} hearing-compact">
        <div class="card-kicker" style="margin-bottom:4px;">
          <span>5 席票仓与天平（第 ${h.roundIndex + 1} / ${h.charges.length} 轮）</span>
          <span class="tag ${passCls} mono">${votesFor}/5 票 · 天平 ${pct}/${thr}</span>
        </div>
        ${seatGridHtml}
        <div class="hearing-meter" style="margin:5px 0 3px;">
          <div class="hearing-fill ${passCls}" style="width:${pct}%;"></div>
          <div class="hearing-thr" style="left:${thr}%;" title="过线门槛 ${thr}"></div>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--muted);gap:6px;flex-wrap:wrap;">
          <span>${h.debtPenalty > 0 ? `未偿血债拖累 −${h.debtPenalty}` : `过线需 ≥${needVotes} 票或天平 ≥${thr}`}</span>
          <span>${h.mode === "impeach" ? "失败反噬：信任 −20 · 话语权 +20" : "≥80/5票 完胜 · ≥60/3票 留任 · <45 罢免"}</span>
        </div>
      </div>

      ${attackHtml}

      ${
        ch
          ? `<div class="card amber-top hearing-compact">
              <div class="card-kicker" style="margin-bottom:4px;"><span>${esc(ch.topic)}</span><span class="tag amber">${esc(ch.speaker)}</span></div>
              <div class="quote-board bad" style="margin-bottom:6px;padding:6px 9px;">“${esc(ch.statement)}”</div>
              <div class="choice-list" style="gap:5px;">
                ${opts
                  .map(
                    (o, idx) => `<button class="choice-btn ${o.cardId ? "leverage-choice" : ""}" style="padding:7px 10px;" data-act="hearing-choice" data-id="${esc(o.id)}">
                      <span>${o.cardId ? `${icon("bolt", "ico-sm")} ` : `${circledNum(idx)} `}${esc(o.label)}</span>
                      ${renderHintPills(o.hint)}
                    </button>`,
                  )
                  .join("")}
              </div>
            </div>`
          : ""
      }`;
  } else if (h.outcome) {
    const good = ["mandate", "retained", "impeach_win", "crisis_win"].includes(h.outcome.tier);
    const bad = ["dismissed", "impeach_fail", "crisis_fail"].includes(h.outcome.tier);
    body = `
      <div class="card ${good ? "emerald-top" : bad ? "rose-top" : "amber-top"}">
        <div class="card-kicker"><span>5 席听证最终裁决</span><span class="tag ${good ? "emerald" : bad ? "rose" : "amber"} mono">${votesFor}/5 票 · 天平 ${pct}</span></div>
        ${seatGridHtml}
        <div class="card-title" style="margin-top:6px;">${esc(h.outcome.title)}</div>
        <p class="card-desc">${esc(h.outcome.summary)}</p>
        <div class="btn-row" style="margin-top:8px;">
          ${h.outcome.canSackCoachFree && s.coach ? `<button class="mini-btn danger" data-act="hearing-sack-coach">行使授权：零违约金免职 ${esc(s.coach.name)}</button>` : ""}
          <button class="mini-btn pri" data-act="close-modal">确认裁决并返回</button>
        </div>
      </div>`;
  }

  const logHtml = h.log?.length
    ? `<div class="card navy-top">
        <div class="card-kicker"><span>双方交锋纪要</span><span class="tag">${h.log.length} 轮记录</span></div>
        ${h.log
          .map(
            (item, i) => `<div class="row-item sub" style="margin-top:5px;">
              <div class="row-left">
                <strong>R${i + 1} · ${esc(item.topic)} <span class="tag ${item.delta >= 0 ? "emerald" : "rose"} mono">${item.delta >= 0 ? "+" + item.delta : item.delta}</span>${item.coachAttack ? ` <span class="tag rose">主帅发难：${esc(item.coachAttack)}</span>` : ""}${item.card ? ` <span class="tag amber">我方亮牌：${esc(item.card)}</span>` : ""}</strong>
                <small>${esc(item.text)}</small>
              </div>
            </div>`,
          )
          .join("")}
      </div>`
    : "";

  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("shield")} ${esc(modeTitle)}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">${esc(s.clubName)} · S${h.season} T${String(h.round).padStart(2, "0")} · 闭门会议</div>
      </div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      ${body}
      ${logHtml}
    </div>`;
}

// v3.5 · 超级经纪人王牌打包交易确认预览弹窗（杜绝一键盲签高薪老将爆工资帽）
function renderAgentPackageModal(s) {
  const idx = App.pendingPackageAgency;
  const offer = Engine.offerAgentPackage(s, idx);
  if (!offer || !offer.ok) {
    return `
      <div class="modal-head">
        <div class="modal-title">${icon("handshake")} 王牌打包交易预览</div>
        <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
      </div>
      <div class="modal-body scroll-thin">
        <div class="card amber-top">
          <p class="card-desc">${esc(offer?.message || "当前暂无可执行的打包交易。")}</p>
          <button class="mini-btn pri block" data-act="close-modal">返回</button>
        </div>
      </div>`;
  }
  const curWage = Engine.totalWage(s);
  const afterWage = round1(curWage + offer.deadwood.wage_k);
  const overCap = round1(afterWage - s.wageCap);
  const wageWarn =
    overCap > 0
      ? `<div class="office-callout rose" style="margin-top:6px;">${icon("alert", "ico-sm")}<span><strong>工资帽预警</strong>：吞下搭售球员后总周薪将升至 <strong class="mono">€${afterWage}K / €${s.wageCap}K</strong>（超帽 <strong class="mono">+€${overCap}K</strong>），可能导致财务席倒戈并给主帅递财务黑料！</span></div>`
      : `<div style="font-size:11.5px;color:var(--emerald);margin-top:5px;">✓ 签入后总周薪 €${afterWage}K / €${s.wageCap}K（仍在薪资帽安全范围内，余 €${round1(-overCap)}K）</div>`;
  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("handshake")} 超级经纪人暗门打包 · 确认条款</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">${esc(offer.agencyName)} · 掌门 ${esc(offer.boss)}（0 AP · 每窗限 1 次）</div>
      </div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card emerald-top">
        <div class="card-kicker"><span>你得到的王牌通道</span><span class="tag emerald">75 折直通 + 斡旋 +500</span></div>
        <div class="kv-row"><span>目标王牌</span><strong>${esc(offer.starName)}（${esc(offer.starPos)} · ${offer.starAge}岁）</strong></div>
        <div class="kv-row"><span>本窗专属要价</span><strong class="mono"><s style="color:var(--muted-light);">€${offer.baseAsk}M</s> → <span style="color:var(--emerald);">€${offer.discountAsk}M</span></strong></div>
        <div class="kv-row"><span>附赠特权</span><span>免费解锁完整球探报告 · ${esc(offer.agencyName)} 好感 +1</span></div>
      </div>
      <div class="card rose-top">
        <div class="card-kicker"><span>必须同时付出的代价（搭售老将）</span><span class="tag rose">高薪包袱 · 2 年约</span></div>
        <div class="kv-row"><span>搭售球员</span><strong>${esc(offer.deadwood.name)}（${esc(offer.deadwood.position)} · ${offer.deadwood.age}岁 · 能力 ${offer.deadwood.ability}）</strong></div>
        <div class="kv-row"><span>强制合同</span><strong class="mono" style="color:var(--rose);">免签入队 · 周薪 €${offer.deadwood.wage_k}K × ${offer.deadwood.contract_years} 年</strong></div>
        ${wageWarn}
      </div>
      <div class="grid-2">
        <button class="mini-btn block" data-act="close-modal">取消，暂不打包</button>
        <button class="cta-btn ${overCap > 0 ? "blocked" : ""}" style="min-width:0;padding:9px 12px;font-size:12.5px;" data-act="confirm-agent-package" data-id="${offer.agencyIndex}">确认吞老将并开启 75 折谈判</button>
      </div>
    </div>`;
}

// P1-4 · 名场面复古海报预览与一键下载弹窗
function renderPosterModal(s) {
  const moments = Engine.listHighlightMoments(s);
  const curId = App.posterMomentId || moments[0]?.id;
  const cur = moments.find((x) => x.id === curId) || moments[0];
  let dataUrl = "";
  if (cur && typeof document !== "undefined") {
    const cv = document.createElement("canvas");
    const res = Engine.exportHighlightPoster(s, cur.id, cv);
    if (res.ok && res.dataUrl) dataUrl = res.dataUrl;
  }
  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("trophy")} 名场面复古纪念海报</div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">纯离线 Canvas 高清渲染 · 适合一键存图分享</div>
      </div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      ${
        moments.length > 1
          ? `<div class="filter-strip" style="margin-bottom:8px;">
              ${moments
                .map(
                  (m) => `<button type="button" class="f-pill ${m.id === cur?.id ? "active" : ""}" data-act="poster-open" data-id="${esc(m.id)}">S${m.season}T${String(m.round).padStart(2, "0")} · ${esc(m.headline.slice(0, 10))}</button>`,
                )
                .join("")}
            </div>`
          : ""
      }
      ${
        dataUrl
          ? `<div style="text-align:center;margin-bottom:10px;">
              <img src="${dataUrl}" alt="名场面海报预览" style="max-width:100%;max-height:460px;border-radius:10px;border:1px solid var(--line);box-shadow:0 6px 18px rgba(0,0,0,0.12);" />
            </div>`
          : `<p class="card-desc">点击下方按钮直接导出 PNG 纪念海报。</p>`
      }
      <div class="grid-2">
        <button type="button" class="mini-btn block" data-act="close-modal">关闭</button>
        <button type="button" class="cta-btn" style="min-width:0;padding:9px 12px;font-size:12.5px;" data-act="poster-export" data-id="${esc(cur?.id || "")}">下载高清 PNG 海报</button>
      </div>
    </div>`;
}

/* ============================================================
 * 手机端底部抽屉：俱乐部体检卡 / 球员详情卡 / 设施升级确认卡
 * ============================================================ */
// 体检只提供入口，升级、续约等需要支出的操作仍走原确认页。
function diagnosticLink(item: DirectorDimension) {
  const routes = {
    market: ["去市场补人", 'data-act="goto-tab" data-tab="transfer" data-sub="market"'],
    coach: ["去治理换帅", 'data-act="goto-tab" data-tab="staff"'],
    medical: ["升级医疗", 'data-act="open-facility-sheet" data-key="medical"'],
    renew: ["去续约", 'data-act="goto-tab" data-tab="transfer" data-sub="squad"'],
    talk: ["去安抚", 'data-act="goto-tab" data-tab="transfer" data-sub="squad"'],
    finance: ["查财报", 'data-act="goto-tab" data-tab="finance"'],
  };
  const [label, destination] = routes[item.action];
  const attrs = item.playerId
    ? `data-act="open-player-sheet" data-id="${esc(item.playerId)}"`
    : destination;
  return `<button type="button" class="mini-btn" ${attrs}>${label}</button>`;
}

function renderDiagnosticCards(s) {
  const report = Engine.directorDiagnostics(s);
  const lines = (texts: string[]) => texts.map(text =>
    `<p class="card-desc">${esc(text)}</p>`,
  ).join("");
  const priorities = report.top.map(item => `
    <div class="diagnostic-row">
      <span>${esc(item.title)} · 风险 ${item.risk} 分</span>
      ${diagnosticLink(item)}
    </div>`).join("");
  const dimensions = report.dimensions.map(item => `
    <div class="diagnostic-item">
      <div class="diagnostic-row">
        <strong>${esc(item.title)}</strong>
        <span class="mono">风险 ${item.risk}</span>
      </div>
      ${lines(item.lines)}
    </div>`).join("");
  return `<section class="diagnostic-card card card-tight">
    <div class="card-title">当前拉分短板 Top 3</div>
    ${priorities}
    <p class="small muted">风险 0–100 分，只用于安排处理顺序，不计入战力。</p>
    ${lines(report.labels)}
    <details class="ui-fold">
      <summary>当前战力 ${report.power} · 查看构成</summary>
      <div class="fold-body">
        <p class="small muted">按联赛中立场估算，未指定对手。状态项合计后再按比赛规则折算。</p>
        ${lines(report.composition)}
      </div>
    </details>
    <details class="ui-fold">
      <summary>争冠竞争力体检 · 八项明细</summary>
      <div class="fold-body">${dimensions}</div>
    </details>
  </section>`;
}

function renderHealthSheet(s) {
  const fc = seasonCashForecast(s);
  const wageTot = Engine.totalWage(s);
  const wagePct = Math.round((wageTot / Math.max(1, s.wageCap)) * 100);
  const fm = Engine.fanMoodMeta(s);
  const arch = Engine.ownerArchetype(s);
  const coachRel = s.coach ? Math.round(s.coach.relation) : 0;
  const meter = (label: string, val: number, cls = "") => `
    <div class="sh-meter">
      <div class="sh-meter-hd"><span>${esc(label)}</span><strong class="mono">${val}</strong></div>
      <div class="bar-track"><div class="bar-fill ${cls}" style="width:${clamp(val, 2, 100)}%;"></div></div>
    </div>`;
  return `
    <div class="modal-head">
      <div class="modal-title">${renderClubCrest(s.clubId, "xs", s.clubName)} 俱乐部体检卡</div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="ov-kpis mono" style="margin-top:0;padding-top:0;border-top:none;">
        <div class="kpi-cell"><span>联赛排名</span><strong>${s.rank ? `第 ${s.rank} 名` : "待开赛"}</strong></div>
        <div class="kpi-cell"><span>可用预算</span><strong>€${Engine.usableCash(s)}M</strong></div>
        <div class="kpi-cell"><span>FFP 余量</span><strong style="color:${s.ffpMargin < 0 ? "var(--rose)" : s.ffpMargin <= 10 ? "var(--amber)" : "var(--emerald)"};">${fmtEurSigned(s.ffpMargin)}</strong></div>
      </div>
      <div class="ov-forecast">
        <div class="ov-forecast-hd">
          <span>季末现金流预测（周薪帽 ${wagePct}%）</span>
          <strong class="mono" style="color:${fc.projected < 0 ? "var(--rose)" : "var(--emerald)"};">${fmtEurSigned(fc.projected)}</strong>
        </div>
        <div class="bar-track"><div class="bar-fill ${fc.projected < 0 ? "bad" : fc.projected < 5 ? "warn" : ""}" style="width:${clamp(Math.round(((fc.projected + 12) / 36) * 100), 6, 100)}%;"></div></div>
      </div>
      ${renderDiagnosticCards(s)}
      <div class="card" style="background:var(--surface-sub);gap:8px;display:flex;flex-direction:column;">
        <div style="font-size:11.5px;font-weight:700;color:var(--muted);">关系与氛围（经营辅助指标）</div>
        ${meter("董事会信任", Math.round(s.trust), s.trust < 45 ? "bad" : "")}
        ${s.coach ? meter(`主帅关系 · ${s.coach.name}`, coachRel, coachRel < 45 ? "warn" : "") : `<div class="kv-row"><span>主帅</span><span class="tag amber">帅位空缺</span></div>`}
        ${meter("更衣室稳定", Math.round(s.lockerRoom), s.lockerRoom < 45 ? "warn" : "")}
        <div class="kv-row" style="margin-top:2px;">
          <span>老板风格 / 看台风向</span>
          <span style="display:inline-flex;gap:5px;"><span class="tag ${arch.tagCls}">${esc(arch.short)}</span><span class="tag ${fm.tagCls}">${esc(fm.label)}</span></span>
        </div>
      </div>
      <div class="btn-row">
        ${App.pref.aiAdvisorVisible ? `<button class="mini-btn pri" style="flex:1;" data-act="open-modal" data-modal="ai">${icon("sparkle", "ico-sm")} 智囊面谈</button>` : ""}
        ${!s.scenario ? `<button class="mini-btn" style="flex:1;" data-act="open-desk" data-page="home">总监办公室</button>` : ""}
        <button class="mini-btn" style="flex:1;" data-act="goto-settings">${icon("settings", "ico-sm")} 设置与存档</button>
      </div>
    </div>`;
}

function renderPlayerSheet(s) {
  const p = Engine.findPlayer(s, App.sheetPlayerId);
  if (!p) return "";
  const stage = Engine.powerStage(s);
  const honors = Object.entries(heritage(s).awards).flatMap(([year, results]) => {
    const titles = playerPrizeNames(results, worldPersonKey(p));
    return titles.length ? [`S${year} · ${titles.join("、")}`] : [];
  });
  const fits = s.coach ? p.tactic_tags.includes(s.coach.tactic) : true;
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
  const potText = Engine.prospectPotentialText(p);
  const isCap = s.director?.captain === p.player_id;
  const regTag = Engine.registrationOriginTag(s, p);

  let alertBox = "";
  if (p.exitRequest) {
    const req = p.exitRequest;
    const reasons = Object.values(req.reasons || {}).join("，");
    alertBox += `<div class="fm-squad-alert">
      <span><strong>${esc(req.status)}</strong>：${esc(reasons)} ${esc(playerRequestHint(s, req))}</span>
      <div class="btn-row" style="margin-top:5px;">
        ${req.status !== "同意挂牌" ? `<button class="mini-btn" data-act="squad-exit-req" data-id="${esc(p.player_id)}" data-kind="allow">同意挂牌</button>` : ""}
        ${req.status !== "同意挂牌" && !req.promise ? `<button class="mini-btn pri" data-act="squad-exit-req" data-id="${esc(p.player_id)}" data-kind="talk">承诺出场和解</button>` : ""}
        ${req.status !== "同意挂牌" && !req.rejected && !req.promise ? `<button class="mini-btn warn" data-act="squad-exit-req" data-id="${esc(p.player_id)}" data-kind="reject">强硬拒绝</button>` : ""}
      </div>
    </div>`;
  }
  if (p.payClaim) {
    alertBox += `<div class="fm-squad-alert">
      <span><strong>加薪诉求</strong>：参照 ${esc(p.payClaim.name)}（€${p.payClaim.wage}K/周）</span>
      <div class="btn-row" style="margin-top:5px;">
        <button class="mini-btn pri" data-act="start-renew" data-id="${esc(p.player_id)}">协商加薪续约</button>
        <button class="mini-btn danger" data-act="squad-deny-raise" data-id="${esc(p.player_id)}">拒绝加薪</button>
      </div>
    </div>`;
  }
  if (p.retirement) {
    alertBox += `<div class="fm-squad-alert">
      <span><strong>退役预告</strong>：预计第 ${p.retirement.year} 季末挂靴</span>
      ${!p.retirement.asked ? `<div class="btn-row" style="margin-top:5px;"><button class="mini-btn pri" data-act="squad-keep-retire" data-id="${esc(p.player_id)}">挽留多踢一季</button></div>` : ""}
    </div>`;
  }

  return `
    <div class="modal-head">
      <div class="modal-title"><span class="pos-badge">${esc(p.position)}</span> ${esc(p.name)}</div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="ov-kpis mono" style="margin-top:0;padding-top:0;border-top:none;">
        <div class="kpi-cell"><span>当前能力</span><strong>${p.ability}</strong></div>
        <div class="kpi-cell"><span>潜力评估</span><strong>${esc(potText)}</strong></div>
        <div class="kpi-cell"><span>年龄 / 合同</span><strong>${p.age}岁 / ${p.contract_years}年</strong></div>
      </div>
      <div class="card card-tight" style="display:flex;flex-direction:column;gap:6px;">
        <div class="kv-row"><span>当前周薪 / 估值</span><strong class="mono">€${p.wage_k}K/周 · €${p.market_value_m}M</strong></div>
        <div class="kv-row"><span>角色与状态</span><span style="display:inline-flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;">
          <span class="tag">${esc(p.role_promise)}</span>
          ${p.contract_years <= 1 ? `<span class="tag rose">合同年·高危</span>` : p.contract_years === 2 ? `<span class="tag royal">剩2季·安全续约窗</span>` : ""}
          ${fits ? `<span class="tag emerald">契合战术</span>` : `<span class="tag amber">待磨合</span>`}
          ${regTag ? `<span class="tag ${regTag.cls}">${esc(regTag.label)}</span>` : ""}
          ${isCap ? `<span class="tag royal">队长</span>` : ""}
          ${injured ? `<span class="tag rose">伤停 ${p.injuredRounds} 轮</span>` : ""}
          ${Engine.playerDisciplineSummary(s, p).bans.map((b) => `<span class="tag rose">${esc(b.label)}停赛 ${b.games} 场</span>`).join("")}
          ${Engine.playerDisciplineSummary(s, p).yellows.map((y) => `<span class="tag ${y.risk ? "amber" : ""}">${esc(y.label)}黄牌 ${y.count}/${y.limit}</span>`).join("")}
        </span></div>
      </div>
      ${alertBox}
      ${Engine.playerHonorEffects(s, p).labels.map(label =>
        `<p class="card-desc">${esc(label)}</p>`,
      ).join("")}
      <p class="card-desc">${esc(renewalEstimate(s, p))}</p>
      ${honors.map(line => `<p class="card-desc">${esc(line)}</p>`).join("")}
      <div class="grid-2">
        <button class="mini-btn pri" ${p.incoming ? "disabled" : ""} data-act="start-renew" data-id="${esc(p.player_id)}">协商续约</button>
        <button class="mini-btn" ${canSell ? "" : "disabled"} data-act="open-sell-modal" data-id="${esc(p.player_id)}">${lockedTrustee ? "禁售" : sameWindowNew ? "同窗禁售" : "挂牌推销"}</button>
        <button class="mini-btn" ${loanChk.ok ? "" : "disabled"} data-act="open-loan-modal" data-id="${esc(p.player_id)}" title="${esc(loanChk.ok ? "安排外租练级" : loanChk.reason)}">安排外租</button>
        <button class="mini-btn" data-act="scout-gap" data-pos="${esc(p.position)}">找同位接班人</button>
      </div>
      <div class="btn-row">
        <button class="mini-btn" data-act="ap-talk-player" data-mode="morale"
          data-id="${esc(p.player_id)}" ${s.ap < 1 || s.apUsesThisRound.talk_player ? "disabled" : ""}>
          安抚 · 1 AP
        </button>
        ${!isCap && !p.incoming ? `<button class="mini-btn" style="flex:1;" data-act="captain" data-id="${esc(p.player_id)}">任命为球队队长</button>` : ""}
        ${!p.incoming && !lockedTrustee && s.squad.length > 4 ? `<button class="mini-btn danger" style="flex:1;" data-act="terminate-player" data-id="${esc(p.player_id)}">协商遣散 €${Engine.severanceCost(s, p)}M</button>` : ""}
        <button class="mini-btn" style="flex:0.7;" data-act="close-modal">关闭</button>
      </div>
    </div>`;
}

function renderFacilitySheet(s) {
  const key = App.sheetFacilityKey as FacilityId;
  const rule = Engine.facilityRules[key];
  if (!rule) return "";
  const op = Engine.clubOperations(s);
  const lv = Engine.facilityLevel(s, key);
  const due = op.building?.[key];
  const cost = Engine.facilityCost(s, key);
  const blocked = cost == null ? "已达最高等级" : Engine.operationsBlock(s, cost);
  const nextLv = Math.min(3, lv + 1);
  const insight = Engine.facilityInsights(s).find((x) => x.key === key);
  return `
    <div class="modal-head">
      <div class="modal-title">${esc(rule.title)} · Lv.${lv}/3</div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <div class="card" style="display:flex;flex-direction:column;gap:6px;">
        <div class="kv-row"><span>当前收益</span><strong>${esc(Engine.facilityEffect(key, lv))}</strong></div>
        ${lv < 3 ? `<div class="kv-row"><span>升级后收益</span><strong style="color:var(--emerald);">${esc(Engine.facilityEffect(key, nextLv))}</strong></div>` : ""}
        <div class="kv-row"><span>升级费用</span><strong class="mono">${cost == null ? "已满级" : `€${cost}M`}</strong></div>
        <div class="kv-row"><span>年度维护费</span><span class="mono">€${insight?.maintenanceM ?? round1(lv * 0.5)}M / 季${lv < 3 ? ` → €${round1((lv + 1) * 0.5)}M` : ""}</span></div>
        <div class="kv-row"><span>施工周期</span><span class="mono">${due ? `施工中 · ${esc(Engine.operationDate(due))} 投用` : `${rule.turns} 个回合`}</span></div>
      </div>
      ${insight?.bottleneck ? `<div class="dir-result-bar tone-warn"><strong>瓶颈诊断：</strong>${esc(insight.bottleneck)}</div>` : ""}
      ${insight?.roiHint ? `<p class="card-desc" style="margin:0;"><strong>回报预期：</strong>${esc(insight.roiHint)}</p>` : ""}
      <p class="card-desc" style="margin:0;">可用转会预算 <strong class="mono">€${Engine.usableCash(s)}M</strong>。设施竣工后将永久提升俱乐部长期经营与青训/战力效率。</p>
      <div class="grid-2">
        <button class="mini-btn block" data-act="close-modal">暂不升级</button>
        <button class="cta-btn ${due || blocked ? "blocked" : ""}" style="min-width:0;padding:9px 12px;font-size:13px;" ${due || blocked ? "disabled" : ""} data-act="ops-facility" data-key="${key}">
          ${due ? "施工进行中" : cost == null ? "已满级" : blocked ? esc(blocked) : `确认升级 Lv.${nextLv}`}
        </button>
      </div>
    </div>`;
}
