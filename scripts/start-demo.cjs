const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { copyFile, mkdir } = require('node:fs/promises');
const { constants } = require('node:fs');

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
    await copyFile(schedulesSeed, schedulesFile, constants.COPYFILE_EXCL);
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
  });
  // Render y otras plataformas asignan PORT y necesitan escuchar en todas las interfaces.
  const port = Number(process.env.PORT) || 3108;
  const host = process.env.HOST || '127.0.0.1';
  const server = app.listen(port, host, () => {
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
