'use strict';
const { Bus } = require('./bus');
const { Menu, SEPARATOR } = require('./menu');
const { StatusNotifierItem } = require('./item');
const { DockController } = require('./dock');
const { Desktop } = require('./desktop');

const SINGLE_INSTANCE_NAME = 'org.vibedeck.Tray';
const DO_NOT_QUEUE = 4;
const PRIMARY_OWNER = 1;
const ALREADY_OWNER = 4;

class TrayApp {
  constructor(options) {
    this.root = options.root;
    this.dock = options.dock;
    this.desktop = options.desktop;
    this.bus = options.bus;
    this.exit = options.exit || function (code) { process.exit(code); };
    this.announced = false;
    const self = this;
    this.menu = new Menu([
      { key: 'status', label: 'Vibe Deck', enabled: false },
      SEPARATOR,
      { key: 'panel', label: 'Pannello di controllo', onClick: function () { self.desktop.open(self.dock.panelUrl()); } },
      { key: 'open', label: 'Apri la dock su questo PC', onClick: function () { self.desktop.open(self.dock.dockUrl()); } },
      { key: 'info', label: 'Indirizzo e codice per il tablet...', onClick: function () { self.showInfo(); } },
      { key: 'log', label: 'Apri il log', onClick: function () { self.desktop.open(self.dock.logFile()); } },
      { key: 'folder', label: 'Apri la cartella della dock', onClick: function () { self.desktop.open(self.root); } },
      SEPARATOR,
      { key: 'restart', label: 'Riavvia', onClick: function () { self.dock.restart(); } },
      { key: 'quit', label: 'Chiudi Vibe Deck', onClick: function () { self.quit(); } }
    ]);
    this.item = new StatusNotifierItem(this.bus, this.menu, { id: 'vibe-deck', title: 'Vibe Deck' });
    this.item.on('activate', function () { self.desktop.open(self.dock.panelUrl()); });
    this.item.on('problem', function (e) { process.stderr.write('Tray: ' + e.message + '\n'); });
    this.dock.on('state', function (s) { self.paint(s); });
    this.dock.on('busy', function () { self.paintBusy(); });
  }

  static async launch(options) {
    const bus = options.bus || await Bus.connect(options.address);
    const primary = await bus.requestName(SINGLE_INSTANCE_NAME, DO_NOT_QUEUE);
    const dock = options.dock || new DockController({ root: options.root });
    const desktop = options.desktop || new Desktop();
    if (primary !== PRIMARY_OWNER && primary !== ALREADY_OWNER) {
      desktop.open(dock.panelUrl());
      bus.close();
      return null;
    }
    if (!(await StatusNotifierItem.hasWatcher(bus))) {
      bus.close();
      const e = new Error('Nessuna area di notifica disponibile (StatusNotifierWatcher): su GNOME serve l\'estensione AppIndicator.');
      e.code = 'NO_WATCHER';
      throw e;
    }
    const app = new TrayApp({ root: options.root, dock: dock, desktop: desktop, bus: bus, exit: options.exit });
    await app.item.register();
    app.paint(dock.state);
    dock.watch();
    if (options.startDock !== false) dock.start();
    return app;
  }

  paintBusy() {
    this.menu.update('status', { label: 'Vibe Deck - avvio in corso' });
  }

  paint(state) {
    if (state.running) {
      const where = state.url ? ' su ' + state.url : '';
      this.menu.update('status', { label: 'Vibe Deck - attiva' + where });
      this.item.set('on', 'Vibe Deck - attiva' + where);
      if (!this.announced) {
        this.announced = true;
        this.desktop.notify('Vibe Deck attiva', (state.url ? 'Sul tablet: ' + state.url + '\n' : '') + 'Clic sull\'icona: pannello di controllo.');
      }
    } else {
      this.announced = false;
      this.menu.update('status', { label: 'Vibe Deck - ferma' });
      this.item.set('off', 'Vibe Deck - ferma');
    }
  }

  showInfo() {
    const text = this.dock.tabletInfo();
    const copied = this.desktop.copy(text);
    this.desktop.message(text + (copied ? '\n\n(copiato negli appunti)' : ''));
  }

  async quit() {
    this.dock.unwatch();
    try { await this.dock.stop(); } catch (e) { }
    this.bus.close();
    this.exit(0);
  }
}

module.exports = { TrayApp, SINGLE_INSTANCE_NAME };
