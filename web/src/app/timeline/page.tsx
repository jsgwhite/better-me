import { redirect } from "next/navigation";

/**
 * /timeline — folded into the artefacts calendar (docs/UI-ARTEFACTS.md §1).
 *
 * `PLAN.md` §5 lists Timeline and Artefacts as separate routes, and the rail
 * has linked to both since the beginning — but they are one thing: everything
 * captured, either laid out by day or listed by kind. Rather than build two
 * pages over one event stream, Timeline is the calendar view of Artefacts.
 *
 * This redirect keeps the rail entry and the documented URL working.
 */
export default function TimelinePage() {
  redirect("/artefacts?view=calendar");
}
