# Coordinación de la entrega

## Responsabilidades

- Chat de implementación: integración de código, arquitectura, estilos reutilizables, corrección de defectos y CI. No fusionar a main sin verificar los criterios de aceptación.
- Dot: ejecución real en PostgreSQL aislado, pruebas de navegador, evidencia visual original y anotada, accesibilidad, y registro de hallazgos. Solo lectura del repositorio salvo acuerdo explícito.
- Zadid: revisión del resultado visual y coordinación de la entrega académica.

## Evidencia disponible y alcance

- Base main 29bf5f2: CI anterior aprobada.
- Recepción bee6348: ejecución 50527282305, 76 pruebas de backend aprobadas, incluidas pruebas PostgreSQL de lote y movimiento.
- Dot reportó PostgreSQL 18.6, 12 PNG y verificaciones de idioma en 2507d52. Se deben adjuntar sus originales antes de usar como evidencia documental.
- La rama integrada feat/estilos-artico-reutilizables reúne ambos avances; no reutilizar las capturas anteriores como si correspondieran a su nuevo commit.

## Próximas verificaciones

1. Recepción con/sin lote, borrador, confirmación, persistencia, anulación y doble confirmación.
2. Usuarios y Catálogo en escritorio 1440×1000, tablet 768 y móvil 390 CSS px, zoom 100%, DPR 2. Verificar también 320 px y ampliación de texto al 200%.
3. Selector de idioma, teclado/foco, contraste y reflujo. Axe es complementario; no prueba conformidad total WCAG 2.1 AA.
4. Inventario de pantallas funcionales frente a datos demostrativos y operaciones no implementadas (incluido cobro POS).
5. Informe: guía de estilo, accesibilidad, localización, responsividad, integración/calidad, prueba de concepto, conclusiones y anexos.

## Formato de reporte

Commit exacto; entorno; caso y resultado observado; evidencia PNG sin pérdida; criterio o requisito; incidencia reproducible; estado pendiente/aprobado. Conservar las imágenes anotadas separadas de los originales.

## Validación de recepción reportada por Dot (19/12/2026)

Commit probado: bee6348. Entorno informado: Chromium y PostgreSQL 18.6 aislado. Recepción sin lote: stock 10 → 10 (borrador) → 15 (confirmada); costo promedio S/ 4 → S/ 5. Recepción con lote: stock 8 → 8 → 12; costo promedio S/ 3 → S/ 4; saldo del lote 0 → 4. Un movimiento por confirmación; persistencia tras recarga, anulación sin modificación de stock, doble confirmación HTTP 409. Reporta 17 pruebas del repositorio y 11 comprobaciones HTTP/SQL adicionales; Word con nueve figuras y ZIP con 44 PNG originales. Estos archivos todavía deben incorporarse al expediente de evidencias; no atribuirlos al commit integrado.

Hallazgos: desbordamiento de 15 px en el indicador de pasos a 320 px; código de lote y fecha contiguos en revisión y detalle. Se ajusta el indicador para apilar sus pasos en pantallas estrechas y se reutiliza una celda BatchCell con código y fecha separados. Pendiente de revalidación en navegador; no se afirma que el hallazgo esté cerrado todavía. CI del commit integrado 305a666: ejecución 50529732321, éxito.

**Política de evidencias:** conservar las capturas históricas y dejar de producir paquetes extensos por cada modificación. Durante la estabilización, hacer pruebas puntuales con registros y capturas solo si documentan un defecto. Tras congelar una versión candidata, tomar las capturas finales y registrar su SHA exacto. En paralelo, inventariar módulos operativos y limitaciones del POS, y redactar el informe con resultados comprobados.

## Estabilización de entrega · 19/12/2026

Base integrada: `094ad7636b303466735a48fece47b40662502942`. Las correcciones se agrupan en la rama local `fix/estabilizacion-entrega`, sin fusionar a `main`. El cierre académico sigue por separado. No se regeneran capturas finales hasta que se apruebe y congele el SHA de entrega.

