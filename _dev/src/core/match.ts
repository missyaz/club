/* ============================================================
 * 足球总监模拟器 · 首发选择、联赛演进与赛段模拟模块（自 engine.ts 拆出）
 * ============================================================ */
/* ---------- 共享首发选择：按主帅擅长阵型动态选人，比赛评分与出场记录使用同一套 XI ---------- */
const SLOT_BASE = {
  GK: { key: "GK", label: "门将", scoutPos: "门将", accepts: ["门将"], adjacent: [] },
  CB: { key: "CB", label: "中卫", scoutPos: "中卫", accepts: ["中卫"], adjacent: ["后腰", "边后卫"] },
  FB: { key: "FB", label: "边后卫", scoutPos: "边后卫", accepts: ["边后卫"], adjacent: ["边锋", "中卫"] },
  WB: { key: "FB", label: "翼卫", scoutPos: "边后卫", accepts: ["边后卫"], adjacent: ["边锋", "中卫"] },
  DM: { key: "CM", label: "后腰", scoutPos: "后腰", accepts: ["后腰", "中场"], prefer: ["后腰"], adjacent: ["中卫", "边后卫", "边锋"] },
  CM: { key: "CM", label: "中场", scoutPos: "中场", accepts: ["后腰", "中场"], prefer: ["中场"], adjacent: ["中卫", "边后卫", "边锋"] },
  AM: { key: "CM", label: "前腰", scoutPos: "中场", accepts: ["中场", "后腰"], prefer: ["中场"], adjacent: ["边锋", "前锋", "边后卫"] },
  W: { key: "W", label: "边锋", scoutPos: "边锋", accepts: ["边锋"], adjacent: ["中场", "边后卫", "前锋"] },
  WM: { key: "W", label: "边前卫", scoutPos: "边锋", accepts: ["边锋"], adjacent: ["中场", "边后卫", "前锋"] },
  ST: { key: "ST", label: "前锋", scoutPos: "前锋", accepts: ["前锋"], adjacent: ["边锋", "中场"] },
};

// 站位与球场行序分开定义。选人、阵容页和比赛画布始终共享同一套槽位编号。
function formationTemplate(
  code: string,
  name: string,
  roles: (keyof typeof SLOT_BASE)[],
  lines: number[][],
) {
  return {
    code,
    name,
    slots: roles.map(role => SLOT_BASE[role]),
    rows: lines.map(indices => ({ style: "l-" + indices.length, indices })),
  };
}

const FORMATIONS_MAP = {
  "4-3-3": {
    code: "4-3-3",
    name: "经典三中场",
    slots: [
      SLOT_BASE.GK,
      SLOT_BASE.CB, SLOT_BASE.CB,
      SLOT_BASE.FB, SLOT_BASE.FB,
      SLOT_BASE.DM, SLOT_BASE.CM, SLOT_BASE.CM,
      SLOT_BASE.W, SLOT_BASE.W,
      SLOT_BASE.ST,
    ],
    rows: [
      { style: "l-3", indices: [8, 10, 9] },
      { style: "l-3", indices: [6, 5, 7] },
      { style: "l-4", indices: [3, 1, 2, 4] },
      { style: "l-1", indices: [0] },
    ],
  },
  "4-2-3-1": {
    code: "4-2-3-1",
    name: "双后腰前腰",
    slots: [
      SLOT_BASE.GK,
      SLOT_BASE.CB, SLOT_BASE.CB,
      SLOT_BASE.FB, SLOT_BASE.FB,
      SLOT_BASE.DM, SLOT_BASE.DM, SLOT_BASE.AM,
      SLOT_BASE.W, SLOT_BASE.W,
      SLOT_BASE.ST,
    ],
    rows: [
      { style: "l-1", indices: [10] },
      { style: "l-3", indices: [8, 7, 9] },
      { style: "l-2", indices: [5, 6] },
      { style: "l-4", indices: [3, 1, 2, 4] },
      { style: "l-1", indices: [0] },
    ],
  },
  "4-1-4-1": {
    code: "4-1-4-1",
    name: "单后腰防反",
    slots: [
      SLOT_BASE.GK,
      SLOT_BASE.CB, SLOT_BASE.CB,
      SLOT_BASE.FB, SLOT_BASE.FB,
      SLOT_BASE.DM, SLOT_BASE.CM, SLOT_BASE.CM,
      SLOT_BASE.WM, SLOT_BASE.WM,
      SLOT_BASE.ST,
    ],
    rows: [
      { style: "l-1", indices: [10] },
      { style: "l-4", indices: [8, 6, 7, 9] },
      { style: "l-1", indices: [5] },
      { style: "l-4", indices: [3, 1, 2, 4] },
      { style: "l-1", indices: [0] },
    ],
  },
  "4-4-2": {
    code: "4-4-2",
    name: "双前锋四中场",
    slots: [
      SLOT_BASE.GK,
      SLOT_BASE.CB, SLOT_BASE.CB,
      SLOT_BASE.FB, SLOT_BASE.FB,
      SLOT_BASE.CM, SLOT_BASE.CM,
      SLOT_BASE.WM, SLOT_BASE.WM,
      SLOT_BASE.ST, SLOT_BASE.ST,
    ],
    rows: [
      { style: "l-2", indices: [9, 10] },
      { style: "l-4", indices: [7, 5, 6, 8] },
      { style: "l-4", indices: [3, 1, 2, 4] },
      { style: "l-1", indices: [0] },
    ],
  },
  "3-5-2": {
    code: "3-5-2",
    name: "三中卫双前锋",
    slots: [
      SLOT_BASE.GK,
      SLOT_BASE.CB, SLOT_BASE.CB, SLOT_BASE.CB,
      SLOT_BASE.WB, SLOT_BASE.WB,
      SLOT_BASE.DM, SLOT_BASE.CM, SLOT_BASE.CM,
      SLOT_BASE.ST, SLOT_BASE.ST,
    ],
    rows: [
      { style: "l-2", indices: [9, 10] },
      { style: "l-2", indices: [7, 8] },
      { style: "l-3", indices: [4, 6, 5] },
      { style: "l-3", indices: [1, 2, 3] },
      { style: "l-1", indices: [0] },
    ],
  },
  "3-4-3": {
    code: "3-4-3",
    name: "三中卫三叉戟",
    slots: [
      SLOT_BASE.GK,
      SLOT_BASE.CB, SLOT_BASE.CB, SLOT_BASE.CB,
      SLOT_BASE.WB, SLOT_BASE.WB,
      SLOT_BASE.CM, SLOT_BASE.CM,
      SLOT_BASE.W, SLOT_BASE.W,
      SLOT_BASE.ST,
    ],
    rows: [
      { style: "l-3", indices: [8, 10, 9] },
      { style: "l-4", indices: [4, 6, 7, 5] },
      { style: "l-3", indices: [1, 2, 3] },
      { style: "l-1", indices: [0] },
    ],
  },
  "5-3-2": {
    code: "5-3-2",
    name: "五后卫防反",
    slots: [
      SLOT_BASE.GK,
      SLOT_BASE.CB, SLOT_BASE.CB, SLOT_BASE.CB,
      SLOT_BASE.WB, SLOT_BASE.WB,
      SLOT_BASE.DM, SLOT_BASE.CM, SLOT_BASE.CM,
      SLOT_BASE.ST, SLOT_BASE.ST,
    ],
    rows: [
      { style: "l-2", indices: [9, 10] },
      { style: "l-3", indices: [7, 6, 8] },
      { style: "l-wb", indices: [4, 5] },
      { style: "l-3", indices: [1, 2, 3] },
      { style: "l-1", indices: [0] },
    ],
  },
  "4-2-2-2": formationTemplate(
    "4-2-2-2", "双前腰双前锋",
    ["GK", "CB", "CB", "FB", "FB", "DM", "DM", "AM", "AM", "ST", "ST"],
    [[9, 10], [7, 8], [5, 6], [3, 1, 2, 4], [0]],
  ),
  "4-3-1-2": formationTemplate(
    "4-3-1-2", "菱形中场",
    ["GK", "CB", "CB", "FB", "FB", "DM", "CM", "CM", "AM", "ST", "ST"],
    [[9, 10], [8], [6, 5, 7], [3, 1, 2, 4], [0]],
  ),
  "4-3-2-1": formationTemplate(
    "4-3-2-1", "圣诞树",
    ["GK", "CB", "CB", "FB", "FB", "DM", "CM", "CM", "AM", "AM", "ST"],
    [[10], [8, 9], [6, 5, 7], [3, 1, 2, 4], [0]],
  ),
  "3-4-1-2": formationTemplate(
    "3-4-1-2", "前腰串联双锋",
    ["GK", "CB", "CB", "CB", "WB", "WB", "DM", "CM", "AM", "ST", "ST"],
    [[9, 10], [8], [4, 6, 7, 5], [1, 2, 3], [0]],
  ),
  "5-4-1": formationTemplate(
    "5-4-1", "五后卫单箭头",
    ["GK", "CB", "CB", "CB", "WB", "WB", "WM", "DM", "CM", "WM", "ST"],
    [[10], [6, 7, 8, 9], [4, 1, 2, 3, 5], [0]],
  ),
};

