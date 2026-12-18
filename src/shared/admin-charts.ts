export type FilaStats = {
  letra: string;
  visibleTurnero?: boolean;
};

/** "09" → "09–10 h" (rango horario real que representa la hora). */
export function horaRangoLabel(hora: string): string {
  if (!/^\d{1,2}$/.test(hora)) return hora;
  const h = Number(hora);
  if (h < 0 || h > 23) return hora;
  const start = String(h).padStart(2, "0");
  const end = String(h + 1).padStart(2, "0");
  return `${start}–${end} h`;
}

/** Filas visibles en tablas de estadísticas (excluye la interna X de extracción). */
export function filasTabla<T extends FilaStats>(filas: T[]): T[] {
  return filas.filter((f) => f.visibleTurnero !== false);
}

export type TotalesStats = {
  emitidos: number;
  atendidos: number;
  ausentes: number;
  enEsperaAhora: number;
  derivados: number;
  impresionFallida: number;
  tasaAusenciaPct: number;
};

export function sinDatosStats(t: TotalesStats): boolean {
  return (
    t.emitidos === 0 &&
    t.atendidos === 0 &&
    t.ausentes === 0 &&
    t.enEsperaAhora === 0 &&
    t.derivados === 0 &&
    t.impresionFallida === 0 &&
    t.tasaAusenciaPct === 0
  );
}

export function rangoVacio<T extends { emitidos: number }>(
  dias: T[],
): boolean {
  return dias.every((d) => d.emitidos === 0);
}

/** Máximo "lindo" para el eje Y: 1, 2, 5 × 10^n. */
export function niceChartMax(values: number[]): number {
  const max = Math.max(0, ...values);
  if (max <= 0) return 1;
  const exp = Math.floor(Math.log10(max));
  const base = 10 ** exp;
  const norm = max / base;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * base;
}

export type ChartPoint = { x: number; y: number };

export function lineChartPoints(
  values: number[],
  opts: {
    width: number;
    height: number;
    padX: number;
    padY: number;
    max?: number;
  },
): ChartPoint[] {
  if (values.length === 0) return [];
  const max = opts.max ?? niceChartMax(values);
  const innerW = opts.width - opts.padX * 2;
  const innerH = opts.height - opts.padY * 2;
  const n = values.length;
  return values.map((v, i) => ({
    x: n === 1 ? opts.width / 2 : opts.padX + (i / (n - 1)) * innerW,
    y: opts.height - opts.padY - (Math.max(0, v) / max) * innerH,
  }));
}

export function pointsAttr(points: ChartPoint[]): string {
  return points
    .map((p) => `${Number(p.x.toFixed(2))},${Number(p.y.toFixed(2))}`)
    .join(" ");
}

export function donutDash(
  value: number,
  total: number,
  circumference: number,
): number {
  if (total <= 0) return 0;
  return (Math.max(0, value) / total) * circumference;
}
