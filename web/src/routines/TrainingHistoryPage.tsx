import { useEffect, useRef } from "react";
import { TrainingHistoryList } from "./TrainingHistory";
import { ExerciseMarksPage } from "./ExerciseMarksPage";
import { exerciseMarksRoute } from "./historyRoutes";
import { useTrainingHistory, type TrainingHistoryState } from "./useTrainingHistory";
import { TrainingWorkload } from "./TrainingWorkload";

export function TrainingHistoryWorkspace({ comparing, exerciseId, focusOnNavigation }: {
  comparing: boolean; exerciseId: string | null; focusOnNavigation: boolean;
}) {
  const { state, retry } = useTrainingHistory();
  return comparing
    ? <ExerciseMarksPage exerciseId={exerciseId} history={state} retryHistory={retry} focusOnNavigation={focusOnNavigation} />
    : <TrainingHistoryPage state={state} retry={retry} focusOnNavigation={focusOnNavigation} />;
}

function TrainingHistoryPage({ state, retry, focusOnNavigation }: {
  state: TrainingHistoryState; retry: () => void; focusOnNavigation: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { if (focusOnNavigation) heading.current?.focus(); }, [focusOnNavigation]);

  return <main id="page-content" className="page-content routines-workspace" tabIndex={-1}>
    <header className="routine-page-heading routine-list-heading">
      <h1 ref={heading} tabIndex={-1}>Historial de entrenamientos</h1>
      <div className="training-history-actions">
        <a className="routine-action-link routine-secondary" href="#/rutinas" tabIndex={0}>Volver a Mis rutinas</a>
        <a className="routine-action-link routine-secondary" href={exerciseMarksRoute}>Comparar marcas</a>
      </div>
    </header>
    <TrainingWorkload />
    <TrainingHistoryList state={state} retry={retry} />
  </main>;
}
