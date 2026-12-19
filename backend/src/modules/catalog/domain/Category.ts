import { DomainError, isValidPositiveId } from './Product.js';

export type CategoryInput = { name: string; description: string | null };
export type Category = CategoryInput & { id: string; codePrefix: string };

// Apply the same Unicode comparison under every database locale.
export function categoryNameKey(name: string): string {
  return name.trim().normalize('NFC').toLowerCase();
}

export function validateCategory(input: unknown): CategoryInput {
  const fields = input && typeof input === 'object' && !Array.isArray(input)
    ? input as Record<string, unknown> : {};
  const name = typeof fields.name === 'string' ? fields.name.trim().normalize('NFC') : '';
  if (!name || [...name].length > 100 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new DomainError('Ingresa un nombre de categoría válido de hasta 100 caracteres.');
  }
  const value = fields.description;
  if (value != null && (typeof value !== 'string' || [...value.trim()].length > 500 || value.includes('\u0000'))) {
    throw new DomainError('La descripción de categoría admite hasta 500 caracteres.');
  }
  return { name, description: typeof value === 'string' ? value.trim() || null : null };
}

export function validateCategoryId(id: string): string {
  if (id.length > 19 || !isValidPositiveId(id) || BigInt(id) > 9223372036854775807n) {
    throw new DomainError('Categoría no válida.');
  }
  return String(BigInt(id));
}
