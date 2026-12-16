import { useEffect, useState } from "react";
import { applyThemeFromApi } from "../shared/applyTheme";

type Config = {
  leyenda: string;
  printerColumns: 32 | 48;
  brandGreen: string;
  brandGrey: string;
};

export function ConfigTab({
  headers,
  onPinChanged,
}: {
  headers: () => Record<string, string>;
  onPinChanged: (pin: string) => void;
}) {
  const [config, setConfig] = useState<Config | null>(null);
  const [pin1, setPin1] = useState("");
  const [pin2, setPin2] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/admin/config", { headers: headers() });
      if (!res.ok) {
        setError("No se pudo cargar la configuración");
        return;
      }
      setConfig((await res.json()) as Config);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setOk(null);
    setError(null);
    const res = await fetch("/api/admin/config", {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify(config),
    });
    if (!res.ok) {
      setError("No se pudo guardar la configuración");
      return;
    }
    setConfig((await res.json()) as Config);
    await applyThemeFromApi();
    setOk("Configuración guardada");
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
        <form className="ad-card" onSubmit={(e) => void saveConfig(e)}>
          <h2>Ticket, tema e impresión</h2>
          <label>
            Leyenda del ticket (máx 120)
            <textarea
              maxLength={120}
              value={config.leyenda}
              onChange={(e) => setConfig({ ...config, leyenda: e.target.value })}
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
          <div>
            <button className="ad-btn" type="submit">
              Guardar configuración
            </button>
          </div>
        </form>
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
