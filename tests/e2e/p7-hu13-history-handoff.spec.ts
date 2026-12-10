import { expect, type Locator, type Page } from "@playwright/test";
import type { Routine } from "../../shared/routines";
import type { CompletedTrainingSession } from "../../shared/trainingSessions";
import { test } from "./session-fixture";

async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let n = 0; n < 36; n++) {
    if (await target.evaluate(element => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused({ timeout: 500 });
}

async function activate(page: Page, target: Locator) {
  await tabTo(page, target);
  await expect(target).toBeEnabled();
  await page.keyboard.press("Enter");
}

async function enterText(page: Page, target: Locator, text: string) {
  await tabTo(page, target);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(text);
  await expect(target).toHaveValue(text);
}

test("HU13 a historial: teclado, omisión, extra y confirmación conservan los ordinales", async ({ browserName, page, request }) => {
  const routines = await request.get("/api/routines");
  expect(routines.ok()).toBe(true);
  const [routine] = await routines.json() as Routine[];
  const [a, b] = routine.items;
  const updated = await request.put("/api/routines/" + routine.id, {
    data: { ...routine, items: [
      { ...a, sets: 3, parameters: { restSeconds: 0, rir: 2 } },
      { ...b, sets: 1, parameters: { restSeconds: 0 } },
    ] },
  });
  expect(updated.ok()).toBe(true);

  await page.goto("/#/rutinas");
  await activate(page, page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }));
  const current = page.locator(".training-exercises [aria-current=step]");
  const squat = current.getByRole("heading", { name: "Sentadilla", exact: true });
  const row = current.getByRole("heading", { name: /^Remo/ });
  const form = current.getByRole("form", { name: /Registrar serie/ });
  async function save(weight: string) {
    await enterText(page, form.getByRole("textbox", { name: /^Peso/ }), weight);
    await enterText(page, form.getByRole("textbox", { name: /^RPE/ }), "7");
    await activate(page, form.getByRole("button", { name: /^Guardar serie/ }));
  }

  await expect(current.getByText("Actual · Serie 1 de 3")).toBeVisible();
  await save("40");
  await expect(current.getByText("Actual · Serie 2 de 3")).toBeVisible();
  await expect(squat).toBeFocused();
  await activate(page, current.getByRole("button", { name: "Saltar serie", exact: true }));
  await expect(current.getByText("Actual · Serie 3 de 3")).toBeVisible();
  await expect(squat).toBeFocused();

  await save("45");
  await expect(current.getByText("Fin de las series previstas", { exact: true })).toBeVisible();
  await expect(squat).toBeFocused();
  await activate(page, current.getByRole("button", { name: "Añadir una serie más" }));
  await expect(current.getByText(/Actual · Serie extra 4/)).toBeVisible();
  await expect(squat).toBeFocused();
  await save("50");
  await expect(current.getByText("3 realizadas (1 extra) · 1 omitida · 0 pendientes")).toBeVisible();
  await expect(squat).toBeFocused();
  await activate(page, current.getByRole("button", { name: "Continuar al siguiente ejercicio" }));
  await expect(row).toBeFocused();
  await expect(current.getByText("Actual · Serie 1 de 1")).toBeVisible();

  const finish = page.getByRole("button", { name: "Finalizar Entrenamiento" });
  const dialog = page.getByRole("dialog", { name: "¿Finalizar entrenamiento?" });
  const cancel = dialog.getByRole("button", { name: "Seguir entrenando" });
  await activate(page, finish);
  await expect(cancel).toBeFocused();
  await activate(page, cancel);
  await expect(dialog).toHaveCount(0);
  await expect(finish).toBeFocused();
  await expect(row).toBeVisible();
  expect(await (await request.get("/api/sessions/history")).json()).toEqual([]);

  await activate(page, finish);
  await activate(page, dialog.getByRole("button", { name: "Sí, finalizar entrenamiento" }));
  await expect(page.getByRole("heading", { name: "Entrenamiento finalizado" })).toBeVisible();
  await expect(page.getByText("3 series registradas.", { exact: true })).toBeVisible();

  await activate(page, page.getByRole("link", { name: "Historial", exact: true }));
  await expect(page.getByRole("heading", { name: "Historial de entrenamientos" })).toBeVisible();
  const detail = page.getByRole("link", { name: "Ver detalle", exact: true });
  // El WebKit local no tabula este enlace de HU17. Sí se llega al propio Historial con Tab.
  if (browserName === "webkit") await detail.press("Enter");
  else await activate(page, detail);
  await expect(page.getByRole("heading", { name: "Detalle de la sesión" })).toBeVisible();
  const squatHistory = page.getByRole("region", { name: "Sentadilla", exact: true });
  await expect(squatHistory.getByRole("listitem")).toHaveText([
    /Serie 1: \d+ repeticiones, 40 kg/,
    /Serie 3: \d+ repeticiones, 45 kg/,
    /Serie 4: \d+ repeticiones, 50 kg/,
  ]);
  await expect(page.getByRole("region", { name: /^Remo/ }))
    .toContainText("No se registraron series para este ejercicio");

  const historyResponse = await request.get("/api/sessions/history");
  expect(historyResponse.ok()).toBe(true);
  const history = await historyResponse.json() as CompletedTrainingSession[];
  expect(history).toHaveLength(1);
  expect(history[0].skippedSets).toEqual([{ itemId: a.id, setNumber: 2 }]);
  expect(history[0].performedSets?.map(({ itemId, setNumber, weightKg }) => [itemId, setNumber, weightKg])).toEqual([
    [a.id, 1, 40], [a.id, 3, 45], [a.id, 4, 50],
  ]);
});

test("HU13: no se puede finalizar hasta confirmar la omisión en curso", async ({ page, request }) => {
  const routines = await request.get("/api/routines");
  expect(routines.ok()).toBe(true);
  const [routine] = await routines.json() as Routine[];
  await page.goto("/#/rutinas");
  await activate(page, page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }));

  const current = page.locator(".training-exercises [aria-current=step]");
  const skip = current.getByRole("button", { name: "Saltar serie", exact: true });
  const finish = page.getByRole("button", { name: "Finalizar Entrenamiento" });
  const dialog = page.getByRole("dialog", { name: "¿Finalizar entrenamiento?" });
  let intercept!: () => void;
  let release!: () => void;
  const intercepted = new Promise<void>(resolve => { intercept = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/sessions/active/progress", async route => {
    intercept();
    await gate;
    await route.continue();
  });
  try {
    await activate(page, skip);
    await intercepted;
    await expect(finish).toBeDisabled({ timeout: 1_000 });
    await tabTo(page, finish);
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);
    expect(await (await request.get("/api/sessions/history")).json()).toEqual([]);
  } finally {
    release();
  }

  await expect(current.getByText("Actual · Serie 2 de " + routine.items[0].sets)).toBeVisible();
  await expect(current.getByRole("heading", { name: "Sentadilla", exact: true })).toBeFocused();
  await activate(page, finish);
  await activate(page, dialog.getByRole("button", { name: "Sí, finalizar entrenamiento" }));
  await expect(page.getByRole("heading", { name: "Entrenamiento finalizado" })).toBeVisible();
  const history = await (await request.get("/api/sessions/history")).json() as CompletedTrainingSession[];
  expect(history).toHaveLength(1);
  expect(history[0].skippedSets).toEqual([{ itemId: routine.items[0].id, setNumber: 1 }]);
  expect(history[0].performedSets ?? []).toEqual([]);
});
