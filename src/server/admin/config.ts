import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type Database from "better-sqlite3";

export type AppConfig = {
  leyenda: string;
  printerColumns: 32 | 48;
  brandGreen: string;
  brandGrey: string;
};

const DEFAULTS: AppConfig = {
  leyenda: "Aguarde a ser llamado en la pantalla. Gracias por su visita.",
  printerColumns: 32,
  brandGreen: "#008838",
  brandGrey: "#989898",
};

export class ConfigStore {
  constructor(private readonly db: Database.Database) {}

  ensureDefaults(adminPinPlain?: string): void {
    if (!this.getRaw("leyenda")) this.setRaw("leyenda", DEFAULTS.leyenda);
    if (!this.getRaw("printer_columns")) {
      this.setRaw("printer_columns", String(DEFAULTS.printerColumns));
    }
    if (!this.getRaw("brand_green")) {
      this.setRaw("brand_green", DEFAULTS.brandGreen);
    }
    if (!this.getRaw("brand_grey")) this.setRaw("brand_grey", DEFAULTS.brandGrey);
    if (!this.getRaw("admin_pin_hash") && adminPinPlain) {
      this.setAdminPin(adminPinPlain);
    }
  }

  get(): AppConfig {
    const cols = Number(this.getRaw("printer_columns") ?? DEFAULTS.printerColumns);
    return {
      leyenda: this.getRaw("leyenda") ?? DEFAULTS.leyenda,
      printerColumns: cols === 48 ? 48 : 32,
      brandGreen: this.getRaw("brand_green") ?? DEFAULTS.brandGreen,
      brandGrey: this.getRaw("brand_grey") ?? DEFAULTS.brandGrey,
    };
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
    if (partial.brandGreen !== undefined) {
      this.setRaw("brand_green", partial.brandGreen);
    }
    if (partial.brandGrey !== undefined) {
      this.setRaw("brand_grey", partial.brandGrey);
    }
    return this.get();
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
