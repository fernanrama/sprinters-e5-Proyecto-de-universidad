import { expect, type Page, type APIRequestContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { PerformedSet } from "../../shared/performedSets";
import type { TrainingSession } from "../../shared/trainingSessions";
import { test } from "./session-fixture";

// HU14 · SCRUM-57: corregir una serie registrada.
// Cada prueba registra su propia serie por la API y trabaja sobre ella.

const CORRECT_URL = "**/api/sessions/active/sets/*";

async function activeSession(request: APIRequestContext): Promise<TrainingSession> {
  let session: TrainingSession | null = await (await request.get("/api/sessions/active")).json();
  if (!session) {
    const routines: { id: string; name: string }[] = await (await request.get("/api/routines")).json();
    const routine = routines.find(candidate => candidate.name === "Fuerza · cuerpo completo");
    expect(routine, "la rutina de demostración debe existir").toBeTruthy();
    const response = await request.post("/api/sessions", { data: { routineId: routine!.id } });
    expect(response.status()).toBe(201);
    session = await response.json();
  }
  return session!;
}

/** Registra por la API una serie con valores equivocados y devuelve la serie guardada. */
async function wrongSet(request: APIRequestContext, exerciseName: RegExp): Promise<PerformedSet> {
  const session = await activeSession(request);
  const item = session.routine.items.find(candidate => exerciseName.test(candidate.exerciseName));
  expect(item, "la sesión debe incluir el ejercicio").toBeTruthy();
  const response = await request.post("/api/sessions/active/sets", {
    data: { itemId: item!.id, repetitions: 80, weightKg: 6, rpe: 8 },
  });
  expect(response.status()).toBe(201);
  return response.json();
}

async function storedSet(request: APIRequestContext, id: string) {
  const session: TrainingSession = await (await request.get("/api/sessions/active")).json();
  return { set: session.performedSets?.find(set => set.id === id), total: session.performedSets?.length ?? 0 };
}

function exercise(page: Page, name: RegExp) {
  return page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name }) });
}

async function openSession(page: Page) {
  await page.goto("/#/rutinas/sesion");
  await expect(page.getByRole("heading", { name: "Sesión de entrenamiento" })).toBeVisible();
}

