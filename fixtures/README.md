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
| `salidas_etapa_b.xlsx` | 80 | Entrada y salida de la estación que el WIP marca como anterior |
| `tcqs.csv` | 3 | Yield por estación; no lo pedía el plan, pero sin él no hay FPY ni NDF que comparar |

## Casos límite

| Caso | Dónde | Hoy |
| --- | --- | --- |
| Fila idéntica repetida | WIP: 0001 a 0003 | Cuenta una vez; sale como repetida |
| Mismo serial y estación, con 3 min de diferencia | WIP: 0004 a 0006 | Gana la más reciente; hora parecida |
| Lo mismo, con 30 min | WIP: 0007 a 0009 | Gana la más reciente; hora que no coincide |
| La salida no coincide con el WIP: 3 min | Salidas: 0070 a 0072 | Hora parecida |
| La salida no coincide con el WIP: 30 min | Salidas: 0073 a 0075 | Hora que no coincide |
| Sale antes de entrar | Salidas: 0076 y 0077 | Sale antes de entrar |
| Modelo que no está en el WIP | Fallas: 0059 (`DEMO-Z`) | Otro modelo que en el WIP |
| Orden inválida | Fallas: 0060 (`???`) | Otra orden que en el WIP |
| NDF verdadero y falso | Fallas: 15 y 35 | No se lee (decisión 4 del plan) |
| Serial del WIP que falta en el secundario | Salidas: 0081 a 0200 (120) | «Del WIP que no trae»: 120 |
| Más segundos pases que fallas | TCQS: ICT, 5 fallas y 9 pases | Cuentan 10: tope por estación |
| `INPUT` distinto de pases más fallas | TCQS: tercera fila | Se aparta |

Los de seriales salen en **Validación → Historia por serial** (Fase 3, 2.71), una vez confirmadas las familias de fallas y salidas. `npm run test:db` revisa que salgan todos.

## Cifras esperadas

- **WIP:** 150 en proceso (75 en línea, 25 en reparación, 25 retenidas y 25 en bonepile), 25 terminadas y 25 en empaque.
- **HxH, turno 1:** avance 9, 9, 9, 8, 9, 9, 9, 8 y terminadas 1, 1, 1, 2, 1, 1, 1, 2.
- **Yield:** FPY 87.5 % y Final Yield 92.5 %.
- **Pareto por tipo de falla:** 22, 13, 8, 5, 2. La tercera barra cruza el 80 %.
