# Rediseño visual inspirado en el prototipo "Gemelo Digital 3D"

## Intención y por qué

Se entregó un prototipo HTML estático ("Gemelo Digital 3D · Prototipo 1")
con un lenguaje visual propio (anillo de score circular, tarjetas KPI,
banner de alerta crítica estilo "push", leyenda de niveles de alerta,
gráfico de barras semanal con resaltado de anomalías, timeline de
mantenimiento). El pedido es traer ese lenguaje visual y esas piezas a la
aplicación real (`apps/web`), que ya tiene datos y lógica reales —no
recrear el prototipo como maqueta aparte.

El prototipo completo (HTML/CSS/JS autocontenido, tal como se recibió) se
guardó como referencia en
[`docs/superpowers/specs/2026-11-20-prototype-reference.html`](./2026-11-20-prototype-reference.html)
para que cualquier implementador pueda inspeccionar la estructura y
estilos exactos (proporciones del anillo, del banner `.push`, de la
leyenda `.leg` y del timeline `.tl`) en vez de depender solo de la
descripción en prosa de este documento.

La app real difiere del prototipo en varios puntos estructurales: modela
un edificio único con pisos IFC (no 3 torres), tiene un visor 3D real
sobre `@thatopen/components`/three.js (no una silueta SVG dibujada a
mano), y el consumo se reporta hoy como snapshot mensual por tipo de
unidad (kWh/m³), no como serie semanal agregada a nivel de edificio.
Este diseño separa qué se adopta tal cual, qué se adapta a los datos
reales disponibles, y qué queda fuera.

## Alcance acordado con el usuario

- Se adopta tanto el lenguaje visual del prototipo **como** piezas de
  funcionalidad nueva que hoy no existen, siempre conectadas a datos
  reales/mock ya existentes (no datos inventados in-memory como en el
  prototipo).
- Color de marca: se **adopta el acento teal del prototipo** (`#0e6b73`)
  como nuevo `--accent`, reemplazando el azul actual en toda la app
  (botones, links, focus ring, elementos activos), no solo en las piezas
  nuevas. Decisión explícita del usuario.
- El gráfico semanal con resaltado de anomalías vive **dentro del panel
  de detalle de cada medidor individual** (agua/energía) en
  `ConsumptionPage`, no como agregado de todo el edificio. Decisión
  explícita del usuario, dado que el backend no expone hoy un agregado
  semanal a nivel de edificio, mientras que cada medidor ya tiene series
  reales de 7 días vía la feature `series`.

## Goals

1. **Paleta de marca**: introducir `--accent` teal (`#0e6b73` claro /
   equivalente ajustado para contraste en oscuro) en
   `apps/web/src/ui/tokens.css`, en el bloque base y en el bloque
   `@media (prefers-color-scheme: dark)`, manteniendo los tokens de
   estado existentes (`--status-critical/-warning/-info/-ok/-offline`)
   intactos salvo que choquen visualmente con el nuevo acento.
2. **Anillo de score**: rediseñar `HealthScoreCard`
   (`apps/web/src/features/home/HealthScoreCard.tsx`) con el patrón del
   prototipo: anillo SVG circular (`stroke-dasharray`/`stroke-dashoffset`
   proporcional al score 0–100), número grande, descripción corta, y
   pill de estado coloreada según nivel (ok/warn/bad), usando el cálculo
   de score que ya existe.
3. **Banner de alerta crítica estilo "push"**: restylear
   `CriticalBanner.tsx` para que visualmente siga el patrón `.push` del
   prototipo (barra oscura, punto de color, título en negrita + mensaje),
   conservando su condición de disparo actual (alertas CRITICAL sin
   reconocer) y su integración con el WebSocket/toast ya existentes — sin
   construir infraestructura de notificaciones nueva, porque ya existe
   (`RealtimeProvider`, `ToastProvider`, `alertToast.ts`, `alertSound.ts`).
4. **Leyenda de niveles de alerta**: nuevo componente reutilizable (p. ej.
   `apps/web/src/ui/AlertLevelLegend.tsx`) que replique la grilla
   `.leg` del prototipo (punto de color + nombre + descripción corta por
   nivel: Crítico/Advertencia/Informativo/Normal), usado en
   `AlertsPage.tsx` y disponible para otras páginas si aplica.
