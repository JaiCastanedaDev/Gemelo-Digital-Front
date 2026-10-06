# Guía de despliegue

Para quien configura el servidor web que publica el Gemelo Digital. La aplicación es estática: no necesita Node en producción.

## Qué se despliega

La carpeta `apps/web/dist`, generada con `pnpm --filter @gd/web build` (o `pnpm build`). Contiene:

- `index.html`: entrada de la SPA (ya incluye la CSP en un `<meta>`).
- `assets/`: JS y CSS con hash en el nombre.
- `3d/<versión>/`: WASM del motor IFC (`web-ifc`), la versión es la de la dependencia.
- `models/`: modelos del gemelo 3D.
- `mockServiceWorker.js`: solo lo usa el modo con datos simulados; en producción real no se registra.

Las variables `VITE_*` se leen **al compilar**: cambiarlas exige volver a construir.

## Variables de entorno

| Variable | Obligatoria | Descripción |
|---|---|---|
| `VITE_USE_MOCKS` | no (`false` en producción) | `true` activa datos simulados con MSW. No usar en producción. |
| `VITE_API_BASE_URL` | sí con backend real | Origen del API REST, p. ej. `https://api.conjunto.co`. Vacío = mismo origen. Se añade a `connect-src`. |
| `VITE_REALTIME_URL` | no | Origen del servidor de tiempo real (socket.io), con esquema `http(s)://` o `ws(s)://`. Si falta se usa `VITE_API_BASE_URL`, y si tampoco existe, el mismo origen. Se añade a `connect-src` en sus dos formas (http/https y ws/wss). Un valor sin esquema o con otro esquema detiene el build con un error. |

## Cabeceras HTTP

El build ya embebe la CSP como `<meta http-equiv="Content-Security-Policy">`, pero el servidor debe enviarla también como cabecera, añadiendo `frame-ancestors 'none'` (un `<meta>` no puede expresarlo). Con los orígenes de ejemplo `https://api.conjunto.co` (API) y el mismo para tiempo real:

```
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self' https://api.conjunto.co wss://api.conjunto.co; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-src 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
```

Sin backend externo, `connect-src` es solo `'self'`. Para obtener la política exacta de un build, copie el `content` del `<meta>` de `dist/index.html` y añada `; frame-ancestors 'none'`.

Por qué cada permiso no estándar:

- `script-src 'self' 'wasm-unsafe-eval'`: no hay scripts en línea ni `eval`. `wasm-unsafe-eval` es solo para compilar el WASM del visor 3D.
- `worker-src 'self' blob:`: el worker de reducción de series es un archivo propio con hash en `/assets/` (`'self'`); `blob:` lo necesita el worker de fragmentos del visor 3D, que la librería crea a partir de un blob.
- `img-src ... blob: data:`: las evidencias protegidas se descargan y se muestran como `blob:`.
- `style-src 'self'`: sin excepciones; la aplicación no necesita estilos en línea.

## Caché

| Ruta | Cabecera `Cache-Control` |
|---|---|
| `/assets/*` | `public, max-age=31536000, immutable` |
| `/3d/<versión>/*` | `public, max-age=31536000, immutable` |
| `/index.html` | `no-cache` |
| `/models/*` | `no-cache` |
| `/mockServiceWorker.js` | `no-cache` |

## Fallback de SPA

Toda ruta que no corresponda a un archivo existente debe responder `index.html` con código 200 (p. ej. nginx: `try_files $uri /index.html;`). Esa respuesta de fallback también lleva `Cache-Control: no-cache` (es el mismo `index.html`): si se cachea, tras un despliegue los usuarios seguirían cargando chunks con hash que ya no existen. No aplicar el fallback a `/assets/`, `/3d/` ni `/models/`: un archivo faltante debe dar 404.

## Subida de evidencias y límite del proxy

Las evidencias de mantenimiento pesan hasta 5 MB. Si un proxy inverso (API en el mismo origen, `VITE_API_BASE_URL` vacío) está delante del backend, su límite de cuerpo debe ser mayor que el del backend: en nginx, `client_max_body_size 6m;` (el valor por defecto es 1 MB y rechazaría con 413 archivos válidos de 2 MB). La interfaz distingue ambos casos: "El archivo supera 5 MB." solo si el backend responde `UPLOAD_TOO_LARGE`; cualquier otro 413 se muestra como "El servidor rechazó el archivo por su tamaño.".

## Modo con backend real

- Desarrollo contra un API local: `pnpm dev:api` (usa `apps/web/.env.api`, `VITE_API_BASE_URL=http://localhost:3000`, sin mocks).
- Verificación del contrato del API: `pnpm contract` (ver el README para las variables `CONTRACT_*`).
- Prueba de la CSP contra el build de producción (con mocks): `pnpm e2e:csp`.

## Pendientes con el backend

- **Refresh token**: hoy el cliente lo guarda en `sessionStorage`. Se necesita que el backend lo entregue en una cookie `httpOnly`, `Secure`, `SameSite` adecuada, para que ningún script pueda leerlo.
- **Evidencias**: hoy el cliente las descarga con autenticación y las muestra como `blob:`. Se necesitan URL firmadas y de corta vigencia para servirlas sin exponer el token en la petición de la imagen.
- **CORS**: el API debe permitir el origen donde se sirve la web, y su origen debe coincidir con `VITE_API_BASE_URL` para quedar dentro de `connect-src`.

## Registro de relajaciones de la CSP

Ninguna. Las violaciones halladas al probar el build (ver `pnpm e2e:csp`) se resolvieron en el código: Zod se configura en modo `jitless` (`apps/web/src/app/zodJitless.ts`) para no compilar validadores con `new Function`.
