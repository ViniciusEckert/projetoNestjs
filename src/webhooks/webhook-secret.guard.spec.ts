import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WebhookSecretGuard } from './webhook-secret.guard';

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';

function makeGuard(secret: string = SECRET) {
  const config = { getOrThrow: () => secret } as unknown as ConfigService;
  return new WebhookSecretGuard(config);
}

function makeContext(headers: Record<string, unknown>) {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

describe('WebhookSecretGuard', () => {
  const guard = makeGuard();

  it('libera quando o segredo está correto', () => {
    const ctx = makeContext({ 'x-webhook-secret': SECRET });
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('recusa um segredo errado', () => {
    const ctx = makeContext({ 'x-webhook-secret': 'outro-segredo' });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('recusa quando o header não foi enviado', () => {
    const ctx = makeContext({});
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('recusa quando o header chega como lista', () => {
    const ctx = makeContext({ 'x-webhook-secret': [SECRET, SECRET] });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('segredo de tamanho diferente dá 401, nunca erro interno', () => {
    const ctx = makeContext({ 'x-webhook-secret': 'x' });
    expect(() => guard.canActivate(ctx)).toThrow(UnauthorizedException);
  });

  it('falha ao criar o guard se WEBHOOK_SECRET não existir', () => {
    const config = {
      getOrThrow: () => {
        throw new Error('WEBHOOK_SECRET ausente');
      },
    } as unknown as ConfigService;
    expect(() => new WebhookSecretGuard(config)).toThrow('WEBHOOK_SECRET');
  });
});
