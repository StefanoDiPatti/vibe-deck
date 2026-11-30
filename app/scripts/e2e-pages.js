'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, waitFor, Session, Report, Hand, Finger } = require('./e2e-lib');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const CTRL = { 'x-dock-control': '1' };

function shot(cdp, name) {
  return cdp.send('Page.captureScreenshot', { format: 'png' }).then(function (r) { fs.writeFileSync(path.join(OUT, name), Buffer.from(r.data, 'base64')); });
}

async function singleGame(s, cdp, hand, report) {
  report.group('Pannello: un gioco solo come widget');
  const exe = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-game-')), 'stardew.sh');
  fs.writeFileSync(exe, 'x');
  await s.api('POST', '/api/control/games', { path: exe, label: 'Stardew Valley' }, CTRL);
  await cdp.send('Page.navigate', { url: s.base + '/control#pages' });
  await waitFor(function () { return cdp.eval('document.querySelectorAll("#hm-targets [data-hmgo]").length>=2&&!!document.querySelector("#hm-catalog [data-hmadd=game_stardew_valley]")'); }, 20000, 'editor pagine');
  report.group('Pannello: sezioni');
  const vis = "[].filter.call(document.querySelectorAll('main .card'),function(c){return c.offsetParent!==null;}).map(function(c){return c.id;}).join(',')";
  report.check('all\'inizio si vede solo la sezione Pagine', /home-card/.test(await cdp.eval(vis)) && !/hooks-card|themes-card|installed-card|automation-card/.test(await cdp.eval(vis)));
  await hand.click('#sections [data-sec="claude"]');
  report.check('"Claude" mostra solo la scheda dei permessi', (await cdp.eval(vis)) === 'hooks-card', await cdp.eval(vis));
  await hand.click('#sections [data-sec="plugins"]');
  report.check('"Plugin" mostra Gestione e un tab per ogni plugin con scheda', /installed-card/.test(await cdp.eval(vis)) && (await cdp.eval('document.querySelectorAll("#plugin-tabs [data-plug]").length')) >= 5);
  await hand.click('#plugin-tabs [data-plug="wol-card"]');
  report.check('il tab di un plugin mostra solo la sua scheda', (await cdp.eval(vis)) === 'wol-card', await cdp.eval(vis));
  await hand.click('#sections [data-sec="pages"]');
  report.group('Pannello: pagine e pulsanti');
  report.check('il catalogo è diviso in sezioni per categoria', await cdp.eval('document.querySelectorAll("#hm-catalog .hm-group[data-category]").length>=3'));
  report.check('il gioco sta nella sezione Giochi', await cdp.eval('!!document.querySelector("#hm-catalog .hm-group[data-category=gaming] [data-hmadd=game_stardew_valley]")'));
  report.check('il gioco è nel catalogo dei widget', await cdp.eval('!!document.querySelector("#hm-catalog [data-hmadd=game_stardew_valley]")'));
  report.check('il widget generico "game" non è nel catalogo', await cdp.eval('!document.querySelector("#hm-catalog [data-hmadd=game]")'));
  await hand.click('#hm-targets [data-hmgo="new"]');
  await hand.fill('#hm-title', 'Play');
  await hand.click('#hm-catalog [data-hmadd="game_stardew_valley"]');
  await hand.click('#hm-catalog [data-hmadd="clock"]');
  report.check('gioco e orologio nella griglia', await cdp.eval('document.querySelectorAll("#hm-board .hm-w").length===2'));
  await cdp.eval('window.scrollTo(0, document.getElementById("home-card").offsetTop - 10);true');
  await sleep(300);
  await shot(cdp, 'pages-game-editor.png');
  await hand.click('#hm-save');
  const made = await waitFor(async function () {
    const i = await s.api('GET', '/api/control/info', null, CTRL);
    return (i.customPages || []).filter(function (p) { return p.id === 'u-play'; })[0];
  }, 5000, 'salvataggio').catch(function () { return null; });
  report.check('pagina con il gioco salvata', made && made.tiles.some(function (t) { return t.id === 'game_stardew_valley'; }), made ? JSON.stringify(made.tiles) : 'non trovata');
  await waitFor(function () { return cdp.eval('!!document.querySelector("#off .item[data-id=u-play] .ibtn.add")'); }, 4000, 'disponibili');
  await hand.click('#off .item[data-id="u-play"] .ibtn.add');
  await hand.click('#save');
  await waitFor(async function () { return (await s.api('GET', '/api/control/info', null, CTRL)).tabs.indexOf('u-play') >= 0; }, 5000, 'barra');

  const sizes = [[1280, 800, 'tablet'], [1024, 600, 'tablet-small'], [740, 360, 'phone-land'], [360, 740, 'phone-port']];
  for (let k = 0; k < sizes.length; k++) {
    const z = sizes[k];
    report.group('Tablet ' + z[0] + 'x' + z[1] + ': il widget del gioco');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: z[0], height: z[1], deviceScaleFactor: 1, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token });
    await waitFor(function () { return cdp.eval('!!(window.D&&document.querySelector("#tabs .tab[data-page=u-play]"))'); }, 20000, 'scheda');
    await cdp.eval('window.__presses=[];(function(p){D.api.post=function(u,b,cb,t){if(u==="/api/press")window.__presses.push(b);return p.apply(this,arguments);};})(D.api.post);true');
    const finger = new Finger(cdp);
    const tab = await cdp.eval('(function(){var b=document.querySelector("#tabs .tab[data-page=u-play]").getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2,ok:b.width>0};})()');
    if (!tab.ok) await cdp.eval('App&&App.go?App.go("u-play"):0;true');
    else await finger.tap(tab.x, tab.y);
    await sleep(1200);
    report.check('nome e icona del gioco', await cdp.eval('(function(){var e=document.querySelector("#stage .w-game .gm-one span");return !!e&&e.textContent==="STARDEW VALLEY";})()'));
    const b = await cdp.eval('(function(){var e=document.querySelector("#stage .w-game .gm-one");if(!e)return null;var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height};})()');
    report.check('widget visibile e toccabile', !!b && b.w > 30 && b.h > 30, JSON.stringify(b));
    if (b) await finger.tap(b.x, b.y);
    const pressed = await waitFor(function () { return cdp.eval('window.__presses.length>0&&window.__presses[0].tile==="game_stardew_valley"&&window.__presses[0].page==="games"'); }, 4000, 'tocco').catch(function () { return false; });
    report.check('il tocco avvia il gioco', pressed, JSON.stringify(await cdp.eval('window.__presses')));
    report.check('nessun errore JavaScript sul tablet', (await cdp.eval('window.__errors.length')) === 0, JSON.stringify(await cdp.eval('window.__errors')));
    await shot(cdp, 'pages-game-' + z[2] + '.png');
  }
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
}

