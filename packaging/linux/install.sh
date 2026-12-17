#!/usr/bin/env bash
set -u

VERSION="@VERSION@"
APP_ID="vibe-deck"
DEFAULT_DIR="$HOME/.local/opt/vibe-deck"
DATA_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/vibe-deck"
DIR=""
MENU=1
DESKTOP=1
AUTOSTART=1
FIREWALL=0
LAUNCH=1
SILENT=0
WORK=""

T() { case "${DOCK_LANG:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in it*) printf '%s' "$1" ;; *) printf '%s' "$2" ;; esac; }

usage() {
  cat <<EOF
Vibe Deck $VERSION installer

  bash VibeDeck-$VERSION-linux-x64.run [options]

  --yes             no questions, use the defaults
  --dir PATH        install folder (default: $DEFAULT_DIR)
  --no-menu         no entry in the app menu
  --no-desktop      no icon on the desktop
  --no-autostart    do not start at login
  --no-launch       do not start at the end
  --firewall        open the port in ufw or firewalld (asks for the administrator password)
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --yes|-y) SILENT=1 ;;
    --dir) [ $# -ge 2 ] || { usage; exit 2; }; DIR="$2"; shift ;;
    --no-menu) MENU=0 ;;
    --no-desktop) DESKTOP=0 ;;
    --no-autostart) AUTOSTART=0 ;;
    --no-launch) LAUNCH=0 ;;
    --firewall) FIREWALL=1 ;;
    --help|-h) usage; exit 0 ;;
    *) usage; exit 2 ;;
  esac
  shift
done

pick_ui() {
  if [ $SILENT -eq 1 ]; then echo silent; return; fi
  if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
    case "${XDG_CURRENT_DESKTOP:-}" in
      *KDE*) command -v kdialog >/dev/null 2>&1 && { echo kdialog; return; } ;;
    esac
    command -v zenity >/dev/null 2>&1 && { echo zenity; return; }
    command -v kdialog >/dev/null 2>&1 && { echo kdialog; return; }
  fi
  if [ -t 0 ]; then echo tty; return; fi
  echo none
}
UI="$(pick_ui)"
TITLE="Vibe Deck $VERSION"

tell() {
  case "$UI" in
    kdialog) kdialog --title "$TITLE" --msgbox "$1" 2>/dev/null ;;
    zenity) zenity --info --no-markup --width=460 --title="$TITLE" --text="$1" 2>/dev/null ;;
    *) printf '\n%s\n' "$1" ;;
  esac
}

fail() {
  case "$UI" in
    kdialog) kdialog --title "$TITLE" --error "$1" 2>/dev/null ;;
    zenity) zenity --error --no-markup --width=460 --title="$TITLE" --text="$1" 2>/dev/null ;;
    none) command -v notify-send >/dev/null 2>&1 && notify-send "$TITLE" "$1" ;;
  esac
  printf '%s\n' "$1" >&2
  exit 1
}

confirm() {
  local answer
  case "$UI" in
    kdialog) kdialog --title "$TITLE" --yesno "$1" 2>/dev/null ;;
    zenity) zenity --question --no-markup --width=460 --title="$TITLE" --text="$1" 2>/dev/null ;;
    tty) read -r -p "$1 $(T '[S/n]' '[Y/n]') " answer; case "$answer" in n*|N*) return 1 ;; *) return 0 ;; esac ;;
    *) return 0 ;;
  esac
}

ask_dir() {
  local label answer
  label="$(T 'Dove installo Vibe Deck?
I tuoi dati restano in '"$DATA_HOME" 'Where should Vibe Deck be installed?
Your data stays in '"$DATA_HOME")"
  case "$UI" in
    kdialog) kdialog --title "$TITLE" --inputbox "$label" "$DIR" 2>/dev/null ;;
    zenity) zenity --entry --width=520 --title="$TITLE" --text="$label" --entry-text="$DIR" 2>/dev/null ;;
    tty) read -r -e -i "$DIR" -p "$label
> " answer || return 1; printf '%s' "$answer" ;;
    *) printf '%s' "$DIR" ;;
  esac
}

firewall_tool() {
  command -v systemctl >/dev/null 2>&1 || return 1
  command -v pkexec >/dev/null 2>&1 || return 1
  if command -v ufw >/dev/null 2>&1 && systemctl is-active --quiet ufw; then echo ufw; return; fi
  if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld; then echo firewalld; return; fi
  return 1
}

