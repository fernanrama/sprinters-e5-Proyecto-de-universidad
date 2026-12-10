import { useEffect, useRef, useState } from "react";
import type { CompletedTrainingSession } from "../../../shared/trainingSessions";
import { loadCompletedTrainingSession } from "./api";

type State = { status: "loading" } | { status: "error" } | { status: "ready"; session: CompletedTrainingSession };

export function TrainingSessionDetail({ sessionId, returnToMarks, focusOnNavigation }: {
  sessionId: string; returnToMarks?: string; focusOnNavigation: boolean;
}) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    void loadCompletedTrainingSession(sessionId, controller.signal).then(session => {
      if (!controller.signal.aborted) setState({ status: "ready", session });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ status: "error" });
    });
    return () => controller.abort();
  }, [sessionId, attempt]);

  useEffect(() => { if (focusOnNavigation) heading.current?.focus(); }, [focusOnNavigation, sessionId]);

  return <main id="page-content" className="page-content routines-workspace" tabIndex={-1}>
    <header className="routine-page-heading routine-list-heading">
      <div>
        <h1 ref={heading} tabIndex={-1}>Detalle de la sesión</h1>
        {state.status === "ready" && <p>{state.session.routine.name} · <time dateTime={state.session.completedAt}>
          {new Date(state.session.completedAt).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" })}
        </time></p>}
      </div>
      <a className="routine-action-link routine-secondary" href={returnToMarks ?? "#/historial"} tabIndex={0}>{returnToMarks ? "Volver a comparar marcas" : "Volver al historial"}</a>
    </header>
    {state.status === "loading" && <p role="status">Cargando detalle de la sesión…</p>}
    {state.status === "error" && <div>
      <p role="alert">No hemos podido cargar el detalle de esta sesión.</p>
      <button type="button" className="routine-secondary" onClick={() => setAttempt(value => value + 1)}>Volver a intentar</button>
    </div>}
    {state.status === "ready" && <div className="training-session-detail">
      {state.session.routine.items.map((item, index) => {
        const sets = (state.session.performedSets ?? [])
          .filter(set => set.itemId === item.id)
          .sort((first, second) => first.setNumber - second.setNumber);
        return <section className="session-detail-exercise" key={item.id} aria-labelledby={`session-exercise-${index}`}>
          <h2 id={`session-exercise-${index}`}>{item.exerciseName}</h2>
          {sets.length > 0
            ? <ol>{sets.map(set => <li key={set.id}>
              Serie {set.setNumber}: {set.repetitions} repeticiones, {set.weightKg} kg
              {set.rpe !== undefined && ` · RPE ${set.rpe}`}
            </li>)}</ol>
            : <p>No se registraron series para este ejercicio.</p>}
        </section>;
      })}
    </div>}
  </main>;
}
