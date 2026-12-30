// 只在独立弹窗里设置玩法，关闭后仍回到原来的联赛与选队位置。
const openingForm = {
  mode: "free" as CareerMode,
  clubId: "",
  applied: false,
  answer: undefined as number | undefined,
};

function selectOpeningClub(id: string) {
  openingForm.clubId = id;
  openingForm.applied = false;
  openingForm.answer = undefined;
}

function renderOpeningModal() {
  const { mode, clubId, applied, answer } = openingForm;
  const current = CAREER_MODES.find((m) => m.id === mode);
  const job = mode === "unemployed";
  const clubs = job
    ? jobVacancies()
    : CLUBS_DB.clubs.filter((c) => !careerEligibility(mode, c.club_id));
  const club = CLUB_BY_ID[clubId];
  const custom = mode === "custom" && club;
  const offer =
    applied && answer !== undefined ? interviewResult(clubId, answer) : null;
  const interview = applied ? jobInterview(clubId) : null;
  const modeOptions = CAREER_MODES.map(
    (m) =>
      `<option value="${m.id}" ${mode === m.id ? "selected" : ""}>${m.name}</option>`,
  ).join("");
  const teamOptions = clubs
    .map(
      (c) =>
        `<option value="${esc(c.club_id)}" ${c.club_id === clubId ? "selected" : ""}>${esc(c.league)} · ${esc(c.display_name)} · 声望 ${c.reputation}</option>`,
    )
    .join("");
  const rule = club && leagueRule(club.league);
  return `
    <div class="modal-head">
      <div class="modal-title">生涯设置</div>
      <button class="icon-btn" data-act="close-modal" aria-label="关闭">${icon("close")}</button>
    </div>
    <div class="modal-body scroll-thin">
      <section class="card navy-top form-stack">
        <label class="form-field">开局方式<select id="setup-mode" class="text-input" data-picker-title="选择开局方式">${modeOptions}</select></label>
        <p class="card-desc" style="margin:0;">${esc(current.description)}</p>
        <label class="form-field">${job ? "招聘职位" : "执教球队"}
          <select id="setup-club" class="text-input" data-picker-title="${job ? "选择招聘职位" : "选择执教球队"}">
            <option value="">${job ? "选择要申请的职位" : "选择符合条件的球队"}</option>
            ${teamOptions}
          </select>
        </label>
        ${club ? `<p class="card-desc" style="margin:0;">董事会目标 · ${esc(club.board.goal_label)}<br>${esc(club.league + " · " + rule.title)}　${esc(rule.summary)}</p>` : ""}
      </section>
      ${
        custom
          ? `
        <section class="card form-stack">
          <label class="form-field">预算（百万欧元）
            <input class="text-input" id="setup-budget" type="number" inputmode="numeric" required min="0" max="500" step="1" value="${Math.round(club.finance.transfer_budget_m)}">
          </label>
          <label class="form-field">老板性格
            <select id="setup-owner" class="text-input" data-picker-title="选择老板性格">
              ${Object.values(OWNER_ARCHETYPES)
                .map(
                  (owner) =>
                    `<option value="${owner.id}" ${owner.id === ownerArchetypeId(clubId) ? "selected" : ""}>${owner.name}</option>`,
                )
                .join("")}
            </select>
          </label>
          <label class="form-field">经营难度
            <select id="setup-challenge" class="text-input" data-picker-title="选择经营难度">
              <option value="easy">轻松 · 每轮 3 AP</option>
              <option value="normal" selected>标准 · 每轮 2 AP</option>
              <option value="hard">困难 · 每轮 1 AP</option>
            </select>
          </label>
        </section>`
          : ""
      }
      ${
        interview
          ? `
        <section class="card emerald-top">
          <div class="card-kicker"><span>俱乐部面试</span><span class="tag emerald">4 选 1</span></div>
          <div class="card-title">${esc(interview.question)}</div>
          ${
            offer?.ok
              ? ""
              : `<div class="choice-list">${interview.answers
                  .map(
                    (text, i) =>
                      `<button class="choice-btn" data-act="answer-job" data-index="${i}">${esc(text)}</button>`,
                  )
                  .join("")}</div>`
          }
          ${offer ? `<p class="card-desc" role="status" style="margin-top:7px;">${esc(offer.message)}</p>` : ""}
        </section>`
          : ""
      }
      ${
        job && !applied
          ? `<button class="cta-btn" data-act="apply-job" ${!club ? "disabled" : ""}>申请职位</button>`
          : `<button class="cta-btn" data-act="begin-opening" ${!club || (job && !offer?.ok) ? "disabled" : ""}>
           ${job ? "接受聘书" : "签约上任"}${club ? " · " + esc(club.display_name) : ""}
         </button>`
      }
    </div>`;
}

function submitOpening() {
  const { mode, clubId, answer } = openingForm;
  const options: CareerOptions = { mode };
  if (mode === "custom") {
    const budget = document.querySelector<HTMLInputElement>("#setup-budget");
    if (!budget.reportValidity()) return;
    options.budget = budget.valueAsNumber;
    options.owner =
      document.querySelector<HTMLSelectElement>("#setup-owner").value;
    options.challenge = document.querySelector<HTMLSelectElement>(
      "#setup-challenge",
    ).value as CareerOptions["challenge"];
  }
  if (mode === "unemployed") options.answer = answer;
  enterNewCareer(startCareer(clubId, options));
}

// 点击签约、双击球队和特殊开局都从这里保存，防止跨模式继承弹窗或旧的事件状态。
function enterNewCareer(state) {
  invalidateAI();
  state.eventIntensity = App.pref.eventIntensity || "normal";
  Object.assign(App, {
    state,
    screen: "game",
    tab: "inbox",
    transferSub: "pitch",
    opsSub: "infra",
    academySub: "camp",
    moreSub: "",
    boardSub: "relations",
    modal: null,
    apSub: null,
    seniorDraft: {
      position: "",
      tactic: "",
      league: "",
      minAge: "",
      maxAge: "",
      fee: "",
      wage: "",
      willingOnly: true,
    },
    seniorOpen: false,
    staffRoleKey: null,
    resetScroll: true,
    aiBusy: false,
  });
  GameStorage.save(state);
  render();
  if (!state.scenario) void narrateRound(state, App.aiConfig);
  showToast(
    state.scenario
      ? "已开启剧本挑战 " + state.scenario.title
      : "正式入职 " + state.clubName + " 体育总监！",
    "good",
  );
}

function renderCareerProgress(s) {
  const rule = leagueRule(s.league);
  const brief = careerBrief(s);
  return `<section class="card emerald-top">
    ${brief ? `<strong>${esc(brief)}</strong>` : ""}
    <div class="card-kicker"><span>${esc(s.league + " · " + rule.title)}</span></div>
    <p class="card-desc">${esc(rule.summary)}</p>
    <p class="card-desc">${esc(leagueProgress(s))}</p>
  </section>`;
}
