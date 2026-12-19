# Inventario de evidencias para la versión definitiva

Plan de captura, no evidencia de ejecución. Base de planificación: `726a551`. Reemplazar el SHA por el **validado y congelado** antes de capturar. No usar la imagen de referencia de mensajes como evidencia del sistema.

## Cobertura por rol

| ID | Rol | Pantalla o estado que se deberá capturar | Qué debe probar |
|---|---|---|---|
| A01 | Administrador | Panel, filtros global y por sucursal, alertas de mínimo/lote | Cambia la consulta al cambiar la sucursal; tarjeta y tabla muestran el alcance correcto |
| A02 | Administrador | Catálogo: lista, búsqueda, alta y edición de producto | Código interno y código de barras separados; categoría, unidad, precio, impuestos, lote y estado |
| A03 | Administrador; Almacenero | Categorías: lista, alta y edición | Prefijo estable; el código histórico no cambia al renombrar |
| A04 | Administrador | Usuarios: búsqueda, filtro real de sucursal, alta/edición/estado | Rol y sucursal; sin contraseñas, tokens ni datos reales |
| A05 | Administrador | Roles y permisos: lectura, edición, confirmación y resultado | Cambia una concesión autorizada; nueva sesión muestra el acceso efectivo |
| A06 | Administrador | Sucursales: lista, alta y edición; Negocio: datos configurados y edición | Navegación, contexto global, validaciones y persistencia; logo de prueba |
| A07 | Administrador | Cajas: lista/filtro, alta/edición y asignación de cajero | Caja queda disponible al cajero de su sucursal; restricción de turno vigente |
| A08 | Administrador; Almacenero | Proveedores: búsqueda, alta y edición | Validación local y persistencia; no presentar DNI/RUC como verificación externa |
| A09 | Administrador; Cajero con permiso | Clientes: búsqueda, alta y edición | Formulario por tipo de documento y compatibilidad del cliente en la venta |
| A10 | Administrador | Reportes: ventas, caja, inventario, recepciones y transferencias | Selección de filtros según tipo, estado vacío, tabla; abrir cada XLSX y PDF y cotejar cifras/filtros con la pantalla |
| W01 | Almacenero | Inicio y avisos operativos, catálogo de consulta y detalle | Navegación real, permiso asignado y estado visible sin depender del color |
| W02 | Almacenero; Administrador autorizado | Existencias, detalle por producto, historial, lote y stock mínimo | Ámbito de sucursal; cantidad persistida y límites de lote; verificar búsqueda más allá de la primera página |
| W03 | Almacenero; Administrador autorizado | Inventario: saldo inicial, vista previa de conteo, confirmación y merma | Confirmación explícita, existencias antes/después, razón de merma y movimiento |
| W04 | Almacenero | Recepción: lista, nueva, borrador, detalle, confirmar y anular | Sin lote y con lote; el borrador no mueve stock; al confirmar se guardan stock, lote, costo y movimiento; recarga y anulación |
| W05 | Almacenero; Administrador | Transferencias: lista/detalle según actor, origen y destino | Despacho en origen y recepción autorizada en destino; estados, lotes y saldos ambos lados, sin confirmar dos veces |
| C01 | Cajero | Turnos: sin sesión de caja, apertura, turno activo, arqueo y cierre | Caja asignada, apertura y saldo persistidos; diferencia entre esperado y contado según regla real |
| C02 | Cajero | POS: catálogo/búsqueda, carrito, revisión, pagos y comprobante interno | Venta FEFO; pagos mixtos, vuelto, impuestos, stock descontado, número/comprobante y recarga; no confundir con emisión SUNAT |
| C03 | Cajero | Consulta de precios y detalle | Búsqueda, precio efectivo y datos del producto bajo permiso de lectura |
| X01 | Sin sesión; cada rol | Iniciar sesión, error de campo y de credencial, cerrar sesión; sesión vencida | Mensaje recuperable, no datos sensibles; el token expirado no puede operar |
| X02 | Roles afectados | Desconexión antes del envío y pérdida de confirmación | El aviso diferencia sin conexión de resultado incierto; no se repite una escritura; confirmar éxito con lectura del servidor |

