-- ============================================================================
-- Alineación no destructiva de PostgreSQL local existente con DDL_FINAL_V2
-- Preserva todos los datos y volúmenes existentes. Idempotente.
-- ============================================================================

BEGIN;

-- 1. customers: CHECK de tipo y formato de documento
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.customers'::regclass AND conname = 'customers_document_type_chk'
    ) THEN
        ALTER TABLE public.customers
            ADD CONSTRAINT customers_document_type_chk
            CHECK (((document_type)::text = ANY ((ARRAY['DNI'::character varying, 'RUC'::character varying, 'CE'::character varying, 'PASAPORTE'::character varying])::text[])));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.customers'::regclass AND conname = 'customers_document_number_format_chk'
    ) THEN
        ALTER TABLE public.customers
            ADD CONSTRAINT customers_document_number_format_chk
            CHECK (((((document_type)::text = 'DNI'::text) AND ((document_number)::text ~ '^[0-9]{8}$'::text))
                 OR (((document_type)::text = 'RUC'::text) AND ((document_number)::text ~ '^[0-9]{11}$'::text))
                 OR (((document_type)::text = 'CE'::text) AND ((document_number)::text ~ '^[A-Za-z0-9]{1,12}$'::text))
                 OR (((document_type)::text = 'PASAPORTE'::text) AND ((document_number)::text ~ '^[A-Za-z0-9]{1,12}$'::text))));
    END IF;
END $$;

-- 2. inventories: average_unit_cost + CHECK
ALTER TABLE public.inventories
    ADD COLUMN IF NOT EXISTS average_unit_cost numeric(14,4) DEFAULT 0 NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.inventories'::regclass AND conname = 'inventories_average_unit_cost_chk'
    ) THEN
        ALTER TABLE public.inventories
            ADD CONSTRAINT inventories_average_unit_cost_chk CHECK ((average_unit_cost >= (0)::numeric));
    END IF;
END $$;

-- 3. inventory_movements: unit_cost + CHECKs de unit_cost y coherencia de origen
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'inventory_movements' AND column_name = 'unit_cost'
    ) THEN
        ALTER TABLE public.inventory_movements ADD COLUMN unit_cost numeric(14,4) DEFAULT 0 NOT NULL;
        ALTER TABLE public.inventory_movements ALTER COLUMN unit_cost DROP DEFAULT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.inventory_movements'::regclass AND conname = 'inventory_movements_unit_cost_chk'
    ) THEN
        ALTER TABLE public.inventory_movements
            ADD CONSTRAINT inventory_movements_unit_cost_chk CHECK ((unit_cost >= (0)::numeric));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.inventory_movements'::regclass AND conname = 'inventory_movements_source_type_chk'
    ) THEN
        ALTER TABLE public.inventory_movements
            ADD CONSTRAINT inventory_movements_source_type_chk
            CHECK ((((sale_item_id IS NULL) OR ((movement_type)::text = 'SALIDA'::text))
                 AND ((stock_receipt_item_id IS NULL) OR ((movement_type)::text = 'ENTRADA'::text))
                 AND ((stock_transfer_item_id IS NULL) OR ((movement_type)::text = ANY ((ARRAY['ENTRADA'::character varying, 'SALIDA'::character varying])::text[])))));
    END IF;
END $$;

-- 4. payments: restringir payment_method a EFECTIVO, YAPE, PLIN, TARJETA
ALTER TABLE public.payments
    DROP CONSTRAINT IF EXISTS payments_payment_method_check;

ALTER TABLE public.payments
    ADD CONSTRAINT payments_payment_method_check
    CHECK (((payment_method)::text = ANY ((ARRAY['EFECTIVO'::character varying, 'YAPE'::character varying, 'PLIN'::character varying, 'TARJETA'::character varying])::text[])));

-- 5. receipt_series: FK hacia branches
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.receipt_series'::regclass AND conname = 'receipt_series_branch_id_fkey'
    ) THEN
        ALTER TABLE ONLY public.receipt_series
            ADD CONSTRAINT receipt_series_branch_id_fkey FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT;
    END IF;
END $$;

-- 6. receipt_documents: función y trigger de sucursal coherente con la serie
CREATE OR REPLACE FUNCTION public.validate_receipt_document_branch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.receipts r
        JOIN public.sales s ON s.id = r.sale_id
        JOIN public.cash_shifts cs ON cs.id = s.cash_shift_id
        JOIN public.cash_registers cr ON cr.id = cs.cash_register_id
        JOIN public.receipt_series rs ON rs.branch_id = cr.branch_id
        WHERE r.id = NEW.receipt_id
          AND rs.id = NEW.receipt_series_id
    ) THEN
        RAISE EXCEPTION 'La serie no corresponde a la sucursal de la venta';
    END IF;

    RETURN NEW;
END;
$$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgrelid = 'public.receipt_documents'::regclass AND tgname = 'trg_validate_receipt_document_branch'
    ) THEN
        CREATE TRIGGER trg_validate_receipt_document_branch
            BEFORE INSERT OR UPDATE OF receipt_id, receipt_series_id ON public.receipt_documents
            FOR EACH ROW EXECUTE FUNCTION public.validate_receipt_document_branch();
    END IF;
END $$;

COMMIT;