| Entregable | Correcciones | Validación |
| --- | --- | --- |
| Recepción y teclado | Contenedores de tabla con nombre, foco y contorno explícitos solo cuando existe desplazamiento horizontal. La transición de stock y costo comunica el cambio mediante texto accesible y deja la flecha decorativa fuera del árbol accesible. No se modificaron almacén, lotes ni sus reglas de negocio. | Chromium con PostgreSQL real: Tab y flechas en Revisión y Detalle a 390 px; sin paradas de tabulación adicionales a 1440 px. A 320 px se conservaron el ancho de documento de 320 px y la separación de 4 px entre lote y fecha. Cambio de stock perceptible en ES/EN; axe no notificó infracciones en la muestra y dejó elementos de contraste por revisar. |
| Administración, tipografía e idioma | Selección de roles expuesta con `aria-pressed` y panel asociado. Usuarios traduce el subtítulo; roles y permisos distinguen singular y plural. Los códigos de Catálogo y Usuarios reutilizan el token mono. Se muestran mensajes de vacío sin tabla semántica sin filas. | Inicio de sesión de administrador con PostgreSQL, selección por teclado, EN y estados vacíos de Dashboard/Reportes; Caja con filas mantiene la tabla y sus encabezados. Códigos 14/20 px en 1440, 768, 390 y 320 px; simulación de texto raíz al 200 % en escritorio: 28/40 px sin desborde de página. Axe: sin infracciones ni comprobaciones incompletas en los tres estados revisados. |
| Preparación de venta | Se identifica como preparación y total estimado; se comunica el agregado cerca de la acción y se ofrece acceso al carrito. Catálogo y carrito comparten la regla de límite e informan cuándo el aumento no procede. No se habilitó un cobro simulado ni se modificaron reglas de precios o promociones. | Chromium con PostgreSQL real a 390/320/1440 px: el acceso al carrito con cantidad queda visible junto a Agregar a 390 px, sin salto de desplazamiento ni pérdida de foco. El acceso enfoca el encabezado del carrito; el límite y las cantidades inválidas bloquean ambos controles. Cambiar cantidad manualmente no vuelve a anunciar un agregado; el cobro sigue deshabilitado en ES/EN. |
| Alcance y coordinación | README corregido: recepción con/sin lote, diferencias entre preparación, consultas y operaciones pendientes; el CSV/PDF no se presenta como emisión de comprobantes. | Contraste con rutas, adaptadores y pantallas verificadas. Los datos ficticios son semillas de PostgreSQL, no respuestas simuladas de la interfaz. |

Pruebas: 76 de backend aprobadas, incluidas cinco de recepción transaccional con una base PostgreSQL 18.6 aislada. Frontend: compilación, 9 de formularios, 10 de localización, 6 de selección de venta. Selector de idioma: regresión en Chromium a 1440, 768 y 390 px. Las verificaciones de usuario probaron los tres roles con la API real; no se ejecutó una venta ni se emitió comprobante. Se preservaron los lockfiles, el DDL y los módulos del servidor.

### Pendientes que no son operaciones implementadas

- POS: reserva o disponibilidad de stock en venta, cobro, venta definitiva, apertura/cierre operativo de turno y emisión de comprobantes. La preparación de venta se mantiene local y su botón de cobro continúa deshabilitado.
- Almacén: las transferencias y la gestión independiente de proveedores no tienen flujo completo.
- Las vistas consultivas de Roles, Cajas y Reportes no constituyen editores de permisos, turnos o comprobantes. Los PDF de consulta dependen de la impresión del navegador.
- Revisar con otro motor, zoom nativo y lector de pantalla, y completar contraste de estados/controladores que el análisis automatizado no pudo resolver. No se declara conformidad global WCAG 2.1 AA.
- Conservar historial de capturas por commit; solo después de aprobar el candidato definitivo, repetir evidencias y actualizar el informe. No fusionar a `main` con base solo en esta pasada.
