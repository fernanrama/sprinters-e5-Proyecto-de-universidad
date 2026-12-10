import type { Exercise } from "../../../shared/exercises";

function searchableFields(exercise: Exercise) {
  return [exercise.name, exercise.muscleGroup, exercise.equipment, exercise.description, ...(exercise.tags ?? [])];
}

export function matchesExerciseSearch(exercise: Exercise, search: string) {
  const query = search.trim().toLowerCase();
  if (!query) return true;
  return searchableFields(exercise).some(field => field.toLowerCase().includes(query));
}

// Accept natural queries like "jalon pecho" without changing the catalog's filters.
function normalizeMarksSearch(value: string) {
  return value.toLowerCase().normalize("NFC").replace(/[áéíóúü]/g, vowel => vowel.normalize("NFD")[0]);
}

export function matchesExerciseMarksSearch(exercise: Exercise, search: string) {
  const terms = normalizeMarksSearch(search).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const fields = searchableFields(exercise).map(normalizeMarksSearch);
  return terms.every(term => fields.some(field => field.includes(term)));
}
