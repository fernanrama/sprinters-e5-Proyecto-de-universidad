import { expect, type Page } from "@playwright/test";
import type { Routine } from "../../shared/routines";
import type { TrainingSession } from "../../shared/trainingSessions";
import { test } from "./session-fixture";

function currentExercise(page: Page) {
  return page.locator(".training-exercises [aria-current=step]");
}

async function saveSeries(page: Page) {
  const form = currentExercise(page).getByRole("form", { name: /Registrar serie/ });
  await form.getByRole("textbox", { name: /^Peso/ }).fill("40");
  await form.getByRole("textbox", { name: /^RPE/ }).fill("7");
  await form.getByRole("button", { name: /^Guardar serie/ }).press("Enter");
}

test("SW-002: salta series y ejercicios, conserva el progreso y enfoca el siguiente ejercicio", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  const [a, b] = routine.items;
  expect((await request.put(`/api/routines/${routine.id}`, {
    data: { ...routine, items: [{ ...a, sets: 3 }, { ...b, sets: 1 }] },
  })).ok()).toBe(true);
  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");
  const current = currentExercise(page);
  await expect(current.getByText("Actual · Serie 1 de 3")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await current.getByRole("button", { name: "Saltar serie", exact: true }).press("Enter");
  await expect(current.getByText("Actual · Serie 2 de 3")).toBeVisible();
  await page.reload();
  await expect(current.getByText("Actual · Serie 2 de 3")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await saveSeries(page);
  await expect(current.getByRole("timer")).toBeVisible();
  const skipSet = current.getByRole("button", { name: "Saltar serie", exact: true });
  const skipExercise = current.getByRole("button", { name: "Saltar ejercicio", exact: true });
  await expect(skipSet).toHaveCount(0);
  await expect(skipExercise).toHaveCount(0);
  await current.getByRole("button", { name: /^Detener descanso/ }).press("Enter");
  await expect(skipExercise).toBeVisible();
  await skipSet.press("Enter");
  await expect(current.getByRole("heading", { name: /^Remo/, level: 3 })).toBeFocused();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await current.getByRole("button", { name: "Saltar ejercicio", exact: true }).press("Enter");
  await expect(current.getByText("Has llegado al último ejercicio. La sesión sigue en curso.")).toBeVisible();
  await page.reload();
  await expect(current.getByText("Has llegado al último ejercicio. La sesión sigue en curso.")).toBeVisible();
  const stored: TrainingSession = await (await request.get("/api/sessions/active")).json();
  expect(stored.performedSets?.map(({ itemId, setNumber }) => [itemId, setNumber])).toEqual([[a.id, 2]]);
});

test("SW-002: recuperar el guardado de la última prevista permite elegir cuándo continuar", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  const [a, b] = routine.items;
  expect((await request.put(`/api/routines/${routine.id}`, {
    data: { ...routine, items: [{ ...a, sets: 1 }, b] },
  })).ok()).toBe(true);
  await page.route("**/api/sessions/active/sets", async route => {
    expect((await route.fetch()).ok()).toBe(true);
    await route.abort("failed");
  }, { times: 1 });
  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");
  await saveSeries(page);
  await expect(page.getByRole("alert")).toContainText("no se ha podido confirmar el guardado");
  await currentExercise(page).getByRole("button", { name: /^Reintentar guardar/ }).press("Enter");
  await expect(currentExercise(page).getByRole("heading", { name: /^Sentadilla/, level: 3 })).toBeFocused();
  await currentExercise(page).getByRole("button", { name: /^Detener descanso/ }).press("Enter");
  await expect(currentExercise(page).getByRole("button", { name: "Añadir una serie más" })).toBeVisible();
  await currentExercise(page).getByRole("button", { name: "Continuar al siguiente ejercicio" }).press("Enter");
  await expect(currentExercise(page).getByRole("heading", { name: /^Remo/, level: 3 })).toBeFocused();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(page.getByText("Descanso: 90 s")).toHaveCount(0);
  await page.reload();
  await expect(currentExercise(page).getByRole("heading", { name: /^Remo/, level: 3 })).toBeVisible();
  const stored: TrainingSession = await (await request.get("/api/sessions/active")).json();
  expect(stored.performedSets?.map(({ itemId, setNumber }) => [itemId, setNumber])).toEqual([[a.id, 1]]);
});

