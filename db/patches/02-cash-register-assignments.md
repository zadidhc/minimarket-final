# Asignación de cajas (CU-06)

En una base existente, aplicar `02-cash-register-assignments.sql` con una cuenta de
migraciones. Las bases nuevas reciben la tabla desde `db/init/01-schema.sql`.
No se altera ninguna venta, turno ni usuario existente, ni se asignan cajas
reales automáticamente. El script de usuarios de prueba asigna solo la caja
`CAJA-01` de la sucursal demo `PRINCIPAL` al usuario de prueba `cajero`.

La pantalla del cajero está en **Turno de caja**. Una asignación requiere una
caja activa en la sucursal activa del cajero, con rol y permiso `cash:manage`.
Si falta, no es posible abrir un turno. Usa **Administración → Cajas → Asignar cajeros** para asignaciones normales.
La asignación exige una caja activa de la misma sucursal y un cajero con
permiso vigente; no se modifica mientras exista un turno abierto. La
administración de códigos, nombres, sucursales y estados está en la misma vista.
Una caja sin historial ni asignaciones se puede trasladar a otra sucursal
activa del mismo negocio. Si ya tiene turnos, se conserva su sucursal para no
alterar la atribución histórica y se registra una caja distinta en destino.

El SQL de abajo se conserva solo para el aprovisionamiento técnico autorizado
durante una migración, **sin turnos abiertos ni usuarios operando**. Ejecutar
como administrador de la base, sustituyendo los parámetros por los valores
validados de su operación:

```sql
PREPARE assign_cash_register(text, text, text, text) AS
INSERT INTO public.cash_register_assignments (user_id, cash_register_id)
SELECT u.id, c.id
FROM public.users u
JOIN public.roles r ON r.id = u.role_id
JOIN public.permission_role pr ON pr.role_id = r.id
JOIN public.permissions p ON p.id = pr.permission_id
JOIN public.branches b ON b.id = u.branch_id
JOIN public.businesses org ON org.id = b.business_id
JOIN public.cash_registers c ON c.branch_id = b.id
WHERE org.ruc = $1 AND b.code = $2 AND u.username = $3 AND c.code = $4
  AND u.status = 'ACTIVO' AND r.name = 'CAJERO' AND r.status = 'ACTIVO'
  AND p.name = 'cash:manage' AND b.status = 'ACTIVA' AND c.status = 'ACTIVA'
ON CONFLICT DO NOTHING
RETURNING user_id, cash_register_id;
-- EXECUTE assign_cash_register('RUC_DEL_NEGOCIO', 'SUCURSAL', 'usuario', 'COD_CAJA');
```

La aplicación bloquea el cambio de sucursal o rol y la desactivación de un
usuario con turno abierto. Debe conciliar el turno primero. La asignación se comprueba para abrir un turno nuevo. Si la caja
pierde posteriormente su asignación o se desactiva, la misma cuenta autorizada
puede cerrar su turno existente dentro de su sucursal para no dejarlo bloqueado.
