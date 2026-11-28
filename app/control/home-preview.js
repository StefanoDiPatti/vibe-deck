(function () {
  'use strict';
  const { api } = window.Panel;
  const $ = (id) => document.getElementById(id);
  const DEVICES = { tablet: { w: 1280, h: 800 }, phone: { w: 800, h: 360 } };

  class LiveFrame {
    constructor(frame, box) {
      this.frame = frame;
      this.box = box;
      this.device = 'tablet';
      this.ready = false;
      this.timer = null;
      this.onReady = null;
    }
    open(link) {
      const m = /[?&]t=([^&]+)/.exec(link || '');
      this.frame.src = location.origin + '/' + (m ? '?t=' + m[1] + '&preview=home' : '?preview=home');
      this.ready = false;
      this.wait();
      this.fit();
    }
    win() { try { return this.frame.contentWindow; } catch (e) { return null; } }
    wait() {
      clearTimeout(this.timer);
      const w = this.win();
      const boot = w && w.document && w.document.getElementById('boot');
      if (w && w.VibeHome && /hidden/.test(boot ? boot.className : 'hidden')) {
        this.ready = true;
        if (this.onReady) this.onReady();
        return;
      }
      this.timer = setTimeout(() => this.wait(), 300);
    }
    setDevice(name) {
      this.device = name;
      this.fit();
    }
    fit() {
      const d = DEVICES[this.device];
      const scale = Math.min(1, this.box.clientWidth / d.w);
      this.frame.style.width = d.w + 'px';
      this.frame.style.height = d.h + 'px';
      this.frame.style.transform = 'scale(' + scale + ')';
      this.frame.style.left = Math.max(0, Math.round((this.box.clientWidth - d.w * scale) / 2)) + 'px';
      this.box.style.height = Math.round(d.h * scale) + 'px';
    }
    show(page) {
      const w = this.win();
      if (!this.ready || !w || !w.VibeHome) return false;
      try { return w.VibeHome.preview(page); } catch (e) { return false; }
    }
  }

  class HomePreview {
    constructor() {
      this.live = new LiveFrame($('hm-live-frame'), $('hm-live-box'));
      this.pending = null;
      this.timer = null;
      this.seq = 0;
      this.opened = false;
      this.live.onReady = () => { if (this.pending) this.push(); };
    }

    async start() {
      try {
        const info = await api('GET', '/api/control/info');
        const link = ((info.pairing || [])[0] || {}).link || '';
        this.live.open(link);
        this.opened = true;
      } catch (e) { $('hm-live-state').textContent = e.message; }
      window.addEventListener('resize', () => this.live.fit());
      $('hm-live-dev').addEventListener('click', (e) => {
        const b = e.target.closest('[data-hmdev]');
        if (!b) return;
        this.live.setDevice(b.dataset.hmdev);
        [].forEach.call($('hm-live-dev').children, (x) => x.classList.toggle('on', x === b));
        this.push();
      });
    }

    update(draft) {
      this.pending = draft;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.push(), 250);
    }

    async push() {
      const d = this.pending;
      if (!d || !this.live.ready) return;
      const n = ++this.seq;
      const body = { id: d.target === 'new' ? '' : d.target, title: d.hm.title, icon: d.hm.icon, columns: d.hm.columns, rows: d.hm.rows, tiles: d.hm.tiles };
      try {
        const r = await api('POST', '/api/control/home/preview', body);
        if (n !== this.seq) return;
        $('hm-live-state').textContent = '';
        this.live.show(r.page);
      } catch (e) {
        if (n === this.seq) $('hm-live-state').textContent = e.message;
      }
    }
  }

  function boot() {
    if (!$('hm-live-frame')) return;
    const p = new HomePreview();
    window.HomePreview = p;
    p.start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
