#!/usr/bin/env bash
# Installs a launchd job on this Mac that runs the OpenCode reviewer at
# 11:52, 16:52 and 22:52 local time (15 minutes after the Claude reviewer).
# Uninstall: launchctl bootout gui/$(id -u)/nz.jsgwhite.better-me.opencode-review
#            rm ~/Library/LaunchAgents/nz.jsgwhite.better-me.opencode-review.plist
set -euo pipefail
LABEL="nz.jsgwhite.better-me.opencode-review"
SCRIPT="$(cd "$(dirname "$0")" && pwd)/review.sh"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/better-me-factory"
mkdir -p "$LOG" "$HOME/Library/LaunchAgents"
slot(){ printf '<dict><key>Hour</key><integer>%s</integer><key>Minute</key><integer>52</integer></dict>' "$1"; }
cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>-lc</string><string>"$SCRIPT"</string></array>
  <key>StartCalendarInterval</key><array>$(slot 11)$(slot 16)$(slot 22)</array>
  <key>StandardOutPath</key><string>$LOG/opencode-review.log</string>
  <key>StandardErrorPath</key><string>$LOG/opencode-review.err</string>
</dict></plist>
PLIST
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed $LABEL -> $SCRIPT"
echo "Logs: $LOG"
