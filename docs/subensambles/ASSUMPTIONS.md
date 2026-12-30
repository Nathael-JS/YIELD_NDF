# Subensambles por empacar: supuestos

| # | Supuesto | Por qué |
| --- | --- | --- |
| 1 | Tener SHIP_NO significa «empacada» | Son las mismas series del archivo de piezas ya enviadas |
| 2 | ERROR_FLAG distinto de 0 es «Con falla», sin decir la causa | El reporte no la trae |
| 3 | El avance se mide contra el total, no contra las piezas sin falla | Las que tienen falla también se tienen que empacar |
| 4 | STOCKIN_RE cuenta como stock | Aprobado por el usuario; no se pudo confirmar con los datos |
| 5 | Un par puede juntar piezas de dos órdenes cualquiera | Así pasa en parte de los pares ya empacados |
| 6 | «Mucho tiempo» son más de 100 h | Es el límite de toda la app (`urgente`) |
| 7 | HOUR son horas desde la llegada hasta la exportación | Al recalcularlo coincide |
| 8 | Dos modelos van juntos si comparten al menos 1 de cada 10 ensambles del que tiene menos | Un vínculo mal capturado no debe unirlos |
| 9 | Una orden que no viene en el WIP y tiene piezas usadas ya terminó | Todas sus piezas registradas tienen ensamble; se muestra con su última fecha |

## Lo que el archivo no puede decir

- Cuándo se empacó una pieza: IN_STATION_TIME es su llegada a la última estación.
- La tendencia: es una foto. El historial por día sigue saliendo del WIP y los vínculos.
- Qué falló ni quién lo repara.
