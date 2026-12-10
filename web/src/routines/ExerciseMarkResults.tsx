import { useEffect, useMemo, useRef, useState } from "react";
import type { PerformedSet } from "../../../shared/performedSets";
import type { CompletedTrainingSession } from "../../../shared/trainingSessions";
import { exerciseMarks, setTonnage, summarizeExerciseMarks, type ExerciseMark } from "./exerciseMarks";
import { sessionDetailFromMarks } from "./historyRoutes";

const chunk = 5;
const number = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
const day = new Intl.DateTimeFormat("es-ES", { dateStyle: "long", timeStyle: "medium" });

function change(delta: number) {
  const magnitude = number.format(Math.abs(delta));
  return magnitude === "0" ? magnitude : (delta > 0 ? "+" : "−") + magnitude;
}

function direction(formattedDelta: string | undefined) {
  if (formattedDelta?.startsWith("+")) return "aumentó";
  if (formattedDelta?.startsWith("−")) return "bajó";
  return "no cambió";
}

function series(count: number) {
  return count === 1 ? "1 serie" : count + " series";
}

function SessionDate({ mark }: { mark: ExerciseMark }) {
  return <time dateTime={mark.completedAt}>{day.format(new Date(mark.completedAt))}</time>;
}

function SetOrigin({ set }: { set: PerformedSet }) {
  return <>{number.format(set.weightKg)} kg × {set.repetitions} {set.repetitions === 1 ? "repetición" : "repeticiones"}</>;
}

function Strength({ mark }: { mark: ExerciseMark }) {
  return mark.strength
    ? <><strong>{number.format(mark.strength.estimatedKg)} kg</strong><small>Serie real: <SetOrigin set={mark.strength.source} /></small></>
    : <>No disponible</>;
}

function DetailLink({ mark, exerciseId }: { mark: ExerciseMark; exerciseId: string }) {
  return <a className="routine-action-link routine-secondary marks-detail-link" tabIndex={0} href={sessionDetailFromMarks(mark.sessionId, exerciseId)}>Ver detalle</a>;
}

function SetVolume({ set }: { set?: PerformedSet }) {
  return set ? <><SetOrigin set={set} /> = <strong>{number.format(setTonnage(set))} kg</strong></> : <>Sin equivalente</>;
}

function TonnageSets({ latest, reference }: { latest: ExerciseMark; reference?: ExerciseMark }) {
  return <table className="marks-table" aria-label="Series comparadas">
    <thead><tr>
      <th scope="col">Serie</th><th scope="col">Reciente</th>
      {reference && <><th scope="col">Referencia</th><th scope="col">Cambio</th></>}
    </tr></thead>
    <tbody>{Array.from({ length: Math.max(latest.sets.length, reference?.sets.length ?? 0) }, (_, index) => {
      const current = latest.sets[index];
      const previous = reference?.sets[index];
      const delta = current && previous ? setTonnage(current) - setTonnage(previous) : undefined;
      return <tr key={index}>
        <th scope="row">{index + 1}</th>
        <td><SetVolume set={current} /></td>
        {reference && <><td><SetVolume set={previous} /></td>
          <td>{delta === undefined ? "No aplica" : delta === 0 ? "Igual" : change(delta) + " kg"}</td></>}
      </tr>;
    })}</tbody>
  </table>;
}

function Tonnage({ mark, showAverage = false }: { mark: ExerciseMark; showAverage?: boolean }) {
  return <>
    <strong>{mark.tonnageKg ? number.format(mark.tonnageKg) + " kg" : "No disponible"}</strong>
    <small>{series(mark.sets.length)}{showAverage && " · " + number.format(mark.tonnageKg / mark.sets.length) + " kg/serie"}</small>
  </>;
}

