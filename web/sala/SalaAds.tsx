import { useEffect, useState } from "react";

type AdsManifest = {
  images?: string[];
  intervalMs?: number;
};

/**
 * Franja de publicidad en sala.
 * Imágenes en /ads/ listadas por /ads/manifest.json
 * Si no hay imágenes: logo LBC suave (slot reservado).
 */
export function SalaAds() {
  const [images, setImages] = useState<string[]>([]);
  const [idx, setIdx] = useState(0);
  const [intervalMs, setIntervalMs] = useState(12000);

  useEffect(() => {
    void fetch("/ads/manifest.json")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AdsManifest | null) => {
        const list = (data?.images ?? []).filter(Boolean);
        setImages(list);
        if (data?.intervalMs && data.intervalMs >= 4000) {
          setIntervalMs(data.intervalMs);
        }
      })
      .catch(() => {
        setImages([]);
      });
  }, []);

  useEffect(() => {
    if (images.length < 2) return;
    const t = window.setInterval(() => {
      setIdx((i) => (i + 1) % images.length);
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [images, intervalMs]);

  const src = images[idx];

  return (
    <aside className="sala-ads" aria-label="Publicidad">
      {src ? (
        <img key={src} src={src} alt="" className="sala-ads-img" />
      ) : (
        <div className="sala-ads-placeholder">
          <img src="/brand/logo-lbc-white.png" alt="" />
          <span>Espacio para imágenes del laboratorio</span>
        </div>
      )}
    </aside>
  );
}
