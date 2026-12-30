# Carga inteligente · plan (retomado el 2 dic: panel «ML (experimental)»)

> **Avance (2.84.0):** asistente de WIP. Es un chat de **reglas**, no de IA generativa: el servidor busca el tema en la pregunta (`server/chat.js`) y contesta con los números del resumen y su fuente. No aprende ni manda datos fuera; lo que no entiende, lo dice.
>
> **Avance (2.77.0):** la carga ya no pregunta. `completar` acepta una columna con otro nombre solo si hay una candidata, la app no la usa para otra cosa y, si es fecha, trae fechas; vale para esa carga y no se guarda. Con una versión en uso, cada 5 ejemplos nuevos se reentrena solo, con la misma regla: no entra si alguna familia se reconoce menos. Confirmar columnas y ver conexiones quedan para administradores, en Validación del WIP.
>
> **Avance (2.75.0):** versiones con «Reentrenar» en Base de datos. Cada ejemplo se prueba sin contarlo (dejar uno fuera), en la versión nueva y en la que está en uso; la nueva entra solo si ninguna familia se reconoce menos que antes. El total no basta: varios ejemplos mal confirmados se dan la razón entre sí. Mide lo aprendido, no las reglas por columnas. Se reentrena a mano, no cada semana. Un ejemplo borrado se olvida en todas las versiones.
>
> **Avance (2.40.0):** el ML trabaja como asistente dentro de Cargar archivos (`revisar`) para todas las cuentas y aprende de cada carga correcta; la página `/ml` queda para administradores.
>
> **Avance (0.71.0):** ML0–ML4 hechos (sin Pallets): `src/lib/ml.ts`, panel `/ml`, `ml_ejemplos`, acceso por cuenta. Lo aprendido cuenta así: el mayor entre reglas y Bayes × cobertura (la parte del archivo que ya vieron los ejemplos). **0.78.0:** conoce «WIP por orden (MES)» (el resumen por MO del .xls); solo lo reconoce, todavía no se carga en ninguna sección. **0.77.0:** lee el .xls del MES (tabla HTML); el BOM ya no se confunde con reportes que traen órdenes. **0.75.0:** lee .csv (una sola hoja) y conoce QM y DATA ANALYSIS. **0.72.0:** ML5 hecho: «Calidad del ML» en Base de datos (aciertos dejando uno fuera, solo con lo aprendido; matriz de confusión; dudosos y borrar). Fuera por decisión: Pallets.

**Objetivo:** subir **cualquier Excel o CSV** en un solo lugar y que la app diga **qué es** («esto es un WIP», «esto es un SFC de embarque») y **a dónde va**, sin que el usuario tenga que saber qué casilla usar.

## 1. Qué es el machine learning (ML), en corto

- **Programar normal:** una persona escribe las reglas. Por ejemplo: «si tiene la columna `WIP_GROUP`, es un WIP».
- **Machine learning:** la computadora **aprende las reglas a partir de ejemplos**. Le damos muchos archivos ya etiquetados («este es WIP», «este es TCQS») y encuentra por su cuenta qué los distingue.
- **Las tres piezas:**
  1. **Características (features):** lo que el modelo mira de cada archivo. Aquí: los nombres de las columnas y la **forma** de los valores. Por ejemplo, `MT262770000T` → `AA999999999A`, `PALFX98195` → `AAAAA99999` y `2026-11-23 10:15` → fecha.
  2. **Entrenamiento:** con los ejemplos, el modelo calcula cuánto «pesa» cada característica para cada tipo. Por ejemplo, `IMEI` casi siempre aparece en archivos SFC y casi nunca en un TCQS.
  3. **Predicción:** llega un archivo nuevo, se sacan sus características y el modelo da un **puntaje por tipo**. Por ejemplo, «WIP 94 %, FirstFail 4 %…».
- **Esto se llama clasificación supervisada:** «supervisada» porque aprende de ejemplos con su respuesta correcta, y «clasificación» porque la salida es una categoría.
- **El modelo que proponemos es Naive Bayes:**
  - Cuenta qué tan seguido aparece cada palabra de los encabezados en cada tipo de archivo, y multiplica esas probabilidades.
  - Es el mismo principio de los filtros de spam de correo: «oferta», «gratis» y «gana» → probable spam.
  - Es pequeño (unas 40 líneas), corre en el navegador, se entiende y **aprende con pocos ejemplos**.
- **Qué NO es:**
  - No es un chat ni una IA generativa.
  - No manda datos a ningún servicio externo.
  - No «entiende» el archivo: reconoce patrones que ya vio.
  - **Se puede equivocar**, así que el usuario siempre confirma antes de cargar.

## 2. Por qué empezar con reglas y luego aprender

