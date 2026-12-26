import { PHONE_PATTERN, normalizePhone } from './phone';

describe('normalizePhone', () => {
  it('remove espaços, parênteses, pontos e hífens', () => {
    expect(normalizePhone({ value: '+55 (41) 99999-8888' })).toBe(
      '+5541999998888',
    );
    expect(normalizePhone({ value: '41.99999.8888' })).toBe('41999998888');
  });

  it('mantém o + inicial', () => {
    expect(normalizePhone({ value: '+5541999998888' })).toBe('+5541999998888');
  });

  it('deixa passar valores que não são string', () => {
    expect(normalizePhone({ value: 123 })).toBe(123);
    expect(normalizePhone({ value: undefined })).toBeUndefined();
    expect(normalizePhone({ value: null })).toBeNull();
  });
});

describe('PHONE_PATTERN', () => {
  it.each(['+5541999998888', '5541999998888', '12345678', '123456789012345'])(
    'aceita %s',
    (phone) => {
      expect(PHONE_PATTERN.test(phone)).toBe(true);
    },
  );

  it.each([
    ['curto demais (7 dígitos)', '1234567'],
    ['longo demais (16 dígitos)', '1234567890123456'],
    ['começa com 0', '+0541999998888'],
    ['tem letras', '+55419999abcd'],
    ['vazio', ''],
    ['sem normalizar', '(41) 99999-8888'],
  ])('rejeita: %s', (_motivo, phone) => {
    expect(PHONE_PATTERN.test(phone)).toBe(false);
  });
});
