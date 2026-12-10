import { useEffect, useRef, useState } from "react";
import { trainingSessionSummary, type CompletedTrainingSession, type TrainingSession as Session } from "../../../shared/trainingSessions";
import { loadActiveSession } from "./api";
import { TrainingProgress } from "./TrainingProgress";
import { trainingHistoryRoute } from "./historyRoutes";
import "./routine-workspace.css";

export const trainingSessionRoute = "#/rutinas/sesion";

type State = { status: "loading" | "error" } | { status: "ready"; session: Session | null };

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  const minutesLabel = `${minutes} ${minutes === 1 ? "minuto" : "minutos"}`;
  const secondsLabel = `${remainingSeconds} ${remainingSeconds === 1 ? "segundo" : "segundos"}`;
  if (minutes === 0) return secondsLabel;
  return remainingSeconds === 0 ? minutesLabel : `${minutesLabel} y ${secondsLabel}`;
}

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
  const summary = completedSession ? trainingSessionSummary(completedSession) : null;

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
    {completedSession && summary && <section className="routine-state" aria-labelledby="session-completed">
      <h2 id="session-completed">Entrenamiento finalizado</h2>
      <p role="status">La sesión «{completedSession.routine.name}» se ha guardado correctamente.</p>
      <p>Fecha: <time dateTime={completedSession.completedAt}>
        {new Date(completedSession.completedAt).toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" })}
      </time></p>
      <p>Duración: {formatDuration(summary.durationSeconds)}.</p>
      <p>{summary.performedSetCount} {summary.performedSetCount === 1 ? "serie registrada" : "series registradas"}.</p>
      <a className="routine-action-link routine-primary" href="#/catalogo">Volver al inicio</a>
      <a className="routine-action-link routine-secondary" href={trainingHistoryRoute}>Ir al historial</a>
    </section>}
  </main>;
}
