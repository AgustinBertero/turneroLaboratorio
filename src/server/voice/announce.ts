import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { buildAnnouncePhrase } from "../../shared/announce-phrase.js";
import { buildAudioSequence } from "../../shared/audio-sequence.js";
import {
  concatWavs,
  hashPhrase,
  prependSilenceMs,
} from "./wav-util.js";

const LEAD_SILENCE_MS = 500;

export type AnnounceOptions = {
  /** Directorio de WAV cacheados por hash de frase. */
  cacheDir: string;
  /** Fragmentos pregenerados (fallback concat). */
  fragmentsDir: string;
  /** Binario piper (default: env PIPER o "piper"). */
  piperBin?: string;
  /** Modelo .onnx (default: env PIPER_MODEL). */
  piperModel?: string;
};

export class VoiceAnnounceService {
  private readonly cacheDir: string;
  private readonly fragmentsDir: string;
  private readonly piperBin: string;
  private readonly piperModel: string | undefined;

  constructor(opts: AnnounceOptions) {
    this.cacheDir = opts.cacheDir;
    this.fragmentsDir = opts.fragmentsDir;
    this.piperBin = opts.piperBin ?? process.env.PIPER ?? "piper";
    this.piperModel =
      opts.piperModel ?? process.env.PIPER_MODEL ?? undefined;
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }

  phrase(numeroPublico: string, boxNombre: string): string {
    return buildAnnouncePhrase(numeroPublico, boxNombre);
  }

  /** Devuelve URL relativa lista para la sala. Genera WAV si falta. */
  ensure(numeroPublico: string, boxNombre: string): string {
    const text = this.phrase(numeroPublico, boxNombre);
    const hash = hashPhrase(text);
    const outPath = path.join(this.cacheDir, `${hash}.wav`);
    if (!fs.existsSync(outPath)) {
      const wav = this.synthesize(text, numeroPublico, boxNombre);
      fs.writeFileSync(outPath, wav);
    }
    return `/api/sala/anuncio/${hash}.wav`;
  }

  readCached(hash: string): Buffer | null {
    if (!/^[a-f0-9]{16}$/.test(hash)) return null;
    const p = path.join(this.cacheDir, `${hash}.wav`);
    if (!fs.existsSync(p)) return null;
    return fs.readFileSync(p);
  }

  private synthesize(
    text: string,
    numeroPublico: string,
    boxNombre: string,
  ): Buffer {
    const fromPiper = this.tryPiper(text);
    if (fromPiper) return prependSilenceMs(fromPiper, LEAD_SILENCE_MS);
    return prependSilenceMs(
      this.concatFragments(numeroPublico, boxNombre),
      LEAD_SILENCE_MS,
    );
  }

  private tryPiper(text: string): Buffer | null {
    const model = this.piperModel;
    if (!model || !fs.existsSync(model)) return null;
    const config = `${model}.json`;
    if (!fs.existsSync(config)) return null;

    const tmp = path.join(
      this.cacheDir,
      `tmp-${process.pid}-${Date.now()}.wav`,
    );
    try {
      const r = spawnSync(
        this.piperBin,
        [
          "--model",
          model,
          "--config",
          config,
          "--output_file",
          tmp,
          "--length-scale",
          "1.15",
        ],
        {
          input: text,
          encoding: "utf8",
          timeout: 30_000,
        },
      );
      if (r.status !== 0 || !fs.existsSync(tmp)) return null;
      return fs.readFileSync(tmp);
    } catch {
      return null;
    } finally {
      try {
        fs.unlinkSync(tmp);
      } catch {
        /* ignore */
      }
    }
  }

  private concatFragments(
    numeroPublico: string,
    boxNombre: string,
  ): Buffer {
    const frags = buildAudioSequence(numeroPublico, boxNombre);
    const wavs: Buffer[] = [];
    for (const f of frags) {
      const p = path.join(this.fragmentsDir, `${f}.wav`);
      if (!fs.existsSync(p)) {
        throw new Error(`fragmento_faltante:${f}`);
      }
      wavs.push(fs.readFileSync(p));
    }
    return concatWavs(wavs);
  }
}
