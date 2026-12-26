/* ============================================================
 * 生成离线静态中文人名映射表 data/names-zh.json
 * - 优先级：手工精选纠偏 -> Wikidata / zh.wikipedia (zh-cn + CGroup/Football) -> 多语种离线音译兜底
 * - 输出结构：{ [source_uid]: "中文名" }（含球员、主帅与制服组职员）
 * 运行：node _dev/tools/build-names-zh.ts
 * ============================================================ */
const fs = require("node:fs") as typeof import("node:fs");
const path = require("node:path") as typeof import("node:path");
const { DatabaseSync } = require("node:sqlite");
const {
  stripDiacritics,
  toSimplified,
  transliterateFullName,
} = require("./transliterate.ts");

const ROOT = path.resolve(__dirname, "../..");
const CACHE_DIR =
  process.env.WD_CACHE_DIR ||
  "C:/Users/admin/.gemini/antigravity/brain/cd39a01e-887a-4f47-bdf2-725b93da1c7a/scratch/wd-cache";

// 顶级球星/主帅常见港澳台异形或易歧义译名，强制统一为大陆足球媒体标准译名
const CURATED_OVERRIDES_RAW: Record<string, string> = {
  "Bruno Fernandes": "布鲁诺·费尔南德斯",
  "Erling Haaland": "埃尔林·哈兰德",
  "Kylian Mbappé": "基利安·姆巴佩",
  "Marcus Rashford": "马库斯·拉什福德",
  "Harry Kane": "哈里·凯恩",
  "Jude Bellingham": "裘德·贝林厄姆",
  "Vinícius Júnior": "维尼修斯",
  "Lamine Yamal": "拉明·亚马尔",
  "Kevin De Bruyne": "凯文·德布劳内",
  "Virgil van Dijk": "维吉尔·范戴克",
  "Mohamed Salah": "穆罕默德·萨拉赫",
  "Bukayo Saka": "布卡约·萨卡",
  "Phil Foden": "菲尔·福登",
  "Cole Palmer": "科尔·帕尔默",
  "Declan Rice": "德克兰·赖斯",
  "Martin Ødegaard": "马丁·厄德高",
  "Rodri": "罗德里",
  "Pedri": "佩德里",
  "Gavi": "加维",
  "Raphinha": "拉菲尼亚",
  "Antony": "安东尼",
  "Frenkie de Jong": "弗朗基·德容",
  "David Raum": "大卫·劳姆",
  "Bryan Mbeumo": "布莱恩·姆贝莫",
  "Matthijs de Ligt": "马泰斯·德里赫特",
  "Andrey Santos": "安德烈·桑托斯",
  "Gianluigi Donnarumma": "詹路易吉·多纳鲁马",
  "Pau Cubarsí": "保·库巴西",
  "Bradley Barcola": "布拉德利·巴尔科拉",
  "Scott McTominay": "斯科特·麦克托米奈",
  "Alessandro Bastoni": "亚历山德罗·巴斯托尼",
  "Julián Álvarez": "胡利安·阿尔瓦雷斯",
  "Dayot Upamecano": "达约·于帕梅卡诺",
  "Robert Lewandowski": "罗伯特·莱万多夫斯基",
  "Florian Wirtz": "弗洛里安·维尔茨",
  "Jamal Musiala": "贾马尔·穆西亚拉",
  "Michael Olise": "迈克尔·奥利塞",
  "Lautaro Martínez": "劳塔罗·马丁内斯",
  "Lionel Messi": "利昂内尔·梅西",
  "Cristiano Ronaldo": "克里斯蒂亚诺·罗纳尔多",
  "Son Heung-Min": "孙兴慜",
  "Ansu Fati": "安苏·法蒂",
  "Willi Orbán": "威利·奥尔班",
  "Patrik Schick": "帕特里克·希克",
  "Joan García": "霍安·加西亚",
  "Mike Maignan": "迈克·迈尼昂",
  "Dominik Szoboszlai": "多米尼克·索博斯洛伊",
  "Rodrygo": "罗德里戈",
  "Jan Paul van Hecke": "扬·保罗·范赫克",
  "Eric García": "埃里克·加西亚",
  "Dean Huijsen": "迪恩·赫伊森",
  "Paulo Dybala": "保罗·迪巴拉",
  "Ian Maatsen": "伊恩·马特森",
  "Diego Moreira": "迭戈·莫雷拉",
  "Ola Aina": "奥拉·埃纳",
  "Tyrick Mitchell": "泰里克·米切尔",
  "Ruben Loftus-Cheek": "鲁本·洛夫图斯-奇克",
  "Omari Hutchinson": "奥马里·哈钦森",
  "Mauricio Pochettino": "毛里西奥·波切蒂诺",
  "Pep Guardiola": "佩普·瓜迪奥拉",
  "Arne Slot": "阿内·斯洛特",
  "Mikel Arteta": "米克尔·阿尔特塔",
  "Carlo Ancelotti": "卡洛·安切洛蒂",
  "Xabi Alonso": "哈维·阿隆索",
  "Luis Enrique": "路易斯·恩里克",
  "Simone Inzaghi": "西蒙尼·因扎吉",
  "Diego Simeone": "迭戈·西蒙尼",
  "Jürgen Klopp": "尤尔根·克洛普",
  "José Mourinho": "何塞·穆里尼奥",
  "Antonio Conte": "安东尼奥·孔蒂",
  "Thomas Tuchel": "托马斯·图赫尔",
  "Hansi Flick": "汉斯-迪特·弗里克",
  "Hans-Dieter Flick": "汉斯-迪特·弗里克",
  "Unai Emery": "乌奈·埃梅里",
  "Ruben Amorim": "鲁本·阿莫林",
  "Vincent Kompany": "文森特·孔帕尼",
  "Roberto De Zerbi": "罗伯托·德泽尔比",
  "Gian Piero Gasperini": "詹皮耶罗·加斯佩里尼",
  "Massimiliano Allegri": "马西米利亚诺·阿莱格里",
  "Julian Nagelsmann": "尤利安·纳格尔斯曼",
  "Zinédine Zidane": "齐内丁·齐达内",
  "Igor Tudor": "伊戈尔·图多尔",
  "Didier Deschamps": "迪迪埃·德尚",
};
const CURATED_OVERRIDES = new Map<string, string>(
  Object.entries(CURATED_OVERRIDES_RAW).map(([k, v]) => [normStr(k), v]),
);

