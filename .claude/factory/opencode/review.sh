#!/usr/bin/env bash
# OpenCode reviewer: a cheap second opinion on factory PRs, run on Jason's Mac.
# Runs beside the Claude reviewer (.claude/factory/reviewer.md) so the two can
# be compared. See docs/FACTORY.md, "OpenCode reviewer".
#
# Usage: review.sh [--dry-run] [--pr N]
# Env:   OPENCODE_REVIEW_MODEL    (default opencode-go/minimax-m4)
#        OPENCODE_REVIEW_FALLBACK (default opencode-go/deepseek-v4.1-flash; tried once
#                                  if the main model fails or times out)
#        OPENCODE_REVIEW_TIMEOUT seconds (default 600)
#        MODEL_TRACKER  path to the Obsidian model-usage-tracker.md (optional)
set -uo pipefail

REPO="jsgwhite/better-me"
MODEL="${OPENCODE_REVIEW_MODEL:-opencode-go/minimax-m4}"
FALLBACK="${OPENCODE_REVIEW_FALLBACK:-opencode-go/deepseek-v4.1-flash}"
TIMEOUT="${OPENCODE_REVIEW_TIMEOUT:-600}"
TRACKER="${MODEL_TRACKER:-$HOME/Documents/Obsidian Vault/Personal notes/Ai learning/Multi agent/model-usage-tracker.md}"
HERE="$(cd "$(dirname "$0")" && pwd)"
LOG_DIR="${HOME}/Library/Logs/better-me-factory"
DRY=0; ONLY_PR=""
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --pr) ONLY_PR="$2"; shift ;;
    *) echo "unknown arg $1" >&2; exit 2 ;;
  esac; shift
done
mkdir -p "$LOG_DIR"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.opencode/bin:$PATH"
for bin in gh opencode perl python3; do
  command -v "$bin" >/dev/null || { echo "missing $bin on PATH" >&2; exit 1; }
done

marker="**OpenCode review**"

# Open PRs on factory branches: claude/<issue-number>-*
prs=$(gh api "repos/$REPO/pulls?state=open&per_page=50" \
  --jq '.[] | select(.head.ref | test("^claude/[0-9]+-")) | "\(.number) \(.head.sha)"')
[ -n "$ONLY_PR" ] && prs=$(echo "$prs" | awk -v n="$ONLY_PR" '$1==n')
if [ -z "$prs" ]; then echo "$(date '+%F %T') no factory PRs open"; exit 0; fi

reviewed=0
while read -r num sha; do
  [ -z "$num" ] && continue
  [ "$reviewed" -ge 3 ] && break
  short=${sha:0:7}
  # Skip if this head commit already has an OpenCode review.
  if gh api "repos/$REPO/issues/$num/comments?per_page=100" --jq '.[].body' \
       | grep -qE "^\*\*OpenCode review\*\* \([^,]+, $short\)"; then
    echo "PR #$num @ $short already has an OpenCode review"; continue
  fi

  diff=$(gh api "repos/$REPO/pulls/$num" -H "Accept: application/vnd.github.diff")
  meta=$(gh api "repos/$REPO/pulls/$num" --jq '"Title: \(.title)\n\n\(.body // "")"')
  issue=$(echo "$meta" | grep -oE '(Closes|Fixes) #[0-9]+' | head -1 | grep -oE '[0-9]+')
  criteria=""
  [ -n "$issue" ] && criteria=$(gh api "repos/$REPO/issues/$issue" --jq '.body // ""')
  lines=$(echo "$diff" | wc -l | tr -d ' ')
  if [ "$lines" -gt 3000 ]; then diff="$(echo "$diff" | head -3000)
