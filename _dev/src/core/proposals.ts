/* ============================================================
 * 足球总监模拟器 v3 · 5 槽位政治化转会提案桌（proposals.ts）
 * - 夏窗 T03/T04、冬窗 T08 自动呈递 5 份带鲜明政治立场的卷宗：
 *   1) coach_pick    主帅钦点（高话语权/回扣倾向时可 1 AP 暗查产把柄）
 *   2) scout_gem     首席球探数据遗珠（≤22 岁高潜）
 *   3) owner_wish    老板点名要求（随 4 大老板原型动态适配）
 *   4) agent_bundle  超级经纪人暗门（低门槛折扣但附带人情血债）
 *   5) squad_cleanse 队内清洗/逼宫难题（卖人平账 vs 力保核心产更衣室誓言）
 * ============================================================ */

type ProposalSlot =
  | "coach_pick"
  | "scout_gem"
  | "owner_wish"
  | "agent_bundle"
  | "squad_cleanse";

interface PoliticalProposal {
  id: string;
  slot: ProposalSlot;
  sponsorLabel: string;
  badge: string;
  title: string;
  pitch: string;
  approveStakes: string;
  rejectStakes: string;
  kind: "buy" | "sell";
  targetId?: string;
  playerId?: string;
  playerName: string;
  position: string;
  age: number;
  abilityHint: string;
  feeHint: string;
  agencyIndex?: number;
  hasKickbackLead?: boolean;
  investigated?: boolean;
  status: "open" | "approved" | "rejected";
  outcome?: string;
}

function pickProposalMarketPool(s) {
  const base = availableTargets(s).filter((t) => {
    const m = s.market?.[t.player_id];
    if (m && (m.signed || m.gone)) return false;
    return transferWillingness(s, t).allowed;
  });
  return base;
}