// 常见中国姓氏拼音 -> 汉字（供同生日无英文标签中国球员校验）
const CN_SURNAME_PINYIN: Record<string, string[]> = {
  wang: ["王", "汪"], li: ["李", "黎", "栗", "厉"], zhang: ["张", "章"], liu: ["刘", "柳"],
  chen: ["陈"], yang: ["杨"], huang: ["黄"], zhao: ["赵"], wu: ["吴", "武", "伍", "乌"],
  zhou: ["周"], xu: ["徐", "许"], sun: ["孙"], ma: ["马"], zhu: ["朱", "祝", "竺"],
  hu: ["胡"], guo: ["郭"], he: ["何", "贺", "赫"], lin: ["林"], gao: ["高"],
  luo: ["罗", "骆"], zheng: ["郑"], liang: ["梁"], xie: ["谢"], song: ["宋"],
  tang: ["唐", "汤"], han: ["韩"], cao: ["曹"], deng: ["邓"], feng: ["冯", "封"],
  zeng: ["曾"], peng: ["彭"], xiao: ["肖", "萧"], cai: ["蔡"], pan: ["潘"],
  tian: ["田"], dong: ["董"], yuan: ["袁"], yu: ["于", "余", "俞", "喻", "虞", "郁"],
  ye: ["叶"], jiang: ["蒋", "姜", "江"], du: ["杜"], su: ["苏"], wei: ["魏", "韦", "卫"],
  cheng: ["程", "成"], lv: ["吕"], lyu: ["吕"], lu: ["卢", "陆", "鲁", "吕", "路"],
  ding: ["丁"], ren: ["任"], shen: ["沈", "申"], yao: ["姚"], fu: ["傅", "付", "符"],
  zhong: ["钟"], tan: ["谭", "谈", "檀"], cui: ["崔"], fan: ["范", "樊"], fang: ["方", "房"],
  shi: ["石", "史", "施", "时"], xiong: ["熊"], meng: ["孟", "蒙"], qin: ["秦"],
  yan: ["严", "颜", "阎", "闫", "晏", "燕"], xue: ["薛"], hou: ["侯"], lei: ["雷"],
  bai: ["白", "柏"], long: ["龙"], duan: ["段"], hao: ["郝"], kong: ["孔"],
  shao: ["邵"], mao: ["毛"], chang: ["常"], wan: ["万"], gu: ["顾", "古", "谷"],
  lai: ["赖"], kang: ["康"], yin: ["尹", "殷"], qian: ["钱"], dai: ["戴"],
  zou: ["邹"], yi: ["易", "伊"], niu: ["牛"], bi: ["毕"], ge: ["葛", "戈"],
  qi: ["齐", "戚", "祁", "亓"], an: ["安"], jin: ["金", "靳"], huo: ["霍"],
  bian: ["边"], wen: ["温", "文"], zhuang: ["庄"], ji: ["季", "纪", "吉", "姬", "冀"],
  ruan: ["阮"], bao: ["鲍", "包"], miao: ["苗"], you: ["游", "尤"], tao: ["陶"],
  tong: ["童", "佟"], qiu: ["邱", "丘", "仇"], ni: ["倪"], mo: ["莫"], gong: ["龚", "宫", "巩"],
  pang: ["庞"], mei: ["梅"], qiao: ["乔"], sheng: ["盛"], liao: ["廖"], xing: ["邢"],
  pei: ["裴"], jia: ["贾"], zhan: ["詹"], guan: ["关", "管"], ke: ["柯"],
  chai: ["柴"], jiao: ["焦"], lian: ["连"], ouyang: ["欧阳"],
};

