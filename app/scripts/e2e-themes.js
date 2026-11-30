'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { sleep, waitFor, Session, Report, Hand, Finger, Cdp, serveStatic } = require('./e2e-lib');
const { build: buildDemo } = require('./build-demo');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const CTRL = { 'x-dock-control': '1' };
const SITE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-themes-site-'));
const SITE_PORT = 8809;
const SITE_URL = 'http://127.0.0.1:' + SITE_PORT;
const CDP_PORT = 9335;

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = x * 255 / w; raw[o + 1] = y * 255 / h; raw[o + 2] = 160; }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

async function pageIds() {
  return (await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json()).filter(function (x) { return x.type === 'page'; }).map(function (x) { return x.id; });
}

async function attach(match, skip) {
  const t = await waitFor(async function () {
    const list = await (await fetch('http://127.0.0.1:' + CDP_PORT + '/json/list')).json();
    return list.filter(function (x) { return x.type === 'page' && match.test(x.url) && (skip || []).indexOf(x.id) < 0; })[0];
  }, 20000, 'pagina ' + match);
  const c = new Cdp(t.webSocketDebuggerUrl);
  await c.open;
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  return c;
}

async function openTab(url) {
  await fetch('http://127.0.0.1:' + CDP_PORT + '/json/new?' + url, { method: 'PUT' });
  return attach(new RegExp(url.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&')));
}

const SUNSET = { bg: '#17111c', surface: '#221a29', raised: '#2c2134', line: '#3d2e47', text: '#f3e9f1', muted: '#a593a8', accent: '#ff7a59', ok: '#5fd38d', warn: '#ffc857', err: '#ff4f6d' };
const FOREST = { bg: '#0f1712', surface: '#17231b', raised: '#1e2d23', line: '#2b3d31', text: '#e4efe6', muted: '#8fa595', accent: '#4cc38a', ok: '#7bd88f', warn: '#e0b04a', err: '#e5675b' };

function siteLinkContrast() {
  function L(c) {
    var m = c.match(/[\d.]+/g).slice(0, 3).map(function (v) { v = v / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2];
  }
  function bgOf(n) {
    while (n) {
      var b = getComputedStyle(n).backgroundColor;
      if (b && b !== 'transparent' && !/rgba\(0, 0, 0, 0\)/.test(b)) return b;
      n = n.parentElement;
    }
    return 'rgb(255, 255, 255)';
  }
  var worst = 99;
  ['#site-create', '#site-create b', '#site-market b'].forEach(function (sel) {
    var a = document.querySelector(sel);
    var x = L(getComputedStyle(a).color), y = L(bgOf(a));
    worst = Math.min(worst, (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05));
  });
  return worst;
}


async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  execFileSync(process.execPath, [path.join(__dirname, 'build-site.js'), SITE_DIR], { stdio: 'ignore' });
  await buildDemo(path.join(SITE_DIR, 'demo'));
  const site = await serveStatic(SITE_DIR, SITE_PORT);
  const s = new Session({ port: 8794, cdpPort: CDP_PORT, env: { DOCK_SITE: SITE_URL + '/' } });
  const extra = [];
  try {
    await s.start();
    const cdp = s.cdp;
    const hand = new Hand(cdp);
    const api = (m, u, b) => s.api(m, u, b, CTRL);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1100, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=window.__errors||[];window.addEventListener("error",function(e){window.__errors.push(e.message);});window.addEventListener("unhandledrejection",function(e){window.__errors.push(String(e.reason));});window.confirm=function(){return true;};' });
    await cdp.send('Page.navigate', { url: s.base + '/control#themes' });
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#th-list [data-theme-row]").length===4'); }, 20000, 'elenco temi');

    report.group('Pannello: elenco dei temi');
    report.check('quattro temi di base, il predefinito è sempre sul tablet', await cdp.eval('document.querySelector("[data-theme-row=classic]").textContent.indexOf("SEMPRE SUL TABLET")>=0&&!document.querySelector("[data-theme-row=classic] [data-del]")'));
    report.check('ogni tema ha la sua anteprima di colori e i pulsanti Modifica / Mostra sul tablet', await cdp.eval('[].every.call(document.querySelectorAll("#th-list .th-sw"),function(n){return n.children.length===3;})&&!!document.querySelector("[data-theme-row=neon] [data-edit]")&&!!document.querySelector("[data-theme-row=neon] [data-tablet]")'));
    report.check('i link portano all\'editor e al market dei temi sul sito', await cdp.eval('document.getElementById("th-create").href==="' + SITE_URL + '/themes.html"&&document.getElementById("th-market").href==="' + SITE_URL + '/market.html#themes"'));
    report.check('non ci sono più esporta, importa né l\'editor dentro il pannello', await cdp.eval('!document.getElementById("th-export")&&!document.getElementById("th-import")&&!document.getElementById("th-colors")&&!document.getElementById("th-frame")'));
    const mine = await api('POST', '/api/control/themes/save', { name: 'Prova e2e', style: 'classic', palette: SUNSET, font: { id: 'serif' }, gradient: { to: '#5b1e3d', angle: 'down', amount: 100 } });
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#th-list [data-theme-row]").length===5'); }, 20000, 'elenco con il nuovo');
    report.check('un tema tuo mostra stile, font e sfumatura', await cdp.eval('(function(){var t=document.querySelector("[data-theme-row=' + mine.id + ']").textContent;return /tuo/.test(t)&&/font serif/.test(t)&&/sfumatura/.test(t);})()'));
    await cdp.eval('window.scrollTo(0, (window.PanelSections.show("themes"),document.getElementById("themes-card")).offsetTop - 10);true');
    await sleep(400);
    fs.writeFileSync(path.join(OUT, 'themes-panel.png'), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));

    await hand.click('[data-theme-row=' + mine.id + '] [data-tablet]');
    await waitFor(function () { return cdp.eval('document.querySelector("[data-theme-row=' + mine.id + '] [data-tablet]").textContent==="Togli dal tablet"'); }, 4000, 'sul tablet');
    const cfg = await s.api('GET', '/api/config');
    const onTablet = cfg.themes.filter(function (t) { return t.id === mine.id; })[0];
    report.check('"Mostra sul tablet": il tablet riceve il tema con la sua versione', onTablet && onTablet.v && onTablet.sw[2] === '#ff7a59');
    const css = await (await fetch(s.base + '/theme-css/' + mine.id + '.css')).text();
    report.check('il CSS del tema ha colori, font e sfumatura', css.indexOf('#ff7a59') >= 0 && /"Droid Serif"/.test(css) && /linear-gradient\(to bottom, #17111c 0%, #5b1e3d 100%\)/.test(css));
    for (const id of ['neon', 'material']) { await hand.click('[data-theme-row=' + id + '] [data-tablet]'); await sleep(400); }
    report.check('al massimo 3 temi sul tablet: il quarto è bloccato', await cdp.eval('document.querySelector("[data-theme-row=brutal] [data-tablet]").disabled&&/\\b3 di 3\\b/.test(document.getElementById("th-tablet-count").textContent)'));
    await hand.click('[data-theme-row=material] [data-tablet]');
    await sleep(400);
    report.check('"Togli dal tablet" lo toglie', (await api('GET', '/api/control/themes')).tablet.join(',') === mine.id + ',neon');

    await api('POST', '/api/control/themes/save', { id: 'brutal', palette: FOREST });
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('!!document.querySelector("[data-theme-row=brutal] [data-del]")'); }, 20000, 'modificato');
    report.check('un tema di base con colori tuoi risulta "modificato" e si può ripristinare', await cdp.eval('/modificato/.test(document.querySelector("[data-theme-row=brutal]").textContent)&&/Rimetti gli originali/.test(document.querySelector("[data-theme-row=brutal] [data-del]").textContent)'));
    await hand.click('[data-theme-row=brutal] [data-del]');
    report.check('"Rimetti gli originali" ripristina il tema di base', await waitFor(async function () { return !(await api('GET', '/api/control/themes')).themes.filter(function (t) { return t.id === 'brutal'; })[0].modified; }, 5000, 'reset').then(function () { return true; }, function () { return false; }));

    report.group('Pannello ↔ sito: modificare un tema');
    await hand.click('[data-theme-row=neon] [data-edit]');
    const editor = await attach(/themes\.html\?from=panel/);
    extra.push(editor);
    await editor.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    const loaded = await waitFor(function () { return editor.eval('document.getElementById("tm-name")&&document.getElementById("tm-name").value==="Neon Elgato"&&document.getElementById("tm-state").textContent.indexOf("EDITING neon")>=0'); }, 30000, 'tema caricato nell\'editor').then(function () { return true; }, function () { return false; });
    report.check('l\'editor sul sito si apre con il tema già caricato dal pannello', loaded);
    report.check('c\'è il pulsante "Save to my deck" (aggiorna, non crea)', (await editor.eval('document.getElementById("tm-add").textContent')) === 'Save to my deck');
    await editor.eval('(function(){var s=document.getElementById("tm-font");s.value="mono";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await sleep(300);
    await editor.eval('document.getElementById("tm-add").click();true');
    const dlg = await waitFor(function () { return cdp.eval('document.getElementById("confirm-dlg").open&&document.getElementById("cd-body").textContent'); }, 15000, 'conferma').catch(function () { return ''; });
    report.check('il pannello chiede conferma: "Aggiornare questo tema?" con il nome del tema', /Neon Elgato/.test(dlg) && /Sostituisce/.test(dlg) && /Font: mono/.test(dlg), dlg.slice(0, 160));
    report.check('titolo e pulsante giusti', (await cdp.eval('document.getElementById("cd-title").textContent')) === 'Aggiornare questo tema?' && (await cdp.eval('document.getElementById("cd-ok").textContent')) === 'Aggiorna');
    await cdp.screenshot(path.join(OUT, 'themes-conferma.png'));
    await hand.click('#cd-ok');
    const upd = await waitFor(async function () { const t = (await api('GET', '/api/control/themes')).themes.filter(function (x) { return x.id === 'neon'; })[0]; return t && t.font && t.font.id === 'mono' ? t : false; }, 8000, 'aggiornato').catch(function () { return null; });
    report.check('confermato: Neon ora ha il font scelto e risulta modificato', !!upd && upd.modified);
    report.check('nell\'elenco compare "font mono"', await waitFor(function () { return cdp.eval('/font mono/.test(document.querySelector("[data-theme-row=neon]").textContent)'); }, 5000, 'riga').then(function () { return true; }, function () { return false; }));
    report.check('l\'editor sul sito sa che è stato salvato', await waitFor(function () { return editor.eval('/Saved in your control panel/.test(document.getElementById("toast").textContent)'); }, 6000, 'salvato').then(function () { return true; }, function () { return false; }));
    await api('POST', '/api/control/themes/reset', { id: 'neon' });
    try { await editor.send('Page.close'); } catch (e) { }

    report.group('Sito → pannello: un tema nuovo, senza finestra madre');
    const lone = await openTab(SITE_URL + '/themes.html');
    extra.push(lone);
    await lone.eval('localStorage.setItem("vd-panel",' + JSON.stringify(s.base) + ');localStorage.removeItem("vd-theme-draft");true');
    await lone.send('Page.navigate', { url: SITE_URL + '/themes.html' });
    await waitFor(function () { return lone.eval('document.querySelectorAll("#tm-presets .tm-chip").length>0'); }, 20000, 'editor del sito');
    await lone.eval('document.querySelector("#tm-presets [data-preset=oceano]").click();true');
    await sleep(300);
    await lone.eval('(function(){var n=document.getElementById("tm-name");n.value="Dal sito";n.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await lone.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    const beforeIds = await pageIds();
    await new Hand(lone).click('#tm-add');
    const panel2 = await attach(/\/control/, beforeIds);
    extra.push(panel2);
    const dlg2 = await waitFor(function () { return panel2.eval('document.getElementById("confirm-dlg")&&document.getElementById("confirm-dlg").open&&document.getElementById("cd-body").textContent'); }, 20000, 'conferma dal sito').catch(function () { return ''; });
    report.check('"Add to my deck" apre il pannello, che chiede "Aggiungere questo tema?" (tema nuovo)', /Dal sito/.test(dlg2) && /Un tema nuovo/.test(dlg2) && /Sfumatura: sì/.test(dlg2), dlg2.slice(0, 160));
    await panel2.eval('document.getElementById("cd-ok").click();true');
    const added = await waitFor(async function () { return (await api('GET', '/api/control/themes')).themes.filter(function (x) { return x.name === 'Dal sito'; })[0]; }, 8000, 'aggiunto').catch(function () { return null; });
    report.check('confermato: il tema è salvato come nuovo con la sfumatura di Oceano', !!added && added.custom && added.gradient && added.gradient.to === '#0f3b57');
    report.check('l\'editor sul sito mostra "EDITING" con il nuovo id', await waitFor(function () { return lone.eval('document.getElementById("tm-state").textContent.indexOf("EDITING u-dal-sito")>=0'); }, 6000, 'editing').then(function () { return true; }, function () { return false; }));
    try { await panel2.send('Page.close'); await lone.send('Page.close'); } catch (e) { }
    if (added) await api('POST', '/api/control/themes/reset', { id: added.id });

    report.group('Pannello: tema con immagine di sfondo e font importato');
    const img = 'data:image/png;base64,' + png(48, 32).toString('base64');
    const font = 'data:font/woff;base64,' + Buffer.concat([Buffer.from('wOFF'), Buffer.alloc(120, 4)]).toString('base64');
    await cdp.eval('(function(){window.dispatchEvent(new MessageEvent("message",{origin:"' + SITE_URL + '",data:{type:"vd-theme-offer",theme:{name:"Con file",style:"neon",palette:' + JSON.stringify(FOREST) + ',font:{id:"custom",name:"Mio",data:"' + font + '"},background:{data:"' + img + '",opacity:40,size:"cover"}}}}));})()');
    const dlg3 = await waitFor(function () { return cdp.eval('document.getElementById("confirm-dlg").open&&document.getElementById("cd-body").textContent'); }, 8000, 'conferma file').catch(function () { return ''; });
    report.check('la conferma mostra font importato, sfondo e opacità, con l\'anteprima dell\'immagine', /file importato \(Mio\)/.test(dlg3) && /immagine al 40%/.test(dlg3) && await cdp.eval('!!document.querySelector(".th-offer-bg")'));
    await cdp.screenshot(path.join(OUT, 'themes-conferma-file.png'));
    await hand.click('#cd-ok');
    const withFiles = await waitFor(async function () { return (await api('GET', '/api/control/themes')).themes.filter(function (x) { return x.name === 'Con file'; })[0]; }, 8000, 'con file').catch(function () { return null; });
    report.check('salvato con i file', !!withFiles && withFiles.font.id === 'custom' && withFiles.background.opacity === 40);
    const full = withFiles ? await api('GET', '/api/control/themes/get?id=' + withFiles.id) : null;
    report.check('"get" restituisce il tema con i file dentro', !!full && /^data:font\/woff;base64,/.test(full.font.data) && /^data:image\/png;base64,/.test(full.background.data));
    const css2 = withFiles ? await (await fetch(s.base + '/theme-css/' + withFiles.id + '.css')).text() : '';
    const urls = css2.match(/\/theme-assets\/[a-z0-9-]+\/(?:font|bg)-[a-f0-9]{8}\.[a-z0-9]+/g) || [];
    report.check('il CSS punta ai file del tema (font e sfondo con opacità)', urls.length === 2 && /body:before \{[^}]*opacity: 0\.4/.test(css2) && /@font-face/.test(css2), urls.join(' '));
    const got = await Promise.all(urls.map(function (u) { return fetch(s.base + u).then(function (r) { return r.status + ' ' + r.headers.get('content-type'); }); }));
    report.check('i file si scaricano senza codice di accesso, con il tipo giusto', got.length === 2 && got.some(function (g) { return /^200 font\/woff/.test(g); }) && got.some(function (g) { return /^200 image\/png/.test(g); }), got.join(' | '));
    report.check('un nome di file inventato non esiste (404)', (await fetch(s.base + '/theme-assets/' + (withFiles ? withFiles.id : 'x') + '/..%2F..%2Fpackage.json')).status === 404);
    if (withFiles) await api('POST', '/api/control/themes/reset', { id: withFiles.id });
    report.check('eliminando il tema spariscono anche i file', withFiles ? (await fetch(s.base + urls[0])).status === 404 : false);

    report.group('Pannello: usa gli stessi temi');
    const contrastJs = '(' + siteLinkContrast.toString() + ')()';
    for (const id of ['classic', 'material', 'neon', 'brutal']) {
      await hand.click('#theme-pick [data-theme="' + id + '"]');
      await sleep(300);
      const c = await cdp.eval(contrastJs);
      report.check('barra in alto, ' + id + ': "Vuoi creare un tuo widget" leggibile', c >= 4.5, 'contrasto ' + c.toFixed(1) + ':1');
      await cdp.eval('window.scrollTo(0,0);true');
      const top = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1500, height: 140, scale: 1 } });
      fs.writeFileSync(path.join(OUT, 'panel-top-' + id + '.png'), Buffer.from(top.data, 'base64'));
    }
    report.check('selettore del pannello: compare anche il tema salvato', await cdp.eval('!!document.querySelector("#theme-pick [data-theme=' + (mine.id) + ']")'));
    await hand.click('#theme-pick [data-theme="' + (mine.id) + '"]');
    await sleep(300);
    report.check('tema salvato applicato al pannello', (await cdp.eval('getComputedStyle(document.body).backgroundColor')) === 'rgb(23, 17, 28)', await cdp.eval('getComputedStyle(document.body).backgroundColor'));
    await cdp.eval('window.scrollTo(0, (window.PanelSections.show("themes"),document.getElementById("themes-card")).offsetTop - 10);true');
    await sleep(300);
    fs.writeFileSync(path.join(OUT, 'panel-custom-theme.png'), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await hand.click('#theme-pick [data-theme="brutal"]');

    report.check('nessun errore JavaScript nel pannello', (await cdp.eval('window.__errors.length')) === 0, JSON.stringify(await cdp.eval('window.__errors')));

    report.group('Tablet: scelta del tema');
    const finger = new Finger(cdp);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token });
    await waitFor(function () { return cdp.eval('!!(window.D&&document.querySelectorAll("#stage .tile").length)'); }, 20000, 'tablet');
    await sleep(800);
    const tap = async function (sel) {
      const r = await cdp.eval('(function(){var n=document.querySelector(' + JSON.stringify(sel) + ');if(!n)return null;var b=n.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2};})()');
      if (!r) throw new Error('Non trovo ' + sel);
      await finger.tap(r.x, r.y);
      await sleep(400);
    };
    await tap('#settings-btn');
    const menuIds = await cdp.eval('[].map.call(document.querySelectorAll(".set-themes .theme-opt"),function(n){return n.getAttribute("data-theme");}).join(",")');
    report.check('menu del tablet: predefinito + i temi mandati dal pannello', menuIds === 'classic,neon,' + (mine.id) || menuIds === 'classic,' + (mine.id) + ',neon', menuIds);
    fs.writeFileSync(path.join(OUT, 'themes-tablet-menu.png'), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await tap('.theme-opt[data-theme="' + (mine.id) + '"]');
    const applied = await waitFor(function () { return cdp.eval('(function(){var l=document.getElementById("custom-theme-css");return !!l&&l.sheet&&getComputedStyle(document.body).backgroundColor==="rgb(23, 17, 28)";})()'); }, 6000, 'tema').catch(function () { return false; });
    report.check('tocco sul tema: colori applicati', applied, await cdp.eval('getComputedStyle(document.body).backgroundColor'));
    fs.writeFileSync(path.join(OUT, 'themes-tablet.png'), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('!!(window.D&&document.querySelectorAll("#stage .tile").length)'); }, 20000, 'ricarica');
    report.check('dopo il riavvio della pagina il tema resta', await cdp.eval('getComputedStyle(document.body).backgroundColor==="rgb(23, 17, 28)"'));
    const bgTheme = await api('POST', '/api/control/themes/save', { name: 'Con sfondo', style: 'classic', palette: FOREST, background: { data: 'data:image/png;base64,' + png(64, 40).toString('base64'), opacity: 55 }, gradient: { to: '#1c3a2a', angle: 'diagonal' }, font: { id: 'light' } });
    await api('POST', '/api/control/themes/tablet', { ids: [mine.id, bgTheme.id] });
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('!!(window.D&&document.querySelectorAll("#stage .tile").length)'); }, 20000, 'tablet con sfondo');
    await tap('#settings-btn');
    await tap('.theme-opt[data-theme="' + bgTheme.id + '"]');
    const bgOk = await waitFor(function () { return cdp.eval('(function(){var b=getComputedStyle(document.body,":before");return /theme-assets/.test(b.backgroundImage)&&b.opacity==="0.55"&&/gradient/.test(getComputedStyle(document.body).backgroundImage);})()'); }, 8000, 'sfondo sul tablet').then(function () { return true; }, function () { return false; });
    report.check('sul tablet il tema mostra lo sfondo con l\'opacità scelta e la sfumatura', bgOk);
    report.check('il font del tema è applicato', /Roboto Light|sans-serif-light/.test(await cdp.eval('getComputedStyle(document.body).fontFamily')), await cdp.eval('getComputedStyle(document.body).fontFamily'));
    const loadedImg = await cdp.eval('new Promise(function(r){var u=getComputedStyle(document.body,":before").backgroundImage.replace(/^url\\(["\']?|["\']?\\)$/g,"");var i=new Image();i.onload=function(){r(i.width+"x"+i.height);};i.onerror=function(){r("errore");};i.src=u;})');
    report.check('l\'immagine di sfondo si carica davvero dal PC', loadedImg === '64x40', loadedImg);
    report.check('barra in alto e in basso semitrasparenti (si vede lo sfondo)', /rgba/.test(await cdp.eval('getComputedStyle(document.getElementById("tabs")).backgroundColor')));
    await sleep(500);
    fs.writeFileSync(path.join(OUT, 'themes-tablet-sfondo.png'), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await tap('#settings-btn');
    await tap('.theme-opt[data-theme="' + mine.id + '"]');
    await api('POST', '/api/control/themes/reset', { id: bgTheme.id });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('!!(window.D&&document.querySelectorAll("#stage .tile").length)'); }, 20000, 'telefono');
    await sleep(800);
    await tap('#settings-btn');
    const menu = await cdp.eval('(function(){var l=document.querySelector(".set-themes"),m=document.querySelector(".theme-menu").getBoundingClientRect();return {sh:l.scrollHeight,ch:l.clientHeight,bottom:m.bottom,h:innerHeight};})()');
    report.check('telefono: il menu dei temi sta nello schermo (scorre se serve)', menu.bottom <= menu.h + 1 || menu.sh > menu.ch, JSON.stringify(menu));
    fs.writeFileSync(path.join(OUT, 'themes-phone-menu.png'), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await tap('#settings-btn');
    await s.api('POST', '/api/control/themes/reset', { id: mine.id }, CTRL);
    const fell = await waitFor(function () { return cdp.eval('!document.getElementById("custom-theme-css")&&getComputedStyle(document.body).backgroundColor==="rgb(11, 15, 20)"'); }, 12000, 'tema eliminato').catch(function () { return false; });
    report.check('tema eliminato dal pannello: il tablet torna al Classico da solo', fell);
  } catch (e) {
    report.check('esecuzione', false, e.message);
  } finally {
    extra.forEach(function (c) { try { c.close(); } catch (e) { return; } });
    await s.stop();
    site.close();
    try { fs.rmSync(SITE_DIR, { recursive: true, force: true }); } catch (e) { return; }
  }
  console.log('Screenshot in ' + OUT);
  report.end();
}

main();
