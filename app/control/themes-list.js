(function () {
  'use strict';
  const { esc, api, toast } = window.Panel;
  const $ = (id) => document.getElementById(id);
  const DEFAULT_SITE = 'https://stefanodipatti.github.io/vibe-deck/';

  class Catalog {
    constructor() { this.data = null; }
    async load() {
      this.data = await api('GET', '/api/control/themes');
      if (window.DockTheme && window.DockTheme.adopt) window.DockTheme.adopt(this.data.themes);
      return this.data;
    }
    adopt(r) {
      this.data = Object.assign({}, this.data, { themes: r.themes, tablet: r.tablet || [], defaultId: r.defaultId, maxTablet: r.maxTablet });
      if (window.DockTheme && window.DockTheme.adopt) window.DockTheme.adopt(r.themes);
    }
    site() { return ((this.data && this.data.site) || DEFAULT_SITE).replace(/\/?$/, '/'); }
    origin() { try { return new URL(this.site()).origin; } catch (e) { return ''; } }
    find(id) { return ((this.data && this.data.themes) || []).find((t) => t.id === id) || null; }
    name(id) { const t = this.find(id); return t ? t.name : id; }
  }

  class ThemeList {
    constructor(catalog) { this.catalog = catalog; }

    traits(t) {
      const out = [(t.custom ? 'tuo' : t.modified ? 'modificato' : 'di base'), 'stile ' + t.style];
      if (t.font) out.push('font ' + (t.font.id === 'custom' ? (t.font.name || 'importato') : t.font.id));
      if (t.gradient) out.push('sfumatura');
      if (t.background) out.push('sfondo ' + t.background.opacity + '%');
      return out;
    }

    row(t, d) {
      const onTablet = t.id === d.defaultId || d.tablet.indexOf(t.id) >= 0;
      const full = !onTablet && d.tablet.length >= d.maxTablet;
      const sw = [t.palette.bg, t.palette.surface, t.palette.accent].map((c) => '<i style="background:' + esc(c) + '"></i>').join('');
      const acts = [];
      if (t.id === d.defaultId) acts.push('<span class="pill ok">SEMPRE SUL TABLET</span>');
      else acts.push('<button class="btn ' + (onTablet ? 'ghost' : 'primary') + ' small-btn" type="button" data-tablet="' + esc(t.id) + '"' + (full ? ' disabled title="Il tablet ne tiene al massimo ' + d.maxTablet + '"' : '') + '>' + (onTablet ? 'Togli dal tablet' : 'Mostra sul tablet') + '</button>');
      acts.push('<button class="btn ghost small-btn" type="button" data-edit="' + esc(t.id) + '">Modifica</button>');
      if (t.custom) acts.push('<button class="btn ghost small-btn" type="button" data-del="' + esc(t.id) + '">Elimina</button>');
      else if (t.modified) acts.push('<button class="btn ghost small-btn" type="button" data-del="' + esc(t.id) + '">Rimetti gli originali</button>');
      return '<div class="mk-row th-row" data-theme-row="' + esc(t.id) + '"><span class="th-sw" aria-hidden="true">' + sw + '</span>' +
        '<span class="txt"><span class="name">' + esc(t.name) + (onTablet && t.id !== d.defaultId ? ' <small>sul tablet</small>' : '') + '</span><span class="desc">' + esc(this.traits(t).join(' · ')) + '</span></span>' +
        '<span class="th-acts">' + acts.join('') + '</span></div>';
    }

    render() {
      const d = this.catalog.data;
      if (!d) return;
      $('th-list').innerHTML = d.themes.map((t) => this.row(t, d)).join('');
      $('th-state').textContent = d.themes.length + ' TEMI';
      $('th-tablet-count').textContent = 'Sul tablet: il predefinito + ' + d.tablet.length + ' di ' + d.maxTablet;
      $('th-create').href = this.catalog.site() + 'themes.html';
      $('th-market').href = this.catalog.site() + 'market.html#themes';
    }
  }

  class SiteBridge {
    constructor(catalog, list, ui) {
      this.catalog = catalog;
      this.list = list;
      this.ui = ui;
      this.editor = null;
      window.addEventListener('message', (e) => this.onMessage(e));
    }

    edit(id) {
      const win = window.open(this.catalog.site() + 'themes.html?from=panel', '_blank');
      if (!win) { toast('Consenti i pop-up per aprire l\'editor', 'err'); return; }
      this.editor = { win: win, id: id };
    }

    announce() {
      if (window.opener) { try { window.opener.postMessage({ type: 'vd-panel-ready' }, '*'); } catch (e) { return; } }
    }

    async onMessage(e) {
      const d = e.data;
      if (!d || typeof d !== 'object' || e.origin !== this.catalog.origin()) return;
      if (d.type === 'vd-theme-editor-ready' && this.editor && e.source === this.editor.win) {
        try {
          const theme = await api('GET', '/api/control/themes/get?id=' + encodeURIComponent(this.editor.id));
          this.editor.win.postMessage({ type: 'vd-theme-load', id: this.editor.id, theme: theme }, '*');
        } catch (err) { toast(err.message, 'err'); }
      } else if (d.type === 'vd-theme-offer' && d.theme) {
        if (/^#theme/.test(location.hash)) history.replaceState(null, '', location.pathname);
        this.ui.offer(d, e.source);
      }
    }
  }

  class OfferDialog {
    constructor(catalog, refresh) { this.catalog = catalog; this.refresh = refresh; }

    html(t, existing) {
      const pal = t.palette || {};
      const sw = ['bg', 'surface', 'raised', 'line', 'text', 'muted', 'accent', 'ok', 'warn', 'err'].map((k) => '<i style="background:' + esc(pal[k] || '#000') + '"></i>').join('');
      const items = [];
      items.push('Stile: ' + esc(t.style));
      items.push('Font: ' + (t.font ? esc(t.font.id === 'custom' ? 'file importato (' + (t.font.name || 'senza nome') + ')' : t.font.id) : 'quello del tablet'));
      items.push('Sfumatura: ' + (t.gradient ? 'sì (verso ' + esc(t.gradient.to) + ')' : 'no'));
      items.push('Sfondo: ' + (t.background ? 'immagine al ' + esc(String(t.background.opacity)) + '%' : 'nessuno'));
      const bg = t.background && /^data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+\/=]+$/.test(t.background.data || '') ? '<div class="th-offer-bg" style="background-image:url(' + t.background.data + ')"></div>' : '';
      return '<div class="cd-top"><div><b>' + esc(t.name) + '</b><div class="hint small">' + (existing ? 'Sostituisce il tema "' + esc(existing.name) + '"' : 'Un tema nuovo') + '</div></div></div>' +
        '<div class="th-offer-sw">' + sw + '</div>' + bg + '<ul class="th-offer-list">' + items.map((x) => '<li>' + x + '</li>').join('') + '</ul>' +
        '<p class="hint small">Resta solo su questo PC. Poi lo metti sul tablet dalla lista dei temi.</p>';
    }

    open(offer, source) {
      const t = offer.theme;
      const existing = offer.id ? this.catalog.find(offer.id) : null;
      const dlg = window.Installed && window.Installed.dialog;
      if (!dlg) { toast('Il pannello non è pronto: riprova', 'err'); return; }
      dlg.open({
        title: existing ? 'Aggiornare questo tema?' : 'Aggiungere questo tema?',
        html: this.html(t, existing),
        ok: existing ? 'Aggiorna' : 'Aggiungi ai miei temi',
        onOk: async () => {
          const body = { name: t.name, style: t.style, palette: t.palette, font: t.font, background: t.background, gradient: t.gradient };
          if (existing) body.id = existing.id;
          const r = await api('POST', '/api/control/themes/save', body);
          this.refresh(r);
          toast('Tema salvato: ' + (r.theme ? r.theme.name : t.name) + '. Per averlo sul tablet premi "Mostra sul tablet"', 'ok');
          try { if (source) source.postMessage({ type: 'vd-theme-saved', id: r.id }, '*'); } catch (e) { return; }
        }
      });
    }
  }

  class MarketTheme {
    constructor(catalog, refresh) { this.catalog = catalog; this.refresh = refresh; }

    async ask(id) {
      const dlg = window.Installed && window.Installed.dialog;
      if (!dlg) return;
      dlg.open({ title: 'Market dei temi', html: '<p class="hint">Carico "' + esc(id) + '" dal market…</p>' });
      let e;
      try { e = await api('GET', '/api/control/market/themes/entry?id=' + encodeURIComponent(id)); } catch (err) {
        dlg.open({ title: 'Non trovato', html: '<p class="hint err">' + esc(err.message) + '</p>' });
        return;
      }
      const sw = (e.sw || []).map((c) => '<i style="background:' + esc(c) + '"></i>').join('');
      const traits = [];
      traits.push('Stile: ' + esc(e.style || 'classic'));
      traits.push('Font: ' + (e.font ? esc(e.font) : 'quello del tablet'));
      traits.push('Sfumatura: ' + (e.gradient ? 'sì' : 'no'));
      traits.push('Sfondo: ' + (e.background ? 'immagine' : 'nessuno'));
      let ok = 'Installa', note = '', blocked = false;
      if (e.state === 'installed') { blocked = true; note = '<p class="hint">Già installato: niente da fare.</p>'; }
      else if (e.state === 'taken') { blocked = true; note = '<p class="hint err">Hai già un tuo tema con questo nome: eliminalo o rinominalo prima.</p>'; }
      else if (e.state === 'update') { ok = 'Aggiorna a ' + e.version; note = '<p class="hint">Hai la ' + esc(e.installedVersion) + '.</p>'; }
      dlg.open({
        title: 'Installare questo tema?',
        html: '<div class="cd-top"><div><b>' + esc(e.name || e.id) + '</b><div class="hint small">' + (e.author ? 'di ' + esc(e.author) + ' · ' : '') + 'v' + esc(e.version) + '</div></div></div>' +
          '<p>' + esc(e.description || '') + '</p><div class="th-offer-sw">' + sw + '</div><ul class="th-offer-list">' + traits.map((x) => '<li>' + x + '</li>').join('') + '</ul>' + note +
          '<p class="hint small">Solo colori, font e immagini, controllati con l\'impronta del market: niente codice. Poi lo metti sul tablet dalla lista dei temi.</p>',
        ok: blocked ? '' : ok,
        onOk: blocked ? null : async () => {
          const r = await api('POST', '/api/control/market/themes/install', { id: id });
          this.refresh(r);
          toast('Tema installato: ' + (r.name || id) + '. Per averlo sul tablet premi "Mostra sul tablet"', 'ok');
        }
      });
    }

    route() {
      const m = /^#theme=([a-z0-9-]+)$/.exec(location.hash);
      if (m) this.ask(m[1]);
    }
  }

  async function start() {
    if (!$('themes-card')) return;
    const catalog = new Catalog();
    const list = new ThemeList(catalog);
    const refresh = (r) => { catalog.adopt(r); list.render(); };
    const dialog = new OfferDialog(catalog, refresh);
    const marketTheme = new MarketTheme(catalog, refresh);
    const bridge = new SiteBridge(catalog, list, { offer: (o, src) => dialog.open(o, src) });
    $('themes-card').addEventListener('click', async (e) => {
      const tab = e.target.closest('[data-tablet]');
      const edit = e.target.closest('[data-edit]');
      const del = e.target.closest('[data-del]');
      try {
        if (tab) {
          const id = tab.dataset.tablet;
          const ids = catalog.data.tablet.slice();
          const i = ids.indexOf(id);
          if (i >= 0) ids.splice(i, 1); else ids.push(id);
          const r = await api('POST', '/api/control/themes/tablet', { ids: ids });
          refresh(r);
          toast('Sul tablet: ' + [r.defaultId].concat(r.tablet).map((x) => catalog.name(x)).join(', '), 'ok');
        } else if (edit) bridge.edit(edit.dataset.edit);
        else if (del) {
          const t = catalog.find(del.dataset.del);
          if (!t || !window.confirm(t.custom ? 'Elimino il tema "' + t.name + '"?' : 'Rimetto i colori originali di ' + t.name + '?')) return;
          const r = await api('POST', '/api/control/themes/reset', { id: t.id });
          refresh(r);
          toast(t.custom ? 'Tema eliminato' : 'Tema di base ripristinato', 'ok');
        }
      } catch (err) { toast(err.message, 'err'); }
    });
    try { await catalog.load(); list.render(); } catch (e) { $('th-list').innerHTML = '<p class="hint err">' + esc(e.message) + '</p>'; }
    if (location.hash === '#theme-inbox') bridge.announce();
    marketTheme.route();
    window.addEventListener('hashchange', () => marketTheme.route());
    window.ThemesList = { catalog: catalog, list: list, bridge: bridge, dialog: dialog, market: marketTheme };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
