/* ============================================================
 * 足球总监模拟器 · 12 个离线随机事件与 4 个延迟伏笔链 #16–#31（自 events.ts 拆出）
 * ============================================================ */
const classicEventsB: EventDefinition[] = [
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
          !dealRestriction(s, 0) &&
          s.squad.length < 30 &&
          (CLUBS_DB.veteran_free_agents || []).some(
            (p) =>
              String(p.source_uid) === String(args.source_uid) &&
              !contractWages(s, p.offer_wage_k).block,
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
          completePurchase(s, null, p, 0);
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
          !dealRestriction(s, 3) &&
          usableCash(s) >= 3 &&
          s.squad.length < 30 &&
          (clubDef(s).youth_candidates || []).some(
            (p) =>
              String(p.source_uid) === String(args.source_uid) &&
              !contractWages(s, p.wage_k).block,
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
          completePurchase(s, null, p, 3);
          markSourceUidUsed(s, y.source_uid);
          s.seasonStats.bought = round1(s.seasonStats.bought + 3);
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
      const source = payload && payload.source;
      const ctx = buildTemplateCtx(s, { playerName: pname });
      let text = fillTemplate(eventRow(28).texts[cover ? 0 : 1], ctx);
      if (!cover) {
        if (source === "tour") {
          text = `季前商演负荷反噬！${pname} 在高强度热身与长途飞行后旧伤突然复发倒在草皮上，医疗主管 ${ctx.medicalName} 确认其需伤缺 2 个赛段！`;
        } else if (source === "injection") {
          text = `伏笔引爆！此前打封闭强撑上阵的 ${pname} 伤处彻底加重倒在草皮上，医疗主管 ${ctx.medicalName} 确认其需伤缺 2 个赛段！`;
        } else if (source === "relapse" || (p && !p.hiddenInjury)) {
          text = `伏笔引爆！${pname} 此前带伤硬撑埋下隐患，如今旧伤突然复发倒在草皮上，医疗主管 ${ctx.medicalName} 确认其需伤缺 2 个赛段！`;
        }
      }
      return {
        text,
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
            p.treatment = { plan: "event", risk: 0.12, progress: 0 };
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
            p.treatment = { plan: "event", risk: 0.25, progress: 0 };
            // 能力扣减最低到 1，避免低能力球员被旧 55 点下限反向抬高。
            p.ability = Math.max(1, p.ability - 2);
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
        can: (s, a) =>
          getSellablePlayers(s, true).some((p) => p.player_id === a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: eventRow(29).texts[1], tone: "neutral" };
          removePlayer(s, a.pid, a.bid);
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
        can(s, a) {
          const p = findPlayer(s, a.pid);
          return !!p && !ligaWageBlock(s, round1(p.wage_k * 1.25) - p.wage_k);
        },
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
