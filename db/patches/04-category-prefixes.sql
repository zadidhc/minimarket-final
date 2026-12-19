-- RF-05: apply before starting this version on an existing database.
-- No category/product IDs change. Do not rerun demo fixtures on an existing database.
BEGIN;

ALTER TABLE public.categories ADD COLUMN IF NOT EXISTS code_prefix varchar(3);

-- Same official prefixes and fallback as Catalog's domain before this patch.
UPDATE public.categories
SET code_prefix = CASE name
    WHEN 'Abarrotes' THEN 'ABA'
    WHEN 'Bebidas' THEN 'BEB'
    WHEN 'Lácteos' THEN 'LAC'
    WHEN 'Snacks y Dulces' THEN 'SNK'
    WHEN 'Limpieza y Hogar' THEN 'LIM'
    ELSE rpad(coalesce(nullif(upper(left(regexp_replace(normalize(name, NFD) COLLATE "C", '[^A-Za-z]', '', 'g'), 3) COLLATE "C"), ''), 'PRO'), 3, 'X')
END
WHERE code_prefix IS NULL;

ALTER TABLE public.categories ALTER COLUMN code_prefix SET NOT NULL;
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.categories'::regclass AND conname = 'categories_code_prefix_format') THEN
        ALTER TABLE public.categories ADD CONSTRAINT categories_code_prefix_format CHECK (code_prefix COLLATE "C" ~ '^[A-Z]{3}$');
    END IF;
END $$;

INSERT INTO public.permissions (name, description)
VALUES ('catalog:categories:write', 'Registrar y actualizar categorías de productos')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.permission_role (permission_id, role_id)
SELECT p.id, r.id
FROM public.permissions AS p CROSS JOIN public.roles AS r
WHERE p.name = 'catalog:categories:write' AND r.name IN ('ADMINISTRADOR', 'ALMACENERO')
ON CONFLICT (permission_id, role_id) DO NOTHING;

COMMIT;
