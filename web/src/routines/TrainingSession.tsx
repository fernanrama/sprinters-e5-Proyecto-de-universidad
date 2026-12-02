import { useEffect, useRef, useState } from "react";
import type { CompletedTrainingSession, TrainingSession as Session } from "../../../shared/trainingSessions";
import { loadActiveSession } from "./api";
import { TrainingProgress } from "./TrainingProgress";
import "./routine-workspace.css";

export const trainingSessionRoute = "#/rutinas/sesion";

type State = { status: "loading" | "error" } | { status: "ready"; session: Session | null };

export function TrainingSession() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [completedSession, setCompletedSession] = useState<CompletedTrainingSession | null>(null);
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
    {state.status === "ready" && session && !completedSession &&
      <TrainingProgress key={session.id} initialSession={session} onFinished={setCompletedSession} />}
    {state.status === "ready" && !session && !completedSession &&
      <p className="routine-state">No hay ninguna sesión en curso.</p>}
    {completedSession && <section className="routine-state" aria-labelledby="session-completed">
      <h2 id="session-completed">Entrenamiento finalizado</h2>
      <p role="status">La sesión «{completedSession.routine.name}» se ha guardado correctamente.</p>
      <p>Fecha: <time dateTime={completedSession.completedAt}>
        {new Date(completedSession.completedAt).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" })}
      </time></p>
      <p>{completedSession.performedSets?.length ?? 0} {(completedSession.performedSets?.length ?? 0) === 1 ? "serie registrada" : "series registradas"}.</p>
      <a className="routine-action-link routine-primary" href="#/rutinas">Ir a Mis rutinas e historial</a>
    </section>}
  </main>;
}
