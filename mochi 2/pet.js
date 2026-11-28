// Mochi's body and behaviour. One timer at a time, nothing runs while the tab is hidden.
var MochiPet = (() => {
  const SIZE = 48;
  const art = `<svg viewBox="0 0 64 64" aria-hidden="true"><g class="all">
    <g class="legs" stroke="#7048e8" stroke-width="6" stroke-linecap="round"><path class="leg l" d="M25 56v6"/><path class="leg r" d="M39 56v6"/></g>
    <g class="arms" stroke="#7048e8" stroke-width="5" stroke-linecap="round" fill="none">
      <g class="a-down"><path d="M13 40q-7 3-6 9"/><path d="M51 40q7 3 6 9"/></g>
      <g class="a-up"><path d="M15 32Q5 20 17 3"/><path d="M49 32Q59 20 47 3"/></g>
      <g class="a-wave"><path d="M13 40q-7 3-6 9"/><path class="waver" d="M51 35q10-3 9-15"/></g>
      <g class="a-hold"><path d="M48 36q10-3 15-2"/><path d="M46 46q9 3 17 0"/></g></g>
    <circle cx="32" cy="38" r="21" fill="#9775fa" stroke="#7048e8" stroke-width="2"/>
    <g class="sprout"><path d="M32 17V9" stroke="#2b8a3e" stroke-width="3" fill="none"/><path d="M32 10C25 2 18 6 19 9c4 5 10 4 13 1Z" fill="#69db7c"/><path d="M32 10c5-7 13-5 12-2-3 5-9 5-12 2Z" fill="#40c057"/></g>
    <g class="face">
      <g class="open"><g class="eyes" fill="#231942"><circle cx="24" cy="35" r="3.6"/><circle cx="40" cy="35" r="3.6"/></g><g fill="#fff"><circle cx="25.3" cy="33.7" r="1.2"/><circle cx="41.3" cy="33.7" r="1.2"/></g></g>
      <g class="shut" stroke="#231942" stroke-width="2.2" fill="none" stroke-linecap="round"><path d="M20 35q4 3 8 0M36 35q4 3 8 0"/></g>
      <path class="smile" d="M28 43q4 4 8 0" stroke="#231942" stroke-width="2" fill="none" stroke-linecap="round"/>
      <ellipse class="gasp" cx="32" cy="45" rx="3" ry="3.8" fill="#231942"/>
      <g fill="#faa2c1" opacity=".8"><circle cx="19" cy="42" r="3"/><circle cx="45" cy="42" r="3"/></g></g>
    <circle class="ball" cx="56" cy="20" r="4" fill="#ffd43b"/></g></svg>`;

  const css = `
    .critter{width:${SIZE}px;height:${SIZE}px;position:fixed;left:0;top:0}
    .critter .body{display:block;width:100%;height:100%;position:relative}
    .critter svg{width:100%;height:100%;overflow:visible;display:block}
    .critter .flip{display:block;width:100%;height:100%}
    .critter.left .flip{transform:scaleX(-1)}
    .a-up,.a-wave,.a-hold,.shut,.gasp,.ball{display:none}
    .eyes{transform-origin:32px 35px;animation:blink 5.5s infinite}
    .open{transition:transform .2s}
    .sprout{transform-origin:32px 17px}
    .emote{position:absolute;left:34px;top:-14px;font:700 14px system-ui;color:#7048e8;text-shadow:0 0 3px #fff,0 0 3px #fff;pointer-events:none;white-space:nowrap}
    .emote:empty{display:none}
    [data-pose=idle] .body{animation:breathe 3.5s ease-in-out infinite}
    [data-pose=walk] .body{animation:waddle .36s ease-in-out infinite}
    [data-pose=walk] .leg{animation:step .36s ease-in-out infinite}
    [data-pose=walk] .leg.r,[data-pose=sit] .leg.r,[data-pose=lie] .leg.r{animation-delay:-.18s}
    [data-pose=wave] .a-down,[data-pose=hang] .a-down,[data-pose=hold] .a-down{display:none}
    [data-pose=wave] .a-wave{display:inline}
    .waver{transform-origin:51px 35px;animation:waver .45s ease-in-out infinite}
    [data-pose=look] .open{animation:lookaround 2.4s ease-in-out}
    [data-pose=juggle] .ball{display:inline;animation:juggle .8s ease-in-out infinite}
    [data-pose=stretch] .body{animation:stretch 1.6s ease-in-out}
    [data-pose=hop] .body{animation:hop .55s ease-out 2}
    [data-pose=spin] .body{animation:spin .6s ease-in-out}
    [data-pose=startled] .smile{display:none}
    [data-pose=startled] .gasp{display:inline}
    [data-pose=startled] .body{animation:startle .45s ease-out}
    [data-pose=sleep] .body,[data-pose=lie] .body{rotate:-90deg}
    [data-pose=sleep] .body{translate:0 7px;animation:snooze 3s ease-in-out infinite}
    [data-pose=sleep] .open{display:none}
    [data-pose=sleep] .shut{display:inline}
    [data-pose=sleep] .emote{left:4px;top:-8px;animation:zzz 2.4s ease-in-out infinite}
    [data-pose=lie] .leg{transform-origin:32px 56px;animation:kick 1.1s ease-in-out infinite}
    [data-pose=sit] .leg{transform-origin:32px 54px;animation:kick .9s ease-in-out infinite}
    [data-pose=sit] .body{animation:rock 2.8s ease-in-out infinite}
    [data-pose=hang] .a-up{display:inline}
    [data-pose=hang] .body{transform-origin:50% 3px;animation:swing 2s ease-in-out infinite}
    [data-pose=hold] .a-hold{display:inline}
    [data-pose=hold] .body{animation:heave 1.4s ease-in-out infinite}
    [data-pose=peek] .body{animation:peek 2.6s ease-in-out infinite}
    [data-pose=squash] .body{transform-origin:50% 100%;animation:squash .28s ease-out}
    .still *{animation:none!important}
    @keyframes breathe{50%{transform:translateY(-2px) scale(1.02,.98)}}
    @keyframes blink{0%,95%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
    @keyframes waddle{25%{transform:rotate(-7deg) translateY(-2px)}75%{transform:rotate(7deg) translateY(-2px)}}
    @keyframes step{50%{transform:translateY(-5px)}}
    @keyframes waver{50%{transform:rotate(22deg)}}
    @keyframes lookaround{20%,40%{transform:translateX(-4px)}60%,80%{transform:translateX(4px)}}
    @keyframes juggle{50%{transform:translate(-4px,-22px)}}
    @keyframes stretch{40%,60%{transform:translateY(-6px) scale(.86,1.2)}}
    @keyframes hop{45%{transform:translateY(-16px) scale(.93,1.08)}80%{transform:scale(1.1,.9)}}
    @keyframes spin{to{transform:rotate(360deg)}}
    @keyframes startle{30%{transform:translateY(-14px) scale(.9,1.15)}}
    @keyframes snooze{50%{transform:scale(1.04,1.03)}}
    @keyframes zzz{from{translate:0 4px;opacity:.2}to{translate:6px -8px;opacity:1}}
    @keyframes kick{50%{transform:rotate(18deg)}}
    @keyframes rock{50%{transform:rotate(6deg)}}
    @keyframes swing{0%,100%{transform:rotate(-12deg)}50%{transform:rotate(12deg)}}
    @keyframes heave{50%{transform:translateX(3px) rotate(7deg)}}
    @keyframes peek{0%,100%{transform:translateX(-12px) rotate(-8deg)}35%,70%{transform:translateX(3px) rotate(10deg)}}
    @keyframes squash{35%{transform:scale(1.3,.7)}70%{transform:scale(.9,1.1)}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;

  const pick = (list, not) => { const c = list.filter(x => x !== not); return c[Math.floor(Math.random() * c.length)] ?? list[0]; };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  const calmMotion = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

  function make(tag, className) {
    const n = document.createElement(tag);
    n.className = 'critter ' + className;
    n.innerHTML = `<span class="body"><span class="flip">${art}</span></span><span class="emote"></span>`;
    n.dataset.pose = 'idle';
    return n;
  }
  const pose = (n, name, emote = '') => {
    n.dataset.pose = 'none'; void n.offsetWidth; // restart one-off animations
    n.dataset.pose = name; n.querySelector('.emote').textContent = emote;
  };

  // Moves along the bottom edge and does small things.
  function life(el) {
    let x = innerWidth - SIZE - 14, y = innerHeight - SIZE - 6, mode = 'playful', timer = 0, move = null, last = '', reactAt = 0, lastReact = '', dodgedAt = 0, active = Date.now();
    const floor = () => innerHeight - SIZE - 6;
    const set = (nx, ny) => { x = clamp(nx, 4, innerWidth - SIZE - 4); y = clamp(ny, 4, floor()); el.style.transform = `translate(${x}px,${y}px)`; };
    const where = () => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top }; };
    const halt = () => { if (move) { const p = where(); move.cancel(); move = null; set(p.x, p.y); } };

    function go(nx, ny, then, speed = 70, name = 'walk') {
      halt();
      nx = clamp(nx, 4, innerWidth - SIZE - 4);
      const from = `translate(${x}px,${y}px)`, ms = clamp(Math.hypot(nx - x, ny - y) / speed * 1000, 150, 5000);
      el.classList.toggle('left', nx < x);
      set(nx, ny);
      if (calmMotion() || !el.animate) return then?.();
      pose(el, name);
      const a = (move = el.animate([{ transform: from }, { transform: el.style.transform }], { duration: ms, easing: 'ease-in-out' }));
      a.onfinish = () => { move = null; el.classList.remove('left'); then?.(); };
    }
    function schedule(ms, fn = next) {
      clearTimeout(timer);
      if (mode !== 'still' && !document.hidden && !el.hidden) timer = setTimeout(fn, ms);
    }
    function rest(name, ms, emote) { pose(el, name, emote); schedule(ms); }
    function sleep() {
      const corner = x < innerWidth / 2 ? 6 : innerWidth - SIZE - 10;
      go(corner, floor(), () => { pose(el, 'sleep', 'z z'); clearTimeout(timer); });
    }
    function next() {
      if (Date.now() - active > 45000) return sleep();
      const acts = mode === 'calm' ? ['idle', 'look', 'stretch', 'idle'] : ['walk', 'walk', 'idle', 'look', 'wave', 'juggle', 'stretch', 'sit', 'hop'];
      const act = (last = pick(acts, last));
      if (act === 'walk') return go(clamp(x + (Math.random() - 0.5) * 420, 6, innerWidth - SIZE - 6), floor(), () => rest('idle', 2500));
      const emote = { juggle: '', wave: 'hi!', hop: '♪' }[act] || '';
      pose(el, act, emote);
      schedule(3000, () => rest('idle', 3000 + Math.random() * 5000));
    }
    function wake() {
      active = Date.now();
      if (el.dataset.pose === 'sleep' && mode !== 'still') rest('stretch', 2000, 'oh!');
    }
    // A different answer each time the cursor comes near.
    function react() {
      if (Date.now() - reactAt < 2500 || mode === 'still' || move) return;
      reactAt = Date.now(); active = Date.now();
      const r = (lastReact = pick(mode === 'calm' ? ['wave', 'look', 'hop'] : ['wave', 'startled', 'spin', 'hop', 'dodge', 'look'], lastReact));
      if (r === 'dodge' && Date.now() - dodgedAt > 30000) {
        dodgedAt = Date.now();
        // Step aside once, then stay put so it can still be clicked.
        const dir = x > innerWidth / 2 ? -1 : 1;
        return go(x + dir * 80, floor(), () => rest('wave', 2500, 'hehe'), 220);
      }
      pose(el, r, { wave: 'hey!', startled: '!', spin: 'wheee', hop: '♥', look: '?' }[r]);
      schedule(2200, () => rest('idle', 3000));
    }
    set(x, y);
    el.addEventListener('pointerenter', () => { halt(); if (el.dataset.pose !== 'sleep') pose(el, 'wave', 'click me'); schedule(2000); });

    return {
      get x() { return x; }, get y() { return y; },
      setMode(m) { mode = m; el.classList.toggle('still', m === 'still'); clearTimeout(timer); halt(); set(x, y); pose(el, 'idle'); schedule(2500); },
      pause() { clearTimeout(timer); halt(); },
      resume() { active = Date.now(); set(x, y); pose(el, 'idle'); schedule(2000); },
      drag(nx, ny) { halt(); clearTimeout(timer); set(nx, ny); pose(el, 'hang', 'whoa'); },
      drop() { if (mode === 'playful') go(x, floor(), () => { pose(el, 'squash'); schedule(900, () => rest('idle', 2500)); }, 600, 'startled'); else rest('idle', 2500); },
      // While the user types, nap quietly in place.
      quiet() { active = Date.now(); halt(); if (el.dataset.pose !== 'sleep') pose(el, 'sleep'); schedule(4000); },
      near(px, py) {
        if (el.dataset.pose === 'sleep') { if (Math.hypot(px - x - SIZE / 2, py - y - SIZE / 2) < 70) wake(); return; }
        active = Date.now();
        const d = Math.hypot(px - x - SIZE / 2, py - y - SIZE / 2);
        if (d < 95 && d > 45) react();
      },
      resize() { halt(); set(x, mode === 'playful' ? floor() : y); },
    };
  }

  // Poses around a selected word. Positions use the 48px character box.
  function spots(r) {
    const mid = r.left + r.width / 2 - SIZE / 2, list = [];
    const add = (name, x, y, flip = false) => list.push({ name, x: clamp(x, 2, innerWidth - SIZE - 2), y: clamp(y, 2, innerHeight - SIZE - 2), flip });
    if (r.bottom + 50 < innerHeight) {
      add('hang', mid, r.bottom - 3);
      if (r.width > 90) { add('hang', r.left - 8, r.bottom - 3); add('hang', r.right - 40, r.bottom - 3, true); }
    }
    if (r.top > 40) {
      add('lie', mid, r.top - 36);
      add('sit', r.width > 60 ? r.right - 42 : mid, r.top - 45);
      if (r.width > 90) add('sit', r.left - 6, r.top - 45, true);
    }
    if (r.left > 46) add('hold', r.left - 46, r.top + r.height / 2 - 28);
    if (r.right + 46 < innerWidth) { add('hold', r.right - 2, r.top + r.height / 2 - 28, true); add('peek', r.right - 4, r.top + r.height / 2 - 30); }
    if (!list.length) add('hang', mid, r.bottom);
    return list;
  }

  function actor(el) {
    let rect = null, spot = null, lastName = '', lastReact = '', reactAt = 0, timer = 0;
    const put = () => { el.style.transform = `translate(${spot.x}px,${spot.y}px)`; el.classList.toggle('left', spot.flip); };
    function settle(next, from, emote) {
      const start = from || el.style.transform;
      spot = next; lastName = next.name; put(); pose(el, next.name, emote);
      if (!calmMotion() && el.animate && start) {
        pose(el, 'startled');
        el.animate([{ transform: start }, { transform: el.style.transform }], { duration: 230, easing: 'cubic-bezier(.2,1.4,.4,1)' }).onfinish = () => {
          if (spot !== next) return;
          pose(el, 'squash'); clearTimeout(timer); timer = setTimeout(() => pose(el, next.name, emote), 270);
        };
      }
    }
    const choose = () => { const all = spots(rect), names = [...new Set(all.map(s => s.name))], name = pick(names, lastName); return pick(all.filter(s => s.name === name)); };
    return {
      get pose() { return spot?.name; },
      arrive(r, fromX, fromY) { rect = r; el.hidden = false; settle(choose(), `translate(${fromX}px,${fromY}px)`); },
      // Keep the same pose while the page scrolls.
      follow(r) {
        const dx = r.left - rect.left, dy = r.top - rect.top; rect = r;
        spot = { ...spot, x: spot.x + dx, y: spot.y + dy }; put();
      },
      near(px, py) {
        if (!spot || Date.now() - reactAt < 900 || Math.hypot(px - spot.x - SIZE / 2, py - spot.y - SIZE / 2) > 55) return;
        reactAt = Date.now();
        const kind = (lastReact = pick(['switch', 'flee', 'startle', 'spin', 'wave'], lastReact));
        if (kind === 'switch') return settle(choose(), null, '♪');
        if (kind === 'flee') {
          // Jump to whichever spot is farthest from the cursor.
          const far = spots(rect).sort((a, b) => Math.hypot(b.x - px, b.y - py) - Math.hypot(a.x - px, a.y - py))[0];
          return settle(far, null, 'nope!');
        }
        const back = spot;
        pose(el, { startle: 'startled', spin: 'spin', wave: 'wave' }[kind], { startle: 'eek!', spin: 'wheee', wave: 'hi!' }[kind]);
        clearTimeout(timer); timer = setTimeout(() => spot === back && pose(el, back.name), 850);
      },
      leave() { clearTimeout(timer); spot = null; el.hidden = true; el.style.transform = ''; },
    };
  }
  return { SIZE, art, css, make, life, actor, spots };
})();