function normStr(s: string): string {
  return stripDiacritics(String(s || ""))
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokensOf(s: string): string[] {
  const stop = new Set(["de", "da", "do", "dos", "das", "del", "di", "van", "von", "der", "den", "la", "le", "el", "al", "jr", "junior", "fc"]);
  return normStr(s)
    .split(" ")
    .filter((t) => t.length >= 2 && !stop.has(t));
}

function loadJsonIfExists(file: string, fallback: any) {
  const full = path.join(CACHE_DIR, file);
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, "utf8")) : fallback;
}

const cgroupRaw: Record<string, string> = loadJsonIfExists("cgroup-football.json", {});
const dobCache: Record<string, any[]> = loadJsonIfExists("dob-results.json", {});
const csCache: Record<string, any[]> = loadJsonIfExists("coach-staff-results.json", {});
const wikiZhCn: Record<string, string> = loadJsonIfExists("wiki-zhcn.json", {});

// 仅保留安全的长度 >= 2 的 CGroup 规则，按长度降序应用（避免误替换常见短词）
const cgroupList: [string, string][] = Object.entries(cgroupRaw)
  .filter(([k, v]) => k.length >= 2 && v.length >= 2 && /[\u4e00-\u9fff]/.test(k) && /[\u4e00-\u9fff]/.test(v) && !/[{}\[\]|=]/.test(v))
  .sort((a, b) => b[0].length - a[0].length);

