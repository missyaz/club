// x/y 是阵型槽位，px/py 是实际位置，gx/gy 是下一段跑动意图。后两者均以米表示。
// 推演与回放使用同一套职责，回放还要满足已经记录的触球时间。
interface ShapeUnit {
  pos: string;
  x: number;
  y: number;
  px: number;
  py: number;
  pace: number;
  gx?: number;
  gy?: number;
  run?: number;
}

function teamShape(players: ShapeUnit[], rivals: ShapeUnit[], team: BroadcastSide, side: number,
  st: MatchStep, margin: number, transition: boolean) {
  const dir = side ? -1 : 1;
  const attacking = side === st.side;
  const bx = st.tx * 105;
  const by = st.ty * 68;
  const depth = side ? 105 - bx : bx;
  const wide = Math.abs(by - 34) > 15;
  const press = team.tactic === "高位逼抢";
  const overlap = team.tactic === "边路传中" || team.tactic === "三中卫翼卫";
  const push = st.minute < 70 ? 0 : -Math.sign(margin) * 5;
  const compact = players.length < 11;
  // 临时主帅可能尚未指定战术，和推演侧一样仅在明确防反时让前锋提前冲刺。
  const counter = transition && /防反/.test(team.tactic);
  let first: ShapeUnit;
  let cover: ShapeUnit;
  let best = Infinity;
  let second = Infinity;
  // 一人上抢，第二人卡内线。剩下的队员优先守住危险区域，少一人时更少冒进。
  for (const p of players) {
    if (p.pos === "门将") continue;
    const cost = ((bx - p.px) ** 2 + (by - p.py) ** 2) / (p.pace * p.pace);
    if (cost < best) {
      second = best;
      cover = first;
      best = cost;
      first = p;
    } else if (cost < second) {
      second = cost;
      cover = p;
    }
  }
  for (const p of players) {
    const lane = (p.y - 0.5) * 68;
    const near = lane * (by - 34) >= 0;
    const wing = p.pos === "边锋";
    const full = p.pos === "边后卫";
    const front = p.pos === "前锋";
    const back = p.pos === "中卫" || full;
    let x = p.x * 105 + (depth - 52.5) * 0.57 + push;
    let y = 34 + lane + (by - 34) * 0.23;
    let run = 4.3;
    if (p.pos === "门将") {
      x = clamp(1.5 + depth * 0.105, 1.5, 11);
      y = 34 + (by - 34) * (depth < 22 ? 0.16 : 0.095);
    } else if (attacking) {
      x += 7;
      if (p.pos === "中卫") {
        x = Math.min(x, depth - 11);
        y = 34 + lane * (depth < 40 ? 1.12 : 0.7) + (by - 34) * 0.26;
      } else if (full && near && depth > 35 && !compact) {
        // 边后卫沿外线超过拿球人，弱侧留人防反击。
        x = Math.min(92, depth + (overlap ? 10 : 4));
        y = lane < 0 ? 4 : 64;
        run = 6.4;
      } else if (wing || front) {
        const box = depth > 67 && (wide || st.kind === "cross");
        const post = near ? -1 : 1;
        x = box ? 92 - (near ? 0 : 4) : Math.max(x + (counter ? 10 : 3), depth + 5);
        if (box) {
          // 两侧分开占领近、远门柱，中锋斜插点球点。
          const sign = (st.kind === "cross" ? st.y : st.ty) < 0.5 ? 1 : -1;
          y = front ? 34 + lane * 0.36 : 34 + post * sign * 8;
          if (front) x -= 3;
        } else if (wing) {
          y = 34 + lane * (near && overlap ? 0.82 : 1.24);
        }
        run = transition || box ? 6.6 : 5.1;
      } else if (!back) {
        // 一人回撤接应，另一人在压迫者身后找空当，后腰保护解围后的第二落点。
        const pivot = p.pos === "后腰" || p === cover;
        const goal = depth + (pivot ? -10 : near ? 6 : 11);
        x = Math.min(pivot ? 76 : 86, x * 0.36 + goal * 0.64);
        y = 34 + lane * 0.85 + (by - 34) * (near ? 0.36 : 0.18);
        if (Math.abs(y - by) < 6) y += by < 34 ? 8 : -8;
      }
    } else {
      x += press ? 3 : -4;
      y = 34 + lane * (compact ? 0.61 : 0.77) + (by - 34) * 0.38;
      if (transition) run = 6.3;
      if (p === first && (best < 7 || press || depth < 35)) {
        x = depth - (press ? 1.3 : 2.2);
        y = by + (34 - by) * 0.06;
        run = 6.8;
      } else if (p === cover && (press || depth < 50)) {
        x = depth - 6;
        y = by + (34 - by) * 0.35 + (by < 34 ? 3 : -3);
        run = 5.8;
      } else if (back || p.pos === "后腰") {
        x = Math.min(x, depth - (back ? 7 : 1));
        // 盯住本通道内最危险的人，站在对方与球门之间，避免全队跟着球横移。
        let distance = 225;
        let mark: ShapeUnit;
        for (const rival of rivals) {
          const d = (rival.py - y) ** 2 + ((side ? 105 - rival.px : rival.px) - x) ** 2;
          if (d < distance) {
            mark = rival;
            distance = d;
          }
        }
        if (mark) {
          x += ((side ? 105 - mark.px : mark.px) - x - 2) * 0.54;
          y += (mark.py - y) * 0.56;
        }
      }
    }
    p.gx = clamp(side ? 105 - x : x, 1.6, 103.4);
    p.gy = clamp(y, 2, 66);
    p.run = run;
  }
  // 在意图阶段分离同队的站位，触球点和已经发生的跑动不能被挪开。
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      const dx = a.gx - b.gx;
      const dy = a.gy - b.gy;
      if (dx * dx + dy * dy >= 30) continue;
      const move = (dy > 0 ? 1 : -1) * (5.5 - Math.abs(dy)) * 0.5;
      a.gy = clamp(a.gy + move, 2, 66);
      b.gy = clamp(b.gy - move, 2, 66);
    }
  }
}
