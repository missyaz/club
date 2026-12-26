const tours = [
  { name: "本国封闭拉练", fee: 1, prep: 20, fitness: 100, relation: 10 },
  { name: "欧洲热身赛", fee: 4, prep: 10, fitness: 95, relation: 0 },
  { name: "北美商业冠军杯", fee: 10, prep: -5, fitness: 88, relation: -4 },
  { name: "东亚与中东商业行", fee: 18, prep: -18, fitness: 75, relation: -8 },
];
const tourStories = [
  ["金主要求伤愈核心登场", "踢满 60 分钟 · +€3M", "安排休息"],
  ["热身赛 0–4 惨败", "冷处理 · 信任 −2", "结束巡回 · 备战 +8、退还 €1M"],
  ["草皮松动，核心脚踝不适", "坚持踢完", "取消比赛 · 支付 €1M"],
  ["对手的 19 岁边锋表现抢眼", "获取优先报价", "暂不跟进"],
];

function simulatedInternational(p) {
  return p.nation && p.ability >= 75 && p.renown >= 5000;
}
function tourPrice(s, index: number) {
  const star = s.squad.find(
    (p) =>
      simulatedInternational(p) &&
      ((index === 3 && [61, 80].includes(p.nation)) ||
        (index === 2 &&
          ([97, 109, 120].includes(p.nation) ||
            (p.nation >= 187 && p.nation <= 196)))),
  );
  return {
    income: Math.min(28, tours[index].fee * (star ? 2 : 1)),
    star: star?.name,
  };
}
function tourRevenue(s, amount: number, label: string) {
  s.cash = round1(s.cash + amount);
  s.ffpMargin = round1(s.ffpMargin + amount);
  recordLedger(s, label, amount);
}
function selectTour(s, index: number) {
  if (s.round !== 2 || !s.coach || s.director.tour || !tours[index])
    return { ok: false, message: "请在 T2 确定主帅后选择一次巡回" };
  const route = tours[index];
  const { income, star } = tourPrice(s, index);
  const story = Math.floor(seasonRandom(s, "tour")() * tourStories.length);
  s.director.tour = { ...route, story, index, star, done: false };
  if (index !== 2 || s.coach.ability >= 80)
    s.coach.relation = clamp(s.coach.relation + route.relation, 0, 100);
  tourRevenue(s, income, route.name);
  return { ok: true, message: "巡回收入 €" + income + "M" };
}
function settleTour(s, accept: boolean) {
  const tour = s.director.tour;
  if (s.round !== 2 || !tour || tour.done)
    return { ok: false, message: "暂无待决巡回事件" };
  const core = pickBestStar(s);
  if (accept && (tour.story === 0 || tour.story === 2)) {
    if (tour.story === 0) tourRevenue(s, 3, "商业亮相");
    if (core)
      addDelayedFlag(
        s,
        tour.index === 3 ? "tour_burnout" : "injury_bomb",
        3,
        0.7,
        { pid: core.player_id, playerName: core.name, source: "tour" },
      );
  }
  if (tour.story === 1 && accept) s.trust = clamp(s.trust - 2, 0, 100);
  if (!accept && [1, 2].includes(tour.story)) {
    tourRevenue(s, -1, "取消热身赛");
    tour.prep += 8;
  }
  if (tour.story === 3 && accept) {
    const gem = createScoutedWonderkid(s, SCOUT_REGIONS[0].id, true);
    gem.age = 19;
    gem.position = "边锋";
    gem.asking_fee_m = round1(gem.asking_fee_m * 0.75);
    gem.scoutRegion = "巡回优先签约";
  }
  tour.done = true;
  return { ok: true, message: "季前备战完成" };
}
