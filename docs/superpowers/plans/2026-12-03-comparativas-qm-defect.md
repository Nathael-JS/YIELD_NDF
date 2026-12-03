# Comparativas TCQS vs QM y Defect vs FirstFail · plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Comparativas con tres vistas (Periodos, TCQS vs QM, Defect vs FirstFail). QM va en Validación · Yield y Defect en NDF. Los filtros de WIP (Modelo → Orden → Estación) se usan en Yield, NDF y Comparativas.

**Architecture:**
- La lógica pura vive en `src/lib/analisis.ts` y tiene pruebas con `node --test`.
- Las vistas reusan `MultiSelect`, `QuitarFiltros`, `KpiTile`, `BarChart` (con varias series), `ParetoChart`, `Segmented` y `.yc-table`.
- Nada nuevo en la base.

**Tech Stack:** React 19, TypeScript, zustand, node:test.

**Spec:** `docs/superpowers/specs/2026-12-03-comparativas-qm-defect-design.md`

## Global Constraints
- Los archivos se leen en el equipo: nada de QM ni de Defect va al servidor.
- Las tablas muestran 200 filas como máximo, con el aviso «Se muestran 200 de N».
- Todo texto nuevo lleva su traducción en `src/lib/en.ts`, sin claves repetidas (`npx tsc -b` falla con TS1117 si se repite una).
- Al terminar, se actualizan CHANGELOG, MEJORAS y la versión (0.76.0) en `package.json` y en `package-lock.json` (2 lugares).
- Las pruebas usan solo datos inventados.

## Review Focus
- Filtro con una orden que no existe en el otro archivo: la vista dice «Ninguna diferencia con estos filtros» y no falla.
- TCQS y QM sin días en común: «Sin días en común entre los dos archivos» y los KPIs en 0.
- Defect con serial repetido en la misma estación: cuenta una vez en el cruce (prueba en la tarea 1).
- Cambiar de modelo reinicia Orden y Estación, igual que en WIP.
- Con QM o Defect cargado pero sin su pareja: aviso con enlace a Carga, sin gráfica vacía.

---

### Task 1: Filtro de Yield y diferencias para la gráfica

**Files:**
- Modify: `src/lib/analisis.ts`
- Test: `src/lib/analisis.test.ts`

**Interfaces:**
- Produces:
  - `export interface FiltroY { model: string[]; mo: string[]; group: string[] }`
  - `export const FILTROY0: FiltroY`
  - `export function filtrarY<T extends { model: string; mo: string; group: string }>(xs: T[], f: FiltroY): { lista: T[]; opciones: Record<keyof FiltroY, string[]>; activos: number }`
    - Funciona en cascada: las opciones de `mo` salen de las filas que pasan `model`, y las de `group` de las que pasan `model` y `mo`.
    - `activos` = cuántos campos tienen algo elegido.
  - `validarQm` ahora también devuelve `porEstacion: { group: string; qm: number; tcqs: number }[]`, con las entradas sumadas por estación y ordenado de mayor a menor diferencia absoluta.
  - `cruzarDfan` ahora no repite: un serial + estación cuenta una sola vez en cada lista.

- [ ] **Step 1: Pruebas que fallan**, en `analisis.test.ts`:
  - `filtrarY`: con 3 filas (M1/O1/FT, M1/O2/ICT, M2/O3/FT) y `{model:['M1'],mo:[],group:[]}`, da `lista.length === 2`, `opciones.mo` = `['O1','O2']`, `opciones.model` = `['M1','M2']` y `activos === 1`.
  - `validarQm(...).porEstacion[0].group === 'ICT'`, usando los datos de la prueba de QM que ya existe (ICT difiere en 1; FT no difiere).
  - `cruzarDfan` con dos filas S1/FT en el Defect da `conFalla.length === 1`.
- [ ] **Step 2:** `node --test src/lib/analisis.test.ts` → FAIL.
- [ ] **Step 3:** Implementarlo.
- [ ] **Step 4:** `npm test` → todo pasa.
- [ ] **Step 5:** Commit.

### Task 2: Componente `FiltrosY`

**Files:**
- Modify: `src/areas/wip/wipParts.tsx`: exporta `FiltrosY` junto a `Filtros`.

