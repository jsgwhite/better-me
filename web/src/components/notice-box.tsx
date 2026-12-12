/**
 * NoticeBox — one small box for general warnings and comments.
 *
 * "note" is a neutral comment, "warning" asks for a second look. Neither
 * blocks anything: a NoticeBox informs, the person decides. It uses
 * role="note" (not "alert") so a screen reader is not interrupted for
 * something that is only advice. For a save that actually did not happen,
 * keep using role="alert" at the call site.
 */
import type { ReactNode } from "react";

export type NoticeTone = "note" | "warning";

const TONE_CLASS: Record<NoticeTone, string> = {
  note: "border-neutral-700 bg-neutral-900/60 text-neutral-300",
  warning: "border-amber-700/70 bg-amber-950/30 text-amber-200",
};

const TONE_LABEL: Record<NoticeTone, string> = {
  note: "Note",
  warning: "Worth a look",
};

export function NoticeBox({
  tone = "note",
  title,
  children,
  className = "",
}: {
  tone?: NoticeTone;
  /** short heading; defaults to the tone's own label */
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="note"
      data-tone={tone}
      className={`rounded border px-3 py-2 text-sm ${TONE_CLASS[tone]} ${className}`.trim()}
    >
      <p className="text-[11px] font-semibold uppercase tracking-widest opacity-80">
        {title ?? TONE_LABEL[tone]}
      </p>
      <div className="mt-1">{children}</div>
    </div>
  );
}