const TACTIC_DEFAULT_FORMATION: Record<string, string> = {
  三中卫翼卫: "3-5-2",
  高位逼抢: "4-2-3-1",
  传控渗透: "4-3-3",
  快速防反: "4-4-2",
  边路传中: "4-4-2",
};

const TACTIC_FORMATION_POOL: Record<string, string[]> = {
  三中卫翼卫: ["3-5-2", "3-4-3", "5-3-2", "3-4-1-2", "5-4-1"],
  高位逼抢: ["4-2-3-1", "4-3-3", "4-2-2-2", "4-3-2-1"],
  传控渗透: ["4-3-3", "4-2-3-1", "4-1-4-1", "4-3-1-2", "4-3-2-1", "3-4-1-2"],
  快速防反: ["4-4-2", "4-1-4-1", "5-3-2", "4-2-3-1", "4-2-2-2", "4-3-1-2", "5-4-1"],
  边路传中: ["4-4-2", "4-3-3"],
};

function coachFormationCode(coach) {
  if (!coach) return "4-3-3";
  if (typeof coach === "string") {
    return FORMATIONS_MAP[coach]
      ? coach
      : TACTIC_DEFAULT_FORMATION[coach] || "4-3-3";
  }
  if (coach.formation && FORMATIONS_MAP[coach.formation]) return coach.formation;
  return TACTIC_DEFAULT_FORMATION[coach.tactic] || "4-3-3";
}

function formationSpec(coachOrCode) {
  return FORMATIONS_MAP[coachFormationCode(coachOrCode)] || FORMATIONS_MAP["4-3-3"];
}

// 仅在开档或聘任新帅时拍下偏好池快照，读取旧档或预览首发不写回偏好。
function freezeCoachFormations(coach) {
  if (!coach || coach.formationPool) return;
  const code = coachFormationCode(coach);
  coach.formation = code;
  coach.formationPool = [...new Set([code, ...(TACTIC_FORMATION_POOL[coach.tactic] || [])])];
}

// 红牌保留门将与防线。用槽位本身区分 AM/CM 和 WM/W，避免共用的 key 丢失角色。
function formationVacancy(code: string, vacant: number[] = []): number {
  const form = formationSpec(code);
  const live = form.rows.flatMap(row => row.indices).filter(idx => !vacant.includes(idx));
  const rightmost = (role: keyof typeof SLOT_BASE, minimum: number = 1) => {
    const indices = live.filter(idx => form.slots[idx] === SLOT_BASE[role]);
    if (indices.length >= minimum) return indices[indices.length - 1];
  };
  return rightmost("AM") ?? rightmost("W") ?? rightmost("WM") ??
    rightmost("ST", 2) ?? rightmost("CM", 3) ??
    // 连续减员时继续从中前场压缩。
    rightmost("CM") ?? rightmost("ST") ?? rightmost("DM") ?? -1;
}

// x 自本方球门朝对方递增，y 为场地宽度比例。原槽保留 null，不让少人的一行偏向边线。
function formationAnchors(code: string, vacant: number[] = []) {
  const { rows, slots } = formationSpec(code);
  const anchors: ({ x: number; y: number } | null)[] = new Array(slots.length).fill(null);
  const width = vacant.length ? 0.9 : 1;
  rows.forEach((row, depth) => {
    const live = row.indices.filter(i => !vacant.includes(i));
    const x = depth === rows.length - 1 ? 0.076 : 0.55 - 0.32 * depth / (rows.length - 2);
    live.forEach((slot, i) => {
      const offset = (i + 0.5) / live.length - 0.5;
      const spread = row.style === "l-wb" ? 1.5 : 0.82;
      anchors[slot] = { x, y: 0.5 + offset * width * spread };
    });
  });
  return anchors;
}

const MIN_GUEST_PROFICIENCY = 10;
const NATURAL_PROFICIENCY = 18;

// 位置熟练度查询（0–20）：主位置恒为 20；副位置优先取球员自身 pos_prof，旧存档真实球员自动回查 FM 底库。
// 门将与外场位置不互相客串。
function positionProficiency(p, pos: string): number {
  if (!p || !pos) return 0;
  if (p.position === pos) return 20;
  if (p.position === "门将" || pos === "门将") return 0;
  if (p.pos_prof && typeof p.pos_prof[pos] === "number") {
    return clamp(Math.round(p.pos_prof[pos]), 0, 20);
  }
  if (p.source_uid != null && typeof posProfForUid === "function") {
    const dbProf = posProfForUid(p.source_uid, p.position);
    if (dbProf && typeof dbProf[pos] === "number") return dbProf[pos];
  }
  return 0;
}

function positionProficiencyTier(prof: number) {
  if (prof >= NATURAL_PROFICIENCY)
    return { kind: "exact" as const, label: "自然", mult: 1 };
  if (prof >= 15)
    return {
      kind: "guest" as const,
      label: "熟练",
      mult: 0.89 + (prof - 15) * 0.03,
    };
  if (prof >= 12)
    return {
      kind: "guest" as const,
      label: "熟悉",
      mult: 0.8 + (prof - 12) * 0.03,
    };
  if (prof >= MIN_GUEST_PROFICIENCY)
    return {
      kind: "guest" as const,
      label: "生疏",
      mult: 0.72 + (prof - 10) * 0.04,
    };
  return { kind: "none" as const, label: "不会", mult: 0 };
}

function effectiveAbilityAt(p, pos: string): number {
  if (!p) return 0;
  const prof = positionProficiency(p, pos);
  if (prof < MIN_GUEST_PROFICIENCY) return 0;
  const base = Number(p.ability) || 0;
  if (prof >= NATURAL_PROFICIENCY) return base;
  const { mult } = positionProficiencyTier(prof);
  return Math.max(1, Math.min(base - 1, Math.round(base * mult)));
}

function secondaryProficiencies(p): { pos: string; prof: number; label: string }[] {
  if (!p || p.position === "门将") return [];
  const out: { pos: string; prof: number; label: string }[] = [];
  for (const pos of POSITIONS) {
    if (pos === "门将" || pos === p.position) continue;
    const prof = positionProficiency(p, pos);
    if (prof >= MIN_GUEST_PROFICIENCY) {
      out.push({ pos, prof, label: positionProficiencyTier(prof).label });
    }
  }
  return out.sort((a, b) => b.prof - a.prof);
}

function bestFitFormation(s, tactic?, pool = TACTIC_FORMATION_POOL[tactic] || Object.keys(FORMATIONS_MAP)) {
  let best = pool[0] || "4-3-3";
  let bestScore = -1e9;
  for (const code of pool) {
    const sel = selectBestXI(s, code);
    const slotCount = sel.slots.length || 11;
    const avg = sel.slots.length
      ? sel.slots.reduce((a, sl) => a + (sl.effectiveAbility || 0), 0) /
        slotCount
      : 0;
    const score =
      avg -
      (sel.gkMissing ? 12 : 0) -
      (sel.missingCount || 0) * 8 -
      (sel.guestCount || 0) * 3;
    if (score > bestScore) {
      bestScore = score;
      best = code;
    }
  }
  return best;
}

