'use strict';
const { EventEmitter } = require('events');
const art = require('../../icon-art');
const { dbusMenuDefinition } = require('./menu');

const ITEM_PATH = '/StatusNotifierItem';
const MENU_PATH = '/MenuBar';
const WATCHER = { destination: 'org.kde.StatusNotifierWatcher', path: '/StatusNotifierWatcher', iface: 'org.kde.StatusNotifierWatcher' };
const SIZES = [22, 32, 48];

class IconSet {
  constructor() {
    this.cache = {};
  }
  pixmaps(state) {
    if (!this.cache[state]) {
      const colors = state === 'on' ? undefined : [art.GRAY, art.GRAY, art.GRAY, art.GRAY];
      this.cache[state] = SIZES.map(function (size) { return [size, size, art.argb(size, { background: false, colors: colors })]; });
    }
    return this.cache[state];
  }
}

class StatusNotifierItem extends EventEmitter {
  constructor(bus, menu, options) {
    super();
    this.bus = bus;
    this.menu = menu;
    this.id = options.id;
    this.title = options.title;
    this.state = 'off';
    this.tooltip = options.title;
    this.icons = new IconSet();
    this.service = '';
    const self = this;
    bus.export(ITEM_PATH, this.definition());
    bus.export(MENU_PATH, dbusMenuDefinition(menu));
    menu.on('changed', function (revision) { bus.emitSignal(MENU_PATH, 'com.canonical.dbusmenu', 'LayoutUpdated', 'ui', [revision, 0]); });
    bus.on('signal', function (m) { self.watchWatcher(m); });
  }

  definition() {
    const self = this;
    return {
      name: 'org.kde.StatusNotifierItem',
      properties: {
        Category: { sig: 's', get: function () { return 'ApplicationStatus'; } },
        Id: { sig: 's', get: function () { return self.id; } },
        Title: { sig: 's', get: function () { return self.title; } },
        Status: { sig: 's', get: function () { return 'Active'; } },
        WindowId: { sig: 'u', get: function () { return 0; } },
        IconName: { sig: 's', get: function () { return ''; } },
        IconPixmap: { sig: 'a(iiay)', get: function () { return self.icons.pixmaps(self.state); } },
        OverlayIconName: { sig: 's', get: function () { return ''; } },
        OverlayIconPixmap: { sig: 'a(iiay)', get: function () { return []; } },
        AttentionIconName: { sig: 's', get: function () { return ''; } },
        AttentionIconPixmap: { sig: 'a(iiay)', get: function () { return []; } },
        AttentionMovieName: { sig: 's', get: function () { return ''; } },
        ToolTip: { sig: '(sa(iiay)ss)', get: function () { return ['', [], self.title, self.tooltip]; } },
        ItemIsMenu: { sig: 'b', get: function () { return false; } },
        Menu: { sig: 'o', get: function () { return MENU_PATH; } }
      },
      methods: {
        Activate: { in: 'ii', out: '', call: function () { self.emit('activate'); return []; } },
        SecondaryActivate: { in: 'ii', out: '', call: function () { self.emit('activate'); return []; } },
        ContextMenu: { in: 'ii', out: '', call: function () { return []; } },
        Scroll: { in: 'is', out: '', call: function () { return []; } }
      },
      signals: {
        NewTitle: { sig: '' },
        NewIcon: { sig: '' },
        NewToolTip: { sig: '' },
        NewStatus: { sig: 's' }
      }
    };
  }

  set(state, tooltip) {
    const iconChanged = state !== this.state;
    const tipChanged = tooltip !== this.tooltip;
    this.state = state;
    this.tooltip = tooltip;
    if (iconChanged) this.bus.emitSignal(ITEM_PATH, 'org.kde.StatusNotifierItem', 'NewIcon', '', []);
    if (tipChanged) this.bus.emitSignal(ITEM_PATH, 'org.kde.StatusNotifierItem', 'NewToolTip', '', []);
  }

  async register() {
    this.service = 'org.kde.StatusNotifierItem-' + process.pid + '-1';
    await this.bus.requestName(this.service, 0);
    await this.bus.addMatch("type='signal',sender='org.freedesktop.DBus',interface='org.freedesktop.DBus',member='NameOwnerChanged',arg0='" + WATCHER.destination + "'");
    await this.announce();
  }

  announce() {
    return this.bus.call({ destination: WATCHER.destination, path: WATCHER.path, iface: WATCHER.iface, member: 'RegisterStatusNotifierItem', sig: 's', values: [this.service] });
  }

  watchWatcher(m) {
    if (m.member !== 'NameOwnerChanged' || m.body[0] !== WATCHER.destination || !m.body[2]) return;
    const self = this;
    this.announce().catch(function (e) { self.emit('problem', e); });
  }

  static async hasWatcher(bus) {
    try {
      const body = await bus.call({ destination: 'org.freedesktop.DBus', path: '/org/freedesktop/DBus', iface: 'org.freedesktop.DBus', member: 'NameHasOwner', sig: 's', values: [WATCHER.destination] });
      return !!body[0];
    } catch (e) {
      return false;
    }
  }
}

module.exports = { StatusNotifierItem, ITEM_PATH, MENU_PATH };
