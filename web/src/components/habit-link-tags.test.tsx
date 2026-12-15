import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { HabitLinkTags } from "./habit-link-tags";

describe("HabitLinkTags", () => {
  it("renders nothing for a habit with no goal or routine", () => {
    expect(renderToString(<HabitLinkTags links={undefined} />)).toBe("");
    expect(renderToString(<HabitLinkTags links={[]} />)).toBe("");
  });

  it("names each link in plain text, with the full name and kind in the tooltip", () => {
    const html = renderToString(
      <HabitLinkTags
        links={[
          { kind: "goal", key: "goal:g", name: "Sleep between 7 and 9 hours" },
          { kind: "routine", key: "routine:r", name: "Morning" },
        ]}
      />,
    );
    expect(html).toContain("Sleep between 7 and 9 hours");
    expect(html).toContain('title="Goal: Sleep between 7 and 9 hours"');
    expect(html).toContain('title="Routine: Morning"');
    expect(html).toContain("truncate");
    // association only: no progress colours
    expect(html).not.toMatch(/emerald|amber|red-/);
  });

  it("folds links past the second into '+N more' with the rest in its tooltip", () => {
    const html = renderToString(
      <HabitLinkTags
        links={[
          { kind: "goal", key: "goal:a", name: "A" },
          { kind: "goal", key: "goal:b", name: "B" },
          { kind: "routine", key: "routine:c", name: "C" },
          { kind: "routine", key: "routine:d", name: "D" },
        ]}
      />,
    );
    expect(html).toContain("+2 more");
    expect(html).toContain('title="Routine: C\nRoutine: D"');
  });
});