test("SW-002: permite introducir y corregir el esfuerzo en RIR", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");
  const current = currentExercise(page);
  await expect(current.getByText("RIR previsto: 2", { exact: true })).toBeVisible();
  const form = current.getByRole("form", { name: "Registrar serie 1" });
  await expect(form.getByRole("textbox", { name: /^RPE/ })).toHaveAccessibleDescription(/Previsto: RIR 2 \(≈ RPE 8\)/);
  await form.getByRole("textbox", { name: /^Peso/ }).fill("40");
  await form.getByRole("button", { name: "Usar RIR" }).press("Enter");
  const rir = form.getByRole("textbox", { name: /^RIR/ });
  await rir.fill("10");
  await form.getByRole("button", { name: /^Guardar serie/ }).press("Enter");
  await expect(rir).toBeFocused();
  await expect(rir).toHaveAccessibleDescription(/El RIR debe estar entre 0 y 9/);
  await rir.fill("2,5");
  await form.getByRole("button", { name: /^Guardar serie/ }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /guardada.*RPE 7,5 \(≈ RIR 2,5\)/ })).toBeVisible();
  const effortCell = current.getByRole("cell", { name: /RPE 7,5 \(≈ RIR 2,5\).*Previsto: RIR 2/ });
  await expect(effortCell).toBeVisible();
  const recorded: TrainingSession = await (await request.get("/api/sessions/active")).json();
  expect(recorded.performedSets).toMatchObject([{ itemId: routine.items[0].id, rpe: 7.5 }]);
  expect(recorded.performedSets?.[0]).not.toHaveProperty("rir");
  await current.getByRole("button", { name: /^Detener descanso/ }).press("Enter");
  await expect(current.getByRole("form", { name: "Registrar serie 2" }).getByRole("textbox", { name: /^RIR/ }))
    .toHaveValue("2,5");
  await page.reload();
  await expect(effortCell).toBeVisible();
  await current.getByRole("button", { name: "Corregir serie 1 de Sentadilla" }).click();
  const correction = current.getByRole("form", { name: "Corregir serie 1" });
  await correction.getByRole("button", { name: "Usar RIR" }).press("Enter");
  const correctedRir = correction.getByRole("textbox", { name: /^RIR/ });
  await expect(correctedRir).toHaveValue("2,5");
  await correctedRir.fill("0");
  await correction.getByRole("button", { name: /^Guardar corrección/ }).press("Enter");
  await expect(current.getByRole("status").filter({ hasText: /corregida.*RPE 10 \(≈ RIR 0\)/ })).toBeVisible();
  await expect(current.getByRole("cell", { name: /RPE 10 \(≈ RIR 0\).*Previsto: RIR 2/ })).toBeVisible();
  const stored: TrainingSession = await (await request.get("/api/sessions/active")).json();
  expect(stored.performedSets).toMatchObject([{ itemId: routine.items[0].id, rpe: 10 }]);
});

test("SW-002: el esfuerzo es opcional sin RIR previsto y solo el ejercicio activo muestra controles", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  const [a, b] = routine.items;
  expect((await request.put(`/api/routines/${routine.id}`, {
    data: { ...routine, items: [{ ...a, sets: 1, parameters: { restSeconds: 30 } }, { ...b, parameters: { rir: 0 } }] },
  })).ok()).toBe(true);
  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");
  const current = currentExercise(page);
  const first = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Sentadilla", exact: true }) });
  const form = current.getByRole("form", { name: "Registrar serie 1" });
  await form.getByRole("textbox", { name: /^Peso/ }).fill("40");
  await form.getByRole("button", { name: "Usar RIR" }).press("Enter");
  await expect(form.getByRole("textbox", { name: /^RIR/ })).toHaveAccessibleDescription(/Opcional/);
  await form.getByRole("button", { name: /^Guardar serie/ }).press("Enter");
  await current.getByRole("button", { name: /^Detener descanso/ }).press("Enter");
  await current.getByRole("button", { name: "Continuar al siguiente ejercicio" }).press("Enter");
  await expect(current.getByRole("heading", { name: /^Remo/, level: 3 })).toBeFocused();
  await expect(first.getByRole("timer")).toHaveCount(0);
  await expect(first.getByRole("button", { name: /Añadir.*serie/ })).toHaveCount(0);
  await page.reload();
  await expect(current.getByRole("heading", { name: /^Remo/, level: 3 })).toBeVisible();
  await expect(first.getByRole("cell", { name: "Sin registrar" })).toBeVisible();
  const correct = first.getByRole("button", { name: /^Corregir serie/ });
  await correct.press("Enter");
  const correction = first.getByRole("form", { name: "Corregir serie 1" });
  await correction.getByRole("textbox", { name: /^Peso/ }).fill("45");
  await correction.getByRole("button", { name: /^Guardar corrección/ }).press("Enter");
  await expect(correct).toBeFocused();
  const stored: TrainingSession = await (await request.get("/api/sessions/active")).json();
  expect(stored.performedSets).toHaveLength(1);
  expect(stored.performedSets?.[0]).toMatchObject({ itemId: a.id, weightKg: 45 });
  expect(stored.performedSets?.[0]).not.toHaveProperty("rpe");
  await form.getByRole("textbox", { name: /^Peso/ }).fill("20");
  await form.getByRole("button", { name: /^Guardar serie/ }).press("Enter");
  await expect(form.getByRole("textbox", { name: /^RPE/ })).toBeFocused();
  await expect(form.getByRole("textbox", { name: /^RPE/ })).toHaveAccessibleDescription(/Indica el RPE/);
});

