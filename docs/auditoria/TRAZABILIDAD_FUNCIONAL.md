# Trazabilidad funcional: RF, CU y reglas de negocio

**Corte auditado:** `41e2fe0225d30bced5f195a78a996ff367094070` (no es una evaluación de commits posteriores).

**Fuente de alcance:** `Informe_Minimarket_Integrado_V3_Colaborativo ultima(1).docx`: Tabla 1 (RF-01 a RF-25, pp. 7–10), Tabla 3 (RN-01 a RN-28, pp. 14–17), Tablas 4–8 (estados, pp. 17–19), Tablas 9–10 (CU-01 a CU-11, pp. 20–22) y fichas ECU-03, ECU-05 y ECU-06. Las páginas son las impresas en el informe. `INIDCACIONES TRABAJO FINAL (2).pdf`, p. 10, pide demostrar como mínimo una funcionalidad básica de punta a punta. Eso no elimina los RF del alcance integral ni convierte un CRUD, un registro preparado o un seed en una integración externa.

**Lectura de resultados:** **I** = flujo implementado en el escenario de despliegue probado; **P** = cumplimiento parcial o desajuste explícito; **N** = integración no implementada. **PG** = pruebas automáticas ejecutadas con PostgreSQL real y aislado; **W** = recorrido en Chromium contra esa aplicación cuando se indique; **S** = inspección de rutas, frontend y persistencia, no equivale a prueba. La cobertura de una suite no certifica todos los criterios en un entorno productivo. «Empresa única» distingue una restricción deliberada de un defecto de separación de datos.

## Matriz de los 25 requisitos

