# Recuperar y probar Minimarket en Windows sin perder datos

La candidata inicial es `726a551f8514697e9af960236254c9f380dee452` (`Minimarket_cierre_726a551.zip`). La revisión posterior, `fix/validacion-candidata`, se entrega con un bundle **autocontenido** y `RECUPERAR_VALIDACION.ps1`. Para recuperar la última revisión, usa el bloque de «Paquete nuevo»; la sección 1 conserva el procedimiento para el bundle inicial delgado. Esta guía no publica, fusiona ni congela la candidata. Abre PowerShell y ejecuta cada bloque por separado. **Si un comando Git/Docker devuelve error, no sigas con el siguiente.** Usa Git y Docker Desktop encendido con contenedores Linux. Node.js 24 en Windows sólo se necesita para las pruebas opcionales de navegador.

## Paquete nuevo: recuperar la última revisión

Desde Descargas, descomprime el ZIP **en una carpeta nueva**, abre y revisa el archivo `RECUPERAR_VALIDACION.ps1`. El ZIP original debe permanecer en Descargas. Ejecuta lo siguiente en PowerShell. El patrón admite el sufijo «(1)» si solo está una copia:

```powershell
$Downloads = Join-Path $env:USERPROFILE 'Downloads'
$Packages = @(Get-ChildItem -LiteralPath $Downloads -File -Filter 'Minimarket_validacion_*.zip')
if ($Packages.Count -ne 1) { throw 'Deja solo el ZIP de la última validación en Descargas o selecciona su ruta exacta en $Zip.' }
$Zip = $Packages[0].FullName
$Folder = Join-Path $Downloads ('mm-ayuda-' + [guid]::NewGuid().ToString('N').Substring(0,8))
Expand-Archive -LiteralPath $Zip -DestinationPath $Folder
$Recover = Join-Path $Folder 'RECUPERAR_VALIDACION.ps1'
powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Recover -ZipPath $Zip
if ($LASTEXITCODE -ne 0) { throw 'Falló la recuperación. No continúes.' }
```

El modo de ejecución anterior solo se aplica a ese proceso, tras revisar el script. Si no había repositorio, el script recupera directamente en `C:\PROYECTOS\minimarket-mini`. Si ya existía, prueba en la carpeta hermana `C:\PROYECTOS\minimarket-mini-candidata-validacion` y no cambia el checkout original. Usa la ruta exacta que imprime el script en **cada** bloque de las secciones 2 y 3 sustituyendo el valor de `$Candidate`. Usa los pasos de la sección 1 solo si vas a recuperar el bundle inicial.

## 1. Descargar, verificar e importar los cuatro refs

```powershell
$Downloads = Join-Path $env:USERPROFILE 'Downloads' # Ajusta si moviste Descargas.
$Zip = Join-Path $Downloads 'Minimarket_cierre_726a551.zip'
# Si Windows añadió "(1)", ajusta el nombre anterior.
if (-not (Test-Path -LiteralPath $Zip -PathType Leaf)) { throw "No se encontró: $Zip" }
$Stamp = (Get-Date -Format 'yyyyMMddHHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,6)
$Extract = Join-Path $Downloads "Minimarket_726a551_$Stamp"
Expand-Archive -LiteralPath $Zip -DestinationPath $Extract
$Bundle = Join-Path $Extract 'minimarket-cierre.bundle'
$ExpectedHash = 'CAF43036D23157BFC224375E5BDD8177A96EA371D86D1290B84481D8F5D7EFC1'
if ((Get-FileHash -LiteralPath $Bundle -Algorithm SHA256).Hash -ne $ExpectedHash) { throw 'El bundle no coincide. No importarlo.' }
git bundle list-heads "$Bundle"
if ($LASTEXITCODE -ne 0) { throw 'No se pudieron leer los refs.' }
```

