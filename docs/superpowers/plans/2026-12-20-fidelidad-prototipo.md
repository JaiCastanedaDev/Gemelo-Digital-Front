# Fidelidad 1 a 1 con el prototipo — plan

> Ejecutado en sesión, sin subagentes. Spec: `docs/superpowers/specs/2026-12-20-fidelidad-prototipo-design.md`.

**Goal:** marco con pestañas, Resumen como el prototipo, acciones de alerta y acceso de residente a lo que el prototipo le muestra.

- **P1 Marco:** `ViewRoleProvider` (rol efectivo; solo ADMIN alterna), `TopTabs` (Resumen, Gemelo 3D, Consumos, Alertas, Mantenimiento + menú "Más": Estructural, Calidad del aire, Sensores, Reportes) en lugar de `Sidebar`; cabecera "Conjunto Los Cerezos · N torres"; `CriticalBanner` global en el shell con "Notificación push · {torre} · Crítico". Tests: tabs por rol, interruptor oculta pestaña Mantenimiento, banner presente en otra ruta.
- **P2 Resumen:** `SummaryKpis` (Energía, Agua, CO₂ sótano, Inclinación con estado), anillo + KPIs en una tarjeta, alertas con botón "Atender ahora" (CRITICAL) / "Marcar atendida" (WARNING) solo con rol efectivo ADMIN; se retiran de Resumen conteos, densidad y tarjetas de enlace (siguen en Sensores y en el menú). Tests.
- **P3 Pestañas restantes:** Mantenimiento con botón "Descargar reporte mensual"; leyenda de niveles en Alertas (ya existe); Consumos con tarjeta de 7 días ya existente.
- **P4 Residente:** rutas `/gemelo` y `/consumos` abiertas a RESIDENTE (el Gemelo 3D del residente muestra solo el edificio por pisos); backend: `GET /dashboard/consumption` para RESIDENTE. Tests en ambos repos.
- **P5 Verificación:** lint, typecheck, tests, build, capturas finales contra el prototipo.
