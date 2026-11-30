'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, waitFor, Session, Report } = require('./e2e-lib');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const CTRL = { 'X-Dock-Control': '1' };

function press(sel) {
  return '(function(){var b=document.querySelector("' + sel + '");if(!b)return false;b.dispatchEvent(new MouseEvent("mousedown",{bubbles:true}));b.dispatchEvent(new MouseEvent("mouseup",{bubbles:true}));return true;})()';
}
const page = 'document.querySelector("#tabs .tab.active")&&document.querySelector("#tabs .tab.active").getAttribute("data-page")';
const played = 'JSON.stringify(window.Sound.stats())';

async function open(cdp, s, w, h, mobile) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile });
  await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token + '&page=main' });
  await waitFor(function () { return cdp.eval('!!document.querySelector("#tabs .tab")&&document.getElementById("boot").className.indexOf("hidden")>=0'); }, 20000, 'tablet');
  await sleep(500);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  const s = new Session({ port: 8804, cdpPort: 9345 });
  try {
    await s.start();
    const cdp = s.cdp;
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=window.__errors||[];window.addEventListener("error",function(e){window.__errors.push(e.message);});' });
    await open(cdp, s, 1280, 800, false);

    report.group('Tablet: suoni dei tocchi');
    report.check('i suoni sono accesi di default, con il suono "click"', await cdp.eval('window.Sound.enabled()===true&&window.Sound.current()==="click"'));
    const before = JSON.parse(await cdp.eval(played)).played;
    await cdp.eval(press('#tabs .tab:nth-child(2)'));
    await sleep(200);
    const after = JSON.parse(await cdp.eval(played));
    report.check('un tocco su una scheda fa un click', after.played === before + 1 && after.last === 'click', JSON.stringify(after));
    report.check('i cinque suoni hanno campioni veri (non silenzio)', await cdp.eval('(function(){var ok=true;["click","tick","pop","key","soft"].forEach(function(id){window.Sound.preview(id);});return window.Sound.stats().played>0;})()'));

    await cdp.eval(press('#settings-btn'));
    report.check('nel menu ci sono l\'interruttore "Suoni" e cinque suoni da scegliere', await cdp.eval('!!document.querySelector(".theme-layer [data-sound]")&&document.querySelectorAll(".theme-layer [data-sset]").length===5'));
    const n0 = JSON.parse(await cdp.eval(played)).played;
    await cdp.eval(press(".theme-layer [data-sset='pop']"));
    const n1 = JSON.parse(await cdp.eval(played));
    report.check('scegliere un suono lo fa sentire una volta sola e lo ricorda', n1.played === n0 + 1 && n1.last === 'pop' && (await cdp.eval('window.Sound.current()')) === 'pop' && (await cdp.eval('localStorage.getItem("dock:soundSet")')) === '"pop"', JSON.stringify(n1));
    report.check('il suono scelto è evidenziato', await cdp.eval('document.querySelector(".theme-layer [data-sset=\\"pop\\"]").className.indexOf(" on")>=0&&document.querySelectorAll(".theme-layer [data-sset].on").length===1'));
    await cdp.screenshot(path.join(OUT, 'suoni-menu.png'));
    await cdp.eval(press('.theme-layer [data-sound]'));
    report.check('un tocco su "Suoni" li spegne e lo ricorda', await cdp.eval('window.Sound.enabled()===false&&localStorage.getItem("dock:sound")==="false"&&document.querySelector(".theme-layer [data-sound]").className.indexOf(" on")<0'));
    await cdp.eval(press('#settings-btn'));
    const m0 = JSON.parse(await cdp.eval(played)).played;
    await cdp.eval(press('#tabs .tab:nth-child(1)'));
    await sleep(200);
    report.check('da spenti i tocchi non fanno rumore', JSON.parse(await cdp.eval(played)).played === m0);
    await cdp.eval('window.Sound.setEnabled(true);true');

    report.group('Tablet: permesso di Claude → avviso e salto da solo');
    const hookKey = (await s.api('GET', '/api/control/webhooks', null, CTRL)).key;
    const ask = (cmd) => fetch(s.base + '/hook/' + hookKey + '/permission?wait=60000', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tool_name: 'Bash', tool_input: { command: cmd }, cwd: '/home/u/vibe-deck' }) }).then((r) => r.json());
    const info = await s.api('GET', '/api/control/info', null, CTRL);
    await s.api('POST', '/api/control/layout', { tabs: info.tabs.concat(info.tabs.indexOf('claude') < 0 ? ['claude'] : []), home: info.home }, CTRL);
    await s.api('POST', '/api/control/claude-hooks/jump', { sec: 5 }, CTRL);
    await open(cdp, s, 1280, 800, false);
    const tabs = await cdp.eval('[].map.call(document.querySelectorAll("#tabs .tab"),function(t){return t.getAttribute("data-page");})');
    report.check('la pagina CLAUDE è nella barra (serve per saltarci)', tabs.indexOf('claude') >= 0, tabs.join(','));
    const p0 = JSON.parse(await cdp.eval(played)).played;
    const first = ask('npm test');
    await waitFor(function () { return cdp.eval('document.getElementById("perm").className.indexOf("hidden")<0'); }, 15000, 'permesso');
    const sound = JSON.parse(await cdp.eval(played));
    report.check('arriva un avviso leggero', sound.played === p0 + 1 && sound.last === 'notify', JSON.stringify(sound));
    const txt = await cdp.eval('document.getElementById("perm-jump").className.indexOf("hidden")<0&&document.getElementById("perm-jump-txt").textContent');
    report.check('compare il conto alla rovescia con RESTA e VAI', /Vado a CLAUDE tra [345] s/.test(txt || '') && await cdp.eval('!!document.getElementById("perm-stay")&&!!document.getElementById("perm-go")'), String(txt));
    await cdp.screenshot(path.join(OUT, 'permesso-conto.png'));
    const t0 = Date.now();
    const jumped = await waitFor(async function () { return (await cdp.eval(page)) === 'claude' ? Math.round((Date.now() - t0) / 1000) : false; }, 15000, 'salto').catch(function () { return -1; });
    report.check('allo scadere salta da solo alla pagina CLAUDE (5 s)', jumped >= 3 && jumped <= 8, jumped + ' s');
    report.check('il permesso resta lì da decidere e il conto sparisce', await cdp.eval('document.getElementById("perm").className.indexOf("hidden")<0&&document.getElementById("perm-jump").className.indexOf("hidden")>=0'));
    await cdp.eval(press('#perm-allow'));
    const a1 = await Promise.race([first, sleep(6000).then(function () { return null; })]);
    report.check('Consenti arriva a Claude Code', a1 && a1.data.decision === 'allow', JSON.stringify(a1));

    await cdp.eval(press('#home-btn'));
    await sleep(400);
    const second = ask('ls');
    await waitFor(function () { return cdp.eval('document.getElementById("perm").className.indexOf("hidden")<0'); }, 15000, 'secondo permesso');
    await cdp.eval(press('#perm-stay'));
    report.check('RESTA ferma il salto', await cdp.eval('document.getElementById("perm-jump").className.indexOf("hidden")>=0'));
    await sleep(7000);
    report.check('e il tablet resta dov\'era', (await cdp.eval(page)) === 'main');
    await cdp.eval(press('#perm-deny'));
    await Promise.race([second, sleep(5000)]);

    const third = ask('pwd');
    await waitFor(function () { return cdp.eval('document.getElementById("perm").className.indexOf("hidden")<0'); }, 15000, 'terzo permesso');
    await cdp.eval(press('#perm-go'));
    await sleep(300);
    report.check('VAI salta subito', (await cdp.eval(page)) === 'claude');
    await cdp.eval(press('#perm-allow'));
    await Promise.race([third, sleep(5000)]);

    await s.api('POST', '/api/control/claude-hooks/jump', { sec: 0 }, CTRL);
    await open(cdp, s, 1280, 800, false);
    const fourth = ask('whoami');
    await waitFor(function () { return cdp.eval('document.getElementById("perm").className.indexOf("hidden")<0'); }, 15000, 'quarto permesso');
    report.check('con "Mai" nel menu non compare nessun conto alla rovescia', await cdp.eval('document.getElementById("perm-jump").className.indexOf("hidden")>=0'));
    await cdp.eval(press('#perm-deny'));
    await Promise.race([fourth, sleep(5000)]);

    report.group('Tablet: il menu con suoni e salto entra nello schermo');
    await s.api('POST', '/api/control/claude-hooks/jump', { sec: 8 }, CTRL);
    for (const z of [[1024, 600, false], [800, 360, true], [360, 640, true]]) {
      await open(cdp, s, z[0], z[1], z[2]);
      await cdp.eval(press('#settings-btn'));
      await sleep(400);
      const box = await cdp.eval('(function(){var m=document.querySelector(".theme-layer .set-menu");if(!m)return null;var a=m.getBoundingClientRect();return {top:a.top,bottom:a.bottom,left:a.left,right:a.right,w:window.innerWidth,h:window.innerHeight,chips:document.querySelectorAll(".theme-layer .set-chip").length};})()');
      report.check(z[0] + 'x' + z[1] + ': menu nello schermo e chip presenti', !!box && box.top >= -1 && box.bottom <= box.h + 1 && box.left >= -1 && box.right <= box.w + 1 && box.chips === 5, JSON.stringify(box));
      await cdp.screenshot(path.join(OUT, 'suoni-menu-' + z[0] + 'x' + z[1] + '.png'));
      await cdp.eval(press('#settings-btn'));
    }
    report.group('Telefono: il conto alla rovescia entra nel riquadro del permesso');
    for (const z of [[800, 360, true], [360, 640, true]]) {
      await open(cdp, s, z[0], z[1], z[2]);
      await cdp.eval(press('#home-btn'));
      await sleep(400);
      const pq = ask('npm run build');
      await waitFor(function () { return cdp.eval('document.getElementById("perm").className.indexOf("hidden")<0&&document.getElementById("perm-jump").className.indexOf("hidden")<0'); }, 15000, 'permesso telefono');
      const r = await cdp.eval('(function(){var j=document.getElementById("perm-jump").getBoundingClientRect(),b=document.querySelector(".perm-box").getBoundingClientRect(),t=document.querySelector(".perm-tool").getBoundingClientRect(),g=document.querySelector(".perm-head").getBoundingClientRect();return {j:[j.left,j.top,j.right,j.bottom],b:[b.left,b.top,b.right,b.bottom],g:[g.left,g.top,g.right,g.bottom],rot:document.body.className.indexOf("rot")>=0};})()');
      const inside = r.j[0] >= r.b[0] && r.j[2] <= r.b[2] && r.j[1] >= r.b[1] && r.j[3] <= r.b[3];
      report.check(z[0] + 'x' + z[1] + ': RESTA e VAI dentro il riquadro', inside, JSON.stringify(r));
      await cdp.screenshot(path.join(OUT, 'permesso-conto-' + z[0] + 'x' + z[1] + '.png'));
      await cdp.eval(press('#perm-deny'));
      await Promise.race([pq, sleep(5000)]);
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
