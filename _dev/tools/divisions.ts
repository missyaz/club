// 当地联赛按游戏设定分组，名单以本地库稳定 UID 为准，不依赖联赛名称或实时网络。
// 仅更新本地球员快照时运行 node _dev/tools/divisions.ts，常规构建只读 JSON。
const fs = require("node:fs") as typeof import("node:fs");
const path = require("node:path") as typeof import("node:path");
const root = path.resolve(__dirname, "../..");
const national = [
  { top: "英超", lower: "英冠", size: 20, lowerSize: 24, bonus: 15 },
  { top: "西甲", lower: "西乙", size: 20, bonus: 5 },
  { top: "意甲", lower: "意乙", size: 20, bonus: 5 },
  { top: "德甲", lower: "德乙", size: 18, bonus: 5 },
  { top: "法甲", lower: "法乙", size: 18, bonus: 4 },
  { top: "中超", lower: "中甲", size: 16, bonus: 2 },
  { top: "葡超", lower: "葡甲", size: 18, bonus: 3 },
  { top: "荷甲", lower: "荷乙", size: 18, bonus: 3 },
];
const selected: Record<string, number[]> = {
  西乙: [
    1711, 1747, 1770, 1661, 1753, 1682, 1678, 1744, 4212293, 1660, 1680, 1748,
    4200565, 4212180, 1728, 2096, 1705, 1690, 1701, 4212201,
  ],
  意乙: [
    1148, 1179, 1167, 2194, 2199, 1126, 1166, 1109, 1119, 1147, 1120, 1172,
    829172, 1137, 1108, 1154, 700174, 43018340, 1164, 1116,
  ],
  德乙: [
    920, 2246, 921, 893, 923, 945, 905, 909, 931, 108996, 121198, 903, 2232,
    2245, 2252, 121199, 2234, 934,
  ],
  法乙: [
    828, 859, 2047, 857, 1970, 840, 1992, 852, 873, 2048, 2062, 2072, 2088, 827,
    85052676, 830, 876, 2002,
  ],
  中甲: [
    2000328116, 2000337849, 2000290077, 23318344, 23340435, 2000183927,
    2000337868, 34039002, 2000208928, 2000082639, 2000439194, 2000328111,
    2000208914, 2000525355, 23491850, 2000260499,
  ],
  葡甲: [
    1476, 2386, 1480, 1485, 2438, 2403, 2393, 1491, 2422, 1474, 1477, 2387,
    2388, 2406, 2404, 2384, 735843, 2416,
  ],
  荷乙: [
    1047, 1046, 986, 993, 1032, 836798, 997, 1003, 1033, 1044, 1005, 1001, 1022,
    1002, 1040, 1017, 1021, 2330,
  ],
};

const round = (x: number) => Math.round(x * 10) / 10;

function position(raw: string) {
  const code = raw.split(",")[0];
  if (code === "GK") return "门将";
  if (code === "DC") return "中卫";
  if (/^(W?B|D)[RL]/.test(code)) return "边后卫";
  if (code === "DM") return "后腰";
  if (/^A?M[RL]/.test(code)) return "边锋";
  if (code.startsWith("ST")) return "前锋";
  return "中场";
}

// 先排除原数据库已占用的身份，尤其是已在青训、自由身或转会池中的球员。
function occupiedIds(db) {
  return new Set(
    [
      ...db.clubs.flatMap((c) => [...c.core_squad, ...c.youth_candidates]),
      ...db.transfer_market_pool,
      ...Object.values<any[]>(db.prospect_pool).flat(),
      ...db.veteran_free_agents,
      ...db.free_agent_coaches,
      ...db.clubs.map((c) => c.current_coach),
      ...db.clubs.flatMap((c) => Object.values<any>(c.staff)),
      ...Object.values<any[]>(db.staff_pool).flat(),
    ].map((p) => p.source_uid),
  );
}

// 先按原岗位筛人，再按两项专长择优，每个岗位使用独立身份。
const staffRoles = [
  [
    "chief_scout",
    /Scout|Recruitment Analyst/,
    "judging_player_ability",
    "judging_player_potential",
    "识才",
    "鉴潜",
  ],
  [
    "cfo",
    /Director|Chairperson/,
    "negotiating",
    "people_management",
    "谈判",
    "管理",
  ],
  [
    "medical",
    /Physio|Doctor|Sports Scientist/,
    "physiotherapy",
    "sports_science",
    "理疗",
    "运动科学",
  ],
  [
    "youth",
    /Youth Development|Coach/,
    "working_with_youngsters",
    "judging_player_potential",
    "育才",
    "鉴潜",
  ],
  [
    "pr",
    /Assistant Manager|Performance Analyst/,
    "motivating",
    "people_management",
    "激励",
    "管理",
  ],
] as const;

