// 人脉卡只展示本轮事实，折叠、读档和重绘都不消耗联系次数。
function renderNetwork(s) {
  const d = s.director;
  const block = agencyContactBlock(s) ||
    (s.gameOver || s.round === 12 ? "本轮不能联系" : s.ap < 1 ? "AP 不足" : "");
  const relations = Object.entries<number>(d.relations);
  const clients = Engine.agencies.map(() => []);
  for (const p of Engine.allMarketTargets(s)) clients[Engine.agencyOf(p)].push(p.name);

  function agencyCard(name: string, index: number) {
    const favor = s.career.director.agents[index];
    const unlocked = favor >= agencyPerkThreshold;
    const dots = Array.from({ length: agencyPerkThreshold }, (_, i) =>
      `<i class="${i < favor ? "on" : ""}"></i>`,
    ).join("");
    const labels = clients[index]
      .map((client) => `<span class="agency-client">${esc(client)}</span>`)
      .join("");
    const hint = unlocked
      ? "旗下佣金 75 折 · 推荐报告 · 截止日 1 小时加急"
      : `再联系 ${agencyPerkThreshold - favor} 次解锁特权`;
    return `<article class="agency-card${unlocked ? " unlocked" : ""}">
      <div class="network-line">
        <strong>${esc(name)} <span class="agency-dots" aria-hidden="true">${dots}</span></strong>
        <span class="tag ${unlocked ? "emerald" : "royal"}">好感 ${favor}${unlocked ? " · 特权已解锁" : ""}</span>
      </div>
      <div class="agency-clients" aria-label="旗下球员">${labels || "暂无旗下球员"}</div>
      <div class="agency-action">
        <span>${hint}</span>
        <button type="button" class="mini-btn pri" data-act="agency" data-id="${index}"
          aria-label="联系${esc(name)} · 1 AP" ${block ? "disabled" : ""}>联系 · 1 AP</button>
      </div>
    </article>`;
  }

  function diplomacyCard([name, score]: [string, number]) {
    // 拒谈优先于加价，两者不能同时展示为可执行的转会条件。
    let level = "neutral";
    let label = "普通往来";
    let detail = "按常规条件谈判";
    if (score <= -40) {
      level = "blocked";
      label = "拒谈";
      detail = "关系破裂，拒绝转会谈判";
    } else if (score <= -20) {
      level = "rival";
      label = "世仇";
      detail = "买人加价 30%";
    } else if (score >= 20) {
      level = "ally";
      label = "卫星队";
      detail = "外租优先首发，U21 优先推荐，购入 U21 享九折";
    }
    const value = score < 0 ? "−" + Math.abs(score) : "+" + score;
    return `<article class="diplomacy-card" data-level="${level}">
      <div class="network-line">
        <strong>${esc(name)}</strong>
        <span class="tag">${label} ${value}</span>
      </div>
      <span>${detail}</span>
    </article>`;
  }

  const panel = `<details class="card royal-top network-panel" data-fold="network">
    <summary><span class="network-summary">
      <span>${icon("users")} 经纪人与俱乐部关系</span>
      <span class="tag royal">${Engine.agencies.length} 机构 · ${relations.length} 外交</span>
    </span></summary>
    <div class="network-line">
      <strong>经纪公司</strong>
      <span class="tag ${block ? "amber" : "emerald"}">${block || "本轮可联系 1 家"}</span>
    </div>
    <p class="card-desc">好感 ≥${agencyPerkThreshold} 解锁旗下佣金 75 折、推荐报告和截止日 1 小时加急。</p>
    <div class="agency-grid">${Engine.agencies.map(agencyCard).join("")}</div>
    <div class="network-line">
      <strong>俱乐部外交</strong><span class="tag">跨季保留</span>
    </div>
    ${relations.length
      ? `<div class="diplomacy-grid">${relations.map(diplomacyCard).join("")}</div>`
      : '<p class="card-desc">暂无俱乐部往来记录</p>'}
  </details>`;

  const poach = d.poach;
  const poaching = poach ? `<section class="card rose-top network-poach">
    <div class="network-line">
      <strong>豪门挖角</strong><span class="tag rose">T09 限时决定</span>
    </div>
    <p class="card-desc">${poach.scout ? "首席球探" : "主帅"} <b>${esc(poach.name)}</b> 收到邀约。下回合前未挽留将自动放行。</p>
    <div class="btn-row">
      <button type="button" class="mini-btn pri" data-act="poach" data-kind="stay"
        ${Engine.usableCash(s) < poachRetentionFee ? "disabled" : ""}>挽留 €${poachRetentionFee}M</button>
      <button type="button" class="mini-btn warn" data-act="poach" data-kind="leave">放行 +€${poach.fee}M 赔偿</button>
    </div>
  </section>` : "";

  // 每份第三方报价绑定原球员 ID，二转收益按账本同样的十分之一百万欧元精度预览。
  const offers = s.world.former.filter((p) => p.resale?.offer).map((p) => {
    const { offer, price, share, bidder } = p.resale;
    const portion = round1(offer * share);
    const id = esc(p.player_id);
    return `<section class="card amber-top network-former">
      <div class="network-line">
        <strong>旧将第三方报价 · ${esc(p.name)}</strong>
        <span class="tag amber">报价 €${offer}M</span>
      </div>
      <p class="card-desc">${esc(bidder || "第三方")}求购。若不回购，T11 自动结算二转分成，预计 +€${portion}M。</p>
      <div class="btn-row">
        <button type="button" class="mini-btn pri" data-act="former" data-id="${id}" data-kind="buy">优先回购 €${price}M</button>
        <button type="button" class="mini-btn warn" data-act="former" data-id="${id}" data-kind="share">领取二转 ${round1(share * 100)}%</button>
      </div>
    </section>`;
  }).join("");

  const players = d.internationals;
  const returns = players?.length ? `<details class="card network-internationals" data-fold="internationals">
    <summary><span class="network-summary">
      <span>第 ${players[0].season} 季 · 国脚名单</span>
      <span class="tag emerald">${players.length} 人归队</span>
    </span></summary>
    ${players.map((p) => `<div class="network-line">
        <strong>${esc(p.name)}</strong>
        <span class="tag ${p.injured ? "rose" : "emerald"}">${p.injured ? "带伤归队" : "归队"}${p.boost ? " · 身价 +" + p.boost + "%" : ""}</span>
      </div>`).join("")}
  </details>` : "";
  return panel + poaching + offers + returns;
}

