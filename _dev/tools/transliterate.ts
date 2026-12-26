/* ============================================================
 * 多语种足球人名离线音译与繁简转换工具
 * - 支持按 FM nation_id 划分语种（英/西/葡/法/德/意/荷/北欧/斯拉夫/土/希/匈/罗/阿/日/韩/中）
 * - 高频足坛名/姓词典 + 新华社外文人名译音规则 + 中国球员拼音还原 + 繁简转换
 * ============================================================ */

export type LangGroup =
  | "en"
  | "es"
  | "pt"
  | "fr"
  | "de"
  | "it"
  | "nl"
  | "nordic"
  | "slavic"
  | "tr"
  | "gr"
  | "hu"
  | "ro"
  | "ar"
  | "ja"
  | "ko"
  | "zh";

// FM nation_id -> 语种分组
export const NATION_LANG: Record<number, LangGroup> = {
  // 英语圈
  139: "en", 167: "en", 163: "en", 175: "en", 159: "en", 120: "en", 177: "en", 97: "en", 180: "en",
  33: "en", 16: "en", 45: "en", 44: "en", 209: "en", 207: "en", 216: "en", 107: "en", 119: "en",
  // 西语圈
  170: "es", 187: "es", 191: "es", 195: "es", 190: "es", 192: "es", 193: "es", 194: "es",
  196: "es", 188: "es", 113: "es", 99: "es", 106: "es", 115: "es", 101: "es", 212: "es",
  // 葡语圈
  162: "pt", 189: "pt", 1: "pt", 7: "pt", 18: "pt", 30: "pt", 236: "pt",
  // 法语圈（含西非/中非法语国）
  143: "fr", 131: "fr", 36: "fr", 19: "fr", 26: "fr", 6: "fr", 17: "fr", 48: "fr", 10: "fr",
  14: "fr", 39: "fr", 25: "fr", 3: "fr", 5: "fr", 225: "fr", 226: "fr", 227: "fr", 229: "fr",
  234: "fr", 210: "fr", 183: "fr", 154: "fr", 105: "fr",
  // 德语圈
  145: "de", 129: "de", 172: "de", 153: "de",
  // 意语圈
  150: "it", 166: "it",
  // 荷语圈
  158: "nl", 117: "nl", 110: "nl", 217: "nl", 228: "nl",
  // 北欧
  138: "nordic", 171: "nordic", 160: "nordic", 142: "nordic", 148: "nordic", 141: "nordic",
  // 斯拉夫与巴尔干
  135: "slavic", 176: "slavic", 161: "slavic", 137: "slavic", 168: "slavic", 169: "slavic",
  174: "slavic", 165: "slavic", 133: "slavic", 134: "slavic", 155: "slavic", 247: "slavic",
  130: "slavic", 144: "slavic", 126: "slavic", 219: "slavic",
  // 土/希/匈/罗
  173: "tr", 136: "gr", 146: "gr", 147: "hu", 164: "ro", 157: "ro",
  // 阿拉伯语圈
  29: "ar", 0: "ar", 12: "ar", 41: "ar", 77: "ar", 60: "ar", 75: "ar", 197: "ar",
  // 东亚
  55: "zh", 61: "ja", 80: "ko",
};

export function langForNation(nationId?: number | null, name = ""): LangGroup {
  if (nationId != null && NATION_LANG[nationId]) return NATION_LANG[nationId];
  // 依据变音符号和字符特征推断语种（用于无 nation_id 的主帅/职员）
  if (/[ñÑ]/.test(name)) return "es";
  if (/[ãõÃÕçÇ]/.test(name) && /(ão|ões|inho|eira|alho|eiro|çalves|nho)\b/i.test(name)) return "pt";
  if (/[äöüßÄÖÜ]/.test(name)) return "de";
  if (/[øæåØÆÅðþÐÞ]/.test(name)) return "nordic";
  if (/[čćšžđłńśźżřěůČĆŠŽĐŁ]/.test(name)) return "slavic";
  if (/[ğışİĞŞ]/.test(name)) return "tr";
  if (/[ăâîșțşţ]/.test(name)) return "ro";
  if (/\b(van|der|den|ter|ten|de jong|de vries|bakker|visser)\b/i.test(name)) return "nl";
  if (/\b(di|della|dello|degli|rossi|ferrari|esposito|bianchi|romano|conti|ricci)\b/i.test(name)) return "it";
  if (/\b(de la|del|garcía|martínez|rodríguez|hernández|lópez|gonzález|pérez|sánchez)\b/i.test(name)) return "es";
  if (/\b(silva|santos|oliveira|pereira|ferreira|rodrigues|almeida|carvalho|fernandes|gonçalves)\b/i.test(name)) return "pt";
  return "en";
}

// 常见繁体字 -> 简体字转换表（兜底任何非 zh-cn 的维基数据中文标签）
const T2S_SRC =
  "萬與專業叢東絲兩嚴喪個豐臨為麗舉麼義烏樂喬習鄉書買亂爭於虧雲亞產畝親褻億僅從侖倉儀們價眾優夥會傴傘偉傳傷倀倫傖偽佇體餘佛作傭併來侖侶偵側僑儕儂侮侯侵便係促俄俊俎俏俐俑俗俘保俠信修俯俱俳俸俺俾倉個倍們倒倔倖倘候倚借倡倦倩倪倫倭偺債值傾偃假偈偉偌偎偏偕做停健側偵偶偷僂偸償傀傅傍傑傖傘備傚催傭傲傳債傷傾僂僅僉僊働像僑僕僖僚偽僬僭僨價僻儀億儆儉儐儒儘償優儲儷羅儺儼兒允元兄充兆兇先光克免兌兔兗黨兜兢入全兩八公六蘭共關興兵其具典茲養兼獸冀內岡冊再冒冕寫軍農冠冤冥冬馮冰沖決況冷凍凜凝幾凡鳳憑凱凰凳憑出擊函鑿刀分切刊刑劃列劉則剛創刪別刧刨利刪刮到制刷券剎刺刻刉劑剃削剋剌前剎剔剖剛剝劇剩剪副割創剽剿劃劇劈劉劊劑劍劌力功加劣助努劫勵勁勞劵効劾勁勃勇勉勳勒動勖勘務勛勝勞募勢勤勦勳勵勸勺勻勾勿包匆匈匍匏匐匕化北匙匝匠匡匣匪匯匱匹區醫匿十千升午卉半華協卑卒卓協單賣南博卜占卡盧鹵卦臥衛卻卬卷卸卹卻即卻廠厄廳歷厲壓厭厙廁廂厣廈廚廝廄去縣參叄雙反發叔取受變敘叛叟疊口古句另叨叩只叫召叭叮可台叱史右葉號司歎叻叼嘰吁吃各合吉吊吋同名后吏吐向吒嚇呂嗎君吝吞吟吠否吧噸吩含聽吭吮啟吱吳吵吸吹吻吼吾呀呂呃呆呈告員咼嗚呢周咒咕味呵呶呷呻呼命咀咄咆和咋和咎詠咐咒咔咕咖咧咨咩咪咫咬咯咱咳咸咻咽咿哀品哂哄哆哇哈哉員哢哥哦哨哩哪哭哮哲哳哺哼哽哿唁唄唆唇唉唏唐唑唔嘜唝嘮唣喚唧唪唬售唯唱唳唸唼唾啃啄商啊問啐啟啕啖啜啞啟啡啤啥啦嘖啪啫嗇囀啮囉啱啲嘵噅噆噇噈噂噊噋噌噍噎噏噐噑噒噓噔噕噖噗噘噙噚噛噜噝噞噟噠噡噢噣噤噥噦噧器噩噪噫噬噭噱噰噶噲噳噴噵噶噸噹噻噼噽噾噿嚀嚁嚂嚃嚄嚇嚈嚉嚊嚋嚌嚍嚎嚏嚐嚑嚒嚓嚔嚕嚖嚗嚘嚙嚚嚛嚜嚝嚞嚟嚠嚡嚢嚤嚥嚦嚧嚨嚩嚪嚫嚬嚭嚮霍嚰嚱嚲嚳嚴嚵嚶嚷嚸嚹嚺嚻嚼嚽嚾嚿囀囁囂囃囄囅囆囇囈囉囊囋囌囍囎囏囐囑囒囓囔囕囖";