const COVERS = 'window.__covers={game_stardew_valley:"data:image/svg+xml,"+encodeURIComponent(\'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="400"><rect width="300" height="400" fill="#3a7d44"/><rect x="20" y="20" width="260" height="360" fill="none" stroke="#fff" stroke-width="10"/></svg>\'),game_hades:"data:image/svg+xml,"+encodeURIComponent(\'<svg xmlns="http://www.w3.org/2000/svg" width="460" height="215"><rect width="460" height="215" fill="#8b1d1d"/><rect x="15" y="15" width="430" height="185" fill="none" stroke="#fff" stroke-width="10"/></svg>\')};' +
  '(function(p){JSON.parse=function(){var o=p.apply(JSON,arguments);try{var d=o&&o.data&&o.data.dock;if(d&&d.pages)d.pages.forEach(function(pg){if(pg.id==="games")(pg.tiles||[]).forEach(function(t){if(window.__covers[t.id])t.image=window.__covers[t.id];});});}catch(e){}return o;};})(JSON.parse);';

function boxIn(sel) {
  return '(function(){return [].map.call(document.querySelectorAll("' + sel + '"),function(n){var r=n.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height};});})()';
}

async function gameLayouts(s, cdp, report) {
  const exe = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-game-')), 'hades.sh');
  fs.writeFileSync(exe, 'x');
  await s.api('POST', '/api/control/games', { path: exe, label: 'Hades' }, CTRL);
  await s.api('POST', '/api/control/pages/save', { id: '', title: 'Arcade', columns: 6, rows: 4, tiles: [
    { id: 'game_stardew_valley', x: 0, y: 0, w: 3, h: 1 },
    { id: 'game_hades', x: 3, y: 0, w: 1, h: 1 },
    { id: 'games', x: 0, y: 1, w: 3, h: 1 }
  ] }, CTRL);
  const info = await s.api('GET', '/api/control/info', null, CTRL);
  await s.api('POST', '/api/control/layout', { tabs: info.tabs.slice(0, 9).concat(['u-arcade']), home: info.tabs[0] }, CTRL);
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: COVERS });

  const sizes = [[1280, 800, 'tablet'], [1024, 600, 'tablet-small'], [740, 360, 'phone-land'], [360, 740, 'phone-port']];
  for (let k = 0; k < sizes.length; k++) {
    const z = sizes[k];
    report.group('Tablet ' + z[0] + 'x' + z[1] + ': giochi senza tagli');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: z[0], height: z[1], deviceScaleFactor: 1, mobile: true });
    await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token });
    await waitFor(function () { return cdp.eval('!!(window.D&&document.querySelector("#tabs .tab[data-page=u-arcade]"))'); }, 20000, 'scheda ARCADE');
    await cdp.eval('location.hash="";D.store.set("page","u-arcade");location.reload();true');
    await waitFor(function () { return cdp.eval('!!(window.D&&document.querySelector("#stage .w-games .gm-item")&&document.querySelectorAll("#stage .w-game .gm-one").length>=2)'); }, 20000, 'pagina ARCADE');
    await sleep(800);
    const rot = await cdp.eval('document.body.className.indexOf("rot")>=0');
    const tiles = await cdp.eval('[].map.call(document.querySelectorAll("#stage .w-game"),function(n){var o=n.querySelector(".gm-one"),p=o.querySelector(".gm-pic"),t=o.querySelector("span"),R=function(e){var r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height};};return {wide:/gm-wide/.test(o.className),one:R(o),pic:R(p),txt:R(t),label:t.textContent,txtFits:t.scrollWidth<=t.clientWidth+1};})');
    tiles.forEach(function (t, i) {
      const long = rot ? t.one.h > t.one.w * 1.6 : t.one.w > t.one.h * 1.6;
      const inside = t.pic.l >= t.one.l - 1 && t.pic.r <= t.one.r + 1 && t.pic.t >= t.one.t - 1 && t.pic.b <= t.one.b + 1;
      const apart = rot ? (t.txt.b <= t.pic.t + 1 || t.txt.t >= t.pic.b - 1) : (t.txt.l >= t.pic.r - 1 || t.txt.r <= t.pic.l + 1 || t.txt.t >= t.pic.b - 1);
      const bigEnough = Math.min(t.pic.w, t.pic.h) >= Math.min(t.one.w, t.one.h) * 0.5;
      report.check('gioco ' + (i + 1) + ' (' + t.label + (long ? ', largo' : '') + '): immagine intera e non minuscola, titolo leggibile e non sopra l\'immagine', inside && apart && bigEnough && t.txt.h >= 10 && (!long || t.wide), JSON.stringify(t));
    });
    const list = await cdp.eval(boxIn('#stage .w-games .gm-list'));
    const items = await cdp.eval(boxIn('#stage .w-games .gm-item'));
    const pics = await cdp.eval(boxIn('#stage .w-games .gm-pic'));
    const L = list[0];
    const cut = items.filter(function (it) { return rot ? (it.l < L.l - 1 || it.r > L.r + 1) : (it.t < L.t - 1 || it.b > L.b + 1); });
    report.check('I miei giochi 3x1: icone intere (niente taglio in alto/basso)', items.length === 2 && cut.length === 0 && pics.every(function (p) { return p.w >= 20 && p.h >= 20; }), JSON.stringify({ list: L, items: items, pics: pics }));
    await shot(cdp, 'pages-arcade-' + z[2] + '.png');
  }
}

