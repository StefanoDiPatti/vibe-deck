# Instructions for AI assistants (and developers) working on Vibe Deck

This file tells an AI assistant (Claude, Copilot, Cursor, Codex…) how to add features to Vibe Deck without
breaking anything. The guide for people is in the [README](README.md), section *Developer guide*.

## In short

- **What it is**: an old Android tablet (even 4.x, with its own browser) used as a Stream Deck for the PC. A Node.js
  server runs on the PC (Windows or Linux); the tablet opens a web page. It works on a phone too.
- **Language**: documentation, commits, pull requests and issues are in **English**. Tablet UI text is written in
  Italian in the code and translated to English at runtime through `app/public/js/lang-en.js`. Answer the user in their language.
- **Zero comments**: no comments in any file of the repository (see rule 1).
- **First of all** read `README.md` (developer guide) and `app/README.md` (full reference).
- **Commands** (in `app/`): `npm install`, `npm test`, `npm run demo` (fake data on :8790), `npm run themes`,
  `npm run new:page -- <id>`, `npm run new:widget -- <name>`, `npm run screenshots`.

## Where things live

| Path in `app/` | What it is |
|---|---|
| `server/index.js` | Express API and startup |
| `server/config.js` | JSON loading, hot reload, defaults + user files + plugins |
| `server/actions/` | action engine (`HANDLERS`): launch, hotkey, key, text, media, command, macro... |
| `server/plugins.js` | plugin loader |
| `server/home.js` | HOME configurable from the panel: widget catalog, positions, checks |
| `server/check.js` | configuration check (errors shown in the panel and in the log) |
| `server/platform/` | `windows.js` (+ PowerShell helper), `linux.js`: everything that depends on the OS |
| `server/services/` | one file per feature (media, discord, mail, github, screens, mixer, claude...) |
| `public/js/` | ES5 tablet client: `core.js` (`D`), `i18n.js` + `lang-en.js`, `icons.js`, `widgets.js`, `app.js` |
| `public/css/dock.css` | tablet style; `public/css/themes/*.css` are GENERATED |
| `../packaging/` | installers: `node packaging/build.js linux\|windows` (bundled Node.js in `node.json`), `smoke.*` install, update and uninstall them in CI. `install.json` in the program folder = installed copy: user files live in `paths.HOME_DIR`, never in `paths.ROOT` |
| `control/` | PC control panel (modern browser, only from 127.0.0.1) |
| `config/defaults/` | default configuration (in git): `pages/`, `apps/`, `commands/`, `dock.json`... |
| `official-plugins/<id>/` | official plugins (in git), each with `plugin.json`: features outside the base (HOME, MUSIC, APPS) move here |
| `plugins/<name>/` | local plugins (and later market plugins): actions, routes, pages, widgets, icons, translations |
| `schema/` | JSON schemas for the editor |
| `tests/` | `node --test` |

`config/` (except `defaults`) and `data/` are personal: never in git, never in commits.

## Rules not to break

1. **Zero comments**: no comments in code, styles, scripts, templates or configuration files (`//`, `/* */`, `#`,
   `<# #>`, `<!-- -->`, `rem`, `'`). Use clear names and small functions; explanations go in the README, in this
   file or in the pull request. Generated files and scaffolding templates must not produce comments either.
   `tests/no-comments.test.js` fails on any comment in a tracked file.
2. **Tablet client in ES5** (`app/public/js`, plugin scripts in `public/`): `var` and `function`, no
   `let/const`, arrow functions, template strings, classes, `Promise`, `fetch`, `classList`, `Object.assign`, `Array.find`,
   `.includes`, `.bind`. Use `D.api`, `D.el`, `D.addClass`... `tests/client-es5.test.js` checks it.
3. **Tablet CSS without flexbox, grid, `gap`, CSS variables, `calc()`**: absolute positions, floats, inline-block.
4. **Generated themes**: after every change to `public/css/dock.css` run `npm run themes` (a test checks it).
   Theme-specific style goes in `scripts/themes/<theme>.js`.
5. **Tablet text in Italian + English translation**: every new text visible on the tablet is written in Italian
   and added to `public/js/lang-en.js` (`'Testo': 'Text'`, case-insensitive; for text with numbers or names
   a rule in `I18n.rules`). User text (tracks, names, messages, email) goes in an element with
   `class="notr"`, so it is never translated. `tests/i18n.test.js` lists untranslated text.
6. **Security**: the tablet never sends free commands. It sends `{ page, tile }` and the server looks the action up in the
   configuration; system commands are only those listed in `commands` (no free shell). The panel
   (`/api/control/*`) only answers from 127.0.0.1. Never bypass these rules and never weaken `auth.js`.
