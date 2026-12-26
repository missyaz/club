/* ============================================================
 * 用清洗后的三张真实男足数据库（clubs.json / players_men.json / fmsave-staff_men.json）
 * 重建扩展版 clubs_database.json：
 *   - 五大联赛（英超/西甲/意甲/德甲/法甲）+ 英冠 + 中超 + 葡超 + 荷甲 = 172 支真实俱乐部
 *   - 保留原有 6 队 club_id、8 个招牌转会目标、4 位招牌自由身名帅与 11 位老将，100% 兼容老存档与测试
 *   - 扩充球探四区池、自由身老将池、自由身主帅池与真实制服组人才池
 * 运行：node _dev/tools/import-real-data.ts
 * ============================================================ */
const fs = require("node:fs") as typeof import("node:fs");
const path = require("node:path") as typeof import("node:path");
const readline = require("node:readline") as typeof import("node:readline");
const os = require("node:os") as typeof import("node:os");

const ROOT = path.resolve(__dirname, "../..");
const DB_PATH = path.join(ROOT, "clubs_database.json");
const DESKTOP = path.join(os.homedir(), "Desktop");

function resolveSource(envKey: string, filename: string): string {
  const candidates = [
    process.env[envKey],
    path.join(ROOT, filename),
    path.join(DESKTOP, filename),
  ].filter(Boolean) as string[];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`找不到源数据文件 ${filename}（已检查环境变量 ${envKey}、项目根目录与桌面）`);
}

const CLUBS_PATH = resolveSource("FM_CLUBS_JSON", "clubs.json");
const PLAYERS_PATH = resolveSource("FM_PLAYERS_JSON", "players_men.json");
const STAFF_PATH = resolveSource("FM_STAFF_JSON", "fmsave-staff_men.json");

const REFERENCE_DATE = Date.parse("2026-12-24T00:00:00Z");
const TACTICS = ["高位逼抢", "传控渗透", "快速防反", "三中卫翼卫", "边路传中"];
const FORMATIONS = ["4-3-3", "4-2-3-1", "4-1-4-1", "4-4-2", "3-5-2", "3-4-3", "5-3-2"];
const FAMOUS_FORMATIONS: Record<number, string> = {
  1118: "4-3-3",
  8084: "3-5-2",
  4211733: "4-2-3-1",
  884963: "4-2-3-1",
  6701054: "4-3-3",
  1122: "4-3-3",
  7100168: "3-5-2",
  8871874: "3-4-3",
  707715: "4-4-2",
  3800832: "3-5-2",
  811298: "3-4-3",
  4054: "4-2-3-1",
  8679: "4-2-3-1",
  601217: "4-2-3-1",
  703382: "4-2-3-1",
  92016245: "4-2-3-1",
};

function deriveCoachFormation(tactic: string, row: any, uid?: number | string): string {
  const numUid = Number(uid);
  if (Number.isFinite(numUid) && FAMOUS_FORMATIONS[numUid]) return FAMOUS_FORMATIONS[numUid];
  const atk = row ? staffValue(row, "Attacking") : 12;
  const def = row ? staffValue(row, "Defending") : 12;
  const pos = row ? staffValue(row, "Possession") : 12;
  if (tactic === "三中卫翼卫") {
    if (def >= atk + 3) return "5-3-2";
    if (atk >= def + 1) return "3-4-3";
    return "3-5-2";
  }
  if (tactic === "高位逼抢") {
    if (atk >= def + 1.5 || (pos >= 16 && atk >= 14)) return "4-3-3";
    return "4-2-3-1";
  }
  if (tactic === "传控渗透") {
    if (def >= atk + 2) return "4-1-4-1";
    if (atk >= def || pos >= 16) return "4-3-3";
    return "4-2-3-1";
  }
  if (tactic === "快速防反") {
    if (def >= atk + 3 && pos <= 14) return "5-3-2";
    if (def >= atk + 1.5) return "4-1-4-1";
    return "4-4-2";
  }
  if (tactic === "边路传中") {
    return def >= atk ? "4-4-2" : "4-3-3";
  }
  return "4-3-3";
}
const TARGET_LEAGUES = [
  "英超",
  "西甲",
  "意甲",
  "德甲",
  "法甲",
  "英冠",
  "中超",
  "葡超",
  "荷甲",
];

const round1 = (value: number) =>
  Math.round((Number(value) + Number.EPSILON) * 10) / 10;
const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));

// 原有 6 支核心标杆俱乐部（完整保留原 club_id、玩法参数、教练/制服组精选配置与剧本兼容）
const LEGACY_CLUBS: Record<
  number,
  {
    club_id: string;
    display_name: string;
    archetype_hint: string;
    difficulty: string;
    owner_archetype: string;
    board: {
      goal_label: string;
      target_max_rank: number;
      sack_trigger_rank: number;
      initial_trust: number;
      owner_style: string;
    };
    finance: {
      transfer_budget_m: number;
      wage_room_k: number;
      ffp_margin_m: number;
      sponsor_deal_m: number;
    };
    locker_room_stability: number;
    coach: {
      coach_id: string;
      uid: number;
      hint: string;
      tactic: string;
      relation: number;
      kickback_risk: number;
      contract_years: number;
      release_clause_m: number;
    };
    staff: Record<string, number>;
    style: {
      color: string;
      ink: string;
      glyph: string;
      short: string;
      code: string;
    };
  }
