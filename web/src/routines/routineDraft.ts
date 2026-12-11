import type { RoutineItem } from "../../../shared/routines.js";

/** Quita una entrada del borrador; conserva orden y parámetros de las restantes. */
export function removeRoutineItem(items: RoutineItem[], itemId: string): RoutineItem[] {
  return items.filter((item) => item.id !== itemId);
}

/** HU21 · SCRUM-159/160: actualiza o elimina el peso objetivo de una entrada sin mutar el resto. */
export function updateRoutineItemTargetWeight(
  items: RoutineItem[],
  itemId: string,
  targetWeightKg: number | undefined,
): RoutineItem[] {
  return items.map((item) => {
    if (item.id !== itemId) return item;
    if (targetWeightKg === undefined) {
      if (!item.parameters || !("targetWeightKg" in item.parameters)) return item;
      const { targetWeightKg: _removed, ...rest } = item.parameters;
      if (Object.keys(rest).length === 0) {
        const { parameters: _empty, ...withoutParams } = item;
        return withoutParams;
      }
      return { ...item, parameters: rest };
    }
    return {
      ...item,
      parameters: { ...item.parameters, targetWeightKg },
    };
  });
}
