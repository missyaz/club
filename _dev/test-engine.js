/* ============================================================
 * 足球总监模拟器 v1.1 · 全面自动化回归测试
 * 运行：node _dev/test-engine.js
 * ============================================================ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const m = html.match(/<script>([\s\S]*?)<\/script>/);
assert(m, 'index.html must contain inline <script>');

// 检查 HTML/JS 中不包含易变豆腐块的特殊符号 ✦ / ✕ / ⚙
assert(!html.includes('✦') && !html.includes('✕') && !html.includes('⚙'), 'Zero fragile special Unicode symbols in index.html');

const store = {};
const sandbox = {
  console, Math, Date, JSON, Number, String, Array, Object, Boolean, Set, Map, RegExp, Error, parseFloat, parseInt, isNaN,
  setTimeout: () => 0, clearTimeout: () => {},
  localStorage: {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; }
  },
  globalThis: null
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(m[1], sandbox, { filename: 'index.html' });

const Engine = sandbox.FD_ENGINE;
const AI = sandbox.FD_AI;
assert(Engine && AI, 'FD_ENGINE & FD_AI exported');

function makeRng(seed) {
  let x = seed >>> 0;
  return () => {
    x = (1664525 * x + 1013904223) >>> 0;
    return x / 4294967296;
  };
}

let passed = 0;
async function test(name, fn) {
  Engine.setRng(makeRng(20261223));
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

(async function main() {
  console.log('Running Football Director Simulator v1.1 Tests...');

  await test('T1 & T2 are non-blocking out of the box (de-formulaic opening)', () => {
    const s = Engine.newGame('eng_south_gulls');
    assert(s.sponsor && s.sponsor.isExisting, 'S1 starts with existing sponsor');
    assert.strictEqual(s.ap, 2, 'Starts with 2 AP');
    const r1 = Engine.advanceRound(s);
    assert(r1.ok && s.round === 2, 'T1 advances immediately without mandatory sponsor lock');
    s.inboxEvents = [];
    const r2 = Engine.advanceRound(s);
    assert(r2.ok && s.round === 3, 'T2 advances immediately with incumbent coach');
  });

  await test('Condition-weighted Director yields 0, 1, and 2 events across seasons with real player names', () => {
    const counts = new Set();
    let realNameFound = false;
    for (let seed = 1; seed <= 12; seed++) {
      Engine.setRng(makeRng(seed * 7919));
      const s = Engine.newGame('eng_south_gulls'); // calm club
      const names = s.squad.map(p => p.name);
      for (let i = 0; i < 11 && s.round < 12 && !s.gameOver; i++) {
        if (s.round >= 2) counts.add(s.lastRoundEventCount);
        for (const ev of s.inboxEvents) {
          assert(!/\{[a-zA-Z0-9_]+\}/.test(ev.text), `no unresolved slots in ${ev.eventId}: ${ev.text}`);
          if (names.some(nm => ev.text.includes(nm))) realNameFound = true;
        }
        while (s.inboxEvents.length > 0) {
          const ev = s.inboxEvents[0];
          let done = false;
          for (let idx = 0; idx < ev.options.length; idx++) {
            if (Engine.resolveEvent(s, ev.uid, idx).ok) { done = true; break; }
          }
          assert(done, `resolved ${ev.eventId}`);
        }
        if (!s.coach) Engine.hireInterim(s);
        assert(Engine.advanceRound(s).ok);
      }
    }
    assert(counts.has(0) && counts.has(1) && counts.has(2), `expected 0, 1, and 2 event rounds, got: ${[...counts]}`);
    assert(realNameFound, 'event text dynamically substituted real squad player names');
  });

  await test('2 AP Director actions: regional scout wonderkid, talk, media buffs, board report', () => {
    const s = Engine.newGame('eng_man_red');
    assert.strictEqual(s.ap, 2);

    // 1 AP: 定向球探挖宝南美
    const sc = Engine.apScoutRegion(s, 'south_america');
    assert(sc.ok && s.ap === 1 && s.pendingScoutTrips.length === 1);

    // 1 AP: 约谈球员试探续约
    const pid = s.squad[0].player_id;
    const tk = Engine.apTalkPlayer(s, pid, 'probe');
    assert(tk.ok && s.ap === 0 && s.playerRenewalDiscount[pid] === 0.08);

    // 0 AP 时第 3 次操作被拒绝
    const fail = Engine.apTalkCoach(s, 'soothe');
    assert(!fail.ok && fail.message.includes('AP'));

    // 推进到 T2：AP 刷新回 2，且南美新小妖上架转会市场！
    Engine.advanceRound(s);
    assert.strictEqual(s.ap, 2, 'AP refreshed to 2 on next round');
    assert.strictEqual(s.dynamicTargets.length, 1, 'new regional wonderkid generated in market');
    const gem = s.dynamicTargets[0];
    assert(s.market[gem.player_id] && gem.scoutRegion === '南美淘金');

    // 媒体造势 & 董事会汇报
    const m1 = Engine.apMediaOp(s, 'pressure_buy');
    assert(m1.ok && s.mediaBuffs.buyDiscount === 0.1);
    const b1 = Engine.apBoardReport(s, 'cash');
    assert(b1.ok, `H1 board report succeeded: ${b1.message}`);
    // 推进到 T3 验证上半程限 1 次
    s.inboxEvents = [];
    Engine.advanceRound(s);
    assert(!Engine.apBoardReport(s, 'ffp').ok, 'H1 board report blocked after already used');
    // 动态小妖可进入谈判且享受 -10% 舆论压价
    const origFee = gem.asking_fee_m;
    const startBuy = Engine.startNegotiation(s, gem.player_id);
    assert(startBuy.ok && s.negotiation.lockedAskFee < origFee, 'media pressure lowered asking fee by 10%');
    Engine.cancelNegotiation(s);
  });

  await test('4 Delayed Butterfly-Effect Flag Chains detonate after delay turns', () => {
    const flagIds = ['injury_bomb', 'unhappy_star', 'media_leak_backfire', 'kickback_audit'];
    for (const fid of flagIds) {
      Engine.setRng(() => 0.1); // 确保概率引爆
      const s = Engine.newGame('eng_man_red');
      Engine.addDelayedFlag(s, fid, 2, 0.9, { pid: s.squad[0].player_id, playerName: s.squad[0].name, signingName: '安东尼·圆规', fee: 55 });
      assert.strictEqual(s.delayedFlags.length, 1);

      // T1 -> T2 (absTurn=2, triggerAfterTurn=3 -> 尚未引爆)
      Engine.advanceRound(s);
      assert(!s.inboxEvents.some(e => e.eventId === 'flag_' + fid), `${fid} stays dormant before triggerAfterTurn`);
      s.inboxEvents = [];

      // T2 -> T3 (absTurn=3 >= triggerAfterTurn -> 引爆!)
      Engine.advanceRound(s);
      const detonated = s.inboxEvents.find(e => e.eventId === 'flag_' + fid);
      assert(detonated && detonated.isFlag, `${fid} detonated into flag_${fid}`);
      assert(!/\{[a-zA-Z0-9_]+\}/.test(detonated.text), 'no raw placeholders in flag event');
      const res = Engine.resolveEvent(s, detonated.uid, 0);
      assert(res.ok, `flag_${fid} resolved cleanly`);
      if (fid === 'injury_bomb') {
        assert.strictEqual(s.squad[0].injuredRounds, 2, 'injury_bomb sidelines player for 2 match segments');
      }
    }
  });

  await test('Renewal at max role hides raise-role hint & uses fuzzy feedback without leaking exact wage', () => {
    const s = Engine.newGame('eng_man_red');
    // p_mr_01 布鲁诺·费尔南 默认定位已是「绝对核心」
    assert(Engine.startRenewal(s, 'p_mr_01').ok);
    assert.strictEqual(s.negotiation.role, '绝对核心');
    Engine.setNegotiationField(s, 'wage', 150); // 低于期望
    const r = Engine.submitContractOffer(s);
    assert(!r.ok);
    assert(!s.negotiation.lastQuote.includes('提高队内定位'), `should NOT suggest raising role at max tier: ${s.negotiation.lastQuote}`);
    assert(!r.message.includes('€') && /差距较大|还差一点诚意|非常接近底线/.test(r.message), `fuzzy feedback without exact price leak: ${r.message}`);
  });

  await test('All 31 pure-offline events build without placeholders and resolve every option', () => {
    const events = Engine.EVENTS_DATA;
    assert.strictEqual(events.length, 31, 'exactly 31 events (15 classic + 12 random + 4 flag)');
    for (const ev of events) {
      for (let optIdx = 0; optIdx < ev.options.length; optIdx++) {
        for (const rngVal of [0.05, 0.95]) {
          Engine.setRng(() => rngVal);
          const s = Engine.newGame('eng_man_red');
          Engine.chooseSponsor(s, 'risky');
          s.sponsor.collapseAt = 8;
          s.cash = 120; s.ffpMargin = 5; s.round = ev.rounds[0]; s.rank = 12;
          s.streak.lossStreak = 3; s.lockerRoom = 45;
          s.squad[0].contract_years = 1; s.squad[0].age = 34;
          const payload = { pid: s.squad[0].player_id, playerName: s.squad[0].name, signingName: '测试新援', fee: 50 };
          const built = ev.build(s, payload);
          assert(built && built.text && !/\{[a-zA-Z0-9_]+\}/.test(built.text), `event ${ev.id} builds cleanly without slots`);
          s.inboxEvents = [{
            uid: 't_' + ev.id, eventId: ev.id, no: ev.no, tag: ev.tag,
            title: ev.title, text: built.text, args: built.args || {},
            options: ev.options.map(o => ({ label: o.label, hint: o.hint }))
          }];
          const res = Engine.resolveEvent(s, 't_' + ev.id, optIdx);
          assert(res.ok && res.message && !res.message.includes('undefined'), `event ${ev.id} opt ${optIdx}: ${res.message}`);
        }
      }
    }
  });

  await test('All 6 clubs complete full 12-round season + S2 rollover without AI Key', () => {
    const clubIds = ['eng_man_red', 'eng_south_gulls', 'esp_mad_white', 'ita_mil_inter', 'ger_dor_yellow', 'fra_par_crown'];
    for (const cid of clubIds) {
      const s = Engine.newGame(cid);
      for (let step = 0; step < 25 && s.round < 12 && !s.gameOver; step++) {
        if (!s.coach) Engine.hireInterim(s);
        while (s.inboxEvents.length > 0) {
          const ev = s.inboxEvents[0];
          let ok = false;
          for (let i = 0; i < ev.options.length; i++) if (Engine.resolveEvent(s, ev.uid, i).ok) { ok = true; break; }
          assert(ok, `resolved ${ev.eventId} for ${cid}`);
        }
        assert(Engine.advanceRound(s).ok);
      }
      assert(s.round === 12 || s.gameOver);
      if (!s.gameOver) {
        assert(s.audit);
        const ns = Engine.nextSeason(s);
        assert(ns.ok && s.season === 2 && s.sponsor === null, `${cid} rolled to S2 with expired sponsor`);
      }
    }
  });

  console.log(`\nALL ${passed} v1.1 TEST SUITES PASSED!`);
})().catch(err => {
  console.error(err);
  process.exit(1);
});
