import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { createApp } from "./app.js";

async function serve(t: TestContext, catalogFile?: URL) {
  const server = createApp({ catalogFile }).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()),
    );
  });
  const address = server.address();
  assert(address && typeof address !== "string");
  return `http://127.0.0.1:${address.port}`;
}

async function fixture(t: TestContext, content: string) {
  const directory = await mkdtemp(join(tmpdir(), "sprinters-api-"));
  const file = join(directory, "exercises.json");
  await writeFile(file, content);
  t.after(async () => {
    await unlink(file);
    await rmdir(directory);
  });
  return pathToFileURL(file);
}

test("el catálogo de la API coincide con el JSON y está disponible para la web", async (t) => {
  const origin = await serve(t);
  const expected = JSON.parse(await readFile(
    new URL("../data/exercises.json", import.meta.url), "utf8",
  ));
  for (const route of ["/exercises", "/api/exercises"]) {
    const response = await fetch(origin + route);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), expected);
  }
});

test("un catálogo vacío es una respuesta válida", async (t) => {
  const origin = await serve(t, await fixture(t, "[]"));
  const response = await fetch(origin + "/exercises");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), []);
});

test("datos mal formados producen un error controlado sin exponer detalles", async (t) => {
  const origin = await serve(t, await fixture(t, '[{"name":"Incompleto"}]'));
  const response = await fetch(origin + "/exercises");
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "No se pudo cargar el catálogo." });
});

test("archivo inexistente da 500 controlado", async (t) => {
  const origin = await serve(t, pathToFileURL("/ruta/que/no/existe.json"));
  const response = await fetch(origin + "/exercises");
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "No se pudo cargar el catálogo." });
});

test("JSON inválido da 500 controlado", async (t) => {
  const origin = await serve(t, await fixture(t, "{no es json}"));
  const response = await fetch(origin + "/exercises");
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "No se pudo cargar el catálogo." });
});

test("catálogo que no es array da 500 controlado", async (t) => {
  const origin = await serve(t, await fixture(t, '{"id":"1"}'));
  const response = await fetch(origin + "/exercises");
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "No se pudo cargar el catálogo." });
});

test("ejercicio con nombre vacío da 500 controlado", async (t) => {
  const origin = await serve(t, await fixture(t,
    '[{"id":"1","name":"","muscleGroup":"pecho","equipment":"barra"}]'
  ));
  const response = await fetch(origin + "/exercises");
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "No se pudo cargar el catálogo." });
});

test("los ejercicios del catálogo incluyen grupo muscular y etiquetas (tags)", async (t) => {
  const origin = await serve(t);
  const response = await fetch(origin + "/exercises");
  assert.equal(response.status, 200);
  const exercises = (await response.json()) as Array<{
    id: string;
    muscleGroup: string;
    tags?: string[];
  }>;
  assert.ok(exercises.length > 0);
  for (const ex of exercises) {
    assert.ok(typeof ex.muscleGroup === "string" && ex.muscleGroup.length > 0);
    assert.ok(Array.isArray(ex.tags) && ex.tags.length > 0);
  }

  // Validación específica de ejercicio con múltiples etiquetas (ej. Peso muerto)
  const pesoMuerto = exercises.find((ex) => ex.id === "peso-muerto");
  assert.ok(pesoMuerto);
  assert.ok(pesoMuerto.tags!.includes("Espalda"));
  assert.ok(pesoMuerto.tags!.includes("Piernas"));
});

test("filtrado de ejercicios por grupo muscular y por etiqueta", async (t) => {
  const origin = await serve(t);

  // Filtrar por grupo muscular
  const resGroup = await fetch(origin + "/exercises?group=Espalda");
  assert.equal(resGroup.status, 200);
  const espaldaExercises = (await resGroup.json()) as Array<{ name: string; muscleGroup: string; tags?: string[] }>;
  assert.ok(espaldaExercises.length > 0);
  assert.ok(espaldaExercises.some((e) => e.name === "Remo con mancuerna" || e.name === "Peso muerto"));

  // Filtrar por etiqueta específica
  const resTag = await fetch(origin + "/exercises?tag=Calistenia");
  assert.equal(resTag.status, 200);
  const calisteniaExercises = (await resTag.json()) as Array<{ name: string; tags: string[] }>;
  assert.ok(calisteniaExercises.length > 0);
  assert.ok(calisteniaExercises.every((e) => e.tags.includes("Calistenia")));

  // Filtro sin coincidencias devuelve lista vacía
  const resEmpty = await fetch(origin + "/exercises?tag=no-existe-tag-123");
  assert.equal(resEmpty.status, 200);
  const emptyResult = await resEmpty.json();
  assert.deepEqual(emptyResult, []);
});

test("ejercicio con tags inválidos (no array o elementos no string) da 500 controlado", async (t) => {
  const origin = await serve(t, await fixture(t,
    '[{"id":"1","name":"Test","muscleGroup":"pecho","equipment":"barra","description":"desc","instructions":"inst","tags":[123]}]'
  ));
  const response = await fetch(origin + "/exercises");
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "No se pudo cargar el catálogo." });
});

test("health indica la versión desplegada o local si no se conoce", async (t) => {
  const local = createApp().listen(0, "127.0.0.1");
  const deployed = createApp({ version: "abc1234" }).listen(0, "127.0.0.1");
  await Promise.all([once(local, "listening"), once(deployed, "listening")]);
  t.after(() => { local.close(); deployed.close(); });
  const read = async (server: typeof local) => {
    const address = server.address();
    assert(address && typeof address !== "string");
    return (await fetch(`http://127.0.0.1:${address.port}/api/health`)).json();
  };
  assert.deepEqual(await read(local), { status: "ok", service: "sprinters-e5-api", version: "local" });
  assert.equal((await read(deployed)).version, "abc1234");
});
