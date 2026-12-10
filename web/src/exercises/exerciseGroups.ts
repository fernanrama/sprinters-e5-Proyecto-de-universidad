import type { Exercise } from "../../../shared/exercises";

export const exerciseGroupOrder = ["Pecho", "Espalda", "Brazos", "Hombros", "Piernas y glúteos", "Core", "Otros"] as const;

export function getExerciseGroup(exercise: Exercise): typeof exerciseGroupOrder[number] {
  switch (exercise.muscleGroup) {
    case "Pecho":
    case "Pecho y Tríceps":
      return "Pecho";
    case "Espalda":
    case "Espalda y Brazos":
      return "Espalda";
    case "Brazos":
      return "Brazos";
    case "Hombros":
      return "Hombros";
    case "Piernas":
    case "Glúteos":
    case "Piernas y Glúteos":
    case "Piernas y Espalda":
      return "Piernas y glúteos";
    case "Core":
      return "Core";
    default:
      return "Otros";
  }
}