Usa tu clon existente en `C:\PROYECTOS\minimarket-mini`, aunque tenga cambios. Si esa carpeta **no existe**, puedes hacer `git clone https://github.com/zadidhc/minimarket-final.git C:\PROYECTOS\minimarket-mini`. Si existe y es otro proyecto, **no la sobrescribas**: localiza el clon correcto o elige una carpeta nueva.

```powershell
$Repo = 'C:\PROYECTOS\minimarket-mini'
$Candidate = 'C:\PROYECTOS\minimarket-mini-candidata-726a551'
if (Test-Path -LiteralPath $Candidate) { throw 'La carpeta candidata ya existe. Elige otra ruta nueva.' }
git -C "$Repo" rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0) { throw 'La carpeta no es un clon Git.' }
$Origin = git -C "$Repo" remote get-url origin
if ($LASTEXITCODE -ne 0 -or $Origin -notmatch '[:/]zadidhc/minimarket-final(\.git)?/?$') { throw 'Este no es el origin del proyecto.' }
git -C "$Repo" status --short --branch
$Base = '094ad7636b303466735a48fece47b40662502942'
git -C "$Repo" cat-file -e "${Base}^{commit}"
if ($LASTEXITCODE -ne 0) { git -C "$Repo" fetch --no-tags origin refs/heads/feat/estilos-artico-reutilizables }
git -C "$Repo" cat-file -e "${Base}^{commit}"
if ($LASTEXITCODE -ne 0) { throw 'Falta el ancestro exacto. Detente.' }
git -C "$Repo" bundle verify "$Bundle"
if ($LASTEXITCODE -ne 0) { throw 'Falló la verificación del bundle.' }

$Prefix = "refs/recuperacion/cierre-$Stamp"
$Refspecs = @(
    "refs/heads/feat/cierre-brechas:${Prefix}/cierre"
    "refs/heads/fix/revision-precongelacion:${Prefix}/revision"
    "refs/heads/feat/operaciones-estabilizacion:${Prefix}/operaciones"
    "refs/heads/fix/estabilizacion-entrega:${Prefix}/estabilizacion"
)
git -C "$Repo" fetch --no-tags "$Bundle" @Refspecs
if ($LASTEXITCODE -ne 0) { throw 'No se importaron los refs. No uses --force.' }
$ExpectedRefs = @{
  cierre = '726a551f8514697e9af960236254c9f380dee452'
  revision = 'f95cb4aa75d4e15addc86d2b8da9fb1bae25cbda'
  operaciones = '41e2fe0225d30bced5f195a78a996ff367094070'
  estabilizacion = 'e3b94a62ebc5d35b815f0fe6341226e0902d51e3'
}
foreach ($Name in $ExpectedRefs.Keys) {
    $Resolved = git -C "$Repo" rev-parse --verify "$Prefix/$Name"
    if ($LASTEXITCODE -ne 0 -or $Resolved -ne $ExpectedRefs[$Name]) { throw "SHA inesperado: $Name" }
}
git -C "$Repo" worktree add --detach "$Candidate" "$Prefix/cierre"
if ($LASTEXITCODE -ne 0) { throw 'No se creó la copia de verificación.' }
git -C "$Candidate" rev-parse HEAD
git -C "$Repo" status --short --branch
```

El bundle es **delgado**: necesita `094ad763…`. Si tu clon es superficial (`git -C "$Repo" rev-parse --is-shallow-repository`), `git -C "$Repo" fetch --unshallow --no-tags origin` puede completar su historial. Si sigue faltando el ancestro, solicita un bundle autocontenido. El `HEAD` separado es intencional: no cambia tu checkout ni tus archivos originales, tampoco mueve `main`. No uses `reset --hard`, `clean`, `switch -f` ni `cherry-pick` para recuperar la entrega.

## 2. Arranque y pruebas en un laboratorio independiente

