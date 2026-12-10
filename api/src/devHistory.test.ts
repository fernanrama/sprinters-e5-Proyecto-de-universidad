import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { seedDevHistory } from "./devHistory.js";
import { createRoutineStore } from "./routines.js";
import { createTrainingSessionStore } from "./trainingSessions.js";

test("la semilla local de HU18 da rutinas y sesiones comparables sin sobreescribir un historial", async t => {
  const dir = await mkdtemp(join(tmpdir(), "sprinters-dev-seed-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const routines = pathToFileURL(join(dir, "routines.json"));
  const history = pathToFileURL(join(dir, "sessions.json"));
  const routineSeed = new URL("../data/routines.seed.json", import.meta.url);
  const historySeed = new URL("../data/training-session.dev.seed.json", import.meta.url);
  await seedDevHistory(routines, routineSeed, history, historySeed);
  const allRoutines = await createRoutineStore(routines).read();
  const storage = createTrainingSessionStore(history);
  const allSessions = await storage.readHistory();
  assert.equal(await storage.read(), null);
  assert.deepEqual(allRoutines.filter(routine => routine.id.startsWith("rutina-demo-hu18-")).map(routine => routine.name).sort(), ["Fuerza técnica", "Fuerza y volumen", "Progreso reciente"].sort());
  assert.deepEqual(allSessions.map(session => session.id), ["demo-hu18-progreso", "demo-hu18-volumen", "demo-hu18-tecnica"]);
  assert.deepEqual(allSessions.map(session => session.routine.items.map(item => item.exerciseId)),
    Array.from({ length: 3 }, () => ["sentadilla", "remo-mancuerna"]));
  assert.deepEqual(allSessions.map(session => session.performedSets?.length), [6, 4, 5]);
  const original = await readFile(routines, "utf8");
  const existing = JSON.stringify({ activeSession: null, completedSessions: [allSessions[0]] });
  await writeFile(history, existing);
  await seedDevHistory(routines, routineSeed, history, historySeed);
  assert.equal(await readFile(routines, "utf8"), original);
  assert.equal(await readFile(history, "utf8"), existing);
});
