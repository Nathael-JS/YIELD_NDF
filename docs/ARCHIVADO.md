# Archivar la historia por serial

La historia por serial (`eventos_serial`, 2.71) crece con cada carga. Este comando pasa lo que ya no se mueve a `eventos_serial_historico`. Nada se borra: solo cambia de tabla.

## Cómo se usa

En el servidor, en la carpeta de la app. Hazlo fuera de turno: las cargas esperan mientras corre.

1. **Simulacro.** Con los días sin movimiento, de 30 a 3650. No mueve nada:

   ```bash
   npm run archivar -- 180
   ```

2. **Respaldo de la base** con `pg_dump`. El respaldo general de la app no incluye estas tablas.

3. **Aplicar** ese simulacro. Vale 24 horas y una sola vez:

   ```bash
   npm run archivar -- aplicar
   ```

Si algo cambió desde el simulacro o los conteos no cuadran, no se mueve nada y lo dice. Cada corrida queda en `archivado_corridas`.

El espacio liberado se reutiliza solo. Para devolverlo al disco, usa **Compactar la base** en Base de datos.

## Qué se archiva y qué no

| Datos | Qué pasa | Retención |
| --- | --- | --- |
| Seriales sin eventos en los días elegidos | Pasan completos al histórico | Recomiendo 180 días en la tabla activa |
| Seriales viejos que siguen en el WIP de su cuenta (cortes de los 7 días anteriores al último) | Se quedan: llevan mucho tiempo parados, pero están en proceso | Hasta que salgan del WIP |
| Histórico | No caduca ni se borra solo | Sin límite; tú decides |
| Fallas del QC (`reparaciones`) | No se archivan: su tabla ya las conserva | La de siempre |
| Movimientos HxH (`wip_hxh`) | El vaciado y la retención los siguen **borrando**, como antes. Desde 2.71 cada llegada queda también en la historia; las de antes no | La de siempre |

- **Validación → Historia por serial** solo compara la tabla activa. Un serial archivado sale de ese reporte.
- Si vuelves a cargar un archivo viejo, sus seriales regresan a la tabla activa y se archivan otra vez sin duplicarse.
- Si cargas corregido un archivo de una familia nueva, reemplaza también lo que ya estaba archivado de sus seriales.
- El vaciado y «Borrar todos los datos» no tocan ninguna de las dos tablas. Borrar una familia nueva sí borra sus datos en las dos.
- En un servidor de pruebas (`APP_ENV=sandbox`) solo se simula.

## Para el ML

El histórico tiene las mismas columnas que la tabla activa, más la fecha en que se archivó. Se leen juntas así:

```sql
select serial, etapa, tipo, hora, fuente from eventos_serial
union
select serial, etapa, tipo, hora, fuente from eventos_serial_historico;
```

Hoy el clasificador de archivos aprende de `ml_ejemplos`, no de esta historia.
