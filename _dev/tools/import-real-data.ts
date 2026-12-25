// JSON 的可选市场标记与按区域组织的候选池使用统一结构，避免依赖某一条样本记录。
type DatabaseFile = typeof import("../../clubs_database.json");
type MarketRow = Omit<
  DatabaseFile["transfer_market_pool"][number],
  "is_kickback_trap" | "hidden_injury_risk"
> & {
  is_kickback_trap?: boolean;
  hidden_injury_risk?: boolean;
};
type ImportDatabase = Omit<
  DatabaseFile,
  "transfer_market_pool" | "prospect_pool"
> & {
  transfer_market_pool: MarketRow[];
  prospect_pool: Record<string, DatabaseFile["clubs"][number]["core_squad"]>;
};
("use strict");

// 用项目提供的真实球员/职员数据库重建 clubs_database.json。
// 只在每行一个对象的 players.json 上流式扫描，避免把 800MB 文件整体读入内存。
const fs = require("fs");
const path = require("path");
const readline = require("readline");

const ROOT = path.join(__dirname, "../..");
const DB_PATH = path.join(ROOT, "clubs_database.json");
const PLAYERS_PATH = path.join(ROOT, "players.json");
const STAFF_PATH = path.join(ROOT, "fmsave-staff.json");
const REFERENCE_DATE = Date.parse("2026-12-24T00:00:00Z");
const TACTICS = ["高位逼抢", "传控渗透", "快速防反", "三中卫翼卫", "边路传中"];

const round1 = (value) =>
  Math.round((Number(value) + Number.EPSILON) * 10) / 10;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

const CLUB_CONFIG = {
  eng_man_red: {
    rawName: "曼联足球俱乐部",
    rawUid: 680,
    shortName: "曼联",
    coach: 4054,
    coachHint: "擅长高位逼抢与年轻球员培养，更衣室管理亲和",
    staff: {
      chief_scout: 67040584,
      cfo: 2000336886,
      medical: 2000503203,
      youth: 5006222,
      pr: 2020273,
    },
  },
  eng_south_gulls: {
    rawName: "布莱顿及霍夫足球俱乐部",
    rawUid: 618,
    shortName: "布莱顿",
    coach: 92016245,
    coachHint: "年轻少帅，强调控球与高强度跑动，善于培养新人",
    staff: {
      chief_scout: 28095475,
      cfo: 29053289,
      medical: 67293827,
      youth: 2000231435,
      pr: 979725,
    },
  },
  esp_mad_white: {
    rawName: "皇家马德里",
    rawUid: 1734,
    shortName: "皇家马德里",
    coach: 4211733,
    coachHint: "经验丰富的防反大师，擅长杯赛博弈与临场调整",
    staff: {
      chief_scout: 67217282,
      cfo: 802507,
      medical: 2000582720,
      youth: 2000245668,
      pr: 2016467,
    },
  },
  ita_mil_inter: {
    rawName: "蓝黑米兰足球俱乐部",
    rawUid: 1135,
    shortName: "蓝黑米兰",
    coach: 7100168,
    coachHint: "少壮派教练，重视战术结构与三中卫体系",
    staff: {
      chief_scout: 6100561,
      cfo: 705228,
      medical: 703238,
      youth: 43129976,
      pr: 43029883,
    },
  },
  ger_dor_yellow: {
    rawName: "多特蒙德普足球俱乐部",
    rawUid: 906,
    shortName: "多特蒙德",
    coach: 8679,
    coachHint: "纪律严明、强调对抗与跑动的压迫流教练",
    staff: {
      chief_scout: 85013938,
      cfo: 8728250,
      medical: 2000055433,
      youth: 92030193,
      pr: 2000055408,
    },
  },
  fra_par_crown: {
    rawName: "巴黎圣日耳曼足球俱乐部",
    rawUid: 868,
    shortName: "巴黎圣日耳曼",
    coach: 1122,
    coachHint: "控球主导的铁腕主帅，强调阵容竞争与高强度压迫",
    staff: {
      chief_scout: 2000591234,
      cfo: 85091326,
      medical: 2000206114,
      youth: 2000237730,
      pr: 55001184,
    },
  },
};