7. **Windows and Linux**: everything that depends on the OS goes in `server/platform/windows.js` *and* `linux.js`. Apps and
   commands have `"windows"` and `"linux"` variants (lists of alternatives too). A Windows-only feature must
   degrade with a clear message on Linux.
8. **New features are plugins**: anything outside the base (HOME, MUSIC, APPS) goes in an official plugin
   (`official-plugins/<id>/` with `plugin.json`, see `schema/plugin.schema.json`), never in `config/defaults/`.
   One plugin = one feature (e.g. `blender`); a **pack** (`"type": "pack"`, e.g. `creative`) only lists plugins in
   `includes` and contains nothing but its `plugin.json`. **Every plugin must install and work on its own**: it
   only uses the core and its own files (apps, commands, widgets, actions, pages), never another plugin. Packs are
   only ready-made suggestions, and a plugin is in at most one pack. `tests/plugin-standalone.test.js` checks it.
   Server code of a plugin lives in its `index.js` and `lib/`; official plugins may require core modules
   (`../../server/...`), plugins for the market only use `ctx`. Tablet scripts and styles go in `public/`: the
   themes recolor plugin CSS by themselves. The project is moving every existing page there in the
   `refactor/plugins` branch, to prepare the market.
9. **Default files**: before changing a JSON file in `config/defaults/` that is not a page, add the fingerprint
   of the previous version to `config/defaults/history.json`. Better still: add a new file in the
   `config/defaults/pages|apps|commands/` folders, which does not need it.
10. **PowerShell files** in UTF-8 with BOM. In the helper (`PsHelper.call`) never an argument named `id`.
11. **Tests**: `npm test` in `app/` must pass entirely before every commit. Tests touching data, Discord or
    the Windows helper use `DOCK_DATA_DIR` / `DOCK_CONFIG_DIR` / `DOCK_PLUGINS_DIR` (temporary folders).
    In an environment without Windows the PowerShell helper tests may be skipped: tell the user.
12. **No personal data** in the repository, screenshots or tests: use `npm run demo` (everything fake).
13. **Plugin rules (compatibility and security), enforced by `server/plugin-policy.js`**: every plugin is inspected when the
    deck scans it, and `tests/plugin-policy.test.js` fails if an official plugin breaks one. A plugin that breaks a *security*
    rule is **not loaded** (it shows as blocked in the panel); *compatibility* problems are reported as warnings and fail the tests
    for official plugins.
    - Security: no `eval`, `Function()`, `vm` or string timers; `child_process` only with `"permissions": { "exec": true }`;
      the network (`fetch`, `http(s)`, `net`, `tls`, `dgram`, `dns`) only with `"permissions": { "network": true }` or the hosts in
      `permissions.http`; never the access code, the encryption key, the webhook key or the private files of the deck; files are
      written only under `ctx.dataDir`; plugins that are not official use only `ctx` (no `require('../../server/…')`); nothing
      is loaded from another site (scripts, styles, fonts, images, requests) on the tablet or in the panel; at most 200 files of
      512 KB.
    - Compatibility: tablet scripts (`public/*.js`) are ES5 and tablet CSS (`public/*.css`) has no flexbox, grid, `gap`,
      variables or `calc()` (rule 2 and 3 apply to plugins too); the plugin declares the `platforms` where it works and the
      `engine` it needs; Windows-only code degrades with a clear message on Linux.
    - These checks are static: they stop mistakes and careless code, not a determined attacker. A plugin with code runs with the
      same access as the deck, so install only code you trust. The market accepts JSON widgets only.
14. **One descriptor, one error model, one check command for plugins**: `server/plugin-descriptor.js` builds a declarative
    `PluginDescriptor` (what a plugin provides and which permissions it asks for) and `ModuleShape` validates what `index.js`
    exports (`description`, `actions`, `routes`, `publicRoutes`, `control`, `sources`, `hooks`; unknown or mistyped exports are
    reported). Every problem, wherever it comes from (manifest, policy, pack, shape, load, routes, control, install), is a
    `PluginIssue` from `server/plugin-issues.js` (`plugin`, `stage`, `rule`, `level`, `blocking`, `file`, `message`), created by
    `IssueFactory` and collected in an `IssueList`; never invent a new error shape. `PluginInspector` runs all the checks on a
    folder and is used by the loader, the installer (`server/plugin-installer.js`) and the command
    `npm run plugin:check -- <folder> [--load] [--json] [--official]`. New plugin features that can fail must report through
    `IssueFactory`, and new exports of `index.js` must be added to `MODULE_SHAPE` in the descriptor.

## Adding a widget

A shorter, task-oriented recipe for an AI assistant (decision table, minimal examples, checklist) is in [`docs/PLUGINS-FOR-AI.md`](docs/PLUGINS-FOR-AI.md): give that file to the assistant together with the idea.

### First choice: a JSON widget

