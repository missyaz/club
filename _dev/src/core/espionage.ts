/* ============================================================
 * 足球总监模拟器 v2.0 · 切片 3：去明牌内鬼潜伏 & 金丝雀钓鱼执法
 * - 隐藏忠诚度不直接暴露数值，UI 仅展示模糊印象
 * - 泄密仅提供 2 选 1 范围线索，消耗 1 AP 放假目标 A/B 下回合收网
 * - 抓获后 3 选 1 处置（开除 / 雪藏 / 反间计），记录「钓鱼大师」成就
 * ============================================================ */
const CANARY_BAITS = [
  "瓦伦西亚边锋卢克",
  "荷甲中卫范德森",
  "葡超后腰佩雷斯",
  "南美前腰奥尔特加",
  "英冠门将卡特",
  "意乙中锋马里奥",
];

function ensureEspionage(s) {
  if (!s || !s.staff) return;
  if (!s.espionage || typeof s.espionage !== "object") {
    s.espionage = {
      season: 0,
      moleRole: null,
      leakTriggeredSeason: 0,
      leakActive: false,
      suspects: [],
      clueText: "",
      canary: null,
      caughtRole: null,
    };
  }
  const esp = s.espionage;
  if (!Array.isArray(esp.suspects)) esp.suspects = [];
  for (const k of STAFF_KEYS) {
    const st = s.staff[k];
    if (!st) continue;
    if (typeof st._loyalty !== "number") {
      const r = NEWGEN.stream(
        `${s.newgenSeed || s.clubId}|loyalty|${k}|${st.name || ""}`,
      );
      st._loyalty = Math.round(32 + r() * 60); // 32–92，非内鬼也可能偏低，避免伪去明牌
    }
  }
  if (esp.season !== s.season) {
    esp.season = s.season;
    // 跨季清理上季未收网的钓鱼诱饵与过期线索，避免卡住新季泄密节奏。
    esp.leakActive = false;
    esp.suspects = [];
    esp.clueText = "";
    esp.canary = null;
    if (esp.caughtRole) return;
    if (!esp.moleRole) {
      const r = seasonRandom(s, "mole-roll");
      if (r() < 0.45) {
        // 低忠诚度权重更高，但并非绝对最低者，保留真实推理空间。
        const weighted = STAFF_KEYS.flatMap((k) => {
          const loy = s.staff[k] ? s.staff[k]._loyalty : 70;
          const tickets = loy < 48 ? 3 : loy < 68 ? 2 : 1;
          return Array(tickets).fill(k);
        });
        esp.moleRole = weighted[Math.floor(r() * weighted.length)] || null;
      }
    }
  }
}

function loyaltyImpression(s, key) {
  const st = s && s.staff && s.staff[key];
  const loy = st && typeof st._loyalty === "number" ? st._loyalty : 75;
  if (loy >= 70) return "稳固";
  if (loy >= 48) return "疏离";
  return "难以捉摸";
}

function onStaffReplacedEspionage(s, roleKey) {
  ensureEspionage(s);
  const st = s.staff[roleKey];
  if (st) {
    const r = NEWGEN.stream(
      `${s.newgenSeed || s.clubId}|loyalty-new|${roleKey}|${st.name}|${s.season}`,
    );
    st._loyalty = Math.round(62 + r() * 30);
  }
  const esp = s.espionage;
  if (esp.reserveMole === roleKey) esp.reserveMole = null;
  if (esp.canary && [esp.canary.roleA, esp.canary.roleB].includes(roleKey))
    esp.canary = null;
  if (esp.moleRole === roleKey) {
    esp.moleRole = esp.reserveMole || null;
    esp.reserveMole = null;
    esp.leakActive = false;
    esp.suspects = [];
    esp.clueText = "";
    esp.canary = null;
    esp.caughtRole = null;
  }
}

