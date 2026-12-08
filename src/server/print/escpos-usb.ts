import fs from "node:fs/promises";
import type { EscPosPrinter } from "./printer.js";

export type EscPosUsbOptions = {
  /** P156: /dev/lp0 (parport). Otros: /dev/usb/lp0 */
  devicePath: string;
  timeoutMs?: number;
};

/**
 * Impresora integrada 58 mm del P156.
 * En local sin hardware: no usar; tests mockean EscPosPrinter.
 */
export class EscPosUsb implements EscPosPrinter {
  constructor(private readonly opts: EscPosUsbOptions) {}

  async print(bytes: Uint8Array): Promise<void> {
    const timeoutMs = this.opts.timeoutMs ?? 3000;
    const write = fs.writeFile(this.opts.devicePath, Buffer.from(bytes));
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        write,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("printer_timeout")),
            timeoutMs,
          );
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
