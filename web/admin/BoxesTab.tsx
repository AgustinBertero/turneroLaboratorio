import { useCallback, useEffect, useState } from "react";

type AdminBox = {
  id: string;
  nombre: string;
  token: string;
  tipo: "secretaria" | "extraccion";
  activo: boolean;
  filaIds: string[];
};

type AdminFila = {
  id: string;
  letra: string;
  nombre: string;
  activa: boolean;
  visibleTurnero: boolean;
};

type Draft = { nombre: string; filaIds: string[] };

const SECCIONES: Array<{
  tipo: "secretaria" | "extraccion";
  titulo: string;
  descripcion: string;
}> = [
  {
    tipo: "secretaria",
    titulo: "Secretaría",
    descripcion:
      "Puestos de ingreso / autorización. Cada uno tiene su URL de llamador.",
  },
  {
    tipo: "extraccion",
    titulo: "Extracción",
    descripcion:
      "Puestos de extracción. Se llaman desde el llamador de extracción o desde la cola.",
  },
];

export function BoxesTab({
  headers,
}: {
  headers: () => Record<string, string>;
}) {
  const [boxes, setBoxes] = useState<AdminBox[]>([]);
  const [filas, setFilas] = useState<AdminFila[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [nuevos, setNuevos] = useState<
    Record<string, { nombre: string; filaIds: string[] }>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [bRes, fRes] = await Promise.all([
      fetch("/api/admin/boxes", { headers: headers() }),
      fetch("/api/admin/filas", { headers: headers() }),
    ]);
    if (!bRes.ok || !fRes.ok) {
      setError("No se pudieron cargar los boxes");
      return;
    }
    const b = (await bRes.json()) as { boxes: AdminBox[] };
    const f = (await fRes.json()) as { filas: AdminFila[] };
    setBoxes(b.boxes);
    setFilas(f.filas);
    const d: Record<string, Draft> = {};
    for (const box of b.boxes) {
      d[box.id] = { nombre: box.nombre, filaIds: box.filaIds };
    }
    setDrafts(d);
  }, [headers]);

  useEffect(() => {
    void load();
  }, [load]);

  const filasActivas = filas.filter((f) => f.activa);

  function toggleFilaList(ids: string[], filaId: string): string[] {
    return ids.includes(filaId)
      ? ids.filter((x) => x !== filaId)
      : [...ids, filaId];
  }

  async function createBox(tipo: "secretaria" | "extraccion") {
    const draft = nuevos[tipo] ?? {
      nombre: "",
      filaIds: filasActivas.map((f) => f.id),
    };
    const nombre = draft.nombre.trim();
    if (!nombre) {
      setError("Poné un nombre para el box");
      return;
    }
    setError(null);
    setOk(null);
    const res = await fetch("/api/admin/boxes", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ nombre, tipo, filaIds: draft.filaIds }),
    });
    if (!res.ok) {
      setError("No se pudo crear el box");
      return;
    }
    setNuevos({ ...nuevos, [tipo]: { nombre: "", filaIds: [] } });
    setOk(`Box «${nombre}» creado`);
    await load();
  }

  async function saveBox(box: AdminBox) {
    const d = drafts[box.id];
    if (!d) return;
    setError(null);
    setOk(null);
    if (!d.nombre.trim()) {
      setError("El nombre del box no puede quedar vacío");
      return;
    }
    const res = await fetch(`/api/admin/boxes/${box.id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({
        nombre: d.nombre.trim(),
        filaIds: d.filaIds,
      }),
    });
    if (!res.ok) {
      setError("No se pudo guardar el box");
      return;
    }
    setOk(`Box «${d.nombre.trim()}» guardado`);
    await load();
  }

  async function rotarToken(box: AdminBox) {
    if (
      !window.confirm(
        `¿Regenerar el token de «${box.nombre}»?\n\nLa URL actual dejará de funcionar. Vas a tener que cargar la nueva en ese dispositivo.`,
      )
    ) {
      return;
    }
    setError(null);
    setOk(null);
    const res = await fetch(`/api/admin/boxes/${box.id}/rotar-token`, {
      method: "POST",
      headers: headers(),
    });
    if (!res.ok) {
      setError("No se pudo regenerar el token");
      return;
    }
    setOk(`Token de «${box.nombre}» regenerado`);
    await load();
  }

  async function toggleActivo(box: AdminBox) {
    setError(null);
    setOk(null);
    const res = await fetch(`/api/admin/boxes/${box.id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ activo: !box.activo }),
    });
    if (!res.ok) {
      setError("No se pudo cambiar el estado del box");
      return;
    }
    setOk(box.activo ? `Box «${box.nombre}» desactivado` : `Box «${box.nombre}» reactivado`);
    await load();
  }

  return (
    <>
      {error ? <div className="ad-error">{error}</div> : null}
      {ok ? <div className="ad-ok">{ok}</div> : null}
      {SECCIONES.map((sec) => {
        const lista = boxes.filter((b) => b.tipo === sec.tipo);
        const nuevo = nuevos[sec.tipo] ?? {
          nombre: "",
          filaIds: filasActivas.map((f) => f.id),
        };
        return (
          <section className="ad-card" key={sec.tipo}>
            <h2>{sec.titulo}</h2>
            <p className="ad-muted">{sec.descripcion}</p>
            {lista.length === 0 ? (
              <p className="ad-muted">No hay boxes en esta área.</p>
            ) : (
              <div className="ad-boxes">
                {lista.map((box) => {
                  const d = drafts[box.id] ?? {
                    nombre: box.nombre,
                    filaIds: box.filaIds,
                  };
                  return (
                    <div
                      className={`ad-call${box.activo ? "" : " ad-row-off"}`}
                      key={box.id}
                    >
                      <div className="ad-box-head">
                        <label className="ad-inline" style={{ flex: 1 }}>
                          Nombre
                          <input
                            value={d.nombre}
                            aria-label={`Nombre ${box.nombre}`}
                            onChange={(e) =>
                              setDrafts({
                                ...drafts,
                                [box.id]: { ...d, nombre: e.target.value },
                              })
                            }
                          />
                        </label>
                        {box.activo ? null : (
                          <span className="ad-chip">inactivo</span>
                        )}
                      </div>
                      <div className="ad-muted">
                        URL llamador:{" "}
                        <span className="ad-mono">/llamador/{box.token}/</span>
                      </div>
                      <div className="ad-filas-checks">
                        <span className="ad-muted">Atiende filas:</span>
                        {filasActivas.map((f) => (
                          <label key={f.id} className="ad-check">
                            <input
                              type="checkbox"
                              checked={d.filaIds.includes(f.id)}
                              onChange={(e) =>
                                setDrafts({
                                  ...drafts,
                                  [box.id]: {
                                    ...d,
                                    filaIds: e.target.checked
                                      ? [...d.filaIds, f.id]
                                      : d.filaIds.filter((x) => x !== f.id),
                                  },
                                })
                              }
                            />
                            {f.letra}
                            {f.visibleTurnero ? "" : " (interna)"}
                          </label>
                        ))}
                      </div>
                      <div className="ad-actions">
                        <button
                          type="button"
                          className="ad-btn"
                          onClick={() => void saveBox(box)}
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          className="ad-btn secondary"
                          onClick={() => void toggleActivo(box)}
                        >
                          {box.activo ? "Desactivar" : "Reactivar"}
                        </button>
                        <button
                          type="button"
                          className="ad-btn secondary"
                          onClick={() => void rotarToken(box)}
                          title="Invalida la URL actual y genera una nueva"
                        >
                          Regenerar token
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <h3 className="ad-sub-title">Agregar box de {sec.titulo.toLowerCase()}</h3>
            <form
              className="ad-row"
              onSubmit={(e) => {
                e.preventDefault();
                void createBox(sec.tipo);
              }}
            >
              <label className="ad-inline" style={{ flex: 1.5 }}>
                Nombre
                <input
                  value={nuevo.nombre}
                  placeholder={`Ej. ${sec.tipo === "secretaria" ? "Secretaría 5" : "Extracción 4"}`}
                  onChange={(e) =>
                    setNuevos({
                      ...nuevos,
                      [sec.tipo]: { ...nuevo, nombre: e.target.value },
                    })
                  }
                  required
                />
              </label>
              <div className="ad-filas-checks" style={{ flex: 2 }}>
                <span className="ad-muted">Filas:</span>
                {filasActivas.map((f) => (
                  <label key={f.id} className="ad-check">
                    <input
                      type="checkbox"
                      checked={nuevo.filaIds.includes(f.id)}
                      onChange={(e) =>
                        setNuevos({
                          ...nuevos,
                          [sec.tipo]: {
                            ...nuevo,
                            filaIds: toggleFilaList(nuevo.filaIds, f.id),
                          },
                        })
                      }
                    />
                    {f.letra}
                  </label>
                ))}
              </div>
              <button className="ad-btn" type="submit">
                Agregar box
              </button>
            </form>
          </section>
        );
      })}
    </>
  );
}
