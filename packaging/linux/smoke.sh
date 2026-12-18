#!/usr/bin/env bash
set -u

RUN="$(readlink -f "$1")"
HOME="$(mktemp -d)/home with spaces"
export HOME DOCK_PORT=8899 DOCK_NO_TRAY=1 DOCK_LANG=en
unset XDG_DATA_HOME
mkdir -p "$HOME"
APP="$HOME/my apps/vibe"
DATA="$HOME/.local/share/vibe-deck"
DECK="$APP/scripts/linux/vibe-deck.sh"
FAILED=0

check() {
  if eval "$2"; then echo "ok    $1"; else echo "FAIL  $1"; FAILED=1; fi
}
code() { grep DOCK_TOKEN "$DATA/.env"; }

bash "$RUN" --yes --dir "$APP" || FAILED=1
check "the deck answers" '"$DECK" status >/dev/null'
check "it uses the Node.js inside the package" 'ls -l /proc/[0-9]*/exe 2>/dev/null | grep -q "my apps/vibe/runtime/node"'
check "personal data is outside the program" '[ -f "$DATA/.env" ] && [ -d "$DATA/config" ] && [ ! -e "$APP/data" ] && [ ! -e "$APP/.env" ]'
check "app menu entry" 'grep -q "Uninstall" "$HOME/.local/share/applications/vibe-deck.desktop"'
check "start at login" 'grep -q "\" start" "$HOME/.config/autostart/vibe-deck.desktop"'

BEFORE="$(code)"
touch "$APP/left-over"
echo '{"mine":true}' > "$DATA/data/mine.json"
bash "$RUN" --yes --dir "$APP" || FAILED=1
check "update: running again" '"$DECK" status >/dev/null'
check "update: same access code and data" '[ "$BEFORE" = "$(code)" ] && [ -f "$DATA/data/mine.json" ]'
check "update: old files are gone" '[ ! -e "$APP/left-over" ] && [ "$(ls -A "$HOME/my apps")" = vibe ]'

mkdir "$HOME/full"
echo mine > "$HOME/full/file.txt"
bash "$RUN" --yes --no-launch --no-menu --no-desktop --no-autostart --dir "$HOME/full" >/dev/null
check "a folder with files is never replaced" '[ -f "$HOME/full/file.txt" ] && [ -f "$HOME/full/vibe-deck/install.json" ]'
bash "$RUN" --yes --no-launch --dir "$DATA" >/dev/null 2>&1
check "the data folder is refused" '[ -f "$DATA/.env" ] && [ ! -e "$DATA/install.json" ]'

"$APP/uninstall.sh" --yes
check "uninstall: program gone, data kept" '[ ! -e "$APP" ] && [ -f "$DATA/.env" ] && [ ! -e "$HOME/.local/share/applications/vibe-deck.desktop" ]'
"$HOME/full/vibe-deck/uninstall.sh" --yes --purge
check "uninstall --purge: data gone too" '[ ! -e "$DATA" ] && [ -f "$HOME/full/file.txt" ]'
exit $FAILED
