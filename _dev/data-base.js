/* ============================================================
 * 足球总监模拟器 v1.1 · 1. DATA
 * 核心底库来自 clubs_database.json（构建时原样内嵌，不改动原数据）。
 * 补充 4 大球探区随机小妖模板、联赛分区常量、AP 行动元数据与名称包。
 * ============================================================ */
const CLUBS_DB = /*__CLUBS_DB__*/ null;

const CLUB_BY_ID = Object.fromEntries(CLUBS_DB.clubs.map(c => [c.club_id, c]));
const COACH_BY_ID = Object.fromEntries(CLUBS_DB.free_agent_coaches.map(c => [c.coach_id, c]));
const TARGET_BY_ID = Object.fromEntries(CLUBS_DB.transfer_market_pool.map(t => [t.player_id, t]));
const TACTICS = CLUBS_DB.notes.tactic_enum.slice();
const ROLES = CLUBS_DB.notes.role_enum.slice();
const POSITIONS = ['门将', '中卫', '边后卫', '后腰', '中场', '边锋', '前锋'];

/* 俱乐部识别色与简称 */
const CLUB_STYLE = {
  eng_man_red: { color: '#e64855', ink: '#fff5f5', glyph: '红', short: '红魔', code: 'MUN' },
  eng_south_gulls: { color: '#38bdf8', ink: '#042433', glyph: '鸥', short: '海鸥', code: 'BHA' },
  esp_mad_white: { color: '#e8d7a6', ink: '#241e0c', glyph: '白', short: '白衣', code: 'RMA' },
  ita_mil_inter: { color: '#4f7cff', ink: '#f2f6ff', glyph: '蓝', short: '蓝黑', code: 'INT' },
  ger_dor_yellow: { color: '#f4c825', ink: '#231d03', glyph: '蜂', short: '黄蜂', code: 'BVB' },
  fra_par_crown: { color: '#818cf8', ink: '#121338', glyph: '塔', short: '铁塔', code: 'PSG' }
};

/* 合规代号包一键切换 */
const SAFE_ALIAS_CLUBS = {
  eng_man_red: '红魔 FC',
  eng_south_gulls: '海鸥联',
  esp_mad_white: '马德里皇家白',
  ita_mil_inter: '米兰蛇精灵',
  ger_dor_yellow: '鲁尔黄黑',
  fra_par_crown: '塞纳皇冠'
};

/* 联赛初始战力基准 */
const CLUB_START_POWER = {
  eng_man_red: 149.1,
  eng_south_gulls: 152.8,
  esp_mad_white: 174.2,
  ita_mil_inter: 169.4,
  ger_dor_yellow: 158.8,
  fra_par_crown: 164.0
};

