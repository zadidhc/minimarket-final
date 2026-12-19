# Actualización de categorías (RF-05)

Una instalación nueva obtiene el campo `categories.code_prefix` y los permisos
desde los archivos de `db/init`. Para una base existente, aplica
`04-category-prefixes.sql` con un rol autorizado antes de arrancar esta versión.
No vuelvas a ejecutar los datos ficticios sobre una base en uso.

El script es repetible. Calcula una sola vez el prefijo de las categorías
existentes con la regla anterior, conserva los códigos e identificadores de
productos y habilita `catalog:categories:write` en Administrador y Almacenero.
Los usuarios con una sesión iniciada deberán volver a autenticarse si su lista
efectiva de permisos cambia.

Renombrar una categoría conserva su identificador y su prefijo para nuevos
productos. Si dos categorías comparten prefijo, comparten la secuencia de
códigos de productos; no se reescriben los códigos históricos. Categorías es un
maestro del catálogo, no un dato por sucursal. No se implementa eliminación.
