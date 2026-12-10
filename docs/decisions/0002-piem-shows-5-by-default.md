# 0002. The daily reading shows 5 by default on a day with no reading

- **Status:** proposed
- **Date:** 2026-12-11
- **Decided by:** human (Jason, issue #83); written up by agent (worker, Claude Opus 5.5, issue #83)
- **Confidence:** high that this matches Jason's request
- **Review:** pending

## Context

`docs/PLAN-PIEM-METRIC.md` set a rule for the daily PIEM reading: an untouched
area shows a placeholder `–`, so no digit appears that the person never gave
(gate P3). In use, the commonest reading is 5 ("normal"), and recording it
took an up-press then a down-press per area. Jason asked for 5 to be the
default (issue #83), accepting that this reverses the blank-start rule.

## Options considered

1. Keep blank boxes and add a "Fill blanks with 5" button. Keeps the old rule,
   but still costs a click and was not what Jason asked for.
2. Show 5 by default, marked as a suggestion, written only on Save. Chosen.

## Decision

On a day with no saved reading, each area shows 5 as a suggestion: muted
(italic, grey), with a tooltip and a screen-reader description saying it is
not recorded unless Save is pressed. Pressing Save is the person choosing to
keep it. An emptied box is never written. A day that already has a saved
reading (including one saved earlier in the same visit) shows saved values or
blanks, never suggestions, and after Save or Clear no 5s are re-suggested.
Saved history is not changed.

## Consequences

- A person who presses Save without looking records four 5s. The muting, the
  hint text and the screen-reader note are the mitigation.
- Gate P3 changes meaning: it now checks that a day with a saved round shows
  its saved values (and blanks for missing areas), never the suggestion. The
  "no fabricated 0" guard still holds: the suggestion is 5 and is labelled.
- Revisit if analysis shows readings clustering at exactly 5 on days the
  person otherwise logged nothing, which would suggest Save-without-looking.