/* 五大联赛 20 队对手池 */
const RIVALS_BY_LEAGUE = {
  '英超': [
    { name: '曼城蓝月', short: '蓝月', power: 166 }, { name: '默西河红军', short: '红军', power: 163 },
    { name: '北伦敦枪手', short: '枪手', power: 160 }, { name: '西伦敦蓝军', short: '蓝军', power: 154 },
    { name: '北伦敦白百合', short: '白百合', power: 151 }, { name: '泰恩河喜鹊', short: '喜鹊', power: 150 },
    { name: '维拉雄狮', short: '维拉', power: 148 }, { name: '东伦敦铁锤', short: '铁锤', power: 143 },
    { name: '伦敦老鹰', short: '老鹰', power: 142 }, { name: '西伦敦农场', short: '农场', power: 141 },
    { name: '诺丁汉森林', short: '森林', power: 140 }, { name: '伍尔弗狼群', short: '狼群', power: 139 },
    { name: '布伦特蜜蜂', short: '蜜蜂', power: 138 }, { name: '南岸樱桃', short: '樱桃', power: 137 },
    { name: '默西河太妃', short: '太妃', power: 135 }, { name: '莱斯特狐狸', short: '狐狸', power: 132 },
    { name: '利兹白玫瑰', short: '白玫瑰', power: 131 }, { name: '东岸拖拉机', short: '东岸', power: 128 }
  ],
  '西甲': [
    { name: '加泰红蓝', short: '红蓝', power: 168 }, { name: '马德里床单', short: '床单', power: 160 },
    { name: '巴斯克雄狮', short: '毕巴', power: 152 }, { name: '圣塞巴斯蓝白', short: '皇社', power: 148 },
    { name: '黄色潜水艇', short: '黄潜', power: 147 }, { name: '塞维绿白', short: '贝蒂斯', power: 144 },
    { name: '安达卢西亚红白', short: '塞维', power: 142 }, { name: '加泰黑马', short: '赫罗纳', power: 141 },
    { name: '梅斯塔蝙蝠', short: '蝙蝠', power: 139 }, { name: '纳瓦拉红军', short: '奥萨', power: 137 },
    { name: '维戈天蓝', short: '塞尔塔', power: 136 }, { name: '马德里闪电', short: '闪电', power: 135 },
    { name: '海岛红黑', short: '马略卡', power: 134 }, { name: '南郊铁军', short: '赫塔费', power: 133 },
    { name: '阿拉瓦蓝白', short: '阿拉维', power: 131 }, { name: '加那利黄衫', short: '拉帕', power: 130 },
    { name: '巴塞鹦鹉', short: '鹦鹉', power: 128 }, { name: '马德里黄瓜', short: '莱加', power: 126 },
    { name: '卡斯蒂紫白', short: '巴拉多', power: 123 }
  ],
  '意甲': [
    { name: '都灵斑马', short: '斑马', power: 164 }, { name: '米兰红黑', short: '红黑', power: 162 },
    { name: '维苏威天蓝', short: '那不勒', power: 161 }, { name: '贝加莫女神', short: '女神', power: 158 },
    { name: '永恒之城红狼', short: '红狼', power: 154 }, { name: '罗马蓝鹰', short: '蓝鹰', power: 152 },
    { name: '佛罗伦紫百合', short: '紫百合', power: 150 }, { name: '博洛尼亚红蓝', short: '博洛', power: 148 },
    { name: '都灵公牛', short: '都灵', power: 143 }, { name: '乌迪内黑白', short: '乌迪内', power: 140 },
    { name: '热那亚狮鹫', short: '热那亚', power: 138 }, { name: '伦巴第红白', short: '蒙扎', power: 136 },
    { name: '托斯卡纳蓝', short: '恩波利', power: 134 }, { name: '维罗纳黄蓝', short: '维罗纳', power: 132 },
    { name: '撒丁岛红蓝', short: '卡利亚', power: 131 }, { name: '普利亚黄红', short: '莱切', power: 130 },
    { name: '艾米利亚十字', short: '帕尔马', power: 129 }, { name: '湖畔蓝白', short: '科莫', power: 128 },
    { name: '水城橙黑绿', short: '威尼斯', power: 125 }
  ],
  '德甲': [
    { name: '慕尼黑南部星', short: '南大王', power: 170 }, { name: '莱茵药厂', short: '药厂', power: 164 },
    { name: '萨克森红牛', short: '莱比锡', power: 157 }, { name: '施瓦本白红', short: '斯图', power: 152 },
    { name: '美因河雄鹰', short: '法兰克', power: 150 }, { name: '莱茵蓝军', short: '霍村', power: 144 },
    { name: '黑森林雄鹰', short: '弗赖堡', power: 144 }, { name: '大众绿狼', short: '狼堡', power: 142 },
    { name: '柏林钢铁', short: '柏林联', power: 140 }, { name: '莱茵红白', short: '美因茨', power: 139 },
    { name: '威悉绿白', short: '不来梅', power: 138 }, { name: '施瓦本红绿', short: '奥格斯', power: 137 },
    { name: '莱茵小马驹', short: '门兴', power: 136 }, { name: '布伦茨河红蓝', short: '海登', power: 133 },
    { name: '鲁尔蓝白', short: '波鸿', power: 131 }, { name: '汉堡海盗', short: '圣保利', power: 128 },
    { name: '北方白鹳', short: '基尔', power: 126 }, { name: '易北河蓝白', short: '汉堡', power: 125 },
    { name: '莱茵红星', short: '杜塞尔', power: 123 }
  ],
  '法甲': [
    { name: '公国红白', short: '摩纳哥', power: 157 }, { name: '地中海蓝白', short: '马赛', power: 155 },
    { name: '北方烈犬', short: '里尔', power: 152 }, { name: '罗讷河雄狮', short: '里昂', power: 148 },
    { name: '蔚蓝海岸雄鹰', short: '尼斯', power: 146 }, { name: '北方血金', short: '朗斯', power: 145 },
    { name: '布列塔尼红黑', short: '雷恩', power: 143 }, { name: '海港海盗', short: '布雷斯', power: 141 },
    { name: '阿尔萨斯蓝白', short: '斯特拉', power: 140 }, { name: '卢瓦尔金丝雀', short: '南特', power: 138 },
    { name: '玫瑰城紫罗兰', short: '图卢兹', power: 137 }, { name: '香槟红白', short: '兰斯', power: 136 },
    { name: '南部橙蓝', short: '蒙彼利', power: 133 }, { name: '勃艮第蓝白', short: '欧塞尔', power: 131 },
    { name: '诺曼底天蓝', short: '勒阿弗', power: 130 }, { name: '安茹黑白', short: '昂热', power: 128 },
    { name: '大西洋鳕鱼', short: '洛里昂', power: 128 }, { name: '圣徒绿衫', short: '圣埃蒂', power: 126 },
    { name: '洛林紫红', short: '梅斯', power: 124 }
  ]
};

