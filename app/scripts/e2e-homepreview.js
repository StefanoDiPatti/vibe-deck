'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, waitFor, Session, Report, Hand } = require('./e2e-lib');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');

function inFrame(cdp, expr) {
  return cdp.eval('(function(){var w=document.getElementById("hm-live-frame").contentWindow;var d=w&&w.document;if(!d||!d.body)return null;' + expr + '})()');
}
const tilesInFrame = 'return d.querySelectorAll("#stage > *").length;';

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  const s = new Session({ port: 8802, cdpPort: 9343 });
  try {
    await s.start();
    const cdp = s.cdp;
    const hand = new Hand(cdp);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=window.__errors||[];window.addEventListener("error",function(e){window.__errors.push(e.message);});window.confirm=function(){return true;};' });
    await cdp.send('Page.navigate', { url: s.base + '/control' });
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#hm-board .hm-w").length>=1'); }, 20000, 'editor HOME');

    report.group('Pannello: anteprima dal vivo della HOME');
    const boardCount = function () { return cdp.eval('document.querySelectorAll("#hm-board .hm-w").length'); };
    const first = await waitFor(async function () { const n = await inFrame(cdp, tilesInFrame); return n > 0 ? n : false; }, 20000, 'anteprima').catch(function () { return 0; });
    report.check('l\'anteprima mostra la HOME vera del tablet con gli stessi widget dell\'editor', first === await boardCount(), 'anteprima ' + first + ' editor ' + await boardCount());
    report.check('il titolo della pagina è quello della HOME', (await inFrame(cdp, 'return d.getElementById("page-title").textContent;')) === 'HOME');
    report.check('l\'anteprima non copre i pulsanti sotto (si vede ma non si tocca)', await cdp.eval('(function(){var f=document.getElementById("hm-live-frame"),b=document.getElementById("hm-live-box");var cs=getComputedStyle(f);return cs.pointerEvents==="none"&&cs.position==="absolute"&&getComputedStyle(b).overflow==="hidden"&&b.getBoundingClientRect().height<700;})()'));
    report.check('è scalata nel riquadro, senza scorrimento orizzontale', await cdp.eval('(function(){var b=document.getElementById("hm-live-box").getBoundingClientRect();return b.width>300&&b.height>150&&document.documentElement.scrollWidth<=window.innerWidth+1;})()'));

    const awake = await inFrame(cdp, 'var P=w.D&&w.D.power;if(!P)return "nessun D";var pin=P.pinned();P.configure({idleAfterSec:1});var t=new Date().getTime();while(new Date().getTime()-t<1200){}P.sleep();return pin+":"+P.state()+":"+w.location.search;');
    report.check('l\'anteprima non va mai in riposo (non è un tablet vero)', /^true:active:/.test(awake), awake);

    const before = await boardCount();
    await hand.click('#hm-board .hm-w .hm-x');
    const afterRemove = await waitFor(async function () { const n = await inFrame(cdp, tilesInFrame); return n === before - 1 ? n : false; }, 8000, 'tolto').catch(function () { return -1; });
    report.check('togliendo un widget sparisce anche dall\'anteprima (senza salvare)', afterRemove === before - 1, 'prima ' + before + ' dopo ' + afterRemove);
    report.check('la HOME vera sul server non è cambiata', (await s.api('GET', '/api/control/info', null, { 'x-dock-control': '1' })).homeEditor.tiles.length === before);

    await hand.click('#hm-catalog [data-hmadd="clock"]');
    const clock = await waitFor(async function () { const n = await inFrame(cdp, tilesInFrame); return n === before ? n : false; }, 8000, 'orologio').catch(function () { return -1; });
    report.check('aggiungendo un widget compare nell\'anteprima', clock === before, String(clock));
    await sleep(600);
    await cdp.eval('document.getElementById("hm-live-box").scrollIntoView({block:"center"});true');
    await sleep(300);
    await cdp.screenshot(path.join(OUT, 'home-anteprima-tablet.png'));

    await hand.click('#hm-live-dev [data-hmdev="phone"]');
    await sleep(900);
    const phone = await cdp.eval('(function(){var f=document.getElementById("hm-live-frame");return f.style.width==="800px"&&f.style.height==="360px";})()');
    report.check('"Telefono" cambia la forma dell\'anteprima', phone);
    report.check('sul telefono i widget ci sono ancora', (await inFrame(cdp, tilesInFrame)) === before);
    await cdp.screenshot(path.join(OUT, 'home-anteprima-telefono.png'));
    await hand.click('#hm-live-dev [data-hmdev="tablet"]');

    await hand.click('#hm-undo');
    const undone = await waitFor(async function () { const n = await inFrame(cdp, tilesInFrame); return n === before ? n : false; }, 8000, 'annulla').catch(function () { return -1; });
    report.check('"Annulla modifiche" riporta l\'anteprima alla HOME salvata', undone === before);

    await hand.click('#hm-targets [data-hmgo="new"]');
    await hand.fill('#hm-title', 'Prova');
    await hand.click('#hm-catalog [data-hmadd="clock"]');
    const draftOk = await waitFor(async function () { return (await inFrame(cdp, 'return d.getElementById("page-title").textContent;')) === 'PROVA' ? true : false; }, 8000, 'pagina nuova').catch(function () { return false; });
    report.check('una pagina nuova si vede nell\'anteprima prima di crearla', draftOk);
    report.check('e non esiste ancora sul server', !((await s.api('GET', '/api/control/info', null, { 'x-dock-control': '1' })).customPages || []).length);

    const errors = await cdp.eval('window.__errors||[]');
    report.check('nessun errore JavaScript nel pannello', !errors.length, errors.join(' | '));
    const bad = await s.api('POST', '/api/control/home/preview', { columns: 6, rows: 4, tiles: [] }, { 'x-dock-control': '1' }).then(function () { return 'ok'; }, function (e) { return e.message; });
    report.check('un\'anteprima senza widget è rifiutata con un messaggio', /almeno un widget/.test(String(bad)), String(bad));
  } catch (e) {
    report.check('esecuzione', false, e.message);
  } finally {
    await s.stop();
  }
  console.log('Screenshot in ' + OUT);
  report.end();
}

main();