// 只有解决路线分歧时才改首选。未保存偏好池的旧帅仅可在原有七套里妥协。
function chooseCoachAlternative(s): string | null {
  const coach = s.coach;
  if (!coach) return null;
  const legacy = ["4-3-3", "4-2-3-1", "4-1-4-1", "4-4-2", "3-5-2", "3-4-3", "5-3-2"];
  const pool = coach.formationPool ??
    (TACTIC_FORMATION_POOL[coach.tactic] || []).filter(code => legacy.includes(code));
  const alternatives = pool.filter(code => code !== coachFormationCode(coach));
  return alternatives.length ? bestFitFormation(s, coach.tactic, alternatives) : null;
}

function xiCandidateScore(p, pos?: string) {
  // 绝对核心仅作小幅战术权重；能力差距明显时依然由状态/能力竞争首发。
  const eff = pos ? effectiveAbilityAt(p, pos) : p.ability;
  return eff + (p.role_promise === "绝对核心" ? 2 : 0);
}

function selectBestXI(
  s,
  leagueOrCoach: boolean | any = true,
  coachOverride?,
  weights?: Map<any, number>,
  redCards = 0,
) {
  const league = typeof leagueOrCoach === "boolean" ? leagueOrCoach : true;
  const coachArg =
    typeof leagueOrCoach === "boolean"
      ? coachOverride !== undefined
        ? coachOverride
        : s.coach
      : leagueOrCoach;
  const form = formationSpec(coachArg);
  const rawAll = league ? currentRoster(s) : s.squad;
  const all = Array.isArray(rawAll) ? rawAll : [];
  const pool = all.filter(p => !isPlayerOut(s, p)).sort(byAbilityDesc);
  const vacant: number[] = [];
  for (let i = 0; i < redCards; i++) {
    const idx = formationVacancy(form.code, vacant);
    if (idx < 0) break;
    vacant.push(idx);
  }

  const preferred = selectFormationXI(s, form, pool, weights, vacant);
  // 比赛减员、指定阵型试排及未冻结偏好的旧帅不自动换阵，避免首选被预览写穿。
  if (vacant.length || !coachArg?.formationPool?.length || !preferred.poolSize)
    return preferred;
  const penalty = xiPowerParts(s, preferred).posPenalty;
  if (!preferred.missingCount && penalty > -4.5) return preferred;

  // 备选必须至少少扣 2 分且不扩大缺编。优先凑齐首发，再比较客串损失。
  let best = preferred;
  let bestPenalty = penalty;
  for (const code of coachArg.formationPool) {
    if (code === form.code) continue;
    const candidate = selectFormationXI(s, formationSpec(code), pool, weights, vacant);
    const improved = xiPowerParts(s, candidate).posPenalty;
    if (improved - penalty < 2 || candidate.missingCount > best.missingCount) continue;
    if (candidate.missingCount === best.missingCount && improved <= bestPenalty) continue;
    best = candidate;
    bestPenalty = improved;
  }
  return best;
}

function selectFormationXI(s, form, pool: any[], weights: Map<any, number> | undefined, vacant: number[]) {
  const limits = squadRules(s.league);
  const remaining = pool.slice();
  const assigned: any[] = new Array(form.slots.length).fill(null);
  let foreignStarts = 0;

  // 两轮稀缺优先落位：
  // 第一轮仅选自然熟练（>= 18，无能力折损）；第二轮仅从具备该位置熟练度（10–17）的球员中客串并按熟练度折减能力；
  // 若阵中无人具备该位置熟练度（如无门将），则该位置直接空缺，不再强行拉无熟练度球员顶班。
  const runPass = (minProf: number) => {
    // 每个位置只查询一次熟练度。同位置多个坑位共用候选池，按原顺序移除已入选球员。
    const candidates = new Map<string, any[]>();
    for (let i = 0; i < form.slots.length; i++) {
      const pos = form.slots[i].scoutPos;
      if (assigned[i] || vacant.includes(i) || candidates.has(pos)) continue;
      candidates.set(pos, remaining.filter((p) => positionProficiency(p, pos) >= minProf));
    }
    let restricted = false;
    while (true) {
      if (!restricted && foreignStarts === limits.starters) {
        restricted = true;
        for (const [pos, pool] of candidates)
          candidates.set(pos, pool.filter((p) => localPlayer(p, limits, s.clubId)));
      }

      let bestSlotIdx = -1;
      let bestCount = Infinity;
      for (let i = 0; i < form.slots.length; i++) {
        if (assigned[i] || vacant.includes(i)) continue;
        const pos = form.slots[i].scoutPos;
        const cnt = candidates.get(pos).length;
        if (cnt === 0) continue;
        const isGk = form.slots[i].key === "GK";
        const bestIsGk =
          bestSlotIdx >= 0 && form.slots[bestSlotIdx].key === "GK";
        if (
          bestSlotIdx < 0 ||
          (isGk && !bestIsGk) ||
          (isGk === bestIsGk && cnt < bestCount)
        ) {
          bestSlotIdx = i;
          bestCount = cnt;
        }
      }
      if (bestSlotIdx < 0) break;

      const spec = form.slots[bestSlotIdx];
      const pos = spec.scoutPos;
      const cands = candidates.get(pos);
      const chosen = cands
        .slice()
        .sort((a, b) => {
          const effA = effectiveAbilityAt(a, pos);
          const effB = effectiveAbilityAt(b, pos);
          const scA = xiCandidateScore(a, pos) + (weights?.get(a) ?? 0);
          const scB = xiCandidateScore(b, pos) + (weights?.get(b) ?? 0);
          const prA = positionProficiency(a, pos);
          const prB = positionProficiency(b, pos);
          return (
            scB - scA ||
            effB - effA ||
            prB - prA ||
            (b.position === pos ? 1 : 0) - (a.position === pos ? 1 : 0) ||
            b.ability - a.ability ||
            (a.player_id < b.player_id ? -1 : 1)
          );
        })[0];
      if (!chosen) break;

      remaining.splice(remaining.indexOf(chosen), 1);
      for (const pool of candidates.values()) {
        const idx = pool.indexOf(chosen);
        if (idx >= 0) pool.splice(idx, 1);
      }
      if (!localPlayer(chosen, limits, s.clubId)) foreignStarts++;
      const prof = positionProficiency(chosen, pos);
      const tier = positionProficiencyTier(prof);
      const eff = effectiveAbilityAt(chosen, pos);
      assigned[bestSlotIdx] = {
        player: chosen,
        exact: prof >= NATURAL_PROFICIENCY,
        kind: prof >= NATURAL_PROFICIENCY ? "exact" : "guest",
        proficiency: prof,
        profLabel: tier.label,
        rawAbility: chosen.ability,
        effectiveAbility: eff,
        abilityPenalty: Math.max(0, chosen.ability - eff),
      };
    }
  };

  runPass(NATURAL_PROFICIENCY);
  runPass(MIN_GUEST_PROFICIENCY);

  const xi = [];
  const slots = [];
  let outOfPositionCount = 0;
  let guestCount = 0;
  let missingCount = 0;
  let gkMissing = false;

  for (let i = 0; i < form.slots.length; i++) {
    const spec = form.slots[i];
    const hit = assigned[i];
    if (hit) {
      xi.push(hit.player);
      slots.push({
        key: spec.key,
        label: spec.label,
        scoutPos: spec.scoutPos,
        player: hit.player,
        playerId: hit.player.player_id,
        exact: hit.exact,
        kind: hit.kind,
        proficiency: hit.proficiency,
        profLabel: hit.profLabel,
        rawAbility: hit.rawAbility,
        effectiveAbility: hit.effectiveAbility,
        abilityPenalty: hit.abilityPenalty,
      });
      if (!hit.exact) {
        guestCount++;
        if (spec.key === "GK") gkMissing = true;
        else outOfPositionCount++;
      }
    } else {
      const sentOff = vacant.includes(i);
      slots.push({
        key: spec.key,
        label: spec.label,
        scoutPos: spec.scoutPos,
        player: null,
        playerId: null,
        exact: false,
        kind: sentOff ? "red" : "missing",
        proficiency: 0,
        profLabel: sentOff ? "红牌" : "空缺",
        rawAbility: 0,
        effectiveAbility: 0,
        abilityPenalty: 0,
      });
      if (sentOff) continue;
      missingCount++;
      if (spec.key === "GK") gkMissing = true;
      else outOfPositionCount++;
    }
  }

  // 在已选出的中场正选内部按后腰/中场倾向落位，让正印后腰自然站回后腰位、进攻中场站前腰位，不改变首发人选。
  const cmExactIndices = [];
  for (let i = 0; i < slots.length; i++) {
    if (slots[i].key === "CM" && slots[i].exact && slots[i].playerId) {
      cmExactIndices.push(i);
    }
  }
  if (cmExactIndices.length >= 2) {
    const byId = new Map(xi.map((p) => [p.player_id, p]));
    const dmSlots = cmExactIndices.filter((i) =>
      (form.slots[i].prefer || []).includes("后腰"),
    );
    const otherSlots = cmExactIndices.filter((i) => !dmSlots.includes(i));
    if (dmSlots.length && otherSlots.length) {
      const players = cmExactIndices
        .map((i) => byId.get(slots[i].playerId))
        .filter(Boolean);
      const canSwap = players.every(
        (p) =>
          positionProficiency(p, "后腰") >= NATURAL_PROFICIENCY &&
          positionProficiency(p, "中场") >= NATURAL_PROFICIENCY,
      );
      if (canSwap) {
        const dms = players
          .filter((p) => p.position === "后腰")
          .sort(byAbilityDesc);
        const cms = players
          .filter((p) => p.position !== "后腰")
          .sort(byAbilityDesc);
        const ordered = [...dms, ...cms];
        const dmFilled = ordered.slice(0, dmSlots.length);
        const rest = ordered.slice(dmSlots.length);
        dmSlots.forEach((slotIdx, k) => {
          const pl = dmFilled[k];
          if (pl) {
            slots[slotIdx].player = pl;
            slots[slotIdx].playerId = pl.player_id;
            slots[slotIdx].proficiency = positionProficiency(pl, "后腰");
            slots[slotIdx].rawAbility = pl.ability;
            slots[slotIdx].effectiveAbility = pl.ability;
          }
        });
        otherSlots.forEach((slotIdx, k) => {
          const pl = rest[k];
          if (pl) {
            slots[slotIdx].player = pl;
            slots[slotIdx].playerId = pl.player_id;
            slots[slotIdx].proficiency = positionProficiency(pl, "中场");
            slots[slotIdx].rawAbility = pl.ability;
            slots[slotIdx].effectiveAbility = pl.ability;
          }
        });
      }
    }
  }

  return {
    xi,
    bench: remaining.slice().sort(byAbilityDesc),
    slots,
    vacant,
    outOfPositionCount,
    guestCount,
    missingCount,
    gkMissing,
    poolSize: pool.length,
    formation: { code: form.code, name: form.name, rows: form.rows },
  };
}

