# Minimarket Mini — Sistema Integral de Gestión

Miniproducto de Investigación Formativa correspondiente a la **Unidad IV** del curso **Diseño Detallado de Software**. El avance funcional incluye catálogo, gestión de usuarios y recepción de mercadería para un sistema de minimarket con una arquitectura de **monolito modular y arquitectura hexagonal**, y se ejecuta íntegramente con **Docker Compose**.

---

## Descripción y alcance del miniproducto

El catálogo de productos permite:

- Iniciar y cerrar sesión con un usuario registrado en la base de datos. Sin sesión no se puede consultar ni modificar el catálogo.

- Consultar categorías y listar productos con paginación, búsqueda por nombre/código/código de barras y filtros por categoría y estado (`ACTIVO`, `INACTIVO`, `TODOS`).
- Registrar nuevos productos con generación automática y correlativa del código interno por prefijo de categoría (`ABA`, `BEB`, `LAC`, `SNK`, `LIM`), protegida frente a concurrencia.
- Editar productos manteniendo su código interno aunque se cambie la categoría, y protegiendo el campo `Controlar vencimiento por lote` (`tracksExpiration`) cuando el producto ya tiene existencias o movimientos en la base de datos.
- Desactivar y reactivar productos sin eliminar registros históricos. Antes de desactivar, la interfaz pide confirmación mediante un modal reutilizable (`ConfirmDialog`).

Además, el avance incorpora gestión de usuarios por roles y sucursales, configuración de negocio, consulta de existencias y recepción de mercadería **con o sin lote**. Los productos con control de vencimiento requieren código de lote y fecha; los demás se reciben sin lote. Guardar un borrador no incrementa el stock. Al confirmar se actualizan inventario, lote cuando corresponde y costo promedio, y se registra un movimiento de entrada en una transacción PostgreSQL.

El **punto de venta** permite preparar una selección de productos y estimar su total con precios del catálogo y descuentos aplicables. No registra una venta ni reserva stock. Cobro, apertura/cierre operativo de caja y emisión de comprobantes no están implementados. Las vistas de consulta con semillas usan datos ficticios almacenados en PostgreSQL, no documentos comerciales reales.

## Datos ficticios y pruebas reproducibles

Los datos de demostración y los casos de prueba se versionan como código, no como respaldo de la base de datos.

| Archivo | Qué prepara |
|---|---|
| [db/init/01-schema.sql](db/init/01-schema.sql) | Esquema y restricciones de integridad de PostgreSQL. |
| [db/init/02-seed.sql](db/init/02-seed.sql) | Cinco categorías y diez productos ficticios de catálogo. |
| [db/init/03-seed-dev.sql](db/init/03-seed-dev.sql) | Ubigeo mínimo, negocio y sucursal de demostración, roles y permisos, caja, series, proveedor y clientes ficticios. |
| [backend/src/scripts-seed-dev.ts](backend/src/scripts-seed-dev.ts) | Crea las cuentas ficticias `admin`, `almacenero` y `cajero` si aún no existen; genera hashes scrypt. |
| [backend/tests/](backend/tests/) | Casos automatizados de autenticación, catálogo, HTTP, usuarios, organización, gestión y abastecimiento. |

### Ejecutar todas las pruebas en Windows