function renderTour(s) {
  if (s.round !== 2 || !s.coach) return "";
  const tour = s.director.tour;
  if (tour?.done)
    return `<div class="card">已完成 ${tour.name} · 体能 ${tour.fitness}% · 备战 ${tour.prep}</div>`;
  if (tour) {
    const [title, ...choices] = Engine.tourStories[tour.story];
    return `<section class="card"><strong>${title}</strong>
      ${choices.map((label, i) => `<button class="choice-btn" data-act="tour-event" data-id="${i}">${label}</button>`).join("")}
    </section>`;
  }
  return `<section class="card emerald-top">
    <div class="card-title">季前巡回 · ${esc(s.coach.name)}</div>
    ${
      s.director.hired === s.season
        ? ""
        : `<details><summary>留任现帅或先改聘主帅</summary>
      ${Engine.coachMarket(s)
        .slice(0, 3)
        .map(
          (
            c,
          ) => `<button class="choice-btn" data-act="pre-coach" data-id="${esc(c.coach_id)}">
        聘用 ${esc(c.name)} · €${round1(c.asking_wage_m_year + (s.coach.release_clause_m || 0))}M
        <small>${Engine.tacticalFamily(c.tactic)} · 适配 ${Math.round(Engine.tacticFit({ ...s, coach: c }) * 100)}% · 夺权倾向 ${c.initial_power >= 55 ? "强" : c.initial_power >= 35 ? "中" : "弱"}</small>
      </button>`,
        )
        .join("")}
    </details>`
    }
    ${Engine.tours
      .map((route, i) => {
        const { income, star } = Engine.tourPrice(s, i);
        return `<button class="choice-btn" data-act="tour" data-id="${i}">
        ${route.name} · +€${income}M
        <small>备战 ${route.prep} · 体能 ${route.fitness}% ${star ? " · " + esc(star) + " 带动球衣销量" : ""}</small>
      </button>`;
      })
      .join("")}
  </section>`;
}

// 一个存档共用一份草稿。切换入口或收藏时可恢复筛选，不把未提交条件写进存档。
const seniorDrafts = new WeakMap<object, SeniorQuery>();

