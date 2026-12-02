import { describe, expect, it } from "vitest";
import { APP_DEFAULTS } from "./defaults.js";

describe("APP_DEFAULTS", () => {
  it("uses Argentina/Cordoba timezone and default HTTP port", () => {
    expect(APP_DEFAULTS.timezone).toBe("America/Argentina/Cordoba");
    expect(APP_DEFAULTS.port).toBe(8787);
  });
});
