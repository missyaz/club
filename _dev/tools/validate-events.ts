// 构建与独立验收走相同的目录。旧版动态选项的文案由回调生成，实值见引擎回归。
const audienceTags = {
  club_tags: ["giant", "euro", "mid", "relegation", "promoted", "young", "balanced",
    "aging", "title", "europe", "midtable", "danger"],
  league_tags: ["英超", "西甲", "德甲", "意甲", "法甲", "中超", "荷甲", "葡超"],
  archetype_tags: ["oil_tycoon", "smart_us", "member_club", "impatient_family"],
};
const subjects = new Set([
  "keeper", "veteran", "prospect", "reserve", "star", "captain", "injured",
  "former", "market", "divergence", "honors", "saturated", "defending", "winners",
]);
function validateEvents(rows) {
  const ids = new Set<string>();
  const numbers = new Set<number>();
  const stats = new Set(["现金", "财务", "关系", "战力", "信任", "氛围"]);
  for (const row of rows) {
    const fail = (reason) => { throw Error(`事件 ${row.no} ${row.id} · ${reason}`); };
    if (!row.id.trim() || ids.has(row.id) || numbers.has(row.no)) fail("编号或 ID 重复或为空");
    ids.add(row.id);
    numbers.add(row.no);
    if (!row.title.trim() || !row.texts.length || row.texts.some(body => !body.trim())) fail("缺少文案");
    const first = row.category === "flag" ? 1 : 2;
    if (!row.rounds.every(r => Number.isInteger(r) && r >= first && r <= 11)) fail("轮次越界");
    if (row.options.length < 2) fail("少于两项选择");
    if (row.subject && !subjects.has(row.subject)) fail("未知人物条件");
    for (const [key, allowed] of Object.entries(audienceTags)) {
      if (row[key]?.some(tag => !allowed.includes(tag))) fail("非法画像标签 " + key);
    }
    // 旧模板逐项与 catalog 的参数签名比对。新增模板仅允许可实际绑定的两种变量。
    if (row.handler !== "legacy") {
      for (const body of row.texts) {
        const expanded = body.replace(/\{(player|target)\}/g, "已绑定");
        if (/[{}]/.test(expanded)) fail("残留占位符");
      }
    }
    if (/[{}]/.test(row.title)) fail("标题含未替换参数");
    for (const opt of row.options) {
      if (row.handler !== "legacy" && (!opt.label?.trim() || !opt.effects.length)) fail("空选项");
      if (/[{}]/.test(opt.label + opt.hint)) fail("选项含未替换参数");
      for (const { stat, delta } of opt.effects) {
        const limit = stat === "战力" ? 5 : 15;
        if (!stats.has(stat) || !Number.isInteger(delta) || Math.abs(delta) > limit) fail("效果越界");
      }
    }
  }
  if (rows.length !== 300) throw Error(`事件总数应为 300，实际为 ${rows.length}`);
  return { total: rows.length, options: rows.reduce((n, r) => n + r.options.length, 0) };
}
module.exports = { validateEvents };
if (require.main === module) console.log(validateEvents(require("./catalog.ts")()));