// 八个市场目标均取自 players.json：能力、年龄、身价、周薪来自数据库；
// 要价是玩法内谈判参数（mkt_01 有风险溢价，其余与身价一致）。
const TARGET_CONFIG = [
  {
    slot: "mkt_01",
    uid: 19338229,
    position: "边锋",
    role: "常规主力",
    note: "主帅力推的高价嫡系；球探能洞察真实能力与身价",
  },
  {
    slot: "mkt_02",
    uid: 67276121,
    position: "边锋",
    role: "未来之星",
    note: "年轻边锋彩票，潜力尚未兑现；可用二转分成压低现金首付",
  },
  {
    slot: "mkt_03",
    uid: 67220013,
    position: "前锋",
    role: "绝对核心",
    note: "成熟锋线即战力，能边能中；多家球队关注，谈判易被抬价",
  },
  {
    slot: "mkt_04",
    uid: 91008253,
    position: "中卫",
    role: "常规主力",
    note: "合同半年内到期，转会费低；经纪人要求不低的周薪",
  },
  {
    slot: "mkt_05",
    uid: 37047741,
    position: "后腰",
    role: "绝对核心",
    note: "传控中场发动机，标价高、议价空间有限",
  },
  {
    slot: "mkt_06",
    uid: 91175513,
    position: "边后卫",
    role: "常规主力",
    note: "左路一条龙翼卫，高强度体系拼图",
  },
  {
    slot: "mkt_07",
    uid: 25042088,
    position: "前锋",
    role: "绝对核心",
    note: "纸面性价比高的前锋；高星医疗主管体检可发现旧伤隐患",
  },
  {
    slot: "mkt_08",
    uid: 67277674,
    position: "门将",
    role: "绝对核心",
    note: "年轻现代型门将，潜力与出球兼具",
  },
];

const FREE_AGENTS = [
  {
    coach_id: "fa_coach_01",
    uid: 1118,
    hint: "传控宗师（控球与阵地进攻顶级，但要求极高的话语权）",
    tactic: "传控渗透",
  },
  {
    coach_id: "fa_coach_02",
    uid: 8084,
    hint: "三中卫铁血教头（训练强度极高、个性强硬，短期提振明显）",
    tactic: "三中卫翼卫",
  },
  {
    coach_id: "fa_coach_03",
    uid: 601217,
    hint: "现代高压少帅（强调跑动、压迫和快速转换）",
    tactic: "高位逼抢",
  },
  {
    coach_id: "fa_coach_04",
    uid: 8076,
    hint: "务实防反名帅（看重纪律与大赛经验，适合快速止跌）",
    tactic: "快速防反",
  },
];

// 四个球探区的全部候选都来自 players.json：男足、非六队一线队、18–24岁。
// 不再用 first/last 姓名池随机造人；每个 UID 在一局内只会被球探发现一次。
const PROSPECT_POOL_CONFIG = {
  south_america: [
    19406072, 14254679, 14241924, 14217166, 78097775, 19400558, 14207517,
    19400559, 75055393, 14240629, 19375654, 14242277, 14236221, 14237001,
    19354887, 19383252,
  ],
  eredivisie: [
    37076261, 20048601, 37076129, 37084339, 67293621, 37066566, 19406956,
    39060484, 95076410, 73201858, 49048380, 19380662, 37086852, 49059670,
    72056298, 37076464,
  ],
  primeira: [
    18115012, 76063222, 67294883, 83243059, 71101331, 83228729, 83261914,
    71108246, 83257050, 91205042, 93142471, 19360961, 96121227, 19360960,
    36160674, 49053827,
  ],
  championship: [
    16337312, 13211018, 79033986, 28124569, 28126241, 36149211, 292380025,
    49056368, 28122211, 19409146, 43424699, 28121366, 28127065, 62248921,
    84161620, 27154801,
  ],
};

// 自由身老将也来自 players.json（男足、club_uid 为空）。他们没有现行合同与周薪，
// 所以 offer_wage_k 是玩法内的一年期报价，其余资料全部照搬数据库。
const VETERAN_FREE_AGENTS = [
  8435072, 27010436, 43017229, 37008299, 85045408, 67030696, 28053447, 28051370,
  67046591, 7458270, 56001538,
];

const staffValue = (row, key) => {
  const value = Number(row[`${key} (/20)`]);
  if (!Number.isFinite(value))
    throw new Error(`职员缺少属性 ${key}: ${row.Name}`);
  return value;
};

const mean = (values) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const fmt = (value) => String(Math.round(value * 10) / 10);