function ensurePoliticalProposals(s): PoliticalProposal[] {
  ensureDirector(s);
  if (!isWindowOpen(s) || s.gameOver || footballWorld(s)?.unemployed) return [];
  const wk = currentWindowKey(s);
  const cached = s.director.proposals;
  if (cached && cached.windowKey === wk && Array.isArray(cached.items) && cached.items.length) {
    return cached.items;
  }

  const pool = pickProposalMarketPool(s);
  const usedTargets = new Set<string>();
  const items: PoliticalProposal[] = [];

  const maxAffordable = Math.max(25, round1(usableCash(s) * 1.35));
  const takeFromPool = (pred: (t: any) => boolean, sortFn?: (a: any, b: any) => number) => {
    const unused = pool.filter((t) => !usedTargets.has(t.player_id));
    const affordable = unused.filter((t) => effectiveAskingFee(s, t) <= maxAffordable);
    // 优先在买得起的目标池里匹配政治立场，避免出现预算 €95M 却刷出 €300M 提案的荒唐局面
    let cands = affordable.filter(pred);
    if (!cands.length) cands = affordable;
    if (!cands.length) cands = unused.filter(pred);
    if (!cands.length) cands = unused;
    if (!cands.length) return null;
    if (sortFn) cands = cands.slice().sort(sortFn);
    const chosen = cands[0];
    usedTargets.add(chosen.player_id);
    return chosen;
  };

  const abilityText = (t) => {
    const view = typeof scoutPreview === "function" ? scoutPreview(s, t) : null;
    return view?.ability || t.scouted_ability_range || String(t.true_ability || t.ability || "?");
  };

  // 1) 主帅钦点（严格去明牌：不提前暴露 is_kickback_trap 或 kickback_risk）
  if (s.coach) {
    const t = takeFromPool(
      (x) =>
        (x.age >= 26 || x.is_kickback_trap) &&
        fitsSystem(x, s.coach.tactic),
      (a, b) => b.asking_fee_m - a.asking_fee_m,
    );
    if (t) {
      items.push({
        id: `prop_coach_${wk}`,
        slot: "coach_pick",
        sponsorLabel: `主帅 · ${s.coach.name}`,
        badge: "主帅钦点",
        title: `力荐即战力 ${t.name}`,
        pitch: `${s.coach.name} 坚持「${s.coach.tactic}」体系急需 ${t.name} 立即补强；如需核实其溢价与经纪关联，可先花 1 AP 暗查资金流。`,
        approveStakes: "开启谈判 · 签约后主帅满意但话语权 +5",
        rejectStakes: "直接驳回 · 主帅关系 −6（省预算防扩权）",
        kind: "buy",
        targetId: t.player_id,
        playerName: t.name,
        position: t.position,
        age: t.age,
        abilityHint: abilityText(t),
        feeHint: `€${round1(effectiveAskingFee(s, t))}M`,
        status: "open",
      });
    }
  }

  // 2) 首席球探数据遗珠
  {
    const t = takeFromPool(
      (x) => x.age <= 23,
      (a, b) => (b.potential || 0) - (a.potential || 0) || a.asking_fee_m - b.asking_fee_m,
    );
    if (t) {
      items.push({
        id: `prop_scout_${wk}`,
        slot: "scout_gem",
        sponsorLabel: `首席球探 · ${s.staff?.chief_scout?.name || "球探组"}`,
        badge: "球探遗珠",
        title: `押注高潜新星 ${t.name}`,
        pitch: `数据模型锁定 ${t.age} 岁 ${t.position} ${t.name}，未来升值空间可观；但若主帅偏爱老将，强塞年轻球员可能激化矛盾。`,
        approveStakes: "开启谈判 · 资产增值路线（美资/会员老板青睐）",
        rejectStakes: "搁置报告 · 错失低价小妖，球探略显失落",
        kind: "buy",
        targetId: t.player_id,
        playerName: t.name,
        position: t.position,
        age: t.age,
        abilityHint: abilityText(t),
        feeHint: `€${round1(effectiveAskingFee(s, t))}M`,
        status: "open",
      });
    }
  }

  // 3) 老板点名要求（按 4 类老板原型动态出题）
  {
    const archId = ownerArchetypeId(s);
    const arch = OWNER_ARCHETYPES[archId];
    const t = takeFromPool(
      (x) =>
        archId === "oil_tycoon"
          ? effectivePlayerRenown(x) >= 6800 || x.asking_fee_m >= 35
          : archId === "smart_us"
            ? x.age <= 24 && x.asking_fee_m <= Math.max(25, usableCash(s))
            : true,
      (a, b) =>
        archId === "oil_tycoon"
          ? effectivePlayerRenown(b) - effectivePlayerRenown(a)
          : a.asking_fee_m - b.asking_fee_m,
    );
    if (t) {
      const pitchByOwner: Record<string, string> = {
        oil_tycoon: `主席想要一笔镇得住场面的重磅签约，亲自点名考察 ${t.name}，顺从可换来宝贵的【老板的默许】。`,
        smart_us: `资本方盯上了高性价比资产 ${t.name}，要求以严苛薪资框架低价吃进。`,
        member_club: `会员理事会希望引进符合俱乐部气质的 ${t.name} 提振看台士气。`,
        impatient_family: `家族代表在酒会上相中了 ${t.name}，暗示你最好给个面子推进谈判。`,
      };
      items.push({
        id: `prop_owner_${wk}`,
        slot: "owner_wish",
        sponsorLabel: `董事会 · ${arch.name}`,
        badge: "老板点名",
        title: `回应主席点名 ${t.name}`,
        pitch: pitchByOwner[archId] || `董事会建议优先接触 ${t.name}。`,
        approveStakes: "推进谈判 · 顺从主席意志，信任 +3 并有机会获【老板的默许】",
        rejectStakes: "当面婉拒 · 老板信任 −5（守住薪资与专业底线）",
        kind: "buy",
        targetId: t.player_id,
        playerName: t.name,
        position: t.position,
        age: t.age,
        abilityHint: abilityText(t),
        feeHint: `€${round1(effectiveAskingFee(s, t))}M`,
        status: "open",
      });
    }
  }

  // 4) 超级经纪人暗门搭售
  {
    const t = takeFromPool(
      () => true,
      (a, b) => (b.true_ability || 0) - (a.true_ability || 0),
    );
    if (t) {
      const agIdx = typeof agencyOf === "function" ? agencyOf(t) : 0;
      const agName = agencies[agIdx] || "超级经纪公司";
      items.push({
        id: `prop_agent_${wk}`,
        slot: "agent_bundle",
        sponsorLabel: `掮客 · ${agName}`,
        badge: "经纪暗门 · 附人情债",
        title: `${agName} 暗门引荐 ${t.name}`,
        pitch: `${agName} 愿协助压价并跳过部分阻力，但明确暗示“拿了暗门便利就得背一份人情血债”；也可花 1 AP 暗查对方是否在虚张声势。`,
        approveStakes: "借道谈判 · 解锁球探报告并压价，同时背上【未偿血债】",
        rejectStakes: "拒绝潜规则 · 保持清白，放弃本次暗门折扣",
        kind: "buy",
        targetId: t.player_id,
        playerName: t.name,
        position: t.position,
        age: t.age,
        abilityHint: abilityText(t),
        feeHint: `€${round1(effectiveAskingFee(s, t))}M`,
        agencyIndex: agIdx,
        status: "open",
      });
    }
  }

  // 5) 队内清洗 / 逼宫难题
  {
    const sellable = getSellablePlayers(s, false);
    const ranked = sellable.slice().sort((a, b) => {
      const score = (p) =>
        (hasContractYear(p) ? 40 : 0) +
        (p.age >= 31 && p.wage_k >= 80 ? 35 : 0) +
        (hasTrait(p, COACH_TRUSTEE_TRAIT) ? 25 : 0) +
        (p.wage_k || 0) * 0.25;
      return score(b) - score(a);
    });
    const p = ranked[0];
    if (p) {
      const fac = faction(s, p);
      const isCy = hasContractYear(p);
      items.push({
        id: `prop_cleanse_${wk}`,
        slot: "squad_cleanse",
        sponsorLabel: `更衣室 · ${fac}`,
        badge: isCy ? "合同年逼宫" : "高薪清洗难题",
        title: `抉择去留：${p.name}（周薪 €${p.wage_k}K）`,
        pitch: isCy
          ? `${p.name} 进入合同年且经纪人蠢蠢欲动，现在挂牌还能套现 €${p.market_value_m}M，力保则须承受薪资与更衣室博弈。`
          : `${p.name}（${p.age}岁，属${fac}）占去高额薪资空间，套现可解 FFP 红线，力保留队则能收拢更衣室人心。`,
        approveStakes: "立刻挂牌清洗 · 回笼资金控帽，但可能激怒同派系",
        rejectStakes: "公开力保留队 · 更衣室 +4 并获得【更衣室誓言】筹码",
        kind: "sell",
        playerId: p.player_id,
        playerName: p.name,
        position: p.position,
        age: p.age,
        abilityHint: String(p.ability),
        feeHint: `估值 €${p.market_value_m}M`,
        status: "open",
      });
    }
  }

  s.director.proposals = { windowKey: wk, items };
  return items;
}