function seniorSummary(q: SeniorQuery) {
  const age =
    q.minAge != null && q.maxAge != null
      ? `${q.minAge}–${q.maxAge} 岁`
      : q.minAge != null
        ? `${q.minAge} 岁起`
        : q.maxAge != null
          ? `${q.maxAge} 岁以下`
          : "";
  return (
    [
      q.position,
      q.tactic,
      q.league,
      age,
      q.fee != null ? `报价 ≤ €${q.fee}M` : "",
      q.wage != null ? `周薪 ≤ €${q.wage}K` : "",
    ]
      .filter(Boolean)
      .join(" · ") || "不限条件"
  );
}

function seniorApBlock(s) {
  if (s.gameOver || s.round === 12) return "当前阶段不可行动";
  return s.ap < 1 ? "AP 不足" : "";
}

function seniorPreset(q: SeniorQuery) {
  return [q.minAge, q.maxAge].join(",");
}

// 金额步长只约束 H5 输入，保留原有接口按球员实际报价精确筛选的能力。
function seniorFormError(q: SeniorQuery) {
  const error = seniorQueryError(q);
  if (error) return error;
  if (q.fee != null && q.fee % 0.5 !== 0) return "报价上限请按 €0.5M 递增";
  if (q.wage != null && q.wage % 5 !== 0) return "周薪上限请按 €5K 递增";
  return "";
}

function syncSeniorForm(s, form: HTMLFormElement) {
  const q: SeniorQuery = {};
  // 空白表示不限。输入 0 则必须保留零预算，不能被当成空白。
  new FormData(form).forEach((value, key) => {
    if (value !== "")
      q[key] = ["minAge", "maxAge", "fee", "wage"].includes(key)
        ? Number(value)
        : value;
  });
  seniorDrafts.set(s, q);
  const panel = form.closest(".senior-panel");
  panel.querySelector(".senior-summary").textContent = seniorSummary(q);
  for (const button of form.querySelectorAll<HTMLButtonElement>(
    "[data-field], [data-age-preset]",
  )) {
    const { field, value, agePreset } = button.dataset;
    const picked = field
      ? (q[field] ?? "") === value
      : agePreset === seniorPreset(q);
    button.setAttribute("aria-pressed", String(picked));
  }

  // 浏览器会把只输入负号等未完成数字读作空值，不能当成「不限」提交。
  const error =
    seniorFormError(q) ||
    (form.checkValidity() ? "" : "请输入有效的年龄和金额");
  const message = form.querySelector<HTMLElement>(".senior-error");
  message.hidden = !error;
  message.textContent = error;
  for (const control of form.querySelectorAll<HTMLInputElement>(
    'input[type="number"]',
  )) {
    const inverted = control.name.endsWith("Age") && q.minAge > q.maxAge;
    control.setAttribute(
      "aria-invalid",
      String(inverted || !control.validity.valid),
    );
  }
  form.querySelector<HTMLButtonElement>('[data-act="senior-reset"]').hidden =
    !error && !Object.keys(q).length;
  const blocked = error || seniorApBlock(s);
  form.querySelector<HTMLButtonElement>(
    '[data-act="senior-dispatch"]',
  ).disabled = !!blocked;
  return blocked ? null : q;
}

function editSeniorForm(s, el: HTMLElement) {
  const panel = el.closest(".senior-panel");
  const form = panel.querySelector<HTMLFormElement>(".senior-form");
  const field = (name: string) =>
    form.elements.namedItem(name) as HTMLInputElement;
  const { act, value, agePreset, report } = el.dataset;
  if (act === "senior-pick") {
    field(el.dataset.field).value = value;
  } else if (act === "senior-age") {
    const [lo, hi] = agePreset.split(",");
    const clear = field("minAge").value === lo && field("maxAge").value === hi;
    field("minAge").value = clear ? "" : lo;
    field("maxAge").value = clear ? "" : hi;
  } else {
    // 重置或从空报告恢复条件只改表单，不触发派遣，也不清空历史。
    const q =
      act === "senior-retry" ? s.director.reports[Number(report)].q : {};
    for (const input of form.querySelectorAll<HTMLInputElement>("[name]"))
      input.value = q[input.name] ?? "";
    if (act === "senior-retry") {
      panel.querySelector<HTMLDetailsElement>(".senior-filter").open = true;
      form
        .querySelector<HTMLButtonElement>(".senior-position [aria-pressed]")
        .focus();
    }
  }
  syncSeniorForm(s, form);
}

