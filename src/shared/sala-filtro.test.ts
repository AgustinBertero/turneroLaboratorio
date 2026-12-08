import { describe, expect, it } from "vitest";
import {
  filterSalaSnapshot,
  salaVistaFromPath,
  tituloSalaVista,
} from "./sala-filtro.js";
import type { SalaSnapshot } from "./ws-reconnect.js";

const snap: SalaSnapshot = {
  actual: {
    numeroPublico: "A-002",
    apellido: null,
    boxNombre: "Extracción 1",
    boxTipo: "extraccion",
  },
  recientes: [
    {
      numeroPublico: "A-001",
      apellido: "Perez",
      boxNombre: "Secretaría 1",
      boxTipo: "secretaria",
    },
    {
      numeroPublico: "B-001",
      apellido: null,
      boxNombre: "Extracción 2",
      boxTipo: "extraccion",
    },
  ],
};

describe("salaVistaFromPath", () => {
  it("detecta secretaria y extraccion", () => {
    expect(salaVistaFromPath("/sala/secretaria/")).toBe("secretaria");
    expect(salaVistaFromPath("/sala/extraccion")).toBe("extraccion");
    expect(salaVistaFromPath("/sala/")).toBe("todas");
  });
});

describe("filterSalaSnapshot", () => {
  it("filtra actual y recientes por tipo", () => {
    const sec = filterSalaSnapshot(snap, "secretaria");
    expect(sec.actual).toBeNull();
    expect(sec.recientes).toHaveLength(1);
    expect(sec.recientes[0]?.numeroPublico).toBe("A-001");

    const ext = filterSalaSnapshot(snap, "extraccion");
    expect(ext.actual?.numeroPublico).toBe("A-002");
    expect(ext.recientes).toHaveLength(1);
    expect(ext.recientes[0]?.boxNombre).toBe("Extracción 2");
  });
});

describe("tituloSalaVista", () => {
  it("titulos claros", () => {
    expect(tituloSalaVista("secretaria")).toBe("Secretaría");
    expect(tituloSalaVista("extraccion")).toBe("Extracción");
  });
});