/* 定向球探挖宝 4 大区域模板（每局动态生成全新本地小妖） */
const SCOUT_REGIONS = [
  {
    id: 'south_america', name: '南美淘金', tag: '高潜刮彩', cost: 2,
    desc: '低薪超高潜天才聚集地（18–21岁），但偶有适应期或水货陷阱。',
    first: ['蒂亚戈', '恩德里', '马特乌斯', '加布里', '瓦伦丁', '卢西亚', '凯奥', '圣地亚', '佩德里', '布鲁诺'],
    last: ['桑托斯', '阿尔瓦', '里贝罗', '莫拉莱', '卡斯特', '费雷拉', '戈麦斯', '门德斯', '奥利维', '罗德里'],
    ageRange: [18, 21], abilityRange: [73, 80], potRange: [85, 94], feeRange: [14, 29], wageRange: [35, 65],
    tactics: ['传控渗透', '快速防反', '高位逼抢'],
    traits: ['盘带奇才', '南美妖星', '适应期波动', '高转售价值'],
    trapChance: 0.14, injuryChance: 0.10
  },
  {
    id: 'eredivisie', name: '荷甲练级场', tag: '技术体系', cost: 2,
    desc: '传控与高位逼抢即战力稳定（20–24岁），偶尔伴随虚高溢价。',
    first: ['尤里安', '科迪', '泰贾尼', '肯尼斯', '乔伊', '马茨', '诺阿', '昆廷', '布莱恩', '达安'],
    last: ['范德文', '德容恩', '斯豪滕', '维弗尔', '哈托', '廷贝尔', '朗格', '博斯', '布罗比', '克鲁伊'],
    ageRange: [20, 24], abilityRange: [77, 83], potRange: [84, 90], feeRange: [18, 36], wageRange: [55, 95],
    tactics: ['传控渗透', '高位逼抢', '三中卫翼卫'],
    traits: ['战术纪律强', '全能多面手', '荷甲出品', '出球稳健'],
    trapChance: 0.18, injuryChance: 0.12
  },
  {
    id: 'primeira', name: '葡超造星厂', tag: '豪门跳板', cost: 2,
    desc: '欧战历练充足、爆发上限高（19–23岁），但卖方谈判强硬。',
    first: ['若昂', '贡萨洛', '安东尼', '弗朗西', '迪奥戈', '佩德罗', '努诺', '蒂亚戈', '罗德里', '法比奥'],
    last: ['内维斯', '伊纳西', '席尔瓦', '孔塞桑', '科斯塔', '贡萨尔', '门德斯', '阿劳霍', '维埃拉', '特林康'],
    ageRange: [19, 23], abilityRange: [78, 84], potRange: [86, 93], feeRange: [24, 44], wageRange: [65, 115],
    tactics: ['快速防反', '高位逼抢', '传控渗透'],
    traits: ['欧战经验', '豪门跳板', '大场面属性', '违约金强硬'],
    trapChance: 0.12, injuryChance: 0.10
  },
  {
    id: 'championship', name: '英冠刮彩票', tag: '性价比铁人', cost: 2,
    desc: '价格低廉、对抗强悍即插即用（19–25岁），适合填补板凳深度。',
    first: ['亚当', '阿奇', '利亚姆', '摩根', '乔布', '泰勒', '杰克', '科尔', '哈维', '奥利'],
    last: ['沃顿', '格雷', '德拉普', '罗杰斯', '贝林', '迪布林', '克拉克', '帕尔默', '巴恩斯', '斯凯利'],
    ageRange: [19, 25], abilityRange: [75, 81], potRange: [82, 89], feeRange: [11, 23], wageRange: [40, 75],
    tactics: ['边路传中', '高位逼抢', '快速防反'],
    traits: ['户口本红利', '铁血跑动', '性价比神器', '对抗强悍'],
    trapChance: 0.08, injuryChance: 0.18
  }
];

