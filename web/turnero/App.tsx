import { useCallback, useEffect, useState } from "react";
import { applyThemeFromApi } from "../shared/applyTheme";
import { BertiumCredit } from "../shared/BertiumCredit";

type Fila = {
  id: string;
  letra: string;
  nombre: string;
  preferencial: boolean;
  esperando: number;
};

type EmitResponse = {
  turno: { numeroPublico: string; impreso: boolean };
  printError: string | null;
};

export function App() {
  // Heartbeat para el watchdog del kiosco (detecta Chromium colgado).
  useEffect(() => {
    const ping = () => {
      void fetch("/api/turnero/heartbeat", { method: "POST" }).catch(() => {});
    };
    ping();
    const id = window.setInterval(ping, 20000);
    return () => window.clearInterval(id);
  }, []);

  const [filas, setFilas] = useState<Fila[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<{
    numero: string;
    warn: string | null;
  } | null>(null);

  useEffect(() => {
    void applyThemeFromApi();
  }, []);

  const loadFilas = useCallback(async () => {
    try {
      const res = await fetch("/api/filas");
      if (!res.ok) throw new Error("No se pudieron cargar los trámites");
      const data = (await res.json()) as { filas: Fila[] };
      setFilas(data.filas);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de red");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFilas();
  }, [loadFilas]);

  useEffect(() => {
    if (!ticket) return;
    const t = window.setTimeout(() => {
      setTicket(null);
      void loadFilas();
    }, 5500);
    return () => window.clearTimeout(t);
  }, [ticket, loadFilas]);

  async function emitir(filaId: string) {
    if (busyId) return;
    setBusyId(filaId);
    setError(null);
    try {
      const res = await fetch("/api/turnos", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ filaId }),
      });
      if (!res.ok) throw new Error("No se pudo emitir el turno");
      const data = (await res.json()) as EmitResponse;
      const printHint = data.printError
        ? `No se pudo imprimir (${data.printError}). Anotá el número.`
        : "No se pudo imprimir. Anotá el número.";
      setTicket({
        numero: data.turno.numeroPublico,
        warn: data.turno.impreso ? null : printHint,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al emitir");
    } finally {
      setBusyId(null);
    }
  }

  if (ticket) {
    return (
      <div className="overlay" role="status" aria-live="polite">
        <div className="hint">Tu número</div>
        <div className="numero">{ticket.numero}</div>
        <div className="hint-action">Cortá el ticket hacia un costado</div>
        <div className="hint-sub">
          Tironeá el papel hacia un lado. No lo empujes hacia adentro.
        </div>
        {ticket.warn ? <div className="warn">{ticket.warn}</div> : null}
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="brand">
        <img src="/brand/logo-lbc-white.png" alt="Laboratorio Bioquímico Central" />
        <div className="brand-text">
          <strong>Laboratorio Bioquímico Central</strong>
          <span>Elegí tu trámite</span>
        </div>
      </header>

      {error ? <div className="error-banner">{error}</div> : null}

      {loading ? (
        <p className="fila-meta">Cargando trámites…</p>
      ) : filas.length === 0 ? (
        <div className="empty-filas" role="status">
          <p>No hay trámites activos.</p>
          <p className="fila-meta">Avisá en recepción / administración.</p>
          <button
            type="button"
            className="fila-btn"
            onClick={() => {
              setLoading(true);
              void loadFilas();
            }}
          >
            <span className="fila-nombre">Reintentar</span>
          </button>
        </div>
      ) : (
        <div className="grid">
          {filas.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`fila-btn${f.preferencial ? " preferencial" : ""}`}
              disabled={busyId !== null}
              onClick={() => void emitir(f.id)}
            >
              <span className="fila-main">
                <span className="fila-letra">{f.letra}</span>
                <span className="fila-nombre">{f.nombre}</span>
              </span>
              <span className="fila-meta">
                {f.esperando === 0
                  ? "Sin espera"
                  : `${f.esperando} en espera`}
              </span>
            </button>
          ))}
        </div>
      )}

      <BertiumCredit />
    </div>
  );
}
