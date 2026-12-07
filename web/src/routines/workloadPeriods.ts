import type { SessionWorkload } from "../../../shared/sessionWorkloads";

export type WorkloadPeriod = "week" | "month";

export interface WorkloadBucket {
  key: string;
  label: string;
  totalVolumeKgReps: number;
  sessionCount: number;
}

function periodStart(date: Date, period: WorkloadPeriod): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (period === "month") {
    start.setDate(1);
  } else {
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  }
  return start;
}

function dateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function periodLabel(start: Date, period: WorkloadPeriod): string {
  if (period === "month") {
    return new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" }).format(start);
  }
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  const format = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" });
  return `${format.format(start)} – ${format.format(end)}`;
}

export function groupWorkloadsByPeriod(
  workloads: SessionWorkload[],
  period: WorkloadPeriod,
): WorkloadBucket[] {
  const buckets = new Map<string, WorkloadBucket>();
  for (const workload of workloads) {
    const start = periodStart(new Date(workload.completedAt), period);
    const key = dateKey(start);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.totalVolumeKgReps += workload.totalVolumeKgReps;
      bucket.sessionCount += 1;
    } else {
      buckets.set(key, {
        key,
        label: periodLabel(start, period),
        totalVolumeKgReps: workload.totalVolumeKgReps,
        sessionCount: 1,
      });
    }
  }
  return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key));
}