// 同时对繁体原词与简体化后的词都建索引，便于匹配 zh.wikipedia varianttitles 输出的半简体港台译名（如 "拉舒福特" -> "拉什福德"）
const cgroupFast = new Map<string, string>();
for (const [k, v] of cgroupList) {
  const ks = toSimplified(k);
  const vs = toSimplified(v);
  if (k !== vs && !cgroupFast.has(k)) cgroupFast.set(k, vs);
  if (ks !== vs && !cgroupFast.has(ks)) cgroupFast.set(ks, vs);
}
// 补充常见港台->大陆足球姓氏/名替换
const EXTRA_HK_TO_CN: [string, string][] = [
  ["拉舒福特", "拉什福德"], ["马古斯", "马库斯"], ["夏兰特", "哈兰德"], ["艾宁", "埃尔林"],
  ["麦巴比", "姆巴佩"], ["基利安·麦巴比", "基利安·姆巴佩"], ["迪布尼", "德布劳内"],
  ["云迪克", "范戴克"], ["范迪克", "范戴克"], ["沙拿", "萨拉赫"], ["比宁咸", "贝林厄姆"],
  ["祖迪", "裘德"], ["古图斯", "库尔图瓦"], ["美斯", "梅西"], ["宾施马", "本泽马"],
  ["莫迪历", "莫德里奇"], ["卢卡·莫迪历", "卢卡·莫德里奇"], ["简尼", "凯恩"],
  ["哈利·简尼", "哈里·凯恩"], ["舒克", "希克"], ["柏德烈", "帕特里克"],
  ["朗拿度", "罗纳尔多"], ["施丹", "齐达内"], ["哥迪奥拿", "瓜迪奥拉"],
  ["摩连奴", "穆里尼奥"], ["高普", "克洛普"], ["安察洛堤", "安切洛蒂"],
  ["干地", "孔蒂"], ["杜曹", "图赫尔"], ["普捷天奴", "波切蒂诺"],
  ["艾美利", "埃梅里"], ["阿迪达", "阿尔特塔"], ["恩沙基", "因扎吉"],
  ["施蒙尼", "西蒙尼"], ["史洛", "斯洛特"], ["阿莫林", "阿莫林"],
  ["般奴", "布鲁诺"], ["费南迪斯", "费尔南德斯"], ["费尔南迪斯", "费尔南德斯"],
  ["卡斯米路", "卡塞米罗"], ["麦汤米尼", "麦克托米奈"], ["麦汤文尼", "麦克托米奈"],
  ["安东尼·马迪尔", "安东尼·马夏尔"], ["马迪尔", "马夏尔"], ["华拉尼", "瓦拉内"],
  ["利辛度", "利桑德罗"], ["马天尼斯", "马丁内斯"], ["达洛特", "达洛特"],
  ["曼治", "芒特"], ["贺兰特", "霍伊伦"], ["海伦", "霍伊伦"], ["奥拿拿", "奥纳纳"],
  ["迪列治", "德里赫特"], ["马沙拉奥", "马兹拉维"], ["约罗", "约罗"],
  ["山度士", "桑托斯"], ["费兰度", "费尔南多"], ["洛迪高", "罗德里戈"],
  ["干沙路", "贡萨洛"], ["祖奥", "若昂"], ["迪奥高", "迪奥戈"],
  ["利华度", "里瓦尔多"], ["辛度", "桑德罗"], ["柏度", "佩德罗"],
  ["马迪奥", "马特奥"], ["拉菲尔", "拉斐尔"], ["基斯甸", "克里斯蒂安"],
  ["丹尼尔", "丹尼尔"], ["汤马士", "托马斯"], ["尼古拉士", "尼古拉斯"],
  ["安德烈亚士", "安德烈亚斯"], ["阿历山大", "亚历山大"], ["阿历斯", "亚历克斯"],
  ["佐治", "乔治"], ["占士", "詹姆斯"], ["约瑟", "约瑟夫"], ["大衞", "大卫"],
  ["大卫", "大卫"], ["加比尔", "加布里埃尔"], ["米基尔", "米克尔"],
  ["域陀", "维克托"], ["奥利华", "奥利弗"], ["罗拔", "罗伯特"],
  ["路易士", "路易斯"], ["路尔斯", "路易斯"], ["马田", "马丁"],
  ["马高", "马尔科"], ["史堤芬", "斯特凡"], ["施巴斯坦", "塞巴斯蒂安"],
  ["卢卡士", "卢卡斯"], ["尼高", "尼科"], ["沙治奥", "塞尔希奥"],
  ["荷西", "何塞"], ["祖安", "胡安"], ["保罗", "保罗"],
  ["法比奥", "法比奥"], ["费历克斯", "菲利克斯"], ["菲腊比", "费利佩"],
  ["迪亚高", "迭戈"], ["泰亚高", "蒂亚戈"], ["艾美利亚诺", "埃米利亚诺"],
  ["基沙文", "格列兹曼"], ["奥斯文", "奥斯曼"], ["丹比利", "登贝莱"],
  ["杜林", "图拉姆"], ["简迪", "坎特"], ["保罗·普巴", "保罗·博格巴"],
  ["沙利巴", "萨利巴"], ["乌柏美卡奴", "于帕梅卡诺"], ["干拿迪", "科纳特"],
  ["卡马云加", "卡马文加"], ["曹亚文尼", "楚阿梅尼"], ["华维迪", "巴尔韦德"],
  ["高尔·彭马", "科尔·帕尔默"], ["彭马", "帕尔默"], ["科顿", "福登"],
  ["沙卡", "萨卡"], ["迪格兰·赖斯", "德克兰·赖斯"], ["奥迪加特", "厄德高"],
  ["夏维斯", "哈弗茨"], ["特罗萨德", "特罗萨德"], ["加比尔·捷西斯", "加布里埃尔·热苏斯"],
  ["捷西斯", "热苏斯"], ["马天尼利", "马丁内利"], ["贝拿度", "贝尔纳多"],
  ["鲁宾·迪亚斯", "鲁本·迪亚斯"], ["史东斯", "斯通斯"], ["基尔·获加", "凯尔·沃克"],
  ["获加", "沃克"], ["格瓦迪奥尔", "格瓦迪奥尔"], ["艾达臣", "埃德森"],
  ["艾利臣", "阿利松"], ["阿历山大-阿诺特", "亚历山大-阿诺德"], ["阿诺特", "阿诺德"],
  ["麦阿里士打", "麦卡利斯特"], ["苏保斯拉尔", "索博斯洛伊"], ["格云贝治", "赫拉芬贝赫"],
  ["加普", "加克波"], ["路尔斯·迪亚斯", "路易斯·迪亚斯"], ["达云·纽尼斯", "达尔文·努涅斯"],
  ["纽尼斯", "努涅斯"], ["迪奥高·祖达", "迪奥戈·若塔"], ["祖达", "若塔"],
  ["伊沙克", "伊萨克"], ["基马雷斯", "吉马良斯"], ["东拿利", "托纳利"],
  ["哥顿", "戈登"], ["屈坚斯", "沃特金斯"], ["艾马田", "埃米利亚诺·马丁内斯"],
  ["施蒙斯", "西蒙斯"], ["奥尔莫", "奥尔莫"], ["柏迪", "佩德里"],
  ["加维", "加维"], ["利云度夫斯基", "莱万多夫斯基"], ["法基·迪庄", "弗朗基·德容"],
  ["迪庄", "德容"], ["古迪", "孔德"], ["阿劳祖", "阿劳霍"], ["达史特根", "特尔施特根"],
  ["高图尔斯", "库尔图瓦"], ["米列达奥", "米利唐"], ["鲁迪格", "吕迪格"],
  ["卡华积", "卡瓦哈尔"], ["阿历山大·阿诺特", "亚历山大-阿诺德"], ["摩拉达", "莫拉塔"],
  ["基斯文", "格列兹曼"], ["艾华利斯", "阿尔瓦雷斯"], ["奥比历", "奥布拉克"],
  ["拿达路", "劳塔罗"], ["巴雷拉", "巴雷拉"], ["巴斯东尼", "巴斯托尼"],
  ["查汉奴古", "恰尔汗奥卢"], ["迪马高", "迪马尔科"], ["杜费斯", "邓弗里斯"],
  ["利奥", "莱奥"], ["泰奥", "特奥"], ["麦治兰", "迈尼昂"], ["普列锡", "普利希奇"],
  ["华荷域", "弗拉霍维奇"], ["基耶萨", "基耶萨"], ["基亚沙", "基耶萨"],
  ["奥森汉", "奥斯梅恩"], ["基华拉斯基利亚", "克瓦拉茨赫利亚"], ["卢卡古", "卢卡库"],
  ["穆斯亚拿", "穆西亚拉"], ["甘美治", "基米希"], ["纽亚", "诺伊尔"],
  ["辛尼", "萨内"], ["基拿比", "格纳布里"], ["高文", "科曼"], ["戴维斯", "戴维斯"],
  ["域斯", "维尔茨"], ["费林邦", "弗林蓬"], ["加列马度", "格里马尔多"], ["沙卡", "扎卡"],
  ["基拉斯", "吉拉西"], ["艾迪耶美", "阿德耶米"], ["高贝尔", "科贝尔"],
  ["哈基米", "阿什拉夫"], ["当拿隆马", "多纳鲁马"], ["域天拿", "维蒂尼亚"],
  ["巴高拿", "巴尔科拉"], ["杜埃", "杜埃"], ["尼维斯", "内维斯"],
  ["奥斯曼·丹比利", "奥斯曼·登贝莱"],
];
for (const [k, v] of EXTRA_HK_TO_CN) {
  if (!cgroupFast.has(k)) cgroupFast.set(k, v);
}

