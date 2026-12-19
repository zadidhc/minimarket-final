# Resultados de pruebas

Base exportada: 2e7fd7b. Entorno de verificación: Node 24.24.0, npm 11.21.3; dependencias instaladas reutilizadas de una copia anterior, con Prisma generado para un schema idéntico. No equivale a una instalación nueva con npm ci.

| Prueba | Línea base | Lote actualizado |
|---|---:|---:|
| Backend: npm run typecheck | Correcto | Correcto |
| Backend: npm test, sin URL PostgreSQL | 52 aprobadas, 5 omitidas | 68 aprobadas, 5 omitidas |
| Frontend: npm run build | No repetido en base | Correcto |
| Frontend: npm run test:forms | No repetido en base | 8 aprobadas |
| Frontend: npm run test:i18n | No repetido en base | 9 aprobadas |
| Frontend: tsc noUnusedLocals/noUnusedParameters | 17 diagnósticos antes | Sin diagnósticos |
| PostgreSQL real (5 pruebas) | No ejecutado | Pendiente de entorno Windows / CI |
| Playwright / axe | No ejecutado | No ejecutado (binario/dependencia ausentes) |
| GitHub Actions | No existía workflow | Configurado, pendiente de ejecución |

La suite backend añade 16 pruebas: paginación (6), persistencia (2), políticas HTTP (4), traducción de errores de Organización (4). No se eliminaron pruebas existentes. Se conservaron reglas y mensajes donde era posible; consultas fuera del rango de los tests no se consideran formalmente verificadas.

## Reproducción en Windows desde el directorio raíz

Con Docker Desktop abierto y Compose iniciado:

```powershell
docker compose exec backend npm run typecheck
docker compose exec frontend npm run build
docker compose exec frontend npm run test:forms
docker compose exec frontend npm run test:i18n
docker compose exec frontend npx --no-install tsc --noEmit --noUnusedLocals --noUnusedParameters
powershell -ExecutionPolicy Bypass -File .\scripts\test-postgres.ps1
```

El último script crea y elimina una base aislada; jamás apunta a la base operativa. Resultado esperado si la integración pasa: 73 pruebas del backend, sin omisiones; no registrar esta cifra como resultado real hasta ejecutar. GitHub Actions usa una base exclusiva de CI con credenciales ficticias; no utiliza datos de producción.
