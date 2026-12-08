import { useEffect, useState } from "react";

const KEY = "lbc-llamador-install-dismissed";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    ("standalone" in navigator &&
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isAndroid(): boolean {
  return /android/i.test(navigator.userAgent);
}

export function InstallHint({ boxNombre }: { boxNombre: string }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [hidden, setHidden] = useState(true);
  const secure = typeof window !== "undefined" && window.isSecureContext;

  useEffect(() => {
    if (isStandalone()) {
      setHidden(true);
      return;
    }
    if (sessionStorage.getItem(KEY) === "1") {
      setHidden(true);
      return;
    }
    setHidden(false);

    const onBip = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onBip);
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  if (hidden) return null;

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    setDeferred(null);
    dismiss();
  }

  function dismiss() {
    sessionStorage.setItem(KEY, "1");
    setHidden(true);
  }

  // En LAN con http://IP Chrome Android NO puede "Instalar app" (pide HTTPS).
  // El atajo "Agregar a pantalla principal" sí sirve.
  const httpLanAndroid = isAndroid() && !secure && !deferred;

  return (
    <aside className="ll-install" role="region" aria-label="Acceso rápido">
      <div className="ll-install-text">
        <strong>Dejá {boxNombre} en el celular</strong>
        {deferred ? (
          <span>Podés instalarla como app (abre a pantalla completa).</span>
        ) : isIos() ? (
          <span>
            Safari → botón <em>Compartir</em> → <em>Agregar a inicio</em>.
          </span>
        ) : httpLanAndroid ? (
          <span>
            No uses “Instalar aplicación” (falla en red local sin HTTPS). Usá:{" "}
            <em>menú ⋮ → Agregar a pantalla principal</em> /{" "}
            <em>Añadir a la pantalla de inicio</em>. Queda un ícono con esta
            URL.
          </span>
        ) : (
          <span>
            Chrome → menú ⋮ → <em>Agregar a pantalla principal</em>.
          </span>
        )}
      </div>
      <div className="ll-install-actions">
        {deferred ? (
          <button
            type="button"
            className="ll-btn primary"
            onClick={() => void install()}
          >
            Instalar
          </button>
        ) : null}
        <button type="button" className="ll-btn" onClick={dismiss}>
          Entendido
        </button>
      </div>
    </aside>
  );
}
