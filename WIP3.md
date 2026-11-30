# Fase 3 · usuarios, avisos, comentarios y pantalla completa (plan, 30 nov)

Sigue a [WIP2.md](WIP2.md) y [HxH.md](HxH.md). Todo va a **un solo PR**.

> **Avance:** U1–U8 terminados (0.61.0). `/code-review`: 5 hallazgos, los 5 corregidos.

## Decisiones (con el usuario)

- **Ícono del Dashboard:** medidor (arco con aguja).
- **Separación por usuario:** WIP y Yield. Cada quien ve lo que cargó y lo que un administrador le compartió; el administrador ve todo. Pallets, la estructura de flujo y las rutas siguen siendo comunes.
- **Vaciado completo:** conserva el último corte WIP de cada usuario y el resumen de Yield; borra los cortes viejos y su HxH, los respaldos vencidos y los adjuntos de comentarios de más de 90 días. Antes se avisa a todos con la campana.
- **Recordatorio de carga:** cada 60 min dentro del turno (07:00–22:30), si el último WIP del usuario es más viejo; el administrador cambia los minutos o lo apaga.

## Fases

| Fase | Qué | Cómo se verifica |
|---|---|---|
| U1 | **Dueño de cada carga** (`dueno` = usuario de la cuenta) en `wip_cortes`, `wip_hxh`, `yield_cargas` y `yield_resumen`, con migración de lo que ya existe (por el nombre de quien lo cargó; si no se encuentra, queda sin dueño y lo ven todos). Tabla `accesos` (pedir y dar acceso compartido). | Pruebas del filtro; dos cuentas en local |
| U2 | **Filtros de varios valores con búsqueda** en todo WIP (etapa, board, modelo, orden, estación). | Prueba de `filtrar`; Playwright |
| U3 | **Pantalla completa** (API del navegador) en la tabla de HxH, Gráficos y «Por etapa y board» del Dashboard. **Ícono** del Dashboard. | Playwright |
| U4 | **Recordatorio de carga** (aviso temporal) con tabla `ajustes`; el administrador ve la cuenta regresiva y lo configura en Base de datos. Sin librería: `setInterval` basta (React no trae temporizadores; `react-timer-hook` existe, pero no hace falta). | Playwright con reloj simulado |
| U5 | **Avisos** (tabla `avisos`): el administrador programa un vaciado, la campana brilla y pide respaldos; **vaciar notificaciones**; **vaciado completo**. | Prueba del vaciado en local |
| U6 | **Comentarios** en el menú superior: feedback, recomendaciones y fallos con imágenes y Excel (tablas `comentarios` y `comentario_archivos`). | Playwright: enviar con imagen y Excel, descargar |
| U7 | **Animaciones** de HxH y Gráficos: números que cuentan, filas que entran escalonadas, rebanada que sale al pasar. | Playwright, «reducir movimiento» |
| U8 | **Optimización** y `/code-review`; documentos y PR. | Build, pruebas, tamaños |

## Animaciones: opciones

- **Hecho en U7 (ligero, sin dependencias):** conteo animado de los números, entrada escalonada de filas, celdas que destellan al cambiar de ventana, rebanada del pastel que se separa al pasar.
- **Posible después (3D):** barras 3D de piezas por estación con three.js (ya instalado para el login), cargado solo al abrir esa vista. Pesa ~150 kB más y se lee peor que las barras planas; conviene solo para una pantalla de piso.