ask_options() {
  local text menu desktop auto fire launch picked
  text="$(T 'Cosa faccio?' 'What should I set up?')"
  menu="$(T 'Voce nel menu delle app' 'Entry in the app menu')"
  desktop="$(T 'Icona sul desktop' 'Icon on the desktop')"
  auto="$(T 'Avvio automatico quando accedi' 'Start automatically when you sign in')"
  fire="$(T 'Apri la porta nel firewall, così il tablet si collega (chiede la password)' 'Open the port in the firewall, so the tablet can connect (asks for the password)')"
  launch="$(T 'Avvia Vibe Deck alla fine' 'Start Vibe Deck at the end')"
  local has_fire=0
  firewall_tool >/dev/null && has_fire=1
  case "$UI" in
    kdialog)
      local list=(menu "$menu" on desktop "$desktop" on autostart "$auto" on)
      [ $has_fire -eq 1 ] && list+=(firewall "$fire" on)
      picked="$(kdialog --title "$TITLE" --geometry 640x320 --separate-output --checklist "$text" "${list[@]}" launch "$launch" on 2>/dev/null)" || return 1 ;;
    zenity)
      local rows=(TRUE menu "$menu" TRUE desktop "$desktop" TRUE autostart "$auto")
      [ $has_fire -eq 1 ] && rows+=(TRUE firewall "$fire")
      picked="$(zenity --list --checklist --width=620 --height=420 --title="$TITLE" --text="$text" --column="" --column="id" --column="$(T 'Opzione' 'Option')" --hide-column=2 --hide-header --separator=$'\n' --print-column=2 "${rows[@]}" TRUE launch "$launch" 2>/dev/null)" || return 1 ;;
    tty)
      picked=""
      confirm "$menu?" && picked="$picked menu"
      confirm "$desktop?" && picked="$picked desktop"
      confirm "$auto?" && picked="$picked autostart"
      [ $has_fire -eq 1 ] && confirm "$fire?" && picked="$picked firewall"
      confirm "$launch?" && picked="$picked launch" ;;
    *) return 0 ;;
  esac
  picked=" $(printf '%s' "$picked" | tr '\n' ' ') "
  MENU=0; DESKTOP=0; AUTOSTART=0; FIREWALL=0; LAUNCH=0
  case "$picked" in *" menu "*) MENU=1 ;; esac
  case "$picked" in *" desktop "*) DESKTOP=1 ;; esac
  case "$picked" in *" autostart "*) AUTOSTART=1 ;; esac
  case "$picked" in *" firewall "*) FIREWALL=1 ;; esac
  case "$picked" in *" launch "*) LAUNCH=1 ;; esac
  return 0
}

is_ours() { [ -f "$1/install.json" ] && grep -q '"app":"vibe-deck"' "$1/install.json"; }

clean_dir() {
  case "$DIR" in
    "~") DIR="$HOME" ;;
    "~/"*) DIR="$HOME/${DIR#\~/}" ;;
  esac
  case "$DIR" in /*) ;; *) DIR="$PWD/$DIR" ;; esac
  DIR="$(realpath -m -- "$DIR")"
  if [ -d "$DIR" ] && ! is_ours "$DIR" && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then DIR="$DIR/vibe-deck"; fi
  if [ -e "$DIR" ] && ! is_ours "$DIR" && { [ ! -d "$DIR" ] || [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; }; then
    fail "$(T "La cartella $DIR non è vuota: scegline un'altra." "The folder $DIR is not empty: choose another one.")"
  fi
  case "$DIR/" in
    "$(realpath -m -- "$DATA_HOME")/"*) fail "$(T "$DIR è la cartella dei dati personali: scegline un'altra." "$DIR is the folder of your personal data: choose another one.")" ;;
  esac
}

open_firewall() {
  local tool port
  tool="$(firewall_tool)" || return 0
  port="$(sed -n 's/^PORT=\([0-9][0-9]*\).*/\1/p' "$DATA_HOME/.env" 2>/dev/null | head -1)"
  port="${port:-8787}"
  if [ "$tool" = ufw ]; then pkexec ufw allow "$port/tcp" comment 'Vibe Deck' >/dev/null 2>&1
  else pkexec sh -c "firewall-cmd --permanent --add-port=$port/tcp && firewall-cmd --reload" >/dev/null 2>&1; fi
}

cleanup() { [ -n "$WORK" ] && rm -rf "$WORK"; }

unpack() {
  local line parent
  parent="$(dirname "$DIR")"
  mkdir -p "$parent" 2>/dev/null || fail "$(T "Non posso scrivere in $parent." "Cannot write to $parent.")"
  WORK="$(mktemp -d "$parent/.vibe-deck-XXXXXX" 2>/dev/null)" || fail "$(T "Non posso scrivere in $parent." "Cannot write to $parent.")"
  trap cleanup EXIT
  line="$(awk '/^__PAYLOAD__$/ { print NR + 1; exit }' "$0")"
  tail -n "+$line" "$0" | tar -xzf - -C "$WORK" || fail "$(T 'Il file è danneggiato: scaricalo di nuovo.' 'The file is damaged: download it again.')"
  "$WORK/vibe-deck/runtime/node" --version >/dev/null 2>&1 || fail "$(T 'Questo sistema non può eseguire il programma (serve Linux x64 con glibc 2.28 o più recente).' 'This system cannot run the program (Linux x64 with glibc 2.28 or newer is needed).')"
}

