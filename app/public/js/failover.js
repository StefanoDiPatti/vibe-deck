(function () {
  'use strict';
  var KEY = 'pcAddresses';
  var PROBE_MS = 4000;
  var probing = false;
  var lastProbe = 0;

  function here() { return window.location.protocol + '//' + window.location.host; }

  function others() {
    var list = D.store.get(KEY, []) || [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].url && list[i].url !== here()) out.push(list[i]);
    }
    return out;
  }

  function probe(target, cb) {
    var img = new Image();
    var done = false;
    var timer = setTimeout(function () { finish(false); }, PROBE_MS);
    function finish(ok) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      img.onload = img.onerror = null;
      cb(ok, target);
    }
    img.onload = function () { finish(true); };
    img.onerror = function () { finish(false); };
    img.src = target.url + '/favicon.ico?probe=' + new Date().getTime();
  }

  window.Failover = {
    remember: function (list) {
      if (!list || !list.length) return;
      var clean = [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && /^http:\/\/[0-9.]+:\d+$/.test(list[i].url)) clean.push({ url: list[i].url, kind: list[i].kind || '' });
      }
      if (clean.length) D.store.set(KEY, clean);
    },
    candidates: others,
    findOther: function (cb) {
      var list = others();
      var now = new Date().getTime();
      if (!list.length || probing || now - lastProbe < 8000) return false;
      probing = true;
      lastProbe = now;
      var left = list.length, found = false;
      for (var i = 0; i < list.length; i++) {
        probe(list[i], function (ok, target) {
          left--;
          if (ok && !found) {
            found = true;
            probe({ url: here() }, function (stillHere) {
              probing = false;
              if (!stillHere) cb(target);
            });
            return;
          }
          if (!left) probing = false;
        });
      }
      return true;
    },
    go: function (target) {
      var token = D.store.get('token', '');
      window.location.href = target.url + '/' + (token ? '?t=' + encodeURIComponent(token) : '');
    }
  };
})();