function xiPowerParts(s, sel?) {
  const picked = sel || selectBestXI(s);
  const slotCount = picked.slots.length || 11;
  // 首发均值按 11 个阵型坑位计算：客串按熟练度折减后的有效能力计入，空缺坑位按 0 计入。
  const xiBase = picked.xi.length
    ? picked.slots.reduce((a, sl) => a + (sl.effectiveAbility || 0), 0) /
      slotCount
    : 0;
  const topBench = picked.bench.slice(0, 5);
  const benchAvg = topBench.length
    ? topBench.reduce((a, p) => a + p.ability, 0) / topBench.length
    : xiBase;
  const benchBonus = topBench.length
    ? round1(clamp((benchAvg - (xiBase - 12)) * 0.15, -3, 3))
    : 0;
  // 门将空缺最严重，中轴线的客串和缺人也比边路更难弥补。
  const lost = picked.slots.reduce((sum, slot) => {
    if (slot.exact || slot.kind === "red") return sum;
    if (slot.key === "GK") return sum + 6;
    return sum + (["中卫", "后腰"].includes(slot.scoutPos) ? 2.5 : 1.5);
  }, 0);
  const posPenalty = -Math.min(10, lost);
  return {
    sel: picked,
    xiBase: round1(xiBase),
    benchAvg: round1(benchAvg),
    benchBonus,
    posPenalty,
  };
}

// 位置契合衡量首发能否胜任槽位，与 tacticFit 统计全队战术标签分开。
// 对外只展示十个百分点一档的区间，体检才显示精确值和实际位置扣分。
function coachLineupPreview(s, coach = s.coach, selection?) {
  // 候选人统一用首选阵型比较；现任主帅展示已考虑临时变阵的实战名单。
  const sel = selection || selectBestXI(s, coach === s.coach ? coach : coachFormationCode(coach));
  let coverage = 0;
  const weaknesses = new Map<string, number>();
  const short = new Set<string>();
  for (const slot of sel.slots) {
    coverage += slot.exact ? 1 : slot.proficiency / 20;
    if (!slot.exact) short.add(slot.label);
    // 空缺优先于客串。齐整时按首发有效能力给出相对薄弱环节，避免凭空报缺人。
    const severity = !slot.playerId ? 300 : !slot.exact ? 200 - slot.proficiency : 100 - slot.effectiveAbility;
    weaknesses.set(slot.label, Math.max(weaknesses.get(slot.label) ?? -Infinity, severity));
  }
  const fitPct = Math.round(coverage * 100 / 11);
  const rating = fitPct >= 85 ? "高" : fitPct >= 65 ? "中" : "低";
  const floor = Math.min(90, Math.floor(fitPct / 10) * 10);
  const gaps = [...weaknesses.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, short.size >= 3 ? 3 : 2)
    .map(([position]) => position);
  // 两侧同位置都缺人时，只把该位置标成缺口，不能把另一个正常位置也报缺。
  const need = short.size === 1
    ? `缺${gaps[0]} · 薄弱${gaps[1]}`
    : (short.size ? "缺" : "薄弱") + gaps.join("/");
  const label = `班底契合：${rating}（约 ${floor}%–${floor + 10}%）· ${need}`;
  return {
    code: sel.formation.code,
    label,
    rating,
    gaps,
    fitPct,
    posPenalty: xiPowerParts(s, sel).posPenalty,
  };
}

function lineupSeasonTotals(s) {
  return {
    lineups: s.director.seasonLineupKeys?.length ?? 0,
    formations: s.director.seasonFormations?.length ?? 0,
  };
}

// 仅在联赛或杯赛正式结算后写入。只认开球 11 人，互换站位、替补或重播不产生新组合。
function recordSeasonLineup(s, team: BroadcastSide) {
  const director = s.director;
  const keys = director.seasonLineupKeys ??= [];
  const formations = director.seasonFormations ??= [];
  if (team.starters === 11) {
    const key = team.players.slice(0, team.starters).map(p => p.key).sort().join("|");
    if (!keys.includes(key)) keys.push(key);
  }
  const code = team.formation;
  if (!code) return;
  if (!formations.includes(code)) formations.push(code);
  const preferred = coachFormationCode(s.coach);
  if (code !== preferred && code !== director.lastFormation) {
    addNews(
      s, "coach", "变阵简报", `主帅临场改用 ${code}`,
      `首选 ${preferred} 出现缺编或多处客串，主帅从备选中调整站位，减少位置损失。`,
      "info",
    );
  }
  director.lastFormation = code;
}

function teamPower(s) {
  return powerBreakdown(s).power;
}