function tickEspionageRound(s) {
  ensureEspionage(s);
  const esp = s.espionage;
  if (s.gameOver) return;

  // 1) 金丝雀钓鱼下回合自动收网
  if (esp.canary && absTurn(s) >= esp.canary.resolveTurn) {
    const c = esp.canary;
    esp.canary = null;
    if (esp.moleRole === c.roleA || esp.moleRole === c.roleB) {
      const bait = esp.moleRole === c.roleA ? c.baitA : c.baitB;
      const roleLabel = STAFF_META[esp.moleRole].label;
      esp.caughtRole = esp.moleRole;
      // 收网当轮即使马上处置，也不能再追加轻松日常事件。
      s.director.crisis = absTurn(s);
      esp.leakActive = false;
      recordClubNews(s, "管理",
        "board",
        "钓鱼收网",
        `锁定内鬼！假目标「${bait}」见报`,
        `名记头版爆出了只发给「${roleLabel}」的假引援目标！请到「更多 → 董事会与主帅关系 → 治理与换帅」决定如何处置。`,
        "good",
      );
    } else {
      recordClubNews(s, "管理",
        "board",
        "钓鱼排查",
        "本轮金丝雀排查无果",
        `名记未报道「${c.baitA}」或「${c.baitB}」，${STAFF_META[c.roleA].label} 与 ${STAFF_META[c.roleB].label} 暂时排除嫌疑。`,
        "info",
      );
    }
    return;
  }

  // 2) 未暴露内鬼在 T03–T10 触发 1 次泄密事件（非阻塞新闻 + 模糊 2 选 1 范围线索）
  if (
    esp.moleRole &&
    !esp.caughtRole &&
    !esp.leakActive &&
    !esp.canary &&
    esp.leakTriggeredSeason !== s.season &&
    s.round >= 3 &&
    s.round <= 10
  ) {
    const r = seasonRandom(s, "leak-" + s.round);
    if (r() < 0.28) {
      esp.leakTriggeredSeason = s.season;
      const mole = esp.moleRole;
      const others = STAFF_KEYS.filter((k) => k !== mole);
      const decoy = others[Math.floor(r() * others.length)];
      const suspects = r() < 0.5 ? [mole, decoy] : [decoy, mole];
      esp.leakActive = true;
      esp.suspects = suspects;
      esp.clueText = `内部密件显示泄密范围锁定在「${STAFF_META[suspects[0]].label}」或「${STAFF_META[suspects[1]].label}」环节`;

      let impactText = "";
      if (mole === "chief_scout") {
        if (s.mediaBuffs && s.mediaBuffs.buyDiscount > 0)
          s.mediaBuffs.buyDiscount = 0;
        impactText = "我方引援底价遭竞争对手提前洞悉";
      } else if (mole === "cfo") {
        s.trust = clamp(s.trust - 2, 0, 100);
        s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
        impactText = "薪酬表外泄，老板要求核对账务（信任 −2，氛围 −2）";
      } else if (mole === "medical") {
        s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
        impactText = "球员疲劳与伤病隐私外泄引发焦虑（氛围 −2）";
      } else if (mole === "youth") {
        const lost = academyList(s).find((p) => !p.loan);
        if (lost) {
          const remaining = academyList(s).filter((p) => p !== lost);
          s.youthProspect = remaining.shift() || null;
          s.world.batch = remaining;
          remember(s, "梯队球员接受外部邀约", lost);
        }
        impactText = "青训梯队考察笔记流入外部经纪人手中";
      } else {
        s.lockerRoom = clamp(s.lockerRoom - 2, 0, 100);
        if (s.coach) s.coach.power = clamp(s.coach.power + 2, 0, 100);
        impactText = "更衣室矛盾被捅上热搜（氛围 −2 · 主帅话语权 +2）";
      }
      recordClubNews(s, "管理",
        "board",
        "内部密件",
        "疑似内部泄密！",
        `${impactText}。${esp.clueText}，可消耗 1 AP 发动【金丝雀钓鱼执法】。`,
        "warn",
      );
    }
  }
}

function launchCanaryTrap(s, roleA?, roleB?) {
  ensureEspionage(s);
  const esp = s.espionage;
  if (s.gameOver || s.round >= 11)
    return { ok: false, message: "临近赛季审计，当前阶段无法发动钓鱼执法。" };
  if (esp.caughtRole)
    return { ok: false, message: "已锁定内鬼，请先处置当前嫌疑人。" };
  if (esp.canary)
    return { ok: false, message: "金丝雀诱饵已放出，等待下回合收网。" };
  if (!esp.leakActive)
    return { ok: false, message: "当前暂无泄密线索，无需发动钓鱼执法。" };
  if (s.ap < 1) return { ok: false, message: "本回合 AP 不足（需 1 AP）。" };

  const a = roleA || esp.suspects[0];
  const b = roleB || esp.suspects[1];
  if (!STAFF_META[a] || !STAFF_META[b] || a === b)
    return { ok: false, message: "请选择两名不同的疑似职员。" };

  s.ap -= 1;
  const r = seasonRandom(s, "canary-" + s.round);
  const idxA = Math.floor(r() * CANARY_BAITS.length);
  const idxB =
    (idxA + 1 + Math.floor(r() * (CANARY_BAITS.length - 1))) %
    CANARY_BAITS.length;
  esp.canary = {
    roleA: a,
    roleB: b,
    baitA: CANARY_BAITS[idxA],
    baitB: CANARY_BAITS[idxB],
    resolveTurn: absTurn(s) + 1,
  };
  recordClubNews(s, "管理",
    "board",
    "钓鱼执法",
    "金丝雀假情报已分别投送",
    `向「${STAFF_META[a].label}」释放「${esp.canary.baitA}」，向「${STAFF_META[b].label}」释放「${esp.canary.baitB}」，下回合揭晓谁走漏风声！`,
    "info",
  );
  return {
    ok: true,
    message: `金丝雀诱饵已投送（−1 AP），下回合自动收网！`,
  };
}

