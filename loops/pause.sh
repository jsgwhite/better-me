#!/usr/bin/env bash
# pause — stop the agent at a clean point.
#
#   ./loops/pause.sh          request a pause at the next checkpoint
#   ./loops/pause.sh now      also kill running background model calls
#   ./loops/pause.sh resume   clear the flag
#
# WHY A FLAG AND NOT CTRL-C:
# killing mid-write leaves half-written files, an uncommitted tree, and a
# benchmark state file that disagrees with reality. This asks the agent to
# stop between units of work instead, so the repo is always in a state you
# could hand to someone else.
set -euo pipefail
cd "$(dirname "$0")/.."
FLAG=".pause"

case "${1:-request}" in
  request)
    date -u +"paused-at=%Y-%m-%dT%H:%M:%SZ" > "$FLAG"
    echo "reason=${2:-user requested}" >> "$FLAG"
    echo "Pause requested. The agent will stop after its current step:"
    echo "  - finish the file it is writing"
    echo "  - run the gates"
    echo "  - commit and push"
    echo "  - write a handoff note"
    ;;
  now)
    date -u +"paused-at=%Y-%m-%dT%H:%M:%SZ" > "$FLAG"
    echo "reason=${2:-hard stop}" >> "$FLAG"
    # Only kills model calls. Never touches the dev server or your editor.
    pkill -f "opencode run" 2>/dev/null || true
    echo "Pause requested and background model calls terminated."
    echo "The working tree may have uncommitted changes — check 'git status'."
    ;;
  resume)
    rm -f "$FLAG"
    echo "Pause cleared."
    ;;
  *)
    echo "usage: pause.sh [request|now|resume] [reason]" >&2
    exit 2
    ;;
esac
