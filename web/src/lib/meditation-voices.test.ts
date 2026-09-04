import { describe, expect, it } from "vitest";
import {
  groupVoices,
  isEnhancedVoice,
  preferredVoiceURI,
  rememberVoice,
} from "./meditation-voices";

type V = SpeechSynthesisVoice;
const v = (name: string, uri: string, localService = true, def = false): V =>
  ({ name, voiceURI: uri, lang: "en-US", localService, default: def } as V);

const ava = v("Ava (Enhanced)", "ava");
const zoe = v("Zoe (Premium)", "zoe");
const samantha = v("Samantha", "samantha", true, true);
const alex = v("Alex", "alex");
const google = v("Google US English", "google-us", false);
const all = [samantha, ava, alex, zoe, google];

describe("isEnhancedVoice", () => {
  it("matches the Enhanced / Premium naming, nothing else", () => {
    expect(isEnhancedVoice(ava)).toBe(true);
    expect(isEnhancedVoice(zoe)).toBe(true);
    expect(isEnhancedVoice(samantha)).toBe(false);
    expect(isEnhancedVoice(v("Premiumish", "x"))).toBe(false); // word boundary
  });
});

describe("groupVoices", () => {
  it("orders Enhanced, then Recently used, then device, then network", () => {
    const groups = groupVoices(all, ["alex"]);
    expect(groups.map((g) => g.id)).toEqual([
      "enhanced",
      "recent",
      "device",
      "network",
    ]);
    expect(groups[0].voices.map((x) => x.voiceURI)).toEqual(["ava", "zoe"]);
    expect(groups[1].voices.map((x) => x.voiceURI)).toEqual(["alex"]);
    expect(groups[2].voices.map((x) => x.voiceURI)).toEqual(["samantha"]);
    expect(groups[3].voices.map((x) => x.voiceURI)).toEqual(["google-us"]);
  });

  it("puts each voice in exactly one group — Enhanced wins over recent", () => {
    const groups = groupVoices(all, ["ava", "zoe"]);
    expect(groups.find((g) => g.id === "recent")).toBeUndefined();
    expect(groups[0].voices.map((x) => x.voiceURI)).toEqual(["ava", "zoe"]);
  });

  it("preserves most-recent-first order inside Recently used", () => {
    const groups = groupVoices(all, ["google-us", "alex"]);
    const recent = groups.find((g) => g.id === "recent")!;
    expect(recent.voices.map((x) => x.voiceURI)).toEqual(["google-us", "alex"]);
  });

  it("drops empty groups and ignores stale recent URIs", () => {
    const groups = groupVoices([samantha, alex], ["gone", "alex"]);
    expect(groups.map((g) => g.id)).toEqual(["recent", "device"]);
    expect(groups[0].voices.map((x) => x.voiceURI)).toEqual(["alex"]);
  });
});

describe("preferredVoiceURI", () => {
  it("prefers the most-recent voice when it is still present", () => {
    expect(preferredVoiceURI(all, ["alex"])).toBe("alex");
  });
  it("falls back to the first Enhanced voice", () => {
    expect(preferredVoiceURI(all, [])).toBe("ava");
  });
  it("then the OS default, then the first voice", () => {
    expect(preferredVoiceURI([samantha, alex], [])).toBe("samantha");
    expect(preferredVoiceURI([alex, google], [])).toBe("alex");
    expect(preferredVoiceURI([], [])).toBe("");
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