async function webhookCard(s, cdp, hand, report) {
  report.group('Pannello: webhook in entrata');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url: s.base + '/control#auto' });
  await waitFor(function () { return cdp.eval('document.querySelectorAll("#au-urls .au-url").length>=3'); }, 20000, 'scheda webhook');
  const key = (await s.api('GET', '/api/control/webhooks', null, CTRL)).key;
  report.check('indirizzi con la chiave nascosta', await cdp.eval('document.getElementById("au-urls").textContent.indexOf(' + JSON.stringify(key) + ')<0'));
  await hand.click('#au-show');
  report.check('"Mostra la chiave" la svela', await cdp.eval('document.getElementById("au-urls").textContent.indexOf(' + JSON.stringify(key) + ')>=0'));
  await fetch(s.base + '/hook/' + key + '/push/e2e', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: 7 }) });
  await waitFor(async function () { await cdp.eval('window.Automation.reload();true'); return cdp.eval('document.querySelectorAll("#au-values [data-au-forget=e2e]").length===1'); }, 10000, 'valore ricevuto');
  report.check('il valore ricevuto compare nell\'elenco', true);
  await cdp.eval('window.scrollTo(0, (window.PanelSections.show("auto"),document.getElementById("automation-card")).offsetTop - 10);true');
  await sleep(300);
  await shot(cdp, 'pages-webhook.png');
  await hand.click('#au-values [data-au-forget=e2e]');
  report.check('"Togli" elimina il valore', await waitFor(function () { return cdp.eval('document.querySelectorAll("#au-values [data-au-forget=e2e]").length===0'); }, 5000, 'togli').then(function () { return true; }, function () { return false; }));
}

