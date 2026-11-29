const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { mkdir, readFile, writeFile } = require('node:fs/promises');
const express = require('express');
const { rateLimit } = require('express-rate-limit');

const DAY_MS = 24 * 60 * 60 * 1000;

// Desplaza las fechas de la semilla para que la primera sesión caiga mañana
// (UTC, como compara la web) y conserva la separación entre sesiones.
async function seedSchedules(seedPath, targetPath, now = new Date()) {
  const schedules = JSON.parse(await readFile(seedPath, 'utf8'));
  const first = Math.min(...schedules.map(schedule => Date.parse(schedule.date)));
  const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const offset = Math.round((tomorrow - first) / DAY_MS) * DAY_MS;
  const shifted = schedules.map(schedule => ({
    ...schedule,
    date: new Date(Date.parse(schedule.date) + offset).toISOString().slice(0, 10),
  }));
  await writeFile(targetPath, JSON.stringify(shifted, null, 2) + '\n', { flag: 'wx' });
}

// Separate persistent data: edits survive restarts without touching personal data.
async function main() {
  const root = resolve(__dirname, '..');
  const { createApp } = await import(pathToFileURL(resolve(root, 'api/dist/api/src/app.js')).href);
  const { createRoutineStore } = await import(pathToFileURL(resolve(root, 'api/dist/api/src/routines.js')).href);
  const routinesFile = pathToFileURL(resolve(root, 'api/data/routines.demo.local.json'));
  const routinesSeed = pathToFileURL(resolve(root, 'api/data/routines.demo.json'));
  const schedulesFile = resolve(root, 'api/data/schedules.demo.local.json');
  const schedulesSeed = resolve(root, 'api/data/schedules.demo.json');
  await mkdir(resolve(root, 'api/data'), { recursive: true });
  try {
    await seedSchedules(schedulesSeed, schedulesFile);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  // Fail before opening the server if the existing demo data cannot be read.
  await createRoutineStore(routinesFile, routinesSeed).read();
  const app = createApp({
    webDirectory: resolve(root, 'web/dist'),
    catalogFile: pathToFileURL(resolve(root, 'api/data/exercises.json')),
    routinesFile,
    routinesSeed,
    scheduleFile: pathToFileURL(schedulesFile),
    trainingSessionFile: pathToFileURL(resolve(root, 'api/data/training-session.demo.local.json')),
    // Render publica el commit desplegado en RENDER_GIT_COMMIT.
    version: process.env.RENDER_GIT_COMMIT,
  });
  // La demo pública admite escrituras de cualquiera: se limitan por IP sin tocar las lecturas.
  // El margen es amplio porque toda una clase puede compartir la IP de la universidad.
  const publicApp = express();
  publicApp.disable('x-powered-by');
  publicApp.set('trust proxy', 1);
  publicApp.use('/api', rateLimit({
    windowMs: 60 * 1000,
    limit: Number(process.env.DEMO_WRITE_LIMIT) || 100,
    skip: request => request.method === 'GET' || request.method === 'HEAD',
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Demasiados cambios seguidos. Espera un minuto y vuelve a intentarlo.' },
  }));
  publicApp.use(app);
  // Render y otras plataformas asignan PORT y necesitan escuchar en todas las interfaces.
  const port = Number(process.env.PORT) || 3108;
  const host = process.env.HOST || '127.0.0.1';
  const server = publicApp.listen(port, host, () => {
    console.log(`Demo Healthy Life: http://${host}:${port}`);
    console.log('La demo guarda las rutinas, programaciones y sesión activa en archivos *.demo.local.json de api/data.');
    console.log('Las rutinas personales permanecen en su archivo habitual.');
  });
  server.on('error', error => {
    console.error('No se pudo arrancar la demo:', error.message);
    process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => server.close());
  }
}

main().catch(error => {
  console.error('No se pudo preparar la demo:', error.message);
  process.exitCode = 1;
});
