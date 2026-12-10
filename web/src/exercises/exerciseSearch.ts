import type { Exercise } from "../../../shared/exercises";

function searchableFields(exercise: Exercise) {
  return [exercise.name, exercise.muscleGroup, exercise.equipment, exercise.description, ...(exercise.tags ?? [])];
}

function normalizeExerciseSearch(value: string) {
  return value.toLowerCase().normalize("NFC").replace(/[áéíóúü]/g, vowel => vowel.normalize("NFD")[0]);
}

export function matchesExerciseSearch(exercise: Exercise, search: string) {
  const terms = normalizeExerciseSearch(search).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const fields = searchableFields(exercise).map(normalizeExerciseSearch);
  return terms.every(term => fields.some(field => field.includes(term)));
}