Abre una **consola exclusiva de QA**, sin copiar el `.env` real. Los puertos de revisión son `127.0.0.1:13000` (API) y `127.0.0.1:15173` (web); PostgreSQL no se publica. Si otro proceso usa esos puertos, identifica qué servicio es antes de continuar. El override monta sólo `backend/tests` porque la imagen de revisión no los copia. Las rutas relativas se resuelven desde el primer Compose, dentro de la candidata.

```powershell
$Candidate = 'C:\PROYECTOS\minimarket-mini-candidata-validacion' # Usa la ruta que imprimió la recuperación.
Set-Location -LiteralPath $Candidate
git rev-parse HEAD
docker version
docker compose version
$QaId = [guid]::NewGuid().ToString('N').Substring(0,10)
$Override = Join-Path $env:TEMP "minimarket-qa-tests-$QaId.yaml"
@'
services:
  backend:
    volumes:
      - ./backend/tests:/app/tests:ro
'@ | Set-Content -LiteralPath $Override -Encoding ascii
$env:COMPOSE_PATH_SEPARATOR = ';'
$env:COMPOSE_FILE = (Join-Path $Candidate 'compose.revision.yaml') + ';' + $Override
$env:COMPOSE_PROJECT_NAME = "minimarket_qa_$QaId"
$env:MM_REVISION_AUTH_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N')
$DemoPassword = 'qa-' + [guid]::NewGuid().ToString('N')

$ConfigText = docker compose config --format json
if ($LASTEXITCODE -ne 0) { throw 'Compose de QA inválido.' }
$Config = ($ConfigText -join "`n") | ConvertFrom-Json
if ($Config.name -ne $env:COMPOSE_PROJECT_NAME) { throw 'El proyecto resuelto no es QA.' }
$DbService = $Config.services.db
if ($DbService.ports -or $DbService.container_name -or $Config.services.backend.container_name -or $Config.services.frontend.container_name) {
    throw 'QA no puede publicar PostgreSQL ni usar nombres de contenedor fijos.'
}
$DbVolume = @($DbService.volumes | Where-Object { $_.type -eq 'volume' -and $_.target -eq '/var/lib/postgresql' })
if ($DbVolume.Count -ne 1 -or $DbVolume[0].source -ne 'revision_pg' -or $Config.volumes.revision_pg.name -ne ("${env:COMPOSE_PROJECT_NAME}_revision_pg")) {
    throw 'El volumen PostgreSQL de QA no está aislado.'
}
$ApiPorts = @($Config.services.backend.ports)
$WebPorts = @($Config.services.frontend.ports)
if ($ApiPorts.Count -ne 1 -or $WebPorts.Count -ne 1 -or
    $ApiPorts[0].host_ip -ne '127.0.0.1' -or [string]$ApiPorts[0].published -ne '13000' -or
    $WebPorts[0].host_ip -ne '127.0.0.1' -or [string]$WebPorts[0].published -ne '15173') {
    throw 'Las publicaciones no corresponden a los puertos exclusivos de QA.'
}
function Require-QABind($Service,[string]$Target,[string]$Source) {
    $Mount = @($Service.volumes | Where-Object { $_.type -eq 'bind' -and $_.target -eq $Target })
    if ($Mount.Count -ne 1 -or -not $Mount[0].read_only -or
        (Resolve-Path -LiteralPath $Mount[0].source).Path -ne (Resolve-Path -LiteralPath $Source).Path) {
        throw "Montaje de QA inesperado: $Target"
    }
}
Require-QABind $DbService '/docker-entrypoint-initdb.d' (Join-Path $Candidate 'db\init')
Require-QABind $Config.services.backend '/app/tests' (Join-Path $Candidate 'backend\tests')
Write-Host ("QA verificada: " + $Config.name + " / " + $Config.volumes.revision_pg.name + " / localhost 13000 y 15173")
Remove-Variable ConfigText,Config,DbService,DbVolume,ApiPorts,WebPorts
docker compose up -d --build --wait
if ($LASTEXITCODE -ne 0) { throw 'No arrancó QA.' }
docker compose exec -T -e "DEV_SEED_PASSWORD=$DemoPassword" backend npx tsx src/scripts-seed-dev.ts
if ($LASTEXITCODE -ne 0) { throw 'No se crearon las cuentas ficticias.' }
docker compose exec -T db psql -X -U revision_local -d minimarket_revision -Atc "SELECT current_database(), current_setting('server_version');"
Invoke-RestMethod http://127.0.0.1:13000/health
Start-Process http://127.0.0.1:15173
```

Entra con `admin`, `almacenero` o `cajero` y el valor privado de `$DemoPassword`. Si retomas ese volumen QA, usa su clave original; el seed no restablece usuarios existentes. **No ejecutes semillas en una base en uso.** Repite pruebas en esta misma consola:

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\test-postgres.ps1
if ($LASTEXITCODE -ne 0) { throw 'Falló PostgreSQL; no pasar a una base en uso.' }
docker compose exec -T backend npm run typecheck
if ($LASTEXITCODE -ne 0) { throw 'Falló typecheck.' }
foreach ($Script in @('build','test:forms','test:i18n','test:connection','test:sale-selection')) {
    docker compose exec -T frontend npm run $Script
    if ($LASTEXITCODE -ne 0) { throw "Falló $Script." }
}
```