Cada tipo de archivo de la app ya tiene una **firma** clara (las columnas obligatorias):

| Tipo | Va a | Firma (ya existe en el código) |
| --- | --- | --- |
| TCQS | Yield → Carga | `REQUIRED` (`WORK_DATE`, `STATION_NAME`, `FIRST_PASS_QTY`…) |
| Primeras fallas | Yield → Carga | `FAIL_REQUIRED` (`ERROR_CODE`, `ERROR_DESC`…) |
| WIP del MES | WIP → Carga | `WIP_REQUIRED` (`WIP_GROUP`, `SECTION_NAME`, `IN_STATION_TIME`…) |
| SFC de embarque | Pallets → Nuevo Pallet | `SFC_REQUIRED` (`DN`, `SERIAL_NUMBER1`, `MCARTON_NO`, `IMEI`) |
| Estructura de flujo (yield de producción) | Base de datos → Flujo WIP | `readFlujo` (Proces Stage, Board Name, Model, Station) |
| Modelos de Juliet (BOM) | Base de datos → Modelos | `modelsFrom` |
| QM (0.75) | Yield → Carga | `QM_REQUIRED` (`LINE_NAME`, `TARGET_QTY`, `INPUT_QTY`…) |
| DATA ANALYSIS (0.75) | Yield → Carga | `DFAN_REQUIRED` (`SERIAL_NUMBER`, `TEST_CODE`, `LOCATION`…) |
| WIP por orden (MES) (0.78) | Solo se reconoce | `MO`, `MODEL`, `SAP_MODEL_NAME`, `PLAN_CODE`, `MO QTY`, `ON_LINE` |
| Tabla de piso | Pallets → Tabla de Pallets | Physical, palet, # carton |

Con una **regla de puntaje** (qué porcentaje de la firma trae el archivo) se reconocen casi todos los archivos de hoy, **sin ML**. El ML entra para lo que las reglas no alcanzan:
- un **reporte con columnas renombradas** o en otro idioma;
- un **tipo nuevo** que todavía no tiene firma;
- archivos donde el encabezado no está en el primer renglón o la hoja útil no es la primera.

## 3. Cómo funciona de punta a punta

```
Archivo (.xlsx / .csv)
  └─ 1. Leer: todas las hojas; en cada una, buscar el renglón de encabezado (los primeros 15)
      └─ 2. Características: palabras de los encabezados + forma de 20 valores por columna (sin guardar los valores)
          └─ 3. Clasificar:
                a) Reglas: % de la firma de cada tipo   →  si ≥ 90 %, listo
                b) Naive Bayes con los ejemplos aprendidos →  puntaje por tipo
          └─ 4. Mostrar: «Parece un WIP del MES (94 %) · hoja "data" · 2,400 filas»  [Cargar en WIP]  [Es otro ▾]
              └─ 5. El usuario confirma o corrige
                  └─ 6. Aprender: se guarda el ejemplo (tipo + características, SIN datos) en la base
                      └─ 7. Cargar: el archivo va a su lector de siempre (readWip, readSfc, readFlujo…)
```

- **Privacidad:** a la base solo van las palabras de los encabezados y las formas (`AA999999999A`), **nunca los valores**, ni seriales, ni precios.
- **Ventaja de este diseño:** cada corrección del usuario hace que el modelo acierte más la siguiente vez, y lo aprendido sirve en todos los equipos.

## 4. Fases

| Fase | Qué | Archivos |
| --- | --- | --- |
| **ML0** | **Lector general:** todas las hojas del xlsx y el renglón de encabezado aunque no sea el primero (hoy solo se lee la primera hoja y el primer renglón) | `src/lib/files.ts` |
| **ML1** | **Detector por reglas:** `detectar(archivo)` → tipos con su puntaje, usando las firmas que ya existen; con prueba | `src/lib/detectar.ts` |
| **ML2** | **Carga inteligente:** una zona de carga única (en Áreas o en Carga de cada área) que muestra «Parece…», el botón «Cargar en…» y «Es otro»; el archivo va al lector de su tipo | `src/pages/Carga.tsx`, `Areas.tsx` |
| **ML3** | **Aprender:** tabla `ml_ejemplos` (tipo, palabras, formas, quién y cuándo) y `GET/POST /api/ml/ejemplos`; se guarda cada confirmación o corrección | `server/` |
| **ML4** | **Naive Bayes** en el navegador, entrenado con los ejemplos; se combina con las reglas. Con prueba: ejemplos inventados, archivo renombrado y tipo nuevo | `src/lib/detectar.ts` |
| **ML5** | **Calidad:** página en Base de datos con cuántos ejemplos hay por tipo, aciertos y errores (matriz de confusión) y botón para borrar un ejemplo malo | `src/pages/Base.tsx` |

