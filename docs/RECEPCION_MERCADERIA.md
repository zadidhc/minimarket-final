# Módulo funcional: entradas (recepción) de mercadería — almacenero

**Rama:** `feat/recepcion-mercaderia` · **Base:** `991fbdf` (main) · **Responsable:** Campos Flores, Elida Andrea
**Casos de uso y reglas:** CU-04 Gestionar abastecimiento, RF-10, RN-10, RN-14, RN-15, RN-17, RN-18, RNF-02, RNF-12, RNF-13 y RNF-14. Las transiciones son las de la Tabla 5.
**Prototipos seguidos:** informe, sección 5.3.2 (Almacenero), Figuras 43 a 46.

## 1. Pantallas y correspondencia con los prototipos

| Prototipo del informe | Ruta | Qué permite |
|---|---|---|
| Figura 43, Entradas de mercadería | `/entradas` | Buscar por N.° de entrada (ENT-AAAA-NNNN), proveedor o documento y filtrar por estado. Las PENDIENTES se editan (lápiz) o se revisan; las demás se ven (ojo). |
| Figura 44, Paso 1: Registro de mercadería | `/entradas/nueva` y `/entradas/:id/editar` | Proveedor activo, sucursal destino (la del usuario), documento (guía o factura), productos del catálogo con cantidad y costo, y total. **Guardar borrador** o **Revisar y confirmar**. |
| Figura 45, Paso 2: Revisión y confirmación | `/entradas/:id` (si está PENDIENTE) | Resumen e **impacto en el costo promedio**: stock actual → resultante y costo actual → nuevo. **Volver a editar**, **Guardar como borrador**, **Confirmar entrada** y **Anular entrada**. |
| Figura 46, Detalle de entrada | `/entradas/:id` (RECIBIDA o ANULADA) | Solo lectura: datos, productos y **movimientos de inventario generados** (stock anterior → nuevo y costo promedio resultante). Incluye **Imprimir constancia**. |

**Diferencias con el prototipo, decididas a propósito:**
- **Estados:** se respetan los estados del MER y de la indicación del equipo: **PENDIENTE, RECIBIDA y ANULADA**. El prototipo muestra «BORRADOR» y «CONFIRMADA»; aquí equivalen a PENDIENTE y RECIBIDA.
- **Código ENT-AAAA-NNNN:** es solo de presentación. Se forma con el año de registro (hora de Lima) y el id de `stock_receipts`, sin columnas nuevas.
- **Lote y vencimiento:** por ahora muestra «No aplica». Los productos que controlan vencimiento aparecen deshabilitados («requiere lote»), según la indicación inicial del equipo.
- **Sucursal destino:** es la sucursal asignada al usuario y no se puede cambiar. El almacenero solo opera su sucursal.
- **Fuera del alcance de esta rama:** las pantallas de Proveedores (Figuras 47 a 49) y el menú «Proyectado» (Transferencias y Mermas).

## 2. Confirmación en una sola transacción

`StockReceiptService.confirm()` se ejecuta dentro de `TransactionPort.run()`, que en PostgreSQL usa `PrismaTransactionManager` con una transacción ACID. Hace estos pasos:

1. `SELECT … FOR UPDATE` de la recepción y sus líneas, y comprobación de que siga **PENDIENTE**. Una segunda confirmación simultánea espera, encuentra RECIBIDA y recibe 409.
2. Para cada línea, en orden de producto (para evitar interbloqueos):
   - se bloquea o crea el inventario `(branch_id, product_id)` (RN-10);
   - `applyEntry` calcula el nuevo stock y el **costo promedio ponderado**;
   - se actualiza `inventories`;
   - se inserta en `inventory_movements` el movimiento `ENTRADA`, con motivo `RECEPCION_MERCADERIA`, `stock_receipt_item_id`, `unit_cost` y el usuario responsable (RNF-12).
3. `status = 'RECIBIDA'` y `confirmed_at = now()`.

Si cualquier paso falla (por ejemplo, el stock superaría el máximo de `numeric(7,3)`), **se revierte todo** (RNF-02).

**Costo promedio ponderado**

```
nuevo costo = (stock actual × costo actual + cantidad recibida × costo recibido) / (stock actual + cantidad recibida)
```

- Se calcula con enteros escalados (`BigInt`) y se redondea a 4 decimales.
- Ejemplo verificado (EV-29 y EV-31): 24 u a S/ 6.50 y luego 12 u a S/ 7.10 dan **S/ 6.7000**.

