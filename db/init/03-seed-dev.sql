-- ============================================================================
-- Seed de desarrollo base (Paso 0 - Sistema Integral Minimarket)
-- Datos ficticios idempotentes sin credenciales ni secretos.
-- Compatible con minimarket_sucursal_DDL_FINAL_V2.sql.
-- ============================================================================

SET client_encoding = 'UTF8';

BEGIN;

-- 1. Ubigeo mínimo (Lima Metropolitana)
INSERT INTO public.departments (code, name)
VALUES ('15', 'Lima')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.provinces (code, department_code, name)
VALUES ('1501', '15', 'Lima')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.districts (code, province_code, name)
VALUES
    ('150101', '1501', 'Lima'),
    ('150116', '1501', 'Lince'),
    ('150122', '1501', 'Miraflores'),
    ('150131', '1501', 'San Isidro'),
    ('150140', '1501', 'Santiago de Surco')
ON CONFLICT (code) DO NOTHING;

-- 2. Negocio y sucursal principal de demostración
INSERT INTO public.businesses (trade_name, legal_name, ruc, phone, email, tax_address, tax_regime)
VALUES (
    'Minimarket Demo',
    'Minimarket Demo S.A.C.',
    '20000000001',
    '014400100',
    'contacto@minimarketdemo.local',
    'Av. Principal 100, Lima',
    'RMT'
)
ON CONFLICT (ruc) DO NOTHING;

INSERT INTO public.branches (business_id, code, name, address, phone, status, ubigeo_code, establishment_code, tax_configuration)
VALUES (
    (SELECT id FROM public.businesses WHERE ruc = '20000000001'),
    'PRINCIPAL',
    'Tienda principal',
    'Av. Principal 100, Lima',
    '014400101',
    'ACTIVA',
    '150101',
    '0000',
    'GENERAL'
)
ON CONFLICT (business_id, code) DO NOTHING;

UPDATE public.branches
SET ubigeo_code = COALESCE(ubigeo_code, '150101'),
    establishment_code = COALESCE(establishment_code, '0000')
WHERE code = 'PRINCIPAL'
  AND business_id = (SELECT id FROM public.businesses WHERE ruc = '20000000001');

-- 3. Roles y permisos base del sistema
INSERT INTO public.roles (name, description, status)
VALUES
    ('ADMINISTRADOR', 'Administra organización, usuarios, catálogo y supervisión general', 'ACTIVO'),
    ('ALMACENERO', 'Gestiona inventario, lotes, proveedores y entradas de mercadería', 'ACTIVO'),
    ('CAJERO', 'Opera turnos de caja, ventas, cobros y emisión de comprobantes', 'ACTIVO')
ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO public.permissions (name, description)
VALUES
    ('catalog:read', 'Consultar categorías y productos'),
    ('catalog:write', 'Crear, editar y cambiar estado de productos'),
    ('catalog:categories:write', 'Registrar y actualizar categorías de productos'),
    ('organization:manage', 'Administrar negocio, sucursales, cajas y series'),
    ('users:manage', 'Administrar usuarios, roles y permisos'),
    ('dashboard:view', 'Consultar indicadores operativos y alertas'),
    ('inventory:read', 'Consultar existencias, lotes y movimientos'),
    ('inventory:write', 'Actualizar parámetros de inventario y ajustes autorizados'),
    ('procurement:manage', 'Gestionar proveedores y entradas de mercadería'),
    ('sales:manage', 'Registrar, completar y cancelar ventas'),
    ('cash:manage', 'Abrir y cerrar turnos de caja')
ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description;

INSERT INTO public.permission_role (permission_id, role_id)
SELECT p.id, r.id
FROM public.roles r
JOIN public.permissions p ON (
    r.name = 'ADMINISTRADOR'
    OR (r.name = 'ALMACENERO' AND p.name IN ('catalog:read', 'catalog:categories:write', 'inventory:read', 'inventory:write', 'procurement:manage'))
    OR (r.name = 'CAJERO' AND p.name IN ('catalog:read', 'sales:manage', 'cash:manage'))
)
ON CONFLICT (permission_id, role_id) DO NOTHING;

-- 4. Caja registradora y series de comprobantes para sucursal PRINCIPAL
INSERT INTO public.cash_registers (branch_id, code, name, status)
VALUES (
    (SELECT b.id FROM public.branches b JOIN public.businesses bus ON bus.id = b.business_id WHERE bus.ruc = '20000000001' AND b.code = 'PRINCIPAL'),
    'CAJA-01',
    'Caja 01 — Principal',
    'ACTIVA'
)
ON CONFLICT (branch_id, code) DO UPDATE SET name = EXCLUDED.name;

INSERT INTO public.receipt_series (branch_id, receipt_type, series, last_number, is_active)
VALUES
    (
        (SELECT b.id FROM public.branches b JOIN public.businesses bus ON bus.id = b.business_id WHERE bus.ruc = '20000000001' AND b.code = 'PRINCIPAL'),
        'BOLETA',
        'B001',
        0,
        true
    ),
    (
        (SELECT b.id FROM public.branches b JOIN public.businesses bus ON bus.id = b.business_id WHERE bus.ruc = '20000000001' AND b.code = 'PRINCIPAL'),
        'FACTURA',
        'F001',
        0,
        true
    )
ON CONFLICT (branch_id, receipt_type) DO NOTHING;

-- 5. Proveedor y clientes ficticios mínimos para pruebas integradas
INSERT INTO public.suppliers (ruc, legal_name, phone, email, address, legal_representative_name)
VALUES (
    '20123456789',
    'Distribuidora Lima Norte S.A.C.',
    '015551234',
    'ventas@distribuidoranorte.local',
    'Av. Industrial 450, Lima',
    'Carlos Paredes Quispe'
)
ON CONFLICT (ruc) DO NOTHING;

INSERT INTO public.supplier_categories (supplier_id, category_id)
SELECT s.id, c.id
FROM public.suppliers s
CROSS JOIN public.categories c
WHERE s.ruc = '20123456789'
ON CONFLICT (supplier_id, category_id) DO NOTHING;

INSERT INTO public.customers (document_type, document_number, legal_name, phone, email)
VALUES
    ('DNI', '12345678', 'Cliente Demo Natural', '999888777', 'cliente@demo.local'),
    ('RUC', '20555111222', 'Comercial Ejemplo S.A.C.', '017778899', 'facturacion@ejemplo.local')
ON CONFLICT (document_type, document_number) DO NOTHING;

COMMIT;
