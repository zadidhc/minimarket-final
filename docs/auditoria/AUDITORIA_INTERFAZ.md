# Auditoría de interfaz y experiencia

El lote conserva los estilos Minimo Ártico, rutas, etiquetas visibles, campos, componentes y modales del proyecto. Único cambio accesible funcional: aria-label del botón de perfil móvil incluye las iniciales visibles, nombre y acción de cerrar sesión.

| Principio | Evidencia existente a revisar en ejecución |
|---|---|
| Prevención y recuperación de errores (Nielsen) | FormField y useFieldValidation: validación tras perder foco, feedback inline, foco al primer error al enviar; revisar cada formulario. |
| Control y libertad (Nielsen) | OperationDialog, ConfirmDialog y useBeforeUnload: advertencias, cancelar, guardar/descartar. |
| Consistencia (Nielsen) | ArticoButton, StatusBadge, StatusSwitch, SearchField, StatusFilter, ResponsiveFilters, FormActions. |
| Proximidad y región común (Gestalt) | Tarjetas de formularios, agrupación visual de filtros, líneas de productos y totales. |
| Figura-fondo (Gestalt) | Modales y fondos de diálogo; comprobar visibilidad y foco en desktop/móvil. |
| Accesibilidad | Semántica de formularios, nombre accesible, foco y navegación por teclado. |
| i18n / l10n | Diccionario EN, estrategias de moneda/número/fecha y zona de negocio; no convertir el importe persistido. |

## Límites y verificación
Se ejecutaron las pruebas de formularios e i18n y el build. No se pudo lanzar Chromium en este entorno (binario de Playwright ausente) ni ejecutar axe-core (dependencia no disponible). No afirmar un nivel WCAG certificado ni reproducir el resultado de la otra IA como si perteneciera a este parche. Las capturas de prototipo y evidencias previas no sustituyen pruebas del código actualizado.

Verificar manualmente en Windows: login y perfil móvil (320, 390 y escritorio), teclado/escape, lectura del nombre de perfil, formularios de usuarios/sucursales/productos, mensajes en español/inglés y cierre de sesión. Mantener los componentes existentes en nuevos módulos.
