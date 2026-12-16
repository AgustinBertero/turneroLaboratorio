import { useEffect, useRef, useState } from "react";
import {
  createSalaSocket,
  type SalaConnStatus,
  type SalaSnapshot,
} from "@shared/ws-reconnect";
import {
  filterSalaSnapshot,
  salaVistaFromPath,
  tituloSalaVista,
  type SalaVista,
} from "@shared/sala-filtro";
import { applyThemeFromApi } from "../shared/applyTheme";
import { BertiumCredit } from "../shared/BertiumCredit";
import { playTurnoAnnouncement } from "./playVoice";

const RECIENTES_VISIBLE = 9;
const VISTA: SalaVista = salaVistaFromPath(window.location.pathname);

function wsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.host}/ws`;
}

function applyVista(snap: SalaSnapshot): SalaSnapshot {
  return filterSalaSnapshot(snap, VISTA);
}

export function App() {
  const [snap, setSnap] = useState<SalaSnapshot>({
    actual: null,
    recientes: [],
  });
  const [unlocked, setUnlocked] = useState(false);
  const [conn, setConn] = useState<SalaConnStatus>("connecting");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mensaje, setMensaje] = useState("");
  const [now, setNow] = useState(() => new Date());
  const audioCtx = useRef<AudioContext | null>(null);
  const lastAnnounced = useRef<string | null>(null);

  useEffect(() => {
    void applyThemeFromApi();
    void fetch("/api/theme")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { salaMensaje?: string } | null) => {
        if (data?.salaMensaje !== undefined) setMensaje(data.salaMensaje);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw-sala.js").catch(() => {});
    }
  }, []);

  useEffect(() => {
    const q =
      VISTA === "todas" ? "" : `?tipo=${encodeURIComponent(VISTA)}`;
    void fetch(`/api/sala/estado${q}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("No se pudo cargar el estado de sala");
        return r.json() as Promise<SalaSnapshot>;
      })
      .then((data) => {
        setSnap(applyVista(data));
        setLoadError(null);
      })
      .catch(() => {
        setLoadError("Sin datos del servidor local. Reintentando…");
      });

    const client = createSalaSocket({
      url: wsUrl(),
      onSnapshot: (s) => {
        setSnap(applyVista(s));
        setLoadError(null);
      },
      onStatus: setConn,
      reconnectMs: 1200,
    });

    return () => {
      client.close();
    };
  }, []);

  useEffect(() => {
    if (!unlocked || !snap.actual || !audioCtx.current) return;
    const key = `${snap.actual.numeroPublico}|${snap.actual.boxNombre}`;
    if (lastAnnounced.current === key) return;
    lastAnnounced.current = key;
    void playTurnoAnnouncement(audioCtx.current);
  }, [snap, unlocked]);

  async function unlock() {
    const ctx = new AudioContext();
    audioCtx.current = ctx;
    if (ctx.state === "suspended") await ctx.resume();
    setUnlocked(true);
  }

  const statusText = loadError
    ? loadError
    : conn === "live"
      ? "En vivo · red local"
      : conn === "retry"
        ? "Reconectando al servidor…"
        : "Conectando…";

  const recientes = snap.recientes.slice(0, RECIENTES_VISIBLE);
  const titulo = tituloSalaVista(VISTA);
  const reloj = new Intl.DateTimeFormat("es-AR", {
    timeZone: "America/Argentina/Cordoba",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);

  return (
    <div className="sala">
      {!unlocked ? (
        <div className="sala-unlock">
          <button type="button" onClick={() => void unlock()}>
            Tocá para activar el sonido
          </button>
          <p className="sala-unlock-hint">
            Si el navegador dice “sin conexión a internet”, ignorá el aviso:
            esta pantalla usa la red del laboratorio, no hace falta internet.
          </p>
        </div>
      ) : null}

      <header className="sala-brand">
        <img
          src="/brand/logo-lbc-white.png"
          alt="Laboratorio Bioquímico Central"
        />
        <strong>Laboratorio Bioquímico Central</strong>
        {VISTA !== "todas" ? (
          <span className="sala-vista">{titulo}</span>
        ) : null}
        <span className="sala-reloj" aria-label="Hora actual">
          {reloj}
        </span>
      </header>

      {mensaje.trim() ? (
        <div className="sala-aviso" role="status">
          {mensaje}
        </div>
      ) : null}

      <div className="sala-body">
        <main className="sala-main">
          <div className="sala-label">Llamando ahora</div>
          <div className="sala-numero">
            {snap.actual?.numeroPublico ?? "—"}
          </div>
          {snap.actual?.apellido ? (
            <div className="sala-apellido">{snap.actual.apellido}</div>
          ) : null}
          <div className="sala-box">
            {snap.actual
              ? `Pase a ${snap.actual.boxNombre}`
              : "Aguarde su llamado"}
          </div>
        </main>

        <section className="sala-recientes" aria-label="Últimos llamados">
          <header className="sala-recientes-head">
            <h2>Últimos llamados</h2>
          </header>
          {recientes.length === 0 ? (
            <p className="sala-recientes-empty-msg">
              Acá se listan los turnos que ya fueron llamados.
            </p>
          ) : (
            <ul className="sala-recientes-list">
              {recientes.map((r, i) => (
                <li
                  className="sala-reciente"
                  key={`${r.numeroPublico}-${i}`}
                >
                  <div className="n">{r.numeroPublico}</div>
                  <div className="meta">
                    <span className="bx">{r.boxNombre}</span>
                    {r.apellido ? (
                      <span className="ap">{r.apellido}</span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="sala-status" role="status">
        {statusText}
      </div>

      <BertiumCredit className="sala-bertium" />
    </div>
  );
}