function coachProfile(row) {
  const fields = [
    "Tactical",
    "Technical",
    "Tactical Knowledge",
    "Motivating",
    "People Management",
    "Authority",
    "Adaptability",
    "Determination",
    "Working With Youngsters",
    "Judging Player Ability",
    "Judging Player Potential",
    "Fitness",
  ];
  const average = mean(fields.map((field) => staffValue(row, field)));
  return {
    ability: clamp(Math.round(average * 5 + 8), 1, 99),
    ambition: clamp(Math.round(staffValue(row, "Determination") * 5), 1, 99),
    power: clamp(Math.round(staffValue(row, "Authority") * 3), 0, 100),
    average,
  };
}

function staffProfile(role, row) {
  const value = (key) => staffValue(row, key);
  let score;
  let level;
  let trait;
  if (role === "chief_scout") {
    const ability = value("Judging Player Ability");
    const potential = value("Judging Player Potential");
    score = (ability + potential) / 2;
    level = score >= 17.5 ? 3 : score >= 15 ? 2 : 1;
    trait = `识才 ${fmt(ability)} · 鉴潜 ${fmt(potential)}`;
  } else if (role === "cfo") {
    const negotiating = value("Negotiating");
    const people = value("People Management");
    const determination = value("Determination");
    score = (negotiating + people + determination) / 3;
    level = score >= 16 ? 3 : score >= 12 ? 2 : 1;
    trait = `谈判 ${fmt(negotiating)} · 管理 ${fmt(people)}`;
  } else if (role === "medical") {
    const physio = value("Physiotherapy");
    const science = value("Sports Science");
    score = (physio + science) / 2;
    level = score >= 18 ? 3 : score >= 15.5 ? 2 : 1;
    trait = `理疗 ${fmt(physio)} · 运动科学 ${fmt(science)}`;
  } else if (role === "youth") {
    const coaching = value("Working With Youngsters");
    const potential = value("Judging Player Potential");
    const people = value("People Management");
    score = 0.65 * coaching + 0.25 * potential + 0.1 * people;
    level = score >= 18 ? 3 : score >= 15 ? 2 : 1;
    trait = `育才 ${fmt(coaching)} · 鉴潜 ${fmt(potential)}`;
  } else {
    const motivating = value("Motivating");
    const people = value("People Management");
    const authority = value("Authority");
    score = (motivating + people + authority) / 3;
    level = score >= 16 ? 3 : score >= 10 ? 2 : 1;
    trait = `激励 ${fmt(motivating)} · 管理 ${fmt(people)}`;
  }
  return { name: row.Name, level, trait, score };
}

const positionsOf = (player) =>
  String(player.natural_positions || "")
    .toUpperCase()
    .split(/[;,\s]+/)
    .filter(Boolean);

function positionOf(player) {
  const groups: [string[], string][] = [
    [["GK"], "门将"],
    [["SW"], "中卫"],
    [["DC"], "中卫"],
    [["WBL", "DL"], "边后卫"],
    [["WBR", "DR"], "边后卫"],
    [["DM"], "后腰"],
    [["MC"], "中场"],
    [["AMC"], "中场"],
    [["AML", "ML"], "边锋"],
    [["AMR", "MR"], "边锋"],
    [["STC", "ST"], "前锋"],
  ];
  for (const token of positionsOf(player)) {
    for (const [tokens, label] of groups)
      if (tokens.includes(token)) return label;
  }
  return "中场";
}

function tacticTags(player) {
  const v = (key) => Number(player[`attributes_${key}`] || 0);
  const positions = positionsOf(player);
  const has = (...tokens) => tokens.some((token) => positions.includes(token));
  const tags = new Set();
  if (has("GK")) {
    if (v("kicking") >= 14 || v("passing") >= 13) tags.add("传控渗透");
    if (v("rushing_out") >= 12 || v("acceleration") >= 12) tags.add("高位逼抢");
    if (v("reflexes") >= 15 || v("rushing_out") >= 12) tags.add("快速防反");
    if (!tags.size) tags.add("传控渗透");
    return TACTICS.filter((name) => tags.has(name));
  }
  const wide = has("DL", "DR", "WBL", "WBR", "ML", "MR", "AML", "AMR");
  const inside = has("DM", "MC", "AMC");
  const fullBack = has("DL", "DR", "WBL", "WBR");
  if (
    v("work_rate") >= 13 &&
    v("stamina") >= 12 &&
    (v("pace") >= 12 || inside || fullBack)
  )
    tags.add("高位逼抢");
  if (
    v("passing") >= 13 &&
    (v("technique") >= 13 ||
      v("first_touch") >= 13 ||
      v("vision") >= 14 ||
      v("composure") >= 15)
  ) {
    tags.add("传控渗透");
  }
  if (v("pace") >= 14 && (v("acceleration") >= 13 || v("off_the_ball") >= 13))
    tags.add("快速防反");
  if (
    has("DC") ||
    fullBack ||
    (inside && (v("work_rate") >= 13 || v("stamina") >= 13)) ||
    (wide && v("stamina") >= 13)
  )
    tags.add("三中卫翼卫");
  if ((wide && v("crossing") >= 12) || (has("STC", "ST") && v("heading") >= 13))
    tags.add("边路传中");
  return TACTICS.filter((name) => tags.has(name));
}

