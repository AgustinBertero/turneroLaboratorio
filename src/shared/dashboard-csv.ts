export type RangoCsvRow = {
  fecha: string;
  emitidos: number;
  atendidos: number;
  ausentes: number;
  esperaPromedioMin: number;
  atencionPromedioMin: number;
  picoHora: string | null;
  picoCantidad: number;
};

const HEADER =
  "fecha,emitidos,atendidos,ausentes,espera_prom_min,atencion_prom_min,pico_hora,pico_cantidad";

export function rangoToCsv(rows: RangoCsvRow[]): string {
  const lines = [HEADER];
  for (const r of rows) {
    lines.push(
      [
        r.fecha,
        r.emitidos,
        r.atendidos,
        r.ausentes,
        r.esperaPromedioMin,
        r.atencionPromedioMin,
        r.picoHora ?? "",
        r.picoCantidad,
      ].join(","),
    );
  }
  return lines.join("\n");
}
