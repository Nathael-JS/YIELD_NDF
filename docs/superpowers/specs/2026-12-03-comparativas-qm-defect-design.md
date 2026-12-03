# Comparativas: TCQS vs QM y Defect vs FirstFail (diseño corto)

## Para qué
Comparar dos fuentes del mismo dato y ver de un vistazo dónde no cuadran: el TCQS contra el QM (yield) y el Defect (DATA ANALYSIS) contra el FirstFail (NDF). Cada archivo vive en su sección: QM con Yield y Defect con NDF. La comparación se hace en Comparativas.

## Qué se construye (opción A, elegida)
1. **Comparativas** con tres vistas en un `Segmented` arriba: **Periodos** (la vista de hoy, sin cambios), **TCQS vs QM** y **Defect vs FirstFail**. Las vistas van separadas, una a la vez, con el mismo orden:
   - filtros de WIP: `MultiSelect` en cascada Modelo → Orden → Estación y «Quitar filtros (n)»;
   - KPIs: comparados, coinciden (%), solo en A, solo en B;
   - gráfica: barras A y B por estación, una al lado de la otra (la diferencia se ve en el hueco);
   - **lo más notorio**: las 5 diferencias más grandes, en una línea cada una;
   - tabla de diferencias (200 como máximo, con el aviso «se muestran 200 de N»):
     - TCQS vs QM: día · orden · estación · entradas/1er pase/1ra falla/2do pase de cada archivo. **Sin serial**, porque ninguno de los dos lo trae;
     - Defect vs FirstFail: serial · orden · estación · código · en cuál de los dos está.
   - Si falta un archivo: aviso con enlace a Carga, igual que el resto de la app.
2. **QM en Yield:** su validación (filas leídas, inválidas, columnas faltantes) va en Validación · Yield, junto al TCQS.
3. **Defect en NDF:** el Pareto de 2do nivel (código → location o descripción) va como sección de la página NDF.
4. **Se quita** la página «Análisis QM · DfAn» y su entrada del riel. «Validar datos» con solo QM o Defect vuelve a llevar a Validación.
5. **Filtros de WIP en Yield:** el mismo trío Modelo → Orden → Estación en Yield por estación y en NDF, en lugar del `Select` de Modelo. El periodo se queda como está.

## No se hace
- Nada nuevo en la base: los archivos se siguen leyendo en el equipo.
- Etapa y Board en Yield: salen de la estructura de flujo de WIP y no aplican aquí.
- Ni animaciones nuevas ni maquetas en Figma: se usan las piezas del DS (`KpiTile`, `ParetoChart`, `.yc-table`, `Segmented`, `MultiSelect`).

## Enfoques considerados
- **A (elegido):** todo en Comparativas, con tres vistas. Mantiene el riel igual y deja en un solo lugar todo lo que compara.
- **B:** dos páginas nuevas en el riel. Separa más, pero el riel crece y Comparativas queda partida en tres lugares.

## Lo que decide quien lo construye
- La gráfica de barras agrupadas: reusar `BarChart` del DS si acepta dos series; si no, dos `ParetoChart` lado a lado.
- El criterio de «más notorio»: la mayor diferencia absoluta de entradas (TCQS vs QM) y el código con más seriales sin pareja (Defect vs FirstFail).
- `cruzarDfan`, `validarQm` y `pareto` (`src/lib/analisis.ts`) se reusan tal cual. Solo se agrega el filtro.
