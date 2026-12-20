# Minimarket Ártico — Sistema Integral de Gestión

Proyecto académico del curso Diseño Detallado de Software, Universidad Nacional Agraria de la Selva (UNAS), 2026. Aplicación web para administrar minimarkets con una o varias sucursales, mediante un monolito modular con arquitectura hexagonal (puertos y adaptadores).

[![Verificación del proyecto](https://github.com/zadidhc/minimarket-final/actions/workflows/quality.yml/badge.svg?branch=main)](https://github.com/zadidhc/minimarket-final/actions/workflows/quality.yml)

## Funcionalidades y alcance

| Módulo | Funcionalidades |
| --- | --- |
| Autenticación | Inicio y cierre de sesión, expiración por inactividad. |
| Usuarios | Registro, edición y control de estado. |
| Roles | Administración de permisos de los roles existentes. |
| Organización | Negocio y sucursales. |
| Catálogo | Productos, categorías, precios y promociones. |
| Inventario | Existencias, lotes, movimientos, conteo físico, ajustes y mermas. |
| Abastecimiento | Proveedores y entradas de mercadería. |
| Clientes | Registro, consulta y edición. |
| Ventas | POS, borradores, pagos mixtos, historial y comprobantes internos. |
| Caja | Cajas, asignaciones, apertura, arqueo y cierre. |
| Transferencias | Registro, despacho y recepción entre sucursales. |
| Reportes | Consultas de ventas, inventario, caja, abastecimiento y transferencias; exportación PDF y XLSX. |

El acceso se diferencia por los perfiles Administrador, Almacenero y Cajero y por sus permisos. La moneda operativa es PEN; USD es una visualización referencial con tipo de cambio manual, no una moneda de liquidación.

## Tecnologías

- Frontend: React 19, TypeScript y Vite 8.
- Backend: Node.js 24, Express 5 y TypeScript.
- Persistencia: PostgreSQL 18 y Prisma 7.
- Pruebas: Vitest, Node Test Runner y Playwright.
- Entorno local: Docker y Docker Compose.
- Integración continua: GitHub Actions.

## Arquitectura y organización del código

Los módulos del backend agrupan capacidades del negocio. El dominio expresa conceptos y reglas; la aplicación coordina operaciones y define puertos; infraestructura adapta HTTP y persistencia a dichos contratos. Los contenedores de dependencias conectan las implementaciones concretas. El frontend consume la API y reutiliza componentes visuales. Se trata de un backend único, no de microservicios.

Estructura resumida de carpetas existentes:

```text
minimarket-final/
├── backend/
│   ├── prisma/schema.prisma       # Mapeo de la base relacional
│   ├── src/
│   │   ├── app.ts                # Configuración de Express
│   │   ├── server.ts             # Inicio del servidor
│   │   ├── config/               # Configuración e inyección de dependencias
│   │   ├── modules/
│   │   │   ├── auth/             # Autenticación y sesiones
│   │   │   ├── cash/             # Cajas y turnos
│   │   │   ├── catalog/          # Productos y categorías
│   │   │   ├── customers/        # Clientes
│   │   │   ├── inventory/        # Inventario, lotes y movimientos
│   │   │   ├── organization/     # Negocio y sucursales
│   │   │   ├── procurement/      # Abastecimiento y proveedores
│   │   │   ├── reports/          # Reportes y exportaciones
│   │   │   ├── roles/            # Roles y permisos
│   │   │   ├── sales/            # Ventas y comprobantes internos
│   │   │   ├── transfers/        # Transferencias
│   │   │   └── users/            # Gestión de usuarios
│   │   └── shared/              # Servicios técnicos compartidos
│   └── tests/                   # Pruebas automatizadas
├── frontend/
│   ├── public/                  # Recursos estáticos y fuentes
│   ├── src/
│   │   ├── Root.tsx             # Navegación y composición de vistas
│   │   ├── auth/                # Gestión de sesión en el navegador
│   │   ├── components/          # Pantallas y componentes reutilizables
│   │   ├── i18n/                # Traducciones y formatos regionales
│   │   ├── network/             # Comunicación HTTP y conectividad
│   │   └── styles/              # Estilos compartidos y responsivos
│   └── tests/                   # Pruebas de interfaz y lógica del cliente
├── db/
│   ├── init/                    # Esquema inicial y datos de demostración
│   └── patches/                 # Actualizaciones para bases existentes
├── docs/                        # Documentación técnica e histórica
├── scripts/test-postgres.ps1     # Pruebas PostgreSQL aisladas
├── .github/workflows/quality.yml # Compilación y pruebas de CI
├── compose.yaml                 # Entorno de desarrollo con PostgreSQL
├── compose.memory.yaml          # Variante de persistencia en memoria
├── compose.revision.yaml        # Entorno aislado de revisión
├── .env.example                 # Plantilla de configuración local
└── README.md
```

### Módulo de abastecimiento: estructura detallada

Se profundiza en `backend/src/modules/procurement/` porque la recepción de mercadería es la prueba de concepto principal del proyecto. Los nombres siguientes corresponden a archivos reales de la versión evaluada.

```text
procurement/
├── domain/
│   ├── StockReceipt.ts                  # Conceptos y reglas de recepción
│   └── Supplier.ts                      # Conceptos y datos del proveedor
├── application/
│   ├── ports/
│   │   ├── StockReceiptRepository.ts     # Contrato de persistencia de entradas
│   │   └── SupplierRepository.ts         # Contrato de acceso a proveedores
│   └── use-cases/
│       ├── StockReceiptService.ts        # Coordina registro y confirmación
│       └── SupplierService.ts            # Coordina operaciones de proveedores
└── infrastructure/
    ├── http/
    │   ├── stockReceiptRoutes.ts          # Adaptador HTTP de entradas
    │   └── supplierRoutes.ts              # Adaptador HTTP de proveedores
    └── persistence/
        ├── MemoryStockReceiptRepository.ts # Adaptador en memoria
        ├── PrismaStockReceiptRepository.ts # Persistencia de entradas en PostgreSQL
        └── PrismaSupplierRepository.ts     # Persistencia de proveedores
```

Archivos relacionados:

- [`procurementContainer.ts`](backend/src/config/procurementContainer.ts): composición de dependencias del servicio de recepción.
- [`supplierContainer.ts`](backend/src/config/supplierContainer.ts): composición de dependencias de proveedores.
- [`Receiving.tsx`](frontend/src/components/artico/Receiving.tsx): interfaz de entradas de mercadería.
- [`Suppliers.tsx`](frontend/src/components/artico/Suppliers.tsx): interfaz de proveedores.

El adaptador HTTP recibe las solicitudes, el servicio de aplicación coordina la operación y el adaptador de persistencia ejecuta la transacción. Un borrador no modifica las existencias. La confirmación actualiza inventario, lotes cuando corresponda, costo promedio y movimientos de entrada; el resultado se consulta desde la interfaz.

## Modelo de datos

El esquema PostgreSQL comprende 32 tablas y 4 vistas SQL. Incluye claves primarias y foráneas, restricciones de integridad y operaciones transaccionales. Los scripts de creación se encuentran en [`db/init/`](db/init/) y los parches para bases existentes en [`db/patches/`](db/patches/). No aplicar los parches indiscriminadamente a una base ya actualizada: revisar su documentación y realizar un respaldo previo.

## Instalación en Windows con Docker

Requisitos: Git, Docker Desktop con Docker Compose y el motor de Docker iniciado. Node.js y PostgreSQL se ejecutan dentro de los contenedores.

```powershell
git clone https://github.com/zadidhc/minimarket-final.git
cd minimarket-final
Copy-Item .env.example .env
notepad .env
```

Configurar `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` y un `AUTH_SECRET` local de al menos 32 caracteres. No publicar `.env` ni contraseñas. Utilizar credenciales compatibles con la URL de conexión (evitar caracteres reservados sin codificar).

En una instalación nueva, desde la raíz del repositorio:

```powershell
docker compose up -d --build
docker compose ps
docker compose exec backend npx tsx src/scripts-seed-dev.ts
```

El último comando crea las cuentas ficticias `admin`, `almacenero` y `cajero` si todavía no existen. Muestra sus contraseñas iniciales una sola vez en una terminal interactiva. No restablece usuarios existentes. Guardar las claves de forma local y utilizar el seed únicamente para desarrollo.

| Servicio | Acceso local |
| --- | --- |
| Frontend | http://localhost:5173 |
| Backend (estado) | http://127.0.0.1:3000/health |
| PostgreSQL | 127.0.0.1:5434 |

El comando `docker compose stop` detiene los servicios conservando los datos. No usar `docker compose down -v` si se desea conservar el volumen de PostgreSQL. Para una base preexistente, consultar los parches y su documentación antes de iniciar una actualización.

## Pruebas

Desde la raíz del repositorio, con Docker Desktop iniciado:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-postgres.ps1
```

El script prepara una base temporal de integración separada. Para ejecutar las verificaciones del frontend con los contenedores iniciados:

```powershell
docker compose exec frontend npm run build
docker compose exec frontend npm run test:forms
docker compose exec frontend npm run test:i18n
docker compose exec frontend npm run test:sale-selection
docker compose exec frontend npx --no-install tsc --noEmit --noUnusedLocals --noUnusedParameters
```

La [verificación de GitHub Actions del commit 4209ede](https://github.com/zadidhc/minimarket-final/actions/runs/50564588380) terminó correctamente, tanto para backend como para frontend. Este resultado acredita las verificaciones del workflow, no la ausencia de defectos en todos los escenarios posibles.

## Prueba de concepto principal

La recepción de mercadería demuestra la integración entre interfaz, aplicación y datos mediante selección del proveedor, registro de productos y cantidades, costos y lotes, revisión, confirmación y consulta de los cambios persistidos. Como recorrido complementario se documentan venta con pago mixto, comprobante interno y cierre de caja. Las pruebas utilizan datos ficticios en un entorno aislado.

## Diseño e interfaz

La interfaz Mínimo Ártico utiliza componentes reutilizables, navegación por rol, adaptación a escritorio, tablet y móvil, selección de español/inglés mediante desplegable y criterios de usabilidad y accesibilidad. Los prototipos históricos pueden presentar diferencias respecto de la interfaz implementada.

- [Proyecto de prototipado en Stitch 1](https://stitch.google.com/projects/2856277097010934070)
- [Proyecto de prototipado en Stitch 2](https://stitch.google.com/projects/2193089791146947751)

## Limitaciones

- No se acredita emisión electrónica oficial ante SUNAT ni consulta efectiva de DNI/RUC externos.
- Los pagos electrónicos se registran por confirmación manual; no hay integración con pasarelas.
- Los tickets son internos y no equivalen a documentos tributarios autorizados.
- Las verificaciones de disponibilidad, carga y seguridad de producción, accesibilidad integral con NVDA y zoom nativo, compatibilidad de navegadores comerciales e impresión física requieren pruebas complementarias.
- Los documentos y capturas históricos de `docs/` deben interpretarse según la versión indicada en cada recurso.

## Desarrollo y trazabilidad

Se utilizaron ChatGPT y Codex como herramientas de apoyo para generar y revisar código, detectar defectos, automatizar pruebas y elaborar documentación. La definición de requisitos, decisiones de diseño, revisión y aceptación de resultados corresponde al equipo del proyecto. Se conserva el historial de contribuciones.

Versión de software de referencia: [`4209ede`](https://github.com/zadidhc/minimarket-final/tree/4209edec6d56f62021e162c38c0dc38586933fa5). Las modificaciones posteriores de documentación no cambian por sí mismas esa versión funcional.

## Integrantes

- Carhuallanqui Vasquez, Jennifer
- Campos Flores, Elida Andrea
- Huayllacayan Chagua, Zadid
- Lopez Avila, Abigail Keila
- Loreña Castro, Abdias
