# Ejecutar en Visual Studio Code (Windows)

Este proyecto se ejecuta como una aplicación web local. Requiere Node.js 22.13 o posterior, npm 10 o posterior y Docker Desktop con Docker Compose.

## Preparación inicial

1. Abre la carpeta `control-infracciones-encierros` en Visual Studio Code.
2. Abre **Terminal > Ejecutar tarea...** y elige **Preparar variables locales**. Esto crea `.env` para Docker y `backend/infracciones-api/.env` para la API, ambos desde la plantilla local.
3. Revisa `backend/infracciones-api/.env`. Los valores son únicamente para desarrollo local; cambia `ADMIN_PASSWORD` si vas a crear el usuario inicial.
4. Ejecuta **API: instalar dependencias** y **Web: instalar dependencias**.
5. Inicia Docker Desktop y ejecuta **PostgreSQL: iniciar**.
6. Ejecuta **API: iniciar en desarrollo** y **Web: iniciar en desarrollo** en terminales separadas.
7. Abre la dirección que indique Vite, normalmente `http://localhost:5173`.

La interfaz envía las llamadas `/api` a `http://localhost:3000`. La API usa PostgreSQL en `localhost:5434`. Si es una base nueva, aplica las migraciones desde la carpeta de la API con `npm run migration:run`; el usuario inicial se crea con `npm run seed:admin` después de configurar `ADMIN_EMAIL` y `ADMIN_PASSWORD`.

En cualquier momento puedes seleccionar estas tareas con **Terminal > Ejecutar tarea...**. La carpeta `.vscode` contiene las tareas de arranque del proyecto.

