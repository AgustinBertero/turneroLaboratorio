/** Aplica colores de marca del lab a CSS variables del documento. */
export async function applyThemeFromApi(): Promise<void> {
  try {
    const res = await fetch("/api/theme");
    if (!res.ok) return;
    const data = (await res.json()) as {
      brandGreen?: string;
      brandGrey?: string;
    };
    const root = document.documentElement;
    if (data.brandGreen) root.style.setProperty("--brand", data.brandGreen);
    if (data.brandGrey) root.style.setProperty("--grey", data.brandGrey);
  } catch {
    // tokens CSS por defecto
  }
}
