import { describe, expect, it } from "vitest";
import { buildAnnouncePhrase } from "./announce-phrase.js";

describe("buildAnnouncePhrase", () => {
  it("arma frase completa A-008 box 2", () => {
    expect(buildAnnouncePhrase("A-008", "Secretaría 2")).toBe(
      "Turno A, cero cero ocho. Pase al box dos.",
    );
  });

  it("acepta Box 1", () => {
    expect(buildAnnouncePhrase("P-003", "Box 1")).toBe(
      "Turno P, cero cero tres. Pase al box uno.",
    );
  });
});
