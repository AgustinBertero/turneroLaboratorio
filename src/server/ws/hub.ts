import type { WebSocket } from "ws";
import type { SalaSnapshot } from "../../shared/ws-reconnect.js";

export class SalaHub {
  private clients = new Set<WebSocket>();

  add(ws: WebSocket) {
    this.clients.add(ws);
    ws.on("close", () => this.clients.delete(ws));
  }

  broadcast(msg: unknown) {
    const data = JSON.stringify(msg);
    for (const ws of this.clients) {
      if (ws.readyState === 1) ws.send(data);
    }
  }

  sendSnapshot(ws: WebSocket, snap: SalaSnapshot) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify({ type: "sala.snapshot", ...snap }));
    }
  }

  broadcastSnapshot(snap: SalaSnapshot) {
    this.broadcast({ type: "sala.snapshot", ...snap });
  }

  broadcastLlamado(payload: {
    numeroPublico: string;
    apellido?: string | null;
    boxNombre: string;
    boxTipo?: "secretaria" | "extraccion";
    audioUrl?: string | null;
  }) {
    this.broadcast({ type: "turno.llamado", ...payload });
  }
}
