import net from "node:net";
import type { EscPosPrinter } from "./printer.js";

export type EscPosNetworkOptions = {
  host: string;
  port?: number;
  timeoutMs?: number;
};

/** Plan B: TCP crudo :9100 (impresora Ethernet). */
export class EscPosNetwork implements EscPosPrinter {
  constructor(private readonly opts: EscPosNetworkOptions) {}

  print(bytes: Uint8Array): Promise<void> {
    const port = this.opts.port ?? 9100;
    const timeoutMs = this.opts.timeoutMs ?? 3000;

    return new Promise((resolve, reject) => {
      const socket = net.connect({ host: this.opts.host, port });
      let settled = false;

      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        reject(err);
      };

      const timer = setTimeout(() => {
        fail(new Error("printer_timeout"));
      }, timeoutMs);

      socket.on("connect", () => {
        socket.write(Buffer.from(bytes), (err) => {
          if (err) {
            clearTimeout(timer);
            fail(err);
            return;
          }
          socket.end(() => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve();
          });
        });
      });

      socket.on("error", (err) => {
        clearTimeout(timer);
        fail(err instanceof Error ? err : new Error(String(err)));
      });
    });
  }
}
