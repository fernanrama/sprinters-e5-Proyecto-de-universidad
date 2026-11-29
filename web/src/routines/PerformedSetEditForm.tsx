import { useEffect, useId, useRef, useState } from "react";
import type { PerformedSet } from "../../../shared/performedSets";
import { SetFields } from "./SetFields";
import { formatSetNumber, SET_FIELDS, validateSetDraft, type SetDraft, type SetErrors } from "./setValidation";

// HU14 · SCRUM-57: formulario para corregir una serie ya registrada.
// Se abre con los valores guardados y valida con los mismos límites que el registro (HU03).
export function PerformedSetEditForm({ set, exerciseName, onCorrected, onCancel }: {
  set: PerformedSet;
  exerciseName: string;
  onCorrected: (set: PerformedSet) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<SetDraft>(() => ({
    repetitions: String(set.repetitions),
    weightKg: formatSetNumber(set.weightKg),
    rpe: formatSetNumber(set.rpe),
  }));
  const [errors, setErrors] = useState<SetErrors>({});
  const formRef = useRef<HTMLFormElement>(null);

  // Al abrir, el foco va al primer campo para corregir sin buscarlo.
  useEffect(() => {
    (formRef.current?.elements.namedItem("repetitions") as HTMLInputElement | null)?.focus();
  }, []);

  const submit = () => {
    const result = validateSetDraft(draft);
    if ("errors" in result) {
      setErrors(result.errors);
      const first = SET_FIELDS.find(field => result.errors[field]);
      requestAnimationFrame(() => (formRef.current?.elements.namedItem(first ?? "") as HTMLInputElement | null)?.focus());
      return;
    }
    setErrors({});
    // Sin cambios no hace falta enviar nada.
    if (SET_FIELDS.every(field => result.values[field] === set[field])) return onCancel();
    onCorrected({ ...set, ...result.values });
  };

  const label = `serie ${set.setNumber} de ${exerciseName}`;

  return <form className="performed-set-form performed-set-edit" noValidate autoComplete="off" ref={formRef}
    aria-labelledby={`${id}-title`}
    onSubmit={event => { event.preventDefault(); submit(); }}
    onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); onCancel(); } }}>
    <h4 id={`${id}-title`}>Corregir serie {set.setNumber}</h4>
    <SetFields idPrefix={id} labelSuffix={`de la ${label}`} draft={draft} errors={errors}
      onChange={(field, value) => {
        setDraft(current => ({ ...current, [field]: value }));
        setErrors(current => ({ ...current, [field]: undefined }));
      }} />
    <div className="performed-set-actions">
      <button type="submit" className="routine-primary">
        Guardar corrección<span className="sr-only"> de la {label}</span>
      </button>
      <button type="button" className="routine-secondary" onClick={onCancel}>
        Cancelar<span className="sr-only"> corrección de la {label}</span>
      </button>
    </div>
  </form>;
}