| RF | CU (Tabla 10) | Estado | Evidencia, desajuste y criterio verificable |
|---|---|---|---|
| **01** Iniciar sesión | 01 | **I** | **PG/W** `auth.test.ts`, POST `/api/auth/login` y sesiones reales de los tres roles. El login rechaza clave incorrecta, usuario inexistente/inactivo y rol inactivo en la suite. La revocación después de autenticar se evalúa en RF-02. |
| **02** Control de acceso | 01, 09 | **P** | **PG/S** La política existe en Usuarios, Turnos, Clientes, Proveedores, Ventas y Transferencias. `catalogRoutes.ts`, `organizationRoutes.ts` y `managementRoutes.ts` no exigen todos sus permisos declarados; algunos solo aplican rol o autenticación. `AuthService.authenticate` usa los permisos del token, no los actuales. Aceptación: probar al actor correcto sin permiso, al rol incorrecto y la revocación con sesión abierta; el servidor debe rechazar y no escribir. **F-01**. |
| **03** Sucursales | 10 | **I** | **PG/W/S** `/sucursales`, `organizationRoutes.ts`, `OrganizationService.ts`, `PrismaOrganizationRepository.ts`: alta/listado/edición, teléfono, ubicación con ubigeo, estado y configuración tributaria. Alta, edición, desactivación y campos persistidos comprobados por HTTP/PG; el alcance por negocio también está implementado en el repositorio. El efecto tributario en venta es otra cuestión (RN-26). |
| **04** Productos | 02 | **P** | **PG/W/S** `/productos`, `catalog.test.ts`, `CatalogRepository.ts`: CRUD operativo para administrador, código correlativo único y estable, código de barras, categoría, promoción, imagen, estado, lotes e IGV. En el informe CU-02 y su descripción del diagrama general incluyen al almacenero como administrador del catálogo, mientras que `/precios` para ese rol es consulta y las escrituras API exigen ser administrador. Si esa separación es intencional, acordar matriz de permisos y actualizar el informe; no ampliar por defecto. |
| **05** Categorías | 02 | **P** | **PG/S** `GET /api/categories` lista ID y nombre; no alta, edición, descripción visible ni pantalla. `CatalogRepository.categories()` es el único contrato de categoría. Aceptación: crear nombre/descripción únicos, consultar/editar, elegirla en un producto y conservar su código/historial. **F-04**. |
| **06** Consultar inventario | 03 | **P** | **W/S** Almacenero → Existencias y detalle muestran stock/mínimo/lotes de la sucursal de sesión. `GET /api/workspace/inventory` no acepta selector y limita a 500; el administrador tiene resumen filtrado y permiso por rol para ese GET, pero no la misma pantalla de inventario seleccionable. Criterio: escoger sucursal autorizada, encontrar todo el inventario (con paginación si procede), ver pares stock/mínimo y no mezclar sucursales. **F-06**. |
| **07** Registrar lotes | 03, 04 | **P** | **PG** `procurement.postgres.test.ts`: recepción crea/reutiliza lote solo para productos controlados y actualiza saldo global/lote. Transferencias también manejan lotes. Falta el caso de lote de **inventario inicial** previsto por ECU-03 CA-05; no es suficiente utilizar una entrada con proveedor como sustituto. **F-02**. |
| **08** Movimientos | 03, 04, 05, 07 | **P** | **PG** Recepción, ventas y transferencias generan ENTRADA/SALIDA con origen real, inventario, responsable y lote si aplica. **S** No se encontró alta de AJUSTE ni inventario inicial, merma por vencimiento/rotura o historial consultable del movimiento del producto. Ver ECU-03 CA-02/04–10 y RN-13/15/16. **F-02**. |
| **09** Proveedores | 04 | **I** | **PG/W** `suppliers.postgres.test.ts`, `/proveedores`, `/api/suppliers`: alta/listado/búsqueda/edición y persistencia de RUC, razón social y contacto/dirección. Prueba real de duplicado concurrente y conservación de identificación con historia. Directorio soportado en instalación de empresa única; otra no debe leer el mismo registro. |
| **10** Recepción de mercadería | 04 | **I** | **PG/W** `/entradas`, `procurement.postgres.test.ts`: borrador neutro, edición, confirmación con/sin lote, costo promedio y bloqueo de doble confirmación; transacción revierte todo cuando falla una línea. La anulación del borrador está cubierta en la suite del caso de uso; el recorrido W verifica la navegación, no cada mutación. |
| **11** Clientes | 11 | **I** | **PG/W** `/clientes`, `customers.postgres.test.ts`: registrar, buscar, consultar, editar y persistir DNI/RUC/CE/PASAPORTE y contactos. Sin columna nueva, la clasificación devuelve NATURAL, JURIDICA o POR_VERIFICAR; no afirma ser una consulta fiscal. El directorio se cierra en un entorno multiempresa en vez de compartir PII. |
| **12** Ventas | 05 | **I** | **PG** `sales.postgres.test.ts`, POS `/ventas/nueva`: turno abierto, borrador recuperable/editable/cancelable sin pagos ni stock, completa con importe exacto, FEFO, IGV de productos gravados y una sola salida bajo concurrencia. Incluye prueba de reversión cuando falta la serie. La verificación de pagos electrónicos es manual en el medio de pago, no una pasarela. |
| **13** Asociar cliente a venta | 05 | **I** | **PG/S** Borrador guarda cliente existente en empresa única y el detalle lo recupera; `validatePaymentTotal` requiere RUC con dígito verificador en Factura y cliente para Boleta por encima de S/ 700. Es la regla codificada del proyecto, no una certificación tributaria ni una validación externa del RUC. |
| **14** Generar comprobante | 05 | **I** (lógico) | **PG/S** La confirmación crea como máximo un registro lógico por venta y su documento vigente local, con tipo, serie de sucursal, número, fecha y estado PENDIENTE; `GET /sales/:id` lo consulta. El caso factura exige cliente con RUC válido registrado; no se acredita emisión fiscal, consulta externa ni un domicilio fiscal del comprador (no se almacena). RF-23 se evalúa aparte. |
| **15** Administrar cajas | 10 | **P** | **PG/W/S** `/cajas` y `GET /admin/overview` solo muestran consulta, estado y series; sin alta/actualización de código, nombre, sucursal ni estado. Asignaciones de caja acreditadas para Turnos se aprovisionan por SQL autorizado, no por la interfaz. Aceptación: alta/edición/desactivación segura y sin dejar turnos abiertos inaccesibles. **F-05**. |
| **16** Abrir turno | 06 | **I** | **PG/W** `/turnos-caja` y `cash-shifts.postgres.test.ts`: caja activa explícitamente asignada, responsable, apertura, importe inicial no negativo, restricción por caja y usuario y protección concurrente. Un turno abierto persiste al recargar. RF-15 no se considera implementado por esta vía. |
| **17** Cerrar turno | 06 | **I** | **PG/W** Cierre solo del turno propio; PG acredita efectivo aplicado de ventas completadas, excluye pagos no efectivos (PLIN en la prueba), vuelto/efectivo entregado adicional y ventas no completadas. Pendientes o diferencia ± S/ 0.01 bloquean; diferencia cero persiste tras recarga; segundo cierre no aplica. No hay excepción administrativa. |
| **18** Registrar transferencias | 07 | **I** | **PG/W** `/transferencias`, `transfers.postgres.test.ts`: borrador con origen/destino distintos del mismo negocio, motivo, responsable, líneas, cantidades y lote de origen exigido cuando corresponde. Un almacenero solo visualiza transferencias de su sucursal (origen/destino) y redacta desde la propia. |
| **19** Actualizar transferencias | 07 | **I** | **PG** `PENDIENTE → EN_TRANSITO → RECIBIDA`, o cancelar antes del despacho; salida de origen y entrada de destino exactamente una vez, costo de salida congelado, operaciones atómicas y permisos por extremo. Una sola línea fallida revierte el conjunto. |
| **20** Reportes y exportación | 08 | **P** | **PG/W/S** Reportes muestra ventas de hoy, alertas de inventario, cajas y comprobantes rechazados; filtro de sucursal y texto, no período/producto, abastecimiento/transferencias ni segmentación de la persona. Descarga CSV, y el botón PDF abre impresión del navegador; no es un exportador de archivo PDF independiente ni genera `.xlsx`. **F-03**. |
| **21** Configurar negocio | 10 | **P** | **PG/W/S** `/negocio`, `PUT /api/admin/business`: edición de todos los campos, incluido logotipo y régimen; cambio de nombre/contacto comprobado por HTTP/PG; protegida contra cambio de RUC con documentos existentes. No existe alta inicial del negocio desde la aplicación (se necesita fila preaprovisionada con sucursal/usuario). Si «registrar» significaba la primera configuración del registro de instalación, documentar dicha precondición; si exige alta operativa, implementarla. |
| **22** Identificación externa | 05, 11 | **P** (solo consulta local) | **PG/S** Buscar cliente local por DNI/RUC funciona; no hay proveedor real/habilitable, solicitud al no encontrar ni pantalla de revisión antes de registrar. Aplicar orden local → remoto opcional → confirmación, con caso de desactivación y error de servicio. **F-07**. |
| **23** Enviar comprobante electrónico | 05 | **N** | **PG/S** `sales.postgres.test.ts` verifica expresamente que no se envía; `receipt_send_attempts` en DDL y estado PENDIENTE no acreditan envío. Faltan adaptador autorizado, persistencia de intentos/identificador y respuesta, evolución de estado y recuperación ante falla sin revertir venta. **F-07**. |
| **24** Usuarios, roles y permisos | 09 | **P** | **PG/W/S** Admin crea, consulta, edita y desactiva usuarios con sucursal/rol; elimina solo cuando procede. `/roles` consulta roles/permisos desde el resumen; no edita la asociación `permission_role`, ni se acredita invalidación de permisos revocados en sesiones vigentes. **F-01**. |
| **25** Alertas de inventario | 03 | **P** | **PG/S** Alertas y contadores reales de stock bajo y de lotes con saldo vencidos/próximos. Condición SQL usa `quantity_on_hand < minimum_stock`, debe usar `<=`; horizonte fijo de siete días, sin constatación de cómo se acordó ni pantalla equivalente completa para almacén. RF exige un «periodo ... establecido», no necesariamente editor en pantalla: documentar el valor o acordar parametrización. **F-06**. |

