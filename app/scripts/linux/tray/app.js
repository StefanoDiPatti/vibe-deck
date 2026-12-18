'use strict';
const { Bus } = require('./bus');
const { Menu, SEPARATOR } = require('./menu');
const { StatusNotifierItem } = require('./item');
const { DockController } = require('./dock');
const { Desktop } = require('./desktop');
const { tr } = require('../../../server/locale');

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
      { key: 'panel', label: tr('Pannello di controllo', 'Control panel'), onClick: function () { self.desktop.open(self.dock.panelUrl()); } },
      { key: 'open', label: tr('Apri la dock su questo PC', 'Open the deck on this PC'), onClick: function () { self.desktop.open(self.dock.dockUrl()); } },
      { key: 'info', label: tr('Indirizzo e codice per il tablet...', 'Address and code for the tablet...'), onClick: function () { self.showInfo(); } },
      { key: 'log', label: tr('Apri il log', 'Open the log'), onClick: function () { self.desktop.open(self.dock.logFile()); } },
      { key: 'folder', label: tr('Apri la cartella della dock', 'Open the deck folder'), onClick: function () { self.desktop.open(self.dock.home || self.root); } },
      SEPARATOR,
      { key: 'restart', label: tr('Riavvia', 'Restart'), onClick: function () { self.dock.restart(); } },
      { key: 'quit', label: tr('Chiudi Vibe Deck', 'Quit Vibe Deck'), onClick: function () { self.quit(); } }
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
    this.menu.update('status', { label: tr('Vibe Deck - avvio in corso', 'Vibe Deck - starting') });
  }

  paint(state) {
    if (state.running) {
      const where = state.url ? tr(' su ', ' at ') + state.url : '';
      this.menu.update('status', { label: tr('Vibe Deck - attiva', 'Vibe Deck - running') + where });
      this.item.set('on', tr('Vibe Deck - attiva', 'Vibe Deck - running') + where);
      if (!this.announced) {
        this.announced = true;
        this.desktop.notify(tr('Vibe Deck attiva', 'Vibe Deck is running'), (state.url ? tr('Sul tablet: ', 'On the tablet: ') + state.url + '\n' : '') + tr('Clic sull\'icona: pannello di controllo.', 'Click the icon: control panel.'));
      }
    } else {
      this.announced = false;
      this.menu.update('status', { label: tr('Vibe Deck - ferma', 'Vibe Deck - stopped') });
      this.item.set('off', tr('Vibe Deck - ferma', 'Vibe Deck - stopped'));
    }
  }

  showInfo() {
    const text = this.dock.tabletInfo();
    const copied = this.desktop.copy(text);
    this.desktop.message(text + (copied ? tr('\n\n(copiato negli appunti)', '\n\n(copied to the clipboard)') : ''));
  }

  async quit() {
    this.dock.unwatch();
    try { await this.dock.stop(); } catch (e) { }
    this.bus.close();
    this.exit(0);
  }
}

module.exports = { TrayApp, SINGLE_INSTANCE_NAME };