// 精确的繁简高频字对（足坛人名、地名、维基标题常见繁体字）
const T2S_PAIRS: [string, string][] = [
  ["亞", "亚"], ["傑", "杰"], ["爾", "尔"], ["馬", "马"], ["羅", "罗"], ["奧", "奥"], ["薩", "萨"], ["達", "达"],
  ["維", "维"], ["萊", "莱"], ["蘇", "苏"], ["諾", "诺"], ["凱", "凯"], ["麥", "麦"], ["費", "费"], ["蘭", "兰"],
  ["盧", "卢"], ["韋", "韦"], ["漢", "汉"], ["喬", "乔"], ["邁", "迈"], ["萬", "万"], ["華", "华"], ["衛", "卫"],
  ["澤", "泽"], ["東", "东"], ["張", "张"], ["陳", "陈"], ["劉", "刘"], ["楊", "杨"], ["趙", "赵"], ["黃", "黄"],
  ["孫", "孙"], ["鄭", "郑"], ["謝", "谢"], ["鄧", "邓"], ["許", "许"], ["馮", "冯"], ["韓", "韩"], ["葉", "叶"],
  ["蔣", "蒋"], ["閻", "阎"], ["呂", "吕"], ["鍾", "钟"], ["譚", "谭"], ["陸", "陆"], ["賈", "贾"], ["顧", "顾"],
  ["賴", "赖"], ["龔", "龚"], ["龐", "庞"], ["莊", "庄"], ["嚴", "严"], ["齊", "齐"], ["龍", "龙"], ["國", "国"],
  ["偉", "伟"], ["強", "强"], ["輝", "辉"], ["軍", "军"], ["濤", "涛"], ["鵬", "鹏"], ["飛", "飞"], ["剛", "刚"],
  ["陽", "阳"], ["軒", "轩"], ["誠", "诚"], ["遠", "远"], ["駿", "骏"], ["賢", "贤"], ["榮", "荣"], ["興", "兴"],
  ["勝", "胜"], ["進", "进"], ["慶", "庆"], ["寶", "宝"], ["寧", "宁"], ["廣", "广"], ["雲", "云"], ["風", "风"],
  ["鋒", "锋"], ["錦", "锦"], ["銘", "铭"], ["銳", "锐"], ["錯", "错"], ["鎮", "镇"], ["鋼", "钢"], ["鐵", "铁"],
  ["銀", "银"], ["錫", "锡"], ["錢", "钱"], ["長", "长"], ["開", "开"], ["關", "关"], ["閩", "闽"], ["閣", "阁"],
  ["陰", "阴"], ["陣", "阵"], ["際", "际"], ["隊", "队"], ["階", "阶"], ["隨", "随"], ["險", "险"], ["隱", "隐"],
  ["隻", "只"], ["雙", "双"], ["雞", "鸡"], ["雜", "杂"], ["離", "离"], ["難", "难"], ["電", "电"], ["霧", "雾"],
  ["靜", "静"], ["響", "响"], ["頁", "页"], ["頂", "顶"], ["項", "项"], ["順", "顺"], ["須", "须"], ["領", "领"],
  ["頭", "头"], ["題", "题"], ["顏", "颜"], ["額", "额"], ["顯", "显"], ["飄", "飘"], ["飯", "饭"], ["飲", "饮"],
  ["飾", "饰"], ["館", "馆"], ["馳", "驰"], ["駁", "驳"], ["駐", "驻"], ["駕", "驾"], ["駒", "驹"], ["騎", "骑"],
  ["驗", "验"], ["驚", "惊"], ["體", "体"], ["髮", "发"], ["鬥", "斗"], ["鬧", "闹"], ["鬱", "郁"], ["魚", "鱼"],
  ["魯", "鲁"], ["鮑", "鲍"], ["鮮", "鲜"], ["鳥", "鸟"], ["鳳", "凤"], ["鳴", "鸣"], ["鴨", "鸭"], ["鴻", "鸿"],
  ["鵝", "鹅"], ["鶴", "鹤"], ["鷹", "鹰"], ["點", "点"], ["黨", "党"], ["齋", "斋"], ["齒", "齿"], ["齡", "龄"],
  ["龜", "龟"], ["貝", "贝"], ["貞", "贞"], ["負", "负"], ["財", "财"], ["貢", "贡"], ["貧", "贫"], ["貨", "货"],
  ["販", "贩"], ["貪", "贪"], ["貫", "贯"], ["責", "责"], ["貴", "贵"], ["貶", "贬"], ["買", "买"], ["貸", "贷"],
  ["貼", "贴"], ["貽", "贻"], ["貿", "贸"], ["賀", "贺"], ["資", "资"], ["賦", "赋"], ["質", "质"], ["賭", "赌"],
  ["賺", "赚"], ["賽", "赛"], ["贊", "赞"], ["贈", "赠"], ["贏", "赢"], ["趕", "赶"], ["趨", "趋"], ["躍", "跃"],
  ["車", "车"], ["軟", "软"], ["斬", "斩"], ["輩", "辈"], ["輪", "轮"], ["輯", "辑"], ["輸", "输"], ["轉", "转"],
  ["轟", "轰"], ["辭", "辞"], ["辯", "辩"], ["農", "农"], ["運", "运"], ["過", "过"], ["違", "违"], ["遙", "遥"],
  ["遜", "逊"], ["適", "适"], ["遲", "迟"], ["遷", "迁"], ["選", "选"], ["遺", "遗"], ["遼", "辽"], ["還", "还"],
  ["邊", "边"], ["邏", "逻"], ["鄰", "邻"], ["鄒", "邹"], ["鄔", "邬"], ["鄉", "乡"], ["醫", "医"], ["釋", "释"],
  ["針", "针"], ["釣", "钓"], ["鈍", "钝"], ["鈔", "钞"], ["鈕", "钮"], ["鈞", "钧"], ["鈴", "铃"], ["鈺", "钰"],
  ["錶", "表"], ["錄", "录"], ["錐", "锥"], ["錨", "锚"], ["鍛", "锻"], ["鍍", "镀"], ["鎖", "锁"], ["鎧", "铠"],
  ["鎬", "镐"], ["鏡", "镜"], ["鐘", "钟"], ["鑄", "铸"], ["鑑", "鉴"], ["鑒", "鉴"], ["鑽", "钻"], ["門", "门"],
  ["閃", "闪"], ["閉", "闭"], ["閏", "闰"], ["閑", "闲"], ["間", "间"], ["閔", "闵"], ["閘", "闸"], ["閥", "阀"],
  ["閨", "闺"], ["聞", "闻"], ["閱", "阅"], ["闊", "阔"], ["闡", "阐"], ["闢", "辟"], ["圖", "图"], ["團", "团"],
  ["園", "园"], ["圓", "圆"], ["圍", "围"], ["聖", "圣"], ["堅", "坚"], ["執", "执"], ["場", "场"], ["塊", "块"],
  ["塢", "坞"], ["墊", "垫"], ["墜", "坠"], ["墳", "坟"], ["壓", "压"], ["壘", "垒"], ["壞", "坏"], ["壯", "壮"],
  ["聲", "声"], ["壺", "壶"], ["壽", "寿"], ["夠", "够"], ["夢", "梦"], ["夥", "伙"], ["夾", "夹"], ["奪", "夺"],
  ["奮", "奋"], ["獎", "奖"], ["妝", "妆"], ["婦", "妇"], ["媽", "妈"], ["婁", "娄"], ["嬌", "娇"], ["嫻", "娴"],
  ["嬰", "婴"], ["學", "学"], ["實", "实"], ["審", "审"], ["寫", "写"], ["寬", "宽"], ["寵", "宠"], ["將", "将"],
  ["專", "专"], ["尋", "寻"], ["對", "对"], ["導", "导"], ["塵", "尘"], ["堯", "尧"], ["層", "层"], ["屬", "属"],
  ["崗", "岗"], ["島", "岛"], ["峽", "峡"], ["嵐", "岚"], ["嶺", "岭"], ["嶽", "岳"], ["巔", "巅"], ["帥", "帅"],
  ["師", "师"], ["帳", "帐"], ["帶", "带"], ["幟", "帜"], ["幣", "币"], ["幫", "帮"], ["幹", "干"], ["幾", "几"],
  ["庫", "库"], ["應", "应"], ["廟", "庙"], ["廢", "废"], ["廠", "厂"], ["廳", "厅"], ["異", "异"], ["棄", "弃"],
  ["彈", "弹"], ["歸", "归"], ["當", "当"], ["彥", "彦"], ["彫", "雕"], ["後", "后"], ["徑", "径"], ["從", "从"],
  ["復", "复"], ["徵", "征"], ["徹", "彻"], ["憶", "忆"], ["態", "态"], ["懷", "怀"], ["恆", "恒"], ["悅", "悦"],
  ["懸", "悬"], ["憫", "悯"], ["愛", "爱"], ["憂", "忧"], ["憲", "宪"], ["懇", "恳"], ["戀", "恋"], ["戰", "战"],
  ["戲", "戏"], ["戶", "户"], ["揚", "扬"], ["換", "换"], ["揮", "挥"], ["損", "损"], ["搖", "摇"], ["攝", "摄"],
  ["撫", "抚"], ["擊", "击"], ["擁", "拥"], ["擇", "择"], ["擔", "担"], ["據", "据"], ["擴", "扩"], ["擺", "摆"],
  ["擾", "扰"], ["攔", "拦"], ["攜", "携"], ["攤", "摊"], ["攬", "揽"], ["敗", "败"], ["敘", "叙"], ["數", "数"],
  ["敵", "敌"], ["斂", "敛"], ["斷", "断"], ["無", "无"], ["昇", "升"], ["時", "时"], ["晉", "晋"], ["晝", "昼"],
  ["暫", "暂"], ["曉", "晓"], ["曆", "历"], ["書", "书"], ["會", "会"], ["機", "机"], ["殺", "杀"], ["權", "权"],
  ["標", "标"], ["棟", "栋"], ["樹", "树"], ["橋", "桥"], ["檢", "检"], ["欄", "栏"], ["歐", "欧"], ["歡", "欢"],
  ["歲", "岁"], ["歷", "历"], ["殘", "残"], ["畢", "毕"], ["氣", "气"], ["湯", "汤"], ["決", "决"], ["沒", "没"],
  ["沖", "冲"], ["淺", "浅"], ["塗", "涂"], ["涼", "凉"], ["淵", "渊"], ["減", "减"], ["溫", "温"], ["準", "准"],
  ["溝", "沟"], ["滄", "沧"], ["滅", "灭"], ["滿", "满"], ["漁", "渔"], ["漣", "涟"], ["漲", "涨"], ["漸", "渐"],
  ["潔", "洁"], ["潛", "潜"], ["潤", "润"], ["濃", "浓"], ["濟", "济"], ["濱", "滨"], ["瀾", "澜"], ["灣", "湾"],
  ["靈", "灵"], ["災", "灾"], ["為", "为"], ["烏", "乌"], ["煙", "烟"], ["煥", "焕"], ["煩", "烦"], ["熱", "热"],
  ["燈", "灯"], ["燒", "烧"], ["營", "营"], ["燦", "灿"], ["爭", "争"], ["牆", "墙"], ["牽", "牵"], ["獨", "独"],
  ["獲", "获"], ["獵", "猎"], ["獸", "兽"], ["獻", "献"], ["瑪", "玛"], ["現", "现"], ["瑤", "瑶"], ["環", "环"],
  ["瓊", "琼"], ["產", "产"], ["甦", "苏"], ["畫", "画"], ["發", "发"], ["監", "监"], ["盤", "盘"], ["蓋", "盖"],
  ["盡", "尽"], ["眾", "众"], ["睜", "睁"], ["瞭", "了"], ["矯", "矫"], ["礦", "矿"], ["碼", "码"], ["碩", "硕"],
  ["確", "确"], ["礎", "础"], ["禮", "礼"], ["禪", "禅"], ["稱", "称"], ["種", "种"], ["穩", "稳"], ["積", "积"],
  ["競", "竞"], ["筆", "笔"], ["範", "范"], ["築", "筑"], ["簡", "简"], ["籃", "篮"], ["籌", "筹"], ["紅", "红"],
  ["納", "纳"], ["紐", "纽"], ["純", "纯"], ["紙", "纸"], ["級", "级"], ["紛", "纷"], ["細", "细"], ["紳", "绅"],
  ["紹", "绍"], ["終", "终"], ["組", "组"], ["結", "结"], ["絕", "绝"], ["絡", "络"], ["給", "给"], ["統", "统"],
  ["絲", "丝"], ["經", "经"], ["綜", "综"], ["綠", "绿"], ["綱", "纲"], ["網", "网"], ["綿", "绵"], ["緊", "紧"],
  ["緒", "绪"], ["線", "线"], ["練", "练"], ["織", "织"], ["繞", "绕"], ["繪", "绘"], ["繼", "继"], ["續", "续"],
  ["罰", "罚"], ["罷", "罢"], ["義", "义"], ["習", "习"], ["聯", "联"], ["聰", "聪"], ["職", "职"], ["聽", "听"],
  ["肅", "肃"], ["騰", "腾"], ["舉", "举"], ["舊", "旧"], ["艦", "舰"], ["艷", "艳"], ["藝", "艺"], ["節", "节"],
  ["蕭", "萧"], ["藍", "蓝"], ["處", "处"], ["虛", "虚"], ["號", "号"], ["衝", "冲"], ["裝", "装"], ["裏", "里"],
  ["補", "补"], ["製", "制"], ["複", "复"], ["襲", "袭"], ["見", "见"], ["規", "规"], ["視", "视"], ["親", "亲"],
  ["覺", "觉"], ["覽", "览"], ["觀", "观"], ["觸", "触"], ["計", "计"], ["訊", "讯"], ["討", "讨"], ["訓", "训"],
  ["記", "记"], ["設", "设"], ["訪", "访"], ["評", "评"], ["詞", "词"], ["詠", "咏"], ["試", "试"], ["詩", "诗"],
  ["話", "话"], ["誕", "诞"], ["該", "该"], ["詳", "详"], ["語", "语"], ["誤", "误"], ["說", "说"], ["請", "请"],
  ["諸", "诸"], ["讀", "读"], ["課", "课"], ["誰", "谁"], ["調", "调"], ["談", "谈"], ["誼", "谊"], ["謀", "谋"],
  ["謂", "谓"], ["謹", "谨"], ["證", "证"], ["識", "识"], ["譜", "谱"], ["譯", "译"], ["議", "议"], ["護", "护"],
  ["譽", "誉"], ["變", "变"], ["讓", "让"], ["讚", "赞"], ["豐", "丰"], ["豬", "猪"], ["貓", "猫"], ["約", "约"],
  ["紀", "纪"], ["倫", "伦"], ["傳", "传"], ["優", "优"], ["儲", "储"], ["儀", "仪"], ["億", "亿"], ["價", "价"],
  ["備", "备"], ["僅", "仅"], ["僑", "侨"], ["僕", "仆"], ["劍", "剑"], ["劇", "剧"], ["勳", "勋"], ["勵", "励"],
  ["勞", "劳"], ["勢", "势"], ["區", "区"], ["協", "协"], ["單", "单"], ["參", "参"], ["吳", "吴"], ["員", "员"],
  ["喚", "唤"], ["囉", "啰"], ["彌", "弥"], ["銅", "铜"], ["頌", "颂"], ["茲", "兹"], ["蓮", "莲"], ["甯", "宁"],
  ["賓", "宾"], ["岡", "冈"], ["來", "来"], ["與", "与"], ["們", "们"], ["個", "个"], ["於", "于"], ["這", "这"],
  ["動", "动"], ["問", "问"], ["樣", "样"], ["認", "认"], ["賣", "卖"], ["裡", "里"], ["邨", "村"], ["峯", "峰"],
  ["栢", "柏"], ["樑", "梁"], ["啓", "启"], ["啟", "启"], ["羣", "群"], ["衞", "卫"], ["臺", "台"], ["檯", "台"],
  ["颱", "台"], ["餘", "余"], ["鬆", "松"], ["迴", "回"], ["薑", "姜"], ["採", "采"], ["穀", "谷"], ["麵", "面"],
  ["乾", "干"], ["繫", "系"], ["係", "系"], ["緻", "致"], ["儘", "尽"], ["醜", "丑"], ["佈", "布"], ["佔", "占"],
  ["併", "并"], ["並", "并"], ["僱", "雇"], ["偽", "伪"], ["俠", "侠"], ["侶", "侣"], ["偵", "侦"], ["側", "侧"],
  ["傷", "伤"], ["傾", "倾"], ["債", "债"], ["傘", "伞"], ["傭", "佣"], ["僉", "佥"], ["償", "偿"], ["儷", "俪"],
  ["儼", "俨"], ["兒", "儿"], ["兌", "兑"], ["養", "养"], ["內", "内"], ["冊", "册"], ["況", "况"], ["凍", "冻"],
  ["凜", "凛"], ["憑", "凭"], ["鑿", "凿"], ["劃", "划"], ["則", "则"], ["創", "创"], ["刪", "删"], ["別", "别"],
  ["剎", "刹"], ["劑", "剂"], ["剋", "克"], ["剝", "剥"], ["勁", "劲"], ["務", "务"], ["勸", "劝"], ["匯", "汇"],
  ["卻", "却"], ["厲", "厉"], ["厭", "厌"], ["廈", "厦"], ["廚", "厨"], ["縣", "县"], ["疊", "叠"], ["歎", "叹"],
  ["嗎", "吗"], ["噸", "吨"], ["嗚", "呜"], ["囑", "嘱"], ["蕯", "萨"], ["廸", "迪"], ["連", "连"], ["鍅", "钫"],
  ["錒", "锕"], ["濶", "阔"], ["溈", "沩"], ["媄", "美"], ["夀", "寿"],
];
void T2S_SRC;

const T2S_MAP = new Map<string, string>();
for (const [t, s] of T2S_PAIRS) {
  if (t.length === 1 && s.length === 1 && t !== s) T2S_MAP.set(t, s);
}

export function toSimplified(text: string): string {
  let out = "";
  for (const ch of text) out += T2S_MAP.get(ch) || ch;
  return out;
}

// 去除拉丁变音符号（用于精确查找词典）
export function stripDiacritics(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[łŁ]/g, "l")
    .replace(/[øØ]/g, "o")
    .replace(/[æÆ]/g, "ae")
    .replace(/[œŒ]/g, "oe")
    .replace(/[ß]/g, "ss")
    .replace(/[ðÐđĐ]/g, "d")
    .replace(/[þÞ]/g, "th")
    .replace(/[ı]/g, "i")
    .replace(/[İ]/g, "I");
}

