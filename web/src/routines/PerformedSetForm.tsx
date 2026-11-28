import { useId, useRef, useState } from "react";
import type { PerformedSet, PerformedSetField } from "../../../shared/performedSets";
import type { TrainingSession } from "../../../shared/trainingSessions";
import { formatSetNumber, SET_FIELDS, SET_HINTS, validateSetDraft, type SetDraft, type SetErrors } from "./setValidation";

type SessionItem = TrainingSession["routine"]["items"][number];

const LABELS: Record<PerformedSetField, string> = { repetitions: "Repeticiones", weightKg: "Peso (kg)", rpe: "RPE" };
const INPUT_MODES: Record<PerformedSetField, "numeric" | "decimal"> = { repetitions: "numeric", weightKg: "decimal", rpe: "decimal" };

// HU03 · SCRUM-124: formulario para registrar la serie que se acaba de hacer, bajo cada ejercicio.
export function PerformedSetForm({ item, sets }: { item: SessionItem; sets: PerformedSet[] }) {
  const id = useId();
  const last = sets.at(-1);
  // Se proponen las repeticiones previstas y el peso/RPE de la serie anterior para registrar más rápido.
  const [draft, setDraft] = useState<SetDraft>(() => ({
    repetitions: String(item.repetitions),
    weightKg: last ? formatSetNumber(last.weightKg) : "",
    rpe: last ? formatSetNumber(last.rpe) : "",
  }));
  const [errors, setErrors] = useState<SetErrors>({});
  const formRef = useRef<HTMLFormElement>(null);

  const submit = () => {
    const result = validateSetDraft(draft);
    if ("errors" in result) {
      setErrors(result.errors);
      // Se lleva el foco al primer campo incorrecto para corregirlo sin buscarlo.
      const first = SET_FIELDS.find(field => result.errors[field]);
      requestAnimationFrame(() => (formRef.current?.elements.namedItem(first ?? "") as HTMLInputElement | null)?.focus());
      return;
    }
    setErrors({});
  };

  return <form className="performed-set-form" noValidate autoComplete="off" aria-labelledby={`${id}-title`}
    ref={formRef} onSubmit={event => { event.preventDefault(); submit(); }}>
    <h4 id={`${id}-title`}>Registrar serie {sets.length + 1}</h4>
    <div className="performed-set-fields">
      {SET_FIELDS.map(field => <div className="performed-set-field" key={field}>
        <label htmlFor={`${id}-${field}`}>{LABELS[field]}<span className="sr-only"> de {item.exerciseName}</span></label>
        <input id={`${id}-${field}`} name={field} type="text" inputMode={INPUT_MODES[field]} value={draft[field]}
          aria-invalid={errors[field] ? true : undefined}
          aria-describedby={errors[field] ? `${id}-${field}-error ${id}-${field}-hint` : `${id}-${field}-hint`}
          onChange={event => {
            const value = event.target.value;
            setDraft(current => ({ ...current, [field]: value }));
            setErrors(current => ({ ...current, [field]: undefined }));
          }} />
        <p id={`${id}-${field}-hint`} className="performed-set-hint">{SET_HINTS[field]}</p>
        {errors[field] && <p id={`${id}-${field}-error`} className="performed-set-error">{errors[field]}</p>}
      </div>)}
    </div>
    <button type="submit" className="routine-primary">Guardar serie<span className="sr-only"> de {item.exerciseName}</span></button>
  </form>;
}
