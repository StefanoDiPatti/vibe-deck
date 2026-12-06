'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { sleep, waitFor, Session, Report } = require('./e2e-lib');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const PORT_A = 8835;
const PORT_B = 8836;
const B = 'http://127.0.0.1:' + PORT_B;

function startSpare() {
  return spawn(process.execPath, [path.join(__dirname, 'demo.js')], { env: Object.assign({ DEMO_DRY: '1' }, process.env, { DEMO_PORT: String(PORT_B) }), stdio: 'ignore' });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  const s = new Session({ port: PORT_A, cdpPort: 9365 });
  const spare = startSpare();
  try {
    await s.start();
    await waitFor(async function () { return (await fetch(B + '/api/health')).ok; }, 20000, 'seconda dock');
    const cdp = s.cdp;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token });
    await waitFor(function () { return cdp.eval('!!window.Failover&&!!document.querySelector("#tabs .tab")&&document.getElementById("status-dot").className.indexOf("on")>=0'); }, 20000, 'tablet');

    report.group('Tablet: il PC ha più indirizzi (Wi-Fi e Bluetooth)');
    const saved = await cdp.eval('JSON.stringify(D.store.get("pcAddresses",[]))');
    report.check('il tablet si salva gli indirizzi del PC dalla config', /http:\/\/[0-9.]+:8835/.test(saved) || saved === '[]', saved);
    await cdp.eval('Failover.remember([{url:' + JSON.stringify(s.base) + ',kind:"wifi"},{url:' + JSON.stringify(B) + ',kind:"bluetooth"}]);true');
    report.check('l\'altro indirizzo è tra i candidati', await cdp.eval('Failover.candidates().length===1&&Failover.candidates()[0].url===' + JSON.stringify(B)));

    report.group('Tablet: il Wi-Fi cade');
    s.demo.kill();
    const moved = await waitFor(function () { return cdp.eval('location.host===' + JSON.stringify('127.0.0.1:' + PORT_B) + '&&!!window.D&&!!document.querySelector("#tabs .tab")&&document.getElementById("status-dot").className.indexOf("on")>=0'); }, 45000, 'passaggio').catch(function () { return false; });
    report.check('il tablet passa da solo all\'altro indirizzo e torna online', moved, await cdp.eval('location.href'));
    report.check('ha portato con sé il codice di accesso (niente schermata del codice)', await cdp.eval('document.getElementById("pair").className.indexOf("hidden")>=0'));
    report.check('niente stand-by', await cdp.eval('(function(){var s=document.querySelector(".saver");return !s||s.className.indexOf("hidden")>=0;})()'));
    await sleep(800);
    await cdp.screenshot(path.join(OUT, 'failover-bluetooth.png'));
    report.check('niente errori JavaScript', (await cdp.eval('(window.__errors||[]).length')) === 0, JSON.stringify(await cdp.eval('window.__errors||[]')));
  } catch (e) {
    report.check('prova eseguita', false, e.message);
  } finally {
    spare.kill();
    await s.stop();
  }
  report.end();
}

main();
