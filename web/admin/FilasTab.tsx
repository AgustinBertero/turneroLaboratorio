import { useCallback, useEffect, useState } from "react";

type AdminFila = {
  id: string;
  letra: string;
  nombre: string;
  preferencial: boolean;
  activa: boolean;
  visibleTurnero: boolean;
  orden: number;
  esperando: number;
};

type Draft = { nombre: string; preferencial: boolean; orden: number };

export function FilasTab({
  headers,
}: {
  headers: () => Record<string, string>;
}) {
  const [filas, setFilas] = useState<AdminFila[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [nueva, setNueva] = useState({
    letra: "",
    nombre: "",
    preferencial: false,
    orden: 0,
  });
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/filas", { headers: headers() });
    if (!res.ok) {
      setError("No se pudieron cargar las filas");
      return;
    }
    const body = (await res.json()) as { filas: AdminFila[] };
    setFilas(body.filas);
    const d: Record<string, Draft> = {};
    for (const f of body.filas) {
      d[f.id] = {
        nombre: f.nombre,
        preferencial: f.preferencial,
        orden: f.orden,
      };
    }
    setDrafts(d);
  }, [headers]);

  useEffect(() => {
    void load();
  }, [load]);

  async function createFila(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setOk(null);
    const res = await fetch("/api/admin/filas", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        letra: nueva.letra.trim().toUpperCase(),
        nombre: nueva.nombre.trim(),
        preferencial: nueva.preferencial,
        orden: Number(nueva.orden) || 0,
      }),
    });
    if (!res.ok) {
      setError("No se pudo crear la fila (revisá letra y nombre)");
      return;
    }
    setNueva({ letra: "", nombre: "", preferencial: false, orden: 0 });
    setOk("Fila creada");
    await load();
  }

  async function saveFila(f: AdminFila) {
    const d = drafts[f.id];
    if (!d) return;
    setError(null);
    setOk(null);
    if (!d.nombre.trim()) {
      setError("El nombre no puede quedar vacío");
      return;
    }
    const res = await fetch(`/api/admin/filas/${f.id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({
        nombre: d.nombre.trim(),
        preferencial: d.preferencial,
        orden: Number(d.orden) || 0,
      }),
    });
    if (!res.ok) {
      setError("No se pudo guardar la fila");
      return;
    }
    setOk(`Fila ${f.letra} guardada`);
    await load();
  }

  async function toggleActiva(f: AdminFila) {
    setError(null);
    setOk(null);
    const res = await fetch(`/api/admin/filas/${f.id}`, {
      method: "PATCH",
      headers: headers(),
      body: JSON.stringify({ activa: !f.activa }),
    });
    if (!res.ok) {
      setError("No se pudo cambiar el estado de la fila");
      return;
    }
    setOk(f.activa ? `Fila ${f.letra} desactivada` : `Fila ${f.letra} reactivada`);
    await load();
  }

  return (
    <section className="ad-card">
      <h2>Filas del turnero</h2>
      <p className="ad-muted">
        Las filas se pueden agregar, renombrar, reordenar, marcar preferenciales
        o desactivar sin tocar código. La fila X (extracción) es interna.
      </p>
      {error ? <div className="ad-error">{error}</div> : null}
      {ok ? <div className="ad-ok">{ok}</div> : null}

      <div className="ad-table-wrap">
        <table className="ad-table">
          <thead>
            <tr>
              <th>Letra</th>
              <th>Nombre</th>
              <th>Pref.</th>
              <th>Orden</th>
              <th>Espera</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const d = drafts[f.id] ?? {
                nombre: f.nombre,
                preferencial: f.preferencial,
                orden: f.orden,
              };
              return (
                <tr key={f.id} className={f.activa ? "" : "ad-row-off"}>
                  <td>
                    <span className="ad-mono">{f.letra}</span>
                    {!f.visibleTurnero ? (
                      <span className="ad-chip" style={{ marginLeft: "0.35rem" }}>
                        interna
                      </span>
                    ) : null}
                  </td>
                  <td>
                    <input
                      aria-label={`Nombre fila ${f.letra}`}
                      value={d.nombre}
                      onChange={(e) =>
                        setDrafts({
                          ...drafts,
                          [f.id]: { ...d, nombre: e.target.value },
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`Preferencial fila ${f.letra}`}
                      checked={d.preferencial}
                      style={{ minHeight: 0, width: "1.2rem", height: "1.2rem" }}
                      onChange={(e) =>
                        setDrafts({
                          ...drafts,
                          [f.id]: { ...d, preferencial: e.target.checked },
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      aria-label={`Orden fila ${f.letra}`}
                      value={d.orden}
                      style={{ width: "4.5rem", minWidth: 0 }}
                      onChange={(e) =>
                        setDrafts({
                          ...drafts,
                          [f.id]: { ...d, orden: Number(e.target.value) },
                        })
                      }
                    />
                  </td>
                  <td>{f.esperando}</td>
                  <td>
                    {f.activa ? (
                      "activa"
                    ) : (
                      <span className="ad-chip">inactiva</span>
                    )}
                  </td>
                  <td>
                    <div className="ad-actions">
                      <button
                        type="button"
                        className="ad-btn"
                        onClick={() => void saveFila(f)}
                      >
                        Guardar
                      </button>
                      {f.letra === "X" ? null : (
                        <button
                          type="button"
                          className="ad-btn secondary"
                          onClick={() => void toggleActiva(f)}
                        >
                          {f.activa ? "Desactivar" : "Reactivar"}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h3 className="ad-sub-title">Agregar fila</h3>
      <form className="ad-row" onSubmit={(e) => void createFila(e)}>
        <label className="ad-inline">
          Letra
          <input
            maxLength={2}
            value={nueva.letra}
            onChange={(e) => setNueva({ ...nueva, letra: e.target.value })}
            required
          />
        </label>
        <label className="ad-inline" style={{ flex: 2 }}>
          Nombre
          <input
            value={nueva.nombre}
            onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })}
            required
          />
        </label>
        <label className="ad-inline">
          Orden
          <input
            type="number"
            value={nueva.orden}
            onChange={(e) =>
              setNueva({ ...nueva, orden: Number(e.target.value) })
            }
          />
        </label>
        <label
          className="ad-inline"
          style={{ flexDirection: "row", alignItems: "center", gap: "0.4rem" }}
        >
          <input
            type="checkbox"
            checked={nueva.preferencial}
            style={{ minHeight: 0, width: "1.2rem", height: "1.2rem" }}
            onChange={(e) =>
              setNueva({ ...nueva, preferencial: e.target.checked })
            }
          />
          Preferencial
        </label>
        <button className="ad-btn" type="submit">
          Agregar fila
        </button>
      </form>
    </section>
  );
}
