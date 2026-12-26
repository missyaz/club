// 名单和合同分开。联赛政策是可调的游戏参数，不用真实国籍替代本队培养经历。
interface RegistrationRules {
  size: number;
  local: number;
  academy: number;
  foreign: number;
  starters: number;
  nation: number;
}
const localNation = {
  英超: 139,
  英冠: 139,
  西甲: 170,
  西乙: 170,
  意甲: 150,
  意乙: 150,
  德甲: 145,
  德乙: 145,
  法甲: 143,
  法乙: 143,
  葡超: 162,
  葡甲: 162,
  荷甲: 158,
  荷乙: 158,
  中超: 55,
  中甲: 55,
};
function squadRules(league: string): RegistrationRules {
  const china = league === "中超" || league === "中甲";
  const lower = isSecondTier(league);
  return {
    size: lower ? 28 : 25,
    local: lower ? 6 : 4,
    academy: lower ? 2 : 1,
    foreign: china ? (lower ? 5 : 7) : lower ? 22 : 21,
    starters: china ? (lower ? 3 : 5) : 11,
    nation: localNation[league],
  };
}
function locallyTrained(p, clubId: string) {
  return p.academyClub
    ? p.academyClub === clubId
    : p.origin === "youth" && !p.incoming;
}
function localPlayer(p, rules: RegistrationRules, clubId: string) {
  if (rules.nation === 55) return isCslDomestic(p);
  return p.nation ? p.nation === rules.nation : locallyTrained(p, clubId);
}
function rosterTotals(players, clubId: string, rules: RegistrationRules) {
  const locals = players.filter((p) => localPlayer(p, rules, clubId)).length;
  const youths = players.filter((p) => locallyTrained(p, clubId)).length;
  // 培养名额包含在本土保留总数内，缺口不重复扣除。
  const reserved = Math.max(0, rules.local - locals, rules.academy - youths);
  const foreign = players.length - locals;
  const slots = rules.size - reserved;
  const block =
    foreign > rules.foreign
      ? "外援超额 " + (foreign - rules.foreign) + " 人"
      : players.length > slots
        ? "可报 " + slots + " 人，超额 " + (players.length - slots) + " 人"
        : "";
  return { locals, youths, foreign, reserved, slots, block };
}
function proposedRoster(squad, id: string, league: string) {
  const rules = squadRules(league);
  const pool = squad
    .filter((p) => !p.retired)
    .slice()
    .sort(byAbilityDesc);
  const out = [];
  let locals = 0,
    youths = 0,
    overseas = 0;
  for (const p of pool) {
    const local = localPlayer(p, rules, id);
    const academy = locallyTrained(p, id);
    if (!local && overseas >= rules.foreign) continue;
    const reserve = Math.max(
      0,
      rules.local - locals - Number(local),
      rules.academy - youths - Number(academy),
    );
    if (out.length + 1 + reserve > rules.size) continue;
    out.push(p);
    if (local) locals++;
    else overseas++;
    if (academy) youths++;
  }
  return out;
}
// 移交后台后执行同一份有效报名表，只有未提交时才使用系统建议。
function registeredPlayers(squad, id: string, league: string, record?) {
  if (!record) return proposedRoster(squad, id, league);
  const keys = new Set(record.keys);
  return squad.filter((p) => keys.has(worldPersonKey(p)) && !p.retired);
}
function currentRoster(s) {
  const record = s.director.registration;
  if (s.scenario || footballWorld(s).migrated) return s.squad;
  const valid = record?.season === s.season && record.league === s.league;
  return registeredPlayers(
    s.squad,
    s.clubId,
    s.league,
    valid ? record : undefined,
  );
}
function registrationPreview(s, neg) {
  const proposed = getTargetDef(s, neg.targetId);
  const players = currentRoster(s).filter(
    (p) => p.player_id !== neg.swapPlayerId,
  );
  const totals = rosterTotals(
    [...players, proposed],
    s.clubId,
    squadRules(s.league),
  );
  const reason = registrationBlock(s) || totals.block;
  if (reason) return "签约后待报名 · " + reason;
  return (
    "签约后可报名 " +
    (players.length + 1) +
    "/" +
    totals.slots +
    " · 外援 " +
    totals.foreign +
    "/" +
    squadRules(s.league).foreign +
    (s.director.registration?.season === s.season ? " · 需调整已报名名单" : "")
  );
}
function registrationBlock(s) {
  if (s.gameOver || s.audit) return "本期已结束";
  if (![1, 2, 3, 4, 8].includes(s.round) || deadlineBlocked(s))
    return "报名已锁定，下次调整在" + (s.round < 8 ? "冬窗" : "新赛季");
  if (s.director.ban === currentWindowKey(s)) return "本窗口禁注册";
  return "";
}
function submitRoster(s, keys: string[]) {
  const block = registrationBlock(s);
  if (block) return { ok: false, message: block };
  const selected = new Set(keys);
  const players = s.squad.filter((p) => selected.has(worldPersonKey(p)));
  if (!players.length || players.length !== keys.length)
    return { ok: false, message: "名单中有重复、离队或空白名额" };
  const totals = rosterTotals(players, s.clubId, squadRules(s.league));
  if (totals.block) return { ok: false, message: totals.block };
  s.director.registration = { season: s.season, league: s.league, keys };
  delete s.director.rosterDraft;
  return {
    ok: true,
    message: "联赛报名已提交，共 " + keys.length + " 人",
    page: "health",
  };
}
function amendRoster(s, key: string) {
  const block = registrationBlock(s);
  if (block) return { ok: false, message: block };
  const keys = new Set<string>(draftRegistration(s));
  if (keys.has(key)) keys.delete(key);
  else keys.add(key);
  s.director.rosterDraft = { turn: currentWindowKey(s), keys: [...keys] };
  return { ok: true, message: "已调整草稿，提交后生效" };
}
function draftRegistration(s): string[] {
  const draft = s.director.rosterDraft;
  return draft?.turn === currentWindowKey(s)
    ? draft.keys
    : currentRoster(s).map(worldPersonKey);
}
function medicallyOut(p) {
  return p.injuredRounds > 0 && !p.treatment?.cleared;
}
function injuryPlan(s, p, plan: string) {
  const left = p.injuredRounds;
  const history = p.profile?.injuries ?? 0;
  const level = medicalLevel(s);
  const staff = s.staff.medical.level;
  const allowed = left === 1 && !p.treatment?.surgery && staff + level >= 1;
  const fee = plan === "surgery" ? 4 : plan === "rehab" ? 2 : 0;
  const stages =
    plan === "surgery"
      ? left + 1
      : plan === "rehab"
        ? Math.max(1, left - 1)
        : left;
  const risk = clamp(
    0.26 +
      0.03 * history -
      0.03 * staff -
      0.05 * level +
      (plan === "early" ? 0.35 : plan === "surgery" ? -0.15 : 0),
    0.03,
    0.9,
  );
  const speed = 1 + 0.2 * level;
  return {
    fee,
    stages,
    risk,
    speed,
    allowed,
    estimate: plan === "early" ? 0 : Math.ceil(stages / speed),
  };
}
function chooseTreatment(
  s,
  pid: string,
  plan: "rest" | "rehab" | "surgery" | "early",
) {
  const p = findPlayer(s, pid);
  if (!p?.injuredRounds || s.gameOver || s.audit)
    return { ok: false, message: "当前没有可处理的伤情" };
  const info = injuryPlan(s, p, plan);
  if (p.treatment && (plan !== "early" || p.treatment.cleared))
    return { ok: false, message: "本次伤情已安排治疗" };
  if (plan === "early" && !info.allowed)
    return { ok: false, message: "未取得队医复出许可" };
  if (plan === "surgery" && p.injuredRounds < 2)
    return { ok: false, message: "轻伤无需手术" };
  if (info.fee && usableCash(s) < info.fee)
    return { ok: false, message: "康复预算不足" };
  if (info.fee) {
    s.cash = round1(s.cash - info.fee);
    s.ffpMargin = round1(s.ffpMargin - info.fee);
    recordLedger(s, "伤病治疗 · " + p.name, -info.fee);
  }
  p.injuredRounds = info.stages;
  p.treatment = {
    plan,
    surgery: plan === "surgery",
    cleared: plan === "early",
    risk: info.risk,
    progress: 0,
  };
  if (plan === "early") scheduleRelapse(s, p);
  return { ok: true, message: p.name + " · 治疗方案已生效", page: "health" };
}
function scheduleRelapse(s, p) {
  const treatment = p.treatment;
  if (treatment.scheduled || treatment.plan === "event") return;
  treatment.scheduled = true;
  addDelayedFlag(s, "injury_bomb", 2, treatment.risk, {
    pid: p.player_id,
    playerName: p.name,
    source: "relapse",
  });
}
// 一个比赛阶段只扣一次，不按同一阶段的联赛和杯赛场次数分别扣除。
function recoverPlayer(s, p, id = s.clubId) {
  if (!(p.injuredRounds > 0) || p.lastRecovery === worldTurn(s)) return false;
  p.lastRecovery = worldTurn(s);
  const t = p.treatment;
  const credit =
    (t?.progress ?? 0) +
    1 +
    0.2 * facilityLevel(s, "medical", id) * facilityRules.medical.step;
  p.injuredRounds = Math.max(0, p.injuredRounds - Math.floor(credit + 0.00001));
  if (t) t.progress = credit - Math.floor(credit);
  if (p.injuredRounds) return false;
  if (t && id === s.clubId && !footballWorld(s).unemployed)
    scheduleRelapse(s, p);
  delete p.treatment;
  return true;
}
// 移交旧主和已成交的球员也按同一世界赛段恢复，不修改只读初始名单。
function recoverWorldPlayers(s) {
  const sim = footballWorld(s);
  for (const [id, club] of Object.entries<any>(sim.clubs)) {
    if (id === s.clubId && !sim.unemployed) continue;
    for (const p of club.arrivals) if (p.injuredRounds) recoverPlayer(s, p, id);
    const former = s.career.director.clubs[id];
    if (!former?.squad) continue;
    for (const players of [former.squad, former.loanedPlayers, former.youth]) {
      for (const p of players) if (p.injuredRounds) recoverPlayer(s, p, id);
    }
  }
}
function healthDesk(s, page: string, add: DeskAdd) {
  const rules = squadRules(s.league);
  if (page === "health:roster") {
    const keys = draftRegistration(s);
    const totals = rosterTotals(
      s.squad.filter((p) => keys.includes(worldPersonKey(p))),
      s.clubId,
      rules,
    );
    const locked = registrationBlock(s);
    add(
      "大名单 " +
        keys.length +
        "/" +
        rules.size +
        " · 空缺保留 " +
        totals.reserved,
    );
    add(
      "本土 " +
        totals.locals +
        "（保留 " +
        rules.local +
        "） · 本队培养 " +
        totals.youths +
        "（保留 " +
        rules.academy +
        "）",
    );
    add(
      "外援 " +
        totals.foreign +
        "/" +
        rules.foreign +
        " · 首发最多 " +
        rules.starters,
    );
    if (totals.block) add(totals.block);
    if (locked) add(locked);
    else {
      add("提交报名", () => submitRoster(s, keys));
      add("使用自动建议", () => {
        s.director.rosterDraft = {
          turn: currentWindowKey(s),
          keys: proposedRoster(s.squad, s.clubId, s.league).map(worldPersonKey),
        };
        return { ok: true, message: "已生成建议，确认后提交" };
      });
      add("撤销未提交调整", () => {
        delete s.director.rosterDraft;
        return { ok: true, message: "已恢复当前名单" };
      });
    }
    for (const p of s.squad) {
      const key = worldPersonKey(p);
      const origin = localPlayer(p, rules, s.clubId) ? "本土" : "外援";
      add(
        (keys.includes(key) ? "✓ " : "＋ ") +
          p.name +
          " · " +
          p.position +
          " · " +
          origin +
          (locallyTrained(p, s.clubId) ? " 青训" : ""),
        locked ? undefined : () => amendRoster(s, key),
      );
    }
    return;
  }
  add("联赛报名 · " + currentRoster(s).length + " 人", null, "health:roster");
  const injured = s.squad.filter((p) => p.injuredRounds > 0);
  if (!injured.length) add("目前没有伤员");
  for (const p of injured) {
    add(
      p.name +
        " · 还需 " +
        p.injuredRounds +
        " 赛段" +
        (p.treatment?.cleared ? " · 已提前复出" : ""),
    );
    if (p.treatment)
      add("已安排治疗 · 复发风险 " + Math.round(p.treatment.risk * 100) + "%");
    for (const plan of ["rest", "surgery", "rehab", "early"] as const) {
      const t = injuryPlan(s, p, plan);
      if (
        (plan === "surgery" && p.injuredRounds < 2) ||
        (p.treatment && (plan !== "early" || p.treatment.cleared))
      )
        continue;
      const name = {
        rest: "保守治疗",
        surgery: "手术",
        rehab: "强化康复",
        early: "提前复出",
      }[plan];
      if (plan === "early" && !t.allowed) {
        add("提前复出 · 队医尚未许可");
        continue;
      }
      add(
        name +
          " €" +
          t.fee +
          "M · 缺席 " +
          t.estimate +
          " 段 · 风险 " +
          Math.round(t.risk * 100) +
          "%",
        () => chooseTreatment(s, p.player_id, plan),
      );
    }
  }
}
function lockRegistration(s) {
  if (s.scenario || footballWorld(s).migrated) return;
  const old = s.director.registration;
  if (
    old?.season === s.season &&
    old.league === s.league &&
    (!old.automatic || s.round !== 9)
  )
    return;
  s.director.registration = {
    season: s.season,
    league: s.league,
    automatic: true,
    keys: proposedRoster(s.squad, s.clubId, s.league).map(worldPersonKey),
  };
}