function cleanZhCandidate(entry: any, nation?: number | null): string {
  // 1. 优先选大陆简体 zh-cn -> zh.wiki varianttitles[zh-cn] -> zh-hans -> zh-sg -> zh
  let raw = "";
  let isExplicitZhCn = false;
  if (entry.zhCn) {
    raw = entry.zhCn;
    isExplicitZhCn = true;
  } else if (entry.zhWiki) {
    raw = wikiZhCn[entry.zhWiki] || entry.zhWiki;
  } else if (entry.zhHans) {
    raw = entry.zhHans;
  } else if (entry.zhSg) {
    raw = entry.zhSg;
  } else if (entry.zh) {
    raw = entry.zh;
  }
  if (!raw) return "";

  // 2. 去掉维基消歧义括号（如 "罗德里 (足球运动员)" / "费尔南多 (1987年)"）
  let s = raw
    .replace(/\s*[（(][^）)]*[）)]\s*$/g, "")
    .replace(/\s*[（(][^）)]*[）)]\s*/g, "")
    .trim();

  // 3. 统一中点符号与繁简转换
  s = s.replace(/[‧・•．]/g, "·").replace(/\s*·\s*/g, "·");
  s = toSimplified(s);

  // 4. 若非明确 zh-cn，或含港台常见片段，逐段做 CGroup 转换
  if (!isExplicitZhCn) {
    if (cgroupFast.has(s)) {
      s = cgroupFast.get(s)!;
    } else if (s.includes("·")) {
      const segs = s.split("·").map((seg) => cgroupFast.get(seg) || seg);
      s = segs.join("·");
    }
  }
  s = toSimplified(s);

  // 5. 中国/韩国/日本球员去掉多余中点与空格（如 "武 磊" -> "武磊"），但保留少数民族中点（如 "买提江" / "艾菲尔丁·艾斯卡尔"）
  if (nation === 55 || nation === 80 || nation === 61) {
    s = s.replace(/\s+/g, "");
  } else {
    s = s.replace(/\s+/g, "·").replace(/·+/g, "·").replace(/^·|·$/g, "");
  }

  // 6. 合法性检查：必须包含汉字，且不能残留任何英文字母
  if (!/[\u4e00-\u9fff]/.test(s)) return "";
  if (/[A-Za-z]/.test(s)) return "";
  if (s.length > 18) return "";
  return s;
}

