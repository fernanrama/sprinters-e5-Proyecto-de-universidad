import { readFile } from "node:fs/promises";
import express, { Router, type ErrorRequestHandler } from "express";
import compression from "compression";
import { createRoutineStore, createScheduleStore, RoutineError, isRoutineCreate, isRoutineUpdate } from "./routines.js";
import { createTrainingSessionStore } from "./trainingSessions.js";
import { summarizeSessionWorkload } from "./sessionWorkloads.js";
import { isExercise } from "../../shared/exercises.js";
import { isPerformedSetCorrection, isPerformedSetInput } from "../../shared/performedSets.js";
import { isSessionPosition } from "../../shared/trainingSessions.js";
import type { Exercise } from "../../shared/exercises.js";
export type { Exercise } from "../../shared/exercises.js";
export { isExercise } from "../../shared/exercises.js";

const INVALID_SET_MESSAGE = "Revisa la serie: repeticiones de 1 a 100, peso de 0 a 500 kg (en pasos de 0,5) y, si indicas el RPE, de 1 a 10 (en pasos de 0,5).";

export function createApp(options: {
  catalogFile?: URL;
  webDirectory?: string;
  routinesFile?: URL;
  routinesSeed?: URL;
  scheduleFile?: URL;
  trainingSessionFile?: URL;
  /** Commit desplegado; permite saber qué versión responde en cada entorno. */
  version?: string;
} = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(compression());
  const router = Router();
  router.use(express.json({ limit: "256kb" }));
  
  const store = createRoutineStore(
    options.routinesFile ?? new URL("../data/routines.local.json", import.meta.url),
    options.routinesSeed,
  );
  
  const scheduleStore = createScheduleStore(
    options.scheduleFile ?? new URL("../data/schedules.local.json", import.meta.url)
  );

  const catalogFile = options.catalogFile ??
    new URL("../data/exercises.json", import.meta.url);

  const trainingSessions = createTrainingSessionStore(
    options.trainingSessionFile ?? new URL("../data/training-session.local.json", import.meta.url)
  );

  async function readCatalog() {
    const catalog: unknown = JSON.parse(await readFile(catalogFile, "utf8"));
    if (!Array.isArray(catalog) || !catalog.every(isExercise)) throw new Error("Invalid exercise catalog");
    return catalog;
  }

  router.get("/health", (_request, response) => {
    response.json({ status: "ok", service: "sprinters-e5-api", version: options.version || "local" });
  });

  router.get("/exercises", async (request, response) => {
    let exercises = await readCatalog();
    const groupQuery = typeof request.query.group === "string" ? request.query.group.trim().toLowerCase() : null;
    const tagQuery = typeof request.query.tag === "string" ? request.query.tag.trim().toLowerCase() : null;
    if (groupQuery) exercises = exercises.filter(ex => ex.muscleGroup.toLowerCase().includes(groupQuery) || (ex.tags && ex.tags.some(t => t.toLowerCase() === groupQuery)));
    if (tagQuery) exercises = exercises.filter(ex => ex.tags && ex.tags.some(t => t.toLowerCase() === tagQuery));
    response.json(exercises);
  });

  router.get("/routines", async (_request, response) => {
    response.set("Cache-Control", "no-store").json(await store.read());
  });
  
  router.get("/routines/:id", async (request, response) => {
    const routine = (await store.read()).find(r => r.id === request.params.id);
    if (!routine) throw new RoutineError(404, "Rutina no encontrada.");
    response.set("Cache-Control", "no-store").json(routine);
  });

  router.post("/routines", async (request, response) => {
    if (!isRoutineCreate(request.body)) throw new RoutineError(400, "Revisa el nombre, los parámetros y los ejercicios de la rutina.");
    const catalog: unknown = JSON.parse(await readFile(catalogFile, "utf8"));
    const ids = new Set((catalog as Exercise[]).map(e => e.id));
    if (request.body.items.some((item: any) => !ids.has(item.exerciseId))) throw new RoutineError(400, "Uno de los ejercicios no está disponible.");
    response.status(201).json(await store.create(request.body));
  });
  
  router.put("/routines/:id", async (request, response) => {
    if (!isRoutineUpdate(request.body)) throw new RoutineError(400, "Los datos no son válidos. Revisa series, repeticiones, peso objetivo y duplicados.");
    const catalog: unknown = JSON.parse(await readFile(catalogFile, "utf8"));
    const ids = new Set((catalog as Exercise[]).map(e => e.id));
    if (request.body.items.some((item: any) => !ids.has(item.exerciseId))) throw new RoutineError(400, "Uno de los ejercicios no está disponible.");
    response.set("Cache-Control", "no-store").json(await store.update(request.params.id, request.body));
  });

  router.delete("/routines/:id", async (request, response) => {
    await store.remove(request.params.id);
    response.status(204).send();
  });

  // ENDPOINTS HU05 Y HU06
  router.get("/schedules", async (_request, response) => {
    response.set("Cache-Control", "no-store").json(await scheduleStore.read());
  });

  router.post("/schedules", async (request, response) => {
    const { routineId, date } = request.body;
    if (typeof routineId !== "string" || typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new RoutineError(400, "Datos de programación inválidos. Se requiere routineId y date (YYYY-MM-DD).");
    }
    const routine = (await store.read()).find(r => r.id === routineId);
    if (!routine) throw new RoutineError(404, "Rutina no encontrada.");
    const newSchedule = await scheduleStore.create(routineId, date);
    response.status(201).json(newSchedule);
  });

  router.put("/schedules/:id", async (request, response) => {
    const { date } = request.body;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new RoutineError(400, "La fecha proporcionada no es válida (YYYY-MM-DD).");
    }
    response.json(await scheduleStore.update(request.params.id, date));
  });

  router.delete("/schedules/:id", async (request, response) => {
    await scheduleStore.remove(request.params.id);
    response.status(204).send();
  });
  // HU10 - SCRUM-98: Recuperar sesiones futuras
  // Sergio Alejandro
  router.get("/sessions", async (_request, response) => {
    const routines = await store.read();
    const schedules = await scheduleStore.read();
    
    // Obtenemos la fecha actual
    const today = new Date().toISOString().split("T")[0];

    // Filtramos las programaciones futuras (fecha >= hoy) y añadimos la rutina completa
    const futureSessions = schedules
      .filter((schedule) => schedule.date >= today)
      .map((schedule) => ({
        id: schedule.id,
        date: schedule.date,
        routineId: schedule.routineId,
        routine: routines.find((r) => r.id === schedule.routineId) || null
      }));

    response.set("Cache-Control", "no-store").json(futureSessions);
  });
  // ==========================================

  router.post("/sessions", async (request, response) => {
    const routineId: unknown = request.body?.routineId;
    if (typeof routineId !== "string" || !routineId.trim()) {
      throw new RoutineError(400, "Selecciona una rutina guardada.");
    }
    const guided: unknown = request.body?.guided;
    if (guided !== undefined && typeof guided !== "boolean") {
      throw new RoutineError(400, "El modo guiado no es válido.");
    }
    const session = await trainingSessions.start(routineId, async () => {
      const routine = (await store.read()).find(candidate => candidate.id === routineId);
      if (!routine) throw new RoutineError(404, "Rutina no encontrada.");
      if (!routine.items.length) throw new RoutineError(422, "Añade al menos un ejercicio para iniciar la sesión.");
      const names = new Map((await readCatalog()).map(exercise => [exercise.id, exercise.name]));
      return {
        ...routine,
        items: routine.items.map(item => ({ ...item, exerciseName: names.get(item.exerciseId) ?? item.exerciseId })),
      };
    }, guided === true);
    response.set("Cache-Control", "no-store").status(201).json(session);
  });

  router.get("/sessions/active", async (_request, response) => {
    response.set("Cache-Control", "no-store").json(await trainingSessions.read());
  });

  router.get("/sessions/history", async (_request, response) => {
    response.set("Cache-Control", "no-store").json(await trainingSessions.readHistory());
  });

  router.get("/sessions/workload", async (_request, response) => {
    const sessions = await trainingSessions.readHistory();
    response.set("Cache-Control", "no-store").json(sessions.map(summarizeSessionWorkload));
  });

  router.get("/sessions/:id", async (request, response) => {
    const session = await trainingSessions.readCompleted(request.params.id);
    if (!session) throw new RoutineError(404, "Sesión finalizada no encontrada.");
    response.set("Cache-Control", "no-store").json(session);
  });

  router.post("/sessions/active/complete", async (request, response) => {
    const sessionId: unknown = request.body?.sessionId;
    if (typeof sessionId !== "string" || !sessionId.trim()) {
      throw new RoutineError(400, "La sesión que quieres finalizar no es válida.");
    }
    const session = await trainingSessions.complete(sessionId);
    response.set("Cache-Control", "no-store").json(session);
  });

  // HU03 · SCRUM-123: registrar una serie realizada en la sesión activa.
  router.post("/sessions/active/sets", async (request, response) => {
    const body: unknown = request.body;
    if (!isPerformedSetInput(body)) {
      throw new RoutineError(400, INVALID_SET_MESSAGE);
    }
    const { itemId, repetitions, weightKg, rpe } = body;
    const { sessionId, setNumber, submissionId, advanceAfterSave } = body as Record<string, unknown>;
    const position = { sessionId, itemId, setNumber };
    const guided = sessionId !== undefined || setNumber !== undefined || submissionId !== undefined || advanceAfterSave !== undefined;
    const input = { itemId, repetitions, weightKg, rpe };
    if (!guided) {
      const set = await trainingSessions.recordSet(input);
      response.set("Cache-Control", "no-store").status(201).json(set);
      return;
    }
    if (!isSessionPosition(position) || typeof submissionId !== "string" || !/^[a-f0-9]{32}$/.test(submissionId) ||
      (advanceAfterSave !== undefined && typeof advanceAfterSave !== "boolean")) {
      throw new RoutineError(400, "La posición o la identidad del registro no son válidas.");
    }
    const set = await trainingSessions.recordSet(input, { ...position, submissionId, advanceAfterSave });
    response.set("Cache-Control", "no-store").status(201).json(set);
  });

  router.put("/sessions/active/progress", async (request, response) => {
    if (!isSessionPosition(request.body)) {
      throw new RoutineError(400, "La posición del ejercicio no es válida.");
    }
    const { action } = request.body as Record<string, unknown>;
    if (action !== undefined && action !== "skip-set" && action !== "skip-exercise") {
      throw new RoutineError(400, "La acción de progreso no es válida.");
    }
    const session = action ? await trainingSessions.skip(request.body, action) : await trainingSessions.advance(request.body);
    response.set("Cache-Control", "no-store").json(session);
  });

  // HU14 · SCRUM-57: corregir una serie registrada por error. PUT es idempotente: reintentar no duplica.
  router.put("/sessions/active/sets/:setId", async (request, response) => {
    if (!isPerformedSetCorrection(request.body)) {
      throw new RoutineError(400, INVALID_SET_MESSAGE);
    }
    const { repetitions, weightKg, rpe } = request.body;
    const set = await trainingSessions.correctSet(request.params.setId, { repetitions, weightKg, rpe });
    response.set("Cache-Control", "no-store").json(set);
  });

  app.use("/api", router);
  app.use(router);
  if (options.webDirectory) app.use(express.static(options.webDirectory));

  app.use((_request, response) => {
    response.status(404).json({ error: "Recurso no encontrado." });
  });
  
  const handleError: ErrorRequestHandler = (error, _request, response, _next) => {
    if (error instanceof RoutineError) {
      response.status(error.status).json({ error: error.message });
      return;
    }
    if (error.type === "entity.parse.failed" || error.type === "entity.too.large") {
      response.status(400).json({ error: "La petición JSON no es válida o es demasiado grande." });
      return;
    }
    if (/^(?:\/api)?\/sessions(?:\/|$)/.test(_request.path)) {
      console.error("No se pudo procesar la sesión:", error.message);
      response.status(500).json({ error: "No se pudo guardar o recuperar la sesión. Inténtalo de nuevo." });
      return;
    }
    if (_request.path.startsWith("/routines") || _request.path.startsWith("/api/routines") || _request.path.startsWith("/schedules")) {
      console.error("No se pudieron procesar las rutinas:", error.message);
      response.status(500).json({ error: "No se pudieron cargar o guardar las rutinas. Inténtalo de nuevo." });
      return;
    }
    console.error("No se pudo cargar el catálogo:", error.message);
    response.status(500).json({ error: "No se pudo cargar el catálogo." });
  };
  
  app.use(handleError);
  return app;
}
