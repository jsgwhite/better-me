/**
 * /readings — the library (design/goals — Readings).
 *
 * Short pieces on the approaches this app borrows from. Nothing here is
 * required reading and nothing tracks whether it was read — no progress bar,
 * no "3 of 8 complete", which is exactly the shape the honesty gate refuses.
 *
 * The pieces themselves are not written yet, so each is listed with what it
 * would cover rather than as a live link. Saying so is better than shipping
 * eight dead links.
 */
import Link from "next/link";

interface Piece {
  title: string;
  blurb: string;
  minutes: number;
}

const SECTIONS: { heading: string; pieces: Piece[] }[] = [
  {
    heading: "Ways of talking",
    pieces: [
      {
        title: "What a thought record actually does",
        blurb:
          "Why writing the evidence on both sides beats arguing with yourself, and where the method runs out.",
        minutes: 4,
      },
      {
        title: "Following, not steering",
        blurb:
          "The psychotherapeutic habit of staying with what turned up rather than the thing you planned to discuss.",
        minutes: 6,
      },
      {
        title: "Amplification, and why a dream is not a code",
        blurb:
          "From the Jungian research. Includes what this app deliberately does not attempt.",
        minutes: 7,
      },
    ],
  },
  {
    heading: "Ways of sitting",
    pieces: [
      {
        title: "Breath, body scan, open awareness",
        blurb:
          "The three shapes most guided sits are built from, and which one this app's script follows.",
        minutes: 5,
      },
    ],
  },
  {
    heading: "Findings",
    pieces: [
      {
        title: "What self-tracking is good at, and what it costs",
        blurb:
          "Including the evidence that tracking carries real anxiety costs — the reason this app has no scores and nothing to keep unbroken.",
        minutes: 8,
      },
    ],
  },
];

export default function ReadingsPage() {
  return (
    <div className="mx-auto max-w-3xl p-8">
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Readings</h1>
      <p className="mb-7 max-w-prose text-sm text-neutral-400">
        Short pieces on the approaches this app borrows from, and anything you
        want to keep. Nothing here is required and nothing tracks whether you
        read it.
      </p>

      {SECTIONS.map((s) => (
        <section key={s.heading} className="mb-7">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
            {s.heading}
          </h2>
          <ul className="space-y-2">
            {s.pieces.map((p) => (
              <li
                key={p.title}
                className="rounded-lg border border-neutral-800 bg-neutral-950 p-4"
              >
                <div className="flex flex-wrap items-baseline gap-3">
                  <h3 className="flex-1 text-[15px] font-medium text-neutral-100">
                    {p.title}
                  </h3>
                  <span className="text-[11px] tabular-nums text-neutral-400">
                    {p.minutes} min
                  </span>
                </div>
                <p className="mt-1 max-w-prose text-xs leading-relaxed text-neutral-400">
                  {p.blurb}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="rounded-lg border border-neutral-700 bg-neutral-950 p-4">
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-neutral-400">
          Yours
        </h2>
        <p className="max-w-prose text-sm leading-relaxed text-neutral-300">
          Keeping your own passages and notes — typed, or spoken and transcribed
          on this device — is designed but not built.
        </p>
        <p className="mt-3 max-w-prose text-xs leading-relaxed text-neutral-400">
          The pieces above are not written yet either. They are listed with what
          each would cover rather than as links that go nowhere. Meanwhile the
          research they come from is in the repository under{" "}
          <span className="text-neutral-300">docs/</span>, and{" "}
          <Link
            href="/artefacts?view=analysis"
            className="underline text-amber-500 hover:text-amber-400"
          >
            the analysis
          </Link>{" "}
          is where the self-tracking caution actually shows up in the product.
        </p>
      </section>
    </div>
  );
}
