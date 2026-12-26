// 联赛经营规则均为游戏参数。通用分红之外的奖励只在本季审计时入账。
const EPL_WAGE_PREMIUM = 0.05;

const LEAGUE_RULES = {
  英超: {
    title: "转播分成",
    summary:
      "买人谈判索薪提高 5%。转播保底 €4M，完成董事会目标再得 €2M，前六另得 €2M。",
  },
  西甲: {
    title: "工资管控",
    summary: "签约、加薪不得超帽。季末工资不超帽且 FFP 不为负，奖励 €3M。",
  },
  德甲: {
    title: "青训与看台",
    summary: "本季提拔自家青训奖 €2M，季末球迷狂热支持再奖 €2M。",
  },
  意甲: {
    title: "战术与补强",
    summary:
      "季末战术适配达到 70% 奖 €2M，租入或免签球员联赛首发满 10 人次另奖 €2M。",
  },
  法甲: {
    title: "新星培养",
    summary:
      "23 岁以下球员联赛首发满 20 人次奖 €2M，本季出售该年龄段球员净收入达 €5M 另奖 €2M。",
  },
  中超: {
    title: "本土培养",
    summary:
      "首发最多 5 名外援。无国籍资料的自家青训算本土，其他未知球员占外援名额。本土 U23 联赛首发满 10 人次奖 €2M。",
  },
  葡超: {
    title: "转会增值",
    summary:
      "出售引进成本不超过 €8M 的新援或自家青训，单笔净赚至少 €4M 奖 €4M。",
  },
  荷甲: {
    title: "人才输出",
    summary:
      "21 岁以下球员联赛首发满 10 人次奖 €2M，本季出售自家青训净收入达 €3M 另奖 €2M。",
  },
};

function leagueRule(league: string) {
  if (!isSecondTier(league)) return LEAGUE_RULES[league];
  const { top, size, bonus } = DOMESTIC_PAIR[league];
  if (league === "英冠") {
    return {
      title: "冲超奖金",
      summary: `前两名直接升级，第三至六名通过附加赛争夺最后一个升级名额。升入英超奖励 €${bonus}M。`,
    };
  }
  let limit = "";
  if (league === "中甲") limit = `首发最多 ${squadRules(league).starters} 名外援。`;
  if (league === "西乙") limit = "签约、加薪不得超帽。";
  return {
    title: "升级奖金",
    summary: limit + `前${size - safeLeagueRank(size)}名升入${top}，奖励 €${bonus}M。`,
  };
}

// 旧存档可能没有国籍，按球员来源编号匹配原始名单。自家青训按本土培养计。
const CSL_LOCAL_UIDS = new Set(
  CLUBS_DB.clubs
    .flatMap((club) => club.core_squad)
    .filter((p) => p.nation === 55)
    .map((p) => String(p.source_uid)),
);

function isCslDomestic(p) {
  if (p.nation) return p.nation === 55;
  return (
    p.origin === "youth" ||
    p.player_id.startsWith("trial_") ||
    CSL_LOCAL_UIDS.has(String(p.source_uid))
  );
}

// 老合同、归队球员和降帽可能导致已超帽。仅阻止新增支出，保留降薪和等薪续约。
function ligaWageBlock(s, change: number) {
  if (DOMESTIC_PAIR[s.league]?.top !== "西甲" || change <= 0) return "";
  const shortage = round1(change - wageRoom(s));
  return shortage > 0 ? `${s.league}工资限制，周薪空间还差 €${shortage}K` : "";
}

// 逐场按实际首发计数，离队、归还租将和季末年龄变化均不追溯。
function recordLeagueStarts(s, xi) {
  let starts = 0;
  switch (s.league) {
    case "中超":
      starts = xi.filter((p) => p.age < 23 && isCslDomestic(p)).length;
      break;
    case "意甲":
      starts = xi.filter(
        (p) =>
          p.incoming ||
          p.source_club_name === "免签" ||
          p.source_club_name === "博斯曼免签" ||
          p.player_id.startsWith("freevet_"),
      ).length;
      break;
    case "法甲":
    case "荷甲": {
      const age = s.league === "法甲" ? 23 : 21;
      starts = xi.filter((p) => p.age < age).length;
      break;
    }
    default:
      return;
  }
  const stats = s.seasonStats;
  stats.leagueStarts = (stats.leagueStarts ?? 0) + starts;
}

