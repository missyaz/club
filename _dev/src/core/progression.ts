const specialties = {
  trade: "黑店操盘手",
  press: "舆论权谋家",
  finance: "金融杠杆大师",
};
function chooseSpecialty(s, key: string) {
  const d = s.career.director;
  if (
    !s.audit ||
    !Object.hasOwn(specialties, key) ||
    !d.points ||
    d.chosen === s.career.seasons
  )
    return { ok: false, message: "本次审计无法再分配" };
  d.points--;
  d.chosen = s.career.seasons;
  d.skills[key] = (d.skills[key] || 0) + 1;
  return { ok: true, message: "已选择 " + specialties[key] };
}

// 以同一份年度快照判定、展示和导出，跨队不重算往季成绩。
function directorBadges(s) {
  const d = s.career.director;
  const a = d.history.at(-1);
  const tests: [string, string, boolean][] = [
    ["清流掌舵人", "无杠杆且合规", !s.director.lastLever && s.ffpMargin >= 0],
    [
      "欧洲第一黑店",
      "三季盈利 €150M",
      d.history.length >= 3 &&
        d.history.slice(-3).reduce((v, h) => v + h.netSpend, 0) >= 150,
    ],
    ["截止日之王", "完成三笔压哨交易", d.deadline >= 3],
    ["钓鱼大师", "处置一名内鬼", s.career.achievements.includes("钓鱼大师")],
    ["免签教父", "签下三名免签球员", d.free >= 3],
    [
      "拆弹专家",
      "通关拆弹专家",
      s.scenario?.id === "defuse" && s.scenarioResult?.won,
    ],
    ["包厢锦鲤", "包厢见证胜利", !!d.vipWin],
    ["联赛冠军", "联赛第一", a?.champion],
    ["欧冠冠军", "赢得欧冠", a?.cup === "欧冠"],
    ["欧联冠军", "赢得欧联", a?.cup === "欧联"],
    ["双冠王", "联赛和欧战双冠", !!(a?.champion && a.cup)],
    ["声望达到 75", "总监声望达到 75", s.career.reputation >= 75],
    ["青训代表", "提拔一名青训", s.squad.some((p) => p.origin === "youth")],
    ["环球总监", "执掌三队", s.career.clubs.length >= 3],
    ["五年履历", "完成五季", d.history.length >= 5],
    ["十年功勋", "完成十季", d.history.length >= 10],
    ["精明引援", "单人收益 €25M", a?.best?.profit >= 25],
    [
      "保级奇迹",
      "通关保级挑战",
      s.scenario?.id === "miracle_survival" && s.scenarioResult?.won,
    ],
    [
      "杠杆求生",
      "通关杠杆挑战",
      s.scenario?.id === "leverage_survival" && s.scenarioResult?.won,
    ],
    ["人才济济", "设施升至五级", s.world.level === 5],
  ];
  return tests;
}
function finishDirectorYear(s) {
  s.career.director.points++;
  for (const [name, , earned] of directorBadges(s))
    if (earned && !s.career.achievements.includes(name))
      s.career.achievements.push(name);
}
