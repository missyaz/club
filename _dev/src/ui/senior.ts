function renderNetworkUrgent(s) {
  const d = s.director;
  const poach = d.poach;
  const poachHtml = poach
    ? `<section class="card rose-top">
        <div class="card-kicker"><span>豪门反向挖角预警</span><span class="tag rose">限时决断</span></div>
        <div class="card-title">${icon("alert")} 豪门求挖 · ${esc(poach.name)}</div>
        <p class="card-desc">对方开出高薪挖角你的${poach.scout ? "三星首席球探" : "现任主帅"}，下回合未挽留将自动放行。</p>
        <div class="grid-2">
          <button class="mini-btn pri" data-act="poach" data-kind="stay">留任奖金 €3M</button>
          <button class="mini-btn warn" data-act="poach" data-kind="leave">放行 +€${poach.fee}M</button>
        </div>
      </section>`
    : "";
  const formerHtml = s.world.former
    .filter((p) => p.resale?.offer)
    .map(
      (p) => `<section class="card amber-top">
        <div class="card-kicker"><span>旧将第三方报价</span><span class="tag amber mono">报价 €${p.resale.offer}M</span></div>
        <div class="card-title">${esc(p.name)}</div>
        <p class="card-desc">旧将收到第三方正式求购报价，可激活优先回购或直接领取 ${Math.round(p.resale.share * 100)}% 二转分成（约 €${round1(p.resale.offer * p.resale.share)}M）。</p>
        <div class="grid-2">
          <button class="mini-btn pri" data-act="former" data-id="${esc(p.player_id)}" data-kind="buy">优先回购 €${p.resale.price}M</button>
          <button class="mini-btn warn" data-act="former" data-id="${esc(p.player_id)}">领取二转 ${Math.round(p.resale.share * 100)}%</button>
        </div>
      </section>`,
    )
    .join("");
  return poachHtml + formerHtml;
}

