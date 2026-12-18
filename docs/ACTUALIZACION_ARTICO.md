# Actualización Mínimo Ártico — base 3b8faee

Este paquete contiene solo archivos nuevos o modificados. Aplicar en la raíz del proyecto existente, no crear otro repositorio. No incluye .env, contraseñas, bases de datos, dumps, node_modules ni la carpeta .git. No cambia el DDL, Docker Compose, el schema Prisma, ni la implementación de catálogo existente.

## Aplicación (Windows PowerShell)
1. Comprueba que Git está limpio y que el commit corresponde a 3b8faee:
   `git status --short --branch` y `git log -1 --oneline`.
2. Descarga el ZIP y desde C:\PROYECTOS\minimarket-mini:
   `Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MINIMARKET_Actualizacion_Artico.zip" -DestinationPath . -Force`
3. `docker compose up -d --build`
4. `docker compose ps`
5. `docker compose exec -T backend npm test`
6. `docker compose exec -T frontend npm run build`
7. Abre http://localhost:5173; cierra la sesión anterior si es necesario e ingresa con las credenciales que ya utilizas. Ctrl+F5 recarga.
8. Revisa `git status --short` y las nuevas pantallas antes de realizar un commit. Si necesitas revertir, usa un commit de reversión una vez consolidado el cambio.

## Alcance
- Login y navegación responsiva inspirados en el prototipo de Stitch del equipo: tipografías y Material Symbols locales (licencias en frontend/public/fonts).
- Administrador: dashboard con consultas PostgreSQL, filtro de sucursal del mismo negocio, consultas de usuarios, roles, sucursales, negocio, cajas y series (lectura); reporte de ventas completadas del día con CSV de hasta 200 filas. Catálogo existente conserva su registro, edición y desactivación.
- Almacenero: consulta de existencias de su propia sucursal y lotes, además del catálogo de precios.
- Cajero: consulta de precios de productos activos.
- No se implementaron CRUD administrativos, recepción, pago/POS, apertura o cierre, transferencias, ni emisión SUNAT. No se generan registros ficticios para poblar el dashboard. ES es el idioma disponible.
- En modo memoria, las consultas del dashboard requieren PostgreSQL y muestran un mensaje; el catálogo sigue disponible.

## Verificaciones en el entorno de desarrollo
- Backend: typecheck y build correctos; 21 pruebas (17 originales y 4 nuevas de autorización y validación de rutas).
- Frontend: compilación TypeScript/Vite correcta, login, dashboard, navegación a usuarios, catálogo y formulario nuevo, vista móvil sin desbordamiento horizontal del documento. Comprobación de interfaz con respuestas API simuladas solo en el entorno de prueba.
- SQL: DDL y seeds ejecutados en PostgreSQL compatible temporal (PGlite); consultas de dashboard, inventario, filtro permitido y rechazo de sucursal ajena ejecutadas correctamente. Esto no sustituye una prueba end-to-end del Docker del equipo.
