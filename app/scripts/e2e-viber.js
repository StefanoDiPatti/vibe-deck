'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, waitFor, Session, Report, Finger } = require('./e2e-lib');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const DEVICES = [
  { name: 'tablet-1280', width: 1280, height: 800, mobile: true },
  { name: 'tablet-1024', width: 1024, height: 600, mobile: true },
  { name: 'phone-landscape', width: 800, height: 360, mobile: true },
  { name: 'phone-portrait', width: 360, height: 760, mobile: true }
];

function rowOf(name) {
  return '(function(){var w=document.querySelector(".w-viber");if(!w)return null;var rows=w.querySelectorAll(".vb-pr");for(var i=0;i<rows.length;i++){if(/' + name + '$/.test(rows[i].getAttribute("data-path"))){rows[i].scrollIntoView({block:"center"});var r=rows[i].getBoundingClientRect();if(!r.width)return null;return {x:r.left+r.width/2,y:r.top+r.height/2};}}return null;})()';
}
const TASKS = '(function(){var w=document.querySelector(".w-viber");if(!w)return null;var s=w.querySelector(".vb-tsub");var t=w.querySelector(".vb-ttext");return (s?s.textContent:"")+"|"+(t?t.textContent:"");})()';
const LOOK = '(function(){var w=document.querySelector(".w-viber");if(!w)return null;var f=w.querySelector(".vb-task.finished");var pc=w.querySelector(".vb-pc");return {finished:f?f.querySelector(".vb-ttext").textContent:"",chip:f?f.querySelector(".vb-chip").textContent:"",count:f&&f.querySelector(".vb-count")?f.querySelector(".vb-count").textContent:"",checks:w.querySelectorAll(".vb-step.done").length,first:(w.querySelector(".vb-task .vb-ttext")||{}).textContent||"",pc:pc?pc.textContent:""};})()';
const ON_PC = '(function(){var n=document.querySelector(".w-viber .vb-pc");n=n&&n.parentNode;while(n&&!n.getAttribute("data-path"))n=n.parentNode;return n?n.getAttribute("data-path"):"";})()';
const SELECTED = '(function(){var n=document.querySelector(".w-viber .vb-pr.on");return n?n.getAttribute("data-path"):"";})()';

