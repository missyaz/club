/* ============================================================
 * 足球总监模拟器 v1.1 · 1. DATA
 * 核心底库来自 clubs_database.json（构建时原样内嵌，不改动原数据）。
 * 补充 4 大球探区元数据、联赛分区常量、AP 行动元数据。
 * ============================================================ */
// 底库解包早于 NEWGEN 初始化，三条估价路径在这里共享同一条无封顶曲线。
const valueAnchors = [
  [50, 0.35], [60, 1.6], [70, 8], [75, 17], [80, 33],
  [85, 59], [90, 101], [94, 143], [96, 175], [97, 192], [99, 234],
];
const positionValues: Record<string, number> = {
  前锋: 1.12, 边锋: 1.12, 中场: 1.05, 后腰: 0.95,
  中卫: 0.95, 边后卫: 0.95, 门将: 0.78,
};

function realisticDbMarketValue(
  age: number,
  ability: number,
  potential: number = ability,
  position?: string,
  years?: number,
  honorPct = 0,
): number {
  // 锚点间按比例增长，最后一段向外延伸，避免顶级球员挤在同一价格。
  let i = 1;
  while (i < valueAnchors.length - 1 && ability > valueAnchors[i][0]) i++;
  const [low, floor] = valueAnchors[i - 1];
  const [high, ceiling] = valueAnchors[i];
  const base = floor * (ceiling / floor) ** ((ability - low) / (high - low));
  const upside = Math.min(1, Math.max(0, potential - ability) / 12);
  const promise = 0.035 * Math.max(0, potential - 74) ** 2 +
    0.56 * Math.max(0, potential - 88) ** 2;
  const youth = Math.max(0, Math.min(1, (25 - age) / 4));
  const premium = youth * Math.min(0.12, Math.max(0, potential - 80) * 0.01);
  const ageFactor = age <= 27 ? 1 + premium : age <= 30 ? 1 - (age - 27) * 0.09
    : age <= 32 ? 0.54 : 0.32;
  // 自由身保留资产参考值，零转会费只在报价端处理。
  const contract = years === 1 ? 0.58 : years === 2 ? 0.88 : 1;
  const value = (base + promise * upside * youth) * ageFactor *
    (positionValues[position] ?? 1) * contract * (1 + honorPct / 100);
  return Math.round(Math.max(0.3, value) * 10) / 10;
}

function unpackClubsDb(raw: any): GameDatabase {
  if (!raw || !raw.__packed) return raw;
  const d = raw.dict;
  const unpackPlayer = (t: any[], isVeteran: boolean) => {
    const uid = t[0];
    const tacticTags: string[] = [];
    const mask = t[11] || 0;
    for (let i = 0; i < d.tactic.length; i++) {
      if (mask & (1 << i)) tacticTags.push(d.tactic[i]);
    }
    const traits = (t[12] || [])
      .map((idx: number) => d.trait[idx])
      .filter(Boolean);
    const position = t[3] >= 0 ? d.pos[t[3]] : "中场";
    const mv = realisticDbMarketValue(t[4], t[5], t[6], position, t[9]);
    const base: any = {
      player_id: (isVeteran ? "free_" : "real_") + uid,
      source_uid: uid,
      source_club_name: t[1] >= 0 ? d.club[t[1]] : null,
      name: t[2],
      position,
      age: t[4],
      ability: t[5],
      potential: t[6],
      market_value_m: mv,
      wage_k: t[8],
      contract_years: t[9],
      role_promise: t[10] >= 0 ? d.role[t[10]] : "轮换奇兵",
      tactic_tags: tacticTags,
      traits,
    };
    if (!isVeteran && t[13]) {
      base.nation = t[13];
      base.renown = t[14];
    }
    if (isVeteran) {
      base.offer_wage_k = t[13] ?? 30;
      base.free_agent_note = "免转会费，期望周薪按一年期合同估算。";
    }
    return base;
  };
  return {
    schema_version: raw.schema_version,
    game_title: raw.game_title,
    notes: raw.notes,
    leagues: raw.leagues,
    featured_giant_club_ids: raw.featured_giant_club_ids,
    clubs: (raw.clubs || []).map((c: any) => ({
      ...c,
      core_squad: (c.core_squad || []).map((t: any[]) =>
        unpackPlayer(t, false),
      ),
      youth_candidates: (c.youth_candidates || []).map((t: any[]) =>
        unpackPlayer(t, false),
      ),
    })),
    transfer_market_pool: (raw.transfer_market_pool || []).map((t: any) => {
      const oldFair = Math.max(0.5, Number(t.fair_value_m) || Number(t.asking_fee_m) || 10);
      const oldAsk = Math.max(oldFair, Number(t.asking_fee_m) || oldFair);
      const ratio = Math.min(1.45, Math.max(1, oldAsk / oldFair));
      const newFair = realisticDbMarketValue(
        t.age, t.true_ability ?? t.ability, t.potential, t.position, t.contract_years,
      );
      return {
        ...t,
        fair_value_m: newFair,
        market_value_m: newFair,
        asking_fee_m: t.contract_years === 0 ? 0 : Math.round(Math.max(1, newFair * ratio) * 10) / 10,
      };
    }),
    free_agent_coaches: raw.free_agent_coaches || [],
    prospect_pool: Object.fromEntries(
      Object.entries(raw.prospect_pool || {}).map(
        ([reg, arr]: [string, any]) => [
          reg,
          (arr || []).map((t: any[]) => unpackPlayer(t, false)),
        ],
      ),
    ),
    veteran_free_agents: (raw.veteran_free_agents || []).map((t: any[]) =>
      unpackPlayer(t, true),
    ),
    staff_pool: raw.staff_pool || {},
  };
}