function renderNetworkTools(s) {
  const d = s.director;
  const turn = s.career.seasons * 12 + s.round;
  const calledThisRound = s.career.director.lastAgent === turn;
  const noAp = s.ap < 1;
  const relEntries = Object.entries(d.relations || {}).sort(
    (a, b) => Number(b[1]) - Number(a[1]),
  );

  const intlHtml = d.internationals?.length
    ? `<section class="card sp-card">
        <details class="ui-fold">
          <summary><span class="fold-left"><span>第 ${d.internationals[0].season} 季 · 国际大赛国脚名单</span><span class="tag emerald">${d.internationals.length} 人</span></span></summary>
          <div class="fold-body">
            ${d.internationals
              .map(
                (p) => `<div class="row-item sub">
                  <div class="row-left"><strong>${esc(p.name)}</strong><small>${p.injured ? "遭遇 FIFA 病毒肌肉拉伤" : "大赛顺利归队"}</small></div>
                  <div class="row-actions">
                    ${p.boost ? `<span class="tag emerald mono">身价 +${p.boost}%</span>` : ""}
                    <span class="tag ${p.injured ? "rose" : "royal"}">${p.injured ? "受伤" : "归队"}</span>
                  </div>
                </div>`,
              )
              .join("")}
          </div>
        </details>
      </section>`
    : "";

  const agenciesHtml = Engine.agencies
    .map((name, i) => {
      const favor = s.career.director.agents[i] || 0;
      const unlocked = favor >= 2;
      const clients = Engine.allMarketTargets(s).filter(
        (t) => Engine.agencyOf(t) === i,
      );
      const dis = calledThisRound || noAp;
      const btnLabel = calledThisRound
        ? "本轮已联"
        : noAp
          ? "AP 不足"
          : "联系 · 1 AP";
      return `<div class="net-agency-card ${unlocked ? "unlocked" : ""}">
        <div class="net-ag-head">
          <span class="net-ag-name">
            ${esc(name)}
            <span class="net-favor-dots" title="特权进度 ${Math.min(2, favor)}/2">
              <i class="net-fdot ${favor >= 1 ? "on" : ""}"></i>
              <i class="net-fdot ${favor >= 2 ? "on" : ""}"></i>
            </span>
          </span>
          <span class="tag ${unlocked ? "emerald" : favor >= 1 ? "royal" : ""} mono">好感 ${favor}${unlocked ? " · 特权开" : ""}</span>
        </div>
        <div class="net-clients">
          ${
            clients.length
              ? clients
                  .map(
                    (p) =>
                      `<span class="net-client-pill">${esc(p.name)}</span>`,
                  )
                  .join("")
              : `<span style="font-size:11px;color:var(--muted-light);">当前市场暂无旗下球员</span>`
          }
        </div>
        <div class="net-ag-foot">
          <span class="net-perk-hint ${unlocked ? "is-ok" : ""}">
            ${unlocked ? "已解锁：战术+名气精准推荐 · 佣金 75 折 · 声望斡旋 +350 · 1h 加急" : `再联系 ${2 - favor} 次解锁精准推荐、佣金 75 折与声望斡旋`}
          </span>
          <button class="mini-btn ${unlocked ? "" : "pri"}" ${dis ? "disabled" : ""} data-act="agency" data-id="${i}">${btnLabel}</button>
        </div>
      </div>`;
    })
    .join("");

  const relationsHtml = relEntries.length
    ? `<div class="net-rel-grid">
        ${relEntries
          .map(([name, raw]) => {
            const v = Number(raw);
            const cls = v >= 20 ? "ally" : v <= -20 ? "rival" : "";
            const badge = v >= 20 ? "卫星队" : v <= -20 ? "世仇" : "往来";
            const tagCls = v >= 20 ? "emerald" : v <= -20 ? "rose" : "";
            const ruleNote =
              v >= 20
                ? "外租优先首发 · 买 U21 享 9 折"
                : v <= -40
                  ? "已拒绝一切转会往来"
                  : v <= -20
                    ? "买人强制溢价 +30%（≤−40 拒交易）"
                    : "常规转会沟通";
            return `<div class="net-rel-item ${cls}">
              <div class="net-rel-left">
                <strong>${esc(name)}</strong>
                <small>${ruleNote}</small>
              </div>
              <span class="tag ${tagCls} mono">${badge} ${v > 0 ? "+" + v : v}</span>
            </div>`;
          })
          .join("")}
      </div>`
    : `<p class="card-desc" style="margin:0;">暂无历史外交记录。外租小将练级达标可升级「卫星队（≥+20）」；提前召回或公开抬价会降好感，≤−20 变「世仇（+30% 溢价）」。</p>`;

  const networkCard = `<section class="card royal-top sp-card">
    <details class="ui-fold">
      <summary>
        <span class="fold-left">
          ${icon("handshake", "ico-sm")}
          <span>经纪人与俱乐部关系</span>
          <span class="tag royal">${Engine.agencies.length} 机构 · ${relEntries.length} 外交</span>
        </span>
      </summary>
      <div class="fold-body">
        <div class="net-section-hd">
          <span>超级经纪公司（好感 ≥2 享佣金 75 折 / 报告 / 1h 加急）</span>
          <span class="tag ${calledThisRound ? "amber" : "emerald"}">${calledThisRound ? "本轮已联系" : "本轮可联系"}</span>
        </div>
        <div class="net-agency-grid">${agenciesHtml}</div>
        <div class="net-section-hd" style="margin-top:4px;">
          <span>俱乐部外交关系</span>
          <span class="tag">≥+20 卫星队 · ≤−20 世仇</span>
        </div>
        ${relationsHtml}
      </div>
    </details>
  </section>`;

  return networkCard + intlHtml;
}

function renderNetwork(s) {
  return renderNetworkUrgent(s) + renderNetworkTools(s);
}