**Proyección del Paso 2 y movimientos del detalle**
- **Paso 2:** muestra lo que pasaría si se confirmara ahora, con el stock y el costo actuales de la sucursal.
- **Detalle:** el «stock anterior → nuevo» se **reconstruye** recorriendo el historial de `inventory_movements` (`replayMovements`), porque el MER no guarda esos valores y no se quiso cambiarlo.
- Esta reconstrucción supone que todo cambio de stock queda registrado como movimiento (RN-15).

## 3. Arquitectura (hexagonal, igual que catalog y auth)

```
backend/src/modules/procurement/
  domain/StockReceipt.ts                  validación, transiciones, costo promedio y reconstrucción del historial
  application/ports/StockReceiptRepository.ts    puerto de salida
  application/use-cases/StockReceiptService.ts   list, options, get (+proyección/movimientos), create, update, confirm, cancel
  infrastructure/http/stockReceiptRoutes.ts      adaptador de entrada (Express)
  infrastructure/persistence/PrismaStockReceiptRepository.ts    PostgreSQL (SQL parametrizado)
  infrastructure/persistence/MemoryStockReceiptRepository.ts    memoria (pruebas y PERSISTENCE=memory)
backend/src/config/procurementContainer.ts       inyección de dependencias
frontend/src/components/artico/Receiving.tsx     pantallas (Figuras 43 a 46) con componentes Ártico existentes
frontend/src/components/artico/receiving.css     estilos SOLO del módulo (clases entry-*): pasos, resumen y tarjetas móviles
```

**Patrones y principios:**
- **Repository + Adapter:** las versiones Prisma y memoria implementan el mismo puerto (LSP).
- **Unit of Work:** `TransactionPort`.
- **DIP:** el servicio depende de los puertos.
- **SRP:** las rutas solo traducen HTTP, el servicio coordina y el dominio calcula.

**Sin cambios en el MER, el esquema Prisma, los seeds ni los estilos generales.** Solo se tocaron unas líneas de archivos existentes:
- `app.ts`: registro de la ruta.
- `ArticoShell.tsx`: opción «Entradas de mercadería» del almacenero.
- `Root.tsx`: rutas permitidas.
- `i18n`: textos en inglés.

## 4. API

Todas las rutas exigen sesión, rol **ALMACENERO o ADMINISTRADOR** y el permiso **`procurement:manage`**. Siempre trabajan sobre la **sucursal del usuario**: una entrada de otra sucursal responde 404.

| Método | Ruta | Resultado |
|---|---|---|
| GET | `/api/stock-receipts?status=&q=&page=&pageSize=` | `{ items, total }`. `q` acepta `ENT-2026-0085`. |
| GET | `/api/stock-receipts/options` | Proveedores y productos activos, con categoría, stock y costo promedio de la sucursal. |
| GET | `/api/stock-receipts/:id` | Detalle. Si está PENDIENTE, `items[].impact` trae la proyección; si está RECIBIDA, trae `movements[]`. |
| POST | `/api/stock-receipts` | Crea la entrada PENDIENTE (201). |
| PUT | `/api/stock-receipts/:id` | Edita una entrada PENDIENTE (reemplaza cabecera y líneas). Responde 409 si no está PENDIENTE. |
| POST | `/api/stock-receipts/:id/confirm` | RECIBIDA: actualiza stock, movimiento y costo promedio. Responde 409 si no está PENDIENTE. |
| POST | `/api/stock-receipts/:id/cancel` | ANULADA, sin tocar el stock. Responde 409 si no está PENDIENTE. |

**Cuerpo de POST y PUT:** `{ supplierId, documentType: 'GUIA_REMISION'|'FACTURA'|'BOLETA'|'OTRO'|null, documentNumber, notes, items:[{ productId, quantity, unitCost }] }`.

**Validaciones:**
- proveedor existente;
- de 1 a 100 líneas, sin productos repetidos;
- cantidad > 0 y ≤ 9999.999, con hasta 3 decimales;
- costo ≥ 0 y ≤ 999.9999, con hasta 4 decimales;
- producto activo y sin lote;
- si se indica el tipo de documento, también su número.

## 5. Usabilidad (Gestalt y Nielsen)

- **Visibilidad del estado:** indicador de pasos 1 → 2, insignias de estado con ícono y texto (no solo color), avisos tras guardar, confirmar o anular, y botones deshabilitados mientras se procesa.
- **Prevención de errores:**
  - validación por campo, con el mensaje junto al campo;
  - no se agrega dos veces el mismo producto;
  - los productos con lote aparecen deshabilitados;
  - se pide confirmación antes de confirmar o anular;
  - se avisa al salir con cambios sin guardar.
