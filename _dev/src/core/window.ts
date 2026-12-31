// 计时使用前台实际经过的毫秒。读档时不继承上次会话的墙钟。
function elapsedDeadline(s, ms: number) {
  const b = s.deadlineBoard;
  if (!b || b.paused || b.round !== s.round || s.gameOver) return;
  b.hoursLeft = Math.max(0, b.hoursLeft - ms / 60000);
  // 替代人选只保留两小时，其他战线继续使用完整窗口。
  for (const line of b.lines) {
    if (line.status === "open" && b.hoursLeft <= (line.expiresAt ?? 0)) {
      line.status = "expired";
      line.outcome = b.hoursLeft ? "替代人选已离场" : "窗口关闭";
      remember(s, "截止日 · " + line.title + " · " + line.outcome, null, "转会");
    }
  }
  if (!b.hoursLeft) {
    if (s.negotiation?.mode === "buy") s.negotiation = null;
    if (Array.isArray(s.negotiations))
      s.negotiations = s.negotiations.filter((n) => n?.mode !== "buy");
    s.listing = null;
    s.listings = [];
  }
}
function deadlineBlocked(s) {
  const b = s.deadlineBoard;
  return b?.round === s.round && (b.paused || b.hoursLeft <= 0);
}
function dealRestriction(s, fee: number) {
  if (s.gameOver || footballWorld(s)?.unemployed) return "离任后不能操作原球队";
  if (deadlineBlocked(s)) return "截止日已暂停或结束";
  if (s.director.ban === currentWindowKey(s)) return "本窗禁止注册新援";
  if (
    s.director.cap === currentWindowKey(s) &&
    s.seasonStats.bought + fee > s.seasonStats.sold
  )
    return (
      "本窗净投入上限 €0M，尚差 €" +
      round1(s.seasonStats.bought + fee - s.seasonStats.sold) +
      "M"
    );
  return "";
}
// 普通谈判和情报板共用同一只时钟。到点时中止交易，不能继续用已过期的谈判对象。
function spendNegotiationTime(s, minutes: 30 | 60) {
  const board = s.deadlineBoard;
  if (board?.round !== s.round) return true;
  if (deadlineBlocked(s)) return false;
  elapsedDeadline(s, minutes * 1000);
  return board.hoursLeft > 0;
}

function deadlineAction(s, id: string, action: string) {
  const b = s.deadlineBoard;
  const line = b?.lines.find((l) => l.id === id && l.status === "open");
  if (!line || b.paused || b.round !== s.round || !line.target)
    return { ok: false, message: "无法修改本战线" };
  if (action === "check") {
    if (b.hoursLeft < 1 || line.checked)
      return { ok: false, message: "无法重复体检或时间不足" };
    line.checked = true;
    line.desc += line.riskInjury ? " · 医生建议复查" : " · 体检通过";
    elapsedDeadline(s, 60000);
  } else {
    if (b.hoursLeft < 0.5) return { ok: false, message: "剩余时间不足" };
    // 加价始终作用于完整买断价，租借费按最终价格重新取一成。
    const current = line.buyout ?? line.fee;
    if (action === "loan") {
      if (line.buyout || !canLoanInTarget(line.target))
        return { ok: false, message: "不可改租" };
      line.buyout = current;
    } else if (action === "raise" && !line.priority) {
      line.priority = true;
      if (line.buyout) line.buyout = round1(current + 2);
      else line.fee = round1(current + 2);
    } else {
      return { ok: false, message: "无法重复加价或操作无效" };
    }
    if (line.buyout) {
      line.fee = round1(line.buyout * 0.1);
      line.acceptLabel =
        "租入 €" + line.fee + "M · 可买断 €" + line.buyout + "M";
    } else line.acceptLabel = "提交报价 €" + line.fee + "M";
    elapsedDeadline(s, 30000);
  }
  return { ok: true, message: line.desc };
}

function negotiateExit(s, kind: string) {
  if (deadlineBlocked(s)) return { ok: false, message: "截止日已暂停或结束" };
  const refusal = s.listing?.refusal;
  if (!refusal) return { ok: false, message: "没有待处理意愿" };
  const { offer, reason } = refusal;
  if (kind !== reason)
    return { ok: false, message: "球员仍然拒绝，尝试其他条件或下家" };
  // 先核实原买家仍能接收球员，避免在无效交易上付出补薪或士气代价。
  const player = findPlayer(s, s.listing.playerId);
  const bid = s.listing.offers.find((x) => x.id === offer);
  if (!player || !bid || !isWindowOpen(s)) return { ok: false, message: "原报价已失效" };
  const deal = listingDeal(s, player, bid);
  const block = deal && worldDealBlock(s, deal);
  if (block) return { ok: false, message: block };
  const cost = kind === "salary" ? 3 : kind === "city" ? 2 : 0;
  if (usableCash(s) < cost) return { ok: false, message: "预算不足" };
  if (kind === "pressure") s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
  if (cost) {
    s.cash = round1(s.cash - cost);
    recordLedger(s, "离队补偿", -cost);
  }
  s.listing.acceptedByPlayer = offer;
  return acceptListing(s, offer);
}