Con Docker Desktop iniciado, desde la raíz del repositorio:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-postgres.ps1
```

El [script de pruebas](scripts/test-postgres.ps1) levanta los servicios necesarios, crea una base independiente con nombre `minimarket_it_...`, aplica los tres scripts SQL, genera los usuarios ficticios y configura `RECEIPTS_IT_DATABASE_URL` únicamente para Vitest. Incluye cinco pruebas de recepción con PostgreSQL real: confirmación de entradas, modificación de borradores, reversión transaccional, saldo y reutilización de lote y confirmaciones concurrentes. Al terminar, elimina **solo la base temporal que creó**. Para conservar dicha base y los seeds se puede añadir `-KeepDatabase`; las pruebas limpian sus propias recepciones.

**Resultado registrado el 18/12/2026:** 8 archivos de pruebas, 47 pruebas aprobadas, ninguna fallida u omitida, en la versión evaluada con gestión de usuarios. El total puede variar al incorporar nuevas pruebas. Sin `RECEIPTS_IT_DATABASE_URL`, las cinco pruebas PostgreSQL se omiten intencionalmente.

En una instalación local recién creada, PostgreSQL ejecuta automáticamente los scripts SQL. Se pueden crear las cuentas de demostración sin sobrescribir usuarios existentes con:

```powershell
docker compose exec backend npx tsx src/scripts-seed-dev.ts
```

Este último comando es solo para desarrollo. Genera una contraseña aleatoria diferente para cada cuenta nueva y la muestra una sola vez en una terminal interactiva. Si la cuenta ya existe, la conserva sin cambiar su contraseña ni su estado. Guarda las claves solo de forma local; no las compartas en capturas ni commits. Para automatización se admite `DEV_SEED_PASSWORD` mediante el entorno. No se versionan `.env`, contraseñas reales, hashes de usuarios reales ni respaldos de bases de datos. El sistema bloquea la desactivación de la cuenta propia y conserva al menos un administrador activo por negocio (reglas validadas en el backend).

### Comprobar el selector de idioma en Chromium

Desde `frontend/`, instala las dependencias y el navegador una vez con `npm ci` y
`npx playwright install chromium`. Arranca `npm run dev` y, en otra terminal
desde la misma carpeta, ejecuta `npm run test:browser`. La prueba abre el login
real en 1440, 768 y 390 px e interactúa con teclado y clic; no necesita PostgreSQL
ni credenciales. Usa `MINIMARKET_BROWSER_URL` si Vite no está en
`http://127.0.0.1:5173`.

## Tecnologías empleadas

- **Arquitectura:** Monolito modular con arquitectura hexagonal (Puertos y Adaptadores).
- **Frontend:** React 19 + TypeScript + Vite 8.
- **Backend:** Node.js 24 + Express 5 + TypeScript (ESM estricto).
- **ORM:** Prisma 7 (`7.10.1`, con `@prisma/adapter-pg` y `pg`).
- **Base de datos:** PostgreSQL 18 (esquema oficial con 30 tablas y 4 vistas, ubicado en `db/init/01-schema.sql`).
- **Pruebas:** Vitest 5.
- **Infraestructura:** Docker y Docker Compose (servicios `db`, `backend` y `frontend`).

## Arquitectura hexagonal y estructura de carpetas

