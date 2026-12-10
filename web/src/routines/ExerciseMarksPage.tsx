import { useEffect, useMemo, useRef, useState } from "react";
import type { Exercise } from "../../../shared/exercises";
import { matchesExerciseMarksSearch } from "../exercises/exerciseSearch";
import { ExerciseMarkResults } from "./ExerciseMarkResults";
import { loadCatalog } from "./api";
import { marksForExercise, trainingHistoryRoute } from "./historyRoutes";
import type { TrainingHistoryState } from "./useTrainingHistory";
import "./exercise-marks.css";
import "./marks-exercise-picker.css";

type CatalogState = { status: "loading" } | { status: "error" } | { status: "ready"; exercises: Exercise[] };

const basicExerciseIds = new Set(["sentadilla", "remo-mancuerna", "press-banca", "peso-muerto"]);

const pickerGroupOrder = ["Pecho", "Espalda", "Brazos", "Hombros", "Piernas y glúteos", "Core", "Otros"] as const;

function pickerGroup(exercise: Exercise): typeof pickerGroupOrder[number] {
  switch (exercise.muscleGroup) {
    case "Pecho":
    case "Pecho y Tríceps":
      return "Pecho";
    case "Espalda":
    case "Espalda y Brazos":
      return "Espalda";
    case "Brazos":
      return "Brazos";
    case "Hombros":
      return "Hombros";
    case "Piernas":
    case "Glúteos":
    case "Piernas y Glúteos":
    case "Piernas y Espalda":
      return "Piernas y glúteos";
    case "Core":
      return "Core";
    default:
      return "Otros";
  }
}

function getPickerGroups(exercises: Exercise[]) {
  const shortcuts: Exercise[] = [];
  const groups = new Map(pickerGroupOrder.map(group => [group, [] as Exercise[]]));

  for (const exercise of exercises) {
    if (basicExerciseIds.has(exercise.id)) shortcuts.push(exercise);
    else groups.get(pickerGroup(exercise))?.push(exercise);
  }

  return { shortcuts, groups: [...groups].filter(([, entries]) => entries.length > 0) };
}

function focusResults(heading: HTMLHeadingElement | null, pointer: boolean) {
  if (!heading) return;
  heading.toggleAttribute("data-pointer-focus", pointer);
  heading.focus();
}

