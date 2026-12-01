import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test as base } from "@playwright/test";

// Each test can start and modify its own active session without resetting another test's state.
export const test = base.extend({
  baseURL: async ({}, use) => {
    const directory = await mkdtemp(join(tmpdir(), "healthy-life-session-"));
    const server = fork("tests/serve.mts", {
      execArgv: ["--import", "tsx"],
      env: { ...process.env, HEALTHY_LIFE_TEST_PORT: "0", HEALTHY_LIFE_TEST_DIRECTORY: directory },
      stdio: ["ignore", "ignore", "inherit", "ipc"],
    });
    const exited = once(server, "exit");
    try {
      const port = await Promise.race([
        once(server, "message").then(([value]) => value as number),
        exited.then(([code]) => { throw new Error(`El servidor de prueba terminó al arrancar (código ${code}).`); }),
      ]);
      await use(`http://127.0.0.1:${port}`);
    } finally {
      server.kill();
      await exited.catch(() => undefined);
      await rm(directory, { recursive: true, force: true });
    }
  },
});