**Balance de este corte:** 12 implementados en el escenario probado, 12 parciales, 1 sin implementar. Un flujo lógico de comprobante no equivale a emisión electrónica.

## Pruebas ejecutadas en este corte

- **Backend:** 108/108 en 18 archivos sobre PostgreSQL 18.6; 0 omitidas. Para repetir, levantar una base de prueba inicializada con `db/init` y usuarios demo, y configurar `RECEIPTS_IT_DATABASE_URL`, `SALES_IT_DATABASE_URL`, `TRANSFERS_IT_DATABASE_URL` y `CUSTOMERS_IT_DATABASE_URL` hacia esa base. Desde `backend`, `npm test`. No apuntar las variables a datos reales.
- **Frontend:** 32/32 en Node/Chromium, 0 omitidas. Se incluyen el recorrido de los tres roles (`frontend/tests/workspace.browser.mjs`, ES/EN; 320, 390, 768 y 1440 px), clientes, caja y las pruebas de formularios/localización/carrito. Los formularios transaccionales cubiertos por un test propio no equivalen a probar en navegador todas las mutaciones de todos los módulos.
- **Comprobaciones dirigidas:** alta/edición de producto con código estable, sucursal con ubigeo/configuración/desactivación y edición de datos del negocio, confirmados con SQL en otra base aislada; categorías GET 200/POST 404 con administrador; consulta de inventario 200 con almacenero y ausencia de acción de ajuste; cajas y roles consultables sin acción de alta/edición; CSV real y llamada a impresión; alerta omitida con stock exactamente en el mínimo (y presente al aumentar solo el mínimo); diferencias de 200/403 y sesión previa frente a revocación para RF-02. Reproducir con los pasos específicos de F-01 a F-07 sobre datos ficticios.
- Las observaciones corresponden exclusivamente al corte indicado. Si un cambio posterior endurece los permisos de catálogo/organización/consultas o corrige la comparación inclusiva, repetir las pruebas de F-01/F-06 para aislar lo corregido; esos cambios no sustituyen el editor de permisos ni el resto del flujo de inventario.