[diff truncated at 3000 lines]"; fi

  prompt=$(cat <<PROMPT
You are a sceptical code reviewer for the better-me repo. Review this pull request.
Do not edit any files or run commands that change anything. Reply with markdown only, in this shape:

Verdict: Ready / Needs changes / Needs a human decision
Findings:
- [blocking|minor] file:line - problem, and why
(If none, say "No findings".)

Check: does it meet each acceptance criterion; logic errors and edge cases;
anything weakening crisis handling, the safety disclaimer, privacy, or adding
gamification language (always blocking); tests deleted, skipped or loosened.
Only report what you can point to in the diff.

== Pull request ==
$meta

== Linked issue (acceptance criteria) ==
$criteria

== Diff ==
$diff
PROMPT
)
  # Review inside a throwaway worktree at the PR head, so the model reads the
  # PR's real code and anything it touches is discarded afterwards.
  repo_root="$(cd "$HERE/../../.." && pwd)"
  wt="$(mktemp -d /tmp/bm-review-XXXXXX)"
  git -C "$repo_root" fetch -q origin "pull/$num/head" \
    && git -C "$repo_root" worktree add -q --detach "$wt" FETCH_HEAD \
    || { echo "PR #$num: could not create worktree"; rm -rf "$wt"; continue; }
  run_log="$LOG_DIR/runs/$(date +%Y%m%d-%H%M)-pr$num.log"; mkdir -p "$LOG_DIR/runs"
  start=$(date +%s)
  # A model never reviews its own code: swap in the fallback if it wrote this PR.
  coder=$(echo "$meta" | sed -n 's/^OpenCode coder: `\(.*\)`.*/\1/p' | head -1)
  main="$MODEL"; backup="$FALLBACK"
  [ "$backup" = "$coder" ] && backup=""
  if [ "$main" = "$coder" ]; then main="$backup"; backup=""; fi
  [ -z "$main" ] && { echo "PR #$num: no reviewer model other than its author"; git -C "$repo_root" worktree remove --force "$wt"; continue; }
  used="$main"
  out=$(cd "$wt" && perl -e 'alarm shift; exec @ARGV' "$TIMEOUT" \
        opencode run -m "$main" "$prompt" 2>>"$run_log")
  rc=$?
  if { [ $rc -ne 0 ] || [ ${#out} -lt 40 ]; } && [ -n "$backup" ] && [ "$backup" != "$main" ]; then
    echo "PR #$num: $main failed (exit $rc), trying $backup"
    used="$backup"
    out=$(cd "$wt" && perl -e 'alarm shift; exec @ARGV' "$TIMEOUT" \
          opencode run -m "$backup" "$prompt" 2>>"$run_log")
    rc=$?
  fi
  secs=$(( $(date +%s) - start ))
  git -C "$repo_root" worktree remove --force "$wt" 2>/dev/null || rm -rf "$wt"
  mins=$(( (secs + 59) / 60 ))

  if [ $rc -ne 0 ] || [ ${#out} -lt 40 ]; then
    status="failed (exit $rc, ${#out} bytes in ${secs}s; timeout ${TIMEOUT}s)"
    echo "PR #$num: $status"
    note="Run failed or hung: $status. Check the OpenCode weekly cap."
  else
    status="ok"
    # Drop any chatter before the verdict line.
    trimmed=$(printf '%s\n' "$out" | awk 'f||/^[*_ ]*Verdict:/{f=1;print}')
    [ -n "$trimmed" ] && out="$trimmed"
    note="Reviewed PR #$num @ $short (${lines} diff lines); compare with the Factory review."
    body="$marker ($used, $short)

$out

---
_Second-opinion review by OpenCode, run on Jason's Mac in ${secs}s. The Claude factory review is separate._"
    if [ $DRY -eq 1 ]; then
      echo "----- DRY RUN: would post on PR #$num -----"; echo "$body"
    else
      gh api -X POST "repos/$REPO/issues/$num/comments" -f body="$body" --jq .html_url
    fi
  fi

  # Log a row to the model tracker (quality left blank for Jason to fill).
  if [ $DRY -eq 0 ] && [ -f "$TRACKER" ]; then
    row="| $(date +%F) | review (factory PR #$num) | \`$used\` | ~${mins} min | see Model Pulse / \`opencode stats\` |  | no | $note |"
    python3 - "$TRACKER" "$row" <<'PY'
import sys
path, row = sys.argv[1], sys.argv[2]
lines = open(path, encoding="utf-8").read().split("\n")
try:
    start = next(i for i, l in enumerate(lines) if l.strip() == "## Log")
except StopIteration:
    sys.exit(0)
i = start + 1
while i < len(lines) and not lines[i].startswith("|"): i += 1
while i < len(lines) and lines[i].startswith("|"): i += 1
lines.insert(i, row)
open(path, "w", encoding="utf-8").write("\n".join(lines))
PY
  fi
  reviewed=$((reviewed + 1))
done <<< "$prs"

# Keep two weeks of per-run OpenCode traces.
find "$LOG_DIR/runs" -name '*.log' -mtime +14 -delete 2>/dev/null || true
