#!/usr/bin/env bash
set -u

ROOT="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/vibe-deck"
SILENT=0
PURGE=0

T() { case "${DOCK_LANG:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in it*) printf '%s' "$1" ;; *) printf '%s' "$2" ;; esac; }

ask() {
  local answer
  if [ -t 0 ]; then
    read -r -p "$1 $(T '[s/N]' '[y/N]') " answer
    case "$answer" in s*|S*|y*|Y*) return 0 ;; *) return 1 ;; esac
  fi
  if command -v kdialog >/dev/null 2>&1; then kdialog --title "Vibe Deck" --warningyesno "$1" 2>/dev/null; return; fi
  if command -v zenity >/dev/null 2>&1; then zenity --question --no-markup --default-cancel --width=460 --title="Vibe Deck" --text="$1" 2>/dev/null; return; fi
  return 1
}

main() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --yes|-y) SILENT=1 ;;
      --purge) PURGE=1 ;;
      *) echo "uninstall.sh [--yes] [--purge]"; exit 2 ;;
    esac
    shift
  done
  grep -q '"app":"vibe-deck"' "$ROOT/install.json" 2>/dev/null || { echo "install.json?" >&2; exit 1; }
  if [ $SILENT -eq 0 ]; then
    ask "$(T "Disinstallo Vibe Deck da $ROOT?" "Uninstall Vibe Deck from $ROOT?")" || exit 0
    [ $PURGE -eq 1 ] || [ ! -d "$DATA_HOME" ] || { ask "$(T "Cancello anche pagine, impostazioni e collegamenti in $DATA_HOME? Non si possono recuperare." "Also delete your pages, settings and connections in $DATA_HOME? They cannot be recovered.")" && PURGE=1; }
  fi
  "$ROOT/scripts/linux/vibe-deck.sh" quit >/dev/null 2>&1
  "$ROOT/scripts/linux/vibe-deck.sh" uninstall >/dev/null 2>&1
  cd /
  rm -rf "$ROOT"
  [ $PURGE -eq 1 ] && rm -rf "$DATA_HOME"
  local text
  text="$(T 'Vibe Deck è stato rimosso.' 'Vibe Deck has been removed.')"
  echo "$text"
  [ $SILENT -eq 0 ] && command -v notify-send >/dev/null 2>&1 && notify-send "Vibe Deck" "$text" 2>/dev/null
  exit 0
}

main "$@"