const TRAIT_LABELS = {
  runs_with_ball_often: "盘带推进",
  tries_killer_balls_often: "直塞好手",
  shoots_from_distance: "远射威胁",
  gets_forward_whenever_possible: "积极前插",
  dictates_tempo: "中场节拍器",
  tries_long_range_passes: "长传调度",
  moves_into_channels: "无球穿插",
  runs_with_ball_down_right: "右路突击",
  runs_with_ball_down_left: "左路突击",
  runs_with_ball_through_centre: "中路突破",
  likes_to_try_to_beat_offside_trap: "反越位",
  knocks_ball_past_opponent: "人球分过",
  comes_deep_to_get_ball: "回撤接应",
  dives_into_tackles: "果断放铲",
  avoids_using_weaker_foot: "单脚利刃",
  tries_long_shots: "远射威胁",
  tries_tricks_often: "花活",
  tries_one_twos_often: "撞墙配合",
  cuts_inside_from_left: "左路内切",
  cuts_inside_from_right: "右路内切",
  likes_to_beat_man_often: "过人好手",
};

function traitsFor(player, derived) {
  const { age, ability, potential, wage_k, contract_years } = derived;
  const v = (key) => Number(player[`attributes_${key}`] || 0);
  const important = [];
  if (age <= 22 && potential >= 80) important.push("潜力新星");
  if (v("leadership") >= 16) important.push("领袖");
  if (v("injury_proneness") >= 12) important.push("伤病隐患");
  if (wage_k >= 200 && age >= 28) important.push("高薪包袱");
  if (
    Number(player.personality_controversy) >= 13 ||
    Number(player.personality_professionalism) <= 9
  )
    important.push("易闹情绪");
  if (contract_years <= 1) important.push("合同年");
  const rawTraits = String(player.traits || "")
    .split(";")
    .map((code) => TRAIT_LABELS[code.trim()])
    .filter(Boolean);
  return [...new Set([...important, ...rawTraits])].slice(0, 5);
}

function contractYears(player) {
  const end = Date.parse(player.contract_end);
  if (!Number.isFinite(end)) return 1;
  return Math.max(1, Math.ceil((end - REFERENCE_DATE) / (86400000 * 365.25)));
}

function roleOf(player, derived) {
  const status = player.contract_squad_status;
  if (derived.age <= 22 && derived.potential >= 80) return "未来之星";
  if (status === "star_player") return "绝对核心";
  if (status === "important_player")
    return derived.age >= 24 ? "绝对核心" : "未来之星";
  if (status === "regular_starter" || status === "first_choice_goalkeeper")
    return "常规主力";
  return "轮换奇兵";
}

function playerProfile(player) {
  const ability = clamp(Math.round(Number(player.ability_current) / 2), 1, 99);
  const potential = clamp(
    Math.max(ability, Math.round(Number(player.ability_potential) / 2)),
    ability,
    99,
  );
  const age = Number(player.age);
  const wage_k = round1(Number(player.contract_wage || 0) / 1000);
  const contract_years = contractYears(player);
  const rawValue = Number(player.transfer_value || 0);
  const market_value_m =
    rawValue > 0
      ? round1(rawValue / 1000000)
      : round1(Math.max(0.3, Math.min(40, (ability - 30) * 0.6)));
  const derived = { age, ability, potential, wage_k, contract_years };
  return {
    player_id: `real_${player.uid}`,
    source_uid: player.uid,
    source_club_name: player.club_name || null,
    name: player.name,
    position: positionOf(player),
    age,
    ability,
    potential,
    market_value_m,
    wage_k,
    contract_years,
    role_promise: roleOf(player, derived),
    tactic_tags: tacticTags(player),
    traits: traitsFor(player, derived),
  };
}

