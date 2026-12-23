/* 자개패 규칙과 컴퓨터 상대 (화면과 무관한 순수 계산) */
(function (root) {
  'use strict';
  const SUITS = ['매화', '댓잎', '물결', '달'];
  const NUMS = 12, TYPES = 48, WILD = 48, WILDS = 3, TOTAL = TYPES * 2 + WILDS;
  const START_HAND = 13, OPEN_MIN = 25;
  const typeOf = id => id >= 96 ? WILD : id % 48;
  const suitOf = id => Math.floor(typeOf(id) / 12);
  const numOf = id => typeOf(id) % 12 + 1;
  const isWild = id => id >= 96;
  const sum = a => a.reduce((x, y) => x + y, 0);

  /* 조합 판정. 맞으면 {kind, ids(순서대로), nums(각 자리 숫자), value}, 아니면 null */
  function evalSet(ids) {
    const n = ids.length;
    if (n < 3) return null;
    const real = ids.filter(i => !isWild(i)), wild = ids.filter(isWild);
    if (!real.length) return null;
    let best = null;
    if (n <= 4 && real.every(i => numOf(i) === numOf(real[0])) && new Set(real.map(suitOf)).size === real.length) {
      const v = numOf(real[0]);
      best = { kind: 'group', ids: real.slice().sort((a, b) => suitOf(a) - suitOf(b)).concat(wild), nums: ids.map(() => v), value: v * n };
    }
    if (n <= NUMS && real.every(i => suitOf(i) === suitOf(real[0])) && new Set(real.map(numOf)).size === real.length) {
      const at = {};
      real.forEach(i => { at[numOf(i)] = i; });
      for (let s = 1; s <= NUMS; s++) {
        const nums = Array.from({ length: n }, (_, k) => (s - 1 + k) % NUMS + 1);
        if (nums.filter(x => at[x] !== undefined).length !== real.length) continue;
        const value = sum(nums);
        if (best && best.value >= value) continue;
        const w = wild.slice();
        best = { kind: 'run', ids: nums.map(x => at[x] !== undefined ? at[x] : w.shift()), nums, value };
      }
    }
    return best;
  }

  /* 가능한 기본 조합 모양. 6개 이상 이어진 것은 3~5개짜리로 나눌 수 있어 이것으로 충분 */
  const PATTERNS = [], BY = Array.from({ length: TYPES }, () => []);
  for (let n = 0; n < 12; n++) {
    PATTERNS.push([0, 1, 2, 3].map(s => s * 12 + n));
    for (let k = 0; k < 4; k++) PATTERNS.push([0, 1, 2, 3].filter(s => s !== k).map(s => s * 12 + n));
  }
  for (let s = 0; s < 4; s++) for (let a = 0; a < 12; a++) for (let l = 5; l >= 3; l--)
    PATTERNS.push(Array.from({ length: l }, (_, k) => s * 12 + (a + k) % 12));
  PATTERNS.forEach(p => p.forEach(t => BY[t].push(p)));

  /* must 는 모두 써야 하고, hand 는 되도록 많이 쓴다 */
  function solve(must, hand, opt) {
    opt = opt || {};
    const M = new Uint8Array(49), H = new Uint8Array(49);
    must.forEach(i => M[typeOf(i)]++);
    hand.forEach(i => H[typeOf(i)]++);
    let left = opt.nodes || 3000, best = null;
    const minVal = opt.minVal || 0, chosen = [];
    let mustReal = must.length - M[WILD], handReal = hand.length - H[WILD];

    function options(t) {
      const out = [], wilds = M[WILD] + H[WILD];
      for (const p of BY[t]) {
        let miss = -1, nMiss = 0;
        for (let i = 0; i < p.length; i++) if (!(M[p[i]] + H[p[i]])) { miss = i; nMiss++; }
        if (!nMiss) out.push([p, -1]);
        if (wilds) {
          if (nMiss === 1) out.push([p, miss]);
          else if (!nMiss) for (let i = 0; i < p.length; i++) if (p[i] !== t) out.push([p, i]);
        }
      }
      return out;
    }
    function use(o, score, val, skipped, from) {
      const [p, w] = o, fromH = [];
      let s = score, v = val;
      for (let i = 0; i < p.length; i++) {
        const t = i === w ? WILD : p[i];
        v += p[i] % 12 + 1;
        if (M[t]) { M[t]--; if (t !== WILD) mustReal--; fromH.push(0); }
        else { H[t]--; if (t !== WILD) { handReal--; s += 10; } else s -= 12; fromH.push(1); }
      }
      chosen.push(o);
      walk(s, v, skipped, from);
      chosen.pop();
      for (let i = 0; i < p.length; i++) {
        const t = i === w ? WILD : p[i];
        if (fromH[i]) { H[t]++; if (t !== WILD) handReal++; }
        else { M[t]++; if (t !== WILD) mustReal++; }
      }
    }
    function walk(score, val, skipped, from) {
      if (left-- <= 0) return;
      if (best && score + handReal * 10 + (skipped ? 0 : 1000) <= best.score) return;
      if (mustReal) {
        let pick = null;
        for (let t = 0; t < TYPES; t++) if (M[t]) {
          const o = options(t);
          if (!o.length) return;
          if (!pick || o.length < pick.length) pick = o;
          if (pick.length === 1) break;
        }
        for (const o of pick) use(o, score, val, skipped, 0);
        return;
      }
      let t = from;
      while (t < TYPES && !H[t]) t++;
      if (t === TYPES) {
        if (M[WILD] || val < minVal) return;
        const s = score + (!skipped && !H[WILD] ? 1000 : 0);
        if (!best || s > best.score) best = { score: s, chosen: chosen.slice() };
        return;
      }
      for (const o of options(t)) use(o, score, val, skipped, t);
      const keep = H[t];
      H[t] = 0; handReal -= keep;
      walk(score, val, true, t + 1);
      H[t] = keep; handReal += keep;
    }
    walk(0, 0, false, 0);
    if (!best || !best.chosen.length) return null;
    const pool = {};
    must.concat(hand).forEach(i => { (pool[typeOf(i)] = pool[typeOf(i)] || []).push(i); });
    const sets = best.chosen.map(([p, w]) => p.map((t, i) => pool[i === w ? WILD : t].shift()));
    const used = new Set(sets.flat());
    return { score: best.score, sets, played: hand.filter(i => used.has(i)) };
  }

  /* 컴퓨터의 수 찾기 (힌트도 같은 계산). depth = 한 번에 뜯어고칠 바닥 조합 수 */
  const LEVELS = {
    easy: { depth: 1, miss: 0.92, ms: 60 },
    normal: { depth: 1, miss: 0, ms: 120 },
    hard: { depth: 3, miss: 0, ms: 350 }
  };
  function findMove(table, hand, opened, level, rnd) {
    const L = LEVELS[level], end = Date.now() + L.ms;
    rnd = rnd || Math.random;
    if (!opened) {
      const r = solve([], hand, { minVal: OPEN_MIN, nodes: 20000 });
      return r && { table: table.map(s => s.slice()).concat(r.sets), hand: hand.filter(i => !r.played.includes(i)), played: r.played };
    }
    const depth = rnd() < L.miss ? 0 : L.depth; // 쉬움은 바닥에 붙이는 수를 자주 놓친다
    let T = table.map(s => s.slice()), rest = hand.slice(), played = [];
    while (rest.length && Date.now() < end) {
      let best = null;
      const attempt = idx => {
        const r = solve(idx.flatMap(i => T[i]), rest, { nodes: idx.length > 1 ? 500 : 2500 });
        if (r && r.played.length && r.score > 0 && (!best || r.score > best.score)) best = { score: r.score, sets: r.sets, played: r.played, idx };
      };
      attempt([]);
      if (depth >= 1) for (let i = 0; i < T.length; i++) attempt([i]);
      if (!best && depth >= 2) {
        for (let i = 0; i < T.length && Date.now() < end; i++) for (let j = i + 1; j < T.length; j++) attempt([i, j]);
      }
      if (!best && depth >= 3) {
        out: for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) for (let k = j + 1; k < T.length; k++) {
          if (best || Date.now() > end) break out;
          attempt([i, j, k]);
        }
      }
      if (!best) break;
      T = T.filter((_, i) => !best.idx.includes(i)).concat(best.sets);
      rest = rest.filter(i => !best.played.includes(i));
      played = played.concat(best.played);
    }
    return played.length ? { table: T, hand: rest, played } : null;
  }

  const keyOf = s => s.slice().sort((a, b) => a - b).join(',');
  /* 차례를 마쳐도 되는지 */
  function checkTurn(before, after, handBefore, opened) {
    const flat = after.flat(), was = new Set(before.flat()), mine = new Set(handBefore);
    const all = new Set(flat);
    if (all.size !== flat.length || [...was].some(i => !all.has(i)) || flat.some(i => !was.has(i) && !mine.has(i)))
      return { ok: false, msg: '패의 수가 맞지 않아요' };
    const played = flat.filter(i => !was.has(i));
    const bad = after.filter(s => !evalSet(s)).length;
    if (!opened) {
      const old = new Set(before.map(keyOf));
      const fresh = after.filter(s => !old.has(keyOf(s)));
      if (fresh.some(s => s.some(i => was.has(i)))) return { ok: false, msg: '첫 등록 전에는 바닥 패를 쓸 수 없어요' };
      const value = sum(fresh.map(s => { const e = evalSet(s); return e ? e.value : 0; }));
      if (bad) return { ok: false, value, msg: `아직 안 맞는 조합이 ${bad}개 있어요` };
      if (played.length && value < OPEN_MIN) return { ok: false, value, msg: `첫 등록은 합 ${OPEN_MIN} 이상 (지금 ${value})` };
    } else if (bad) return { ok: false, msg: `아직 안 맞는 조합이 ${bad}개 있어요` };
    if (!played.length) return { ok: false, msg: '손에서 1개 이상 놓아야 해요' };
    return { ok: true, played };
  }

  function newGame(names, level, first, rnd) {
    rnd = rnd || Math.random;
    const pile = Array.from({ length: TOTAL }, (_, i) => i);
    for (let i = pile.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pile[i], pile[j]] = [pile[j], pile[i]]; }
    return {
      players: names.map(name => ({ name, hand: pile.splice(0, START_HAND), opened: false })),
      table: [], own: [], pile, level, turn: first || 0, passes: 0, over: null
    };
  }
  /* 조합의 주인: 그대로면 유지, 뜯어고쳤으면 원래 패가 가장 많은 사람, 새 패뿐이면 놓은 사람 */
  function owners(before, own, after, who) {
    const byKey = {}, byTile = {};
    before.forEach((s, i) => { const o = (own && own[i]) || 0; byKey[keyOf(s)] = o; s.forEach(t => { byTile[t] = o; }); });
    return after.map(s => {
      const k = keyOf(s);
      if (k in byKey) return byKey[k];
      const cnt = {}; let best = who, n = 0;
      s.forEach(t => { if (t in byTile) { const o = byTile[t]; cnt[o] = (cnt[o] || 0) + 1; if (cnt[o] > n) { n = cnt[o]; best = o; } } });
      return best;
    });
  }
  const handValue = h => sum(h.map(i => isWild(i) ? 20 : numOf(i)));
  function finish(g, winner, how) {
    g.over = { winner, how, left: g.players.map(p => handValue(p.hand)) };
  }
  function commit(g, table) {
    const p = g.players[g.turn], c = checkTurn(g.table, table, p.hand, p.opened);
    if (!c.ok) return c;
    g.own = owners(g.table, g.own, table, g.turn);
    g.table = table.map(s => evalSet(s).ids);
    p.hand = p.hand.filter(i => !c.played.includes(i));
    p.opened = true; g.passes = 0;
    if (!p.hand.length) finish(g, g.turn, 'out'); else g.turn = (g.turn + 1) % g.players.length;
    return c;
  }
  /* 뽑기. 더미가 비었으면 넘기기이고, 모두 넘기면 남은 패가 가장 가벼운 사람이 이긴다 */
  function draw(g) {
    const p = g.players[g.turn];
    let got = null;
    if (g.pile.length) { got = g.pile.pop(); p.hand.push(got); g.passes = 0; }
    else if (++g.passes >= g.players.length) {
      const v = g.players.map(q => handValue(q.hand)), m = Math.min(...v);
      const win = v.filter(x => x === m).length > 1 ? -1 : v.indexOf(m);
      finish(g, win, 'stuck'); return null;
    }
    g.turn = (g.turn + 1) % g.players.length;
    return got;
  }

  const R = { SUITS, TOTAL, WILD, OPEN_MIN, START_HAND, LEVELS, typeOf, suitOf, numOf, isWild, evalSet, solve, findMove, checkTurn, owners, newGame, commit, draw, handValue };
  if (typeof module !== 'undefined') module.exports = R; else root.Rules = R;
})(this);
