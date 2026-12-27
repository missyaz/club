/* ============================================================
 * 足球总监模拟器 · NEWGEN
 * 可复现的随机新星 / 职员 / 新生代教练生成器。
 * 不替代真实数据库：真实池择优使用，随机池保证长赛季持续供给。
 * ============================================================ */
const NEWGEN = (() => {
  const POS_WEIGHTS = [
    ["门将", 8],
    ["中卫", 20],
    ["边后卫", 18],
    ["后腰", 12],
    ["中场", 16],
    ["边锋", 16],
    ["前锋", 10],
  ];
  const TAGS_BY_POSITION = {
    门将: ["传控渗透", "高位逼抢", "快速防反", "边路传中"],
    中卫: ["高位逼抢", "传控渗透", "快速防反", "三中卫翼卫", "边路传中"],
    边后卫: ["高位逼抢", "快速防反", "传控渗透", "三中卫翼卫", "边路传中"],
    后腰: ["传控渗透", "高位逼抢", "快速防反", "三中卫翼卫"],
    中场: ["传控渗透", "高位逼抢", "快速防反", "边路传中"],
    边锋: ["高位逼抢", "快速防反", "传控渗透", "边路传中"],
    前锋: ["快速防反", "传控渗透", "高位逼抢", "边路传中", "三中卫翼卫"],
  };
  const TECH_TRAITS_BY_POSITION = {
    门将: ["长传调度", "稳健处理"],
    中卫: ["果断放铲", "长传调度", "领袖"],
    边后卫: ["积极前插", "右路突击", "左路突击"],
    后腰: ["中场节拍器", "果断放铲", "长传调度"],
    中场: ["直塞好手", "远射威胁", "长传调度", "回撤接应"],
    边锋: ["盘带推进", "左路突击", "右路突击", "人球分过", "中路突破"],
    前锋: ["反越位", "无球穿插", "远射威胁"],
  };
  const NAMES = {
    south_america: {
      first: [
        "蒂亚戈",
        "马特乌斯",
        "卢卡斯",
        "加布里埃尔",
        "拉斐尔",
        "圣地亚哥",
        "马蒂亚斯",
        "华金",
        "劳塔罗",
        "恩佐",
        "瓦朗坦",
        "埃米利亚诺",
        "迭戈",
        "托马斯",
        "布鲁诺",
        "伊阿戈",
        "达里奥",
        "阿方索",
        "佩德罗",
        "努诺",
        "莱昂纳多",
        "罗德里戈",
        "维森特",
        "埃斯特万",
        "尼古拉斯",
        "费利佩",
        "安德烈斯",
        "毛里西奥",
        "胡利安",
        "阿古斯丁",
      ],
      last: [
        "席尔瓦",
        "桑托斯",
        "奥利维拉",
        "索萨",
        "利马",
        "佩雷拉",
        "科斯塔",
        "费雷拉",
        "罗德里格斯",
        "阿尔梅达",
        "卡瓦略",
        "阿劳霍",
        "里贝罗",
        "戈梅斯",
        "马丁斯",
        "罗查",
        "巴博萨",
        "特谢拉",
        "卡多索",
        "迪亚斯",
        "卡斯特罗",
        "坎波斯",
        "蒙泰罗",
        "门德斯",
        "弗雷塔斯",
        "莫拉",
        "努内斯",
        "巴蒂斯塔",
        "丰塞卡",
        "皮雷斯",
        "法里亚斯",
        "马塞多",
        "洛佩斯",
        "塔瓦雷斯",
        "吉马良斯",
        "巴雷托",
        "西凯拉",
        "维亚纳",
        "梅迪纳",
        "罗哈斯",
        "索萨",
        "莫利纳",
        "卡夫雷拉",
        "埃雷拉",
        "科尔德罗",
        "萨尔加多",
        "比达尔",
        "阿科斯塔",
        "杜阿尔特",
        "诺盖拉",
      ],
    },
    eredivisie: {
      first: [
        "布拉姆",
        "卡斯",
        "丹",
        "迪克",
        "芬恩",
        "盖斯",
        "乌戈",
        "耶勒",
        "延斯",
        "杰西",
        "约普",
        "约里斯",
        "科恩",
        "拉尔斯",
        "吕克",
        "马尔滕",
        "梅斯",
        "米兰",
        "尼克",
        "尼尔斯",
        "诺亚",
        "佩派恩",
        "鲁本",
        "桑德",
        "塞姆",
        "舍尔德",
        "斯泰恩",
        "特恩",
        "泰斯",
        "蒂姆",
        "韦塞尔",
        "威廉",
      ],
      last: [
        "巴克",
        "贝格",
        "布劳威尔",
        "德波尔",
        "德布鲁因",
        "德格拉夫",
        "德格罗特",
        "德哈恩",
        "德容",
        "德维特",
        "德克尔",
        "戴克斯特拉",
        "东凯尔",
        "埃弗斯",
        "法贝尔",
        "弗兰克",
        "胡克斯特拉",
        "雅各布斯",
        "扬森",
        "科斯特",
        "凯珀斯",
        "兰",
        "马斯",
        "梅耶尔",
        "莫尔",
        "穆尔德",
        "奈霍夫",
        "奥斯特尔胡伊斯",
        "佩特斯",
        "普林斯",
        "里特韦尔德",
        "桑德斯",
        "申克",
        "斯豪滕",
        "斯密特",
        "斯密茨",
        "斯滕贝尔根",
        "泰森",
        "范贝克",
        "范达姆",
        "范莱文",
        "范隆",
        "范赖恩",
        "范夫利特",
        "维尔梅尔",
        "维瑟",
        "沃斯",
        "维莱姆斯",
        "沃尔特斯",
      ],
    },
    primeira: {
      first: [
        "阿方索",
        "阿尔瓦罗",
        "安德烈",
        "安东尼奥",
        "本托",
        "贝尔纳多",
        "达里奥",
        "迪奥戈",
        "杜阿尔特",
        "爱德华多",
        "菲利佩",
        "弗朗西斯科",
        "弗雷德里科",
        "贡萨洛",
        "吉列尔梅",
        "古斯塔沃",
        "恩里克",
        "乌戈",
        "伊沃",
        "若昂",
        "何塞",
        "莱昂纳多",
        "洛伦索",
        "路易斯",
        "曼努埃尔",
        "马塞洛",
        "马蒂姆",
        "马特乌斯",
        "米格尔",
        "努诺",
        "保罗",
        "佩德罗",
        "拉斐尔",
        "罗德里戈",
        "鲁本",
        "萨尔瓦多",
        "圣地亚哥",
        "西芒",
        "特奥多罗",
        "蒂亚戈",
        "托马斯",
        "瓦斯科",
        "维森特",
      ],
      last: [
        "阿布雷乌",
        "阿泽维多",
        "巴罗斯",
        "巴斯托斯",
        "巴蒂斯塔",
        "博尔热斯",
        "布兰科",
        "布里托",
        "坎波斯",
        "卡多索",
        "卡瓦略",
        "卡斯特罗",
        "科埃略",
        "科雷亚",
        "科斯塔",
        "库尼亚",
        "迪亚斯",
        "多明格斯",
        "杜阿尔特",
        "埃斯特韦斯",
        "法里亚",
        "费尔南德斯",
        "费雷拉",
        "菲格雷多",
        "丰塞卡",
        "弗雷塔斯",
        "戈梅斯",
        "贡萨尔维斯",
        "热赖罗",
        "恩里克斯",
        "莱阿尔",
        "莱特",
        "利马",
        "洛佩斯",
        "洛伦索",
        "马塞多",
        "马查多",
        "马亚",
        "马克斯",
        "马丁斯",
        "马托斯",
        "梅洛",
        "门德斯",
        "米兰达",
        "蒙泰罗",
        "莫雷拉",
        "莫塔",
        "莫拉",
        "纳西门托",
        "内维斯",
        "诺盖拉",
        "努内斯",
        "奥利维拉",
        "帕切科",
        "派瓦",
        "帕雷德斯",
        "佩雷拉",
        "平托",
        "皮雷斯",
        "凯罗斯",
        "拉莫斯",
        "雷斯",
        "里贝罗",
        "罗查",
        "罗德里格斯",
        "罗萨",
        "萨尔加多",
        "桑托斯",
        "塞凯拉",
        "塞拉",
        "席尔瓦",
        "西蒙斯",
        "索萨",
        "塔瓦雷斯",
        "特谢拉",
        "托雷斯",
        "瓦伦特",
        "巴雷拉",
        "瓦兹",
        "瓦伊加",
        "文图拉",
        "维埃拉",
      ],
    },
    championship: {
      first: [
        "阿尔菲",
        "阿尔奇",
        "卡勒姆",
        "查理",
        "伊桑",
        "芬利",
        "弗雷迪",
        "乔治",
        "艾萨克",
        "杰米",
        "刘易斯",
        "卢伊",
        "马克斯",
        "奥利弗",
        "奥斯卡",
        "里斯",
        "罗里",
        "萨缪尔",
        "托比",
        "汤米",
        "威尔",
        "扎克",
        "凯莱布",
        "迪伦",
        "埃利奥特",
        "菲利克斯",
        "乌戈",
        "基亚恩",
        "米莱斯",
        "奥利",
        "斯宾塞",
        "泰勒",
        "韦斯利",
      ],
      last: [
        "阿什比",
        "巴克斯特尔",
        "贝内特",
        "布莱克伍德",
        "布拉德肖",
        "卡尔德韦尔",
        "钱伯斯",
        "克利夫福德",
        "达尔顿",
        "道森",
        "法伊尔班克斯",
        "弗莱彻",
        "加洛怀",
        "哈尔特利",
        "霍尔顿",
        "肯德里克",
        "金斯利",
        "拉特汉姆",
        "马多克斯",
        "梅里克",
        "纳什",
        "奥克利",
        "帕克",
        "普伦蒂塞",
        "拉德克利费",
        "雷德费尔恩",
        "桑德斯",
        "索耶尔",
        "舍里丹",
        "辛克莱尔",
        "桑顿",
        "塔克",
        "温德尔伍德",
        "范塞",
        "瓦德",
        "惠特克",
        "威特莫雷",
        "温斯洛夫",
        "沃德罗夫",
        "耶茨",
        "阿什顿",
        "科里甘",
        "德拉佩尔",
      ],
    },
    england: {
      first: [
        "阿尔菲",
        "阿尔奇",
        "卡勒姆",
        "查理",
        "伊桑",
        "芬利",
        "弗雷迪",
        "乔治",
        "艾萨克",
        "杰米",
        "刘易斯",
        "卢伊",
        "马克斯",
        "奥利弗",
        "奥斯卡",
        "里斯",
        "罗里",
        "萨缪尔",
        "托比",
        "汤米",
        "威尔",
        "扎克",
        "凯莱布",
        "迪伦",
        "埃利奥特",
        "乌戈",
        "基亚恩",
        "米莱斯",
        "奥利",
        "斯宾塞",
        "泰勒",
        "韦斯利",
      ],
      last: [
        "阿什比",
        "巴克斯特尔",
        "贝内特",
        "布莱克伍德",
        "布拉德肖",
        "卡尔德韦尔",
        "钱伯斯",
        "克利夫福德",
        "达尔顿",
        "道森",
        "法伊尔班克斯",
        "弗莱彻",
        "加洛怀",
        "哈尔特利",
        "霍尔顿",
        "肯德里克",
        "金斯利",
        "拉特汉姆",
        "马多克斯",
        "梅里克",
        "纳什",
        "奥克利",
        "帕克",
        "普伦蒂塞",
        "拉德克利费",
        "雷德费尔恩",
        "索耶尔",
        "舍里丹",
        "辛克莱尔",
        "桑顿",
        "塔克",
        "温德尔伍德",
        "范塞",
        "瓦德",
        "惠特克",
        "威特莫雷",
        "温斯洛夫",
        "沃德罗夫",
        "耶茨",
        "阿什顿",
        "科里甘",
        "德拉佩尔",
      ],
    },
    spain: {
      first: [
        "阿德里安",
        "艾托尔",
        "安德烈斯",
        "安赫尔",
        "卡洛斯",
        "达里奥",
        "迭戈",
        "爱德华多",
        "恩里克",
        "法比奥",
        "贡萨洛",
        "乌戈",
        "伊克尔",
        "伊万",
        "哈维尔",
        "华金",
        "豪尔赫",
        "卢卡斯",
        "马科斯",
        "马丁",
        "马特奥",
        "尼古拉斯",
        "奥斯卡",
        "巴勃罗",
        "劳尔",
        "鲁本",
        "塞尔希奥",
        "托马斯",
        "乌奈",
        "维克托",
      ],
      last: [
        "阿科斯塔",
        "阿吉拉尔",
        "阿拉尔孔",
        "阿隆索",
        "阿兰达",
        "阿里亚斯",
        "贝尼特斯",
        "贝尔穆德斯",
        "卡夫雷拉",
        "坎波斯",
        "卡尔多纳",
        "卡拉斯科",
        "卡斯蒂略",
        "库斯塔",
        "德尔加多",
        "多明格斯",
        "杜阿尔特",
        "埃斯特万",
        "富恩特斯",
        "加利亚多",
        "加里多",
        "格雷罗",
        "埃雷拉",
        "伊格莱西亚斯",
        "拉拉",
        "莱昂",
        "洛萨诺",
        "马林",
        "梅迪纳",
        "梅纳",
        "莫利纳",
        "蒙特罗",
        "莫拉",
        "纳瓦罗",
        "努涅斯",
        "奥乔亚",
        "奥尔特加",
        "帕尔多",
        "帕拉",
        "皮内达",
        "金塔纳",
        "拉米雷斯",
        "里瓦斯",
        "罗夫莱斯",
        "罗哈斯",
        "鲁维奥",
        "萨拉斯",
        "萨尔加多",
        "桑斯",
        "索萨",
        "塔皮亚",
        "托雷斯",
        "巴尔德斯",
        "维加",
        "维拉",
        "比达尔",
        "比利亚尔瓦",
        "萨莫拉",
      ],
    },
    italy: {
      first: [
        "阿莱西奥",
        "安德烈亚",
        "卡洛",
        "达维德",
        "埃利亚",
        "恩里科",
        "法比奥",
        "费德里科",
        "菲利波",
        "弗朗切斯科",
        "加布里埃莱",
        "贾科莫",
        "詹卢卡",
        "朱利奥",
        "莱昂纳多",
        "洛伦佐",
        "卢卡",
        "马尔科",
        "马特奥",
        "米凯莱",
        "尼科洛",
        "保罗",
        "彼得罗",
        "里卡多",
        "罗伯托",
        "萨穆埃莱",
        "西蒙尼",
        "斯特凡诺",
        "托马索",
        "文森佐",
        "维托里奥",
      ],
      last: [
        "阿马托",
        "巴尔比里",
        "巴西莱",
        "贝利尼",
        "贝内德蒂",
        "贝尔纳尔迪",
        "比亚恩科",
        "卡尔博内",
        "卡鲁索",
        "卡塔内奥",
        "凯萨里",
        "科隆博",
        "孔蒂",
        "科波拉",
        "科尔西",
        "丹杰洛",
        "德安杰利斯",
        "德卢卡",
        "德桑蒂斯",
        "多纳蒂",
        "埃斯波西托",
        "法布里",
        "法里纳",
        "费拉拉",
        "费拉里",
        "费里",
        "菲奥雷",
        "丰塔纳",
        "加利",
        "加洛",
        "詹蒂莱",
        "焦尔达诺",
        "格拉西",
        "格雷科",
        "格拉",
        "莱昂内",
        "洛卡特利",
        "隆巴尔迪",
        "隆戈",
        "卢卡尼",
        "曼奇尼",
        "马尔凯蒂",
        "马里诺",
        "马蒂尼",
        "马丁内利",
        "马察",
        "梅西纳",
        "米拉尼",
        "蒙蒂",
        "莫雷蒂",
        "内里",
        "奥兰多",
        "帕凯",
        "帕尔米里",
        "帕里西",
        "佩莱格里尼",
        "皮拉斯",
        "皮萨诺",
        "里佐",
        "罗马诺",
        "罗西",
        "鲁索",
        "萨拉",
        "萨纳",
        "萨托里",
        "塞拉",
        "西尔韦斯特里",
        "索伦蒂诺",
        "泰斯塔",
        "瓦伦蒂尼",
        "维塔莱",
        "沃尔佩",
      ],
    },
    germany: {
      first: [
        "安东",
        "阿内",
        "贝内迪克特",
        "本",
        "大卫",
        "埃利亚斯",
        "埃米尔",
        "菲利克斯",
        "芬恩",
        "弗洛里安",
        "弗朗茨",
        "哈内斯",
        "海因里希",
        "雅各布",
        "扬",
        "约纳斯",
        "胡利安",
        "扬尼克",
        "卡尔",
        "基利安",
        "莱昂",
        "莱纳尔德",
        "卢卡斯",
        "马尔特",
        "马尔科",
        "马库斯",
        "马特希斯",
        "马克西米利安",
        "尼科",
        "尼克拉斯",
        "诺亚",
        "奥莱",
        "保罗",
        "菲利普",
        "拉斐尔",
        "西蒙",
        "斯特凡",
        "特奥",
        "蒂姆",
        "托比亚斯",
        "文森特",
        "维克托",
      ],
      last: [
        "阿亨巴赫",
        "阿尔布雷希特",
        "阿诺德",
        "巴赫曼",
        "鲍尔",
        "博姆加尔特内尔",
        "贝克尔",
        "贝格尔",
        "贝格曼",
        "宾德尔",
        "博赫姆",
        "布兰特",
        "布劳恩",
        "布林克曼",
        "布鲁内尔",
        "布尔克哈尔德特",
        "迪特里希",
        "恩格尔",
        "埃普",
        "法尔克",
        "菲德莱尔",
        "菲舍尔",
        "弗莱舍尔",
        "弗兰克",
        "富克斯",
        "加尔特内尔",
        "京特",
        "哈斯",
        "哈恩",
        "哈特曼",
        "海嫩",
        "赫莱尔",
        "赫尔曼",
        "希尔贝尔特",
        "霍夫曼",
        "霍夫曼",
        "霍尔恩",
        "胡贝尔",
        "耶格尔",
        "凯泽",
        "凯勒",
        "凯尔恩",
        "基尔赫内尔",
        "克莱因",
        "科赫",
        "克勒",
        "柯尼希",
        "克劳泽",
        "克雷梅尔",
        "克吕格尔",
        "库恩",
        "朗",
        "朗格",
        "莱曼",
        "洛伦茨",
        "路德维希",
        "迈尔",
        "梅尔滕斯",
        "迈尔",
        "穆勒",
        "诺伊曼",
        "奥贝尔迈尔",
        "奥托",
        "波尔",
        "罗",
        "罗伊特尔",
        "里希特",
        "里德尔",
        "里特",
        "索埃尔",
        "舍费尔",
        "辛德莱尔",
        "施密特",
        "施密特",
        "施耐德",
        "朔尔茨",
        "施罗德",
        "施瓦茨",
        "赛德尔",
        "赛弗特",
        "索默",
        "施泰因",
        "什托尔茨",
        "斯特罗斯",
        "福格尔",
        "福格特",
        "瓦格纳",
        "沃尔特",
        "韦伯",
        "费格内尔",
        "魏斯",
        "芬德莱尔",
        "维尔纳",
        "菲塞",
        "温克勒",
        "温特",
        "沃尔夫",
        "沃尔夫",
        "齐格勒",
      ],
    },
    france: {
      first: [
        "阿德里安",
        "阿尔班",
        "阿莱克西斯",
        "阿莫里",
        "阿图尔",
        "阿克塞尔",
        "巴蒂斯特",
        "巴斯蒂安",
        "本杰明",
        "塞德里克",
        "查尔斯",
        "克莱芒",
        "科朗坦",
        "达米安",
        "多里亚恩",
        "恩佐",
        "埃米尔",
        "艾蒂安",
        "法比安",
        "弗洛朗",
        "加埃尔",
        "戈蒂尔",
        "乌戈",
        "伊兰",
        "杰里米",
        "朱利安",
        "莱奥",
        "洛伊克",
        "路易",
        "卢卡斯",
        "梅尔",
        "马克",
        "马蒂",
        "马克西姆",
        "迈赫迪",
        "米洛",
        "内森",
        "内",
        "奥利维耶",
        "昆坦",
        "拉斐尔",
        "雷米",
        "罗曼",
        "萨萨",
        "萨缪尔",
        "塞巴斯蒂安",
        "西蒙",
        "特奥",
        "托马斯",
        "瓦朗坦",
        "维克托",
        "扬",
        "扬尼克",
      ],
      last: [
        "阿诺",
        "奥布里",
        "巴尔博",
        "巴尔丁",
        "巴雷",
        "巴尔特",
        "博德里",
        "贝奥蒙",
        "贝兰泽尔",
        "贝纳尔",
        "贝尔廷",
        "贝特朗",
        "贝松",
        "布隆多",
        "博内",
        "布塞尔",
        "布德",
        "布兰泽尔",
        "布尔泽瓦",
        "布尔东",
        "布廷",
        "布拉萨尔",
        "布雷顿",
        "布鲁内",
        "卡龙",
        "卡尔彭蒂尔",
        "萨尔博诺",
        "萨尔蒂尔",
        "舍瓦利耶",
        "科林",
        "科尔迪尔",
        "科特",
        "库隆",
        "库尔廷",
        "库图里尔",
        "杜弗尔",
        "杜蒙",
        "杜邦",
        "杜瓦尔",
        "富尔",
        "费兰",
        "方丹",
        "富尼耶",
        "弗朗索瓦",
        "加尼奥恩",
        "盖拉尔",
        "加尔尼尔",
        "杰拉德",
        "泽尔迈恩",
        "吉拉尔",
        "戈达尔",
        "戈塞林",
        "古莱",
        "格雷瓜尔",
        "古林",
        "古伊洛",
        "哈迪",
        "埃贝尔",
        "乌贝尔",
        "佐利",
        "祖贝尔",
        "拉克尔瓦",
        "兰伯特",
        "兰德里",
        "拉波尔特",
        "洛朗",
        "莱布兰克",
        "莱克莱尔克",
        "勒费夫尔",
        "勒格朗",
        "勒迈尔",
        "勒穆瓦纳",
        "勒鲁瓦",
        "莱韦凯",
        "洛姆巴尔",
        "迈拉尔",
        "马尚",
        "马松",
        "马蒂厄",
        "梅西耶",
        "米歇尔",
        "莫兰",
        "穆林",
        "诺埃尔",
        "佩兰",
        "佩蒂特",
        "皮松",
        "皮埃尔",
        "普瓦松",
        "雷纳尔",
        "赖诺",
        "里维雷",
        "罗杰",
        "卢梭",
        "罗伊",
        "鲁",
        "罗耶尔",
        "特西尔",
        "图赛恩",
        "瓦伊兰",
        "文森特",
      ],
    },
    china: {
      first: [
        "王",
        "李",
        "张",
        "刘",
        "陈",
        "杨",
        "黄",
        "赵",
        "周",
        "吴",
        "徐",
        "孙",
        "朱",
        "马",
        "胡",
        "郭",
        "林",
        "何",
        "高",
        "罗",
      ],
      last: [
        "子涵",
        "浩宇",
        "宇轩",
        "俊杰",
        "明哲",
        "博文",
        "天佑",
        "志远",
        "泽宇",
        "晨阳",
        "思远",
        "嘉豪",
        "一帆",
        "文轩",
        "瑞霖",
        "骏驰",
        "昊然",
        "启航",
        "景行",
        "峻熙",
      ],
    },
  };
  const CLUB_POOL = {
    eng_man_red: "england",
    eng_south_gulls: "england",
    esp_mad_white: "spain",
    ita_mil_inter: "italy",
    ger_dor_yellow: "germany",
    fra_par_crown: "france",
  };
  const LEAGUE_POOL = {
    英超: "england",
    英冠: "england",
    西甲: "spain",
    西乙: "spain",
    意甲: "italy",
    意乙: "italy",
    德甲: "germany",
    德乙: "germany",
    法甲: "france",
    法乙: "france",
    葡超: "primeira",
    葡甲: "primeira",
    荷甲: "eredivisie",
    荷乙: "eredivisie",
    中超: "china",
    中甲: "china",
  };
  function poolKeyForClub(s) {
    if (s && CLUB_POOL[s.clubId]) return CLUB_POOL[s.clubId];
    const lg =
      (s && s.league) ||
      (s && typeof CLUB_BY_ID !== "undefined" && CLUB_BY_ID[s.clubId]
        ? CLUB_BY_ID[s.clubId].league
        : "");
    return LEAGUE_POOL[lg] || "england";
  }
  const REGION_POOL = {
    south_america: "south_america",
    eredivisie: "eredivisie",
    primeira: "primeira",
    championship: "championship",
  };
  const REGION_CLUB = {
    south_america: "南美青训网络",
    eredivisie: "荷甲青训学院",
    primeira: "葡超青训学院",
    championship: "英冠青训学院",
  };
  const STAFF_TRAITS = {
    chief_scout: ["识才", "鉴潜"],
    cfo: ["谈判", "管理"],
    medical: ["理疗", "运动科学"],
    youth: ["育才", "鉴潜"],
    pr: ["激励", "管理"],
  };
  const STAFF_FLAVOR = {
    chief_scout: "常年在青训边缘市场寻宝的数据派球探，眼光独到。",
    cfo: "商业开发与财务纪律并重的新生代经营主管。",
    medical: "运动科学背景的康复专家，重视负荷管理与伤病预防。",
    youth: "长期深耕青训梯队的培养型主管，善于发掘高潜新人。",
    pr: "熟悉社媒节奏的公关操盘手，擅长与媒体建立长期互信。",
  };
  const COACH_HINTS = [
    "学院派少帅，重视控球与空间组织，愿意给年轻人机会。",
    "从青训体系成长起来的新生代教头，训练细致、沟通直接。",
    "擅长临场调整的少壮派教练，战术理念紧跟潮流。",
    "作风务实的新生代主帅，强调整体纪律与高强度跑动。",
  ];

  let realNameSet = null;
  function hashString(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function rngFor(s, tag) {
    return mulberry32(
      hashString(String(s.newgenSeed) + "|" + tag + "|" + s.newgenSeq),
    );
  }
  function round1(v) {
    return Math.round(v * 10) / 10;
  }
  function clampInt(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }
  function randInt(r, lo, hi) {
    return lo + Math.floor(r() * (hi - lo + 1));
  }
  function pick(r, arr) {
    return arr[Math.floor(r() * arr.length)];
  }
  function pickWeighted(r, list) {
    const total = list.reduce((a, x) => a + x[1], 0);
    let roll = r() * total;
    for (const x of list) {
      roll -= x[1];
      if (roll < 0) return x[0];
    }
    return list[list.length - 1][0];
  }
  function shuffle(r, arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  function buildRealNames() {
    if (realNameSet) return realNameSet;
    const set = new Set();
    const add = (p) => {
      if (p && p.name) set.add(p.name);
    };
    if (typeof CLUBS_DB !== "undefined" && CLUBS_DB) {
      for (const c of CLUBS_DB.clubs || []) {
        (c.core_squad || []).forEach(add);
        (c.youth_candidates || []).forEach(add);
        Object.values(c.staff || {}).forEach(add);
        if (c.current_coach) add(c.current_coach);
      }
      for (const pool of Object.values(
        CLUBS_DB.prospect_pool as Record<string, { name: string }[]>,
      ))
        (pool || []).forEach(add);
      (CLUBS_DB.transfer_market_pool || []).forEach(add);
      (CLUBS_DB.veteran_free_agents || []).forEach(add);
      (CLUBS_DB.free_agent_coaches || []).forEach(add);
    }
    realNameSet = set;
    return set;
  }
  function makeName(s, r, poolKey) {
    const pool = NAMES[poolKey] || NAMES.england;
    const real = buildRealNames();
    const used = s.newgenNames || (s.newgenNames = []);
    const mids = "阿巴卡达埃弗加哈伊若凯路马尼奥帕库罗萨托乌维威亚扎";
    let name = "";
    for (let tries = 0; tries < 40; tries++) {
      const first = pick(r, pool.first),
        last = pick(r, pool.last);
      name =
        poolKey === "china"
          ? first + last
          : tries < 12
            ? first + "·" + last
            : first + "·" + mids[tries % mids.length] + "·" + last;
      if (!used.includes(name) && !real.has(name)) break;
    }
    if (used.includes(name)) name += "二世";
    used.push(name);
    return name;
  }
  function potentialBand(s, r, actual, level) {
    const spread = level >= 3 ? 3 : level === 2 ? 7 : 11;
    const lo = clampInt(
      actual - randInt(r, Math.max(1, spread - 3), spread),
      1,
      99,
    );
    const hi = clampInt(
      actual + randInt(r, Math.max(1, spread - 2), spread),
      lo,
      99,
    );
    return { lo: lo, hi: hi };
  }
  function marketValue(age, ability, potential) {
    const ab = Number(ability) || 0;
    const pot = Math.max(ab, Number(potential) || ab);
    const abVal =
      Math.pow(Math.max(0, ab - 60), 1.75) * 0.23 +
      Math.max(0.2, Math.min(4, (ab - 48) * 0.22));
    const gap = Math.max(0, pot - ab);
    const gapFactor = Math.min(1, gap / 18);
    let potVal = 0;
    if (pot > 70 && gap > 0) {
      if (pot <= 80) {
        potVal = Math.pow(pot - 70, 1.35) * 0.08 * gapFactor;
      } else if (pot <= 88) {
        potVal =
          (Math.pow(10, 1.35) * 0.08 + Math.pow(pot - 80, 1.55) * 0.36) *
          gapFactor;
      } else {
        potVal =
          (Math.pow(10, 1.35) * 0.08 +
            Math.pow(8, 1.55) * 0.36 +
            Math.pow(pot - 88, 1.45) * 1.15) *
          gapFactor;
      }
    }
    let v = abVal + potVal;
    if (age <= 21) {
      const youngBoost = Math.max(
        Math.max(0, Math.min(1, (pot - 80) / 10)),
        Math.max(0, Math.min(1, (ab - 66) / 8)),
      );
      v *= 1 + 0.25 * youngBoost;
    } else if (age >= 31) v *= 0.55;
    else if (age >= 29) v *= 0.8;
    return round1(Math.max(0.3, v));
  }
  function roleFor(age, ability, potential) {
    if (age <= 21 && potential >= 82) return "未来之星";
    if (ability >= 80) return "绝对核心";
    if (ability >= 73) return "常规主力";
    if (ability >= 64) return "轮换奇兵";
    return "未来之星";
  }
  function rollTier(r, kind, s) {
    const band = talentBand(r, kind === "youth" ? facilityWeight(s) : 1);
    return { pa: band, ca: kind === "youth" ? [46, 63] : [50, 70] };
  }
  const SECONDARY_POS_MAP: Record<string, string[]> = {
    门将: [],
    中卫: ["边后卫", "后腰"],
    边后卫: ["中卫", "边锋", "后腰"],
    后腰: ["中场", "中卫", "边后卫"],
    中场: ["后腰", "边锋", "前锋"],
    边锋: ["中场", "前锋", "边后卫"],
    前锋: ["边锋", "中场"],
  };
  function makeSecondaryProf(s, id: string, position: string) {
    const opts = SECONDARY_POS_MAP[position] || [];
    if (!opts.length) return undefined;
    const rp = rngFor(s, "pos|" + id);
    const roll = rp();
    const count = roll < 0.32 ? 0 : roll < 0.76 ? 1 : Math.min(2, opts.length);
    if (!count) return undefined;
    const picked = shuffle(rp, opts).slice(0, count);
    const map: Record<string, number> = {};
    for (const sec of picked) {
      const t = rp();
      map[sec] =
        t < 0.12
          ? randInt(rp, 18, 19)
          : t < 0.45
            ? randInt(rp, 15, 17)
            : t < 0.82
              ? randInt(rp, 12, 14)
              : randInt(rp, 10, 11);
    }
    return map;
  }
  function makePlayer(
    s,
    kind: "youth" | "scout",
    regionId?: string,
  ): GeneratedPlayer {
    s.newgenSeq = (s.newgenSeq || 0) + 1;
    const id = "ng_p_" + s.newgenSeq;
    const r = rngFor(s, "player|" + id);
    const position = pickWeighted(r, POS_WEIGHTS);
    const tier = rollTier(r, kind, s);
    const potential = randInt(r, tier.pa[0], tier.pa[1]);
    const ability = Math.min(potential, randInt(r, tier.ca[0], tier.ca[1]));
    const age = kind === "youth" ? randInt(r, 15, 18) : randInt(r, 18, 23);
    const poolKey =
      kind === "youth"
        ? poolKeyForClub(s)
        : REGION_POOL[regionId] || "south_america";
    const name = makeName(s, r, poolKey);
    const allowed = TAGS_BY_POSITION[position];
    const tags = shuffle(r, allowed).slice(0, r() < 0.55 ? 2 : 3);
    if (
      s.coach &&
      allowed.includes(s.coach.tactic) &&
      r() < 0.55 &&
      !tags.includes(s.coach.tactic)
    )
      tags[tags.length - 1] = s.coach.tactic;
    const staffLevel =
      kind === "youth"
        ? (s.staff.youth && s.staff.youth.level) || 1
        : (s.staff.chief_scout && s.staff.chief_scout.level) || 1;
    const potentialRange = potentialBand(s, r, potential, staffLevel);
    // 公开可见的工资、角色、标签与身价只使用评估区间中值；隐藏的真实潜力仅用于成长。
    const visiblePotential = (potentialRange.lo + potentialRange.hi) / 2;
    const traits = [];
    if (visiblePotential >= 82 && age <= 21) traits.push("潜力新星");
    if (r() < 0.1) traits.push("易闹情绪");
    if (r() < 0.12) traits.push("领袖");
    let hiddenInjury = false;
    if (r() < 0.07) {
      traits.push("伤病隐患");
      hiddenInjury = true;
    }
    if (r() < 0.72) {
      const t = pick(r, TECH_TRAITS_BY_POSITION[position]);
      if (!traits.includes(t)) traits.push(t);
    }
    let wage;
    if (kind === "youth")
      wage = clampInt(
        round1(
          4 +
            Math.max(0, visiblePotential - 60) * 0.28 +
            Math.max(0, ability - 50) * 0.12 +
            r() * 4,
        ),
        4,
        30,
      );
    else
      wage = Math.min(
        180,
        Math.max(
          6,
          round1(
            7 +
              Math.max(0, ability - 55) * 0.65 +
              Math.max(0, visiblePotential - ability) * 0.35 +
              Math.max(0, age - 18) * 2.2 +
              r() * 8,
          ),
        ),
      );
    const posProf = makeSecondaryProf(s, id, position);
    return {
      player_id: id,
      source_uid: id,
      sourceId: id,
      source_club_name:
        kind === "youth" ? "本队青训学院" : REGION_CLUB[regionId] || "青训网络",
      name: name,
      position: position,
      ...(posProf ? { pos_prof: posProf } : {}),
      age: age,
      ability: ability,
      potential: potential,
      market_value_m: marketValue(age, ability, visiblePotential),
      wage_k: wage,
      contract_years: kind === "youth" ? 1 : randInt(r, 2, 4),
      role_promise: roleFor(age, ability, visiblePotential),
      tactic_tags: tags,
      traits: traits,
      hiddenInjury: hiddenInjury,
      hidden_injury_risk: hiddenInjury,
      injuryRevealed: false,
      injuredRounds: 0,
      potential_range: potentialRange,
      is_newgen: true,
    };
  }
  function makeYouthProspect(s) {
    const p = makePlayer(s, "youth");
    p.origin = "youth";
    p.signedSeason = s.season || 1;
    p.isProspect = true;
    p.contract_years = 1;
    p.role_promise = "未来之星";
    if (!p.traits.includes("自家青训"))
      p.traits = ["自家青训", "青训新星"].concat(p.traits);
    p.sellOnPercent = 0;
    p.releaseClause = false;
    p.bonusClause = false;
    p.bonusAmount = 0;
    return p;
  }
  function makeScoutProspect(s, regionId) {
    return makePlayer(s, "scout", regionId);
  }
  function makeStaffMarket(s) {
    const list = [];
    const roles =
      typeof STAFF_KEYS !== "undefined" ? STAFF_KEYS : Object.keys(STAFF_META);
    const currentUids = new Set(
      Object.values((s && s.staff) || {})
        .map((m: any) => (m && m.source_uid != null ? String(m.source_uid) : ""))
        .filter(Boolean),
    );
    const prevMarketIds = new Set(
      (Array.isArray(s && s.staffMarket) ? s.staffMarket : [])
        .map((m: any) => (m && m.id != null ? String(m.id) : ""))
        .filter(Boolean),
    );
    const realStaffPool =
      typeof CLUBS_DB !== "undefined" && CLUBS_DB && CLUBS_DB.staff_pool
        ? CLUBS_DB.staff_pool
        : {};
    for (const role of roles) {
      // 每个岗位优先从真实职员池抽取 1 位未在职且非上季出现的人选，再补随机新生代至 2 位。
      const baseCands = (realStaffPool[role] || []).filter(
        (c) => !currentUids.has(String(c.source_uid)),
      );
      const freshCands = baseCands.filter((c) => !prevMarketIds.has(String(c.id)));
      const realCands = freshCands.length ? freshCands : baseCands;
      let need = 2;
      if (realCands.length) {
        s.newgenSeq = (s.newgenSeq || 0) + 1;
        const rReal = rngFor(s, "staff-real|" + role + "|" + s.season);
        const picked = realCands[Math.floor(rReal() * realCands.length)];
        list.push({ ...picked });
        need -= 1;
      }
      for (let k = 0; k < need; k++) {
        s.newgenSeq = (s.newgenSeq || 0) + 1;
        const id = "ng_s_" + s.newgenSeq;
        const r = rngFor(s, "staff|" + id);
        const x = r();
        const level = x < 0.28 ? 1 : x < 0.78 ? 2 : 3;
        const lo = level === 3 ? 15 : level === 2 ? 10 : 6;
        const hi = level === 3 ? 19 : level === 2 ? 15 : 11;
        const labels = STAFF_TRAITS[role] || ["能力", "经验"];
        const trait = `${labels[0]} ${round1(lo + r() * (hi - lo))} · ${labels[1]} ${round1(lo + r() * (hi - lo))}`;
        const fee =
          level === 3
            ? round1(14 + r() * 14)
            : level === 2
              ? round1(6 + r() * 6)
              : round1(2 + r() * 2.5);
        list.push({
          id: id,
          source_uid: id,
          role: role,
          name: makeName(s, r, poolKeyForClub(s)),
          level: level,
          trait: trait,
          signing_fee_m: fee,
          flavor: STAFF_FLAVOR[role] || "履历扎实的制服组候选人。",
          is_newgen: true,
        });
      }
    }
    return list;
  }
  function makeCoachMarket(s) {
    const list = [];
    for (let k = 0; k < 2; k++) {
      s.newgenSeq = (s.newgenSeq || 0) + 1;
      const id = "ng_c_" + s.newgenSeq;
      const r = rngFor(s, "coach|" + id);
      const ability = clampInt(
        Math.round(68 + (r() + r() + r() - 1.5) * 8),
        63,
        88,
      );
      const wage = round1(
        Math.max(2, 2.2 + Math.max(0, ability - 62) * 0.16 + r() * 1.4),
      );
      const tactic = pick(r, TACTICS);
      const fPool =
        {
          三中卫翼卫: ["3-5-2", "3-4-3", "5-3-2"],
          高位逼抢: ["4-2-3-1", "4-3-3"],
          传控渗透: ["4-3-3", "4-2-3-1", "4-1-4-1"],
          快速防反: ["4-4-2", "4-1-4-1", "5-3-2"],
          边路传中: ["4-4-2", "4-3-3"],
        }[tactic] || ["4-3-3"];
      list.push({
        coach_id: id,
        source_uid: id,
        name: makeName(
          s,
          r,
          pick(r, [
            "spain",
            "italy",
            "germany",
            "france",
            "england",
            "south_america",
          ]),
        ),
        age: randInt(r, 34, 54),
        tactic,
        formation: pick(r, fPool),
        ability: ability,
        ambition: randInt(r, 55, 92),
        initial_power: randInt(r, 38, 58),
        kickback_risk: [0.05, 0.05, 0.1, 0.15, 0.2][Math.floor(r() * 5)],
        asking_wage_m_year: wage,
        release_clause_m: round1(
          Math.max(1, 1.5 + (ability - 62) * 0.28 + r() * 1.5),
        ),
        archetype_hint: pick(r, COACH_HINTS),
        is_newgen: true,
      });
    }
    return list;
  }
  function deriveSeed(s) {
    const raw =
      String((s && s.clubId) || "club") +
      "|" +
      String((s && s.season) || 1) +
      "|" +
      String((s && s.round) || 1) +
      "|" +
      JSON.stringify((s && s.schedule) || []);
    return hashString(raw) || 1;
  }
  function ensureState(s) {
    if (!s) return s;
    if (!Number.isFinite(s.newgenSeed) || !s.newgenSeed)
      s.newgenSeed = deriveSeed(s);
    if (!Number.isFinite(s.newgenSeq)) s.newgenSeq = 0;
    if (!Array.isArray(s.newgenNames)) s.newgenNames = [];
    if (!Array.isArray(s.staffMarket)) s.staffMarket = makeStaffMarket(s);
    if (!Array.isArray(s.newgenCoaches)) s.newgenCoaches = makeCoachMarket(s);
    return s;
  }
  function initNewGame(s) {
    s.newgenSeed = Math.floor(rng() * 4294967296) || 1;
    s.newgenSeq = 0;
    s.newgenNames = [];
    s.staffMarket = [];
    s.newgenCoaches = [];
    s.staffMarket = makeStaffMarket(s);
    s.newgenCoaches = makeCoachMarket(s);
    return s;
  }
  function refreshMarkets(s) {
    s.staffMarket = makeStaffMarket(s);
    s.newgenCoaches = makeCoachMarket(s);
    return s;
  }
  return {
    ensureState,
    stream: (key: string) => mulberry32(hashString(key)),
    initNewGame,
    refreshMarkets,
    makeYouthProspect,
    makeScoutProspect,
    makeStaffMarket,
    makeCoachMarket,
    marketValue,
  };
})();
