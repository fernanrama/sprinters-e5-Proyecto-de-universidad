import { expect, type Page } from "@playwright/test";
import type { Exercise } from "../../shared/exercises";
import type { CompletedTrainingSession } from "../../shared/trainingSessions";
import { test } from "./session-fixture";

const exercise = (id: string, name: string): Exercise => ({
  id, name, muscleGroup: "General", equipment: "Barra",
  description: "Ejercicio de prueba", instructions: "Completa las repeticiones.",
});

const bench = exercise("bench-test", "Press de banca sintético");
const squat = exercise("sentadilla", "Sentadilla sintética");
const unused = exercise("unused-test", "Remo sin sesiones");
const homonym = exercise("homonym-test", bench.name);
const basicWithoutHistory = exercise("press-banca", "Press básico sin sesiones");
const catalog = [bench, squat, unused, homonym, basicWithoutHistory];

type Block = { exercise: Exercise; series: Array<[weightKg: number, repetitions: number]>; planned?: number };

function completed(day: number, blocks: Block[]): CompletedTrainingSession {
  const date = `2026-11-${String(day).padStart(2, "0")}`;
  const completedAt = `${date}T12:00:00.000Z`;
  const startedAt = `${date}T11:00:00.000Z`;
  const id = `session-test-${day}`;
  const items = blocks.map((block, index) => ({
    id: `${id}-item-${index}`, exerciseId: block.exercise.id, exerciseName: block.exercise.name,
    sets: block.planned ?? block.series.length, repetitions: 12,
  }));
  return {
    id, status: "completed", startedAt, completedAt,
    routine: { id: `routine-test-${day}`, name: `Rutina sintética ${day}`, version: 1, items },
    performedSets: blocks.flatMap((block, index) => block.series.map(([weightKg, repetitions], set) => ({
      id: `${items[index].id}-set-${set + 1}`, itemId: items[index].id,
      setNumber: set + 1, repetitions, weightKg, recordedAt: startedAt,
      ...(index === 0 && set === 1 ? { correctedAt: completedAt } : {}),
    }))),
  };
}

const sets = (count: number, weight: number): Block["series"] => Array.from({ length: count }, () => [weight, 5]);

// Orden cronológico intencionadamente mezclado, bloques repetidos, homónimos y serie extra guardada.
const history = [
  completed(25, [{ exercise: bench, series: [[100, 3], [75, 4], [75, 7]] }]),
  { ...completed(29, [
    { exercise: bench, series: [[95, 6], [70, 5]], planned: 1 },
    { exercise: homonym, series: [[500, 5]] },
    { exercise: bench, series: [[70, 4]], planned: 2 },
    { exercise: squat, series: sets(4, 70), planned: 3 },
  ]), skippedSets: [{ itemId: "session-test-29-item-2", setNumber: 2 }] },
  completed(24, [{ exercise: bench, series: sets(4, 55) }]),
  completed(23, [{ exercise: bench, series: sets(4, 50) }]),
  completed(28, [{ exercise: bench, series: sets(4, 70) }, { exercise: squat, series: sets(3, 80) }]),
  completed(22, [{ exercise: bench, series: [[140, 1]] }]),
  completed(26, [{ exercise: bench, series: sets(4, 60) }]),
];

async function mockHistory(page: Page, sessions: CompletedTrainingSession[], shouldFail = () => false) {
  await page.route("**/api/exercises", route => route.fulfill({ json: catalog }));
  await page.route(/\/api\/sessions\/session-test-\d+$/, route => {
    const id = new URL(route.request().url()).pathname.split("/").at(-1);
    const source = sessions.find(session => session.id === id);
    return source ? route.fulfill({ json: source }) : route.fulfill({ status: 404 });
  });
  await page.route("**/api/sessions/history", route => shouldFail()
    ? route.fulfill({ status: 503, json: { error: "Historial no disponible para esta prueba" } })
    : route.fulfill({ json: sessions }));
}

const comparison = (page: Page, name: string | RegExp) =>
  page.getByRole("region", { name });