```text
minimarket-mini/
├── backend/                                  # API y lógica del servidor
│   ├── Dockerfile                            # Construye el contenedor del backend
│   ├── package.json                          # Dependencias y scripts de Node.js
│   ├── prisma/
│   │   └── schema.prisma                     # Modelos mapeados desde PostgreSQL
│   ├── prisma7.config.ts                     # Configuración de Prisma 7
│   ├── .env.example                          # Variables de ejemplo del backend
│   ├── src/
│   │   ├── app.ts                            # Configura Express, rutas y middlewares
│   │   ├── server.ts                         # Inicia el servidor HTTP
│   │   ├── scripts-prisma-read.ts            # Comprueba categorías y productos en BD
│   │   ├── scripts-create-admin.ts           # Crea el administrador inicial
│   │   ├── config/                           # Configuración e inyección de dependencias
│   │   │   ├── env.ts                        # Lee y valida las variables de entorno
│   │   │   ├── catalogContainer.ts           # Selecciona el repositorio del catálogo
│   │   │   └── authContainer.ts              # Configura servicios de autenticación
│   │   ├── shared/
│   │   │   └── http/
│   │   │       └── error-handler.ts          # Centraliza el manejo de errores HTTP
│   │   └── modules/                          # Módulos del monolito modular
│   │       ├── auth/                         # Módulo de autenticación
│   │       │   ├── domain/
│   │       │   │   └── User.ts               # Usuario y reglas del dominio
│   │       │   ├── application/
│   │       │   │   ├── ports/                # Contratos de usuario, hash y tokens
│   │       │   │   └── use-cases/
│   │       │   │       └── AuthService.ts    # Coordina los casos de uso del login
│   │       │   └── infrastructure/
│   │       │       ├── http/
│   │       │       │   └── authRoutes.ts     # Rutas de sesión y protección HTTP
│   │       │       ├── persistence/          # Usuarios con Prisma o en memoria
│   │       │       └── security/             # Hash de contraseñas y firma de tokens
│   │       └── catalog/                      # Módulo de productos
│   │           ├── domain/
│   │           │   └── Product.ts            # Entidades y reglas del catálogo
│   │           ├── application/
│   │           │   ├── ports/
│   │           │   │   └── CatalogRepository.ts  # Contrato de acceso a productos
│   │           │   └── use-cases/
│   │           │       └── CatalogService.ts     # Coordina operaciones del catálogo
│   │           └── infrastructure/
│   │               ├── http/
│   │               │   └── catalogRoutes.ts  # Recibe las solicitudes HTTP del catálogo
│   │               └── persistence/
│   │                   ├── MemoryCatalogRepository.ts # Almacenamiento temporal
│   │                   └── PrismaCatalogRepository.ts # Acceso a PostgreSQL
│   └── tests/                                # Pruebas automatizadas con Vitest
│       ├── auth.test.ts                      # Pruebas de autenticación
│       ├── catalog.test.ts                   # Pruebas del dominio y catálogo
│       ├── http.test.ts                      # Prueba de integración HTTP
│       └── helpers/
│           └── auth.ts                       # Apoyo para pruebas de autenticación
├── frontend/                                 # Interfaz web con React y Vite
│   ├── Dockerfile                            # Construye el contenedor del frontend
│   ├── index.html                            # Documento HTML de entrada
│   ├── vite.config.ts                        # Configura Vite y el proxy de la API
│   └── src/
│       ├── main.tsx                          # Inicia la aplicación React
│       ├── Root.tsx                          # Alterna las vistas de login y productos
│       ├── auth/
│       │   └── session.ts                    # Gestiona el token en el navegador
│       ├── App.tsx                           # Lista, filtra y modifica productos
│       ├── components/
│       │   ├── auth/
│       │   │   └── LoginPage.tsx             # Formulario de inicio de sesión
│       │   └── ui/
│       │       └── ConfirmDialog.tsx         # Diálogo reutilizable de confirmación
│       └── styles.css                        # Estilos adaptables y accesibles
├── db/                                       # Scripts de inicialización de PostgreSQL
│   └── init/
│       ├── 01-schema.sql                     # Define tablas, vistas y restricciones
│       └── 02-seed.sql                       # Inserta datos ficticios de prueba
├── docs/                                     # Documentación técnica
│   ├── README.md                             # Índice de documentos
│   ├── arquitectura/                         # Decisiones y diseño hexagonal
│   ├── diseno/                               # Interfaces, UX y accesibilidad
│   └── evidencias/                           # Instrucciones y capturas de pruebas
│       ├── README.md                         # Guía para organizar evidencias
│       └── capturas/                         # Capturas registradas en el proyecto
├── compose.yaml                              # Inicia frontend, backend y base de datos
├── compose.memory.yaml                       # Activa PERSISTENCE=memory para pruebas
├── .env.example                              # Variables generales de ejemplo
└── README.md                                 # Presentación y guía de uso del proyecto
```

### Componente `ConfirmDialog`

`frontend/src/components/ui/ConfirmDialog.tsx` es el **modal reutilizable de confirmación** de la interfaz. Se basa en el elemento nativo `<dialog>` y recibe por propiedades el título, el mensaje, los textos de los botones, una variante visual (`default`, `warning` o `danger`) y un estado de carga. Al abrirse coloca el foco en el botón **Cancelar**; se cierra con la tecla Escape o con un clic fuera del cuadro y, al cerrarse, devuelve el foco al elemento que lo abrió. Mientras la acción está en curso (`loading`), los botones se deshabilitan y no se puede cerrar. Actualmente `App.tsx` lo usa para confirmar la desactivación de un producto y el cierre de sesión.

## Requisitos para ejecutarlo

- **Git**
- **Docker Desktop** con soporte para **Docker Compose**

