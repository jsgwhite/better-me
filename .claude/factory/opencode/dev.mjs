#!/usr/bin/env node
// OpenCode worker: does one `agent:ready` + `agent:opencode` issue with a cheap
// OpenCode model and opens a draft PR. Runs on Jason's Mac. See docs/FACTORY.md,
// "OpenCode worker". Model choice lives in router.mjs.
//
// Usage: dev.mjs                      settle finished work, then take up to two issues
//        dev.mjs --dry-run --issue N  do issue N but push, post and record nothing
//        dev.mjs --report             show results so far, by model and task type
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { CODERS, taskType, pickCoder, reviewers, isBenched, offLimits, isInfra, slotsUsed, waitsFor, readResults, resultTag, VALUE } from "./router.mjs";

const REPO = "jsgwhite/better-me";
const OWNER = "jsgwhite";
const DIGEST_ISSUE = 63;
const WIP_LIMIT = 10; // TEMPORARY (2026-12-14): standing limit is 4, see docs/FACTORY.md
const TIMEOUT_MS = 30 * 60_000;
const STALL_MS = 8 * 60_000; // no output for this long: the model has hung
const GATE_TIMEOUT_MS = 10 * 60_000;
const MAX_LINES = 600; // the bigger-PR limit Jason set on 2026-12-11
const HOME = homedir();
const DATA = join(HOME, "Library/Application Support/better-me-factory");
const LOCK = join(DATA, "opencode-dev.lock");
const LOGS = join(HOME, "Library/Logs/better-me-factory/runs");

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const DRY = flag("--dry-run");
const ONLY = args.includes("--issue") ? Number(args[args.indexOf("--issue") + 1]) : null;

// Only what the tools need. No tokens or keys from the calling shell.
const ENV = Object.fromEntries(["HOME", "USER", "LANG", "TMPDIR", "SHELL"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));
ENV.PATH = `/opt/homebrew/bin:/usr/local/bin:${HOME}/.local/bin:${HOME}/.opencode/bin:/usr/bin:/bin:/usr/sbin:/sbin`;
ENV.TERM = "dumb";

