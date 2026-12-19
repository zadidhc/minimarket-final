import type { TransactionPort } from '../../../../shared/application/ports/TransactionPort.js';
import { SaleError, parseConfirm, parseDraft, saleId, validatePaymentTotal, validateReviewedItems, type Actor } from '../../domain/Sale.js';
import type { SaleRepository } from '../ports/SaleRepository.js';

export class SaleService {
  constructor(private readonly repo: SaleRepository, private readonly transaction: TransactionPort) {}

  availability(actor: Actor, raw: unknown) {
    const ids = typeof raw === 'string' && raw ? raw.split(',') : [];
    if (ids.length > 50) throw new SaleError('Consulta hasta 50 productos.');
    return this.repo.availability(actor, ids.map(saleId));
  }
  list(actor: Actor, before?: unknown) { return this.repo.list(actor, before == null ? undefined : saleId(before)); }
  async get(actor: Actor, rawId: unknown) {
    const detail = await this.repo.get(actor, saleId(rawId));
    if (!detail) throw new SaleError('Venta no encontrada.', 404);
    return detail;
  }
  save(actor: Actor, rawId: unknown, rawDraft: unknown) {
    const id = rawId == null ? null : saleId(rawId);
    const draft = parseDraft(rawDraft);
    return this.transaction.run(async tx => {
      const shiftId = await this.repo.lockShift(actor, tx);
      if (id && await this.repo.lockSale(shiftId, id, tx) !== 'PENDIENTE')
        throw new SaleError('Solo se puede editar una venta pendiente.', 409);
      const saved = await this.repo.save(actor, shiftId, id, draft, tx);
      return (await this.repo.get(actor, saved, tx))!;
    });
  }
  confirm(actor: Actor, rawId: unknown, raw: unknown) {
    const id = saleId(rawId);
    const input = parseConfirm(raw);
    return this.transaction.run(async tx => {
      const shiftId = await this.repo.lockShift(actor, tx);
      if (await this.repo.lockSale(shiftId, id, tx) !== 'PENDIENTE')
        throw new SaleError('Solo se puede confirmar una venta pendiente.', 409);
      const sale = (await this.repo.get(actor, id, tx))!;
      validateReviewedItems(input, sale.items);
      validatePaymentTotal(input, sale.total, sale.customer);
      await this.repo.close(actor, sale, input, tx);
      return (await this.repo.get(actor, id, tx))!;
    });
  }
  cancel(actor: Actor, rawId: unknown) {
    const id = saleId(rawId);
    return this.transaction.run(async tx => {
      const shiftId = await this.repo.lockShift(actor, tx);
      if (await this.repo.lockSale(shiftId, id, tx) !== 'PENDIENTE')
        throw new SaleError('Solo se puede cancelar una venta pendiente.', 409);
      await this.repo.cancel(id, tx);
      return (await this.repo.get(actor, id, tx))!;
    });
  }
}
