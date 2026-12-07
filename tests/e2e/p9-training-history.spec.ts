import { expect } from "@playwright/test";
import type { Routine } from "../../shared/routines";
import type { CompletedTrainingSession, TrainingSession } from "../../shared/trainingSessions";
import { test } from "./session-fixture";

test("SCRUM-135/136: abre el historial desde el menú y ordena sesiones por finalización", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];

  async function completeSession(): Promise<CompletedTrainingSession> {
    const startResponse = await request.post("/api/sessions", { data: { routineId: routine.id } });
    expect(startResponse.status()).toBe(201);
    const started = await startResponse.json() as TrainingSession;

    const completeResponse = await request.post("/api/sessions/active/complete", {
      data: { sessionId: started.id },
    });
    expect(completeResponse.ok()).toBe(true);
    return await completeResponse.json() as CompletedTrainingSession;
  }

  const earlier = await completeSession();
  await new Promise(resolve => setTimeout(resolve, 1_100));
  const later = await completeSession();
  expect(Date.parse(later.completedAt)).toBeGreaterThan(Date.parse(earlier.completedAt));

  await page.goto("/#/catalogo");
  await page.getByRole("link", { name: "Historial", exact: true }).click();
  await expect(page).toHaveURL(/#\/historial$/);
  await expect(page.getByRole("heading", { name: "Historial de entrenamientos", level: 1 })).toBeFocused();
  await expect(page.getByRole("link", { name: "Historial", exact: true })).toHaveAttribute("aria-current", "page");

  const history = page.getByRole("region", { name: "Entrenamientos realizados" });
  await expect(history.getByRole("heading", { name: routine.name, exact: true })).toHaveCount(2);
  const listedDates = await history.locator("time").evaluateAll(elements =>
    elements.map(element => (element as HTMLTimeElement).dateTime));
  expect(listedDates).toEqual([later.completedAt, earlier.completedAt]);
});

test("HU19: agrupa y muestra el volumen de las sesiones por semana y por mes", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];

  async function completeSession(repetitions: number, weightKg: number) {
    const startResponse = await request.post("/api/sessions", { data: { routineId: routine.id } });
    expect(startResponse.status()).toBe(201);
    const started = await startResponse.json() as TrainingSession;

    const setResponse = await request.post("/api/sessions/active/sets", {
      data: { itemId: started.routine.items[0].id, repetitions, weightKg, rpe: 8 },
    });
    expect(setResponse.status()).toBe(201);
    const completeResponse = await request.post("/api/sessions/active/complete", {
      data: { sessionId: started.id },
    });
    expect(completeResponse.ok()).toBe(true);
  }

  await completeSession(4, 5);
  await completeSession(2, 10);

  await page.goto("/#/historial");
  await expect(page.getByRole("heading", { name: "Evolución de la carga" })).toBeVisible();
  await expect(page.getByText(/Volumen = suma del peso \(kg\) multiplicado por las repeticiones/)).toBeVisible();
  const periodControl = page.getByLabel("Agrupar por");
  const weeklyChart = page.getByRole("list", { name: "Volumen total por semana" });
  await expect(weeklyChart.getByRole("listitem")).toHaveCount(1);
  await expect(weeklyChart.getByRole("listitem")).toHaveAccessibleName(/40 kg.*2 sesiones/);

  await periodControl.selectOption("month");
  const monthlyChart = page.getByRole("list", { name: "Volumen total por mes" });
  await expect(monthlyChart.getByRole("listitem")).toHaveCount(1);
  await expect(monthlyChart.getByRole("listitem")).toHaveAccessibleName(/40 kg.*2 sesiones/);
});
