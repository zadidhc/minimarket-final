# Entregable: recepción de mercadería con y sin lote

Base: `c04458e` (selector responsive; deriva de `29bf5f2`).
Alcance: RF-10, RN-11, RN-14, RN-17, RN-18, RNF-02, RNF-12.

## Implementación propuesta

- Para productos con `tracks_expiration`, código de lote y fecha calendario obligatorios. Los demás no admiten lote.
- Se reutiliza el lote por la clave única del DDL `(inventory_id,batch_code,expiration_date)`. Al guardar una PENDIENTE, un lote nuevo tiene saldo cero; puede quedar registrado a cero después de editar o anular. No se genera movimiento ni se incrementan existencias.
- La confirmación bloquea la recepción y el inventario, comprueba que la configuración del producto sigue siendo compatible, actualiza inventario y costo promedio, suma saldo del lote, vincula el movimiento de entrada y cambia el estado en una transacción PostgreSQL.
- Se conserva la limitación anterior de una línea por producto en una recepción: el ingreso de varios lotes del mismo producto requiere recepciones separadas. No se cambia el MER.
- RN-13 excluye lotes vencidos de la venta; no se introduce una nueva restricción de recepción de lotes vencidos sin una regla aprobada.
- La interfaz muestra los campos de lote solo cuando corresponde; conserva el diseño Mínimo Ártico, el paso de revisión y el detalle histórico.
- El adaptador de memoria permite pruebas unitarias pero no garantiza rollback; la atomicidad debe comprobarse en PostgreSQL real.

## Criterios de aceptación y evidencia

1. Recepción sin lote y recepción con lote.
2. Rechazo de lote incompleto, fecha inválida y lote para producto sin control.
3. Borrador sin incremento de stock, cancelación sin movimientos.
4. Confirmación con stock general y saldo de lote coherentes, movimiento vinculado, costo promedio y estado.
5. Reutilización de lote sin duplicarlo; rechazo de segunda confirmación.
6. Pruebas unitarias y de PostgreSQL incluidas en esta rama; los resultados de CI y la prueba E2E en navegador se consignarán solamente tras su ejecución.

## Pendientes independientes

Comparación tipográfica y capturas antes/después a escala 100 %, pruebas de teclado del selector, responsividad, ES/EN y WCAG 2.1 AA; POS/cobro y demás módulos no implementados deben identificarse como tales. No se declara cumplimiento WCAG ni resultados de pruebas nuevos hasta verificarlos.
