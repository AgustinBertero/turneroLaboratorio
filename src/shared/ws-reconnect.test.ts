import { describe, expect, it, vi } from "vitest";
import { createSalaSocket } from "./ws-reconnect.js";

class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: ((ev?: unknown) => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev?: unknown) => void) | null = null;
  readyState = 0;
  sent: string[] = [];

  constructor(public url: string) {
    FakeSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = 3;
    this.onclose?.({});
  }

  open() {
    this.readyState = 1;
    this.onopen?.({});
  }

  emitMessage(obj: unknown) {
    this.onmessage?.({ data: JSON.stringify(obj) });
  }
}

describe("createSalaSocket", () => {
  it("al reconectar pide snapshot y reemplaza estado (no deja turno viejo)", () => {
    vi.useFakeTimers();
    FakeSocket.instances = [];
    const states: unknown[] = [];
    const statuses: string[] = [];

    const client = createSalaSocket({
      url: "ws://test/ws",
      WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
      onSnapshot: (s) => states.push(s),
      onStatus: (s) => statuses.push(s),
      reconnectMs: 10,
    });

    expect(statuses[0]).toBe("connecting");

    const first = FakeSocket.instances[0]!;
    first.open();
    first.emitMessage({
      type: "sala.snapshot",
      actual: { numeroPublico: "E-001", boxNombre: "Box 1" },
      recientes: [],
    });
    expect(states.at(-1)).toMatchObject({
      actual: { numeroPublico: "E-001" },
    });
    expect(statuses).toContain("live");

    first.close();
    expect(statuses.at(-1)).toBe("retry");
    vi.advanceTimersByTime(10);

    const second = FakeSocket.instances[1]!;
    expect(second).toBeTruthy();
    second.open();
    expect(second.sent.some((s) => s.includes("sala.sync"))).toBe(true);
    second.emitMessage({
      type: "sala.snapshot",
      actual: { numeroPublico: "R-010", boxNombre: "Box 2" },
      recientes: [{ numeroPublico: "E-001", boxNombre: "Box 1" }],
    });

    expect(states.at(-1)).toMatchObject({
      actual: { numeroPublico: "R-010", boxNombre: "Box 2" },
    });

    client.close();
    vi.useRealTimers();
  });
});