async function scanPlayers(targetUids, prospectUids, veteranUids) {
  const byClub = Object.fromEntries(
    Object.keys(CLUB_CONFIG).map((id) => [id, []]),
  );
  const youthByClub = Object.fromEntries(
    Object.keys(CLUB_CONFIG).map((id) => [id, []]),
  );
  const rawByClubName = new Map(
    Object.entries(CLUB_CONFIG).map(([id, config]) => [config.rawName, id]),
  );
  const targets = new Map();
  const prospects = new Map();
  const veterans = new Map();
  const input = fs.createReadStream(PLAYERS_PATH, { encoding: "utf8" });
  const lines = readline.createInterface({ input, crlfDelay: Infinity });
  let rows = 0;
  for await (let line of lines) {
    let text = line.trim();
    if (!text || text === "[" || text === "]") continue;
    if (text.startsWith("[")) text = text.slice(1);
    if (text.endsWith(",")) text = text.slice(0, -1);
    if (!text) continue;
    let player;
    try {
      player = JSON.parse(text);
    } catch (error) {
      throw new Error(
        `players.json 解析失败（第 ${rows + 2} 行）: ${error.message}`,
      );
    }
    rows++;
    if (targetUids.has(player.uid)) targets.set(player.uid, player);
    if (prospectUids.has(player.uid)) prospects.set(player.uid, player);
    if (veteranUids.has(player.uid)) veterans.set(player.uid, player);
    const clubId = rawByClubName.get(player.club_name);
    if (!clubId) continue;
    const config = CLUB_CONFIG[clubId];
    // 只取男足一线队：女足是独立 club_uid，预备队/青年队/租借队不是 team_slot 0。
    if (
      player.club_uid === config.rawUid &&
      player.team_slot === 0 &&
      player.team_club_uid === null
    ) {
      byClub[clubId].push(player);
    } else if (
      player.club_uid === config.rawUid &&
      player.contract_club_uid === config.rawUid &&
      Number(player.age) <= 21
    ) {
      // 男足青训/预备队：女足青年队的 contract_club_uid 是另一支 2000… 段球队，不是本队。
      youthByClub[clubId].push(player);
    }
  }
  return { byClub, youthByClub, targets, prospects, veterans, rows };
}

function auditClub(club) {
  const squad = club.core_squad;
  const wages = round1(squad.reduce((sum, player) => sum + player.wage_k, 0));
  if (wages !== club.finance.current_wage_k) {
    throw new Error(
      `${club.club_id} 周薪合计 ${wages} 与 current_wage_k ${club.finance.current_wage_k} 不一致`,
    );
  }
  const titles = new Set(squad.map((player) => player.name));
  if (titles.size !== squad.length)
    throw new Error(`${club.club_id} 存在同名球员`);
  console.log(
    `${club.club_id.padEnd(16)} ${club.display_name}  球员 ${String(squad.length).padStart(2)} 人  ` +
      `周薪 ${wages}K / 上限 ${club.finance.wage_cap_k}K  | 教练 ${club.current_coach.name} ` +
      `能力 ${club.current_coach.ability} 野心 ${club.current_coach.ambition} 权力 ${club.current_coach.power}`,
  );
  for (const role of ["chief_scout", "cfo", "medical", "youth", "pr"]) {
    const member = club.staff[role];
    console.log(
      `  ${role.padEnd(12)} ${member.name.padEnd(22)} Lv${member.level}  ${member.trait}`,
    );
  }
}