El script crea otra base `minimarket_it_*` dentro de QA, carga DDL/semillas **allí** y elimina sólo esa base temporal. Conserva `minimarket_revision`, sus cuentas y el volumen del negocio. `-ExecutionPolicy Bypass` sólo afecta al proceso invocado. Revisa también el número de pruebas omitidas.

Si tienes Node.js 24 en Windows, ejecuta contra QA:

```powershell
Push-Location frontend
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw 'Falló npm ci en Windows.' }
    npx playwright install chromium firefox webkit
    if ($LASTEXITCODE -ne 0) { throw 'No se instalaron los navegadores de Playwright.' }
    $env:MINIMARKET_BROWSER_URL = 'http://127.0.0.1:15173'
    $env:DEV_SEED_PASSWORD = $DemoPassword
    $env:MINIMARKET_TEST_PASSWORD = $DemoPassword
    $env:MINIMARKET_BROWSER_ENGINE = 'chromium'
    foreach ($Script in @('test:workspace','test:browser','test:connection:browser')) {
        npm run $Script
        if ($LASTEXITCODE -ne 0) { throw "Falló $Script." }
    }
    node --test tests/role-access.browser.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Falló la prueba de roles.' }
    $env:MINIMARKET_BROWSER_ENGINE = 'firefox'
    npm run test:workspace
    if ($LASTEXITCODE -ne 0) { throw 'Falló la prueba de Firefox.' }
} finally { Pop-Location }
```

Completa el recorrido manual, zoom nativo y NVDA de [REVISION_WINDOWS.md](./REVISION_WINDOWS.md) con la web de QA ya levantada y las cuentas ficticias. No vuelvas a arrancar un segundo proyecto de revisión en los mismos puertos. Anota SHA, navegador/versión, idioma, ancho CSS, zoom y resultado. Playwright no sustituye las versiones comerciales ni el lector real. Para detener QA sin perderla, `docker compose stop`. Conserva el nombre de proyecto y el archivo override si la reabres. No uses `down -v`.

## 3. Actualizar una base existente sólo tras probar la candidata

Usa otra consola, sin las variables COMPOSE de QA, y una ventana de mantenimiento. No copies `.env.example` sobre tu `.env`, no ejecutes `db/init`, `scripts-seed-dev.ts`, `prisma db push`, `docker compose down -v` ni `docker volume prune`. Si nunca hubo base previa, no hay parches que ejecutar: usa el laboratorio anterior. No cambies la versión mayor de PostgreSQL sobre un volumen reutilizado.

