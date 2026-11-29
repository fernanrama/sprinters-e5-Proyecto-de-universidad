import type { PerformedSetField } from "../../../shared/performedSets";
import { SET_FIELDS, SET_HINTS, type SetDraft, type SetErrors } from "./setValidation";

const LABELS: Record<PerformedSetField, string> = { repetitions: "Repeticiones", weightKg: "Peso (kg)", rpe: "RPE" };
const INPUT_MODES: Record<PerformedSetField, "numeric" | "decimal"> = { repetitions: "numeric", weightKg: "decimal", rpe: "decimal" };

// HU03 · SCRUM-124 y HU14 · SCRUM-57: campos de repeticiones, peso y RPE con pista y error por campo.
// Se comparten entre el formulario de registro y el de corrección para que se comporten igual.
export function SetFields({ idPrefix, labelSuffix, draft, errors, onChange }: {
  idPrefix: string;
  /** Texto oculto que completa la etiqueta para lectores de pantalla, p. ej. «de Sentadilla». */
  labelSuffix: string;
  draft: SetDraft;
  errors: SetErrors;
  onChange: (field: PerformedSetField, value: string) => void;
}) {
  return <div className="performed-set-fields">
    {SET_FIELDS.map(field => <div className="performed-set-field" key={field}>
      <label htmlFor={`${idPrefix}-${field}`}>{LABELS[field]}<span className="sr-only"> {labelSuffix}</span></label>
      <input id={`${idPrefix}-${field}`} name={field} type="text" inputMode={INPUT_MODES[field]} value={draft[field]}
        aria-invalid={errors[field] ? true : undefined}
        aria-describedby={errors[field] ? `${idPrefix}-${field}-error ${idPrefix}-${field}-hint` : `${idPrefix}-${field}-hint`}
        onChange={event => onChange(field, event.target.value)} />
      <p id={`${idPrefix}-${field}-hint`} className="performed-set-hint">{SET_HINTS[field]}</p>
      {errors[field] && <p id={`${idPrefix}-${field}-error`} className="performed-set-error">{errors[field]}</p>}
    </div>)}
  </div>;
}
