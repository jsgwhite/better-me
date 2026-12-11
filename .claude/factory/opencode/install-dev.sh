#!/usr/bin/env bash
# Installs a launchd job on this Mac that runs the OpenCode worker (dev.mjs) at
# 10:37, 15:37 and 21:37 local time (30 minutes after the Claude worker), and
# creates the GitHub label that feeds it. Run it from the main checkout.
# Uninstall: launchctl bootout gui/$(id -u)/nz.jsgwhite.better-me.opencode-dev
#            rm ~/Library/LaunchAgents/nz.jsgwhite.better-me.opencode-dev.plist
set -euo pipefail
LABEL="nz.jsgwhite.better-me.opencode-dev"
SCRIPT="$(cd "$(dirname "$0")" && pwd)/dev.mjs"
NODE="$(command -v node)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/better-me-factory"
mkdir -p "$LOG" "$HOME/Library/LaunchAgents"
gh label create agent:opencode --repo jsgwhite/better-me --color 0e8a16 --force \
  --description "With agent:ready: the OpenCode worker on Jason's Mac does this, not Claude"
slot(){ printf '<dict><key>Hour</key><integer>%s</integer><key>Minute</key><integer>37</integer></dict>' "$1"; }
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$NODE</string><string>$SCRIPT</string></array>
  <key>StartCalendarInterval</key><array>$(slot 10)$(slot 15)$(slot 21)</array>
  <key>StandardOutPath</key><string>$LOG/opencode-dev.log</string>
  <key>StandardErrorPath</key><string>$LOG/opencode-dev.err</string>
</dict></plist>
PLIST
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed $LABEL -> $SCRIPT"
echo "Logs: $LOG"