## CU y reglas: criterios de cierre

| CU | Estado y evidencia relevante |
|---|---|
| **01 Iniciar sesión** | Parcial al evaluar conjuntamente RF-01/02: autenticación opera; faltan autorización uniforme y revocación coherente. |
| **02 Administrar catálogo** | Parcial: CRUD de producto de administrador; falta CRUD de categoría y confirmar/ajustar discrepancia de roles. |
| **03 Controlar inventario** | Parcial: lotes, stock y mínimo reales; no cumple historial, stock inicial, mermas, ajuste/conteo y umbral inclusivo de ECU-03. No hay que reescribir Recepción para completarlo. |
| **04 Abastecimiento** | El flujo recepción con/sin lote y proveedores funciona en empresa única. Dependencias compartidas RF-07/08 están cubiertas en esta operación, no en todas las de inventario. |
| **05 Ventas** | Venta/cobro y preparación lógica funcionan en PG. No alcanza ECU-05 CA-10/11 de emisión/registro de intentos y condición de falla; la consulta externa de cliente tampoco existe. |
| **06 Caja** | ECU-06 operativo con asignación, apertura, bloqueo por pendientes/descuadre y cierre persistente. La administración de cajas es CU-10, no este CU. |
| **07 Transferencias** | Registro y estados operativos, contemporáneos a la salida/entrada real de dos sucursales y sin reaplicación. |
| **08 Reportar/exportar** | Parcial: cuatro vistas reales, búsqueda/sucursal y CSV/impresión; faltan filtros, reportes y formatos exigidos. |
| **09 Administrar usuarios/accesos** | Parcial: CRUD de cuenta sí; reglas de edición de permisos y revocación no. |
| **10 Negocio/sucursales** | Parcial: edición de negocio y CRUD de sucursal; sin CRUD de cajas ni alta inicial operativa de negocio si es exigida. |
| **11 Clientes** | CRUD y búsqueda local operan. La búsqueda externa condicionada a habilitación sigue pendiente. |

| RN | Evidencia y estado |
|---|---|
| **01** | Relación única usuario → sucursal/rol en DDL y gestión de usuarios; permisos múltiples en `permission_role`. |
| **02** | PG: índices únicos parciales por caja/usuario y prueba de apertura concurrente. |
| **03–04** | PG: turno abierto y líneas positivas obligatorias; catálogo exige precio positivo, más restrictivo que no negativo en esta vía. |
| **05–07** | PG: stock vendible al confirmar, pago aplicado exacto, pagos mixtos, vuelto solo efectivo, marcación manual de cobro verificado en el medio electrónico. Sin crédito ni pasarela. |
| **08–09** | PG: borrador recuperable/actualizable sin pagos o stock; cancelación no se reabre ni descuenta. |
| **10–12** | PG/DDL: registro inventario único por producto/sucursal; lotes de productos sujetos a control para recepción/transferencia/venta y FEFO para venta. Registro inicial de lotes pendiente (ECU-03). |
| **13** | Parcial: excluye lotes vencidos de existencias vendibles y FEFO (PG); sin merma de vencimiento para retirar físicamente. |
| **14** | PG: transacciones de recepción, venta y transferencia conservan el balance lote/stock y rechazan saldo insuficiente. Falta verificarlo con ajustes/mermas futuros. |
| **15–16** | Parcial: ENTRADA/SALIDA de operaciones presentes (PG); no existe `INVENTARIO_INICIAL`, `MERMA_VENCIMIENTO`, `MERMA_ROTURA` ni `DIFERENCIA_CONTEO` como flujos del usuario. |
| **17–18** | PG: recepción con proveedor/sucursal/líneas; aplica stock al confirmar; lote del producto/sucursal correspondiente. |
| **19–22** | PG: sucursales diferentes, cantidades positivas, lotes/saldos de origen, transiciones permitidas y un impacto por extremo. |
| **23–24** | PG/S: asociación opcional cuando se permite, formato del cliente y un comprobante lógico por venta; clasificación sin nueva columna. |
| **25** | Parcial respecto a evidencia tributaria completa: exige RUC con dígito válido y nombre/razón social local para Factura, identifica la boleta por encima del umbral codificado. No hubo cotejo fiscal ni datos tributarios adicionales del comprador; no inferir cumplimiento SUNAT. |
| **26** | Parcial: venta toma afectación de producto y aplica IGV (18 % para GRAVADO; cero EXONERADO/INAFECTO). `PrismaSaleRepository.products` no lee `branches.tax_configuration`; el propio DDL impide inferir exoneración de Amazonía. Antes de programar diferencias, definir los supuestos y validar al menos general gravado/exonerado/inafecto y Amazonía con/sin beneficio acreditado. |
| **27** | PG/W: cierre concilia exacto y exige cero pendientes; bloqueos compartidos con venta; cerrado no se reutiliza. |
| **28** | Parcial: roles de servidor y política de permisos por módulo, pero ver F-01 para los permisos no comprobados/históricos. |