/* ---------- 中国球员拼音还原（nation_id === 55 未在维基命中时兜底） ---------- */
const CN_SURNAMES: Record<string, string> = {
  wang: "王", li: "李", zhang: "张", liu: "刘", chen: "陈", yang: "杨",
  huang: "黄", zhao: "赵", wu: "吴", zhou: "周", xu: "徐", sun: "孙",
  ma: "马", zhu: "朱", hu: "胡", guo: "郭", he: "何", lin: "林",
  gao: "高", luo: "罗", zheng: "郑", liang: "梁", xie: "谢", song: "宋",
  tang: "唐", han: "韩", cao: "曹", deng: "邓", feng: "冯", zeng: "曾",
  peng: "彭", xiao: "肖", cai: "蔡", pan: "潘", tian: "田", dong: "董",
  yuan: "袁", yu: "于", ye: "叶", jiang: "蒋", du: "杜", su: "苏",
  wei: "魏", cheng: "程", lv: "吕", lyu: "吕", lu: "卢", ding: "丁",
  ren: "任", shen: "沈", yao: "姚", fu: "傅", zhong: "钟", tan: "谭",
  cui: "崔", fan: "范", fang: "方", shi: "石", xiong: "熊", meng: "孟",
  qin: "秦", yan: "严", xue: "薛", hou: "侯", lei: "雷", bai: "白",
  long: "龙", duan: "段", hao: "郝", kong: "孔", shao: "邵", mao: "毛",
  chang: "常", wan: "万", gu: "顾", lai: "赖", kang: "康", yin: "尹",
  qian: "钱", dai: "戴", zou: "邹", yi: "易", niu: "牛", bi: "毕",
  ge: "葛", qi: "齐", an: "安", jin: "金", huo: "霍", bian: "边",
  wen: "温", zhuang: "庄", ji: "季", ruan: "阮", bao: "鲍", miao: "苗",
  you: "游", tao: "陶", tong: "童", qiu: "邱", hou2: "侯", ni: "倪",
  mo: "莫", gong: "龚", pang: "庞", mei: "梅", qiao: "乔", sheng: "盛",
  liao: "廖", xing: "邢", pei: "裴", jia: "贾", wei2: "韦", xue2: "薛",
  zhan: "詹", guan: "关", yan2: "颜", meng2: "蒙", ke: "柯", chai: "柴",
  jiao: "焦", zhang2: "章", lian: "连", bao2: "包", kuai: "蒯", ai: "艾",
  ba: "巴", bu: "卜", cen: "岑", cong: "丛", dou: "窦", geng: "耿",
  gou: "苟", gui: "桂", hong: "洪", hua: "华", hui: "惠", jian: "简",
  jing: "景", ju: "鞠", kan: "阚", kui: "奎", lang: "郎", leng: "冷",
  ling: "凌", lou: "楼", luan: "栾", mai: "麦", man: "满", mi: "米",
  min: "闵", mu: "穆", na: "那", ning: "宁", ou: "欧", pu: "蒲",
  qu: "曲", quan: "全", rao: "饶", rong: "荣", sha: "沙", shan: "单",
  shang: "商", she: "佘", shu: "舒", si: "司", sui: "隋", teng: "滕",
  tu: "涂", weng: "翁", xi: "席", xia: "夏", xian: "冼", xiang: "向",
  xin: "辛", xun: "荀", ying: "应", yong: "雍", yue: "岳", yun: "云",
  zang: "臧", zhai: "翟", zhi: "支", zhuo: "卓", zi: "訾", zong: "宗",
  zu: "祖", zuo: "左", ouyang: "欧阳", sima: "司马", shangguan: "上官", zhuge: "诸葛",
  murong: "慕容", abdu: "阿布都", abudu: "阿布都", buyi: "布衣", erfan: "叶尔凡",
};

const CN_SYLLABLES: Record<string, string> = {
  a: "阿", ai: "艾", an: "安", ang: "昂", ao: "奥",
  ba: "巴", bai: "柏", ban: "班", bang: "邦", bao: "宝", bei: "北", ben: "本", beng: "崩",
  bi: "必", bian: "边", biao: "标", bie: "别", bin: "斌", bing: "兵", bo: "博", bu: "布",
  ca: "擦", cai: "才", can: "灿", cang: "仓", cao: "曹", ce: "策", cen: "岑", ceng: "曾",
  cha: "查", chai: "柴", chan: "禅", chang: "昌", chao: "超", che: "彻", chen: "晨", cheng: "诚",
  chi: "驰", chong: "冲", chou: "筹", chu: "楚", chuai: "揣", chuan: "川", chuang: "创",
  chui: "垂", chun: "春", chuo: "绰", ci: "辞", cong: "聪", cou: "凑", cu: "促", cuan: "攒",
  cui: "萃", cun: "存", cuo: "措",
  da: "达", dai: "代", dan: "丹", dang: "当", dao: "道", de: "德", dei: "得", deng: "登",
  di: "迪", dian: "典", diao: "雕", die: "迭", ding: "鼎", diu: "丢", dong: "东", dou: "斗",
  du: "都", duan: "端", dui: "对", dun: "盾", duo: "多",
  e: "尔", en: "恩", er: "尔",
  fa: "发", fan: "凡", fang: "方", fei: "飞", fen: "奋", feng: "峰", fo: "佛", fou: "否", fu: "福",
  ga: "嘎", gai: "盖", gan: "干", gang: "刚", gao: "高", ge: "戈", gei: "给", gen: "根", geng: "庚",
  gong: "功", gou: "构", gu: "古", gua: "瓜", guai: "乖", guan: "冠", guang: "光", gui: "桂",
  gun: "滚", guo: "国",
  ha: "哈", hai: "海", han: "涵", hang: "航", hao: "浩", he: "和", hei: "黑", hen: "恒", heng: "恒",
  hong: "宏", hou: "厚", hu: "虎", hua: "华", huai: "怀", huan: "欢", huang: "煌", hui: "辉",
  hun: "混", huo: "霍",
  ji: "吉", jia: "嘉", jian: "健", jiang: "江", jiao: "骄", jie: "杰", jin: "锦", jing: "景",
  jiong: "炯", jiu: "久", ju: "聚", juan: "隽", jue: "决", jun: "俊",
  ka: "卡", kai: "凯", kan: "侃", kang: "康", kao: "考", ke: "科", ken: "肯", keng: "铿",
  kong: "空", kou: "扣", ku: "酷", kua: "夸", kuai: "快", kuan: "宽", kuang: "旷", kui: "魁",
  kun: "坤", kuo: "阔",
  la: "拉", lai: "来", lan: "兰", lang: "朗", lao: "劳", le: "乐", lei: "磊", leng: "冷",
  li: "力", lia: "俩", lian: "连", liang: "亮", liao: "辽", lie: "烈", lin: "林", ling: "凌",
  liu: "柳", long: "龙", lou: "楼", lu: "陆", lv: "律", lyu: "律", luan: "峦", lue: "略",
  lun: "伦", luo: "洛",
  ma: "马", mai: "迈", man: "满", mang: "芒", mao: "茂", me: "默", mei: "梅", men: "门", meng: "猛",
  mi: "米", mian: "勉", miao: "淼", mie: "灭", min: "敏", ming: "明", miu: "缪", mo: "默",
  mou: "谋", mu: "木",
  na: "纳", nai: "乃", nan: "楠", nang: "囊", nao: "闹", ne: "讷", nei: "内", nen: "嫩", neng: "能",
  ni: "尼", nian: "年", niang: "酿", niao: "鸟", nie: "涅", nin: "宁", ning: "宁", niu: "牛",
  nong: "农", nu: "努", nv: "女", nuan: "暖", nue: "略", nuo: "诺",
  o: "欧", ou: "欧",
  pa: "帕", pai: "派", pan: "攀", pang: "庞", pao: "跑", pei: "培", pen: "盆", peng: "鹏",
  pi: "匹", pian: "偏", piao: "飘", pie: "撇", pin: "品", ping: "平", po: "破", pou: "剖", pu: "普",
  qi: "奇", qia: "恰", qian: "谦", qiang: "强", qiao: "乔", qie: "切", qin: "钦", qing: "青",
  qiong: "琼", qiu: "秋", qu: "曲", quan: "泉", que: "确", qun: "群",
  ran: "然", rang: "让", rao: "饶", re: "热", ren: "仁", reng: "仍", ri: "日", rong: "荣",
  rou: "柔", ru: "如", ruan: "阮", rui: "锐", run: "润", ruo: "若",
  sa: "萨", sai: "赛", san: "三", sang: "桑", sao: "扫", se: "瑟", sen: "森", seng: "僧",
  sha: "沙", shai: "筛", shan: "山", shang: "尚", shao: "少", she: "社", shen: "申", sheng: "胜",
  shi: "世", shou: "守", shu: "书", shua: "刷", shuai: "帅", shuan: "栓", shuang: "爽",
  shui: "水", shun: "顺", shuo: "硕", si: "思", song: "松", sou: "搜", su: "苏", suan: "算",
  sui: "岁", sun: "孙", suo: "索",
  ta: "塔", tai: "泰", tan: "谭", tang: "堂", tao: "涛", te: "特", teng: "腾",
  ti: "提", tian: "天", tiao: "条", tie: "铁", ting: "霆", tong: "通", tou: "头",
  tu: "图", tuan: "团", tui: "推", tun: "屯", tuo: "拓",
  wa: "瓦", wai: "外", wan: "万", wang: "旺", wei: "伟", wen: "文", weng: "翁", wo: "沃", wu: "武",
  xi: "希", xia: "夏", xian: "贤", xiang: "翔", xiao: "晓", xie: "协", xin: "鑫", xing: "星",
  xiong: "雄", xiu: "修", xu: "旭", xuan: "轩", xue: "学", xun: "勋",
  ya: "亚", yan: "彦", yang: "阳", yao: "耀", ye: "业", yi: "毅", yin: "银", ying: "英",
  yo: "约", yong: "勇", you: "友", yu: "宇", yuan: "远", yue: "越", yun: "云",
  za: "扎", zai: "载", zan: "赞", zang: "藏", zao: "造", ze: "泽", zei: "泽", zen: "怎", zeng: "增",
  zha: "扎", zhai: "斋", zhan: "展", zhang: "章", zhao: "钊", zhe: "哲", zhen: "振", zheng: "正",
  zhi: "志", zhong: "忠", zhou: "洲", zhu: "柱", zhua: "抓", zhuai: "拽", zhuan: "专", zhuang: "壮",
  zhui: "追", zhun: "准", zhuo: "卓", zi: "子", zong: "宗", zou: "邹", zu: "祖", zuan: "钻",
  zui: "最", zun: "尊", zuo: "左",
};

const CN_SYLLABLE_KEYS = Object.keys(CN_SYLLABLES).sort((a, b) => b.length - a.length);

function splitPinyin(word: string): string[] | null {
  const s = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!s) return null;
  const memo = new Map<number, string[] | null>();
  function dfs(pos: number): string[] | null {
    if (pos === s.length) return [];
    if (memo.has(pos)) return memo.get(pos)!;
    for (const key of CN_SYLLABLE_KEYS) {
      if (s.startsWith(key, pos)) {
        const rest = dfs(pos + key.length);
        if (rest) {
          const res = [key, ...rest];
          memo.set(pos, res);
          return res;
        }
      }
    }
    memo.set(pos, null);
    return null;
  }
  return dfs(0);
}

function transliterateChinesePinyin(name: string): string | null {
  const cleaned = stripDiacritics(name).trim();
  const parts = cleaned.split(/[\s-]+/).filter(Boolean);
  if (parts.length < 2) return null;
  // FM 中超球员通常为 "Surname Givenname"（如 "Wang Dalei" / "Wu Lei" / "Zhang Yuning"）
  const firstLow = parts[0].toLowerCase();
  const lastLow = parts[parts.length - 1].toLowerCase();
  let surname = CN_SURNAMES[firstLow];
  let givenParts = parts.slice(1);
  if (!surname && CN_SURNAMES[lastLow] && parts.length === 2) {
    surname = CN_SURNAMES[lastLow];
    givenParts = [parts[0]];
  }
  if (!surname) return null;
  const givenChars: string[] = [];
  for (const gp of givenParts) {
    const syls = splitPinyin(gp);
    if (!syls || syls.length > 3) return null;
    for (const sy of syls) givenChars.push(CN_SYLLABLES[sy]);
  }
  if (!givenChars.length || givenChars.length > 3) return null;
  return surname + givenChars.join("");
}

/* ---------- 韩国姓氏与常见名 ---------- */
const KO_SURNAMES: Record<string, string> = {
  kim: "金", lee: "李", yi: "李", park: "朴", bak: "朴", choi: "崔",
  choe: "崔", jung: "郑", jeong: "郑", chung: "郑", kang: "姜", gang: "姜",
  cho: "赵", jo: "赵", yoon: "尹", yun: "尹", jang: "张", chang: "张",
  lim: "林", im: "林", han: "韩", shin: "申", sin: "申", seo: "徐",
  suh: "徐", kwon: "权", gwon: "权", hwang: "黄", ahn: "安", an: "安",
  song: "宋", yoo: "柳", yu: "柳", hong: "洪", jeon: "全", chun: "全",
  go: "高", ko: "高", moon: "文", mun: "文", yang: "梁", son: "孙",
  bae: "裴", baek: "白", paek: "白", heo: "许", hur: "许", nam: "南",
  sim: "沈", shim: "沈", noh: "卢", roh: "卢", ha: "河", kwak: "郭",
  seong: "成", sung: "成", cha: "车", joo: "朱", woo: "禹", koo: "具",
  min: "闵", ryu: "柳", oh: "吴", paik: "白", seol: "薛", um: "严",
  eom: "严", won: "元", byeon: "边",
};

const KO_SYL: Record<string, string> = {
  min: "敏", jae: "在", heung: "兴", hee: "喜", chan: "灿", sung: "成",
  seong: "成", kang: "刚", in: "仁", beom: "范", bum: "范", hyun: "贤",
  hyeon: "贤", woo: "宇", jun: "俊", joon: "俊", ho: "浩", jin: "镇",
  soo: "洙", su: "洙", young: "永", yeong: "永", hyuk: "赫", hyeok: "赫",
  tae: "泰", dong: "东", won: "元", seok: "锡", suk: "锡", ki: "基",
  gi: "基", kyung: "庆", gyeong: "庆", sang: "相", yong: "勇", hwan: "焕",
  hoon: "勋", hun: "勋", joo: "周", ju: "周", bin: "彬", seo: "瑞",
  ji: "智", han: "汉", kyoo: "圭", gyu: "圭", kyu: "圭", chul: "哲",
  cheol: "哲", il: "一", eui: "义", ui: "义", jo: "助", yeon: "妍",
  sik: "植", shik: "植", dae: "大", gun: "建", geon: "建", jang: "章",
  byeong: "炳", byung: "炳", seung: "昇", do: "道", yun: "允", yoon: "允",
};

function transliterateKorean(name: string): string | null {
  const parts = stripDiacritics(name).trim().split(/[\s-]+/).filter(Boolean);
  if (parts.length < 2) return null;
  const s1 = KO_SURNAMES[parts[0].toLowerCase()];
  if (!s1) return null;
  const rest = parts.slice(1).map((p) => KO_SYL[p.toLowerCase()] || transliterateToken(p, "en"));
  return s1 + rest.join("");
}

