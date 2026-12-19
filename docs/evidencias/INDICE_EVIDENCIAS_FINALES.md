# Evidencias complementarias del miniproducto Minimarket

Estas capturas amplían las **diez** que ya estaban en `docs/evidencias/capturas/`.
Los códigos EV-01 a EV-22 de **este directorio GitHub** son identificadores de archivos, **no** equivalen necesariamente a los códigos EV del informe académico. Las figuras 14–30 del informe emplean otra numeración.

## Capturas disponibles

| Archivo | Origen y alcance |
|---|---|
| EV-01 a EV-10 | Evidencias originales del repositorio; conservar las actuales, excepto EV-03 que se actualiza. |
| EV-03-Catalogo-Escritorio.png | **Actual:** catálogo con imágenes visibles (captura del 12/12/2026). |
| EV-11-Activacion-Persistencia-Memoria.png | Figura 22 del informe: activación de PERSISTENCE=memory. |
| EV-12-Catalogo-Memoria-Vacio.png | Figura 23: listado inicialmente vacío en memoria. |
| EV-13-Registro-En-Memoria.png | Figura 24: formulario de registro con adaptador memoria. |
| EV-14-Producto-Creado-Memoria.png | Figura 25: alta temporal en memoria. |
| EV-15-Retorno-PostgreSQL.png | Figura 26: retorno a los registros de PostgreSQL. |
| EV-16-Listado-Productos-Inactivos.png | Figura 20: filtro de productos inactivos. |
| EV-17-PR3-Autenticacion-Fusionado.png | Figura 27: PR #3 de autenticación fusionado en GitHub. |
| EV-18-Actualizacion-Producto-Historica.png | Figura 18: actualización en versión anterior de interfaz; evidencia histórica. |

## Capturas nuevas por completar antes de publicar

- `EV-19-Registro-Vista-Previa-Imagen.png`: ruta `/productos/nuevo`, enlace cargado y vista previa visible. No mostrar datos secretos.
- `EV-20-Edicion-Ruta-Actual.png`: `/productos/editar/:id`, campos del producto visibles.
- `EV-21-Catalogo-Movil-Actual.png`: vista iPhone SE 375 px, botones dentro de las tarjetas y fotografías cuando existan.
- `EV-22-Vitest-16-Pruebas.png`: salida **actual** de `docker compose exec -T backend npm test` mostrando resultado real.

Las capturas complementarias EV-11 a EV-18 se obtuvieron de figuras reales del informe y corresponden a las verificaciones documentadas entonces. No deben presentarse como una ejecución nueva hecha el 12/12/2026. La captura actual de Vitest EV-22 solo puede añadirse después de ejecutar las pruebas y comprobar el resultado.

El código `PERSISTENCE=memory` funciona mediante el adaptador de catálogo en memoria; no utiliza SQLite y no modifica el volumen de PostgreSQL.

## Verificación y publicación

1. Revisar las cuatro capturas nuevas y actualizar si procede las capturas originales que hayan quedado obsoletas.
2. Ejecutar `docker compose exec -T frontend npm run build` y `docker compose exec -T backend npm test`.
3. Ejecutar `git status --short` y revisar archivos que se publicarán; nunca incluir `.env`, claves, tokens ni carpetas de respaldo.
4. Comprobar `git diff --cached --check` antes de confirmar y publicar.

## Entradas de mercadería (rama `feat/recepcion-mercaderia`)

Capturas en `capturas/entradas/` (EV-23 a EV-38), tomadas siguiendo los prototipos de las Figuras 43 a 46 del informe. El detalle de cada una y el entorno en que se tomaron están en `docs/RECEPCION_MERCADERIA.md`, sección 7.