async function openMarks(page: Page) {
  await page.goto("/#/historial");
  await page.getByRole("link", { name: "Comparar marcas", exact: true }).click();
  await expect(page).toHaveURL(/#\/historial\/marcas(?:\?|$)/);
  await expect(page.getByRole("heading", { name: "Comparar marcas", level: 1 })).toBeVisible();
}

async function selectExercise(page: Page, name: string) {
  const search = page.getByLabel("Buscar ejercicio", { exact: true });
  await search.fill(name);
  await page.getByRole("button", { name, exact: true }).first().click();
}

test("HU18: compara el mismo ejercicio en sesiones distintas, prioriza igual conteo y conserva su historial", async ({ page }) => {
  await mockHistory(page, history);
  await openMarks(page);
  await selectExercise(page, bench.name);

  const strength = comparison(page, /Fuerza/);
  const workload = comparison(page, "Tonelaje");
  await expect(strength).toContainText(/114\s*kg/);
  await expect(strength).toContainText(/95\s*kg\s*[×x]\s*6/);
  await expect(strength.locator('time[datetime="2026-11-29T12:00:00.000Z"]')).toBeVisible();
  await expect(strength.locator('time[datetime="2026-11-22T12:00:00.000Z"]')).toBeVisible();
  await expect(strength).toContainText(/140\s*kg/);
  await expect(workload).toContainText(/\+\s*75\s*kg de volumen en 3 series/i);
  await expect(workload).toContainText(/1[.\s]?200\s*kg/);
  await expect(workload).toContainText(/1[.\s]?125\s*kg/);
  await expect(workload.locator('time[datetime="2026-11-25T12:00:00.000Z"]').first()).toBeVisible();
  await expect(workload).toContainText(/porque ambas sesiones tienen 3 series/i);
  await expect(workload.locator('time[datetime="2026-11-28T12:00:00.000Z"]')).toHaveCount(0);

  const marks = page.getByRole("table", { name: "Historial de marcas" });
  const dates = marks.locator("time");
  await expect(dates).toHaveCount(5);
  expect(await dates.evaluateAll(elements => elements.map(el => (el as HTMLTimeElement).dateTime.slice(8, 10))))
    .toEqual(["29", "28", "26", "25", "24"]);
  await expect(marks.getByText("Récord personal", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Ver más", exact: true }).click();
  await expect(dates).toHaveCount(7);
  const record = marks.getByRole("row").filter({ hasText: "Récord personal" });
  await expect(record).toContainText(/140\s*kg/);
  await expect(marks.locator(".marks-record-row")).toHaveCount(1);
  await expect(record).toHaveClass("marks-record-row");
  await expect(record.getByText("Récord personal", { exact: true })).toHaveCSS("background-color", "rgb(255, 240, 194)");
  await expect(page.getByRole("button", { name: "Ver más", exact: true })).toHaveCount(0);
  await expect(workload).toContainText(/\+\s*75\s*kg de volumen en 3 series/i);

  await selectExercise(page, squat.name);
  await expect(dates).toHaveCount(2);
  await selectExercise(page, bench.name);
  await expect(dates).toHaveCount(5);
  await page.getByRole("button", { name: "Ver más", exact: true }).click();
  await expect(record).toBeVisible();

  await record.getByRole("link", { name: /Ver detalle/ }).click();
  await expect(page).toHaveURL(/#\/historial\/session-test-22(?:\?|$)/);
  await expect(page.getByRole("heading", { name: "Detalle de la sesión" })).toBeVisible();
  await expect(page.getByText(/Serie 1: 1 repeticiones, 140 kg/)).toBeVisible();
  await page.getByRole("link", { name: /Volver.*(?:marcas|comparaci[oó]n)/i }).click();
  await expect(workload).toContainText(/\+\s*75\s*kg de volumen en 3 series/i);
});

for (const [description, first, second, latest, referenceDay, expectedDelta] of [
  ["the record is older", 100, 90, 95, "01", "−5"],
  ["the latest session sets a record", 95, 90, 100, "05", "+10"],
  ["the latest session ties the record", 100, 90, 100, "05", "+10"],
] as const) {
  test("HU18: compares record and recency when " + description, async ({ page }) => {
    await mockHistory(page, [
      completed(5, [{ exercise: bench, series: [[second, 1]] }]),
      completed(1, [{ exercise: bench, series: [[first, 1]] }]),
      completed(8, [{ exercise: bench, series: [[latest, 1]] }]),
    ]);
    await openMarks(page);
    await selectExercise(page, bench.name);

    const dates = (element: ReturnType<Page["locator"]>) =>
      element.locator("time").evaluateAll(items => items.map(item => (item as HTMLTimeElement).dateTime.slice(8, 10)));
    const strength = comparison(page, /Fuerza/);
    await expect.poll(() => dates(strength)).toEqual(["08", referenceDay]);
    await expect(strength).toContainText(expectedDelta + " kg de diferencia en el 1RM.");
    await expect(strength.getByText(/Récord personal/)).toBeVisible();

    const marks = page.getByRole("table", { name: "Historial de marcas" });
    await expect.poll(() => dates(marks)).toEqual(["08", "05", "01"]);
    await expect.poll(() => dates(marks.locator(".marks-record-row"))).toEqual([referenceDay === "01" ? "01" : "08"]);

    const workload = comparison(page, "Tonelaje");
    await expect.poll(() => dates(workload)).toEqual(["08", "05"]);
  });
}

test("HU18: separa total y media por serie cuando el conteo cambia, también en móvil", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockHistory(page, history);
  await openMarks(page);
  const search = page.getByLabel("Buscar ejercicio", { exact: true });
  await search.fill(squat.name);
  const squatResult = page.getByRole("button", { name: squat.name, exact: true });
  await expect(squatResult).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(squatResult).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: `Resultados de ${squat.name}` })).toBeFocused();

  const workload = comparison(page, "Tonelaje");
  await expect(workload).toContainText(/1[.\s]?400\s*kg/);
  await expect(workload).toContainText(/1[.\s]?200\s*kg/);
  await expect(workload).toContainText(/volumen total aumentó[^)]*\+\s*200\s*kg/i);
  await expect(workload).toContainText(/promedio por serie (?:bajó|disminuyó)[^)]*[-−]\s*50\s*kg\/serie/i);

  const pairTable = page.getByRole("table", { name: "Series comparadas" });
  expect(await pairTable.evaluate(el => el.getBoundingClientRect().right <= window.innerWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  const pairs = pairTable.getByRole("row").filter({ hasText: /400\s*kg/ });
  await expect(pairs).toHaveCount(3);
  for (const pair of await pairs.all()) await expect(pair).toContainText(/350\s*kg/);
  const extra = pairTable.getByRole("row").filter({ hasText: /sin equivalente/i });
  await expect(extra).toHaveCount(1);
  await expect(extra).toContainText(/350\s*kg/);
  await expect(page.getByRole("table", { name: "Historial de marcas" }).locator("time")).toHaveCount(2);

  await selectExercise(page, unused.name);
  await expect(page.getByText(`Aún no tienes registros de ${unused.name}.`, { exact: true })).toBeVisible();
  await expect(workload).toHaveCount(0);
  await expect(page.getByRole("table", { name: "Historial de marcas" })).toHaveCount(0);
  await page.getByLabel("Buscar ejercicio", { exact: true }).fill("sin coincidencias 999");
  await expect(page.getByText("No encontramos ejercicios con esa búsqueda.", { exact: true })).toBeVisible();
});

