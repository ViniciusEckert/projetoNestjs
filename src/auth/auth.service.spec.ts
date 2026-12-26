import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

const PASSWORD = 'senha-forte-123';

const prismaMock = {
  user: { create: jest.fn(), findUnique: jest.fn() },
};
const jwtMock = { signAsync: jest.fn() };

describe('AuthService', () => {
  let service: AuthService;
  let userHash: string;

  beforeAll(async () => {
    userHash = await bcrypt.hash(PASSWORD, 4);
  });

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prismaMock },
        { provide: JwtService, useValue: jwtMock },
      ],
    }).compile();
    service = moduleRef.get(AuthService);
  });

  describe('register', () => {
    const dto = { name: 'Vini', email: 'vini@example.com', password: PASSWORD };

    it('guarda a senha como hash e nunca devolve o passwordHash', async () => {
      prismaMock.user.create.mockResolvedValue({
        id: 'u1',
        name: dto.name,
        email: dto.email,
        createdAt: new Date(),
      });

      const result = await service.register(dto);

      const [args] = prismaMock.user.create.mock.calls[0] as [
        { data: { passwordHash: string }; omit: unknown },
      ];
      expect(args.data.passwordHash).not.toBe(PASSWORD);
      expect(await bcrypt.compare(PASSWORD, args.data.passwordHash)).toBe(true);
      expect(args.omit).toEqual({ passwordHash: true });
      expect(result).not.toHaveProperty('passwordHash');
    });

    it('e-mail duplicado (P2002) vira 409', async () => {
      prismaMock.user.create.mockRejectedValue({ code: 'P2002' });

      await expect(service.register(dto)).rejects.toThrow(ConflictException);
    });

    it('outros erros do banco não são escondidos', async () => {
      prismaMock.user.create.mockRejectedValue(new Error('banco caiu'));

      await expect(service.register(dto)).rejects.toThrow('banco caiu');
    });
  });

  describe('login', () => {
    const user = { id: 'u1', email: 'vini@example.com' };

    it('com credenciais corretas devolve o accessToken', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
        ...user,
        passwordHash: userHash,
      });
      jwtMock.signAsync.mockResolvedValue('token-falso');

      const result = await service.login({
        email: user.email,
        password: PASSWORD,
      });

      expect(result).toEqual({ accessToken: 'token-falso' });
      expect(jwtMock.signAsync).toHaveBeenCalledWith({
        sub: 'u1',
        email: user.email,
      });
    });

    it('e-mail inexistente dá 401 sem emitir token', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'ninguem@example.com', password: PASSWORD }),
      ).rejects.toThrow(new UnauthorizedException('Credenciais inválidas'));
      expect(jwtMock.signAsync).not.toHaveBeenCalled();
    });

    it('senha errada dá o mesmo 401 do e-mail inexistente', async () => {
      prismaMock.user.findUnique.mockResolvedValue({
        ...user,
        passwordHash: userHash,
      });

      await expect(
        service.login({ email: user.email, password: 'senha-errada-999' }),
      ).rejects.toThrow(new UnauthorizedException('Credenciais inválidas'));
      expect(jwtMock.signAsync).not.toHaveBeenCalled();
    });
  });

  describe('getProfile', () => {
    it('devolve o usuário sem o hash', async () => {
      const profile = { id: 'u1', name: 'Vini', email: 'vini@example.com' };
      prismaMock.user.findUnique.mockResolvedValue(profile);

      await expect(service.getProfile('u1')).resolves.toEqual(profile);
      expect(prismaMock.user.findUnique).toHaveBeenCalledWith({
        where: { id: 'u1' },
        omit: { passwordHash: true },
      });
    });

    it('usuário que não existe mais dá 401', async () => {
      prismaMock.user.findUnique.mockResolvedValue(null);

      await expect(service.getProfile('u1')).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });
});
