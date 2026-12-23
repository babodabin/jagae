/* 자개패 화면과 조작 */
(function () {
  'use strict';
  const R = Rules, $ = id => document.getElementById(id);
  const NAMES = ['나', '소담', '윤슬', '가람'], LV = { easy: '쉬움', normal: '보통', hard: '고수' };
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem('jagae-' + k)) || d; } catch (e) { return d; } };
  const store = (k, v) => { try { localStorage.setItem('jagae-' + k, JSON.stringify(v)); } catch (e) {} };
  const cfg = load('cfg', { cnt: 1, level: 'normal', sound: true, sort: 'num', seen: false });
  cfg.timer = cfg.timer || 0; cfg.speed = cfg.speed || 'normal';
  const SPEED = { slow: { think: 1900, step: 260, fly: 600 }, normal: { think: 1100, step: 130, fly: 420 }, fast: { think: 450, step: 50, fly: 240 } };
  const stat = load('stat', { play: 0, win: 0, run: 0, best: 0 });
  /* 저장된 판 확인: 패 99장이 모두 한 번씩 있어야 정상. 깨졌으면 직전 저장본을 쓴다 */
  const SAVE_V = 1;
  function migrate(s) {
    try {
      if (!s || !s.players || !s.table || !s.pile || s.over) return null;
      const all = s.pile.concat(s.table.flat(), ...s.players.map(p => p.hand));
      if (all.length !== R.TOTAL || new Set(all).size !== R.TOTAL || !s.players[s.turn] || !R.LEVELS[s.level]) return null;
      s.own = s.own || s.table.map(() => 0); s.v = SAVE_V;
      return s;
    } catch (e) { return null; }
  }
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function saveGame() { const now = load('game', null); if (migrate(now)) store('prev', now); store('game', g); }
  /* 내 차례 도중에 앱이 꺼져도 놓던 패와 남은 시간이 그대로 남도록 저장 */
  function saveWork() { if (work && mine()) store('work', { seed: g.seed, n: g.n, work, undo, left }); }
  let g = migrate(load('game', null)) || migrate(load('prev', null)), work = null, sel = new Set(), undo = [], fresh = new Set(), tip = null, note = '', timer = 0, from = null, flying = 0, tick = 0, resumed = false, hintAt = 0, left = 0;
  const mine = () => g && !g.over && g.turn === 0;

  /* 소리: 나무 상에 패를 놓는 짧은 딱 소리 */
  let ac = null;
  function clack(n = 1, f = 1500) {
    if (!cfg.sound) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      for (let i = 0; i < Math.min(n, 5); i++) {
        const t = ac.currentTime + i * .07, o = ac.createOscillator(), v = ac.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(f + i * 60, t); o.frequency.exponentialRampToValueAtTime(f / 4, t + .04);
        v.gain.setValueAtTime(.22, t); v.gain.exponentialRampToValueAtTime(.001, t + .07);
        o.connect(v).connect(ac.destination); o.start(t); o.stop(t + .08);
      }
    } catch (e) {}
  }

  /* 패 그리기 */
  function tile(id, as) {
    const d = document.createElement('div');
    if (R.isWild(id)) {
      d.className = 'tile w'; d.innerHTML = '<svg viewBox="0 0 48 48"><use href="#crane"/></svg>' + (as ? `<i>${as}</i>` : '');
      d.setAttribute('aria-label', '학' + (as ? ' ' + as : ''));
    } else {
      const s = R.suitOf(id), n = R.numOf(id);
      d.className = 'tile k' + s; d.innerHTML = `<b>${n}</b><svg><use href="#s${s}"/></svg>`;
      d.setAttribute('aria-label', R.SUITS[s] + ' ' + n);
    }
    d.dataset.id = id;
    return d;
  }
  const sorted = h => h.slice().sort((a, b) => R.isWild(a) - R.isWild(b) ||
    (cfg.sort === 'num' ? R.numOf(a) - R.numOf(b) || R.suitOf(a) - R.suitOf(b) : R.suitOf(a) - R.suitOf(b) || R.numOf(a) - R.numOf(b)) || a - b);

  function begin() {
    work = { table: g.table.map(s => s.slice()), hand: g.players[0].hand.slice() };
    sel.clear(); undo = []; tip = null;
    const w = load('work', null);
    let keep = 0;
    if (w && w.work && w.seed === g.seed && w.n === g.n) {
      const a = w.work.table.flat().concat(w.work.hand), b = g.table.flat().concat(g.players[0].hand);
      if (a.length === b.length && new Set(a.concat(b)).size === b.length) { work = w.work; undo = w.undo || []; keep = w.left; }
    }
    startClock(keep);
  }

  /* 내 차례 시간 제한. 안내 창이 열려 있거나 앱이 가려지면 멈춘다 */
  function stopClock() { clearInterval(tick); $('clock').hidden = true; }
  function showClock() { $('clock').hidden = false; $('clock').textContent = left; $('clock').classList.toggle('hurry', left <= 10); $('clock').setAttribute('aria-label', `남은 시간 ${left}초`); }
  function startClock(keep) {
    stopClock(); if (!cfg.timer) return;
    left = keep > 0 && keep <= cfg.timer ? keep : cfg.timer; showClock();
    tick = setInterval(() => {
      if (!$('sheet').hidden || document.hidden) return;
      left--; showClock();
      if (left > 0 && left <= 5) clack(1, 2000);
      if (left <= 0) timeUp();
    }, 1000);
  }
  function timeUp() {
    stopClock(); if (!mine()) return;
    if (drag) { if (drag.ghost) drag.ghost.remove(); drag = null; }
    document.querySelectorAll('.over').forEach(o => o.classList.remove('over'));
    drawOne('시간이 다 됐어요. ');
  }
  function drawOne(pre) {
    fresh.clear(); sel.clear(); tip = null;
    const id = R.draw(g);
    if (id !== null) { fresh.add(id); from = 'pile'; note = pre + '한 장 뽑았어요'; } else note = pre + '차례를 넘겼어요';
    addLog(id !== null ? '나: 한 장 뽑음' : '나: 넘김');
    clack(1, 600); next();
  }
  const state = () => R.checkTurn(g.table, work.table, g.players[0].hand, g.players[0].opened);
  const changed = () => work.hand.length !== g.players[0].hand.length || JSON.stringify(work.table) !== JSON.stringify(g.table);

  function render() {
    const old = {};
    document.querySelectorAll('#table .tile,#hand .tile').forEach(e => { old[e.dataset.id] = e.getBoundingClientRect(); });
    saveWork();
    const my = mine(), T = my ? work.table : g.table, H = my ? work.hand : g.players[0].hand;
    $('foes').innerHTML = '';
    g.players.slice(1).forEach((p, i) => {
      const d = document.createElement('div');
      d.className = 'foe' + (g.turn === i + 1 && !g.over ? ' now' : '') + (p.hand.length < 4 ? ' few' : '') + (p.opened ? '' : ' wait');
      d.innerHTML = `<b>${p.name}</b><span>${p.hand.length}장${p.opened || g.players.length > 3 ? '' : ', 등록 전'}</span>`;
      $('foes').append(d);
    });
    $('pile').innerHTML = `남은 패<b>${g.pile.length}</b>`;
    $('log').textContent = (g.log || []).join(', ');

    const box = $('table'), had = new Set(g.table.flat()); box.innerHTML = '';
    const own = my ? R.owners(g.table, g.own, T, 0) : (g.own || []), zones = {};
    const zone = o => {
      if (!zones[o]) { const z = zones[o] = document.createElement('div'); z.className = 'zone' + (o ? '' : ' me'); if (!o) z.innerHTML = '<h4>내 조합</h4>'; else z.setAttribute('aria-label', g.players[o].name + ' 조합'); }
      return zones[o];
    };
    T.forEach((s, i) => {
      const e = R.evalSet(s), d = document.createElement('div');
      d.className = 'set' + (e ? '' : ' bad') + (my && s.some(x => !had.has(x)) ? ' new' : '');
      d.dataset.set = i;
      (e ? e.ids : sorted(s)).forEach((id, k) => {
        const t = tile(id, e && e.nums[k]);
        if (sel.has(id)) t.classList.add('sel');
        if (fresh.has(id)) t.classList.add('fresh');
        d.append(t);
      });
      zone(own[i] || 0).append(d);
    });
    if (my && sel.size) { const d = document.createElement('div'); d.className = 'drop'; d.textContent = '여기에 새 조합'; zone(0).append(d); }
    else if (!T.length) { const d = document.createElement('div'); d.className = 'empty'; d.innerHTML = '아직 놓인 패가 없어요<br>패를 골라 여기를 누르세요'; box.append(d); }

    if (T.length) { const c = document.createElement('div'); c.className = 'cols'; g.players.forEach((p, o) => { if (o) c.append(zone(o)); }); box.append(c); }
    if (zones[0]) box.append(zones[0]);

    const hand = $('hand'); hand.innerHTML = '';
    sorted(H).forEach(id => {
      const t = tile(id);
      if (sel.has(id)) t.classList.add('sel');
      if (tip && tip.played.includes(id)) t.classList.add('tip');
      if (fresh.has(id)) t.classList.add('fresh');
      hand.append(t);
    });
    fit(H.length);

    const st = my && state();
    let m = note;
    if (my && changed()) m = st.ok ? (g.players[0].opened ? '모두 맞아요. 차례를 마칠 수 있어요' : `합 ${sumNew()}, 등록할 수 있어요`) : st.msg;
    $('msg').textContent = m;
    $('done').textContent = my && changed() ? '차례 마치기' : g.pile.length ? '한 장 뽑기' : '넘기기';
    $('done').disabled = !my || (changed() && !st.ok);
    $('undo').disabled = !my || !undo.length;
    $('reset').disabled = !my || !changed();
    $('hint').disabled = !my;
    $('hint').textContent = tip ? '대신 놓기' : '힌트';
    $('sort').textContent = cfg.sort === 'num' ? '무늬순' : '숫자순';

    /* 패가 있던 자리에서 새 자리로 미끄러지듯 이동 */
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const src = from === null ? null : (from === 'pile' ? $('pile') : $('foes').children[from - 1]).getBoundingClientRect();
    let k = 0; const sp = SPEED[cfg.speed];
    document.querySelectorAll('#table .tile,#hand .tile').forEach(e => {
      const a = old[e.dataset.id] || (Object.keys(old).length && src); if (!a) return;
      const b = e.getBoundingClientRect(), x = a.left - b.left, y = a.top - b.top;
      if (Math.abs(x) + Math.abs(y) < 3) return;
      e.animate([{ transform: `translate(${x}px,${y}px)`, zIndex: 9 }, { transform: 'none', zIndex: 9 }], { duration: old[e.dataset.id] ? 220 : sp.fly, delay: old[e.dataset.id] ? 0 : k++ * sp.step, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.3,1)' });
    });
    from = null;
  }
  const sumNew = () => { const v = new Set(g.table.flat()); return work.table.filter(s => !s.some(i => v.has(i))).reduce((a, s) => a + R.evalSet(s).value, 0); };
  function fit(n) {
    const W = $('tray').clientWidth, rows = n <= 20 ? 2 : n <= 33 ? 3 : 4, c = Math.max(8, Math.ceil(n / rows));
    $('hand').style.setProperty('--w', Math.max(22, Math.min(50, Math.floor((W - (c - 1) * 4) / c))) + 'px');
    const box = $('table');
    for (let w = innerWidth > 700 ? 46 : 38; w >= 22; w -= 2) { box.style.setProperty('--w', w + 'px'); if (box.scrollHeight <= box.clientHeight) break; }
  }
  /* 최근 진행 3개 */
  function addLog(t) { g.log = (g.log || []).concat(t).slice(-3); }
  function say(t) { note = t; $('msg').textContent = t; }

  /* 패 옮기기: to = 조합 번호 | 'new' | 'hand' */
  function move(ids, to) {
    const base = new Set(g.table.flat()), opened = g.players[0].opened;
    if (!opened && (ids.some(i => base.has(i)) || (typeof to === 'number' && work.table[to].some(i => base.has(i)))))
      { sel.clear(); render(); return say(`바닥 패는 첫 등록(합 ${R.OPEN_MIN}) 뒤에 쓸 수 있어요`); }
    if (to === 'hand') { ids = ids.filter(i => !base.has(i) && !work.hand.includes(i)); if (!ids.length) { sel.clear(); render(); return say('바닥에 있던 패는 손으로 가져올 수 없어요'); } }
    if (typeof to === 'number' && ids.every(i => work.table[to].includes(i))) { sel.clear(); return render(); }
    undo.push(JSON.stringify(work));
    const target = typeof to === 'number' ? work.table[to] : null;
    work.table.forEach((s, i) => { if (s !== target) work.table[i] = s.filter(x => !ids.includes(x)); });
    work.hand = work.hand.filter(x => !ids.includes(x));
    if (target) ids.forEach(i => { if (!target.includes(i)) target.push(i); });
    else if (to === 'new') work.table.push(ids.slice());
    else work.hand.push(...ids);
    work.table = work.table.filter(s => s.length);
    sel.clear(); tip = null; fresh.clear(); note = ''; clack(1); render();
  }

  /* 누르기와 끌기 */
  let drag = null;
  const targetAt = (x, y) => {
    const e = document.elementFromPoint(x, y); if (!e) return null;
    const s = e.closest('.set'); if (s) return +s.dataset.set;
    if (e.closest('#table')) return 'new';
    return e.closest('#tray') ? 'hand' : null;
  };
  $('game').addEventListener('pointerdown', e => {
    if (!mine() || drag || !e.target.closest('#table,#tray')) return;
    const t = e.target.closest('.tile');
    drag = { x: e.clientX, y: e.clientY, pid: e.pointerId, id: t ? +t.dataset.id : null, el: t };
  });
  addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 9) return;
      if (drag.id === null) { drag = null; return; }
      drag.ids = sel.has(drag.id) ? [...sel] : [drag.id];
      const w = drag.el.offsetWidth, d = document.createElement('div');
      d.className = 'ghost'; d.style.setProperty('--w', w + 'px');
      drag.ids.forEach(i => { d.append(tile(i)); const o = document.querySelector(`#game .tile[data-id="${i}"]`); if (o) o.classList.add('dragging'); });
      document.body.append(d); drag.ghost = d; drag.w = w;
    }
    /* 손가락에 가리지 않게 조금 위에 띄운다 */
    drag.ghost.style.left = e.clientX - drag.w * drag.ids.length / 2 + 'px';
    drag.ghost.style.top = e.clientY - drag.w * (e.pointerType === 'touch' ? 1.7 : .7) + 'px';
    document.querySelectorAll('.over').forEach(o => o.classList.remove('over'));
    const to = targetAt(e.clientX, e.clientY);
    if (typeof to === 'number') document.querySelector(`.set[data-set="${to}"]`).classList.add('over');
    else if (to === 'hand') $('hand').classList.add('over');
  });
  function drop(e, cancel) {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag; drag = null;
    document.querySelectorAll('.over').forEach(o => o.classList.remove('over'));
    if (d.ghost) {
      d.ghost.remove();
      const to = cancel ? null : targetAt(e.clientX, e.clientY);
      if (to === null || (to === 'hand' && d.ids.every(i => work.hand.includes(i)))) return render();
      return move(d.ids, to);
    }
    if (cancel) return;
    const to = targetAt(d.x, d.y);
    if (d.id !== null) {
      const inSet = typeof to === 'number' && work.table[to];
      if (sel.size && inSet && !inSet.some(i => sel.has(i))) return move([...sel], to);
      if (inSet && !g.players[0].opened && inSet.some(i => g.table.flat().includes(i))) return say(`바닥 패는 첫 등록(합 ${R.OPEN_MIN}) 뒤에 쓸 수 있어요`);
      sel.has(d.id) ? sel.delete(d.id) : sel.add(d.id);
      clack(1, 900); return render();
    }
    if (sel.size && to !== null) {
      if (to === 'hand' && [...sel].every(i => work.hand.includes(i))) { sel.clear(); return render(); }
      move([...sel], to);
    }
  }
  addEventListener('pointerup', e => drop(e, false));
  addEventListener('pointercancel', e => drop(e, true));

  /* 차례 진행 */
  function next() {
    clearTimeout(timer); stopClock(); g.n = (g.n || 0) + (resumed ? 0 : 1); resumed = false; saveGame();
    const extra = flying * SPEED[cfg.speed].step; flying = 0;
    if (g.over) { work = null; render(); timer = setTimeout(result, 1000 + extra); return; }
    if (g.turn === 0) { begin(); return render(); }
    work = null; render();
    timer = setTimeout(() => {
      const who = g.turn, p = g.players[who], mv = R.findMove(g.table, p.hand, p.opened, g.level);
      const wasOpen = p.opened, had = g.pile.length;
      if (mv && R.commit(g, mv.table).ok) {
        fresh = new Set(mv.played); from = who; flying = mv.played.length; clack(mv.played.length);
        note = `${p.name}: ${mv.played.length}장 놓음${wasOpen ? '' : ' (첫 등록)'}`;
      } else { R.draw(g); fresh.clear(); note = `${p.name}: ${had ? '한 장 뽑음' : '넘김'}`; clack(1, 600); }
      addLog(note); next();
    }, SPEED[cfg.speed].think + extra);
  }
  $('done').onclick = () => {
    if (!mine()) return;
    fresh.clear();
    if (changed()) {
      const c = R.commit(g, work.table); if (!c.ok) return say(c.msg);
      note = `${c.played.length}장 놓았어요`; addLog(`나: ${c.played.length}장 놓음`); clack(c.played.length);
    } else return drawOne('');
    sel.clear(); tip = null; next();
  };
  $('undo').onclick = () => { if (mine() && undo.length) { work = JSON.parse(undo.pop()); sel.clear(); tip = null; note = ''; render(); } };
  $('reset').onclick = () => {
    if (!mine() || !undo.length) return;
    undo.push(JSON.stringify(work)); work = { table: g.table.map(s => s.slice()), hand: g.players[0].hand.slice() };
    sel.clear(); tip = null; note = '이번 차례를 처음으로 돌렸어요'; render();
  };
  $('sort').onclick = () => { cfg.sort = cfg.sort === 'num' ? 'suit' : 'num'; store('cfg', cfg); render(); };
  $('hint').onclick = () => {
    if (!mine() || Date.now() - hintAt < 400) return;
    hintAt = Date.now();
    if (tip) { const t = tip; undo.push(JSON.stringify(work)); work = { table: t.table, hand: t.hand }; tip = null; sel.clear(); note = ''; clack(t.played.length); return render(); }
    if (changed()) { undo.push(JSON.stringify(work)); work = { table: g.table.map(s => s.slice()), hand: g.players[0].hand.slice() }; }
    sel.clear();
    tip = R.findMove(g.table, g.players[0].hand, g.players[0].opened, 'hard');
    note = tip ? `분홍 테두리 ${tip.played.length}장을 놓을 수 있어요` : '찾은 수가 없어요. 한 장 뽑으세요';
    render();
  };

  /* 안내 창 */
  let onClose = null;
  function sheet(html, acts, close) {
    $('panel').innerHTML = html; onClose = close === undefined ? () => {} : close;
    acts.forEach(([label, fn, main]) => { const b = document.createElement('button'); b.className = 'btn' + (main ? ' main' : ''); b.textContent = label; b.onclick = () => { hide(); fn && fn(); }; $('panel').append(b); });
    $('sheet').hidden = false; $('panel').scrollTop = 0;
  }
  const hide = () => { $('sheet').hidden = true; };
  $('sheet').onclick = e => { if (e.target === $('sheet') && onClose) { hide(); onClose(); } };
  function rules(after) {
    const ex = a => `<div class="ex">${a.map(([i, n]) => tile(i, n).outerHTML).join('')}</div>`, t = (s, n) => [s * 12 + n - 1];
    sheet(`<h2>놀이 방법</h2><p>손에 든 패 ${R.START_HAND}장을 가장 먼저 다 내려놓으면 이깁니다.</p>
      <h3>같은 숫자, 다른 무늬 3~4장</h3>${ex([t(0, 7), t(1, 7), t(3, 7)])}
      <h3>같은 무늬, 이어지는 숫자 3장 이상</h3>${ex([t(2, 4), t(2, 5), t(2, 6), t(2, 7)])}
      <h3>해넘이: 12 다음은 다시 1</h3>${ex([t(1, 11), t(1, 12), t(1, 1)])}
      <h3>학은 어떤 패든 대신해요</h3>${ex([t(0, 8), [96, 9], t(0, 10)])}
      <p><b>첫 등록</b>은 손패만으로 합 ${R.OPEN_MIN} 이상이어야 합니다. 그다음 차례부터는 바닥의 조합을 나누고 다시 이어도 됩니다. 차례를 마칠 때 바닥이 모두 맞으면 됩니다. 이름 칸이 점선인 상대는 아직 첫 등록 전입니다.</p>
      <p>놓을 것이 없으면 한 장 뽑고 차례가 넘어갑니다. 더미가 비고 모두 넘기면 남은 숫자의 합이 가장 작은 사람이 이깁니다. 학은 20으로 셉니다.</p>
      <p><b>조작</b>: 패를 눌러 고른 뒤 놓을 곳을 누르거나, 바로 끌어다 놓으세요.</p>`, [['알겠어요', after, true]], after);
  }
  function result() {
    const o = g.over, won = o.winner === 0;
    if (!g.counted) {
      g.counted = true; stat.play++;
      if (won) { stat.win++; stat.run++; stat.best = Math.max(stat.best, stat.run); } else stat.run = 0;
      store('stat', stat); ['game', 'prev', 'work'].forEach(k => store(k, null));
    }
    const title = won ? '이겼습니다' : o.winner < 0 ? '비겼습니다' : `${g.players[o.winner].name}, 승리`;
    sheet(`<h2>${title}</h2><p>${o.how === 'out' ? '손패를 모두 비웠습니다.' : '더미가 비어 남은 숫자의 합으로 가렸습니다.'}</p>
      <table>${g.players.map((p, i) => `<tr><td>${p.name}</td><td>${p.hand.length}장, 합 ${o.left[i]}</td></tr>`).join('')}</table>
      <p>${stat.play}판 중 ${stat.win}승, 최고 ${stat.best}연승</p>`, [['한 판 더', start, true], ['처음 화면', home]], null);
  }
  function settings() {
    const row = (k, name, opts) => `<div class="opt"><span>${name}</span><div class="seg" role="group" aria-label="${name}">${opts.map(([v, t]) => `<button data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div></div>`;
    sheet('<h2>설정</h2>' + row('timer', '내 차례 시간 제한', [[0, '없음'], [30, '30초'], [60, '60초'], [90, '90초']]) +
      row('speed', '상대가 놓는 속도', [['slow', '느리게'], ['normal', '보통'], ['fast', '빠르게']]) +
      row('sound', '소리', [[1, '켜기'], [0, '끄기']]), [['닫기', null, true]]);
    const was = cfg.timer, bs = [...$('panel').querySelectorAll('.seg button')];
    const paint = () => bs.forEach(b => { const on = String(+cfg[b.dataset.k] || (b.dataset.k === 'speed' ? cfg.speed : 0)) === b.dataset.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    bs.forEach(b => { b.onclick = () => {
      const { k, v } = b.dataset; cfg[k] = k === 'speed' ? v : k === 'sound' ? v === '1' : +v;
      store('cfg', cfg); paint(); if (k === 'sound') clack(2);
      if (k === 'timer' && work && mine() && cfg.timer !== was) startClock();
    }; });
    paint();
  }
  $('setHome').onclick = settings;
  $('menu').onclick = () => sheet(`<h2>메뉴</h2><p>판 #${g.seed || 0}</p>`, [['계속하기', null, true], ['놀이 방법', () => rules()],
    ['설정', settings], ['처음 화면으로', home]]);

  function home() {
    saveWork(); clearTimeout(timer); stopClock(); work = null; drag = null; flying = 0;
    if (g && g.over) g = null;
    $('game').hidden = true; $('home').hidden = false;
    $('resume').hidden = !g; $('start').className = 'btn' + (g ? '' : ' main');
    $('stat').textContent = stat.play ? `${stat.play}판 중 ${stat.win}승, 최고 ${stat.best}연승` : '';
    [['segCnt', cfg.cnt], ['segLvl', cfg.level]].forEach(([id, v]) => [...$(id).children].forEach(b => { b.classList.toggle('on', b.dataset.v === String(v)); b.setAttribute('aria-pressed', b.dataset.v === String(v)); }));
  }
  function open() { $('home').hidden = true; $('game').hidden = false; next(); }
  function start() {
    const go = () => {
      const seed = Date.now() % 1e9, rnd = rng(seed);
      ['game', 'prev', 'work'].forEach(k => store(k, null));
      g = R.newGame(NAMES.slice(0, cfg.cnt + 1), cfg.level, Math.floor(rnd() * (cfg.cnt + 1)), rnd); g.seed = seed;
      fresh.clear(); note = g.turn === 0 ? '먼저 시작하세요' : `${g.players[g.turn].name}부터 시작해요`; open();
    };
    if (cfg.seen) go(); else { cfg.seen = true; store('cfg', cfg); rules(go); }
  }
  $('segCnt').onclick = e => { if (e.target.dataset.v) { cfg.cnt = +e.target.dataset.v; store('cfg', cfg); home(); } };
  $('segLvl').onclick = e => { if (e.target.dataset.v) { cfg.level = e.target.dataset.v; store('cfg', cfg); home(); } };
  $('start').onclick = () => g ? sheet('<h2>새로 시작할까요?</h2><p>하던 판은 사라집니다.</p>', [['새 판 시작', start, true], ['그만두기']]) : start();
  $('resume').onclick = () => { note = '이어서 합니다'; fresh.clear(); resumed = true; open(); };
  $('ver').textContent = '버전 ' + APP_VERSION;
  $('ver').onclick = () => sheet('<h2>업데이트 기록</h2>' + APP_LOG.map(([v, d, t]) => `<h3>${v} (${d})</h3><p>${t}</p>`).join(''), [['닫기', null, true]]);
  addEventListener('pagehide', saveWork);
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveWork(); });
  $('howHome').onclick = () => rules();
  addEventListener('resize', () => { if (g && !$('game').hidden) render(); });

  /* 첫 화면의 매화 가지 자개 무늬 */
  const fl = (x, y, r) => [0, 1, 2, 3, 4].map(k => { const a = (k * 72 - 90) * Math.PI / 180; return `<circle cx="${x + Math.cos(a) * r}" cy="${y + Math.sin(a) * r}" r="${r * .78}"/>`; }).join('') + `<circle cx="${x}" cy="${y}" r="${r * .32}" fill="#0d0a0b"/>`;
  $('branch').innerHTML = `<circle cx="292" cy="108" r="62" fill="url(#nacre)" opacity=".92"/>
    <g fill="none" stroke="url(#nacre)" stroke-linecap="round"><path stroke-width="8" d="M-10 330C60 310 92 262 150 236S236 206 262 158"/><path stroke-width="5" d="M92 276C104 232 88 196 112 150"/><path stroke-width="4" d="M176 226C222 244 262 236 312 250"/></g>
    <g fill="url(#nacre)">${fl(112, 142, 14)}${fl(97, 205, 10)}${fl(160, 232, 17)}${fl(318, 251, 13)}${fl(246, 241, 9)}${fl(40, 312, 12)}</g><g fill="#a3202f"><circle cx="262" cy="156" r="7"/><circle cx="284" cy="238" r="5"/><circle cx="104" cy="176" r="5"/></g>`;
  home();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