function scorePlayerMatch(p: any, c: any): number {
  const pForms = new Set(
    [p.name, p.common, p.first && p.last ? `${p.first} ${p.last}` : "", p.full, p.legal]
      .map(normStr)
      .filter(Boolean),
  );
  const cForms = new Set(
    [...(c.lats || []), c.enWiki ? c.enWiki.replace(/\s*\([^)]*\)\s*$/, "") : ""]
      .map(normStr)
      .filter(Boolean),
  );

  // 精确全名匹配
  for (const pf of pForms) {
    if (cForms.has(pf)) return 100;
  }

  // 词元集合比对
  const pToks = new Set<string>();
  for (const pf of pForms) for (const t of tokensOf(pf)) pToks.add(t);
  const cToks = new Set<string>();
  for (const cf of cForms) for (const t of tokensOf(cf)) cToks.add(t);

  let overlap = 0;
  for (const t of pToks) if (cToks.has(t)) overlap++;

  // 同生日 + 至少 2 个有效词元重合（包括中超倒序名 "Lei Wu" vs "Wu Lei"）
  if (overlap >= 2) return 96;

  // 同生日 + 单名昵称（如 Rodri, Pedri, Raphinha, Alisson, Gabriel, Fernando）
  const pNameToks = tokensOf(p.name);
  if (pNameToks.length === 1 && pNameToks[0].length >= 4) {
    const nick = pNameToks[0];
    if (cToks.has(nick)) return 88;
    for (const cf of cForms) {
      if (cf.startsWith(nick + " ") || cf === nick) return 86;
    }
  }

  // 同生日 + 姓氏精确匹配且首字母一致
  const pLast = tokensOf(p.last || p.name).at(-1) || "";
  const pFirst = tokensOf(p.first || p.name)[0] || "";
  if (pLast.length >= 4 && cToks.has(pLast)) {
    for (const ct of cToks) {
      if (ct !== pLast && pFirst && ct[0] === pFirst[0]) return 85;
    }
    // 即使首字母略异（如昵称 vs 教名），只要姓氏长达 5+ 字母且同生日也极具区分度
    if (pLast.length >= 5) return 78;
  }

  // 中国球员（nation=55）：同生日 + 中国籍/无中点2-4字中文名 + 姓氏拼音吻合
  if (p.nation === 55) {
    const zh = cleanZhCandidate(c, 55);
    if (zh && !zh.includes("·") && zh.length >= 2 && zh.length <= 4) {
      const surnamePinyin = normStr(p.name).split(" ")[0];
      const expectedChars = CN_SURNAME_PINYIN[surnamePinyin] || [];
      if (expectedChars.some((ch) => zh.startsWith(ch))) {
        return c.isCn ? 90 : 82;
      }
    }
  }

  return 0;
}