```powershell
$Repo = 'C:\PROYECTOS\minimarket-mini'
$Candidate = 'C:\PROYECTOS\minimarket-mini-candidata-validacion' # Usa la ruta que imprimió la recuperación.
$ExistingEnv = Join-Path $Repo '.env'
if (-not (Test-Path -LiteralPath $ExistingEnv -PathType Leaf)) { throw 'Falta el .env original. No lo sustituyas.' }
$DbContainer = 'minimarket-db'
$Project = docker inspect --format '{{index .Config.Labels "com.docker.compose.project"}}' $DbContainer
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($Project) -or $Project -eq '<no value>' -or $Project -like 'minimarket_qa_*') {
    throw 'No se identificó el proyecto del negocio.'
}
docker inspect --format '{{range .Mounts}}{{.Name}} -> {{.Destination}}{{println}}{{end}}' $DbContainer
$DbUser = docker exec $DbContainer printenv POSTGRES_USER
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($DbUser)) { throw 'No se identificó el usuario PostgreSQL.' }
$DbName = docker exec $DbContainer printenv POSTGRES_DB
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($DbName)) { throw 'No se identificó la base PostgreSQL.' }
$Pg = docker exec $DbContainer psql -X -U "$DbUser" -d "$DbName" -Atc "SHOW server_version_num"
if ($LASTEXITCODE -ne 0 -or $Pg -notmatch '^18[0-9]{4}$') { throw 'Se esperaba la base existente en PostgreSQL 18.' }
$Compose = @('compose','-p',$Project,'--env-file',$ExistingEnv,'-f',(Join-Path $Candidate 'compose.yaml'))
docker @Compose config --quiet
if ($LASTEXITCODE -ne 0) { throw 'Compose inválido. Revisa las variables originales sin imprimir secretos.' }
docker @Compose ps -a
```

Confirma que el volumen mostrado es el original, normalmente `minimarket_pgdata`, y que la base es la correcta. Si usan un contenedor o volumen personalizado, un rol de despliegue distinto o hay duda sobre qué base se está usando, **detente** y confirma con quien administra esa instalación. Para la copia de seguridad, detén frontend/backend **y cualquier otro escritor** durante la ventana; no detengas PostgreSQL. El volcado binario va a un archivo de contenedor y sale por `docker cp`; no uses `>` en Windows PowerShell, pues puede recodificarlo.

```powershell
docker @Compose stop frontend backend
if ($LASTEXITCODE -ne 0) { throw 'No se detuvo la aplicación. No tocar la base.' }
$Stamp = (Get-Date -Format 'yyyyMMddHHmmss') + '-' + [guid]::NewGuid().ToString('N').Substring(0,6)
$BackupDir = Join-Path $env:LOCALAPPDATA 'Minimarket\respaldos'
New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null
$Inside = "/tmp/minimarket-antes-$Stamp.dump"
$Backup = Join-Path $BackupDir "minimarket-antes-$Stamp.dump"
docker exec $DbContainer sh -c 'umask 077; exec pg_dump -Fc -U "$1" -d "$2" -f "$3"' _ "$DbUser" "$DbName" "$Inside"
if ($LASTEXITCODE -ne 0) { throw 'Falló pg_dump.' }
docker exec $DbContainer pg_restore -l "$Inside" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'El archivo del respaldo no es legible.' }
$InsideHash = docker exec $DbContainer sha256sum "$Inside"
if ($LASTEXITCODE -ne 0 -or $InsideHash -notmatch '^([0-9a-f]{64})\s') { throw 'No se pudo calcular la huella del respaldo interno.' }
$ExpectedDumpHash = $Matches[1].ToUpperInvariant()
docker cp "${DbContainer}:${Inside}" "$Backup"
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $Backup) -or (Get-Item -LiteralPath $Backup).Length -le 0) { throw 'Falló la copia del respaldo.' }
$CopiedHash = Get-FileHash -LiteralPath $Backup -Algorithm SHA256
if ($CopiedHash.Hash -ne $ExpectedDumpHash) { throw 'Huella distinta: conserva el original y no apliques parches.' }
$CopiedHash
docker exec $DbContainer rm -f "$Inside"
```

