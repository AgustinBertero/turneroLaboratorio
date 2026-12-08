const DIGITOS: Record<string, string> = {
  "0": "cero",
  "1": "uno",
  "2": "dos",
  "3": "tres",
  "4": "cuatro",
  "5": "cinco",
  "6": "seis",
  "7": "siete",
  "8": "ocho",
  "9": "nueve",
};

/** Frase completa para un solo WAV (Piper o concat). */
export function buildAnnouncePhrase(
  numeroPublico: string,
  box: string,
): string {
  const match = /^([A-Za-z]+)-(\d+)$/.exec(numeroPublico.trim());
  if (!match) throw new Error(`numero_invalido:${numeroPublico}`);
  const letra = match[1]!.toUpperCase();
  const numWords = match[2]!
    .split("")
    .map((d) => DIGITOS[d] ?? d)
    .join(" ");

  const grupos = box.match(/\d+/g) ?? [];
  const boxNum = grupos.at(-1);
  if (!boxNum) throw new Error(`box_sin_numero:${box}`);
  const boxWords = boxNum
    .split("")
    .map((d) => DIGITOS[d] ?? d)
    .join(" ");

  return `Turno ${letra}, ${numWords}. Pase al box ${boxWords}.`;
}
