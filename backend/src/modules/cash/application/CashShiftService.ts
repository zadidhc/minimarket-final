export type CashShiftActor = { id: string; branchId: string };
export type AssignedRegister = { id: string; code: string; name: string; occupied: boolean };
export type CashShiftSummary = {
  id: string;
  registerId: string;
  branchId: string;
  registerName: string;
  status: 'ABIERTO' | 'CERRADO';
  openedAt: string;
  closedAt: string | null;
  openingCash: string;
  countedCash: string | null;
  expectedCash: string;
  pendingSales: number;
  difference: string | null;
};

export interface CashShiftService {
  current(actor: CashShiftActor): Promise<{
    shift: CashShiftSummary | null;
    lastClosedShift: CashShiftSummary | null;
    registers: AssignedRegister[];
  }>;
  open(actor: CashShiftActor, registerId: bigint, openingCash: string): Promise<CashShiftSummary>;
  close(actor: CashShiftActor, shiftId: bigint, countedCash: string): Promise<CashShiftSummary>;
}
