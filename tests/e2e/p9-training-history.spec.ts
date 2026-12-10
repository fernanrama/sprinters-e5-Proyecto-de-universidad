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

test("HU17: abre desde el historial el detalle de cada sesión con sus series agrupadas", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  const [firstItem, secondItem] = routine.items;

  async function completeSession(sets: Array<{
    itemId: string; repetitions: number; weightKg: number; rpe?: number;
  }>) {
    const startResponse = await request.post("/api/sessions", { data: { routineId: routine.id } });
    expect(startResponse.status()).toBe(201);
    const started = await startResponse.json() as TrainingSession;

    for (const set of sets) {
      const response = await request.post("/api/sessions/active/sets", { data: set });
      expect(response.status()).toBe(201);
    }

    const completeResponse = await request.post("/api/sessions/active/complete", {
      data: { sessionId: started.id },
    });
    expect(completeResponse.ok()).toBe(true);
    return await completeResponse.json() as CompletedTrainingSession;
  }

  const first = await completeSession([
    { itemId: firstItem.id, repetitions: 5, weightKg: 20, rpe: 7 },
    { itemId: firstItem.id, repetitions: 8, weightKg: 22.5, rpe: 8 },
    { itemId: secondItem.id, repetitions: 3, weightKg: 12 },
  ]);
  const second = await completeSession([
    { itemId: firstItem.id, repetitions: 2, weightKg: 40, rpe: 6 },
  ]);
  const firstExerciseName = first.routine.items.find(item => item.id === firstItem.id)!.exerciseName;
  const secondExerciseName = first.routine.items.find(item => item.id === secondItem.id)!.exerciseName;

  for (const session of [first, second]) {
    const response = await request.get(`/api/sessions/${session.id}`);
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({
      id: session.id,
      performedSets: session.performedSets,
    });
  }
  expect(await (await request.get("/api/sessions/no-existe")).status()).toBe(404);

  await page.goto("/#/historial");
  const history = page.getByRole("region", { name: "Entrenamientos realizados" });

  await history.locator(`a[href="#/historial/${first.id}"]`).click();
  await expect(page).toHaveURL(new RegExp(`#\\/historial\\/${first.id}$`));
  await expect(page.getByRole("heading", { name: "Detalle de la sesión" })).toBeVisible();
  const firstExercise = page.getByRole("region", { name: firstExerciseName });
  await expect(firstExercise.getByText("Serie 1: 5 repeticiones, 20 kg · RPE 7")).toBeVisible();
  await expect(firstExercise.getByText("Serie 2: 8 repeticiones, 22.5 kg · RPE 8")).toBeVisible();
  const secondExercise = page.getByRole("region", { name: secondExerciseName });
  await expect(secondExercise.getByText("Serie 1: 3 repeticiones, 12 kg")).toBeVisible();
  await expect(secondExercise).not.toContainText("RPE");
  await page.getByRole("link", { name: "Volver al historial" }).click();

  await history.locator(`a[href="#/historial/${second.id}"]`).click();
  const selectedExercise = page.getByRole("region", { name: firstExerciseName });
  await expect(selectedExercise.getByText("Serie 1: 2 repeticiones, 40 kg · RPE 6")).toBeVisible();
  await expect(selectedExercise.getByText(/20 kg|22\.5 kg/)).toHaveCount(0);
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

test("Mis rutinas no muestra el historial y Comparar marcas se abre desde Historial", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  for (let index = 0; index < 5; index++) {
    const started = await request.post("/api/sessions", { data: { routineId: routine.id } });
    expect(started.status()).toBe(201);
    const session = await started.json() as TrainingSession;
    expect((await request.post("/api/sessions/active/complete", { data: { sessionId: session.id } })).ok()).toBe(true);
  }
  await page.goto("/#/rutinas");
  await expect(page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ })).toBeVisible();
  const history = page.getByRole("region", { name: "Entrenamientos realizados" });
  await expect(history).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Comparar marcas" })).toHaveCount(0);

  await page.getByRole("link", { name: "Historial", exact: true }).click();
  await expect(page).toHaveURL(/#\/historial$/);
  await expect(history.getByRole("link", { name: "Ver detalle" })).toHaveCount(5);
  await page.getByRole("link", { name: "Comparar marcas" }).click();
  await expect(page).toHaveURL(/#\/historial\/marcas$/);
  await expect(page.getByRole("heading", { name: "Comparar marcas", level: 1 })).toBeVisible();
});
