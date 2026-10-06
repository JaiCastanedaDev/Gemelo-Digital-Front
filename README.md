# Gemelo Digital — Frontend

Aplicación web (React 19, Vite 7, TypeScript estricto) del gemelo digital de un edificio residencial: estado general, dashboards de salud estructural, consumo y confort, sensores con series de tiempo, alertas en tiempo real, gemelo 3D (visor IFC), mantenimiento con evidencias y reportes en PDF. La interfaz está en español y es accesible (WCAG 2.1 AA) y responsive.

Es un monorepo pnpm + Turborepo:

- `apps/web`: la aplicación (páginas, mocks con MSW, pruebas E2E y de contrato).
- `packages/*`: `@gd/api` (cliente HTTP y esquemas), `@gd/domain` (reglas de negocio), `@gd/query` (hooks de TanStack Query) y `@gd/realtime` (socket.io).

## Requisitos

- Node 24
- pnpm 10 (la versión exacta está en `packageManager` del `package.json` raíz)

```
pnpm install
```

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo en http://localhost:5173 con **datos simulados** (MSW), sin backend. |
| `pnpm dev:api` | Igual, pero contra el backend real en `http://localhost:3000` (`apps/web/.env.api`). |
| `pnpm check` | Verificación completa: `lint`, `typecheck`, pruebas unitarias y `build` (el build incluye `apps/web/scripts/check-bundle-size.mjs`, que falla si el chunk de entrada supera 500 kB). |
| `pnpm test` | Pruebas unitarias y de componentes (Vitest + Testing Library). |
| `pnpm e2e` | Pruebas E2E con Playwright (tablet 820 px y escritorio 1440 px) contra el servidor de desarrollo con mocks. |
| `pnpm e2e:csp` | E2E contra el build de producción para comprobar la política de seguridad de contenido (CSP). |
| `pnpm contract` | Suite de contrato contra un backend real (ver abajo). |

La primera vez, Playwright necesita su navegador: `pnpm --filter @gd/web exec playwright install chromium`.

### Suite de contrato

Comprueba que un backend real cumple los esquemas que espera el frontend (login, dashboards, listas `{ count, data }`, roles, PDF, evidencias). Corre en Node, sin MSW, y **solo** si se definen las variables; sin ellas queda omitida y `pnpm contract` termina bien. No forma parte de la CI porque necesita un backend y credenciales.

| Variable | Descripción |
|---|---|
| `CONTRACT_BASE_URL` | Origen del backend, p. ej. `https://api.conjunto.co` (sin `/api/v1`). |
| `CONTRACT_ADMIN_EMAIL` / `CONTRACT_ADMIN_PASSWORD` | Credenciales de un usuario ADMIN. |
| `CONTRACT_RESIDENT_EMAIL` / `CONTRACT_RESIDENT_PASSWORD` | Credenciales de un usuario RESIDENTE. |
| `CONTRACT_ALLOW_WRITES=1` | Opcional. Activa las pruebas que escriben: crear y completar tareas (con subida de evidencia y prueba de 413) y acusar una alerta. Úsalo solo contra un entorno de pruebas. |

```
CONTRACT_BASE_URL=http://localhost:3000 \
CONTRACT_ADMIN_EMAIL=... CONTRACT_ADMIN_PASSWORD=... \
CONTRACT_RESIDENT_EMAIL=... CONTRACT_RESIDENT_PASSWORD=... \
pnpm contract
```

## Modo con datos simulados

`pnpm dev` y las pruebas E2E usan MSW: un service worker responde la API y el tiempo real en el navegador.

Usuarios de demostración (contraseña `Demo1234!` para ambos):

| Correo | Rol | Qué ve |
|---|---|---|
| `admin@demo.co` | ADMIN | Todo: valores numéricos, sensores, gemelo 3D, mantenimiento y reportes. |
| `residente@demo.co` | RESIDENTE | Estado general, confort y alertas sin valores numéricos. |

(`limite@demo.co` responde 429 al iniciar sesión, para probar el límite de intentos.)

El escenario de datos se elige con `?escenario=` en la página de ingreso, p. ej. `/login?escenario=critico`; se recuerda en la pestaña:

| Escenario | Descripción |
|---|---|
| `sano` | Valor por defecto: todo normal. |
| `critico` | Alertas críticas y de advertencia, un sensor sin conexión. |
| `caido` | El API falla, para ver los estados de error. |
| `vacio` | Sin datos. |

## Despliegue y documentación

- [Guía de despliegue](docs/despliegue.md): qué se publica, variables `VITE_*` y cabeceras HTTP (CSP).
- [Diseño (spec)](docs/superpowers/specs/2026-10-02-gemelo-digital-front-design.md)
- [Planes de implementación](docs/superpowers/plans/): fundaciones, alertas en tiempo real, dashboards y series, gemelo 3D, mantenimiento y cierre.

## Integración continua

`.github/workflows/ci.yml` (GitHub Actions) corre en cada push a `main` y en cada pull request: el job `check` (lint, tipos, pruebas y build) y el job `e2e` (`pnpm e2e` y `pnpm e2e:csp`); si falla, sube el reporte de Playwright como artefacto.