> = {
  680: {
    club_id: "eng_man_red",
    display_name: "曼联",
    archetype_hint: "英超传统豪门·复兴阵痛期（高预算、高薪资包袱、舆论压力拉满）",
    difficulty: "困难",
    owner_archetype: "impatient_family",
    board: {
      goal_label: "欧冠资格（前4）",
      target_max_rank: 4,
      sack_trigger_rank: 10,
      initial_trust: 62,
      owner_style: "商业导向·耐心有限",
    },
    finance: {
      transfer_budget_m: 95,
      wage_room_k: 220,
      ffp_margin_m: 15,
      sponsor_deal_m: 60,
    },
    locker_room_stability: 58,
    coach: {
      coach_id: "coach_red_01",
      uid: 4054,
      hint: "擅长高位逼抢与年轻球员培养，更衣室管理亲和",
      tactic: "高位逼抢",
      relation: 55,
      kickback_risk: 0.45,
      contract_years: 2,
      release_clause_m: 16,
    },
    staff: {
      chief_scout: 67040584,
      cfo: 2000336886,
      medical: 2000503203,
      youth: 5006222,
      pr: 2020273,
    },
    style: {
      color: "#e64855",
      ink: "#fff5f5",
      glyph: "红",
      short: "红魔",
      code: "MUN",
    },
  },
  618: {
    club_id: "eng_south_gulls",
    display_name: "布莱顿",
    archetype_hint: "英超数据黑店·低成本造星（顶级球探网、健康薪资、稳健经营）",
    difficulty: "中等",
    owner_archetype: "smart_us",
    board: {
      goal_label: "联赛上半区（前10）",
      target_max_rank: 10,
      sack_trigger_rank: 16,
      initial_trust: 76,
      owner_style: "理性数据派·重盈利",
    },
    finance: {
      transfer_budget_m: 42,
      wage_room_k: 270,
      ffp_margin_m: 48,
      sponsor_deal_m: 26,
    },
    locker_room_stability: 78,
    coach: {
      coach_id: "coach_gulls_01",
      uid: 92016245,
      hint: "年轻少帅，强调控球与高强度跑动，善于培养新人",
      tactic: "传控渗透",
      relation: 74,
      kickback_risk: 0.08,
      contract_years: 3,
      release_clause_m: 8,
    },
    staff: {
      chief_scout: 28095475,
      cfo: 29053289,
      medical: 67293827,
      youth: 2000231435,
      pr: 979725,
    },
    style: {
      color: "#38bdf8",
      ink: "#042433",
      glyph: "鸥",
      short: "海鸥",
      code: "BHA",
    },
  },
  1734: {
    club_id: "esp_mad_white",
    display_name: "皇家马德里",
    archetype_hint: "西甲银河战舰·只认冠军（巨星云集、更衣室大牌林立、容错极低）",
    difficulty: "中高",
    owner_archetype: "oil_tycoon",
    board: {
      goal_label: "联赛争冠（第1）",
      target_max_rank: 1,
      sack_trigger_rank: 5,
      initial_trust: 66,
      owner_style: "唯冠军论·偏爱巨星",
    },
    finance: {
      transfer_budget_m: 115,
      wage_room_k: 380,
      ffp_margin_m: 24,
      sponsor_deal_m: 78,
    },
    locker_room_stability: 66,
    coach: {
      coach_id: "coach_white_01",
      uid: 4211733,
      hint: "经验丰富的防反大师，擅长杯赛博弈与临场调整",
      tactic: "快速防反",
      relation: 64,
      kickback_risk: 0.22,
      contract_years: 2,
      release_clause_m: 18,
    },
    staff: {
      chief_scout: 67217282,
      cfo: 802507,
      medical: 2000582720,
      youth: 2000245668,
      pr: 2016467,
    },
    style: {
      color: "#e8d7a6",
      ink: "#241e0c",
      glyph: "白",
      short: "白衣",
      code: "RMA",
    },
  },
  1135: {
    club_id: "ita_mil_inter",
    display_name: "国际米兰",
    archetype_hint: "意甲精打细算豪门·免签艺术（预算紧凑、老将骨架稳、严守 FFP）",
    difficulty: "中高",
    owner_archetype: "smart_us",
    board: {
      goal_label: "争冠 / 保底前2",
      target_max_rank: 2,
      sack_trigger_rank: 6,
      initial_trust: 70,
      owner_style: "基金控股·严控赤字",
    },
    finance: {
      transfer_budget_m: 38,
      wage_room_k: 110,
      ffp_margin_m: 16,
      sponsor_deal_m: 44,
    },
    locker_room_stability: 74,
    coach: {
      coach_id: "coach_inter_01",
      uid: 7100168,
      hint: "少壮派教练，重视战术结构与三中卫体系",
      tactic: "三中卫翼卫",
      relation: 72,
      kickback_risk: 0.12,
      contract_years: 2,
      release_clause_m: 10,
    },
    staff: {
      chief_scout: 6100561,
      cfo: 705228,
      medical: 703238,
      youth: 43129976,
      pr: 43029883,
    },
    style: {
      color: "#4f7cff",
      ink: "#f2f6ff",
      glyph: "蓝",
      short: "国米",
      code: "INT",
    },
  },
  906: {
    club_id: "ger_dor_yellow",
    display_name: "多特蒙德",
    archetype_hint: "德甲造星兵工厂·50+1 会员制（青训沃土、高价套现、挑战南大王）",
    difficulty: "中等",
    owner_archetype: "member_club",
    board: {
      goal_label: "欧冠资格（前4）",
      target_max_rank: 4,
      sack_trigger_rank: 8,
      initial_trust: 72,
      owner_style: "传统会员制·重青训",
    },
    finance: {
      transfer_budget_m: 55,
      wage_room_k: 280,
      ffp_margin_m: 44,
      sponsor_deal_m: 46,
    },
    locker_room_stability: 72,
    coach: {
      coach_id: "coach_dor_01",
      uid: 8679,
      hint: "纪律严明、强调对抗与跑动的压迫流教练",
      tactic: "高位逼抢",
      relation: 66,
      kickback_risk: 0.14,
      contract_years: 2,
      release_clause_m: 11,
    },
    staff: {
      chief_scout: 85013938,
      cfo: 8728250,
      medical: 2000055433,
      youth: 92030193,
      pr: 2000055408,
    },
    style: {
      color: "#f4c825",
      ink: "#231d03",
      glyph: "蜂",
      short: "多特",
      code: "BVB",
    },
  },
  868: {
    club_id: "fra_par_crown",
    display_name: "巴黎圣日耳曼",
    archetype_hint: "法甲金元巨舰·绝对统治（无限财力、国内必须夺冠、欧冠终极考题）",
    difficulty: "中低",
    owner_archetype: "oil_tycoon",
    board: {
      goal_label: "联赛绝对争冠（第1）",
      target_max_rank: 1,
      sack_trigger_rank: 3,
      initial_trust: 68,
      owner_style: "主权财团·野心勃勃",
    },
    finance: {
      transfer_budget_m: 155,
      wage_room_k: 850,
      ffp_margin_m: 38,
      sponsor_deal_m: 92,
    },
    locker_room_stability: 64,
    coach: {
      coach_id: "coach_par_01",
      uid: 1122,
      hint: "控球主导的铁腕主帅，强调阵容竞争与高强度压迫",
      tactic: "传控渗透",
      relation: 65,
      kickback_risk: 0.2,
      contract_years: 2,
      release_clause_m: 18,
    },
    staff: {
      chief_scout: 2000591234,
      cfo: 85091326,
      medical: 2000206114,
      youth: 2000237730,
      pr: 55001184,
    },
    style: {
      color: "#818cf8",
      ink: "#121338",
      glyph: "塔",
      short: "巴黎",
      code: "PSG",
    },
  },
};

// 首页顶部「20 支豪门快速选择」俱乐部 UID（按真实声望与足坛代表性精选，20/20 全带雪碧图队徽）
const FEATURED_GIANT_UIDS = [
  679, // 曼城
  1734, // 皇家马德里
  1708, // 巴塞罗那
  602, // 阿森纳
  676, // 利物浦
  914, // 拜仁慕尼黑
  1686, // 马德里竞技
  868, // 巴黎圣日耳曼
  1135, // 国际米兰
  1139, // 尤文图斯
  1099, // AC米兰
  1150, // 那不勒斯
  630, // 切尔西
  680, // 曼联
  906, // 多特蒙德
  728, // 托特纳姆热刺
  1100, // AS罗马
  901, // 勒沃库森
  1487, // SL本菲卡
  992, // 阿贾克斯
];

// 知名球队老板原型映射（其余俱乐部按联赛与声望自动分配）
const OWNER_BY_UID: Record<number, string> = {
  679: "oil_tycoon", // 曼城
  688: "oil_tycoon", // 纽卡斯尔联
  630: "oil_tycoon", // 切尔西
  90091214: "oil_tycoon", // 莱比锡RB
  1123: "oil_tycoon", // 科莫
  867: "oil_tycoon", // 巴黎FC
  1708: "member_club", // 巴塞罗那
  914: "member_club", // 拜仁慕尼黑
  1664: "member_club", // 毕尔巴鄂
  1742: "member_club", // 皇家社会
  1685: "member_club", // 奥萨苏纳
  944: "member_club", // 弗赖堡
  121182: "member_club", // 柏林联合
  960: "member_club", // 斯图加特
  947: "member_club", // 汉堡
  916: "member_club", // 科隆
  948: "member_club", // 云达不莱梅
  946: "member_club", // 圣保利
  1487: "member_club", // 本菲卡
  1478: "member_club", // 波尔图
  1489: "member_club", // 葡萄牙体育
  992: "member_club", // 阿贾克斯
  1013: "member_club", // 费耶诺德
  1028: "member_club", // 埃因霍温
  405: "member_club", // 北京国安
  116385: "member_club", // 山东泰山
  413: "member_club", // 上海申花
  23039237: "member_club", // 上海海港
  602: "smart_us", // 阿森纳
  676: "smart_us", // 利物浦
  1099: "smart_us", // AC米兰
  1100: "smart_us", // AS罗马
  1106: "smart_us", // 亚特兰大
  617: "smart_us", // 布伦特福德
  600: "smart_us", // 伯恩茅斯
  901: "smart_us", // 勒沃库森
  872: "smart_us", // 斯特拉斯堡
  741: "smart_us", // 雷克斯汉姆
  1686: "impatient_family", // 马德里竞技
  1139: "impatient_family", // 尤文图斯
  1150: "impatient_family", // 那不勒斯
  1140: "impatient_family", // 拉齐奥
  728: "impatient_family", // 热刺
  692: "impatient_family", // 诺丁汉森林
  1773: "impatient_family", // 瓦伦西亚
  1754: "impatient_family", // 塞维利亚
  866: "impatient_family", // 马赛
  865: "impatient_family", // 里昂
};