If a shape (`value`, `bars`, `status`, `text`, `buttons`, `voice`, `list`, `slider`, `canvas`) and a source (`pc`, `static`, `http`,
`file`, `command`, or a connector `<plugin>.<name>` of the same plugin) are enough, write only
`<plugin>/widgets/<name>.json` (see "JSON widgets" in the README and `app/schema/widget.schema.json`; examples in
`app/official-plugins/pcinfo/`). No JS, no server code: it is checked by `tests/shapes.test.js` and by the configuration
check. Translations go in `<plugin>/lang/en.json`.

Code map: `server/shapes/` (Registry of shapes, sources and filters; `Shape` base class with a template method per shape;
`SourceCache`; `index.js` is the facade used by routes, HOME catalog and checks) and `public/js/shapes.js` (renderer
registry + a controller per tile). A new shape = a `Shape` subclass on the server + a renderer on the tablet.
A new built-in source = a `Source` subclass in `server/shapes/sources.js`; a plugin connector = `module.exports.sources`
(wrapped by `PluginSourceAdapter`). Sources that reach outside the PC must declare permissions in `plugin.json`.
Everything new must be **described** for the editor: a shape in `SHAPE_INFO` (`server/shapes/shapes.js`), a filter in
`FILTER_INFO` (`template.js`), a built-in action in `server/actions/descriptors.js`, a source through its `info`, a plugin
action as `{ label, description, params, run }`. `tests/catalog.test.js` fails when something is not described.
The catalog is built by `CatalogBuilder` (`server/shapes/catalog.js`); `fields.js` (`FieldWalker`) turns sampled data into fields.
The widget editor lives on the site: `site/create.js` (`EditorState` observer, `Controls` factory per param type,
`ActionEditor`, `Preview` through `preview/index.html` = `public/shape-preview.html` with the tablet renderers, `Finish`).
It has no server: `app/scripts/build-site.js` writes the catalog to `data/catalog.json` and bundles the pure modules
`server/shapes/{registry,template,shapes,fields}.js` into `js/shapes-core.js` (keep them free of `fs`, `process` and other
Node-only code), so the preview is computed in the browser with the dock's own code. "Add to my deck" opens
`/control#widget=<base64url {id, def}>`; the panel (`control/installed.js`, `Dialog`) asks for confirmation and saves through
`WidgetStore` (`server/shapes/store.js`, `plugins/miei`). Try UI changes with `npm run e2e` (touch on tablet and phone, the
site editor and the site market with the panel confirmations): it starts the demo and a headless Edge/Chrome/Brave
(`BROWSER=path`) and saves screenshots.

Plugins can expose read-only public routes with `module.exports.publicRoutes(router, ctx)`, mounted at
`/plugins-public/<name>/` (GET and HEAD only, no access code): use them only for public assets such as images that an
`<img>` must load (example: `official-plugins/lol`). Everything with data or actions stays in `routes` under `/api`.

Market: `server/market.js` (`Market`, `PackageChecker`, `Installed` in `data/market.json`; index `packs` group market
plugins and install together through `installAny`); the list is only on the site (`site/market.js`), the panel only confirms
links `/control#install=<id>` (market plugin or pack) and `/control#pack=<id>` (official pack or plugin, switched on through
`plugins.setSwitch`, saved in `config/plugins.json`), and shows the **Installati** card (`GET /api/control/installed`).
registry in the separate repo `vibe-deck-plugins` (`scripts/build.js --dock ../vibe-deck/app` validates every widget with
this repo's validator and writes `index.json` + `packages/*.vdp.json`). The site is `site/` (built by
`app/scripts/build-site.js`, deployed by `.github/workflows/pages.yml`). `npm run e2e:market` expects `vibe-deck-plugins`
next to `vibe-deck` (or `E2E_REGISTRY=folder`).

### When you need code: a plugin

```bash
cd app
npm run new:widget -- weather
```

It creates a working `app/plugins/weather/` (widget, action, routes, icon, page, HOME catalog entry).
Edit the generated files:

- **`public/weather.js`** (tablet, ES5):

  ```js
  (function () {
    'use strict';
    Icons.register('sun', 'M12 7c-2.76 0-5 2.24-5 5s2.24 5 5 5 5-2.24 5-5-2.24-5-5-5z');
    I18n.add({ 'Temperatura': 'Temperature' });
    Widgets.register('weather', function (root, tile, app) {
      var H = Widgets.helpers;
      H.header(root, tile.title || 'METEO');
      var t = H.el('div', 'pl-weather', '…');
      root.appendChild(t);
      function load() {
        D.api.get('/api/plugins/weather/today', function (err, d) { D.setText(t, err ? err.message : d.degrees + '°'); });
      }
      load();
      var timer = D.every(60000, 300000, load);
      return {
        update: function (state) {},
        resize: function (w, h) {},
        destroy: function () { D.stop(timer); }
      };
    });
  })();
  ```

  - `Icons.register` takes an SVG path in a 24×24 box; `I18n.add` holds the plugin's translations.
  - `Widgets.helpers` offers `el`, `header`, `smallBtn`, `setHtml`, `level`.
  - `D.every(active, idle, fn)` refreshes often while the tablet is used and rarely when idle (battery).
  - `update(state)` receives the PC status (`/api/state`) every few seconds; `resize(w, h)` the box size in pixels,
    to adapt text and parts; `destroy()` stops timers and requests.

