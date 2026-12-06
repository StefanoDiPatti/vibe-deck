#!/usr/bin/env bash
set -u

CON="vibe-deck-bt"
IFACE="vibedeckbt"
ADDR="${DOCK_BT_ADDRESS:-10.44.0.1/24}"
PORT="${DOCK_PORT:-8787}"

T() { case "${DOCK_LANG:-${LC_ALL:-${LC_MESSAGES:-${LANG:-}}}}" in it*) printf '%s\n' "$1" ;; *) printf '%s\n' "$2" ;; esac; }
die() { T "$1" "$2" >&2; exit 1; }

adapter() {
  bluetoothctl show 2>/dev/null | awk '/^Controller /{print $2; exit}'
}

need() {
  command -v nmcli >/dev/null 2>&1 || die "Serve NetworkManager (nmcli)." "NetworkManager (nmcli) is needed."
  command -v bluetoothctl >/dev/null 2>&1 || die "Serve BlueZ (bluetoothctl)." "BlueZ (bluetoothctl) is needed."
  [ -n "$(adapter)" ] || die "Nessun adattatore Bluetooth trovato (è acceso?)." "No Bluetooth adapter found (is it on?)."
}

firewall() {
  if command -v ufw >/dev/null 2>&1 && systemctl is-active --quiet ufw 2>/dev/null; then
    if ! grep -q "$IFACE" /etc/ufw/user.rules 2>/dev/null; then
      T "Il firewall (ufw) bloccherebbe il tablet sulla rete Bluetooth: aggiungo una regola (serve la password)." \
        "The firewall (ufw) would block the tablet on the Bluetooth network: adding a rule (password needed)."
      sudo ufw allow in on "$IFACE" comment "Vibe Deck Bluetooth" || T "Regola non aggiunta: esegui  sudo ufw allow in on $IFACE" "Rule not added: run  sudo ufw allow in on $IFACE"
    fi
  fi
  if command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld 2>/dev/null; then
    T "firewalld attivo: metto $IFACE nella zona trusted (serve la password)." "firewalld is active: putting $IFACE in the trusted zone (password needed)."
    sudo firewall-cmd --permanent --zone=trusted --add-interface="$IFACE" && sudo firewall-cmd --reload
  fi
}

discoverable() {
  bluetoothctl --timeout 2 power on >/dev/null 2>&1
  bluetoothctl --timeout 2 pairable on >/dev/null 2>&1
  bluetoothctl --timeout 2 discoverable-timeout 180 >/dev/null 2>&1
  bluetoothctl --timeout 2 discoverable on >/dev/null 2>&1
  T "Il PC ($(hostname)) è visibile via Bluetooth per 3 minuti." "The PC ($(hostname)) is visible over Bluetooth for 3 minutes."
}

setup() {
  need
  local mac
  mac="$(adapter)"
  if nmcli -t -f NAME connection show | grep -qx "$CON"; then
    nmcli connection modify "$CON" bluetooth.bdaddr "$mac" ipv4.addresses "$ADDR" >/dev/null
  else
    nmcli connection add type bluetooth con-name "$CON" ifname "$IFACE" bluetooth.type nap bluetooth.bdaddr "$mac" \
      bridge.stp no ipv4.method shared ipv4.addresses "$ADDR" ipv6.method disabled connection.autoconnect yes >/dev/null \
      || die "NetworkManager non ha creato la rete Bluetooth." "NetworkManager could not create the Bluetooth network."
  fi
  nmcli connection up "$CON" >/dev/null 2>&1 || die "Rete Bluetooth non attivata: guarda  nmcli connection up $CON" "Bluetooth network not started: see  nmcli connection up $CON"
  firewall
  discoverable
  local ip="${ADDR%/*}"
  echo
  T "Rete Bluetooth pronta. Sul tablet:" "Bluetooth network ready. On the tablet:"
  T "  1. Impostazioni > Bluetooth: accoppia \"$(hostname)\" (conferma lo stesso codice sui due schermi)" \
    "  1. Settings > Bluetooth: pair \"$(hostname)\" (confirm the same code on both screens)"
  T "  2. Tocca l'ingranaggio accanto a \"$(hostname)\" e attiva \"Accesso Internet\"" \
    "  2. Tap the gear next to \"$(hostname)\" and turn on \"Internet access\""
  T "  3. Nel browser apri  http://$ip:$PORT" "  3. In the browser open  http://$ip:$PORT"
  T "Se il Wi-Fi cade, il tablet passa da solo a questo indirizzo (e viceversa)." "If the Wi-Fi drops, the tablet switches to this address by itself (and back)."
}

status() {
  if nmcli -t -f NAME connection show --active | grep -qx "$CON"; then
    T "Rete Bluetooth attiva:" "Bluetooth network active:"
    ip -4 -o addr show dev "$IFACE" 2>/dev/null | awk '{print "  " $4}'
    bridge link show 2>/dev/null | grep -q "master $IFACE" && T "  tablet collegato" "  tablet connected" || T "  nessun tablet collegato" "  no tablet connected"
  else
    T "Rete Bluetooth spenta (scripts/linux/bluetooth.sh setup)." "Bluetooth network off (scripts/linux/bluetooth.sh setup)."
    exit 1
  fi
}

remove() {
  nmcli connection delete "$CON" >/dev/null 2>&1 && T "Rete Bluetooth tolta." "Bluetooth network removed." || T "Nessuna rete Bluetooth da togliere." "No Bluetooth network to remove."
}

case "${1:-setup}" in
  setup)  setup ;;
  pair)   need; discoverable ;;
  status) status ;;
  remove) remove ;;
  *) T "Uso: $0 [setup|pair|status|remove]" "Usage: $0 [setup|pair|status|remove]"; exit 2 ;;
esac
