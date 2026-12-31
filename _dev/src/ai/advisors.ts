// 快捷按钮传递稳定意图，文案调整不改变行为。公关和支持仍由原互动流程处理。
const advisorTopics = {
  coach: ["tactics", "press", "support"],
  scout: ["value", "review", "decline"],
  cfo: ["finance", "sale", "sponsor"],
  agent: ["interest", "salary", "rumor", "renewal"],
};

function advisorFinance(s) {
  return {
    cashM: s.cash,
    availableCashM: usableCash(s),
    ffpMarginM: s.ffpMargin,
    weeklyPayrollK: totalWage(s),
    weeklyCapK: s.wageCap,
    weeklyRoomK: wageRoom(s),
  };
}

function financeSummary(s) {
  const f = advisorFinance(s);
  return (
    "现金 €" +
    f.cashM +
    "M，可用 €" +
    f.availableCashM +
    "M，FFP 余额 €" +
    f.ffpMarginM +
    "M。周薪支出 €" +
    f.weeklyPayrollK +
    "K，工资帽 €" +
    f.weeklyCapK +
    "K，" +
    (f.weeklyRoomK < 0 ? "超额" : "剩余") +
    " €" +
    Math.abs(f.weeklyRoomK) +
    "K/周。" +
    (f.ffpMarginM < 0 ? "先弥补财政缺口。" : "签约前另算分期和顶薪匹配。")
  );
}

// 仅试算公开报价，不调用挂牌、锁价、抽签或出具新报告的入口。
function advisorMarket(s) {
  const pool = new Map<string, ReturnType<typeof evaluate>>();
  const hasQuotes = Object.keys(s.world.quotes ?? {}).length > 0;
  function evaluate(t) {
    const view = scoutPreview(s, t);
    // 没有交易历史时无需为每个人重复计算市场供应量。
    const price = hasQuotes
      ? s.world.quotes[marketKey(s, t, "buy", undefined, true)]
      : undefined;
    const fee = round1(effectiveAskingFee(s, t) * (price?.factor ?? 1));
    const will = transferWillingness(s, t);
    const wage = round1(
      marketWage(s, t.desired_wage_k) *
        (will.tier === "caution" ? will.wageMult : 1),
    );
    const plan = contractWages(s, wage);
    const fit =
      s.coach &&
      fitsSystem({ ...t, traits: view.known ? t.traits : [] }, s.coach.tactic);
    const [low, high = low] = view.ability.split("–").map(Number);
    const registration = registrationPreview(s, { targetId: t.player_id });
    const block = !isWindowOpen(s)
      ? "转会窗关闭，仅作考察"
      : !will.allowed || price?.will === "拒绝"
        ? "暂无加盟意愿"
        : powerStage(s) >= 3
          ? "无自主买人权限"
          : dealRestriction(s, fee) ||
            plan.block ||
            (fee > usableCash(s)
              ? "全款预算不足"
              : plan.change > wageRoom(s)
                ? "工资空间不足"
                : registration.includes("待报名")
                  ? registration
                  : "");
    return {
      t,
      key: marketPerson(t),
      ability: view.ability,
      known: view.known,
      low,
      high,
      fit,
      fee,
      wage,
      change: plan.change,
      registration,
      block,
      cost: round1(fee + (plan.change * 52) / 1000),
    };
  }
  for (const t of allMarketTargets(s)) {
    const key = marketPerson(t);
    if (
      alreadyRegistered(s, t) ||
      currentSeller(s, t) === s.clubId ||
      s.world.youth.some((p) => worldPersonKey(p) === key)
    )
      continue;
    if (!isTargetAvailable(s, t.player_id)) continue;
    if (!pool.has(key) || pool.get(key).block) pool.set(key, evaluate(t));
  }
  return [...pool.values()];
}

type AdvisorTarget = ReturnType<typeof advisorMarket>[number];
function targetSummary(x: AdvisorTarget) {
  return (
    x.t.name +
    "（" +
    x.t.position +
    "，" +
    (x.known ? "能力" : "初评") +
    x.ability +
    "），参考价 €" +
    x.fee +
    "M，预计周薪 €" +
    x.wage +
    "K，含匹配共增加 €" +
    x.change +
    "K/周，" +
    (x.fit ? "契合体系" : "需磨合") +
    "。" +
    (x.block || x.registration)
  );
}

function advisorOptions(s) {
  const rows = advisorMarket(s);
  const available = rows.filter((x) => !x.block);
  // 以同位置可见候选的首年成本中位数作对照，避免用隐藏能力排序。
  function compare(x: AdvisorTarget) {
    const peers = rows
      .filter(
        (y) =>
          y.key !== x.key &&
          y.t.position === x.t.position &&
          y.low <= x.high + 3 &&
          y.high >= x.low - 3,
      )
      .map((y) => y.cost)
      .sort((a, b) => a - b);
    const mid = Math.floor(peers.length / 2);
    const median = peers.length
      ? round1((peers[mid] + peers[peers.length - 1 - mid]) / 2)
      : null;
    return { x, median, gap: median === null ? null : round1(median - x.cost) };
  }
  return { rows, available, compare };
}

