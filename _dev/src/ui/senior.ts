function renderNetwork(s) {
  const d = s.director;
  const poach = d.poach;
  return `${
    d.internationals?.length
      ? `<details class="card"><summary>第 ${d.internationals[0].season} 季 · 国脚名单</summary>
  ${d.internationals.map((p) => `<p>${esc(p.name)} · ${p.injured ? "受伤" : "归队"}${p.boost ? " · 身价 +" + p.boost + "%" : ""}</p>`).join("")}</details>`
      : ""
  }
  <details class="card"><summary>经纪人与俱乐部关系</summary>
    ${Engine.agencies
      .map((name, i) => {
        const names = Engine.allMarketTargets(s).filter(
          (t) => Engine.agencyOf(t) === i,
        );
        return `<p class="card-desc">${name} · 好感 ${s.career.director.agents[i]}<br>
        ${esc(names.map((p) => p.name).join("、"))}
        <button class="mini-btn" data-act="agency" data-id="${i}">联系 · 1 AP</button></p>`;
      })
      .join("")}
    ${Object.entries(d.relations)
      .map(
        ([name, v]) =>
          `<p>${esc(name)} · ${Number(v) >= 20 ? "卫星队" : Number(v) <= -20 ? "世仇" : "往来"} ${v}</p>`,
      )
      .join("")}
  </details>
  ${
    poach
      ? `<section class="card">豪门挖角 · ${esc(poach.name)}
    <button class="mini-btn" data-act="poach" data-kind="stay">挽留 €3M</button>
    <button class="mini-btn" data-act="poach" data-kind="leave">放行 +€${poach.fee}M</button>
  </section>`
      : ""
  }
  ${s.world.former
    .filter((p) => p.resale?.offer)
    .map(
      (
        p,
      ) => `<section class="card">${esc(p.name)} · 第三方报价 €${p.resale.offer}M
    <button class="mini-btn" data-act="former" data-id="${p.player_id}" data-kind="buy">回购 €${p.resale.price}M</button>
    <button class="mini-btn" data-act="former" data-id="${p.player_id}">领取二转 ${Math.round(p.resale.share * 100)}%</button>
  </section>`,
    )
    .join("")}`;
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

function inspectButton(t) {
  return `<button class="mini-btn" data-act="inspect-player" data-id="${esc(t.player_id)}">实地考察 · 1 AP</button>`;
}

// 市场与办公室共用同一份委托表单和报告。
function seniorPanel(s) {
  const d = s.director;
  const options = (name, label) => `<label>${label}
    <select name="${name}" style="width:100%">
      <option value="">不限</option>
      ${Engine.seniorOptions[name].map((x) => `<option>${esc(x)}</option>`).join("")}
    </select></label>`;
  const number = (name, label) => `<label>${label}
    <input type="number" name="${name}" min="0" step="${name.endsWith("Age") ? 1 : 0.1}" placeholder="不限" style="width:100%">
    </label>`;
  const player = (id) => {
    const t = Engine.getTargetDef(s, id);
    if (!t) return "<p>原目标已离开市场</p>";
    const view = Engine.scoutView(s, t);
    const active = Engine.isTargetAvailable(s, id);
    return `<div class="row-item"><div class="row-left">
      <strong>${esc(t.name)} · ${t.age}岁 ${esc(t.position)}</strong>
      <small>${esc(t.source_club_name)} · 能力 ${view.ability} / 潜力 ${view.potential}</small>
      <small>报价 €${Engine.effectiveAskingFee(s, t)}M · 期薪 €${marketWage(s, t.desired_wage_k)}K</small>
      <small>${Engine.fitsSystem(t, s.coach?.tactic) ? "适合现体系" : "需磨合"} · ${esc(view.note)}</small>
      <div class="btn-row">
        <button class="mini-btn" data-act="watch-player" data-id="${id}">${d.watched.includes(id) ? "取消收藏" : "收藏"}</button>
        ${active && !view.known ? inspectButton(t) : ""}
        ${active && Engine.isWindowOpen(s) ? `<button class="mini-btn pri" data-act="start-buy" data-id="${id}">谈判</button>` : active ? "待开窗" : "不可谈"}
      </div></div></div>`;
  };
  return `<section class="card emerald-top">
    <div class="card-kicker">一线队球探 · 在途 ${d.trips.length}
    <button class="mini-btn" data-act="toggle-fog">情报迷雾 · ${d.fog ? "开" : "关"}</button></div>
    <details><summary>寻找即战力与老将</summary>
      <form onsubmit="return false">
        <div class="grid-2">
          ${options("position", "位置")}${options("league", "联赛")}
          ${number("minAge", "最小年龄")}${number("maxAge", "最大年龄")}
          ${number("fee", "报价上限 €M")}${number("wage", "周薪上限 €K")}
          ${options("tactic", "战术风格")}
        </div>
        <p class="card-desc">含未挂牌球员，下回合最多推荐 3 人。</p>
        <button type="button" class="mini-btn pri block" data-act="senior-dispatch">确认派遣 · 1 AP</button>
      </form>
    </details>
    ${d.watched.length ? `<details><summary>收藏 · ${d.watched.length}</summary>${d.watched.map(player).join("")}</details>` : ""}
    ${d.reports
      .map(
        (
          r,
          i,
        ) => `<details ${i === 0 ? "open" : ""}><summary>第 ${r.turn} 回合报告 · ${r.ids.length} 人</summary>
      ${r.ids.map(player).join("") || "没有符合条件的球员，请调整筛选条件。"}</details>`,
      )
      .join("")}
  </section>`;
}