async function rulesCard(s, cdp, hand, report) {
  report.group('Pannello: regole quando → allora');
  await cdp.send('Page.navigate', { url: s.base + '/control#auto' });
  await waitFor(function () { return cdp.eval('!!document.getElementById("ru-claude")&&!!document.getElementById("ru-list")'); }, 20000, 'scheda regole');
  await waitFor(function () { return cdp.eval('document.getElementById("ru-count").textContent.length>0'); }, 10000, 'regole caricate');
  report.check('all\'inizio nessuna regola e Salva spento', await cdp.eval('document.querySelectorAll("#ru-list .ru-row").length===0&&document.getElementById("ru-save").disabled'));
  await hand.click('#ru-claude');
  report.check('l\'esempio "Claude ti aspetta" aggiunge una riga con la pagina CLAUDE', await cdp.eval('(function(){var r=document.querySelector("#ru-list .ru-row");return !!r&&r.querySelector("[data-ru=when][data-p=type]").value==="claude_waiting"&&r.querySelector("[data-ru=then][data-p=page]").value==="claude";})()'));
  report.check('Salva si accende', await cdp.eval('!document.getElementById("ru-save").disabled'));
  await cdp.eval('window.scrollTo(0, (window.PanelSections.show("auto"),document.getElementById("rules-card")).offsetTop - 10);true');
  await sleep(300);
  await shot(cdp, 'pages-rules.png');
  await hand.click('#ru-save');
  await waitFor(function () { return cdp.eval('document.getElementById("ru-save").disabled'); }, 5000, 'salvataggio');
  const key = (await s.api('GET', '/api/control/webhooks', null, CTRL)).key;
  await fetch(s.base + '/hook/' + key + '/event/claude-waiting', { method: 'POST' });
  const fired = await waitFor(async function () {
    const d = await s.api('GET', '/api/control/rules', null, CTRL);
    return d.rules[0] && d.rules[0].last ? d.rules[0].last : null;
  }, 8000, 'regola scattata').catch(function () { return null; });
  report.check('l\'evento di Claude fa scattare la regola', !!fired && fired.ok, JSON.stringify(fired));
  await hand.click('#ru-list [data-ru-del="0"]');
  report.check('Togli toglie la riga', await cdp.eval('document.querySelectorAll("#ru-list .ru-row").length===0'));
  await hand.click('#ru-save');
  await waitFor(function () { return cdp.eval('document.getElementById("ru-save").disabled'); }, 5000, 'salvataggio vuoto');
}