const STAFF_KEYS = ['chief_scout', 'cfo', 'medical', 'youth', 'pr'];
const STAFF_META = {
  chief_scout: {
    label: '首席球探', short: '球探',
    desc: 'Lv.2 起揭露球员真实能力与主帅回扣陷阱；等级越高，定向挖宝品质与制衡报告胜率越高。'
  },
  cfo: {
    label: '财务与商业主管', short: '财务',
    desc: '提高赞助报价、卖人抬价 15% 成功率与 FFP 做账能力；Lv.2 起提前 2 回合发出 FFP 预警。'
  },
  medical: {
    label: '医疗与体能主管', short: '医疗',
    desc: 'Lv.2 起在签约体检中查出隐藏旧伤（可压价 40% 或叫停）；降低圣诞赛程与旧伤伏笔引爆率。'
  },
  youth: {
    label: '青训主管', short: '青训',
    desc: '每赛季固定产出低薪高潜青训小将，可供破格提拔进一线队或卖给豪门换取 100% 纯利。'
  },
  pr: {
    label: '媒体公关官', short: '公关',
    desc: '提升媒体放风、舆论操作、识破假抬价与查内鬼成功率；低星操作易埋下匿名泄密伏笔。'
  }
};
const STAFF_UPGRADE_COST = { 2: 8, 3: 18 };

const STAGE_META = [
  { name: '正常分工', tag: '掌权', tone: 'ok', range: '0–49', note: '总监全权负责买人、卖人、续约与制服组任免，主帅仅可提建议。' },
  { name: '媒体施压', tag: '施压', tone: 'warn', range: '50–69', note: '每回合结束老板信任 −5；主帅强行在市场标出 1 名高价「钦点目标」。' },
  { name: '权力瓜分', tag: '夺权', tone: 'danger', range: '70–89', note: '50% 现金预算被冻结给主帅；禁止挂牌出售带「主帅嫡系」标签的球员。' },
  { name: '全面夺权', tag: '架空', tone: 'dead', range: '90–100', note: '彻底丧失自主买人权；若 3 个回合内未能反扑压回 90 以下，将被边缘化辞退。' }
];

