import { defineConfig } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Comprobación rápida de la demo publicada: solo lee, no crea ni borra datos.
export default defineConfig({
  testDir: "./tests/smoke",
  fullyParallel: false,
  workers: 1,
  retries: 1,
  // El plan gratuito de Render puede tardar en despertar.
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  outputDir: join(tmpdir(), "healthy-life-smoke-results"),
  use: {
    baseURL: process.env.DEMO_URL ?? "https://sprinters-e5-demo.onrender.com",
    browserName: "chromium",
    navigationTimeout: 60_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
