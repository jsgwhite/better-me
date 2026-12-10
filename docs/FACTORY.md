# The AI factory

Scheduled agents improve this repo a little at a time, using subscription
capacity that would otherwise go unused. Humans decide direction and merges;
agents decide implementation details and propose what comes next.

## Roles

| Role | When (NZ time) | What it does | Prompt |
|---|---|---|---|
| Worker | 10:07, 15:07, 21:07 daily | Fixes review feedback on its open PRs; if under the WIP limit, takes one `agent:ready` issue and opens a draft PR | `.claude/factory/worker.md` |
| Reviewer | 11:37, 16:37, 22:37 daily | Reviews agent PRs that have new commits since its last review | `.claude/factory/reviewer.md` |
| Digest | 08:13 daily | Posts a summary of the last 24 hours to the pinned digest issue | `.claude/factory/digest.md` |
| OpenCode reviewer (experiment) | 11:52, 16:52, 22:52 on Jason's Mac | Cheap second-opinion review of the same PRs, for comparison | `.claude/factory/opencode/review.sh` |
| Explorer | Sunday 19:23 | Compares the app with STATUS.md, PLAN.md and the design mockups; proposes up to 3 issues | `.claude/factory/explorer.md` |

Times avoid Anthropic's weekday peak window (05:00 to 11:00 US Pacific, about
02:00 to 08:00 in NZ), when the five-hour usage allowance drains faster.

## The queue: GitHub issue labels

| Label | Meaning | Who sets it |
|---|---|---|
| `agent:proposed` | An idea from the explorer or anyone; not approved | Explorer, Jason |
| `agent:ready` | Approved, scoped, has acceptance criteria | Jason |
| `agent:in-progress` | Claimed by a worker run | Worker |
| `agent:needs-human` | Blocked on a question in the issue comments | Worker, reviewer |
| `agent:done` | Draft PR open; the issue closes when the PR merges | Worker |
| `priority:1` / `priority:2` / `priority:3` | Order within `agent:ready` (1 first; unlabelled counts as 3) | Jason |
| `agent:automerge` | Jason judges this task low risk; the reviewer may merge it if its own risk check passes | Jason |
| `factory:live-merge` | Put on issue #63 to switch real merging on. Without it the reviewer only reports what it would do | Jason |
| `factory:digest` | The pinned issue the digest posts to | Setup |

Lifecycle: `agent:proposed` -> (Jason promotes) -> `agent:ready` -> `agent:in-progress`
-> `agent:done` (draft PR) -> merged by Jason. Any step can go to `agent:needs-human`.

A task is ready when it has one outcome, acceptance criteria, a small blast
radius and can be reviewed in about ten minutes. Use the "Agent task" issue
template.

## Budget rules (why it cannot run away)

1. **Pull, never push.** Workers only take `agent:ready` issues.
2. **WIP limit of 2.** If two or more agent PRs are waiting for Jason, the
   worker only addresses review feedback and opens nothing new. Review speed
   sets the pace.
3. **Cheap exits.** Every run checks the queue and the WIP limit before
   installing anything, and stops if there is nothing to do.
4. **Explorer is capped** at 3 proposals a week and never more than 6 open
   `agent:proposed` issues.
5. **Measure monthly:** PRs merged, PRs rejected (and why), cost per merged PR.
   Feed repeated review comments back into `CLAUDE.md`.

## How the factory reports

- **Decision records** in `docs/decisions/` for hard-to-reverse choices, with
  agent, confidence and review status.
- **PR Decisions section** for smaller choices (see the PR template).
- **Daily digest** on the `factory:digest` issue: what happened, what is
  waiting for Jason, decisions to accept or reject.

## OpenCode reviewer (experiment, from 2026-12-10)

A cheaper model reviews the same factory PRs as the Claude reviewer, so the
two can be compared on quality and cost. It runs on Jason's Mac (launchd),
not in the cloud, so Model Pulse picks up its usage from OpenCode's local
database.

- Script: `.claude/factory/opencode/review.sh` (`--dry-run`, `--pr N`).
  Model from `OPENCODE_REVIEW_MODEL` (default `opencode-go/minimax-m4`),
  with one retry on `OPENCODE_REVIEW_FALLBACK` (default `opencode-go/deepseek-v4.1-flash`).
  Chosen on a four-model trial on PR #68 (2026-12-10, real cost from
  `opencode stats`): MiniMax M4 $0.068 and the only model to catch the stale
  DEPLOYMENT.md line and the missing component test; DeepSeek V4 Pro $0.037 (2
  minor findings); DeepSeek V4.1 Flash $0.021 (1 finding, the missing test);
  big-pickle free (no findings). Kimi K3.1 Pro is roughly 3x the cost of M4, so
  it is only worth it for hard PRs. One small PR is an early signal, not a
  verdict; confirm in the model tracker over a week of real runs.
  Kimi K3.1 Pro is the upgrade if review quality disappoints.
- Install the schedule: `.claude/factory/opencode/install.sh`.
- Each run posts a comment starting "**OpenCode review** (model, sha)" and
  adds a row to the Obsidian model-usage tracker with quality left blank.
  Jason fills in quality after comparing with the "Factory review".
- A hard timeout (default 600s) stops hung runs, which happen when the
  OpenCode weekly cap is full. Failures are logged as tracker rows too.
- It only comments. It never labels, marks ready, approves or merges.
- Review after two weeks: if its findings match or beat the Claude
  reviewer's, consider making it the first pass and calling Claude only on
  "Needs changes" or safety-related PRs.

## Auto-merge lane (opt-in per task)

Jason adds `agent:automerge` to an issue he considers low risk. The worker
does the task as usual and opens a draft PR. The reviewer then reviews it and
makes a separate, repeated risk decision (see `.claude/factory/reviewer.md`):
hard stops (safety, privacy, honesty gate, schema, CI and agent config,
dependencies, `proposed` decision records, size, test changes, scope creep)
always send it to Jason. If the PR becomes risky at any point, the label is
removed and the issue goes to `agent:needs-human`.

When the worker splits an `agent:automerge` issue, the children inherit the
label by default. The worker may override it (leave it off) for a child it
expects to hit a hard stop, and says why in the split comment ("auto-merge:
overridden, because ..."). It never adds the label to children of an unmarked
issue. Children still start as `agent:proposed`, so nothing runs until Jason
promotes them, and every child PR still gets its own risk check.

Two switches, both Jason's:
1. `agent:automerge` on the issue: this task may be merged without me.
2. `factory:live-merge` on issue #63: merging is real. Off by default, so the
   reviewer first only says "would merge / would not merge" for a few PRs and
   Jason checks it agrees with him.

Merges are squash merges pinned to the reviewed commit (`sha`), and the main
ruleset still needs the `gates` check green. Revert with `git revert`.

## Autonomy ladder

Today: agents write and review, Jason merges everything. Later, once the
merge rate is consistently high, low-risk categories (tests, docs, dependency
patches) can be merged by policy. Changes to safety, crisis handling, privacy
or the honesty gate always need Jason.
