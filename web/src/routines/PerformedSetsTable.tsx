import type { PerformedSet } from "../../../shared/performedSets";
import type { TrainingSession } from "../../../shared/trainingSessions";
import { formatSetNumber } from "./setValidation";

type SessionItem = TrainingSession["routine"]["items"][number];

// HU03 · SCRUM-125: series ya guardadas de un ejercicio con sus valores reales.
// Se usa una tabla (y no una lista) para no añadir elementos de lista dentro de cada ejercicio.
export function PerformedSetsTable({ item, sets }: { item: SessionItem; sets: PerformedSet[] }) {
  if (!sets.length) return <p className="performed-sets-empty">Aún no has registrado series de este ejercicio.</p>;

  return <table className="performed-sets-table">
    <caption>Series realizadas de {item.exerciseName}</caption>
    <thead>
      <tr>
        <th scope="col">Serie</th>
        <th scope="col">Repeticiones</th>
        <th scope="col">Peso</th>
        <th scope="col">RPE</th>
      </tr>
    </thead>
    <tbody>
      {sets.map(set => <tr key={set.id}>
        <th scope="row">{set.setNumber}</th>
        <td>{set.repetitions}</td>
        <td>{set.weightKg ? `${formatSetNumber(set.weightKg)} kg` : "Peso corporal"}</td>
        <td>{formatSetNumber(set.rpe)}</td>
      </tr>)}
    </tbody>
  </table>;
}
