import { describe, it, expect } from "vitest";
import { looksLikeMarkdown, stripLeadingTitle, safeHref } from "./reading-markdown";

describe("looksLikeMarkdown", () => {
  it("recognises structure", () => {
    expect(looksLikeMarkdown("# Title\n\ntext")).toBe(true);
    expect(looksLikeMarkdown("- a\n- b")).toBe(true);
    expect(looksLikeMarkdown("| a | b |\n|---|---|")).toBe(true);
  });
  it("leaves plain prose alone", () => {
    expect(looksLikeMarkdown("Just a paragraph.\nWith a line break.")).toBe(false);
  });
});

describe("stripLeadingTitle", () => {
  it("drops an H1 that is exactly the title", () => {
    expect(stripLeadingTitle("# My Title\n\nBody", "My Title")).toBe("Body");
  });
  it("keeps a different H1", () => {
    expect(stripLeadingTitle("# Other\n\nBody", "My Title")).toBe("# Other\n\nBody");
  });
});

describe("safeHref", () => {
  it("allows web, mail, anchors and relative paths", () => {
    expect(safeHref("https://a.com")).toBe("https://a.com");
    expect(safeHref("mailto:a@b.c")).toBe("mailto:a@b.c");
    expect(safeHref("#x")).toBe("#x");
    expect(safeHref("/readings")).toBe("/readings");
  });
  it("refuses script and data URLs", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref(undefined)).toBeNull();
  });
});