place() {
  if is_ours "$DIR"; then
    "$DIR/scripts/linux/vibe-deck.sh" quit >/dev/null 2>&1
    mv "$DIR" "$WORK/old" || fail "$(T "Non riesco ad aggiornare $DIR." "Cannot update $DIR.")"
  elif [ -d "$DIR" ]; then
    rmdir "$DIR" || fail "$(T "Non riesco a usare $DIR." "Cannot use $DIR.")"
  fi
  if ! mv "$WORK/vibe-deck" "$DIR"; then
    [ -d "$WORK/old" ] && mv "$WORK/old" "$DIR"
    fail "$(T "Non riesco a copiare il programma in $DIR." "Cannot copy the program to $DIR.")"
  fi
}

shortcuts() {
  local what=()
  "$DIR/scripts/linux/vibe-deck.sh" uninstall >/dev/null 2>&1
  [ $DESKTOP -eq 1 ] && what+=(desktop)
  [ $MENU -eq 1 ] && what+=(menu)
  [ $AUTOSTART -eq 1 ] && what+=(autostart)
  [ ${#what[@]} -gt 0 ] && "$DIR/scripts/linux/vibe-deck.sh" install "${what[@]}" >/dev/null 2>&1
  return 0
}

optional_tools() {
  local t missing=""
  for t in playerctl pactl; do command -v "$t" >/dev/null 2>&1 || missing="$missing $t"; done
  printf '%s' "${missing# }"
}

main() {
  [ "$UI" = none ] && fail "$(T "Apri un terminale ed esegui: bash \"$0\"" "Open a terminal and run: bash \"$0\"")"
  [ "$(uname -m)" = x86_64 ] || fail "$(T 'Serve un PC Linux a 64 bit (x86_64).' 'A 64-bit Linux PC (x86_64) is needed.')"
  [ "$(id -u)" -ne 0 ] || [ $SILENT -eq 1 ] || fail "$(T 'Esegui il programma con il tuo utente, senza sudo.' 'Run this with your own user, without sudo.')"
  if [ -z "$DIR" ]; then
    DIR="$DEFAULT_DIR"
    local old
    old="$(sed -n 's/^Exec="\(.*\)\/scripts\/linux\/vibe-deck\.sh".*/\1/p' "$HOME/.local/share/applications/$APP_ID.desktop" 2>/dev/null | head -1)"
    [ -n "$old" ] && is_ours "$old" && DIR="$old"
  fi
  if [ "$UI" != silent ]; then
    confirm "$(T "Benvenuto! Questo programma installa Vibe Deck $VERSION sul tuo utente: non serve Node.js né la password.

Vado avanti?" "Welcome! This installs Vibe Deck $VERSION for your user: no Node.js and no password needed.

Continue?")" || exit 0
    DIR="$(ask_dir)" || exit 0
    [ -n "$DIR" ] || exit 0
  fi
  clean_dir
  [ "$UI" = silent ] || ask_options || exit 0
  [ "$UI" = tty ] && printf '%s\n' "$(T "Installo in $DIR..." "Installing in $DIR...")"
  unpack
  place
  shortcuts
  [ $FIREWALL -eq 1 ] && open_firewall
  local other=0
  "$DIR/scripts/linux/vibe-deck.sh" status >/dev/null 2>&1 && other=1
  if [ $LAUNCH -eq 1 ] && [ $other -eq 0 ]; then
    if [ $SILENT -eq 1 ]; then "$DIR/scripts/linux/vibe-deck.sh" start </dev/null
    else "$DIR/scripts/linux/vibe-deck.sh" panel </dev/null >/dev/null 2>&1; fi
  fi
  cleanup
  local done_text missing
  done_text="$(T "Vibe Deck è installato in $DIR.

Aprilo dal menu delle app: il pannello mostra il codice QR da inquadrare con il tablet. Per toglierlo: $DIR/uninstall.sh" "Vibe Deck is installed in $DIR.

Open it from the app menu: the panel shows the QR code to scan with the tablet. To remove it: $DIR/uninstall.sh")"
  [ $other -eq 1 ] && done_text="$done_text

$(T "Un'altra copia di Vibe Deck è già accesa: chiudila dalla sua icona, poi apri questa." "Another copy of Vibe Deck is already running: close it from its icon, then open this one.")"
  missing="$(optional_tools)"
  [ -n "$missing" ] && done_text="$done_text

$(T "Facoltativi, dal gestore pacchetti (musica e volume): $missing" "Optional, from your package manager (music and volume): $missing")"
  tell "$done_text"
}

main
exit $?
__PAYLOAD__