// 保留原有 8 个招牌市场目标（保证 classic events 与测试 100% 兼容）
const TARGET_CONFIG = [
  {
    slot: "mkt_01",
    uid: 19338229,
    position: "边锋",
    role: "常规主力",
    note: "主帅力推的高价嫡系；球探能洞察真实能力与身价",
    club_patience: 3,
    agent_patience: 3,
    is_kickback_trap: true,
  },
  {
    slot: "mkt_02",
    uid: 67276121,
    position: "边锋",
    role: "未来之星",
    note: "年轻边锋彩票，潜力尚未兑现；可用二转分成压低现金首付",
    club_patience: 3,
    agent_patience: 3,
  },
  {
    slot: "mkt_03",
    uid: 67220013,
    position: "前锋",
    role: "绝对核心",
    note: "成熟锋线即战力，能边能中；多家球队关注，谈判易被抬价",
    club_patience: 2,
    agent_patience: 3,
  },
  {
    slot: "mkt_04",
    uid: 91008253,
    position: "中卫",
    role: "常规主力",
    note: "合同半年内到期，转会费低；经纪人要求不低的周薪",
    club_patience: 3,
    agent_patience: 2,
  },
  {
    slot: "mkt_05",
    uid: 37047741,
    position: "后腰",
    role: "绝对核心",
    note: "传控中场发动机，标价高、议价空间有限",
    club_patience: 2,
    agent_patience: 2,
  },
  {
    slot: "mkt_06",
    uid: 91175513,
    position: "边后卫",
    role: "常规主力",
    note: "左路一条龙翼卫，高强度体系拼图",
    club_patience: 3,
    agent_patience: 3,
  },
  {
    slot: "mkt_07",
    uid: 25042088,
    position: "前锋",
    role: "绝对核心",
    note: "纸面性价比高的前锋；高星医疗主管体检可发现旧伤隐患",
    club_patience: 3,
    agent_patience: 3,
    hidden_injury_risk: true,
  },
  {
    slot: "mkt_08",
    uid: 67277674,
    position: "门将",
    role: "绝对核心",
    note: "年轻现代型门将，潜力与出球兼具",
    club_patience: 3,
    agent_patience: 3,
  },
];

// 保留原 4 名招牌自由身教练
const LEGACY_FREE_AGENTS = [
  {
    coach_id: "fa_coach_01",
    uid: 1118,
    hint: "传控宗师（控球与阵地进攻顶级，但要求极高的话语权）",
    tactic: "传控渗透",
    kickback_risk: 0.1,
    asking_wage_m_year: 14,
    release_clause_m: 18,
  },
  {
    coach_id: "fa_coach_02",
    uid: 8084,
    hint: "三中卫铁血教头（训练强度极高、个性强硬，短期提振明显）",
    tactic: "三中卫翼卫",
    kickback_risk: 0.18,
    asking_wage_m_year: 11,
    release_clause_m: 14,
  },
  {
    coach_id: "fa_coach_03",
    uid: 601217,
    hint: "现代高压少帅（强调跑动、压迫和快速转换）",
    tactic: "高位逼抢",
    kickback_risk: 0.08,
    asking_wage_m_year: 9,
    release_clause_m: 12,
  },
  {
    coach_id: "fa_coach_04",
    uid: 8076,
    hint: "务实防反名帅（看重纪律与大赛经验，适合快速止跌）",
    tactic: "快速防反",
    kickback_risk: 0.12,
    asking_wage_m_year: 10,
    release_clause_m: 13,
  },
];

