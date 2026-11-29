import { test, expect, type Page } from "@playwright/test";
import type { Exercise } from "../../shared/exercises";
import type { Routine } from "../../shared/routines";

// Recoge errores de consola y respuestas fallidas para que la prueba los muestre.
function watchProblems(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", error => problems.push(`pageerror: ${error.message}`));
  page.on("console", message => { if (message.type() === "error") problems.push(`console: ${message.text()}`); });
  page.on("response", response => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`); });
  return problems;
}

test("la API publicada responde con la versión esperada", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.ok()).toBe(true);
  const health = await response.json();
  expect(health.status).toBe("ok");
  if (process.env.EXPECTED_COMMIT) expect(health.version).toBe(process.env.EXPECTED_COMMIT);
});

test("el catálogo muestra todos los ejercicios con imagen", async ({ page, request }) => {
  const exercises: Exercise[] = await (await request.get("/api/exercises")).json();
  expect(exercises.length).toBeGreaterThan(0);
  const problems = watchProblems(page);
  await page.goto("/#/catalogo");
  await expect(page.getByRole("heading", { name: "Catálogo de Ejercicios" })).toBeVisible();
  await expect(page.locator(".catalog > li")).toHaveCount(exercises.length);
  const firstImage = page.locator(".catalog > li img").first();
  await expect.poll(() => firstImage.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  expect(problems).toEqual([]);
});

test("Mis rutinas muestra el aviso de demo, las rutinas y las próximas sesiones", async ({ page, request }) => {
  const routines: Routine[] = await (await request.get("/api/routines")).json();
  expect(routines.length).toBeGreaterThan(0);
  const problems = watchProblems(page);
  await page.goto("/#/rutinas");
  await expect(page.getByRole("note")).toContainText("Demo pública");
  // Las rutinas programadas aparecen en «Próximas sesiones» y el resto en la lista general.
  for (const routine of routines) {
    await expect(page.getByText(routine.name, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Próximas sesiones programadas" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Cambiar fecha" }).first()).toBeVisible();
  expect(problems).toEqual([]);
});
