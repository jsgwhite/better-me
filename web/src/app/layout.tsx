import type { Metadata } from "next";
import { Rail } from "@/components/rail";
import "./globals.css";

export const metadata: Metadata = {
  title: "better-me",
  description: "A learning project. Not a medical device, not therapy.",
};

/**
 * The root layout wraps EVERY page.
 *
 * Key behaviour: on navigation React swaps `children` and leaves the rail
 * mounted. The nav does not re-render, does not refetch, and keeps its scroll
 * position. This is the App Router equivalent of a master page — but the
 * persistence is real component state, not a re-render that happens to look
 * the same.
 */
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      {/*
        suppressHydrationWarning is scoped to <body> ONLY.

        Browser extensions (Grammarly, password managers) inject attributes
        like data-gr-ext-installed into <body> before React hydrates, which
        React reports as a server/client mismatch. It is not our bug and we
        cannot prevent it.

        This suppresses attribute diffs on this ONE element, one level deep —
        it does not silence hydration errors in the app's own components. If a
        real mismatch appears inside the tree, it will still be reported.
      */}
      <body
        suppressHydrationWarning
        className="bg-neutral-900 text-neutral-100 antialiased"
      >
        {/*
          ONE scroller: the window.

          This was `h-screen overflow-hidden` with `overflow-y-auto` on BOTH
          <main> and the rail's nav list — two sibling scroll containers. The
          wheel then scrolled whichever pane the pointer happened to be over,
          so the rail and the content drifted out of step with each other.
          Measured: on a 1600x480 window the rail's list overflows (308 > 295)
          and becomes that second scroller; at 1600x711 it does not, which is
          why the fault only showed up on a short or zoomed-out window.

          Now the document scrolls and the rail is `sticky top-0` (see
          rail.tsx), so the safety block at its foot stays on screen — gate
          G-S1 requires that — without a second scroller competing. `min-w-0`
          lets wide content inside <main> scroll on its own axis instead of
          stretching the flex row.

          Checked and rejected: `h-dvh`. `h-screen` measured equal to the real
          viewport at both sizes (711 = 711, 480 = 480), so 100vh was never
          the fault here.
        */}
        <div className="flex min-h-screen">
          <Rail />
          <main className="flex-1 min-w-0">{children}</main>
        </div>
      </body>
    </html>
  );
}
