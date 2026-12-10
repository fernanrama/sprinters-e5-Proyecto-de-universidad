export const trainingHistoryRoute = "#/historial";
export const exerciseMarksRoute = "#/historial/marcas";

export function marksForExercise(exerciseId: string) {
  return exerciseMarksRoute + "?" + new URLSearchParams({ ejercicio: exerciseId });
}

export function sessionDetailFromMarks(sessionId: string, exerciseId: string) {
  return trainingHistoryRoute + "/" + encodeURIComponent(sessionId) + "?" + new URLSearchParams({ ejercicio: exerciseId });
}
