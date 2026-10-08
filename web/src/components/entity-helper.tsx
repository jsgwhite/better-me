"use client";

/**
 * Natural-language helper: type a sentence, get PROPOSED goals / todos /
 * habits as cards. A model's proposal is only a proposal — nothing is written
 * until the person presses Create on that card, which calls the same server
 * actions as the ordinary forms. Discard writes nothing.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { addGoal, addTodo } from "@/app/plans/actions";
import { createHabit } from "@/app/goals/actions";
import { CRISIS_LINE } from "@/lib/counsellor-reflections";
import type { EntityProposal, ProposedItem, KnownGoal, KnownHabit } from "@/lib/entity-proposal";
import type { ValueKind } from "@/lib/measurements";

type Reply = EntityProposal & { known: { goals: KnownGoal[]; habits: KnownHabit[] } };
type Status = "pending" | "created" | "discarded";

const REASONS: Record<string, string> = {
  no_key: "No model is configured for this app yet.",
  too_short: "Say a little more.",
  too_long: "That is too long for the helper — try a shorter note.",
  no_valid: "The helper's answer could not be used.",
};
const KINDS: { id: ValueKind; label: string }[] = [
  { id: "bool", label: "Yes / no" },
  { id: "count", label: "A count" },
  { id: "quantity", label: "An amount" },
  { id: "duration", label: "A length of time" },
  { id: "rating", label: "A 0–10 rating" },
];
const field =
  "w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 focus:border-neutral-600 focus:outline-none";
const btn = "rounded bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-100 hover:bg-neutral-700 disabled:opacity-50";
const primary = "rounded bg-amber-700 px-3 py-1.5 text-xs font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50";

export function EntityHelper({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [crisis, setCrisis] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);
  const [edits, setEdits] = useState<Record<string, Partial<{ text: string; date: string; valueKind: ValueKind | "" }>>>({});
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [created, setCreated] = useState<Record<string, string>>({});
  const [cardError, setCardError] = useState<Record<string, string>>({});
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    area.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function propose() {
    setBusy(true);
    setMessage(null);
    setCrisis(false);
    setReply(null);
    setEdits({});
    setStatus({});
    setCreated({});
    setCardError({});
    try {
      const res = await fetch("/api/entity-proposal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = (await res.json()) as Reply & { rejected?: boolean; reason?: string };
      if (data.rejected) {
        if (data.reason === "distress") setCrisis(true);
        else setMessage(REASONS[data.reason ?? ""] ?? "The helper's answer could not be used; nothing was saved.");
      } else {
        setReply(data);
      }
    } catch {
      setMessage("The helper could not be reached; nothing was saved.");
    } finally {
      setBusy(false);
    }
  }

  const nameOfGoal = (id: string) =>
    reply?.known.goals.find((g) => g.id === id)?.statement ??
    (reply?.items.find((i) => i.ref === id && i.kind === "goal") as { statement?: string } | undefined)?.statement ??
    id;
  const nameOfHabit = (id: string) =>
    reply?.known.habits.find((h) => h.id === id)?.name ??
    (reply?.items.find((i) => i.ref === id && i.kind === "habit") as { name?: string } | undefined)?.name ??
    id;

  const isNew = (ref: string) => !!reply?.items.some((i) => i.ref === ref);
  const depsOf = (it: ProposedItem): string[] =>
    it.kind === "habit" ? [] : [...(it.kind === "todo" && it.goalRef ? [it.goalRef] : []), ...it.habitRefs].filter(isNew);
  const waiting = (it: ProposedItem) => depsOf(it).filter((d) => (status[d] ?? "pending") === "pending");
  const resolve = (id: string): string | null =>
    isNew(id) ? (status[id] === "created" ? created[id] : null) : id;

  async function create(it: ProposedItem) {
    const e = edits[it.ref] ?? {};
    setCardError((c) => ({ ...c, [it.ref]: "" }));
    let r;
    if (it.kind === "habit") {
      const vk = (e.valueKind ?? it.valueKind) as ValueKind | "" | null;
      if (!vk) return setCardError((c) => ({ ...c, [it.ref]: "choose what kind of habit this is" }));
      r = await createHabit({ name: (e.text ?? it.name).trim(), valueKind: vk, evaluation: "none" });
    } else if (it.kind === "goal") {
      const metricIds = it.habitRefs.map(resolve).filter((x): x is string => !!x);
      r = await addGoal({ statement: e.text ?? it.statement, targetDate: (e.date ?? it.targetDate) || null, metricIds });
    } else {
      const metricIds = it.habitRefs.map(resolve).filter((x): x is string => !!x);
      const goalId = it.goalRef ? resolve(it.goalRef) : null;
      r = await addTodo({ title: e.text ?? it.title, dueOn: (e.date ?? it.dueOn) || null, goalId, metricIds });
    }
    if (!r.saved || !r.id) return setCardError((c) => ({ ...c, [it.ref]: r.reason ?? "that did not save" }));
    setCreated((c) => ({ ...c, [it.ref]: r.id as string }));
    setStatus((s) => ({ ...s, [it.ref]: "created" }));
    router.refresh();
  }

  const set = (ref: string, patch: object) => setEdits((e) => ({ ...e, [ref]: { ...e[ref], ...patch } }));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-[10vh]">
      <div role="dialog" aria-modal="true" aria-label="Ask the helper" className="max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-lg border border-neutral-700 bg-neutral-900 p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <p className="text-sm text-neutral-300">
            Describe a goal, todo or habit in your own words. The helper only proposes — nothing is saved until you press
            Create on a card.
          </p>
          <button className={btn} onClick={onClose}>Close</button>
        </div>
        <textarea
          ref={area}
          aria-label="What do you want to set up?"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. a todo to ring the dentist by 12 Oct, and track flossing daily"
          className={field}
        />
        <div className="mt-2 flex items-center gap-3">
          <button className={primary} disabled={busy || text.trim().length === 0} onClick={propose}>
            {busy ? "Thinking…" : "Propose"}
          </button>
          {message && <p role="status" className="text-xs text-neutral-300">{message}</p>}
        </div>

        {crisis && <p role="status" className="mt-4 rounded border border-red-900/60 bg-red-950/40 p-3 text-sm text-red-200">{CRISIS_LINE}</p>}

        {reply && (
          <div className="mt-5 space-y-3">
            <p className="text-[11px] text-neutral-400">Proposed by a model from your words. Check each card before creating it.</p>
            {reply.items.length === 0 && <p className="text-sm text-neutral-300">The helper proposed nothing.</p>}
            {reply.items.map((it) => {
              const st = status[it.ref] ?? "pending";
              const e = edits[it.ref] ?? {};
              const wait = waiting(it);
              return (
                <div key={it.ref} data-testid="proposal-card" className="rounded-md border border-neutral-800 bg-neutral-950 p-3">
                  <p className="mb-2 text-[11px] uppercase tracking-widest text-neutral-400">{it.kind}</p>
                  {st === "pending" ? (
                    <div className="space-y-2">
                      <input
                        aria-label={`${it.kind} text`}
                        className={field}
                        value={e.text ?? (it.kind === "goal" ? it.statement : it.kind === "todo" ? it.title : it.name)}
                        onChange={(ev) => set(it.ref, { text: ev.target.value })}
                      />
                      {it.kind !== "habit" && (
                        <label className="block text-xs text-neutral-400">
                          {it.kind === "goal" ? "Target date" : "Due"}
                          {(e.date ?? (it.kind === "goal" ? it.targetDate : it.dueOn)) ? "" : " — not set"}
                          <input
                            type="date"
                            className={`${field} mt-1`}
                            value={e.date ?? (it.kind === "goal" ? it.targetDate : it.dueOn) ?? ""}
                            onChange={(ev) => set(it.ref, { date: ev.target.value })}
                          />
                        </label>
                      )}
                      {it.kind === "habit" && (
                        <label className="block text-xs text-neutral-400">
                          Kind of habit
                          <select
                            className={`${field} mt-1`}
                            value={e.valueKind ?? it.valueKind ?? ""}
                            onChange={(ev) => set(it.ref, { valueKind: ev.target.value })}
                          >
                            <option value="">Choose…</option>
                            {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                          </select>
                        </label>
                      )}
                      {it.kind !== "habit" && (it.habitRefs.length > 0 || (it.kind === "todo" && it.goalRef)) && (
                        <p className="text-xs text-neutral-400">
                          {it.kind === "todo" && it.goalRef && <>Under goal: {nameOfGoal(it.goalRef)}. </>}
                          {it.habitRefs.length > 0 && <>Habits: {it.habitRefs.map(nameOfHabit).join(", ")}.</>}
                          {wait.length > 0 && <> Waiting on: {wait.map((w) => `${w} (not yet created)`).join(", ")}.</>}
                        </p>
                      )}
                      {cardError[it.ref] && <p role="alert" className="text-xs text-red-400">{cardError[it.ref]}</p>}
                      <div className="flex gap-2">
                        <button className={primary} disabled={wait.length > 0} onClick={() => create(it)}>Create</button>
                        <button className={btn} onClick={() => setStatus((s) => ({ ...s, [it.ref]: "discarded" }))}>Discard</button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-neutral-300">{st === "created" ? "Created." : "Discarded — nothing was saved."}</p>
                  )}
                </div>
              );
            })}
            {reply.questions.length > 0 && (
              <div className="text-sm text-neutral-300">
                <p className="text-xs text-neutral-400">The helper wasn&apos;t sure about:</p>
                <ul className="list-disc pl-5">{reply.questions.map((q) => <li key={q}>{q}</li>)}</ul>
              </div>
            )}
            {reply.notes.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-neutral-400">{reply.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
