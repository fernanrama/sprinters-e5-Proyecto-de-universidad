import { isPerformedSet, type PerformedSet } from "./performedSets.js";

/** HU19 · SCRUM-137: carga de una sesión finalizada. El volumen se mide en kg × repeticiones. */
export interface SessionWorkload {
  sessionId: string;
  completedAt: string;
  totalVolumeKgReps: number;
  performedSets: PerformedSet[];
}

export function isSessionWorkload(value: unknown): value is SessionWorkload {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { sessionId, completedAt, totalVolumeKgReps, performedSets } = value as Record<string, unknown>;

  return typeof sessionId === "string" && !!sessionId.trim() &&
    typeof completedAt === "string" && Number.isFinite(Date.parse(completedAt)) &&
    typeof totalVolumeKgReps === "number" && Number.isFinite(totalVolumeKgReps) && totalVolumeKgReps >= 0 &&
    Array.isArray(performedSets) && performedSets.every(isPerformedSet);
}
