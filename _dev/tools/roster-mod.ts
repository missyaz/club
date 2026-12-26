// 只允许修改现有球员的比赛参数，整份文件通过后才写入内存。
function applyRosterMod(db, mod) {
  if (!Array.isArray(mod?.players) || !mod.players.length)
    throw Error("MOD 缺少 players 数组");
  const ids = new Set();
  const bounds = {
    ability: 100,
    potential: 100,
    wage_k: 5000,
    market_value_m: 2000,
    contract_years: 10,
  };
  const changes = mod.players.map(
    ({ source_uid, club_id, ...values }, index) => {
      const fail = (reason) => {
        throw Error(
          "MOD 第 " + (index + 1) + " 条 UID " + source_uid + " " + reason,
        );
      };
      if (ids.has(source_uid)) fail("重复来源 ID");
      ids.add(source_uid);
      const club = db.clubs.find((c) => c.club_id === club_id);
      if (!club) fail("不存在俱乐部 " + club_id);
      const player = club.core_squad.find((p) => p.source_uid === source_uid);
      if (!player) fail("球员不属于该俱乐部");
      for (const [key, value] of Object.entries<number>(values)) {
        if (
          !Object.hasOwn(bounds, key) ||
          !Number.isFinite(value) ||
          value <= 0 ||
          value > bounds[key] ||
          (!["wage_k", "market_value_m"].includes(key) &&
            !Number.isInteger(value))
        )
          fail("字段无效 " + key);
      }
      if (
        (values.ability ?? player.ability) >
        (values.potential ?? player.potential)
      )
        fail("能力超过潜力");
      return () => Object.assign(player, values);
    },
  );
  changes.forEach((apply) => apply());
}
module.exports = applyRosterMod;
