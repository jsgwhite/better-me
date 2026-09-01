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
        <div className="flex h-screen overflow-hidden">
          <Rail />
          <main className="flex-1 overflow-y-auto">{children}</main>
        </div>
      </body>
    </html>
  );
}
