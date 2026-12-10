import { randomUUID } from "node:crypto";
import { mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { PerformedSet, PerformedSetCorrection, PerformedSetInput } from "../../shared/performedSets.js";
import { isCompletedTrainingSession, isTrainingSession, sessionProgress, type CompletedTrainingSession,
  type SessionPosition, type SkipAction, type TrainingSession } from "../../shared/trainingSessions.js";
import { runFileTransaction, writeJsonAtomically } from "./jsonStorage.js";
import { RoutineError } from "./routines.js";

function requirePlannedEffort(plannedRir: number | undefined, recordedRpe: number | undefined) {
  if (plannedRir !== undefined && recordedRpe === undefined) {
    throw new RoutineError(400, "Indica el esfuerzo de la serie. Este ejercicio tiene un RIR previsto.");
  }
}

export function createTrainingSessionStore(file: URL) {
  const path = fileURLToPath(file);

  type StoredSessions = { activeSession: TrainingSession | null; completedSessions: CompletedTrainingSession[] };

  async function readStore(): Promise<StoredSessions> {
    let raw: string;
    try {
      raw = await readFile(path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { activeSession: null, completedSessions: [] };
      throw error;
    }
    const stored: unknown = JSON.parse(raw);
    if (isTrainingSession(stored)) {
      if (stored.status === "completed") throw new Error("Archivo de sesión de entrenamiento inválido.");
      return { activeSession: stored, completedSessions: [] };
    }
    if (typeof stored !== "object" || stored === null || Array.isArray(stored)) {
      throw new Error("Archivo de sesión de entrenamiento inválido.");
    }
    const { activeSession, completedSessions } = stored as Record<string, unknown>;
    if ((activeSession !== null && (!isTrainingSession(activeSession) || activeSession.status === "completed")) ||
      !Array.isArray(completedSessions) ||
      !completedSessions.every(isCompletedTrainingSession)) {
      throw new Error("Archivo de sesión de entrenamiento inválido.");
    }
    return { activeSession, completedSessions };
  }

  async function read(): Promise<TrainingSession | null> {
    return (await readStore()).activeSession;
  }

  async function readHistory(): Promise<CompletedTrainingSession[]> {
    return (await readStore()).completedSessions
      .sort((first, second) => Date.parse(second.completedAt) - Date.parse(first.completedAt));
  }

  async function readCompleted(id: string): Promise<CompletedTrainingSession | null> {
    return (await readStore()).completedSessions.find(session => session.id === id) ?? null;
  }

  async function writeStore(activeSession: TrainingSession | null, completedSessions: CompletedTrainingSession[]) {
    await mkdir(dirname(path), { recursive: true });
    await writeJsonAtomically(path, { activeSession, completedSessions });
  }

  function start(routineId: string, readRoutine: () => Promise<TrainingSession["routine"]>, guided: boolean) {
    return runFileTransaction(path, async () => {
      const state = await readStore();
      const active = state.activeSession;
      if (active?.routine.id === routineId) {
        throw new RoutineError(409, "Esta rutina ya tiene una sesión en curso.");
      }

      const routine = await readRoutine();
      if (active) throw new RoutineError(409, "Ya hay otra sesión en curso.");

      const session: TrainingSession = { id: randomUUID(), startedAt: new Date().toISOString(), status: "in-progress", routine };
      if (guided) session.currentItemId = routine.items[0].id;
      await writeStore(session, state.completedSessions);
      return session;
    });
  }

  // HU03 · SCRUM-123: guarda una serie realizada en la sesión activa.
  function recordSet(input: PerformedSetInput, position?: SessionPosition & { submissionId: string; advanceAfterSave?: boolean }) {
    return runFileTransaction(path, async () => {
      const state = await readStore();
      const active = state.activeSession;
      if (!active) throw new RoutineError(404, "No hay ninguna sesión en curso.");
      if (position && position.sessionId !== active.id) throw new RoutineError(409, "La sesión en curso ha cambiado.");
      const item = active.routine.items.find(item => item.id === input.itemId);
      if (!item) {
        throw new RoutineError(400, "El ejercicio no pertenece a la sesión en curso.");
      }

      const performedSets = active.performedSets ?? [];
      let currentItemId = active.currentItemId;
      let setNumber = performedSets.filter(existing => existing.itemId === input.itemId).length + 1;
      if (position) {
        const previous = performedSets.find(existing => existing.id === position.submissionId);
        if (previous?.itemId === input.itemId && previous.setNumber === position.setNumber) return previous;
        const { entries, currentIndex } = sessionProgress(active);
        const current = entries[currentIndex];
        if (previous || current.item.id !== input.itemId || current.nextSetNumber !== position.setNumber) {
          throw new RoutineError(409, "La serie actual ha cambiado. Recupera el progreso de la sesión.");
        }
        setNumber = position.setNumber;
        const next = entries[currentIndex + 1];
        if (position.advanceAfterSave && (setNumber !== current.item.sets || !next)) {
          throw new RoutineError(409, "La serie actual ya no es la última prevista del ejercicio.");
        }
        currentItemId = position.advanceAfterSave ? next.item.id : input.itemId;
      } else if (active.currentItemId !== undefined) {
        throw new RoutineError(409, "Actualiza el progreso para registrar la serie actual.");
      }
      requirePlannedEffort(item.parameters?.rir, input.rpe);
      const set: PerformedSet = {
        id: position?.submissionId ?? randomUUID(),
        itemId: input.itemId,
        setNumber,
        repetitions: input.repetitions,
        weightKg: input.weightKg,
        rpe: input.rpe,
        recordedAt: new Date().toISOString(),
      };
      await writeStore({ ...active, currentItemId, performedSets: [...performedSets, set] }, state.completedSessions);
      return set;
    });
  }

  function skip(position: SessionPosition, action: SkipAction) {
    return runFileTransaction(path, async () => {
      const state = await readStore();
      const active = state.activeSession;
      if (!active) throw new RoutineError(404, "No hay ninguna sesión en curso.");
      if (active.id !== position.sessionId) throw new RoutineError(409, "La sesión en curso ha cambiado.");
      const { entries, currentIndex } = sessionProgress(active);
      const index = entries.findIndex(({ item }) => item.id === position.itemId);
      const entry = entries[index];
      if (!entry || position.setNumber > entry.item.sets) {
        throw new RoutineError(409, "La serie prevista ha cambiado. Recupera el progreso de la sesión.");
      }

      const end = action === "skip-exercise" ? entry.item.sets : position.setNumber;
      const skipped = {
        itemId: entry.item.id, setNumber: position.setNumber,
        ...(end > position.setNumber && { through: end }),
      };
      const next = end === entry.item.sets ? entries[index + 1] : undefined;
      if (currentIndex === (next ? index + 1 : index) &&
        entry.skipped.some(range => range.setNumber === position.setNumber && (range.through ?? range.setNumber) >= end)) return active;
      if (currentIndex !== index || entry.nextSetNumber !== position.setNumber) {
        throw new RoutineError(409, "La serie prevista ha cambiado. Recupera el progreso de la sesión.");
      }

      const updated = {
        ...active,
        currentItemId: next?.item.id ?? entry.item.id,
        skippedSets: [...(active.skippedSets ?? []), skipped],
      };
      await writeStore(updated, state.completedSessions);
      return updated;
    });
  }

  function advance(position: SessionPosition) {
    return runFileTransaction(path, async () => {
      const state = await readStore();
      const active = state.activeSession;
      if (!active) throw new RoutineError(404, "No hay ninguna sesión en curso.");
      if (active.id !== position.sessionId) throw new RoutineError(409, "La sesión en curso ha cambiado.");
      const { entries, currentIndex } = sessionProgress(active);
      const index = entries.findIndex(({ item }) => item.id === position.itemId);
      const entry = entries[index];
      const next = entries[index + 1];
      if (!entry || !next || position.setNumber < entry.item.sets ||
        position.setNumber !== entry.nextSetNumber - 1) {
        throw new RoutineError(409, "El ejercicio actual ha cambiado o aún tiene series previstas pendientes.");
      }
      if (currentIndex === index + 1) return active;
      if (currentIndex !== index) throw new RoutineError(409, "El ejercicio actual ha cambiado.");
      const updated = { ...active, currentItemId: next.item.id };
      await writeStore(updated, state.completedSessions);
      return updated;
    });
  }

  // HU14 · SCRUM-57: el valor corregido sustituye al anterior; se conservan id, ejercicio, número y fecha de registro.
  function correctSet(setId: string, correction: PerformedSetCorrection) {
    return runFileTransaction(path, async () => {
      const state = await readStore();
      const active = state.activeSession;
      if (!active) throw new RoutineError(404, "No hay ninguna sesión en curso.");
      const performedSets = active.performedSets ?? [];
      const current = performedSets.find(set => set.id === setId);
      if (!current) throw new RoutineError(404, "La serie no existe en la sesión en curso.");
      const item = active.routine.items.find(item => item.id === current.itemId);
      requirePlannedEffort(item?.parameters?.rir, correction.rpe);

      const corrected: PerformedSet = {
        ...current,
        repetitions: correction.repetitions,
        weightKg: correction.weightKg,
        rpe: correction.rpe,
        correctedAt: new Date().toISOString(),
      };
      await writeStore({
        ...active,
        performedSets: performedSets.map(set => set.id === setId ? corrected : set),
      }, state.completedSessions);
      return corrected;
    });
  }

  function complete(sessionId: string) {
    return runFileTransaction(path, async () => {
      const state = await readStore();
      const active = state.activeSession;
      if (!active) {
        const alreadyCompleted = state.completedSessions.find(session => session.id === sessionId);
        if (alreadyCompleted) return alreadyCompleted;
        throw new RoutineError(404, "No hay ninguna sesión en curso.");
      }
      if (active.id !== sessionId) throw new RoutineError(409, "La sesión en curso ha cambiado.");
      const completed: CompletedTrainingSession = {
        ...active,
        status: "completed",
        completedAt: new Date().toISOString(),
      };
      await writeStore(null, [...state.completedSessions, completed]);
      return completed;
    });
  }

  return { read, readHistory, readCompleted, start, recordSet, advance, skip, correctSet, complete };
}
