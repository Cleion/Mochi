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
    <g class="prop p-pack"><rect x="4" y="30" width="56" height="25" rx="9" fill="#e8590c" stroke="#a63c06" stroke-width="2"/></g>
    <circle cx="32" cy="38" r="21" fill="#9775fa" stroke="#7048e8" stroke-width="2"/>
    <g class="sprout"><path d="M32 17V9" stroke="#2b8a3e" stroke-width="3" fill="none"/><path d="M32 10C25 2 18 6 19 9c4 5 10 4 13 1Z" fill="#69db7c"/><path d="M32 10c5-7 13-5 12-2-3 5-9 5-12 2Z" fill="#40c057"/></g>
    <g class="face">
      <g class="open"><g class="eyes" fill="#231942"><circle cx="24" cy="35" r="3.6"/><circle cx="40" cy="35" r="3.6"/></g><g fill="#fff"><circle cx="25.3" cy="33.7" r="1.2"/><circle cx="41.3" cy="33.7" r="1.2"/></g></g>
      <g class="shut" stroke="#231942" stroke-width="2.2" fill="none" stroke-linecap="round"><path d="M20 35q4 3 8 0M36 35q4 3 8 0"/></g>
      <path class="smile" d="M28 43q4 4 8 0" stroke="#231942" stroke-width="2" fill="none" stroke-linecap="round"/>
      <ellipse class="gasp" cx="32" cy="45" rx="3" ry="3.8" fill="#231942"/>
      <g fill="#faa2c1" opacity=".8"><circle cx="19" cy="42" r="3"/><circle cx="45" cy="42" r="3"/></g></g>
    <g class="prop p-pack" stroke="#a63c06" stroke-width="3.5" fill="none" stroke-linecap="round"><path d="M17 25q-3 15 2 28M47 25q3 15-2 28"/></g>
    <g class="prop p-thumb"><circle cx="56" cy="40" r="10" fill="#fff" stroke="#2b8a3e" stroke-width="2"/><path d="M51 39h3v8h-3zM55 46v-8l3-6q3 0 2 4l-1 2h4q2 1 0 7z" fill="#2b8a3e"/></g>
    <g class="prop p-note"><path d="M37 40h16l6 6v16H37z" fill="#fff3bf" stroke="#e67700" stroke-width="2" stroke-linejoin="round"/><path d="M53 40v6h6M41 50h13M41 56h9" stroke="#e67700" stroke-width="1.8" fill="none"/></g>
    <g class="prop p-tool"><rect x="37" y="36" width="25" height="25" rx="5" fill="#d0ebff" stroke="#1971c2" stroke-width="2"/><path d="M41 40l6 6m0-5v5h-5M58 57l-6-6m0 5v-5h5" stroke="#1971c2" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
    <g class="prop p-tired"><path d="M19 32h10M35 32h10" stroke="#7048e8" stroke-width="5"/><path class="drop" d="M51 21q-6 9 0 10q6-1 0-10z" fill="#74c0fc" stroke="#1971c2"/></g>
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
    [data-pose=lie] .leg{transform-origin:32px 56px;animation:kick 1.1s ease-in-out infinite}
    [data-pose=sit] .leg{transform-origin:32px 54px;animation:kick .9s ease-in-out infinite}
    [data-pose=sit] .body{animation:rock 2.8s ease-in-out infinite}
    [data-pose=hang] .a-up{display:inline}
    [data-pose=hang] .body{transform-origin:50% 3px;animation:swing 2s ease-in-out infinite}
    [data-pose=hold] .a-hold{display:inline}
    [data-pose=hold] .body{animation:heave 1.4s ease-in-out infinite}
    [data-pose=peek] .body{animation:peek 2.6s ease-in-out infinite}
    [data-pose=squash] .body{transform-origin:50% 100%;animation:squash .28s ease-out}
    [data-pose=cling] .a-down{display:none}
    [data-pose=cling] .a-hold{display:inline}
    [data-pose=cling] .body{animation:cling 3s ease-in-out infinite}
    [data-side=l][data-pose=peek] .body{animation-name:peekleft}
    [data-pose=cling] .leg,[data-pose=dangle] .leg{transform-origin:32px 56px;animation:kick 1.6s ease-in-out infinite}
    [data-pose=dangle] .body{rotate:180deg;transform-origin:50% 50%;animation:dangle 2.6s ease-in-out infinite}
    .pal.asleep .open{display:none}
    .pal.asleep .shut{display:inline}
    .pal.asleep .body{animation-duration:5s}
    .prop{display:none}
    [data-prop=pack] .p-pack,[data-prop=thumb] .p-thumb,[data-prop=note] .p-note,[data-prop=tool] .p-tool,[data-prop=tired] .p-tired{display:inline}
    .p-thumb,.p-note,.p-tool{transform-origin:50px 48px;animation:offer .35s ease-out,bob 2.4s .35s ease-in-out infinite}
    .drop{animation:drip 2.2s ease-in infinite}
    [data-prop=tired] .body{animation-duration:6s}
    [data-pose=catch] .a-down{display:none}
    [data-pose=catch] .a-up{display:inline}
    [data-pose=catch] .body{animation:heave .5s ease-in-out infinite}
    [data-pose=catch] .smile{display:none}
    [data-pose=catch] .gasp{display:inline}
    @keyframes offer{from{transform:scale(.2)}60%{transform:scale(1.25)}}
    @keyframes bob{50%{transform:translateY(-3px)}}
    @keyframes drip{0%,30%{transform:none;opacity:1}100%{transform:translateY(9px);opacity:0}}
    .still *{animation:none!important}
    @keyframes cling{50%{transform:translateY(3px)}}
    @keyframes peekleft{0%,100%{transform:translateX(12px) rotate(8deg)}35%,70%{transform:translateX(-3px) rotate(-10deg)}}
    @keyframes dangle{0%,100%{transform:rotate(-9deg)}50%{transform:rotate(9deg)}}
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
    n.innerHTML = `<span class="body"><span class="flip">${art}</span></span>`;
    n.dataset.pose = 'idle';
    return n;
  }
  const pose = (n, name) => {
    n.dataset.pose = 'none'; void n.offsetWidth; // restart one-off animations
    n.dataset.pose = name;
  };

  // Logos or similar marks near the top of this page that Mochi can hold on to.
  function logos() {
    const found = document.querySelectorAll('header img, header svg, [class*="logo" i], [id*="logo" i], img[alt*="logo" i], a[aria-label*="home" i] svg, a[aria-label*="home" i] img');
    return [...found].slice(0, 60).filter(n => {
      const r = n.getBoundingClientRect();
      return r.width >= 20 && r.width <= 320 && r.height >= 14 && r.height <= 120 && r.left >= 0 && r.right <= innerWidth &&
        r.top >= 0 && r.bottom <= Math.min(220, innerHeight * 0.4) && (!n.checkVisibility || n.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
    });
  }

  // Where Mochi lives: stands briefly, then settles on a side or the top and stays there.
  // share(spot) tells other tabs where it is.
  function life(el, share, dropped) {
    let preferred = '', holding = false, mode = 'playful', settleMs = 5000, timer = 0, move = null, x = 0, y = 0;
    let spot = { zone: 'free', style: 'stand', h: 'r', dx: 14, v: 'b', dy: 6 };
    let held = null, reactAt = 0, lastReact = '', lastStyle = '', quietAt = Date.now(), movedAt = Date.now();
    const seenIds = new Set(); // moves this tab already has
    const width = () => document.documentElement.clientWidth || innerWidth;
    const maxX = () => width() - SIZE, maxY = () => innerHeight - SIZE;

    // Spots are measured from the nearest edges, so they match across window sizes.
    function anchor(zone, style, px, py) {
      const h = px + SIZE / 2 < width() / 2 ? 'l' : 'r', v = py + SIZE / 2 < innerHeight / 2 ? 't' : 'b';
      return { zone, style, h, v, dx: Math.round(h === 'l' ? px : maxX() - px), dy: Math.round(v === 't' ? py : maxY() - py) };
    }
    const xy = s => {
      // A peeking Mochi sits partly past the edge; anything else stays on screen.
      const over = s.style === 'peek' ? 18 : 4;
      return [clamp(s.h === 'l' ? s.dx : maxX() - s.dx, -over, maxX() + over), clamp(s.v === 't' ? s.dy : maxY() - s.dy, -4, maxY())];
    };
    const draw = (nx, ny) => { x = nx; y = ny; el.style.transform = `translate(${x}px,${y}px)`; };
    const poseOf = s => ({ stand: 'idle', sit: 'sit', cling: 'cling', peek: 'peek', tophang: 'hang', dangle: 'dangle', logohang: 'hang', logosit: 'sit' })[s.style] || 'idle';
    function wear() {
      el.dataset.side = spot.h;
      // Face the right way: peek into the page, or reach for the wall.
      el.classList.toggle('left', (spot.style === 'peek' && spot.h === 'r') || (spot.style === 'cling' && spot.h === 'l'));
      pose(el, poseOf(spot));
    }
    function halt() {
      if (!move) return;
      const r = el.getBoundingClientRect(); move.cancel(); move = null; draw(r.left, r.top);
    }
    function remember(id) {
      seenIds.add(id);
      if (seenIds.size > 20) seenIds.delete(seenIds.values().next().value);
    }
    function publish() {
      // A logo exists only on its own page, so other tabs use the top edge at the same place.
      const logo = spot.style.startsWith('logo');
      const portable = logo ? { ...spot, style: 'tophang', v: 't', dy: -2 } : spot;
      const id = Date.now() + ':' + Math.random().toString(36).slice(2, 7);
      remember(id);
      share({ ...portable, id });
    }
    function travel(next, quick) {
      halt();
      const from = `translate(${x}px,${y}px)`, ox = x, oy = y;
      spot = next; movedAt = Date.now(); el.classList.remove('asleep');
      const [nx, ny] = xy(spot), distance = Math.hypot(nx - ox, ny - oy);
      draw(nx, ny);
      publish(); // sent at the start, so a quick tab switch already has the destination
      const arrive = () => { move = null; wear(); schedule(); };
      if (calmMotion() || !el.animate || distance < 3) return arrive();
      const walking = !quick && Math.abs(ny - oy) < 12;
      el.dataset.side = spot.h; el.classList.toggle('left', nx < ox);
      pose(el, walking ? 'walk' : 'startled');
      move = el.animate([{ transform: from }, { transform: el.style.transform }],
        { duration: quick ? 220 : clamp(distance / (walking ? 140 : 420) * 1000, 220, 2600), easing: quick ? 'cubic-bezier(.2,1.3,.4,1)' : 'ease-in-out' });
      move.onfinish = arrive;
    }
    function topSpot(px) {
      const marks = logos();
      const options = ['tophang', 'dangle', ...(marks.length ? ['logo', 'logo'] : [])];
      const choice = (lastStyle = pick(options, lastStyle));
      held = null;
      if (choice !== 'logo') return anchor('top', choice, clamp(px, 4, maxX() - 4), -2);
      held = marks[Math.floor(Math.random() * marks.length)];
      const r = held.getBoundingClientRect(), mid = r.left + r.width / 2 - SIZE / 2, onTop = r.top >= 42;
      held.mochiAt = [r.left, r.top];
      return anchor('top', onTop ? 'logosit' : 'logohang', clamp(mid, 0, maxX()), onTop ? r.top - 45 : r.bottom - 3);
    }
    function sideSpot(side, py) {
      const low = py > innerHeight * 0.6;
      const style = (lastStyle = pick(low ? ['sit', 'stand', 'cling', 'peek'] : ['cling', 'peek'], lastStyle));
      held = null;
      const corner = style === 'sit' || style === 'stand';
      const edge = style === 'peek' ? -16 : style === 'cling' ? 0 : 6;
      return anchor(side, style, side === 'left' ? edge : maxX() - edge, corner ? maxY() - (style === 'sit' ? 2 : 6) : clamp(py, 50, maxY() - 8));
    }
    // Close to the top: go up. Otherwise take whichever side is nearer.
    function settle() {
      if (y < innerHeight * 0.2) return travel(topSpot(x));
      // Near the middle, neither side is clearly closer: use the side the user likes.
      const middle = Math.abs(x + SIZE / 2 - width() / 2) < width() * 0.1;
      travel(sideSpot(middle && preferred ? preferred : x + SIZE / 2 < width() / 2 ? 'left' : 'right', y));
    }
    function schedule(ms) {
      clearTimeout(timer);
      if (mode === 'still' || document.hidden || el.hidden) return;
      timer = setTimeout(tick, ms ?? (spot.zone === 'free' ? settleMs : 6000 + Math.random() * 6000));
    }
    function gesture(name, ms = 1800) {
      clearTimeout(timer); pose(el, name);
      timer = setTimeout(() => { wear(); schedule(); }, ms);
    }
    function tick() {
      // With two windows visible, only the focused one leads.
      if (!document.hasFocus()) return schedule(5000);
      if (spot.zone === 'free') return settle();
      // While it offers something, stay where the user can find it.
      if (holding) return schedule();
      if (el.classList.contains('asleep')) return;
      if (Date.now() - quietAt > 45000) { el.classList.add('asleep'); return wear(); }
      // Stay put. Rarely, in playful mode, try another position on the same edge.
      if (mode === 'playful' && Date.now() - movedAt > 40000 && Math.random() < 0.35)
        return travel(spot.zone === 'top' ? topSpot(x) : sideSpot(spot.zone, y));
      if (spot.style === 'stand') return gesture(pick(['look', 'stretch', 'juggle', 'wave', 'hop']));
      if (spot.style === 'peek' || spot.style === 'sit') { if (Math.random() < 0.4) return gesture('wave', 1400); }
      schedule();
    }
    function wake() { quietAt = Date.now(); if (el.classList.contains('asleep')) { el.classList.remove('asleep'); if (mode !== 'still') gesture('stretch'); } }
    // A different gesture each time the cursor comes near. Mochi does not leave its spot.
    function react() {
      if (Date.now() - reactAt < 2500 || mode === 'still' || move) return;
      reactAt = Date.now();
      lastReact = pick(mode === 'calm' ? ['wave', 'look', 'hop'] : ['wave', 'startled', 'spin', 'hop', 'look'], lastReact);
      gesture(lastReact, 1500);
    }
    draw(...xy(spot));
    el.addEventListener('pointerenter', () => { halt(); wake(); if (mode !== 'still') gesture('wave', 1400); });

    return {
      get x() { return x; }, get y() { return y; },
      setMode(m, seconds) {
        mode = m; settleMs = (seconds || 5) * 1000;
        el.classList.toggle('still', m === 'still'); clearTimeout(timer); halt(); draw(...xy(spot)); wear(); schedule();
      },
      // Take over the position another tab chose, with no animation.
      adopt(next) {
        if (!next || seenIds.has(next.id)) return;
        remember(next.id);
        clearTimeout(timer); if (move) { move.cancel(); move = null; }
        spot = { ...next }; held = null; movedAt = Date.now();
        el.classList.remove('asleep'); draw(...xy(spot)); wear(); schedule();
      },
      pause() { clearTimeout(timer); halt(); },
      resume() { draw(...xy(spot)); wear(); schedule(); },
      drag(nx, ny) {
        if (move) { move.cancel(); move = null; }
        clearTimeout(timer); held = null; el.classList.remove('asleep'); el.classList.remove('left');
        draw(clamp(nx, 0, maxX()), clamp(ny, 0, maxY())); pose(el, 'hang');
      },
      // Stand where dropped for a moment, then settle. In still mode, stay there.
      drop() {
        quietAt = Date.now(); spot = anchor('free', 'stand', x, y); publish(); wear(); schedule();
        dropped?.(y < innerHeight * 0.2 ? 'top' : x + SIZE / 2 < width() / 2 ? 'left' : 'right');
      },
      // Show or clear something in its hands. wait: keep still until it is cleared.
      hold(prop, wait) {
        if (prop) { el.dataset.prop = prop; el.classList.remove('asleep'); quietAt = Date.now(); } else delete el.dataset.prop;
        holding = !!wait;
        // Done at an upload box: go back to the usual edge behaviour.
        if (!wait && spot.zone === 'visit') { spot = { ...spot, zone: 'free', style: 'stand' }; schedule(); }
      },
      prefer(side) { preferred = side; },
      // First appearance in a new browser session starts on the favourite side.
      startOn(side) { if (side !== 'left' && side !== 'right') return; spot = { ...spot, h: side === 'left' ? 'l' : 'r' }; draw(...xy(spot)); },
      // Go next to something on this page. Other tabs keep their own position.
      visit(r) {
        if (mode === 'still') return;
        clearTimeout(timer); halt(); held = null;
        const px = r.right + SIZE + 8 < width() ? r.right + 6 : r.left - SIZE - 6;
        spot = anchor('visit', 'stand', clamp(px, 0, maxX()), clamp(r.top + r.height / 2 - SIZE / 2, 0, maxY()));
        draw(...xy(spot)); wear(); pose(el, 'squash'); timer = setTimeout(wear, 300);
      },
      catching(on) { if (on) { clearTimeout(timer); halt(); el.classList.remove('asleep'); pose(el, 'catch'); } else { wear(); schedule(); } },
      // The cursor left through the top, probably towards the tabs: wait there.
      toTop(px) {
        if (mode === 'still' || spot.zone === 'top') return;
        clearTimeout(timer); quietAt = Date.now(); held = null;
        // The top edge, not a logo, so that it looks the same in every tab.
        travel(anchor('top', 'tophang', clamp(px - SIZE / 2, 4, maxX() - 4), -2), true);
      },
      scrolled() {
        if (!held || !spot.style.startsWith('logo')) return;
        const r = held.getBoundingClientRect();
        if (Math.abs(r.top - held.mochiAt[1]) > 4 || Math.abs(r.left - held.mochiAt[0]) > 4) {
          held = null; travel(anchor('top', 'tophang', x, -2), true);
        }
      },
      // While the user types, keep still with eyes closed.
      quiet() { quietAt = Date.now(); halt(); el.classList.add('asleep'); wear(); clearTimeout(timer); timer = setTimeout(() => { el.classList.remove('asleep'); schedule(); }, 2500); },
      near(px, py) {
        const d = Math.hypot(px - x - SIZE / 2, py - y - SIZE / 2);
        if (d > 95) return;
        quietAt = Date.now();
        if (el.classList.contains('asleep')) { if (d < 70) wake(); return; }
        if (d > 45) react();
      },
      resize() { halt(); draw(...xy(spot)); },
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
    function settle(next, from) {
      const start = from || el.style.transform;
      spot = next; lastName = next.name; put(); pose(el, next.name);
      if (!calmMotion() && el.animate && start) {
        pose(el, 'startled');
        el.animate([{ transform: start }, { transform: el.style.transform }], { duration: 230, easing: 'cubic-bezier(.2,1.4,.4,1)' }).onfinish = () => {
          if (spot !== next) return;
          pose(el, 'squash'); clearTimeout(timer); timer = setTimeout(() => pose(el, next.name), 270);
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
        if (kind === 'switch') return settle(choose());
        if (kind === 'flee') {
          // Jump to whichever spot is farthest from the cursor.
          const far = spots(rect).sort((a, b) => Math.hypot(b.x - px, b.y - py) - Math.hypot(a.x - px, a.y - py))[0];
          return settle(far);
        }
        const back = spot;
        pose(el, { startle: 'startled', spin: 'spin', wave: 'wave' }[kind]);
        clearTimeout(timer); timer = setTimeout(() => spot === back && pose(el, back.name), 850);
      },
      leave() { clearTimeout(timer); spot = null; el.hidden = true; el.style.transform = ''; },
    };
  }
  return { SIZE, art, css, make, life, actor, spots };
})();