function seniorFilter(s, entry: "ap" | "market") {
  const q = seniorDrafts.get(s) ?? {};
  const coach = Engine.tacticalFamily(s.coach?.tactic);
  const leagues = [...new Set(Engine.worldClubList(s).map((c) => c.league))];
  const error = seniorFormError(q);
  const block = seniorApBlock(s);
  const chips = (field: "position" | "tactic", label: string) => {
    const value = q[field] ?? "";
    return `<input type="hidden" name="${field}" value="${esc(value)}">
      <div class="senior-${field}" role="group" aria-label="${label}">
        ${["", ...Engine.seniorOptions[field]]
          .map((item) => {
            const fit = field === "tactic" && item && item === coach;
            return `<button type="button" data-act="senior-pick" data-field="${field}"
            data-value="${esc(item)}" aria-pressed="${value === item}"
            ${fit ? 'class="senior-coach"' : ""}>${esc(item || "不限")}</button>`;
          })
          .join("")}
      </div>`;
  };
  const presets = [
    ["16,23", "U23"],
    ["24,29", "当打"],
    ["30,", "30+老将"],
  ];
  const amount = (
    name: "fee" | "wage",
    label: string,
    step: number,
    unit: string,
  ) =>
    `<label>${label}<span class="senior-unit">
      <input type="number" name="${name}" value="${q[name] ?? ""}" min="0" step="${step}"
        inputmode="decimal" aria-label="${label} ${unit}"
        aria-describedby="senior-error-${entry}" placeholder="不限">
      <b>${unit}</b></span></label>`;
  return `<details class="senior-filter" data-fold="senior-filter-${entry}" ${entry === "ap" ? "open" : ""}>
    <summary><span>寻找即战力与老将 <small class="senior-summary">${esc(seniorSummary(q))}</small></span></summary>
    <form class="senior-form" novalidate>
      <div>位置${chips("position", "位置")}</div>
      <div>
        <div class="senior-label">战术风格
          <small>${coach ? "现帅 · " + esc(coach) : "暂无主帅"}</small>
        </div>
        ${chips("tactic", "战术风格")}
      </div>
      <div class="senior-mid">
        <label>目标联赛
          <select name="league">
            <option value="">不限联赛（全部 ${leagues.length} 个联赛）</option>
            ${leagues.map((league) => `<option value="${esc(league)}" ${q.league === league ? "selected" : ""}>${esc(league)}</option>`).join("")}
          </select>
        </label>
        <div>
          <div class="senior-label">年龄范围
            <span class="senior-presets">
              ${presets
                .map(
                  ([
                    range,
                    label,
                  ]) => `<button type="button" data-act="senior-age"
                data-age-preset="${range}" aria-pressed="${seniorPreset(q) === range}">${label}</button>`,
                )
                .join("")}
            </span>
          </div>
          <div class="senior-range">
            <input type="number" name="minAge" min="15" max="45" step="1" inputmode="numeric"
              value="${q.minAge ?? ""}" placeholder="最小" aria-label="最小年龄" aria-describedby="senior-error-${entry}">
            <span>–</span>
            <input type="number" name="maxAge" min="15" max="45" step="1" inputmode="numeric"
              value="${q.maxAge ?? ""}" placeholder="最大" aria-label="最大年龄" aria-describedby="senior-error-${entry}">
            <span>岁</span>
          </div>
        </div>
      </div>
      <div class="senior-budget">
        ${amount("fee", "报价上限", 0.5, "€M")}
        ${amount("wage", "周薪上限", 5, "€K")}
      </div>
      <p class="senior-error" id="senior-error-${entry}" role="alert" ${error ? "" : "hidden"}>${error}</p>
      <div class="senior-footer">
        <div>含未挂牌 · 下回合最多 3 人
          <button type="button" data-act="senior-reset" ${Object.keys(q).length ? "" : "hidden"}>重置条件</button>
        </div>
        <button type="submit" data-act="senior-dispatch" ${block || error ? "disabled" : ""}>
          ${block || "确认派遣"} <b>1 AP</b>
        </button>
      </div>
    </form>
  </details>`;
}

function inspectButton(t, block = "") {
  return `<button type="button" class="mini-btn" data-act="inspect-player" data-id="${esc(t.player_id)}"
    ${block ? "disabled" : ""}>实地考察 · ${block || "1 AP"}</button>`;
}

