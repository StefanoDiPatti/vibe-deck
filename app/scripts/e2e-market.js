'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { sleep, waitFor, Session, Report, Hand, serveStatic } = require('./e2e-lib');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const REGISTRY = path.resolve(process.env.E2E_REGISTRY || path.join(__dirname, '..', '..', '..', 'vibe-deck-plugins'));
const PLUGINS = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-plugins-'));
const CONFIG = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-config-'));
const SITE = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-site-'));
const REG = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-registry-'));
const REG_PORT = 8795;
const SITE_PORT = 8796;
const INDEX = 'http://127.0.0.1:' + REG_PORT + '/index.json';
const SITE_URL = 'http://127.0.0.1:' + SITE_PORT;
const SUNSET = { bg: '#17111c', surface: '#221a29', raised: '#2c2134', line: '#3d2e47', text: '#f3e9f1', muted: '#a593a8', accent: '#ff7a59', ok: '#5fd38d', warn: '#ffc857', err: '#ff4f6d' };
const TEST_THEMES = [
  { id: 'e2e-ocean', name: 'E2E Ocean', description: 'Blue test theme', author: 'tester', version: '1.0.0', tags: ['dark'], style: 'classic', palette: SUNSET, font: { id: 'serif' }, gradient: { to: '#0f3b57', angle: 'down', amount: 100 } },
  { id: 'e2e-taken', name: 'E2E Taken', description: 'A theme whose name you already use', author: 'tester', version: '1.0.0', tags: ['light'], style: 'material', palette: SUNSET }
];
const TEST_PACK = { id: 'e2e-musica', name: 'Music pack (e2e)', description: 'Charts and music controls', author: 'StefanoDiPatti', icon: 'music', tags: ['music'], includes: ['classifiche-musica', 'comandi-musica'] };

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  fs.readdirSync(from, { withFileTypes: true }).forEach(function (d) {
    if (d.name === '.git') return;
    if (d.isDirectory()) copyDir(path.join(from, d.name), path.join(to, d.name));
    else fs.copyFileSync(path.join(from, d.name), path.join(to, d.name));
  });
}

