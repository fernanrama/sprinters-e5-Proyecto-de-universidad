import type { PerformedSet } from "../../../shared/performedSets";
import type { CompletedTrainingSession } from "../../../shared/trainingSessions";

export type ExerciseMark = {
  sessionId: string;
  completedAt: string;
  sets: PerformedSet[];
  strength?: { estimatedKg: number; source: PerformedSet };
  tonnageKg: number;
};

export function setTonnage(set: PerformedSet) {
  return set.weightKg * set.repetitions;
}

function bestStrength(sets: PerformedSet[]): ExerciseMark["strength"] {
  let best: ExerciseMark["strength"];
  for (const source of sets) {
    const { weightKg, repetitions } = source;
    if (weightKg <= 0 || repetitions > 10) continue;
    const estimatedKg = repetitions === 1 ? weightKg : weightKg * (30 + repetitions) / 30;
    if (!best || estimatedKg > best.estimatedKg ||
      (estimatedKg === best.estimatedKg && repetitions < best.source.repetitions)) {
      best = { estimatedKg, source };
    }
  }
  return best;
}

export function exerciseMarks(sessions: CompletedTrainingSession[], exerciseId: string): ExerciseMark[] {
  return sessions.flatMap(session => {
    const blockOrder = new Map(session.routine.items.flatMap((item, index) =>
      item.exerciseId === exerciseId ? [[item.id, index] as const] : []));
    const sets = (session.performedSets ?? []).filter(set => blockOrder.has(set.itemId))
      .sort((a, b) => blockOrder.get(a.itemId)! - blockOrder.get(b.itemId)! || a.setNumber - b.setNumber);
    if (!sets.length) return [];
    return [{
      sessionId: session.id,
      completedAt: session.completedAt,
      sets,
      strength: bestStrength(sets),
      tonnageKg: sets.reduce((sum, set) => sum + setTonnage(set), 0),
    }];
  }).sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt) || a.sessionId.localeCompare(b.sessionId));
}

export function summarizeExerciseMarks(marks: ExerciseMark[]) {
  const withStrength = marks.flatMap(mark => mark.strength ? [{ ...mark, strength: mark.strength }] : []);
  const [strengthLatest, previousStrength] = withStrength;
  const personalBest = withStrength.length > 1
    ? withStrength.reduce((best, candidate) => candidate.strength.estimatedKg > best.strength.estimatedKg ? candidate : best)
    : undefined;

  // The latest record is never compared against itself.
  const strengthReference = personalBest?.sessionId === strengthLatest?.sessionId ? previousStrength : personalBest;

  const [tonnageLatest, ...earlierTonnage] = marks.filter(mark => mark.tonnageKg > 0);
  const sameCount = tonnageLatest && earlierTonnage.find(mark => mark.sets.length === tonnageLatest.sets.length);
  const tonnageReference = sameCount ?? earlierTonnage[0];
  return { strengthLatest, strengthReference, personalBest, tonnageLatest, tonnageReference,
    skippedForSameCount: Boolean(sameCount && sameCount !== earlierTonnage[0]) };
}
