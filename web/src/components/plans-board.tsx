"use client";

/**
 * Goals — one basic screen. Ongoing goals are the long-term things;
 * short-term goals are the next concrete things (stored as Task rows, the
 * former "todos"; the UI no longer says todo). Either may link to any number of habits
 * (zero is fine). A link is association only: nothing here completes, scores
 * or rolls up anything from a linked habit.
 *
 * Adding: one form. Option buttons pick the horizon (short-term saves a Task,
 * long-term a Goal) and whether there is a date; the date input appears only
 * for "By a date" (#72).
 *
 * Nothing is written until a deliberate button press, and every result —
 * including "read-only" — is shown as the server reported it.
 */
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addGoal,
  addTodo,
  removeGoal,
  removeTodo,
  setGoalHabits,
  setTodoHabits,
  setTodoDone,
  type PlanResult,
} from "@/app/plans/actions";
import {
  dayShort,
  dueText,
  GOAL_FILTERS,
  localDay,
  matchesGoalFilter,
  splitTodos,
  checkHorizon,
  dateLabel,
  DATE_CHOICES,
  HORIZONS,
  type GoalActivity,
  type GoalFilter,
  type DateChoice,
  type Horizon,
} from "@/lib/plans";
import type { Goal, Metric, Task } from "@/lib/measurements";

interface Props {
  goals: Goal[];
  tasks: Task[];
  habits: Pick<Metric, "id" | "name">[];
  goalHabits: Record<string, string[]>;
  taskHabits: Record<string, string[]>;
  todayIso: string;
  /** Per goal id, worked out on the server by goalActivity (#74). */
  activity: Record<string, GoalActivity>;
}

const STATE_LABEL: Record<GoalActivity["state"], string> = {
  active: "Active",
  quiet: "Going quiet",
  resting: "Resting",
};

/** When the goal was added and last changed, or that it is not known. */
function goalDates(g: Goal): string {
  if (!g.createdAt && !g.updatedAt) return "Added before dates were kept.";
  const added = g.createdAt ? `Added ${dayShort(localDay(g.createdAt))}` : "Added before dates were kept";
  const changedOn = g.updatedAt ? localDay(g.updatedAt) : null;
  const sameDay = g.createdAt && changedOn === localDay(g.createdAt);
  return changedOn && !sameDay ? `${added} · last changed ${dayShort(changedOn)}.` : `${added}.`;
}