function advisorLine(text: string, id = "", recommend = false) {
  return { text, id, recommend };
}
type AdvisorLine = ReturnType<typeof advisorLine>;

function coachAnalysis(s) {
  if (!s.coach) return [advisorLine("当前没有在任主帅，任命后再评估战术。")];
  const tactic = s.coach.tactic;
  const ready = currentRoster(s).filter((p) => !isPlayerOut(s, p));
  // 先按比赛首发槽位统计需求，即使整个位置无人也必须保留。
  const formation = formationSpec(s.coach);
  const required = new Map<string, number>();
  for (const slot of formation.slots) {
    const pos = slot.scoutPos;
    required.set(pos, (required.get(pos) ?? 0) + 1);
  }
  const depth = [...required]
    .map(([pos, slots]) => {
      const group = ready.filter((p) => p.position === pos);
      const fits = group.filter((p) => fitsSystem(p, tactic));
      const best = (fits.length ? fits : group)
        .slice()
        .sort((a, b) => b.ability - a.ability)[0];
      const missing = Math.max(0, slots - group.length);
      return {
        pos,
        slots,
        missing,
        count: group.length,
        fit: fits.length,
        best,
      };
    })
    .sort(
      (a, b) =>
        Number(!b.count) - Number(!a.count) ||
        Number(b.pos === "门将" && !b.count) -
          Number(a.pos === "门将" && !a.count) ||
        b.missing - a.missing ||
        a.fit - b.fit ||
        a.count - b.count ||
        a.pos.localeCompare(b.pos),
    );
  const weak = depth[0];
  if (!weak) return [advisorLine("没有可评估的在队球员。")];
  const lines = [
    advisorLine(
      tactic +
        "下先看" +
        weak.pos +
        "，" +
        formation.code +
        " 需要 " +
        weak.slots +
        " 人，可上场 " +
        weak.count +
        " 人，匹配体系 " +
        weak.fit +
        " 人。" +
        (weak.best
          ? "队内先试 " + weak.best.name + "，留意轮换。"
          : weak.pos === "门将"
            ? "没有可用门将，优先检查报名和伤停，仍缺人就先补门将。"
            : "该位置无人可用，先检查报名、伤停和队内替代。"),
    ),
  ];
  for (const other of depth.slice(1).filter((d) => d.missing > 0)) {
    lines.push(
      advisorLine(
        `${other.pos}需要 ${other.slots} 人，可上场 ${other.count} 人，缺 ${other.missing} 人。`,
      ),
    );
  }
  const { rows, available } = advisorOptions(s);
  const ranked = available
    .filter((x) =>
      depth.some(
        (d) =>
          d.pos === x.t.position &&
          (d.missing > 0 ||
            (x.fit &&
              (d.fit === 0 || d.count <= d.slots || x.low > d.best.ability))),
      ),
    )
    .sort(
      (a, b) =>
        depth.findIndex((d) => d.pos === a.t.position) -
          depth.findIndex((d) => d.pos === b.t.position) ||
        b.low - a.low ||
        a.cost - b.cost ||
        a.key.localeCompare(b.key),
    );
  const choices = ranked.slice(0, 3);
  for (const x of choices) {
    const d = depth.find((item) => item.pos === x.t.position);
    lines.push(
      advisorLine(
        (d.missing > 0
          ? "填补首发缺口"
          : d.fit === 0
            ? "填补战术空缺"
            : d.count <= d.slots
              ? "补轮换"
              : "提高首发能力") +
          " · " +
          targetSummary(x),
        x.key,
        true,
      ),
    );
  }
  if (!choices.length)
    lines.push(
      advisorLine(
        (weak.missing ? "优先解决缺员。" : "暂缓引援。") +
          (!isWindowOpen(s)
            ? "转会窗关闭，开窗后再复核。"
            : available.length
              ? "未找到明确提升。"
              : rows.find((x) => x.block)?.block || "暂无可谈人选。"),
      ),
    );
  lines.push(advisorLine(financeSummary(s)));
  return lines;
}

// 推荐记录只接受本档本队本任期。没有结构化引用的老对话只在首个任期内按唯一姓名关联。
function adviceScope(s) {
  const terms = footballWorld(s).terms;
  return [s.clubId, terms.length, terms.at(-1)?.from, s.coach?.coach_id].join(
    "/",
  );
}

function scoutComparison(
  item: ReturnType<ReturnType<typeof advisorOptions>["compare"]>,
) {
  const { x, median, gap } = item;
  const price =
    median === null
      ? "缺少同位置、能力相近的可比报价，暂不能确认折价"
      : "同类首年成本中位 €" +
        median +
        "M，" +
        (gap > 0
          ? "低 €" + gap + "M"
          : gap < 0
            ? "高 €" + Math.abs(gap) + "M，警惕溢价"
            : "没有价格优势");
  return advisorLine(
    targetSummary(x) +
      "。首年约 €" +
      x.cost +
      "M，" +
      price +
      "。" +
      (x.known ? "签前复查条款。" : "先精查再决定。"),
    x.key,
  );
}

