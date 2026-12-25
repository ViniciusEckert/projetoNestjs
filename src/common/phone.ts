export const PHONE_PATTERN = /^\+?[1-9]\d{7,14}$/;

export const PHONE_MESSAGE =
  'phone deve estar no formato internacional, ex.: +5541999998888';

export function normalizePhone({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.replace(/[\s().-]/g, '') : value;
}