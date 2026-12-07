import assert from "node:assert/strict";
import { test } from "node:test";
import { isSessionWorkload, type SessionWorkload } from "../../shared/sessionWorkloads.js";

test("HU19: el contrato admite cargas con y sin series y rechaza datos inválidos", () => {
  const workload: SessionWorkload = {
    sessionId: "session-1",
    completedAt: "2026-12-05T11:00:00.000Z",
    totalVolumeKgReps: 437.5,
    performedSets: [{
      id: "set-1",
      itemId: "squat",
      setNumber: 1,
      weightKg: 62.5,
      repetitions: 7,
      recordedAt: "2026-12-05T10:52:00.000Z",
    }],
  };

  assert.ok(isSessionWorkload(workload));
  assert.ok(isSessionWorkload({ ...workload, totalVolumeKgReps: 0, performedSets: [] }));

  const invalidCases = [
    null,
    [],
    { ...workload, sessionId: " " },
    { ...workload, completedAt: "fecha inválida" },
    { ...workload, totalVolumeKgReps: -1 },
    { ...workload, totalVolumeKgReps: Number.POSITIVE_INFINITY },
    { ...workload, totalVolumeKgReps: "437.5" },
    { ...workload, performedSets: undefined },
    { ...workload, performedSets: [{ ...workload.performedSets[0], weightKg: -1 }] },
    { ...workload, performedSets: [{ ...workload.performedSets[0], repetitions: 2.5 }] },
  ];
  for (const invalid of invalidCases) assert.equal(isSessionWorkload(invalid), false);
});
