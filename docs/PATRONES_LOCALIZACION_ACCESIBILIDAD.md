# Patrones de diseño, localización y accesibilidad — Minimarket Ártico

## 1. Instalación (parche incremental)
Este paquete se aplica sobre el proyecto que ya recibió la actualización Ártico ES/EN, negocio y sucursales. Contiene únicamente los archivos cambiados; no reemplaza el DDL, datos, volúmenes ni migraciones. Antes de extraer, verificar `git status` y guardar los cambios locales. Extraer manteniendo `frontend/` y `docs/` en la raíz del repositorio. Desde PowerShell, con Docker Desktop abierto:

```powershell
docker compose up -d --build frontend
docker compose exec frontend npm run test:i18n
docker compose exec frontend npm run build
```

Abrir http://localhost:5173/reportes con sesión administrativa. Recargar con Ctrl+F5. No ejecutar `docker compose down -v` (borra datos).

## 2. Patrones implementados y cómo defenderlos
| Patrón / técnica | Archivo o clase | Justificación |
|---|---|---|
| Strategy (GoF, comportamiento) | `frontend/src/i18n/LocaleFormattingStrategy.ts`: interfaz `LocaleFormattingStrategy`, estrategias `SpanishPeruFormattingStrategy` y `EnglishUSFormattingStrategy`, contexto `LocalizationService` | Intercambia los algoritmos de presentación regional sin cambiar los componentes, el monto o las reglas del negocio. |
| Repository | `backend/src/modules/catalog/application/ports/CatalogRepository.ts`; `CatalogService.ts` en `application/use-cases` | La aplicación accede al catálogo mediante el contrato de persistencia, no mediante Prisma directamente. |
| Adapter (arquitectura de puertos/adaptadores) | `PrismaCatalogRepository.ts` y `MemoryCatalogRepository.ts` en `modules/catalog/infrastructure/persistence` | Dos implementaciones de la misma interfaz adaptan PostgreSQL/Prisma y memoria. No afirmar que el ORM reemplaza toda consulta SQL: los reportes de gestión sí ejecutan consultas SQL explícitas en su adaptador. |
| Fábrica simple / composición (no Factory Method GoF) | `LocaleStrategyFactory.create(locale)`; `backend/src/config/catalogContainer.ts` | Centraliza la elección de estrategia o repositorio según idioma o variable PERSISTENCE. |
| Instancia compartida (similar a Singleton, por proceso y URL configurada) | `backend/src/shared/infrastructure/prisma/prismaClient.ts` | Reutiliza PrismaClient y su pool en el caso habitual de una URL; no es un Singleton estricto que impida cualquier instancia. |

### Guion de demostración
1. Mostrar la interfaz TypeScript LocaleFormattingStrategy.
2. Mostrar las dos clases concretas y LocalizationService.setStrategy. En `frontend/src/i18n/index.ts`, setLocale llama a la fábrica y cambia la estrategia del contexto.
3. Abrir Reportes, cambiar ES → EN: los textos y fechas se actualizan. Abrir el selector PEN/USD, introducir una tasa manual y aplicar USD. La conversión es referencial y se conserva el importe contable en PEN. Para demostrar, usar 3.50 PEN/USD como tasa hipotética (no cotización actual): S/ 94.00 → ≈ USD 26.86.
4. Mostrar CatalogRepository y el constructor de CatalogService. Luego abrir PrismaCatalogRepository y MemoryCatalogRepository, y catalogContainer.ts. Las dependencias apuntan a un contrato; el cambio de persistencia no requiere reescribir los casos de uso de catálogo.
5. No afirmar que el modo memoria implementa todo el sistema: los módulos administrativos de organización/reportes necesitan PostgreSQL.

## 3. Internacionalización y localización
- **i18n:** diseño que permite diversos idiomas y regiones sin reescribir toda la interfaz: diccionario, estrategia, catálogo de traducciones.
- **l10n:** adaptación concreta ES (es-PE) y EN (en-US), con Intl.NumberFormat e Intl.DateTimeFormat. El atributo html lang cambia y la elección se conserva en localStorage. Las fechas de operaciones se interpretan en America/Lima y los vencimientos DATE no cambian de día.
- **Moneda:** el negocio trabaja con PEN. En el selector independiente PEN/USD se puede introducir un tipo de cambio manual expresado en PEN por 1 USD. La conversión de visualización es importe PEN / tasa. Se presenta con el prefijo ≈ USD y una nota con la tasa utilizada. La elección se conserva localmente en el navegador; no se consulta una tasa en tiempo real ni se actualiza el DDL. El modo USD no permite pagar en USD, no cambia precios de formularios, no altera impuestos, totales almacenados ni CSV. El PDF de reportes muestra la moneda visualizada y su nota de referencia. Idioma y moneda se seleccionan de forma independiente. Un sistema real de cobro multimoneda requeriría políticas contables y fiscales adicionales.
- Se aplican formatos a catálogo, panel, reportes, cantidades y costos, con cuatro decimales para costos unitarios cuando corresponde. Los nombres propios y valores introducidos por usuarios no se traducen automáticamente. La cobertura de textos de respuestas dinámicas del servidor debe revisarse según cada flujo.

Resultado comprobado: `npm run test:i18n`, nueve casos aprobados; `npm run build`, compilación exitosa. Las pruebas comprueban selección de estrategia, conservación de moneda, fecha de Lima, fechas calendario, timestamps del reporte, precisión de costos, conversión a USD, validación de tasa y ausencia de doble conversión.

## 4. Accesibilidad — objetivo WCAG 2.1 AA, no conformidad certificada
Referencia primaria: W3C, *Web Content Accessibility Guidelines (WCAG) 2.1*, https://www.w3.org/TR/WCAG21/.

