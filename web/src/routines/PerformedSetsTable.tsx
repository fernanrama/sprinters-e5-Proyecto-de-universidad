import type { PerformedSet } from "../../../shared/performedSets";
import type { TrainingSession } from "../../../shared/trainingSessions";
import { formatSetNumber, plannedRpe } from "./setValidation";

type SessionItem = TrainingSession["routine"]["items"][number];

// HU03 · SCRUM-125: series ya guardadas de un ejercicio con sus valores reales frente a lo previsto.
// Se usa una tabla (y no una lista) para no añadir elementos de lista dentro de cada ejercicio.
// La rutina no planifica peso ni RPE: el RPE previsto se aproxima a partir del RIR (RPE ≈ 10 − RIR).
export function PerformedSetsTable({ item, sets }: { item: SessionItem; sets: PerformedSet[] }) {
  if (!sets.length) return <p className="performed-sets-empty">Aún no has registrado series de este ejercicio.</p>;

  const rir = item.parameters?.rir;
  const expectedRpe = plannedRpe(rir);

  return <div className="performed-sets">
    <table className="performed-sets-table">
      <caption>
        Series realizadas<span className="sr-only"> de {item.exerciseName}</span>: {sets.length} de {item.sets} previstas
      </caption>
      <thead>
        <tr>
          <th scope="col">Serie</th>
          <th scope="col">Repeticiones</th>
          <th scope="col">Peso</th>
          <th scope="col">RPE</th>
        </tr>
      </thead>
      <tbody>
        {sets.map(set => {
          const difference = set.repetitions - item.repetitions;
          return <tr key={set.id}>
            <th scope="row">{set.setNumber}</th>
            <td className={difference ? "performed-set-differs" : undefined}>
              <span className="performed-set-real">{set.repetitions}</span>{" "}
              <span className="performed-set-planned">(previstas {item.repetitions})</span>
              {difference !== 0 && <>{" "}<span className="performed-set-difference">
                {Math.abs(difference)} {difference < 0 ? "menos" : "más"}
              </span></>}
            </td>
            <td><span className="performed-set-real">
              {set.weightKg ? `${formatSetNumber(set.weightKg)} kg` : "Peso corporal"}
            </span></td>
            <td>
              <span className="performed-set-real">{formatSetNumber(set.rpe)}</span>
              {expectedRpe !== undefined && <>{" "}
                <span className="performed-set-planned">(previsto ≈ {formatSetNumber(expectedRpe)})</span>
              </>}
            </td>
          </tr>;
        })}
      </tbody>
    </table>
    {rir !== undefined && <p className="performed-sets-note">
      RPE previsto según el RIR planificado: RIR {formatSetNumber(rir)} ≈ RPE {formatSetNumber(expectedRpe ?? 0)}.
    </p>}
  </div>;
}
