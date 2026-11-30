/* ==========================================================================
   DOMINO PATH — pure space-deduction puzzle
   1. every region holds exactly one domino (2 orthogonally adjacent nodes)
   2. every domino links into ONE unbroken path
   3. no 2x2 block of nodes anywhere
   ========================================================================== */
(function () {
  'use strict';

  var EMPTY = 0, MARK = 1, FILL = 2;
  var LEVELS = window.DOMINO_LEVELS || [];

  /* ---------------------------------------------------------- 1. WORLDS
     A theme is PURE PRESENTATION. A pale surface floating on a deep
     saturated page. Nothing here touches the rules.                       */
  var WORLDS = {
    water: {
      name: 'WATER', surface: '#FFFFFF', page: '#E5E5E5', accentText: '#111111',
      curtain: ['#0A3244', '#1B6485'], particle: '#EAF6FF',
      tints: ['#FFFFFF', '#BFDFF4', '#D7CFEE', '#F8D2DF', '#C6E7D3', '#F6E3B8', '#DCE2EA'],
      flavour: 'STILL WATER — THE LINE HOLDS'
    },
    forest: {
      name: 'FOREST', surface: '#EFF6E6', page: '#14361C', accentText: '#DDF3C8',
      curtain: ['#0B2E17', '#2E7D32'], particle: '#D8F5C0',
      tints: ['#F5FAEC', '#CFE5AF', '#EBDCAF', '#B9DDC9', '#E7D2E2', '#CFDDF1', '#F2CFBC'],
      flavour: 'THE CANOPY CLOSES — PATH HELD'
    },
    storm: {
      name: 'STORM', surface: '#ECF0F8', page: '#101E38', accentText: '#CFE0FF',
      curtain: ['#0A1A38', '#26507E'], particle: '#CFE0FF',
      tints: ['#F4F7FD', '#BDD0EE', '#D3CBE9', '#BFE0E4', '#F0D8CD', '#D2E5C6', '#EDCEDD'],
      flavour: 'THE STORM BREAKS — LINE INTACT'
    }
  };

  /* ------------------------------------------------------------ 2. AUDIO
     Procedural Web Audio synth. No files. Context is created lazily inside
     the first user gesture. One toggle governs sound AND haptics.         */
  var SFX = (function () {
    var ctx = null, master = null, muted = false;

    function unlock() {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
    }

    function tone(o) {
      if (!ctx || muted) return;
      var t0 = ctx.currentTime + (o.delay || 0);
      var dur = o.dur || 0.12, gain = o.gain || 0.18;
      var osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = o.type || 'square';
      osc.frequency.setValueAtTime(o.freq, t0);
      if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(master);
      osc.start(t0); osc.stop(t0 + dur + 0.03);
    }

    function noise(o) {
      if (!ctx || muted) return;
      var dur = o.dur || 0.08;
      var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = ctx.createBufferSource(); src.buffer = buf;
      var f = ctx.createBiquadFilter();
      f.type = o.lp ? 'lowpass' : 'highpass';
      f.frequency.value = o.lp || o.hp || 1400;
      var g = ctx.createGain(); g.gain.value = o.gain || 0.12;
      src.connect(f); f.connect(g); g.connect(master);
      src.start(ctx.currentTime + (o.delay || 0));
    }

    function buzz(ms) {
      if (muted) return;
      if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} }
    }

    return {
      unlock: unlock,
      isMuted: function () { return muted; },
      setMuted: function (v) { muted = v; },
      /* soft plastic click */
      mark: function () {
        tone({ type: 'square', freq: 330, to: 250, dur: 0.05, gain: 0.10 });
        noise({ dur: 0.035, gain: 0.05, hp: 2600 }); buzz(8);
      },
      /* tactile block set down */
      fill: function () {
        tone({ type: 'triangle', freq: 520, to: 790, dur: 0.10, gain: 0.20 });
        noise({ dur: 0.03, gain: 0.06, hp: 1800 }); buzz(12);
      },
      clear: function () {
        tone({ type: 'square', freq: 300, to: 170, dur: 0.07, gain: 0.11 }); buzz(8);
      },
      /* light digital ding when a region's requirement is met */
      solved: function () {
        tone({ type: 'triangle', freq: 784, dur: 0.09, gain: 0.16 });
        tone({ type: 'triangle', freq: 1175, dur: 0.13, gain: 0.13, delay: 0.06 });
        buzz(16);
      },
      error: function () {
        tone({ type: 'square', freq: 128, to: 84, dur: 0.20, gain: 0.22 });
        noise({ dur: 0.09, gain: 0.10, lp: 900 }); buzz([14, 40, 14]);
      },
      locked: function () {
        tone({ type: 'square', freq: 190, to: 150, dur: 0.08, gain: 0.14 }); buzz(20);
      },
      /* celebrations deliberately break the restraint */
      win: function () {
        tone({ type: 'sine', freq: 78, to: 42, dur: 1.0, gain: 0.5 });
        noise({ dur: 0.7, gain: 0.20, hp: 2200 });
        [196, 294, 392, 587].forEach(function (f, i) {
          tone({ type: 'sawtooth', freq: f, dur: 0.85, gain: 0.13, delay: i * 0.012 });
        });
        [523, 659, 784, 1047, 1319].forEach(function (f, i) {
          tone({ type: 'square', freq: f, dur: 0.24, gain: 0.15, delay: 0.22 + i * 0.085 });
        });
        buzz([30, 40, 30, 40, 90]);
      }
    };
  }());

  /* -------------------------------------------------------------- 3. DOM */
  var $ = function (id) { return document.getElementById(id); };
  var surfaceEl = $('surface'), gridEl = $('grid'), gridlinesEl = $('gridlines');
  var bannerEl = $('banner'), overlaysEl = $('overlays');
  var levelNameEl = $('levelName'), worldNameEl = $('worldName');
  var hudEl = $('hud'), hudValueEl = $('hudValue');

  /* ------------------------------------------------------------ 4. STATE */
  var G = {
    idx: 0, lv: null, n: 0, world: null,
    state: null,            // per-cell EMPTY | MARK | FILL
    lockedSet: null,        // Set of locked cell indices
    regionOf: null,         // cell index -> region index
    regions: null,          // region index -> [cell indices]
    tint: null,             // region index -> hex
    cellW: 0, cellH: 0,
    cells: [], fx: [],      // DOM handles
    taps: 0, dirty: false,
    everErrored: false,
    satisfied: null,        // per-region bool, previous pass (for the ding)
    solvedCount: -1,
    bannerKey: '',
    won: false
  };

  var store = {
    read: function () {
      try { return JSON.parse(localStorage.getItem('dominoPath') || '{}'); }
      catch (e) { return {}; }
    },
    write: function (o) {
      try { localStorage.setItem('dominoPath', JSON.stringify(o)); } catch (e) {}
    }
  };

  /* --------------------------------------------------------- 5. GEOMETRY */
  function idxOf(r, c) { return r * G.n + c; }
  function rowOf(i) { return (i / G.n) | 0; }
  function colOf(i) { return i % G.n; }

  function neighbours(i) {
    var r = rowOf(i), c = colOf(i), out = [];
    if (r > 0) out.push(i - G.n);
    if (r < G.n - 1) out.push(i + G.n);
    if (c > 0) out.push(i - 1);
    if (c < G.n - 1) out.push(i + 1);
    return out;
  }

  /* --------------------------------------------------------- 6. PALETTE
     Greedy graph colouring so no two touching regions share a tint.       */
  function assignTints() {
    var R = G.regions.length, adj = [], i;
    for (i = 0; i < R; i++) adj.push({});
    for (i = 0; i < G.n * G.n; i++) {
      var a = G.regionOf[i];
      neighbours(i).forEach(function (j) {
        var b = G.regionOf[j];
        if (a !== b) { adj[a][b] = 1; adj[b][a] = 1; }
      });
    }
    var palette = G.world.tints, colour = new Array(R).fill(-1);
    for (i = 0; i < R; i++) {
      var used = {};
      for (var k in adj[i]) if (colour[k] >= 0) used[colour[k]] = 1;
      var pick = 0;
      while (used[pick]) pick++;
      colour[i] = pick % palette.length;
    }
    G.tint = colour.map(function (c) { return palette[c]; });
  }

  /* A satisfied region is greyed out: same luminance, no chroma. */
  function greyOf(hex) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    var y = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
    y = Math.round(y * 0.80 + 255 * 0.06);   // drop it a touch so the dim reads
    return 'rgb(' + y + ',' + y + ',' + y + ')';
  }

  /* ----------------------------------------------------------- 7. BUILD */
  function buildLevel(idx) {
    G.idx = idx;
    G.lv = LEVELS[idx];
    G.n = G.lv.n;
    G.world = WORLDS[G.lv.world] || WORLDS.water;
    G.taps = 0;
    G.everErrored = false;
    G.won = false;
    G.solvedCount = -1;
    G.bannerKey = '';
    G.satisfied = null;

    var root = document.documentElement.style;
    root.setProperty('--surface', G.world.surface);
    root.setProperty('--page-bg', G.world.page);
    root.setProperty('--accent-text', G.world.accentText);
    root.setProperty('--curtain-a', G.world.curtain[0]);
    root.setProperty('--curtain-b', G.world.curtain[1]);

    levelNameEl.textContent = 'LEVEL ' + (idx + 1) + ' · ' + G.lv.name;
    worldNameEl.textContent = G.world.name + ' · ' + G.n + '×' + G.n;

    var total = G.n * G.n;
    G.state = new Uint8Array(total);
    G.regionOf = new Int16Array(total).fill(-1);
    G.regions = G.lv.regions.map(function (cells, ri) {
      return cells.map(function (rc) {
        var i = idxOf(rc[0], rc[1]);
        G.regionOf[i] = ri;
        return i;
      });
    });

    G.lockedSet = new Set();
    (G.lv.locked || []).forEach(function (rc) {
      var i = idxOf(rc[0], rc[1]);
      G.lockedSet.add(i);
      G.state[i] = FILL;
    });

    assignTints();
    buildDom();
    layout();
    render();
    setBanner('info', 'ONE DOMINO PER REGION · LINK THEM ALL');
  }

  var X_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"' +
    ' stroke-linecap="square" stroke-linejoin="miter"><path d="M5 5 19 19M19 5 5 19"/></svg>';
  var LOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.6"' +
    ' stroke-linecap="square" stroke-linejoin="miter"><rect x="5" y="10.5" width="14" height="9.5"/>' +
    '<path d="M8.5 10.5V7.2a3.5 3.5 0 0 1 7 0v3.3"/></svg>';

  function buildDom() {
    gridEl.innerHTML = '';
    G.cells = []; G.fx = [];
    var total = G.n * G.n, frag = document.createDocumentFragment();

    for (var i = 0; i < total; i++) {
      var cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.i = i;

      /* region walls are static: paint 2px wherever the neighbour belongs to
         another region, so a shared wall reads as one 4px black line */
      var r = rowOf(i), c = colOf(i), ri = G.regionOf[i], w = '';
      if (r > 0 && G.regionOf[i - G.n] !== ri) w += ' w-t';
      if (r < G.n - 1 && G.regionOf[i + G.n] !== ri) w += ' w-b';
      if (c > 0 && G.regionOf[i - 1] !== ri) w += ' w-l';
      if (c < G.n - 1 && G.regionOf[i + 1] !== ri) w += ' w-r';
      cell.className += w;

      var fx = document.createElement('div');
      fx.className = 'fx';
      fx.innerHTML =
        '<div class="node" style="display:none"></div>' +
        '<div class="mark" style="display:none">' + X_SVG + '</div>' +
        '<div class="lockglyph" style="display:none">' + LOCK_SVG + '</div>' +
        '<div class="beacon" style="display:none"></div>';

      frag.appendChild(cell);
      frag.appendChild(fx);
      G.cells.push(cell);
      G.fx.push({
        root: fx,
        node: fx.children[0], mark: fx.children[1],
        lock: fx.children[2], beacon: fx.children[3]
      });
    }
    gridEl.appendChild(frag);
  }

  /* Cells come out taller than wide on a phone — carry cellW and cellH
     separately through every consumer, never a single cellSize.           */
  function layout() {
    if (!G.n) return;
    var w = gridEl.clientWidth, h = gridEl.clientHeight;
    if (!w || !h) return;
    G.cellW = w / G.n;
    G.cellH = h / G.n;

    for (var i = 0; i < G.cells.length; i++) {
      var r = rowOf(i), c = colOf(i);
      var x = Math.round(c * G.cellW), y = Math.round(r * G.cellH);
      var cw = Math.round((c + 1) * G.cellW) - x;
      var ch = Math.round((r + 1) * G.cellH) - y;
      var s = G.cells[i].style;
      s.left = x + 'px'; s.top = y + 'px'; s.width = cw + 'px'; s.height = ch + 'px';
      var f = G.fx[i].root.style;
      f.left = x + 'px'; f.top = y + 'px'; f.width = cw + 'px'; f.height = ch + 'px';
    }

    gridlinesEl.style.backgroundImage =
      'linear-gradient(to right, var(--grid-line) 1px, transparent 1px),' +
      'linear-gradient(to bottom, var(--grid-line) 1px, transparent 1px)';
    gridlinesEl.style.backgroundSize = G.cellW + 'px ' + G.cellH + 'px';
  }

  /* ------------------------------------------------------- 8. RULE CHECK */
  function evaluate() {
    var n = G.n, total = n * n, i;
    var filled = [];
    for (i = 0; i < total; i++) if (G.state[i] === FILL) filled.push(i);

    var errors = new Set();
    var satisfied = [];
    var problems = { many: false, split: false, square: false };

    /* RULE 1 — exactly one domino per region */
    for (var ri = 0; ri < G.regions.length; ri++) {
      var on = G.regions[ri].filter(function (i) { return G.state[i] === FILL; });
      var ok = false;
      if (on.length > 2) {
        problems.many = true;
        on.forEach(function (i) { errors.add(i); });
      } else if (on.length === 2) {
        var dr = Math.abs(rowOf(on[0]) - rowOf(on[1]));
        var dc = Math.abs(colOf(on[0]) - colOf(on[1]));
        if (dr + dc === 1) ok = true;
        else {
          problems.split = true;
          on.forEach(function (i) { errors.add(i); });
        }
      }
      satisfied.push(ok);
    }

    /* RULE 3 — no 2x2 square of nodes */
    for (var r = 0; r < n - 1; r++) {
      for (var c = 0; c < n - 1; c++) {
        var a = idxOf(r, c), b = a + 1, d = a + n, e = d + 1;
        if (G.state[a] === FILL && G.state[b] === FILL &&
            G.state[d] === FILL && G.state[e] === FILL) {
          problems.square = true;
          errors.add(a); errors.add(b); errors.add(d); errors.add(e);
        }
      }
    }

    /* RULE 2 — one unbroken path */
    var connected = true;
    if (filled.length) {
      var seen = new Set([filled[0]]), stack = [filled[0]];
      while (stack.length) {
        var cur = stack.pop();
        var nb = neighbours(cur);
        for (var k = 0; k < nb.length; k++) {
          if (G.state[nb[k]] === FILL && !seen.has(nb[k])) {
            seen.add(nb[k]); stack.push(nb[k]);
          }
        }
      }
      connected = seen.size === filled.length;
    }

    var allSat = satisfied.every(Boolean);
    return {
      errors: errors, satisfied: satisfied, problems: problems,
      connected: connected, allSat: allSat,
      solvedCount: satisfied.filter(Boolean).length,
      win: allSat && connected && !errors.size
    };
  }

  /* ---------------------------------------------------------- 9. RENDER */
  function render() {
    var ev = evaluate(), i;

    for (i = 0; i < G.cells.length; i++) {
      var ri = G.regionOf[i];
      var sat = ev.satisfied[ri];
      var cell = G.cells[i], fx = G.fx[i];

      cell.style.setProperty('--tint', G.tint[ri]);
      cell.style.setProperty('--tint-dim', greyOf(G.tint[ri]));
      cell.classList.toggle('is-dim', sat);

      /* the path draws its 4px outline only on edges NOT shared with a
         filled sibling, so the whole chain reads as one continuous object */
      if (G.state[i] === FILL) {
        var r = rowOf(i), c = colOf(i), cls = 'node';
        if (r === 0 || G.state[i - G.n] !== FILL) cls += ' e-t';
        if (r === G.n - 1 || G.state[i + G.n] !== FILL) cls += ' e-b';
        if (c === 0 || G.state[i - 1] !== FILL) cls += ' e-l';
        if (c === G.n - 1 || G.state[i + 1] !== FILL) cls += ' e-r';
        if (G.lockedSet.has(i)) cls += ' is-locked';
        fx.node.className = cls;
        fx.node.style.display = '';
      } else {
        fx.node.style.display = 'none';
      }

      fx.mark.style.display = G.state[i] === MARK ? '' : 'none';
      fx.lock.style.display = G.lockedSet.has(i) ? '' : 'none';
      fx.beacon.style.display = ev.errors.has(i) ? '' : 'none';
    }

    /* HUD — re-create the value node so the kick replays on every change */
    if (ev.solvedCount !== G.solvedCount) {
      hudValueEl.textContent = ev.solvedCount + '/' + G.regions.length;
      hudValueEl.classList.remove('animate-value-kick');
      void hudValueEl.offsetWidth;
      hudValueEl.classList.add('animate-value-kick');

      if (G.solvedCount >= 0 && ev.solvedCount > G.solvedCount && !ev.win) SFX.solved();
      G.solvedCount = ev.solvedCount;
    }

    /* colour-coded feedback: players read colour before text */
    if (ev.errors.size) {
      G.everErrored = true;
      if (ev.problems.square) setBanner('error', '2×2 BLOCK — ILLEGAL');
      else if (ev.problems.many) setBanner('error', 'REGION OVERFULL — ONLY TWO');
      else setBanner('error', 'SPLIT DOMINO — MUST TOUCH');
    } else if (ev.allSat && !ev.connected) {
      setBanner('warn', 'PATH BROKEN — LINK EVERY DOMINO');
    } else if (ev.win) {
      setBanner('success', 'PATH LOCKED');
    } else {
      setBanner('info', 'ONE DOMINO PER REGION · LINK THEM ALL');
    }

    if (ev.win && !G.won) {
      G.won = true;
      setTimeout(function () { celebrate(); }, 220);
    }
    return ev;
  }

  function setBanner(tone, text) {
    var key = tone + '|' + text;
    if (key === G.bannerKey) return;
    G.bannerKey = key;
    bannerEl.innerHTML = '<div class="banner__slab t-' + tone + '">' + text + '</div>';
  }

  /* ------------------------------------------------------ 10. INTERACTION */
  function cycle(i, back) {
    if (G.won) return;
    SFX.unlock();
    if (G.lockedSet.has(i)) {
      SFX.locked();
      shake(G.fx[i].root);
      setBanner('warn', 'ANCHOR — LOCKED IN PLACE');
      G.bannerKey = '';           // let the next state message replace it
      return;
    }
    var s = G.state[i];
    var next = back ? (s + 2) % 3 : (s + 1) % 3;
    G.state[i] = next;
    G.taps++;
    G.dirty = true;

    if (next === MARK) SFX.mark();
    else if (next === FILL) { SFX.fill(); pop(G.fx[i].node); }
    else SFX.clear();

    tapFx(i);
    render();
  }

  function pop(el) {
    el.classList.remove('animate-node-pop');
    void el.offsetWidth;
    el.classList.add('animate-node-pop');
  }

  function shake(el) {
    el.classList.remove('animate-brutal-shake');
    void el.offsetWidth;
    el.classList.add('animate-brutal-shake');
  }

  function tapFx(i) {
    var el = document.createElement('div');
    el.className = 'tapfx';
    var s = G.cells[i].style;
    el.style.left = s.left; el.style.top = s.top;
    el.style.width = s.width; el.style.height = s.height;
    gridEl.appendChild(el);
    setTimeout(function () { el.remove(); }, 420);
  }

  gridEl.addEventListener('pointerdown', function (e) {
    var t = e.target.closest ? e.target.closest('.cell') : null;
    if (!t) return;
    e.preventDefault();
    cycle(+t.dataset.i, e.button === 2 || e.ctrlKey);
  });
  gridEl.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  /* keyboard cursor — arrows move, space cycles, backspace clears */
  var cursor = 0;
  surfaceEl.addEventListener('keydown', function (e) {
    if (!G.n) return;
    var r = rowOf(cursor), c = colOf(cursor), used = true;
    switch (e.key) {
      case 'ArrowUp':    r = Math.max(0, r - 1); break;
      case 'ArrowDown':  r = Math.min(G.n - 1, r + 1); break;
      case 'ArrowLeft':  c = Math.max(0, c - 1); break;
      case 'ArrowRight': c = Math.min(G.n - 1, c + 1); break;
      case ' ': case 'Enter': cycle(cursor, false); break;
      case 'Backspace': cycle(cursor, true); break;
      default: used = false;
    }
    if (!used) return;
    e.preventDefault();
    cursor = idxOf(r, c);
    G.cells.forEach(function (el, i) { el.style.outline = i === cursor ? '3px solid #FF0000' : ''; });
  });

  /* ------------------------------------------------------ 11. CELEBRATION */
  function celebrate() {
    SFX.win();

    var invert = document.createElement('div');
    invert.className = 'invert-sheet animate-screen-invert';
    document.body.appendChild(invert);
    setTimeout(function () { invert.remove(); }, 700);

    var curtain = document.createElement('div');
    curtain.className = 'curtain';
    var html = '';
    for (var i = 0; i < 44; i++) {
      /* deterministic pseudo-random placement so it never re-shuffles */
      var h = Math.abs(Math.sin((i + 1) * 12.9898) * 43758.5453);
      var x = (h % 100), sz = 6 + (h % 13), dur = 4 + (h % 5), del = -(h % 9);
      html += '<span class="mote" style="left:' + x.toFixed(2) + '%;bottom:-10%;' +
        'width:' + sz.toFixed(0) + 'px;height:' + sz.toFixed(0) + 'px;' +
        'background:' + G.world.particle + ';' +
        'animation:mote-rise ' + dur.toFixed(1) + 's linear ' + del.toFixed(1) + 's infinite;' +
        '--mr:' + (180 + (h % 300)).toFixed(0) + 'deg"></span>';
    }
    curtain.innerHTML = html;
    document.body.appendChild(curtain);

    var conf = document.createElement('div');
    conf.className = 'confetti';
    var colours = ['#FF0000', '#0000FF', '#FFE100', '#00C853', '#FFFFFF'];
    var chtml = '';
    for (var j = 0; j < 34; j++) {
      var hh = Math.abs(Math.sin((j + 7) * 78.233) * 43758.5453);
      var ang = (j / 34) * Math.PI * 2;
      var dist = 120 + (hh % 220);
      chtml += '<i class="animate-confetti-burst" style="left:50%;top:46%;' +
        'background:' + colours[j % colours.length] + ';' +
        '--cx:' + (Math.cos(ang) * dist).toFixed(0) + 'px;' +
        '--cy:' + (Math.sin(ang) * dist).toFixed(0) + 'px;' +
        '--cr:' + (180 + (hh % 540)).toFixed(0) + 'deg;' +
        'animation-delay:' + (hh % 260 / 1000).toFixed(2) + 's"></i>';
    }
    conf.innerHTML = chtml;
    document.body.appendChild(conf);
    setTimeout(function () { conf.remove(); }, 2200);

    /* stars: cleared · efficient · flawless */
    var minTaps = 2 * (G.lv.solution.length - (G.lv.locked || []).length);
    var stars = 1;
    if (G.taps <= Math.ceil(minTaps * 1.5)) stars++;
    if (G.taps <= Math.ceil(minTaps * 1.15) && !G.everErrored) stars++;

    var save = store.read();
    save.unlocked = Math.max(save.unlocked || 1, Math.min(LEVELS.length, G.idx + 2));
    save.best = save.best || {};
    var prev = save.best[G.idx];
    save.best[G.idx] = prev ? { taps: Math.min(prev.taps, G.taps), stars: Math.max(prev.stars, stars) }
                            : { taps: G.taps, stars: stars };
    store.write(save);

    var last = G.idx >= LEVELS.length - 1;
    var layer = document.createElement('div');
    layer.className = 'results-layer';
    layer.innerHTML =
      '<div class="animate-hard-shake" style="width:100%;max-width:420px;display:flex">' +
      '<div class="results animate-slab-slam">' +
        '<div class="eyebrow">' + G.world.flavour + '</div>' +
        '<div class="head">' + (last ? 'ALL CLEAR' : 'PATH LOCKED') + '</div>' +
        '<div class="stars">' +
          '<i class="' + (stars > 0 ? 'on' : '') + '">★</i>' +
          '<i class="' + (stars > 1 ? 'on' : '') + '">★</i>' +
          '<i class="' + (stars > 2 ? 'on' : '') + '">★</i>' +
        '</div>' +
        '<div class="results__rows">' +
          row('LEVEL', (G.idx + 1) + ' / ' + LEVELS.length, 0.34) +
          row('DOMINOES', String(G.regions.length), 0.46) +
          row('TAPS USED', String(G.taps), 0.58) +
          row('CLEAN RUN', G.everErrored ? '✗' : '✓', 0.70) +
        '</div>' +
        '<button class="btn btn--cta" id="btnNext">' +
          (last ? 'PLAY AGAIN ▶' : 'NEXT LEVEL ▶') + '</button>' +
      '</div></div>';
    overlaysEl.appendChild(layer);

    layer.querySelector('#btnNext').addEventListener('click', function () {
      layer.remove();
      curtain.remove();
      buildLevel(last ? 0 : G.idx + 1);
    });
  }

  function row(label, value, delay) {
    return '<div class="results__row animate-row-in" style="animation-delay:' + delay + 's">' +
      '<span>' + label + '</span><b>' + value + '</b></div>';
  }

  /* ------------------------------------------------------- 12. OVERLAYS */
  function rulesCard(isSplash) {
    var el = document.createElement('button');
    el.className = 'takeover';
    el.type = 'button';
    el.innerHTML =
      '<div class="eyebrow" style="color:var(--accent)">PURE DEDUCTION · NO GUESSING</div>' +
      '<div class="slab-head">DOMINO<br>PATH</div>' +
      '<div class="rules">' +
        rule(1, 'ONE DOMINO PER REGION',
             'Every coloured region holds exactly two shaded cells, and they must touch edge to edge. Never 0, 1 or 3.') +
        rule(2, 'ONE UNBROKEN PATH',
             'Every domino links orthogonally into a single continuous chain. No island, no stray segment.') +
        rule(3, 'NO 2×2 SQUARES',
             'Four shaded cells may never form a 2×2 block anywhere on the board.') +
        '<div class="prose" style="opacity:.7;text-align:left">' +
          'Tap a cell to cycle it: ✗ blocked → filled node → empty. Right-click reverses. ' +
          'A region dims once its domino is placed. Broken rules pulse red.' +
        '</div>' +
      '</div>' +
      '<div class="tapstart">' + (isSplash ? 'TAP TO START' : 'TAP TO CLOSE') + '</div>';
    el.addEventListener('click', function () {
      SFX.unlock();
      el.remove();
    });
    overlaysEl.appendChild(el);
  }

  function rule(n, title, body) {
    return '<div class="rule"><div class="rule__n">' + n + '</div>' +
      '<div class="rule__t"><b>' + title + '</b>' +
      '<span class="prose">' + body + '</span></div></div>';
  }

  function levelPicker() {
    var save = store.read(), unlocked = save.unlocked || 1;
    var scrim = document.createElement('div');
    scrim.className = 'modal-scrim';
    var rows = LEVELS.map(function (lv, i) {
      var open = i < unlocked;
      var best = (save.best || {})[i];
      var stars = best ? '★'.repeat(best.stars) + '☆'.repeat(3 - best.stars) : '☆☆☆';
      return '<button class="btn" data-lv="' + i + '"' + (open ? '' : ' aria-disabled="true"') + '>' +
        (i + 1) + ' · ' + lv.name + ' · ' + lv.n + '×' + lv.n +
        ' <span style="letter-spacing:0">' + (open ? stars : '🔒') + '</span></button>';
    }).join('');
    scrim.innerHTML = '<div class="modal">' +
      '<div class="head">LEVELS</div>' +
      '<div class="badge">PICK A BOARD</div>' + rows +
      '<button class="btn btn--primary" data-close="1">BACK</button></div>';
    scrim.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) { if (e.target === scrim) scrim.remove(); return; }
      if (b.dataset.close) { scrim.remove(); return; }
      if (b.dataset.lv != null) { scrim.remove(); buildLevel(+b.dataset.lv); }
    });
    overlaysEl.appendChild(scrim);
  }

  /* --------------------------------------------------------- 13. CHROME */
  $('btnRules').addEventListener('click', function () { SFX.unlock(); rulesCard(false); });
  $('btnLevels').addEventListener('click', function () { SFX.unlock(); levelPicker(); });
  $('btnReset').addEventListener('click', function () {
    SFX.unlock(); SFX.clear();
    buildLevel(G.idx);
  });
  $('btnSound').addEventListener('click', function () {
    SFX.unlock();
    var m = !SFX.isMuted();
    SFX.setMuted(m);
    document.getElementById('wave1').style.display = m ? 'none' : '';
    document.getElementById('wave2').style.display = m ? 'none' : '';
    document.getElementById('mute').style.display = m ? '' : 'none';
    if (!m) SFX.mark();
  });

  window.addEventListener('resize', layout);
  if (window.ResizeObserver) new ResizeObserver(layout).observe(gridEl);

  /* ------------------------------------------------------------ 14. BOOT */
  if (!LEVELS.length) {
    document.body.innerHTML = '<div style="padding:2rem">NO LEVELS LOADED</div>';
    return;
  }
  var saved = store.read();
  buildLevel(Math.min((saved.unlocked || 1) - 1, LEVELS.length - 1));
  rulesCard(true);
}());