const ROUND_INFO = [
  null,
  { n: 1, code: 'T01', phase: '筹备', title: '赛季筹备与布局', blurb: '核对董事会目标与既有胸前赞助（可在财报页随时主动更换赞助），利用 2 点 AP 抢先布局。', window: null, matches: null },
  { n: 2, code: 'T02', phase: '评估', title: '主帅评估与备战', blurb: '听取现任主帅战术诉求（仅供参考不卡推进）；可提前续约、换帅或派球探挖宝。', window: null, matches: null },
  { n: 3, code: 'T03', phase: '夏窗', title: '夏窗上半段', blurb: 'FM 式买卖球员与合同谈判开放。可配合舆论施压压价、吹捧待售球员溢价套现。', window: 'summer', matches: null },
  { n: 4, code: 'T04', phase: '夏窗', title: '夏窗截止日', blurb: '压哨补强与套现最后机会。本轮结束后夏窗关闭，阵容锁定至冬窗。', window: 'summer', matches: null },
  { n: 5, code: 'T05', phase: '联赛', title: '联赛前期（1–8 轮）', blurb: '新赛季揭幕，演算前 8 轮赛果。局势动荡时将动态触发更多突发危机事件。', window: null, matches: [1, 8] },
  { n: 6, code: 'T06', phase: '联赛', title: '联赛中前期（9–15 轮）', blurb: '新援磨合见分晓。若排名跌破换帅警戒线，可启动紧急解雇或死保主帅。', window: null, matches: [9, 15] },
  { n: 7, code: 'T07', phase: '魔鬼', title: '圣诞魔鬼赛程（16–20 轮）', blurb: '伤病与旧伤伏笔高发期，考验医疗主管与板凳深度。下半程董事会汇报额度刷新。', window: null, matches: [16, 20] },
  { n: 8, code: 'T08', phase: '冬窗', title: '冬季转会窗', blurb: '仅此一轮的冬窗：高价救火、抄底半年合同目标、签下定向球探发现的新小妖。', window: 'winter', matches: null },
  { n: 9, code: 'T09', phase: '联赛', title: '下半程开局（21–26 轮）', blurb: '赞助尾款结算点；续约逼宫、更衣室风暴与前期埋下的伏笔开始发酵。', window: null, matches: [21, 26] },
  { n: 10, code: 'T10', phase: '冲刺', title: '赛季冲刺（27–32 轮）', blurb: '争冠、欧战与保级白热化。若主帅话语权失控，摊牌近在眼前。', window: null, matches: [27, 32] },
  { n: 11, code: 'T11', phase: '收官', title: '收官生死战（33–38 轮）', blurb: '最后六轮决战：打封闭、德比丑闻与终极排名一锤定音。', window: null, matches: [33, 38] },
  { n: 12, code: 'T12', phase: '审计', title: '赛季审计与结算', blurb: '董事会核对排名目标与 FFP 财报，决定留任加薪、豪门邀约或惨遭解雇。', window: null, matches: null }
];

/* 赞助分 55% 首付 + 45% T09 尾款（暴雷则尾款归零） */
const SPONSOR_TIERS = [
  {
    id: 'safe', name: '本地龙头制造 · 稳健合同', mult: 0.80, risk: 0, tone: 'ok',
    pitch: '报价扎实，55% 首付 + 45% T09 尾款零违约风险，财报干净利落。'
  },
  {
    id: 'balanced', name: '跨国科技品牌 · 均衡合同', mult: 1.05, risk: 0.16, tone: 'gold',
    pitch: '符合主流市场价，极低概率在下半程触发条款复核波折。'
  },
  {
    id: 'risky', name: '加密金融新贵 · 高价暴雷风险', mult: 1.58, risk: 0.50, tone: 'danger',
    pitch: '溢价高达 58%，但有一半概率老板跑路导致下半程尾款归零。'
  }
];

const BUYER_NAMES = ['沙特新月', '英超中游队', '意甲劲旅', '德甲新贵', '法甲欧战队', '美职联新军', '葡超造星厂', '土超豪门'];
const YOUTH_FIRST = ['阿德里安', '马特奥', '卢卡', '伊万', '诺亚', '迪亚哥', '奥斯卡', '莱昂', '朱利安', '拉斐尔', '埃利亚斯', '马库斯', '达里奥', '费利克斯', '特奥'];
const YOUTH_LAST = ['科斯塔', '席尔瓦', '莫雷诺', '诺瓦克', '费尔南', '罗西', '施密特', '杜邦', '范德梅尔', '安德森', '贝克尔', '门德斯', '伊涅斯', '兰道', '卡马乔'];

const CONTRACT_YEAR_TRAIT = '合同年';
const COACH_TRUSTEE_TRAIT = '主帅嫡系';
