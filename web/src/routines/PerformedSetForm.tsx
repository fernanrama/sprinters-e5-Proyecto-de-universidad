import { useId, useState } from "react";
import type { PerformedSet, PerformedSetField } from "../../../shared/performedSets";
import type { TrainingSession } from "../../../shared/trainingSessions";
import { formatSetNumber, SET_FIELDS, SET_HINTS, type SetDraft } from "./setValidation";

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

  return <form className="performed-set-form" noValidate autoComplete="off" aria-labelledby={`${id}-title`}
    onSubmit={event => event.preventDefault()}>
    <h4 id={`${id}-title`}>Registrar serie {sets.length + 1}</h4>
    <div className="performed-set-fields">
      {SET_FIELDS.map(field => <div className="performed-set-field" key={field}>
        <label htmlFor={`${id}-${field}`}>{LABELS[field]}<span className="sr-only"> de {item.exerciseName}</span></label>
        <input id={`${id}-${field}`} name={field} type="text" inputMode={INPUT_MODES[field]} value={draft[field]}
          aria-describedby={`${id}-${field}-hint`}
          onChange={event => setDraft(current => ({ ...current, [field]: event.target.value }))} />
        <p id={`${id}-${field}-hint`} className="performed-set-hint">{SET_HINTS[field]}</p>
      </div>)}
    </div>
    <button type="submit" className="routine-primary">Guardar serie<span className="sr-only"> de {item.exerciseName}</span></button>
  </form>;
}
