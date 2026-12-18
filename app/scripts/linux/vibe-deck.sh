#!/usr/bin/env bash
set -u

ROOT="$(cd "$(dirname "$(readlink -f "$0")")/../.." && pwd)"
if [ -n "${DOCK_HOME:-}" ]; then HOME_DIR="$DOCK_HOME"
elif [ -f "$ROOT/install.json" ]; then HOME_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/vibe-deck"
else HOME_DIR="$ROOT"; fi
DATA="${DOCK_DATA_DIR:-$HOME_DIR/data}"
LOG="$DATA/dock.log"
PIDFILE="$DATA/dock.pid"
SELF="$ROOT/scripts/linux/vibe-deck.sh"
ICON="$ROOT/scripts/linux/vibe-deck.svg"
APP_ID="vibe-deck"
OLD_ID="command-dock"

T() { case "${DOCK_LANG:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in it*) printf '%s' "$1" ;; *) printf '%s' "$2" ;; esac; }

port() {
  if [ -n "${DOCK_PORT:-}" ]; then echo "$DOCK_PORT"; return; fi
  local p
  p="$(grep -E '^[[:space:]]*PORT[[:space:]]*=' "$HOME_DIR/.env" 2>/dev/null | tail -1 | cut -d= -f2 | tr -d '[:space:]"'"'")"
  echo "${p:-8787}"
}
PORT="$(port)"
PANEL="http://127.0.0.1:$PORT/control"

say() {
  if command -v notify-send >/dev/null 2>&1 && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    notify-send -a "Vibe Deck" -i "$ICON" "Vibe Deck" "$1" 2>/dev/null || echo "$1"
  else
    echo "$1"
  fi
}

running() {
  if command -v curl >/dev/null 2>&1; then
    curl -s -m 2 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/health" 2>/dev/null | grep -q '^200$'
    return
  fi
  local node
  node="$(node_bin)" || return 1
  "$node" -e 'require("http").get({ host: "127.0.0.1", port: process.argv[1], path: "/api/health", timeout: 2000 }, function (r) { process.exit(r.statusCode === 200 ? 0 : 1); }).on("timeout", function () { process.exit(1); }).on("error", function () { process.exit(1); })' "$PORT" 2>/dev/null
}

node_bin() {
  if [ -x "$ROOT/runtime/node" ]; then echo "$ROOT/runtime/node"; return; fi
  if command -v node >/dev/null 2>&1; then command -v node; return; fi
  for n in /usr/bin/node /usr/local/bin/node "$HOME"/.nvm/versions/node/*/bin/node; do [ -x "$n" ] && { echo "$n"; return; }; done
  return 1
}

start() {
  if running; then return 0; fi
  local node
  if ! node="$(node_bin)"; then say "$(T "Node.js non trovato: installalo (sudo pacman -S nodejs npm) e riprova." "Node.js not found: install it and try again.")"; return 1; fi
  mkdir -p "$DATA"
  printf '\n==== %s  avvio dal desktop (porta %s) ====\n' "$(date '+%F %T')" "$PORT" >> "$LOG"
  ( cd "$ROOT" && PORT="$PORT" setsid "$node" scripts/bootstrap.js --service >> "$LOG" 2>&1 < /dev/null & echo $! > "$PIDFILE" )
  local i
  for i in $(seq 1 60); do
    if running; then return 0; fi
    if ! kill -0 "$(cat "$PIDFILE" 2>/dev/null)" 2>/dev/null; then break; fi
    sleep 0.5
  done
  if running; then return 0; fi
  say "$(T "La dock non è partita: guarda il log (tasto destro sull'icona > Apri il log)." "Vibe Deck did not start: check the log (right click the icon > Open the log).")"
  return 1
}

stop() {
  local stopped=1 pid
  pid="$(cat "$PIDFILE" 2>/dev/null)"
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then kill -TERM "$pid" 2>/dev/null; stopped=0; fi
  pid="$(sed -n 's/.*"pid": *\([0-9][0-9]*\).*/\1/p' "$DATA/runtime.json" 2>/dev/null | head -1)"
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -q 'server/index.js'; then
    kill -INT "$pid" 2>/dev/null; stopped=0
  fi
  local i
  for i in $(seq 1 20); do running || break; sleep 0.25; done
  rm -f "$PIDFILE"
  if running; then say "$(T "La dock non si è fermata: chiudila dal terminale in cui l'hai avviata." "Vibe Deck did not stop: close it from the terminal you started it in.")"; return 1; fi
  [ $stopped -eq 0 ] && say "$(T "Dock fermata." "Vibe Deck stopped.")" || say "$(T "La dock era già spenta." "Vibe Deck was already off.")"
  return 0
}

open_url() { xdg-open "$1" >/dev/null 2>&1 & }

tray_stop() {
  local pid
  for pid in $(pgrep -f "scripts/linux/tray.js" 2>/dev/null); do
    [ "$(readlink "/proc/$pid/cwd" 2>/dev/null)" = "$ROOT" ] && kill "$pid" 2>/dev/null
  done
  return 0
}

tray_running() { pgrep -f "scripts/linux/tray.js" >/dev/null 2>&1; }

tray_start() {
  [ "${DOCK_NO_TRAY:-}" = "1" ] && return 0
  [ -n "${DBUS_SESSION_BUS_ADDRESS:-}" ] || return 0
  tray_running && return 0
  local node
  node="$(node_bin)" || return 0
  mkdir -p "$DATA"
  ( cd "$ROOT" && setsid "$node" scripts/linux/tray.js >> "$LOG" 2>&1 < /dev/null & )
}

desktop_file() {
  mkdir -p "$(dirname "$1")"
  cat > "$1" <<EOF
[Desktop Entry]
Type=Application
Name=Vibe Deck
GenericName=$(T 'Stream Deck per il tablet' 'Deck for the tablet')
Comment=$(T 'Avvia la dock in background e apre il pannello di controllo' 'Starts the deck in the background and opens the control panel')
Exec="$SELF" panel
Icon=$ICON
Terminal=false
Categories=Utility;
StartupNotify=false
Keywords=stream;deck;tablet;dock;
Actions=start;restart;stop;log;$([ -f "$ROOT/install.json" ] && echo "remove;")
$2
[Desktop Action start]
Name=$(T 'Avvia senza aprire il pannello' 'Start without opening the panel')
Exec="$SELF" start

[Desktop Action restart]
Name=$(T 'Riavvia la dock' 'Restart Vibe Deck')
Exec="$SELF" restart

[Desktop Action stop]
Name=$(T 'Ferma la dock' 'Stop Vibe Deck')
Exec="$SELF" stop

[Desktop Action log]
Name=$(T 'Apri il log' 'Open the log')
Exec="$SELF" log
EOF
  [ -f "$ROOT/install.json" ] && cat >> "$1" <<EOF

[Desktop Action remove]
Name=$(T 'Disinstalla Vibe Deck' 'Uninstall Vibe Deck')
Exec="$ROOT/uninstall.sh"
EOF
  chmod +x "$1"
  command -v gio >/dev/null 2>&1 && gio set "$1" metadata::trusted true 2>/dev/null
  echo "$(T "  creato: $1" "  created: $1")"
}

desktop_dir() { command -v xdg-user-dir >/dev/null 2>&1 && xdg-user-dir DESKTOP || echo "$HOME/Desktop"; }

install() {
  chmod +x "$SELF"
  local what="${*:-desktop menu}"
  rm -f "$(desktop_dir)/$OLD_ID.desktop" "$HOME/.local/share/applications/$OLD_ID.desktop" "$HOME/.config/autostart/$OLD_ID.desktop"
  case " $what " in *" desktop "*) desktop_file "$(desktop_dir)/$APP_ID.desktop" "" ;; esac
  case " $what " in *" menu "*) desktop_file "$HOME/.local/share/applications/$APP_ID.desktop" "" ;; esac
  case " $what " in *" autostart "*)
    desktop_file "$HOME/.config/autostart/$APP_ID.desktop" "X-GNOME-Autostart-enabled=true
