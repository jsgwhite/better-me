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
import type { InsightSource } from "@/lib/store/types";

export function InsightCaptureFor({
  source,
  sessionId,
  onDone,
}: {
  source: InsightSource;
  sessionId?: string | null;
  onDone?: () => void;
}) {
  return (
    <InsightCapture
      context={source}
      onSave={(text) => saveInsight(text, source, sessionId)}
      onRaiseIssue={(statement) => raiseIssue(statement, source)}
      onDone={onDone}
    />
  );
}
