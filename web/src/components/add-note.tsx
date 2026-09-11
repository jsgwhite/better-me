/**
 * The common "add a note / idea" control — "anything worth keeping an eye on".
 *
 * A thin wrapper over InsightCaptureFor (which owns the Note/Issue/Habit chooser
 * and persistence). This exists so the same capture can be dropped in many
 * places — Home, the routine runner's recap, a habit — with one honest API, and
 * optionally folded into a Collapsible. It adds NO new state or persistence.
 */
import { InsightCaptureFor } from "@/components/insight-capture-for";
import { Collapsible } from "@/components/collapsible";
import type { InsightSource } from "@/lib/store/types";

export function AddNote({
  source,
  sessionId,
  collapsible = false,
  summary = "Worth an eye",
  defaultOpen = false,
  onDone,
}: {
  source: InsightSource;
  sessionId?: string | null;
  /** wrap the capture in a Collapsible disclosure */
  collapsible?: boolean;
  /** the disclosure label when collapsible */
  summary?: React.ReactNode;
  defaultOpen?: boolean;
  onDone?: () => void;
}) {
  const capture = (
    <InsightCaptureFor source={source} sessionId={sessionId} onDone={onDone} />
  );
  if (!collapsible) return capture;
  return (
    <Collapsible summary={summary} defaultOpen={defaultOpen}>
      {capture}
    </Collapsible>
  );
}
