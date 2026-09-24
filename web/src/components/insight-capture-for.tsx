"use client";

/**
 * InsightCapture wired to persistence for one source. A client wrapper so it
 * can be dropped into a server page (Home) or a client one (the meditation
 * player, the session loop) alike — each just names its source, and this binds
 * the saveInsight action. Keeps InsightCapture itself persistence-agnostic and
 * unit-testable.
 */
import { InsightCapture } from "@/components/insight-capture";
import { saveInsight, raiseIssue } from "@/app/insight-actions";
import { createHabit } from "@/app/goals/actions";
import type { InsightSource } from "@/lib/store/types";
import type { Area } from "@/lib/piem";

export function InsightCaptureFor({
  source,
  sessionId,
  navigateAway = true,
  areas,
  initialIssueText,
  initialHabitName,
  onDone,
}: {
  source: InsightSource;
  sessionId?: string | null;
  /** false for a LIVE, unsaved session — see InsightCapture's own prop for
   *  why: following a habit/tracking link there would navigate off a page
   *  whose entire conversation only exists in memory, with nothing to come
   *  back to. */
  navigateAway?: boolean;
  /** when given, "Habit" mode renders inline instead of linking to the
   *  new-goal form — see InsightCapture's own `onCreateHabit`/`areas` props. */
  areas?: Area[];
  initialIssueText?: string;
  initialHabitName?: string;
  onDone?: () => void;
}) {
  return (
    <InsightCapture
      context={source}
      onSave={(text) => saveInsight(text, source, sessionId)}
      // sessionId was dropped here, so an issue raised mid-session was orphaned
      // even though the column existed.
      onRaiseIssue={(statement) => raiseIssue(statement, source, sessionId)}
      habitHref={
        sessionId ? `/goals/new?sessionId=${encodeURIComponent(sessionId)}` : undefined
      }
      navigateAway={navigateAway}
      areas={areas}
      onCreateHabit={areas ? (input, areaIds) => createHabit(input, areaIds) : undefined}
      initialIssueText={initialIssueText}
      initialHabitName={initialHabitName}
      onDone={onDone}
    />
  );
}