/* ---------- 高频足坛人名/姓氏/连词标准大陆中文词典 ---------- */
const COMMON_WORDS: Record<string, string> = {
  de: "德", da: "达", do: "多", dos: "多斯", das: "达斯", del: "德尔",
  della: "德拉", dello: "德洛", degli: "德利", di: "迪", van: "范", von: "冯",
  der: "德尔", den: "登", ten: "滕", ter: "特尔", te: "特", la: "拉",
  le: "勒", el: "埃尔", al: "阿尔", ben: "本", bin: "本", ibn: "伊本",
  san: "圣", sao: "圣", saint: "圣", st: "圣", jr: "小", junior: "儒尼奥尔",
  filho: "菲略", neto: "内托", aaron: "阿隆", abdul: "阿卜杜勒", abel: "阿贝尔", abraham: "亚伯拉罕",
  adam: "亚当", adama: "阿达马", adrian: "阿德里安", adrien: "阿德里安", afonso: "阿方索", agustin: "阿古斯丁",
  ahmed: "艾哈迈德", aidan: "艾丹", aitor: "艾托尔", alain: "阿兰", alan: "阿兰", albert: "阿尔伯特",
  alberto: "阿尔贝托", alejandro: "亚历杭德罗", aleksandar: "亚历山大", aleksandr: "亚历山大", alessandro: "亚历山德罗", alessio: "阿莱西奥",
  alex: "亚历克斯", alexander: "亚历山大", alexandre: "亚历山大", alexis: "阿莱克西斯", alfie: "阿尔菲", alfonso: "阿方索",
  alfred: "阿尔弗雷德", alfredo: "阿尔弗雷多", ali: "阿里", allan: "阿兰", alvaro: "阿尔瓦罗", amadou: "阿马杜",
  amar: "阿马尔", amine: "阿明", ander: "安德尔", anders: "安德斯", andre: "安德烈", andrea: "安德烈亚",
  andreas: "安德烈亚斯", andrei: "安德烈", andres: "安德烈斯", andrew: "安德鲁", andrey: "安德烈", andy: "安迪",
  angel: "安赫尔", angelo: "安杰洛", anthony: "安东尼", antoine: "安托万", anton: "安东", antoni: "安东尼",
  antonio: "安东尼奥", arda: "阿尔达", ari: "阿里", arjen: "阿尔扬", armando: "阿曼多", arnaud: "阿诺",
  arne: "阿内", arnold: "阿诺德", arthur: "阿图尔", artur: "阿图尔", arturo: "阿图罗", ashley: "阿什利",
  axel: "阿克塞尔", ayoub: "阿尤布", baptiste: "巴蒂斯特", barry: "巴里", bart: "巴特", bastian: "巴斯蒂安",
  bastien: "巴斯蒂安", benjamin: "本杰明", benny: "本尼", bernard: "贝尔纳", bernardo: "贝尔纳多", bilal: "比拉勒",
  billy: "比利", bjorn: "比约恩", bob: "鲍勃", bobby: "博比", boris: "鲍里斯", borja: "博尔哈",
  boubacar: "布巴卡尔", brad: "布拉德", bradley: "布拉德利", brahim: "布拉希姆", bram: "布拉姆", brandon: "布兰登",
  brian: "布莱恩", bruno: "布鲁诺", bryan: "布莱恩", caio: "凯奥", caleb: "凯莱布", callum: "卡勒姆",
  cameron: "卡梅伦", carl: "卡尔", carlo: "卡洛", carlos: "卡洛斯", casper: "卡斯珀", cedric: "塞德里克",
  cesar: "塞萨尔", charles: "查尔斯", charlie: "查理", cheick: "谢克", chris: "克里斯", christian: "克里斯蒂安",
  christoph: "克里斯托夫", christophe: "克里斯托夫", christopher: "克里斯托弗", claudio: "克劳迪奥", clement: "克莱芒", colin: "科林",
  conor: "康纳", connor: "康纳", corentin: "科朗坦", craig: "克雷格", cristian: "克里斯蒂安", cristiano: "克里斯蒂亚诺",
  curtis: "柯蒂斯", cyril: "西里尔", daan: "丹", damian: "达米安", damien: "达米安", dan: "丹",
  dani: "达尼", daniel: "丹尼尔", daniele: "达尼埃莱", danilo: "达尼洛", danny: "丹尼", dario: "达里奥",
  darius: "达里乌斯", darren: "达伦", dave: "戴夫", david: "大卫", davide: "达维德", dean: "迪恩",
  dejan: "德扬", denis: "丹尼斯", dennis: "丹尼斯", derek: "德里克", diego: "迭戈", dimitri: "迪米特里",
  diogo: "迪奥戈", dirk: "迪克", domenico: "多梅尼科", dominic: "多米尼克", dominik: "多米尼克", dominique: "多米尼克",
  donald: "唐纳德", douglas: "道格拉斯", duarte: "杜阿尔特", duncan: "邓肯", dusan: "杜尚", dylan: "迪伦",
  eddie: "埃迪", edgar: "埃德加", edin: "埃丁", edinson: "埃丁森", edouard: "爱德华", edu: "埃杜",
  eduardo: "爱德华多", edward: "爱德华", edwin: "埃德温", elias: "埃利亚斯", elliot: "埃利奥特", elliott: "埃利奥特",
  ellis: "埃利斯", emanuel: "埃马努埃尔", emanuele: "埃马努埃莱", emil: "埃米尔", emile: "埃米尔", emiliano: "埃米利亚诺",
  emilio: "埃米利奥", emmanuel: "埃马纽埃尔", emre: "埃姆雷", enrico: "恩里科", enrique: "恩里克", enzo: "恩佐",
  eric: "埃里克", erik: "埃里克", erling: "埃尔林", ernesto: "埃内斯托", esteban: "埃斯特万", ethan: "伊桑",
  etienne: "艾蒂安", eugene: "尤金", evan: "埃文", ezra: "埃兹拉", fabian: "法比安", fabien: "法比安",
  fabio: "法比奥", fabrizio: "法布里齐奥", facundo: "法昆多", federico: "费德里科", felipe: "费利佩", felix: "菲利克斯",
  fernando: "费尔南多", filip: "菲利普", filipe: "菲利佩", filippo: "菲利波", finn: "芬恩", flavio: "弗拉维奥",
  florent: "弗洛朗", florian: "弗洛里安", fran: "弗兰", francesco: "弗朗切斯科", francis: "弗朗西斯", francisco: "弗朗西斯科",
  franck: "弗兰克", franco: "弗朗科", francois: "弗朗索瓦", frank: "弗兰克", frankie: "弗兰基", franz: "弗朗茨",
  fraser: "弗雷泽", fred: "弗雷德", frederic: "弗雷德里克", frederick: "弗雷德里克", frederik: "弗雷德里克", fredrik: "弗雷德里克",
  gabriel: "加布里埃尔", gabriele: "加布里埃莱", gael: "加埃尔", gareth: "加雷斯", gary: "加里", gaston: "加斯顿",
  gavin: "加文", geoff: "杰夫", geoffrey: "杰弗里", georg: "格奥尔格", george: "乔治", georges: "乔治",
  gerard: "杰拉德", gerardo: "赫拉尔多", german: "赫尔曼", giacomo: "贾科莫", gianluca: "詹卢卡", gianluigi: "詹路易吉",
  gianmarco: "詹马尔科", gianni: "詹尼", gil: "吉尔", gilbert: "吉尔伯特", gilberto: "吉尔伯托", gilles: "吉勒",
  giorgio: "焦尔乔", giovanni: "乔瓦尼", giulio: "朱利奥", giuseppe: "朱塞佩", glen: "格伦", glenn: "格伦",
  goncalo: "贡萨洛", gonzalo: "贡萨洛", goran: "戈兰", gordon: "戈登", graham: "格雷厄姆", grant: "格兰特",
  greg: "格雷格", gregoire: "格雷瓜尔", gregor: "格雷戈尔", gregory: "格雷戈里", guido: "圭多", guillaume: "纪尧姆",
  guillem: "吉列姆", guillermo: "吉列尔莫", guilherme: "吉列尔梅", gustav: "古斯塔夫", gustavo: "古斯塔沃", guy: "盖伊",
  hakim: "哈基姆", hamza: "哈姆扎", hans: "汉斯", harald: "哈拉尔德", haris: "哈里斯", harold: "哈罗德",
  harrison: "哈里森", harry: "哈里", harvey: "哈维", hasan: "哈桑", hassan: "哈桑", hector: "埃克托尔",
  heiko: "海科", heinrich: "海因里希", helmut: "赫尔穆特", hendrik: "亨德里克", henri: "亨利", henrik: "亨里克",
  henrique: "恩里克", henry: "亨利", herbert: "赫伯特", herman: "赫尔曼", hernan: "埃尔南", herve: "埃尔韦",
  hicham: "希沙姆", holger: "霍尔格", howard: "霍华德", hugo: "乌戈", iago: "伊阿戈", ian: "伊恩",
  ibrahim: "易卜拉欣", ibrahima: "易卜拉欣马", idrissa: "伊德里萨", ignacio: "伊格纳西奥", igor: "伊戈尔", iker: "伊克尔",
  ilia: "伊利亚", ilya: "伊利亚", ilyas: "伊利亚斯", imanol: "伊马诺尔", inaki: "伊尼亚基", inigo: "伊尼戈",
  ioannis: "扬尼斯", ion: "扬", isaac: "艾萨克", ismael: "伊斯梅尔", ismail: "伊斯梅尔", ismaila: "伊斯梅拉",
  issa: "伊萨", ivan: "伊万", ivica: "伊维察", ivo: "伊沃", jacek: "亚采克", jack: "杰克",
  jackson: "杰克逊", jacob: "雅各布", jacopo: "雅科波", jacques: "雅克", jaime: "海梅", jake: "杰克",
  jakob: "雅各布", jakub: "雅库布", jamal: "贾马尔", james: "詹姆斯", jamie: "杰米", jan: "扬",
  jannik: "扬尼克", jannis: "扬尼斯", jared: "贾里德", jaroslav: "雅罗斯拉夫", jason: "杰森", javi: "哈维",
  javier: "哈维尔", jay: "杰伊", jayden: "杰登", jean: "让", jeff: "杰夫", jeffrey: "杰弗里",
  jelle: "耶勒", jens: "延斯", jeremy: "杰里米", jeroen: "耶伦", jerome: "热罗姆", jesse: "杰西",
  jesus: "赫苏斯", jim: "吉姆", jimmy: "吉米", joachim: "约阿希姆", joao: "若昂", joaquin: "华金",
  joe: "乔", joel: "若埃尔", joep: "约普", joey: "乔伊", johan: "约翰", johann: "约翰",
  johannes: "约翰内斯", john: "约翰", johnny: "约翰尼", jon: "洪", jonah: "乔纳", jonas: "约纳斯",
  jonatan: "霍纳坦", jonathan: "乔纳森", jonny: "乔尼", joost: "约斯特", jordan: "乔丹", jordi: "霍尔迪",
  jorge: "豪尔赫", joris: "约里斯", jose: "何塞", josef: "约瑟夫", josep: "何塞普", joseph: "约瑟夫",
  josh: "乔什", joshua: "约书亚", josip: "约西普", josue: "若苏埃", juan: "胡安", juanfran: "胡安弗兰",
  juanma: "胡安马", jude: "裘德", jules: "儒勒", julian: "胡利安", julien: "朱利安", julio: "胡里奥",
  julius: "尤利乌斯", jurgen: "尤尔根", justin: "贾斯汀", kai: "凯", kalidou: "卡利杜", kamal: "卡迈勒",
  kamil: "卡米尔", karim: "卡里姆", karl: "卡尔", kasper: "卡斯珀", keith: "基思", kelly: "凯利",
  kelvin: "凯尔文", ken: "肯", kenneth: "肯尼斯", kenny: "肯尼", kerem: "凯雷姆", kevin: "凯文",
  khalid: "哈立德", kieran: "基兰", kike: "基克", kilian: "基利安", killian: "基利安", klaus: "克劳斯",
  koen: "科恩", konrad: "康拉德", kostas: "科斯塔斯", kristian: "克里斯蒂安", kristoffer: "克里斯托弗", kurt: "库尔特",
  kyle: "凯尔", kylian: "基利安", lamin: "拉明", lamine: "拉明", lars: "拉尔斯", lasse: "拉塞",
  laurent: "洛朗", lautaro: "劳塔罗", lawrence: "劳伦斯", leander: "莱安德", leandro: "莱安德罗", lee: "李",
  lennart: "伦纳特", lenny: "莱尼", leo: "莱奥", leon: "莱昂", leonard: "莱昂纳德", leonardo: "莱昂纳多",
  leonel: "莱昂内尔", leopold: "利奥波德", leroy: "勒鲁瓦", levi: "利维", lewis: "刘易斯", liam: "利亚姆",
  lilian: "利利安", linus: "利努斯", lionel: "利昂内尔", lloyd: "劳埃德", loic: "洛伊克", loren: "洛伦",
  lorenzo: "洛伦佐", loris: "洛里斯", louis: "路易", luc: "吕克", luca: "卢卡", lucas: "卢卡斯",
  luciano: "卢西亚诺", ludovic: "吕多维克", luis: "路易斯", luiz: "路易斯", luka: "卢卡", lukas: "卢卡斯",
  lukasz: "卢卡什", luke: "卢克", maarten: "马尔滕", mads: "马兹", mahmoud: "马哈茂德", malcolm: "马尔科姆",
  malik: "马利克", mamadou: "马马杜", manu: "马努", manuel: "曼努埃尔", marc: "马克", marcel: "马塞尔",
  marcelo: "马塞洛", marcin: "马尔钦", marco: "马尔科", marcos: "马科斯", marcus: "马库斯", marek: "马雷克",
  mariano: "马里亚诺", marin: "马林", mario: "马里奥", marius: "马里乌斯", mark: "马克", marko: "马尔科",
  markus: "马库斯", marlon: "马龙", martin: "马丁", martim: "马蒂姆", marvin: "马文", mason: "梅森",
  massimiliano: "马西米利亚诺", massimo: "马西莫", matej: "马泰", mateo: "马特奥", mateus: "马特乌斯", mateusz: "马特乌什",
  matheus: "马特乌斯", mathias: "马蒂亚斯", mathieu: "马蒂厄", matias: "马蒂亚斯", mats: "马茨", matt: "马特",
  matteo: "马特奥", matthew: "马修", matthias: "马蒂亚斯", matthijs: "马泰斯", matthieu: "马蒂厄", mattia: "马蒂亚",
  maurice: "莫里斯", mauricio: "毛里西奥", maurizio: "毛里齐奥", mauro: "毛罗", max: "马克斯", maxence: "马克桑斯",
  maxim: "马克西姆", maxime: "马克西姆", maximilian: "马克西米利安", maximiliano: "马克西米利亚诺", mees: "梅斯", mehdi: "迈赫迪",
  mehmet: "穆罕默德", melvin: "梅尔文", mert: "梅尔特", michael: "迈克尔", michal: "米哈乌", michel: "米歇尔",
  michele: "米凯莱", mick: "米克", mickael: "米卡埃尔", miguel: "米格尔", mika: "米卡", mikael: "米卡埃尔",
  mike: "迈克", mikel: "米克尔", mikkel: "米克尔", milan: "米兰", miles: "迈尔斯", milos: "米洛什",
  mirko: "米尔科", miroslav: "米罗斯拉夫", mitchell: "米切尔", mo: "莫", mohamed: "穆罕默德", mohammad: "穆罕默德",
  mohammed: "穆罕默德", morgan: "摩根", moritz: "莫里茨", moses: "摩西", moussa: "穆萨", muhammad: "穆罕默德",
  murat: "穆拉特", mustafa: "穆斯塔法", nabil: "纳比勒", nacho: "纳乔", nadir: "纳迪尔", nahuel: "纳韦尔",
  nathan: "内森", nathaniel: "纳撒尼尔", neil: "尼尔", nelson: "内尔松", nemanja: "内马尼亚", nestor: "内斯托尔",
  niall: "尼亚尔", niccolo: "尼科洛", nicholas: "尼古拉斯", nick: "尼克", nicky: "尼基", nico: "尼科",
  nicola: "尼古拉", nicolai: "尼古拉", nicolas: "尼古拉斯", nicolo: "尼科洛", niels: "尼尔斯", nik: "尼克",
  niklas: "尼克拉斯", niko: "尼科", nikola: "尼古拉", nikolai: "尼古拉", nikolas: "尼古拉斯", nikos: "尼科斯",
  nils: "尼尔斯", noah: "诺亚", noel: "诺埃尔", nolan: "诺兰", norbert: "诺伯特", norman: "诺曼",
  nuno: "努诺", ole: "奥莱", oleg: "奥列格", oleksandr: "亚历山大", oliver: "奥利弗", olivier: "奥利维耶",
  ollie: "奥利", omar: "奥马尔", omer: "厄梅尔", onur: "奥努尔", oriol: "奥里奥尔", oscar: "奥斯卡",
  oskar: "奥斯卡", osman: "奥斯曼", otavio: "奥塔维奥", otto: "奥托", ousmane: "奥斯曼", owen: "欧文",
  pablo: "巴勃罗", paco: "帕科", paddy: "帕迪", paolo: "保罗", pape: "帕佩", pascal: "帕斯卡尔",
  pat: "帕特", patric: "帕特里克", patricio: "帕特里西奥", patrick: "帕特里克", patrik: "帕特里克", paul: "保罗",
  paulinho: "保利尼奥", paulo: "保罗", pavel: "帕维尔", pawel: "帕维尔", pedro: "佩德罗", pep: "佩普",
  pepe: "佩佩", pepijn: "佩派恩", per: "佩尔", percy: "珀西", peter: "彼得", petr: "彼得",
  phil: "菲尔", philip: "菲利普", philipp: "菲利普", philippe: "菲利普", phillip: "菲利普", pier: "皮埃尔",
  piero: "皮耶罗", pierre: "皮埃尔", pietro: "彼得罗", piotr: "彼得", pol: "波尔", quentin: "昆坦",
  quincy: "昆西", quinten: "昆滕", rachid: "拉希德", rade: "拉德", rafael: "拉斐尔", raffaele: "拉斐莱",
  rainer: "赖纳", ralf: "拉尔夫", ralph: "拉尔夫", rami: "拉米", ramon: "拉蒙", ramy: "拉米",
  raphael: "拉斐尔", rasmus: "拉斯穆斯", raul: "劳尔", ray: "雷", rayan: "拉扬", raymond: "雷蒙德",
  reece: "里斯", remi: "雷米", remy: "雷米", renan: "雷南", renato: "雷纳托", rene: "勒内",
  rhys: "里斯", ricardo: "里卡多", riccardo: "里卡多", richard: "理查德", rick: "里克", ricky: "里基",
  riley: "赖利", rio: "里奥", rob: "罗布", robbie: "罗比", robert: "罗伯特", roberto: "罗伯托",
  robin: "罗宾", rocco: "罗科", rodrigo: "罗德里戈", roger: "罗杰", roland: "罗兰", romain: "罗曼",
  roman: "罗曼", romeo: "罗密欧", ron: "罗恩", ronald: "罗纳德", ronaldo: "罗纳尔多", ronan: "罗南",
  ronnie: "罗尼", rory: "罗里", ross: "罗斯", roy: "罗伊", ruben: "鲁本", rudi: "鲁迪",
  rudiger: "吕迪格", rudy: "鲁迪", rui: "鲁伊", russell: "拉塞尔", ryan: "瑞安", said: "赛义德",
  salim: "萨利姆", salvador: "萨尔瓦多", salvatore: "萨尔瓦托雷", sam: "萨姆", sami: "萨米", samir: "萨米尔",
  samu: "萨穆", samuel: "萨缪尔", samuele: "萨穆埃莱", sander: "桑德", sandi: "桑迪", sandro: "桑德罗",
  santi: "桑蒂", santiago: "圣地亚哥", sasha: "萨沙", sascha: "萨沙", saul: "萨乌尔", scott: "斯科特",
  sean: "肖恩", sebastian: "塞巴斯蒂安", sebastien: "塞巴斯蒂安", sef: "塞夫", sekou: "塞库", sem: "塞姆",
  serge: "塞尔日", sergej: "谢尔盖", sergi: "塞尔吉", sergio: "塞尔希奥", shane: "肖恩", shaun: "肖恩",
  shawn: "肖恩", sidney: "西德尼", silas: "西拉斯", silvio: "西尔维奥", simao: "西芒", sime: "希梅",
  simon: "西蒙", simone: "西蒙尼", sjoerd: "舍尔德", sofiane: "索菲安", sofyan: "索菲扬", sol: "索尔",
  sonny: "桑尼", soren: "索伦", souleymane: "苏莱曼", stan: "斯坦", stanislav: "斯坦尼斯拉夫", stefan: "斯特凡",
  stefano: "斯特凡诺", steffen: "斯特芬", stephan: "斯特凡", stephane: "斯特凡", stephen: "斯蒂芬", steve: "史蒂夫",
  steven: "史蒂文", stewart: "斯图尔特", stijn: "斯泰恩", stuart: "斯图尔特", sven: "斯文", sylvain: "西尔万",
  tariq: "塔里克", taylor: "泰勒", ted: "特德", teddy: "泰迪", teo: "特奥", terence: "特伦斯",
  terry: "特里", teun: "特恩", theo: "特奥", theodor: "特奥多尔", thiago: "蒂亚戈", thibaut: "蒂博",
  thierry: "蒂埃里", thijs: "泰斯", thomas: "托马斯", thorsten: "托尔斯滕", tiago: "蒂亚戈", til: "蒂尔",
  tim: "蒂姆", timo: "蒂莫", timothee: "蒂莫泰", timothy: "蒂莫西", tino: "蒂诺", tito: "蒂托",
  tobi: "托比", tobias: "托比亚斯", toby: "托比", tom: "汤姆", tomas: "托马斯", tomaso: "托马索",
  tomasz: "托马什", tommy: "汤米", toni: "托尼", tony: "托尼", torsten: "托尔斯滕", travis: "特拉维斯",
  trevor: "特雷弗", tristan: "特里斯坦", troy: "特洛伊", tyler: "泰勒", ugo: "乌戈", ulrich: "乌尔里希",
  umar: "乌马尔", unai: "乌奈", uwe: "乌韦", vaclav: "瓦茨拉夫", valentin: "瓦朗坦", valentino: "瓦伦蒂诺",
  valerio: "瓦莱里奥", valery: "瓦列里", vanja: "瓦尼亚", vasco: "瓦斯科", vasilis: "瓦西利斯", vedat: "韦达特",
  vicente: "维森特", victor: "维克托", viktor: "维克托", vincent: "文森特", vincenzo: "文森佐", vinicius: "维尼修斯",
  virgil: "维吉尔", vito: "维托", vitor: "维托尔", vittorio: "维托里奥", vladimir: "弗拉基米尔", volker: "福尔克尔",
  walid: "瓦利德", walter: "沃尔特", warren: "沃伦", wayne: "韦恩", werner: "维尔纳", wes: "韦斯",
  wesley: "韦斯利", wessel: "韦塞尔", wilfried: "威尔弗里德", will: "威尔", willem: "威廉", willi: "威利",
  william: "威廉", willian: "威廉", willie: "威利", willy: "威利", wilson: "威尔逊", wim: "维姆",
  wojciech: "沃伊切赫", wolfgang: "沃尔夫冈", wout: "沃特", wouter: "沃特", xabi: "哈维", xabier: "哈维尔",
  xavi: "哈维", xavier: "哈维尔", yacine: "亚辛", yahya: "叶海亚", yan: "扬", yann: "扬",
  yannick: "扬尼克", yannis: "扬尼斯", yasin: "亚辛", yasser: "亚西尔", yassine: "亚辛", yeray: "耶赖",
  yoan: "约安", yoann: "约安", younes: "尤尼斯", youri: "尤里", youssef: "优素福", youssouf: "优素福",
  yuri: "尤里", yusuf: "优素福", yves: "伊夫", zac: "扎克", zach: "扎克", zachary: "扎卡里",
  zakaria: "扎卡里亚", zinedine: "齐内丁", zlatan: "兹拉坦", zoran: "佐兰", abreu: "阿布雷乌", acosta: "阿科斯塔",
  adams: "亚当斯", aguilar: "阿吉拉尔", aguirre: "阿吉雷", alberti: "阿尔贝蒂", albrecht: "阿尔布雷希特", allen: "艾伦",
  almeida: "阿尔梅达", alonso: "阿隆索", alvarez: "阿尔瓦雷斯", alves: "阿尔维斯", andersen: "安德森", anderson: "安德森",
  andrade: "安德拉德", andrews: "安德鲁斯", antunes: "安图内斯", araujo: "阿劳霍", arias: "阿里亚斯", armstrong: "阿姆斯特朗",
  arnold2: "阿诺德", atkinson: "阿特金森", avila: "阿维拉", ayala: "阿亚拉", azevedo: "阿泽维多", bailey: "贝利",
  baker: "贝克", bakker: "巴克", baldwin: "鲍德温", ball: "鲍尔", bamba: "班巴", baptista: "巴普蒂斯塔",
  barbosa: "巴博萨", barker: "巴克", barnes: "巴恩斯", barrera: "巴雷拉", barreto: "巴雷托", barros: "巴罗斯",
  barry2: "巴里", bastos: "巴斯托斯", batista: "巴蒂斯塔", bauer: "鲍尔", baumann: "鲍曼", beck: "贝克",
  becker: "贝克尔", bell: "贝尔", benitez: "贝尼特斯", bennett: "贝内特", berg: "贝格", berger: "贝格尔",
  bernard2: "贝尔纳", bertrand: "贝特朗", bianchi: "比安奇", bishop: "毕晓普", black: "布莱克", blanco: "布兰科",
  boer: "波尔", bonnet: "博内", borges: "博尔热斯", bos: "博斯", bosch: "博施", bosch2: "博斯",
  boyd: "博伊德", bradley2: "布拉德利", branco: "布兰科", brandt: "布兰特", braun: "布劳恩", bravo: "布拉沃",
  brito: "布里托", brooks: "布鲁克斯", brouwer: "布劳威尔", brown: "布朗", bruijn: "布鲁因", bruns: "布伦斯",
  buchanan: "布坎南", buckley: "巴克利", burke: "伯克", burns: "伯恩斯", burton: "伯顿", butler: "巴特勒",
  byrne: "伯恩", caballero: "卡瓦列罗", cabrera: "卡夫雷拉", calderon: "卡尔德龙", calvo: "卡尔沃", camacho: "卡马乔",
  camara: "卡马拉", campbell: "坎贝尔", campos: "坎波斯", cano: "卡诺", cardoso: "卡多索", carlsson: "卡尔松",
  carmona: "卡莫纳", carrasco: "卡拉斯科", carrillo: "卡里略", carroll: "卡罗尔", carter: "卡特", carvalho: "卡瓦略",
  castillo: "卡斯蒂略", castro: "卡斯特罗", cattaneo: "卡塔内奥", chambers: "钱伯斯", chapman: "查普曼", charles2: "查尔斯",
  chevalier: "舍瓦利耶", cisse: "西塞", clark: "克拉克", clarke: "克拉克", clement2: "克莱芒", coelho: "科埃略",
  cole: "科尔", coleman: "科尔曼", colin2: "科兰", collins: "科林斯", colombo: "科隆博", conde: "孔德",
  connolly: "康诺利", conti: "孔蒂", contreras: "孔特雷拉斯", cook: "库克", cooper: "库珀", cordoba: "科尔多瓦",
  correia: "科雷亚", correa: "科雷亚", cortes: "科尔特斯", costa: "科斯塔", coulibaly: "库利巴利", cox: "考克斯",
  crawford: "克劳福德", crespo: "克雷斯波", cruz: "克鲁斯", cunha: "库尼亚", cunningham: "坎宁安", curtis2: "柯蒂斯",
  dahl: "达尔", daly: "戴利", dam: "达姆", davidson: "戴维森", davies: "戴维斯", davis: "戴维斯",
  dawson: "道森", day: "戴", dean2: "迪恩", dekker: "德克尔", delgado: "德尔加多", dembele: "登贝莱",
  diallo: "迪亚洛", diarra: "迪亚拉", dias: "迪亚斯", diaz: "迪亚斯", dietrich: "迪特里希", dijk: "戴克",
  dijkstra: "戴克斯特拉", diop: "迪奥普", dixon: "迪克森", doherty: "多赫蒂", domingues: "多明格斯", dominguez: "多明格斯",
  donovan: "多诺万", douglas2: "道格拉斯", doyle: "多伊尔", duarte2: "杜阿尔特", dubois: "杜布瓦", duffy: "达菲",
  dumont: "杜蒙", duncan2: "邓肯", dunn: "邓恩", dupont: "杜邦", duran: "杜兰", durand: "杜兰德",
  edwards: "爱德华兹", egan: "伊根", elliott2: "埃利奥特", ellis2: "埃利斯", engel: "恩格尔", eriksson: "埃里克松",
  escobar: "埃斯科瓦尔", esposito: "埃斯波西托", esteves: "埃斯特韦斯", estrada: "埃斯特拉达", evans: "埃文斯", evers: "埃弗斯",
  faber: "法贝尔", fabre: "法布尔", faria: "法里亚", farias: "法里亚斯", farrell: "法雷尔", faure: "富尔",
  ferguson: "弗格森", fernandes: "费尔南德斯", fernandez: "费尔南德斯", ferrara: "费拉拉", ferrari: "费拉里", ferreira: "费雷拉",
  ferrer: "费雷尔", ferrero: "费雷罗", figueiredo: "菲格雷多", figueroa: "菲格罗亚", fischer: "菲舍尔", fisher: "费舍尔",
  fitzgerald: "菲茨杰拉德", fleming: "弗莱明", fletcher: "弗莱彻", flores: "弗洛雷斯", flynn: "弗林", fofana: "福法纳",
  fonseca: "丰塞卡", fontaine: "方丹", ford: "福特", foster: "福斯特", fournier: "富尼耶", fox: "福克斯",
  franco2: "弗朗科", frank2: "弗兰克", franke: "弗兰克", fraser2: "弗雷泽", freeman: "弗里曼", freitas: "弗雷塔斯",
  friedrich: "弗里德里希", fuchs: "富克斯", fuentes: "富恩特斯", fuller: "富勒", gallagher: "加拉格尔", gallardo: "加利亚多",
  gallego: "加列戈", galli: "加利", gallo: "加洛", galvez: "加尔维斯", garcia: "加西亚", gardner: "加德纳",
  garrido: "加里多", garza: "加尔萨", gauthier: "戈捷", gentili: "真蒂利", george2: "乔治", gerard2: "热拉尔",
  gibson: "吉布森", gilbert2: "吉尔伯特", gill: "吉尔", gimenez: "希门尼斯", giordano: "焦尔达诺", girard: "吉拉尔",
  gomez: "戈麦斯", goncalves: "贡萨尔维斯", gonzales: "冈萨雷斯", gonzalez: "冈萨雷斯", goodwin: "古德温", gordon2: "戈登",
  graaf: "格拉夫", graf: "格拉夫", graham2: "格雷厄姆", granados: "格拉纳多斯", grant2: "格兰特", gray: "格雷",
  greco: "格雷科", green: "格林", greene: "格林", greenwood: "格林伍德", gregory2: "格雷戈里", grey: "格雷",
  griffin: "格里芬", griffiths: "格里菲思", groot: "格罗特", gross: "格罗斯", gruber: "格鲁伯", guerra: "格拉",
  guerrero: "格雷罗", guevara: "格瓦拉", gueye: "盖伊", guimaraes: "吉马良斯", gunther: "京特", gutierrez: "古铁雷斯",
  guzman: "古兹曼", haan: "哈恩", haas: "哈斯", hahn: "哈恩", hall: "霍尔", hamilton: "汉密尔顿",
  hansen: "汉森", hanson: "汉森", hardy: "哈迪", harper: "哈珀", harris: "哈里斯", harrison2: "哈里森",
  hart: "哈特", hartmann: "哈特曼", harvey2: "哈维", hayes: "海耶斯", healy: "希利", henderson: "亨德森",
  hendriks: "亨德里克斯", henriques: "恩里克斯", henry2: "亨利", heredia: "埃雷迪亚", hermann: "赫尔曼", hernandez: "埃尔南德斯",
  herrera: "埃雷拉", herrmann: "赫尔曼", hidalgo: "伊达尔戈", higgins: "希金斯", hill: "希尔", hodgson: "霍奇森",
  hoekstra: "胡克斯特拉", hoffmann: "霍夫曼", hofmann: "霍夫曼", holland: "霍兰", holm: "霍尔姆", holmes: "霍姆斯",
  hopkins: "霍普金斯", horst: "霍斯特", houghton: "霍顿", howard2: "霍华德", howe: "豪", huber: "胡贝尔",
  hudson: "哈德森", hughes: "休斯", hunt: "亨特", hunter: "亨特", ibanez: "伊瓦涅斯", ibarra: "伊瓦拉",
  iglesias: "伊格莱西亚斯", izquierdo: "伊斯基耶多", jackson2: "杰克逊", jacobs: "雅各布斯", jacobsen: "雅各布森", jager: "耶格尔",
  james2: "詹姆斯", jansen: "扬森", janssen: "扬森", jenkins: "詹金斯", jensen: "延森", jimenez: "希门尼斯",
  johansen: "约翰森", johansson: "约翰松", johnson: "约翰逊", johnston: "约翰斯顿", jones: "琼斯", jong: "容",
  jordan2: "乔丹", juarez: "华雷斯", jung: "容", kaiser: "凯泽", kamara: "卡马拉", kane: "凯恩",
  kante: "坎特", keane: "基恩", keita: "凯塔", keller: "凯勒", kelly2: "凯利", kemp: "肯普",
  kennedy: "肯尼迪", kerr: "克尔", khan: "汗", king: "金", klein: "克莱因", knight: "奈特",
  koch: "科赫", koehler: "克勒", kohler: "克勒", konate: "科纳特", kone: "科内", konig: "柯尼希",
  koster: "科斯特", kouyate: "库亚特", kovac: "科瓦奇", kovacs: "科瓦奇", kowalski: "科瓦尔斯基", kramer: "克拉默",
  kraus: "克劳斯", krause: "克劳泽", krebs: "克雷布斯", kruger: "克吕格尔", kuhn: "库恩", kuijpers: "凯珀斯",
  laan: "兰", lafont: "拉丰", lambert: "兰伯特", lane: "莱恩", lang: "朗", lange: "朗格",
  lara: "拉拉", larsen: "拉森", larsson: "拉松", laurent2: "洛朗", lawrence2: "劳伦斯", lawson: "劳森",
  leal: "莱阿尔", lefebvre: "勒费夫尔", lefevre: "勒费夫尔", legrand: "勒格朗", lehmann: "莱曼", leite: "莱特",
  lemaire: "勒迈尔", lemoine: "勒穆瓦纳", leon2: "莱昂", leone: "莱昂内", levy: "莱维", lewis2: "刘易斯",
  lima: "利马", lind: "林德", lindqvist: "林德奎斯特", little: "利特尔", lloyd2: "劳埃德", lombardi: "隆巴尔迪",
  lombardo: "隆巴尔多", long: "朗", longo: "隆戈", loon: "隆", lopes: "洛佩斯", lopez: "洛佩斯",
  lorenz: "洛伦茨", lourenco: "洛伦索", lowe: "洛", lozano: "洛萨诺", lucas2: "卢卡斯", ludwig: "路德维希",
  luna: "卢纳", lund: "伦德", lynch: "林奇", maas: "马斯", macdonald: "麦克唐纳", macedo: "马塞多",
  machado: "马查多", mackenzie: "麦肯齐", madsen: "马森", maia: "马亚", maier: "迈尔", maldonado: "马尔多纳多",
  mancini: "曼奇尼", mann: "曼", mansour: "曼苏尔", marchal: "马沙尔", marchand: "马尚", marin2: "马林",
  marino: "马里诺", mariotti: "马里奥蒂", marques: "马克斯", marquez: "马尔克斯", marsh: "马什", marshall: "马歇尔",
  marti: "马蒂", martin2: "马丁", martinelli: "马丁内利", martinez: "马丁内斯", martini: "马蒂尼", martins: "马丁斯",
  mason2: "梅森", masson: "马松", mata: "马塔", mateo2: "马特奥", mateos: "马特奥斯", matos: "马托斯",
  matthews: "马修斯", maxwell: "麦克斯韦", may: "梅", mayer: "迈尔", mccarthy: "麦卡锡", mcdonald: "麦克唐纳",
  mcgregor: "麦格雷戈", mckenzie: "麦肯齐", mclean: "麦克莱恩", mcnair: "麦克奈尔", medina: "梅迪纳", meier: "迈尔",
  meijer: "梅耶尔", mejia: "梅希亚", melo: "梅洛", mendes: "门德斯", mendez: "门德斯", mendoza: "门多萨",
  mendy: "门迪", mercier: "梅西耶", merino: "梅里诺", messina: "梅西纳", meunier: "默尼耶", meyer: "迈尔",
  michel2: "米歇尔", middleton: "米德尔顿", miguel2: "米格尔", milano: "米拉诺", miles2: "迈尔斯", miller: "米勒",
  mills: "米尔斯", miranda: "米兰达", mitchell2: "米切尔", mol: "莫尔", molina: "莫利纳", moller: "默勒",
  montero: "蒙特罗", monteiro: "蒙泰罗", monti: "蒙蒂", montoya: "蒙托亚", moore: "摩尔", mora: "莫拉",
  morales: "莫拉莱斯", moran: "莫兰", moreau: "莫罗", moreira: "莫雷拉", morel: "莫雷尔", moreno: "莫雷诺",
  moretti: "莫雷蒂", morgan2: "摩根", morin: "莫兰", morris: "莫里斯", morrison: "莫里森", moser: "莫泽",
  mota: "莫塔", moura: "莫拉", moutinho: "穆蒂尼奥", moyano: "莫亚诺", muller: "穆勒", mulder: "穆尔德",
  munoz: "穆尼奥斯", murphy: "墨菲", murray: "默里", nani: "纳尼", nardi: "纳尔迪", nascimento: "纳西门托",
  navarro: "纳瓦罗", ndiaye: "恩迪亚耶", negri: "内格里", nelson2: "纳尔逊", neumann: "诺伊曼", neves: "内维斯",
  newman: "纽曼", newton: "牛顿", nicholls: "尼科尔斯", nichols: "尼科尔斯", nicholson: "尼科尔森", nicolas2: "尼古拉斯",
  nielsen: "尼尔森", nieto: "涅托", nilsson: "尼尔松", nogueira: "诺盖拉", nolan2: "诺兰", norgaard: "内尔高",
  norman2: "诺曼", novak: "诺瓦克", nowak: "诺瓦克", nunes: "努内斯", nunez: "努涅斯", obrien: "奥布莱恩",
  ocampo: "奥坎波", ochoa: "奥乔亚", oconnor: "奥康纳", odonnell: "奥唐奈", oliva: "奥利瓦", oliveira: "奥利维拉",
  oliver2: "奥利弗", olivier2: "奥利维耶", olsen: "奥尔森", olsson: "奥尔松", oneill: "奥尼尔", orellana: "奥雷利亚纳",
  orlando: "奥兰多", ortega: "奥尔特加", ortiz: "奥尔蒂斯", osborne: "奥斯本", otero: "奥特罗", otto2: "奥托",
  owen2: "欧文", pacheco: "帕切科", padilla: "帕迪利亚", pagano: "帕加诺", page: "佩奇", paiva: "派瓦",
  palacios: "帕拉西奥斯", palma: "帕尔马", palmer: "帕尔默", palumbo: "帕隆博", pardo: "帕尔多", paredes: "帕雷德斯",
  parisi: "帕里西", parker: "帕克", parra: "帕拉", pascal2: "帕斯卡尔", pascual: "帕斯夸尔", pastor: "帕斯托尔",
  paterson: "帕特森", patterson: "帕特森", paul2: "保罗", pavlovic: "帕夫洛维奇", payne: "佩恩", pearce: "皮尔斯",
  pearson: "皮尔森", pedersen: "佩德森", peeters: "佩特斯", pellegrini: "佩莱格里尼", pena: "佩尼亚", peralta: "佩拉尔塔",
  pereira: "佩雷拉", perez: "佩雷斯", perkins: "帕金斯", perret: "佩雷", perrin: "佩兰", perry: "佩里",
  persson: "佩尔松", peters: "彼得斯", petersen: "彼得森", peterson: "彼得森", petit: "佩蒂特", petrov: "彼得罗夫",
  petrovic: "彼得罗维奇", pfeiffer: "普费弗", phillips: "菲利普斯", picard: "皮卡尔", pierre2: "皮埃尔", pimenta: "皮门塔",
  pineda: "皮内达", pinheiro: "皮涅罗", pino: "皮诺", pinto: "平托", pires: "皮雷斯", plaza: "普拉萨",
  poirier: "普瓦里耶", pohl: "波尔", pollard: "波拉德", ponce: "庞塞", pons: "庞斯", poole: "普尔",
  popovic: "波波维奇", porter: "波特", potter: "波特", powell: "鲍威尔", pozo: "波索", prado: "普拉多",
  price: "普赖斯", prieto: "普列托", prins: "普林斯", pritchard: "普里查德", puig: "普伊格", queiros: "凯罗斯",
  quinn: "奎因", quintana: "金塔纳", quintero: "金特罗", radu: "拉杜", ramirez: "拉米雷斯", ramos: "拉莫斯",
  ramsay: "拉姆齐", ramsey: "拉姆齐", rasmussen: "拉斯穆森", reid: "里德", reis: "雷斯", renaud: "雷诺",
  reyes: "雷耶斯", reynolds: "雷诺兹", ribeiro: "里贝罗", ricci: "里奇", richard2: "里沙尔", richards: "理查兹",
  richardson: "理查森", richter: "里希特", rico: "里科", riley2: "赖利", rios: "里奥斯", ritter: "里特",
  rivas: "里瓦斯", rivera: "里维拉", rivero: "里韦罗", rizzo: "里佐", roberts: "罗伯茨", robertson: "罗伯逊",
  robinson: "罗宾逊", robles: "罗夫莱斯", rocha: "罗查", roche: "罗什", rodrigues: "罗德里格斯", rodriguez: "罗德里格斯",
  rogers: "罗杰斯", rojas: "罗哈斯", roldan: "罗尔丹", roman2: "罗曼", romano: "罗马诺", romero: "罗梅罗",
  rosa: "罗萨", rosario: "罗萨里奥", rose: "罗斯", ross2: "罗斯", rossi: "罗西", roth: "罗特",
  rousseau: "卢梭", roussel: "鲁塞尔", roux: "鲁", rowe: "罗", roy2: "罗伊", rubio: "鲁维奥",
  ruggeri: "鲁杰里", ruiz: "鲁伊斯", russell2: "拉塞尔", russo: "鲁索", ryan2: "瑞安", saez: "萨埃斯",
  salas: "萨拉斯", salazar: "萨拉萨尔", salgado: "萨尔加多", salinas: "萨利纳斯", sampaio: "桑帕约", sanchez: "桑切斯",
  sanders: "桑德斯", sandoval: "桑多瓦尔", sangare: "桑加雷", santana: "桑塔纳", santiago2: "圣地亚哥", santoro: "桑托罗",
  santos: "桑托斯", sanz: "桑斯", sarr: "萨尔", sartori: "萨托里", saunders: "桑德斯", savage: "萨维奇",
  schaefer: "舍费尔", schafer: "舍费尔", schenk: "申克", schmidt: "施密特", schmitt: "施密特", schmitz: "施密茨",
  schneider: "施耐德", scholz: "朔尔茨", schouten: "斯豪滕", schreiber: "施赖伯", schroder: "施罗德", schroeder: "施罗德",
  schubert: "舒伯特", schulte: "舒尔特", schultz: "舒尔茨", schulz: "舒尔茨", schulze: "舒尔采", schumacher: "舒马赫",
  schuster: "舒斯特", schwarz: "施瓦茨", scott2: "斯科特", segovia: "塞戈维亚", seidel: "赛德尔", seifert: "赛弗特",
  serra: "塞拉", serrano: "塞拉诺", sharp: "夏普", shaw: "肖", shepherd: "谢泼德", sidibe: "西迪贝",
  sierra: "谢拉", silva: "席尔瓦", silveira: "西尔韦拉", simoes: "西蒙斯", simon2: "西蒙", simpson: "辛普森",
  sinclair: "辛克莱尔", siqueira: "西凯拉", sissoko: "西索科", slater: "斯莱特", smit: "斯密特", smith: "史密斯",
  smits: "斯密茨", soares: "苏亚雷斯", soler: "索莱尔", solis: "索利斯", sommer: "索默", sorensen: "索伦森",
  soria: "索里亚", soriano: "索里亚诺", sosa: "索萨", soto: "索托", sousa: "索萨", souza: "索萨",
  spencer: "斯宾塞", stefanovic: "斯特凡诺维奇", stein: "施泰因", steiner: "施泰纳", stephens: "斯蒂芬斯", stephenson: "斯蒂芬森",
  stevens: "史蒂文斯", stevenson: "史蒂文森", stewart2: "斯图尔特", stone: "斯通", suarez: "苏亚雷斯", sullivan: "沙利文",
  sutton: "萨顿", svensson: "斯文松", sylla: "西拉", tavares: "塔瓦雷斯", taylor2: "泰勒", teixeira: "特谢拉",
  tello: "特略", testa: "泰斯塔", thomas2: "托马斯", thompson: "汤普森", thomsen: "托姆森", thomson: "汤姆森",
  thornton: "桑顿", toledo: "托莱多", tomas2: "托马斯", torres: "托雷斯", totti: "托蒂", toure: "图雷",
  traore: "特拉奥雷", trujillo: "特鲁希略", tucker: "塔克", turner: "特纳", valdes: "巴尔德斯", valdez: "巴尔德斯",
  valencia: "瓦伦西亚", valenti: "瓦伦蒂", valentin2: "瓦伦丁", valenzuela: "巴伦苏埃拉", valero: "巴莱罗", valle: "巴列",
  vallejo: "巴列霍", valls: "巴尔斯", valverde: "巴尔韦德", varela: "巴雷拉", vargas: "巴尔加斯", vasquez: "巴斯克斯",
  vaz: "瓦兹", vazquez: "巴斯克斯", vega: "维加", velasco: "贝拉斯科", velazquez: "贝拉斯克斯", velez: "贝莱斯",
  ventura: "文图拉", vera: "维拉", verde: "维尔德", vermeer: "维尔梅尔", viana: "维亚纳", vicente2: "维森特",
  vidal: "比达尔", vieira: "维埃拉", villa: "比利亚", villalba: "比利亚尔瓦", villanueva: "比利亚努埃瓦", villar: "比利亚尔",
  villegas: "比列加斯", vincent2: "文森特", viola: "维奥拉", visser: "维瑟", vitale: "维塔莱", vogel: "福格尔",
  vogt: "福格特", vos: "沃斯", vries: "德弗赖", wagner: "瓦格纳", walker: "沃克", wallace: "华莱士",
  walsh: "沃尔什", walter2: "沃尔特", walters: "沃尔特斯", walton: "沃尔顿", ward: "沃德", warren2: "沃伦",
  watkins: "沃特金斯", watson: "沃森", watts: "沃茨", webb: "韦布", weber: "韦伯", webster: "韦伯斯特",
  weiss: "魏斯", wells: "韦尔斯", welsh: "韦尔什", werner2: "维尔纳", west: "韦斯特", wheeler: "惠勒",
  white: "怀特", whitehead: "怀特黑德", whitaker: "惠特克", whyte: "怀特", williams: "威廉姆斯", williamson: "威廉姆森",
  willis: "威利斯", wilson2: "威尔逊", winkler: "温克勒", winter: "温特", wit: "维特", wolf: "沃尔夫",
  wolff: "沃尔夫", wolters: "沃尔特斯", wood: "伍德", woods: "伍兹", woodward: "伍德沃德", wright: "赖特",
  rooney: "鲁尼", yates: "耶茨", young: "杨", zamora: "萨莫拉", zapata: "萨帕塔", zarate: "萨拉特",
  ziegler: "齐格勒", zimmermann: "齐默尔曼",
};

