import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

describe("chime de sala", () => {
  it("existe WAV de aviso tipico (ding-dong)", () => {
    const p = path.join(root, "web/public/voz/chime.wav");
    expect(fs.existsSync(p)).toBe(true);
    expect(fs.statSync(p).size).toBeGreaterThan(8_000);
  });
});
