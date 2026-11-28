var Sound = (function () {
  'use strict';

  var RATE = 22050;
  var SETS = [
    { id: 'click', name: 'Click' },
    { id: 'tick', name: 'Tick' },
    { id: 'pop', name: 'Pop' },
    { id: 'key', name: 'Tasto' },
    { id: 'soft', name: 'Morbido' }
  ];
  var cache = {};
  var pool = [];
  var POOL = 3;
  var next = 0;
  var unlocked = false;
  var ctx = null;
  var seed = 1;
  var played = 0;
  var last = '';

  function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; }

  function blank(ms) {
    var n = Math.round(RATE * ms / 1000), a = [];
    for (var i = 0; i < n; i++) a.push(0);
    return a;
  }

  function add(buf, at, fn, ms) {
    var start = Math.round(RATE * at / 1000), n = Math.round(RATE * ms / 1000);
    for (var i = 0; i < n && start + i < buf.length; i++) buf[start + i] += fn(i / RATE, i / n);
  }

  function sine(freq, vol, decay) {
    return function (t, p) { return Math.sin(2 * Math.PI * freq * t) * vol * Math.exp(-p * decay); };
  }

  function noise(vol, decay) {
    return function (t, p) { return rnd() * vol * Math.exp(-p * decay); };
  }

  function soft(freq, vol) {
    return function (t, p) { return Math.sin(2 * Math.PI * freq * t) * vol * Math.sin(Math.PI * p); };
  }

  function build(id) {
    seed = 1;
    var b;
    if (id === 'click') {
      b = blank(30);
      add(b, 0, noise(0.5, 6), 3);
      add(b, 0, sine(1700, 0.55, 5), 16);
    } else if (id === 'tick') {
      b = blank(18);
      add(b, 0, sine(3200, 0.5, 6), 9);
      add(b, 0, noise(0.2, 8), 2);
    } else if (id === 'pop') {
      b = blank(90);
      add(b, 0, function (t, p) {
        var f = 220 + 480 * Math.exp(-p * 6);
        return Math.sin(2 * Math.PI * f * t) * 0.6 * Math.exp(-p * 4);
      }, 80);
    } else if (id === 'key') {
      b = blank(70);
      add(b, 0, noise(0.5, 10), 4);
      add(b, 0, sine(190, 0.6, 5), 34);
      add(b, 38, noise(0.3, 10), 3);
      add(b, 38, sine(900, 0.3, 6), 14);
    } else if (id === 'soft') {
      b = blank(70);
      add(b, 0, soft(820, 0.35), 64);
    } else {
      b = blank(330);
      add(b, 0, soft(880, 0.3), 120);
      add(b, 140, soft(1175, 0.3), 180);
    }
    return b;
  }

  function samples(id) {
    if (!cache[id]) cache[id] = { data: build(id), uri: '' };
    return cache[id];
  }

  function toUri(data) {
    var n = data.length, bytes = n * 2, s = '', i, v;
    function w32(x) { return String.fromCharCode(x & 255, (x >> 8) & 255, (x >> 16) & 255, (x >> 24) & 255); }
    function w16(x) { return String.fromCharCode(x & 255, (x >> 8) & 255); }
    s += 'RIFF' + w32(36 + bytes) + 'WAVEfmt ' + w32(16) + w16(1) + w16(1) + w32(RATE) + w32(RATE * 2) + w16(2) + w16(16) + 'data' + w32(bytes);
    for (i = 0; i < n; i++) {
      v = Math.max(-1, Math.min(1, data[i]));
      v = Math.round(v * 32000);
      if (v < 0) v += 65536;
      s += w16(v);
    }
    return 'data:audio/wav;base64,' + window.btoa(s);
  }

  function context() {
    if (ctx !== null) return ctx;
    var C = window.AudioContext || window.webkitAudioContext;
    try { ctx = C ? new C() : false; } catch (e) { ctx = false; }
    return ctx;
  }

  function viaContext(id) {
    var c = context();
    if (!c || !c.createBuffer || !c.createBufferSource) return false;
    try {
      var s = samples(id);
      if (!s.buffer) {
        s.buffer = c.createBuffer(1, s.data.length, RATE);
        var ch = s.buffer.getChannelData(0);
        for (var i = 0; i < s.data.length; i++) ch[i] = s.data[i];
      }
      if (c.state === 'suspended' && c.resume) c.resume();
      var src = c.createBufferSource();
      src.buffer = s.buffer;
      src.connect(c.destination);
      if (src.start) src.start(0); else src.noteOn(0);
      return true;
    } catch (e) { return false; }
  }

  function viaElement(id) {
    if (!window.Audio) return false;
    try {
      var s = samples(id);
      if (!s.uri) s.uri = toUri(s.data);
      if (!pool.length) for (var i = 0; i < POOL; i++) pool.push(new window.Audio());
      var el = pool[next];
      next = (next + 1) % POOL;
      if (el.__id !== id) { el.src = s.uri; el.__id = id; }
      try { el.currentTime = 0; } catch (e) { }
      var p = el.play();
      if (p && p['catch']) p['catch'](function () { });
      return true;
    } catch (e) { return false; }
  }

  function play(id) {
    played++;
    last = id;
    if (!viaContext(id)) viaElement(id);
  }

  function enabled() { return D.store.get('sound', true) !== false; }
  function current() {
    var id = D.store.get('soundSet', 'click');
    for (var i = 0; i < SETS.length; i++) if (SETS[i].id === id) return id;
    return 'click';
  }

  function unlock() {
    if (unlocked) return;
    unlocked = true;
    var c = context();
    if (c && c.state === 'suspended' && c.resume) { try { c.resume(); } catch (e) { } }
    if (!c && window.Audio) {
      if (!pool.length) for (var i = 0; i < POOL; i++) pool.push(new window.Audio());
      for (var j = 0; j < pool.length; j++) {
        try { pool[j].src = samples('soft').uri || (samples('soft').uri = toUri(samples('soft').data)); pool[j].__id = 'soft'; pool[j].volume = 0; var p = pool[j].play(); if (p && p['catch']) p['catch'](function () { }); pool[j].pause(); pool[j].volume = 1; } catch (e) { }
      }
    }
  }

  document.addEventListener('touchstart', unlock, false);
  document.addEventListener('mousedown', unlock, false);

  return {
    sets: SETS,
    enabled: enabled,
    current: current,
    setEnabled: function (on) { D.store.set('sound', !!on); },
    setCurrent: function (id) { D.store.set('soundSet', id); },
    click: function () { if (enabled()) play(current()); },
    notify: function () { if (enabled()) play('notify'); },
    preview: function (id) { play(id); },
    stats: function () { return { played: played, last: last }; }
  };
})();