**Sin dependencias nuevas:** Naive Bayes son unas 40 líneas. Si después hiciera falta algo más fuerte (por ejemplo, entender el contenido de las celdas), se evalúa en ese momento.

## 5. Riesgos

- **Confundir dos reportes parecidos.** El WIP y FirstFail comparten `SERIAL_NUMBER`, `MODEL_NAME` y `MO_NUMBER`. Lo resuelven las columnas que los distinguen (`WIP_GROUP` contra `ERROR_CODE`), y **siempre se confirma** antes de cargar.
- **Pocos ejemplos al inicio:** las reglas cubren lo de hoy y el ML mejora con el uso.
- **Ejemplos malos** (alguien confirma mal): ML5 permite verlos y borrarlos.
- **Archivos muy grandes:** para detectar solo se leen los primeros renglones de cada hoja.

## 6. Decisiones (2 dic, con el usuario)

1. **Panel nuevo en el menú: «ML (experimental)»** (`/ml`). Se sube un Excel y muestra la **vista previa** de lo que leyó (hojas, renglón de encabezado, columnas con su forma, primeras filas), **qué parece** y **dónde encaja** en la app.
2. **Quién enseña:** cualquier usuario con acceso confirma o corrige (eso queda como ejemplo); el **administrador** borra los ejemplos malos y **da o quita el acceso** a la herramienta (en Cuentas).
3. **Aviso de entrada:** una ventana emergente al abrir el panel: versión en prueba, que necesita usarse para mejorar, y que **solo acepta Excel (.xlsx)**.
4. **Lo que no se parece a nada** se marca **«desconocido»** y no se carga.

## 7. Cómo aprende (en palabras)

1. **Qué mira de cada archivo (características):**
   - las palabras de los encabezados, normalizadas (`IN_STATION_TIME` → `in`, `station`, `time`);
   - la **forma** de los valores de cada columna (`MT262770000T` → `A9A`, fechas, números);
   - el número de columnas y las hojas.

   No se guardan valores.
2. **Reglas primero:** cada tipo conocido tiene su firma (columnas obligatorias). Si un archivo trae ≥ 90 % de una firma, ya se sabe qué es.
3. **Naive Bayes para lo demás:**
   - Por cada tipo cuenta, en los ejemplos guardados, qué tan seguido sale cada palabra y cada forma.
   - Con un archivo nuevo multiplica esas frecuencias (con suavizado para palabras nunca vistas) y da un % por tipo.
   - Ejemplo: `error`, `code` y `desc` salen en 9 de 10 ejemplos de primeras fallas y en 0 de 20 de WIP → «Primeras fallas 96 %».
   - Si ningún tipo pasa del 50 %, el resultado es **«desconocido»**.
4. **Dónde encaja (con los datos del sistema):** además del tipo, se cruza el contenido con lo que ya está en la base y se muestra como evidencia. Por ejemplo:
   - «412 seriales están en tu último WIP»;
   - «3 modelos son de Juliet»;
   - «18 estaciones existen en la estructura de flujo»;
   - «el DN ya está en Pallets».

   Con eso dice a qué página va (Carga de Yield, WIP, Nuevo Pallet, Base de datos…) y qué vista lo muestra.
5. **El ciclo de aprendizaje:**
   - El usuario confirma («Sí, es un WIP») o corrige («Es otro: FirstFail»).
   - Se guarda el ejemplo (tipo y características, sin datos) en `ml_ejemplos`.
   - La siguiente predicción ya lo cuenta. Entrenar es solo volver a contar, y tarda milisegundos en el navegador.
   - Si el administrador borra un ejemplo malo, se olvida al instante.
6. **Cómo se mide:** en Base de datos (ML5) se ven:
   - los ejemplos por tipo;
   - los aciertos, probando cada ejemplo contra los demás;
   - la matriz de confusión (qué tipo se confunde con cuál).

## 8. Fases ajustadas

| Fase | Qué |
| --- | --- |
| ML0 | Lector general: todas las hojas y el renglón de encabezado (solo .xlsx) |
| ML1 | Detector por reglas con prueba |
| ML2 | Panel «ML (experimental)»: aviso emergente, vista previa, «Parece…», evidencia cruzada con la base y «Cargar en…» |
| ML3 | `ml_ejemplos` y `/api/ml/ejemplos`; acceso por cuenta (`usuarios.ml`) que da el administrador en Cuentas |
| ML4 | Naive Bayes combinado con las reglas, con prueba |
| ML5 | Calidad en Base de datos: ejemplos, aciertos, matriz de confusión y borrar ejemplos malos |
