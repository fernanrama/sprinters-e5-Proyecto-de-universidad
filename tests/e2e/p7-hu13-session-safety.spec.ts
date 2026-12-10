import { expect } from "@playwright/test";
import { test } from "./session-fixture";

test("HU13: no finaliza con una serie pendiente ni con el resultado sin confirmar", async ({ page, request }) => {
  let release!: () => void;
  let entered!: () => void;
  let attempts = 0;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const firstSave = new Promise<void>(resolve => { entered = resolve; });
  await page.route("**/api/sessions/active/sets", async route => {
    if (++attempts !== 1) return route.continue();
    entered();
    await gate;
    await route.abort("failed");
  });
  await page.goto("/#/rutinas");
  await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");
  const form = page.getByRole("form", { name: /Registrar serie/ });
  await form.getByRole("textbox", { name: /^Peso/ }).fill("40");
  await form.getByRole("textbox", { name: /^RPE/ }).fill("7");
  await form.getByRole("button", { name: /^Guardar serie/ }).press("Enter");
  const finish = page.getByRole("button", { name: "Finalizar Entrenamiento" });
  try {
    await firstSave;
    await expect(finish).toBeDisabled({ timeout: 1500 });
    await finish.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByRole("alert")).toContainText("no se ha podido confirmar");
  await expect(finish).toBeDisabled();
  await form.getByRole("button", { name: /^Reintentar guardar serie/ }).press("Enter");
  await expect(page.getByRole("status").filter({ hasText: /Serie 1.*guardada/ })).toBeVisible();
  await expect(finish).toBeEnabled();
  await finish.press("Enter");
  await page.getByRole("button", { name: "Sí, finalizar entrenamiento" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Entrenamiento finalizado" })).toBeVisible();
  const history = await (await request.get("/api/sessions/history")).json();
  expect(history).toHaveLength(1);
  expect(history[0].performedSets).toMatchObject([{ setNumber: 1, weightKg: 40 }]);
});

for (const action of ["Saltar serie", "Guardar serie"] as const) {
  test(`HU13: ofrece recuperar la sesión cerrada desde otra pestaña al usar ${action}`, async ({ page, request }) => {
    await page.goto("/#/rutinas");
    await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");
    const form = page.getByRole("form", { name: /Registrar serie/ });
    await expect(form).toBeVisible();
    const session = await (await request.get("/api/sessions/active")).json();
    expect((await request.post("/api/sessions/active/complete", { data: { sessionId: session.id } })).ok()).toBe(true);
    if (action === "Guardar serie") {
      await form.getByRole("textbox", { name: /^Peso/ }).fill("40");
      await form.getByRole("textbox", { name: /^RPE/ }).fill("7");
    }
    await form.getByRole("button", { name: new RegExp(`^${action}`) }).press("Enter");
    const recover = page.getByRole("button", { name: "Recuperar progreso" });
    await expect(recover).toBeVisible({ timeout: 1500 });
    await recover.press("Enter");
    await expect(page.getByText("No hay ninguna sesión en curso.")).toBeVisible();
  });
}
