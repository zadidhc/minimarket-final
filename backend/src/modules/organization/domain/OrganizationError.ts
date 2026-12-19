export type OrganizationErrorKind = 'invalid' | 'forbidden' | 'not-found' | 'conflict';

/** Error de negocio independiente de Express y del protocolo HTTP. */
export class OrganizationError extends Error {
  constructor(readonly kind: OrganizationErrorKind, message: string) {
    super(message);
    this.name = 'OrganizationError';
  }
}
