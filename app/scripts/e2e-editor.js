'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { sleep, waitFor, Session, Report, Hand, serveStatic } = require('./e2e-lib');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const PLUGINS = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-plugins-'));
const SITE = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-site-'));
const SITE_PORT = 8797;
const SITE_URL = 'http://127.0.0.1:' + SITE_PORT;

const field = (p) => '#editor-card [data-path="' + p + '"] input, #editor-card [data-path="' + p + '"] textarea';

async function clickChip(cdp, hand, label) {
  const id = await cdp.eval('(function(){var all=[].slice.call(document.querySelectorAll("#ed-fields .ed-chip"));var n=all.filter(function(c){return c.querySelector("b").textContent.trim()===' + JSON.stringify(label) + ';})[0];if(!n)return null;n.id=n.id||("chip-"+Math.random().toString(36).slice(2));return n.id;})()');
  if (!id) throw new Error('Dato non trovato: ' + label);
  await hand.click('#' + id);
}

function dnd(cdp, from, to) {
  return cdp.eval('(function(){var s=document.querySelector(' + JSON.stringify(from) + '),d=document.querySelector(' + JSON.stringify(to) + ');if(!s||!d)return false;var dt=new DataTransfer();var ev=function(n,t){t.dispatchEvent(new DragEvent(n,{bubbles:true,cancelable:true,dataTransfer:dt}));};ev("dragstart",s);ev("dragenter",d);ev("dragover",d);ev("drop",d);ev("dragend",s);return true;})()');
}

async function mouseDrag(cdp, x1, y1, x2, y2) {
  const send = function (type, x, y, buttons) { return cdp.send('Input.dispatchMouseEvent', { type: type, x: x, y: y, button: 'left', buttons: buttons, clickCount: 1 }); };
  await send('mouseMoved', x1, y1, 0);
  await send('mousePressed', x1, y1, 1);
  for (let i = 1; i <= 8; i++) { await sleep(20); await send('mouseMoved', x1 + (x2 - x1) * i / 8, y1 + (y2 - y1) * i / 8, 1); }
  await send('mouseReleased', x2, y2, 0);
  await sleep(150);
}

function pieceBox(cdp, i, handle) {
  return cdp.eval('(function(){var n=document.querySelector(\'.cv-piece[data-i="' + i + '"]' + (handle ? ' .cv-rs' : '') + '\');if(!n)return null;n.scrollIntoView({block:"center",behavior:"instant"});var b=n.getBoundingClientRect();return {x:b.left,y:b.top,w:b.width,h:b.height};})()');
}

const pieces = (cdp) => cdp.eval('JSON.parse(document.getElementById("ed-json").value).show.pieces');

