import { isRoutine, isRoutineSchedule, type Routine, type RoutineUpdate, type RoutineSchedule } from "../../../shared/routines";
import { isExercise, type Exercise } from "../../../shared/exercises";
import { isCompletedTrainingSession, isTrainingSession, type CompletedTrainingSession, type SessionPosition, type SkipAction, type TrainingSession } from "../../../shared/trainingSessions";
import { isPerformedSet, type PerformedSet, type PerformedSetCorrection, type PerformedSetInput } from "../../../shared/performedSets";
import { isSessionWorkload, type SessionWorkload } from "../../../shared/sessionWorkloads";

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Tiempo máximo de espera al guardar una serie; pasado este plazo se trata como un fallo de conexión. */
export const SET_SAVE_TIMEOUT_MS = 15_000;

/** Fallo de red o tiempo agotado: el servidor no respondió, así que no se sabe si llegó a guardar. */
export function isConnectionFailure(reason: unknown) {
  return reason instanceof TypeError ||
    (reason instanceof DOMException && (reason.name === "TimeoutError" || reason.name === "AbortError"));
}

export async function request(path: string, options?: RequestInit): Promise<unknown> {
  const response = await fetch(`/api${path}`, { cache: "no-store", ...options });
  const text = await response.text();
  let body: unknown;
  try { body = text ? JSON.parse(text) : undefined; }
  catch {
    throw new ApiError(response.status, response.ok ? "La respuesta del servidor no es válida." : "No se pudo completar la operación. Vuelve a intentarlo.");
  }
  if (!response.ok) {
    const message = typeof body === "object" && body && "error" in body && typeof body.error === "string"
      ? body.error : "No se pudo completar la operación.";
    throw new ApiError(response.status, message);
  }
  return body;
}

export async function listRoutines(signal: AbortSignal): Promise<Routine[]> {
  const result = await request("/routines", { signal });
  if (!Array.isArray(result) || !result.every(isRoutine)) throw new Error("La lista de rutinas no es válida.");
  return result;
}

export async function loadRoutine(id: string, signal: AbortSignal): Promise<Routine> {
  const result = await request(`/routines/${encodeURIComponent(id)}`, { signal });
  if (!isRoutine(result)) throw new Error("Los datos de la rutina no son válidos.");
  return result;
}

export async function saveRoutine(routine: Routine): Promise<Routine> {
  const update: RoutineUpdate = { name: routine.name, version: routine.version, items: routine.items };
  const result = await request(`/routines/${encodeURIComponent(routine.id)}`, {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(update),
  });
  if (!isRoutine(result)) throw new Error("No se pudo confirmar el guardado. Recarga para comprobarlo.");
  return result;
}

export async function loadCatalog(signal: AbortSignal): Promise<Exercise[]> {
  const result = await request("/exercises", { signal });
  if (!Array.isArray(result) || !result.every(isExercise)) throw new Error("El catálogo no es válido.");
  return result;
}

// HU05: Programar
export async function loadSchedules(signal: AbortSignal): Promise<RoutineSchedule[]> {
  const result = await request("/schedules", { signal });
  if (!Array.isArray(result) || !result.every(isRoutineSchedule)) throw new Error("Las programaciones no son válidas.");
  return result;
}

export async function scheduleRoutine(routineId: string, date: string): Promise<RoutineSchedule> {
  const result = await request("/schedules", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ routineId, date }),
  });
  if (!isRoutineSchedule(result)) throw new Error("No se pudo confirmar la programación.");
  return result;
}

// HU06: Reprogramar y Cancelar
export async function updateSchedule(id: string, date: string): Promise<RoutineSchedule> {
  const result = await request(`/schedules/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ date }),
  });
  if (!isRoutineSchedule(result)) throw new Error("No se pudo confirmar la reprogramación.");
  return result;
}

export async function deleteSchedule(id: string): Promise<void> {
  await request(`/schedules/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function loadActiveSession(signal: AbortSignal): Promise<TrainingSession | null> {
  const result = await request("/sessions/active", { signal });
  if (result === null || isTrainingSession(result)) return result;
  throw new Error("La sesión en curso no es válida.");
}

export async function loadTrainingHistory(signal: AbortSignal): Promise<CompletedTrainingSession[]> {
  const result = await request("/sessions/history", { signal });
  if (!Array.isArray(result) || !result.every(isCompletedTrainingSession)) {
    throw new Error("El historial de entrenamientos no es válido.");
  }
  return result;
}

export async function loadCompletedTrainingSession(id: string, signal: AbortSignal): Promise<CompletedTrainingSession> {
  const result = await request(`/sessions/${encodeURIComponent(id)}`, { signal });
  if (!isCompletedTrainingSession(result) || result.id !== id) {
    throw new Error("Los datos de la sesión finalizada no son válidos.");
  }
  return result;
}

export async function loadSessionWorkloads(signal: AbortSignal): Promise<SessionWorkload[]> {
  const result = await request("/sessions/workload", { signal });
  if (!Array.isArray(result) || !result.every(isSessionWorkload)) {
    throw new Error("Los datos de carga de los entrenamientos no son válidos.");
  }
  return result;
}

export async function completeTrainingSession(sessionId: string): Promise<CompletedTrainingSession> {
  const result = await request("/sessions/active/complete", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId }),
    signal: AbortSignal.timeout(SET_SAVE_TIMEOUT_MS),
  });
  if (!isCompletedTrainingSession(result) || result.id !== sessionId) {
    throw new Error("No se pudo confirmar el cierre de la sesión.");
  }
  return result;
}

export async function startTrainingSession(routineId: string, signal: AbortSignal): Promise<TrainingSession> {
  const result = await request("/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ routineId, guided: true }),
    signal,
  });
  if (!isTrainingSession(result)) throw new Error("No se pudo confirmar el inicio de la sesión.");
  return result;
}

// HU03 · SCRUM-125: registrar una serie realizada en la sesión activa.
export async function recordPerformedSet(input: PerformedSetInput & SessionPosition & {
  submissionId: string; advanceAfterSave?: boolean;
}, signal?: AbortSignal): Promise<PerformedSet> {
  const result = await request("/sessions/active/sets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
  if (!isPerformedSet(result) || result.itemId !== input.itemId || result.id !== input.submissionId ||
    result.setNumber !== input.setNumber) {
    throw new ApiError(200, "No se pudo confirmar el guardado de la serie.");
  }
  return result;
}

export async function updateTrainingProgress(position: SessionPosition & { action?: SkipAction }): Promise<TrainingSession> {
  const result = await request("/sessions/active/progress", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(position),
    signal: AbortSignal.timeout(SET_SAVE_TIMEOUT_MS),
  });
  if (!isTrainingSession(result) || result.id !== position.sessionId ||
    (position.action ? !result.skippedSets?.some(set => set.itemId === position.itemId && set.setNumber === position.setNumber)
      : !result.currentItemId || result.currentItemId === position.itemId)) {
    throw new Error("No se pudo confirmar el progreso.");
  }
  return result;
}

// HU14 · SCRUM-57: corrige una serie ya registrada. PUT es idempotente, así que reintentar es seguro.
export async function correctPerformedSet(setId: string, correction: PerformedSetCorrection, signal?: AbortSignal): Promise<PerformedSet> {
  const result = await request(`/sessions/active/sets/${encodeURIComponent(setId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(correction),
    signal,
  });
  if (!isPerformedSet(result) || result.id !== setId) {
    throw new Error("No se pudo confirmar la corrección de la serie. Recarga la sesión para comprobarlo.");
  }
  return result;
}
