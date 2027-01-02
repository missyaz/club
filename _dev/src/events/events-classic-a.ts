/* ============================================================
 * 足球总监模拟器 · 15 个经典足坛事件处理器 #1–#15（自 events.ts 拆出）
 * ============================================================ */
function pickCoachDisputeTarget(s) {
  if (!s || !s.coach) return null;
  const wk = currentWindowKey(s);
  const prop =
    s.director?.proposals?.windowKey === wk
      ? s.director.proposals.items?.find((x) => x.slot === "coach_pick")
      : null;
  if (prop?.targetId) {
    const pt = getTargetDef(s, prop.targetId);
    if (
      pt &&
      !pt.isFreeAgent &&
      isTargetAvailable(s, pt.player_id) &&
      transferWillingness(s, pt).allowed
    )
      return pt;
  }
  const cands = availableTargets(s).filter(
    (t) =>
      !t.isFreeAgent &&
      fitsSystem(t, s.coach.tactic) &&
      transferWillingness(s, t).allowed,
  );
  if (cands.length) {
    const budgetCap = Math.max(25, round1(usableCash(s) * 1.4));
    const affordable = cands.filter((t) => effectiveAskingFee(s, t) <= budgetCap);
    const pool = affordable.length ? affordable : cands;
    const seed = `${s.clubId}|${wk}|${s.coach.coach_id || s.coach.name}|kickback`;
    return pool
      .slice()
      .sort(
        (a, b) =>
          Number(b.true_ability ?? b.ability ?? 65) +
          stableUnitHash(`${seed}|${b.player_id}`) * 15 -
          (Number(a.true_ability ?? a.ability ?? 65) +
            stableUnitHash(`${seed}|${a.player_id}`) * 15),
      )[0];
  }
  return null;
}

// 从当前可转会名单里按剧情挑人。按窗口和身份打破同分，不额外消耗比赛随机流。
function classicTransferPick(s, accepts, rank, fraction = 1) {
  const budget = usableCash(s);
  const seed = s.clubId + "|" + currentWindowKey(s);
  let best = null;
  let high = -Infinity;
  for (const t of availableTargets(s)) {
    if (t.isFreeAgent || !accepts(t)) continue;
    const score = rank(t) + stableUnitHash(seed + "|" + t.player_id);
    if (score <= high) continue;
    const fee = effectiveAskingFee(s, t);
    if (round1(fee * fraction) > budget || !transferWillingness(s, t).allowed) continue;
    high = score;
    best = { t, fee };
  }
  return best;
}

function medicalTransferPick(s) {
  // 优先已有伤病风险的强锋，至少要付得出医检后的七折报价。
  return classicTransferPick(
    s,
    t => t.position === "前锋",
    t => t.true_ability + (t.hidden_injury_risk ? 100 : 0),
    0.7,
  );
}

function medicalTransferId(args) {
  if (args.targetId) return args.targetId;
  // 旧医检卡只存名字与报价；新卡若失效不能转签原本写死的球员。
  const original = TARGET_BY_ID.mkt_07;
  return original && args.targetName === original.name && args.origFee != null
    ? original.player_id
    : null;
}

// 卡片保留报价快照，读档或进入下一轮后都不能用市场新价格替换已展示的选择。
function classicOffer(t, fee: number) {
  return {
    targetId: t.player_id,
    age: t.age,
    wage: t.desired_wage_k,
    role: t.desired_role,
    fee,
  };
}

function scoutingDilemma(s) {
  const prospect = classicTransferPick(
    s,
    t => t.age <= 23 && t.potential > t.true_ability,
    t => t.potential,
  );
  if (!prospect) return null;
  const veteran = classicTransferPick(s, t => t.age >= 29, t => t.true_ability);
  return veteran ? { prospect, veteran } : null;
}

function dilemmaOffer(args, key: "wonder" | "veteran") {
  if (Object.keys(args).length) return args[key];
  // #10 的旧存档卡片 args 固定为 {}，只在这里恢复它原来指名的两人。
  const t = key === "wonder" ? TARGET_BY_ID.mkt_02 : TARGET_BY_ID.mkt_04;
  return t && classicOffer(t, t.asking_fee_m);
}

