// 复用手机端卡片和事件委托，展示可见报告，不输出隐藏档位。
function careerButton(action, label, index = 0) {
  return (
    '<button class="mini-btn" data-act="career-' +
    action +
    '" data-index="' +
    index +
    '">' +
    esc(label) +
    "</button>"
  );
}
function academyPanel(s) {
  const w = s.world;
  const cap = academySizes[w.level];
  function row(p, i, candidate) {
    const loan = p.loan;
    const buttons = candidate
      ? careerButton("keep", "留队", i) +
        careerButton("first", "提拔", i) +
        careerButton("drop", "放弃", i)
      : loan
        ? careerButton("recall", "尝试召回", i)
        : careerButton("focus", p.focus ? "取消重点" : "重点培养", i) +
          careerButton("promote", "提拔", i) +
          careerButton("loan", "外租", i) +
          careerButton("release", "解约", i);
    return `<div class="career-row">
 <strong>${esc(p.name)} <span class="tag">${p.age} 岁 · ${esc(p.position)}</span></strong>
 <p class="mono">能力 ${p.ability} / 潜力 ${prospectPotentialText(p)} · 周薪 €${p.wage_k}K</p>
 <p>${esc(scoutReport(p))}</p>
 ${loan ? `<p class="mono">母队承担 ${Math.round(loan.share * 100)}% · ${loan.results.join(" / ") || "外租进行中"}</p>` : ""}
 <div class="btn-row">${buttons}${!candidate && p.profile.clue && !p.profile.trial ? careerButton("trial", "专项试训") : ""}</div></div>`;
  }
  const upgradeCost = w.level * 5 * (w.contracts?.building ? 0.8 : 1);
  const upgradeLabel =
    "升级 €" +
    upgradeCost +
    "M" +
    (w.contracts?.building ? "（分期条款 −20%）" : "");
  const firstTeamLoans = (s.loanedPlayers || []).length;
  return `<div class="card emerald-top career-panel sp-card">
 <div class="card-head"><strong>青训中心 · Lv.${w.level}</strong>${w.level < 5 ? careerButton("upgrade", upgradeLabel) : '<span class="tag emerald">已满级</span>'}</div>
 <div class="kv-grid mono">
   <div class="kv-box"><span>青年队名额</span><strong>${w.youth.length}/${cap * 2}</strong></div>
   <div class="kv-box"><span>重点培养</span><strong>${w.youth.filter((p) => p.focus).length}/${Math.ceil(cap / 3)}</strong></div>
 </div>
 <p class="mono">可用 €${usableCash(s)}M · 周薪余量 ${wageRoom(s) < 0 ? `−€${Math.abs(wageRoom(s))}` : `€${wageRoom(s)}`}K · 签约免转会费${firstTeamLoans ? ` · 一线队外租 ${firstTeamLoans} 人（转会页可统一查看）` : ""}</p>
 <p>外租至季末，各付一半工资。满一回合且出场不足两个阶段可召回，召回需承诺出场。</p>
 ${w.legacy ? "<p>旧存档兼容：原有青训新星已纳入统一青训流程。</p>" : ""}
 <details class="ui-fold" open><summary><span class="fold-left"><span>本季招新</span><span class="tag emerald">${academyList(s).length} 人</span></span></summary><div class="fold-body">${academyList(s).length ? academyList(s).map((p, i) => row(p, i, true)).join("") : '<p style="margin:0;">本季招新名额已处理完毕。</p>'}</div></details>
 <details class="ui-fold" open><summary><span class="fold-left"><span>培养名单</span><span class="tag royal">${w.youth.length} 人</span></span></summary><div class="fold-body">${w.youth.length ? w.youth.map((p, i) => row(p, i, false)).join("") : '<p style="margin:0;">青年队暂无培养球员，可从上方招新留队。</p>'}</div></details></div>`;
}
function settingsAI(cfg) {
  return `<div class="career-panel form-stack" style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line);">
  <label class="form-field">剧情模式
  <select class="text-input" id="cfg-mode" data-picker-title="选择剧情模式">
  ${["离线 · 本地直接展示", "混合 · 对话和精选事件", "深度 · 导演、成长与报价"]
    .map((label, i) => {
      const mode = ["offline", "mixed", "deep"][i];
      return (
        '<option value="' +
        mode +
        '" ' +
        (mode === cfg.mode ? "selected" : "") +
        ">" +
        label +
        "</option>"
      );
    })
    .join("")}</select></label>
  <details class="ui-fold"><summary><span class="fold-left"><span>连接设置 · AI 接口</span><span class="tag">BYOK 可选</span></span></summary>
  <div class="fold-body form-stack">
    <p style="margin:0;">在线模式会向所选接口发送相关游戏事实和对话。自动适配模型参数，兼容设置在本机保留 7 天。</p>
    <input class="text-input" id="cfg-url" value="${esc(cfg.baseUrl)}" placeholder="API 地址">
    <input class="text-input" id="cfg-model" value="${esc(cfg.model)}" placeholder="模型">
    <input class="text-input" type="password" id="cfg-key" value="${esc(cfg.apiKey)}" placeholder="API Key">
    <button class="mini-btn" data-act="ai-test">测试连接</button>
  </div></details>
  <button class="mini-btn pri block" data-act="ai-cfg-save">保存模式和连接</button></div>`;
}
// 只渲染当前页，翻页从完整档案读取，不受运行时保留季数限制。
const memoryPageSize = 30;
function readableMemorySummary(s, topic = "全部", page = 0, panel = "memory") {
  const memory = collectMemory(s).memory;
  const rows = topic === "全部" ? memory : memory.filter(f => memoryTopic(f.kind) === topic);
  const end = rows.length - page * memoryPageSize;
  const lines = rows.slice(Math.max(0, end - memoryPageSize), end).reverse()
    .map(
      (f) =>
        `S${f.season || s.season} T${String(((f.turn || 1) - 1) % 12 + 1).padStart(2, "0")} · [${f.kind || f.section || "记录"}] ${String(f.text || "").replace(/[\r\n]+/g, " ")}`,
    );
  const openPromises = (s.world?.promises || []).filter(
    (q) => q.status === "进行中",
  ).length;
  const openEvents = (s.inboxEvents || []).length;
  const total = Math.max(1, Math.ceil(rows.length / memoryPageSize));
  const header = `共 ${rows.length} 条 · 第 ${page + 1}/${total} 页${openPromises ? ` · 进行中承诺 ${openPromises} 项` : ""}${openEvents ? ` · 待办 ${openEvents} 项` : ""}`;
  return `<div class="small">${esc(header)}</div>
    <div class="btn-row">
      ${page ? careerButton(panel, "上一页", page - 1) : ""}
      ${page + 1 < total ? careerButton(panel, "下一页", page + 1) : ""}
    </div>
    <pre class="career-pre">${esc(lines.join("\n\n") || "暂无历史记录。")}</pre>`;
}
// 本地历史和名人堂共用完整记忆，每次只渲染当前页。
function memoryBrowser(s, panel = "memory") {
  return `<div class="fold-body form-stack">
    <select id="${panel}-topic" class="text-input" aria-label="按类别筛选记忆">
      ${memoryTopics.map(topic => `<option>${topic}</option>`).join("")}
    </select>
    <div id="${panel}-page">${readableMemorySummary(s, "全部", 0, panel)}</div>
  </div>`;
}
function memoryPanel(s) {
  return `<div class="career-panel sp-card" style="margin-bottom:8px;">
  <div class="card-head"><strong>本地历史 · Markdown</strong>${careerButton("retry", "重新保存")}</div>
  <p id="memory-status" style="margin:0;">${esc(journalStatus(s))}</p>
  <details class="ui-fold"><summary><span class="fold-left"><span>查找对话原话</span><span class="tag royal">${s.chatLog.length} 条</span></span></summary>
  <div class="fold-body form-stack">
    <input id="history-word" class="text-input" placeholder="关键词">
    <select id="history-person" class="text-input" data-picker-title="按人物筛选对话原话"><option value="">全部人物</option>
    ${[...s.squad, ...s.world.youth, ...s.world.former].map((p) => '<option value="' + esc(personKey(p)) + '">' + esc(p.name) + "</option>").join("")}
    ${AI_PERSONAS.map((p) => '<option value="' + p.id + '">' + esc(p.role) + "</option>").join("")}</select>
    <div class="grid-2">
      <input id="history-season" class="text-input" type="number" inputmode="numeric" placeholder="赛季">
      <input id="history-round" class="text-input" type="number" inputmode="numeric" placeholder="回合">
    </div>
    ${careerButton("search", "查找原话")}
    <div id="history-results"></div>
  </div></details>
  <details class="ui-fold"><summary><span class="fold-left"><span>长期记忆 · 俱乐部历史</span></span></summary>
    ${memoryBrowser(s)}
  </details></div>`;
}
// 预览属于当前页面会话，异步序号不随草案存档。
let talkRequest = 0;
function draftCurrent(s, draft) {
  if (draft.version !== s.world.revision || draft.turn !== absTurn(s))
    return false;
  if (draft.term === "前四")
    return !!draft.coach_id && draft.coach_id === s.coach?.coach_id;
  const target = findPlayer(s, draft.pid);
  return !!target && draft.people.includes(personKey(target));
}
function draftControls(s) {
  const draft = s.world.draft;
  if (!draft) return "";
  return `<div class="feedback-box" style="margin:2px 0 0;">
    <div style="font-weight:700;color:var(--navy);">${esc(draft.details)}</div>
    ${draftCurrent(s, draft) ? "" : `<div style="color:var(--rose);margin-top:3px;">草案已失效，请重新预览</div>`}
    <div class="btn-row">
      ${draftCurrent(s, draft) ? careerButton("confirm", "确认条款") : ""}
      ${careerButton("cancel", "取消草案")}
    </div>
  </div>`;
}
function careerPanel(s) {
  const w = s.world;
  const people = [...s.squad, ...w.youth, ...w.former];
  return `<section class="card navy-top career-panel sp-card">
 <div class="card-head"><strong>${esc(w.theme)}</strong><span class="tag royal">${s.round < 6 ? "开局" : s.round < 12 ? "推进中" : "赛季审计"}</span></div>
 <p style="margin:0;">${esc(w.effect)} · 目标 ${esc(w.goal)}</p>
 <details class="ui-fold"><summary><span class="fold-left"><span>俱乐部与球员履历 · 名人堂</span><span class="tag">${people.length} 人</span></span></summary>
 <div class="fold-body">
 ${people
   .map(
     (
       p,
     ) => `<details class="ui-fold"><summary><span class="fold-left"><span>${esc(p.name)}</span><span class="tag ${w.hall.includes(personKey(p)) ? "amber" : ""}">${w.hall.includes(personKey(p)) ? "名人堂" : p.retired ? "退役" : w.former.includes(p) ? "旧将" : esc(p.position)}</span></span></summary>
 <div class="fold-body">
 <p style="margin:0;">${esc(scoutReport(p))} · 关系 ${p.profile?.bond || 0} · 估计参赛 ${p.profile?.played || 0} 个阶段</p>
 ${s.squad.includes(p) && p.profile?.clue && !p.profile.trial ? `<div class="btn-row">${careerButton("senior-trial", "专项试训", s.squad.indexOf(p))}</div>` : ""}
 ${w.facts
   .filter((f) => f.person === personKey(p))
   .map((f) => "<p>" + esc(factLine(f)) + "</p>")
   .join("")}
 ${p.retired && p.profile.played && !w.hall.includes(personKey(p)) ? `<div class="btn-row">${careerButton("hall", "提名名人堂", w.former.indexOf(p))}</div>` : ""}</div></details>`,
   )
   .join("")}
  <details class="ui-fold"><summary><span class="fold-left"><span>全部历史</span></span></summary>
    ${memoryBrowser(s, "club-memory")}
  </details></div></details>
 <details class="ui-fold"><summary><span class="fold-left"><span>承诺与谈判</span><span class="tag ${w.promises.filter((q) => q.status === "进行中").length ? "amber" : ""}">${w.promises.filter((q) => q.status === "进行中").length} 项待履行</span></span></summary>
 <div class="fold-body form-stack">
 ${w.promises.map((q) => `<div class="row-item sub"><div class="row-left"><strong>${esc(q.name)} <span class="tag ${q.status === "进行中" ? "amber" : "emerald"}">${esc(q.status)}</span></strong><small>${esc(q.condition)} · 期限 T${q.due}</small></div></div>`).join("")}
 <select class="text-input" id="promise-player" data-picker-title="选择谈判球员">${s.squad.map((p, i) => '<option value="' + i + '"' + (p.player_id === w.draft?.pid ? " selected" : "") + ">" + esc(p.name) + "</option>").join("")}</select>
 <input class="text-input" id="promise-text" placeholder="例如，夺冠后明夏降低解约金"/>
 <div class="btn-row" style="margin-top:0;">${careerButton("parse", "预览自由条款")}${talkTerms.map((v, i) => careerButton("term", v, i)).join("")}</div>
 <div id="promise-preview">${draftControls(s)}</div></div></details></section>`;
}
async function careerClick(s, action, i) {
  if (action === "memory" || action === "club-memory") {
    const topic = (document.getElementById(action + "-topic") as HTMLSelectElement).value;
    document.getElementById(action + "-page").innerHTML = readableMemorySummary(s, topic, i, action);
    return;
  }
  if (action === "retry") return scheduleJournal(s);
  if (action === "search") {
    const input = (k) =>
      (document.getElementById("history-" + k) as HTMLInputElement).value;
    const matches = searchMessages(
      s,
      input("word"),
      input("person"),
      input("season"),
      input("round"),
    );
    document.getElementById("history-results").innerHTML =
      matches
        .map((m) => {
          const nearby = s.chatLog
            .slice(Math.max(0, m.id - 3), m.id + 2)
            .filter((x) => x.conversation === m.conversation);
          return (
            `<details class="ui-fold"><summary><span class="fold-left"><span>${esc("S" + m.season + " T" + m.round + " · " + m.text)}</span></span></summary><div class="fold-body">` +
            nearby
              .map(
                (x) =>
                  "<p style=\"margin:0;\">" + esc((x.speaker || x.side) + " · " + x.text) + "</p>",
              )
              .join("") +
            "</div></details>"
          );
        })
        .join("") || "没有匹配的对话";
    return;
  }
  if (action === "hall")
    return runAction(() => ({ ok: induct(s, i), message: "名人堂名单已更新" }));
  if (action === "cancel" || action === "confirm") {
    talkRequest++;
    const draft = s.world.draft;
    if (!draft) return;
    return runAction(() => {
      const result =
        action === "cancel"
          ? { ok: true, message: "已撤销草案" }
          : confirmTalk(s, {
              ...draft,
              token: draftCurrent(s, draft) ? storyToken(s) : "",
            });
      if (result.ok) delete s.world.draft;
      appendMessage(
        s,
        { side: "ai", text: result.message },
        "谈判",
        draft.people,
        draft.session,
      );
      return result;
    });
  }
  if (action === "parse" || action === "term") {
    const box = document.getElementById("promise-preview");
    const selector = document.getElementById(
      "promise-player",
    ) as HTMLSelectElement;
    const player = s.squad[Number(selector.value)];
    const input = (
      document.getElementById("promise-text") as HTMLInputElement
    ).value.trim();
    if (action === "parse" && !input) {
      showToast("请先输入谈判条款", "warn");
      return;
    }
    const request = ++talkRequest;
    // 先保留原话，条款解析后再将双方消息关联到真实签约人。
    const original = appendMessage(
      s,
      { side: "user", text: action === "term" ? talkTerms[i] : input },
      "谈判",
    );
    GameStorage.save(s);
    const version = storyToken(s);
    // 同一回合也可能连续切人或选择预设，成功和失败都只能更新最后一次预览。
    const current = () =>
      request === talkRequest &&
      box.isConnected &&
      stillCurrent(s, version) &&
      s.squad[Number(selector.value)] === player;
    try {
      const offer =
        action === "term"
          ? offerTalk(s, player, talkTerms[i])
          : await parseTalk(s, player, input, App.aiConfig);
      if (!current()) return;
      const target =
        offer?.term === "前四" ? "coach:" + offer.coach_id : personKey(player);
      const people = [target];
      const session = "谈判-" + target;
      original.people = people;
      original.conversation = session;
      indexMessage(journalState(s), original, people);
      delete s.world.draft;
      if (offer) {
        const name = offer.term === "前四" ? s.coach.name : player.name;
        s.world.draft = {
          ...offer,
          details: name + " · " + offer.details,
          people,
          session,
          turn: absTurn(s),
          version: s.world.revision,
        };
      }
      const reason = "无法完整解析，请选择预设条款";
      appendMessage(
        s,
        { side: "ai", text: s.world.draft?.details || reason },
        "谈判",
        people,
        session,
      );
      GameStorage.save(s);
      box.innerHTML = offer ? draftControls(s) : reason;
    } catch (e) {
      if (current())
        box.textContent = "暂时无法解析，可选择预设条款 · " + e.message;
    }
    return;
  }
  return runAction(() => academyAction(s, action, i));
}
