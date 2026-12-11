import { useId, useRef, useState, type ReactNode } from "react";
import type { PerformedSet } from "../../../shared/performedSets";
import type { TrainingSession } from "../../../shared/trainingSessions";
import { ApiError, isConnectionFailure, loadActiveSession, recordPerformedSet, SET_SAVE_TIMEOUT_MS } from "./api";
import "./performed-sets.css";
import { SetFields } from "./SetFields";
import { formatRecordedEffort, formatSetNumber, SET_FIELDS, switchEffortScale, validateSetDraft, type EffortScale, type SetDraft, type SetErrors, type SetValues } from "./setValidation";

type SessionItem = TrainingSession["routine"]["items"][number];

// HU03 · SCRUM-126: distingue un fallo de conexión de un error devuelto por el servidor.
function describeFailure(reason: unknown, uncertain: boolean): string {
  if (isConnectionFailure(reason)) {
    // Sin respuesta no se sabe si el servidor llegó a guardarla: no se afirma que no se guardó.
    return "No se puede conectar con el servidor y no se ha podido confirmar el guardado; tus datos siguen en el formulario. " +
      "Comprueba la conexión y pulsa «Reintentar»: antes de reenviarla se comprobará si ya se guardó.";
  }
  const message = reason instanceof Error ? reason.message : "No se pudo guardar la serie.";
  if (uncertain) return `${message} No se ha podido confirmar el guardado. Reintenta con los mismos datos.`;
  return reason instanceof ApiError && reason.status === 404
    ? `${message} Recupera el progreso para ver el estado actual.`
    : `${message} La serie no se ha guardado.`;
}