/* ---------- 新华社外文人名音节映射表（按语种调优） ---------- */
// 辅音 + 元音 音节表（a, e, i, o, u）
const CV_TABLE: Record<string, [string, string, string, string, string]> = {
  "": ["阿", "埃", "伊", "奥", "乌"],
  b: ["巴", "贝", "比", "博", "布"],
  p: ["帕", "佩", "皮", "波", "普"],
  m: ["马", "梅", "米", "莫", "穆"],
  f: ["法", "费", "菲", "福", "弗"],
  v: ["瓦", "韦", "维", "沃", "武"],
  d: ["达", "德", "迪", "多", "杜"],
  t: ["塔", "特", "蒂", "托", "图"],
  n: ["纳", "内", "尼", "诺", "努"],
  l: ["拉", "莱", "利", "洛", "卢"],
  r: ["拉", "雷", "里", "罗", "鲁"],
  g: ["加", "格", "吉", "戈", "古"],
  k: ["卡", "凯", "基", "科", "库"],
  h: ["哈", "赫", "希", "霍", "胡"],
  j: ["贾", "杰", "吉", "乔", "朱"],
  s: ["萨", "塞", "西", "索", "苏"],
  z: ["扎", "泽", "齐", "佐", "祖"],
  w: ["瓦", "韦", "威", "沃", "乌"],
  y: ["亚", "耶", "伊", "约", "尤"],
  ch: ["查", "切", "奇", "乔", "丘"],
  sh: ["沙", "舍", "希", "肖", "舒"],
  zh: ["扎", "热", "日", "若", "朱"],
  ts: ["察", "采", "齐", "措", "楚"],
  dz: ["扎", "泽", "齐", "佐", "祖"],
  ny: ["尼亚", "涅", "尼", "尼奥", "纽"],
  ly: ["利亚", "列", "利", "利奥", "柳"],
};

