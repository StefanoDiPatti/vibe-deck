'use strict';
const { EventEmitter } = require('events');
const { Variant } = require('./wire');

const SEPARATOR = { separator: true };

class MenuItem {
  constructor(id, spec) {
    this.id = id;
    this.key = spec.key || '';
    this.label = spec.label || '';
    this.separator = !!spec.separator;
    this.enabled = spec.enabled !== false;
    this.onClick = spec.onClick || null;
  }
  properties(names) {
    const all = this.separator
      ? { type: new Variant('s', 'separator') }
      : { label: new Variant('s', this.label), enabled: new Variant('b', this.enabled), visible: new Variant('b', true) };
    if (!names || !names.length) return all;
    const out = {};
    names.forEach(function (n) { if (all[n]) out[n] = all[n]; });
    return out;
  }
}

class Menu extends EventEmitter {
  constructor(specs) {
    super();
    this.revision = 1;
    this.items = specs.map(function (spec, i) { return new MenuItem(i + 1, spec); });
  }
  byId(id) {
    return this.items.filter(function (i) { return i.id === id; })[0] || null;
  }
  byKey(key) {
    return this.items.filter(function (i) { return i.key === key; })[0] || null;
  }
  update(key, changes) {
    const item = this.byKey(key);
    if (!item) return;
    let changed = false;
    ['label', 'enabled'].forEach(function (field) {
      if (changes[field] !== undefined && changes[field] !== item[field]) { item[field] = changes[field]; changed = true; }
    });
    if (!changed) return;
    this.revision += 1;
    this.emit('changed', this.revision);
  }
  click(id) {
    const item = this.byId(id);
    if (item && item.enabled && item.onClick) item.onClick();
  }
  layout(parent, depth, names) {
    if (parent !== 0) {
      const item = this.byId(parent);
      return [item ? item.id : parent, item ? item.properties(names) : {}, []];
    }
    const children = depth === 0 ? [] : this.items.map(function (item) {
      return new Variant('(ia{sv}av)', [item.id, item.properties(names), []]);
    });
    return [0, { 'children-display': new Variant('s', 'submenu') }, children];
  }
}

function dbusMenuDefinition(menu) {
  return {
    name: 'com.canonical.dbusmenu',
    properties: {
      Version: { sig: 'u', get: function () { return 3; } },
      TextDirection: { sig: 's', get: function () { return 'ltr'; } },
      Status: { sig: 's', get: function () { return 'normal'; } },
      IconThemePath: { sig: 'as', get: function () { return []; } }
    },
    methods: {
      GetLayout: {
        in: 'iias',
        out: 'u(ia{sv}av)',
        call: function (parent, depth, names) { return [menu.revision, menu.layout(parent, depth, names)]; }
      },
      GetGroupProperties: {
        in: 'aias',
        out: 'a(ia{sv})',
        call: function (ids, names) {
          const wanted = ids.length ? ids : menu.items.map(function (i) { return i.id; });
          const list = wanted.map(menu.byId, menu).filter(Boolean).map(function (i) { return [i.id, i.properties(names)]; });
          return [list];
        }
      },
      GetProperty: {
        in: 'is',
        out: 'v',
        call: function (id, name) {
          const item = menu.byId(id);
          const props = item ? item.properties() : {};
          return [props[name] || new Variant('s', '')];
        }
      },
      Event: {
        in: 'isvu',
        out: '',
        call: function (id, eventId) {
          if (eventId === 'clicked') menu.click(id);
          return [];
        }
      },
      EventGroup: {
        in: 'a(isvu)',
        out: 'ai',
        call: function (events) {
          events.forEach(function (e) { if (e[1] === 'clicked') menu.click(e[0]); });
          return [[]];
        }
      },
      AboutToShow: { in: 'i', out: 'b', call: function () { return [false]; } },
      AboutToShowGroup: { in: 'ai', out: 'aiai', call: function () { return [[], []]; } }
    },
    signals: {
      LayoutUpdated: { sig: 'ui' },
      ItemsPropertiesUpdated: { sig: 'a(ia{sv})a(ias)' },
      ItemActivationRequested: { sig: 'iu' }
    }
  };
}

module.exports = { Menu, MenuItem, SEPARATOR, dbusMenuDefinition };
