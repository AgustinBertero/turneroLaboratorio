export type CsvTurno = {
  numeroPublico: string;
  apellido: string | null;
  filaLetra: string;
  boxNombre: string | null;
  estado: string;
  emitidoEn: string;
  llamadoEn: string | null;
  cerradoEn: string | null;
  impreso: boolean;
};

const HEADER =
  "numero,apellido,fila,box,estado,emitido,llamado,cerrado,impreso";

function esc(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function turnosToCsv(rows: CsvTurno[]): string {
  const lines = [HEADER];
  for (const r of rows) {
    lines.push(
      [
        r.numeroPublico,
        r.apellido ?? "",
        r.filaLetra,
        r.boxNombre ?? "",
        r.estado,
        r.emitidoEn,
        r.llamadoEn ?? "",
        r.cerradoEn ?? "",
        r.impreso ? "si" : "no",
      ]
        .map(esc)
        .join(","),
    );
  }
  return lines.join("\n");
}