No es necesario instalar Node.js, npm, Prisma ni PostgreSQL directamente en Windows. La base de datos en contenedor escucha en `127.0.0.1:5434` para no interferir con ninguna instancia local en el puerto `5432`.

## Instalación y ejecución con Docker Compose

1. Abre **Docker Desktop** y espera a que el motor esté en ejecución (*Engine running*). Puedes comprobarlo con `docker version`: debe mostrar las secciones **Client** y **Server**.
2. Copia [.env.example](./.env.example) a `.env` en la raíz del proyecto y define las variables `POSTGRES_DB`, `POSTGRES_USER` y `POSTGRES_PASSWORD`:

```bash
# Linux / macOS / Git Bash
cp .env.example .env
# Windows PowerShell
copy .env.example .env
```

3. Construye las imágenes y levanta los tres servicios (`db`, `backend` y `frontend`):

```bash
docker compose up -d --build
```

> **Cliente de Prisma.** Al iniciar, el contenedor `backend` ejecuta `npx prisma generate` antes de `npm run dev` (ver `backend/Dockerfile`). Es necesario porque `compose.yaml` monta la carpeta `./backend` sobre `/app` para el desarrollo en caliente, y ese montaje oculta el cliente generado durante la construcción de la imagen (`backend/src/generated/prisma` está en `.gitignore`, por lo que no existe en una copia recién clonada). El cliente queda en `backend/src/generated/prisma` de tu carpeta local y Git lo ignora.

4. **Solo la primera vez, en un entorno de demostración:** genera las cuentas ficticias de administrador, almacén y caja. Conserva localmente las claves iniciales que muestra la terminal:

```bash
docker compose exec backend npx tsx src/scripts-seed-dev.ts
```

