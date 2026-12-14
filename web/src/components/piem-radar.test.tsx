import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import type { Area } from "@/lib/piem";
import { PiemRadar } from "./piem-radar";

const areas = ["Physical", "Intellectual", "Emotional", "Meaning"].map(
  (name, i) =>
    ({
      id: name.toLowerCase(),
      name,
      blurb: "",
      colour: "#888888",
      icon: "",
      sort: i,
    }) as unknown as Area,
);

/** The caption text, entities decoded, React's comment markers removed. */
function caption(html: string): string {
  const m = html.match(/<figcaption[^>]*>([\s\S]*?)<\/figcaption>/);
  return (m?.[1] ?? "").replace(/<!-- -->/g, "").replace(/&#x27;/g, "'");
}

describe("PiemRadar caption names only what is drawn", () => {
  it("full reading and full previous: Filled and Dashed", () => {
    const html = renderToString(
      <PiemRadar
        areas={areas}
        values={[6, 7, 5, 8]}
        dayLabel="today"
        previous={{ label: "2026-12-13", values: [5, 5, 5, 5] }}
      />,
    );
    expect(caption(html)).toContain("Filled: the reading for today.");
    expect(caption(html)).toContain("Dashed: the reading for 2026-12-13.");
    expect(html).toContain('data-testid="piem-radar-previous"');
  });

  it("one value: Dots, no filled shape", () => {
    const html = renderToString(
      <PiemRadar areas={areas} values={[6, null, null, null]} dayLabel="today" previous={null} />,
    );
    expect(caption(html)).toContain("Dots: the reading for today.");
    expect(caption(html)).not.toContain("Filled");
    expect(caption(html)).not.toContain("Dashed");
    expect(html).not.toContain('data-testid="piem-radar-current"');
  });

  it("a previous day with one value is not outlined, and the caption says it is in the table", () => {
    const html = renderToString(
      <PiemRadar
        areas={areas}
        values={[6, 7, 5, 8]}
        dayLabel="today"
        previous={{ label: "2026-12-13", values: [null, 4, null, null] }}
      />,
    );
    expect(caption(html)).toContain(
      "The reading for 2026-12-13 has too few neighbouring areas to outline; it is in the table.",
    );
    expect(caption(html)).not.toContain("Dashed");
    expect(html).not.toContain('data-testid="piem-radar-previous"');
  });

  it("no reading: says there is nothing to draw", () => {
    const html = renderToString(
      <PiemRadar areas={areas} values={[null, null, null, null]} dayLabel="today" previous={null} />,
    );
    expect(caption(html)).toContain("No reading for today yet, so there is nothing to draw.");
  });

  it("no reading today but a full previous one: does not claim there is nothing to draw", () => {
    const html = renderToString(
      <PiemRadar
        areas={areas}
        values={[null, null, null, null]}
        dayLabel="today"
        previous={{ label: "2026-12-13", values: [5, 6, 7, 8] }}
      />,
    );
    expect(caption(html)).toContain("No reading for today yet.");
    expect(caption(html)).not.toContain("nothing to draw");
    expect(caption(html)).toContain("Dashed: the reading for 2026-12-13.");
    expect(html).toContain('data-testid="piem-radar-previous"');
  });

  it("on the top spoke, 'no reading' comes before (above) the area name", () => {
    const html = renderToString(
      <PiemRadar areas={areas} values={[null, 7, 5, null]} dayLabel="today" previous={null} />,
    );
    // Physical is the first, upward spoke; Meaning (left side) keeps it below.
    expect(html.indexOf("no reading")).toBeLessThan(html.indexOf(">Physical<"));
    const meaning = html.indexOf(">Meaning<");
    expect(html.indexOf("no reading", meaning)).toBeGreaterThan(meaning);
  });
});