## Evidencias transversales: reutilizar la misma figura si prueba más de un criterio

| ID | Tema | Captura prevista y condición |
|---|---|---|
| D01 | Guía de estilo | Paleta y tipografía tomadas de tokens reales, botones y foco, campos y error, tabla/tarjeta, estados, encabezado asignado/global/filtrable y selector de idioma; mencionar dónde se aplican |
| D02 | Gestalt | Proximidad de campos y errores; similitud de acciones; región común en paneles; figura/fondo en diálogo; continuidad visual en etapas de recepción o venta |
| D03 | Nielsen 1–5 | Visibilidad del estado (recepción), lenguaje del usuario (Caja/Código interno), control y libertad (Escape/cancelar), consistencia (encabezados/botones), prevención (falta de stock antes de confirmar) |
| D04 | Nielsen 6–10 | Reconocer (opciones identificadas), eficiencia (búsqueda/filtros/teclado), diseño minimalista (revisión de venta), recuperar del error (campo y siguiente paso), ayuda (contextual si existe; documentar lagunas) |
| D05 | Accesibilidad | Contraste medido por par de color y estado; foco recorriendo menú y diálogo; Escape y retorno; error vinculado al campo; estado comunicado sin solo color. Para anuncio accesible, conservar una nota de prueba de NVDA, no inferir el anuncio de un PNG |
| D06 | Internacionalización | Misma sesión/pantalla en ES/EN: selector, títulos, filtros, vacío, errores, confirmación, fecha y monto regional; PEN transaccional y referencia monetaria claramente diferenciados |
| D07 | Responsividad | Misma ruta reproducida en 1440×1000, 768×1024, 1024×768, 390×844 y en 320×844 como control estrecho; escoger POS, recepción, tabla de reportes y diálogo. Para 200% nativo: prueba aparte en Windows, no equivale a reducir viewport |
| D08 | Estado vacío, carga y errores | Capturar una búsqueda sin resultados que pueda limpiarse, una carga real controlada sin congelar el estado, una validación recuperable y un éxito confirmado. Restablecer conexión antes de casos normales |

## Protocolo y manifiesto

- Usar cuentas y datos de prueba persistidos en PostgreSQL aislado. Guardar IDs sintéticos y valores antes/después; no usar datos de compra, nombre, DNI/RUC, credenciales ni URLs privadas reales. Para cotejo SQL seleccionar columnas de negocio, no tablas completas.
- Navegador al 100% inicial. PNG original sin recortar, preferentemente DPR 2 cuando sea compatible (p. ej., 1440×1000 CSS produce 2880×2000 píxeles físicos). Si el entorno no permite DPR 2, registrar el observado. Copias anotadas separadas; no editar el original.
- Propuesta de ruta: `originales/<rol>/<modulo>/<dispositivo>/<idioma>/<caso>-<paso>.png` y la misma estructura bajo `anotadas/`. Guardar XLSX/PDF de prueba en `exportaciones/`, no reemplazarlos por capturas.
- Una fila de manifiesto por evidencia. Campos: `id;archivo;sha;navegador;version;rol;requisito;caso;paso;idioma;sucursal;ancho_css;alto_css;dpr;zoom;ancho_png;alto_png;fecha;id_ficticio;esperado;observado;caption;original_id`. Dejar el campo vacío si no aplica; no completar con supuestos.
- Pie sugerido: «Figura [n]. [Acción/estado] en [módulo], [rol] ([idioma], [dispositivo]). [Qué se observa y qué verificación lo respalda]. Fuente: elaboración propia, SHA [hash].»
- Capturar solo al aprobar la versión. Si un defecto impide una figura, registrar el defecto y no sustituirlo por un prototipo presentado como software.
