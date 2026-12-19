# Comprobaciones pendientes en Windows

Guía de ejecución manual, no certificación. Registrar SHA completo, fecha, sistema, navegador y versión, ancho×alto CSS, zoom nativo, idioma, entrada, esperado y observado. Usar cuentas ficticias y no copiar tokens, claves ni datos personales. Conservar las pruebas previas; no son necesarias capturas definitivas para esta revisión.

## 1. Base aislada para navegador y NVDA

Desde el repositorio Git ya restaurado del bundle, abrir PowerShell en la revisión que se quiera comprobar. El archivo Compose de revisión crea una red/volumen propios y expone solo puertos de localhost. **No** usa el volumen normal de Minimarket. Docker Desktop debe estar encendido.

```powershell
git rev-parse HEAD
$env:MM_REVISION_AUTH_SECRET = [Guid]::NewGuid().ToString('N') + [Guid]::NewGuid().ToString('N')
$Revision = "rev-" + [Guid]::NewGuid().ToString('N').Substring(0,12)
docker compose -f compose.revision.yaml config --quiet
docker compose -f compose.revision.yaml up -d --build --wait
docker compose -f compose.revision.yaml exec -T -e "DEV_SEED_PASSWORD=$Revision" backend npx tsx src/scripts-seed-dev.ts
docker compose -f compose.revision.yaml exec -T db psql -U revision_local -d minimarket_revision -Atc "SHOW server_version"
Invoke-RestMethod http://127.0.0.1:13000/health
Start-Process http://127.0.0.1:15173
```

En una base nueva, usar las cuentas ficticias `admin`, `almacenero` y `cajero` con el valor local de `$Revision` (consultarlo solo en esa consola). Si se reutiliza el volumen de **revisión**, el seed conserva las contraseñas previas; no reemplaza usuarios existentes. Elimina datos únicamente si estás dispuesto a perder esa revisión y has verificado que el archivo es `compose.revision.yaml`. Para terminar sin perderla: `docker compose -f compose.revision.yaml down`. El Compose normal y sus volúmenes no participan.

Regresión automatizada adicional en esa instancia (Chromium/Firefox de Playwright, no reemplazan Chrome y Edge de escritorio):

```powershell
Push-Location frontend
npm ci
npx playwright install chromium firefox
$env:MINIMARKET_BROWSER_URL = 'http://127.0.0.1:15173'
$env:DEV_SEED_PASSWORD = $Revision
$env:MINIMARKET_BROWSER_ENGINE = 'chromium'; npm run test:workspace
$env:MINIMARKET_BROWSER_ENGINE = 'firefox'; npm run test:workspace
npm run test:browser
Pop-Location
```

## 2. Zoom nativo y RNF-06

En **Chrome, Edge y Firefox** anotar la versión exacta (`chrome://version`, `edge://version` o Firefox → Ayuda → Acerca de Firefox). El RNF-06 del informe exige **las dos versiones estables más recientes de cada producto**, con ancho de al menos 768 CSS px para sus casos principales. No dar por cumplida toda la matriz si se dispone de una versión por navegador. No instalar una versión anterior sin parches en el equipo de uso diario; usar máquinas de prueba aisladas y distribuciones oficiales disponibles.

1. Restablecer zoom con Ctrl+0 y confirmar **100 %** en el menú del navegador; no cambiar la escala de Windows. Recorrer en ES/EN 1440×1000, 768×1024 y 1024×768; como prueba complementaria, 390×844 y 320 px. Anotar tamaño útil en píxeles CSS y si se usó modo adaptable del navegador.
2. Cerrar las herramientas de desarrollo para el zoom nativo; desde el menú ajustar a **200 %**, anotar la anchura CSS resultante. Comprobar que se leen y utilizan filtros, formularios, tablas y diálogos, incluso con el menú y errores abiertos. Probar que la navegación fija no tapa campos, avisos ni botones. Restablecer a 100 % al terminar. La emulación de un viewport pequeño o un cambio de DPR no equivalen a este paso.
3. Con teclado: desde el primer Tab revisar «Saltar al contenido», idioma y sucursal; Enter abre, flechas operan, Escape cierra y regresa al control; Tab y Mayús+Tab en diálogos; Terminar/cancelar no debe dejar el foco detrás del modal. En tablas estrechas de Recepción, Tab y flechas deben llevar a todas las columnas. Verificar que el foco sea visible y que los estados no dependan solo del color.
4. Recorrer alta/edición de catálogo y usuarios, Recepción con/sin lote y transferencias, clientes/proveedores, abrir turno, preparar/recuperar venta, error de pago, confirmación interna y cierre. Para vender, primero cargar existencias de prueba mediante Recepción; la semilla limpia no pretende simular stock ni cobros. Usar efectivo de ensayo y, si se comprueba el camino electrónico, solo marcar verificación en un ensayo explícito, sin contactar pasarelas externas.