function scoutAssessment(s, review: boolean, selected: string[]) {
  const { rows, available, compare } = advisorOptions(s);
  if (!review) {
    const ranked = available
      .filter((x) => !selected.length || selected.includes(x.key))
      .map(compare)
      .sort(
        (a, b) =>
          (b.gap ?? -Infinity) - (a.gap ?? -Infinity) ||
          Number(b.x.fit) - Number(a.x.fit) ||
          a.x.cost - b.x.cost ||
          a.x.key.localeCompare(b.x.key),
      );
    if (!ranked.length) {
      const watch = rows
        .filter(
          (x) =>
            (!selected.length || selected.includes(x.key)) &&
            (!isWindowOpen(s) || x.block.includes("待报名")),
        )
        .map(compare)
        .filter((o) => o.gap > 0)
        .sort((a, b) => b.gap - a.gap);
      const note = !isWindowOpen(s)
        ? "开窗后复查市场。"
        : rows[0]?.block || "继续观察。";
      return [
        advisorLine(
          "暂无可直接签下的折价人选。" +
            note +
            (watch.length ? "仅列观察名单。" : ""),
        ),
        ...watch.slice(0, 2).map(scoutComparison),
      ];
    }
    const deals = ranked.filter((x) => x.gap > 0);
    if (!deals.length)
      return [
        advisorLine("暂未发现明确折价，以下仅供对照。"),
        ...ranked.slice(0, 2).map(scoutComparison),
      ];
    return deals.slice(0, 3).map(scoutComparison);
  }
  const scope = adviceScope(s);
  const source = s.chatLog.findLast(
    (m) =>
      m.save === s.world.id &&
      m.role === "coach" &&
      m.side === "ai" &&
      m.turn <= absTurn(s) &&
      (m.advisor
        ? m.advisor.scope === scope &&
          m.advisor.topic === "tactics" &&
          m.advisor.recommendations.length > 0
        : footballWorld(s).terms.length === 1 &&
          /引进|推荐|关注|签下/.test(m.text)),
  );
  const current = [...s.squad, ...s.loanedPlayers, ...s.world.youth];
  const names = new Map<string, string>();
  const people = new Map<string, any>();
  for (const t of allMarketTargets(s)) {
    names.set(marketPerson(t), t.name);
    people.set(marketPerson(t), t);
  }
  for (const p of [...s.world.former, ...current]) {
    names.set(personKey(p), p.name);
    people.set(personKey(p), p);
  }
  let keys: string[] = source?.advisor?.recommendations;
  if (!keys && source) {
    keys = [...names]
      .filter(
        ([id, name]) =>
          source.people.includes(id) ||
          mentionsPerson(source.text, people.get(id)),
      )
      .map(([id]) => id);
    if (
      !selected.length &&
      new Set(keys.map((k) => names.get(k))).size < keys.length
    )
      return [
        advisorLine("推荐中有同名人选，请指定球员 ID：" + keys.join("、")),
      ];
  }
  if (!keys?.length)
    return [
      advisorLine(
        "本任期暂无可核实的主帅引援推荐。先请主帅分析阵容，或提供目标姓名。",
      ),
    ];
  // 不把主帅原话当新指令，也不把旧时点的价格当今天的报价。
  return keys
    .filter((k) => !selected.length || selected.includes(k))
    .map((key) => {
      const p = current.find((p) => personKey(p) === key);
      if (p)
        return advisorLine(
          p.name + " 已在队或由本队持有合同，排除买入建议。",
          key,
        );
      const item = rows.find((x) => x.key === key);
      if (!item)
        return advisorLine(
          (names.get(key) || "原目标") + " 已不在当前市场，请重新核实归属。",
          key,
        );
      const line = scoutComparison(compare(item));
      line.text = `复核 S${source.season} T${source.round} 推荐 · ${line.text}`;
      return line;
    });
}

function declineAnalysis(s, ids: string[]) {
  const players = s.squad.filter(
    (p) => !ids.length || ids.includes(personKey(p)),
  );
  const changes = players.filter((p) => p.profile?.beforeGrowth !== undefined);
  const down = changes
    .filter((p) => p.profile.beforeGrowth > p.ability)
    .sort(
      (a, b) =>
        b.profile.beforeGrowth -
        b.ability -
        (a.profile.beforeGrowth - a.ability),
    );
  if (down.length)
    return down
      .slice(0, 3)
      .map((p) =>
        advisorLine(
          p.name +
            " S" +
            p.profile.last +
            " 成长结算前 " +
            p.profile.beforeGrowth +
            " → 当前 " +
            p.ability +
            "，下降 " +
            (p.profile.beforeGrowth - p.ability) +
            " 点。复查负荷和轮换。",
          personKey(p),
        ),
      );
  const risks = players
    .filter((p) => p.age >= 32 || medicallyOut(p))
    .sort((a, b) => b.age - a.age);
  return [
    advisorLine(
      changes.length
        ? "可比记录中暂无明确下降，短期状态不等于能力下滑。"
        : "缺少历史对照，无法确认谁已经下滑。",
    ),
    ...risks
      .slice(0, 3)
      .map((p) =>
        advisorLine(
          p.name +
            " · " +
            p.age +
            " 岁" +
            (medicallyOut(p) ? "，伤停中" : "") +
            "，仅列入观察，换季后再比较。",
          personKey(p),
        ),
      ),
  ];
}