function powerBreakdown(s) {
  const side = matchSide(s, s.clubId, s.league, false);
  const report = computeSidePower(side, { points: matchPreparation(s) });
  const { sel } = side;
  return {
    ...report,
    base: side.xiBase,
    benchAvg: side.benchAvg,
    benchBonus: side.benchBonus,
    outOfPositionCount: sel.outOfPositionCount,
    guestCount: sel.guestCount,
    missingCount: sel.missingCount,
    gkMissing: sel.gkMissing,
    fit: side.fit,
    locker: side.locker,
    coachAbility: side.coachAbility,
    noCoach: !s.coach,
  };
}

function bestFitTactic(s) {
  let best = TACTICS[0],
    score = -1;
  for (const t of TACTICS) {
    let v = 0;
    for (const p of s.squad)
      if (p.tactic_tags.includes(t)) v += p.ability * (p.age <= 23 ? 1.15 : 1);
    if (v > score) {
      score = v;
      best = t;
    }
  }
  return best;
}

/* ---------- 20 队双循环赛程与积分榜 ---------- */
function buildSchedule(ids) {
  const n = ids.length,
    rest = ids.slice(1),
    first = [];
  for (let r = 0; r < n - 1; r++) {
    const list = [ids[0], ...rest],
      fixtures = [];
    for (let j = 0; j < n / 2; j++) {
      let h = list[j],
        a = list[n - 1 - j];
      if (j === 0 && r % 2 === 1) {
        const tmp = h;
        h = a;
        a = tmp;
      }
      fixtures.push([h, a]);
    }
    first.push(fixtures);
    rest.unshift(rest.pop());
  }
  return first.concat(first.map((rd) => rd.map(([h, a]) => [a, h])));
}
const PROMOTED_BY_LEAGUE = {
  英超: [
    ["伯恩利紫红", "伯恩利"],
    ["谢菲联刀锋", "谢菲联"],
    ["桑德兰黑猫", "桑德兰"],
    ["诺维奇金丝雀", "诺维奇"],
    ["沃特福德黄蜂", "沃特福德"],
    ["米德尔斯堡河畔", "米堡"],
  ],
  西甲: [
    ["拉科鲁尼亚蓝白", "拉科"],
    ["希洪体育红白", "希洪"],
    ["萨拉戈萨雄狮", "萨拉戈萨"],
    ["马拉加蓝白", "马拉加"],
    ["莱万特青蛙", "莱万特"],
    ["拉斯帕尔马斯金丝雀", "拉斯帕尔"],
  ],
  意甲: [
    ["桑普多利亚蓝白", "桑普"],
    ["斯佩齐亚白黑", "斯佩齐亚"],
    ["克雷莫纳灰红", "克雷莫纳"],
    ["巴里红白", "巴里"],
    ["巴勒莫粉黑", "巴勒莫"],
    ["卡坦扎罗黄红", "卡坦扎罗"],
  ],
  德甲: [
    ["沙尔克蓝白", "沙尔克"],
    ["柏林赫塔蓝白", "赫塔"],
    ["纽伦堡红黑", "纽伦堡"],
    ["汉诺威红黑", "汉诺威"],
    ["凯泽斯劳滕红魔", "凯泽"],
    ["帕德博恩黑蓝", "帕德博恩"],
  ],
  法甲: [
    ["波尔多红酒", "波尔多"],
    ["阿雅克肖白红", "阿雅克肖"],
    ["卡昂红蓝", "卡昂"],
    ["第戎红黑", "第戎"],
    ["格勒诺布尔蓝白", "格勒诺布尔"],
    ["亚眠白黑", "亚眠"],
  ],
  英冠: [
    ["博尔顿流浪", "博尔顿"],
    ["雷丁皇家", "雷丁"],
    ["维冈竞技", "维冈"],
    ["哈德斯菲尔德", "哈镇"],
    ["巴恩斯利", "巴恩斯"],
    ["布莱克浦", "布莱克"],
  ],
  中超: [
    ["辽宁铁人", "辽铁"],
    ["重庆铜梁龙", "铜梁龙"],
    ["广东广州豹", "广州豹"],
    ["石家庄功夫", "石家庄"],
    ["南通支云", "南通"],
    ["苏州东吴", "苏州"],
  ],
  葡超: [
    ["马里迪莫", "马里迪"],
    ["维塞乌", "维塞乌"],
    ["维泽拉", "维泽拉"],
    ["法伦斯", "法伦斯"],
    ["查韦斯", "查韦斯"],
    ["莱里亚", "莱里亚"],
  ],
  荷甲: [
    ["ADO海牙", "海牙"],
    ["坎布尔", "坎布尔"],
    ["威廉二世", "威廉"],
    ["格拉夫夏普", "格拉夫"],
    ["阿尔梅勒城", "阿尔梅"],
    ["瓦尔韦克", "瓦尔韦"],
  ],
};

/* 按联赛实际队伍数（16/18/20/24 队）分配 6 个赛段的双循环轮次窗口 */
function matchWindowFor(s, roundNum?) {
  const rd = roundNum != null ? roundNum : s && s.round;
  const info = ROUND_INFO[rd];
  if (!info || !info.matches) return null;
  const totalTeams =
    s && Array.isArray(s.leagueTeams) && s.leagueTeams.length
      ? s.leagueTeams.length
      : 20;
  const totalRounds = Math.max(2, (totalTeams - 1) * 2);
  if (totalRounds === 38) return info.matches;
  const presets = {
    30: {
      5: [1, 6],
      6: [7, 11],
      7: [12, 15],
      9: [16, 20],
      10: [21, 25],
      11: [26, 30],
    },
    34: {
      5: [1, 7],
      6: [8, 13],
      7: [14, 18],
      9: [19, 24],
      10: [25, 29],
      11: [30, 34],
    },
    46: {
      5: [1, 9],
      6: [10, 17],
      7: [18, 24],
      9: [25, 32],
      10: [33, 39],
      11: [40, 46],
    },
  };
  if (presets[totalRounds] && presets[totalRounds][rd]) {
    return presets[totalRounds][rd];
  }
  const matchRounds = [5, 6, 7, 9, 10, 11];
  const idx = matchRounds.indexOf(rd);
  if (idx < 0) return info.matches;
  const start = Math.floor((idx * totalRounds) / matchRounds.length) + 1;
  const end = Math.floor(((idx + 1) * totalRounds) / matchRounds.length);
  return [start, Math.max(start, end)];
}

// 所有端的标题与赛果取同一赛段，不修改其他存档共用的轮次表。
function roundInfoFor(s, round = s.round) {
  const info = ROUND_INFO[round];
  const matches = matchWindowFor(s, round);
  if (!matches) return info;
  return {
    ...info,
    matches,
    title: info.title + "（" + matches[0] + "–" + matches[1] + " 轮）",
  };
}

function safeLeagueRank(count: number) {
  return count - (count >= 20 ? 3 : 2);
}

function leaguePowerSeed(league, clubId?) {
  const out = {};
  const realPeers = CLUBS_DB.clubs.filter(
    (oc) => oc.league === league && oc.club_id !== clubId,
  );
  for (const oc of realPeers) {
    out["db_" + oc.club_id] = CLUB_START_POWER[oc.club_id];
  }
  if (realPeers.length < 15) {
    const rivals = RIVALS_BY_LEAGUE[league] || [];
    rivals.forEach((r, i) => {
      out["r_" + i] = r.power;
    });
    for (let i = rivals.length + realPeers.length; i < 19; i++)
      out["r_x" + i] = 122;
  }
  return out;
}

