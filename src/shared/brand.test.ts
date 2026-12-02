import { describe, expect, it } from "vitest";
import { LBC_BRAND } from "./brand.js";

describe("LBC brand tokens", () => {
  it("exposes Laboratorio Bioquímico Central palette from logo", () => {
    expect(LBC_BRAND.name).toBe("Laboratorio Bioquímico Central");
    expect(LBC_BRAND.shortName).toBe("LBC");
    expect(LBC_BRAND.colors.green).toBe("#008838");
    expect(LBC_BRAND.colors.grey).toBe("#989898");
    expect(LBC_BRAND.colors.white).toBe("#FFFFFF");
    expect(LBC_BRAND.colors.black).toBe("#000000");
  });

  it("points logo asset to local media path", () => {
    expect(LBC_BRAND.logoPath).toBe("web/public/brand/logo-lbc-white.png");
  });
});
