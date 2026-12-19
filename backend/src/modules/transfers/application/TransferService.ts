import type {AuthUser} from '../../auth/domain/User.js';
import {transferDraft, transferId, TransferError, type TransferAction, type TransferDraft, type TransferStatus} from '../domain/Transfer.js';

export type Scope = {branchId: string; admin: boolean};
export type TransferHead = {
  id: string; originBranchId: string; originName: string; destinationBranchId: string; destinationName: string;
  reason: string | null; notes: string | null; status: TransferStatus; userName: string; occurredAt: string;
};
export type TransferLine = {
  id: string; productId: string; productCode: string; productName: string; quantity: string;
  batchId: string | null; batchCode: string | null; expirationDate: string | null;
};
export type TransferDetail = TransferHead & {items: TransferLine[]};
export type TransferOptions = {
  branches: {id: string; name: string}[];
  products: {id: string; name: string; code: string; tracksExpiration: boolean; unitOfMeasure: string; stock: string}[];
  batches: {id: string; productId: string; code: string; expirationDate: string; stock: string}[];
};

export interface TransferPort {
  list(scope: Scope, before: string | null): Promise<TransferHead[]>;
  detail(scope: Scope, id: string): Promise<TransferDetail>;
  options(scope: Scope, origin?: string): Promise<TransferOptions>;
  save(scope: Scope, actor: string, draft: TransferDraft, id?: string): Promise<TransferDetail>;
  action(scope: Scope, actor: string, id: string, action: TransferAction): Promise<TransferDetail>;
}

export class TransferService {
  constructor(private readonly port: TransferPort) {}
  private scope(user: AuthUser): Scope {
    return {branchId: user.branchId, admin: user.role === 'ADMINISTRADOR'};
  }
  async list(user: AuthUser, before?: string) {
    const rows = await this.port.list(this.scope(user), before ? transferId(before) : null);
    return {items: rows.slice(0, 50), next: rows.length > 50 ? rows[49]?.id : null};
  }
  async detail(user: AuthUser, id: string) {
    return this.port.detail(this.scope(user), transferId(id));
  }
  async options(user: AuthUser, origin?: string) {
    const scope = this.scope(user);
    if (origin && !scope.admin && origin !== scope.branchId) throw new TransferError('TRANSFER_FORBIDDEN_BRANCH', 403);
    return this.port.options(scope, origin ? transferId(origin) : undefined);
  }
  async save(user: AuthUser, value: unknown, id?: string) {
    const scope = this.scope(user);
    const draft = transferDraft(value);
    if (!scope.admin && draft.originBranchId !== scope.branchId) throw new TransferError('TRANSFER_FORBIDDEN_BRANCH', 403);
    return this.port.save(scope, user.id, draft, id ? transferId(id) : undefined);
  }
  async action(user: AuthUser, id: string, action: TransferAction) {
    return this.port.action(this.scope(user), user.id, transferId(id), action);
  }
}