Conserva el respaldo privado y una copia fuera del servidor. Tamaño, huella y `pg_restore -l` no demuestran que la restauración completa termine bien; para producción, prueba restauración en una instancia autorizada aparte. No pongas datos reales en Git, chats ni el laboratorio ficticio.

Consulta qué marcadores existen, sin listar datos de clientes:

```powershell
$Probe = @'
SELECT current_database() AS base,
  to_regclass('public.cash_register_assignments') AS tabla_02,
  to_regclass('public.idx_cash_register_assignments_register_id') AS indice_02,
  to_regclass('public.auth_sessions') AS tabla_03,
  to_regclass('public.idx_auth_sessions_expires_at') AS vence_03,
  to_regclass('public.idx_auth_sessions_last_seen_at') AS actividad_03,
  to_regclass('public.idx_auth_sessions_user_id') AS usuario_03,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='categories'
    AND column_name='code_prefix' AND data_type='character varying' AND character_maximum_length=3 AND is_nullable='NO') AS prefijo_04,
  EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.categories'::regclass
    AND conname='categories_code_prefix_format') AS restriccion_04,
  EXISTS (SELECT 1 FROM public.permissions WHERE name='catalog:categories:write') AS permiso_04;
'@
docker exec $DbContainer psql -X -U "$DbUser" -d "$DbName" -v ON_ERROR_STOP=1 -P pager=off -c "$Probe"
if ($LASTEXITCODE -ne 0) { throw 'Esquema anterior no reconocido. No ejecutar init.' }
```

| Si falta algún marcador de… | Aplica en orden | Si ya está completo |
|---|---|---|
| 02: tabla / índice de asignaciones de caja | `02-cash-register-assignments.sql` | Omítelo; el parche no asigna cajas reales. |
| 03: tabla / índices de actividad de sesión | `03-auth-session-activity.sql` | Omítelo; se volverá a iniciar sesión al actualizar. |
| 04: prefijo no nulo de 3 caracteres, su restricción o el permiso maestro | `04-category-prefixes.sql` | Omítelo. Un permiso no asignado a algún rol puede ser una revocación intencional. |

Si encuentras tablas/columnas incompatibles, **detente**; estos marcadores identifican la revisión, no todas sus restricciones. No apliques `01-align-ddl-v2.sql` a ciegas. Si 04 está a medias, confirma con el administrador antes de usarlo: el parche restablece la asociación de categorías para Administrador y Almacenero si no estaba asignada. No reactivar permisos revocados intencionalmente.

```powershell
function Invoke-MinimarketPatch([string]$File) {
    $Allowed = @('02-cash-register-assignments.sql','03-auth-session-activity.sql','04-category-prefixes.sql')
    if ($Allowed -notcontains $File) { throw 'Parche no incluido en este procedimiento.' }
    $LocalPatch = Join-Path (Join-Path $Candidate 'db\patches') $File
    $RemotePatch = "/tmp/minimarket-$Stamp-$File"
    docker cp "$LocalPatch" "${DbContainer}:${RemotePatch}"
    if ($LASTEXITCODE -ne 0) { throw "No se pudo copiar $File." }
    $PsqlArgs = @('-X','-U',$DbUser,'-d',$DbName,'-v','ON_ERROR_STOP=1')
    if ($File -eq '03-auth-session-activity.sql') { $PsqlArgs += '--single-transaction' }
    docker exec $DbContainer psql @PsqlArgs -f "$RemotePatch"
    if ($LASTEXITCODE -ne 0) { throw "Falló $File. No arrancar el backend." }
    docker exec $DbContainer rm -f "$RemotePatch"
}

# Descomenta SÓLO los parches pendientes, en orden:
# Invoke-MinimarketPatch '02-cash-register-assignments.sql'
# Invoke-MinimarketPatch '03-auth-session-activity.sql'
# Invoke-MinimarketPatch '04-category-prefixes.sql'
```

