'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, waitFor, Session, Report, Finger } = require('./e2e-lib');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');

function press(id) {
  return '(function(){var b=document.getElementById("' + id + '");b.dispatchEvent(new MouseEvent("mousedown",{bubbles:true}));b.dispatchEvent(new MouseEvent("mouseup",{bubbles:true}));return true;})()';
}
function tapSel(sel) {
  return '(function(){var b=document.querySelector("' + sel + '");if(!b)return false;b.dispatchEvent(new MouseEvent("mousedown",{bubbles:true}));b.dispatchEvent(new MouseEvent("mouseup",{bubbles:true}));return true;})()';
}
const page = 'document.getElementById("tabs").querySelector(".tab.active")&&document.getElementById("tabs").querySelector(".tab.active").getAttribute("data-page")';

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  const s = new Session({ port: 8803, cdpPort: 9344 });
  try {
    await s.start();
    const cdp = s.cdp;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token + '&page=main' });
    await waitFor(function () { return cdp.eval('!!document.querySelector("#tabs .tab")&&document.getElementById("boot").className.indexOf("hidden")>=0'); }, 20000, 'tablet');

    report.group('Tablet: Smart Stack nel menu della rotella');
    await cdp.eval(press('settings-btn'));
    const row = await cdp.eval('(function(){var r=document.querySelector(".theme-layer [data-smart]");return !!r&&/Smart Stack/.test(r.textContent)&&r.className.indexOf(" on")<0;})()');
    report.check('la voce c\'è nel menu ed è spenta all\'inizio', row);
    await cdp.screenshot(path.join(OUT, 'smart-menu.png'));
    await cdp.eval(tapSel('.theme-layer [data-smart]'));
    report.check('un tocco la accende e il menu resta aperto', await cdp.eval('(function(){var r=document.querySelector(".theme-layer [data-smart]");return !!r&&r.className.indexOf(" on")>=0;})()'));
    report.check('la scelta resta sul dispositivo', await cdp.eval('localStorage.getItem("dock:smart")==="true"'));
    await cdp.eval(press('settings-btn'));
    report.check('il menu si chiude', await cdp.eval('!document.querySelector(".theme-layer")'));
    report.check('si parte dalla HOME', (await cdp.eval(page)) === 'main');

    report.group('Tablet: parte la musica (demo) → pagina MUSICA da sola');
    const t0 = Date.now();
    const moved = await waitFor(async function () { return (await cdp.eval(page)) === 'media'; }, 40000, 'cambio pagina').then(function () { return Math.round((Date.now() - t0) / 1000); }, function () { return -1; });
    report.check('dopo qualche secondo senza tocchi passa a MUSICA', moved > 0, moved + ' s');
    report.check('non l\'ha fatto prima di 15 s dall\'ultimo tocco', moved >= 12, moved + ' s');
    await cdp.screenshot(path.join(OUT, 'smart-musica.png'));

    report.group('Tablet: spento non fa niente');
    await cdp.eval(press('settings-btn'));
    await cdp.eval(tapSel('.theme-layer [data-smart]'));
    report.check('un secondo tocco la spegne', await cdp.eval('(function(){var r=document.querySelector(".theme-layer [data-smart]");return !!r&&r.className.indexOf(" on")<0;})()'));
    await cdp.eval(press('settings-btn'));
    await cdp.eval(press('home-btn'));
    await sleep(500);
    report.check('torno alla HOME a mano', (await cdp.eval(page)) === 'main');
    await sleep(22000);
    report.check('con Smart Stack spento resta sulla HOME anche con la musica che suona', (await cdp.eval(page)) === 'main');

    for (const z of [[1024, 600, false], [800, 360, true], [360, 640, true]]) {
      report.group('Tablet ' + z[0] + 'x' + z[1] + ': il menu con Smart Stack entra nello schermo');
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: z[0], height: z[1], deviceScaleFactor: 1, mobile: z[2] });
      await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token + '&page=main' });
      await waitFor(function () { return cdp.eval('!!document.querySelector("#tabs .tab")&&document.getElementById("boot").className.indexOf("hidden")>=0'); }, 20000, 'tablet');
      await cdp.eval(press('settings-btn'));
      await sleep(500);
      const box = await cdp.eval('(function(){var m=document.querySelector(".theme-layer .set-menu");var r=document.querySelector(".theme-layer [data-smart]");if(!m||!r)return null;var a=m.getBoundingClientRect(),b=r.getBoundingClientRect();return {top:a.top,bottom:a.bottom,left:a.left,right:a.right,rowTop:b.top,rowBottom:b.bottom,w:window.innerWidth,h:window.innerHeight};})()');
      report.check('menu e voce visibili', !!box && box.top >= 0 && box.bottom <= box.h + 1 && box.left >= 0 && box.right <= box.w + 1 && box.rowTop >= 0 && box.rowBottom <= box.h + 1, JSON.stringify(box));
      await cdp.screenshot(path.join(OUT, 'smart-menu-' + z[0] + 'x' + z[1] + '.png'));
    }

    const errors = await cdp.eval('window.__errors||[]');
    report.check('nessun errore JavaScript', !errors.length, errors.join(' | '));
  } catch (e) {
    report.check('esecuzione', false, e.message);
  } finally {
    await s.stop();
  }
  console.log('Screenshot in ' + OUT);
  report.end();
}

main();
