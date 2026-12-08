import { describe, expect, it } from "vitest";
import { buildAudioSequence } from "./audio-sequence.js";

describe("buildAudioSequence", () => {
  it('arma fragmentos correctos y en orden para "E-024, box 2"', () => {
    expect(buildAudioSequence("E-024", "2")).toEqual([
      "E",
      "2",
      "4",
      "box",
      "2",
    ]);
  });

  it("acepta box con nombre numérico al final y omite ceros a la izquierda", () => {
    expect(buildAudioSequence("P-003", "Box 1")).toEqual([
      "P",
      "3",
      "box",
      "1",
    ]);
  });

  it("A-008 Secretaría 2 → letra, 8, box, 2", () => {
    expect(buildAudioSequence("A-008", "Secretaría 2")).toEqual([
      "A",
      "8",
      "box",
      "2",
    ]);
  });
});
