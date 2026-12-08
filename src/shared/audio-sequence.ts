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
  // A-008 → "8" (sin ceros a la izquierda); A-100 → "100"
  const digits = match[2]!.replace(/^0+(?=\d)/, "").split("");

  // Solo el último grupo numérico del nombre ("Secretaría 2" → "2")
  const grupos = box.match(/\d+/g) ?? [];
  const boxDigits = grupos.at(-1) ?? "";
  if (!boxDigits) throw new Error(`box_sin_numero:${box}`);

  return [letra, ...digits, "box", ...boxDigits.split("")];
}