function renderTour(s) {
  if (s.round !== 2 || !s.coach) return "";
  const tour = s.director.tour;
  if (tour?.done) {
    return `<section class="card emerald-top">
      <div class="card-kicker"><span>季前商业巡回</span><span class="tag emerald">已完成</span></div>
      <div class="card-title">${esc(tour.name)}</div>
      <p class="card-desc mono" style="margin:0;">开局体能 ${tour.fitness}% · 季前备战 ${tour.prep}</p>
    </section>`;
  }
  if (tour) {
    const [title, ...choices] = Engine.tourStories[tour.story];
    return `<section class="card amber-top">
      <div class="card-kicker"><span>季前巡回突发抉择</span><span class="tag amber">${esc(tour.name)}</span></div>
      <div class="card-title">${esc(title)}</div>
      <div class="choice-list">
        ${choices.map((label, i) => `<button class="choice-btn" data-act="tour-event" data-id="${i}">${esc(label)}</button>`).join("")}
      </div>
    </section>`;
  }
  return `<section class="card emerald-top sp-card">
    <div class="card-kicker"><span>T02 季前建队与巡回</span><span class="tag emerald">现帅 · ${esc(s.coach.name)}</span></div>
    ${
      s.director.hired === s.season
        ? ""
        : `<details class="ui-fold"><summary><span class="fold-left"><span>留任现帅或先改聘主帅</span><span class="tag">3 名自由身候选</span></span></summary>
            <div class="fold-body">
              <div class="choice-list" style="margin-top:0;">
                ${Engine.coachMarket(s)
                  .slice(0, 3)
                  .map(
                    (c) =>
                      `<button class="choice-btn" data-act="pre-coach" data-id="${esc(c.coach_id)}">
                        聘用 ${esc(c.name)} · €${round1(c.asking_wage_m_year + (s.coach.release_clause_m || 0))}M
                        <small>${Engine.tacticalFamily(c.tactic)} · 阵型 ${esc(Engine.coachFormationCode(c))} · 适配 ${Math.round(Engine.tacticFit({ ...s, coach: c }) * 100)}% · 夺权倾向 ${c.initial_power >= 55 ? "强" : c.initial_power >= 35 ? "中" : "弱"}</small>
                      </button>`,
                  )
                  .join("")}
              </div>
            </div>
          </details>`
    }
    <div class="choice-list" style="margin-top:0;">
      ${Engine.tours
        .map((route, i) => {
          const { income, star } = Engine.tourPrice(s, i);
          return `<button class="choice-btn" data-act="tour" data-id="${i}">
            ${esc(route.name)} · +€${income}M
            <small>备战 ${route.prep >= 0 ? "+" + route.prep : route.prep} · 体能 ${route.fitness}%${star ? " · " + esc(star) + " 带动球衣销量" : ""}</small>
          </button>`;
        })
        .join("")}
    </div>
  </section>`;
}

function inspectButton(t) {
  return `<button class="mini-btn" data-act="inspect-player" data-id="${esc(t.player_id)}">实地考察 · 1 AP</button>`;
}

