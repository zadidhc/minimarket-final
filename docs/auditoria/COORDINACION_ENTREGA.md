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