// 词尾 / 辅音丛尾音
const CODA_TABLE: Record<string, string> = {
  b: "布", p: "普", m: "姆", f: "夫", v: "夫", d: "德", t: "特",
  n: "恩", l: "尔", r: "尔", g: "格", k: "克", h: "赫", j: "吉",
  s: "斯", z: "兹", w: "夫", y: "伊", ch: "奇", sh: "什", zh: "日",
  ts: "茨", dz: "兹", ny: "尼", ly: "利", ng: "昂",
};

// 常见双字母/后缀音块（提前切分提升自然度；避免在元音前吞掉 y）
const VOWEL_COMBOS: [RegExp, string][] = [
  [/^eau/, "o"], [/^eaux/, "o"], [/^ou/, "u"], [/^au/, "o"], [/^aw/, "o"],
  [/^ei/, "ai"], [/^ey(?![aeiou])/, "ai"], [/^ai/, "ai"], [/^ay(?![aeiou])/, "ai"], [/^oi/, "oi"], [/^oy(?![aeiou])/, "oi"],
  [/^ie/, "i"], [/^ee/, "i"], [/^ea/, "i"], [/^oo/, "u"], [/^ue/, "u"], [/^ui/, "ui"],
  [/^ae/, "e"], [/^oe/, "e"], [/^eu/, "e"], [/^oa/, "o"], [/^ia/, "ia"], [/^io/, "io"],
];

