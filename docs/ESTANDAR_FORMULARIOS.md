# Estándar de formularios — Mínimo Ártico

Los formularios de creación y edición de usuarios, sucursales y productos se muestran como páginas con URL propia; Negocio es una página de configuración. Entradas conserva el flujo de dos pasos. El inicio de sesión y la preferencia de moneda conservan sus superficies específicas, pero usan el mismo componente de campo.

## Componentes compartidos
- `FormPage`: título, descripción, regreso al listado y foco al entrar.
- `FormField`: etiqueta, obligatoriedad, ayuda contextual, control y un solo mensaje debajo del campo. El error sustituye la ayuda en línea y se asocia mediante `aria-describedby`.
- `FormActions`: acciones de guardado y cancelación; en móvil se apilan. Los estados de carga evitan dobles envíos.
- `useFieldValidation`: valida al perder el foco, actualiza los campos visitados y al enviar enfoca el primer inválido. Cada módulo mantiene sus reglas de negocio.
- `OperationDialog`: confirmaciones, advertencias y operaciones destructivas con las variantes ya establecidas.
- `useBeforeUnload`: protege cambios pendientes al navegar desde el menú o cerrar/recargar la pestaña.

La cuadrícula usa dos columnas en escritorio y una en móvil. Los mensajes se internacionalizan con el diccionario existente. El estado se cambia mediante el interruptor y la eliminación mantiene sus restricciones.

El régimen es un dato del negocio; la sucursal hereda ese valor y registra su configuración tributaria específica. No se concede ni verifica una exoneración desde la interfaz.

## Comprobación
Desde `frontend`, ejecutar `npm run build`, `npm run test:forms` y `npm run test:i18n`.
Las pruebas cubren reglas de formato, rutas y prioridad de la retroalimentación, además de las plantillas de diálogo. También deben comprobarse manualmente los flujos completos con teclado, los mensajes, las rutas directas, la navegación con cambios sin guardar y las vistas en escritorio y móvil. No constituye certificación de accesibilidad.
