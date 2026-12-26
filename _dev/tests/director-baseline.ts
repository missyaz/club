// 在 v2 迁移前生成固定的旧档。回归测试只读已保存样例。
const baselineFs = require("node:fs");
const baselineVm = require("node:vm");
const baselineContext = baselineVm.createContext({ console });
const baselineScript = require("node:child_process")
  .execFileSync("git", ["show", "06114c5:index.html"], {
    encoding: "utf8",
    maxBuffer: 16000000,
  })
  .match(/<script>([\s\S]*?)<\/script>/)[1];
if (baselineScript.includes("function ensureDirector("))
  throw Error("请指定迁移前的旧版本");
baselineVm.runInContext(baselineScript, baselineContext);
const originalEngine = baselineContext.FD_ENGINE;
let baselineSeed = 20261225;
originalEngine.setRng(() => {
  baselineSeed = (1664525 * baselineSeed + 1013904223) >>> 0;
  return baselineSeed / 4294967296;
});
const legacyGame = originalEngine.newGame("eng_man_red");
legacyGame.career.clubs.push("旧东家");
legacyGame.eventCooldowns.injury = 1;
legacyGame.payables = [
  {
    kind: "installment",
    amount: 5,
    ffpAmount: 0,
    dueSeason: 2,
    label: "旧分期",
  },
];
originalEngine.addDelayedFlag(legacyGame, "injury_bomb", 2, 1, {
  pid: legacyGame.squad[0].player_id,
});
baselineFs.writeFileSync(
  "_dev/tests/director-legacy.json",
  JSON.stringify(legacyGame),
);
