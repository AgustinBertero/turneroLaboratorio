import { useEffect, useState } from "react";

const KEY = "lbc-llamador-install-dismissed";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    // iOS Safari
    ("standalone" in navigator &&
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone))
  );
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function InstallHint({ boxNombre }: { boxNombre: string }) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(
    null,
  );
  const [hidden, setHidden] = useState(true);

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
    if (deferred) {
      await deferred.prompt();
      await deferred.userChoice;
      setDeferred(null);
      dismiss();
      return;
    }
  }

  function dismiss() {
    sessionStorage.setItem(KEY, "1");
    setHidden(true);
  }

  return (
    <aside className="ll-install" role="region" aria-label="Instalar aplicación">
      <div className="ll-install-text">
        <strong>Instalá {boxNombre} en el celular</strong>
        {deferred ? (
          <span>Queda como app, sin buscar la URL cada vez.</span>
        ) : isIos() ? (
          <span>
            Safari → botón Compartir → <em>Agregar a inicio</em>.
          </span>
        ) : (
          <span>
            Chrome → menú ⋮ → <em>Instalar aplicación</em> o{" "}
            <em>Agregar a pantalla principal</em>.
          </span>
        )}
      </div>
      <div className="ll-install-actions">
        {deferred ? (
          <button type="button" className="ll-btn primary" onClick={() => void install()}>
            Instalar
          </button>
        ) : null}
        <button type="button" className="ll-btn" onClick={dismiss}>
          Ahora no
        </button>
      </div>
    </aside>
  );
}