function HabitPicker({
  habits,
  selected,
  onChange,
}: {
  habits: Props["habits"];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  if (habits.length === 0) {
    return <p className="text-xs text-neutral-400">No habits recorded yet, so there is nothing to link.</p>;
  }
  return (
    <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
      <legend className="mb-1 text-xs text-neutral-400">Habits (optional)</legend>
      {habits.map((h) => (
        <label key={h.id} className="flex items-center gap-1.5 text-sm text-neutral-300">
          <input
            type="checkbox"
            className="accent-amber-600"
            checked={selected.includes(h.id)}
            onChange={(e) =>
              onChange(e.target.checked ? [...selected, h.id] : selected.filter((x) => x !== h.id))
            }
          />
          {h.name}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * One choice shown as a row of option buttons: real radio inputs (keyboard
 * and screen readers get a radio group), styled as buttons.
 */
function OptionButtons<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-xs text-neutral-400">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={`cursor-pointer rounded border px-3 py-1.5 text-xs font-medium focus-within:ring-2 focus-within:ring-amber-500 ${
              value === o.value
                ? "border-amber-600 bg-amber-900/40 text-amber-50"
                : "border-neutral-800 bg-neutral-900 text-neutral-300 hover:bg-neutral-800"
            }`}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const field =
  "w-full rounded-md border border-neutral-800 bg-neutral-950 px-3 py-2 text-sm text-neutral-100 placeholder:text-neutral-600 focus:border-neutral-600 focus:outline-none";
const btn =
  "rounded bg-neutral-800 px-3 py-1.5 text-xs font-medium text-neutral-100 hover:bg-neutral-700 disabled:opacity-50";
const primary =
  "rounded bg-amber-700 px-3 py-1.5 text-xs font-medium text-amber-50 hover:bg-amber-600 disabled:opacity-50";

export function PlansBoard({ goals, tasks, habits, goalHabits, taskHabits, todayIso, activity }: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [horizon, setHorizon] = useState<Horizon>("long");
  const [when, setWhen] = useState<DateChoice>("none");
  const [editing, setEditing] = useState<string | null>(null);
  const [goalFilter, setGoalFilter] = useState<GoalFilter>("all");
  // One predicate for the counts, the empty state and the list: a goal with no
  // worked-out activity shows only under All.
  const inFilter = (id: string, f: GoalFilter) =>
    activity[id] ? matchesGoalFilter(activity[id], f) : f === "all";
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const [text, setText] = useState("");
  const [date, setDate] = useState("");
  const [goalId, setGoalId] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [draftLinks, setDraftLinks] = useState<string[]>([]);

  const habitName = new Map(habits.map((h) => [h.id, h.name]));
  const { open, done } = splitTodos(tasks);

  function act(fn: () => Promise<PlanResult>, after?: () => void) {
    setError(null);
    start(async () => {
      const r = await fn();
      if (!r.saved) {
        setError(r.reason ?? "that did not save");
        return;
      }
      after?.();
      router.refresh();
    });
  }

  function resetForm() {
    // A refusal belongs to the form it was about: closing or reopening the
    // form must not leave it on screen.
    setError(null);
    setAdding(false);
    setHorizon("long");
    setWhen("none");
    setText("");
    setDate("");
    setGoalId("");
    setPicked([]);
  }

  const chips = (ids: string[] | undefined) =>
    ids && ids.length > 0 ? (
      <span className="text-[11px] text-neutral-400">
        Habits: {ids.map((i) => habitName.get(i) ?? "(removed)").join(", ")}
      </span>
    ) : (
      <span className="text-[11px] text-neutral-400">No habits linked.</span>
    );

  const editor = (key: string, current: string[], save: (ids: string[]) => Promise<PlanResult>) =>
    editing === key && (
      <div className="mt-2 space-y-2 rounded-md border border-neutral-800 bg-neutral-900 p-3">
        <HabitPicker habits={habits} selected={draftLinks} onChange={setDraftLinks} />
        <div className="flex gap-2">
          <button className={primary} disabled={pending} onClick={() => act(() => save(draftLinks), () => setEditing(null))}>
            Save links
          </button>
          <button className={btn} onClick={() => setEditing(null)}>Cancel</button>
        </div>
      </div>
    );

  const editBtn = (key: string, current: string[]) => (
    <button
      className="text-[11px] text-amber-500 underline hover:text-amber-400"
      onClick={() => {
        setDraftLinks(current);
        setEditing(editing === key ? null : key);
      }}
    >
      Change habits
    </button>
  );

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap gap-2">
        <button className={primary} onClick={() => { resetForm(); setAdding(true); }}>Add a goal</button>
      </div>

      {adding && (
        <form
          className="space-y-3 rounded-lg border border-neutral-800 bg-neutral-950 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            // The goal itself first, so one missing field gets one message
            // (same wording and rule as checkGoal/checkTodo, which still gate
            // on the server).
            if (!text.trim()) {
              setError("say what the goal is");
              return;
            }
            const h = checkHorizon({ horizon, when, date });
            if (!h.ok) {
              setError(h.reason);
              return;
            }
            const day = h.value.date;
            act(
              () =>
                h.value.horizon === "long"
                  ? addGoal({ statement: text, targetDate: day, metricIds: picked })
                  : addTodo({ title: text, dueOn: day, goalId: goalId || null, metricIds: picked }),
              resetForm,
            );
          }}
        >
          <label className="block text-xs text-neutral-400">
            Goal
            <input className={`${field} mt-1`} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <OptionButtons legend="How far out" name="horizon" options={HORIZONS} value={horizon} onChange={(v) => { setError(null); setHorizon(v); }} />
          <OptionButtons legend="Date" name="when" options={DATE_CHOICES} value={when} onChange={(v) => { setError(null); setWhen(v); }} />
          {/* Announced when it appears, so choosing By a date is not silent
              for someone using a screen reader. */}
          <div aria-live="polite">
            {when === "date" && (
              <label className="block text-xs text-neutral-400">
                {dateLabel(horizon)}
                <input type="date" className={`${field} mt-1`} value={date} onChange={(e) => setDate(e.target.value)} />
              </label>
            )}
          </div>
          {horizon === "short" && goals.length > 0 && (
            <label className="block text-xs text-neutral-400">
              Under an ongoing goal (optional)
              <select className={`${field} mt-1`} value={goalId} onChange={(e) => setGoalId(e.target.value)}>
                <option value="">No goal</option>
                {goals.map((g) => (
                  <option key={g.id} value={g.id}>{g.statement}</option>
                ))}
              </select>
            </label>
          )}
          <HabitPicker habits={habits} selected={picked} onChange={setPicked} />
          <div className="flex gap-2">
            <button type="submit" className={primary} disabled={pending}>Save</button>
            <button type="button" className={btn} onClick={resetForm}>Cancel</button>
          </div>
        </form>
      )}

      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}

      <section aria-labelledby="ongoing">
        <h2 id="ongoing" className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Ongoing goals
        </h2>
        {goals.length > 0 && (
          <div className="mb-3 space-y-1">
            <div role="group" aria-label="Show goals" className="flex flex-wrap gap-2">
              {GOAL_FILTERS.map((f) => {
                const count = goals.filter((g) => inFilter(g.id, f.value)).length;
                return (
                  <button
                    key={f.value}
                    type="button"
                    aria-pressed={goalFilter === f.value}
                    onClick={() => setGoalFilter(f.value)}
                    className={`rounded border px-3 py-1 text-xs ${
                      goalFilter === f.value
                        ? "border-amber-600 bg-amber-900/40 text-amber-50"
                        : "border-neutral-800 bg-neutral-900 text-neutral-300 hover:bg-neutral-800"
                    }`}
                  >
                    {f.label} ({count})
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-neutral-400">
              Going quiet: nothing logged on its habits, and no change to the goal, for over 14 days, or its target
              date passed in the last 14 days. Resting: over 30 days, or the target date passed more than 14 days
              ago. Logging a linked habit or changing the goal makes it active again, except when its target date has
              passed: then only moving the date does.
            </p>
          </div>
        )}
        {goals.length === 0 ? (
          <p className="text-sm text-neutral-400">No goals recorded.</p>
        ) : !goals.some((g) => inFilter(g.id, goalFilter)) ? (
          <p className="text-sm text-neutral-400">
            {goalFilter === "no_habit"
              ? "Every goal has a habit linked."
              : `No goals are ${goalFilter === "quiet" ? "going quiet" : "resting"}.`}
          </p>
        ) : (
          <ul className="space-y-3">
            {goals.filter((g) => inFilter(g.id, goalFilter)).map((g) => {
              const n = tasks.filter((t) => t.goalId === g.id).length;
              const a = activity[g.id];
              const tone =
                a?.state === "quiet"
                  ? "border-amber-800/70 bg-amber-950/20"
                  : a?.state === "resting"
                    ? "border-neutral-800 bg-neutral-950 opacity-70"
                    : "border-neutral-800 bg-neutral-950";
              return (
                <li key={g.id} className={`rounded-lg border p-4 ${tone}`}>
                  <p className="text-[15px] font-medium text-neutral-100">{g.statement}</p>
                  {g.targetDate && <p className="text-xs text-neutral-400">Target {dayShort(g.targetDate)}</p>}
                  {a && (
                    <p className="text-xs text-neutral-300">
                      <span className="font-medium">{STATE_LABEL[a.state]}</span> · {a.why}.
                    </p>
                  )}
                  {a?.noHabit && (
                    <p className="text-xs text-amber-400">
                      No habit linked, so nothing you log shows up here. Link one to track it.
                    </p>
                  )}
                  <p className="text-[11px] text-neutral-400">{goalDates(g)}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-3">
                    {chips(goalHabits[g.id])}
                    {editBtn(`g:${g.id}`, goalHabits[g.id] ?? [])}
                    {confirmDel === `g:${g.id}` ? (
                      <span className="flex items-center gap-2 text-[11px] text-neutral-300">
                        {n > 0 ? `Also deletes ${n} short-term goal${n === 1 ? "" : "s"}.` : "Delete this goal?"}
                        <button className={btn} disabled={pending} onClick={() => act(() => removeGoal(g.id), () => setConfirmDel(null))}>Delete</button>
                        <button className={btn} onClick={() => setConfirmDel(null)}>Keep</button>
                      </span>
                    ) : (
                      <button className="text-[11px] text-neutral-400 underline hover:text-neutral-200" onClick={() => setConfirmDel(`g:${g.id}`)}>
                        Delete
                      </button>
                    )}
                  </div>
                  {editor(`g:${g.id}`, goalHabits[g.id] ?? [], (ids) => setGoalHabits(g.id, ids))}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-labelledby="short">
        <h2 id="short" className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Short-term goals
        </h2>
        {open.length === 0 ? (
          <p className="text-sm text-neutral-400">No open short-term goals recorded.</p>
        ) : (
          <ul className="space-y-3">
            {open.map((t) => (
              <li key={t.id} className="rounded-lg border border-neutral-800 bg-neutral-950 p-4">
                <label className="flex items-start gap-2 text-[15px] text-neutral-100">
                  <input
                    type="checkbox"
                    className="mt-1 accent-amber-600"
                    checked={false}
                    disabled={pending}
                    onChange={() => act(() => setTodoDone(t.id, true))}
                  />
                  <span>{t.title}</span>
                </label>
                <p className="ml-6 text-xs text-neutral-400">
                  {t.dueOn ? dueText(t.dueOn, todayIso) : "No due date"}
                  {t.goalId && goals.find((g) => g.id === t.goalId)
                    ? ` · under “${goals.find((g) => g.id === t.goalId)?.statement}”`
                    : ""}
                </p>
                <div className="ml-6 mt-1 flex flex-wrap items-center gap-3">
                  {chips(taskHabits[t.id])}
                  {editBtn(`t:${t.id}`, taskHabits[t.id] ?? [])}
                  {confirmDel === `t:${t.id}` ? (
                    <span className="flex items-center gap-2 text-[11px] text-neutral-300">
                      Delete this short-term goal?
                      <button className={btn} disabled={pending} onClick={() => act(() => removeTodo(t.id), () => setConfirmDel(null))}>Delete</button>
                      <button className={btn} onClick={() => setConfirmDel(null)}>Keep</button>
                    </span>
                  ) : (
                    <button className="text-[11px] text-neutral-400 underline hover:text-neutral-200" onClick={() => setConfirmDel(`t:${t.id}`)}>
                      Delete
                    </button>
                  )}
                </div>
                <div className="ml-6">{editor(`t:${t.id}`, taskHabits[t.id] ?? [], (ids) => setTodoHabits(t.id, ids))}</div>
              </li>
            ))}
          </ul>
        )}

        {done.length > 0 && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm text-neutral-400 hover:text-neutral-200">Done ({done.length})</summary>
            <ul className="mt-2 space-y-2">
              {done.map((t) => (
                <li key={t.id} className="flex items-start gap-2 text-sm text-neutral-300">
                  <input
                    type="checkbox"
                    className="mt-1 accent-amber-600"
                    checked
                    disabled={pending}
                    aria-label={`Reopen ${t.title}`}
                    onChange={() => act(() => setTodoDone(t.id, false))}
                  />
                  <span>
                    {t.title} <span className="text-xs text-neutral-400">— done {dayShort(t.doneOn as string)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}
