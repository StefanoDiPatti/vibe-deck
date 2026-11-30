'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sleep, waitFor, Session, Report } = require('./e2e-lib');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const ITALIAN = /\b(il|lo|gli|della|delle|dei|degli|nella|nel|sul|sulla|con|che|schermo|musica|non|una|sono|questo|questa|più|anche|oppure|apri|salva|aggiungi|togli|scegli|pagina|pagine|pulsanti|elimina|annulla|chiudi|nessun|nessuna|nuova|nuovo|collega|collegato|schermo|finestre|attiva|spento|acceso|cerca|prova|modifica)\b|[àèéìòù]/i;
const SCAN = '(function(){var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),o=[],n;while((n=w.nextNode())){var p=n.parentElement;if(!p||/^(SCRIPT|STYLE)$/.test(p.tagName)||!p.getClientRects().length)continue;var s=n.nodeValue.replace(/\\s+/g," ").trim();if(s)o.push(s);}[].forEach.call(document.querySelectorAll("[placeholder],[title],[aria-label]"),function(e){if(!e.getClientRects().length)return;["placeholder","title","aria-label"].forEach(function(a){var v=e.getAttribute(a);if(v)o.push(v);});});return o;})()';

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  const s = new Session({ port: 8817, cdpPort: 9357, lang: 'en-US', env: { DOCK_LANG: 'en' } });
  const left = async function (name) {
    const found = Array.from(new Set((await s.cdp.eval(SCAN)).filter(function (t) { return ITALIAN.test(t); })));
    report.check(name + ': nessun testo italiano', !found.length, found.slice(0, 40).join(' | '));
  };
  try {
    await s.start();
    const cdp = s.cdp;
    report.group('Pannello in inglese');
    for (const size of [[1400, 1000], [1024, 600]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
      for (const sec of ['pages', 'claude', 'auto', 'plugins', 'themes']) {
        await cdp.send('Page.navigate', { url: 'about:blank' });
        await cdp.send('Page.navigate', { url: s.base + '/control#' + sec });
        await waitFor(function () { return cdp.eval('document.readyState==="complete"&&!!document.querySelector("section.card")'); }, 10000, sec);
        await sleep(2000);
        await left(sec + ' ' + size[0]);
        if (sec === 'plugins') {
          const ids = await cdp.eval('[].map.call(document.querySelectorAll("#plugin-cards > .card"),function(c){return c.id;})');
          report.check('schede dei plugin trovate', ids.length > 0, String(ids.length));
          for (const id of ids) {
            await cdp.send('Page.navigate', { url: 'about:blank' });
            await cdp.send('Page.navigate', { url: s.base + '/control#' + id });
            await waitFor(function () { return cdp.eval('(function(){var c=document.getElementById(' + JSON.stringify(id) + ');return !!c&&c.getClientRects().length>0;})()'); }, 10000, id);
            await sleep(700);
            await left(id + ' ' + size[0]);
          }
        }
        await cdp.screenshot(path.join(OUT, 'english-' + sec + '-' + size[0] + '.png'));
      }
    }
    report.group('Tablet in inglese');
    for (const size of [[1280, 800], [1024, 600], [800, 360], [360, 640]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: true });
      await cdp.send('Page.navigate', { url: 'about:blank' });
      await cdp.send('Page.navigate', { url: s.base + '/?t=' + s.token });
      await waitFor(function () { return cdp.eval('!!document.querySelector("#tabs [data-page],#tabs [data-tab]")'); }, 10000, 'tablet');
      await sleep(1500);
      report.check('lingua del browser ' + size[0], (await cdp.eval('I18n.lang()')) === 'en');
      await left('tablet ' + size[0]);
      await cdp.screenshot(path.join(OUT, 'english-tablet-' + size[0] + '.png'));
    }
  } catch (e) {
    report.check('prova in inglese', false, e.stack);
  } finally {
    await s.stop();
  }
  report.end();
}

main();
