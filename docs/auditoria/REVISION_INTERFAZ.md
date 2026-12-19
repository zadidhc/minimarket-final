# Revisión de interfaz Ártico

**Punto de partida:** `41e2fe0225d30bced5f195a78a996ff367094070`. Revisión del software ejecutado con Vite, API y PostgreSQL 18.6 aislado, esquema y datos demo del repositorio. No se usaron prototipos como evidencia; no se modificaron datos de producción ni se generaron capturas finales.

## Alcance y cómo repetir

- Perfiles: administrador, almacenero y cajero. Idiomas: español e inglés; se usa el selector de la interfaz. Las razones sociales, identificadores, nombres propios y otros datos de negocio conservan el valor original.
- Tamaños CSS a escala inicial 100%: 1440×1000, tableta vertical 768×1024, tableta horizontal 1024×768, 390×844 y 320×844. DPR 2 es densidad de renderizado, no zoom. Se midió desbordamiento de toda la página y no se contabiliza como tal la tabla que se desplaza dentro de una región propia.
- Administrador: panel, catálogo/alta, usuarios/alta, roles, sucursales/alta, negocio, cajas y reportes, proveedores/alta, transferencias, clientes/alta. Almacenero: inicio, existencias, entradas/alta, precios, proveedores/alta y transferencias. Cajero: punto de venta, turno de caja, precios y clientes/alta.
- Para repetir con la aplicación habitual, iniciar PostgreSQL y el backend con los datos demo que indica el README, arrancar Vite, entrar con cada cuenta y ejecutar el recorrido de rutas y tamaños; activar English desde el encabezado y repetir. Para revisar reflujo, comparar `document.documentElement.scrollWidth` con `innerWidth` tras cargar el contenido y comprobar que el contenido indispensable se alcanza. Para teclado: Tab / Shift+Tab, Enter, Escape, flechas en el selector de idioma. Ejecutar axe en cada estado representativo, no solamente en la página de inicio.

Para reproducir el recorrido automatizado desde `frontend/`, instalar con `npm ci` y `npx playwright install chromium firefox webkit`. Con la aplicación de prueba levantada, configurar `MINIMARKET_BROWSER_URL`, `DEV_SEED_PASSWORD` (la clave demo local, no de producción), `MINIMARKET_BROWSER_ENGINE` (`chromium`, `firefox` o `webkit`) y, para el escaneo, `MINIMARKET_AXE_PATH` apuntando a un `axe.min.js` local. Ejecutar `npm run test:workspace` una vez por motor. Para aislar la nueva regresión, usar `node --test --test-name-pattern 'mobile workspace keeps' tests/workspace.browser.mjs`.

## Gestalt: evaluación del diseño existente

| Principio | Ejemplo en la aplicación | Juicio / riesgo |
|---|---|---|
| Proximidad | En formulario un rótulo, control y error componen la misma unidad; en caja saldo esperado y contado aparecen dentro del mismo panel. | Mantener el error junto a su campo; el aviso general no sustituye al aviso en el campo. |
| Semejanza | Acciones, filtros, estados y campos repiten patrones Ártico; `ArticoButton`, `StatusBadge` y `FormField` evitan cambiar el significado del mismo aspecto entre módulos. | Los estados conservan texto además del color. No confundir color de acción principal con estado confirmado. |
| Región común | Tarjetas separan parámetros de sucursal / documento, productos y total; el panel de caja separa estado actual de abrir/cerrar turno. | Válido también en una columna móvil; el borde es un apoyo, no la única señal. |
| Figura–fondo | Los diálogos nativos atenúan el fondo y aíslan confirmar/cancelar. | Validar orden de foco y retorno al control de apertura, no solo el sombreado. |
| Continuidad | Recepción mantiene Registro → Revisión → Confirmación; el contexto superior acompaña el cambio de recorrido. | La confirmación debe explicar el punto en el que cambian existencias; no debe depender de ver el paso siguiente. |

