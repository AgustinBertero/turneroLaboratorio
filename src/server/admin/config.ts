import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type Database from "better-sqlite3";

export type PrinterMode = "mock" | "usb" | "network";

export type PrinterDefaults = {
  mode?: PrinterMode;
  device?: string;
  host?: string;
  port?: number;
  columns?: 32 | 48;
};

export type LastPrintStatus = {
  ok: boolean | null;
  error: string | null;
  at: string | null;
};

export type AppConfig = {
  leyenda: string;
  printerColumns: 32 | 48;
  printerMode: PrinterMode;
  printerDevice: string;
  printerHost: string;
  printerPort: number;
  brandGreen: string;
  brandGrey: string;
  salaMensaje: string;
};

export type AppConfigWithStatus = AppConfig & { lastPrint: LastPrintStatus };

const DEFAULTS: AppConfig = {
  leyenda: "Aguarde a ser llamado en la pantalla. Gracias por su visita.",
  printerColumns: 32,
  printerMode: "mock",
  printerDevice: "/dev/lp0",
  printerHost: "127.0.0.1",
  printerPort: 9100,
  brandGreen: "#008838",
  brandGrey: "#989898",
  salaMensaje: "",
};

export class ConfigStore {
  constructor(private readonly db: Database.Database) {}

  ensureDefaults(adminPinPlain?: string, printerDefaults?: PrinterDefaults): void {
    if (!this.getRaw("leyenda")) this.setRaw("leyenda", DEFAULTS.leyenda);
    if (!this.getRaw("printer_columns")) {
      this.setRaw(
        "printer_columns",
        String(printerDefaults?.columns ?? DEFAULTS.printerColumns),
      );
    }
    if (!this.getRaw("printer_mode")) {
      this.setRaw("printer_mode", printerDefaults?.mode ?? DEFAULTS.printerMode);
    }
    if (!this.getRaw("printer_device")) {
      this.setRaw(
        "printer_device",
        printerDefaults?.device ?? DEFAULTS.printerDevice,
      );
    }
    if (!this.getRaw("printer_host")) {
      this.setRaw("printer_host", printerDefaults?.host ?? DEFAULTS.printerHost);
    }
    if (!this.getRaw("printer_port")) {
      this.setRaw(
        "printer_port",
        String(printerDefaults?.port ?? DEFAULTS.printerPort),
      );
    }
    if (!this.getRaw("brand_green")) {
      this.setRaw("brand_green", DEFAULTS.brandGreen);
    }
    if (!this.getRaw("brand_grey")) this.setRaw("brand_grey", DEFAULTS.brandGrey);
    if (this.getRaw("sala_mensaje") === undefined) {
      this.setRaw("sala_mensaje", DEFAULTS.salaMensaje);
    }
    if (!this.getRaw("admin_pin_hash") && adminPinPlain) {
      this.setAdminPin(adminPinPlain);
    }
  }

  get(): AppConfig {
    const cols = Number(this.getRaw("printer_columns") ?? DEFAULTS.printerColumns);
    const modeRaw = this.getRaw("printer_mode") ?? DEFAULTS.printerMode;
    const mode: PrinterMode =
      modeRaw === "usb" || modeRaw === "network" ? modeRaw : "mock";
    const port = Number(this.getRaw("printer_port") ?? DEFAULTS.printerPort);
    return {
      leyenda: this.getRaw("leyenda") ?? DEFAULTS.leyenda,
      printerColumns: cols === 48 ? 48 : 32,
      printerMode: mode,
      printerDevice: this.getRaw("printer_device") ?? DEFAULTS.printerDevice,
      printerHost: this.getRaw("printer_host") ?? DEFAULTS.printerHost,
      printerPort:
        Number.isInteger(port) && port >= 1 && port <= 65535
          ? port
          : DEFAULTS.printerPort,
      brandGreen: this.getRaw("brand_green") ?? DEFAULTS.brandGreen,
      brandGrey: this.getRaw("brand_grey") ?? DEFAULTS.brandGrey,
      salaMensaje: this.getRaw("sala_mensaje") ?? DEFAULTS.salaMensaje,
    };
  }

  getWithStatus(): AppConfigWithStatus {
    return { ...this.get(), lastPrint: this.getLastPrint() };
  }

  update(partial: Partial<AppConfig>): AppConfig {
    if (partial.leyenda !== undefined) {
      this.setRaw("leyenda", partial.leyenda.slice(0, 120));
    }
    if (partial.printerColumns !== undefined) {
      this.setRaw(
        "printer_columns",
        String(partial.printerColumns === 48 ? 48 : 32),
      );
    }
    if (partial.printerMode !== undefined) {
      this.setRaw("printer_mode", partial.printerMode);
    }
    if (partial.printerDevice !== undefined) {
      this.setRaw("printer_device", partial.printerDevice);
    }
    if (partial.printerHost !== undefined) {
      this.setRaw("printer_host", partial.printerHost);
    }
    if (partial.printerPort !== undefined) {
      this.setRaw("printer_port", String(partial.printerPort));
    }
    if (partial.brandGreen !== undefined) {
      this.setRaw("brand_green", partial.brandGreen);
    }
    if (partial.brandGrey !== undefined) {
      this.setRaw("brand_grey", partial.brandGrey);
    }
    if (partial.salaMensaje !== undefined) {
      this.setRaw("sala_mensaje", partial.salaMensaje.slice(0, 140));
    }
    return this.get();
  }

  setLastPrint(ok: boolean, error: string | null, at: string): void {
    this.setRaw("last_print_ok", ok ? "1" : "0");
    this.setRaw("last_print_error", error ?? "");
    this.setRaw("last_print_at", at);
  }

  getLastPrint(): LastPrintStatus {
    const okRaw = this.getRaw("last_print_ok");
    return {
      ok: okRaw === undefined ? null : okRaw === "1",
      error: this.getRaw("last_print_error") || null,
      at: this.getRaw("last_print_at") || null,
    };
  }

  setAdminPin(pin: string): void {
    const salt = randomBytes(16).toString("hex");
    const hash = scryptSync(pin, salt, 32).toString("hex");
    this.setRaw("admin_pin_hash", `${salt}:${hash}`);
  }

  verifyAdminPin(pin: string | null | undefined): boolean {
    if (!pin) return false;
    const stored = this.getRaw("admin_pin_hash");
    if (!stored) return false;
    const [salt, hash] = stored.split(":");
    if (!salt || !hash) return false;
    const next = scryptSync(pin, salt, 32);
    const prev = Buffer.from(hash, "hex");
    if (prev.length !== next.length) return false;
    return timingSafeEqual(prev, next);
  }

  private getRaw(key: string): string | undefined {
    const row = this.db
      .prepare(`SELECT value FROM config WHERE key = ?`)
      .get(key) as { value: string } | undefined;
    return row?.value;
  }

  private setRaw(key: string, value: string): void {
    this.db
      .prepare(
        `INSERT INTO config (key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      )
      .run(key, value);
  }
}