// 读取合并后的全部真实人员
const db = JSON.parse(fs.readFileSync(path.join(ROOT, "clubs_database.json"), "utf8"));
require("./divisions.ts")(
  db,
  JSON.parse(fs.readFileSync(path.join(ROOT, "data/second-tiers.json"), "utf8")),
);
const sql = new DatabaseSync(path.join(ROOT, "data/fmsave.sqlite"), { readOnly: true });
const sqlPlayers = new Map<number, any>(
  sql
    .prepare("SELECT uid, name, first_name, last_name, common_name, full_name, legal_name, birth_date, nation_id, club_name FROM players")
    .all()
    .map((r: any) => [Number(r.uid), r]),
);
sql.close();

const allPeople = new Map<number, { uid: number; kind: "player" | "coach" | "staff"; name: string; first?: string; last?: string; common?: string; full?: string; legal?: string; dob?: string; nation?: number | null; club?: string }>();

const addP = (arr: any[]) => {
  for (const p of arr || []) {
    if (!p?.name || /[\u4e00-\u9fff]/.test(p.name) || p.source_uid == null) continue;
    const uid = Number(p.source_uid);
    if (allPeople.has(uid)) continue;
    const r = sqlPlayers.get(uid);
    allPeople.set(uid, {
      uid,
      kind: "player",
      name: p.name,
      first: r?.first_name || "",
      last: r?.last_name || "",
      common: r?.common_name || "",
      full: r?.full_name || "",
      legal: r?.legal_name || "",
      dob: r?.birth_date || "",
      nation: r?.nation_id ?? p.nation ?? null,
      club: r?.club_name || p.source_club_name || "",
    });
  }
};
for (const c of db.clubs || []) {
  addP(c.core_squad);
  addP(c.youth_candidates);
  if (c.current_coach?.name && !/[\u4e00-\u9fff]/.test(c.current_coach.name) && c.current_coach.source_uid != null) {
    const uid = Number(c.current_coach.source_uid);
    if (!allPeople.has(uid)) {
      const r = sqlPlayers.get(uid);
      allPeople.set(uid, { uid, kind: "coach", name: c.current_coach.name, dob: r?.birth_date || "", first: r?.first_name || "", last: r?.last_name || "", full: r?.full_name || "", nation: r?.nation_id ?? null });
    }
  }
  for (const s of Object.values<any>(c.staff || {})) {
    if (s?.name && !/[\u4e00-\u9fff]/.test(s.name) && s.source_uid != null) {
      const uid = Number(s.source_uid);
      if (!allPeople.has(uid)) {
        const r = sqlPlayers.get(uid);
        allPeople.set(uid, { uid, kind: "staff", name: s.name, dob: r?.birth_date || "", first: r?.first_name || "", last: r?.last_name || "", full: r?.full_name || "", nation: r?.nation_id ?? null });
      }
    }
  }
}
addP(db.transfer_market_pool);
for (const arr of Object.values<any[]>(db.prospect_pool || {})) addP(arr);
addP(db.veteran_free_agents);
for (const co of db.free_agent_coaches || []) {
  if (co?.name && !/[\u4e00-\u9fff]/.test(co.name) && co.source_uid != null) {
    const uid = Number(co.source_uid);
    if (!allPeople.has(uid)) {
      const r = sqlPlayers.get(uid);
      allPeople.set(uid, { uid, kind: "coach", name: co.name, dob: r?.birth_date || "", first: r?.first_name || "", last: r?.last_name || "", full: r?.full_name || "", nation: r?.nation_id ?? null });
    }
  }
}
for (const arr of Object.values<any[]>(db.staff_pool || {})) {
  for (const s of arr || []) {
    if (s?.name && !/[\u4e00-\u9fff]/.test(s.name) && s.source_uid != null) {
      const uid = Number(s.source_uid);
      if (!allPeople.has(uid)) {
        const r = sqlPlayers.get(uid);
        allPeople.set(uid, { uid, kind: "staff", name: s.name, dob: r?.birth_date || "", first: r?.first_name || "", last: r?.last_name || "", full: r?.full_name || "", nation: r?.nation_id ?? null });
      }
    }
  }
}

const namesZh: Record<string, string> = {};
const stats = {
  curated: 0,
  wdPlayer: 0,
  wdCoach: 0,
  wdStaff: 0,
  wdCnPlayer: 0,
  transPlayer: 0,
  transCnPlayer: 0,
  transCoach: 0,
  transStaff: 0,
};