// 按已成交净额记账，不用传闻报价、未兑现的未来分成或挂牌身价。
function recordLeagueSale(s, p, netFee: number) {
  const academy = p.origin === "youth" || p.isProspect;
  if (academy) careerYouthProgress(s, p, netFee);
  const stats = s.seasonStats;
  if (s.league === "葡超") {
    const cost = academy ? 0 : p.cost;
    if (cost <= 8) {
      const profit = round1(netFee - cost - (p.paidBonuses ?? 0));
      stats.leagueProfit = Math.max(stats.leagueProfit ?? 0, profit);
    }
  } else if (
    (s.league === "法甲" && p.age < 23) ||
    (s.league === "荷甲" && academy)
  ) {
    stats.leagueSales = round1((stats.leagueSales ?? 0) + netFee);
  }
}

// 大厅之外的进度和结算共用这一份计算，不在渲染时写档或模拟附加赛。
function leagueReward(s, promotion?) {
  const stats = s.seasonStats;
  const starts = stats.leagueStarts ?? 0;
  const sales = stats.leagueSales ?? 0;
  const profit = stats.leagueProfit ?? 0;
  const rank = s.rank ? `第 ${s.rank} 名` : "尚未开赛";
  // 直升和附加赛共用终审决定，次级联赛不领取顶级联赛的经营奖励。
  if (isSecondTier(s.league)) {
    const pair = DOMESTIC_PAIR[s.league];
    return { detail: rank, bonus: promotion?.nextLeague === pair.top ? pair.bonus : 0 };
  }
  let detail: string;
  let bonus: number;
  switch (s.league) {
    case "英超": {
      const met = s.rank && s.rank <= s.board.target_max_rank;
      const topSix = s.rank && s.rank <= 6;
      detail = `${rank}，目标前 ${s.board.target_max_rank}`;
      bonus = 4 + (met ? 2 : 0) + (topSix ? 2 : 0);
      break;
    }
    case "西甲": {
      const wage = totalWage(s);
      detail = `周薪 €${wage}K / €${s.wageCap}K，FFP €${s.ffpMargin}M`;
      bonus = wage <= s.wageCap && s.ffpMargin >= 0 ? 3 : 0;
      break;
    }
    case "德甲": {
      const promoted = s.world.facts.some(
        (f) => f.season === s.season && f.event === "academy-promotion",
      );
      detail = `${promoted ? "已提拔" : "未提拔"}青训，球迷${fanMoodMeta(s).label}`;
      bonus = (promoted ? 2 : 0) + (s.fanMood === "fervent" ? 2 : 0);
      break;
    }
    case "意甲": {
      const fit = Math.floor(tacticFit(s) * 100);
      detail = `战术适配 ${fit}%，租入与免签首发 ${starts}/10 人次`;
      bonus = (fit >= 70 ? 2 : 0) + (starts >= 10 ? 2 : 0);
      break;
    }
    case "法甲":
      detail = `U23 首发 ${starts}/20 人次，出售 €${sales}M / €5M`;
      bonus = (starts >= 20 ? 2 : 0) + (sales >= 5 ? 2 : 0);
      break;
    case "中超": {
      const foreign = selectBestXI(s).xi.filter((p) => !isCslDomestic(p));
      const limit = squadRules(s.league).starters;
      detail = `外援首发 ${foreign.length}/${limit}，本土 U23 首发 ${starts}/10 人次`;
      bonus = starts >= 10 ? 2 : 0;
      break;
    }
    case "葡超":
      detail = `最高单笔利润 €${profit}M / €4M`;
      bonus = profit >= 4 ? 4 : 0;
      break;
    case "荷甲":
      detail = `U21 首发 ${starts}/10 人次，青训出售 €${sales}M / €3M`;
      bonus = (starts >= 10 ? 2 : 0) + (sales >= 3 ? 2 : 0);
      break;
  }
  return { detail, bonus };
}

function leagueProgress(s): string {
  if (s.audit) return s.audit.leagueReward?.message ?? "本赛季已结算";
  const { detail, bonus } = leagueReward(s);
  if (isSecondTier(s.league)) return `${detail}，赛季末确认升级资格`;
  return `${detail}，预计 €${bonus}M`;
}

function settleLeagueReward(s, promotion, notes: string[]) {
  const { detail, bonus } = leagueReward(s, promotion);
  const label = s.league + leagueRule(s.league).title;
  if (bonus) {
    s.cash = round1(s.cash + bonus);
    recordLedger(s, label, bonus);
  }
  const message = `${detail}，${bonus ? `到账 €${bonus}M` : "未获奖金"}`;
  notes.push(`${label} · ${message}`);
  return { bonus, message };
}
