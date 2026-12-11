import { expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Routine } from "../../shared/routines";
import type { TrainingSession } from "../../shared/trainingSessions";
import { test } from "./session-fixture";

test("HU21 · SCRUM-64: muestra la marca anterior, ajusta el objetivo, persiste al reabrir y se aplica en la próxima sesión", async ({ page, request }) => {
  const routines = await (await request.get("/api/routines")).json() as Routine[];
  const routine = routines[0];
  const squatItem = routine.items[0];

  // 1. Completamos una sesión previa para que exista marca registrada en Sentadilla y no en Remo.
  const startRes = await request.post("/api/sessions", { data: { routineId: routine.id } });
  expect(startRes.status()).toBe(201);
  const session = await startRes.json() as TrainingSession;
  for (let index = 0; index < 2; index++) {
    const setRes = await request.post("/api/sessions/active/sets", {
      data: { itemId: squatItem.id, repetitions: 5, weightKg: 80, rpe: 8 },
    });
    expect(setRes.status()).toBe(201);
  }
  const completeRes = await request.post("/api/sessions/active/complete", { data: { sessionId: session.id } });
  expect(completeRes.status()).toBe(200);

  // 2. SCRUM-158: Al abrir el editor, se consulta y muestra la marca anterior junto al editor del objetivo.
  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: `Editar ${routine.name}`, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Editar rutina", exact: true })).toBeVisible();

  const items = page.locator(".routine-form-item");
  const squatRow = items.nth(0);
  const rowRow = items.nth(1);
  await expect(squatRow).toContainText("Última marca");
  await expect(squatRow).toContainText("2 series · 5 reps · 80 kg · RPE 8");
  await expect(rowRow).toContainText("Última marca: sin registros previos");

  // 3. SCRUM-159: Validación de un objetivo de peso inválido y ajuste a nuevos valores válidos.
  const squatWeight = squatRow.getByRole("spinbutton", { name: /^Peso objetivo \(kg\) de Sentadilla/ });
  const rowWeight = rowRow.getByRole("spinbutton", { name: /^Peso objetivo \(kg\) de Remo/ });

  await squatWeight.fill("82.3");
  await page.getByRole("button", { name: "Guardar Cambios", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("0 y 500 kg en pasos de 0,5 kg");
  await expect(squatWeight).toHaveAttribute("aria-invalid", "true");
  await expect(squatWeight).toBeFocused();

  await squatWeight.fill("82.5");
  await rowWeight.fill("0");
  await expect(squatRow).toContainText("Objetivo de peso: 82,5 kg");
  await expect(rowRow).toContainText("Objetivo de peso: Peso corporal");

  // 4. SCRUM-160: Guardar el objetivo actualizado en la rutina.
  await page.getByRole("button", { name: "Guardar Cambios", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Cambios guardados en la rutina." })).toBeVisible();

  const updated = await (await request.get(`/api/routines/${routine.id}`)).json() as Routine;
  expect(updated.items[0].parameters).toMatchObject({ restSeconds: 90, rir: 2, targetWeightKg: 82.5 });
  expect(updated.items[1].parameters).toMatchObject({ restSeconds: 60, targetWeightKg: 0 });

  // 5. SCRUM-161: Recargar y volver a abrir la rutina recuperando los objetivos guardados.
  await page.reload();
  await page.getByRole("button", { name: `Editar ${routine.name}`, exact: true }).click();
  await expect(squatWeight).toHaveValue("82.5");
  await expect(rowWeight).toHaveValue("0");
  await expect(squatRow).toContainText("Objetivo de peso: 82,5 kg");
  await expect(rowRow).toContainText("Objetivo de peso: Peso corporal");

  // 6. Al iniciar una sesión futura con la rutina actualizada, se muestra y propone el peso objetivo.
  await page.getByRole("button", { name: "Volver a Mis rutinas", exact: true }).click();
  await page.getByRole("button", { name: `Iniciar sesión · ${routine.name}`, exact: true }).click();
  await expect(page).toHaveURL(/#\/rutinas\/sesion$/);
  const currentExercise = page.getByRole("region", { name: routine.name }).getByRole("listitem").first();
  await expect(currentExercise).toContainText("Peso objetivo: 82,5 kg");
  await expect(currentExercise.getByRole("form", { name: "Registrar serie 1" })
    .getByRole("textbox", { name: /^Peso/ })).toHaveValue("82,5");
});

test("HU21 · SCRUM-158: si falla el historial se puede seguir editando y reintentar marcas; cumple WCAG y reflow a 320px", async ({ page, request }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];

  // Creamos una sesión previa para comprobar la recuperación al reintentar.
  const started = await (await request.post("/api/sessions", { data: { routineId: routine.id } })).json() as TrainingSession;
  await request.post("/api/sessions/active/sets", {
    data: { itemId: routine.items[0].id, repetitions: 10, weightKg: 60, rpe: 8 },
  });
  await request.post("/api/sessions/active/complete", { data: { sessionId: started.id } });

  let failHistory = true;
  await page.route("**/api/sessions/history", route =>
    failHistory
      ? route.fulfill({ status: 503, json: { error: "Historial no disponible" } })
      : route.continue(),
  );

  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: `Editar ${routine.name}`, exact: true }).click();
  await expect(page.getByText("No se han podido consultar las marcas anteriores.")).toBeVisible();
  await expect(page.locator(".routine-form-item").first()).toContainText("Última marca: no disponible ahora");

  failHistory = false;
  await page.getByRole("button", { name: "Reintentar marcas", exact: true }).click();
  await expect(page.locator(".routine-form-item").first()).toContainText("1 serie · 10 reps · 60 kg · RPE 8");

  // Comprobar reflow sin desbordamiento horizontal a 320px y accesibilidad WCAG AA.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations).toEqual([]);
});
