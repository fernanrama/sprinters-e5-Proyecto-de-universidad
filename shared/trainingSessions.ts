import { isRoutine, type Routine, type RoutineItem } from "./routines.js";
import { isPerformedSet, type PerformedSet } from "./performedSets.js";

type SkippedRange = Pick<PerformedSet, "itemId" | "setNumber"> & { through?: number };

export type TrainingSession = {
  id: string;
  startedAt: string;
  status?: "in-progress" | "completed";
  completedAt?: string;
  routine: Omit<Routine, "items"> & { items: (RoutineItem & { exerciseName: string })[] };
  /** HU03: series realizadas. Opcional para seguir leyendo sesiones guardadas antes de HU03. */
  performedSets?: PerformedSet[];
  skippedSets?: SkippedRange[];
  currentItemId?: string;
};

export type CompletedTrainingSession = TrainingSession & { status: "completed"; completedAt: string };
export type TrainingSessionSummary = { durationSeconds: number; performedSetCount: number };

export type SessionPosition = { sessionId: string; itemId: string; setNumber: number };
export type SkipAction = "skip-set" | "skip-exercise";

export function isSessionPosition(value: unknown): value is SessionPosition {
  if (typeof value !== "object" || value === null) return false;
  const { sessionId, itemId, setNumber } = value as Record<string, unknown>;
  return typeof sessionId === "string" && !!sessionId.trim() &&
    typeof itemId === "string" && !!itemId.trim() &&
    Number.isSafeInteger(setNumber) && (setNumber as number) > 0;
}

export function sessionProgress(session: TrainingSession) {
  const setsByItem = new Map<string, PerformedSet[]>();
  for (const set of session.performedSets ?? []) {
    const sets = setsByItem.get(set.itemId);
    if (sets) sets.push(set);
    else setsByItem.set(set.itemId, [set]);
  }
  const entries = session.routine.items.map(item => {
    const sets = (setsByItem.get(item.id) ?? []).sort((a, b) => a.setNumber - b.setNumber);
    const skipped = (session.skippedSets ?? []).filter(range => range.itemId === item.id);
    const lastSkipped = skipped.at(-1);
    const skippedCount = skipped.reduce((count, range) => count + ((range.through ?? range.setNumber) - range.setNumber + 1), 0);
    return { item, sets, skipped, skippedCount,
      nextSetNumber: Math.max(sets.at(-1)?.setNumber ?? 0, lastSkipped?.through ?? lastSkipped?.setNumber ?? 0) + 1 };
  });
  // Las sesiones antiguas permitían registrar en cualquier ejercicio y no guardaban la posición.
  // Al recuperar una sesión antigua, la última serie no implica que la persona eligiera avanzar.
  const currentItemId = session.currentItemId ?? session.performedSets?.at(-1)?.itemId;
  const currentIndex = entries.findIndex(entry => entry.item.id === currentItemId);
  return { entries, currentIndex: Math.max(0, currentIndex) };
}

export function isTrainingSession(value: unknown): value is TrainingSession {
  if (typeof value !== "object" || value === null) return false;
  const { id, startedAt, status, completedAt, routine, performedSets, skippedSets, currentItemId } = value as Record<string, unknown>;
  return typeof id === "string" && id.length > 0 &&
    typeof startedAt === "string" && Number.isFinite(Date.parse(startedAt)) &&
    (status === undefined || status === "in-progress" || status === "completed") &&
    (status === "completed"
      ? typeof completedAt === "string" && Number.isFinite(Date.parse(completedAt))
      : completedAt === undefined) &&
    isRoutine(routine) && routine.items.length > 0 &&
    routine.items.every(item => "exerciseName" in item &&
      typeof item.exerciseName === "string" && item.exerciseName.trim().length > 0) &&
    (currentItemId === undefined || routine.items.some(item => item.id === currentItemId)) &&
    (skippedSets === undefined || validSkippedSets(skippedSets, routine.items)) &&
    (performedSets === undefined || validPerformedSets(performedSets, routine.items.map(item => item.id)));
}

export function isCompletedTrainingSession(value: unknown): value is CompletedTrainingSession {
  return isTrainingSession(value) && value.status === "completed";
}

export function trainingSessionSummary(session: CompletedTrainingSession): TrainingSessionSummary {
  return {
    durationSeconds: Math.max(0, Math.floor((Date.parse(session.completedAt) - Date.parse(session.startedAt)) / 1000)),
    performedSetCount: session.performedSets?.length ?? 0,
  };
}

function validSkippedSets(value: unknown, items: RoutineItem[]): boolean {
  const lastByItem = new Map<string, number>();
  const plannedByItem = new Map(items.map(item => [item.id, item.sets]));
  return Array.isArray(value) && value.every(range => {
    if (!range || typeof range !== "object") return false;
    const { itemId, setNumber, through } = range;
    const last = through === undefined ? setNumber : through;
    if (!Number.isSafeInteger(setNumber) || !Number.isSafeInteger(last) ||
      setNumber <= (lastByItem.get(itemId) ?? 0) || last < setNumber || last > (plannedByItem.get(itemId) ?? 0)) return false;
    lastByItem.set(itemId, last);
    return true;
  });
}

function validPerformedSets(value: unknown, itemIds: string[]): value is PerformedSet[] {
  return Array.isArray(value) && value.every(set => isPerformedSet(set) && itemIds.includes(set.itemId)) &&
    new Set(value.map(set => set.id)).size === value.length;
}