test("HU18: distingue un fallo de carga de una única sesión y recupera al reintentar", async ({ page }) => {
  let fails = true;
  await mockHistory(page, [history[1]], () => fails);
  await page.goto("/#/historial/marcas");
  const retry = page.getByRole("button", { name: /reintentar|volver a intentar/i });
  await expect(retry).toBeVisible();
  await expect(page.getByText(/Aún no tienes registros/)).toHaveCount(0);
  fails = false;
  await retry.click();
  await selectExercise(page, squat.name);

  const marks = page.getByRole("table", { name: "Historial de marcas" });
  await expect(marks.locator("time")).toHaveCount(1);
  await expect(marks.getByText("Récord personal", { exact: true })).toHaveCount(0);
  const workload = comparison(page, "Tonelaje");
  await expect(workload).toContainText(/1[.\s]?400\s*kg/);
  await expect(workload).not.toContainText(/[+−-]\s*\d+\s*kg/);
});

test("HU18: no inventa 1RM en series largas ni tonelaje externo a 0 kg", async ({ page }) => {
  await mockHistory(page, [
    completed(29, [{ exercise: squat, series: [[60, 12]] }]),
    completed(28, [{ exercise: squat, series: [[20, 12]] }]),
    completed(27, [{ exercise: squat, series: [[0, 6]] }]),
  ]);
  await openMarks(page);
  await selectExercise(page, squat.name);

  const strength = comparison(page, /Fuerza/);
  await expect(strength).not.toContainText(/\d+\s*kg/);
  const workload = comparison(page, "Tonelaje");
  await expect(workload).toContainText(/\+\s*480\s*kg/);
  const marks = page.getByRole("table", { name: "Historial de marcas" });
  const noLoadRow = marks.getByRole("row").filter({ has: page.locator('time[datetime="2026-11-27T12:00:00.000Z"]') });
  await expect(noLoadRow.getByText("No disponible", { exact: true })).toHaveCount(2);
});

