import { useEffect, useState } from "react";
import type { CompletedTrainingSession } from "../../../shared/trainingSessions";
import { loadTrainingHistory } from "./api";

export type TrainingHistoryState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; sessions: CompletedTrainingSession[] };

export function useTrainingHistory() {
  const [state, setState] = useState<TrainingHistoryState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    void loadTrainingHistory(controller.signal).then(sessions => {
      if (!controller.signal.aborted) setState({ status: "ready", sessions });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ status: "error" });
    });
    return () => controller.abort();
  }, [attempt]);

  return { state, retry: () => setAttempt(value => value + 1) };
}
