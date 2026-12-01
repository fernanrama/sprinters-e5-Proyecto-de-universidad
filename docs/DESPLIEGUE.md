# Despliegue de la demo

URL pública: **https://sprinters-e5-demo.onrender.com**

## Del commit a la demo publicada

```
rama feature/*  →  pull request  →  CI (tipos, API, Chromium + WebKit)  →  revisión de otro Dev
      →  merge en main  →  Render compila y publica  →  «Demo publicada» comprueba la URL
```

1. Cada cambio entra por pull request y pasa el flujo **CI** (`.github/workflows/ci.yml`).
2. Tras el merge en `main`, Render vuelve a compilar (`npm ci && npm run build`) y arranca
   `node scripts/start-demo.cjs`. La configuración está en `render.yaml` (Blueprint).
3. Render solo da la nueva versión por buena si `/api/health` responde; si falla, mantiene la anterior.
4. El flujo **Demo publicada** (`.github/workflows/smoke-demo.yml`) espera a que
   `/api/health` devuelva el commit integrado y ejecuta `npm run test:smoke` contra la URL.
   Solo lee datos; no crea ni borra rutinas.

## Comprobar qué versión está publicada

```sh
curl https://sprinters-e5-demo.onrender.com/api/health
# {"status":"ok","service":"sprinters-e5-api","version":"<commit>"}
```

En local, `version` vale `local`.

## Comprobar la demo a mano

Contra la URL pública:

```sh
npm run test:smoke
```

Contra la demo local hay que compilar la web con el aviso de demo, igual que en Render.
En una terminal:

```sh
VITE_DEMO_BANNER=1 npm run demo
```

En otra terminal:

```sh
DEMO_URL=http://127.0.0.1:3108 npm run test:smoke
```

En PowerShell, la primera orden es `$env:VITE_DEMO_BANNER="1"; npm.cmd run demo`.

## Comportamiento de la demo

- **Datos de demostración:** seis rutinas y seis programaciones. Las fechas se desplazan para que
  la primera sesión sea al día siguiente del arranque.
- **Datos efímeros:** el plan gratuito no conserva el disco. Al reiniciar, redesplegar o despertar tras
  unos 15 minutos sin uso, la demo vuelve a los datos iniciales. La web lo avisa con una franja superior
  (`VITE_DEMO_BANNER=1`, solo en Render).
- **Arranque en frío:** la primera visita tras un rato sin uso tarda entre 30 y 60 segundos.
  Antes de una presentación, abrir la URL un par de minutos antes.
- **Límite de cambios:** cada IP puede hacer 100 escrituras por minuto (las lecturas no cuentan).
  Es holgado porque toda una clase puede salir por la misma IP.

## Decisiones y alternativas descartadas

| Decisión | Alternativa | Motivo |
| --- | --- | --- |
| Render, plan gratuito | Railway o Fly.io con disco persistente | Coste cero; para una demo basta con datos reiniciables. |
| Un solo servicio (Express sirve API y web) | Web estática y API por separado | Menos piezas que configurar; mismo origen y sin CORS. |
| Ficheros JSON | Base de datos (SQLite, Postgres) | No lo pide el backlog; migrar costaría días sin valor para el usuario. |
| Modo demo con datos propios | Exponer los datos de `npm start` | Los datos personales no salen del ordenador. |
| Sin usuarios ni login | Autenticación | Fuera del alcance del producto actual; se mitiga con el aviso y el límite de escrituras. |

## Mantenimiento

- Cambiar la rama desplegada: Render → servicio `sprinters-e5-demo` → *Settings* → *Branch*.
- Registros y despliegues: panel de Render → *Logs* / *Events*.
- Variables de entorno: definidas en `render.yaml`; Render las sincroniza al integrar cambios en ese archivo.
