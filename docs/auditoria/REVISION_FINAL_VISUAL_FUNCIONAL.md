# Revisión final visual y funcional de Minimarket

Base preservada: `d0ad6475845795c3d49a693f09976893753b2798`. Candidata en `fix/revision-final-visual-funcional`. No se actualizó `main`, el Word colaborativo ni el paquete de evidencias preliminares.

## Referencias y correcciones

Se cotejó el detalle de la revisión de Windows (nueve imágenes) con los dos paquetes originales de Stitch entregados por la autora: `stitch_remix_of_peruvian_minimarket_admin_system` y `stitch_remix_of_minimarket_pos_cajero_rtico`. Se reutilizaron tipografía, iconografía, jerarquía de acciones y componentes Mínimo Ártico. No se encontró un enlace o archivo Figma original accesible: la fidelidad a Figma queda expresamente pendiente y no se infiere de Stitch.

| Windows | Referencia de Stitch | Cambio y diferencia justificada |
|---|---|---|
| 01 Roles | Admin 04, Roles y permisos | Permisos agrupados por capacidad, no por un catálogo ficticio de permisos. Distingue asignado, no asignado, protegido, solo lectura, no disponible y cambio sin guardar. Se mantienen las reglas de edición y protección. |
| 02 Reportes | Admin 08, escritorio/tablet/móvil | Separación visible de tipo, filtros, acciones, exportación y resultados. Se mantiene el campo nativo de fecha: el orden visible depende de navegador/SO e idioma; la API recibe la fecha de calendario en ISO. |
| 03 Entradas | Almacenero 4-7 | El listado, borrador, revisión y detalle tienen acciones diferenciadas y regreso que conserva filtros. El estado vacío de la captura era legítimo. La revisión distingue editar de volver al listado y avisa que el borrador no modifica existencias. |
| 04 Catálogo de almacén | Almacenero 1-2; Cajero 6 para identidad visual | Miniatura de tamaño fijo, código interno, categoría, unidad, precio y estado de existencias físicas en la sucursal autorizada. Un almacenero sin permiso de inventario sigue viendo solo catálogo. |
| 05 Proveedores | Almacenero 3 | Acciones visibles; ayuda si el RUC está protegido por una recepción. Proveedor real puede crearse y editarse desde ambas autorizaciones vigentes. El menú de Brave de la captura al 80 % cubre una parte de la página; no demuestra que el contenido esté cortado. No se inventan estados de activación ni filtros de datos no implementados. |
| 06 Inicio de sesión | Admin 01, escritorio/móvil | Ojo de 44 px con acción anunciada, foco y teclado, sin suprimir ni cambiar el error real de autenticación. |
| 07 POS | Cajero 4-5 | Catálogo y carrito proporcionados como áreas independientes; filtros juntos y miniatura/identidad, precio y stock claros. Sin saldos ficticios ni largas alertas repetidas por cada agotado. Validaciones detalladas se mantienen para operaciones reales. |
| 08 Turno de caja | Cajero 2 y 9 | Acciones operativas visibles con botones compartidos; se agrupan efectivo esperado, contado y diferencia. No se cambia cómo se calcula ni se valida el cierre. |
| 09 Consulta de precios | Cajero 6 | Comparte producto y precio con POS/catálogo; muestra cantidad vendible por sucursal con autorización de ventas. En navegaciones estrechas, «Inicio» evita el corte de «Dashboard» sin cambiar su destino ni el rótulo de escritorio. |

**Datos y reglas.** El seed original no trae URL de foto para los productos demostrativos; no se sustituyeron datos reales por fotos de catálogo de Stitch ni se copiaron nombres/saldos de los prototipos. Si hay una URL HTTP(S) válida y cargable se muestra la imagen; sin ella o ante error hay un mismo icono alternativo. Los nombres e identificadores siguen accesibles. Se probó una imagen explícita exclusivamente con un registro de QA.

El puerto de consultas de organización suma una lectura compacta de cantidad física y estado por IDs; reutiliza autorización de inventario y sucursal de sesión. La lectura existente de venta retorna el estado respecto al mínimo sobre stock vendible (sin costo, saldo global ni umbral numérico); no se considera vendible un lote vencido. En ambos contextos, un saldo positivo igual al mínimo se identifica como bajo, y cero como agotado. El POS ahora permite iniciar una línea fraccionada para un producto medido cuando queda menos de una unidad, sin habilitar fracciones en NIU ni importes de línea inferiores a un céntimo. El servidor sigue siendo autoridad para FEFO, coste, impuestos, cantidades y confirmación. No hay DDL ni migraciones nuevas.

## Entorno y reproducción