function preprocessByLang(raw: string, lang: LangGroup): string {
  let s = raw.toLowerCase();
  // 先保留语种特异变音，再归一化
  if (lang === "es") {
    s = s
      .replace(/ñ/g, "ny")
      .replace(/ll/g, "ly")
      .replace(/qu(?=[eiéí])/g, "k")
      .replace(/gu(?=[eiéí])/g, "g")
      .replace(/j/g, "h")
      .replace(/g(?=[eiéí])/g, "h")
      .replace(/c(?=[eiéí])/g, "s")
      .replace(/z/g, "s")
      .replace(/^h|(?<=[^c])h/g, "");
  } else if (lang === "pt") {
    s = s
      .replace(/nh/g, "ny")
      .replace(/lh/g, "ly")
      .replace(/ão$/g, "ang")
      .replace(/ões$/g, "oens")
      .replace(/qu(?=[eiéí])/g, "k")
      .replace(/gu(?=[eiéí])/g, "g")
      .replace(/ç/g, "s")
      .replace(/ch/g, "sh")
      .replace(/j/g, "zh")
      .replace(/g(?=[eiéí])/g, "zh")
      .replace(/c(?=[eiéí])/g, "s")
      .replace(/^h/g, "");
  } else if (lang === "fr") {
    s = s
      .replace(/eaux?$/g, "o")
      .replace(/gn/g, "ny")
      .replace(/ch/g, "sh")
      .replace(/ph/g, "f")
      .replace(/qu/g, "k")
      .replace(/ç/g, "s")
      .replace(/c(?=[eiéèêëíy])/g, "s")
      .replace(/g(?=[eiéèêëíy])/g, "zh")
      .replace(/j/g, "zh")
      .replace(/oi/g, "wa")
      .replace(/ou/g, "u")
      .replace(/au/g, "o")
      .replace(/h/g, "")
      .replace(/(?<=[aeiouéèêë])e$/g, "")
      .replace(/([a-z]{3,})[stxd]$/g, "$1");
  } else if (lang === "de") {
    s = s
      .replace(/tsch/g, "ch")
      .replace(/sch/g, "sh")
      .replace(/ch/g, "h")
      .replace(/ck/g, "k")
      .replace(/ph/g, "f")
      .replace(/qu/g, "kv")
      .replace(/ß/g, "s")
      .replace(/tz/g, "ts")
      .replace(/z/g, "ts")
      .replace(/j/g, "y")
      .replace(/w/g, "v")
      .replace(/^v/g, "f")
      .replace(/sp(?=[aeiouäöü])/g, "shp")
      .replace(/st(?=[aeiouäöü])/g, "sht")
      .replace(/ei/g, "ai")
      .replace(/eu|äu/g, "oi")
      .replace(/ie/g, "i");
  } else if (lang === "nl") {
    s = s
      .replace(/sch/g, "sh")
      .replace(/ch/g, "h")
      .replace(/ij/g, "ai")
      .replace(/oe/g, "u")
      .replace(/oo/g, "o")
      .replace(/aa/g, "a")
      .replace(/ee/g, "e")
      .replace(/uu/g, "u")
      .replace(/j/g, "y")
      .replace(/w/g, "v");
  } else if (lang === "it") {
    s = s
      .replace(/gli/g, "lyi")
      .replace(/gn/g, "ny")
      .replace(/sc(?=[eiéèí])/g, "sh")
      .replace(/ch(?=[eiéèí])/g, "k")
      .replace(/gh(?=[eiéèí])/g, "g")
      .replace(/ci(?=[aou])/g, "ch")
      .replace(/gi(?=[aou])/g, "j")
      .replace(/c(?=[eiéèí])/g, "ch")
      .replace(/g(?=[eiéèí])/g, "j")
      .replace(/zz?/g, "ts")
      .replace(/h/g, "");
  } else if (lang === "slavic") {
    s = s
      .replace(/szcz/g, "shch")
      .replace(/sz|š/g, "sh")
      .replace(/cz|č|ć/g, "ch")
      .replace(/ž|ż|rz/g, "zh")
      .replace(/đ|dž/g, "j")
      .replace(/ł/g, "w")
      .replace(/ch/g, "h")
      .replace(/w/g, "v")
      .replace(/j/g, "y")
      .replace(/c/g, "ts");
  } else if (lang === "tr") {
    s = s
      .replace(/ç/g, "ch")
      .replace(/ş/g, "sh")
      .replace(/c/g, "j")
      .replace(/ğ/g, "")
      .replace(/ı/g, "i")
      .replace(/j/g, "zh");
  } else if (lang === "nordic") {
    s = s
      .replace(/skj|sj|tj/g, "sh")
      .replace(/kj/g, "ch")
      .replace(/j/g, "y")
      .replace(/å/g, "o")
      .replace(/ø/g, "e")
      .replace(/æ/g, "e")
      .replace(/ð/g, "d")
      .replace(/þ/g, "t");
  } else if (lang === "hu") {
    s = s
      .replace(/sz/g, "s")
      .replace(/zs/g, "zh")
      .replace(/cs/g, "ch")
      .replace(/gy/g, "j")
      .replace(/ny/g, "ny")
      .replace(/s(?![hz])/g, "sh")
      .replace(/c/g, "ts")
      .replace(/j/g, "y");
  } else if (lang === "ro") {
    s = s
      .replace(/[şș]/g, "sh")
      .replace(/[ţț]/g, "ts")
      .replace(/ch(?=[ei])/g, "k")
      .replace(/gh(?=[ei])/g, "g")
      .replace(/c(?=[ei])/g, "ch")
      .replace(/g(?=[ei])/g, "j")
      .replace(/j/g, "zh");
  } else {
    // en / gr / ar / ja / default
    s = s
      .replace(/tion$/g, "shen")
      .replace(/sion$/g, "shen")
      .replace(/ey$/g, "i")
      .replace(/ck/g, "k")
      .replace(/ph/g, "f")
      .replace(/qu/g, "kv")
      .replace(/th/g, "t")
      .replace(/wh/g, "w")
      .replace(/gh(?=[aeiou])/g, "g")
      .replace(/gh/g, "")
      .replace(/kn/g, "n")
      .replace(/wr/g, "r")
      .replace(/c(?=[eiy])/g, "s")
      .replace(/c(?!h)/g, "k")
      .replace(/x/g, "ks");
  }

  s = stripDiacritics(s)
    .replace(/c(?![h])/g, "k")
    .replace(/q/g, "k")
    .replace(/x/g, "ks")
    .replace(/([a-z])\1+/g, "$1")
    .replace(/[^a-z]/g, "");
  return s;
}

