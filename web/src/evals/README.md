# Prompt evals

Prompts and their strict parsers, tested as code. Runs in the unit suite
(`npx vitest run src/`), so CI runs it on every push. Hermetic: no model call,
no API key.

| Path | What it holds |
|---|---|
| `cases/*.ts` | one prompt input + one model output + what the parser must do with it (`expect.accept` or `expect.reject`) |
| `prompts/<suite>/<case>.txt` | the reviewed prompt each case was written against |
| `prompt-evals.test.ts` | the runner, plus `CONTRACT`: phrases each prompt must keep |

Suites so far: the live-session counsellor turn and the helper's entity proposal.

## When it fails

- **Contract**: a prompt edit removed a rule the parser depends on. Put it back,
  or change the parser and `CONTRACT` together in the same PR.
- **Snapshot**: the prompt text changed. Read the diff, check each case's output
  still makes sense against the new prompt, then run
  `npx vitest run src/evals -u` and commit the updated `prompts/` files.
  CI never writes snapshots, so a missing or stale one stops the build.
- **Parser**: the parser now accepts something it refused, or returns something
  different. That is a behaviour change: fix the parser, or update the case
  and say why in the PR.

## Adding a case

Add an entry to the suite's `cases/*.ts`, run `npx vitest run src/evals -u`
once to write its prompt snapshot, and commit both. Mark `source` honestly:
`"recorded"` only for text copied verbatim from a real model reply to that
exact prompt; everything else is `"hand-written"`. Every case so far is
hand-written.

Not covered here: live-model evals and crisis classifier evals.
