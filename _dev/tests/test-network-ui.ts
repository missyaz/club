// 在打包后的 H5 里执行原渲染与操作，不模拟第二套好感、外交或成交算法。
const assert = require("node:assert/strict");
const vm = require("node:vm");
const html = require("node:fs").readFileSync("index.html", "utf8");
const source = html
  .match(/<script>([\s\S]*?)<\/script>/)[1]
  .replace("const Engine = {", "const Engine = { renderNetwork, agencyFee,");
const context = vm.createContext({ console });
vm.runInContext(source, context);
const E = context.FD_ENGINE;
E.setRng(() => 0.35);
const fresh = () => E.newGame("eng_man_red");

function agencyButtons(markup: string) {
  return markup.match(/<button[^>]*data-act="agency"[^>]*>/g) ?? [];
}

// 客户名单与按钮分别成组。联系和重复打开面板都必须读同一份生涯记录。
{
  const s = fresh();
  s.round = 4;
  E.generateDeadlineBoard(s);
  const client = E.availableTargets(s)[0];
  const i = E.agencyOf(client);
  const agency = s.career.director;
  agency.agents[i] = 1;
  s.deadlineBoard.lines = [{ status: "open", target: client, hours: 3 }];
  const initial = E.renderNetwork(s);
  assert.match(initial, /class="card royal-top network-panel"/);
  assert.equal(agencyButtons(initial).length, 3);
  assert.ok(agencyButtons(initial).every((b) => !b.includes("disabled")));
  const cards = initial.match(/<article class="agency-card[^]*?<\/article>/g);
  assert.equal(cards.length, 3);
  for (const [index, card] of cards.entries()) {
    assert.ok(card.includes(E.agencies[index]));
    assert.match(
      card,
      /class="agency-clients"[^]*?<\/div>\s*<div class="agency-action">/,
    );
    assert.ok(agencyButtons(card)[0].includes('data-id="' + index + '"'));
  }
  const payment = { targetId: client.player_id, commission: 4 };
  assert.equal(E.agencyFee(s, payment), 4);
  const ap = s.ap;
  assert.ok(E.callAgent(s, i).ok);
  assert.equal(s.ap, ap - 1);
  assert.equal(agency.agents[i], 2);
  assert.equal(E.agencyFee(s, payment), 3);
  assert.ok(s.director.inspected.includes(client.player_id));
  assert.equal(s.deadlineBoard.lines[0].hours, 1);
  const loaded = E.ensureStateV11(JSON.parse(JSON.stringify(s)));
  const after = E.renderNetwork(loaded);
  assert.match(after, /好感 2 · 特权已解锁/);
  assert.match(after, /佣金 75 折 · 推荐报告 · 截止日 1 小时加急/);
  assert.match(after, /本轮已联系/);
  assert.equal(
    agencyButtons(after).filter((b) => b.includes("disabled")).length,
    3,
  );
  assert.ok(!E.callAgent(loaded, (i + 1) % 3).ok);
  assert.equal(loaded.ap, ap - 1);
  loaded.round++;
  loaded.ap = 0;
  const empty = E.renderNetwork(loaded);
  assert.match(empty, /AP 不足/);
  assert.equal(
    agencyButtons(empty).filter((b) => b.includes("disabled")).length,
    3,
  );

  // 跨年待业后在同轮次上任，已完成的任职赛季数可能没有变化。
  loaded.career.sim.year++;
  loaded.round = 4;
  loaded.ap = 1;
  loaded.deadlineBoard = null;
  assert.ok(E.callAgent(loaded, (i + 1) % 3).ok);
  assert.equal(loaded.ap, 0);
}

// 阈值及左右相邻值。拒谈时隐藏加价效果，防止误导为仍可加钱成交。
{
  const s = fresh();
  s.dynamicTargets.push({
    player_id: "long",
    name: "VeryLong&Unbroken<Academy>PlayerName",
  });
  const scores = [21, 20, 19, 0, -19, -20, -21, -39, -40, -41];
  s.director.relations = Object.fromEntries(scores.map((n) => ["球队" + n, n]));
  const before = JSON.stringify(s);
  const panel = E.renderNetwork(s);
  assert.equal(JSON.stringify(s), before);
  assert.match(
    panel,
    /agency-client">VeryLong&amp;Unbroken&lt;Academy&gt;PlayerName/,
  );
  const cards = panel.match(/<article class="diplomacy-card"[^]*?<\/article>/g);
  assert.equal(cards.length, scores.length);
  scores.forEach((n, i) => {
    const card = cards[i];
    assert.ok(card.includes(n >= 0 ? "+" + n : "−" + Math.abs(n)));
    if (n <= -40) {
      assert.match(card, /data-level="blocked"[^]*拒谈/);
      assert.doesNotMatch(card, /加价/);
    } else if (n <= -20)
      assert.match(card, /data-level="rival"[^]*世仇[^]*加价 30%/);
    else if (n >= 20)
      assert.match(
        card,
        /data-level="ally"[^]*卫星队[^]*外租优先首发[^]*U21 优先推荐[^]*九折/,
      );
    else assert.match(card, /data-level="neutral"[^]*普通往来/);
  });
}

// 挖角、旧将和大赛归队分别展示。两份报价绑定各自球员，点击后核对实际收支。
{
  const s = fresh();
  s.cash = 100;
  s.wageCap = 10000;
  s.director.poach = { name: s.coach.name, scout: false, fee: 7.5 };
  const [one, two] = E.CLUBS_DB.clubs[1].core_squad.map((p) => ({ ...p }));
  one.resale = { price: 18, offer: 32.5, share: 0.25, bidder: "甲队" };
  two.resale = { price: 9, offer: 20, share: 0.1, bidder: "乙队" };
  s.world.former.push(one, two);
  s.director.internationals = [
    { season: 2, name: "一号", injured: true, boost: 0 },
    { season: 2, name: "二号", injured: false, boost: 38 },
  ];
  const before = JSON.stringify(s);
  const snapshot = E.renderNetwork(s);
  assert.equal(before, JSON.stringify(s));
  assert.match(snapshot, /network-poach[^]*挽留 €3M[^]*放行 \+€7.5M 赔偿/);
  assert.match(
    snapshot,
    /network-internationals[^]*2 人归队[^]*带伤归队[^]*身价 \+38%/,
  );
  const offers = snapshot.match(
    /<section class="card amber-top network-former"[^]*?<\/section>/g,
  );
  assert.equal(offers.length, 2);
  assert.match(
    offers[0],
    /报价 €32.5M[^]*预计 \+€8.1M[^]*优先回购 €18M[^]*领取二转 25%/,
  );
  for (const [i, person] of [one, two].entries()) {
    assert.equal(
      offers[i].split('data-id="' + person.player_id + '"').length - 1,
      2,
    );
  }
  const other = JSON.parse(before);
  assert.ok(E.handlePoach(other, false).ok);
  assert.equal(other.cash, 107.5);
  assert.ok(E.handlePoach(s, true).ok);
  assert.equal(s.cash, 97);
  assert.ok(E.settleFormer(s, one.player_id, false).ok);
  assert.equal(s.cash, 105.1);
  assert.ok(E.settleFormer(s, two.player_id, true).ok);
  assert.equal(s.cash, 96.1);
  assert.doesNotMatch(E.renderNetwork(s), /network-former|network-poach/);
}
console.log("经纪公司、外交分界、挖角、回购、二转和国脚卡通过");
