export class RoleAccessError extends Error {
  constructor(readonly statusCode: number, readonly code: string) { super(code); this.name = 'RoleAccessError'; }
}

export type RoleGrant = { name: string; description: string | null };
export type RoleProfile = {
  id: string; name: string; description: string | null; status: string;
  userCount: number; grants: string[]; editableGrants: string[]; editableProfile: boolean; revision: string;
};
export type RoleAccessView = { writable: boolean; roles: RoleProfile[]; permissions: RoleGrant[] };
export type RoleAccessPatch = { description: string | null; grants: string[]; revision: string };

// Scope ceilings match seeded capabilities AND the gates in the implemented routes.
// An administrator cannot create an unknown capability or grant an operative role administration.
const ceilings: Record<string, readonly string[]> = {
  ADMINISTRADOR: ['catalog:read', 'catalog:write', 'catalog:categories:write', 'organization:manage', 'users:manage', 'dashboard:view', 'inventory:read', 'inventory:write', 'procurement:manage', 'sales:manage'],
  ALMACENERO: ['catalog:read', 'catalog:categories:write', 'inventory:read', 'inventory:write', 'procurement:manage'],
  CAJERO: ['catalog:read', 'sales:manage', 'cash:manage'],
};
const protectedByRole: Record<string, readonly string[]> = {
  ADMINISTRADOR: ['users:manage', 'dashboard:view'],
  ALMACENERO: ['catalog:read'],
  CAJERO: ['catalog:read'],
};
export function isEditableProfile(role: string): boolean { return Object.hasOwn(ceilings, role); }

export function editableGrants(role: string, existingNames: readonly string[]): string[] {
  if (!isEditableProfile(role)) return [];
  return ceilings[role]!.filter(name => existingNames.includes(name) && !protectedByRole[role]?.includes(name));
}

export function roleId(raw: string): bigint {
  if (!/^[1-9]\d{0,18}$/.test(raw) || BigInt(raw) > 9223372036854775807n) {
    throw new RoleAccessError(400, 'ROLE_ACCESS_BAD_ID');
  }
  return BigInt(raw);
}

export function roleAccessPatch(raw: unknown): RoleAccessPatch {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new RoleAccessError(400, 'ROLE_ACCESS_BAD_FORM');
  const v = raw as Record<string, unknown>;
  if (!Object.keys(v).every(k => ['description','grants','revision'].includes(k))) throw new RoleAccessError(400, 'ROLE_ACCESS_BAD_FORM');
  if (v.description !== null && (typeof v.description !== 'string' || v.description.length > 500 || /[\u0000-\u001F\u007F]/.test(v.description))) {
    throw new RoleAccessError(400, 'ROLE_ACCESS_BAD_DESCRIPTION');
  }
  if (!Array.isArray(v.grants) || v.grants.length > 2000 ||
      !v.grants.every(k => typeof k === 'string' && k.length > 0 && k.length <= 100 && !/[\u0000-\u001F\u007F]/.test(k)) ||
      new Set(v.grants).size !== v.grants.length ||
      typeof v.revision !== 'string' || !v.revision.length || v.revision.length > 225000) {
    throw new RoleAccessError(400, 'ROLE_ACCESS_BAD_FORM');
  }
  return { description: typeof v.description === 'string' ? v.description.trim() || null : null, grants: v.grants, revision: v.revision };
}

export function roleAccessRevision(description: string | null, status: string, grants: readonly string[]): string {
  return JSON.stringify([description,status,[...grants].sort()]);
}

export function validateRoleAccessChange(current: RoleProfile, input: RoleAccessPatch, hasOpenShift: boolean): void {
  if (!isEditableProfile(current.name)) throw new RoleAccessError(409, 'ROLE_ACCESS_LOCKED_PROFILE');
  if (input.revision !== current.revision) throw new RoleAccessError(409, 'ROLE_ACCESS_STALE');
  const before = new Set(current.grants);
  const next = new Set(input.grants);
  const editable = new Set(current.editableGrants);
  const delta = [...new Set([...before, ...next])].filter(name => before.has(name) !== next.has(name));
  if (delta.some(name => !editable.has(name))) throw new RoleAccessError(400, 'ROLE_ACCESS_PROTECTED_GRANT');
  for (const [write, read] of [['inventory:write','inventory:read'],['catalog:write','catalog:read'],['catalog:categories:write','catalog:read']] as const) {
    if ((delta.includes(write) || delta.includes(read)) && next.has(write) && !next.has(read)) {
      throw new RoleAccessError(409, 'ROLE_ACCESS_READ_REQUIRED');
    }
  }
  if (current.name === 'CAJERO' && hasOpenShift &&
      ['sales:manage', 'cash:manage'].some(name => before.has(name) && !next.has(name))) {
    throw new RoleAccessError(409, 'ROLE_ACCESS_OPEN_SHIFT');
  }
}