test("SW-002: al recuperar una sesión antigua conserva el ejercicio donde se registró la última serie", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  const [a, b] = routine.items;
  expect((await request.post("/api/sessions", { data: { routineId: routine.id } })).status()).toBe(201);
  for (const item of [a, b]) {
    expect((await request.post("/api/sessions/active/sets", {
      data: { itemId: item.id, repetitions: 10, weightKg: 20, rpe: 7 },
    })).status()).toBe(201);
  }
  await page.goto("/#/rutinas/sesion");
  await expect(currentExercise(page).getByRole("heading", { name: /^Remo/, level: 3 })).toBeVisible();
  const first = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Sentadilla", exact: true }) });
  await expect(first.getByRole("form")).toHaveCount(0);
  await expect(first.getByRole("timer")).toHaveCount(0);
  await expect(first.getByRole("table")).toBeVisible();
  await saveSeries(page);
  await expect(currentExercise(page).getByRole("timer")).toBeVisible();
  await page.reload();
  await expect(currentExercise(page).getByText("Actual · Serie 3 de 3")).toBeVisible();
  await expect(first.getByRole("timer")).toHaveCount(0);
});

test("HU13: al recuperar la última prevista de una sesión antigua permite añadir una extra", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  const [first, second] = routine.items;
  expect((await request.put(`/api/routines/${routine.id}`, {
    data: { ...routine, items: [{ ...first, sets: 1, parameters: { restSeconds: 0 } }, second] },
  })).ok()).toBe(true);
  expect((await request.post("/api/sessions", { data: { routineId: routine.id } })).status()).toBe(201);
  expect((await request.post("/api/sessions/active/sets", {
    data: { itemId: first.id, repetitions: 10, weightKg: 20, rpe: 7 },
  })).status()).toBe(201);

  await page.goto("/#/rutinas/sesion");
  const current = currentExercise(page);
  await expect(current.getByRole("heading", { name: "Sentadilla", exact: true })).toBeVisible();
  await current.getByRole("button", { name: "Añadir una serie más" }).press("Enter");
  await expect(current.getByText("Actual · Serie extra 2")).toBeVisible();
  await saveSeries(page);
  await current.getByRole("button", { name: "Continuar al siguiente ejercicio" }).press("Enter");
  await page.reload();
  await expect(current.getByRole("heading", { name: /^Remo/, level: 3 })).toBeVisible();
  const stored: TrainingSession = await (await request.get("/api/sessions/active")).json();
  expect(stored.performedSets?.map(({ itemId, setNumber }) => [itemId, setNumber]))
    .toEqual([[first.id, 1], [first.id, 2]]);
});

