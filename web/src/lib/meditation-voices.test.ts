import { describe, expect, it } from "vitest";
import {
  groupVoices,
  isEnhancedVoice,
  isNoveltyVoice,
  isRecommendedVoice,
  baseVoiceName,
  sameLanguage,
  preferredVoiceURI,
  rememberVoice,
} from "./meditation-voices";

type V = SpeechSynthesisVoice;
const v = (
  name: string,
  uri: string,
  lang = "en-US",
  localService = true,
  def = false,
): V => ({ name, voiceURI: uri, lang, localService, default: def }) as V;

// A slice of what a real macOS browser reports (194 voices, bare names).
const ava = v("Ava (Premium)", "ava");
const aaron = v("Aaron", "aaron");
const evan = v("Evan", "evan");
const daniel = v("Daniel (English (United Kingdom))", "daniel", "en-GB", true, true);
const samantha = v("Samantha", "samantha");
const boing = v("Boing", "boing");
const badNews = v("Bad News", "badnews");
const alice = v("Alice", "alice", "it-IT");
const anna = v("Anna", "anna", "de-DE");
const google = v("Google US English", "google-us", "en-US", false);
const all = [daniel, aaron, boing, alice, ava, badNews, evan, anna, samantha, google];

describe("name helpers", () => {
  it("strips the parenthetical the browser appends", () => {
    expect(baseVoiceName("Eddy (English (United Kingdom))")).toBe("eddy");
    expect(baseVoiceName("Ava (Premium)")).toBe("ava");
    expect(baseVoiceName("Aaron")).toBe("aaron");
  });

  it("matches en-GB and en-US as one language", () => {
    expect(sameLanguage("en-GB", "en-US")).toBe(true);
    expect(sameLanguage("it-IT", "en")).toBe(false);
  });

  it("only calls a voice Enhanced when the browser said so", () => {
    expect(isEnhancedVoice(ava)).toBe(true);
    // This is the bug that hid the good voices: a real macOS Chrome reports
    // "Aaron", not "Aaron (Enhanced)", so suffix matching alone finds nothing.
    expect(isEnhancedVoice(aaron)).toBe(false);
    expect(isRecommendedVoice(aaron)).toBe(true);
  });

  it("never promotes a novelty voice", () => {
    expect(isNoveltyVoice(boing)).toBe(true);
    expect(isNoveltyVoice(badNews)).toBe(true);
    expect(isRecommendedVoice(boing)).toBe(false);
  });
});

describe("groupVoices", () => {
  it("orders enhanced, recently used, recommended, device, other languages, novelty", () => {
    const groups = groupVoices(all, ["samantha"], "en");
    expect(groups.map((g) => g.id)).toEqual([
      "enhanced",
      "recent",
      "recommended",
      "device",
      "other-lang",
      "novelty",
    ]);
    expect(groups[0].voices.map((x) => x.voiceURI)).toEqual(["ava"]);
    // a voice the person actually chose outranks one we merely recommend
    expect(groups[1].voices.map((x) => x.voiceURI)).toEqual(["samantha"]);
    expect(groups[2].voices.map((x) => x.voiceURI)).toEqual([
      "daniel",
      "aaron",
      "evan",
    ]);
    expect(groups[3].voices.map((x) => x.voiceURI)).toEqual(["google-us"]);
    expect(groups[4].voices.map((x) => x.voiceURI)).toEqual(["alice", "anna"]);
    expect(groups[5].voices.map((x) => x.voiceURI)).toEqual(["boing", "badnews"]);
  });

  it("puts every voice in exactly one group, losing none", () => {
    const groups = groupVoices(all, ["evan"], "en");
    const seen = groups.flatMap((g) => g.voices.map((x) => x.voiceURI));
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen).toHaveLength(all.length);
  });

  it("keeps foreign-language voices out of the main groups", () => {
    const groups = groupVoices(all, [], "en");
    const main = groups
      .filter((g) => g.id !== "other-lang")
      .flatMap((g) => g.voices);
    expect(main.some((x) => x.lang.startsWith("it"))).toBe(false);
    expect(main.some((x) => x.lang.startsWith("de"))).toBe(false);
  });

  it("follows the page language", () => {
    const groups = groupVoices(all, [], "it");
    const other = groups.find((g) => g.id === "other-lang")!;
    expect(other.voices.some((x) => x.voiceURI === "alice")).toBe(false);
    expect(other.voices.some((x) => x.voiceURI === "aaron")).toBe(true);
  });

  it("drops empty groups and ignores stale recent URIs", () => {
    const groups = groupVoices([samantha, google], ["gone", "google-us"], "en");
    expect(groups.map((g) => g.id)).toEqual(["recent", "recommended"]);
  });
});

describe("preferredVoiceURI", () => {
  it("prefers the most-recent voice when it is still present", () => {
    expect(preferredVoiceURI(all, ["evan"], "en")).toBe("evan");
  });
  it("otherwise takes the best group's first voice, not the OS default", () => {
    // Daniel is the OS default here, but Ava is explicitly Enhanced.
    expect(preferredVoiceURI(all, [], "en")).toBe("ava");
  });
  it("falls back to a recommended voice, then the OS default, then the first", () => {
    expect(preferredVoiceURI([daniel, boing], [], "en")).toBe("daniel");
    expect(preferredVoiceURI([boing, google], [], "en")).toBe("boing"); // OS default absent -> first
    expect(preferredVoiceURI([], [], "en")).toBe("");
  });
});

describe("rememberVoice", () => {
  it("moves the uri to the front, de-duplicates, and caps the list", () => {
    expect(rememberVoice("b", ["a", "b", "c"])).toEqual(["b", "a", "c"]);
    const long = ["1", "2", "3", "4", "5", "6", "7", "8"];
    expect(rememberVoice("9", long)).toEqual(["9", "1", "2", "3", "4", "5", "6", "7"]);
  });
  it("ignores an empty uri", () => {
    expect(rememberVoice("", ["a"])).toEqual(["a"]);
  });
});
