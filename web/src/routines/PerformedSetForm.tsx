import { useId, useRef, useState } from "react";
import type { PerformedSet, PerformedSetField } from "../../../shared/performedSets";
import type { TrainingSession } from "../../../shared/trainingSessions";
import { recordPerformedSet } from "./api";
import "./performed-sets.css";
import { formatSetNumber, SET_FIELDS, SET_HINTS, validateSetDraft, type SetDraft, type SetErrors } from "./setValidation";

type SessionItem = TrainingSession["routine"]["items"][number];

const LABELS: Record<PerformedSetField, string> = { repetitions: "Repeticiones", weightKg: "Peso (kg)", rpe: "RPE" };
const INPUT_MODES: Record<PerformedSetField, "numeric" | "decimal"> = { repetitions: "numeric", weightKg: "decimal", rpe: "decimal" };

// HU03 · SCRUM-124: formulario para registrar la serie que se acaba de hacer, bajo cada ejercicio.
export function PerformedSetForm({ item, sets, onSaved }: {
  item: SessionItem;
  sets: PerformedSet[];
  onSaved: (set: PerformedSet) => void;
}) {
  const id = useId();
  const last = sets.at(-1);
  // Se proponen las repeticiones previstas y el peso/RPE de la serie anterior para registrar más rápido.
  const [draft, setDraft] = useState<SetDraft>(() => ({
    repetitions: String(item.repetitions),
    weightKg: last ? formatSetNumber(last.weightKg) : "",
    rpe: last ? formatSetNumber(last.rpe) : "",
  }));
  const [errors, setErrors] = useState<SetErrors>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const savingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const submit = async () => {
    if (savingRef.current) return;
    const result = validateSetDraft(draft);
    if ("errors" in result) {
      setErrors(result.errors);
      // Se lleva el foco al primer campo incorrecto para corregirlo sin buscarlo.
      const first = SET_FIELDS.find(field => result.errors[field]);
      requestAnimationFrame(() => (formRef.current?.elements.namedItem(first ?? "") as HTMLInputElement | null)?.focus());
      return;
    }
    setErrors({});
    setFailure(null);
    savingRef.current = true;
    setSaving(true);
    setNotice("Guardando serie…");
    try {
      const saved = await recordPerformedSet({ itemId: item.id, ...result.values });
      onSaved(saved);
      setNotice(`Serie ${saved.setNumber} de ${item.exerciseName} guardada: ${saved.repetitions} repeticiones, ` +
        `${saved.weightKg ? `${formatSetNumber(saved.weightKg)} kg` : "peso corporal"}, RPE ${formatSetNumber(saved.rpe)}.`);
    } catch (reason) {
      setNotice("");
      setFailure(`${reason instanceof Error ? reason.message : "No se pudo guardar la serie."} La serie no se ha guardado.`);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return <form className="performed-set-form" noValidate autoComplete="off" aria-labelledby={`${id}-title`}
    ref={formRef} aria-busy={saving || undefined} onSubmit={event => { event.preventDefault(); void submit(); }}>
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
    {/* aria-disabled en lugar de disabled: así el botón no pierde el foco mientras se guarda. */}
    <button type="submit" className="routine-primary" aria-disabled={saving || undefined}>
      {saving ? "Guardando…" : "Guardar serie"}<span className="sr-only"> de {item.exerciseName}</span>
    </button>
    {failure && <p role="alert" className="routine-feedback routine-feedback--error performed-set-failure">{failure}</p>}
    <p role="status" aria-live="polite" aria-atomic="true" className="performed-set-status">{notice}</p>
  </form>;
}
