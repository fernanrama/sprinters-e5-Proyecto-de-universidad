import { useEffect, useRef } from "react";
import { TrainingHistory } from "./TrainingHistory";
import { TrainingWorkload } from "./TrainingWorkload";

export function TrainingHistoryPage() {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, []);

  return <main id="page-content" className="page-content routines-workspace" tabIndex={-1}>
    <header className="routine-page-heading routine-list-heading">
      <h1 ref={heading} tabIndex={-1}>Historial de entrenamientos</h1>
      <a className="routine-action-link routine-secondary" href="#/rutinas" tabIndex={0}>Volver a Mis rutinas</a>
    </header>
    <TrainingWorkload />
    <TrainingHistory />
  </main>;
}
