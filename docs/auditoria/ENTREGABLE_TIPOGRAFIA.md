# Entregable 2: tipografía reutilizable

Base de comparación: bee6348. La escala de Stitch existente en artico.css pasa a rem y se conserva en @theme static. typography.css asigna los tokens a los componentes compartidos. Se retiran declaraciones de tamaño/peso/interlineado duplicadas en las reglas de tablas, títulos, filtros y códigos. No se cambian paleta, arquitectura, rutas, operaciones ni datos. El tamaño raíz respeta las preferencias del navegador; no se usa zoom ni transformaciones para reducir la interfaz.

Objetivos: texto/tablas 16/24 px; etiquetas 14/18 px; códigos 14/20 px; títulos de escritorio 28/34 px. Los estados mantienen 12/16 px. Los tamaños son relativos a la preferencia raíz. Los controles y layouts existentes conservan sus breakpoints. El ajuste es incremental: otros tamaños específicos de KPI, iconos y componentes siguen siendo responsabilidad de su layout.

Pendiente de verificar con navegador: comparación Usuarios/Catálogo a 1440, 768 y 390 px, zoom 100 %, ampliación a 200 %, navegación de selector con teclado, contraste y WCAG 2.1 AA. No se declara conformidad completa hasta verificar.

## Integración con la verificación visual de Dot

Se incorpora el trabajo de `2507d52`: manejo del foco y cierre mediante Tab/Shift+Tab, prueba Chromium, clases semánticas de Usuario/Catálogo y código monoespaciado en tarjetas móviles. Sus reglas de tipografía se expresan mediante los tokens comunes de `typography.css`, no se copian las declaraciones duplicadas al final de minimo-artico-unified.css. Se añade Catálogo a la navegación rápida móvil para que tenga indicador de sección activa. Las capturas de Dot son evidencia de 2507d52, no de esta integración. Esta versión requiere nueva verificación visual. La prueba `npm run test:browser` se conserva como ejecución independiente, aún no incluida en Actions.
