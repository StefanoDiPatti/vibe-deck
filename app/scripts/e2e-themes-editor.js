'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { sleep, waitFor, Session, Report, Hand, serveStatic } = require('./e2e-lib');
const { build: buildDemo } = require('./build-demo');

const OUT = process.env.E2E_OUT || path.join(os.tmpdir(), 'vibe-e2e');
const SITE = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-theme-site-'));
const FILES = fs.mkdtempSync(path.join(os.tmpdir(), 'vibe-e2e-theme-files-'));
const PORT = 8806;
const URL = 'http://127.0.0.1:' + PORT;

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
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = x * 255 / w; raw[o + 1] = y * 255 / h; raw[o + 2] = 160; }
  }
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const model = 'window.ThemeEditor.model';
const json = (cdp) => cdp.eval('JSON.parse(document.getElementById("tm-json").value)');
const draw = (cdp, expr) => cdp.eval('(function(){var w=document.getElementById("tm-frame").contentWindow;var d=w&&w.document;if(!d||!d.body)return null;' + expr + '})()');
const draftCss = 'var s=d.getElementById("theme-draft");return s?(s.textContent||s.styleSheet&&s.styleSheet.cssText||""):"";';
async function cssHas(cdp, re) { return waitFor(async function () { const c = await draw(cdp, draftCss); return re.test(c || '') ? true : false; }, 8000, 'css').then(function () { return true; }, function () { return false; }); }

