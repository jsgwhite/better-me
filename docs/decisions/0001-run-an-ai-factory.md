# 0001. Improve the repo with a scheduled agent factory

- **Status:** accepted
- **Date:** 2026-12-10
- **Decided by:** human (Jason)
- **Confidence:** n/a
- **Review:** accepted by Jason on 2026-12-10

## Context

better-me is a working app with strong gates (type check, honesty gate, 486
unit tests, 240 end-to-end tests) and a clear list of outstanding work in
`docs/STATUS.md`. Subscription capacity often goes unused. The goal is to
finish and polish the app while learning how an "AI factory" behaves: agents
that work from a queue on a schedule, review each other, and report their
decisions.

## Options considered

1. Keep working interactively only. Simple, but leaves capacity idle and
   teaches nothing about background agents.
2. Full "dark factory" (agents merge their own work). Too much autonomy for a
   product with safety and honesty rules.
3. A toned-down factory: scheduled agents work from a labelled issue queue,
   open draft PRs, record decisions; Jason approves direction and merges.

## Decision

Option 3, as described in `docs/FACTORY.md`.

## Consequences

- Review becomes the bottleneck by design (WIP limit of 2).
- Every agent PR runs the full gates in CI, so the test suite is the main
  quality control. Gaps in tests become gaps in the factory.
- Revisit after four weeks: merge rate, cost per merged PR, and whether any
  category can be merged by policy.