- **Control y libertad:** «Volver a editar», «Guardar borrador» y «Anular entrada» mientras esté PENDIENTE.
- **Reconocimiento antes que recuerdo:** proveedores y productos se eligen en listas; al elegir un producto se muestran su stock y su costo actuales.
- **Proximidad y región común:** paneles separados para el proveedor y el documento, los productos y el resumen.
- **Accesibilidad:** etiquetas en cada campo, `aria-invalid` y `aria-describedby` en los errores, `role=status`, navegación con teclado y el listado como tarjetas en celular (390 px, sin desplazamiento horizontal).

## 6. Pruebas

```powershell
docker compose exec -T backend npm run typecheck
docker compose exec -T backend npm test
docker compose exec -T frontend npm run build
docker compose exec -T frontend npm run test:i18n
# Integración con PostgreSQL real (crea datos marcados PRUEBA-IT y los limpia al final):
docker compose exec -T -e RECEIPTS_IT_DATABASE_URL="postgresql://USUARIO:CLAVE@db:5432/BD?schema=public" backend npx vitest run tests/procurement.postgres.test.ts
```

- `tests/procurement.test.ts` (10 pruebas):
  - dominio: validaciones, transiciones, costo promedio y reconstrucción del historial;
  - casos de uso: PENDIENTE sin stock, confirmación, doble confirmación, anulación, lotes, otra sucursal, edición, proyección, movimientos y búsqueda ENT-AAAA-NNNN;
  - API HTTP: 401, 403 y flujo completo.
- `tests/procurement.postgres.test.ts` (4 pruebas): confirmación real, edición de una PENDIENTE, **reversión total** ante un fallo y **dos confirmaciones simultáneas**.

**Resultado:** typecheck correcto; `npm test` con 35 pruebas aprobadas (4 de integración omitidas sin la variable); con la variable, 4 de 4; `npm run build` y `test:i18n` (9/9) correctos.

## 7. Evidencias (`docs/evidencias/capturas/entradas/`)

| Archivo | Muestra (prototipo) |
|---|---|
| EV-23-Entradas-Listado-Vacio | Listado sin entradas (Fig. 43). |
| EV-24-Paso1-Validaciones | Errores por campo al continuar sin datos (Fig. 44). |
| EV-25-Paso1-Registro-Mercaderia | Proveedor, guía, dos productos, categoría del producto elegido y total (Fig. 44). |
| EV-26-Paso2-Revision | Revisión con impacto en stock y costo (Fig. 45). |
| EV-27-Dialogo-Confirmacion | Confirmación explícita antes de afectar el stock. |
| EV-28-Detalle-Confirmado | Detalle de solo lectura con movimientos (Fig. 46). |
| EV-29-Paso2-Impacto-Costo-Promedio | Segunda entrada: 24 → 36 u y S/ 6.50 → S/ 6.70. |
| EV-30-Editar-Pendiente | «Volver a editar» una PENDIENTE. |
| EV-31-Detalle-Movimientos-Stock | Movimientos generados: stock anterior → nuevo y costo resultante. |
| EV-32-Entrada-Anulada | Entrada ANULADA, sin cambios en el stock. |
| EV-33-Listado-Estados | Listado con PENDIENTE, ANULADA y RECIBIDA y aviso de borrador. |
| EV-34-Existencias-Actualizadas | Existencias con stock y costo promedio resultantes. |
| EV-35 / EV-36 | Vista celular (390 px): listado en tarjetas y Paso 1. |
| EV-37-Listado-Ingles | Internacionalización ES → EN. |
| EV-38-Vitest-Entradas | Typecheck y pruebas unitarias, HTTP e integración con PostgreSQL. |

> **Ojo:** las capturas se tomaron en un entorno de desarrollo local con PostgreSQL 16 temporal, el DDL y los seeds del repositorio, y los usuarios de `scripts-seed-dev.ts`. No es el Docker del equipo (postgres:18). Si el docente pide evidencia de ese entorno, conviene repetir el flujo en `docker compose`.

## 8. Pendiente

- Recepción **con lote**: elegir o crear el lote (código y vencimiento) y actualizar `batches.quantity_available` en la misma transacción.
- Pantallas de **Proveedores** (Figuras 47 a 49).
