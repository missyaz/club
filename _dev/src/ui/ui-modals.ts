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
  const rentals = () => {
    if (!isBuy || neg.targetId === "mkt_05") return "";
    const terms = Engine.loanTerms(s);
    const loanOnly = !!neg.willingness?.loanOnly;
    const { block, detail, change } = terms.wages;
    return `<details class="ui-fold" ${loanOnly ? "open" : ""}><summary><span class="fold-left"><span>改为租借 · 至本季结束</span><span class="tag royal mono">租借费 €${terms.fee}M</span>${loanOnly ? `<span class="tag violet">仅接受纯租借</span>` : ""}</span></summary>
      <div class="fold-body">
        <p class="card-desc" style="margin:0;">租借费 €${terms.fee}M · 周薪 €${terms.wage}K · 买断 €${terms.price}M，改租将取消互换及原报价。${loanOnly ? "（声望落差较大，该新星目前仅接受纯租借练级）" : ""}</p>
        <p class="card-desc" style="margin:0;">全队周薪增加 €${change}K${block || detail ? " · " + esc(block || detail) : ""}</p>
        <div class="choice-list" style="margin-top:0;">
          ${Object.entries(Engine.incomingModes)
            .map(
              ([key, label]) =>
                `<button class="choice-btn" data-act="incoming" data-mode="${key}"${block || (loanOnly && key !== "simple") ? " disabled" : ""}>确认${label}</button>`,
            )
            .join("")}
        </div>
      </div>
    </details>`;
  };
  if (neg.field === "club") {
    const rg = v.reserveRange;
    const span = Math.max(1, rg.scaleMax - rg.scaleMin);
    const bandLeft = clamp(((rg.lo - rg.scaleMin) / span) * 100, 2, 92);
    const bandWidth = clamp(((rg.hi - rg.lo) / span) * 100, 6, 96 - bandLeft);
    const markerLeft = clamp(((v.clubValue - rg.scaleMin) / span) * 100, 2, 98);
    const maxFee =
      v.maxFixedFee || Math.max(140, Math.ceil(v.askingFee * 1.35));

    body = `
        <small>${esc(registrationPreview(s, neg))}</small>
        ${rentals()}
      <div class="card royal-top">
        <div class="card-kicker">
          <strong style="color:var(--navy);font-size:12.5px;">阶段一：俱乐部转会费谈判</strong>
          <div style="display:flex;align-items:center;gap:5px;"><span>耐心</span>${pipsHtml(neg.clubPatience, 3)}</div>
        </div>
        <div class="feedback-box">${esc(neg.lastQuote)}</div>
        ${neg.pricing ? `<p class="card-desc" style="margin:-2px 0 6px;">${esc(neg.pricing.reason + " · 薪资诉求 " + neg.pricing.wage + " · 转会意愿 " + neg.pricing.will)}</p>` : ""}
        <div class="clause-bar">
          ${clause("games", "附加：出场 25 场 +€4M")}
          ${clause("title", "附加：联赛夺冠 +€6M")}
        </div>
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

        <div class="slider-row">
          <label><span>分期付款（现金流）</span><span class="mono" data-live="installmentInfo" style="font-size:10.5px;color:var(--muted);">${v.deferredTotal > 0 ? `首付 €${v.downPayment}M · 余 €${v.deferredTotal}M 分${v.installmentYears}年` : `全款首付 €${v.downPayment}M`}</span></label>
          <div class="role-grid" style="grid-template-columns:repeat(3,1fr);">
            ${[
              { y: 0, lbl: "全款 100%" },
              { y: 2, lbl: "2年分期 55%" },
              { y: 3, lbl: "3年分期 40%" },
            ]
              .map(
                (opt) =>
                  `<button class="choice-chip ${(neg.installmentYears || 0) === opt.y ? "active" : ""}" ${opt.y > 0 && neg.targetId === "mkt_05" ? "disabled" : ""} data-act="neg-installment" data-years="${opt.y}">${opt.lbl}</button>`,
              )
              .join("")}
          </div>
        </div>

        <div class="slider-row">
          <label><span>球员互换折抵</span><strong class="mono" data-live="swapVal">${v.swapValue > 0 ? `+€${v.swapValue}M` : "无"}</strong></label>
          <select class="ap-select" data-act="neg-swap" data-picker-title="选择球员互换折抵" style="margin:0;">
            <option value="">不加入互换球员（纯现金/条款）</option>
            ${(v.swapCandidates || [])
              .map(
                (p) =>
                  `<option value="${p.player_id}" ${neg.swapPlayerId === p.player_id ? "selected" : ""}>${esc(p.name)}（${esc(p.position)} · ${p.age}岁 · 估值 €${p.market_value_m}M · 折抵 €${round1((p.market_value_m || 0) * 0.85 * (neg.targetId === "mkt_05" ? 0.25 : 1))}M）</option>`,
              )
              .join("")}
          </select>
          ${neg.targetId === "mkt_05" ? `<div style="font-size:10px;color:var(--rose);margin-top:3px;">违约金一口价：不支持分期；浮动、二转与互换折抵均按 25% 权重计算。</div>` : ""}
          <div data-live="swapClawbackNote" style="font-size:10px;color:${v.swapClawback > 0 ? "var(--amber)" : "var(--muted)"};margin-top:3px;">${v.swapClawback > 0 ? `含原东家二转分成现付 −€${v.swapClawback}M` : ""}</div>
        </div>

        <div style="display:flex;gap:7px;margin-top:9px;">
          <button class="mini-btn" style="flex:1;" data-act="neg-cancel">退出谈判</button>
          <button class="mini-btn pri" style="flex:2;" ${neg.willingness?.loanOnly ? "disabled" : ""} data-act="neg-submit-club">${neg.willingness?.loanOnly ? "仅接受上方纯租借" : "提交转会报价"}</button>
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
        ${isBuy && neg.willingness?.tier === "caution" ? `<div class="feedback-box" style="margin-bottom:8px;">声望观望提示：对方认为本队平台略低，个人索薪上浮；承诺「绝对核心」地位或加入「解约金条款」可有效缓和溢价。</div>` : ""}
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
          <div><strong>签约后薪资帽检查</strong> · 总周薪 <strong class="mono" data-live="wageAfterTotal">€${wp.total}K</strong> / 薪资帽 €${wp.cap}K（<span data-live="wageAfterRatio">${(wp.ratio * 100).toFixed(1)}%</span>）</div>
          <div data-live="wageMatch">${esc(v.wageMatch)}</div>
          <div data-live="wagePenalty">${esc(wp.label)}${wp.tier > 0 ? ` · 超帽 €${wp.over}K（年薪约 €${wp.overAnnual}M）` : ` · 余量 €${round1(wp.cap - wp.total)}K`}</div>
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

        ${isBuy ? `<div class="clause-bar">${clause("extend", "25 场续约一年")}${clause("reduction", "无缘欧冠降薪 20%")}${clause("raise", "签字费 €2M · 解约金 +50%")}</div>` : ""}
        <div class="feedback-box">${esc(neg.lastQuote)}</div>

        <div style="display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);margin-bottom:9px;">
          <span>本次立即支付：<strong class="mono" style="color:var(--navy);" data-live="totalCash">€${v.totalCash}M</strong>${isBuy && v.deferredTotal > 0 ? ` <span style="font-size:10.5px;">（余 €${v.deferredTotal}M 分${v.installmentYears}年）</span>` : ""}</span>
          <span>可用预算：<strong class="mono" data-live="usable" style="color:${v.usable >= v.totalCash ? "var(--emerald)" : "var(--rose)"};">€${v.usable}M</strong></span>
        </div>

        <div style="display:flex;gap:7px;">
          <button class="mini-btn" style="flex:0.45;" data-act="neg-cancel">退出</button>
          <button class="cta-btn royal" style="flex:1;" data-act="neg-submit-contract">${isBuy ? "确认最终合同 · 完成签约" : "提交续约合同"}</button>
        </div>
      </div>

      ${isBuy ? renderMedicalPreviewCard(medLv) : ""}`;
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
    body = `<button class="choice-btn" data-act="neg-pressure" data-id="${esc(neg.targetId)}">
      跟进经纪人施压 · 原报价 €${v.pressure.fee}M
      <small>查看卖方是否同意重谈，不自动提交或扣款</small>
    </button>` + body;
  if (v.competition)
    body = `<div class="card amber-top">
      <strong>竞争报价</strong><p class="card-desc">${esc(v.competition)}</p>
    </div>` + body;
  const board =
    isBuy && s.deadlineBoard?.round === s.round ? s.deadlineBoard : null;
  const clockBanner = board
    ? `<div class="neg-dl-bar">
        <div class="neg-dl-top">
          <span class="dl-title" style="font-size:12px;">${icon("bolt", "ico-sm")} 截止日倒计时</span>
          <div class="dl-clock-group">
            <span class="dl-clock-pill ${board.paused ? "is-paused" : board.hoursLeft <= 1 ? "is-urgent" : ""}" data-deal-clock>${Math.ceil(board.hoursLeft * 60)} 分钟</span>
            <button class="mini-btn" data-act="pause-deals">${board.paused ? "继续" : "暂停"}</button>
          </div>
        </div>
        <p class="neg-dl-tip">修改报价、条款或改租扣 30 分钟，体检扣 60 分钟；暂停时不可提交报价。</p>
      </div>`
    : "";
  return `
    <div class="modal-head">
      <div>
        <div class="modal-title">${icon("handshake")} 谈判室 · ${esc(b.name)} <span class="tag royal">${b.age}岁 · ${esc(b.position)}</span></div>
        <div style="font-size:11px;color:var(--muted);margin-top:2px;">可用预算 <strong class="mono" style="color:var(--navy);">€${v.usable}M</strong> · 薪资空间 <strong class="mono" style="color:${Engine.wageRoom(s) >= 0 ? "var(--emerald)" : "var(--rose)"};">€${Engine.wageRoom(s)}K/周</strong></div>
      </div>
      <button class="icon-btn" data-act="neg-cancel" aria-label="关闭">${icon("close")}</button>
    </div>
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
      const up = round1(total * 0.55),
        tail = round1(total - up);
      return `
      <div class="card ${topMap[t.id]}">
        <div class="card-kicker">
          <span>${esc(kicker || "胸前赞助 3 选 1")}</span>
          <span class="tag ${t.id === "risky" ? "amber" : t.id === "safe" ? "emerald" : "royal"} mono">€${total}M / 季</span>
        </div>
        <div class="card-title">${esc(t.name)}</div>
        <p class="card-desc">${brandBonus ? `<strong style="color:var(--emerald)">上季品牌排他加成 +5%</strong> · ` : ""}首付 €${up}M + T09 尾款 €${tail}M。${esc(t.pitch)}</p>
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
      const formCode = Engine.coachFormationCode(c);
      const previewSel = Engine.selectBestXI(s, c);
      const missCnt =
        previewSel.outOfPositionCount + (previewSel.gkMissing ? 1 : 0);
      return `
      <div class="card ${highAmb ? "rose-top" : "royal-top"}">
        <div class="card-kicker">
          <span>${esc(Engine.tacticalFamily(c.tactic))} · 适配 ${Math.round(Engine.tacticFit({ ...s, coach: c }) * 100)}% · 夺权倾向 ${c.initial_power >= 55 ? "强" : c.initial_power >= 35 ? "中" : "弱"}</span>
          <span class="tag ${c.is_newgen ? "emerald" : "royal"} mono">年薪 €${c.asking_wage_m_year}M</span>
        </div>
        <div class="card-title">
          ${esc(c.name)}
          <span class="tag royal mono">${esc(formCode)}</span>
          <span class="tag ${missCnt > 0 ? "amber" : "emerald"}">${missCnt > 0 ? `现阵容缺 ${missCnt} 对位` : "阵型齐整"}</span>
          ${c.is_newgen ? '<span class="tag emerald">新生代少帅</span>' : ""}
        </div>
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
        <div class="switch-row">
          <span>谈判显示精确底价（新手）</span>
          <button class="sw-toggle ${App.pref.showExactPrice ? "on" : ""}" data-act="toggle-exact"></button>
        </div>
        ${settingsAI(App.aiConfig)}
        <div class="switch-row">
          <span>事件烈度</span>
          <button class="mini-btn pri" data-act="cycle-intensity">${esc(curInt.label)}</button>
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
    : canAutoSave()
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
