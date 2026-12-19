# Cierre funcional del cajero

Base conservada: `64b1eda54eaae71a61abd1403b1104d520aaf3c3`. Rama: `feat/cajero-operativo`. Cotejo de referencia: los nueve HTML originales de Stitch para cajero. Mantiene la identidad Mínimo Ártico y adopta la jerarquía de acciones, los indicadores agrupados y la continuidad del proceso; apertura y cierre se conservan en una sola pantalla porque comparten el estado real del turno.

## Qué se completó

| Cotejo Stitch | Implementación |
|---|---|
| Inicio operativo | Entrada propia del cajero. Caja activa, efectivo inicial/esperado, ventas completadas y pendientes, total del turno, importes aplicados por medio y ventas recientes. Sin turno, no presenta un saldo ficticio del turno. Enlaces solo a módulos autorizados. |
| Listado de ventas | Vista propia con filtros por número de venta/serie, estado, medio y fechas de Lima; carga por páginas. Desde la misma lista se recupera un borrador del turno activo y se consulta una venta completada o cancelada sin editarla. |
| Selección, cobro y resultado | El mismo indicador de pasos continúa en cobro y confirmación. Cobro conserva un resumen de la venta, pagos en PEN y confirmación expresa. Los resultados llevan a Ventas y al comprobante asociado cuando existe. Se advierte al salir con cambios de cobro todavía no guardados. |
| Comprobantes internos | Historial, filtros y detalle enlazados con la venta, estado del documento separado del pago, líneas, IGV, pagos y vuelto. La impresión abre el diálogo nativo del navegador y oculta el marco de navegación. El ticket indica que es interno y no acredita emisión tributaria. No hay llamada a SUNAT, generación de XML fiscal ni simulación de aceptación. |
| Precios y stock | Filtro combinado de nombre/código y categoría real. Conserva stock **vendible** para el cajero, ámbito de sucursal y preferencia PEN/USD de presentación. |
| Arqueo | Se muestran fondo inicial, efectivo neto de ventas, esperado, contado y diferencia. Campo sin ingresar no equivale a saldo cuadrado. Se conservan las restricciones del servidor por diferencia y ventas pendientes. |

## Datos, permisos y límites

- Los puertos de consulta son independientes de las operaciones de confirmación y cierre. El adaptador usa SQL parametrizado y las tablas/vistas ya existentes. Las lecturas de ventas y comprobantes requieren rol Cajero y permiso `sales:manage`, y se restringen por usuario de caja y sucursal asignada. El cierre conserva `cash:manage`, las asignaciones y los bloqueos preexistentes.
- El indicador de efectivo esperado usa fondo inicial más pagos en efectivo aplicados a ventas completadas. En caja, la presentación del neto se deriva de esos dos importes sin sumar tarjeta, Yape o Plin ni confundir efectivo recibido con efectivo aplicado.
- No se modificaron tablas, columnas, restricciones, vistas, Prisma schema ni scripts DDL. PostgreSQL reportó **32 tablas base** en `public`: el archivo de esquema define 31, incluida `cash_register_assignments` con `IF NOT EXISTS`; el script existente `04-auth-session-activity.sql` define `auth_sessions`, la número 32. Las vistas no se cuentan como tablas.
- El ticket reconstruye los datos del documento interno y sus importes persistidos. Los nombres/descripciones consultables del catálogo, del emisor y del cliente se leen de sus registros vigentes, no de una copia fiscal inmutable. No simula timbrado, baja tributaria ni cobros externos.
- No se fusionó `main`, ni se modificó el Word colaborativo ni se sustituyeron evidencias académicas previas. La candidata se entrega como bundle recuperable.

## Cómo repetir la verificación

1. Recuperar la rama en una carpeta nueva y conservar el checkout anterior. Usar la guía de Windows para levantar la copia de prueba con PostgreSQL, cargar todos los archivos de `db/init` y generar cuentas ficticias. No insertar semillas en la base operativa.
2. Ejecutar `npm run typecheck` en backend, `npm run build` en frontend y `scripts/test-postgres.ps1` para la suite de integración. El script prepara una segunda base descartable para `backend/tests/cashier-read.postgres.test.ts` y configura `CASHIER_READ_IT_DATABASE_URL`. Así, los turnos y las ventas de esa prueba no modifican los datos compartidos por las otras suites. El shell embebido se validó por sintaxis; la ejecución del envoltorio PowerShell queda para Windows.
3. La prueba `frontend/tests/cashier-operations.browser.mjs` requiere `MINIMARKET_BROWSER_URL`, `DEV_SEED_PASSWORD`, `MINIMARKET_FINAL_FIXTURE=1` y el fixture `frontend/tests/fixtures/final-pos.sql` aplicado a una base nueva. Para usar el fixture, fijar `minimarket.qa_photo_url` a una URL válida de prueba, o a texto vacío si esta prueba no va a verificar la foto. Si se indica `MINIMARKET_INTERNAL_TICKET_FILE`, guarda el PDF de impresión de prueba de Chromium.
4. En Windows, validar la vista previa del navegador y la impresora prevista si se usará una física, además de la revisión nativa de teclado, zoom y NVDA. Una prueba PDF en Chromium no garantiza una impresora térmica ni certifica la interfaz completa.

## Resultados de esta entrega

- PostgreSQL 18.7 efectivo y **32 tablas base**. Cinco pruebas nuevas de HTTP verificaron turno, cantidades, ventas con pago mixto, fecha local, cursor y rechazo fuera de los permisos, cajero o sucursal. Se comprobó por Git que DDL y Prisma siguen idénticos a `64b1eda`.
- Chromium 158: turno abierto con S/ 20, búsqueda por combinación de categoría y código, borrador recuperado por URL, confirmación por S/ 5, comprobante interno, historial, arqueo con descuadre bloqueado y cierre correcto en S/ 25. El PDF de impresión de QA generó una página con la leyenda no tributaria, IGV de S/ 0,76, efectivo S/ 5,00 y vuelto S/ 5,00; se extrajo y cotejó su texto.
- Pruebas adicionales de las pantallas nuevas: comprobante con teclado, invocación a la impresión nativa y sin desbordamiento hasta 320 px en ES/EN; búsqueda de ventas canceladas sin controles de cobro; historial a 320, 390, 768, 1024 y 1440 px; validación y recarga del arqueo.
- Compilación y tipos correctos. Pasaron 39/39 pruebas unitarias de frontend. Las salidas separadas se incluyen en el paquete, carpeta `Pruebas/`.
- Regresión completa de backend: **196/196 pruebas en 39 archivos**, con PostgreSQL 18.7. La primera ejecución concurrente agotó dos límites de cinco segundos sin fallar aserciones; la repetición en bases nuevas con un margen de 30 segundos para los tiempos de espera de Vitest pasó sin omisiones. No es una medición de tiempos de respuesta del sistema.
