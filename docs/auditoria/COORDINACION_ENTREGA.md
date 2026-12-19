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
