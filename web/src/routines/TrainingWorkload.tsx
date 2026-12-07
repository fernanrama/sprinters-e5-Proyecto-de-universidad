import { useEffect, useMemo, useState } from "react";
import type { SessionWorkload } from "../../../shared/sessionWorkloads";
import { loadSessionWorkloads } from "./api";
import { groupWorkloadsByPeriod, type WorkloadPeriod } from "./workloadPeriods";

type State = { status: "loading" } | { status: "error" } | { status: "ready"; volumes: SessionWorkload[] };

const volumeFormat = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

export function TrainingWorkload() {
  const [state, setState] = useState<State>({ status: "loading" });
  const [period, setPeriod] = useState<WorkloadPeriod>("week");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    void loadSessionWorkloads(controller.signal).then(volumes => {
      if (!controller.signal.aborted) setState({ status: "ready", volumes });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ status: "error" });
    });
    return () => controller.abort();
  }, [attempt]);

  const buckets = useMemo(
    () => state.status === "ready" ? groupWorkloadsByPeriod(state.volumes, period) : [],
    [period, state],
  );
  const maximum = buckets.reduce(
    (currentMaximum, bucket) => Math.max(currentMaximum, bucket.totalVolumeKgReps),
    0,
  );

  return <section className="training-workload" aria-labelledby="training-workload-heading" aria-busy={state.status === "loading"}>
    <header className="training-workload-heading">
      <div>
        <h2 id="training-workload-heading">Evolución de la carga</h2>
        <p>Compara el volumen realizado en tus sesiones finalizadas.</p>
      </div>
      <label className="workload-period-control">
        Agrupar por
        <select value={period} onChange={event => setPeriod(event.currentTarget.value === "month" ? "month" : "week")}>
          <option value="week">Semanas</option>
          <option value="month">Meses</option>
        </select>
      </label>
    </header>
    <p className="workload-explanation">
      Volumen = suma del peso (kg) multiplicado por las repeticiones de cada serie registrada.
      Las series sin peso aportan 0 kg × repeticiones. Se agrupa por la fecha de finalización de la sesión.
    </p>
    {state.status === "loading" && <p role="status">Cargando evolución de la carga…</p>}
    {state.status === "error" && <div>
      <p role="alert">No hemos podido cargar la evolución de la carga.</p>
      <button type="button" className="routine-secondary" onClick={() => setAttempt(value => value + 1)}>Volver a intentar</button>
    </div>}
    {state.status === "ready" && (buckets.length === 0
      ? <p className="workload-empty">Cuando finalices una sesión, aquí aparecerá tu volumen por {period === "week" ? "semana" : "mes"}.</p>
      : <figure className="workload-figure">
        <div className="workload-chart" role="list" aria-label={`Volumen total por ${period === "week" ? "semana" : "mes"}`}>
          {buckets.map(bucket => {
            const value = volumeFormat.format(bucket.totalVolumeKgReps);
            return <div
              className="workload-bar-item"
              role="listitem"
              aria-label={`${bucket.label}: ${value} kg × repeticiones; ${bucket.sessionCount} ${bucket.sessionCount === 1 ? "sesión" : "sesiones"}`}
              key={bucket.key}
            >
              <span className="workload-value" aria-hidden="true">{value}</span>
              <div className="workload-bar-track" aria-hidden="true">
                <div className="workload-bar" style={{ height: `${maximum > 0 ? Math.max(6, bucket.totalVolumeKgReps / maximum * 100) : 6}%` }} />
              </div>
              <span className="workload-period-label">{bucket.label}</span>
            </div>;
          })}
        </div>
        <figcaption>Volumen acumulado en kg × repeticiones. Cada barra representa una {period === "week" ? "semana" : "mes"}.</figcaption>
      </figure>)}
  </section>;
}