02 y 04 ya controlan su propia transacción; 03 se ejecuta dentro de una transacción del cliente. Repite `$Probe` y confirma marcadores. Para asignar una caja real, utiliza la interfaz de Cajas y sus permisos; [02-cash-register-assignments.md](../../db/patches/02-cash-register-assignments.md) documenta el esquema. Esta actualización no reasigna cajas automáticamente.

Luego construye/arranca sólo frontend y backend, manteniendo el mismo proyecto y el mismo PostgreSQL. `npm ci` refresca las dependencias de Node, porque los volúmenes de `node_modules` antiguos pueden ocultar las versiones de las imágenes. No elimina el volumen de datos ni actualiza registros de negocio.

```powershell
$DbIdBefore = docker inspect --format '{{.Id}}' $DbContainer
if ($LASTEXITCODE -ne 0) { throw 'No se encontró la base original.' }
docker @Compose build backend frontend
if ($LASTEXITCODE -ne 0) { throw 'Falló la compilación.' }
docker @Compose run --rm --no-deps backend npm ci
if ($LASTEXITCODE -ne 0) { throw 'Fallaron dependencias de backend.' }
docker @Compose run --rm --no-deps frontend npm ci
if ($LASTEXITCODE -ne 0) { throw 'Fallaron dependencias de frontend.' }
docker @Compose up -d --no-deps --wait backend
if ($LASTEXITCODE -ne 0) { throw 'No arrancó el backend.' }
docker @Compose up -d --no-deps --wait frontend
if ($LASTEXITCODE -ne 0) { throw 'No arrancó el frontend.' }
$DbIdAfter = docker inspect --format '{{.Id}}' $DbContainer
if ($LASTEXITCODE -ne 0 -or $DbIdAfter -ne $DbIdBefore) { throw 'Cambió el contenedor de base inesperadamente.' }
Invoke-RestMethod http://127.0.0.1:3000/health
Start-Process http://127.0.0.1:5173
git -C "$Candidate" rev-parse HEAD
```

Tras el arranque, vuelve a entrar con tus cuentas **ya existentes** y comprueba consultas y permisos sin generar operaciones ficticias en esa base. `/health` no valida todos los flujos ni la integridad de datos. Si falla cualquier parche o arranque, conserva el respaldo y la base sin escrituras adicionales. No apliques los restantes ni restaures sobre el único volumen activo: recuperar la aplicación anterior requiere verificar compatibilidad y una restauración autorizada en un destino separado.


## Qué se comprobó de esta receta

Se verificó en Linux el SHA-256 del paquete, el ancestro del bundle, la recuperación de sus cuatro refs, sus cuatro hashes completos y la apertura de la candidata sin cambiar un archivo local en el checkout original. En PostgreSQL **18.7 aislado**, arrancando del esquema histórico `e3b94a6` con datos sintéticos, se aplicaron 02, 03 y 04: quedaron 5 categorías con prefijo válido, las 2 asociaciones previstas del permiso, 0 asignaciones reales de caja, 0 sesiones previas y los 10 identificadores/códigos de producto intactos. No se ejecutó esta actualización sobre una base de negocio. PowerShell y Docker Desktop para Windows no estaban disponibles en ese entorno: el arranque Compose, el respaldo vía `docker cp`, NVDA y los pasos interactivos deben verificarse en Windows.

En la revisión posterior se ejecutó `docker compose config --format json` con CLI Compose v2.39.4 en Linux y el mismo modelo de QA con override de pruebas: volumen físico propio, 13000/15173 en localhost, sin puerto PostgreSQL ni nombres fijos, con ambos montajes del checkout en solo lectura. Esto no ejecuta Docker Desktop en Windows ni actualiza una base real.
