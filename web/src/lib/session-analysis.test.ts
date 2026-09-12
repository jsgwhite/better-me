import { describe, expect, it } from "vitest";
import { approachesUsed, MODALITIES, ARTEFACT_MODALITY } from "./session-analysis";

describe("approaches actually practised", () => {
  it("splits CBT into cognitive and behavioural rather than collapsing it", () => {
    expect(MODALITIES.map((m) => m.id)).toEqual(["cognitive", "behavioural"]);
    expect(ARTEFACT_MODALITY.thought_record).toBe("cognitive");
    expect(ARTEFACT_MODALITY.behavioural_experiment).toBe("behavioural");
  });

  it("counts what was made, and still names an approach with nothing against it", () => {
    const used = approachesUsed([
      { kind: "thought_record" },
      { kind: "thought_record" },
      { kind: "downward_arrow" },
    ]);
    const cognitive = used.find((u) => u.modality.id === "cognitive")!;
    const behavioural = used.find((u) => u.modality.id === "behavioural")!;

    expect(cognitive.count).toBe(3);
    expect(cognitive.kinds[0]).toMatchObject({ kind: "thought_record", count: 2 });
    // an unused approach is still listed — "you have not used this" is true too
    expect(behavioural.count).toBe(0);
    expect(used).toHaveLength(MODALITIES.length);
  });
});
