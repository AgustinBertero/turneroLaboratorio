import type { AppConfig } from "../admin/config.js";
import type { EscPosPrinter } from "./printer.js";
import { EscPosUsb } from "./escpos-usb.js";
import { EscPosNetwork } from "./escpos-network.js";

export class MockPrinter implements EscPosPrinter {
  async print(bytes: Uint8Array): Promise<void> {
    console.log(`[print:mock] ${bytes.byteLength} bytes`);
  }
}

export function createPrinterFromConfig(
  cfg: Pick<
    AppConfig,
    "printerMode" | "printerDevice" | "printerHost" | "printerPort"
  >,
): EscPosPrinter {
  if (cfg.printerMode === "usb") {
    return new EscPosUsb({ devicePath: cfg.printerDevice });
  }
  if (cfg.printerMode === "network") {
    return new EscPosNetwork({ host: cfg.printerHost, port: cfg.printerPort });
  }
  return new MockPrinter();
}
