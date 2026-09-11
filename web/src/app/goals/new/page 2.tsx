/**
 * /goals/new — create a goal (design/goals — NewGoal).
 *
 * Server shell; the branching form is the one client island. Reads the areas
 * so the form can offer them as chips. "Not measured" is a real choice the
 * form makes first-class.
 */
import Link from "next/link";
import { NewGoalForm } from "@/components/new-goal-form";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function NewGoalPage({
  searchParams,
}: {
  searchParams: Promise<{ sessionId?: string }>;
}) {
  const { sessionId } = await searchParams;
  const { areas } = await getStore().read();

  return (
    <div className="mx-auto max-w-2xl p-8">
      <p className="mb-4 text-sm">
        <Link href="/goals" className="text-neutral-400 hover:text-neutral-200">
          ← Habits
        </Link>
      </p>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">
        Start something new
      </h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        A goal you actually want — nothing is assumed about you. You can track it
        with a number, or just with steps and notes; both are honest.
      </p>
      <NewGoalForm areas={areas} sessionId={sessionId ?? null} />
    </div>
  );
}