function pickStaff(staff) {
  return staffRoles.map(([, jobs, a, b]) => {
    const score = (p) => p[a + "_20"] + p[b + "_20"];
    const best = staff
      .filter((p) => jobs.test(p.jobs))
      .sort((left, right) => score(right) - score(left))[0];
    return best && [best.uid, best.name, best[a + "_20"], best[b + "_20"]];
  });
}

function snapshot(db) {
  const file = path.join(root, "data", "fmsave.sqlite");
  const source = new (require("node:sqlite").DatabaseSync)(file, {
    readOnly: true,
  });
  const taken = occupiedIds(db);
  const ids = Object.values(selected).flat();
  const teams = source
    .prepare(
      "SELECT uid, short_name, reputation FROM clubs WHERE uid IN (" +
        ids +
        ") ORDER BY uid",
    )
    .all();
  const players = source
    .prepare(
      "SELECT uid, name, nation_id, reputation_current, age, ability_current, " +
        "ability_potential, club_uid, natural_positions, contract_wage, contract_end, transfer_value " +
        "FROM players WHERE club_uid IN (" +
        ids +
        ") AND age >= 16 ORDER BY ability_current DESC, uid",
    )
    .all()
    .filter((p) => !taken.has(p.uid));
  const personnel = source
    .prepare("SELECT * FROM staff WHERE club_uid IN (" + ids + ") ORDER BY uid")
    .all()
    .filter((m) => !taken.has(m.uid));
  source.close();
  return teams.map((c) => {
    const all = players.filter((p) => p.club_uid === c.uid);
    const keepers = all.filter((p) => p.natural_positions === "GK").slice(0, 2);
    const squad = [
      ...keepers,
      ...all.filter((p) => p.natural_positions !== "GK").slice(0, 21),
    ];
    const staff = personnel.filter((p) => p.club_uid === c.uid);
    const boss = staff
      .filter((p) => p.jobs === "Manager")
      .sort((a, b) => b.tactical_20 - a.tactical_20)[0];
    return [
      c.uid,
      c.short_name.replace(/足球俱乐部$|职业俱乐部$|一队$/, ""),
      c.reputation,
      boss && [boss.uid, boss.name, Math.round(36 + boss.tactical_20 * 2.4)],
      squad.map((p) => [
        p.uid,
        p.name,
        position(p.natural_positions),
        p.age,
        Math.round(p.ability_current / 2),
        Math.round(p.ability_potential / 2),
        Math.max(0.1, round(p.transfer_value / 1e6)),
        Math.max(0.1, round(p.contract_wage / 1000)),
        Math.max(1, Number(p.contract_end?.slice(0, 4) || 2027) - 2026),
        p.nation_id,
        p.reputation_current,
      ]),
      pickStaff(staff),
    ];
  });
}

