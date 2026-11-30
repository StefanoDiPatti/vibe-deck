(function () {
  'use strict';

  const DEFAULT_PANEL = 'http://127.0.0.1:8787';
  const KEY = 'vd-panel';
  const TAGS = {
    streaming: 'Streaming', gaming: 'Gaming', music: 'Music', developer: 'Developer', creative: 'Creative', system: 'System',
    productivity: 'Productivity', weather: 'Weather', finance: 'Finance', news: 'News', science: 'Science', sport: 'Sport',
    fun: 'Fun', tools: 'Tools', voice: 'Voice', links: 'Links', deals: 'Deals'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function icon(n) { return (window.Icons && (Icons.html(n) || Icons.html('apps'))) || ''; }

  function panel() {
    const saved = (function () { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } })();
    return /^https?:\/\/[^/\s]+$/.test(saved) ? saved : DEFAULT_PANEL;
  }

  function setPanel(url) {
    const clean = String(url || '').trim().replace(/\/+$/, '').replace(/\/control$/, '');
    const full = /^https?:\/\//.test(clean) ? clean : 'http://' + clean;
    if (!/^https?:\/\/[^/\s]+$/.test(full)) return false;
    try { localStorage.setItem(KEY, full); } catch (e) { return false; }
    return true;
  }

  function panelLink(hash) { return panel() + '/control#' + hash; }

  function encode(obj) {
    return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decode(text) {
    try {
      const b64 = String(text).replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(decodeURIComponent(escape(atob(b64 + '==='.slice((b64.length + 3) % 4)))));
    } catch (e) { return null; }
  }

  function tagLabel(t) { return TAGS[t] || (t.charAt(0).toUpperCase() + t.slice(1)); }

  function deckSetting(el) {
    if (!el) return;
    function show() {
      el.innerHTML = 'Your deck: <code>' + esc(panel().replace(/^https?:\/\//, '')) + '</code> <button type="button" class="linkish">change</button>';
    }
    el.addEventListener('click', (e) => {
      if (!e.target.closest('button')) return;
      const next = window.prompt('Address of the PC running Vibe Deck (as in the control panel), e.g. 127.0.0.1:8787', panel().replace(/^https?:\/\//, ''));
      if (next === null) return;
      if (!setPanel(next)) window.alert('This address does not look right.');
      show();
    });
    show();
  }

  const GET_URL = 'https://github.com/StefanoDiPatti/vibe-deck#download';

  class DeckGate {
    constructor() { this.dialog = null; this.next = null; }
    known() { try { return !!(localStorage.getItem(KEY) || localStorage.getItem('vd-has-deck')); } catch (e) { return false; } }
    remember() { try { localStorage.setItem('vd-has-deck', '1'); } catch (e) { return; } }
    build() {
      const d = document.createElement('dialog');
      d.className = 'need-deck';
      d.innerHTML = '<h3>Do you have Vibe Deck on this PC?</h3>' +
        '<p>This opens the control panel of your deck, so Vibe Deck must be installed and running on this computer.</p>' +
        '<div class="row"><a class="btn primary" data-gate="get" href="' + GET_URL + '">Get Vibe Deck</a>' +
        '<button class="btn" type="button" data-gate="open">I have it, open the panel</button>' +
        '<button class="btn ghost" type="button" data-gate="close">Cancel</button></div>';
      d.addEventListener('click', (e) => {
        const b = e.target.closest('[data-gate]');
        if (!b) return;
        d.close();
        if (b.dataset.gate !== 'open') return;
        this.remember();
        this.next();
      });
      document.body.appendChild(d);
      return d;
    }
    run(next) {
      if (this.known() || typeof HTMLDialogElement === 'undefined') return next();
      this.next = next;
      this.dialog = this.dialog || this.build();
      this.dialog.showModal();
    }
    watch() {
      document.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a[href]');
        if (!a || a.href.indexOf(panel() + '/control#') !== 0 || this.known()) return;
        e.preventDefault();
        this.run(() => { location.href = a.href; });
      }, true);
    }
  }
  const gate = new DeckGate();
  gate.watch();

  window.Site = { withDeck: (next) => gate.run(next), esc: esc, icon: icon, panel: panel, setPanel: setPanel, panelLink: panelLink, encode: encode, decode: decode, tagLabel: tagLabel, deckSetting: deckSetting, TAGS: TAGS };
})();