// HU03 · SCRUM-124: formulario para registrar la serie que se acaba de hacer, bajo cada ejercicio.
export function PerformedSetForm({ item, sets, sessionId, setNumber, onSaved, onCancel, onSaveUnresolved,
  navigationPending, skipButtons, effortScale, onEffortScaleChange }: {
  item: SessionItem;
  sets: PerformedSet[];
  sessionId: string;
  setNumber: number;
  onSaved: (set: PerformedSet, notice: string, recovered?: TrainingSession) => void;
  onCancel?: () => void;
  onSaveUnresolved: (unresolved: boolean) => void;
  navigationPending: boolean;
  skipButtons?: (locked: boolean) => ReactNode;
  effortScale: EffortScale;
  onEffortScaleChange: (scale: EffortScale) => void;
}) {
  const id = useId();
  const last = sets.at(-1);
  const effortRequired = item.parameters?.rir !== undefined;
  const lastEffort = last?.rpe === undefined ? "" : formatSetNumber(last.rpe);
  // Se proponen las repeticiones previstas y el peso de la serie anterior o el peso objetivo de la rutina.
  const [draft, setDraft] = useState<SetDraft>(() => ({
    repetitions: String(item.repetitions),
    weightKg: last
      ? formatSetNumber(last.weightKg)
      : item.parameters?.targetWeightKg !== undefined
        ? formatSetNumber(item.parameters.targetWeightKg)
        : "",
    rpe: effortScale === "RIR" ? switchEffortScale(lastEffort, "RPE") : lastEffort,
  }));
  const [errors, setErrors] = useState<SetErrors>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const savingRef = useRef(false);
  const pending = useRef<{ id: string; values: SetValues } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);

  const submit = async () => {
    if (savingRef.current || conflict || navigationPending) return;
    const result = validateSetDraft(draft, effortScale, effortRequired);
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
    onSaveUnresolved(true);
    setSaving(true);
    const retry = pending.current !== null;
    const operation = pending.current ?? {
      id: Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, "0")).join(""),
      values: result.values,
    };
    try {
      if (retry) {
        const session = await loadActiveSession(AbortSignal.timeout(SET_SAVE_TIMEOUT_MS));
        if (session?.id !== sessionId) throw new ApiError(409, "La sesión en curso ha cambiado.");
        const existing = session.performedSets?.find(set =>
          set.id === operation.id && set.itemId === item.id && set.setNumber === setNumber);
        if (existing) {
          const effort = existing.rpe === undefined ? "" : `: ${formatRecordedEffort(existing.rpe)}`;
          pending.current = null;
          onSaved(existing, `La serie ${setNumber} de ${item.exerciseName} ya se había guardado${effort}.`, session);
          return;
        }
      }
      const saved = await recordPerformedSet({
        itemId: item.id, sessionId, setNumber, submissionId: operation.id, ...operation.values,
      }, AbortSignal.timeout(SET_SAVE_TIMEOUT_MS));
      pending.current = null;
      onSaved(saved, `Serie ${saved.setNumber} de ${item.exerciseName} guardada: ${saved.repetitions} repeticiones, ` +
        `${saved.weightKg ? `${formatSetNumber(saved.weightKg)} kg` : "peso corporal"}` +
        `${saved.rpe === undefined ? "" : `, ${formatRecordedEffort(saved.rpe)}`}.`);
    } catch (reason) {
      const changed = reason instanceof ApiError && (reason.status === 409 || reason.status === 404);
      const uncertain = !changed && (retry || isConnectionFailure(reason) ||
        (reason instanceof ApiError && (reason.status < 300 || reason.status >= 500)));
      pending.current = uncertain ? operation : null;
      setConflict(changed);
      setFailure(describeFailure(reason, uncertain));
    } finally {
      savingRef.current = false;
      onSaveUnresolved(pending.current !== null);
      setSaving(false);
    }
  };

  const locked = saving || pending.current !== null || conflict;

  return <form className="performed-set-form" noValidate autoComplete="off" aria-labelledby={`${id}-title`}
    ref={formRef} aria-busy={saving || undefined} onSubmit={event => { event.preventDefault(); void submit(); }}>
    <h4 id={`${id}-title`}>Registrar serie {setNumber}</h4>
    <SetFields idPrefix={id} labelSuffix={`de ${item.exerciseName}`} draft={draft} errors={errors} effortScale={effortScale} effortRequired={effortRequired}
      plannedRir={setNumber <= item.sets ? item.parameters?.rir : undefined}
      readOnly={locked || navigationPending}
      onEffortScaleChange={scale => {
        setDraft(current => ({ ...current, rpe: switchEffortScale(current.rpe, effortScale) }));
        setErrors(current => ({ ...current, rpe: undefined }));
        onEffortScaleChange(scale);
      }}
      onChange={(field, value) => {
        setDraft(current => ({ ...current, [field]: value }));
        setErrors(current => ({ ...current, [field]: undefined }));
      }} />
    {/* aria-disabled en lugar de disabled: así el botón no pierde el foco mientras se guarda. */}
    <div className="routine-session-actions">
      <button ref={submitRef} type="submit" className="routine-primary"
        aria-disabled={saving || conflict || navigationPending || undefined}>
        {saving ? "Guardando…" : "Guardar serie"}<span className="sr-only"> de {item.exerciseName}</span>
      </button>
      {onCancel && <button type="button" className="routine-secondary" disabled={locked || navigationPending}
        onClick={onCancel}>Cancelar serie extra</button>}
      {skipButtons?.(locked)}
    </div>
    {failure && <div className="routine-feedback routine-feedback--error performed-set-failure">
      <p role="alert">{failure}</p>
      {conflict ? <button type="button" className="routine-secondary" onClick={() => window.location.reload()}>
        Recuperar progreso
      </button> : <button type="button" className="routine-secondary" onClick={() => { submitRef.current?.focus(); void submit(); }}>
        Reintentar<span className="sr-only"> guardar serie de {item.exerciseName}</span>
      </button>}
    </div>}
    {saving && <p role="status">Guardando serie…</p>}
  </form>;
}