**Interfaces:**
- Consumes: `FiltroY`, `FILTROY0` y `filtrarY` (tarea 1).
- Produces: `export function FiltrosY({ f, set, opciones }: { f: FiltroY; set: (f: FiltroY) => void; opciones: Record<keyof FiltroY, string[]> })`.
  - Muestra tres `MultiSelect` con las etiquetas Modelo/Todos, Orden/Todas y Estación/Todas.
  - Al cambiar uno, los que siguen vuelven a `[]`, igual que `Filtros`.
  - Se pone dentro de `<section className="yc-card app-wip-filters" aria-label="Filtros">`, junto a `QuitarFiltros`.

- [ ] **Step 1:** Implementarlo copiando el patrón de `Filtros` (`wipParts.tsx:184`).
- [ ] **Step 2:** `npx tsc -b` → sin errores.
- [ ] **Step 3:** Commit.

### Task 3: Vistas nuevas en Comparativas

**Files:**
- Create: `src/areas/yield/CompararArchivos.tsx`, que exporta `TcqsVsQm()` y `DefectVsFirstFail()`.
- Modify: `src/areas/yield/Comparativas.tsx`: un `Segmented` «Vista» con Periodos / TCQS vs QM / Defect vs FirstFail. «Periodos» renderiza lo de hoy sin cambios.

**Interfaces:**
- Consumes: `readQm`, `validarQm`, `readDfan`, `cruzarDfan` y `filtrarY` (tarea 1), `readFails` (`src/lib/fails.ts`), `FiltrosY` (tarea 2) y `useData().all`.

Cada vista va en este orden, dentro de `section.yc-card.yc-pad.app-sec`:
1. Filtros.
2. KPIs: Comparados, Coinciden %, Solo en A, Solo en B.
3. `BarChart` con `categories` = estaciones (las 15 con más diferencia) y `series` = [{name: A}, {name: B}].
4. «Lo más notorio»: las 5 primeras líneas.
5. Tabla de diferencias.

En **TCQS vs QM**:
- La tabla lleva día · orden · estación · QM · TCQS.
- Lo más notorio: «Estación X: QM n vs TCQS m (±d)».
- El filtro se aplica a QM y TCQS antes de `validarQm`.

En **Defect vs FirstFail**:
- La tabla lleva serial · orden · estación · código · «Solo en Defect» o «Solo en FirstFail».
- Las barras cuentan seriales por estación.
- Lo más notorio: los 5 códigos con más seriales sin pareja.

Si falta un archivo: `<p className="app-empty">` con enlace a `/yield/carga`.

- [ ] **Step 1:** Implementar las vistas y el `Segmented`.
- [ ] **Step 2:** `npx tsc -b` y `npm run build` → sin errores.
- [ ] **Step 3:** Probar con Playwright, cargando un TCQS, QM, FirstFail y Defect inventados en `/yield/carga`:
  - cada vista muestra los KPIs, la gráfica con 2 series y la tabla;
  - un filtro de orden reduce las filas;
  - no hay `pageerror`.
- [ ] **Step 4:** Commit.

### Task 4: Cada archivo en su sección y filtros en Yield y NDF

**Files:**
- Modify: `src/pages/Validacion.tsx`: tarjeta «QM» con filas leídas, inválidas y columnas faltantes, después de las comprobaciones del TCQS. Solo aparece si hay QM.
- Modify: `src/areas/yield/Ndf.tsx`: sección «DATA ANALYSIS · Pareto de 2do nivel», movida tal cual desde `Analisis.tsx`. Solo aparece si hay Defect. El `Select` de Modelo cambia por `FiltrosY`, y con él se filtran `recs` y las fallas. Estación y tester se quedan como están.
- Modify: `src/areas/yield/Yield.tsx`: el `Select` de Modelo cambia por `FiltrosY`. `useUnidades` recibe el modelo solo si hay uno elegido.
- Delete: `src/areas/yield/Analisis.tsx`, su ruta en `src/main.tsx` y su entrada en `src/areas.ts`.
- Modify: `src/pages/Carga.tsx`: «Validar datos» vuelve siempre a `/${area.id}/validacion`.
- Modify: `src/lib/en.ts`, `CHANGELOG.md`, `MEJORAS.md` y la versión.

- [ ] **Step 1:** Implementarlo.
- [ ] **Step 2:** `npx tsc -b`, `npm test` y `npm run build` → pasan.
- [ ] **Step 3:** Probar con Playwright:
  - `/yield/analisis` ya no está en el riel;
  - NDF muestra el Pareto de Defect;
  - Validación muestra la tarjeta QM;
  - en Yield, elegir 2 modelos cambia los KPIs.
- [ ] **Step 4:** Commit, push y PR.
