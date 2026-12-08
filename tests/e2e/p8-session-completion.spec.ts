import { expect } from "@playwright/test";
import type { Routine } from "../../shared/routines";
import { test } from "./session-fixture";

test("HU15: confirma antes del cierre y muestra la sesión guardada en el historial", async ({ page, request }) => {
  const [routine] = await (await request.get("/api/routines")).json() as Routine[];
  await page.goto("/#/rutinas");
  await expect(page.getByRole("heading", { name: "Entrenamientos realizados" })).toBeVisible();
  await page.getByRole("button", { name: /Iniciar sesión.*Fuerza/ }).press("Enter");

  const form = page.getByRole("form", { name: /Registrar serie/ });
  await form.getByRole("textbox", { name: /^Peso/ }).fill("40");
  await form.getByRole("textbox", { name: /^RPE/ }).fill("7");
  await form.getByRole("button", { name: /^Guardar serie/ }).press("Enter");

  // Use a pointer click here so this end-to-end test verifies the confirmation flow
  // independently of keyboard focus changes caused by saving the set.
  await page.getByRole("button", { name: "Finalizar Entrenamiento" }).click();
  const dialog = page.getByRole("dialog", { name: "¿Finalizar entrenamiento?" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("no podrás añadir ni corregir series");
  await dialog.getByRole("button", { name: "Seguir entrenando" }).press("Enter");
  await expect(dialog).toHaveCount(0);
  expect((await (await request.get("/api/sessions/active")).json()).status).toBe("in-progress");

  await page.getByRole("button", { name: "Finalizar Entrenamiento" }).press("Enter");
  await page.getByRole("dialog", { name: "¿Finalizar entrenamiento?" })
    .getByRole("button", { name: "Sí, finalizar entrenamiento" }).press("Enter");
  await expect(page.getByRole("heading", { name: "Entrenamiento finalizado" })).toBeVisible();
  await expect(page.getByText(`La sesión «${routine.name}» se ha guardado correctamente.`)).toBeVisible();
  await expect(page.getByText(/Duración: .+\./)).toBeVisible();
  await expect(page.getByRole("link", { name: "Volver al inicio" })).toHaveAttribute("href", "#/catalogo");
  await expect(page.getByRole("button", { name: "Finalizar Entrenamiento" })).toHaveCount(0);

  const finished = await (await request.get("/api/sessions/history")).json();
  expect(finished).toHaveLength(1);
  expect(finished[0]).toMatchObject({ status: "completed", routine: { name: routine.name } });
  expect(finished[0].completedAt).toBeTruthy();
  expect(finished[0].performedSets).toHaveLength(1);

  await page.getByRole("link", { name: "Ir a Mis rutinas e historial" }).press("Enter");
  const history = page.getByRole("region", { name: "Entrenamientos realizados" });
  await expect(history.getByRole("heading", { name: routine.name, exact: true })).toBeVisible();
  await expect(history.getByText(/1 serie registrada/)).toBeVisible();
  await history.getByText("Consultar series").press("Enter");
  await expect(history.getByText(/serie 1: \d+ repeticiones, 40 kg/)).toBeVisible();
});