const classicEventsA: EventDefinition[] = [
  /* ==================== A. 15 个经典事件 ==================== */
  {
    ...eventMeta(1),
    weight: (s) => (s.coach && s.coach.kickback_risk >= 0.3 ? 18 : 9),
    when(s) {
      return (
        isWindowOpen(s) &&
        !!s.coach &&
        s.coach.kickback_risk >= 0.09 &&
        usableCash(s) >= 18 &&
        !!pickCoachDisputeTarget(s)
      );
    },
    build(s) {
      // 候选可能在筛选后成交，失效时让调度器从剩余候选中重抽。
      const t = pickCoachDisputeTarget(s);
      if (!t) return null;
      const fairFee = round1(
        Math.max(1, Number(t.fair_value_m || t.market_value_m || t.asking_fee_m)),
      );
      const askFee = round1(
        Math.max(effectiveAskingFee(s, t), fairFee * 1.32),
      );
      const ctx = buildTemplateCtx(s, {
        targetName: t.name,
        askFee,
        fairFee,
      });
      return {
        text: fillTemplate(eventRow(1).texts[0], ctx),
        args: {
          targetId: t.player_id,
          targetName: t.name,
          askFee,
          fairFee,
          wage: t.desired_wage_k,
          role: t.desired_role,
        },
      };
    },
    options: [
      {
        label: (s, a) => {
          const askFee = a.askFee;
          return `咬牙批钱买下（€${askFee}M）`;
        },
        hint: (s, a) => {
          const { askFee, wage } = a;
          return `现金 −${askFee}M、周薪 +${wage}K；关系 +8、话语权 +10`;
        },
        can: (s, a) => {
          const { targetId: tid, askFee } = a;
          const m = s.market[tid];
          return (
            usableCash(s) >= askFee &&
            !!m &&
            !m.signed &&
            !m.gone &&
            isTargetAvailable(s, tid)
          );
        },
        resolve(s, a) {
          const tid = a.targetId;
          const t = getTargetDef(s, tid);
          if (!t) return { text: eventRow(1).texts[1], tone: "neutral" };
          const askFee = a?.askFee ?? t.asking_fee_m;
          const wage = a?.wage ?? t.desired_wage_k;
          const role = a?.role ?? t.desired_role;
          if (
            !signTargetDirect(s, tid, {
              fee: askFee,
              wage,
              years: 4,
              role,
              skipRelation: true,
            })
          ) {
            return {
              text: eventRow(1).texts[1],
              tone: "neutral",
            };
          }
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 8, 0, 100);
            s.coach.power = clamp(s.coach.power + 10, 0, 100);
          }
          addDelayedFlag(s, "kickback_audit", 2, 0.78, {
            signingName: a.targetName || t.name,
            fee: askFee,
          });
          return {
            text: `你顶着争议以 €${askFee}M 签下 ${a.targetName || t.name}。主帅表示满意，但财务部门已对这笔明显高于模型估值的交易启动复核。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(1).options[1].label,
        hint: (s, a) => {
          const askFee = a.askFee;
          return `省下 €${askFee}M，老板信任 +4；主帅关系 −12`;
        },
        resolve(s) {
          s.trust = clamp(s.trust + 4, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 12, 0, 100);
          return {
            text: eventRow(1).texts[2],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(1).options[2].label,
        hint: eventRow(1).options[2].hint,
        can: (s) => usableCash(s) >= 4,
        resolve(s) {
          s.cash = round1(s.cash - 4);
          const p = [0, 0.42, 0.68, 0.88][s.staff.pr.level] || 0.42;
          if (rng() < p) {
            if (s.coach) {
              s.coach.power = clamp(s.coach.power - 16, 0, 100);
              s.coach.relation = clamp(s.coach.relation - 5, 0, 100);
            }
            s.trust = clamp(s.trust + 5, 0, 100);
            return {
              text: `${s.staff.pr.name} 查明传言源头是一个无法核实的匿名账号，发布澄清声明后风波暂歇。主帅仍对引援权限被收紧感到不满：话语权 −16，信任 +5。`,
              tone: "good",
            };
          }
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation - 14, 0, 100);
            s.coach.power = clamp(s.coach.power + 6, 0, 100);
          }
          if (s.staff.pr.level <= 2)
            addDelayedFlag(s, "media_leak_backfire", 2, 0.68, {
              reason: "公关回应引援传闻失当",
            });
          return {
            text: eventRow(1).texts[3],
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(2),
    when(s) {
      return (
        isWindowOpen(s) && availableTargets(s).length > 0 && usableCash(s) >= 12
      );
    },
    build(s) {
      const t = bestAvailableTarget(s);
      if (!t) return null;
      const fee = effectiveAskingFee(s, t);
      const bumpWage = round1(t.desired_wage_k * 1.3);
      const ctx = buildTemplateCtx(s, { targetName: t.name, bumpWage });
      return {
        text: fillTemplate(eventRow(2).texts[0], ctx),
        args: {
          targetId: t.player_id,
          targetName: t.name,
          bumpWage,
          fee,
          discountFee: round1(fee * 0.9),
        },
      };
    },
    options: [
      {
        label: eventRow(2).options[0].label,
        hint: eventRow(2).options[0].hint,
        can: (s, a) =>
          !!getTargetDef(s, a.targetId) &&
          isTargetAvailable(s, a.targetId) &&
          usableCash(s) >= a.fee,
        resolve(s, a) {
          const t = getTargetDef(s, a.targetId);
          if (
            !signTargetDirect(s, a.targetId, {
              fee: a.fee,
              wage: a.bumpWage,
              years: 4,
              role: t.desired_role,
            })
          )
            return { text: eventRow(2).texts[1], tone: "bad" };
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          return {
            text: `你咬牙签下 ${t.name}（周薪 €${a.bumpWage}K）。战力到位，但更衣室已有人开始找经纪人要涨薪。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(2).options[1].label,
        hint: eventRow(2).options[1].hint,
        resolve(s, a) {
          if (s.market[a.targetId]) s.market[a.targetId].gone = true;
          s.trust = clamp(s.trust + 3, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
          return {
            text: eventRow(2).texts[2],
            tone: "neutral",
          };
        },
      },
      {
        label: eventRow(2).options[2].label,
        hint: eventRow(2).options[2].hint,
        can: (s, a) =>
          !!getTargetDef(s, a.targetId) &&
          isTargetAvailable(s, a.targetId) &&
          usableCash(s) >= a.discountFee,
        resolve(s, a) {
          const t = getTargetDef(s, a.targetId);
          const p = [0, 0.38, 0.64, 0.88][s.staff.pr.level] || 0.38;
          if (rng() < p) {
            if (
              !signTargetDirect(s, a.targetId, {
                fee: a.discountFee,
                wage: t.desired_wage_k,
                years: 4,
                role: t.desired_role,
              })
            )
              return { text: eventRow(2).texts[3], tone: "bad" };
            s.trust = clamp(s.trust + 3, 0, 100);
            return {
              text: `${s.staff.pr.name} 核实对方压根没报价！你戳穿经纪人，反手 9 折（€${a.discountFee}M）拿下 ${t.name}。`,
              tone: "good",
            };
          }
          if (s.market[a.targetId]) s.market[a.targetId].gone = true;
          return {
            text: eventRow(2).texts[4],
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(3),
    when(s) {
      return (
        isWindowOpen(s) &&
        !!s.coach &&
        usableCash(s) >= 18 &&
        !!medicalTransferPick(s)
      );
    },
    build(s) {
      const pick = medicalTransferPick(s);
      if (!pick) return null;
      const { t, fee } = pick;
      const ctx = buildTemplateCtx(s, { targetName: t.name });
      return {
        text: fillTemplate(eventRow(3).texts[0], ctx),
        args: {
          targetId: t.player_id,
          discountFee: round1(fee * 0.7),
          origFee: fee,
          targetName: t.name,
          wage: t.desired_wage_k,
          role: t.desired_role,
        },
      };
    },
    options: [
      {
        label: eventRow(3).options[0].label,
        hint: eventRow(3).options[0].hint,
        resolve(s) {
          s.trust = clamp(s.trust + 2, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
          return {
            text: eventRow(3).texts[1],
            tone: "neutral",
          };
        },
      },
      {
        label: eventRow(3).options[1].label,
        hint: (s, a) =>
          `现金 −${a.discountFee}M（原 ${a.origFee}M）拿下强锋；医疗组建议继续观察`,
        can: (s, a) => {
          const id = medicalTransferId(a);
          return !!id && usableCash(s) >= a.discountFee && isTargetAvailable(s, id);
        },
        resolve(s, a) {
          const id = medicalTransferId(a);
          if (
            !id || !signTargetDirect(s, id, {
              fee: a.discountFee,
              wage: a.wage,
              years: 3,
              role: a.role,
              hiddenInjury: true,
            })
          )
            return { text: eventRow(3).texts[2], tone: "bad" };
          addDelayedFlag(
            s,
            "injury_bomb",
            2,
            clamp(0.82 - 0.14 * s.staff.medical.level, 0.35, 0.8),
            { pid: id, playerName: a.targetName },
          );
          return {
            text: `你把核磁片拍在桌上，以 €${a.discountFee}M 签下 ${a.targetName}。膝盖能不能撑过下半程，只有时间知道。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(3).options[2].label,
        hint: (s, a) => `现金 −${a.origFee}M、短期关系 +5；尚需复查`,
        can: (s, a) => {
          const id = medicalTransferId(a);
          return !!id && usableCash(s) >= a.origFee && isTargetAvailable(s, id);
        },
        resolve(s, a) {
          const id = medicalTransferId(a);
          if (
            !id || !signTargetDirect(s, id, {
              fee: a.origFee,
              wage: a.wage,
              years: 3,
              role: a.role,
              hiddenInjury: true,
            })
          )
            return { text: eventRow(3).texts[3], tone: "bad" };
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 5, 0, 100);
          const p = findPlayer(s, id);
          if (p) p.coverUpScandal = true;
          addDelayedFlag(s, "injury_bomb", 2, 0.85, {
            pid: id,
            playerName: a.targetName,
            coverUp: true,
          });
          return {
            text: eventRow(3).texts[4],
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(4),
    weight: (s) => (s.streak.lossStreak >= 2 ? 20 : 10),
    when(s) {
      return (
        !!s.coach &&
        (s.streak.lossStreak >= 2 ||
          (s.rank && s.rank > s.board.target_max_rank + 2))
      );
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(4).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(4).options[0].label,
        hint: eventRow(4).options[0].hint,
        resolve(s) {
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 8, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 14, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
          return {
            text: eventRow(4).texts[1],
            tone: "bad",
          };
        },
      },
      {
        label: eventRow(4).options[1].label,
        hint: eventRow(4).options[1].hint,
        resolve(s) {
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 12, 0, 100);
            s.coach.power = clamp(s.coach.power + 8, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
          return {
            text: eventRow(4).texts[2],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(4).options[2].label,
        hint: eventRow(4).options[2].hint,
        resolve(s) {
          s.trust = clamp(s.trust - 4, 0, 100);
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 12, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
          }
          return {
            text: eventRow(4).texts[3],
            tone: "good",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(5),
    weight: (s) => ((s.rank || 0) > s.board.target_max_rank + 2 ? 20 : 8),
    when(s) {
      return (
        !!s.coach &&
        (s.rank || 20) > s.board.target_max_rank + 1 &&
        nextMatchRound(s) !== null
      );
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(5).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(5).options[0].label,
        hint: eventRow(5).options[0].hint,
        resolve(s) {
          s.trust = clamp(s.trust + 4, 0, 100);
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 8, 0, 100);
            s.coach.power = Math.max(s.coach.power + 14, 72);
          }
          return {
            text: eventRow(5).texts[1],
            tone: "bad",
          };
        },
      },
      {
        label: eventRow(5).options[1].label,
        hint: eventRow(5).options[1].hint,
        resolve(s) {
          s.pledge = {
            dueRound: nextMatchRound(s),
            target: s.board.target_max_rank,
          };
          s.trust = clamp(s.trust + 4, 0, 100);
          return {
            text: eventRow(5).texts[2],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(5).options[2].label,
        hint: eventRow(5).options[2].hint,
        resolve(s) {
          const p = [0, 0.35, 0.62, 0.86][s.staff.chief_scout.level] || 0.35;
          if (rng() < p) {
            if (s.coach) {
              s.coach.power = clamp(s.coach.power - 14, 0, 100);
              s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
            }
            s.trust = clamp(s.trust + 5, 0, 100);
            return {
              text: `${s.staff.chief_scout.name} 用预期进球与跑动热图说服老板：阵容没问题，是临场调度僵化！`,
              tone: "good",
            };
          }
          s.trust = clamp(s.trust - 8, 0, 100);
          if (s.coach) s.coach.power = clamp(s.coach.power + 5, 0, 100);
          return {
            text: eventRow(5).texts[3],
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(6),
    weight: (s) => (s.lockerRoom < 60 ? 18 : 9),
    when(s) {
      return s.streak.lossStreak >= 2 || s.lockerRoom < 64;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(6).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(6).options[0].label,
        hint: eventRow(6).options[0].hint,
        resolve(s) {
          const p = [0, 0.38, 0.65, 0.88][s.staff.pr.level] || 0.38;
          if (rng() < p) {
            s.lockerRoom = clamp(s.lockerRoom + 9, 0, 100);
            if (s.coach) s.coach.power = clamp(s.coach.power - 10, 0, 100);
            s.trust = clamp(s.trust + 3, 0, 100);
            return {
              text: `${s.staff.pr.name} 设局三套假首发，顺藤摸瓜揪出内鬼竟是主帅亲信助教！你拿到了反夺权王牌。`,
              tone: "good",
            };
          }
          s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
          s.trust = clamp(s.trust - 4, 0, 100);
          return {
            text: eventRow(6).texts[1],
            tone: "bad",
          };
        },
      },
      {
        label: eventRow(6).options[1].label,
        hint: eventRow(6).options[1].hint,
        resolve(s) {
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          s.lockerRoom = clamp(s.lockerRoom - 9, 0, 100);
          return {
            text: eventRow(6).texts[2],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(6).options[2].label,
        hint: eventRow(6).options[2].hint,
        resolve(s) {
          s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
          s.simMods.penalty = (s.simMods.penalty || 0) + 3;
          if (s.coach) s.coach.power = clamp(s.coach.power + 4, 0, 100);
          return {
            text: eventRow(6).texts[3],
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(7),
    when(s) {
      return pickContractStar(s) !== null;
    },
    build(s) {
      const p = pickContractStar(s);
      if (!p) return null;
      const askWage = round1(
        Math.max(p.wage_k * (s.lockerRoom < 50 ? 1.8 : 1.65), p.wage_k + 75),
      );
      const sellFee = round1(Math.max(12, p.market_value_m * 1.25));
      const ctx = buildTemplateCtx(s, {
        playerName: p.name,
        askWage,
        curWage: p.wage_k,
      });
      return {
        text:
          (s.lockerRoom < 50
            ? "更衣室矛盾升级，经纪人追加了风险补偿要求。"
            : "") + fillTemplate(eventRow(7).texts[0], ctx),
        args: { pid: p.player_id, playerName: p.name, askWage, sellFee },
      };
    },
    options: [
      {
        label: eventRow(7).options[0].label,
        hint: eventRow(7).options[0].hint,
        can(s, a) {
          const p = findPlayer(s, a.pid);
          return !!p && !ligaWageBlock(s, a.askWage - p.wage_k);
        },
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(7).texts[1], tone: "neutral" };
          p.wage_k = a.askWage;
          p.contract_years = 3;
          s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
          s.trust = clamp(s.trust - 3, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 5, 0, 100);
          return {
            text: `${p.name} 签下 €${a.askWage}K 顶薪留队，战力保住了，工资帽开始亮红灯。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(7).options[1].label,
        hint: eventRow(7).options[1].hint,
        can: (s, a) =>
          getSellablePlayers(s, true).some((p) => p.player_id === a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(7).texts[2], tone: "neutral" };
          removePlayer(s, a.pid, a.sellFee);
          s.cash = round1(s.cash + a.sellFee);
          s.ffpMargin = round1(s.ffpMargin + a.sellFee);
          s.seasonStats.sold = round1((s.seasonStats.sold || 0) + a.sellFee);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
          s.trust = clamp(s.trust + 2, 0, 100);
          return {
            text: `你抢在免签前以 €${a.sellFee}M 卖掉 ${p.name}！财务大赚，但主帅面色铁青。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(7).options[2].label,
        hint: eventRow(7).options[2].hint,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p)
            return {
              text: eventRow(7).texts[3],
              tone: "neutral",
            };
          // 留下拒绝涨薪的选项，超帽时仍能结束这起事件。
          const extra = round1(p.wage_k * 1.18) - p.wage_k;
          if (!ligaWageBlock(s, extra) && rng() < 0.55) {
            p.wage_k = round1(p.wage_k * 1.18);
            p.contract_years = 3;
            s.trust = clamp(s.trust + 4, 0, 100);
            s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
            return {
              text: `硬腕见效！${p.name} 害怕落选国家队，以 €${p.wage_k}K 合理周薪签下 3 年新约。`,
              tone: "good",
            };
          }
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          addDelayedFlag(s, "unhappy_star", 2, 0.85, {
            pid: p.player_id,
            playerName: p.name,
            reason: "合同年被威胁坐看台",
          });
          return {
            text: `${p.name} 宁死不低头，带着满腔怒火摔门离开。一场更大的风暴正在更衣室酝酿……`,
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(8),
    when(s) {
      return pickStrikePlayer(s) !== null;
    },
    build(s) {
      const p = pickStrikePlayer(s);
      if (!p) return null;
      const ctx = buildTemplateCtx(s, {
        playerName: p.name,
        role: p.role_promise,
      });
      return {
        text: fillTemplate(eventRow(8).texts[0], ctx),
        args: {
          pid: p.player_id,
          fee: round1(Math.max(8, p.market_value_m * 0.7)),
        },
      };
    },
    options: [
      {
        label: eventRow(8).options[0].label,
        hint: eventRow(8).options[0].hint,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p)
            return {
              text: eventRow(8).texts[1],
              tone: "neutral",
            };
          // 能力扣减最低到 1，避免低能力球员被旧 55 点下限反向抬高。
          p.ability = Math.max(1, p.ability - 3);
          p.market_value_m = round1(p.market_value_m * 0.65);
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
          return {
            text: `你罚掉 ${p.name} 两周周薪强令归队。纪律立住了，但他在场上出工不出力。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(8).options[1].label,
        hint: eventRow(8).options[1].hint,
        can: (s, a) => !!findPlayer(s, a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(8).texts[2], tone: "neutral" };
          s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation - 12, 0, 100);
            s.coach.power = clamp(s.coach.power - 3, 0, 100);
          }
          return {
            text: `球员删除了动态，但主帅冷冰冰丢下一句：“下次你来画首发阵型？”`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(8).options[2].label,
        hint: eventRow(8).options[2].hint,
        can: (s, a) =>
          getSellablePlayers(s, true).some((p) => p.player_id === a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(8).texts[3], tone: "neutral" };
          removePlayer(s, a.pid, a.fee);
          s.cash = round1(s.cash + a.fee);
          s.ffpMargin = round1(s.ffpMargin + a.fee);
          s.seasonStats.sold = round1((s.seasonStats.sold || 0) + a.fee);
          s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
          return {
            text: `48 小时闪电送走 ${p.name} 收回 €${a.fee}M，更衣室重归平静。`,
            tone: "good",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(9),
    when(s) {
      return pickVeteran(s) !== null;
    },
    build(s) {
      const p = pickVeteran(s);
      if (!p) return null;
      const ctx = buildTemplateCtx(s, {
        playerName: p.name,
        age: p.age,
        wage: p.wage_k,
      });
      return {
        text: fillTemplate(eventRow(9).texts[0], ctx),
        args: {
          pid: p.player_id,
          fee: round1(Math.max(6, p.market_value_m * 0.9)),
        },
      };
    },
    options: [
      {
        label: eventRow(9).options[0].label,
        hint: eventRow(9).options[0].hint,
        can: (s, a) =>
          getSellablePlayers(s, true).some((p) => p.player_id === a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(9).texts[1], tone: "neutral" };
          removePlayer(s, a.pid, a.fee);
          s.cash = round1(s.cash + a.fee);
          s.ffpMargin = round1(s.ffpMargin + a.fee);
          s.seasonStats.sold = round1((s.seasonStats.sold || 0) + a.fee);
          s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
          return {
            text: `体面送别 ${p.name} 并入账 €${a.fee}M，薪资帽瞬间宽松。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(9).options[1].label,
        hint: eventRow(9).options[1].hint,
        can: (s, a) => !!findPlayer(s, a.pid) && usableCash(s) >= 5,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(9).texts[2], tone: "neutral" };
          s.cash = round1(s.cash - 5);
          p.wage_k = round1(p.wage_k * 0.5);
          p.contract_years = 2;
          p.playerAssistant = true;
          p.role_promise = "轮换奇兵";
          s.lockerRoom = clamp(s.lockerRoom + 8, 0, 100);
          s.trust = clamp(s.trust + 4, 0, 100);
          return {
            text: `温情谢幕！${p.name} 降薪兼任球员助教，球迷与更衣室对你赞不绝口。`,
            tone: "good",
          };
        },
      },
      {
        label: eventRow(9).options[2].label,
        hint: eventRow(9).options[2].hint,
        resolve(s) {
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 6, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: eventRow(9).texts[3],
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(10),
    when(s) {
      return isWindowOpen(s) && !!s.coach && !!scoutingDilemma(s);
    },
    build(s) {
      const pair = scoutingDilemma(s);
      if (!pair) return null;
      const { prospect, veteran } = pair;
      const a = prospect.t;
      const b = veteran.t;
      const ctx = buildTemplateCtx(s, {
        wonderkid: a.name,
        wonderAge: a.age,
        wonderFee: prospect.fee,
        wonderPotential: a.potential,
        veteran: b.name,
        veteranAge: b.age,
        veteranFee: veteran.fee,
        veteranPosition: b.position,
      });
      return {
        text: fillTemplate(eventRow(10).texts[0], ctx),
        args: {
          wonder: classicOffer(a, prospect.fee),
          veteran: classicOffer(b, veteran.fee),
        },
      };
    },
    options: [
      {
        label: (s, a) => {
          const offer = dilemmaOffer(a, "wonder");
          return `力挺球探：€${offer.fee}M 签下 ${offer.age} 岁新星`;
        },
        hint: (s, a) => {
          const offer = dilemmaOffer(a, "wonder");
          return `现金 −${offer.fee}M、周薪 +${offer.wage}K，未来资产飙升、话语权 −5；主帅关系 −8`;
        },
        can: (s, a) => {
          const offer = dilemmaOffer(a, "wonder");
          return usableCash(s) >= offer.fee && isTargetAvailable(s, offer.targetId);
        },
        resolve(s, a) {
          const offer = dilemmaOffer(a, "wonder");
          const t = getTargetDef(s, offer.targetId);
          if (
            !t || !signTargetDirect(s, offer.targetId, {
              fee: offer.fee,
              wage: offer.wage,
              years: 5,
              role: offer.role,
              skipRelation: true,
            })
          )
            return { text: eventRow(10).texts[1], tone: "bad" };
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
            s.coach.power = clamp(s.coach.power - 5, 0, 100);
          }
          s.trust = clamp(s.trust + 3, 0, 100);
          return {
            text: `你拍板签下 ${t.name}！数据部门欢呼，主帅冷脸离席。`,
            tone: "good",
          };
        },
      },
      {
        label: (s, a) => {
          const offer = dilemmaOffer(a, "veteran");
          return `力挺主帅：€${offer.fee}M 签下 ${offer.age} 岁即战力老将`;
        },
        hint: (s, a) => {
          const offer = dilemmaOffer(a, "veteran");
          return `现金 −${offer.fee}M、周薪 +${offer.wage}K，立竿见影补强、关系 +10；话语权 +7`;
        },
        can: (s, a) => {
          const offer = dilemmaOffer(a, "veteran");
          return usableCash(s) >= offer.fee && isTargetAvailable(s, offer.targetId);
        },
        resolve(s, a) {
          const offer = dilemmaOffer(a, "veteran");
          const t = getTargetDef(s, offer.targetId);
          if (
            !t || !signTargetDirect(s, offer.targetId, {
              fee: offer.fee,
              wage: offer.wage,
              years: 3,
              role: offer.role,
              skipRelation: true,
            })
          )
            return { text: eventRow(10).texts[2], tone: "bad" };
          s.coach.relation = clamp(s.coach.relation + 10, 0, 100);
          s.coach.power = clamp(s.coach.power + 7, 0, 100);
          return {
            text: `你签下 ${t.age} 岁老将 ${t.name}（能力 ${t.true_ability}），主帅笑开了花，球探默默合上了电脑。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(10).options[2].label,
        hint: eventRow(10).options[2].hint,
        resolve(s) {
          if (rng() < 0.55) {
            if (s.coach) {
              s.coach.relation = clamp(s.coach.relation + 6, 0, 100);
              s.coach.power = clamp(s.coach.power - 4, 0, 100);
            }
            return {
              text: eventRow(10).texts[3],
              tone: "good",
            };
          }
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation - 5, 0, 100);
            s.coach.power = clamp(s.coach.power + 4, 0, 100);
          }
          return {
            text: eventRow(10).texts[4],
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(11),
    when(s) {
      return !!s.coach && pickKeyMid(s) !== null;
    },
    build(s) {
      const p = pickKeyMid(s);
      if (!p) return null;
      const ctx = buildTemplateCtx(s, { playerName: p.name });
      return {
        text: fillTemplate(eventRow(11).texts[0], ctx),
        args: { pid: p.player_id, playerName: p.name },
      };
    },
    options: [
      {
        label: eventRow(11).options[0].label,
        hint: eventRow(11).options[0].hint,
        can: (s, a) => !!findPlayer(s, a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(11).texts[1], tone: "neutral" };
          s.simMods.boost = (s.simMods.boost || 0) + 6;
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 8, 0, 100);
            s.coach.power = clamp(s.coach.power + 4, 0, 100);
          }
          addDelayedFlag(s, "injury_bomb", 1, 0.72, {
            pid: p.player_id,
            playerName: p.name,
            source: "injection",
          });
          if (rng() < 0.5) {
            // 能力扣减最低到 1，避免低能力球员被旧 55 点下限反向抬高。
            p.ability = Math.max(1, p.ability - 4);
            p.injuryRevealed = true;
            if (s.staff.medical.level > 1) s.staff.medical.level -= 1;
            s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
            return {
              text: `惨剧！${p.name} 打封闭硬撑半场韧带拉裂（能力 −4），医疗主管愤然离职导致医疗组降星！`,
              tone: "bad",
            };
          }
          return {
            text: `${p.name} 咬牙打封闭撑过硬仗（战力 +6），赛后接受复查。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(11).options[1].label,
        hint: eventRow(11).options[1].hint,
        resolve(s) {
          s.simMods.penalty = (s.simMods.penalty || 0) + 4;
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 10, 0, 100);
          return {
            text: eventRow(11).texts[2],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(11).options[2].label,
        hint: eventRow(11).options[2].hint,
        resolve(s) {
          if (s.staff.medical.level >= 2) {
            s.simMods.boost = (s.simMods.boost || 0) + 3;
            if (s.coach) s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
            s.trust = clamp(s.trust + 2, 0, 100);
            return {
              text: `${s.staff.medical.name} 拿出科学负荷方案，主帅与队医罕见握手言和（战力 +3）。`,
              tone: "good",
            };
          }
          s.simMods.penalty = (s.simMods.penalty || 0) + 2;
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
          return {
            text: eventRow(11).texts[3],
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(12),
    when(s) {
      return !!s.youthProspect;
    },
    build(s) {
      const p = s.youthProspect;
      if (!p) return null;
      const sellFee = round1(prospectSaleValue(p) * 0.96);
      const ctx = buildTemplateCtx(s, {
        kidName: p.name,
        kidPos: p.position,
        kidPot: prospectPotentialText(p),
        sellFee,
      });
      return {
        title: `${p.age} 岁青训天才被豪门挖角`,
        text: fillTemplate(eventRow(12).texts[0], ctx),
        args: { sellFee, buyer: ctx.rivalClub },
      };
    },
    options: [
      {
        label: eventRow(12).options[0].label,
        hint: eventRow(12).options[0].hint,
        can: (s) =>
          !!s.youthProspect &&
          s.squad.length < 30 &&
          !ligaWageBlock(s, s.youthProspect.wage_k * 2),
        resolve(s) {
          if (!s.youthProspect)
            return { text: eventRow(12).texts[1], tone: "neutral" };
          const p = promoteYouthProspect(s, 5, true);
          s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 3, 0, 100);
          return {
            text: `你破格给 ${p.name} 送上 5 年一线队长约！青训营欢呼，主帅嘟囔“我不是幼儿园园长”。`,
            tone: "good",
          };
        },
      },
      {
        label: eventRow(12).options[1].label,
        hint: eventRow(12).options[1].hint,
        can: (s) => !!s.youthProspect,
        resolve(s, a) {
          if (!s.youthProspect)
            return { text: eventRow(12).texts[2], tone: "neutral" };
          const p = s.youthProspect;
          sellYouthProspect(s, a.sellFee);
          // 本次出售只确立权利，第三方真正签下球员后才能结算分成。
          p.destination = a.buyer || "豪门";
          p.resale = { price: round1(a.sellFee * 1.1), share: 0.5 };
          return {
            text: `卖掉 ${p.name} 立刻入账 €${a.sellFee}M 纯利，若下家再次出售，可优先回购或按实际成交价分成 50%。`,
            tone: "good",
          };
        },
      },
      {
        label: eventRow(12).options[2].label,
        hint: eventRow(12).options[2].hint,
        can: (s) => !!s.youthProspect,
        resolve(s) {
          if (!s.youthProspect)
            return { text: eventRow(12).texts[3], tone: "neutral" };
          const p = s.youthProspect;
          const prob = [0, 0.38, 0.64, 0.86][s.staff.pr.level] || 0.38;
          if (rng() < prob) {
            s.cash = round1(s.cash + 3);
            s.trust = clamp(s.trust + 3, 0, 100);
            return {
              text: `${s.staff.pr.name} 证据确凿！FIFA 裁定对方违规并赔付 €3M，${p.name} 留在队内。`,
              tone: "good",
            };
          }
          depart(s, p, "青训被挖");
          s.youthProspect = s.world.batch.shift() || null;
          s.trust = clamp(s.trust - 4, 0, 100);
          return {
            text: eventRow(12).texts[4],
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(13),
    when(s) {
      return (
        !!s.sponsor &&
        !s.sponsor.collapsed &&
        !s.sponsor.tailPaid &&
        s.sponsor.collapseAt === s.round
      );
    },
    build(s) {
      const lostTail = round1(s.sponsor.tailAmount || s.sponsor.amount * 0.45);
      const emergency = round1(lostTail * 0.38);
      const ctx = buildTemplateCtx(s, { lostTail });
      return {
        text: fillTemplate(eventRow(13).texts[0], ctx),
        args: { lostTail, emergency },
      };
    },
    options: [
      {
        label: eventRow(13).options[0].label,
        hint: eventRow(13).options[0].hint,
        resolve(s, a) {
          s.sponsor.collapsed = true;
          s.sponsor.tailAmount = 0;
          s.cash = round1(s.cash + a.emergency);
          s.ffpMargin = round1(s.ffpMargin + round1(a.emergency * 0.6));
          s.trust = clamp(s.trust - 3, 0, 100);
          return {
            text: `连夜换标！本地传统企业救急打款 €${a.emergency}M，躲过了欠薪危机。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(13).options[1].label,
        hint: eventRow(13).options[1].hint,
        can: (s) =>
          getSellablePlayers(s, true).length > 0 && s.squad.length > 4,
        resolve(s) {
          const cands = getSellablePlayers(s, true).sort(
            (a, b) => b.market_value_m - a.market_value_m,
          );
          const p = cands[0];
          if (!p) return { text: eventRow(13).texts[1], tone: "neutral" };
          const fee = round1(p.market_value_m * 0.9);
          s.sponsor.collapsed = true;
          s.sponsor.tailAmount = 0;
          removePlayer(s, p.player_id, fee);
          s.cash = round1(s.cash + fee);
          s.ffpMargin = round1(s.ffpMargin + fee);
          s.seasonStats.sold = round1((s.seasonStats.sold || 0) + fee);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 8, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          return {
            text: `你含泪以 €${fee}M 紧急套现 ${p.name} 填平了赞助黑洞，更衣室人心惶惶。`,
            tone: "bad",
          };
        },
      },
      {
        label: eventRow(13).options[2].label,
        hint: eventRow(13).options[2].hint,
        resolve(s, a) {
          s.sponsor.collapsed = true;
          s.sponsor.tailAmount = 0;
          s.cash = round1(s.cash + a.lostTail);
          s.ffpMargin = round1(s.ffpMargin + round1(a.lostTail * 0.3));
          s.trust = clamp(s.trust - 14, 0, 100);
          if (s.coach) s.coach.power = clamp(s.coach.power + 8, 0, 100);
          return {
            text: `老板黑着脸签发了 €${a.lostTail}M 紧急注资，你在董事会的分量明显下滑。`,
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(14),
    when(s) {
      return s.ffpMargin <= 12;
    },
    build(s) {
      const ctx = buildTemplateCtx(s, { margin: round1(s.ffpMargin) });
      return {
        text: fillTemplate(eventRow(14).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(14).options[0].label,
        hint: eventRow(14).options[0].hint,
        can: (s) =>
          (!!s.youthProspect && prospectPotentialBasis(s.youthProspect) >= 88) ||
          (getSellablePlayers(s, true).length > 0 && s.squad.length > 4),
        resolve(s) {
          if (
            s.youthProspect &&
            prospectPotentialBasis(s.youthProspect) >= 88
          ) {
            const p = s.youthProspect;
            const fee = round1(Math.max(25, prospectSaleValue(p)));
            sellYouthProspect(s, fee);
            s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
            return {
              text: `被迫将顶级青训天才 ${p.name} 以 €${fee}M 纯利出售，FFP 惊险过关！`,
              tone: "warn",
            };
          }
          const cands = getSellablePlayers(s, true).sort(
            (a, b) => b.market_value_m - a.market_value_m,
          );
          const p = cands[0];
          if (!p) return { text: eventRow(14).texts[1], tone: "neutral" };
          removePlayer(s, p.player_id, 25);
          s.cash = round1(s.cash + 25);
          s.ffpMargin = round1(s.ffpMargin + 25);
          s.seasonStats.sold = round1((s.seasonStats.sold || 0) + 25);
          s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
          return {
            text: `忍痛 €25M 甩卖 ${p.name}，账面立刻转正过审。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(14).options[1].label,
        hint: eventRow(14).options[1].hint,
        resolve(s) {
          const prob = [0, 0.42, 0.68, 0.88][s.staff.cfo.level] || 0.42;
          if (rng() < prob) {
            s.ffpMargin = round1(s.ffpMargin + 25);
            s.trust = clamp(s.trust + 2, 0, 100);
            return {
              text: `${s.staff.cfo.name} 巧施财技做出 €25M 账面盈余，审计组皱眉签字放行！`,
              tone: "good",
            };
          }
          applyPointsDeduction(s, 10);
          s.trust = clamp(s.trust - 10, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
          return {
            text: eventRow(14).texts[2],
            tone: "bad",
          };
        },
      },
      {
        label: eventRow(14).options[2].label,
        hint: eventRow(14).options[2].hint,
        resolve(s) {
          applyPointsDeduction(s, 6);
          s.ffpMargin = round1(s.ffpMargin + 12);
          s.trust = clamp(s.trust - 4, 0, 100);
          return {
            text: eventRow(14).texts[3],
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(15),
    when(s) {
      return pickBestStar(s) !== null;
    },
    build(s) {
      const p = pickBestStar(s);
      if (!p) return null;
      const ctx = buildTemplateCtx(s, { playerName: p.name });
      return {
        text: fillTemplate(eventRow(15).texts[0], ctx),
        args: { pid: p.player_id },
      };
    },
    options: [
      {
        label: eventRow(15).options[0].label,
        hint: eventRow(15).options[0].hint,
        can: (s, a) => !!findPlayer(s, a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(15).texts[1], tone: "neutral" };
          s.simMods.penalty = (s.simMods.penalty || 0) + 5;
          s.trust = clamp(s.trust + 5, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
          return {
            text: `你将 ${p.name} 移出德比名单并公开致歉，赞助商与老板对你的纪律性表示赞赏。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(15).options[1].label,
        hint: eventRow(15).options[1].hint,
        can: (s) => usableCash(s) >= 6,
        resolve(s) {
          s.cash = round1(s.cash - 6);
          const prob = [0, 0.35, 0.62, 0.86][s.staff.pr.level] || 0.35;
          if (rng() < prob) {
            s.simMods.boost = (s.simMods.boost || 0) + 2;
            if (s.coach) s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
            return {
              text: `${s.staff.pr.name} 闪电签下保密协议！头牌满血出战德比。`,
              tone: "good",
            };
          }
          s.trust = clamp(s.trust - 14, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 8, 0, 100);
          if (s.coach) s.coach.power = clamp(s.coach.power + 4, 0, 100);
          return {
            text: eventRow(15).texts[2],
            tone: "bad",
          };
        },
      },
      {
        label: eventRow(15).options[2].label,
        hint: eventRow(15).options[2].hint,
        resolve(s) {
          s.cash = Math.max(0, round1(s.cash - 6));
          s.trust = clamp(s.trust - 6, 0, 100);
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
            s.coach.power = clamp(s.coach.power + 2, 0, 100);
          }
          return {
            text: eventRow(15).texts[3],
            tone: "warn",
          };
        },
      },
    ],
  },
];
