# Datos de prueba

Todo es inventado: ningún serial, modelo, orden ni cifra es real. Sirven para comprobar que el navegador y el servidor dan lo mismo ([plan](../docs/PLAN_IMPLEMENTACION.md), Fase 0.5).

Los `.xlsx` los hace un script y siempre salen iguales. No los edites a mano:

```bash
node scripts/datos-prueba.mjs
```

Los revisa `src/lib/contratos.test.ts`, que corre con `npm test`.

| Archivo | Filas | Qué es |
| --- | --- | --- |
| `wip_madre.xlsx` | 209 (200 seriales) | WIP con las columnas del MES. Corte: 2026-12-01 14:58 |
| `fallas_etapa_a.xlsx` | 50 | Una falla por serial, con `tipo_falla`, `causa` y `ndf` |
| `salidas_etapa_b.xlsx` | 80 | Entrada y salida de la etapa B |
| `tcqs.csv` | 3 | Yield por estación; no lo pedía el plan, pero sin él no hay FPY ni NDF que comparar |

## Casos límite

| Caso | Dónde | Hoy |
| --- | --- | --- |
| Fila idéntica repetida | WIP: 0001 a 0003 | Cuenta una vez |
| Mismo serial y estación, con 3 min de diferencia | WIP: 0004 a 0006 | Gana la más reciente, sin aviso |
| Lo mismo, con 30 min | WIP: 0007 a 0009 | Gana la más reciente, sin aviso |
| La salida no coincide con el WIP: 3 min | Salidas: 0070 a 0072 | No se cruza |
| La salida no coincide con el WIP: 30 min | Salidas: 0073 a 0075 | No se cruza |
| Sale antes de entrar | Salidas: 0076 y 0077 | No se cruza |
| Modelo que no está en el WIP | Fallas: 0059 (`DEMO-Z`) | No se cruza |
| Orden inválida | Fallas: 0060 (`???`) | No se cruza |
| NDF verdadero y falso | Fallas: 15 y 35 | No se lee |
| Serial del WIP que falta en el secundario | Salidas: 0081 a 0200 (120) | No se cruza |
| Más segundos pases que fallas | TCQS: ICT, 5 fallas y 9 pases | El total cuenta 14; por estación, 10 (D1) |
| `INPUT` distinto de pases más fallas | TCQS: tercera fila | Se aparta |

«No se cruza»: la app todavía no reconoce las familias de fallas y salidas. Llegan en las fases 1 y 3.

## Cifras esperadas

- **WIP:** 150 en proceso (75 en línea, 25 en reparación, 25 retenidas y 25 en bonepile), 25 terminadas y 25 en empaque.
- **HxH, turno 1:** avance 9, 9, 9, 8, 9, 9, 9, 8 y terminadas 1, 1, 1, 2, 1, 1, 1, 2.
- **Yield:** FPY 87.5 % y Final Yield 94.5 %. Con el tope por estación (Fase 0.6), 92.5 %.
- **Pareto por tipo de falla:** 22, 13, 8, 5, 2. La tercera barra cruza el 80 %.
