/**
 * Fragmentos de audio locales (sin TTS).
 * Convención: letra, dígitos del número, "box", dígito(s) del box.
 */
export function buildAudioSequence(
  numeroPublico: string,
  box: string,
): string[] {
  const match = /^([A-Za-z]+)-(\d+)$/.exec(numeroPublico.trim());
  if (!match) throw new Error(`numero_invalido:${numeroPublico}`);
  const letra = match[1]!.toUpperCase();
  const digits = match[2]!.split("");

  const boxDigits = (box.match(/\d+/g) ?? []).join("");
  if (!boxDigits) throw new Error(`box_sin_numero:${box}`);

  return [letra, ...digits, "box", ...boxDigits.split("")];
}