## 3. NVDA real

Descargar NVDA desde [NV Access](https://www.nvaccess.org/download/). Abrir **Herramientas → Visualizador de voz** desde el menú de NVDA; consultar la [guía oficial](https://api.nvaccess.org/releases/stable/documentation/en/userGuide.html) si cambia la combinación de teclas. Comprobar al menos con Firefox y con uno de Chrome/Edge. Realizar una pasada ES y otra EN, con las voces respectivas instaladas si se verifica cambio automático de idioma. Registrar el texto realmente pronunciado, sin pegar credenciales.

| Caso | Esperado de voz y foco |
| --- | --- |
| Selector de idioma y sucursal | Nombre, estado contraído/expandido y opción actual; Escape retorna al control. Encabezado global/asignado se lee como texto y no simula selector. |
| Errores de formularios | El foco llega al dato inválido; se anuncia etiqueta y causa sin recurrir a color. Una corrección elimina el error obsoleto. |
| Diálogos de borrador, recepción, venta, cierre y despacho | Se anuncia título y acción; el foco no sale al fondo, Escape cancela cuando procede y retorna al disparador, sin escribir datos. |
| Recepción y tabla estrecha | Región con nombre y encabezados de columna; lote y fecha separados; el cambio «pasa a / becomes» se entiende sin una flecha. |
| POS y caja | Evento de agregado, cantidad y estado se anuncian de manera comprensible; error de importe identifica su campo; comprobante se describe como interno. No se anuncia un cobro externo. |
| Menú móvil y roles | Opción actual, estado seleccionado y foco visible; el estado se entiende sin color, aún al cambiar idioma. |

No sustituir NVDA por axe ni por el árbol de accesibilidad. Para evaluar web, contrastar criterios con [WCAG 2.1 (W3C)](https://www.w3.org/TR/WCAG21/); 44×44 px es un **objetivo adicional** de diseño en esta revisión, no un requisito AA de WCAG 2.1.

## Si ya tenías una base de prueba de la versión anterior

Una instalación nueva toma los cambios desde `db/init`. Sobre una base existente, el arranque no ejecuta de nuevo aquellos archivos: respalda primero y aplica en orden los parches **03 de actividad de sesión** y **04 de prefijos de categorías** con el usuario autorizado. No reemplaces la base por los datos ficticios. Después del parche 03, vuelve a ingresar: las sesiones de la versión anterior no tenían un identificador registrado.

El proyecto aislado de arriba permite repetir sin tocar la base normal. Si conservas su volumen, puedes copiar los dos archivos al contenedor exclusivo de QA y aplicarlos así:

```powershell
docker compose -f compose.revision.yaml cp ./db/patches/03-auth-session-activity.sql db:/tmp/03-auth-session-activity.sql
docker compose -f compose.revision.yaml cp ./db/patches/04-category-prefixes.sql db:/tmp/04-category-prefixes.sql
docker compose -f compose.revision.yaml exec -T db psql -U revision_local -d minimarket_revision -v ON_ERROR_STOP=1 --single-transaction -f /tmp/03-auth-session-activity.sql
docker compose -f compose.revision.yaml exec -T db psql -U revision_local -d minimarket_revision -v ON_ERROR_STOP=1 --single-transaction -f /tmp/04-category-prefixes.sql
```

Además del recorrido original, en el módulo correspondiente probar: crear/renombrar categoría sin cambiar prefijo; revisar, cancelar y aplicar conteo/merma; asignar caja y confirmar que no se puede desasignar con turno abierto; editar un perfil operativo con teclado; filtrar reportes y abrir sus archivos PDF/XLSX. En modo sin conexión, verificar enfoque del aviso, botones bloqueados, Escape y que **no** aparezca confirmación antes de que el servidor lo acredite. No se debe repetir una operación cuyo resultado permanezca incierto.