export function ExerciseMarksPage({ exerciseId, history, retryHistory, focusOnNavigation }: {
  exerciseId: string | null; history: TrainingHistoryState; retryHistory: () => void; focusOnNavigation: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  const pointerSelection = useRef<string | null>(null);
  const [catalog, setCatalog] = useState<CatalogState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState("");
  const [showChoices, setShowChoices] = useState(false);
  const selected = catalog.status === "ready" ? catalog.exercises.find(exercise => exercise.id === exerciseId) : undefined;
  const choicesOpen = !selected || showChoices;
  const query = search.trim();
  const matches = catalog.status === "ready" && query
    ? catalog.exercises.filter(exercise => matchesExerciseMarksSearch(exercise, query)) : [];
  const picker = useMemo(() => catalog.status === "ready" ? getPickerGroups(catalog.exercises) : null, [catalog]);

  useEffect(() => {
    if (focusOnNavigation && !exerciseId) heading.current?.focus();
  }, [focusOnNavigation, exerciseId]);
  useEffect(() => {
    const controller = new AbortController();
    setCatalog({ status: "loading" });
    void loadCatalog(controller.signal).then(exercises => {
      if (!controller.signal.aborted) setCatalog({ status: "ready", exercises });
    }).catch(() => {
      if (!controller.signal.aborted) setCatalog({ status: "error" });
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (!focusOnNavigation || !selected) return;
    focusResults(resultsHeading.current, pointerSelection.current === selected.id);
    pointerSelection.current = null;
  }, [focusOnNavigation, selected]);

  function renderChoices(exercises: Exercise[], label: string) {
    return <ul className="marks-exercises" role="list" aria-label={label}>
      {exercises.map(exercise => <li key={exercise.id}>
        <button type="button" className="routine-secondary" aria-pressed={exerciseId === exercise.id} onClick={event => {
          const pointer = event.detail > 0;
          setSearch("");
          setShowChoices(false);
          if (exercise.id === exerciseId) focusResults(resultsHeading.current, pointer);
          else {
            pointerSelection.current = pointer ? exercise.id : null;
            window.location.hash = marksForExercise(exercise.id);
          }
        }}>{exercise.name}</button>
      </li>)}
    </ul>;
  }

  return <main id="page-content" className="page-content routines-workspace marks-page" tabIndex={-1}>
    <header className="routine-page-heading routine-list-heading">
      <div><h1 ref={heading} tabIndex={-1}>Comparar marcas</h1>
        <p>Consulta cómo cambian tu fuerza y tu volumen de entrenamiento en un ejercicio.</p>
      </div>
      <a className="routine-action-link routine-secondary" href={trainingHistoryRoute}>Volver al historial</a>
    </header>
    <section className="marks-card marks-picker" aria-label="Seleccionar ejercicio">
      {catalog.status === "loading" && <p role="status">Cargando catálogo de ejercicios.</p>}
      {catalog.status === "error" && <>
        <p role="alert">No hemos podido cargar el catálogo de ejercicios.</p>
        <button type="button" className="routine-secondary" onClick={() => setAttempt(value => value + 1)}>Volver a intentar</button>
      </>}
      {catalog.status === "ready" && <>
        <label htmlFor="marks-search">Buscar ejercicio</label>
        <div className="marks-picker-controls">
          <input id="marks-search" type="search" value={search} autoComplete="off"
            placeholder="Nombre, grupo, etiqueta o equipamiento."
            onChange={event => { setSearch(event.target.value); setShowChoices(true); }}
            onFocus={() => setShowChoices(true)}
            onClick={() => setShowChoices(true)} />
          {selected && <button type="button" className="routine-secondary" aria-expanded={choicesOpen}
            aria-controls="marks-choices" onClick={() => setShowChoices(open => !open)}>
            {choicesOpen ? "Ocultar ejercicios" : "Mostrar ejercicios"}
          </button>}
        </div>
        <div id="marks-choices" hidden={!choicesOpen}>
          {choicesOpen && (query
            ? matches.length ? renderChoices(matches, "Resultados de búsqueda") : <p role="status">No encontramos ejercicios con esa búsqueda.</p>
            : catalog.exercises.length ? <>
              {!!picker?.shortcuts.length && <div>
                <h2>Ejercicios básicos</h2>
                {renderChoices(picker.shortcuts, "Ejercicios básicos")}
              </div>}
              {!!picker?.groups.length && <div>
                <h2>{picker.shortcuts.length ? "Otros ejercicios por categoría" : "Ejercicios por categoría"}</h2>
                <div className="marks-picker-groups">
                  {picker.groups.map(([group, exercises]) => <details key={group}>
                    <summary>{group}</summary>
                    {renderChoices(exercises, group)}
                  </details>)}
                </div>
              </div>}
            </> : <p role="status">El catálogo no tiene ejercicios disponibles.</p>)}
        </div>
      </>}
    </section>
    {history.status === "loading" && <p role="status">Cargando historial.</p>}
    {history.status === "error" && <section className="marks-card">
      <p role="alert">No hemos podido cargar el historial de entrenamientos.</p>
      <button type="button" className="routine-secondary" onClick={retryHistory}>Volver a intentar</button>
    </section>}
    {selected && <div>
      <h2 ref={resultsHeading} className="marks-selected-heading" tabIndex={-1}>Resultados de {selected.name}</h2>
      {history.status === "ready" && <ExerciseMarkResults key={selected.id} exerciseId={selected.id}
        exerciseName={selected.name} sessions={history.sessions} />}
    </div>}
  </main>;
}
