import type { SessionWorkload } from "../../shared/sessionWorkloads.js";
import type { CompletedTrainingSession } from "../../shared/trainingSessions.js";

/** HU19 · SCRUM-138: suma el volumen de las series guardadas al finalizar la sesión. */
export function summarizeSessionWorkload(session: CompletedTrainingSession): SessionWorkload {
  const performedSets = session.performedSets ?? [];
  const totalVolumeKgReps = performedSets.reduce(
    (total, set) => total + set.weightKg * set.repetitions,
    0,
  );

  return {
    sessionId: session.id,
    completedAt: session.completedAt,
    totalVolumeKgReps,
    performedSets,
  };
}
