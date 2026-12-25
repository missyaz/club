/* ============================================================
 * 足球总监模拟器 v1.1 · 旧事件处理器 (EVENTS_DATA)
 * - 15 个经典足坛事件 (no 1–15)
 * - 12 个纯离线随机事件 (no 16–27)
 * - 4 个延迟伏笔链专属引爆事件 (no 28–31)
 * 全部支持动态变量插槽 {playerName}/{newSigningName}/{coachName}/{rivalClub} 等
 * ============================================================ */
function buildTemplateCtx(s, overrides?: Record<string, string | number>) {
  const star = pickBestStar(s);
  const secondStar = s.squad.slice().sort(byAbilityDesc)[1] || star;
  const rival =
    s.lastOpponent ||
    (s.leagueTeams && s.leagueTeams[1] ? s.leagueTeams[1].name : "同城死敌");
  const ns = s.lastSigning;
  return {
    clubName: s.clubName,
    league: s.league,
    coachName: s.coach ? s.coach.name : "教练组",
    playerName: star ? star.name : "主力核心",
    secondPlayerName: secondStar ? secondStar.name : "替补主力",
    newSigningName: ns ? ns.name : star ? star.name : "核心新援",
    signingFee: ns ? `€${ns.fee}M` : "高额转会费",
    rivalClub: rival,
    streakCount: String(
      Math.max(2, s.streak.lossStreak || s.streak.unbeaten || 2),
    ),
    rank: s.rank ? `第 ${s.rank} 名` : "赛季初",
    goalLabel: s.board.goal_label,
    scoutName: s.staff.chief_scout.name,
    cfoName: s.staff.cfo.name,
    medicalName: s.staff.medical.name,
    youthName: s.staff.youth.name,
    prName: s.staff.pr.name,
    sponsorName: s.sponsor ? s.sponsor.name : "胸前赞助商",
    ...(overrides || {}),
  };
}

function fillTemplate(tpl, ctx) {
  return String(tpl || "").replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) =>
    ctx && ctx[k] != null ? String(ctx[k]) : "",
  );
}

