import { useCallback, useEffect, useState } from "react";
import { applyThemeFromApi } from "../shared/applyTheme";
import { BertiumCredit } from "../shared/BertiumCredit";
import { Dashboard } from "./Dashboard";
import { TurnosTab } from "./TurnosTab";
import { FilasTab } from "./FilasTab";
import { BoxesTab } from "./BoxesTab";
import { ConfigTab } from "./ConfigTab";
import { BackupsTab } from "./BackupsTab";

const PIN_KEY = "lbc-admin-pin";

type TabId = "dashboard" | "turnos" | "filas" | "boxes" | "config" | "backups";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "dashboard", label: "Dashboard" },
  { id: "turnos", label: "Turnos" },
  { id: "filas", label: "Filas" },
  { id: "boxes", label: "Boxes" },
  { id: "config", label: "Configuración" },
  { id: "backups", label: "Respaldos" },
];

function initialTab(): TabId {
  const hash = window.location.hash.replace("#", "");
  return TABS.some((t) => t.id === hash) ? (hash as TabId) : "dashboard";
}

export function App() {
  const [pin, setPin] = useState(() => sessionStorage.getItem(PIN_KEY) ?? "");
  const [pinInput, setPinInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [tab, setTab] = useState<TabId>(initialTab);
  const [version, setVersion] = useState("");

  const headers = useCallback(
    () => ({
      "content-type": "application/json",
      "x-admin-pin": pin,
    }),
    [pin],
  );

  useEffect(() => {
    void applyThemeFromApi();
    void fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { version?: string; commit?: string } | null) => {
        if (d?.version) setVersion(`v${d.version} · ${d.commit ?? "local"}`);
      })
      .catch(() => {});
  }, []);

  function selectTab(id: TabId) {
    setTab(id);
    window.location.hash = id;
  }

  async function login(e: React.FormEvent) {
    e.preventDefault();
    if (!pinInput) return;
    setChecking(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/config", {
        headers: { "x-admin-pin": pinInput },
      });
      if (!res.ok) {
        setError("PIN inválido");
        return;
      }
      sessionStorage.setItem(PIN_KEY, pinInput);
      setPin(pinInput);
    } catch {
      setError("Sin conexión con el servidor");
    } finally {
      setChecking(false);
    }
  }

  if (!pin) {
    return (
      <div className="ad-shell ad-shell-login">
        <form className="ad-login ad-card" onSubmit={(e) => void login(e)}>
          <div className="ad-brand">
            <img
              src="/brand/logo-lbc-white.png"
              alt="Laboratorio Bioquímico Central"
            />
            <h1>Admin turnos</h1>
          </div>
          <p className="ad-muted">PIN de 6 dígitos del panel de administración</p>
          {error ? <div className="ad-error">{error}</div> : null}
          <label>
            PIN
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              autoComplete="one-time-code"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
              autoFocus
            />
          </label>
          <button className="ad-btn" type="submit" disabled={checking}>
            {checking ? "Verificando…" : "Entrar"}
          </button>
        </form>
        <BertiumCredit />
      </div>
    );
  }

  return (
    <div className="ad-shell">
      <header className="ad-brand ad-topbar">
        <img src="/brand/logo-lbc-white.png" alt="LBC" />
        <div>
          <h1>Administración</h1>
          <div className="ad-muted">
            Laboratorio Bioquímico Central
            {version ? (
              <span className="ad-version"> · {version}</span>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          className="ad-btn secondary"
          style={{ marginLeft: "auto" }}
          onClick={() => {
            sessionStorage.removeItem(PIN_KEY);
            setPin("");
            setPinInput("");
          }}
        >
          Salir
        </button>
      </header>

      <nav className="ad-tabs" aria-label="Secciones de administración">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`ad-tab${tab === t.id ? " active" : ""}`}
            onClick={() => selectTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "dashboard" ? <Dashboard headers={headers} /> : null}
      {tab === "turnos" ? <TurnosTab headers={headers} /> : null}
      {tab === "filas" ? <FilasTab headers={headers} /> : null}
      {tab === "boxes" ? <BoxesTab headers={headers} /> : null}
      {tab === "config" ? (
        <ConfigTab
          headers={headers}
          onPinChanged={(newPin) => {
            sessionStorage.setItem(PIN_KEY, newPin);
            setPin(newPin);
          }}
        />
      ) : null}
      {tab === "backups" ? <BackupsTab headers={headers} /> : null}

      <BertiumCredit />
    </div>
  );
}
