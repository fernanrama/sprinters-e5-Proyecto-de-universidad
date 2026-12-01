import { expect, type Page, type APIRequestContext } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { TrainingSession } from "../../shared/trainingSessions";
import type { Routine } from "../../shared/routines";
import { test } from "./session-fixture";

// HU03 · SCRUM-126: registro de series realizadas en la sesión activa.

const SETS_URL = "**/api/sessions/active/sets";

async function activeSession(request: APIRequestContext, firstExercise = /Sentadilla/): Promise<TrainingSession> {
  let session: TrainingSession | null = await (await request.get("/api/sessions/active")).json();
  if (!session) {
    const routines: Routine[] = await (await request.get("/api/routines")).json();
    const routine = routines.find(candidate => candidate.name === "Fuerza · cuerpo completo");
    expect(routine, "la rutina de demostración debe existir").toBeTruthy();
    const exercises = (await (await request.get("/api/exercises")).json()) as { id: string; name: string }[];
    const first = exercises.find(exercise => firstExercise.test(exercise.name));
    const ordered = [...routine!.items].sort((a, b) => Number(b.exerciseId === first?.id) - Number(a.exerciseId === first?.id));
    const updated = await request.put(`/api/routines/${routine!.id}`, {
      data: { ...routine, items: ordered.map(({ parameters, ...item }) => ({ ...item, parameters: { ...parameters, restSeconds: 0 } })) },
    });
    expect(updated.status()).toBe(200);
    const response = await request.post("/api/sessions", { data: { routineId: routine!.id } });
    expect(response.status()).toBe(201);
    session = await response.json();
  }
  return session!;
}

function exercise(page: Page, name: RegExp) {
  return page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name }) });
}

function setsOf(session: TrainingSession, exerciseName: RegExp) {
  const item = session.routine.items.find(candidate => exerciseName.test(candidate.exerciseName));
  expect(item, "la sesión debe incluir el ejercicio").toBeTruthy();
  return { item: item!, count: (session.performedSets ?? []).filter(set => set.itemId === item!.id).length };
}

async function openSession(page: Page) {
  await page.goto("/#/rutinas/sesion");
  await expect(page.getByRole("heading", { name: "Sesión de entrenamiento" })).toBeVisible();
}

