/** Aviso sonoro único (sin voz / sin dígitos). */
const CHIME_URL = "/voz/chime.wav";

export async function playTurnoAnnouncement(
  ctx: AudioContext,
  _numeroPublico?: string,
  _boxNombre?: string,
  _audioUrl?: string | null,
): Promise<void> {
  const res = await fetch(CHIME_URL);
  if (!res.ok) return;
  const buf = await res.arrayBuffer();
  const decoded = await ctx.decodeAudioData(buf.slice(0));
  const src = ctx.createBufferSource();
  src.buffer = decoded;
  src.connect(ctx.destination);
  src.start();
}