export function ExerciseMarkResults({ sessions, exerciseId, exerciseName }: {
  sessions: CompletedTrainingSession[]; exerciseId: string; exerciseName: string;
}) {
  const marks = useMemo(() => exerciseMarks(sessions, exerciseId), [sessions, exerciseId]);
  const { strengthLatest, strengthReference, personalBest, tonnageLatest, tonnageReference, skippedForSameCount } =
    useMemo(() => summarizeExerciseMarks(marks), [marks]);
  const [visible, setVisible] = useState(chunk);
  const nextRow = useRef<HTMLTableRowElement>(null);
  useEffect(() => { if (visible > chunk) nextRow.current?.focus(); }, [visible]);

  if (!marks.length) return <p role="status">Aún no tienes registros de {exerciseName}.</p>;
  const latestIsRecord = Boolean(personalBest && personalBest.sessionId === strengthLatest?.sessionId);
  const strengthDelta = strengthLatest && strengthReference
    ? change(strengthLatest.strength.estimatedKg - strengthReference.strength.estimatedKg) : undefined;
  const differentCount = Boolean(tonnageLatest && tonnageReference && tonnageLatest.sets.length !== tonnageReference.sets.length);
  const tonnageDelta = tonnageLatest && tonnageReference
    ? change(tonnageLatest.tonnageKg - tonnageReference.tonnageKg) : undefined;
  const averageDelta = tonnageLatest && tonnageReference
    ? change(tonnageLatest.tonnageKg / tonnageLatest.sets.length - tonnageReference.tonnageKg / tonnageReference.sets.length)
    : undefined;

  return <>
    <section aria-labelledby="recent-marks-heading">
      <h2 id="recent-marks-heading">Comparación reciente</h2>
      <p>La fuerza y el tonelaje pueden usar sesiones de referencia distintas.</p>
      <div className="marks-metrics">
        <section className="marks-card" aria-labelledby="strength-marks-heading">
          <h2 id="strength-marks-heading">Fuerza (1RM estimado)</h2>
          <p>Se usa el peso real si hiciste una repetición. De 2 a 10 se estima con Epley.</p>
          {!strengthLatest ? <p>No disponible. No hay series de 1 a 10 repeticiones con carga externa registrada.</p> : <>
            <dl className="marks-summary">
              <dt>Sesión reciente{latestIsRecord && " (Récord personal)"} <SessionDate mark={strengthLatest} /></dt>
              <dd><Strength mark={strengthLatest} /></dd>
              {strengthReference && <><dt>{latestIsRecord ? "Sesión anterior" : "Récord personal"} <SessionDate mark={strengthReference} /></dt>
                <dd><Strength mark={strengthReference} /></dd></>}
            </dl>
            <p className="marks-difference">{strengthDelta === undefined ? "Solo hay una sesión con 1RM calculable."
              : strengthDelta === "0" ? "Sin diferencia visible en el 1RM."
                : strengthDelta + " kg de diferencia en el 1RM."}</p>
          </>}
        </section>
        <section className="marks-card" aria-labelledby="tonnage-marks-heading">
          <h2 id="tonnage-marks-heading">Tonelaje</h2>
          <p>Suma de peso × repeticiones de las series realizadas. No incluye el peso corporal.</p>
          {!tonnageLatest ? <p>No disponible. No hay sesiones con carga externa registrada.</p> : <>
            <dl className="marks-summary">
              <dt>Sesión reciente <SessionDate mark={tonnageLatest} /></dt>
              <dd><Tonnage mark={tonnageLatest} showAverage={differentCount} /></dd>
              {tonnageReference && <><dt>Referencia <SessionDate mark={tonnageReference} /></dt>
                <dd><Tonnage mark={tonnageReference} showAverage={differentCount} /></dd></>}
            </dl>
            {skippedForSameCount && tonnageReference && <p>Comparado con el <SessionDate mark={tonnageReference} /> porque ambas sesiones tienen {series(tonnageLatest.sets.length)}.</p>}
            {differentCount ? <>
              <p>Las sesiones tienen distinto número de series.</p>
              <ul className="marks-difference">
                <li>El volumen total {direction(tonnageDelta)} ({tonnageDelta} kg).</li>
                <li>El promedio por serie {direction(averageDelta)} ({averageDelta} kg/serie).</li>
              </ul>
            </> : <p className="marks-difference">{tonnageDelta === undefined ? "Solo hay una sesión con tonelaje comparable."
              : tonnageDelta === "0" ? "Sin diferencia de volumen en " + series(tonnageLatest.sets.length) + "."
                : tonnageDelta + " kg de volumen en " + series(tonnageLatest.sets.length)}</p>}
            <TonnageSets latest={tonnageLatest} reference={tonnageReference} />
          </>}
        </section>
      </div>
    </section>
    <section aria-labelledby="marks-history-heading">
      <h2 id="marks-history-heading">Historial del ejercicio</h2>
      <table className="marks-table marks-history-table" aria-label="Historial de marcas">
        <thead><tr>
          <th scope="col">Sesión</th><th scope="col">1RM</th><th scope="col">Tonelaje</th>
        </tr></thead>
        <tbody>{marks.slice(0, visible).map((mark, index) => <tr key={mark.sessionId} tabIndex={-1} className={personalBest?.sessionId === mark.sessionId ? "marks-record-row" : undefined}
          ref={visible > chunk && index === visible - chunk ? nextRow : undefined}>
          <th scope="row">
            <SessionDate mark={mark} /><br /><DetailLink mark={mark} exerciseId={exerciseId} />
          </th>
          <td><Strength mark={mark} />{personalBest?.sessionId === mark.sessionId && <small className="marks-best">Récord personal</small>}</td>
          <td><Tonnage mark={mark} /></td>
        </tr>)}</tbody>
      </table>
      {visible < marks.length && <button type="button" className="routine-secondary" onClick={() => setVisible(value => value + chunk)}>Ver más</button>}
    </section>
  </>;
}
