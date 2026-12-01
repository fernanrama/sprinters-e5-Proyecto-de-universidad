// HU03 · SCRUM-124: validación en la interfaz de una serie realizada.
// Reutiliza los límites compartidos con la API para no duplicar reglas.
import { isValidSetValue, PERFORMED_SET_LIMITS, type PerformedSetField, type PerformedSetInput } from "../../../shared/performedSets";

export type SetValues = Pick<PerformedSetInput, PerformedSetField>;
export type SetDraft = Record<PerformedSetField, string>;
export type SetErrors = Partial<Record<PerformedSetField, string>>;
export type EffortScale = "RPE" | "RIR";

/** Orden de los campos en el formulario; se usa también para enfocar el primer error. */
export const SET_FIELDS: readonly PerformedSetField[] = ["repetitions", "weightKg", "rpe"];

/** Formatea un número con coma decimal (62,5) como se escribe en español. */
export function formatSetNumber(value: number): string {
  return value.toLocaleString("es-ES", { maximumFractionDigits: 1 });
}

const { repetitions, weightKg, rpe } = PERFORMED_SET_LIMITS;
const maxRir = rpe.max - rpe.min;
export const RIR_HINT = `0–${maxRir} repeticiones en reserva · Se guarda como RPE aproximado (10 − RIR).`;
const RIR_MESSAGES = {
  empty: "Indica cuántas repeticiones te quedaban en reserva.",
  number: "El RIR debe ser un número.",
  negative: "El RIR no puede ser negativo.",
  range: `El RIR debe estar entre 0 y ${maxRir} para convertirlo a RPE.`,
  step: `El RIR debe ir en pasos de ${formatSetNumber(rpe.step)}.`,
};

const MESSAGES: Record<PerformedSetField, Record<"empty" | "number" | "negative" | "range" | "step", string>> = {
  repetitions: {
    empty: "Indica cuántas repeticiones has hecho.",
    number: "Las repeticiones deben ser un número.",
    negative: "Las repeticiones no pueden ser negativas.",
    range: `Las repeticiones deben estar entre ${repetitions.min} y ${repetitions.max}.`,
    step: "Las repeticiones deben ser un número entero.",
  },
  weightKg: {
    empty: "Indica el peso. Escribe 0 si usas tu peso corporal.",
    number: "El peso debe ser un número.",
    negative: "El peso no puede ser negativo.",
    range: `El peso debe estar entre ${weightKg.min} y ${weightKg.max} kg.`,
    step: `El peso debe ir en pasos de ${formatSetNumber(weightKg.step)} kg.`,
  },
  rpe: {
    empty: "Indica el RPE (esfuerzo percibido).",
    number: "El RPE debe ser un número.",
    negative: "El RPE no puede ser negativo.",
    range: `El RPE debe estar entre ${rpe.min} y ${rpe.max}.`,
    step: `El RPE debe ir en pasos de ${formatSetNumber(rpe.step)}.`,
  },
};

/** Pista visible bajo cada etiqueta con el rango admitido. */
export const SET_HINTS: Record<PerformedSetField, string> = {
  repetitions: `${repetitions.min}–${repetitions.max}`,
  weightKg: `${weightKg.min}–${weightKg.max} kg · 0 = peso corporal`,
  rpe: `${rpe.min}–${rpe.max}`,
};

/** Convierte el texto de un campo en número o devuelve el mensaje de error que corresponde. */
function parseSetField(field: PerformedSetField, raw: string, effortScale: EffortScale): { value: number } | { error: string } {
  const text = raw.trim().replace(",", ".");
  const isRir = field === "rpe" && effortScale === "RIR";
  const messages = isRir ? RIR_MESSAGES : MESSAGES[field];
  if (!text) return { error: messages.empty };
  if (!/^[-+]?\d+(\.\d+)?$/.test(text)) return { error: messages.number };
  const value = Number(text);
  if (value < 0) return { error: messages.negative };
  const { min, max } = isRir ? { min: 0, max: maxRir } : PERFORMED_SET_LIMITS[field];
  if (value < min || value > max) return { error: messages.range };
  const normalized = isRir ? rpe.max - value : value;
  if (!isValidSetValue(field, normalized)) return { error: messages.step };
  return { value: normalized };
}

export function switchEffortScale(raw: string, from: EffortScale): string {
  const effort = parseSetField("rpe", raw, from);
  if ("error" in effort) return "";
  return formatSetNumber(from === "RIR" ? effort.value : rpe.max - effort.value);
}

/** Valida los tres campos a la vez para mostrar todos los errores de una sola pasada. */
export function validateSetDraft(draft: SetDraft, effortScale: EffortScale, effortRequired: boolean): { values: SetValues } | { errors: SetErrors } {
  const errors: SetErrors = {};
  const values: Partial<SetValues> = {};
  for (const field of SET_FIELDS) {
    if (field === "rpe" && !effortRequired && !draft.rpe.trim()) continue;
    const result = parseSetField(field, draft[field], effortScale);
    if ("error" in result) errors[field] = result.error;
    else values[field] = result.value;
  }
  return Object.keys(errors).length ? { errors } : { values: values as SetValues };
}

export function formatRecordedEffort(recordedRpe: number): string {
  return `RPE ${formatSetNumber(recordedRpe)} (≈ RIR ${formatSetNumber(rpe.max - recordedRpe)})`;
}

export function formatPlannedEffort(plannedRir: number): string {
  const label = `RIR ${formatSetNumber(plannedRir)}`;
  const equivalent = rpe.max - plannedRir;
  return equivalent >= rpe.min ? `${label} (≈ RPE ${formatSetNumber(equivalent)})` : label;
}
