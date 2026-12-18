const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const INSTALL_FILE = 'install.json';

function readInstall(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, INSTALL_FILE), 'utf8')); } catch (e) { return null; }
}

function userHome(platform, env, home) {
  if (platform === 'win32') return path.join(env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Vibe Deck');
  return path.join(env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'vibe-deck');
}

function homeFor(root, env, platform, home) {
  if (env.DOCK_HOME) return env.DOCK_HOME;
  return readInstall(root) ? userHome(platform, env, home) : root;
}

const INSTALLED = !!readInstall(ROOT);
const HOME_DIR = homeFor(ROOT, process.env, process.platform, os.homedir());

module.exports = {
  ROOT: ROOT,
  HOME_DIR: HOME_DIR,
  INSTALLED: INSTALLED,
  CONFIG_DIR: process.env.DOCK_CONFIG_DIR || path.join(HOME_DIR, 'config'),
  DEFAULTS_DIR: path.join(ROOT, 'config', 'defaults'),
  DATA_DIR: process.env.DOCK_DATA_DIR || path.join(HOME_DIR, 'data'),
  PLUGINS_DIR: path.join(HOME_DIR, 'plugins'),
  PUBLIC_DIR: path.join(ROOT, 'public'),
  CONTROL_DIR: path.join(ROOT, 'control'),
  ENV_FILE: path.join(HOME_DIR, '.env'),
  ENV_EXAMPLE: path.join(ROOT, '.env.example'),
  homeFor: homeFor
};
