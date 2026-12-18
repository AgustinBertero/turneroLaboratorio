import { describe, expect, it } from "vitest";
import {
  donutDash,
  filasTabla,
  horaRangoLabel,
  lineChartPoints,
  niceChartMax,
  pointsAttr,
  rangoVacio,
  sinDatosStats,
} from "./admin-charts.js";

describe("horaRangoLabel", () => {
  it("convierte la hora al rango horario real", () => {
    expect(horaRangoLabel("09")).toBe("09–10 h");
    expect(horaRangoLabel("00")).toBe("00–01 h");
    expect(horaRangoLabel("23")).toBe("23–24 h");
  });

  it("si no es hora numérica devuelve el valor original", () => {
    expect(horaRangoLabel("raro")).toBe("raro");
  });
});

describe("filasTabla", () => {
  it("excluye la fila interna oculta del turnero", () => {
    const filas = [
      { letra: "A", visibleTurnero: true },
      { letra: "B", visibleTurnero: true },
      { letra: "X", visibleTurnero: false },
    ];
    expect(filasTabla(filas).map((f) => f.letra)).toEqual(["A", "B"]);
  });
});

describe("estados vacíos", () => {
  it("sinDatosStats es true solo si todo está en cero", () => {
    const cero = {
      emitidos: 0,
      atendidos: 0,
      ausentes: 0,
      enEsperaAhora: 0,
      derivados: 0,
      impresionFallida: 0,
      tasaAusenciaPct: 0,
    };
    expect(sinDatosStats(cero)).toBe(true);
    expect(sinDatosStats({ ...cero, emitidos: 1 })).toBe(false);
    expect(sinDatosStats({ ...cero, enEsperaAhora: 2 })).toBe(false);
  });

  it("rangoVacio es true si todos los días tienen 0 emitidos", () => {
    expect(
      rangoVacio([
        { fecha: "2026-12-01", emitidos: 0, atendidos: 0 },
        { fecha: "2026-12-02", emitidos: 0, atendidos: 0 },
      ]),
    ).toBe(true);
    expect(
      rangoVacio([
        { fecha: "2026-12-01", emitidos: 0, atendidos: 0 },
        { fecha: "2026-12-02", emitidos: 3, atendidos: 1 },
      ]),
    ).toBe(false);
    expect(rangoVacio([])).toBe(true);
  });
});

describe("gráficos SVG", () => {
  it("niceChartMax redondea hacia arriba a 1/2/5 × 10^n", () => {
    expect(niceChartMax([])).toBe(1);
    expect(niceChartMax([0, 0])).toBe(1);
    expect(niceChartMax([3])).toBe(5);
    expect(niceChartMax([4, 7])).toBe(10);
    expect(niceChartMax([12])).toBe(20);
    expect(niceChartMax([45])).toBe(50);
    expect(niceChartMax([70])).toBe(100);
  });

  it("lineChartPoints ubica los valores dentro del área del gráfico", () => {
    const pts = lineChartPoints([0, 10], {
      width: 120,
      height: 60,
      padX: 10,
      padY: 10,
    });
    expect(pts).toHaveLength(2);
    expect(pts[0]).toEqual({ x: 10, y: 50 });
    expect(pts[1]).toEqual({ x: 110, y: 10 });

    const empty = lineChartPoints([], {
      width: 120,
      height: 60,
      padX: 10,
      padY: 10,
    });
    expect(empty).toEqual([]);

    const single = lineChartPoints([5], {
      width: 120,
      height: 60,
      padX: 10,
      padY: 10,
    });
    expect(single).toHaveLength(1);
    expect(single[0]!.x).toBe(60);
  });

  it("pointsAttr arma el atributo de polyline", () => {
    expect(pointsAttr([{ x: 1, y: 2 }, { x: 3.456, y: 4 }])).toBe("1,2 3.46,4");
    expect(pointsAttr([])).toBe("");
  });

  it("donutDash reparte el arco según el total", () => {
    expect(donutDash(25, 100, 100)).toBe(25);
    expect(donutDash(0, 0, 100)).toBe(0);
    expect(donutDash(1, 3, 90)).toBeCloseTo(30);
  });
});