const legacyEvents: EventDefinition[] = [
  /* ==================== A. 15 个经典事件 ==================== */
  {
    ...eventMeta(1),
    weight: (s) => (s.coach && s.coach.kickback_risk >= 0.3 ? 18 : 9),
    when(s) {
      return (
        isWindowOpen(s) &&
        s.market.mkt_01 &&
        !s.market.mkt_01.signed &&
        !s.market.mkt_01.gone &&
        s.market.mkt_01.blacklistWindow !== currentWindowKey(s) &&
        !!s.coach &&
        s.coach.kickback_risk >= 0.09 &&
        usableCash(s) >= 18
      );
    },
    build(s) {
      const t = TARGET_BY_ID.mkt_01;
      const ctx = buildTemplateCtx(s, {
        targetName: t.name,
        askFee: t.asking_fee_m,
        fairFee: t.fair_value_m,
      });
      return {
        text: fillTemplate(eventRow(1).texts[0], ctx),
        args: { targetName: t.name },
      };
    },
    options: [
      {
        label: (s, a) =>
          `咬牙批钱买下（€${TARGET_BY_ID.mkt_01.asking_fee_m}M）`,
        hint: (s, a) =>
          `现金 −${TARGET_BY_ID.mkt_01.asking_fee_m}M、周薪 +${TARGET_BY_ID.mkt_01.desired_wage_k}K；关系 +8、话语权 +10（暗藏复核伏笔）`,
        can: (s) =>
          usableCash(s) >= TARGET_BY_ID.mkt_01.asking_fee_m &&
          !s.market.mkt_01.signed &&
          !s.market.mkt_01.gone,
        resolve(s, a) {
          const t = TARGET_BY_ID.mkt_01;
          if (
            !signTargetDirect(s, "mkt_01", {
              fee: t.asking_fee_m,
              wage: t.desired_wage_k,
              years: 4,
              role: t.desired_role,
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
            signingName: a.targetName,
            fee: t.asking_fee_m,
          });
          return {
            text: `你顶着争议以 €${t.asking_fee_m}M 签下 ${a.targetName}。主帅表示满意，但财务部门已对这笔明显高于模型估值的交易启动复核。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(1).options[1].label,
        hint: (s, a) =>
          `省下 €${TARGET_BY_ID.mkt_01.asking_fee_m}M，老板信任 +4；主帅关系 −12`,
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
        s.market.mkt_07 &&
        isTargetAvailable(s, "mkt_07") &&
        usableCash(s) >= 18
      );
    },
    build(s) {
      const t = TARGET_BY_ID.mkt_07;
      const ctx = buildTemplateCtx(s, { targetName: t.name });
      return {
        text: fillTemplate(eventRow(3).texts[0], ctx),
        args: {
          discountFee: round1(t.asking_fee_m * 0.6),
          origFee: t.asking_fee_m,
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
          `现金 −${a.discountFee}M（原 ${a.origFee}M）拿下强锋；但埋下「旧伤复发」延迟伏笔`,
        can: (s, a) =>
          usableCash(s) >= a.discountFee && isTargetAvailable(s, "mkt_07"),
        resolve(s, a) {
          if (
            !signTargetDirect(s, "mkt_07", {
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
            { pid: "mkt_07", playerName: a.targetName },
          );
          return {
            text: `你把核磁片拍在桌上砍价 40%，以 €${a.discountFee}M 抄底 ${a.targetName}。膝盖能不能撑过下半程，只有时间知道。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(3).options[2].label,
        hint: (s, a) =>
          `现金 −${a.origFee}M、短期关系 +5；埋下高概率「旧伤与瞒报」伏笔`,
        can: (s, a) =>
          usableCash(s) >= a.origFee && isTargetAvailable(s, "mkt_07"),
        resolve(s, a) {
          if (
            !signTargetDirect(s, "mkt_07", {
              fee: a.origFee,
              wage: a.wage,
              years: 3,
              role: a.role,
              hiddenInjury: true,
            })
          )
            return { text: eventRow(3).texts[3], tone: "bad" };
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 5, 0, 100);
          const p = findPlayer(s, "mkt_07");
          if (p) p.coverUpScandal = true;
          addDelayedFlag(s, "injury_bomb", 2, 0.85, {
            pid: "mkt_07",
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
        can: (s, a) => !!findPlayer(s, a.pid),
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
        can: (s, a) => !!findPlayer(s, a.pid) && s.squad.length > 4,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(7).texts[2], tone: "neutral" };
          removePlayer(s, a.pid);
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
          if (rng() < 0.55) {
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
          p.ability = Math.max(55, p.ability - 3);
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
        can: (s, a) => !!findPlayer(s, a.pid) && s.squad.length > 4,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(8).texts[3], tone: "neutral" };
          removePlayer(s, a.pid);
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
        can: (s, a) => !!findPlayer(s, a.pid) && s.squad.length > 4,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(9).texts[1], tone: "neutral" };
          removePlayer(s, a.pid);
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
      return (
        isWindowOpen(s) &&
        !!s.coach &&
        isTargetAvailable(s, "mkt_02") &&
        isTargetAvailable(s, "mkt_04") &&
        usableCash(s) >= TARGET_BY_ID.mkt_04.asking_fee_m
      );
    },
    build(s) {
      const a = TARGET_BY_ID.mkt_02,
        b = TARGET_BY_ID.mkt_04;
      const ctx = buildTemplateCtx(s, {
        wonderkid: a.name,
        wonderAge: a.age,
        wonderFee: a.asking_fee_m,
        wonderPotential: a.potential,
        veteran: b.name,
        veteranAge: b.age,
        veteranFee: b.asking_fee_m,
        veteranPosition: b.position,
      });
      return {
        text: fillTemplate(eventRow(10).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: (s, a) =>
          `力挺球探：€${TARGET_BY_ID.mkt_02.asking_fee_m}M 签下 ${TARGET_BY_ID.mkt_02.age} 岁新星`,
        hint: (s, a) =>
          `现金 −${TARGET_BY_ID.mkt_02.asking_fee_m}M、周薪 +${TARGET_BY_ID.mkt_02.desired_wage_k}K，未来资产飙升、话语权 −5；主帅关系 −8`,
        can: (s) =>
          usableCash(s) >= TARGET_BY_ID.mkt_02.asking_fee_m &&
          isTargetAvailable(s, "mkt_02"),
        resolve(s) {
          const t = TARGET_BY_ID.mkt_02;
          if (
            !signTargetDirect(s, "mkt_02", {
              fee: t.asking_fee_m,
              wage: t.desired_wage_k,
              years: 5,
              role: t.desired_role,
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
        label: (s, a) =>
          `力挺主帅：€${TARGET_BY_ID.mkt_04.asking_fee_m}M 签下 ${TARGET_BY_ID.mkt_04.age} 岁即战力老将`,
        hint: (s, a) =>
          `现金 −${TARGET_BY_ID.mkt_04.asking_fee_m}M、周薪 +${TARGET_BY_ID.mkt_04.desired_wage_k}K，立竿见影补强、关系 +10；话语权 +7`,
        can: (s) =>
          usableCash(s) >= TARGET_BY_ID.mkt_04.asking_fee_m &&
          isTargetAvailable(s, "mkt_04"),
        resolve(s) {
          const t = TARGET_BY_ID.mkt_04;
          if (
            !signTargetDirect(s, "mkt_04", {
              fee: t.asking_fee_m,
              wage: t.desired_wage_k,
              years: 3,
              role: t.desired_role,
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
          });
          if (rng() < 0.5) {
            p.ability = Math.max(55, p.ability - 4);
            p.injuryRevealed = true;
            if (s.staff.medical.level > 1) s.staff.medical.level -= 1;
            s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
            return {
              text: `惨剧！${p.name} 打封闭硬撑半场韧带拉裂（能力 −4），医疗主管愤然离职导致医疗组降星！`,
              tone: "bad",
            };
          }
          return {
            text: `${p.name} 咬牙打封闭撑过硬仗（战力 +6），但埋下了严重伤病隐患。`,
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
        args: { sellFee, sellOnBonus: round1(sellFee * 0.75) },
      };
    },
    options: [
      {
        label: eventRow(12).options[0].label,
        hint: eventRow(12).options[0].hint,
        can: (s) => !!s.youthProspect && s.squad.length < 30,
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
          s.receivables.push({
            dueSeason: s.season + 1,
            amount: a.sellOnBonus,
            buyer: "豪门（50%二转）",
            playerName: p.name,
          });
          return {
            text: `卖掉 ${p.name} 立刻入账 €${a.sellFee}M 纯利，并锁定下季 50% 二转分成（预计 €${a.sellOnBonus}M）。`,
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
          removePlayer(s, p.player_id);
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
          !!s.youthProspect ||
          (getSellablePlayers(s, true).length > 0 && s.squad.length > 4),
        resolve(s) {
          if (s.youthProspect) {
            const p = s.youthProspect;
            sellYouthProspect(s, 25);
            s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
            return {
              text: `被迫将青训明珠 ${p.name} 以 €25M 纯利出售，FFP 惊险过关！`,
              tone: "warn",
            };
          }
          const cands = getSellablePlayers(s, true).sort(
            (a, b) => b.market_value_m - a.market_value_m,
          );
          const p = cands[0];
          if (!p) return { text: eventRow(14).texts[1], tone: "neutral" };
          removePlayer(s, p.player_id);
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

  /* ==================== B. 12 个新增纯离线随机事件 ==================== */
  {
    ...eventMeta(16),
    weight: (s) => (s.lockerRoom < 70 ? 14 : 9),
    when(s) {
      return s.squad.length >= 2;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(16).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(16).options[0].label,
        hint: eventRow(16).options[0].hint,
        can: (s) => usableCash(s) >= 1,
        resolve(s) {
          s.cash = round1(s.cash - 1);
          s.lockerRoom = clamp(s.lockerRoom + 6, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
          return {
            text: eventRow(16).texts[1],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(16).options[1].label,
        hint: eventRow(16).options[1].hint,
        resolve(s) {
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: eventRow(16).texts[2],
            tone: "neutral",
          };
        },
      },
      {
        label: eventRow(16).options[2].label,
        hint: eventRow(16).options[2].hint,
        resolve(s) {
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 5, 0, 100);
            s.coach.power = clamp(s.coach.power + 4, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
          return {
            text: eventRow(16).texts[3],
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(17),
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(17).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(17).options[0].label,
        hint: eventRow(17).options[0].hint,
        can: (s) => usableCash(s) >= 3,
        resolve(s) {
          s.cash = round1(s.cash - 3);
          s.trust = clamp(s.trust + 4, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
          if (s.coach) s.coach.power = clamp(s.coach.power - 3, 0, 100);
          return {
            text: eventRow(17).texts[1],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(17).options[1].label,
        hint: eventRow(17).options[1].hint,
        resolve(s) {
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 7, 0, 100);
            s.coach.power = clamp(s.coach.power + 4, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
          return {
            text: eventRow(17).texts[2],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(17).options[2].label,
        hint: eventRow(17).options[2].hint,
        resolve(s) {
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          s.trust = clamp(s.trust - 2, 0, 100);
          return {
            text: eventRow(17).texts[3],
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(18),
    when(s) {
      return pickBestStar(s) !== null;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(18).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(18).options[0].label,
        hint: eventRow(18).options[0].hint,
        resolve(s) {
          s.cash = round1(s.cash + 10);
          s.ffpMargin = round1(s.ffpMargin + 6);
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
          return {
            text: eventRow(18).texts[1],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(18).options[1].label,
        hint: eventRow(18).options[1].hint,
        resolve(s) {
          s.trust = clamp(s.trust + 4, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
          return {
            text: eventRow(18).texts[2],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(18).options[2].label,
        hint: eventRow(18).options[2].hint,
        resolve(s) {
          s.trust = clamp(s.trust + 3, 0, 100);
          if (s.coach) s.coach.power = clamp(s.coach.power - 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
          return {
            text: eventRow(18).texts[3],
            tone: "good",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(19),
    weight: (s) => (s.ffpMargin <= 20 ? 13 : 8),
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(19).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(19).options[0].label,
        hint: eventRow(19).options[0].hint,
        can: (s) => usableCash(s) >= 2,
        resolve(s) {
          s.cash = round1(s.cash - 2);
          s.lockerRoom = clamp(s.lockerRoom + 6, 0, 100);
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          s.trust = clamp(s.trust - 2, 0, 100);
          return {
            text: eventRow(19).texts[1],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(19).options[1].label,
        hint: eventRow(19).options[1].hint,
        resolve(s) {
          s.cash = round1(s.cash + 8);
          s.ffpMargin = round1(s.ffpMargin + 8);
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          s.simMods.penalty = (s.simMods.penalty || 0) + 2;
          return {
            text: eventRow(19).texts[2],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(19).options[2].label,
        hint: eventRow(19).options[2].hint,
        resolve(s) {
          s.cash = round1(s.cash + 3);
          s.ffpMargin = round1(s.ffpMargin + 3);
          s.trust = clamp(s.trust + 4, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
          return {
            text: eventRow(19).texts[3],
            tone: "good",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(20),
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(20).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(20).options[0].label,
        hint: eventRow(20).options[0].hint,
        can: (s) => usableCash(s) >= 4,
        resolve(s) {
          s.cash = round1(s.cash - 4);
          s.simMods.boost = (s.simMods.boost || 0) + 3;
          s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
          return {
            text: eventRow(20).texts[1],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(20).options[1].label,
        hint: eventRow(20).options[1].hint,
        resolve(s) {
          if (s.staff.medical.level >= 2) {
            s.simMods.boost = (s.simMods.boost || 0) + 1;
            return {
              text: `${s.staff.medical.name} 精细化轮休负荷，兵不血刃化解了 FIFA 病毒！`,
              tone: "good",
            };
          }
          s.simMods.penalty = (s.simMods.penalty || 0) + 2;
          return {
            text: eventRow(20).texts[2],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(20).options[2].label,
        hint: eventRow(20).options[2].hint,
        resolve(s) {
          s.trust = clamp(s.trust + 2, 0, 100);
          s.simMods.penalty = (s.simMods.penalty || 0) + 2;
          s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
          return {
            text: eventRow(20).texts[3],
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(21),
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(21).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(21).options[0].label,
        hint: eventRow(21).options[0].hint,
        can: (s) => usableCash(s) >= 6,
        resolve(s) {
          s.cash = round1(s.cash - 6);
          s.lockerRoom = clamp(s.lockerRoom + 10, 0, 100);
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 5, 0, 100);
          return {
            text: eventRow(21).texts[1],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(21).options[1].label,
        hint: eventRow(21).options[1].hint,
        can: (s) => usableCash(s) >= 1.5,
        resolve(s) {
          s.cash = round1(s.cash - 1.5);
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: eventRow(21).texts[2],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(21).options[2].label,
        hint: eventRow(21).options[2].hint,
        resolve(s) {
          s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
          if (s.coach) s.coach.power = clamp(s.coach.power + 3, 0, 100);
          return {
            text: eventRow(21).texts[3],
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(22),
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(22).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(22).options[0].label,
        hint: eventRow(22).options[0].hint,
        resolve(s) {
          s.cash = round1(s.cash + 9);
          s.ffpMargin = round1(s.ffpMargin + 7);
          s.trust = clamp(s.trust + 4, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: eventRow(22).texts[1],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(22).options[1].label,
        hint: eventRow(22).options[1].hint,
        resolve(s) {
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 7, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          s.trust = clamp(s.trust - 3, 0, 100);
          return {
            text: eventRow(22).texts[2],
            tone: "good",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(23),
    when(s) {
      return !!s.coach && !s.coach.isInterim;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(23).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(23).options[0].label,
        hint: eventRow(23).options[0].hint,
        can: (s) => usableCash(s) >= 3,
        resolve(s) {
          s.cash = round1(s.cash - 3);
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 9, 0, 100);
            s.coach.power = clamp(s.coach.power + 3, 0, 100);
          }
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          return {
            text: eventRow(23).texts[1],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(23).options[1].label,
        hint: eventRow(23).options[1].hint,
        resolve(s) {
          s.cash = round1(s.cash + 2);
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 8, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 9, 0, 100);
          }
          s.simMods.penalty = (s.simMods.penalty || 0) + 1;
          return {
            text: eventRow(23).texts[2],
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(24),
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(24).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(24).options[0].label,
        hint: eventRow(24).options[0].hint,
        can: (s) => usableCash(s) >= 4,
        resolve(s) {
          s.cash = round1(s.cash - 4);
          s.simMods.boost = (s.simMods.boost || 0) + 4;
          s.lockerRoom = clamp(s.lockerRoom + 8, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
          return {
            text: eventRow(24).texts[1],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(24).options[1].label,
        hint: eventRow(24).options[1].hint,
        resolve(s) {
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          return {
            text: eventRow(24).texts[2],
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(25),
    when(s) {
      return s.squad.length < 20 && availableVeteranFreeAgents(s).length > 0;
    },
    build(s) {
      const pool = availableVeteranFreeAgents(s);
      if (!pool.length) return null;
      const veteran = pickOne(pool);
      markSourceUidUsed(s, veteran.source_uid);
      const ctx = buildTemplateCtx(s);
      return {
        title: `自由身老将 ${veteran.name} 自荐加盟`,
        text: fillTemplate(eventRow(25).texts[3], { ...ctx, ...veteran }),
        args: { source_uid: veteran.source_uid },
      };
    },
    options: [
      {
        label: (s, args) => {
          const v = (CLUBS_DB.veteran_free_agents || []).find(
            (p) => String(p.source_uid) === String(args.source_uid),
          );
          return v
            ? `免签 1 年：${v.name}（周薪 €${v.offer_wage_k}K）`
            : "免签 1 年真实老将";
        },
        hint: (s, args) => {
          const v = (CLUBS_DB.veteran_free_agents || []).find(
            (p) => String(p.source_uid) === String(args.source_uid),
          );
          return v
            ? `现金 +4M（球衣赞助分红）、周薪 +${v.offer_wage_k}K、更衣室 +5；主帅关系 −2`
            : "现金 +4M、更衣室 +5；主帅关系 −2";
        },
        can: (s, args) =>
          s.squad.length < 30 &&
          (CLUBS_DB.veteran_free_agents || []).some(
            (p) => String(p.source_uid) === String(args.source_uid),
          ),
        resolve(s, args) {
          const v = (CLUBS_DB.veteran_free_agents || []).find(
            (p) => String(p.source_uid) === String(args.source_uid),
          );
          if (!v)
            return {
              text: eventRow(25).texts[0],
              tone: "neutral",
            };
          if (s.squad.length >= 30) {
            releaseSourceUidUsed(s, v.source_uid);
            return {
              text: eventRow(25).texts[1],
              tone: "warn",
            };
          }
          s.cash = round1(s.cash + 4);
          s.ffpMargin = round1(s.ffpMargin + 3);
          s.betSeq = (s.betSeq || 0) + 1;
          const p = makeRealPlayer(s, v, {
            player_id: "freevet_" + s.season + "_" + s.betSeq,
            wage_k: v.offer_wage_k,
            contract_years: 1,
            role_promise: "轮换奇兵",
            extraTraits: ["更衣室导师"],
          });
          s.squad.push(p);
          joinClub(s, p, "特邀加盟");
          markSourceUidUsed(s, v.source_uid);
          s.lastSigning = { name: p.name, fee: 0, pid: p.player_id };
          s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 2, 0, 100);
          return {
            text: `${v.name} 免签加盟，球衣赞助分红入账 €4M！真实老将的经验也让年轻球员受益匪浅。`,
            tone: "good",
          };
        },
      },
      {
        label: eventRow(25).options[1].label,
        hint: eventRow(25).options[1].hint,
        resolve(s, args) {
          releaseSourceUidUsed(s, args.source_uid);
          s.trust = clamp(s.trust + 2, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
          return {
            text: eventRow(25).texts[2],
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(26),
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(eventRow(26).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(26).options[0].label,
        hint: eventRow(26).options[0].hint,
        can: (s) => usableCash(s) >= 2,
        resolve(s) {
          s.cash = round1(s.cash + 6);
          s.ffpMargin = round1(s.ffpMargin + 6);
          s.trust = clamp(s.trust + 3, 0, 100);
          return {
            text: eventRow(26).texts[1],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(26).options[1].label,
        hint: eventRow(26).options[1].hint,
        resolve(s) {
          s.cash = round1(s.cash + 3);
          s.ffpMargin = round1(s.ffpMargin + 3);
          return {
            text: eventRow(26).texts[2],
            tone: "good",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(27),
    when(s) {
      return s.squad.length < 20 && availableYouthProspects(s).length > 0;
    },
    build(s) {
      const pool = availableYouthProspects(s);
      if (!pool.length) return null;
      const youth = pickOne(pool);
      markSourceUidUsed(s, youth.source_uid);
      return {
        title: `青训试训遗珠：${youth.name}`,
        text: fillTemplate(eventRow(27).texts[3], {
          ...youth,
          scoutName: s.staff.chief_scout.name,
          source: youth.source_club_name || "本队青训",
        }),
        args: { source_uid: youth.source_uid },
      };
    },
    options: [
      {
        label: (s, args) => {
          const y = (clubDef(s).youth_candidates || []).find(
            (p) => String(p.source_uid) === String(args.source_uid),
          );
          return y
            ? `花 €3M 签下 ${y.name}（周薪 €${y.wage_k}K）`
            : "花 €3M 签下试训小将";
        },
        hint: (s, args) => {
          const y = (clubDef(s).youth_candidates || []).find(
            (p) => String(p.source_uid) === String(args.source_uid),
          );
          return y
            ? `现金 −3M；4年合同，${y.age}岁${y.position}，能力 ${y.ability} / 潜力 ${y.potential} 进入一线队`
            : "现金 −3M，收获一名真实青训小将进入一线队";
        },
        can: (s, args) =>
          usableCash(s) >= 3 &&
          s.squad.length < 30 &&
          (clubDef(s).youth_candidates || []).some(
            (p) => String(p.source_uid) === String(args.source_uid),
          ),
        resolve(s, args) {
          const y = (clubDef(s).youth_candidates || []).find(
            (p) => String(p.source_uid) === String(args.source_uid),
          );
          if (!y) return { text: eventRow(27).texts[0], tone: "neutral" };
          if (usableCash(s) + 0.001 < 3 || s.squad.length >= 30) {
            releaseSourceUidUsed(s, y.source_uid);
            return {
              text: eventRow(27).texts[1],
              tone: "warn",
            };
          }
          s.cash = round1(s.cash - 3);
          s.ffpMargin = round1(s.ffpMargin - 3);
          s.youthSeq = (s.youthSeq || 0) + 1;
          const p = makeRealPlayer(s, y, {
            player_id: "trial_" + s.season + "_" + s.youthSeq,
            origin: "transfer",
            contract_years: 4,
            wage_k: y.wage_k,
            role_promise: y.role_promise || "未来之星",
          });
          s.squad.push(p);
          joinClub(s, p, "特邀加盟");
          markSourceUidUsed(s, y.source_uid);
          s.lastSigning = { name: p.name, fee: 3, pid: p.player_id };
          return {
            text: `仅花 €3M 签下 ${y.name}（${y.age}岁 ${y.position}，能力 ${y.ability} / 潜力 ${y.potential}），堪称年度捡漏佳作！`,
            tone: "good",
          };
        },
      },
      {
        label: eventRow(27).options[1].label,
        hint: eventRow(27).options[1].hint,
        resolve(s, args) {
          releaseSourceUidUsed(s, args.source_uid);
          return {
            text: eventRow(27).texts[2],
            tone: "neutral",
          };
        },
      },
    ],
  },

  /* ==================== C. 4 个延迟伏笔链专属引爆事件 ==================== */
  {
    ...eventMeta(28),
    when() {
      return false;
    }, // 仅由 delayedFlags 主动引爆
    build(s, payload) {
      const p =
        (payload && payload.pid && findPlayer(s, payload.pid)) ||
        pickBestStar(s);
      const pname =
        (p && p.name) || (payload && payload.playerName) || "主力核心";
      const cover = !!(payload && payload.coverUp);
      const ctx = buildTemplateCtx(s, { playerName: pname });
      return {
        text: fillTemplate(eventRow(28).texts[cover ? 0 : 1], ctx),
        args: { pid: p ? p.player_id : null, playerName: pname, cover },
      };
    },
    options: [
      {
        label: eventRow(28).options[0].label,
        hint: eventRow(28).options[0].hint,
        can: (s) => usableCash(s) >= 4,
        resolve(s, a) {
          s.cash = round1(s.cash - 4);
          const p = a.pid ? findPlayer(s, a.pid) : null;
          if (p) {
            p.injuredRounds = 2;
            p.injuryRevealed = true;
          }
          if (a.cover) s.trust = clamp(s.trust - 8, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
          return {
            text: `${a.playerName} 飞赴巴塞罗那接受顶级康复（缺阵 2 赛段），保住了巅峰能力${a.cover ? "，但瞒伤风波仍让老板信任 −8" : ""}。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(28).options[1].label,
        hint: eventRow(28).options[1].hint,
        resolve(s, a) {
          const p = a.pid ? findPlayer(s, a.pid) : null;
          if (p) {
            p.injuredRounds = 2;
            p.ability = Math.max(55, p.ability - 2);
            p.injuryRevealed = true;
          }
          s.trust = clamp(s.trust - (a.cover ? 12 : 3), 0, 100);
          return {
            text: `${a.playerName} 缺阵 2 赛段且爆发力永久受损（能力 −2），这笔旧伤赌局最终反噬了战力。`,
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(29),
    when() {
      return false;
    },
    build(s, payload) {
      const p =
        (payload && payload.pid && findPlayer(s, payload.pid)) ||
        pickBestStar(s);
      const pname =
        (p && p.name) || (payload && payload.playerName) || "队内核心";
      const bid = p ? round1(Math.max(15, p.market_value_m * 0.92)) : 30;
      const ctx = buildTemplateCtx(s, {
        playerName: pname,
        reason: (payload && payload.reason) || "此前合同与定位积怨",
        bid,
      });
      return {
        text: fillTemplate(eventRow(29).texts[0], ctx),
        args: { pid: p ? p.player_id : null, playerName: pname, bid },
      };
    },
    options: [
      {
        label: eventRow(29).options[0].label,
        hint: eventRow(29).options[0].hint,
        can: (s, a) => !!findPlayer(s, a.pid) && s.squad.length > 4,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(29).texts[1], tone: "neutral" };
          removePlayer(s, a.pid);
          s.cash = round1(s.cash + a.bid);
          s.ffpMargin = round1(s.ffpMargin + a.bid);
          s.seasonStats.sold = round1((s.seasonStats.sold || 0) + a.bid);
          s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
          return {
            text: `你签字放走 ${a.playerName} 换回 €${a.bid}M，强扭的瓜总算尘埃落定。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(29).options[1].label,
        hint: eventRow(29).options[1].hint,
        can: (s, a) => !!findPlayer(s, a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(29).texts[2], tone: "neutral" };
          p.wage_k = round1(p.wage_k * 1.25);
          p.contract_years = Math.max(2, p.contract_years + 2);
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          s.trust = clamp(s.trust - 4, 0, 100);
          return {
            text: `你低头加薪至 €${p.wage_k}K 才把 ${p.name} 哄回训练场，威望有所折损。`,
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(29).options[2].label,
        hint: eventRow(29).options[2].hint,
        resolve(s, a) {
          s.trust = clamp(s.trust + 4, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 8, 0, 100);
          s.simMods.penalty = (s.simMods.penalty || 0) + 3;
          return {
            text: `你强行扣留了 ${a.playerName}，但冷战阴影笼罩了整间更衣室。`,
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(30),
    when() {
      return false;
    },
    build(s, payload) {
      const ctx = buildTemplateCtx(s, {
        reason: (payload && payload.reason) || "此前舆论放风",
      });
      return {
        text: fillTemplate(eventRow(30).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(30).options[0].label,
        hint: eventRow(30).options[0].hint,
        resolve(s) {
          if (s.staff.pr.level > 1) s.staff.pr.level -= 1;
          s.trust = clamp(s.trust - 4, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: eventRow(30).texts[1],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(30).options[1].label,
        hint: eventRow(30).options[1].hint,
        resolve(s) {
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation - 22, 0, 100);
            s.coach.power = clamp(s.coach.power - 10, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom - 7, 0, 100);
          return {
            text: eventRow(30).texts[2],
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    ...eventMeta(31),
    when() {
      return false;
    },
    build(s, payload) {
      const ctx = buildTemplateCtx(s, {
        signingName: (payload && payload.signingName) || "高价嫡系新援",
        fee: (payload && payload.fee) || 55,
      });
      return {
        text: fillTemplate(eventRow(31).texts[0], ctx),
        args: {},
      };
    },
    options: [
      {
        label: eventRow(31).options[0].label,
        hint: eventRow(31).options[0].hint,
        resolve(s) {
          s.trust = clamp(s.trust - 3, 0, 100);
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 18, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 16, 0, 100);
          }
          return {
            text: eventRow(31).texts[1],
            tone: "good",
          };
        },
      },
      {
        label: eventRow(31).options[1].label,
        hint: eventRow(31).options[1].hint,
        can: (s) => usableCash(s) >= 5,
        resolve(s) {
          s.cash = round1(s.cash - 5);
          s.trust = clamp(s.trust - 8, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 10, 0, 100);
          return {
            text: eventRow(31).texts[2],
            tone: "warn",
          };
        },
      },
      {
        label: eventRow(31).options[2].label,
        hint: eventRow(31).options[2].hint,
        resolve(s) {
          s.trust = clamp(s.trust - 6, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
          return {
            text: eventRow(31).texts[3],
            tone: "warn",
          };
        },
      },
    ],
  },
];

const EVENTS_DATA: EventDefinition[] = [
  ...legacyEvents,
  ...eventDirectory.slice(31).map(makeStory),
];
const EVENT_IDS = EVENTS_DATA.map((e) => e.id);