## Hallazgos reproducibles y prioridad de corrección

**F-01 · Alta · RBAC y revocación de permisos (RF-02/24, RN-28).** En base de prueba, retirar `catalog:read` e `inventory:read` al rol ALMACENERO y volver a iniciar sesión. Los recursos de catálogo/inventario continúan accesibles por sus guardas actuales; las transferencias sí exigen el permiso. Comparar con una sesión previa a la revocación. Aplicar permisos explícitos por ruta y alcance, e invalidar o revalidar sesiones al cambiar rol, permisos, estado o sucursal. Después o en la misma agrupación, habilitar edición autorizada de permisos con auditoría y protección del último administrador. No es una prueba contra un servicio desplegado ni una recomendación de evadir permisos.

**F-02 · Alta · Inventario inicial, ajuste, merma e historial (RF-07/08, ECU-03 CA-02/04–10; RN-13/15/16).** Entrar como almacenero → Existencias → detalle de un producto con lote. Hay saldos y lotes; no historial de movimientos ni acción de inicializar, ajustar por conteo o dar de baja merma. Aceptación: saldo inicial 0 → 10 con ENTRADA/INVENTARIO_INICIAL; conteo físico de 8 → AJUSTE −2; merma de 1 → SALIDA +1 y motivo correcto, con saldo final 7, historial/autor/fecha/lote; cancelar antes de confirmar no cambia nada; rechazo de importe cero o saldo negativo y repetición sin duplicado.

**F-03 · Alta de alcance · Portafolio y archivos de reportes (RF-20/CU-08).** Administrador → Reportes. Revisar pestañas: ventas del día, alertas, caja y comprobantes; elegir un resultado y usar las dos acciones. «CSV para Excel» descarga `.csv`; «Exportar PDF» llama `window.print()` (se puede guardar manualmente como PDF, no se certificó un archivo exportado con valores verificados). Agregar abastecimiento/transferencias, filtros aplicables de sucursal/período/producto y segmento de persona; exportar la misma consulta en archivos PDF y `.xlsx` y comparar encabezados, valores, alcance y recuentos. Mantener resultados sin registros como estado vacío, no datos simulados.

**F-04 · Media · Categorías no administrables (RF-05/CU-02).** En Catálogo solo se elige una categoría; `GET /api/categories` responde, pero no existe ruta de alta ni edición ni se devuelve descripción. Crear/editar categoría y comprobar uso en un producto sin cambiar códigos e historia. Resolver por separado qué modificaciones del catálogo corresponden a cada rol.

**F-05 · Media · Maestros de cajas sin edición (RF-15/CU-10).** Administrador → Cajas: solo tarjetas/estado/series. Crear caja para sucursal autorizada, actualizar código/nombre/estado conservando historial, respetar unicidad por sucursal y proteger turnos activos. Interfaz de asignaciones es una mejora de operación, distinta de la exigencia de CRUD de cajas; el aprovisionamiento SQL actual cumple la precondición técnica de CU-06.

