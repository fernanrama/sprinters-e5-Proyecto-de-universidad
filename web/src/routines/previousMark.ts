// HU21 · SCRUM-158: consulta y formato de la última marca registrada por ejercicio.
import type { PerformedSet } from "../../../shared/performedSets.js";
import type { CompletedTrainingSession } from "../../../shared/trainingSessions.js";
import { exerciseMarks } from "./exerciseMarks.js";

export type LatestExerciseMark = {
  sessionId: string;
  completedAt: string;
  setsCount: number;
  bestSet: PerformedSet;
  maxWeightKg: number;
  uniform: boolean;
};

const weightFormatter = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
const shortDateFormatter = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" });

function pickBestSet(sets: PerformedSet[]): PerformedSet {
  let best = sets[0];
  for (const candidate of sets.slice(1)) {
    if (
      candidate.weightKg > best.weightKg ||
      (candidate.weightKg === best.weightKg && candidate.repetitions > best.repetitions)
    ) {
      best = candidate;
    }
  }
  return best;
}

/** Devuelve la última marca registrada para un ejercicio en el historial de sesiones finalizadas. */
export function latestExerciseMark(
  sessions: CompletedTrainingSession[],
  exerciseId: string,
): LatestExerciseMark | null {
  const [latest] = exerciseMarks(sessions, exerciseId);
  if (!latest || latest.sets.length === 0) return null;
  const bestSet = pickBestSet(latest.sets);
  const uniform = latest.sets.every(
    set => set.weightKg === bestSet.weightKg && set.repetitions === bestSet.repetitions,
  );
  return {
    sessionId: latest.sessionId,
    completedAt: latest.completedAt,
    setsCount: latest.sets.length,
    bestSet,
    maxWeightKg: bestSet.weightKg,
    uniform,
  };
}

export function formatMarkWeight(weightKg: number): string {
  return weightKg === 0 ? "Peso corporal" : `${weightFormatter.format(weightKg)} kg`;
}

export function formatMarkDate(completedAt: string): string {
  return shortDateFormatter.format(new Date(completedAt));
}

/** Resume la última marca en una línea compacta para mostrarla junto al editor de objetivos. */
export function formatLatestMarkSummary(mark: LatestExerciseMark): string {
  const { bestSet, setsCount, uniform } = mark;
  const weight = formatMarkWeight(bestSet.weightKg);
  const repsLabel = bestSet.repetitions === 1 ? "rep" : "reps";
  const base = uniform
    ? `${setsCount} ${setsCount === 1 ? "serie" : "series"} · ${bestSet.repetitions} ${repsLabel} · ${weight}`
    : `Mejor serie: ${weight} × ${bestSet.repetitions} ${repsLabel} (${setsCount} series)`;
  return bestSet.rpe === undefined ? base : `${base} · RPE ${weightFormatter.format(bestSet.rpe)}`;
}
