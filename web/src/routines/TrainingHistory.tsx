import { useEffect, useState } from "react";
import type { CompletedTrainingSession } from "../../../shared/trainingSessions";
import { loadTrainingHistory } from "./api";

type State = { status: "loading" } | { status: "error" } | { status: "ready"; sessions: CompletedTrainingSession[] };

export function TrainingHistory() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    void loadTrainingHistory(controller.signal).then(sessions => {
      if (!controller.signal.aborted) setState({ status: "ready", sessions });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ status: "error" });
    });
    return () => controller.abort();
  }, [attempt]);

  return <section className="training-history" aria-labelledby="training-history-heading" aria-busy={state.status === "loading"}>
    <h2 id="training-history-heading">Entrenamientos realizados</h2>
    {state.status === "loading" && <p role="status">Cargando historial…</p>}
    {state.status === "error" && <div>
      <p role="alert">No hemos podido cargar el historial de entrenamientos.</p>
      <button type="button" className="routine-secondary" onClick={() => setAttempt(value => value + 1)}>Volver a intentar</button>
    </div>}
    {state.status === "ready" && (state.sessions.length === 0
      ? <div className="training-history-empty">
        <h3>Aún no tienes entrenamientos en el historial</h3>
        <p>Cuando termines tu primera sesión, la verás aquí. Elige una rutina y pulsa «Iniciar sesión» para empezar.</p>
      </div>
      : <ul>
        {state.sessions.map(session => {
          const setCount = session.performedSets?.length ?? 0;
          return <li className="training-history-card" key={session.id}>
            <div className="training-history-card-heading">
              <h3>{session.routine.name}</h3>
              <time dateTime={session.completedAt}>
                {new Date(session.completedAt).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" })}
              </time>
            </div>
            <p className="training-history-summary">
              {setCount} {setCount === 1 ? "serie registrada" : "series registradas"}
            </p>
            <p><a className="routine-action-link routine-secondary" href={`#/historial/${encodeURIComponent(session.id)}`}>
              Ver detalle
            </a></p>
            <details>
              <summary>Consultar series</summary>
              {setCount > 0
                ? <ul>{session.performedSets?.map(set => {
                  const item = session.routine.items.find(candidate => candidate.id === set.itemId);
                  return <li key={set.id}>
                    {item?.exerciseName ?? "Ejercicio"} · serie {set.setNumber}: {set.repetitions} repeticiones, {set.weightKg} kg
                    {set.rpe !== undefined && ` · RPE ${set.rpe}`}
                  </li>;
                })}</ul>
                : <p>No se registraron series en esta sesión.</p>}
            </details>
          </li>;
        })}
      </ul>)}
  </section>;
}
