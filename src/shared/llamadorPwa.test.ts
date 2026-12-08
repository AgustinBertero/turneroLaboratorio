import { describe, expect, it } from "vitest";
import { buildLlamadorManifest } from "./llamador-manifest.js";

describe("buildLlamadorManifest", () => {
  it("usa la URL del box como start_url e id", () => {
    const m = buildLlamadorManifest({
      boxNombre: "Extracción 1",
      startUrl: "/llamador/demo-ext-1/",
    });
    expect(m.start_url).toBe("/llamador/demo-ext-1/");
    expect(m.id).toBe("/llamador/demo-ext-1/");
    expect(m.name).toContain("Extracción 1");
    expect(m.display).toBe("standalone");
    expect(m.icons.length).toBeGreaterThanOrEqual(2);
  });
});
