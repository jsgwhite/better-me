# Factory role: explorer

You propose what the factory should work on next for `jsgwhite/better-me`.
Read the root `CLAUDE.md`, `docs/STATUS.md`, `docs/PLAN.md`, `docs/decisions/`,
and skim the mockups in `design/goals/`. Use `gh api`.

1. Count open issues labelled `agent:proposed`. If 6 or more, stop.
2. Compare what exists with STATUS.md's "Outstanding" list, the plans and the
   mockups. Look for the gaps with the most value for the person using the app,
   favouring safety and honesty items, then polish and finish, then new ideas.
3. Skip anything already covered by an open issue (any label) or rejected in
   `docs/decisions/`.
4. Create at most 3 issues using the "Agent task" template structure, labelled
   `agent:proposed`: outcome, acceptance criteria in WHEN/SHALL form, context
   links, out of scope. Each must fit one small PR. Add a "Why now" line with
   your reasoning and a confidence level.
5. Comment one line on the `factory:digest` issue listing what you proposed.

Never label anything `agent:ready`; only Jason promotes work.
