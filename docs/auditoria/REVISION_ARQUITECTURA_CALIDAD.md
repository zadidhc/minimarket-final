# Revisión de arquitectura y calidad · 41e2fe0

**Base evaluada:** `feat/operaciones-estabilizacion`, commit `41e2fe0`. El alcance de esta nota es arquitectura/backend y trazabilidad de los RNF de la Tabla 2 del informe académico *Informe Minimarket Integrado V3 Colaborativo*. Los umbrales son del proyecto, no de ISO. [ISO/IEC 25010:2023 (edición 2, ficha oficial)](https://www.iso.org/standard/78176.html) define un modelo de calidad del producto con nueve características, utilizable para especificar, medir y evaluar requisitos; esta revisión no certifica conformidad, ni confunde compatibilidad funcional con accesibilidad. **Parcial** = evidencia de una parte, no aceptación; **No cumple** = brecha constatada; **Sin evidencia** = prueba o ambiente de aceptación no disponible.

## Matriz de los 15 requisitos no funcionales

| ID y característica / subcaracterística (según informe) | Criterio contractual y aceptación | Resultado en esta base |
|---|---|---|
| RNF-01 · Adecuación funcional / corrección funcional | Subtotales, descuentos, impuestos, total de venta y diferencias de caja exactos en el **100 % de 100 casos**, incluidas cantidades decimales y distintos medios de pago. | **Parcial.** `Sale.ts` valida importes en centavos y `PrismaSaleRepository` calcula importes de venta con aritmética decimal/SQL; `CashShift.ts` calcula diferencia en centavos. `sales-domain.test.ts`, `sales.postgres.test.ts` y `cash-shifts.postgres.test.ts` contienen ejemplos, no una matriz de 100 con oráculo independiente. |
| RNF-02 · Seguridad / integridad | Confirmación de ventas, recepción y ejecución de transferencias atómicas. En **100 fallos inducidos**, **0** actualizaciones parciales de existencias, líneas o movimientos. | **Parcial.** Bloqueos/estado y transacciones observables; casos de reversión por serie faltante (venta), línea fallida (recepción) y saldo insuficiente (transferencia). Falta la campaña de 100 fallos que compare estados pre/post de inventario, lotes, líneas, movimientos, venta, pago y comprobante. |
| RNF-03 · Eficiencia de desempeño / comportamiento temporal | Con **20 usuarios concurrentes** y comunicación normal al servidor central: **p95 ≤ 2 s** en productos, **≤ 3 s** en confirmación de venta y **≤ 10 s** en reportes. | **Sin evidencia.** El tiempo total de Vitest o de un navegador aislado no es latencia p95 ni reproduce la carga. Medir por operación con dataset y entorno declarados. |
| RNF-04 · Eficiencia de desempeño / capacidad | **Al menos 20 usuarios autenticados simultáneos** en una BD central sin pérdida de registros ni violaciones de integridad; incluir ventas, consultas de inventario y abastecimiento. | **Parcial.** Hay carreras de dos confirmaciones de venta/recepción, apertura de turno y despacho según suites específicas. No hay mezcla representativa de 20 usuarios ni reconciliación de toda la prueba. |
| RNF-05 · Compatibilidad / interoperabilidad | Para integraciones habilitadas, formatos y protocolos pactados, **100 %** de respuestas válidas del conjunto de prueba interpretadas y detección de respuestas inválidas sin datos inconsistentes. | **Sin evidencia / no aplicable a la candidata interna.** No se activaron servicios de consulta DNI/RUC ni emisión fiscal; un comprobante interno no demuestra interoperabilidad. Reevaluar cuando exista un adaptador externo y un sandbox autorizado. |
| RNF-06 · Flexibilidad / adaptabilidad | Ejecutar todos los casos principales sin bloqueos en las **2 últimas versiones estables** de **Chrome, Edge y Firefox**, ancho **≥768 px**. | **Parcial.** La suite del repositorio ofrece escenarios de navegador acotados; pruebas a 320/390 px son adicionales, no reemplazan el criterio. Chromium y WebKit de Playwright no equivalen a Chrome/Edge/Safari comerciales. Consolidar matriz por versión, caso y ancho, sin afirmar equivalencias. |
| RNF-07 · Capacidad de interacción / protección contra errores del usuario | Campos obligatorios e inválidos visibles antes de confirmar; confirmación explícita de cierre de turno, ajustes de inventario y despacho. En **100 %** de entradas inválidas de la suite, mensaje con campo **y** causa. | **Parcial.** `FormField`, confirmaciones de caja y despacho, validación de registro/cobro y errores accesibles en flujos muestreados. El ajuste de inventario independiente no está demostrado; faltan catálogos de invalidación por campo/formulario, teclado y anuncios reales. |
| RNF-08 · Fiabilidad / disponibilidad | **≥99,5 %** durante el horario de atención de sucursales, excluyendo mantenimiento planificado; medir capacidad de consultar y registrar. | **Sin evidencia.** `compose.yaml` dispone de healthchecks/reinicio, no de una serie operativa de disponibilidad ni de sondas de lectura y escritura. |
| RNF-09 · Fiabilidad / recuperabilidad | Respaldo automático **diario** de PostgreSQL **fuera del servidor principal**; restauración **≤4 h** con antigüedad recuperada **≤24 h** respecto al último respaldo válido. | **Sin evidencia.** Volumen y restauración de semilla/DDL no son backup externo ni ensayo RTO/RPO; hace falta programación, prueba de restauración separada y timestamps. |
| RNF-10 · Seguridad / confidencialidad y autenticidad | Contraseñas derivadas con sal individual, nunca planas; sesión expira tras **30 min de inactividad**; sin sesión válida se rechaza acceso protegido. | **No cumple íntegramente.** `ScryptPasswordHasher` deriva con sal aleatoria individual y `requireAuth` protege API; `authContainer` establece **8 h absolutas** por defecto, `HmacTokenService` no registra actividad. Una duración absoluta de 30 minutos tampoco sería expiración por inactividad. Diseñar política del servidor, revocación apropiada y pruebas de actividad/reinicio de temporizador. |
| RNF-11 · Seguridad / confidencialidad e integridad | En Internet, HTTPS con **TLS ≥1.2**; entradas validadas antes de procesar; **0** hallazgos críticos de inyección SQL, ejecución no autorizada de scripts o acceso indebido en pruebas de seguridad. | **Parcial.** Rutas protegidas, validadores y SQL parametrizado en los adaptadores revisados. Compose es local y HTTP; no se verificó despliegue público ni se ejecutó una campaña autorizada de seguridad. La ausencia de informe no equivale a ausencia de vulnerabilidades. |
| RNF-12 · Seguridad / responsabilidad | En **100 de 100 operaciones** se debe identificar autor y fecha/hora de confirmación de venta, movimiento, recepción, transferencia y apertura/cierre de caja. | **Parcial.** `cash_shifts` registra usuario y fechas; `inventory_movements` registra actor y hora; recepción distingue `received_at` de `confirmed_at`. Venta conserva FK a turno y actualiza occurred_at al confirmar; comprobante y movimientos aportan evidencia adicional, pero no hay registro separado de fecha de creación más historial de cambios de estado. Transferencia conserva alta/autor en cabecera y actor/fecha por movimiento en despacho/recepción; la cancelación no genera movimiento ni guarda actor/hora específicos. Falta el muestreo cruzado de 100 y una traza explícita de todas las transiciones. |
| RNF-13 · Mantenibilidad / modularidad | Monolito modular hexagonal; dominio sin Express, Prisma ni UI; **0** ciclos entre módulos y **0** imports directos de infraestructura dentro del dominio. | **Verificado estáticamente en el alcance definido.** 10 archivos de dominio y 9 módulos revisados; cero infracciones y ciclos según el método de abajo. No implica arquitectura uniforme en todos los adaptadores. |
| RNF-14 · Mantenibilidad / capacidad de prueba | Reglas y casos de uso ejecutables sin servidor HTTP ni BD real, mediante dobles de puertos; cobertura de **instrucciones ≥70 %** en dominio/aplicación. | **Parcial.** Vitest 5.1.2 + V8: **75,24 %** de instrucciones agregadas (**626/832**), dominio **81,84 %** (347/424), aplicación **68,38 %** (279/408), ramas **70,39 %** (566/804). La métrica agregada supera el 70 %, pero faltan casos aislados: `SaleService`, `TransferService`, `CustomerService` y `SupplierService` registraron **0 %** de instrucciones ejecutadas sin PostgreSQL; las pruebas de dominio no cubren esos casos de uso por sí solas. Caja delega el puerto a un adaptador que también gestiona SQL. |
| RNF-15 · Fiabilidad / tolerancia a fallos | Detectar y mostrar desconexión; bloquear **nuevos envíos** hasta recuperar; reconciliar con servidor resultados no confirmados **antes** de darlos por completados; **sin** cola local de sincronización. | **No cumple íntegramente.** No se encontró política central de conexión, bloqueo preventivo ni reconciliación de respuesta perdida después del commit. POS sólo da éxito tras respuesta y varias pantallas muestran errores; eso no basta. Selección local es un borrador de UI, no una cola offline. Probar pérdida antes de enviar y después de commit, recuperación y consulta de estado. |

### Reproducir la cobertura

Desde `backend/` en un entorno temporal: instalar dependencias bloqueadas, generar cliente Prisma (no requiere conexión), e instalar `@vitest/coverage-v8@5.1.2` con `--no-save --package-lock=false`. Ejecutar sin variables de integración de PostgreSQL:

```sh
npm exec vitest -- run --no-file-parallelism --coverage.enabled --coverage.provider=v8 \
  --coverage.include='src/modules/**/domain/**/*.ts' \
  --coverage.include='src/modules/**/application/**/*.ts' \
  --coverage.reporter=text-summary --coverage.reporter=json-summary
```

**12 archivos aprobados / 6 suites omitidas; 90 pruebas aprobadas / 18 omitidas.** Algunas pruebas de rutas usan un servidor HTTP local de prueba; la medición excluye infraestructura y no acredita que todo caso de uso tenga su prueba unitaria con dobles. No comparar este porcentaje con cobertura de todo el backend o con la suite de integración. No se modificaron dependencias ni lockfiles rastreados.

## Dependencias y límites de la implementación

- Grafo de fuentes TS rastreadas en `backend/src`: **77 archivos, 211 aristas internas**. Se inspeccionaron imports y reexportaciones estáticas, incluyendo tipos; resolución relativa `.js` → `.ts`; cliente Prisma generado y paquetes externos quedaron como nodos de frontera. No hay ciclos en archivos ni en el grafo contraído; no se cuenta como dependencia de dominio la composición desde `app.ts`. Los 8 enlaces cruzados son `cash/catalog/customers/organization/procurement/sales/transfers/users → auth`; validación de contacto de Usuarios referencia `shared/validation` puro. La dirección inversa no aparece. Las observaciones son estáticas y no prueban límites que se formen por las tablas compartidas o SQL en tiempo de ejecución.
- Adaptadores de entrada Express hacen de **GRASP Controller** (`createSaleRouter`, `createStockReceiptRouter`, `createTransferRouter`): autentican/seleccionan operación, no calculan importes. **Information Expert**: `validatePaymentTotal` en `Sale.ts` conoce los pagos, `CashShift.ts` el saldo esperado, y `StockReceiptService` el costo promedio de recepción. **Indirection / Protected Variations**: repositorios y `TransactionPort` aíslan la persistencia en catálogo, recepción, usuarios y ventas; `PrismaTransfers` y `PrismaSaleRepository` siguen acoplados semánticamente a tablas operativas comunes.
- **SOLID:** SRP visible al separar validación, HTTP, caso de uso y repositorio en clientes y recepción; `PrismaCashShiftService` reúne consultas y parte de reglas, y `PrismaSaleRepository` concentra persistencia, inventario y comprobantes. DIP en `SaleService(repo, transaction)` y `StockReceiptService(repo, transactions)`. ISP visible en `UserRepository`, `PasswordHasher` y `TokenService`, usados por `AuthService`; `StockReceiptRepository` y `SaleRepository` son más amplios. Cambiar memoria/Prisma por composición ejemplifica OCP en catálogo, no significa que todos los módulos sean extensibles así. Los adaptadores son sustituibles sólo dentro del contrato que comparten, no equivalentes transaccionalmente: no se certifica LSP para todos los escenarios.
- **Repository / Adapter e inyección**: `CatalogRepository` ← `MemoryCatalogRepository` / `PrismaCatalogRepository`; `StockReceiptRepository` ← `MemoryStockReceiptRepository` / `PrismaStockReceiptRepository`; `TransactionPort` ← `MemoryTransactionManager` / `PrismaTransactionManager`. `catalogContainer` y `persistenceMode` conectan `PERSISTENCE=prisma|memory`; caja, venta y transferencias operan contra PostgreSQL, no se ofrece una falsa paridad con modo memoria.
- **Strategy + Factory**: `LocaleFormattingStrategy` ← `IntlFormattingStrategy` ← `SpanishPeruFormattingStrategy` / `EnglishUSFormattingStrategy`; `LocaleStrategyFactory.create(locale)` elige y `LocalizationService.setStrategy` cambia formato; `i18n/index.ts` expone ese servicio a React. `getPrismaClient` reutiliza una instancia por URL actual (no un Singleton global entre procesos).
- **Composición y feedback de UI:** `FormPage`, `FormField`, `FormActions`, `OperationDialog` sobre `ConfirmDialog`, `EntryScrollTable`, `ArticoButton` y el encabezado contextual comparten interacción/visualización. No se llama patrón GoF a cada componente. `InventarioVentasPort`, `TurnoCajaConsultaPort` y `GenerarComprobantePort` de `SharedPorts.ts` existen como contratos de diseño, pero no tienen consumidores en este commit; la operación está orquestada por `SaleService` con `SaleRepository`, no por tres servicios separados en producción.

## Cambio exacto de DDL y actualización posterior

La comparación `git diff e3b94a6..41e2fe0 -- db/init db/patches backend/prisma` sólo agrega `public.cash_register_assignments(user_id bigint NOT NULL, cash_register_id bigint NOT NULL)`: PK compuesta `(user_id,cash_register_id)`, dos FK `ON DELETE CASCADE` a usuarios y cajas, e índice `idx_cash_register_assignments_register_id` sobre caja. No reemplaza tablas de ventas ni turnos, no altera restricciones existentes, ni agrega control por sucursal a la FK. La aplicación verifica caja activa y asignada en la sucursal activa, usuario/permiso, y conserva las reglas de apertura/cierre; la provisión documentada añade explícitamente esa verificación. No hay editor administrativo de asignaciones. Una BD nueva crea la tabla por `db/init/01-schema.sql`; en existentes se aplica `db/patches/02-cash-register-assignments.sql` (idempotente), con instructivo `.md` y mapeo Prisma. El seed asigna sólo la caja demo a una cuenta demo, no a personal real. No se cambiaron los históricos.

Tras cerrar la candidata: sincronizar **modelo entidad-relación/diccionario** (asignación M:N; provisión y relaciones con caja/sucursal/usuario), **diagrama de clases/paquetes** (interfaces e implementaciones reales), **secuencias** de venta/FEFO/pagos, recepción, caja y transferencia (límites y locks), **README/Compose/migración** de instalación, **matriz RF/CU y RNF** con casos, dataset, versiones y SHA, y **diagramas de interfaz/evidencias** sólo con capturas finales de la versión congelada. Mantener los artefactos viejos como históricos, no sustituir una evidencia de estado persistente por prototipos o datos de ejemplo. Sin cambio de `main`.

### Nota de la candidata revisada

La matriz principal describe `41e2fe0`. Las correcciones posteriores conservan las dependencias de dominio: el recuento en `377e9db` dio 77 archivos, 216 enlaces estáticos, nueve módulos y cero ciclos o imports de infraestructura en dominio. En `6c80cb4`, tras las pruebas aisladas de SaleService y TransferService, la cobertura pasó a 83,75 % en conjunto y 78,82 % en aplicación, con CustomerService y SupplierService aún sin pruebas aisladas. El ensayo de lecturas locales con 20 sesiones sólo sustenta parcialmente RNF-03/04. La sesión ahora se contrasta con el alcance vigente en cada solicitud protegida; **no** se agregó el vencimiento de 30 min por inactividad, ni una política de recuperación de respuesta incierta. No hubo cambios de DDL desde `41e2fe0`.

## Anexo textual: decisiones de diseño sustentadas en código real

Son fragmentos literales recuperados de Git. Los SHA fijan la versión de cada fragmento; todos pertenecen al historial preservado. La clasificación evita equiparar un mecanismo de persistencia o de composición con un patrón GoF.

### Strategy — GoF, de comportamiento

**Problema:** mostrar valores y fechas en castellano peruano o inglés, sin recalcular ventas ni sustituir la moneda del negocio. **Justificación:** la presentación cambia en ejecución; el servicio delega los formatos a un contrato en lugar de repetir condiciones en las pantallas. **Símbolos:** `SpanishPeruFormattingStrategy`, `EnglishUSFormattingStrategy`, `LocalizationService.setStrategy` y `formatCurrency`.

**Ruta:** `frontend/src/i18n/LocaleFormattingStrategy.ts` (líneas 61–73) · **SHA:** `f95cb4aa75d4e15addc86d2b8da9fb1bae25cbda`.

```ts
export class SpanishPeruFormattingStrategy extends IntlFormattingStrategy {
  readonly locale = 'es' as const;
  readonly languageTag = 'es-PE';
  readonly regionalTag = 'es-PE';
  protected readonly currencyDisplay = 'symbol' as const;
}
export class EnglishUSFormattingStrategy extends IntlFormattingStrategy {
  readonly locale = 'en' as const;
  readonly languageTag = 'en';
  readonly regionalTag = 'en-US';
  // PEN explicitly identifies the business currency to English speakers.
  protected readonly currencyDisplay = 'code' as const;
}
```

**Ruta:** `frontend/src/i18n/LocaleFormattingStrategy.ts` (líneas 85–94) · **SHA:** `f95cb4aa75d4e15addc86d2b8da9fb1bae25cbda`.

```ts
export class LocalizationService {
  private strategy: LocaleFormattingStrategy;
  constructor(strategy: LocaleFormattingStrategy) { this.strategy = strategy; }
  setStrategy(strategy: LocaleFormattingStrategy): void { this.strategy = strategy; }
  get languageTag(): string { return this.strategy.languageTag; }
  get regionalTag(): string { return this.strategy.regionalTag; }
  formatCurrency(value: number, fractionDigits = 2): string { return this.strategy.formatCurrency(value, fractionDigits); }
  formatReferenceCurrency(pen: number, penPerUsd: number, fractionDigits = 2): string {
    return '≈ ' + this.strategy.formatCurrency(convertPenToUsd(pen, penPerUsd), fractionDigits, 'USD');
  }
```

Las dos subclases establecen parámetros regionales para el formateo común con Intl. El contexto puede recibir otra estrategia con el mismo contrato. El cambio de formato no altera el valor de la venta; la conversión referencial a USD se marca como aproximada. Agregar un idioma requiere registrar la estrategia y añadir traducciones; no es configuración ilimitada.

### Fábrica simple / registro de instancias — creacional, no Factory Method de GoF

**Problema:** elegir de manera coherente la implementación de formato que corresponde al idioma seleccionado. **Justificación:** una sola tabla determina la correspondencia; los componentes no crean estrategias por separado. **Símbolo:** `LocaleStrategyFactory.create`.

**Ruta:** `frontend/src/i18n/LocaleFormattingStrategy.ts` (líneas 75–83) · **SHA:** `f95cb4aa75d4e15addc86d2b8da9fb1bae25cbda`.

```ts
export class LocaleStrategyFactory {
  private static readonly strategies: Record<Locale, LocaleFormattingStrategy> = {
    es: new SpanishPeruFormattingStrategy(),
    en: new EnglishUSFormattingStrategy(),
  };
  static create(locale: Locale): LocaleFormattingStrategy {
    return this.strategies[locale];
  }
}
```

La operación estática selecciona una instancia ya creada del registro de locales. No hay una jerarquía de creadores que delegue la construcción a subclases, por lo que no se presenta como Factory Method ni como Abstract Factory.

### Repository — patrón de persistencia, no GoF

**Problema:** un caso de uso de catálogo necesita leer/guardar productos y categorías sin conocer SQL, Prisma ni la estructura en memoria. **Justificación:** el puerto usa tipos de dominio y la composición es responsable del adaptador. **Símbolos:** `CatalogRepository`, `PrismaCatalogRepository`, `MemoryCatalogRepository`, `catalogRepository`.

**Ruta:** `backend/src/modules/catalog/application/ports/CatalogRepository.ts` (líneas 1–18) · **SHA:** `71ca87cf6b93a77851c0b4ec577414f565491b1a`.

```ts
import type { Category, CategoryInput } from '../../domain/Category.js';
import type { ProductInput, ProductOutput, ProductStatus } from '../../domain/Product.js';
export type ProductFilters = { q?:string; categoryId?:string; status?:string; page:number; pageSize:number };
// PUERTO DE SALIDA: contrato de operaciones que deben implementar
// tanto PrismaCatalogRepository como MemoryCatalogRepository.
export interface CatalogRepository {
  list(filters:ProductFilters):Promise<{items:ProductOutput[];total:number}>;
  get(id:string):Promise<ProductOutput | null>;
  categories():Promise<Category[]>;
  getCategory(id:string):Promise<Category|null>;
  createCategory(input:CategoryInput):Promise<Category>;
  updateCategory(id:string,input:CategoryInput):Promise<Category>;
  create(input:ProductInput):Promise<ProductOutput>;
  update(id:string,input:ProductInput):Promise<ProductOutput>;
  // Cambia ACTIVO/INACTIVO conservando el producto.
  setStatus(id:string,status:ProductStatus):Promise<ProductOutput>;
  delete(id:string):Promise<{id:string}>;
}
```

**Ruta:** `backend/src/config/catalogContainer.ts` (líneas 13–18) · **SHA:** `f95cb4aa75d4e15addc86d2b8da9fb1bae25cbda`.

```ts
export function catalogRepository(): CatalogRepository {
  if (instance) return instance;
  const mode = persistenceMode();
  if (mode === 'memory') return (instance = new MemoryCatalogRepository());
  return (instance = new PrismaCatalogRepository(getPrismaClient()));
}
```

El mismo caso de uso recibe el contrato y no el ORM. El contenedor elige el adaptador según el entorno. La variante en memoria permite pruebas de contrato, pero no reemplaza las pruebas de bloqueo, transacción o persistencia de PostgreSQL.

### Adapter — GoF estructural y rol explícito de la arquitectura hexagonal

**Problema:** PostgreSQL/Prisma ofrece una API concreta de transacción mientras la aplicación necesita un contexto opaco. HTTP, por su parte, entrega solicitudes, no llamadas de caso de uso. **Justificación:** traducir en el borde evita introducir Express o el cliente generado en el dominio. **Símbolos:** `PrismaTransactionManager.run`, `TransactionPort` y `createSaleRouter`.

**Ruta:** `backend/src/shared/infrastructure/prisma/PrismaTransactionManager.ts` (líneas 23–29) · **SHA:** `f95cb4aa75d4e15addc86d2b8da9fb1bae25cbda`.

```ts
export class PrismaTransactionManager implements TransactionPort {
  constructor(private readonly db: PrismaClient) {}

  async run<T>(work: (tx: TransactionContext) => Promise<T>): Promise<T> {
    return this.db.$transaction((tx) => work(tx));
  }
}
```

**Ruta:** `backend/src/modules/sales/infrastructure/http/saleRoutes.ts` (líneas 20–31) · **SHA:** `f95cb4aa75d4e15addc86d2b8da9fb1bae25cbda`.

```ts
    res.status(201).json(await getService().save(currentAuthUser(res), null, req.body));
  });
  router.put('/sales/:id', ...guard, async (req, res) => {
    res.json(await getService().save(currentAuthUser(res), req.params.id, req.body));
  });
  router.post('/sales/:id/confirm', ...guard, async (req, res) => {
    res.json(await getService().confirm(currentAuthUser(res), req.params.id, req.body));
  });
  router.post('/sales/:id/cancel', ...guard, async (req, res) => {
    res.json(await getService().cancel(currentAuthUser(res), req.params.id));
  });
  return router;
```

El adaptador de salida transforma la operación del puerto en una transacción real y pasa el cliente transaccional a las implementaciones de persistencia. El adaptador de entrada entrega al caso de uso el actor, el identificador y el cuerpo; convierte el resultado en HTTP. No se afirma que cada adaptador del proyecto sea una implementación formal de toda la plantilla GoF.

### SOLID y GRASP: decisiones observables y límites

**DIP + Controller + Protected Variations.** `SaleService` recibe `SaleRepository` y `TransactionPort`; no crea Express ni Prisma. La ruta anterior es Controller (GRASP): recibe la operación del sistema; el caso de uso coordina el orden y decide si puede escribirse, y el repositorio materializa la operación. **Responsabilidades:** proteger turno, borrador y pago en la transacción; una consulta de la interfaz no confirma la venta.

**Ruta:** `backend/src/modules/sales/application/use-cases/SaleService.ts` (líneas 5–6) · **SHA:** `f95cb4aa75d4e15addc86d2b8da9fb1bae25cbda`.

```ts
export class SaleService {
  constructor(private readonly repo: SaleRepository, private readonly transaction: TransactionPort) {}
```

**Ruta:** `backend/src/modules/sales/application/use-cases/SaleService.ts` (líneas 30–43) · **SHA:** `f95cb4aa75d4e15addc86d2b8da9fb1bae25cbda`.

```ts
  confirm(actor: Actor, rawId: unknown, raw: unknown) {
    const id = saleId(rawId);
    const input = parseConfirm(raw);
    return this.transaction.run(async tx => {
      const shiftId = await this.repo.lockShift(actor, tx);
      if (await this.repo.lockSale(shiftId, id, tx) !== 'PENDIENTE')
        throw new SaleError('Solo se puede confirmar una venta pendiente.', 409);
      const sale = (await this.repo.get(actor, id, tx))!;
      validateReviewedItems(input, sale.items);
      validatePaymentTotal(input, sale.total, sale.customer);
      await this.repo.close(actor, sale, input, tx);
      return (await this.repo.get(actor, id, tx))!;
    });
  }
```

**Information Expert / alta cohesión.** Dentro de esa secuencia, `validateReviewedItems` y `validatePaymentTotal` reciben las líneas leídas bajo el bloqueo y el total vigente, y el dominio `CashShift.ts` decide el descuadre con montos aplicados. El controlador no calcula ni la venta ni el vuelto. El adaptador de venta aún coordina varios detalles SQL por su transacción común: no es un ejemplo perfecto de una única responsabilidad técnica.

**SRP / ISP.** El puerto siguiente solo conoce iniciar, actualizar y revocar actividad; no verifica contraseñas, no decide valores de inventario y no entrega información de usuario. `AuthService` compone ese contrato con repositorio de identidades, verificador de contraseña y emisor de tokens. El cambio de persistencia de sesiones no obliga al dominio de caja a importar el servidor HTTP.

**Ruta:** `backend/src/modules/auth/application/ports/SessionActivityStore.ts` (líneas 1–9) · **SHA:** `4135a334a35f49ac29d8684a4402936d7b523967`.

```ts
/** Persistencia autoritativa de actividad. Nunca recibe un token portador. */
export interface SessionActivityStore {
  start(sessionId: string, userId: string, expiresAt: Date): Promise<void>;
  /** Comprueba y actualiza el reloj de actividad como una sola operación; false nunca revive una sesión vencida. */
  touch(sessionId: string, userId: string): Promise<boolean>;
  revoke(sessionId: string, userId: string): Promise<void>;
}

export const SESSION_IDLE_MS = 30 * 60 * 1000;
```

**OCP.** El registro de estrategias es un punto de extensión para nuevos formatos; la jerarquía concreta no modifica los llamadores. Sin embargo, registrar un locale y sus mensajes aún modifica la composición y los catálogos de traducción. La sustitución de persistencia también exige que el adaptador satisfaga el mismo contrato y los escenarios de error.

**LSP.** `MemoryCatalogRepository` y `PrismaCatalogRepository` comparten `CatalogRepository`, con pruebas específicas de contrato, caso de uso y PostgreSQL. Esto sustenta sustitución para operaciones contratadas, no equivalencia de durabilidad, concurrencia o rollback. En particular, los módulos transaccionales de operación requieren PostgreSQL y no simulan paridad en memoria.

**Bajo acoplamiento y Protected Variations, con límites.** Los puertos aíslan el acceso concreto; los módulos aún comparten tablas e índices y algunos adaptadores de operación conservan SQL transversal para sostener la atomicidad. La dependencia orientada a autenticación y los contratos de entrada/salida tienen razones reales; no se añadieron clases o diagramas solo para contar patrones.

## RNF actualizados durante el cierre

Criterios cuantitativos: Tabla 2 del informe académico, clasificados con [ISO/IEC 25010:2023](https://www.iso.org/standard/78176.html). La norma aporta el modelo, no los umbrales del proyecto. La etiqueta «local» no autoriza a extrapolar a producción.

| RNF | Resultado posterior y límite |
|---|---|
| **01 Exactitud** | PostgreSQL y dominio: 100 escenarios decimales de dos líneas, descuentos, afectaciones, pago mixto, vuelto y diferencia exacta de caja, comparados con un oráculo de enteros separado. Comprueba ese conjunto, no todas las combinaciones tributarias ni pasarelas. |
| **02 Integridad** | 100 abortos inyectados después de ejecutar escrituras y antes de COMMIT: 34 ventas, 33 recepciones, 16 despachos y 17 recepciones de transferencia; cero estados, cantidades, líneas, pagos, comprobantes o movimientos parciales en las comparaciones. Complementa las carreras reales; no cubre todos los cortes de red/disco. |
| **03 Rendimiento** | Ráfagas con 20 cuentas autenticadas en PostgreSQL aislado: se midió p95 de productos, venta y reportes. La muestra y p95 reales están en el registro, no constituyen SLA con datos y redes de producción. |
| **04 Concurrencia** | Una ráfaga real de 8 confirmaciones de venta, 6 recepciones y 6 lecturas de inventario con 20 usuarios distintos; se comprobó el diario, stock y que cada cobro generó un único pago y comprobante. No es una prueba sostenida ni de escalamiento. |
| **05 Interoperabilidad externa** | DNI/RUC remoto y SUNAT siguen sin adaptadores externos operativos. PDF y XLSX se parsearon de forma independiente, pero no acreditan interoperabilidad fiscal ni de identidad. |
| **06 Navegadores** | Se repitieron las vistas nuevas en Chromium local con cinco geometrías, ES/EN. La matriz contractual de dos versiones estables de Chrome, Edge y Firefox y el zoom/lector de Windows quedan para el usuario, no acreditados aquí. |
| **07 Protección del usuario** | Casos de campos inválidos, confirmaciones, versiones obsoletas, recuperación y Escape probados. No se certificó 100 % de combinaciones inválidas ni anuncios por lector de pantalla. |
| **08 Disponibilidad** | Sin periodo de observación real ni SLA de 99,5 %. Healthcheck y bloqueo ante desconexión no miden disponibilidad de producción. |
| **09 Recuperabilidad** | `pg_dump` y `pg_restore` reales en dos bases aisladas: vuelve la recepción y su movimiento previos al respaldo; se excluye lo registrado después. No se valida respaldo automático diario fuera del servidor ni RTO ≤4 h/RPO ≤24 h de la infraestructura real. |
| **10 Credenciales y sesiones** | Conserva derivación de contraseña; PostgreSQL aplica 30 minutos sin solicitud autenticada, por sesión y con hora servidor; conserva techo absoluto, separa sesiones y cierre individual. Sondeo público no renueva. Cambiar permisos de un perfil revoca sus sesiones. Se probó frontera temporal exacta con reloj de prueba y con HTTP/PostgreSQL. |
| **11 Comunicaciones y entradas** | Revisiones defensivas de autorización, validadores, atomicidad y dependencias. Se reemplazó el exportador que arrastraba una dependencia con aviso alto y se fijó la actualización compatible de la dependencia transitiva de Prisma; el registro consigna la auditoría final. No acredita HTTPS/TLS en despliegue ni una campaña autorizada de seguridad en producción. |
| **12 Trazabilidad** | Movimientos e inventario controlado registran actor, fecha, motivo, lote y estados. El historial diferencia efectos reales. No se afirma que todas las mutaciones administrativas u operaciones canceladas de todos los módulos tengan su propio evento ni que haya un muestreo independiente de 100 transacciones de producción. |
| **13 Modularidad** | Se mantuvo monolito con puertos/adaptadores; los fragmentos y dependencias se documentan con fuentes reales. El análisis estático final no emplea una etiqueta arquitectónica como sustituto de una revisión de acoplamiento de tablas. |
| **14 Facilidad de prueba** | Nuevos casos de Clientes, Proveedores, Cajas y Roles con dobles de puerto, además de Venta/Transferencias. En `8e9d412`, 132 casos sin base y **78,17 %** de instrucciones agregadas (73,67 % dominio y 83,93 % aplicación); no quedó ningún archivo de servicio de aplicación medido en cero instrucciones. No asegura exhaustividad ni cobertura de todos los adaptadores/ramas. |
| **15 Desconexión** | Aviso, bloqueo de nuevas escrituras, sondeo público y sin cola local. Confirmación incierta no anuncia éxito. Lectura del servidor prueba estados terminales de registros identificables en Recepción, Venta, Transferencias y cierre; altas sin correspondencia inequívoca requieren conciliación y permanecen bloqueadas en la pestaña. No se prometen reintentos automáticos, coordinación entre dispositivos o certeza si se elimina el almacenamiento local. |

### DDL aditivo de este cierre

- `public.auth_sessions`: UUID de sesión como clave, FK a `users` con borrado en cascada, actividad y vencimiento absoluto con zona horaria, índices de usuario/actividad/vencimiento. Se añade al modelo Prisma; no almacena el portador. Alta nueva: `db/init/04-auth-session-activity.sql`. Bases existentes: `db/patches/03-auth-session-activity.sql`. Al desplegar hay que volver a ingresar porque los portadores antiguos no tenían sesión registrada.
- `categories.code_prefix varchar(3)`: prefijo obligatorio estable y validado. `db/patches/04-category-prefixes.sql` da valor a las categorías existentes usando la regla previa y conserva IDs y códigos de productos. Roles de Administrador y Almacenero reciben `catalog:categories:write`, separado del permiso de escritura de productos. Dos categorías con un prefijo común comparten su correlativo; editar el nombre ya no modifica el prefijo. No se reescriben históricos.
- La relación `cash_register_assignments` ya existía en el corte anterior; ahora la opera la interfaz de administración. No se añade nueva cardinalidad ni se permite alterar la sucursal de una caja con historial.
- Próxima actualización académica: añadir entidad/relación e índices de sesiones, agregar el atributo de prefijo, reflejar asignación desde UI en secuencias y mantener separados mecanismos de autorización, persistencia de sesiones y política de desconexión. No se modificaron los diagramas ni el informe académico todavía.

## Delta final de candidata

Los **10 fragmentos** de esta revisión se compararon con `git show <SHA>:<ruta>`; coinciden texto y rangos. En `111f73ec760f05c42e709985f55aa074145741ed` el grafo de backend tiene 99 archivos propios/268 enlaces internos sin ciclos ni saltos del núcleo a infraestructura. El SCC de interfaz alrededor de `ArticoShell` queda anotado como deuda de dependencias frontend, no como dependencia hexagonal. No hay delta de DDL respecto de la candidata base `726a551`; ver la lista anterior para el posterior MER, diccionario y UML.

Para **RNF-06**, consultar el registro Linux por motor y la matriz Windows todavía abierta; **RNF-07**, avisos bilingües, contraste muestreado y foco corregido, sin aprobar anuncios NVDA ni cobertura total de combinaciones inválidas; **RNF-11**, nuevos controles defensivos de respuestas/registros y resolución de una carrera de unicidad, sin extrapolar a producción/TLS; **RNF-15**, confirmada la distinción entre restablecimiento de conexión y confirmación de operación en tres pruebas de regresión. Los restantes estados y límites de los 15 RNF se conservan arriba.
