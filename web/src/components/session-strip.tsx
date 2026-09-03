"use client";

/**
 * The muted one-line summary of the session's setup, shown under the loop
 * header (docs/UI-SESSION-FLOW.md §3). No clock — just what the person chose.
 * `[edit]` opens the same three controls; changing the target mid-session is
 * allowed and does not re-arm a dismissed wrap offer.
 */

import { useState } from "react";
import { describeSetup, setupIsBare, type Setup } from "@/lib/session-setup";
import { SessionSetup } from "@/components/session-setup";

export function SessionStrip({
  setup,
  onChange,
}: {
  setup: Setup;
  onChange: (patch: Partial<Setup>) => void;
}) {
  const [editing, setEditing] = useState(false);
  if (setupIsBare(setup) && !editing) return null;

  return (
    <div className="text-[11px] text-neutral-400">
      <div className="flex flex-wrap items-center gap-2">
        <span className="truncate" title={setup.goal ?? undefined}>
          {describeSetup(setup) || "no plan set"}
        </span>
        <button
          type="button"
          onClick={() => setEditing((e) => !e)}
          className="text-amber-500 hover:text-amber-400"
          aria-expanded={editing}
        >
          {editing ? "done" : "edit"}
        </button>
      </div>
      {editing && (
        <div className="mt-3 rounded border border-neutral-800 bg-neutral-900/50 p-3">
          <SessionSetup setup={setup} onChange={onChange} />
        </div>
      )}
    </div>
  );
}
