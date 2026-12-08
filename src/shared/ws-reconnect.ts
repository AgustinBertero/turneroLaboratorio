export type SalaBoxTipo = "secretaria" | "extraccion";

export type SalaSnapshot = {
  actual: {
    numeroPublico: string;
    apellido?: string | null;
    boxNombre: string;
    boxTipo: SalaBoxTipo;
    /** Un solo WAV por llamado (generado en el POS). */
    audioUrl?: string | null;
  } | null;
  recientes: Array<{
    numeroPublico: string;
    apellido?: string | null;
    boxNombre: string;
    boxTipo: SalaBoxTipo;
  }>;
};

export type SalaConnStatus = "connecting" | "live" | "retry";

export type SalaSocketOptions = {
  url: string;
  onSnapshot: (snap: SalaSnapshot) => void;
  onStatus?: (status: SalaConnStatus) => void;
  reconnectMs?: number;
  WebSocketImpl?: typeof WebSocket;
};

type WsLike = {
  onopen: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onclose: ((ev?: unknown) => void) | null;
  send: (data: string) => void;
  close: () => void;
};

export function createSalaSocket(opts: SalaSocketOptions) {
  const WS = opts.WebSocketImpl ?? WebSocket;
  const reconnectMs = opts.reconnectMs ?? 1000;
  let socket: WsLike | null = null;
  let closed = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const setStatus = (status: SalaConnStatus) => {
    opts.onStatus?.(status);
  };

  function connect() {
    if (closed) return;
    setStatus(socket ? "retry" : "connecting");
    const ws = new WS(opts.url) as unknown as WsLike;
    socket = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "sala.sync" }));
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          type?: string;
          actual?: SalaSnapshot["actual"];
          recientes?: SalaSnapshot["recientes"];
        };
        if (msg.type === "sala.snapshot") {
          setStatus("live");
          opts.onSnapshot({
            actual: msg.actual ?? null,
            recientes: msg.recientes ?? [],
          });
        }
        if (msg.type === "turno.llamado") {
          // pedir sync para no acumular estado parcial viejo
          ws.send(JSON.stringify({ type: "sala.sync" }));
        }
      } catch {
        // ignore malformed
      }
    };

    ws.onclose = () => {
      if (closed) return;
      setStatus("retry");
      timer = setTimeout(connect, reconnectMs);
    };
  }

  connect();

  return {
    close() {
      closed = true;
      if (timer) clearTimeout(timer);
      socket?.close();
    },
  };
}