const CLUBS_DB: GameDatabase = unpackClubsDb(/*__CLUBS_DB__*/ null);
const LOGO_SPRITE_META: LogoSpriteMeta | null = /*__LOGO_SPRITE__*/ null;
const EN_NAME_BY_UID: Record<string, string> | null = /*__EN_NAMES__*/ null;
const POS_PROF_BY_UID: Record<string, number[]> | null = /*__POS_PROF__*/ null;
const POS_NAMES_BY_IDX = ["门将", "中卫", "边后卫", "后腰", "中场", "边锋", "前锋"];
const ZH_NAME_BY_UID: Record<string, string> = {};

function posProfForUid(
  uid: number | string | null | undefined,
  primaryPos?: string,
): Record<string, number> | undefined {
  if (uid == null || !POS_PROF_BY_UID) return undefined;
  const pairs = POS_PROF_BY_UID[String(uid)];
  if (!Array.isArray(pairs) || pairs.length < 2) return undefined;
  const map: Record<string, number> = {};
  let hasAny = false;
  for (let i = 0; i + 1 < pairs.length; i += 2) {
    const pos = POS_NAMES_BY_IDX[pairs[i]];
    const val = Number(pairs[i + 1]);
    if (!pos || !Number.isFinite(val) || val < 10) continue;
    if (pos === primaryPos) continue;
    if (primaryPos === "门将" || pos === "门将") continue;
    map[pos] = Math.min(20, Math.round(val));
    hasAny = true;
  }
  return hasAny ? map : undefined;
}

(() => {
  const reg = (obj: any) => {
    if (obj && obj.source_uid != null && obj.name) {
      const k = String(obj.source_uid);
      if (!ZH_NAME_BY_UID[k]) ZH_NAME_BY_UID[k] = obj.name;
    }
  };
  const regPlayer = (obj: any) => {
    reg(obj);
    if (obj && obj.source_uid != null && !obj.pos_prof) {
      const prof = posProfForUid(obj.source_uid, obj.position);
      if (prof) obj.pos_prof = prof;
    }
  };
  for (const c of CLUBS_DB.clubs || []) {
    (c.core_squad || []).forEach(regPlayer);
    (c.youth_candidates || []).forEach(regPlayer);
    reg(c.current_coach);
    for (const st of Object.values<any>(c.staff || {})) reg(st);
  }
  (CLUBS_DB.transfer_market_pool || []).forEach(regPlayer);
  (CLUBS_DB.free_agent_coaches || []).forEach(reg);
  for (const arr of Object.values<any[]>(CLUBS_DB.prospect_pool || {})) {
    (arr || []).forEach(regPlayer);
  }
  (CLUBS_DB.veteran_free_agents || []).forEach(regPlayer);
  for (const arr of Object.values<any[]>(CLUBS_DB.staff_pool || {})) {
    (arr || []).forEach(reg);
  }
})();

