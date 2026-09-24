#!/usr/bin/env node
/**
 * Generate a short run of simulated "person" turns for testing the live
 * session + session-analysis pipeline against something longer than a demo
 * fixture, without touching anyone's real spoken words.
 *
 * ONE real call to the same cheap model the app itself is configured to use
 * (gemini-3.6-flash, via the exact REST shape google-provider.ts uses) —
 * asked to write ENTIRELY NEW prose, loosely thematic to a piece of classic
 * literature but never quoting or lightly rewording it: new character-free,
 * present-day, first-person monologue, the register a person might actually
 * speak into a reflection app.
 *
 * Usage:  node scripts/generate-test-dialogue.mjs [--turns 5] [--theme "..."]
 * Prints a JSON array of strings to stdout.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

function loadEnvLocal() {
  try {
    const raw = readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^([A-Z_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  } catch {
    /* no .env.local — env vars may already be set another way */
  }
}
loadEnvLocal();

const turnsArg = process.argv.indexOf("--turns");
const TURNS = turnsArg !== -1 ? Number(process.argv[turnsArg + 1]) : 5;
const themeArg = process.argv.indexOf("--theme");
const THEME =
  themeArg !== -1
    ? process.argv[themeArg + 1]
    : "the quiet dread of watching a familiar routine become unbearable, and the small, uncertain first steps toward naming it out loud (loosely, thematically, after Kafka's The Metamorphosis — alienation from one's own daily life, never insects, never the plot)";

const MODEL = "gemini-3.6-flash";
const key = process.env.GOOGLE_API_KEY?.trim();
if (!key) {
  console.error("No GOOGLE_API_KEY found in web/.env.local or the environment.");
  process.exit(1);
}

const prompt = [
  `Write ${TURNS} short turns of a person speaking aloud to a self-reflection app, one turn at a time, as if in an ongoing conversation with a listener who reflects a line back and asks one question after each turn.`,
  "",
  `Emotional arc, loosely: ${THEME}`,
  "",
  "Hard rules:",
  "- Write ENTIRELY NEW prose. Do not quote, lightly reword, or reference the",
  "  source work, its title, its author, or any character/place name from it.",
  "  Base only the emotional shape and pacing on it — nothing else survives.",
  "- Present-day, first person, casual spoken register — the way someone",
  "  actually talks out loud, not written prose. Contractions, run-on",
  "  thoughts, trailing off — fine and encouraged.",
  "- No mention of insects, transformation, or anything literally from the",
  "  source. This must read as an ordinary person's ordinary week.",
  "- Each turn: 2-4 sentences, continuing naturally from an unheard reply to",
  "  the one before it (you don't get to see the replies — just keep moving",
  "  the person's own train of thought forward, turn by turn).",
  "- The arc moves from a vague, low-grade unease in turn 1 toward naming one",
  "  small, concrete thing more clearly by the final turn — a real shift, not",
  "  a resolution.",
  "",
  'Return ONLY a JSON array of strings, no prose around it: ["turn 1 text", "turn 2 text", ...]',
].join("\n");

const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`;
const res = await fetch(url, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { maxOutputTokens: 1500, thinkingConfig: { thinkingBudget: 0 } },
  }),
});

const body = await res.json();
if (!res.ok) {
  console.error(`Gemini error ${res.status}:`, JSON.stringify(body));
  process.exit(1);
}

const text = body.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
const usage = body.usageMetadata ?? {};
const match = text.match(/\[[\s\S]*\]/);
if (!match) {
  console.error("No JSON array in the model's output. Raw text:\n", text);
  process.exit(1);
}

let turns;
try {
  turns = JSON.parse(match[0]);
} catch (e) {
  console.error("Could not parse the model's JSON array:", e.message);
  console.error("Raw:", match[0]);
  process.exit(1);
}

console.error(
  `Generated ${turns.length} turns via ${MODEL} ` +
    `(${usage.promptTokenCount ?? "?"} in / ${usage.candidatesTokenCount ?? "?"} out tokens).`,
);
console.log(JSON.stringify(turns, null, 2));
