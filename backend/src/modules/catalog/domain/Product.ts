export type ProductStatus = 'ACTIVO' | 'INACTIVO';
export type VatType = 'GRAVADO' | 'EXONERADO' | 'INAFECTO';

export type ProductInput = {
  categoryId: string;
  name: string;
  description?: string | null;
  barcode?: string | null;
  unitOfMeasure: string;
  salePrice: number;
  promotionalPrice?: number | null;
  promotionStartAt?: string | null;
  promotionEndAt?: string | null;
  imageUrl?: string | null;
  tracksExpiration: boolean;
  defaultVatAffectation: VatType;
};

export type ProductOutput = ProductInput & {
  id: string;
  code: string;
  categoryName: string;
  status: ProductStatus;
};

export const CATEGORY_CODE_PREFIXES: Readonly<Record<string, string>> = {
  Abarrotes: 'ABA',
  Bebidas: 'BEB',
  'Lácteos': 'LAC',
  'Snacks y Dulces': 'SNK',
  'Limpieza y Hogar': 'LIM',
};

/**
 * Resuelve el prefijo de tres letras para el código interno de un producto según su categoría.
 */
export function resolveCategoryCodePrefix(categoryName: string): string {
  const mapped = Object.hasOwn(CATEGORY_CODE_PREFIXES, categoryName) ? CATEGORY_CODE_PREFIXES[categoryName] : undefined;
  if (mapped) {
    return mapped;
  }

  const normalized = categoryName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase();

  return (normalized.slice(0, 3) || 'PRO').padEnd(3, 'X');
}

/**
 * Formatea un código interno correlativo con el patrón PREFIJO-NNN.
 */
export function formatProductCode(prefix: string, sequence: number): string {
  return `${prefix}-${String(sequence).padStart(3, '0')}`;
}

export class DomainError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
  ) {
    super(message);
  }
}

export function isValidPositiveId(id: string): boolean {
  return /^\d+$/.test(id) && Number(id) > 0;
}

function hasValidTwoDecimals(value: number): boolean {
  return Math.abs(value * 100 - Math.round(value * 100)) <= 1e-6;
}

/**
 * Valida y normaliza los datos de entrada de un producto según las reglas del dominio.
 */
export function validateProduct(data: ProductInput): ProductInput {
  if (!isValidPositiveId(String(data.categoryId))) {
    throw new DomainError('Seleccionar una categoría válida.');
  }

  const name = String(data.name ?? '').trim();
  if (!name || name.length > 160) {
    throw new DomainError('El nombre es obligatorio y no debe superar 160 caracteres.');
  }

  const price = Number(data.salePrice);
  if (!Number.isFinite(price) || price <= 0 || price > 9999.99 || !hasValidTwoDecimals(price)) {
    throw new DomainError('Ingresa un precio válido mayor que cero, con hasta dos decimales.');
  }

  const promo =
    data.promotionalPrice === null || data.promotionalPrice === undefined
      ? null
      : Number(data.promotionalPrice);

  if (promo !== null && (!Number.isFinite(promo) || promo <= 0 || promo > price || !hasValidTwoDecimals(promo))) {
    throw new DomainError('El precio promocional debe ser positivo y no superar el precio normal.');
  }

  const hasStart = Boolean(data.promotionStartAt);
  const hasEnd = Boolean(data.promotionEndAt);

  if (promo === null && (hasStart || hasEnd)) {
    throw new DomainError('La promoción necesita precio y fechas de inicio y fin.');
  }

  if (promo !== null) {
    if (!hasStart || !hasEnd) {
      throw new DomainError('La promoción necesita precio y fechas de inicio y fin.');
    }

    const startDate = new Date(String(data.promotionStartAt));
    const endDate = new Date(String(data.promotionEndAt));
    if (Number.isNaN(startDate.valueOf()) || Number.isNaN(endDate.valueOf())) {
      throw new DomainError('Las fechas de la promoción no son válidas.');
    }
    if (startDate >= endDate) {
      throw new DomainError('La promoción debe terminar después del inicio.');
    }
  }

  const unit = String(data.unitOfMeasure || 'NIU').trim().toUpperCase();
  if (!unit || unit.length > 12) {
    throw new DomainError('La unidad de medida no es válida.');
  }

  if (!['GRAVADO', 'EXONERADO', 'INAFECTO'].includes(data.defaultVatAffectation)) {
    throw new DomainError('Afectación tributaria no válida.');
  }

  const barcode = data.barcode ? String(data.barcode).trim() : null;
  if (barcode && barcode.length > 20) {
    throw new DomainError('El código de barras supera 20 caracteres.');
  }

  const image = data.imageUrl ? String(data.imageUrl).trim() : null;
  if (image && !/^https?:\/\//i.test(image)) {
    throw new DomainError('La imagen debe tener una URL http/https.');
  }

  return {
    categoryId: String(data.categoryId),
    name,
    description: data.description?.trim() || null,
    barcode,
    unitOfMeasure: unit,
    salePrice: price,
    promotionalPrice: promo,
    promotionStartAt: promo === null ? null : new Date(String(data.promotionStartAt)).toISOString(),
    promotionEndAt: promo === null ? null : new Date(String(data.promotionEndAt)).toISOString(),
    imageUrl: image,
    tracksExpiration: Boolean(data.tracksExpiration),
    defaultVatAffectation: data.defaultVatAffectation,
  };
}