(async () => {
  const db: ImportDatabase = JSON.parse(fs.readFileSync(DB_PATH, "utf8"));
  const staffRows: {
    UID: number;
    Name: string;
    Clubs: string;
    Employment: string;
  }[] = JSON.parse(fs.readFileSync(STAFF_PATH, "utf8"));
  const staffByUid = new Map(staffRows.map((row) => [row.UID, row]));
  const clubs = new Map(db.clubs.map((club) => [club.club_id, club]));
  if (clubs.size !== 6) throw new Error(`预期 6 支球队，实际 ${clubs.size}`);
  const oldMarket = new Map(
    db.transfer_market_pool.map((target) => [target.player_id, target]),
  );
  const oldFa = new Map(
    db.free_agent_coaches.map((coach) => [coach.coach_id, coach]),
  );

  const targetUidList = TARGET_CONFIG.map((target) => target.uid);
  const prospectUidList = Object.values(PROSPECT_POOL_CONFIG).flat();
  const veteranUidList = [...VETERAN_FREE_AGENTS];
  const allSourceUidList = [
    ...targetUidList,
    ...prospectUidList,
    ...veteranUidList,
  ];
  const assertUniqueUids = (label, uids) => {
    if (new Set(uids).size !== uids.length)
      throw new Error(`${label}内存在重复球员 UID`);
  };
  assertUniqueUids("市场/球探/老将候选", allSourceUidList);
  const targetUids = new Set(targetUidList);
  const prospectUids = new Set(prospectUidList);
  const veteranUids = new Set(veteranUidList);
  const { byClub, youthByClub, targets, prospects, veterans, rows } =
    await scanPlayers(targetUids, prospectUids, veteranUids);
  if (rows < 100000) throw new Error(`players.json 扫描条数异常: ${rows}`);
  if (targets.size !== targetUids.size)
    throw new Error("部分市场目标未在 players.json 找到");
  if (prospects.size !== prospectUids.size)
    throw new Error("部分球探候选未在 players.json 找到");
  if (veterans.size !== veteranUids.size)
    throw new Error("部分自由身老将未在 players.json 找到");
  const squadUidList = Object.values(byClub)
    .flat()
    .map((player) => player.uid);
  const youthUidList = Object.values(youthByClub)
    .flat()
    .map((player) => player.uid);
  assertUniqueUids("六队一线队名单", squadUidList);
  assertUniqueUids("六队本队青训候选", youthUidList);
  const overlapUid = [
    ...allSourceUidList,
    ...squadUidList,
    ...youthUidList,
  ].find((uid, index, list) => list.indexOf(uid) !== index);
  if (overlapUid != null)
    throw new Error(`候选池与六队名单 UID 重叠: ${overlapUid}`);

  for (const [clubId, config] of Object.entries(CLUB_CONFIG)) {
    const club = clubs.get(clubId);
    if (!club) throw new Error(`缺少俱乐部 ${clubId}`);
    const rawSquad = byClub[clubId];
    if (!rawSquad.length) throw new Error(`${clubId} 未找到真实球员`);
    const oldWageCap = club.finance.wage_cap_k;
    const oldCurrentWage = club.finance.current_wage_k;
    const oldRoom = round1(oldWageCap - oldCurrentWage);
    const squad = rawSquad
      .map(playerProfile)
      .sort(
        (a, b) =>
          b.ability - a.ability ||
          b.potential - a.potential ||
          a.name.localeCompare(b.name),
      );
    const currentWage = round1(
      squad.reduce((sum, player) => sum + player.wage_k, 0),
    );
    club.display_name = config.shortName;
    club.core_squad = squad;
    club.finance.current_wage_k = currentWage;
    club.finance.wage_cap_k = round1(currentWage + oldRoom);

    const oldCoach = club.current_coach;
    const coachRaw = staffByUid.get(config.coach);
    if (!coachRaw) throw new Error(`找不到教练 ${config.coach}`);
    if (coachRaw.Clubs !== config.rawName)
      throw new Error(`教练 ${coachRaw.Name} 的俱乐部不匹配`);
    const coach = coachProfile(coachRaw);
    club.current_coach = {
      coach_id: oldCoach.coach_id,
      source_uid: config.coach,
      name: coachRaw.Name,
      archetype_hint: config.coachHint,
      tactic: oldCoach.tactic,
      ability: coach.ability,
      ambition: coach.ambition,
      power: coach.power,
      relation: oldCoach.relation,
      kickback_risk: oldCoach.kickback_risk,
      contract_years: oldCoach.contract_years,
      release_clause_m: oldCoach.release_clause_m,
    };

    for (const [role, uid] of Object.entries(config.staff)) {
      const row = staffByUid.get(uid);
      if (!row) throw new Error(`找不到职员 ${role}/${uid}`);
      if (row.Clubs !== config.rawName)
        throw new Error(`职员 ${row.Name} 的俱乐部不匹配`);
      const profile = staffProfile(role, row);
      club.staff[role] = {
        source_uid: uid,
        name: profile.name,
        level: profile.level,
        trait: profile.trait,
      };
    }
    const youthCandidates = youthByClub[clubId]
      .map(playerProfile)
      .sort(
        (a, b) =>
          b.potential - a.potential ||
          b.ability - a.ability ||
          a.name.localeCompare(b.name),
      );
    if (!youthCandidates.length)
      throw new Error(`${clubId} 未找到男足青训候选`);
    club.youth_candidates = youthCandidates;
    auditClub(club);
  }

  db.transfer_market_pool = TARGET_CONFIG.map((config) => {
    const raw = targets.get(config.uid);
    const old = oldMarket.get(config.slot);
    if (!old) throw new Error(`找不到旧市场槽位 ${config.slot}`);
    if (
      !["门将", "中卫", "边后卫", "后腰", "中场", "边锋", "前锋"].includes(
        config.position,
      )
    ) {
      throw new Error(
        `市场目标位置不在游戏位置表内: ${raw.name} (${config.position})`,
      );
    }
    const ability = clamp(Math.round(Number(raw.ability_current) / 2), 1, 99);
    const potential = clamp(
      Math.max(ability, Math.round(Number(raw.ability_potential) / 2)),
      ability,
      99,
    );
    const marketValue = round1(Number(raw.transfer_value) / 1000000);
    const wageK = round1(Number(raw.contract_wage) / 1000);
    const derived = {
      age: Number(raw.age),
      ability,
      potential,
      wage_k: wageK,
      contract_years: contractYears(raw),
    };
    if (!(marketValue > 0)) throw new Error(`市场目标 ${raw.name} 缺少身价`);
    const askingFee =
      config.slot === "mkt_01" ? round1(marketValue * 1.35) : marketValue;
    return {
      player_id: config.slot,
      source_uid: raw.uid,
      source_club_name: raw.club_name || null,
      name: raw.name,
      position: config.position,
      age: Number(raw.age),
      scouted_ability_range: `${Math.max(40, ability - 5)}–${Math.min(99, ability + 5)}`,
      true_ability: ability,
      potential,
      asking_fee_m: askingFee,
      fair_value_m: marketValue,
      market_value_m: marketValue,
      desired_wage_k: wageK,
      desired_role: config.role,
      club_patience: old.club_patience,
      agent_patience: old.agent_patience,
      tactic_tags: tacticTags(raw),
      traits: traitsFor(raw, derived),
      ...(old.is_kickback_trap ? { is_kickback_trap: true } : {}),
      ...(old.hidden_injury_risk ? { hidden_injury_risk: true } : {}),
      note: config.note,
    };
  });

  db.free_agent_coaches = FREE_AGENTS.map((config) => {
    const raw = staffByUid.get(config.uid);
    const old = oldFa.get(config.coach_id);
    if (!raw || raw.Employment !== "Free agent")
      throw new Error(`不是自由身教练: ${config.uid}`);
    const profile = coachProfile(raw);
    return {
      coach_id: config.coach_id,
      source_uid: raw.UID,
      name: raw.Name,
      archetype_hint: config.hint,
      tactic: config.tactic,
      ability: profile.ability,
      ambition: profile.ambition,
      initial_power: profile.power,
      kickback_risk: old.kickback_risk,
      asking_wage_m_year: old.asking_wage_m_year,
      release_clause_m: old.release_clause_m,
    };
  });

  db.prospect_pool = Object.fromEntries(
    Object.entries(PROSPECT_POOL_CONFIG).map(([region, uids]) => [
      region,
      uids
        .map((uid) => {
          const raw = prospects.get(uid);
          if (
            Object.values(CLUB_CONFIG).some(
              (config) => raw.club_uid === config.rawUid,
            )
          ) {
            throw new Error(`球探候选仍在六队中: ${raw.name}`);
          }
          if (Number(raw.age) < 18 || Number(raw.age) > 24)
            throw new Error(`球探候选年龄越界: ${raw.name}`);
          // players.json 没有独立性别字段：女足球员 UID 位于 2000000000 段，这里是导入时的防御性校验。
          if (raw.uid >= 2000000000)
            throw new Error(`球探候选不是成年男足球员: ${raw.name}`);
          return playerProfile(raw);
        })
        .sort(
          (a, b) =>
            b.potential - a.potential ||
            b.ability - a.ability ||
            a.name.localeCompare(b.name),
        ),
    ]),
  );

  db.veteran_free_agents = VETERAN_FREE_AGENTS.map((uid) => {
    const raw = veterans.get(uid);
    if (!raw) throw new Error(`找不到自由身老将 ${uid}`);
    if (raw.club_uid != null) throw new Error(`老将 ${raw.name} 仍有俱乐部`);
    if (raw.uid >= 2000000000)
      throw new Error(`老将候选不是成年男足球员: ${raw.name}`);
    const profile = playerProfile(raw);
    const offerWage = Math.max(
      20,
      Math.min(90, Math.round(((profile.ability - 55) * 4) / 5) * 5),
    );
    return {
      ...profile,
      player_id: `free_${uid}`,
      offer_wage_k: offerWage,
      free_agent_note:
        "自由身球员，数据库没有现行合同周薪；offer_wage_k 是游戏内一年期报价。",
    };
  });

  db.notes = {
    ...db.notes,
    name_policy:
      "真实球员、职员与主帅的姓名、年龄、能力、身价、周薪等资料取自项目提供的 players.json / fmsave-staff.json；随机新生代球员、职员与主帅由游戏程序生成，仅用于玩法，不对应真实人物。关系、话语权、引援风险等为玩法参数，故事与事件文案为游戏化演绎，不代表球员、职员或俱乐部官方立场。",
    wage_room_policy:
      "导入真实周薪后，薪资上限按「真实周薪合计 + 原玩法薪资空间」校准；其余玩法参数沿用。",
    market_pricing_policy:
      "市场目标身价、周薪、能力取自真实数据库；要价为游戏内谈判参数，其中 mkt_01 另含 35% 风险溢价。",
    scouting_policy:
      "球探池、青训池与自由身老将保留有限的真实男足球员，每局同一真实球员只出现一次；真实候选与程序生成的随机新生代交替提供。球探发掘完真实池后可继续考察新星，青训每季持续产出真实或新生代球员，制服组人才市场与选帅池每季也会刷新随机新生代职员和教练。",
    veteran_wage_policy:
      "自由身老将没有现行合同周薪，offer_wage_k 是按游戏内薪资结构给出的一年期报价；其余资料来自 players.json。",
    source_files: ["players.json", "fmsave-staff.json"],
  };

  const backupPath = path.join(
    require("os").tmpdir(),
    "clubs_database.pre-real-import.json",
  );
  if (!fs.existsSync(backupPath)) fs.copyFileSync(DB_PATH, backupPath);
  fs.writeFileSync(DB_PATH, `${JSON.stringify(db, null, 2)}\n`, "utf8");

  console.log(`\n已写入 ${DB_PATH}`);
  console.log("市场目标：");
  for (const target of db.transfer_market_pool) {
    console.log(
      `  ${target.player_id} ${target.name} | ${target.position} ${target.age}岁 CA${target.true_ability} PA${target.potential} ` +
        `| 身价 ${target.fair_value_m}M 周薪 ${target.desired_wage_k}K | ${target.tactic_tags.join("、")}`,
    );
  }
  console.log("自由身教练：");
  for (const coach of db.free_agent_coaches) {
    console.log(
      `  ${coach.coach_id} ${coach.name} | 能力 ${coach.ability} 野心 ${coach.ambition} 权力 ${coach.initial_power} | ${coach.tactic}`,
    );
  }
  console.log("真实球探池：");
  for (const [region, pool] of Object.entries(db.prospect_pool)) {
    console.log(
      `  ${region.padEnd(14)} ${pool.length}人 | ${pool
        .slice(0, 4)
        .map(
          (p) =>
            `${p.name}(${p.age}岁 ${p.position} ${p.ability}/${p.potential} ${p.wage_k}K)`,
        )
        .join("、")}`,
    );
  }
  console.log("真实青训库：");
  for (const club of db.clubs) {
    console.log(
      `  ${club.club_id.padEnd(16)} ${club.youth_candidates.length}人 | ` +
        club.youth_candidates
          .slice(0, 3)
          .map(
            (p) =>
              `${p.name}(${p.age}岁 ${p.position} ${p.ability}/${p.potential} ${p.wage_k}K)`,
          )
          .join("、"),
    );
  }
  console.log("真实自由身老将：");
  for (const player of db.veteran_free_agents) {
    console.log(
      `  ${player.source_uid} ${player.name} | ${player.position} ${player.age}岁 ${player.ability}/${player.potential} | 报价 ${player.offer_wage_k}K`,
    );
  }
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
