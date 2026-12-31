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
  const rng = seasonRandom(s, "fixture-" + rd);
  for (const p of league ? currentRoster(s) : s.squad) {
    if (isPlayerOut(s, p)) continue;
    if (p.stats?.season !== s.season)
      p.stats = { season: s.season, games: 0, goals: 0, assists: 0 };
    p.stats.available = (p.stats.available ?? 0) + 1;
    if (p.terms) p.terms.available++;
  }
  const participants = planned ? [...xi, ...substitutes] : xi;
  const outfield = participants.filter(p => p.position !== "门将");
  const shots = outfield.length ? outfield : participants;
  const scorers = [];
  for (const p of [...xi, ...substitutes]) {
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
  for (let i = 0; i < goals && shots.length; i++) {
    // 射手由时间轴指定，旧档和独立统计调用仍可按赛季种子分配。
    const scorer = planned ? participants.find(p => p.player_id === planned[i].goal)
      : shots[Math.floor(rng() * shots.length)];
    scorer.stats.goals++;
    const teammates = shots.filter(p => p !== scorer);
    const passer = planned ? teammates.find(p => p.player_id === planned[i].assist)
      : teammates[Math.floor(rng() * teammates.length)];
    if (passer) passer.stats.assists++;
    scorers.push({ goal: scorer.player_id, assist: passer?.player_id });
  }
  return {
    lineup: xi.map((p) => p.player_id),
    substitutes: substitutes.map((p) => p.player_id),
    scorers,
  };
}
