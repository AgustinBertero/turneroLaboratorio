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

type Resumen = { atendidos: number; ausentes: number; derivados: number };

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

  useEffect(() => {
    void applyThemeFromApi();
    void registerLlamadorServiceWorker();
  }, []);

  useEffect(() => {
    if (!estado?.box.nombre) return;
    const startUrl = `${window.location.pathname}${window.location.search}`;
    return attachLlamadorManifest({
      boxNombre: estado.box.nombre,
      startUrl: startUrl.endsWith("/") ? startUrl : `${startUrl}/`,
    });
  }, [estado?.box.nombre]);

  const refresh = useCallback(async (id: string) => {
    const [eRes, rRes] = await Promise.all([
      fetch(`/api/boxes/${id}/estado`, { headers: authHeaders }),
      fetch(`/api/boxes/${id}/resumen-dia`, { headers: authHeaders }),
    ]);
    if (!eRes.ok || !rRes.ok) {
      throw new Error("No se pudo actualizar el estado del box");
    }
    setEstado((await eRes.json()) as Estado);
    setResumen((await rRes.json()) as Resumen);
  }, [authHeaders]);

  useEffect(() => {
    if (!token) {
      setError("Falta el token del box en la URL (/llamador/<token>)");
      setBootFailed(true);
      return;
    }
    void (async () => {
      try {
        const res = await fetch(`/api/boxes/by-token/${token}`);
        if (!res.ok) throw new Error("Token de box inválido");
        const data = (await res.json()) as { box: { id: string } };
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

  // Live: colas se actualizan solas cuando alguien saca turno en el POS
  useEffect(() => {
    if (!boxId || bootFailed) return;
    const tick = () => {
      void refresh(boxId).catch(() => {
        /* silencioso: el próximo tick reintenta */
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

  async function action(
    path: string,
    body?: unknown,
    method: "POST" | "PATCH" = "POST",
  ) {
    if (!boxId || busy) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      const headers: Record<string, string> = { ...authHeaders };
      const payload = body === undefined ? undefined : JSON.stringify(body);
      if (payload !== undefined) {
        headers["content-type"] = "application/json";
      }
      const res = await fetch(`/api/boxes/${boxId}/${path}`, {
        method,
        headers,
        body: payload,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as {
          error?: { message?: string };
          message?: string;
        } | null;
        throw new Error(
          data?.error?.message ?? data?.message ?? "Acción fallida",
        );
      }
      const data = (await res.json().catch(() => null)) as {
        turno?: Turno | null;
      } | null;
      if (
        (path === "llamar-siguiente" || path === "volver-a-llamar") &&
        data &&
        data.turno == null
      ) {
        setInfo(
          path === "llamar-siguiente"
            ? "No hay turnos en espera"
            : "No hay turno llamado para repetir",
        );
      }
      await refresh(boxId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  }

  if (!estado && !error) {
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

  return (
    <div className="ll-shell">
      <div className="ll-top">
        <div className="ll-brand">
          <img
            src="/brand/logo-lbc-white.png"
            alt="Laboratorio Bioquímico Central"
          />
          <h1>{estado.box.nombre}</h1>
        </div>
      </div>

      <InstallHint boxNombre={estado.box.nombre} />

      {error ? <div className="ll-error" role="alert">{error}</div> : null}
      {info ? <div className="ll-info" role="status">{info}</div> : null}

      <section className={`ll-actual${actual ? "" : " empty"}`}>
        <div className="label">Turno actual</div>
        <div className="numero">{actual?.numeroPublico ?? "—"}</div>
        {actual?.apellido ? (
          <div className="label">{actual.apellido}</div>
        ) : null}
        <div className="label">
          {actual ? "En atención / llamado" : "Sin llamado"}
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
        </section>
      ) : null}

      <BertiumCredit />
    </div>
  );
}