// 赛程和积分以席位 id 为键。俱乐部升回时另带真实身份，避免继承原占位球队的队徽。
function promotionCandidates(s) {
  const pool = PROMOTED_BY_LEAGUE[s.league];
  const count = s.leagueTeams.length - safeLeagueRank(s.leagueTeams.length);
  const offset = (Math.max(0, s.season - 2) * count) % pool.length;
  const guests = pool.slice(offset).concat(pool.slice(0, offset));
  if (isEnglishLeague(s.league)) {
    return guests.map(([name, short]) => ({ name, short, clubId: null }));
  }

  // 本季所有参赛队均排除在外，刚降级的球队也不能原地升回。
  // 候补用尽后，从此前已降级的真实俱乐部中补足席位。旧档里的别名也占用该名额。
  const active = new Set(
    s.leagueTeams.flatMap((team) => [team.name, team.short]),
  );
  const clubs = CLUBS_DB.clubs.filter((club) => club.league === s.league);
  const nativeNames = new Set(clubs.map((club) => club.display_name));
  const available = guests
    .filter(
      ([name, short]) =>
        !active.has(name) && !nativeNames.has(name) && !nativeNames.has(short),
    )
    .map(([name, short]) => ({ name, short, clubId: null }));
  for (const c of clubs) {
    if (!active.has(c.display_name)) {
      available.push({
        name: c.display_name,
        short: CLUB_STYLE[c.club_id].short,
        clubId: c.club_id,
      });
    }
  }
  return available;
}

function repairDuplicatePromotions(s) {
  if (!s.leagueTeams) return;
  if (isEnglishLeague(s.league)) return restoreEnglishIdentities(s);
  // 旧版按赛季循环取名，可能再次抽到仍在联赛的升班马。玩家和真实球队优先保留。
  const names = new Set(s.leagueTeams.map((team) => team.name));
  const seen = new Map();
  const duplicates = [];
  for (const team of s.leagueTeams) {
    // 旧候补“莱万特青蛙”等用真实队名作简称，不能与数据库中的莱万特同时参赛。
    const key = !team.clubId && names.has(team.short) ? team.short : team.name;
    const first = seen.get(key);
    if (!first) {
      seen.set(key, team);
    } else if (team.isPlayer || (!first.clubId && team.clubId)) {
      duplicates.push(first);
      seen.set(key, team);
    } else {
      duplicates.push(team);
    }
  }
  if (!duplicates.length) return;
  const promoted = (s.world.leaguePromoted[s.league] ??= {});
  const candidates = promotionCandidates(s);
  duplicates.forEach((team, i) => {
    // 只换重复的身份，不重建赛程、不碰该席位已有的积分、排名或实力。
    const replacement = candidates[i];
    promoted[team.id] = replacement;
    Object.assign(team, replacement, {
      sourceUid: CLUB_BY_ID[replacement.clubId]?.source_uid ?? null,
    });
  });
}

function ensureLeaguePowers(s) {
  if (!s.world) return null;
  if (!s.world.leaguePowers || typeof s.world.leaguePowers !== "object")
    s.world.leaguePowers = {};
  if (!s.world.leaguePromoted || typeof s.world.leaguePromoted !== "object")
    s.world.leaguePromoted = {};
  // 待业时界面保留离任时的赛程。老东家可能已跨级，不可再用新分区修复这张旧表。
  if (s.career.sim?.unemployed) return s.world.leaguePowers[s.league];
  repairDuplicatePromotions(s);
  // 升降级后只能从当季参赛名单补表，静态库会把已降级的对手再加回来。
  if (
    s.career.sim?.domestic ||
    (isEnglishLeague(s.league) && s.career.director.england)
  ) {
    return (s.world.leaguePowers[s.league] ??= Object.fromEntries(
      s.leagueTeams.filter((t) => !t.isPlayer).map((t) => [t.id, t.power]),
    ));
  }
  let map = s.world.leaguePowers[s.league];
  if (!map || typeof map !== "object") {
    map = leaguePowerSeed(s.league, s.clubId);
    // 旧档升级：优先保留当前赛季榜单上的战力，避免中途读档改变对手强度。
    if (Array.isArray(s.leagueTeams))
      for (const t of s.leagueTeams)
        if (!t.isPlayer && typeof t.power === "number") map[t.id] = t.power;
    s.world.leaguePowers[s.league] = map;
  }
  const seed = leaguePowerSeed(s.league, s.clubId);
  for (const id of Object.keys(seed))
    if (typeof map[id] !== "number") map[id] = seed[id];
  return map;
}

