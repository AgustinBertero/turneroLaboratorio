import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { fileURLToPath } from "node:url";
import { VoiceAnnounceService } from "./announce.js";
import { parseWav } from "./wav-util.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fragmentsDir = path.resolve(__dirname, "../../../web/public/voz");

describe("VoiceAnnounceService", () => {
  let cacheDir: string;

  afterEach(() => {
    if (cacheDir && fs.existsSync(cacheDir)) {
      fs.rmSync(cacheDir, { recursive: true, force: true });
    }
  });

  it("genera un WAV único (concat fallback) con silencio inicial y lo cachea", () => {
    cacheDir = fs.mkdtempSync(path.join(os.tmpdir(), "voz-ann-"));
    const svc = new VoiceAnnounceService({
      cacheDir,
      fragmentsDir,
      piperModel: "/nonexistent/model.onnx",
    });
    const url1 = svc.ensure("A-008", "Secretaría 2");
    expect(url1).toMatch(/^\/api\/sala\/anuncio\/[a-f0-9]{16}\.wav$/);
    const hash = url1.split("/").pop()!.replace(".wav", "");
    const buf = svc.readCached(hash);
    expect(buf).toBeTruthy();
    const parsed = parseWav(buf!);
    const ms = (parsed.pcm.length / 2 / parsed.sampleRate) * 1000;
    expect(ms).toBeGreaterThan(500);

    const url2 = svc.ensure("A-008", "Secretaría 2");
    expect(url2).toBe(url1);
    expect(fs.readdirSync(cacheDir).filter((f) => f.endsWith(".wav"))).toHaveLength(
      1,
    );
  });
});