// 只读取还有效的正式报价；解约金选项并非买方实际出价。
function advisorOffers(s, p) {
  if (!isWindowOpen(s)) return [];
  const list = s.listing;
  const offers =
    list?.playerId === p.player_id
      ? list.offers.filter(
          (o) => o.id !== "release" && o.id !== list.refusal?.offer,
        )
      : [];
  const board = s.deadlineBoard;
  const bid =
    board?.season === s.season &&
    board.round === s.round &&
    board.lines.find(
      (l) =>
        l.kind === "bid" && l.status === "open" && l.playerId === p.player_id,
    );
  return bid
    ? [
        ...offers,
        {
          buyer: bid.buyerName,
          total: bid.fee,
          immediate: bid.fee,
          title: bid.title,
        },
      ]
    : offers;
}

// 资金目标只读取玩家输入的欧元金额，禁止将模型推测、周薪或无单位数字当转会现金。
function fundingGoal(question: string, cash: number) {
  const text = question.normalize("NFKC");
  const additional =
    /(?:筹集|筹得|筹措|筹资|筹款|筹到|凑齐|回笼|净收|还差|缺口|筹够|筹|套现|回血)(?:资金|现金)?(?:目标|为|是|至少|约|共计|达到|需要|到|[:\s])*/g;
  const payment =
    /(?:支付|付款|支出|花费|花掉|付清|付出|付款目标)(?:金额|目标|为|是|至少|约|共计|达到|[:\s])*/g;
  const amounts: number[] = [];
  for (const pattern of [additional, payment]) {
    for (const match of text.matchAll(pattern)) {
      const tail = text.slice(match.index + match[0].length);
      if (!/^(?:[€$¥£+\-\d]|人民币|美元|欧元|EUR)/i.test(tail)) continue;
      const money =
        /^(€|欧元|EUR)?\s*(\d+(?:\.\d+)?)\s*(百万|万|亿|千|M|K)?\s*(欧元|欧|EUR)?(?!\s*(?:[.,]\d|[A-Za-z0-9%/万亿千元]|美元|人民币|每周|周薪))/i.exec(
          tail,
        );
      if (!money) return { error: true };
      const [, currency, digits, scale, suffix] = money;
      const unit = scale?.toUpperCase();
      if (!currency && !suffix && unit !== "M" && unit !== "K")
        return { error: true };
      const multiplier = {
        M: 1,
        K: 0.001,
        百万: 1,
        万: 0.01,
        亿: 100,
        千: 0.001,
      };
      const amount = Number(digits) * (unit ? multiplier[unit] : 0.000001);
      if (!(amount > 0) || !Number.isSafeInteger(Math.round(amount * 1e6)))
        return { error: true };
      // 明确的额外筹资优先，支付总额才需要减去可用现金。
      const net = pattern === additional ? amount : Math.max(0, amount - cash);
      amounts.push(Math.ceil(net * 10 - 1e-8) / 10);
    }
    if (amounts.length) break;
  }
  if (new Set(amounts).size > 1) return { error: true };
  return { target: amounts[0] };
}

