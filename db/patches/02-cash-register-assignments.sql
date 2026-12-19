-- CU-06: physical cash-register assignments. No existing cashier is auto-assigned.
BEGIN;
CREATE TABLE IF NOT EXISTS public.cash_register_assignments (
    user_id bigint NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    cash_register_id bigint NOT NULL REFERENCES public.cash_registers(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, cash_register_id)
);
CREATE INDEX IF NOT EXISTS idx_cash_register_assignments_register_id
    ON public.cash_register_assignments(cash_register_id);
COMMIT;
