# Subensambles por empacar: pruebas

El Excel no trae fórmulas, así que no hay un resultado de Excel que copiar. Cada KPI se comparó con un conteo hecho aparte.

| Qué | Cómo | Dónde |
| --- | --- | --- |
| Cada pieza en un solo estado y todas suman el total | Archivo DEMO de 9 piezas con todos los casos | `src/lib/empaque.test.ts` |
| Gráficas, tabla y titular cuentan lo mismo | 8 combinaciones de filtros | `src/lib/empaque.test.ts` |
| Lo que no cuadra se avisa | Dos SHIP_NO, falla empacada, fila sin fecha, columna que falta | `src/lib/empaque.test.ts` |
| El asistente reconoce el archivo | Contra todos los demás reportes | `src/lib/ml.test.ts` |
| Archivo real contra otro conteo | Las fórmulas en LibreOffice y un conteo en Python, por KPI, por orden y por estación. Iguales | A mano, 2026-12-28; sin guardar datos |
| Página real | Subir el archivo, filtrar con ratón y teclado, recargar, abrir series, inglés | Navegador con datos DEMO |
| Accesibilidad | axe, WCAG 2.2 AA, a 360, 390, 768 y 1440 px, claro y oscuro | Navegador con datos DEMO |
| Qué cambió: la cuenta cierra, en total y por estación | Todos los casos con datos DEMO | `src/lib/empaque.test.ts` |
| Qué cambió contra otro conteo | Tres archivos DEMO y un conteo en Python. Iguales | A mano, 2026-12-28 |
| Vínculos sumados, modelos que van juntos, órdenes y filtros conectados | Datos inventados | `src/lib/grafo.test.ts` |
| Guardado | PostgreSQL local: salir y entrar, otro equipo y otra cuenta (no lo ve) | A mano, 2026-12-28 |
| HTML igual a la app | Mismas cifras, antes y después de cargar otro archivo, y en la copia guardada | A mano, 2026-12-28 |

```bash
npm test
```
