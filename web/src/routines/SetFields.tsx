import type { PerformedSetField } from "../../../shared/performedSets";
import { formatPlannedEffort, RIR_HINT, SET_FIELDS, SET_HINTS, type EffortScale, type SetDraft, type SetErrors } from "./setValidation";

const LABELS = { repetitions: "Repeticiones", weightKg: "Peso (kg)" };
const INPUT_MODES: Record<PerformedSetField, "numeric" | "decimal"> = { repetitions: "numeric", weightKg: "decimal", rpe: "decimal" };

// HU03 · SCRUM-124 y HU14 · SCRUM-57: campos de repeticiones, peso y RPE con pista y error por campo.
// Se comparten entre el formulario de registro y el de corrección para que se comporten igual.
export function SetFields({ idPrefix, labelSuffix, draft, errors, readOnly, onChange, effortScale, effortRequired, plannedRir, onEffortScaleChange }: {
  idPrefix: string;
  /** Texto oculto que completa la etiqueta para lectores de pantalla, p. ej. «de Sentadilla». */
  labelSuffix: string;
  draft: SetDraft;
  errors: SetErrors;
  readOnly?: boolean;
  onChange: (field: PerformedSetField, value: string) => void;
  effortScale: EffortScale;
  effortRequired: boolean;
  plannedRir?: number;
  onEffortScaleChange: (scale: EffortScale) => void;
}) {
  return <div className="performed-set-fields">
    {SET_FIELDS.map(field => <div className="performed-set-field" key={field}>
      <label htmlFor={`${idPrefix}-${field}`}>{field === "rpe" ? effortScale : LABELS[field]}<span className="sr-only"> {labelSuffix}</span></label>
      <input id={`${idPrefix}-${field}`} name={field} type="text" inputMode={INPUT_MODES[field]} value={draft[field]}
        readOnly={readOnly}
        aria-required={field !== "rpe" || effortRequired}
        aria-invalid={errors[field] ? true : undefined}
        aria-describedby={errors[field] ? `${idPrefix}-${field}-error ${idPrefix}-${field}-hint` : `${idPrefix}-${field}-hint`}
        onChange={event => onChange(field, event.target.value)} />
      <p id={`${idPrefix}-${field}-hint`} className="performed-set-hint">
        {field === "rpe" && !effortRequired && "Opcional · "}
        {field === "rpe" && effortScale === "RIR" ? RIR_HINT : SET_HINTS[field]}
        {field === "rpe" && plannedRir !== undefined && <><br />Previsto: {formatPlannedEffort(plannedRir)}</>}
      </p>
      {errors[field] && <p id={`${idPrefix}-${field}-error`} className="performed-set-error">{errors[field]}</p>}
      {field === "rpe" && <button type="button" className="routine-secondary performed-set-scale"
        disabled={readOnly} onClick={() => onEffortScaleChange(effortScale === "RPE" ? "RIR" : "RPE")}>
        Usar {effortScale === "RPE" ? "RIR" : "RPE"}
      </button>}
    </div>)}
  </div>;
}