function actOnProposal(
  s,
  proposalId: string,
  action: "approve" | "reject" | "investigate",
) {
  const items = ensurePoliticalProposals(s);
  const prop = items.find((x) => x.id === proposalId);
  if (!prop) return { ok: false, message: "该提案已过期或不存在。" };
  if (prop.status !== "open")
    return { ok: false, message: "该提案已完成表态，不可再操作。" };

  if (action === "investigate") {
    if (prop.investigated)
      return { ok: false, message: "已对该提案完成暗查。" };
    if (prop.slot !== "coach_pick" && prop.slot !== "agent_bundle")
      return { ok: false, message: "仅主帅钦点与经纪人暗门提案支持暗查取证。" };
    const scope: InvestigateScope =
      prop.slot === "coach_pick" ? "coach_kickback" : "agent_bluff";
    const res = apInvestigate(s, scope);
    if (!res.ok) return res;
    prop.investigated = true;
    return res;
  }

  if (action === "reject") {
    prop.status = "rejected";
    let msg = "";
    if (prop.slot === "coach_pick") {
      if (s.coach) s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
      msg = `你驳回了主帅力荐的 ${prop.playerName}：守住引援主导权，主帅关系 −6。`;
    } else if (prop.slot === "owner_wish") {
      s.trust = clamp(s.trust - 5, 0, 100);
      msg = `你婉拒了主席点名的 ${prop.playerName}：坚持专业路线，老板信任 −5。`;
    } else if (prop.slot === "squad_cleanse") {
      s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
      grantLeverage(s, "favor_locker_owe", {
        actorId: prop.playerId,
        summary: `你顶住财政压力公开力保 ${prop.playerName} 留队，更衣室骨干愿为你站台。`,
      });
      msg = `你公开力保 ${prop.playerName} 留队：更衣室稳定 +4，并收获【更衣室誓言】筹码！`;
    } else if (prop.slot === "agent_bundle") {
      msg = `你拒绝了经纪人暗门搭售（${prop.playerName}），没有背上额外人情债。`;
    } else {
      msg = `你搁置了球探关于 ${prop.playerName} 的推荐报告。`;
    }
    prop.outcome = msg;
    addNews(s, "board", "提案表态", `回绝提案：${prop.playerName}`, msg, "info");
    syncDominion(s);
    checkFailures(s);
    return { ok: true, message: msg };
  }

  // approve
  if (prop.kind === "sell") {
    const res = startListing(s, prop.playerId);
    if (!res.ok) return res;
    prop.status = "approved";
    prop.outcome = `已将 ${prop.playerName} 摆上货架挂牌套现。`;
    return { ok: true, opened: "listing", message: res.message || prop.outcome };
  }

  // buy proposals（先校验谈判开启成功，再解锁暗门情报与落政治状态）
  const target = getTargetDef(s, prop.targetId);
  if (!target) return { ok: false, message: "目标球员当前不可谈判。" };
  const negRes = startNegotiation(s, prop.targetId);
  if (!negRes.ok) return negRes;
  if (prop.slot === "agent_bundle") {
    freezeEstimate(s, target).revealed = true;
    if (!s.director.inspected.includes(target.player_id))
      s.director.inspected.push(target.player_id);
  }
  prop.status = "approved";

  if (prop.slot === "coach_pick" && s.coach) {
    s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
    s.coach.power = clamp(s.coach.power + 5, 0, 100);
  } else if (prop.slot === "owner_wish") {
    s.trust = clamp(s.trust + 3, 0, 100);
    grantLeverage(s, "favor_owner_owe", {
      actorId: target.player_id,
      summary: `你响应主席意志推进 ${target.name} 转会，换得高层政治好感。`,
      silent: true,
    });
  } else if (prop.slot === "agent_bundle") {
    grantLeverage(s, "debt_owed", {
      title: `${agencies[prop.agencyIndex || 0] || "经纪"}暗门血债`,
      summary: `借助经纪暗门推进 ${target.name} 谈判，本季听证会或后续将遭人情追讨。`,
      target: "agent",
      actorId: target.player_id,
    });
  }

  prop.outcome = `已批准并开启 ${prop.playerName} 的转会谈判。`;
  return { ok: true, opened: "negotiation", message: prop.outcome };
}

