declare const wx: any;
// 在独立分包中启动，共享引擎与画报绘制逻辑，存档只写入微信用户目录。
function bootWechat() {
  const canvas = wx.createCanvas();
  const info = wx.getWindowInfo();
  const W = info.windowWidth,
    H = info.windowHeight;
  canvas.width = W * info.pixelRatio;
  canvas.height = H * info.pixelRatio;
  const ctx = canvas.getContext("2d");
  ctx.scale(info.pixelRatio, info.pixelRatio);
  const files = wx.getFileSystemManager();
  const dir = wx.env.USER_DATA_PATH;
  // 原版 career.json 继续作为首档。只从实际存在的存档里恢复最近一次选择。
  const names: string[] = files.readdirSync(dir);
  const slots = new Set(
    names.filter((name) => /^career(?:-\d+)?\.json$/.test(name)),
  );
  const recentPath = dir + "/active-career.txt";
  let recent = names.includes("active-career.txt")
    ? files.readFileSync(recentPath, "utf8")
    : "career.json";
  let activeSlot: string = slots.has(recent) ? recent : [...slots][0];
  const slotLabels = new Map<string, string>();
  let s: any = null,
    tab = "办公桌",
    offset = 0,
    message = "选择俱乐部开启生涯",
    visible = true,
    last = Date.now();
  const tabs = ["办公桌", "球探", "阵容", "窗口", "治理"];
  let detail = "",
    selectedId = "",
    lobbyOffset = 0;
  let options: CareerOptions;
  let query: SeniorQuery = {};
  let bosmanBid = { bonus: 0, wage: 0, role: "轮换奇兵" };
  // 体检里的跳转同步切换主导航，明细页返回时落在正确的栏目。
  function openDiagnosticAction(item: DirectorDimension) {
    const destinations = {
      market: ["球探", ""],
      coach: ["治理", "主帅"],
      medical: ["办公桌", "office/ops:build"],
      renew: ["阵容", item.playerId ? "球员" : ""],
      talk: ["阵容", item.playerId ? "球员" : ""],
      finance: ["治理", "财报"],
    };
    const [nextTab, nextDetail] = destinations[item.action];
    tab = nextTab;
    navigate(nextDetail, item.playerId);
  }

  function navigate(next: string, id = "") {
    // 查看球队、剧本或职位后返回原页，方便继续比较相邻球队。
    if (!s && !detail && next) lobbyOffset = offset;
    detail = next;
    selectedId = id;
    offset = 0;
  }
  type Item = { label: string; run?: () => any; controls?: Item[] };
  let buttons: Item[] = [];
  function readSlot(name: string) {
    const data = JSON.parse(files.readFileSync(dir + "/" + name, "utf8"));
    validateCareer(data);
    return data;
  }
  function careerLabel(state) {
    const mode =
      state.scenario?.title ||
      CAREER_MODES.find((m) => m.id === state.career?.path?.mode)?.name;
    return [
      state.clubName,
      "第 " + state.season + " 季 " + ROUND_INFO[state.round].code,
      mode,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  function slotLabel(name: string) {
    // 翻页只重绘标签，某个坏档不应阻止查看其他生涯。
    if (!slotLabels.has(name)) {
      try {
        slotLabels.set(name, careerLabel(readSlot(name)));
      } catch (error) {
        slotLabels.set(name, "读档失败 · " + error.message);
      }
    }
    return slotLabels.get(name);
  }
  function rememberSlot(name: string) {
    if (name === recent) return;
    files.writeFileSync(recentPath, name, "utf8");
    recent = name;
  }
  const save = () => {
    if (!s) return;
    files.writeFileSync(dir + "/" + activeSlot, JSON.stringify(s), "utf8");
    slots.add(activeSlot);
    slotLabels.set(activeSlot, careerLabel(s));
    rememberSlot(activeSlot);
  };
  function share() {
    const image = wx.createCanvas();
    const res = exportNewspaperPoster(s, image);
    if (!res.ok) return res;
    image.toTempFilePath({
      success: ({ tempFilePath }) =>
        wx.shareAppMessage({
          title: s.clubName + " · 年度头版",
          imageUrl: tempFilePath,
        }),
      fail: (e) => wx.showToast({ title: e.errMsg, icon: "none" }),
    });
    return res;
  }
  function open(state) {
    s = state;
    tab = "办公桌";
    lobbyOffset = 0;
    navigate("");
    query = {};
    vipTime = 0;
    last = Date.now();
  }
  // 只有开新生涯时才分配新文件，同一生涯内的跳槽沿用原档。
  function startNewSlot(state) {
    let n = 1;
    activeSlot = "career.json";
    while (slots.has(activeSlot)) {
      n++;
      activeSlot = "career-" + n + ".json";
    }
    open(state);
  }
  // 候选对象和按钮均留在局部。真实画布完成首绘后，才允许计时器和后台保存接管。
  function restoreCareer(name: string) {
    try {
      const state = loadCareer(readSlot(name));
      const page = paint(state);
      rememberSlot(name);
      activeSlot = name;
      open(state);
      buttons = page.buttons;
      message = "";
    } catch (error) {
      message = "读档失败，已保留原存档 · " + error.message;
      draw();
    }
  }

  // 把演出和比赛结算分开。每秒使用已保存的一条解说，后台暂停。
  let vipTime = 0;
  function pendingVip(state = s) {
    const vip = state?.vipBoxReport;
    return vip &&
      vip.season === state.season &&
      vip.round === state.round &&
      state.director.vipSeen !== absTurn(state)
      ? vip
      : null;
  }
  function finishVip() {
    if (s.vipBoxReport.result === "W") s.career.director.vipWin = true;
    s.director.vipSeen = absTurn(s);
    vipTime = 0;
    offset = 0;
  }
  function entries(
    s,
    tab: string,
    detail: string,
    selectedId: string,
    vipTime: number,
  ) {
    const list: Item[] = [];
    function add(label, run?: () => any) {
      list.push({ label, run });
    }
    function go(label: string, next: string, id = "") {
      add(label, () => navigate(next, id));
    }
    function sponsors() {
      for (const t of SPONSOR_TIERS) {
        if (t.id === "balanced") add(`联赛前 ${sponsorTargetRank(s)} 奖 €8M，夺冠奖 €18M，取最高档`);
        add("赞助 · " + t.name + " €" + sponsorDealTotal(s, t) + "M", () =>
          chooseSponsor(s, t.id),
        );
      }
    }
    // 治理和季末审计共用引擎结算口径，升降级后以本季联赛为准。
    function careerGoals() {
      add("董事会考核 · " + s.board.goal_label);
      const brief = careerBrief(s);
      if (brief) add(brief);
      if (s.scenario) {
        const story = scenarioDef(s.scenario.id);
        add(story.title + " · 通关目标 · " + story.goalLabel);
      }
      const rule = leagueRule(s.league);
      add(s.league + " · " + rule.title + " · " + rule.summary);
      add(leagueProgress(s));
    }
    if (!s) {
      if (detail === "切档") {
        go("‹ 返回大厅", "");
        for (const name of slots) {
          const number = name.match(/\d+/)?.[0] || "1";
          add("档 " + number + " · " + slotLabel(name), () => ({
            restoreSlot: name,
          }));
        }
      } else if (detail === "待业") {
        go("‹ 返回大厅", "");
        add("选择职位，面试通过后签约上任");
        for (const club of jobVacancies()) {
          go(club.league + " · " + club.display_name, "面试", club.club_id);
        }
      } else if (detail === "面试") {
        const interview = jobInterview(selectedId);
        go("‹ 其他职位", "待业");
        add(interview.question);
        // 落选保留面试页，不能创建空生涯或改动当前档。
        interview.answers.forEach((answer, index) => {
          add(answer, () => {
            const result = interviewResult(selectedId, index);
            if (result.ok) {
              startNewSlot(
                startCareer(selectedId, { mode: "unemployed", answer: index }),
              );
            }
            return result;
          });
        });
      } else if (detail === "球队") {
        const c = CLUB_BY_ID[selectedId];
        const owner = ownerArchetype(c.club_id);
        const rule = leagueRule(c.league);
        go("‹ 重新选队", "");
        add(c.league + " · " + c.display_name + " · " + c.difficulty);
        add(owner.name + " · " + owner.ruleSummary);
        add("目标 · " + c.board.goal_label);
        add(
          "转会预算 €" +
            c.finance.transfer_budget_m +
            "M · FFP €" +
            c.finance.ffp_margin_m +
            "M",
        );
        add("周薪帽 €" + c.finance.wage_cap_k + "K");
        add(rule.title + " · " + rule.summary);
        add("生涯设置", () => {
          options = {
            mode: "free",
            budget: clamp(Math.round(c.finance.transfer_budget_m), 0, 500),
            owner: owner.id,
            challenge: "normal",
          };
          navigate("生涯设置", c.club_id);
        });
        add("就任总监 · 自由生涯", () =>
          startNewSlot(startCareer(c.club_id, { mode: "free" })),
        );
      } else if (detail === "生涯设置") {
        go("‹ 返回球队", "球队", selectedId);
        add(CLUB_BY_ID[selectedId].display_name + " · 选择开局方式");
        for (const mode of CAREER_MODES) {
          if (mode.id === "unemployed") continue;
          const reason = careerEligibility(mode.id, selectedId);
          if (reason) {
            add(mode.name + " · " + reason);
            continue;
          }
          add(mode.name, () => {
            options.mode = mode.id;
            navigate("开局", selectedId);
          });
        }
      } else if (detail === "开局") {
        const mode = CAREER_MODES.find((m) => m.id === options.mode);
        go("‹ 生涯设置", "生涯设置", selectedId);
        add(CLUB_BY_ID[selectedId].display_name + " · " + mode.name);
        add(mode.description);
        if (mode.id === "custom") {
          // 触屏按档增减预算，保留每 €1M 的精度。
          add("初始预算 €" + options.budget + "M（0–500）");
          for (const change of [-100, -10, -1, 1, 10, 100]) {
            add((change > 0 ? "+" : "") + change + "M", () => {
              options.budget = clamp(options.budget + change, 0, 500);
            });
          }
          const owners = Object.keys(OWNER_ARCHETYPES);
          add("更换老板 · " + OWNER_ARCHETYPES[options.owner].name, () => {
            const next = (owners.indexOf(options.owner) + 1) % owners.length;
            options.owner = owners[next];
          });
          const levels = { easy: "轻松", normal: "标准", hard: "困难" };
          const order = ["easy", "normal", "hard"] as const;
          add("调整难度 · " + levels[options.challenge], () => {
            const next = (order.indexOf(options.challenge) + 1) % order.length;
            options.challenge = order[next];
          });
        }
        add("确认上任 · " + mode.name, () => {
          const setup = mode.id === "custom" ? options : { mode: mode.id };
          startNewSlot(startCareer(selectedId, setup));
        });
      } else if (detail === "剧本") {
        const story = Engine.SCENARIOS.find((x) => x.id === selectedId);
        const club = CLUB_BY_ID[story.clubId];
        go("‹ 重新选队", "");
        add(story.title + " · " + story.difficulty);
        add(
          club.league +
            " · " +
            club.display_name +
            " · " +
            story.seasonsLimit +
            " 季",
        );
        add(story.summary);
        add("董事会考核 · 联赛前" + story.targetRank);
        add("通关目标 · " + story.goalLabel);
        add("开启挑战", () => startNewSlot(startScenario(story.id)));
      } else {
        if (slots.size) {
          add("继续生涯 · " + slotLabel(activeSlot), () => ({
            restoreSlot: activeSlot,
          }));
          if (slots.size > 1) go("切换生涯 · " + slots.size + " 档", "切档");
        }
        go("待业总监 · 查看职位", "待业");
        for (const scenario of Engine.SCENARIOS)
          go("剧本 · " + scenario.title, "剧本", scenario.id);
        for (const c of CLUBS_DB.clubs)
          go(c.league + " · " + c.display_name, "球队", c.club_id);
      }
      return list;
    }
    const live: MatchBroadcast = review ?? s?.liveMatch;
    if (live) {
      const { t, minute: m, step, shootout } = visibleBroadcast(live);
      const stats = matchSnapshot(t, m);
      const replay = live === review;
      const addStats = () => {
        add("xG " + stats.xg.map(n => n.toFixed(2)).join(" / "));
        add("控球 " + stats.possession.join("% / ") + "%　射门 " + stats.shots.join(" / "));
        add("射正 " + stats.target.join(" / ") + "　扑救 " + stats.saves.join(" / "));
        if (stats.blocked) {
          add("被封堵 " + stats.blocked.join(" / ") + "　中框 " + stats.post.join(" / "));
          add("角球 " + stats.corners.join(" / ") + "　越位 " + stats.offside.join(" / "));
          add("犯规 " + stats.fouls.join(" / "));
          add("黄牌 " + stats.yellow.join(" / ") + "　红牌 " + stats.red.join(" / "));
        }
        add("体能 " + stats.fitness.join("% / ") + "%　换人 " + stats.changes.join(" / "));
      };
      const clock = step?.kind === "shootout"
        ? "点球大战 · 第" + shootout.round + "轮"
        : (t.extra ? broadcastPeriod(t, m, step) + " " : "") + minuteLabel(m, t.firstAdded, t.extra);
      add(t.competition + " " + t.label + " · " + clock + " " + t.focus);
      const penaltyScore = shootout ? "　点球 " + shootout.score : "";
      add(t.teams[0].name + " " + stats.score.join(" – ") + " " + t.teams[1].name + penaltyScore);
      const addKicks = () => {
        if (!shootout) return;
        for (const kick of shootout.history.slice().reverse()) {
          add("点球第" + kick.round + "轮 · " + t.teams[kick.side].name + " " + kick.text);
        }
      };
      // 结算和回放共享只读摘要。切到下一场时才释放本场的本地游标。
      if (live.phase === "settled") {
        const result = t.ftState.settlement;
        const ticket = ticketSummary(t);
        add(s.liveMatch ? "下一场" : "返回工作台", () => {
          review = null;
        });
        add("重播本场", () => {
          review = { timeline: t, minute: 0, phase: "first_half", speed: 1, stopAtHalf: false, paused: false };
        });
        add(localComment(t, m, stats));
        add("门票确认 · FFP " + ticket.income);
        if (ticket.detail) add(ticket.detail);
        if (result) {
          add("球迷支持度 " + t.teams[t.managed].support + " → " + result.support);
          add("已写入长期记忆 · 中场" + result.decision);
        }
        for (const note of t.ftState.highlights) add(note);
        addKicks();
        addStats();
        if (t.ftState.players) {
          t.teams.forEach((team, side) => {
            add(team.name + " · 球员评分");
            for (const line of broadcastPlayerLines(t, side)) add(line);
          });
        }
        return list;
      }
      // 画布占用整行，触摸仍按原生页的行号定位。中场优先展示四个按钮。
      if (canPaintPitch && !reducePitchMotion && live.phase !== "halftime") {
        for (let i = 0; i < pitchRows; i++) add("");
      }
      if (live.phase === "idle") {
        add("实时观赛", () => {
          stepBroadcast(s, t.seed, 0);
          live.paused = false;
        });
        add("快速跳过", () => closeBroadcast(s, t.seed, true));
        add("跳过本赛段", () => closeBroadcast(s, t.seed, true, true));
      } else if (live.phase === "halftime") {
        add("中场包厢 · " + (stats.warnings.join("、") || "暂无体能预警"));
        if (usableCash(s) >= 1)
          add("承诺赢球奖 €1M", () => chooseInterval(s, t.seed, "bonus"));
        else add("赢球奖 · 可用现金不足 €1M");
        add("提醒保护球员 · " + t.willingness.label, () => chooseInterval(s, t.seed, "protect"));
        add("公关吹风", () => chooseInterval(s, t.seed, "pr"));
        add("信任主帅", () => chooseInterval(s, t.seed, "quiet"));
        add("直达终场", () => finishWatchedMatch(live, true));
      } else {
        add(live.paused ? "继续观赛" : "暂停观赛", () => {
          live.paused = !live.paused;
        });
        add("倍速 · " + pitchSpeed(live) + "×", () => {
          live.speed = live.speed === 1 ? 2 : live.speed === 2 ? 4 : 1;
          if (!replay) s.matchDay.speed = live.speed;
        });
        // 观看选项共用一行，避免把窄屏的暂停和直达终场按钮挤出首屏。
        const controls: Item[] = [];
        if (t.steps?.length) {
          const density = live.density ?? "full";
          controls.push({
            label: pitchModeLabel(live) + " ↻",
            run() {
              live.density = nextDensity[density];
            },
          });
        }
        controls.push({
          label: "慢放 " + (live.slow ? "开" : "关"),
          run() {
            live.slow = !live.slow;
          },
        });
        if (canPaintPitch && !reducePitchMotion && t.steps?.length) {
          controls.push({
            label: "轨迹 " + (live.analysis ? "开" : "关"),
            run() {
              live.analysis = !live.analysis;
            },
          });
        }
        list.push({ label: "演播", controls });
        add("直达终场", () => {
          if (!replay) return finishWatchedMatch(live, true);
          // 可见时间轴在加时前隐藏真实终场分钟，直接跳转应使用完整的比赛记录。
          live.minute = live.timeline.end;
          live.phase = "settled";
          live.paused = true;
        });
      }
      if (replay) {
        add("退出回放", () => {
          review = null;
        });
      } else if (!t.htChoice && live.phase !== "halftime") {
        add("中场暂停 · " + (live.stopAtHalf ? "开" : "关"), () => {
          s.matchDay.stopAtHalf = live.stopAtHalf = !live.stopAtHalf;
        });
      }
      add(localComment(t, m, stats, step));
      if (canPaintPitch && live.phase !== "halftime") {
        add("减少动态效果 · " + (reducePitchMotion ? "开" : "关"), () => {
          reducePitchMotion = !reducePitchMotion;
          // 文本计时器和动画帧使用不同的时间原点，切换时保留比赛游标。
          frameTime = undefined;
          offset = 0;
        });
      }
      addStats();
      addKicks();
      for (const event of t.events.filter(e => e.minute <= m).reverse()) {
        add(minuteLabel(event.minute, event.added, t.extra) + " " + event.text);
      }
      return list;
    }
    const vip = pendingVip(s);
    if (vip) {
      add("VIP 包厢 · " + vip.stageLabel);
      add("跳过演出", finishVip);
      for (const moment of vip.moments.slice(0, 1 + Math.floor(vipTime / 1000)))
        add(moment);
      if (vipTime >= 3000) add("老板 · " + vip.bossLine);
      return list;
    }
    // 两端使用同一份动作和价格。导航按钮仅换页，交易与聘书交由引擎结算。
    const waiting = footballWorld(s).unemployed;
    if (detail.startsWith("office/") || waiting) {
      const page = detail.slice(7) || "jobs";
      if (waiting) {
        go("求职中心", "office/jobs");
        go("联赛与世界", "office/league");
        go("历史馆", "office/history");
        add("保存并返回大厅", () => {
          save();
          open(null);
        });
      } else {
        go("‹ 返回办公桌", "");
        if (page !== "home") go("办公室总览", "office/home");
      }
      for (const item of directorDesk(s, page)) {
        if (item.page) go(item.label, "office/" + item.page);
        else add(item.label, item.run);
      }
      return list;
    }
    if (detail === "媒体") {
      go("‹ 返回", "");
      go("名记快讯", "快讯");
      go("球迷论坛 · " + fanMoodMeta(s).label, "论坛");
      go("内部密件", "密件");
      add("媒体操作 · 每项 1 AP + €3M");
      add("吹捧待售球员", () => apMediaOp(s, "hype_sale"));
      add("压低买方报价", () => apMediaOp(s, "pressure_buy"));
      if (s.coach) add("放风打压主帅", () => apMediaOp(s, "hit_coach"));
      return list;
    }
    if (["密件", "快讯", "论坛"].includes(detail)) {
      go("‹ 返回媒体与论坛", "媒体");
      if (detail === "论坛") {
        add(fanMoodMeta(s).tip);
        for (const post of s.fanFeed)
          add(post.tag + " · " + post.handle + " " + post.text);
      } else {
        for (const news of s.news.slice().reverse()) {
          const personal = news.kind === "board" || news.tag === "内部密件";
          if (personal === (detail === "密件"))
            add("T" + news.round + " " + news.title + " · " + news.text);
        }
      }
      return list;
    }
    if (detail === "财报") {
      go("‹ 返回治理", "");
      add("现金 €" + s.cash + "M · 可用 €" + usableCash(s) + "M");
      add("FFP 余量 €" + s.ffpMargin + "M");
      if (s.director.ban) add("禁注册窗口 · " + s.director.ban);
      if (s.director.cap) add("净投入限制 · " + s.director.cap);
      add("周薪 €" + totalWage(s) + "K / €" + s.wageCap + "K");
      for (const due of s.payables)
        add(
          "第 " +
            due.dueSeason +
            " 季应付 · " +
            due.label +
            " €" +
            due.amount +
            "M",
        );
      for (const entry of s.ledger.slice().reverse())
        add(
          "T" +
            entry.round +
            " · " +
            entry.label +
            " " +
            (entry.amount >= 0 ? "+" : "") +
            "€" +
            entry.amount +
            "M",
        );
      return list;
    }
    if (detail === "制服组") {
      go("‹ 返回治理", "");
      for (const key of STAFF_KEYS) {
        const person = s.staff[key];
        add(
          STAFF_META[key].label +
            " · " +
            person.name +
            " " +
            person.level +
            " 星 · " +
            loyaltyImpression(s, key),
        );
        if (person.level < 3)
          add(
            "升级" +
              STAFF_META[key].label +
              " · €" +
              STAFF_UPGRADE_COST[person.level + 1] +
              "M",
            () => upgradeStaff(s, key),
          );
        for (const candidate of s.staffMarket.filter((x) => x.role === key)) {
          add(
            "聘用 " +
              candidate.name +
              " · " +
              candidate.level +
              " 星 · €" +
              candidate.signing_fee_m +
              "M",
            () => hireStaffCandidate(s, candidate.id),
          );
        }
      }
      return list;
    }
    if (detail === "主帅") {
      go("‹ 返回治理", "");
      if (s.coach) {
        const preview = coachLineupPreview(s);
        add(`${s.coach.name} · ${s.coach.tactic} · ${preview.code}`);
        add(preview.label);
        add("与主帅续约", () => extendCoach(s));
        add("公开力保主帅", () => backCoach(s));
        for (const [key, label] of Object.entries({
          media: "向媒体喂料 €5M",
          report: "提交制衡报告",
          bet: "签嫡系对赌 €12M",
        })) {
          if (counterAvailability(s, key).ok)
            add(label, () => doCounter(s, key));
        }
        add("解雇主帅 · €" + (s.coach.release_clause_m || 0) + "M", () =>
          fireCoach(s),
        );
      }
      for (const c of coachMarket(s).slice(0, 3)) {
        const preview = coachLineupPreview(s, c);
        add(
          c.name +
            " · " +
            tacticalFamily(c.tactic) +
            " · " +
            preview.code +
            " · 权力倾向 " +
            (c.initial_power >= 55
              ? "强"
              : c.initial_power >= 35
                ? "中"
                : "弱"),
        );
        add(preview.label);
        if (!s.coach)
          add("立即签约 €" + c.asking_wage_m_year + "M", () =>
            hireCoach(s, c.coach_id),
          );
        else {
          if (
            s.round === 2 &&
            !s.director.tour &&
            s.director.hired !== s.season
          ) {
            const price = round1(
              c.asking_wage_m_year + (s.coach.release_clause_m || 0),
            );
            add("改聘 · €" + price + "M", () =>
              appointPreseasonCoach(s, c.coach_id),
            );
          }
          if (!s.director.backup)
            add("接触备胎 · 1 AP", () => contactBackup(s, c.coach_id));
        }
      }
      return list;
    }
    if (detail === "青训") {
      go("‹ 返回阵容", "");
      add(
        "设施 " +
          s.world.level +
          " 级 · 青年队 " +
          s.world.youth.length +
          " 人",
      );
      if (s.world.level < 5)
        add("升级青训设施", () => academyAction(s, "upgrade", 0));
      academyList(s).forEach((p, i) => {
        add(p.name + " · " + p.age + "岁 " + p.position);
        add("签约青年队", () => academyAction(s, "keep", i));
        add("提拔一队", () => academyAction(s, "first", i));
        add("放弃候选", () => academyAction(s, "drop", i));
      });
      s.world.youth.forEach((p, i) => {
        add(
          p.name + " · " + p.age + "岁 " + p.position + " · " + scoutReport(p),
        );
        if (p.loan) add("召回青年球员", () => academyAction(s, "recall", i));
        else {
          add(p.focus ? "停止重点培养" : "重点培养", () =>
            academyAction(s, "focus", i),
          );
          add("外租培养", () => academyAction(s, "loan", i));
          add("提拔至一线队", () => academyAction(s, "promote", i));
        }
      });
      return list;
    }
    if (detail === "引援") {
      go("‹ 返回", "");
      // 终审后只读年度归档，留住季内已出售或外租的引援记录。
      const reviews = s.audit
        ? s.career.director.history.at(-1)?.reviews || []
        : annualSigningReviews(s);
      if (!reviews.length) add("本季暂无签约");
      for (const p of reviews) {
        add(p.name + " · " + p.label);
        add("净收益 €" + p.profit + "M · 周薪 €" + p.wage + "K");
        add("出场 " + p.games + " · 进球 " + p.goals + " · 助攻 " + p.assists);
      }
      return list;
    }
    if (detail === "成就") {
      go("‹ 返回", "");
      const badges = directorBadges(s);
      const unlocked = badges.filter(([name]) =>
        s.career.achievements.includes(name),
      );
      add("成就墙 · " + unlocked.length + " / " + badges.length);
      for (const [name, condition] of badges) {
        const state = s.career.achievements.includes(name)
          ? "已解锁"
          : "待达成";
        add(state + " · " + name + " · " + condition);
      }
      return list;
    }
    if (detail === "履历") {
      go("‹ 返回", "");
      add(
        "总监声望 " +
          s.career.reputation +
          " · 持有 " +
          s.career.director.points +
          " 专精点",
      );
      for (const [key, label] of Object.entries(specialties))
        add(label + " · " + (s.career.director.skills[key] || 0));
      for (const h of s.career.director.history.slice().reverse()) {
        add(
          h.club + " · 第 " + h.season + " 季 · 联赛第 " + h.finalRank + " 名",
        );
        add(
          "转会净收益 €" +
            h.netSpend +
            "M" +
            (h.cup ? " · " + h.cup + "冠军" : ""),
        );
        if (h.best) add("最佳引援 " + h.best.name + " €" + h.best.profit + "M");
        if (h.worst)
          add("最差引援 " + h.worst.name + " €" + h.worst.profit + "M");
      }
      return list;
    }
    if (detail === "头版") {
      go("‹ 返回", "");
      const paper = buildPosterLines(s);
      add(paper.masthead);
      add(paper.issue);
      add(paper.headline);
      add(paper.subline);
      for (const metric of paper.metrics) add(metric);
      add(paper.quoteTitle);
      add(paper.quote);
      add(paper.fanTitle + " · " + paper.fanText);
      add("导出并分享年度头版", share);
      return list;
    }

    // 只展示实际记录。旧档缺少阵容时保留原比分，不用当前阵容补历史。
    if (detail === "战报" || detail === "比赛") {
      const reports =
        s.director.leagueReports?.filter((w) => w.season === s.season) || [];
      if (
        !reports.length &&
        s.lastWindow &&
        (!s.lastWindow.season || s.lastWindow.season === s.season)
      )
        reports.push(s.lastWindow);
      const games = reports.flatMap((w) => w.results);
      const cup = s.cupRun;
      const nodes = [cup, s.domesticCupRun].flatMap((run) => run?.nodes ?? []);
      if (detail === "比赛") {
        go("‹ 返回完整战报", "战报");
        const [kind, index] = selectedId.split("-");
        const match = (kind === "杯" ? nodes : games)[Number(index)];
        add(
          (match.label || "联赛第 " + match.round + " 轮") +
            " · " +
            match.opponent,
        );
        add("比分 " + (match.score || match.gf + "–" + match.ga));
        for (const note of match.incidents ?? []) add("转折 · " + note);
        // 使用原场次冻结的进球事实，不在回看时根据当前队属重新判定。
        for (const text of match.revenge ?? []) add("旧将反戈 · " + text);
        const people = [...s.squad, ...s.loanedPlayers, ...s.world.former];
        const name = (id) =>
          people.find((p) => p.player_id === id)?.name || "已离队球员";
        for (const scorer of match.scorers || []) {
          add(
            "进球 " +
              name(scorer.goal) +
              (scorer.assist ? " · 助攻 " + name(scorer.assist) : ""),
          );
        }
        if (match.lineup?.length)
          add("出场名单 · " + match.lineup.map(name).join("、"));
        return list;
      }
      go("‹ 返回", "");
      go("联赛积分榜", "积分");
      go("战力与赛程负荷", "战力");
      const next = nextLeagueOpponent(s);
      if (next?.id) add("下轮 " + next.name + " · " + opponentSignals(s, next.id).join(" · "));
      if (s.vipBoxReport?.season === s.season) go("VIP 包厢回看", "包厢");
      for (const run of [cup, s.domesticCupRun].filter(Boolean)) {
        if (run.qualified === false) {
          add(run.name);
          continue;
        }
        const status = run.won ? "夺冠" : run.eliminated ? "出局" : "进行中";
        add(run.name + " · " + status + " · 奖金 €" + run.earnedM + "M");
        for (const n of run.nodes) {
          const venue = n.venue === "neutral" ? "中立场" : n.venue === "home" ? "主" : "客";
          if (n.opponent && n.gf != null)
            go(n.label + " · " + venue + " " + n.opponent + " " + n.score, "比赛", "杯-" + nodes.indexOf(n));
          else add(n.label + (n.status === "bye" ? " · 轮空" : " · 奖金 €" + n.prizeM + "M"));
        }
      }
      if (!reports.length) add("尚无联赛战报");
      for (const w of reports.slice().reverse()) {
        add(
          "第 " +
            w.from +
            "–" +
            w.to +
            " 轮 · " +
            w.w +
            "胜 " +
            w.d +
            "平 " +
            w.l +
            "负 · 第" +
            w.rank +
            "名",
        );
        add(
          "疲劳 −" +
            w.fatiguePenalty +
            " · 错位 " +
            (w.positionLoss || 0) +
            " · 备战 " +
            (w.prep || 0),
        );
        for (const r of w.results) {
          go(
            "联赛 R" +
              r.round +
              " " +
              (r.home ? "主" : "客") +
              " · " +
              r.opponent +
              " " +
              r.gf +
              "–" +
              r.ga,
            "比赛",
            "联-" + games.indexOf(r),
          );
        }
      }
      return list;
    }
    if (detail === "体检") {
      const diagnostic = directorDiagnostics(s);
      const actions = {
        market: "补人", coach: "换帅", medical: "升级医疗",
        renew: "续约", talk: "安抚", finance: "查财报",
      };
      go("‹ 返回战力与赛程负荷", "战力");
      add("当前拉分短板 Top 3 · 风险 0–100，不计入战力");
      for (const item of diagnostic.top) {
        add(item.title + " · 风险 " + item.risk);
        if (canSwitch(s)) add("去" + actions[item.action], () => openDiagnosticAction(item));
      }
      add(`当前战力 ${diagnostic.power} · 联赛中立场，无指定对手`);
      for (const line of diagnostic.composition) add(line);
      for (const label of diagnostic.labels) add(label);
      for (const item of diagnostic.dimensions) {
        add(item.title + " · 风险 " + item.risk);
        for (const line of item.lines) add(line);
      }
      return list;
    }
    if (detail === "战力") {
      go("‹ 返回完整战报", "战报");
      go("争冠竞争力体检 · 战力构成与短板", "体检");
      const power = powerBreakdown(s);
      add("当前战力 " + power.power);
      add("基准 " + round1(power.basePower) + " · 状态 " + round1(power.softRate * 100) + "%");
      if (power.nearLimit) add("状态已近上限 · 请补强阵容");
      const report = rotationReport(s);
      add("厚度" + report.grade + " · " + report.depth + " 人具备即战力");
      add(report.style + " · 执行意愿" + report.willingness);
      add("管理目标 · " + report.priority);
      for (const value of report.options) {
        if (value !== report.priority && s.coach && !s.audit)
          add("指示 · " + value, () => setSportingPriority(s, value));
      }
      for (const p of report.warnings)
        add(p.name + " · " + p.reason + " · 体能 " + p.fitness + " / 锐度 " + p.sharpness);
      add("首发基础 " + power.base + " · 替补加成 " + power.benchBonus);
      const totals = lineupSeasonTotals(s);
      add(`本季首发 ${totals.lineups} 套组合 · 用过 ${totals.formations} 种阵型`);
      add(`主帅能力 ${power.coachAbility} · 更衣室 ${power.locker}`);
      if (s.lastWindow) add("上赛段疲劳 −" + s.lastWindow.fatiguePenalty);
      return list;
    }
    if (detail === "包厢") {
      go("‹ 返回完整战报", "战报");
      const report = s.vipBoxReport;
      add(report.stageLabel + " · " + report.matchLabel);
      for (const moment of report.moments) add(moment);
      add("老板 · " + report.bossLine);
      return list;
    }
    if (detail === "积分") {
      go("‹ 返回完整战报", "战报");
      add(
        s.league +
          " · 已赛 " +
          s.table.player.p +
          " / " +
          s.schedule.length +
          " 轮",
      );
      standings(s).forEach((team, i) =>
        add(
          i +
            1 +
            " " +
            team.name +
            " " +
            team.pts +
            "分 · " +
            team.w +
            "胜" +
            team.d +
            "平" +
            team.l +
            "负",
        ),
      );
      return list;
    }
    if (detail === "升降级") {
      // 反复查看附加赛只读取已结算的三场对阵，不重算胜负。
      const movement = s.audit.promotion;
      go("‹ 返回赛季审计", "");
      add(s.clubName + " · " + movement.summary);
      add(
        (isEnglishLeague(s.league) ? "升入英超 · " : "升级 · ") +
          movement.upNames,
      );
      add(
        (isEnglishLeague(s.league) ? "降入英冠 · " : "降级 · ") +
          movement.downNames,
      );
      for (const match of movement.playoffs) add(match);
      return list;
    }
    if (s.audit || s.gameOver) {
      if (!s.scenario) go("总监办公室", "office/home");
      add(s.gameOver?.title || "赛季审计 · 第 " + s.rank + " 名");
      go("完整战报与积分榜", "战报");
      if (s.audit?.promotion) {
        go("升降级与附加赛 · " + s.audit.promotion.summary, "升降级");
      }
      go("成就墙", "成就");
      go("总监履历", "履历");
      go("本季引援评价", "引援");
      go("预览年度头版", "头版");
      add("导出并分享年度头版", share);
      if (s.audit) {
        add(
          "评级 " +
            s.audit.grade +
            " · 信任 " +
            s.audit.newTrust +
            " · 下季预算 €" +
            s.audit.budgetNext +
            "M",
        );
        add(s.audit.boardComment);
        const summary = seasonPowerSummary(s);
        if (summary) add(summary);
        careerGoals();
      }
      if (s.scenarioResult)
        add(s.scenarioResult.title + " · " + s.scenarioResult.summary);
      if (!s.gameOver && !s.scenarioResult) {
        if (
          s.career.director.points > 0 &&
          s.career.director.chosen !== s.career.seasons
        ) {
          for (const [key, name] of Object.entries(specialties))
            add("专精 · " + name, () => chooseSpecialty(s, key));
        }
        add("留任 · 进入新赛季", () => nextSeason(s));
        for (const offer of s.audit.eliteOffers || [])
          add(
            "跳槽 · " +
              offer.name +
              " · €" +
              offer.budget +
              "M / FFP €" +
              offer.ffp +
              "M · " +
              offer.ownerStyle +
              " · " +
              offer.goal,
            () => acceptEliteOffer(s, offer.clubId),
          );
      }
    } else if (s.negotiation) {
      const n = s.negotiation;
      const preview = negotiationView(s);
      const timed = s.deadlineBoard?.round === s.round && n.mode === "buy";
      if (timed) {
        const board = s.deadlineBoard;
        add(board.paused ? "继续计时" : "暂停截止日", () => {
          board.paused = !board.paused;
        });
        if (board.paused) return list;
        add("截止日 · 修改条款或报价扣半小时，体检扣一小时");
      }
      // 互换、分期与附加条款只调用共用引擎；微信不另扣时间或重算金额。
      if (detail === "互换" && n.field === "club") {
        go("‹ 返回报价", "目标", n.targetId);
        for (const p of swapCandidates(s)) {
          add("互换 · " + p.name + " €" + p.market_value_m + "M", () => {
            navigate("目标", n.targetId);
            return setNegotiationField(s, "swapPlayerId", p.player_id);
          });
        }
        return list;
      }
      add(n.lastQuote);
      if ("competition" in preview && preview.competition)
        add("竞争报价 · " + preview.competition);
      if ("pressure" in preview && preview.pressure)
        add("跟进经纪人施压 · 原报价 €" + preview.pressure.fee + "M", () =>
          followBidPressure(s, n.targetId),
        );
      if ("wageProjection" in preview && n.field === "contract") {
        const wp = preview.wageProjection;
        if (preview.wageMatch) add(preview.wageMatch);
        add("签约后周薪 €" + wp.total + "K / €" + wp.cap + "K · " + wp.label);
      }
      if (n.mode === "buy") add(registrationPreview(s, n));
      if (n.field === "club" && n.clubCounter) {
        add("对方还价 · " + n.clubCounter.summary);
        add("采纳对方还价", () => acceptCounterOffer(s));
      }
      if (n.field === "contract" && n.contractCounter) {
        add("经纪人还价 · " + n.contractCounter.summary);
        add("采纳经纪人还价", () => acceptCounterOffer(s));
      }
      if (n.field === "last_call" && n.lastCall) {
        const lc = n.lastCall;
        add(
          "竞争对手 · " +
            lc.rivalName +
            " €" +
            lc.rivalFee +
            "M / €" +
            lc.rivalWage +
            "K",
        );
        add("提薪反截胡 · 周薪 €" + lc.neededWage + "K", () =>
          resolveLastCall(s, "match"),
        );
        add("坚持原报价", () => resolveLastCall(s, "hold"));
        add("冷静放弃", () => resolveLastCall(s, "walk"));
      }
      if (n.field === "club" || n.field === "contract") {
        const club = n.field === "club",
          key = club ? "fixedFee" : "wage";
        add((club ? "转会费 €" : "周薪 €") + n[key] + (club ? "M" : "K"));
        if (!club) {
          add(wageBreakdown(s, n).text);
          const mood = negotiationMood(s);
          if (mood) add(mood.label + " · " + mood.hint);
        }
        for (const factor of [0.9, 1.1])
          add(factor > 1 ? "加价 10%" : "降价 10%", () =>
            setNegotiationField(s, key, round1(n[key] * factor)),
          );
        if ("totalCash" in preview)
          add(
            "本次现金支出 €" +
              preview.totalCash +
              "M · 余额 €" +
              preview.usable +
              "M",
          );
        add("提交报价", () =>
          club ? submitClubOffer(s) : submitContractOffer(s),
        );
        const change = (key, value) => setNegotiationField(s, key, value);
        const clause = (key, label) =>
          add((n[key] ? "取消" : "加入") + label, () =>
            transferClauses(s, key),
          );
        if (club) {
          add(
            "付款 · " +
              (n.installmentYears ? n.installmentYears + " 年分期" : "全额"),
            () =>
              setNegotiationField(
                s,
                "installmentYears",
                n.installmentYears === 2 ? 3 : n.installmentYears === 3 ? 0 : 2,
                true,
              ),
          );
          if ("downPayment" in preview)
            add(
              "总价 €" +
                n.fixedFee +
                "M（全款 €" +
                preview.fullCashPrice +
                "M / 2年 €" +
                preview.twoYearPrice +
                "M / 3年 €" +
                preview.threeYearPrice +
                "M）· 首付 €" +
                preview.downPayment +
                "M",
            );
          add("二转分成 " + n.sellOn + "%", () =>
            change("sellOn", (n.sellOn + 5) % 35),
          );
          add("前四奖金 €" + n.bonusAmount + "M", () =>
            change("bonusAmount", (n.bonusAmount + 1) % 16),
          );
          clause("games", "出场 25 场 +€4M");
          clause("title", "夺冠 +€6M");
          if (n.swapPlayerId)
            add("取消互换 · " + findPlayer(s, n.swapPlayerId).name, () =>
              change("swapPlayerId", ""),
            );
          else go("选择互换球员", "互换");
        } else {
          add("年限 · " + n.years + " 年", () =>
            change("years", (n.years % 5) + 1),
          );
          add("角色 · " + n.role, () =>
            change("role", ROLES[(ROLES.indexOf(n.role) + 1) % ROLES.length]),
          );
          add("佣金 €" + n.commission + "M", () =>
            change("commission", (n.commission + 0.5) % 8.5),
          );
          add((n.releaseClause ? "取消" : "加入") + "解约金", () =>
            change("releaseClause", !n.releaseClause),
          );
          if (n.releaseClause) {
            const tierLabels = {
              standard: "标准 1.25×",
              ucl: "欧冠队 1.35×",
              high: "高额 1.65×",
            };
            const curTier = n.releaseClauseTier || "standard";
            const nextTier =
              curTier === "standard"
                ? "ucl"
                : curTier === "ucl"
                  ? "high"
                  : "standard";
            add("解约金档位 · " + tierLabels[curTier], () =>
              change("releaseClauseTier", nextTier),
            );
          }
          if (n.mode === "buy") {
            clause("extend", "出场 25 场续约一年");
            clause("reduction", "无缘欧冠降薪 20%");
            clause("raise", "签字费 €2M · 解约金提高 50%");
          }
        }
      }
      if (n.field === "medical") {
        add("体检压价", () => acceptMedicalDiscount(s));
        add("接受风险并签约", () => forceMedical(s));
        add("中止体检并撤回", () => abortMedical(s));
      }
      if (
        n.mode === "buy" &&
        ["club", "medical"].includes(n.field) &&
        canLoanInTarget(getTargetDef(s, n.targetId))
      ) {
        const terms = loanTerms(s);
        const nextTier =
          terms.tier === "standard"
            ? "cap_relief"
            : terms.tier === "cap_relief" && terms.canDevelop
              ? "develop"
              : "standard";
        add("租借档位 · " + terms.tierLabel, () =>
          setNegotiationField(s, "loanTier", nextTier),
        );
        add(
          "租借费 €" +
            terms.fee +
            "M · 买断 €" +
            terms.price +
            "M · 周薪 €" +
            terms.wage +
            "K",
        );
        const { block, detail, change: increase } = terms.wages;
        add("全队周薪增加 €" + increase + "K");
        if (block || detail) add(block || detail);
        if (!block) {
          for (const [key, label] of Object.entries(incomingModes)) {
            if (
              (terms.tier === "develop" ||
                n.willingness?.loanOnly ||
                n.sameWindowLoanOnly) &&
              key !== "simple"
            )
              continue;
            add("租入 · " + label, () => signIncoming(s, key));
          }
        }
      }
      add("挂起谈判（保留进度）", () => suspendNegotiation(s));
      add("结束谈判", () => cancelNegotiation(s));
    } else if (s.listing) {
      if (s.deadlineBoard?.round === s.round) {
        const board = s.deadlineBoard;
        add(board.paused ? "继续计时" : "暂停截止日", () => {
          board.paused = !board.paused;
        });
        if (board.paused) return list;
      }
      const c = s.listing.counter;
      if (c) {
        add("定向还价 · " + c.buyer + " · 耐心 " + c.patience);
        add(c.lastQuote);
        if (c.buyerCounter) {
          add("买方让步 · " + c.buyerCounter.summary);
          add("采纳买方让步方案", () => acceptSellCounter(s));
        }
        add(
          "还价总价 €" +
            c.total +
            "M · 首付 €" +
            c.immediate +
            "M" +
            (c.buyerCash != null ? "（对方现款上限 €" + c.buyerCash + "M）" : ""),
        );
        add("总价 +€2M", () => setSellCounterField(s, "total", c.total + 2));
        add("总价 −€2M", () => setSellCounterField(s, "total", c.total - 2));
        add("首付 +€2M", () =>
          setSellCounterField(s, "immediate", c.immediate + 2),
        );
        add("首付 −€2M", () =>
          setSellCounterField(s, "immediate", c.immediate - 2),
        );
        add("二转分成 " + c.sellOnPct + "%", () =>
          setSellCounterField(s, "sellOnPct", (c.sellOnPct + 5) % 45),
        );
        add(
          "回购价 " + (c.buybackPrice > 0 ? "€" + c.buybackPrice + "M" : "无"),
          () =>
            setSellCounterField(
              s,
              "buybackPrice",
              c.buybackPrice > 0 ? 0 : round1(c.total * 1.6),
            ),
        );
        add("提交还价", () => submitSellCounter(s));
        add("返回报价列表", () => cancelSellCounter(s));
        return list;
      }
      const activeOffers = s.listing.offers.filter(
        (o) => !o.withdrawn && o.id !== "release",
      );
      if (activeOffers.length >= 2 && !s.listing.warTriggered)
        add("发动竞价战（施压对手加价）", () => triggerBiddingWar(s));
      else if (!s.listing.raised) add("向买方抬价", () => raiseListing(s));
      if (s.listing.refusal) {
        if (s.listing.refusal.detail) add(s.listing.refusal.detail);
        for (const key of ["salary", "city", "pressure"])
          add(
            (s.listing.refusal.reason === key ? "✓ 对症 · " : "协商 · ") +
              { salary: "补薪 €3M", city: "忠诚奖 €2M", pressure: "下放施压" }[
                key
              ],
            () => negotiateExit(s, key),
          );
      } else
        for (const o of s.listing.offers) {
          if (o.withdrawn) {
            add(o.buyer + " · 已撤回报价");
            continue;
          }
          add(o.buyer + " · " + o.label + " €" + o.total + "M", () =>
            acceptListing(s, o.id),
          );
          if (o.id !== "release")
            add("定向还价 · " + o.buyer, () => startSellCounter(s, o.id));
          add("拒绝 · " + o.buyer, () => refuseBid(s, o.id));
        }
      add("撤销挂牌", () => cancelListing(s));
    } else if (tab === "办公桌") {
      const ev = s.inboxEvents[0],
        tour = s.director.tour;
      // 中超、英冠等赛段轮次不同，标题随本赛季赛程变化。
      add(s.league + " · " + roundInfoFor(s).title);
      if (!s.scenario) go("总监办公室", "office/home");
      if (!s.coach) add("任命临时主帅", () => hireInterim(s));
      if (s.round === 1 && !s.sponsor) sponsors();
      if (s.round === 2 && !tour) {
        go("主帅与战术适配", "主帅");
        tours.forEach((t, i) => {
          const { income, star } = tourPrice(s, i);
          add(
            t.name +
              " €" +
              income +
              "M · 备战 " +
              t.prep +
              " · 体能 " +
              t.fitness +
              "%",
            () => selectTour(s, i),
          );
          if (star) add(star + " 带动球衣销量");
        });
      }
      if (s.round === 2 && tour && !tour.done) {
        const [title, ...choices] = tourStories[tour.story];
        add(title);
        choices.forEach((label, i) => add(label, () => settleTour(s, i === 0)));
      }
      if (ev) {
        add(ev.title + " · " + ev.text);
        ev.options.forEach((o, i) =>
          add(o.label, () => resolveEvent(s, ev.uid, i)),
        );
      }
      const modes = { focus: "焦点战提醒", all: "全部直播", skip: "快速跳过" };
      const mode: ViewingMode = s.director.viewingMode ?? "focus";
      add("推进回合", () => advanceRound(s, mode));
      if (s.round >= 4 && s.round < 11) {
        add("比赛演播 · " + modes[mode], () => {
          s.director.viewingMode = mode === "focus" ? "all" : mode === "all" ? "skip" : "focus";
        });
        add("逐场观赛", () => advanceRound(s, "all"));
        add("快速跳过本赛段", () => advanceRound(s));
      }
      for (const t of s.director.replays ?? []) {
        add("回放 · " + t.label + " " + t.teams[0].name + " " + t.ftState.score.join("–") +
          " " + t.teams[1].name, () => {
          review = { timeline: t, minute: 0, phase: "first_half", speed: 1, stopAtHalf: false, paused: false };
        });
      }
      go("完整战报与积分榜", "战报");
      go("媒体与论坛", "媒体");
      const poach = s.director.poach;
      if (poach) {
        add("挖角邀约 · " + poach.name);
        add("挽留职员 · €3M", () => handlePoach(s, true));
        add("放行 · 赔偿 €" + poach.fee + "M", () => handlePoach(s, false));
      }
      const esp = s.espionage;
      if (esp.caughtRole) {
        add(
          "泄密者 · " +
            STAFF_META[esp.caughtRole].label +
            " " +
            s.staff[esp.caughtRole].name,
        );
        add("公开解雇", () => resolveCaughtMole(s, "fire"));
        add("秘密雪藏 · 留证", () => resolveCaughtMole(s, "sideline"));
        add("反间误导", () => resolveCaughtMole(s, "double_agent"));
        add("收编暗棋 · 获内鬼把柄", () => resolveCaughtMole(s, "asset"));
      } else if (esp.canary) {
        add("已放出诱饵，等待下轮收网");
      } else if (esp.leakActive) {
        add(esp.clueText);
        add("启动钓鱼调查 · 1 AP", () => launchCanaryTrap(s));
      }
      if (s.round === 9) {
        // 旧存档已过揭晓时机，不再补发本季候选名单。
        for (const p of s.director.intake || []) {
          add(
            p.name + " · " + p.position + " " + p.age + "岁 · " + p.intakeType,
          );
          add("提拔到一线队", () => youthChoice(s, p.player_id, "first"));
          add("签约青训", () => youthChoice(s, p.player_id, "keep"));
          add("出售 €" + prospectSaleValue(p) + "M", () =>
            youthChoice(s, p.player_id, "sell"),
          );
        }
      }
      for (const p of s.world.former.filter((p) => p.resale?.offer)) {
        add("第三方报价 · " + p.name + " €" + p.resale.offer + "M");
        add("回购 €" + p.resale.price + "M", () =>
          settleFormer(s, p.player_id, true),
        );
        add("放行并收取 " + Math.round(p.resale.share * 100) + "% 分成", () =>
          settleFormer(s, p.player_id, false),
        );
      }
      for (const news of s.news.slice(-8).reverse())
        add(news.title + " · " + news.text);
    } else if (tab === "球探") {
      const d = s.director;
      if (detail === "委托") {
        go("‹ 球探中心", "");
        // 点按循环调整条件，再按位置发出委托。条件与 H5 共用同一份筛选规则。
        function cycle(key: keyof SeniorQuery, label: string, options: any[]) {
          add(label + " · " + (query[key] ?? "不限"), () => {
            const i = options.indexOf(query[key]);
            query = { ...query, [key]: options[i + 1] };
          });
        }
        cycle("league", "联赛", seniorOptions.league);
        cycle("tactic", "战术", seniorOptions.tactic);
        cycle("minAge", "最小年龄", [18, 22, 26, 30, 32]);
        cycle("maxAge", "最大年龄", [21, 25, 28, 31, 35]);
        cycle("fee", "报价上限 €M", [5, 10, 25, 50, 100]);
        cycle("wage", "周薪上限 €K", [50, 100, 150, 200, 300]);
        add("仅合同年 · " + (query.contractYearOnly ? "是" : "否"), () => {
          query = { ...query, contractYearOnly: !query.contractYearOnly };
        });
        add("下回合最多推荐 3 人 · 1 AP");
        for (const position of seniorOptions.position) {
          add("派遣一线队球探 · " + position, () => {
            const result = seniorSearch(s, { ...query, position });
            if (result.ok) navigate("");
            return result;
          });
        }
      } else if (detail === "自由球员") {
        go("‹ 球探中心", "");
        const frees = availableFreeAgents(s).slice(0, 15);
        if (!frees.length) add("暂无自由球员");
        for (const f of frees) {
          add(
            "免签 · " +
              f.name +
              " " +
              f.position +
              " " +
              f.age +
              "岁 · 能力 " +
              f.ability +
              " · €" +
              marketWage(s, f.desired_wage_k) +
              "K",
            () => startFreeAgentNegotiation(s, f.freeId),
          );
        }
      } else if (detail === "目标") {
        go("‹ 球探中心", "");
        const p = getTargetDef(s, selectedId);
        if (!p || !isTargetAvailable(s, selectedId)) {
          add("该球员已不可谈");
        } else {
          const view = scoutView(s, p);
          const reg = registrationOriginTag(s, p);
          const cmp = compareWithSquad(s, p);
          add(
            p.name +
              " · " +
              p.age +
              "岁 " +
              p.position +
              " · " +
              reg.label +
              (p.contract_years ? " · 剩" + p.contract_years + "年" : ""),
          );
          add("能力 " + view.ability + " · 潜力 " + view.potential);
          if (cmp?.incumbent)
            add(
              "对比同位 · " +
                cmp.incumbent.name +
                "（能力 " +
                cmp.incumbent.ability +
                " · €" +
                cmp.incumbent.wage_k +
                "K）",
            );
          add(
            "报价 €" +
              effectiveAskingFee(s, p) +
              "M · 期薪 €" +
              marketWage(s, p.desired_wage_k) +
              "K",
          );
          add(
            (fitsSystem(p, s.coach?.tactic) ? "适合现体系" : "需磨合") +
              " · " +
              view.note,
          );
          if (!view.known)
            add("实地考察 · 1 AP", () => inspectTarget(s, selectedId));
          const watched = d.watched.includes(selectedId);
          add(watched ? "取消收藏" : "收藏", () => {
            if (watched)
              d.watched = d.watched.filter((id) => id !== selectedId);
            else d.watched.push(selectedId);
          });
          if (s.round === 8 && p.contract_years === 1)
            add("加入 T08 免签暗战", () => approachBosmanFromTarget(s, selectedId));
          if (isWindowOpen(s))
            add("发起谈判", () => startNegotiation(s, selectedId));
          else add("休窗期 · 待开窗");
        }
      } else {
        go("一线队委托 · 在途 " + d.trips.length, "委托");
        go("自由球员市场 · " + availableFreeAgents(s).length + " 人", "自由球员");
        add("情报迷雾 · " + (d.fog ? "开" : "关"), () => {
          d.fog = !d.fog;
        });
        const seen = new Set();
        function target(label, id) {
          const p = getTargetDef(s, id);
          if (p && !seen.has(id)) {
            go(label + " · " + p.name + " " + p.position, "目标", id);
            seen.add(id);
          }
        }
        for (const id of d.watched) target("收藏", id);
        for (const report of d.reports) {
          if (!report.ids.length)
            add("第 " + report.turn + " 轮没有符合条件的球员");
          for (const id of report.ids) target("报告", id);
        }
        for (const r of SCOUT_REGIONS)
          add("青训 · " + r.name, () => apScoutRegion(s, r.id));
        for (const p of availableTargets(s)) target("市场", p.player_id);
      }
    } else if (tab === "窗口") {
      const board = s.deadlineBoard;
      if (detail === "免签" && board?.hoursLeft > 0) {
        const target = s.bosmanTargets.find((t) => t.id === selectedId);
        go("‹ 返回窗口", "");
        add(
          "免签 · " +
            target.name +
            " · " +
            target.position +
            " " +
            target.age +
            " 岁",
        );
        add("签字费 €" + bosmanBid.bonus + "M · 周薪 €" + bosmanBid.wage + "K");
        for (const factor of [0.9, 1.1]) {
          const change = factor > 1 ? "增加 10%" : "减少 10%";
          add("签字费" + change, () => {
            bosmanBid.bonus = round1(bosmanBid.bonus * factor);
          });
          add("周薪" + change, () => {
            bosmanBid.wage = round1(bosmanBid.wage * factor);
          });
        }
        add("角色 · " + bosmanBid.role, () => {
          bosmanBid.role =
            ROLES[(ROLES.indexOf(bosmanBid.role) + 1) % ROLES.length];
        });
        add("确认免签报价 · 1 AP", () => {
          const result = signBosmanTarget(s, target.id, bosmanBid);
          if (result.ok) navigate("");
          return result;
        });
        return list;
      }
      if (board?.round === s.round && board.hoursLeft > 0) {
        add(board.paused ? "继续计时" : "暂停截止日", () => {
          board.paused = !board.paused;
        });
        if (!board.paused) {
          for (const line of board.lines.filter((l) => l.status === "open")) {
            add(line.title + " · " + line.desc);
            if (line.target) add(deadlineSummary(s, line));
            if (line.expiresAt != null)
              add(
                "剩余 " +
                  Math.ceil((board.hoursLeft - line.expiresAt) * 60) +
                  " 分钟",
              );
            add(line.acceptLabel, () => resolveDeadlineLine(s, line.id, true));
            add(line.declineLabel, () =>
              resolveDeadlineLine(s, line.id, false),
            );
            if (line.target) {
              if (!line.checked)
                add("体检 · 1 小时", () => deadlineAction(s, line.id, "check"));
              if (!line.priority)
                add("加价 €2M · 半小时", () =>
                  deadlineAction(s, line.id, "raise"),
                );
              if (!line.buyout && canLoanInTarget(line.target))
                add("改租 · 半小时", () => deadlineAction(s, line.id, "loan"));
            }
          }
        }
      } else
        add(
          board?.round === s.round
            ? "截止日已结束"
            : isWindowOpen(s)
              ? "可在球探中心发起谈判"
              : "休窗期",
        );
      const parkedNegs = allActiveNegotiations(s);
      for (const item of parkedNegs) {
        add(
          "继续谈判 · " + item.name + "（" + item.stageLabel + "）",
          () => resumeNegotiation(s, item.key),
        );
      }
      for (const item of s.director.incomingOffers || []) {
        if (!findPlayer(s, item.playerId)) continue;
        if (
          s.listing &&
          (s.listing.fromIncomingUid === item.uid ||
            (item.type === "transfer" && s.listing.playerId === item.playerId))
        )
          continue;
        add(item.tag + " · " + item.desc);
        add(
          (item.type === "loan" ? "同意租出 · " : "谈判/还价 · ") +
            item.buyer,
          () => openIncomingOffer(s, item.uid),
        );
        add("拒绝报价 · " + item.buyer, () =>
          declineIncomingOffer(s, item.uid),
        );
      }
      for (const fp of (s.world?.former || []).filter(
        (x) => x.resale && x.resale.share > 0 && !x.retired,
      )) {
        const cashout = sellOnCashoutValue(s, fp);
        add(
          "折现二转 · " + fp.name + " +€" + cashout + "M",
          () => cashoutSellOnClause(s, fp.player_id),
        );
      }
      for (const { player, price } of s.director.pendingBuyouts || []) {
        add("待注册 · " + player.name + " · 买断 €" + price + "M");
        add(
          dealRestriction(s, price) || "待窗口开放并满足名额、预算及工资条件",
        );
      }
      if (s.round === 8 && board?.hoursLeft > 0 && !board.paused) {
        for (const target of s.bosmanTargets.filter(
          (t) => !t.signed && !t.lost && !targetReserved(s, t),
        )) {
          add("免签 · " + target.name + " · " + target.position, () => {
            bosmanBid = {
              bonus: target.signingBonusM,
              wage: target.wage_k,
              role: "轮换奇兵",
            };
            navigate("免签", target.id);
          });
        }
      }
      agencies.forEach((name, i) => {
        add(
          "联系 " + name + " · 好感 " + s.career.director.agents[i] + " · 1 AP",
          () => callAgent(s, i),
        );
        add(
          allMarketTargets(s)
            .filter((p) => agencyOf(p) === i)
            .map((p) => p.name)
            .join("、"),
        );
      });
      for (const [club, value] of Object.entries<number>(
        s.director.relations,
      )) {
        add(
          club +
            " · " +
            (value >= 20 ? "卫星队" : value <= -20 ? "世仇" : "往来") +
            " " +
            value,
        );
      }
    } else if (tab === "治理") {
      go("财报与收支明细", "财报");
      go("主帅与战术适配", "主帅");
      go("制服组任免", "制服组");
      go("成就墙", "成就");
      go("总监履历", "履历");
      careerGoals();
      add("董事会 · " + ownerDirective(s));
      add("周薪余额 €" + wageRoom(s) + "K · 可用 €" + usableCash(s) + "M");
      add("述职争取 FFP 支持 · 1 AP", () => apBoardReport(s, "ffp"));
      add("申请追加预算 · 1 AP", () => apBoardReport(s, "budget"));
      if (s.coach) {
        add(
          s.coach.name +
            " · 关系 " +
            s.coach.relation +
            " · 权力 " +
            s.coach.power,
        );
        const challenge = challengeRoute(s);
        if (challenge) add("反制 · " + challenge, () => counterRoute(s));
        add("安抚主帅 · 1 AP", () => apTalkCoach(s, "soothe"));
        add("敲打主帅 · 1 AP", () => apTalkCoach(s, "warn"));
      }
      if (s.rank) add("联赛排名 · 第 " + s.rank + " 名");
      if (canChangeSponsor(s)) sponsors();
      for (const lever of FINANCIAL_LEVERS) {
        if (leverStatus(s, lever.id).used) continue;
        add(lever.costText);
        add(lever.name + " +€" + lever.cash + "M", () =>
          useFinancialLever(s, lever.id),
        );
      }
    } else if (detail === "外租方案") {
      go("‹ 返回球员", "球员", selectedId);
      const offers = getLoanOutOffers(s, selectedId);
      if (!offers.length) add("当前无可用外租方案");
      for (const o of offers) {
        add(o.club + " · " + o.label + "（" + o.desc + "）", () => {
          const res = loanOutPlayer(s, selectedId, o);
          if (res.ok) navigate("");
          return res;
        });
      }
    } else if (detail === "球员") {
      go("‹ 阵容", "");
      const p = findPlayer(s, selectedId);
      if (p) {
        const st = getTransferStatus(s, selectedId);
        add(
          p.name +
            " · " +
            faction(s, p) +
            " · " +
            registrationOriginTag(s, p).label +
            " · " +
            p.contract_years +
            " 年",
        );
        if (p.exitRequest) {
          add("离队申请 · " + p.exitRequest.status);
          if (p.exitRequest.status !== "同意挂牌") {
            add("同意放人", () => resolvePlayerRequest(s, p, "allow"));
            if (!p.exitRequest.promise)
              add("承诺出场和解", () => resolvePlayerRequest(s, p, "talk"));
            if (!p.exitRequest.rejected && !p.exitRequest.promise)
              add("拒绝离队", () => resolvePlayerRequest(s, p, "reject"));
          }
        }
        if (p.payClaim) {
          add("要求加薪 · 参照 " + p.payClaim.name + " €" + p.payClaim.wage + "K");
          add("拒绝加薪", () => denyRaise(s, p));
        }
        if (p.retirement && !p.retirement.asked)
          add("挽留多踢一季", () => postponeRetirement(s, p));
        add("任命队长", () => appointCaptain(s, selectedId));
        add("试探续约 · 1 AP", () => apTalkPlayer(s, selectedId, "probe"));
        add("安抚球员 · 1 AP", () => apTalkPlayer(s, selectedId, "soothe"));
        add("身价 €" + p.market_value_m + "M · 周薪 €" + p.wage_k + "K");
        for (const label of playerHonorEffects(s, p).labels) add(label);
        add(renewalEstimate(s, p));
        if (p.stats?.season === s.season)
          add(
            "出场 " +
              p.stats.games +
              " · 进球 " +
              p.stats.goals +
              " · 助攻 " +
              p.stats.assists,
          );
        const key = worldPersonKey(p);
        for (const event of footballWorld(s).heritage?.revenge ?? []) {
          if (event.key === key)
            add("S" + Math.floor(event.match / 100) + " · " + event.text);
        }
        if (p.incoming?.mode === "option") {
          add(
            (p.incoming.exercise ? "取消" : "确认") +
              "季末买断 €" +
              p.incoming.price +
              "M",
            () => {
              p.incoming.exercise = !p.incoming.exercise;
            },
          );
        }
        if (!p.incoming) {
          const sameWindowNew = isSameWindowTransferred(s, p);
          const order = sameWindowNew
            ? (["normal", "loan", "untouchable"] as const)
            : (["normal", "listed", "loan", "untouchable"] as const);
          const idx = (order as readonly string[]).indexOf(st.status);
          const nextSt = order[(idx + 1) % order.length];
          add("转会状态 · " + TRANSFER_STATUS_META[st.status].label, () =>
            setTransferStatus(s, selectedId, nextSt),
          );
          add("发起续约", () => startRenewal(s, selectedId));
          if (sameWindowNew) {
            add("本窗新援不可二次出售，可先安排外租");
          } else {
            add("挂牌 €" + p.market_value_m + "M", () =>
              startListing(s, selectedId),
            );
            add("补贴 25% 周薪速清", () =>
              startListing(s, selectedId, {
                askingTier: "clearance",
                wageSubsidyPct: 25,
              }),
            );
          }
          if (canLoanOut(s, p).ok) {
            go("选择外租方案（含买断）", "外租方案", selectedId);
          }
          const tq = terminationQuote(s, p);
          if (tq.ok)
            add("协商解约 · 赔付 €" + tq.fee + "M", () =>
              terminatePlayerContract(s, selectedId),
            );
        }
      } else add("球员已离队");
    } else if (detail === "国脚名单") {
      // 读取本届比赛已经结算的结果，翻页和重进都不再抽取涨幅。
      go("返回阵容", "");
      for (const p of s.director.internationals) {
        const status = p.injured ? "受伤" : "归队";
        const price = p.boost ? " · 身价 +" + p.boost + "%" : "";
        add(p.name + " · " + status + price);
      }
    } else {
      go("争冠竞争力体检 · 战力构成与短板", "体检");
      go("青训中心", "青训");
      go("本季引援评价", "引援");
      const roster = s.director.internationals;
      if (roster?.length)
        go("国脚名单 · 第 " + roster[0].season + " 季", "国脚名单");
      for (const p of s.squad) {
        // 外援标记和实际首发限额共用国籍、青训判定。
        const tag = s.league === "中超" && !isCslDomestic(p) ? " · 外援" : "";
        go(
          p.position + " · " + p.name + " " + p.ability + tag,
          "球员",
          p.player_id,
        );
      }
      for (const p of s.loanedPlayers)
        add("召回 · " + p.name, () => recallLoanPlayer(s, p.player_id));
    }
    add("保存并返回大厅", () => {
      save();
      open(null);
    });
    return list;
  }
  // 长文本按实测字宽换行，分页和触摸共用同一份按钮位置。
  const top = Math.max(48, info.statusBarHeight + 16);
  const footer = info.safeArea?.bottom ?? H;
  const startY = top + 68;
  const rows = Math.floor((footer - startY - 100) / 44);
  // 老设备按秒刷新文字，和动画模式共用动作时钟。
  const canPaintPitch = typeof ctx.drawImage === "function" && typeof requestAnimationFrame === "function";
  let reducePitchMotion = false;
  // 微信新端显式申请 2D 离屏画布，旧端沿用第二张 createCanvas，不依赖浏览器对象。
  const offscreen = () => typeof wx.createOffscreenCanvas === "function"
    ? wx.createOffscreenCanvas({ type: "2d", width: 1080, height: 700 })
    : wx.createCanvas();
  const pitchRows = Math.max(2, Math.min(rows - 6, Math.ceil((W - 24) * 700 / 1080 / 44)));
  const pitchWidth = Math.min(W - 24, (pitchRows * 44 - 15) * 1080 / 700);
  let pitchY = startY + 88;
  let review: MatchBroadcast | null = null;
  let surface;
  let paintPitch: ReturnType<typeof pitchRenderer>;
  let activeView: MatchBroadcast;
  let activeTimeline: MatchTimeline;
  let frameTime: number;
  let clockView: MatchBroadcast;
  function drawPitch(view: MatchBroadcast) {
    if (!canPaintPitch || reducePitchMotion || offset !== 0 ||
        view.phase === "halftime" || view.phase === "settled") return;
    // 中场决策只替换时间轴，播放游标仍在 45′，旧画布的同分钟缓存不能复用。
    if (activeView !== view || activeTimeline !== view.timeline) {
      activeView = view;
      activeTimeline = view.timeline;
      surface ??= offscreen();
      paintPitch = pitchRenderer(surface, {
        createCanvas: offscreen,
        pixels: Math.round(pitchWidth * Math.min(2, info.pixelRatio)),
      });
    }
    paintPitchFrame(paintPitch, view);
    const h = pitchWidth * 700 / 1080;
    ctx.drawImage(surface, (W - pitchWidth) / 2, pitchY, pitchWidth, h);
    // 与网页同样等到加时开球才扩展动量刻度。
    const { momentum, extra } = view.timeline;
    const minute = view.minute + Number(!!view.fraction || pitchKickoff(view));
    const span = extra && minute <= extra.regulationEnd ? extra.regulationEnd : momentum.length;
    const unit = pitchWidth / span;
    ctx.fillStyle = "#173731";
    ctx.fillRect((W - pitchWidth) / 2, pitchY + h, pitchWidth, 14);
    for (let i = 0; i < view.minute; i++) {
      ctx.fillStyle = momentum[i] > 0 ? "#94c5a6" : "#df8981";
      ctx.fillRect((W - pitchWidth) / 2 + i * unit, pitchY + h + 7, unit, -momentum[i] * 0.07);
    }
  }
  function finishWatchedMatch(live: MatchBroadcast, skip: boolean) {
    const result = closeBroadcast(s, live.timeline.seed, skip);
    if (result.ok) {
      live.paused = true;
      review = live;
      offset = 0;
    }
    return result;
  }
  // 一帧可经过多个动作或分钟。业务结算与存档只在所有余秒处理完毕后执行一次。
  function advanceWechatMatch(live: MatchBroadcast, now: number) {
    const previous = frameTime ?? now;
    now = Math.max(previous, now);
    const seconds = (now - previous) / 1000;
    frameTime = now;
    const before = activePitchCursor(live)?.signal;
    const timeline = live.timeline;
    const replay = live === review;
    if (advanceBroadcastFrame(s, live, seconds, replay)) {
      if (replay && live.minute === timeline.end) {
        live.paused = true;
        live.phase = "settled";
      } else if (live.phase === "full_time") {
        finishWatchedMatch(live, false);
      }
      const interval = live.phase === "halftime" || timeline !== live.timeline;
      if (interval) {
        offset = 0;
      }
      if (!replay && (interval || live.minute % 5 === 0 || live.phase === "settled")) save();
      draw();
    } else if (activePitchCursor(live)?.signal !== before) {
      draw();
    } else {
      drawPitch(live);
      scheduleFrame(live);
    }
  }
  // 比赛时按帧推进，离开演播页面后不再调度下一帧。
  let frameQueued = false;
  function matchFrameTick(now: number) {
    frameQueued = false;
    const live = review ?? s?.liveMatch;
    if (!visible || !live || live.paused || reducePitchMotion) return;
    advanceWechatMatch(live, now);
  }
  function scheduleFrame(live: MatchBroadcast) {
    // 暂停、切后台和切换场次期间不消耗比赛时间。
    if (clockView !== live || live.paused) frameTime = undefined;
    clockView = live;
    if (live.paused) return;
    if (!canPaintPitch || reducePitchMotion) {
      frameTime ??= Date.now();
    } else if (!frameQueued) {
      frameQueued = true;
      requestAnimationFrame(matchFrameTick);
    }
  }
  const canSwitch = (state = s) =>
    state &&
    !state.liveMatch && !review &&
    !pendingVip(state) &&
    !state.audit &&
    !state.gameOver &&
    !state.listing &&
    !state.negotiation;
  function draw() {
    const page = paint(s, {
      tab,
      detail,
      selectedId,
      message,
      vipTime,
      offset,
    });
    buttons = page.buttons;
    offset = page.offset;
  }
  // 试读从办公桌第一页起步。构造和绘制都只使用传入的生涯与页面参数。
  function paint(
    s,
    {
      tab = "办公桌",
      detail = "",
      selectedId = "",
      message = "",
      vipTime = 0,
      offset = 0,
    } = {},
  ) {
    ctx.fillStyle = "#f5f0e6";
    ctx.fillRect(0, 0, W, H);
    function label(value, x, y, color = "#244b40") {
      ctx.fillStyle = color;
      ctx.fillText(String(value), x, y, W - x - 12);
    }
    ctx.font = "bold 18px sans-serif";
    // 待业时存档仍携带离任快照，抬头只能展示世界时钟和本人声望。
    const waiting = s && footballWorld(s).unemployed;
    label(
      waiting
        ? "待业总监 · S" + worldSeason(s) + " T" + s.round
        : s
          ? s.clubName + " · T" + s.round + "   €" + s.cash + "M"
          : "足球总监  /  生涯",
      16,
      top,
    );
    ctx.font = "14px sans-serif";
    label(
      waiting
        ? "总监声望 " + s.career.reputation + "   " + message
        : s
          ? "信任 " +
            s.trust +
            "   AP " +
            s.ap +
            "   FFP €" +
            s.ffpMargin +
            "M   " +
            message
          : message,
      16,
      top + 26,
    );
    const board = s?.deadlineBoard;
    if (board && board.round === s.round) {
      const mins = Math.ceil(board.hoursLeft * 60);
      const status = mins === 0 ? "已关窗" : board.paused ? "已暂停" : "剩余";
      label(
        "截止日 · " +
          status +
          " " +
          Math.floor(mins / 60) +
          "小时" +
          (mins % 60) +
          "分",
        16,
        top + 50,
      );
    }
    const all: Item[] = [];
    for (const item of entries(s, tab, detail, selectedId, vipTime)) {
      // 可点击项始终保持一整行，避免翻页后的半截按钮触发错误交易。
      if (item.run || item.controls) {
        all.push(item);
        continue;
      }
      let line = "";
      for (const ch of String(item.label)) {
        if (ctx.measureText(line + ch).width > W - 52) {
          all.push({ ...item, label: line });
          line = "";
        }
        line += ch;
      }
      all.push({ ...item, label: line });
    }
    offset = Math.max(
      0,
      Math.min(offset, Math.floor((all.length - 1) / rows) * rows),
    );
    const buttons = all.slice(offset, offset + rows);
    buttons.forEach((item, i) => {
      const y = startY + i * 44;
      if (item.controls) {
        // 绘制与触摸使用相同的列宽，行高仍由原生翻页布局统一管理。
        const width = (W - 24) / item.controls.length;
        item.controls.forEach((control, column) => {
          const x = 12 + column * width;
          ctx.fillStyle = "#285344";
          ctx.fillRect(x, y, width - 3, 39);
          ctx.fillStyle = "white";
          ctx.fillText(control.label, x + 7, y + 25, width - 17);
        });
        return;
      }
      ctx.fillStyle = item.run ? "#285344" : "#e5deca";
      ctx.fillRect(12, y, W - 24, 39);
      label(item.label, 24, y + 25, item.run ? "white" : "#244b40");
    });
    const viewer = review ?? s?.liveMatch;
    if (viewer) {
      // 赛名或队名折行时，按实际预留的首个空行定位，不覆盖比分或播放按钮。
      const start = all.findIndex(item => item.label === "");
      if (start >= 0) pitchY = startY + start * 44;
      drawPitch(viewer);
      scheduleFrame(viewer);
    }
    label("‹ 上页", 20, footer - 73);
    label(
      1 + offset / rows + " / " + Math.ceil(all.length / rows),
      W / 2 - 20,
      footer - 73,
    );
    label("下页 ›", W - 68, footer - 73);
    if (canSwitch(s))
      tabs.forEach((v, i) =>
        label(
          v,
          12 + (i * W) / tabs.length,
          footer - 21,
          v === tab ? "#ab572a" : "#244b40",
        ),
      );
    return { buttons, offset };
  }
  function tick() {
    const now = Date.now();
    if (visible && s) {
      if (!review && pendingVip()) vipTime += now - last;
      if (!s.liveMatch && !review) elapsedDeadline(s, now - last);
    }
    last = now;
  }
  // 后台、暂停和读档间隔不占用截止日预算。过期后立即撤去上一帧的交易按钮。
  function updateClock() {
    if (s?.liveMatch || review) return false;
    const board = s?.deadlineBoard;
    if (
      !visible ||
      !board ||
      board.round !== s.round ||
      board.paused ||
      !board.hoursLeft
    )
      return false;
    const minutes = Math.ceil(board.hoursLeft * 60);
    const openLines = board.lines.filter((l) => l.status === "open");
    tick();
    const expired = openLines.some((l) => l.status === "expired");
    if (Math.ceil(board.hoursLeft * 60) !== minutes || expired) {
      if (!board.hoursLeft || expired) save();
      draw();
    }
    // 过期会导致按钮重新排位，丢弃旧画面上的触摸。
    return !board.hoursLeft || expired;
  }
  setInterval(() => {
    if (!visible) return;
    const viewer = review ?? s?.liveMatch;
    if (viewer) {
      if ((!canPaintPitch || reducePitchMotion) && !viewer.paused) {
        advanceWechatMatch(viewer, Date.now());
      }
      return;
    }
    if (pendingVip()) {
      tick();
      if (vipTime >= 4000) {
        finishVip();
        save();
      }
      draw();
    } else updateClock();
  }, 1000);
  // 只拦截大厅换页后原地连点。不同位置的确认、同页反复调预算仍即时生效。
  let lobbyPageTap: { x: number; y: number; at: number } | null = null;
  wx.onTouchEnd((e) => {
    if (updateClock()) return;
    if (pendingVip()) tick();
    const { clientX: x, clientY: y } = e.changedTouches[0];
    if (x < 0 || x >= W || y < startY || y >= footer) return;
    if (lobbyPageTap) {
      const now = Date.now();
      const distance = Math.hypot(x - lobbyPageTap.x, y - lobbyPageTap.y);
      if (now - lobbyPageTap.at < 400 && distance <= 24) {
        // 以最后一次触摸为准，避免第三次连点触发下层的签约按钮。
        lobbyPageTap.at = now;
        return;
      }
      lobbyPageTap = null;
    }
    if (y >= footer - 50) {
      if (!canSwitch()) return;
      tab = tabs[Math.floor((tabs.length * x) / W)];
      navigate("");
    } else if (y >= footer - 100) {
      if (x < W / 3) offset -= rows;
      else if (x > (2 * W) / 3) offset += rows;
      else return;
    } else {
      if (x < 12 || x > W - 12 || (y - startY) % 44 >= 39) return;
      const row = buttons[Math.floor((y - startY) / 44)];
      const item = row?.controls
        ? row.controls[Math.floor((x - 12) / ((W - 24) / row.controls.length))]
        : row;
      if (!item?.run) return;
      const previousDetail = detail;
      const result = item.run();
      // 读档已单独绘制首屏，不能再走业务操作的自动保存和二次重绘。
      if (result?.restoreSlot) {
        restoreCareer(result.restoreSlot);
        return;
      }
      if (result?.state) open(result.state);
      else if (result?.page) navigate("office/" + result.page);
      if (detail.startsWith("office/") && (s?.negotiation || s?.listing))
        navigate("");
      message = result?.message || "";
      last = Date.now();
      if (!s && detail !== previousDetail) {
        lobbyPageTap = { x, y, at: last };
      }
      offset = !s && !detail ? lobbyOffset : 0;
      // 目标页在首次绘制时生成初评。先完成绘制再写入本次触摸的存档，无需等到切后台。
      draw();
      save();
      return;
    }
    draw();
  });
  wx.onHide(() => {
    tick();
    visible = false;
    frameTime = undefined;
    save();
  });
  wx.onShow(() => {
    last = Date.now();
    visible = true;
    draw();
  });
  draw();
}
bootWechat();
