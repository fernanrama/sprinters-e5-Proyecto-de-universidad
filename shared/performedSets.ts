// HU03 · SCRUM-56 — Serie realizada durante una sesión de entrenamiento.
// Guarda lo que la persona hizo realmente, aunque difiera de lo planificado en la rutina.

export type PerformedSet = {
  id: string;
  /** Identificador del ejercicio de la rutina copiada en la sesión (RoutineItem.id). */
  itemId: string;
  /** Número de la serie dentro del ejercicio, empezando en 1. Lo asigna el servidor. */
  setNumber: number;
  repetitions: number;
  weightKg: number;
  rpe?: number;
  recordedAt: string;
  /** HU14: fecha de la última corrección; solo existe si la serie se ha corregido. */
  correctedAt?: string;
};

/** Datos que envía el cliente para registrar una serie. */
export type PerformedSetInput = Pick<PerformedSet, "itemId" | "repetitions" | "weightKg" | "rpe">;

/**
 * Límites lógicos compartidos por la API y el formulario.
 * El peso admite 0 kg para ejercicios con el propio peso corporal.
 */
export const PERFORMED_SET_LIMITS = {
  repetitions: { min: 1, max: 100, step: 1 },
  weightKg: { min: 0, max: 500, step: 0.5 },
  rpe: { min: 1, max: 10, step: 0.5 },
} as const;

export type PerformedSetField = keyof typeof PERFORMED_SET_LIMITS;

/** Comprueba que un valor es numérico, está dentro de los límites y respeta el paso permitido. */
export function isValidSetValue(field: PerformedSetField, value: unknown): value is number {
  const { min, max, step } = PERFORMED_SET_LIMITS[field];
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) return false;
  const steps = (value - min) / step;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** HU14 · SCRUM-57: nuevos valores de una serie ya registrada. El ejercicio y el número no cambian. */
export type PerformedSetCorrection = Pick<PerformedSet, PerformedSetField>;

export function isPerformedSetCorrection(value: unknown): value is PerformedSetCorrection {
  return record(value) &&
    isValidSetValue("repetitions", value.repetitions) &&
    isValidSetValue("weightKg", value.weightKg) &&
    (value.rpe === undefined || isValidSetValue("rpe", value.rpe));
}

export function isPerformedSetInput(value: unknown): value is PerformedSetInput {
  if (!isPerformedSetCorrection(value)) return false;
  const { itemId } = value as Record<string, unknown>;
  return typeof itemId === "string" && !!itemId.trim();
}

export function isPerformedSet(value: unknown): value is PerformedSet {
  if (!isPerformedSetInput(value)) return false;
  const { id, setNumber, recordedAt, correctedAt } = value as Record<string, unknown>;
  return typeof id === "string" && !!id.trim() &&
    Number.isSafeInteger(setNumber) && (setNumber as number) >= 1 &&
    typeof recordedAt === "string" && Number.isFinite(Date.parse(recordedAt)) &&
    (correctedAt === undefined || (typeof correctedAt === "string" && Number.isFinite(Date.parse(correctedAt))));
}