function seniorPlayer(s, id: string) {
  const t = Engine.getTargetDef(s, id);
  const watched = s.director.watched.includes(id);
  const watch = `<button type="button" class="mini-btn" data-act="watch-player"
    data-id="${esc(id)}" aria-pressed="${watched}">${watched ? "取消收藏" : "收藏"}</button>`;
  if (!t)
    return `<article class="senior-player">原目标已离开市场 · 不可谈 ${watched ? watch : ""}</article>`;

  // 俱乐部按当前效力队显示，旧报告的雇主发生变化后，不向原球队发起谈判。
  const member = Engine.worldMember(s, marketPerson(t));
  const club = member
    ? clubDisplayName(member.clubId, t.source_club_name)
    : t.source_club_name;
  const active = Engine.isTargetAvailable(s, id);
  const blocked =
    !active || powerStage(s) >= 3 || dealRestriction(s, 0) || s.audit;
  const status = blocked
    ? "不可谈"
    : Engine.isWindowOpen(s)
      ? "可谈"
      : "待开窗";
  const view = Engine.scoutView(s, t);
  const fit = !s.coach
    ? "暂无主帅"
    : Engine.fitsSystem(t, s.coach.tactic)
      ? "契合现帅"
      : "需磨合";
  return `<article class="senior-player">
    <div class="senior-name"><strong>${esc(t.name)}</strong>
      <span class="tag ${status === "可谈" ? "emerald" : ""}">${status}</span>
    </div>
    <div>${esc(club)} · ${member?.player.age ?? t.age} 岁 · ${esc(t.position)} · ${fit}</div>
    <div class="senior-ratings">能力 <b>${view.ability}</b> · 潜力 <b>${view.potential}</b></div>
    <div>报价 €${Engine.effectiveAskingFee(s, t)}M · 期薪 €${marketWage(s, t.desired_wage_k)}K</div>
    <small>${esc(view.note)}</small>
    <div class="btn-row">
      ${watch}
      ${active && !view.known ? inspectButton(t, seniorApBlock(s)) : ""}
      ${status === "可谈" ? `<button type="button" class="mini-btn pri" data-act="start-buy" data-id="${esc(id)}">谈判</button>` : ""}
    </div>
  </article>`;
}

// 市场优先展示最新报告，AP 抽屉优先填写委托。两处都读取同一份业务状态。
function seniorPanel(s, entry: "ap" | "market") {
  const d = s.director;
  const grid = (ids: string[]) =>
    `<div class="senior-grid">${ids.map((id) => seniorPlayer(s, id)).join("")}</div>`;
  const trips = d.trips
    .map(
      (trip) =>
        `<div class="senior-trip">${esc(seniorSummary(trip.q))} · 下回合交付</div>`,
    )
    .join("");
  const reports = d.reports
    .map(
      (r, index) =>
        `<details class="senior-report" data-fold="senior-report-${entry}-${r.turn}-${d.reports.length - index}" ${index === 0 ? "open" : ""}>
      <summary><span>${index === 0 ? "最新报告 · " : ""}第 ${r.turn} 回合 · ${r.ids.length} 人</span></summary>
      <p>${esc(seniorSummary(r.q))}</p>
      ${
        r.ids.length
          ? grid(r.ids)
          : `<p>没有符合条件的球员。
        <button type="button" class="mini-btn" data-act="senior-retry" data-report="${index}">调整筛选条件</button></p>`
      }
    </details>`,
    )
    .join("");
  return `<section class="card emerald-top senior-panel" data-entry="${entry}">
    <header class="senior-head">
      <div><strong>一线队球探</strong> <span class="tag emerald">在途 ${d.trips.length}</span></div>
      <button type="button" data-act="toggle-fog" aria-pressed="${d.fog}">
        <span aria-hidden="true"></span>情报迷雾 · ${d.fog ? "开" : "关"}
      </button>
    </header>
    ${trips}
    ${seniorFilter(s, entry)}
    ${reports}
    <details class="senior-watch" data-fold="senior-watch-${entry}">
      <summary>收藏名单 · ${d.watched.length} 人</summary>
      ${d.watched.length ? grid(d.watched) : "<p>暂无收藏，可在球探报告里收藏球员。</p>"}
    </details>
  </section>`;
}