const samples = { wd: [] as string[], trans: [] as string[], cnWd: [] as string[], cnTrans: [] as string[], coach: [] as string[] };

for (const person of allPeople.values()) {
  let zh = "";
  let source = "";

  // 1. 手工精选标准大陆译名（忽略变音符号与大小写差异）
  const curatedHit = CURATED_OVERRIDES.get(normStr(person.name));
  if (curatedHit) {
    zh = curatedHit;
    source = "curated";
  }

  // 2. DOB 精准对齐 Wikidata
  if (!zh && person.dob && dobCache[person.dob]?.length) {
    let bestScore = 0;
    let bestZh = "";
    for (const cand of dobCache[person.dob]) {
      const sc = scorePlayerMatch(person, cand);
      if (sc < 78) continue;
      const candidateZh = cleanZhCandidate(cand, person.nation);
      if (!candidateZh) continue;
      const bonus = (cand.zhCn ? 4 : cand.zhWiki ? 2 : 0) + (sc > bestScore ? 0 : 0);
      if (sc + bonus > bestScore) {
        bestScore = sc + bonus;
        bestZh = candidateZh;
      }
    }
    if (bestZh) {
      zh = bestZh;
      source = "wd-dob";
    }
  }

  // 3. 主帅/职员按精确姓名查 Wikidata
  if (!zh && csCache[person.name]?.length) {
    for (const cand of csCache[person.name]) {
      const candidateZh = cleanZhCandidate(cand, person.nation);
      if (candidateZh) {
        zh = candidateZh;
        source = "wd-label";
        break;
      }
    }
  }

  // 4. 离线多语种音译 / 中国拼音还原兜底
  if (!zh) {
    zh = transliterateFullName(person.name, person.nation);
    source = "trans";
  }

  namesZh[String(person.uid)] = zh;

  if (source === "curated") stats.curated++;
  else if (source.startsWith("wd")) {
    if (person.kind === "player") {
      stats.wdPlayer++;
      if (person.nation === 55) {
        stats.wdCnPlayer++;
        if (samples.cnWd.length < 15) samples.cnWd.push(`${person.name} -> ${zh}`);
      } else if (samples.wd.length < 20) samples.wd.push(`${person.name} -> ${zh}`);
    } else if (person.kind === "coach") {
      stats.wdCoach++;
      if (samples.coach.length < 15) samples.coach.push(`${person.name} -> ${zh}`);
    } else stats.wdStaff++;
  } else {
    if (person.kind === "player") {
      stats.transPlayer++;
      if (person.nation === 55) {
        stats.transCnPlayer++;
        if (samples.cnTrans.length < 15) samples.cnTrans.push(`${person.name} -> ${zh}`);
      } else if (samples.trans.length < 25) samples.trans.push(`${person.name} (nat:${person.nation}) -> ${zh}`);
    } else if (person.kind === "coach") {
      stats.transCoach++;
      if (samples.coach.length < 15) samples.coach.push(`${person.name} [trans] -> ${zh}`);
    } else stats.transStaff++;
  }
}

// 检查是否还有残留英文字母
const leftoverLatin = Object.entries(namesZh).filter(([, v]) => /[A-Za-z]/.test(v));
const outPath = path.join(ROOT, "data/names-zh.json");
// 按数字 UID 稳定排序输出，保持 git diff 干净
const sorted: Record<string, string> = {};
for (const k of Object.keys(namesZh).sort((a, b) => Number(a) - Number(b))) {
  sorted[k] = namesZh[k];
}
fs.writeFileSync(outPath, JSON.stringify(sorted), "utf8");

console.log("Generated:", outPath, `(${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`);
console.log("Total entries:", Object.keys(sorted).length);
console.log("Stats:", stats);
console.log("Leftover Latin count:", leftoverLatin.length, leftoverLatin.slice(0, 10));
console.log("\nSample Wikidata players:\n ", samples.wd.join("\n  "));
console.log("\nSample Wikidata Chinese players:\n ", samples.cnWd.join("\n  "));
console.log("\nSample Transliterated players:\n ", samples.trans.join("\n  "));
console.log("\nSample Transliterated Chinese players:\n ", samples.cnTrans.join("\n  "));
console.log("\nSample Coaches:\n ", samples.coach.join("\n  "));
