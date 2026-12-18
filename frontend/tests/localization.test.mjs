import assert from 'node:assert/strict';
import {test} from 'node:test';
import {BUSINESS_CURRENCY,LocaleStrategyFactory,LocalizationService,SpanishPeruFormattingStrategy,EnglishUSFormattingStrategy} from '../src/i18n/LocaleFormattingStrategy.ts';

test('Factory selects both explicit Strategy implementations',()=>{
  assert.ok(LocaleStrategyFactory.create('es') instanceof SpanishPeruFormattingStrategy);
  assert.ok(LocaleStrategyFactory.create('en') instanceof EnglishUSFormattingStrategy);
});
test('switching languages affects formatting, not business currency or amount',()=>{
  const s=new LocalizationService(LocaleStrategyFactory.create('es'));
  const amount=1234.50;
  assert.equal(s.languageTag,'es-PE');
  assert.match(s.formatCurrency(amount),/S\//);
  s.setStrategy(LocaleStrategyFactory.create('en'));
  assert.equal(s.languageTag,'en');
  assert.match(s.formatCurrency(amount),/PEN/);
  assert.equal(BUSINESS_CURRENCY,'PEN');
  assert.equal(amount,1234.50);
  assert.equal(s.formatNumber(amount,{minimumFractionDigits:2}), '1,234.50');
});
test('date presentation changes language but preserves Lima date',()=>{
  const s=new LocalizationService(LocaleStrategyFactory.create('es'));
  const date=new Date('2026-12-19T02:00:00Z'); // 18 Dec, 21:00 in Lima.
  assert.match(s.formatDate(date,{dateStyle:'long'}),/18 de diciembre/);
  s.setStrategy(LocaleStrategyFactory.create('en'));
  assert.match(s.formatDate(date,{dateStyle:'long'}),/December 18/);
});
test('calendar dates are not shifted to the previous day',()=>{
  const s=new LocalizationService(LocaleStrategyFactory.create('en'));
  assert.match(s.formatCalendarDate('2026-12-18'),/Dec 18/);
  assert.equal(s.formatCalendarDate('2026-02-30'),'—');
});
test('local report timestamp keeps Lima business day and time',()=>{
  const s=new LocalizationService(LocaleStrategyFactory.create('en'));
  assert.match(s.formatBusinessTimestamp('2026-12-18 21:15:10.123'),/Dec 18.*9:15/);
  assert.equal(s.formatBusinessTimestamp('invalid'),'—');
});
test('cost precision is preserved to four decimal places',()=>{
  const s=new LocalizationService(LocaleStrategyFactory.create('en'));
  assert.match(s.formatCurrency(1.2345,4),/1\.2345/);
});

test('manual exchange rate converts PEN to USD without changing stored amount',async()=>{
  const {convertPenToUsd}=await import('../src/i18n/LocaleFormattingStrategy.ts');
  const service=new LocalizationService(LocaleStrategyFactory.create('en'));
  const price=94;
  assert.equal(convertPenToUsd(price,3.5),94/3.5);
  assert.match(service.formatReferenceCurrency(price,3.5),/≈ USD\s*26\.86/);
  assert.match(service.formatCurrency(price),/PEN\s*94\.00/);
  assert.equal(price,94);
});
test('rejects missing, zero, negative, non-finite and out-of-range rates',async()=>{
  const {isValidExchangeRate,convertPenToUsd}=await import('../src/i18n/LocaleFormattingStrategy.ts');
  for(const rate of [null,0,-1,Infinity,NaN,0.00001,1000001]){
    assert.equal(isValidExchangeRate(rate),false);
    assert.throws(()=>convertPenToUsd(94,rate),RangeError);
  }
});
test('reference USD uses both locales without converting a second time',()=>{
  const service=new LocalizationService(LocaleStrategyFactory.create('es'));
  assert.match(service.formatReferenceCurrency(350,3.5),/USD.*100\.00/);
  service.setStrategy(LocaleStrategyFactory.create('en'));
  assert.match(service.formatReferenceCurrency(350,3.5),/USD.*100\.00/);
});
