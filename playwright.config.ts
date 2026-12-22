import { defineConfig } from "@playwright/test";

// Cada spec corre contra su propio servidor/DB (aislamiento de colas).
const SPECS = [
  { name: "turnero", port: 31991 },
  { name: "llamador", port: 31992 },
  { name: "sala", port: 31993 },
  { name: "admin", port: 31994 },
] as const;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  projects: SPECS.map((s) => ({
    name: s.name,
    testMatch: new RegExp(`${s.name}\\.spec\\.ts$`),
    use: { baseURL: `http://127.0.0.1:${s.port}` },
  })),
  // Requiere build previo: `npm run build`
  webServer: SPECS.map((s) => ({
    command: `rm -f data/e2e-${s.name}.sqlite data/e2e-${s.name}.sqlite-wal data/e2e-${s.name}.sqlite-shm; mkdir -p data; PRINTER_MODE=mock DATABASE_PATH=./data/e2e-${s.name}.sqlite PORT=${s.port} node dist/server/index.js`,
    url: `http://127.0.0.1:${s.port}/api/health`,
    reuseExistingServer: false,
    timeout: 30_000,
  })),
});
