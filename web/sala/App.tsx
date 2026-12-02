import { useEffect, useRef, useState } from "react";
import {
  createSalaSocket,
  type SalaSnapshot,
} from "@shared/ws-reconnect";
import { playTurnoAnnouncement } from "./playVoice";

function wsUrl(): string {
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${window.location.host}/ws`;
}

export function App() {
  const [snap, setSnap] = useState<SalaSnapshot>({
    actual: null,
    recientes: [],
  });
  const [unlocked, setUnlocked] = useState(false);
  const [conn, setConn] = useState<"connecting" | "live" | "retry">("connecting");
  const audioCtx = useRef<AudioContext | null>(null);
  const lastAnnounced = useRef<string | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw-sala.js").catch(() => {});
    }
  }, []);

  useEffect(() => {
    void fetch("/api/sala/estado")
      .then((r) => r.json())
      .then((data: SalaSnapshot) => setSnap(data))
      .catch(() => {});

    const client = createSalaSocket({
      url: wsUrl(),
      onSnapshot: (s) => {
        setConn("live");
        setSnap(s);
      },
      reconnectMs: 1200,
    });

    const onOffline = () => setConn("retry");
    window.addEventListener("offline", onOffline);
    return () => {
      client.close();
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!unlocked || !snap.actual || !audioCtx.current) return;
    const key = `${snap.actual.numeroPublico}|${snap.actual.boxNombre}`;
    if (lastAnnounced.current === key) return;
    lastAnnounced.current = key;
    void playTurnoAnnouncement(
      audioCtx.current,
      snap.actual.numeroPublico,
      snap.actual.boxNombre,
    );
  }, [snap, unlocked]);

  async function unlock() {
    const ctx = new AudioContext();
    audioCtx.current = ctx;
    if (ctx.state === "suspended") await ctx.resume();
    setUnlocked(true);
  }

  return (
    <div className="sala">
      {!unlocked ? (
        <div className="sala-unlock">
          <button type="button" onClick={() => void unlock()}>
            Tocá para iniciar anuncios
          </button>
        </div>
      ) : null}

      <header className="sala-brand">
        <img src="/brand/logo-lbc-white.png" alt="Laboratorio Bioquímico Central" />
        <strong>Laboratorio Bioquímico Central</strong>
      </header>

      <main className="sala-main">
        <div className="sala-label">Turno</div>
        <div className="sala-numero">
          {snap.actual?.numeroPublico ?? "—"}
        </div>
        <div className="sala-box">
          {snap.actual ? snap.actual.boxNombre : "Aguarde su llamado"}
        </div>
      </main>

      <section className="sala-recientes" aria-label="Últimos llamados">
        {(snap.recientes.length
          ? snap.recientes
          : [{ numeroPublico: "—", boxNombre: "" }]
        )
          .slice(0, 3)
          .map((r, i) => (
            <div className="sala-reciente" key={`${r.numeroPublico}-${i}`}>
              <div className="n">{r.numeroPublico}</div>
              <div className="b">{r.boxNombre || " "}</div>
            </div>
          ))}
      </section>

      <div className="sala-status">
        {conn === "live" ? "En vivo" : conn === "retry" ? "Reconectando…" : "Conectando…"}
      </div>
    </div>
  );
}