function makeClub(db, source, league: string, rank: number, size: number) {
  const [uid, name, reputation, manager, list, personnel] = source;
  const tactics = db.notes.tactic_enum;
  const tactic = tactics[uid % tactics.length];
  const q = size >= 20 ? 3 : 2;
  const goal = rank <= q ? q : rank <= size / 2 ? size / 2 : size - q;
  const hint =
    goal === q ? "直接升级" : goal === size / 2 ? "联赛上半区" : "稳住排名";
  const squad = list.slice();
  // 两家荷兰俱乐部的本地数据不足，补位人员使用独立编号段和可见的虚构标识。
  while (squad.length < 23) {
    const i = squad.length;
    const positions = ["中卫", "边后卫", "后腰", "中场", "边锋", "前锋"];
    squad.push([
      4_000_000_000 + uid * 100 + i,
      name + "青训" + (i + 1) + "（虚构）",
      positions[i % 6],
      18 + (i % 6),
      38 + (i % 9),
      52 + (i % 9),
      0.2,
      0.5,
      2,
      158,
      1200,
    ]);
  }
  const core = squad
    .map(
      ([
        id,
        player,
        pos,
        age,
        ability,
        pa,
        fee,
        salary,
        years,
        nation,
        renown,
      ]) => ({
        player_id: "real_" + id,
        source_uid: id,
        source_club_name: name,
        name: player,
        position: pos,
        age,
        ability,
        potential: Math.max(ability, pa),
        market_value_m: fee,
        wage_k: salary,
        contract_years: years,
        nation,
        renown,
        role_promise: age < 22 && pa > ability + 8 ? "未来之星" : "轮换奇兵",
        tactic_tags: [
          ...new Set([
            tactics[id % tactics.length],
            id % 3 ? tactic : "快速防反",
          ]),
        ],
        traits: [],
      }),
    )
    .sort((a, b) => b.ability - a.ability);
  core.forEach((p, i) => {
    if (i < 11) p.role_promise = i < 2 ? "绝对核心" : "常规主力";
  });
  const wage = round(core.reduce((sum, p) => sum + p.wage_k, 0));
  const budget = round(Math.max(3, (reputation - 3000) / 320 + wage / 60));
  const staff = Object.fromEntries(
    staffRoles.map(([role, , , , a, b], i) => {
      const p = personnel[i];
      if (!p) {
        return [
          role,
          {
            source_uid: "staff_" + uid + "_" + i,
            name:
              name + ["球探", "财务", "队医", "青训", "公关"][i] + "（虚构）",
            level: 1,
            trait: "俱乐部内部任命",
          },
        ];
      }
      const average = (p[2] + p[3]) / 2;
      return [
        role,
        {
          source_uid: p[0],
          name: p[1],
          level: average >= 17.5 ? 3 : average >= 14 ? 2 : 1,
          trait: a + " " + p[2] + " · " + b + " " + p[3],
        },
      ];
    }),
  );
  const owner = db.clubs.filter((c) => c.league === "英冠")[uid % 24];
  return {
    club_id: "club_" + uid,
    source_uid: uid,
    display_name: name,
    league,
    reputation,
    archetype_hint: league + " · " + hint + " · " + owner.board.owner_style,
    owner_archetype: owner.owner_archetype,
    difficulty: goal === q ? "中高" : rank > size - q ? "困难" : "中等",
    style: {
      color: owner.style.color,
      ink: owner.style.ink,
      short: name.slice(0, 4),
      glyph: name.replace(/^[A-Za-z. ]+/, "").slice(0, 1),
      code: "C" + String(uid).slice(-3),
    },
    board: {
      goal_label: hint + "（前" + goal + "）",
      target_max_rank: goal,
      sack_trigger_rank: Math.min(size, goal + 6),
      initial_trust: 72,
      owner_style: owner.board.owner_style,
    },
    finance: {
      transfer_budget_m: budget,
      wage_cap_k: round(wage + Math.max(24, wage * 0.16)),
      current_wage_k: wage,
      ffp_margin_m: round(8 + budget * 0.45),
      sponsor_deal_m: round(5 + budget * 0.55),
    },
    locker_room_stability: 65 + (uid % 10),
    current_coach: {
      coach_id: "coach_" + uid,
      source_uid: manager?.[0] ?? "coach_auto_" + uid,
      name: manager?.[1] ?? name + "代理主帅（虚构）",
      archetype_hint: "主攻" + tactic + "体系",
      tactic,
      ability: manager?.[2] ?? Math.max(54, Math.round(reputation / 100)),
      ambition: 66,
      power: 35,
      relation: 66,
      kickback_risk: 0.1,
      contract_years: 2,
      release_clause_m: round(budget * 0.32),
    },
    staff,
    core_squad: core,
    youth_candidates: [],
  };
}

function appendDivisions(db, records) {
  const taken = occupiedIds(db);
  const source = new Map<number, any>(records.map((r) => [r[0], r]));
  const clubs = new Set(db.clubs.map((c) => c.source_uid));
  for (const { top, lower, size, lowerSize = size } of national) {
    if (db.clubs.filter((c) => c.league === top).length !== size)
      throw Error(top + "球队数不符");
    if (selected[lower]) {
      const entries = selected[lower].map((id) => source.get(id));
      if (entries.some((c) => !c)) throw Error(lower + "缺少本地球队资料");
      db.leagues.push(lower);
      entries
        .sort((a, b) => b[2] - a[2])
        .forEach((row, i) => {
          const c = makeClub(db, row, lower, i + 1, size);
          if (clubs.has(c.source_uid))
            throw Error(lower + "球队编号重复 " + c.source_uid);
          clubs.add(c.source_uid);
          for (const p of [
            ...c.core_squad,
            c.current_coach,
            ...Object.values(c.staff),
          ]) {
            if (taken.has(p.source_uid))
              throw Error("人员编号重复 " + p.source_uid);
            taken.add(p.source_uid);
          }
          db.clubs.push(c);
        });
    }
    if (db.clubs.filter((c) => c.league === lower).length !== lowerSize)
      throw Error(lower + "球队数不符");
  }
  if (
    new Set(db.leagues).size !== national.length * 2 ||
    clubs.size !== db.clubs.length
  )
    throw Error("联赛或俱乐部编号冲突");
  db.notes.domestic = national;
  db.notes.division_source =
    "本地存档游戏分组，财务、战术与目标为游戏设定，虚构补位人员已在姓名中标明。";
}

module.exports = appendDivisions;

if (require.main === module) {
  const db = JSON.parse(
    fs.readFileSync(path.join(root, "clubs_database.json"), "utf8"),
  );
  const records = snapshot(db);
  appendDivisions(db, records);
  const json =
    "[\n" + records.map((r) => JSON.stringify(r)).join(",\n") + "\n]\n";
  fs.writeFileSync(path.join(root, "data", "second-tiers.json"), json);
}
