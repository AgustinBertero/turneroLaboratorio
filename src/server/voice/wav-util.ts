import { createHash } from "node:crypto";

export type WavPcm = {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  pcm: Buffer;
};

function readU32(buf: Buffer, off: number): number {
  return buf.readUInt32LE(off);
}
function readU16(buf: Buffer, off: number): number {
  return buf.readUInt16LE(off);
}

/** Parsea WAV PCM lineal (fmt + data). */
export function parseWav(buf: Buffer): WavPcm {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("wav_invalido");
  }
  let offset = 12;
  let sampleRate = 0;
  let channels = 0;
  let bitsPerSample = 0;
  let pcm = Buffer.alloc(0);

  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = readU32(buf, offset + 4);
    const dataStart = offset + 8;
    if (id === "fmt ") {
      channels = readU16(buf, dataStart + 2);
      sampleRate = readU32(buf, dataStart + 4);
      bitsPerSample = readU16(buf, dataStart + 14);
    } else if (id === "data") {
      pcm = Buffer.from(buf.subarray(dataStart, dataStart + size));
    }
    offset = dataStart + size + (size % 2);
  }
  if (!sampleRate || !channels || !bitsPerSample || pcm.length === 0) {
    throw new Error("wav_incompleto");
  }
  return { sampleRate, channels, bitsPerSample, pcm };
}

export function writeWav(parts: WavPcm): Buffer {
  const { sampleRate, channels, bitsPerSample, pcm } = parts;
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function silencePcm(
  sampleRate: number,
  channels: number,
  bitsPerSample: number,
  ms: number,
): Buffer {
  const bytesPerSample = bitsPerSample / 8;
  const samples = Math.round((sampleRate * ms) / 1000);
  return Buffer.alloc(samples * channels * bytesPerSample);
}

export function prependSilenceMs(wav: Buffer, ms: number): Buffer {
  const parsed = parseWav(wav);
  const silence = silencePcm(
    parsed.sampleRate,
    parsed.channels,
    parsed.bitsPerSample,
    ms,
  );
  return writeWav({
    ...parsed,
    pcm: Buffer.concat([silence, parsed.pcm]),
  });
}

/** Concatena WAVs PCM del mismo formato. */
export function concatWavs(wavs: Buffer[]): Buffer {
  if (wavs.length === 0) throw new Error("wav_vacio");
  const parsed = wavs.map(parseWav);
  const base = parsed[0]!;
  for (const p of parsed) {
    if (
      p.sampleRate !== base.sampleRate ||
      p.channels !== base.channels ||
      p.bitsPerSample !== base.bitsPerSample
    ) {
      throw new Error("wav_formato_distinto");
    }
  }
  const gap = silencePcm(
    base.sampleRate,
    base.channels,
    base.bitsPerSample,
    80,
  );
  const pcmParts: Buffer[] = [];
  for (let i = 0; i < parsed.length; i++) {
    if (i > 0) pcmParts.push(gap);
    pcmParts.push(parsed[i]!.pcm);
  }
  return writeWav({ ...base, pcm: Buffer.concat(pcmParts) });
}

export function hashPhrase(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}
