import type { RoutineItem } from "../../../shared/routines";
import { useId } from "react";
import type { Exercise } from "../../../shared/exercises";
import { ExerciseImage } from "../exercises/ExerciseImage";
import { formatLatestMarkSummary, formatMarkDate, type LatestExerciseMark } from "./previousMark";
import type { TrainingHistoryState } from "./useTrainingHistory";

type Props = {
  item: RoutineItem;
  exercise?: Exercise;
  index: number;
  count: number;
  historyStatus: TrainingHistoryState["status"];
  previousMark: LatestExerciseMark | null;
  onElement: (element: HTMLLIElement | null) => void;
  onMove: (index: number, direction: "up" | "down") => void;
  onRemove: (id: string, name: string) => void;
  onUpdate: (id: string, field: "sets" | "repetitions", value: number) => void;
};

export function RoutineItemRow({ item, exercise, index, count, historyStatus, previousMark, onElement, onMove, onRemove, onUpdate }: Props) {
  const name = exercise?.name ?? item.exerciseId;
  const identity = `${name}, posición ${index + 1}`;
  const hintId = useId();
  const invalidSets = !Number.isSafeInteger(item.sets) || item.sets <= 0;
  const invalidRepetitions = !Number.isSafeInteger(item.repetitions) || item.repetitions <= 0;
  return <li ref={onElement} className="routine-form-item">
    <ExerciseImage exercise={exercise ?? { id: item.exerciseId, name }} variant="row" decorative />
    <div className="routine-exercise-description">
      <h3 className="routine-exercise-name"><span>{index + 1}.</span> {name}</h3>
      {exercise && <p className="routine-item-equipment">{exercise.equipment}</p>}
      {!!exercise?.tags?.length && <ul className="routine-item-tags" aria-label={`Etiquetas de ${identity}`}>
        {exercise.tags.map(tag => <li key={tag}>{tag}</li>)}
      </ul>}
      <p className={`routine-previous-mark${historyStatus === "ready" && !previousMark ? " routine-previous-mark--empty" : ""}`}>
        {historyStatus === "loading" ? <><strong>Última marca:</strong> consultando…</>
          : historyStatus === "error" ? <><strong>Última marca:</strong> no disponible ahora</>
            : previousMark ? <><strong>Última marca</strong> (<time dateTime={previousMark.completedAt}>{formatMarkDate(previousMark.completedAt)}</time>):{" "}
              <span>{formatLatestMarkSummary(previousMark)}</span></>
              : <><strong>Última marca:</strong> sin registros previos</>}
      </p>
      <div className="routine-inline-parameters">
        <label>Series
          <input name={`${item.id}-sets`} type="number" min="1" step="1" value={item.sets || ""} aria-label={`Series de ${identity}`}
            aria-invalid={invalidSets || undefined} aria-describedby={invalidSets ? hintId : undefined}
            onChange={event => onUpdate(item.id, "sets", Number(event.target.value))} className="inline-param-input" />
        </label>
        <label>Repeticiones
          <input name={`${item.id}-repetitions`} type="number" min="1" step="1" value={item.repetitions || ""} aria-label={`Repeticiones de ${identity}`}
            aria-invalid={invalidRepetitions || undefined} aria-describedby={invalidRepetitions ? hintId : undefined}
            onChange={event => onUpdate(item.id, "repetitions", Number(event.target.value))} className="inline-param-input" />
        </label>
      </div>
      {(invalidSets || invalidRepetitions) && <p id={hintId} className="sr-only">Series y repeticiones: números enteros mayores que 0.</p>}
      <p className="routine-item-parameters">
        Descanso: {item.parameters?.restSeconds === undefined ? "sin especificar" : `${item.parameters.restSeconds} s`}
        <span>RIR: {item.parameters?.rir ?? "sin especificar"}</span>
      </p>
    </div>
    <div className="routine-item-controls">
      {(["up", "down"] as const).map(direction => <button key={direction} type="button" className="order-btn"
        data-direction={direction} onClick={() => onMove(index, direction)}
        disabled={direction === "up" ? index === 0 : index === count - 1}
        aria-label={`Mover ${direction === "up" ? "arriba" : "abajo"} ${identity}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d={direction === "up" ? "M12 20V4m-7 7 7-7 7 7" : "M12 4v16m-7-7 7 7 7-7"} />
        </svg>
      </button>)}
      <button type="button" className="remove-exercise" aria-label={`Quitar ${identity}`} onClick={() => onRemove(item.id, name)}>Quitar</button>
    </div>
  </li>;
}
