import { MIN_PASSWORD_LENGTH, normalizeUsername, USERNAME_PATTERN } from '../../auth/domain/User.js';

export type UserAccountStatus = 'ACTIVO' | 'INACTIVO';

export interface UserAccount {
  id: string;
  username: string;
  name: string;
  lastName: string;
  phone: string | null;
  status: UserAccountStatus;
  branchId: string;
  branch: string;
  roleId: string;
  role: string;
  createdBy: string | null;
  createdByUserId: string | null;
}

export interface CreateUserAccountInput {
  username: string;
  name: string;
  lastName: string;
  phone?: string | null;
  branchId: string;
  roleId: string;
  password: string;
  confirmPassword: string;
}

export interface UpdateUserAccountInput {
  name: string;
  lastName: string;
  phone?: string | null;
  branchId: string;
  roleId: string;
  password?: string;
  confirmPassword?: string;
}

export interface UserAccountOptions {
  branches: Array<{ id: string; name: string }>;
  roles: Array<{ id: string; name: string }>;
}

export interface UserAccountFilters {
  q?: string;
  branchId?: string;
  role?: string;
  status?: string;
}

export class UserAccountError extends Error {
  constructor(message: string, public readonly statusCode = 400) {
    super(message);
    this.name = 'UserAccountError';
  }
}

export function validateCreateUserAccount(input: CreateUserAccountInput): CreateUserAccountInput {
  const username = normalizeUsername(input.username);
  if (!USERNAME_PATTERN.test(username)) {
    throw new UserAccountError('El usuario debe tener entre 3 y 30 caracteres: letras minúsculas, números, punto, guion o guion bajo.');
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const lastName = typeof input.lastName === 'string' ? input.lastName.trim() : '';
  if (!name || name.length > 60) throw new UserAccountError('El nombre debe tener entre 1 y 60 caracteres.');
  if (!lastName || lastName.length > 100) throw new UserAccountError('El apellido debe tener entre 1 y 100 caracteres.');
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  if (phone && !/^[+0-9 ()-]{6,15}$/.test(phone)) throw new UserAccountError('El teléfono debe tener de 6 a 15 caracteres: números, +, espacios, paréntesis o guiones.');
  if (!/^\d+$/.test(String(input.branchId))) throw new UserAccountError('Sucursal inválida.');
  if (!/^\d+$/.test(String(input.roleId))) throw new UserAccountError('Rol inválido.');
  const password = typeof input.password === 'string' ? input.password : '';
  if (password.length < MIN_PASSWORD_LENGTH) throw new UserAccountError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
  if (typeof input.confirmPassword !== 'string' || password !== input.confirmPassword) {
    throw new UserAccountError('La confirmación de contraseña no coincide.');
  }
  return { username, name, lastName, phone: phone || null, branchId: String(input.branchId), roleId: String(input.roleId), password, confirmPassword: input.confirmPassword };
}

export function validateUpdateUserAccount(input: UpdateUserAccountInput): UpdateUserAccountInput {
  if (Object.hasOwn(input, 'username') && (input as UpdateUserAccountInput & { username?: unknown }).username !== undefined) {
    throw new UserAccountError('El usuario no se puede modificar después de su creación.');
  }
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  const lastName = typeof input.lastName === 'string' ? input.lastName.trim() : '';
  if (!name || name.length > 60) throw new UserAccountError('El nombre debe tener entre 1 y 60 caracteres.');
  if (!lastName || lastName.length > 100) throw new UserAccountError('El apellido debe tener entre 1 y 100 caracteres.');
  const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
  if (phone && !/^[+0-9 ()-]{6,15}$/.test(phone)) throw new UserAccountError('El teléfono debe tener de 6 a 15 caracteres: números, +, espacios, paréntesis o guiones.');
  if (!/^\d+$/.test(String(input.branchId))) throw new UserAccountError('Sucursal inválida.');
  if (!/^\d+$/.test(String(input.roleId))) throw new UserAccountError('Rol inválido.');

  const result: UpdateUserAccountInput = {
    name,
    lastName,
    phone: phone || null,
    branchId: String(input.branchId),
    roleId: String(input.roleId),
  };
  if (input.password !== undefined || input.confirmPassword !== undefined) {
    const password = typeof input.password === 'string' ? input.password : '';
    if (password.length < MIN_PASSWORD_LENGTH) throw new UserAccountError(`La contraseña debe tener al menos ${MIN_PASSWORD_LENGTH} caracteres.`);
    if (typeof input.confirmPassword !== 'string' || password !== input.confirmPassword) {
      throw new UserAccountError('La confirmación de contraseña no coincide.');
    }
    result.password = password;
    result.confirmPassword = input.confirmPassword;
  }
  return result;
}
