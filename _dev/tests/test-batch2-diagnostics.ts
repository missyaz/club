const assert = require("node:assert/strict");

// 共用主测试的 VM 和初始队伍。所有变更都限定在本测试副本内。
function checkDiagnostics(E, initial) {
  const s = structuredClone(initial);
  const inspect = () => E.directorDiagnostics(s);
  const risk = (report, id: string) => report.dimensions.find(item => item.id === id).risk;
  const before = inspect();
  const actual = E.powerBreakdown(s);
  for (const key of Object.keys(before.factors)) {
    assert.equal(before.factors[key], actual[key], `战力分项 ${key} 必须复用比赛模型`);
  }
  assert.equal(before.power, actual.power);
  assert.equal(new Set(before.dimensions.map(item => item.id)).size, 8);
  assert.equal(before.top.length, 3);
  assert.deepEqual(before.top, before.dimensions.slice().sort((a, b) => b.risk - a.risk).slice(0, 3));
  for (const item of before.dimensions) {
    assert(item.risk >= 0 && item.risk <= 100 && item.action);
    assert(!item.lines.join("").match(/undefined|NaN/));
  }

  // 一次转播权质押带来两次偿还，下一季应付只计第一期。
  assert(E.useFinancialLever(s, "tv_rights").ok);
  const pledged = inspect();
  assert.equal(pledged.leversUsed, before.leversUsed + 1);
  assert.equal(pledged.leverDebt, 32);
  assert.equal(pledged.forecast.nextPayable, before.forecast.nextPayable + 16);
  assert.equal(pledged.power, actual.power);

  // 屏蔽所有互换候选，不能仍把已锁定球员当成流动储备。
  assert(before.swapCount > 0 && before.swapValue > 0);
  for (const p of s.squad) s.saleBlocked[p.player_id] = true;
  const locked = inspect();
  assert.equal(locked.swapCount, 0);
  assert.equal(locked.swapValue, 0);
  assert(risk(locked, "depth") > risk(pledged, "depth"));

  // 伤停、临近续约和锚定效应各自只影响相关诊断。
  const p = s.squad.find(player => !player.incoming);
  p.injuredRounds = 2;
  const injured = inspect();
  assert(risk(injured, "medical") > risk(locked, "medical"));
  s.wageCap = 50000;
  for (const player of s.squad) player.contract_years = 3;
  p.role_promise = "绝对核心";
  const secure = inspect();
  p.contract_years = 1;
  const expiry = inspect();
  assert(risk(expiry, "contract") > risk(secure, "contract"));
  assert.equal(expiry.dimensions.find(item => item.id === "contract").playerId, p.player_id);
  s.director.wageAnchor = { untilSeason: s.season + 2, surchargePct: 15 };
  assert.equal(risk(inspect(), "contract") - risk(expiry, "contract"), 15);

  // 已失效的承诺不能算违约，补强承诺须显示具体战术与位置。
  s.world.promises = [{ status: "兑现" }, { status: "客观失效" }];
  const kept = inspect();
  s.world.promises.push({ status: "违约" });
  assert(risk(inspect(), "locker") > risk(kept, "locker"));
  s.director.tacticalDivergence = 4;
  s.world.promises.push({ status: "进行中", kind: "recruit_fit", condition: "补充高位逼抢中卫" });
  const fit = inspect().dimensions.find(item => item.id === "fit");
  assert(fit.lines.join("").includes("补充高位逼抢中卫"));
  assert(fit.risk > risk(kept, "fit"));

  // 两个不等长赛段必须按比赛场次加权，不能按赛段数平分。
  s.director.leagueReports = [
    { season: s.season - 1, results: [{}], fatiguePenalty: 10, positionLoss: -10, prep: 0 },
    { season: s.season, results: [{}], fatiguePenalty: 2, positionLoss: -2, prep: 0 },
    { season: s.season, results: [{}, {}, {}], fatiguePenalty: 4, positionLoss: 0, prep: 0 },
  ];
  assert.match(inspect().summary, /4 场联赛.*扣 3\.5 分.*扣 0\.5 分/);
}

module.exports = { checkDiagnostics };

if (require.main === module) {
  const fs = require("node:fs");
  const vm = require("node:vm");
  const source = fs.readFileSync("index.html", "utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
  const ctx: any = { console };
  vm.runInNewContext(source, ctx);
  const E = ctx.FD_ENGINE;
  E.setRng(E.NEWGEN.stream("batch2-diagnostics"));
  checkDiagnostics(E, E.newGame("eng_man_red"));
  console.log("Batch 2 体检卡、风险变化与联赛复盘通过");
}