function resolveCaughtMole(s, choice) {
  ensureEspionage(s);
  const esp = s.espionage;
  const role = esp.caughtRole;
  if (!role || !s.staff[role])
    return { ok: false, message: "当前无已抓获的内鬼。" };
  const label = STAFF_META[role].label;
  const name = s.staff[role].name;
  let msg = "";

  if (choice === "fire") {
    s.trust = clamp(s.trust + 4, 0, 100);
    s.lockerRoom = clamp(s.lockerRoom + 3, 0, 100);
    if (s.coach) s.coach.power = clamp(s.coach.power - 5, 0, 100);
    s.staff[role] = {
      source_uid: `clean_${s.season}_${role}`,
      name: `代理${label}`,
      level: Math.max(1, s.staff[role].level - 1),
      trait: "临危接任 · 忠诚可靠",
      is_newgen: true,
      _loyalty: 88,
    };
    msg = `公开开除 ${name}（免违约金）！信任 +4 · 氛围 +3 · 主帅话语权 −5。`;
    recordClubNews(s, "管理",
      "board",
      "谍战收网",
      `杀鸡儆猴：开除 ${label} ${name}`,
      msg,
      "good",
    );
  } else if (choice === "sideline") {
    s.trust = clamp(s.trust + 2, 0, 100);
    s.staff[role].level = Math.max(1, s.staff[role].level - 1);
    s.staff[role]._loyalty = 76;
    grantLeverage(s, "dirt_mole_tape", {
      actorId: role,
      summary: `保留了「${label}」${name} 泄密铁证作为暗棋，随时可在权斗或听证会亮牌。`,
    });
    msg = `秘密雪藏 ${name} 并留存泄密铁证！信任 +2，获得【内鬼泄密铁证】筹码。`;
    recordClubNews(s, "管理", "board", "谍战收网", `暗中架空 ${label} ${name}`, msg, "warn");
  } else if (choice === "asset") {
    s.trust = clamp(s.trust + 2, 0, 100);
    s.staff[role]._loyalty = 82;
    grantLeverage(s, "dirt_mole_tape", {
      actorId: role,
      strength: 3,
      summary: `将「${label}」${name} 彻底收编为暗棋，手握核弹级通话与邮件铁证！`,
    });
    msg = `成功拿捏 ${name} 留作暗棋！获得核弹级【内鬼泄密铁证】筹码（信任 +2）。`;
    recordClubNews(s, "管理", "board", "谍战暗棋", `收编内鬼 ${label} ${name} 为暗棋`, msg, "good");
  } else if (choice === "double_agent") {
    s.cash = round1(s.cash + 8);
    s.ffpMargin = round1(s.ffpMargin + 5);
    s.trust = clamp(s.trust + 2, 0, 100);
    s.staff[role]._loyalty = 72;
    recordLedger(s, "反间计假情报套利", 8);
    msg = `将计就计喂假目标成功诱敌！现金 +€8M · FFP +€5M · 信任 +2。`;
    recordClubNews(s, "管理",
      "board",
      "谍战收网",
      `反间计大捷！利用 ${name} 反向误导对手`,
      msg,
      "good",
    );
  } else {
    return { ok: false, message: "无效处置方案。" };
  }

  esp.moleRole = esp.reserveMole || null;
  if (esp.moleRole) esp.leakTriggeredSeason = 0;
  esp.reserveMole = null;
  esp.caughtRole = null;
  esp.leakActive = false;
  esp.suspects = [];
  esp.clueText = "";
  esp.canary = null;

  if (
    s.career &&
    Array.isArray(s.career.achievements) &&
    !s.career.achievements.includes("钓鱼大师")
  ) {
    s.career.achievements.push("钓鱼大师");
    if (Array.isArray(s.career.milestones))
      s.career.milestones.push({
        season: s.season,
        club: s.clubName,
        type: "espionage",
        text: `S${s.season} ${s.clubName} 金丝雀钓鱼抓获内鬼`,
      });
  }
  syncDominion(s);
  checkFailures(s);
  return { ok: true, message: msg };
}