5. **Vista semanal con anomalías por medidor**: en el panel de detalle de
   un medidor de consumo (dentro de `ConsumptionPage`/
   `SensorDetailPanel`), añadir una vista de barras de los últimos 7 días
   (usando el rango `'7d'` ya soportado por `useSensorReadings`/
   `readingsToSeries`), con:
   - línea punteada de promedio (como en el prototipo, usando los primeros
     días como referencia o el promedio del periodo, lo que sea coherente
     con los datos reales disponibles — detalle para el implementador),
   - barras resaltadas en warning/bad cuando el valor supera umbrales
     relativos al promedio (el prototipo usa >1.3× y >2× como referencia,
     ajustable),
   - un texto de insight corto (p. ej. "El consumo de [medidor] está X%
     sobre su promedio habitual").
   Esto se construye sobre la infraestructura ECharts ya existente
   (`ui/chart/EChart.tsx`, patrones de `barOptions.ts`/
   `timeSeriesOption.ts`), sin crear un nuevo tipo de gráfico desde cero.
6. **Timeline de mantenimiento**: añadir una vista de línea de tiempo para
   `MaintenanceTask[]` (en `MaintenancePage`/`TaskList`) que siga el
   patrón `.tl` del prototipo (fecha a la izquierda, descripción y
   detalle a la derecha), ordenada por la fecha disponible más relevante
   (`completed_at` si existe, si no `due_date`). Como `MaintenanceTask`
   no tiene `created_at`, la timeline refleja vencimientos/cierres, no
   creación — esto debe quedar claro en la UI (p. ej. no inventar una
   fecha de "creación").
7. Mantener la app funcionando en modo claro y oscuro, con contraste
   WCAG AA (≥4.5:1 para texto) para cualquier color nuevo introducido.

## Non-goals

- No se introduce el concepto de múltiples torres/edificios.
- No se reemplaza el visor 3D real (IFC/three.js) por la silueta
  isométrica SVG del prototipo.
- No se agrega un toggle de "vista celular"/marco de teléfono — la app ya
  es responsive.
- No se agrega un selector de rol admin/residente en la UI — el rol ya
  viene de la autenticación real.
- No se inventan datos nuevos ni se crean mocks adicionales: toda pieza
  nueva usa endpoints/datos que ya existen hoy.

## Anti-goals (qué haría fallar esto aunque "funcione")

- Romper el placeholder "Próximamente" de consumo mensual en
  `ReportsPage` (ver `ReportsPage.test.tsx`) — no se toca esa página.
- Romper tests existentes de alertas, mantenimiento o reportes.
- Degradar el contraste/accesibilidad en modo oscuro al introducir el
  acento teal.
- Mezclar Tailwind o un sistema de estilos distinto — todo se mantiene en
  CSS Modules + `tokens.css`, consistente con el resto de la app.

## Restricciones

- Estilos: CSS Modules por componente + variables centralizadas en
  `ui/tokens.css`. No Tailwind.
- Gráficos: Apache ECharts vía el wrapper existente `ui/chart/EChart.tsx`.
- Dark mode automático vía `prefers-color-scheme` (no hay toggle manual
  hoy; no se agrega uno).
- No modificar el motor 3D (`features/twin3d/engine/createTwinEngine.ts`)
  ni introducir el concepto de torres en el dominio.
- No modificar `packages/api`/esquemas de backend salvo que sea
  estrictamente necesario para leer datos que ya existen (se espera que
  no sea necesario, dado que `sensors.readings` con rango `7d` ya cubre
  la vista semanal por medidor).

## Decisiones ya tomadas por el usuario

- Acento de marca: teal (`#0e6b73`) reemplaza el azul actual, global.
- Ubicación del gráfico semanal con anomalías: panel de detalle de
  medidor individual, no agregado de edificio en Reportes.
- `--chart-1` y `--status-info-fg/-bg` (hoy idénticos al azul `--accent`)
  se mueven también a teal, para mantener coherencia entre el acento de
  marca, la serie principal de las gráficas y el color "informativo".
- Cada barra de la vista semanal por medidor representa el **promedio
  de las lecturas instantáneas de ese día** (tasa media: m³/h o kW
  promedio), no un consumo total integrado. El texto de insight debe
  hablar de "tasa promedio"/"consumo promedio por hora", no de un total
  diario consumido, para ser fiel a lo que el dato realmente mide.

## Qué queda a criterio de quien implemente

- Tono exacto del teal en modo oscuro (ajustar luminosidad para
  contraste AA, no necesariamente el mismo valor que en claro).
- Fórmula exacta del "promedio" usado como línea punteada y los
  multiplicadores de umbral warn/bad en la vista semanal por medidor
  (el prototipo usa promedio de los primeros 4 días y 1.3×/2× como
  referencia; puede ajustarse a lo que tenga sentido con rangos reales
  de 7 días).
- Si el componente de leyenda de niveles (`AlertLevelLegend`) vive en
  `ui/` (compartido) o dentro de `features/alerts/` si no se reutiliza
  en otra página todavía.
- Si la timeline de mantenimiento es una vista adicional (toggle
  lista/timeline) o reemplaza la lista plana actual.
- Nombres exactos de archivos/componentes nuevos, siguiendo las
  convenciones ya usadas en cada feature.
- `SensorDetailPanel.tsx` es compartido por 5 páginas (sensores,
  estructural, confort, gemelo 3D, consumos). La vista semanal con
  anomalías (goal 5) solo aplica a sensores de categoría `consumption`:
  se implementa como una sección condicionada por categoría dentro del
  panel, o como un panel/wrapper específico de consumo que reutiliza las
  piezas de gráfico existentes sin tocar el comportamiento de las otras
  4 páginas. Se prefiere minimizar el radio de impacto sobre páginas no
  relacionadas con consumo.
- Tareas de mantenimiento sin `due_date` ni `completed_at`: en la
  timeline se agrupan en un bloque "Sin fecha" (al final o al inicio,
  a criterio del implementador) en vez de omitirse o fallar al
  ordenar.
