'use strict';
const path = require('path');
const { TrayApp } = require('./tray/app');

const ROOT = path.join(__dirname, '..', '..');
const EXIT_NO_TRAY = 4;

TrayApp.launch({ root: ROOT }).then(function (app) {
  if (!app) process.exit(0);
}, function (e) {
  process.stderr.write('Tray: ' + e.message + '\n');
  process.exit(e.code === 'NO_WATCHER' ? EXIT_NO_TRAY : 1);
});
