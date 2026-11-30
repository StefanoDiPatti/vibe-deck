(function () {
  'use strict';

  class SectionRegistry {
    constructor() { this.items = []; }
    add(id, label, fallback) { this.items.push({ id: id, label: label, fallback: !!fallback }); return this; }
    has(id) { return this.items.some((s) => s.id === id); }
    first() { return (this.items.find((s) => s.fallback) || this.items[0]).id; }
  }

  class SectionRouter {
    constructor(registry, nav, main) {
      this.registry = registry;
      this.nav = nav;
      this.main = main;
      this.current = '';
      this.plugin = '';
      this.pendingCard = '';
      this.listeners = [];
    }

    cards(section) {
      return [].filter.call(this.main.querySelectorAll('.card'), (c) => this.sectionOf(c) === section);
    }

    sectionOf(card) {
      if (card.dataset.section) return card.dataset.section;
      return card.parentNode && card.parentNode.id === 'plugin-cards' ? 'plugins' : 'pages';
    }

    pluginCards() {
      return [].slice.call(document.querySelectorAll('#plugin-cards > .card'));
    }

    titleOf(card) {
      const h = card.querySelector('h2');
      return h ? h.textContent.trim() : card.id;
    }

    show(id, quiet) {
      if (!this.registry.has(id)) id = this.registry.first();
      this.current = id;
      this.apply();
      if (!quiet) {
        try { sessionStorage.setItem('panelSection', id); } catch (e) {}
        if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
      }
      this.listeners.forEach((fn) => fn(id));
    }

    apply() {
      [].forEach.call(this.main.querySelectorAll('.card'), (c) => {
        const sec = this.sectionOf(c);
        let on = sec === this.current;
        if (on && sec === 'plugins' && c.parentNode.id === 'plugin-cards') on = this.plugin === c.id;
        c.classList.toggle('sec-off', !on);
      });
      this.paintNav();
      this.paintPlugins();
    }

    paintNav() {
      this.nav.innerHTML = this.registry.items.map((s) => {
        const n = s.id === 'plugins' ? this.pluginCards().length : 0;
        return '<button type="button" role="tab" class="sec-tab' + (s.id === this.current ? ' on' : '') + '" aria-selected="' + (s.id === this.current) + '" data-sec="' + s.id + '">' + s.label + (n ? '<span class="sec-n">' + n + '</span>' : '') + '</button>';
      }).join('');
    }

    paintPlugins() {
      const bar = document.getElementById('plugin-tabs');
      if (!bar) return;
      const cards = this.pluginCards();
      bar.hidden = this.current !== 'plugins' || !cards.length;
      if (!cards.some((c) => c.id === this.plugin)) this.plugin = '';
      bar.innerHTML = '<button type="button" class="chip' + (this.plugin ? '' : ' on') + '" data-plug="">Gestione</button>' + cards.map((c) => '<button type="button" class="chip' + (c.id === this.plugin ? ' on' : '') + '" data-plug="' + c.id + '">' + this.titleOf(c).replace(/</g, '&lt;') + '</button>').join('');
      [].forEach.call(this.main.querySelectorAll('[data-section="plugins"]'), (c) => c.classList.toggle('sec-off', this.current !== 'plugins' || !!this.plugin));
    }

    reveal(cardId) {
      const card = document.getElementById(cardId);
      if (!card) return false;
      const sec = this.sectionOf(card);
      if (sec === 'plugins' && card.parentNode.id === 'plugin-cards') this.plugin = card.id;
      this.show(sec);
      return true;
    }

    route(hash, quiet) {
      if (this.registry.has(hash)) { this.show(hash, quiet); return true; }
      return /^[a-z0-9-]+-card$/.test(hash) && this.reveal(hash);
    }

    start() {
      this.nav.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sec]');
        if (b) this.show(b.dataset.sec);
      });
      const bar = document.getElementById('plugin-tabs');
      if (bar) {
        bar.addEventListener('click', (e) => {
          const b = e.target.closest('[data-plug]');
          if (!b) return;
          this.plugin = b.dataset.plug;
          this.apply();
        });
      }
      new MutationObserver(() => {
        this.apply();
        if (this.pendingCard && document.getElementById(this.pendingCard)) { const id = this.pendingCard; this.pendingCard = ''; this.reveal(id); }
      }).observe(document.getElementById('plugin-cards'), { childList: true });
      window.addEventListener('hashchange', () => this.route(location.hash.slice(1), true));
      let first = location.hash.slice(1);
      const deep = /^(install|pack|widget|theme)(-|=|$)/.exec(first);
      if (deep) first = deep[1] === 'theme' ? 'themes' : 'plugins';
      if (this.registry.has(first)) { this.show(first, true); return; }
      if (/^[a-z0-9-]+-card$/.test(first)) this.pendingCard = first;
      try { first = sessionStorage.getItem('panelSection') || ''; } catch (e) { first = ''; }
      this.show(first, true);
      if (this.pendingCard && document.getElementById(this.pendingCard)) { const id = this.pendingCard; this.pendingCard = ''; this.reveal(id); }
    }
  }

  const registry = new SectionRegistry()
    .add('pages', 'Pagine', true)
    .add('claude', 'Claude')
    .add('auto', 'Automazioni')
    .add('plugins', 'Plugin')
    .add('themes', 'Temi')
    .add('connect', 'Collega');

  function boot() {
    const router = new SectionRouter(registry, document.getElementById('sections'), document.querySelector('main'));
    window.PanelSections = router;
    router.start();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
