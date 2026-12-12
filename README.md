# Minimarket Mini — CRUD de Productos

Miniproducto de Investigación Formativa correspondiente a la **Unidad IV** del curso **Diseño Detallado de Software**. Implementa un CRUD completo de productos para un sistema de minimarket con una arquitectura de **monolito modular y arquitectura hexagonal**, y se ejecuta íntegramente con **Docker Compose**.

---

## Descripción y alcance del miniproducto

El sistema permite administrar el catálogo de productos del minimarket:

- Iniciar y cerrar sesión con un usuario registrado en la base de datos. Sin sesión no se puede consultar ni modificar el catálogo.

- Consultar categorías y listar productos con paginación, búsqueda por nombre/código/código de barras y filtros por categoría y estado (`ACTIVO`, `INACTIVO`, `TODOS`).
- Registrar nuevos productos con generación automática y correlativa del código interno por prefijo de categoría (`ABA`, `BEB`, `LAC`, `SNK`, `LIM`), protegida frente a concurrencia.
- Editar productos manteniendo su código interno aunque se cambie la categoría, y protegiendo el campo `Controlar vencimiento por lote` (`tracksExpiration`) cuando el producto ya tiene existencias o movimientos en la base de datos.
- Desactivar y reactivar productos sin eliminar registros históricos. Antes de desactivar, la interfaz pide confirmación mediante un modal reutilizable (`ConfirmDialog`).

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

4. **Solo la primera vez:** crea el usuario administrador (ver [Inicio de sesión](#inicio-de-sesión)):

```bash
docker compose exec backend npx tsx src/scripts-create-admin.ts <usuario> <contraseña>
```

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

**Modo memoria.** Con `PERSISTENCE=memory` no hay tabla `users`; el backend crea un usuario de demostración `admin` con la contraseña `admin12345`, o con `ADMIN_USERNAME` y `ADMIN_PASSWORD` si se definen. Úsalo solo para pruebas.

**Alcance.** Solo inicio y cierre de sesión. No hay registro de usuarios desde la interfaz, recuperación de contraseña, control de permisos por rol ni límite de intentos fallidos.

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

El frontend no tiene pruebas automatizadas propias: `frontend/package.json` solo define los scripts `dev`, `build` y `preview`.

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

**Pruebas y persistencia.** Las pruebas (`auth.test.ts`, `catalog.test.ts` y `http.test.ts`) crean directamente los repositorios en memoria (`MemoryCatalogRepository` y `MemoryUserRepository`), de modo que **no dependen de la variable `PERSISTENCE` ni de PostgreSQL**: ejecutar `docker compose exec -e PERSISTENCE=memory backend npm test` da el mismo resultado que `docker compose exec backend npm test`. Las pruebas automatizadas no cubren los adaptadores Prisma. Para revisar manualmente la conexión Prisma–PostgreSQL existe el script auxiliar `backend/src/scripts-prisma-read.ts`, que cuenta categorías y productos (con el seed inicial deberían ser 5 y 10):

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

La opción predeterminada utiliza `PrismaCatalogRepository` y PostgreSQL. Para probar temporalmente `MemoryCatalogRepository` sin modificar `compose.yaml` ni el volumen de la base de datos, ejecuta desde la raíz del proyecto:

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

- **Autenticación básica, sin control de roles:** hay inicio y cierre de sesión, pero no gestión de usuarios desde la interfaz, recuperación de contraseña, permisos por rol ni límite de intentos fallidos.
- **Sin inventario inicial ni entrada de mercadería:** el registro de productos no solicita cantidades, costos ni fechas de vencimiento. Los lotes (`batches`), existencias (`inventories`), movimientos (`inventory_movements`), proveedores, caja, ventas y comprobantes forman parte del sistema integral y no se implementan aquí (ver el detalle en [docs/arquitectura/arquitectura-hexagonal-y-variabilidad.md](./docs/arquitectura/arquitectura-hexagonal-y-variabilidad.md)).

## Documentación complementaria

- [Arquitectura hexagonal, variabilidad y relación con](./docs/arquitectura/arquitectura-hexagonal-y-variabilidad.md)
- [Diseño de pantallas y código automático](./docs/diseno/diseno-pantallas-productos.md)
- [UX, accesibilidad, resultados de pruebas y guía de video](./docs/diseno/diseno-ux-accesibilidad-y-pruebas.md)
- [Evidencias por etapa](./docs/evidencias/README.md)
