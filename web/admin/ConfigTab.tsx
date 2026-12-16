import { useEffect, useMemo, useState } from "react";
import { previewTicketText } from "@shared/ticket-layout";
import { applyThemeFromApi } from "../shared/applyTheme";

type PrinterMode = "mock" | "usb" | "network";

type LastPrint = {
  ok: boolean | null;
  error: string | null;
  at: string | null;
};

type Config = {
  leyenda: string;
  printerColumns: 32 | 48;
  printerMode: PrinterMode;
  printerDevice: string;
  printerHost: string;
  printerPort: number;
  brandGreen: string;
  brandGrey: string;
  salaMensaje: string;
  lastPrint?: LastPrint;
};

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "America/Argentina/Cordoba",
  });
}

export function ConfigTab({
  headers,
  onPinChanged,
}: {
  headers: () => Record<string, string>;
  onPinChanged: (pin: string) => void;
}) {
  const [config, setConfig] = useState<Config | null>(null);
  const [lastPrint, setLastPrint] = useState<LastPrint | null>(null);
  const [pin1, setPin1] = useState("");
  const [pin2, setPin2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/admin/config", { headers: headers() });
      if (!res.ok) {
        setError("No se pudo cargar la configuración");
        return;
      }
      const data = (await res.json()) as Config;
      setConfig(data);
      setLastPrint(data.lastPrint ?? null);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const preview = useMemo(() => {
    if (!config) return "";
    return previewTicketText(
      {
        numeroPublico: "A-011",
        filaNombre: "PAMI / IOSEP / Nobis / Municipalidad",
        emitidoEn: new Date(),
        personasAdelante: 3,
        leyenda: config.leyenda,
        labNombre: "Laboratorio Bioquimico Central",
      },
      config.printerColumns,
    );
  }, [config]);

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setOk(null);
    setError(null);
    const { lastPrint: _ignored, ...payload } = config;
    void _ignored;
    const res = await fetch("/api/admin/config", {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(body?.error?.message ?? "No se pudo guardar la configuración");
      return;
    }
    const saved = (await res.json()) as Config;
    setConfig(saved);
    setLastPrint(saved.lastPrint ?? lastPrint);
    await applyThemeFromApi();
    setOk("Configuración guardada");
  }

  async function probarImpresora() {
    setPrinting(true);
    setOk(null);
    setError(null);
    try {
      const res = await fetch("/api/admin/impresora/prueba", {
        method: "POST",
        headers: headers(),
      });
      if (!res.ok) {
        setError("No se pudo ejecutar la prueba de impresión");
        return;
      }
      const body = (await res.json()) as {
        ok: boolean;
        error: string | null;
        lastPrint: LastPrint;
      };
      setLastPrint(body.lastPrint);
      if (body.ok) {
        setOk("Prueba enviada a la impresora");
      } else {
        setError(`Falló la impresión: ${body.error ?? "error desconocido"}`);
      }
    } finally {
      setPrinting(false);
    }
  }

  async function changePin(e: React.FormEvent) {
    e.preventDefault();
    setOk(null);
    setError(null);
    if (!/^\d{6}$/.test(pin1)) {
      setError("El PIN debe tener exactamente 6 dígitos");
      return;
    }
    if (pin1 !== pin2) {
      setError("Los dos PIN no coinciden");
      return;
    }
    const res = await fetch("/api/admin/config", {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ adminPin: pin1 }),
    });
    if (!res.ok) {
      setError("No se pudo cambiar el PIN");
      return;
    }
    onPinChanged(pin1);
    setPin1("");
    setPin2("");
    setOk("PIN actualizado. Usá el nuevo PIN en los próximos ingresos.");
  }

  return (
    <>
      {error ? <div className="ad-error">{error}</div> : null}
      {ok ? <div className="ad-ok">{ok}</div> : null}

      {config ? (
        <>
          <form className="ad-card" onSubmit={(e) => void saveConfig(e)}>
            <h2>Ticket, tema e impresión</h2>
            <label>
              Leyenda del ticket (máx 120)
              <textarea
                maxLength={120}
                value={config.leyenda}
                onChange={(e) =>
                  setConfig({ ...config, leyenda: e.target.value })
                }
              />
            </label>
            <div className="ad-row">
              <label className="ad-inline">
                Ancho impresión
                <select
                  value={config.printerColumns}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      printerColumns: Number(e.target.value) === 48 ? 48 : 32,
                    })
                  }
                >
                  <option value={32}>32 cols (58 mm)</option>
                  <option value={48}>48 cols (80 mm)</option>
                </select>
              </label>
              <label className="ad-inline">
                Verde marca
                <input
                  type="color"
                  value={config.brandGreen}
                  onChange={(e) =>
                    setConfig({ ...config, brandGreen: e.target.value })
                  }
                  style={{ minWidth: "5rem", padding: "0.2rem" }}
                />
              </label>
              <label className="ad-inline">
                Gris marca
                <input
                  type="color"
                  value={config.brandGrey}
                  onChange={(e) =>
                    setConfig({ ...config, brandGrey: e.target.value })
                  }
                  style={{ minWidth: "5rem", padding: "0.2rem" }}
                />
              </label>
            </div>

            <h3 className="ad-sub-title">Impresora</h3>
            <div className="ad-row">
              <label className="ad-inline">
                Modo
                <select
                  value={config.printerMode}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      printerMode: e.target.value as PrinterMode,
                    })
                  }
                >
                  <option value="mock">Mock (solo log, no imprime)</option>
                  <option value="usb">USB / paralelo (archivo device)</option>
                  <option value="network">Red (TCP :9100)</option>
                </select>
              </label>
              {config.printerMode === "network" ? (
                <>
                  <label className="ad-inline">
                    Host / IP impresora
                    <input
                      value={config.printerHost}
                      onChange={(e) =>
                        setConfig({ ...config, printerHost: e.target.value })
                      }
                    />
                  </label>
                  <label className="ad-inline">
                    Puerto
                    <input
                      type="number"
                      value={config.printerPort}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          printerPort: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                </>
              ) : (
                <label className="ad-inline" style={{ flex: 2 }}>
                  Device (P156: /dev/lp0; USB: /dev/usb/lp0)
                  <input
                    value={config.printerDevice}
                    onChange={(e) =>
                      setConfig({ ...config, printerDevice: e.target.value })
                    }
                  />
                </label>
              )}
              <button
                className="ad-btn secondary"
                type="button"
                disabled={printing}
                onClick={() => void probarImpresora()}
              >
                {printing ? "Probando…" : "Imprimir prueba"}
              </button>
            </div>
            {lastPrint ? (
              <p
                className={
                  lastPrint.ok === false ? "ad-error" : "ad-muted"
                }
                style={{ margin: 0 }}
              >
                Última impresión:{" "}
                {lastPrint.ok === null
                  ? "sin registros"
                  : lastPrint.ok
                    ? "OK"
                    : `ERROR (${lastPrint.error ?? "desconocido"})`}{" "}
                · {fmtTime(lastPrint.at)}
              </p>
            ) : null}

            <h3 className="ad-sub-title">Aviso en pantalla de sala</h3>
            <label>
              Mensaje para la TV de sala (vacío = sin aviso, máx 140)
              <input
                maxLength={140}
                value={config.salaMensaje}
                placeholder="Ej. Corte de extracciones 11 a 12"
                onChange={(e) =>
                  setConfig({ ...config, salaMensaje: e.target.value })
                }
              />
            </label>

            <div>
              <button className="ad-btn" type="submit">
                Guardar configuración
              </button>
            </div>
          </form>

          <section className="ad-card">
            <h2>Vista previa del ticket · {config.printerColumns} columnas</h2>
            <pre className="ad-ticket-preview" aria-label="Vista previa ticket">
              {preview}
            </pre>
          </section>
        </>
      ) : (
        <p className="ad-muted">Cargando configuración…</p>
      )}

      <form className="ad-card" onSubmit={(e) => void changePin(e)}>
        <h2>Seguridad · PIN del panel</h2>
        <p className="ad-muted">
          El PIN protege toda la administración (6 dígitos). Cambialo antes de
          dejar el equipo en el laboratorio.
        </p>
        <div className="ad-row">
          <label className="ad-inline">
            PIN nuevo
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin1}
              autoComplete="new-password"
              onChange={(e) => setPin1(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <label className="ad-inline">
            Repetir PIN nuevo
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pin2}
              autoComplete="new-password"
              onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))}
            />
          </label>
          <button className="ad-btn" type="submit">
            Cambiar PIN
          </button>
        </div>
      </form>
    </>
  );
}
