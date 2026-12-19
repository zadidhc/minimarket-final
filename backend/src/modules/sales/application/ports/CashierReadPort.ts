import type { Actor, PaymentMethod, ReceiptType, SaleDetail, SaleStatus } from '../../domain/Sale.js';

export type ReceiptStatus = 'PENDIENTE' | 'ENVIADO' | 'ACEPTADO' | 'ACEPTADO_CON_OBSERVACION' | 'RECHAZADO' | 'ANULADO';
export type ReadFilter = { q: string | null; from: string | null; to: string | null; before: string | null; limit: number };
export type HistoryFilter = ReadFilter & { status: SaleStatus | null; method: PaymentMethod | null };
export type ReceiptFilter = ReadFilter & { status: ReceiptStatus | null; type: ReceiptType | null };
export type HistoryRow = Pick<SaleDetail, 'id' | 'number' | 'status' | 'occurredAt' | 'total'> & { methods: PaymentMethod[] };
export type ReceiptRow = { id: string; saleId: string; saleNumber: string; type: ReceiptType; series: string; number: string; status: ReceiptStatus; issuedAt: string; total: string; customerName: string | null; paymentRecorded: boolean };
export type ReceiptDetail = ReceiptRow & {
  subtotal: string; vat: string;
  items: (Pick<SaleDetail['items'][number], 'id' | 'name' | 'quantity' | 'total' | 'unitPrice'> & {discount: string})[];
  payments: SaleDetail['payments']; customer: Omit<NonNullable<SaleDetail['customer']>, 'id'> | null;
  branch: {name: string; address: string}; business: {legalName: string; tradeName: string; ruc: string};
};
export type Dashboard = {
  today: { completedSales: number; total: string };
  shift: null | { id: string; registerName: string; openingCash: string; expectedCash: string; pendingSales: number; completedSales: number; total: string; methods: {method: PaymentMethod; total: string}[] };
  recentSales: HistoryRow[];
};
export interface CashierReadPort {
  history(actor: Actor, filter: HistoryFilter): Promise<HistoryRow[]>;
  receipts(actor: Actor, filter: ReceiptFilter): Promise<ReceiptRow[]>;
  receipt(actor: Actor, id: string): Promise<ReceiptDetail | null>;
  dashboard(actor: Actor): Promise<Dashboard>;
}