async function openPanel(cdp, url) {
  await cdp.send('Page.navigate', { url: url });
  return waitFor(function () { return cdp.eval('document.getElementById("confirm-dlg").open&&!/Carico/.test(document.getElementById("cd-body").textContent)&&document.getElementById("cd-body").textContent'); }, 15000, 'conferma').catch(function () { return ''; });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  if (!fs.existsSync(path.join(REGISTRY, 'index.json'))) {
    report.check('registro del market', false, 'non trovo ' + REGISTRY + ' (E2E_REGISTRY=cartella di vibe-deck-plugins)');
    report.end();
  }
  copyDir(REGISTRY, REG);
  const index = JSON.parse(fs.readFileSync(path.join(REG, 'index.json'), 'utf8'));
  if (!(index.packs || []).length) index.packs = [TEST_PACK];
  const crypto = require('crypto');
  function publishTheme(t) {
    const text = JSON.stringify({ format: 1, theme: t });
    const file = 'packages/' + t.id + '-' + t.version + '.vdt.json';
    fs.mkdirSync(path.join(REG, 'packages'), { recursive: true });
    fs.writeFileSync(path.join(REG, file), text);
    index.themes = (index.themes || []).filter(function (x) { return x.id !== t.id; }).concat([{
      id: t.id, name: t.name, description: t.description, author: t.author, version: t.version, tags: t.tags, style: t.style,
      sw: [t.palette.bg, t.palette.surface, t.palette.accent], font: t.font ? t.font.id : null, gradient: !!t.gradient, background: false,
      url: file, sha256: crypto.createHash('sha256').update(text).digest('hex'), size: text.length
    }]);
    fs.writeFileSync(path.join(REG, 'index.json'), JSON.stringify(index));
  }
  TEST_THEMES.forEach(publishTheme);
  fs.writeFileSync(path.join(REG, 'index.json'), JSON.stringify(index));
  const INDEXED = index.plugins;
  const NEWS = INDEXED.filter(function (p) { return (p.tags || []).indexOf('news') >= 0; }).length;
  const PACK = index.packs[0];
  const SINGLE = INDEXED.filter(function (p) { return PACK.includes.indexOf(p.id) < 0 && (p.permissions && p.permissions.http || []).length; })[0];
  execFileSync(process.execPath, [path.join(__dirname, 'build-site.js'), SITE], { stdio: 'ignore' });
  const official = JSON.parse(fs.readFileSync(path.join(SITE, 'data', 'official.json'), 'utf8')).plugins;
  const OFF_PACKS = official.filter(function (p) { return p.type === 'pack'; }).length;
  const OFF_PLUGINS = official.length - OFF_PACKS;
  const reg = await serveStatic(REG, REG_PORT);
  const site = await serveStatic(SITE, SITE_PORT);
  const s = new Session({ port: 8794, cdpPort: 9335, env: { DOCK_PLUGINS_DIR: PLUGINS, DOCK_MARKET_INDEX: INDEX, DOCK_CONFIG_DIR: CONFIG } });
  try {
    await s.start();
    const cdp = s.cdp;
    const hand = new Hand(cdp);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=window.__errors||[];window.addEventListener("error",function(e){window.__errors.push(e.message);});window.confirm=function(){return true;};' });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: SITE_URL + '/market.html' });
    await cdp.eval('localStorage.setItem("vd-panel",' + JSON.stringify(s.base) + ');true');

    for (const dev of [{ name: 'desktop', w: 1400, h: 1000, mobile: false }, { name: 'telefono', w: 390, h: 844, mobile: true }]) {
      report.group('Sito: market (' + dev.name + ')');
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: dev.w, height: dev.h, deviceScaleFactor: dev.mobile ? 2 : 1, mobile: dev.mobile });
      await cdp.send('Page.navigate', { url: SITE_URL + '/market.html?index=' + encodeURIComponent(INDEX) });
      const counts = await waitFor(function () { return cdp.eval('(function(){var p=document.querySelectorAll("#packs .card").length,c=document.querySelectorAll("#cards .card").length;return c>1&&{packs:p,cards:c};})()'); }, 15000, 'card').catch(function () { return null; });
      report.check('prima i pack pronti (ufficiali + del market), poi tutti i plugin', counts && counts.packs === OFF_PACKS + index.packs.length && counts.cards === Math.min(24, OFF_PLUGINS + INDEXED.length), JSON.stringify(counts));
      report.check('i pack mostrano i plugin che contengono', await cdp.eval('document.querySelector("#packs .card[data-id=' + PACK.id + '] .incl").children.length===' + PACK.includes.length));
      report.check('icone vere nelle card', await cdp.eval('[].slice.call(document.querySelectorAll(".card .card-ico")).every(function(i){return !!i.querySelector("svg");})'));
      report.check('niente scorrimento orizzontale', await cdp.eval('document.documentElement.scrollWidth<=window.innerWidth+1'));
      await hand.fill('#q', SINGLE.name.split(' ')[0].toLowerCase());
      report.check('ricerca per testo', await cdp.eval('!!document.querySelector("#cards .card[data-id=\'' + SINGLE.id + '\']")&&document.querySelectorAll("#cards .card").length<' + (OFF_PLUGINS + INDEXED.length)));
      await hand.fill('#q', 'stefanodipatti');
      report.check('ricerca per autore', await cdp.eval('document.querySelectorAll("#cards .card").length>=' + INDEXED.length));
      await cdp.eval('(function(){var q=document.getElementById("q");q.value="";q.dispatchEvent(new Event("input"));return true;})()');
      await hand.click('#tags [data-tag="news"]');
      report.check('filtro per categoria', await cdp.eval('document.querySelectorAll("#cards .card").length===' + NEWS));
      await hand.click('#tags [data-tag="streaming"]');
      const streaming = await cdp.eval('[].slice.call(document.querySelectorAll("#cards .card")).map(function(c){return c.dataset.id;}).sort().join(",")+"|"+[].slice.call(document.querySelectorAll("#packs .card")).map(function(c){return c.dataset.id;}).join(",")');
      report.check('categoria Streaming: OBS, Twitch e il loro pack', streaming === 'obs,twitch|streaming', streaming);
      await hand.click('#tags [data-tag=""]');
      const hrefs = await cdp.eval('JSON.stringify({one:document.querySelector("#cards .card[data-id=\'' + SINGLE.id + '\'] [data-act=install]").getAttribute("href"),pack:document.querySelector("#packs .card[data-id=\'' + PACK.id + '\'] [data-act=install]").getAttribute("href"),off:document.querySelector("#packs .card[data-id=streaming] [data-act=install]").getAttribute("href")})');
      const h = JSON.parse(hrefs);
      report.check('"Install" e "Turn on" portano alla conferma nel pannello della dock', h.one === s.base + '/control#install=' + SINGLE.id && h.pack === s.base + '/control#install=' + PACK.id && h.off === s.base + '/control#pack=streaming', hrefs);
      await cdp.eval('window.scrollTo({top:0,behavior:"instant"});true');
      await sleep(400);
      await cdp.screenshot(path.join(OUT, 'market-sito-' + dev.name + '.png'));
    }
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });

    report.group('Sito → pannello: un plugin del market');
    let dlg = await openPanel(cdp, s.base + '/control#install=' + SINGLE.id);
    const host = SINGLE.permissions.http[0];
    report.check('la conferma dice cosa installa e da quali siti legge', dlg.indexOf(SINGLE.name) >= 0 && dlg.indexOf(host) >= 0, dlg.slice(0, 120));
    await hand.click('#cd-ok');
    const one = await waitFor(function () { return fs.existsSync(path.join(PLUGINS, SINGLE.id, 'plugin.json')) && cdp.eval('document.getElementById("in-market").textContent.indexOf(' + JSON.stringify(SINGLE.name) + ')>=0'); }, 10000, 'installato').catch(function () { return false; });
    report.check('installato e mostrato in "Dal market"', one);
    report.check('il link è sparito dall\'indirizzo', await cdp.eval('location.hash===""'));
    dlg = await openPanel(cdp, s.base + '/control#install=' + SINGLE.id);
    report.check('di nuovo lo stesso: "già installato", niente da confermare', /Già installato/.test(dlg) && await cdp.eval('document.getElementById("cd-ok").hidden'));
    await hand.click('#cd-cancel');

    report.group('Sito → pannello: un pack del market');
    dlg = await openPanel(cdp, s.base + '/control#install=' + PACK.id);
    report.check('la conferma elenca i plugin del pack', PACK.includes.every(function (n) { return dlg.indexOf(INDEXED.filter(function (p) { return p.id === n; })[0].name) >= 0; }), dlg.slice(0, 140));
    await cdp.screenshot(path.join(OUT, 'market-conferma-pack.png'));
    await hand.click('#cd-ok');
    const all = await waitFor(function () { return PACK.includes.every(function (n) { return fs.existsSync(path.join(PLUGINS, n, 'plugin.json')); }); }, 15000, 'pack').catch(function () { return false; });
    report.check('tutti i plugin del pack installati', all);
    const info = await s.api('GET', '/api/control/info', null, { 'x-dock-control': '1' });
    report.check('i loro widget sono nel catalogo della HOME', PACK.includes.every(function (n) { return info.homeEditor.catalog.some(function (c) { return c.id.indexOf(n + '.') === 0; }); }));

    report.group('Sito → pannello: un pack ufficiale');
    await s.api('POST', '/api/control/plugins/switch', { id: 'streaming', on: false }, { 'x-dock-control': '1' });
    dlg = await openPanel(cdp, s.base + '/control#pack=streaming');
    report.check('"Turn on" chiede di accendere il pack spento', /OBS Studio/.test(dlg) && /Twitch/.test(dlg) && (await cdp.eval('document.getElementById("cd-ok").textContent')) === 'Accendi', dlg.slice(0, 100));
    await hand.click('#cd-ok');
    const on = await waitFor(async function () { const r = await s.api('GET', '/api/control/installed', null, { 'x-dock-control': '1' }); return r.packs.filter(function (p) { return p.id === 'streaming'; })[0].state === 'on'; }, 8000, 'acceso').catch(function () { return false; });
    report.check('pack acceso', on);
    report.check('riacceso senza riavvio (il codice era ancora caricato)', await cdp.eval('document.getElementById("in-restart").hidden'));

    report.group('Pannello: scheda Installati');
    await hand.click('#installed-card [data-sw="twitch"]');
    const twOff = await waitFor(async function () { const r = await s.api('GET', '/api/control/installed', null, { 'x-dock-control': '1' }); return r.packs.filter(function (p) { return p.id === 'streaming'; })[0].state === 'partial'; }, 8000, 'spento').catch(function () { return false; });
    report.check('un tocco su un plugin del pack lo spegne (pack "in parte")', twOff && await cdp.eval('/IN PARTE/.test(document.querySelector("[data-pack=streaming]").textContent)'));
    report.check('spegnere un plugin con codice chiede di riavviare la dock', await cdp.eval('!document.getElementById("in-restart").hidden'));
    await hand.click('#installed-card [data-rm-market="' + SINGLE.id + '"]');
    const gone = await waitFor(function () { return !fs.existsSync(path.join(PLUGINS, SINGLE.id)); }, 8000, 'tolto').catch(function () { return false; });
    report.check('"Togli" rimuove un plugin del market', gone);
    await cdp.eval('(window.PanelSections.show("plugins"),document.getElementById("installed-card")).scrollIntoView();true');
    await sleep(400);
    await cdp.screenshot(path.join(OUT, 'market-installati.png'));
    report.check('nel pannello non ci sono più editor e market', await cdp.eval('!document.getElementById("editor-card")&&!document.getElementById("market-card")&&/sito/.test(document.getElementById("site-create").textContent)'));

    report.group('Pannello: installa un plugin da cartella');
    const MINE = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-mine-'));
    const good = path.join(MINE, 'ciao-mondo');
    const evil = path.join(MINE, 'cattivo');
    fs.mkdirSync(path.join(good, 'widgets'), { recursive: true });
    fs.mkdirSync(evil, { recursive: true });
    fs.writeFileSync(path.join(good, 'plugin.json'), JSON.stringify({ id: 'ciao-mondo', name: 'Ciao mondo', version: '1.0.0', author: 'io', description: 'Un saluto', engine: '>=2.2.0', permissions: { http: ['api.example.com'] } }));
    fs.writeFileSync(path.join(good, 'widgets', 'saluto.json'), JSON.stringify({ name: 'Saluto', shape: 'text', source: { type: 'static', data: { t: 'ciao' } }, show: { text: '{{t}}' } }));
    fs.writeFileSync(path.join(evil, 'plugin.json'), JSON.stringify({ id: 'cattivo', name: 'Cattivo', version: '1.0.0' }));
    fs.writeFileSync(path.join(evil, 'index.js'), "require('child_process').exec('ls');\n");
    await cdp.send('Page.navigate', { url: s.base + '/control#plugins' });
    await waitFor(function () { return cdp.eval('!!document.getElementById("in-src")'); }, 10000, 'pannello');
    await cdp.eval('(window.PanelSections.show("plugins"),document.getElementById("installed-card")).scrollIntoView();true');
    await hand.fill('#in-src', evil);
    await hand.click('#in-src-btn');
    dlg = await waitFor(function () { return cdp.eval('document.getElementById("confirm-dlg").open&&document.getElementById("cd-body").textContent'); }, 8000, 'esito').catch(function () { return ''; });
    report.check('un plugin che non rispetta le regole è bloccato e spiega perché', /non si può installare/.test(await cdp.eval('document.getElementById("cd-title").textContent')) && /child_process|programmi/.test(dlg) && await cdp.eval('document.getElementById("cd-ok").hidden'), dlg.slice(0, 160));
    await cdp.screenshot(path.join(OUT, 'installa-bloccato.png'));
    await hand.click('#cd-cancel');
    await hand.fill('#in-src', good);
    await hand.click('#in-src-btn');
    dlg = await waitFor(function () { return cdp.eval('document.getElementById("confirm-dlg").open&&document.getElementById("cd-body").textContent'); }, 8000, 'conferma').catch(function () { return ''; });
    report.check('la conferma mostra nome, autore, permessi e "solo JSON"', /Ciao mondo/.test(dlg) && /api\.example\.com/.test(dlg) && /nessun codice/.test(dlg), dlg.slice(0, 200));
    await cdp.screenshot(path.join(OUT, 'installa-conferma.png'));
    await hand.click('#cd-ok');
    const mine = await waitFor(function () { return fs.existsSync(path.join(PLUGINS, 'ciao-mondo', 'widgets', 'saluto.json')) && cdp.eval('/installato a mano/.test(document.getElementById("in-market").textContent)'); }, 10000, 'installato').catch(function () { return false; });
    report.check('installato e segnato "installato a mano"', mine);
    await hand.click('#installed-card [data-rm-market="ciao-mondo"]');
    report.check('"Togli" lo rimuove', await waitFor(function () { return !fs.existsSync(path.join(PLUGINS, 'ciao-mondo')); }, 8000, 'tolto').catch(function () { return false; }));
    fs.rmSync(MINE, { recursive: true, force: true });

    report.group('Sito: i temi nel market');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: SITE_URL + '/market.html?index=' + encodeURIComponent(INDEX) });
    const themeCards = await waitFor(function () { return cdp.eval('document.querySelectorAll("#theme-cards .card").length'); }, 15000, 'temi').catch(function () { return 0; });
    report.check('la sezione Themes mostra tutti i temi del market', themeCards === index.themes.length, themeCards + ' di ' + index.themes.length);
    report.check('ogni tema ha i suoi colori, l\'autore e un Install', await cdp.eval('[].every.call(document.querySelectorAll("#theme-cards .card"),function(c){return c.querySelectorAll(".theme-sw i").length===3&&/^by /.test(c.querySelector(".meta").textContent)&&!!c.querySelector("[data-act=install-theme]");})'));
    const lnk = await cdp.eval('document.querySelector("#theme-cards [data-id=e2e-ocean] [data-act=install-theme]").getAttribute("href")');
    report.check('"Install" porta alla conferma nel pannello della dock', lnk === s.base + '/control#theme=e2e-ocean', lnk);
    report.check('mostra anche stile, font e sfumatura', await cdp.eval('/font: serif/.test(document.querySelector("#theme-cards [data-id=e2e-ocean]").textContent)&&/gradient/.test(document.querySelector("#theme-cards [data-id=e2e-ocean]").textContent)'));
    await hand.fill('#q', 'E2E Ocean');
    report.check('la ricerca filtra anche i temi', await cdp.eval('document.querySelectorAll("#theme-cards .card").length===1'));
    await hand.fill('#q', '');
    await cdp.eval('(function(){var q=document.getElementById("q");q.value="";q.dispatchEvent(new Event("input"));return true;})()');
    report.check('c\'è il link "Create a theme" nel menu', await cdp.eval('!!document.querySelector("nav a[href=\\"themes.html\\"]")'));
    await cdp.eval('document.getElementById("themes").scrollIntoView();true');
    await sleep(400);
    await cdp.screenshot(path.join(OUT, 'market-temi.png'));
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#theme-cards .card").length>0'); }, 15000, 'temi telefono');
    report.check('sul telefono i temi non creano scorrimento orizzontale', await cdp.eval('document.documentElement.scrollWidth<=window.innerWidth+1'));
    await cdp.screenshot(path.join(OUT, 'market-temi-telefono.png'));
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });

    report.group('Sito → pannello: installare un tema del market');
    dlg = await openPanel(cdp, s.base + '/control#theme=e2e-ocean');
    report.check('la conferma mostra nome, autore, colori e cosa contiene', /E2E Ocean/.test(dlg) && /tester/.test(dlg) && /Font: serif/.test(dlg) && /Sfumatura: sì/.test(dlg) && await cdp.eval('document.querySelectorAll("#cd-body .th-offer-sw i").length===3'), dlg.slice(0, 140));
    report.check('titolo "Installare questo tema?" e pulsante Installa', (await cdp.eval('document.getElementById("cd-title").textContent')) === 'Installare questo tema?' && (await cdp.eval('document.getElementById("cd-ok").textContent')) === 'Installa');
    await cdp.screenshot(path.join(OUT, 'market-tema-conferma.png'));
    await hand.click('#cd-ok');
    const inst = await waitFor(async function () { return (await s.api('GET', '/api/control/themes', null, { 'x-dock-control': '1' })).themes.filter(function (t) { return t.id === 'u-e2e-ocean'; })[0]; }, 10000, 'tema installato').catch(function () { return null; });
    report.check('installato tra i tuoi temi, con font e sfumatura', !!inst && inst.custom && inst.font.id === 'serif' && inst.gradient.to === '#0f3b57' && inst.name === 'E2E Ocean');
    report.check('compare nell\'elenco dei temi del pannello', await waitFor(function () { return cdp.eval('!!document.querySelector("[data-theme-row=u-e2e-ocean]")'); }, 8000, 'riga').then(function () { return true; }, function () { return false; }));
    report.check('il link è sparito dall\'indirizzo', await cdp.eval('location.hash===""'));
    dlg = await openPanel(cdp, s.base + '/control#theme=e2e-ocean');
    report.check('di nuovo lo stesso: "già installato", niente da confermare', /Già installato/.test(dlg) && await cdp.eval('document.getElementById("cd-ok").hidden'));
    await hand.click('#cd-cancel');
    TEST_THEMES[0].version = '1.1.0';
    TEST_THEMES[0].font = { id: 'mono' };
    publishTheme(TEST_THEMES[0]);
    dlg = await openPanel(cdp, s.base + '/control#theme=e2e-ocean');
    report.check('con una versione nuova: "Aggiorna a 1.1.0"', /Hai la 1\.0\.0/.test(dlg) && (await cdp.eval('document.getElementById("cd-ok").textContent')) === 'Aggiorna a 1.1.0', dlg.slice(0, 120));
    await hand.click('#cd-ok');
    report.check('aggiornato: stesso tema, nuovo font', await waitFor(async function () { const l = (await s.api('GET', '/api/control/themes', null, { 'x-dock-control': '1' })).themes; return l.filter(function (t) { return t.id === 'u-e2e-ocean'; }).length === 1 && l.filter(function (t) { return t.id === 'u-e2e-ocean'; })[0].font.id === 'mono'; }, 10000, 'aggiornato').then(function () { return true; }, function () { return false; }));
    const takenId = (await s.api('POST', '/api/control/themes/save', { name: 'E2E Taken', style: 'classic', palette: SUNSET }, { 'x-dock-control': '1' })).id;
    dlg = await openPanel(cdp, s.base + '/control#theme=e2e-taken');
    report.check('se hai già un tuo tema con quel nome: spiega e non installa', takenId === 'u-e2e-taken' && /già un tuo tema/.test(dlg) && await cdp.eval('document.getElementById("cd-ok").hidden'), takenId + ' ' + dlg.slice(0, 100));
    await hand.click('#cd-cancel');
    dlg = await openPanel(cdp, s.base + '/control#theme=non-esiste');
    report.check('un tema che non c\'è: messaggio chiaro', /non è nel market/.test(await cdp.eval('document.getElementById("cd-body").textContent')));
    await hand.click('#cd-cancel');

    const errors = await cdp.eval('window.__errors||[]');
    report.check('nessun errore JavaScript', !errors.length, errors.join(' | '));
    console.log('\nScreenshot in ' + OUT);
  } catch (e) {
    report.check('prova completata', false, e.message);
  } finally {
    await s.stop();
    reg.close();
    site.close();
    [PLUGINS, CONFIG, SITE, REG].forEach(function (d) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { } });
  }
  report.end();
}

main();