- Node.js 24 y PostgreSQL 18.7. Usar base local aislada con `db/init`, cuentas ficticias y credenciales temporales; nunca producción.
- Backend: en Windows, `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-postgres.ps1` desde la raíz. También `npm run typecheck` en backend y `npm run build` en frontend.
- Barrido visual: desde frontend, después de `npx playwright install chromium firefox webkit`, ejecuta `node tests/revision-layout.browser.mjs` con las variables QA anteriores y `MINIMARKET_BROWSER_ENGINE` en `chromium`, `firefox` o `webkit`. `MINIMARKET_CHANGED_ONLY=1` restringe el barrido a las pantallas de esta revisión. Sin `MINIMARKET_COMPARISON_DIR` no toma capturas ni modifica turnos.
- Almacén: desde frontend, con `MINIMARKET_BROWSER_URL` y `DEV_SEED_PASSWORD`, ejecutar `node --test tests/warehouse-procurement.browser.mjs`. `MINIMARKET_CHROMIUM_PATH` es opcional.
- POS: base aislada sin turnos abiertos ni ventas previas de la cuenta ficticia. Ejecutar `frontend/tests/fixtures/final-pos.sql` en esa base en la misma sesión que `SELECT set_config('minimarket.qa_photo_url', '<URL alcanzable de una imagen de prueba>', false);`. En frontend, configurar además `MINIMARKET_FINAL_FIXTURE=1` y ejecutar `node tests/final-pos.browser.mjs`. El pago de tarjeta es una **anotación manual de prueba**, no una llamada a un proveedor de cobros.
- Las comparaciones son diagnósticas. «Antes» procede de las imágenes de Windows recibidas; «después», de la aplicación ejecutada contra datos ficticios reales en PostgreSQL. No son una superposición a píxel: pueden diferir el navegador, datos, corte y zoom de origen.
- Windows: repetir NVDA, Chrome/Edge/Firefox nativos y zoom nativo al 200 %. Pruebas de la nube no sustituyen esa validación ni equivalen a conformidad WCAG global. DNI/RUC externo, cobro electrónico y SUNAT siguen fuera de lo verificado; un comprobante interno pendiente no constituye emisión tributaria.

## Resultados verificados

| Prueba | Entorno y condición | Resultado observado |
|---|---|---|
| Compilación y tipos | Node 24, frontend Vite/TypeScript y backend TypeScript | Correctos. Vite mantiene la advertencia de tamaño del bundle JS. |
| Backend | PostgreSQL 18.7 contra esquema real en base descartable; 38 archivos | 191 de 191 correctas. Incluye stock presente justo en el mínimo, alcance por sucursal, FEFO concurrente, permisos, recepciones, merma/ajuste, proveedores, turnos, reportes y transferencias. |
| Unidades de interfaz | Pruebas Node de formularios, i18n, conexión, carrito y miniaturas | 39 de 39 correctas. |
| Reflujo | Chromium 158, 24 rutas/roles × ES/EN × 5 tamaños; zoom inicial 1 | 240 vistas revisadas sin desbordamiento horizontal de página. No certifica accesibilidad global ni verifica cada diálogo abierto. |
| Reflujo focalizado | Firefox 162.0.1 y WebKit 27.2, 8 rutas/roles × ES/EN × 5 tamaños por motor | 80 vistas sin desbordamiento horizontal en cada motor. WebKit no sustituye una comprobación nativa de Safari. |
| Administrador | Chromium 158, PostgreSQL 18.7 | Error real de credenciales, ojo 44 px y teclado; estados de roles, revisión y Escape con foco recuperado; filtros de reporte, PDF y Excel de datos reales. |
| Almacenero | Chromium 158, PostgreSQL 18.7 | Alta/edición de proveedor, selección en recepción, borrador, filtros conservados al volver, confirmación por teclado y registro persistido después de recargar. |
| Cajero | Chromium 158, PostgreSQL 18.7, 390 × 844 | Foto real del fixture + alternativo; estados disponible/stock bajo/sin stock; apertura S/ 20, borrador recuperado al recargar, venta S/ 8,00 con IGV S/ 1,22, efectivo S/ 3, tarjeta manual S/ 5, vuelto S/ 2, comprobante pendiente, cierre bloqueado con S/ 22,99 y correcto con S/ 23,00. Una consulta directa después de reiniciar PostgreSQL confirmó dos movimientos, ambos saldos en cero, dos pagos, comprobante pendiente y el importe contado de S/ 23,00. |

Contrastes calculados a partir de los pares utilizados por los nuevos distintivos: neutro 8,40:1; stock bajo 6,37:1; disponible 6,49:1; contorno del ojo sobre blanco 5,93:1. Cada estado aparece también como texto con icono, no solo por color. No se extrapola esta medición a toda la aplicación.

**Recorrido sugerido para sustentar:** abrir turno → confirmar una recepción del almacén → consultar disponibilidad → recuperar borrador y completar venta → comprobar el stock y cerrar caja. La ruta es funcional con datos preparados y deja resultados persistidos; presentarla como registro interno y no como SUNAT ni procesamiento de tarjetas.

El informe, comparaciones y registros adjuntos describen verificaciones puntuales. La aprobación de la candidata sigue sujeta al cotejo con Figma y la última revisión nativa en Windows.
