import { useCallback, useEffect, useMemo, useState } from "react";
import { applyThemeFromApi } from "../shared/applyTheme";
import { BertiumCredit } from "../shared/BertiumCredit";
import {
  attachLlamadorManifest,
  registerLlamadorServiceWorker,
} from "../shared/llamadorPwa";
import { InstallHint } from "./InstallHint";

type Fila = {
  id: string;
  letra: string;
  nombre: string;
  esperando: number;
};

type Turno = {
  id: string;
  numeroPublico: string;
  apellido?: string | null;
  filaId: string;
  estado: string;
};

type Estado = {
  box: { id: string; nombre: string; tipo?: "secretaria" | "extraccion" };
  turnoActual: Turno | null;
  filas: Fila[];
};

type Resumen = { atendidos: number; ausentes: number; derivados: number; enviadosExtraccion?: number };

type AreaBox = { id: string; nombre: string; tipo: string };

function tokenFromPath(): string | null {
  const parts = window.location.pathname.split("/").filter(Boolean);
  // /llamador/<token>/...
  if (parts[0] === "llamador" && parts[1]) return parts[1];
  const q = new URLSearchParams(window.location.search).get("token");
  return q;
}

export function App() {
  const token = useMemo(() => tokenFromPath(), []);
  const [boxId, setBoxId] = useState<string | null>(null);
  const [areaBoxes, setAreaBoxes] = useState<AreaBox[] | null>(null);
  const [areaNombre, setAreaNombre] = useState<string | null>(null);
  const [estado, setEstado] = useState<Estado | null>(null);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [destino, setDestino] = useState("");
  const [apellidoInput, setApellidoInput] = useState("");
  const [bootFailed, setBootFailed] = useState(false);

  const authHeaders = useMemo(
    () => ({
      "x-box-token": token ?? "",
    }),
    [token],
  );

  const isArea = areaBoxes !== null;

  useEffect(() => {
    void applyThemeFromApi();
    void registerLlamadorServiceWorker();
  }, []);

  useEffect(() => {
    const title = estado?.box.nombre ?? areaNombre;
    if (!title) return;
    const startUrl = `${window.location.pathname}${window.location.search}`;
    return attachLlamadorManifest({
      boxNombre: title,
      startUrl: startUrl.endsWith("/") ? startUrl : `${startUrl}/`,
    });
  }, [estado?.box.nombre, areaNombre]);

  const refresh = useCallback(
    async (id: string) => {
      const [eRes, rRes] = await Promise.all([
        fetch(`/api/boxes/${id}/estado`, { headers: authHeaders }),
        fetch(`/api/boxes/${id}/resumen-dia`, { headers: authHeaders }),
      ]);
      if (!eRes.ok || !rRes.ok) {
        throw new Error("No se pudo actualizar el estado del box");
      }
      setEstado((await eRes.json()) as Estado);
      setResumen((await rRes.json()) as Resumen);
    },
    [authHeaders],
  );

  useEffect(() => {
    if (!token) {
      setError("Falta el token del box en la URL (/llamador/<token>)");
      setBootFailed(true);
      return;
    }
    void (async () => {
      try {
        const areaRes = await fetch(`/api/areas/by-token/${token}`);
        if (areaRes.ok) {
          const data = (await areaRes.json()) as {
            area: { nombre: string };
            boxes: AreaBox[];
          };
          if (!data.boxes.length) {
            throw new Error("No hay boxes de extracción configurados");
          }
          setAreaBoxes(data.boxes);
          setAreaNombre(data.area.nombre);
          setBoxId(data.boxes[0]!.id);
          await refresh(data.boxes[0]!.id);
          setError(null);
          setBootFailed(false);
          return;
        }

        const res = await fetch(`/api/boxes/by-token/${token}`);
        if (!res.ok) throw new Error("Token de box inválido");
        const data = (await res.json()) as { box: { id: string } };
        setAreaBoxes(null);
        setAreaNombre(null);
        setBoxId(data.box.id);
        await refresh(data.box.id);
        setError(null);
        setBootFailed(false);
      } catch (err) {
        setBootFailed(true);
        setError(err instanceof Error ? err.message : "Error");
      }
    })();
  }, [token, refresh]);

  useEffect(() => {
    if (!boxId || bootFailed) return;
    const tick = () => {
      void refresh(boxId).catch(() => {
        /* silencioso */
      });
    };
    const id = window.setInterval(tick, 2000);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [boxId, bootFailed, refresh]);

  async function selectBox(id: string) {
    if (id === boxId || busy) return;
    setBusy(true);
    setError(null);
    try {
      setBoxId(id);
      await refresh(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  async function action(
    path: string,
    body?: Record<string, unknown>,
    method: "POST" | "PATCH" = "POST",
  ) {
    if (!boxId || busy) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch(`/api/boxes/${boxId}/${path}`, {
        method,
        headers: {
          ...authHeaders,
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(errBody?.error?.message ?? `Error ${res.status}`);
      }
      if (
        (path === "llamar-siguiente" || path === "volver-a-llamar") &&
        estado
      ) {
        setInfo(
          path === "llamar-siguiente"
            ? `Llamado en ${estado.box.nombre}`
            : "Rellamado",
        );
      }
      if (path === "reimprimir") {
        const body = (await res.json()) as {
          ok: boolean;
          printError?: string | null;
        };
        if (!body.ok) {
          throw new Error(body.printError ?? "No se pudo imprimir el ticket");
        }
        setInfo("Ticket reimpreso");
      }
      await refresh(boxId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  if (!bootFailed && (!boxId || !estado)) {
    return (
      <div className="ll-shell">
        <p>Cargando llamador…</p>
      </div>
    );
  }

  if (bootFailed || !boxId || !estado) {
    return (
      <div className="ll-shell">
        <div className="ll-top">
          <div className="ll-brand">
            <img
              src="/brand/logo-lbc-white.png"
              alt="Laboratorio Bioquímico Central"
            />
            <h1>Llamador</h1>
          </div>
        </div>
        <div className="ll-error" role="alert">
          {error ?? "No se pudo abrir el box"}
        </div>
        <p style={{ color: "var(--grey)" }}>
          Revisá el enlace del box o pedí uno nuevo en administración.
        </p>
      </div>
    );
  }

  const actual = estado.turnoActual;
  const titulo = isArea
    ? `${areaNombre ?? "Extracción"} · ${estado.box.nombre}`
    : estado.box.nombre;

  return (
    <div className="ll-shell">
      <div className="ll-top">
        <div className="ll-brand">
          <img
            src="/brand/logo-lbc-white.png"
            alt="Laboratorio Bioquímico Central"
          />
          <h1>{titulo}</h1>
        </div>
      </div>

      <InstallHint boxNombre={titulo} />

      {isArea && areaBoxes ? (
        <section className="ll-box-pick" aria-label="Elegir box">
          <div className="ll-box-pick-label">Llamar en</div>
          <div className="ll-box-pick-grid">
            {areaBoxes.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`ll-btn${b.id === boxId ? " primary" : ""}`}
                disabled={busy}
                onClick={() => void selectBox(b.id)}
              >
                {b.nombre}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {error ? <div className="ll-error" role="alert">{error}</div> : null}
      {info ? <div className="ll-info" role="status">{info}</div> : null}

      <section className={`ll-actual${actual ? "" : " empty"}`}>
        <div className="label">Turno actual</div>
        <div className="numero">{actual?.numeroPublico ?? "—"}</div>
        {actual?.apellido ? (
          <div className="label">{actual.apellido}</div>
        ) : null}
        <div className="label">
          {actual
            ? isArea
              ? `En ${estado.box.nombre}`
              : "En atención / llamado"
            : isArea
              ? "Sin llamado — elegí box y llamá"
              : "Sin llamado"}
        </div>
      </section>

      <div className="ll-actions">
        <button
          type="button"
          className="ll-btn primary full"
          disabled={busy}
          onClick={() => void action("llamar-siguiente")}
        >
          Llamar siguiente
          {isArea ? ` → ${estado.box.nombre}` : ""}
        </button>
        <button
          type="button"
          className="ll-btn"
          disabled={busy || !actual}
          onClick={() => void action("volver-a-llamar")}
        >
          Volver a llamar
        </button>
        <button
          type="button"
          className="ll-btn"
          disabled={busy || !actual}
          onClick={() => void action("reimprimir")}
        >
          Reimprimir ticket
        </button>
        <button
          type="button"
          className="ll-btn"
          disabled={busy || !actual}
          onClick={() => void action("atendido")}
        >
          Atendido
        </button>
        <button
          type="button"
          className="ll-btn danger"
          disabled={busy || !actual}
          onClick={() => void action("ausente")}
        >
          Ausente
        </button>
      </div>

      {actual && estado.box.tipo !== "extraccion" ? (
        <div className="ll-derive">
          <label>
            Apellido del paciente
            <input
              value={apellidoInput}
              onChange={(e) => setApellidoInput(e.target.value)}
              placeholder={actual.apellido ?? "Ej. Bertero"}
              maxLength={80}
            />
          </label>
          <button
            type="button"
            className="ll-btn"
            disabled={busy || !apellidoInput.trim()}
            onClick={() =>
              void action(
                "apellido",
                { apellido: apellidoInput.trim() },
                "PATCH",
              ).then(() => setApellidoInput(""))
            }
          >
            Guardar apellido
          </button>
          <button
            type="button"
            className="ll-btn primary"
            disabled={busy}
            onClick={() => void action("enviar-extraccion")}
          >
            Enviar a extracción
          </button>
        </div>
      ) : null}

      {actual ? (
        <div className="ll-derive">
          <select
            value={destino}
            onChange={(e) => setDestino(e.target.value)}
            aria-label="Fila destino"
          >
            <option value="">Derivar a…</option>
            {estado.filas
              .filter((f) => f.id !== actual.filaId)
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.letra} — {f.nombre}
                </option>
              ))}
          </select>
          <button
            type="button"
            className="ll-btn"
            disabled={busy || !destino}
            onClick={() =>
              void action("derivar", { filaIdDestino: destino }).then(() =>
                setDestino(""),
              )
            }
          >
            Derivar
          </button>
        </div>
      ) : null}

      <section className="ll-filas" aria-label="Filas">
        {estado.filas.map((f) => (
          <div key={f.id} className="ll-fila">
            <div>
              <strong>
                {f.letra} · {f.nombre}
              </strong>
            </div>
            <div className="count">{f.esperando}</div>
          </div>
        ))}
      </section>

      {resumen ? (
        <section className="ll-resumen" aria-label="Resumen del día">
          <div>
            <div className="n">{resumen.atendidos}</div>
            <div className="l">Atendidos</div>
          </div>
          <div>
            <div className="n">{resumen.ausentes}</div>
            <div className="l">Ausentes</div>
          </div>
          <div>
            <div className="n">{resumen.derivados}</div>
            <div className="l">Derivados</div>
          </div>
          <div>
            <div className="n">{resumen.enviadosExtraccion ?? 0}</div>
            <div className="l">A extracción</div>
          </div>
        </section>
      ) : null}

      <BertiumCredit />
    </div>
  );
}