test("HU13: recorre A1, A2, A3 y A4 extra, B1, B2 y B3 y conserva el progreso", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  const [a, b] = routine.items;
  const saved = await request.put(`/api/routines/${routine.id}`, {
    data: { ...routine, items: [
      { ...a, sets: 2, parameters: { restSeconds: 30, rir: 2 } },
      { ...b, sets: 3, parameters: { restSeconds: 0 } },
    ] },
  });
  expect(saved.ok()).toBe(true);
  await page.clock.install();
  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");
  const current = currentExercise(page);
  await expect(current.getByRole("heading", { name: "Sentadilla", exact: true })).toBeVisible();
  await expect(current.getByText("Actual · Serie 1 de 2")).toBeVisible();
  await expect(current.getByText("0 realizadas · 1 pendiente")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Registrar serie/ })).toHaveCount(1);
  await expect(current.getByRole("textbox", { name: /^Repeticiones/ })).toHaveValue("10");
  await expect(current.getByRole("textbox", { name: /^Peso/ })).toHaveValue("");
  await expect(current.getByRole("textbox", { name: /^RPE/ })).toHaveValue("");

  await saveSeries(page);
  await expect(current.getByText("Siguiente: Serie 2 de 2", { exact: false })).toBeVisible();
  await expect(current.getByText("1 realizada · 1 pendiente")).toBeVisible();
  await expect(current.getByRole("button", { name: /^Pausar descanso/ })).toBeVisible();
  await expect(current.getByRole("button", { name: /^Guardar serie/ })).toHaveCount(0);
  await current.getByRole("button", { name: /^Pausar descanso/ }).press("Enter");
  await page.clock.fastForward(31_000);
  await expect(current.getByRole("button", { name: /^Reanudar descanso/ })).toBeVisible();
  await current.getByRole("button", { name: /^Reanudar descanso/ }).press("Enter");
  await page.clock.fastForward(31_000);
  await expect(current.getByText("Actual · Serie 2 de 2")).toBeVisible();
  await expect(current.getByRole("textbox", { name: /^Peso/ })).toHaveValue("40");
  await expect(current.getByRole("textbox", { name: /^RPE/ })).toHaveValue("7");

  await expect(current.getByRole("checkbox")).toHaveCount(0);
  await saveSeries(page);
  const stop = current.getByRole("button", { name: /^Detener descanso/ });
  const add = current.getByRole("button", { name: "Añadir una serie más" });
  const next = current.getByRole("button", { name: "Continuar al siguiente ejercicio" });
  await expect(stop).toBeVisible();
  await expect(next).toHaveCount(0);
  await page.reload();
  await expect(current.getByText("2 realizadas · 0 pendientes")).toBeVisible();
  await expect(stop).toHaveCount(0);
  await add.press("Enter");
  await current.getByRole("button", { name: "Cancelar serie extra" }).press("Enter");
  await expect(next).toBeVisible();
  for (const ordinal of [3, 4]) {
    await add.press("Enter");
    await expect(current.getByText(`Actual · Serie extra ${ordinal}`)).toBeVisible();
    await saveSeries(page);
    await stop.press("Enter");
    await expect(next).toBeVisible();
  }
  await next.press("Enter");
  await expect(current.getByText("Actual · Serie 1 de 3")).toBeVisible();
  await expect(current.getByRole("heading", { name: /Remo/, level: 3 })).toBeFocused();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Añadir una serie más" })).toHaveCount(0);
  await page.reload();
  await expect(current.getByText("Actual · Serie 1 de 3")).toBeVisible();
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Añadir una serie más" })).toHaveCount(0);
  await page.getByRole("link", { name: "Volver a Mis rutinas" }).press("Enter");
  await page.getByRole("link", { name: "Continuar sesión en curso" }).press("Enter");
  for (const ordinal of [1, 2, 3]) {
    await expect(current.getByText(`Actual · Serie ${ordinal} de 3`)).toBeVisible();
    await saveSeries(page);
  }
  await expect(current.getByText("Has llegado al último ejercicio. La sesión sigue en curso.")).toBeVisible();
  await expect(next).toHaveCount(0);
  await expect(add).toBeVisible();
  const stored: TrainingSession = await (await request.get("/api/sessions/active")).json();
  expect(stored.performedSets?.map(({ itemId, setNumber }) => [itemId, setNumber])).toEqual([
    [a.id, 1], [a.id, 2], [a.id, 3], [a.id, 4], [b.id, 1], [b.id, 2], [b.id, 3],
  ]);
});

