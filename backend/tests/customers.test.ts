import {describe, expect, it} from 'vitest';
import { CustomerError, customerId, customerInput, customerPersonType } from '../src/modules/customers/domain/Customer.js';

const identity = { legal_name: '  Cliente de prueba  ', phone: null, email: 'qa@example.invalid' };

describe('clientes: reglas documentales del dominio', () => {
  it.each([
    ['DNI','12345678','12345678','NATURAL'],
    ['RUC','10000000001','10000000001','NATURAL'],
    ['RUC','15000000001','15000000001','NATURAL'],
    ['RUC','20000000001','20000000001','JURIDICA'],
    ['RUC','17000000001','17000000001','POR_VERIFICAR'],
    ['CE',' test789 ','TEST789','NATURAL'],
    ['PASAPORTE','c5b2','C5B2','NATURAL'],
  ])('valida y clasifica %s %s', (document_type, document_number, normalized, kind) => {
    const customer = customerInput({...identity,document_type,document_number});
    expect(customer).toMatchObject({ document_number: normalized, legal_name: 'Cliente de prueba' });
    expect(customerPersonType(customer.document_type, customer.document_number)).toBe(kind);
  });
  it.each([
    ['DNI','1234567'], ['RUC','20999999'], ['CE','CE-01'], ['PASAPORTE','x'.repeat(13)], ['Otro','12345678'],
  ])('rechaza documentos inválidos %s %s', (document_type, document_number) => {
    expect(()=>customerInput({...identity,document_type,document_number})).toThrow(CustomerError);
  });
  it('rechaza contacto, controles e ID fuera de longitud', () => {
    expect(()=>customerInput({...identity,document_type:'DNI',document_number:'12345678',legal_name:'a\u0000b'})).toThrowError('Ingresa un nombre');
    expect(()=>customerInput({...identity,document_type:'DNI',document_number:'12345678',phone:'+51+987654321'})).toThrowError('teléfono');
    expect(()=>customerInput({...identity,document_type:'DNI',document_number:'12345678',email:'not-email'})).toThrowError('correo');
    expect(()=>customerId('9999999999999999999')).toThrowError('no válido');
  });
});