| Criterio | Nivel | Implementación y evidencia | Estado |
|---|---|---|---|
| 1.4.1 Uso del color | A | StatusBadge combina texto, icono y color. | Implementado en estados; validar tareas completas. |
| 1.4.3 Contraste mínimo | AA | Texto #0F172A sobre botón #38BDF8 = 8.33:1; texto #475569 sobre blanco = 7.58:1; texto activo #14532D sobre #DCFCE7 = 8.30:1. | Pares de colores calculados; no es una auditoría de toda la interfaz. |
| 1.4.10 Reflujo | AA | CSS responsive: tarjetas de reportes, encabezado compacto, navegación inferior; tabla desktop. | Implementado; pendiente verificar a 320 px reales. |
| 1.4.11 Contraste no textual | AA | Borde #64748B sobre blanco = 4.76:1; controles con contornos; foco #0369A1 sobre blanco = 5.93:1. | Pares calculados, pendientes otros estados. |
| 2.1.1 Teclado | A | Botones y select HTML; menú de idioma con flechas/Escape; menú móvil con cierre y restauración de foco; ayuda contextual. | Implementado; revisión end-to-end pendiente. |
| 2.4.1 Evitar bloques | A | Enlace Saltar al contenido, landmark main. | Implementado. |
| 2.4.7 Foco visible | AA | :focus-visible, contornos en barra, menú y controles. | Implementado; verificar recorrido completo. |
| 3.1.1 Idioma de la página | A | html lang cambia entre es-PE y en; selector con etiquetas de idioma. | Implementado. |
| 4.1.2 Nombre, función, valor | A | aria-label, aria-expanded, aria-pressed, aria-current, roles y labels. | Implementado en controles intervenidos; auditar todo. |
| 4.1.3 Mensajes de estado | AA | role=status en contador y estados de carga. | Implementado en lugares intervenidos; verificar lector de pantalla. |

### Evidencia práctica
1. En Edge/Chrome: F12 → modo dispositivo → 320 px, 390 px, 768 px y escritorio. Abrir Reportes. Comprobar que los controles no se corten ni haya desplazamiento horizontal de la página.
2. Sin ratón: Tab, Shift+Tab, Enter, Escape. Comprobar foco, selección de idioma, filtros, Más, retorno del foco y acceso al contenido.
3. Ejecutar Lighthouse > Accessibility en cada vista (ES y EN), guardar resultados y revisar fallos. Un puntaje 100 no significa conformidad completa; combinar con revisión manual y lector de pantalla.
4. En el informe: «Se incorporaron medidas de accesibilidad alineadas con criterios A y AA de WCAG 2.1. La evaluación completa de conformidad se encuentra pendiente y requiere pruebas de todas las páginas y flujos».
5. Se incluye prueba opcional `frontend/tests/report_accessibility.py`. Usa respuestas API simuladas, no la base de datos real. El entorno de preparación no tenía Chromium ejecutable, por lo que no se informa ningún resultado de axe o verificación visual. Para reproducir desde la raíz del proyecto con Node 24 y Python localizados en Windows, y Docker levantado:
```powershell
cd frontend
npm ci
npm install --no-save --package-lock=false axe-core
py -m pip install playwright
py -m playwright install chromium
cd ..
py frontend/tests/report_accessibility.py
```
Esta prueba genera una captura de ensayo con datos simulados, comprueba idioma, persistencia, filtros, descarga CSV, invocación de impresión, foco al cerrar menú y reflujo, y devuelve los resultados de axe (incluidos posibles fallos). No equivale a prueba end-to-end del backend. Puede necesitar adaptar el puerto si Docker expone otro.

## 5. Reportes y adaptación a prototipo
- PC: tabla de registros y navegación lateral. Móvil: encabezado con sucursal / idioma / avatar, navegación inferior Dashboard–Usuarios–Reportes–Más, tarjetas de registros, filtros y acciones.
- Cuatro vistas con datos existentes: Ventas completadas de hoy (hasta 200), alertas de inventario, cajas/turnos, comprobantes rechazados. Abastecimiento está pendiente; no se crea una pestaña ficticia.
- El reporte de ventas actual entrega número interno de venta, fecha local, sucursal, total y estado. No entrega serie de comprobante, pago desagregado por venta ni IGV individual. Por eso la tarjeta no inventa esos campos. Los reportes no sustituyen un POS funcional.
- PDF: activa la impresión del navegador; el usuario elige «Guardar como PDF». CSV para Excel: archivo .csv UTF-8 con separador punto y coma (no .xlsx), de los datos realmente seleccionados por filtro/pestaña. El CSV mantiene los importes originales en PEN; el PDF conserva la moneda mostrada y la tasa cuando se utiliza USD. No se altera la base.
- Las pantallas que aún no tienen lógica de negocio no deben presentarse como completadas.

## 6. Texto breve propuesto para el informe
En la construcción del prototipo funcional se aplicó el patrón Strategy a la internacionalización, mediante una interfaz común y estrategias concretas de formato para español e inglés. La arquitectura de puertos y adaptadores permite separar los servicios de aplicación de los mecanismos de persistencia mediante Repository y la inyección de dependencias. La localización utiliza las API Intl para presentar fechas, importes y cantidades, preservando la moneda contable PEN y la zona horaria del establecimiento. Se ofrece una conversión informativa a USD basada en una tasa manual, sin afectar las operaciones persistidas. Asimismo, se incorporaron medidas de accesibilidad orientadas a WCAG 2.1 nivel AA, como contraste de colores, foco visible, nombres accesibles, navegación por teclado y diseño responsivo. Estas medidas son verificables en los componentes y estilos del sistema; no constituyen por sí mismas una declaración de conformidad integral.
