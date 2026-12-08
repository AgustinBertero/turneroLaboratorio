import { describe, expect, it } from "vitest";
import { resolveAreaToken } from "./area-tokens.js";

describe("resolveAreaToken", () => {
  it("demo-ext es área extracción", () => {
    expect(resolveAreaToken("demo-ext")).toEqual({
      tipo: "extraccion",
      nombre: "Extracción",
    });
  });

  it("token de box individual no es área", () => {
    expect(resolveAreaToken("demo-ext-1")).toBeNull();
  });
});
