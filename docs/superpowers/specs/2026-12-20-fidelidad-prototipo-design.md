# Fidelidad 1 a 1 con el prototipo — diseño

Prototipo de referencia: "Gemelo Digital 3D · Prototipo 1" (HTML de Studio Amero, adjunto en la conversación; copia local de trabajo fuera del repo).

## Intención

Que cada pantalla de la app se vea y se comporte como el prototipo, sobre los datos reales (torres, alertas, sensores). La comparación se hizo con capturas del prototipo y de la app corriendo con mocks.

## Decisiones del usuario

1. **Navegación por pestañas del prototipo**: cabecera "Conjunto Los Cerezos" + selector de torres + pestañas Resumen / Gemelo 3D / Consumos / Alertas / Mantenimiento. Se retira el sidebar.
2. **Rol**: el rol real sale del login. Un ADMIN ve un interruptor "Administrador / Residente" que solo es vista previa (oculta lo exclusivo de admin). El residente no ve el interruptor. **Vista celular: se omite** (la app ya es responsive).
3. **Estilos 1 a 1**: paleta, tipografía Manrope, radios, anillo de puntaje, tarjetas KPI, banner push, píldoras de nivel. Solo se desvía donde el prototipo incumpla contraste AA.

## Diferencias detectadas (prototipo → app actual)

| Pantalla | Prototipo | App hoy |
|---|---|---|
| Marco | Cabecera con título, "En vivo", interruptor de rol; banner push oscuro arriba; selector de 3 tarjetas (nombre, punto de color, "puntaje · nivel"); pestañas en píldora | Sidebar, cabecera con campana y "Cerrar sesión"; selector de 4 tarjetas ya hecho |
| Resumen | 2 columnas: izquierda anillo de puntaje + 4 KPI (Energía, Agua, CO₂ sótano, Inclinación con estado) y "Alertas en tiempo real" con botón "Atender ahora / Marcar atendida"; derecha edificio por pisos con detalle del piso | Tarjeta "Salud del edificio", 6 KPI de conteo, "Sensores por zona", "Alertas activas" sin botones, tarjetas de enlace |
| Gemelo 3D | Edificio por pisos + detalle | Edificio grande + lista de sensores (se conserva el IFC por torre) |
| Consumos | Una tarjeta: barras 7 días Energía/Agua, línea de promedio, frase de lectura | Página de consumos propia (gráficos ECharts) |
| Alertas | Lista + leyenda "Niveles de alerta" | Bandeja con filtros y panel de detalle |
| Mantenimiento | Historial con fecha, título y responsable; botones "Descargar reporte mensual" y "Nueva tarea" | Pestañas de estado, lista de tareas |

## Alcance

**Entra:** marco (cabecera, banner push, selector, pestañas, interruptor de vista), tokens y fuente, Resumen, KPI de energía/agua/CO₂/inclinación por torre, "Atender ahora / Marcar atendida", tarjeta de consumo 7 días, leyenda de niveles, historial de mantenimiento con acciones.

**Se conserva (no existen en el prototipo, pero la app los necesita):** Estructural, Calidad del aire, Sensores y Reportes pasan a un menú "Más" junto a las pestañas; filtros de la bandeja de alertas, panel de detalle, ECharts en consumos detallados y el visor IFC siguen accesibles dentro de sus pestañas.

**No entra:** vista celular; datos o reglas nuevas de backend salvo lo que indique la pregunta abierta.

## Pregunta abierta para el backend

En el prototipo el residente ve Resumen, Gemelo 3D, Consumos y Alertas; hoy Consumos, Gemelo 3D y Mantenimiento son solo ADMIN en rutas y en el API. Propuesta: abrir a RESIDENTE solo lectura de consumos y del edificio por pisos (sin sensores ni IFC), manteniendo Mantenimiento solo para ADMIN como en el prototipo.

## Enfoques considerados

- **A (elegido):** rehacer el marco y la pantalla de Resumen, adaptar el resto de pestañas por encima de las páginas existentes. Mantiene las rutas y los tests.
- B: reescribir todas las páginas como en el HTML. Más fiel píxel a píxel pero pierde filtros, accesibilidad y el visor IFC.