function saleAnalysis(s, ids: string[], question: string) {
  const room = wageRoom(s);
  const cash = usableCash(s);
  const goal = fundingGoal(question, cash);
  if (goal.error)
    return [
      advisorLine(
        "请明确一个筹资目标和欧元单位，例如额外筹集 €79M 或支付 8000 万欧元。",
      ),
    ];
  const target = goal.target;
  const required = Math.max(target ?? 0, -cash, 0);
  const need = required > 0 || s.ffpMargin < 0 || room < 0;
  const lineup = currentRoster(s).filter((p) => !isPlayerOut(s, p));
  const candidates = getSellablePlayers(s, true).filter(
    (p) => !ids.length || ids.includes(personKey(p)),
  );
  const choices = candidates
    .map((p) => {
      const reserve = lineup
        .filter((q) => q !== p && q.position === p.position)
        .sort((a, b) => b.ability - a.ability)[0];
      const bids = advisorOffers(s, p);
      // 优先比较扣完二转分成的净回款，防止高额尾款抬高排名。
      const proceeds = (o) =>
        saleAmounts(p, o.total, o.immediate, o.subsidyCost || 0).net;
      const offer = bids.sort((a, b) => proceeds(b) - proceeds(a))[0];
      const total = offer?.total ?? p.market_value_m;
      const immediate = offer?.immediate ?? total;
      const { share, net, ffp } = saleAmounts(
        p,
        total,
        immediate,
        offer?.subsidyCost || 0,
      );
      const covers =
        net >= required && ffp + s.ffpMargin >= 0 && room + p.wage_k >= 0;
      // 每缺一个可用替补增加 30 点风险，绝对核心额外计 20 点。
      const loss =
        (p.role_promise === "绝对核心" ? 20 : 0) +
        (reserve ? Math.max(0, p.ability - reserve.ability) : 30);
      return {
        p,
        reserve,
        offer,
        total,
        immediate,
        share,
        net,
        ffp,
        covers,
        loss,
      };
    })
    .sort(
      (a, b) =>
        (required > 0 ? Number(!!b.offer) - Number(!!a.offer) : 0) ||
        Number(b.covers) - Number(a.covers) ||
        (required > 0 && !a.covers && !b.covers ? b.net - a.net : 0) ||
        a.loss - b.loss ||
        Number(!!b.offer) - Number(!!a.offer) ||
        Number(b.p.age >= 30) - Number(a.p.age >= 30) ||
        b.net - a.net ||
        personKey(a.p).localeCompare(personKey(b.p)),
    );
  // 每人只计一份有效报价。估值、未到期分期和没有买家的球员都不算在手资金。
  const projected = round1(
    choices.reduce((sum, x) => sum + (x.offer ? Math.max(0, x.net) : 0), 0),
  );
  const gap = Math.max(0, round1(required - projected));
  const targetLine =
    target === undefined
      ? ""
      : `新增筹资目标 €${target}M，可用现金 €${cash}M。在手报价若全部成交，本期净收 €${projected}M，缺口 €${gap}M。` +
        (gap > 0
          ? "当前报价不足，估值不能当作到账资金。"
          : "筹资前核对成交与补位条件。");
  const lines = [
    advisorLine(
      targetLine +
        (need
          ? "优先弥补缺口。"
          : "目前没有现金、FFP 或周薪缺口，可暂不出售。") +
        "先看能补位的球员，避免为高价拆掉核心。" +
        (!isWindowOpen(s) ? "当前关窗，仅作下窗预估。" : ""),
    ),
  ];
  if (!choices.length) lines.push(advisorLine("暂无可出售人选。"));
  for (const {
    p,
    reserve,
    offer,
    total,
    immediate,
    share,
    net,
    ffp,
  } of choices.slice(0, 3)) {
    const replacement = reserve
      ? "内部补位 " +
        reserve.name +
        "（能力 " +
        reserve.ability +
        "），转会成本 €0M"
      : "缺同位置替补，外购成本未知";
    lines.push(
      advisorLine(
        p.name +
          " · " +
          p.role_promise +
          "，" +
          p.age +
          " 岁" +
          (p.age >= 30 ? "，注意折旧" : "") +
          "。" +
          (offer ? offer.buyer + " 报价" : "无报价，假设按市值全款") +
          " €" +
          total +
          "M，首期 €" +
          immediate +
          "M，分成 €" +
          share +
          "M，本期净收 €" +
          net +
          "M" +
          (required > 0
            ? `（单笔${offer ? "" : "预估"}差额 €${Math.max(0, round1(required - net))}M）`
            : "") +
          "，后续 €" +
          round1(total - immediate) +
          "M，FFP 改善 €" +
          ffp +
          "M，释放 €" +
          p.wage_k +
          "K/周。" +
          replacement +
          "。",
        personKey(p),
      ),
    );
  }
  return lines;
}

function sponsorAnalysis(s) {
  const p = s.sponsor;
  if (!p) return [advisorLine("目前没有胸前赞助合同，先查看可签约方案。")];
  const status = p.collapsed
    ? "已违约，剩余款项不能计入预算"
    : p.tailPaid
      ? "尾款已收 €" + p.tailAmount + "M"
      : "T09 待收 €" + p.tailAmount + "M，未到账前不要提前支用，暂不能保证履约";
  return [
    advisorLine(
      p.name +
        " · 合同首付 €" +
        p.upfront +
        "M" +
        (p.isExisting ? "（存续合同）" : "（已结算）") +
        "，" +
        status +
        "。",
    ),
  ];
}

// 外部经纪人只用已公开消息、合同期限、正式报价和球员已表达的意愿。
function agentInterest(s, regional: boolean, ids: string[]) {
  const lines: AdvisorLine[] = [];
  const interested = (buyer: string, title = "") => {
    if (regional)
      return /沙特|死敌/.test(buyer) || s.director.relations[buyer] <= -20;
    const club = CLUBS_DB.clubs.find((c) => c.display_name === buyer);
    return (
      /豪门/.test(buyer + title) ||
      (club && clubRepTier(worldReputation(s, club.club_id)).code === "T1")
    );
  };
  for (const p of s.squad) {
    const key = personKey(p);
    if (
      ids.length
        ? !ids.includes(key)
        : !regional && p.role_promise !== "绝对核心"
    )
      continue;
    for (const o of advisorOffers(s, p)) {
      if (interested(o.buyer, o.title))
        lines.push(
          advisorLine(
            "S" +
              s.season +
              " T" +
              s.round +
              " 在手正式报价 · " +
              o.buyer +
              " 求购 " +
              p.name +
              " €" +
              o.total +
              "M，尚未成交。",
            key,
          ),
        );
    }
    const request = p.exitRequest;
    if (request?.bid && interested(request.bid.buyer))
      lines.push(
        advisorLine(
          "第 " +
            request.rejected +
            " 回合已拒绝 " +
            request.bid.buyer +
            " 对 " +
            p.name +
            " 的报价，球员希望重谈，当前不能直接成交。",
          key,
        ),
      );
    // 只读本季已公布的转会新闻，传闻不升级成报价。
    for (const n of s.news) {
      if (n.season !== s.season || n.round > s.round || n.kind !== "transfer")
        continue;
      const msg = n.title + " " + n.text;
      if (
        !msg.includes(p.name) ||
        !/传闻|有意引进|表达兴趣|有意求购/.test(msg) ||
        /否认|辟谣|已签|不再/.test(msg)
      )
        continue;
      const buyer = CLUBS_DB.clubs.find(
        (c) =>
          c.club_id !== s.clubId &&
          msg.includes(c.display_name) &&
          interested(c.display_name),
      );
      if (buyer)
        lines.push(
          advisorLine(
            "S" +
              n.season +
              " T" +
              n.round +
              " " +
              buyer.display_name +
              " · " +
              p.name +
              (/传闻/.test(msg) ? " 仅有传闻" : " 公开兴趣") +
              "，不能当作正式报价。",
            key,
          ),
        );
    }
  }
  return lines.length
    ? lines.slice(0, 3)
    : [
        advisorLine(
          "暂无可核实的" +
            (regional ? "沙特或死敌" : "豪门挖角") +
            "线索。建议先查临近到期合同，等正式报价再谈。",
        ),
      ];
}

