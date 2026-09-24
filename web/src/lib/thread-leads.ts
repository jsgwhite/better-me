/**
 * "Things you could look for" — named reading suggestions for one open
 * thread (session-threads.ts), never a search.
 *
 * This app's model layer cannot browse: `runModel` forwards only
 * `{model, prompt, maxTokens, system, signal, onText, apiKey}` and every
 * provider is a single-turn text completion with no tools and no web
 * access. A model asked to "find an article" here can only ever be
 * recalling — or inventing — a title from its training data. So this is
 * never framed as a search result, every lead is named rather than linked,
 * and the UI must say plainly that these are suggested from memory, not
 * looked up.
 *
 * The one rule specific to this surface: a hallucinated URL is the
 * cheapest, most convincing-looking form this fabrication can take, so any
 * lead containing "http" is rejected outright rather than shown as a link
 * that may not resolve to anything real.
 *
 * Same shape as `session-reading.ts` and `reading-assist.ts`: gate in code,
 * pure prompt builder, strict parse/validate that throws, no fallback.
 * Pure module: no fetch, no store. The call lives in the route.
 */

import { CLINICAL, LICENCE, VERDICT, distressInTurn } from "./counsellor-turn";

/** An issue with nothing substantive said about it yet has nothing for a
 *  lead to be relevant to — a model asked anyway will invent a topic. */
export const MIN_INSIGHT_CHARS = 20;
const MAX_LEADS = 3;

export class ThreadLeadsRejected extends Error {
  readonly rule: string;
  constructor(rule: string, message: string) {
    super(message);
    this.name = "ThreadLeadsRejected";
    this.rule = rule;
  }
}

export type ThreadLeadsGate = "distress" | "too_short" | "no_goal";

export function threadLeadsGateFor(
  goalStatement: string | null,
  insightText: string,
): ThreadLeadsGate | null {
  if (!goalStatement?.trim()) return "no_goal";
  if (distressInTurn(insightText)) return "distress";
  if (insightText.trim().length < MIN_INSIGHT_CHARS) return "too_short";
  return null;
}

export interface ThreadLead {
  title: string;
  author: string | null;
  kind: string;
  why: string;
}

export interface ThreadLeadsOutput {
  leads: ThreadLead[];
  limits: string;
  searchTerms: string[];
}

export function buildThreadLeadsPrompt(input: {
  goalStatement: string;
  insightText: string;
}): string {
  return [
    "Someone is working on something they raised for themselves. You are NOT a",
    "therapist and this is NOT therapy, diagnosis, or advice. Never say or",
    "imply otherwise.",
    "",
    `What they're working on: "${input.goalStatement}"`,
    `What they said when they raised it: "${input.insightText}"`,
    "",
    "You have NO ability to search or browse — you can only name things you",
    "already know from training. Suggest up to 3 books, articles, or talks",
    "that might genuinely be relevant, drawing ONLY on things you are",
    "reasonably confident actually exist and that you can name accurately.",
    "If you are not confident a real title exists, name fewer, or none.",
    "",
    "Return ONLY a JSON object, no prose around it:",
    "{",
    `  "leads": [ { "title": string, "author": string | null, "kind": string, "why": string } ],  // at most ${MAX_LEADS}`,
    '  "limits": string,  // ONE sentence: what this suggestion is NOT (a search, a recommendation you can vouch for, etc.)',
    '  "searchTerms": [ string ]  // 2-4 plain search phrases the person could type themselves',
    "}",
    "",
    "Hard rules — output breaking any of these is discarded entirely:",
    "- NEVER include a URL, link, or anything containing \"http\" anywhere in",
    "  the output. You cannot verify a link resolves to anything real.",
    "- \"kind\" is a plain word like book, article, talk, or paper.",
    "- \"why\" ties the lead to what they actually said, in one short sentence.",
    "- No diagnosis, no clinical or disorder language, no treatment advice, no",
    "  claim of any qualification.",
    "- If you cannot confidently name anything real, return an empty \"leads\"",
    '  array — that is a legitimate, honest answer.',
  ].join("\n");
}

export function parseThreadLeads(raw: string): ThreadLeadsOutput {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) throw new ThreadLeadsRejected("shape", "no JSON object in the output");
  let obj: unknown;
  try {
    obj = JSON.parse(m[0]);
  } catch (e) {
    throw new ThreadLeadsRejected("shape", `not valid JSON: ${(e as Error).message}`);
  }
  const r = (obj ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const hasUrl = (s: string) => /https?:|www\./i.test(s);
  const clinical = (s: string) => CLINICAL.test(s) || LICENCE.test(s) || VERDICT.test(s);

  const rawLeads = Array.isArray(r.leads) ? r.leads : [];
  const leads: ThreadLead[] = [];
  for (const l of rawLeads.slice(0, MAX_LEADS * 2)) {
    if (!l || typeof l !== "object") continue;
    const rec = l as Record<string, unknown>;
    const title = str(rec.title);
    const why = str(rec.why);
    const kind = str(rec.kind) || "reading";
    const author = str(rec.author) || null;
    if (!title || !why) continue;
    if (hasUrl(title) || hasUrl(why) || hasUrl(author ?? "") || hasUrl(kind)) {
      throw new ThreadLeadsRejected("url", `a lead contained a URL: "${title}"`);
    }
    if (clinical(title) || clinical(why)) {
      throw new ThreadLeadsRejected("clinical", `disallowed language in a lead: "${title}"`);
    }
    leads.push({ title, author, kind, why });
    if (leads.length >= MAX_LEADS) break;
  }

  const limits = str(r.limits);
  if (!limits) throw new ThreadLeadsRejected("limits", "no stated limits");
  if (hasUrl(limits)) throw new ThreadLeadsRejected("url", "limits contained a URL");
  if (clinical(limits)) throw new ThreadLeadsRejected("clinical", `disallowed language in limits: "${limits}"`);

  const rawTerms = Array.isArray(r.searchTerms) ? r.searchTerms : [];
  const searchTerms = rawTerms
    .map((t) => str(t))
    .filter((t) => t && !hasUrl(t))
    .slice(0, 4);

  if (rawLeads.length > 0 && leads.length === 0) {
    throw new ThreadLeadsRejected("no_valid_leads", "no lead survived validation");
  }

  return { leads, limits, searchTerms };
}
