# Actualización funcional: Negocio y Sucursales

Este parche se aplica **sobre MINIMARKET_Actualizacion_Artico.zip** y también incorpora los controles corregidos de la versión Stitch V2. No modifica el DDL ni ejecuta migraciones, semillas o borrados.

## Instalación (PowerShell)

Desde la carpeta raíz del repositorio, donde está compose.yaml:
```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\MINIMARKET_Artico_ES_EN_Responsive.zip" -DestinationPath . -Force
docker compose up -d --build backend frontend
docker compose ps
```

Abrir http://localhost:5173 y pulsar Ctrl+F5. Si ya hay una sesión antigua, volver a entrar con la cuenta administrativa existente. No ejecutar docker compose down -v. No repetir las semillas después de cambiar el RUC.

## Negocio

- Formulario real con nombre comercial, razón social, RUC, régimen, teléfono, correo, domicilio fiscal y logo.
- Imagen PNG/JPEG/WebP, optimizada en el navegador; máximo 384 KiB codificados como data URL en el campo existente businesses.logo_url. Es una solución acotada para este MVP sin cambios de DDL; para crecimiento se recomienda almacenamiento de objetos con URL persistente.
- El logo se conserva al editar otros campos y se puede quitar explícitamente.
- El nombre y logo guardados aparecen en el menú de todas las cuentas del negocio y en la cabecera móvil; se actualizan al volver a la pestaña. La vista previa fiscal usa los datos del formulario.
- RUC: validación de formato de 11 dígitos, no consulta SUNAT. Un RUC asociado a comprobantes registrados no se cambia.
- Vista previa sin numeración ni emisión electrónica. No modifica los documentos históricos.

## Sucursales

- Crear y editar código, nombre, dirección, teléfono, ubigeo, establecimiento y configuración tributaria.
- Selector de departamento, provincia, distrito alimentado por las tablas del DDL; solo muestra localidades cargadas en la base. Ubigeo opcional.
- Filtro por estado, búsqueda, interruptor de activación y reactivación real.
- No hay borrado físico. Bloquea desactivar la sucursal del usuario autenticado, o sucursales con usuarios activos, turnos abiertos o entradas y traslados pendientes.
- Crear sucursal no crea automáticamente cajas, series fiscales ni inventarios. Se mantienen las entidades separadas.

## Arquitectura y pruebas

- OrganizationService valida entradas, OrganizationRepository define el contrato, PrismaOrganizationRepository implementa persistencia transaccional y verifica el ámbito del negocio y permiso organization:manage en PostgreSQL.
- GET /api/workspace/business para cuentas activas; PUT /api/admin/business solo administración.
- GET /api/admin/branches, GET /api/admin/geography, POST /api/admin/branches, PUT /api/admin/branches/:id y PATCH /api/admin/branches/:id/status solo administración.
- TypeScript backend y frontend compilados. Pruebas Vitest y flujo UI con API de prueba. SQL de persistencia ejecutado en PostgreSQL compatible temporal (PGlite) con DDL V2 y semillas de demostración.
- No se ha accedido a la instalación Docker particular del usuario.
- POS, turnos y emisión SUNAT quedan pendientes de implementación integral. No se registran ventas mediante una pantalla de consulta de precios.

## Ayuda contextual

Iconos de información reutilizables en las vistas de Negocio, Sucursales y campos del catálogo que tenían ayuda. Se abren con clic o teclado y se cierran con Escape o clic fuera. No cambian los datos ni la lógica del backend.

## Internacionalización y diseño adaptable

Selector ES/EN en el inicio de sesión y panel. La preferencia se guarda en el navegador. Los códigos de dominio y datos registrados no se traducen ni cambian. Se mantienen soles (S/). Pruebas de interfaz con API simulada en escritorio, tablet (768 px) y móvil (390 px). Los mensajes no incluidos en el diccionario pueden conservar el idioma original. No requiere migración de base de datos.
