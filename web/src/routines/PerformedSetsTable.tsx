import { Fragment, useRef, useState } from "react";
import type { PerformedSet } from "../../../shared/performedSets";
import type { TrainingSession } from "../../../shared/trainingSessions";
import { PerformedSetEditForm } from "./PerformedSetEditForm";
import { formatSetNumber, plannedRpe } from "./setValidation";

type SessionItem = TrainingSession["routine"]["items"][number];

// HU03 · SCRUM-125: series ya guardadas de un ejercicio con sus valores reales frente a lo previsto.
// Se usa una tabla (y no una lista) para no añadir elementos de lista dentro de cada ejercicio.
// La rutina no planifica peso ni RPE: el RPE previsto se aproxima a partir del RIR (RPE ≈ 10 − RIR).
export function PerformedSetsTable({ item, sets, onCorrected }: {
  item: SessionItem;
  sets: PerformedSet[];
  /** HU14 · SCRUM-57: recibe la serie corregida para sustituirla en la sesión. */
  onCorrected: (set: PerformedSet) => void;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  // Cada serie tiene un botón en su fila (escritorio) y otro bajo la tabla (móvil); solo uno es visible.
  const correctButtons = useRef(new Map<string, HTMLButtonElement>());
  const registerButton = (key: string) => (button: HTMLButtonElement | null) => {
    if (button) correctButtons.current.set(key, button); else correctButtons.current.delete(key);
  };

  // Al cerrar la corrección, el foco vuelve al botón «Corregir» de esa serie.
  const closeEditor = (setId: string) => {
    setEditingId(null);
    requestAnimationFrame(() => [setId, `${setId}-movil`].map(key => correctButtons.current.get(key))
      .find(button => button && button.getClientRects().length > 0)?.focus());
  };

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
          <th scope="col"><span className="sr-only">Acciones</span></th>
        </tr>
      </thead>
      <tbody>
        {sets.map(set => {
          const difference = set.repetitions - item.repetitions;
          return <Fragment key={set.id}><tr>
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
            <td className="performed-set-row-actions">
              {set.correctedAt && <span className="performed-set-corrected">Corregida</span>}
              <button type="button" className="routine-secondary performed-set-correct"
                ref={registerButton(set.id)}
                aria-expanded={editingId === set.id} onClick={() => setEditingId(set.id)}>
                Corregir<span className="sr-only"> serie {set.setNumber} de {item.exerciseName}</span>
              </button>
            </td>
          </tr>
          {editingId === set.id && <tr className="performed-set-edit-row">
            <td colSpan={5}>
              <PerformedSetEditForm set={set} exerciseName={item.exerciseName}
                onCorrected={corrected => {
                  onCorrected(corrected);
                  setNotice(`Serie ${corrected.setNumber} de ${item.exerciseName} corregida: ${corrected.repetitions} repeticiones, ` +
                    `${corrected.weightKg ? `${formatSetNumber(corrected.weightKg)} kg` : "peso corporal"}, RPE ${formatSetNumber(corrected.rpe)}.`);
                  closeEditor(set.id);
                }}
                onCancel={() => { setNotice(""); closeEditor(set.id); }} />
            </td>
          </tr>}
          </Fragment>;
        })}
      </tbody>
    </table>
    <div className="performed-set-mobile-actions">
      {sets.map(set => <button key={set.id} type="button" className="routine-secondary performed-set-correct"
        ref={registerButton(`${set.id}-movil`)} aria-expanded={editingId === set.id} onClick={() => setEditingId(set.id)}>
        Corregir serie {set.setNumber}<span className="sr-only"> de {item.exerciseName}</span>
        {set.correctedAt && <span className="performed-set-corrected">Corregida</span>}
      </button>)}
    </div>
    <p role="status" aria-live="polite" aria-atomic="true" className="performed-set-status performed-set-correction-status">{notice}</p>
    {rir !== undefined && <p className="performed-sets-note">
      RPE previsto según el RIR planificado: RIR {formatSetNumber(rir)} ≈ RPE {formatSetNumber(expectedRpe ?? 0)}.
    </p>}
  </div>;
}