test("SW-002: muestra una serie omitida y cuenta la serie extra como realizada", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  const [a, b] = routine.items;
  expect((await request.put(`/api/routines/${routine.id}`, {
    data: { ...routine, items: [{ ...a, sets: 3, parameters: { restSeconds: 0, rir: 2 } }, b] },
  })).ok()).toBe(true);
  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");
  const current = currentExercise(page);
  await saveSeries(page);
  await expect(current.getByText("Actual · Serie 2 de 3")).toBeVisible();
  await current.getByRole("button", { name: "Saltar serie", exact: true }).press("Enter");
  await expect(current.getByText("Actual · Serie 3 de 3")).toBeVisible();
  await saveSeries(page);
  await current.getByRole("button", { name: "Añadir una serie más" }).press("Enter");
  await saveSeries(page);
  await expect(current.getByText("3 realizadas (1 extra) · 1 omitida · 0 pendientes")).toBeVisible();
  await current.getByRole("button", { name: "Continuar al siguiente ejercicio" }).press("Enter");
  await expect(current.getByRole("heading", { name: /^Remo/ })).toBeFocused();
  await page.reload();
  const table = page.getByRole("table", { name: /Registro de series de Sentadilla/ });
  await expect(table.getByRole("rowheader")).toHaveText(["1", "2", "3", "4 extra"]);
  const omitted = table.getByRole("row", { name: "2 Omitida" });
  await expect(omitted).toBeVisible();
  await expect(omitted.getByRole("button")).toHaveCount(0);
  const extra = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "4 extra" }) });
  await expect(extra).not.toContainText(/previst/);
  await expect(extra.getByRole("button", { name: "Corregir serie 4 de Sentadilla" })).toBeVisible();
  await expect(page.getByText("3 realizadas (1 extra) · 1 omitida · 0 pendientes")).toBeVisible();
  await current.getByRole("button", { name: "Saltar ejercicio", exact: true }).press("Enter");
  const omittedExercise = current.getByRole("table");
  await expect(omittedExercise.getByRole("rowheader")).toHaveText([`1–${b.sets}`]);
  await expect(omittedExercise.getByRole("cell", { name: "Omitidas" })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(omitted).toBeVisible();
  await expect(extra).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("HU13: una respuesta de avance retrasada conserva una corrección ya confirmada", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  const [a, b] = routine.items;
  expect((await request.put(`/api/routines/${routine.id}`, {
    data: { ...routine, items: [{ ...a, sets: 1, parameters: { restSeconds: 0 } }, b] },
  })).ok()).toBe(true);
  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");
  await saveSeries(page);

  let release!: () => void;
  let observeSnapshot!: () => void;
  const snapshotReady = new Promise<void>(resolve => { observeSnapshot = resolve; });
  const delayed = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/sessions/active/progress", async route => {
    const snapshot = await route.fetch();
    expect(snapshot.ok()).toBe(true);
    observeSnapshot();
    await delayed;
    await route.fulfill({ response: snapshot });
  });
  await currentExercise(page).getByRole("button", { name: "Continuar al siguiente ejercicio" }).click();
  const first = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Sentadilla", exact: true }) });
  try {
    await snapshotReady;
    await first.getByRole("button", { name: "Corregir serie 1 de Sentadilla" }).click();
    const correction = first.getByRole("form", { name: "Corregir serie 1" });
    await correction.getByRole("textbox", { name: /^Peso/ }).fill("45");
    await correction.getByRole("button", { name: /Guardar/ }).click();
    await expect(first.getByRole("table")).toContainText("45 kg");
  } finally {
    release();
  }
  await expect(currentExercise(page).getByRole("heading", { name: /Remo/, level: 3 })).toBeVisible();
  await expect(first.getByRole("table")).toContainText("45 kg");
});

test("HU13: distingue carga, fallo y sesión ausente, y se puede reintentar por teclado", async ({ page }) => {
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/sessions/active", async route => {
    await delayed;
    await route.fulfill({ status: 500, json: { error: "Fallo temporal de prueba" } });
  }, { times: 1 });
  await page.goto("/#/rutinas/sesion");
  try {
    await expect(page.getByRole("status")).toHaveText("Cargando sesión…");
  } finally {
    release();
  }
  await expect(page.getByRole("alert")).toHaveText("No hemos podido recuperar la sesión.");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Volver a Mis rutinas" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Volver a intentar" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("No hay ninguna sesión en curso.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sesión de entrenamiento" })).toBeFocused();
});