const log = (...a) => console.log(new Date().toLocaleString("sv"), ...a);
const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { encoding: "utf8", env: ENV, maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"], ...opts });
// All pages, as one flat list.
const ghList = (path) => JSON.parse(run("gh", ["api", "--paginate", "--slurp", `repos/${REPO}/${path}`])).flat();
const gh = (path, method, body) =>
  JSON.parse(run("gh", ["api", `repos/${REPO}/${path}`, ...(method ? ["-X", method, "--input", "-"] : [])],
    body ? { input: JSON.stringify(body), stdio: ["pipe", "pipe", "pipe"] } : {}) || "null");
const comment = (n, body) => gh(`issues/${n}/comments`, "POST", { body });
const addLabel = (n, l) => gh(`issues/${n}/labels`, "POST", { labels: [l] });
const dropLabel = (n, l) => { try { gh(`issues/${n}/labels/${encodeURIComponent(l)}`, "DELETE", {}); } catch { /* not there */ } };

// ---------- results ----------
// Kept in comments on the PR (or the issue, if there was no PR), so they sit with
// the code review and any agent can read them.
let cache;
const results = () => (cache ??= readResults(ghList("issues/comments?sort=created&direction=asc&per_page=100"), OWNER));

/** Post a result where the work is, and alert Jason if it just benched the model. */
function record(row) {
  const before = results();
  const words = { open: "Waiting for review.", success: "Worked.", rework: "Worked after fixes.", failure: "Did not work.", infra: "Not the model's fault, so not counted." };
  comment(row.pr ?? row.issue, `**OpenCode result:** \`${row.model}\` on **${row.type}** work. ${words[row.outcome]}${row.why ? `\n\nWhy: ${row.why}` : ""}\n\nCost $${row.cost.toFixed(3)}, ${row.mins} min.\n\n${resultTag(row)}`);
  cache = [...before.filter((r) => r.id !== row.id), row];
  if (isBenched(cache, row.model, row.type) && !isBenched(before, row.model, row.type)) {
    const recent = cache.filter((r) => r.model === row.model && r.type === row.type && r.outcome in VALUE).slice(-3);
    comment(DIGEST_ISSUE, `**Model alert:** \`${row.model}\` keeps going wrong on **${row.type}** tasks, so the factory has stopped using it for those for 30 days. Next choice: \`${pickCoder(cache, row.type) ?? "none left, so Claude does them"}\`.\n\n`
      + recent.map((r) => `- #${r.pr ?? r.issue}: ${r.outcome}. ${r.why}`).join("\n"));
    try { run("osascript", ["-e", `display notification ${JSON.stringify(`${row.model} keeps failing ${row.type} tasks`)} with title "better-me factory"`]); } catch { /* no desktop session */ }
  }
}

/** Find out how earlier PRs turned out. */
function settle() {
  for (const row of results().filter((r) => r.outcome === "open")) {
    const pr = gh(`pulls/${row.pr}`);
    if (pr.state === "open") continue;
    const bad = ghList(`issues/${row.pr}/comments?per_page=100`)
      .filter((c) => c.user.login === OWNER && /^\*\*Factory review\*\*/.test(c.body) && /Verdict:\W*Needs changes/i.test(c.body));
    const reason = bad.length ? oneLine(bad[0].body.replace(/[\s\S]*?Needs changes\W*/i, "")) : "";
    if (pr.merged) record({ ...row, outcome: bad.length ? "rework" : "success", why: bad.length ? `Merged after fixes: ${reason}` : "Merged with no changes asked for." });
    else {
      const held = gh(`issues/${row.issue}`).labels.some((l) => l.name === "agent:on-hold");
      record({ ...row, outcome: held ? "infra" : "failure", why: held ? "Put on hold, so not counted." : `Closed without merging. ${reason}` });
    }
    log(`settled PR #${row.pr}`);
  }
}

const oneLine = (s) => s.replace(/\s+/g, " ").trim().slice(0, 300);

// ---------- sandbox ----------
// The model works in a throwaway clone. It can write there and to OpenCode's own
// folders, and cannot read keys, notes or other projects, or use Git's sign-in.
function sandbox(dir) {
  const h = (p) => `(subpath ${JSON.stringify(join(HOME, p))})`;
  return `(version 1)(allow default)
(deny file-write*)
(allow file-write* (subpath ${JSON.stringify(dir)}) (subpath "/private/tmp") (subpath "/private/var/folders") (subpath "/dev")
  ${[".local/share/opencode", ".local/state/opencode", ".cache", ".npm"].map(h).join(" ")})
(deny file-write* (subpath ${JSON.stringify(join(dir, "repo/.git"))}))
(deny file-read* ${[".ssh", ".config/gh", ".aws", ".netrc", ".claude", ".hermes", "Documents", "Desktop", "Downloads", "Developer", "Library/Keychains", "Library/Application Support", "Library/Mobile Documents"].map(h).join(" ")})
(allow file-read* (subpath ${JSON.stringify(dir)}))
(deny process-exec (literal "/usr/bin/security") (literal "/usr/bin/osascript") (regex #"git-credential") (regex #"/gh$"))`;
}

/** Run a command in the sandbox; kills the whole process group at the time limit, or when it goes quiet. */
function boxed(dir, cwd, cmd, a, ms, extraEnv = {}) {
  return new Promise((done) => {
    const p = spawn("/usr/bin/sandbox-exec", ["-p", sandbox(dir), cmd, ...a], { cwd, env: { ...ENV, ...extraEnv }, stdio: ["ignore", "pipe", "pipe"], detached: true });
    let out = "", err = "", timedOut = false, stalled = false, quiet;
    const hush = () => { clearTimeout(quiet); quiet = setTimeout(() => { stalled = true; stop(); }, STALL_MS); };
    hush();
    p.stdout.on("data", (d) => { out += d; hush(); });
    p.stderr.on("data", (d) => (err += d));
    const stop = () => { try { process.kill(-p.pid, "SIGKILL"); } catch { /* gone */ } };
    const t = setTimeout(() => { timedOut = true; stop(); }, ms);
    p.on("error", (e) => { clearTimeout(t); clearTimeout(quiet); done({ code: 1, out, err: String(e), timedOut, stalled }); });
    p.on("close", (code) => { clearTimeout(t); clearTimeout(quiet); stop(); done({ code, out, err, timedOut, stalled }); });
  });
}

const OPENCODE_CONFIG = JSON.stringify({
  share: "disabled",
  permission: { edit: "allow", bash: { "*": "allow", "git push*": "deny", "gh *": "deny" }, webfetch: "deny", external_directory: "deny" },
});

// ---------- the work ----------
const prompt = (issue, comments) => `You are implementing one GitHub issue in this repository. Work in the current folder.

First read CLAUDE.md, web/AGENTS.md and any docs the issue names. Follow the product rules in CLAUDE.md.
- Do what the issue asks and nothing more. Keep the change under ${MAX_LINES} lines. Add or update tests.
- Never weaken, skip or delete a test to make it pass.
- Do not touch .github/, .claude/, CLAUDE.md, docs/FACTORY.md, package.json, the lockfile, the schema file, or anything about crisis support or the disclaimer. If the issue needs that, change nothing and say why.
- Dependencies are installed. Before finishing, run from web/: npx tsc --noEmit; node scripts/check-honesty.mjs; npx vitest run src/
- Do not commit or push. Ignore the repo's rules about branches, labels and pull requests: that is handled for you.

When done, reply with a short plain summary: what changed, any decisions you made and why, and what a reviewer should check.

== Issue #${issue.number}: ${issue.title} ==
${issue.body}
${comments ? `\n== Comments from the owner, oldest first. Later ones win. ==\n${comments}` : ""}`;

async function work(issue) {
  const type = taskType(issue);
  const model = pickCoder(results(), type);
  if (!model) {
    log(`#${issue.number}: every coder is benched for ${type} work`);
    if (!DRY) { dropLabel(issue.number, "agent:opencode"); comment(issue.number, `**OpenCode worker:** every coding model has been going wrong on **${type}** work, so this goes to the Claude worker.`); }
    return;
  }
  log(`#${issue.number} (${type}): using ${model}`);

  const comments = ghList(`issues/${issue.number}/comments?per_page=100`)
    .filter((c) => c.user.login === OWNER && !/^Picked up by|^\*\*OpenCode /.test(c.body)).map((c) => c.body).join("\n---\n");
  const slug = issue.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "");
  const branch = `claude/${issue.number}-${slug}`;
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "bm-dev-")));
  const repo = join(dir, "repo");
  // Never run hooks from a folder a model has written to.
  const git = (...a) => run("git", ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", "-C", repo, ...a]);

  if (!DRY) { addLabel(issue.number, "agent:in-progress"); dropLabel(issue.number, "agent:ready"); comment(issue.number, `Picked up by the OpenCode worker (\`${model}\`, chosen for **${type}** work).`); }
  const base = { id: `${issue.number}-${Date.now()}`, ts: Date.now(), issue: issue.number, type, model, cost: 0, mins: 0 };

  /** Hand the issue back: to Claude, or to the queue if OpenCode itself was the problem. */
  const giveUp = async (outcome, why) => {
    log(`#${issue.number}: ${outcome}. ${why}`);
    if (DRY) return;
    addLabel(issue.number, "agent:ready"); dropLabel(issue.number, "agent:in-progress");
    if (outcome !== "infra") dropLabel(issue.number, "agent:opencode");
    // Trouble with OpenCode itself is only logged: it would repeat every run.
    if (outcome === "infra") return;
    comment(issue.number, `**OpenCode worker:** \`${model}\` did not finish this, so it goes to the Claude worker instead.`);
    record({ ...base, outcome, why });
  };

  try {
    run("git", ["clone", "-q", "--depth", "1", `https://github.com/${REPO}.git`, repo]);
    git("checkout", "-q", "-b", branch);
    const ci = await boxed(dir, join(repo, "web"), "npm", ["ci", "--no-audit", "--no-fund"], GATE_TIMEOUT_MS);
    if (ci.code !== 0) return await giveUp("infra", `npm ci failed: ${oneLine(ci.err)}`);

    const start = Date.now();
    const r = await boxed(dir, repo, "opencode", ["run", "-m", model, "--format", "json", prompt(issue, comments)], TIMEOUT_MS, { OPENCODE_CONFIG_CONTENT: OPENCODE_CONFIG });
    base.mins = Math.ceil((Date.now() - start) / 60_000);
    mkdirSync(LOGS, { recursive: true });
    const runLog = join(LOGS, `${new Date().toISOString().replace(/[:.]/g, "")}-dev${issue.number}.jsonl`);
    writeFileSync(runLog, r.out + r.err);
    const events = r.out.split("\n").flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
    base.cost = events.reduce((s, e) => s + (e.type === "step_finish" ? (e.part?.cost ?? 0) : 0), 0);
    const lastStep = events.findLastIndex((e) => e.type === "step_start");
    const summary = events.slice(Math.max(0, lastStep)).filter((e) => e.type === "text").map((e) => e.part.text).join("\n").trim();
    const errors = events.filter((e) => e.type === "error").map((e) => JSON.stringify(e.error ?? e)).join(" ") + r.err;
    log(`#${issue.number}: ${base.mins} min, $${base.cost.toFixed(3)}, log ${runLog}`);

    // No model call finished at all: that is OpenCode (cap, sign-in, network), not the model.
    const answered = events.some((e) => e.type === "step_finish");
    if (!answered || (r.code !== 0 && !r.timedOut && isInfra(errors))) return await giveUp("infra", `OpenCode gave no result (exit ${r.code}): ${oneLine(errors) || "no output, which usually means the weekly cap"}`);
    // A hang is the provider's doing, not the model's: try again next run.
    if (r.stalled) return await giveUp("infra", `OpenCode went quiet for ${STALL_MS / 60_000} minutes, so it was stopped.`);
    if (r.timedOut) return await giveUp("failure", `Ran out of time after ${base.mins} minutes.`);
    if (r.code !== 0) return await giveUp("failure", `OpenCode stopped with an error: ${oneLine(errors)}`);

    git("add", "-A");
    const files = git("diff", "--cached", "--name-only").split("\n").filter(Boolean);
    const lines = git("diff", "--cached", "--numstat").split("\n").filter(Boolean).reduce((s, l) => s + l.split("\t").slice(0, 2).reduce((a, n) => a + (Number(n) || 0), 0), 0);
    if (!files.length) return await giveUp("failure", `Changed nothing. It said: ${oneLine(summary)}`);
    const banned = offLimits(files);
    if (banned.length) return await giveUp("failure", `Changed files it may not touch: ${banned.join(", ")}.`);
    if (lines > MAX_LINES * 1.5) return await giveUp("failure", `Too big: ${lines} changed lines.`);

    // Never take the model's word for it. These run code it wrote, so they stay in the sandbox.
    for (const [name, cmd, a] of [["Type check", "npx", ["tsc", "--noEmit"]], ["Honesty gate", "node", ["scripts/check-honesty.mjs"]], ["Unit tests", "npx", ["vitest", "run", "src/"]]]) {
      const g = await boxed(dir, join(repo, "web"), cmd, a, GATE_TIMEOUT_MS);
      if (g.code !== 0) return await giveUp("failure", `${name} failed: ${oneLine((g.out + g.err).split("\n").filter((l) => /error|fail|✗|×|banned/i.test(l)).slice(0, 4).join(" | ") || "no error text")}`);
    }

    const body = `## Summary

${summary || "The model gave no summary."}

Closes #${issue.number}

## Decisions

The summary above is the model's own account.

OpenCode coder: \`${model}\`

## Risks

Written by a cheaper model through the OpenCode worker. ${files.length} files, ${lines} changed lines. Not for auto-merge.

## How to verify

Type check, honesty gate and unit tests passed on Jason's Mac. End-to-end tests run in CI. This run took ${base.mins} min and $${base.cost.toFixed(3)}.`;
    if (DRY) { console.log(`----- DRY RUN: would open a PR from ${branch} -----\n${body}\n\n${git("diff", "--cached", "--stat")}`); return; }

    git("commit", "-q", "-m", `${issue.title} (#${issue.number})`, "-m", `Written by ${model} through the OpenCode worker.`);
    git("push", "-q", "origin", `HEAD:refs/heads/${branch}`);
    const pr = gh("pulls", "POST", { title: issue.title, head: branch, base: "main", body, draft: true });
    addLabel(issue.number, "agent:done"); dropLabel(issue.number, "agent:in-progress");
    record({ ...base, outcome: "open", pr: pr.number, why: "" });
    log(`opened ${pr.html_url}`);
  } catch (e) {
    // Our own plumbing broke, so don't blame the model.
    await giveUp("infra", `The worker script hit an error: ${oneLine(e.message)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const tried = new Set(); // never repeat an issue within one run
/** True if the issue waits for an open issue, or says it waits without naming one. */
function waiting(i) {
  const on = waitsFor(i.body);
  const open = on?.filter((n) => gh(`issues/${n}`).state === "open");
  if (on && !open.length) return false;
  log(`#${i.number} waits for ${on ? open.map((n) => `#${n}`).join(", ") : "something it doesn't name"}, so skipped`);
  return true;
}
function nextIssue() {
  const tidy = (i) => ({ number: i.number, title: i.title, body: i.body ?? "", owner: i.user.login, labels: i.labels.map((l) => l.name) });
  if (ONLY) return tidy(gh(`issues/${ONLY}`));
  const used = slotsUsed(ghList("pulls?state=open&per_page=100"));
  if (used + 0.5 > WIP_LIMIT) { log(`${used} of ${WIP_LIMIT} slots used, so nothing new`); return null; }
  const rank = (i) => [1, 2, 3].find((n) => i.labels.includes(`priority:${n}`)) ?? 3;
  return ghList("issues?state=open&labels=agent:ready,agent:opencode&per_page=100").filter((i) => !i.pull_request).map(tidy)
    // The repo is public: never run instructions written by anyone else.
    .filter((i) => i.owner === OWNER && !i.labels.includes("agent:in-progress") && !tried.has(i.number) && !waiting(i))
    .sort((a, b) => rank(a) - rank(b) || a.number - b.number)[0] ?? null;
}

async function main() {
  mkdirSync(DATA, { recursive: true });
  const clash = reviewers(readFileSync(new URL("./review.sh", import.meta.url), "utf8")).filter((m) => CODERS.includes(m));
  if (clash.length) throw new Error(`${clash.join(", ")} is set to both write and review code`);
  if (flag("--report")) {
    const groups = Object.groupBy(results(), (r) => `${r.type.padEnd(6)} ${r.model}`);
    for (const [k, rows] of Object.entries(groups).sort()) {
      const n = (o) => rows.filter((r) => r.outcome === o).length;
      console.log(`${k}: ${n("success")} good, ${n("rework")} needed fixes, ${n("failure")} failed, ${n("open")} open, $${rows.reduce((s, r) => s + r.cost, 0).toFixed(2)}${isBenched(rows, rows[0].model, rows[0].type) ? "  BENCHED" : ""}`);
      for (const r of rows.filter((x) => x.outcome === "failure" || x.outcome === "rework")) console.log(`    #${r.issue}: ${r.why}`);
    }
    return;
  }
  if (ONLY && !DRY) throw new Error("--issue needs --dry-run");
  if (!DRY) {
    try { if (existsSync(LOCK)) { process.kill(Number(readFileSync(LOCK, "utf8")), 0); return log("another run is still going"); } } catch { /* stale lock */ }
    writeFileSync(LOCK, String(process.pid));
  }
  try {
    if (!DRY) settle();
    for (let n = 0; n < (DRY ? 1 : 2); n++) {
      const issue = nextIssue();
      if (!issue) { log("nothing to do"); break; }
      tried.add(issue.number);
      await work(issue);
    }
  } finally { if (!DRY) rmSync(LOCK, { force: true }); }
}
await main();