function renewalAdvice(s, ids: string[]) {
  const players = s.squad.filter(
    (p) => !p.incoming && (!ids.length || ids.includes(personKey(p))),
  );
  function issue(p) {
    if (p.renewAfter > worldTurn(s)) return "本回合拒绝再谈，冷静后联系";
    if (p.exitRequest || p.profile?.request === "request_transfer")
      return "已申请离队，先了解诉求";
    if (p.profile?.request === "request_renewal") return "已要求续约，先谈角色";
    return "";
  }
  return players
    .sort(
      (a, b) =>
        a.contract_years - b.contract_years ||
        Number(!!issue(b)) - Number(!!issue(a)) ||
        personKey(a).localeCompare(personKey(b)),
    )
    .slice(0, 3)
    .map((p) =>
      advisorLine(
        p.name +
          " 剩余 " +
          p.contract_years +
          " 年，" +
          (issue(p) || "暂无明确表态，先询问留队意愿") +
          "。",
        personKey(p),
      ),
    );
}

function salaryAdvice(s, ids: string[]) {
  const active = s.negotiation?.mode === "buy" ? s.negotiation : null;
  const t = ids.length
    ? allMarketTargets(s).find((t) => ids.includes(marketPerson(t)))
    : active && getTargetDef(s, active.targetId);
  const general =
    "比较全期工资与一次性签字费或佣金。延长年限会增加总承诺，别为压薪许诺无法兑现的核心位置。";
  if (!t) return [advisorLine(general + "提供目标姓名或打开谈判后可试算。")];
  const will = transferWillingness(s, t);
  if (!isTargetAvailable(s, t.player_id) || !will.allowed)
    return [advisorLine(t.name + " 当前不可直接买入，先确认可谈状态。")];
  const neg =
    active?.targetId === t.player_id
      ? active
      : {
          mode: "buy",
          targetId: t.player_id,
          role: t.desired_role,
          years: 3,
          commission: 0,
          willingness: will,
        };
  const preview = (n) => {
    const wage = demandedWage(s, n);
    const cost = round1((wage * 52 * n.years) / 1000 + n.commission);
    return (
      n.years +
      " 年、佣金 €" +
      n.commission +
      "M，预计索薪 €" +
      wage +
      "K/周，工资加佣金约 €" +
      cost +
      "M"
    );
  };
  const alternate = {
    ...neg,
    years: neg.years === 5 ? 4 : neg.years + 1,
    commission: Math.min(8, neg.commission + 1),
  };
  return [
    advisorLine(
      t.name +
        " · " +
        will.label +
        "，按" +
        neg.role +
        "试算，" +
        preview(neg) +
        "。对比 " +
        preview(alternate) +
        "。" +
        general +
        "对方尚未承诺接受。",
      marketPerson(t),
    ),
  ];
}

// 离线或路由无法完成时才使用本地词表。快捷问题由入口标识直接定位。
const targetPosition = /边后卫|后腰|中卫|门将|前锋|边锋|中场/;

// 明确位置优先，省略位置时沿用同一任期、同一角色上次指出的缺口。
function targetQuestion(role: string, text: string) {
  if (!["coach", "scout", "agent"].includes(role)) return false;
  if (/出售|卖谁|买家|续约|下滑|溢价|水分/.test(text)) return false;
  return /买谁|买哪个|哪个球员|要谁|去淘|人选|候选|推荐谁|推荐个|推荐几|找个替补|便宜点/.test(text) ||
    targetPosition.test(text) && /推荐|补强|引进|签|买|便宜|替补|找/.test(text);
}

