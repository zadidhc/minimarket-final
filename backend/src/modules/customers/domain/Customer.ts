export const CUSTOMER_DOCUMENTS = ['DNI', 'RUC', 'CE', 'PASAPORTE'] as const;
export type CustomerDocument = typeof CUSTOMER_DOCUMENTS[number];
export type CustomerPersonType = 'NATURAL' | 'JURIDICA' | 'POR_VERIFICAR';

export interface CustomerInput {
  readonly document_type: CustomerDocument;
  readonly document_number: string;
  readonly legal_name: string;
  readonly phone: string | null;
  readonly email: string | null;
}
export interface CustomerRecord extends CustomerInput {
  readonly id: string;
  readonly person_type: CustomerPersonType;
}
export class CustomerError extends Error {
  constructor(readonly statusCode: number, message: string, readonly field?: keyof CustomerInput) {
    super(message);
    this.name = 'CustomerError';
  }
}

const documentPatterns: Record<CustomerDocument, RegExp> = {
  DNI: /^\d{8}$/, RUC: /^\d{11}$/, CE: /^[A-Z0-9]{1,12}$/, PASAPORTE: /^[A-Z0-9]{1,12}$/,
};
const documentMessages: Record<CustomerDocument, string> = {
  DNI: 'El DNI debe tener 8 dígitos.',
  RUC: 'El RUC debe tener 11 dígitos.',
  CE: 'El carné de extranjería admite de 1 a 12 letras o números.',
  PASAPORTE: 'El pasaporte admite de 1 a 12 letras o números.',
};

/** No requiere una columna adicional ni presume la clasificación de otros prefijos RUC. */
export function customerPersonType(type: CustomerDocument, document: string): CustomerPersonType {
  if (type !== 'RUC' || /^(10|15)/.test(document)) return 'NATURAL';
  return document.startsWith('20') ? 'JURIDICA' : 'POR_VERIFICAR';
}
export function customerId(raw: string): bigint {
  if (!/^[1-9]\d{0,18}$/.test(raw) || BigInt(raw) > 9223372036854775807n) {
    throw new CustomerError(400, 'Identificador de cliente no válido.');
  }
  return BigInt(raw);
}
export function customerInput(raw: unknown): CustomerInput {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new CustomerError(400, 'Datos de cliente no válidos.');
  }
  const input = raw as Record<string, unknown>;
  function value(field: keyof CustomerInput, optional = false): string {
    const item = input[field];
    if (optional && item == null) return '';
    if (typeof item !== 'string') throw new CustomerError(400, 'Completa correctamente este campo.', field);
    return item.trim();
  }
  const type = value('document_type') as CustomerDocument;
  if (!(CUSTOMER_DOCUMENTS as readonly string[]).includes(type)) {
    throw new CustomerError(400, 'Selecciona un tipo de documento válido.', 'document_type');
  }
  const number = value('document_number').toUpperCase();
  if (!documentPatterns[type].test(number)) throw new CustomerError(400, documentMessages[type], 'document_number');
  const name = value('legal_name');
  if (!name || name.length > 200 || /[\u0000-\u001F\u007F]/.test(name)) {
    throw new CustomerError(400, 'Ingresa un nombre o razón social de hasta 200 caracteres.', 'legal_name');
  }
  const phone = value('phone', true);
  if (phone && (!/^\+?\d{6,15}$/.test(phone) || phone.length > 15)) {
    throw new CustomerError(400, 'Ingresa un teléfono válido de hasta 15 caracteres.', 'phone');
  }
  const email = value('email', true);
  if (email && (email.length > 150 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) || /[\u0000-\u001F\u007F]/.test(email))) {
    throw new CustomerError(400, 'Ingresa un correo electrónico válido de hasta 150 caracteres.', 'email');
  }
  return { document_type: type, document_number: number, legal_name: name, phone: phone || null, email: email || null };
}
