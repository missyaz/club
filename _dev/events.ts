/* ============================================================
 * 足球总监模拟器 v1.1 · 31 个纯离线足坛事件库 (EVENTS_DATA)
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

const EVENTS_DATA: EventDefinition[] = [
  /* ==================== A. 15 个经典事件 ==================== */
  {
    id: "kickback",
    no: 1,
    category: "classic",
    tag: "溢价争议",
    title: "高价引援的估值争议",
    rounds: [3, 4, 8],
    cooldown: 10,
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
        text: fillTemplate(
          "首席球探 {scoutName} 提交的交易评估显示：俱乐部正推进对 {targetName} 的引援，对方要价 €{askFee}M，但模型给出的公允估值仅 €{fairFee}M。有媒体把这笔交易和主帅 {coachName} 的引援偏好联系起来，管理层对这笔溢价的合理性争论不休。",
          ctx,
        ),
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
              text: "预算或市场状态变化，交易未成行。",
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
        label: "亮出球探报告当场拒绝",
        hint: (s, a) =>
          `省下 €${TARGET_BY_ID.mkt_01.asking_fee_m}M，老板信任 +4；主帅关系 −12`,
        resolve(s) {
          s.trust = clamp(s.trust + 4, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 12, 0, 100);
          return {
            text: "你把球探评估摊在桌面上当场否决。老板赞赏你守住了预算纪律，主帅摔门而去。",
            tone: "warn",
          };
        },
      },
      {
        label: "花 €4M 委托公关团队调查传闻来源",
        hint: "公关检定：澄清传闻并拿回主动权（话语权 −16、信任 +5）；失败关系 −14 且有舆论反噬伏笔",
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
            text: "公关团队没能查清传闻源头，主帅认为你纵容针对他的舆论攻击，两人关系跌入冰点。",
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    id: "poach",
    no: 2,
    category: "classic",
    tag: "死敌抬价",
    title: "死敌截胡与抬价陷阱",
    rounds: [4, 8],
    cooldown: 9,
    weight: () => 11,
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
        text: fillTemplate(
          "头号目标 {targetName} 临近签约，经纪人突然发消息：“{rivalClub} 刚送来高薪报价，24 小时内周薪必须涨到 €{bumpWage}K（+30%），否则人就飞去体检！”",
          ctx,
        ),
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
        label: "匹配 1.3 倍高薪强行拿下",
        hint: "立刻签下保住战力；但打破薪资结构，更衣室 −5",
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
            return { text: "资金不足，球员转投竞争对手。", tone: "bad" };
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          return {
            text: `你咬牙签下 ${t.name}（周薪 €${a.bumpWage}K）。战力到位，但更衣室已有人开始找经纪人要涨薪。`,
            tone: "warn",
          };
        },
      },
      {
        label: "果断退出，守住薪资红线",
        hint: "老板信任 +3；目标加盟竞争对手，主帅关系 −4",
        resolve(s, a) {
          if (s.market[a.targetId]) s.market[a.targetId].gone = true;
          s.trust = clamp(s.trust + 3, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
          return {
            text: "你拒绝充当冤大头，赢得董事会好评，但主帅对错失强援颇为失落。",
            tone: "neutral",
          };
        },
      },
      {
        label: "派公关官核查死敌报价真伪",
        hint: "公关检定：识破假抬价则 9 折抄底签下；失败被真截胡",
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
              return { text: "资金不足，错失压价机会。", tone: "bad" };
            s.trust = clamp(s.trust + 3, 0, 100);
            return {
              text: `${s.staff.pr.name} 核实对方压根没报价！你戳穿经纪人，反手 9 折（€${a.discountFee}M）拿下 ${t.name}。`,
              tone: "good",
            };
          }
          if (s.market[a.targetId]) s.market[a.targetId].gone = true;
          return {
            text: "对手这次动了真格！等核查消息回来，官宣图已经挂上对方官网。",
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    id: "medical_fail",
    no: 3,
    category: "classic",
    tag: "体检翻车",
    title: "截止日体检翻车",
    rounds: [4, 8],
    cooldown: 10,
    weight: () => 12,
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
        text: fillTemplate(
          "关窗前 2 小时，大牌前锋 {targetName} 正在体检。医疗主管 {medicalName} 紧急来电：“核磁显示他膝盖有隐蔽陈旧撕裂，随时可能赛季报销！”",
          ctx,
        ),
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
        label: "紧急叫停交易，保住预算",
        hint: "零伤病风险、老板信任 +2；主帅关系 −6",
        resolve(s) {
          s.trust = clamp(s.trust + 2, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
          return {
            text: "你果断撕毁草签协议。主帅气得直摇头，但医疗组称你躲过了一场大雷。",
            tone: "neutral",
          };
        },
      },
      {
        label: "借伤病大幅压价 40% 赌一把",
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
            return { text: "预算不足，交易未成行。", tone: "bad" };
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
        label: "压下报告按原价签约，先稳舆论",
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
            return { text: "现金不足。", tone: "bad" };
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 5, 0, 100);
          const p = findPlayer(s, "mkt_07");
          if (p) p.coverUpScandal = true;
          addDelayedFlag(s, "injury_bomb", 2, 0.85, {
            pid: "mkt_07",
            playerName: a.targetName,
            coverUp: true,
          });
          return {
            text: "压哨官宣引爆社媒！只有你和队医知道，那份体检报告被锁进了抽屉最深处。",
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    id: "press_blame",
    no: 4,
    category: "classic",
    tag: "公开甩锅",
    title: "发布会公开甩锅",
    rounds: [5, 6, 7, 9, 10, 11],
    cooldown: 8,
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
        text: fillTemplate(
          "战绩跌至 {rank}，{coachName} 在对阵 {rivalClub} 赛后公开甩锅：“我只是带队训练的，买什么人你们该去问总监！”媒体话筒瞬间对准了你。",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "公开回怼维护总监权威",
        hint: "主帅话语权 −8；但主帅关系 −14、更衣室分裂 −6",
        resolve(s) {
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 8, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 14, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom - 6, 0, 100);
          return {
            text: "你通过喉舌记者强硬回击：“阵容身价摆在那里，战术执行才是问题。”更衣室开始选边站队。",
            tone: "bad",
          };
        },
      },
      {
        label: "私下安抚并承诺窗口补强",
        hint: "主帅关系 +12、更衣室 +3；主帅话语权 +8",
        resolve(s) {
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 12, 0, 100);
            s.coach.power = clamp(s.coach.power + 8, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
          return {
            text: "你端着咖啡走进教练办公室息事宁人。风波平息了，但圈内都在传主帅压过了总监一头。",
            tone: "warn",
          };
        },
      },
      {
        label: "向老板密谈定性其“缺乏职业精神”",
        hint: "老板信任 −4；换取直接削减主帅话语权 −12",
        resolve(s) {
          s.trust = clamp(s.trust - 4, 0, 100);
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 12, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
          }
          return {
            text: "你把发布会剪辑发给老板并提示合规红线。老板随后亲自致电敲打了主帅。",
            tone: "good",
          };
        },
      },
    ],
  },
  {
    id: "board_warning",
    no: 5,
    category: "classic",
    tag: "夺权警告",
    title: "董事会突袭：转会权移交警告",
    rounds: [5, 6, 7, 9, 10],
    cooldown: 9,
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
        text: fillTemplate(
          "凌晨 1 点收到老板加密邮件：{clubName} 目前仅排 {rank}，偏离「{goalLabel}」。“如果下阶段还赢不了，转会窗口直接听 {coachName} 的！”",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "向主帅低头，承诺下窗听他安排",
        hint: "老板信任 +4、关系 +8；话语权飙升至 72（触发权力瓜分）",
        resolve(s) {
          s.trust = clamp(s.trust + 4, 0, 100);
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 8, 0, 100);
            s.coach.power = Math.max(s.coach.power + 14, 72);
          }
          return {
            text: "你退让保住了短期信任，但半壁预算与嫡系卖人否决权被主帅收入囊中。",
            tone: "bad",
          };
        },
      },
      {
        label: "立下军令状：1 赛段内重回目标区",
        hint: "暂保全部实权、信任 +4；若未达目标则信任 −20",
        resolve(s) {
          s.pledge = {
            dueRound: nextMatchRound(s),
            target: s.board.target_max_rank,
          };
          s.trust = clamp(s.trust + 4, 0, 100);
          return {
            text: "你签下军令状守住了全部审批权。老板回复只有四个字：“看下阶段。”",
            tone: "warn",
          };
        },
      },
      {
        label: "联合首席球探用数据证明主帅不会用人",
        hint: "球探检定：成功反将一军（话语权 −14、信任 +5）；失败遭斥责（信任 −8）",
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
            text: "老板合上报告：“我不要推卸责任的图表，我要积分！”你的处境更险峻了。",
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    id: "mole",
    no: 6,
    category: "classic",
    tag: "更衣室内鬼",
    title: "更衣室“内鬼”泄密",
    rounds: [5, 6, 7, 9, 10, 11],
    cooldown: 9,
    weight: (s) => (s.lockerRoom < 60 ? 18 : 9),
    when(s) {
      return s.streak.lossStreak >= 2 || s.lockerRoom < 64;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "对阵 {rivalClub} 前夜，{clubName} 首发名单与更衣室争吵录音遭小报曝光，对手提前针对性布防。基地内人人互相猜忌。",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "放假消息钓鱼抓内鬼",
        hint: "公关检定：成功揪出泄密者（更衣室 +9、话语权 −10）；失败反遭讽刺（更衣室 −6）",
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
            text: "钓鱼没钓到内鬼，小报反而把你“怀疑自己人”画成了头版讽刺漫画。",
            tone: "bad",
          };
        },
      },
      {
        label: "全体罚款并收缴手机封口",
        hint: "立刻止泄、下阶段战力 +2；更衣室稳定 −9",
        resolve(s) {
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          s.lockerRoom = clamp(s.lockerRoom - 9, 0, 100);
          return {
            text: "铁腕保密令瞬间堵住消息漏洞，但更衣室对被审讯般对待颇为不满。",
            tone: "warn",
          };
        },
      },
      {
        label: "冷处理，专注下一场比赛",
        hint: "避免激化矛盾；但战术走漏导致下阶段战力 −3、话语权 +4",
        resolve(s) {
          s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
          s.simMods.penalty = (s.simMods.penalty || 0) + 3;
          if (s.coach) s.coach.power = clamp(s.coach.power + 4, 0, 100);
          return {
            text: "你按兵不动，结果对手主帅在赛前笑着背出了你的定位球跑位。",
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    id: "contract_year",
    no: 7,
    category: "classic",
    tag: "合同年逼宫",
    title: "合同年“儿皇梦”逼宫",
    rounds: [5, 6, 7, 9, 10, 11],
    cooldown: 9,
    weight: () => 16,
    when(s) {
      return pickContractStar(s) !== null;
    },
    build(s) {
      const p = pickContractStar(s);
      const askWage = round1(Math.max(p.wage_k * 1.65, p.wage_k + 75));
      const sellFee = round1(Math.max(12, p.market_value_m * 1.25));
      const ctx = buildTemplateCtx(s, {
        playerName: p.name,
        askWage,
        curWage: p.wage_k,
      });
      return {
        text: fillTemplate(
          "核心 {playerName} 合同仅剩最后一年，经纪人买通媒体大肆造势“豪门有意免签”，趁机狮子大开口索要 €{askWage}K 周薪（现 €{curWage}K）！",
          ctx,
        ),
        args: { pid: p.player_id, playerName: p.name, askWage, sellFee },
      };
    },
    options: [
      {
        label: "打破薪资帽强行顶薪留人",
        hint: "续约 3 年保住战力；但周薪暴涨，更衣室 −4、信任 −3",
        can: (s, a) => !!findPlayer(s, a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已离队。", tone: "neutral" };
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
        label: "趁还有残值立刻高价套现",
        hint: "现金 & FFP +1.25×身价；主帅关系 −8、更衣室 −4",
        can: (s, a) => !!findPlayer(s, a.pid) && s.squad.length > 4,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已离队。", tone: "neutral" };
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
        label: "强硬施压：不续约就坐看台一年",
        hint: "55% 逼其合理涨薪续约；45% 撕破脸且埋下「罢训/挖角」延迟伏笔",
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p)
            return {
              text: "该球员已离队，续约风波随之平息。",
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
    id: "strike",
    no: 8,
    category: "classic",
    tag: "罢训逼宫",
    title: "替补主力罢训闹转会",
    rounds: [5, 6, 7, 9, 10, 11],
    cooldown: 9,
    weight: () => 12,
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
        text: fillTemplate(
          "{playerName}（承诺定位「{role}」）不满出场时间，缺席今日合练并在社媒晒出“自由的鸟”配图向 {clubName} 逼宫！",
          ctx,
        ),
        args: {
          pid: p.player_id,
          fee: round1(Math.max(8, p.market_value_m * 0.7)),
        },
      };
    },
    options: [
      {
        label: "铁腕重罚工资并强制归队",
        hint: "老板信任 +3；但球员消极摆烂（能力 −3、身价大跌、更衣室 −4）",
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p)
            return {
              text: "该球员已离队，罢训风波自然平息。",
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
        label: "居中调解，要求主帅给其出场时间",
        hint: "更衣室 +5；但涉嫌插手排兵，主帅关系 −12",
        can: (s, a) => !!findPlayer(s, a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已离队。", tone: "neutral" };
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
        label: "迅速联系下家 7 折止损送走",
        hint: "现金 & FFP +0.7×身价，更衣室立刻清净 +4",
        can: (s, a) => !!findPlayer(s, a.pid) && s.squad.length > 4,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已离队。", tone: "neutral" };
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
    id: "veteran_decline",
    no: 9,
    category: "classic",
    tag: "功勋下滑",
    title: "顶薪功勋队长状态断崖",
    rounds: [6, 7, 9, 10, 11],
    cooldown: 10,
    weight: () => 11,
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
        text: fillTemplate(
          "高薪老将 {playerName}（{age}岁，周薪 €{wage}K）体能明显下滑、近战频频失误，但他在更衣室威望极高，动他可能触动老将帮。",
          ctx,
        ),
        args: {
          pid: p.player_id,
          fee: round1(Math.max(6, p.market_value_m * 0.9)),
        },
      };
    },
    options: [
      {
        label: "悄悄联系沙特 / 美职联体面送走",
        hint: "腾出高额薪资、现金 +0.9×身价；更衣室 −6",
        can: (s, a) => !!findPlayer(s, a.pid) && s.squad.length > 4,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已离队。", tone: "neutral" };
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
        label: "付 €5M 补偿劝其降薪转型助教",
        hint: "现金 −5M、周薪减半、续约 2 年；更衣室 +8、信任 +4",
        can: (s, a) => !!findPlayer(s, a.pid) && usableCash(s) >= 5,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已离队。", tone: "neutral" };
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
        label: "交给主帅自行决定是否弃用",
        hint: "巧妙甩锅：主帅话语权 −6、关系 −4，更衣室 −3",
        resolve(s) {
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 6, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: "你把烫手山芋优雅地交给教练组，主帅拿下功勋后挨了半个月舆论炮火。",
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    id: "data_vs_eye",
    no: 10,
    category: "classic",
    tag: "数据 vs 眼缘",
    title: "数据派 vs 眼缘派拍桌子",
    rounds: [3, 4, 8],
    cooldown: 10,
    weight: () => 12,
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
        text: fillTemplate(
          "引援会议火药味十足！首席球探 {scoutName} 坚持 €{wonderFee}M 签下 {wonderAge} 岁新星 {wonderkid}（潜力 {wonderPotential}）；{coachName} 拍桌子只要 €{veteranFee}M 的 {veteranAge} 岁老将 {veteran}（{veteranPosition}），逼你当场表态！",
          ctx,
        ),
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
            return { text: "预算不足。", tone: "bad" };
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
            return { text: "预算或市场状态变化，交易未成行。", tone: "bad" };
          s.coach.relation = clamp(s.coach.relation + 10, 0, 100);
          s.coach.power = clamp(s.coach.power + 7, 0, 100);
          return {
            text: `你签下 ${t.age} 岁老将 ${t.name}（能力 ${t.true_ability}），主帅笑开了花，球探默默合上了电脑。`,
            tone: "warn",
          };
        },
      },
      {
        label: "邀主帅共看三场录像，试图折中说服",
        hint: "55% 达成共识（关系 +6、话语权 −4）；45% 不欢而散（关系 −5、话语权 +4）",
        resolve(s) {
          if (rng() < 0.55) {
            if (s.coach) {
              s.coach.relation = clamp(s.coach.relation + 6, 0, 100);
              s.coach.power = clamp(s.coach.power - 4, 0, 100);
            }
            return {
              text: "看完第三场录像，主帅点头称赞球探团队专业，会议室内化解了分歧。",
              tone: "good",
            };
          }
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation - 5, 0, 100);
            s.coach.power = clamp(s.coach.power + 4, 0, 100);
          }
          return {
            text: "“数据算不出谁敢在客场抬头！”主帅摔门而出，制服组裂痕加深。",
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    id: "painkiller",
    no: 11,
    category: "classic",
    tag: "打封闭硬上",
    title: "生死战“打封闭”硬上",
    rounds: [10, 11],
    cooldown: 8,
    weight: () => 16,
    when(s) {
      return !!s.coach && pickKeyMid(s) !== null;
    },
    build(s) {
      const p = pickKeyMid(s);
      const ctx = buildTemplateCtx(s, { playerName: p.name });
      return {
        text: fillTemplate(
          "冲刺生死战前，核心 {playerName} 脚踝拉伤。{coachName} 坚持要他打封闭强上，医疗主管 {medicalName} 以辞职相逼强烈反对！",
          ctx,
        ),
        args: { pid: p.player_id, playerName: p.name },
      };
    },
    options: [
      {
        label: "支持主帅：批准打封闭带伤出战",
        hint: "本阶段战力 +6、关系 +8；50% 当场重伤且埋下「旧伤伏笔」",
        can: (s, a) => !!findPlayer(s, a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已不在队中。", tone: "neutral" };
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
        label: "支持队医：强制休战保护核心资产",
        hint: "保住球星与制服组，信任 +3、更衣室 +3；本阶段战力 −4、关系 −10",
        resolve(s) {
          s.simMods.penalty = (s.simMods.penalty || 0) + 4;
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 10, 0, 100);
          return {
            text: "你签字执行医学休战令。主帅把战术板砸在墙上，但老板认可你保护了资产。",
            tone: "warn",
          };
        },
      },
      {
        label: "折中：让医疗组制定限时 45 分钟方案",
        hint: "医疗 ≥ Lv.2 生效（战力 +3、关系 +4）；Lv.1 失准（战力 −2）",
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
            text: "草台医疗组拿不出科学评估，赛前临时变阵打乱了节奏（战力 −2）。",
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    id: "youth_poached",
    no: 12,
    category: "classic",
    tag: "青训被挖",
    title: "青训天才被豪门挖角",
    rounds: [6, 8, 9, 10],
    cooldown: 10,
    weight: () => 13,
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
        text: fillTemplate(
          "青训主管 {youthName} 焦急来报：自家天才 {kidName}（{kidPos}，潜力 {kidPot}）遭 {rivalClub} 私下重金接触，报价 €{sellFee}M 挖角！",
          ctx,
        ),
        args: { sellFee, sellOnBonus: round1(sellFee * 0.75) },
      };
    },
    options: [
      {
        label: "破格提拔进一线队并签 5 年长约",
        hint: "锁死摇钱树（周薪翻倍）；主帅嫌太嫩（关系 −3）",
        can: (s) => !!s.youthProspect && s.squad.length < 30,
        resolve(s) {
          if (!s.youthProspect)
            return { text: "青训小将已离队。", tone: "neutral" };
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
        label: "卖给豪门 + 50% 二次转会分成",
        hint: "立刻落袋纯利，下季预计收回丰厚二转分成",
        can: (s) => !!s.youthProspect,
        resolve(s, a) {
          if (!s.youthProspect)
            return { text: "青训小将已离队。", tone: "neutral" };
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
        label: "向国际足联举报对方违规接触",
        hint: "公关检定：成功保住人并获赔 €3M；失败人财两空、信任 −4",
        can: (s) => !!s.youthProspect,
        resolve(s) {
          if (!s.youthProspect)
            return { text: "青训小将已离队。", tone: "neutral" };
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
          s.youthProspect = null;
          s.trust = clamp(s.trust - 4, 0, 100);
          return {
            text: "举报因证据不足被驳回，对方绕道免签带走了神童。",
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    id: "sponsor_collapse",
    no: 13,
    category: "classic",
    tag: "赞助暴雷",
    title: "高价胸前赞助商突然暴雷",
    rounds: [7, 8, 9],
    priority: 18,
    cooldown: 12,
    weight: () => 50,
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
        text: fillTemplate(
          "黑天鹅突袭！胸前赞助商「{sponsorName}」资金链断裂老板失联，原定 T09 到账的 €{lostTail}M 尾款彻底归零，{clubName} 面临欠薪与 FFP 窟窿！",
          ctx,
        ),
        args: { lostTail, emergency },
      };
    },
    options: [
      {
        label: "紧急低价签下本地企业应急",
        hint: "止血追回 38% 尾款，预算缩水但平稳过关",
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
        label: "紧急出售一名主力套现填坑",
        hint: "9 折出售高身价可售球员填平预算与 FFP；关系 −8、更衣室 −5",
        can: (s) =>
          getSellablePlayers(s, true).length > 0 && s.squad.length > 4,
        resolve(s) {
          const cands = getSellablePlayers(s, true).sort(
            (a, b) => b.market_value_m - a.market_value_m,
          );
          const p = cands[0];
          if (!p) return { text: "无球员可售。", tone: "neutral" };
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
        label: "向老板申请紧急注资补全尾款",
        hint: "全额补齐尾款；但大幅消耗老板信任 −14、主帅话语权 +8",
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
    id: "ffp_raid",
    no: 14,
    category: "classic",
    tag: "FFP 突袭",
    title: "FFP 财政公平审查突袭",
    rounds: [8, 9],
    priority: 15,
    cooldown: 10,
    weight: () => 30,
    when(s) {
      return s.ffpMargin <= 12;
    },
    build(s) {
      const ctx = buildTemplateCtx(s, { margin: round1(s.ffpMargin) });
      return {
        text: fillTemplate(
          "欧足联财政审查组突袭发函：{clubName} 当前 FFP 余量仅 €{margin}M，48 小时内必须拿出 €25M 净盈余方案，否则直接扣除联赛 6 分！",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "忍痛甩卖高潜青训 / 可售资产过关",
        hint: "100% 纯利入账（现金 & FFP +€25M）；更衣室 −4",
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
          if (!p) return { text: "无资产可售。", tone: "neutral" };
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
        label: "让财务主管搞关联赞助 / 互换做账",
        hint: "财务检定：成功过关（FFP +25M）；查穿重罚扣 10 分、信任 −10",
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
            text: "做账漏洞被当场识破！联盟重罚直接扣除联赛 10 分！",
            tone: "bad",
          };
        },
      },
      {
        label: "硬扛扣 6 分，保留主力拼分",
        hint: "直接扣 6 分，FFP +12M，信任 −4；完整阵容冲击收官",
        resolve(s) {
          applyPointsDeduction(s, 6);
          s.ffpMargin = round1(s.ffpMargin + 12);
          s.trust = clamp(s.trust - 4, 0, 100);
          return {
            text: "断尾求生接受扣 6 分处罚，保住了全部主力去踢冲刺战！",
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    id: "derby_scandal",
    no: 15,
    category: "classic",
    tag: "德比丑闻",
    title: "德比前夜：头牌球星夜店冲突",
    rounds: [10, 11],
    cooldown: 8,
    weight: () => 15,
    when(s) {
      return pickBestStar(s) !== null;
    },
    build(s) {
      const p = pickBestStar(s);
      const ctx = buildTemplateCtx(s, { playerName: p.name });
      return {
        text: fillTemplate(
          "同城德比迎战 {rivalClub} 前 12 小时，头牌 {playerName} 被狗仔拍到凌晨在夜店与球迷推搡！{sponsorName} 紧急致电要求立刻停赛！",
          ctx,
        ),
        args: { pid: p.player_id },
      };
    },
    options: [
      {
        label: "铁腕队内停赛 + 公开道歉",
        hint: "保住赞助与老板信任 +5；德比阶段战力 −5",
        can: (s, a) => !!findPlayer(s, a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已离队。", tone: "neutral" };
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
        label: "花 €6M 买断照片压热搜、照常首发",
        hint: "公关检定：压住则战力 +2、关系 +4；翻车信任 −14、更衣室 −8",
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
            text: "买断失败反被曝光“管理层试图封口”！赛前舆情核爆，老板震怒。",
            tone: "bad",
          };
        },
      },
      {
        label: "冷处理：先踢德比、赛后再罚",
        hint: "保住德比战力；但赞助商扣款 €6M、老板信任 −6",
        resolve(s) {
          s.cash = Math.max(0, round1(s.cash - 6));
          s.trust = clamp(s.trust - 6, 0, 100);
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
            s.coach.power = clamp(s.coach.power + 2, 0, 100);
          }
          return {
            text: "德比火力保住了，但赞助商以形象受损为由直接扣罚 €6M。",
            tone: "warn",
          };
        },
      },
    ],
  },

  /* ==================== B. 12 个新增纯离线随机事件 ==================== */
  {
    id: "training_clash",
    no: 16,
    category: "random",
    tag: "训练冲突",
    title: "训练场双雄铲球爆冲突",
    rounds: [3, 5, 6, 7, 9, 10],
    cooldown: 8,
    weight: (s) => (s.lockerRoom < 70 ? 14 : 9),
    when(s) {
      return s.squad.length >= 2;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "上午分组对抗赛火药味失控！{playerName} 与 {secondPlayerName} 因一次飞铲当场顶牛推搡，{coachName} 不得不提前吹停训练。",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "立刻召集两人吃顿闭门饭局和解",
        hint: "现金 −1M；更衣室 +6、主帅关系 +3",
        can: (s) => usableCash(s) >= 1,
        resolve(s) {
          s.cash = round1(s.cash - 1);
          s.lockerRoom = clamp(s.lockerRoom + 6, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
          return {
            text: "私下饭局一笑泯恩仇，两人还在社媒晒出勾肩搭背合照，更衣室士气回暖。",
            tone: "good",
          };
        },
      },
      {
        label: "按队规各罚半周薪水立威",
        hint: "老板信任 +3；更衣室 −3",
        resolve(s) {
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: "严格按章办事堵住了小报借题发挥，但更衣室气氛略显紧绷。",
            tone: "neutral",
          };
        },
      },
      {
        label: "全权交由主帅处理训练场纪律",
        hint: "主帅关系 +5、话语权 +4；更衣室 +2",
        resolve(s) {
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 5, 0, 100);
            s.coach.power = clamp(s.coach.power + 4, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom + 2, 0, 100);
          return {
            text: "主帅罚两人加练 20 圈后握手言和，顺势巩固了他在队内的威信。",
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    id: "pundit_roast",
    no: 17,
    category: "random",
    tag: "名宿开炮",
    title: "死敌名宿电视节目嘴炮挑衅",
    rounds: [5, 6, 7, 9, 10, 11],
    cooldown: 8,
    weight: () => 10,
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "{rivalClub} 传奇名宿在黄金档解说节目里痛批 {clubName}“引援全靠拍脑袋，{coachName} 迟早把球队带进沟里”，片段冲上热搜第一！",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "花 €3M 派公关矩阵反击挖其黑料",
        hint: "现金 −3M；老板信任 +4、更衣室 +4、话语权 −3",
        can: (s) => usableCash(s) >= 3,
        resolve(s) {
          s.cash = round1(s.cash - 3);
          s.trust = clamp(s.trust + 4, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
          if (s.coach) s.coach.power = clamp(s.coach.power - 3, 0, 100);
          return {
            text: "公关精准放料反打，直接把对方执教惨案翻上热搜，球迷大呼过瘾！",
            tone: "good",
          };
        },
      },
      {
        label: "与主帅联手录团结短片硬气回应",
        hint: "主帅关系 +7、更衣室 +5；话语权 +4",
        resolve(s) {
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 7, 0, 100);
            s.coach.power = clamp(s.coach.power + 4, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
          return {
            text: "你与主帅并肩亮相训练场打破不和传言，全队士气高涨。",
            tone: "good",
          };
        },
      },
      {
        label: "把截图贴在更衣室墙上冷处理",
        hint: "下阶段战力 +2；老板略嫌公关偏软（信任 −2）",
        resolve(s) {
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          s.trust = clamp(s.trust - 2, 0, 100);
          return {
            text: "更衣室憋着一股劲要打脸名宿，训练强度肉眼可见地拉满！",
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    id: "saudi_whisper",
    no: 18,
    category: "random",
    tag: "沙特密电",
    title: "沙特财团深夜加密试探核心",
    rounds: [4, 7, 8, 9],
    cooldown: 9,
    weight: () => 10,
    when(s) {
      return pickBestStar(s) !== null;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "沙特联赛体育总监发来私人密电：愿以“商业友谊赛定金”名义先付 €10M，换取 {clubName} 明年优先放行头牌 {playerName} 的口头承诺。",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "签下优先议价备忘录，先收 €10M",
        hint: "现金 +10M、FFP +6M；更衣室担忧拆队（更衣室 −5、关系 −4）",
        resolve(s) {
          s.cash = round1(s.cash + 10);
          s.ffpMargin = round1(s.ffpMargin + 6);
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
          return {
            text: "€10M 商业合作款迅速到账，但更衣室里隐约传开“头牌明年要走”的风声。",
            tone: "warn",
          };
        },
      },
      {
        label: "严词拒绝并高调表态“非卖品”",
        hint: "老板信任 +4、更衣室 +5、主帅关系 +4",
        resolve(s) {
          s.trust = clamp(s.trust + 4, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
          return {
            text: "强硬护犊的表态赢得满堂喝彩，更衣室凝聚力明显提升！",
            tone: "good",
          };
        },
      },
      {
        label: "借沙特风声反向施压其余续约谈判",
        hint: "老板信任 +3、话语权 −3；更衣室 −2",
        resolve(s) {
          s.trust = clamp(s.trust + 3, 0, 100);
          if (s.coach) s.coach.power = clamp(s.coach.power - 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
          return {
            text: "你老辣地把风声当成了谈判筹码，老板暗自点头赞赏。",
            tone: "good",
          };
        },
      },
    ],
  },
  {
    id: "ticket_protest",
    no: 19,
    category: "random",
    tag: "球迷抗议",
    title: "死忠看台抗议季票涨价",
    rounds: [5, 6, 7, 9, 10],
    cooldown: 9,
    weight: (s) => (s.ffpMargin <= 20 ? 13 : 8),
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "商业部为缓解 FFP 拟上调主场票价，{clubName} 死忠协会威胁在迎战 {rivalClub} 第 15 分钟全场举横幅抗议管理层！",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "立刻冻涨并补贴客场大巴（€2M）",
        hint: "现金 −2M；更衣室 +6、下阶段战力 +2、信任 −2",
        can: (s) => usableCash(s) >= 2,
        resolve(s) {
          s.cash = round1(s.cash - 2);
          s.lockerRoom = clamp(s.lockerRoom + 6, 0, 100);
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          s.trust = clamp(s.trust - 2, 0, 100);
          return {
            text: "死忠看台全场高唱赞歌，魔鬼主场氛围直接拉满！",
            tone: "good",
          };
        },
      },
      {
        label: "铁腕坚持涨价保财报（+€8M）",
        hint: "现金 & FFP +8M、信任 +3；更衣室 −5、战力 −2",
        resolve(s) {
          s.cash = round1(s.cash + 8);
          s.ffpMargin = round1(s.ffpMargin + 8);
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          s.simMods.penalty = (s.simMods.penalty || 0) + 2;
          return {
            text: "账面进账 €8M，但主场的漫天嘘声让年轻球员踢得畏手畏脚。",
            tone: "warn",
          };
        },
      },
      {
        label: "邀请球迷代表听证：VIP 涨价、普通席冻涨",
        hint: "温和折中：现金 & FFP +3M、信任 +4、更衣室 +3",
        resolve(s) {
          s.cash = round1(s.cash + 3);
          s.ffpMargin = round1(s.ffpMargin + 3);
          s.trust = clamp(s.trust + 4, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
          return {
            text: "坦诚对话赢得了多方尊重，既保住了看台文化又兼顾了商业增收！",
            tone: "good",
          };
        },
      },
    ],
  },
  {
    id: "fifa_virus",
    no: 20,
    category: "random",
    tag: "FIFA 病毒",
    title: "国际比赛日“FIFA 病毒”突袭",
    rounds: [5, 6, 9, 10],
    cooldown: 8,
    weight: () => 11,
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "国家队比赛日归来，{playerName} 等多名国脚跨洲飞行体能透支。{coachName} 要求俱乐部包专机接人并紧急采购恢复方案。",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "豪掷 €4M 包专机 + 定制体能恢复",
        hint: "现金 −4M；下阶段战力 +3、更衣室 +5、主帅关系 +4",
        can: (s) => usableCash(s) >= 4,
        resolve(s) {
          s.cash = round1(s.cash - 4);
          s.simMods.boost = (s.simMods.boost || 0) + 3;
          s.lockerRoom = clamp(s.lockerRoom + 5, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 4, 0, 100);
          return {
            text: "专机直飞训练基地，主力们状态满血回归，更衣室对你交口称赞！",
            tone: "good",
          };
        },
      },
      {
        label: "让医疗主管调整恢复日程（免加预算）",
        hint: "医疗 ≥ Lv.2 稳住战力 +1；Lv.1 则疲劳导致战力 −2",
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
            text: "医疗组恢复方案粗糙，主力开场双腿灌铅（下阶段战力 −2）。",
            tone: "warn",
          };
        },
      },
      {
        label: "严控预算坐常规航班并轮换替补",
        hint: "老板信任 +2；下阶段战力 −2、更衣室 −2",
        resolve(s) {
          s.trust = clamp(s.trust + 2, 0, 100);
          s.simMods.penalty = (s.simMods.penalty || 0) + 2;
          s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
          return {
            text: "预算守住了，但国脚们归队哈欠连天。",
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    id: "facility_complaint",
    no: 21,
    category: "random",
    tag: "设施老化",
    title: "球星吐槽训练基地设施老旧",
    rounds: [3, 5, 6, 7, 9],
    cooldown: 11,
    weight: () => 9,
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "{newSigningName} 与几名核心向队长抱怨理疗室设备过时、训练草皮积水：“这硬件配得上 {clubName} 冲击「{goalLabel}」的野心吗？”",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "立批 €6M 全面翻新理疗与草皮",
        hint: "现金 −6M；更衣室 +10、下阶段战力 +2、关系 +5",
        can: (s) => usableCash(s) >= 6,
        resolve(s) {
          s.cash = round1(s.cash - 6);
          s.lockerRoom = clamp(s.lockerRoom + 10, 0, 100);
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 5, 0, 100);
          return {
            text: "顶级低温恢复舱连夜进驻基地，球员训练积极性飙升！",
            tone: "good",
          };
        },
      },
      {
        label: "只花 €1.5M 局部修缮控制开支",
        hint: "现金 −1.5M、信任 +3；更衣室 −3",
        can: (s) => usableCash(s) >= 1.5,
        resolve(s) {
          s.cash = round1(s.cash - 1.5);
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: "老板满意你精打细算，但球员私下嘀咕“刷层新漆糊弄人”。",
            tone: "warn",
          };
        },
      },
      {
        label: "承诺休赛期统一升级，当前专注比赛",
        hint: "省钱；更衣室 −2、主帅话语权 +3",
        resolve(s) {
          s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
          if (s.coach) s.coach.power = clamp(s.coach.power + 3, 0, 100);
          return {
            text: "你在内部会议上画了一张休赛期蓝图，众人半信半疑。",
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    id: "overseas_tour",
    no: 22,
    category: "random",
    tag: "海外商演",
    title: "海外商业行预付款邀约",
    rounds: [2, 3, 7, 8],
    cooldown: 11,
    weight: () => 9,
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "国际赛事推广商抛来大单：借间歇期拍摄海外商业广告并锁定热身赛，预付 €9M 现金定金！但 {coachName} 嫌折腾主力体能。",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "果断签字落袋 €9M 商业定金",
        hint: "现金 +9M、FFP +7M、信任 +4；主帅关系 −6、更衣室 −3",
        resolve(s) {
          s.cash = round1(s.cash + 9);
          s.ffpMargin = round1(s.ffpMargin + 7);
          s.trust = clamp(s.trust + 4, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 6, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: "€9M 迅速到账，老板眉开眼笑，主帅在群里只回了一串省略号。",
            tone: "warn",
          };
        },
      },
      {
        label: "婉拒商演，全力保障竞技备战",
        hint: "主帅关系 +7、更衣室 +4、下阶段战力 +2；老板信任 −3",
        resolve(s) {
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 7, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom + 4, 0, 100);
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          s.trust = clamp(s.trust - 3, 0, 100);
          return {
            text: "你力排众议守住备战节奏，全队体能储备远超同城对手！",
            tone: "good",
          };
        },
      },
    ],
  },
  {
    id: "assistant_poached",
    no: 23,
    category: "random",
    tag: "助教被挖",
    title: "首席战术助教遭竞争对手挖角",
    rounds: [5, 6, 7, 9, 10],
    cooldown: 10,
    weight: () => 9,
    when(s) {
      return !!s.coach && !s.coach.isInterim;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "{rivalClub} 试图高薪挖走 {coachName} 的首席战术助教！主帅立刻找上门，要求你涨薪留人。",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "批 €3M 留任奖金锁死教练团队",
        hint: "现金 −3M；主帅关系 +9、下阶段战力 +2、话语权 +3",
        can: (s) => usableCash(s) >= 3,
        resolve(s) {
          s.cash = round1(s.cash - 3);
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation + 9, 0, 100);
            s.coach.power = clamp(s.coach.power + 3, 0, 100);
          }
          s.simMods.boost = (s.simMods.boost || 0) + 2;
          return {
            text: "教练组核心班底得以保全，主帅感激你的力挺，球队备战效率不降反升。",
            tone: "good",
          };
        },
      },
      {
        label: "放人换 €2M 赔偿金，顺手安插自己人进教练组",
        hint: "现金 +2M、主帅话语权 −8；主帅关系 −9、下阶段战力 −1",
        resolve(s) {
          s.cash = round1(s.cash + 2);
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 8, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 9, 0, 100);
          }
          s.simMods.penalty = (s.simMods.penalty || 0) + 1;
          return {
            text: "你放走对手目标并顺势提拔一名亲近管理层的助教，极大稀释了主帅话语权。",
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    id: "cup_bonus_bet",
    no: 24,
    category: "random",
    tag: "赢球奖金",
    title: "更衣室联名申请追加冲刺奖金",
    rounds: [6, 7, 9, 10, 11],
    cooldown: 9,
    weight: () => 10,
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "{playerName} 代表更衣室敲开你的门：赛程进入关键期，大伙希望设立 €4M 阶段赢球激励池，承诺拼尽全力完成「{goalLabel}」！",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "豪爽批准 €4M 阶段赢球激励池",
        hint: "现金 −4M；下阶段战力 +4、更衣室 +8、主帅关系 +3",
        can: (s) => usableCash(s) >= 4,
        resolve(s) {
          s.cash = round1(s.cash - 4);
          s.simMods.boost = (s.simMods.boost || 0) + 4;
          s.lockerRoom = clamp(s.lockerRoom + 8, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
          return {
            text: "重赏之下必有勇夫！更衣室爆发出阵阵欢呼，全队斗志拉满！",
            tone: "good",
          };
        },
      },
      {
        label: "婉拒加钱，强调“这是职业合同本分”",
        hint: "老板信任 +3；更衣室 −5",
        resolve(s) {
          s.trust = clamp(s.trust + 3, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 5, 0, 100);
          return {
            text: "老板赞许你管住了钱包，但更衣室里不少人略显意兴阑珊。",
            tone: "warn",
          };
        },
      },
    ],
  },
  {
    id: "veteran_free_pitch",
    no: 25,
    category: "random",
    tag: "老将自荐",
    title: "自由身老将经纪人自荐",
    rounds: [2, 3, 4, 8],
    cooldown: 12,
    weight: () => 8,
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
        text: fillTemplate(
          `真实自由身老将 ${veteran.name}（${veteran.age}岁，${veteran.position}，能力 ${veteran.ability}）托经纪人递话：愿 €0 转会费、以周薪 €${veteran.offer_wage_k}K 免签 {clubName} 踢一年！他的经验能稳住更衣室，但体能只适合轮换。`,
          ctx,
        ),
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
              text: "这位老将的团队已改变主意，免签未能完成。",
              tone: "neutral",
            };
          if (s.squad.length >= 30) {
            releaseSourceUidUsed(s, v.source_uid);
            return {
              text: "一线队核心池已满 30 人，免签未能完成；这位老将仍在待业池中。",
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
        label: "礼貌婉拒，坚持阵容年轻化路线",
        hint: "老板信任 +2、主帅关系 +3",
        resolve(s, args) {
          releaseSourceUidUsed(s, args.source_uid);
          s.trust = clamp(s.trust + 2, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 3, 0, 100);
          return {
            text: "你拒绝了短线流量诱惑，专注构建长期健康的年龄结构。",
            tone: "neutral",
          };
        },
      },
    ],
  },
  {
    id: "jersey_viral",
    no: 26,
    category: "random",
    tag: "商业爆单",
    title: "球星集锦爆火引发球衣抢购潮",
    rounds: [5, 6, 7, 9, 10],
    cooldown: 10,
    weight: () => 9,
    when() {
      return true;
    },
    build(s) {
      const ctx = buildTemplateCtx(s);
      return {
        text: fillTemplate(
          "{newSigningName} 的一记神仙操作在海外社媒播放量破亿，官方商城球衣瞬间断货！财务主管 {cfoName} 询问是否追加周边营销。",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "趁热追投 €2M 联名营销放大收益",
        hint: "现金净赚 +€6M、FFP +€6M、老板信任 +3",
        can: (s) => usableCash(s) >= 2,
        resolve(s) {
          s.cash = round1(s.cash + 6);
          s.ffpMargin = round1(s.ffpMargin + 6);
          s.trust = clamp(s.trust + 3, 0, 100);
          return {
            text: "联名限量款 3 分钟秒空！俱乐部净赚 €6M 商业利润，老板发来点赞！",
            tone: "good",
          };
        },
      },
      {
        label: "稳健加产标准版，小赚一笔不折腾",
        hint: "现金 +€3M、FFP +€3M",
        resolve(s) {
          s.cash = round1(s.cash + 3);
          s.ffpMargin = round1(s.ffpMargin + 3);
          return {
            text: "稳稳进账 €3M 周边营收，零风险落袋为安。",
            tone: "good",
          };
        },
      },
    ],
  },
  {
    id: "trial_gem",
    no: 27,
    category: "random",
    tag: "试训遗珠",
    title: "青训基地试训遗珠",
    rounds: [2, 3, 4, 8, 9],
    cooldown: 12,
    weight: () => 8,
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
        text: `首席球探 ${s.staff.chief_scout.name} 从${youth.source_club_name || "本队青训"}带来 ${youth.age} 岁 ${youth.position} ${youth.name} 试训（能力 ${youth.ability} / 潜力 ${youth.potential}）。对方只需 €3M 培养补偿费即可签 4 年，周薪 €${youth.wage_k}K。`,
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
          if (!y)
            return { text: "这次试训已没有可签的小将。", tone: "neutral" };
          if (usableCash(s) + 0.001 < 3 || s.squad.length >= 30) {
            releaseSourceUidUsed(s, y.source_uid);
            return {
              text: "预算或一线队名额不足，试训签约未能完成；这位试训球员仍可再次争取。",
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
          markSourceUidUsed(s, y.source_uid);
          s.lastSigning = { name: p.name, fee: 3, pid: p.player_id };
          return {
            text: `仅花 €3M 签下 ${y.name}（${y.age}岁 ${y.position}，能力 ${y.ability} / 潜力 ${y.potential}），堪称年度捡漏佳作！`,
            tone: "good",
          };
        },
      },
      {
        label: "放弃签约，不占用一线队名额",
        hint: "省下预算，无数值变动",
        resolve(s, args) {
          releaseSourceUidUsed(s, args.source_uid);
          return {
            text: "你婉拒了试训签约，把名额留给更成熟的目标。",
            tone: "neutral",
          };
        },
      },
    ],
  },

  /* ==================== C. 4 个延迟伏笔链专属引爆事件 ==================== */
  {
    id: "flag_injury_bomb",
    no: 28,
    category: "flag",
    tag: "伏笔引爆",
    title: "旧伤定时炸弹引爆：核心伤缺！",
    rounds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    priority: 25,
    cooldown: 1,
    weight: () => 0,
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
        text: fillTemplate(
          cover
            ? "蝴蝶效应爆发！此前强行隐瞒体检签下的 {playerName} 在训练中突然捂膝倒地，小报同步翻出了当年的核磁报告！队医诊断需缺阵 2 个赛段！"
            : "伏笔引爆！此前带伤硬撑/压价赌来的 {playerName} 旧伤突然复发倒在草皮上，医疗主管 {medicalName} 确认其需伤缺 2 个赛段！",
          ctx,
        ),
        args: { pid: p ? p.player_id : null, playerName: pname, cover },
      };
    },
    options: [
      {
        label: "花 €4M 送赴欧洲名医保守治疗",
        hint: "现金 −4M；缺阵 2 赛段但保住球员能力不掉，更衣室 +3",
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
        label: "队内常规理疗省钱养伤",
        hint: "零开销；缺阵 2 赛段且能力永久 −2，信任 −3",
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
    id: "flag_unhappy_star",
    no: 29,
    category: "flag",
    tag: "伏笔引爆",
    title: "积怨总爆发：核心罢训 + 豪门压哨挖角！",
    rounds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    priority: 25,
    cooldown: 1,
    weight: () => 0,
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
        text: fillTemplate(
          "蝴蝶效应引爆！因为「{reason}」，{playerName} 彻底与管理层决裂宣布罢训，经纪人带着 {rivalClub} 的 €{bid}M 压哨报价冲进了办公室！",
          ctx,
        ),
        args: { pid: p ? p.player_id : null, playerName: pname, bid },
      };
    },
    options: [
      {
        label: "忍痛接下报价放人止损",
        hint: "现金 & FFP +报价金额；更衣室恢复平静 +3，主帅关系 −6",
        can: (s, a) => !!findPlayer(s, a.pid) && s.squad.length > 4,
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已离队。", tone: "neutral" };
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
        label: "当场加薪 25% 道歉求和强留",
        hint: "周薪 +25%、延长 2 年保住战力；更衣室 −3、老板信任 −4",
        can: (s, a) => !!findPlayer(s, a.pid),
        resolve(s, a) {
          const p = findPlayer(s, a.pid);
          if (!p) return { text: "球员已离队。", tone: "neutral" };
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
        label: "强硬拒绝放人并停训处罚",
        hint: "立住俱乐部威严（信任 +4）；更衣室 −8、下阶段战力 −3",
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
    id: "flag_media_leak_backfire",
    no: 30,
    category: "flag",
    tag: "伏笔引爆",
    title: "匿名信源曝光：主帅当众撕破脸！",
    rounds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    priority: 25,
    cooldown: 1,
    weight: () => 0,
    when() {
      return false;
    },
    build(s, payload) {
      const ctx = buildTemplateCtx(s, {
        reason: (payload && payload.reason) || "此前舆论放风",
      });
      return {
        text: fillTemplate(
          "反噬降临！小报把你此前「{reason}」的匿名喂料记录截图公之于众！{coachName} 拿着报纸冲进办公室：“原来背后捅我刀子的人就是你！”",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "推公关官背锅并公开致歉降温",
        hint: "公关降级（若 >1 星）、老板信任 −4；稳住主帅关系 −4 与更衣室 −3",
        resolve(s) {
          if (s.staff.pr.level > 1) s.staff.pr.level -= 1;
          s.trust = clamp(s.trust - 4, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation - 4, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 3, 0, 100);
          return {
            text: "你迅速切割称“系公关部擅自越权”，勉强止住了更衣室彻底崩盘。",
            tone: "warn",
          };
        },
      },
      {
        label: "撕破脸硬刚到底：顺势向老板摊牌",
        hint: "主帅关系 −22、更衣室 −7；但强压话语权 −10",
        resolve(s) {
          if (s.coach) {
            s.coach.relation = clamp(s.coach.relation - 22, 0, 100);
            s.coach.power = clamp(s.coach.power - 10, 0, 100);
          }
          s.lockerRoom = clamp(s.lockerRoom - 7, 0, 100);
          return {
            text: "你直接摊牌不再伪装。将相彻底失和，现在就看谁能先熬走对方！",
            tone: "bad",
          };
        },
      },
    ],
  },
  {
    id: "flag_kickback_audit",
    no: 31,
    category: "flag",
    tag: "伏笔引爆",
    title: "溢价引援风波升级：董事会启动复盘！",
    rounds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    priority: 25,
    cooldown: 1,
    weight: () => 0,
    when() {
      return false;
    },
    build(s, payload) {
      const ctx = buildTemplateCtx(s, {
        signingName: (payload && payload.signingName) || "高价嫡系新援",
        fee: (payload && payload.fee) || 55,
      });
      return {
        text: fillTemplate(
          "此前的高价引援争议持续发酵：你批准 €{fee}M 签下的 {signingName} 近期表现未能匹配身价，部分球迷和媒体要求复盘这笔交易，董事会派专员进驻 {clubName} 核查引援流程！",
          ctx,
        ),
        args: {},
      };
    },
    options: [
      {
        label: "提交完整引援评估记录，按流程界定责任",
        hint: "保住信任（信任 −3）、重创主帅话语权 −18；主帅关系 −16",
        resolve(s) {
          s.trust = clamp(s.trust - 3, 0, 100);
          if (s.coach) {
            s.coach.power = clamp(s.coach.power - 18, 0, 100);
            s.coach.relation = clamp(s.coach.relation - 16, 0, 100);
          }
          return {
            text: "你把当时的球探评估与主帅的引援建议一并提交复盘。董事会收回了主帅部分转会话语权。",
            tone: "good",
          };
        },
      },
      {
        label: "自己扛下引援判断失误，花 €5M 公关平息舆论",
        hint: "现金 −5M、老板信任 −8；主帅感激你讲义气（关系 +10）",
        can: (s) => usableCash(s) >= 5,
        resolve(s) {
          s.cash = round1(s.cash - 5);
          s.trust = clamp(s.trust - 8, 0, 100);
          if (s.coach) s.coach.relation = clamp(s.coach.relation + 10, 0, 100);
          return {
            text: "你主动揽责并花钱平息了横幅风波。老板脸色难看，但主帅拍着你肩膀说“欠你一个人情”。",
            tone: "warn",
          };
        },
      },
      {
        label: "配合整改并承诺下窗口止损清理",
        hint: "老板信任 −6、更衣室 −4",
        resolve(s) {
          s.trust = clamp(s.trust - 6, 0, 100);
          s.lockerRoom = clamp(s.lockerRoom - 4, 0, 100);
          return {
            text: "审计报告记下了你的失职警告，下个窗口必须拿出漂亮的买卖证明自己。",
            tone: "warn",
          };
        },
      },
    ],
  },
];

const EVENT_IDS = EVENTS_DATA.map((e) => e.id);