function advisorTargets(s, question: string, role: string): AdvisorLine[] {
  const previous = s.chatLog.findLast((m) =>
    m.role === role && m.side === "ai" && m.save === s.world.id &&
    (!m.advisor || m.advisor.scope === adviceScope(s)));
  const position = question.match(targetPosition)?.[0] ??
    previous?.text.match(targetPosition)?.[0] ?? coachWishes(s).weakPos;
  const amount = /(?:预算|不超过|最多|上限|€)\s*(\d+(?:\.\d+)?)|([\d]+(?:\.\d+)?)\s*[mM]以内/.exec(question);
  const budget = Math.min(usableCash(s), amount ? Number(amount[1] || amount[2]) : Infinity);
  const cheap = /便宜|性价比|淘|低价/.test(question);
  const rows = new Map<string, {
    key: string; name: string; age: number; ability: string;
    fee: number; wage: number; fit: boolean; rating: number;
  }>();
  // 挂牌市场已有真实要价，覆盖同一人的全库参考价。
  const direct = searchWorldPlayers(s, {
    position, affordableOnly: true, maxFee: budget,
    willingOnly: true, excludeUntouchable: true, limit: 100,
    sortBy: cheap ? "fee_asc" : "ability_desc",
  });
  for (const hit of direct.hits) {
    const p = hit.player;
    if (p.position !== position || hit.windowTransferred || hit.askEst > budget) continue;
    const view = scoutPreview(s, p);
    rows.set(hit.key, {
      key: hit.key, name: p.name, age: p.age, ability: view.ability,
      fee: hit.askEst, wage: round1(p.wage_k * (hit.willing.wageMult || 1)),
      fit: !!s.coach && fitsSystem({ ...p, traits: view.known ? p.traits : [] }, s.coach.tactic),
      rating: hit.ability,
    });
  }
  for (const item of advisorMarket(s)) {
    const { t, key, ability, fee, wage, fit, low, high } = item;
    if (t.position !== position) continue;
    rows.delete(key);
    if (fee > budget || t.marketCategory === "loan" || isWindowTransferred(s, key) ||
        !transferWillingness(s, t).allowed || (isWindowOpen(s) && item.block)) continue;
    rows.set(key, { key, name: t.name, age: t.age, ability, fee, wage, fit, rating: (low + high) / 2 });
  }
  const picks = [...rows.values()]
    .filter((x) => contractWages(s, x.wage).change <= wageRoom(s))
    .sort((a, b) => Number(b.fit) - Number(a.fit) ||
      (cheap ? a.fee - b.fee : b.rating - a.rating) || a.fee - b.fee)
    .slice(0, 4);
  if (!picks.length) return [advisorLine(`预算 €${budget}M 和现有薪资空间内暂无愿意加盟的${position}，可考虑租借。`)];
  return picks.map((x) => advisorLine(
    `${x.name} · ${x.age}岁${position} · 初评 ${x.ability} · 参考 €${x.fee}M · 预计周薪 €${x.wage}K · 有加盟意愿，${x.fit ? "契合打法" : "需磨合"}`,
    x.key, true,
  ));
}

function localTopic(role, q) {
  if (
    role === "coach" &&
    !supportMessage(q) &&
    !/发布会|炮轰/.test(q) &&
    /战术|引援|买谁|补强|阵容|适配/.test(q)
  )
    return "tactics";
  if (role === "scout") {
    if (/下滑|衰退|退步/.test(q)) return "decline";
    if (/推荐|水分|主帅|溢价/.test(q)) return "review";
    if (/市场|抄底|便宜|性价比/.test(q)) return "value";
  }
  if (role === "cfo") {
    if (
      /卖|出售|套现|回血|筹集|筹款|筹资|筹措|筹到|净收|凑齐|额外筹|再筹|筹够|筹得/.test(
        q,
      )
    )
      return "sale";
    if (/赞助/.test(q)) return "sponsor";
    if (/工资|薪资|预算|财务|FFP|现金|红线/i.test(q)) return "finance";
  }
  if (role === "agent") {
    if (/续约|到期|留队|意愿/.test(q)) return "renewal";
    if (/压薪|工资|周薪|薪水/.test(q)) return "salary";
    if (/沙特|死敌/.test(q)) return "rumor";
    if (/挖|买家|豪门|报价|兴趣/.test(q)) return "interest";
  }
}

function advisorEvidence(
  s,
  topic,
  ids: string[],
  question = "",
  role = "coach",
): AdvisorLine[] {
  switch (topic) {
    case "targets":
      return advisorTargets(s, question, role);
    case "tactics": {
      const named = s.squad.filter((p) => ids.includes(personKey(p)));
      if (named.length && s.coach)
        return named.map((p) =>
          advisorLine(
            p.name +
              " · " +
              p.position +
              "，" +
              p.role_promise +
              "，" +
              (fitsSystem(p, s.coach.tactic) ? "契合" : "需要适应") +
              s.coach.tactic +
              "。" +
              (isPlayerOut(s, p) || !currentRoster(s).includes(p)
                ? "当前无法出场，先检查资格和健康。"
                : "建议先安排轮换，复查比赛表现。"),
            personKey(p),
          ),
        );
      return coachAnalysis(s);
    }
    case "review":
      return scoutAssessment(s, true, ids);
    case "value":
      return scoutAssessment(s, false, ids);
    case "decline":
      return declineAnalysis(s, ids);
    case "finance":
      return [advisorLine(financeSummary(s))];
    case "sale":
      return saleAnalysis(s, ids, question);
    case "sponsor":
      return sponsorAnalysis(s);
    case "salary":
      return salaryAdvice(s, ids);
    case "renewal":
      return renewalAdvice(s, ids);
    case "interest":
    case "rumor":
      return agentInterest(s, topic === "rumor", ids);
    default:
      return [];
  }
}