X-KDE-autostart-after=panel"
    sed -i "0,/^Exec=.*/s||Exec=\"$SELF\" start|" "$HOME/.config/autostart/$APP_ID.desktop" ;;
  esac
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$HOME/.local/share/applications" 2>/dev/null
  return 0
}

uninstall() {
  rm -fv "$(desktop_dir)/$OLD_ID.desktop" "$HOME/.local/share/applications/$OLD_ID.desktop" "$HOME/.config/autostart/$OLD_ID.desktop" "$(desktop_dir)/$APP_ID.desktop" "$HOME/.local/share/applications/$APP_ID.desktop" "$HOME/.config/autostart/$APP_ID.desktop"
}

case "${1:-panel}" in
  panel|"")  start && { tray_start; open_url "$PANEL"; } ;;
  start)     start && tray_start && say "$(T "Dock avviata (porta $PORT)." "Vibe Deck started (port $PORT).")" ;;
  tray)      tray_start ;;
  quit)      tray_stop; stop >/dev/null ;;
  stop)      stop ;;
  restart)   stop >/dev/null; start && say "$(T "Dock riavviata." "Vibe Deck restarted.")" ;;
  log)       mkdir -p "$DATA"; touch "$LOG"; open_url "$LOG" ;;
  status)    if running; then echo "$(T "accesa (porta $PORT)" "on (port $PORT)")"; else echo "$(T "spenta" "off")"; exit 1; fi ;;
  install)   shift; install "$@" ;;
  uninstall) uninstall ;;
  *)         sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
