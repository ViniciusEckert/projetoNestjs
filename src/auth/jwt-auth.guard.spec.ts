import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from './jwt-auth.guard';

const jwtMock = { verifyAsync: jest.fn() };

function makeContext(headers: Record<string, string>) {
  const request: Record<string, unknown> = { headers };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { ctx, request };
}

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;

  beforeEach(() => {
    jest.resetAllMocks();
    guard = new JwtAuthGuard(jwtMock as unknown as JwtService);
  });

  it('sem header Authorization dá 401 "Token ausente"', async () => {
    const { ctx } = makeContext({});

    await expect(guard.canActivate(ctx)).rejects.toThrow('Token ausente');
    expect(jwtMock.verifyAsync).not.toHaveBeenCalled();
  });

  it('esquema que não é Bearer conta como token ausente', async () => {
    const { ctx } = makeContext({ authorization: 'Basic abc123' });

    await expect(guard.canActivate(ctx)).rejects.toThrow('Token ausente');
  });

  it('token inválido ou expirado dá 401', async () => {
    jwtMock.verifyAsync.mockRejectedValue(new Error('jwt expired'));
    const { ctx } = makeContext({ authorization: 'Bearer abc123' });

    await expect(guard.canActivate(ctx)).rejects.toThrow(
      new UnauthorizedException('Token inválido ou expirado'),
    );
  });

  it('token válido libera, preenche request.user e fixa HS256', async () => {
    const payload = { sub: 'u1', email: 'vini@example.com' };
    jwtMock.verifyAsync.mockResolvedValue(payload);
    const { ctx, request } = makeContext({ authorization: 'Bearer abc123' });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(request.user).toEqual(payload);
    expect(jwtMock.verifyAsync).toHaveBeenCalledWith('abc123', {
      algorithms: ['HS256'],
    });
  });
});
