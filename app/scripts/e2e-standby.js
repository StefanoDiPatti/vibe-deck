'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { sleep, waitFor, Session, Report } = require('./e2e-lib');

const CONFIG = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-standby-config-'));
const services = require('../server/config').parseJson(fs.readFileSync(path.join(__dirname, '..', 'config', 'defaults', 'services.json'), 'utf8'));
services.tablet.offlineStandbySec = 3;
fs.writeFileSync(path.join(CONFIG, 'services.json'), JSON.stringify(services));

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const PORT = 8833;
const saverShown = '(function(){var s=document.querySelector(".saver");return !!s&&s.className.indexOf("hidden")<0;})()';

function startDemo() {
  return spawn(process.execPath, [path.join(__dirname, 'demo.js')], { env: Object.assign({ DEMO_DRY: '1' }, process.env, { DOCK_CONFIG_DIR: CONFIG, DEMO_PORT: String(PORT) }), stdio: 'ignore' });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  const s = new Session({ port: PORT, cdpPort: 9363, env: { DOCK_CONFIG_DIR: CONFIG } });
  try {
    await s.start();
    const cdp = s.cdp;
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token + '&page=main' });
    await waitFor(function () { return cdp.eval('!!document.querySelector("#tabs .tab")&&document.getElementById("boot").className.indexOf("hidden")>=0'); }, 20000, 'tablet');
    await sleep(800);

    report.group('Tablet: il server si spegne');
    report.check('all\'inizio lo schermo è normale', !(await cdp.eval(saverShown)));
    s.demo.kill();
    const shown = await waitFor(function () { return cdp.eval(saverShown); }, 45000, 'stand-by').catch(function () { return false; });
    report.check('senza server il tablet va in stand-by (schermo nero con orologio)', shown);
    const hint = await cdp.eval('document.querySelector(".saver-hint").textContent');
    report.check('lo schermo dice che il server è spento e che si riattiva da solo', /Server spento/.test(hint), hint);
    await cdp.screenshot(path.join(OUT, 'standby-server-spento.png'));

    report.group('Tablet: il server torna');
    s.demo = startDemo();
    const back = await waitFor(async function () { return !(await cdp.eval(saverShown)) && (await cdp.eval('document.getElementById("status-dot").className.indexOf("on")>=0')); }, 60000, 'ritorno').catch(function () { return false; });
    report.check('il tablet si riattiva da solo e torna online', back);
    await sleep(900);
    await cdp.screenshot(path.join(OUT, 'standby-server-tornato.png'));
  } catch (e) {
    report.check('prova eseguita', false, e.message);
  } finally {
    await s.stop();
  }
  report.end();
}

main();