test("HU18: muestra los básicos sin depender de registros, agrupa el resto y conserva enlaces de detalle con estilo de botón", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await mockHistory(page, history);
  await openMarks(page);
  await expect(page.getByRole("heading", { name: "Ejercicios básicos" })).toBeVisible();
  const picker = page.getByRole("region", { name: "Seleccionar ejercicio" });
  await expect(picker.getByRole("button", { name: squat.name, exact: true })).toBeVisible();
  await expect(picker.getByRole("button", { name: basicWithoutHistory.name, exact: true })).toBeVisible();
  await expect(picker.getByRole("button", { name: bench.name, exact: true })).toHaveCount(0);
  const group = picker.locator("summary").filter({ hasText: /^Otros$/ });
  await expect(group).toBeVisible();
  await expect(picker.getByRole("button", { name: unused.name, exact: true })).toHaveCount(0);
  await group.press("Enter");
  await expect(picker.getByRole("button", { name: unused.name, exact: true })).toBeVisible();

  await selectExercise(page, squat.name);
  const title = page.getByRole("heading", { name: `Resultados de ${squat.name}` });
  await expect(title).toBeFocused();
  await expect(title).toHaveCSS("outline-style", "none");
  const detail = page.getByRole("table", { name: "Historial de marcas" })
    .getByRole("link", { name: "Ver detalle", exact: true }).first();
  await expect(detail).toHaveCSS("border-top-style", "solid");
  await expect(detail).toHaveCSS("min-height", "44px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
  await detail.click();
  await expect(page.getByRole("heading", { name: "Detalle de la sesión" })).toBeVisible();
  await page.getByRole("link", { name: "Volver a comparar marcas" }).click();
  await expect(title).toBeFocused();
});

test("HU18: agrupa el catálogo en categorías amplias sin repetir ejercicios", async ({ page }) => {
  await openMarks(page);
  const picker = page.getByRole("region", { name: "Seleccionar ejercicio" });
  const summaries = picker.locator("summary");
  await expect(summaries).toHaveText(["Pecho", "Espalda", "Brazos", "Hombros", "Piernas y glúteos", "Core"]);
  await expect(picker.locator("details[open]")).toHaveCount(0);

  await page.setViewportSize({ width: 1100, height: 900 });
  const desktop = await summaries.evaluateAll(items => items.map(item => {
    const { x, y } = item.getBoundingClientRect();
    return { x, y };
  }));
  for (let first = 0; first < desktop.length; first += 2) {
    expect(desktop[first].y).toBe(desktop[first + 1].y);
    expect(desktop[first].x).toBeLessThan(desktop[first + 1].x);
    if (first > 0) expect(desktop[first].y).toBeGreaterThan(desktop[first - 2].y);
  }

  await page.setViewportSize({ width: 390, height: 760 });
  const mobile = await summaries.evaluateAll(items => items.map(item => {
    const { x, y } = item.getBoundingClientRect();
    return { x, y };
  }));
  for (let position = 1; position < mobile.length; position++) {
    expect(mobile[position].x).toBe(mobile[0].x);
    expect(mobile[position].y).toBeGreaterThan(mobile[position - 1].y);
  }

  const groups = [
    ["Pecho", "Fondos en paralelas"],
    ["Espalda", "Jalón al pecho"],
    ["Brazos", "Extensión de tríceps"],
    ["Hombros", "Press militar"],
    ["Piernas y glúteos", "Hip thrust"],
    ["Core", "Plancha"],
  ] as const;
  for (const [label, exerciseName] of groups) {
    await summaries.filter({ hasText: label }).press("Enter");
    await expect(picker.getByRole("list", { name: label, exact: true })
      .getByRole("button", { name: exerciseName, exact: true })).toBeVisible();
  }
  const expanded = await picker.locator("#marks-choices").getByRole("button").allTextContents();
  expect(new Set(expanded).size).toBe(expanded.length);
  const catalog = await (await page.request.get("/api/exercises")).json() as Exercise[];
  expect(expanded.sort()).toEqual(catalog.map(exercise => exercise.name).sort());

  await picker.getByRole("searchbox", { name: "Buscar ejercicio" }).fill("Espalda y Brazos");
  await expect(picker.locator("summary")).toHaveCount(0);
  await expect(picker.getByRole("button", { name: "Jalón al pecho", exact: true })).toBeVisible();
});

