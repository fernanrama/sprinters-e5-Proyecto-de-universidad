import { useEffect, useRef, useState } from "react";
import type { PerformedSet } from "../../../shared/performedSets";
import type { TrainingSession as Session } from "../../../shared/trainingSessions";
import { loadActiveSession } from "./api";
import { PerformedSetForm } from "./PerformedSetForm";
import { PerformedSetsTable } from "./PerformedSetsTable";
import { RestTimer } from "./RestTimer";
import "./routine-workspace.css";

export const trainingSessionRoute = "#/rutinas/sesion";

type State = { status: "loading" | "error" } | { status: "ready"; session: Session | null };

export function TrainingSession() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, []);
  useEffect(() => {
    const controller = new AbortController();
    void loadActiveSession(controller.signal).then(session => {
      if (!controller.signal.aborted) setState({ status: "ready", session });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ status: "error" });
    });
    return () => controller.abort();
  }, [attempt]);

  const session = state.status === "ready" ? state.session : null;

  // HU03 · SCRUM-125: la serie confirmada por el servidor se añade a la vista sin recargar la página.
  const addPerformedSet = (set: PerformedSet) => setState(current =>
    current.status === "ready" && current.session
      ? { ...current, session: { ...current.session, performedSets: [...(current.session.performedSets ?? []), set] } }
      : current);

  // HU14 · SCRUM-57: la serie corregida sustituye a la anterior en la vista, sin recargar.
  const replacePerformedSet = (corrected: PerformedSet) => setState(current =>
    current.status === "ready" && current.session
      ? { ...current, session: { ...current.session,
        performedSets: (current.session.performedSets ?? []).map(set => set.id === corrected.id ? corrected : set) } }
      : current);

  return <main id="page-content" className="page-content routines-workspace" tabIndex={-1}>
    <header className="routine-page-heading routine-list-heading">
      <h1 ref={heading} tabIndex={-1}>Sesión de entrenamiento</h1>
      <a className="routine-action-link routine-secondary" href="#/rutinas" tabIndex={0}>Volver a Mis rutinas</a>
    </header>
    {state.status === "loading" && <p role="status">Cargando sesión…</p>}
    {state.status === "error" && <div className="routine-state">
      <p role="alert">No hemos podido recuperar la sesión.</p>
      <button type="button" className="routine-primary" onClick={() => {
        heading.current?.focus();
        setState({ status: "loading" });
        setAttempt(value => value + 1);
      }}>Volver a intentar</button>
    </div>}
    {state.status === "ready" && (session ? <section aria-labelledby="training-routine">
      <h2 id="training-routine">{session.routine.name}</h2>
      <ol className="training-exercises">
        {session.routine.items.map(item => {
          const sets = (session.performedSets ?? []).filter(set => set.itemId === item.id);
          return <li className="routine-saved-row" key={item.id}>
            <div>
              <h3>{item.exerciseName}</h3>
              <p>{item.sets} series · {item.repetitions} repeticiones</p>
              {item.parameters?.restSeconds !== undefined && <p>Descanso: {item.parameters.restSeconds} s</p>}
              {item.parameters?.rir !== undefined && <p>RIR: {item.parameters.rir}</p>}
              <PerformedSetsTable item={item} sets={sets} onCorrected={replacePerformedSet} />
              <PerformedSetForm item={item} sets={sets} onSaved={addPerformedSet} />
              <RestTimer
                exerciseName={item.exerciseName}
                configuredSeconds={item.parameters?.restSeconds}
              />
            </div>
          </li>;
        })}
      </ol>
    </section> : <p className="routine-state">No hay ninguna sesión en curso.</p>)}
  </main>;
}
