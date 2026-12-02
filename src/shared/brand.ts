/** Branding Laboratorio Bioquímico Central — muestreado del logo oficial. */
export const LBC_BRAND = {
  name: "Laboratorio Bioquímico Central",
  shortName: "LBC",
  website: "https://laboratoriobioquimicocentral.com/",
  colors: {
    /** Hexágonos y “BIOQUIMICO CENTRAL” */
    green: "#008838",
    /** “LABORATORIO” */
    grey: "#989898",
    white: "#FFFFFF",
    black: "#000000",
  },
  logoPath: "web/public/brand/logo-lbc-white.png",
} as const;

export type LbcBrand = typeof LBC_BRAND;