async function extras(s, cdp, hand, report) {
  report.group('Pannello: modelli, Wake-on-LAN e calendario');
  await cdp.send('Page.navigate', { url: s.base + '/control#pages' });
  await waitFor(function () { return cdp.eval('document.querySelectorAll("#tp-list [data-tp]").length>=4'); }, 20000, 'modelli');
  report.check('modelli pronti nel pannello', true);
  await hand.click('#tp-list [data-tp="developer"]');
  const made = await waitFor(function () { return cdp.eval('!!document.querySelector("#hm-targets .chip.on[data-hmgo^=u-]")&&document.querySelectorAll("#hm-board .hm-w").length>=4'); }, 10000, 'pagina dal modello').then(function () { return true; }, function () { return false; });
  report.check('un modello crea una pagina tua e la apre nell\'editor', made);
  await cdp.eval('window.scrollTo(0, document.getElementById("home-card").offsetTop - 10);true');
  await sleep(300);
  await shot(cdp, 'pages-template.png');
  const exported = await s.api('GET', '/api/control/pages/export?id=' + (await cdp.eval('document.querySelector("#hm-targets .chip.on").getAttribute("data-hmgo")')), null, CTRL);
  report.check('l\'esportazione ha il formato e i widget', exported.format === 'vibe-deck-page' && exported.tiles.length >= 4);
  await cdp.eval('window.PanelSections.reveal("wol-card");true');
  await hand.fill('#wol-name', 'NAS');
  await hand.fill('#wol-mac', '00:11:22:33:44:55');
  await hand.click('#wol-add');
  report.check('Wake-on-LAN: il dispositivo compare', await waitFor(function () { return cdp.eval('document.querySelectorAll("#wol-list [data-wol-wake]").length===1'); }, 5000, 'wol').then(function () { return true; }, function () { return false; }));
  await cdp.eval('window.scrollTo(0, document.getElementById("wol-card").offsetTop - 10);true');
  await sleep(300);
  await shot(cdp, 'pages-wol-calendar.png');
  await hand.click('#wol-list [data-wol-del="NAS"]');
  report.check('Wake-on-LAN: Togli lo elimina', await waitFor(function () { return cdp.eval('document.querySelectorAll("#wol-list [data-wol-wake]").length===0'); }, 5000, 'wol togli').then(function () { return true; }, function () { return false; }));
  report.check('scheda calendario con il campo del link', await cdp.eval('!!document.getElementById("cal-url")&&!!document.getElementById("cal-save")'));
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  const s = new Session({ port: 8795, cdpPort: 9336 });
  try {
    await s.start();
    const cdp = s.cdp;
    const hand = new Hand(cdp);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=window.__errors||[];window.addEventListener("error",function(e){window.__errors.push(e.message);});window.addEventListener("unhandledrejection",function(e){window.__errors.push(String(e.reason));});window.confirm=function(){return true;};' });
    await cdp.send('Page.navigate', { url: s.base + '/control#pages' });
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#hm-targets [data-hmgo]").length>=2'); }, 20000, 'editor pagine');

    report.group('Pannello: nuova pagina con widget');
    await hand.click('#hm-targets [data-hmgo="new"]');
    report.check('campi nome, descrizione, icona visibili', await cdp.eval('!document.getElementById("hm-meta").hidden'));
    report.check('senza nome e widget non si salva', await cdp.eval('document.getElementById("hm-save").disabled'));
    await hand.fill('#hm-title', 'Giochi');
    await hand.fill('#hm-desc', 'Musica e orologio mentre gioco');
    await hand.click('#hm-icon');
    report.check('scelta dell\'icona: griglia di icone', await cdp.eval('document.querySelectorAll("#hm-icons .hm-ic").length>40'));
    await hand.click('#hm-icons [data-hmicon="gamepad"]');
    await hand.click('#hm-catalog [data-hmadd="nowplaying"]');
    await hand.click('#hm-catalog [data-hmadd="clock"]');
    report.check('due widget nella griglia', await cdp.eval('document.querySelectorAll("#hm-board .hm-w").length===2'));
    report.check('titolo in maiuscolo e pulsante "Crea pagina"', (await cdp.eval('document.getElementById("hm-save").textContent')) === 'Crea pagina' && (await cdp.eval('document.getElementById("hm-label").textContent')) === 'GIOCHI sul tablet');
    await cdp.eval('window.scrollTo(0, document.getElementById("home-card").offsetTop - 10);true');
    await sleep(300);
    await shot(cdp, 'pages-editor-new.png');
    await hand.click('#hm-save');
    const made = await waitFor(async function () {
      const i = await s.api('GET', '/api/control/info', null, CTRL);
      return (i.customPages || []).filter(function (p) { return p.title === 'GIOCHI'; })[0];
    }, 5000, 'salvataggio').catch(function () { return null; });
    report.check('pagina creata sul PC', made && made.id === 'u-giochi' && made.icon === 'gamepad' && made.tiles.length === 2 && made.description === 'Musica e orologio mentre gioco', made ? JSON.stringify(made) : 'non trovata');
    const inOff = await waitFor(function () { return cdp.eval('!!document.querySelector("#off .item[data-id=u-giochi] .tag.mine")'); }, 4000, 'disponibili').catch(function () { return false; });
    report.check('compare tra le disponibili con l\'etichetta TUA', inOff);
    report.check('dopo la creazione l\'editor resta sulla pagina', await cdp.eval('!!document.querySelector("#hm-targets .chip.on[data-hmgo=u-giochi]")'));

    await hand.click('#off .item[data-id="u-giochi"] .ibtn.add');
    await hand.click('#save');
    const inBar = await waitFor(async function () {
      const i = await s.api('GET', '/api/control/info', null, CTRL);
      return i.tabs.indexOf('u-giochi') >= 0;
    }, 5000, 'barra').catch(function () { return false; });
    report.check('aggiunta alla barra del tablet', inBar);

    report.group('Tablet: la pagina nuova');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token });
    await waitFor(function () { return cdp.eval('!!(window.D&&document.querySelector("#tabs .tab[data-page=u-giochi]"))'); }, 20000, 'scheda');
    const finger = new Finger(cdp);
    const r = await cdp.eval('(function(){var b=document.querySelector("#tabs .tab[data-page=u-giochi]").getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};})()');
    await finger.tap(r.x, r.y);
    await sleep(1200);
    report.check('scheda GIOCHI con l\'icona scelta', await cdp.eval('document.getElementById("page-title").textContent==="GIOCHI"'));
    report.check('i due widget sul tablet (musica e orologio)', await cdp.eval('document.querySelectorAll("#stage .tile").length===2&&!!document.querySelector("#stage .w-clock")'));
    await shot(cdp, 'pages-tablet.png');

    report.group('Pannello: modifica ed elimina');
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: s.base + '/control#pages' });
    await waitFor(function () { return cdp.eval('!!document.querySelector("#on .item[data-id=u-giochi] .ibtn.edit")'); }, 20000, 'lista');
    await hand.click('#on .item[data-id="u-giochi"] .ibtn.edit');
    report.check('modifica dalla lista delle pagine', await cdp.eval('!!document.querySelector("#hm-targets .chip.on[data-hmgo=u-giochi]")&&document.getElementById("hm-title").value==="GIOCHI"'));
    await hand.fill('#hm-title', 'Gaming');
    await hand.click('#hm-save');
    const renamed = await waitFor(async function () {
      const i = await s.api('GET', '/api/control/info', null, CTRL);
      return (i.customPages || []).filter(function (p) { return p.id === 'u-giochi' && p.title === 'GAMING'; })[0];
    }, 5000, 'rinomina').catch(function () { return null; });
    report.check('rinominata, stesso id (resta nella barra)', !!renamed);
    await hand.click('#hm-targets [data-hmgo="main"]');
    report.check('HOME: niente nome/icona, pulsante "Salva HOME"', await cdp.eval('document.getElementById("hm-meta").hidden&&document.getElementById("hm-save").textContent==="Salva HOME"'));
    await hand.click('#hm-targets [data-hmgo="u-giochi"]');
    await hand.click('#hm-delete');
    const gone = await waitFor(async function () {
      const i = await s.api('GET', '/api/control/info', null, CTRL);
      return !(i.customPages || []).length && i.tabs.indexOf('u-giochi') < 0;
    }, 5000, 'eliminata').catch(function () { return false; });
    const dbg = await s.api('GET', '/api/control/info', null, CTRL);
    report.check('eliminata (e tolta dalla barra)', gone, JSON.stringify({ pages: dbg.customPages, tabs: dbg.tabs, del: await cdp.eval('document.getElementById("hm-delete").hidden'), target: await cdp.eval('document.querySelector("#hm-targets .chip.on").dataset.hmgo') }));
    report.check('nessun errore JavaScript nel pannello', (await cdp.eval('window.__errors.length')) === 0, JSON.stringify(await cdp.eval('window.__errors')));

    await singleGame(s, cdp, hand, report);
    await gameLayouts(s, cdp, report);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await webhookCard(s, cdp, hand, report);
    await rulesCard(s, cdp, hand, report);
    await extras(s, cdp, hand, report);
  } catch (e) {
    report.check('esecuzione', false, e.message);
  } finally {
    await s.stop();
  }
  console.log('Screenshot in ' + OUT);
  report.end();
}

main();
