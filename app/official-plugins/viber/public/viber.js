(function () {
  'use strict';
  I18n.add({
    'Dividi': 'Split', 'Simulatore': 'Simulator', 'Agenti': 'Agents', 'Schede': 'Tabs',
    'Progetti e task': 'Projects and tasks',
    'Viber: pulsanti (pannelli, disposizioni, viste) personalizzabili dal pannello, a destra progetti e task': 'Viber: buttons (panels, layouts, views) customizable from the panel, projects and tasks on the right',
    'browser + terminale': 'browser + terminal', 'git + file + terminale': 'git + files + terminal',
    'pannello a schermo intero': 'full-screen panel', 'tutte le schede': 'all tabs', 'ti aspetta': 'waiting for you',
    'nessun agente': 'no agents', 'Viber non è aperto': 'Viber is not open',
    'Nessun progetto aperto in Viber': 'No project open in Viber',
    'Nessuna task aperta in questo progetto': 'No open task in this project',
    'IN CORSO': 'IN PROGRESS', 'APERTA': 'OPEN', 'FINITA': 'FINISHED', 'collegamento…': 'connecting…',
    '· collegamento…': '· connecting…', 'SUL PC': 'ON PC', 'Aperto in Viber sul PC': 'Opened in Viber on the PC'
  });
  var TaskLook = {
    doing: { cls: ' doing', chip: 'IN CORSO' },
    open: { cls: '', chip: 'APERTA' },
    finished: { cls: ' finished', chip: 'FINITA' }
  };
  var StepIcon = { done: 'check', in_progress: 'play', open: 'flag' };
  var VbSelection = (function () {
    var KEY = 'viber:project';
    var current = D.store.get(KEY, '') || '';
    var listeners = [];
    return {
      get: function () { return current; },
      set: function (path) {
        path = path || '';
        if (path === current) return;
        current = path;
        if (path) D.store.set(KEY, path); else D.store.remove(KEY);
        var copy = listeners.slice();
        for (var i = 0; i < copy.length; i++) { try { copy[i](path); } catch (e) { if (window.console) console.error(e); } }
      },
      subscribe: function (fn) {
        listeners.push(fn);
        return function () {
          for (var i = 0; i < listeners.length; i++) if (listeners[i] === fn) { listeners.splice(i, 1); return; }
        };
      }
    };
  })();
  var VB_STATES = { question: 'ti aspetta', working: 'al lavoro', completed: 'pronto', idle: '' };
  Widgets.register('viber', function (root, tile, app) {
    D.addClass(root, 'w-viber');
    if (tile.show === 'projects' || tile.show === 'tasks') D.addClass(root, 'vb-only-' + tile.show);
    root.innerHTML = '<div class="vb-col vb-colp"><div class="vb-h">PROGETTI<span class="vb-sub"></span></div><div class="vb-projs scroll"></div></div>' +
      '<div class="vb-col vb-colt"><div class="vb-h">TASK<span class="vb-tsub"></span></div><div class="vb-tasks scroll"></div></div>';
    function q(c) { return root.querySelector('.' + c); }
    var sub = q('vb-sub'), projEl = q('vb-projs'), tasksEl = q('vb-tasks'), tsub = q('vb-tsub');
    var st = null, alive = true, busy = false, lastTasks = '', lastProjs = '', projList = null, pcProject = null;

    function paintButtons() {
      var open = st && st.online && st.open ? ',' + st.open.join(',') + ',' : null;
      for (var i = 0; i < app.tiles.length; i++) {
        var p = app.tiles[i], a = p.tile.action;
        if (!a || a.type !== 'viber' || !a.panel) continue;
        D.toggleClass(p.el, 'vb-on', !!(st && st.online && st.active === a.panel));
        if (app.setOff) app.setOff(p, !open || open.indexOf(',' + a.panel + ',') < 0);
      }
    }
    function renderState() {
      D.toggleClass(root, 'vb-off', !(st && st.online));
      paintButtons();
      if (!st) { sub.innerHTML = ' · collegamento…'; return; }
      if (!st.online) { sub.innerHTML = ' · <b class="err">' + D.esc(st.message || 'Viber non è aperto') + '</b>'; return; }
      sub.innerHTML = '';
    }
    function followPc(project) {
      if (project === undefined || project === pcProject) return;
      var moved = pcProject !== null && !!project;
      pcProject = project;
      if (!moved) return;
      lastProjs = '';
      loadProjects();
      if (VbSelection.get()) { VbSelection.set(''); return; }
      lastTasks = '';
      loadTasks();
    }
    function setState(d) {
      st = d;
      renderState();
      if (st.online) followPc(st.project || '');
    }
    function loadState() {
      D.api.get('/api/plugins/viber/state', function (err, d) {
        if (!alive) return;
        setState(err ? { online: false, message: err.message } : d);
      });
    }
    function selectedPath(list) {
      var sel = VbSelection.get();
      for (var i = 0; sel && i < list.length; i++) if (list[i].path === sel) return sel;
      for (var j = 0; j < list.length; j++) if (list[j].active) return list[j].path;
      return '';
    }
    function renderProjects(d) {
      projList = d.projects;
      var sel = VbSelection.get();
      if (sel) {
        var still = false;
        for (var k = 0; k < d.projects.length; k++) if (d.projects[k].path === sel) still = true;
        if (!still) VbSelection.set('');
      }
      var shown = selectedPath(d.projects);
      var key = JSON.stringify(d.projects) + '|' + shown;
      if (key === lastProjs) return;
      lastProjs = key;
      var many = d.projects.length > 1;
      var h = '';
      for (var i = 0; i < d.projects.length; i++) {
        var p = d.projects[i], what = VB_STATES[p.state] || '';
        h += '<div class="vb-pr st-' + p.state + (p.path === shown ? ' on' : '') + '" data-path="' + D.esc(p.path) + '"><i class="vb-dot"></i>' +
          '<div class="vb-pname">' + (p.active && many ? '<span class="vb-pc">SUL PC</span>' : '') + '<span class="notr">' + D.esc(p.name) + '</span></div>' +
          '<div class="vb-pmeta">' + (what ? '<b>' + what + '</b>' : '') + (p.title ? '<span class="notr">' + D.esc(p.title) + '</span>' : D.esc(p.agents ? '' : 'nessun agente')) + '</div></div>';
      }
      projEl.innerHTML = h || '<div class="empty">Nessun progetto aperto in Viber</div>';
    }
    function loadProjects() {
      D.api.get('/api/plugins/viber/projects', function (err, d) {
        if (!alive) return;
        if (err) { if (!lastProjs) projEl.innerHTML = '<div class="empty">' + D.esc(err.message) + '</div>'; return; }
        renderProjects(d);
      });
    }
    function loadTasks() {
      var asked = VbSelection.get();
      D.api.get('/api/plugins/viber/tasks' + (asked ? '?project=' + encodeURIComponent(asked) : ''), function (err, d) {
        if (!alive || asked !== VbSelection.get()) return;
        if (err) { if (!lastTasks) tasksEl.innerHTML = '<div class="empty">' + D.esc(err.message) + '</div>'; return; }
        if (asked && !d.path) VbSelection.set('');
        var key = JSON.stringify(d);
        if (key === lastTasks) return;
        lastTasks = key;
        D.setText(tsub, d.project ? ' · ' + d.project : '');
        var h = '';
        for (var i = 0; i < d.tasks.length; i++) {
          var t = d.tasks[i], look = TaskLook[t.state] || TaskLook[t.status === 'in_progress' ? 'doing' : 'open'];
          h += '<div class="vb-task' + look.cls + '"><div class="vb-ttext notr">' + D.esc(t.text) + '</div>' +
            '<div class="vb-tmeta"><span class="vb-chip">' + look.chip + '</span>' + (t.total ? '<span class="vb-count">' + t.done + '/' + t.total + '</span>' : '') +
            (t.branch ? '<span class="notr">' + D.esc(t.branch) + '</span>' : '') + '</div>';
          for (var k = 0; k < t.steps.length; k++) {
            var s = t.steps[k];
            h += '<div class="vb-step ' + s.status + '">' + Icons.html(StepIcon[s.status] || 'flag') + '<span class="notr">' + D.esc(s.text) + '</span></div>';
          }
          h += '</div>';
        }
        tasksEl.innerHTML = h || '<div class="empty">Nessuna task aperta in questo progetto</div>';
      });
    }
    function openOnPc(p) {
      var path = p.getAttribute('data-path');
      for (var i = 0; projList && i < projList.length; i++) {
        if (projList[i].path === path && projList[i].active) { VbSelection.set(path); return; }
      }
      if (busy) return;
      busy = true;
      D.addClass(p, 'busy');
      D.api.post('/api/plugins/viber/project', { target: path }, function (err, d) {
        busy = false;
        D.removeClass(p, 'busy');
        if (err) { app.toast(err.message, 'err'); return; }
        app.toast('Aperto in Viber sul PC', 'ok');
        renderProjects(d);
        VbSelection.set(path);
        lastTasks = ''; loadState(); loadTasks();
      }, 20000);
    }
    D.bindTap(projEl, {
      scrollable: true,
      hold: 600,
      onShort: function (t) {
        var p = D.closestAttr(t, 'data-path', projEl);
        if (p) VbSelection.set(p.getAttribute('data-path'));
      },
      onTap: function (t) {
        var p = D.closestAttr(t, 'data-path', projEl);
        if (p) openOnPc(p);
      }
    });
    var unsubscribe = VbSelection.subscribe(function () {
      if (projList) { lastProjs = ''; renderProjects({ projects: projList }); }
      lastTasks = '';
      loadTasks();
    });

    renderState();
    loadState(); loadProjects(); loadTasks();
    var fast = D.every(3000, 15000, loadState);
    var mid = D.every(6000, 30000, loadProjects);
    var slow = D.every(10000, 60000, loadTasks);
    return {
      update: function () {},
      resize: function () {},
      event: function (name, d) {
        if (name !== 'viber' || !d) return;
        if (d.projects) { renderProjects(d); lastTasks = ''; loadState(); loadTasks(); return; }
        if (d.online !== undefined) setState(d);
      },
      destroy: function () { alive = false; unsubscribe(); D.stop(fast); D.stop(mid); D.stop(slow); }
    };
  });
})();
