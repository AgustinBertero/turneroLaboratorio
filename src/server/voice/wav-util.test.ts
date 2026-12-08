import { describe, expect, it } from "vitest";
import {
  concatWavs,
  parseWav,
  prependSilenceMs,
  silencePcm,
  writeWav,
} from "./wav-util.js";

function toneWav(ms: number, sampleRate = 22050): Buffer {
  const pcm = silencePcm(sampleRate, 1, 16, ms);
  // un sample no-cero para distinguir de silencio puro
  if (pcm.length >= 2) pcm.writeInt16LE(1000, 0);
  return writeWav({ sampleRate, channels: 1, bitsPerSample: 16, pcm });
}

describe("wav-util", () => {
  it("prependSilenceMs agrega ~500ms", () => {
    const src = toneWav(100);
    const out = prependSilenceMs(src, 500);
    const p = parseWav(out);
    const ms = (p.pcm.length / 2 / p.sampleRate) * 1000;
    expect(ms).toBeGreaterThan(580);
    expect(ms).toBeLessThan(620);
  });

  it("concatWavs une dos clips", () => {
    const a = toneWav(100);
    const b = toneWav(100);
    const out = concatWavs([a, b]);
    const p = parseWav(out);
    const ms = (p.pcm.length / 2 / p.sampleRate) * 1000;
    // 100+100 + gap ~80
    expect(ms).toBeGreaterThan(250);
    expect(ms).toBeLessThan(320);
  });
});
