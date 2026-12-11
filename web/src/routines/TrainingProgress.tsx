import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import type { PerformedSet } from "../../../shared/performedSets";
import { sessionProgress, type CompletedTrainingSession, type SkipAction, type TrainingSession } from "../../../shared/trainingSessions";
import { ApiError, completeTrainingSession, updateTrainingProgress } from "./api";
import { PerformedSetForm } from "./PerformedSetForm";
import { PerformedSetsTable } from "./PerformedSetsTable";
import { RestTimer } from "./RestTimer";
import { RoutineDialog } from "./RoutineDialog";
import { formatMarkWeight } from "./previousMark";
import type { EffortScale } from "./setValidation";

function reconcileSnapshot(current: TrainingSession, incoming: TrainingSession): TrainingSession {
  const localSets = new Map(current.performedSets?.map(set => [set.id, set]));
  return {
    ...incoming,
    // A correction can be confirmed while a previously read session snapshot is in flight.
    performedSets: incoming.performedSets?.map(set => {
      const local = localSets.get(set.id);
      return local?.correctedAt && (!set.correctedAt || Date.parse(local.correctedAt) >= Date.parse(set.correctedAt))
        ? local : set;
    }),
  };
}

export function TrainingProgress({ initialSession, onFinished }: {
  initialSession: TrainingSession;
  onFinished: (session: CompletedTrainingSession) => void;
}) {
  const [session, setSession] = useState(initialSession);
  const [extraItemId, setExtraItemId] = useState<string | null>(null);
  const [effortScale, setEffortScale] = useState<EffortScale>("RPE");
  const [rest, setRest] = useState<{ set: PerformedSet; blocking: boolean } | null>(null);
  const [manualRest, setManualRest] = useState(false);
  const [notice, setNotice] = useState("");
  const [advancing, setAdvancing] = useState(false);
  const [saveUnresolved, setSaveUnresolved] = useState(false);
  const saveUnresolvedRef = useRef(false);
  const [confirmingFinish, setConfirmingFinish] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [advanceError, setAdvanceError] = useState<{ message: string; conflict: boolean; action?: SkipAction } | null>(null);
  const advanceInFlight = useRef(false);
  const currentHeading = useRef<HTMLHeadingElement>(null);
  const focusRequested = useRef(false);
  const progressLabel = useId();
  const finishRef = useRef<HTMLButtonElement>(null);
  const { entries, currentIndex } = sessionProgress(session);
  const { item: currentItem, nextSetNumber } = entries[currentIndex];
  const planned = nextSetNumber <= currentItem.sets;
  const lastExercise = currentIndex === entries.length - 1;
  const currentRest = rest?.set.itemId === currentItem.id ? rest : null;
  const resting = currentRest?.blocking === true;
  const extraRequested = extraItemId === currentItem.id;
  const currentSeriesLabel = planned ? `Serie ${nextSetNumber} de ${currentItem.sets}`
    : extraRequested ? `Serie extra ${nextSetNumber}` : null;

  // Move focus with the committed transition, before the next keyboard action.
  useLayoutEffect(() => {
    if (focusRequested.current) {
      focusRequested.current = false;
      currentHeading.current?.focus();
    }
  }, [currentIndex, nextSetNumber, resting, extraRequested, manualRest]);

  const finishRest = useCallback(() => {
    if (document.activeElement?.closest(".rest-timer")) focusRequested.current = true;
    setManualRest(false);
    setRest(current => current?.blocking ? { ...current, blocking: false } : current);
  }, []);

  function recordSaved(set: PerformedSet, message: string, recovered?: TrainingSession) {
    setSession(current => recovered ? reconcileSnapshot(current, recovered) : {
      ...current,
      currentItemId: set.itemId,
      performedSets: [...(current.performedSets ?? []), set],
    });
    setNotice(message);
    setExtraItemId(null);
    setManualRest(false);
    focusRequested.current = true;
    if (recovered) {
      const { entries, currentIndex } = sessionProgress(recovered);
      const entry = entries[currentIndex];
      if (entry.item.id !== set.itemId || entry.nextSetNumber !== set.setNumber + 1) {
        setRest(null);
        return;
      }
    }
    setRest({ set, blocking: (currentItem.parameters?.restSeconds ?? 0) > 0 });
  }

  function trackSave(unresolved: boolean) {
    saveUnresolvedRef.current = unresolved;
    setSaveUnresolved(unresolved);
  }

  function canFinish() {
    return !saveUnresolvedRef.current && !advanceInFlight.current && !advanceError && !finishing;
  }

  async function advance(action?: SkipAction) {
    if (advanceInFlight.current || advanceError?.conflict || (advanceError && advanceError.action !== action)) return;
    advanceInFlight.current = true;
    setAdvancing(true);
    setAdvanceError(null);
    try {
      const updated = await updateTrainingProgress({
        sessionId: session.id, itemId: currentItem.id, setNumber: action ? nextSetNumber : nextSetNumber - 1, action,
      });
      setRest(null);
      setManualRest(false);
      setExtraItemId(null);
      if (action) setNotice(action === "skip-set"
        ? `Serie ${nextSetNumber} de ${currentItem.exerciseName} omitida.`
        : `Ejercicio ${currentItem.exerciseName} omitido.`);
      focusRequested.current = true;
      setSession(current => reconcileSnapshot(current, updated));
    } catch (reason) {
      const conflict = reason instanceof ApiError && (reason.status === 409 || reason.status === 404);
      setAdvanceError({
        message: conflict
          ? reason.message : "No se pudo confirmar el avance. Vuelve a pulsar la misma acción.",
        conflict,
        action,
      });
    } finally {
      advanceInFlight.current = false;
      setAdvancing(false);
    }
  }

  async function finishSession() {
    if (!canFinish()) return;
    setFinishing(true);
    setFinishError(null);
    try {
      onFinished(await completeTrainingSession(session.id));
      setConfirmingFinish(false);
    } catch (reason) {
      setFinishError(reason instanceof Error
        ? reason.message : "No se pudo confirmar el cierre. Comprueba la conexión y vuelve a intentarlo.");
    } finally {
      setFinishing(false);
    }
  }

  function skipButtons(locked: boolean) {
    return (["skip-set", "skip-exercise"] as const).map(action => {
      const disabled = locked || advancing || advanceError?.conflict || Boolean(advanceError && advanceError.action !== action);
      return <button key={action} type="button" className="routine-secondary" aria-disabled={disabled || undefined}
        onClick={() => { if (!disabled) void advance(action); }}>
        {action === "skip-set" ? "Saltar serie" : "Saltar ejercicio"}
      </button>;
    });
  }

  function replacePerformedSet(corrected: PerformedSet) {
    setSession(current => ({
      ...current,
      performedSets: (current.performedSets ?? []).map(set => set.id === corrected.id ? corrected : set),
    }));
  }

  return <section aria-labelledby="training-routine">
    <h2 id="training-routine">{session.routine.name}</h2>
    <p role="status" className="performed-set-status">{notice}</p>
    <ol className="training-exercises">
      {entries.map(({ item, sets, skipped, skippedCount, nextSetNumber }, index) => {
        const isCurrent = currentIndex === index;
        const extraCount = sets.filter(set => set.setNumber > item.sets).length;
        const plannedDone = sets.length - extraCount;
        const pending = Math.max(0, item.sets - plannedDone - skippedCount - Number(isCurrent && planned && !resting));
        const showTimer = isCurrent && sets.length > 0 && (planned || resting || extraRequested);
        return <li className="routine-saved-row" key={item.id} aria-current={isCurrent ? "step" : undefined}>
          <div>
            <h3 ref={isCurrent ? currentHeading : undefined} tabIndex={isCurrent ? -1 : undefined}
              aria-describedby={isCurrent ? progressLabel : undefined}>
              {item.exerciseName}
            </h3>
            {isCurrent && <p id={progressLabel}><strong>
              {resting ? "Descanso" : currentSeriesLabel ? `Actual · ${currentSeriesLabel}` : "Fin de las series previstas"}
            </strong>{resting && currentSeriesLabel && <> · Siguiente: {currentSeriesLabel}</>}</p>}
            <p>{item.sets} series · {item.repetitions} repeticiones</p>
            <p>{sets.length} {sets.length === 1 ? "realizada" : "realizadas"}
              {extraCount > 0 && ` (${extraCount} ${extraCount === 1 ? "extra" : "extras"})`}
              {skippedCount > 0 && <> · {skippedCount} {skippedCount === 1 ? "omitida" : "omitidas"}</>}
              {" · "}{pending} {pending === 1 ? "pendiente" : "pendientes"}</p>
            {index >= currentIndex && item.parameters?.restSeconds !== undefined && <p>Descanso: {item.parameters.restSeconds} s</p>}
            {item.parameters?.rir !== undefined && <p>RIR previsto: {item.parameters.rir}</p>}
            {item.parameters?.targetWeightKg !== undefined && <p>Peso objetivo: {formatMarkWeight(item.parameters.targetWeightKg)}</p>}
            <PerformedSetsTable item={item} sets={sets} skipped={skipped} onCorrected={replacePerformedSet} />
            {isCurrent && !resting && (planned || extraRequested) &&
              <PerformedSetForm key={nextSetNumber} item={item} sets={sets} sessionId={session.id}
                setNumber={nextSetNumber} onSaved={recordSaved} onSaveUnresolved={trackSave}
                navigationPending={advancing || Boolean(advanceError)} skipButtons={planned && !manualRest ? skipButtons : undefined}
                effortScale={effortScale} onEffortScaleChange={setEffortScale}
                onCancel={extraRequested ? () => {
                  focusRequested.current = true;
                  setManualRest(false);
                  setExtraItemId(null);
                } : undefined} />}
            {isCurrent && !resting && !planned && !extraRequested &&
              <div className="routine-session-actions">
                {lastExercise && <p>Has llegado al último ejercicio. La sesión sigue en curso.</p>}
                {Number.isSafeInteger(nextSetNumber) && <button type="button" className="routine-secondary" disabled={advancing || Boolean(advanceError)}
                  onClick={() => { focusRequested.current = true; setExtraItemId(item.id); }}>
                  Añadir una serie más
                </button>}
                {!lastExercise && <button type="button" className="routine-primary"
                  aria-disabled={advancing || advanceError?.conflict || undefined}
                  onClick={() => { if (!advanceError?.conflict) void advance(); }}>
                  {advancing ? "Continuando…" : "Continuar al siguiente ejercicio"}
                </button>}
              </div>}
            {isCurrent && advanceError && <p role="alert">{advanceError.message}</p>}
            {isCurrent && advanceError?.conflict && <button type="button" className="routine-secondary"
              onClick={() => window.location.reload()}>Recuperar progreso</button>}
            {showTimer && <RestTimer key={currentRest?.set.id} exerciseName={item.exerciseName}
              configuredSeconds={item.parameters?.restSeconds} autoStart={resting}
              onRestStarted={() => setManualRest(true)} onRestEnded={finishRest} />}
          </div>
        </li>;
      })}
    </ol>
    <div className="routine-session-actions">
      <button ref={finishRef} type="button" className="routine-primary"
        aria-disabled={saveUnresolved || advancing || Boolean(advanceError) || finishing || undefined}
        aria-describedby={saveUnresolved || advancing || advanceError ? `${progressLabel}-finish-wait` : undefined}
        onClick={() => { if (canFinish()) { setFinishError(null); setConfirmingFinish(true); } }}>
        Finalizar Entrenamiento
      </button>
      {(saveUnresolved || advancing || advanceError) && <p id={`${progressLabel}-finish-wait`}>
        Resuelve el guardado o el avance pendiente antes de finalizar.
      </p>}
    </div>
    {confirmingFinish && <RoutineDialog title="¿Finalizar entrenamiento?"
      description="Al cerrar se guardarán la fecha y las series registradas. Después no podrás añadir ni corregir series en esta sesión."
      confirmLabel={finishing ? "Finalizando…" : "Sí, finalizar entrenamiento"}
      cancelLabel="Seguir entrenando" pending={finishing} error={finishError}
      fallbackFocusRef={finishRef} onClose={() => { if (!finishing) setConfirmingFinish(false); }}
      onConfirm={() => { void finishSession(); }} />}
  </section>;
}