function frame(cdp, expr) {
  return cdp.eval('(function(){var d=document.getElementById("ed-frame").contentDocument;if(!d)return null;' + expr + '})()');
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  execFileSync(process.execPath, [path.join(__dirname, 'build-site.js'), SITE], { stdio: 'ignore' });
  fs.writeFileSync(path.join(SITE, 'prova-dati.json'), JSON.stringify({ meteo: { temperatura: 21.5, cielo: 'sereno' }, citta: 'Roma' }));
  const site = await serveStatic(SITE, SITE_PORT);
  const s = new Session({ port: 8793, cdpPort: 9334, env: { DOCK_PLUGINS_DIR: PLUGINS } });
  try {
    await s.start();
    const cdp = s.cdp;
    const hand = new Hand(cdp);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=window.__errors||[];window.addEventListener("error",function(e){window.__errors.push(e.message);});window.addEventListener("unhandledrejection",function(e){window.__errors.push(String(e.reason));});window.__opened=[];window.open=function(u){window.__opened.push(u);return null;};window.confirm=function(){return true;};' });
    await cdp.send('Page.navigate', { url: SITE_URL + '/create.html' });
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#ed-shapes .ed-shape").length===9'); }, 20000, 'editor');
    await cdp.eval('localStorage.clear();localStorage.setItem("vd-panel",' + JSON.stringify(s.base) + ');true');
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#ed-shapes .ed-shape").length===9'); }, 20000, 'editor');

    report.group('Sito: widget numero con i dati del PC');
    const noName = await waitFor(function () { return cdp.eval('/PROBLEM/.test(document.getElementById("ed-state").textContent)&&document.getElementById("fin-local").disabled'); }, 5000, 'problema').catch(function () { return false; });
    report.check('senza nome: un problema e i pulsanti finali spenti', noName);
    report.check('le fonti di altri plugin non si offrono (un widget deve funzionare da solo)', await cdp.eval('![].slice.call(document.querySelectorAll("[data-ed=source] option")).some(function(o){return o.value.indexOf(".")>=0;})'));
    await hand.click('.ed-shape[data-shape="value"]');
    await hand.click(field('show.value'));
    await clickChip(cdp, hand, 'CPU usage');
    report.check('tocco su un dato inserisce il segnaposto', (await cdp.eval('document.querySelector(' + JSON.stringify(field('show.value')) + ').value')) === '{{cpu.usage}}');
    await hand.fill(field('show.unit'), '%');
    await hand.fill(field('show.label'), 'PROCESSORE');
    await hand.click(field('show.bar'));
    await clickChip(cdp, hand, 'CPU usage');
    await hand.choose('#ed-actions .ed-action select', 'hotkey');
    await hand.fill(field('tap.keys'), 'CTRL+SHIFT+ESC');
    await hand.fill(field('name'), 'Mia CPU');
    await hand.click(field('icon'));
    const grid = await cdp.eval('(function(){var g=document.querySelector("#editor-card [data-path=icon] .ed-icongrid");if(!g||g.hidden)return null;var r=g.getBoundingClientRect();return {h:r.height,sh:g.scrollHeight,n:g.querySelectorAll(".ed-ic").length};})()');
    report.check('icone: griglia con altezza massima (non una lista infinita)', grid && grid.h <= 260 && grid.n > 40 && grid.sh > grid.h, JSON.stringify(grid));
    fs.writeFileSync(path.join(OUT, 'site-icon-picker.png'), Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await hand.type('cp');
    const few = await cdp.eval('document.querySelectorAll("#editor-card [data-path=icon] .ed-ic").length');
    report.check('icone: scrivere filtra la griglia', few >= 1 && few < 10, few + ' icone');
    await hand.click('#editor-card [data-path="icon"] .ed-ic[data-icon="cpu"]');
    report.check('icone: il tocco sceglie e chiude la griglia', await cdp.eval('document.querySelector(' + JSON.stringify(field('icon')) + ').value==="cpu"&&document.querySelector("#editor-card [data-path=icon] .ed-icongrid").hidden'));
    const ready = await waitFor(function () { return cdp.eval('document.getElementById("ed-state").textContent==="READY"&&!document.getElementById("fin-local").disabled'); }, 8000, 'pronto').catch(function () { return false; });
    report.check('nessun problema: "Add to my deck" attivo', ready, await cdp.eval('document.getElementById("ed-problems").textContent'));
    const shown = await waitFor(function () { return frame(cdp, 'var t=d.body.textContent;return /PROCESSORE/.test(t)&&/37/.test(t)&&t;'); }, 8000, 'anteprima').catch(function () { return ''; });
    report.check('anteprima disegnata come sul tablet, con dati di esempio', !!shown, String(shown).replace(/\s+/g, ' ').slice(0, 80));
    await hand.choose('#ed-theme', 'neon');
    const neon = await waitFor(function () { return frame(cdp, 'return d.body.className.indexOf("th-neon")>=0;'); }, 5000, 'tema').catch(function () { return false; });
    report.check('il tema dell\'anteprima si cambia', neon);
    await cdp.eval('document.getElementById("finish").scrollIntoView({block:"center"});true');
    await sleep(300);
    await cdp.screenshot(path.join(OUT, 'editor-sito.png'));

    report.group('Sito: proporre al market con il nome dell\'autore');
    report.check('senza nome dell\'autore non si propone', await cdp.eval('document.getElementById("fin-market").disabled&&/name/.test(document.getElementById("fin-hint").textContent)'));
    await hand.fill('#fin-author', 'Stefano');
    await hand.click('#fin-market');
    const issue = await cdp.eval('window.__opened.pop()||""');
    let q = null;
    try { q = new URL(issue).searchParams; } catch (e) { q = null; }
    report.check('apre la proposta su GitHub con autore e JSON', !!q && /vibe-deck-plugins\/issues\/new/.test(issue) && q.get('author') === 'Stefano' && JSON.parse(q.get('widget')).author === 'Stefano' && q.get('name') === 'Mia CPU', issue.slice(0, 90));
    const warn = await cdp.eval('document.getElementById("fin-warn").textContent');
    report.check('nessun avviso per un widget adatto al market', !warn, warn);

    report.group('Sito → pannello: tenerlo nella propria dock');
    await hand.click('#fin-local');
    const link = await cdp.eval('window.__opened.pop()||""');
    report.check('apre il pannello della dock con il widget', link.indexOf(s.base + '/control#widget=') === 0, link.slice(0, 60));
    await cdp.send('Page.navigate', { url: link });
    const dlg = await waitFor(function () { return cdp.eval('document.getElementById("confirm-dlg").open&&!document.getElementById("cd-ok").hidden&&document.getElementById("cd-body").textContent'); }, 15000, 'conferma').catch(function () { return ''; });
    report.check('il pannello chiede conferma e mostra nome e autore', /Mia CPU/.test(dlg) && /di Stefano/.test(dlg), dlg.slice(0, 100));
    await cdp.screenshot(path.join(OUT, 'editor-conferma-pannello.png'));
    await hand.click('#cd-ok');
    const file = path.join(PLUGINS, 'miei', 'widgets', 'mia-cpu.json');
    const saved = await waitFor(function () { return fs.existsSync(file); }, 8000, 'salvato').catch(function () { return false; });
    report.check('salvato in plugins/miei con l\'autore', saved && JSON.parse(fs.readFileSync(file, 'utf8')).author === 'Stefano');
    const listed = await waitFor(function () { return cdp.eval('/Mia CPU/.test(document.getElementById("in-mine").textContent)&&/di Stefano/.test(document.getElementById("in-mine").textContent)'); }, 8000, 'installati').catch(function () { return false; });
    report.check('compare in "I tuoi widget" della scheda Installati', listed);
    report.check('il link è sparito dall\'indirizzo (niente doppia conferma)', await cdp.eval('location.hash===""'));
    const info = await s.api('GET', '/api/control/info', null, { 'x-dock-control': '1' });
    report.check('il widget è nel catalogo della HOME', info.homeEditor.catalog.some(function (c) { return c.id === 'miei.mia-cpu'; }));

    report.group('Sito: fonte da internet, bozza e link condiviso');
    await cdp.send('Page.navigate', { url: SITE_URL + '/create.html' });
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#ed-shapes .ed-shape").length===9'); }, 20000, 'editor');
    report.check('la bozza resta dopo aver ricaricato', (await cdp.eval('document.querySelector(' + JSON.stringify(field('name')) + ').value')) === 'Mia CPU');
    await hand.click('.ed-shape[data-shape="text"]');
    await hand.choose('[data-ed="source"]', 'http');
    await hand.fill(field('source.url'), SITE_URL + '/prova-dati.json');
    await hand.click('[data-ed="sample"]');
    const chips = await waitFor(function () { return cdp.eval('document.querySelectorAll("#ed-fields .ed-chip").length'); }, 8000, 'dati').catch(function () { return 0; });
    report.check('"Try the address" legge il JSON dal browser e mostra i dati', chips >= 3, chips + ' dati');
    await hand.click(field('show.text'));
    await clickChip(cdp, hand, 'citta');
    const roma = await waitFor(function () { return frame(cdp, 'return /Roma/.test(d.body.textContent);'); }, 6000, 'anteprima http').catch(function () { return false; });
    report.check('anteprima con i dati veri dell\'indirizzo', roma);
    const sharedDef = { name: 'Condiviso', shape: 'text', source: { type: 'static', data: { t: 'ciao' } }, show: { text: '{{t}}' } };
    const b64 = Buffer.from(JSON.stringify({ id: 'condiviso', def: sharedDef }), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    await cdp.send('Page.navigate', { url: SITE_URL + '/create.html#w=' + b64 });
    const imported = await waitFor(function () { return cdp.eval('document.getElementById("ed-title").textContent==="Condiviso"&&location.hash===""'); }, 10000, 'link').catch(function () { return false; });
    report.check('un link #w= apre il widget nell\'editor', imported);
    await cdp.send('Page.navigate', { url: SITE_URL + '/submit.html#w=' + b64 });
    const moved = await waitFor(function () { return cdp.eval('/create\\.html$/.test(location.pathname)&&document.getElementById("ed-title")&&document.getElementById("ed-title").textContent==="Condiviso"'); }, 10000, 'vecchio link').catch(function () { return false; });
    report.check('i vecchi link a submit.html arrivano all\'editor', moved);

    report.group('Sito: trascinare pezzi sul widget');
    await cdp.eval('localStorage.removeItem("vd-draft");true');
    await cdp.send('Page.navigate', { url: SITE_URL + '/create.html' });
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#ed-shapes .ed-shape").length===9&&document.querySelectorAll("#ed-slots .ed-slot").length>=3'); }, 20000, 'editor nuovo');
    report.check('tre colonne: pezzi, anteprima con slot, proprietà', await cdp.eval('!!document.querySelector(".ed-palette")&&!!document.querySelector(".ed-stage #ed-slots")&&!!document.querySelector(".ed-props #ed-show")'));
    report.check('i pezzi si possono trascinare (forme, dati, azioni)', await cdp.eval('document.querySelector(".ed-shape").draggable&&document.querySelector("#ed-fields .ed-chip").draggable&&document.querySelector("#ed-palette-actions .ed-act").draggable'));
    await dnd(cdp, '#ed-fields .ed-chip', '[data-slot="show.value"]');
    const dropped = await waitFor(function () { return cdp.eval('(function(){var s=document.querySelector("[data-slot=\\"show.value\\"] span");return s&&/^\\{\\{.+\\}\\}$/.test(s.textContent)&&document.querySelector(' + JSON.stringify(field('show.value')) + ').value===s.textContent;})()'); }, 4000, 'rilascio dato').then(function () { return true; }, function () { return false; });
    report.check('un dato trascinato su "Value" scrive il segnaposto e il campo delle proprietà lo mostra', dropped);
    const live = await waitFor(function () { return frame(cdp, 'return /%|[0-9]/.test(d.body.textContent)&&d.body.textContent.length>3;'); }, 6000, 'anteprima').then(function () { return true; }, function () { return false; });
    report.check('l\'anteprima si aggiorna dal vivo', live);
    await dnd(cdp, '#ed-palette-actions .ed-act[data-action="hotkey"]', '[data-slot="tap"]');
    report.check('un\'azione trascinata su "tap" la imposta', await waitFor(function () { return cdp.eval('document.querySelector("#ed-actions .ed-action select").value==="hotkey"'); }, 4000, 'azione').then(function () { return true; }, function () { return false; }));
    await dnd(cdp, '.ed-shape[data-shape="list"]', '.ed-dropcover');
    report.check('una forma trascinata sull\'anteprima cambia il widget', await waitFor(function () { return cdp.eval('document.querySelector(".ed-shape.on").dataset.shape==="list"'); }, 4000, 'forma').then(function () { return true; }, function () { return false; }));
    await hand.click('.ed-shape[data-shape="bars"]');
    await waitFor(function () { return cdp.eval('!!document.querySelector("[data-slot=\\"show.rows\\"]")'); }, 4000, 'slot righe');
    await dnd(cdp, '#ed-fields .ed-chip', '[data-slot="show.rows"]');
    report.check('un dato su "Rows" aggiunge una riga', await waitFor(function () { return cdp.eval('JSON.parse(document.getElementById("ed-json").value).show.rows.length===2'); }, 4000, 'riga').then(function () { return true; }, function () { return false; }));
    await hand.click('.ed-shape[data-shape="value"]');
    await waitFor(function () { return cdp.eval('!!document.querySelector("[data-slot=\\"show.label\\"]")'); }, 4000, 'slot');
    await hand.click('[data-slot="show.label"]');
    await clickChip(cdp, hand, 'CPU usage');
    report.check('tocco: slot e poi dato (senza trascinare, per il touch)', await cdp.eval('document.querySelector(' + JSON.stringify(field('show.label')) + ').value==="{{cpu.usage}}"'));
    await sleep(700);
    await hand.click('[data-slot="show.label"] .clear');
    const cleared = await waitFor(function () { return cdp.eval('document.querySelector("[data-slot=\\"show.label\\"]").classList.contains("empty")'); }, 4000, 'svuota').then(function () { return true; }, function () { return false; });
    report.check('la X svuota lo slot', cleared, cleared ? '' : await cdp.eval('document.querySelector("[data-slot=\\"show.label\\"]").className+" | "+JSON.stringify(JSON.parse(document.getElementById("ed-json").value).show)'));
    await dnd(cdp, '#ed-fields .ed-chip', '[data-slot="show.value"]');
    await cdp.eval('window.scrollTo(0,0);true');
    await sleep(500);
    await cdp.screenshot(path.join(OUT, 'editor-canvas.png'));
    for (const z of [['tablet', 1024, 600, 1, false], ['phone-land', 844, 390, 2, true]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: z[1], height: z[2], deviceScaleFactor: z[3], mobile: z[4] });
      await cdp.send('Page.reload');
      await waitFor(function () { return cdp.eval('document.querySelectorAll("#ed-slots .ed-slot").length>=3'); }, 20000, 'editor ' + z[0]);
      report.check('nessuno scorrimento orizzontale sul ' + z[0], await cdp.eval('document.documentElement.scrollWidth<=window.innerWidth+1'));
      await cdp.screenshot(path.join(OUT, 'editor-canvas-' + z[0] + '.png'));
    }

    report.group('Sito: tela libera con pezzi spostabili');
    await hand.click('.ed-shape[data-shape="canvas"]');
    await waitFor(function () { return cdp.eval('document.querySelectorAll(".cv-piece").length===2'); }, 8000, 'tela');
    report.check('"Tela libera" è tra le forme e parte con due pezzi sulla griglia', await cdp.eval('document.querySelectorAll(".cv-cell").length===24&&document.querySelectorAll(".cv-piece").length===2'));
    await hand.click('.cv-tools button:nth-child(4)');
    report.check('"+ Bar" aggiunge un pezzo nel primo posto libero, senza sovrapporsi', await waitFor(async function () { const p = await pieces(cdp); return p.length === 3 && p[2].kind === 'bar'; }, 4000, 'barra').then(function () { return true; }, function () { return false; }));
    const all = await pieces(cdp);
    const overlap = all.some(function (a, i) { return all.some(function (b, j) { return i < j && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h; }); });
    report.check('i pezzi nuovi non si sovrappongono agli altri', !overlap, JSON.stringify(all));
    const fromBox = await pieceBox(cdp, 2, false);
    const cell = await cdp.eval('(function(){var b=document.querySelector(".cv-cell").getBoundingClientRect();return {w:b.width,h:b.height};})()');
    await mouseDrag(cdp, fromBox.x + 20, fromBox.y + 10, fromBox.x + 20 + cell.w * 1.1, fromBox.y + 10);
    const shifted = await pieces(cdp);
    report.check('trascinare un pezzo col mouse lo sposta di una cella', shifted[2].x === all[2].x + 1 && shifted[2].y === all[2].y, JSON.stringify([all[2], shifted[2]]));
    const handle = await pieceBox(cdp, 0, true);
    await mouseDrag(cdp, handle.x + 4, handle.y + 4, handle.x + 4 + cell.w * 1.2, handle.y + 4 + cell.h * 0.2);
    const grown = await pieces(cdp);
    report.check('trascinare l\'angolo lo ridimensiona (anche verso il bordo, senza uscire dalla tela)', grown[0].w > shifted[0].w && grown[0].x + grown[0].w <= 6, JSON.stringify([shifted[0], grown[0]]));
    await cdp.eval('document.querySelector(\'.cv-piece[data-i="1"]\').focus();true');
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    await sleep(200);
    const keyed = await pieces(cdp);
    report.check('con la tastiera le frecce spostano il pezzo', keyed[1].x === grown[1].x + 1, JSON.stringify([grown[1], keyed[1]]));
    await dnd(cdp, '#ed-fields .ed-chip', '.cv-piece[data-i="0"]');
    const filled = await waitFor(async function () { const p = await pieces(cdp); return /^\{\{.+\}\}$/.test(p[0].text) ? true : false; }, 4000, 'dato').then(function () { return true; }, function () { return false; });
    report.check('un dato trascinato su un pezzo riempie il suo testo', filled);
    await hand.click('.cv-piece[data-i="2"]');
    report.check('toccare un pezzo mostra le sue proprietà', await cdp.eval('/Bar/.test(document.querySelector(".cv-props .ed-item-head").textContent)&&!!document.querySelector(\'.cv-props [data-path="show.pieces.2.bar"]\')'));
    await hand.fill('.cv-props [data-path="show.pieces.2.bar"] input', '{{cpu.usage}}');
    await sleep(900);
    const viewed = await waitFor(function () { return frame(cdp, 'return d.querySelectorAll(".sh-piece").length===3&&d.querySelectorAll(".sh-pbar").length===1;'); }, 8000, 'anteprima tela').then(function () { return true; }, function () { return false; });
    report.check('l\'anteprima disegna la tela con i tre pezzi', viewed);
    await sleep(300);
    await cdp.eval('document.getElementById("ed-frame").scrollIntoView({block:"center"});true');
    await cdp.screenshot(path.join(OUT, 'editor-tela-libera.png'));
    const fbox = await cdp.eval('(function(){var b=document.getElementById("ed-frame").getBoundingClientRect();return {x:b.left+window.scrollX,y:b.top+window.scrollY,width:b.width,height:b.height};})()');
    await cdp.screenshot(path.join(OUT, 'editor-tela-libera-anteprima.png'), fbox);
    await cdp.eval('window.scrollTo(0,0);true');
    await sleep(300);
    await cdp.eval('(function(){var n=document.querySelector(\'[data-path="show.cols"] input\');n.value="3";n.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
    const clamped = await waitFor(async function () { const p = await pieces(cdp); return p.every(function (q) { return q.x + q.w <= 3; }); }, 4000, 'riduzione').then(function () { return true; }, function () { return false; });
    report.check('riducendo le colonne i pezzi rientrano nella tela', clamped && await cdp.eval('document.querySelectorAll(".cv-cell").length===12'), JSON.stringify(await pieces(cdp)));
    await hand.click('.cv-piece[data-i="2"]');
    await hand.click('.cv-props .ibtn.rm');
    report.check('la X nelle proprietà toglie il pezzo', await waitFor(async function () { return (await pieces(cdp)).length === 2; }, 4000, 'rimuovi').then(function () { return true; }, function () { return false; }));
    await sleep(1000);
    for (const z of [['tablet', 1024, 600, 1, false], ['phone-land', 844, 390, 2, true]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: z[1], height: z[2], deviceScaleFactor: z[3], mobile: z[4] });
      await cdp.send('Page.reload');
      await waitFor(function () { return cdp.eval('document.querySelectorAll(".cv-piece").length===2'); }, 20000, 'tela ' + z[0]);
      report.check('la tela non crea scorrimento orizzontale sul ' + z[0], await cdp.eval('document.documentElement.scrollWidth<=window.innerWidth+1&&document.querySelector(".cv-board").getBoundingClientRect().right<=window.innerWidth'));
      await cdp.screenshot(path.join(OUT, 'editor-tela-libera-' + z[0] + '.png'));
    }
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#ed-shapes .ed-shape").length===9'); }, 20000, 'editor');

    report.group('Sito: telefono');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#ed-shapes .ed-shape").length===9'); }, 20000, 'editor');
    report.check('niente scorrimento orizzontale', await cdp.eval('document.documentElement.scrollWidth<=window.innerWidth+1'));
    await cdp.screenshot(path.join(OUT, 'editor-sito-telefono.png'));

    const errors = await cdp.eval('window.__errors||[]');
    report.check('nessun errore JavaScript', !errors.length, errors.join(' | '));
    console.log('\nScreenshot in ' + OUT);
  } catch (e) {
    report.check('prova completata', false, e.message);
  } finally {
    await s.stop();
    site.close();
    try { fs.rmSync(PLUGINS, { recursive: true, force: true }); fs.rmSync(SITE, { recursive: true, force: true }); } catch (e) { }
  }
  report.end();
}

main();
