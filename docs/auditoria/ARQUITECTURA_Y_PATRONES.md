# Arquitectura, principios y patrones

## Verificación de responsabilidades
- Entrada: rutas Express, políticas de acceso y traducción de errores. No deben implementar reglas de cálculo de stock ni SQL.
- Aplicación: casos de uso coordinan puertos, validaciones y transacciones. El caso de uso de Organización ya no importa el manejo HTTP.
- Dominio: modelos, estados, invariantes y funciones de cálculo. La entidad semántica OrganizationError no depende de Express.
- Salida: repositorios Prisma / memoria; gestionan persistencia por medio de contratos. La implementación de organización comunica errores de negocio al adaptador, sin construir respuestas HTTP.
- Composición: containers seleccionan adaptadores sin introducir Prisma en el caso de uso. Respeta DIP. No se impone un contenedor de dependencias externo.

## Patrones verificables en esta base
| Patrón/principio | Evidencia de código |
|---|---|
| Repository / puerto y adaptador | CatalogRepository, StockReceiptRepository, UserAccountRepository y sus implementaciones Prisma/memoria. |
| Inyección de dependencias | Constructores de servicios y funciones de composición; TransactionPort inyectado en recepción y usuarios. |
| Instancia compartida | getPrismaClient comparte cliente para la URL actual; containers reutilizan instancia. |
| Strategy y Factory de formato | frontend/src/i18n/LocaleFormattingStrategy.ts; selección de estrategia de presentación local. |
| SRP / DRY | projectPending/withHistory y routeHelpers; responsabilidades de presentación de error y paginación centralizadas. |
| Composición UI | FormField, FormPage, FormActions, OperationDialog, ConfirmDialog, Controls y hooks reutilizables. |

No se afirma cumplimiento total de SOLID por la presencia de patrones. Persisten responsabilidades extensas en React y repositorios; requieren revisión incremental sin redesarrollar prototipos.
