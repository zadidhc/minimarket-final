# Auditoría del código — lote de continuidad

Base: exportación Git del commit `2e7fd7b` (2026-12-19). No se recuperó el entorno temporal de Claude; se implementó una alternativa verificable sobre la base oficial. No incluye nuevas funcionalidades ni altera el DDL V2, su seed, Prisma schema, Docker Compose, estilos o reglas de negocio.

## Hallazgos
| ID | Hallazgo comprobado en el código base | Tratamiento |
|---|---|---|
| H01 | Tres adaptadores repetían captura de promesas rechazadas; management repetía try/catch. | Usar el manejo nativo de Express 5. |
| H02 | Catálogo y recepción repetían límites y valores por defecto de paginación. | Centralizar el cálculo conservando la lectura de query propia de cada ruta. |
| H03 | Cuatro handlers de errores de dominio duplicaban serialización. | Factoría tipada y hook para cabecera Bearer. |
| H04 | Autenticación repetida en cinco mounts de /api; tres guards de autorización repetían captura. | Un único gate y política común; preservar guard específico por ruta. |
| H05 | Cuatro containers repetían la selección del adaptador. | Resolver modo en el momento de composición. |
| H06 | OrganizationService importaba HttpError del adaptador HTTP. | Error de organización independiente del protocolo, con traducción en el router. |
| H07 | Detalle de recepción mezclaba consulta, proyección y reconstrucción histórica. | Extraer dos métodos privados sin alterar cálculo ni escrituras. |
| H08 | Imports y declaraciones de frontend sin referencias. | Limpiar lo confirmado por TypeScript; conservar API de props y suscripciones i18n. |
| H09 | Perfil móvil mostraba iniciales que no figuraban explícitamente en su nombre accesible. | Incluir iniciales y conservar identidad y acción. |
| H10 | No había flujo CI versionado para compilar y probar ambos servicios. | Agregar workflow de validación con PostgreSQL aislado. Pendiente de primera ejecución en GitHub. |

Los hallazgos se refieren al lote inspeccionado. No constituyen certificación de calidad del sistema completo. Ver pendientes, pruebas y refactorizaciones en esta carpeta.