const LEGACY_PROSPECT_UIDS: Record<string, number[]> = {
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

const LEGACY_VETERAN_UIDS = [
  8435072, 27010436, 43017229, 37008299, 85045408, 67030696, 28053447, 28051370,
  67046591, 7458270, 56001538,
];

const SOUTH_AMERICA_NATIONS = new Set([187, 188, 189, 190, 191, 192, 193, 194, 195, 196]);

const PALETTE = [
  { color: "#c93b48", ink: "#fff6f6" },
  { color: "#2d5f8b", ink: "#f2f8ff" },
  { color: "#2f6b53", ink: "#f2fbf7" },
  { color: "#d49b27", ink: "#241b05" },
  { color: "#6855a4", ink: "#f7f5ff" },
  { color: "#b85c38", ink: "#fff8f4" },
  { color: "#3d6e70", ink: "#f2fbfb" },
  { color: "#4d5e72", ink: "#f4f7fa" },
];

const TRAIT_LABELS: Record<string, string> = {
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

const staffValue = (row: any, key: string) => {
  const value = Number(row[`${key} (/20)`]);
  return Number.isFinite(value) ? value : 10;
};
const mean = (values: number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length;
const fmt = (value: number) => String(Math.round(value * 10) / 10);

function cleanDisplayName(shortName: string): string {
  let s = String(shortName || "").trim();
  s = s.replace(/(足球俱乐部|体育俱乐部|足球协会|体育联盟)$/, "");
  return s || String(shortName || "").trim();
}

function coachProfile(row: any) {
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

function staffProfile(role: string, row: any) {
  const value = (key: string) => staffValue(row, key);
  let score: number;
  let level: number;
  let trait: string;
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

const positionsOf = (player: any) =>
  String(player.natural_positions || "")
    .toUpperCase()
    .split(/[;,\s]+/)
    .filter(Boolean);

function positionOf(player: any): string {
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

function tacticTags(player: any): string[] {
  const v = (key: string) => Number(player[`attributes_${key}`] || 0);
  const positions = positionsOf(player);
  const has = (...tokens: string[]) =>
    tokens.some((token) => positions.includes(token));
  const tags = new Set<string>();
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
  )
    tags.add("传控渗透");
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
  if (!tags.size) tags.add("快速防反");
  return TACTICS.filter((name) => tags.has(name));
}

function traitsFor(player: any, derived: any): string[] {
  const { age, potential, wage_k, contract_years } = derived;
  const v = (key: string) => Number(player[`attributes_${key}`] || 0);
  const important: string[] = [];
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

function contractYears(player: any): number {
  const end = Date.parse(player.contract_end);
  if (!Number.isFinite(end)) return 1;
  return Math.max(1, Math.ceil((end - REFERENCE_DATE) / (86400000 * 365.25)));
}

function roleOf(player: any, derived: any): string {
  const status = player.contract_squad_status;
  if (derived.age <= 22 && derived.potential >= 80) return "未来之星";
  if (status === "star_player") return "绝对核心";
  if (status === "important_player")
    return derived.age >= 24 ? "绝对核心" : "未来之星";
  if (status === "regular_starter" || status === "first_choice_goalkeeper")
    return "常规主力";
  return "轮换奇兵";
}

function playerProfile(player: any, clubShortByUid: Map<number, string>) {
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
  const clubLabel =
    player.club_uid != null
      ? clubShortByUid.get(player.club_uid) || player.club_name || null
      : null;
  return {
    player_id: `real_${player.uid}`,
    source_uid: player.uid,
    source_club_name: clubLabel,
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

async function* readJsonArray(filePath: string): AsyncGenerator<any> {
  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, "utf8"),
    crlfDelay: Infinity,
  });
  let buf = "";
  for await (let line of rl) {
    let t = line.trim();
    if (!t) continue;
    if (!buf && (t === "[" || t === "]")) continue;
    if (!buf && t.startsWith("[")) t = t.slice(1).trim();
    if (!t) continue;
    buf += t;
    if (buf.endsWith("},") || buf.endsWith("}")) {
      const clean = buf.endsWith(",") ? buf.slice(0, -1) : buf;
      try {
        yield JSON.parse(clean);
        buf = "";
      } catch {
        // wait next line
      }
    }
  }
}

function bestTacticForSquad(squad: any[]): string {
  let best = TACTICS[0];
  let bestScore = -1;
  for (const t of TACTICS) {
    let sc = 0;
    for (const p of squad) {
      if ((p.tactic_tags || []).includes(t)) sc += p.ability;
    }
    if (sc > bestScore) {
      bestScore = sc;
      best = t;
    }
  }
  return best;
}

const ROLE_JOB_PRIORITIES: Record<string, RegExp[]> = {
  chief_scout: [/^Chief Scout$/i, /^Scout$/i, /Recruitment/i, /Director of Football/i],
  cfo: [/^Director of Football$/i, /^Managing Director$/i, /^Chairperson$/i, /^Director$/i, /^Technical Director$/i, /^President$/i],
  medical: [/^Head Physio$/i, /^Chief Doctor$/i, /^Head of Sports Science$/i, /^Physio$/i, /^Doctor$/i, /^Sports Scientist$/i],
  youth: [/^Head of Youth Development$/i, /^Loan Manager$/i, /^Coach$/i, /^Assistant Manager$/i],
  pr: [/^Technical Director$/i, /^Assistant Manager$/i, /^Director$/i, /^Performance Analyst$/i, /^Coach$/i],
};

function pickClubStaff(
  staffRows: any[],
  excludeCoachUid: number | null,
  fallbackPool: Record<string, any[]>,
  clubRep: number,
) {
  const used = new Set<number>();
  if (excludeCoachUid != null) used.add(excludeCoachUid);
  const result: Record<string, any> = {};
  for (const role of ["chief_scout", "cfo", "medical", "youth", "pr"]) {
    const patterns = ROLE_JOB_PRIORITIES[role] || [];
    const candidates = staffRows.filter((s) => !used.has(s.UID));
    let chosen: any = null;
    for (const pat of patterns) {
      const matched = candidates.filter((s) => pat.test(String(s.Jobs || "")));
      if (matched.length) {
        matched.sort(
          (a, b) => staffProfile(role, b).score - staffProfile(role, a).score,
        );
        chosen = matched[0];
        break;
      }
    }
    if (!chosen && candidates.length) {
      candidates.sort(
        (a, b) => staffProfile(role, b).score - staffProfile(role, a).score,
      );
      chosen = candidates[0];
    }
    if (!chosen) {
      // Fallback from free-agent staff pool (e.g. Ajax where FM only exported 1 staff row)
      const fb = fallbackPool[role] || [];
      chosen = fb.shift() || null;
    }
    if (chosen) {
      used.add(chosen.UID);
      const prof = staffProfile(role, chosen);
      result[role] = {
        source_uid: chosen.UID,
        name: prof.name,
        level: prof.level,
        trait: prof.trait,
      };
    } else {
      const lv = clubRep >= 7500 ? 3 : clubRep >= 6000 ? 2 : 1;
      result[role] = {
        source_uid: `auto_${role}`,
        name: "俱乐部内部团队",
        level: lv,
        trait: lv >= 3 ? "综合 17.0 · 经验 16.5" : lv === 2 ? "综合 14.0 · 经验 13.5" : "综合 11.0 · 经验 11.0",
      };
    }
  }
  return result;
}

function ownerArchetypeFor(club: any, rankInLeague: number): string {
  if (OWNER_BY_UID[club.uid]) return OWNER_BY_UID[club.uid];
  if (club.league_name === "德甲") return "member_club";
  if (club.league_name === "中超")
    return club.uid % 2 === 0 ? "member_club" : "impatient_family";
  if (club.league_name === "英冠" || club.league_name === "荷甲")
    return rankInLeague <= 6 ? "smart_us" : club.uid % 3 === 0 ? "impatient_family" : "smart_us";
  if (club.league_name === "葡超")
    return rankInLeague <= 4 ? "member_club" : "smart_us";
  const modes = ["smart_us", "member_club", "impatient_family"];
  return modes[club.uid % modes.length];
}

function ownerStyleLabel(arch: string): string {
  if (arch === "oil_tycoon") return "金元雄心·唯战绩论";
  if (arch === "member_club") return "传统会员制·重青训";
  if (arch === "impatient_family") return "家族控股·耐心有限";
  return "理性美资·重盈利与年轻化";
}

function leagueBudgetFactor(league: string): number {
  const m: Record<string, number> = {
    英超: 1.0,
    西甲: 0.85,
    意甲: 0.72,
    德甲: 0.82,
    法甲: 0.75,
    英冠: 0.55,
    葡超: 0.52,
    荷甲: 0.52,
    中超: 0.42,
  };
  return m[league] || 0.6;
}

function deriveClubParams(
  c: any,
  rankInLeague: number,
  leagueSize: number,
  squad: any[],
  coachRaw: any,
  staffObj: Record<string, any>,
) {
  const displayName = cleanDisplayName(c.short_name);
  const currentWage = round1(squad.reduce((sum, p) => sum + p.wage_k, 0));
  const league = c.league_name;
  const ownerArch = ownerArchetypeFor(c, rankInLeague);

  // 目标与难度：按联赛规模与队内实力排名分层
  let goalLabel: string;
  let targetRank: number;
  let sackRank: number;
  let difficulty: string;
  const relCount = leagueSize >= 20 ? 3 : 2;
  const safeRank = leagueSize - relCount;
  const topHalf = Math.ceil(leagueSize / 2);

  if (rankInLeague === 1 || (rankInLeague === 2 && c.reputation >= 8500)) {
    goalLabel = "联赛争冠（第1）";
    targetRank = 1;
    sackRank = Math.min(safeRank, 5);
    difficulty = c.reputation >= 8800 ? "中低" : "中高";
  } else if (league === "英冠" && rankInLeague <= 6) {
    goalLabel = rankInLeague <= 2 ? "直接升级（前2）" : "升级附加区（前6）";
    targetRank = rankInLeague <= 2 ? 2 : 6;
    sackRank = Math.min(safeRank, rankInLeague <= 2 ? 9 : 14);
    difficulty = rankInLeague <= 2 ? "中高" : "中等";
  } else if (rankInLeague <= (league === "中超" ? 3 : 4)) {
    goalLabel =
      league === "中超"
        ? "亚冠资格（前3）"
        : league === "葡超" || league === "荷甲"
          ? "欧战资格（前3）"
          : "欧冠资格（前4）";
    targetRank = league === "中超" || league === "葡超" || league === "荷甲" ? 3 : 4;
    sackRank = Math.min(safeRank, targetRank + 5);
    difficulty = "中高";
  } else if (rankInLeague <= topHalf) {
    goalLabel = `联赛上半区（前${topHalf}）`;
    targetRank = topHalf;
    sackRank = Math.min(leagueSize - 1, Math.max(topHalf + 5, safeRank));
    difficulty = "中等";
  } else {
    goalLabel = `稳健保级（前${safeRank}）`;
    targetRank = safeRank;
    sackRank = leagueSize;
    difficulty = rankInLeague >= leagueSize - 3 ? "困难" : "中等";
  }

  // 预算/薪资帽/FFP/赞助
  const factor = leagueBudgetFactor(league);
  const tvM = Number(c.total_transfer_value || 0) / 1e6;
  const rawBudget = (tvM * 0.075 + Math.max(0, c.reputation - 4500) * 0.012) * factor;
  const transferBudget = round1(clamp(rawBudget, 8, 160));
  const wageRoom = round1(Math.max(60, currentWage * 0.14));
  const wageCap = round1(currentWage + wageRoom);
  const ffpMargin = round1(clamp(transferBudget * 0.45 + 10, 14, 65));
  const sponsorDeal = round1(clamp(transferBudget * 0.55 + 8, 10, 95));

  const tactic = bestTacticForSquad(squad);
  const cp = coachRaw
    ? coachProfile(coachRaw)
    : {
        ability: clamp(Math.round(c.reputation / 110), 58, 84),
        ambition: 72,
        power: 36,
      };
  const coachName = coachRaw ? coachRaw.Name : `${displayName}代理主帅`;
  const coachUid = coachRaw ? coachRaw.UID : `coach_auto_${c.uid}`;
  const releaseClause = round1(clamp((cp.ability - 50) * 0.35 + 2, 2, 18));

  const pal = PALETTE[c.uid % PALETTE.length];
  const glyph = displayName.replace(/^[A-Za-z0-9.\s]+/, "").slice(0, 1) || displayName.slice(0, 1);
  const shortLabel = displayName.length <= 4 ? displayName : displayName.slice(0, 4);
  const code = `C${String(c.uid).slice(-3)}`;

  const tierHint =
    rankInLeague <= 2
      ? "争冠劲旅"
      : rankInLeague <= 6
        ? "欧战/强队竞争者"
        : rankInLeague <= topHalf
          ? "联赛中游实力派"
          : "保级挑战者";

  return {
    club_id: `club_${c.uid}`,
    source_uid: c.uid,
    league,
    reputation: c.reputation,
    display_name: displayName,
    archetype_hint: `${league}${tierHint} · ${ownerStyleLabel(ownerArch)}`,
    difficulty,
    owner_archetype: ownerArch,
    style: {
      color: pal.color,
      ink: pal.ink,
      glyph,
      short: shortLabel,
      code,
    },
    board: {
      goal_label: goalLabel,
      target_max_rank: targetRank,
      sack_trigger_rank: sackRank,
      initial_trust: clamp(72 - Math.round((rankInLeague === 1 ? 6 : 0)), 58, 78),
      owner_style: ownerStyleLabel(ownerArch),
    },
    finance: {
      transfer_budget_m: transferBudget,
      wage_cap_k: wageCap,
      current_wage_k: currentWage,
      ffp_margin_m: ffpMargin,
      sponsor_deal_m: sponsorDeal,
    },
    locker_room_stability: clamp(Math.round(64 + (c.reputation % 15)), 58, 80),
    current_coach: {
      coach_id: `coach_${c.uid}`,
      source_uid: coachUid,
      name: coachName,
      archetype_hint: `主攻${tactic}体系的现役一线队主帅`,
      tactic,
      formation: deriveCoachFormation(tactic, coachRaw, coachUid),
      ability: cp.ability,
      ambition: cp.ambition,
      power: cp.power,
      relation: 66,
      kickback_risk: round1(clamp(0.08 + (c.uid % 15) * 0.015, 0.06, 0.35)),
      contract_years: 2,
      release_clause_m: releaseClause,
    },
    staff: staffObj,
    core_squad: squad,
  };
}

async function main() {
  console.log("源文件：", { CLUBS_PATH, PLAYERS_PATH, STAFF_PATH });

  // 1. 读取 clubs.json（全库 7,827 队，并筛出目标 9 大联赛 172 队）
  const allClubs: any[] = JSON.parse(fs.readFileSync(CLUBS_PATH, "utf8"));
  const clubShortByUid = new Map<number, string>(
    allClubs.map((c) => [c.uid, cleanDisplayName(c.short_name)]),
  );
  const clubObjByUid = new Map<number, any>(allClubs.map((c) => [c.uid, c]));

  const selectedClubsRaw = allClubs.filter((c) =>
    TARGET_LEAGUES.includes(c.league_name),
  );
  const selectedClubUidSet = new Set<number>(
    selectedClubsRaw.map((c) => c.uid),
  );
  const legacyClubUidSet = new Set<number>(
    Object.keys(LEGACY_CLUBS).map(Number),
  );
  console.log(`已选中 ${TARGET_LEAGUES.length} 大联赛共 ${selectedClubsRaw.length} 支俱乐部`);

  // 2. 读取 fmsave-staff_men.json
  const staffByUid = new Map<number, any>();
  const staffByClubUid = new Map<number, any[]>();
  const freeStaffAll: any[] = [];
  for await (const s of readJsonArray(STAFF_PATH)) {
    staffByUid.set(s.UID, s);
    if (s.club_uid != null) {
      if (!staffByClubUid.has(s.club_uid)) staffByClubUid.set(s.club_uid, []);
      staffByClubUid.get(s.club_uid)!.push(s);
    } else if (s.Employment === "Free agent") {
      freeStaffAll.push(s);
    }
  }
  console.log(`已加载职员 ${staffByUid.size} 人（自由身 ${freeStaffAll.length} 人）`);

  // 为缺失职员的俱乐部准备替补池 & 扩充游戏内真实制服组人才市场
  const activeClubCoachUids = new Set<number>([
    ...Object.values(LEGACY_CLUBS).map((x) => x.coach.uid),
    ...selectedClubsRaw
      .map((c) => c.head_coach && c.head_coach.uid)
      .filter((u): u is number => Number.isFinite(u)),
  ]);
  const legacyFaCoachUids = new Set(LEGACY_FREE_AGENTS.map((x) => x.uid));
  const qualifiedFreeManagers = freeStaffAll
    .filter(
      (s) =>
        !legacyFaCoachUids.has(s.UID) &&
        !activeClubCoachUids.has(s.UID) &&
        s.Age >= 32 &&
        s.Age <= 68 &&
        staffValue(s, "Tactical") >= 11 &&
        staffValue(s, "Attacking") >= 10 &&
        staffValue(s, "Defending") >= 10 &&
        staffValue(s, "People Management") >= 11 &&
        staffValue(s, "Tactical Knowledge") >= 11 &&
        staffValue(s, "Goalkeeping") <= 4 &&
        staffValue(s, "Physiotherapy") <= 5,
    )
    .map((s) => ({ s, cp: coachProfile(s) }))
    .sort((a, b) => b.cp.average - a.cp.average || a.s.UID - b.s.UID);
  const topMgrs = qualifiedFreeManagers
    .filter((x) => x.cp.average >= 14)
    .slice(0, 10);
  const midMgrs = qualifiedFreeManagers
    .filter((x) => x.cp.average >= 12.5 && x.cp.average < 14)
    .slice(0, 10);
  const budgetMgrs = qualifiedFreeManagers
    .filter((x) => x.cp.average < 12.5)
    .slice(0, 8);
  const pickedMgrIds = new Set(
    [...topMgrs, ...midMgrs, ...budgetMgrs].map((x) => x.s.UID),
  );
  const extraFreeCoaches = [
    ...topMgrs,
    ...midMgrs,
    ...budgetMgrs,
    ...qualifiedFreeManagers.filter((x) => !pickedMgrIds.has(x.s.UID)),
  ].slice(0, 28);

  const reservedCoachUids = new Set<number>([
    ...legacyFaCoachUids,
    ...extraFreeCoaches.map((x) => x.s.UID),
  ]);

  // 选出 5 岗位真实自由身职员池（每岗先留 2 个供缺职员队如 Ajax 补缺，再各留 20 个进游戏 staff_pool）
  const usedFreeStaffUids = new Set<number>([...reservedCoachUids]);
  const ajaxFallbackPool: Record<string, any[]> = {
    chief_scout: [],
    cfo: [],
    medical: [],
    youth: [],
    pr: [],
  };
  const staffPool: Record<string, any[]> = {
    chief_scout: [],
    cfo: [],
    medical: [],
    youth: [],
    pr: [],
  };
  const ROLE_FLAVOR: Record<string, string> = {
    chief_scout: "拥有多年欧洲与全球球探网络经验的真实在野球探专家。",
    cfo: "熟悉俱乐部转会谈判与商业开发的真实财务经营管理者。",
    medical: "履历扎实的运动医学与康复理疗专家，善于控制伤病风险。",
    youth: "长期深耕青训学院的真实育才主管，擅长挖掘高潜新星。",
    pr: "精通俱乐部管理协调与媒体公关节奏的资深足坛经理人。",
  };

  for (const role of ["chief_scout", "cfo", "medical", "youth", "pr"]) {
    const ranked = freeStaffAll
      .filter((s) => !usedFreeStaffUids.has(s.UID) && s.Age >= 28 && s.Age <= 68)
      .map((s) => ({ s, prof: staffProfile(role, s) }))
      .filter((x) => x.prof.level >= 2)
      .sort((a, b) => b.prof.score - a.prof.score || a.s.UID - b.s.UID);
    // 前 2 名作为缺职员球队（如 Ajax）的补缺池
    for (const item of ranked.slice(0, 2)) {
      usedFreeStaffUids.add(item.s.UID);
      ajaxFallbackPool[role].push(item.s);
    }
    // 接下来的 20 名（均衡覆盖 3★ 与 2★）进入游戏真实制服组市场
    const lv3 = ranked.filter((x) => !usedFreeStaffUids.has(x.s.UID) && x.prof.level === 3).slice(0, 8);
    const lv2 = ranked.filter((x) => !usedFreeStaffUids.has(x.s.UID) && x.prof.level === 2).slice(0, 12);
    const picked = [...lv3, ...lv2];
    for (const { s, prof } of picked) {
      usedFreeStaffUids.add(s.UID);
      const fee =
        prof.level === 3
          ? round1(15 + Math.min(12, (prof.score - 16) * 2.5))
          : round1(6 + Math.min(6, (prof.score - 11) * 1.1));
      staffPool[role].push({
        id: `real_st_${role}_${s.UID}`,
        source_uid: s.UID,
        role,
        name: prof.name,
        level: prof.level,
        trait: prof.trait,
        signing_fee_m: Math.max(3, fee),
        flavor: ROLE_FLAVOR[role],
        is_newgen: false,
      });
    }
  }

  // 3. 流式扫描 players_men.json（一次遍历抽取全部 172 队阵容/青训 + 市场/球探/老将候选）
  const targetUidSet = new Set(TARGET_CONFIG.map((t) => t.uid));
  const legacyProspectSet = new Set(Object.values(LEGACY_PROSPECT_UIDS).flat());
  const legacyVeteranSet = new Set(LEGACY_VETERAN_UIDS);

  const squadByClubUid = new Map<number, any[]>();
  const youthByClubUid = new Map<number, any[]>();
  for (const uid of selectedClubUidSet) {
    squadByClubUid.set(uid, []);
    youthByClubUid.set(uid, []);
  }
  const targetsMap = new Map<number, any>();
  const legacyProspectsMap = new Map<number, any>();
  const extraProspectCandidates: Record<string, any[]> = {
    south_america: [],
    eredivisie: [],
    primeira: [],
    championship: [],
  };
  const veteransMap = new Map<number, any>();
  const extraVeteranCandidates: any[] = [];

  let scannedRows = 0;
  for await (const p of readJsonArray(PLAYERS_PATH)) {
    scannedRows++;
    if (targetUidSet.has(p.uid)) targetsMap.set(p.uid, p);
    if (legacyProspectSet.has(p.uid)) legacyProspectsMap.set(p.uid, p);
    if (legacyVeteranSet.has(p.uid)) veteransMap.set(p.uid, p);

    if (p.club_uid != null && selectedClubUidSet.has(p.club_uid)) {
      if (p.team_slot === 0 && p.team_club_uid === null) {
        squadByClubUid.get(p.club_uid)!.push(p);
      } else if (
        p.contract_club_uid === p.club_uid &&
        Number(p.age) <= 21
      ) {
        youthByClubUid.get(p.club_uid)!.push(p);
      }
    }

    // 收集额外自由身老将候选（非原 6 队、无俱乐部、男足 CA>=115）
    if (
      p.club_uid == null &&
      !legacyVeteranSet.has(p.uid) &&
      !targetUidSet.has(p.uid) &&
      !legacyProspectSet.has(p.uid) &&
      Number(p.ability_current || 0) >= 115 &&
      Number(p.age || 0) >= 25
    ) {
      extraVeteranCandidates.push(p);
    }

    // 收集额外 4 大球探区真实高潜 U23 候选（排除原 6 队一线队/市场/老将/原球探池）
    const age = Number(p.age || 0);
    const pa = Number(p.ability_potential || 0);
    const ca = Number(p.ability_current || 0);
    if (
      age >= 18 &&
      age <= 23 &&
      pa >= 132 &&
      ca >= 95 &&
      p.club_uid != null &&
      !legacyClubUidSet.has(p.club_uid) &&
      !targetUidSet.has(p.uid) &&
      !legacyProspectSet.has(p.uid) &&
      !legacyVeteranSet.has(p.uid)
    ) {
      const cObj = clubObjByUid.get(p.club_uid);
      if (cObj) {
        if (SOUTH_AMERICA_NATIONS.has(cObj.nation_id)) {
          extraProspectCandidates.south_america.push(p);
        } else if (cObj.league_name === "荷甲") {
          extraProspectCandidates.eredivisie.push(p);
        } else if (cObj.league_name === "葡超") {
          extraProspectCandidates.primeira.push(p);
        } else if (cObj.league_name === "英冠") {
          extraProspectCandidates.championship.push(p);
        }
      }
    }
  }
  console.log(`已扫描 players_men.json ${scannedRows} 条记录`);

  // 4. 组装全部 172 支俱乐部
  // 先按联赛内实力排名（供自动目标与难度推导）
  const leagueGroups = new Map<string, any[]>();
  for (const lg of TARGET_LEAGUES) leagueGroups.set(lg, []);
  for (const c of selectedClubsRaw) leagueGroups.get(c.league_name)!.push(c);

  const builtClubs: any[] = [];
  for (const lg of TARGET_LEAGUES) {
    const group = leagueGroups.get(lg)!;
    group.sort(
      (a, b) =>
        b.reputation * 0.6 +
        b.top11_avg_ca * 40 -
        (a.reputation * 0.6 + a.top11_avg_ca * 40) || a.uid - b.uid,
    );
    const leagueSize = group.length;

    group.forEach((c, idx) => {
      const rankInLeague = idx + 1;
      const rawSquad = squadByClubUid.get(c.uid) || [];
      const isLegacy = c.uid in LEGACY_CLUBS;
      let squad = rawSquad
        .map((p) => playerProfile(p, clubShortByUid))
        .sort(
          (a, b) =>
            b.ability - a.ability ||
            b.potential - a.potential ||
            a.name.localeCompare(b.name),
        );
      // 非原 6 队若一线队超过 28 人，裁剪至 28 人（保底保留 2 名门将，溢出 U21 转入青训候选），避免开局即触发 30 人上限锁死引援
      const overflowYouth: any[] = [];
      if (!isLegacy && squad.length > 28) {
        const gks = squad.filter((p) => p.position === "门将");
        const keep = new Set<string>();
        for (const gk of gks.slice(0, 2)) keep.add(gk.player_id);
        for (const p of squad) {
          if (keep.size >= 28) break;
          keep.add(p.player_id);
        }
        const trimmed: any[] = [];
        for (const p of squad) {
          if (keep.has(p.player_id)) trimmed.push(p);
          else if (p.age <= 21) overflowYouth.push(p);
        }
        squad = trimmed;
      }
      // 确保同队无同名球员（极少数重名追加年龄/后缀）
      const seenNames = new Set<string>();
      for (const p of squad) {
        if (seenNames.has(p.name)) p.name = `${p.name} (${p.age})`;
        seenNames.add(p.name);
      }

      const rawYouth = youthByClubUid.get(c.uid) || [];
      const youthCap = isLegacy ? 24 : 12;
      const youthCandidates = [
        ...rawYouth.map((p) => playerProfile(p, clubShortByUid)),
        ...overflowYouth,
      ]
        .sort(
          (a, b) =>
            b.potential - a.potential ||
            b.ability - a.ability ||
            a.name.localeCompare(b.name),
        )
        .slice(0, youthCap);

      if (isLegacy) {
        const cfg = LEGACY_CLUBS[c.uid];
        const currentWage = round1(squad.reduce((sum, p) => sum + p.wage_k, 0));
        const coachRaw = staffByUid.get(cfg.coach.uid);
        if (!coachRaw) throw new Error(`找不到原6队教练 ${cfg.coach.uid}`);
        const cp = coachProfile(coachRaw);
        const staffObj: Record<string, any> = {};
        for (const [role, suid] of Object.entries(cfg.staff)) {
          const sr = staffByUid.get(suid);
          if (!sr) throw new Error(`找不到原6队职员 ${role}/${suid}`);
          const sp = staffProfile(role, sr);
          staffObj[role] = {
            source_uid: suid,
            name: sp.name,
            level: sp.level,
            trait: sp.trait,
          };
        }
        builtClubs.push({
          club_id: cfg.club_id,
          source_uid: c.uid,
          league: lg,
          reputation: c.reputation,
          display_name: cfg.display_name,
          archetype_hint: cfg.archetype_hint,
          difficulty: cfg.difficulty,
          owner_archetype: cfg.owner_archetype,
          style: cfg.style,
          board: cfg.board,
          finance: {
            transfer_budget_m: cfg.finance.transfer_budget_m,
            wage_cap_k: round1(currentWage + cfg.finance.wage_room_k),
            current_wage_k: currentWage,
            ffp_margin_m: cfg.finance.ffp_margin_m,
            sponsor_deal_m: cfg.finance.sponsor_deal_m,
          },
          locker_room_stability: cfg.locker_room_stability,
          current_coach: {
            coach_id: cfg.coach.coach_id,
            source_uid: cfg.coach.uid,
            name: coachRaw.Name,
            archetype_hint: cfg.coach.hint,
            tactic: cfg.coach.tactic,
            formation: deriveCoachFormation(cfg.coach.tactic, coachRaw, cfg.coach.uid),
            ability: cp.ability,
            ambition: cp.ambition,
            power: cp.power,
            relation: cfg.coach.relation,
            kickback_risk: cfg.coach.kickback_risk,
            contract_years: cfg.coach.contract_years,
            release_clause_m: cfg.coach.release_clause_m,
          },
          staff: staffObj,
          core_squad: squad,
          youth_candidates: youthCandidates,
        });
      } else {
        const clubStaffRows = staffByClubUid.get(c.uid) || [];
        let coachRaw = c.head_coach ? staffByUid.get(c.head_coach.uid) : null;
        if (!coachRaw && clubStaffRows.length) {
          // 例如沃特福德（无 Manager 岗位）：从本队助教/教练里选最高执教分
          const sorted = clubStaffRows
            .slice()
            .sort((a, b) => coachProfile(b).average - coachProfile(a).average);
          coachRaw = sorted[0];
        }
        if (!coachRaw) {
          // 例如阿贾克斯（职员库仅 1 人）：从高分在野主帅借调一位不与 free_agent_coaches 冲突的教练
          const fallbackMgr = freeStaffAll
            .filter((s) => !usedFreeStaffUids.has(s.UID) && s.Age >= 36 && s.Age <= 62)
            .sort((a, b) => coachProfile(b).average - coachProfile(a).average)[0];
          if (fallbackMgr) {
            usedFreeStaffUids.add(fallbackMgr.UID);
            coachRaw = fallbackMgr;
          }
        }
        const staffObj = pickClubStaff(
          clubStaffRows,
          coachRaw ? coachRaw.UID : null,
          ajaxFallbackPool,
          c.reputation,
        );
        const built = deriveClubParams(
          c,
          rankInLeague,
          leagueSize,
          squad,
          coachRaw,
          staffObj,
        );
        builtClubs.push({
          ...built,
          youth_candidates: youthCandidates,
        });
      }
    });
  }

  // 把原 6 队中的 eng_man_red 放首位保持默认 selectedClubId 兼容，其余按声望降序（联赛内已排序，大厅按需要再排）
  builtClubs.sort((a, b) => {
    if (a.club_id === "eng_man_red") return -1;
    if (b.club_id === "eng_man_red") return 1;
    return (b.reputation || 0) - (a.reputation || 0) || a.club_id.localeCompare(b.club_id);
  });

  const clubIdBySourceUid = new Map<number, string>(
    builtClubs.map((c) => [c.source_uid, c.club_id]),
  );
  const featuredGiantClubIds = FEATURED_GIANT_UIDS.map((u) => {
    const id = clubIdBySourceUid.get(u);
    if (!id) throw new Error(`豪门速选 UID=${u} 未在 172 队中`);
    return id;
  });

  // 5. 组装转会市场 8 个招牌目标
  const transferMarketPool = TARGET_CONFIG.map((cfg) => {
    const raw = targetsMap.get(cfg.uid);
    if (!raw) throw new Error(`市场目标 ${cfg.uid} 未找到`);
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
    const askingFee =
      cfg.slot === "mkt_01" ? round1(marketValue * 1.35) : marketValue;
    return {
      player_id: cfg.slot,
      source_uid: raw.uid,
      source_club_name:
        raw.club_uid != null
          ? clubShortByUid.get(raw.club_uid) || raw.club_name || null
          : null,
      name: raw.name,
      position: cfg.position,
      age: Number(raw.age),
      scouted_ability_range: `${Math.max(40, ability - 5)}–${Math.min(99, ability + 5)}`,
      true_ability: ability,
      potential,
      asking_fee_m: askingFee,
      fair_value_m: marketValue,
      market_value_m: marketValue,
      desired_wage_k: wageK,
      desired_role: cfg.role,
      club_patience: cfg.club_patience,
      agent_patience: cfg.agent_patience,
      tactic_tags: tacticTags(raw),
      traits: traitsFor(raw, derived),
      ...(cfg.is_kickback_trap ? { is_kickback_trap: true } : {}),
      ...(cfg.hidden_injury_risk ? { hidden_injury_risk: true } : {}),
      note: cfg.note,
    };
  });

  // 6. 组装自由身名帅（原 4 名 + 扩充 28 名真实自由身教练 = 32 名）
  const freeAgentCoaches: any[] = [];
  for (const cfg of LEGACY_FREE_AGENTS) {
    const raw = staffByUid.get(cfg.uid);
    if (!raw) throw new Error(`找不到招牌自由身教练 ${cfg.uid}`);
    const cp = coachProfile(raw);
    freeAgentCoaches.push({
      coach_id: cfg.coach_id,
      source_uid: raw.UID,
      name: raw.Name,
      archetype_hint: cfg.hint,
      tactic: cfg.tactic,
      formation: deriveCoachFormation(cfg.tactic, raw, raw.UID),
      ability: cp.ability,
      ambition: cp.ambition,
      initial_power: cp.power,
      kickback_risk: cfg.kickback_risk,
      asking_wage_m_year: cfg.asking_wage_m_year,
      release_clause_m: cfg.release_clause_m,
    });
  }
  const EXTRA_COACH_HINTS = [
    "战术体系成熟的欧洲在野名帅，重视攻守转换与纪律执行",
    "执教经验丰富的实战派教练，擅长更衣室稳定与临场调度",
    "崇尚高位压迫与主动控球的现代派教头，愿意提拔年轻才俊",
    "以防反与杯赛淘汰赛见长的老辣主帅，短期提振战绩显著",
  ];
  extraFreeCoaches.forEach(({ s, cp }, idx) => {
    const tactic = TACTICS[s.UID % TACTICS.length];
    const wage = round1(clamp((cp.ability - 58) * 0.38 + 2.2, 2.2, 13.5));
    freeAgentCoaches.push({
      coach_id: `fa_real_${s.UID}`,
      source_uid: s.UID,
      name: s.Name,
      archetype_hint: EXTRA_COACH_HINTS[idx % EXTRA_COACH_HINTS.length],
      tactic,
      formation: deriveCoachFormation(tactic, s, s.UID),
      ability: cp.ability,
      ambition: cp.ambition,
      initial_power: cp.power,
      kickback_risk: round1(0.08 + (s.UID % 10) * 0.015),
      asking_wage_m_year: wage,
      release_clause_m: round1(wage * 1.25),
    });
  });

  // 7. 组装 4 大球探区候选池（每区 48 名真实男足 U23：保留原 16 人 + 补充 32 名高潜）
  const usedProspectUids = new Set<number>();
  const prospectPool: Record<string, any[]> = {};
  for (const region of ["south_america", "eredivisie", "primeira", "championship"]) {
    const baseList = LEGACY_PROSPECT_UIDS[region]
      .map((uid) => {
        const raw = legacyProspectsMap.get(uid);
        if (!raw) throw new Error(`原球探候选缺失 ${uid}`);
        usedProspectUids.add(uid);
        return playerProfile(raw, clubShortByUid);
      });
    const extras = extraProspectCandidates[region]
      .filter((p) => !usedProspectUids.has(p.uid))
      .sort(
        (a, b) =>
          Number(b.ability_potential) - Number(a.ability_potential) ||
          Number(b.ability_current) - Number(a.ability_current) ||
          a.uid - b.uid,
      )
      .slice(0, 32)
      .map((raw) => {
        usedProspectUids.add(raw.uid);
        return playerProfile(raw, clubShortByUid);
      });
    prospectPool[region] = [...baseList, ...extras].sort(
      (a, b) =>
        b.potential - a.potential ||
        b.ability - a.ability ||
        a.name.localeCompare(b.name),
    );
  }

  // 8. 组装自由身老将池（原 11 人 + 补充 49 名 CA>=115 真实自由身 = 60 人）
  const makeVeteran = (raw: any) => {
    const prof = playerProfile(raw, clubShortByUid);
    const offerWage = Math.max(
      15,
      Math.min(90, Math.round(((prof.ability - 55) * 4) / 5) * 5),
    );
    return {
      ...prof,
      player_id: `free_${raw.uid}`,
      offer_wage_k: offerWage,
      free_agent_note:
        "自由身球员，数据库没有现行合同周薪；offer_wage_k 是游戏内一年期报价。",
    };
  };
  const legacyVets = LEGACY_VETERAN_UIDS.map((uid) => {
    const raw = veteransMap.get(uid);
    if (!raw) throw new Error(`找不到原自由身老将 ${uid}`);
    return makeVeteran(raw);
  });
  const extraVets = extraVeteranCandidates
    .sort(
      (a, b) =>
        Number(b.ability_current) - Number(a.ability_current) ||
        Number(b.reputation_world || 0) - Number(a.reputation_world || 0) ||
        a.uid - b.uid,
    )
    .slice(0, 49)
    .map(makeVeteran);
  const veteranFreeAgents = [...legacyVets, ...extraVets];

  // 9. 写出 clubs_database.json
  const outDb = {
    schema_version: "2.3.0",
    game_title: "足球总监模拟器",
    notes: {
      currency_unit:
        "转会费与预算单位为百万欧元(M EUR)，周薪单位为千欧元(K EUR/周)",
      name_policy:
        "真实俱乐部、球员、职员与主帅资料取自清洗后的 clubs.json / players_men.json / fmsave-staff_men.json；随机新生代球员、职员与主帅由游戏程序生成，仅用于玩法，不对应真实人物。",
      tactic_enum: TACTICS,
      formation_enum: FORMATIONS,
      role_enum: ["绝对核心", "常规主力", "轮换奇兵", "未来之星"],
      wage_room_policy:
        "导入真实周薪后，薪资上限按真实一线队周薪合计 + 合理薪资空间校准。",
      source_files: ["clubs.json", "players_men.json", "fmsave-staff_men.json"],
      market_pricing_policy:
        "市场目标身价、周薪、能力取自真实数据库；要价为游戏内谈判参数，其中 mkt_01 另含 35% 风险溢价。",
      scouting_policy:
        "球探池、青训池、自由身老将与制服组人才市场均优先提供真实数据库人选，并与随机新生代交替供给；每局同一真实 UID 只出现一次。",
      veteran_wage_policy:
        "自由身老将没有现行合同周薪，offer_wage_k 是按游戏内薪资结构给出的一年期报价；其余资料来自 players_men.json。",
    },
    leagues: TARGET_LEAGUES,
    featured_giant_club_ids: featuredGiantClubIds,
    clubs: builtClubs,
    transfer_market_pool: transferMarketPool,
    free_agent_coaches: freeAgentCoaches,
    prospect_pool: prospectPool,
    veteran_free_agents: veteranFreeAgents,
    staff_pool: staffPool,
  };

  fs.writeFileSync(DB_PATH, JSON.stringify(outDb) + "\n", "utf8");
  const sizeMB = (fs.statSync(DB_PATH).size / 1048576).toFixed(2);
  const totalSquadPlayers = builtClubs.reduce(
    (s, c) => s + c.core_squad.length,
    0,
  );
  const totalYouthPlayers = builtClubs.reduce(
    (s, c) => s + c.youth_candidates.length,
    0,
  );
  console.log(`\n[import-real-data] 已写入 ${DB_PATH} (${sizeMB} MB)`);
  console.log(
    `  俱乐部: ${builtClubs.length} 队（9 大联赛，20 豪门速选） | 一线队球员: ${totalSquadPlayers} | 青训候选: ${totalYouthPlayers}`,
  );
  console.log(
    `  市场目标: ${transferMarketPool.length} | 球探四区: ${Object.values(prospectPool).reduce((s, a) => s + a.length, 0)} | 自由身老将: ${veteranFreeAgents.length} | 自由身主帅: ${freeAgentCoaches.length} | 真实制服组池: ${Object.values(staffPool).reduce((s, a) => s + a.length, 0)}`,
  );
}

main().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
