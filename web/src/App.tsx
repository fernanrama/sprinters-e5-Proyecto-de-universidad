import { useEffect, useRef, useState } from "react";
import Catalog from "./Catalog";
import { Routines } from "./routines/Routines";
import { TrainingSession, trainingSessionRoute } from "./routines/TrainingSession";
import { TrainingHistoryWorkspace } from "./routines/TrainingHistoryPage";
import { exerciseMarksRoute, marksForExercise, trainingHistoryRoute } from "./routines/historyRoutes";
import { TrainingSessionDetail } from "./routines/TrainingSessionDetail";
import "./routines/routines.css";

export default function App() {
  const [route, setRoute] = useState(window.location.hash || "#/catalogo");
  const [focusRoutinesHeading, setFocusRoutinesHeading] = useState(false);
  const [hasNavigated, setHasNavigated] = useState(false);
  const current = useRef(route);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    function change() {
      const next = window.location.hash || "#/catalogo";
      if (next === current.current) return;
      if (saving || (dirty && !window.confirm("Tienes cambios sin guardar. ¿Quieres descartarlos?"))) {
        window.history.replaceState(null, "", current.current); return;
      }
      setFocusRoutinesHeading(current.current === trainingSessionRoute && next === "#/rutinas");
      setHasNavigated(true);
      current.current = next; setDirty(false); setRoute(next); window.scrollTo(0, 0);
    }
    function unload(event: BeforeUnloadEvent) {
      if (dirty || saving) { event.preventDefault(); event.returnValue = ""; }
    }
    window.addEventListener("hashchange", change);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("hashchange", change);
      window.removeEventListener("beforeunload", unload);
    };
  }, [dirty, saving]);
  const queryStart = route.indexOf("?");
  const path = queryStart === -1 ? route : route.slice(0, queryStart);
  const relatedExercise = queryStart === -1 ? null : new URLSearchParams(route.slice(queryStart + 1)).get("ejercicio");
  const comparing = path === exerciseMarksRoute;
  const history = path === trainingHistoryRoute || comparing;
  const sessionDetailId = comparing ? undefined : path.match(/^#\/historial\/([^/#]+)$/)?.[1];
  const returnToMarks = sessionDetailId && relatedExercise ? marksForExercise(relatedExercise) : undefined;
  const routines = route.startsWith("#/rutinas") || route === trainingSessionRoute;
  return <>
    <a className="skip-link" href="#page-content" tabIndex={0} onClick={(event) => {
      event.preventDefault();
      document.getElementById("page-content")?.focus();
    }}>Saltar al contenido</a>
    {import.meta.env.VITE_DEMO_BANNER === "1" && <p className="demo-banner" role="note">
      <strong>Demo pública:</strong> los cambios se borran cada vez que el servidor se reinicia.
    </p>}
    <header className="topbar">
      <a className="brand" href="#/catalogo" tabIndex={0} aria-label="Healthy Life, catálogo">
        <img src="/brand/urjc.webp" alt="Universidad Rey Juan Carlos" className="university-logo" />
        <span className="brand-title">Healthy Life<small>Entrenamiento · Equipo 5</small></span>
      </a>
      <nav className="primary-nav" aria-label="Navegación principal">
        <a href="#/catalogo" tabIndex={0} aria-current={!routines && !history && !returnToMarks ? "page" : undefined}>Catálogo</a>
        <a href="#/rutinas" tabIndex={0} aria-current={routines ? "page" : undefined}>Mis rutinas</a>
        <a href={trainingHistoryRoute} tabIndex={0} aria-current={history || sessionDetailId ? "page" : undefined}>Historial</a>
      </nav>
    </header>
    <div className="page-shell">
      {route === trainingSessionRoute ? <TrainingSession />
        : sessionDetailId ? <TrainingSessionDetail sessionId={sessionDetailId} returnToMarks={returnToMarks} focusOnNavigation={hasNavigated} />
        : history ? <TrainingHistoryWorkspace comparing={comparing} exerciseId={relatedExercise} focusOnNavigation={hasNavigated} />
        : routines ? <Routines key={route} route={route} focusHeading={focusRoutinesHeading}
          onDirty={setDirty} onSaving={setSaving} /> : <Catalog />}
    </div>
    <footer>Universidad Rey Juan Carlos · Healthy Life · Sprinters E5 <a className="media-credits-link" href="/media-credits.html" tabIndex={0}>Créditos de imágenes</a></footer>
  </>;
}
