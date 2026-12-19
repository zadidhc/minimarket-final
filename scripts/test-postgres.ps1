# Pruebas reproducibles. Ejecutar desde Windows con Docker Desktop en marcha.
# La base de la aplicación nunca se utiliza para las pruebas de integración.
[CmdletBinding()]
param([switch]$KeepDatabase)

$ErrorActionPreference = 'Stop'
$testDb = "minimarket_it_$(Get-Date -Format yyyyMMddHHmmss)_$([guid]::NewGuid().ToString('N').Substring(0,8))"
$created = $false
$cashierDb = "${testDb}_cajero"
$cashierCreated = $false
$itPassword = 'it-' + [guid]::NewGuid().ToString('N')

function Invoke-Compose {
    param([string[]]$Arguments)
    & docker compose @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "Docker Compose fallo (codigo $LASTEXITCODE)."
    }
}

Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    Invoke-Compose -Arguments @('up','-d','--wait','db','backend')
    $pgUser = (& docker compose exec -T db printenv POSTGRES_USER).Trim()
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($pgUser)) {
        throw 'No se pudo obtener el usuario de PostgreSQL.'
    }

    Invoke-Compose -Arguments @('exec','-T','db','createdb','-U',$pgUser,$testDb)
    $created = $true
    Write-Host "Base aislada de pruebas: $testDb"

    foreach ($file in (Get-ChildItem -Path './db/init' -Filter '*.sql' | Sort-Object Name | Select-Object -ExpandProperty Name)) {
        Invoke-Compose -Arguments @('exec','-T','db','psql','-v','ON_ERROR_STOP=1','-U',$pgUser,'-d',$testDb,'-f',"/docker-entrypoint-initdb.d/$file")
    }

    # La prueba del cajero abre turnos y vende; no comparte registros con el resto de la suite.
    Invoke-Compose -Arguments @('exec','-T','db','createdb','-U',$pgUser,'-T',$testDb,$cashierDb)
    $cashierCreated = $true

    # Se deriva la conexion del contenedor sin imprimir ni guardar la clave.
    # Se comprueba el nombre antes de reutilizarlo y nunca se consulta otra BD.
    $command = ': ${DATABASE_URL:?}; case "$IT_DB" in minimarket_it_*) ;; *) exit 1 ;; esac; test "$IT_CASHIER_DB" = "${IT_DB}_cajero"; base=${DATABASE_URL%/*}; export DATABASE_URL="$base/$IT_DB?schema=public"; export RECEIPTS_IT_DATABASE_URL=$DATABASE_URL MINIMARKET_IT_DATABASE_URL=$DATABASE_URL CUSTOMERS_IT_DATABASE_URL=$DATABASE_URL TRANSFERS_IT_DATABASE_URL=$DATABASE_URL SALES_IT_DATABASE_URL=$DATABASE_URL; export CASHIER_READ_IT_DATABASE_URL="$base/$IT_CASHIER_DB?schema=public"; npx tsx src/scripts-seed-dev.ts; DATABASE_URL="$CASHIER_READ_IT_DATABASE_URL" npx tsx src/scripts-seed-dev.ts; unset DATABASE_URL; npm test -- --no-file-parallelism --testTimeout=30000 --hookTimeout=30000 --reporter=verbose'
    Invoke-Compose -Arguments @('exec','-T','-e',"IT_DB=$testDb",'-e',"IT_CASHIER_DB=$cashierDb",'-e',"DEV_SEED_PASSWORD=$itPassword",'backend','sh','-ec',$command)
} finally {
    try {
        try {
            if ($cashierCreated) {
                if ($KeepDatabase) { Write-Host "Base de caja conservada: $cashierDb" }
                else { Invoke-Compose -Arguments @('exec','-T','db','dropdb','-U',$pgUser,$cashierDb) }
            }
        } finally {
            if ($created) {
                if ($KeepDatabase) { Write-Host "Base de pruebas conservada: $testDb" }
                else { Invoke-Compose -Arguments @('exec','-T','db','dropdb','-U',$pgUser,$testDb) }
            }
        }
    } finally {
        Pop-Location
    }
}
