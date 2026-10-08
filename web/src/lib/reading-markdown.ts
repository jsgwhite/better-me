/**
 * Small pure helpers for showing a reading's body. No React.
 *
 * Research files are Markdown by construction; pasted text might be. Guessing
 * wrong either way hurts: plain prose pushed through Markdown loses its line
 * breaks, Markdown shown raw is unreadable. So pasted text is only rendered as
 * Markdown when it carries unmistakable Markdown structure.
 */

const MARKDOWN_SIGNS = [
  /^#{1,6}\s+\S/m, // heading
  /^\s*[-*+]\s+\S/m, // bullet
  /^\s*\d+\.\s+\S/m, // numbered list
  /^```/m, // code fence
  /^\s*\|.+\|\s*$/m, // table row
  /^>\s+\S/m, // quote
];

export function looksLikeMarkdown(text: string): boolean {
  return MARKDOWN_SIGNS.filter((re) => re.test(text)).length >= 1;
}

/**
 * The importer takes a reading's title from its first "# " heading and keeps
 * the whole file as the body, so the page would show the same line twice.
 * Drop a leading H1 only when it is exactly the title.
 */
export function stripLeadingTitle(body: string, title: string): string {
  const m = body.match(/^\s*#\s+(.+?)\s*(?:\r?\n|$)/);
  if (!m || m[1].trim() !== title.trim()) return body;
  return body.slice(m[0].length).replace(/^\s*\n/, "");
}

/** Only links that cannot run script or leave the web are followed. */
export function safeHref(href: string | undefined): string | null {
  if (!href) return null;
  if (href.startsWith("#") || href.startsWith("/")) return href;
  try {
    const u = new URL(href);
    return ["http:", "https:", "mailto:"].includes(u.protocol) ? href : null;
  } catch {
    return null;
  }
}
