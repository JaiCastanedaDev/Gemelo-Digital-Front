# Despliegue gratuito: Cloudflare Pages + Render + Neon

## 1. Base de datos (Neon)
1. Cree un proyecto Postgres 16 y copie la cadena de conexión (con `?sslmode=require`).
2. Una sola vez, desde su equipo: `DATABASE_URL="<cadena>" npx prisma migrate deploy && DATABASE_URL="<cadena>" node prisma/seed.js`.

## 2. API (Render)
1. New → Blueprint → seleccione este repo (usa `render.yaml`).
2. Complete `DATABASE_URL` (Neon) y `CORS_ORIGINS` (origen exacto del front, sin barra final).
3. Verifique `https://<servicio>.onrender.com/health`.
- El plan gratuito duerme tras ~15 min sin tráfico (la primera petición tarda ~50 s) y su disco es efímero: las evidencias subidas se pierden al reiniciar. Para producción, use almacenamiento de objetos.
- Los dispositivos deben enviar lecturas a `https://<servicio>.onrender.com/api/v1/ingest`.

## 3. Front (Cloudflare Pages)
Workers & Pages → Create → Pages → conectar el repo del front:
- Build command: `pnpm install --frozen-lockfile && pnpm --filter @gd/web build:cloudflare`
- Output directory: `apps/web/dist`
- Variables: `NODE_VERSION=24`, `VITE_API_BASE_URL=https://<servicio>.onrender.com`, `VITE_USE_MOCKS=false`, `VITE_CONJUNTO_NAME=<nombre>`.
- `build:cloudflare` genera `dist/_headers` (CSP con el origen del API, caché y cabeceras de seguridad). El fallback de SPA lo da Pages por defecto (no hay `404.html`).
- Tras el primer despliegue, ponga su URL en `CORS_ORIGINS` de Render.

## Limitación: modelo IFC de Torre 1
`building-v01.ifc` pesa 70 MB y Pages admite 25 MiB por archivo; no está en el repo. Opciones: alojarlo en Cloudflare R2 (y añadir su origen a `connect-src`), o cambiar el `model_key` de la torre para usar la vista de pisos SVG de reserva.