**F-06 · Media-alta · Stock justo en el mínimo y consulta por sucursal (RF-06/25, ECU-03 CA-01/03).** En base aislada, fijar mínimo igual al stock disponible de un producto no agotado; consultar Dashboard → alertas y contador de stock. Después subir mínimo en una unidad, sin mover existencias. Esperado: visible en ambos; actual: visible solo cuando stock es menor. Probar además stock=0/mínimo=0, fecha de Lima, lote vencido, fecha hoy, horizonte inclusivo y día inmediatamente posterior, y una sucursal ajena. Exponer consulta de inventario/alertas por sucursal autorizada al actor apropiado.

**F-07 · Alta de alcance; depende de servicio externo · RF-22/23, ECU-05 CA-10/11.** Cliente no existente no dispara integración, y una venta confirmada queda con su comprobante lógico PENDIENTE. Validar primero con adaptador de pruebas y respuesta controlada; no presentar pago aprobado como emisión fiscal. La salida requiere servicio autorizado y escenario de error/aceptación/rechazo con identificador, auditoría y reintento que no cambie la venta ni duplique documento.

**Orden sugerido:** 1) permisos y umbral inclusive (defectos observables); 2) CU-03 movimientos faltantes; 3) categorías y cajas; 4) reportes/formatos; 5) alcance tributario e integraciones externas con condiciones acordadas. Si la entrega inmediata solo requiere un proceso demostrable, Recepción es candidata por la evidencia ya disponible, sin afirmar que todo el alcance integral esté terminado.

## Actualización del cierre sobre `f95cb4a`

Las tablas anteriores son históricas. Esta actualización registra el comportamiento de la rama local `feat/cierre-brechas`. **Verificado** se limita al criterio y ambiente descritos; **parcial** indica diferencias aún expresas. Los archivos de prueba y el registro de ejecución fijan datos, método y SHA. No se efectuaron cobros externos ni emisión tributaria.

