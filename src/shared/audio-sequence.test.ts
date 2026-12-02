import { describe, expect, it } from "vitest";
import { buildAudioSequence } from "./audio-sequence.js";

describe("buildAudioSequence", () => {
  it('arma fragmentos correctos y en orden para "E-024, box 2"', () => {
    expect(buildAudioSequence("E-024", "2")).toEqual([
      "E",
      "0",
      "2",
      "4",
      "box",
      "2",
    ]);
  });

  it("acepta box con nombre numérico al final", () => {
    expect(buildAudioSequence("P-003", "Box 1")).toEqual([
      "P",
      "0",
      "0",
      "3",
      "box",
      "1",
    ]);
  });
});
