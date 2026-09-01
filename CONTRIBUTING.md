# Contributing

This is a solo learning repo. There is no team, no review queue, and no
release process. These are working conventions, kept so that AI agents and
future-me both know where things go.

## Where things live

| Path | Contents |
|---|---|
| `docs/` | **Plans and decisions.** Phase specs, architecture decisions, schema designs. Anything prescriptive. |
| `research/` | **Research briefs.** Landscape scans, technology comparisons, source-cited investigations. Anything descriptive. |

One file per topic. Date-stamp anything that will go stale
(`YYYY-MM-DD-topic.md`). Plans supersede research; current code supersedes
both.

## Working rules

1. **Every claim about the code is verified against the code.** Never report a
   task done on the strength of an agent's self-report.
2. **Safety features are not deferrable.** Crisis detection and the disclaimer
   ship with the first user-facing conversation, not later.
3. **Hand-roll before framework.** The point of this repo is understanding. If
   a library hides the mechanism, build the mechanism once first.
4. **Failures get written down.** `docs/` carries the things that broke and
   why, not just the things that worked.
