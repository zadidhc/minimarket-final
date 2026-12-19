# RNF-15: interrupción de comunicación

El informe funcional exige avisar que se perdió la comunicación, impedir nuevos envíos hasta recuperarla, no presentar como completada una operación sin verificar su resultado y no guardar una cola local para sincronizarla después.

## Comportamiento

- Las escrituras de negocio pasan por el transporte central. El aviso accesible y traducido muestra la pérdida de conexión, bloquea envíos y ofrece comprobar la conexión. Los formularios protegidos y los principales botones operativos reflejan el bloqueo, pero el control decisivo está en la frontera HTTP: ni Enter ni otros clientes internos pueden enviar mientras la conexión esté suspendida.
- La recuperación pasiva consulta solo `GET /api/health`, sin autenticación ni renovación de sesiones. Jamás reenvía una operación. Se distinguen el rechazo explícito del servidor y una respuesta perdida, truncada o no concluyente. Esta última no se muestra como éxito.
- Ante una respuesta incierta, queda una marca de bloqueo por cuenta y módulo en la pestaña. Contiene únicamente el identificador de cuenta y la ruta del recurso, sin datos del formulario, importes, credenciales ni peticiones pendientes. Se conserva al recargar la pestaña; no es una cola ni un registro transaccional del servidor. Cuando vuelve la conexión, los otros módulos pueden operar.
- Para confirmación/cancelación de una venta existente, confirmación/anulación de una entrada, despacho/recepción/cancelación de una transferencia, y cierre de un turno identificable, se levanta el bloqueo únicamente si la consulta autorizada prueba el estado terminal del mismo registro (incluido comprobante y pagos para una venta completada). Un estado pendiente, un ID distinto o una consulta fallida no resuelven el bloqueo. Para altas y otras acciones sin correlación inequívoca, el módulo queda bloqueado en esa pestaña; el aviso indica consultar a administración en vez de asumir que se debe repetir. No se afirma reconciliación automática de todos los casos.
- El bloqueo local no reemplaza las transacciones, las restricciones de estado e idempotencia del servidor ni la revisión por la persona autorizada. Su persistencia es por pestaña; no cubre apertura de otras pestañas, dispositivos, eliminación manual de almacenamiento ni la pérdida de ese almacenamiento. Cuando el navegador no permite escribir en sessionStorage se mantiene el bloqueo en memoria durante la página.

## Repetición con PostgreSQL de prueba

Levantar el entorno local con PostgreSQL, el esquema y las cuentas ficticias. Desde `frontend/`, ejecutar `npm run test:connection`. Configurar `MINIMARKET_BROWSER_URL` y `DEV_SEED_PASSWORD` de la instalación de prueba (nunca producción) y ejecutar `npm run test:connection:browser`. Opcionalmente usar `MINIMARKET_BROWSER_ENGINE` y `MINIMARKET_CHROMIUM_PATH`.

La prueba de navegador deshabilita la conexión antes de enviar un borrador real de recepción y comprueba que no sale ningún POST ni se reenvía al restaurar la conexión. Después, el backend ejecuta una confirmación válida y se descarta únicamente su respuesta en el navegador. La interfaz no anuncia éxito; conserva el bloqueo y solo muestra el estado confirmado después de una lectura real. Se comprueba el número de envíos y movimientos. La prueba visual verifica el aviso ES/EN y el reflujo inicial a 320, 390, 768, 1024 y 1440 CSS px.

También se ensaya la pérdida de respuesta después de cobrar una venta real y cerrar un turno real. Se verifican los registros de pago/comprobante y cierre desde sus lecturas autorizadas, y se contabiliza un solo POST por transición, sin presentar una confirmación local al perder el resultado.
