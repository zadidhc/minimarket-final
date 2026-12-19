-- ============================================================================
-- Seed inicial mínimo (Etapa D1) - Datos completamente ficticios
-- Compatible con esquema PostgreSQL V5 (public.categories, public.products)
-- ============================================================================

BEGIN;

INSERT INTO public.categories (name, description, code_prefix)
VALUES
    ('Bebidas', 'Aguas, gaseosas, jugos y bebidas listas para consumir', 'BEB'),
    ('Lácteos', 'Leches, yogures, quesos y derivados refrigerados', 'LAC'),
    ('Abarrotes', 'Granos, aceites, pastas, conservas y productos secos de despensa', 'ABA'),
    ('Snacks y Dulces', 'Galletas, chocolates, botanas y confitería', 'SNK'),
    ('Limpieza y Hogar', 'Detergentes, desinfectantes y artículos básicos del hogar', 'LIM')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.products (
    category_id,
    code,
    barcode,
    name,
    description,
    unit_of_measure,
    sale_price,
    promotional_price,
    promotion_start_at,
    promotion_end_at,
    image_url,
    status,
    tracks_expiration,
    default_vat_affectation
)
VALUES
    (
        (SELECT id FROM public.categories WHERE name = 'Bebidas'),
        'BEB-001',
        '7750001000011',
        'Agua Mineral Sin Gas 625 ml',
        'Botella personal de agua mineral natural sin gas',
        'NIU',
        2.00,
        NULL,
        NULL,
        NULL,
        NULL,
        'ACTIVO',
        true,
        'GRAVADO'
    ),
    (
        (SELECT id FROM public.categories WHERE name = 'Bebidas'),
        'BEB-002',
        '7750001000028',
        'Néctar de Durazno 1 L',
        'Envase tetra pak de néctar sabor durazno',
        'LTR',
        5.50,
        4.80,
        '2026-01-01T00:00:00-05:00',
        '2026-12-31T23:59:59-05:00',
        NULL,
        'ACTIVO',
        true,
        'GRAVADO'
    ),
    (
        (SELECT id FROM public.categories WHERE name = 'Lácteos'),
        'LAC-001',
        '7750002000018',
        'Leche Evaporada Entera 400 g',
        'Lata de leche evaporada entera fortificada',
        'NIU',
        4.20,
        NULL,
        NULL,
        NULL,
        NULL,
        'ACTIVO',
        true,
        'GRAVADO'
    ),
    (
        (SELECT id FROM public.categories WHERE name = 'Lácteos'),
        'LAC-002',
        '7750002000025',
        'Yogurt Bebible Fresa 1 L',
        'Botella de yogurt bebible sabor fresa',
        'LTR',
        6.90,
        NULL,
        NULL,
        NULL,
        NULL,
        'ACTIVO',
        true,
        'GRAVADO'
    ),
    (
        (SELECT id FROM public.categories WHERE name = 'Abarrotes'),
        'ABA-001',
        '7750003000015',
        'Arroz Superior Bolsa 1 kg',
        'Arroz blanco superior seleccionado en bolsa de 1 kilogramo',
        'KGM',
        4.80,
        NULL,
        NULL,
        NULL,
        NULL,
        'ACTIVO',
        true,
        'EXONERADO'
    ),
    (
        (SELECT id FROM public.categories WHERE name = 'Abarrotes'),
        'ABA-002',
        '7750003000022',
        'Aceite Vegetal Clásico 900 ml',
        'Botella de aceite vegetal refinado multiusos',
        'NIU',
        8.50,
        7.90,
        '2026-03-01T00:00:00-05:00',
        '2026-12-31T23:59:59-05:00',
        NULL,
        'ACTIVO',
        true,
        'GRAVADO'
    ),
    (
        (SELECT id FROM public.categories WHERE name = 'Snacks y Dulces'),
        'SNK-001',
        '7750004000012',
        'Galletas Integrales Clásicas 180 g',
        'Paquete familiar de galletas integrales horneadas',
        'NIU',
        3.50,
        NULL,
        NULL,
        NULL,
        NULL,
        'ACTIVO',
        true,
        'GRAVADO'
    ),
    (
        (SELECT id FROM public.categories WHERE name = 'Snacks y Dulces'),
        'SNK-002',
        NULL,
        'Mix de Frutos Secos a Granel 250 g',
        'Bolsa fraccionada sin código de barras comercial',
        'NIU',
        9.00,
        NULL,
        NULL,
        NULL,
        NULL,
        'INACTIVO',
        true,
        'INAFECTO'
    ),
    (
        (SELECT id FROM public.categories WHERE name = 'Limpieza y Hogar'),
        'LIM-001',
        '7750005000019',
        'Detergente Multiusos Floral 800 g',
        'Detergente en polvo para ropa blanca y de color',
        'NIU',
        7.80,
        NULL,
        NULL,
        NULL,
        NULL,
        'ACTIVO',
        false,
        'GRAVADO'
    ),
    (
        (SELECT id FROM public.categories WHERE name = 'Limpieza y Hogar'),
        'LIM-002',
        '7750005000026',
        'Papel Toalla Doble Hoja x 2 Rollos',
        'Paquete de dos rollos absorbentes para cocina',
        'NIU',
        5.20,
        NULL,
        NULL,
        NULL,
        NULL,
        'ACTIVO',
        false,
        'GRAVADO'
    )
ON CONFLICT (code) DO NOTHING;

COMMIT;
