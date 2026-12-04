import assert from "node:assert/strict";
import { test } from "node:test";
import { isPerformedSet, isPerformedSetCorrection, isPerformedSetInput, isValidSetValue } from "../../shared/performedSets.js";
import { isTrainingSession, sessionProgress, trainingSessionSummary, type CompletedTrainingSession, type TrainingSession } from "../../shared/trainingSessions.js";

const input = { itemId: "item-1", repetitions: 8, weightKg: 62.5, rpe: 8.5 };

test("HU03: la serie acepta valores reales dentro de los límites", () => {
  assert.equal(isPerformedSetInput(input), true);
  assert.equal(isPerformedSetInput({ ...input, weightKg: 0 }), true, "0 kg = peso corporal");
  assert.equal(isPerformedSetInput({ ...input, repetitions: 1, rpe: 1 }), true);
  assert.equal(isPerformedSetInput({ ...input, repetitions: 100, weightKg: 500, rpe: 10 }), true);
});

test("HU03: la serie rechaza valores vacíos, negativos, fuera de rango o con paso incorrecto", () => {
  const invalid = [
    {}, null, [], { ...input, itemId: " " },
    { ...input, repetitions: 0 }, { ...input, repetitions: 101 }, { ...input, repetitions: 7.5 },
    { ...input, repetitions: "8" }, { ...input, weightKg: -2.5 }, { ...input, weightKg: 500.5 },
    { ...input, weightKg: 60.2 }, { ...input, weightKg: null }, { ...input, rpe: 0 }, { ...input, rpe: 10.5 },
    { ...input, rpe: 7.3 }, { ...input, rpe: Number.NaN }, { ...input, weightKg: Number.POSITIVE_INFINITY },
  ];
  for (const value of invalid) assert.equal(isPerformedSetInput(value), false, JSON.stringify(value));
  assert.equal(isValidSetValue("weightKg", 0.1 + 0.4), true, "tolera el redondeo de coma flotante");
});

test("HU03: una serie guardada exige id, número de serie y fecha", () => {
  const set = { ...input, id: "set-1", setNumber: 1, recordedAt: "2026-11-28T18:00:00.000Z" };
  assert.equal(isPerformedSet(set), true);
  assert.equal(isPerformedSet({ ...set, id: "" }), false);
  assert.equal(isPerformedSet({ ...set, setNumber: 0 }), false);
  assert.equal(isPerformedSet({ ...set, recordedAt: "ayer" }), false);
});

test("HU03: las sesiones guardadas antes de HU03 siguen siendo válidas", () => {
  const session = {
    id: "session-1",
    startedAt: "2026-11-28T17:00:00.000Z",
    routine: { id: "r-1", name: "Fuerza", version: 1,
      items: [{ id: "item-1", exerciseId: "sentadilla", sets: 3, repetitions: 10, exerciseName: "Sentadilla" }] },
  };
  const set = { ...input, id: "set-1", setNumber: 1, recordedAt: "2026-11-28T18:00:00.000Z" };
  assert.equal(isTrainingSession(session), true);
  assert.equal(isTrainingSession({ ...session, performedSets: [set] }), true);
  assert.equal(isTrainingSession({ ...session, performedSets: [{ ...set, itemId: "otro" }] }), false);
  assert.equal(isTrainingSession({ ...session, performedSets: [set, set] }), false, "ids duplicados");
  assert.equal(isTrainingSession({ ...session, performedSets: {} }), false);
});

test("HU13: distingue dos entradas del mismo ejercicio y recupera sesiones anteriores", () => {
  const first = { id: "item-1", exerciseId: "sentadilla", exerciseName: "Sentadilla", sets: 2, repetitions: 10 };
  const second = { ...first, id: "item-2", sets: 3 };
  const session: TrainingSession = {
    id: "legacy", startedAt: "2026-11-28T17:00:00.000Z",
    routine: { id: "r-1", name: "Fuerza", version: 1, items: [first, second] },
  };
  assert.equal(isTrainingSession(session), true);
  const initial = sessionProgress(session);
  assert.equal(initial.currentIndex, 0);
  assert.deepEqual(initial.entries.map(({ item, nextSetNumber }) => [item.id, item.sets, nextSetNumber]),
    [["item-1", 2, 1], ["item-2", 3, 1]]);
  const set = { ...input, id: "set-1", setNumber: 1, recordedAt: "2026-11-28T18:00:00.000Z" };
  const after = sessionProgress({ ...session, performedSets: [set] });
  assert.deepEqual(after.entries.map(({ nextSetNumber, sets }) => [nextSetNumber, sets.length]), [[2, 1], [1, 0]]);
  assert.equal(after.currentIndex, 0);
  assert.equal(isTrainingSession({ ...session, currentItemId: "no-existe" }), false);
});

test("HU15: calcula la duración y las series registradas del resumen", () => {
  const session: CompletedTrainingSession = {
    id: "session-1",
    startedAt: "2026-11-28T17:00:00.000Z",
    status: "completed",
    completedAt: "2026-11-28T17:42:18.900Z",
    routine: { id: "r-1", name: "Fuerza", version: 1,
      items: [{ id: "item-1", exerciseId: "sentadilla", sets: 3, repetitions: 10, exerciseName: "Sentadilla" }] },
    performedSets: [
      { ...input, id: "set-1", setNumber: 1, recordedAt: "2026-11-28T17:12:00.000Z" },
      { ...input, id: "set-2", setNumber: 2, recordedAt: "2026-11-28T17:24:00.000Z" },
    ],
  };

  assert.deepEqual(trainingSessionSummary(session), { durationSeconds: 2538, performedSetCount: 2 });
  assert.deepEqual(trainingSessionSummary({ ...session, startedAt: session.completedAt, performedSets: undefined }),
    { durationSeconds: 0, performedSetCount: 0 });
});

test("HU14: la corrección solo admite repeticiones, peso y RPE válidos", () => {
  const correction = { repetitions: 10, weightKg: 60, rpe: 8 };
  assert.equal(isPerformedSetCorrection(correction), true);
  assert.equal(isPerformedSetCorrection({ ...correction, weightKg: 0 }), true);
  for (const value of [{}, null, { ...correction, repetitions: 0 }, { ...correction, weightKg: -1 },
    { ...correction, rpe: 10.5 }, { ...correction, weightKg: 60.3 }, { ...correction, rpe: "8" }]) {
    assert.equal(isPerformedSetCorrection(value), false, JSON.stringify(value));
  }
});

test("HU14: una serie corregida conserva su fecha de corrección válida", () => {
  const set = { ...input, id: "set-1", setNumber: 1, recordedAt: "2026-11-28T18:00:00.000Z" };
  assert.equal(isPerformedSet({ ...set, correctedAt: "2026-11-28T18:05:00.000Z" }), true);
  assert.equal(isPerformedSet({ ...set, correctedAt: "nunca" }), false);
  assert.equal(isPerformedSet({ ...set, correctedAt: 5 }), false);
});
