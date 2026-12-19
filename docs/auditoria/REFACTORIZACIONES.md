# Registro de refactorizaciones

| Cambio | Archivos principales | Garantía comprobada |
|---|---|---|
| Adaptadores HTTP delgados | authRoutes, catalogRoutes, userAccountRoutes, stockReceiptRoutes, organizationRoutes, managementRoutes | Rutas y respuestas de casos cubiertos; sin wrappers redundantes; rechazos propagados al handler. |
| Tratamiento de errores | shared/http/routeHelpers.ts | Tipo conocido a status y mensaje; otros errores pasan al siguiente middleware; 401 mantiene WWW-Authenticate. |
| Autorización | app.ts, authRoutes.ts | Una autenticación por acceso a API; permisos y roles permanecen en sus rutas; 404 no se convierte en 403. |
| Persistencia | config/persistenceMode.ts y containers | Selección memory/prisma, error inválido y carga diferida; 503 en módulos que exigen PostgreSQL. |
| Separación de organización | OrganizationError.ts, OrganizationService, PrismaOrganizationRepository, organizationRoutes | Error tipado por motivo y mapeo 400/403/404/409 en HTTP. No cambia consultas SQL, checks ni transacciones. |
| Separación de detalle | StockReceiptService | projectPending y withHistory mantienen proyección/historial; confirmación, edición y cancelación intactas. |
| Limpieza y accesibilidad | App, ArticoShell, Controls, Management, Organization, Receiving, LoginPage, ConfirmDialog | Compilación y pruebas existentes; perfil móvil con nombre accesible que contiene el texto visible. No cambia diseño. |
| Automatización | backend/tests/shared-http.test.ts, .github/workflows/quality.yml | 16 casos de regresión adicionales; CI pendiente de ejecución remota. |

Se conserva íntegro `CatalogService.ts` del commit base. No se usó un formateador masivo. La reducción de repetición se puede verificar por inspección de los puntos extraídos; no se cuantifica un porcentaje de duplicación sin ejecutar un detector.