test.describe("HU14 · Corregir una serie registrada", () => {
  test("al corregir una serie, el valor nuevo sustituye al anterior sin recargar y se conserva", async ({ page, request }) => {
    const wrong = await wrongSet(request, /Sentadilla/);
    const { total } = await storedSet(request, wrong.id);
    await openSession(page);
    const row = exercise(page, /Sentadilla/);
    const n = wrong.setNumber;
    const setRow = row.getByRole("row").filter({ has: page.getByRole("rowheader", { name: String(n), exact: true }) });
    await expect(setRow).toContainText("80");

    const open = row.getByRole("button", { name: `Corregir serie ${n} de Sentadilla` });
    await open.click();
    await expect(open).toHaveAttribute("aria-expanded", "true");
    const form = row.getByRole("form", { name: `Corregir serie ${n}` });
    const reps = form.getByRole("textbox", { name: `Repeticiones de la serie ${n} de Sentadilla` });
    await expect(reps).toBeFocused();
    await expect(reps).toHaveValue("80");
    await expect(form.getByRole("textbox", { name: `Peso (kg) de la serie ${n} de Sentadilla` })).toHaveValue("6");
    expect((await new AxeBuilder({ page }).include(".performed-set-edit").analyze()).violations).toEqual([]);

    await reps.fill("8");
    await form.getByRole("textbox", { name: `Peso (kg) de la serie ${n} de Sentadilla` }).fill("60");
    await form.getByRole("textbox", { name: `RPE de la serie ${n} de Sentadilla` }).fill("8,5");
    await form.getByRole("button", { name: `Guardar corrección de la serie ${n} de Sentadilla` }).click();

    await expect(form).toHaveCount(0);
    await expect(setRow).toContainText("8 (previstas 10)");
    await expect(setRow).toContainText("60 kg");
    await expect(setRow).toContainText("8,5");
    await expect(setRow).not.toContainText("80");
    await expect(setRow).toContainText("Corregida");
    await expect(row.locator(".performed-set-correction-status"))
      .toHaveText(`Serie ${n} de Sentadilla corregida: 8 repeticiones, 60 kg, RPE 8,5 (≈ RIR 1,5).`);
    await expect(open).toBeFocused();

    const stored = await storedSet(request, wrong.id);
    expect(stored.total, "no se crean series nuevas").toBe(total);
    expect(stored.set).toMatchObject({ id: wrong.id, setNumber: n, repetitions: 8, weightKg: 60, rpe: 8.5 });

    await page.reload();
    await expect(exercise(page, /Sentadilla/).getByRole("row")
      .filter({ has: page.getByRole("rowheader", { name: String(n), exact: true }) })).toContainText("8 (previstas 10)");
  });

  test("la corrección valida los valores y se puede cancelar con el botón o con Escape", async ({ page, request }) => {
    const wrong = await wrongSet(request, /Remo/);
    const n = wrong.setNumber;
    let requests = 0;
    await page.route(CORRECT_URL, route => {
      if (route.request().method() === "PUT") requests += 1;
      return route.continue();
    });
    await openSession(page);
    const row = exercise(page, /Remo/);
    const open = row.getByRole("button", { name: `Corregir serie ${n} de Remo con mancuerna` });

    await open.click();
    const form = row.getByRole("form", { name: `Corregir serie ${n}` });
    const reps = form.getByRole("textbox", { name: `Repeticiones de la serie ${n} de Remo con mancuerna` });
    const weight = form.getByRole("textbox", { name: `Peso (kg) de la serie ${n} de Remo con mancuerna` });
    await reps.fill("");
    await weight.fill("-5");
    await form.getByRole("button", { name: /^Guardar corrección/ }).click();
    await expect(form.getByText("Indica cuántas repeticiones has hecho.")).toBeVisible();
    await expect(form.getByText("El peso no puede ser negativo.")).toBeVisible();
    await expect(reps).toBeFocused();
    await expect(reps).toHaveAttribute("aria-invalid", "true");
    expect(requests, "no se envía una corrección no válida").toBe(0);

    await form.getByRole("button", { name: /^Cancelar corrección/ }).click();
    await expect(form).toHaveCount(0);
    await expect(open).toBeFocused();

    await open.click();
    await expect(form.getByRole("textbox", { name: `Repeticiones de la serie ${n} de Remo con mancuerna` })).toHaveValue("80");
    await page.keyboard.press("Escape");
    await expect(form).toHaveCount(0);
    await expect(open).toBeFocused();

    expect(requests).toBe(0);
    expect((await storedSet(request, wrong.id)).set).toMatchObject({ repetitions: 80, weightKg: 6, rpe: 8 });
  });

  test("avisa si falla la conexión al corregir y el reintento guarda sin duplicar", async ({ page, request }) => {
    const wrong = await wrongSet(request, /Remo/);
    const { total } = await storedSet(request, wrong.id);
    const n = wrong.setNumber;
    let mode: "lose-response" | "pass" = "lose-response";
    await page.route(CORRECT_URL, async route => {
      if (route.request().method() !== "PUT" || mode === "pass") return route.continue();
      // El servidor guarda la corrección, pero la respuesta no llega al navegador.
      await route.fetch();
      return route.abort("internetdisconnected");
    });
    await openSession(page);
    const row = exercise(page, /Remo/);
    await row.getByRole("button", { name: `Corregir serie ${n} de Remo con mancuerna` }).click();
    const form = row.getByRole("form", { name: `Corregir serie ${n}` });
    await form.getByRole("textbox", { name: `Repeticiones de la serie ${n} de Remo con mancuerna` }).fill("12");
    await form.getByRole("textbox", { name: `Peso (kg) de la serie ${n} de Remo con mancuerna` }).fill("20");
    await form.getByRole("button", { name: /^Guardar corrección/ }).click();

    await expect(form.getByRole("alert")).toContainText("No se puede conectar con el servidor y no se ha podido confirmar la corrección");
    await expect(form.getByRole("textbox", { name: `Peso (kg) de la serie ${n} de Remo con mancuerna` })).toHaveValue("20");

    mode = "pass";
    await form.getByRole("button", { name: /^Reintentar corrección/ }).click();
    await expect(form).toHaveCount(0);
    const setRow = row.getByRole("row").filter({ has: page.getByRole("rowheader", { name: String(n), exact: true }) });
    await expect(setRow).toContainText("12 (previstas 12)");
    await expect(setRow).toContainText("20 kg");
    const stored = await storedSet(request, wrong.id);
    expect(stored.total).toBe(total);
    expect(stored.set).toMatchObject({ repetitions: 12, weightKg: 20, rpe: 8 });
  });

  test("en móvil los botones de corrección quedan bajo la tabla y no hay desbordamiento", async ({ page, request }) => {
    const wrong = await wrongSet(request, /Sentadilla/);
    const n = wrong.setNumber;
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await openSession(page);
      const row = exercise(page, /Sentadilla/);
      const open = row.getByRole("button", { name: `Corregir serie ${n} de Sentadilla` });
      await expect(open).toBeVisible();
      await expect(open).toHaveCount(1);
      expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await open.click();
      await expect(row.getByRole("form", { name: `Corregir serie ${n}` })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sin scroll horizontal a ${width} px`).toBeLessThanOrEqual(0);
      await page.keyboard.press("Escape");
      await expect(open).toBeFocused();
    }
  });
});