| RF | CU | Estado y evidencia después del cierre |
|---|---|---|
| **01** | 01 | Verificado: inicio de sesión real con tres roles; el servidor registra y controla cada sesión, con renovación por solicitud autenticada, vencimiento por inactividad y cierre individual. |
| **02** | 01, 09 | Verifica permisos, rol y sucursal. Retirar una concesión invalida sesiones de ese perfil en la misma transacción. Se revisaron rechazo por ámbito, estados no activos y denegación antes de efectos. No implica certificación de seguridad. |
| **03** | 10 | Verificado en escenario existente: alta/edición, ubicación, estado, régimen/configuración y persistencia en la empresa autorizada. El historial de cajas y turnos no se reasigna silenciosamente. |
| **04** | 02 | Parcial respecto de la diferencia del informe: CRUD de productos de Administrador mantiene códigos/categorías históricas; Almacenero administra categorías y consulta productos, no muta el catálogo de productos. No se amplió ese permiso por analogía. |
| **05** | 02 | Verificado: nombre/descripción, alta, consulta y edición concurrente con unicidad. El prefijo queda fijo al registrar la categoría; no cambia el código histórico de los productos ni se eliminan categorías con historia. |
| **06** | 03 | Consulta de existencias, mínimo, lotes e historial en la sucursal asignada (Almacenero o Administrador autorizado); reportes permiten filtrar una sucursal de la empresa. Visor de existencias conserva límite 500; catálogo de movimientos busca productos del ámbito y el historial se pagina. No se afirma paginación completa del visor. |
| **07** | 03, 04 | Verificado: lotes en recepción/inventario inicial para productos sujetos a control; se elige lote existente en conteos/mermas. No se inventó un flujo de alta de lotes descubiertos fuera de recepción/inicial. |
| **08** | 03, 04, 05, 07 | Verificado: ENTRADA, SALIDA y AJUSTE con origen, autor, fecha, lote y motivo; apertura, conteo y mermas real, control de revisión desactualizada y persistencia al recargar. |
| **09** | 04 | Verificado en una sola empresa: proveedores, duplicado y campos, RUC histórico protegido; acceso no se comparte entre negocios. |
| **10** | 04 | Verificado: borrador, editar/anular neutros, confirmar con/sin lote, costo y duplicados. Fallo antes del commit revierte lote, saldo y diario. Se reconciliaron transiciones comprobables tras perder respuesta, sin reenviarlas. |
| **11** | 11 | Verificado en una sola empresa: directorio local con tipo y número de documento, contactos y edición; validación y pruebas aisladas de servicio. Identificación externa se evalúa en RF-22. |
| **12** | 05 | Verificado para venta interna: turno, borrador vigente, FEFO, pago mixto ya verificado en el medio de pago, vuelto, cálculo y stock. Sin cobro real externo; se probó contención con dos cajas y recuperación de confirmación incierta. |
| **13** | 05 | Cliente local asociado y validado según comprobante; cuando el diseño permite anónimo, se conserva sin identificación. Nada valida en un padrón tributario externo. |
| **14** | 05 | Comprobante **lógico interno**: serie/correlativo, fecha/estado y uno por venta, con reglas de identificación local. No es emisión electrónica ni necesariamente un documento fiscal válido. |
| **15** | 10 | Verificado: registro, edición, sucursal, estado, consulta y asignación efectiva de cajeros. Turnos existentes restringen relocalización; un turno abierto bloquea cambios de estado/sucursal/asignación incompatibles. |
| **16** | 06 | Verificado: caja activa asignada, turno por usuario/caja y fondo inicial. Aperturas concurrentes o asignación inválida no crean turnos adicionales. |
| **17** | 06 | Verificado: efectivo aplicado, exclusión de pagos electrónicos y vuelto, importe exacto, impedimento por ventas pendientes, cierre único y consulta después de recargar. |
| **18** | 07 | Verificado: borrador entre sucursales distintas del mismo negocio, autoridad, motivo, líneas, lote/cantidad. |
| **19** | 07 | Verificado: despacho/recepción/cancelación autorizados, un movimiento por extremo, costo preservado y reversión de errores. |
| **20** | 08 | Verificado por escenarios: ventas, inventario, caja, abastecimiento y transferencias, con filtros aplicables a cada fuente. Segmento ambiguo no se presume; archivos XLSX OpenXML y PDF reales, con encabezados, filas y celdas numéricas comprobados. Inventario es foto actual; las fechas de los demás informes significan alta/apertura/venta según cada fuente y el exportador tiene tope explícito. |
| **21** | 10 | Parcial si se exige alta inicial operativa del negocio: su edición y consulta funcionan; creación inicial permanece en aprovisionamiento. |
| **22** | 05, 11 | No implementada la consulta externa opcional de DNI/RUC; primero se encuentra al cliente local. No se añadió un proveedor ficticio. |
| **23** | 05 | No implementada la emisión electrónica SUNAT. El comprobante interno no genera CDR, intentos de envío ni estado fiscal ficticio. |
| **24** | 09 | Verificado con roles operativos existentes: gestión de cuentas, edición de descripciones y concesiones efectivas de perfiles; revocación real, rechazo de revisiones obsoletas y protección contra quitar permisos esenciales con impacto en turnos. No hay alta de roles arbitrarios; el DDL es global y la escritura se deshabilita si hay varias empresas. |
| **25** | 03 | Verificado en escenarios probados: saldo igual o inferior al mínimo, lotes vencidos/próximos y alertas de la sede asignada. El horizonte de vencimiento sigue en siete días; no se agregó editor de parámetros ni se afirma haber verificado una política distinta. |

| CU | Estado actualizado |
|---|---|
| **01 Iniciar sesión** | Autenticación, alcance vigente y caducidad individual en el servidor probados. |
| **02 Administrar catálogo** | Categorías completadas según campos del RF; diferencia de rol de escritura de productos sigue explícita. |
| **03 Controlar inventario** | Inventario inicial, conteo, mermas, alertas y diario operativos. Restricciones de alcance/listado anteriores se indican en RF-06 y RF-07. |
| **04 Abastecimiento** | Recepción con/sin lote y proveedor local operativo. Protección de borrador, duplicados y respuesta no confirmada con evidencia real. |
| **05 Ventas** | Turno, control de borrador, cantidades, FEFO, pagos y comprobante interno verificados. No cumple las etapas que dependen de un emisor autorizado o consulta externa. |
| **06 Caja** | Asignación operativa, fondo, apertura/cierre exacto y protección transaccional. |
| **07 Transferencias** | Registro, tránsito, recepción, cancelación válida y trazabilidad probados sin reaplicar stock. |
| **08 Reportar/exportar** | Cinco fuentes, filtros por tipo y archivos XLSX/PDF auténticos; muestras comparadas. |
| **09 Usuarios y accesos** | Cuentas y edición de concesiones de perfiles operativos; no hay roles arbitrarios ni escritura de perfiles globales para una instalación multiempresa. |
| **10 Negocio y sucursales** | Gestión operativa de sucursales/cajas y su asignación, con edición de negocio preaprovisionado. No crea un negocio nuevo desde la interfaz. |
| **11 Clientes** | Consulta/alta/edición local; la consulta externa opcional sigue pendiente. |

