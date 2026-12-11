import assert from "node:assert/strict";
import { test } from "node:test";
import { updateRoutineItemTargetWeight } from "../../web/src/routines/routineDraft.js";
import type { RoutineItem } from "../../shared/routines.js";

test("HU21 · SCRUM-159: actualiza el peso objetivo de un ejercicio conservando el resto", () => {
  const items: RoutineItem[] = [
    { id: "a", exerciseId: "sentadilla", sets: 3, repetitions: 8, parameters: { restSeconds: 90, rir: 2 } },
    { id: "b", exerciseId: "remo-mancuerna", sets: 3, repetitions: 10 },
  ];
  const before = structuredClone(items);

  const withWeight = updateRoutineItemTargetWeight(items, "a", 82.5);
  assert.deepEqual(withWeight[0].parameters, { restSeconds: 90, rir: 2, targetWeightKg: 82.5 });
  assert.deepEqual(withWeight[1], before[1]);
  assert.deepEqual(items, before);

  const withZero = updateRoutineItemTargetWeight(withWeight, "b", 0);
  assert.deepEqual(withZero[1].parameters, { targetWeightKg: 0 });

  const clearedA = updateRoutineItemTargetWeight(withZero, "a", undefined);
  assert.deepEqual(clearedA[0].parameters, { restSeconds: 90, rir: 2 });
  assert.equal("targetWeightKg" in (clearedA[0].parameters ?? {}), false);

  const clearedB = updateRoutineItemTargetWeight(clearedA, "b", undefined);
  assert.equal("parameters" in clearedB[1], false);
});
