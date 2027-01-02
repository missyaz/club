// 每任主帅独立记账。只记录成交，不把报价失败、同一人的重复回调计作新引援。
interface RecruitmentRecord {
  coachId: string;
  signings: { key: string; window: number; score: number; position: string }[];
  closed?: number;
  pending?: number;
  breach?: number;
}

function recruitmentRecord(s): RecruitmentRecord {
  const d = s.director;
  if (d.recruitment?.coachId !== s.coach.coach_id) {
    d.recruitment = { coachId: s.coach.coach_id, signings: [] };
    d.tacticalDivergence = 0;
  }
  return d.recruitment;
}

function recruitmentWindow(s): number {
  return (s.season - 1) * 2 + Number(s.round > 4);
}

function updateDivergence(s, record: RecruitmentRecord) {
  const window = recruitmentWindow(s);
  record.signings = record.signings.filter(item => item.window >= window - 1);
  // 一次违约在本窗及下一窗计 2 分，不能永久累积。
  const breach = record.breach >= window - 1 ? 2 : 0;
  const score = record.signings.reduce((n, item) => n + item.score, breach);
  s.director.tacticalDivergence = Math.max(0, score);
}

function noteRecruitment(s, player, fee: number) {
  if (!s.coach || ![3, 4, 8].includes(s.round)) return;
  // 仅有姓名和成交价的历史记录没有战术资料，不能据此认定引援冲突。
  if (!player.tactic_tags || !player.traits) return;
  const record = recruitmentRecord(s);
  const window = recruitmentWindow(s);
  const key = worldPersonKey(player);
  if (record.signings.some(item => item.window === window && item.key === key)) return;

  const fits = fitsSystem(player, s.coach.tactic) && formationSpec(s.coach).slots.some(
    slot => slot.accepts.some(pos => positionProficiency(player, pos) >= NATURAL_PROFICIENCY),
  );
  const important = fee >= 10 || /主力|核心/.test(player.role_promise);
  const score = fits ? -1 : important ? 2 : 1;
  record.signings.push({ key, window, score, position: player.position });
  updateDivergence(s, record);
}

function settleRecruitmentWindow(s) {
  closeCoachAgreements(s);
  if (!s.coach || ![4, 8].includes(s.round)) return;
  const record = recruitmentRecord(s);
  const turn = absTurn(s);
  if (record.closed === turn) return;
  record.closed = turn;
  const window = recruitmentWindow(s);
  for (const q of s.world.promises) {
    if (q.kind !== "recruit_fit" || q.status !== "进行中" || turn < q.targetTurn) continue;
    // 仅下窗成交且关窗时仍在队的适配球员能履约，不能卖出后再凭旧记录兑现。
    const kept = record.signings.some(item =>
      item.window === window && item.score < 0 && item.position === q.position &&
      s.squad.some(p => worldPersonKey(p) === item.key),
    );
    q.status = kept ? "兑现" : "违约";
    s.coach.relation = clamp(s.coach.relation + (kept ? 6 : -10), 0, 100);
    if (kept) s.trust = clamp(s.trust + 2, 0, 100);
    else record.breach = window;
    rememberSettlement(s, q);
    addNews(s, "coach", "补强承诺", q.condition, kept
      ? "按约补强，主帅关系 +6，董事会信任 +2。"
      : "未按约补强，主帅关系 −10，路线分歧加深。", kept ? "good" : "warn");
  }
  updateDivergence(s, record);
  // 推进回合可能先进入直播，待新一轮收件箱就绪后再发一次。
  if (s.director.tacticalDivergence >= 4 && !s.coach.isInterim) record.pending = turn;
}

function deliverRecruitmentConflict(s) {
  const record: RecruitmentRecord = s.director.recruitment;
  if (!record?.pending || s.coach?.coach_id !== record.coachId) return;
  const position = coachWishes(s).weakPos;
  const options = [
    { label: "沟通妥协", hint: "由主帅在偏好池内选择备选阵型" },
    { label: "承诺下窗补强", hint: `签下适配${s.coach.tactic}的${position}，否则关系 −10` },
    { label: "坚持引援路线", hint: "主帅关系 −12，更衣室 −6" },
    { label: "解雇换帅", hint: "支付合同违约金，由助教团临时接管" },
  ];
  pushEventInstance(s, {
    id: "__route__", tag: "教练", title: "战术路线分歧", options,
  }, {
    text: `${s.coach.name} 认为近期引援与 ${coachFormationCode(s.coach)} 不符，希望优先补强${position}。`,
    args: { coachId: record.coachId, position, turn: record.pending },
  }, true);
  delete record.pending;
}

function resolveRecruitmentConflict(s, inst, index: number, choice: number) {
  if (!inst.options[choice]) return { ok: false, message: "无效选项。" };
  const { coachId, position, turn } = inst.args;
  let message: string;
  if (!s.coach || s.coach.coach_id !== coachId) {
    message = "原主帅已离任，路线争议终止。";
  } else {
    const record = recruitmentRecord(s);
    if (choice === 0) {
      const code = chooseCoachAlternative(s);
      if (code) s.coach.formation = code;
      message = code ? `主帅决定试用 ${code}。` : "没有其他偏好阵型，双方同意暂时维持现状。";
    } else if (choice === 1) {
      // 冬窗到下个夏窗跨年，目标回合仍按协议 +4，实际期限是下一次关窗。
      s.world.promises.push({
        id: `fit-${coachId}-${turn}`, name: s.coach.name, coach_id: coachId,
        status: "进行中", kind: "recruit_fit", season: s.season, position,
        targetTurn: turn + 4, due: turn + (turn % 12 === 8 ? 8 : 4),
        condition: `下窗补进适配${s.coach.tactic}的${position}`,
      });
      message = `已向主帅承诺下窗补强${position}，关窗时核对签约。`;
    } else if (choice === 2) {
      s.coach.relation = clamp(s.coach.relation - 12, 0, 100);
      s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
      message = "坚持现有引援计划，主帅关系 −12，更衣室 −6。";
    } else {
      const fired = fireCoachToInterim(s);
      if (!fired.ok) return fired;
      message = fired.message;
    }
    // 已讨论的交易不重复追责，下一次冲突只看新交易和未兑现的承诺。
    record.signings = [];
    delete record.breach;
    s.director.tacticalDivergence = 0;
  }
  recordChoice(s, inst, choice, message);
  s.inboxEvents.splice(index, 1);
  addNews(s, "coach", inst.tag, inst.title, message, "info");
  syncDominion(s);
  checkFailures(s);
  return { ok: true, message };
}
