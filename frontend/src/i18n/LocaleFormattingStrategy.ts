/** GoF Strategy: each locale supplies a replaceable formatting algorithm.
 * Formatting changes presentation only; PEN amounts, identifiers and stored data are unchanged.
 */
export type Locale = 'es' | 'en';
export const BUSINESS_CURRENCY = 'PEN' as const;
export type DisplayCurrency = 'PEN' | 'USD';
/** Manual rate in PEN per USD; conversion is informational, never used to settle sales. */
export function isValidExchangeRate(rate: unknown): rate is number {
  return typeof rate === 'number' && Number.isFinite(rate) && rate >= 0.0001 && rate <= 1000000;
}
export function convertPenToUsd(pen: number, penPerUsd: number): number {
  if (!Number.isFinite(pen) || !isValidExchangeRate(penPerUsd)) throw new RangeError('Invalid conversion amount or exchange rate');
  return pen / penPerUsd;
}
export const BUSINESS_TIME_ZONE = 'America/Lima';
export interface LocaleFormattingStrategy {
  readonly locale: Locale;
  readonly languageTag: string;
  readonly regionalTag: string;
  formatCurrency(amount: number, fractionDigits?: number, currency?: DisplayCurrency): string;
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string;
  formatDate(value: Date, options?: Intl.DateTimeFormatOptions): string;
  formatCalendarDate(value: string): string;
  formatBusinessTimestamp(value: string): string;
}

abstract class IntlFormattingStrategy implements LocaleFormattingStrategy {
  abstract readonly locale: Locale;
  abstract readonly languageTag: string;
  abstract readonly regionalTag: string;
  protected abstract readonly currencyDisplay: 'symbol' | 'code';

  formatCurrency(amount: number, fractionDigits = 2, currency: DisplayCurrency = BUSINESS_CURRENCY): string {
    return new Intl.NumberFormat(this.regionalTag, {
      style: 'currency', currency, currencyDisplay: currency === 'USD' ? 'code' : this.currencyDisplay,
      minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits,
    }).format(amount);
  }
  formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
    return new Intl.NumberFormat(this.regionalTag, options).format(value);
  }
  formatDate(value: Date, options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' }): string {
    return Number.isNaN(value.getTime()) ? '—' :
      new Intl.DateTimeFormat(this.regionalTag, { ...options, timeZone: BUSINESS_TIME_ZONE }).format(value);
  }
  formatCalendarDate(value: string): string {
    // A SQL DATE has no time zone: use UTC only as a presentation anchor to avoid a day shift.
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return '—';
    const date = new Date(value + 'T00:00:00Z');
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return '—';
    return new Intl.DateTimeFormat(this.regionalTag, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
  }
  formatBusinessTimestamp(value: string): string {
    // The report API already returns a Lima local timestamp without an offset.
    const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?$/.exec(value);
    const date = new Date(match ? match[1] + 'T' + match[2] + '-05:00' : value);
    return this.formatDate(date, { dateStyle: 'medium', timeStyle: 'short' });
  }
}
export class SpanishPeruFormattingStrategy extends IntlFormattingStrategy {
  readonly locale = 'es' as const;
  readonly languageTag = 'es-PE';
  readonly regionalTag = 'es-PE';
  protected readonly currencyDisplay = 'symbol' as const;
}
export class EnglishUSFormattingStrategy extends IntlFormattingStrategy {
  readonly locale = 'en' as const;
  readonly languageTag = 'en';
  readonly regionalTag = 'en-US';
  // PEN explicitly identifies the business currency to English speakers.
  protected readonly currencyDisplay = 'code' as const;
}
/** Simple factory/registry (not the GoF Factory Method pattern). */
export class LocaleStrategyFactory {
  private static readonly strategies: Record<Locale, LocaleFormattingStrategy> = {
    es: new SpanishPeruFormattingStrategy(),
    en: new EnglishUSFormattingStrategy(),
  };
  static create(locale: Locale): LocaleFormattingStrategy {
    return this.strategies[locale];
  }
}
/** Strategy context: delegates the operation to the configured algorithm. */
export class LocalizationService {
  private strategy: LocaleFormattingStrategy;
  constructor(strategy: LocaleFormattingStrategy) { this.strategy = strategy; }
  setStrategy(strategy: LocaleFormattingStrategy): void { this.strategy = strategy; }
  get languageTag(): string { return this.strategy.languageTag; }
  get regionalTag(): string { return this.strategy.regionalTag; }
  formatCurrency(value: number, fractionDigits = 2): string { return this.strategy.formatCurrency(value, fractionDigits); }
  formatReferenceCurrency(pen: number, penPerUsd: number, fractionDigits = 2): string {
    return '≈ ' + this.strategy.formatCurrency(convertPenToUsd(pen, penPerUsd), fractionDigits, 'USD');
  }
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string { return this.strategy.formatNumber(value, options); }
  formatCount(value: number, singular: string, plural: string): string {
    const category = new Intl.PluralRules(this.regionalTag).select(value);
    return (category === 'one' ? singular : plural).replace('{count}', this.formatNumber(value));
  }
  formatDate(value: Date, options?: Intl.DateTimeFormatOptions): string { return this.strategy.formatDate(value, options); }
  formatCalendarDate(value: string): string { return this.strategy.formatCalendarDate(value); }
  formatBusinessTimestamp(value: string): string { return this.strategy.formatBusinessTimestamp(value); }
}
