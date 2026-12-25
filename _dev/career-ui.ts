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
 <details open><summary>本季招新 · ${academyList(s).length} 人</summary>${academyList(s)
   .map((p, i) => row(p, i, true))
   .join("")}</details>
 <details open><summary>培养名单</summary>${w.youth.map((p, i) => row(p, i, false)).join("")}</details></div>`;
}
function memoryPanel(s) {
  const j = journalState(s);
  return `<div class="card career-panel"><strong>本地历史 · Markdown</strong>
 <p id="memory-status">${esc(journalStatus(s))}</p>
 ${"showDirectoryPicker" in window ? `<p>${j.root ? "已连接 · " + esc(j.root.name) : "首次连接请选择「文档」里的 club-memory 文件夹。每个存档单独保存。"}</p>` : ""}
 <p>按存档保存。仅在启用 AI 时引用已核对的历史，手写笔记不会发送。</p>
 ${"showDirectoryPicker" in window ? careerButton("md-connect", "连接目录") : "本浏览器使用手动模式"}
 ${careerButton("md-export", "导出全档")}${careerButton("md-import", "导入历史")}
 ${j.conflict ? careerButton("md-copy", "另存差异副本") + careerButton("md-rebuild", "重建自动区") : ""}</div>`;
}
let pendingTalk = null;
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
 <select class="text-input" id="promise-player">${s.squad.map((p, i) => '<option value="' + i + '">' + esc(p.name) + "</option>").join("")}</select>
 <input class="text-input" id="promise-text" placeholder="例如，夺冠后明夏降低解约金"/>
 ${careerButton("parse", "预览自由条款")}${talkTerms.map((v, i) => careerButton("term", v, i)).join("")}
 <div id="promise-preview"></div></details></section>`;
}
async function careerClick(s, action, i) {
  if (action.startsWith("md-")) return journalControl(s, action.slice(3));
  if (action === "hall")
    return runAction(() => ({ ok: induct(s, i), message: "名人堂名单已更新" }));
  if (action === "confirm") return runAction(() => confirmTalk(s, pendingTalk));
  if (action === "parse" || action === "term") {
    const box = document.getElementById("promise-preview");
    const player =
      s.squad[
        Number(
          (document.getElementById("promise-player") as HTMLSelectElement)
            .value,
        )
      ];
    const input = (
      document.getElementById("promise-text") as HTMLInputElement
    ).value.trim();
    try {
      const offer =
        action === "term"
          ? offerTalk(s, player, talkTerms[i])
          : await parseTalk(s, player, input, App.aiConfig);
      if (!box.isConnected) return;
      pendingTalk = offer;
      box.innerHTML = offer
        ? esc(player.name + " · " + offer.details) +
          careerButton("confirm", "提交谈判")
        : "无法完整解析，请选择预设条款";
    } catch (e) {
      box.textContent = "暂时无法解析，可选择预设条款 · " + e.message;
    }
    return;
  }
  return runAction(() => academyAction(s, action, i));
}
