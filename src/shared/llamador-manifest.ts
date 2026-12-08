/** Manifest PWA del llamador (puro, sin DOM). */

export type LlamadorManifestInput = {
  boxNombre: string;
  startUrl: string;
};

export function buildLlamadorManifest(input: LlamadorManifestInput) {
  const short =
    input.boxNombre.length > 12
      ? input.boxNombre.slice(0, 12)
      : input.boxNombre;
  return {
    id: input.startUrl,
    name: `LBC · ${input.boxNombre}`,
    short_name: short,
    description: "Llamador de turnos — Laboratorio Bioquímico Central",
    start_url: input.startUrl,
    scope: "/llamador/",
    display: "standalone" as const,
    orientation: "any" as const,
    background_color: "#f4f6f4",
    theme_color: "#008838",
    lang: "es-AR",
    icons: [
      {
        src: "/icons/llamador-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/llamador-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable",
      },
    ],
  };
}
