# HU03 · Registrar una serie realizada — Interfaz

> *Como persona que entrena, quiero registrar las repeticiones, el peso y el RPE de cada serie para guardar lo que hice realmente.*

Este documento cubre la parte web (SCRUM-124, SCRUM-125 y SCRUM-126). El contrato de la API y su validación se documentan aparte.

## Interfaz

En la pantalla de sesión activa (`#/rutinas/sesion`), cada ejercicio muestra, debajo de sus valores planificados:

1. **Series realizadas**: tabla con número de serie, repeticiones, peso y esfuerzo reales. Junto a cada valor real aparece lo previsto en la rutina:
   - Repeticiones: `8 (previstas 10)`. Si difieren, la celda se resalta y añade el texto `2 menos` / `1 más` (no depende solo del color).
   - Peso: valor real (`62,5 kg`) o `Peso corporal` si es 0. La rutina no planifica peso.
   - Esfuerzo registrado: `RPE 7,5 (≈ RIR 2,5)`. En una serie prevista aparece por separado el objetivo de la rutina, por ejemplo `Previsto: RIR 2 (≈ RPE 8)`.
   - El ejercicio actual indica la serie que toca y distingue las realizadas, omitidas y pendientes.
2. **Formulario «Registrar serie N»** con Repeticiones, Peso (kg) y esfuerzo. Propone las repeticiones previstas y el peso/esfuerzo de la serie anterior. Permite indicar RPE o RIR, acepta coma o punto decimal y muestra el objetivo de esfuerzo junto al campo. La API guarda el valor en RPE.
3. El temporizador de descanso (HU06) inicia el descanso configurado al confirmar el guardado.

### Validación en el navegador (SCRUM-124)

Usa `PERFORMED_SET_LIMITS` e `isValidSetValue` de `shared/performedSets.ts`, igual que la API. Los mensajes distinguen entre campo vacío, valor no numérico, negativo, fuera de rango (repeticiones 1–100, peso 0–500 kg, RPE 1–10) y paso no permitido (repeticiones enteras, peso y RPE en pasos de 0,5). Si hay un error, no se envía ninguna petición. Cada campo erróneo queda marcado con `aria-invalid`, se describe con su mensaje y el foco pasa al primer campo incorrecto.

### Guardado (SCRUM-125)

`recordPerformedSet` (`web/src/routines/api.ts`) envía `POST /api/sessions/active/sets` y comprueba la respuesta con `isPerformedSet`. La serie confirmada se añade al estado de la sesión, así que la tabla se actualiza sin recargar la página. Un mensaje `role="status"` confirma el guardado, por ejemplo «Serie 2 de Sentadilla guardada: 8 repeticiones, 62,5 kg, RPE 9 (≈ RIR 1).». Durante el envío, el botón muestra «Guardando…» y no admite un segundo envío.

### Errores y reintento (SCRUM-126)

- **Sin conexión** (fallo de red o más de 15 s sin respuesta): «No se puede conectar con el servidor y no se ha podido confirmar el guardado; tus datos siguen en el formulario…», con botón **Reintentar**. Antes de reenviar, el reintento consulta la sesión en el servidor: si la serie ya se guardó (se perdió solo la respuesta), la muestra y no la envía de nuevo, para no duplicarla.
- **Error del servidor**: se muestra su mensaje seguido de «La serie no se ha guardado.». Si no hay sesión activa (404), se indica que hay que volver a Mis rutinas.
- El aviso usa `role="alert"`. Los valores escritos se conservan y, al reintentar, el foco pasa a «Guardar serie».

### Accesibilidad y móvil

Las etiquetas y los botones incluyen el nombre del ejercicio para lectores de pantalla («Repeticiones de Sentadilla», «Guardar serie de Sentadilla»). Las series se muestran en una tabla con `caption` y cabeceras, sin añadir elementos de lista dentro de cada ejercicio. Los controles miden al menos 44 px de alto. A 480 px o menos, el formulario usa dos columnas y lo previsto pasa debajo del valor real. No hay desbordamiento horizontal a 320 ni 390 px.

## Archivos

| Archivo | Función |
| --- | --- |
| `web/src/routines/PerformedSetForm.tsx` | Formulario, guardado, errores y reintento |
| `web/src/routines/PerformedSetsTable.tsx` | Tabla de series reales frente a previstas |
| `web/src/routines/setValidation.ts` | Validación y mensajes a partir de los límites compartidos |
| `web/src/routines/performed-sets.css` | Estilos y adaptación móvil |
| `web/src/routines/TrainingSession.tsx` | Integración en la sesión y actualización sin recarga |
| `tests/e2e/p5-performed-sets.spec.ts` | Pruebas de extremo a extremo |

## Pruebas

`tests/e2e/p5-performed-sets.spec.ts` (Chromium y WebKit con `npm run test:cross-browser`):

1. Registra una serie distinta de lo previsto. La serie aparece sin recargar, con lo previsto y la diferencia, y se conserva al recargar. Incluye una revisión axe del formulario y de la tabla.
2. Comprueba que la validación bloquea campos vacíos, negativos, fuera de rango, decimales no permitidos y texto. No se envía ningún `POST`.
3. Simula un fallo de red con `page.route` y después un error 500. Comprueba los avisos y que el reintento guarda la serie.
4. Comprueba que no hay desbordamiento horizontal a 320 y 390 px y que los controles miden al menos 44 px.

Las pruebas crean la sesión si no existe y cuentan las series previas, así que no dependen del orden de ejecución.

## Evidencias

- `docs/evidencias/HU03-sesion-escritorio.png` y `docs/evidencias/HU03-sesion-movil-390.png`: sesión con series registradas.
- `docs/evidencias/HU03-validacion-movil-390.png`: errores de validación.
- `docs/evidencias/HU03-error-conexion-movil-390.png` y `docs/evidencias/HU03-error-conexion-escritorio.png`: fallo de conexión con «Reintentar».

## Limitaciones conocidas

- La HU14 permite corregir una serie guardada. El borrado sigue fuera del alcance.
- La rutina no planifica peso ni RPE: el RPE previsto es una aproximación a partir del RIR y solo aparece si la rutina tiene RIR.
