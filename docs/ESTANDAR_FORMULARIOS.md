# Estándar de formularios — Mínimo Ártico

Los formularios de creación y edición de usuarios, sucursales y productos se muestran como páginas con URL propia; Negocio es una página de configuración. Los detalles de consulta también se abren en páginas con URL propia, no como paneles agregados al final del listado. Entradas conserva el flujo de dos pasos, ambos con el encabezado reutilizable. Los modales se reservan para confirmaciones y advertencias. El inicio de sesión y la preferencia de moneda conservan sus superficies específicas, pero usan el mismo componente de campo.

## Componentes compartidos
- `FormPage`: título, descripción, regreso al listado y foco al entrar.
- `FormField`: etiqueta, obligatoriedad, ayuda contextual, control y un solo mensaje debajo del campo. El error sustituye la ayuda en línea y se asocia mediante `aria-describedby`.
- `FormActions`: acciones de guardado y cancelación; en móvil se apilan. Los estados de carga evitan dobles envíos.
- `useFieldValidation`: valida al perder el foco, actualiza los campos visitados y al enviar enfoca el primer inválido. Cada módulo mantiene sus reglas de negocio.
- `OperationDialog`: confirmaciones, advertencias y operaciones destructivas con las variantes ya establecidas.
- `useBeforeUnload`: protege cambios pendientes al navegar desde el menú o cerrar/recargar la pestaña.

La cuadrícula usa dos columnas en escritorio y una en móvil. Los mensajes se internacionalizan con el diccionario existente. El estado se cambia mediante el interruptor y la eliminación mantiene sus restricciones.

El régimen es un dato del negocio; la sucursal hereda ese valor y registra su configuración tributaria específica. No se concede ni verifica una exoneración desde la interfaz.

## Catálogo y operación por rol
- `ProductIdentity`, `ProductPhoto` y `ProductPrice` se comparten entre el catálogo del administrador, el catálogo de almacén, la consulta de precios y la selección de productos del cajero. Cada rol conserva su autorización; consultar no permite editar ni eliminar.
- Almacén: `/inventario/detalle/:id` y `/precios/detalle/:id` son páginas de solo lectura. La sucursal de inventario se determina en el servidor desde la sesión.
- Caja: `/ventas/nueva` presenta el primer paso del POS. Se descartan el cotizador y la copia al portapapeles. Agregar usa la acción primaria, quitar permite deshacer la última retirada y vaciar requiere confirmación. El subtotal bruto, descuento por promociones y total comparten el cálculo en céntimos. El cobro, inventario disponible para venta, turnos, comprobantes e IGV desglosado todavía no están implementados; no debe documentarse como una venta registrada.
- No se cambian las reglas de datos ni los permisos del backend. Las recepciones mantienen sus operaciones transaccionales existentes.

## Comprobación
Desde `frontend`, ejecutar `npm run build`, `npm run test:forms`, `npm run test:i18n` y `npm run test:sale-selection`.
Las pruebas cubren reglas de formato, rutas y prioridad de la retroalimentación, además de las plantillas de diálogo. También deben comprobarse manualmente los flujos completos con teclado, los mensajes, las rutas directas, la navegación con cambios sin guardar y las vistas en escritorio y móvil. No constituye certificación de accesibilidad.