function zhNameForUid(uid: number | string | null | undefined): string {
  if (uid == null) return "";
  return ZH_NAME_BY_UID[String(uid)] || "";
}
function enNameForUid(uid: number | string | null | undefined): string {
  if (uid == null || !EN_NAME_BY_UID) return "";
  return EN_NAME_BY_UID[String(uid)] || "";
}
function foldSearchText(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
function matchesPersonKeyword(p: any, kw: string): boolean {
  if (!kw) return true;
  const q = foldSearchText(kw);
  if (!q) return true;
  if (foldSearchText(p?.name || "").includes(q)) return true;
  const en = enNameForUid(p?.source_uid);
  if (en && foldSearchText(en).includes(q)) return true;
  return false;
}

const CLUB_BY_ID: Record<string, DbClubRecord> = Object.fromEntries(
  CLUBS_DB.clubs.map((c) => [c.club_id, c]),
);
const CLUB_BY_UID: Record<string, DbClubRecord> = Object.fromEntries(
  CLUBS_DB.clubs
    .filter((c) => c.source_uid != null)
    .map((c) => [String(c.source_uid), c]),
);
const COACH_BY_ID = Object.fromEntries(
  CLUBS_DB.free_agent_coaches.map((c) => [c.coach_id, c]),
);
const TARGET_BY_ID = Object.fromEntries(
  CLUBS_DB.transfer_market_pool.map((t) => [t.player_id, t]),
);
const TACTICS = CLUBS_DB.notes.tactic_enum.slice();
const ROLES = CLUBS_DB.notes.role_enum.slice();
const POSITIONS = ["门将", "中卫", "边后卫", "后腰", "中场", "边锋", "前锋"];

const FEATURED_GIANT_IDS: string[] =
  Array.isArray(CLUBS_DB.featured_giant_club_ids) &&
  CLUBS_DB.featured_giant_club_ids.length
    ? CLUBS_DB.featured_giant_club_ids.filter((id) => !!CLUB_BY_ID[id])
    : CLUBS_DB.clubs.slice(0, 20).map((c) => c.club_id);

function clubLogoSlot(clubIdOrUid: number | string | null | undefined) {
  if (!LOGO_SPRITE_META || clubIdOrUid == null) return null;
  let key = String(clubIdOrUid);
  if (CLUB_BY_ID[key] && CLUB_BY_ID[key].source_uid != null) {
    key = String(CLUB_BY_ID[key].source_uid);
  }
  const idx = LOGO_SPRITE_META.index[key];
  if (typeof idx !== "number") return null;
  return {
    col: idx % LOGO_SPRITE_META.cols,
    row: Math.floor(idx / LOGO_SPRITE_META.cols),
    tileW: LOGO_SPRITE_META.tileW,
    tileH: LOGO_SPRITE_META.tileH,
    cols: LOGO_SPRITE_META.cols,
    rows: LOGO_SPRITE_META.rows,
  };
}

/* 俱乐部识别色与简称（兼容原 6 队并自动覆盖各级联赛） */
const CLUB_STYLE: Record<string, DbClubStyle> = {
  eng_man_red: {
    color: "#e64855",
    ink: "#fff5f5",
    glyph: "红",
    short: "红魔",
    code: "MUN",
  },
  eng_south_gulls: {
    color: "#38bdf8",
    ink: "#042433",
    glyph: "鸥",
    short: "海鸥",
    code: "BHA",
  },
  esp_mad_white: {
    color: "#e8d7a6",
    ink: "#241e0c",
    glyph: "白",
    short: "白衣",
    code: "RMA",
  },
  ita_mil_inter: {
    color: "#4f7cff",
    ink: "#f2f6ff",
    glyph: "蓝",
    short: "国米",
    code: "INT",
  },
  ger_dor_yellow: {
    color: "#f4c825",
    ink: "#231d03",
    glyph: "蜂",
    short: "多特",
    code: "BVB",
  },
  fra_par_crown: {
    color: "#818cf8",
    ink: "#121338",
    glyph: "塔",
    short: "巴黎",
    code: "PSG",
  },
};

// 阵型、报名和战力模块加载后再由统一公式生成全库开局值。
const CLUB_START_POWER: Record<string, number> = {};

const CLUB_SHORT_OVERRIDES: Record<string, string> = {
  曼彻斯特城: "曼城",
  曼彻斯特联: "曼联",
  马德里竞技: "马竞",
  拜仁慕尼黑: "拜仁",
  巴黎圣日耳曼: "巴黎",
  托特纳姆热刺: "热刺",
  阿斯顿维拉: "维拉",
  纽卡斯尔联: "纽卡",
  诺丁汉森林: "诺丁汉",
  布伦特福德: "布伦特",
  西汉姆联: "西汉姆",
  狼队流浪者: "狼队",
  比利亚雷亚尔: "黄潜",
  皇家贝蒂斯: "贝蒂斯",
  皇家社会: "皇社",
  皇家马德里: "皇马",
  巴塞罗那: "巴萨",
  维戈塞尔塔: "塞尔塔",
  毕尔巴鄂竞技: "毕尔巴鄂",
  葡萄牙体育: "葡体",
  门兴格拉德巴赫: "门兴",
  云达不莱梅: "不莱梅",
  沃尔夫斯堡: "狼堡",
  勒沃库森: "药厂",
  国际米兰: "国米",
  尤文图斯: "尤文",
  佛罗伦萨: "紫百合",
  亚特兰大: "亚特兰大",
  那不勒斯: "那不勒斯",
  马赛奥林匹克: "马赛",
  里昂奥林匹克: "里昂",
};

function clubShortName(displayName: string, existing?: string) {
  const name = String(displayName || "球队").trim();
  if (CLUB_SHORT_OVERRIDES[name]) return CLUB_SHORT_OVERRIDES[name];
  // 清理常见外文前缀与后缀（如 VfB斯图加特、TSG霍芬海姆、桑德兰AFC、莱比锡RB、PSV埃因霍温）
  const cleaned = name
    .replace(
      /^(?:FC|SL|AS|PSV|VfB|VfL|TSG|AZ|SV|SS|SSC|AC|SC|RB|UD|CD|RC|RCD|CA|CF|OGC|LOSC|HSC|AJ|Stade|Olympique)\s*/i,
      "",
    )
    .replace(/\s*(?:AFC|FC|CF|RB|SC|SV|BK|FK|SK)$/i, "")
    .trim();
  if (CLUB_SHORT_OVERRIDES[cleaned]) return CLUB_SHORT_OVERRIDES[cleaned];
  // 仅覆盖缺失或存在残缺外文前后缀截断的简称（保留谢菲尔德联/谢菲尔德周三等原有中文简称约定）
  const looksBrokenAscii =
    !existing ||
    /^[A-Za-z]{2,}[\u4e00-\u9fa5]{1,3}$/.test(existing) ||
    /[\u4e00-\u9fa5][A-Za-z]+$/.test(existing);
  if (!looksBrokenAscii) return existing;
  return (cleaned || name).slice(0, 5);
}

for (const c of CLUBS_DB.clubs) {
  if (!CLUB_STYLE[c.club_id]) {
    const base = c.style || {
      color: "#2d4c41",
      ink: "#ffffff",
      glyph: (c.display_name || "球").slice(0, 1),
      short: "",
      code: "CLB",
    };
    const normalizedShort = clubShortName(c.display_name, base.short);
    if (c.style) c.style.short = normalizedShort;
    CLUB_STYLE[c.club_id] = {
      ...base,
      short: normalizedShort,
    };
  } else if (c.style) {
    c.style.short = CLUB_STYLE[c.club_id].short;
  }
}

/* 五大联赛 20 队对手池（按首发 11 人战力量级校准） */
const RIVALS_BY_LEAGUE = {
  英超: [
    { name: "曼城蓝月", short: "蓝月", power: 164 },
    { name: "默西河红军", short: "红军", power: 161 },
    { name: "北伦敦枪手", short: "枪手", power: 158 },
    { name: "西伦敦蓝军", short: "蓝军", power: 152 },
    { name: "北伦敦白百合", short: "白百合", power: 149 },
    { name: "泰恩河喜鹊", short: "喜鹊", power: 148 },
    { name: "维拉雄狮", short: "维拉", power: 146 },
    { name: "东伦敦铁锤", short: "铁锤", power: 141 },
    { name: "伦敦老鹰", short: "老鹰", power: 140 },
    { name: "西伦敦农场", short: "农场", power: 139 },
    { name: "诺丁汉森林", short: "森林", power: 138 },
    { name: "伍尔弗狼群", short: "狼群", power: 137 },
    { name: "布伦特蜜蜂", short: "蜜蜂", power: 136 },
    { name: "南岸樱桃", short: "樱桃", power: 135 },
    { name: "默西河太妃", short: "太妃", power: 133 },
    { name: "莱斯特狐狸", short: "狐狸", power: 130 },
    { name: "利兹白玫瑰", short: "白玫瑰", power: 129 },
    { name: "东岸拖拉机", short: "东岸", power: 126 },
  ],
  西甲: [
    { name: "加泰红蓝", short: "红蓝", power: 155 },
    { name: "马德里床单", short: "床单", power: 147 },
    { name: "巴斯克雄狮", short: "毕巴", power: 139 },
    { name: "圣塞巴斯蓝白", short: "皇社", power: 135 },
    { name: "黄色潜水艇", short: "黄潜", power: 134 },
    { name: "塞维绿白", short: "贝蒂斯", power: 131 },
    { name: "安达卢西亚红白", short: "塞维", power: 129 },
    { name: "加泰黑马", short: "赫罗纳", power: 128 },
    { name: "梅斯塔蝙蝠", short: "蝙蝠", power: 126 },
    { name: "纳瓦拉红军", short: "奥萨", power: 124 },
    { name: "维戈天蓝", short: "塞尔塔", power: 123 },
    { name: "马德里闪电", short: "闪电", power: 122 },
    { name: "海岛红黑", short: "马略卡", power: 121 },
    { name: "南郊铁军", short: "赫塔费", power: 120 },
    { name: "阿拉瓦蓝白", short: "阿拉维", power: 118 },
    { name: "加那利黄衫", short: "拉帕", power: 117 },
    { name: "巴塞鹦鹉", short: "鹦鹉", power: 115 },
    { name: "马德里黄瓜", short: "莱加", power: 115 },
    { name: "卡斯蒂紫白", short: "巴拉多", power: 115 },
  ],
  意甲: [
    { name: "都灵斑马", short: "斑马", power: 151 },
    { name: "米兰红黑", short: "红黑", power: 149 },
    { name: "维苏威天蓝", short: "那不勒", power: 148 },
    { name: "贝加莫女神", short: "女神", power: 145 },
    { name: "永恒之城红狼", short: "红狼", power: 141 },
    { name: "罗马蓝鹰", short: "蓝鹰", power: 139 },
    { name: "佛罗伦紫百合", short: "紫百合", power: 137 },
    { name: "博洛尼亚红蓝", short: "博洛", power: 135 },
    { name: "都灵公牛", short: "都灵", power: 130 },
    { name: "乌迪内黑白", short: "乌迪内", power: 127 },
    { name: "热那亚狮鹫", short: "热那亚", power: 125 },
    { name: "伦巴第红白", short: "蒙扎", power: 123 },
    { name: "托斯卡纳蓝", short: "恩波利", power: 121 },
    { name: "维罗纳黄蓝", short: "维罗纳", power: 119 },
    { name: "撒丁岛红蓝", short: "卡利亚", power: 118 },
    { name: "普利亚黄红", short: "莱切", power: 117 },
    { name: "艾米利亚十字", short: "帕尔马", power: 116 },
    { name: "湖畔蓝白", short: "科莫", power: 115 },
    { name: "水城橙黑绿", short: "威尼斯", power: 115 },
  ],
  德甲: [
    { name: "慕尼黑南部星", short: "南大王", power: 160 },
    { name: "莱茵药厂", short: "药厂", power: 154 },
    { name: "萨克森红牛", short: "莱比锡", power: 147 },
    { name: "施瓦本白红", short: "斯图", power: 142 },
    { name: "美因河雄鹰", short: "法兰克", power: 140 },
    { name: "莱茵蓝军", short: "霍村", power: 134 },
    { name: "黑森林雄鹰", short: "弗赖堡", power: 134 },
    { name: "大众绿狼", short: "狼堡", power: 132 },
    { name: "柏林钢铁", short: "柏林联", power: 130 },
    { name: "莱茵红白", short: "美因茨", power: 129 },
    { name: "威悉绿白", short: "不来梅", power: 128 },
    { name: "施瓦本红绿", short: "奥格斯", power: 127 },
    { name: "莱茵小马驹", short: "门兴", power: 126 },
    { name: "布伦茨河红蓝", short: "海登", power: 123 },
    { name: "鲁尔蓝白", short: "波鸿", power: 121 },
    { name: "汉堡海盗", short: "圣保利", power: 118 },
    { name: "北方白鹳", short: "基尔", power: 116 },
    { name: "易北河蓝白", short: "汉堡", power: 115 },
    { name: "莱茵红星", short: "杜塞尔", power: 115 },
  ],
  法甲: [
    { name: "公国红白", short: "摩纳哥", power: 157 },
    { name: "地中海蓝白", short: "马赛", power: 155 },
    { name: "北方烈犬", short: "里尔", power: 152 },
    { name: "罗讷河雄狮", short: "里昂", power: 148 },
    { name: "蔚蓝海岸雄鹰", short: "尼斯", power: 146 },
    { name: "北方血金", short: "朗斯", power: 145 },
    { name: "布列塔尼红黑", short: "雷恩", power: 143 },
    { name: "海港海盗", short: "布雷斯", power: 141 },
    { name: "阿尔萨斯蓝白", short: "斯特拉", power: 140 },
    { name: "卢瓦尔金丝雀", short: "南特", power: 138 },
    { name: "玫瑰城紫罗兰", short: "图卢兹", power: 137 },
    { name: "香槟红白", short: "兰斯", power: 136 },
    { name: "南部橙蓝", short: "蒙彼利", power: 133 },
    { name: "勃艮第蓝白", short: "欧塞尔", power: 131 },
    { name: "诺曼底天蓝", short: "勒阿弗", power: 130 },
    { name: "安茹黑白", short: "昂热", power: 128 },
    { name: "大西洋鳕鱼", short: "洛里昂", power: 128 },
    { name: "圣徒绿衫", short: "圣埃蒂", power: 126 },
    { name: "洛林紫红", short: "梅斯", power: 124 },
  ],
};

/* 定向球探挖宝 4 大区域：真实候选与随机新生代交替产出，真实池用尽后仍可持续发掘。 */
const SCOUT_REGIONS = [
  {
    id: "south_america",
    name: "南美淘金",
    tag: "高潜刮彩",
    cost: 2,
    desc: "在南美发掘年轻新星：真实候选与随机新生代交替出现，18–23岁，真实球员每局只发掘一次。",
    askMultiplier: 1.05,
  },
  {
    id: "eredivisie",
    name: "荷甲练级场",
    tag: "技术体系",
    cost: 2,
    desc: "在荷甲发掘年轻新星：真实候选与随机新生代交替出现，18–23岁，真实球员每局只发掘一次。",
    askMultiplier: 1.08,
  },
  {
    id: "primeira",
    name: "葡超造星厂",
    tag: "豪门跳板",
    cost: 2,
    desc: "在葡超发掘年轻新星：真实候选与随机新生代交替出现，18–23岁，真实球员每局只发掘一次。",
    askMultiplier: 1.15,
  },
  {
    id: "championship",
    name: "英冠刮彩票",
    tag: "性价比铁人",
    cost: 2,
    desc: "在英冠发掘年轻新星：真实候选与随机新生代交替出现，18–23岁，真实球员每局只发掘一次。",
    askMultiplier: 1.03,
  },
];

const STAFF_KEYS = ["chief_scout", "cfo", "medical", "youth", "pr"];
const STAFF_META = {
  chief_scout: {
    label: "首席球探",
    short: "球探",
    desc: "Lv.2 起揭露固定市场目标的真实能力与溢价风险；等级越高，球探评估越准、制衡报告胜率越高。",
  },
  cfo: {
    label: "财务与商业主管",
    short: "财务",
    desc: "提高赞助报价、卖人抬价 15% 成功率与 FFP 做账能力；Lv.2 起提前 2 回合发出 FFP 预警。",
  },
  medical: {
    label: "医疗与体能主管",
    short: "医疗",
    desc: "Lv.2 起在签约体检中查出隐藏旧伤（可压价 40% 或叫停）；降低圣诞赛程与旧伤复发率。",
  },
  youth: {
    label: "青训主管",
    short: "青训",
    desc: "每赛季推荐一名青训小将（真实青训与随机新生代交替产出），可供破格提拔进一线队或卖给豪门换取 100% 纯利；等级越高，随机新星的潜力评估越准。",
  },
  pr: {
    label: "媒体公关官",
    short: "公关",
    desc: "提升媒体放风、舆论操作、识破假抬价与查内鬼成功率；低星时较难保护消息来源。",
  },
};
const STAFF_UPGRADE_COST = { 2: 8, 3: 18 };

const STAGE_META = [
  {
    name: "正常分工",
    tag: "掌权",
    tone: "ok",
    range: "0–49",
    note: "总监全权负责买人、卖人、续约与制服组任免，主帅仅可提建议。",
  },
  {
    name: "媒体施压",
    tag: "施压",
    tone: "warn",
    range: "50–69",
    note: "每回合结束老板信任 −5；主帅强行在市场标出 1 名高价「钦点目标」。",
  },
  {
    name: "权力瓜分",
    tag: "夺权",
    tone: "danger",
    range: "70–89",
    note: "50% 现金预算被冻结给主帅；禁止挂牌出售带「主帅嫡系」标签的球员。",
  },
  {
    name: "全面夺权",
    tag: "架空",
    tone: "dead",
    range: "90–100",
    note: "彻底丧失自主买人权；若 3 个回合内未能反扑压回 90 以下，将被边缘化辞退。",
  },
];

const SEASON_STAGES = [
  {
    id: 1,
    key: "plan",
    name: "赛季前规划",
    rounds: [1, 2],
    summary: "核对董事会目标，确定预算分配、足球哲学与阵容缺口。",
  },
  {
    id: 2,
    key: "window",
    name: "转会窗执行",
    rounds: [3, 4],
    summary: "球探推荐、谈判竞价、卖人套现、续约、外租与青训提拔。",
  },
  {
    id: 3,
    key: "monitor",
    name: "赛季中监控",
    rounds: [5, 6, 7, 8, 9, 10, 11],
    summary: "跟踪伤病、状态、主帅压力、球员不满、媒体事件与 T08 冬窗补强。",
  },
  {
    id: 4,
    key: "review",
    name: "赛季末评估",
    rounds: [12],
    summary: "竞技成绩、财务健康、青训产出、董事会信任、球迷满意度五维复盘。",
  },
];

const ROUND_INFO = [
  null,
  {
    n: 1,
    code: "T01",
    stage: 1,
    stageName: "赛季前规划",
    phase: "规划",
    title: "赛季前规划 · 目标与预算",
    blurb:
      "核对董事会目标、预算与周薪帽余量，选定本季足球哲学并排查阵容缺口。",
    window: null,
    matches: null,
  },
  {
    n: 2,
    code: "T02",
    stage: 1,
    stageName: "赛季前规划",
    phase: "规划",
    title: "赛季前规划 · 主帅与备战",
    blurb:
      "对照主帅战术需求与俱乐部哲学，确认阵容补强优先级、续约/换帅及季前巡回。",
    window: null,
    matches: null,
  },
  {
    n: 3,
    code: "T03",
    stage: 2,
    stageName: "转会窗执行",
    phase: "转会窗",
    title: "转会窗执行 · 夏窗开启",
    blurb:
      "执行球探推荐、转会谈判、卖人清理、核心续约、外租练级与青训提拔。",
    window: "summer",
    matches: null,
  },
  {
    n: 4,
    code: "T04",
    stage: 2,
    stageName: "转会窗执行",
    phase: "转会窗",
    title: "转会窗执行 · 夏窗截止日",
    blurb: "压哨补强与冗员处置最后窗口。本轮结束后阵容锁定至 T08 冬窗。",
    window: "summer",
    matches: null,
  },
  {
    n: 5,
    code: "T05",
    stage: 3,
    stageName: "赛季中监控",
    phase: "监控",
    title: "赛季中监控 · 联赛开局",
    blurb:
      "新赛季揭幕，监控球队状态、新援磨合、更衣室氛围与看台反馈。",
    window: null,
    matches: [1, 8],
  },
  {
    n: 6,
    code: "T06",
    stage: 3,
    stageName: "赛季中监控",
    phase: "监控",
    title: "赛季中监控 · 磨合检验",
    blurb: "评估战绩走势与主帅压力；关注伤病负荷与核心合同倒计时。",
    window: null,
    matches: [9, 15],
  },
  {
    n: 7,
    code: "T07",
    stage: 3,
    stageName: "赛季中监控",
    phase: "监控",
    title: "赛季中监控 · 圣诞魔鬼赛程",
    blurb:
      "伤病与体能负荷高峰，考验医疗中心与阵容厚度，并为 T08 冬窗列好清单。",
    window: null,
    matches: [16, 20],
  },
  {
    n: 8,
    code: "T08",
    stage: 3,
    stageName: "赛季中监控",
    phase: "冬窗",
    title: "赛季中监控 · 冬窗补强",
    blurb:
      "中期体检与纠偏窗口：低成本租借救急、淘金合同年目标或清理高薪冗余。",
    window: "winter",
    matches: null,
  },
  {
    n: 9,
    code: "T09",
    stage: 3,
    stageName: "赛季中监控",
    phase: "监控",
    title: "赛季中监控 · 下半程与青训日",
    blurb: "赞助尾款结算与年度青训新星揭晓；重点处理核心续约与球员情绪。",
    window: null,
    matches: [21, 26],
  },
  {
    n: 10,
    code: "T10",
    stage: 3,
    stageName: "赛季中监控",
    phase: "监控",
    title: "赛季中监控 · 冲刺期",
    blurb: "争冠、欧战与保级白热化，平衡短期战绩压力与下季阵容布局。",
    window: null,
    matches: [27, 32],
  },
  {
    n: 11,
    code: "T11",
    stage: 3,
    stageName: "赛季中监控",
    phase: "监控",
    title: "赛季中监控 · 收官决战",
    blurb: "联赛收官战与杯赛决胜，最终名次、伤病风险与赛季收支一锤定音。",
    window: null,
    matches: [33, 38],
  },
  {
    n: 12,
    code: "T12",
    stage: 4,
    stageName: "赛季末评估",
    phase: "评估",
    title: "赛季末评估 · 五维复盘",
    blurb: "全面评估竞技成绩、财务健康、青训产出、董事会信任与球迷满意度，开启新季。",
    window: null,
    matches: null,
  },
];

/* 赞助分 55% 首付 + 45% T09 尾款（暴雷则尾款归零） */
const SPONSOR_TIERS = [
  {
    id: "safe",
    name: "本地龙头制造 · 稳健合同",
    mult: 0.8,
    risk: 0,
    tone: "ok",
    pitch: "报价扎实，55% 首付 + 45% T09 尾款零违约风险，财报干净利落。",
  },
  {
    id: "balanced",
    name: "跨国科技品牌 · 成绩对赌",
    mult: 1.05,
    risk: 0,
    tone: "gold",
    pitch: "联赛前四奖励 €8M，夺冠奖励 €18M，按最高档结算。",
  },
  {
    id: "risky",
    name: "加密金融新贵 · 高额合同",
    mult: 1.58,
    risk: 0.5,
    tone: "danger",
    pitch: "品牌扩张迅速，财务披露较少。",
  },
];

const BUYER_NAMES = [
  "沙特新月",
  "英超中游队",
  "意甲劲旅",
  "德甲新贵",
  "法甲欧战队",
  "美职联新军",
  "葡超造星厂",
  "土超豪门",
];

/* v1.3：外租去向、联赛名录与事件强度 */
const LOAN_DESTINATIONS = [
  "英冠主力",
  "荷甲练级",
  "葡超主力",
  "西乙主力",
  "德乙主力",
  "比甲轮换",
];
const LEAGUES = CLUBS_DB.leagues.slice();

// 上下级共用一套国家配置，跨级后按当季级别读取规则。
const DOMESTIC_PAIRS = CLUBS_DB.notes.domestic;
const DOMESTIC_PAIR = Object.fromEntries(
  DOMESTIC_PAIRS.flatMap((pair) => [[pair.top, pair], [pair.lower, pair]]),
);

function isSecondTier(league: string) {
  return DOMESTIC_PAIR[league]?.lower === league;
}
const EVENT_INTENSITIES = [
  {
    id: "calm",
    label: "平稳经营",
    desc: "更多 0 事件自由运营回合，适合细水长流建队",
  },
  {
    id: "normal",
    label: "真实足坛",
    desc: "按战绩与更衣室局势动态触发 0–2 个事件（推荐）",
  },
  {
    id: "drama",
    label: "抓马宫斗",
    desc: "高频媒体风波与权斗突发，每回合节奏更刺激",
  },
];

const CONTRACT_YEAR_TRAIT = "合同年";
const COACH_TRUSTEE_TRAIT = "主帅嫡系";
