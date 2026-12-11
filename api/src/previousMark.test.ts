import assert from "node:assert/strict";
import { test } from "node:test";
import type { CompletedTrainingSession } from "../../shared/trainingSessions.js";
import { formatLatestMarkSummary, latestExerciseMark } from "../../web/src/routines/previousMark.js";

function completedSession(
  id: string,
  completedAt: string,
  exerciseId: string,
  sets: Array<{ setNumber: number; weightKg: number; repetitions: number; rpe?: number }>,
): CompletedTrainingSession {
  return {
    id,
    startedAt: completedAt,
    completedAt,
    status: "completed",
    routine: {
      id: `rutina-${id}`,
      name: "Rutina prueba",
      version: 1,
      items: [{ id: `item-${id}`, exerciseId, exerciseName: "Sentadilla", sets: Math.max(1, sets.length), repetitions: 8 }],
    },
    performedSets: sets.map(set => ({
      id: `${id}-set-${set.setNumber}`,
      itemId: `item-${id}`,
      setNumber: set.setNumber,
      weightKg: set.weightKg,
      repetitions: set.repetitions,
      rpe: set.rpe,
      recordedAt: completedAt,
    })),
  };
}

test("HU21 · SCRUM-158: recupera la marca de la sesión finalizada más reciente", () => {
  const older = completedSession("s-old", "2026-12-01T10:00:00.000Z", "sentadilla", [
    { setNumber: 1, weightKg: 70, repetitions: 8 },
    { setNumber: 2, weightKg: 70, repetitions: 8 },
  ]);
  const newest = completedSession("s-new", "2026-12-08T10:00:00.000Z", "sentadilla", [
    { setNumber: 1, weightKg: 80, repetitions: 6 },
    { setNumber: 2, weightKg: 80, repetitions: 6 },
    { setNumber: 3, weightKg: 80, repetitions: 6 },
  ]);

  const mark = latestExerciseMark([older, newest], "sentadilla");
  assert.ok(mark);
  assert.equal(mark.sessionId, "s-new");
  assert.equal(mark.setsCount, 3);
  assert.equal(mark.maxWeightKg, 80);
  assert.equal(mark.uniform, true);
  assert.equal(formatLatestMarkSummary(mark), "3 series · 6 reps · 80 kg");
  assert.equal(latestExerciseMark([older, newest], "press-banca"), null);
  assert.equal(latestExerciseMark([], "sentadilla"), null);
});

test("HU21 · SCRUM-158: destaca la mejor serie cuando cambian peso o repeticiones y admite peso corporal", () => {
  const varied = completedSession("s-varied", "2026-12-09T10:00:00.000Z", "sentadilla", [
    { setNumber: 1, weightKg: 75, repetitions: 5 },
    { setNumber: 2, weightKg: 82.5, repetitions: 5, rpe: 8.5 },
    { setNumber: 3, weightKg: 82.5, repetitions: 4 },
  ]);
  const variedMark = latestExerciseMark([varied], "sentadilla");
  assert.ok(variedMark);
  assert.equal(variedMark.uniform, false);
  assert.equal(variedMark.bestSet.weightKg, 82.5);
  assert.equal(variedMark.bestSet.repetitions, 5);
  assert.equal(formatLatestMarkSummary(variedMark), "Mejor serie: 82,5 kg × 5 reps (3 series) · RPE 8,5");

  const bodyweight = completedSession("s-bw", "2026-12-10T10:00:00.000Z", "dominadas", [
    { setNumber: 1, weightKg: 0, repetitions: 10 },
  ]);
  const bwMark = latestExerciseMark([bodyweight], "dominadas");
  assert.ok(bwMark);
  assert.equal(formatLatestMarkSummary(bwMark), "1 serie · 10 reps · Peso corporal");
});
