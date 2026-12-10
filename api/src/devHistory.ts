import { constants } from "node:fs";
import { access, copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { isCompletedTrainingSession } from "../../shared/trainingSessions.js";
import { createRoutineStore } from "./routines.js";
import { writeJsonAtomically } from "./jsonStorage.js";

// Call only for the isolated development directory, before the server listens.
export async function seedDevHistory(routinesFile: URL, routinesSeed: URL, historyFile: URL, historySeed: URL) {
  try {
    await access(historyFile);
    return;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const seed: { activeSession?: unknown; completedSessions?: unknown } | null = JSON.parse(await readFile(historySeed, "utf8"));
  if (seed?.activeSession !== null || !Array.isArray(seed.completedSessions) ||
      !seed.completedSessions.every(isCompletedTrainingSession)) {
    throw new Error("Historial de ejemplo inválido.");
  }
  const routines = await createRoutineStore(routinesFile, routinesSeed).read();
  const ids = new Set(routines.map(routine => routine.id));
  const added = seed.completedSessions.flatMap(({ routine }) => {
    if (ids.has(routine.id)) return [];
    ids.add(routine.id);
    return [{ ...routine, items: routine.items.map(({ exerciseName: _label, ...item }) => item) }];
  });
  if (added.length) await writeJsonAtomically(fileURLToPath(routinesFile), [...routines, ...added]);
  await mkdir(dirname(fileURLToPath(historyFile)), { recursive: true });
  try {
    await copyFile(historySeed, historyFile, constants.COPYFILE_EXCL);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}