- **`public/weather.css`**: style (no flexbox), classes with a plugin prefix.
- **`index.js`** (server): `"<plugin>.<action>"` actions and routes under `/api/plugins/<plugin>/` (with the access code).
  `ctx` offers `log`, `config`, `platform`, `paths`, `execute(action)`, `route(fn)`, `ensureDataDir()`.

  ```js
  module.exports = {
    description: 'Home weather',
    actions: { refresh: async function (action, ctx) { return { message: 'Refreshed' }; } },
    routes: function (router, ctx) { router.get('/today', ctx.route(async function () { return { degrees: 21 }; })); }
  };
  ```

- **`home.json`**: how it appears in the HOME catalog (name, icon, description, proposed and minimum size, `props`, optional `category`).
  Entries that depend on the user's data (one per game, for example) come from `hooks.homeWidgets()` in `index.js`.
- **`pages/*.json`**: plugin pages (like the default ones; the user adds them from the panel).

After a change to `index.js` the deck must be restarted; everything else reloads by itself.

### A project widget (only if everyone needs it)

1. A function `function myWidget(root, tile, app)` in `public/js/widgets.js` returning
   `{ update, resize, destroy }`, registered in the `TYPES` map (the configuration check reads it from there).
2. Its name in the schema `schema/page.schema.json` (tile > widget): if it is missing, a test says so.
3. For the HOME: a line in `CATALOG` in `server/home.js` (`id, widget, props?, label, icon, page, description, w, h, minW, minH`).
4. Style in `public/css/dock.css` + `npm run themes`; text in `lang-en.js`.
5. Data: from `/api/state` (in `update`) or from a new route in `server/index.js` with a service in `server/services/`.

**A good widget**: adapts to every size (try 6×4 and 8×4 grids and the phone), shows no "…" in titles,
does not redraw the DOM when the data has not changed (`Widgets.helpers.setHtml`), refreshes with `D.every(active, idle, fn)`,
stops everything in `destroy`, shows a clear message when a service is missing (it does not stay on "Caricamento…").

## Other common additions

| What | Where |
|---|---|
| Page of buttons | `npm run new:page -- <id>` (user) or `official-plugins/<id>/pages/<page>.json` with a `plugin.json` (project, `"tab": false` = among the available ones) |
| Launchable app | `config/defaults/apps/<file>.json` (`{ "apps": { "id": { "label", "windows": {"path"}, "linux": {"path"} } } }`) |
| Allowed command | `config/defaults/commands/<file>.json` (`cmd`, `args`, `showOutput`, per-OS variants) |
| Action type | a function in `HANDLERS` (`server/actions/index.js`) + schema; or a plugin action |
| Icon | a line in `public/js/icons.js` (24×24 SVG path) or `Icons.register` in a plugin |
| Translation | `public/js/lang-en.js` (`I18n.add` / `I18n.rules`) |
| Theme | `scripts/themes/<theme>.js` + `npm run themes` |

Typical button: `{ "id": "save", "label": "SALVA", "icon": "save", "sub": "Ctrl+S", "color": "#2e7d32",
"action": { "type": "hotkey", "keys": ["CTRL", "S"], "focus": "blender" } }`. Useful fields: `confirm` (must be
held), `repeat`, `hidden` (hidden until the user shows it), `os`, `windows`/`linux` (per-OS fields),
`w`/`h`, `x`/`y`. All fields are in the schema: with VS Code the files get suggestions and checks.

## How to work

1. Start from an up-to-date `main` and create a branch with a clear name (`feature/...`, `fix/...`, `docs/...`).
2. Make the smallest change that solves the problem, in the style of the surrounding code, with **no comments**.
3. `npm test` in `app/`; if you touch the UI try it with `npm run demo` (in English too and with another theme),
   and if the look changes update the images with `npm run screenshots`.
4. Update the documentation (README and/or `app/README.md`) when you change visible behavior.
5. Clear commit messages **in English**, push the branch, **pull request in English** with what changes, how you tested it
   and what is left to try for real.
6. **Never commit directly to `main` and never merge on your own**: the repository owner reviews and merges every PR
   (see [CONTRIBUTING.md](CONTRIBUTING.md)).
7. Whatever can only be tried on the real PC (tablet, Discord, audio, windows, desktop apps) goes in the PR.
