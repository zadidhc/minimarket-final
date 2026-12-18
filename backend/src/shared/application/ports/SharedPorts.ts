import type { TransactionContext } from './TransactionPort.js';

/**
 * Contratos transversales acordados entre módulos (Diseño Modular V3).
 * Permiten desarrollar abastecimiento y ventas/caja en paralelo sin acoplamiento directo.
 */

export interface StockLineRequest {
  productId: string;
  quantity: number;
  unitPrice: number;
  unitDiscount: number;
  vatAffectation: 'GRAVADO' | 'EXONERADO' | 'INAFECTO';
  vatRate: number;
}

export interface InventarioVentasPort {
  consultarDisponibilidad(
    branchId: string,
    items: Array<{ productId: string; quantity: number }>,
    tx?: TransactionContext,
  ): Promise<void>;

  descontarExistencias(
    params: {
      branchId: string;
      userId: string;
      items: Array<{ saleItemId: string; productId: string; quantity: number }>;
    },
    tx: TransactionContext,
  ): Promise<void>;
}

export interface OpenCashShiftSummary {
  id: string;
  cashRegisterId: string;
  branchId: string;
  userId: string;
  openedAt: string;
  openingCash: number;
}

export interface TurnoCajaConsultaPort {
  obtenerTurnoAbierto(
    cashRegisterId: string,
    userId: string,
    tx?: TransactionContext,
  ): Promise<OpenCashShiftSummary | null>;
}

export interface GenerarComprobantePort {
  prepararComprobante(
    params: {
      saleId: string;
      branchId: string;
      receiptType: 'BOLETA' | 'FACTURA';
    },
    tx: TransactionContext,
  ): Promise<{ receiptId: string; documentId: string; series: string; number: string; status: string }>;
}