function leaguePowerMedian(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  if (!sorted.length) return 130;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function evolveLeaguePowers(s) {
  const w = s.world;
  if (!w) return;
  const map = ensureLeaguePowers(s);
  if (!map) return;
  const rows = standings(s);
  const rivals = rows.filter(
    (r) => !r.isPlayer && typeof map[r.id] === "number",
  );
  if (!rivals.length) return;
  const median = leaguePowerMedian(rivals.map((r) => map[r.id]));
  const r = seasonRandom(s, "league");
  for (const row of rivals) {
    let power = map[row.id] + (median - map[row.id]) * 0.08 + (r() - 0.5) * 6;
    if (row.rank <= 4) power += 0.8;
    map[row.id] = round1(power);
  }
  // 倒数 2–3 名降级（20/24 队降 3 队，16/18 队降 2 队），由风格接近的新升班马替换。
  const relCount = rows.length - safeLeagueRank(rows.length);
  const bottom = rivals
    .slice()
    .sort((a, b) => b.rank - a.rank)
    .slice(0, relCount);
  if (bottom.length) {
    const candidates = promotionCandidates(s);
    const bottomAvg =
      bottom.reduce((sum, row) => sum + map[row.id], 0) / bottom.length;
    const promoted = (s.world.leaguePromoted[s.league] =
      s.world.leaguePromoted[s.league] || {});
    bottom.forEach((row, i) => {
      promoted[row.id] = candidates[i];
      map[row.id] = round1(clamp(bottomAvg + (r() - 0.5) * 2.5, 105, 182));
    });
  }
  for (const id of Object.keys(map)) map[id] = round1(clamp(map[id], 105, 182));
}

function buildLeague(s) {
  const divisions: EnglishDivisions = s.career.director?.england;
  if (divisions && isEnglishLeague(s.league)) {
    // 换帅、返聘和留任均使用生涯中已经结算的名单，避免重新按初始联赛分组。
    const club = clubDef(s);
    const league = englishLeagueFor(divisions, club) as EnglishLeague;
    s.league = league;
    s.board = copy(boardForLeague(club, league, divisions));
    const rivals = divisions[league]
      .filter((id) => id !== s.clubId)
      .map((id) => {
        const c = englishClub(id);
        return {
          id: "db_" + id,
          clubId: CLUB_BY_ID[id] ? id : null,
          sourceUid: c.source_uid ?? null,
          name: c.display_name,
          short: c.style.short,
          power: divisions.powers[id],
          isPlayer: false,
        };
      });
    if (s.world) {
      const arrivals =
        league === "英超" ? divisions.promoted : divisions.incoming;
      s.world.leaguePowers[league] = Object.fromEntries(
        rivals.map((t) => [t.id, t.power]),
      );
      s.world.leaguePromoted[league] = Object.fromEntries(
        rivals
          .filter((t) => arrivals.includes(t.id.slice(3)))
          .map((t) => [t.id, { name: t.name, short: t.short }]),
      );
    }
    return scheduleLeague(s, rivals);
  }
  const storedPowers =
    (s.world && s.world.leaguePowers && s.world.leaguePowers[s.league]) || {};
  const promoted =
    (s.world && s.world.leaguePromoted && s.world.leaguePromoted[s.league]) ||
    {};
  const powerOf = (id, fallback) =>
    typeof storedPowers[id] === "number" ? storedPowers[id] : fallback;
  const rivals = [];
  const realPeers = CLUBS_DB.clubs.filter(
    (c) => c.league === s.league && c.club_id !== s.clubId,
  );
  for (const oc of realPeers) {
    const id = "db_" + oc.club_id;
    const renamed = promoted[id];
    const clubId = renamed ? (renamed.clubId ?? null) : oc.club_id;
    rivals.push({
      id,
      clubId,
      sourceUid: CLUB_BY_ID[clubId]?.source_uid ?? null,
      name: renamed ? renamed.name : oc.display_name,
      short: renamed
        ? renamed.short
        : (CLUB_STYLE[oc.club_id] && CLUB_STYLE[oc.club_id].short) ||
          clubShortName(oc.display_name),
      power: powerOf(id, CLUB_START_POWER[oc.club_id]),
      isPlayer: false,
    });
  }
  // 当该联赛在库中真实对手不足 15 支时才回退补齐假想对手；真实满编联赛（16/18/20/24 队）全部用真队。
  if (realPeers.length < 15) {
    (RIVALS_BY_LEAGUE[s.league] || []).forEach((r, i) => {
      const id = "r_" + i;
      const renamed = promoted[id];
      rivals.push({
        id,
        clubId: null,
        sourceUid: null,
        name: renamed ? renamed.name : r.name,
        short: renamed ? renamed.short : r.short,
        power: powerOf(id, r.power),
        isPlayer: false,
      });
    });
    while (rivals.length < 19) {
      const id = "r_x" + rivals.length;
      const renamed = promoted[id];
      rivals.push({
        id,
        clubId: null,
        sourceUid: null,
        name: renamed ? renamed.name : "联赛对手 " + (rivals.length + 1),
        short: renamed ? renamed.short : "对手",
        power: powerOf(id, 122),
        isPlayer: false,
      });
    }
    if (rivals.length > 19) rivals.length = 19;
  }
  scheduleLeague(s, rivals);
}
function scheduleLeague(s, rivals) {
  const myClub = clubDef(s);
  s.leagueTeams = [
    {
      id: "player",
      clubId: s.clubId,
      sourceUid: myClub && myClub.source_uid != null ? myClub.source_uid : null,
      name: s.clubName,
      short: (CLUB_STYLE[s.clubId] || { short: s.clubName.slice(0, 2) }).short,
      isPlayer: true,
    },
    ...rivals,
  ];
  s.table = {};
  for (const t of s.leagueTeams)
    s.table[t.id] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
  s.schedule = buildSchedule(s.leagueTeams.map((t) => t.id));
  s.rank = null;
}
function standings(s) {
  const rows = s.leagueTeams.map((t) => {
    const r = s.table[t.id] || { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
    return {
      id: t.id,
      clubId: t.clubId || null,
      sourceUid: t.sourceUid != null ? t.sourceUid : null,
      name: t.name,
      short: t.short,
      isPlayer: !!t.isPlayer,
      power: t.power,
      p: r.p,
      w: r.w,
      d: r.d,
      l: r.l,
      gf: r.gf,
      ga: r.ga,
      gd: r.gf - r.ga,
      pts: r.pts,
    };
  });
  // 同分末位按当前俱乐部身份打破平局，转任不改变同一场比赛后的排名。
  const key = (row) =>
    s.career?.sim?.domestic
      ? row.isPlayer
        ? s.clubId
        : row.id.replace(/^db_/, "")
      : row.id;
  rows.sort(
    (a, b) =>
      b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || (key(a) < key(b) ? -1 : 1),
  );
  rows.forEach((r, i) => {
    r.rank = i + 1;
  });
  return rows;
}
function playerRank(s) {
  const row = standings(s).find((r) => r.isPlayer);
  return row ? row.rank : null;
}
function applyPointsDeduction(s, n) {
  s.pointsDeducted = (s.pointsDeducted || 0) + n;
  s.table.player.pts = Math.max(0, s.table.player.pts - n);
  s.rank = playerRank(s);
}
function poisson(lambda) {
  const L = Math.exp(-lambda);
  let k = 0,
    p = 1;
  do {
    k++;
    p *= rng();
  } while (p > L && k < 30);
  return Math.min(k - 1, 9);
}

/* ---------- 赛段模拟 ---------- */
function simulateWindow(s) {
  if (s.liveMatch && (!s.matchDay.league || s.liveMatch.phase !== "full_time")) return;
  const win = matchWindowFor(s) || ROUND_INFO[s.round].matches;
  const [from, to] = win;
  const group: DomesticGroup = footballWorld(s).domestic?.groups[s.league];
  const cursor = s.matchDay?.league;
  if (!cursor && group && group.played >= to) return;
  // 暂停点前的每场比赛都已入账。比分流和射手流分别续接，不重复统计同轮其它球队。
  const scorers = matchStream(worldRandom(s, "scorers/" + s.league), cursor?.scorers);
  const random = matchStream(worldRandom(s, "league/" + s.league), cursor?.random);
  if (group) {
    for (const team of s.leagueTeams) group.table[domesticId(team)] = s.table[team.id];
  }
  const beforeRank = s.rank;
  if (!cursor) lockRegistration(s);
  const tour = s.director.tour;
  const prep = round1(tourPreparation(s));
  const congested = [s.cupRun, s.domesticCupRun].some((cup) =>
    cup && !cup.eliminated && !cup.won &&
    cup.nodes.some((node) => node.round === s.round && node.status === "pending"),
  );
  const dirMod = cursor?.dirMod ?? consumeDirectiveModifiers(s);
  const results = cursor?.results ?? [];
  let fatiguePenalty = cursor?.fatiguePenalty ?? 0;
  let injuryRisk = cursor?.injuryRisk ?? 0;
  let w = cursor?.w ?? 0;
  let d = cursor?.d ?? 0;
  let l = cursor?.l ?? 0;
  let gf = cursor?.gf ?? 0;
  let ga = cursor?.ga ?? 0;
  let pts = cursor?.pts ?? 0;

  for (let rd = cursor?.rd ?? from; rd <= to; rd++) {
    const resume = rd === cursor?.rd;
    const pressure = resume ? new Map(cursor.pressure) : leaguePressure(s, s.league);
    const tableBefore = resume ? cursor.tableBefore : s.round >= 10 ? standings(s) : null;
    const fixtures = s.schedule[rd - 1] || [];
    for (let slot = resume ? cursor.slot : 0; slot < fixtures.length; slot++) {
      const [hid, aid] = fixtures[slot];
      const ht = findTeam(s, hid),
        at = findTeam(s, aid);
      const host = domesticSide(s, s.league, domesticId(ht), true, ht.power);
      const visitor = domesticSide(s, s.league, domesticId(at), true, at.power);
      const managed = hid === "player" || aid === "player";
      const ours = hid === "player" ? host : visitor;
      if (managed) {
        ours.points += dirMod.powerDelta;
        ours.wear += (100 - (tour?.fitness ?? 100)) / 500;
        ours.loadMult = dirMod.fatigueMult;
        ours.injuryMult = dirMod.injuryMult;
      }
      for (const [team, side] of [[ht, host], [at, visitor]]) {
        if (!team.isPlayer) {
          team.power = side.power;
          s.world.leaguePowers[s.league][team.id] = side.power;
        }
      }
      const opp = hid === "player" ? at : ht;
      const focus = managed && tableBefore ? leagueVipStage(s, opp, tableBefore) : "";
      const meta = managed ? {
        kind: "league" as const, round: rd,
        competition: s.league, label: "第 " + rd + " 轮",
        focus: focus || (s.director.relations[opp.name] <= -20 ? "宿敌交锋"
          : rd === from && dirMod.spec?.id === "derby_bet" ? "焦点战豪赌" : ""),
      } : undefined;
      const match = playFixture(s, host, visitor, random, undefined, pressure, meta);
      if (managed && s.liveMatch?.phase === "idle") {
        s.matchDay.league = {
          rd, slot, dirMod, results, pressure: [...pressure], tableBefore, fatiguePenalty,
          injuryRisk, w, d, l, gf, ga, pts, random: random.used, scorers: scorers.used,
        };
        return;
      }
      if (resume && managed) delete s.matchDay.league;
      const { hg: gh, ag: gA } = match;
      scoreDomesticGame(s.table[hid], s.table[aid], gh, gA);
      const ownPlan = hid === "player" ? match.left : match.right;
      const fixture = managed
        ? recordFixture(s, rd, hid === "player" ? gh : gA, ours.sel, [...ownPlan.swaps.values()],
            matchScorers(match.timeline, match.timeline.managed, true))
        : null;
      if (managed) {
        fatiguePenalty += ownPlan.power.physical;
        injuryRisk += ours.players.reduce((n, p) => n + strainRisk(p, s.staff.medical.level), 0)
          * dirMod.injuryMult;
      }
      match.finish();
      let revenge = [];
      if (group) {
        // 详细比赛的双方都从时间轴登记实际出场和射手，后台场次才需要抽取归属。
        const appearances = (side, index: number, goals: number) => {
          if (!managed) return domesticGoals(side, goals, scorers);
          if (index === match.timeline.managed) return managedGoals(s, fixture);
          const plan = index === 0 ? match.left : match.right;
          const subs = [...plan.swaps.values()];
          return {
            players: [...side.players, ...subs],
            lineup: [...side.lineup, ...subs.map(worldPersonKey)],
            subs: subs.length,
            scorers: matchScorers(match.timeline, index, false),
          };
        };
        const left = appearances(host, 0, gh);
        const right = appearances(visitor, 1, gA);
        revenge = domesticFixture(
          s,
          group,
          s.league,
          rd,
          slot,
          domesticId(ht),
          domesticId(at),
          left,
          right,
        );
      }
      if (!group && hid === "player" && !s.scenario) {
        // 旧档没有全世界赛历时，也按当前联赛已完成的真实主场确认散票。
        recordGate(s, s.league, rd, s.clubId, domesticId(at));
      }
      if (managed) {
        // 主场票据由国内赛历登记后，才冻结本场回放摘要。
        commitTimeline(s, match.timeline);
        const isHome = hid === "player",
          opp = isHome ? at : ht;
        const pg = isHome ? gh : gA,
          og = isHome ? gA : gh;
        const result = pg > og ? "W" : pg < og ? "L" : "D";
        const ex = s.director.formerCoach;
        if (!isHome && ex?.club === opp.name) {
          addNews(
            s,
            "match",
            "客场重逢",
            ex.name + " 带队迎战旧主",
            opp.name +
              " " +
              og +
              "–" +
              pg +
              " " +
              s.clubName +
              (result === "L" ? "，前任复仇登上热搜" : "，赛后双方握手致意"),
            result === "L" ? "warn" : "info",
          );
          delete s.director.formerCoach;
        }
        results.push({
          incidents: match.notes,
          xg: match.xg[isHome ? 0 : 1],
          opponentXg: match.xg[isHome ? 1 : 0],
          power: ownPlan.power.power,
          fatigue: round1(ownPlan.power.physical),
          ...fixture,
          revenge,
          round: rd,
          vipStage: tableBefore ? leagueVipStage(s, opp, tableBefore) : "",
          oppId: opp.id,
          opponent: opp.name,
          oppShort: opp.short,
          home: isHome,
          gf: pg,
          ga: og,
          result,
        });
        if (result === "W") {
          w++;
          pts += 3;
        } else if (result === "D") {
          d++;
          pts += 1;
        } else l++;
        gf += pg;
        ga += og;
      }
    }
  }
  s.simMods = { boost: 0, penalty: 0 };
  if (results.length) s.lastOpponent = results[results.length - 1].opponent;

  // 体能和动量已逐场结算，赛段汇总仅作展示。
  if (tour) {
    tour.fitness = clamp(tour.fitness + (congested ? -8 : 10), 60, 100);
    tour.prep = s.round >= 7 ? 0 : round1(tour.prep * 0.6);
  }
  injuryRisk /= results.length;
  fatiguePenalty = round1(fatiguePenalty / results.length);
  s.director.adapt = Math.max(0, (s.director.adapt || 0) - results.length);
  s.rank = playerRank(s);
  s.lastWindow = {
    season: s.season,
    prep,
    positionLoss: xiPowerParts(s).posPenalty,
    injuryRisk,
    round: s.round,
    from,
    to,
    results,
    w,
    d,
    l,
    gf,
    ga,
    pts,
    rank: s.rank,
    rankBefore: beforeRank,
    fatiguePenalty,
  };
  // 比分统一从本队视角记录。只在赛段结算时写入，打开战报不会重复入档。
  const form = worldClub(s, s.clubId).form;
  const streak = form.wins >= 2 ? form.wins + " 连胜" : form.losses >= 2 ? form.losses + " 连败" : "";
  const scores = results.map(game => {
    const margin = game.gf - game.ga;
    const label = margin >= 3 ? "大胜" : margin <= -3 ? "惨败" : "";
    return ["第" + game.round + "轮", game.home ? "主场" : "客场", game.opponent,
      game.gf + "–" + game.ga, label, ...game.incidents].filter(Boolean).join(" ");
  });
  remember(s, [s.league, ...scores, streak, "排名第 " + s.rank].filter(Boolean).join(" · "), null, "比赛");
  // 仅保留本季真实踢过的窗口，旧档不补造历史比赛。
  if (s.director.leagueReports?.[0]?.season !== s.season)
    s.director.leagueReports = [];
  s.director.leagueReports.push(s.lastWindow);
  s.roundResults = results;

  const avg = pts / results.length;
  let td = 0,
    pd = 0,
    rdlt = 0;
  if (avg >= 2.0) {
    td = 3;
    pd = 2;
    rdlt = 2;
  } else if (avg <= 0.85) {
    td = -4;
    pd = -1;
    rdlt = -2;
  }
  if (td < 0 && s.staff.pr.level >= 3) td = Math.min(0, td + 1);
  s.trust = clamp(s.trust + td, 0, 100);
  if (s.coach) {
    const ambBonus = avg >= 2.0 && s.coach.ambition >= 80 ? 2 : 0;
    s.coach.power = clamp(s.coach.power + pd + ambBonus, 0, 100);
    s.coach.relation = clamp(s.coach.relation + rdlt, 0, 100);
  }

  const star = pickBestStar(s);
  const headlineBody =
    avg >= 2
      ? `${star ? star.name + " 领衔爆发，" : ""}进 ${gf} 球失 ${ga} 球豪取 ${pts} 分，暂列第 ${s.rank} 名！`
      : avg <= 0.85
        ? `面对 ${s.lastOpponent || "强敌"} 等对手仅拿 ${pts} 分跌至第 ${s.rank} 名，${s.coach ? s.coach.name : "球队"} 与管理层双双承压！`
        : `进 ${gf} 球失 ${ga} 球拿 ${pts} 分暂列第 ${s.rank} 名（目标：${s.board.goal_label}），积分榜胶着。`;

  addNews(
    s,
    "match",
    `第 ${from}–${to} 轮战报`,
    `${w}胜 ${d}平 ${l}负 · 暂列第 ${s.rank} 名`,
    [headlineBody, ...results.filter((r) => r.incidents.length)
      .map((r) => "第" + r.round + "轮 " + r.incidents.join("，"))].join(" · "),
    avg >= 2 ? "good" : avg <= 0.85 ? "bad" : "neutral",
  );

  if (typeof settleDirectiveAfterWindow === "function" && dirMod.spec) {
    settleDirectiveAfterWindow(s, dirMod.spec, s.lastWindow);
  }
  if (typeof hasPerk === "function" && hasPerk(s, "fin_interest") && usableCash(s) >= 25) {
    s.cash = round1(s.cash + 2.5);
    recordLedger(s, "资本生息理财收益", 2.5);
    pushTurnRecap(s, "天赋【资本生息】生效：充裕现金自动生息 +€2.5M");
  }
  evaluatePostMatch(s);
  ownerMatchHook(s, avg);
  tickAtmosphereAfterMatch(s, s.lastWindow);
  syncDominion(s);
  checkFailures(s);
}

// 同一赛段的联赛与欧战共享伤停，全部结束后才恢复，新增的伤病从下赛段生效。
function finishWindowHealth(s) {
  for (const p of [...s.squad, ...s.loanedPlayers, ...s.world.youth]) {
    if (recoverPlayer(s, p)) {
      remember(s, "伤愈复出，恢复出战资格", p, "阵容");
      addNews(
        s,
        "medical",
        "伤愈复出",
        `${p.name} 伤愈归队合练`,
        "医疗组亮起绿灯，已恢复正式比赛出战资格。",
        "good",
      );
    }
  }
}