function advisorDirectory(s, role, question: string) {
  // 市场点名不受首批 24 人上限影响，未开口的目标不进入模型上下文。
  if (!["scout", "agent", "coach"].includes(role)) return [];
  return allMarketTargets(s)
    .filter(
      (t) => mentionsPerson(question, t) || question.includes(marketPerson(t)),
    )
    .map((t) => ({
      id: marketPerson(t),
      name: t.name,
      position: t.position,
      status: "市场",
    }));
}

// 金额必须连同单位出现于证据，模型不能创造新交易、承诺或披露隐藏数值。
function validAdvisorReply(plan, lines: AdvisorLine[]): boolean {
  if (typeof plan?.text !== "string" || !plan.text.trim() || plan.text.length > 1200 ||
      Object.keys(plan).some((key) => !["text", "highlightIds"].includes(key))) return false;
  if (plan.highlightIds && (!Array.isArray(plan.highlightIds) ||
      plan.highlightIds.some((id) => !lines.some((line) => id && line.id === id)))) return false;
  const normalize = (text: string) => text.normalize("NFKC").replace(/\s/g, "").toUpperCase();
  const evidence = normalize(lines.map((line) => line.text).join("。"));
  const answer = normalize(plan.text);
  const amounts = /€[+−-]?\d+(?:\.\d+)?[MK]?|\d+(?:\.\d+)?(?:[MK]|万欧元|亿欧元)/g;
  const allowed = new Set(evidence.match(amounts));
  if ((answer.match(amounts) ?? []).some((value) => !allowed.has(value))) return false;
  if (/(已|正式)(经)?(成交|签约|承诺|报价|接受报价|达成协议)|保证首发|真实能力|隐藏潜力/.test(answer)) return false;
  return (answer.match(/(?:能力|潜力|初评)[:为]?\d+(?:[–-]\d+)?/g) ?? [])
    .every((value) => evidence.includes(value));
}

async function answerConsultation(
  s,
  cfg,
  role,
  question,
  speaker,
  topic,
  ids: string[],
  messageId,
  keywords: string[] = [],
) {
  const scope = adviceScope(s);
  const lines = advisorEvidence(s, topic, ids, question, role);
  if (!lines.length)
    lines.push(advisorLine("暂无符合条件的记录，请核对球员归属或当前报告。"));
  const recommendations = lines.filter((l) => l.recommend).map((l) => l.id);
  const focus = ids.slice().sort().join("|");
  const previous = s.chatLog.findLast(
    (m) =>
      m.save === s.world.id &&
      m.side === "ai" &&
      m.role === role &&
      m.turn <= absTurn(s) &&
      m.advisor?.scope === scope &&
      m.advisor.topic === topic &&
      m.advisor.focus === focus,
  );
  const fingerprint = stableUnitHash(JSON.stringify(lines));
  // 消息自身含来源编号、赛季和回合。仅保存推荐对象的可见依据。
  const advisor = {
    scope,
    topic,
    focus,
    fingerprint,
    recommendations,
    reasons: lines.filter((line) => line.recommend).map((line) => line.text),
  };
  // 保留上次结论用于比较，具体追问每次都重新作答。
  const changed = previous && previous.advisor.fingerprint !== fingerprint;
  const plan = await runSkill(s, cfg, "advice", {
    phase: "advisor",
    messageId,
    role,
    topic,
    question,
    ids,
    keywords,
    observed: { season: s.season, round: s.round, club: s.clubId },
    evidence: lines.map((line, index) => ({
      index,
      id: line.id,
      summary: line.text,
    })),
  });
  // 同一回合也可能改合同或报名，异步返回后重新取数，丢弃过期建议。
  if (
    cfg.enabled &&
    stableUnitHash(JSON.stringify(advisorEvidence(s, topic, ids, question, role))) !==
      fingerprint
  )
    return answerConsultation(
      s,
      { enabled: false },
      role,
      question,
      speaker,
      topic,
      ids,
      messageId,
      keywords,
    );
  const valid = validAdvisorReply(plan, lines);
  const legacy = plan && Object.keys(plan).length === 1 &&
    Number.isInteger(plan.highlight) && !!lines[plan.highlight];
  const local = lines.map((line, i) =>
    legacy && i === plan.highlight ? "重点 · " + line.text : line.text,
  ).join("\n");
  const text = valid ? plan.text.trim() : (changed ? "按最新情况重新评估。" : "") + local;
  return {
    speaker,
    text,
    ids: [...new Set([...ids, ...lines.map((l) => l.id).filter(Boolean)])],
    advisor,
    support: false,
    delta: 0,
    viaLLM: valid || !!legacy,
  };
}
