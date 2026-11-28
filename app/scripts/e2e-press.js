'use strict';
const { sleep, waitFor, Session, Report, Finger } = require('./e2e-lib');

const WATCH = '(function(){window.__mut=[];var o=new MutationObserver(function(m){m.forEach(function(r){window.__mut.push(r.type+":"+(r.target.className&&r.target.className.baseVal!==undefined?r.target.className.baseVal:r.target.className)+":"+(r.attributeName||""));});});[].forEach.call(document.querySelectorAll(".np-btn"),function(n){o.observe(n,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});});return true;})()';

async function main() {
  const report = new Report();
  const s = new Session({ port: 8832, cdpPort: 9362 });
  try {
    await s.start();
    const cdp = s.cdp;
    const finger = new Finger(cdp);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token + '&page=media' });
    await waitFor(function () { return cdp.eval('!!document.querySelector(".np-play")&&document.getElementById("boot").className.indexOf("hidden")>=0'); }, 20000, 'pagina musica');
    await sleep(1500);

    report.group('Tablet: i pulsanti non tremano quando si preme');
    await cdp.eval(WATCH);
    await sleep(7000);
    const idle = await cdp.eval('window.__mut.slice()');
    report.check('mentre il tablet si aggiorna da solo i pulsanti della musica non vengono toccati', idle.length === 0, idle.join(' | '));

    const p = await cdp.eval('(function(){var r=document.querySelector(".np-play").getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()');
    await cdp.eval('window.__mut=[];true');
    await finger.tap(p.x, p.y);
    await sleep(3500);
    const after = await cdp.eval('window.__mut.slice()');
    const rebuilt = after.filter(function (m) { return m.indexOf('childList') === 0; });
    report.check('un tocco su play cambia l\'icona una volta sola', rebuilt.length <= 2, after.join(' | '));
    await cdp.eval('window.__mut=[];true');
    await sleep(6000);
    const calm = await cdp.eval('window.__mut.slice()');
    report.check('dopo il tocco i pulsanti tornano fermi', calm.length === 0, calm.join(' | '));
  } catch (e) {
    report.check('prova eseguita', false, e.message);
  } finally {
    await s.stop();
  }
  report.end();
}

main();
