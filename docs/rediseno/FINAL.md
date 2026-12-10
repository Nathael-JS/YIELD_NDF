# Diseño final (unslop · dirección A «Tablero andon»)

La última pasada de diseño del frontend. El backend y los endpoints no cambian, salvo el chat (fase 7), que necesita una tabla y un endpoint nuevos.

## Dirección

- **Producto:** control de yield, NDF y WIP de una línea SMT y ensamble, para supervisores e ingenieros en escritorio y en las TVs del piso.
- **Carácter:** exacto, sobrio, legible de lejos.
- **Mundo:** la línea en turno: tableros andon, etiquetas con serial y el semáforo de cada estación.
- **Momentos:** el flujo por estación con la escala semáforo, y la cifra grande del turno (FPY o piezas) en el login y en la TV.
- **Firma:** el semáforo de antigüedad (menos de 2 h, de 2 a 20 h, de 20 a 100 h y más de 100 h rayado) es el único color fuerte; los seriales y las cifras van en mono.

Las superficies son grafito. El teal solo va en la acción principal, la selección y la línea que importa en una gráfica.

## Auditoría (antes)

- Fondo con dos manchas de color (teal y naranja) y una rejilla en todas las páginas.
- Login con logo en degradado, aro de la meta con brillo, barras de varios colores en una sola serie y una tarjeta de relleno casi vacía.
- Menú lateral con el activo en teal y borde de color; la campana con brillo que late.
- Encabezados de 700, etiquetas en mayúsculas espaciadas (grupos de etapa) y 7 KPIs iguales en fila.
- Tablas con filas de 52 px; acciones como enlaces de color sueltos («Cerrar»).
- Comentarios con un selector a todo lo ancho y el texto de ejemplo «Escribe aquí…».

## Fases

| Fase | Campo | Qué cambia | Estado |
| --- | --- | --- | --- |
| 1 | Botones y menús (base) | Fondo sólido sin rejilla ni manchas; activo del menú como paso de superficie; foco sin halo; logo plano; sin brillos que laten | 0.116.0 |
| 2 | Login | Opción B con vidrio simple: formulario + vista de ejemplo de la ruta en vidrio; se quitan los mosaicos de relleno | 0.117.0 |
| 3 | Tablas y listas | Filas de 40 px, grupos en minúscula, cifras en mono a la derecha, selección con raya teal, menos KPIs | 0.118.0 |
| 4 | Gráficos | Opción B semáforo: el color es el estado; Pareto del WIP partido por antigüedad, cifra arriba de la barra, sin zona teal | 0.119.0 |
| 5 | Pantallas para piso | Opción A hora grande: la hora en curso en grande con su ritmo, 4 contadores, barras en semáforo y sin teal | 0.120.0 |
| 6 | Cuentas y base de datos | Formularios en una línea, acciones como botones discretos, tablas densas | pendiente |
| 7 | Chat en tiempo real | Panel «Línea» (chat y avisos); tabla y `/api/chat` nuevos, la app pregunta cada 5 s | pendiente |
| 8 | Comentarios y buzón | Comentarios como lista con estado; la campana abre el buzón con avisos y respuestas | pendiente |

Ejemplos de la dirección: `dir-A.png`, `dir-B.png` y `dir-C.png` (se escogió A).