const ONSETS = ["ch", "sh", "zh", "ts", "dz", "ny", "ly", "b", "p", "m", "f", "v", "d", "t", "n", "l", "r", "g", "k", "h", "j", "s", "z", "w", "y"];
const VOWEL_IDX: Record<string, number> = { a: 0, e: 1, i: 2, o: 3, u: 4 };

// 常见带鼻音/尾音的中文音节组合优化（如 an->安, on->昂/翁, en->恩, in->因）
const NUCLEUS_MOD: Record<string, Record<string, string>> = {
  "": { an: "安", en: "恩", in: "因", on: "翁", un: "温", ang: "昂", eng: "恩", ing: "英", ong: "翁", ai: "艾", oi: "奥伊" },
  b: { an: "班", en: "本", in: "宾", on: "邦", un: "本", ang: "邦", ing: "宾", ong: "邦", ai: "拜" },
  p: { an: "潘", en: "彭", in: "平", on: "蓬", un: "蓬", ang: "庞", ing: "平", ong: "蓬", ai: "派" },
  m: { an: "曼", en: "门", in: "明", on: "蒙", un: "蒙", ang: "芒", ing: "明", ong: "蒙", ai: "迈" },
  f: { an: "范", en: "芬", in: "芬", on: "丰", un: "丰", ang: "方", ing: "芬", ong: "丰", ai: "法伊" },
  v: { an: "范", en: "文", in: "文", on: "冯", un: "冯", ang: "旺", ing: "温", ong: "冯", ai: "瓦伊" },
  d: { an: "丹", en: "登", in: "丁", on: "东", un: "邓", ang: "当", ing: "丁", ong: "东", ai: "戴" },
  t: { an: "坦", en: "滕", in: "廷", on: "顿", un: "通", ang: "唐", ing: "廷", ong: "通", ai: "泰" },
  n: { an: "南", en: "嫩", in: "宁", on: "农", un: "农", ang: "南", ing: "宁", ong: "农", ai: "奈" },
  l: { an: "兰", en: "伦", in: "林", on: "隆", un: "伦", ang: "朗", ing: "林", ong: "隆", ai: "莱" },
  r: { an: "兰", en: "伦", in: "林", on: "龙", un: "伦", ang: "朗", ing: "林", ong: "龙", ai: "赖" },
  g: { an: "甘", en: "根", in: "金", on: "贡", un: "贡", ang: "冈", ing: "金", ong: "贡", ai: "盖" },
  k: { an: "坎", en: "肯", in: "金", on: "孔", un: "昆", ang: "康", ing: "金", ong: "孔", ai: "凯" },
  h: { an: "汉", en: "亨", in: "辛", on: "洪", un: "洪", ang: "汉", ing: "兴", ong: "洪", ai: "海" },
  j: { an: "詹", en: "詹", in: "金", on: "琼", un: "容", ang: "姜", ing: "金", ong: "琼", ai: "贾伊" },
  s: { an: "桑", en: "森", in: "辛", on: "松", un: "孙", ang: "桑", ing: "辛", ong: "松", ai: "赛" },
  z: { an: "赞", en: "岑", in: "津", on: "宗", un: "宗", ang: "藏", ing: "津", ong: "宗", ai: "扎伊" },
  w: { an: "万", en: "文", in: "温", on: "翁", un: "温", ang: "旺", ing: "温", ong: "翁", ai: "怀" },
  y: { an: "扬", en: "延", in: "因", on: "永", un: "云", ang: "扬", ing: "英", ong: "永", ai: "亚伊" },
  ch: { an: "钱", en: "陈", in: "钦", on: "琼", un: "春", ang: "昌", ing: "钦", ong: "琼", ai: "柴" },
  sh: { an: "尚", en: "申", in: "辛", on: "松", un: "顺", ang: "尚", ing: "辛", ong: "松", ai: "沙伊" },
  zh: { an: "让", en: "热恩", in: "日恩", on: "琼", un: "朱恩", ang: "让", ing: "日英", ong: "琼", ai: "扎伊" },
};

export function transliterateToken(raw: string, lang: LangGroup): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^[\u4e00-\u9fff·]+$/.test(trimmed)) return toSimplified(trimmed);
  // 先查高频词典（原始去重音小写）
  const low = stripDiacritics(trimmed).toLowerCase().replace(/[^a-z]/g, "");
  if (!low) return "";
  if (COMMON_WORDS[low]) return COMMON_WORDS[low];

  // 处理英语/爱尔兰 Mc / Mac / O' 前缀
  if (lang === "en") {
    if (low.startsWith("mc") && low.length >= 4) {
      return "麦" + transliterateToken(trimmed.slice(2), lang);
    }
    if (low.startsWith("mac") && low.length >= 5) {
      return "麦克" + transliterateToken(trimmed.slice(3), lang);
    }
    if (/^o'/i.test(trimmed) && trimmed.length >= 4) {
      return "奥" + transliterateToken(trimmed.slice(2), lang);
    }
  }
  // 常见斯拉夫/英语/德语后缀切分，显著提升自然度
  if (low.endsWith("ovic") && low.length > 5) {
    return transliterateToken(trimmed.slice(0, -4), lang) + "奥维奇";
  }
  if (low.endsWith("evic") && low.length > 5) {
    return transliterateToken(trimmed.slice(0, -4), lang) + "耶维奇";
  }
  if (low.endsWith("vic") && low.length > 4) {
    return transliterateToken(trimmed.slice(0, -3), lang) + "维奇";
  }
  if ((low.endsWith("ic") || low.endsWith("ich")) && lang === "slavic" && low.length > 4) {
    const cut = low.endsWith("ich") ? 3 : 2;
    return transliterateToken(trimmed.slice(0, -cut), lang) + "奇";
  }
  if (low.endsWith("ski") && low.length > 4) {
    return transliterateToken(trimmed.slice(0, -3), lang) + "斯基";
  }
  if (low.endsWith("son") && (lang === "en" || lang === "nordic") && low.length > 4) {
    return transliterateToken(trimmed.slice(0, -3), lang) + "森";
  }
  if (low.endsWith("sson") && lang === "nordic" && low.length > 5) {
    return transliterateToken(trimmed.slice(0, -4), lang) + "松";
  }
  if (low.endsWith("ton") && lang === "en" && low.length > 4) {
    return transliterateToken(trimmed.slice(0, -3), lang) + "顿";
  }
  if (low.endsWith("ham") && lang === "en" && low.length > 4) {
    return transliterateToken(trimmed.slice(0, -3), lang) + "汉姆";
  }
  if (low.endsWith("ford") && lang === "en" && low.length > 5) {
    return transliterateToken(trimmed.slice(0, -4), lang) + "福德";
  }
  if (low.endsWith("wood") && lang === "en" && low.length > 5) {
    return transliterateToken(trimmed.slice(0, -4), lang) + "伍德";
  }
  if (low.endsWith("field") && lang === "en" && low.length > 6) {
    return transliterateToken(trimmed.slice(0, -5), lang) + "菲尔德";
  }
  if (low.endsWith("well") && lang === "en" && low.length > 5) {
    return transliterateToken(trimmed.slice(0, -4), lang) + "韦尔";
  }
  if (low.endsWith("berg") && (lang === "de" || lang === "nl" || lang === "nordic") && low.length > 5) {
    return transliterateToken(trimmed.slice(0, -4), lang) + "贝格";
  }
  if (low.endsWith("mann") && lang === "de" && low.length > 5) {
    return transliterateToken(trimmed.slice(0, -4), lang) + "曼";
  }
  if (low.endsWith("inho") && lang === "pt" && low.length > 5) {
    return transliterateToken(trimmed.slice(0, -4), lang) + "尼奥";
  }

  const s = preprocessByLang(trimmed, lang);
  if (!s) return "";

  let out = "";
  let i = 0;
  const isVowel = (ch: string) => ch === "a" || ch === "e" || ch === "i" || ch === "o" || ch === "u";

  while (i < s.length) {
    // 1. 尝试匹配声母（最先匹配双字母声母）
    let onset = "";
    for (const c of ONSETS) {
      if (s.startsWith(c, i)) {
        // y 后接辅音或在词尾时当元音 i
        if (c === "y" && (i + 1 >= s.length || !isVowel(s[i + 1]))) break;
        onset = c;
        i += c.length;
        break;
      }
    }

    // 2. 如果后面没有元音，则将声母按尾音表输出（非词尾的 f 用“弗”，词尾用“夫”）
    if (i >= s.length || (!isVowel(s[i]) && s[i] !== "y")) {
      if (onset) {
        if (onset === "f" && i < s.length) out += "弗";
        else out += CODA_TABLE[onset] || "";
      } else {
        i++;
      }
      continue;
    }

    // 3. 匹配元音或双元音组合
    const slice = s.slice(i);
    let vowel = "";
    if (slice.startsWith("y")) {
      vowel = "i";
      i += 1;
    } else {
      for (const [re, mapped] of VOWEL_COMBOS) {
        const m = re.exec(slice);
        if (m) {
          vowel = mapped;
          i += m[0].length;
          break;
        }
      }
      if (!vowel) {
        vowel = s[i];
        i += 1;
      }
    }

    // 4. 尝试吞并后随鼻音 n / ng（且其后不是元音）
    let nasal = "";
    if (s.startsWith("ng", i) && (i + 2 >= s.length || !isVowel(s[i + 2]))) {
      nasal = "ng";
      i += 2;
    } else if (s[i] === "n" && (i + 1 >= s.length || (!isVowel(s[i + 1]) && s[i + 1] !== "y"))) {
      nasal = "n";
      i += 1;
    }

    // 5. 映射到标准汉字
    const nucleusKey = vowel + nasal;
    const mod = NUCLEUS_MOD[onset]?.[nucleusKey];
    if (mod) {
      out += mod;
    } else if (vowel === "ai") {
      const base = CV_TABLE[onset] || CV_TABLE[""];
      out += NUCLEUS_MOD[onset]?.ai || base[0] + "伊";
      if (nasal) out += CODA_TABLE[nasal] || "";
    } else if (vowel === "oi") {
      const base = CV_TABLE[onset] || CV_TABLE[""];
      out += base[3] + "伊";
      if (nasal) out += CODA_TABLE[nasal] || "";
    } else if (vowel === "ia" || vowel === "io" || vowel === "ui") {
      const base = CV_TABLE[onset] || CV_TABLE[""];
      if (vowel === "ia") out += base[2] + "亚";
      else if (vowel === "io") out += base[2] + "奥";
      else out += base[4] + "伊";
      if (nasal) out += CODA_TABLE[nasal] || "";
    } else {
      const vIdx = VOWEL_IDX[vowel] ?? 0;
      const base = CV_TABLE[onset] || CV_TABLE[""];
      out += base[vIdx];
      if (nasal) out += CODA_TABLE[nasal] || "";
    }
  }

  return out;
}

export function transliterateFullName(
  name: string,
  nationId?: number | null,
): string {
  const trimmed = String(name || "").trim();
  if (!trimmed) return trimmed;
  if (/[\u4e00-\u9fff]/.test(trimmed)) return toSimplified(trimmed);

  const lang = langForNation(nationId, trimmed);
  if (lang === "zh") {
    const cn = transliterateChinesePinyin(trimmed);
    if (cn) return cn;
  }
  if (lang === "ko") {
    const ko = transliterateKorean(trimmed);
    if (ko) return ko;
  }

  // 处理类似 "D.J. Smith" / "J.R. Silva" 或连字符复姓 "Jean-Philippe"
  const spaceParts = trimmed.split(/\s+/).filter(Boolean);
  const outParts: string[] = [];
  for (let idx = 0; idx < spaceParts.length; idx++) {
    const part = spaceParts[idx];
    // 单字母缩写如 "A." 或 "J"
    if (/^[A-Za-z]\.?$/.test(part)) {
      const letter = part[0].toUpperCase();
      const map: Record<string, string> = {
        A: "阿", B: "巴", C: "卡", D: "达", E: "埃", F: "弗", G: "加", H: "哈",
        I: "伊", J: "若", K: "凯", L: "路", M: "马", N: "尼", O: "奥", P: "帕",
        Q: "库", R: "罗", S: "萨", T: "托", U: "乌", V: "维", W: "威", X: "哈",
        Y: "亚", Z: "扎",
      };
      outParts.push(map[letter] || letter);
      continue;
    }
    if (part.includes("-")) {
      const sub = part
        .split("-")
        .filter(Boolean)
        .map((subp) => transliterateToken(subp, lang))
        .filter(Boolean)
        .join("-");
      if (sub) outParts.push(sub);
    } else {
      const zh = transliterateToken(part, lang);
      if (zh) outParts.push(zh);
    }
  }

  if (!outParts.length) return trimmed;
  // 合并前缀连词（如 "范·戴克" -> "范戴克" 可保留中点或合并；国内足坛习惯：首词+姓之间用 "·"，复合姓连词连写）
  const connectors = new Set(["德", "达", "多", "多斯", "达斯", "德尔", "德拉", "德洛", "德利", "迪", "范", "冯", "登", "滕", "特尔", "特", "拉", "勒", "埃尔", "阿尔", "本", "圣", "小"]);
  let result = outParts[0];
  for (let i = 1; i < outParts.length; i++) {
    const prev = outParts[i - 1];
    const cur = outParts[i];
    if (i === 1 && connectors.has(prev) && outParts.length === 2) {
      result += cur;
    } else if (i > 1 && connectors.has(prev)) {
      result += cur;
    } else {
      result += "·" + cur;
    }
  }
  return result.replace(/·+/g, "·").replace(/^·|·$/g, "");
}