// 市场与办公室共用同一份委托表单和报告。
function seniorPanel(s) {
  const d = s.director;
  const draft = App.seniorDraft || {
    position: "",
    tactic: "",
    league: "",
    minAge: "",
    maxAge: "",
    fee: "",
    wage: "",
    willingOnly: true,
  };
  const coachFamily = s.coach ? Engine.tacticalFamily(s.coach.tactic) : "";
  const activeCount = [
    draft.position,
    draft.tactic,
    draft.league,
    draft.minAge || draft.maxAge,
    draft.fee,
    draft.wage,
  ].filter(Boolean).length;
  const presetMatch = (lo: string, hi: string) =>
    String(draft.minAge || "") === lo && String(draft.maxAge || "") === hi;

  const formatQuery = (q) => {
    const parts = [];
    if (q.position) parts.push(q.position);
    if (q.league) parts.push(q.league);
    if (q.tactic) parts.push(q.tactic);
    if (q.minAge != null || q.maxAge != null)
      parts.push(`${q.minAge ?? 15}–${q.maxAge ?? 40}岁`);
    if (q.fee != null) parts.push(`≤€${q.fee}M`);
    if (q.wage != null) parts.push(`≤€${q.wage}K`);
    return parts.length ? parts.join(" · ") : "全位置即战力与老将";
  };

  const player = (id) => {
    const t = Engine.getTargetDef(s, id);
    if (!t)
      return `<div class="row-item sub"><div class="row-left"><small>原目标已离开市场</small></div></div>`;
    const view = Engine.scoutView(s, t);
    const active = Engine.isTargetAvailable(s, id);
    const fits = Engine.fitsSystem(t, s.coach?.tactic);
    const watched = d.watched.includes(id);
    const rMeta = Engine.playerRenownMeta(t);
    const will = Engine.transferWillingness(s, t);
    const blocked = !will.allowed && !will.loanOnly;
    return `<div class="row-item sub" style="${blocked ? "opacity:0.78;" : ""}"><div class="row-left">
      <strong>
        ${esc(t.name)}
        <span class="tag">${t.age}岁 · ${esc(t.position)}</span>
        <span class="tag ${rMeta.tagCls}">${esc(rMeta.label)}</span>
        <span class="tag ${fits ? "emerald" : "amber"}">${fits ? "适合现体系" : "需磨合"}</span>
        ${will.tier !== "willing" ? `<span class="tag ${will.tagCls}" title="${esc(will.reason)}">${esc(will.label)}</span>` : ""}
      </strong>
      <small class="mono">${esc(t.source_club_name)} · 能力 ${esc(view.ability)} / 潜力 ${esc(view.potential)}</small>
      <small class="mono">报价 €${Engine.effectiveAskingFee(s, t)}M · 期薪 €${marketWage(s, t.desired_wage_k)}K · ${esc(view.note)}</small>
      <div class="btn-row">
        <button class="mini-btn ${watched ? "warn" : ""}" data-act="watch-player" data-id="${esc(id)}">${watched ? "取消收藏" : "收藏"}</button>
        ${active && !view.known && !blocked ? inspectButton(t) : ""}
        ${
          active && Engine.isWindowOpen(s)
            ? blocked
              ? `<button class="mini-btn" disabled title="${esc(will.reason)}">婉拒加盟</button>`
              : `<button class="mini-btn pri" data-act="start-buy" data-id="${esc(id)}">${will.loanOnly ? "仅纯租借" : "谈判"}</button>`
            : `<span class="tag">${active ? "待开窗" : "不可谈"}</span>`
        }
      </div>
    </div></div>`;
  };

  const tripsBar = d.trips.length
    ? `<div class="sp-trips-bar">
        ${d.trips
          .map(
            (tr, idx) => `<div class="sp-trip-row">
              <span>在途 #${idx + 1}：<strong>${esc(formatQuery(tr.q || {}))}</strong></span>
              <small>下回合交付</small>
            </div>`,
          )
          .join("")}
      </div>`
    : "";

  const posChips = ["", ...Engine.seniorOptions.position]
    .map(
      (pos) =>
        `<button type="button" class="sp-chip ${draft.position === pos ? "active" : ""}" data-act="senior-chip" data-field="position" data-val="${esc(pos)}">${pos ? esc(pos) : "不限"}</button>`,
    )
    .join("");

  const tacticChips = ["", ...Engine.seniorOptions.tactic]
    .map(
      (tac) =>
        `<button type="button" class="sp-chip ${draft.tactic === tac ? "active" : ""}" data-act="senior-chip" data-field="tactic" data-val="${esc(tac)}">${tac && tac === coachFamily ? '<i class="sp-fit-dot" aria-hidden="true"></i>' : ""}${tac ? esc(tac) : "不限"}</button>`,
    )
    .join("");

  return `<section class="card emerald-top sp-card" id="senior-scout-card">
    <div class="sp-head">
      <div class="sp-title-wrap">
        <span class="sp-title">${icon("compass", "ico-sm")} 一线队球探</span>
        <span class="sp-trip-pill ${d.trips.length ? "busy" : ""} mono"><i class="sp-trip-dot"></i>在途 ${d.trips.length}</span>
      </div>
      <button type="button" class="sp-fog-btn ${d.fog ? "is-on" : ""}" data-act="toggle-fog" aria-pressed="${d.fog ? "true" : "false"}">
        <span class="sp-fog-track" aria-hidden="true"></span>
        <span>情报迷雾 · ${d.fog ? "开" : "关"}</span>
      </button>
    </div>
    ${tripsBar}
    <details class="ui-fold" ${App.seniorOpen ? "open" : ""}>
      <summary>
        <span class="fold-left">
          <span>寻找即战力与老将</span>
          <span class="tag ${activeCount ? "royal" : ""}">${activeCount ? `已选 ${activeCount} 项` : "不限条件"}</span>
        </span>
      </summary>
      <form class="sp-form" onsubmit="return false">
        <input type="hidden" name="position" value="${esc(draft.position)}">
        <input type="hidden" name="tactic" value="${esc(draft.tactic)}">
        <input type="hidden" name="willingOnly" value="${draft.willingOnly === false ? "false" : "true"}">

        <div class="sp-field">
          <div class="sp-label-row">
            <span>位置</span>
            <span class="sp-label-val">${draft.position ? esc(draft.position) : "不限"}</span>
          </div>
          <div class="sp-chip-grid">${posChips}</div>
        </div>

        <div class="sp-field">
          <div class="sp-label-row">
            <span>战术风格</span>
            ${coachFamily ? `<span class="sp-label-val" style="color:var(--emerald);">● 现帅：${esc(coachFamily)}</span>` : `<span class="sp-label-val">不限</span>`}
          </div>
          <div class="sp-tactic-wrap">${tacticChips}</div>
        </div>

        <div class="sp-mid-grid">
          <div class="sp-field">
            <div class="sp-label-row"><span>目标联赛</span></div>
            <div class="sp-select-wrap">
              <select class="sp-select" name="league" data-act="senior-input" data-picker-title="选择目标联赛">
                <option value="">不限联赛（全部）</option>
                ${Engine.seniorOptions.league
                  .map(
                    (lg) =>
                      `<option value="${esc(lg)}" ${draft.league === lg ? "selected" : ""}>${esc(lg)}</option>`,
                  )
                  .join("")}
              </select>
            </div>
          </div>

          <div class="sp-field">
            <div class="sp-label-row">
              <span>年龄范围</span>
              <span class="sp-presets">
                <button type="button" class="sp-preset ${presetMatch("16", "23") ? "active" : ""}" data-act="senior-age-preset" data-min="16" data-max="23">U23</button>
                <button type="button" class="sp-preset ${presetMatch("24", "29") ? "active" : ""}" data-act="senior-age-preset" data-min="24" data-max="29">当打</button>
                <button type="button" class="sp-preset ${presetMatch("30", "") ? "active" : ""}" data-act="senior-age-preset" data-min="30" data-max="">30+老将</button>
              </span>
            </div>
            <div class="sp-range-pair">
              <input class="sp-num" type="number" name="minAge" min="0" step="1" inputmode="numeric" placeholder="最小" aria-label="最小年龄" value="${esc(draft.minAge)}" data-act="senior-input">
              <span class="sp-range-dash">–</span>
              <input class="sp-num" type="number" name="maxAge" min="0" step="1" inputmode="numeric" placeholder="最大" aria-label="最大年龄" value="${esc(draft.maxAge)}" data-act="senior-input">
              <span class="sp-unit-tag">岁</span>
            </div>
          </div>
        </div>

        <div class="sp-budget-grid">
          <div class="sp-field">
            <div class="sp-label-row"><span>报价上限</span></div>
            <div class="sp-unit-box">
              <input class="sp-num" type="number" name="fee" min="0" step="0.1" inputmode="decimal" placeholder="不限" aria-label="报价上限 €M" value="${esc(draft.fee)}" data-act="senior-input">
              <span class="sp-unit-tag">€M</span>
            </div>
          </div>
          <div class="sp-field">
            <div class="sp-label-row"><span>周薪上限</span></div>
            <div class="sp-unit-box">
              <input class="sp-num" type="number" name="wage" min="0" step="0.1" inputmode="decimal" placeholder="不限" aria-label="周薪上限 €K" value="${esc(draft.wage)}" data-act="senior-input">
              <span class="sp-unit-tag">€K</span>
            </div>
          </div>
        </div>

        <div class="sp-form-foot">
          <div class="sp-foot-meta">
            <button type="button" class="sp-preset ${draft.willingOnly === false ? "" : "active"}" data-act="senior-toggle-willing">${draft.willingOnly === false ? "包含无意加盟" : "✓ 仅看有意加盟"}</button>
            <span>含未挂牌球员，下回合最多推荐 3 人。</span>
            ${activeCount ? `<button type="button" class="sp-reset-btn" data-act="senior-reset">重置条件</button>` : ""}
          </div>
          <button type="button" class="sp-dispatch-btn" ${s.ap < 1 ? "disabled" : ""} data-act="senior-dispatch">
            ${s.ap < 1 ? "本回合 AP 已用完" : '确认派遣 <span class="sp-ap-badge">1 AP</span>'}
          </button>
        </div>
      </form>
    </details>
    ${
      d.watched.length
        ? `<details class="ui-fold"><summary><span class="fold-left"><span>收藏名单</span><span class="tag amber">${d.watched.length} 人</span></span></summary>
            <div class="fold-body"><div class="sp-report-grid">${d.watched.map(player).join("")}</div></div>
          </details>`
        : ""
    }
    ${d.reports
      .map(
        (r, i) =>
          `<details class="ui-fold" ${i === 0 ? "open" : ""}><summary><span class="fold-left"><span>第 ${r.turn} 回合报告</span><span class="tag emerald">${r.ids.length} 人</span>${r.skippedRefuse ? `<span class="tag amber">已略过 ${r.skippedRefuse} 名拒签球星</span>` : ""}</span></summary>
            <div class="fold-body">${r.ids.length ? `<div class="sp-report-grid">${r.ids.map(player).join("")}</div>` : `<p class="card-desc" style="margin:0;">没有符合条件的球员${r.skippedRefuse ? `（有 ${r.skippedRefuse} 名声望落差过大球星已自动略过）` : ""}，请调整筛选条件。</p>`}</div>
          </details>`,
      )
      .join("")}
  </section>`;
}