async function setFile(cdp, selector, file) {
  const doc = await cdp.send('DOM.getDocument', {});
  const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: selector });
  await cdp.send('DOM.setFileInputFiles', { files: [file], nodeId: node.nodeId });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const report = new Report();
  execFileSync(process.execPath, [path.join(__dirname, 'build-site.js'), SITE], { stdio: 'ignore' });
  await buildDemo(path.join(SITE, 'demo'));
  fs.mkdirSync(path.join(SITE, 'control'), { recursive: true });
  fs.writeFileSync(path.join(SITE, 'control', 'index.html'), '<!doctype html><title>fake panel</title><script>window.addEventListener("message",function(e){if(e.data&&e.data.type==="vd-theme-offer"&&window.opener)window.opener.postMessage({type:"test-echo",offer:e.data},"*");});if(window.opener)window.opener.postMessage({type:"vd-panel-ready"},"*");</script>');
  fs.writeFileSync(path.join(FILES, 'font.woff'), Buffer.concat([Buffer.from('wOFF'), Buffer.alloc(300, 5)]));
  fs.writeFileSync(path.join(FILES, 'big.png'), png(1600, 1200));
  fs.writeFileSync(path.join(FILES, 'small.png'), png(64, 48));
  fs.writeFileSync(path.join(FILES, 'doc.txt'), 'not a font');
  const site = await serveStatic(SITE, PORT);
  const s = new Session({ port: 8805, cdpPort: 9346 });
  try {
    await s.start();
    const cdp = s.cdp;
    const hand = new Hand(cdp);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__errors=window.__errors||[];window.addEventListener("error",function(e){window.__errors.push(e.message);});window.confirm=function(){return true;};window.addEventListener("message",function(e){if(e.data&&e.data.type==="test-echo")window.__echo=e.data.offer;});' });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    await cdp.send('Page.navigate', { url: URL + '/themes.html' });
    await cdp.eval('localStorage.removeItem("vd-theme-draft");localStorage.setItem("vd-panel",' + JSON.stringify(URL) + ');true');
    await cdp.send('Page.navigate', { url: URL + '/themes.html' });
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#tm-presets .tm-chip").length>0&&document.querySelectorAll("#tm-colors .tm-colorrow").length===10'); }, 20000, 'editor');
    const ready = await waitFor(function () { return cdp.eval('(function(){var w=document.getElementById("tm-frame").contentWindow;return !!(w&&w.VibeTheme&&w.document.getElementById("boot")&&w.document.getElementById("boot").className.indexOf("hidden")>=0);})()'); }, 30000, 'anteprima').then(function () { return true; }, function () { return false; });

    report.group('Sito: pagina dei temi');
    report.check('ci sono 16 preset, 10 colori, 4 stili e 7 font', await cdp.eval('document.querySelectorAll("#tm-presets .tm-chip").length===16&&document.querySelectorAll("#tm-colors .tm-colorrow").length===10&&document.getElementById("tm-style").options.length===4&&document.getElementById("tm-font").options.length===7'));
    report.check('l\'anteprima è il tablet vero (demo) e si carica', ready);
    report.check('c\'è il link "Create a theme" nel menu del sito', await cdp.eval('!!document.querySelector("nav a[href=\\"themes.html\\"]")'));
    const j0 = await json(cdp);
    report.check('il JSON parte con nome vuoto, stile classico e i 10 colori', j0.style === 'classic' && Object.keys(j0.palette).length === 10 && j0.name === '');

    report.group('Sito: preset e colori');
    await hand.click('#tm-presets [data-preset="aurora"]');
    await waitFor(function () { return cdp.eval('document.getElementById("tm-name").value==="Aurora"'); }, 4000, 'preset');
    const j1 = await json(cdp);
    report.check('un preset riempie nome, stile, colori, font e sfumatura', j1.name === 'Aurora' && j1.style === 'neon' && j1.font.id === 'condensed' && j1.gradient && j1.gradient.angle === 'diagonal', JSON.stringify(j1).slice(0, 160));
    const grad = await waitFor(function () { return draw(cdp, 'return getComputedStyle(d.body).backgroundImage;'); }, 8000, 'sfumatura').then(function (v) { return /gradient/.test(v || ''); }, function () { return false; });
    report.check('l\'anteprima mostra subito la sfumatura e il font del preset', grad && /Roboto Condensed|sans-serif-condensed/.test(await draw(cdp, 'return getComputedStyle(d.body).fontFamily;')));
    await cdp.eval('(function(){var h=document.querySelector(\'[data-h="accent"]\');h.value="#ff00aa";h.dispatchEvent(new Event("input",{bubbles:true}));})()');
    const acc = await cssHas(cdp, /#ff00aa/i);
    report.check('cambiare un colore (esadecimale) lo cambia nell\'anteprima e nel JSON', acc && (await json(cdp)).palette.accent === '#ff00aa', 'css=' + acc + ' json=' + (await json(cdp)).palette.accent);
    await hand.click('#tm-mode [data-mode="light"]');
    await hand.click('#tm-presets [data-preset="style-material"]');
    await sleep(300);
    const jl = await json(cdp);
    report.check('i preset chiari mettono la palette chiara', jl.style === 'material' && jl.palette.bg !== '#111318' && parseInt(jl.palette.bg.slice(1, 3), 16) > 200, jl.palette.bg);
    await hand.click('#tm-mode [data-mode="dark"]');

    report.group('Sito: Mix colori');
    await hand.click('#tm-presets [data-preset="style-classic"]');
    await sleep(300);
    const base = (await json(cdp)).palette;
    await cdp.eval('(function(){var s=document.getElementById("tm-mix-with");s.value="dracula";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await cdp.eval('(function(){var s=document.getElementById("tm-mix-amount");s.value=50;s.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await sleep(300);
    const mixed = (await json(cdp)).palette;
    report.check('scegliere una palette e scorrere sfuma i colori verso di essa', mixed.accent !== base.accent && mixed.bg !== base.bg && await cdp.eval('document.getElementById("tm-mix-pct").textContent==="50%"&&!document.getElementById("tm-mix-keep").disabled'));
    await cdp.eval('(function(){var s=document.getElementById("tm-mix-amount");s.value=100;s.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await sleep(200);
    report.check('al 100% la palette diventa quella scelta (Dracula)', (await json(cdp)).palette.accent === '#bd93f9');
    await cdp.screenshot(path.join(OUT, 'temi-mix.png'));
    await hand.click('#tm-mix-undo');
    await sleep(200);
    report.check('"Undo the mix" rimette i colori di prima', (await json(cdp)).palette.accent === base.accent);
    await cdp.eval('(function(){var s=document.getElementById("tm-mix-amount");s.value=30;s.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await hand.click('#tm-mix-keep');
    const kept = (await json(cdp)).palette.accent;
    report.check('"Keep this mix" fissa il risultato e si può rimescolare da lì', kept !== base.accent && await cdp.eval('document.getElementById("tm-mix-amount").value==="0"'));

    report.group('Sito: sfumatura');
    await hand.click('#tm-grad-on');
    await sleep(300);
    report.check('attivare la sfumatura mostra i comandi e scrive il JSON', await cdp.eval('!document.getElementById("tm-grad").hidden') && !!(await json(cdp)).gradient);
    await cdp.eval('(function(){var s=document.getElementById("tm-grad-angle");s.value="right";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await hand.click('#tm-grad-picks button:nth-child(7)');
    await sleep(500);
    const gj = (await json(cdp)).gradient;
    report.check('direzione e colore (preso dalla palette) arrivano nel JSON', gj.angle === 'right' && /^#[0-9a-f]{6}$/.test(gj.to));
    const gp = await waitFor(function () { return draw(cdp, 'return getComputedStyle(d.body).backgroundImage;'); }, 6000, 'sfumatura anteprima').then(function (v) { return /gradient/.test(v) && /rgb/.test(v); }, function () { return false; });
    report.check('l\'anteprima disegna la sfumatura', gp);

    report.group('Sito: font');
    await cdp.eval('(function(){var s=document.getElementById("tm-font");s.value="serif";s.dispatchEvent(new Event("change",{bubbles:true}));})()');
    await sleep(500);
    report.check('un font di sistema va nel JSON, nell\'esempio e nell\'anteprima', (await json(cdp)).font.id === 'serif' && /serif/i.test(await cdp.eval('document.getElementById("tm-font-sample").style.fontFamily')) && /Droid Serif|serif/i.test(await draw(cdp, 'return getComputedStyle(d.body).fontFamily;')));
    await setFile(cdp, '#tm-font-file', path.join(FILES, 'doc.txt'));
    await sleep(300);
    report.check('un file che non è un font viene rifiutato', (await json(cdp)).font.id === 'serif' && /\.woff/i.test(await cdp.eval('document.getElementById("toast").textContent')));
    await setFile(cdp, '#tm-font-file', path.join(FILES, 'font.woff'));
    await waitFor(function () { return cdp.eval('document.getElementById("tm-font").value==="custom"'); }, 5000, 'font importato');
    const jf = await json(cdp);
    report.check('un font importato compare nell\'elenco e nel JSON come file allegato', jf.font.id === 'custom' && /^<attached/.test(jf.font.data) && await cdp.eval('!document.getElementById("tm-font-remove").hidden'), JSON.stringify(jf.font));
    const face = await cssHas(cdp, /@font-face \{ font-family: "VDTheme"; src: url\("data:font\/woff;base64,/);
    report.check('l\'anteprima usa il file con @font-face', face);

    report.group('Sito: sfondo');
    await setFile(cdp, '#tm-bg-file', path.join(FILES, 'big.png'));
    await waitFor(function () { return cdp.eval('!document.getElementById("tm-bg-thumb").hidden'); }, 15000, 'immagine');
    const jb = await json(cdp);
    report.check('un\'immagine grande viene ridotta e finisce nel JSON come file allegato', jb.background && /^<attached \d+ KB>$/.test(jb.background.data) && parseInt(/\d+/.exec(jb.background.data)[0], 10) < 400, JSON.stringify(jb.background));
    await cdp.eval('(function(){var s=document.getElementById("tm-bg-opacity");s.value=35;s.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await sleep(500);
    report.check('il cursore dell\'opacità scrive il valore', (await json(cdp)).background.opacity === 35 && await cdp.eval('document.getElementById("tm-bg-pct").textContent==="35%"'));
    await cdp.eval('(function(){var s=document.getElementById("tm-bg-panels");s.value=40;s.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await sleep(500);
    report.check('il cursore dei riquadri scrive "panels" e il CSS rende i riquadri trasparenti', (await json(cdp)).background.panels === 40 && await cssHas(cdp, /\.tile \{ background: rgba\(\d+, \d+, \d+, 0\.4\)/));
    await cdp.eval('document.querySelector("[data-bg-pick=aurora]").click();true');
    await sleep(700);
    report.check('uno sfondo incluso sostituisce l\'immagine e tiene opacità e riquadri', await cdp.eval('document.getElementById("tm-bg-gallery").children.length>=5&&!document.getElementById("tm-bg-thumb").hidden&&document.getElementById("tm-bg-panels").value==="40"&&document.getElementById("tm-bg-opacity").value==="35"'));
    await cdp.eval('document.getElementById("tm-bg-gallery").scrollIntoView({block:"center"});true');
    await sleep(500);
    await cdp.screenshot(path.join(OUT, 'tema-sfondo-incluso.png'));
    const bgcss = await cssHas(cdp, /body:before \{[^}]*url\("data:image\/jpeg;base64,[^}]*opacity: 0\.35/);
    report.check('l\'anteprima mostra lo sfondo con quell\'opacità', bgcss);
    await cdp.eval('window.scrollTo(0,0);true');
    await sleep(500);
    await cdp.screenshot(path.join(OUT, 'temi-editor.png'));

    report.group('Sito: JSON da compilare');
    await cdp.eval('document.getElementById("tm-json-box").open=true;true');
    const text = await cdp.eval('document.getElementById("tm-json").value');
    const edited = JSON.parse(text);
    edited.name = 'Compilato a mano';
    edited.palette.text = '#fafafa';
    await cdp.eval('(function(){var t=document.getElementById("tm-json");t.value=' + JSON.stringify(JSON.stringify(edited, null, 2)) + ';})()');
    await hand.click('#tm-json-apply');
    await sleep(400);
    report.check('modificare il JSON e premere Apply cambia il tema (nome, colori)', await cdp.eval('document.getElementById("tm-name").value==="Compilato a mano"') && (await json(cdp)).palette.text === '#fafafa');
    report.check('i file allegati restano (testo <attached…> mantenuto)', (await json(cdp)).background && (await json(cdp)).font.id === 'custom' && await cdp.eval(model + '.t.background.data.indexOf("data:image/jpeg")===0&&' + model + '.t.font.data.indexOf("data:font/woff")===0'));
    await cdp.eval('(function(){document.getElementById("tm-json").value="{ non json";})()');
    await hand.click('#tm-json-apply');
    report.check('un JSON sbagliato dà un messaggio e non rompe nulla', /Not valid JSON/.test(await cdp.eval('document.getElementById("tm-json-msg").textContent')) && await cdp.eval('document.getElementById("tm-name").value==="Compilato a mano"'));
    await cdp.eval('(function(){var t=JSON.parse(document.getElementById("tm-json").value||"{}");})()').catch(function () { });
    await cdp.eval('(function(){document.getElementById("tm-json").value=' + JSON.stringify(JSON.stringify({ name: 'X', style: 'boh', palette: {} })) + ';})()');
    await hand.click('#tm-json-apply');
    report.check('uno stile o una palette non validi sono spiegati', /style/.test(await cdp.eval('document.getElementById("tm-json-msg").textContent')));
    await cdp.eval(model + '.emit("structure");true');
    await sleep(300);

    report.group('Sito: aggiungere alla propria dock');
    await cdp.eval('(function(){var a=document.getElementById("tm-author");a.value="Tester";a.dispatchEvent(new Event("input",{bubbles:true}));})()');
    await cdp.eval('window.__echo=null;true');
    await hand.click('#tm-add');
    const echo = await waitFor(function () { return cdp.eval('window.__echo'); }, 15000, 'consegna').catch(function () { return null; });
    report.check('"Add to my deck" apre il pannello e gli consegna il tema intero (anche i file)', !!echo && echo.theme.name === 'Compilato a mano' && echo.theme.style && echo.theme.font.data.indexOf('data:font/woff') === 0 && echo.theme.background.data.indexOf('data:image/jpeg') === 0 && echo.theme.gradient, echo ? JSON.stringify(Object.keys(echo.theme)) : 'niente');
    await cdp.eval('window.__echo=null;(function(){document.getElementById("tm-name").value="";document.getElementById("tm-name").dispatchEvent(new Event("input",{bubbles:true}));})()');
    await hand.click('#tm-add');
    report.check('senza nome non parte e lo dice', /name/i.test(await cdp.eval('document.getElementById("toast").textContent')) && !(await cdp.eval('window.__echo')));
    await hand.fill('#tm-name', 'Compilato a mano');

    report.group('Sito: bozza e schermi piccoli');
    await sleep(500);
    await cdp.send('Page.reload');
    await waitFor(function () { return cdp.eval('document.querySelectorAll("#tm-colors .tm-colorrow").length===10'); }, 20000, 'ricarica');
    await sleep(500);
    report.check('la bozza resta dopo aver ricaricato (nome, font, sfondo)', await cdp.eval('document.getElementById("tm-name").value==="Compilato a mano"&&document.getElementById("tm-font").value==="custom"&&!document.getElementById("tm-bg-thumb").hidden'));
    for (const z of [['tablet', 1024, 600, 1, false], ['phone-land', 844, 390, 2, true], ['phone-port', 390, 844, 2, true]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: z[1], height: z[2], deviceScaleFactor: z[3], mobile: z[4] });
      await cdp.send('Page.reload');
      await waitFor(function () { return cdp.eval('document.querySelectorAll("#tm-colors .tm-colorrow").length===10'); }, 20000, 'schermo ' + z[0]);
      await sleep(600);
      report.check('nessuno scorrimento orizzontale sul ' + z[0], await cdp.eval('document.documentElement.scrollWidth<=window.innerWidth+1'), await cdp.eval('document.documentElement.scrollWidth+" > "+window.innerWidth'));
      report.check('l\'anteprima entra nello schermo (' + z[0] + ')', await cdp.eval('(function(){var b=document.getElementById("tm-frame-box").getBoundingClientRect();return b.width>150&&b.right<=window.innerWidth+1;})()'));
      await cdp.screenshot(path.join(OUT, 'temi-editor-' + z[0] + '.png'));
    }
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1400, height: 1000, deviceScaleFactor: 1, mobile: false });
    const errors = await cdp.eval('window.__errors||[]');
    report.check('nessun errore JavaScript', !errors.length, errors.join(' | '));
  } catch (e) {
    report.check('prova completata', false, e.message);
  } finally {
    await s.stop();
    site.close();
    [SITE, FILES].forEach(function (d) { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { return; } });
  }
  console.log('Screenshot in ' + OUT);
  report.end();
}

main();
