import {
  buildLlamadorManifest,
  type LlamadorManifestInput,
} from "@shared/llamador-manifest";

export { buildLlamadorManifest };
export type { LlamadorManifestInput };

export function attachLlamadorManifest(input: LlamadorManifestInput): () => void {
  const manifest = buildLlamadorManifest(input);
  const blob = new Blob([JSON.stringify(manifest)], {
    type: "application/manifest+json",
  });
  const url = URL.createObjectURL(blob);
  let link = document.querySelector<HTMLLinkElement>("link[rel='manifest']");
  if (!link) {
    link = document.createElement("link");
    link.rel = "manifest";
    document.head.appendChild(link);
  }
  link.href = url;
  document.title = manifest.name;
  return () => URL.revokeObjectURL(url);
}

export async function registerLlamadorServiceWorker(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/sw-llamador.js", {
      scope: "/llamador/",
    });
  } catch {
    // LAN/HTTP: algunos navegadores rechazan SW; la app igual corre.
  }
}
