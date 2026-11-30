#!/usr/bin/env bash
cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo
  echo "Node.js is not installed (version 18 or newer is needed)."
  PM=""
  if command -v apt-get >/dev/null 2>&1; then PM="sudo apt-get install -y nodejs npm"
  elif command -v dnf >/dev/null 2>&1; then PM="sudo dnf install -y nodejs npm"
  elif command -v pacman >/dev/null 2>&1; then PM="sudo pacman -S --noconfirm nodejs npm"
  elif command -v zypper >/dev/null 2>&1; then PM="sudo zypper install -y nodejs npm"
  fi
  if [ -n "$PM" ]; then
    read -r -p "Install it with: $PM ? [y/N] " ans
    case "$ans" in
      s|S|y|Y) $PM || exit 1 ;;
      *) echo "Install Node.js from https://nodejs.org and run ./start.sh again"; exit 1 ;;
    esac
  else
    echo "Install Node.js from https://nodejs.org and run ./start.sh again"
    exit 1
  fi
fi

exec node scripts/bootstrap.js "$@"