// 关窗冷处理结算：装瞎不表态的「主帅钦点 / 老板点名」提案将在关窗时触发敷衍追责。
function settleIgnoredProposals(s) {
  const cached = s.director?.proposals;
  if (!cached || !Array.isArray(cached.items) || !cached.items.length) return [];
  // 只结算当前窗口（夏窗 T04 结束或冬窗 T08 结束）仍未决断的提案。
  if (cached.windowKey !== currentWindowKey(s)) return [];
  const notes: string[] = [];
  for (const prop of cached.items) {
    if (prop.status !== "open") continue;
    if (prop.slot === "coach_pick" && s.coach) {
      prop.status = "rejected";
      prop.outcome = "关窗前始终未表态，被主帅视为冷处理敷衍。";
      s.coach.relation = clamp(s.coach.relation - 5, 0, 100);
      const msg = `整个转会窗对主帅力荐的 ${prop.playerName} 置之不理，${s.coach.name} 心生芥蒂（关系 −5）。`;
      addNews(s, "coach", "冷处理追责", `无视主帅提案：${prop.playerName}`, msg, "warn");
      notes.push(msg);
    } else if (prop.slot === "owner_wish") {
      prop.status = "rejected";
      prop.outcome = "关窗前未回应主席点名，老板颇为不满。";
      s.trust = clamp(s.trust - 4, 0, 100);
      if (s.coach && typeof grantCoachDirt === "function") {
        grantCoachDirt(s, "c_broken_promise", {
          title: `无视主席点名·${prop.playerName}`,
          summary: `你整个窗口对董事会点名的 ${prop.playerName} 避而不答，被主帅抓去向老板打小报告。`,
          clueLabel: "董事会关系线",
          seatTarget: "owner",
          strength: 1,
        });
      }
      const msg = `关窗前始终未回应主席点名的 ${prop.playerName}，老板信任 −4！`;
      addNews(s, "board", "冷处理追责", `无视主席点名：${prop.playerName}`, msg, "warn");
      notes.push(msg);
    }
  }
  if (notes.length) {
    syncDominion(s);
    checkFailures(s);
  }
  return notes;
}
