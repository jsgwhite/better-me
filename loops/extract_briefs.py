#!/usr/bin/env python3
"""
extract_briefs.py — pull subagent research out of the delegation cache safely.

WHY THIS EXISTS
---------------
The naive one-liner is:

    f = sorted(glob(f"subagent-summary-{i}-*.txt"))[-1]

That is WRONG and it silently destroyed work. Subagent summaries are indexed
by their position WITHIN a batch (0,1,2...), not globally — so the second
batch's task-0 file sorts newer than the first batch's task-0 file. Extracting
batch 2 with the same index map overwrote two completed research briefs with
different content. Same byte count in the log was the only clue.

Rules encoded here:
  1. Address files by TIMESTAMP, never by index alone.
  2. Refuse to overwrite an existing file whose content differs, unless --force.
  3. Report a content hash so duplicates are visible immediately.

Usage:
    python3 loops/extract_briefs.py --list
    python3 loops/extract_briefs.py --stamp 225507_701894 --out cbt-session-structure.md
    python3 loops/extract_briefs.py --verify
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from datetime import datetime
from pathlib import Path

CACHE = Path.home() / ".hermes/cache/delegation"
RESEARCH = Path(__file__).resolve().parent.parent / "research"


def summaries() -> list[Path]:
    return sorted(CACHE.glob("subagent-summary-*.txt"), key=lambda p: p.stat().st_mtime)


def body(p: Path) -> str:
    raw = p.read_text(errors="ignore")
    m = re.search(r"\{.*\}", raw, re.S)
    if m:
        try:
            return json.loads(m.group(0))["markdown"]
        except Exception:
            pass
    return raw


def digest(text: str) -> str:
    return hashlib.md5(text.encode()).hexdigest()[:8]


def cmd_list() -> None:
    print(f"{'file':<48} {'size':>7} {'md5':>9}  modified            first line")
    for p in summaries():
        t = body(p)
        when = datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d %H:%M")
        head = t.splitlines()[0][:44] if t.strip() else "(empty)"
        print(f"{p.name:<48} {len(t):>7} {digest(t):>9}  {when}  {head}")


def cmd_extract(stamp: str, out: str, force: bool) -> None:
    hits = [p for p in summaries() if stamp in p.name]
    if not hits:
        raise SystemExit(f"no cached summary matching {stamp!r} — run --list")
    if len(hits) > 1:
        raise SystemExit(f"{stamp!r} is ambiguous: {[p.name for p in hits]}")
    text = body(hits[0])
    target = RESEARCH / out
    if target.exists():
        existing = target.read_text()
        if existing == text:
            print(f"unchanged: {out}")
            return
        if not force:
            raise SystemExit(
                f"REFUSING to overwrite {out} — on-disk md5={digest(existing)} "
                f"differs from incoming md5={digest(text)}. Pass --force if intended."
            )
    target.write_text(text)
    print(f"wrote {out}  {len(text)} chars  md5={digest(text)}")


def cmd_verify() -> None:
    """Fail loudly if two research files share content — the exact bug above."""
    seen: dict[str, list[str]] = {}
    for f in sorted(RESEARCH.glob("*.md")):
        seen.setdefault(digest(f.read_text()), []).append(f.name)
    dupes = {h: v for h, v in seen.items() if len(v) > 1}
    for h, names in dupes.items():
        print(f"DUPLICATE CONTENT ({h}): {names}")
    if dupes:
        raise SystemExit(f"{len(dupes)} duplicated brief(s) — a bad extraction overwrote work")
    print(f"ok: {len(seen)} briefs, all distinct")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--verify", action="store_true")
    ap.add_argument("--stamp")
    ap.add_argument("--out")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()

    if a.list:
        cmd_list()
    elif a.verify:
        cmd_verify()
    elif a.stamp and a.out:
        cmd_extract(a.stamp, a.out, a.force)
    else:
        ap.print_help()
