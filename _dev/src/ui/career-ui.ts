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
 <strong>${esc(p.name)}</strong> · ${p.age} 岁 · ${esc(p.position)} · 能力 ${p.ability} / 潜力 ${prospectPotentialText(p)}
 <p>${esc(scoutReport(p))} · 周薪 €${p.wage_k}K</p>
 ${loan ? "母队承担 " + Math.round(loan.share * 100) + "% · " + loan.results.join(" / ") : ""}
 <div>${buttons}${!candidate && p.profile.clue && !p.profile.trial ? careerButton("trial", "专项试训", i) : ""}</div></div>`;
  }
  const upgradeCost = w.level * 5 * (w.contracts?.building ? 0.8 : 1);
  const upgradeLabel =
    "升级 €" +
    upgradeCost +
    "M" +
    (w.contracts?.building ? "（分期条款 −20%）" : "");
  return `<div class="card career-panel">
 <div class="card-head"><strong>青训中心 · Lv.${w.level}</strong>${w.level < 5 ? careerButton("upgrade", upgradeLabel) : "已满级"}</div>
 <p>可用 €${usableCash(s)}M · 周薪余量 €${wageRoom(s)}K · 签约免转会费</p>
 <p>青年队 ${w.youth.length}/${cap * 2} · 重点 ${w.youth.filter((p) => p.focus).length}/${Math.ceil(cap / 3)}</p>
 <p>外租至季末，各付一半工资。满一回合且出场不足两个阶段可召回，召回需承诺出场。</p>
 ${w.legacy ? "<p>旧存档兼容：原有青训新星已纳入统一青训流程。</p>" : ""}
 <details open><summary>本季招新 · ${academyList(s).length} 人</summary>${academyList(
   s,
 )
   .map((p, i) => row(p, i, true))
   .join("")}</details>
 <details open><summary>培养名单</summary>${w.youth.map((p, i) => row(p, i, false)).join("")}</details></div>`;
}
function settingsAI(cfg) {
  return `<div class="career-panel"><strong>剧情模式</strong>
  <select class="text-input" id="cfg-mode">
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
    .join("")}</select>
  <details><summary>连接设置</summary>
  <p>在线模式会向所选接口发送相关游戏事实和对话。使用快速非思考模型。</p>
  <input class="text-input" id="cfg-url" value="${esc(cfg.baseUrl)}" placeholder="API 地址">
  <input class="text-input" id="cfg-model" value="${esc(cfg.model)}" placeholder="模型">
  <input class="text-input" type="password" id="cfg-key" value="${esc(cfg.apiKey)}" placeholder="API Key">
  <button class="mini-btn" data-act="ai-test">测试连接</button></details>
  <button class="mini-btn pri" data-act="ai-cfg-save">保存模式和连接</button></div>`;
}
function memoryPanel(s) {
  const j = journalState(s);
  return `<div class="card career-panel"><strong>本地历史 · Markdown</strong>
  <p id="memory-status">${esc(journalStatus(s))}</p>${esc(j.reason)}
  ${careerButton("retry", "重新保存")}
  <details><summary>查找对话 · ${s.chatLog.length} 条</summary>
  <input id="history-word" class="text-input" placeholder="关键词">
  <select id="history-person" class="text-input"><option value="">全部人物</option>
  ${[...s.squad, ...s.world.youth, ...s.world.former].map((p) => '<option value="' + esc(personKey(p)) + '">' + esc(p.name + " · " + personKey(p)) + "</option>").join("")}
  ${AI_PERSONAS.map((p) => '<option value="' + p.id + '">' + esc(p.role) + "</option>").join("")}</select>
  <input id="history-season" class="text-input" type="number" placeholder="赛季">
  <input id="history-round" class="text-input" type="number" placeholder="回合">
  ${careerButton("search", "查找原话")}<div id="history-results"></div></details>
  <details><summary>长期记忆</summary><pre style="white-space:pre-wrap">${esc(memoryBody(s))}</pre></details></div>`;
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
  return (
    esc(draft.details) +
    (draftCurrent(s, draft)
      ? careerButton("confirm", "确认条款")
      : "<p>草案已失效，请重新预览</p>") +
    careerButton("cancel", "取消草案")
  );
}
function careerPanel(s) {
  const w = s.world;
  const people = [...s.squad, ...w.youth, ...w.former];
  return `<section class="card career-panel">
 <div class="card-head"><strong>${esc(w.theme)}</strong><span class="pill pill-ice">${s.round < 6 ? "开局" : s.round < 12 ? "推进中" : "赛季审计"}</span></div>
 <p>${esc(w.effect)} · 目标 ${esc(w.goal)}</p>
 <details><summary>俱乐部与球员履历 · 名人堂</summary>
 ${people
   .map(
     (
       p,
     ) => `<details><summary>${esc(p.name)} · ${w.hall.includes(personKey(p)) ? "名人堂" : p.retired ? "退役" : w.former.includes(p) ? "旧将" : esc(p.position)}</summary>
 <p>${esc(scoutReport(p))} · 关系 ${p.profile?.bond || 0} · 估计参赛 ${p.profile?.played || 0} 个阶段</p>
 ${s.squad.includes(p) && p.profile?.clue && !p.profile.trial ? careerButton("senior-trial", "专项试训", s.squad.indexOf(p)) : ""}
 ${w.facts
   .filter((f) => f.person === personKey(p))
   .map((f) => "<p>" + esc(factLine(f)) + "</p>")
   .join("")}
 ${p.retired && p.profile.played && !w.hall.includes(personKey(p)) ? careerButton("hall", "提名", w.former.indexOf(p)) : ""}</details>`,
   )
   .join("")}
  <details><summary>全部历史${w.archivedFactCount ? "（另有 " + w.archivedFactCount + " 条已归档至 #" + w.archivedUpToSeq + "）" : ""}</summary>${w.facts
    .slice()
    .reverse()
    .map((f) => "<p>" + esc(factLine(f)) + "</p>")
    .join("")}</details></details>
 <details><summary>承诺与谈判 · ${w.promises.filter((q) => q.status === "进行中").length} 项待履行</summary>
 ${w.promises.map((q) => "<p>" + esc(q.name + " · " + q.condition + " · T" + q.due + " · " + q.status) + "</p>").join("")}
 <select class="text-input" id="promise-player">${s.squad.map((p, i) => '<option value="' + i + '"' + (p.player_id === w.draft?.pid ? " selected" : "") + ">" + esc(p.name) + "</option>").join("")}</select>
 <input class="text-input" id="promise-text" placeholder="例如，夺冠后明夏降低解约金"/>
 ${careerButton("parse", "预览自由条款")}${talkTerms.map((v, i) => careerButton("term", v, i)).join("")}
 <div id="promise-preview">${draftControls(s)}</div></details></section>`;
}
async function careerClick(s, action, i) {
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
            "<details><summary>" +
            esc("S" + m.season + " T" + m.round + " · " + m.text) +
            "</summary>" +
            nearby
              .map(
                (x) =>
                  "<p>" + esc((x.speaker || x.side) + " · " + x.text) + "</p>",
              )
              .join("") +
            "</details>"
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
