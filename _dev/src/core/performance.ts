// 归并 FM 原始标签，保留源数据以兼容旧档。
function tacticalFamily(tag: string) {
  if (tag === "快速防反") return "铁桶防反";
  if (tag === "三中卫翼卫" || tag === "边路传中") return "边路冲击";
  return tag;
}

function fitsSystem(p, tactic) {
  const family = tacticalFamily(tactic);
  const specialties = {
    高位逼抢: /跑不死|体能|逼抢/,
    传控渗透: /技术核心|出球|直塞/,
    铁桶防反: /反击|速度/,
    边路冲击: /传中|站桩|头球/,
  };
  if (
    family === "高位逼抢" &&
    p.age >= 32 &&
    p.traits.some((t) => /慢速/.test(t))
  )
    return false;
  return (
    p.tactic_tags.some((t) => tacticalFamily(t) === family) ||
    p.traits.some((t) => specialties[family]?.test(t))
  );
}

// 按每场实际入选阵容计数，进球归属使用独立随机流，不改变比分。
function recordFixture(s, rd: number | string, goals: number, selection?, substitutes = [], planned?) {
  const league = typeof rd === "number";
  const xi = selection?.xi ?? selectBestXI(s, league).xi;
  // 联赛轮次是数字，杯赛使用独立的字符串标识。
  if (typeof rd === "number") recordLeagueStarts(s, xi);
  const comp: DisciplineBucket = league
    ? "league"
    : String(rd).startsWith("national-")
      ? "domestic_cup"
      : (s.cupRun?.kind === "uel" ? "uel" : "ucl");
  for (const p of league ? currentRoster(s) : s.squad) {
    if (isPlayerOut(s, p, comp)) continue;
    if (p.stats?.season !== s.season)
      p.stats = { season: s.season, games: 0, goals: 0, assists: 0 };
    p.stats.available = (p.stats.available ?? 0) + 1;
    if (p.terms) p.terms.available++;
  }
  const participants = [...xi, ...substitutes];
  const scorers = [];
  for (const p of participants) {
    p.stats.games++;
    if (p.stats.games === 25 && p.terms) {
      if (p.terms.extend) {
        p.contract_years++;
        p.terms.extend = false;
      }
      if (p.terms.games) {
        payContractBonus(s, p, 4);
        p.terms.games = false;
      }
    }
  }
  function credit(scorer, passer) {
    scorer.stats.goals++;
    if (passer) passer.stats.assists++;
    scorers.push({ goal: scorer.player_id, assist: passer?.player_id });
  }
  if (planned) {
    // 实况射手可能已在进球后离场，按实际登场名单查找；无助攻不补抽，门将长传也能记助攻。
    const byId = new Map<string, any>(participants.map(p => [p.player_id, p]));
    for (const event of planned) {
      const passer = event.assist && event.assist !== event.goal ? byId.get(event.assist) : undefined;
      credit(byId.get(event.goal), passer);
    }
  } else {
    // 仅旧档和无时间轴的独立统计使用赛季种子分配射手。
    const rng = seasonRandom(s, "fixture-" + rd);
    const outfield = xi.filter(p => p.position !== "门将");
    const shots = outfield.length ? outfield : xi;
    for (let i = 0; i < goals && shots.length; i++) {
      const scorer = shots[Math.floor(rng() * shots.length)];
      const teammates = shots.filter(p => p !== scorer);
      credit(scorer, teammates[Math.floor(rng() * teammates.length)]);
    }
  }
  return {
    lineup: xi.map((p) => p.player_id),
    substitutes: substitutes.map((p) => p.player_id),
    scorers,
  };
}