## Diez heurísticas de Nielsen

Referencia: [Nielsen Norman Group](https://www.nngroup.com/articles/ten-usability-heuristics/).

| Heurística | Ejemplo y consecuencia |
|---|---|
| 1. Visibilidad del estado | Se distingue el turno sin abrir del abierto y recepción borrador de confirmada; el estado de carga/error no reemplaza indefinidamente la vista. |
| 2. Correspondencia con el mundo real | “Sucursal”, “Lote” y “Efectivo contado (PEN)” siguen el lenguaje del minimarket. “Código interno” no es “Código de barras”. |
| 3. Control y libertad | Escape o Cancelar salen del diálogo sin ejecutar la operación. Guardar borrador y confirmar entrada no son el mismo paso. |
| 4. Consistencia y estándares | Botones, filtros y formularios reutilizan componentes; la sucursal asignada es de lectura y no aparenta ser un filtro. |
| 5. Prevención de errores | POS requiere turno abierto para operar; en recepción los productos con vencimiento exigen lote y fecha. |
| 6. Reconocimiento antes que recuerdo | Etiquetas visibles y ayudas contextuales explican RUC y campos del documento; nombre, código y lote visibles evitan memorizar identificadores. |
| 7. Flexibilidad y eficiencia | Búsqueda de catálogo y acceso rápido inferior móvil; teclado para menú y selector sin depender del puntero. |
| 8. Diseño estético y minimalista | Persiste el orden título → estado/contexto → registro o tabla; los filtros secundarios se abren aparte en móvil. |
| 9. Reconocer, diagnosticar y recuperarse de errores | Mensajes orientan al dato que falta y el foco debe llevar al primer error; los estados de API ofrecen reintentos donde corresponde. |
| 10. Ayuda y documentación | Botones de información de campo explican proveedor/documento; el README permite levantar el entorno. No equivale a manual operativo de cada módulo. |

## Accesibilidad: interpretación

- Objetivo contractual: [WCAG 2.1 A/AA](https://www.w3.org/TR/WCAG21/). Muestreo de: contraste de texto y controles (1.4.3/1.4.11), teclado y orden/foco visible (2.1.1/2.4.3/2.4.7), nombre/rol/valor (4.1.2), mensajes de error/estado (3.3.1/4.1.3) y reflujo (1.4.10). El escaneo incluyó también reglas A/AA posteriores como revisión complementaria; no certifica conformidad.
- Meta táctil de diseño: **44×44 CSS px**. En WCAG 2.2 el [criterio AA 2.5.8](https://www.w3.org/TR/WCAG22/#target-size-minimum) usa **24×24 CSS px** con excepciones (por ejemplo, separación), no 44 px; 44×44 corresponde al objetivo ampliado del [criterio 2.5.5 AAA de WCAG 2.1](https://www.w3.org/TR/WCAG21/#target-size), con sus propias excepciones. Un botón de 28 px necesita evaluación de consistencia táctil, pero no es automáticamente un incumplimiento AA.

## Resultados verificados en ejecución

La matriz amplia corresponde a la rama de revisión de interfaz partiendo de `41e2fe0`; el arreglo de foco y objetivos táctiles se conserva en `91a6636`. Las revalidaciones integradas se registran aparte por SHA.

- **Chromium 158.0.8127.0:** 291 combinaciones previstas de página/rol/idioma/tamaño (incluye login de administración). 287 terminaron en el recorrido largo; 4 medidas de Transferencias en inglés para almacén se interrumpieron por caída del renderizador. Una repetición aislada de Transferencias completó sus 10 combinaciones ES/EN después de los ajustes. No hubo excedente horizontal del documento ni escala inicial distinta de 1 en las mediciones válidas. Encabezados y selector de idioma se verificaron en los tres perfiles.
- **Firefox 153.0:** 291/291 combinaciones completas, sin excedente de ancho, escala distinta de 1 ni desvíos de ruta en el recorrido. En los tres perfiles se verificaron End y Escape en idioma, foco inicial y ciclo de foco del menú, y retorno al disparador al cerrarlo.
- **WebKit 26.5:** 291/291 combinaciones completas en el recorrido serial, sin excedente de ancho ni desvíos de ruta. La repetición dirigida añadió 90 observaciones válidas en caja y almacén. Se revisaron las mismas interacciones de teclado de idioma y menú en los tres perfiles. Un intento concurrente previo cayó en el entorno y se descartó como evidencia de fallo funcional. No equivale a Safari.
- **Contraste puntual en Chromium:** los estilos calculados del estado activo de navegación y de la acción primaria del Catálogo dieron **8,33:1** (texto `#0F172A`, fondo `#38BDF8`). No se extrapola a todos los colores, estados y pares fondo/primer plano.
- **axe-core 4.14.1 en Chromium:** 36 análisis en el recorrido y 3 en la repetición (etiquetas WCAG A/AA hasta 2.2); sin infracciones automáticas en la muestra, que incluye formularios de Productos, Proveedores, Clientes y Recepción, además de POS, turno de caja y Transferencias. No equivale a analizar todos los estados ni comprobar anuncios de lector.
- **Formularios y diálogos (Chromium con datos demo, a 390 px):** alta vacía de producto, usuario, sucursal, proveedor y cliente mostró mensajes y dirigió el foco al primer campo inválido. Caja rechazó importe vacío y enfocó el campo; su confirmación enfocó Cancelar, Escape devolvió el foco a “Revisar apertura” y la apertura confirmada quedó visible como “Turno abierto”. No se verificó la totalidad de variantes/errores ni cada diálogo en ambos idiomas.

## Correcciones de esta revisión

| Hallazgo y forma de reproducir | Cambio / verificación |
|---|---|
| A 320 px, con teclado en administración, abrir **Más** y pulsar Enter en **Proveedores**. La página cambiaba, pero el foco volvía al botón del menú anterior en vez de al contenido de destino. | Cuando cambia la ruta, el foco queda en el contenido nuevo; al cerrar con Escape se restaura el botón invocador. La prueba de regresión falló antes del ajuste y pasó después en Chromium con PostgreSQL real. Relacionado con 2.4.3 (orden del foco). |
| En el formulario móvil del catálogo, los botones de ayuda medían 28×28; inicio y perfil, 40×40. | Se amplió el área accionable a 44×44 px sin agrandar el pictograma de ayuda. La prueba verifica dimensiones, apertura y cierre por Escape, y retorno del foco. Es una mejora del objetivo táctil, no una infracción AA deducida por medir menos de 44. |
| El recorrido anterior no comprobaba alto exacto ni tableta horizontal. | `test:workspace` ahora comprueba las cinco geometrías, escala inicial, rutas principales/nuevas de los tres perfiles y navegación móvil por teclado. |

El build y las 26 pruebas frontend unitarias de formularios, localización y selección de venta pasaron en la rama de interfaz. Tras integrar el caso CSV, fueron 27; se corrigió una importación no utilizada de Transferencias para que la comprobación estricta también pase. Vite conserva un aviso por el tamaño del bundle principal (~510 kB minificados), no un fallo de carga.

## Límites

No se verificó Safari real, dispositivo físico, lector de pantalla, zoom nativo del navegador ni combinaciones exhaustivas de datos/estados. Chromium, Firefox y WebKit corresponden a motores en Linux headless. La equivalencia de un viewport CSS de 320 px no sustituye una prueba de zoom nativo y VoiceOver/NVDA. La revisión no certifica conformidad WCAG. En producción se deben verificar también estados y contenidos de tamaño extremo, mensajes del servidor no previstos, pérdida de conexión, contraste manual en todos los estados y el flujo de teclado con tecnología de asistencia real.