test.describe("HU03 · Registrar una serie realizada", () => {
  test("guarda una serie distinta de lo previsto, la muestra sin recargar y se conserva al recargar", async ({ page, request }) => {
    const session = await activeSession(request);
    const { item, count } = setsOf(session, /Sentadilla/);
    await openSession(page);
    // Marca en la ventana: si la página se recargara, desaparecería.
    await page.evaluate(() => { (window as unknown as { hu03NoReload: boolean }).hu03NoReload = true; });

    const squat = exercise(page, /Sentadilla/);
    await expect(squat.getByRole("heading", { name: `Registrar serie ${count + 1}` })).toBeVisible();
    await squat.getByRole("textbox", { name: "Repeticiones de Sentadilla" }).fill("8");
    await squat.getByRole("textbox", { name: "Peso (kg) de Sentadilla" }).fill("62,5");
    await squat.getByRole("textbox", { name: "RPE de Sentadilla" }).fill("9");
    const [response] = await Promise.all([
      page.waitForResponse(res => res.url().endsWith("/api/sessions/active/sets") && res.request().method() === "POST"),
      squat.getByRole("button", { name: "Guardar serie de Sentadilla" }).click(),
    ]);
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).toMatchObject({ itemId: item.id, repetitions: 8, weightKg: 62.5, rpe: 9 });

    const table = squat.getByRole("table", { name: /Registro de series de Sentadilla/ });
    await expect(squat.getByText(new RegExp(`${count + 1} realizadas? ·`))).toBeVisible();
    const row = table.getByRole("row").filter({ has: page.getByRole("rowheader", { name: String(count + 1), exact: true }) });
    await expect(row).toContainText("8 (previstas 10)");
    await expect(row).toContainText("2 menos");
    await expect(row).toContainText("62,5 kg");
    await expect(row).toContainText("RPE 9 (≈ RIR 1) Previsto: RIR 2 (≈ RPE 8)");
    await expect(page.locator(".performed-set-status"))
      .toHaveText(`Serie ${count + 1} de Sentadilla guardada: 8 repeticiones, 62,5 kg, RPE 9 (≈ RIR 1).`);
    await expect(squat.getByRole("heading", { name: `Registrar serie ${count + 2}` })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { hu03NoReload?: boolean }).hu03NoReload)).toBe(true);
    // El resto de la sesión no cambia: siguen siendo dos ejercicios.
    await expect(page.getByRole("listitem")).toHaveCount(2);

    const axe = await new AxeBuilder({ page }).include(".performed-sets").include(".performed-set-form")
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(axe.violations.map(({ id, nodes }) => ({ id, html: nodes.map(node => node.html) }))).toEqual([]);

    await page.reload();
    await expect(row).toContainText("8 (previstas 10)");
    await expect(row).toContainText("62,5 kg");
    const stored: TrainingSession = await (await request.get("/api/sessions/active")).json();
    expect(setsOf(stored, /Sentadilla/).count).toBe(count + 1);
  });

  test("la validación impide enviar valores vacíos, negativos o fuera de rango", async ({ page, request }) => {
    await activeSession(request, /Sentadilla/);
    await openSession(page);
    let posts = 0;
    page.on("request", req => { if (req.method() === "POST" && req.url().endsWith("/api/sessions/active/sets")) posts++; });

    const row = exercise(page, /Sentadilla/);
    const reps = row.getByRole("textbox", { name: /^Repeticiones de Sentadilla/ });
    const weight = row.getByRole("textbox", { name: /^Peso \(kg\) de Sentadilla/ });
    const rpe = row.getByRole("textbox", { name: /^RPE de Sentadilla/ });
    const save = row.getByRole("button", { name: /^Guardar serie de Sentadilla/ });

    const cases: [string, string, string, string[]][] = [
      ["", "", "", ["Indica cuántas repeticiones has hecho.", "Indica el peso. Escribe 0 si usas tu peso corporal.", "Indica el RPE (esfuerzo percibido)."]],
      ["-3", "-5", "-1", ["Las repeticiones no pueden ser negativas.", "El peso no puede ser negativo.", "El RPE no puede ser negativo."]],
      ["0", "501", "11", ["Las repeticiones deben estar entre 1 y 100.", "El peso debe estar entre 0 y 500 kg.", "El RPE debe estar entre 1 y 10."]],
      ["8,5", "60,3", "7,3", ["Las repeticiones deben ser un número entero.", "El peso debe ir en pasos de 0,5 kg.", "El RPE debe ir en pasos de 0,5."]],
      ["doce", "x", "?", ["Las repeticiones deben ser un número.", "El peso debe ser un número.", "El RPE debe ser un número."]],
    ];
    for (const [r, w, e, messages] of cases) {
      await reps.fill(r);
      await weight.fill(w);
      await rpe.fill(e);
      await save.click();
      for (const [input, message] of [[reps, messages[0]], [weight, messages[1]], [rpe, messages[2]]] as const) {
        await expect(input).toHaveAttribute("aria-invalid", "true");
        await expect(input).toHaveAccessibleDescription(new RegExp(`^${message.replace(/[.()]/g, "\\$&")}`));
      }
      await expect(reps).toBeFocused();
    }

    // Corregir un campo retira su error; el resto se mantiene hasta volver a guardar.
    await reps.fill("12");
    await expect(reps).not.toHaveAttribute("aria-invalid", "true");
    await expect(weight).toHaveAttribute("aria-invalid", "true");
    await save.press("Enter");
    await expect(weight).toBeFocused();
    expect(posts).toBe(0);
  });

  test("avisa claramente si falla la conexión y permite reintentar sin perder los datos", async ({ page, request }) => {
    const { count } = setsOf(await activeSession(request, /Remo/), /Remo/);
    let mode: "abort" | "error" | "pass" = "abort";
    await page.route(SETS_URL, route => {
      if (mode === "abort") return route.abort("internetdisconnected");
      if (mode === "error") return route.fulfill({ status: 500, json: { error: "No se pudo guardar o recuperar la sesión. Inténtalo de nuevo." } });
      return route.continue();
    });
    await openSession(page);
    const row = exercise(page, /Remo/);
    await row.getByRole("textbox", { name: /^Repeticiones de Remo/ }).fill("10");
    await row.getByRole("textbox", { name: /^Peso \(kg\) de Remo/ }).fill("0");
    await row.getByRole("textbox", { name: /^RPE de Remo/ }).fill("7,5");
    await row.getByRole("button", { name: /^Guardar serie de Remo/ }).click();

    const alert = row.getByRole("alert");
    await expect(alert).toContainText("No se puede conectar con el servidor y no se ha podido confirmar el guardado");
    await expect(row.getByRole("rowheader", { name: String(count + 1), exact: true })).toHaveCount(0);
    await expect(row.getByRole("textbox", { name: /^RPE de Remo/ })).toHaveValue("7,5");

    mode = "error";
    const retry = row.getByRole("button", { name: /^Reintentar guardar serie de Remo/ });
    await retry.click();
    await expect(alert).toContainText("No se ha podido confirmar el guardado. Reintenta con los mismos datos.");

    mode = "pass";
    await retry.click();
    await expect(row.getByRole("alert")).toHaveCount(0);
    const saved = row.getByRole("row").filter({ has: page.getByRole("rowheader", { name: String(count + 1), exact: true }) });
    await expect(saved).toContainText("10 (previstas 12)");
    await expect(saved).toContainText("2 menos");
    await expect(saved).toContainText("Peso corporal");
    await expect(saved).toContainText("7,5");
    await expect(row.getByRole("heading", { name: /Remo/, level: 3 })).toBeFocused();
  });

  test("si se pierde la respuesta tras guardar, reintentar no duplica la serie", async ({ page, request }) => {
    const { item, count } = setsOf(await activeSession(request), /Sentadilla/);
    let loseResponse = true;
    await page.route(SETS_URL, async route => {
      if (!loseResponse) return route.continue();
      // El servidor guarda la serie, pero la respuesta no llega al navegador.
      await route.fetch();
      return route.abort("internetdisconnected");
    });
    await openSession(page);
    const row = exercise(page, /Sentadilla/);
    await row.getByRole("textbox", { name: /^Repeticiones de Sentadilla/ }).fill("6");
    await row.getByRole("textbox", { name: "Peso (kg) de Sentadilla" }).fill("70");
    await row.getByRole("textbox", { name: /^RPE de Sentadilla/ }).fill("9,5");
    await row.getByRole("button", { name: /^Guardar serie de Sentadilla/ }).click();
    await expect(row.getByRole("alert")).toContainText("no se ha podido confirmar el guardado");
    await expect(row.getByRole("rowheader", { name: String(count + 1), exact: true })).toHaveCount(0);

    loseResponse = false;
    await row.getByRole("button", { name: /^Reintentar guardar serie de Sentadilla/ }).click();
    await expect(row.getByRole("alert")).toHaveCount(0);
    await expect(page.locator(".performed-set-status")).toContainText(`La serie ${count + 1} de Sentadilla ya se había guardado`);
    await expect(page.locator(".performed-set-status")).toContainText("RPE 9,5 (≈ RIR 0,5)");
    await expect(row.getByRole("rowheader", { name: String(count + 1), exact: true })).toHaveCount(1);
    await expect(row.getByRole("rowheader", { name: String(count + 2), exact: true })).toHaveCount(0);
    const stored = ((await (await request.get("/api/sessions/active")).json()) as TrainingSession).performedSets ?? [];
    expect(stored.filter(set => set.itemId === item.id)).toHaveLength(count + 1);
  });

  test("con series registradas no hay desbordamiento horizontal en 320 y 390 px", async ({ page, request }) => {
    const { item, count } = setsOf(await activeSession(request), /Sentadilla/);
    if (!count) {
      const created = await request.post("/api/sessions/active/sets", { data: { itemId: item.id, repetitions: 10, weightKg: 60, rpe: 8 } });
      expect(created.status()).toBe(201);
    }
    await openSession(page);
    await expect(page.getByRole("table").first()).toBeVisible();
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      for (const control of await page.locator(".performed-set-form :is(input, button)").all()) {
        expect((await control.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      }
    }
  });
});
