import { roleAccessPatch, roleId, type RoleAccessPatch, type RoleAccessView, type RoleProfile } from '../domain/RoleAccess.js';

export type RoleAccessActor = { id: string; branchId: string };
export interface RoleAccessPort {
  view(actor: RoleAccessActor): Promise<RoleAccessView>;
  save(actor: RoleAccessActor, id: bigint, input: RoleAccessPatch): Promise<RoleProfile>;
}
export class RoleAccessService {
  constructor(private readonly port: RoleAccessPort) {}
  view(actor: RoleAccessActor) { return this.port.view(actor); }
  save(actor: RoleAccessActor, rawId: string, raw: unknown) {
    return this.port.save(actor, roleId(rawId), roleAccessPatch(raw));
  }
}
