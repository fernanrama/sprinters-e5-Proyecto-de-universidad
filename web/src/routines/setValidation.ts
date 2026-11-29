// HU03 · SCRUM-124: validación en la interfaz de una serie realizada.
// Reutiliza los límites compartidos con la API para no duplicar reglas.
import { isValidSetValue, PERFORMED_SET_LIMITS, type PerformedSetField, type PerformedSetInput } from "../../../shared/performedSets";

export type SetValues = Pick<PerformedSetInput, PerformedSetField>;
export type SetDraft = Record<PerformedSetField, string>;
export type SetErrors = Partial<Record<PerformedSetField, string>>;

/** Orden de los campos en el formulario; se usa también para enfocar el primer error. */
export const SET_FIELDS: readonly PerformedSetField[] = ["repetitions", "weightKg", "rpe"];

/** Formatea un número con coma decimal (62,5) como se escribe en español. */
export function formatSetNumber(value: number): string {
  return value.toLocaleString("es-ES", { maximumFractionDigits: 1 });
}

const { repetitions, weightKg, rpe } = PERFORMED_SET_LIMITS;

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
export function parseSetField(field: PerformedSetField, raw: string): { value: number } | { error: string } {
  const text = raw.trim().replace(",", ".");
  const messages = MESSAGES[field];
  if (!text) return { error: messages.empty };
  if (!/^[-+]?\d+(\.\d+)?$/.test(text)) return { error: messages.number };
  const value = Number(text);
  if (value < 0) return { error: messages.negative };
  const { min, max } = PERFORMED_SET_LIMITS[field];
  if (value < min || value > max) return { error: messages.range };
  if (!isValidSetValue(field, value)) return { error: messages.step };
  return { value };
}

/** Valida los tres campos a la vez para mostrar todos los errores de una sola pasada. */
export function validateSetDraft(draft: SetDraft): { values: SetValues } | { errors: SetErrors } {
  const errors: SetErrors = {};
  const values: Partial<SetValues> = {};
  for (const field of SET_FIELDS) {
    const result = parseSetField(field, draft[field]);
    if ("error" in result) errors[field] = result.error;
    else values[field] = result.value;
  }
  return Object.keys(errors).length ? { errors } : { values: values as SetValues };
}

/** RPE aproximado que corresponde al RIR planificado (RPE ≈ 10 − RIR). */
export function plannedRpe(rir: number | undefined): number | undefined {
  if (rir === undefined) return undefined;
  return Math.min(rpe.max, Math.max(rpe.min, rpe.max - rir));
}