Si ya existen las cuentas, no se restablecen. Para crear un administrador propio, consulta [Inicio de sesión](#inicio-de-sesión).

5. Verifica el estado de los contenedores. `minimarket-db` y `minimarket-backend` deben aparecer como **healthy** y el frontend como **Up**:

```bash
docker compose ps
```

6. Accesos locales:
   - **Frontend (React + Vite):** `http://localhost:5173` (pide iniciar sesión)
   - **Backend Healthcheck:** `http://127.0.0.1:3000/health` (responde `{"status":"ok","service":"minimarket-backend"}`)
   - **PostgreSQL 18 (Docker):** `127.0.0.1:5434`

### Detener o reiniciar contenedores (diferencias importantes)

- `docker compose stop`: detiene los contenedores manteniendo intactos red y volúmenes.
- `docker compose down`: detiene y elimina contenedores y red, **conservando el volumen de datos (`minimarket_pgdata`)**.
- `docker compose down -v`: **elimina también los volúmenes**, es decir, borra todos los datos de PostgreSQL y los volúmenes de `node_modules`. Úsalo solo si necesitas reinicializar la base desde cero con `01-schema.sql` y `02-seed.sql`.

### Solución de problemas frecuentes

| Síntoma | Causa probable | Qué hacer |
|---|---|---|
| `failed to connect to the docker API ... dockerDesktopLinuxEngine` | Docker Desktop no está abierto o no terminó de iniciar | Abrir Docker Desktop y esperar a *Engine running* |
| `minimarket-backend` en estado *unhealthy* | Error al iniciar el backend (por ejemplo, la base de datos aún no responde o falla `prisma generate`) | Revisar `docker compose logs backend --tail 50` y volver a ejecutar `docker compose up -d` |
| Ver los errores del backend | — | `docker compose logs backend --tail 50` |

<!-- INICIO: HERRAMIENTAS_DESARROLLO -->
### Herramientas utilizadas durante el desarrollo (opcionales)

Durante la elaboración del miniproducto se utilizaron **Visual Studio Code** y **Antigravity** como entornos de desarrollo y edición del código. Son herramientas de trabajo, **no forman parte de la arquitectura del sistema ni son necesarias para ejecutarlo**. El repositorio puede abrirse con cualquier editor compatible con TypeScript; para reproducir la aplicación, el procedimiento principal utiliza Docker Compose.
<!-- FIN: HERRAMIENTAS_DESARROLLO -->

<!-- INICIO: ENTORNO_LOCAL_VSCODE_PRISMA -->
### VS Code: dependencias locales y cliente Prisma (opcional)

**Para ejecutar el miniproducto mediante Docker Compose no necesitas instalar Node.js, npm ni PostgreSQL en Windows.** Los contenedores instalan sus propias dependencias y el backend genera su cliente Prisma al iniciarse. Sin embargo, si abres el codigo en **VS Code sobre Windows**, TypeScript puede mostrar errores como `Cannot find module '@prisma/adapter-pg'` o propiedades de Prisma no reconocidas cuando faltan las dependencias locales o el cliente generado.

Para disponer del analisis completo en VS Code, desde la raiz del repositorio ejecuta:

```powershell
cd backend
npm ci
npx prisma generate
cd ..
```

`npm ci` instala exactamente las dependencias del archivo `package-lock.json`; `npx prisma generate` crea el cliente en `backend/src/generated/prisma/`, carpeta **generada e ignorada por Git**. No modifica el esquema SQL ni ejecuta migraciones. Si tambien deseas analizar el frontend localmente en VS Code, puedes instalar sus dependencias con `cd frontend; npm ci`.

Despues, en VS Code ejecuta **TypeScript: Restart TS Server** desde `Ctrl+Shift+P` (o reinicia el editor). Como verificacion independiente del editor, con Docker levantado ejecuta `docker compose exec -T backend npm run typecheck`. Una comprobacion correcta dentro del contenedor indica que TypeScript valida alli, aunque el editor local todavia deba actualizar sus dependencias.

**Avisos de npm:** durante `npm ci` pueden aparecer advertencias de `allow-scripts`, de financiacion de paquetes o de vulnerabilidades detectadas por `npm audit`. La instalacion y la generacion de Prisma pueden terminar correctamente aun con avisos; estos **no significan que las vulnerabilidades esten resueltas**. Para revisar los paquetes afectados utiliza `npm audit` y, para evaluar dependencias de ejecucion, `npm audit --omit=dev`, desde `backend/`. No ejecutes `npm audit fix --force` sin evaluar los cambios de versiones y repetir las pruebas.
<!-- FIN: ENTORNO_LOCAL_VSCODE_PRISMA -->

## Inicio de sesión

El login es un módulo propio (`backend/src/modules/auth/`) con la misma arquitectura hexagonal que el catálogo. Usa las tablas `users` y `roles` que ya existen en el Esquema de datos; **no modifica el esquema**.

**Crear el primer administrador.** Con los contenedores levantados:

```bash
docker compose exec backend npx tsx src/scripts-create-admin.ts <usuario> <contraseña> [nombre] [apellido]
# Ejemplo:
docker compose exec backend npx tsx src/scripts-create-admin.ts admin.tienda "UnaClaveSegura2026" Andrea Campos
```

- El usuario se guarda en minúsculas y admite de 3 a 30 caracteres (letras, números, punto, guion y guion bajo). La contraseña debe tener al menos 8 caracteres.
- Como `users.branch_id` y `users.role_id` son obligatorios en, el script crea, si todavía no existen, un negocio y una sucursal de demostración con datos ficticios, y el rol `ADMINISTRADOR`. No borra ni modifica datos existentes.
- Si el usuario ya existe, el script no cambia nada.
- La contraseña escrita en el comando puede quedar en el historial de la terminal. También puedes pasarla como variable: `docker compose exec -e ADMIN_PASSWORD=... backend npx tsx src/scripts-create-admin.ts <usuario>`.

**Cómo funciona.**

| Elemento | Detalle |
|---|---|
| Contraseñas | Se guardan en `users.password_hash` con **scrypt** (`node:crypto`), con una sal aleatoria por usuario. Nunca se guardan ni se devuelven en texto plano. |
| Sesión | `POST /api/auth/login` devuelve un token firmado con HMAC-SHA256 que vence a las 8 horas (`AUTH_TOKEN_TTL_HOURS`). El frontend lo guarda en `sessionStorage`, así que se borra al cerrar la pestaña. |
| Rutas protegidas | Todo `/api` (categorías y productos) exige la cabecera `Authorization: Bearer <token>`. Sin token válido responde `401`. `/health` y `/api/auth/login` son públicos. |
| Otras rutas | `GET /api/auth/me` devuelve el usuario de la sesión; `POST /api/auth/logout` responde `204`. |
| Cerrar sesión | El servidor no guarda sesiones: el frontend descarta el token. Se pide confirmación con `ConfirmDialog`. |
| Errores | Contraseña incorrecta, usuario inexistente y usuario `INACTIVO` reciben el mismo mensaje, para no revelar qué usuarios existen. |

**Secreto de firma (`AUTH_SECRET`).** Se define en el `.env` de la raíz (mínimo 32 caracteres) y `compose.yaml` lo pasa al backend. Si se deja vacío, el backend usa un secreto aleatorio y avisa en los logs: funciona, pero las sesiones se cierran cada vez que el backend se reinicia (por ejemplo, al guardar un archivo del backend en desarrollo).

**Modo memoria.** Con `PERSISTENCE=memory` no hay tabla `users`; el backend crea un usuario de demostración según `ADMIN_USERNAME` (por defecto `admin`) y exige `ADMIN_PASSWORD` local de al menos ocho caracteres. Úsalo solo para pruebas.

**Alcance.** Inicio y cierre de sesión, permisos por rol y gestión de cuentas administrativas. No se presenta la recuperación de contraseña ni el límite de intentos fallidos como funcionalidades implementadas.

## Comandos para pruebas y compilación

Requieren que los contenedores estén levantados.

```bash
# Pruebas automatizadas del backend (Vitest)
docker compose exec backend npm test

# Verificación de tipos y compilación TypeScript del backend
docker compose exec backend npm run typecheck
docker compose exec backend npm run build

# Verificación de tipos y compilación de producción del frontend
docker compose exec frontend npm run build
```

El frontend incluye pruebas automatizadas de localización: `docker compose exec frontend npm run test:i18n`. Para ejecutar también las pruebas de integración del backend con PostgreSQL, usa el script de base temporal documentado arriba.

## Persistencia: PostgreSQL con Prisma frente a memoria

Gracias a la arquitectura hexagonal, los casos de uso (`CatalogService`) dependen solo del puerto `CatalogRepository`. Existen dos adaptadores de salida que implementan ese puerto:

| Aspecto | `PrismaCatalogRepository` | `MemoryCatalogRepository` |
|---|---|---|
| Dónde guarda los datos | PostgreSQL 18 (`db:5432`) mediante Prisma 7 | Estructuras en la memoria del proceso Node.js |
| ¿Los datos persisten? | Sí, en el volumen `minimarket_pgdata` | No, se pierden al reiniciar el proceso |
| Datos iniciales | 5 categorías y 10 productos de `db/init/02-seed.sql` | Las 5 categorías definidas en el adaptador y ningún producto |
| Uso actual | Backend levantado con `docker compose up` | Pruebas automatizadas de `backend/tests/` |
| Usuarios del login | Tabla `users` (se crean con `scripts-create-admin.ts`) | Usuario de demostración `admin` |

**Cómo se elige el adaptador.** `backend/src/config/catalogContainer.ts` (catálogo) y `backend/src/config/authContainer.ts` (login) leen la variable de entorno `PERSISTENCE`:

- Si no está definida o vale `prisma`, usa `PrismaCatalogRepository` y exige `DATABASE_URL`. Es el valor que propone `backend/.env.example`.
- Si vale `memory`, usa `MemoryCatalogRepository` y no escribe en PostgreSQL.
- Cualquier otro valor detiene el backend con el error `PERSISTENCE inválido`.

`compose.yaml` no define `PERSISTENCE`, por lo que **el backend en Docker Compose usa Prisma y PostgreSQL**. Para ejecutar el servidor en memoria habría que definir `PERSISTENCE=memory` en el entorno del servicio `backend`; esta configuración se encuentra disponible en `compose.memory.yaml` para pruebas reproducibles.

**Pruebas y persistencia.** Las pruebas de autenticación, catálogo y HTTP usan adaptadores de repositorio en memoria. Las cinco pruebas de `procurement.postgres.test.ts` sí ejercitan las operaciones transaccionales sobre PostgreSQL mediante Prisma, cuando se define `RECEIPTS_IT_DATABASE_URL` para una base de pruebas. Para revisar manualmente la conexión Prisma–PostgreSQL existe el script auxiliar `backend/src/scripts-prisma-read.ts`, que cuenta categorías y productos (con el seed inicial deberían ser 5 y 10):

```bash
docker compose exec backend npx tsx src/scripts-prisma-read.ts
```

**Comprobar qué adaptador se selecciona.** Con los contenedores levantados, este comando imprime el adaptador elegido según `PERSISTENCE` y cuántas categorías devuelve. Solo lee datos:

```bash
# Modo Prisma (por defecto): PrismaCatalogRepository y las categorías de PostgreSQL
docker compose exec backend npx tsx -e "(async()=>{const m=await import('/app/src/config/catalogContainer.ts');const r=m.catalogRepository();console.log(r.constructor.name,(await r.categories()).length)})()"

# Modo memoria: MemoryCatalogRepository y las 5 categorías definidas en el adaptador
docker compose exec -e PERSISTENCE=memory backend npx tsx -e "(async()=>{const m=await import('/app/src/config/catalogContainer.ts');const r=m.catalogRepository();console.log(r.constructor.name,(await r.categories()).length)})()"
```

### Prueba reproducible con `compose.memory.yaml`

La opción predeterminada utiliza `PrismaCatalogRepository` y PostgreSQL. Para probar temporalmente `MemoryCatalogRepository` sin modificar `compose.yaml` ni el volumen de la base de datos, define primero `ADMIN_PASSWORD` (al menos ocho caracteres) y, opcionalmente, `ADMIN_USERNAME` en el archivo local `.env`. Luego ejecuta desde la raíz del proyecto:

```bash
# Cambiar el backend a almacenamiento temporal en memoria
docker compose -f compose.yaml -f compose.memory.yaml up -d --no-deps --force-recreate backend
# Confirmar el valor activo
docker compose exec backend printenv PERSISTENCE
# Resultado esperado: memory
```

Abre `http://localhost:5173/login`, inicia sesión con las credenciales de prueba del modo memoria y comprueba el catálogo. Los productos ingresados en este modo se pierden al reiniciar el proceso del backend. No se escriben en PostgreSQL.

Para volver a la configuración normal:

```bash
docker compose -f compose.yaml up -d --no-deps --force-recreate backend
docker compose exec backend printenv PERSISTENCE
# Nota: en la configuración original, la variable puede estar sin definir;
# el backend usa Prisma por defecto en ese caso.
```

Al regresar a Prisma, inicia sesión nuevamente si hace falta. Los productos de PostgreSQL permanecen intactos. **No uses `docker compose down -v` para esta prueba.**

## Limitaciones y funcionalidades no implementadas

- **Autenticación:** recuperación de contraseña y límite de intentos fallidos quedan pendientes.
- **Operaciones de almacén:** recepción con/sin lote y consulta de existencias implementadas. Las transferencias y la gestión independiente de proveedores no tienen un flujo completo en esta versión.
- **Caja y ventas:** la preparación de venta es un cálculo local; el botón de cobro permanece deshabilitado. Apertura/cierre operativo, cobro, registro definitivo de venta y emisión de comprobantes no forman parte del alcance comprobado.
- **Reportes y administración:** hay vistas de consulta, filtros y exportación CSV según los datos disponibles. La opción PDF abre el diálogo de impresión del navegador; no es un generador de PDF del servidor.

## Documentación complementaria

- [Arquitectura hexagonal, variabilidad y relación con](./docs/arquitectura/arquitectura-hexagonal-y-variabilidad.md)
- [Diseño de pantallas y código automático](./docs/diseno/diseno-pantallas-productos.md)
- [UX, accesibilidad, resultados de pruebas y guía de video](./docs/diseno/diseno-ux-accesibilidad-y-pruebas.md)
- [Evidencias por etapa](./docs/evidencias/README.md)
