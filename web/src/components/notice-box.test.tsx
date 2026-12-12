import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { NoticeBox } from "./notice-box";

describe("NoticeBox", () => {
  it("renders as a note, not an alert, with the tone's default heading", () => {
    const html = renderToString(<NoticeBox tone="warning">Check this.</NoticeBox>);
    expect(html).toContain('role="note"');
    expect(html).not.toContain('role="alert"');
    expect(html).toContain('data-tone="warning"');
    expect(html).toContain("Worth a look");
    expect(html).toContain("Check this.");
  });

  it("takes a custom heading and defaults to the neutral tone", () => {
    const html = renderToString(<NoticeBox title="Heads up">Just so you know.</NoticeBox>);
    expect(html).toContain('data-tone="note"');
    expect(html).toContain("Heads up");
  });
});