test("HU18: recargar Historial, Comparar marcas y Detalle no encuadra los títulos ni enfoca campos", async ({ page }) => {
  await mockHistory(page, history);
  for (const [hash, heading] of [
    ["#/historial", "Historial de entrenamientos"],
    ["#/historial/marcas", "Comparar marcas"],
    ["#/historial/marcas?ejercicio=sentadilla", "Resultados de Sentadilla sintética"],
    ["#/historial/session-test-29?ejercicio=sentadilla", "Detalle de la sesión"],
  ]) {
    await page.goto("/" + hash);
    await page.reload();
    const title = page.getByRole("heading", { name: heading, exact: true });
    await expect(title).toBeVisible();
    if (hash === "#/historial/marcas") {
      await expect(page.getByRole("heading", { name: "Ejercicios básicos" })).toBeVisible();
    }
    await expect(title).toHaveCSS("outline-style", "none");
    await expect(page.locator("body")).toBeFocused();
    const skip = page.getByRole("link", { name: "Saltar al contenido" });
    await page.keyboard.press("Tab");
    await expect(skip).toBeFocused();
  }
  await page.getByRole("link", { name: "Volver a comparar marcas" }).click();
  await expect(page.getByRole("heading", { name: "Resultados de Sentadilla sintética" })).toBeFocused();
});


test("HU18: Buscar ejercicio procesa todas las letras y palabras en Comparar marcas", async ({ page }) => {
  await openMarks(page);
  const search = page.getByRole("searchbox", { name: "Buscar ejercicio" });
  const jalon = page.getByRole("button", { name: "Jalón al pecho", exact: true });
  const remo = page.getByRole("button", { name: "Remo sentado en polea", exact: true });
  await search.pressSequentially("remo sentado");
  await expect(search).toHaveValue("remo sentado");
  await expect(search).toBeFocused();
  await expect(remo).toBeVisible();
  await expect(jalon).toHaveCount(0);

  await search.fill("");
  await search.pressSequentially("jalon pecho");
  await expect(search).toHaveValue("jalon pecho");
  await expect(search).toBeFocused();
  await expect(jalon).toBeVisible();
  await expect(remo).toHaveCount(0);
  await search.pressSequentially(" xyz");
  await expect(jalon).toHaveCount(0);
  for (let i = 0; i < 4; i++) await search.press("Backspace");
  await expect(jalon).toBeVisible();
});


test("HU18: permite plegar y reabrir el selector sin perder la búsqueda ni la comparación", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await mockHistory(page, history);
  await openMarks(page);
  const search = page.getByRole("searchbox", { name: "Buscar ejercicio" });
  const toggle = page.locator("button[aria-controls='marks-choices']");
  const choices = page.locator("#marks-choices");
  await expect(choices).toBeVisible();
  await expect(toggle).toHaveCount(0);
  await search.pressSequentially("remo");
  await expect(choices.getByRole("button", { name: unused.name, exact: true })).toBeVisible();
  await expect(toggle).toHaveCount(0);

  await selectExercise(page, squat.name);
  const result = page.getByRole("heading", { name: `Resultados de ${squat.name}` });
  await expect(result).toBeVisible();
  await expect(choices).toBeHidden();
  await expect(toggle).toHaveAccessibleName("Mostrar ejercicios");
  await toggle.press("Enter");
  await expect(choices).toBeVisible();
  await expect(toggle).toHaveAccessibleName("Ocultar ejercicios");
  await toggle.click();
  await expect(choices).toBeHidden();
  await search.click();
  await expect(choices).toBeVisible();
  await search.pressSequentially("remo");
  await expect(choices.getByRole("button", { name: unused.name, exact: true })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await page.keyboard.press("Space");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(choices).toBeHidden();
  await expect(search).toHaveValue("remo");
  await expect(result).toBeVisible();
  await search.click();
  await expect(choices.getByRole("button", { name: unused.name, exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
});
