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

    // 推进到 T2：AP 刷新回 2，且南美球探发掘的真实新目标上架转会市场！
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
    // 动态发掘的新目标可进入谈判且享受 -10% 舆论压价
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
      Engine.addDelayedFlag(s, fid, 2, 0.9, { pid: s.squad[0].player_id, playerName: s.squad[0].name, signingName: '测试新援', fee: 55 });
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
    // 曼联能力最高的布鲁诺·费尔南德斯默认定位已是「绝对核心」
    assert(Engine.startRenewal(s, s.squad[0].player_id).ok);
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
          const args = built.args || {};
          const options = ev.options.map(o => ({
            label: typeof o.label === 'function' ? o.label(s, args) : o.label,
            hint: typeof o.hint === 'function' ? o.hint(s, args) : o.hint
          }));
          for (const option of options) {
            assert(option.label && !/\{[a-zA-Z0-9_]+\}/.test(option.label) && !option.label.includes('undefined'), `event ${ev.id} option label renders cleanly`);
            assert(typeof option.hint === 'string' && !/\{[a-zA-Z0-9_]+\}/.test(option.hint) && !option.hint.includes('undefined'), `event ${ev.id} option hint renders cleanly`);
          }
          s.inboxEvents = [{
            uid: 't_' + ev.id, eventId: ev.id, no: ev.no, tag: ev.tag,
            title: ev.title, text: built.text, args,
            options
          }];
          const res = Engine.resolveEvent(s, 't_' + ev.id, optIdx);
          assert(res.ok && res.message && !res.message.includes('undefined'), `event ${ev.id} opt ${optIdx}: ${res.message}`);
        }
      }
    }
  });

  await test('Real database powers six squads, staff and all eight market targets', () => {
    const fixtures = [
      ['eng_man_red', 26, 'Mauricio Pochettino', 4054, 'Gerardo Guzmán', 67040584, 'Bruno Fernandes', 3389.9, 3609.9, 220],
      ['eng_south_gulls', 29, 'Fabian Hürzeler', 92016245, 'Tim Coe', 28095475, 'Kaoru Mitoma', 1458.6, 1728.6, 270],
      ['esp_mad_white', 26, 'José Mourinho', 4211733, 'Juni Calafat', 67217282, 'Kylian Mbappé', 5514.5, 5894.5, 380],
      ['ita_mil_inter', 23, 'Cristian Chivu', 7100168, 'Daniele Bernazzani', 6100561, 'Lautaro Martínez', 2347.6, 2457.6, 110],
      ['ger_dor_yellow', 27, 'Niko Kovač', 8679, 'Laurent Busser', 85013938, 'Gregor Kobel', 2045.3, 2325.3, 280],
      ['fra_par_crown', 23, 'Luis Enrique', 1122, 'Radouan Atil', 2000591234, 'Ousmane Dembélé', 3721, 4571, 850]
    ];
    for (const [clubId, count, coach, coachUid, chiefScout, chiefUid, firstPlayer, wage, cap, room] of fixtures) {
      const s = Engine.newGame(clubId);
      assert.strictEqual(s.squad.length, count, `${clubId} imported squad size`);
      const ids = s.squad.map(p => p.player_id);
      assert.strictEqual(new Set(ids).size, count, `${clubId} player ids are unique`);
      assert(ids.every(id => typeof id === 'string' && id.startsWith('real_')), `${clubId} player ids are real database rows`);
      assert.strictEqual(s.squad[0].name, firstPlayer, `${clubId} top player is imported`);
      assert.strictEqual(s.squad[0].player_id, `real_${s.squad[0].source_uid}`, `${clubId} player id traces back to UID`);
      assert.strictEqual(s.coach.name, coach);
      assert.strictEqual(s.coach.source_uid, coachUid);
      assert.strictEqual(s.staff.chief_scout.name, chiefScout);
      assert.strictEqual(s.staff.chief_scout.source_uid, chiefUid);
      assert.strictEqual(Engine.totalWage(s), wage);
      assert.strictEqual(Engine.wageRoom(s), room);
      assert.strictEqual(s.wageCap, cap);
    }
    const testState = Engine.newGame('eng_man_red');
    assert.strictEqual(Object.keys(testState.market).length, 8);
    const target = id => Engine.getTargetDef(testState, id);
    assert.strictEqual(target('mkt_01').asking_fee_m, 69.5);
    assert.strictEqual(target('mkt_01').fair_value_m, 51.5);
    assert.strictEqual(target('mkt_01').market_value_m, 51.5);
    assert.strictEqual(target('mkt_02').name, 'Ansu Fati');
    assert.strictEqual(target('mkt_02').desired_wage_k, 47.4);
    assert.strictEqual(target('mkt_04').name, 'Willi Orbán');
    assert.strictEqual(target('mkt_07').name, 'Patrik Schick');
    assert.strictEqual(target('mkt_08').name, 'Joan García');
    for (const target of Engine.CLUBS_DB.transfer_market_pool) {
      assert(target.market_value_m > 0 && target.desired_wage_k > 0 && target.source_uid > 0);
    }
  });

  await test('Real-player pools are finite, unique, and trace every call-up to the database', () => {
    const db = Engine.CLUBS_DB;
    for (const regionId of Object.keys(db.prospect_pool)) {
      const s = Engine.newGame('eng_man_red');
      const expected = db.prospect_pool[regionId].length;
      assert.strictEqual(Engine.scoutRegionRemaining(s, regionId), expected, `${regionId} starts with its full real pool`);
      for (let i = 0; i < expected; i += 2) {
        s.inboxEvents = [];
        assert(Engine.apScoutRegion(s, regionId).ok, `${regionId} trip ${i + 1} scheduled`);
        if (i === 0) assert(!Engine.apScoutRegion(s, regionId).ok, `${regionId} allows only one trip per round`);
        // 该测试直接模拟连续耗尽；正常玩法中同一区域每回合只能派一次，跨赛季仍共用同一真实池。
        s.apUsesThisRound = {};
        assert(Engine.apScoutRegion(s, regionId).ok, `${regionId} trip ${i + 2} scheduled`);
        s.inboxEvents = [];
        assert(Engine.advanceRound(s).ok, `${regionId} scouting round advances`);
      }
      assert.strictEqual(s.dynamicTargets.length, expected, `${regionId} discovers every real candidate exactly once`);
      assert.strictEqual(new Set(s.dynamicTargets.map(t => t.source_uid)).size, expected, `${regionId} source UIDs are unique`);
      assert.strictEqual(new Set(s.dynamicTargets.map(t => t.name)).size, expected, `${regionId} names are unique`);
      const poolByUid = new Map(db.prospect_pool[regionId].map(p => [String(p.source_uid), p]));
      for (const target of s.dynamicTargets) {
        const source = poolByUid.get(String(target.source_uid));
        assert(source, `${target.name} comes from the real ${regionId} pool`);
        assert.strictEqual(target.name, source.name);
        assert.strictEqual(target.true_ability, source.ability);
        assert.strictEqual(target.desired_wage_k, source.wage_k);
        assert(target.asking_fee_m > 0);
      }
      assert.strictEqual(Engine.scoutRegionRemaining(s, regionId), 0, `${regionId} pool drains`);
      s.ap = 2;
      assert(!Engine.apScoutRegion(s, regionId).ok, `${regionId} cannot be scouted after exhaustion`);
    }

    const s = Engine.newGame('eng_man_red');
    const youth = s.youthProspect;
    const youthSource = db.clubs.find(c => c.club_id === 'eng_man_red').youth_candidates
      .find(p => String(p.source_uid) === String(youth.source_uid));
    assert(youthSource && youthSource.name === youth.name && youthSource.wage_k === youth.wage_k, 'initial youth prospect is a real academy row');
    const youthPid = youth.player_id;
    assert(Engine.promoteProspect(s).ok, 'real academy prospect can be promoted');
    assert(s.squad.some(p => p.player_id === youthPid && String(p.source_uid) === String(youth.source_uid)), 'promoted youth keeps database UID');

    s.squad = s.squad.slice(0, 19); s.cash = 100;
    const vetEvent = Engine.EVENTS_DATA.find(e => e.id === 'veteran_free_pitch');
    assert(vetEvent.when(s), 'veteran event opens only with availability and room');
    const vetFail = Engine.newGame('eng_man_red');
    vetFail.squad = vetFail.squad.slice(0, 19);
    const vetFailBefore = Engine.availableVeteranFreeAgents(vetFail).length;
    const vetFailOffer = vetEvent.build(vetFail);
    assert.strictEqual(Engine.availableVeteranFreeAgents(vetFail).length, vetFailBefore - 1, 'pending veteran offer reserves its candidate');
    vetFail.squad = Array.from({ length: 30 }, (_, i) => ({ source_uid: `vet_fail_dummy_${i}` }));
    const vetFailResult = vetEvent.options[0].resolve(vetFail, vetFailOffer.args);
    assert.strictEqual(vetFailResult.tone, 'warn', 'failed veteran acceptance reports why it could not finish');
    assert.strictEqual(Engine.availableVeteranFreeAgents(vetFail).length, vetFailBefore, 'failed veteran acceptance returns the candidate to the pool');
    const vetBefore = Engine.availableVeteranFreeAgents(s).length;
    const vetDeclined = vetEvent.build(s);
    assert.strictEqual(Engine.availableVeteranFreeAgents(s).length, vetBefore - 1, 'offered veteran is reserved while the offer is pending');
    vetEvent.options[1].resolve(s, vetDeclined.args);
    assert.strictEqual(Engine.availableVeteranFreeAgents(s).length, vetBefore, 'declined veteran returns to the real pool');
    const vetBuilt = vetEvent.build(s);
    const vetSource = db.veteran_free_agents.find(v => String(v.source_uid) === String(vetBuilt.args.source_uid));
    assert(vetSource, 'veteran event selects a real free-agent row');
    const vetResult = vetEvent.options[0].resolve(s, vetBuilt.args);
    assert(vetResult.text.includes(vetSource.name) && s.squad.some(p => String(p.source_uid) === String(vetSource.source_uid)), 'veteran signing keeps real identity and UID');
    assert(Engine.availableVeteranFreeAgents(s).every(v => String(v.source_uid) !== String(vetSource.source_uid)), 'signed veteran leaves pool');

    const t = Engine.newGame('eng_man_red');
    t.squad = t.squad.slice(0, 19); t.cash = 100;
    const trialEvent = Engine.EVENTS_DATA.find(e => e.id === 'trial_gem');
    assert(trialEvent.when(t), 'trial event opens only with room and unscouted academy rows');
    const trialFail = Engine.newGame('eng_man_red');
    trialFail.squad = trialFail.squad.slice(0, 19);
    const trialFailBefore = Engine.availableYouthProspects(trialFail).length;
    const trialFailOffer = trialEvent.build(trialFail);
    trialFail.squad = Array.from({ length: 30 }, (_, i) => ({ source_uid: `trial_fail_dummy_${i}` }));
    const trialFailResult = trialEvent.options[0].resolve(trialFail, trialFailOffer.args);
    assert.strictEqual(trialFailResult.tone, 'warn', 'failed trial acceptance reports why it could not finish');
    assert.strictEqual(Engine.availableYouthProspects(trialFail).length, trialFailBefore, 'failed trial acceptance returns the candidate to the pool');
    const trialBefore = Engine.availableYouthProspects(t).length;
    const trialDeclined = trialEvent.build(t);
    assert.strictEqual(Engine.availableYouthProspects(t).length, trialBefore - 1, 'trialist is reserved while the offer is pending');
    trialEvent.options[1].resolve(t, trialDeclined.args);
    assert.strictEqual(Engine.availableYouthProspects(t).length, trialBefore, 'declined trialist returns to the real pool');
    const trialBuilt = trialEvent.build(t);
    const trialSource = db.clubs.find(c => c.club_id === 'eng_man_red').youth_candidates
      .find(p => String(p.source_uid) === String(trialBuilt.args.source_uid));
    assert(trialSource, 'trial event selects a real academy row');
    const trialResult = trialEvent.options[0].resolve(t, trialBuilt.args);
    assert(trialResult.text.includes(trialSource.name) && t.lastSigning.name === trialSource.name, 'trial signing keeps real identity');
  });

  await test('Squad cap, fractional wages and contract renewal remain consistent', () => {
    const s = Engine.newGame('eng_man_red');
    s.coach.power = 70;
    assert(Engine.counterAvailability(s, 'bet').ok, 'bet is available below the squad cap');
    s.squad = Array.from({ length: 30 }, (_, i) => ({ ...s.squad[i % s.squad.length], player_id: `cap_test_${i}` }));
    assert(!Engine.counterAvailability(s, 'bet').ok, 'bet cannot bypass the 30-player squad cap');
    assert(!Engine.doCounter(s, 'bet').ok && s.cash === Engine.newGame('eng_man_red').cash, 'rejected bet does not charge the fee');

    const c = Engine.newGame('eng_south_gulls');
    const p = c.squad.find(x => x.wage_k < 20);
    assert(p, 'a low-wage player is available for fractional renewal checks');
    const lowWage = p.wage_k;
    const started = Engine.startRenewal(c, p.player_id);
    assert(started.ok, 'renewal starts');
    assert.strictEqual(c.negotiation.wage, Math.max(5, Math.round(lowWage * 1.08 * 10) / 10), 'renewal opening wage keeps one decimal');
    Engine.setNegotiationField(c, 'wage', 10.3);
    assert.strictEqual(c.negotiation.wage, 10.3, 'wage field keeps tenths');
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
        assert(s.squad.every(p => p.source_uid != null), `${cid} squad contains only database-derived players`);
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
