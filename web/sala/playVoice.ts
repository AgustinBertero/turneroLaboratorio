import { buildAudioSequence } from "@shared/audio-sequence";

const cache = new Map<string, AudioBuffer>();

async function loadBuffer(
  ctx: AudioContext,
  frag: string,
): Promise<AudioBuffer | null> {
  const hit = cache.get(frag);
  if (hit) return hit;
  try {
    const res = await fetch(`/voz/${frag}.wav`);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    cache.set(frag, decoded);
    return decoded;
  } catch {
    return null;
  }
}

export async function playTurnoAnnouncement(
  ctx: AudioContext,
  numeroPublico: string,
  boxNombre: string,
): Promise<void> {
  const frags = buildAudioSequence(numeroPublico, boxNombre);
  let t = ctx.currentTime + 0.05;
  for (const frag of frags) {
    const buffer = await loadBuffer(ctx, frag);
    if (!buffer) continue;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start(t);
    // Pausa entre clips: sin esto "letra a"+"cero" se come la a
    t += buffer.duration + 0.22;
  }
}
