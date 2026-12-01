import { useEffect, useId, useRef, useState } from "react";
import type { PerformedSet } from "../../../shared/performedSets";
import { ApiError, correctPerformedSet, isConnectionFailure, SET_SAVE_TIMEOUT_MS } from "./api";
import { SetFields } from "./SetFields";
import { formatSetNumber, SET_FIELDS, switchEffortScale, validateSetDraft, type EffortScale, type SetDraft, type SetErrors } from "./setValidation";

function describeFailure(reason: unknown): string {
  // PUT es idempotente: reintentar no duplica aunque el servidor hubiera llegado a guardar.
  if (isConnectionFailure(reason)) {
    return "No se puede conectar con el servidor y no se ha podido confirmar la corrección; tus datos siguen en el formulario. " +
      "Comprueba la conexión y pulsa «Reintentar».";
  }
  const message = reason instanceof Error ? reason.message : "No se pudo guardar la corrección.";
  return reason instanceof ApiError && reason.status === 404
    ? `${message} Recarga la sesión para ver sus series actuales.`
    : `${message} La corrección no se ha guardado.`;
}

// HU14 · SCRUM-57: formulario para corregir una serie ya registrada.
// Se abre con los valores guardados y valida con los mismos límites que el registro (HU03).
export function PerformedSetEditForm({ set, exerciseName, effortRequired, plannedRir, onCorrected, onCancel }: {
  set: PerformedSet;
  exerciseName: string;
  effortRequired: boolean;
  plannedRir?: number;
  onCorrected: (set: PerformedSet) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<SetDraft>(() => ({
    repetitions: String(set.repetitions),
    weightKg: formatSetNumber(set.weightKg),
    rpe: set.rpe === undefined ? "" : formatSetNumber(set.rpe),
  }));
  const [errors, setErrors] = useState<SetErrors>({});
  const [effortScale, setEffortScale] = useState<EffortScale>("RPE");
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const savingRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  // Al abrir, el foco va al primer campo para corregir sin buscarlo.
  useEffect(() => {
    (formRef.current?.elements.namedItem("repetitions") as HTMLInputElement | null)?.focus();
  }, []);

  const submit = async () => {
    if (savingRef.current) return;
    const result = validateSetDraft(draft, effortScale, effortRequired);
    if ("errors" in result) {
      setErrors(result.errors);
      const first = SET_FIELDS.find(field => result.errors[field]);
      requestAnimationFrame(() => (formRef.current?.elements.namedItem(first ?? "") as HTMLInputElement | null)?.focus());
      return;
    }
    setErrors({});
    // Sin cambios no hace falta enviar nada.
    if (SET_FIELDS.every(field => result.values[field] === set[field])) return onCancel();
    setFailure(null);
    savingRef.current = true;
    setSaving(true);
    try {
      // Aunque se haya cancelado mientras tanto, se aplica lo que confirma el servidor para no mostrar datos antiguos.
      onCorrected(await correctPerformedSet(set.id, result.values, AbortSignal.timeout(SET_SAVE_TIMEOUT_MS)));
    } catch (reason) {
      setFailure(describeFailure(reason));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const label = `serie ${set.setNumber} de ${exerciseName}`;

  return <form className="performed-set-form performed-set-edit" noValidate autoComplete="off" ref={formRef}
    aria-labelledby={`${id}-title`} aria-busy={saving || undefined}
    onSubmit={event => { event.preventDefault(); void submit(); }}
    onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); onCancel(); } }}>
    <h4 id={`${id}-title`}>Corregir serie {set.setNumber}</h4>
    <SetFields idPrefix={id} labelSuffix={`de la ${label}`} draft={draft} errors={errors} effortScale={effortScale} effortRequired={effortRequired}
      plannedRir={plannedRir}
      readOnly={saving}
      onEffortScaleChange={scale => {
        setDraft(current => ({ ...current, rpe: switchEffortScale(current.rpe, effortScale) }));
        setErrors(current => ({ ...current, rpe: undefined }));
        setEffortScale(scale);
      }}
      onChange={(field, value) => {
        setDraft(current => ({ ...current, [field]: value }));
        setErrors(current => ({ ...current, [field]: undefined }));
      }} />
    <div className="performed-set-actions">
      <button ref={submitRef} type="submit" className="routine-primary" aria-disabled={saving || undefined}>
        {saving ? "Guardando…" : "Guardar corrección"}<span className="sr-only"> de la {label}</span>
      </button>
      <button type="button" className="routine-secondary" onClick={onCancel}>
        Cancelar<span className="sr-only"> corrección de la {label}</span>
      </button>
    </div>
    {failure && <div className="routine-feedback routine-feedback--error performed-set-failure">
      <p role="alert">{failure}</p>
      <button type="button" className="routine-secondary" onClick={() => { submitRef.current?.focus(); void submit(); }}>
        Reintentar<span className="sr-only"> corrección de la {label}</span>
      </button>
    </div>}
  </form>;
}