| Regla | Validación o límite después del cierre |
|---|---|
| **RN-01** | Un usuario tiene una sucursal y un rol; múltiples permisos por rol, edición de concesiones no cambia esas cardinalidades. |
| **RN-02** | Turnos abiertos únicos por caja/usuario y concurrencia con asignación/desasignación. |
| **RN-03** | Solo turno abierto habilita operación de venta. |
| **RN-04** | Líneas con cantidad positiva y precio válido; el catálogo preserva su validación más restrictiva. |
| **RN-05** | Existencias vendibles suficientes y revisión segura del borrador antes de registrar efectos. |
| **RN-06** | Pagos aplicados suman exactamente el total de la venta. |
| **RN-07** | Pago mixto y vuelto solo efectivo, verificación electrónica manual, sin pasarela. |
| **RN-08** | Pendientes recuperables/editables sin pagos ni descuento de existencias. |
| **RN-09** | Cancelar el borrador no escribe stock/pagos ni reabre el estado. |
| **RN-10** | Existencias únicas por producto y sucursal con apertura/inventario inicial auditables. |
| **RN-11** | Se controla y exige lote donde corresponde; inventario inicial y recepción pueden registrarlo. |
| **RN-12** | FEFO de lotes vigentes en ventas y movimientos trazables. |
| **RN-13** | Lote vencido no vendible; merma por vencimiento habilitada con motivo y evidencia. |
| **RN-14** | Conciliación de lotes y existencias; rechazo ante deriva no explicada. |
| **RN-15** | Mermas por vencimiento y rotura generan SALIDA y motivo, sin saldo negativo. |
| **RN-16** | Conteo físico registra diferencia en AJUSTE y evita repetir una previsualización obsoleta. |
| **RN-17** | Entrada pendiente sin cambio de existencias; confirmación aplica sus líneas. |
| **RN-18** | Lotes de entrada consistentes con producto/sucursal; promedio ponderado y diario real. |
| **RN-19** | Origen y destino distintos; autoridad por sucursal y negocio. |
| **RN-20** | Líneas positivas y lote de origen válido cuando aplica. |
| **RN-21** | PENDIENTE → EN_TRÁNSITO → RECIBIDA, cancelación solo cuando corresponde. |
| **RN-22** | Un efecto por etapa; costo calculado y persistido sin doble aplicación. |
| **RN-23** | Asociación de cliente cuando corresponda; clasificación local sin inferir RUC ambiguo. |
| **RN-24** | Comprobante lógico único por venta y consulta de su serie/número. |
| **RN-25** | Umbral de identificación codificado y RUC local para factura; no hay cotejo fiscal externo. |
| **RN-26** | IGV según afectación implementada; Amazonía no activa una exoneración automática. No se inventaron supuestos tributarios regionales. |
| **RN-27** | Solo cierra con efectivo exacto, sin ventas pendientes; no cuenta tarjeta ni vuelto. |
| **RN-28** | Acceso por rol y permiso, ámbito de negocio/sucursal, revocación efectiva y reglas de concesión. No se promete seguridad absoluta. |

## Delta de la validación de candidata

- **RF-04/CU-02:** las acciones y rutas de escritura del Catálogo corresponden a `catalog:write`; lectura y estado no interactivo permanecen con `catalog:read`. El rol de Almacenero no se amplió. Véase el caso Firefox de solo lectura y la diferencia de alcance del CU en `VALIDACION_CANDIDATA.md`.
- **RF-06/CU-03:** se retira el límite de 500 del visor dedicado; búsqueda por nombre/código/categoría y paginación cubren el ámbito de la sucursal asignada. Detalle/directo ya no depende de la página. En Reportes permanece el filtro de sucursal autorizada en la empresa. Inicio de Almacén conserva su muestra, no el visor completo.
- **RF-21/CU-10:** consultar/editar negocio provisionado, sin alta inicial operativa. Requiere decisión de alcance si el verbo «registrar» del informe exige esa alta en la interfaz.
- **RF-15, RF-20 y RN vinculadas:** el conflicto concurrente de código de caja devuelve 409 y no duplica; reportes ajusta la paginación a 320 en ambas lenguas. No se alteran las restricciones SQL ni las cardinalidades.
- **RF-22/RF-23:** no se acredita DNI/RUC externo ni SUNAT a partir de registros locales. Los estados del resto de RF, CU y RN se conservan en las matrices y su evidencia anterior.