async function runDevice(s, report, dev) {
  const cdp = s.cdp;
  const finger = new Finger(cdp);
  report.group('Viber: tocco su un progetto', dev.name + ' ' + dev.width + 'x' + dev.height);
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: dev.width, height: dev.height, deviceScaleFactor: 1, mobile: dev.mobile });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await s.api('POST', '/api/demo/viber-pc', { project: '/home/demo/shop-web' });
  await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token });
  await waitFor(function () { return cdp.eval('!!window.D&&!!document.querySelector("#tabs .tab")'); }, 20000, 'tablet');
  await cdp.eval('(function(){localStorage.removeItem("dock:viber:project");localStorage.setItem("dock:lang",JSON.stringify("en"));localStorage.setItem("dock:page",JSON.stringify("viber"));return true;})()');
  await cdp.send('Page.reload', {});
  await waitFor(function () { return cdp.eval('document.querySelectorAll(".w-viber .vb-pr").length>=3&&!!document.querySelector(".w-viber .vb-ttext")'); }, 20000, 'widget Viber');
  await sleep(500);
  report.check('all\'inizio le task sono del progetto aperto sul PC', /shop-web\|One-tap payment/.test(await cdp.eval(TASKS)), await cdp.eval(TASKS));
  const look = await waitFor(async function () { const l = await cdp.eval(LOOK); return l && l.pc === 'ON PC' ? l : null; }, 5000, 'scritta ON PC').catch(function () { return cdp.eval(LOOK); });
  report.check('la scritta "SUL PC" è tradotta in inglese', look && look.pc === 'ON PC', JSON.stringify(look));
  report.check('task con tutti i passi fatti: segnata come finita, con 2/2', look && look.finished === 'Cart badge' && look.chip === 'FINISHED' && look.count === '2/2', JSON.stringify(look));
  report.check('i passi fatti restano visibili con la spunta', look && look.checks === 3, JSON.stringify(look));
  report.check('le task finite vanno in fondo', look && look.first === 'One-tap payment', JSON.stringify(look));
  await cdp.screenshot(path.join(OUT, 'viber-' + dev.name + '-avanzamento.png'));

  const before = (await s.api('GET', '/api/demo/actions')).length;
  const api = await waitFor(function () { return cdp.eval(rowOf('shop-api')); }, 5000, 'riga shop-api');
  await finger.tap(api.x, api.y);
  const shown = await waitFor(async function () { const t = await cdp.eval(TASKS); return /shop-api\|Filter orders/.test(t) ? t : null; }, 5000, 'task di shop-api').catch(function () { return null; });
  report.check('tocco breve: le task diventano quelle del progetto toccato', !!shown, shown || await cdp.eval(TASKS));
  report.check('tocco breve: il progetto toccato è evidenziato', /shop-api$/.test(await cdp.eval(SELECTED)), await cdp.eval(SELECTED));
  await sleep(700);
  const after = await s.api('GET', '/api/demo/actions');
  report.check('tocco breve: Viber sul PC non cambia progetto', after.length === before, JSON.stringify(after.slice(before)));
  await cdp.screenshot(path.join(OUT, 'viber-' + dev.name + '-selezionato.png'));

  const blog = await waitFor(function () { return cdp.eval(rowOf('blog')); }, 5000, 'riga blog');
  await finger.tap(blog.x, blog.y);
  const other = await waitFor(async function () { const t = await cdp.eval(TASKS); return /blog\|Dark theme/.test(t) ? t : null; }, 5000, 'task di blog').catch(function () { return null; });
  report.check('cambiando progetto cambiano le task', !!other, other || await cdp.eval(TASKS));

  await s.api('POST', '/api/demo/viber-pc', { project: '/home/demo/shop-api' });
  const followed = await waitFor(async function () { const t = await cdp.eval(TASKS); return /shop-api\|Filter orders/.test(t) ? t : null; }, 8000, 'task del nuovo progetto sul PC').catch(function () { return null; });
  report.check('cambiando progetto sul PC le task seguono il PC', !!followed, followed || await cdp.eval(TASKS));
  const lit = await waitFor(async function () { const v = await cdp.eval(SELECTED); return /shop-api$/.test(v) ? v : null; }, 8000, 'progetto evidenziato').catch(function () { return cdp.eval(SELECTED); });
  report.check('cambiando progetto sul PC si evidenzia quello del PC', /shop-api$/.test(lit || ''), lit);
  await cdp.screenshot(path.join(OUT, 'viber-' + dev.name + '-segue-pc.png'));
  await s.api('POST', '/api/demo/viber-pc', { project: '/home/demo/shop-web' });
  await waitFor(async function () { const t = await cdp.eval(TASKS); return /shop-web\|One-tap/.test(t) ? t : null; }, 8000, 'di nuovo shop-web');
  await waitFor(async function () { const v = await cdp.eval(ON_PC); return /shop-web$/.test(v) ? v : null; }, 8000, 'shop-web di nuovo sul PC');

  const web = await waitFor(function () { return cdp.eval(rowOf('shop-web')); }, 5000, 'riga shop-web');
  const n = (await s.api('GET', '/api/demo/actions')).length;
  await finger.touch('touchStart', web.x, web.y);
  await sleep(900);
  await finger.touch('touchEnd', web.x, web.y);
  const held = await waitFor(async function () { const a = await s.api('GET', '/api/demo/actions'); return a.length > n ? a[a.length - 1] : null; }, 4000, 'tieni premuto').catch(function () { return null; });
  report.check('tieni premuto su un progetto già aperto sul PC: niente scorciatoia', !held, JSON.stringify(held));
  const back = await waitFor(async function () { const t = await cdp.eval(TASKS); return /shop-web\|One-tap/.test(t) ? t : null; }, 5000, 'task di shop-web').catch(function () { return null; });
  report.check('tieni premuto: lo seleziona comunque', !!back, back || await cdp.eval(TASKS));

  const api2 = await waitFor(function () { return cdp.eval(rowOf('shop-api')); }, 5000, 'riga shop-api');
  const m = (await s.api('GET', '/api/demo/actions')).length;
  await finger.touch('touchStart', api2.x, api2.y);
  await sleep(900);
  await finger.touch('touchEnd', api2.x, api2.y);
  const open = await waitFor(async function () { const a = await s.api('GET', '/api/demo/actions'); return a.length > m ? a[a.length - 1] : null; }, 4000, 'apri sul PC').catch(function () { return null; });
  report.check('tieni premuto: apre il progetto in Viber sul PC', open && open.type === 'viber' && /shop-api$/.test(open.project), JSON.stringify(open));
  report.check('niente errori JavaScript', (await cdp.eval('(window.__errors||[]).length')) === 0, JSON.stringify(await cdp.eval('window.__errors||[]')));
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  const s = new Session({ port: 8834, cdpPort: 9364 });
  try {
    await s.start();
    for (let i = 0; i < DEVICES.length; i++) await runDevice(s, report, DEVICES[i]);
  } catch (e) {
    report.check('prova eseguita', false, e.message);
  } finally {
    await s.stop();
  }
  report.end();
}

main();
