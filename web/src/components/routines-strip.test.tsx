/**
 * The Habits routines strip says "tonight" only where it is true: before 04:00
 * an evening row reads last night's and today's rows, while morning and
 * anytime rows keep the plain calendar day and say "today". Rendered with
 * react-dom/server (no jsdom in this project); the strip is a server component.
 */
import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { RoutinesStrip } from "./routines-strip";
import type { CoverageContext } from "@/lib/routine-coverage";
import type { Routine, RoutineStep } from "@/lib/routines";

const TODAY = "2026-09-10";
const YESTERDAY = "2026-09-09";
const at = (h: number, m: number) => new Date(2026, 8, 10, h, m);

const morning: Routine = { id: "m", name: "Point the day", part: "morning", remind: false };
const evening: Routine = { id: "e", name: "Record how it went", part: "evening", remind: false };
const anytime: Routine = { id: "o", name: "Check in", part: "other", remind: false };
const steps: RoutineStep[] = [
  { id: "ms", routineId: "m", kind: "intention" },
  { id: "es", routineId: "e", kind: "lookback" },
  { id: "os", routineId: "o", kind: "question" },
];

function ctx(answered: Record<string, string>): CoverageContext {
  return {
    entries: [],
    piemRatings: [],
    stepResponses: Object.entries(answered).map(([stepId, observedOn]) => ({
      stepId,
      observedOn,
      text: "x",
    })),
    today: TODAY,
  };
}

/** The status line of the row whose name is `name`. */
function rowStatus(html: string, name: string): string {
  const text = html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, "|");
  const after = text.slice(text.indexOf(name));
  const m = after.match(/(not done (?:today|tonight)|done (?:today|tonight))/);
  return m ? m[1] : "";
}

describe("RoutinesStrip wording around midnight", () => {
  it("at 00:30 a morning routine done yesterday is 'not done today', never 'done tonight'", () => {
    const html = renderToString(
      <RoutinesStrip
        routines={[morning, evening, anytime]}
        steps={steps}
        ctx={ctx({ ms: YESTERDAY, es: YESTERDAY, os: YESTERDAY })}
        now={at(0, 30)}
      />,
    );
    expect(rowStatus(html, "Point the day")).toBe("not done today");
    expect(rowStatus(html, "Check in")).toBe("not done today");
    // last night's evening still counts until 04:00, and says so
    expect(rowStatus(html, "Record how it went")).toBe("done tonight");
  });

  it("at 00:30 an evening routine not yet done reads 'not done tonight'", () => {
    const html = renderToString(
      <RoutinesStrip routines={[evening]} steps={steps} ctx={ctx({})} now={at(0, 30)} />,
    );
    expect(rowStatus(html, "Record how it went")).toBe("not done tonight");
  });

  it("after 04:00 every row says 'today'", () => {
    const html = renderToString(
      <RoutinesStrip
        routines={[morning, evening]}
        steps={steps}
        ctx={ctx({ ms: TODAY })}
        now={at(9, 0)}
      />,
    );
    expect(rowStatus(html, "Point the day")).toBe("done today");
    expect(rowStatus(html, "Record how it went")).toBe("not done today");
  });
});
